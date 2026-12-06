# Contributing

Keep Pi minimal: reuse its agent loop, model, UI and session APIs. Prefer small editable
teaching instructions over new machinery. No mandatory services or background agents.

## Setup and checks

Work from a Git checkout, not the installed runtime tarball (tests/fixtures are not shipped
in that tarball). Use Node 22.19+ (local validation uses Node 24), then:

```sh
npm ci --ignore-scripts
npm run check
npm run test:host
npm run pack:check
```

Core tests use Node's test runner. Adapter tests mock public Pi APIs. The host fixture
starts real Pi processes in temporary profiles against a loopback scripted SSE endpoint.
It does not use your Pi config, credentials, private source or paid inference.
Avoid real provider calls in CI. Mock success is not evidence of teaching quality.

## Changes

- Preserve branch-aware, versioned learning records; no unannounced migrations.
- Keep grading evidence separate from mastery claims and model judgment.
- Never execute repository/test/learner code as part of source study.
- Add regression tests for state transitions, cancellation, source bounds and tool policy.
- Do not expand compatibility/OS claims without running the relevant checks.
- Keep diagnostics concise and avoid logging keys, prompts or private source.
- Document new permissions, persistence, inference and dependencies before adding them.
- Do not copy LearnHarness code/prompts into this MIT package; licensing must be reviewed
  before considering protected upstream material.

Before publishing: configure repository metadata/security reporting, run native terminal
smoke tests, inspect the npm tarball and scan staged files for secrets. Do not publish
personal Pi sessions or the separate research checkout. See docs/roadmap.md.
