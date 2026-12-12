import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import worker from './worker.ts';

const db = new DatabaseSync(':memory:');
for (const name of ['0001_create_requests', '0002_historical_overlaps']) {
  db.exec(readFileSync(new URL('./migrations/' + name + '.sql', import.meta.url), 'utf8'));
}
const env = {
  BRIDGE_TOKEN: 'test',
  REQUESTS: {
    prepare(sql: string) {
      const statement = db.prepare(sql);
      return {
        bind(...args: string[]) {
          return {
            async first() { return statement.get(...args) ?? null; },
            async all() { return { results: statement.all(...args) }; },
          };
        },
      };
    },
  },
};
const payload = { summary: 'Ferie', description: 'private', location: 'test', start: '2027-01-03', end: '2027-01-05' };
async function call(action: string, data: object, email = 'a@example.test', token = 'test') {
  const request = new Request('https://example.test/requests', {
    method: 'POST', headers: { Authorization: 'Bearer ' + token },
    body: JSON.stringify({ action, payload: data, user: { email, name: 'A' } }),
  });
  return worker.fetch(request, env as unknown as Parameters<typeof worker.fetch>[1]);
}
assert.equal((await call('bootstrap', payload, 'a@example.test', 'wrong')).status, 401);
assert.equal((await call('create', { ...payload, start: '2026-02-30' })).status, 400);
const created = await (await call('create', payload)).json();
assert.ok(created.id.startsWith('d1:'));
assert.equal((await call('create', { ...payload, summary: ' FERIE ' })).status, 409);
const foreign = await (await call('bootstrap', payload, 'b@example.test')).json();
assert.deepEqual(Object.keys(foreign[0]).sort(), ['canEdit', 'end', 'ownerName', 'start', 'summary']);
for (const action of ['update', 'delete']) {
  assert.equal((await call(action, created, 'b@example.test')).status, 403);
}
const changed = await (await call('update', { ...created, description: 'changed', location: undefined })).json();
assert.equal(changed.location, 'test');
assert.equal(changed.description, 'changed');
assert.equal((await call('delete', created)).status, 200);
assert.deepEqual(await (await call('bootstrap', payload)).json(), []);
assert.equal(db.prepare('SELECT count(*) AS n FROM requests WHERE deleted_at IS NOT NULL').get()?.n, 1);
db.exec("UPDATE requests SET id='google:legacy', google_event_id='legacy', deleted_at=NULL");
assert.equal((await (await call('bootstrap', payload)).json())[0].id, 'legacy');
assert.equal((await call('update', { ...payload, id: 'legacy' })).status, 200);
assert.equal((await call('delete', { id: 'legacy' })).status, 200);
db.close();
console.log('Worker CRUD, access, privacy, overlap and legacy ID checks passed');
