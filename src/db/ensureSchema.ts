import { Pool } from 'pg';
import { createPool, withDbRetry } from './index.ts';

let schemaEnsured = false;
let schemaPromise: Promise<void> | null = null;

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS users (
  id serial PRIMARY KEY,
  uid text NOT NULL UNIQUE,
  email text NOT NULL,
  display_name text,
  role text NOT NULL DEFAULT 'admin',
  created_at timestamp NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS admin_accounts (
  id serial PRIMARY KEY,
  username text NOT NULL UNIQUE,
  display_name text NOT NULL DEFAULT 'Platform Administrator',
  password_hash text NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamp NOT NULL DEFAULT now(),
  updated_at timestamp NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS quizmasters (
  id serial PRIMARY KEY,
  name text NOT NULL,
  username text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  must_reset_password boolean NOT NULL DEFAULT false,
  created_by_uid text,
  created_at timestamp NOT NULL DEFAULT now(),
  updated_at timestamp NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS competitions (
  id serial PRIMARY KEY,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  category text NOT NULL DEFAULT 'General',
  mode text NOT NULL DEFAULT 'individual',
  team_size integer NOT NULL DEFAULT 1,
  passcode text NOT NULL UNIQUE,
  qr_token text NOT NULL UNIQUE,
  tv_token text,
  status text NOT NULL DEFAULT 'upcoming',
  consider_speed boolean NOT NULL DEFAULT true,
  speed_bonus_method text NOT NULL DEFAULT 'percentage',
  speed_bonus_fixed_points double precision NOT NULL DEFAULT 2,
  speed_bonus_cap_percent integer NOT NULL DEFAULT 50,
  allow_decimal_marks boolean NOT NULL DEFAULT true,
  review_completed boolean NOT NULL DEFAULT false,
  review_completed_at timestamp,
  review_completed_by text,
  scheduled_at timestamp,
  created_at timestamp NOT NULL DEFAULT now(),
  updated_at timestamp NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS quizmaster_assignments (
  id serial PRIMARY KEY,
  quizmaster_id integer NOT NULL REFERENCES quizmasters(id) ON DELETE CASCADE,
  competition_id integer NOT NULL REFERENCES competitions(id) ON DELETE CASCADE,
  assigned_at timestamp NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS qm_comp_unique_idx ON quizmaster_assignments(quizmaster_id, competition_id);

CREATE TABLE IF NOT EXISTS candidates (
  id serial PRIMARY KEY,
  competition_id integer NOT NULL REFERENCES competitions(id) ON DELETE CASCADE,
  admission_number text NOT NULL,
  candidate_name text NOT NULL,
  noor_show_team text NOT NULL,
  created_at timestamp NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS comp_admission_unique_idx ON candidates(competition_id, admission_number);

CREATE TABLE IF NOT EXISTS registrations (
  id serial PRIMARY KEY,
  competition_id integer NOT NULL REFERENCES competitions(id) ON DELETE CASCADE,
  session_token text NOT NULL UNIQUE,
  members_json jsonb NOT NULL,
  request_status text NOT NULL DEFAULT 'sent_verified',
  participant_code text,
  approved_by text,
  approved_at timestamp,
  is_locked boolean NOT NULL DEFAULT false,
  lock_reason text,
  created_at timestamp NOT NULL DEFAULT now(),
  updated_at timestamp NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS comp_participant_code_unique_idx ON registrations(competition_id, participant_code);

CREATE TABLE IF NOT EXISTS questions (
  id serial PRIMARY KEY,
  competition_id integer NOT NULL REFERENCES competitions(id) ON DELETE CASCADE,
  order_index integer NOT NULL,
  question_type text NOT NULL,
  question_text text NOT NULL,
  content_json jsonb NOT NULL,
  correct_answer_json jsonb NOT NULL,
  time_limit_sec integer NOT NULL DEFAULT 30,
  original_marks integer NOT NULL DEFAULT 10,
  media_url text,
  media_type text,
  explanation text NOT NULL DEFAULT '',
  is_tie_breaker boolean NOT NULL DEFAULT false,
  is_reviewed boolean NOT NULL DEFAULT false,
  created_at timestamp NOT NULL DEFAULT now(),
  updated_at timestamp NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS live_sessions (
  id serial PRIMARY KEY,
  competition_id integer NOT NULL UNIQUE REFERENCES competitions(id) ON DELETE CASCADE,
  phase text NOT NULL DEFAULT 'waiting',
  presentation_mode text NOT NULL DEFAULT 'WELCOME',
  current_question_id integer REFERENCES questions(id) ON DELETE SET NULL,
  question_started_at timestamp,
  question_duration_ms integer NOT NULL DEFAULT 30000,
  paused_remaining_ms integer,
  tie_breaker_participant_ids_json jsonb,
  updated_at timestamp NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS answers (
  id serial PRIMARY KEY,
  competition_id integer NOT NULL REFERENCES competitions(id) ON DELETE CASCADE,
  registration_id integer NOT NULL REFERENCES registrations(id) ON DELETE CASCADE,
  question_id integer NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
  answer_json jsonb NOT NULL,
  is_correct boolean NOT NULL DEFAULT false,
  elapsed_ms integer NOT NULL DEFAULT 0,
  original_marks double precision NOT NULL DEFAULT 0,
  knowledge_marks double precision NOT NULL DEFAULT 0,
  max_speed_bonus double precision NOT NULL DEFAULT 0,
  speed_bonus double precision NOT NULL DEFAULT 0,
  total_marks double precision NOT NULL DEFAULT 0,
  evaluation_method text NOT NULL DEFAULT 'automatic',
  evaluation_status text NOT NULL DEFAULT 'auto_correct',
  evaluated_by text,
  evaluated_by_role text,
  evaluated_at timestamp,
  evaluation_notes text NOT NULL DEFAULT '',
  evaluation_history_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  submitted_at timestamp NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS reg_question_unique_idx ON answers(registration_id, question_id);

CREATE TABLE IF NOT EXISTS integrity_incidents (
  id serial PRIMARY KEY,
  competition_id integer NOT NULL REFERENCES competitions(id) ON DELETE CASCADE,
  registration_id integer NOT NULL REFERENCES registrations(id) ON DELETE CASCADE,
  participant_code text NOT NULL,
  incident_type text NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  resolved_by text,
  resolved_at timestamp,
  occurred_at timestamp NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS finalisation_snapshots (
  id serial PRIMARY KEY,
  competition_id integer NOT NULL REFERENCES competitions(id) ON DELETE CASCADE,
  version integer NOT NULL,
  finalised_by text NOT NULL,
  tie_breaker_method text NOT NULL DEFAULT 'none',
  notes text NOT NULL DEFAULT '',
  rankings_json jsonb NOT NULL,
  team_standings_json jsonb NOT NULL,
  summary_json jsonb NOT NULL,
  created_at timestamp NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS platform_settings (
  id serial PRIMARY KEY,
  key text NOT NULL UNIQUE,
  value_json jsonb NOT NULL,
  updated_at timestamp NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS scoring_audit_logs (
  id serial PRIMARY KEY,
  competition_id integer NOT NULL REFERENCES competitions(id) ON DELETE CASCADE,
  changed_by_name text NOT NULL,
  changed_by_role text NOT NULL,
  action_type text NOT NULL,
  previous_config_json jsonb NOT NULL,
  new_config_json jsonb NOT NULL,
  recalculated_existing_scores boolean NOT NULL DEFAULT false,
  affected_answers_count integer NOT NULL DEFAULT 0,
  reason text NOT NULL DEFAULT '',
  created_at timestamp NOT NULL DEFAULT now()
);
`;

export async function ensureDatabaseSchema(): Promise<void> {
  if (schemaEnsured) return;
  if (schemaPromise) return schemaPromise;

  schemaPromise = (async () => {
    try {
      const pool = createPool();
      const check = await withDbRetry(() =>
        pool.query<{ admin_tbl: string | null; comp_tbl: string | null }>(
          `SELECT to_regclass('public.admin_accounts') AS admin_tbl, to_regclass('public.competitions') AS comp_tbl;`,
        ),
      );
      if (check.rows[0]?.admin_tbl && check.rows[0]?.comp_tbl) {
        schemaEnsured = true;
        return;
      }

      const adminUser = process.env['SQL_ADMIN_USER'];
      const adminPassword = process.env['SQL_ADMIN_PASSWORD'];
      if (adminUser && adminPassword) {
        const adminPool = new Pool({
          host: process.env['SQL_HOST'],
          user: adminUser,
          password: adminPassword,
          database: process.env['SQL_DB_NAME'],
          max: 2,
          connectionTimeoutMillis: 25000,
        });
        try {
          await withDbRetry(() => adminPool.query(SCHEMA_SQL));
          schemaEnsured = true;
          return;
        } finally {
          await adminPool.end().catch(() => {});
        }
      }

      try {
        await withDbRetry(() => pool.query(SCHEMA_SQL));
      } catch (ddlErr) {
        const code = (ddlErr as { code?: string })?.code;
        if (code === '42501') {
          console.warn('Runtime SQL user lacks DDL permission on public schema; skipping CREATE TABLE.');
        } else {
          throw ddlErr;
        }
      }
      schemaEnsured = true;
    } catch (err) {
      schemaPromise = null;
      throw err;
    }
  })();

  return schemaPromise;
}
