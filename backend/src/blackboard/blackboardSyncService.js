import {randomUUID} from 'node:crypto';
import {manageraiPool} from '../db/pools.js';
import {blackboardClient} from './blackboardClient.js';

export const REJECTION_MESSAGE = 'La vinculación con tu cuenta de Blackboard no se completó. Recuerda que este permiso es necesario para poder sincronizar tus cursos, notas y tareas. Puedes volver a intentarlo cuando gustes desde tu perfil.';

function studentCode(user) {
  if (typeof user?.codigo !== 'string' || !/^20[0-9]{6}$/.test(user.codigo)) {
    throw new Error('El perfil no contiene un código de alumno válido.');
  }
  return user.codigo;
}

function mergeEvaluations(data) {
  const evaluations = new Map();
  for (const evaluation of data.evaluations) evaluations.set(evaluation.idEvaluacion, {...evaluation, nota: null});
  for (const grade of data.grades) {
    const existing = evaluations.get(grade.idEvaluacion);
    evaluations.set(grade.idEvaluacion, {...existing, ...grade});
  }
  return [...evaluations.values()];
}

async function transaction(pool, callback) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await callback(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export function createBlackboardSyncService({pool = manageraiPool, client = blackboardClient} = {}) {
  async function synchronize(user) {
    const codigoAlumno = studentCode(user);
    const authorization = await client.authorize(codigoAlumno);
    const tokenResult = await client.exchangeCode(authorization.code, codigoAlumno);
    const data = await client.getAcademicData(codigoAlumno, tokenResult.accessToken);
    if (!data.student || data.student.codigoAlumno !== codigoAlumno) {
      throw new Error('Blackboard devolvió datos que no corresponden al alumno solicitado.');
    }

    const evaluations = mergeEvaluations(data);
    const evaluationGroups = new Map();
    for (const evaluation of evaluations) {
      const group = evaluationGroups.get(evaluation.codigoCurso) || [];
      group.push(evaluation);
      evaluationGroups.set(evaluation.codigoCurso, group);
    }

    const synced = await transaction(pool, async db => {
      for (const course of data.courses) {
        await db.query(
          `INSERT INTO curso (codigo_curso, nombre, evaluaciones)
           VALUES ($1, $2, $3::jsonb)
           ON CONFLICT (codigo_curso) DO UPDATE SET
             nombre = EXCLUDED.nombre, evaluaciones = EXCLUDED.evaluaciones`,
          [course.codigoCurso, course.nombre, JSON.stringify(evaluationGroups.get(course.codigoCurso) || [])],
        );
      }

      await db.query(
        `DELETE FROM horario
         WHERE id_perfil = $1 AND tipo_horario = 'CLASE'`,
        [user.idPerfil],
      );
      await db.query(
        `DELETE FROM recordatorio
         WHERE id_actividad IN (
           SELECT id_actividad FROM actividad
           WHERE id_perfil = $1 AND origen = 'BLACKBOARD'
         )`,
        [user.idPerfil],
      );
      await db.query(
        `DELETE FROM actividad
         WHERE id_perfil = $1 AND origen = 'BLACKBOARD'`,
        [user.idPerfil],
      );

      for (const schedule of data.schedules) {
        await db.query(
          `INSERT INTO horario (id_horario, id_perfil, codigo_curso, tipo_horario,
                               dia_semana, hora_inicio, hora_fin, aula)
           VALUES ($1, $2, $3, 'CLASE', $4, $5, $6, $7)`,
          [randomUUID(), user.idPerfil, schedule.codigoCurso, schedule.diaSemana,
            schedule.horaInicio, schedule.horaFin, schedule.aula],
        );
      }

      for (const evaluation of evaluations) {
        const graded = evaluation.nota !== null && evaluation.nota !== undefined;
        await db.query(
          `INSERT INTO actividad (id_actividad, id_perfil, codigo_curso, tipo_actividad,
                                  titulo, fecha, peso, nota, estado, origen)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'BLACKBOARD')`,
          [randomUUID(), user.idPerfil, evaluation.codigoCurso,
            graded ? 'CALIFICACION' : (evaluation.tipo || 'EVALUACION'),
            evaluation.titulo, evaluation.fechaExamen, evaluation.peso,
            graded ? evaluation.nota : null, graded ? 'COMPLETADA' : 'PENDIENTE'],
        );
      }

      await db.query(
        `UPDATE perfil_universitario
         SET vinculado_blackboard = TRUE, blackboard_token = $2, blackboard_synced_at = NOW()
         WHERE id_perfil = $1`,
        [user.idPerfil, tokenResult.accessToken],
      );

      return {courses: data.courses.length, schedules: data.schedules.length, activities: evaluations.length};
    });

    const {rows} = await pool.query(
      `SELECT p.id_perfil AS "idPerfil", p.nombre,
              p.correo_institucional AS "correoInstitucional", p.rol,
              pu.codigo_alumno AS codigo, pu.ciclo_actual AS "cicloActual",
              pu.vinculado_blackboard AS "vinculadoBlackboard"
       FROM perfil p JOIN perfil_universitario pu ON pu.id_perfil = p.id_perfil
       WHERE p.id_perfil = $1`,
      [user.idPerfil],
    );
    return {user: rows[0], synced};
  }

  return {
    approve: synchronize,
    sync: synchronize,
    async reject(user) {
      await pool.query(
        `UPDATE perfil_universitario
         SET vinculado_blackboard = FALSE, blackboard_token = NULL, blackboard_synced_at = NULL
         WHERE id_perfil = $1`,
        [user.idPerfil],
      );
      return {linked: false, rejected: true, message: REJECTION_MESSAGE};
    },
  };
}

export const blackboardSyncService = createBlackboardSyncService();