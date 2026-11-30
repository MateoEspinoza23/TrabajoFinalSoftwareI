import test from 'node:test';
import assert from 'node:assert/strict';
import {BlackboardApiError,BlackboardUnavailableError,createBlackboardClient} from './blackboardClient.js';

test('converts external 5xx to typed Blackboard outage', async () => {
  const client = createBlackboardClient({apiBaseUrl: 'http://blackboard.test/mock-blackboard', fetchImpl: async () => ({ok: false, status: 503})});
  await assert.rejects(client.authorize('20231234'), error => error instanceof BlackboardUnavailableError && error.code === 'BLACKBOARD_UNAVAILABLE');
});

test('preserves external client errors separately from outages', async () => {
  const client = createBlackboardClient({apiBaseUrl: 'http://blackboard.test/mock-blackboard', fetchImpl: async () => ({ok: false, status: 404, json: async () => ({message: 'missing'})})});
  await assert.rejects(client.authorize('20231234'), error => error instanceof BlackboardApiError && error.status === 404);
});

test('converts network failure and timeout to typed outage', async () => {
  const networkClient = createBlackboardClient({apiBaseUrl: 'http://blackboard.test/mock-blackboard', fetchImpl: async () => { throw new TypeError('fetch failed'); }});
  await assert.rejects(networkClient.authorize('20231234'), BlackboardUnavailableError);

  const timeoutClient = createBlackboardClient({
    apiBaseUrl: 'http://blackboard.test/mock-blackboard', timeout: 5,
    fetchImpl: async (_url, {signal}) => new Promise((_resolve, reject) => signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')))),
  });
  await assert.rejects(timeoutClient.authorize('20231234'), error => error instanceof BlackboardUnavailableError && /timed out/.test(error.message));
});