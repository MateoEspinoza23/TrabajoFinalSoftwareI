import test from 'node:test';
import assert from 'node:assert/strict';
import {createAuthRepository} from './authRepository.js';

function mockPool(rows = [], rowCount = 0) {
  const calls = [];
  return {
    calls,
    async query(text, values) {
      calls.push({text, values});
      return {rows, rowCount};
    },
  };
}

test('findUserByCode parametriza el código y consulta ambos perfiles', async () => {
  const expected = {idPerfil: 'id-1', codigo: '20231234'};
  const pool = mockPool([expected]);
  const user = await createAuthRepository(pool).findUserByCode('20231234');
  assert.deepEqual(user, expected);
  assert.deepEqual(pool.calls[0].values, ['20231234']);
  assert.match(pool.calls[0].text, /LEFT JOIN perfil_universitario/);
  assert.match(pool.calls[0].text, /LEFT JOIN perfil_bienestar/);
  assert.match(pool.calls[0].text, /passwordHash/);
});

test('findActiveSession excluye sesiones expiradas en SQL y no proyecta passwordHash', async () => {
  const pool = mockPool([{idPerfil: 'id-1', codigo: 'BIE0001'}]);
  const user = await createAuthRepository(pool).findActiveSession('token');
  assert.deepEqual(user, {idPerfil: 'id-1', codigo: 'BIE0001'});
  assert.deepEqual(pool.calls[0].values, ['token']);
  assert.match(pool.calls[0].text, /s\.expires_at > NOW\(\)/);
  assert.doesNotMatch(pool.calls[0].text, /password_hash|passwordHash/);
});

test('crea y elimina sesiones con consultas parametrizadas', async () => {
  const pool = mockPool([], 2);
  const repository = createAuthRepository(pool);
  const expiry = new Date('2026-12-01T00:00:00Z');
  await repository.createSession('secret-token', 'profile-id', expiry);
  await repository.deleteSession('secret-token');
  assert.deepEqual(pool.calls.map(call => call.values), [
    ['secret-token', 'profile-id', expiry],
    ['secret-token'],
  ]);
  assert.match(pool.calls[0].text, /INSERT INTO sesion/);
  assert.match(pool.calls[1].text, /DELETE FROM sesion WHERE token = \$1/);
});

test('deleteExpiredSessions elimina expiradas en PostgreSQL', async () => {
  const pool = mockPool([], 3);
  assert.equal(await createAuthRepository(pool).deleteExpiredSessions(), 3);
  assert.equal(pool.calls[0].text, 'DELETE FROM sesion WHERE expires_at <= NOW()');
});