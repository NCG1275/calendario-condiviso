interface Statement {
  bind(...values: string[]): Statement;
  first<T>(): Promise<T | null>;
  all<T>(): Promise<{ results: T[] }>;
}

interface Env {
  SHIFTS: { prepare(sql: string): Statement };
  BRIDGE_TOKEN: string;
  PUBLISH_TOKEN: string;
}

function reply(result: unknown, status = 200) {
  return Response.json(result, { status, headers: { 'Cache-Control': 'private, no-store' } });
}

function validDay(day: unknown): day is string {
  return typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day)
    && Number.isFinite(Date.parse(day)) && new Date(day).toISOString().slice(0, 10) === day;
}

function text(value: unknown) {
  return typeof value === 'string' ? value.trim() : '';
}

const doctors = ['Aru','Cabianca','Cardia','Casula','Corda','Del Rio','Desogus','Mattana',
  'Pili','Piras D','Piras F','Pistincu','Pitzalis','Puddu','Sanna','Tolu'];
const codes = new Set('8-14 8-15 8-16 8-20 14-20 20-24 0-8 R RS RO RF F PT CSM CSNM CS C AGGPF AGGPO AGGP AF AO M L.104 L'.split(' '));
const destinations = new Set(('CH.GEN CH.URG COLOP DS SG G GPO OCUL.PED OCUL.POL ORL ORL.PED EMO ' +
  'ENDO GINE ORTO PLAST RADIOLOGIA VASC CALÒ CALÃ’ PISANU ZORCOLO END').split(' '));

function coded(label: string) {
  if (label === 'REP GIORNO' || label === 'REP NOTTE') return true;
  const [code, dest, extra] = label.split(' - ');
  return extra === undefined && codes.has(code.replace(/\*\*$/, '')) &&
    (dest === undefined || dest.split('+').every(d => destinations.has(d.replace(/\.RB$/, ''))));
}

type Shift = { summary: string; start: string; end: string; colorId: string };
type Roster = Record<string, Shift[]>;
const dayMs = 86400000;
function validTime(value: string) {
  return typeof value === 'string' && validDay(value.slice(0,10)) &&
    (value.length === 10 || /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?(?:Z|\+0[12]:00)$/.test(value));
}

async function publish(request: Request, env: Env) {
  if (!env.PUBLISH_TOKEN || request.headers.get('Authorization') !== 'Bearer ' + env.PUBLISH_TOKEN)
    return reply({error:'Non autorizzato.'},401);
  const invalid = () => reply({error:'Settimana incompleta o turno non codificato.'},400);
  const {monday, roster} = await request.json() as {monday:string; roster:Roster};
  if (!validDay(monday) || new Date(monday).getUTCDay() !== 1 ||
      !roster || Object.keys(roster).length !== doctors.length) return invalid();
  const next = new Date(Date.parse(monday)+7*dayMs).toISOString().slice(0,10);
  const clean: Roster = {};
  let count = 0;
  for (const name of doctors) {
    const events = roster[name];
    if (!Array.isArray(events) || events.length > 70) return invalid();
    clean[name] = [];
    for (const event of events) {
      if (!event || Object.keys(event).length !== 4) return invalid();
      const {summary,start,end,colorId} = event;
      if (typeof summary !== 'string' || summary.length > 100 || !coded(summary) ||
          typeof colorId !== 'string' || !/^(?:[1-9]|10|11)?$/.test(colorId) ||
          !validTime(start) || !validTime(end) || start < monday || start >= next ||
          !(Date.parse(end) > Date.parse(start))) return invalid();
      clean[name].push({summary,start,end,colorId});
      count++;
    }
  }
  const saved = await env.SHIFTS.prepare(
    'INSERT INTO shift_weeks(monday,roster,published_at) VALUES (?,?,?) ' +
    'ON CONFLICT(monday) DO UPDATE SET roster=excluded.roster,published_at=excluded.published_at ' +
    'WHERE shift_weeks.roster <> excluded.roster RETURNING monday'
  ).bind(monday,JSON.stringify(clean),new Date().toISOString()).first();
  return reply({monday,count,changed:Boolean(saved)});
}

async function shifts(env: Env, start:string, end:string, name:string) {
  if (Date.parse(end)-Date.parse(start)>62*dayMs || (name && !doctors.includes(name)))
    return reply({error:'Intervallo o medico non valido.'},400);
  const rows = await env.SHIFTS.prepare(
    "SELECT roster FROM shift_weeks WHERE monday >= date(?,'-6 days') AND monday < ? ORDER BY monday"
  ).bind(start,end).all<{roster:string}>();
  const result: Roster = {};
  for (const doctor of name ? [name] : doctors) result[doctor]=[];
  for (const row of rows.results) {
    const week: Roster = JSON.parse(row.roster);
    for (const doctor of Object.keys(result)) {
      for (const event of week[doctor]) {
        if (event.start >= start && event.start < end) result[doctor].push(event);
      }
    }
  }
  return result;
}

async function handle(request: Request, env: Env) {
  if (request.method === 'POST' && new URL(request.url).pathname === '/publish')
    return publish(request, env);
  if (!env.BRIDGE_TOKEN || request.headers.get('Authorization') !== 'Bearer ' + env.BRIDGE_TOKEN) {
    return reply({ error: 'Non autorizzato.' }, 401);
  }
  if (request.method !== 'POST' || new URL(request.url).pathname !== '/shifts') {
    return reply({ error: 'Operazione non disponibile.' }, 404);
  }
  const { action, payload } = await request.json() as {action:string;payload:Record<string,unknown>};
  const {start,end}=payload;
  if (!validDay(start) || !validDay(end) || end<=start ||
      (action==='groupShifts' && Date.parse(end)-Date.parse(start)!==7*dayMs))
    return reply({error:'Intervallo non valido.'},400);
  if (action === 'personalShifts' || action === 'groupShifts') {
    const name = action === 'personalShifts' ? text(payload.doctor) : '';
    if (!name && action === 'personalShifts') return reply({error:'Medico mancante.'},400);
    const result = await shifts(env,start,end,name);
    if (result instanceof Response) return result;
    if (name) return reply(result[name]);
    return reply(Object.entries(result).map(([name,events]) => ({
      name, events: events.map(e => ({summary:e.summary, start:e.start.slice(0,10)})),
      unavailable:false, unpublished:!events.length
    })));
  }
  return reply({error:'Operazione non disponibile.'},404);
}

export default {
  async fetch(request:Request, env:Env) {
    try {
      return await handle(request,env);
    } catch {
      return reply({error:'Archivio turni temporaneamente non disponibile.'},503);
    }
  }
};
