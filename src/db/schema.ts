import {
  boolean,
  doublePrecision,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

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

export interface RegistrationMember {
  admissionNumber: string;
  candidateName: string | null;
  noorShowTeam: string | null;
  verified: boolean;
  error?: string;
}

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name'),
  role: text('role').notNull().default('admin'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const adminAccounts = pgTable('admin_accounts', {
  id: serial('id').primaryKey(),
  username: text('username').notNull().unique(),
  displayName: text('display_name').notNull().default('Platform Administrator'),
  passwordHash: text('password_hash').notNull(),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const quizmasters = pgTable('quizmasters', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  username: text('username').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  isActive: boolean('is_active').notNull().default(true),
  mustResetPassword: boolean('must_reset_password').notNull().default(false),
  createdByUid: text('created_by_uid'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const competitions = pgTable('competitions', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  category: text('category').notNull().default('General'),
  mode: text('mode').notNull().default('individual'), // 'individual' | 'team'
  teamSize: integer('team_size').notNull().default(1),
  passcode: text('passcode').notNull().unique(),
  qrToken: text('qr_token').notNull().unique(),
  tvToken: text('tv_token'),
  status: text('status').notNull().default('upcoming'), // 'upcoming' | 'running' | 'paused' | 'completed'
  considerSpeed: boolean('consider_speed').notNull().default(true),
  speedBonusMethod: text('speed_bonus_method').notNull().default('percentage'), // 'fixed' | 'percentage'
  speedBonusFixedPoints: doublePrecision('speed_bonus_fixed_points').notNull().default(2),
  speedBonusCapPercent: integer('speed_bonus_cap_percent').notNull().default(50),
  allowDecimalMarks: boolean('allow_decimal_marks').notNull().default(true),
  reviewCompleted: boolean('review_completed').notNull().default(false),
  reviewCompletedAt: timestamp('review_completed_at'),
  reviewCompletedBy: text('review_completed_by'),
  scheduledAt: timestamp('scheduled_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const quizmasterAssignments = pgTable(
  'quizmaster_assignments',
  {
    id: serial('id').primaryKey(),
    quizmasterId: integer('quizmaster_id')
      .references(() => quizmasters.id, { onDelete: 'cascade' })
      .notNull(),
    competitionId: integer('competition_id')
      .references(() => competitions.id, { onDelete: 'cascade' })
      .notNull(),
    assignedAt: timestamp('assigned_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('qm_comp_unique_idx').on(table.quizmasterId, table.competitionId),
  ],
);

export const candidates = pgTable(
  'candidates',
  {
    id: serial('id').primaryKey(),
    competitionId: integer('competition_id')
      .references(() => competitions.id, { onDelete: 'cascade' })
      .notNull(),
    admissionNumber: text('admission_number').notNull(),
    candidateName: text('candidate_name').notNull(),
    noorShowTeam: text('noor_show_team').notNull(), // 'Victus' | 'Gladius' | 'Legion' | 'Titan'
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('comp_admission_unique_idx').on(table.competitionId, table.admissionNumber),
  ],
);

export const registrations = pgTable(
  'registrations',
  {
    id: serial('id').primaryKey(),
    competitionId: integer('competition_id')
      .references(() => competitions.id, { onDelete: 'cascade' })
      .notNull(),
    sessionToken: text('session_token').notNull().unique(),
    membersJson: jsonb('members_json').$type<RegistrationMember[]>().notNull(),
    requestStatus: text('request_status').notNull().default('sent_verified'), // 'waiting' | 'sent_verified' | 'sent_not_verified' | 'approved' | 'rejected'
    participantCode: text('participant_code'),
    approvedBy: text('approved_by'),
    approvedAt: timestamp('approved_at'),
    isLocked: boolean('is_locked').notNull().default(false),
    lockReason: text('lock_reason'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('comp_participant_code_unique_idx').on(table.competitionId, table.participantCode),
  ],
);

export const questions = pgTable('questions', {
  id: serial('id').primaryKey(),
  competitionId: integer('competition_id')
    .references(() => competitions.id, { onDelete: 'cascade' })
    .notNull(),
  orderIndex: integer('order_index').notNull(),
  questionType: text('question_type').notNull(), // 'mcq' | 'true_false' | 'match' | 'order' | 'fill_blank' | 'one_word' | 'multi_select' | 'image_based' | 'audio_based' | 'odd_one_out'
  questionText: text('question_text').notNull(),
  contentJson: jsonb('content_json').$type<Record<string, unknown>>().notNull(),
  correctAnswerJson: jsonb('correct_answer_json').$type<unknown>().notNull(),
  timeLimitSec: integer('time_limit_sec').notNull().default(30),
  originalMarks: integer('original_marks').notNull().default(10),
  mediaUrl: text('media_url'),
  mediaType: text('media_type'),
  explanation: text('explanation').notNull().default(''),
  isTieBreaker: boolean('is_tie_breaker').notNull().default(false),
  isReviewed: boolean('is_reviewed').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const liveSessions = pgTable('live_sessions', {
  id: serial('id').primaryKey(),
  competitionId: integer('competition_id')
    .references(() => competitions.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  phase: text('phase').notNull().default('waiting'), // 'waiting' | 'question_open' | 'question_closed' | 'paused' | 'tiebreaker_decision' | 'completed'
  presentationMode: text('presentation_mode').notNull().default('WELCOME'), // 'WELCOME' | 'QUESTION' | 'ANSWER_REVEAL' | 'SCOREBOARD' | 'PAUSED' | 'COMPLETED'
  currentQuestionId: integer('current_question_id').references(() => questions.id, {
    onDelete: 'set null',
  }),
  questionStartedAt: timestamp('question_started_at'),
  questionDurationMs: integer('question_duration_ms').notNull().default(30000),
  pausedRemainingMs: integer('paused_remaining_ms'),
  tieBreakerParticipantIdsJson: jsonb('tie_breaker_participant_ids_json').$type<number[] | null>(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const answers = pgTable(
  'answers',
  {
    id: serial('id').primaryKey(),
    competitionId: integer('competition_id')
      .references(() => competitions.id, { onDelete: 'cascade' })
      .notNull(),
    registrationId: integer('registration_id')
      .references(() => registrations.id, { onDelete: 'cascade' })
      .notNull(),
    questionId: integer('question_id')
      .references(() => questions.id, { onDelete: 'cascade' })
      .notNull(),
    answerJson: jsonb('answer_json').$type<unknown>().notNull(),
    isCorrect: boolean('is_correct').notNull().default(false),
    elapsedMs: integer('elapsed_ms').notNull().default(0),
    originalMarks: doublePrecision('original_marks').notNull().default(0),
    knowledgeMarks: doublePrecision('knowledge_marks').notNull().default(0),
    maxSpeedBonus: doublePrecision('max_speed_bonus').notNull().default(0),
    speedBonus: doublePrecision('speed_bonus').notNull().default(0),
    totalMarks: doublePrecision('total_marks').notNull().default(0),
    evaluationMethod: text('evaluation_method').notNull().default('automatic'), // 'automatic' | 'manual'
    evaluationStatus: text('evaluation_status').notNull().default('auto_correct'), // 'auto_correct' | 'auto_incorrect' | 'pending_manual' | 'manual_full' | 'manual_partial' | 'manual_rejected'
    evaluatedBy: text('evaluated_by'),
    evaluatedByRole: text('evaluated_by_role'),
    evaluatedAt: timestamp('evaluated_at'),
    evaluationNotes: text('evaluation_notes').notNull().default(''),
    evaluationHistoryJson: jsonb('evaluation_history_json')
      .$type<EvaluationAuditEntry[]>()
      .notNull()
      .default([]),
    submittedAt: timestamp('submitted_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('reg_question_unique_idx').on(table.registrationId, table.questionId),
  ],
);

export const integrityIncidents = pgTable('integrity_incidents', {
  id: serial('id').primaryKey(),
  competitionId: integer('competition_id')
    .references(() => competitions.id, { onDelete: 'cascade' })
    .notNull(),
  registrationId: integer('registration_id')
    .references(() => registrations.id, { onDelete: 'cascade' })
    .notNull(),
  participantCode: text('participant_code').notNull(),
  incidentType: text('incident_type').notNull(),
  status: text('status').notNull().default('pending'), // 'pending' | 'allowed' | 'kept_locked'
  resolvedBy: text('resolved_by'),
  resolvedAt: timestamp('resolved_at'),
  occurredAt: timestamp('occurred_at').defaultNow().notNull(),
});

export const finalisationSnapshots = pgTable('finalisation_snapshots', {
  id: serial('id').primaryKey(),
  competitionId: integer('competition_id')
    .references(() => competitions.id, { onDelete: 'cascade' })
    .notNull(),
  version: integer('version').notNull(),
  finalisedBy: text('finalised_by').notNull(),
  tieBreakerMethod: text('tie_breaker_method').notNull().default('none'),
  notes: text('notes').notNull().default(''),
  rankingsJson: jsonb('rankings_json').$type<unknown[]>().notNull(),
  teamStandingsJson: jsonb('team_standings_json').$type<unknown[]>().notNull(),
  summaryJson: jsonb('summary_json').$type<Record<string, unknown>>().notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const platformSettings = pgTable('platform_settings', {
  id: serial('id').primaryKey(),
  key: text('key').notNull().unique(),
  valueJson: jsonb('value_json').$type<Record<string, unknown>>().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const scoringAuditLogs = pgTable('scoring_audit_logs', {
  id: serial('id').primaryKey(),
  competitionId: integer('competition_id')
    .references(() => competitions.id, { onDelete: 'cascade' })
    .notNull(),
  changedByName: text('changed_by_name').notNull(),
  changedByRole: text('changed_by_role').notNull(),
  actionType: text('action_type').notNull(), // 'config_updated' | 'scores_recalculated'
  previousConfigJson: jsonb('previous_config_json').$type<Record<string, unknown>>().notNull(),
  newConfigJson: jsonb('new_config_json').$type<Record<string, unknown>>().notNull(),
  recalculatedExistingScores: boolean('recalculated_existing_scores').notNull().default(false),
  affectedAnswersCount: integer('affected_answers_count').notNull().default(0),
  reason: text('reason').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});
