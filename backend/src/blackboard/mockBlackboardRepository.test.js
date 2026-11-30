import test from 'node:test';
import assert from 'node:assert/strict';
import {createMockBlackboardRepository} from './mockBlackboardRepository.js';

function makePool(rows = []) {
  const calls = [];
  return {
    calls,
    async query(text, values) {
      calls.push({text, values});
      return {rows};
    },
  };
}

test('student lookup and OAuth codes use only parameterized Blackboard SQL', async () => {
  const pool = makePool([{codigoAlumno: '20231234'}]);
  const repository = createMockBlackboardRepository(pool);
  assert.deepEqual(await repository.findStudent('20231234'), {codigoAlumno: '20231234'});
  await repository.createAuthorizationCode({code: 'one-time-code', codigoAlumno: '20231234', redirectUri: 'http://localhost/cb', expiresAt: new Date()});
  await repository.consumeAuthorizationCode('one-time-code', '20231234');
  assert.equal(pool.calls.length, 3);
  assert.deepEqual(pool.calls.map(call => call.values?.slice(0, 2)), [
    ['20231234'],
    ['one-time-code', '20231234'],
    ['one-time-code', '20231234'],
  ]);
  assert.match(pool.calls[1].text, /INSERT INTO bb_oauth_codes/);
  assert.match(pool.calls[2].text, /consumed_at IS NULL/);
  assert.match(pool.calls[2].text, /expires_at > NOW\(\)/);
});

test('academic data reads are scoped by the requested student and Blackboard tables', async () => {
  const pool = makePool([]);
  const data = await createMockBlackboardRepository(pool).getAcademicData('20231234');
  assert.deepEqual(Object.keys(data), ['student', 'courses', 'schedules', 'grades', 'evaluations', 'materials']);
  assert.equal(pool.calls.length, 6);
  assert.ok(pool.calls.every(call => call.values?.[0] === '20231234'));
  assert.ok(pool.calls.every(call => /bb_(alumnos|matriculas|cursos|horarios|calificaciones|evaluaciones|materiales)/.test(call.text)));
  assert.match(pool.calls.find(call => call.text.includes('FROM bb_evaluaciones')).text, /fecha_examen >= CURRENT_DATE/);
});