import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import express, { type Router } from 'express';
import multer from 'multer';
import QRCode from 'qrcode';
import * as XLSX from 'xlsx';
import { and, asc, desc, eq, inArray } from 'drizzle-orm';
import { db, isTransientDbError, withDbRetry } from '../db/index.ts';
import { ensureDatabaseSchema } from '../db/ensureSchema.ts';
import {
  adminAccounts,
  answers,
  candidates,
  competitions,
  finalisationSnapshots,
  integrityIncidents,
  liveSessions,
  platformSettings,
  questions,
  quizmasterAssignments,
  quizmasters,
  registrations,
  scoringAuditLogs,
  type RegistrationMember,
} from '../db/schema.ts';
import {
  canAccessCompetition,
  getAssignedCompetitionIds,
  hashPassword,
  requireAdmin,
  requireStaff,
  signAdminToken,
  signQuizmasterToken,
  verifyPassword,
  type AuthedRequest,
} from './auth.ts';
import {
  buildAscendingTvScoreboard,
  calculateQuestionScore,
  computeQuestionEvaluationSummary,
  computeRankingsAndStandings,
  evaluateAnswer,
  evaluateTypedAnswer,
  isTypedAnswerQuestion,
  resolveBasePresentationMode,
  resolveEffectivePresentationMode,
} from './scoring.ts';
import {
  generateStandardExcelTemplate,
  generateStandardWordTemplate,
  parseDocxWithGemini,
  parseSpreadsheetQuestions,
} from './aiImporter.ts';
import { wsHub } from './wsHub.ts';
import {
  NOOR_SHOW_TEAMS,
  type AnswerEvaluationMethod,
  type AnswerEvaluationStatus,
  type EvaluationAuditEntry,
  type QuestionType,
  type TieBreakerMethod,
} from '../types/quiz.ts';

const UPLOAD_DIR = path.resolve(process.cwd(), 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const memoryUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 },
});

const mediaUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, UPLOAD_DIR),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase().replace(/[^.a-z0-9]/g, '');
      cb(null, `${Date.now()}-${crypto.randomBytes(8).toString('hex')}${ext}`);
    },
  }),
  limits: { fileSize: 20 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const allowed =
      file.mimetype.startsWith('image/') || file.mimetype.startsWith('audio/');
    if (!allowed) {
      cb(new Error('Only image and audio files are permitted.'));
      return;
    }
    cb(null, true);
  },
});

function generatePasscode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = 'NS26-';
  for (let i = 0; i < 6; i++) {
    out += chars[crypto.randomInt(0, chars.length)];
  }
  return out;
}

function generateQrToken(): string {
  return crypto.randomBytes(8).toString('hex');
}

function generateTvToken(): string {
  return `tv_${crypto.randomBytes(12).toString('hex')}`;
}

async function ensureCompetitionTvToken(comp: {
  id: number;
  tvToken?: string | null;
}): Promise<string> {
  if (comp.tvToken) return comp.tvToken;
  const fresh = generateTvToken();
  await db
    .update(competitions)
    .set({ tvToken: fresh })
    .where(eq(competitions.id, comp.id));
  return fresh;
}

function getNextParticipantCode(existingCodes: (string | null)[]): string {
  const used = new Set(existingCodes.filter(Boolean).map((c) => c!.toUpperCase()));
  const alpha = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  for (let i = 0; i < alpha.length; i++) {
    if (!used.has(alpha[i])) return alpha[i];
  }
  for (let i = 0; i < alpha.length; i++) {
    for (let j = 0; j < alpha.length; j++) {
      const code = `${alpha[i]}${alpha[j]}`;
      if (!used.has(code)) return code;
    }
  }
  return `P${used.size + 1}`;
}

function sanitizeCompetition<T extends Record<string, unknown>>(comp: T) {
  const {
    considerSpeed: _cs,
    speedBonusMethod: _sbm,
    speedBonusFixedPoints: _sbf,
    speedBonusCapPercent: _sbc,
    ...rest
  } = comp;
  return rest;
}

function isSnapshotLegacySpeedBonus(snap: {
  tieBreakerMethod: string;
  summaryJson: Record<string, unknown> | null;
  rankingsJson: unknown;
}): boolean {
  const summary = (snap.summaryJson || {}) as Record<string, unknown>;
  if (summary.scoringModel === 'original_marks_only') return false;
  if (summary.considerSpeed === true) return true;
  if (snap.tieBreakerMethod === 'speed_bonus') return true;
  if (Array.isArray(snap.rankingsJson)) {
    return snap.rankingsJson.some(
      (r) =>
        typeof r === 'object' &&
        r !== null &&
        Number((r as Record<string, unknown>).speedBonus || 0) > 0,
    );
  }
  return false;
}

async function recalculateOriginalMarksScores(competitionId: number): Promise<number> {
  const [qRows, ansRows] = await Promise.all([
    db.select().from(questions).where(eq(questions.competitionId, competitionId)),
    db.select().from(answers).where(eq(answers.competitionId, competitionId)),
  ]);
  const qById = new Map(qRows.map((q) => [q.id, q]));
  let updatedCount = 0;

  for (const row of ansRows) {
    const q = qById.get(row.questionId);
    if (!q) continue;

    // Preserve completed manual evaluations while keeping originalMarks synced
    if (
      row.evaluationMethod === 'manual' &&
      (row.evaluationStatus === 'manual_full' ||
        row.evaluationStatus === 'manual_partial' ||
        row.evaluationStatus === 'manual_rejected' ||
        row.evaluationStatus === 'pending_manual')
    ) {
      const orig = Number(Math.max(0, Number(q.originalMarks) || 0).toFixed(2));
      let nextTotal = row.totalMarks;
      let nextIsCorrect = row.isCorrect;
      if (row.evaluationStatus === 'manual_full') {
        nextTotal = orig;
        nextIsCorrect = true;
      } else if (row.evaluationStatus === 'manual_partial') {
        nextTotal = Number(Math.min(orig, Math.max(0, Number(row.totalMarks) || 0)).toFixed(2));
        nextIsCorrect = false;
      } else {
        nextTotal = 0;
        nextIsCorrect = false;
      }

      if (
        row.originalMarks !== orig ||
        row.totalMarks !== nextTotal ||
        row.knowledgeMarks !== nextTotal ||
        row.isCorrect !== nextIsCorrect ||
        row.maxSpeedBonus !== 0 ||
        row.speedBonus !== 0
      ) {
        await db
          .update(answers)
          .set({
            isCorrect: nextIsCorrect,
            originalMarks: orig,
            knowledgeMarks: nextTotal,
            maxSpeedBonus: 0,
            speedBonus: 0,
            totalMarks: nextTotal,
          })
          .where(eq(answers.id, row.id));
        updatedCount += 1;
      }
      continue;
    }

    const isTyped = isTypedAnswerQuestion(q.questionType, q.contentJson || {});
    if (isTyped) {
      const typedEval = evaluateTypedAnswer(
        q.contentJson || {},
        q.correctAnswerJson,
        row.answerJson,
      );
      const nextMethod: AnswerEvaluationMethod = typedEval.matched ? 'automatic' : 'manual';
      const nextStatus: AnswerEvaluationStatus = typedEval.matched
        ? 'auto_correct'
        : 'pending_manual';
      const score = calculateQuestionScore({
        isCorrect: typedEval.matched,
        originalMarks: q.originalMarks,
      });
      if (
        row.isCorrect !== typedEval.matched ||
        row.evaluationMethod !== nextMethod ||
        row.evaluationStatus !== nextStatus ||
        row.originalMarks !== score.originalMarks ||
        row.knowledgeMarks !== score.totalMarks ||
        row.maxSpeedBonus !== 0 ||
        row.speedBonus !== 0 ||
        row.totalMarks !== score.totalMarks
      ) {
        await db
          .update(answers)
          .set({
            isCorrect: typedEval.matched,
            evaluationMethod: nextMethod,
            evaluationStatus: nextStatus,
            originalMarks: score.originalMarks,
            knowledgeMarks: score.totalMarks,
            maxSpeedBonus: 0,
            speedBonus: 0,
            totalMarks: score.totalMarks,
          })
          .where(eq(answers.id, row.id));
        updatedCount += 1;
      }
      continue;
    }

    const isCorrect = evaluateAnswer(
      q.questionType as QuestionType,
      q.contentJson || {},
      q.correctAnswerJson,
      row.answerJson,
    );
    const nextStatus: AnswerEvaluationStatus = isCorrect ? 'auto_correct' : 'auto_incorrect';
    const next = calculateQuestionScore({
      isCorrect,
      originalMarks: q.originalMarks,
    });
    if (
      row.isCorrect !== isCorrect ||
      row.evaluationStatus !== nextStatus ||
      row.evaluationMethod !== 'automatic' ||
      row.originalMarks !== next.originalMarks ||
      row.knowledgeMarks !== next.totalMarks ||
      row.maxSpeedBonus !== 0 ||
      row.speedBonus !== 0 ||
      row.totalMarks !== next.totalMarks
    ) {
      await db
        .update(answers)
        .set({
          isCorrect,
          evaluationMethod: 'automatic',
          evaluationStatus: nextStatus,
          originalMarks: next.originalMarks,
          knowledgeMarks: next.totalMarks,
          maxSpeedBonus: 0,
          speedBonus: 0,
          totalMarks: next.totalMarks,
        })
        .where(eq(answers.id, row.id));
      updatedCount += 1;
    }
  }

  return updatedCount;
}

export async function migrateToOriginalMarksScoring(): Promise<void> {
  try {
    await db
      .update(competitions)
      .set({
        considerSpeed: false,
        speedBonusMethod: 'none',
        speedBonusFixedPoints: 0,
        speedBonusCapPercent: 0,
      })
      .where(eq(competitions.considerSpeed, true));

    const [qRows, ansRows] = await Promise.all([
      db.select({ id: questions.id, originalMarks: questions.originalMarks }).from(questions),
      db.select().from(answers),
    ]);
    const qById = new Map(qRows.map((q) => [q.id, q]));

    for (const row of ansRows) {
      const q = qById.get(row.questionId);
      const orig = Number(Math.max(0, Number(q?.originalMarks ?? row.originalMarks ?? 0)).toFixed(2));

      let nextStatus = row.evaluationStatus;
      if (row.evaluationMethod === 'automatic' && !row.isCorrect && nextStatus === 'auto_correct') {
        nextStatus = 'auto_incorrect';
      }

      const expectedTotal =
        row.evaluationMethod === 'manual' && row.evaluationStatus === 'manual_partial'
          ? Number(Math.min(orig, Math.max(0, Number(row.totalMarks) || 0)).toFixed(2))
          : row.isCorrect
            ? orig
            : 0;

      if (
        row.originalMarks !== orig ||
        row.knowledgeMarks !== expectedTotal ||
        row.maxSpeedBonus !== 0 ||
        row.speedBonus !== 0 ||
        row.totalMarks !== expectedTotal ||
        row.evaluationStatus !== nextStatus
      ) {
        await db
          .update(answers)
          .set({
            originalMarks: orig,
            knowledgeMarks: expectedTotal,
            maxSpeedBonus: 0,
            speedBonus: 0,
            totalMarks: expectedTotal,
            evaluationStatus: nextStatus,
          })
          .where(eq(answers.id, row.id));
      }
    }
  } catch (err) {
    console.error('Original marks migration warning:', err);
  }
}

export function createApiRouter(): Router {
  const router = express.Router();
  void ensureDatabaseSchema()
    .then(() => migrateToOriginalMarksScoring())
    .catch((err) => console.error('Startup schema/migration warning:', err));

  // ==================== AUTH ====================

  router.get('/auth/me', requireStaff, async (req: AuthedRequest, res) => {
    try {
      const staff = req.staff!;
      let assignedCompetitionIds: number[] | undefined;
      if (staff.role === 'quizmaster') {
        assignedCompetitionIds = await getAssignedCompetitionIds(staff.id);
      }
      res.json({
        user: {
          ...staff,
          assignedCompetitionIds,
        },
      });
    } catch (err) {
      console.error('Auth me error:', err);
      res.status(500).json({ error: 'Unable to verify session.' });
    }
  });

  router.get('/auth/admin/status', async (_req, res) => {
    try {
      const envConfigured = Boolean(
        (process.env['ADMIN_USERNAME'] || '').trim() &&
          (process.env['ADMIN_PASSWORD'] || '').length > 0,
      );
      if (envConfigured) {
        res.json({ hasAdminAccount: true });
        return;
      }
      await ensureDatabaseSchema();
      const existing = await withDbRetry(() =>
        db.select({ id: adminAccounts.id }).from(adminAccounts).limit(1),
      );
      res.json({ hasAdminAccount: existing.length > 0 });
    } catch (err) {
      console.error('Admin status error:', err);
      res.status(503).json({ error: 'Database is waking up.', hasAdminAccount: true });
    }
  });

  router.post('/auth/admin/setup', async (req, res) => {
    try {
      const envConfigured = Boolean(
        (process.env['ADMIN_USERNAME'] || '').trim() &&
          (process.env['ADMIN_PASSWORD'] || '').length > 0,
      );
      if (envConfigured) {
        res.status(403).json({ error: 'Administrator credentials are already configured.' });
        return;
      }

      const username = String(req.body?.username || '').trim().toLowerCase();
      const password = String(req.body?.password || '');
      if (!username || username.length < 3 || password.length < 6) {
        res.status(400).json({
          error: 'Username (min 3 characters) and password (min 6 characters) are required.',
        });
        return;
      }

      await ensureDatabaseSchema();
      const existing = await withDbRetry(() =>
        db.select({ id: adminAccounts.id }).from(adminAccounts).limit(1),
      );
      if (existing.length > 0) {
        res.status(403).json({ error: 'Administrator account has already been claimed.' });
        return;
      }

      const [created] = await db
        .insert(adminAccounts)
        .values({
          username,
          displayName: 'NOOR SHOW 26 Administrator',
          passwordHash: hashPassword(password),
          isActive: true,
        })
        .returning();

      const token = signAdminToken({
        id: created.id,
        username: created.username,
        displayName: created.displayName,
      });

      res.status(201).json({
        token,
        user: {
          role: 'admin',
          id: created.id,
          uid: `admin:${created.id}`,
          name: created.displayName,
          emailOrUsername: created.username,
        },
      });
    } catch (err) {
      console.error('Admin setup error:', err);
      res.status(500).json({ error: 'Unable to configure administrator account.' });
    }
  });

  router.post('/auth/admin/login', async (req, res) => {
    try {
      const username = String(req.body?.username || '').trim().toLowerCase();
      const password = String(req.body?.password || '');
      if (!username || !password) {
        res.status(400).json({ error: 'Username and password are required.' });
        return;
      }

      const envUser = (process.env['ADMIN_USERNAME'] || '').trim().toLowerCase();
      const envPass = process.env['ADMIN_PASSWORD'] || '';
      if (envUser && envPass) {
        const userMatch =
          username.length === envUser.length &&
          crypto.timingSafeEqual(Buffer.from(username), Buffer.from(envUser));
        const passMatch =
          password.length === envPass.length &&
          crypto.timingSafeEqual(Buffer.from(password), Buffer.from(envPass));
        if (!userMatch || !passMatch) {
          res.status(401).json({ error: 'Invalid administrator username or password.' });
          return;
        }
        const token = signAdminToken({
          id: 0,
          username: envUser,
          displayName: 'NOOR SHOW 26 Administrator',
        });
        res.json({
          token,
          user: {
            role: 'admin',
            id: 0,
            uid: 'admin:env',
            name: 'NOOR SHOW 26 Administrator',
            emailOrUsername: envUser,
          },
        });
        return;
      }

      await ensureDatabaseSchema();
      const rows = await withDbRetry(() =>
        db
          .select()
          .from(adminAccounts)
          .orderBy(asc(adminAccounts.id))
          .limit(1),
      );
      let admin = rows[0];
      if (!admin) {
        if (username.length < 3 || password.length < 6) {
          res.status(400).json({
            error: 'Username (min 3 characters) and password (min 6 characters) are required for initial administrator setup.',
          });
          return;
        }
        const [created] = await withDbRetry(() =>
          db
            .insert(adminAccounts)
            .values({
              username,
              displayName: 'NOOR SHOW 26 Administrator',
              passwordHash: hashPassword(password),
              isActive: true,
            })
            .returning(),
        );
        admin = created;
      } else if (admin.username !== username || !verifyPassword(password, admin.passwordHash)) {
        res.status(401).json({ error: 'Invalid administrator username or password.' });
        return;
      }
      if (!admin.isActive) {
        res.status(403).json({ error: 'This administrator account is disabled.' });
        return;
      }

      const token = signAdminToken({
        id: admin.id,
        username: admin.username,
        displayName: admin.displayName,
      });

      res.json({
        token,
        user: {
          role: 'admin',
          id: admin.id,
          uid: `admin:${admin.id}`,
          name: admin.displayName,
          emailOrUsername: admin.username,
        },
      });
    } catch (err) {
      console.error('Admin login error:', err);
      if (isTransientDbError(err)) {
        res.status(503).json({
          error: 'Database is waking up or temporarily unavailable. Please try signing in again.',
        });
        return;
      }
      res.status(500).json({ error: 'Unable to sign in at this time.' });
    }
  });

  router.post('/auth/quizmaster/login', async (req, res) => {
    try {
      const username = String(req.body?.username || '').trim().toLowerCase();
      const password = String(req.body?.password || '');
      if (!username || !password) {
        res.status(400).json({ error: 'Username and password are required.' });
        return;
      }

      const rows = await withDbRetry(() =>
        db
          .select()
          .from(quizmasters)
          .where(eq(quizmasters.username, username))
          .limit(1),
      );
      const qm = rows[0];
      if (!qm || !verifyPassword(password, qm.passwordHash)) {
        res.status(401).json({ error: 'Invalid username or password.' });
        return;
      }
      if (!qm.isActive) {
        res.status(403).json({ error: 'This Quizmaster account has been deactivated by Admin.' });
        return;
      }

      const token = signQuizmasterToken({ id: qm.id, username: qm.username, name: qm.name });
      const assignedCompetitionIds = await getAssignedCompetitionIds(qm.id);
      res.json({
        token,
        user: {
          role: 'quizmaster',
          id: qm.id,
          name: qm.name,
          emailOrUsername: qm.username,
          assignedCompetitionIds,
        },
      });
    } catch (err) {
      console.error('Quizmaster login error:', err);
      if (isTransientDbError(err)) {
        res.status(503).json({
          error: 'Database is waking up or temporarily unavailable. Please try signing in again.',
        });
        return;
      }
      res.status(500).json({ error: 'Unable to sign in at this time.' });
    }
  });

  // ==================== DASHBOARD STATS ====================

  router.get('/dashboard/stats', requireStaff, async (req: AuthedRequest, res) => {
    try {
      const staff = req.staff!;
      let compRows = await withDbRetry(() => db.select().from(competitions));
      if (staff.role === 'quizmaster') {
        const assigned = await getAssignedCompetitionIds(staff.id);
        compRows = compRows.filter((c) => assigned.includes(c.id));
      }

      const compIds = compRows.map((c) => c.id);
      const [allRegs, allCands, qmRows] = await withDbRetry(() =>
        Promise.all([
          compIds.length > 0
            ? db
                .select()
                .from(registrations)
                .where(inArray(registrations.competitionId, compIds))
            : Promise.resolve([]),
          compIds.length > 0
            ? db
                .select()
                .from(candidates)
                .where(inArray(candidates.competitionId, compIds))
            : Promise.resolve([]),
          staff.role === 'admin' ? db.select().from(quizmasters) : Promise.resolve([]),
        ]),
      );

      const approvedRegs = allRegs.filter((r) => r.requestStatus === 'approved');
      const teamCompIds = new Set(compRows.filter((c) => c.mode === 'team').map((c) => c.id));
      const approvedTeams = approvedRegs.filter((r) => teamCompIds.has(r.competitionId));

      res.json({
        totalCompetitions: compRows.length,
        upcomingCompetitions: compRows.filter((c) => c.status === 'upcoming').length,
        runningCompetitions: compRows.filter((c) => c.status === 'running').length,
        pausedCompetitions: compRows.filter((c) => c.status === 'paused').length,
        completedCompetitions: compRows.filter((c) => c.status === 'completed').length,
        totalRegisteredCandidates: allCands.length,
        totalApprovedParticipants: approvedRegs.length,
        totalRegisteredTeams: approvedTeams.length,
        activeQuizmasters: qmRows.filter((q) => q.isActive).length,
      });
    } catch (err) {
      console.error('Dashboard stats error:', err);
      res.status(500).json({ error: 'Unable to load dashboard statistics.' });
    }
  });

  // ==================== COMPETITIONS ====================

  router.get('/competitions', requireStaff, async (req: AuthedRequest, res) => {
    try {
      const staff = req.staff!;
      let compRows = await withDbRetry(() =>
        db.select().from(competitions).orderBy(desc(competitions.createdAt)),
      );

      if (staff.role === 'quizmaster') {
        const assigned = await getAssignedCompetitionIds(staff.id);
        compRows = compRows.filter((c) => assigned.includes(c.id));
      }

      const compIds = compRows.map((c) => c.id);
      if (compIds.length === 0) {
        res.json({ competitions: [] });
        return;
      }

      const [assignRows, qmRows, candRows, regRows, qRows, snapRows] = await withDbRetry(() =>
        Promise.all([
          db
            .select()
            .from(quizmasterAssignments)
            .where(inArray(quizmasterAssignments.competitionId, compIds)),
          db.select({ id: quizmasters.id, name: quizmasters.name, username: quizmasters.username }).from(quizmasters),
          db.select({ competitionId: candidates.competitionId }).from(candidates).where(inArray(candidates.competitionId, compIds)),
          db
            .select({
              competitionId: registrations.competitionId,
              requestStatus: registrations.requestStatus,
            })
            .from(registrations)
            .where(inArray(registrations.competitionId, compIds)),
          db
            .select({
              competitionId: questions.competitionId,
              isReviewed: questions.isReviewed,
            })
            .from(questions)
            .where(inArray(questions.competitionId, compIds)),
          db
            .select({ competitionId: finalisationSnapshots.competitionId })
            .from(finalisationSnapshots)
            .where(inArray(finalisationSnapshots.competitionId, compIds)),
        ]),
      );

      const qmById = new Map(qmRows.map((q) => [q.id, q]));

      const summaries = compRows.map((c) => {
        const qms = assignRows
          .filter((a) => a.competitionId === c.id)
          .map((a) => qmById.get(a.quizmasterId))
          .filter(Boolean);
        const cRegs = regRows.filter((r) => r.competitionId === c.id);
        const cQs = qRows.filter((q) => q.competitionId === c.id);

        return {
          ...sanitizeCompetition(c),
          assignedQuizmasters: qms,
          candidateCount: candRows.filter((x) => x.competitionId === c.id).length,
          approvedCount: cRegs.filter((r) => r.requestStatus === 'approved').length,
          pendingCount: cRegs.filter(
            (r) =>
              r.requestStatus === 'sent_verified' ||
              r.requestStatus === 'sent_not_verified' ||
              r.requestStatus === 'waiting',
          ).length,
          questionCount: cQs.length,
          reviewedQuestionCount: cQs.filter((q) => q.isReviewed).length,
          snapshotCount: snapRows.filter((s) => s.competitionId === c.id).length,
        };
      });

      res.json({ competitions: summaries });
    } catch (err) {
      console.error('List competitions error:', err);
      res.status(500).json({ error: 'Unable to load competitions.' });
    }
  });

  router.post('/competitions', requireAdmin, async (req: AuthedRequest, res) => {
    try {
      const name = String(req.body?.name || '').trim();
      if (!name) {
        res.status(400).json({ error: 'Competition name is required.' });
        return;
      }
      const description = String(req.body?.description || '').trim();
      const category = String(req.body?.category || 'General').trim();
      const mode = req.body?.mode === 'team' ? 'team' : 'individual';
      const teamSize =
        mode === 'team' ? Math.max(2, Math.min(10, Number(req.body?.teamSize) || 2)) : 1;
      const scheduledAt = req.body?.scheduledAt ? new Date(req.body.scheduledAt) : null;
      const allowDecimalMarks =
        req.body?.allowDecimalMarks !== undefined ? Boolean(req.body.allowDecimalMarks) : true;
      const quizmasterIds: number[] = Array.isArray(req.body?.quizmasterIds)
        ? req.body.quizmasterIds.map(Number).filter((n: number) => Number.isFinite(n) && n > 0)
        : [];

      const passcode = generatePasscode();
      const qrToken = generateQrToken();
      const tvToken = generateTvToken();

      const inserted = await db
        .insert(competitions)
        .values({
          name,
          description,
          category,
          mode,
          teamSize,
          passcode,
          qrToken,
          tvToken,
          status: 'upcoming',
          allowDecimalMarks,
          considerSpeed: false,
          speedBonusMethod: 'none',
          speedBonusFixedPoints: 0,
          speedBonusCapPercent: 0,
          scheduledAt: scheduledAt && !Number.isNaN(scheduledAt.getTime()) ? scheduledAt : null,
        })
        .returning();

      const comp = inserted[0];

      // Initialize live session row
      await db.insert(liveSessions).values({
        competitionId: comp.id,
        phase: 'waiting',
      });

      // Assign quizmasters if provided
      if (quizmasterIds.length > 0) {
        await db
          .insert(quizmasterAssignments)
          .values(quizmasterIds.map((qmId) => ({ quizmasterId: qmId, competitionId: comp.id })))
          .onConflictDoNothing();
      }

      res.status(201).json({ competition: sanitizeCompetition(comp) });
    } catch (err) {
      console.error('Create competition error:', err);
      res.status(500).json({ error: 'Unable to create competition.' });
    }
  });

  router.put('/competitions/:id', requireAdmin, async (req: AuthedRequest, res) => {
    try {
      const compId = Number(req.params.id);
      if (!Number.isFinite(compId)) {
        res.status(400).json({ error: 'Invalid competition ID.' });
        return;
      }

      const existingRows = await db
        .select()
        .from(competitions)
        .where(eq(competitions.id, compId))
        .limit(1);
      const existing = existingRows[0];
      if (!existing) {
        res.status(404).json({ error: 'Competition not found.' });
        return;
      }

      const regCount = await db
        .select({ id: registrations.id })
        .from(registrations)
        .where(eq(registrations.competitionId, compId));

      const mode = req.body?.mode === 'team' ? 'team' : 'individual';
      const teamSize =
        mode === 'team' ? Math.max(2, Math.min(10, Number(req.body?.teamSize) || 2)) : 1;

      if (regCount.length > 0 && (mode !== existing.mode || teamSize !== existing.teamSize)) {
        res.status(400).json({
          error: 'Participation mode and team size cannot be changed after registrations have begun.',
        });
        return;
      }

      const updated = await db
        .update(competitions)
        .set({
          name: String(req.body?.name || existing.name).trim(),
          description: String(req.body?.description ?? existing.description).trim(),
          category: String(req.body?.category ?? existing.category).trim(),
          mode,
          teamSize,
          allowDecimalMarks:
            req.body?.allowDecimalMarks !== undefined
              ? Boolean(req.body.allowDecimalMarks)
              : existing.allowDecimalMarks,
          considerSpeed: false,
          speedBonusMethod: 'none',
          speedBonusFixedPoints: 0,
          speedBonusCapPercent: 0,
          scheduledAt: req.body?.scheduledAt
            ? new Date(req.body.scheduledAt)
            : existing.scheduledAt,
          updatedAt: new Date(),
        })
        .where(eq(competitions.id, compId))
        .returning();

      if (Array.isArray(req.body?.quizmasterIds)) {
        await db
          .delete(quizmasterAssignments)
          .where(eq(quizmasterAssignments.competitionId, compId));
        const qmIds = req.body.quizmasterIds
          .map(Number)
          .filter((n: number) => Number.isFinite(n) && n > 0);
        if (qmIds.length > 0) {
          await db
            .insert(quizmasterAssignments)
            .values(qmIds.map((qmId: number) => ({ quizmasterId: qmId, competitionId: compId })))
            .onConflictDoNothing();
        }
      }

      res.json({ competition: sanitizeCompetition(updated[0]) });
    } catch (err) {
      console.error('Update competition error:', err);
      res.status(500).json({ error: 'Unable to update competition.' });
    }
  });

  // Quizmaster & Admin Scoring Settings / Original Marks Recalculation endpoint
  router.put(
    '/competitions/:id/scoring-settings',
    requireStaff,
    async (req: AuthedRequest, res) => {
      try {
        const compId = Number(req.params.id);
        if (!(await canAccessCompetition(req.staff!, compId))) {
          res.status(403).json({ error: 'Access denied.' });
          return;
        }

        const existingRows = await db
          .select()
          .from(competitions)
          .where(eq(competitions.id, compId))
          .limit(1);
        const existing = existingRows[0];
        if (!existing) {
          res.status(404).json({ error: 'Competition not found.' });
          return;
        }

        const ansCountRows = await db
          .select({ id: answers.id })
          .from(answers)
          .where(eq(answers.competitionId, compId));

        const hasStartedOrAnswers = existing.status !== 'upcoming' || ansCountRows.length > 0;
        const applyToExistingScores = Boolean(req.body?.applyToExistingScores ?? true);
        const reason = String(req.body?.reason || '').trim() || 'Original marks scoring verification';

        const allowDecimalMarks =
          req.body?.allowDecimalMarks !== undefined
            ? Boolean(req.body.allowDecimalMarks)
            : existing.allowDecimalMarks;

        const updated = await db
          .update(competitions)
          .set({
            allowDecimalMarks,
            considerSpeed: false,
            speedBonusMethod: 'none',
            speedBonusFixedPoints: 0,
            speedBonusCapPercent: 0,
            updatedAt: new Date(),
          })
          .where(eq(competitions.id, compId))
          .returning();

        let affectedAnswersCount = 0;
        if (hasStartedOrAnswers && applyToExistingScores) {
          affectedAnswersCount = await recalculateOriginalMarksScores(compId);
          wsHub.broadcastToStaff(compId, {
            type: 'answers:recalculated',
            competitionId: compId,
          });
          void wsHub.broadcastTvScoreboard(compId);
        }

        await db.insert(scoringAuditLogs).values({
          competitionId: compId,
          changedByName: req.staff!.name,
          changedByRole: req.staff!.role,
          actionType: applyToExistingScores ? 'scores_recalculated' : 'config_updated',
          previousConfigJson: { scoringModel: 'original_marks_only' },
          newConfigJson: { scoringModel: 'original_marks_only' },
          recalculatedExistingScores: hasStartedOrAnswers && applyToExistingScores,
          affectedAnswersCount,
          reason,
        });

        wsHub.broadcastToStaff(compId, {
          type: 'scoring:updated',
          competitionId: compId,
        });

        res.json({
          competition: sanitizeCompetition(updated[0]),
          recalculatedExistingScores: hasStartedOrAnswers && applyToExistingScores,
          affectedAnswersCount,
        });
      } catch (err) {
        console.error('Update scoring settings error:', err);
        res.status(500).json({ error: 'Unable to update scoring settings.' });
      }
    },
  );

  router.get(
    '/competitions/:id/scoring-audit',
    requireStaff,
    async (req: AuthedRequest, res) => {
      try {
        const compId = Number(req.params.id);
        if (!(await canAccessCompetition(req.staff!, compId))) {
          res.status(403).json({ error: 'Access denied.' });
          return;
        }
        const logs = await db
          .select()
          .from(scoringAuditLogs)
          .where(eq(scoringAuditLogs.competitionId, compId))
          .orderBy(desc(scoringAuditLogs.createdAt));
        res.json({ logs });
      } catch (err) {
        console.error('Load scoring audit logs error:', err);
        res.status(500).json({ error: 'Unable to load scoring audit trail.' });
      }
    },
  );

  router.delete('/competitions/:id', requireAdmin, async (req, res) => {
    try {
      const compId = Number(req.params.id);
      if (!Number.isFinite(compId)) {
        res.status(400).json({ error: 'Invalid competition ID.' });
        return;
      }
      wsHub.clearTimer(compId);
      await db.delete(competitions).where(eq(competitions.id, compId));
      res.json({ ok: true });
    } catch (err) {
      console.error('Delete competition error:', err);
      res.status(500).json({ error: 'Unable to delete competition.' });
    }
  });

  router.get('/competitions/:id/qr', requireStaff, async (req: AuthedRequest, res) => {
    try {
      const compId = Number(req.params.id);
      if (!(await canAccessCompetition(req.staff!, compId))) {
        res.status(403).json({ error: 'Access denied to this competition.' });
        return;
      }
      const rows = await db
        .select()
        .from(competitions)
        .where(eq(competitions.id, compId))
        .limit(1);
      const comp = rows[0];
      if (!comp) {
        res.status(404).json({ error: 'Competition not found.' });
        return;
      }

      const proto = req.headers['x-forwarded-proto'] || req.protocol || 'https';
      const host = req.headers['x-forwarded-host'] || req.get('host');
      const origin = process.env['APP_URL'] || `${proto}://${host}`;
      const joinUrl = `${origin.replace(/\/$/, '')}/join/${comp.qrToken}`;

      const qrDataUrl = await QRCode.toDataURL(joinUrl, {
        width: 480,
        margin: 2,
        color: { dark: '#231F20', light: '#FFFFFF' },
      });

      res.json({
        competitionId: comp.id,
        name: comp.name,
        mode: comp.mode,
        teamSize: comp.teamSize,
        passcode: comp.passcode,
        qrToken: comp.qrToken,
        joinUrl,
        qrDataUrl,
      });
    } catch (err) {
      console.error('QR generation error:', err);
      res.status(500).json({ error: 'Unable to generate QR code.' });
    }
  });

  // ==================== QUIZMASTERS (ADMIN ONLY) ====================

  router.get('/quizmasters', requireAdmin, async (_req, res) => {
    try {
      const [qms, assigns, comps] = await withDbRetry(() =>
        Promise.all([
          db.select().from(quizmasters).orderBy(desc(quizmasters.createdAt)),
          db.select().from(quizmasterAssignments),
          db
            .select({ id: competitions.id, name: competitions.name, status: competitions.status })
            .from(competitions),
        ]),
      );

      const compById = new Map(comps.map((c) => [c.id, c]));
      res.json({
        quizmasters: qms.map((q) => ({
          id: q.id,
          name: q.name,
          username: q.username,
          isActive: q.isActive,
          mustResetPassword: q.mustResetPassword,
          createdAt: q.createdAt,
          assignedCompetitions: assigns
            .filter((a) => a.quizmasterId === q.id)
            .map((a) => compById.get(a.competitionId))
            .filter(Boolean),
        })),
      });
    } catch (err) {
      console.error('List quizmasters error:', err);
      res.status(500).json({ error: 'Unable to load quizmasters.' });
    }
  });

  router.post('/quizmasters', requireAdmin, async (req: AuthedRequest, res) => {
    try {
      const name = String(req.body?.name || '').trim();
      const username = String(req.body?.username || '').trim().toLowerCase();
      const password = String(req.body?.password || '').trim();
      const competitionIds: number[] = Array.isArray(req.body?.competitionIds)
        ? req.body.competitionIds.map(Number).filter((n: number) => Number.isFinite(n) && n > 0)
        : [];

      if (!name || !username || password.length < 6) {
        res.status(400).json({
          error: 'Name, username, and a password of at least 6 characters are required.',
        });
        return;
      }

      const inserted = await db
        .insert(quizmasters)
        .values({
          name,
          username,
          passwordHash: hashPassword(password),
          isActive: true,
          mustResetPassword: Boolean(req.body?.mustResetPassword),
          createdByUid: req.staff?.uid || null,
        })
        .returning();

      const qm = inserted[0];
      if (competitionIds.length > 0) {
        await db
          .insert(quizmasterAssignments)
          .values(competitionIds.map((cId) => ({ quizmasterId: qm.id, competitionId: cId })))
          .onConflictDoNothing();
      }

      res.status(201).json({
        quizmaster: {
          id: qm.id,
          name: qm.name,
          username: qm.username,
          isActive: qm.isActive,
        },
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('unique') || msg.includes('duplicate')) {
        res.status(409).json({ error: 'That username is already in use.' });
        return;
      }
      console.error('Create quizmaster error:', err);
      res.status(500).json({ error: 'Unable to create Quizmaster account.' });
    }
  });

  router.put('/quizmasters/:id', requireAdmin, async (req, res) => {
    try {
      const qmId = Number(req.params.id);
      if (!Number.isFinite(qmId)) {
        res.status(400).json({ error: 'Invalid Quizmaster ID.' });
        return;
      }

      const existingRows = await db
        .select()
        .from(quizmasters)
        .where(eq(quizmasters.id, qmId))
        .limit(1);
      const existing = existingRows[0];
      if (!existing) {
        res.status(404).json({ error: 'Quizmaster not found.' });
        return;
      }

      const updateValues: Record<string, unknown> = {
        name: String(req.body?.name ?? existing.name).trim(),
        username: String(req.body?.username ?? existing.username).trim().toLowerCase(),
        isActive:
          typeof req.body?.isActive === 'boolean' ? req.body.isActive : existing.isActive,
        updatedAt: new Date(),
      };

      if (typeof req.body?.newPassword === 'string' && req.body.newPassword.trim().length >= 6) {
        updateValues.passwordHash = hashPassword(req.body.newPassword.trim());
        updateValues.mustResetPassword = true;
      }

      await db.update(quizmasters).set(updateValues).where(eq(quizmasters.id, qmId));

      if (Array.isArray(req.body?.competitionIds)) {
        await db
          .delete(quizmasterAssignments)
          .where(eq(quizmasterAssignments.quizmasterId, qmId));
        const compIds = req.body.competitionIds
          .map(Number)
          .filter((n: number) => Number.isFinite(n) && n > 0);
        if (compIds.length > 0) {
          await db
            .insert(quizmasterAssignments)
            .values(compIds.map((cId: number) => ({ quizmasterId: qmId, competitionId: cId })))
            .onConflictDoNothing();
        }
      }

      res.json({ ok: true });
    } catch (err) {
      console.error('Update quizmaster error:', err);
      res.status(500).json({ error: 'Unable to update Quizmaster account.' });
    }
  });

  router.delete('/quizmasters/:id', requireAdmin, async (req, res) => {
    try {
      const qmId = Number(req.params.id);
      await db.delete(quizmasters).where(eq(quizmasters.id, qmId));
      res.json({ ok: true });
    } catch (err) {
      console.error('Delete quizmaster error:', err);
      res.status(500).json({ error: 'Unable to delete Quizmaster.' });
    }
  });

  // ==================== CANDIDATE DATABASE ====================

  router.get('/templates/candidates/:format', requireStaff, (req, res) => {
    const format = req.params.format === 'csv' ? 'csv' : 'xlsx';
    const sampleData = [
      { 'Admission Number': 'NS26-1001', 'Candidate Name': 'Amina Rahman', 'NOOR SHOW Team': 'Victus' },
      { 'Admission Number': 'NS26-1002', 'Candidate Name': 'Zaid Al-Mansoor', 'NOOR SHOW Team': 'Gladius' },
      { 'Admission Number': 'NS26-1003', 'Candidate Name': 'Fatima Noor', 'NOOR SHOW Team': 'Legion' },
      { 'Admission Number': 'NS26-1004', 'Candidate Name': 'Ibrahim Kareem', 'NOOR SHOW Team': 'Titan' },
    ];
    const ws = XLSX.utils.json_to_sheet(sampleData);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Candidates');

    if (format === 'csv') {
      const csv = XLSX.utils.sheet_to_csv(ws);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="noor-show-26-candidates-template.csv"');
      res.send(csv);
      return;
    }

    const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader('Content-Disposition', 'attachment; filename="noor-show-26-candidates-template.xlsx"');
    res.send(buf);
  });

  router.get('/competitions/:id/candidates', requireStaff, async (req: AuthedRequest, res) => {
    try {
      const compId = Number(req.params.id);
      if (!(await canAccessCompetition(req.staff!, compId))) {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }
      const rows = await db
        .select()
        .from(candidates)
        .where(eq(candidates.competitionId, compId))
        .orderBy(asc(candidates.admissionNumber));
      res.json({ candidates: rows });
    } catch (err) {
      console.error('Get candidates error:', err);
      res.status(500).json({ error: 'Unable to load candidate list.' });
    }
  });

  router.post('/competitions/:id/candidates', requireStaff, async (req: AuthedRequest, res) => {
    try {
      const compId = Number(req.params.id);
      if (!(await canAccessCompetition(req.staff!, compId))) {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }

      const admissionNumber = String(req.body?.admissionNumber || '').trim().toUpperCase();
      const candidateName = String(req.body?.candidateName || '').trim();
      const noorShowTeam = String(req.body?.noorShowTeam || '').trim();

      if (!admissionNumber || !candidateName) {
        res.status(400).json({ error: 'Admission Number and Candidate Name are required.' });
        return;
      }
      if (!(NOOR_SHOW_TEAMS as readonly string[]).includes(noorShowTeam)) {
        res.status(400).json({
          error: `NOOR SHOW Team must be one of: ${NOOR_SHOW_TEAMS.join(', ')}.`,
        });
        return;
      }

      const inserted = await db
        .insert(candidates)
        .values({ competitionId: compId, admissionNumber, candidateName, noorShowTeam })
        .returning();

      res.status(201).json({ candidate: inserted[0] });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('unique') || msg.includes('duplicate')) {
        res.status(409).json({
          error: 'A candidate with that Admission Number already exists in this competition.',
        });
        return;
      }
      console.error('Add candidate error:', err);
      res.status(500).json({ error: 'Unable to add candidate.' });
    }
  });

  router.put(
    '/competitions/:id/candidates/:candId',
    requireStaff,
    async (req: AuthedRequest, res) => {
      try {
        const compId = Number(req.params.id);
        const candId = Number(req.params.candId);
        if (!(await canAccessCompetition(req.staff!, compId))) {
          res.status(403).json({ error: 'Access denied.' });
          return;
        }
        const admissionNumber = String(req.body?.admissionNumber || '').trim().toUpperCase();
        const candidateName = String(req.body?.candidateName || '').trim();
        const noorShowTeam = String(req.body?.noorShowTeam || '').trim();

        if (!admissionNumber || !candidateName) {
          res.status(400).json({ error: 'Admission Number and Candidate Name are required.' });
          return;
        }
        if (!(NOOR_SHOW_TEAMS as readonly string[]).includes(noorShowTeam)) {
          res.status(400).json({ error: 'Invalid NOOR SHOW Team.' });
          return;
        }

        const updated = await db
          .update(candidates)
          .set({ admissionNumber, candidateName, noorShowTeam })
          .where(and(eq(candidates.id, candId), eq(candidates.competitionId, compId)))
          .returning();

        res.json({ candidate: updated[0] });
      } catch (err) {
        console.error('Update candidate error:', err);
        res.status(500).json({ error: 'Unable to update candidate.' });
      }
    },
  );

  router.delete(
    '/competitions/:id/candidates/:candId',
    requireStaff,
    async (req: AuthedRequest, res) => {
      try {
        const compId = Number(req.params.id);
        const candId = Number(req.params.candId);
        if (!(await canAccessCompetition(req.staff!, compId))) {
          res.status(403).json({ error: 'Access denied.' });
          return;
        }
        await db
          .delete(candidates)
          .where(and(eq(candidates.id, candId), eq(candidates.competitionId, compId)));
        res.json({ ok: true });
      } catch (err) {
        console.error('Delete candidate error:', err);
        res.status(500).json({ error: 'Unable to delete candidate.' });
      }
    },
  );

  router.post(
    '/competitions/:id/candidates/bulk',
    requireStaff,
    async (req: AuthedRequest, res) => {
      try {
        const compId = Number(req.params.id);
        if (!(await canAccessCompetition(req.staff!, compId))) {
          res.status(403).json({ error: 'Access denied.' });
          return;
        }

        const records: Array<{
          admissionNumber: string;
          candidateName: string;
          noorShowTeam: string;
        }> = Array.isArray(req.body?.records) ? req.body.records : [];

        if (records.length === 0) {
          res.status(400).json({ error: 'No candidate records provided.' });
          return;
        }

        const existingRows = await db
          .select({ admissionNumber: candidates.admissionNumber })
          .from(candidates)
          .where(eq(candidates.competitionId, compId));
        const existingSet = new Set(existingRows.map((r) => r.admissionNumber.toUpperCase()));

        const seenInBatch = new Set<string>();
        const errors: Array<{ rowIndex: number; message: string }> = [];
        const validToInsert: Array<{
          competitionId: number;
          admissionNumber: string;
          candidateName: string;
          noorShowTeam: string;
        }> = [];

        records.forEach((rec, i) => {
          const adm = String(rec.admissionNumber || '').trim().toUpperCase();
          const name = String(rec.candidateName || '').trim();
          const team = String(rec.noorShowTeam || '').trim();
          const rowErrors: string[] = [];

          if (!adm) rowErrors.push('Missing Admission Number');
          if (!name) rowErrors.push('Missing Candidate Name');
          if (!(NOOR_SHOW_TEAMS as readonly string[]).includes(team)) {
            rowErrors.push(`Invalid NOOR SHOW Team "${team}"`);
          }
          if (adm && existingSet.has(adm)) {
            rowErrors.push(`Admission Number "${adm}" already exists in this competition`);
          }
          if (adm && seenInBatch.has(adm)) {
            rowErrors.push(`Duplicate Admission Number "${adm}" within import file`);
          }

          if (rowErrors.length > 0) {
            errors.push({ rowIndex: i, message: rowErrors.join('; ') });
          } else {
            seenInBatch.add(adm);
            validToInsert.push({
              competitionId: compId,
              admissionNumber: adm,
              candidateName: name,
              noorShowTeam: team,
            });
          }
        });

        if (errors.length > 0) {
          res.status(400).json({
            error: 'Validation failed. Please fix all highlighted errors before saving.',
            errors,
          });
          return;
        }

        const inserted = await db.insert(candidates).values(validToInsert).returning();
        res.status(201).json({ importedCount: inserted.length, candidates: inserted });
      } catch (err) {
        console.error('Bulk candidates error:', err);
        res.status(500).json({ error: 'Unable to save imported candidates.' });
      }
    },
  );

  // ==================== CANDIDATE JOINING & REGISTRATION ====================

  router.get('/join/:qrToken', async (req, res) => {
    try {
      const qrToken = String(req.params.qrToken || '').trim();
      const rows = await db
        .select({
          id: competitions.id,
          name: competitions.name,
          description: competitions.description,
          category: competitions.category,
          mode: competitions.mode,
          teamSize: competitions.teamSize,
          status: competitions.status,
          qrToken: competitions.qrToken,
        })
        .from(competitions)
        .where(eq(competitions.qrToken, qrToken))
        .limit(1);

      if (!rows[0]) {
        res.status(404).json({ error: 'Competition link not found.' });
        return;
      }
      res.json({ competition: rows[0] });
    } catch (err) {
      console.error('Join lookup error:', err);
      res.status(500).json({ error: 'Unable to locate competition.' });
    }
  });

  router.post('/join/:qrToken/verify-passcode', async (req, res) => {
    try {
      const qrToken = String(req.params.qrToken || '').trim();
      const passcode = String(req.body?.passcode || '').trim().toUpperCase();

      const rows = await db
        .select()
        .from(competitions)
        .where(eq(competitions.qrToken, qrToken))
        .limit(1);
      const comp = rows[0];
      if (!comp) {
        res.status(404).json({ error: 'Competition not found.' });
        return;
      }
      if (comp.passcode.toUpperCase() !== passcode) {
        res.status(401).json({ error: 'Incorrect competition passcode. Please try again.' });
        return;
      }

      res.json({
        verified: true,
        competition: {
          id: comp.id,
          name: comp.name,
          description: comp.description,
          mode: comp.mode,
          teamSize: comp.teamSize,
          status: comp.status,
        },
      });
    } catch (err) {
      console.error('Verify passcode error:', err);
      res.status(500).json({ error: 'Unable to verify passcode.' });
    }
  });

  router.post('/join/by-passcode', async (req, res) => {
    try {
      const passcode = String(req.body?.passcode || '').trim().toUpperCase();
      const rows = await db
        .select({
          id: competitions.id,
          name: competitions.name,
          description: competitions.description,
          category: competitions.category,
          mode: competitions.mode,
          teamSize: competitions.teamSize,
          status: competitions.status,
          qrToken: competitions.qrToken,
        })
        .from(competitions)
        .where(eq(competitions.passcode, passcode))
        .limit(1);

      if (!rows[0]) {
        res.status(404).json({ error: 'No competition matches that passcode.' });
        return;
      }
      res.json({ competition: rows[0] });
    } catch (err) {
      console.error('Passcode lookup error:', err);
      res.status(500).json({ error: 'Unable to verify passcode.' });
    }
  });

  router.post('/join/:qrToken/request', async (req, res) => {
    try {
      const qrToken = String(req.params.qrToken || '').trim();
      const passcode = String(req.body?.passcode || '').trim().toUpperCase();
      const rawNumbers: string[] = Array.isArray(req.body?.admissionNumbers)
        ? req.body.admissionNumbers.map((s: unknown) => String(s || '').trim().toUpperCase())
        : [];

      const compRows = await db
        .select()
        .from(competitions)
        .where(eq(competitions.qrToken, qrToken))
        .limit(1);
      const comp = compRows[0];
      if (!comp) {
        res.status(404).json({ error: 'Competition not found.' });
        return;
      }
      if (comp.passcode.toUpperCase() !== passcode) {
        res.status(401).json({ error: 'Invalid competition passcode.' });
        return;
      }
      if (comp.status === 'completed') {
        res.status(400).json({ error: 'This competition has already been completed.' });
        return;
      }

      const requiredCount = comp.mode === 'team' ? comp.teamSize : 1;
      const nonEmpty = rawNumbers.filter(Boolean);
      if (nonEmpty.length !== requiredCount) {
        res.status(400).json({
          error:
            comp.mode === 'team'
              ? `Please enter exactly ${requiredCount} admission numbers for your team.`
              : 'Please enter your admission number.',
        });
        return;
      }

      // Check duplicate within same team submission
      if (new Set(nonEmpty).size !== nonEmpty.length) {
        res.status(400).json({ error: 'Duplicate admission numbers within the same team are not allowed.' });
        return;
      }

      // Fetch official candidates for this competition
      const compCandidates = await db
        .select()
        .from(candidates)
        .where(eq(candidates.competitionId, comp.id));
      const candByAdm = new Map(compCandidates.map((c) => [c.admissionNumber.toUpperCase(), c]));

      // Check existing approved registrations to prevent double registration
      const existingRegs = await db
        .select()
        .from(registrations)
        .where(eq(registrations.competitionId, comp.id));
      const approvedAdms = new Set<string>();
      for (const r of existingRegs) {
        if (r.requestStatus === 'approved') {
          for (const m of r.membersJson || []) {
            approvedAdms.add(m.admissionNumber.toUpperCase());
          }
        }
      }

      const members: RegistrationMember[] = nonEmpty.map((adm) => {
        const match = candByAdm.get(adm);
        if (!match) {
          return {
            admissionNumber: adm,
            candidateName: null,
            noorShowTeam: null,
            verified: false,
            error: 'Admission number not found in this competition list',
          };
        }
        if (approvedAdms.has(adm)) {
          return {
            admissionNumber: adm,
            candidateName: match.candidateName,
            noorShowTeam: match.noorShowTeam,
            verified: false,
            error: 'Already approved in another registration',
          };
        }
        return {
          admissionNumber: match.admissionNumber,
          candidateName: match.candidateName,
          noorShowTeam: match.noorShowTeam,
          verified: true,
        };
      });

      const allVerified = members.every((m) => m.verified);
      const requestStatus = allVerified ? 'sent_verified' : 'sent_not_verified';
      const sessionToken = crypto.randomBytes(24).toString('hex');

      const inserted = await db
        .insert(registrations)
        .values({
          competitionId: comp.id,
          sessionToken,
          membersJson: members,
          requestStatus,
        })
        .returning();

      const reg = inserted[0];

      // Notify Quizmaster & Admin in real time!
      wsHub.broadcastToStaff(comp.id, {
        type: 'registration:created',
        registration: {
          id: reg.id,
          competitionId: reg.competitionId,
          membersJson: reg.membersJson,
          requestStatus: reg.requestStatus,
          participantCode: reg.participantCode,
          isLocked: reg.isLocked,
          createdAt: reg.createdAt,
        },
      });

      res.status(201).json({
        sessionToken,
        registration: {
          id: reg.id,
          competitionId: reg.competitionId,
          membersJson: reg.membersJson,
          requestStatus: reg.requestStatus,
          participantCode: reg.participantCode,
          isLocked: reg.isLocked,
        },
        allVerified,
      });
    } catch (err) {
      console.error('Submit joining request error:', err);
      res.status(500).json({ error: 'Unable to submit joining request.' });
    }
  });

  // Candidate active session state
  router.get('/candidate/session', async (req, res) => {
    try {
      const token = String(req.headers['x-candidate-token'] || req.query.token || '').trim();
      if (!token) {
        res.status(401).json({ error: 'Candidate session token missing.' });
        return;
      }

      const regRows = await db
        .select()
        .from(registrations)
        .where(eq(registrations.sessionToken, token))
        .limit(1);
      const reg = regRows[0];
      if (!reg) {
        res.status(404).json({ error: 'Registration session not found.' });
        return;
      }

      const compRows = await db
        .select()
        .from(competitions)
        .where(eq(competitions.id, reg.competitionId))
        .limit(1);
      const comp = compRows[0];

      const sessRows = await db
        .select()
        .from(liveSessions)
        .where(eq(liveSessions.competitionId, reg.competitionId))
        .limit(1);
      const sess = sessRows[0];

      let currentQuestion: Record<string, unknown> | null = null;
      let existingAnswer: unknown = null;
      let questionNumber = 0;
      let totalQuestions = 0;
      if (sess?.currentQuestionId) {
        const allQRows = await db
          .select()
          .from(questions)
          .where(eq(questions.competitionId, reg.competitionId))
          .orderBy(asc(questions.orderIndex), asc(questions.id));
        const regularQuestions = allQRows.filter((q) => !q.isTieBreaker);
        totalQuestions = regularQuestions.length || allQRows.length;
        const foundQ = allQRows.find((q) => q.id === sess.currentQuestionId);
        if (foundQ) {
          const regIdx = regularQuestions.findIndex((q) => q.id === foundQ.id);
          questionNumber = regIdx >= 0 ? regIdx + 1 : allQRows.findIndex((q) => q.id === foundQ.id) + 1;
          const isRevealed = sess.phase === 'answer_revealed';
          // Strip correctAnswerJson & explanation until Quizmaster clicks Show Answer!
          currentQuestion = {
            id: foundQ.id,
            competitionId: foundQ.competitionId,
            orderIndex: foundQ.orderIndex,
            questionType: foundQ.questionType,
            questionText: foundQ.questionText,
            contentJson: foundQ.contentJson,
            timeLimitSec: foundQ.timeLimitSec,
            originalMarks: foundQ.originalMarks,
            mediaUrl: foundQ.mediaUrl,
            mediaType: foundQ.mediaType,
            isTieBreaker: foundQ.isTieBreaker,
            ...(isRevealed
              ? {
                  correctAnswerJson: foundQ.correctAnswerJson,
                  explanation: foundQ.explanation,
                }
              : {}),
          };
          const ansRows = await db
            .select()
            .from(answers)
            .where(
              and(
                eq(answers.registrationId, reg.id),
                eq(answers.questionId, foundQ.id),
              ),
            )
            .limit(1);
          if (ansRows[0]) {
            existingAnswer = {
              questionId: ansRows[0].questionId,
              answerJson: ansRows[0].answerJson,
              submittedAt: ansRows[0].submittedAt,
              ...(sess.phase === 'answer_revealed'
                ? {
                    isCorrect: ansRows[0].isCorrect,
                    evaluationMethod: ansRows[0].evaluationMethod,
                    evaluationStatus: ansRows[0].evaluationStatus,
                    originalMarks: ansRows[0].originalMarks,
                    totalMarks: ansRows[0].totalMarks,
                  }
                : {}),
            };
          }
        }
      }

      const progress = await wsHub.getSubmissionProgress(
        reg.competitionId,
        sess?.currentQuestionId || null,
        sess?.tieBreakerParticipantIdsJson ?? null,
      );

      res.json({
        competition: {
          id: comp.id,
          name: comp.name,
          mode: comp.mode,
          teamSize: comp.teamSize,
          status: comp.status,
        },
        registration: {
          id: reg.id,
          competitionId: reg.competitionId,
          membersJson: reg.membersJson,
          requestStatus: reg.requestStatus,
          participantCode: reg.participantCode,
          isLocked: reg.isLocked,
          lockReason: reg.lockReason,
        },
        session: {
          competitionId: reg.competitionId,
          status: comp.status,
          phase: sess?.phase || 'waiting',
          presentationMode: resolveBasePresentationMode(comp.status, sess?.phase || 'waiting'),
          currentQuestionId: sess?.currentQuestionId || null,
          currentQuestion,
          questionNumber,
          totalQuestions,
          questionStartedAt: sess?.questionStartedAt ? sess.questionStartedAt.toISOString() : null,
          questionDurationMs: sess?.questionDurationMs ?? 30000,
          pausedRemainingMs: sess?.pausedRemainingMs ?? null,
          tieBreakerParticipantIds: sess?.tieBreakerParticipantIdsJson ?? null,
          answeredCount: progress.answeredCount,
          eligibleCount: progress.eligibleCount,
          allParticipantsAnswered: progress.allParticipantsAnswered,
          serverNow: Date.now(),
        },
        existingAnswer,
      });
    } catch (err) {
      console.error('Candidate session error:', err);
      res.status(500).json({ error: 'Unable to fetch candidate session.' });
    }
  });

  // Read-only TV / Projector presentation endpoint (no staff auth, no personal info, no scores/scoreboard)
  router.get('/tv/:tvToken', async (req, res) => {
    try {
      const tvToken = String(req.params.tvToken || '').trim();
      if (!tvToken) {
        res.status(400).json({ error: 'Invalid TV display link.' });
        return;
      }

      const compRows = await db
        .select()
        .from(competitions)
        .where(eq(competitions.tvToken, tvToken))
        .limit(1);
      const comp = compRows[0];
      if (!comp) {
        res.status(404).json({ error: 'TV display link not found or expired.' });
        return;
      }

      const [sessRows, allQRows, approvedRegs, allCompAnswers] = await Promise.all([
        db
          .select()
          .from(liveSessions)
          .where(eq(liveSessions.competitionId, comp.id))
          .limit(1),
        db
          .select()
          .from(questions)
          .where(eq(questions.competitionId, comp.id))
          .orderBy(asc(questions.orderIndex), asc(questions.id)),
        db
          .select({
            id: registrations.id,
            participantCode: registrations.participantCode,
          })
          .from(registrations)
          .where(
            and(
              eq(registrations.competitionId, comp.id),
              eq(registrations.requestStatus, 'approved'),
            ),
          ),
        db
          .select({
            registrationId: answers.registrationId,
            questionId: answers.questionId,
            totalMarks: answers.totalMarks,
          })
          .from(answers)
          .where(eq(answers.competitionId, comp.id)),
      ]);

      const sess = sessRows[0];
      const reviewedRegularQuestions = allQRows.filter((q) => !q.isTieBreaker && q.isReviewed);
      const unreviewedQuestionCount = allQRows.filter((q) => !q.isTieBreaker && !q.isReviewed).length;
      const totalQuestions = reviewedRegularQuestions.length;

      let currentQuestion: Record<string, unknown> | null = null;
      let questionNumber = 0;
      let isLastReviewedRegular = false;
      let answeredRegistrationIds: number[] = [];

      if (sess?.currentQuestionId) {
        const foundQ = allQRows.find((q) => q.id === sess.currentQuestionId);
        if (foundQ) {
          if (!foundQ.isTieBreaker) {
            const regIdx = reviewedRegularQuestions.findIndex((q) => q.id === foundQ.id);
            questionNumber = regIdx >= 0 ? regIdx + 1 : 0;
            isLastReviewedRegular =
              regIdx >= 0 && regIdx === reviewedRegularQuestions.length - 1;
          } else {
            questionNumber = reviewedRegularQuestions.length;
          }
          const isRevealed = sess.phase === 'answer_revealed';
          currentQuestion = {
            id: foundQ.id,
            competitionId: foundQ.competitionId,
            orderIndex: foundQ.orderIndex,
            questionType: foundQ.questionType,
            questionText: foundQ.questionText,
            contentJson: foundQ.contentJson,
            timeLimitSec: foundQ.timeLimitSec,
            originalMarks: foundQ.originalMarks,
            mediaUrl: foundQ.mediaUrl,
            mediaType: foundQ.mediaType,
            isTieBreaker: foundQ.isTieBreaker,
            ...(isRevealed
              ? {
                  correctAnswerJson: foundQ.correctAnswerJson,
                  explanation: foundQ.explanation,
                }
              : {}),
          };

          answeredRegistrationIds = allCompAnswers
            .filter((a) => a.questionId === foundQ.id)
            .map((a) => a.registrationId);
        }
      }

      const sortedParticipants = approvedRegs
        .map((p) => ({
          id: p.id,
          participantCode: p.participantCode || '—',
        }))
        .sort((a, b) =>
          a.participantCode.localeCompare(b.participantCode, undefined, {
            numeric: true,
            sensitivity: 'base',
          }),
        );

      const tvScoreboard = buildAscendingTvScoreboard(approvedRegs, allCompAnswers);
      const presentationMode = resolveEffectivePresentationMode(
        comp.status,
        sess?.phase || 'waiting',
        sess?.presentationMode,
      );

      const restrictedTbSet =
        Array.isArray(sess?.tieBreakerParticipantIdsJson) &&
        sess!.tieBreakerParticipantIdsJson!.length > 0
          ? new Set(sess!.tieBreakerParticipantIdsJson!)
          : null;
      const eligibleApprovedIds = new Set(
        approvedRegs.filter((r) => !restrictedTbSet || restrictedTbSet.has(r.id)).map((r) => r.id),
      );
      const answeredEligibleSet = new Set(
        answeredRegistrationIds.filter((id) => eligibleApprovedIds.has(id)),
      );
      const tvEligibleCount = eligibleApprovedIds.size;
      const tvAnsweredCount = answeredEligibleSet.size;
      const phase = sess?.phase || 'waiting';
      const questionsCompleted = Boolean(
        phase === 'answer_revealed' && isLastReviewedRegular && totalQuestions > 0,
      );

      res.json({
        competition: {
          id: comp.id,
          name: comp.name,
          description: comp.description,
          category: comp.category,
          mode: comp.mode,
          teamSize: comp.teamSize,
          status: comp.status,
        },
        session: {
          competitionId: comp.id,
          status: comp.status,
          phase,
          presentationMode,
          tvScoreboard,
          currentQuestionId: sess?.currentQuestionId || null,
          currentQuestion,
          questionNumber,
          totalQuestions,
          questionsCompleted,
          unreviewedQuestionCount,
          questionStartedAt: sess?.questionStartedAt ? sess.questionStartedAt.toISOString() : null,
          questionDurationMs: sess?.questionDurationMs ?? 30000,
          pausedRemainingMs: sess?.pausedRemainingMs ?? null,
          tieBreakerParticipantIds: sess?.tieBreakerParticipantIdsJson ?? null,
          answeredCount: tvAnsweredCount,
          eligibleCount: tvEligibleCount,
          allParticipantsAnswered: tvEligibleCount > 0 && tvAnsweredCount >= tvEligibleCount,
          serverNow: Date.now(),
        },
        participants: sortedParticipants,
        answeredRegistrationIds,
      });
    } catch (err) {
      console.error('TV display fetch error:', err);
      res.status(500).json({ error: 'Unable to load TV display.' });
    }
  });

  // Candidate submits an answer
  router.post('/candidate/answer', async (req, res) => {
    try {
      const token = String(req.headers['x-candidate-token'] || '').trim();
      const questionId = Number(req.body?.questionId);
      const submittedAnswer = req.body?.answer;

      if (!token || !Number.isFinite(questionId)) {
        res.status(400).json({ error: 'Invalid submission payload.' });
        return;
      }

      const regRows = await db
        .select()
        .from(registrations)
        .where(eq(registrations.sessionToken, token))
        .limit(1);
      const reg = regRows[0];
      if (!reg || reg.requestStatus !== 'approved') {
        res.status(403).json({ error: 'You are not an approved participant.' });
        return;
      }
      if (reg.isLocked) {
        res.status(423).json({ error: 'Your quiz interaction is currently locked pending Quizmaster review.' });
        return;
      }

      const [compRows, sessRows, qRows] = await Promise.all([
        db.select().from(competitions).where(eq(competitions.id, reg.competitionId)).limit(1),
        db.select().from(liveSessions).where(eq(liveSessions.competitionId, reg.competitionId)).limit(1),
        db.select().from(questions).where(eq(questions.id, questionId)).limit(1),
      ]);
      const comp = compRows[0];
      const sess = sessRows[0];
      const q = qRows[0];

      if (!comp || !sess || !q || q.competitionId !== comp.id) {
        res.status(404).json({ error: 'Question not found.' });
        return;
      }
      if (sess.phase !== 'question_open' || sess.currentQuestionId !== questionId) {
        res.status(400).json({ error: 'This question is no longer open for submissions.' });
        return;
      }

      // If tie-breaker targets specific participants, verify eligibility
      if (
        Array.isArray(sess.tieBreakerParticipantIdsJson) &&
        sess.tieBreakerParticipantIdsJson.length > 0 &&
        !sess.tieBreakerParticipantIdsJson.includes(reg.id)
      ) {
        res.status(403).json({ error: 'This tie-breaker question is restricted to tied finalists.' });
        return;
      }

      const now = Date.now();
      const startedAt = sess.questionStartedAt ? sess.questionStartedAt.getTime() : now;
      const durationMs = sess.questionDurationMs || q.timeLimitSec * 1000;
      const elapsedMs = Math.max(0, now - startedAt);
      if (elapsedMs > durationMs + 1500) {
        res.status(400).json({ error: 'Time limit has expired for this question.' });
        return;
      }

      const isTyped = isTypedAnswerQuestion(q.questionType, q.contentJson || {});
      let isCorrect = false;
      let evaluationMethod: AnswerEvaluationMethod = 'automatic';
      let evaluationStatus: AnswerEvaluationStatus = 'auto_incorrect';

      if (isTyped) {
        const typedEval = evaluateTypedAnswer(
          q.contentJson || {},
          q.correctAnswerJson,
          submittedAnswer,
        );
        if (typedEval.matched) {
          isCorrect = true;
          evaluationMethod = 'automatic';
          evaluationStatus = 'auto_correct';
        } else {
          isCorrect = false;
          evaluationMethod = 'manual';
          evaluationStatus = 'pending_manual';
        }
      } else {
        isCorrect = evaluateAnswer(
          q.questionType as QuestionType,
          q.contentJson || {},
          q.correctAnswerJson,
          submittedAnswer,
        );
        evaluationMethod = 'automatic';
        evaluationStatus = isCorrect ? 'auto_correct' : 'auto_incorrect';
      }

      const clampedElapsedMs = Math.min(elapsedMs, durationMs);
      const score = calculateQuestionScore({
        isCorrect,
        originalMarks: q.originalMarks,
      });

      const inserted = await db
        .insert(answers)
        .values({
          competitionId: comp.id,
          registrationId: reg.id,
          questionId: q.id,
          answerJson: submittedAnswer,
          isCorrect,
          elapsedMs: clampedElapsedMs,
          originalMarks: score.originalMarks,
          knowledgeMarks: score.totalMarks,
          maxSpeedBonus: 0,
          speedBonus: 0,
          totalMarks: score.totalMarks,
          evaluationMethod,
          evaluationStatus,
        })
        .onConflictDoNothing()
        .returning();

      if (inserted.length === 0) {
        res.status(409).json({ error: 'You have already submitted an answer for this question.' });
        return;
      }

      const saved = inserted[0];

      // Broadcast to Quizmaster & Admin Live Control Deck immediately!
      wsHub.broadcastToStaff(comp.id, {
        type: 'answer:submitted',
        answer: {
          id: saved.id,
          registrationId: reg.id,
          participantCode: reg.participantCode || '—',
          members: reg.membersJson,
          questionId: q.id,
          answerJson: saved.answerJson,
          isCorrect: saved.isCorrect,
          elapsedMs: saved.elapsedMs,
          originalMarks: saved.originalMarks,
          totalMarks: saved.totalMarks,
          evaluationMethod: saved.evaluationMethod,
          evaluationStatus: saved.evaluationStatus,
          evaluationHistory: saved.evaluationHistoryJson || [],
          submittedAt: saved.submittedAt,
        },
      });

      // Notify read-only TV displays with registrationId only (no personal info or marks)
      wsHub.broadcastToTv(comp.id, {
        type: 'tv:answer_recorded',
        questionId: q.id,
        registrationId: reg.id,
        serverNow: Date.now(),
      });
      void wsHub.broadcastTvScoreboard(comp.id);

      // Automatically stop timer as soon as all approved eligible participants have submitted
      const progress = await wsHub.getSubmissionProgress(
        comp.id,
        q.id,
        sess.tieBreakerParticipantIdsJson ?? null,
      );
      if (progress.allParticipantsAnswered) {
        const autoStopped = await db
          .update(liveSessions)
          .set({
            phase: 'question_closed',
            pausedRemainingMs: 0,
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(liveSessions.competitionId, comp.id),
              eq(liveSessions.currentQuestionId, q.id),
              eq(liveSessions.phase, 'question_open'),
            ),
          )
          .returning();

        if (autoStopped.length > 0) {
          wsHub.clearTimer(comp.id);
          await wsHub.broadcastSessionState(comp.id);
        }
      }

      // Never return marks or other participants' scores to candidate during live quiz!
      res.status(201).json({
        submitted: true,
        questionId: q.id,
        submittedAt: saved.submittedAt,
        allParticipantsAnswered: progress.allParticipantsAnswered,
      });
    } catch (err) {
      console.error('Submit answer error:', err);
      res.status(500).json({ error: 'Unable to submit answer.' });
    }
  });

  // Candidate anti-switch integrity incident
  router.post('/candidate/incident', async (req, res) => {
    try {
      const token = String(req.headers['x-candidate-token'] || '').trim();
      const incidentType = String(req.body?.incidentType || 'visibility_hidden').slice(0, 64);

      const regRows = await db
        .select()
        .from(registrations)
        .where(eq(registrations.sessionToken, token))
        .limit(1);
      const reg = regRows[0];
      if (!reg || reg.requestStatus !== 'approved') {
        res.status(403).json({ error: 'Unauthorized candidate.' });
        return;
      }

      // Only lock during active running competition
      const compRows = await db
        .select()
        .from(competitions)
        .where(eq(competitions.id, reg.competitionId))
        .limit(1);
      if (!compRows[0] || compRows[0].status !== 'running') {
        res.json({ locked: false });
        return;
      }

      await db
        .update(registrations)
        .set({ isLocked: true, lockReason: incidentType, updatedAt: new Date() })
        .where(eq(registrations.id, reg.id));

      const incInserted = await db
        .insert(integrityIncidents)
        .values({
          competitionId: reg.competitionId,
          registrationId: reg.id,
          participantCode: reg.participantCode || '—',
          incidentType,
          status: 'pending',
        })
        .returning();

      const incident = incInserted[0];
      wsHub.broadcastToStaff(reg.competitionId, {
        type: 'incident:created',
        incident,
      });

      res.json({ locked: true, incident });
    } catch (err) {
      console.error('Candidate incident error:', err);
      res.status(500).json({ error: 'Unable to record integrity event.' });
    }
  });

  // ==================== PENDING REQUESTS & REGISTERED PARTICIPANTS ====================

  router.get('/competitions/:id/registrations', requireStaff, async (req: AuthedRequest, res) => {
    try {
      const compId = Number(req.params.id);
      if (!(await canAccessCompetition(req.staff!, compId))) {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }

      const [regRows, candRows] = await Promise.all([
        db
          .select()
          .from(registrations)
          .where(eq(registrations.competitionId, compId))
          .orderBy(desc(registrations.createdAt)),
        db
          .select()
          .from(candidates)
          .where(eq(candidates.competitionId, compId))
          .orderBy(asc(candidates.admissionNumber)),
      ]);

      const connectedIds = new Set(wsHub.getConnectedRegistrationIds(compId));
      const suggestedNextCode = getNextParticipantCode(regRows.map((r) => r.participantCode));

      // Identify candidates who haven't submitted a joining request yet ("Waiting")
      const submittedAdms = new Set<string>();
      for (const r of regRows) {
        if (r.requestStatus !== 'rejected') {
          for (const m of r.membersJson || []) {
            submittedAdms.add(m.admissionNumber.toUpperCase());
          }
        }
      }
      const waitingCandidates = candRows.filter(
        (c) => !submittedAdms.has(c.admissionNumber.toUpperCase()),
      );

      res.json({
        registrations: regRows.map((r) => ({
          id: r.id,
          competitionId: r.competitionId,
          membersJson: r.membersJson,
          requestStatus: r.requestStatus,
          participantCode: r.participantCode,
          approvedBy: r.approvedBy,
          approvedAt: r.approvedAt,
          isLocked: r.isLocked,
          lockReason: r.lockReason,
          createdAt: r.createdAt,
          isConnected: connectedIds.has(r.id),
        })),
        waitingCandidates,
        suggestedNextCode,
      });
    } catch (err) {
      console.error('Get registrations error:', err);
      res.status(500).json({ error: 'Unable to load registrations.' });
    }
  });

  router.post(
    '/competitions/:id/registrations/:regId/approve',
    requireStaff,
    async (req: AuthedRequest, res) => {
      try {
        const compId = Number(req.params.id);
        const regId = Number(req.params.regId);
        if (!(await canAccessCompetition(req.staff!, compId))) {
          res.status(403).json({ error: 'Access denied.' });
          return;
        }

        const participantCode = String(req.body?.participantCode || '')
          .trim()
          .toUpperCase()
          .replace(/[^A-Z0-9]/g, '');

        if (!participantCode || !/^[A-Z]{1,3}$/.test(participantCode)) {
          res.status(400).json({
            error: 'Assign a valid alphabetical participant code (e.g. A, B, C, AA).',
          });
          return;
        }

        const [compRows, regRows, allRegs, candRows] = await Promise.all([
          db.select().from(competitions).where(eq(competitions.id, compId)).limit(1),
          db
            .select()
            .from(registrations)
            .where(and(eq(registrations.id, regId), eq(registrations.competitionId, compId)))
            .limit(1),
          db.select().from(registrations).where(eq(registrations.competitionId, compId)),
          db.select().from(candidates).where(eq(candidates.competitionId, compId)),
        ]);

        const comp = compRows[0];
        const reg = regRows[0];
        if (!comp || !reg) {
          res.status(404).json({ error: 'Registration request not found.' });
          return;
        }
        if (reg.requestStatus === 'approved') {
          res.status(400).json({ error: 'This participant is already approved.' });
          return;
        }

        // Check unique participant code
        if (allRegs.some((r) => r.participantCode?.toUpperCase() === participantCode)) {
          res.status(409).json({
            error: `Participant code "${participantCode}" is already assigned in this competition.`,
          });
          return;
        }

        // Re-validate every admission number against competition candidate list & already-approved list
        const requiredCount = comp.mode === 'team' ? comp.teamSize : 1;
        const members = reg.membersJson || [];
        if (members.length !== requiredCount) {
          res.status(400).json({ error: `Team must have exactly ${requiredCount} members.` });
          return;
        }

        const candSet = new Set(candRows.map((c) => c.admissionNumber.toUpperCase()));
        const approvedAdms = new Set<string>();
        for (const r of allRegs) {
          if (r.requestStatus === 'approved') {
            for (const m of r.membersJson || []) {
              approvedAdms.add(m.admissionNumber.toUpperCase());
            }
          }
        }

        for (const m of members) {
          const adm = m.admissionNumber.toUpperCase();
          if (!m.verified || !candSet.has(adm)) {
            res.status(400).json({
              error: `Admission number ${adm} is not verified in this competition's candidate list.`,
            });
            return;
          }
          if (approvedAdms.has(adm)) {
            res.status(409).json({
              error: `Admission number ${adm} is already approved in another registration.`,
            });
            return;
          }
        }

        const updated = await db
          .update(registrations)
          .set({
            participantCode,
            requestStatus: 'approved',
            approvedBy: req.staff!.name,
            approvedAt: new Date(),
            updatedAt: new Date(),
          })
          .where(eq(registrations.id, regId))
          .returning();

        const approvedReg = updated[0];

        // Notify candidate device immediately so Welcome Page opens automatically!
        wsHub.broadcastToCandidate(regId, {
          type: 'registration:approved',
          participantCode,
          registration: {
            id: approvedReg.id,
            membersJson: approvedReg.membersJson,
            requestStatus: 'approved',
            participantCode,
            isLocked: false,
          },
        });

        // Sync across Admin & Quizmaster dashboards
        wsHub.broadcastToStaff(compId, {
          type: 'registration:updated',
          registration: {
            id: approvedReg.id,
            competitionId: compId,
            membersJson: approvedReg.membersJson,
            requestStatus: 'approved',
            participantCode,
            approvedBy: approvedReg.approvedBy,
            approvedAt: approvedReg.approvedAt,
            isLocked: false,
            createdAt: approvedReg.createdAt,
          },
        });

        wsHub.broadcastToTv(compId, {
          type: 'tv:participants_updated',
          serverNow: Date.now(),
        });

        res.json({ registration: approvedReg });
      } catch (err) {
        console.error('Approve registration error:', err);
        res.status(500).json({ error: 'Unable to approve participant.' });
      }
    },
  );

  router.post(
    '/competitions/:id/registrations/:regId/reject',
    requireStaff,
    async (req: AuthedRequest, res) => {
      try {
        const compId = Number(req.params.id);
        const regId = Number(req.params.regId);
        if (!(await canAccessCompetition(req.staff!, compId))) {
          res.status(403).json({ error: 'Access denied.' });
          return;
        }
        await db
          .update(registrations)
          .set({ requestStatus: 'rejected', updatedAt: new Date() })
          .where(and(eq(registrations.id, regId), eq(registrations.competitionId, compId)));

        wsHub.broadcastToCandidate(regId, { type: 'registration:rejected' });
        wsHub.broadcastToStaff(compId, { type: 'registration:removed', registrationId: regId });
        wsHub.broadcastToTv(compId, {
          type: 'tv:participants_updated',
          serverNow: Date.now(),
        });
        res.json({ ok: true });
      } catch (err) {
        console.error('Reject registration error:', err);
        res.status(500).json({ error: 'Unable to reject registration.' });
      }
    },
  );

  router.delete(
    '/competitions/:id/registrations/:regId',
    requireStaff,
    async (req: AuthedRequest, res) => {
      try {
        const compId = Number(req.params.id);
        const regId = Number(req.params.regId);
        if (!(await canAccessCompetition(req.staff!, compId))) {
          res.status(403).json({ error: 'Access denied.' });
          return;
        }

        const existingRows = await db
          .select({ id: registrations.id })
          .from(registrations)
          .where(and(eq(registrations.id, regId), eq(registrations.competitionId, compId)))
          .limit(1);

        if (!existingRows[0]) {
          res.status(404).json({ error: 'Registered participant not found.' });
          return;
        }

        await db
          .delete(registrations)
          .where(and(eq(registrations.id, regId), eq(registrations.competitionId, compId)));

        // Remove from active tie-breaker target list if present
        const sessRows = await db
          .select({ tieBreakerParticipantIdsJson: liveSessions.tieBreakerParticipantIdsJson })
          .from(liveSessions)
          .where(eq(liveSessions.competitionId, compId))
          .limit(1);
        const tbIds = sessRows[0]?.tieBreakerParticipantIdsJson;
        if (Array.isArray(tbIds) && tbIds.includes(regId)) {
          const filtered = tbIds.filter((id) => id !== regId);
          await db
            .update(liveSessions)
            .set({
              tieBreakerParticipantIdsJson: filtered.length > 0 ? filtered : null,
              updatedAt: new Date(),
            })
            .where(eq(liveSessions.competitionId, compId));
        }

        wsHub.broadcastToCandidate(regId, { type: 'registration:rejected' });
        wsHub.broadcastToStaff(compId, { type: 'registration:removed', registrationId: regId });
        wsHub.broadcastToTv(compId, {
          type: 'tv:participants_updated',
          serverNow: Date.now(),
        });
        void wsHub.broadcastTvScoreboard(compId);

        res.json({ ok: true });
      } catch (err) {
        console.error('Remove registration error:', err);
        res.status(500).json({ error: 'Unable to remove participant.' });
      }
    },
  );

  // ==================== QUESTIONS & MEDIA & AI WORD IMPORT ====================

  router.post(
    '/uploads/media',
    requireStaff,
    mediaUpload.single('file'),
    (req, res) => {
      if (!req.file) {
        res.status(400).json({ error: 'No media file uploaded.' });
        return;
      }
      const mediaType = req.file.mimetype.startsWith('audio/') ? 'audio' : 'image';
      res.status(201).json({
        mediaUrl: `/uploads/${req.file.filename}`,
        mediaType,
        originalName: req.file.originalname,
      });
    },
  );

  router.get('/templates/questions.docx', requireStaff, async (_req, res) => {
    try {
      const buf = await generateStandardWordTemplate();
      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      );
      res.setHeader(
        'Content-Disposition',
        'attachment; filename="noor-show-26-question-template.docx"',
      );
      res.send(buf);
    } catch (err) {
      console.error('Word template error:', err);
      res.status(500).json({ error: 'Unable to generate Word template.' });
    }
  });

  router.get('/templates/questions.xlsx', requireStaff, (_req, res) => {
    try {
      const buf = generateStandardExcelTemplate();
      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      );
      res.setHeader(
        'Content-Disposition',
        'attachment; filename="noor-show-26-question-template.xlsx"',
      );
      res.send(buf);
    } catch (err) {
      console.error('Excel template error:', err);
      res.status(500).json({ error: 'Unable to generate Excel template.' });
    }
  });

  router.post(
    '/competitions/:id/questions/ai-import',
    requireStaff,
    memoryUpload.single('file'),
    async (req: AuthedRequest, res) => {
      try {
        const compId = Number(req.params.id);
        if (!(await canAccessCompetition(req.staff!, compId))) {
          res.status(403).json({ error: 'Access denied.' });
          return;
        }
        if (!req.file) {
          res.status(400).json({ error: 'Please upload a Word (.docx) or Excel (.xlsx, .xls, .csv) file.' });
          return;
        }

        const ext = path.extname(req.file.originalname || '').toLowerCase();
        if (ext === '.doc') {
          res.status(400).json({
            error: 'Legacy .doc format is not supported. Please save the document as .docx (Word) or .xlsx (Excel) and upload again.',
          });
          return;
        }

        if (ext === '.xlsx' || ext === '.xls' || ext === '.csv') {
          const result = parseSpreadsheetQuestions(req.file.buffer);
          res.json(result);
          return;
        }

        if (ext === '.docx' || !ext) {
          const result = await parseDocxWithGemini(req.file.buffer);
          res.json(result);
          return;
        }

        res.status(400).json({
          error: 'Unsupported file type. Please upload a .docx (Word) or .xlsx / .xls / .csv (Excel) file.',
        });
      } catch (err) {
        console.error('Bulk question import error:', err);
        const msg = err instanceof Error ? err.message : 'Unable to parse uploaded question file.';
        const status = msg.includes('AI parser requires') || msg.includes('No valid question') || msg.includes('Unable to read') || msg.includes('appears to be empty')
          ? 400
          : 500;
        res.status(status).json({ error: msg });
      }
    },
  );

  router.get('/competitions/:id/questions', requireStaff, async (req: AuthedRequest, res) => {
    try {
      const compId = Number(req.params.id);
      if (!(await canAccessCompetition(req.staff!, compId))) {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }
      const rows = await db
        .select()
        .from(questions)
        .where(eq(questions.competitionId, compId))
        .orderBy(asc(questions.orderIndex), asc(questions.id));
      res.json({ questions: rows });
    } catch (err) {
      console.error('Get questions error:', err);
      res.status(500).json({ error: 'Unable to load questions.' });
    }
  });

  router.post('/competitions/:id/questions', requireStaff, async (req: AuthedRequest, res) => {
    try {
      const compId = Number(req.params.id);
      if (!(await canAccessCompetition(req.staff!, compId))) {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }

      const existing = await db
        .select({ orderIndex: questions.orderIndex })
        .from(questions)
        .where(eq(questions.competitionId, compId));
      const maxOrder = existing.reduce((m, q) => Math.max(m, q.orderIndex), 0);

      const items: Record<string, unknown>[] = Array.isArray(req.body?.questions)
        ? (req.body.questions as Record<string, unknown>[])
        : [(req.body as Record<string, unknown>) || {}];
      const toInsert = items.map((q, idx) => ({
        competitionId: compId,
        orderIndex: Number(q.orderIndex) || maxOrder + idx + 1,
        questionType: String(q.questionType || 'mcq'),
        questionText: String(q.questionText || '').trim(),
        contentJson: (q.contentJson as Record<string, unknown>) || {},
        correctAnswerJson: q.correctAnswerJson ?? '',
        timeLimitSec: Math.max(5, Math.min(300, Number(q.timeLimitSec) || 30)),
        originalMarks: Math.max(1, Math.min(500, Number(q.originalMarks) || 10)),
        mediaUrl: q.mediaUrl ? String(q.mediaUrl) : null,
        mediaType: q.mediaType ? String(q.mediaType) : null,
        explanation: String(q.explanation || '').trim(),
        isTieBreaker: Boolean(q.isTieBreaker),
        isReviewed: Boolean(q.isReviewed),
      }));

      if (toInsert.some((q) => !q.questionText)) {
        res.status(400).json({ error: 'Question text is required for every question.' });
        return;
      }

      const inserted = await db.insert(questions).values(toInsert).returning();

      // If non-tiebreaker questions added before start, reset reviewCompleted unless explicitly marked reviewed
      if (toInsert.some((q) => !q.isReviewed && !q.isTieBreaker)) {
        await db
          .update(competitions)
          .set({ reviewCompleted: false, updatedAt: new Date() })
          .where(eq(competitions.id, compId));
      }

      wsHub.broadcastToStaff(compId, { type: 'questions:updated', competitionId: compId });
      res.status(201).json({ questions: inserted, question: inserted[0] });
    } catch (err) {
      console.error('Create question error:', err);
      res.status(500).json({ error: 'Unable to save question.' });
    }
  });

  router.put(
    '/competitions/:id/questions/:qId',
    requireStaff,
    async (req: AuthedRequest, res) => {
      try {
        const compId = Number(req.params.id);
        const qId = Number(req.params.qId);
        if (!(await canAccessCompetition(req.staff!, compId))) {
          res.status(403).json({ error: 'Access denied.' });
          return;
        }
        const existingRows = await db
          .select()
          .from(questions)
          .where(and(eq(questions.id, qId), eq(questions.competitionId, compId)))
          .limit(1);
        const existing = existingRows[0];
        if (!existing) {
          res.status(404).json({ error: 'Question not found.' });
          return;
        }

        const updated = await db
          .update(questions)
          .set({
            questionType: String(req.body?.questionType ?? existing.questionType),
            questionText: String(req.body?.questionText ?? existing.questionText).trim(),
            contentJson: req.body?.contentJson ?? existing.contentJson,
            correctAnswerJson:
              req.body?.correctAnswerJson !== undefined
                ? req.body.correctAnswerJson
                : existing.correctAnswerJson,
            timeLimitSec: Math.max(
              5,
              Math.min(300, Number(req.body?.timeLimitSec ?? existing.timeLimitSec)),
            ),
            originalMarks: Math.max(
              1,
              Math.min(500, Number(req.body?.originalMarks ?? existing.originalMarks)),
            ),
            mediaUrl: req.body?.mediaUrl !== undefined ? req.body.mediaUrl : existing.mediaUrl,
            mediaType: req.body?.mediaType !== undefined ? req.body.mediaType : existing.mediaType,
            explanation: String(req.body?.explanation ?? existing.explanation).trim(),
            isTieBreaker:
              typeof req.body?.isTieBreaker === 'boolean'
                ? req.body.isTieBreaker
                : existing.isTieBreaker,
            isReviewed:
              typeof req.body?.isReviewed === 'boolean'
                ? req.body.isReviewed
                : existing.isReviewed,
            updatedAt: new Date(),
          })
          .where(eq(questions.id, qId))
          .returning();

        wsHub.broadcastToStaff(compId, { type: 'questions:updated', competitionId: compId });
        res.json({ question: updated[0] });
      } catch (err) {
        console.error('Update question error:', err);
        res.status(500).json({ error: 'Unable to update question.' });
      }
    },
  );

  router.delete(
    '/competitions/:id/questions/:qId',
    requireStaff,
    async (req: AuthedRequest, res) => {
      try {
        const compId = Number(req.params.id);
        const qId = Number(req.params.qId);
        if (!(await canAccessCompetition(req.staff!, compId))) {
          res.status(403).json({ error: 'Access denied.' });
          return;
        }
        await db
          .delete(questions)
          .where(and(eq(questions.id, qId), eq(questions.competitionId, compId)));
        wsHub.broadcastToStaff(compId, { type: 'questions:updated', competitionId: compId });
        res.json({ ok: true });
      } catch (err) {
        console.error('Delete question error:', err);
        res.status(500).json({ error: 'Unable to delete question.' });
      }
    },
  );

  router.post(
    '/competitions/:id/questions/reorder',
    requireStaff,
    async (req: AuthedRequest, res) => {
      try {
        const compId = Number(req.params.id);
        if (!(await canAccessCompetition(req.staff!, compId))) {
          res.status(403).json({ error: 'Access denied.' });
          return;
        }
        const orderedIds: number[] = Array.isArray(req.body?.orderedIds)
          ? req.body.orderedIds.map(Number)
          : [];
        for (let i = 0; i < orderedIds.length; i++) {
          await db
            .update(questions)
            .set({ orderIndex: i + 1 })
            .where(and(eq(questions.id, orderedIds[i]), eq(questions.competitionId, compId)));
        }
        wsHub.broadcastToStaff(compId, { type: 'questions:updated', competitionId: compId });
        res.json({ ok: true });
      } catch (err) {
        console.error('Reorder questions error:', err);
        res.status(500).json({ error: 'Unable to reorder questions.' });
      }
    },
  );

  router.post(
    '/competitions/:id/review-complete',
    requireStaff,
    async (req: AuthedRequest, res) => {
      try {
        const compId = Number(req.params.id);
        if (!(await canAccessCompetition(req.staff!, compId))) {
          res.status(403).json({ error: 'Access denied.' });
          return;
        }
        const qRows = await db
          .select()
          .from(questions)
          .where(eq(questions.competitionId, compId));
        if (qRows.length === 0) {
          res.status(400).json({ error: 'Add at least one question before completing review.' });
          return;
        }

        // Mark all questions reviewed if confirmed
        await db
          .update(questions)
          .set({ isReviewed: true, updatedAt: new Date() })
          .where(eq(questions.competitionId, compId));

        const updated = await db
          .update(competitions)
          .set({
            reviewCompleted: true,
            reviewCompletedAt: new Date(),
            reviewCompletedBy: req.staff!.name,
            updatedAt: new Date(),
          })
          .where(eq(competitions.id, compId))
          .returning();

        wsHub.broadcastToStaff(compId, { type: 'questions:updated', competitionId: compId });
        res.json({ competition: updated[0] });
      } catch (err) {
        console.error('Complete review error:', err);
        res.status(500).json({ error: 'Unable to complete pre-competition review.' });
      }
    },
  );

  // ==================== LIVE QUIZ ADMINISTRATION CONTROL DECK ====================

  router.get('/competitions/:id/live', requireStaff, async (req: AuthedRequest, res) => {
    try {
      const compId = Number(req.params.id);
      if (!(await canAccessCompetition(req.staff!, compId))) {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }

      const [compRows, sessRows, qRows, regRows, ansRows, incRows] = await Promise.all([
        db.select().from(competitions).where(eq(competitions.id, compId)).limit(1),
        db.select().from(liveSessions).where(eq(liveSessions.competitionId, compId)).limit(1),
        db
          .select()
          .from(questions)
          .where(eq(questions.competitionId, compId))
          .orderBy(asc(questions.orderIndex), asc(questions.id)),
        db
          .select()
          .from(registrations)
          .where(eq(registrations.competitionId, compId))
          .orderBy(asc(registrations.participantCode)),
        db
          .select()
          .from(answers)
          .where(eq(answers.competitionId, compId))
          .orderBy(asc(answers.submittedAt)),
        db
          .select()
          .from(integrityIncidents)
          .where(eq(integrityIncidents.competitionId, compId))
          .orderBy(desc(integrityIncidents.occurredAt)),
      ]);

      const comp = compRows[0];
      if (!comp) {
        res.status(404).json({ error: 'Competition not found.' });
        return;
      }

      let sess = sessRows[0];
      if (!sess) {
        const created = await db
          .insert(liveSessions)
          .values({ competitionId: compId, phase: 'waiting' })
          .returning();
        sess = created[0];
      }

      const currentQuestion = sess.currentQuestionId
        ? qRows.find((q) => q.id === sess.currentQuestionId) || null
        : null;

      const connectedIds = new Set(wsHub.getConnectedRegistrationIds(compId));
      const approvedRegs = regRows.filter((r) => r.requestStatus === 'approved');
      const regById = new Map(approvedRegs.map((r) => [r.id, r]));
      const qById = new Map(qRows.map((q) => [q.id, q]));

      const liveAnswers = ansRows.map((a) => {
        const reg = regById.get(a.registrationId);
        const q = qById.get(a.questionId);
        const origMarks = a.originalMarks || q?.originalMarks || 0;
        return {
          id: a.id,
          registrationId: a.registrationId,
          participantCode: reg?.participantCode || '—',
          members: reg?.membersJson || [],
          questionId: a.questionId,
          answerJson: a.answerJson,
          isCorrect: a.isCorrect,
          elapsedMs: a.elapsedMs,
          originalMarks: origMarks,
          totalMarks: a.totalMarks,
          evaluationMethod: (a.evaluationMethod || 'automatic') as AnswerEvaluationMethod,
          evaluationStatus: (a.evaluationStatus || (a.isCorrect ? 'auto_correct' : 'auto_incorrect')) as AnswerEvaluationStatus,
          evaluatedBy: a.evaluatedBy ?? null,
          evaluatedByRole: a.evaluatedByRole ?? null,
          evaluatedAt: a.evaluatedAt ? a.evaluatedAt.toISOString() : null,
          evaluationNotes: a.evaluationNotes || '',
          evaluationHistory: a.evaluationHistoryJson || [],
          submittedAt: a.submittedAt,
        };
      });

      const { rankings, teamStandings, tiedGroups } = computeRankingsAndStandings(
        approvedRegs,
        ansRows.map((a) => ({
          ...a,
          isTieBreaker: Boolean(qById.get(a.questionId)?.isTieBreaker),
          evaluationStatus: a.evaluationStatus,
        })),
        'answering_time',
        qRows.map((q) => ({
          id: q.id,
          originalMarks: q.originalMarks,
          isTieBreaker: q.isTieBreaker,
        })),
      );

      const reviewedRegularQuestions = qRows.filter((q) => !q.isTieBreaker && q.isReviewed);
      const unreviewedQuestionCount = qRows.filter((q) => !q.isTieBreaker && !q.isReviewed).length;
      const totalQuestions = reviewedRegularQuestions.length;
      let isLastReviewedRegular = false;
      const questionNumber = currentQuestion
        ? (() => {
            if (!currentQuestion.isTieBreaker) {
              const rIdx = reviewedRegularQuestions.findIndex((q) => q.id === currentQuestion.id);
              isLastReviewedRegular =
                rIdx >= 0 && rIdx === reviewedRegularQuestions.length - 1;
              return rIdx >= 0 ? rIdx + 1 : 0;
            }
            return reviewedRegularQuestions.length;
          })()
        : 0;
      const questionsCompleted = Boolean(
        sess.phase === 'answer_revealed' && isLastReviewedRegular && totalQuestions > 0,
      );

      const tvToken = await ensureCompetitionTvToken(comp);
      const tvScoreboard = buildAscendingTvScoreboard(approvedRegs, ansRows);
      const presentationMode = resolveEffectivePresentationMode(
        comp.status,
        sess.phase,
        sess.presentationMode,
      );

      const restrictedTbSet =
        Array.isArray(sess.tieBreakerParticipantIdsJson) &&
        sess.tieBreakerParticipantIdsJson.length > 0
          ? new Set(sess.tieBreakerParticipantIdsJson)
          : null;
      const eligibleRegIds = new Set(
        approvedRegs.filter((r) => !restrictedTbSet || restrictedTbSet.has(r.id)).map((r) => r.id),
      );
      const currentAnsweredEligible = new Set(
        ansRows
          .filter((a) => sess.currentQuestionId && a.questionId === sess.currentQuestionId && eligibleRegIds.has(a.registrationId))
          .map((a) => a.registrationId),
      );
      const eligibleCount = eligibleRegIds.size;
      const answeredCount = currentAnsweredEligible.size;
      const manualEvaluationSummary = currentQuestion
        ? computeQuestionEvaluationSummary(
            currentQuestion.id,
            currentQuestion.questionType,
            currentQuestion.contentJson || {},
            ansRows,
          )
        : null;

      res.json({
        competition: sanitizeCompetition({ ...comp, tvToken }),
        session: {
          competitionId: compId,
          status: comp.status,
          phase: sess.phase,
          presentationMode,
          tvScoreboard,
          currentQuestionId: sess.currentQuestionId,
          currentQuestion,
          questionNumber,
          totalQuestions,
          questionsCompleted,
          unreviewedQuestionCount,
          questionStartedAt: sess.questionStartedAt ? sess.questionStartedAt.toISOString() : null,
          questionDurationMs: sess.questionDurationMs,
          pausedRemainingMs: sess.pausedRemainingMs,
          tieBreakerParticipantIds: sess.tieBreakerParticipantIdsJson,
          answeredCount,
          eligibleCount,
          allParticipantsAnswered: eligibleCount > 0 && answeredCount >= eligibleCount,
          manualEvaluationSummary,
          serverNow: Date.now(),
        },
        questions: qRows,
        participants: approvedRegs.map((r) => ({
          id: r.id,
          competitionId: r.competitionId,
          membersJson: r.membersJson,
          requestStatus: r.requestStatus,
          participantCode: r.participantCode,
          approvedBy: r.approvedBy,
          approvedAt: r.approvedAt,
          isLocked: r.isLocked,
          lockReason: r.lockReason,
          createdAt: r.createdAt,
          isConnected: connectedIds.has(r.id),
        })),
        pendingRequestsCount: regRows.filter(
          (r) => r.requestStatus === 'sent_verified' || r.requestStatus === 'sent_not_verified',
        ).length,
        answers: liveAnswers,
        incidents: incRows,
        rankings,
        teamStandings,
        tiedGroups,
      });
    } catch (err) {
      console.error('Live state error:', err);
      res.status(500).json({ error: 'Unable to load live session.' });
    }
  });

  // Start competition -> moves candidates automatically to first question!
  router.post('/competitions/:id/live/start', requireStaff, async (req: AuthedRequest, res) => {
    try {
      const compId = Number(req.params.id);
      if (!(await canAccessCompetition(req.staff!, compId))) {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }

      const [compRows, qRows] = await Promise.all([
        db.select().from(competitions).where(eq(competitions.id, compId)).limit(1),
        db
          .select()
          .from(questions)
          .where(eq(questions.competitionId, compId))
          .orderBy(asc(questions.orderIndex), asc(questions.id)),
      ]);
      const comp = compRows[0];
      if (!comp) {
        res.status(404).json({ error: 'Competition not found.' });
        return;
      }
      const regularQuestions = qRows.filter((q) => !q.isTieBreaker);
      if (regularQuestions.length === 0) {
        res.status(400).json({ error: 'Add at least one question before starting the competition.' });
        return;
      }
      if (!comp.reviewCompleted) {
        res.status(400).json({
          error: 'Mandatory Pre-Competition Question Review must be completed before starting.',
        });
        return;
      }

      const firstQ = regularQuestions[0];
      const now = new Date();
      const durationMs = firstQ.timeLimitSec * 1000;

      wsHub.clearTimer(compId);

      await db
        .update(competitions)
        .set({ status: 'running', updatedAt: now })
        .where(eq(competitions.id, compId));

      await db
        .insert(liveSessions)
        .values({
          competitionId: compId,
          phase: 'question_ready',
          presentationMode: 'QUESTION',
          currentQuestionId: firstQ.id,
          questionStartedAt: null,
          questionDurationMs: durationMs,
          pausedRemainingMs: null,
          tieBreakerParticipantIdsJson: null,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: liveSessions.competitionId,
          set: {
            phase: 'question_ready',
            presentationMode: 'QUESTION',
            currentQuestionId: firstQ.id,
            questionStartedAt: null,
            questionDurationMs: durationMs,
            pausedRemainingMs: null,
            tieBreakerParticipantIdsJson: null,
            updatedAt: now,
          },
        });

      await wsHub.broadcastSessionState(compId);
      res.json({ ok: true, questionId: firstQ.id });
    } catch (err) {
      console.error('Start competition error:', err);
      res.status(500).json({ error: 'Unable to start competition.' });
    }
  });

  // Start timer for currently displayed question
  router.post(
    '/competitions/:id/live/start-timer',
    requireStaff,
    async (req: AuthedRequest, res) => {
      try {
        const compId = Number(req.params.id);
        if (!(await canAccessCompetition(req.staff!, compId))) {
          res.status(403).json({ error: 'Access denied.' });
          return;
        }

        const sessRows = await db
          .select()
          .from(liveSessions)
          .where(eq(liveSessions.competitionId, compId))
          .limit(1);
        const sess = sessRows[0];
        if (!sess || !sess.currentQuestionId) {
          res.status(400).json({ error: 'No active question loaded.' });
          return;
        }
        if (sess.phase === 'question_open') {
          res.status(409).json({ error: 'Timer is already running for this question.' });
          return;
        }
        if (sess.phase !== 'question_ready') {
          res.status(400).json({
            error: 'Timer can only be started before a question begins.',
          });
          return;
        }

        const qRows = await db
          .select()
          .from(questions)
          .where(and(eq(questions.id, sess.currentQuestionId), eq(questions.competitionId, compId)))
          .limit(1);
        const q = qRows[0];
        if (!q) {
          res.status(404).json({ error: 'Question not found.' });
          return;
        }

        const now = new Date();
        const durationMs = q.timeLimitSec * 1000;

        await db
          .update(competitions)
          .set({ status: 'running', updatedAt: now })
          .where(eq(competitions.id, compId));

        await db
          .update(liveSessions)
          .set({
            phase: 'question_open',
            presentationMode: 'QUESTION',
            questionStartedAt: now,
            questionDurationMs: durationMs,
            pausedRemainingMs: null,
            updatedAt: now,
          })
          .where(eq(liveSessions.competitionId, compId));

        wsHub.scheduleAutoClose(compId, durationMs, q.id);
        await wsHub.broadcastSessionState(compId);
        res.json({ ok: true, questionId: q.id, durationMs });
      } catch (err) {
        console.error('Start timer error:', err);
        res.status(500).json({ error: 'Unable to start question timer.' });
      }
    },
  );

  // Stop timer immediately and lock submissions while preserving all submitted answers
  const handleStopTimer = async (req: AuthedRequest, res: express.Response) => {
    try {
      const compId = Number(req.params.id);
      if (!(await canAccessCompetition(req.staff!, compId))) {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }
      const sessRows = await db
        .select()
        .from(liveSessions)
        .where(eq(liveSessions.competitionId, compId))
        .limit(1);
      const sess = sessRows[0];
      if (!sess) {
        res.status(404).json({ error: 'Live session not found.' });
        return;
      }
      if (sess.phase === 'question_closed' || sess.phase === 'answer_revealed') {
        res.json({ ok: true, phase: sess.phase });
        return;
      }
      if (sess.phase !== 'question_open' && sess.phase !== 'paused') {
        res.status(400).json({ error: 'Timer is not currently running.' });
        return;
      }

      wsHub.clearTimer(compId);
      await db
        .update(liveSessions)
        .set({ phase: 'question_closed', pausedRemainingMs: 0, updatedAt: new Date() })
        .where(eq(liveSessions.competitionId, compId));
      await wsHub.broadcastSessionState(compId);
      res.json({ ok: true });
    } catch (err) {
      console.error('Stop timer error:', err);
      res.status(500).json({ error: 'Unable to stop timer.' });
    }
  };

  router.post('/competitions/:id/live/stop-timer', requireStaff, handleStopTimer);
  router.post('/competitions/:id/live/close-question', requireStaff, handleStopTimer);

  // Show Answer -> verifies/calculates scores for current question and reveals correct answer to Quizmaster + Candidates
  router.post(
    '/competitions/:id/live/reveal-answer',
    requireStaff,
    async (req: AuthedRequest, res) => {
      try {
        const compId = Number(req.params.id);
        if (!(await canAccessCompetition(req.staff!, compId))) {
          res.status(403).json({ error: 'Access denied.' });
          return;
        }

        const [compRows, sessRows] = await Promise.all([
          db.select().from(competitions).where(eq(competitions.id, compId)).limit(1),
          db.select().from(liveSessions).where(eq(liveSessions.competitionId, compId)).limit(1),
        ]);
        const comp = compRows[0];
        const sess = sessRows[0];
        if (!comp || !sess || !sess.currentQuestionId) {
          res.status(400).json({ error: 'No active question to reveal.' });
          return;
        }
        if (sess.phase === 'answer_revealed') {
          res.json({ ok: true, alreadyRevealed: true });
          return;
        }
        if (sess.phase !== 'question_closed') {
          res.status(400).json({
            error: 'Stop the timer or wait for time to expire before showing the answer.',
          });
          return;
        }

        const qRows = await db
          .select()
          .from(questions)
          .where(and(eq(questions.id, sess.currentQuestionId), eq(questions.competitionId, compId)))
          .limit(1);
        const q = qRows[0];
        if (!q) {
          res.status(404).json({ error: 'Question not found.' });
          return;
        }

        // Finalize/verify scoring calculation for every submitted answer on the current question
        const ansRows = await db
          .select()
          .from(answers)
          .where(and(eq(answers.competitionId, compId), eq(answers.questionId, q.id)));

        const isTyped = isTypedAnswerQuestion(q.questionType, q.contentJson || {});
        const revealedByReg = new Map<
          number,
          {
            questionId: number;
            answerJson: unknown;
            isCorrect: boolean;
            evaluationMethod: AnswerEvaluationMethod;
            evaluationStatus: AnswerEvaluationStatus;
            originalMarks: number;
            totalMarks: number;
            submittedAt: Date;
          }
        >();

        for (const row of ansRows) {
          const isCompletedManual =
            row.evaluationMethod === 'manual' &&
            (row.evaluationStatus === 'manual_full' ||
              row.evaluationStatus === 'manual_partial' ||
              row.evaluationStatus === 'manual_rejected');

          if (isCompletedManual) {
            revealedByReg.set(row.registrationId, {
              questionId: q.id,
              answerJson: row.answerJson,
              isCorrect: row.isCorrect,
              evaluationMethod: 'manual',
              evaluationStatus: row.evaluationStatus as AnswerEvaluationStatus,
              originalMarks: row.originalMarks || q.originalMarks,
              totalMarks: row.totalMarks,
              submittedAt: row.submittedAt,
            });
            continue;
          }

          let isCorrect = false;
          let evaluationMethod: AnswerEvaluationMethod = 'automatic';
          let evaluationStatus: AnswerEvaluationStatus = 'auto_incorrect';

          if (isTyped) {
            const typedEval = evaluateTypedAnswer(
              q.contentJson || {},
              q.correctAnswerJson,
              row.answerJson,
            );
            if (typedEval.matched) {
              isCorrect = true;
              evaluationMethod = 'automatic';
              evaluationStatus = 'auto_correct';
            } else {
              isCorrect = false;
              evaluationMethod = 'manual';
              evaluationStatus = 'pending_manual';
            }
          } else {
            isCorrect = evaluateAnswer(
              q.questionType as QuestionType,
              q.contentJson || {},
              q.correctAnswerJson,
              row.answerJson,
            );
            evaluationMethod = 'automatic';
            evaluationStatus = isCorrect ? 'auto_correct' : 'auto_incorrect';
          }

          const score = calculateQuestionScore({
            isCorrect,
            originalMarks: q.originalMarks,
          });
          await db
            .update(answers)
            .set({
              isCorrect,
              evaluationMethod,
              evaluationStatus,
              originalMarks: score.originalMarks,
              knowledgeMarks: score.totalMarks,
              maxSpeedBonus: 0,
              speedBonus: 0,
              totalMarks: score.totalMarks,
            })
            .where(eq(answers.id, row.id));

          revealedByReg.set(row.registrationId, {
            questionId: q.id,
            answerJson: row.answerJson,
            isCorrect,
            evaluationMethod,
            evaluationStatus,
            originalMarks: score.originalMarks,
            totalMarks: score.totalMarks,
            submittedAt: row.submittedAt,
          });
        }

        await db
          .update(liveSessions)
          .set({ phase: 'answer_revealed', presentationMode: 'ANSWER_REVEAL', updatedAt: new Date() })
          .where(eq(liveSessions.competitionId, compId));

        await wsHub.broadcastSessionState(compId);
        void wsHub.broadcastTvScoreboard(compId);

        // Send strictly isolated personalised feedback to each approved participant individually
        const approvedRegs = await db
          .select({ id: registrations.id })
          .from(registrations)
          .where(
            and(
              eq(registrations.competitionId, compId),
              eq(registrations.requestStatus, 'approved'),
            ),
          );
        const nowMs = Date.now();
        for (const reg of approvedRegs) {
          const ownAnswer = revealedByReg.get(reg.id) || null;
          wsHub.broadcastToCandidate(reg.id, {
            type: 'candidate:answer_revealed',
            questionId: q.id,
            answer: ownAnswer,
            serverNow: nowMs,
          });
        }

        res.json({ ok: true, scoredCount: ansRows.length });
      } catch (err) {
        console.error('Reveal answer error:', err);
        res.status(500).json({ error: 'Unable to reveal answer.' });
      }
    },
  );

  // Manual Evaluation of a submitted answer (Full Marks / Partial Marks / Reject) with Audit Trail
  router.post(
    '/competitions/:id/answers/:answerId/evaluate',
    requireStaff,
    async (req: AuthedRequest, res) => {
      try {
        const compId = Number(req.params.id);
        const answerId = Number(req.params.answerId);
        if (!Number.isFinite(compId) || !Number.isFinite(answerId)) {
          res.status(400).json({ error: 'Invalid competition or answer ID.' });
          return;
        }
        if (!(await canAccessCompetition(req.staff!, compId))) {
          res.status(403).json({ error: 'Access denied.' });
          return;
        }

        const decision = String(req.body?.decision || '').trim() as 'full' | 'partial' | 'reject';
        if (!['full', 'partial', 'reject'].includes(decision)) {
          res.status(400).json({ error: 'Decision must be full, partial, or reject.' });
          return;
        }
        const notes = String(req.body?.notes ?? '').trim().slice(0, 500);

        const [compRows, ansRows] = await Promise.all([
          db.select().from(competitions).where(eq(competitions.id, compId)).limit(1),
          db
            .select()
            .from(answers)
            .where(and(eq(answers.id, answerId), eq(answers.competitionId, compId)))
            .limit(1),
        ]);
        const comp = compRows[0];
        const ansRow = ansRows[0];
        if (!comp || !ansRow) {
          res.status(404).json({ error: 'Submitted answer not found.' });
          return;
        }

        const qRows = await db
          .select()
          .from(questions)
          .where(and(eq(questions.id, ansRow.questionId), eq(questions.competitionId, compId)))
          .limit(1);
        const q = qRows[0];
        if (!q) {
          res.status(404).json({ error: 'Question not found.' });
          return;
        }

        const maxMarks = Number(Math.max(0, Number(q.originalMarks) || 0).toFixed(2));
        let awardedMarks = 0;
        let nextStatus: AnswerEvaluationStatus = 'manual_rejected';
        let nextIsCorrect = false;

        if (decision === 'full') {
          awardedMarks = maxMarks;
          nextStatus = 'manual_full';
          nextIsCorrect = true;
        } else if (decision === 'reject') {
          awardedMarks = 0;
          nextStatus = 'manual_rejected';
          nextIsCorrect = false;
        } else {
          const rawMarks = Number(req.body?.awardedMarks);
          if (!Number.isFinite(rawMarks)) {
            res.status(400).json({ error: 'Enter a valid numeric score for partial marks.' });
            return;
          }
          if (rawMarks < 0 || rawMarks > maxMarks) {
            res.status(400).json({
              error: `Partial marks must be between 0 and ${maxMarks}.`,
            });
            return;
          }
          if (!comp.allowDecimalMarks && !Number.isInteger(rawMarks)) {
            res.status(400).json({
              error: 'Decimal partial marks are disabled in this competition’s settings.',
            });
            return;
          }
          awardedMarks = Number(rawMarks.toFixed(2));
          if (awardedMarks >= maxMarks && maxMarks > 0) {
            nextStatus = 'manual_full';
            nextIsCorrect = true;
          } else if (awardedMarks <= 0) {
            awardedMarks = 0;
            nextStatus = 'manual_rejected';
            nextIsCorrect = false;
          } else {
            nextStatus = 'manual_partial';
            nextIsCorrect = false;
          }
        }

        const now = new Date();
        const existingHistory = Array.isArray(ansRow.evaluationHistoryJson)
          ? ansRow.evaluationHistoryJson
          : [];
        const auditEntry: EvaluationAuditEntry = {
          previousStatus: ansRow.evaluationStatus,
          previousMarks: ansRow.totalMarks,
          newStatus: nextStatus,
          newMarks: awardedMarks,
          changedBy: req.staff!.name,
          changedByRole: req.staff!.role,
          changedAt: now.toISOString(),
          notes,
        };
        const updatedHistory = [...existingHistory, auditEntry];

        const [updatedRow] = await db
          .update(answers)
          .set({
            isCorrect: nextIsCorrect,
            originalMarks: maxMarks,
            knowledgeMarks: awardedMarks,
            maxSpeedBonus: 0,
            speedBonus: 0,
            totalMarks: awardedMarks,
            evaluationMethod: 'manual',
            evaluationStatus: nextStatus,
            evaluatedBy: req.staff!.name,
            evaluatedByRole: req.staff!.role,
            evaluatedAt: now,
            evaluationNotes: notes,
            evaluationHistoryJson: updatedHistory,
          })
          .where(eq(answers.id, ansRow.id))
          .returning();

        // Check live session phase before leaking feedback if not revealed yet
        const sessRows = await db
          .select({ phase: liveSessions.phase })
          .from(liveSessions)
          .where(eq(liveSessions.competitionId, compId))
          .limit(1);
        if (sessRows[0]?.phase === 'answer_revealed' || comp.status === 'completed') {
          wsHub.broadcastToCandidate(ansRow.registrationId, {
            type: 'candidate:answer_evaluated',
            questionId: q.id,
            answer: {
              questionId: q.id,
              answerJson: updatedRow.answerJson,
              isCorrect: updatedRow.isCorrect,
              evaluationMethod: 'manual',
              evaluationStatus: updatedRow.evaluationStatus,
              originalMarks: updatedRow.originalMarks,
              totalMarks: updatedRow.totalMarks,
              submittedAt: updatedRow.submittedAt,
            },
            serverNow: Date.now(),
          });
        }

        await wsHub.broadcastSessionState(compId);
        void wsHub.broadcastTvScoreboard(compId);
        wsHub.broadcastToStaff(compId, {
          type: 'answers:recalculated',
          competitionId: compId,
        });

        const qAnsRows = await db
          .select({
            questionId: answers.questionId,
            evaluationStatus: answers.evaluationStatus,
            isCorrect: answers.isCorrect,
          })
          .from(answers)
          .where(and(eq(answers.competitionId, compId), eq(answers.questionId, q.id)));
        const manualEvaluationSummary = computeQuestionEvaluationSummary(
          q.id,
          q.questionType,
          q.contentJson || {},
          qAnsRows,
        );

        res.json({
          ok: true,
          answer: {
            id: updatedRow.id,
            registrationId: updatedRow.registrationId,
            questionId: updatedRow.questionId,
            answerJson: updatedRow.answerJson,
            isCorrect: updatedRow.isCorrect,
            originalMarks: updatedRow.originalMarks,
            totalMarks: updatedRow.totalMarks,
            evaluationMethod: updatedRow.evaluationMethod,
            evaluationStatus: updatedRow.evaluationStatus,
            evaluatedBy: updatedRow.evaluatedBy,
            evaluatedByRole: updatedRow.evaluatedByRole,
            evaluatedAt: updatedRow.evaluatedAt ? updatedRow.evaluatedAt.toISOString() : null,
            evaluationNotes: updatedRow.evaluationNotes,
            evaluationHistory: updatedRow.evaluationHistoryJson || [],
          },
          manualEvaluationSummary,
        });
      } catch (err) {
        console.error('Manual answer evaluation error:', err);
        res.status(500).json({ error: 'Unable to save manual evaluation.' });
      }
    },
  );

  // Switch shared presentation screen between Question and Scoreboard (synced across Quizmaster + TV Display without touching timer or phase)
  router.post(
    '/competitions/:id/live/presentation',
    requireStaff,
    async (req: AuthedRequest, res) => {
      try {
        const compId = Number(req.params.id);
        if (!(await canAccessCompetition(req.staff!, compId))) {
          res.status(403).json({ error: 'Access denied.' });
          return;
        }
        const requested = String(req.body?.mode || '').toUpperCase();
        if (requested !== 'SCOREBOARD' && requested !== 'QUESTION') {
          res.status(400).json({ error: 'Mode must be SCOREBOARD or QUESTION.' });
          return;
        }

        const [compRows, sessRows] = await Promise.all([
          db.select().from(competitions).where(eq(competitions.id, compId)).limit(1),
          db.select().from(liveSessions).where(eq(liveSessions.competitionId, compId)).limit(1),
        ]);
        const comp = compRows[0];
        if (!comp) {
          res.status(404).json({ error: 'Competition not found.' });
          return;
        }

        const sess = sessRows[0];
        const nextMode =
          requested === 'SCOREBOARD'
            ? 'SCOREBOARD'
            : resolveBasePresentationMode(comp.status, sess?.phase || 'waiting');

        if (!sess) {
          await db.insert(liveSessions).values({
            competitionId: compId,
            phase: 'waiting',
            presentationMode: nextMode,
          });
        } else {
          await db
            .update(liveSessions)
            .set({ presentationMode: nextMode, updatedAt: new Date() })
            .where(eq(liveSessions.competitionId, compId));
        }

        await wsHub.broadcastSessionState(compId);
        res.json({ ok: true, presentationMode: nextMode });
      } catch (err) {
        console.error('Switch presentation mode error:', err);
        res.status(500).json({ error: 'Unable to update presentation display.' });
      }
    },
  );

  // Push / Move to specific question (Next, Previous, Jump, or Tie-Breaker) without auto-starting timer
  router.post('/competitions/:id/live/question', requireStaff, async (req: AuthedRequest, res) => {
    try {
      const compId = Number(req.params.id);
      const questionId = Number(req.body?.questionId);
      const requireRevealed = req.body?.requireRevealed === true;
      const direction = String(req.body?.direction || '').trim();
      const tieBreakerParticipantIds: number[] | null = Array.isArray(
        req.body?.tieBreakerParticipantIds,
      )
        ? req.body.tieBreakerParticipantIds.map(Number).filter((n: number) => Number.isFinite(n))
        : null;

      if (!(await canAccessCompetition(req.staff!, compId))) {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }

      const [sessRows, allQRows] = await Promise.all([
        db
          .select()
          .from(liveSessions)
          .where(eq(liveSessions.competitionId, compId))
          .limit(1),
        db
          .select()
          .from(questions)
          .where(eq(questions.competitionId, compId))
          .orderBy(asc(questions.orderIndex), asc(questions.id)),
      ]);
      const sess = sessRows[0];

      if (requireRevealed && sess && sess.currentQuestionId && sess.phase !== 'answer_revealed') {
        res.status(400).json({
          error: 'Reveal the current answer before moving to the next question.',
        });
        return;
      }

      // Mandatory Manual Evaluation Gate: block moving away from a question with pending manual evaluations
      if (sess?.currentQuestionId && sess.currentQuestionId !== questionId) {
        const pendingRows = await db
          .select({ id: answers.id })
          .from(answers)
          .where(
            and(
              eq(answers.competitionId, compId),
              eq(answers.questionId, sess.currentQuestionId),
              eq(answers.evaluationStatus, 'pending_manual'),
            ),
          );
        if (pendingRows.length > 0) {
          res.status(400).json({
            error: 'COMPLETE ALL MANUAL EVALUATIONS BEFORE PROCEEDING.',
            pendingCount: pendingRows.length,
            blockingQuestionId: sess.currentQuestionId,
          });
          return;
        }
      }

      const q = allQRows.find((item) => item.id === questionId);
      if (!q) {
        res.status(404).json({ error: 'Question not found.' });
        return;
      }

      if (!q.isTieBreaker && !q.isReviewed) {
        res.status(400).json({
          error: 'This question must be reviewed and approved before it can be launched.',
        });
        return;
      }

      if (direction === 'next' && !q.isTieBreaker) {
        const reviewedRegular = allQRows.filter((item) => !item.isTieBreaker && item.isReviewed);
        if (sess?.currentQuestionId) {
          const currIdx = reviewedRegular.findIndex((item) => item.id === sess.currentQuestionId);
          const targetIdx = reviewedRegular.findIndex((item) => item.id === q.id);
          if (currIdx >= 0 && (targetIdx <= currIdx || currIdx === reviewedRegular.length - 1)) {
            res.status(400).json({
              error:
                'ALL QUESTIONS COMPLETED! There are no remaining approved questions in this competition.',
            });
            return;
          }
        }
      }

      const now = new Date();
      const durationMs = q.timeLimitSec * 1000;

      wsHub.clearTimer(compId);

      await db
        .update(competitions)
        .set({ status: 'running', updatedAt: now })
        .where(eq(competitions.id, compId));

      await db
        .update(liveSessions)
        .set({
          phase: 'question_ready',
          presentationMode: 'QUESTION',
          currentQuestionId: q.id,
          questionStartedAt: null,
          questionDurationMs: durationMs,
          pausedRemainingMs: null,
          tieBreakerParticipantIdsJson:
            tieBreakerParticipantIds && tieBreakerParticipantIds.length > 0
              ? tieBreakerParticipantIds
              : null,
          updatedAt: now,
        })
        .where(eq(liveSessions.competitionId, compId));

      await wsHub.broadcastSessionState(compId);
      res.json({ ok: true, questionId: q.id });
    } catch (err) {
      console.error('Launch question error:', err);
      res.status(500).json({ error: 'Unable to move to question.' });
    }
  });

  // Pause competition & freeze countdown timer cleanly
  router.post('/competitions/:id/live/pause', requireStaff, async (req: AuthedRequest, res) => {
    try {
      const compId = Number(req.params.id);
      if (!(await canAccessCompetition(req.staff!, compId))) {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }
      wsHub.clearTimer(compId);
      const sessRows = await db
        .select()
        .from(liveSessions)
        .where(eq(liveSessions.competitionId, compId))
        .limit(1);
      const sess = sessRows[0];
      let remainingMs = 0;
      if (sess?.phase === 'question_open' && sess.questionStartedAt) {
        const elapsed = Date.now() - sess.questionStartedAt.getTime();
        remainingMs = Math.max(0, sess.questionDurationMs - elapsed);
      } else if (sess?.pausedRemainingMs) {
        remainingMs = sess.pausedRemainingMs;
      }

      await db
        .update(competitions)
        .set({ status: 'paused', updatedAt: new Date() })
        .where(eq(competitions.id, compId));
      await db
        .update(liveSessions)
        .set({
          phase: 'paused',
          presentationMode: 'PAUSED',
          pausedRemainingMs: remainingMs,
          updatedAt: new Date(),
        })
        .where(eq(liveSessions.competitionId, compId));

      await wsHub.broadcastSessionState(compId);
      res.json({ ok: true, pausedRemainingMs: remainingMs });
    } catch (err) {
      console.error('Pause competition error:', err);
      res.status(500).json({ error: 'Unable to pause competition.' });
    }
  });

  // Resume paused competition preserving exact remaining time
  router.post('/competitions/:id/live/resume', requireStaff, async (req: AuthedRequest, res) => {
    try {
      const compId = Number(req.params.id);
      if (!(await canAccessCompetition(req.staff!, compId))) {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }
      const sessRows = await db
        .select()
        .from(liveSessions)
        .where(eq(liveSessions.competitionId, compId))
        .limit(1);
      const sess = sessRows[0];
      const now = Date.now();
      const remainingMs = sess?.pausedRemainingMs ?? 0;

      await db
        .update(competitions)
        .set({ status: 'running', updatedAt: new Date(now) })
        .where(eq(competitions.id, compId));

      if (sess?.currentQuestionId && remainingMs > 500) {
        const elapsedSoFar = Math.max(0, sess.questionDurationMs - remainingMs);
        const adjustedStart = new Date(now - elapsedSoFar);
        await db
          .update(liveSessions)
          .set({
            phase: 'question_open',
            presentationMode: 'QUESTION',
            questionStartedAt: adjustedStart,
            pausedRemainingMs: null,
            updatedAt: new Date(now),
          })
          .where(eq(liveSessions.competitionId, compId));
        wsHub.scheduleAutoClose(compId, remainingMs, sess.currentQuestionId);
      } else {
        await db
          .update(liveSessions)
          .set({
            phase: sess?.currentQuestionId ? 'question_closed' : 'waiting',
            presentationMode: sess?.currentQuestionId ? 'QUESTION' : 'WELCOME',
            pausedRemainingMs: null,
            updatedAt: new Date(now),
          })
          .where(eq(liveSessions.competitionId, compId));
      }

      await wsHub.broadcastSessionState(compId);
      res.json({ ok: true });
    } catch (err) {
      console.error('Resume competition error:', err);
      res.status(500).json({ error: 'Unable to resume competition.' });
    }
  });

  // Extend timer (+15s, +30s, etc.)
  router.post('/competitions/:id/live/extend', requireStaff, async (req: AuthedRequest, res) => {
    try {
      const compId = Number(req.params.id);
      const extraSec = Math.max(5, Math.min(120, Number(req.body?.extraSeconds) || 15));
      if (!(await canAccessCompetition(req.staff!, compId))) {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }
      const sessRows = await db
        .select()
        .from(liveSessions)
        .where(eq(liveSessions.competitionId, compId))
        .limit(1);
      const sess = sessRows[0];
      if (!sess || !sess.currentQuestionId) {
        res.status(400).json({ error: 'No active question to extend.' });
        return;
      }

      const extraMs = extraSec * 1000;
      const newDurationMs = sess.questionDurationMs + extraMs;
      const now = Date.now();

      if (sess.phase === 'question_open' && sess.questionStartedAt) {
        const remaining = Math.max(0, newDurationMs - (now - sess.questionStartedAt.getTime()));
        await db
          .update(liveSessions)
          .set({ questionDurationMs: newDurationMs, updatedAt: new Date(now) })
          .where(eq(liveSessions.competitionId, compId));
        wsHub.scheduleAutoClose(compId, remaining, sess.currentQuestionId);
      } else if (sess.phase === 'paused') {
        await db
          .update(liveSessions)
          .set({
            questionDurationMs: newDurationMs,
            pausedRemainingMs: (sess.pausedRemainingMs || 0) + extraMs,
            updatedAt: new Date(now),
          })
          .where(eq(liveSessions.competitionId, compId));
      } else if (sess.phase === 'question_closed') {
        // Re-open with extraSec remaining
        const adjustedStart = new Date(now - sess.questionDurationMs);
        await db
          .update(liveSessions)
          .set({
            phase: 'question_open',
            questionStartedAt: adjustedStart,
            questionDurationMs: newDurationMs,
            pausedRemainingMs: null,
            updatedAt: new Date(now),
          })
          .where(eq(liveSessions.competitionId, compId));
        wsHub.scheduleAutoClose(compId, extraMs, sess.currentQuestionId);
      }

      await wsHub.broadcastSessionState(compId);
      res.json({ ok: true });
    } catch (err) {
      console.error('Extend timer error:', err);
      res.status(500).json({ error: 'Unable to extend timer.' });
    }
  });

  // Resolve Integrity Incident (Allow Re-entry OR Keep Locked)
  router.post(
    '/competitions/:id/incidents/:incidentId/resolve',
    requireStaff,
    async (req: AuthedRequest, res) => {
      try {
        const compId = Number(req.params.id);
        const incidentId = Number(req.params.incidentId);
        const action = req.body?.action === 'allow' ? 'allowed' : 'kept_locked';
        if (!(await canAccessCompetition(req.staff!, compId))) {
          res.status(403).json({ error: 'Access denied.' });
          return;
        }

        const incRows = await db
          .select()
          .from(integrityIncidents)
          .where(
            and(
              eq(integrityIncidents.id, incidentId),
              eq(integrityIncidents.competitionId, compId),
            ),
          )
          .limit(1);
        const inc = incRows[0];
        if (!inc) {
          res.status(404).json({ error: 'Incident not found.' });
          return;
        }

        await db
          .update(integrityIncidents)
          .set({
            status: action,
            resolvedBy: req.staff!.name,
            resolvedAt: new Date(),
          })
          .where(eq(integrityIncidents.id, incidentId));

        if (action === 'allowed') {
          // Restore quiz screen without resetting timer!
          await db
            .update(registrations)
            .set({ isLocked: false, lockReason: null, updatedAt: new Date() })
            .where(eq(registrations.id, inc.registrationId));

          wsHub.broadcastToCandidate(inc.registrationId, {
            type: 'registration:unlocked',
          });
        } else {
          await db
            .update(registrations)
            .set({ isLocked: true, updatedAt: new Date() })
            .where(eq(registrations.id, inc.registrationId));

          wsHub.broadcastToCandidate(inc.registrationId, {
            type: 'registration:kept_locked',
          });
        }

        wsHub.broadcastToStaff(compId, {
          type: 'incident:resolved',
          incidentId,
          registrationId: inc.registrationId,
          status: action,
          resolvedBy: req.staff!.name,
        });

        res.json({ ok: true, status: action });
      } catch (err) {
        console.error('Resolve incident error:', err);
        res.status(500).json({ error: 'Unable to resolve incident.' });
      }
    },
  );

  // Direct Lock / Unlock participant from Registered Participants or Live Deck
  router.post(
    '/competitions/:id/registrations/:regId/lock-toggle',
    requireStaff,
    async (req: AuthedRequest, res) => {
      try {
        const compId = Number(req.params.id);
        const regId = Number(req.params.regId);
        const lock = Boolean(req.body?.lock);
        if (!(await canAccessCompetition(req.staff!, compId))) {
          res.status(403).json({ error: 'Access denied.' });
          return;
        }

        await db
          .update(registrations)
          .set({
            isLocked: lock,
            lockReason: lock ? 'manual_quizmaster_lock' : null,
            updatedAt: new Date(),
          })
          .where(and(eq(registrations.id, regId), eq(registrations.competitionId, compId)));

        wsHub.broadcastToCandidate(regId, {
          type: lock ? 'registration:kept_locked' : 'registration:unlocked',
        });
        wsHub.broadcastToStaff(compId, {
          type: 'participant:lock_changed',
          registrationId: regId,
          isLocked: lock,
        });
        res.json({ ok: true, isLocked: lock });
      } catch (err) {
        console.error('Lock toggle error:', err);
        res.status(500).json({ error: 'Unable to update lock state.' });
      }
    },
  );

  // Finalise competition (saves immutable versioned snapshot)
  router.post(
    '/competitions/:id/live/finalise',
    requireStaff,
    async (req: AuthedRequest, res) => {
      try {
        const compId = Number(req.params.id);
        if (!(await canAccessCompetition(req.staff!, compId))) {
          res.status(403).json({ error: 'Access denied.' });
          return;
        }
        const tieBreakerMethod: TieBreakerMethod = [
          'none',
          'answering_time',
          'sudden_death',
          'shared_rank',
        ].includes(req.body?.tieBreakerMethod)
          ? req.body.tieBreakerMethod
          : 'answering_time';
        const notes = String(req.body?.notes || '').trim();

        wsHub.clearTimer(compId);

        const [compRows, regRows, qRows, ansRows, existingSnaps] = await Promise.all([
          db.select().from(competitions).where(eq(competitions.id, compId)).limit(1),
          db
            .select()
            .from(registrations)
            .where(
              and(
                eq(registrations.competitionId, compId),
                eq(registrations.requestStatus, 'approved'),
              ),
            ),
          db.select().from(questions).where(eq(questions.competitionId, compId)),
          db.select().from(answers).where(eq(answers.competitionId, compId)),
          db
            .select({ version: finalisationSnapshots.version })
            .from(finalisationSnapshots)
            .where(eq(finalisationSnapshots.competitionId, compId)),
        ]);

        const comp = compRows[0];
        if (!comp) {
          res.status(404).json({ error: 'Competition not found.' });
          return;
        }

        const qById = new Map(qRows.map((q) => [q.id, q]));
        const { rankings, teamStandings } = computeRankingsAndStandings(
          regRows,
          ansRows.map((a) => ({
            ...a,
            isTieBreaker: Boolean(qById.get(a.questionId)?.isTieBreaker),
            evaluationStatus: a.evaluationStatus,
          })),
          tieBreakerMethod,
          qRows.map((q) => ({
            id: q.id,
            originalMarks: q.originalMarks,
            isTieBreaker: q.isTieBreaker,
          })),
        );

        const nextVersion =
          existingSnaps.reduce((m, s) => Math.max(m, s.version), 0) + 1;

        const snapInserted = await db
          .insert(finalisationSnapshots)
          .values({
            competitionId: compId,
            version: nextVersion,
            finalisedBy: req.staff!.name,
            tieBreakerMethod,
            notes,
            rankingsJson: rankings,
            teamStandingsJson: teamStandings,
            summaryJson: {
              totalParticipants: regRows.length,
              totalQuestions: qRows.length,
              totalAnswersSubmitted: ansRows.length,
              mode: comp.mode,
              scoringModel: 'original_marks_only',
            },
          })
          .returning();

        await db
          .update(competitions)
          .set({ status: 'completed', updatedAt: new Date() })
          .where(eq(competitions.id, compId));

        await db
          .update(liveSessions)
          .set({
            phase: 'completed',
            presentationMode: 'COMPLETED',
            pausedRemainingMs: null,
            updatedAt: new Date(),
          })
          .where(eq(liveSessions.competitionId, compId));

        await wsHub.broadcastSessionState(compId);
        res.status(201).json({
          snapshot: {
            ...snapInserted[0],
            isLegacySpeedBonus: false,
          },
        });
      } catch (err) {
        console.error('Finalise competition error:', err);
        res.status(500).json({ error: 'Unable to finalise competition.' });
      }
    },
  );

  // Resume a previously finalised competition (preserves all previous snapshots!)
  router.post('/competitions/:id/live/reopen', requireStaff, async (req: AuthedRequest, res) => {
    try {
      const compId = Number(req.params.id);
      if (!(await canAccessCompetition(req.staff!, compId))) {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }

      await db
        .update(competitions)
        .set({ status: 'paused', updatedAt: new Date() })
        .where(eq(competitions.id, compId));

      await db
        .update(liveSessions)
        .set({ phase: 'question_closed', presentationMode: 'PAUSED', updatedAt: new Date() })
        .where(eq(liveSessions.competitionId, compId));

      await wsHub.broadcastSessionState(compId);
      res.json({ ok: true });
    } catch (err) {
      console.error('Reopen competition error:', err);
      res.status(500).json({ error: 'Unable to reopen competition.' });
    }
  });

  // ==================== RESULTS, REPORTS & HISTORY ====================

  router.get('/competitions/:id/results', requireStaff, async (req: AuthedRequest, res) => {
    try {
      const compId = Number(req.params.id);
      if (!(await canAccessCompetition(req.staff!, compId))) {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }
      const methodParam = String(req.query.tieBreakerMethod || 'answering_time') as
        | TieBreakerMethod
        | 'speed_bonus';

      const [compRows, regRows, qRows, ansRows, snapRows, auditRows] = await Promise.all([
        db.select().from(competitions).where(eq(competitions.id, compId)).limit(1),
        db
          .select()
          .from(registrations)
          .where(
            and(
              eq(registrations.competitionId, compId),
              eq(registrations.requestStatus, 'approved'),
            ),
          ),
        db
          .select()
          .from(questions)
          .where(eq(questions.competitionId, compId))
          .orderBy(asc(questions.orderIndex), asc(questions.id)),
        db.select().from(answers).where(eq(answers.competitionId, compId)),
        db
          .select()
          .from(finalisationSnapshots)
          .where(eq(finalisationSnapshots.competitionId, compId))
          .orderBy(desc(finalisationSnapshots.version)),
        db
          .select()
          .from(scoringAuditLogs)
          .where(eq(scoringAuditLogs.competitionId, compId))
          .orderBy(desc(scoringAuditLogs.createdAt)),
      ]);

      const comp = compRows[0];
      if (!comp) {
        res.status(404).json({ error: 'Competition not found.' });
        return;
      }

      const qById = new Map(qRows.map((q) => [q.id, q]));
      const regById = new Map(regRows.map((r) => [r.id, r]));

      const latestMethod =
        req.query.tieBreakerMethod && methodParam !== 'none'
          ? methodParam
          : ((snapRows[0]?.tieBreakerMethod as TieBreakerMethod) || 'answering_time');

      const { rankings, teamStandings, tiedGroups } = computeRankingsAndStandings(
        regRows,
        ansRows.map((a) => ({
          ...a,
          isTieBreaker: Boolean(qById.get(a.questionId)?.isTieBreaker),
          evaluationStatus: a.evaluationStatus,
        })),
        latestMethod,
        qRows.map((q) => ({
          id: q.id,
          originalMarks: q.originalMarks,
          isTieBreaker: q.isTieBreaker,
        })),
      );

      const questionAnalytics = qRows.map((q) => {
        const qAns = ansRows.filter((a) => a.questionId === q.id);
        const correct = qAns.filter((a) => a.isCorrect || a.evaluationStatus === 'manual_full');
        const evalSummary = computeQuestionEvaluationSummary(
          q.id,
          q.questionType,
          q.contentJson || {},
          qAns,
        );
        const avgTime =
          qAns.length > 0
            ? Math.round(qAns.reduce((s, a) => s + a.elapsedMs, 0) / qAns.length)
            : 0;
        return {
          questionId: q.id,
          orderIndex: q.orderIndex,
          questionType: q.questionType,
          questionText: q.questionText,
          originalMarks: q.originalMarks,
          timeLimitSec: q.timeLimitSec,
          isTieBreaker: q.isTieBreaker,
          totalResponses: qAns.length,
          correctResponses: correct.length,
          autoCorrectCount: evalSummary.autoCorrectCount,
          manualEvaluatedCount: evalSummary.manualEvaluatedCount,
          pendingEvaluationCount: evalSummary.pendingCount,
          accuracyPercent:
            qAns.length > 0 ? Math.round((correct.length / qAns.length) * 100) : 0,
          avgElapsedMs: avgTime,
        };
      });

      const answerLedger = ansRows.map((a) => {
        const reg = regById.get(a.registrationId);
        const q = qById.get(a.questionId);
        const origMarks = a.originalMarks || q?.originalMarks || 0;
        return {
          id: a.id,
          registrationId: a.registrationId,
          participantCode: reg?.participantCode || '—',
          members: reg?.membersJson || [],
          questionId: a.questionId,
          questionOrder: q?.orderIndex || 0,
          questionText: q?.questionText || '',
          questionType: q?.questionType || '',
          isTieBreaker: Boolean(q?.isTieBreaker),
          answerJson: a.answerJson,
          isCorrect: a.isCorrect,
          elapsedMs: a.elapsedMs,
          originalMarks: origMarks,
          totalMarks: a.totalMarks,
          evaluationMethod: (a.evaluationMethod || 'automatic') as AnswerEvaluationMethod,
          evaluationStatus: (a.evaluationStatus || (a.isCorrect ? 'auto_correct' : 'auto_incorrect')) as AnswerEvaluationStatus,
          evaluatedBy: a.evaluatedBy ?? null,
          evaluatedByRole: a.evaluatedByRole ?? null,
          evaluatedAt: a.evaluatedAt ? a.evaluatedAt.toISOString() : null,
          evaluationNotes: a.evaluationNotes || '',
          evaluationHistory: a.evaluationHistoryJson || [],
          submittedAt: a.submittedAt,
        };
      });

      res.json({
        competition: sanitizeCompetition(comp),
        questions: qRows.map((q) => ({
          id: q.id,
          orderIndex: q.orderIndex,
          questionType: q.questionType,
          questionText: q.questionText,
          originalMarks: q.originalMarks,
          timeLimitSec: q.timeLimitSec,
          isTieBreaker: q.isTieBreaker,
        })),
        rankings,
        teamStandings,
        tiedGroups,
        questionAnalytics,
        answerLedger,
        snapshots: snapRows.map((s) => ({
          ...s,
          isLegacySpeedBonus: isSnapshotLegacySpeedBonus(s),
        })),
        scoringAuditLogs: auditRows,
      });
    } catch (err) {
      console.error('Get results error:', err);
      res.status(500).json({ error: 'Unable to load competition results.' });
    }
  });

  router.get('/history/snapshots', requireStaff, async (req: AuthedRequest, res) => {
    try {
      const staff = req.staff!;
      let compRows = await withDbRetry(() => db.select().from(competitions));
      if (staff.role === 'quizmaster') {
        const assigned = await getAssignedCompetitionIds(staff.id);
        compRows = compRows.filter((c) => assigned.includes(c.id));
      }
      const compIds = compRows.map((c) => c.id);
      if (compIds.length === 0) {
        res.json({ snapshots: [] });
        return;
      }

      const compById = new Map(compRows.map((c) => [c.id, c]));
      const snaps = await withDbRetry(() =>
        db
          .select()
          .from(finalisationSnapshots)
          .where(inArray(finalisationSnapshots.competitionId, compIds))
          .orderBy(desc(finalisationSnapshots.createdAt)),
      );

      res.json({
        snapshots: snaps.map((s) => ({
          ...s,
          isLegacySpeedBonus: isSnapshotLegacySpeedBonus(s),
          competitionName: compById.get(s.competitionId)?.name || 'Competition',
          competitionMode: compById.get(s.competitionId)?.mode || 'individual',
        })),
      });
    } catch (err) {
      console.error('History snapshots error:', err);
      res.status(500).json({ error: 'Unable to load competition history.' });
    }
  });

  // ==================== PLATFORM SETTINGS (ADMIN ONLY) ====================

  router.get('/settings', requireAdmin, async (_req, res) => {
    try {
      const rows = await db.select().from(platformSettings);
      const settings: Record<string, unknown> = {
        eventName: 'NOOR SHOW 26',
        tagline: 'Rekindle the Legacy',
        defaultQuestionTimeLimitSec: 30,
        defaultQuestionMarks: 10,
        strictFullScreenPrompt: true,
        integrityLockEnabled: true,
      };
      for (const r of rows) {
        Object.assign(settings, r.valueJson);
      }
      delete settings.defaultSpeedBonusCapPercent;
      res.json({ settings });
    } catch (err) {
      console.error('Get settings error:', err);
      res.status(500).json({ error: 'Unable to load platform settings.' });
    }
  });

  router.put('/settings', requireAdmin, async (req, res) => {
    try {
      const payload = {
        eventName: String(req.body?.eventName || 'NOOR SHOW 26').trim(),
        tagline: String(req.body?.tagline || 'Rekindle the Legacy').trim(),
        defaultQuestionTimeLimitSec: Math.max(
          5,
          Math.min(300, Number(req.body?.defaultQuestionTimeLimitSec ?? 30)),
        ),
        defaultQuestionMarks: Math.max(
          1,
          Math.min(500, Number(req.body?.defaultQuestionMarks ?? 10)),
        ),
        strictFullScreenPrompt: Boolean(req.body?.strictFullScreenPrompt ?? true),
        integrityLockEnabled: Boolean(req.body?.integrityLockEnabled ?? true),
      };

      await db
        .insert(platformSettings)
        .values({ key: 'global', valueJson: payload, updatedAt: new Date() })
        .onConflictDoUpdate({
          target: platformSettings.key,
          set: { valueJson: payload, updatedAt: new Date() },
        });

      res.json({ settings: payload });
    } catch (err) {
      console.error('Save settings error:', err);
      res.status(500).json({ error: 'Unable to save platform settings.' });
    }
  });

  // ==================== PUBLIC HOMEPAGE SHOWCASE ====================

  router.get('/public/showcase', async (_req, res) => {
    try {
      await ensureDatabaseSchema();
      const [compRows, snapRows] = await Promise.all([
        withDbRetry(() =>
          db
            .select({
              id: competitions.id,
              name: competitions.name,
              description: competitions.description,
              category: competitions.category,
              mode: competitions.mode,
              teamSize: competitions.teamSize,
              status: competitions.status,
              scheduledAt: competitions.scheduledAt,
              createdAt: competitions.createdAt,
            })
            .from(competitions)
            .orderBy(desc(competitions.createdAt)),
        ),
        withDbRetry(() =>
          db
            .select({
              id: finalisationSnapshots.id,
              competitionId: finalisationSnapshots.competitionId,
              version: finalisationSnapshots.version,
              rankingsJson: finalisationSnapshots.rankingsJson,
              teamStandingsJson: finalisationSnapshots.teamStandingsJson,
              createdAt: finalisationSnapshots.createdAt,
            })
            .from(finalisationSnapshots)
            .orderBy(desc(finalisationSnapshots.createdAt))
            .limit(8),
        ),
      ]);

      const compNameById = new Map(compRows.map((c) => [c.id, c.name]));
      const results = snapRows.map((snap) => {
        const rankings = Array.isArray(snap.rankingsJson)
          ? (snap.rankingsJson as Array<Record<string, unknown>>)
              .slice(0, 3)
              .map((r) => ({
                rank: Number(r.rank || 0),
                participantCode: String(r.participantCode || ''),
                teams: Array.isArray(r.teams) ? r.teams.map(String) : [],
                totalScore: Number(r.totalScore || 0),
              }))
          : [];
        const teamStandings = Array.isArray(snap.teamStandingsJson)
          ? (snap.teamStandingsJson as Array<Record<string, unknown>>).map((t) => ({
              team: String(t.team || ''),
              totalScore: Number(t.totalScore || 0),
              participantsCount: Number(t.participantsCount || 0),
            }))
          : [];
        return {
          id: snap.id,
          competitionId: snap.competitionId,
          competitionName: compNameById.get(snap.competitionId) || 'NOOR SHOW 26 Quiz',
          version: snap.version,
          createdAt: snap.createdAt,
          podium: rankings,
          teamStandings,
        };
      });

      res.json({
        competitions: compRows,
        results,
      });
    } catch (err) {
      console.error('Public showcase error:', err);
      res.status(503).json({ competitions: [], results: [] });
    }
  });

  return router;
}
