import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import type { Diet, UserProfile } from '../shared/types.js';
import { config } from './env.js';
import { getDefaultCoordsForCity, normalizeAllergens, normalizeCity, normalizeDiet } from './guardrails.js';

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, expectedHex] = stored.split(':');
  if (!salt || !expectedHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function generateSessionToken(): string {
  return `twg_${crypto.randomBytes(24).toString('base64url')}`;
}

interface UserRow {
  id: string;
  email: string;
  name: string;
  password_hash: string;
  address: string;
  city: string;
  lat: number;
  lng: number;
  diet: Diet;
  allergens_json: string;
  default_budget: number;
  created_at: string;
}

export function rowToUserProfile(row: UserRow): UserProfile {
  let allergens: string[] = [];
  try {
    allergens = JSON.parse(row.allergens_json || '[]');
  } catch {
    allergens = [];
  }
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    address: row.address,
    city: row.city,
    lat: row.lat,
    lng: row.lng,
    diet: row.diet,
    allergens,
    default_budget: row.default_budget,
    created_at: row.created_at,
  };
}

export function createSession(db: DatabaseSync, userId: string): { token: string; expires_at: string } {
  const token = generateSessionToken();
  const tokenHash = hashToken(token);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + config.sessionTtlDays * 24 * 60 * 60 * 1000);
  db.prepare(
    'INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)'
  ).run(tokenHash, userId, now.toISOString(), expiresAt.toISOString());
  return { token, expires_at: expiresAt.toISOString() };
}

export function revokeSession(db: DatabaseSync, token: string): void {
  db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hashToken(token));
}

export function getUserByToken(db: DatabaseSync, token: string | null | undefined): UserProfile | null {
  if (!token) return null;
  const row = db
    .prepare(
      `SELECT u.*, s.expires_at FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ?`
    )
    .get(hashToken(token)) as (UserRow & { expires_at: string }) | undefined;

  if (!row) return null;
  if (new Date(row.expires_at).getTime() < Date.now()) {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hashToken(token));
    return null;
  }
  return rowToUserProfile(row);
}

export function getUserById(db: DatabaseSync, userId: string): UserProfile | null {
  const row = db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as UserRow | undefined;
  return row ? rowToUserProfile(row) : null;
}

export function createUser(
  db: DatabaseSync,
  input: {
    email: string;
    password: string;
    name: string;
    address?: string;
    city?: string;
    lat?: number;
    lng?: number;
    diet?: string;
    allergens?: string[];
    default_budget?: number;
    is_eval_user?: boolean;
  }
): { user: UserProfile; token: string; expires_at: string } {
  const city = normalizeCity(input.city || 'Bengaluru');
  const defaults = getDefaultCoordsForCity(city);
  const diet = normalizeDiet(input.diet || 'veg');
  const allergens = normalizeAllergens(input.allergens || []);
  const id = `usr_${crypto.randomBytes(8).toString('hex')}`;
  const now = new Date().toISOString();
  const budget =
    typeof input.default_budget === 'number' && Number.isFinite(input.default_budget) && input.default_budget > 0
      ? Math.round(input.default_budget)
      : 500;

  db.prepare(
    `INSERT INTO users (id, email, name, password_hash, address, city, lat, lng, diet, allergens_json, default_budget, is_eval_user, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    input.email.trim().toLowerCase(),
    input.name.trim() || 'Twiggy User',
    hashPassword(input.password),
    input.address?.trim() || defaults.address,
    city,
    typeof input.lat === 'number' ? input.lat : defaults.lat,
    typeof input.lng === 'number' ? input.lng : defaults.lng,
    diet,
    JSON.stringify(allergens),
    budget,
    input.is_eval_user ? 1 : 0,
    now
  );

  const session = createSession(db, id);
  const user = getUserById(db, id)!;
  return { user, token: session.token, expires_at: session.expires_at };
}

export function createEvalUserToken(
  db: DatabaseSync,
  profile: {
    diet?: string;
    allergens?: string[];
    city?: string;
    budget?: number;
    address?: string;
    lat?: number;
    lng?: number;
    name?: string;
  }
): { user: UserProfile; token: string } {
  const rand = crypto.randomBytes(6).toString('hex');
  const result = createUser(db, {
    email: `eval+${rand}@twiggy.local`,
    password: crypto.randomBytes(18).toString('base64url'),
    name: profile.name || `Eval User (${normalizeDiet(profile.diet)})`,
    city: profile.city || 'Bengaluru',
    address: profile.address,
    lat: profile.lat,
    lng: profile.lng,
    diet: profile.diet || 'veg',
    allergens: profile.allergens || [],
    default_budget: profile.budget ?? 500,
    is_eval_user: true,
  });
  return { user: result.user, token: result.token };
}

export function authenticateLogin(
  db: DatabaseSync,
  email: string,
  password: string
): { user: UserProfile; token: string; expires_at: string } | null {
  const row = db
    .prepare('SELECT * FROM users WHERE email = ?')
    .get(email.trim().toLowerCase()) as UserRow | undefined;
  if (!row) return null;
  if (!verifyPassword(password, row.password_hash)) return null;
  const session = createSession(db, row.id);
  return { user: rowToUserProfile(row), token: session.token, expires_at: session.expires_at };
}

export function updateUserProfile(
  db: DatabaseSync,
  userId: string,
  patch: {
    name?: string;
    address?: string;
    city?: string;
    lat?: number;
    lng?: number;
    diet?: string;
    allergens?: string[];
    default_budget?: number;
  }
): UserProfile {
  const current = getUserById(db, userId);
  if (!current) {
    throw new Error('User not found');
  }
  const city = patch.city ? normalizeCity(patch.city) : current.city;
  const cityChanged = city !== current.city;
  const coords = cityChanged ? getDefaultCoordsForCity(city) : { lat: current.lat, lng: current.lng, address: current.address };

  const name = patch.name !== undefined ? patch.name.trim() || current.name : current.name;
  const address = patch.address !== undefined ? patch.address.trim() || coords.address : cityChanged ? coords.address : current.address;
  const lat = typeof patch.lat === 'number' ? patch.lat : coords.lat;
  const lng = typeof patch.lng === 'number' ? patch.lng : coords.lng;
  const diet = patch.diet !== undefined ? normalizeDiet(patch.diet) : current.diet;
  const allergens = patch.allergens !== undefined ? normalizeAllergens(patch.allergens) : current.allergens;
  const default_budget =
    typeof patch.default_budget === 'number' && Number.isFinite(patch.default_budget) && patch.default_budget > 0
      ? Math.round(patch.default_budget)
      : current.default_budget;

  db.prepare(
    `UPDATE users SET name = ?, address = ?, city = ?, lat = ?, lng = ?, diet = ?, allergens_json = ?, default_budget = ? WHERE id = ?`
  ).run(name, address, city, lat, lng, diet, JSON.stringify(allergens), default_budget, userId);

  return getUserById(db, userId)!;
}

export function extractBearerToken(req: Request, options: { allowQueryToken?: boolean } = {}): string | null {
  const header = req.headers.authorization;
  if (typeof header === 'string' && header.toLowerCase().startsWith('bearer ')) {
    const token = header.slice(7).trim();
    if (token) return token;
  }
  if (options.allowQueryToken && typeof req.query.token === 'string' && req.query.token.trim()) {
    // Only enabled on browser EventSource SSE streams where custom headers are unavailable
    return req.query.token.trim();
  }
  return null;
}

declare global {
  namespace Express {
    interface Request {
      user?: UserProfile;
      bearerToken?: string;
    }
  }
}

export function requireAuth(db: DatabaseSync, options: { allowQueryToken?: boolean } = {}) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const token = extractBearerToken(req, options);
    const user = getUserByToken(db, token);
    if (!user || !token) {
      res.status(401).json({
        error: 'UNAUTHORIZED',
        message: 'Valid Bearer token required. Sign in or call POST /api/eval/token.',
      });
      return;
    }
    req.user = user;
    req.bearerToken = token;
    next();
  };
}
