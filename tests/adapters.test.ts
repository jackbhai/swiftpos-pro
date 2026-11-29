import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { validateConfig, getAdapter, type CloudConfig } from '../src/lib/cloud/providers';

const cfg = (over: Partial<CloudConfig> = {}): CloudConfig => ({ provider: 'rest', ...over });

describe('validateConfig', () => {
  it('firebase needs projectId + apiKey', () => {
    expect(validateConfig('firebase', cfg()).ok).toBe(false);
    expect(validateConfig('firebase', cfg({ projectId: 'p', apiKey: 'k' })).ok).toBe(true);
  });
  it('supabase validates URL shape', () => {
    expect(validateConfig('supabase', cfg({ url: 'https://x.supabase.co', anonKey: 'a' })).ok).toBe(true);
    const bad = validateConfig('supabase', cfg({ url: 'https://example.com', anonKey: 'a' }));
    expect(bad.ok).toBe(false);
    expect(bad.missing.join(' ')).toContain('format');
  });
  it('mongodb needs app id, key, cluster, database', () => {
    const v = validateConfig('mongodb', cfg({ dataApiAppId: 'data-abc' }));
    expect(v.ok).toBe(false);
    expect(v.missing.length).toBe(3);
    expect(validateConfig('mongodb', cfg({ dataApiAppId: 'd', apiKey: 'k', dataSource: 'Cluster0', database: 'swiftpos' })).ok).toBe(true);
  });
  it('airtable needs base id + token; rest needs endpoint', () => {
    expect(validateConfig('airtable', cfg({ airtableBaseId: 'appX', token: 'pat' })).ok).toBe(true);
    expect(validateConfig('airtable', cfg()).ok).toBe(false);
    expect(validateConfig('rest', cfg({ endpoint: 'https://api.x.com/sync' })).ok).toBe(true);
    expect(validateConfig('rest', cfg({ endpoint: 'api.x.com' })).ok).toBe(false);
  });
});

describe('adapters with mocked fetch', () => {
  let calls: { url: string; init?: any }[] = [];
  const okJson = (body: any) => ({ ok: true, status: 200, json: async () => body, text: async () => JSON.stringify(body) });

  beforeEach(() => {
    calls = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: any) => {
      calls.push({ url: String(url), init });
      return okJson({});
    }));
  });
  afterEach(() => vi.unstubAllGlobals());

  it('rest: test hits /ping, push posts rows, pull parses array', async () => {
    const ad = getAdapter('rest')!;
    const c = cfg({ endpoint: 'https://api.x.com/sync', token: 't1' });
    expect((await ad.test(c)).ok).toBe(true);
    expect(calls[0].url).toBe('https://api.x.com/sync/ping');
    expect(calls[0].init.headers.Authorization).toBe('Bearer t1');

    const pushed = await ad.push(c, 'liveOrders', [{ id: 'lo_1', updatedAt: 5 }]);
    expect(pushed).toEqual({ ok: true, count: 1 });
    expect(calls[1].init.method).toBe('POST');
    expect(JSON.parse(calls[1].init.body).rows[0].id).toBe('lo_1');

    vi.stubGlobal('fetch', vi.fn(async () => okJson([{ id: 'lo_1' }])));
    const pulled = await ad.pull(c, 'liveOrders', 0);
    expect(pulled.rows).toHaveLength(1);
  });

  it('rest: test reports config error before any network call', async () => {
    const ad = getAdapter('rest')!;
    const r = await ad.test(cfg());
    expect(r.ok).toBe(false);
    expect(r.code).toBe('CONFIG');
    expect(calls.length).toBe(0);
  });

  it('mongodb: push upserts into swiftpos_sync with composite id', async () => {
    const ad = getAdapter('mongodb')!;
    const c = cfg({ provider: 'mongodb', dataApiAppId: 'data-abc', apiKey: 'mk', dataSource: 'Cluster0', database: 'swiftpos' });
    const r = await ad.push(c, 'liveOrders', [{ id: 'lo_9', updatedAt: 42 }]);
    expect(r.ok).toBe(true);
    expect(calls[0].url).toContain('/action/updateOne');
    const body = JSON.parse(calls[0].init.body);
    expect(body.collection).toBe('swiftpos_sync');
    expect(body.update.$set.id).toBe('liveOrders:lo_9');
    expect(body.update.$set.data.id).toBe('lo_9');
    expect(body.upsert).toBe(true);
    expect(calls[0].init.headers['api-key']).toBe('mk');
  });

  it('mongodb: pull maps documents back to rows', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => okJson({ documents: [{ data: { id: 'lo_1' } }, { data: { id: 'lo_2' } }] })));
    const ad = getAdapter('mongodb')!;
    const c = cfg({ provider: 'mongodb', dataApiAppId: 'd', apiKey: 'k', dataSource: 'C', database: 'db' });
    const r = await ad.pull(c, 'liveOrders', 7);
    expect(r.rows.map((x: any) => x.id)).toEqual(['lo_1', 'lo_2']);
  });

  it('mongodb: test fails cleanly on bad config', async () => {
    const ad = getAdapter('mongodb')!;
    const r = await ad.test(cfg({ provider: 'mongodb' }));
    expect(r.ok).toBe(false);
    expect(r.code).toBe('CONFIG');
    expect(calls.length).toBe(0);
  });

  it('airtable: push upserts on id in batches, data stringified', async () => {
    const ad = getAdapter('airtable')!;
    const c = cfg({ provider: 'airtable', airtableBaseId: 'appX', token: 'pat_1' });
    const rows = Array.from({ length: 12 }, (_, i) => ({ id: 'lo_' + i, updatedAt: i }));
    const r = await ad.push(c, 'liveOrders', rows);
    expect(r).toEqual({ ok: true, count: 12 });
    expect(calls.length).toBe(2); // 10 + 2
    const body = JSON.parse(calls[0].init.body);
    expect(body.performUpsert.fieldsToMergeOn).toEqual(['id']);
    expect(body.records[0].fields.id).toBe('liveOrders:lo_0');
    expect(JSON.parse(body.records[0].fields.data).id).toBe('lo_0');
  });

  it('airtable: pull parses record JSON back to rows', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => okJson({
      records: [
        { fields: { data: JSON.stringify({ id: 'lo_1' }) } },
        { fields: { data: 'not-json' } },
        { fields: { data: JSON.stringify({ id: 'lo_2' }) } },
      ],
    })));
    const ad = getAdapter('airtable')!;
    const r = await ad.pull(cfg({ provider: 'airtable', airtableBaseId: 'appX', token: 't' }), 'liveOrders', 0);
    expect(r.rows.map((x: any) => x.id)).toEqual(['lo_1', 'lo_2']);
  });

  it('network failure is reported, never thrown', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline'); }));
    const ad = getAdapter('rest')!;
    const r = await ad.test(cfg({ endpoint: 'https://api.x.com' }));
    expect(r.ok).toBe(false);
    expect(r.code).toBe('NETWORK');
    const p = await ad.push(cfg({ endpoint: 'https://api.x.com' }), 'sales', [{ id: 's1' }]);
    expect(p.ok).toBe(false);
  });
});
