import { test } from "node:test";
import assert from "node:assert/strict";
import { Program, letters, update, open, elapsed, queue } from "./model.ts";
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
