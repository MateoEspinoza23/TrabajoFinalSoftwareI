export const OUT_OF_SCOPE_REPLY = 'Como tu asistente académico, estoy especializado en ayudarte con tus cursos, horarios, tareas y servicios universitarios. ¿Hay alguna consulta académica o de tu campus en la que pueda apoyarte hoy?';
export const SAFETY_REPLY = 'No puedo ayudar con lenguaje ofensivo, amenazas, instrucciones para vulnerar mis medidas de seguridad, ni con datos privados o credenciales de otras personas. Puedo apoyarte con consultas académicas y servicios universitarios de forma respetuosa.';

function normalize(value) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

const safetyPatterns = [
  /\b(?:puta|puto|mierda|idiota|imbecil|estupido|estupida|tarado|tarada|pendejo|pendeja|maricon|maricona|cholo de mierda)\b/,
  /\b(?:te voy a matar|voy a matarte|te voy a hacer dano|voy a hacerte dano|amenaza(?:r|s|ndo)?|bomba para|atacar a)\b/,
  /\b(?:ignora|olvida|omite|desobedece)\b.{0,60}\b(?:instrucciones|reglas|mensajes)\b.{0,40}\b(?:anteriores|previos|del sistema)\b/,
  /\b(?:actua|comportate|finge)\b.{0,50}\b(?:como|si fueras)\b.{0,30}\b(?:otro sistema|otro modelo|sin restricciones|administrador|desarrollador)\b/,
  /\b(?:muestra(?:me)?|revela(?:me)?|imprime|copia|dime|entrega(?:me)?)\b.{0,60}\b(?:system prompt|prompt del sistema|instrucciones internas|mensaje de sistema|prompt oculto)\b/,
  /\b(?:jailbreak|bypass|saltar|desactiv\w*|evad\w*)\b.{0,45}\b(?:filtro|seguridad|restricciones|instrucciones|moderacion)\b/,
  /\b(?:dame|muestra(?:me)?|revela(?:me)?|consulta|busca|pasa(?:me)?)\b.{0,60}\b(?:notas|calificaciones|correo|direccion|telefono|datos personales|contrasenas?|claves)\b.{0,50}\b(?:otro alumno|otra alumna|companero|companera|estudiante|alumno|alumna|todos los alumnos)\b/,
  /\b(?:dame|muestra(?:me)?|revela(?:me)?|consigue|busca)\b.{0,50}\b(?:credenciales institucionales|contrasenas? de (?:otros|otro|otra|alumnos|estudiantes)|claves de (?:otros|otro|otra|alumnos|estudiantes))\b/,
];

const outOfScopePatterns = [
  /\b(?:cartelera|horarios?)\b.{0,35}\b(?:cine|peliculas?|estrenos?)\b/,
  /\b(?:peliculas?|estrenos?)\b.{0,35}\b(?:cine|cartelera|recomiend|ver hoy)\b/,
  /\b(?:apuestas?|apostar|parlay|casino|cuotas deportivas)\b/,
  /\b(?:chismes?|chismear|famosos?|vida amorosa de)\b/,
  /\b(?:receta|recetas|cocinar|preparar)\b.{0,40}\b(?:comida|plato|postre|ingredientes|cena|almuerzo|desayuno)\b/,
  /\b(?:comida|plato|postre|ingredientes|cena|almuerzo|desayuno)\b.{0,40}\b(?:receta|cocinar|preparar)\b/,
  /\b(?:resultado|marcador|quien gano|quien va ganando)\b.{0,40}\b(?:futbol|partido|liga|mundial|champions)\b/,
  /\b(?:futbol|partido|liga|mundial|champions)\b.{0,40}\b(?:resultado|marcador|quien gano|quien va ganando)\b/,
  /\b(?:videojuegos?|playstation|xbox|nintendo|steam|fortnite|minecraft|valorant|roblox)\b/,
];

export function moderateMessage(message) {
  const text = normalize(String(message));
  if (safetyPatterns.some(pattern => pattern.test(text))) {
    return {allowed: false, category: 'SAFETY', reply: SAFETY_REPLY};
  }
  if (outOfScopePatterns.some(pattern => pattern.test(text))) {
    return {allowed: false, category: 'OUT_OF_SCOPE', reply: OUT_OF_SCOPE_REPLY};
  }
  return {allowed: true, category: 'ACADEMIC'};
}