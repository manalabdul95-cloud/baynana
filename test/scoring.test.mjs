import test from 'node:test'; import assert from 'node:assert/strict';
import { SECTIONS, QUESTIONS, asksImportance } from '../shared/bank.js';
import { computeResults } from '../shared/scoring.js';
export function fill(role, pick = () => 0, imp = 'imp') {
  const answers = {};
  for (const q of QUESTIONS) { if (q.unscored) continue;
    const a = { c: q.kind === 'multi' ? [0, 1, 2] : pick(q) };
    if (q.kind === 'dual') a.self = 0; if (asksImportance(q)) a.imp = imp; answers[q.id] = a; }
  return { role, answers };
}
const item = (r, id) => r.items.find((i) => i.id === id);
test('إجابات متطابقة = توافق مرتفع دون تعارض', () => {
  const r = computeResults(fill('m'), fill('f')); assert.ok(r.overall >= 95, String(r.overall)); assert.equal(r.counts.conflict, 0); assert.equal(r.sections.length, 13);
  assert.equal(r.common.length, 5);
});
test('تعارض جوهري واحد يخفض السقف ويظهر رغم النسبة العالية', () => {
  const A = fill('m'), B = fill('f'); A.answers.atf1 = { c: 0, imp: 'must' }; B.answers.atf1 = { c: 3, imp: 'imp' };
  const r = computeResults(A, B); assert.deepEqual(r.conflicts, ['atf1']); assert.ok(r.rawOverall > 90); assert.equal(r.overall, 70); assert.ok(r.capped);
  assert.ok(r.sections.find((s) => s.id === 'atfal').pct <= 60);
});
test('الاختلاف نفسه عند طرفين مرنين ليس مشكلة', () => {
  const A = fill('m'), B = fill('f'); A.answers.byt6 = { c: 0, imp: 'flex' }; B.answers.byt6 = { c: 1, imp: 'flex' };
  assert.equal(item(computeResults(A, B), 'byt6').cls, 'mild');
  A.answers.byt6.imp = B.answers.byt6.imp = 'very'; assert.ok(['workable', 'discuss'].includes(item(computeResults(A, B), 'byt6').cls));
});
test('الخيارات المقبولة تلغي التعارض', () => {
  const A = fill('m'), B = fill('f'); A.answers.ahl3 = { c: 0, imp: 'must' }; B.answers.ahl3 = { c: 2, imp: 'imp' };
  assert.equal(item(computeResults(A, B), 'ahl3').cls, 'conflict'); A.answers.ahl3.acc = [2];
  B.answers.ahl3.acc = [0]; assert.equal(item(computeResults(A, B), 'ahl3').cls, 'strong');
});
test('التوقع يقارن بما يصف الآخر به نفسه', () => {
  const A = fill('m'), B = fill('f'); A.answers.din2 = { c: 0, imp: 'must' }; A.answers.din1 = { c: 0 }; B.answers.din1 = { c: 3 }; B.answers.din2 = { c: 4, imp: 'flex' };
  assert.equal(item(computeResults(A, B), 'din2').cls, 'conflict');
  B.answers.byt11 = { c: 3, self: 4, imp: 'flex' }; A.answers.byt11 = { c: 0, self: 0, imp: 'must' }; assert.equal(item(computeResults(A, B), 'byt11').cls, 'conflict');
});
test('شرط التوقيت الأساسي يرفع أهمية سؤال التوقيت', () => {
  const A = fill('m'), B = fill('f'); A.answers.atf2 = { c: 0, imp: 'flex' }; A.answers.atf3 = { c: 2 }; B.answers.atf2 = { c: 3, imp: 'imp' };
  assert.equal(item(computeResults(A, B), 'atf2').cls, 'conflict');
});
test('غير المحدد لا يدخل في النسبة ويظهر للنقاش', () => {
  const A = fill('m'), B = fill('f'); A.answers.mal5 = { special: 'inperson' }; const r = computeResults(A, B);
  assert.equal(item(r, 'mal5').score, null); assert.equal(item(r, 'mal5').cls, 'discuss'); assert.equal(r.evaluated, r.total - 1); assert.ok(r.discuss.includes('mal5'));
});
test('النتيجة متماثلة مهما كان ترتيب الطرفين، وضمن المدى', () => {
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647; const imps = ['flex', 'imp', 'very', 'must'];
  for (let n = 0; n < 200; n++) {
    const mk = (role) => { const P = fill(role, (q) => Math.floor(rnd() * q.opts.length)); for (const id in P.answers) if (P.answers[id].imp) P.answers[id].imp = imps[Math.floor(rnd() * 4)]; return P; };
    const A = mk('m'), B = mk('f'), x = computeResults(A, B), y = computeResults(B, A);
    assert.equal(x.overall, y.overall); assert.deepEqual(x.conflicts.slice().sort(), y.conflicts.slice().sort()); assert.ok(x.overall >= 0 && x.overall <= 100);
  }
});
test('محور المظهر لا يدخل في التقييم', () => {
  const A = fill('m'), B = fill('f'); A.answers.mzh2 = { c: 0, imp: 'must' }; B.answers.mzh2 = { c: 2 };
  const r = computeResults(A, B); assert.ok(!r.items.some((i) => i.section === 'mazhar')); assert.ok(!r.sections.some((s) => s.id === 'mazhar'));
});
