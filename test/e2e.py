# اختبار متصفح كامل لطرفين في جهازين منفصلين. التشغيل: python3 test/e2e.py http://localhost:3111 /tmp/shots
import sys, random
from playwright.sync_api import sync_playwright
url, out = sys.argv[1], sys.argv[2]
FILL = """async ([seed, stopAt]) => { const {QUESTIONS, asksImportance} = await import('/shared/bank.js'); let s = seed; const r = n => (s = s*16807%2147483647) % n;
 const t = localStorage.getItem('baynana.token'); const me = await (await fetch('/api/me',{headers:{Authorization:'Bearer '+t}})).json(); let k=0;
 for (const q of QUESTIONS) { if (me.answers[q.id]) continue; if (stopAt && k++>=stopAt) break; const a = r(14)==0 && q.cmp!='self' ? {special:'undecided'} : {c: q.kind=='multi' ? [r(3),3+r(2)] : Math.min(q.opts.length-1, r(3) ? 1 : r(q.opts.length))};
  if (!a.special) { if (q.kind=='dual') a.self=r(3); if (asksImportance(q)) a.imp=['flex','imp','imp','very','very','must'][r(6)]; }
  const x = await fetch('/api/me/answers/'+q.id,{method:'PUT',headers:{Authorization:'Bearer '+t,'Content-Type':'application/json'},body:JSON.stringify({answer:a})}); if(!x.ok) throw q.id+await x.text(); } }"""
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome')
    errs = []
    def ctx(w=390, h=844):
        c = b.new_context(viewport={'width': w, 'height': h}, device_scale_factor=2, locale='ar'); pg = c.new_page()
        pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
        pg.set_default_timeout(7000); return pg
    shot = lambda pg, n, full=False: (pg.wait_for_timeout(350), pg.screenshot(path=f'{out}/{n}.png', full_page=full))
    A = ctx(); A.goto(url); shot(A, '01-home', True)
    A.click('#new'); A.check('[name=role][value=f]'); A.fill('#pin', '٤٠٢٨١٧'); A.check('#adult'); shot(A, '02-create'); A.click('#f .btn')
    code = A.inner_text('.codebox b'); shot(A, '03-code'); A.check('#ok'); A.click('#go'); invite = A.inner_text('.linkbox'); shot(A, '04-hub', True)
    A.click('#go'); A.click('#next'); assert 'اختر إجابة' in A.inner_text('#toast')
    A.click('.opts .opt >> nth=1'); shot(A, '05-q1'); A.click('#next')
    A.wait_for_selector('#impf'); A.click('.opts .opt >> nth=1'); A.click('.seg label >> nth=3'); shot(A, '06-q2-must', True); A.click('#accf .opt >> nth=0'); A.click('#next')
    A.wait_for_function("document.querySelector('legend.q').innerText.includes('اللباس')"); A.click('#prev'); A.wait_for_selector('#accf input:checked', state='attached')
    assert A.locator('.seg :checked').get_attribute('value') == 'must', 'استعادة الإجابة'
    A.click('#hub'); A.reload(); A.wait_for_selector('.axes'); assert '٢ من ٨' in A.inner_text('.axes')
    A.click('[data-sec=mazhar]'); shot(A, '07-gate'); A.click('#yes'); A.click('.opts .opt >> nth=1'); A.click('#next'); A.wait_for_function("document.querySelector('legend.q').innerText.includes('للطول')"); A.click('#next'); A.wait_for_function("document.querySelector('legend.q').innerText.includes('لبنية')"); A.click('#hub')
    A.evaluate(FILL, [11, 0]); A.reload(); A.click('[data-sec=bayt]'); A.wait_for_selector('legend.q'); A.click('#hub')
    A.click('#finish'); A.wait_for_selector('#consent'); A.check('#looks'); A.click('#consent'); A.wait_for_selector('#revoke'); shot(A, '08-waiting')
    B = ctx(360, 740); B.goto(invite); B.wait_for_selector('text=وصلتك دعوة'); assert 'join' not in B.url; shot(B, '09-join')
    B.fill('#pin', '918273'); B.check('#adult'); B.click('#f .btn'); B.check('#ok'); B.click('#go')
    B.evaluate(FILL, [29, 0]); B.reload(); B.click('#finish'); B.wait_for_selector('#consent'); shot(B, '10-consent'); B.check('#looks'); B.click('#consent')
    B.wait_for_selector('.score'); shot(B, '11-results', True)
    for k in ['axes', 'talk', 'topics']:
        B.click(f'[data-tab={k}]')
        if k == 'axes': B.click('#ax-mal summary')
        if k == 'topics': B.fill('#tt', '<img src=x onerror=alert(1)> موعد الملكة'); B.click('#tf .btn'); B.wait_for_selector('.topic')
        if k == 'talk': B.click('#cnext'); B.wait_for_timeout(500); B.locator('.kard >> nth=1').locator('input').check()
        shot(B, f'12-{k}')
    B.click('[data-tab=axes]'); B.locator('h2:has-text("المواصفات")').scroll_into_view_if_needed(); shot(B, '13-looks')
    for k in ['sum', 'axes', 'talk', 'topics']:
        B.click(f'[data-tab={k}]'); assert B.evaluate('document.documentElement.scrollWidth') <= 360, 'عرض زائد ' + k
    A.reload(); A.wait_for_selector('#results'); shot(A, '14-open'); A.click('#results'); A.wait_for_selector('.score')
    A.click('[data-tab=talk]'); assert A.locator('.kard >> nth=1').locator('input').is_checked(), 'العلامة مشتركة'; A.click('[data-tab=sum]')
    A.click('#hub'); A.click('#revoke'); A.click('#dlg [value=yes]'); A.wait_for_selector('#consent'); B.reload(); B.wait_for_selector('.doors'); assert not B.locator('#results').count()
    C = ctx(1200, 800); C.goto(url); shot(C, '15-desktop'); C.click('#res'); C.fill('#code', code); C.fill('#pin', '402817'); C.click('#f .btn'); C.wait_for_selector('.axes, #consent')
    C.click('#del'); C.click('#dlg [value=yes]'); C.wait_for_selector('.steps'); B.reload(); B.wait_for_selector('.steps')
    print('E2E ✔', 'أخطاء:', [e for e in errs if '401' not in e])
