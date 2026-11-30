import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import {once} from 'node:events';
import {createMockBlackboardRouter} from './mockBlackboardRouter.js';

async function withRouter(repository, callback) {
  const app = express();
  app.use(express.json());
  app.use('/mock-blackboard', createMockBlackboardRouter({repository}));
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    await callback(`http://127.0.0.1:${server.address().port}/mock-blackboard`);
  } finally {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  }
}

function fakeRepository() {
  const codes = new Map();
  return {
    async findStudent(codigoAlumno) {
      return codigoAlumno === '20231234' ? {codigoAlumno, nombres: 'Valeria'} : null;
    },
    async createAuthorizationCode(data) { codes.set(data.code, {...data, consumed: false}); },
    async consumeAuthorizationCode(code, codigoAlumno) {
      const record = codes.get(code);
      if (!record || record.codigoAlumno !== codigoAlumno || record.consumed || record.expiresAt <= new Date()) return null;
      record.consumed = true;
      return {codigoAlumno};
    },
    async getAcademicData(codigoAlumno) {
      return {student: {codigoAlumno}, courses: [], schedules: [], grades: [], evaluations: [], materials: []};
    },
  };
}

test('OAuth code exchanges once and academic data requires its bearer token', async () => {
  await withRouter(fakeRepository(), async base => {
    const authorize = await fetch(`${base}/oauth/authorize`, {
      method: 'POST', headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({codigoAlumno: '20231234'}),
    });
    assert.equal(authorize.status, 200);
    const authorization = await authorize.json();
    assert.ok(authorization.code);
    assert.ok(new Date(authorization.expiresAt) > new Date());

    const exchange = () => fetch(`${base}/oauth/token`, {
      method: 'POST', headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({code: authorization.code, codigoAlumno: '20231234'}),
    });
    const tokenResponse = await exchange();
    assert.equal(tokenResponse.status, 200);
    const token = await tokenResponse.json();
    assert.equal(token.tokenType, 'Bearer');
    assert.equal(token.scope, 'courses grades schedules materials');
    assert.equal((await exchange()).status, 400);

    const unauthorized = await fetch(`${base}/api/students/20231234/academic-data`);
    assert.equal(unauthorized.status, 401);
    const dataResponse = await fetch(`${base}/api/students/20231234/academic-data`, {
      headers: {Authorization: `Bearer ${token.accessToken}`},
    });
    assert.equal(dataResponse.status, 200);
    assert.deepEqual(Object.keys(await dataResponse.json()), ['student', 'courses', 'schedules', 'grades', 'evaluations', 'materials']);
  });
});

test('outage mode returns Blackboard 503 from every mock endpoint', async t => {
  const previous = process.env.BLACKBOARD_SIMULATE_OUTAGE;
  process.env.BLACKBOARD_SIMULATE_OUTAGE = 'true';
  t.after(() => {
    if (previous === undefined) delete process.env.BLACKBOARD_SIMULATE_OUTAGE;
    else process.env.BLACKBOARD_SIMULATE_OUTAGE = previous;
  });

  await withRouter(fakeRepository(), async base => {
    const requests = [
      fetch(`${base}/oauth/authorize`, {method: 'POST', headers: {'Content-Type': 'application/json'}, body: '{}'}),
      fetch(`${base}/oauth/token`, {method: 'POST', headers: {'Content-Type': 'application/json'}, body: '{}'}),
      fetch(`${base}/api/students/20231234/academic-data`),
    ];
    for (const response of await Promise.all(requests)) {
      assert.equal(response.status, 503);
      assert.deepEqual(await response.json(), {message: 'Servicio de Blackboard temporalmente no disponible.'});
    }
  });
});