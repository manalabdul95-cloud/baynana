import test from 'node:test'; import assert from 'node:assert/strict';
import { openDb } from '../server/db.js'; import { makeCrypto } from '../server/crypto.js'; import { createApp, purge } from '../server/app.js';
import { QUESTIONS, REQUIRED_IDS, asksImportance } from '../shared/bank.js';
const db = await openDb({ dir: 'memory' }), cx = makeCrypto('test-key-test-key-test-key-test-key');
const app = createApp({ db, cx, limits: { all: 1e6, create: 1e4, invite: 1e4, resume: 1e4 } });
const call = async (method, path, token, body) => { const r = await app.request('/api' + path, { method, headers: { ...(token && { Authorization: `Bearer ${token}` }), 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) }); return { s: r.status, b: await r.json() }; };
const ans = (q, c = 0) => ({ c: q.kind === 'multi' ? [0, 1] : c, ...(q.kind === 'dual' && { self: 0 }), ...(asksImportance(q) && { imp: 'imp' }) });
const fillAll = async (t) => { for (const q of QUESTIONS) if (!q.unscored) assert.equal((await call('PUT', `/me/answers/${q.id}`, t, { answer: ans(q) })).s, 200); };
async function pair() {
  const a = (await call('POST', '/sessions', null, { role: 'f', pin: '402817', adult: true })).b;
  const inv = (await call('GET', '/me', a.token)).b.invite;
  const b = (await call('POST', '/join', null, { invite: inv, pin: '918273', adult: true })).b;
  return { a, b, inv };
}
test('المسار الكامل والصلاحيات', async () => {
  const { a, b, inv } = await pair();
  assert.equal((await call('POST', '/join', null, { invite: inv, pin: '918273', adult: true })).s, 404, 'الرابط لمرة واحدة');
  assert.equal((await call('GET', '/me', b.token)).b.role, 'm'); assert.equal((await call('GET', '/me', a.token)).b.invite, null);
  await fillAll(a.token);
  const looks = { answer: { c: 1, self: 0, note: 'سر المظهر' } };
  assert.equal((await call('PUT', '/me/answers/mzh2', a.token, looks)).s, 200);
  // ب لا يرى أي شيء من إجابات أ
  const seen = (await call('GET', '/me', b.token)).b; assert.deepEqual(seen.answers, {}); assert.deepEqual(Object.keys(seen.partner).sort(), ['completed', 'consented', 'joined']);
  for (const t of [a.token, b.token]) { assert.equal((await call('GET', '/me/results', t)).s, 403); assert.equal((await call('POST', '/me/topics', t, { text: 'x' })).s, 403); }
  assert.equal((await call('POST', '/me/complete', b.token)).b.missing.length, REQUIRED_IDS.length);
  assert.equal((await call('POST', '/me/consent', b.token, { share: true })).s, 409, 'لا موافقة قبل الاكتمال');
  await call('POST', '/me/complete', a.token); await call('POST', '/me/consent', a.token, { share: true, shareLooks: true });
  assert.equal((await call('PUT', '/me/answers/din1', a.token, { answer: { c: 2 } })).s, 409, 'مقفلة بعد الإنهاء');
  await fillAll(b.token); await call('POST', '/me/complete', b.token);
  assert.equal((await call('GET', '/me/results', b.token)).s, 403, 'موافقة طرف واحد لا تكفي');
  assert.equal((await call('GET', '/me/results', a.token)).s, 403);
  await call('POST', '/me/consent', b.token, { share: true, shareLooks: false });
  const r = await call('GET', '/me/results', b.token); assert.equal(r.s, 200); assert.ok(r.b.results.overall > 90);
  assert.equal(r.b.looks, false); assert.ok(!JSON.stringify(r.b).includes('سر المظهر')); assert.equal(r.b.theirs.mzh2, undefined);
  await call('POST', '/me/consent', b.token, { share: true, shareLooks: true });
  assert.ok((await call('GET', '/me/results', b.token)).b.theirs.mzh2);
  assert.equal((await call('POST', '/me/reopen', a.token)).s, 409, 'لا تعديل بعد كشف النتائج');
  // مواضيع وعلامات
  const t = (await call('POST', '/me/topics', a.token, { text: 'موعد الملكة' })).b;
  await call('DELETE', `/me/topics/${t.id}`, b.token); assert.equal((await call('GET', '/me/results', b.token)).b.topics.length, 1, 'لا يحذف موضوع غيره');
  assert.equal((await call('PUT', '/me/marks/card.din.0', a.token, { on: true })).s, 200); assert.equal((await call('PUT', '/me/marks/__proto__', a.token, { on: true })).s, 404);
  // سحب الموافقة
  await call('DELETE', '/me/consent', a.token); assert.equal((await call('GET', '/me/results', b.token)).s, 403); assert.equal((await call('GET', '/me/results', a.token)).s, 403);
  assert.equal((await call('POST', '/me/reopen', b.token)).s, 409, 'سحب الموافقة لا يفتح التعديل');
  // الإجابات مشفرة في القاعدة
  const raw = await db.q('select payload from answers'); assert.ok(!raw.some((x) => Buffer.from(x.payload).toString('utf8').includes('imp')));
  // الحذف النهائي
  assert.equal((await call('DELETE', '/me', b.token, {})).s, 400); assert.equal((await call('DELETE', '/me', b.token, { confirm: true })).s, 200);
  for (const tb of ['sessions', 'participants', 'tokens', 'answers', 'topics', 'marks']) assert.equal((await db.q(`select count(*)::int n from ${tb}`))[0].n, 0, tb);
  assert.equal((await call('GET', '/me', a.token)).s, 401);
});
test('العودة بالرمز، والقفل بعد المحاولات الخاطئة', async () => {
  const { a } = await pair();
  assert.equal((await call('POST', '/resume', null, { code: a.code.toLowerCase(), pin: '402817' })).s, 200);
  const many = await Promise.all(Array.from({ length: 9 }, () => call('POST', '/resume', null, { code: a.code, pin: '111222' })));
  assert.equal(many.filter((x) => x.s === 401).length, 5); assert.equal(many.filter((x) => x.s === 429).length, 4);
  assert.equal((await call('POST', '/resume', null, { code: a.code, pin: '402817' })).s, 429);
  await db.q(`update participants set locked_until=now()-interval '1 second' where locked_until is not null`);
  assert.equal((await call('POST', '/resume', null, { code: a.code, pin: '402817' })).s, 200);
});
test('النتائج لمنشئ الجلسة أولًا بعلم الطرف الآخر', async () => {
  const a = (await call('POST', '/sessions', null, { role: 'f', pin: '402817', adult: true, ownerFirst: true })).b, inv = (await call('GET', '/me', a.token)).b.invite;
  assert.equal((await call('POST', '/invite/check', null, { invite: inv })).b.ownerFirst, true);
  assert.equal((await call('POST', '/join', null, { invite: inv, pin: '918273', adult: true })).b.error, 'agree-first');
  const b = (await call('POST', '/join', null, { invite: inv, pin: '918273', adult: true, agreeFirst: true })); assert.equal(b.s, 201, 'الرابط بقي صالحًا');
  const t = b.b.token; for (const x of [a.token, t]) { await fillAll(x); await call('POST', '/me/complete', x); }
  await call('POST', '/me/consent', a.token, { share: true }); assert.equal((await call('GET', '/me/results', a.token)).s, 403, 'لا شيء قبل موافقته');
  await call('POST', '/me/consent', t, { share: true });
  assert.equal((await call('GET', '/me/results', a.token)).s, 200); assert.equal((await call('GET', '/me/results', t)).s, 403);
  assert.equal((await call('GET', '/me', t)).b.held, true); assert.equal((await call('POST', '/me/release', t)).s, 403);
  assert.equal((await call('POST', '/me/release', a.token)).s, 200); assert.equal((await call('GET', '/me/results', t)).s, 200);
});
test('مدخلات غير صالحة', async () => {
  const { a } = await pair();
  for (const [q, x] of [['din3', { c: 99, imp: 'imp' }], ['din3', { c: 0 }], ['din7', { c: [0, 1, 2, 3, 4] }], ['din3', { special: 'zzz' }], ['byt11', { c: 0, imp: 'imp' }], ['din3', null]]) assert.equal((await call('PUT', `/me/answers/${q}`, a.token, { answer: x })).s, 400);
  assert.equal((await call('PUT', '/me/answers/constructor', a.token, { answer: {} })).s, 404);
  assert.equal((await call('POST', '/sessions', null, { role: 'f', pin: '123456', adult: true })).b.error, 'weak-pin'); assert.equal((await call('POST', '/sessions', null, { role: 'f', pin: '402817' })).b.error, 'adult');
  assert.equal((await call('GET', '/me', 'bogus')).s, 401);
});
test('التنظيف التلقائي', async () => { await db.q(`update sessions set last_active=now()-interval '181 days'`); await purge(db); assert.equal((await db.q('select count(*)::int n from sessions'))[0].n, 0); });
