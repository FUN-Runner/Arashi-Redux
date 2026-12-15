# M3A — Classic shell: title, level select, high scores, Arcade and Practice (issue #10)

Branch `feature/m3a-classic-shell`, based on `feature/m2b-starfield-intermission` at 6d1a13f. Runnable build: `dist/index.html` (single file, no requests). Controls, defaults and tuning are as in 6d1a13f; the only new options are the original Arcade/Practice choice and the original "Show Fuseball Scores" switch.

Opening the page now runs the original program flow: title loop (lightning, logo, demo game, text pages, top 10) → level select → game → game over (score table, name entry) → title. `?level=N` and `?seed=N` are still available for review. They are marked as review starts on screen, go straight into the game, and never write a score table, a saved game or Arcade progress.

## Implemented from source
| Area | Original source | Where |
|---|---|---|
| Title loop: erase, lightning with background flash, logo sweep, delay, second lightning, demo game, zoom box, four text pages (double-struck red), zoom to the top-10 page with fireworks, then again | `Flashmain.c` MainTitle stages 0–16, `RectZoom.c`, `Highmain.c` | `src/shell/title.mjs` |
| Title logo: the original picture PICT 131, drawn as QuickDraw would hand its polygons to the program; horizontal sweep, 7 "sizzling" steps then 101 solid per segment | `NewTitleEffect.c` titlemain, ConvertToPolys, ScalePolyThingToRect | `src/shell/logo.mjs` |
| Lightning and fractal lines | `Flashmain.c`, `VAFractalLine.c` (jitter table indexed by the high byte of a 16-bit jitter point) | `src/shell/vector.mjs` `Fractals` |
| Fireworks | `VAExplode.c` | `src/shell/vector.mjs` `Explosions` |
| Text pages TEXT 128–131 and the high-score header (TEXT 132 Arcade, 136 Practice) | resources | `src/data/arashi-data.json` `texts` |
| Demo game in the title: one of MYGA 128–131 (levels 16, 18, 20, 22), played back move by move; credits STR 129–131 drawn at moves 64, 192 and 320; any start input ends it | `GameLoop.c` (PlaybackPlay), `STPlayer.c` playback, `TextStuff` | `src/core/game.mjs` `playback`, `title.mjs` |
| Level select: slot 0 is the saved game (score shown instead of the start bonus, saved-game colour); then every level the script allows for the mode; mouse slides the row, it glides and stops at the ends; box, start bonus, "Level number", the scrolling copyright ticker; 6 ticks per step | `STLevelSelect.c` CreateStable, DoLevelSelect, DrawLevelPresentation | `src/shell/levelselect.mjs` |
| Arcade list: odd levels from 1 up to the highest level completed in the previous game, never below 9; the last one is dropped if it is past that limit | `STLevelSelect.c` CreateStable, `GameLoop.c` highestLastLevel | `levelselect.mjs` `createStable` |
| Practice list: every level the script marks as a Practice start, up to 95 | `STLevelSelect.c`, TEXT 2128 `iAllowPracticeRestart` | same |
| Start bonus per level from the script; level-select data without starting a game | `STResource.c` STLoadForSelect | `src/core/level.mjs` `loadForSelect` |
| Saved games: Save Game only while playing; a saved game resumes on its level with its score, ships, extra-ship threshold, flags and (doomsday) superzappers; one per mode (SVGM 128 Arcade, 129 Practice) | `loadsave.c`, `GamePause.c`, `GameLoop.c` | `game.mjs` `saveRecord`, constructor `savedGame`; `src/app/main.mjs` |
| End game: quitting ends at once, without the fly-out | `GameLoop.c` (HeroQuit) | `game.mjs` `quit` |
| Score to beat: appears once the score passes entry 50, climbs the table, "HI-SCORE" above the top | `GameLoop.c` IncreaseScore | `game.mjs` `increaseScore`, `scoreToBeatScene` |
| Practice counters: enemies left and enemies on the edge, top right | `GameLoop.c` | `game.mjs` `counters` |
| Game over: the game-over logo (PICT 133) swept vertically; ranking (a score must be strictly greater than an entry to beat it); congratulations for the top 10 (TEXT 1000 Arcade, 1010 Practice) or places 11–50 (1001, 1011); scrolling table; letter ring "@" to "]" for six initials; or "better luck" (TEXT 133) with the padded score and 60 steps of fireworks | `Highscores.c` Highscores, Ranking, WriteCongrats, WriteCongrats2, WriteNoCongrats, ScrollScores, GetInitials | `src/shell/gameover.mjs` |
| Separate Arcade and Practice tables of 50, shipped contents as defaults (SCOR 128, 129); entry 0 is never shown | resources, `Highscores.c` | `src/shell/records.mjs` |
| Arcade/Practice choice and Show Fuseball Scores | `PlayOptions.c` (restart 0/1, showfscores), DFLT 128 | page options, `records.mjs` settings |

Every new module names its original source files in its header.

## The demos: evidence that the simulation matches the shipped game
The original application stores eight recorded games (MYGA 128–135: seed, frame counter, move count, level, then one byte per move). Four of them run in the title loop. Replaying them was the strongest test of the port so far:

- **Footage match.** On a real iMac running 1.1.1 (youtube.com/watch?v=xad6Rw97igo, about 1:34–1:53) the level 18 demo scores 150, 350, 500, 700, 850, 1000, 1600, 1800, flies through, and arrives on level 19 with 39 500. This port replays MYGA 129 to exactly that sequence, flying through at step 405, with the same relative timing at 20 steps a second. This checks the random generator, level script, Flippers, Tankers, Spikers, Fuseballs, Pulsars, shots, scoring and the level transition together. `tests/demo.test.mjs`.
- **A starfield fix came out of it.** With the M2B starfield every demo went wrong at its first level change. The centre-table loop of MakeSpots takes 9 steps, not 8 (docs/STARFIELD_INTERMISSION.md has the correction). With that fixed the demos replay. A level now starts 51 steps after the ride instead of 50 (48 instead of 47 on 15 lanes).
- **The demos were recorded under 1.1 rules.** The 1.1.1 level script adds two lines that set the shot power to 3 (it was 4). The prescript of the Arashi 1.1 application is byte-for-byte the 1.1.1 one without those two lines; this was checked against a copy of the 1.1 application, which is not stored in the repository. Replayed under 1.1 rules, the demos for levels 18, 20 and 22 survive all 400 recorded moves. The level 12 demo (396 moves) loses its ship on exactly its last move, which explains why it is shorter. Under 1.1.1 rules, which is what the shipped game and the footage use, they play out differently. The title therefore plays them under 1.1.1 rules, as the real 1.1.1 did.
- **Unresolved:** under 1.1 rules the level 14 demo (MYGA 135) loses its ship at move 69, to a Tanker's plasma. The level 24 demo (MYGA 132) loses its ship at move 377, to a Fuseball on the rim. Both probably come from other 1.1 → 1.1.1 changes (the "(mz)" Fuseball and plasma rules), and there is no 1.1 source to confirm it. Neither demo is played in the title (only 128–131 are).

## Storage
- `localStorage`, versioned keys: `arashi-redux.settings.v2` (mouse mode, sensitivity, reversed keys, mode, Show Fuseball Scores) and `arashi-redux.records.v1` (both score tables, both saved games).
- The M2A settings key `arashi-redux.controls.v1` is migrated into v2 and then removed.
- Each part is validated on its own: a table must have 51 entries, each a whole score and a name of up to six characters; a saved game must have its level, score, ships and other values in range. A bad part falls back to the shipped default and the good parts are kept. Text that cannot be parsed is kept under `<key>.corrupt` for inspection. A browser that refuses storage still runs, using memory only, and the page says scores could not be stored.
- Nothing is sent anywhere; no dependencies were added.
- Review starts and demo games never write tables, saved games or Arcade progress (tested in the browser and in `tests/session.test.mjs`).

## Kept on purpose although they look odd
- **The level select's labels are misplaced in the original.** The start bonus (or saved score) is drawn below "Level number", and the level number sits under the big box. Kept as drawn.
- **Arcade progress is not stored.** In the original, `highestLastLevel` is a static variable: it lasts until the program quits and is not saved to disk. Here it lasts until the page is reloaded. Arcade therefore starts with levels up to 9 on every visit.
- **A saved game is not used up.** Loading it does not clear it; it stays in slot 0 until the next Save Game, as in the source.
- **"*" is blank in the ticker.** The segment font has no glyph for it.
- **Ties go below.** A score equal to an entry does not beat it.

## Browser adaptations (not in the original)
- **Keys.** The arrow keys and A/D move the level select one level per press, and so does the mouse wheel. Any other key starts, Q or Return goes back. Escape pauses: Escape is the approved pause key, where the original level select uses it to go back.
- **Name entry.** Typing, deleting with any control key and finishing with Return are original (`Highscores.c` GetInitials). The adaptations: typed letters are upper-cased (the original stores the character as typed), and the wheel also turns the ring. *(Corrected in M3B; this line first listed typing itself as an addition.)*
- **Buttons.** Save game and End game appear on the pause panel. The original reached them from its pause dialog, which has more options.
- **Title quit.** Quitting the title (Q) returns to the start panel. The original went back to its Options dialog.
- **Background time.** The original's frame-rate waits are replaced by the variable-tick clock: title and game 3 ticks per step, level select 6, score scrolling `del + 2` ticks.

## Uncertain rules (chosen, documented, open to correction)
- **First letter of the ring.** The original starts the ring from an uninitialised variable. Here it starts on "I", so the ring settles on "A".
- **Which demo plays.** The original picks the demo from `TickCount() & 7`. Here it comes from the title's own seeded generator, so a given seed always picks the same demo.
- **QuickDraw `Random`** for the lightning and fireworks is taken to use the same generator as VARandom (they share the Park–Miller algorithm). Only appearance depends on it.
- **Score scroll timing.** The scroll uses `del + 2` ticks per step. Leftover pixels from the original's partial-scroll copy are not modelled.
- **Doomsday field of a saved game.** The saved-game "doomsday" field is restored from the script's level cycle.
- **Score to beat during pause.** The original erased the screen buffer when pausing; the browser pause panel covers it instead.

## Not in this build (gaps)
- **Sound.** None; there are no audio imports.
- **Options dialogs.** The original's help pictures ("More Info") and its key remapping, monochrome, vertical-screen and sound options are not built. The browser options page has mode, Show Fuseball Scores and the earlier controls.
- **Demos 132 and 135** do not replay as recorded under any rules found (above). They are not used.
- **The dark opening before the starfield** (about 0.5 s in footage) is still unexplained (docs/STARFIELD_INTERMISSION.md).
- **Parity claims stop at the evidence.** The title, level select and score screens were translated from source and checked against the shipped resources. Footage was only used for the demo comparison. Screen layouts were not compared pixel for pixel against a running 1.1.1.

## Licensing
All new code is GPL-2.0-only translations of the MIT-licensed 1.1.1 sources named above. The new data — TEXT 128–134, 136, 1000, 1001, 1010 and 1011; STR 129–131; SCOR 128–129; SVGM 128–129; MYGA 128–135; PICT 131 and 133 polygons — is taken from `STORM.rsrc` at the pinned upstream revision by `tools/extract-game-data.mjs` (THIRD_PARTY.md). Footage was viewed for research only and nothing from it is stored. No Atari names, logos or artwork are used: the title is the original Arashi picture.

## Tests (run 2026-12-15)
`node --test tests/*.test.mjs` with `ARASHI_UPSTREAM` set: **159 tests, 159 pass**. `node tools/build.mjs --check`: dist matches the sources.

| Issue #10 item | Where |
|---|---|
| Title and menu state | `tests/title.test.mjs` (9): logo segment counts, stage order, determinism, demo choice and skipping, text pages, top-10 page per mode, the delay after a game, start/quit, logo sweep phases |
| Level selection, boundaries and start bonuses | `tests/levelselect.test.mjs` (6): Arcade list and the never-below-9 rule, Practice to 95, saved-game slot, sliding/gliding/ends, choose and cancel, display |
| Practice vs Arcade | `tests/levelselect.test.mjs`, `tests/session.test.mjs` (counters only in Practice; Arcade progress), separate tables in `tests/scores.test.mjs` |
| Score ranking, ties, entry | `tests/scores.test.mjs` (6): strictly-greater ranking and ties, top-10 and 11–50 messages, no-place page, letter ring, skipping |
| Storage migration and corrupt data | `tests/records.test.mjs` (5): defaults, per-part validation, v1 → v2 settings migration, `.corrupt` copy, refusing store |
| Saved games, quit, score to beat | `tests/session.test.mjs` (6) |
| Deterministic replay | `tests/demo.test.mjs` (4): the footage-matched demo, credits, determinism, 1.1 rules |
| Existing gameplay | all earlier test files unchanged in intent; starfield and flow tests updated for the 51-step starfield |
| Pause and focus, standalone build | `tests/browser-smoke.mjs` (below), `node tools/build.mjs --check` |

Browser (`tests/browser-smoke.mjs`, headless). The new part plays the whole Classic flow: title → level select (two arrow presses) → level 3 → pause → Save game at score 1234 → score raised to 45 000 → End game → initials "ABC" + Enter → table and saved game stored → reload keeps them → slot 0 resumes level 3 with score 1234 → corrupt storage falls back to defaults with a `.corrupt` copy → Practice lists levels to 95 and shows the counters. The review start checks from earlier milestones still run.

| Browser | Result |
|---|---|
| Google Chrome 150.0.7871.125 | 58 checks passed, no console problems; pointer lock not granted headless (drag mode exercised) |
| Firefox 148.0.2 | 56 checks passed, no console problems; pointer lock granted |

Screenshots: `docs/evidence/m3a/` — `title-1` to `title-5` (lightning, logo sweep, demo with credits, text page, top-10 page; Chrome) and the flow screens `21` to `25` from both browsers. No manual play; no Safari.

## For owner assessment
1. The title loop as a whole: pacing, the lightning flash, the logo sweep, the demo.
2. The level select feel: mouse sliding and gliding, and the arrow/wheel additions.
3. Name entry: the original letter ring and typing.
4. Whether Arcade progress should be stored between visits. The original keeps it only until the program quits; storing it would be a new rule.
