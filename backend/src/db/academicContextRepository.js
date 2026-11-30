import {manageraiPool} from './pools.js';

export function createAcademicContextRepository(pool = manageraiPool) {
  return {
    async getAcademicContext(idPerfil) {
      const {rows: profiles} = await pool.query(
        `SELECT p.id_perfil AS "idPerfil", p.nombre, p.rol,
                pu.codigo_alumno AS codigo, pu.ciclo_actual AS "cicloActual",
                pu.vinculado_blackboard AS "vinculadoBlackboard"
         FROM perfil p
         LEFT JOIN perfil_universitario pu ON pu.id_perfil = p.id_perfil
         WHERE p.id_perfil = $1
         LIMIT 1`,
        [idPerfil],
      );
      const profile = profiles[0];
      if (!profile || profile.rol !== 'ALUMNO' || profile.vinculadoBlackboard !== true) {
        return {linked: false};
      }

      const [courseResult, scheduleResult, activityResult] = await Promise.all([
        pool.query(
          `SELECT DISTINCT c.codigo_curso AS "codigoCurso", c.nombre,
                  c.tasa_aprobacion AS "tasaAprobacion", c.evaluaciones,
                  c.nota_minima_aprobatoria AS "notaMinimaAprobatoria"
           FROM curso c
           WHERE EXISTS (
             SELECT 1 FROM horario h
             WHERE h.id_perfil = $1 AND h.codigo_curso = c.codigo_curso
               AND h.tipo_horario = 'CLASE'
           ) OR EXISTS (
             SELECT 1 FROM actividad a
             WHERE a.id_perfil = $1 AND a.codigo_curso = c.codigo_curso
               AND a.origen = 'BLACKBOARD'
           )
           ORDER BY c.codigo_curso`,
          [idPerfil],
        ),
        pool.query(
          `SELECT h.codigo_curso AS "codigoCurso", c.nombre AS "curso",
                  h.dia_semana AS "diaSemana", h.hora_inicio AS "horaInicio",
                  h.hora_fin AS "horaFin", h.aula
           FROM horario h
           LEFT JOIN curso c ON c.codigo_curso = h.codigo_curso
           WHERE h.id_perfil = $1 AND h.tipo_horario = 'CLASE'
           ORDER BY h.dia_semana, h.hora_inicio`,
          [idPerfil],
        ),
        pool.query(
          `SELECT a.codigo_curso AS "codigoCurso", c.nombre AS "curso",
                  a.tipo_actividad AS "tipoActividad", a.titulo, a.fecha,
                  a.peso, a.nota, a.estado
           FROM actividad a
           LEFT JOIN curso c ON c.codigo_curso = a.codigo_curso
           WHERE a.id_perfil = $1 AND a.origen = 'BLACKBOARD'
           ORDER BY a.fecha NULLS LAST, a.titulo`,
          [idPerfil],
        ),
      ]);

      return {
        linked: true,
        student: {codigo: profile.codigo, cicloActual: profile.cicloActual},
        courses: courseResult.rows,
        schedules: scheduleResult.rows,
        activities: activityResult.rows,
      };
    },
  };
}

const repository = createAcademicContextRepository();
export const getAcademicContext = idPerfil => repository.getAcademicContext(idPerfil);