import {manageraiPool} from './pools.js';

const userFields = `
  p.id_perfil AS "idPerfil",
  p.nombre AS nombre,
  p.correo_institucional AS "correoInstitucional",
  p.rol AS rol,
  COALESCE(pu.codigo_alumno, pb.codigo_personal) AS codigo,
  pu.ciclo_actual AS "cicloActual",
  COALESCE(pu.vinculado_blackboard, FALSE) AS "vinculadoBlackboard"`;

export function createAuthRepository(pool = manageraiPool) {
  return {
    async findUserByCode(code) {
      const {rows} = await pool.query(
        `SELECT ${userFields}, p.password_hash AS "passwordHash"
         FROM perfil p
         LEFT JOIN perfil_universitario pu ON pu.id_perfil = p.id_perfil
         LEFT JOIN perfil_bienestar pb ON pb.id_perfil = p.id_perfil
         WHERE pu.codigo_alumno = $1 OR pb.codigo_personal = $1
         LIMIT 1`,
        [code],
      );
      return rows[0] ?? null;
    },

    async createSession(token, idPerfil, expiresAt) {
      await pool.query(
        `INSERT INTO sesion (token, id_perfil, expires_at)
         VALUES ($1, $2, $3)`,
        [token, idPerfil, expiresAt],
      );
    },

    async findActiveSession(token) {
      const {rows} = await pool.query(
        `SELECT ${userFields}
         FROM sesion s
         JOIN perfil p ON p.id_perfil = s.id_perfil
         LEFT JOIN perfil_universitario pu ON pu.id_perfil = p.id_perfil
         LEFT JOIN perfil_bienestar pb ON pb.id_perfil = p.id_perfil
         WHERE s.token = $1 AND s.expires_at > NOW()
         LIMIT 1`,
        [token],
      );
      return rows[0] ?? null;
    },

    async deleteSession(token) {
      await pool.query('DELETE FROM sesion WHERE token = $1', [token]);
    },

    async deleteExpiredSessions() {
      const {rowCount} = await pool.query('DELETE FROM sesion WHERE expires_at <= NOW()');
      return rowCount;
    },
  };
}

const repository = createAuthRepository();
export const findUserByCode = code => repository.findUserByCode(code);
export const createSession = (token, idPerfil, expiresAt) => repository.createSession(token, idPerfil, expiresAt);
export const findActiveSession = token => repository.findActiveSession(token);
export const deleteSession = token => repository.deleteSession(token);
export const deleteExpiredSessions = () => repository.deleteExpiredSessions();