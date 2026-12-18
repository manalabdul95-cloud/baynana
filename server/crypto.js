import crypto from 'node:crypto';
import { promisify } from 'node:util';
const scrypt = promisify(crypto.scrypt);

export function makeCrypto(secret) {
  if (!secret || secret.length < 32) throw new Error('DATA_KEY مطلوب (٣٢ حرفًا على الأقل). أنشئه بالأمر: openssl rand -hex 32');
  const derive = (label) => Buffer.from(crypto.hkdfSync('sha256', secret, 'baynana', label, 32));
  const encKey = derive('enc'), macKey = derive('mac');
  return {
    /** aad يربط النص المشفر بصاحبه وسؤاله فلا يمكن نقله إلى صف آخر */
    enc(obj, aad) {
      const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', encKey, iv);
      c.setAAD(Buffer.from(aad));
      const body = Buffer.concat([c.update(JSON.stringify(obj), 'utf8'), c.final()]);
      return Buffer.concat([iv, c.getAuthTag(), body]);
    },
    dec(buf, aad) {
      const b = Buffer.from(buf), d = crypto.createDecipheriv('aes-256-gcm', encKey, b.subarray(0, 12));
      d.setAAD(Buffer.from(aad)); d.setAuthTag(b.subarray(12, 28));
      return JSON.parse(Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8'));
    },
    mac: (v) => crypto.createHmac('sha256', macKey).update(v).digest(),
    token: () => crypto.randomBytes(32).toString('base64url'),
    code() { const abc = '23456789ABCDEFGHJKMNPQRSTUVWXYZ'; return Array.from({ length: 10 }, () => abc[crypto.randomInt(abc.length)]).join(''); },
    uuid: () => crypto.randomUUID(),
    async hashPin(pin, salt = crypto.randomBytes(16)) { return { salt, hash: await scrypt(pin, salt, 32, { N: 16384 }) }; },
    async checkPin(pin, salt, hash) { return crypto.timingSafeEqual(await scrypt(pin, Buffer.from(salt), 32, { N: 16384 }), Buffer.from(hash)); },
  };
}
