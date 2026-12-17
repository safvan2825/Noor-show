import type {
  AnswerEvaluationStatus,
  NoorShowTeam,
  PresentationMode,
  QuestionContent,
  QuestionEvaluationSummary,
  QuestionType,
  RankingEntry,
  RegistrationMember,
  TeamStanding,
  TieBreakerMethod,
  TvScoreboardRow,
} from '../types/quiz.ts';
import { NOOR_SHOW_TEAMS } from '../types/quiz.ts';

export function resolveBasePresentationMode(
  status: string,
  phase: string,
): PresentationMode {
  if (status === 'completed' || phase === 'completed') return 'COMPLETED';
  if (status === 'upcoming' || phase === 'waiting') return 'WELCOME';
  if (phase === 'paused' || status === 'paused') return 'PAUSED';
  if (phase === 'answer_revealed') return 'ANSWER_REVEAL';
  return 'QUESTION';
}

export function resolveEffectivePresentationMode(
  status: string,
  phase: string,
  storedMode?: string | null,
): PresentationMode {
  if (storedMode === 'SCOREBOARD') return 'SCOREBOARD';
  return resolveBasePresentationMode(status, phase);
}

export function buildAscendingTvScoreboard(
  approvedRegistrations: { id: number; participantCode: string | null }[],
  answerRows: { registrationId: number; totalMarks: number }[],
): TvScoreboardRow[] {
  const totals = new Map<number, number>();
  for (const a of answerRows) {
    totals.set(a.registrationId, (totals.get(a.registrationId) || 0) + Number(a.totalMarks || 0));
  }
  return approvedRegistrations
    .map((r) => ({
      registrationId: r.id,
      participantCode: r.participantCode || '—',
      totalMarks: Number((totals.get(r.id) || 0).toFixed(2)),
    }))
    .sort((a, b) =>
      a.participantCode.localeCompare(b.participantCode, undefined, {
        numeric: true,
        sensitivity: 'base',
      }),
    );
}

function normText(v: unknown): string {
  return String(v ?? '')
    .normalize('NFKC')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

export function normalizeTypedAnswer(v: unknown): string {
  return normText(v);
}

export function isTypedAnswerQuestion(
  questionType: string,
  contentJson?: QuestionContent | Record<string, unknown> | null,
): boolean {
  if (questionType === 'fill_blank' || questionType === 'one_word') return true;
  if (questionType === 'image_based' || questionType === 'audio_based') {
    return contentJson?.responseSubtype === 'one_word';
  }
  return false;
}

export function getAcceptedTypedAnswers(
  contentJson: QuestionContent | Record<string, unknown> | null | undefined,
  correctAnswerJson: unknown,
): {
  officialAnswer: string;
  additionalAcceptedAnswers: string[];
  allAccepted: string[];
} {
  let rawPrimaryList: string[] = [];
  if (Array.isArray(correctAnswerJson)) {
    rawPrimaryList = correctAnswerJson.map((v) => String(v ?? '').trim()).filter(Boolean);
  } else {
    const str = String(correctAnswerJson ?? '').trim();
    if (str) {
      rawPrimaryList = str
        .split('|')
        .map((s) => s.trim())
        .filter(Boolean);
    }
  }

  const officialAnswer = rawPrimaryList[0] || '';
  const extraFromJson = Array.isArray(contentJson?.acceptedAnswers)
    ? (contentJson!.acceptedAnswers as unknown[])
        .map((v) => String(v ?? '').trim())
        .filter(Boolean)
    : [];

  const seen = new Set<string>();
  if (officialAnswer) {
    seen.add(normalizeTypedAnswer(officialAnswer));
  }

  const additionalAcceptedAnswers: string[] = [];
  for (const candidate of [...rawPrimaryList.slice(1), ...extraFromJson]) {
    const norm = normalizeTypedAnswer(candidate);
    if (!norm || seen.has(norm)) continue;
    seen.add(norm);
    additionalAcceptedAnswers.push(candidate);
  }

  const allAccepted = officialAnswer
    ? [officialAnswer, ...additionalAcceptedAnswers]
    : additionalAcceptedAnswers;

  return {
    officialAnswer,
    additionalAcceptedAnswers,
    allAccepted,
  };
}

export function evaluateTypedAnswer(
  contentJson: QuestionContent | Record<string, unknown> | null | undefined,
  correctAnswerJson: unknown,
  submittedAnswer: unknown,
): {
  matched: boolean;
  normalizedSubmitted: string;
  officialAnswer: string;
  additionalAcceptedAnswers: string[];
  allAccepted: string[];
} {
  const { officialAnswer, additionalAcceptedAnswers, allAccepted } = getAcceptedTypedAnswers(
    contentJson,
    correctAnswerJson,
  );
  const normalizedSubmitted = normalizeTypedAnswer(submittedAnswer);
  if (!normalizedSubmitted) {
    return {
      matched: false,
      normalizedSubmitted,
      officialAnswer,
      additionalAcceptedAnswers,
      allAccepted,
    };
  }
  const matched = allAccepted.some((ans) => normalizeTypedAnswer(ans) === normalizedSubmitted);
  return {
    matched,
    normalizedSubmitted,
    officialAnswer,
    additionalAcceptedAnswers,
    allAccepted,
  };
}

export function evaluateAnswer(
  questionType: QuestionType,
  contentJson: Record<string, unknown>,
  correctAnswerJson: unknown,
  submittedAnswer: unknown,
): boolean {
  if (submittedAnswer === null || submittedAnswer === undefined) return false;

  if (isTypedAnswerQuestion(questionType, contentJson)) {
    return evaluateTypedAnswer(contentJson, correctAnswerJson, submittedAnswer).matched;
  }

  const effectiveType: QuestionType =
    questionType === 'image_based' || questionType === 'audio_based'
      ? ((contentJson?.responseSubtype as QuestionType) || 'mcq')
      : questionType;

  switch (effectiveType) {
    case 'mcq':
    case 'odd_one_out':
    case 'true_false': {
      return normText(submittedAnswer) === normText(correctAnswerJson);
    }

    case 'multi_select': {
      const expected = Array.isArray(correctAnswerJson)
        ? correctAnswerJson.map(normText).filter(Boolean).sort()
        : [normText(correctAnswerJson)].filter(Boolean);
      const actual = Array.isArray(submittedAnswer)
        ? submittedAnswer.map(normText).filter(Boolean).sort()
        : [];
      if (expected.length === 0 || expected.length !== actual.length) return false;
      return expected.every((val, idx) => val === actual[idx]);
    }

    case 'fill_blank':
    case 'one_word': {
      return evaluateTypedAnswer(contentJson, correctAnswerJson, submittedAnswer).matched;
    }

    case 'order': {
      const expected = Array.isArray(correctAnswerJson)
        ? correctAnswerJson.map(normText)
        : [];
      const actual = Array.isArray(submittedAnswer)
        ? submittedAnswer.map(normText)
        : [];
      if (expected.length === 0 || expected.length !== actual.length) return false;
      return expected.every((val, idx) => val === actual[idx]);
    }

    case 'match': {
      if (
        typeof correctAnswerJson !== 'object' ||
        correctAnswerJson === null ||
        typeof submittedAnswer !== 'object' ||
        submittedAnswer === null
      ) {
        return false;
      }
      const expectedMap = correctAnswerJson as Record<string, unknown>;
      const actualMap = submittedAnswer as Record<string, unknown>;
      const keys = Object.keys(expectedMap);
      if (keys.length === 0) return false;
      return keys.every((k) => normText(actualMap[k]) === normText(expectedMap[k]));
    }

    default:
      return normText(submittedAnswer) === normText(correctAnswerJson);
  }
}

export function computeQuestionEvaluationSummary(
  questionId: number,
  questionType: string,
  contentJson: Record<string, unknown> | null | undefined,
  answerRows: {
    questionId: number;
    evaluationStatus?: string | null;
    isCorrect?: boolean;
  }[],
): QuestionEvaluationSummary {
  const isTyped = isTypedAnswerQuestion(questionType, contentJson);
  const rows = answerRows.filter((a) => a.questionId === questionId);

  let autoCorrectCount = 0;
  let manualFullCount = 0;
  let manualPartialCount = 0;
  let manualRejectedCount = 0;
  let pendingCount = 0;

  for (const r of rows) {
    const status = (r.evaluationStatus || (r.isCorrect ? 'auto_correct' : 'auto_incorrect')) as AnswerEvaluationStatus;
    if (status === 'auto_correct') autoCorrectCount += 1;
    else if (status === 'manual_full') manualFullCount += 1;
    else if (status === 'manual_partial') manualPartialCount += 1;
    else if (status === 'manual_rejected') manualRejectedCount += 1;
    else if (status === 'pending_manual') pendingCount += 1;
  }

  const totalSubmitted = rows.length;
  const manualEvaluatedCount = manualFullCount + manualPartialCount + manualRejectedCount;
  const completedCount = totalSubmitted - pendingCount;
  const completionPercent =
    totalSubmitted > 0 ? Math.round((completedCount / totalSubmitted) * 100) : 100;

  return {
    questionId,
    isTypedQuestion: isTyped,
    totalSubmitted,
    autoCorrectCount,
    manualFullCount,
    manualPartialCount,
    manualRejectedCount,
    manualEvaluatedCount,
    pendingCount,
    completedCount,
    completionPercent,
    allEvaluated: pendingCount === 0,
  };
}

/**
 * Original Marks Only scoring:
 * - Correct answer: full originalMarks assigned to the question
 * - Incorrect or unanswered: 0 marks (no negative marking, no speed bonus)
 */
export function calculateQuestionScore(params: {
  isCorrect: boolean;
  originalMarks: number;
}): {
  originalMarks: number;
  totalMarks: number;
} {
  const originalMarks = Number((Math.max(0, Number(params.originalMarks) || 0)).toFixed(2));
  const totalMarks = params.isCorrect ? originalMarks : 0;
  return {
    originalMarks,
    totalMarks,
  };
}

export interface ScoringInputRegistration {
  id: number;
  participantCode: string | null;
  membersJson: RegistrationMember[];
}

export interface ScoringInputAnswer {
  registrationId: number;
  questionId: number;
  isCorrect: boolean;
  elapsedMs: number;
  totalMarks: number;
  isTieBreaker: boolean;
  evaluationStatus?: AnswerEvaluationStatus | string | null;
}

export interface ScoringQuestionSummary {
  id: number;
  originalMarks: number;
  isTieBreaker: boolean;
}

export function computeRankingsAndStandings(
  approvedRegistrations: ScoringInputRegistration[],
  answerRows: ScoringInputAnswer[],
  tieBreakerMethod: TieBreakerMethod | 'speed_bonus' = 'answering_time',
  questionSummaries: ScoringQuestionSummary[] = [],
): {
  rankings: RankingEntry[];
  teamStandings: TeamStanding[];
  tiedGroups: { rank: number; registrationIds: number[]; participantCodes: string[]; score: number }[];
} {
  const byReg = new Map<number, ScoringInputAnswer[]>();
  for (const a of answerRows) {
    const arr = byReg.get(a.registrationId) || [];
    arr.push(a);
    byReg.set(a.registrationId, arr);
  }

  const regularQuestions = questionSummaries.filter((q) => !q.isTieBreaker);
  const totalRegularQuestions = regularQuestions.length;
  const maxPossibleScore = Number(
    regularQuestions
      .reduce((sum, q) => sum + Math.max(0, Number(q.originalMarks) || 0), 0)
      .toFixed(2),
  );

  const rawEntries: RankingEntry[] = approvedRegistrations.map((reg) => {
    const list = byReg.get(reg.id) || [];
    let regularMarks = 0;
    let tieBreakerMarks = 0;
    let correctCount = 0;
    let incorrectCount = 0;
    let regularAnsweredCount = 0;
    let totalElapsedMs = 0;

    for (const a of list) {
      if (a.isTieBreaker) {
        tieBreakerMarks += Number(a.totalMarks || 0);
      } else {
        regularMarks += Number(a.totalMarks || 0);
        regularAnsweredCount += 1;
      }
      const status = a.evaluationStatus;
      if (a.isCorrect || status === 'auto_correct' || status === 'manual_full') {
        correctCount += 1;
      } else if (status !== 'pending_manual' && status !== 'manual_partial') {
        incorrectCount += 1;
      }
      totalElapsedMs += Math.max(0, Number(a.elapsedMs || 0));
    }

    const unansweredCount =
      totalRegularQuestions > 0
        ? Math.max(0, totalRegularQuestions - regularAnsweredCount)
        : 0;

    const regularTotal = Number(regularMarks.toFixed(2));
    const percentage =
      maxPossibleScore > 0
        ? Number(((regularTotal / maxPossibleScore) * 100).toFixed(2))
        : 0;

    const teams = Array.from(
      new Set(
        (reg.membersJson || [])
          .map((m) => m.noorShowTeam)
          .filter((t): t is string => Boolean(t)),
      ),
    );

    return {
      rank: 1,
      isTied: false,
      registrationId: reg.id,
      participantCode: reg.participantCode || '—',
      members: reg.membersJson || [],
      teams,
      answeredCount: list.length,
      correctCount,
      incorrectCount,
      unansweredCount,
      regularMarks: regularTotal,
      tieBreakerMarks: Number(tieBreakerMarks.toFixed(2)),
      totalScore: Number((regularMarks + tieBreakerMarks).toFixed(2)),
      maxPossibleScore,
      percentage,
      totalElapsedMs,
      avgElapsedMs: list.length > 0 ? Math.round(totalElapsedMs / list.length) : 0,
    };
  });

  // Ranking priority:
  // 1. Primary: Higher total original marks always ranks higher
  // 2. Sudden-death mode preserves regular marks primary, then tie-breaker marks
  // 3. Tie-breaker: Lower total answering time ranks higher when marks are equal
  rawEntries.sort((a, b) => {
    const aRegular = Number((a.regularMarks ?? (a.totalScore - a.tieBreakerMarks)).toFixed(2));
    const bRegular = Number((b.regularMarks ?? (b.totalScore - b.tieBreakerMarks)).toFixed(2));

    if (tieBreakerMethod === 'sudden_death') {
      if (bRegular !== aRegular) return bRegular - aRegular;
      if (b.tieBreakerMarks !== a.tieBreakerMarks) return b.tieBreakerMarks - a.tieBreakerMarks;
      if (a.totalElapsedMs !== b.totalElapsedMs) return a.totalElapsedMs - b.totalElapsedMs;
      return a.participantCode.localeCompare(b.participantCode);
    }

    if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
    if (tieBreakerMethod !== 'shared_rank' && a.totalElapsedMs !== b.totalElapsedMs) {
      return a.totalElapsedMs - b.totalElapsedMs;
    }
    return a.participantCode.localeCompare(b.participantCode);
  });

  // Assign ranks & detect remaining ties
  const tiedMap = new Map<string, RankingEntry[]>();
  for (let i = 0; i < rawEntries.length; i++) {
    const curr = rawEntries[i];
    if (i === 0) {
      curr.rank = 1;
    } else {
      const prev = rawEntries[i - 1];
      let sameStanding = false;
      if (tieBreakerMethod === 'sudden_death') {
        const currReg = Number((curr.regularMarks ?? (curr.totalScore - curr.tieBreakerMarks)).toFixed(2));
        const prevReg = Number((prev.regularMarks ?? (prev.totalScore - prev.tieBreakerMarks)).toFixed(2));
        sameStanding =
          currReg === prevReg &&
          curr.tieBreakerMarks === prev.tieBreakerMarks &&
          curr.totalElapsedMs === prev.totalElapsedMs;
      } else if (tieBreakerMethod === 'shared_rank') {
        sameStanding = curr.totalScore === prev.totalScore;
      } else {
        sameStanding =
          curr.totalScore === prev.totalScore &&
          curr.totalElapsedMs === prev.totalElapsedMs;
      }
      curr.rank = sameStanding ? prev.rank : i + 1;
    }
  }

  // Mark tied entries
  for (const entry of rawEntries) {
    const key = String(entry.rank);
    const grp = tiedMap.get(key) || [];
    grp.push(entry);
    tiedMap.set(key, grp);
  }

  const tiedGroups: {
    rank: number;
    registrationIds: number[];
    participantCodes: string[];
    score: number;
  }[] = [];

  for (const [, grp] of tiedMap.entries()) {
    if (grp.length > 1) {
      for (const e of grp) e.isTied = true;
      tiedGroups.push({
        rank: grp[0].rank,
        registrationIds: grp.map((e) => e.registrationId),
        participantCodes: grp.map((e) => e.participantCode),
        score: grp[0].totalScore,
      });
    }
  }

  // NOOR SHOW House / Team aggregate standings
  const teamAcc = new Map<
    NoorShowTeam,
    { count: number; total: number; totalElapsedMs: number }
  >();
  for (const t of NOOR_SHOW_TEAMS) {
    teamAcc.set(t, { count: 0, total: 0, totalElapsedMs: 0 });
  }

  for (const entry of rawEntries) {
    const uniqueTeams = entry.teams.filter((t): t is NoorShowTeam =>
      (NOOR_SHOW_TEAMS as readonly string[]).includes(t),
    );
    if (uniqueTeams.length === 0) continue;
    const share = 1 / uniqueTeams.length;
    for (const t of uniqueTeams) {
      const bucket = teamAcc.get(t)!;
      bucket.count += 1;
      bucket.total += entry.totalScore * share;
      bucket.totalElapsedMs += Math.round(entry.totalElapsedMs * share);
    }
  }

  const teamStandings: TeamStanding[] = NOOR_SHOW_TEAMS.map((team) => {
    const b = teamAcc.get(team)!;
    return {
      team,
      participantsCount: b.count,
      totalScore: Number(b.total.toFixed(2)),
      averageScore: b.count > 0 ? Number((b.total / b.count).toFixed(2)) : 0,
      totalElapsedMs: b.totalElapsedMs,
    };
  }).sort((a, b) => {
    if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
    return a.totalElapsedMs - b.totalElapsedMs;
  });

  return { rankings: rawEntries, teamStandings, tiedGroups };
}
