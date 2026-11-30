import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import {once} from 'node:events';
import {BlackboardUnavailableError} from './blackboardClient.js';
import {createBlackboardApiRouter} from './blackboardApiRouter.js';
import {REJECTION_MESSAGE} from './blackboardSyncService.js';

const student = {idPerfil: 'profile-id', rol: 'ALUMNO', codigo: '20231234', vinculadoBlackboard: false};

async function withApi(service, user, callback) {
  const app = express();
  app.use(express.json());
  const authorize = (req, res, next) => {req.user = user; next();};
  app.use('/api/blackboard', createBlackboardApiRouter({authorize, service}));
  app.use((error, req, res, next) => {
    void next;
    return res.status(500).json({message: error.message});
  });
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    await callback(`http://127.0.0.1:${server.address().port}/api/blackboard`);
  } finally {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  }
}

async function post(url, body) {
  return fetch(url, {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)});
}

test('authorize approve returns linked user and sync counts', async () => {
  const service = {
    approve: async () => ({user: {...student, vinculadoBlackboard: true}, synced: {courses: 4, schedules: 8, activities: 6}}),
    reject: async () => assert.fail('reject should not run'),
  };
  await withApi(service, student, async base => {
    const response = await post(`${base}/authorize`, {decision: 'approve'});
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), {linked: true, user: {...student, vinculadoBlackboard: true}, synced: {courses: 4, schedules: 8, activities: 6}});
  });
});

test('authorize reject returns the exact message and never approves', async () => {
  const service = {
    approve: async () => assert.fail('approve should not run'),
    reject: async () => ({linked: false, rejected: true, message: REJECTION_MESSAGE}),
  };
  await withApi(service, student, async base => {
    const response = await post(`${base}/authorize`, {decision: 'reject'});
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), {linked: false, rejected: true, message: REJECTION_MESSAGE});
  });
});

test('authorize rejects non-students and malformed decisions', async () => {
  const service = {approve: async () => assert.fail(), reject: async () => assert.fail()};
  await withApi(service, {...student, rol: 'BIENESTAR'}, async base => {
    assert.equal((await post(`${base}/authorize`, {decision: 'approve'})).status, 403);
  });
  await withApi(service, student, async base => {
    assert.equal((await post(`${base}/authorize`, {decision: 'skip'})).status, 400);
  });
});

test('DOD-12 maps Blackboard 503 and timeout to the stable limited-mode response', async () => {
  for (const failure of [new BlackboardUnavailableError('Blackboard 503'), new BlackboardUnavailableError('Blackboard timeout')]) {
    const service = {approve: async () => {throw failure;}, reject: async () => {}};
    await withApi(service, student, async base => {
      const response = await post(`${base}/authorize`, {decision: 'approve'});
      assert.equal(response.status, 503);
      assert.deepEqual(await response.json(), {
        linked: false,
        error: 'BLACKBOARD_UNAVAILABLE',
        message: 'No se pudo conectar con Blackboard en este momento. Puedes continuar con la versión limitada e intentarlo más tarde.',
      });
    });
  }
});

test('sync requires an already linked student account', async () => {
  const service = {sync: async () => ({user: {...student, vinculadoBlackboard: true}, synced: {courses: 1, schedules: 1, activities: 2}})};
  await withApi(service, student, async base => {
    const response = await post(`${base}/sync`, {});
    assert.equal(response.status, 409);
  });
  await withApi(service, {...student, vinculadoBlackboard: true}, async base => {
    const response = await post(`${base}/sync`, {});
    assert.equal(response.status, 200);
    assert.equal((await response.json()).linked, true);
  });
});