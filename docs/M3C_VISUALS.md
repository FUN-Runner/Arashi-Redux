# M3C — Classic and Redux looks, backgrounds, effects, title candidates (issue #14)

Branch `feature/m3c-visuals`, based on `feature/m3b-audio` at 8f6aeb8. Builds:
- `dist/index.html`: the game. Its defaults are unchanged: Classic look, black background, classic title.
- `dist/visual-lab.html`: the visual lab. It is standalone and makes no requests.

**This is the visual design gate.** Nothing visual is locked: the Redux look, its default values and the title treatment all wait for Nate's review. Rules, the random generator, scoring, movement, sound and step timing are untouched.

Links (branch `feature/m3c-visuals`, private repository):
- Visual lab: [dist/visual-lab.html](https://github.com/FUN-Runner/Arashi-Redux/blob/feature/m3c-visuals/dist/visual-lab.html). Download and open it locally; once the PMO promotes this branch it runs from the Pages preview too.
- Screenshots: [docs/evidence/m3c/](https://github.com/FUN-Runner/Arashi-Redux/tree/feature/m3c-visuals/docs/evidence/m3c). They are listed below.

## What was built
| Part | What it does | Where |
|---|---|---|
| Shared scene collection | gathers what any screen asks to have drawn (static layer, this step's vectors, spots, pixels), grouped by colour in drawing order; read-only | `src/render/scene.mjs` |
| Classic look | the original hard-vector renderer, now on the shared collection; with no options it makes **exactly the same canvas calls** as M3B | `src/render/canvas.mjs` |
| Redux look | the same lines from the same display lists, drawn with adjustable thickness, glow, particle emphasis and trails | `src/render/redux.mjs` |
| Backgrounds | black, subtle or dynamic, chosen independently of the look | `src/render/backgrounds.mjs` |
| Reduced flashing | limits how fast any colour may change and caps the background brightness, in the renderer only | `src/render/flash.mjs` |
| Display | picks the renderer from the settings and owns drawing-only state (flash limiter, trail layer) | `src/render/display.mjs` |
| Title candidates | three "REDUX" marks revealed under the original logo, and the original title kept as the reference option | `src/shell/brand.mjs` |
| Visual lab | real scenes, every setting, side-by-side views, settings in the address | `src/lab/lab.mjs`, `src/lab/scenes.mjs`, `tools/lab.html` |
| Settings v4 | look, background, glow, lines, particles, trails, reduced flashing, title. Migrated from v3, v2 and v1; older keys are left for older builds | `src/shell/records.mjs`, `src/app/storage.mjs` |
| Page controls | a Display row in the options panel; the sliders work only with Redux | `tools/page.html`, `src/app/main.mjs` |

### Redux settings
| Setting | Range | Provisional default | What it changes |
|---|---|---|---|
| Lines | 50–300 % of one original pixel | 150 % | line width; ends and joins are rounded |
| Glow | 0–100 | 50 | two faint, wide halos under each line, added with `lighter`. Static lines (field, score, text) get 60 % of it, so shots, spikes, enemies and Pulsar charges stand out above the field |
| Particles | 0–100 | 40 | explosion spots and debris pixels drawn larger with a small halo. **No new particles** are created |
| Trails | 0–60 % | 0 (off) | a fading after-image of this step's moving vectors, drawn **under** the current step, which is always crisp at full strength. Off with reduced motion |

There is no screen shake and no bloom beyond the capped glow. No original enemy shape is replaced: every line is the display list's own line.

### Backgrounds (any look)
| Background | What it is |
|---|---|
| Black | nothing. The original, and the default |
| Subtle | a faint dark-blue centre glow and a sparse, still dust of dim points (140 points from a fixed seed of its own generator) |
| Dynamic (level-specific) | a faint tint of the level's field colour, plus slow echoes of the level's own rim spreading outward behind the field (one every 8 seconds, paced by the game's step counter). Other screens get the subtle backdrop. With reduced motion it stands still |

Every background colour stays at or below about 12 % of white once its alpha is applied (tested). The backgrounds never use the game's random numbers, so they cannot change play.

### Reduced flashing and reduced motion
- **The flashes are palette changes.** The title lightning lights the background (entry 9), the superzapper turns the field white for one step, and an extra ship runs the field through six colour tables.
- **What reduced flashing does.** Each colour may move at most 18 % of full scale per step, and the background is capped at 25 % brightness. The game's palette itself is never changed. A redraw while paused does not move the colours on.
- **Settings.** Auto (the default) turns it on when the system asks for reduced motion; On and Off override that. Reduced motion also stops trails and the dynamic background's movement.
- **Comparison.** `flash-superzap` and `flash-title-lightning` show the effect side by side. The lab also prints the largest colour jump per step: 100 % as is, 18 % reduced (both scenes).

### Title candidates (the design gate)
- **The original title is preserved.** The PICT 131 lettering, the lightning, the sweep and its timing are drawn exactly as before. "Classic title" adds nothing and is the default.
- **When a mark appears.** A candidate waits until the sweep has lit every logo segment. Its strokes then light left to right over about 10 steps, each sizzling for 5 steps in the sweep's colour (the logo's own treatment), then turning solid. The mark stays while the logo is solid and goes when the logo goes (about 56 steps, under 3 seconds).
- **Independent of the title.** The mark only reads the title's state and has its own random generator. The title's steps, stages and random numbers are identical with every candidate (tested). The demo and game timing are unaffected.

| Candidate | Design |
|---|---|
| **A — rule** | A thin violet rule (the sweep colour) under the full logo width, then small, widely spaced angular capitals in the logo's yellow, centred. The quietest option |
| **B — outline** | Larger slanted capitals drawn as double strokes, echoing the logo's outlined letterforms, in cyan, aligned to the logo's right edge. The most "logo-like" option |
| **C — segment** | The capitals drawn as broken, segment-display strokes (like the score digits), very widely spaced across half the logo between two short dashes, in red. It nods to the game's own HUD lettering |

Each candidate is shown with hard Classic lines and with the Redux look. The capitals are drawn for this project on a 6 × 10 grid; they are not a font. Candidate C first used the game's own 14-segment lettering. It was dropped because that alphabet's "D" reads as "I]" (making "RE]UX"), so C keeps only the segment style.

Proposed reveal sequencing, not built until a candidate is chosen: the original lightning and logo sweep as they are, the mark sizzling in once the logo is fully lit, then the original pause, second lightning and demo. If the owner wants the mark to linger beyond the logo, that would need its own short hold. That would add title time, so it is not done without a decision.

## Kept unchanged on purpose
- **Classic is the default.** The game opens exactly as in M3B. Tested: with default settings `Display.draw` makes the same canvas calls as a frozen copy of the M3B renderer. Classic also matches that copy for all 10 lab scenes at three canvas sizes.
- **Cadence is unchanged.** The picture is redrawn once per game step, as before (20.05 a second; 10 in the level select). **No interpolation** was added: drawing between steps would have to guess where shots and enemies are. That can smear hazards and would differ from what the rules decided. Classic cadence stays source-backed.
- **High-DPI.** Classic keeps the full device resolution as before. Redux caps its backing store at 2× the CSS size and about 8.3 million pixels, because its glow draws each line three times.

## Tests (run 2026-12-15)
- `node --test tests/*.test.mjs` with `ARASHI_UPSTREAM` set: **192 tests, 192 pass**.
- `node tools/build.mjs --check`: both pages match the sources.

| Issue #14 item | Where |
|---|---|
| Classic unchanged (reference comparison) | `tests/render-classic.test.mjs`: every canvas call of the live Classic path equals the frozen M3B renderer (`tests/fixtures/classic-canvas-m3b.mjs`), for 10 scenes at 640, 1100 and 1280 wide. `tests/display.test.mjs`: the default display settings call it with no options |
| Redux consumes the display lists | with no effects Redux draws exactly Classic's line list, in the same order; with glow each line is drawn three times (two halos and a core), nothing more |
| Deterministic snapshots | Redux and backgrounds give identical calls for the same step; the dynamic background follows the step counter; reduced motion freezes it |
| Visual settings isolation | a game drawn every step, with every look, background, effect and flash setting, has the same snapshot as one never drawn; the screen's palette is never changed |
| Title / demo regressions | the title's random state, stages and step count are identical with every candidate; the marks appear only after the sweep and go with the logo; all earlier title, demo, sound and replay tests pass |
| Reduced flashing | superzap and lightning: at most 18 % per step reduced, more than 50 % as is; background capped at 25 %; Auto follows reduced motion; a paused redraw does not advance |
| Contrast / legibility | every background colour at most about 12 % of white; trails drawn under the current step, never over it |
| Settings migration | `tests/records.test.mjs`: v1, v2 and v3 to v4; every display field validated on its own; the v3 and v2 keys are left in place for older builds; corrupt v4 falls back to v3 |
| Pause / focus | the existing browser checks still run; a paused redraw does not move reduced-flashing colours |
| Lab | the address round-trips settings; panels are reproducible; every scene steps |
| Build consistency | `node tools/build.mjs --check` (both pages) |

Browser (`tests/browser-smoke.mjs`, headless, the earlier checks plus):
- Classic is the default and the sliders are off in it.
- Redux, dynamic background, candidate B and reduced flashing are stored (v4).
- The backing-store cap holds, and candidate B appears under the logo in the real title loop.
- Emulated reduced motion turns Auto reduced flashing on.
- The lab:
  - Classic beside Redux, stepping the same game.
  - The address follows the settings.
  - The superzap comparison (more than 50 % as is, at most 18 % reduced).
  - Play runs the scene.
- No requests beyond the two pages.

| Browser | Result |
|---|---|
| Google Chrome 150.0.7871.125 | 95 checks passed; no console problems; pointer lock not granted headless (drag mode exercised) |
| Firefox 148.0.2 | 93 checks passed; no console problems |

## Screenshots (actual resolution, 1280 × 960 canvas pixels)
Made by `NODE_PATH="$(npm root -g)" node tools/lab-shots.mjs docs/evidence/m3c` from the lab: canvas pixels saved directly, not page captures. Each name maps to a lab address in `tools/lab-shots.mjs` (EVIDENCE), so any image can be opened live in the lab with the same settings.

| Group | Files |
|---|---|
| Classic reference | `classic-level-1`, `-8`, `-17`, `-40`, `classic-title-logo` |
| Redux, black, default values | `redux-black-level-1`, `-8`, `-17`, `-40` |
| Backgrounds | `redux-subtle-level-8`, `redux-dynamic-level-8`, `-17`, `-40`, `classic-dynamic-level-40` |
| Effect range | `redux-noglow-thin-level-40`, `redux-strong-level-40` (everything at maximum), `redux-trails-level-17` |
| Title candidates | `title-A-classic-lines`, `title-A-redux`, `title-B-…`, `title-C-…` |
| Reduced flashing | `flash-superzap-left` / `-right`, `flash-title-lightning-left` / `-right` (left as is, right reduced) |
| Other screens | `redux-level-select`, `redux-game-over`, `redux-title-demo` |
| In the game page | `chrome-30-title-candidate-redux`, `firefox-30-…`; the lab page: `chrome-31-visual-lab`, `firefox-31-…` |

## Limitations
- **Static images only.** The screenshots show single steps. Trails, the dynamic background and the flash comparison are best judged moving, in the lab (Play) or the game.
- **Glow is drawn as extra wide strokes, not a blur.** This keeps it cheap and deterministic, but its halos are slightly banded at maximum.
- **Default values are provisional.** The Redux values (lines 150 %, glow 50, particles 40, trails off) are a starting point for review, not a decision.
- **No manual play, no Safari.** Performance was not measured on slow machines; the backing-store cap is the only safeguard.

## For owner assessment (the gate)
1. **Title:** Classic only, or one of A / B / C, and in Classic lines or Redux? Should the mark outlive the logo (adds title time)?
2. **Redux look:** is the glow right at 50? What line weight and particle level? Should trails be offered at all?
3. **Backgrounds:** is the dynamic background the right idea, and is subtle quiet enough?
4. **Which defaults** for Redux, and should Redux ever be the default, or Classic always?
5. **Reduced flashing:** is 18 % per step gentle enough?
