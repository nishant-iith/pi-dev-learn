# Changelog

## Unreleased

Verified through a real pty terminal (Pi 1.8.0 interactive TUI): MCQ select dialog renders, arrow + enter records the answer; the multiline editor saves a short answer as typed; Escape leaves the question pending with nothing invented.

- MCQ options are shown in a deterministic per-question shuffled order. Found in a real-model
  run (Pi 1.8.0 with a hosted NVIDIA model): the correct option was first and longest.
- MCQ validation rejects a correct option over 1.5x longer than every distractor (seen again in real-model runs). A rejected question no longer uses up the run's one question.
- /learn concept tells the model the detour is already recorded (a real run saved it twice).
- Teaching policy: optional plain-chat prediction before a non-obvious step (idea from LearnHarness; no code or prompts copied).
- Host smoke picks options by label, since display order is shuffled.
- Teaching policy: parallel option length, and check expected answers against the exact lines read.

## 0.1.0-alpha.1

- Initial opt-in developer learning package for Pi 1.8.0.
- Scoped source reading/search, source receipts and freshness checks.
- Native MCQ/short-answer UI, deterministic choice grading and separate model feedback.
- Versioned branch-local learning evidence, pending questions, hints and detours.
- Core/adapter tests, scripted real-host checks and cross-platform CI definition.

Early alpha: no automatic code execution, global mastery model or checkpoint transfer.
