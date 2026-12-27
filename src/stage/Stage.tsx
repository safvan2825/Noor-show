import { useEffect, useState, useRef } from "react";
import {
  Program,
  Venue,
  elapsed,
  open,
  letters,
  queue,
  validate,
} from "./model";
import { request } from "./client";
import "./stage.css";
const date = (n: number) =>
  new Date(n).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
const fmt = (n: number) => new Date(n + 19800000).toISOString().slice(0, 16);
const clock = (p: Program, t: number) => {
  const ms = p.minutes * 60000 - elapsed(p, t);
  const seconds = Math.ceil(Math.abs(ms) / 1000);
  return (
    (ms < 0 ? "+" : "") +
    [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
      .map((x) => String(x).padStart(2, "0"))
      .join(":")
  );
};
const live = (p: Program) => p.opened && !p.closed;
const counts = (p: Program) =>
  p.entries.filter((e) => e.reported).length +
  "/" +
  p.entries.length +
  " reported";
const sorted = (v: Venue) => [...v.programs].sort((a, b) => a.start - b.start);
function readForm(form: HTMLFormElement) {
  return Object.fromEntries(new FormData(form)) as Record<string, string>;
}
function program(row: Record<string, string>, names: string[]): Program {
  const p: Program = {
    id: row.id.trim(),
    title: row.title.trim(),
    start: Date.parse(row.start + "+05:30"),
    minutes: Number(row.minutes),
    mode: row.mode as Program["mode"],
    entries: names.map((name) => ({ name })),
    codes: row.mode === "individual" || row.codes === "yes",
    late: row.late === "yes",
    track: row.mode !== "individual" && row.track === "yes",
  };
  validate(p);
  return p;
}
type Send = (action: Record<string, unknown>) => Promise<boolean>;
function Editor({ p, send }: { p?: Program; send: Send }) {
  return (
    <details>
      <summary>{p ? "Edit schedule & roster" : "+ Add programme"}</summary>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const f = e.currentTarget,
            r = readForm(f);
          try {
            if (
              await send({
                op: "save",
                id: p?.id,
                program: program(
                  r,
                  r.names
                    .split("\n")
                    .map((s) => s.trim())
                    .filter(Boolean),
                ),
              })
            ) {
              f.closest("details")!.open = false;
              if (!p) f.reset();
            }
          } catch (error) {
            alert(String(error));
          }
        }}
      >
        <input
          name="id"
          required
          readOnly={!!p}
          defaultValue={p?.id}
          placeholder="Programme ID"
        />
        <input
          name="title"
          required
          defaultValue={p?.title}
          placeholder="Programme · category"
        />
        <label>
          Scheduled start · IST
          <input
            name="start"
            required
            type="datetime-local"
            defaultValue={p && fmt(p.start)}
          />
        </label>
        <select name="mode" defaultValue={p?.mode}>
          <option value="individual">Individual timer</option>
          <option value="whole">Whole programme · fixed duration</option>
          <option value="untimed">No timer</option>
        </select>
        <label>
          Minutes per candidate or whole programme
          <input
            type="number"
            name="minutes"
            min="0"
            step=".1"
            defaultValue={p?.minutes ?? 3}
          />
        </label>
        {["codes", "late", "track"].map((k, i) => (
          <label key={k}>
            <input
              type="checkbox"
              name={k}
              value="yes"
              defaultChecked={p ? p[k as "codes" | "late" | "track"] : i !== 2}
            />{" "}
            {
              [
                "Code letters (required for individual)",
                "Allow late reporting",
                "Track submissions (whole or untimed)",
              ][i]
            }
          </label>
        ))}
        <textarea
          rows={5}
          name="names"
          defaultValue={p?.entries.map((e) => e.name).join("\n")}
          placeholder="Chest number and name, one per line"
        />
        <button>Save programme</button>
      </form>
    </details>
  );
}
function Importer({ send }: { send: Send }) {
  const [batch, set] = useState<Program[]>([]);
  return (
    <details>
      <summary>Import schedule & candidates</summary>
      <p>
        One venue per file. First sheet, one row per programme. Use IST and
        separate candidates with |. Existing IDs are rejected.
      </p>
      <a href="/stage-template.csv" download>
        Download CSV template
      </a>
      <input
        type="file"
        accept=".xlsx,.csv"
        onChange={async (e) => {
          const file = e.target.files?.[0];
          set([]);
          if (!file) return;
          try {
            const x = await import("xlsx"),
              book = x.read(await file.arrayBuffer(), {
                type: "array",
                raw: true,
              });
            const rows = x.utils.sheet_to_json<Record<string, string>>(
              book.Sheets[book.SheetNames[0]],
              { raw: false, defval: "" },
            );
            set(
              rows.map((r) =>
                program(
                  r,
                  r.names
                    .split("|")
                    .map((n) => n.trim())
                    .filter(Boolean),
                ),
              ),
            );
          } catch {
            alert(
              "Check column names, dates, duration and candidate names against the template.",
            );
          }
        }}
      />
      {batch.length > 0 && (
        <>
          <p>
            {batch.length} programmes ·{" "}
            {batch.reduce((n, p) => n + p.entries.length, 0)} entries
          </p>
          <button
            onClick={async () => {
              if (await send({ op: "import", programs: batch })) set([]);
            }}
          >
            Import into this venue
          </button>
        </>
      )}
    </details>
  );
}
function Board({ v, t }: { v: Venue; t: number }) {
  const current = v.programs.find(live),
    next = sorted(v).find((p) => !p.opened);
  const finish =
    current?.mode === "whole" && current.since
      ? t + current.minutes * 60000 - elapsed(current, t)
      : 0;
  return (
    <article>
      <h3>{v.id}</h3>
      {current ? (
        <>
          <strong>{current.title}</strong>
          <h2>{current.current || "Live"}</h2>
          {(current.current || current.mode === "whole") && (
            <b>
              {clock(current, t)} {!current.since && "paused"}
            </b>
          )}
          {finish > 0 && <p>Ends {date(finish)}</p>}
          <p>
            {counts(current)} ·{" "}
            {current.entries.filter((e) => !e.reported).length} pending
          </p>
          {(current.mode === "individual" || current.track) && (
            <p>
              {current.entries.filter((e) => e.done).length} finished ·{" "}
              {queue(current).length} waiting
            </p>
          )}
        </>
      ) : (
        <p>Stage free</p>
      )}
      {next && (
        <footer>
          Next · {next.title}
          <br />
          {date(next.start)} · {Math.ceil(Math.abs(next.start - t) / 60000)} min{" "}
          {next.start < t ? "late" : "to start"}
          <br />
          {counts(next)}
          <br />
          {open(next, t) ? "Reporting open" : "Scheduled"}
          {finish > next.start && <p className="warn">Schedule conflict</p>}
        </footer>
      )}
    </article>
  );
}
function Panel({
  p,
  t,
  send,
  admin,
}: {
  p: Program;
  t: number;
  send: Send;
  admin: boolean;
}) {
  const [search, find] = useState("");
  const go = (op: string, data = {}) => send({ id: p.id, op, ...data });
  const waiting = queue(p),
    timed = p.current || p.mode === "whole";
  let i = 0;
  while (p.entries.some((e) => e.code === letters(i))) i++;
  return (
    <article>
      <small>
        {date(p.start)} IST · {p.mode}{" "}
        {p.mode !== "untimed" && p.minutes + " min"}
      </small>
      <h3>{p.title}</h3>
      <p>
        {counts(p)} · {p.entries.filter((e) => e.done).length} finished ·{" "}
        {p.entries.filter((e) => !e.reported).length}{" "}
        {p.closed ? "absent" : "pending"}
      </p>
      {!p.opened && admin && <Editor p={p} send={send} />}
      {p.closed ? (
        <b>Completed · {date(p.closed)}</b>
      ) : !p.opened ? (
        <>
          <p>
            {open(p, t)
              ? "Reporting open"
              : "Reporting opens " + date(p.start - 1800000)}
          </p>
          {(admin || t >= p.start) && (
            <button
              onClick={() =>
                confirm("Start " + p.title + " now?") && go("begin")
              }
            >
              Start programme
            </button>
          )}
        </>
      ) : (
        <>
          {timed && (
            <>
              <h2
                className={
                  elapsed(p, t) >= (p.minutes * 60 - 30) * 1000 ? "warn" : ""
                }
              >
                {p.current} {clock(p, t)}
              </h2>
              {p.mode === "whole" && p.since && (
                <p>
                  Expected finish ·{" "}
                  {date(t + p.minutes * 60000 - elapsed(p, t))}
                </p>
              )}
              <button onClick={() => go(p.since ? "pause" : "resume")}>
                {p.since ? "Pause" : "Resume"}
              </button>
              {p.current && (
                <button onClick={() => go("finish")}>Finish {p.current}</button>
              )}
              {admin && p.mode === "whole" && (
                <button
                  onClick={() => {
                    const extra = Number(prompt("Add minutes"));
                    if (extra) go("extend", { extra });
                  }}
                >
                  Extend
                </button>
              )}
            </>
          )}
          {p.mode === "individual" && (
            <>
              <p>
                Next {waiting[0]?.code || "—"} · Select any waiting code to
                start
              </p>
              {waiting.map((e) => (
                <button
                  disabled={!!p.current}
                  key={e.name}
                  onClick={() => go("start", { name: e.name })}
                >
                  {e.skipped ? "↪ " : ""}Start {e.code}
                </button>
              ))}
              {waiting[0] && !waiting[0].skipped && (
                <button onClick={() => go("skip", { name: waiting[0].name })}>
                  Skip {waiting[0].code}
                </button>
              )}
            </>
          )}
        </>
      )}
      <details>
        <summary>
          {p.closed
            ? "Attendance"
            : open(p, t)
              ? "Report candidates"
              : "Candidate list"}
          {p.track ? " & submissions" : ""}
        </summary>
        <input
          type="search"
          placeholder="Search name or chest number"
          value={search}
          onChange={(e) => find(e.target.value)}
        />
        {p.entries
          .filter((e) => e.name.toLowerCase().includes(search.toLowerCase()))
          .map((e) => (
            <div key={e.name} className="person">
              <strong>{e.name}</strong>
              {e.reported ? (
                <span>
                  {p.codes && e.code} ·{" "}
                  {e.done
                    ? "Finished"
                    : e.code === p.current
                      ? "On stage"
                      : "Reported"}{" "}
                  {p.track && live(p) && !e.done && (
                    <button onClick={() => go("submit", { name: e.name })}>
                      Submitted
                    </button>
                  )}
                </span>
              ) : open(p, t) ? (
                <form
                  onSubmit={(ev) => {
                    ev.preventDefault();
                    const code = readForm(ev.currentTarget).code;
                    go("report", { name: e.name, code });
                  }}
                >
                  {p.codes && (
                    <input
                      key={i}
                      name="code"
                      aria-label="Code letter"
                      required
                      maxLength={3}
                      defaultValue={letters(i)}
                    />
                  )}
                  <button>Report</button>
                </form>
              ) : p.closed ? (
                "Absent"
              ) : (
                "Pending"
              )}
            </div>
          ))}
      </details>
      {live(p) && !p.current && (
        <button
          className="end"
          onClick={() => {
            const reason =
              admin && waiting.length && (p.track || p.mode === "individual")
                ? prompt(
                    "Reason for closing with pending performances or submissions",
                  )
                : "";
            if (
              confirm(
                "Complete " +
                  p.title +
                  "? Unreported candidates will be marked absent.",
              )
            )
              go("close", { reason });
          }}
        >
          Complete programme
        </button>
      )}
    </article>
  );
}
export function Stage({ admin = false }: { admin?: boolean }) {
  const key = admin ? "stageAdmin" : "venueSession";
  const [token, auth] = useState(sessionStorage.getItem(key) || "");
  const [venues, set] = useState<Venue[]>([]),
    [id, pick] = useState(""),
    [tv, show] = useState(false),
    [error, fail] = useState(""),
    [offline, lost] = useState(true),
    [busy, lock] = useState(false);
  const ref = useRef<Venue[]>([]),
    offset = useRef(0),
    seq = useRef(0);
  const [t, tick] = useState(Date.now());
  function reset() {
    sessionStorage.removeItem(key);
    auth("");
    ref.current = [];
    set([]);
    lost(true);
    seq.current++;
  }
  async function sync() {
    const run = ++seq.current;
    try {
      const start = Date.now();
      const data = await request(
        {
          op: "sync",
          versions: Object.fromEntries(ref.current.map((v) => [v.id, v.rev])),
        },
        token,
      );
      if (run !== seq.current) return;
      if (data.admin !== admin) {
        reset();
        return;
      }
      offset.current = data.now - (start + Date.now()) / 2;
      ref.current = data.rows.map((v: Venue) =>
        v.programs ? v : ref.current.find((x) => x.id === v.id),
      );
      set(ref.current);
      lost(false);
    } catch (e) {
      if (run === seq.current) {
        lost(true);
        if ((e as { status?: number }).status === 401) reset();
      }
    }
  }
  useEffect(() => {
    if (!token) return;
    let active = true,
      timeout: number;
    async function poll() {
      await sync();
      if (active) timeout = window.setTimeout(poll, 1500);
    }
    void poll();
    const clockId = setInterval(() => tick(Date.now() + offset.current), 500);
    return () => {
      seq.current++;
      active = false;
      clearTimeout(timeout);
      clearInterval(clockId);
    };
  }, [token]);
  const v = venues.find((x) => x.id === id) || venues[0];
  const send: Send = async (a) => {
    if (busy) return false;
    lock(true);
    fail("");
    try {
      const data = await request({ venue: v?.id, rev: v?.rev, ...a }, token);
      if (data.token) {
        sessionStorage.setItem(key, data.token);
        auth(data.token);
      } else await sync();
      return true;
    } catch (e) {
      fail(e instanceof Error ? e.message : "Connection failed");
      if (token) await sync();
      return false;
    } finally {
      lock(false);
    }
  };
  const now = v?.programs.find(live);
  return (
    <div className={"ns-stage " + (tv ? "stage-tv" : "")}>
      <header>
        <div>
          <small>NOOR SHOW 26</small>
          <h2>{admin ? "Stage Control" : v?.id || "Stage Volunteer"}</h2>
        </div>
        {!admin && <a href="/">Home</a>}
        {token && (
          <>
            <b>{offline ? "Disconnected · controls locked" : "● Online"}</b>
            {admin ? (
              <button onClick={() => show(!tv)}>
                {tv ? "Exit TV" : "Live Control TV"}
              </button>
            ) : (
              <button
                onClick={() => {
                  void request({ op: "logout" }, token).catch(() => {});
                  reset();
                }}
              >
                Sign out
              </button>
            )}
          </>
        )}
      </header>
      {error && (
        <button role="alert" onClick={() => fail("")}>
          {error} ×
        </button>
      )}
      {!token ? (
        admin ? (
          <p>
            Stage Control needs a server-verified admin session. Connect the
            existing PostgreSQL database in Vercel, then sign in through Admin
            again.
          </p>
        ) : (
          <article>
            <h3>Volunteer sign in</h3>
            <p>Use the same venue account on both phones.</p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                send({ op: "login", ...readForm(e.currentTarget) });
              }}
            >
              <input
                name="username"
                placeholder="Venue username"
                autoComplete="username"
                required
              />
              <input
                type="password"
                name="password"
                placeholder="Password"
                autoComplete="current-password"
                required
              />
              <button disabled={busy}>Sign in</button>
            </form>
          </article>
        )
      ) : tv ? (
        <div className="boards">
          {venues.map((x) => (
            <Board key={x.id} v={x} t={t} />
          ))}
        </div>
      ) : (
        <fieldset disabled={offline || busy}>
          {admin && (
            <>
              <details>
                <summary>Venue accounts</summary>
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const f = e.currentTarget,
                      r = readForm(f);
                    if (
                      venues.some((x) => x.id === r.venue) &&
                      !confirm("Reset password and sign out both phones?")
                    )
                      return;
                    if (await send({ op: "account", ...r })) {
                      pick(r.venue);
                      f.reset();
                    }
                  }}
                >
                  <input
                    name="venue"
                    required
                    placeholder="Venue name / username"
                  />
                  <input
                    type="password"
                    name="password"
                    required
                    minLength={12}
                    placeholder="New password · 12+ characters"
                  />
                  <button>Create or reset venue</button>
                </form>
              </details>
              {v && (
                <select value={v.id} onChange={(e) => pick(e.target.value)}>
                  {venues.map((x) => (
                    <option key={x.id}>{x.id}</option>
                  ))}
                </select>
              )}
            </>
          )}
          {v && (
            <div key={v.id}>
              {admin && (
                <>
                  <Editor send={send} />
                  <Importer send={send} />
                </>
              )}
              {now && (
                <div className="livebar">
                  LIVE · {now.title}　{now.current}{" "}
                  {(now.current || now.mode === "whole") && clock(now, t)}
                </div>
              )}
              {!v.programs.length && <p>No programmes scheduled yet.</p>}
              {sorted(v)
                .sort(
                  (a, b) =>
                    Number(!!a.closed) - Number(!!b.closed) ||
                    Number(!!live(b)) - Number(!!live(a)),
                )
                .map((p) => (
                  <Panel key={p.id} p={p} admin={admin} t={t} send={send} />
                ))}
            </div>
          )}
        </fieldset>
      )}
    </div>
  );
}
