# M4B — Suspended runs (issue #18)

Branch `feature/m4b-suspend-resume`, based on `feature/m4a-input-progression` at 5e83453. Builds: `dist/index.html` (the game) and `dist/visual-lab.html` (unchanged).

Shell and storage only. Unchanged:
- gameplay assets, levels, physics, rules, scoring and timing;
- the original Save Game, its slots and its storage;
- controls, settings defaults, progress, score tables, and the render and audio defaults.

Settings stay at version 6. No migration was needed.

## Using it
1. **Suspend.** During a game, pause (P, Escape, a button, or Start on a gamepad) and select **Suspend run**.
   - The run is checked and stored, and the page returns to the options.
   - The options show it under **Game → Suspended runs**, for example "Arcade, level 7, score 12340, ships 2, suspended 2026-12-15 21:04".
2. **Resume.** Later, even after closing the browser, select **Resume suspended run** on that line.
   - The run is rebuilt and checked, then shown **paused** with "Suspended run restored…".
   - Nothing moves until you select Resume.
   - The run has now left storage. To keep it again, suspend it again.
3. **Discard…** removes a stored run, after a confirmation.

**Slots:**
- There is one slot per mode, Arcade and Practice, as the PMO proposed. They are separate from each other and from Save Game.
- Suspending this run again replaces its own slot without asking. Replacing a different stored run asks first (focus on Cancel).
- Resuming a Practice run switches the Mode setting to Practice.

**When Suspend run is not available**, the button is disabled and the reason is shown under it:
- review starts (`?level`, `?seed`);
- a game that has ended or is ending (the last ship lost, flying out);
- a browser that keeps no data for the page.

## How it works: deterministic reconstruction
Two options were audited:
- **Copying the game's internal state.** The game objects hold references into the level script and shape data, and no complete restore exists. A hand-written serialiser would have to track every future change to the rules.
- **Rebuilding from how the run started and its inputs.** The game is fully decided by its start and the input of every step (the replay log in `src/app/main.mjs`, tested in `tests/replay.test.mjs`).

The second was chosen (`src/shell/suspend.mjs`).

**What the record holds:**
- **How the game started:**
  - the seed, the start level, the saved game it began from (if any) and the mode;
  - the options, and the score table the game was given (it shows the score to beat, so a high score entered later cannot change the resumed game).
- **What happened since:**
  - every mouse-mode or sensitivity change, with its step;
  - every step's input, run-length coded.
- **About the run:** the run's identity, start level, whether it began from a saved game, and the assisted (autofire) flag.
- **A check:** a 64-bit hash of the full game state (`Game.snapshot()` plus the display list) at the moment of suspension, a fingerprint of the game data, and a short summary for the list.

**Checked twice:**
- **Before storing.** A fresh game is rebuilt from the exact JSON about to be stored and must match the live game's hash. Only then is the record written, read back and compared. Only after that does the page leave the game.
- **On resume.** The record is validated, the game is rebuilt in slices of 4000 steps with progress shown, and the result must match the stored hash and summary. Otherwise the run is refused and kept.

**Preserved:**
- random generator state, all game state, step counters and pending transitions (an intro, a fly-through, the spike message, a ship lost), because they are recomputed exactly;
- the run's identity, start, steps and assisted flag;
- option changes made during the run.

**Not carried over:**
- **Sound and display:** old sounds (the rebuild never reaches the audio engine) and display effects.
- **Input:** queued or held input. Keys, mouse buttons and the gamepad are cleared, and anything still held on the pad is ignored until released.
- **Time:** the time spent away. The run resumes paused, and the step clock starts fresh, so no time is owed.
- **Settings:** after a resume, the current mouse settings apply from that step on, recorded like any mid-game change.

**Size and speed** (measured in Node):
- **Size:** 30 minutes of mouse play that changes every step is about 0.5 M characters; 30 minutes of key play about 0.07 M.
- **Speed:** rebuilding takes about 0.02 ms per step, about 1 s for an hour of play.
- **Storage limit:** browsers allow roughly 5 M characters per site, shared with everything else. If a write is refused, nothing is lost and the game stays paused.

## Persistence semantics
- **Keys.** `arashi-redux.suspend.v1.arcade` and `arashi-redux.suspend.v1.practice`. Writing or removing them never touches `settings.v6`, `records.v1` (scores and original saved games) or `progress.v1`; a test checks this.
- **Versioned and validated.** The record has `format: 1`, a mode that must match its key and its start, and a fingerprint of the game data.
  - Unreadable text, another format, the wrong mode, damage, or a different game data build are each reported in the list in plain words.
  - Such a run cannot be resumed. It is **kept** until it is discarded or replaced, and is never removed silently.
- **A run is resumed once.** On a successful rebuild, the stored record is removed before play continues, and only if it is still exactly the text that was read. The run then lives only in the page.
  - Ending it (game over, End game, Restart) counts it once in the statistics and the score table, exactly as an uninterrupted game.
  - Closing the page during a resumed run loses it, as with any game in progress. A finished or abandoned run can never come back.
- **Failures keep the previous state:**
  - A refused or unverifiable write leaves the old stored run as it was, and keeps the game paused.
  - A failed restore keeps the record.
  - Cancel on a confirmation changes nothing.
- **Isolation:**
  - Suspending is not ending, so it adds no statistics or scores.
  - Progress keeps its own rules from M4A: Arcade levels completed are written as they happen; Practice never unlocks Arcade starts.
  - Review starts can neither suspend nor resume, and title demos are never games in the page.

### Several tabs
`localStorage` has no atomic read-modify-write.

**What is guaranteed:**
- **Suspend and resume go through a Web Lock** (`navigator.locks`, name `arashi-redux.suspend`). Browsers that have it serialise these operations across tabs and windows of the same profile. Current Chrome and Firefox both have it, including on `file:` pages; the browser tests report it.
  - Two tabs pressing Resume together: exactly one gets the run; the other says there is no suspended run. A browser test does this.
- **Without Web Locks** (older browsers), resuming still removes the record only if it is unchanged since it was read.
  - That narrows the race to the moment between reading and removing. It does not close it.
- **Suspending checks that the slot is still what it was** when the question was asked. If another tab changed it, nothing is written.
- **Lists in other tabs update** through the `storage` event.

**Not guaranteed:**
- Two tabs playing different runs can each suspend into the same slot one after the other. The later one replaces the earlier, after its own confirmation.
- Progress and statistics writes (M4A) are not under the lock; they re-read the stored record before each change.

## Settings window (owner request during M4B)
The options window now uses the whole browser window, and its sections flow into as many columns as fit. A long section continues into the next column with its border.

To make it fit:
- "How to play" (the help list and the spinner note) opens on click;
- three long hints were shortened;
- spacing was tightened.

**Measured without scrolling:**

| Window | Result |
|---|---|
| 1440×900 and larger | fits with no scrolling |
| 1366×768 | scrolls about 140 px |
| 1280×800 | scrolls about 180 px |
| narrow screens | scroll, with every control inside the window |

On screens 30rem wide or less, the window fills the screen and the key table fits. Before, the window was confined to the 4:3 game area.

Settings, labels, their order and keyboard order are unchanged.

## Tests
- **Node:** `tests/m4b.test.mjs` (8 tests).
  - **Input log:** coding round trip; malformed logs refused.
  - **Rebuild at representative moments:** intro, play, spike message, fly-through, the wait after it, a later level, after a ship was lost, after the superzapper.
    - Mouse-mode and sensitivity changes happen during these runs.
    - Each is rebuilt from the stored JSON to an identical state, then continued 300 steps step for step against an uninterrupted replay.
  - **How a run started:** saved-game starts, Practice, assisted runs, and the score table travelling with the run.
  - **Refusals:**
    - Suspend refused for review starts, ended or ending games, incomplete records and storage that does not persist.
    - Records refused, never thrown on:
      - **badly formed:** unreadable, another format, wrong mode, mode mismatch, bad start, identity, step count, log or option changes, run details, summary or check;
      - **wrong but well formed:** different data, a changed input, seed or summary, or dropped option changes (caught by the rebuild).
  - **Storage:**
    - each mode has its own key;
    - verified writes; a refused or lost write keeps the old record;
    - guarded removal, and a second removal finds nothing;
    - unreadable text is kept; other keys are untouched.
  - **Rebuild:** proceeds in slices; a long held-key log stays small.
- **M4A and earlier:** unchanged and passing.
- **Browser** (`tests/browser-smoke.mjs`, M4B section, 37 checks):
  - **Suspending:**
    - the pause menu offers Suspend run, while a game with an option change and autofire switched on is running;
    - the stored record matches the live run;
    - scores, saved games and progress are untouched; statistics do not count the run;
    - after a reload, nothing resumes by itself.
  - **Resuming:**
    - Tab reaches Resume suspended run, and it restores the identical state hash;
    - the record leaves storage;
    - identity, steps, assisted flag and option changes are kept;
    - nothing is held, and no sound is replayed;
    - while paused, no time passes; after Resume, no catch-up;
    - a pad button held through the restore is ignored;
    - ending the run counts it once, and it is never listed again.
  - **Confirmations and failures:**
    - replacing asks first; Cancel keeps both;
    - a write refused by storage keeps the old run and the game;
    - two tabs resuming at once: exactly one wins.
  - **Records that cannot be resumed:** wrong rebuild, another version, wrong mode or unreadable text are reported and kept; Discard asks and removes.
  - **Review starts:** cannot resume or suspend, and give the reason.
  - **Practice:** has its own slot, and resuming it switches the mode.
  - **Narrow screens (390 px):** every control fits.

Screenshots in `docs/evidence/m4b/`:
- `50-pause-suspend`: the pause menu;
- `51-suspended-list`: the options with a stored run;
- `52-run-restored`: a restored run, paused;
- `53-narrow-suspended-list`: a narrow screen;

each for Chrome and Firefox.

Results: at the bottom of this file.

## Limitations
- **Real devices.** Not tested by hand, on real gamepads, spinners or trackballs, on Safari, or with a screen reader. Mobile is checked only as a narrow window in desktop Chrome and Firefox. "Several tabs" was tested with two windows of one automated browser profile.
- **Mid-run resilience.** A resumed run is not stored until it is suspended again. There is no background autosave. A separate, opt-in autosave could be added on the same record format; it is not proposed until the manual flow has been tried.
- **New builds.** A record made by a build whose rules or data differ cannot be resumed after an update. The record is kept and the reason shown.

## Results (2026-12-15)
- `node --test tests/*.test.mjs` with `ARASHI_UPSTREAM` set: **227 tests, 227 pass** (219 at 5e83453, plus 8 in `tests/m4b.test.mjs`).
- `node tools/build.mjs --check`: both pages match the sources.
- Google Chrome 150.0.7871.125: **192 checks passed** (155 at 5e83453, plus 37). Web Locks available; auto-resume exercised; no console problems.
- Firefox 148.0.2: **190 checks passed** (153 at 5e83453, plus 37). Web Locks available; auto-resume exercised; no console problems.
- The new settings window is also in `docs/evidence/m4b/*-40-settings-window.png`.
