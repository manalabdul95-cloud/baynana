import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { Hono } from 'hono';
import { openDb } from './db.js';
import { makeCrypto } from './crypto.js';
import { createApp, purge } from './app.js';

const prod = process.env.NODE_ENV === 'production';
if (!process.env.DATA_KEY && !prod) console.warn('تنبيه: يُستخدم مفتاح تشفير للتطوير فقط. عيّن DATA_KEY قبل النشر.');
const cx = makeCrypto(process.env.DATA_KEY || (prod ? '' : 'dev-only-key-dev-only-key-dev-only'));
const db = await openDb();

// عدد الوسطاء الموثوقين أمام الخادم (Railway/Render = 1). تُقرأ قيمة IP من يمين السلسلة فلا يمكن تزويرها.
const hops = Number(process.env.TRUST_PROXY || 0);
const clientIp = (c) => {
  const xff = (c.req.header('x-forwarded-for') || '').split(',').map((s) => s.trim()).filter(Boolean);
  return (hops && xff.at(-hops)) || c.env?.incoming?.socket?.remoteAddress || 'x';
};

const root = new Hono();
root.use('*', async (c, next) => {
  await next();
  const h = c.res.headers;
  h.set('Content-Security-Policy', "default-src 'none'; script-src 'self'; style-src 'self'; style-src-attr 'unsafe-inline'; font-src 'self'; img-src 'self' data:; connect-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'");
  h.set('X-Content-Type-Options', 'nosniff'); h.set('Referrer-Policy', 'no-referrer'); h.set('X-Robots-Tag', 'noindex');
  h.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()'); h.set('Cross-Origin-Opener-Policy', 'same-origin');
  if (prod) h.set('Strict-Transport-Security', 'max-age=31536000');
});
root.get('/healthz', async (c) => { await db.q('select 1'); return c.text('ok'); });
root.route('/', createApp({ db, cx, clientIp }));
const cache = (path, c) => c.header('Cache-Control', path.includes('/fonts/') ? 'public, max-age=31536000, immutable' : 'no-cache');
root.use('/shared/*', serveStatic({ root: './', onFound: cache }));
root.use('*', serveStatic({ root: './public', onFound: cache }));

await purge(db); setInterval(() => purge(db).catch((e) => console.error('purge', e.message)), 12 * 3600e3).unref();
const port = Number(process.env.PORT || 3000);
const srv = serve({ fetch: root.fetch, port, hostname: '0.0.0.0' }, () => console.log(`بيننا يعمل على المنفذ ${port}`));
process.on('SIGTERM', () => srv.close(() => db.close().then(() => process.exit(0))));
