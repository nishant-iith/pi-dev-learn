import { test } from "node:test";
import assert from "node:assert/strict";
import { ENTRY, answer, apply, empty, makeEvent, pending, replay } from "../src/core.ts";
import type { State, Question, Payload, Event } from "../src/core.ts";

function step(s: State, p: Payload) { return apply(s, makeEvent(s, p)); }
function start() { return step(empty(), { type: "start", goal: "Understand cache misses", root: "/fixture", previousTools: ["read", "bash"] }); }
const question = (): Question => ({ id: "q1", kind: "mcq", prompt: "What happens on a cache miss?", options: [{ id: "db", label: "Read the database" }, { id: "fail", label: "Always fail" }], expected: "db", rubric: "Identify database fallback.", sourceIds: [] });

test("MCQ grading is deterministic and committed", () => {
  let s = step(start(), { type: "question", question: question() });
  const a = answer(pending(s)!, "db");
  assert.equal(a.outcome, "correct-choice");
  s = step(s, { type: "answer", attempt: a });
  assert.equal(pending(s), undefined);
  assert.equal(s.attempts.length, 1);
  assert.throws(() => step(s, { type: "answer", attempt: a }), /Stale or duplicate/);
});
test("wrong options and incorrect claims cannot get deterministic credit", () => {
  const s = step(start(), { type: "question", question: question() });
  assert.throws(() => answer(pending(s)!, "not-an-option"), /valid option/);
  const a = answer(pending(s)!, "fail");
  assert.equal(a.outcome, "incorrect-choice");
  assert.throws(() => step(s, { type: "answer", attempt: { ...a, outcome: "correct-choice" } }), /Invalid deterministic/);
});
test("only one pending question; duplicate IDs rejected", () => {
  let s = step(start(), { type: "question", question: question() });
  assert.throws(() => step(s, { type: "question", question: { ...question(), id: "q2" } }), /already pending/);
  s = step(s, { type: "answer", attempt: answer(question(), "skip", "skipped") });
  assert.throws(() => step(s, { type: "question", question: question() }), /Duplicate question/);
});
test("short answer acceptance and model feedback are separate", () => {
  const q: Question = { ...question(), kind: "short", options: [], expected: "Read DB then refill cache" };
  let s = step(start(), { type: "question", question: q });
  const a = answer(q, "Fall back to the database");
  s = step(s, { type: "answer", attempt: a });
  assert.equal(s.attempts[0].outcome, "ungraded");
  assert.deepEqual(s.feedback, {});
  s = step(s, { type: "feedback", attemptId: a.id, text: "Model judgment: fallback identified; cache refill not explained." });
  assert.throws(() => step(s, { type: "feedback", attemptId: a.id, text: "Rewrite" }), /already recorded/);
});
test("invalid question keys, duplicate labels and unknown citations fail", () => {
  const s = start();
  assert.throws(() => step(s, { type: "question", question: { ...question(), expected: "missing" } }), /option ID/);
  assert.throws(() => step(s, { type: "question", question: { ...question(), options: [{ id: "db", label: "same" }, { id: "other", label: "same" }] } }), /unique/);
  assert.throws(() => step(s, { type: "question", question: { ...question(), sourceIds: ["invented"] } }), /unknown source/);
});
test("skip, unknown and reveal are evidence, never correct answers", () => {
  for (const outcome of ["skipped", "unknown", "revealed"] as const) {
    const s = step(step(start(), { type: "question", question: question() }), { type: "answer", attempt: answer(question(), "action", outcome) });
    assert.equal(s.attempts[0].outcome, outcome);
  }
});
test("branch replay uses only provided ancestry, deduplicates events", () => {
  const e1 = makeEvent(empty(), { type: "start", goal: "Cache", root: "/fixture", previousTools: [] });
  const s1 = apply(empty(), e1);
  const e2 = makeEvent(s1, { type: "question", question: question() });
  const s2 = apply(s1, e2);
  const e3 = makeEvent(s2, { type: "answer", attempt: answer(question(), "db") });
  const entry = (e: Event) => ({ type: "custom", customType: ENTRY, data: e });
  assert.equal(replay([entry(e1), entry(e2), entry(e3)]).attempts.length, 1);
  assert.equal(replay([entry(e1), entry(e2)]).attempts.length, 0);
  assert.equal(replay([entry(e1), entry(e2), entry(e2)]).questions.length, 1);
});
test("unsupported/corrupt records fail rather than resetting progress", () => {
  assert.throws(() => replay([{ type: "custom", customType: ENTRY, data: { version: 2 } }]), /Unsupported/);
  assert.throws(() => apply(start(), { version: 1, id: "x", trackId: "another", payload: { type: "mode", active: true } }), /different track/);
});
test("detour stack preserves goal and returns without losing progress", () => {
  let s = start();
  s = step(s, { type: "detour", topic: "Redis" });
  s = step(s, { type: "detour", topic: "TTL" });
  s = step(s, { type: "return" });
  assert.deepEqual(s.detours, ["Redis"]);
  assert.equal(s.goal, "Understand cache misses");
});

test("displayOrder is a stable permutation that does not mutate the question", async () => {
  const { displayOrder } = await import("../src/core.ts");
  const q = { id: "q-1", kind: "mcq" as const, prompt: "p", options: ["a", "b", "c", "d"].map(id => ({ id, label: id.toUpperCase() })), expected: "a", rubric: "r", sourceIds: [] };
  const first = displayOrder(q), again = displayOrder(q);
  assert.deepEqual(first, again);
  assert.deepEqual(first.map(o => o.id).sort(), ["a", "b", "c", "d"]);
  assert.deepEqual(q.options.map(o => o.id), ["a", "b", "c", "d"]);
  const firstPositions = new Set(Array.from({ length: 40 }, (_, i) => displayOrder({ ...q, id: `q-${i}` })[0].id));
  assert.ok(firstPositions.size >= 3, "shuffle should spread the first option");
});

test("MCQ validation rejects a correct option that is far longer than every distractor", async () => {
  const { validateQuestion } = await import("../src/core.ts");
  const base = { id: "q2", kind: "mcq" as const, prompt: "p", expected: "a", rubric: "r", sourceIds: [] };
  const long = "It matches the URL rule and returns the value of the view function with arguments";
  assert.throws(() => validateQuestion({ ...base, options: [{ id: "a", label: long }, { id: "b", label: "It builds a rule" }, { id: "c", label: "It adds OPTIONS" }] }), /much longer/);
  assert.doesNotThrow(() => validateQuestion({ ...base, options: [{ id: "a", label: long }, { id: "b", label: long.replace("matches", "creates") }, { id: "c", label: "Short" + long.slice(5, 60) }] }));
});
