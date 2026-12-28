export type Entry = {
  name: string;
  code?: string;
  reported?: number;
  done?: number;
  skipped?: boolean;
  elapsed?: number;
};
export type Program = {
  id: string;
  title: string;
  start: number;
  end?: number;
  unit?: "team" | "squad";
  mode: "individual" | "whole" | "untimed";
  minutes: number;
  entries: Entry[];
  codes: boolean;
  late: boolean;
  track: boolean;
  opened?: number;
  closed?: number;
  current?: string;
  since?: number;
  used?: number;
};
export type Venue = {
  label: string;
  pending?: boolean;
  restricted?: boolean;
  id: string;
  rev: number;
  programs: Program[];
};
export const open = (p: Program, t: number) =>
  !p.closed && (p.opened ? p.late : t >= p.start - 1800000);
export const elapsed = (p: Program, t: number) =>
  Math.min(
    p.minutes * 60000,
    (p.used || 0) + (p.since ? Math.max(0, t - p.since) : 0),
  );
export const remaining = (p: Program, t: number) =>
  Math.max(0, p.minutes * 60000 - elapsed(p, t));
function changeDuration(p: Program, minutes: number, t: number) {
  if (minutes === p.minutes) return;
  if (p.current || (p.opened && !p.closed && p.mode === "whole")) {
    p.used = Math.min(elapsed(p, t), minutes * 60000);
    if (p.since) p.since = t;
  }
  p.minutes = minutes;
}
export function letters(i: number): string {
  return (
    (i >= 26 ? letters(Math.floor(i / 26) - 1) : "") +
    String.fromCharCode(65 + (i % 26))
  );
}
export const queue = (p: Program) =>
  p.entries
    .filter((e) => e.reported && !e.done && e.code !== p.current)
    .filter(
      (e, i, all) => !p.unit || all.findIndex((x) => x.code === e.code) === i,
    )
    .sort(
      (a, b) =>
        Number(!!a.skipped) - Number(!!b.skipped) ||
        a.code!.length - b.code!.length ||
        a.code!.localeCompare(b.code!),
    );
export function check(ok: unknown, msg: string): asserts ok {
  if (!ok) throw Error(msg);
}
export function validate(p: Program) {
  check(
    p.unit === undefined ||
      (p.mode === "individual" && ["team", "squad"].includes(p.unit)),
    "Invalid timer unit",
  );
  check(
    p.end == null ||
      (Number.isFinite(p.end) && p.end > p.start && p.end < 4102444800000),
    "Scheduled end must follow start",
  );
  check(
    typeof p.id === "string" &&
      !!p.id.trim() &&
      p.id.length <= 120 &&
      typeof p.title === "string" &&
      p.title.trim() &&
      p.title.length <= 200,
    "Provide programme ID and title",
  );
  check(
    ["individual", "whole", "untimed"].includes(p.mode) &&
      Number.isFinite(p.start) &&
      p.start > 0 &&
      p.start < 4102444800000,
    "Check mode and date",
  );
  check(
    Number.isFinite(p.minutes) &&
      p.minutes >= (p.mode === "untimed" ? 0 : 0.1) &&
      p.minutes <= 1440,
    "Check duration",
  );
  check(
    [p.codes, p.late, p.track].every((x) => typeof x === "boolean") &&
      (p.mode !== "individual" || p.codes),
    "Individual timers require codes",
  );
  check(
    Array.isArray(p.entries) &&
      p.entries.length <= 2000 &&
      p.entries.every(
        (e) =>
          typeof e.name === "string" && e.name.trim() && e.name.length <= 200,
      ) &&
      new Set(p.entries.map((e) => e.name)).size === p.entries.length,
    "Use unique candidate names with chest numbers",
  );
}
export function update(list: Program[], a: any, admin: boolean, t: number) {
  const p = list.find((x) => x.id === a.id);
  if (a.op === "save") {
    check(admin, "Admin required");
    const { id, title, start, mode, minutes, codes, track, late, entries } =
      a.program;
    const next: Program = {
      id,
      title,
      start,
      unit: a.program.unit,
      end: a.program.end ?? undefined,
      mode,
      minutes,
      codes,
      track,
      late,
      entries: entries.map((e: Entry) => ({ name: e.name })),
    };
    validate(next);
    check(
      !p ||
        p.unit === next.unit ||
        (!p.opened && !p.entries.some((x) => x.reported)),
      "Keep the original timer unit after reporting starts",
    );
    if (!p) {
      check(a.id == null, "Programme changed. Reopen the editor.");
      check(!list.some((x) => x.id === id), "Duplicate programme ID");
      list.push(next);
      return;
    }
    check(
      !list.some((other) => other !== p && other.id === id),
      "Duplicate programme ID",
    );
    check(
      !p.opened || (p.mode === mode && p.codes === codes && id === p.id),
      "Keep the original code and timer mode after starting.",
    );
    check(
      !p.closed || p.minutes === minutes,
      "Reopen before changing a finished timer.",
    );
    if (p.entries.some((e) => e.reported)) {
      check(
        p.codes === codes &&
          p.entries
            .filter((e) => e.reported)
            .every((e) => next.entries.some((n) => e.name === n.name)),
        "Keep reported roster and code settings",
      );
      next.entries = next.entries.map(
        (e) => p.entries.find((n) => n.name === e.name) || e,
      );
    }
    changeDuration(p, next.minutes, t);
    Object.assign(p, next);
    return;
  }
  if (a.op === "remove") {
    check(
      admin && p && !p.opened && !p.entries.some((e) => e.reported),
      "Only unstarted programmes without reports can be removed.",
    );
    list.splice(list.indexOf(p), 1);
    return;
  }
  if (a.op === "resetProgram") {
    check(admin, "Admin required");
    check(p && (p.opened || p.closed), "Programme has not started.");
    delete p.opened;
    delete p.closed;
    delete p.current;
    delete p.since;
    delete p.used;
    for (const entry of p.entries) {
      delete entry.reported;
      delete entry.code;
      delete entry.done;
      delete entry.elapsed;
      delete entry.skipped;
    }
    return;
  }
  if (a.op === "reopen") {
    check(
      admin && p?.closed && !list.some((x) => x.opened && !x.closed),
      "Finish the current programme before reopening.",
    );
    delete p.closed;
    return;
  }
  check(p && !p.closed, "Programme is unavailable");
  if (a.op === "timing") {
    check(!p.opened, "Volunteer timing edits close when the programme starts.");
    const next = {
      ...p,
      start: a.start,
      end: a.end ?? undefined,
      minutes: p.mode === "untimed" ? p.minutes : a.minutes,
    };
    validate(next);
    changeDuration(p, next.minutes, t);
    p.start = next.start;
    p.end = next.end;
    return;
  }
  // A phone may sleep through expiry. Settle at the deadline on the next action.
  if (
    p.current &&
    remaining(p, t) === 0 &&
    ["start", "close", "finish"].includes(a.op)
  ) {
    finishCurrent(p, t);
    if (a.op === "finish") return;
  }
  const e = p.entries.find((x) => x.name === a.name);
  const current = p.entries.find((x) => x.code && x.code === p.current);
  if (a.op === "unreport") {
    check(
      admin && e?.reported && !e.done && e.code !== p.current,
      "Cannot clear an active or finished candidate.",
    );
    delete e.reported;
    delete e.code;
    delete e.skipped;
    return;
  }
  if (a.op === "report") {
    check(e && !e.reported && (admin || open(p, t)), "Reporting unavailable");
    const code = p.codes
      ? String(a.code ?? "")
          .trim()
          .toUpperCase()
      : String(p.entries.indexOf(e) + 1);
    check(!p.codes || /^[A-Z]{1,3}$/.test(code), "Enter a letter code");
    const member = p.entries.find((x) => x.code === code);
    check(!member || p.unit, "Code already taken");
    check(!member?.done, "This group already finished");
    if (member?.skipped) e.skipped = true;
    e.reported = t;
    e.code = code;
    return;
  }
  if (a.op === "begin") {
    check(
      !p.opened && !list.some((x) => x.opened && !x.closed),
      "Another programme is live",
    );
    check(admin || t >= p.start, "Wait for scheduled start");
    p.opened = t;
    if (p.mode === "whole") p.since = t;
    return;
  }
  check(p.opened, "Start the programme first");
  switch (a.op) {
    case "start":
    case "skip":
      check(
        p.mode === "individual" &&
          e?.reported &&
          !e.done &&
          e.code !== p.current,
        "Select a waiting candidate",
      );
      if (a.op === "skip") {
        for (const x of p.entries) if (x.code === e.code) x.skipped = true;
        break;
      }
      check(!current, "Finish the current performance first");
      p.current = e.code;
      p.since = t;
      p.used = 0;
      break;
    case "pause":
      check(p.since && remaining(p, t) > 0, "Timer already stopped");
      p.used = elapsed(p, t);
      delete p.since;
      break;
    case "resume":
      check(
        remaining(p, t) > 0 && !p.since && (current || p.mode === "whole"),
        "No paused timer",
      );
      p.since = t;
      break;
    case "finish":
      check(current, "No active candidate");
      finishCurrent(p, t);
      break;
    case "submit":
      check(
        p.mode !== "individual" && p.track && e?.reported && !e.done,
        "No pending submission",
      );
      e.done = t;
      break;
    case "extend":
      check(
        admin &&
          p.mode === "whole" &&
          Number.isFinite(a.extra) &&
          a.extra > 0 &&
          a.extra <= 240,
        "Check extension",
      );
      changeDuration(p, p.minutes + a.extra, t);
      break;
    case "close":
      check(!current, "Finish current performance");
      check(
        !(p.mode === "individual" || p.track) ||
          !queue(p).length ||
          (admin && a.reason?.trim()),
        "Resolve outstanding entries or ask admin to close with a reason",
      );
      p.used = elapsed(p, t);
      delete p.since;
      p.closed = t;
      break;
    default:
      throw Error("Unknown action");
  }
}

function finishCurrent(p: Program, t: number) {
  for (const x of p.entries)
    if (x.code === p.current) {
      x.elapsed = elapsed(p, t);
      x.done = p.since
        ? Math.min(t, p.since + p.minutes * 60000 - (p.used || 0))
        : t;
    }
  delete p.current;
  delete p.since;
  p.used = 0;
}
