import {blackboardPool} from '../db/pools.js';

export function createMockBlackboardRepository(pool = blackboardPool) {
  return {
    async findStudent(codigoAlumno) {
      const {rows} = await pool.query(
        `SELECT codigo_alumno AS "codigoAlumno", nombres, apellidos,
                correo_institucional AS "correoInstitucional", carrera,
                ciclo_actual AS "cicloActual", estado
         FROM bb_alumnos
         WHERE codigo_alumno = $1 AND estado = 'ACTIVO'
         LIMIT 1`,
        [codigoAlumno],
      );
      return rows[0] ?? null;
    },

    async createAuthorizationCode({code, codigoAlumno, redirectUri, expiresAt}) {
      await pool.query(
        `INSERT INTO bb_oauth_codes (code, codigo_alumno, redirect_uri, expires_at)
         VALUES ($1, $2, $3, $4)`,
        [code, codigoAlumno, redirectUri, expiresAt],
      );
    },

    async consumeAuthorizationCode(code, codigoAlumno) {
      const {rows} = await pool.query(
        `UPDATE bb_oauth_codes
         SET consumed_at = NOW()
         WHERE code = $1 AND codigo_alumno = $2
           AND expires_at > NOW() AND consumed_at IS NULL
         RETURNING codigo_alumno AS "codigoAlumno"`,
        [code, codigoAlumno],
      );
      return rows[0] ?? null;
    },

    async getAcademicData(codigoAlumno) {
      const [studentResult, coursesResult, schedulesResult, gradesResult, evaluationsResult, materialsResult] = await Promise.all([
        pool.query(
          `SELECT codigo_alumno AS "codigoAlumno", nombres, apellidos,
                  correo_institucional AS "correoInstitucional", carrera,
                  ciclo_actual AS "cicloActual", estado
           FROM bb_alumnos WHERE codigo_alumno = $1 AND estado = 'ACTIVO'`,
          [codigoAlumno],
        ),
        pool.query(
          `SELECT c.codigo_curso AS "codigoCurso", c.nombre, c.docente,
                  c.creditos, c.seccion, c.periodo_academico AS "periodoAcademico",
                  m.estado
           FROM bb_matriculas m
           JOIN bb_cursos c ON c.codigo_curso = m.codigo_curso
           WHERE m.codigo_alumno = $1 AND m.estado = 'MATRICULADO'
           ORDER BY c.codigo_curso`,
          [codigoAlumno],
        ),
        pool.query(
          `SELECT h.id_horario AS "idHorario", h.codigo_curso AS "codigoCurso",
                  h.dia_semana AS "diaSemana", h.hora_inicio AS "horaInicio",
                  h.hora_fin AS "horaFin", h.aula, h.tipo_horario AS "tipoHorario"
           FROM bb_horarios h
           JOIN bb_matriculas m ON m.codigo_curso = h.codigo_curso
           WHERE m.codigo_alumno = $1 AND m.estado = 'MATRICULADO'
           ORDER BY h.dia_semana, h.hora_inicio`,
          [codigoAlumno],
        ),
        pool.query(
          `SELECT g.id_calificacion AS "idCalificacion", g.codigo_curso AS "codigoCurso",
                  g.id_evaluacion AS "idEvaluacion", e.titulo, e.tipo,
                  e.fecha_examen AS "fechaExamen", e.peso, g.nota,
                  g.fecha_registro AS "fechaRegistro"
           FROM bb_calificaciones g
           JOIN bb_evaluaciones e ON e.id_evaluacion = g.id_evaluacion
           JOIN bb_matriculas m ON m.codigo_alumno = g.codigo_alumno
             AND m.codigo_curso = g.codigo_curso AND m.estado = 'MATRICULADO'
           WHERE g.codigo_alumno = $1
           ORDER BY e.fecha_examen`,
          [codigoAlumno],
        ),
        pool.query(
          `SELECT e.id_evaluacion AS "idEvaluacion", e.codigo_curso AS "codigoCurso",
                  e.titulo, e.tipo, e.fecha_examen AS "fechaExamen", e.peso
           FROM bb_evaluaciones e
           JOIN bb_matriculas m ON m.codigo_curso = e.codigo_curso
           WHERE m.codigo_alumno = $1 AND m.estado = 'MATRICULADO'
             AND e.fecha_examen >= CURRENT_DATE
           ORDER BY e.fecha_examen`,
          [codigoAlumno],
        ),
        pool.query(
          `SELECT a.id_material AS "idMaterial", a.codigo_curso AS "codigoCurso",
                  a.titulo, a.formato, a.nombre_archivo AS "nombreArchivo", a.url,
                  a.descripcion
           FROM bb_materiales a
           JOIN bb_matriculas m ON m.codigo_curso = a.codigo_curso
           WHERE m.codigo_alumno = $1 AND m.estado = 'MATRICULADO'
           ORDER BY a.codigo_curso, a.titulo`,
          [codigoAlumno],
        ),
      ]);

      return {
        student: studentResult.rows[0] ?? null,
        courses: coursesResult.rows,
        schedules: schedulesResult.rows,
        grades: gradesResult.rows,
        evaluations: evaluationsResult.rows,
        materials: materialsResult.rows,
      };
    },
  };
}