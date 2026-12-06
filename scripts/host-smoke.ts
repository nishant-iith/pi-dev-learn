import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtemp, mkdir, writeFile, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { replay, pending } from "../src/core.ts";

// Real Pi CLI + local scripted OpenAI-compatible SSE. No remote inference or real keys.
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const scratch = await mkdtemp(join(tmpdir(), "pi-learn-host-"));
const profile = join(scratch, "profile"), project = join(scratch, "project"), session = join(scratch, "session.jsonl");
await mkdir(profile); await mkdir(project);
await writeFile(join(project, "service.ts"), "export function cacheMiss() { return database.read(); }\n");
let steps: ((body: any) => any[])[] = [];
const requests: any[] = [];
const serverFailures: string[] = [];
const server = createServer(async (req, res) => {
  try {
    let raw = ""; for await (const chunk of req) raw += chunk;
    const body = JSON.parse(raw); requests.push(body);
    const fn = steps.shift();
    if (!fn) throw new Error("Unexpected extra model request");
    const calls = fn(body);
    res.writeHead(200, { "Content-Type": "text/event-stream" });
    const emit = (delta: unknown, finish_reason: string | null = null) => res.write(`data: ${JSON.stringify({ id: "fixture", object: "chat.completion.chunk", created: 1, model: "fixture", choices: [{ index: 0, delta, finish_reason }] })}\n\n`);
    emit({ role: "assistant" });
    if (calls.length) emit({ tool_calls: calls.map((c, index) => ({ index, id: `call_${requests.length}_${index}`, type: "function", function: { name: c.name, arguments: JSON.stringify(c.args) } })) });
    else emit({ content: "Fixture response. Waiting for the learner." });
    emit({}, calls.length ? "tool_calls" : "stop"); res.end("data: [DONE]\n\n");
  } catch (e) { serverFailures.push(String(e)); res.writeHead(500); res.end(String(e)); }
});
await new Promise<void>(r => server.listen(0, "127.0.0.1", r));
const port = (server.address() as { port: number }).port;
await writeFile(join(profile, "models.json"), JSON.stringify({ providers: { fixture: { baseUrl: `http://127.0.0.1:${port}/v1`, api: "openai-completions", apiKey: "local-test-not-a-secret", models: [{ id: "fixture", contextWindow: 32768, maxTokens: 2048 }] } } }));
await writeFile(join(profile, "settings.json"), JSON.stringify({ defaultProvider: "fixture", defaultModel: "fixture", compaction: { enabled: false }, retry: { enabled: false } }));
const cli = join(root, "node_modules/@earendil-works/pi-coding-agent/dist/bundle/cli.js");
const base = [cli, "--offline", "--agent-dir", profile, "--no-extensions", "--no-skills", "--no-prompt-templates", "--no-context-files", "--no-mcp", "--no-approve", "-e", root, "--provider", "fixture", "--model", "fixture"];
const mcq = { kind: "mcq", prompt: "General caching concept: what can a cache miss require?", options: [{ id: "db", label: "Reading the backing database" }, { id: "never", label: "Never reading the database" }], expected: "db", rubric: "A miss may fall back to backing storage.", sourceIds: [] };
async function run(prompt: string, file = session, followUp?: string): Promise<any[]> {
  const child = spawn(process.execPath, [...base, "--session", file, "--mode", "json", prompt, ...(followUp ? [followUp] : [])], { cwd: project, env: { ...process.env, PI_OFFLINE: "1" }, stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "", stderr = "";
  child.stdout.on("data", d => { stdout += d; }); child.stderr.on("data", d => { stderr += d; });
  const timer = setTimeout(() => child.kill(), 25000);
  const code = await new Promise<number | null>((resolve, reject) => { child.on("error", reject); child.on("close", resolve); }).finally(() => clearTimeout(timer));
  assert.equal(code, 0, stderr + "\n" + stdout.slice(-5000));
  assert.doesNotMatch(stderr, /Error loading extension|Failed to load/);
  const events = stdout.split("\n").filter(l => l.trim().startsWith("{")).map(l => JSON.parse(l));
  const errors = events.filter(e => e.type === "tool_execution_end" && e.isError);
  assert.deepEqual(errors, [], "Tool errors: " + JSON.stringify(errors));
  assert.ok(!events.some(e => e.type === "message_end" && ["error", "aborted"].includes(e.message?.stopReason)), "Provider run failed or was aborted: " + serverFailures.join("; "));
  return events;
}
async function rpcQuestion(kind: "mcq" | "short" | "baseline"): Promise<void> {
  const file = join(scratch, `rpc-${kind}.jsonl`);
  let dialogSeen = false;
  let newSessionRequested = false;
  steps = kind === "baseline" ? [() => []] : [() => [{ name: "learn_check", args: kind === "mcq" ? mcq : { ...mcq, kind: "short", options: [], expected: "A cache miss can require a database read." } }], () => []];
  if (kind === "mcq") steps.push(body => {
    const names = body.tools.map((t: any) => t.function.name);
    assert.ok(names.includes("bash") && !names.includes("learn_check"), "A fresh Pi session must not inherit restricted learning tools");
    return [];
  });
  const launch = kind === "baseline" ? base.filter((v, i, all) => v !== "-e" && all[i - 1] !== "-e") : base;
  const child = spawn(process.execPath, [...launch, "--session", file, "--mode", "rpc"], { cwd: project, env: { ...process.env, PI_OFFLINE: "1" }, stdio: ["pipe", "pipe", "pipe"] });
  let stderr = ""; const events: any[] = [];
  child.stderr.on("data", d => { stderr += d; });
  const input = createInterface({ input: child.stdout });
  input.on("line", line => {
    try {
      const event = JSON.parse(line); events.push(event);
      if (event.type === "extension_ui_request" && ["select", "editor"].includes(event.method)) {
        dialogSeen = true;
        child.stdin.write(JSON.stringify({ type: "extension_ui_response", id: event.id, value: event.method === "select" ? event.options.find((o: string) => o.includes("Reading the backing database")) : "Read backing storage after a cache miss." }) + "\n");
      }
      if (event.type === "response" && event.id === "new-session" && event.success) child.stdin.write(JSON.stringify({ id: "ordinary", type: "prompt", message: "Ordinary Pi mode; no learning." }) + "\n");
      if (event.type === "agent_settled") {
        if (kind === "mcq" && !newSessionRequested) {
          newSessionRequested = true;
          child.stdin.write(JSON.stringify({ id: "new-session", type: "new_session" }) + "\n");
        } else {
          // Allow native dialog lifecycle/stream callbacks to drain before RPC EOF on Windows.
          setTimeout(() => child.stdin.end(), 150);
        }
      }
    } catch { /* Non-protocol diagnostics are handled by exit/assertions. */ }
  });
  child.stdin.write(JSON.stringify({ id: "start", type: "prompt", message: kind === "baseline" ? "Hello fixture" : "/learn study caching" }) + "\n");
  const timer = setTimeout(() => child.kill(), 25000);
  const code = await new Promise<number | null>((r, reject) => { child.on("error", reject); child.on("close", r); }).finally(() => { clearTimeout(timer); input.close(); });
  assert.equal(code, 0, `RPC ${kind}: ${stderr.slice(-500)}`);
  if (kind === "baseline") { assert.ok(events.some(e => e.type === "agent_settled")); return; }
  assert.ok(!events.some(e => e.type === "message_end" && ["error", "aborted"].includes(e.message?.stopReason)), "RPC provider run failed or was aborted: " + serverFailures.join("; "));
  assert.ok(dialogSeen, "Native RPC question dialog was not shown");
  const state = replay(await saved(file));
  assert.equal(state.attempts.length, 1);
  assert.equal(state.attempts[0].outcome, kind === "mcq" ? "correct-choice" : "ungraded");
  assert.equal(steps.length, 0);
}
async function saved(file = session) { return (await readFile(file, "utf8")).trim().split("\n").map(l => JSON.parse(l)); }
async function packageCommand(action: "install" | "remove"): Promise<void> {
  const child = spawn(process.execPath, [cli, action, root, "--agent-dir", profile], { cwd: project, env: { ...process.env, PI_OFFLINE: "1" }, stdio: ["ignore", "pipe", "pipe"] });
  let output = "";
  child.stdout.on("data", d => { output += d; }); child.stderr.on("data", d => { output += d; });
  const timer = setTimeout(() => child.kill(), 20000);
  const code = await new Promise<number | null>((r, reject) => { child.on("error", reject); child.on("close", r); }).finally(() => clearTimeout(timer));
  assert.equal(code, 0, output);
  const settings = JSON.parse(await readFile(join(profile, "settings.json"), "utf8"));
  assert.equal((settings.packages ?? []).length, action === "install" ? 1 : 0);
}
try {
  await packageCommand("install");
  await packageCommand("remove");
  steps = [
    body => {
      assert.deepEqual(body.tools.map((t: any) => t.function.name).sort(), ["learn_check", "learn_code", "learn_record"]);
      return [{ name: "learn_code", args: { action: "read", path: "service.ts" } }];
    },
    () => [{ name: "learn_check", args: mcq }],
  ];
  await run("/learn study cache flow", session, "Read the fixture and pose one practice question.");
  assert.equal(steps.length, 0, JSON.stringify(await saved()));
  const first = replay(await saved());
  assert.ok(pending(first)); assert.equal(first.sources.length, 1); assert.equal(first.attempts.length, 0);
  const callsBefore = requests.length;
  steps = [body => {
    const serialized = JSON.stringify(body.messages);
    const id = serialized.match(/Accepted attempt ([a-f0-9-]+):/)?.[1];
    assert.ok(id, "Actual answer must reach the host model context");
    return [{ name: "learn_record", args: { action: "feedback", attemptId: id, text: "Model judgment fixture: selected fallback correctly; reasoning untested." } }];
  }, () => []];
  await run("/learn answer db", session, "Give feedback on the accepted attempt and save it; do not pose another question.");
  const second = replay(await saved());
  assert.equal(second.attempts.length, 1); assert.equal(second.attempts[0].outcome, "correct-choice");
  assert.equal(Object.keys(second.feedback).length, 1); assert.equal(steps.length, 0);
  assert.equal(requests.length - callsBefore, 2);
  steps = []; await run("/learn off");
  assert.equal(replay(await saved()).active, false);
  steps = [body => {
    const names = body.tools.map((t: any) => t.function.name);
    assert.ok(names.includes("bash") && names.includes("read"));
    assert.ok(!names.includes("learn_check"));
    assert.ok(!JSON.stringify(body.messages[0]).includes("# Developer learning mode"), "Learning instructions must be removed when off");
    return [];
  }];
  await run("Ordinary Pi mode check; do not execute tools.");
  assert.equal(steps.length, 0);

  // Mixed-batch feasibility: a previous nonterminating read allows one follow-up.
  const mixed = join(scratch, "mixed.jsonl");
  const beforeMixed = requests.length;
  steps = [() => [{ name: "learn_code", args: { action: "read", path: "service.ts" } }, { name: "learn_check", args: mcq }], () => []];
  await run("/learn study mixed batch", mixed, "Read the fixture and pose a single question in this scripted fixture.");
  assert.equal(requests.length - beforeMixed, 2);
  assert.ok(pending(replay(await saved(mixed))));
  await rpcQuestion("baseline");
  await rpcQuestion("mcq");
  await rpcQuestion("short");
  assert.deepEqual(serverFailures, [], "Scripted provider assertions failed");
  console.log("PASS real Pi 1.8.0 host: isolated install/remove, package loading, scoped tools, source receipts, pending checks/resume, answer/feedback, off, mixed-batch behavior, native RPC MCQ and multiline answer dialogs. No remote model calls.");
} finally {
  await new Promise<void>(r => server.close(() => r()));
  await rm(scratch, { recursive: true, force: true });
}
