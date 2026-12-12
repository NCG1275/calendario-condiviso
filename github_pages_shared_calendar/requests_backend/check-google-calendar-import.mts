import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

type JsonRecord = Record<string, unknown>;

type RequestRow = {
  id: string;
  ownerEmail: string | null;
  ownerName: string;
  summary: string;
  requestTypeKey: string;
  description: string;
  location: string;
  start: string;
  end: string;
  created: string;
  updated: string;
  deletedAt: string | null;
};

function object(value: unknown): JsonRecord {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as JsonRecord
    : {};
}

function string(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function isDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value);
  return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value;
}

function getEvents(value: unknown): JsonRecord[] {
  const snapshot = object(value);
  if (snapshot.format !== 'calendario-condiviso/google-calendar-requests-v1' ||
      !Array.isArray(snapshot.pages)) {
    throw new Error('Unsupported calendar backup');
  }
  const events = snapshot.pages.flatMap((page) => {
    const items = object(page).items ?? [];
    if (!Array.isArray(items)) throw new Error('Invalid calendar page items');
    return items.map(object);
  });
  const ids = events.map((event) => string(event.id));
  if (events.length === 0 || events.length !== snapshot.event_count ||
      ids.includes('') || new Set(ids).size !== ids.length) {
    throw new Error('Unexpected count or missing or duplicate source event ID');
  }
  return events;
}

function toRequest(event: JsonRecord): RequestRow | null {
  const summary = string(event.summary);
  const start = string(object(event.start).date);
  const end = string(object(event.end).date);
  const created = string(event.created);
  const updated = string(event.updated);
  if (event.recurrence || event.recurringEventId || !summary.trim() || !isDate(start) ||
      !isDate(end) || start >= end || !Number.isFinite(Date.parse(created)) ||
      !Number.isFinite(Date.parse(updated)) ||
      !['confirmed', 'cancelled'].includes(string(event.status))) {
    return null;
  }
  const owner = object(object(event.extendedProperties).private);
  return {
    id: string(event.id),
    ownerEmail: string(owner.ownerEmail).trim().toLowerCase() || null,
    ownerName: string(owner.ownerName),
    summary,
    requestTypeKey: summary.trim().toUpperCase(),
    description: string(event.description),
    location: string(event.location),
    start,
    end,
    created,
    updated,
    deletedAt: event.status === 'cancelled' ? updated : null,
  };
}

function findOverlaps(rows: RequestRow[]) {
  const groups = new Map<string, RequestRow[]>();
  for (const row of rows) {
    if (row.deletedAt || !row.ownerEmail) continue;
    const key = JSON.stringify([row.ownerEmail, row.requestTypeKey]);
    const group = groups.get(key) ?? [];
    group.push(row);
    groups.set(key, group);
  }

  const affected = new Set<string>();
  let affectedGroups = 0;
  for (const group of groups.values()) {
    group.sort((a, b) => a.start.localeCompare(b.start));
    let groupHasOverlap = false;
    for (const [index, first] of group.entries()) {
      for (let next = index + 1; next < group.length; next += 1) {
        const second = group[next];
        if (second.start >= first.end) break;
        groupHasOverlap = true;
        affected.add(first.id);
        affected.add(second.id);
      }
    }
    if (groupHasOverlap) affectedGroups += 1;
  }
  return { affected, affectedGroups };
}

function verifyInsertAndReadback(rows: RequestRow[], affected: Set<string>) {
  const db = new DatabaseSync(':memory:');
  try {
    db.exec(readFileSync(new URL('./migrations/0001_create_requests.sql', import.meta.url), 'utf8'));
    db.exec(readFileSync(new URL('./migrations/0002_historical_overlaps.sql', import.meta.url), 'utf8'));
    const approve = db.prepare('INSERT INTO historical_overlaps VALUES (?, ?, ?, ?, ?)');
    for (const row of rows) {
      if (affected.has(row.id)) {
        approve.run(row.id, row.ownerEmail, row.requestTypeKey, row.start, row.end);
      }
    }
    const insert = db.prepare(`
      INSERT INTO requests (
        id, google_event_id, owner_email, owner_name, summary, request_type_key, description,
        location, start_date, end_date_exclusive, created_at, updated_at, deleted_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (google_event_id) DO NOTHING
    `);
    const bindings = rows.map((row) => [
      `google:${row.id}`, row.id, row.ownerEmail, row.ownerName, row.summary, row.requestTypeKey,
      row.description, row.location, row.start, row.end, row.created, row.updated, row.deletedAt,
    ]);
    for (const binding of bindings) insert.run(...binding);
    for (const binding of bindings) insert.run(...binding);
    const restored = db.prepare(`
      SELECT id, google_event_id, owner_email, owner_name, summary, request_type_key, description,
        location, start_date, end_date_exclusive, created_at, updated_at, deleted_at
      FROM requests
    `).all();
    const expected = new Map(bindings.map((binding) => [binding[0], JSON.stringify(binding)]));
    if (restored.length !== rows.length ||
        restored.some((row) => JSON.stringify(Object.values(row)) !== expected.get(String(row.id)))) {
      throw new Error('SQL trial readback does not match the proposed import rows');
    }
    return { requests: restored, historical_overlaps: db.prepare('SELECT * FROM historical_overlaps').all() };
  } finally {
    db.close();
  }
}

type Trial = ReturnType<typeof verifyInsertAndReadback>;

async function importToD1(trial: Trial) {
  const { D1_ACCOUNT_ID, D1_DATABASE_ID, D1_TOKEN } = process.env;
  if (!D1_ACCOUNT_ID || !D1_DATABASE_ID || !D1_TOKEN ||
      !/^[a-f0-9]{32}$/.test(D1_ACCOUNT_ID) || !/^[a-f0-9-]{36}$/.test(D1_DATABASE_ID)) {
    throw new Error('D1 target missing');
  }
  const url = `https://api.cloudflare.com/client/v4/accounts/${D1_ACCOUNT_ID}/d1/database/${D1_DATABASE_ID}/query`;
  async function query(sql: string, params: string[] = []): Promise<JsonRecord[]> {
    const response = await fetch(url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${D1_TOKEN}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ sql, params }),
      redirect: 'error',
    });
    const reply = object(await response.json());
    const result = Array.isArray(reply.result) ? object(reply.result[0]) : {};
    if (!response.ok || !reply.success || !result.success || !Array.isArray(result.results)) {
      console.error('D1 query failed, HTTP', response.status);
      throw new Error('D1 query failed');
    }
    return result.results;
  }

  // Each table is inserted in a single statement. Retry only after comparing existing data.
  const tables = ['historical_overlaps', 'requests'] as const;
  const empty = new Set<string>();
  async function compare(table: keyof Trial, allowEmpty: boolean) {
    const source = trial[table];
    const columns = Object.keys(source[0]);
    const actual = await query(`SELECT ${columns.join(', ')} FROM ${table}`);
    if (!actual.length && allowEmpty) {
      empty.add(table);
      return;
    }
    const encode = (row: JsonRecord) => JSON.stringify(columns.map(column => row[column]));
    const byId = new Map(source.map(row => [String(row.google_event_id), encode(row)]));
    if (actual.length !== byId.size ||
        actual.some(row => byId.get(String(row.google_event_id)) !== encode(row))) {
      console.error('D1 data mismatch in', table);
      throw new Error('Destination differs from the verified snapshot');
    }
    console.log('D1 verified', table, actual.length);
  }
  for (const table of tables) await compare(table, true);
  for (const table of tables) {
    if (!empty.has(table)) continue;
    const source = trial[table];
    const columns = Object.keys(source[0]);
    const fields = columns.map(column => `json_extract(value, '$.${column}')`);
    await query(`INSERT INTO ${table} (${columns.join(', ')})
      SELECT ${fields.join(', ')} FROM json_each(?)
      WHERE NOT EXISTS (SELECT 1 FROM ${table})`, [JSON.stringify(source)]);
    await compare(table, false);
  }
}

try {
  const input = readFileSync(0);
  const events = getEvents(JSON.parse(input.toString('utf8')));
  const rows = events.map(toRequest).filter((row): row is RequestRow => row !== null);
  const { affected, affectedGroups } = findOverlaps(rows);
  const trial = verifyInsertAndReadback(rows, affected);
  const blockers = events.length - rows.length;
  if (process.argv.includes('--d1')) {
    if (blockers || !affected.size ||
        createHash('sha256').update(input).digest('hex') !== process.env.APPROVED_SNAPSHOT_SHA256) {
      throw new Error('Unexpected migration snapshot');
    }
    await importToD1(trial);
  }
  console.log(JSON.stringify({
    sourceEvents: events.length,
    sourceCancelled: events.filter((event) => event.status === 'cancelled').length,
    unsupportedEvents: events.length - rows.length,
    overlapGroups: affectedGroups,
    overlapEvents: affected.size,
    insertedAndReadBack: rows.length,
    blockedEvents: blockers,
    readyForImport: blockers === 0,
  }, null, 2));
  if (blockers) process.exitCode = 2;
} catch {
  console.error('Migration check failed. The private source and database details were omitted.');
  process.exitCode = 1;
}
