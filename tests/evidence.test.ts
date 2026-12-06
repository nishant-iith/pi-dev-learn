import { test } from "node:test";
import assert from "node:assert/strict";
import { apply, makeEvent, empty, answer, pending } from "../src/core.ts";
import type { Question } from "../src/core.ts";

test("committed options/key are detached from later author input mutation", () => {
  const initial = apply(empty(), makeEvent(empty(), { type: "start", goal: "Cache", root: "/fixture", previousTools: [] }));
  const q: Question = { id: "q", kind: "mcq", prompt: "Cache miss?", options: [{ id: "db", label: "Database" }, { id: "none", label: "Nothing" }], expected: "db", rubric: "Backing read", sourceIds: [] };
  const s = apply(initial, makeEvent(initial, { type: "question", question: q }));
  q.expected = "none"; q.options[0].label = "Changed after commitment";
  assert.equal(pending(s)!.expected, "db");
  assert.equal(pending(s)!.options[0].label, "Database");
});
test("hint evidence survives the accepted answer and cannot be forged downward", () => {
  let s = apply(empty(), makeEvent(empty(), { type: "start", goal: "Cache", root: "/fixture", previousTools: [] }));
  const q: Question = { id: "q", kind: "short", prompt: "Why cache?", options: [], expected: "Avoid backend work", rubric: "Link cache to backend work", sourceIds: [] };
  s = apply(s, makeEvent(s, { type: "question", question: q }));
  s = apply(s, makeEvent(s, { type: "hint", questionId: "q" }));
  assert.throws(() => apply(s, makeEvent(s, { type: "answer", attempt: answer(q, "Less backend work") })), /Invalid hint/);
  s = apply(s, makeEvent(s, { type: "answer", attempt: answer(q, "Less backend work", undefined, 1) }));
  assert.equal(s.attempts[0].hints, 1);
});
