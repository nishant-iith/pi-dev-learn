# Windows terminal check for pi-dev-learn

A short real-terminal pass on Windows. The cross-platform CI job (Windows, macOS, Linux) already passed for commit 01a0362, so there is no need to repeat the automated checks unless something below fails. These steps have not been run on Windows, so expected results come from Linux runs unless noted.

## Prerequisites

- Node.js 22.19 or newer. Check: `node -v`
- Git. Check: `git --version`
- Pi 1.8.0. Check: `pi --version`. If missing or a different version: `npm install -g @earendil-works/pi-coding-agent@1.8.0`
- A model Pi can use. A free NVIDIA key works. Enter it only through the masked prompt below. Never paste it into chat, and never type it as a literal command (PowerShell can save typed commands to its history file).

## Setup (once)

```powershell
cd E:\
git clone https://github.com/nishant-iith/pi-dev-learn
cd pi-dev-learn
npm ci --ignore-scripts
```

## Terminal pass (about 5 min)

Use a small project folder, NOT the home directory and NOT a drive root, because the extension refuses those on purpose.

Set the key for this terminal window only, with a masked prompt (nothing is echoed and nothing goes into history).

Any PowerShell version:

```powershell
$secure = Read-Host "NVIDIA API key" -AsSecureString
$env:NVIDIA_API_KEY = [System.Net.NetworkCredential]::new("", $secure).Password
Remove-Variable secure
```

PowerShell 7.1 or newer can instead use:

```powershell
$env:NVIDIA_API_KEY = Read-Host "NVIDIA API key" -MaskInput
```

Then start Pi:

```powershell
cd E:\some-small-project
pi -e E:\pi-dev-learn
```

Inside Pi:

```text
/model            pick an NVIDIA model (any that works)
/learn study How does this project start up?
```
Wait for the explanation. It should cite file:line.

```text
/learn practice one MCQ
```
Expect: a selection dialog with numbered options, plus "I don't know" and "Answer later". Pick an option with the arrow keys and Enter. It should say the attempt was accepted, then the model gives feedback.

```text
/learn practice one short-answer question
```
Expect: a multiline editor. Type an answer and submit.

```text
/learn progress
```
Expect: goal, "Mode: study (no code execution)", the correct-choice and short-answer counts, and "No pending question".

```text
/learn off
```
Expect: "Learning mode off ... ordinary tools restored."

Then ask a normal question such as "list the files here". Expect Pi's normal read/bash tools to work again.

Optional edge checks:
- Start a question and press Escape in the dialog. Expect it to stay pending. `/learn progress` should show "Pending:".
- Ask the model to read `.env`. Expect "Excluded generated/private source path".

## Clean up

When done, exit Pi, then clear the key from this window:

```powershell
Remove-Item Env:NVIDIA_API_KEY
```

The key was only ever held in this process. Closing the window also clears it.

## Report back (plain text only)

1. Which terminal you used (Windows Terminal, PowerShell, cmd, VS Code) and the output of `node -v` and `pi --version`.
2. For each step above: worked, or what differed from "Expect".
3. Anything that looked wrong or garbled (box drawing, colours, arrow keys or Enter not working). That is what Windows might break.

Describe problems in your own words. No screenshots are needed, and do not share raw logs, session files or anything that could contain your key or private code.

## Only if something fails (troubleshooting)

Run the automated checks from the repo folder and report just the last few lines of each:

```powershell
npm run check
npm run test:host
```

`npm run check` should end with "# fail 0" (a skipped symlink test on Windows is fine). `npm run test:host` should end with a "PASS real Pi 1.8.0 host" line. If test:host stops with a libuv "Assertion failed" at shutdown, that is the known Windows/Node 24 issue described in the README. Before sharing any output, check it does not contain your key or private paths you want to keep private.
