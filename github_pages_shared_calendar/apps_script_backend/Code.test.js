const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const vm = require('node:vm');

const properties = new Map();
const scriptProperties = {
  getProperty(name) { return properties.get(name) || null; },
  setProperty(name, value) { properties.set(name, String(value)); },
  getProperties() { return Object.fromEntries(properties); },
  deleteProperty(name) { properties.delete(name); },
};

const context = vm.createContext({
  console,
  PropertiesService: { getScriptProperties: () => scriptProperties },
  LockService: {
    getScriptLock: () => ({ waitLock() {}, releaseLock() {} }),
  },
  Utilities: {
    DigestAlgorithm: { SHA_256: 'sha256' },
    Charset: { UTF_8: 'utf8' },
    getUuid: () => crypto.randomUUID(),
    computeDigest: (_algorithm, value) => [...crypto.createHash('sha256').update(value, 'utf8').digest()]
      .map((byte) => (byte > 127 ? byte - 256 : byte)),
  },
});

const source = fs.readFileSync(__dirname + '/Code.gs', 'utf8');
vm.runInContext(source, context);
context.getVerifiedUser_ = () => ({
  email: 'giannicola.aru@gmail.com',
  name: 'Gian Nicola Aru',
  picture: 'https://example.test/avatar.png',
});

const created = context.createDeviceSession_('google-id-token');
assert.match(created.sessionToken, /^[a-f0-9]{64}$/);
assert.ok(Date.parse(created.expiresAt) > Date.now() + 29 * 24 * 60 * 60 * 1000);
assert.equal([...properties.values()].some((value) => value.includes(created.sessionToken)), false);

const restored = context.getDeviceSessionUser_(created.sessionToken);
assert.equal(restored.email, 'giannicola.aru@gmail.com');
assert.equal(restored.name, 'Gian Nicola Aru');

for (let index = 0; index < 6; index += 1) context.createDeviceSession_('google-id-token');
assert.equal(properties.size, 5);

assert.equal(context.revokeDeviceSession_(created.sessionToken).revoked, true);
assert.throws(
  () => context.getDeviceSessionUser_(created.sessionToken),
  /Sessione dispositivo scaduta/
);
assert.throws(
  () => context.getDeviceSessionUser_('not-a-token'),
  /Sessione dispositivo scaduta/
);

console.log('Device session tests OK');

// Read all published calendars, including colleagues without personal-login mappings.
let calendarReads = 0;
function publishedEvent(summary, date = '2026-10-26', overrides = {}) {
  const nextDay = new Date(Date.parse(date) + 86400000).toISOString().slice(0, 10);
  return {
    summary,
    start: { date }, end: { date: nextDay },
    extendedProperties: { private: { plannerTurniBroadcast: '1' } },
    ...overrides,
  };
}
const validShift = publishedEvent('8-14** - ORL.PED.RB+GINE', '2026-10-26', {
  id: 'secret-id', description: 'private', location: 'private',
  start: { dateTime: '2026-10-26T08:00:00+01:00' },
  end: { dateTime: '2026-10-26T14:00:00+01:00' },
});
const codedLabels = [
  '8-14', '8-15', '8-16', '8-20', '14-20', '20-24', '0-8',
  'R', 'RS', 'RO', 'RF', 'F', 'PT', 'CSM', 'CSNM', 'CS', 'C',
  'AGGPF', 'AGGPO', 'AGGP', 'AF', 'AO', 'M', 'L.104', 'L', 'REP GIORNO', 'REP NOTTE',
  '8-20 - CALÃ’+END', 'AGGP**',
];
const validCodedEvents = codedLabels.map(summary => publishedEvent(summary, '2026-10-26', {
  description: 'Nota privata',
  location: 'Luogo privato',
}));
const rejectedShifts = [
  publishedEvent('F - TESTO PRIVATO'),
  publishedEvent('F', '2026-10-26', { extendedProperties: {} }),
  publishedEvent('PT - TESTO PRIVATO'),
  publishedEvent('AGGP - ORL - TESTO PRIVATO'),
  publishedEvent('AGGPO TESTO PRIVATO'),
  publishedEvent('M', '2026-10-26', { extendedProperties: {} }),
  publishedEvent('Appuntamento privato'),
  publishedEvent('8-14 - TESTO PRIVATO'),
  publishedEvent('8-14 - ORL+TESTO PRIVATO'),
  publishedEvent('8-14 - ORL', '2026-10-26', { extendedProperties: {} }),
  publishedEvent('RS - TESTO PRIVATO'),
  publishedEvent('REP NOTTE TESTO PRIVATO'),
  publishedEvent('REP GIORNO', '2026-10-26', { extendedProperties: {} }),
  publishedEvent('8-14', '2026-10-27', { status: 'cancelled' }),
];
context.Calendar = {
  CalendarList: { list(options) {
    calendarReads += 1;
    return options.pageToken ? { items: [{ id: 'unmapped', summary: 'Turni Del Rio' }, { id: 'missing', summary: 'Turni Corda' }, { id: 'cardia', summary: 'Turni Cardia' }] }
      : { items: [{ id: 'aru', summary: 'Turni Aru' }, { id: 'private', summary: 'Calendario privato' }, { id: 'revoked', summary: 'Turni Masillo' }], nextPageToken: 'next' };
  } },
  Events: { list(id, options) {
    assert.notEqual(id, 'private');
    assert.notEqual(id, 'revoked');
    assert.equal(options.timeMin, '2026-10-26T00:00:00+02:00');
    assert.equal(options.timeMax, '2026-11-02T00:00:00+01:00');
    if (id === 'missing') throw new Error('Calendar unavailable');
    if (id === 'cardia') return { items: [publishedEvent('20-24', '2026-10-28')] };
    if (options.pageToken) return { items: [publishedEvent('14-20', '2026-10-27')] };
    return { items: [
      validShift,
      ...validCodedEvents,
      publishedEvent('8-14', '2026-11-02'),
      ...rejectedShifts,
    ], nextPageToken: 'more' };
  } },
};
const group = context.getGroupShifts_({ start: '2026-10-26', end: '2026-11-02' }, 'token', '');
assert.equal(calendarReads, 2);
assert.equal(group.colleagues.map(c => c.name).join(','), 'Aru,Cabianca,Cardia,Casula,Corda,Del Rio,Desogus,Mattana,Pili,Piras D,Piras F,Pistincu,Pitzalis,Puddu,Sanna,Tolu');
assert.equal(group.colleagues.find(c => c.name === 'Cardia').unpublished, false);
assert.equal(group.colleagues.find(c => c.name === 'Cardia').events[0].summary, '20-24');
assert.deepEqual(Array.from(group.colleagues[0].events, event => event.summary),
  ['8-14** - ORL.PED.RB+GINE', ...codedLabels, '14-20']);
assert.equal(group.colleagues.find(c => c.name === 'Corda').unavailable, true);
assert.equal(group.colleagues.find(c => c.name === 'Corda').unpublished, false);
assert.equal(group.colleagues.find(c => c.name === 'Mattana').unpublished, true);
assert.equal(group.colleagues.find(c => c.name === 'Mattana').unavailable, false);
assert.equal(group.colleagues.find(c => c.name === 'Aru').unpublished, false);
assert.equal(JSON.stringify(group).includes('secret-id'), false);
assert.equal(JSON.stringify(group).includes('description'), false);
assert.throws(() => context.getGroupShifts_({ start: '2026-10-26', end: '2026-11-03' }, 'token', ''), /settimanale/);
const validSession = context.createDeviceSession_('token');
assert.equal(context.getGroupShifts_({ start: '2026-10-26', end: '2026-11-02' }, '', validSession.sessionToken).colleagues.length, 16);
context.getVerifiedUser_ = () => { throw new Error('Utente non autenticato.'); };
const readsBefore = calendarReads;
assert.throws(() => context.getGroupShifts_({ start: '2026-10-26', end: '2026-11-02' }, '', ''), /non autenticato/);
assert.throws(() => context.getGroupShifts_({ start: '2026-10-26', end: '2026-11-02' }, '', 'invalid'), /Sessione dispositivo scaduta/);
assert.equal(calendarReads, readsBefore);
console.log('Authenticated group shifts, pagination, partial failures and privacy tests OK');

// A persistent session can access shared requests, but ownership still applies.
context.Utilities.formatDate = date => date.toISOString().slice(0, 10);
properties.set('REQUESTS_BRIDGE_TOKEN', 'test-bridge');
const calls = [];
context.UrlFetchApp = {
  fetch(url, options) {
    assert.equal(options.headers.Authorization, 'Bearer test-bridge');
    assert.equal(options.followRedirects, false);
    const call = JSON.parse(options.payload);
    assert.equal(call.user.email, 'giannicola.aru@gmail.com');
    calls.push(call);
    return {
      getResponseCode: () => call.payload.id === 'foreign' ? 403 : 200,
      getContentText: () => call.payload.id === 'foreign'
        ? JSON.stringify({ error: 'Richiesta non modificabile.' })
        : JSON.stringify(call.action === 'bootstrap' ? [] : { ok: true }),
    };
  },
};
assert.equal(context.getBootstrapData_('', validSession.sessionToken).user.email, 'giannicola.aru@gmail.com');
for (const operation of [
  () => context.getBootstrapData_('google-token', 'invalid'),
  () => context.createOwnedEvent_({}, 'google-token', 'invalid'),
  () => context.updateOwnedEvent_({}, 'google-token', 'invalid'),
  () => context.deleteOwnedEvent_('event', 'google-token', 'invalid'),
]) assert.throws(operation, /Sessione dispositivo scaduta/);
assert.equal(calls.length, 1);
const ownPayload = { id: 'own', summary: 'FERIE', start: '2026-11-02', end: '2026-11-03' };
assert.equal(context.createOwnedEvent_(ownPayload, '', validSession.sessionToken).ok, true);
assert.equal(context.updateOwnedEvent_(ownPayload, '', validSession.sessionToken).ok, true);
assert.equal(context.deleteOwnedEvent_('own', '', validSession.sessionToken).ok, true);
assert.deepEqual(calls.map(call => call.action), ['bootstrap', 'create', 'update', 'delete']);
assert.throws(() => context.updateOwnedEvent_({ ...ownPayload, id: 'foreign' }, '', validSession.sessionToken), /non modificabile/);
assert.throws(() => context.deleteOwnedEvent_('foreign', '', validSession.sessionToken), /non modificabile/);
context.revokeDeviceSession_(validSession.sessionToken);
assert.throws(() => context.getBootstrapData_('', validSession.sessionToken), /Sessione dispositivo scaduta/);
console.log('Persistent shared-calendar sessions, revocation and ownership checks OK');

for (const [email, surname] of [
  ['cordalaura3@gmail.com', 'Corda'], ['mdesogus.76@gmail.com', 'Desogus'],
  ['paolomattana2@gmail.com', 'Mattana'], ['bpistincu@gmail.com', 'Pistincu'],
  ['cris.tolu76@gmail.com', 'Tolu'],
]) {
  const owner = context.resolveOwnerName_(email, '');
  assert.equal(context.resolveShiftCalendarSummary_(email, owner), 'Turni ' + surname);
}
context.getVerifiedUser_ = () => ({email:'cordalaura3@gmail.com', name:'Laura Corda'});
context.Calendar.CalendarList.list = () => ({items:[{id:'corda-test-calendar',summary:'Turni Corda'}]});
context.Calendar.Events.list = id => {
  assert.equal(id,'corda-test-calendar');
  return { items: [validShift, ...validCodedEvents, ...rejectedShifts] };
};
const corda = context.getPersonalShifts_({start:'2026-10-26',end:'2026-11-02'},'synthetic-token','');
assert.equal(corda.calendarName,'Turni Corda');
assert.deepEqual(Array.from(corda.events, event => event.summary),
  ['8-14** - ORL.PED.RB+GINE', ...codedLabels]);
assert.ok(corda.events.every(event => event.description === undefined && event.location === undefined));
assert.throws(() => context.resolveShiftCalendarSummary_('unknown@example.test','Unknown'), /Nessun calendario/);
console.log('All newly published doctors mapped; Corda personal shifts read the correct calendar OK');
