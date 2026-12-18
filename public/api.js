// عميل الواجهة البرمجية. رمز الدخول يُحفظ على هذا الجهاز فقط.
const KEY = 'baynana.token';
let token = null;
try { token = localStorage.getItem(KEY); } catch {}
export const caps = { print: true, demo: null };
export const session = {
  get has() { return !!token; },
  set(t) { token = t; try { t ? localStorage.setItem(KEY, t) : localStorage.removeItem(KEY); } catch {} },
};
export async function api(method, path, body) {
  let r;
  try {
    r = await fetch('./api' + path, { method, headers: { ...(token && { Authorization: `Bearer ${token}` }), ...(body && { 'Content-Type': 'application/json' }) }, body: body && JSON.stringify(body), referrerPolicy: 'no-referrer' });
  } catch { throw Object.assign(new Error('offline'), { code: 'offline' }); }
  const b = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(b.error || 'server'), { code: b.error || 'server', data: b });
  return b;
}
