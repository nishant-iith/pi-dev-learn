import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile, rm, realpath } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import learning from "../src/extension.ts";
import { ENTRY, pending, replay } from "../src/core.ts";

// Small public-API adapter double. Real host coverage lives in scripts/host-smoke.ts.
async function host(t: { after: (fn: () => Promise<void>) => void }) {
  const root = await realpath(await mkdtemp(join(tmpdir(), "pi-learn-extension-")));
  t.after(() => rm(root, { force: true, recursive: true }));
  await writeFile(join(root, "cache.ts"), "export const cacheMiss = () => database.read();\n");
  const entries: any[] = [], tools = new Map<string, any>(), handlers = new Map<string, any[]>();
  const commands = new Map<string, any>(), messages: string[] = [];
  let active = ["read", "bash", "edit", "write"];
  let choice: string | undefined;
  let editor: string | undefined;
  let ui = true;
  let failSave = false;
  const ctx: any = {
    cwd: root, mode: "tui", get hasUI() { return ui; }, waitForIdle: async () => {},
    sessionManager: { getBranch: () => entries, getSessionFile: () => join(root, "session.jsonl") },
    ui: { notify: () => {}, setStatus: () => {}, select: async (_q: string, options: string[]) => choice === "first" ? options[0] : choice, editor: async () => editor },
  };
  const api: any = {
    on: (name: string, fn: any) => { handlers.set(name, [...(handlers.get(name) ?? []), fn]); },
    registerTool: (tool: any) => tools.set(tool.name, tool),
    registerCommand: (name: string, cmd: any) => commands.set(name, cmd),
    getActiveTools: () => [...active], setActiveTools: (names: string[]) => { active = names; },
    getAllTools: () => [...["read", "bash", "edit", "write", "new_tool"].map(name => ({ name, sourceInfo: { path: `builtin:${name}` } })), ...[...tools.keys()].map(name => ({ name, sourceInfo: { path: fileURLToPath(new URL("../src/extension.ts", import.meta.url)) } }))],
    appendEntry: (customType: string, data: unknown) => { if (failSave) throw new Error("disk full"); entries.push({ type: "custom", customType, data }); },
    sendUserMessage: (message: string) => messages.push(message), sendMessage: () => {},
  };
  learning(api as ExtensionAPI);
  async function emit(name: string, event: any = {}) { const out = []; for (const fn of handlers.get(name) ?? []) out.push(await fn(event, ctx)); return out; }
  async function cmd(text: string) { await commands.get("learn").handler(text, ctx); }
  async function call(name: string, args: unknown) { return tools.get(name).execute("call", args, undefined, undefined, ctx); }
  return { root, ctx, entries, messages, emit, cmd, call, state: () => replay(entries), active: () => active, setActive: (names: string[]) => { active = names; }, choice: (c?: string) => { choice = c; }, editor: (e?: string) => { editor = e; }, ui: (v: boolean) => { ui = v; }, failSave: (v: boolean) => { failSave = v; } };
}
const mcq = { kind: "mcq", prompt: "Cache miss behavior?", options: [{ id: "db", label: "Read database" }, { id: "fail", label: "Always fail" }], expected: "db", rubric: "Fallback is database", sourceIds: [] };

test("inactive extension leaves normal Pi tools and prompts unchanged", async t => {
  const h = await host(t); await h.emit("session_start");
  assert.deepEqual(h.active(), ["read", "bash", "edit", "write"]);
  assert.equal(h.messages.length, 0);
  assert.deepEqual(await h.emit("tool_call", { toolName: "bash" }), [undefined]);
});
test("native MCQ returns a genuine answer and one accepted record", async t => {
  const h = await host(t); await h.cmd("study Understand caching"); h.choice("first");
  const r = await h.call("learn_check", mcq);
  assert.match(r.content[0].text, /correct-choice/);
  assert.equal(h.state().attempts.length, 1);
  assert.equal(pending(h.state()), undefined);
  assert.equal(h.state().questions[0].expected, "db");
});
test("short answer remains ungraded until model feedback is saved", async t => {
  const h = await host(t); await h.cmd("concept Redis"); h.editor("A cache speeds up repeated reads.");
  const r = await h.call("learn_check", { ...mcq, kind: "short", options: [], expected: "Cached results avoid repeated backend work." });
  assert.equal(h.state().attempts[0].outcome, "ungraded");
  await h.call("learn_record", { action: "feedback", attemptId: r.details.attemptId, text: "Model judgment: basic purpose explained." });
  assert.match(h.state().feedback[r.details.attemptId], /Model judgment/);
});
test("cancelled and noninteractive checks stay pending, explicit answer resumes", async t => {
  const h = await host(t); await h.cmd("study Cache flow"); h.ui(false);
  const r = await h.call("learn_check", mcq);
  assert.equal(r.terminate, true); assert.equal(h.state().attempts.length, 0);
  const requests = h.messages.length;
  await h.cmd("answer db");
  assert.equal(h.state().attempts.length, 1);
  assert.equal(h.messages.length, requests, "Noninteractive commands must not launch abandoned inference");
});
test("explicit chat code answers preserve indentation and newlines", async t => {
  const h = await host(t); await h.cmd("study Cache flow"); h.ui(false);
  await h.call("learn_check", { ...mcq, kind: "short", options: [], expected: "A small function" });
  const code = "def cached():\n    return 'value'\n";
  await h.cmd("answer " + code);
  assert.equal(h.state().attempts[0].answer, code);
});
test("pending gate blocks new checks/records; arbitrary and nested tools denied", async t => {
  const h = await host(t); await h.cmd("study Cache flow"); h.ui(false); await h.call("learn_check", mcq);
  for (const toolName of ["bash", "edit", "write", "codemode", "evil", "learn_check", "learn_record"]) {
    const [decision] = await h.emit("tool_call", { toolName, parentToolCallId: "outer" });
    assert.equal(decision.block, true, toolName); assert.equal(decision.terminate, true);
  }
});
test("question identity retained after cancellation, hint use recorded", async t => {
  const h = await host(t); await h.cmd("study Cache flow");
  await h.call("learn_check", mcq);
  const id = pending(h.state())!.id;
  await h.cmd("hint"); await h.cmd("answer db");
  assert.equal(h.state().attempts[0].questionId, id);
  assert.equal(h.state().attempts[0].hints, 1);
});
test("source receipt and fresh-code checks refuse stale answers", async t => {
  const h = await host(t); await h.cmd("study Cache flow");
  const r = await h.call("learn_code", { action: "read", path: "cache.ts" });
  await h.call("learn_check", { ...mcq, sourceIds: [r.details.sourceId] });
  await writeFile(join(h.root, "cache.ts"), "changed");
  await h.cmd("answer db");
  assert.equal(h.state().attempts.length, 0);
  await h.cmd("skip"); assert.equal(h.state().attempts[0].outcome, "skipped");
});
test("off restores previous tools; branch navigation restores its own state", async t => {
  const h = await host(t); await h.cmd("study Cache flow");
  assert.deepEqual(h.active(), ["learn_code", "learn_check", "learn_record"]);
  const branch = [...h.entries];
  await h.cmd("off"); assert.ok(h.active().includes("bash"));
  h.entries.splice(0, h.entries.length, ...branch); await h.emit("session_tree");
  assert.equal(h.state().active, true); assert.ok(!h.active().includes("bash"));
  h.entries.splice(0); await h.emit("session_tree");
  assert.ok(h.active().includes("bash"));
});
test("off followed by restart restores a stale persisted study loadout", async t => {
  const h = await host(t); await h.cmd("study Cache flow"); await h.cmd("off");
  h.setActive(["learn_code", "learn_check", "learn_record"]);
  await h.emit("session_start");
  assert.equal(h.state().active, false);
  assert.ok(h.active().includes("bash") && h.active().includes("read"));
  assert.ok(!h.active().includes("learn_check"));
});
test("save failure prevents question UI/acceptance and leaves state unchanged", async t => {
  const h = await host(t); await h.cmd("study Cache flow"); h.failSave(true);
  await assert.rejects(() => h.call("learn_check", mcq), /disk full/);
  assert.equal(h.state().questions.length, 0);
});
test("last committed rubric is rehydrated for resumed/compacted feedback", async t => {
  const h = await host(t); await h.cmd("study Cache flow"); h.choice("first"); await h.call("learn_check", mcq);
  const event = { systemPromptOptions: { selectedTools: [], sections: {} as Record<string, string> } };
  await h.emit("before_agent_start", event);
  assert.match(event.systemPromptOptions.sections.pi_dev_learn, /Fallback is database/);
});
test("second question in one agent run is gated before execution", async t => {
  const h = await host(t); await h.cmd("study Cache flow");
  const e = { systemPromptOptions: { selectedTools: [], sections: {} } }; await h.emit("before_agent_start", e);
  assert.deepEqual(await h.emit("tool_call", { toolName: "learn_check" }), [undefined]);
  const [blocked] = await h.emit("tool_call", { toolName: "learn_check" });
  assert.equal(blocked.block, true);
});
test("corrupt learning records fail closed without being overwritten", async t => {
  const h = await host(t); h.entries.push({ type: "custom", customType: ENTRY, data: { version: 999 } });
  await h.emit("session_start");
  const [gate] = await h.emit("tool_call", { toolName: "bash" });
  assert.equal(gate.block, true); assert.equal(h.entries.length, 1);
});
