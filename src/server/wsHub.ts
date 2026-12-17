import crypto from 'crypto';
import type { Server as HttpServer } from 'http';
import { WebSocketServer, WebSocket } from 'ws';
import { and, asc, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { answers, competitions, liveSessions, questions, registrations } from '../db/schema.ts';
import { canAccessCompetition, verifyStaffToken } from './auth.ts';
import {
  buildAscendingTvScoreboard,
  computeQuestionEvaluationSummary,
  resolveBasePresentationMode,
  resolveEffectivePresentationMode,
} from './scoring.ts';

interface ClientMeta {
  ws: WebSocket;
  role: 'staff' | 'candidate' | 'tv';
  competitionId: number;
  registrationId?: number;
  staffName?: string;
}

class LiveWsHub {
  private wss: WebSocketServer | null = null;
  private clients = new Set<ClientMeta>();
  private timers = new Map<number, NodeJS.Timeout>();

  init(server: HttpServer) {
    this.wss = new WebSocketServer({ noServer: true });

    server.on('upgrade', (req, socket, head) => {
      try {
        const parsed = new URL(req.url || '/', 'http://localhost:3000');
        if (parsed.pathname !== '/ws') {
          return;
        }
        this.wss!.handleUpgrade(req, socket, head, (ws) => {
          this.wss!.emit('connection', ws, req);
        });
      } catch {
        socket.destroy();
      }
    });

    this.wss.on('connection', async (ws, req) => {
      try {
        const url = new URL(req.url || '/ws', 'http://localhost:3000');
        const role = url.searchParams.get('role');
        const compId = Number(url.searchParams.get('competitionId'));
        const token = url.searchParams.get('token') || '';

        if (!Number.isFinite(compId) || compId <= 0) {
          ws.close(1008, 'Invalid competitionId');
          return;
        }

        let meta: ClientMeta | null = null;

        if (role === 'staff') {
          const staff = await verifyStaffToken(token);
          if (!staff) {
            ws.close(1008, 'Unauthorized staff');
            return;
          }
          const allowed = await canAccessCompetition(staff, compId);
          if (!allowed) {
            ws.close(1008, 'Forbidden competition');
            return;
          }
          meta = {
            ws,
            role: 'staff',
            competitionId: compId,
            staffName: staff.name,
          };
        } else if (role === 'candidate') {
          if (!token) {
            ws.close(1008, 'Missing candidate token');
            return;
          }
          const regRows = await db
            .select()
            .from(registrations)
            .where(eq(registrations.sessionToken, token))
            .limit(1);
          const reg = regRows[0];
          if (!reg || reg.competitionId !== compId) {
            ws.close(1008, 'Invalid candidate session');
            return;
          }
          meta = {
            ws,
            role: 'candidate',
            competitionId: compId,
            registrationId: reg.id,
          };
        } else if (role === 'tv') {
          if (!token) {
            ws.close(1008, 'Missing TV display token');
            return;
          }
          const compRows = await db
            .select({ id: competitions.id, tvToken: competitions.tvToken })
            .from(competitions)
            .where(eq(competitions.id, compId))
            .limit(1);
          const comp = compRows[0];
          const expected = comp?.tvToken || '';
          const a = Buffer.from(expected);
          const b = Buffer.from(token);
          if (!expected || a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
            ws.close(1008, 'Invalid TV display token');
            return;
          }
          meta = {
            ws,
            role: 'tv',
            competitionId: compId,
          };
        } else {
          ws.close(1008, 'Unknown role');
          return;
        }

        this.clients.add(meta);

        // Broadcast updated presence if candidate joined
        if (meta.role === 'candidate') {
          this.broadcastPresence(compId);
        }

        // Send immediate server clock sync
        this.safeSend(ws, {
          type: 'connected',
          serverNow: Date.now(),
          connectedRegistrationIds: this.getConnectedRegistrationIds(compId),
        });

        ws.on('message', (raw) => {
          try {
            const msg = JSON.parse(String(raw));
            if (msg?.type === 'ping') {
              this.safeSend(ws, { type: 'pong', serverNow: Date.now() });
            }
          } catch {
            // ignore malformed heartbeat
          }
        });

        ws.on('close', () => {
          if (meta) {
            this.clients.delete(meta);
            if (meta.role === 'candidate') {
              this.broadcastPresence(meta.competitionId);
            }
          }
        });

        ws.on('error', () => {
          if (meta) {
            this.clients.delete(meta);
          }
        });
      } catch (err) {
        console.error('WS connection error:', err);
        ws.close(1011, 'Server error');
      }
    });
  }

  private safeSend(ws: WebSocket, payload: Record<string, unknown>) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  }

  getConnectedRegistrationIds(competitionId: number): number[] {
    const ids = new Set<number>();
    for (const c of this.clients) {
      if (
        c.role === 'candidate' &&
        c.competitionId === competitionId &&
        c.registrationId &&
        c.ws.readyState === WebSocket.OPEN
      ) {
        ids.add(c.registrationId);
      }
    }
    return Array.from(ids);
  }

  broadcastPresence(competitionId: number) {
    const connectedRegistrationIds = this.getConnectedRegistrationIds(competitionId);
    this.broadcastToStaff(competitionId, {
      type: 'presence:updated',
      competitionId,
      connectedRegistrationIds,
      serverNow: Date.now(),
    });
  }

  broadcastToStaff(competitionId: number, payload: Record<string, unknown>) {
    for (const c of this.clients) {
      if (c.role === 'staff' && c.competitionId === competitionId) {
        this.safeSend(c.ws, payload);
      }
    }
  }

  broadcastToCandidate(registrationId: number, payload: Record<string, unknown>) {
    for (const c of this.clients) {
      if (c.role === 'candidate' && c.registrationId === registrationId) {
        this.safeSend(c.ws, payload);
      }
    }
  }

  broadcastToTv(competitionId: number, payload: Record<string, unknown>) {
    for (const c of this.clients) {
      if (c.role === 'tv' && c.competitionId === competitionId) {
        this.safeSend(c.ws, payload);
      }
    }
  }

  broadcastToAllInCompetition(
    competitionId: number,
    staffPayload: Record<string, unknown>,
    candidatePayload?: Record<string, unknown>,
    tvPayload?: Record<string, unknown>,
  ) {
    for (const c of this.clients) {
      if (c.competitionId !== competitionId) continue;
      if (c.role === 'staff') {
        this.safeSend(c.ws, staffPayload);
      } else if (c.role === 'tv') {
        this.safeSend(c.ws, tvPayload ?? candidatePayload ?? staffPayload);
      } else {
        this.safeSend(c.ws, candidatePayload ?? staffPayload);
      }
    }
  }

  async getTvScoreboard(competitionId: number) {
    const [approvedRegs, compAnswers] = await Promise.all([
      db
        .select({
          id: registrations.id,
          participantCode: registrations.participantCode,
        })
        .from(registrations)
        .where(
          and(
            eq(registrations.competitionId, competitionId),
            eq(registrations.requestStatus, 'approved'),
          ),
        ),
      db
        .select({
          registrationId: answers.registrationId,
          totalMarks: answers.totalMarks,
        })
        .from(answers)
        .where(eq(answers.competitionId, competitionId)),
    ]);
    return buildAscendingTvScoreboard(approvedRegs, compAnswers);
  }

  async broadcastTvScoreboard(competitionId: number) {
    const tvScoreboard = await this.getTvScoreboard(competitionId);
    const payload = {
      type: 'tv:scoreboard_updated',
      competitionId,
      tvScoreboard,
      serverNow: Date.now(),
    };
    this.broadcastToStaff(competitionId, payload);
    this.broadcastToTv(competitionId, payload);
  }

  async getSubmissionProgress(
    competitionId: number,
    questionId: number | null,
    tieBreakerParticipantIds?: number[] | null,
  ): Promise<{ answeredCount: number; eligibleCount: number; allParticipantsAnswered: boolean }> {
    const approvedRegs = await db
      .select({ id: registrations.id })
      .from(registrations)
      .where(
        and(
          eq(registrations.competitionId, competitionId),
          eq(registrations.requestStatus, 'approved'),
        ),
      );

    const restrictedIds =
      Array.isArray(tieBreakerParticipantIds) && tieBreakerParticipantIds.length > 0
        ? new Set(tieBreakerParticipantIds)
        : null;

    const eligibleIds = new Set(
      approvedRegs
        .filter((r) => !restrictedIds || restrictedIds.has(r.id))
        .map((r) => r.id),
    );
    const eligibleCount = eligibleIds.size;

    if (!questionId || eligibleCount === 0) {
      return {
        answeredCount: 0,
        eligibleCount,
        allParticipantsAnswered: false,
      };
    }

    const ansRows = await db
      .select({ registrationId: answers.registrationId })
      .from(answers)
      .where(
        and(
          eq(answers.competitionId, competitionId),
          eq(answers.questionId, questionId),
        ),
      );

    const answeredEligible = new Set<number>();
    for (const row of ansRows) {
      if (eligibleIds.has(row.registrationId)) {
        answeredEligible.add(row.registrationId);
      }
    }
    const answeredCount = answeredEligible.size;
    return {
      answeredCount,
      eligibleCount,
      allParticipantsAnswered: eligibleCount > 0 && answeredCount >= eligibleCount,
    };
  }

  scheduleAutoClose(competitionId: number, delayMs: number, questionId: number) {
    this.clearTimer(competitionId);
    const safeDelay = Math.max(200, delayMs + 250);
    const handle = setTimeout(async () => {
      try {
        const closed = await db
          .update(liveSessions)
          .set({
            phase: 'question_closed',
            pausedRemainingMs: 0,
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(liveSessions.competitionId, competitionId),
              eq(liveSessions.currentQuestionId, questionId),
              eq(liveSessions.phase, 'question_open'),
            ),
          )
          .returning();

        if (closed.length > 0) {
          await this.broadcastSessionState(competitionId);
        }
      } catch (err) {
        console.error('Auto-close timer error:', err);
      }
    }, safeDelay);
    this.timers.set(competitionId, handle);
  }

  clearTimer(competitionId: number) {
    const existing = this.timers.get(competitionId);
    if (existing) {
      clearTimeout(existing);
      this.timers.delete(competitionId);
    }
  }

  async broadcastSessionState(competitionId: number) {
    const compRows = await db
      .select()
      .from(competitions)
      .where(eq(competitions.id, competitionId))
      .limit(1);
    const comp = compRows[0];
    if (!comp) return;

    const [sessRows, allQRows, compAnsRows, tvScoreboard] = await Promise.all([
      db
        .select()
        .from(liveSessions)
        .where(eq(liveSessions.competitionId, competitionId))
        .limit(1),
      db
        .select()
        .from(questions)
        .where(eq(questions.competitionId, competitionId))
        .orderBy(asc(questions.orderIndex), asc(questions.id)),
      db
        .select({
          questionId: answers.questionId,
          evaluationStatus: answers.evaluationStatus,
          isCorrect: answers.isCorrect,
        })
        .from(answers)
        .where(eq(answers.competitionId, competitionId)),
      this.getTvScoreboard(competitionId),
    ]);
    const sess = sessRows[0];

    let currentQuestion: Record<string, unknown> | null = null;
    let questionNumber = 0;
    const reviewedRegularQuestions = allQRows.filter((q) => !q.isTieBreaker && q.isReviewed);
    const unreviewedQuestionCount = allQRows.filter((q) => !q.isTieBreaker && !q.isReviewed).length;
    const totalQuestions = reviewedRegularQuestions.length;
    let isLastReviewedRegular = false;

    if (sess?.currentQuestionId) {
      const found = allQRows.find((q) => q.id === sess.currentQuestionId);
      if (found) {
        currentQuestion = found as unknown as Record<string, unknown>;
        if (!found.isTieBreaker) {
          const regIdx = reviewedRegularQuestions.findIndex((q) => q.id === found.id);
          questionNumber = regIdx >= 0 ? regIdx + 1 : 0;
          isLastReviewedRegular =
            regIdx >= 0 && regIdx === reviewedRegularQuestions.length - 1;
        } else {
          questionNumber = reviewedRegularQuestions.length;
        }
      }
    }

    const phase = sess?.phase || 'waiting';
    const questionsCompleted = Boolean(
      phase === 'answer_revealed' && isLastReviewedRegular && totalQuestions > 0,
    );
    const presentationMode = resolveEffectivePresentationMode(
      comp.status,
      phase,
      sess?.presentationMode,
    );
    const candidatePresentationMode = resolveBasePresentationMode(comp.status, phase);

    const progress = await this.getSubmissionProgress(
      competitionId,
      sess?.currentQuestionId || null,
      sess?.tieBreakerParticipantIdsJson ?? null,
    );

    const manualEvaluationSummary = currentQuestion
      ? computeQuestionEvaluationSummary(
          Number(currentQuestion.id),
          String(currentQuestion.questionType),
          currentQuestion.contentJson as Record<string, unknown>,
          compAnsRows,
        )
      : null;

    const baseSession = {
      competitionId,
      status: comp.status,
      phase,
      currentQuestionId: sess?.currentQuestionId || null,
      questionNumber,
      totalQuestions,
      questionsCompleted,
      unreviewedQuestionCount,
      questionStartedAt: sess?.questionStartedAt ? sess.questionStartedAt.toISOString() : null,
      questionDurationMs: sess?.questionDurationMs ?? 30000,
      pausedRemainingMs: sess?.pausedRemainingMs ?? null,
      tieBreakerParticipantIds: sess?.tieBreakerParticipantIdsJson ?? null,
      answeredCount: progress.answeredCount,
      eligibleCount: progress.eligibleCount,
      allParticipantsAnswered: progress.allParticipantsAnswered,
      serverNow: Date.now(),
    };

    // Strip correctAnswerJson and explanation for candidate & TV devices until Show Answer!
    const isRevealed = baseSession.phase === 'answer_revealed';
    const candidateQuestion = currentQuestion
      ? {
          id: currentQuestion.id,
          competitionId: currentQuestion.competitionId,
          orderIndex: currentQuestion.orderIndex,
          questionType: currentQuestion.questionType,
          questionText: currentQuestion.questionText,
          contentJson: currentQuestion.contentJson,
          timeLimitSec: currentQuestion.timeLimitSec,
          originalMarks: currentQuestion.originalMarks,
          mediaUrl: currentQuestion.mediaUrl,
          mediaType: currentQuestion.mediaType,
          isTieBreaker: currentQuestion.isTieBreaker,
          ...(isRevealed
            ? {
                correctAnswerJson: currentQuestion.correctAnswerJson,
                explanation: currentQuestion.explanation,
              }
            : {}),
        }
      : null;

    this.broadcastToAllInCompetition(
      competitionId,
      {
        type: 'session:updated',
        session: {
          ...baseSession,
          presentationMode,
          tvScoreboard,
          currentQuestion,
          manualEvaluationSummary,
        },
      },
      {
        type: 'session:updated',
        session: {
          ...baseSession,
          presentationMode: candidatePresentationMode,
          currentQuestion: candidateQuestion,
        },
      },
      {
        type: 'session:updated',
        session: {
          ...baseSession,
          presentationMode,
          tvScoreboard,
          currentQuestion: candidateQuestion,
        },
      },
    );
  }
}

export const wsHub = new LiveWsHub();
