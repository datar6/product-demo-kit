---
name: product-demo
description: Record a narrated, human-looking demo video of a product feature for a client, for any web project, in the background, on desktop or mobile, with the kit's standard narration voice and automatic editing. Works out the project and the feature from the current directory and the conversation. Use when the user asks to record, film, make or update a demo, walkthrough, screencast or feature video, show a client how a flow works, or re-record a demo after a change. Arguments: optional feature or flow name, --mobile, --staging, --url URL. Triggers: demo video, walkthrough video, record the flow, screencast, feature demo, show the client, mobile demo.
argument-hint: "[feature or flow] [--mobile] [--staging | --url URL]"
---

# Product demo videos

Arguments given: `$ARGUMENTS`

This skill lives in the product-demo-kit repository: `skill/SKILL.md`, linked into `~/.claude/skills/product-demo` by `node setup.mjs`. **KIT** below means the repository folder: the parent of this skill folder's real path (resolve the link, e.g. `readlink -f ~/.claude/skills/product-demo/..` on Linux, `realpath` on macOS, `(Get-Item ~/.claude/skills/product-demo).Target` in PowerShell). Run every command from KIT with `node` (the same on Linux, macOS and Windows).

The browser is headless and recorded from Chrome's own screencast: the user's screen, mouse and keyboard stay free. Nothing is ever added to the project being recorded; flows, settings, credentials and videos stay in KIT.

If `KIT/voice/.venv` or `KIT/node_modules` is missing, or a step fails for a missing tool, run the installer from KIT: `./install.sh` (macOS, Linux) or `install.cmd` (Windows). It checks every dependency, installs what is missing and downloads about 4 GB of models the first time. `--check` only reports.

## 1. Read the arguments

- `--mobile`: record as a phone (393x852 at 3x, touch: taps with a fingertip dot, finger swipes, thumb-speed typing; portrait video 1080 wide). Without it: desktop 1920x1080.
- `--staging`: use the project's staging URL (`staging` in its project.json). `--url URL`: any other address.
- Anything else is the feature or flow to record: an existing flow name (`sign-in`) or a description ("the new checkout").
- No feature given: take it from the conversation (what was just built or discussed), otherwise from the current branch (`git log <main>..HEAD`, `git diff <main> --stat`). If still unclear, list the project's existing flows and ask which one, or what to show.

## 2. Find the project

Each project is a folder `KIT/flows/<project>/` with:
- `project.json`: name, `repo` (path), `baseURL`, `staging`, `start` commands (run in the repo), `ready` URLs, where test accounts are documented, notes
- `.env`: credentials (`DEMO_EMAIL`, `DEMO_PASSWORD`, anything else flows need); git-ignored, never committed
- `<flow>.mjs`: one file per demo

Which project: match the current directory's git root (`git rev-parse --show-toplevel`) against each project.json `repo` (paths may start with `~`). Not inside a project: use the conversation. Still ambiguous: list the projects and ask. Say in one line which project you picked.

`flows/example/` is the bundled example app (`node examples/site/serve.mjs`, port 4321), for trying the kit.

### A project not set up yet

Create `KIT/flows/<project>/` (short lowercase slug):
1. Read the repo to learn how to run it locally: README, CLAUDE.md, package.json scripts, docker compose files, Playwright config (`baseURL`, `webServer`), env examples. Write `project.json` in the shape of `flows/example/project.json`.
2. Credentials: look for documented test or seeded accounts (e2e READMEs, seed scripts, fixtures) and put them in `flows/<project>/.env` (template `flows/example.env`). If none, ask the user for a test account. Never use a real person's production account unless the user says so.
3. Ask for a staging URL only if the user mentioned staging.

## 3. Make sure the app is running

Check the `ready` URLs (200 = up). If down, run the `start` commands from the repo root (from KIT when `startDir` is `kit`) in the background, logging to a temporary file, and poll the `ready` URLs. Leave servers running afterwards and tell the user. Follow the project's `notes`.

## 4. Write or update the flow

Reuse an existing flow when it covers the feature; update it if the UI changed. Otherwise create `flows/<project>/<name>.mjs`, shaped like `flows/example/sign-in.mjs`:

```js
export const narration = {                 // step label -> what is said during that step
  open: "Let's open the plans page.",
  choose: 'I pick the yearly plan.',
};
export async function setup(page) {        // before recording starts; not in the video
  await page.goto('/plans');
}
export async function run(page, h, mark) {
  await mark('open');                      // starts a step; waits for the previous line to finish
  await h.pause(800);
  await mark('choose');
  await h.click(page.getByRole('button', { name: 'Yearly' }));
}
```

Human actions (`h`), the same code on desktop and mobile:
- `h.click(locator)`: desktop glides the cursor and clicks with a ripple; mobile taps with a fingertip dot
- `h.type(locator, text)`: clicks or taps the field, types at human speed
- `h.scroll(dy)`: wheel on desktop, finger swipe on mobile (positive = down)
- `h.reveal(locator)`: scrolls like a person until the element is comfortably in view (click and type do this already)
- `h.pause(ms)`, `h.moveTo(x, y)` (desktop only), `h.touch` (true on mobile)

Rules:
- Look at the real page before choosing selectors (a quick Playwright script that prints roles and labels or takes a screenshot, with mobile settings when recording mobile). Prefer locators by role, label or placeholder.
- Mobile layouts differ (menus collapse, tables become cards): branch on `h.touch` where needed.
- Never use `page.click`, `page.fill` or `scrollIntoView` inside `run`: they teleport. Use `h`.
- Logins and navigation the viewer doesn't need to see go in `setup`, unless they are the point of the demo.
- Wait for real UI (`locator.waitFor`) after navigations, not fixed sleeps.
- Narration: one or two short, plain sentences per step, describing what happens on screen for the client. Plain English reads best: spell out symbols (`&` → "and", `%` → "percent"), and write numbers, dates, links and abbreviations the way they should be said. Show the user the narration before recording a new flow.

## 5. Record

```
node demo.mjs flows/<project>/<name>.mjs [--mobile] [--staging | --url URL]
```

Output: `KIT/out/<project>/<name>.final.mp4` (`<name>-mobile.final.mp4` with `--mobile`). It narrates (each line checked with Whisper and retaken automatically if misheard; unchanged lines are reused, so desktop and mobile share narration), records, and edits. If it still stops on a misheard line, rerun with `--seed 1`, then `--seed 2`. `--no-voice` records a silent video (quick flow debugging).

Time: narration takes longest (about 1 minute per minute of speech on an NVIDIA or Apple Silicon GPU; much slower on CPU-only machines); recording takes as long as the video. Use a long timeout.

## 6. Check, then hand over

```
node check.mjs out/<project>/<name>.final.mp4 <temp>/sheet.png
```

It prints the share of frozen frames during motion (under 5% looks smooth) and writes a contact sheet. Look at it: right screens, no error pages or dev overlays, cursor or fingertip where expected. Then give the user the full path to the video and open it for them (`xdg-open` on Linux, `open` on macOS, `start ""` on Windows).

## Do not

- Do not commit `out/` (client work) or any `.env`. Do commit new flows and project.json files to the kit repository when the user asks.
- Do not change the voice settings in `voice/speak.py` (`VOICE`, `PAUSE`, `TAKES`): they were chosen by ear.
- Do not edit the recorded project's code to make a demo work; ask the user.
