import { isDeepStrictEqual } from "node:util";
import { Pool } from "pg";
import {
  createHash,
  randomBytes,
  randomInt,
  scryptSync,
  timingSafeEqual,
} from "node:crypto";
import { update, check } from "../src/stage/model.js";
import type { Request, Response } from "express";

const env = process.env;
const url = env.DATABASE_URL || env.POSTGRES_URL;
const pool = new Pool(
  url
    ? { connectionString: url, max: 3 }
    : {
        host: env.SQL_HOST,
        user: env.SQL_USER,
        password: env.SQL_PASSWORD,
        database: env.SQL_DB_NAME,
        max: 3,
      },
);
const hash = (s: string) => createHash("sha256").update(s).digest("hex");
const secret = () => randomBytes(32).toString("hex");
const schema = `
CREATE TABLE IF NOT EXISTS admin_accounts (
  id serial PRIMARY KEY,
  username text NOT NULL UNIQUE,
  display_name text NOT NULL DEFAULT 'Platform Administrator',
  password_hash text NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamp NOT NULL DEFAULT now(),
  updated_at timestamp NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS ns_venue(id text primary key, pass text not null, rev integer default 1, programs jsonb default '[]');
ALTER TABLE ns_venue ADD COLUMN IF NOT EXISTS display_name text;
ALTER TABLE ns_venue ADD COLUMN IF NOT EXISTS last_change jsonb;
CREATE TABLE IF NOT EXISTS ns_session(key text primary key, venue text references ns_venue, admin integer, expires timestamptz);
CREATE TABLE IF NOT EXISTS ns_limit(id text primary key, attempts int, until_at timestamptz);
CREATE TABLE IF NOT EXISTS ns_private_roster(venue text primary key references ns_venue, programs jsonb not null);
CREATE TABLE IF NOT EXISTS ns26_phone_requests(code text,venue text references ns_venue,device text primary key,expires timestamptz, unique(venue,code));
CREATE TABLE IF NOT EXISTS ns26_stage_once(name text primary key);
CREATE TABLE IF NOT EXISTS ns_log(venue text, stamp timestamptz default now(), actor text, action jsonb);`;
// Fixed snapshot of the public Festora stage schedule. Never reapply after admin edits.
async function applyFestora() {
  const slots: string[][] = [
    ["venue3", "THZ31", "2026-12-30T07:30+05:30", "2026-12-30T08:20+05:30"],
    ["venue2", "UZ27", "2026-12-30T07:30+05:30", "2026-12-30T08:05+05:30"],
    ["venue1", "AZ35", "2026-12-30T07:40+05:30", "2026-12-30T08:20+05:30"],
    ["venue2", "UZ30", "2026-12-30T08:10+05:30", "2026-12-30T09:00+05:30"],
    ["venue1", "UZ28", "2026-12-30T08:25+05:30", "2026-12-30T09:00+05:30"],
    ["venue3", "AZ41", "2026-12-30T08:25+05:30", "2026-12-30T09:10+05:30"],
    ["venue4", "TZ25", "2026-12-30T09:45+05:30", "2026-12-30T11:10+05:30"],
    ["venue1", "UY39", "2026-12-30T09:45+05:30", "2026-12-30T10:05+05:30"],
    ["venue2", "THZ34", "2026-12-30T09:55+05:30", "2026-12-30T10:35+05:30"],
    ["venue1", "UZ29", "2026-12-30T10:10+05:30", "2026-12-30T11:00+05:30"],
    ["venue3", "AZ42", "2026-12-30T10:10+05:30", "2026-12-30T11:10+05:30"],
    ["venue2", "BZ21", "2026-12-30T10:40+05:30", "2026-12-30T11:15+05:30"],
    ["venue1", "TZ23", "2026-12-30T11:15+05:30", "2026-12-30T11:50+05:30"],
    ["venue2", "THZ27", "2026-12-30T11:25+05:30", "2026-12-30T12:05+05:30"],
    ["venue4", "AZ43", "2026-12-30T11:30+05:30", "2026-12-30T12:10+05:30"],
    ["venue2", "UZ33", "2026-12-30T12:10+05:30", "2026-12-30T13:00+05:30"],
    ["venue1", "TZ29", "2026-12-30T12:10+05:30", "2026-12-30T12:45+05:30"],
    ["venue3", "THZ42", "2026-12-30T12:15+05:30", "2026-12-30T13:00+05:30"],
    ["venue1", "THZ30", "2026-12-30T14:00+05:30", "2026-12-30T14:35+05:30"],
    ["venue2", "TZ30", "2026-12-30T14:00+05:30", "2026-12-30T14:35+05:30"],
    ["venue3", "AZ27", "2026-12-30T14:00+05:30", "2026-12-30T14:40+05:30"],
    ["venue1", "BZ20", "2026-12-30T14:40+05:30", "2026-12-30T15:15+05:30"],
    ["venue2", "THZ26", "2026-12-30T14:40+05:30", "2026-12-30T15:20+05:30"],
    ["venue3", "AZ34", "2026-12-30T14:50+05:30", "2026-12-30T15:20+05:30"],
    ["venue2", "AZ25", "2026-12-30T15:25+05:30", "2026-12-30T16:05+05:30"],
    ["venue3", "THZ37", "2026-12-30T15:25+05:30", "2026-12-30T16:00+05:30"],
    ["venue1", "K1", "2026-12-30T15:25+05:30", "2026-12-30T16:55+05:30"],
    ["venue2", "BZ18", "2026-12-30T16:10+05:30", "2026-12-30T16:45+05:30"],
    ["venue2", "TZ20", "2026-12-30T19:00+05:30", "2026-12-30T19:35+05:30"],
    ["venue1", "AY46", "2026-12-30T19:00+05:30", "2026-12-30T19:35+05:30"],
    ["venue3", "THZ38", "2026-12-30T19:05+05:30", "2026-12-30T20:05+05:30"],
    ["venue1", "UY40", "2026-12-30T19:40+05:30", "2026-12-30T20:10+05:30"],
    ["venue2", "BY28", "2026-12-30T19:40+05:30", "2026-12-30T20:00+05:30"],
    ["venue2", "BZ22", "2026-12-30T20:05+05:30", "2026-12-30T20:40+05:30"],
    ["venue4", "THZ39", "2026-12-30T20:10+05:30", "2026-12-30T20:55+05:30"],
    ["venue3", "AZ28", "2026-12-30T20:15+05:30", "2026-12-30T21:05+05:30"],
    ["venue1", "TY37", "2026-12-30T20:15+05:30", "2026-12-30T20:50+05:30"],
    ["venue2", "BZ19", "2026-12-30T20:45+05:30", "2026-12-30T21:20+05:30"],
    ["venue1", "K3", "2026-12-30T21:10+05:30", "2026-12-30T22:00+05:30"],
    ["venue1", "AZ30", "2026-12-31T07:30+05:30", "2026-12-31T08:05+05:30"],
    ["venue3", "TZ24", "2026-12-31T07:30+05:30", "2026-12-31T08:05+05:30"],
    ["venue2", "TZ28", "2026-12-31T07:30+05:30", "2026-12-31T08:05+05:30"],
    ["venue2", "UZ31", "2026-12-31T08:10+05:30", "2026-12-31T09:00+05:30"],
    ["venue1", "AZ31", "2026-12-31T08:10+05:30", "2026-12-31T09:00+05:30"],
    ["venue3", "THZ41", "2026-12-31T08:15+05:30", "2026-12-31T09:00+05:30"],
    ["venue1", "THZ32", "2026-12-31T09:45+05:30", "2026-12-31T10:25+05:30"],
    ["venue3", "AZ37", "2026-12-31T09:45+05:30", "2026-12-31T10:35+05:30"],
    ["venue2", "TZ27", "2026-12-31T09:45+05:30", "2026-12-31T10:20+05:30"],
    ["venue2", "THZ36", "2026-12-31T10:30+05:30", "2026-12-31T11:30+05:30"],
    ["venue1", "AZ26", "2026-12-31T10:40+05:30", "2026-12-31T11:20+05:30"],
    ["venue3", "TZ35", "2026-12-31T10:45+05:30", "2026-12-31T11:20+05:30"],
    ["venue3", "TZ33", "2026-12-31T11:25+05:30", "2026-12-31T12:05+05:30"],
    ["venue1", "UZ32", "2026-12-31T11:30+05:30", "2026-12-31T12:20+05:30"],
    ["venue2", "AZ24", "2026-12-31T11:35+05:30", "2026-12-31T12:15+05:30"],
    ["venue3", "AZ33", "2026-12-31T12:20+05:30", "2026-12-31T13:00+05:30"],
    ["venue2", "THZ33", "2026-12-31T12:20+05:30", "2026-12-31T13:00+05:30"],
    ["venue1", "BZ17", "2026-12-31T12:25+05:30", "2026-12-31T13:00+05:30"],
    ["venue3", "AZ32", "2026-12-31T14:00+05:30", "2026-12-31T15:00+05:30"],
    ["venue2", "AZ44", "2026-12-31T14:00+05:30", "2026-12-31T15:00+05:30"],
    ["venue1", "THZ28", "2026-12-31T14:00+05:30", "2026-12-31T14:35+05:30"],
    ["venue1", "TZ26", "2026-12-31T14:50+05:30", "2026-12-31T15:25+05:30"],
    ["venue2", "BY29", "2026-12-31T15:05+05:30", "2026-12-31T15:25+05:30"],
    ["venue3", "AZ36", "2026-12-31T15:10+05:30", "2026-12-31T15:45+05:30"],
    ["venue1", "K4", "2026-12-31T15:30+05:30", "2026-12-31T16:30+05:30"],
    ["venue2", "BZ14", "2026-12-31T15:30+05:30", "2026-12-31T16:10+05:30"],
    ["venue3", "UZ38", "2026-12-31T16:00+05:30", "2026-12-31T16:25+05:30"],
    ["venue1", "K5", "2026-12-31T19:00+05:30", "2026-12-31T20:00+05:30"],
    ["venue1", "THY43", "2026-12-31T22:30+05:30", "2026-12-31T23:05+05:30"],
  ];
  const tag = "festora-dec30-31-v1";
  const db = await pool.connect();
  try {
    await db.query("begin");
    const first = await db.query(
      "insert into ns26_stage_once(name) values($1) on conflict do nothing returning name",
      [tag],
    );
    const ids = [...new Set(slots.map((x) => x[0]))];
    const rows = (
      await db.query(
        "select id,programs from ns_venue where id=any($1::text[]) order by id for update",
        [ids],
      )
    ).rows;
    const original = new Map(
      rows.map((r) => [r.id, JSON.stringify(r.programs)]),
    );
    let changed = 0,
      matched = 0;
    for (const [venue, id, from, to] of slots) {
      const list = rows
        .find((r) => r.id === venue)
        ?.programs.filter((p: any) => p.id === id);
      if (list?.length !== 1) continue;
      const p = list[0],
        start = Date.parse(from),
        end = Date.parse(to);
      if (first.rowCount && (p.start !== start || p.end !== end)) {
        p.start = start;
        p.end = end;
        changed++;
      }
      if (p.start === start && p.end === end) matched++;
    }
    if (first.rowCount) {
      if (matched !== slots.length) throw Error("Unmatched schedule");
      for (const row of rows) {
        const after = JSON.stringify(row.programs);
        if (after === original.get(row.id)) continue;
        await db.query(
          "update ns_venue set programs=$1,rev=rev+1,last_change=null where id=$2",
          [after, row.id],
        );
      }
    }
    const saved = (
      await db.query(
        "select id,programs from ns_venue where id=any($1::text[]) order by id",
        [ids],
      )
    ).rows;
    if (!isDeepStrictEqual(saved, rows)) throw Error("Verification failed");
    await db.query("commit");
    return { matched, changed };
  } catch (e) {
    await db.query("rollback");
    throw e;
  } finally {
    db.release();
  }
}

let schedule: { matched: number; changed: number } | undefined;
let phase = "schema";
let ready: Promise<unknown> | undefined;
export default async function stage(req: Request, res: Response) {
  res.setHeader("Cache-Control", "private, no-store");
  if (!url && !env.SQL_HOST)
    return res.status(503).json({
      error:
        "Stage database is not connected. Configure DATABASE_URL in Vercel.",
      unconfigured: true,
    });
  if (
    req.method !== "POST" ||
    !req.headers["content-type"]?.startsWith("application/json")
  )
    return res.status(405).end();
  const a = req.body || {};
  if (a.op === "login" || a.op === "admin") {
    if (
      typeof a.username !== "string" ||
      a.username.length > 160 ||
      typeof a.password !== "string" ||
      a.password.length > 512
    )
      return res.status(400).json({ error: "Check username and password" });
  }
  try {
    ready ??= pool
      .query(schema)
      .then(async () => {
        phase = "reset";
        if (env.VERCEL_ENV === "production")
          await pool.query(`with first_run as (
      insert into ns26_stage_once(name) values('username-only-venues-20261228') on conflict do nothing returning 1
    ), cleared as (
      update ns_venue set pass='disabled:',rev=rev+1 where id in ('venue1','venue2','venue3','venue4') and exists(select 1 from first_run) returning id
    ) delete from ns_session where venue in (select id from cleared)`);
        if (env.VERCEL_ENV === "production") {
          try {
            schedule = await applyFestora();
          } catch {
            schedule = { matched: -1, changed: 0 };
          }
        }
      })
      .catch((err) => {
        ready = undefined;
        throw err;
      });
    await ready;
    phase = "ready";
    if (a.op === "device") {
      const venue = String(a.username || "")
        .trim()
        .toLowerCase();
      if (!/^venue[1-9][0-9]{0,12}$/.test(venue))
        return res.status(400).json({ error: "Enter a venue username." });
      const token = secret(),
        code = String(randomInt(10000000, 100000000));
      await pool.query("delete from ns26_phone_requests where expires<=now()");
      const result = await pool.query(
        `insert into ns26_phone_requests(code,venue,device,expires)
      select $1,id,$2,now()+interval '10 minutes' from ns_venue where id=$3 and pass='disabled:' and (select count(*) from ns26_phone_requests where venue=$3)<100 returning venue`,
        [code, hash(token), venue],
      );
      if (!result.rowCount)
        return res.status(400).json({
          error:
            "Check the username or choose Sign in with password if one has been set.",
        });
      return res.json({ code, device: token, venue });
    }
    if (a.op === "deviceStatus") {
      const k = hash(String(a.device || ""));
      const result = await pool.query(
        "select venue from ns_session where key=$1 and venue is not null and expires>now()",
        [k],
      );
      if (result.rowCount) return res.json({ approved: true });
      return res.json({
        pending: !!(
          await pool.query(
            "select 1 from ns26_phone_requests where device=$1 and expires>now()",
            [k],
          )
        ).rowCount,
      });
    }
    // Only the production owner can initialize an empty Vercel database.
    // Never replace an existing admin, even if the account is disabled.
    if (a.op === "status" || a.op === "admin") {
      const empty = !(await pool.query("select 1 from admin_accounts limit 1"))
        .rowCount;
      const setup = empty && env.VERCEL_ENV === "production";
      if (a.op === "status")
        return res.json({ setup, configured: !empty, schedule });
      if (setup) {
        if (
          typeof a.activation !== "string" ||
          hash(a.activation.trim()) !==
            "ee17958b652c9e2c1e5d4d19df972836e36a41effdd3ef52a0a5fa4459d6b347"
        )
          return res
            .status(403)
            .json({ error: "Enter your private one-time activation code." });
        if (
          a.username.trim() !== "noorshow2026" ||
          a.password.trim().length < 8
        )
          return res.status(400).json({
            error:
              "Use noorshow2026 and a new password of at least 8 characters.",
          });
        const salt = secret();
        const pass =
          salt + ":" + scryptSync(a.password, salt, 64).toString("hex");
        await pool.query(
          "insert into admin_accounts(username,password_hash) select $1,$2 where not exists (select 1 from admin_accounts) on conflict do nothing",
          ["noorshow2026", pass],
        );
      }
    }
    if (a.op === "login" || a.op === "admin") {
      const admin = a.op === "admin";
      const name = String(a.username || "").trim();
      const limit = await pool.query(
        `insert into ns_limit values($1,1,now()+interval '5 minutes') on conflict(id) do update set attempts=case when ns_limit.until_at<now() then 1 else ns_limit.attempts+1 end,until_at=case when ns_limit.until_at<now() then excluded.until_at else ns_limit.until_at end returning attempts`,
        [hash(a.op + name.toLowerCase())],
      );
      if (limit.rows[0].attempts > 15)
        return res.status(429).json({ error: "Try again in five minutes" });
      const account = (
        await pool.query(
          admin
            ? "select id,password_hash as pass,display_name from admin_accounts where username=$1 and is_active=true"
            : "select pass from ns_venue where id=$1",
          [name],
        )
      ).rows[0];
      const [salt, digest] = (account?.pass || "missing:").split(":");
      const key = scryptSync(String(a.password || ""), salt, 64);
      if (
        !account ||
        !digest ||
        digest.length !== 128 ||
        !timingSafeEqual(key, Buffer.from(digest, "hex"))
      )
        return res
          .status(401)
          .json({ error: "Incorrect username or password" });
      const token = secret();
      const issued = admin
        ? await pool.query(
            "insert into ns_session values($1,null,$2,now()+interval '16 hours') returning admin",
            [hash(token), account.id],
          )
        : await pool.query(
            "insert into ns_session select $1,id,null,now()+interval '16 hours' from ns_venue where id=$2 and pass=$3 for share returning venue",
            [hash(token), name, account.pass],
          );
      if (!issued.rowCount)
        return res.status(401).json({ error: "Sign in again." });
      await pool.query("delete from ns_session where expires<now()");
      await pool.query("delete from ns_limit where id=$1 or until_at<now()", [
        hash(a.op + name.toLowerCase()),
      ]);
      return res.json({
        token,
        staticHost: !!env.VERCEL,
        user: admin
          ? {
              id: account.id,
              role: "admin",
              name: account.display_name,
              emailOrUsername: name,
            }
          : undefined,
      });
    }
    const key = hash((req.headers.authorization || "").replace(/^Bearer /, ""));
    const session = (
      await pool.query(
        "select venue,admin from ns_session where key=$1 and expires>now()",
        [key],
      )
    ).rows[0];
    if (
      !session ||
      (session.admin &&
        !(
          await pool.query(
            "select id from admin_accounts where id=$1 and is_active=true",
            [session.admin],
          )
        ).rowCount)
    )
      return res
        .status(401)
        .json({ error: "Sign in again to access Stage Control" });
    const admin = !!session.admin;
    if ((a.op === "password" || a.op === "credentials") && admin) {
      const rename = a.op === "credentials";
      if (
        rename &&
        (typeof a.username !== "string" ||
          !/^[a-zA-Z0-9_.@-]{1,160}$/.test(a.username))
      )
        return res.status(400).json({
          error:
            "Use letters, numbers, dots, @, underscores or hyphens for your username.",
        });
      if (
        typeof a.current !== "string" ||
        typeof a.password !== "string" ||
        ((!rename || a.password !== "") && a.password.trim().length < 8) ||
        a.password.length > 512 ||
        a.current.length > 512
      )
        return res
          .status(400)
          .json({ error: "Choose a password with at least 8 characters." });
      const account = (
        await pool.query(
          "select username,password_hash from admin_accounts where id=$1",
          [session.admin],
        )
      ).rows[0];
      const old = account.password_hash;
      const username = rename ? a.username : account.username;
      const [salt, digest] = old.split(":");
      if (
        !timingSafeEqual(
          scryptSync(a.current, salt, 64),
          Buffer.from(digest, "hex"),
        )
      )
        return res.status(403).json({ error: "Check your current password." });
      if (
        username === account.username &&
        (!a.password || a.password === a.current)
      )
        return res
          .status(400)
          .json({ error: "Enter a different username or password." });
      const next = secret();
      const encoded = a.password
        ? next + ":" + scryptSync(a.password, next, 64).toString("hex")
        : old;
      const changed = await pool.query(
        `with changed as (
        update admin_accounts set username=$5,password_hash=$1,updated_at=now() where id=$2 and password_hash=$3 and username=$6 and is_active=true returning id
      ), revoked as (delete from ns_session where admin in(select id from changed) and key<>$4)
      select id from changed`,
        [encoded, session.admin, old, key, username, account.username],
      );
      if (!changed.rowCount)
        return res
          .status(409)
          .json({ error: "Login changed on another device. Sign in again." });
      return res.json({ username });
    }
    if (a.op === "logout") {
      await pool.query("delete from ns_session where key=$1", [key]);
      return res.json({});
    }
    if (a.op === "sync") {
      const rows = (
        await pool.query(
          "select id,rev,v.pass='disabled:' as pending,coalesce(v.display_name,upper(regexp_replace(id,'^(venue)([0-9]+)$','venue \\2'))) as label,r.venue is not null as restricted,case when ($2::jsonb ->> id)=rev::text then null when $1::text is null then coalesce(r.programs,v.programs) else v.programs end as programs from ns_venue v left join ns_private_roster r on r.venue=v.id where ($1::text is null or id=$1) order by length(id),id",
          [session.venue, JSON.stringify(a.versions || {})],
        )
      ).rows;
      return res.json({ rows, now: Date.now(), admin });
    }
    if (!admin && session.venue !== a.venue)
      return res.status(403).json({ error: "Access denied" });
    if (admin && a.op === "venueLogins") {
      const rows = await pool.query(
        "select id,pass='disabled:' as pending from ns_venue order by length(id),id",
      );
      return res.json({ rows: rows.rows });
    }
    if (admin && a.op === "approve") {
      const approved = await pool.query(
        `with approved as (delete from ns26_phone_requests where code=$1 and venue=$2 and expires>now() and exists(select 1 from ns_venue where id=$2 and pass='disabled:' for share) returning device,venue)
      insert into ns_session select device,venue,null,now()+interval '16 hours' from approved returning venue`,
        [a.code, a.venue],
      );
      return approved.rowCount
        ? res.json({})
        : res.status(400).json({
            error: "Check the venue and code. Codes expire after 10 minutes.",
          });
    }
    if (a.op === "venuePassword" || (admin && a.op === "clearVenue")) {
      const clear = a.op === "clearVenue";
      if (
        !clear &&
        (typeof a.password !== "string" ||
          a.password.trim().length < 8 ||
          a.password.length > 512)
      )
        return res
          .status(400)
          .json({ error: "Use at least eight characters." });
      const salt = secret();
      const pass = clear
        ? "disabled:"
        : salt + ":" + scryptSync(a.password, salt, 64).toString("hex");
      const result = await pool.query(
        `with changed as (update ns_venue set pass=$1,rev=rev+1 where id=$2 and ($3::boolean or pass='disabled:') returning id),
      cancelled as (delete from ns26_phone_requests where venue in (select id from changed)),
      revoked as (delete from ns_session where venue in (select id from changed) and key<>$4)
      select id from changed`,
        [pass, a.venue, admin, key],
      );
      if (!result.rowCount)
        return res
          .status(409)
          .json({ error: "Password already set. Ask the admin to reset it." });
      return res.json({});
    }
    if (admin && (a.op === "rename" || a.op === "account")) {
      const label =
        typeof a.label === "string" ? a.label.trim().toUpperCase() : "";
      if (!label || label.length > 60)
        return res
          .status(400)
          .json({ error: "Enter a display name (up to 60 characters)." });
      if (a.op === "rename") {
        const changed = await pool.query(
          "update ns_venue set display_name=$1,rev=rev+1 where id=$2 and rev=$3 returning id",
          [label, a.venue, a.rev],
        );
        return changed.rowCount
          ? res.json({})
          : res.status(409).json({ error: "Venue changed. Review and retry." });
      }
      if (
        !/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,49}$/.test(a.venue) ||
        typeof a.password !== "string" ||
        a.password.trim().length < 8 ||
        a.password.length > 512
      )
        return res.status(400).json({
          error: "Use a username and at least 8 password characters",
        });
      const existing = (
        await pool.query("select pass from ns_venue where id=$1", [a.venue])
      ).rows[0];
      if (existing) {
        const [oldSalt, oldDigest] = existing.pass.split(":");
        if (scryptSync(a.password, oldSalt, 64).toString("hex") === oldDigest)
          return res.status(400).json({
            error: "Choose a different private password for this venue.",
          });
      }
      const salt = secret();
      const pass =
        salt + ":" + scryptSync(a.password, salt, 64).toString("hex");
      await pool.query(
        "with unlocked as (delete from ns_private_roster where venue=$1 returning programs), saved as (insert into ns_venue(id,pass,display_name) values($1,$2,$3) on conflict(id) do update set display_name=excluded.display_name,pass=excluded.pass,rev=ns_venue.rev+1,programs=coalesce((select programs from unlocked),ns_venue.programs) returning id) delete from ns_session where venue in (select id from saved)",
        [a.venue, pass, label],
      );
      return res.json({});
    }
    const client = await pool.connect();
    try {
      await client.query("begin");
      const moving =
        admin && a.op === "save" && a.destination && a.destination !== a.venue;
      const ids = moving ? [a.venue, a.destination] : [a.venue];
      const locked = (
        await client.query(
          "select id,programs,rev,last_change from ns_venue where id=any($1::text[]) order by id for update",
          [ids],
        )
      ).rows;
      const v = locked.find((row) => row.id === a.venue);
      const dest = locked.find((row) => row.id === a.destination);
      const privateRows = (
        await client.query(
          "select venue,programs from ns_private_roster where venue=any($1::text[]) order by venue for update",
          [ids],
        )
      ).rows;
      let change: {
        actor: string;
        actionId: string;
        rev: number;
        op?: string;
      } | null = null;
      const actor = hash(key);
      const last = v?.last_change;
      const volunteerAction =
        !admin && typeof a.actionId === "string" && a.actionId.length === 36;
      if (
        volunteerAction &&
        last?.actor === actor &&
        last.actionId === a.actionId &&
        last.rev === v.rev
      ) {
        await client.query("rollback");
        return res.json({ rev: v.rev, undo: last.op });
      }
      try {
        check(
          v && v.rev === a.rev,
          "Venue changed on another device. Review and retry.",
        );
        check(
          admin || !privateRows.length,
          "Ask Admin to set a private password before managing this schedule.",
        );
        for (const row of privateRows)
          locked.find((x) => x.id === row.venue).programs = row.programs;
        if (moving) {
          check(
            dest && dest.rev === a.destinationRev,
            "Destination changed. Review and retry.",
          );
          check(
            a.id && v.programs.some((p: any) => p.id === a.id && !p.opened),
            "Only upcoming programmes can move.",
          );
          check(
            !dest.programs.some((p: any) => p.id === a.program.id),
            "Duplicate programme ID at destination.",
          );
        }
        if (volunteerAction) {
          const index = v.programs.findIndex((p: any) => p.id === a.id);
          check(index >= 0, "Programme not found");
          const before = v.programs[index];
          change = { actor, actionId: a.actionId, rev: v.rev + 1 };
          if (a.op === "undo") {
            check(
              last?.actor === actor &&
                last.rev === v.rev &&
                last.before?.id === a.id,
              "Only your latest unchanged action can be undone",
            );
            v.programs[index] = last.before;
          } else {
            const now = Date.now();
            check(
              Number.isFinite(a.at) &&
                a.at <= now + 5000 &&
                a.at >= now - 86400000,
              "Check device time and review pending changes",
            );
            if (
              [
                "report",
                "begin",
                "start",
                "pause",
                "resume",
                "finish",
                "skip",
                "submit",
                "close",
              ].includes(a.op)
            )
              Object.assign(change, {
                before: structuredClone(before),
                op: a.op,
              });
            update(v.programs, a, false, Math.min(a.at, now));
          }
        } else if (a.op === "import" && admin) {
          check(
            Array.isArray(a.programs) && a.programs.length,
            "No programmes",
          );
          for (const program of a.programs)
            update(v.programs, { op: "save", program }, true, Date.now());
        } else update(v.programs, a, admin, Date.now());
        if (moving) {
          const index = v.programs.findIndex((p: any) => p.id === a.program.id);
          check(index >= 0, "Programme not found");
          dest.programs.push(...v.programs.splice(index, 1));
        }
      } catch (e) {
        await client.query("rollback");
        return res
          .status(409)
          .json({ error: e instanceof Error ? e.message : "Check data" });
      }
      for (const row of locked) {
        let schedule = row.programs;
        if (privateRows.some((x) => x.venue === row.id)) {
          await client.query(
            "update ns_private_roster set programs=$1 where venue=$2",
            [JSON.stringify(schedule), row.id],
          );
          schedule = schedule.map(
            ({
              id,
              title,
              start,
              end,
              mode,
              unit,
              minutes,
              codes,
              track,
              late,
            }: any) => ({
              id,
              title,
              start,
              end,
              mode,
              unit,
              minutes,
              codes,
              track,
              late,
              entries: [],
            }),
          );
        }
        await client.query(
          "update ns_venue set programs=$1,rev=rev+1,last_change=$3 where id=$2",
          [
            JSON.stringify(schedule),
            row.id,
            change ? JSON.stringify(change) : null,
          ],
        );
      }
      await client.query(
        "insert into ns_log(venue,actor,action) values($1,$2,$3)",
        [
          a.venue,
          admin ? "admin:" + session.admin : "venue:" + key.slice(0, 10),
          JSON.stringify({
            op: a.op,
            destination: a.destination,
            id: a.id,
            name: a.name,
            code: a.code,
            reason: a.reason,
          }),
        ],
      );
      await client.query("commit");
      return res.json({ rev: v.rev + 1, undo: change?.op });
    } catch (err) {
      await client.query("rollback");
      throw err;
    } finally {
      client.release();
    }
  } catch (err) {
    if (a.op === "credentials" && (err as { code?: string }).code === "23505")
      return res.status(409).json({ error: "Username already in use." });
    console.error("Stage DB", (err as { code?: string }).code);
    return res.status(503).json({
      ...(a.op === "status"
        ? {
            phase,
            reference: String(
              (err as { code?: string }).code || "unknown",
            ).slice(0, 8),
          }
        : {}),
      error:
        "Stage storage unavailable. Check PostgreSQL and the existing admin account.",
    });
  }
}
