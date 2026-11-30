import test from 'node:test';
import assert from 'node:assert/strict';
import {createAcademicContextRepository} from './academicContextRepository.js';

function mockPool(results) {
  const calls = [];
  return {
    calls,
    async query(text, values) {
      calls.push({text, values});
      return {rows: results[calls.length - 1] || []};
    },
  };
}

test('returns explicitly unlinked without querying academic records', async () => {
  const pool = mockPool([{idPerfil: 'profile-1', rol: 'ALUMNO', vinculadoBlackboard: false}]);
  assert.deepEqual(await createAcademicContextRepository(pool).getAcademicContext('profile-1'), {linked: false});
  assert.equal(pool.calls.length, 1);
  assert.deepEqual(pool.calls[0].values, ['profile-1']);
});

test('reads only the authenticated profile academic context', async () => {
  const pool = mockPool([
    [{idPerfil: 'profile-1', rol: 'ALUMNO', codigo: '20231234', vinculadoBlackboard: true}],
    [{codigoCurso: 'ISW-301', nombre: 'Ingeniería de Software'}],
    [{codigoCurso: 'ISW-301', diaSemana: 1}],
    [{codigoCurso: 'ISW-301', nota: 16}],
  ]);
  const context = await createAcademicContextRepository(pool).getAcademicContext('profile-1');
  assert.equal(context.linked, true);
  assert.equal(context.student.codigo, '20231234');
  assert.deepEqual(context.courses, [{codigoCurso: 'ISW-301', nombre: 'Ingeniería de Software'}]);
  assert.ok(pool.calls.every(call => call.values?.[0] === 'profile-1'));
  assert.ok(pool.calls.slice(1).every(call => /\$1/.test(call.text)));
});