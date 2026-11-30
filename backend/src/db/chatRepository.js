import {randomUUID} from 'node:crypto';
import {manageraiPool} from './pools.js';

function roleFor(emisor) {
  if (emisor === 'ALUMNO' || emisor === 'student') return 'student';
  if (emisor === 'ASISTENTE' || emisor === 'assistant') return 'assistant';
  return 'assistant';
}

function mapMessage(row) {
  return {id: row.id, role: roleFor(row.emisor), text: row.contenido, time: row.time};
}

export function createChatRepository(pool = manageraiPool, makeId = randomUUID) {
  return {
    async getOrCreateActiveConversation(idPerfil) {
      const {rows} = await pool.query(
        `SELECT id_conversacion AS id, last_interaction_id AS "lastInteractionId"
         FROM conversacion
         WHERE id_perfil = $1 AND estado = 'ACTIVA'
         ORDER BY fecha_inicio DESC
         LIMIT 1`,
        [idPerfil],
      );
      if (rows[0]) return rows[0];

      const id = makeId();
      const result = await pool.query(
        `INSERT INTO conversacion (id_conversacion, id_perfil, estado)
         VALUES ($1, $2, 'ACTIVA')
         RETURNING id_conversacion AS id, last_interaction_id AS "lastInteractionId"`,
        [id, idPerfil],
      );
      return result.rows[0];
    },

    async listMessages(idConversacion) {
      const {rows} = await pool.query(
        `SELECT id_mensaje AS id, emisor, contenido, fecha_hora AS time
         FROM mensaje
         WHERE id_conversacion = $1
         ORDER BY fecha_hora ASC, id_mensaje ASC`,
        [idConversacion],
      );
      return rows.map(mapMessage);
    },

    async saveMessage({idConversacion, tema, contenido, emisor}) {
      const canonicalEmitter = emisor === 'student' || emisor === 'ALUMNO' ? 'ALUMNO' : 'ASISTENTE';
      const {rows} = await pool.query(
        `INSERT INTO mensaje (id_mensaje, id_conversacion, tema, contenido, emisor)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING id_mensaje AS id, emisor, contenido, fecha_hora AS time`,
        [makeId(), idConversacion, tema, contenido, canonicalEmitter],
      );
      return mapMessage(rows[0]);
    },

    async updateLastInteractionId(idConversacion, interactionId) {
      await pool.query(
        `UPDATE conversacion SET last_interaction_id = $2 WHERE id_conversacion = $1`,
        [idConversacion, interactionId],
      );
    },

    async archiveAndCreateConversation(idPerfil) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        await client.query(
          `UPDATE conversacion SET estado = 'FINALIZADA'
           WHERE id_perfil = $1 AND estado = 'ACTIVA'`,
          [idPerfil],
        );
        const {rows} = await client.query(
          `INSERT INTO conversacion (id_conversacion, id_perfil, estado)
           VALUES ($1, $2, 'ACTIVA')
           RETURNING id_conversacion AS id, last_interaction_id AS "lastInteractionId"`,
          [makeId(), idPerfil],
        );
        await client.query('COMMIT');
        return rows[0];
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      } finally {
        client.release();
      }
    },
  };
}

const repository = createChatRepository();
export const getOrCreateActiveConversation = idPerfil => repository.getOrCreateActiveConversation(idPerfil);
export const listMessages = idConversacion => repository.listMessages(idConversacion);
export const saveMessage = input => repository.saveMessage(input);
export const updateLastInteractionId = (idConversacion, interactionId) => repository.updateLastInteractionId(idConversacion, interactionId);
export const archiveAndCreateConversation = idPerfil => repository.archiveAndCreateConversation(idPerfil);