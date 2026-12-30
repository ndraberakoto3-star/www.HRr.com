import crypto from 'node:crypto';
import { config } from './config.js';

const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const KEY_LENGTH = 64;

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, KEY_LENGTH, { N: SCRYPT_N, r: SCRYPT_R, p: SCRYPT_P });
  return `scrypt$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${salt}$${derived.toString('hex')}`;
}

export function verifyPassword(password, stored) {
  try {
    const parts = String(stored || '').split('$');
    if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
    const [, n, r, p, salt, hashHex] = parts;
    const expected = Buffer.from(hashHex, 'hex');
    const derived = crypto.scryptSync(password, salt, expected.length, {
      N: Number(n), r: Number(r), p: Number(p),
    });
    return derived.length === expected.length && crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export function sha256Hex(value) {
  return crypto.createHash('sha256').update(String(value)).digest('hex');
}

export function generateSessionToken() {
  return crypto.randomBytes(32).toString('base64url');
}

export function parseCookies(header) {
  const cookies = {};
  if (!header) return cookies;
  for (const part of String(header).split(';')) {
    const index = part.indexOf('=');
    if (index === -1) continue;
    const name = part.slice(0, index).trim();
    const value = part.slice(index + 1).trim();
    if (!name) continue;
    try {
      cookies[name] = decodeURIComponent(value);
    } catch {
      cookies[name] = value;
    }
  }
  return cookies;
}

export function isSecureRequest(req) {
  if (req.secure) return true;
  const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
  return proto === 'https';
}

export function buildSessionCookie(token, req) {
  const maxAge = config.sessionDays * 24 * 60 * 60;
  return `ag_session=${token}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${maxAge}${isSecureRequest(req) ? '; Secure' : ''}`;
}

export function buildClearSessionCookie(req) {
  return `ag_session=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0${isSecureRequest(req) ? '; Secure' : ''}`;
}

export async function createSession(db, userId, now = Date.now()) {
  const token = generateSessionToken();
  const expiresAt = now + config.sessionDays * 24 * 60 * 60 * 1000;
  await db.run(
    'INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)',
    [sha256Hex(token), userId, now, expiresAt],
  );
  return { token, expiresAt };
}

export async function findSession(db, token, now = Date.now()) {
  if (!token) return null;
  const row = await db.get(
    `SELECT s.token_hash, s.expires_at AS session_expires_at,
            u.id AS user_id, u.email, u.name, u.phone, u.role, u.created_at AS user_created_at
     FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ?`,
    [sha256Hex(token)],
  );
  if (!row) return null;
  if (Number(row.session_expires_at) <= now) {
    await db.run('DELETE FROM sessions WHERE token_hash = ?', [row.token_hash]);
    return null;
  }
  return {
    sessionHash: row.token_hash,
    user: {
      id: Number(row.user_id),
      email: row.email,
      name: row.name,
      phone: row.phone || null,
      role: row.role || 'user',
      createdAt: Number(row.user_created_at),
    },
  };
}

export async function destroySession(db, sessionHash) {
  if (!sessionHash) return;
  await db.run('DELETE FROM sessions WHERE token_hash = ?', [sessionHash]);
}

export function publicUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    phone: user.phone || null,
    role: user.role || 'user',
    createdAt: user.createdAt ?? user.created_at ?? null,
  };
}
