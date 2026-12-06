# Verification record

## Local environment

Windows 11 x64, Node v24.19.0, Pi 1.8.0. Tests use temporary synthetic project/profile
folders and a loopback scripted SSE endpoint. No real API keys, paid inference or personal
Pi profile were used. Source repository: https://github.com/nishant-iith/pi-dev-learn.
No npm publication is required. Live cross-platform CI status is available in its Actions tab.

## Checks completed

- `npm run typecheck`: passed.
- `npm test`: 33 tests; 32 passed, one Windows symlink-creation test skipped because this
  account lacks symlink privilege. Linux/macOS CI subsequently passed, including source
  tests on their native runners.
- `npm run test:host`: passed against real Pi CLI processes, not only mocks.
- GitHub CI passed typecheck/tests, real-host smoke and package checks on Windows,
  macOS and Linux: https://github.com/nishant-iith/pi-dev-learn/actions/runs/47642010464.
- `npm run pack:check`: inspected package manifest/content allowlist; no runtime Pi bundle,
  research checkout, node_modules, tests, personal sessions or credentials in the tarball.

The host fixture exercises:

1. Isolated-profile local package installation/removal, discovery/loading and exact
   scoped tools sent to the model.
2. A real source read and persisted source receipt.
3. Noninteractive question pose without a fabricated answer.
4. Restart/resume of that saved session and an explicit genuine answer.
5. Feedback recorded for the correct accepted attempt.
6. `/learn off`, restart with a previously persisted study loadout, restored ordinary
   tools and removal of active teaching instructions.
7. Mixed read/question batch behavior: one scripted follow-up request is observed.
8. Native RPC selection and multiline-editor request/response dialogs and saved answers.
9. A fresh RPC `new_session` after active learning returns to ordinary tools without
   inheriting the previous track's study policy.

Adapter/core tests additionally cover branch selection, stale submissions, duplicate
answers, detours, feedback separation, corrupt versions, failed saves, command hint
count, option commitment, private paths, source bounds and model tool gates.

## Issues discovered during real-host testing

### One-shot command/inference lifetime

Pi extension `sendUserMessage` is fire-and-forget. A print/JSON command can return before
that new run finishes, and process teardown can abort it. Waiting for idle immediately
after the call did not solve the observed start race. The alpha avoids that mechanism:
noninteractive commands save state and require a following ordinary prompt. TUI/RPC use
normal host-managed command interaction. No custom agent loop or private API workaround.

### Persisted tool loadout after turning learning off

A restart after `/learn off` can still replay the last model-request tool loadout from
session history. Startup now restores the learning track's displaced tools when that
stale study loadout is present. A dedicated adapter regression and real-host restart
check cover this; ordinary fresh sessions and later nonlearning prompts are also checked.

### Mixed-batch termination

`terminate: true` only ends a batch when all finalized results terminate. An earlier
read plus a pending question can cause a normal follow-up model request. The fixture
records this behavior; it does not falsely assert a universal pause guarantee.

### Windows immediate RPC EOF

Closing RPC stdin immediately on `agent_settled` after native dialogs produced
`UV_HANDLE_CLOSING`/libuv process assertions on this Windows/Node 24 setup. A plain
no-dialog baseline exited cleanly; root cause has not been isolated or attributed to
Pi/Node/this extension. The smoke client allows 150 ms for callbacks to drain before
EOF and then asserts a clean exit. No failing exit is ignored. Immediate shutdown is
not established safe; clients should not treat the fixture as proof otherwise.

## Not yet verified

- Physical terminal keyboard/resize/IME behavior with a real user.
- Actual-provider quality, teaching usefulness, semantic grading accuracy or learning gains.
- Physical terminal/user interaction on macOS/Linux. Automated native CI passed, but
  this does not establish human-facing keyboard/IME behavior.
- Real-host automatic compaction/tree navigation/fork races. Branch replay and resumed
  context are covered at adapter/core level, not the complete physical UI sequence.
- Secure filesystem isolation, exhaustive secret detection, hostile extension containment.
- Compatibility beyond the pinned Pi version or Node versions beyond the local one.
- npm publication or remote package upgrade behavior. GitHub private vulnerability
  reporting is enabled. Pinned GitHub installation is checked separately at publication.

## Published GitHub install check

Published prerelease: https://github.com/nishant-iith/pi-dev-learn/releases/tag/v0.1.0-alpha.1.
After publication, the exact pinned source
`git:github.com/nishant-iith/pi-dev-learn@v0.1.0-alpha.1` was installed through Pi's normal
package command into a fresh temporary agent profile. `/learn help` loaded from that
installed package; removal cleared its package setting. No personal profile changes,
real credentials or inference requests were used. This is a basic install/load/remove
check, not remote upgrade coverage or a tutoring-quality evaluation.

This is a usable development alpha, not a production-readiness or security certification.
