# M2B — Fuseballs, Pulsars and the remaining classic enemies (issue #7)

Branch `feature/m2b-fuseballs-pulsars`, based on `feature/input-direction-options` at ae2fe26 (M2A plus input options). Runnable build: `dist/index.html`; `?level=11`, `?level=17`, `?level=33`, `?level=40` and `?level=97` start where each addition first appears. The M1 build is still kept as `dist/m1-index.html`.

Controls, settings and tuning are exactly as in ae2fe26. This milestone adds enemies and level flow only.

**Every level now has its whole original enemy roster.** The only remaining gaps in play are presentation: the starfield between levels (handled separately, see the end), the score-to-beat display, sound, title, level select and high scores.

## Implemented from source
| Area | Original source | Where (`src/core/game.mjs` unless noted) |
|---|---|---|
| Fuseballs: wait as a white star; on arrival jump down the lane to depth 40 at 3⅛ units per step; then drift up and down at random and sideways across lanes in 256ths of a lane; jump again at random, more often in the ship's lane | `STFuseBalls.c` | `createNewBall`, `updateFuseBalls`, `fuseBallBrownian`, `fuseBallSideways` |
| Fuseball danger and vulnerability: deadly on the rim except within 8/256 of a lane edge; can be shot only in the middle half of a lane; any position for a superzap | `STFuseBalls.c` | `updateFuseBalls` |
| Fuseball points by depth of the kill: far third 750, middle third 500, near third 250 | `STFuseBalls.c` | `updateFuseBalls` |
| Near the end of a level Fuseballs stop sinking, settle on the rim and count as on the edge, so the level can end with them there | `STFuseBalls.c` ("(mz)" rules) | `fuseBallBrownian`, `updateFuseBalls` |
| Fuseball look: five arms of three segments in the five Fuseball colours, wobbling, spinning 2 angle units per step; bursts into 15 flying lines | `Shapes.c` DrawFuseBall, BlowFuseBall, UpdateFuseOff | `drawFuseBall`, `blowFuseBall`, `updateFuseOff` |
| Floating Fuseball scores: the points drawn where it died for 40 updates, not after a superzap; the original option, on by default in the shipped build | `STFloatingScores.c`, DFLT 128 | `addFLScore`, `updateFloatingScores`, `options.showFuseScores` |
| Pulsars: wait as a star, grow on the far rim, climb and rotate; unlike Flippers they stop on every vertex they reach and charge there | `STPulsar.c` | `createNewPulsar`, `updateActivePulsar`, `pulsarToVertex`, `updatePulsars` |
| Pulsar charge: only nearer than depth 96; deadly in its lane while the counter is between ¾ and 3⁄10 of `PulsarTime`; a "nervous" Pulsar drops the charge early when the pulse is near full | `STPulsar.c` | `updateActivePulsar` |
| Pulsar on the rim marks its vertex, so crossing it is fatal; flipping onto a new lane on the rim marks that lane | `STPulsar.c` | `updateActivePulsar`, `pulsarSegSkip` |
| Pulse: drawn flatter and fuller over a 32-step cycle shared by all Pulsars; charge sound each cycle | `STPulsar.c` DrawPulsar, UpdatePulsars | `drawPulsar`, `updatePulsars` |
| Lane blanking: the near-rim edge of a lane a Pulsar is charging disappears until it stops | `STPlayer.c` UpdateEdgeLines | `updateEdgeLines`, `staticScene` |
| Pulsar destroyed: 200 points; it spins away getting flatter for 10 steps | `STPulsar.c`, `STCrack.c` | `updateActivePulsar`, `updateCracks` |
| Ship lost to a Pulsar (splits in two and bursts) or to a Fuseball (two bursts) | `STPlayer.c` PlayerCapture | `playerCapture` |
| Fuseball Tankers (level 33+) split into two Fuseballs a quarter in from each edge of their lane, drifting apart; Pulsar Tankers (40+) into two Pulsars on the lane's edges | `STTanker.c`, CreateSplitFuseBalls, CreateSplitPulsars | `updateActiveTanker`, `createSplitFuseBalls`, `createSplitPulsars` |
| Doomsday levels (97+): the field is drawn at random; a ship lost restarts the whole level on a new random field, keeping the superzappers left | `STResource.c` STLoadLevel, `GameLoop.c` DoomsdayDeath | `doomsdayField`, `doomsdayRestart`, `afterDeath` |
| Update order: stars, ship (with lane blanking), Fuseballs, Pulsars, Flippers, shots, Spikers, Tankers, debris, floating scores | `STInterface.c` STUpdate | `stUpdate` |
| Level values: all Fuseball and Pulsar variables from the script; the level is cleared when everything owed is gone or on the rim (Flippers + Fuseballs + Pulsars + all Tankers) | `STResource.c`, TEXT 2128/2129 | `src/core/level.mjs` |

## Where each enemy first appears (from the script, checked two ways)
`tests/fixtures/script-levels-11-48.json` holds levels 11 to 48 and 96 to 98 worked out with plain arithmetic from the script formulas, without the parser. The parser gives the same values for every row.

| Enemy | First level | Notes |
|---|---|---|
| Flipper Tankers | 3 | none on 1, 17, 33, 49, 65, 81 (the minus-infinity `pow` case, M2A) |
| Spikers | 5 | spikes laid from level 4 |
| Fuseballs | 11 | 2 on levels 11 to 16, **none on 17 and 18**, then (Level ÷ 3)^0.7 up to 6 from level 19 |
| Pulsars | 17 | 5 on 17, rising to 12 |
| Fuseball Tankers | 33 | |
| Pulsar Tankers | 40 | |
| Doomsday levels | 97 | random field |

Sample rows (full table in the fixture):

| Level | Flippers | Fuseballs | Pulsars | Flipper / Fuseball / Pulsar Tankers | Total owed |
|---|---|---|---|---|---|
| 11 | 8 | 2 | 0 | 4 / 0 / 0 | 14 |
| 17 | 4 | 0 | 5 | 0 / 0 / 0 | 9 |
| 19 | 4 | 3 | 6 | 1 / 0 / 0 | 14 |
| 33 | 5 | 5 | 7 | 0 / 2 / 0 | 19 |
| 40 | 8 | 6 | 9 | 2 / 1 / 3 | 29 |
| 96 | 16 | 6 | 12 | 5 / 2 / 4 | 45 |
| 97 | 12 | 6 | 12 | 0 / 1 / 2 | 33 |

## Kept on purpose although they look odd
- **A Fuseball resting at the very bottom scores only 250.** The depth bands are "≥ 80 and < 120", "≥ 40 and < 80" and "everything else", so depth exactly 120 falls into the near-third score. The 1.1.1 footage shows exactly this (below).
- **Floating scores can get stuck.** The original update loop runs from the first slot up to `(count + start) mod 20`. Once the start index reaches 19 within one life the bound is lower than the start, so that score and any later ones in the same life never expire and stay on screen, across levels, until the game ends. Kept as written.
- **Doomsday restart uses the next level's values.** On a lost ship the original reloads the level from `ThisLevel.lvNext`, which already points one level on, then puts the level number back. So the restarted level 97 has level 98's roster under the number 97.
- **A Fuseball that arrives at the last star position of an open field** sits one lane past the last for its first jump (the original would read beyond its tables there, but with no offset across the lane the far edge is never used). It returns to the field on its first sideways move.
- **Fuseballs hit by the weak (second) superzap** need not be in the middle of the lane: any Fuseball is tested while a zap is in force, and the first one tested takes it. Fuseballs are tested before Pulsars, Flippers and Tankers.
- **Lane blanking lags one step**: the edge disappears on the step after the charge becomes deadly, because the ship's update reads what the enemies marked on the previous step.

## Random numbers
- **Levels 1 to 10 are unchanged step for step.** Four games recorded from the M2A code (ae2fe26) replay identically, including the two that end by loading level 11 (`tests/m2a-regression.test.mjs`). The Fuseball and Pulsar code draws from the game generator only when such enemies are owed or active.
- From level 11 the new code draws in the source's order: one draw per active Fuseball per step, one more when it jumps, one per spawn check, one per new Pulsar for its spin direction, and one per doomsday field.
- The Fuseball wobble uses the separate `FastRandom` generator (QuickDraw's seed), as in the original, so it cannot change the game. The original seeds it from the clock at start-up; here it follows the game seed so replays stay exact.

## Uncertain
1. **Source versus shipped binary** (carried over). `STFuseBalls.c` is dated 1 June 1993 and `STPulsar.c` 13 January 1994, both before the shipped 1 Sep 1994 build. Not compared instruction by instruction.
2. **16-bit arithmetic.** The original uses 16-bit `int`. The values checked here (Fuseball position across a lane: at most about 82 pixels × 255) stay in range, so plain JavaScript arithmetic gives the same results. Not every expression was checked for overflow.
3. **Pulsars in motion.** The available footage of 1.1.1 covers levels 1 to 16, so Pulsar timing could not be compared with the original.
4. **Doomsday levels in motion** were not seen in any footage.

## Original gameplay in motion
Checked against the Play Different capture of Arashi 1.1.1 (youtube.com/watch?v=fH8aqglxEbQ, see docs/M2A_FIDELITY.md for the source list), level 13, around 5:00:
- Two Fuseballs destroyed at the far end of the field each added 250 to the score (32937 → 33191 together with spike hits, then 33198 → 33448), and a small "250" appeared in the field where each died. This matches the far-end scoring rule and the floating score above.
- Fuseballs look like multi-coloured wobbling stars, as drawn here.
- The score-to-beat display in the top right ("7- ANDRE 33352") is visible there; it is still missing here.

## Not in this build
Starfield between levels (separate branch, below), score-to-beat display, sound, title, level select, high scores, practice counters, saved games, demo playback. Settings beyond mouse mode, sensitivity and reversed keys (the original "Show Fuseball Scores" option exists in the code but has no switch on the page yet).

## Tests (run 2026-12-14)
`node --test tests/*.test.mjs`: 116 tests, 116 pass with `ARASHI_UPSTREAM` set (115 pass and 1 skipped without it). `node tools/build.mjs --check`: dist matches sources.

| Issue #7 item | Where |
|---|---|
| Spawn, movement, attack, vulnerability, collisions, edge cases, scoring, zap: Fuseballs | `tests/fuseball.test.mjs` (12 tests) |
| Same for Pulsars, including lane blanking and the charge window | `tests/pulsar.test.mjs` (11 tests) |
| Split variants | Fuseball and Pulsar Tanker tests in those files; `tests/later-levels.test.mjs` plays levels 33 and 40 until each Tanker type splits |
| Exact introductions | `tests/later-levels.test.mjs`: parser against the hand-worked table for 41 levels; first appearance of every enemy scanned over levels 1 to 96 |
| Level transitions | `tests/later-levels.test.mjs`: levels 11 to 20 played through in order; doomsday restart and game over |
| Seeded replays and regression at earlier levels | `tests/m2a-regression.test.mjs` (levels 1 to 10 against M2A), `tests/m1-regression.test.mjs` (levels 1 and 2 against M1), deterministic play-throughs |
| Earlier behaviour | all M1 and M2A test files, still passing |

Browser (`tests/browser-smoke.mjs`, extended with levels 11, 17 and 33 flown by a pilot inside the page):

| Browser | Result |
|---|---|
| Google Chrome 150.0.7871.125, headless | 43 checks passed, no console errors; pointer lock not granted headless |
| Firefox 148.0.2, headless | 41 checks passed, no console errors; pointer lock used |

Screenshots: `docs/evidence/m2b/` (`staged-level40-new-enemies.png` is staged with one of each new enemy placed by hand; the others are from play). No manual play, no Safari.

## The starfield between levels
Issue #7 asks for the missing inter-level starfield as a separate fidelity task. The source explains the 2.5-second gap measured in the footage: `CreateFit` animates a starfield for about 51 steps (corrected from 50 in M3A) while it builds the new field, before the field flies in. It is implemented on its own stacked branch (`feature/m2b-starfield-intermission`, docs/STARFIELD_INTERMISSION.md) because it changes step timing on every level.
