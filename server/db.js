import { readFileSync } from 'node:fs';
const schema = globalThis.__BAYNANA_SCHEMA ?? readFileSync(new URL('./schema.sql', import.meta.url), 'utf8');

/** DATABASE_URL موجود: PostgreSQL. غير موجود: قاعدة PGlite محلية للتطوير فقط. */
export async function openDb({ url = process.env.DATABASE_URL, dir = process.env.PGLITE_DIR || './data' } = {}) {
  if (url) {
    const { default: pg } = await import('pg');
    const ca = process.env.DATABASE_CA; // شهادة الجهة إن وُجدت، للتحقق الكامل
    const local = /localhost|127\.0\.0\.1|\.railway\.internal/.test(url);
    const clean = url.replace(/([?&])sslmode=[^&]*&?/, '$1').replace(/[?&]$/, '');
    const pool = new pg.Pool({ connectionString: clean, max: 10, ssl: local ? false : ca ? { ca } : { rejectUnauthorized: process.env.DATABASE_SSL_INSECURE !== '1' } });
    pool.on('error', (e) => console.error('db pool error', e.code || e.message));
    await pool.query(schema);
    return {
      q: async (t, p) => (await pool.query(t, p)).rows,
      tx: async (fn) => {
        const c = await pool.connect();
        try { await c.query('begin'); const r = await fn(async (t, p) => (await c.query(t, p)).rows); await c.query('commit'); return r; }
        catch (e) { await c.query('rollback').catch(() => {}); throw e; } finally { c.release(); }
      },
      close: () => pool.end(),
    };
  }
  if (process.env.NODE_ENV === 'production') throw new Error('DATABASE_URL مطلوب في بيئة الإنتاج');
  const { PGlite } = await import('@electric-sql/pglite');
  const db = dir === 'memory' ? new PGlite() : new PGlite(dir);
  await db.exec(schema);
  return {
    q: async (t, p) => (await db.query(t, p)).rows,
    tx: (fn) => db.transaction((c) => fn(async (t, p) => (await c.query(t, p)).rows)),
    close: () => db.close(),
  };
}
