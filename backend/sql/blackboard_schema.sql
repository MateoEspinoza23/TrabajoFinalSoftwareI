CREATE TABLE IF NOT EXISTS bb_alumnos (
  codigo_alumno VARCHAR(32) PRIMARY KEY,
  nombres VARCHAR(160) NOT NULL,
  apellidos VARCHAR(160) NOT NULL,
  correo_institucional VARCHAR(320) NOT NULL UNIQUE,
  carrera VARCHAR(160) NOT NULL,
  ciclo_actual SMALLINT NOT NULL,
  estado VARCHAR(40) NOT NULL DEFAULT 'ACTIVO'
);

CREATE TABLE IF NOT EXISTS bb_cursos (
  codigo_curso VARCHAR(40) PRIMARY KEY,
  nombre VARCHAR(200) NOT NULL,
  docente VARCHAR(200) NOT NULL,
  creditos SMALLINT NOT NULL,
  seccion VARCHAR(20) NOT NULL,
  periodo_academico VARCHAR(20) NOT NULL
);

CREATE TABLE IF NOT EXISTS bb_matriculas (
  id_matricula UUID PRIMARY KEY,
  codigo_alumno VARCHAR(32) NOT NULL REFERENCES bb_alumnos(codigo_alumno),
  codigo_curso VARCHAR(40) NOT NULL REFERENCES bb_cursos(codigo_curso),
  periodo_academico VARCHAR(20) NOT NULL,
  estado VARCHAR(40) NOT NULL DEFAULT 'MATRICULADO',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (codigo_alumno, codigo_curso, periodo_academico)
);

CREATE TABLE IF NOT EXISTS bb_horarios (
  id_horario UUID PRIMARY KEY,
  codigo_curso VARCHAR(40) NOT NULL REFERENCES bb_cursos(codigo_curso),
  dia_semana SMALLINT NOT NULL,
  hora_inicio TIME NOT NULL,
  hora_fin TIME NOT NULL,
  aula VARCHAR(100) NOT NULL,
  tipo_horario VARCHAR(40) NOT NULL DEFAULT 'CLASE'
);

CREATE TABLE IF NOT EXISTS bb_evaluaciones (
  id_evaluacion UUID PRIMARY KEY,
  codigo_curso VARCHAR(40) NOT NULL REFERENCES bb_cursos(codigo_curso),
  titulo VARCHAR(200) NOT NULL,
  tipo VARCHAR(60) NOT NULL,
  fecha_examen DATE NOT NULL,
  peso NUMERIC(6, 2) NOT NULL
);

CREATE TABLE IF NOT EXISTS bb_calificaciones (
  id_calificacion UUID PRIMARY KEY,
  codigo_alumno VARCHAR(32) NOT NULL REFERENCES bb_alumnos(codigo_alumno),
  codigo_curso VARCHAR(40) NOT NULL REFERENCES bb_cursos(codigo_curso),
  id_evaluacion UUID NOT NULL REFERENCES bb_evaluaciones(id_evaluacion),
  nota NUMERIC(5, 2) NOT NULL,
  fecha_registro TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (codigo_alumno, id_evaluacion)
);

CREATE TABLE IF NOT EXISTS bb_materiales (
  id_material UUID PRIMARY KEY,
  codigo_curso VARCHAR(40) NOT NULL REFERENCES bb_cursos(codigo_curso),
  titulo VARCHAR(200) NOT NULL,
  formato VARCHAR(80) NOT NULL,
  nombre_archivo VARCHAR(255) NOT NULL,
  url TEXT NOT NULL,
  descripcion TEXT
);

CREATE TABLE IF NOT EXISTS bb_oauth_codes (
  code TEXT PRIMARY KEY,
  codigo_alumno VARCHAR(32) NOT NULL REFERENCES bb_alumnos(codigo_alumno),
  redirect_uri TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  consumed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);