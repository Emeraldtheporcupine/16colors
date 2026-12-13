import { createRemoteJWKSet, jwtVerify } from 'jose';
import type { User } from './types';

const GOOGLE_JWKS = createRemoteJWKSet(
  new URL('https://www.googleapis.com/oauth2/v3/certs')
);

const SESSION_COOKIE = 's16_session';
const SESSION_DAYS = 30;

export interface GoogleClaims {
  sub: string;
  email: string;
  name?: string;
  picture?: string;
}

/** Verify a Google Identity Services credential (ID token). Throws if invalid. */
export async function verifyGoogleCredential(
  credential: string,
  clientId: string
): Promise<GoogleClaims> {
  const { payload } = await jwtVerify(credential, GOOGLE_JWKS, {
    issuer: ['https://accounts.google.com', 'accounts.google.com'],
    audience: clientId,
  });
  if (!payload.sub || !payload.email) throw new Error('missing claims');
  return {
    sub: payload.sub,
    email: payload.email as string,
    name: payload.name as string | undefined,
    picture: payload.picture as string | undefined,
  };
}

function newToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

export function readSessionCookie(request: Request): string | null {
  const header = request.headers.get('cookie') ?? '';
  for (const part of header.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === SESSION_COOKIE) return decodeURIComponent(v.join('='));
  }
  return null;
}

export function sessionCookie(token: string, maxAgeDays = SESSION_DAYS): string {
  return `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAgeDays * 86400}`;
}

export function clearSessionCookie(): string {
  return `${SESSION_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;
}

/** Create a session row, return the opaque token. */
export async function createSession(db: D1Database, userId: number): Promise<string> {
  const token = newToken();
  await db
    .prepare(
      `INSERT INTO sessions (id, user_id, expires_at) VALUES (?, ?, datetime('now', '+${SESSION_DAYS} days'))`
    )
    .bind(token, userId)
    .run();
  return token;
}

/** Look up the user for a request's session cookie. */
export async function getUser(request: Request, db: D1Database): Promise<User | null> {
  const token = readSessionCookie(request);
  if (!token) return null;
  return db
    .prepare(
      `SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id
       WHERE s.id = ? AND s.expires_at > datetime('now')`
    )
    .bind(token)
    .first<User>();
}

export async function destroySession(request: Request, db: D1Database): Promise<void> {
  const token = readSessionCookie(request);
  if (token) await db.prepare('DELETE FROM sessions WHERE id = ?').bind(token).run();
}

/** Upsert a Google user; returns the row. */
export async function upsertUser(db: D1Database, claims: GoogleClaims): Promise<User> {
  await db
    .prepare(
      `INSERT INTO users (google_sub, email, name, avatar) VALUES (?, ?, ?, ?)
       ON CONFLICT(google_sub) DO UPDATE SET email=excluded.email, name=excluded.name, avatar=excluded.avatar`
    )
    .bind(claims.sub, claims.email, claims.name ?? '', claims.picture ?? '')
    .run();
  const user = await db
    .prepare('SELECT * FROM users WHERE google_sub = ?')
    .bind(claims.sub)
    .first<User>();
  if (!user) throw new Error('user upsert failed');
  return user;
}

export function json(data: unknown, status = 200, headers: HeadersInit = {}): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });
}

export async function requireUser(request: Request, env: Env): Promise<User | Response> {
  const user = await getUser(request, env.DB);
  if (!user) return json({ error: 'sign-in required' }, 401);
  return user;
}

export async function requireAdmin(request: Request, env: Env): Promise<User | Response> {
  const user = await requireUser(request, env);
  if (user instanceof Response) return user;
  if (!user.is_admin) return json({ error: 'admin only' }, 403);
  return user;
}
