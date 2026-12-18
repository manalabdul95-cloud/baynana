// يطابق نصوص الأسئلة حرفيًا مع وثيقة المتطلبات
import fs from 'node:fs';
import { SECTIONS, QUESTIONS } from '../shared/bank.js';
const doc = fs.readFileSync(process.argv[2], 'utf8');
const src = []; let on = false, skip = true;
for (const raw of doc.split('\n')) {
  const l = raw.replace(/^\s*\d+\t/, '').trim();
  if (l.startsWith('1. الدين')) on = true;
  if (l.startsWith('نظام تقييم')) on = false;
  if (on && l.startsWith('* ')) src.push(l.slice(2).trim());
}
let bad = 0;
src.forEach((s, i) => { const q = QUESTIONS[i]; if (!q || !(s === q.q || s.startsWith(q.q))) { bad++; console.log('✗', i, s, '≠', q?.q); } });
console.log({ source: src.length, bank: QUESTIONS.length, mismatches: bad, ids: new Set(QUESTIONS.map(q=>q.id)).size, per: SECTIONS.map(s=>s.qs.length).join() });
process.exit(bad || src.length !== QUESTIONS.length ? 1 : 0);
