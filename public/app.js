import { SECTIONS, QUESTIONS, BY_ID, SECTION_BY_ID, REQUIRED_IDS, OPTIONAL_IDS, IMPORTANCE, SPECIAL, asksImportance, asksAccept } from './shared/bank.js';
import { CLASSES } from './shared/scoring.js';
import { api, session, caps } from './api.js';
import { facade } from './facade.js';

const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const app = $('#app');
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ar = (s) => String(s).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[d]);
const t = (s) => ar(esc(s));
const latin = (s) => s.replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[۰-۹]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d));
let me = null, inviteToken = null, current = null, poll = null;
const g = (m, f) => (me?.role === 'f' ? f : m);

const ERR = {
  offline: 'تعذّر الاتصال. تأكد من الإنترنت ثم أعد المحاولة.', server: 'حصل خطأ في الخادم. أعد المحاولة بعد قليل.',
  'bad-login': 'رمز الجلسة أو الرقم السري غير صحيح.', locked: 'أُوقفت المحاولات ١٥ دقيقة بسبب تكرار الرقم السري الخاطئ.', 'too-many': 'محاولات كثيرة. انتظر قليلًا ثم أعد المحاولة.',
  'bad-pin': 'الرقم السري ستة أرقام.', 'weak-pin': 'هذا الرقم سهل التخمين. اختر رقمًا غير متسلسل أو مكرر.', 'invite-gone': 'رابط الدعوة استُخدم من قبل أو حُذفت جلسته. اطلب رابطًا جديدًا.',
  'locked-answers': 'الإجابات مقفلة الآن ولا يمكن تعديلها.', 'not-open': 'النتائج غير متاحة حاليًا لأن أحد الطرفين لم يوافق على مشاركتها.', 'agree-first': 'وافق على طريقة عرض النتائج قبل المتابعة.', adult: 'أكّد أن عمرك ١٨ سنة أو أكثر.',
};
let toastT;
const toast = (m) => { const e = $('#toast'); e.textContent = m; e.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => e.classList.remove('on'), 3200); };
const oops = (e) => {
  if (e.code === 'signed-out') { session.set(null); me = null; home(); toast('انتهى الدخول أو حُذفت الجلسة.'); return; }
  if (!e.code) console.error(e);
  toast(ERR[e.code] || ERR.server);
};
const run = (fn) => async (ev) => { ev?.preventDefault?.(); const b = ev?.submitter || ev?.currentTarget; if (b?.disabled) return; if (b?.tagName === 'BUTTON') b.disabled = true; try { await fn(ev); } catch (e) { oops(e); } finally { if (b?.tagName === 'BUTTON') b.disabled = false; } };
const on = (sel, fn, ev = 'click') => $$(sel).forEach((e) => e.addEventListener(ev, run(fn)));

function demoBar() {
  if (!caps.demo) return '';
  return `<div class="demo noprint"><div><span>نسخة تجربة تعمل على جهازك فقط.${me ? ` تتصفح الآن بصفة ${me.role === 'f' ? 'المرأة' : 'الرجل'}.` : ''}</span>${me ? `${me.completed ? '' : '<button data-demo="fill">تعبئة إجابات عشوائية</button>'}${me.partner.joined || me.invite ? '<button data-demo="swap">التبديل للطرف الآخر</button>' : ''}` : ''}</div></div>`;
}
function show(html, name) {
  clearInterval(poll); const changed = current !== name; current = name;
  app.innerHTML = demoBar() + html;
  if (changed || name === 'q') { window.scrollTo(0, 0); app.focus({ preventScroll: true }); }
  on('[data-demo]', async (e) => { await caps.demo[e.currentTarget.dataset.demo](); await load(); hub(); });
}
const load = async () => (me = await api('GET', '/me'));
const copy = async (text, msg) => { try { await navigator.clipboard.writeText(text); toast(msg); } catch { toast('حدّد النص وانسخه يدويًا.'); } };
function ask({ title, body, yes, danger }) {
  const d = $('#dlg');
  d.innerHTML = `<form method="dialog" class="stack"><h2>${title}</h2><p>${body}</p><div class="row"><button class="btn ${danger ? 'danger' : ''}" value="yes">${yes}</button><button class="btn alt" value="no" autofocus>إلغاء</button></div></form>`;
  d.returnValue = 'no'; d.showModal();
  return new Promise((r) => d.addEventListener('close', () => r(d.returnValue === 'yes'), { once: true }));
}

// ——— الصفحة الأولى ———
function home() {
  show(`<header class="hero"><div class="in"><h1>بيننا</h1><p>أسئلة هادئة لشخصين يفكران بالزواج. لكل طرف بابه، ولا يُفتح البابان إلا بموافقتكما.</p></div>${facade()}</header>
  <div class="wrap stack">
    ${session.has ? `<button class="btn" id="cont">متابعة جلستي</button><button class="btn alt" id="new">بدء جلسة جديدة</button>` : `<button class="btn" id="new">بدء جلسة جديدة</button><button class="btn alt" id="res">لدي جلسة سابقة</button>`}
    ${session.has ? '<button class="lnk" id="res">الدخول إلى جلسة أخرى برمزها</button>' : ''}
    <h2 class="gap">كيف تسير الجلسة</h2>
    <ol class="steps" style="list-style:none;padding:0;margin-bottom:0">
      <li><b>تبدأ أنت وترسل الرابط</b><span class="mute">رابط دعوة يُستخدم مرة واحدة، للطرف الآخر فقط.</span></li>
      <li><b>كل طرف يجيب وحده</b><span class="mute">${ar(REQUIRED_IDS.length)} سؤالًا وموقفًا، وقسم اختياري. توقّف متى شئت وأكمل لاحقًا.</span></li>
      <li><b>توافقان على المشاركة</b><span class="mute">بعدها تظهر نقاط الاتفاق وما يحتاج حديثًا، مع بطاقات للنقاش.</span></li>
    </ol>
    <ul class="facts gap"><li>لا نطلب اسمًا أو رقم جوال أو صورة.</li><li>إجاباتك محفوظة بشكل مشفّر، ولا يراها الطرف الآخر قبل موافقتك.</li><li>يستطيع أي منكما حذف الجلسة كاملة في أي وقت، وتُحذف تلقائيًا بعد ١٨٠ يومًا دون استخدام.</li></ul>
    <p class="mute gap">النتائج للاسترشاد وفتح الحوار. لا تحكم على شخص ولا توصي بالزواج أو بتركه.</p>
  </div>`, 'home');
  on('#new', () => enter()); on('#res', () => resume()); on('#cont', async () => { await load(); hub(); });
}
const pinField = (label, hint) => `<label class="field"><span>${label}</span><input class="num" id="pin" type="password" inputmode="numeric" maxlength="6" autocomplete="off" required>${hint ? `<small class="mute">${hint}</small>` : ''}</label>`;
const adult = `<label class="chk"><input type="checkbox" id="adult"> عمري ١٨ سنة أو أكثر</label>`;

// ——— إنشاء جلسة أو الانضمام إليها ———
function enter(joinRole, first) {
  show(`<form class="wrap stack" id="f"><button type="button" class="lnk" id="back">رجوع</button>
    <h1>${joinRole ? 'وصلتك دعوة خاصة' : 'جلسة جديدة'}</h1>
    <p>${joinRole ? `شخص تعرفه دعاك لتجيبا معًا عن أسئلة قبل الزواج. ستجيب وحدك بصفتك <b>${joinRole === 'm' ? 'الرجل' : 'المرأة'}</b> في هذه الجلسة، ولن يرى إجاباتك إلا بعد موافقتك.` : 'اختر صفتك في الجلسة، لأن بعض الأسئلة تقارن ما يتوقعه طرف بما يقدّمه الآخر.'}</p>
    ${joinRole && session.has ? '<p class="facts">على هذا الجهاز جلسة مفتوحة. إن كنت أنت من أنشأ الدعوة فأرسل الرابط للطرف الآخر ولا تستخدمه هنا.</p>' : ''}
    ${joinRole ? '' : `<fieldset><legend class="part" style="margin-top:0">من أنت؟</legend><div class="two"><label class="opt"><input type="radio" name="role" value="m" required> رجل</label><label class="opt"><input type="radio" name="role" value="f"> امرأة</label></div></fieldset>`}
    ${joinRole ? (first ? `<section class="facts stack"><h2>من يرى النتائج أولًا؟</h2><p>اختار من دعاك أن تظهر له النتائج أولًا، ومعها إجاباتك وملاحظاتك. ستظهر لك بعد أن يشاركها معك.</p><p>لن يرى شيئًا قبل أن تنهي إجاباتك وتوافق على المشاركة، وتستطيع سحب موافقتك أو حذف الجلسة في أي وقت.</p><label class="chk"><input type="checkbox" id="first"> فهمت ذلك وأوافق عليه</label></section>` : '')
      : `<fieldset><legend class="part" style="margin-top:0">لمن تظهر النتائج أولًا؟</legend><div class="opts"><label class="opt"><input type="radio" name="first" value="" checked> للطرفين في الوقت نفسه</label><label class="opt"><input type="radio" name="first" value="1"> لي أولًا، ثم أشاركها متى أردت</label></div><p class="mute" style="margin-top:8px">في الخيار الثاني يُبلَّغ الطرف الآخر بذلك في الدعوة، ويوافق عليه قبل أن يبدأ.</p></fieldset>`}
    ${pinField('رقم سري من ستة أرقام', 'يحمي إجاباتك ويلزمك للدخول من جهاز آخر. لا يمكن استعادته إذا نُسي.')}
    ${adult}<p class="err" id="err" role="alert" hidden></p>
    <button class="btn">${joinRole ? 'قبول الدعوة' : 'إنشاء الجلسة'}</button></form>`, 'enter');
  on('#back', () => home());
  on('#f', async () => {
    const bad = (m) => { const e = $('#err'); e.textContent = m; e.hidden = false; };
    const role = joinRole || $('[name=role]:checked')?.value;
    if (!role) return bad('اختر صفتك في الجلسة.');
    if (!$('#adult').checked) return bad(ERR.adult);
    if ($('#first') && !$('#first').checked) return bad(ERR['agree-first']);
    try {
      const r = await api('POST', joinRole ? '/join' : '/sessions', { role, pin: latin($('#pin').value), adult: true, ...(joinRole ? { invite: inviteToken, agreeFirst: !!$('#first')?.checked } : { ownerFirst: $('[name=first]:checked')?.value === '1' }) });
      session.set(r.token); inviteToken = null; await load(); code(r.code);
    } catch (e) { bad(ERR[e.code] || ERR.server); }
  }, 'submit');
}
function code(c) {
  show(`<div class="wrap stack"><h1>${g('احفظ', 'احفظي')} رمز جلستك</h1><p>تحتاجه مع الرقم السري للدخول من جهاز آخر. يظهر هذه المرة فقط، وهو خاص بك وحدك.</p>
    <div class="codebox"><b>${esc(c)}</b><button class="lnk" id="cp">نسخ الرمز</button></div>
    <label class="chk"><input type="checkbox" id="ok"> حفظت الرمز في مكان آمن</label><button class="btn" id="go" disabled>متابعة</button></div>`, 'code');
  on('#cp', () => copy(c, 'نُسخ الرمز')); $('#ok').onchange = (e) => ($('#go').disabled = !e.target.checked); on('#go', () => hub());
}
function resume() {
  show(`<form class="wrap stack" id="f"><button type="button" class="lnk" id="back">رجوع</button><h1>الدخول إلى جلستي</h1>
    <label class="field"><span>رمز الجلسة</span><input class="num code" id="code" type="text" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="12" placeholder="XXXXX-XXXXX" required></label>
    ${pinField('الرقم السري')}<p class="err" id="err" role="alert" hidden></p><button class="btn">دخول</button></form>`, 'resume');
  on('#back', () => home());
  on('#f', async () => { try { const r = await api('POST', '/resume', { code: latin($('#code').value), pin: latin($('#pin').value) }); session.set(r.token); await load(); hub(); } catch (e) { const x = $('#err'); x.textContent = ERR[e.code] || ERR.server; x.hidden = false; } }, 'submit');
}

// ——— لوحة الجلسة ———
const answered = (ids) => ids.filter((id) => me.answers[id]).length;
const inviteUrl = () => `${location.origin}${location.pathname}#join=${me.invite}`;
const doorState = (p) => (p.consented ? 'open' : p.completed ? 'ajar' : 'closed');
const missing = () => REQUIRED_IDS.filter((id) => !me.answers[id]);
function hub() {
  const p = me.partner, n = answered(REQUIRED_IDS), left = REQUIRED_IDS.length - n, looksN = answered(OPTIONAL_IDS);
  const mineTxt = me.consented ? 'وافقت على المشاركة' : me.completed ? 'أنهيت إجاباتك' : n ? `أجبت عن ${ar(n)} من ${ar(REQUIRED_IDS.length)}` : 'لم تبدأ بعد';
  const she = me.role === 'm', theirTxt = !p.joined ? (she ? 'لم تنضم بعد' : 'لم ينضم بعد') : p.consented ? (she ? 'وافقت على المشاركة' : 'وافق على المشاركة') : p.completed ? (she ? 'أنهت إجاباتها' : 'أنهى إجاباته') : she ? 'ما زالت تجيب' : 'ما زال يجيب';
  const invite = me.invite ? `<section class="facts stack"><h2>دعوة الطرف الآخر</h2><p>${g('أرسل', 'أرسلي')} هذا الرابط ${g('لها', 'له')} مباشرة. يعمل مرة واحدة فقط.</p><div class="linkbox">${esc(caps.demo ? 'في نسخة التجربة لا يُرسل رابط. استخدم «التبديل للطرف الآخر» في الأعلى.' : inviteUrl())}</div>
    ${caps.demo ? '' : `<div class="row"><button class="btn" id="share">${navigator.share ? 'إرسال الرابط' : 'نسخ الرابط'}</button>${navigator.share ? '<button class="btn alt" id="cpl">نسخ</button>' : ''}</div>`}</section>` : '';
  let action = '';
  if (me.open) action = `<button class="btn" id="results">عرض النتائج</button>${me.ownerFirst && me.owner ? (me.released ? '<p class="mute">شاركت النتائج مع الطرف الآخر، ويراها الآن.</p>' : `<button class="btn alt" id="release">مشاركة النتائج مع الطرف الآخر</button><p class="mute">النتائج ظاهرة لك وحدك الآن، والطرف الآخر يعرف ذلك.</p>`) : ''}`;
  else if (me.held) action = `<p class="facts">النتائج ظاهرة لمن دعاك أولًا كما وافقت عند الانضمام. ستظهر لك بعد أن يشاركها معك.</p>`;
  else if (me.locked && !me.consented) action = `<p>سحبت موافقتك، فأُغلقت النتائج عن الطرفين.</p>${consentBox(looksN)}`;
  else if (me.consented) action = `<p class="facts">${p.joined ? 'بقي الطرف الآخر. ستفتح النتائج فور انتهائه وموافقته.' : 'بقي أن ينضم الطرف الآخر ويجيب.'}</p>`;
  else if (me.completed) action = consentBox(looksN);
  else if (!left) action = `<p>${g('أجبت', 'أجبتِ')} عن كل الأسئلة الأساسية. ${g('راجع', 'راجعي')} ما تريد، ثم ${g('أنهِ', 'أنهي')} إجاباتك.</p><button class="btn" id="finish">إنهاء الإجابات</button>`;
  else action = `<button class="btn" id="go">${n ? 'متابعة الإجابة' : 'بدء الإجابة'}</button>`;
  const editable = !me.completed && !me.locked;
  show(`<header class="hero sm"><div class="in"></div>${facade(doorState(me), doorState(p), `بابك: ${mineTxt}. باب الطرف الآخر: ${theirTxt}`)}</header>
  <div class="doors"><div><b>بابك</b><span>${mineTxt}</span></div><div><b>باب الطرف الآخر</b><span>${theirTxt}</span></div></div>
  <div class="wrap stack">${action}${invite}
  ${me.open ? '' : `<h2 class="gap">المحاور</h2><ul class="axes">${SECTIONS.map((s) => {
    const a = answered(s.qs.map((q) => q.id)), T = s.qs.length;
    return `<li><button data-sec="${s.id}" ${editable ? '' : 'disabled'}><span>${s.title}</span><span class="tag ${a === T ? 'done' : ''}">${a === T ? 'اكتمل' : s.optional && !a ? 'اختياري' : `${ar(a)} من ${ar(T)}`}</span></button></li>`;
  }).join('')}</ul>`}
  <h2 class="gap">إدارة الجلسة</h2>
  ${me.completed && !me.locked ? `<button class="lnk" id="reopen">تعديل إجاباتي</button><br>` : ''}
  ${me.consented ? `<button class="lnk" id="revoke">سحب موافقتي على المشاركة</button><br>` : ''}
  <button class="lnk" id="out">الخروج من هذا الجهاز</button><br><button class="lnk" id="del">حذف الجلسة وكل بياناتها نهائيًا</button></div>`, 'hub');
  on('#results', () => results()); on('#go', () => startAt(missing()[0]));
  on('[data-sec]', (e) => { const s = SECTION_BY_ID[e.currentTarget.dataset.sec]; startAt((s.qs.find((q) => !me.answers[q.id]) || s.qs[0]).id); });
  on('#finish', async () => { await api('POST', '/me/complete'); await load(); hub(); window.scrollTo(0, 0); });
  on('#consent', async () => { await api('POST', '/me/consent', { share: true, shareLooks: !!$('#looks')?.checked }); await load(); hub(); window.scrollTo(0, 0); if (me.open) setTimeout(() => current === 'hub' && results(), 1500); });
  on('#release', async () => { if (await ask({ title: 'مشاركة النتائج', body: 'سيرى الطرف الآخر النتائج كاملة مع إجاباتك وملاحظاتك.', yes: 'مشاركة' })) { await api('POST', '/me/release'); await load(); hub(); } });
  on('#reopen', async () => { await api('POST', '/me/reopen'); await load(); hub(); });
  on('#revoke', async () => { if (await ask({ title: 'سحب الموافقة', body: 'ستُغلق النتائج عن الطرفين حتى توافق مرة أخرى.', yes: 'سحب الموافقة' })) { await api('DELETE', '/me/consent'); await load(); hub(); } });
  on('#out', async () => { if (await ask({ title: 'الخروج من هذا الجهاز', body: 'إجاباتك محفوظة. ستحتاج رمز الجلسة والرقم السري للعودة.', yes: 'خروج' })) { await api('POST', '/me/logout'); session.set(null); me = null; home(); } });
  on('#del', async () => { if (await ask({ title: 'حذف الجلسة نهائيًا', body: 'ستُحذف إجاباتك وإجابات الطرف الآخر والنتائج والمواضيع المضافة. لا يمكن التراجع.', yes: 'حذف نهائي', danger: true })) { await api('DELETE', '/me', { confirm: true }); session.set(null); me = null; home(); toast('حُذفت الجلسة وكل بياناتها.'); } });
  on('#share', async () => { if (navigator.share) { try { await navigator.share({ title: 'بيننا', text: 'دعوة خاصة للإجابة عن أسئلة «بيننا»', url: inviteUrl() }); } catch (e) { if (e.name !== 'AbortError') await copy(inviteUrl(), 'نُسخ الرابط'); } } else await copy(inviteUrl(), 'نُسخ الرابط'); });
  on('#cpl', () => copy(inviteUrl(), 'نُسخ الرابط'));
  if (!me.open) poll = setInterval(async () => {
    if (document.hidden || current !== 'hub' || $('#dlg').open) return;
    const before = JSON.stringify([me.partner, me.open, me.held]);
    try { await load(); if (current === 'hub' && JSON.stringify([me.partner, me.open, me.held]) !== before) hub(); } catch (e) { if (e.code === 'signed-out') oops(e); }
  }, 15000);
}
const consentBox = (looksN) => `<section class="facts stack"><h2>مشاركة الإجابات</h2><p>${!me.ownerFirst || me.released ? 'عند موافقتكما يرى كل طرف إجابات الآخر وملاحظاته مع النتائج، وتُقفل الإجابات.' : me.owner ? 'عند موافقتكما تظهر النتائج وإجابات الطرف الآخر لك أولًا، وتُقفل الإجابات. بعد أن تشاركها يرى هو إجاباتك أيضًا.' : 'عند موافقتكما تظهر النتائج وإجاباتك وملاحظاتك لمن دعاك أولًا، وتُقفل الإجابات. ستراها أنت بعد أن يشاركها.'} قبل ذلك لا يظهر شيء.</p>
  ${looksN ? `<label class="chk"><input type="checkbox" id="looks" ${me.shareLooks ? 'checked' : ''}> أشارك أيضًا إجاباتي في قسم المظهر. تظهر فقط إذا اختار الطرفان ذلك.</label>` : ''}
  <button class="btn" id="consent">أوافق على المشاركة</button></section>`;

// ——— الأسئلة ———
let looksOk = false;
function startAt(id) {
  const q = BY_ID[id];
  if (q.unscored && !looksOk && !answered(OPTIONAL_IDS)) return gate();
  question(id);
}
function step(id, d) {
  const i = QUESTIONS.findIndex((q) => q.id === id) + d;
  let n = QUESTIONS[i];
  if (!n) return hub();
  if (n.unscored && !BY_ID[id].unscored && d < 0 && !answered(OPTIONAL_IDS)) { // الرجوع لا يعرض القسم الاختياري من جديد
    n = [...QUESTIONS.slice(0, i)].reverse().find((q) => !q.unscored);
  }
  startAt(n.id);
}
const afterLooks = () => QUESTIONS[QUESTIONS.findIndex((q) => q.id === OPTIONAL_IDS.at(-1)) + 1].id;
function gate() {
  show(`<div class="wrap stack"><h1>المواصفات الشكلية والجاذبية</h1><p>هذا القسم اختياري. يفصل بين ما تفضّله في شريكك ووصفك لنفسك، ولا يدخل في نسبة التوافق، ولا يعطي أي تقييم لشكل أحد.</p>
    <p>لن يظهر للطرف الآخر إلا إذا اختار كل منكما مشاركته بموافقة مستقلة في النهاية.</p>
    <button class="btn" id="yes">الإجابة عن القسم</button><button class="btn alt" id="no">تخطي القسم</button><button class="lnk" id="hub">العودة للوحة الجلسة</button></div>`, 'gate');
  on('#yes', () => { looksOk = true; question(OPTIONAL_IDS[0]); }); on('#no', () => question(afterLooks())); on('#hub', () => hub());
}
const radios = (name, opts, val, cls = '') => opts.map((o, i) => `<label class="opt ${cls}"><input type="radio" name="${name}" value="${i}" ${val === i ? 'checked' : ''}> <span>${t(o.label)}</span></label>`).join('');
let saving = Promise.resolve(), saveFailed = false;
function question(id) {
  const q = BY_ID[id], s = SECTION_BY_ID[q.section], a = me.answers[id] || {}, pos = s.qs.findIndex((x) => x.id === id) + 1;
  const looks = q.cmp === 'looks', selfPart = q.kind === 'dual' || (looks && q.self && (!q.selfRole || q.selfRole === me.role));
  const offer = q.provider ? (q.provider === me.role ? g('اختر ما تستطيع تقديمه فعلًا.', 'اختاري ما تستطيعين تقديمه فعلًا.') : g('اختر ما تتوقعه منها.', 'اختاري ما تتوقعينه منه.')) : '';
  const hint = [offer, q.kind === 'multi' ? (q.max ? `يمكن اختيار ${ar(q.max)} إجابات كحد أعلى.` : 'يمكن اختيار أكثر من إجابة.') : '', q.scenario ? `كيف تتصرفان؟ ${g('اختر', 'اختاري')} الأقرب لك.` : ''].filter(Boolean).join(' ');
  const main = q.kind === 'multi' ? q.opts.map((o, i) => `<label class="opt"><input type="checkbox" name="c" value="${i}" ${a.c?.includes?.(i) ? 'checked' : ''}> <span>${t(o.label)}</span></label>`).join('') : radios('c', q.opts, a.c);
  const imp = asksImportance(q);
  show(`<div class="qbar"><div><div class="row"><button class="lnk" id="hub">حفظ وخروج</button><span class="mute">${s.title}، ${ar(pos)} من ${ar(s.qs.length)}</span></div>
      <div class="teeth" role="progressbar" aria-label="التقدم في الأسئلة الأساسية" aria-valuemin="0" aria-valuemax="${REQUIRED_IDS.length}" aria-valuenow="${answered(REQUIRED_IDS)}">${SECTIONS.map((x) => `<i class="${x.id === s.id ? 'now' : ''}" style="--p:${100 * answered(x.qs.map((y) => y.id)) / x.qs.length}%"></i>`).join('')}</div></div></div>
  <form class="wrap" id="qf" style="padding-top:10px">
    ${q.scenario ? '<span class="scn">موقف افتراضي</span>' : ''}
    <fieldset><legend class="q">${t(q.q)}</legend>${hint ? `<p class="mute" style="margin:-8px 0 14px">${hint}</p>` : ''}
      ${q.kind === 'dual' ? `<p class="part" style="margin-top:0">عن نفسي</p><div class="opts" data-self>${radios('self', q.self, a.self)}</div><p class="part">من شريك حياتي</p>` : looks && q.self ? '<p class="part" style="margin-top:0">ما أفضّله في شريكي</p>' : ''}
      <div class="opts">${main}</div></fieldset>
    ${looks && selfPart ? `<fieldset><legend class="part">وصفي لنفسي (اختياري)</legend><div class="opts">${radios('self', q.self, a.self, 'sm')}</div></fieldset>` : ''}
    <fieldset style="margin-top:14px"><legend class="mute" style="padding-bottom:6px">أو</legend><div class="two">${SPECIAL.map((x) => `<label class="opt sm"><input type="radio" name="sp" value="${x.key}" ${a.special === x.key ? 'checked' : ''}> <span>${x.label}</span></label>`).join('')}</div></fieldset>
    ${imp ? `<fieldset id="impf"><legend class="part">ما أهمية هذا الموضوع بالنسبة لك؟${looks ? ' (اختياري)' : ''}</legend><div class="seg">${IMPORTANCE.map((x) => `<label><input type="radio" name="imp" value="${x.key}" ${a.imp === x.key ? 'checked' : ''}>${x.label}</label>`).join('')}</div></fieldset>` : ''}
    ${asksAccept(q) ? `<details id="accf" ${a.acc?.length ? 'open' : ''} style="margin-top:14px"><summary>إجابات أخرى أتقبّلها من الطرف الآخر</summary><p class="mute" id="acch" style="margin-bottom:10px"></p><div class="opts">${q.opts.map((o, i) => `<label class="opt sm"><input type="checkbox" name="acc" value="${i}" ${a.acc?.includes(i) ? 'checked' : ''}> <span>${t(o.label)}</span></label>`).join('')}</div></details>` : ''}
    <details ${a.note || q.noteHint ? 'open' : ''} style="margin-top:6px"><summary>ملاحظة توضّح إجابتك</summary><textarea name="note" maxlength="300" aria-label="ملاحظة اختيارية" placeholder="اختيارية، ويراها الطرف الآخر مع النتائج بعد موافقتكما">${esc(a.note || '')}</textarea></details>
    <p class="save" id="save" role="status">${me.answers[id] ? 'الإجابة محفوظة' : ''}</p>
  </form>
  <div class="foot"><div class="row"><button class="btn alt" id="prev" ${id === QUESTIONS[0].id ? 'disabled' : ''}>السابق</button><button class="btn" id="next">${id === QUESTIONS.at(-1).id ? 'حفظ والعودة للوحة' : 'التالي'}</button></div></div>`, 'q');
  const f = $('#qf'), val = (n) => $(`[name=${n}]:checked`, f)?.value, vals = (n) => $$(`[name=${n}]:checked`, f).map((e) => +e.value);
  const read = () => {
    const note = f.note.value.trim(), sp = val('sp'), out = note ? { note } : {};
    if (sp) return { special: sp, ...out };
    const c = q.kind === 'multi' ? vals('c') : val('c') === undefined ? undefined : +val('c');
    if (c === undefined || (Array.isArray(c) && !c.length)) return null;
    out.c = c;
    if (val('self') !== undefined) out.self = +val('self'); else if (q.kind === 'dual') return null;
    if (imp) { const i = val('imp'); if (!i && !looks) return null; if (i) out.imp = i; }
    if (asksAccept(q) && out.imp !== 'flex') { const x = vals('acc').filter((v) => v !== c); if (x.length) out.acc = x; }
    return out;
  };
  const sync = () => {
    const sp = !!val('sp'), c = val('c'), i = val('imp');
    if ($('#impf')) $('#impf').hidden = sp;
    if ($('#accf')) {
      $('#accf').hidden = sp || c === undefined || !i || i === 'flex';
      if (i === 'must' && !$('#accf').dataset.seen) { $('#accf').open = true; $('#accf').dataset.seen = 1; }
      $('#acch').textContent = i === 'must' ? 'شرطك أساسي هنا. حدد ما تقبله غير إجابتك حتى لا يُحسب تعارضًا جوهريًا.' : 'اختياري، ويوضح مرونتك في المقارنة.';
      $$('[name=acc]', f).forEach((e) => (e.closest('label').hidden = e.value === c));
    }
    if (q.max) { const full = vals('c').length >= q.max; $$('[name=c]', f).forEach((e) => { e.disabled = full && !e.checked; e.closest('label').classList.toggle('off', e.disabled); }); }
  };
  let timer, lastSent = JSON.stringify(me.answers[id] || null);
  const save = () => {
    clearTimeout(timer); const x = read(), body = JSON.stringify(x);
    if (!x || (body === lastSent && !saveFailed)) return saving;
    lastSent = body; const mark = $('#save');
    return (saving = saving.then(async () => {
      try { const r = await api('PUT', `/me/answers/${id}`, { answer: x }); me.answers[id] = r.answer; saveFailed = false; mark.textContent = 'حُفظت الإجابة'; }
      catch (e) { saveFailed = true; lastSent = null; mark.textContent = 'لم تُحفظ الإجابة بعد'; oops(e); throw e; }
    }));
  };
  const quiet = () => save().catch(() => { saving = Promise.resolve(); });
  f.addEventListener('change', (e) => {
    if (e.target.name === 'sp') $$('[name=c],[name=self],[name=imp],[name=acc]', f).forEach((x) => (x.checked = false));
    else if (e.target.name !== 'note') $$('[name=sp]', f).forEach((x) => (x.checked = false));
    sync(); quiet();
  });
  f.note.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(quiet, 900); });
  f.addEventListener('submit', (e) => e.preventDefault());
  const leave = (to, strict) => async () => {
    if (strict && !read() && !looks) {
      const c = val('c') === undefined, self = q.kind === 'dual' && val('self') === undefined;
      toast(c || self ? 'اختر إجابة، أو «لم أحدد رأيي بعد».' : 'حدد أهمية الموضوع بالنسبة لك.');
      (c || self ? $('.opts') : $('#impf')).scrollIntoView({ block: 'center', behavior: 'smooth' }); return;
    }
    try { await save(); } catch { saving = Promise.resolve(); if (me) return; }
    if (me) to();
  };
  on('#next', leave(() => step(id, 1), true));
  on('#prev', leave(() => step(id, -1))); on('#hub', leave(hub));
  sync();
}

// ——— النتائج ———
let R = null;
const label = (q, list, i) => t(list[i].label);
function answerText(q, a) {
  if (!a) return 'لم يُجب';
  if (a.special) return SPECIAL.find((s) => s.key === a.special).label;
  const c = Array.isArray(a.c) ? a.c.map((i) => label(q, q.opts, i)).join('، ') : label(q, q.opts, a.c);
  if (q.kind === 'dual') return `عن النفس: ${label(q, q.self, a.self)}. من الشريك: ${c}`;
  return c;
}
const impText = (a) => (a?.imp ? ` <span class="mute">(${IMPORTANCE.find((i) => i.key === a.imp).label})</span>` : '');
function answersHtml(id) {
  const q = BY_ID[id], line = (who, a) => `<span class="ans"><b>${who}:</b> ${answerText(q, a)}${impText(a)}${a?.note ? `<br>ملاحظة: ${esc(a.note)}` : ''}</span>`;
  if (q.from) { const L = (who, a, s, exp, own) => `<span class="ans"><b>${who}:</b> ${exp}: ${answerText(q, a)}${impText(a)}. ${own}: ${answerText(BY_ID[q.from], s)}${[a, s].filter((x) => x?.note).map((x) => `<br>ملاحظة: ${esc(x.note)}`).join('')}</span>`;
    return L('أنت', R.mine[id], R.mine[q.from], 'تتوقع', 'وتصف نفسك') + L('الطرف الآخر', R.theirs[id], R.theirs[q.from], 'يتوقع', 'ويصف نفسه'); }
  return line('أنت', R.mine[id]) + line('الطرف الآخر', R.theirs[id]);
}
const dot = (k) => `<i class="dot" style="background:var(--${k})"></i>`;
const itemHtml = (i, askToo) => { const q = BY_ID[i.id]; return `<div class="item"><h3>${dot(i.cls)}${q.t}</h3><span class="cls">${i.open ? 'لم يُحسم بعد، ويحتاج إلى نقاش' : CLASSES[i.cls].label}</span>${answersHtml(i.id)}${askToo ? `<div class="ask">${followUp(i)}</div>` : ''}</div>`; };
function followUp(i) {
  const q = BY_ID[i.id], mineOpen = R.mine[i.id]?.special, theirOpen = R.theirs[i.id]?.special;
  const lead = i.cls === 'conflict' ? 'ما الذي يجعل هذا الأمر أساسيًا؟ وهل توجد صيغة ترضيكما معًا؟ ' : mineOpen && theirOpen ? 'لم يحسمه أي منكما بعد، وهذه فرصة للتفكير فيه معًا. ' : mineOpen ? 'ما الذي تحتاجه حتى تتضح الصورة عندك؟ ' : i.open ? 'اسأل الطرف الآخر عما يحتاجه ليكوّن رأيه. ' : i.cls === 'workable' ? 'أين تلتقي إجابتاكما؟ ' : '';
  return lead + t(q.f);
}
function radar() {
  const S = R.results.sections, n = S.length, cx = 200, cy = 170, r = 112, P = (i, v) => { const a = -Math.PI / 2 - (2 * Math.PI * i) / n; return [cx + Math.cos(a) * v, cy + Math.sin(a) * v]; };
  const pts = (v) => S.map((s, i) => P(i, typeof v === 'number' ? v : ((v(s) ?? 0) / 100) * r).map((x) => x.toFixed(1)).join()).join(' ');
  return `<svg class="radar" viewBox="0 0 400 345" role="group" aria-label="رسم راداري للتوافق في ${ar(n)} محورًا. القيم مكتوبة في تبويب المحاور.">
    ${[25, 50, 75, 100].map((v) => `<polygon points="${pts((v / 100) * r)}" fill="none" stroke="#D8C7A6" stroke-width="1"/>`).join('')}
    ${S.map((s, i) => { const [x, y] = P(i, r); return `<path d="M${cx} ${cy}L${x} ${y}" stroke="#EBE1CE"/>`; }).join('')}
    <polygon points="${pts((s) => s.pct)}" fill="#5A653B" fill-opacity=".2" stroke="#5A653B" stroke-width="2" stroke-linejoin="round"/>
    ${S.map((s, i) => { const [x, y] = P(i, ((s.pct ?? 0) / 100) * r), [lx, ly] = P(i, r + 27); const c = s.conflicts ? 'var(--conflict)' : 'var(--olive)';
      return `<g class="hit" tabindex="0" role="button" aria-label="${s.pct === null ? `${SECTION_BY_ID[s.id].title}: لا توجد إجابات كافية` : `${SECTION_BY_ID[s.id].title}: ${ar(s.pct)}٪`}" data-ax="${s.id}"><circle cx="${lx}" cy="${ly - 4}" r="23" fill="transparent"/><path d="M${x} ${y}L${lx} ${ly - 4}" stroke="transparent" stroke-width="30" pointer-events="stroke"/>${s.pct === null ? '' : `<circle cx="${x}" cy="${y}" r="5" style="fill:${c}" stroke="#F8F5EE" stroke-width="2"/>`}<text x="${lx}" y="${ly}">${SECTION_BY_ID[s.id].short}</text></g>`; }).join('')}</svg><p class="tip" id="tip" role="status"></p>`;
}
async function results(tab = 'sum') {
  R = await api('GET', '/me/results');
  const r = R.results, it = Object.fromEntries(r.items.map((i) => [i.id, i])), marks = new Set(R.marks);
  const listOf = (ids, a) => ids.map((id) => itemHtml(it[id], a)).join('');
  const conflicts = r.conflicts.length ? `<section class="alert"><h2>${r.conflicts.length === 1 ? 'شرط جوهري متعارض' : r.conflicts.length === 2 ? 'شرطان جوهريان متعارضان' : `${ar(r.conflicts.length)} شروط جوهرية متعارضة`}</h2><p>ذكر أحدكما أن هذا غير قابل للتنازل، والإجابة الأخرى بعيدة عنه. الأولى أن يبدأ نقاشكما من هنا، مهما كانت النسبة العامة.</p>
    <ul>${r.conflicts.map((id) => { const by = it[id].by; return `<li><h3>${BY_ID[id].t}</h3><span class="ans">${by.length === 2 ? 'شرط أساسي عند كل منكما' : by[0] === 'a' ? 'شرط أساسي عندك' : 'شرط أساسي عند الطرف الآخر'}</span>${answersHtml(id).replaceAll('class="mute"', '')}</li>`; }).join('')}</ul></section>` : '';
  const word = r.overall === null ? '' : r.conflicts.length ? 'النسبة وحدها لا تكفي هنا، لوجود تعارض في شرط جوهري.' : r.overall >= 80 ? 'إجاباتكما متقاربة في أغلب المواضيع.' : r.overall >= 60 ? 'بينكما تقارب واضح، ومواضيع تستحق الحديث.' : 'بينكما اختلافات تستحق حديثًا هادئًا ومطولًا.';
  const total = r.items.length;
  const sum = `${conflicts}
    <section class="score ${r.capped ? 'cap' : ''}">${r.overall === null ? '<p>لا توجد إجابات محددة كافية لحساب النسبة.</p>' : `<h2>التوافق العام الاسترشادي</h2><b>${ar(r.overall)}٪</b><p>${word}</p>`}
      <p class="mute">${r.capped ? `خُفض سقف النسبة بسبب التعارض الجوهري، وكانت ستظهر ${ar(r.rawOverall)}٪ لو حُسبت وحدها. ` : ''}بُنيت على ${ar(r.evaluated)} من ${ar(r.total)} موضوعًا${r.open ? `، وبقي ${ar(r.open)} دون رأي محدد` : ''}.</p></section>
    <section><h2 class="gap">كيف توزعت إجاباتكما</h2><div class="dist" role="img" aria-label="توزيع التصنيفات، والأعداد مكتوبة أسفله">${Object.keys(CLASSES).filter((k) => r.counts[k]).map((k) => `<i style="flex:${r.counts[k]};background:var(--${k})"></i>`).join('')}</div>
      <ul class="leg">${Object.values(CLASSES).map((c) => `<li>${dot(c.key)}<span>${c.label}</span><b>${ar(r.counts[c.key])}</b></li>`).join('')}</ul><p class="mute" style="margin-top:8px">الاختلاف البسيط والقابل للتفاهم أمر معتاد بين أي شخصين، وليس مشكلة بحد ذاته.</p></section>
    <section><h2 class="gap">التوافق في كل محور</h2>${radar()}</section>
    <section><h2 class="gap">أهم ما تتفقان عليه</h2>${r.common.length ? listOf(r.common) : '<p class="mute">لم تظهر نقاط توافق قوي بعد.</p>'}</section>
    <section><h2 class="gap">أهم ما يحتاج إلى نقاش</h2>${r.discuss.length ? listOf(r.discuss) + '<button class="btn alt" data-go="talk">أسئلة المتابعة والبطاقات</button>' : '<p class="mute">لا توجد مواضيع بارزة غير ما سبق.</p>'}</section>
    <p class="mute gap">هذه القراءة مبنية على إجاباتكما فقط، ولا تقيس صلاحية أحد للزواج ولا توصي به أو بتركه. القرار لكما، ويمكن لمستشار أسري مساعدتكما في المواضيع الكبيرة.</p>
    <div class="noprint">${caps.print ? '<button class="lnk" id="print">طباعة النتائج أو حفظها PDF</button><br>' : ''}<button class="lnk" id="hub">لوحة الجلسة والخصوصية</button></div>`;
  const order = ['conflict', 'discuss', 'workable', 'mild', 'strong'];
  const axes = `<h2>المحاور</h2><p class="mute">${g('اضغط', 'اضغطي')} على المحور لعرض إجاباتكما. الشريط البني المحمر يعني وجود شرط جوهري متعارض في المحور.</p><div>${r.sections.map((s) => `<details class="sec" id="ax-${s.id}"><summary><span>${SECTION_BY_ID[s.id].title}</span>${s.pct === null ? '<small>يحتاج نقاشًا</small>' : `<b>${ar(s.pct)}٪</b>`}</summary>${s.conflicts ? `<p class="cls">${dot('conflict')} يوجد تعارض في شرط جوهري، وسقف نسبة المحور ٦٠٪</p>` : ''}
      ${r.items.filter((i) => i.section === s.id).sort((a, b) => order.indexOf(a.cls) - order.indexOf(b.cls) || b.severity - a.severity).map((i) => itemHtml(i)).join('')}</details><div class="bar"><i style="width:${s.pct ?? 0}%;${s.conflicts ? 'background:var(--conflict)' : ''}"></i></div>`).join('')}</div>
    ${looksHtml()}`;
  const fu = [...r.conflicts.map((id) => it[id]), ...r.items.filter((i) => i.cls === 'discuss').sort((a, b) => b.severity * b.w - a.severity * a.w), ...r.items.filter((i) => i.cls === 'workable').sort((a, b) => b.severity - a.severity)];
  const low = [...r.sections].sort((a, b) => b.conflicts - a.conflicts || (a.pct ?? 0) - (b.pct ?? 0));
  const cards = [0, 1, 2].flatMap((k) => low.map((s) => ({ key: `card.${s.id}.${k}`, sec: s.id, text: SECTION_BY_ID[s.id].cards[k] }))).slice(0, 26);
  const done = (k) => `<label class="chk"><input type="checkbox" data-mark="${k}" ${marks.has(k) ? 'checked' : ''}> ناقشناه</label>`;
  const fuItem = (i) => `<div class="item"><h3>${dot(i.cls)}${BY_ID[i.id].t}</h3>${answersHtml(i.id)}<div class="ask">${followUp(i)}</div>${done(i.id)}</div>`;
  const talk = `<h2>بطاقات لجلسة التعارف</h2><p class="mute">يسحب كل منكما بطاقة ويجيب الاثنان. البداية من المحاور الأكثر حاجة للحديث.</p><div class="deck" id="deck" tabindex="0" aria-label="بطاقات النقاش">${cards.map((c) => `<article class="kard"><span>${SECTION_BY_ID[c.sec].title}</span><p>${t(c.text)}</p>${done(c.key)}</article>`).join('')}</div>
    <div class="row noprint"><button class="btn alt" id="cprev">السابقة</button><button class="btn alt" id="cnext">التالية</button></div>
    <h2 class="gap">أسئلة متابعة من إجاباتكما</h2>${fu.length ? fu.slice(0, 8).map(fuItem).join('') + (fu.length > 8 ? `<details><summary>بقية الأسئلة (${ar(fu.length - 8)})</summary>${fu.slice(8).map(fuItem).join('')}</details>` : '') : '<p class="mute">لا توجد اختلافات تحتاج متابعة. البطاقات أعلاه بداية جيدة للحديث.</p>'}
    <h2 class="gap">إجابات للحديث عنها</h2><p class="mute">لا تدخل في النسبة، ومعرفتها تفتح حوارًا أوضح.</p>${r.talk.map((id) => `<div class="item"><h3>${BY_ID[id].t}</h3>${answersHtml(id)}<div class="ask">${t(BY_ID[id].f)}</div>${done(id)}</div>`).join('')}`;
  const topics = `<h2>مواضيعنا الخاصة</h2><p>${g('أضف', 'أضيفي')} ما لم يتناوله الاختبار. يراه الطرفان.</p><form id="tf" class="stack"><textarea id="tt" maxlength="240" aria-label="موضوع جديد" placeholder="مثل: موعد الملكة، حفل الزواج، أمور تخص العائلتين"></textarea><button class="btn">إضافة الموضوع</button></form><div id="tl" class="gap"></div>`;
  const T = { sum: ['الملخص', sum], axes: ['المحاور', axes], talk: ['النقاش', talk], topics: ['مواضيعنا', topics] };
  show(`<nav class="tabs"><div role="tablist">${Object.entries(T).map(([k, [l]]) => `<button role="tab" id="t-${k}" aria-controls="p-${k}" data-tab="${k}">${l}</button>`).join('')}</div></nav>
    ${Object.entries(T).map(([k, [, h]]) => `<div class="wrap stack" role="tabpanel" id="p-${k}" aria-labelledby="t-${k}">${h}</div>`).join('')}`, 'results');
  const go = (k) => { Object.keys(T).forEach((x) => { $(`#p-${x}`).hidden = x !== k; $(`#t-${x}`).setAttribute('aria-selected', x === k); }); window.scrollTo(0, 0); };
  go(tab);
  on('[data-tab]', (e) => go(e.currentTarget.dataset.tab)); on('[data-go]', (e) => go(e.currentTarget.dataset.go));
  on('#hub', async () => { await load(); hub(); });
  on('#print', () => { $$('details').forEach((d) => (d.open = true)); window.print(); });
  // تلميح الرسم الراداري
  const tip = (e) => { const s = r.sections.find((x) => x.id === e.currentTarget.dataset.ax); $('#tip').textContent = s.pct === null ? `${SECTION_BY_ID[s.id].title}: لا توجد إجابات كافية` : `${SECTION_BY_ID[s.id].title}: ${ar(s.pct)}٪${s.conflicts ? '، وفيه تعارض جوهري' : ''}`; };
  $$('[data-ax]').forEach((e) => { for (const ev of ['click', 'focus', 'pointerenter']) e.addEventListener(ev, tip); });
  $('#tip').textContent = 'اضغط على اسم المحور لعرض نسبته';
  // البطاقات
  const deck = $('#deck'), move = (d) => { const c = [...deck.children], mid = deck.getBoundingClientRect(), m = mid.left + mid.width / 2; let i = 0, best = 1e9; c.forEach((x, k) => { const b = x.getBoundingClientRect(), q = Math.abs(b.left + b.width / 2 - m); if (q < best) { best = q; i = k; } }); c[Math.max(0, Math.min(c.length - 1, i + d))].scrollIntoView({ inline: 'center', block: 'nearest', behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' }); };
  on('#cnext', () => move(1)); on('#cprev', () => move(-1));
  deck.addEventListener('keydown', (e) => { if (e.target === deck && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) { e.preventDefault(); move(e.key === 'ArrowLeft' ? 1 : -1); } });
  $$('[data-mark]').forEach((e) => e.addEventListener('change', async () => { try { await api('PUT', `/me/marks/${e.dataset.mark}`, { on: e.checked }); } catch (x) { e.checked = !e.checked; oops(x); } }));
  // مواضيعنا
  const draw = () => { $('#tl').innerHTML = R.topics.length ? R.topics.map((x) => `<div class="topic"><span>${esc(x.text)}<br><small class="mute">${x.mine ? 'أضفته أنت' : 'أضافه الطرف الآخر'}</small></span>${x.mine ? `<button class="lnk" data-rm="${x.id}">حذف</button>` : ''}</div>`).join('') : '<p class="mute">لا توجد مواضيع بعد.</p>';
    on('[data-rm]', async (e) => { const id = e.currentTarget.dataset.rm; await api('DELETE', `/me/topics/${id}`); R.topics = R.topics.filter((x) => x.id !== id); draw(); }); };
  draw();
  on('#tf', async () => { const v = $('#tt').value.trim(); if (!v) return toast('اكتب الموضوع أولًا.'); R.topics.push(await api('POST', '/me/topics', { text: v })); $('#tt').value = ''; draw(); }, 'submit');
}
function looksHtml() {
  const head = '<h2 class="gap">المواصفات الشكلية والجاذبية</h2>';
  if (!R.looks) return `${head}<p class="mute">قسم خاص لا يدخل في النسبة. يظهر هنا فقط إذا أجاب الطرفان عنه ووافق كل منهما على مشاركته.</p>`;
  const L = SECTION_BY_ID.mazhar.qs.filter((q) => R.mine[q.id] && R.theirs[q.id]);
  const line = (who, q, a) => `<span class="ans"><b>${who}:</b> ${q.self ? 'التفضيل في الشريك: ' : ''}${answerText(q, a)}${a.self !== undefined ? `. الوصف الشخصي: ${t(q.self[a.self].label)}` : ''}${a.note ? `<br>ملاحظة: ${esc(a.note)}` : ''}</span>`;
  return `${head}<p class="mute">إجابات معروضة للاطلاع والحديث اللطيف فقط، دون مقارنة أو درجات.</p>${L.map((q) => `<div class="item"><h3>${q.t}</h3>${line('أنت', q, R.mine[q.id])}${line('الطرف الآخر', q, R.theirs[q.id])}</div>`).join('') || '<p class="mute">لا توجد أسئلة أجاب عنها الطرفان معًا.</p>'}`;
}

// ——— البداية ———
async function boot() {
  const m = /^#join=([\w-]{20,})$/.exec(location.hash);
  if (m) { inviteToken = m[1]; history.replaceState(null, '', location.pathname); } // لا يبقى رابط الدعوة في السجل
  try {
    if (inviteToken) { const r = await api('POST', '/invite/check', { invite: inviteToken }); return enter(r.role, r.ownerFirst); }
    if (session.has) { await load(); return hub(); }
  } catch (e) { home(); return oops(e); }
  home();
}
addEventListener('hashchange', () => location.hash.startsWith('#join=') && boot());
boot();
