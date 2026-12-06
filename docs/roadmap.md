# Roadmap

## 0.1 alpha: current narrow slice

- Opt-in study/concept/practice commands.
- Bounded, fingerprinted source reading with project scope.
- Native MCQ and short-answer dialogs.
- Evidence records, detours and native session resume.
- Core/adapter tests, real Pi scripted host fixture and packaging checks.

## Before a public release

- Test the physical TUI with junior and experienced developers on real projects.
- Automated GitHub CI passed on macOS/Linux/Windows. Complete physical terminal/user checks.
- Evaluate real configured models; report failures/cost rather than infer quality from mocks.
- Repository metadata, MIT attribution and pinned GitHub distribution are configured;
  review them again before promoting beyond alpha.
- Investigate Windows immediate-EOF RPC shutdown behavior; keep the known limitation visible.
- Local package contents/known-secret-pattern and isolated install/removal checks passed;
  continue reviewing dependencies and exposure on each release.
- Record a scrubbed demo; verify source references and explanations by hand.

## Potential improvements, not promises

- Better evidence summaries, explicit re-evaluation and multi-attempt exercises.
- Learner-owned hint cadence and optional explanation after MCQ selection.
- Bounded checkpoint export/import for explicit fresh-session transfer.
- More configurable source exclusions and opt-in hidden config-file reads.
- Stronger repository identity/staleness UX and syntax-aware navigation where useful.
- Model-specific evaluation fixtures, not model-specific hidden providers.

Automatic repository edits/test execution requires a separate approved permission and
isolation design. Full graph extraction, background subagents and new services are not
planned defaults. Preserve Pi's minimal, composable philosophy.
