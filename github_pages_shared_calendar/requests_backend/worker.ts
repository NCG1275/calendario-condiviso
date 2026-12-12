interface Statement {
  bind(...values: string[]): Statement;
  first<T>(): Promise<T | null>;
  all<T>(): Promise<{ results: T[] }>;
}

interface Env {
  REQUESTS: { prepare(sql: string): Statement };
  BRIDGE_TOKEN: string;
}

interface Row {
  id: string;
  owner_email: string | null;
  owner_name: string;
  start_date: string;
  end_date_exclusive: string;
  summary: string;
  description: string;
  location: string;
  created_at: string;
  updated_at: string;
}

function view(row: Row, email: string) {
  const shared = { start: row.start_date, end: row.end_date_exclusive,
    summary: row.summary, ownerName: row.owner_name };
  if (row.owner_email !== email) return { ...shared, canEdit: false };
  return { ...shared, canEdit: true, ownerEmail: email,
    id: row.id.replace(/^google:/, ''), description: row.description, location: row.location,
    created: row.created_at, updated: row.updated_at };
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

async function handle(request: Request, env: Env) {
  if (!env.BRIDGE_TOKEN || request.headers.get('Authorization') !== 'Bearer ' + env.BRIDGE_TOKEN) {
    return reply({ error: 'Non autorizzato.' }, 401);
  }
  if (request.method !== 'POST' || new URL(request.url).pathname !== '/requests') {
    return reply({ error: 'Operazione non disponibile.' }, 404);
  }
  const { action, user, payload } = await request.json() as {
    action: string; user: {email: string; name: string}; payload: Record<string, unknown>;
  };
  const email = text(user?.email).toLowerCase();
  if (!email || !payload) return reply({ error: 'Dati mancanti.' }, 400);
  const db = env.REQUESTS;
  const now = new Date().toISOString();
  const id = text(payload.id);
  const storedId = id.startsWith('d1:') ? id : 'google:' + id;
  const denied = () => reply({ error: 'Richiesta assente o non modificabile.' }, 403);
  if (action === 'delete') {
    const deleted = await db.prepare(`UPDATE requests SET deleted_at=?, updated_at=?
      WHERE id=? AND owner_email=? AND deleted_at IS NULL RETURNING id`)
      .bind(now, now, storedId, email).first();
    return deleted ? reply({ ok: true, id }) : denied();
  }
  const { start, end } = payload;
  if (!validDay(start) || !validDay(end) || end <= start) {
    return reply({ error: 'Intervallo non valido.' }, 400);
  }
  if (action === 'bootstrap') {
    const rows = await db.prepare(`SELECT * FROM requests
      WHERE deleted_at IS NULL AND start_date < ? AND end_date_exclusive > ?
      ORDER BY start_date, created_at, id`).bind(end, start).all<Row>();
    return reply(rows.results.map(row => view(row, email)));
  }
  const summary = text(payload.summary);
  if (!summary) return reply({ error: 'Titolo obbligatorio.' }, 400);
  const values = [text(user.name), summary, summary.toUpperCase(), text(payload.description),
    start, end, now];
  if (action === 'create') {
    const created = await db.prepare(`INSERT INTO requests
      (owner_name, summary, request_type_key, description, start_date, end_date_exclusive,
       updated_at, created_at, owner_email, id, location)
      VALUES (?,?,?,?,?,?,?,?,?,?,?) RETURNING *`)
      .bind(...values, now, email, 'd1:' + crypto.randomUUID(), text(payload.location)).first<Row>();
    if (!created) throw new Error('Missing inserted row');
    return reply(view(created, email));
  }
  if (action === 'update') {
    const updated = await db.prepare(`UPDATE requests SET owner_name=?, summary=?, request_type_key=?,
      description=?, start_date=?, end_date_exclusive=?, updated_at=?,
      location=CASE WHEN ?='yes' THEN ? ELSE location END
      WHERE id=? AND owner_email=? AND deleted_at IS NULL RETURNING *`)
      .bind(...values, typeof payload.location === 'string' ? 'yes' : 'no',
        text(payload.location), storedId, email).first<Row>();
    return updated ? reply(view(updated, email)) : denied();
  }
  return reply({ error: 'Azione non supportata.' }, 400);
}

export default {
  async fetch(request: Request, env: Env) {
    try {
      return await handle(request, env);
    } catch (error) {
      if (String(error).includes('Overlapping request')) {
        return reply({ error: 'Esiste già una richiesta dello stesso tipo per questi giorni.' }, 409);
      }
      return reply({ error: 'Archivio richieste temporaneamente non disponibile.' }, 503);
    }
  },
};
