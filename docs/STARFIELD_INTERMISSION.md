# Starfield between levels — separate fidelity task (issue #7)

Branch `feature/m2b-starfield-intermission`, stacked on `feature/m2b-fuseballs-pulsars`. Kept separate because it changes the number of steps before play on every level, which shifts the timing of everything that follows for a given seed.

## What the footage showed
Measured in M2A: between levels the original shows about 2.5 seconds of black and a starfield before the new field flies in. This build went straight from the ride to the fly-in (32 steps from ride end to play).

## What the source says
The starfield is not a separate screen. It is drawn while `CreateFit` (GridTest.c) builds the new field: every `StarStep()` feeds and moves the stars (VAStarfield.c `FeedStars`, `RideStars`) and calls `VAStep()`, so each one is a whole animation step. Counting them in source order for a field of *n* lanes:

| Part of CreateFit / MakeSpots | Steps (16 lanes) | Steps (15 lanes) |
|---|---|---|
| First pass over the shape | n = 16 | 15 |
| (star centre starts swinging to the new field's offset) | — | — |
| Second pass, building the outline | n = 16 | 15 |
| Lane selection tables (every 8th vertex) | 3 | 2 |
| Three more, "Superzapper Recharge" erased after the first | 3 | 3 |
| MakeSpots, depths 0, 32, 64, 96 | 4 | 4 |
| MakeSpots, centre tables: stars move but no new ones | 9 | 9 |
| **Starfield total** | **51** | **48** |
| Field rides in from distance 240, 8 per step (stars keep moving) | 30 | 30 |
| Field at distance 0, then the still field | 2 | 2 |
| **Ride end to play** | **83** | **80** |

Stars appear at the far distance 140 two per step (75 at most), move 5 closer per step and are drawn as spots in seven shades of the field colour: invisible when new, brightest when near. Their centre swings over 32 steps from the previous field's offset to the new one's.

> **Corrected in M3A (`feature/m3a-classic-shell`):** the centre-table loop of MakeSpots runs over depths −18 to 120 (`ZOOMDEPTH + 1` to `DEPTH`) and steps at every multiple of 16. That includes −16 (in C, `-16 & 15` is 0), so it is 9 steps, not 8. The missing step was found by replaying the demo recordings stored in the original application (docs/M3A_FIDELITY.md): with 8 steps every demo goes wrong at its first level change, with 9 they replay. The figures on this page are the corrected ones.

## What changed
- `src/core/game.mjs`: `starfieldPlan`, `openStars`, `feedStars`, `rideStars`, `safeSpot`; `stepIntro` runs the plan, then the existing ride. Stars use only the separate FastRandom generator, so the game's random sequence is unchanged; only the step count changes.
- "Superzapper Recharge" now shows during the starfield (36 steps on 16 lanes) and is gone before the field appears, as in the source and the footage. Before, it showed during the fly-in.
- Also on doomsday restarts, which rebuild the field the same way.
- No change to controls, rules, enemies or anything else.

## Against the footage (1.1.1, level 1 to 2, Play Different capture)
From the old field leaving the screen to the new ship:

| Phase | Footage | This build |
|---|---|---|
| Dark | 0.70 s | about 3 ride steps and the first faint, distant stars |
| Starfield | 2.20 s | 51 steps (the first few too dim to see) |
| Field flying in to the ship | 1.07 s | 32 steps |
| Total | 3.97 s | 86 steps |

The emulator capture runs at roughly 24 steps per second (calibrated from shot travel), so 86 steps is about 3.6 s there. The starfield and fly-in lengths agree; the remaining ~0.5 s is all in the dark opening. That may be time the original spends loading the level (evaluating the script with software floating point) outside its step clock, which a step-based port does not reproduce. **Not resolved**; no extra steps were invented for it.

## Effect on replays
- With the starfield set aside (a test subclass whose plan is empty), the M1 recordings (levels 1–2) and the M2A recordings (levels 1–10) still replay step for step.
- With it, every level starts 51 (or 48) steps later. The animation step counter decides which steps may fire and the Pulsar pulse phase, so for a given seed and input the game differs from M2B after the first level start. This is the intended consequence of matching the source.

## Uncertain
- The starting star centre for a new game: the original keeps it from whatever ran before (title and level select); here it starts at 0.
- The dark opening described above.

## Tests
`tests/starfield.test.mjs` (7 tests): step counts for 15 and 16 lanes, star feeding, movement and shades, separate generator, message timing, centre swing and carry-over, stars during the fly-in, doomsday restart. `tests/flow.test.mjs` checks the new intro length. Full suite: 123 tests, 123 pass with `ARASHI_UPSTREAM` set (122 + 1 skipped without).
