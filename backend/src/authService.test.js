import test from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import {createAuthService, SESSION_LIFETIME} from './authService.js';

const student = {
  idPerfil: 'student-id',
  nombre: 'Valeria Salazar',
  correoInstitucional: 'valeria@example.test',
  passwordHash: null,
  rol: 'ALUMNO',
  codigo: '20231234',
  cicloActual: 6,
  vinculadoBlackboard: false,
};

test('login valida contraseña con bcrypt y persiste sesión antes de responder', async () => {
  const account = {...student, passwordHash: await bcrypt.hash('prueba123', 4)};
  const calls = [];
  const service = createAuthService({
    repository: {
      async findUserByCode(code) { calls.push(['find', code]); return account; },
      async createSession(...args) { calls.push(['create', ...args]); },
    },
    generateToken: () => 'secure-token',
    now: () => 1000,
  });

  const result = await service.login('20231234', 'prueba123');
  assert.equal(result.status, 200);
  assert.equal(result.token, 'secure-token');
  assert.deepEqual(result.body, {authenticated: true, user: {
    idPerfil: student.idPerfil,
    nombre: student.nombre,
    correoInstitucional: student.correoInstitucional,
    rol: student.rol,
    codigo: student.codigo,
    cicloActual: student.cicloActual,
    vinculadoBlackboard: false,
  }});
  assert.deepEqual(calls, [
    ['find', '20231234'],
    ['create', 'secure-token', 'student-id', new Date(1000 + SESSION_LIFETIME)],
  ]);
});

test('login usa el mismo servicio para cuentas de Bienestar', async () => {
  const account = {...student, rol: 'BIENESTAR', codigo: 'BIE0001', cicloActual: null, passwordHash: 'hash'};
  const service = createAuthService({
    repository: {findUserByCode: async () => account, createSession: async () => {}},
    comparePassword: async (password, hash) => password === 'prueba123' && hash === 'hash',
    generateToken: () => 'wellbeing-token',
  });
  const result = await service.login('BIE0001', 'prueba123');
  assert.equal(result.status, 200);
  assert.equal(result.body.user.rol, 'BIENESTAR');
  assert.equal(result.body.user.codigo, 'BIE0001');
});

test('código inexistente o contraseña incorrecta devuelve 401 sin crear sesión', async () => {
  let created = false;
  const service = createAuthService({
    repository: {
      findUserByCode: async code => code === '20231234' ? {...student, passwordHash: 'hash'} : null,
      createSession: async () => { created = true; },
    },
    comparePassword: async () => false,
  });
  const expected = {status: 401, body: {message: 'Código o contraseña incorrectos.'}};
  assert.deepEqual(await service.login('20239999', 'prueba123'), expected);
  assert.deepEqual(await service.login('20231234', 'incorrecta'), expected);
  assert.equal(created, false);
});

test('código malformado devuelve 400 sin consultar el repositorio', async () => {
  let queried = false;
  const service = createAuthService({repository: {
    findUserByCode: async () => { queried = true; return null; },
    createSession: async () => {},
  }});
  assert.deepEqual(await service.login('bie0001', 'prueba123'), {
    status: 400,
    body: {message: 'Código o contraseña inválidos.'},
  });
  assert.equal(queried, false);
});