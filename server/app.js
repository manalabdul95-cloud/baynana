import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { BY_ID, REQUIRED_IDS, OPTIONAL_IDS, SECTION_BY_ID, cleanAnswer } from '../shared/bank.js';
import { computeResults } from '../shared/scoring.js';

const TOKEN_DAYS = 90, SESSION_DAYS = 180, MAX_FAILS = 5, LOCK_MIN = 15;
class Err extends Error { constructor(status, code) { super(code); this.status = status; this.code = code; } }
const fail = (status, code) => { throw new Err(status, code); };
const OPTIONAL = new Set(OPTIONAL_IDS);

export function createApp({ db, cx, limits = {}, clientIp = () => 'x' }) {
  const app = new Hono();
  const api = new Hono();

  // محدد طلبات بسيط في الذاكرة
  const hits = new Map();
  const limit = (name, max, winSec) => async (c, next) => {
    const k = `${name}:${clientIp(c)}`, now = Date.now(), e = hits.get(k);
    if (!e || e.until < now) hits.set(k, { n: 1, until: now + winSec * 1000 });
    else if (++e.n > (limits[name] ?? max)) fail(429, 'too-many');
    if (hits.size > 20000) for (const [x, v] of hits) if (v.until < now) hits.delete(x);
    await next();
  };
  const body = async (c) => { try { const b = await c.req.json(); return b && typeof b === 'object' ? b : {}; } catch { return {}; } };
  const goodPin = (p) => { if (typeof p !== 'string' || !/^\d{6}$/.test(p)) fail(400, 'bad-pin'); if (/^(\d)\1{5}$/.test(p) || '01234567890'.includes(p) || '09876543210'.includes(p)) fail(400, 'weak-pin'); return p; };

  async function addParticipant(q, sessionId, slot, role, pin) {
    const id = cx.uuid(), code = cx.code(), token = cx.token();
    await q(`insert into participants(id,session_id,slot,role,code_hash,pin_salt,pin_hash) values($1,$2,$3,$4,$5,$6,$7)`, [id, sessionId, slot, role, cx.mac(code), pin.salt, pin.hash]);
    await newToken(q, id, token);
    return { token, code: `${code.slice(0, 5)}-${code.slice(5)}` };
  }
  const newToken = (q, pid, token) => q(`insert into tokens(hash,participant_id,expires_at) values($1,$2,now()+interval '${TOKEN_DAYS} days')`, [cx.mac(token), pid]);

  api.onError((e, c) => {
    if (e instanceof Err) return c.json({ error: e.code }, e.status);
    if (e.message === 'bad-answer') return c.json({ error: 'bad-answer' }, 400);
    console.error('api error', e.code || '', e.message); // لا تُسجل محتويات الإجابات
    return c.json({ error: 'server' }, 500);
  });
  api.use('*', bodyLimit({ maxSize: 16 * 1024, onError: (c) => c.json({ error: 'too-large' }, 413) }));
  api.use('*', limit('all', 600, 60));
  api.use('*', async (c, next) => { await next(); c.header('Cache-Control', 'no-store'); });

  // ——— الدخول ———
  api.post('/sessions', limit('create', 10, 3600), async (c) => {
    const b = await body(c);
    if (!['m', 'f'].includes(b.role)) fail(400, 'bad-role');
    if (b.adult !== true) fail(400, 'adult');
    const pin = await cx.hashPin(goodPin(b.pin));
    const sid = cx.uuid(), invite = cx.token();
    const out = await db.tx(async (q) => {
      await q(`insert into sessions(id,invite_hash,invite_enc,owner_first) values($1,$2,$3,$4)`, [sid, cx.mac(invite), cx.enc(invite, `invite:${sid}`), b.ownerFirst === true]);
      return addParticipant(q, sid, 'a', b.role, pin);
    });
    return c.json(out, 201);
  });
  api.post('/invite/check', limit('invite', 40, 600), async (c) => {
    const b = await body(c);
    const [r] = await db.q(`select p.role,s.owner_first from sessions s join participants p on p.session_id=s.id where s.invite_hash=$1`, [cx.mac(String(b.invite || ''))]);
    if (!r) fail(404, 'invite-gone');
    return c.json({ role: r.role === 'm' ? 'f' : 'm', ownerFirst: r.owner_first });
  });
  api.post('/join', limit('invite', 40, 600), async (c) => {
    const b = await body(c);
    if (b.adult !== true) fail(400, 'adult');
    const pin = await cx.hashPin(goodPin(b.pin));
    const out = await db.tx(async (q) => {
      // يستهلك الرابط ذريًا: لا يستطيع شخصان الانضمام بالرابط نفسه
      const [s] = await q(`update sessions set invite_hash=null, invite_enc=null, last_active=now() where invite_hash=$1 returning id,owner_first`, [cx.mac(String(b.invite || ''))]);
      if (!s) fail(404, 'invite-gone');
      if (s.owner_first && b.agreeFirst !== true) fail(400, 'agree-first'); // التراجع يعيد الرابط صالحًا
      const [p] = await q(`select role from participants where session_id=$1`, [s.id]);
      return addParticipant(q, s.id, 'b', p.role === 'm' ? 'f' : 'm', pin);
    });
    return c.json(out, 201);
  });
  api.post('/resume', limit('resume', 20, 900), async (c) => {
    const b = await body(c);
    const code = String(b.code || '').toUpperCase().replace(/[^A-Z0-9]/g, ''), pin = String(b.pin || '');
    // حجز المحاولة قبل التحقق، حتى لا تتجاوز الطلبات المتزامنة حد المحاولات
    const [p] = await db.q(`update participants set failed = case when locked_until is not null and locked_until <= now() then 1 else failed+1 end,
        locked_until = case when (case when locked_until is not null and locked_until <= now() then 1 else failed+1 end) >= $2 then now()+interval '${LOCK_MIN} minutes' else null end
      where code_hash=$1 and (locked_until is null or locked_until <= now()) returning id,pin_salt,pin_hash`, [cx.mac(code), MAX_FAILS]);
    if (!p) {
      const [l] = await db.q(`select 1 from participants where code_hash=$1`, [cx.mac(code)]);
      if (l) fail(429, 'locked');
      await cx.hashPin(pin); fail(401, 'bad-login');
    }
    if (!(await cx.checkPin(pin, p.pin_salt, p.pin_hash))) fail(401, 'bad-login');
    const token = cx.token();
    await db.q(`update participants set failed=0, locked_until=null where id=$1`, [p.id]);
    await newToken(db.q, p.id, token);
    return c.json({ token });
  });

  // ——— كل ما بعد هذا السطر يتطلب رمز دخول صالحًا، والهوية تُستمد منه وحده ———
  const me = new Hono();
  me.use('*', async (c, next) => {
    const t = (c.req.header('Authorization') || '').replace(/^Bearer /, '');
    const [p] = t ? await db.q(`select p.id,p.session_id,p.slot,p.role,p.completed_at,p.consent_at,p.share_looks,s.revealed_at,s.invite_enc,s.owner_first,s.released_at from tokens t
      join participants p on p.id=t.participant_id join sessions s on s.id=p.session_id where t.hash=$1 and t.expires_at>now()`, [cx.mac(t)]) : [];
    if (!p) fail(401, 'signed-out');
    c.set('p', p); c.set('tokenHash', cx.mac(t));
    await next();
  });
  const other = async (p, q = db.q) => (await q(`select id,role,completed_at,consent_at,share_looks from participants where session_id=$1 and id<>$2`, [p.session_id, p.id]))[0];
  const touch = (p, q = db.q) => q(`update sessions set last_active=now() where id=$1`, [p.session_id]);
  const answersOf = async (pid) => Object.fromEntries((await db.q(`select question_id,payload from answers where participant_id=$1`, [pid])).map((r) => [r.question_id, cx.dec(r.payload, `${pid}:${r.question_id}`)]));
  const isOpen = (a, b) => !!(a?.completed_at && b?.completed_at && a.consent_at && b.consent_at);
  const held = (p) => p.owner_first && p.slot === 'b' && !p.released_at; // بانتظار أن يشاركها منشئ الجلسة
  const canSee = (p, o) => isOpen(p, o) && !held(p);
  const needOpen = async (p) => { const o = await other(p); if (!canSee(p, o)) fail(403, 'not-open'); return o; };

  me.get('/', async (c) => {
    const p = c.get('p'), o = await other(p);
    return c.json({
      role: p.role, answers: await answersOf(p.id), completed: !!p.completed_at, consented: !!p.consent_at, shareLooks: p.share_looks,
      locked: !!p.revealed_at, invite: p.slot === 'a' && p.invite_enc ? cx.dec(p.invite_enc, `invite:${p.session_id}`) : null,
      partner: { joined: !!o, completed: !!o?.completed_at, consented: !!o?.consent_at }, open: canSee(p, o), ownerFirst: p.owner_first, owner: p.slot === 'a', released: !!p.released_at, held: isOpen(p, o) && held(p),
    });
  });
  me.put('/answers/:qid', async (c) => {
    const p = c.get('p'), qid = c.req.param('qid');
    if (!Object.hasOwn(BY_ID, qid)) fail(404, 'no-question');
    const a = cleanAnswer(qid, (await body(c)).answer, p.role);
    await db.tx(async (q) => {
      const [x] = await q(`select p.completed_at,s.revealed_at from participants p join sessions s on s.id=p.session_id where p.id=$1 for update`, [p.id]);
      if (!x) fail(401, 'signed-out');
      if (x.revealed_at || x.completed_at) fail(409, 'locked-answers');
      await q(`insert into answers(participant_id,question_id,payload) values($1,$2,$3) on conflict(participant_id,question_id) do update set payload=excluded.payload, updated_at=now()`, [p.id, qid, cx.enc(a, `${p.id}:${qid}`)]);
      await touch(p, q);
    });
    return c.json({ answer: a });
  });
  // مسح إجابات القسم الاختياري
  me.delete('/looks', async (c) => {
    const p = c.get('p');
    if (p.revealed_at || p.completed_at) fail(409, 'locked-answers');
    await db.q(`delete from answers where participant_id=$1 and question_id = any($2)`, [p.id, OPTIONAL_IDS]);
    return c.json({ ok: true });
  });
  me.post('/complete', async (c) => {
    const p = c.get('p');
    const have = new Set((await db.q(`select question_id from answers where participant_id=$1`, [p.id])).map((r) => r.question_id));
    const missing = REQUIRED_IDS.filter((id) => !have.has(id));
    if (missing.length) return c.json({ error: 'incomplete', missing }, 409);
    await db.q(`update participants set completed_at=coalesce(completed_at,now()) where id=$1`, [p.id]); await touch(p);
    return c.json({ ok: true });
  });
  me.post('/reopen', async (c) => {
    const p = c.get('p');
    await db.tx(async (q) => {
      const [s] = await q(`select revealed_at from sessions where id=$1 for update`, [p.session_id]);
      if (!s || s.revealed_at) fail(409, 'locked-answers');
      await q(`update participants set completed_at=null, consent_at=null, share_looks=false where id=$1`, [p.id]);
    });
    return c.json({ ok: true });
  });
  me.post('/consent', async (c) => {
    const p = c.get('p'), b = await body(c);
    if (b.share !== true) fail(400, 'bad-consent');
    await db.tx(async (q) => {
      await q(`select 1 from sessions where id=$1 for update`, [p.session_id]); // تسلسل موافقتين متزامنتين
      const r = await q(`update participants set consent_at=coalesce(consent_at,now()), share_looks=$2 where id=$1 and completed_at is not null returning id`, [p.id, b.shareLooks === true]);
      if (!r.length) fail(409, 'incomplete');
      const ps = await q(`select completed_at,consent_at from participants where session_id=$1`, [p.session_id]);
      if (ps.length === 2 && isOpen(ps[0], ps[1])) await q(`update sessions set revealed_at=coalesce(revealed_at,now()) where id=$1`, [p.session_id]);
      await touch(p, q);
    });
    return c.json({ ok: true });
  });
  me.delete('/consent', async (c) => { const p = c.get('p'); await db.q(`update participants set consent_at=null, share_looks=false where id=$1`, [p.id]); return c.json({ ok: true }); });

  me.post('/release', async (c) => {
    const p = c.get('p'); if (p.slot !== 'a' || !p.owner_first) fail(403, 'not-open'); await needOpen(p);
    await db.q(`update sessions set released_at=coalesce(released_at,now()) where id=$1`, [p.session_id]); return c.json({ ok: true });
  });

  // ——— النتائج: لا تُحسب ولا تُرسل إلا بموافقة الطرفين ———
  me.get('/results', async (c) => {
    const p = c.get('p'), o = await needOpen(p);
    const [mine, theirs] = await Promise.all([answersOf(p.id), answersOf(o.id)]);
    const results = computeResults({ role: p.role, answers: mine }, { role: o.role, answers: theirs });
    const both = p.share_looks && o.share_looks;
    const strip = (a) => Object.fromEntries(Object.entries(a).filter(([id]) => both || !OPTIONAL.has(id)));
    const topics = (await db.q(`select id,participant_id,payload from topics where session_id=$1 order by created_at`, [p.session_id])).map((t) => ({ id: t.id, mine: t.participant_id === p.id, text: cx.dec(t.payload, `topic:${t.id}`) }));
    const marks = (await db.q(`select item from marks where session_id=$1`, [p.session_id])).map((m) => m.item);
    return c.json({ role: p.role, results, mine: strip(mine), theirs: strip(theirs), looks: both, shareLooks: p.share_looks, topics, marks });
  });
  me.post('/topics', async (c) => {
    const p = c.get('p'); await needOpen(p);
    const text = String((await body(c)).text || '').trim().slice(0, 240);
    if (!text) fail(400, 'empty');
    const [{ n }] = await db.q(`select count(*)::int n from topics where session_id=$1`, [p.session_id]); if (n >= 60) fail(409, 'full');
    const id = cx.uuid();
    await db.q(`insert into topics(id,session_id,participant_id,payload) values($1,$2,$3,$4)`, [id, p.session_id, p.id, cx.enc(text, `topic:${id}`)]);
    return c.json({ id, mine: true, text }, 201);
  });
  me.delete('/topics/:id', async (c) => {
    const p = c.get('p'), id = c.req.param('id');
    if (!/^[0-9a-f-]{36}$/.test(id)) fail(404, 'not-found');
    await db.q(`delete from topics where id=$1 and participant_id=$2`, [id, p.id]); return c.json({ ok: true });
  });
  me.put('/marks/:item', async (c) => {
    const p = c.get('p'); await needOpen(p);
    const item = c.req.param('item'), [k, sec, n] = item.split('.');
    if (!(Object.hasOwn(BY_ID, item) || (k === 'card' && Object.hasOwn(SECTION_BY_ID, sec) && /^\d$/.test(n)))) fail(404, 'not-found');
    if ((await body(c)).on) await db.q(`insert into marks(session_id,item) values($1,$2) on conflict do nothing`, [p.session_id, item]);
    else await db.q(`delete from marks where session_id=$1 and item=$2`, [p.session_id, item]);
    return c.json({ ok: true });
  });
  me.post('/logout', async (c) => { await db.q(`delete from tokens where hash=$1`, [c.get('tokenHash')]); return c.json({ ok: true }); });
  me.delete('/', async (c) => {
    if ((await body(c)).confirm !== true) fail(400, 'confirm');
    await db.q(`delete from sessions where id=$1`, [c.get('p').session_id]); // حذف نهائي متسلسل لكل الجداول
    return c.json({ ok: true });
  });
  api.route('/me', me);
  api.notFound((c) => c.json({ error: 'not-found' }, 404));
  app.route('/api', api);
  return app;
}

export const purge = (db) => Promise.all([
  db.q(`delete from sessions where last_active < now()-interval '${SESSION_DAYS} days'`),
  db.q(`delete from tokens where expires_at < now()`),
]);
