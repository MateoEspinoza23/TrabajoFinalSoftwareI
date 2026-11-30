import test from 'node:test';
import assert from 'node:assert/strict';
import {BlackboardUnavailableError} from './blackboardClient.js';
import {createBlackboardSyncService,REJECTION_MESSAGE} from './blackboardSyncService.js';

const user = {idPerfil: 'profile-id', rol: 'ALUMNO', codigo: '20231234'};
const academicData = {
  student: {codigoAlumno: '20231234'},
  courses: [{codigoCurso: 'ISW-301', nombre: 'Ingeniería de Software'}],
  schedules: [{codigoCurso: 'ISW-301', diaSemana: 1, horaInicio: '09:00', horaFin: '11:00', aula: 'F2-301'}],
  grades: [{idEvaluacion: 'evaluation-1', codigoCurso: 'ISW-301', titulo: 'Práctica 1', tipo: 'PRACTICA', fechaExamen: '2026-10-01', peso: 20, nota: 16}],
  evaluations: [
    {idEvaluacion: 'evaluation-1', codigoCurso: 'ISW-301', titulo: 'Práctica 1', tipo: 'PRACTICA', fechaExamen: '2026-10-01', peso: 20},
    {idEvaluacion: 'evaluation-2', codigoCurso: 'ISW-301', titulo: 'Examen final', tipo: 'EXAMEN', fechaExamen: '2026-12-01', peso: 40},
  ],
  materials: [],
};

function mockPool() {
  const statements = [];
  const transactionClient = {
    async query(text, values) { statements.push({text, values}); return {rows: []}; },
    release() {},
  };
  return {
    statements,
    async connect() { return transactionClient; },
    async query(text, values) {
      statements.push({text, values});
      return {rows: [{idPerfil: user.idPerfil, nombre: 'Valeria', correoInstitucional: 'v@example.test', rol: 'ALUMNO', codigo: user.codigo, cicloActual: 6, vinculadoBlackboard: true}]};
    },
  };
}

function mockClient(overrides = {}) {
  return {
    authorize: async codigoAlumno => ({code: `code-${codigoAlumno}`, expiresAt: new Date().toISOString()}),
    exchangeCode: async () => ({accessToken: 'blackboard-access-token'}),
    getAcademicData: async () => academicData,
    ...overrides,
  };
}

test('approval obtains OAuth data and replaces Blackboard-owned records transactionally', async () => {
  const pool = mockPool();
  const calls = [];
  const client = mockClient({
    authorize: async code => {calls.push(['authorize', code]); return {code: 'oauth-code'};},
    exchangeCode: async (code, studentCode) => {calls.push(['exchange', code, studentCode]); return {accessToken: 'blackboard-access-token'};},
    getAcademicData: async (studentCode, token) => {calls.push(['data', studentCode, token]); return academicData;},
  });
  const result = await createBlackboardSyncService({pool, client}).approve(user);
  assert.deepEqual(calls, [['authorize', '20231234'], ['exchange', 'oauth-code', '20231234'], ['data', '20231234', 'blackboard-access-token']]);
  assert.deepEqual(result.synced, {courses: 1, schedules: 1, activities: 2});
  assert.equal(result.user.vinculadoBlackboard, true);
  assert.ok(pool.statements.some(query => query.text === 'BEGIN'));
  assert.ok(pool.statements.some(query => query.text === 'COMMIT'));
  assert.ok(pool.statements.some(query => /INSERT INTO curso/.test(query.text)));
  assert.ok(pool.statements.some(query => /DELETE FROM horario[\s\S]*tipo_horario = 'CLASE'/.test(query.text)));
  assert.ok(pool.statements.some(query => /DELETE FROM actividad[\s\S]*origen = 'BLACKBOARD'/.test(query.text)));
  assert.ok(pool.statements.some(query => /vinculado_blackboard = TRUE/.test(query.text)));
});

test('reject keeps linking disabled and returns the exact acceptance message', async () => {
  const pool = mockPool();
  const result = await createBlackboardSyncService({pool, client: mockClient()}).reject(user);
  assert.deepEqual(result, {linked: false, rejected: true, message: REJECTION_MESSAGE});
  assert.equal(REJECTION_MESSAGE, 'La vinculación con tu cuenta de Blackboard no se completó. Recuerda que este permiso es necesario para poder sincronizar tus cursos, notas y tareas. Puedes volver a intentarlo cuando gustes desde tu perfil.');
  assert.match(pool.statements[0].text, /SET vinculado_blackboard = FALSE/);
});

test('network/outage error propagates as a typed Blackboard failure before DB changes', async () => {
  const pool = mockPool();
  const service = createBlackboardSyncService({pool, client: mockClient({authorize: async () => {throw new BlackboardUnavailableError('timeout');}})});
  await assert.rejects(service.approve(user), error => error.code === 'BLACKBOARD_UNAVAILABLE');
  assert.equal(pool.statements.length, 0);
});