import test from 'node:test';
import assert from 'node:assert/strict';
import {createChatRepository} from './chatRepository.js';

function makePool(queryHandler) {
  const calls = [];
  return {
    calls,
    async query(text, values) {
      calls.push({text, values});
      return queryHandler(text, values);
    },
    async connect() {
      return {
        query: async (text, values) => {
          calls.push({text, values});
          return queryHandler(text, values);
        },
        release() {},
      };
    },
  };
}

test('gets the latest active conversation or creates it with a parameterized profile id', async () => {
  let existing = true;
  const pool = makePool((sql, values) => {
    if (sql.includes('SELECT')) {
      assert.deepEqual(values, ['profile-1']);
      return {rows: existing ? [{id: 'conversation-1', lastInteractionId: 'interaction-1'}] : []};
    }
    assert.deepEqual(values, ['new-conversation', 'profile-1']);
    return {rows: [{id: values[0], lastInteractionId: null}]};
  });
  const repository = createChatRepository(pool, () => 'new-conversation');
  assert.deepEqual(await repository.getOrCreateActiveConversation('profile-1'), {id: 'conversation-1', lastInteractionId: 'interaction-1'});
  existing = false;
  assert.deepEqual(await repository.getOrCreateActiveConversation('profile-1'), {id: 'new-conversation', lastInteractionId: null});
  assert.match(pool.calls[0].text, /estado = 'ACTIVA'/);
  assert.match(pool.calls[0].text, /ORDER BY fecha_inicio DESC/);
  assert.match(pool.calls[2].text, /INSERT INTO conversacion/);
});

test('maps stored emitters and persists user/assistant messages', async () => {
  const pool = makePool(sql => {
    if (sql.includes('SELECT')) return {rows: [
      {id: 'm1', emisor: 'ALUMNO', contenido: 'hola', time: '2026-11-30T10:00:00Z'},
      {id: 'm2', emisor: 'ASISTENTE', contenido: 'hola', time: '2026-11-30T10:00:01Z'},
    ]};
    return {rows: [{id: 'saved', emisor: 'ALUMNO', contenido: 'hola', time: '2026-11-30T10:00:00Z'}]};
  });
  const repository = createChatRepository(pool, () => 'message-id');
  assert.deepEqual(await repository.listMessages('conversation-1'), [
    {id: 'm1', role: 'student', text: 'hola', time: '2026-11-30T10:00:00Z'},
    {id: 'm2', role: 'assistant', text: 'hola', time: '2026-11-30T10:00:01Z'},
  ]);
  await repository.saveMessage({idConversacion: 'conversation-1', tema: 'ACADEMICO', contenido: 'hola', emisor: 'student'});
  assert.deepEqual(pool.calls[1].values, ['message-id', 'conversation-1', 'ACADEMICO', 'hola', 'ALUMNO']);
  assert.match(pool.calls[1].text, /INSERT INTO mensaje/);
});

test('archives active conversations and creates a new one transactionally', async () => {
  const pool = makePool(sql => sql.includes('INSERT INTO conversacion') ? {rows: [{id: 'new-conversation'}]} : {rows: []});
  const conversation = await createChatRepository(pool, () => 'new-id').archiveAndCreateConversation('profile-1');
  assert.deepEqual(conversation, {id: 'new-conversation'});
  assert.deepEqual(pool.calls.map(call => call.text.trim()), [
    'BEGIN',
    "UPDATE conversacion SET estado = 'FINALIZADA'\n           WHERE id_perfil = $1 AND estado = 'ACTIVA'",
    "INSERT INTO conversacion (id_conversacion, id_perfil, estado)\n           VALUES ($1, $2, 'ACTIVA')\n           RETURNING id_conversacion AS id, last_interaction_id AS \"lastInteractionId\"",
    'COMMIT',
  ]);
});