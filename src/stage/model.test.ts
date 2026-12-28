import { test } from "node:test";
import assert from "node:assert/strict";
import {
  Program,
  letters,
  update,
  open,
  elapsed,
  remaining,
  queue,
} from "./model.ts";
const t = 2000000000;
function fixture(mode: Program["mode"] = "individual"): Program {
  return {
    id: mode,
    title: mode,
    start: t,
    minutes: 3,
    mode,
    entries: [{ name: "one" }, { name: "two" }],
    codes: true,
    late: true,
    track: mode === "whole",
  };
}
test("late reporting, jumping, exclusivity and code uniqueness", () => {
  const p = fixture(),
    q = fixture("whole"),
    list = [p, q];
  const send = (op: string, data = {}) =>
    update(list, { op, id: p.id, ...data }, false, t);
  assert.equal(open(p, t - 1800001), false);
  assert.equal(open(p, t - 1800000), true);
  assert.equal(letters(26), "AA");
  send("report", { name: "one", code: "A" });
  send("begin");
  assert.throws(() => send("begin", { id: q.id }));
  assert.throws(() => send("report", { name: "two", code: "a" }));
  send("report", { name: "two", code: "B" });
  send("skip", { name: "one" });
  assert.equal(queue(p)[0].code, "B");
  send("start", { name: "two" });
  send("report", { id: q.id, name: "two", code: "B" });
  assert.throws(() => send("start", { name: "one" }));
  send("finish");
  assert.throws(() => send("close"));
  send("start", { name: "one" });
  send("finish");
  send("close");
  assert.equal(open(p, t), false);
});
test("fixed duration starts on actual start, excludes pauses, admin extends", () => {
  const p = fixture("whole");
  const at = (op: string, s: number, admin = false) =>
    update([p], { id: p.id, op, extra: 1 }, admin, t + s * 1000);
  at("begin", 120);
  at("pause", 130);
  at("resume", 170);
  assert.equal(elapsed(p, t + 180000), 20000);
  assert.throws(() => at("extend", 180));
  at("extend", 180, true);
  assert.equal(p.minutes, 4);
});
test("untimed programmes have no running clock", () => {
  const p = fixture("untimed");
  update([p], { op: "begin", id: p.id }, false, t);
  assert.equal(p.since, undefined);
  update([p], { op: "close", id: p.id }, false, t + 1000);
  assert.ok(p.closed);
});
test("only admins can edit a running programme and reported codes survive", () => {
  const p = fixture();
  update([p], { op: "report", id: p.id, name: "one", code: "A" }, false, t);
  update([p], { op: "begin", id: p.id }, false, t);
  const action = {
    op: "save",
    id: p.id,
    program: {
      ...fixture(),
      title: "Updated",
      entries: [{ name: "one" }, { name: "three" }],
    },
  };
  assert.throws(() => update([p], action, false, t));
  update([p], action, true, t);
  assert.equal(p.title, "Updated");
  assert.equal(p.entries[0].code, "A");
  assert.ok(p.opened);
});
test("shared performance codes give one queue slot and finish together", () => {
  const p = fixture();
  p.unit = "squad";
  const send = (op: string, name?: string) =>
    update([p], { op, id: p.id, name, code: "A" }, true, t);
  send("report", "one");
  send("report", "two");
  send("begin");
  assert.equal(queue(p).length, 1);
  send("start", "two");
  assert.throws(() => send("unreport", "two"));
  send("finish");
  assert.ok(p.entries.every((x) => x.done));
  send("close");
});
test("expiry survives refresh and advances without a manual finish", () => {
  const p = fixture();
  for (const [name, code] of [
    ["one", "A"],
    ["two", "B"],
  ])
    update([p], { id: p.id, op: "report", name, code }, false, t);
  update([p], { id: p.id, op: "begin" }, false, t);
  update([p], { id: p.id, op: "start", name: "one" }, false, t);
  const restored = JSON.parse(JSON.stringify(p));
  assert.equal(remaining(restored, t + 180000), 0);
  assert.equal(remaining(restored, t + 500000), 0);
  update([restored], { id: p.id, op: "start", name: "two" }, false, t + 500000);
  assert.equal(restored.entries[0].elapsed, 180000);
  assert.equal(restored.entries[0].done, t + 180000);
  assert.equal(remaining(restored, t + 500000), 180000);
  update([restored], { id: p.id, op: "close" }, false, t + 700000);
  assert.ok(restored.closed);
});
test("volunteers can adjust only timing fields, with bounds and closure checks", () => {
  const p = fixture("whole");
  const a = {
    op: "timing",
    id: p.id,
    start: t,
    end: t + 400000,
    minutes: 4,
    title: "changed",
    entries: [],
  };
  update([p], a, false, t);
  assert.equal(p.title, "whole");
  assert.equal(p.entries.length, 2);
  assert.equal(p.minutes, 4);
  assert.equal(p.end, a.end);
  assert.throws(() => update([p], { ...a, end: t - 1 }, false, t));
  assert.throws(() => update([p], { ...a, minutes: -1 }, false, t));
  update([p], { id: p.id, op: "begin" }, false, t);
  assert.equal(remaining(p, t + 300000), 0);
  assert.throws(
    () => update([p], { ...a, minutes: 5 }, false, t + 300000),
    /timing edits close/,
  );
  assert.equal(p.minutes, 4);
  update([p], { op: "extend", id: p.id, extra: 1 }, true, t + 300000);
  assert.equal(remaining(p, t + 300000), 60000);
  update([p], { id: p.id, op: "close" }, false, t + 360000);
  assert.throws(() => update([p], a, false, t + 360001));
});
test("admin reset clears reporting and performances for only the selected programme", () => {
  const p = fixture(),
    other = fixture("whole"),
    list = [p, other];
  const act = (op: string, name?: string, code?: string) =>
    update(list, { op, id: p.id, name, code }, false, t);
  const before = structuredClone(list);
  act("report", "one", "A");
  act("report", "two", "B");
  act("begin");
  act("skip", "one");
  act("start", "two");
  act("finish");
  act("start", "one");
  const reset = { op: "resetProgram", id: p.id };
  assert.throws(() => update(list, reset, false, t), /Admin/);
  assert.equal(p.current, "A");
  update(list, reset, true, t);
  assert.deepEqual(list, before);
  assert.deepEqual(queue(p), []);
  act("report", "two", "A");
  act("report", "one", "B");
  assert.deepEqual(
    queue(p).map((e) => e.code),
    ["A", "B"],
  );
  act("begin");
  act("start", "one");
  assert.equal(remaining(p, t), 180000);
  act("finish");
  act("start", "two");
  act("finish");
  act("close");
  update(list, reset, true, t);
  assert.deepEqual(list, before);
});
test("reset clears whole programme submissions and paused clock", () => {
  const p = fixture("whole");
  const act = (op: string) =>
    update([p], { op, id: p.id, name: "one", code: "A" }, true, t);
  const before = structuredClone(p);
  act("report");
  act("begin");
  act("submit");
  act("pause");
  act("resetProgram");
  assert.deepEqual(p, before);
});
