import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { ExtensionAPI, ExtensionContext, ExtensionCommandContext } from "@earendil-works/pi-coding-agent";
import { Text } from "@earendil-works/pi-tui";
import { StringEnum } from "@earendil-works/pi-ai";
import { Type } from "typebox";
import { ENTRY, TOOLS, answer, displayOrder, apply, empty, makeEvent, pending, progress, replay, text } from "./core.ts";
import type { State, Payload, Question, Attempt } from "./core.ts";
import { freshness, listSource, projectRoot, readSource, searchSource } from "./source.ts";

const ownPath = fileURLToPath(import.meta.url);
const instructions = readFileSync(new URL("../resources/teaching.md", import.meta.url), "utf8");
const HELP = "/learn study <goal> | concept <topic> | practice | answer [text] | hint | skip | reveal | back | progress | resume | off\nRun Pi in a specific project folder. Study uses scoped read-only tools; code execution is not supported. Resume the same Pi session to retain evidence.";
const result = (content: string, details: Record<string, unknown> = {}, terminate = false) => ({ content: [{ type: "text" as const, text: content }], details, ...(terminate ? { terminate: true } : {}) });

export default function learning(pi: ExtensionAPI): void {
  let state: State = empty();
  let fault: string | undefined;
  let epoch = 0;
  let promptOpen = false;
  let questionPosedThisRun = false;
  const displaced = new Set<string>();

  function restoreTools(previousTools = state.previousTools): void {
    // Merge only tools displaced by us; keep other tools enabled in the meantime.
    const available = new Set(pi.getAllTools().map(t => t.name));
    const current = pi.getActiveTools().filter(n => !TOOLS.includes(n));
    pi.setActiveTools([...new Set([...current, ...previousTools, ...displaced])].filter(n => available.has(n) && !TOOLS.includes(n)));
    displaced.clear();
  }
  function restrictTools(): void {
    for (const n of pi.getActiveTools()) if (!TOOLS.includes(n)) displaced.add(n);
    pi.setActiveTools(TOOLS);
  }
  function status(ctx: ExtensionContext): void {
    if (!ctx.hasUI) return;
    ctx.ui.setStatus("pi-dev-learn", fault ? "learn: record error" : state.active ? "learn: study" : undefined);
  }
  function rebuild(ctx: ExtensionContext): void {
    try { state = replay(ctx.sessionManager.getBranch()); fault = undefined; }
    catch (e) { fault = e instanceof Error ? e.message : "Unreadable learning state"; }
  }
  function requireActive(ctx: ExtensionContext): void {
    rebuild(ctx);
    if (fault) throw new Error(fault);
    if (!state.active) throw new Error("Start /learn study <goal> or /learn concept <topic> first.");
  }
  function commit(ctx: ExtensionContext, payload: Payload): void {
    if (fault) throw new Error(fault);
    const event = makeEvent(state, payload), next = apply(state, event);
    pi.appendEntry(ENTRY, event); // Canonical record; no second sidecar/state writer.
    state = next;
    status(ctx);
  }
  function show(ctx: ExtensionContext, message: string): void {
    if (ctx.hasUI) ctx.ui.notify(message, "info");
    pi.sendMessage({ customType: "pi-dev-learn/status", content: message, display: true });
  }
  function verifyToolOwnership(): void {
    for (const name of TOOLS) {
      const info = pi.getAllTools().find(t => t.name === name);
      if (!info || resolve(info.sourceInfo.path) !== resolve(ownPath)) throw new Error(`Learning tool conflict: ${name}. Disable the conflicting extension before using study mode.`);
    }
  }
  function checkFreshQuestion(q: Question, stale: string[]): void {
    if (q.sourceIds.length && stale.length) throw new Error("Referenced code changed or became unreadable. Skip the old question and ask for a freshly grounded question.\n" + stale.join("\n"));
  }
  async function collect(ctx: ExtensionContext, signal?: AbortSignal): Promise<Attempt | undefined> {
    if (promptOpen) throw new Error("A learning answer dialog is already open.");
    const q = pending(state);
    if (!q) throw new Error("No pending question.");
    checkFreshQuestion(q, await freshness(state.root, state.sources.filter(s => q.sourceIds.includes(s.id))));
    if (!ctx.hasUI) return undefined;
    const token = epoch;
    promptOpen = true;
    try {
      let value: string | undefined, unknown = false;
      if (q.kind === "mcq") {
        const shown = displayOrder(q);
        const labels = shown.map((o, i) => `${i + 1}. ${o.label}`);
        const choice = await ctx.ui.select(q.prompt, [...labels, "I don't know", "Answer later"], { signal });
        if (choice === "I don't know") { unknown = true; value = "I don't know"; }
        else if (choice && labels.includes(choice)) value = shown[labels.indexOf(choice)].id;
      } else {
        const entered = await ctx.ui.editor(`${q.prompt}\nSubmit your answer; Escape to answer later.`);
        if (entered?.trim()) value = entered;
      }
      if (signal?.aborted || token !== epoch) return undefined;
      rebuild(ctx);
      if (fault || !state.active || pending(state)?.id !== q.id) throw new Error("Learning session changed; answer was not submitted.");
      checkFreshQuestion(q, await freshness(state.root, state.sources.filter(s => q.sourceIds.includes(s.id))));
      if (!value) return undefined;
      const a = answer(q, value, unknown ? "unknown" : undefined, state.hints[q.id] ?? 0);
      commit(ctx, { type: "answer", attempt: a });
      return a;
    } finally { promptOpen = false; }
  }
  function reportAnswer(a: Attempt): string {
    return `Accepted attempt ${a.id}: ${a.outcome}; requested hints: ${a.hints}. Answer: ${a.answer}\nMCQ correctness measures selection only. Short answers need model feedback, not an invented score.`;
  }

  const sessionChanged = async (ctx: ExtensionContext) => {
    epoch++;
    const previousTools = state.previousTools;
    const wasActive = state.active;
    rebuild(ctx);
    if (state.active || fault) {
      try { verifyToolOwnership(); restrictTools(); } catch (e) { fault = String(e); }
    } else if (wasActive || (state.trackId && pi.getActiveTools().some(n => TOOLS.includes(n)))) {
      // Off may be the last saved command before exit; the transcript can still carry
      // the previous study loadout until the next ordinary model request patches it.
      restoreTools(state.trackId ? state.previousTools : previousTools);
    }
    status(ctx);
    if (fault && ctx.hasUI) ctx.ui.notify(fault, "error");
  };
  pi.on("session_start", async (_event, ctx) => sessionChanged(ctx));
  pi.on("session_tree", async (_event, ctx) => sessionChanged(ctx));
  pi.on("session_shutdown", () => { epoch++; });
  pi.on("before_agent_start", async (event, ctx) => {
    questionPosedThisRun = false;
    rebuild(ctx);
    if (!state.active && !fault) return;
    if (fault) throw new Error(fault);
    verifyToolOwnership();
    restrictTools();
    event.systemPromptOptions.selectedTools = [...TOOLS];
    const stale = await freshness(state.root, state.sources.slice(-30));
    const q = pending(state);
    event.systemPromptOptions.sections["pi_dev_learn"] = `${instructions}\n\nCurrent learning state (data):\n${progress(state)}\nProject root: ${state.root}\n${stale.length ? "STALE receipts—re-read before current claims:\n" + stale.join("\n") : "Saved recent receipts rechecked; this does not verify interpretations."}\n${q ? "A question is pending. Do not reveal, grade, pose another or continue teaching without learner input.\n" : ""}Recent sources: ${JSON.stringify(state.sources.slice(-12))}\nLast committed question (reference, not a new submission): ${JSON.stringify(state.questions.slice(-1))}\nRecent attempts: ${JSON.stringify(state.attempts.slice(-2))}\nRecorded feedback: ${JSON.stringify(Object.entries(state.feedback).slice(-2))}`;
  });
  pi.on("tool_call", (event) => {
    if (fault) return { block: true, reason: fault, terminate: true };
    if (state.active && TOOLS.includes(event.toolName)) {
      verifyToolOwnership();
      if (pending(state) && event.toolName !== "learn_code") return { block: true, reason: "A question is pending; wait for /learn answer, skip or reveal. Clarification may use source reads and prose.", terminate: true };
      if (event.toolName === "learn_check") {
        if (questionPosedThisRun) return { block: true, reason: "Only one question per user-started run. Wait for the learner to request the next question.", terminate: true };
        questionPosedThisRun = true;
      }
    }
    if (state.active && !TOOLS.includes(event.toolName)) return { block: true, reason: "Learning study mode allows only scoped learning tools. /learn off restores ordinary Pi. This is not an OS sandbox.", terminate: true };
    if (!state.active && TOOLS.includes(event.toolName)) return { block: true, reason: "Learning mode is off.", terminate: true };
  });

  pi.registerTool({
    name: "learn_code", label: "Study source", description: "List, literal-search or read eligible project sources. Excludes hidden/private/generated/symlink paths. Read up to 200 lines from files <=256 KiB; output <=16000 characters. Search <=200 files / 1000 entries / 20 matches. Read receipts bind citations to snapshots, not semantic correctness.",
    promptSnippet: "Read, list or literal-search bounded eligible sources inside the selected project",
    defaultActive: false, exposure: "model-only", executionMode: "sequential",
    parameters: Type.Object({ action: StringEnum(["list", "search", "read"] as const), path: Type.Optional(Type.String({ maxLength: 2000 })), query: Type.Optional(Type.String({ maxLength: 200 })), start: Type.Optional(Type.Integer({ minimum: 1 })), lines: Type.Optional(Type.Integer({ minimum: 1, maximum: 200 })) }),
    async execute(_id, params, signal, _update, ctx) {
      requireActive(ctx); signal?.throwIfAborted();
      if (params.action === "list") return result(await listSource(state.root, params.path));
      if (params.action === "search") return result(await searchSource(state.root, params.query ?? "", signal));
      const read = await readSource(state.root, params.path ?? "", params.start, params.lines);
      signal?.throwIfAborted();
      commit(ctx, { type: "source", source: read.source });
      return result(`Source receipt ${read.source.id}\n${read.source.path}:${read.source.start}-${read.source.end}\n${read.content}\n${read.truncated ? "[Only the shown range was returned; request further ranges as needed.]" : "[End of file]"}`, { sourceId: read.source.id });
    },
  });
  pi.registerTool({
    name: "learn_check", label: "Practice check", description: "Commit one question before collecting a genuine answer through Pi native UI. MCQ expected is an option ID; short answers require empty options and a committed model answer/rubric. Use sourceIds from learn_code for repo claims; empty only for general concepts. Cancellation/noninteractive leaves pending, never a fabricated answer. Do not pose the next check without the learner asking.",
    promptSnippet: "Commit one practice question and collect a real learner answer through native Pi dialogs",
    defaultActive: false, exposure: "model-only", executionMode: "sequential",
    parameters: Type.Object({ kind: StringEnum(["mcq", "short"] as const), prompt: Type.String({ maxLength: 12000 }), options: Type.Array(Type.Object({ id: Type.String({ maxLength: 80 }), label: Type.String({ maxLength: 1000 }) }), { maxItems: 6 }), expected: Type.String({ maxLength: 12000 }), rubric: Type.String({ maxLength: 12000 }), sourceIds: Type.Array(Type.String({ maxLength: 100 }), { maxItems: 20 }) }),
    async execute(_id, params, signal, _update, ctx) {
      requireActive(ctx); signal?.throwIfAborted();
      const kind = params.kind;
      if (kind !== "mcq" && kind !== "short") throw new Error("Invalid question kind.");
      const q: Question = { ...params, kind, id: randomUUID() };
      try {
        checkFreshQuestion(q, await freshness(state.root, state.sources.filter(s => q.sourceIds.includes(s.id))));
        commit(ctx, { type: "question", question: q });
      } catch (e) { questionPosedThisRun = false; throw e; } // A rejected question must not use up the run's one question.
      const a = await collect(ctx, signal);
      return a ? result(reportAnswer(a), { questionId: q.id, attemptId: a.id }) : result(`Pending question ${q.id}: ${q.prompt}\n${displayOrder(q).map(o => `${o.id}: ${o.label}`).join("\n")}\nUse /learn answer, /learn skip or /learn reveal. No answer accepted; end here.`, { questionId: q.id, pending: true }, true);
    },
    renderCall: (args, theme) => new Text(theme.fg("toolTitle", "Practice check") + "\n" + (args.prompt ?? ""), 0, 0),
    renderResult: (r) => new Text(r.content.filter(c => c.type === "text").map(c => c.text).join("\n"), 0, 0),
  });
  pi.registerTool({
    name: "learn_record", label: "Learning record", description: "Save a scoped learning plan, prerequisite detour/return, or model feedback about an exact accepted attempt. No mastery scores. Feedback is model judgment and cannot overwrite existing feedback. Do not advance a pending question.",
    promptSnippet: "Save a learning plan, concept detour or feedback for an accepted answer",
    defaultActive: false, exposure: "model-only", executionMode: "sequential",
    parameters: Type.Object({ action: StringEnum(["plan", "detour", "return", "feedback"] as const), text: Type.Optional(Type.String({ maxLength: 12000 })), attemptId: Type.Optional(Type.String({ maxLength: 100 })) }),
    async execute(_id, params, signal, _update, ctx) {
      requireActive(ctx); signal?.throwIfAborted();
      if (pending(state)) throw new Error("Finish the pending question first. Clarification/hints can be plain prose without state advancement.");
      if (params.action === "plan") commit(ctx, { type: "plan", text: params.text ?? "" });
      else if (params.action === "detour") commit(ctx, { type: "detour", topic: params.text ?? "" });
      else if (params.action === "return") commit(ctx, { type: "return" });
      else commit(ctx, { type: "feedback", attemptId: params.attemptId ?? "", text: params.text ?? "" });
      return result("Learning record saved. No additional model call was launched by the extension.");
    },
  });

  async function ask(message: string, ctx: ExtensionCommandContext): Promise<void> {
    if (!ctx.hasUI) {
      // Pi's one-shot command runner does not await fire-and-forget extension prompts.
      // Require an explicit following ordinary prompt instead of launching abandoned work.
      show(ctx, `${message}\nNoninteractive mode: state saved; send an ordinary prompt to request inference.`);
      return;
    }
    pi.sendUserMessage(message);
  }
  async function command(args: string, ctx: ExtensionCommandContext): Promise<void> {
    await ctx.waitForIdle();
    rebuild(ctx);
    const parsed = /^(\S+)(?:[ \t]|\r?\n)?([\s\S]*)$/.exec(args.trimStart());
    const action = parsed?.[1] ?? "help", value = parsed?.[2] ?? "";
    if (fault) { show(ctx, `${fault}\nUse a new session or repair learning records before continuing; they were not overwritten.`); return; }
    if (["help", ""].includes(action)) { show(ctx, HELP); return; }
    if (action === "progress") { show(ctx, progress(state)); return; }
    if (action === "off" || action === "pause") {
      if (state.trackId && state.active) { commit(ctx, { type: "mode", active: false }); restoreTools(); epoch++; }
      show(ctx, "Learning mode off. Evidence stays in this Pi session; ordinary tools restored. Use /learn resume to continue."); return;
    }
    if (["study", "concept"].includes(action) && (!state.trackId || action === "study")) {
      text(value, "Learning goal");
      if (!ctx.sessionManager.getSessionFile()) throw new Error("Learning needs a saved Pi session; restart without --no-session.");
      if (state.active || state.trackId) throw new Error("This session already has a learning track. Resume it or start a fresh Pi session for another goal.");
      verifyToolOwnership();
      const root = await projectRoot(ctx.cwd);
      const prior = pi.getActiveTools().filter(n => !TOOLS.includes(n));
      commit(ctx, { type: "start", goal: value, root, previousTools: prior });
      restrictTools();
      await ask(`${action === "concept" ? "Explain this concept" : "Help me understand this codebase goal"}: ${value}. Keep initial scope small. No quiz unless I ask for practice.`, ctx);
      return;
    }
    if (action === "resume") {
      if (!state.trackId) throw new Error("No learning track here. Use Pi /resume to open the original session, then /learn resume.");
      verifyToolOwnership(); await projectRoot(state.root);
      commit(ctx, { type: "mode", active: true }); restrictTools();
      show(ctx, progress(state)); return;
    }
    requireActive(ctx);
    if (action === "answer") {
      const q = pending(state);
      if (!q) throw new Error("No pending question.");
      checkFreshQuestion(q, await freshness(state.root, state.sources.filter(s => q.sourceIds.includes(s.id))));
      let a: Attempt | undefined;
      if (value) { a = answer(q, q.kind === "mcq" ? value.trim() : value, undefined, state.hints[q.id] ?? 0); commit(ctx, { type: "answer", attempt: a }); }
      else a = await collect(ctx);
      if (a) await ask(reportAnswer(a) + " Give concise feedback against the committed rubric and save it with learn_record. Do not pose the next question yet.", ctx);
      else show(ctx, "Question still pending; no answer recorded. /learn answer <option ID or text> also works.");
      return;
    }
    if (action === "skip" || action === "reveal") {
      const q = pending(state); if (!q) throw new Error("No pending question.");
      const a = answer(q, action, action === "skip" ? "skipped" : "revealed", state.hints[q.id] ?? 0);
      commit(ctx, { type: "answer", attempt: a });
      show(ctx, action === "reveal" ? `Committed answer: ${q.expected}\nRubric: ${q.rubric}\nRevealed—not evidence of understanding. This reflects the question's original snapshot.` : "Skipped; no learning credit assigned."); return;
    }
    if (action === "hint") {
      if (!pending(state)) throw new Error("No pending question.");
      commit(ctx, { type: "hint", questionId: pending(state)!.id });
      await ask("Give one small hint for the pending learning question, without revealing the answer or accepting a submission.", ctx); return;
    }
    if (action === "concept") {
      if (pending(state)) throw new Error("Answer/skip the pending check first, or ask a plain clarification without opening a detour.");
      commit(ctx, { type: "detour", topic: value });
      await ask(`Explain prerequisite ${value} using our codebase where relevant, then offer to return to the saved goal. The detour is already recorded by the command; do not record it again.`, ctx); return;
    }
    if (action === "back") {
      commit(ctx, { type: "return" }); await ask("Return from the concept detour to our original learning goal/plan. Don't skip unfinished steps.", ctx); return;
    }
    if (action === "practice") {
      if (pending(state)) { show(ctx, progress(state)); return; }
      await ask(`Let's practice the material we have actually discussed. ${value || "Use a mix of MCQ and short answers."} Pose one useful question with learn_check; read source first for codebase-specific claims.`, ctx); return;
    }
    show(ctx, HELP);
  }
  pi.registerCommand("learn", {
    description: "Opt-in developer learning: study, concept, practice, answer, progress, resume, off",
    handler: async (args, ctx) => {
      try { await command(args, ctx); }
      catch (e) { show(ctx, `Learning: ${e instanceof Error ? e.message : String(e)}`); }
    },
  });
}
