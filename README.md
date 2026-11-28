# ManagerAI — Sprint 01 v0.4.1
Prototipo universitario local. Autenticación simulada; sin acceso a Blackboard. No introducir credenciales ni datos académicos personales reales. La generación utiliza Gemini, no respuestas simuladas.

## Corrección v0.4.1
- Error 429: reconoce RateLimitError, status numérico o textual, causas anidadas y RESOURCE_EXHAUSTED. Devuelve el aviso específico de cuota agotada; no redirige al login.
- Diagnóstico seguro: la terminal del backend muestra categoría, tipo de excepción reconocido, código HTTP del proveedor (si se conoce), código HTTP local y duración en milisegundos. No imprime mensajes originales, consultas, claves, cabeceras, identificadores de sesión ni trazas.
- Interactions API: se aplica `timeout_ms` (60000 ms por defecto) y `retries: {strategy: 'none'}` como segundo argumento de `interactions.create`. En el SDK 3.6.1 el `httpOptions.retryOptions` del cliente no basta para esta ruta. También se desactiva `automatic_continuation` para evitar solicitudes adicionales y respetar la cuota. Si hay texto parcial disponible, se conserva con aviso sin avanzar el contexto. No se cambia el modelo ni las instrucciones.
- El error 429 que se obtuvo desde la terminal confirma que Google rechazó esa solicitud por cuota; el código anterior ya reconocía un 429 directo, por lo que no es posible confirmar retrospectivamente qué excepción produjo el 502 mostrado en el navegador.
- No se restablece la cuota de Google con esta actualización; no se realizan reintentos automáticos. Los límites locales y la sesión siguen siendo temporales.

### Actualizar desde v0.4.0
Detener ambas terminales (Ctrl+C), descomprimir el nuevo ZIP en una carpeta independiente, abrirla en VS Code y copiar tu `.env` anterior únicamente a la nueva carpeta `backend/` (no a `.env.example`). Si no conservas el archivo, crear `.env` desde `.env.example`. No se incluye una clave real en el ZIP. Instalar dependencias en las dos carpetas con `npm install` y ejecutar ambas como se indica abajo. No es necesario generar otra API Key. El reinicio del backend borra sesiones e historial local, como antes.

### Diagnóstico de la cuota
Si Google devuelve un 429 por cuota diaria, el chat debe mostrar «En este momento he alcanzado temporalmente mi límite de consultas. Por favor, inténtalo nuevamente más tarde.» En la terminal del backend aparecerá un registro de este tipo (ejemplo, no medición real):
```text
[ManagerAI] {"event":"chat_error","source":"gemini","category":"provider_quota_daily","errorType":"RateLimitError","providerStatus":429,"httpStatus":429,"elapsedMs":123}
```
`provider_rate_limit` indica un 429 remoto cuyo periodo exacto no se pudo identificar; `local_daily_limit`, `local_rate_limit` y `local_concurrency` identifican límites propios de ManagerAI. `provider_timeout`, `provider_connection`, `provider_auth`, `provider_model`, `provider_bad_request`, `provider_server` y `provider_unknown` distinguen otros errores. Un `providerStatus` nulo indica que el código original no estaba disponible. Si la cuota diaria está agotada, no realizar consultas repetidas: esperar el restablecimiento indicado por Google y comprobar Usage de AI Studio.

## Instalación y ejecución (Windows / VS Code)
1. Descomprimir el ZIP y abrir la carpeta ManagerAI en VS Code. Instalar Node.js LTS compatible con Vite 7 (22.12+), npm. Comprobar `node -v` y `npm -v`.
2. Copiar `backend/.env.example` a `backend/.env` (PowerShell desde la raíz: `Copy-Item backend/.env.example backend/.env`). Abrir el archivo .env e introducir la clave real en `GEMINI_API_KEY=`. No usar comillas salvo que sean necesarias, no compartir la clave. No editar .env.example con la clave.
3. Terminal 1 desde la raíz: `cd backend`, `npm install`, `npm run dev`.
4. Terminal 2 desde la raíz: `cd frontend`, `npm install`, `npm run dev`.
5. Abrir http://localhost:5173. Mantener ambas terminales abiertas. Backend local en puerto 3001. Si cambia .env, reiniciar el backend. Detener versiones previas con Ctrl+C.

## Prueba de conexión real
Ingresar código 20231234 y contraseña prueba123. Pulsar Ahora no, Aceptar, Continuar con versión limitada, Aceptar. Escribir «¿Cuál es la diferencia entre una base de datos relacional y una no relacional?» y pulsar Enter. Debe aparecer una respuesta real o un error comprensible; no hay fallback simulado. Verificar consumo en Google AI Studio. Después preguntar «¿Puedes darme un ejemplo?» y comprobar que se refiere al tema previo. Recargar y volver desde Blackboard: el historial debe mantenerse. Probar una segunda sesión con ventana privada y comprobar que comienza vacía. Para reiniciar la conversación sin botón visual, iniciar sesión nueva (borrar cookies de localhost y acceder de nuevo), o utilizar POST /api/chat/reset desde un cliente autenticado. Reiniciar el backend borra todas las sesiones. El botón Salir de Blackboard no cierra sesión. La sesión dura 8 horas.

## Configuración
SDK oficial @google/genai 3.6.1 declarado, Interactions API v1beta, modelo models/gemini-4-hydrogen, thinking_level low, max_output_tokens 2048, store true, sin herramientas. La disponibilidad del modelo y la facturación gratuita dependen del proyecto Google; comprobarlos en AI Studio. No se cambia de modelo automáticamente ni se activa facturación. No usar datos reales: Google puede retener y tratar las interacciones del nivel gratuito. El reset local no borra datos almacenados por Google.

## Límites
4000 caracteres, 3 solicitudes/minuto/sesión, 4/minuto globales, 20 por ventana móvil de 24 horas, 2 simultáneas globales, 1 por sesión, timeout SDK 60 segundos, sin reintentos automáticos ni continuación automática. Se contabilizan intentos admitidos, incluso fallidos. Contadores en memoria; reiniciar no restaura cuota Google. Ventana móvil más conservadora que el día de cuota Google. No hay límite fijo de interacciones; umbral conservador de contexto 60000 (máximo entre bytes UTF-8 visibles acumulados y último uso de tokens informado por Google). No es una medición exacta de tokens ni un control TPM exacto. Al llegar al umbral se informa al usuario sin borrar el historial; iniciar sesión nueva. Las variables de límites pueden reducirse hasta los máximos aprobados, valores inválidos vuelven al predeterminado.

## Arquitectura y cambios
Backend: server.js mantiene sesiones, autenticación y rutas REST; chat.js valida y coordina; gemini.js configura SDK y extrae texto final; systemInstructions.js contiene las instrucciones completas; conversation.js conserva historial, identificador privado y límite de contexto; rateLimit.js limita solicitudes; chatErrors.js traduce errores; config.js configura límites. POST /api/chat recibe message y devuelve reply y messages; GET /api/chat/history recupera mensajes, estado de generación y longitud máxima; POST /api/chat/reset reinicia contexto local. Solo el backend utiliza la clave. No se envía código de alumno ni contraseña a Gemini. El historial de solicitudes fallidas admitidas conserva el texto del estudiante, pero no avanza el identificador de contexto. Una respuesta incompleta se muestra con aviso y no avanza el contexto remoto.
Frontend: ChatScreen.jsx conserva diseño y navegación, recupera historial y muestra Markdown mediante react-markdown; chatApi.js consume API REST; main.jsx redirige al login en expiración detectada; chat.css añade estilos Markdown. No se ejecuta HTML, ni se cargan imágenes o enlaces generados. Menú y adjuntos sin funcionalidad. Shift+Enter inserta salto de línea.

## Pruebas sin clave
`npm test` en backend y frontend. Ejecutar también `npm run build` en frontend después de instalar. En el entorno de entrega no fue posible instalar dependencias por falta de acceso DNS a npm. Por ello no se verificó compilación, servidor Express en ejecución, SDK instalado ni solicitud real; no se generó package-lock. Las pruebas unitarias usan sustitutos controlados, no Gemini. En v0.4.1 se agregaron pruebas de RateLimitError, excepciones envueltas, timeouts, logs sin datos privados, configuración de reintentos y conservación del contexto. Ejecutar `npm test` en ambas carpetas; resultado de entrega: 41 pruebas de backend y 15 de frontend aprobadas (56 en total). Verificar las diez pruebas de aceptación del requerimiento localmente: consultas académicas/no académicas, orientación, falta de Blackboard, intento de cambiar instrucciones, tema ambiguo académico, contexto, desconexión, credenciales fuera del navegador y separación de sesiones. Las instrucciones no son garantía absoluta contra evasión.

Documentación: https://ai.google.dev/gemini-api/docs/interactions-overview ; https://googleapis.github.io/js-genai/ ; https://www.npmjs.com/package/@google/genai

Referencias de la corrección: https://github.com/googleapis/js-genai/blob/v3.6.1/src/gaos/google-genai.ts ; https://github.com/googleapis/js-genai/blob/v3.6.1/src/gaos/lib/retries.ts .
