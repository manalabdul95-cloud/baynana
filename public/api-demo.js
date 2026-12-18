// نسخة التجربة: الطرفان على جهاز واحد، دون خادم. تستخدم بنك الأسئلة والخوارزمية نفسيهما.
import { QUESTIONS, REQUIRED_IDS, OPTIONAL_IDS, BY_ID, asksImportance, cleanAnswer } from './shared/bank.js';
import { computeResults } from './shared/scoring.js';
const KEY = 'baynana.demo';
let db = null;
try { db = JSON.parse(localStorage.getItem(KEY)); } catch {}
const keep = () => { try { db ? localStorage.setItem(KEY, JSON.stringify(db)) : localStorage.removeItem(KEY); } catch {} };
const fail = (code) => { throw Object.assign(new Error(code), { code }); };
const fresh = (role) => ({ role, answers: {}, completed: false, consented: false, shareLooks: false });
const mine = () => db.p[db.at], theirs = () => db.p[1 - db.at];
const held = () => db.ownerFirst && db.at === 1 && !db.released;
const open = () => !!(mine() && theirs() && mine().completed && theirs().completed && mine().consented && theirs().consented);
export const session = { get has() { return !!db?.in; }, set(t) { if (db) { db.in = !!t; keep(); } } };
function randomAnswers() {
  const me = mine(), o = theirs()?.answers || {}, R = (n) => Math.floor(Math.random() * n);
  for (const q of QUESTIONS) {
    if (me.answers[q.id] || (q.unscored && R(5) === 0)) continue;
    const near = Math.random() < 0.6 ? o[q.id] : null;
    let a = R(18) === 0 ? { special: R(2) ? 'undecided' : 'inperson' } : { c: q.kind === 'multi' ? (near?.c || [R(2), 2 + R(2), 4 + R(2)].filter((x) => x < q.opts.length)) : near?.c ?? Math.min(q.opts.length - 1, R(3)) };
    if (!a.special) { if (q.self && (!q.selfRole || q.selfRole === me.role)) a.self = q.id === 'byt11' ? R(2) : R(q.self.length); if (asksImportance(q)) a.imp = ['flex', 'flex', 'imp', 'imp', 'imp', 'very', 'very', 'must'][R(8)]; }
    me.answers[q.id] = cleanAnswer(q.id, a, me.role);
  }
}
export const caps = { print: false, demo: {
  fill() { if (!mine().completed && !db.locked) randomAnswers(); keep(); },
  swap() { if (!theirs()) db.p[1] = fresh(db.p[0].role === 'm' ? 'f' : 'm'); db.at = 1 - db.at; keep(); },
} };
const out = (x) => JSON.parse(JSON.stringify(x));
export async function api(method, path, body = {}) {
  const k = `${method} ${path}`;
  const badPin = () => { if (!/^\d{6}$/.test(body.pin)) fail('bad-pin'); };
  if (k === 'POST /sessions') { badPin(); db = { in: true, at: 0, ownerFirst: !!body.ownerFirst, released: false, locked: false, topics: [], marks: [], n: 0, pin: null, p: [fresh(body.role)] }; keep(); return { token: 'demo', code: 'DEMO7-K4PXQ' }; }
  if (k === 'POST /resume') { if (!db) fail('bad-login'); db.in = true; keep(); return { token: 'demo' }; }
  if (!db?.in) fail('signed-out');
  const me = mine(), [, , part, id] = path.split('/');
  if (k === 'GET /me') { const o = theirs(); return out({ ...me, locked: db.locked, invite: o ? null : 'demo', partner: { joined: !!o, completed: !!o?.completed, consented: !!o?.consented }, open: open() && !held(), ownerFirst: !!db.ownerFirst, owner: db.at === 0, released: !!db.released, held: open() && held() }); }
  if (method === 'PUT' && part === 'answers') { if (me.completed || db.locked) fail('locked-answers'); if (!BY_ID[id]) fail('server'); me.answers[id] = cleanAnswer(id, body.answer, me.role); keep(); return { answer: out(me.answers[id]) }; }
  if (k === 'POST /me/complete') { if (REQUIRED_IDS.some((x) => !me.answers[x])) fail('incomplete'); me.completed = true; keep(); return {}; }
  if (k === 'POST /me/reopen') { if (db.locked) fail('locked-answers'); Object.assign(me, { completed: false, consented: false, shareLooks: false }); keep(); return {}; }
  if (k === 'POST /me/consent') { if (!me.completed) fail('incomplete'); me.consented = true; me.shareLooks = !!body.shareLooks; if (open()) db.locked = true; keep(); return {}; }
  if (k === 'DELETE /me/consent') { me.consented = false; me.shareLooks = false; keep(); return {}; }
  if (k === 'POST /me/logout') { db.in = false; keep(); return {}; }
  if (k === 'DELETE /me') { db = null; keep(); return {}; }
  if (!open() || held()) fail('not-open');
  if (k === 'POST /me/release') { if (db.at !== 0) fail('not-open'); db.released = true; keep(); return {}; }
  if (k === 'GET /me/results') {
    const o = theirs(), looks = me.shareLooks && o.shareLooks, strip = (a) => Object.fromEntries(Object.entries(a).filter(([q]) => looks || !OPTIONAL_IDS.includes(q)));
    return out({ role: me.role, results: computeResults(me, o), mine: strip(me.answers), theirs: strip(o.answers), looks, shareLooks: me.shareLooks, topics: db.topics.map((x) => ({ id: x.id, text: x.text, mine: x.by === db.at })), marks: db.marks });
  }
  if (k === 'POST /me/topics') { const x = { id: `t${++db.n}`, text: body.text.slice(0, 240), by: db.at }; db.topics.push(x); keep(); return { id: x.id, text: x.text, mine: true }; }
  if (part === 'topics') { db.topics = db.topics.filter((x) => !(x.id === id && x.by === db.at)); keep(); return {}; }
  if (part === 'marks') { db.marks = db.marks.filter((x) => x !== id); if (body.on) db.marks.push(id); keep(); return {}; }
  fail('server');
}
