import { createHash, randomUUID } from "node:crypto";

export const ENTRY = "pi-dev-learn/v1";
export const TOOLS = ["learn_code", "learn_check", "learn_record"];
export const MAX_TEXT = 12_000;
export type Option = { id: string; label: string };
export type Question = {
  id: string;
  kind: "mcq" | "short";
  prompt: string;
  options: Option[];
  expected: string;
  rubric: string;
  sourceIds: string[];
};
export type Attempt = {
  id: string;
  questionId: string;
  answer: string;
  hints: number;
  outcome: "correct-choice" | "incorrect-choice" | "ungraded" | "unknown" | "skipped" | "revealed";
};
export type Source = { id: string; path: string; hash: string; start: number; end: number };
export type Payload =
  | { type: "start"; goal: string; root: string; previousTools: string[] }
  | { type: "mode"; active: boolean }
  | { type: "plan"; text: string }
  | { type: "source"; source: Source }
  | { type: "question"; question: Question }
  | { type: "answer"; attempt: Attempt }
  | { type: "hint"; questionId: string }
  | { type: "feedback"; attemptId: string; text: string }
  | { type: "detour"; topic: string }
  | { type: "return" };
export type Event = { version: 1; id: string; trackId: string; payload: Payload };
export type State = {
  trackId?: string;
  active: boolean;
  root: string;
  goal: string;
  previousTools: string[];
  plan: string;
  sources: Source[];
  questions: Question[];
  attempts: Attempt[];
  feedback: Record<string, string>;
  hints: Record<string, number>;
  detours: string[];
};
export const empty = (): State => ({ active: false, root: "", goal: "", previousTools: [], plan: "", sources: [], questions: [], attempts: [], feedback: {}, hints: {}, detours: [] });
export function text(value: unknown, name: string, max = MAX_TEXT): asserts value is string {
  if (typeof value !== "string" || !value.trim() || value.length > max) throw new Error(`${name}: expected nonblank text (maximum ${max} characters).`);
}
function strings(value: unknown): value is string[] {
  return Array.isArray(value) && value.length <= 100 && value.every(v => typeof v === "string" && v.length <= 500);
}
export function validateQuestion(q: Question): void {
  text(q.id, "Question ID", 100);
  text(q.prompt, "Question");
  text(q.expected, "Committed answer");
  text(q.rubric, "Rubric");
  if (!strings(q.sourceIds)) throw new Error("Invalid question source IDs.");
  if (!Array.isArray(q.options)) throw new Error("Invalid options.");
  if (q.kind === "mcq") {
    if (q.options.length < 2 || q.options.length > 6) throw new Error("MCQs need 2–6 options.");
    for (const o of q.options) { text(o.id, "Option ID", 80); text(o.label, "Option label", 1000); }
    if (new Set(q.options.map(o => o.id)).size !== q.options.length || new Set(q.options.map(o => o.label)).size !== q.options.length) throw new Error("Options must have unique IDs and labels.");
    if (!q.options.some(o => o.id === q.expected)) throw new Error("Committed answer must be an option ID.");
    const right = q.options.find(o => o.id === q.expected)!.label.length, wrong = Math.max(...q.options.filter(o => o.id !== q.expected).map(o => o.label.length));
    if (right > 40 && right > wrong * 1.5) throw new Error("The correct option is much longer than every distractor, which gives it away. Rewrite the options with similar length and detail, then pose the question again.");
  } else if (q.kind !== "short" || q.options.length) throw new Error("Short answers must have no options.");
}
export function pending(state: State): Question | undefined {
  return state.questions.find(q => !state.attempts.some(a => a.questionId === q.id));
}
export function apply(state: State, event: Event): State {
  if (!event || event.version !== 1) throw new Error("Unsupported learning record version; progress was not reset.");
  text(event.id, "Event ID", 100);
  text(event.trackId, "Track ID", 100);
  const p = event.payload;
  if (!p || typeof p !== "object") throw new Error("Invalid learning record.");
  if (p.type === "start") {
    text(p.goal, "Goal"); text(p.root, "Root");
    if (!strings(p.previousTools)) throw new Error("Invalid previous tools.");
    return { ...empty(), trackId: event.trackId, active: true, goal: p.goal, root: p.root, previousTools: [...p.previousTools] };
  }
  if (!state.trackId || state.trackId !== event.trackId) throw new Error("Learning record belongs to a different track.");
  switch (p.type) {
    case "mode":
      if (typeof p.active !== "boolean") throw new Error("Invalid learning mode.");
      return { ...state, active: p.active };
    case "plan": text(p.text, "Plan"); return { ...state, plan: p.text };
    case "source": {
      const s = p.source;
      text(s.id, "Source ID", 100); text(s.path, "Source path");
      if (!/^[a-f0-9]{64}$/.test(s.hash) || !Number.isSafeInteger(s.start) || !Number.isSafeInteger(s.end) || s.start < 1 || s.end < s.start) throw new Error("Invalid source receipt.");
      if (state.sources.some(x => x.id === s.id)) throw new Error("Duplicate source ID.");
      return { ...state, sources: [...state.sources, structuredClone(s)] };
    }
    case "question":
      validateQuestion(p.question);
      if (pending(state)) throw new Error("A question is already pending. Answer, skip or reveal it first.");
      if (state.questions.some(q => q.id === p.question.id)) throw new Error("Duplicate question ID.");
      if (p.question.sourceIds.some(id => !state.sources.some(s => s.id === id))) throw new Error("Question references unknown source receipts.");
      return { ...state, questions: [...state.questions, structuredClone(p.question)] };
    case "answer": {
      const q = pending(state), a = p.attempt;
      if (!q || q.id !== a.questionId || state.attempts.some(x => x.id === a.id)) throw new Error("Stale or duplicate answer.");
      text(a.id, "Attempt ID", 100); text(a.answer, "Answer");
      if (a.hints !== (state.hints[q.id] ?? 0)) throw new Error("Invalid hint evidence.");
      if (!["correct-choice", "incorrect-choice", "ungraded", "unknown", "skipped", "revealed"].includes(a.outcome)) throw new Error("Invalid answer outcome.");
      if (["correct-choice", "incorrect-choice"].includes(a.outcome)) {
        if (q.kind !== "mcq" || !q.options.some(o => o.id === a.answer) || a.outcome !== (a.answer === q.expected ? "correct-choice" : "incorrect-choice")) throw new Error("Invalid deterministic grade.");
      } else if (a.outcome === "ungraded" && q.kind !== "short") throw new Error("MCQ submissions must be graded deterministically.");
      return { ...state, attempts: [...state.attempts, structuredClone(a)] };
    }
    case "hint": {
      if (pending(state)?.id !== p.questionId) throw new Error("Hint belongs to a stale question.");
      return { ...state, hints: { ...state.hints, [p.questionId]: (state.hints[p.questionId] ?? 0) + 1 } };
    }
    case "feedback":
      text(p.text, "Feedback");
      if (!state.attempts.some(a => a.id === p.attemptId)) throw new Error("Unknown attempt.");
      if (Object.hasOwn(state.feedback, p.attemptId)) throw new Error("Feedback already recorded; original evidence remains unchanged.");
      return { ...state, feedback: { ...state.feedback, [p.attemptId]: p.text } };
    case "detour":
      text(p.topic, "Detour", 500);
      if (state.detours.length >= 5) throw new Error("Finish a concept detour before opening another.");
      return { ...state, detours: [...state.detours, p.topic] };
    case "return":
      if (!state.detours.length) throw new Error("No active concept detour.");
      return { ...state, detours: state.detours.slice(0, -1) };
    default: throw new Error("Unknown learning record type; progress was not reset.");
  }
}
export function replay(entries: readonly { type: string; customType?: string; data?: unknown }[]): State {
  let state = empty();
  const seen = new Set<string>();
  for (const entry of entries) {
    if (entry.type !== "custom" || entry.customType !== ENTRY) continue;
    const e = entry.data as Event;
    if (!e || e.version !== 1) throw new Error("Unsupported or corrupt learning record.");
    if (seen.has(e.id)) continue;
    state = apply(state, e); seen.add(e.id);
  }
  return state;
}
export function makeEvent(state: State, payload: Payload): Event {
  return { version: 1, id: randomUUID(), trackId: payload.type === "start" ? randomUUID() : state.trackId ?? "", payload };
}
export function answer(q: Question, value: string, outcome?: "unknown" | "skipped" | "revealed", hints = 0): Attempt {
  text(value, "Answer");
  if (!outcome && q.kind === "mcq" && !q.options.some(o => o.id === value)) throw new Error("Choose a valid option ID.");
  return { id: randomUUID(), questionId: q.id, answer: value, hints, outcome: outcome ?? (q.kind === "short" ? "ungraded" : value === q.expected ? "correct-choice" : "incorrect-choice") };
}
export function progress(s: State): string {
  const q = pending(s);
  return [
    `Goal: ${s.goal || "No learning track"}`,
    `Mode: ${s.active ? "study (no code execution)" : "off"}`,
    s.plan ? `Plan: ${s.plan}` : "Plan: not recorded",
    `Evidence: ${s.attempts.filter(a => a.outcome === "correct-choice").length} correct choices; ${s.attempts.filter(a => a.outcome === "ungraded").length} short answers (model feedback separate). Not a mastery score.`,
    s.detours.length ? `Concept detours: ${s.detours.join(" → ")}` : "",
    q ? `Pending: ${q.prompt}\nUse /learn answer, /learn hint, /learn skip or /learn reveal.` : "No pending question.",
  ].filter(Boolean).join("\n");
}

/**
 * Display order for MCQ options. Models tend to put the correct option first and make it the
 * longest, so the learner would pass by position. The order is a deterministic shuffle seeded
 * by the question ID: stable across redraws, resume and replay, and no stored state is added.
 * Option IDs are unchanged; grading and /learn answer still use IDs.
 */
export function displayOrder(q: Question): Option[] {
  const out = [...q.options];
  const seed = createHash("sha256").update(q.id).digest();
  for (let i = out.length - 1; i > 0; i--) {
    const j = seed[i % seed.length] % (i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}
