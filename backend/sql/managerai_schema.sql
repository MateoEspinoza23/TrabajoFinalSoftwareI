CREATE TABLE IF NOT EXISTS perfil (
  id_perfil UUID PRIMARY KEY,
  nombre VARCHAR(200) NOT NULL,
  correo_institucional VARCHAR(320) NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  rol VARCHAR(40) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS perfil_universitario (
  id_perfil UUID PRIMARY KEY REFERENCES perfil(id_perfil),
  codigo_alumno VARCHAR(32) NOT NULL UNIQUE,
  ciclo_actual SMALLINT NOT NULL,
  vinculado_blackboard BOOLEAN NOT NULL DEFAULT FALSE,
  blackboard_token TEXT,
  blackboard_synced_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS perfil_bienestar (
  id_perfil UUID PRIMARY KEY REFERENCES perfil(id_perfil),
  codigo_personal VARCHAR(32) NOT NULL UNIQUE,
  area VARCHAR(120) NOT NULL,
  nivel_acceso VARCHAR(40) NOT NULL
);

CREATE TABLE IF NOT EXISTS sesion (
  token TEXT PRIMARY KEY,
  id_perfil UUID NOT NULL REFERENCES perfil(id_perfil),
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS curso (
  codigo_curso VARCHAR(40) PRIMARY KEY,
  nombre VARCHAR(200) NOT NULL,
  tasa_aprobacion NUMERIC(5, 2),
  evaluaciones JSONB,
  nota_minima_aprobatoria NUMERIC(5, 2) NOT NULL DEFAULT 11
);

CREATE TABLE IF NOT EXISTS horario (
  id_horario UUID PRIMARY KEY,
  id_perfil UUID NOT NULL REFERENCES perfil(id_perfil),
  codigo_curso VARCHAR(40) REFERENCES curso(codigo_curso),
  tipo_horario VARCHAR(40) NOT NULL DEFAULT 'CLASE',
  dia_semana SMALLINT NOT NULL,
  hora_inicio TIME NOT NULL,
  hora_fin TIME NOT NULL,
  aula VARCHAR(100)
);

CREATE TABLE IF NOT EXISTS actividad (
  id_actividad UUID PRIMARY KEY,
  id_perfil UUID NOT NULL REFERENCES perfil(id_perfil),
  codigo_curso VARCHAR(40) REFERENCES curso(codigo_curso),
  tipo_actividad VARCHAR(60) NOT NULL,
  titulo VARCHAR(240) NOT NULL,
  fecha TIMESTAMPTZ,
  peso NUMERIC(6, 2),
  nota NUMERIC(6, 2),
  estado VARCHAR(40) NOT NULL,
  origen VARCHAR(40) NOT NULL DEFAULT 'MANUAL'
);

CREATE TABLE IF NOT EXISTS recordatorio (
  id_recordatorio UUID PRIMARY KEY,
  id_perfil UUID NOT NULL REFERENCES perfil(id_perfil),
  id_actividad UUID NOT NULL REFERENCES actividad(id_actividad),
  tipo_aviso VARCHAR(40) NOT NULL,
  contenido TEXT NOT NULL,
  enviado BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE TABLE IF NOT EXISTS conversacion (
  id_conversacion UUID PRIMARY KEY,
  id_perfil UUID NOT NULL REFERENCES perfil(id_perfil),
  fecha_inicio TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  estado VARCHAR(40) NOT NULL DEFAULT 'ACTIVA',
  last_interaction_id TEXT
);

CREATE TABLE IF NOT EXISTS mensaje (
  id_mensaje UUID PRIMARY KEY,
  id_conversacion UUID NOT NULL REFERENCES conversacion(id_conversacion),
  tema VARCHAR(240),
  contenido TEXT NOT NULL,
  emisor VARCHAR(40) NOT NULL,
  fecha_hora TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS archivo (
  id_archivo UUID PRIMARY KEY,
  id_mensaje UUID NOT NULL REFERENCES mensaje(id_mensaje),
  codigo_curso VARCHAR(40) REFERENCES curso(codigo_curso),
  nombre_archivo VARCHAR(255) NOT NULL,
  formato VARCHAR(80) NOT NULL,
  legible BOOLEAN NOT NULL,
  texto_extraido TEXT
);

CREATE TABLE IF NOT EXISTS resumen (
  id_resumen UUID PRIMARY KEY,
  id_archivo UUID NOT NULL REFERENCES archivo(id_archivo),
  contenido TEXT NOT NULL,
  puntos_clave JSONB
);

CREATE TABLE IF NOT EXISTS alerta_rendimiento (
  id_alerta UUID PRIMARY KEY,
  id_alumno UUID NOT NULL REFERENCES perfil_universitario(id_perfil),
  id_bienestar UUID NOT NULL REFERENCES perfil_bienestar(id_perfil),
  codigo_curso VARCHAR(40) NOT NULL REFERENCES curso(codigo_curso),
  promedio NUMERIC(5, 2),
  prioridad VARCHAR(40) NOT NULL
);

CREATE TABLE IF NOT EXISTS espacio_estudio (
  id_espacio UUID PRIMARY KEY,
  nombre VARCHAR(200) NOT NULL,
  edificio VARCHAR(120) NOT NULL,
  piso VARCHAR(40) NOT NULL
);

CREATE TABLE IF NOT EXISTS reserva (
  id_reserva UUID PRIMARY KEY,
  id_perfil UUID NOT NULL REFERENCES perfil(id_perfil),
  id_espacio UUID NOT NULL REFERENCES espacio_estudio(id_espacio),
  fecha DATE NOT NULL,
  hora_inicio TIME NOT NULL,
  hora_fin TIME NOT NULL
);

CREATE TABLE IF NOT EXISTS separacion_libro (
  id_separacion UUID PRIMARY KEY,
  id_perfil UUID NOT NULL REFERENCES perfil(id_perfil),
  titulo_libro VARCHAR(255) NOT NULL,
  codigo_retiro VARCHAR(80) NOT NULL
);

CREATE TABLE IF NOT EXISTS anexo_oficina (
  id_anexo UUID PRIMARY KEY,
  oficina VARCHAR(160) NOT NULL,
  numero_anexo VARCHAR(40) NOT NULL
);