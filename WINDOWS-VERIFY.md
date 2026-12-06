# Windows verification steps for pi-dev-learn

PowerShell, copy-paste. These steps have not been run on Windows, so every expected result below comes from Linux runs unless it says otherwise. Pi 1.8.0 exists on npm as @earendil-works/pi-coding-agent (checked with npm view).

## Prerequisites (all three)

- Node.js 22.19 or newer. Check with: `node -v`
- Git. Check with: `git --version`
- A model Pi can use. A free NVIDIA key works. Set it yourself in your own terminal. Never paste the key into chat.

## Step 1: get the repo and run the automated checks (about 2 min)

```powershell
cd E:\
git clone https://github.com/nishant-iith/pi-dev-learn
cd pi-dev-learn
node -v
npm ci --ignore-scripts
npm run check
npm run test:host
```

Expect:
- `npm run check` ends with "# pass 35 # fail 0". On Windows, 1 symlink test may show as skipped if the account lacks symlink rights. That is fine, and the pass count would then be 34 or 35 with skipped 1.
- `npm run test:host` ends with a line starting "PASS real Pi 1.8.0 host: ...".

Known issue: if test:host dies with a libuv "Assertion failed" at shutdown, report it. That is the Windows/Node 24 problem the README documents.

Paste back: the output of `node -v`, the last 12 lines of `npm run check`, and the last 3 lines of `npm run test:host`.

## Step 2: make sure Pi 1.8.0 is available

```powershell
pi --version
```

If pi is not found or is not 1.8.0:

```powershell
npm install -g @earendil-works/pi-coding-agent@1.8.0
pi --version
```

Expect: 1.8.0. Paste back the version line. If you already run Pi-Harness, say which command starts it.

## Step 3: real interactive test (about 5 min)

Use a small project folder, NOT the home directory and NOT a drive root, because the extension refuses those on purpose.

```powershell
cd E:\some-small-project
$env:NVIDIA_API_KEY = "<your key, typed by you only>"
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

Then ask a normal question such as "list the files here". Expect Pi's normal read/bash tools to work again, which shows ordinary mode is back.

Optional edge checks:
- Start a question and press Escape in the dialog. Expect it to stay pending. `/learn progress` should show "Pending:".
- Ask the model to read `.env`. Expect "Excluded generated/private source path".

## Paste back

1. Step 1 and 2 output as described above.
2. A screenshot or text copy of the MCQ dialog and the `/learn progress` output.
3. Anything that looked wrong or garbled in the terminal (box drawing, colours, arrow keys not working). That is exactly what Windows might break.
4. Which terminal you used (Windows Terminal, PowerShell, cmd, VS Code).

If any step fails, paste the exact error text and do not retry blindly.
