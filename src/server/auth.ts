import crypto from 'crypto';
import type { Request, Response, NextFunction } from 'express';
import { and, asc, eq } from 'drizzle-orm';
import { db, isTransientDbError, withDbRetry } from '../db/index.ts';
import { adminAccounts, quizmasterAssignments, quizmasters } from '../db/schema.ts';

const SESSION_SECRET =
  process.env['SESSION_SECRET'] ||
  crypto
    .createHmac('sha256', 'ns26-session-signing-key')
    .update(
      [
        process.env['SQL_HOST'] || '',
        process.env['SQL_DB_NAME'] || '',
        process.env['SQL_USER'] || '',
        process.env['SQL_PASSWORD'] || '',
        process.env['GEMINI_API_KEY'] || '',
      ].join('|') || 'noorshow26-local-dev',
    )
    .digest('hex');

export interface StaffPrincipal {
  role: 'admin' | 'quizmaster';
  id: number;
  name: string;
  emailOrUsername: string;
  uid?: string;
}

export interface AuthedRequest extends Request {
  staff?: StaffPrincipal;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const stored = Buffer.from(keyHex, 'hex');
  if (derived.length !== stored.length) return false;
  return crypto.timingSafeEqual(derived, stored);
}

export function signQuizmasterToken(qm: {
  id: number;
  username: string;
  name: string;
}): string {
  const payload = Buffer.from(
    JSON.stringify({
      sub: qm.id,
      username: qm.username,
      name: qm.name,
      role: 'quizmaster',
      exp: Date.now() + 1000 * 60 * 60 * 12,
    }),
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  return `qm.${payload}.${sig}`;
}

export function signAdminToken(admin: {
  id: number;
  username: string;
  displayName: string;
}): string {
  const payload = Buffer.from(
    JSON.stringify({
      sub: admin.id,
      username: admin.username,
      name: admin.displayName,
      role: 'admin',
      exp: Date.now() + 1000 * 60 * 60 * 12,
    }),
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  return `adm.${payload}.${sig}`;
}

export function verifyQuizmasterToken(
  token: string,
): { sub: number; username: string; name: string } | null {
  if (!token.startsWith('qm.')) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [, payload, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (decoded.role !== 'quizmaster' || typeof decoded.exp !== 'number' || decoded.exp < Date.now()) {
      return null;
    }
    return {
      sub: Number(decoded.sub),
      username: String(decoded.username),
      name: String(decoded.name),
    };
  } catch {
    return null;
  }
}

export function verifyAdminToken(
  token: string,
): { sub: number; username: string; name: string } | null {
  if (!token.startsWith('adm.')) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [, payload, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (decoded.role !== 'admin' || typeof decoded.exp !== 'number' || decoded.exp < Date.now()) {
      return null;
    }
    return {
      sub: Number(decoded.sub),
      username: String(decoded.username),
      name: String(decoded.name),
    };
  } catch {
    return null;
  }
}

export async function verifyStaffToken(token: string): Promise<StaffPrincipal | null> {
  if (!token) return null;

  if (token.startsWith('adm.')) {
    const payload = verifyAdminToken(token);
    if (!payload) return null;
    if (payload.sub === 0) {
      const envAdminUser = (process.env['ADMIN_USERNAME'] || '').trim().toLowerCase();
      if (!envAdminUser || payload.username !== envAdminUser) return null;
      return {
        role: 'admin',
        id: 0,
        uid: 'admin:env',
        name: payload.name,
        emailOrUsername: payload.username,
      };
    }
    try {
      const rows = await withDbRetry(() =>
        db
          .select()
          .from(adminAccounts)
          .orderBy(asc(adminAccounts.id))
          .limit(1),
      );
      const primaryAdmin = rows[0];
      if (
        !primaryAdmin ||
        primaryAdmin.id !== payload.sub ||
        primaryAdmin.username !== payload.username ||
        !primaryAdmin.isActive
      ) {
        return null;
      }
      return {
        role: 'admin',
        id: primaryAdmin.id,
        uid: `admin:${primaryAdmin.id}`,
        name: primaryAdmin.displayName,
        emailOrUsername: primaryAdmin.username,
      };
    } catch (err) {
      console.error('Admin session verification error:', err);
      if (isTransientDbError(err)) {
        throw err;
      }
      return null;
    }
  }

  if (token.startsWith('qm.')) {
    const payload = verifyQuizmasterToken(token);
    if (!payload) return null;
    try {
      const rows = await withDbRetry(() =>
        db
          .select()
          .from(quizmasters)
          .where(eq(quizmasters.id, payload.sub))
          .limit(1),
      );
      const qm = rows[0];
      if (!qm || !qm.isActive) return null;
      return {
        role: 'quizmaster',
        id: qm.id,
        name: qm.name,
        emailOrUsername: qm.username,
      };
    } catch (err) {
      console.error('Quizmaster session verification error:', err);
      if (isTransientDbError(err)) {
        throw err;
      }
      return null;
    }
  }

  // Only signed single-admin (adm.*) and Quizmaster (qm.*) tokens are accepted.
  return null;
}

export const requireStaff = async (
  req: AuthedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const token = header.slice('Bearer '.length).trim();
  try {
    const principal = await verifyStaffToken(token);
    if (!principal) {
      res.status(401).json({ error: 'Session expired or invalid credentials.' });
      return;
    }
    req.staff = principal;
    next();
  } catch (err) {
    console.error('Staff authentication error:', err);
    res.status(503).json({
      error: 'Database is waking up or temporarily unavailable. Please retry in a moment.',
    });
  }
};

export const requireAdmin = async (
  req: AuthedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  await requireStaff(req, res, () => {
    if (req.staff?.role !== 'admin') {
      res.status(403).json({ error: 'Administrator authority required.' });
      return;
    }
    next();
  });
};

export async function canAccessCompetition(
  staff: StaffPrincipal,
  competitionId: number,
): Promise<boolean> {
  if (staff.role === 'admin') return true;
  const rows = await withDbRetry(() =>
    db
      .select({ id: quizmasterAssignments.id })
      .from(quizmasterAssignments)
      .where(
        and(
          eq(quizmasterAssignments.quizmasterId, staff.id),
          eq(quizmasterAssignments.competitionId, competitionId),
        ),
      )
      .limit(1),
  );
  return rows.length > 0;
}

export async function getAssignedCompetitionIds(quizmasterId: number): Promise<number[]> {
  const rows = await withDbRetry(() =>
    db
      .select({ competitionId: quizmasterAssignments.competitionId })
      .from(quizmasterAssignments)
      .where(eq(quizmasterAssignments.quizmasterId, quizmasterId)),
  );
  return rows.map((r) => r.competitionId);
}
