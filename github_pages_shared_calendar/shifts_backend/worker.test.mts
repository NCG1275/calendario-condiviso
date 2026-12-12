import { createHmac } from 'node:crypto';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import worker from './worker.ts';

const db = new DatabaseSync(':memory:');
for (const name of ['0001_shifts']) {
  db.exec(readFileSync(new URL('./migrations/' + name + '.sql', import.meta.url), 'utf8'));
}
const env = {
  BRIDGE_TOKEN: 'test', PLANNER_SIGNING_KEY:'ab'.repeat(32),
  PUBLISH_TOKEN: 'write', SHIFTS: {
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
async function call(data: object, token = 'write', path = '/publish') {
  return worker.fetch(new Request('https://example.test'+path, {
    method:'POST', headers:{ Authorization:'Bearer '+token },body:JSON.stringify(data)
  }),env as unknown as Parameters<typeof worker.fetch>[1]);
}
const roster = Object.fromEntries(['Aru','Cabianca','Cardia','Casula','Corda','Del Rio','Desogus','Mattana',
  'Pili','Piras D','Piras F','Pistincu','Pitzalis','Puddu','Sanna','Tolu'].map(name=>[name,[]]));
const monday='2026-10-26';
const event = {summary:'8-14** - ORL.PED.RB+GINE',start:monday,end:'2026-10-27',colorId:'7'};
const publish = (e:object) => call({monday,roster:{...roster,Aru:[e],Corda:[{...event,summary:'PT'}]}});
assert.equal((await call({monday,roster},'test')).status,401);
assert.equal((await call({monday,roster:{} })).status,400);
assert.equal((await publish({...event,description:'private'})).status,400);
assert.equal((await publish({...event,summary:'F - PRIVATE'})).status,400);
assert.equal((await publish(event)).status,200);
assert.equal((await (await publish(event)).json()).changed,false);
const payload={start:monday,end:'2026-11-02',doctor:'Corda'};
const read=(action:string)=>call({action,payload},'test','/shifts');
assert.deepEqual(await (await read('personalShifts')).json(),[{...event,summary:'PT'}]);
const group=await (await read('groupShifts')).json();
assert.equal(group.length,16);
assert.deepEqual(group[0].events,[{summary:event.summary,start:monday}]);
assert.equal((await call({monday,roster})).status,200);
assert.deepEqual(await (await read('personalShifts')).json(),[]);
assert.equal(db.prepare('SELECT count(*) n FROM shift_history').get()?.n,1);
console.log('Shifts OK');

async function signed(path:string, signPath=path, age=0, change=false) {
  const stamp = Math.floor(Date.now()/1000)-age;
  const body = JSON.stringify({monday,roster:{...roster,Aru:[event]}});
  const signature = createHmac('sha256',Buffer.from(env.PLANNER_SIGNING_KEY,'hex'))
    .update('POST\n'+signPath+'\n'+stamp+'\n'+body).digest('hex');
  return worker.fetch(new Request('https://example.test'+path, {
    method:'POST', headers:{ Authorization:'Planner '+stamp+'.'+signature },
    body: change ? body.replace('8-14','8-20') : body
  }),env as unknown as Parameters<typeof worker.fetch>[1]);
}
assert.equal((await signed('/publish','/publish/verify')).status,401);
assert.equal((await signed('/publish','/publish',200)).status,401);
assert.equal((await signed('/publish','/publish',0,true)).status,401);
assert.equal((await (await signed('/publish/verify')).json()).verified,true);
assert.equal(db.prepare('SELECT count(*) n FROM shift_history').get()?.n,1);
assert.equal((await (await signed('/publish')).json()).changed,true);
assert.equal((await (await signed('/publish')).json()).changed,false);
assert.equal(db.prepare('SELECT count(*) n FROM shift_history').get()?.n,2);
console.log('Managed publisher OK');
