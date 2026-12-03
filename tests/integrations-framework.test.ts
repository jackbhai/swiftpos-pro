import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  INTEGRATIONS, integrationById, prepareIntegrationConfig, validateIntegrationConfig,
  normalizeNtfyConfig, validateNtfyTopic, buildNtfyPublishUrl, publishNtfy,
  recordIntegrationTest, integrationState, buildLaafficRequest, sendLaafficSms,
} from '../src/lib/integrations';
import { BRAND_LOGOS } from '../src/lib/brandLogos';
import { ntfySend, smsSend } from '../src/lib/integrationsActions';
import { useSettings } from '../src/store/settings';

const jsonRes = (status: number, body: any) => ({
  ok: status >= 200 && status < 300,
  status,
  text: async () => (typeof body === 'string' ? body : JSON.stringify(body)),
  json: async () => (typeof body === 'string' ? JSON.parse(body) : body),
});

beforeEach(() => {
  useSettings.setState({ integrations: {} });
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('ntfy — jad wali galtiyon ki pakki jaanch', () => {
  it('server khaali ho to asal default bharta hai, sirf placeholder nahi', () => {
    const def = integrationById('ntfy')!;
    const cfg = prepareIntegrationConfig(def, { topic: 'meri-dukaan-x7k2' });
    expect(cfg.server).toBe('https://ntfy.sh');
    expect(cfg.topic).toBe('meri-dukaan-x7k2');
  });
  it('topic me pura link paste ho to sirf topic nikalta hai', () => {
    expect(normalizeNtfyConfig({ server: 'https://ntfy.sh/', topic: 'https://ntfy.sh/meri-dukaan-x7k2?x=1' }))
      .toEqual({ server: 'https://ntfy.sh', topic: 'meri-dukaan-x7k2' });
    expect(normalizeNtfyConfig({ server: 'https://ntfy.sh/meri-dukaan-x7k2', topic: '' }).topic).toBe('meri-dukaan-x7k2');
    expect(normalizeNtfyConfig({ server: 'ntfy.sh', topic: '/abc-def_1/' }).server).toBe('https://ntfy.sh');
  });
  it('topic ke niyam — dot/space/link aur rakhe hue shabd mana hain', () => {
    expect(validateNtfyTopic('meri-dukaan_x7k2')).toBeNull();
    expect(validateNtfyTopic('my.shop')).toMatch(/sirf angrezi akshar/);
    expect(validateNtfyTopic('my shop')).toMatch(/sirf angrezi akshar/);
    expect(validateNtfyTopic('json')).toMatch(/rakha hua/);
    expect(validateNtfyTopic('x'.repeat(65))).toMatch(/64/);
  });
  it('publish URL me title/tags query se jate hain, custom header par bharosa nahi', () => {
    const u = buildNtfyPublishUrl({ server: 'https://ntfy.sh/', topic: 'abc-def' }, 'SwiftPOS jud gaya');
    expect(u).toContain('https://ntfy.sh/abc-def?');
    expect(u).toContain('title=SwiftPOS+jud+gaya');
    expect(u).toContain('tags=white_check_mark');
  });
  it('asal publish — ntfy ki JSON pushti (ID + wahi topic) par hi pass', async () => {
    const fetchMock = vi.fn(async () => jsonRes(200, { id: 'abc123def456', event: 'message', topic: 'abc-def', message: 'hi' }));
    vi.stubGlobal('fetch', fetchMock);
    const r = await publishNtfy({ server: 'https://ntfy.sh', topic: 'abc-def' }, 'hello');
    expect(r.ok).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as any[];
    expect(String(url)).toContain('https://ntfy.sh/abc-def?');
    expect(init.method).toBe('POST');
    expect(init.body).toBe('hello');
  });
  it('200 aaye par ntfy ki pushti na mile to Connected NAHI banta', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => jsonRes(200, '<html>ok</html>')));
    const r = await publishNtfy({ server: 'https://ntfy.sh', topic: 'abc-def' }, 'hello');
    expect(r.ok).toBe(false);
    expect(r.code).toBe('SERVER');
  });
  it('403 par shabdon me wajah — raw server error chipka kar nahi', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => jsonRes(403, { error: 'forbidden raw stack xyz', code: 40301 })));
    const r = await publishNtfy({ server: 'https://ntfy.sh', topic: 'abc-def' }, 'hello');
    expect(r.ok).toBe(false);
    expect(r.code).toBe('AUTH');
    expect(r.message).not.toContain('raw stack');
    expect(r.message).toMatch(/ijazat|login/);
  });
  it('network fail par NETWORK code aur saaf salah', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch'); }));
    const r = await publishNtfy({ server: 'https://ntfy.sh', topic: 'abc-def' }, 'hello');
    expect(r.ok).toBe(false);
    expect(r.code).toBe('NETWORK');
    expect(r.message).toMatch(/Internet/);
  });
  it('roz wala ntfySend bhi yahi pushti-wala rasta leta hai', async () => {
    useSettings.setState({ integrations: { ntfy: { cfg: { server: 'https://ntfy.sh', topic: 'abc-def' }, connected: true, testedAt: 1, lastMsg: '', toggles: {} } } });
    vi.stubGlobal('fetch', vi.fn(async () => jsonRes(200, { id: 'm1', event: 'message', topic: 'abc-def' })));
    const r = await ntfySend('Day close ho gaya');
    expect(r.ok).toBe(true);
  });
});

describe('framework — required, defaults, haalat', () => {
  it('zaroori khane ginata hai; optional wale nahi ginata', () => {
    const rz = validateIntegrationConfig(integrationById('razorpay')!, prepareIntegrationConfig(integrationById('razorpay')!, {}));
    expect(rz.missing).toEqual(expect.arrayContaining(['Key ID', 'Key Secret']));
    expect(rz.missing).not.toContain('UPI ID / VPA (optional)');
    const cp = validateIntegrationConfig(integrationById('custompay')!, prepareIntegrationConfig(integrationById('custompay')!, { endpoint: 'https://x.example/pay' }));
    expect(cp.missing).toEqual([]);
  });
  it('select aur asal defaults cfg me sach me bharte hain', () => {
    const cf = prepareIntegrationConfig(integrationById('cashfree')!, { appId: 'a12345678', secretKey: 's1234567890' });
    expect(cf.env).toBe('sandbox');
    const fb = prepareIntegrationConfig(integrationById('db-firebase')!, { projectId: 'p', apiKey: 'k' });
    expect(fb.collectionPrefix).toBe('swiftpos');
  });
  it('har def ke har field par help hai (registry ka purana niyam barkarar)', () => {
    for (const d of INTEGRATIONS) for (const f of d.fields) expect(f.help, `${d.id}.${f.key}`).toBeTruthy();
  });
  it('test ka nateeja state me — pass par Connected, fail par Error ki pehchan', () => {
    recordIntegrationTest('ntfy', { server: 'https://ntfy.sh', topic: 'abc-def' }, { ok: true, message: 'pass' });
    let st = integrationState(useSettings.getState().integrations, 'ntfy');
    expect(st.connected).toBe(true); expect(st.lastOk).toBe(true); expect(st.testedAt).toBeGreaterThan(0);
    recordIntegrationTest('ntfy', { server: 'https://ntfy.sh', topic: 'abc-def' }, { ok: false, message: 'fail', code: 'AUTH' });
    st = integrationState(useSettings.getState().integrations, 'ntfy');
    expect(st.connected).toBe(false); expect(st.lastOk).toBe(false); expect(st.lastCode).toBe('AUTH');
  });
});

describe('jhutha pass band — custompay / sms / gsp / telegram / db', () => {
  it('custompay: 200 par link na mile to fail; link mile to pass; 401 par AUTH', async () => {
    const def = integrationById('custompay')!;
    vi.stubGlobal('fetch', vi.fn(async () => jsonRes(200, { status: 'ok' })));
    expect((await def.test({ endpoint: 'https://pay.example/links' })).ok).toBe(false);
    vi.stubGlobal('fetch', vi.fn(async () => jsonRes(200, { url: 'https://pay.example/p/1' })));
    expect((await def.test({ endpoint: 'https://pay.example/links' })).ok).toBe(true);
    vi.stubGlobal('fetch', vi.fn(async () => jsonRes(401, { error: 'bad token' })));
    const r = await def.test({ endpoint: 'https://pay.example/links', token: 'x' });
    expect(r.ok).toBe(false); expect(r.code).toBe('AUTH');
  });
  it('custompay ka test asal link-wala payload bhejta hai (amount/test format purana nakli nahi)', async () => {
    const def = integrationById('custompay')!;
    const fetchMock = vi.fn(async () => jsonRes(200, { link: 'https://pay.example/p/2' }));
    vi.stubGlobal('fetch', fetchMock);
    await def.test({ endpoint: 'https://pay.example/links' });
    const body = JSON.parse((fetchMock.mock.calls[0] as any[])[1].body);
    expect(body.amount).toBe(1);
    expect(body.reference).toBe('swiftpos-test');
  });
  it('sms: balance padh sake to pass; invalid key par AUTH; 404 par fail', async () => {
    const def = integrationById('sms')!;
    const cfg = { authkey: 'KEY123456789', senderId: 'SWFTPS', route: '4' };
    vi.stubGlobal('fetch', vi.fn(async () => jsonRes(200, '250.50')));
    expect((await def.test(cfg)).ok).toBe(true);
    vi.stubGlobal('fetch', vi.fn(async () => jsonRes(200, 'Invalid authkey provided')));
    const bad = await def.test(cfg);
    expect(bad.ok).toBe(false); expect(bad.code).toBe('AUTH');
    vi.stubGlobal('fetch', vi.fn(async () => jsonRes(404, 'not found')));
    expect((await def.test(cfg)).ok).toBe(false);
  });
  it('gsp: aam web page (JSON nahi) par Connected nahi banta', async () => {
    const def = integrationById('gsp')!;
    const cfg = { baseUrl: 'https://gsp.example/api', username: 'u', password: 'p', gstin: '07ABCDE1234F1Z5' };
    vi.stubGlobal('fetch', vi.fn(async () => jsonRes(200, '<html>home</html>')));
    expect((await def.test(cfg)).ok).toBe(false);
    vi.stubGlobal('fetch', vi.fn(async () => jsonRes(200, { status: 'up' })));
    expect((await def.test(cfg)).ok).toBe(true);
  });
  it('telegram: galat token par getMe hi rok deta hai — message bhejne ki koshish bhi nahi hoti', async () => {
    const def = integrationById('telegram')!;
    const fetchMock = vi.fn(async () => jsonRes(401, { ok: false, description: 'Unauthorized' }));
    vi.stubGlobal('fetch', fetchMock);
    const r = await def.test({ botToken: '123456:AAE_fake_token_1234567890', chatId: '42' });
    expect(r.ok).toBe(false); expect(r.code).toBe('AUTH');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String((fetchMock.mock.calls[0] as any[])[0])).toContain('/getMe');
  });
  it('webhook: asal POST jata hai aur 200 par hi pass', async () => {
    const def = integrationById('webhook')!;
    const fetchMock = vi.fn(async () => jsonRes(200, { ok: true }));
    vi.stubGlobal('fetch', fetchMock);
    const r = await def.test({ url: 'https://hooks.example/swiftpos' });
    expect(r.ok).toBe(true);
    const [url, init] = fetchMock.mock.calls[0] as any[];
    expect(url).toBe('https://hooks.example/swiftpos');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body).event).toBe('swiftpos.test');
  });
  it('db-supabase: table baki ho to SETUP (fail nahi), URL galat to NOTFOUND, key mana kare to AUTH', async () => {
    const def = integrationById('db-supabase')!;
    const cfg = { url: 'https://abc.supabase.co', anonKey: 'anon-key' };
    // Naya project: key sahi, table abhi nahi bana → SETUP (faisla table
    // wale pate se banta hai — root pata publishable key par hamesha 401
    // deta hai, isliye test use kabhi key-parakh ke liye nahi bulata)
    vi.stubGlobal('fetch', vi.fn(async (url: any) => String(url).endsWith('/rest/v1/')
      ? jsonRes(200, {})
      : jsonRes(404, { code: 'PGRST205', message: "Could not find the table 'public.swiftpos_sync' in the schema cache" })));
    let r = await def.test(cfg);
    expect(r.ok).toBe(false); expect(r.code).toBe('SETUP');
    expect(r.message).not.toContain('auto-fix');
    // Project hi nahi (root bhi 404, koi table-chinh nahi) → NOTFOUND
    vi.stubGlobal('fetch', vi.fn(async () => jsonRes(404, { message: 'not found' })));
    r = await def.test(cfg);
    expect(r.ok).toBe(false); expect(r.code).toBe('NOTFOUND');
    // Key galat → AUTH
    vi.stubGlobal('fetch', vi.fn(async () => jsonRes(401, { message: 'unauthorized' })));
    r = await def.test(cfg);
    expect(r.ok).toBe(false); expect(r.code).toBe('AUTH');
  });
});

describe('laaffic — official docs wala SMS connector (38va)', () => {
  const cfg = { appId: 'app123', apiKey: 'key123456', apiSecret: 'secret123456', senderId: '', testNumber: '919876543210' };
  it('registry me 38 integrations aur laaffic ka asal brand logo hai', () => {
    expect(INTEGRATIONS.length).toBe(38);
    expect(integrationById('laaffic')).toBeTruthy();
    expect(BRAND_LOGOS['laaffic']).toBeTruthy();
    expect(BRAND_LOGOS['laaffic'].vb).toBe('0 0 69 52');
    expect(BRAND_LOGOS['laaffic'].grad).toContain('#FF1454');
  });
  it('request docs jaisa hai — POST /v3/sendSms, Basic auth (key:secret), JSON body', async () => {
    const { url, init } = buildLaafficRequest(cfg, '919876543210', 'hello');
    expect(url).toBe('https://api.laaffic.com/v3/sendSms');
    expect(init.method).toBe('POST');
    const headers = init.headers as Record<string, string>;
    expect(headers.Authorization).toBe(`Basic ${btoa('key123456:secret123456')}`);
    const body = JSON.parse(init.body as string);
    expect(body).toEqual({ appId: 'app123', numbers: '919876543210', content: 'hello' });
  });
  it('status "0" + msgId par hi pass; senderId bhara ho to body me jata hai', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => jsonRes(200, { status: '0', success: '1', fail: '0', array: [{ msgId: 'M123', number: '919876543210' }] })));
    const r = await sendLaafficSms(cfg, '919876543210', 'hi');
    expect(r.ok).toBe(true); expect(r.msgId).toBe('M123');
    const { init } = buildLaafficRequest({ ...cfg, senderId: 'MYSHOP' }, '919876543210', 'hi');
    expect(JSON.parse(init.body as string).senderId).toBe('MYSHOP');
  });
  it('docs wale status codes shabdon me badalte hain — -1 auth, -10 balance, -9 number', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => jsonRes(200, { status: '-1', reason: 'Authentication error' })));
    let r = await sendLaafficSms(cfg, '919876543210', 'hi');
    expect(r.ok).toBe(false); expect(r.code).toBe('AUTH');
    vi.stubGlobal('fetch', vi.fn(async () => jsonRes(200, { status: '-10', reason: 'insufficient' })));
    r = await sendLaafficSms(cfg, '919876543210', 'hi');
    expect(r.ok).toBe(false); expect(r.message).toMatch(/balance/);
    vi.stubGlobal('fetch', vi.fn(async () => jsonRes(200, { status: '-9', reason: 'abnormal' })));
    r = await sendLaafficSms(cfg, '123', 'hi');
    expect(r.ok).toBe(false); expect(r.code).toBe('CONFIG');
  });
  it('HTTP 401 par AUTH; jawab hi na mile to jhutha pass nahi', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => jsonRes(401, 'unauthorized')));
    let r = await sendLaafficSms(cfg, '919876543210', 'hi');
    expect(r.ok).toBe(false); expect(r.code).toBe('AUTH');
    vi.stubGlobal('fetch', vi.fn(async () => jsonRes(200, '<html>ok</html>')));
    r = await sendLaafficSms(cfg, '919876543210', 'hi');
    expect(r.ok).toBe(false);
  });
  it('wizard test asal sendSms call karta hai — test number par', async () => {
    const def = integrationById('laaffic')!;
    const fetchMock = vi.fn(async () => jsonRes(200, { status: '0', array: [{ msgId: 'T1' }] }));
    vi.stubGlobal('fetch', fetchMock);
    const r = await def.test(cfg);
    expect(r.ok).toBe(true);
    const [url, init] = fetchMock.mock.calls[0] as any[];
    expect(url).toBe('https://api.laaffic.com/v3/sendSms');
    expect(JSON.parse(init.body).numbers).toBe('919876543210');
  });
  it('smsSend ka asal kaam — MSG91 band ho to Laaffic se jata hai', async () => {
    useSettings.setState({ integrations: { laaffic: { cfg, connected: true, testedAt: 1, lastMsg: '', toggles: {} } } });
    vi.stubGlobal('fetch', vi.fn(async () => jsonRes(200, { status: '0', array: [{ msgId: 'Z9' }] })));
    const r = await smsSend('9876543210', 'Bill bhej diya');
    expect(r.ok).toBe(true);
    expect(r.message).toMatch(/Laaffic/);
  });
});
