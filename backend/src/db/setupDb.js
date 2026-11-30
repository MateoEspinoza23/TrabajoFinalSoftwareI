import bcrypt from 'bcryptjs';
import {readFile} from 'node:fs/promises';
import {blackboardPool, manageraiPool} from './pools.js';

const manageraiSchemaPath = new URL('../../sql/managerai_schema.sql', import.meta.url);
const blackboardSchemaPath = new URL('../../sql/blackboard_schema.sql', import.meta.url);
const passwordHash = await bcrypt.hash('prueba123', 10);

function requireDatabaseUrls() {
  const managerai = process.env.DATABASE_URL;
  const blackboard = process.env.BLACKBOARD_DATABASE_URL;
  if (!managerai || !blackboard) {
    throw new Error('DATABASE_URL and BLACKBOARD_DATABASE_URL must both be configured.');
  }

  const managerUrl = new URL(managerai);
  const blackboardUrl = new URL(blackboard);
  const endpoint = url => `${url.protocol}//${url.hostname}:${url.port || '5432'}${url.pathname}`;
  if (endpoint(managerUrl) === endpoint(blackboardUrl)) {
    throw new Error('DATABASE_URL and BLACKBOARD_DATABASE_URL must point to separate databases.');
  }
}

async function withTransaction(pool, callback) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await callback(client);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

async function seedManagerAI(client) {
  const students = [
    {id: '10000000-0000-4000-8000-000000000001', code: '20231234', name: 'Valeria Salazar', email: 'valeria.salazar.20231234@example.test', cycle: 6},
    {id: '10000000-0000-4000-8000-000000000002', code: '20233590', name: 'Diego Mendoza', email: 'diego.mendoza.20233590@example.test', cycle: 5},
    {id: '10000000-0000-4000-8000-000000000003', code: '20241422', name: 'Luciana Paredes', email: 'luciana.paredes.20241422@example.test', cycle: 3},
  ];

  for (const student of students) {
    await client.query(
      `INSERT INTO perfil (id_perfil, nombre, correo_institucional, password_hash, rol)
       VALUES ($1, $2, $3, $4, 'ALUMNO')
       ON CONFLICT (id_perfil) DO UPDATE SET nombre = EXCLUDED.nombre,
         correo_institucional = EXCLUDED.correo_institucional, password_hash = EXCLUDED.password_hash,
         rol = EXCLUDED.rol`,
      [student.id, student.name, student.email, passwordHash],
    );
    await client.query(
      `INSERT INTO perfil_universitario (id_perfil, codigo_alumno, ciclo_actual)
       VALUES ($1, $2, $3)
       ON CONFLICT (id_perfil) DO UPDATE SET codigo_alumno = EXCLUDED.codigo_alumno,
         ciclo_actual = EXCLUDED.ciclo_actual`,
      [student.id, student.code, student.cycle],
    );
  }

  const wellbeingId = '20000000-0000-4000-8000-000000000001';
  await client.query(
    `INSERT INTO perfil (id_perfil, nombre, correo_institucional, password_hash, rol)
     VALUES ($1, 'Equipo de Bienestar', 'bienestar@example.test', $2, 'BIENESTAR')
     ON CONFLICT (id_perfil) DO UPDATE SET nombre = EXCLUDED.nombre,
       correo_institucional = EXCLUDED.correo_institucional, password_hash = EXCLUDED.password_hash,
       rol = EXCLUDED.rol`,
    [wellbeingId, passwordHash],
  );
  await client.query(
    `INSERT INTO perfil_bienestar (id_perfil, codigo_personal, area, nivel_acceso)
     VALUES ($1, 'BIE0001', 'Bienestar Estudiantil', 'ADMIN')
     ON CONFLICT (id_perfil) DO UPDATE SET codigo_personal = EXCLUDED.codigo_personal,
       area = EXCLUDED.area, nivel_acceso = EXCLUDED.nivel_acceso`,
    [wellbeingId],
  );

  const spaces = [
    ['30000000-0000-4000-8000-000000000001', 'Biblioteca nueva', 'Biblioteca', '1'],
    ['30000000-0000-4000-8000-000000000002', 'Edificio F2', 'Edificio F2', '2'],
    ['30000000-0000-4000-8000-000000000003', 'Edificio I2', 'Edificio I2', '2'],
  ];
  for (const space of spaces) {
    await client.query(
      `INSERT INTO espacio_estudio (id_espacio, nombre, edificio, piso) VALUES ($1, $2, $3, $4)
       ON CONFLICT (id_espacio) DO UPDATE SET nombre = EXCLUDED.nombre,
         edificio = EXCLUDED.edificio, piso = EXCLUDED.piso`,
      space,
    );
  }

  const annexes = [
    ['40000000-0000-4000-8000-000000000001', 'Bienestar Estudiantil', '3201'],
    ['40000000-0000-4000-8000-000000000002', 'Secretaría Académica', '3102'],
    ['40000000-0000-4000-8000-000000000003', 'Biblioteca', '3303'],
  ];
  for (const annex of annexes) {
    await client.query(
      `INSERT INTO anexo_oficina (id_anexo, oficina, numero_anexo) VALUES ($1, $2, $3)
       ON CONFLICT (id_anexo) DO UPDATE SET oficina = EXCLUDED.oficina,
         numero_anexo = EXCLUDED.numero_anexo`,
      annex,
    );
  }
}

async function seedBlackboard(client) {
  const students = [
    ['20231234', 'Valeria', 'Salazar', 'valeria.salazar.20231234@example.test', 'Ingeniería de Sistemas', 6],
    ['20233590', 'Diego', 'Mendoza', 'diego.mendoza.20233590@example.test', 'Ingeniería Industrial', 5],
    ['20241422', 'Luciana', 'Paredes', 'luciana.paredes.20241422@example.test', 'Ingeniería de Sistemas', 3],
  ];
  for (const student of students) {
    await client.query(
      `INSERT INTO bb_alumnos (codigo_alumno, nombres, apellidos, correo_institucional, carrera, ciclo_actual)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (codigo_alumno) DO UPDATE SET nombres = EXCLUDED.nombres,
         apellidos = EXCLUDED.apellidos, correo_institucional = EXCLUDED.correo_institucional,
         carrera = EXCLUDED.carrera, ciclo_actual = EXCLUDED.ciclo_actual`,
      student,
    );
  }

  const courses = [
    ['ISW-301', 'Ingeniería de Software', 'Mariana Torres', 4, 'A', '2026-2'],
    ['MAT-230', 'Cálculo 3', 'Jorge Rivas', 4, 'B', '2026-2'],
    ['IO-310', 'Investigación de Operaciones', 'Patricia León', 3, 'A', '2026-2'],
    ['ERP-410', 'Sistemas ERP', 'Andrés Vega', 3, 'A', '2026-2'],
  ];
  for (const course of courses) {
    await client.query(
      `INSERT INTO bb_cursos (codigo_curso, nombre, docente, creditos, seccion, periodo_academico)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (codigo_curso) DO UPDATE SET nombre = EXCLUDED.nombre,
         docente = EXCLUDED.docente, creditos = EXCLUDED.creditos,
         seccion = EXCLUDED.seccion, periodo_academico = EXCLUDED.periodo_academico`,
      course,
    );
  }

  const enrollments = [];
  for (const [studentIndex, student] of students.entries()) {
    for (const [courseIndex, course] of courses.entries()) {
      enrollments.push([
        `50000000-0000-4000-8000-${String(studentIndex * courses.length + courseIndex + 1).padStart(12, '0')}`,
        student[0], course[0], '2026-2',
      ]);
    }
  }
  for (const enrollment of enrollments) {
    await client.query(
      `INSERT INTO bb_matriculas (id_matricula, codigo_alumno, codigo_curso, periodo_academico)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (id_matricula) DO UPDATE SET codigo_alumno = EXCLUDED.codigo_alumno,
         codigo_curso = EXCLUDED.codigo_curso, periodo_academico = EXCLUDED.periodo_academico`,
      enrollment,
    );
  }

  const schedules = [
    ['60000000-0000-4000-8000-000000000001', 'ISW-301', 1, '09:00', '11:00', 'F2-301'],
    ['60000000-0000-4000-8000-000000000002', 'ISW-301', 3, '09:00', '11:00', 'F2-301'],
    ['60000000-0000-4000-8000-000000000003', 'MAT-230', 2, '08:00', '10:00', 'I2-204'],
    ['60000000-0000-4000-8000-000000000004', 'MAT-230', 4, '08:00', '10:00', 'I2-204'],
    ['60000000-0000-4000-8000-000000000005', 'IO-310', 2, '14:00', '16:00', 'F2-410'],
    ['60000000-0000-4000-8000-000000000006', 'IO-310', 5, '14:00', '16:00', 'F2-410'],
    ['60000000-0000-4000-8000-000000000007', 'ERP-410', 3, '16:00', '18:00', 'I2-305'],
    ['60000000-0000-4000-8000-000000000008', 'ERP-410', 5, '16:00', '18:00', 'I2-305'],
  ];
  for (const schedule of schedules) {
    await client.query(
      `INSERT INTO bb_horarios (id_horario, codigo_curso, dia_semana, hora_inicio, hora_fin, aula)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (id_horario) DO UPDATE SET codigo_curso = EXCLUDED.codigo_curso,
         dia_semana = EXCLUDED.dia_semana, hora_inicio = EXCLUDED.hora_inicio,
         hora_fin = EXCLUDED.hora_fin, aula = EXCLUDED.aula`,
      schedule,
    );
  }

  const evaluations = [
    ['70000000-0000-4000-8000-000000000001', 'ISW-301', 'Práctica calificada 1', 'PRACTICA', 10, 20],
    ['70000000-0000-4000-8000-000000000002', 'ISW-301', 'Proyecto de curso', 'PROYECTO', 24, 35],
    ['70000000-0000-4000-8000-000000000003', 'ISW-301', 'Examen final', 'EXAMEN', 40, 45],
    ['70000000-0000-4000-8000-000000000004', 'MAT-230', 'Práctica calificada 1', 'PRACTICA', 14, 25],
    ['70000000-0000-4000-8000-000000000005', 'MAT-230', 'Examen final', 'EXAMEN', 42, 50],
    ['70000000-0000-4000-8000-000000000006', 'IO-310', 'Examen parcial', 'EXAMEN', 18, 40],
    ['70000000-0000-4000-8000-000000000007', 'ERP-410', 'Caso aplicado', 'PRACTICA', 21, 30],
    ['70000000-0000-4000-8000-000000000008', 'ERP-410', 'Examen final', 'EXAMEN', 50, 50],
  ];
  for (const [id, courseCode, title, type, days, weight] of evaluations) {
    await client.query(
      `INSERT INTO bb_evaluaciones (id_evaluacion, codigo_curso, titulo, tipo, fecha_examen, peso)
       VALUES ($1, $2, $3, $4, CURRENT_DATE + $5::integer, $6)
       ON CONFLICT (id_evaluacion) DO UPDATE SET codigo_curso = EXCLUDED.codigo_curso,
         titulo = EXCLUDED.titulo, tipo = EXCLUDED.tipo,
         fecha_examen = EXCLUDED.fecha_examen, peso = EXCLUDED.peso`,
      [id, courseCode, title, type, days, weight],
    );
  }

  const grades = [
    ['20231234', 'ISW-301', '70000000-0000-4000-8000-000000000001', 16],
    ['20231234', 'ISW-301', '70000000-0000-4000-8000-000000000002', 17],
    ['20231234', 'ISW-301', '70000000-0000-4000-8000-000000000003', 15],
    ['20233590', 'ISW-301', '70000000-0000-4000-8000-000000000001', 14],
    ['20233590', 'ISW-301', '70000000-0000-4000-8000-000000000002', 15],
    ['20233590', 'ISW-301', '70000000-0000-4000-8000-000000000003', 12],
    ['20241422', 'ISW-301', '70000000-0000-4000-8000-000000000001', 18],
    ['20241422', 'ISW-301', '70000000-0000-4000-8000-000000000002', 18],
    ['20241422', 'ISW-301', '70000000-0000-4000-8000-000000000003', 17],
    ['20231234', 'MAT-230', '70000000-0000-4000-8000-000000000004', 13],
    ['20233590', 'MAT-230', '70000000-0000-4000-8000-000000000004', 11],
    ['20241422', 'MAT-230', '70000000-0000-4000-8000-000000000004', 15],
    ['20231234', 'ERP-410', '70000000-0000-4000-8000-000000000007', 16],
    ['20233590', 'ERP-410', '70000000-0000-4000-8000-000000000007', 14],
    ['20241422', 'ERP-410', '70000000-0000-4000-8000-000000000007', 17],
  ];
  for (const [studentCode, courseCode, evaluationId, grade] of grades) {
    const id = `80000000-0000-4000-8000-${studentCode.slice(-4)}${evaluationId.slice(-4)}0000`;
    await client.query(
      `INSERT INTO bb_calificaciones (id_calificacion, codigo_alumno, codigo_curso, id_evaluacion, nota)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (codigo_alumno, id_evaluacion) DO UPDATE SET codigo_curso = EXCLUDED.codigo_curso,
         nota = EXCLUDED.nota`,
      [id, studentCode, courseCode, evaluationId, grade],
    );
  }

  const materials = [
    ['90000000-0000-4000-8000-000000000001', 'ISW-301', 'Sílabos e introducción', 'PDF', 'isw-silabo.pdf', 'https://blackboard.example.test/materiales/isw-silabo.pdf', 'Sílabos y objetivos del curso'],
    ['90000000-0000-4000-8000-000000000002', 'ISW-301', 'Patrones de diseño', 'PDF', 'patrones-diseno.pdf', 'https://blackboard.example.test/materiales/patrones-diseno.pdf', 'Material de la unidad 2'],
    ['90000000-0000-4000-8000-000000000003', 'ISW-301', 'Grabación de clase', 'VIDEO', 'clase-arquitectura.mp4', 'https://blackboard.example.test/materiales/clase-arquitectura.mp4', 'Sesión sobre arquitectura'],
    ['90000000-0000-4000-8000-000000000004', 'MAT-230', 'Guía de integrales múltiples', 'PDF', 'integrales-multiples.pdf', 'https://blackboard.example.test/materiales/integrales-multiples.pdf', 'Guía de ejercicios'],
    ['90000000-0000-4000-8000-000000000005', 'IO-310', 'Introducción a la investigación operativa', 'PDF', 'io-introduccion.pdf', 'https://blackboard.example.test/materiales/io-introduccion.pdf', 'Lectura inicial del curso'],
  ];
  for (const material of materials) {
    await client.query(
      `INSERT INTO bb_materiales (id_material, codigo_curso, titulo, formato, nombre_archivo, url, descripcion)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (id_material) DO UPDATE SET codigo_curso = EXCLUDED.codigo_curso,
         titulo = EXCLUDED.titulo, formato = EXCLUDED.formato,
         nombre_archivo = EXCLUDED.nombre_archivo, url = EXCLUDED.url,
         descripcion = EXCLUDED.descripcion`,
      material,
    );
  }
}

async function setup() {
  const managerai = process.env.DATABASE_URL;
  const blackboard = process.env.BLACKBOARD_DATABASE_URL;
  if (!managerai || !blackboard) {
    throw new Error('DATABASE_URL and BLACKBOARD_DATABASE_URL must both be configured.');
  }

  const managerUrl = new URL(managerai);
  const blackboardUrl = new URL(blackboard);
  const endpoint = url => `${url.protocol}//${url.hostname}:${url.port || '5432'}${url.pathname}`;
  if (endpoint(managerUrl) === endpoint(blackboardUrl)) {
    throw new Error('DATABASE_URL and BLACKBOARD_DATABASE_URL must point to separate databases.');
  }

  const [manageraiSchema, blackboardSchema] = await Promise.all([
    readFile(manageraiSchemaPath, 'utf8'),
    readFile(blackboardSchemaPath, 'utf8'),
  ]);

  await withTransaction(manageraiPool, async client => {
    await client.query(manageraiSchema);
    await seedManagerAI(client);
  });
  await withTransaction(blackboardPool, async client => {
    await client.query(blackboardSchema);
    await seedBlackboard(client);
  });
  console.log('Database schemas and development seeds are ready.');
}

try {
  await setup();
} catch (error) {
  console.error(`Database setup failed: ${error.message}`);
  process.exitCode = 1;
} finally {
  await Promise.all([manageraiPool.end(), blackboardPool.end()]);
}