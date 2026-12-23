# product-demo-kit

Narrated, human-looking demo videos of product features, made automatically. A short script describes the steps; the kit drives the app in a hidden browser like a person would, narrates each step in a standard voice, and edits the result into an MP4 ready to send to a client. It runs in the background, so you can keep working while it records.

Desktop (1920x1080) or mobile (phone screen, touch). Linux, macOS and Windows.

```bash
./install.sh                                      # once (Windows: double-click install.cmd)
node demo.mjs flows/<project>/<flow>.mjs          # desktop  -> out/<project>/<flow>.final.mp4
node demo.mjs flows/<project>/<flow>.mjs --mobile # phone    -> out/<project>/<flow>-mobile.final.mp4
```

With Claude Code, the `product-demo` skill (installed by setup) does the whole job: `/product-demo`, `/product-demo checkout --mobile`, `/product-demo sign-in --staging`. It works out which project you're in, writes the flow, starts the app if needed, records, checks the video and hands it over.

## Install: one command

**macOS or Linux** (Terminal):

```bash
git clone https://github.com/datar6/product-demo-kit.git
cd product-demo-kit
./install.sh
```

**Windows** (PowerShell or Command Prompt):

```
git clone https://github.com/datar6/product-demo-kit.git
cd product-demo-kit
install.cmd
```

Or double-click `install.cmd` in the folder. When it finishes, open a new terminal so the newly installed tools are found.

The repository is private: you need access to it before `git clone` works.

It checks everything the kit needs and installs what is missing, without admin rights. Safe to rerun at any time; present pieces are only checked.

| Checked | Installed when missing |
|---|---|
| Node.js 20.12+ | Latest Node LTS from nodejs.org, into your user folder (`~/.local/share/product-demo-kit/node`, Windows `%LOCALAPPDATA%\product-demo-kit\node`), added to your PATH |
| uv | From astral.sh, into `~/.local/bin` |
| npm packages: Playwright, ffmpeg | `npm install` |
| Chromium, and that it starts | `npx playwright install chromium`; on Debian/Ubuntu also its system libraries (asks for your password) |
| Voice environment: Python 3.12, PyTorch, Chatterbox, Whisper | `uv sync` |
| Voice and Whisper models | Downloaded with a test line, `out/setup-check.wav` |
| Claude Code skill link | `~/.claude/skills/product-demo` |
| Reported only: free disk space, GPU (NVIDIA, Apple, or CPU fallback), git, Claude Code | |

Options: `--check` reports without changing anything (exit code 1 if something required is missing), `--no-models`, `--no-skill`, `--force` (redo the test line). Open a new terminal afterwards so newly installed tools are found.

## Try it in two minutes

```bash
./install.sh
node examples/site/serve.mjs                      # a tiny example app on http://localhost:4321
node demo.mjs flows/example/sign-in.mjs           # in another terminal
```

## Requirements

| | Linux | macOS | Windows |
|---|---|---|---|
| Node.js | 20.12+ | 20.12+ | 20.12+ |
| [uv](https://docs.astral.sh/uv/) (installs Python 3.12 itself) | yes | yes | yes |
| GPU for the voice | NVIDIA (CUDA 12.8 driver) | Apple Silicon (M1 or later, macOS 12.3+) | NVIDIA |
| Without that GPU | works on the CPU, much slower | Intel Macs: not supported (no PyTorch 2.8 build) | works on the CPU, much slower |
| Disk | about 12 GB | about 6 GB | about 12 GB |
| Memory | 16 GB recommended | 16 GB recommended | 16 GB recommended |

ffmpeg and Chromium come with the kit (npm packages); nothing else to install. On Linux, Chromium may need system libraries: `npx playwright install-deps chromium`.

Node.js and uv are installed by `install.sh` / `install.cmd` if missing; you only need git (to clone) and an internet connection.

## How it works

```
flows/<project>/<flow>.mjs  ->  narrate.mjs  ->  record.mjs  ->  montage.mjs  ->  out/<project>/<flow>.final.mp4
 steps + one line per step      voice, checked    hidden browser,    voice at each step,
                                with Whisper      human-like input   loudness, fades
```

1. **Narrate:** each step's line is spoken (`voice/speak.py`), transcribed back with Whisper and retaken automatically if a word is misheard. Unchanged lines are reused, so editing one sentence regenerates only that sentence, and desktop and mobile share narration.
2. **Record:** headless Chromium, captured from Chrome's own screencast at 60 fps. Each step waits until the previous line has finished, so voice and action never overlap. Desktop: a drawn cursor on smooth curves, click ripples, typing at human speed. Mobile: a fingertip dot on taps, finger swipes, thumb-speed typing.
3. **Edit:** each line is placed at its step's start, loudness normalised to -16 LUFS, short fades, H.264 + AAC.

| Machine part | Narrate | Record | Edit |
|---|---|---|---|
| GPU | main load (about 4 GB) | draws the hidden browser | no |
| CPU | light | moderate | main load |
| Screen, mouse, keyboard | no | no | no |
| Network | model download the first time | only to the app being recorded | no |

## The voice

Chatterbox TTS's built-in voice ([Resemble AI](https://github.com/resemble-ai/chatterbox), MIT licence), with settings chosen by ear for calm, slower narration:

| Setting | Value | Why |
|---|---|---|
| Expressiveness | 0.35 | Calmer and slower than the default 0.5 |
| cfg weight | 0.2 | Slower pacing |
| Temperature | Chatterbox's default (0.8) | Natural variation |
| Takes per sentence | 3 | Keeps the take whose ending is steadiest: low final notes can come out rough |
| Pause between sentences | 0.45 s | |

They live at the top of `voice/speak.py`. One-off speech: `voice/.venv/bin/python voice/speak.py "Text." -o out.wav` (Windows: `voice\.venv\Scripts\python.exe`).

Every file Chatterbox makes carries Resemble AI's inaudible Perth watermark, which marks it as AI-generated. Tell clients the narration is synthetic.

## Projects

Each recorded app has a folder in the kit, so nothing is added to the app's own repository:

| File | What it is |
|---|---|
| `flows/<project>/project.json` | Name, repo path, `baseURL`, `staging`, `start` commands, `ready` URLs, where test accounts are documented, notes |
| `flows/<project>/.env` | Credentials for flows (`DEMO_EMAIL`, `DEMO_PASSWORD`, ...). Git-ignored; template `flows/example.env` |
| `flows/<project>/<flow>.mjs` | One demo each |

Base URL, first match wins: `--url` / `--staging`, the flow's `export const baseURL`, `project.json`.

## Writing a flow

```js
export const narration = {                 // step -> what is said during it
  open: "Let's open the plans page.",
  choose: 'I pick the yearly plan.',
};
export async function setup(page) {        // before recording; not in the video
  await page.goto('/plans');
}
export async function run(page, h, mark) {
  await mark('open');                      // starts a step; waits for the previous line to finish
  await h.pause(800);
  await mark('choose');
  await h.click(page.getByRole('button', { name: 'Yearly' }));
}
```

`h` (same code on desktop and mobile): `click`, `type`, `scroll`, `reveal`, `pause`, `moveTo` (desktop only), and `h.touch` (true on mobile). Use them instead of `page.click` / `page.fill`, which teleport.

## Commands

| Command | What it does |
|---|---|
| `node demo.mjs <flow> [--mobile] [--staging \| --url URL] [--seed N] [--no-voice]` | Everything |
| `node narrate.mjs <flow> <dir> [--seed N]` | Narration only |
| `node record.mjs <flow> <out.mp4> [--narration file] [--mobile] [--size WxH] [--scale N] [--fps 60] [--gpu auto\|none]` | Recording only |
| `node montage.mjs <video.mp4> <narration.json> <final.mp4> [--width N]` | Editing only |
| `node check.mjs <video.mp4> [sheet.png]` | Smoothness (frozen frames during motion, under 5% is smooth) and a contact sheet |

## Files

| Path | What it is |
|---|---|
| `install.sh`, `install.ps1`, `install.cmd` | One-command install: Node and uv, then `setup.mjs` |
| `setup.mjs` | Checks every dependency and installs what is missing (`--check` to only report) |
| `demo.mjs`, `narrate.mjs`, `record.mjs`, `montage.mjs`, `check.mjs` | The pipeline |
| `lib/human.mjs` | Human-like cursor, taps, swipes, typing, scrolling |
| `lib/ffmpeg.mjs`, `lib/python.mjs` | Bundled ffmpeg and the voice environment's Python |
| `voice/` | Voice environment (`pyproject.toml`, `uv.lock`), `speak.py`, `check.py` |
| `flows/` | One folder per project; `example/` is the bundled example app |
| `examples/site/` | The example app |
| `skill/SKILL.md` | The Claude Code skill |

## Tested

- Linux with an NVIDIA GPU: the whole pipeline, desktop and mobile.
- Fresh install on Linux (no Node, no uv, empty home folder): `./install.sh` installed everything, and the clone made a smooth video.
- CPU-only voice (`DEMO_DEVICE=cpu`): works, slower.
- macOS and Windows: dependencies resolve for both (Apple Silicon and Windows x64 builds in `uv.lock`) and the code uses each OS's GPU backend, paths and link types, but no run on those systems yet. Please report the first run.

Smoothness relies on GPU rendering in the hidden browser (`--gpu auto`: EGL on Linux, Metal on macOS, Direct3D on Windows). If a recording stutters, compare with `--gpu none`.

## Troubleshooting

- **Something missing or broken:** run `./install.sh --check` (Windows: `install.cmd --check`) to see what, then `./install.sh` to fix it.
- **A narration line keeps failing the check:** rewrite it in plainer words, or try `--seed 1`, `--seed 2`.
- **Force the voice device:** `DEMO_DEVICE=cpu|cuda|mps`. **Whisper model:** `WHISPER_MODEL=small.en` (default without an NVIDIA GPU; `large-v3` with one).
- **Use your own ffmpeg:** `FFMPEG_PATH`, `FFPROBE_PATH`.
