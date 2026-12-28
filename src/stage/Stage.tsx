import { Performance, delay } from "./Performance";
import { useBell } from "./useBell";
import { Bell, BellOff } from "lucide-react";
import {
  Clock3,
  Maximize,
  Monitor,
  SlidersHorizontal,
  Upload,
  Plus,
  Users,
  CircleCheck,
  ChevronDown,
  Radio,
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  Eye,
  EyeOff,
  LockKeyhole,
  UserRound,
} from "lucide-react";
import { useEffect, useState, useRef } from "react";
import {
  Program,
  Venue,
  remaining,
  update,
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
  const ms = remaining(p, t);
  const seconds = Math.ceil(ms / 1000);
  return [
    Math.floor(seconds / 3600),
    Math.floor(seconds / 60) % 60,
    seconds % 60,
  ]
    .map((x) => String(x).padStart(2, "0"))
    .join(":");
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
  const unit =
    row.mode === "team" || row.mode === "squad" ? row.mode : undefined;
  if (unit) row.mode = "individual";
  const p: Program = {
    unit,
    id: row.id.trim(),
    title: row.title.trim(),
    start: Date.parse(row.start + "+05:30"),
    end: row.end ? Date.parse(row.end + "+05:30") : undefined,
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
function Editor({
  p,
  send,
  venues = [],
  venue,
}: {
  p?: Program;
  send: Send;
  venues?: Venue[];
  venue?: Venue;
}) {
  return (
    <details open={!p}>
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
                destination: r.destination,
                destinationRev: venues.find((v) => v.id === r.destination)?.rev,
                program: program(
                  r,
                  r.names
                    .split("\n")
                    .map((s) => s.trim())
                    .filter(Boolean),
                ),
              })
            ) {
              const details = f.closest("details");
              if (details) details.open = false;
              if (!p) f.reset();
            }
          } catch (error) {
            alert(String(error));
          }
        }}
      >
        {p && !p.opened && (
          <label>
            Venue
            <select name="destination" defaultValue={venue?.id}>
              {venues.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.label}
                </option>
              ))}
            </select>
          </label>
        )}
        <label>
          Programme code
          <input
            name="id"
            required
            readOnly={!!p?.opened}
            defaultValue={p?.id}
            placeholder="Programme ID"
          />
        </label>
        <label>
          Programme and category
          <input
            name="title"
            required
            defaultValue={p?.title}
            placeholder="Programme · category"
          />
        </label>
        <label>
          Scheduled start · IST
          <input
            name="start"
            required
            type="datetime-local"
            defaultValue={p && fmt(p.start)}
          />
        </label>
        <label>
          Scheduled end · IST (optional)
          <input
            name="end"
            type="datetime-local"
            defaultValue={p?.end && fmt(p.end)}
          />
        </label>
        <label>
          Timing mode
          <select name="mode" defaultValue={p?.unit ?? p?.mode}>
            <option value="individual">Individual timer</option>
            <option value="squad">Per squad</option>
            <option value="team">Per team</option>
            <option value="whole">Whole programme · fixed duration</option>
            <option value="untimed">No timer</option>
          </select>
        </label>
        <label>
          Duration in minutes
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
        <label>
          Roster · one chest number and name per line
          <textarea
            rows={5}
            name="names"
            defaultValue={p?.entries.map((e) => e.name).join("\n")}
            placeholder="Chest number and name, one per line"
          />
        </label>
        <button>Save programme</button>
        {p && !p.opened && !p.entries.some((e) => e.reported) && (
          <button
            type="button"
            className="danger"
            onClick={() =>
              confirm("Remove " + p.title + " and its roster?") &&
              send({ op: "remove", id: p.id })
            }
          >
            Remove programme
          </button>
        )}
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
function FestivalImport({ venues, send }: { venues: Venue[]; send: Send }) {
  const [groups, setGroups] = useState<
    { venue: string; rev: number; programs: Program[] }[]
  >([]);
  const [message, setMessage] = useState("");
  return (
    <details>
      <summary>Import across venues</summary>
      <p>
        Arrange the Festora export using the template. Use one row per programme
        on the first sheet, with times in IST. Map each venue to its username.
        This only adds new programmes.
      </p>
      <a href="/stage-all.csv" download>
        Download multi-venue template
      </a>
      <input
        type="file"
        accept=".csv,.xlsx"
        onChange={async (e) => {
          const file = e.target.files?.[0];
          setGroups([]);
          setMessage("");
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
            if (!rows.length) throw Error("No programmes found");
            const grouped = new Map<string, Program[]>();
            for (const [index, row] of rows.entries()) {
              const id = row.venue
                ?.trim()
                .toLowerCase()
                .replace(/^venue\s*0*(\d+)$/, "venue$1");
              const venue = venues.find((v) => v.id === id);
              if (!venue)
                throw Error("Check the venue username on row " + (index + 2));
              const programs = grouped.get(id) || [];
              const item = program(
                row,
                (row.names || "")
                  .split("|")
                  .map((n) => n.trim())
                  .filter(Boolean),
              );
              if (
                [...venue.programs, ...programs].some((p) => p.id === item.id)
              )
                throw Error("Duplicate programme ID on row " + (index + 2));
              programs.push(item);
              grouped.set(id, programs);
            }
            setGroups(
              venues
                .filter((v) => grouped.has(v.id))
                .map((v) => ({
                  venue: v.id,
                  rev: v.rev,
                  programs: grouped.get(v.id)!,
                })),
            );
          } catch (e) {
            setMessage(
              e instanceof TypeError
                ? "Check headers and dates against the template."
                : String(e),
            );
          }
        }}
      />
      {message && <p role="status">{message}</p>}
      {groups.map((g) => (
        <p key={g.venue}>
          {venues.find((v) => v.id === g.venue)?.label} · {g.programs.length}{" "}
          programmes · {g.programs.reduce((n, p) => n + p.entries.length, 0)}{" "}
          entries
        </p>
      ))}
      {groups.length > 0 && (
        <button
          onClick={async () => {
            if (
              !confirm(
                "Import the listed programmes? Each venue will be saved separately.",
              )
            )
              return;
            for (const g of groups) {
              if (!(await send({ op: "import", ...g }))) {
                setMessage(
                  "Stopped at " +
                    g.venue +
                    ". Previously saved venues are excluded below.",
                );
                return;
              }
              setGroups((prev) => prev.filter((x) => x.venue !== g.venue));
            }
            setMessage("All listed venues imported.");
          }}
        >
          Import listed venues
        </button>
      )}
    </details>
  );
}
function Board({ v, t }: { v: Venue; t: number }) {
  const active = v.programs.find(live),
    future = sorted(v).filter((p) => !p.opened),
    p = active ?? future[0],
    next = future[active ? 0 : 1];
  const when = (n: number) => {
    const m = Math.ceil((n - t) / 60000);
    return Math.abs(m) >= 60
      ? date(n)
      : m > 0
        ? "In " + m + " min"
        : m === 0
          ? "Due now"
          : -m + " min late";
  };
  if (!p)
    return (
      <article>
        <h3>{v.label}</h3>
        <div className="dial">Schedule complete</div>
      </article>
    );
  const [name, category] = p.title.split(" · "),
    timed = active && (p.current || p.mode === "whole"),
    total = p.minutes * 60000,
    left = remaining(p, t),
    reported = p.entries.filter((e) => e.reported).length;
  const finished = new Set(p.entries.filter((e) => e.done).map((e) => e.code))
    .size;
  return (
    <article>
      <h3>
        {v.label}
        <span>✦</span>
      </h3>
      <div className="bill">
        <span className={active ? "on" : ""}>
          {active
            ? timed && !p.since
              ? "Paused"
              : "Live"
            : open(p, t)
              ? "Reporting open"
              : "Scheduled"}
        </span>
        <strong>{name}</strong>
        {category}
      </div>
      <div className={"dial " + (timed && left <= 60000 ? "urgent" : "")}>
        {timed ? (
          <>
            <div
              className="orbit"
              style={{
                background:
                  "conic-gradient(var(--arc) " +
                  Math.max(0, (left / total) * 100) +
                  "%, #e9e6ef 0)",
              }}
            >
              <span className={(p.current?.length ?? 3) > 1 ? "wide" : ""}>
                {p.current || "ALL"}
              </span>
            </div>
            <strong className={Math.abs(left) >= 3599000 ? "long-time" : ""}>
              {clock(p, t).replace(/^([+]?)00:/, "$1")}
            </strong>
            <small>
              {left === 0 ? "Time up" : "Time left"}
              {p.mode === "whole" && p.since && left > 0
                ? " · Ends " + date(t + left)
                : ""}
            </small>
          </>
        ) : active ? (
          <>
            {p.mode === "untimed" ? "In progress" : "Between turns"}
            <small>
              {queue(p)[0]
                ? "Next code " + queue(p)[0].code
                : "Awaiting reports"}
            </small>
          </>
        ) : (
          <>
            <strong>{fmt(p.start).slice(-5)}</strong>
            <small>
              {date(p.start).split(",")[0]} · {when(p.start)}
            </small>
          </>
        )}
      </div>
      <div className="tally">
        {active && (p.mode === "individual" || p.track) ? (
          <>
            <div className="performance-counts">
              <span>
                <strong>{finished + Number(!!p.current && left === 0)}</strong>{" "}
                Finished
              </span>
              <span>
                <strong>{queue(p).length}</strong> Waiting
              </span>
            </div>
            <div className="attendance-total">{counts(p)}</div>
          </>
        ) : (
          <>
            <strong>{counts(p)}</strong>
            {reported === p.entries.length
              ? "All reported"
              : p.entries.length - reported + " pending"}
          </>
        )}
        <progress
          aria-label="Reported"
          max={p.entries.length || 1}
          value={reported}
        />
      </div>
      <div className="coming">
        <div className="next-label">
          <small>
            Up next{" "}
            {next &&
            timed &&
            p.mode === "whole" &&
            p.since &&
            t + left > next.start
              ? "· Overlap"
              : ""}
          </small>
          {next && (
            <span className={open(next, t) ? "is-open" : ""}>
              {open(next, t) ? "● Reporting open" : "Scheduled"}
            </span>
          )}
        </div>
        <strong>{next?.title || "No further programmes"}</strong>
        {next && (
          <div className="next-stats">
            <div>
              <small>
                <Clock3 />{" "}
                {new Date(next.start).toLocaleDateString("en-GB", {
                  timeZone: "Asia/Kolkata",
                  day: "numeric",
                  month: "short",
                })}
              </small>
              <strong>
                {new Date(next.start).toLocaleTimeString("en-US", {
                  timeZone: "Asia/Kolkata",
                  hour: "numeric",
                  minute: "2-digit",
                  hour12: true,
                })}
              </strong>
            </div>
            <div>
              <small>
                <Users /> Reported
              </small>
              <strong>
                {next.entries.filter((e) => e.reported).length}/
                {next.entries.length}
              </strong>
            </div>
          </div>
        )}
      </div>
    </article>
  );
}
function Panel({
  venues,
  venue,
  p,
  t,
  send,
  admin,
}: {
  venues: Venue[];
  venue: Venue;
  p: Program;
  t: number;
  send: Send;
  admin: boolean;
}) {
  const [search, find] = useState("");
  const go = (op: string, data = {}) => send({ id: p.id, op, ...data });
  const waiting = queue(p),
    timed = p.current || p.mode === "whole",
    expired = !!timed && remaining(p, t) === 0;
  let i = 0;
  while (p.entries.some((e) => e.code === letters(i))) i++;
  return (
    <article className={live(p) ? "stage-running" : ""}>
      <small className="stage-badge">
        {p.closed
          ? "Completed"
          : live(p)
            ? "Live"
            : open(p, t)
              ? "Reporting"
              : "Scheduled"}
      </small>
      <small>
        {p.id} · {date(p.start)}
        {p.end &&
          " – " +
            new Date(p.end).toLocaleTimeString("en-IN", {
              timeZone: "Asia/Kolkata",
              hour: "numeric",
              minute: "2-digit",
            })}{" "}
        IST · {p.unit ? "per " + p.unit : p.mode}{" "}
        {p.mode !== "untimed" && p.minutes + " min"}
      </small>
      <h3>{p.title}</h3>
      {p.unit && (
        <p className="stage-note">
          Use the same letter for every member of a {p.unit}. Each letter gets
          one timer.
        </p>
      )}
      <p>
        {counts(p)} · {p.entries.filter((e) => e.done).length} finished ·{" "}
        {p.entries.filter((e) => !e.reported).length}{" "}
        {p.closed ? "absent" : "pending"}
      </p>
      {!admin && !p.opened && !p.closed && (
        <details
          className="timing-editor"
          onToggle={(e) => {
            if (!e.currentTarget.open)
              e.currentTarget.querySelector("form")?.reset();
          }}
          key={[p.start, p.end, p.minutes].join("-")}
        >
          <summary>Edit timings</summary>
          <form
            onSubmit={async (ev) => {
              ev.preventDefault();
              const f = ev.currentTarget,
                r = readForm(f);
              if (
                await go("timing", {
                  start: Date.parse(r.start + "+05:30"),
                  end: r.end ? Date.parse(r.end + "+05:30") : null,
                  minutes: Number(r.minutes),
                })
              )
                f.closest("details")?.removeAttribute("open");
            }}
          >
            <label>
              Scheduled start · IST
              <input
                name="start"
                type="datetime-local"
                required
                defaultValue={fmt(p.start)}
              />
            </label>
            <label>
              Scheduled end · IST (optional)
              <input
                name="end"
                type="datetime-local"
                defaultValue={p.end ? fmt(p.end) : ""}
              />
            </label>
            {p.mode !== "untimed" && (
              <label>
                Minutes{" "}
                {p.mode === "whole"
                  ? "for whole programme"
                  : "per " + (p.unit || "candidate")}
                <input
                  name="minutes"
                  type="number"
                  min="0.1"
                  max="1440"
                  step="any"
                  required
                  defaultValue={p.minutes}
                />
              </label>
            )}
            <p>
              Save before starting. Closing this editor discards unsaved
              changes.
            </p>
            <button>Save timings</button>
          </form>
        </details>
      )}
      {admin && (
        <Editor
          key={JSON.stringify(p)}
          p={p}
          send={send}
          venue={venue}
          venues={venues}
        />
      )}
      {p.closed ? (
        <>
          <b>Completed · {date(p.closed)}</b>
          {admin && (
            <button
              onClick={() => confirm("Reopen " + p.title + "?") && go("reopen")}
            >
              Reopen
            </button>
          )}
        </>
      ) : !p.opened ? (
        <>
          <p>
            {open(p, t)
              ? "Reporting open"
              : "Reporting opens " + date(p.start - 1800000)}
          </p>
          {(admin || t >= p.start) && (
            <button
              className="begin-show"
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
              <h2 className={remaining(p, t) <= 60000 ? "warn" : ""}>
                {p.current} {clock(p, t)}
              </h2>
              {p.mode === "whole" && p.since && !expired && (
                <p>Expected finish · {date(t + remaining(p, t))}</p>
              )}
              {expired ? (
                <b role="status">Time up</b>
              ) : (
                <button onClick={() => go(p.since ? "pause" : "resume")}>
                  {p.since ? "Pause" : "Resume"}
                </button>
              )}
              {p.current && !expired && (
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
                  disabled={!!p.current && !expired}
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
      <details className="attendance-panel">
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
                  {admin && !p.closed && !e.done && p.current !== e.code && (
                    <button
                      className="danger"
                      onClick={() =>
                        confirm("Clear this report and code?") &&
                        go("unreport", { name: e.name })
                      }
                    >
                      Undo report
                    </button>
                  )}
                  {p.track && live(p) && !e.done && (
                    <button onClick={() => go("submit", { name: e.name })}>
                      Submitted
                    </button>
                  )}
                </span>
              ) : open(p, t) || (admin && !p.closed) ? (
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
                      defaultValue={p.unit ? "" : letters(i)}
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
      {live(p) && (!p.current || expired) && (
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
  const [query, setQuery] = useState("");
  const [visible, reveal] = useState(false);
  const [filter, filterBy] = useState("All");
  const [notice, notify] = useState("");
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
  type Pending = {
    code?: string;
    op: string;
    id: string;
    venue: string;
    rev: number;
    actionId: string;
    at: number;
    name?: string;
  };
  const storage = "noor-pending";
  const pending = useRef<Pending[]>([]);
  const [waitingCount, countPending] = useState(0);
  const [conflict, review] = useState("");
  const blocked = useRef(false);
  const flushing = useRef(false);
  const [undo, offer] = useState<{
    id: string;
    op: string;
    rev: number;
    before?: Program;
  } | null>(null);
  function persist(list: Pending[]) {
    if (list.length) sessionStorage.setItem(storage, JSON.stringify(list));
    else sessionStorage.removeItem(storage);
    pending.current = list;
    countPending(list.length);
  }
  async function flush() {
    if (flushing.current || blocked.current || !token || admin) return;
    flushing.current = true;
    try {
      while (pending.current.length) {
        const action = pending.current[0];
        await request(action, token);
        persist(pending.current.slice(1));
      }
      await sync(true);
    } catch (err) {
      const status = (err as { status?: number }).status;
      if (status === 401) {
        reset();
        return;
      }
      if (status && status >= 400 && status < 500 && status !== 429) {
        blocked.current = true;
        review(err instanceof Error ? err.message : "Check pending changes");
        offer(null);
        await sync(true);
      } else lost(true);
    } finally {
      flushing.current = false;
      lock(false);
    }
  }
  function reset() {
    sessionStorage.removeItem(key);
    offer(null);
    review("");
    blocked.current = false;
    pending.current = [];
    countPending(0);
    auth("");
    ref.current = [];
    set([]);
    lost(true);
    seq.current++;
  }
  async function sync(force = false) {
    const run = ++seq.current;
    try {
      const start = Date.now();
      const data = await request(
        {
          op: "sync",
          versions: force
            ? {}
            : Object.fromEntries(ref.current.map((v) => [v.id, v.rev])),
        },
        token,
      );
      if (run !== seq.current) return;
      if (data.admin !== admin) {
        reset();
        return;
      }
      offset.current = data.now - (start + Date.now()) / 2;
      if (!ref.current.length) tick(data.now);
      ref.current = data.rows.map((v: Venue) =>
        v.programs ? v : ref.current.find((x) => x.id === v.id),
      );
      set(ref.current);
      if (!admin && ref.current[0] && !pending.current.length) {
        const saved = JSON.parse(
          sessionStorage.getItem(storage) || "[]",
        ) as Pending[];
        if (saved.length && saved[0].venue === ref.current[0].id) {
          persist(saved);
          lock(true);
        }
      }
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
      if (!flushing.current) {
        if (!admin && pending.current.length && !blocked.current) await flush();
        else await sync();
      }
      if (active) timeout = window.setTimeout(poll, 1500);
    }
    void poll();
    const clockId = setInterval(
      () => tick((previous) => Math.max(previous, Date.now() + offset.current)),
      250,
    );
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
    if (!admin && token && v && !v.restricted) {
      if (blocked.current || ref.current[0]?.rev !== v.rev) return false;
      try {
        const action = {
          ...a,
          venue: v.id,
          rev: v.rev,
          at: Math.round(Date.now() + offset.current),
          actionId: crypto.randomUUID(),
        } as Pending;
        const next = structuredClone(v);
        const index = v.programs.findIndex((p) => p.id === action.id);
        if (index < 0) throw Error("Programme unavailable");
        if (action.op === "undo") {
          if (!undo?.before || undo.rev !== v.rev)
            throw Error("Undo unavailable");
          next.programs[index] = undo.before;
        } else update(next.programs, action, false, action.at);
        next.rev++;
        persist([...pending.current, action]);
        seq.current++;
        ref.current = [next];
        set([next]);
        fail("");
        notify("");
        offer(
          ["undo", "timing"].includes(action.op)
            ? null
            : {
                id: action.id,
                op: action.op,
                rev: next.rev,
                before: v.programs[index],
              },
        );
        if (navigator.onLine) void flush();
        else lost(true);
        return true;
      } catch (err) {
        fail(err instanceof Error ? err.message : "Cannot save action");
        return false;
      }
    }
    lock(true);
    fail("");
    notify("");
    try {
      const data = await request({ venue: v?.id, rev: v?.rev, ...a }, token);
      if (data.token) {
        sessionStorage.setItem(key, data.token);
        auth(data.token);
      } else await sync();
      if (a.op === "timing") notify("Timings saved");
      if (a.op === "save" || a.op === "rename" || a.op === "remove")
        notify(
          a.op === "rename"
            ? "Venue name saved"
            : a.op === "remove"
              ? "Programme removed"
              : "Programme saved",
        );
      if (a.destination) pick(String(a.destination));
      return true;
    } catch (e) {
      fail(e instanceof Error ? e.message : "Connection failed");
      if (token) await sync();
      return false;
    } finally {
      lock(false);
    }
  };
  const [tool, setTool] = useState("");
  const toggle = (name: string) => setTool(tool === name ? "" : name);
  const now = v?.programs.find(live);
  const bell = useBell(!admin, now, offset);
  const programs = v?.programs || [];
  const nextReport = programs
    .filter((p) => !p.opened && open(p, t))
    .sort((a, b) => a.start - b.start)[0];
  function showProgramme(p: Program, attendance = false) {
    setQuery("");
    filterBy("All");
    requestAnimationFrame(() => {
      const row = document.getElementById(
        "programme-" + p.id,
      ) as HTMLDetailsElement | null;
      if (!row) return;
      row.open = true;
      const target = attendance
        ? row.querySelector<HTMLDetailsElement>(".attendance-panel")
        : null;
      if (target) target.open = true;
      (target || row).scrollIntoView({ block: "start" });
    });
  }
  const matches = (p: Program) =>
    (p.id + " " + p.title).toLowerCase().includes(query.toLowerCase().trim()) &&
    (filter === "All" || (filter === "Reporting" ? open(p, t) : !!p.closed));
  if (!admin && !token)
    return (
      <main className="ns-stage stage-entry">
        <a href="/">
          <ArrowLeft size={17} /> Back to Noor Show
        </a>
        <section>
          <aside>
            <img
              className="noor-brand"
              src="/assets/cinema/noor-official-logo.webp"
              alt="Noor Show 26"
            />
            <h1>
              Stage
              <br />
              <em>Volunteer</em>
            </h1>
          </aside>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              send({ op: "login", ...readForm(e.currentTarget) });
            }}
          >
            <small>VENUE ACCESS</small>
            <h2>Volunteer sign in</h2>
            <p>Manage reporting, timers and your stage schedule.</p>
            <label>
              Username
              <div>
                <UserRound size={18} />
                <input
                  name="username"
                  autoComplete="username"
                  autoCapitalize="none"
                  spellCheck={false}
                  placeholder="venue1"
                  required
                />
              </div>
            </label>
            <label>
              Password
              <div>
                <LockKeyhole size={18} />
                <input
                  name="password"
                  type={visible ? "text" : "password"}
                  required
                  placeholder="Enter your password"
                  autoComplete="current-password"
                />
                <button
                  type="button"
                  aria-label={visible ? "Hide password" : "Show password"}
                  onClick={() => reveal(!visible)}
                >
                  {visible ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </label>
            {error && (
              <p role="alert" className="warn">
                {error}
              </p>
            )}
            <button type="submit" disabled={busy}>
              {busy ? "Signing in…" : "Sign in"} <ArrowRight size={18} />
            </button>
          </form>
        </section>
      </main>
    );
  return (
    <div
      className={
        "ns-stage " +
        (tv
          ? "stage-tv"
          : admin
            ? "stage-admin stage-console"
            : "stage-console volunteer-console")
      }
    >
      <header>
        <div>
          <img
            className="noor-brand"
            src="/assets/cinema/noor-official-logo.webp"
            alt="Noor Show 26"
          />
          <h2>
            {tv
              ? "Live Stage Monitor"
              : admin
                ? "Stage Control"
                : v?.label || "Stage Volunteer"}
          </h2>
        </div>
        {tv && <time>{date(t)} IST</time>}
        {!admin && <a href="/">Home</a>}
        {!admin && (
          <button
            className="bell-toggle"
            title={bell.label}
            aria-label={bell.label}
            onClick={bell.toggle}
          >
            {bell.active ? <Bell size={17} /> : <BellOff size={17} />}
          </button>
        )}
        {token && (
          <>
            <b>
              {offline
                ? admin
                  ? "Disconnected · controls locked"
                  : "Offline"
                : "● Online"}
            </b>
            {admin ? (
              <>
                {tv && document.fullscreenEnabled && (
                  <button
                    aria-label="Toggle fullscreen"
                    onClick={() =>
                      document.fullscreenElement
                        ? document.exitFullscreen()
                        : document.documentElement.requestFullscreen()
                    }
                  >
                    <Maximize size={18} />
                  </button>
                )}
                <button
                  onClick={() => {
                    if (tv && document.fullscreenElement)
                      void document.exitFullscreen();
                    show(!tv);
                  }}
                >
                  {tv ? (
                    "Exit TV"
                  ) : (
                    <>
                      <Monitor size={17} /> Live Control TV
                    </>
                  )}
                </button>
              </>
            ) : (
              <button
                onClick={() => {
                  if (waitingCount) {
                    fail("Review pending actions before signing out.");
                    return;
                  }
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
      {!admin && waitingCount > 0 && (
        <div className="sync-strip" role="status">
          {conflict ? (
            <>
              <div>
                {conflict} These actions were not confirmed. Check the live
                schedule before re-entering them.
                {pending.current.map((a) => (
                  <div key={a.actionId}>
                    {a.id} · {a.op} {a.name} {a.code}
                  </div>
                ))}
              </div>
              <button
                onClick={() => {
                  if (
                    confirm(
                      "Clear these pending actions and keep the server version?",
                    )
                  ) {
                    persist([]);
                    blocked.current = false;
                    review("");
                    void sync();
                  }
                }}
              >
                Clear pending actions
              </button>
            </>
          ) : (
            <>
              {waitingCount} pending ·{" "}
              {offline
                ? "Keep this tab open. Will retry automatically."
                : "Saving…"}
            </>
          )}
        </div>
      )}
      {!admin && undo && undo.rev === v?.rev && (
        <button
          className="undo-action"
          onClick={() => {
            if (confirm("Undo " + undo.op + " for " + undo.before?.title + "?"))
              void send({ op: "undo", id: undo.id });
          }}
        >
          ↶ Undo {undo.op} · {undo.id}
        </button>
      )}
      {error && (
        <button role="alert" onClick={() => fail("")}>
          {error} ×
        </button>
      )}
      {notice && !tv && <p role="status">{notice}</p>}
      {!token ? (
        <p>Your admin session has expired. Sign out and sign in again.</p>
      ) : tv ? (
        <div className="boards">
          {venues.map((x) => (
            <Board key={x.id} v={x} t={t} />
          ))}
        </div>
      ) : (
        <fieldset disabled={(admin && offline) || busy || !!conflict}>
          {admin && (
            <>
              <div className="control-row">
                <div className="venue-switch">
                  {venues.map((x) => (
                    <button
                      key={x.id}
                      aria-pressed={x.id === v?.id}
                      onClick={() => {
                        pick(x.id);
                        setTool("");
                        setQuery("");
                        filterBy("All");
                      }}
                    >
                      {x.label}
                    </button>
                  ))}
                </div>
                <button
                  aria-expanded={tool === "manage"}
                  onClick={() => toggle("manage")}
                >
                  <SlidersHorizontal size={16} /> Manage
                </button>
                {v && (
                  <>
                    <button
                      aria-expanded={tool === "import"}
                      onClick={() => toggle("import")}
                    >
                      <Upload size={16} /> Import
                    </button>
                    <button
                      aria-expanded={tool === "add"}
                      onClick={() => toggle("add")}
                    >
                      <Plus size={18} /> Add programme
                    </button>
                  </>
                )}
              </div>
              {tool === "manage" && (
                <>
                  {" "}
                  <div className="stage-settings">
                    <details>
                      <summary>Admin password</summary>
                      <form
                        onSubmit={async (e) => {
                          e.preventDefault();
                          const f = e.currentTarget,
                            r = readForm(f);
                          if (r.password !== r.repeat) {
                            fail("Passwords do not match.");
                            return;
                          }
                          if (
                            await send({
                              op: "password",
                              current: r.current,
                              password: r.password,
                            })
                          ) {
                            f.reset();
                            notify(
                              "Admin password updated. Other Stage Control sessions signed out.",
                            );
                          }
                        }}
                      >
                        <input
                          required
                          type="password"
                          name="current"
                          autoComplete="current-password"
                          placeholder="Current password"
                        />
                        <input
                          required
                          type="password"
                          name="password"
                          autoComplete="new-password"
                          minLength={8}
                          placeholder="New password · 8+ characters"
                        />
                        <input
                          required
                          type="password"
                          name="repeat"
                          autoComplete="new-password"
                          minLength={8}
                          placeholder="Confirm new password"
                        />
                        <button>Change password</button>
                      </form>
                    </details>
                    <details>
                      <summary>Venue accounts</summary>
                      {v && (
                        <form
                          key={v.id + v.label}
                          onSubmit={(e) => {
                            e.preventDefault();
                            send({
                              op: "rename",
                              label: readForm(e.currentTarget).label,
                            });
                          }}
                        >
                          <label>
                            Username
                            <input value={v.id} readOnly />
                          </label>
                          <label>
                            Display name
                            <input
                              name="label"
                              required
                              maxLength={60}
                              defaultValue={v.label}
                              style={{ textTransform: "uppercase" }}
                            />
                          </label>
                          <button>Save display name</button>
                        </form>
                      )}
                      <h3>Create account or reset password</h3>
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
                            notify("Saved " + r.venue);
                            f.reset();
                          }
                        }}
                      >
                        <label>
                          Username
                          <input
                            onChange={(e) => {
                              const id = e.currentTarget.value;
                              const field =
                                e.currentTarget.form?.elements.namedItem(
                                  "label",
                                ) as HTMLInputElement;
                              field.value =
                                venues.find((x) => x.id === id)?.label ??
                                id.replace(/^venue([0-9]+)$/, "VENUE $1");
                            }}
                            name="venue"
                            key={v?.id}
                            defaultValue={v?.id}
                            required
                            placeholder="Username · venue1"
                            autoCapitalize="none"
                            pattern="venue[1-9][0-9]*"
                            title="Use venue followed by its number"
                          />
                        </label>
                        <label>
                          Display name
                          <input
                            key={v?.id + ":" + v?.label}
                            name="label"
                            required
                            maxLength={60}
                            placeholder="Display name · VENUE 1"
                            defaultValue={v?.label}
                            style={{ textTransform: "uppercase" }}
                          />
                        </label>
                        <input
                          type="password"
                          name="password"
                          required
                          minLength={8}
                          placeholder="Password · 8+ characters"
                        />
                        <button>Save account</button>
                      </form>
                    </details>
                  </div>
                </>
              )}
              {tool === "import" && (
                <div className="stage-settings" key={v?.id}>
                  <Importer send={send} />
                  <FestivalImport venues={venues} send={send} />
                </div>
              )}
              {tool === "add" && v && <Editor key={v.id} send={send} />}
            </>
          )}
          {v && (
            <div key={v.id}>
              {v.restricted && admin && (
                <p className="stage-note">
                  You can edit all programmes. Volunteers have schedule-only
                  access until you change the password for {v.id} in Venue
                  accounts.
                </p>
              )}
              {v.restricted && !admin && (
                <article>
                  <h3>Schedule preview</h3>
                  <p>
                    {admin
                      ? "Student records are private. Open Venue accounts and set a new password for " +
                        v.id +
                        " to enable reporting and editing."
                      : "Your administrator must set a private venue password before reporting opens."}
                  </p>
                </article>
              )}
              {now && (
                <div className="live-strip">
                  <span>
                    <Radio size={18} /> LIVE
                  </span>
                  <strong>{now.title}</strong>
                  <div>
                    {now.current && (
                      <>
                        On stage <b>{now.current}</b>
                      </>
                    )}
                    {(now.current || now.mode === "whole") && (
                      <strong>{clock(now, t)}</strong>
                    )}
                  </div>
                  {!admin && (
                    <section className="timer-actions">
                      {(now.current || now.mode === "whole") &&
                        remaining(now, t) > 0 && (
                          <>
                            <button
                              onClick={() =>
                                send({
                                  id: now.id,
                                  op: now.since ? "pause" : "resume",
                                })
                              }
                            >
                              {now.since ? "Pause" : "Resume"}
                            </button>
                            {now.current && (
                              <button
                                onClick={() =>
                                  send({ id: now.id, op: "finish" })
                                }
                              >
                                Finish {now.current}
                              </button>
                            )}
                          </>
                        )}
                      <button onClick={() => showProgramme(now)}>
                        Stage controls
                      </button>
                    </section>
                  )}
                </div>
              )}
              {!admin && !v.restricted && now && (
                <Performance
                  key={now.id}
                  label={v.label}
                  p={now}
                  t={t}
                  clock={clock(now, t)}
                  offline={offline}
                />
              )}
              {!admin && !v.restricted && nextReport && (
                <section className="report-shortcut">
                  <div>
                    <small>
                      Reporting open{" "}
                      {nextReport.start < t ? " · " + delay(nextReport, t) : ""}
                    </small>
                    <h3>{nextReport.title}</h3>
                    <span>
                      {date(nextReport.start)} IST · {counts(nextReport)}
                    </span>
                  </div>
                  <button onClick={() => showProgramme(nextReport, true)}>
                    <Users size={17} /> Report candidates
                  </button>
                </section>
              )}
              <section className="stage-metrics">
                {[
                  ["Programmes", programs.length],
                  [
                    "Reported",
                    programs.reduce(
                      (n, p) => n + p.entries.filter((e) => e.reported).length,
                      0,
                    ),
                  ],
                  ["Completed", programs.filter((p) => p.closed).length],
                ].map(([label, value]) => (
                  <div key={label}>
                    {
                      <span>
                        {label === "Reported" ? (
                          <Users />
                        ) : label === "Completed" ? (
                          <CircleCheck />
                        ) : (
                          <CalendarDays />
                        )}
                      </span>
                    }
                    <strong>{value}</strong>
                    {label}
                  </div>
                ))}
              </section>
              <div className="schedule-tools">
                <h3 className="schedule-heading">
                  <CalendarDays size={21} /> Schedule <small>IST</small>
                </h3>
                <input
                  type="search"
                  placeholder="Search programme or code"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
                <div className="stage-tabs">
                  {["All", "Reporting", "Completed"].map((f) => (
                    <button
                      key={f}
                      aria-pressed={filter === f}
                      onClick={() => filterBy(f)}
                    >
                      {f}
                    </button>
                  ))}
                </div>
              </div>
              {(admin || !v.restricted) && (
                <div className="program-grid table-labels">
                  <span>Time · IST</span>
                  <span>Programme</span>
                  <span>Duration</span>
                  <span>Reported</span>
                  <span>Status</span>
                </div>
              )}
              {!programs.some(matches) && (
                <article className="stage-blank">
                  <CalendarDays />
                  <h3>
                    {programs.length
                      ? "No matching programmes"
                      : "No programmes scheduled"}
                  </h3>
                  <p>
                    {programs.length
                      ? "Choose All to view the full schedule."
                      : admin
                        ? "Add a programme or import a schedule for this username."
                        : "Scheduled programmes will appear here automatically."}
                  </p>
                </article>
              )}
              {sorted(v)
                .filter(matches)
                .sort(
                  (a, b) =>
                    Number(!!a.closed) - Number(!!b.closed) ||
                    Number(!!live(b)) - Number(!!live(a)),
                )
                .map((p) =>
                  v.restricted && !admin ? (
                    <article key={p.id}>
                      <small>
                        {p.id} · {date(p.start)} –{" "}
                        {p.end && fmt(p.end).slice(-5)} IST
                      </small>
                      <h3>{p.title}</h3>
                      {p.unit && (
                        <p className="stage-note">
                          Use the same letter for every member of a {p.unit}.
                          Each letter gets one timer.
                        </p>
                      )}
                      {admin && (
                        <details>
                          <summary>{p.entries.length} candidates</summary>
                          {p.entries.map((e) => (
                            <p key={e.name}>{e.name}</p>
                          ))}
                        </details>
                      )}
                    </article>
                  ) : (
                    <details
                      id={"programme-" + p.id}
                      key={p.id}
                      className="program-row"
                    >
                      <summary className="program-grid">
                        <span>
                          {fmt(p.start).slice(-5)}
                          <em>{date(p.start).split(",")[0]}</em>
                        </span>
                        <span>
                          {p.title}
                          <em>{p.id}</em>
                        </span>
                        <span>
                          {p.mode === "untimed"
                            ? "Untimed"
                            : p.minutes + " min"}
                          <em>
                            {p.unit
                              ? "Per " + p.unit
                              : p.mode === "whole"
                                ? "Whole programme"
                                : p.mode === "individual"
                                  ? "Per candidate"
                                  : ""}
                          </em>
                        </span>
                        <span>
                          {counts(p).split(" ")[0]}
                          <progress
                            max={p.entries.length || 1}
                            value={p.entries.filter((e) => e.reported).length}
                          />
                        </span>
                        <span>
                          <i
                            className={
                              live(p) ? "running" : open(p, t) ? "taking" : ""
                            }
                          >
                            {live(p)
                              ? "Live"
                              : p.closed
                                ? "Completed"
                                : open(p, t)
                                  ? "Reporting"
                                  : "Scheduled"}
                          </i>
                        </span>
                        <ChevronDown size={18} />
                      </summary>
                      <Panel
                        venues={venues}
                        venue={v}
                        p={p}
                        admin={admin}
                        t={t}
                        send={send}
                      />
                    </details>
                  ),
                )}
            </div>
          )}
        </fieldset>
      )}
    </div>
  );
}
