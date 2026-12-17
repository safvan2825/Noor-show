export type NoorShowTeam = 'Victus' | 'Gladius' | 'Legion' | 'Titan';

export const NOOR_SHOW_TEAMS: readonly NoorShowTeam[] = [
  'Victus',
  'Gladius',
  'Legion',
  'Titan',
] as const;

export type CompetitionMode = 'individual' | 'team';
export type CompetitionStatus = 'upcoming' | 'running' | 'paused' | 'completed';

export type QuestionType =
  | 'mcq'
  | 'true_false'
  | 'match'
  | 'order'
  | 'fill_blank'
  | 'one_word'
  | 'multi_select'
  | 'image_based'
  | 'audio_based'
  | 'odd_one_out';

export const QUESTION_TYPE_LABELS: Record<QuestionType, string> = {
  mcq: 'Multiple Choice',
  true_false: 'True or False',
  match: 'Match the Following',
  order: 'Arrange in Order',
  fill_blank: 'Fill in the Blanks',
  one_word: 'One-word Answer',
  multi_select: 'Multiple-select',
  image_based: 'Image-based',
  audio_based: 'Audio-based',
  odd_one_out: 'Odd One Out',
};

export type LivePhase =
  | 'waiting'
  | 'question_ready'
  | 'question_open'
  | 'question_closed'
  | 'answer_revealed'
  | 'paused'
  | 'tiebreaker_decision'
  | 'completed';

export type PresentationMode =
  | 'WELCOME'
  | 'QUESTION'
  | 'ANSWER_REVEAL'
  | 'SCOREBOARD'
  | 'PAUSED'
  | 'COMPLETED';

export interface TvScoreboardRow {
  registrationId: number;
  participantCode: string;
  totalMarks: number;
}

export type TieBreakerMethod = 'none' | 'answering_time' | 'sudden_death' | 'shared_rank';

export interface StaffUser {
  role: 'admin' | 'quizmaster';
  id: number;
  name: string;
  emailOrUsername: string;
  uid?: string;
  assignedCompetitionIds?: number[];
}

export interface CompetitionSummary {
  id: number;
  name: string;
  description: string;
  category: string;
  mode: CompetitionMode;
  teamSize: number;
  passcode: string;
  qrToken: string;
  tvToken?: string | null;
  status: CompetitionStatus;
  allowDecimalMarks: boolean;
  reviewCompleted: boolean;
  reviewCompletedAt: string | null;
  reviewCompletedBy: string | null;
  scheduledAt: string | null;
  createdAt: string;
  assignedQuizmasters: { id: number; name: string; username: string }[];
  candidateCount: number;
  approvedCount: number;
  pendingCount: number;
  questionCount: number;
  reviewedQuestionCount: number;
  snapshotCount: number;
}

export interface QuizmasterRecord {
  id: number;
  name: string;
  username: string;
  isActive: boolean;
  mustResetPassword: boolean;
  createdAt: string;
  assignedCompetitions: { id: number; name: string; status: string }[];
}

export interface CandidateRecord {
  id: number;
  competitionId: number;
  admissionNumber: string;
  candidateName: string;
  noorShowTeam: NoorShowTeam;
  createdAt: string;
}

export interface RegistrationMember {
  admissionNumber: string;
  candidateName: string | null;
  noorShowTeam: string | null;
  verified: boolean;
  error?: string;
}

export interface RegistrationRecord {
  id: number;
  competitionId: number;
  membersJson: RegistrationMember[];
  requestStatus: 'waiting' | 'sent_verified' | 'sent_not_verified' | 'approved' | 'rejected';
  participantCode: string | null;
  approvedBy: string | null;
  approvedAt: string | null;
  isLocked: boolean;
  lockReason: string | null;
  createdAt: string;
  isConnected?: boolean;
}

export interface QuestionOption {
  id: string;
  text: string;
}

export interface MatchPair {
  id: string;
  left: string;
  right: string;
}

export interface QuestionContent {
  options?: QuestionOption[];
  pairs?: MatchPair[];
  items?: QuestionOption[];
  acceptedAnswers?: string[];
  responseSubtype?: 'mcq' | 'multi_select' | 'one_word';
  placeholder?: string;
}

export interface QuestionRecord {
  id: number;
  competitionId: number;
  orderIndex: number;
  questionType: QuestionType;
  questionText: string;
  contentJson: QuestionContent;
  correctAnswerJson?: unknown;
  timeLimitSec: number;
  originalMarks: number;
  mediaUrl: string | null;
  mediaType: 'image' | 'audio' | null;
  explanation: string;
  isTieBreaker: boolean;
  isReviewed: boolean;
}

export type AnswerEvaluationMethod = 'automatic' | 'manual';

export type AnswerEvaluationStatus =
  | 'auto_correct'
  | 'auto_incorrect'
  | 'pending_manual'
  | 'manual_full'
  | 'manual_partial'
  | 'manual_rejected';

export interface EvaluationAuditEntry {
  previousStatus: string;
  previousMarks: number;
  newStatus: string;
  newMarks: number;
  changedBy: string;
  changedByRole: string;
  changedAt: string;
  notes: string;
}

export interface QuestionEvaluationSummary {
  questionId: number;
  isTypedQuestion: boolean;
  totalSubmitted: number;
  autoCorrectCount: number;
  manualFullCount: number;
  manualPartialCount: number;
  manualRejectedCount: number;
  manualEvaluatedCount: number;
  pendingCount: number;
  completedCount: number;
  completionPercent: number;
  allEvaluated: boolean;
}

export interface LiveSessionState {
  competitionId: number;
  status: CompetitionStatus;
  phase: LivePhase;
  presentationMode?: PresentationMode;
  tvScoreboard?: TvScoreboardRow[];
  currentQuestionId: number | null;
  currentQuestion: QuestionRecord | null;
  questionNumber?: number;
  totalQuestions?: number;
  questionsCompleted?: boolean;
  unreviewedQuestionCount?: number;
  questionStartedAt: string | null;
  questionDurationMs: number;
  pausedRemainingMs: number | null;
  tieBreakerParticipantIds: number[] | null;
  answeredCount?: number;
  eligibleCount?: number;
  allParticipantsAnswered?: boolean;
  manualEvaluationSummary?: QuestionEvaluationSummary | null;
  serverNow: number;
}

export interface LiveAnswerRecord {
  id: number;
  registrationId: number;
  participantCode: string;
  members: RegistrationMember[];
  questionId: number;
  answerJson: unknown;
  isCorrect: boolean;
  elapsedMs: number;
  originalMarks: number;
  totalMarks: number;
  evaluationMethod: AnswerEvaluationMethod;
  evaluationStatus: AnswerEvaluationStatus;
  evaluatedBy?: string | null;
  evaluatedByRole?: string | null;
  evaluatedAt?: string | null;
  evaluationNotes?: string;
  evaluationHistory?: EvaluationAuditEntry[];
  submittedAt: string;
}

export interface IntegrityIncidentRecord {
  id: number;
  competitionId: number;
  registrationId: number;
  participantCode: string;
  incidentType: string;
  status: 'pending' | 'allowed' | 'kept_locked';
  resolvedBy: string | null;
  resolvedAt: string | null;
  occurredAt: string;
}

export interface RankingEntry {
  rank: number;
  isTied: boolean;
  registrationId: number;
  participantCode: string;
  members: RegistrationMember[];
  teams: string[];
  answeredCount: number;
  correctCount: number;
  incorrectCount: number;
  unansweredCount: number;
  regularMarks?: number;
  knowledgeMarks?: number;
  speedBonus?: number;
  tieBreakerMarks: number;
  totalScore: number;
  maxPossibleScore: number;
  percentage: number;
  totalElapsedMs: number;
  avgElapsedMs: number;
}

export interface TeamStanding {
  team: NoorShowTeam;
  participantsCount: number;
  totalScore: number;
  averageScore: number;
  totalElapsedMs?: number;
  knowledgeMarks?: number;
  speedBonus?: number;
}

export interface SnapshotRecord {
  id: number;
  competitionId: number;
  competitionName?: string;
  version: number;
  finalisedBy: string;
  tieBreakerMethod: TieBreakerMethod | 'speed_bonus';
  notes: string;
  isLegacySpeedBonus?: boolean;
  rankingsJson: RankingEntry[];
  teamStandingsJson: TeamStanding[];
  summaryJson: Record<string, unknown>;
  createdAt: string;
}

export interface ScoringAuditRecord {
  id: number;
  competitionId: number;
  changedByName: string;
  changedByRole: string;
  actionType: string;
  previousConfigJson: Record<string, unknown>;
  newConfigJson: Record<string, unknown>;
  recalculatedExistingScores: boolean;
  affectedAnswersCount: number;
  reason: string;
  createdAt: string;
}
