# pi-dev-learn

**Learn a codebase without leaving Pi.** An opt-in developer learning companion—not another agent harness.

**Early alpha · Pi 1.8.0 · Node.js 22.19+**

[![Checks](https://github.com/nishant-iith/pi-dev-learn/actions/workflows/ci.yml/badge.svg)](https://github.com/nishant-iith/pi-dev-learn/actions/workflows/ci.yml)

Understand a request flow, learn an unfamiliar concept such as Redis using actual code,
and practice with native multiple-choice questions or short answers. Uses your current
Pi model, authentication and session. No extra API key, server, background agent or vector DB.

## Install from GitHub

```sh
pi install git:github.com/nishant-iith/pi-dev-learn@v0.1.0-alpha.1
```

Restart Pi or run `/reload`, then use `/learn study <goal>` inside your project.
Installation adds this optional package to Pi's settings; learning mode stays off until
requested. Remove it with:

```sh
pi remove git:github.com/nishant-iith/pi-dev-learn@v0.1.0-alpha.1
```

This is a prerelease; review the safety/compatibility limits below before use.

## Try a local checkout

From the project you want to study, start Pi with this package's path:

```sh
pi -e /absolute/path/to/pi-dev-learn
```

Inside Pi:

```text
/learn study Trace login from the route to the cache and database
/learn concept Redis TTL
/learn back
/learn practice
/learn progress
/learn off
```

Windows example: `pi -e E:/pi-dev-learn` **from your project's directory**, not a drive root.
The path must point to your checkout. Nothing is installed globally by `-e`.
You need a working model configured in Pi; provider usage can cost money.

For a persistent local installation:

```sh
pi install /absolute/path/to/pi-dev-learn
```

This changes Pi's package settings. Use `/reload` in an existing interactive session.
Remove using `pi remove /absolute/path/to/pi-dev-learn`. GitHub releases provide pinned
installation as shown above. No npm publication is required.

## What works

- Scoped code reading, directory browsing and literal search, with file/line references
  and content-fingerprinted source receipts.
- Explanations connecting codebase flows to missing prerequisite concepts.
- Native Pi selection dialogs for MCQs; multiline editor for short/code answers.
- Deterministic choice grading; separate model-authored feedback for short answers.
- Pending questions, skips, reveals, hint requests, plans and concept-detour return points.
- Learning records saved in Pi's session branch; resume/reload reconstructs them.
- Read-only study policy: model-issued shell, code execution, edits and unknown tools denied.
- Ordinary Pi mode restored with `/learn off` or `/learn pause`.

Explanations and question quality still depend on the selected model. Receipts validate
source locations, not the truth of an explanation. A correct option is not proof of mastery.

## Commands

All commands live under `/learn`:

- `study <goal>` — start a track for the current project.
- `concept <topic>` — start a concept track, or open a prerequisite detour in an active track.
- `back` — return from the latest concept detour.
- `practice [preference]` — request one check; e.g. `practice short answers only`.
- `answer` — reopen the pending selection/editor dialog.
- `answer <text>` — submit a short answer or an **option ID**, not its displayed number.
- `hint` — request a small hint; the request is recorded, not treated as an answer.
- `skip` / `reveal` — close the question without understanding credit.
- `progress` — show goal, plan, detour and evidence summary.
- `off` / `pause` — restore ordinary Pi tools without deleting evidence.
- `resume` — reactivate the track in the current saved session.

One track per Pi session in this alpha. For another goal, use a new Pi session.
For an old track, use Pi's `/resume` to reopen its session, then `/learn resume` if paused.
No automatic cross-session learner profile or checkpoint import/export yet.

MCQ options keep stable IDs; display order is a deterministic per-question shuffle so position gives nothing away. Escape or “Answer later” leaves a question pending;
no answer is invented. Answer, skip or reveal it before posing another question.
Use normal chat for clarification. Only `/learn answer ...` submits a chat answer.
Hints requested in ordinary prose are not included in the explicit command hint counter.

For source-grounded questions, changed/missing files prevent stale submissions. Skip the
old check and ask for a fresh one. Reveal shows the original committed reference, not a
claim about the current file. Model feedback is append-only in this alpha; dispute a bad
question in chat and request a new check rather than silently rewriting history.

## Pi-native design

- One current Pi agent and provider; no parallel tutor/grader or hidden inference.
- Three inactive-by-default tools: `learn_code`, `learn_check`, `learn_record`.
- Teaching policy in editable `resources/teaching.md`; deterministic mechanics in TypeScript.
- Public extension APIs only; no built-in overrides, host patches, editor/theme replacements
  or custom compaction. Learning mode deliberately narrows tool selection while active.
- Canonical structured records via `pi.appendEntry`, replayed from `getBranch()`.
  No second writable progress database, transcript rewriting or automatic graph extraction.

`learn_code` is a deliberately small scoped reader, not a full code indexer. A dedicated
reader is needed to consistently exclude private paths and bind receipts to exactly
read snapshots; generic shell search would bypass those checks.

## Privacy and safety

**This extension is not a sandbox.** It runs with your account's permissions, as do Pi
and other installed extensions. The study policy restricts model tool calls, including
nested calls through Pi, but cannot contain arbitrary trusted extension code or manually
run user shell commands. Use an OS/container boundary for untrusted repositories.

The selected Pi provider receives the necessary conversation/code context. Session files
can contain source snippets, answers and committed solutions; review them before sharing.
Existing Pi context files/skills/history may already contain unrelated data. Use a fresh
study session and expose only files you intend to send to your configured provider.
There is no extension telemetry or additional credential store.

Scoped reads exclude hidden paths (including `.env`, `.git`, `.pi`), common private-key/
credential names, generated/dependency/data trees, binary files and symlink paths.
This is conservative, best-effort filtering—not exhaustive secret detection or filesystem
isolation. Hidden source/config files are unavailable in this alpha. A malicious filesystem
race or differently named secret is not guaranteed to be detected. Do not study a repo
containing live secrets with a cloud model without reviewing it first.

Committed answers are hidden by the normal question renderer, **not secret**: tool-call
arguments, saved sessions, exports or debug views can expose them. This is a learning
assistant, not a secure examination system.

Removing the package does not delete session history. Learning data follows Pi's normal
session storage/deletion behavior. No external data directory is created by the extension.

## Limits and current verification

- Basic source browsing, not LSP-based call graphs or verified runtime tracing.
- Reads: files up to 256 KiB; 1–200 lines, up to 16,000 characters returned.
- Searches: literal case-insensitive text; at most 200 files, 1,000 visited entries,
  and 20 matches. Incompleteness/exclusions are reported.
- Recent saved receipts are rechecked at a new run; a question's own receipts are checked
  again before posing/submitting. Old source claims are not globally maintained automatically.
- Questions are single-submit checks; repeated practice uses a new question. Feedback,
  retry scheduling, richer rubrics and saved-draft recovery can improve later.
- Physical TUI behavior and real-model teaching quality still need user testing.
- Local checks ran on Windows/Node 24. Automated typecheck, tests, real-host fixture and
  package checks also passed in Windows, macOS and Linux CI. Physical terminal/user
  testing remains separate. Pi compatibility is intentionally pinned to 1.8.0.

### Noninteractive/RPC behavior

Native TUI/RPC dialogs are the primary interaction. Print/JSON cannot prompt. Their
commands save state **without launching fire-and-forget inference**; follow with an
ordinary prompt explicitly:

```sh
pi -e /path/to/pi-dev-learn --mode json --session /path/to/study.jsonl \
  "/learn study Understand caching" "Explain the cache flow using the source"
```

A noninteractive check stays pending until an explicit answer command. A mixed batch
containing a read and a pending question can cause a follow-up model request: Pi only
honors terminating results when the whole batch terminates. No arbitrary hard-pause
mechanism or claim of zero extra requests is added here.

The real-host smoke fixture covers native RPC MCQ/editor responses. On Windows/Node 24,
immediate RPC stdin EOF right at `agent_settled` triggered a libuv shutdown assertion;
the smoke client lets callbacks drain for 150 ms before EOF. Immediate-shutdown safety
is not established. See [verification](docs/verification.md).

## Contribute

```sh
npm ci --ignore-scripts
npm run check
npm run test:host
npm run pack:check
```

Tests use synthetic source files and a local scripted model endpoint—no real API keys or
paid calls. See [architecture](docs/architecture.md), [contributing](CONTRIBUTING.md),
[security](SECURITY.md) and [roadmap](docs/roadmap.md).

## Acknowledgments and license

Independent MIT-licensed implementation, inspired by the goal → prerequisite → teach →
check → practice patterns studied in [LearnHarness](https://github.com/amosblomqvist/learnharness).
No LearnHarness implementation or prompt assets are bundled. Its application/plugin
code has separate AGPL licensing; this is not an official integration or endorsement.
Pi itself and dependencies retain their own licenses.
