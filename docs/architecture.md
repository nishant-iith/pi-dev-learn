# Architecture

## Scope

A narrow Pi package, not a second harness. Public baseline: Pi 1.8.0.
One opt-in learning track per saved session. No background worker, provider, API client,
knowledge graph or additional mutable database.

## Components

- `src/core.ts`: versioned events, reducer, branch replay, committed questions,
  deterministic MCQ grading, evidence summaries and concept-detour stack.
- `src/source.ts`: bounded scoped reads/list/search, private/generated-path exclusions,
  content fingerprints and freshness checks. No execution or network access.
- `src/extension.ts`: Pi commands/events/native dialogs; canonical event appends;
  scoped tools, model-call instruction section and active-tool policy.
- `resources/teaching.md`: independently authored, user-editable instructional policy.

The core has no Pi dependency. Source access depends on Node built-ins. The adapter
imports only documented Pi APIs, TypeBox and Pi's normal Text renderer.

## Decisions made after the initial research

1. Use a blocking native UI question tool in TUI/RPC. It returns an actual collected
   answer. Do not reproduce LearnHarness's synthetic answer-result replacement.
2. Save a committed pending question before opening UI. Cancellation/restart leaves it
   answerable through `/learn answer`; no fabricated learner input or automatic grading.
3. Make custom session entries the sole canonical writer. Tool result details carry IDs,
   not a second authoritative state snapshot. Build the next state before append; only
   update memory after append succeeds. This relies on Pi persistence, not a new fsync
   or cross-process transaction guarantee.
4. Use a bounded scoped reader rather than expose generic shell/search tools to the
   learning workflow. The reader does not index code or infer symbol relationships.
5. Initial alpha excludes checkpoint transfer/global learner profiles and automatic
   implementation execution. Native saved-session resume provides persistence first.
6. Print/JSON commands do not start asynchronous extension inference that Pi's one-shot
   runner may abort on command return. The caller supplies a subsequent ordinary prompt.
7. Native `terminate` cannot halt all mixed batches. Keep authentic final acknowledgments,
   enforce single-question/pending-state invariants and document possible follow-up calls.
   Do not patch the host or invent a second loop to hide this behavior.

## State and evidence

Each event carries schema version, event ID, track ID and a typed payload. Pi's entry
ancestry determines which events belong to the current branch. Replay uses `getBranch`,
not `getEntries` or compaction-summary prose. Restore on startup/reload/tree navigation.
Fork/resume runtime replacement constructs a new extension instance through Pi.

State includes goal/root, plan, source receipts, questions, attempts, feedback and detours.
Question options, expected answer and rubric are committed before submission. IDs come
from the host extension, not the model. The model may reference only existing receipt
and attempt IDs. Question source receipt references are structurally validated.

Choice correctness is deterministic. Short answers stay `ungraded`; model feedback is
stored separately and labeled accordingly. Skip/reveal/unknown do not count as correct.
The hint count measures explicit `/learn hint` requests, not all possible conversational
help. There is no confidence-derived skill rating or mastery percentage.

Unsupported/malformed records fail closed instead of silently resetting history. A new
session remains available for recovery. This is not a malicious-local-file security boundary.

## Policies versus enforced behavior

Enforced: source bounds/path checks, active tool gate, question/attempt identity,
deterministic option grading, one active question, append-only feedback, stale-question
submission refusal and one question admission per user-started run.

Instructional policy: explaining accurately, asking only when useful, understanding
alternate valid answers, not leaking a solution in authored prose and waiting for the
learner before moving on. These depend on the model and need live evaluation. Do not
present them as protocol-level guarantees.

Tool policy blocks unknown/deferred/nested tools during active study. Own tool provenance
is checked to detect name collisions. Tool annotations alone are not trusted. Normal
Pi tool names/implementations are not overridden. `/learn off` merges displaced tools
back rather than replacing the current selection with a stale whole-session snapshot.
Another extension can still change tool definitions/policy because all run with equal
OS privilege. This is coexistence/risk reduction, not containment.

## Source receipts

A bounded file read hashes the same UTF-8 snapshot it uses for returned line ranges.
Receipts store path/range/hash, not another copy of source text. Pi tool history still
contains the displayed source, as normal. Source hash equality establishes matching
content, not semantic validity of the model's explanation.

Project root is explicitly limited to a specific folder, not a drive/home root. Symlink
paths and private/generated/hidden components are refused. These checks do not eliminate
TOCTOU races or recognize every secret. Use an OS isolation boundary where required.

## UI and compatibility

Native `select`/`editor` work through TUI or RPC; custom question rendering uses `Text`.
No editor replacement or overlay dependency. Pending state stores the question, not an
unsubmitted answer draft. Abort is checked before acceptance; native multiline editor
lifecycle remains owned by Pi. Escape can defer a question.

Package peers are deliberately pinned to the researched host baseline. Expand the range
only after exercising API/session/installation behavior on additional Pi versions.
The public package includes TypeScript and instruction assets, not bundled Pi copies.
