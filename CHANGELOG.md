# Changelog

## Unreleased

- MCQ options are shown in a deterministic per-question shuffled order. Found in a real-model
  run (Pi 1.8.0 with a hosted NVIDIA model): the correct option was first and longest.
- Teaching policy: parallel option length, and check expected answers against the exact lines read.

## 0.1.0-alpha.1

- Initial opt-in developer learning package for Pi 1.8.0.
- Scoped source reading/search, source receipts and freshness checks.
- Native MCQ/short-answer UI, deterministic choice grading and separate model feedback.
- Versioned branch-local learning evidence, pending questions, hints and detours.
- Core/adapter tests, scripted real-host checks and cross-platform CI definition.

Early alpha: no automatic code execution, global mastery model or checkpoint transfer.
