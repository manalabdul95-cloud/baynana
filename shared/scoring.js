// خوارزمية التوافق الاسترشادية لـ«بيننا»
//
// 1) لكل سؤال نحسب «ملاءمتين» لا واحدة: كم يلائم ما يقدّمه ب توقعاتِ أ، والعكس.
// 2) المرونة والخيارات الأخرى المقبولة ترفع الملاءمة؛ الأهمية ترفع وزن السؤال وشدة الاختلاف.
// 3) الشرط غير القابل للتنازل يُفحص منفصلًا، وأي تعارض فيه يخفض سقف النسبة ويظهر قبلها.
// 4) «لم أحدد» و«أناقشه شخصيًا» لا تدخل في النسبة، وتظهر ضمن ما يحتاج نقاشًا.
import { SECTIONS, BY_ID } from './bank.js';

export const CLASSES = {
  strong:   { key: 'strong',   label: 'توافق قوي' },
  mild:     { key: 'mild',     label: 'اختلاف بسيط' },
  workable: { key: 'workable', label: 'اختلاف قابل للتفاهم' },
  discuss:  { key: 'discuss',  label: 'موضوع يحتاج إلى نقاش' },
  conflict: { key: 'conflict', label: 'تعارض في شرط جوهري' },
};
const WEIGHT = { flex: 1, imp: 2, very: 3, must: 4 };
const SEVERITY = { flex: 0.5, imp: 0.8, very: 1.1, must: 1.3 };
const ACCEPTED = 0.85;
const cover = (mine, theirs) => mine.filter((x) => theirs.includes(x)).length / mine.length;

/** ملاءمة إجابة الطرف الآخر (o) لتوقعات صاحب الإجابة (m) — من 0 إلى 1 */
function fit(q, m, o, mRole, oAll) {
  let f;
  switch (q.cmp) {
    case 'cross': {
      const self = oAll[q.from];
      if (!self || self.special) return null;
      const want = q.opts[m.c], have = BY_ID[q.from].opts[self.c];
      if (want.flex) return 1;
      f = have.flex ? ACCEPTED : want.v >= have.v ? 1 : 1 - (have.v - want.v); // التزام أعلى من المتوقع لا يُعد نقصًا
      if (!have.flex && want.v > have.v) f = 1 - (want.v - have.v) * 0.5;      // لكن الفارق الكبير يبقى اختلافًا
      break;
    }
    case 'scale': case 'nom': {
      const x = q.opts[m.c], y = q.opts[o.c];
      if (m.c === o.c) f = 1;
      else if (x.flex || y.flex) f = ACCEPTED;
      else if (q.cmp === 'scale') f = 1 - Math.abs(x.v - y.v);
      else f = q.near?.[`${Math.min(m.c, o.c)}-${Math.max(m.c, o.c)}`] ?? q.diff ?? 0.4;
      break;
    }
    case 'give': f = q.opts[o.c].v; break;
    case 'dual': {
      const want = q.opts[m.c].v, have = q.self[o.self].v;
      const gap = q.mode === 'max' ? have - want : want - have;
      f = gap <= 0 ? 1 : 1 - gap;
      break;
    }
    case 'share': f = 0.4 + 0.6 * cover(m.c, o.c); break;
    case 'offer': f = 0.3 + 0.7 * cover(m.c, o.c); break;
    default: return null;
  }
  if (q.soft) f = 1 - (1 - f) * q.soft;
  if (m.acc?.includes(o.c)) f = Math.max(f, ACCEPTED);
  return Math.max(0, Math.min(1, f));
}

const canConflict = (q, role) => !(q.nc || q.cmp === 'share' || (q.cmp === 'offer' && role === q.provider));

function classify(q, sides) {
  const conflictSides = sides.filter((s) => s.imp === 'must' && s.fit <= 0.5 && canConflict(q, s.role)).map((s) => s.key);
  const severity = Math.max(...sides.map((s) => (1 - s.fit) * SEVERITY[s.imp]));
  if (conflictSides.length) return { cls: 'conflict', severity: 2 + severity, by: conflictSides };
  const low = Math.min(...sides.map((s) => s.fit));
  if (low >= 0.85) return { cls: 'strong', severity };
  if (sides.some((s) => s.imp === 'must' && s.fit < 0.85)) return { cls: severity <= 0.35 ? 'workable' : 'discuss', severity };
  return { cls: severity <= 0.28 ? 'mild' : severity <= 0.56 ? 'workable' : 'discuss', severity };
}

/**
 * @param A,B  { role:'m'|'f', answers:{[qid]:answer} }
 * @returns نتيجة متماثلة بمفتاحي a و b
 */
export function computeResults(A, B) {
  const items = [], talk = [];
  const imps = (P) => {
    // سؤال «مرن أم شرط أساسي» يرفع أهمية السؤال المرتبط به
    const r = {};
    for (const s of SECTIONS) for (const q of s.qs) if (q.cmp === 'meta') { const x = P.answers[q.id]; if (x && !x.special && x.c === q.mustAt) r[q.target] = 'must'; }
    return r;
  };
  const upA = imps(A), upB = imps(B);
  for (const s of SECTIONS) {
    if (s.unscored) continue;
    for (const q of s.qs) {
      const a = A.answers[q.id], b = B.answers[q.id];
      if (!a || !b) continue;
      if (q.cmp === 'talk') { talk.push({ id: q.id, section: s.id }); continue; }
      if (q.cmp === 'meta' || q.cmp === 'self') continue;
      const base = { id: q.id, section: s.id, w: q.w || 1 };
      const fa = a.special || b.special ? null : fit(q, a, b, A.role, B.answers);
      const fb = a.special || b.special ? null : fit(q, b, a, B.role, A.answers);
      const ia = upA[q.id] || a.imp || 'imp', ib = upB[q.id] || b.imp || 'imp';
      if (fa === null || fb === null) {
        const known = [a, b].filter((x) => !x.special).map((x) => WEIGHT[x.imp] || 2);
        items.push({ ...base, cls: 'discuss', open: true, score: null, severity: 0.3 + 0.07 * Math.max(0, ...known) });
        continue;
      }
      const c = classify(q, [{ key: 'a', fit: fa, imp: ia, role: A.role }, { key: 'b', fit: fb, imp: ib, role: B.role }]);
      const eased = (f, i) => (i === 'flex' ? f + (1 - f) * 0.35 : f);
      const wa = WEIGHT[ia], wb = WEIGHT[ib];
      const score = (wa * eased(fa, ia) + wb * eased(fb, ib)) / (wa + wb);
      items.push({ ...base, ...c, score, fitA: fa, fitB: fb, impA: ia, impB: ib, weight: base.w * (wa + wb) / 2 });
    }
  }

  const sections = SECTIONS.filter((s) => !s.unscored).map((s) => {
    const all = items.filter((i) => i.section === s.id), ev = all.filter((i) => i.score !== null);
    const W = ev.reduce((t, i) => t + i.weight, 0);
    const raw = W ? (100 * ev.reduce((t, i) => t + i.weight * i.score, 0)) / W : null;
    const conflicts = all.filter((i) => i.cls === 'conflict').length;
    return { id: s.id, raw: raw === null ? null : Math.round(raw), pct: raw === null ? null : Math.round(conflicts ? Math.min(raw, 60) : raw), conflicts, evaluated: ev.length, total: all.length };
  });
  const withPct = sections.filter((s) => s.raw !== null);
  const rawOverall = withPct.length ? withPct.reduce((t, s) => t + s.raw, 0) / withPct.length : null;
  const conflicts = items.filter((i) => i.cls === 'conflict').sort((x, y) => y.severity * y.w - x.severity * x.w);
  const cap = conflicts.length ? Math.max(40, 70 - 5 * (conflicts.length - 1)) : 100;
  const evaluated = items.filter((i) => i.score !== null).length;

  const pick = (list, n) => { // تنويع: سؤالان كحد أعلى من كل محور
    const per = {}, out = [];
    for (const i of list) { if ((per[i.section] = (per[i.section] || 0) + 1) <= 2) out.push(i); if (out.length === n) break; }
    return out.map((i) => i.id);
  };
  const common = pick(items.filter((i) => i.cls === 'strong').sort((x, y) => y.weight * y.score - x.weight * x.score), 5);
  const todo = pick([...items.filter((i) => i.cls === 'discuss'), ...items.filter((i) => i.cls === 'workable')]
    .sort((x, y) => (y.cls === 'discuss') - (x.cls === 'discuss') || y.severity * (0.6 + 0.4 * y.w) - x.severity * (0.6 + 0.4 * x.w)), 5);
  const counts = Object.fromEntries(Object.keys(CLASSES).map((k) => [k, items.filter((i) => i.cls === k).length]));
  const rOverall = rawOverall === null ? null : Math.round(rawOverall);
  return {
    overall: rOverall === null ? null : Math.min(rOverall, cap), rawOverall: rOverall, capped: rOverall !== null && rOverall > cap,
    evaluated, total: items.length, open: items.filter((i) => i.open).length,
    sections, items, counts, common, discuss: todo, conflicts: conflicts.map((i) => i.id), talk: talk.map((t) => t.id),
  };
}
