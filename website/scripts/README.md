# Website screenshot pipeline

Every product image on the site is real StackPulse output, generated from a
fictional, deterministic demo home directory (a year of activity across five
tools). No real usage data is involved.

Regenerate after any change to the CLI output or the report:

```bash
# 1. Fictional demo data (Claude Code, Codex, Gemini CLI, Cursor, Aider), up to a given day.
#    Add --all for Copilot CLI, Grok Build, Muse Code and Cline too.
node scripts/make-demo-home.mjs /tmp/sp-demo-2026 2026-12-24   # Node 22.5+, git

# 2. One report per theme, written by the real CLI
for t in dark light cosmic forge arctic verdant neon; do
  mkdir -p /tmp/sp-cards/$t && (cd /tmp/sp-cards/$t && HOME=/tmp/sp-demo-2026 TZ=UTC \
    node <path-to-stackpulse-repo>/index.js --yes --theme $t --username @demo -o card); done

# 3. Draw the reports into src/assets/shots/ (card-*, theme-*, tokens-*), assets/card-dark.png and
#    src/data/shot-sizes.json. No browser needed: pip install weasyprint pillow, plus pdftoppm.
python3 scripts/render-reports.py /tmp/sp-cards src/assets/shots ../assets

# 4. Terminal panels: drive the interactive CLI in a pseudo-terminal, then replay the
#    stream through a terminal emulator into src/data/terminal-capture.json.
#    Give drive-cli.py the full path to the repo.
python3 scripts/drive-cli.py <path-to-stackpulse-repo> /tmp/sp-demo-2026 /tmp/sp-term
XTERM=<path to @xterm/headless> node scripts/terminal-export.mjs /tmp/sp-term src/data/terminal-capture.json
#    …and again at 42 columns for phones (the CLI's stacked layout)
python3 scripts/drive-cli.py <path-to-stackpulse-repo> /tmp/sp-demo-2026 /tmp/sp-term-narrow 42
XTERM=<path to @xterm/headless> node scripts/terminal-export.mjs /tmp/sp-term-narrow src/data/terminal-capture.json 42 Narrow

# 5. assets/cli-dark.png and assets/recap-dark.png (save recap-dark as src/assets/shots/recap-dark.webp too)
HOME=/tmp/sp-demo-2026 TZ=UTC node <path-to-stackpulse-repo>/index.js --recap 2026 --username @demo -o /tmp/recap
RESVG=<path to @resvg/resvg-js> FONTS=<JetBrains Mono .ttf dir> node scripts/svg-images.mjs /tmp/recap.html ../assets

# 6. The link preview, public/og-image.png, from the dark report picture
python3 scripts/og-image.py ../assets/card-dark.png public/og-image.png
```

`src/data/shot-sizes.json` holds the size of each `.webp`, used to reserve layout space.
`terminal-capture.json` holds three parts: `summary` (the
scan table and notes), `menu` (the same screen with the menu) and `details` (the
Claude Code details view), each also as a 42-column `…Narrow` version shown on phones.

`capture.mjs` and `readme-images.mjs` are the older browser versions of step 3, made for the report
before 3.6.0.

`prototype-assets/` keeps the in-progress report redesign renders. They are not
used by the site; when that renderer ships, regenerate the shots from it and
they replace the current report imagery in place.

Integration logos and their sources: `src/assets/tools/SOURCES.md`.
