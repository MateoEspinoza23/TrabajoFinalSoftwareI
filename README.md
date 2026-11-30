# ManagerAI — Sprint 01 v0.4.1
Prototipo universitario local. El login, las sesiones, conversaciones y mensajes usan PostgreSQL. La vinculación consume un simulador local de la API de Blackboard; no hay conexión con Blackboard real. El chat usa el contexto académico sincronizado del alumno cuando su cuenta está vinculada. No introducir credenciales ni datos académicos personales reales.

## Corrección v0.4.1
- Error 429: reconoce RateLimitError, status numérico o textual, causas anidadas y RESOURCE_EXHAUSTED. Devuelve el aviso específico de cuota agotada; no redirige al login.
- Diagnóstico seguro: la terminal del backend muestra categoría, tipo de excepción reconocido, código HTTP del proveedor (si se conoce), código HTTP local y duración en milisegundos. No imprime mensajes originales, consultas, claves, cabeceras, identificadores de sesión ni trazas.
- Gemini usa `ai.models.generateContent` del SDK `@google/genai`, con `systemInstruction`, historial persistido y contexto académico del perfil autenticado. Timeout y reintentos se configuran en el cliente.
- El error 429 que se obtuvo desde la terminal confirma que Google rechazó esa solicitud por cuota; el código anterior ya reconocía un 429 directo, por lo que no es posible confirmar retrospectivamente qué excepción produjo el 502 mostrado en el navegador.
- No se restablece la cuota de Google con esta actualización; no se realizan reintentos automáticos. Los límites locales y la sesión siguen siendo temporales.

### Actualizar desde v0.4.0
Detener ambas terminales (Ctrl+C), descomprimir el nuevo ZIP en una carpeta independiente, abrirla en VS Code y copiar tu `.env` anterior únicamente a la nueva carpeta `backend/` (no a `.env.example`). Si no conservas el archivo, crear `.env` desde `.env.example`. No se incluye una clave real en el ZIP. Instalar dependencias en las dos carpetas con `npm install` y ejecutar ambas como se indica abajo. No es necesario generar otra API Key.

### Diagnóstico de la cuota
Si Google devuelve un 429 por cuota diaria, el chat debe mostrar «En este momento he alcanzado temporalmente mi límite de consultas. Por favor, inténtalo nuevamente más tarde.» En la terminal del backend aparecerá un registro de este tipo (ejemplo, no medición real):
```text
[ManagerAI] {"event":"chat_error","source":"gemini","category":"provider_quota_daily","errorType":"RateLimitError","providerStatus":429,"httpStatus":429,"elapsedMs":123}
```
`provider_rate_limit` indica un 429 remoto cuyo periodo exacto no se pudo identificar; `local_daily_limit`, `local_rate_limit` y `local_concurrency` identifican límites propios de ManagerAI. `provider_timeout`, `provider_connection`, `provider_auth`, `provider_model`, `provider_bad_request`, `provider_server` y `provider_unknown` distinguen otros errores. Un `providerStatus` nulo indica que el código original no estaba disponible. Si la cuota diaria está agotada, no realizar consultas repetidas: esperar el restablecimiento indicado por Google y comprobar Usage de AI Studio.

## Instalación y ejecución (Windows / VS Code)
1. Descomprimir el ZIP y abrir la carpeta ManagerAI en VS Code. Instalar Node.js LTS compatible con Vite 7 (22.12+), npm. Comprobar `node -v` y `npm -v`.
2. Copiar `backend/.env.example` a `backend/.env` (PowerShell desde la raíz: `Copy-Item backend/.env.example backend/.env`). Configurar `GEMINI_API_KEY`, `DATABASE_URL` y `BLACKBOARD_DATABASE_URL`; las dos URLs PostgreSQL deben apuntar a bases separadas llamadas `managerai_db` y `blackboard_sim_db`, creadas previamente. `BLACKBOARD_API_BASE_URL` puede quedar vacío para usar el simulador local. No compartir claves ni modificar `.env.example` con valores reales.
3. Terminal 1 desde la raíz: `cd backend`, `npm install`, `npm run db:setup`, `npm run dev`. `db:setup` crea las tablas y datos de desarrollo en ambas bases; requiere permisos para crear tablas e insertar registros. No crea las bases PostgreSQL.
4. Terminal 2 desde la raíz: `cd frontend`, `npm install`, `npm run dev`.
5. Abrir http://localhost:5173. Mantener ambas terminales abiertas. Backend local en puerto 3001. Si cambia `.env`, reiniciar el backend. Detener versiones previas con Ctrl+C.

## Análisis estático y CI
Ejecuta ESLint y las suites desde la raíz del repositorio:
```powershell
npm --prefix backend run lint
npm --prefix frontend run lint
npm --prefix backend test
npm --prefix frontend test
npm --prefix frontend run build
```
GitHub Actions ejecuta esos mismos checks en pull requests hacia `main` y en cada push a `main`, usando Node.js 22.12. El workflow está en `.github/workflows/ci.yml` y no requiere secretos ni conexión a PostgreSQL para sus pruebas unitarias.

## Despliegue en Render
Crear un único **Web Service** con la raíz del repositorio como Root Directory. El backend sirve `frontend/dist` si el build existe; en desarrollo, si no está presente, Express sigue iniciando normalmente.

**Build Command**:
```sh
npm --prefix backend ci --omit=dev && npm --prefix frontend ci --include=dev && npm --prefix frontend run build
```

**Start Command**:
```sh
npm --prefix backend start
```

Configurar `NODE_ENV=production`, `GEMINI_API_KEY`, `DATABASE_URL`, `BLACKBOARD_DATABASE_URL` y `BLACKBOARD_SIMULATE_OUTAGE=false` en el Environment del servicio. Las URLs PostgreSQL deben apuntar a las dos bases separadas. Dejar `BLACKBOARD_API_BASE_URL` sin definir para usar `http://127.0.0.1:${PORT}/mock-blackboard` dentro del mismo servicio. Render proporciona `PORT`; con `NODE_ENV=production`, Express escucha en `0.0.0.0`. `HOST` permite sobrescribir ese host si el proveedor lo requiere.

## Prueba de conexión real
Ingresar con un usuario semilla (por ejemplo, código 20231234 y contraseña de prueba `prueba123`), abrir «Vincular cuenta con Blackboard» y elegir «Autorizar acceso». Debe volver al chat con confirmación y los datos deben quedar sincronizados en ManagerAI. El simulador consulta solo `blackboard_sim_db`; el chat lee el contexto sincronizado desde `managerai_db`. Para comprobar DOD-12, configurar `BLACKBOARD_SIMULATE_OUTAGE=true` y reiniciar el backend: la autorización debe mostrar indisponibilidad y permitir continuar en versión limitada. Sesiones, conversaciones y mensajes persisten en PostgreSQL; la sesión dura 8 horas.

## Configuración
SDK oficial @google/genai 3.6.1, método `models.generateContent`, modelo configurado por `GEMINI_MODEL` (por defecto `models/gemini-4-hydrogen`), límite de 2048 tokens de salida y registry preparado para tools futuras. La disponibilidad del modelo y la facturación dependen del proyecto Google; comprobarlos en AI Studio. No se cambia de modelo automáticamente ni se activa facturación. No usar datos reales: Google puede retener y tratar las interacciones. El reset local no borra datos almacenados por Google.

## Límites
4000 caracteres, 3 solicitudes/minuto/sesión, 4/minuto globales, 20 por ventana móvil de 24 horas, 2 simultáneas globales, 1 por sesión, timeout SDK 60 segundos, sin reintentos automáticos ni continuación automática. Se contabilizan intentos admitidos, incluso fallidos. Contadores en memoria; reiniciar no restaura cuota Google. Ventana móvil más conservadora que el día de cuota Google. No hay límite fijo de interacciones; umbral conservador de contexto 60000 (máximo entre bytes UTF-8 visibles acumulados y último uso de tokens informado por Google). No es una medición exacta de tokens ni un control TPM exacto. Al llegar al umbral se informa al usuario sin borrar el historial; iniciar sesión nueva. Las variables de límites pueden reducirse hasta los máximos aprobados, valores inválidos vuelven al predeterminado.

## Arquitectura y cambios
Backend: `server.js` monta autenticación, chat persistente y rutas Blackboard; `db/chatRepository.js` gestiona conversaciones/mensajes y `db/academicContextRepository.js` devuelve solo el contexto del perfil autenticado. `ai/moderation.js` filtra seguridad y ámbito localmente; `gemini.js` envía historial e instrucciones con `generateContent`; `ai/toolsRegistry.js` reserva el contrato de tools. `POST /api/chat/reset` archiva la conversación actual y crea otra. `POST /api/blackboard/authorize` completa/rechaza consentimiento y `POST /api/blackboard/sync` vuelve a sincronizar. `BLACKBOARD_SIMULATE_OUTAGE=true` simula indisponibilidad.
Frontend: ChatScreen recupera historial, permite nueva conversación, vinculación limitada y cerrar sesión desde un menú; muestra nombre y estado de vínculo. Renderiza Markdown sin ejecutar HTML ni cargar imágenes/enlaces generados. Shift+Enter inserta salto de línea.

## Pruebas
Las pruebas usan proveedores y repositorios inyectados para ejecutarse sin credenciales ni bases disponibles; el build valida el empaquetado estático servido por Render. La moderación determinística es un filtro rápido, no un clasificador semántico exhaustivo ni una garantía absoluta contra evasión.

Documentación: https://ai.google.dev/gemini-api/docs/interactions-overview ; https://googleapis.github.io/js-genai/ ; https://www.npmjs.com/package/@google/genai

Referencias de la corrección: https://github.com/googleapis/js-genai/blob/v3.6.1/src/gaos/google-genai.ts ; https://github.com/googleapis/js-genai/blob/v3.6.1/src/gaos/lib/retries.ts .
