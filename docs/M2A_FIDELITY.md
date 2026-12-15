# M2A — Tankers, Spikers and spike hazards (issue #4)

Branch `feature/m2a-tankers-spikers`, based on the M1 head 8be016b. Runnable build: `dist/index.html`. The M1 review build is kept byte-for-byte as `dist/m1-index.html` (and on its own branch) for the owner's pending play assessment. Controls, sensitivity and every M1 rule are unchanged; this milestone adds enemies only.

**Levels 1 to 10 now have their whole original enemy roster.** From level 11 the original also sends Fuseballs (and Pulsars from 17); those are still missing and the page says so per level.

## Implemented from source
| Area | Original source | Where |
|---|---|---|
| Tankers: wait as stars, grow in a lane, climb, drawn as a double diamond; a shot splits one into two Flippers for 100 points; one that reaches the rim opens there and makes its lane deadly for that step; a superzap destroys it whole | `STTanker.c` | `src/core/game.mjs` (`createNewTanker`, `updateActiveTanker`, `updateTankers`, `drawTanker`) |
| Split Flippers: one on each edge of the Tanker's lane, at its depth, turning away from each other, first moving on the following step | `STFlipper.c` CreateSplitFlippers | `createSplitFlippers` |
| Spikes: laid once per level by the script (`SpikeStart`), kept when a ship is lost; a shot takes 3 depth units off for 1 point | `STSpikes.c` InitSpikes, DropSpike | `initSpikes`, `dropSpike` |
| Spikers: one dice roll per idle lane per step; climb from the far end laying the spike, turn at depth 12, return and vanish; 50 points when shot | `STSpikes.c` UpdateSpikes, KillSpiker | `updateSpikes`, `killSpiker` |
| Plasma: leaves with each Spiker, 5 depth units per step, deadly within 5 units of the rim or as it passes; 200 points when shot | `STSpikes.c`, `STPlayer.c` PlayerCapture | `updateSpikes`, `blowPlasma`, `playerCapture` |
| Collision order within a step: stars, ship, Flippers, shots, Spikers and their shot tests, Tankers, debris | `STInterface.c` STUpdate | `stUpdate` |
| Ship lost to plasma: two bursts 2 steps apart, then the 60-step wait. Ship lost on a spike: splits in two halves | `STPlayer.c`, `STCrack.c` PlayerHalf1/2, `Shapes.c` | `playerCapture`, `crackPlayer`, `playerHalf` |
| Fly-through hazards: a spike whose top the ride has reached makes its lane deadly, also for a ship crossing it; spikes can be shot down or dodged during the ride | `STSpikes.c` FlySpikes, SpikeShotTests | `flySpikes`, `spikeShotTests` |
| "Avoid Spikes" warning before the ride on levels 4 to 8 (41 steps), ship, shots and Spikers still active | `STFlyThru.c` DoWatchSpikesMsg | `stepSpikeMessage` |
| Ship lost during the ride: the same level returns with nothing left to shoot and its spikes as they are; the level and start bonuses wait until the ride is survived | `STFlyThru.c`, `GameLoop.c` | `finishFlyThru`, `afterDeath` |
| Superzapper also destroys every Spiker and plasma bolt (spikes stay) | `STSpikes.c` SpikeShotTests | `spikeShotTests` |

Level values for 1 to 10 (from the script; `tests/fixtures/script-levels-1-10.json` holds the full table, worked out without the parser):

| Level | Field | Flippers | Tankers | Spikes start at depth | Spiker chance per lane per step | End timer (steps) | Warning |
|---|---|---|---|---|---|---|---|
| 1 | 1 | 4 | 0 | none | 0 | 90 | no |
| 2 | 2 | 4 | 0 | none | 0 | 90 | no |
| 3 | 3 | 5 | 1 | none | 0 | 64 | no |
| 4 | 4 | 5 | 1 | 112 | 0 | 48 | yes |
| 5 | 5 | 5 | 2 | 104 | 62 / 65536 | 38 | yes |
| 6 | 6 | 6 | 2 | 96 | 65 / 65536 | 32 | yes |
| 7 | 7 | 6 | 3 | 88 | 68 / 65536 | 27 | yes |
| 8 | 8 | 7 | 3 | 80 | 71 / 65536 | 24 | yes |
| 9 | 9 | 7 | 3 | 72 | 75 / 65536 | 21 | no |
| 10 | 10 | 8 | 4 | 64 | 78 / 65536 | 19 | no |

Depth 120 is the far end and 0 the rim, so a spike "at 64" already covers almost half the lane.

## The level-1 Tanker count: resolved from the shipped binary
M1 recorded this as uncertain: `FlipTankCount = (SubLevel - 1) ^ 0.7 …` is `pow(-1, 0.7)` on levels 1, 17, 33…, which is NaN in ordinary C, and the result of storing a NaN in an `int` depends on the compiler.

The shipped 1.1.1 application (resource fork SHA-256 `a92617a4…b97e`) was disassembled (not run). Offsets are from the start of each CODE segment's code.

| Step | Evidence | Result |
|---|---|---|
| `^` in `EvalVariable` | CODE 6 at 0x23D0 calls the library `pow` (CODE 4, 0x1EF6, MacsBug name `pow`) | — |
| `pow(x < 0, non-integer y)` | CODE 4 at 0x1FA6: `move.w #$21,-$4f8(a5)` (errno = EDOM), then returns the 10-byte global at A5−$610 = `FFFF 0000 0000 0000 0000` | **minus infinity**, not NaN |
| `min 0` | CODE 6 at 0x2410: SANE compare `$0008`, then `bge` skips the replacement | −∞ < 0, so it becomes 0 |
| store into `tk[0].count` | CODE 6 at 0x382E: `$0016` (truncate) then `$2010` (extended to 16-bit integer) | **0** |

So level 1 has no Tanker and `totalCount` is 4. This is no longer a fallback. The instruction bytes at those offsets were re-checked here against the dumped resources.

The evaluator (`src/core/script.mjs`) now follows the binary in three places: `^` returns −∞ for a negative base with a non-integer exponent; `<` is true and `min` takes its right side when a NaN is involved (the code uses integer-style branches after the SANE compare); `>`, `=` and `max` treat NaN the ordinary way. None of this changes any value of the shipped script; it matters only for the Tanker count and for edited scripts. Not independently verified: the zero-base branch of `pow` (never reached by the shipped script) and the claim that the 1.1.1 parser emits the same token program as the 1.1d2 source.

## Levels 1 and 2 against M1
Four M1 games (three seeds played through two levels, one that loses all three ships) were recorded from the M1 code itself, every input and a chained digest of the state at every step (`tests/fixtures/m1-levels-1-2.json`).

- With the Spiker code set aside, the current code reproduces all four recordings step for step (`tests/m1-regression.test.mjs`).
- With it active, the same seed gives a different game. Two things the original Spiker code does reach levels without Spikers:
  1. it rolls one random number per idle lane on every step, on every level, even where the chance is zero, so enemies arrive at other moments for a given seed;
  2. in the last steps of the ride its shot test discards shots left behind the far end. They are no longer drawn or moved by then, and the next level clears them, so nothing visible or scored changes.
- Rules, counts, speeds and timers on levels 1 and 2 are unchanged. Item 1 means M1's random sequence was not the original's. For levels 1 to 10 M2A now draws random numbers in the source's order: checked in the source, the Fuseball and Pulsar code draws from this generator only when such enemies are owed or active, and the starfield and Fuseball wobble use the separate `FastRandom` generator. So later milestones should not shift levels 1 to 10 again.

## Kept on purpose although it looks odd
- A plasma bolt is drawn once more beyond the rim on the step it passes it (the original draws before it tests).
- Tankers that reach the rim give no points; the two Flippers appear on the rim at once.
- If all 20 Flipper places are taken when a Tanker splits, no Flippers appear then, but two more are owed and arrive later as stars.
- A Flipper born from a split starts with an angle that may be outside 0–119; its first rotation step normalises it. The original also reads its lane table outside the row at that moment; the lane is recomputed before anything uses it, so this is not reproduced.
- An explosion whose position falls outside the depth tables (a spike shot when the ride has already passed its top) is not shown; the original reads stray memory for its position.
- `SpikeUpdate`, the original's rotating redraw of one still spike per step, is not needed (still lines are redrawn from state every frame) and is left out.

## Uncertain
1. **Warning length.** `DoWatchSpikesMsg` waits on the tick counter (120 ticks), not on a step count. 41 steps is the nominal figure; the original could show it for 40 or 41.
2. **Source versus shipped binary** (carried from M1). `STTanker.c` (3 Jan 1993) and `STSpikes.c` (14 Dec 1992) predate the shipped build, which lowers the risk for this milestone, but the code was not compared instruction by instruction.
3. **Original in motion.** See "Original gameplay in motion" below.
4. Items 3–7 of the M1 list still stand (uninitialised ship position, mouse scale, message text height, flash length, star fallback path).

## Original gameplay in motion
The game was not run in an emulator. A study of recorded footage of the Macintosh original was started for this milestone; its results are recorded in this section when it is complete. Until then no behaviour here is claimed as checked against the original in motion.

## Not in this build
Fuseballs (level 11+), Pulsars and lane blanking (17+), Tankers carrying either (33+, 40+), sound, starfield intro, title, level select, high scores, practice counters, saves, demo, doomsday levels, floating scores, late-frame skipping, settings beyond mouse mode and sensitivity. Enemies that are not simulated do not count toward clearing a level.

## Tests (run 2026-12-14)
`node --test tests/*.test.mjs`: 81 tests, 81 pass with `ARASHI_UPSTREAM` set (80 pass, 1 skipped without it). `node tools/build.mjs --check`: dist matches sources.

| Issue #4 item | Where |
|---|---|
| Tanker split, rim, superzap, counts, lane rules | `tests/tanker.test.mjs` (8 tests) |
| Spike build-up and damage, Spiker cycle, plasma, scoring | `tests/spiker.test.mjs` (12 tests) |
| Fly-through hazards, warning, level replay after a spike death | `tests/spiker.test.mjs` |
| NaN tanker count at levels 1 / 17 / 33, binary `pow` and NaN rules | `tests/script.test.mjs` |
| Source-backed fixtures | `tests/fixtures/script-levels-1-10.json` (+ generator), `tests/fixtures/m1-levels-1-2.json` (+ generator) |
| Levels 1–2 replays unchanged where applicable | `tests/m1-regression.test.mjs` |
| Levels 3–10 roster and transitions | `tests/roster.test.mjs` (a test pilot plays 3 to 10; roster, spikes laid, warning, ride count and ride length checked per level; run twice for determinism) |
| M1 behaviour (player, shots, Flippers, flow, replay, input, build) | the M1 test files, all still passing |

Browser (`tests/browser-smoke.mjs`, extended with a level-5 run flown by a pilot inside the page through the real input layer):

| Browser | Result |
|---|---|
| Google Chrome 150.0.7871.125, headless | 34 checks passed, no console errors; pointer lock not granted headless, drag mode exercised |
| Firefox 148.0.2, headless | 32 checks passed, no console errors; pointer lock granted and used |

The level-5 part checks spikes laid at depth 104, a Tanker and Spikers with plasma appearing, the "Avoid Spikes" warning, the ride, and level 6 laying its own spikes. Screenshots: `docs/evidence/m2a/` (`staged-level7-all-enemies.png` is a staged scene with one of each enemy placed by hand; the others are from play).

Not done: no manual play, no Safari.
