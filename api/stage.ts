import { Pool } from "pg";
import {
  createHash,
  randomBytes,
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
CREATE TABLE IF NOT EXISTS ns_session(key text primary key, venue text references ns_venue, admin integer, expires timestamptz);
CREATE TABLE IF NOT EXISTS ns_limit(id text primary key, attempts int, until_at timestamptz);
CREATE TABLE IF NOT EXISTS ns_private_roster(venue text primary key references ns_venue, programs jsonb not null);
CREATE TABLE IF NOT EXISTS ns_log(venue text, stamp timestamptz default now(), actor text, action jsonb);`;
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
    ready ??= pool.query(schema).catch((err) => {
      ready = undefined;
      throw err;
    });
    await ready;
    // One release payload only. The pinned digest binds the exact dataset and random nonce.
    if (
      env.VERCEL_ENV === "production" &&
      a.op === "scheduleDec2026" &&
      typeof a.release === "string" &&
      hash(a.release) ===
        "2128e48c30f856b8ac1195dd087482a1313843961cbb6b223c8e2d9ebf906c98"
    ) {
      const batch = JSON.parse(a.release.slice(65));
      const db = await pool.connect();
      try {
        await db.query("begin");
        const counts = [];
        for (const venue of ["venue1", "venue2", "venue3", "venue4"]) {
          const programmes = batch[venue];
          const schedule = programmes.map((p: any) => ({ ...p, entries: [] }));
          const saved = await db.query(
            "update ns_venue set programs=$2, rev=rev+1 where id=$1 and rev=1 and programs='[]'::jsonb returning id",
            [venue, JSON.stringify(schedule)],
          );
          if (!saved.rowCount) {
            await db.query("rollback");
            return res.status(409).json({ error: "Schedule changed" });
          }
          await db.query("insert into ns_private_roster values($1,$2)", [
            venue,
            JSON.stringify(programmes),
          ]);
          const { rows } = await db.query(
            "select programs from ns_private_roster where venue=$1 and programs=$2::jsonb",
            [venue, JSON.stringify(programmes)],
          );
          const verified = rows[0].programs;
          counts.push([
            venue,
            verified.length,
            verified.reduce((n: number, p: any) => n + p.entries.length, 0),
          ]);
          await db.query(
            "insert into ns_log(venue,actor,action) values($1,'release',$2)",
            [
              venue,
              JSON.stringify({ op: "scheduleDec2026", count: verified.length }),
            ],
          );
        }
        await db.query("commit");
        return res.json({ counts });
      } catch (err) {
        await db.query("rollback");
        throw err;
      } finally {
        db.release();
      }
    }
    // Only the production owner can initialize an empty Vercel database.
    // Never replace an existing admin, even if the account is disabled.
    if (a.op === "status" || a.op === "admin") {
      const empty = !(await pool.query("select 1 from admin_accounts limit 1"))
        .rowCount;
      const setup = empty && env.VERCEL_ENV === "production";
      if (a.op === "status") return res.json({ setup, configured: !empty });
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
        digest.length !== 128 ||
        !timingSafeEqual(key, Buffer.from(digest, "hex"))
      )
        return res
          .status(401)
          .json({ error: "Incorrect username or password" });
      const token = secret();
      await pool.query(
        "insert into ns_session values($1,$2,$3,now()+interval '16 hours')",
        [hash(token), admin ? null : name, admin ? account.id : null],
      );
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
    if (a.op === "password" && admin) {
      if (
        typeof a.current !== "string" ||
        typeof a.password !== "string" ||
        a.password.trim().length < 8 ||
        a.password.length > 512 ||
        a.current.length > 512
      )
        return res
          .status(400)
          .json({ error: "Choose a password with at least 8 characters." });
      const old = (
        await pool.query(
          "select password_hash from admin_accounts where id=$1",
          [session.admin],
        )
      ).rows[0].password_hash;
      const [salt, digest] = old.split(":");
      if (
        !timingSafeEqual(
          scryptSync(a.current, salt, 64),
          Buffer.from(digest, "hex"),
        )
      )
        return res.status(403).json({ error: "Check your current password." });
      const next = secret();
      const encoded =
        next + ":" + scryptSync(a.password, next, 64).toString("hex");
      const changed = await pool.query(
        `with changed as (
        update admin_accounts set password_hash=$1,updated_at=now() where id=$2 and password_hash=$3 returning id
      ), revoked as (delete from ns_session where admin in(select id from changed) and key<>$4)
      select id from changed`,
        [encoded, session.admin, old, key],
      );
      if (!changed.rowCount)
        return res
          .status(409)
          .json({ error: "Password changed on another device." });
      return res.json({});
    }
    if (a.op === "logout") {
      await pool.query("delete from ns_session where key=$1", [key]);
      return res.json({});
    }
    if (a.op === "sync") {
      const rows = (
        await pool.query(
          "select id,rev,r.venue is not null as restricted,case when ($2::jsonb ->> id)=rev::text then null when $1::text is null then coalesce(r.programs,v.programs) else v.programs end as programs from ns_venue v left join ns_private_roster r on r.venue=v.id where ($1::text is null or id=$1) order by length(id),id",
          [session.venue, JSON.stringify(a.versions || {})],
        )
      ).rows;
      return res.json({ rows, now: Date.now(), admin });
    }
    if (!admin && session.venue !== a.venue)
      return res.status(403).json({ error: "Access denied" });
    if (a.op === "account" && admin) {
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
          return res
            .status(400)
            .json({
              error: "Choose a different private password for this venue.",
            });
      }
      const salt = secret();
      const pass =
        salt + ":" + scryptSync(a.password, salt, 64).toString("hex");
      await pool.query(
        "with unlocked as (delete from ns_private_roster where venue=$1 returning programs), saved as (insert into ns_venue(id,pass) values($1,$2) on conflict(id) do update set pass=excluded.pass,rev=ns_venue.rev+1,programs=coalesce((select programs from unlocked),ns_venue.programs) returning id) delete from ns_session where venue in (select id from saved)",
        [a.venue, pass],
      );
      return res.json({});
    }
    const client = await pool.connect();
    try {
      await client.query("begin");
      const v = (
        await client.query(
          "select programs,rev from ns_venue where id=$1 for update",
          [a.venue],
        )
      ).rows[0];
      try {
        check(
          v && v.rev === a.rev,
          "Venue changed on another device. Review and retry.",
        );
        const restricted = (
          await client.query(
            "select programs from ns_private_roster where venue=$1 for update",
            [a.venue],
          )
        ).rows[0];
        check(
          !restricted,
          "Ask Admin to set a private venue password before managing this schedule.",
        );
        if (a.op === "import" && admin) {
          check(
            Array.isArray(a.programs) && a.programs.length,
            "No programmes",
          );
          for (const program of a.programs)
            update(v.programs, { op: "save", program }, true, Date.now());
        } else update(v.programs, a, admin, Date.now());
      } catch (e) {
        await client.query("rollback");
        return res
          .status(409)
          .json({ error: e instanceof Error ? e.message : "Check data" });
      }
      await client.query(
        "update ns_venue set programs=$1,rev=rev+1 where id=$2",
        [JSON.stringify(v.programs), a.venue],
      );
      await client.query(
        "insert into ns_log(venue,actor,action) values($1,$2,$3)",
        [
          a.venue,
          admin ? "admin:" + session.admin : "venue:" + key.slice(0, 10),
          JSON.stringify({
            op: a.op,
            id: a.id,
            name: a.name,
            code: a.code,
            reason: a.reason,
          }),
        ],
      );
      await client.query("commit");
      return res.json({});
    } catch (err) {
      await client.query("rollback");
      throw err;
    } finally {
      client.release();
    }
  } catch (err) {
    console.error("Stage DB", (err as { code?: string }).code);
    return res.status(503).json({
      error:
        "Stage storage unavailable. Check PostgreSQL and the existing admin account.",
    });
  }
}
