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
- **Check values:** the state check (of the full game state, `Game.snapshot()` plus the display list, at the moment of suspension), a fingerprint of the game data, a short summary for the list (level, score, ships, phase), and a checksum of the whole record (`sum`).

**Check values: exact format** (format 2, after the PMO review of 923d994; format 1 records from the first review build are refused as "another version"):
- **Function:** 64-bit FNV-1a, with offset basis `0xcbf29ce484222325` and prime `0x100000001b3`.
  - **Input:** the UTF-8 bytes of a text, hashed one byte at a time: xor the byte in, then multiply modulo 2^64.
  - **Output:** 16 lowercase hex digits.
  - **Tested against:** the published values for "", "a" and "foobar".
  - **Why it keeps early differences:** each byte step is one-to-one, so texts that differ early and share a long identical tail still give different values. A test does this with 256 different first characters and a 200 kB shared tail.
- **What each value covers:**
  - **`check`:** `JSON.stringify(game.snapshot()) + "|" + JSON.stringify(game.dl)`.
  - **`dataHash`:** `JSON.stringify(data)`.
  - **`sum`:** `JSON.stringify` of the record without `sum`, which is always the last field.
- **Purpose:** these notice accidental damage, a different state or another build. They are **not** a security measure: anyone can edit and re-seal a record.
- **Bookkeeping must agree with how the run started:**
  - start level and saved flag against the start;
  - the assisted flag against the autofire setting recorded with it;
  - the phase must be one that can be suspended.
  - After the rebuild, level, score, ships and phase must match the rebuilt game.

**Checked twice:**
- **Before storing.** A fresh game is rebuilt from the exact JSON about to be stored and must match the live game's state check. Only then is the record written and read back (commit states below). Only a confirmed write leaves the game.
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
- **Storage limit:** browsers allow roughly 5 M characters per site, shared with everything else. If a write is refused, the stored runs are confirmed unchanged and the game stays paused.

## Persistence semantics
- **Keys.** `arashi-redux.suspend.v1.arcade` and `arashi-redux.suspend.v1.practice`. Writing or removing them never touches `settings.v6`, `records.v1` (scores and original saved games) or `progress.v1`; a test checks this.
- **Versioned and validated.** The record has `format: 2`, a checksum, a mode that must match its key and its start, and a fingerprint of the game data.
  - Unreadable text, another format, the wrong mode, damage, or a different game data build are each reported in the list in plain words.
  - Such a run cannot be resumed. It is **kept** until it is discarded or replaced, and is never removed silently.
- **A run is resumed once.** On a successful rebuild, the stored record is removed before play continues, and only if it is still exactly the text that was read. The run then lives only in the page.
  - Ending it (game over, End game, Restart) counts it once in the statistics and the score table, exactly as an uninterrupted game.
  - Closing the page during a resumed run loses it, as with any game in progress. A finished or abandoned run can never come back.
- **What a write or removal reports** (`Storage.saveSuspended` and `removeSuspended`). Each says only what it could confirm by reading back:

  | Result | What is confirmed | What the page does |
  |---|---|---|
  | stored | the new record reads back exactly | suspend: leave the game |
  | refused | the write was refused (e.g. storage full) and the old text was read back in place | suspend: stay paused; "the stored runs are unchanged" |
  | rolled-back | the write went through but did not read back as written; the old text was put back, and that reads back | suspend: stay paused; "unchanged" |
  | uncertain | neither the write nor a put-back could be confirmed; the slot may hold the new run, the old one or nothing | **suspend: the live run is closed** (it may now be stored, and two playable copies must never exist), with that said plainly; the list then shows whatever the browser holds |
  | removed / kept / changed / unavailable | gone / still there / not what was shown, so untouched / could not be read, so untouched | resume and discard report it; nothing is played |
  | uncertain on removal | removal attempted, result unknown | resume: the record is put back if that can be confirmed ("kept"), otherwise "uncertain"; **in both cases the run is not resumed** |

  - **The one loss case:** a write and its put-back both go unconfirmed (storage failing twice in a row). Then a live run can be closed without being stored. Fail-closed was chosen over risking a duplicate.
- **Failures otherwise keep the previous state.** A failed restore keeps the record. Cancel on a confirmation changes nothing.
- **Isolation:**
  - Suspending is not ending, so it adds no statistics or scores.
  - Progress keeps its own rules from M4A: Arcade levels completed are written as they happen; Practice never unlocks Arcade starts.
  - Review starts can neither suspend nor resume, and title demos are never games in the page.

### Several tabs
`localStorage` has no atomic read-modify-write.

**What is guaranteed:**
- **Every slot change goes through one lock** (`src/app/suspendops.mjs`): suspend, resume and discard. The lock is a queue within the page and a Web Lock (`navigator.locks`, name `arashi-redux.suspend`) across tabs and windows of the same profile. Current Chrome and Firefox both have Web Locks, including on `file:` pages; the browser tests report it.
- **Each operation acts only on the record the player was shown.**
  - Resume and Discard carry the exact stored text that their line in the list showed.
  - Suspend carries the text that was in the slot when it asked (or found it empty).
  - Once the lock is held, the slot must still hold that text. Otherwise nothing is done and the player is told: "changed since this list was shown", "no suspended run any more" or "another tab changed it".
  - So a Resume queued behind another tab cannot take a replacement run it was not invoked for, and a Discard cannot delete one.
  - Tests cover these cases: two resumptions of one run, a queued resume with a replacement, discard against replacement, discard and resume at once (both orders), suspend with a replacement made meanwhile, and Cancel.
- **Review links** (`?level`, `?seed`) cannot resume, discard or suspend.
- **Lists in other tabs update** through the `storage` event.

**Without Web Locks** (older browsers), the in-page queue and the expected-text checks still apply, with each check repeated just before the write or removal. But another tab can still change the slot between this tab's last check and its write. The race is narrowed, not closed. The page does not claim otherwise.

**Not guaranteed:**
- Two tabs playing different runs can each suspend into the same slot one after the other. The later one replaces the earlier, after its own confirmation.
- Progress and statistics writes (M4A) are not under the lock; they re-read the stored record before each change.

### While checking or restoring
A suspend check or a restore can take a moment (a long run, or a lock another tab holds). Meanwhile the panel is modal:
- **Frozen:** everything except the status line is `inert`, so there are no clicks, focus or keys there. The status line shows progress.
- **Ignored:**
  - the keyboard (volume, pause and capture keys; browser shortcuts still work);
  - settings changes, including scripted ones;
  - key capture (cancelled);
  - confirmations, resets, presets, Resume, Discard, End game and Restart.
- **So nothing can change the paused run or its record** while it is being checked.
- **Afterwards:** the panel becomes live again with the right buttons enabled. Focus goes to Resume on success, or back to the button that was used if the operation failed.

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
- **Node:** `tests/m4b.test.mjs` (15 tests: 8 from the first review build, 7 added after the PMO review of 923d994; the additions are listed under "After the PMO review" below).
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

### After the PMO review of 923d994
- **Node (7 added):**
  - **Fingerprint:** published FNV-1a 64 values; UTF-8 input; 256 different first characters with a 200 kB identical tail all differ.
  - **Checksum:** it notices changes to start level, saved and assisted flags, phase, score, time, an input, or the sum itself. Re-sealed but inconsistent bookkeeping is refused; a valid but wrong phase is caught by the rebuild.
  - **Commit states:**
    - a refused write, and a refused one that cannot even be read back;
    - a write whose read-back fails, rolled back;
    - a write followed by unreadable storage, uncertain;
    - a silently dropped write;
    - an unconfirmed write into an empty slot, emptied again;
    - a removal that is kept, uncertain, or not done because the slot was unreadable.
  - **Resume under one lock:** two resumptions of one run give one game; a resume queued behind the lock does not take a replacement; unreadable records are kept.
  - **Discard under one lock:** a queued discard leaves a replacement alone; discard and resume at once, in both orders, let exactly one act; a removal that cannot be confirmed is reported as uncertain.
  - **Suspend under one lock:** a replacement made meanwhile wins; a record that would not rebuild is never written.
  - **Storage that cannot confirm:**
    - a resume that cannot confirm removal is kept and not played, or is uncertain and not played;
    - an unconfirmed suspend is reported as uncertain;
    - quota is refused, with the old record confirmed in place.
- **Browser (10 added):**
  - **Checksum:** a changed record without a matching checksum is reported and cannot be resumed.
  - **Acting only on the record shown:** Resume and Discard leave a replacement alone; Cancel on Discard changes nothing.
  - **A restore waiting for a lock held elsewhere:**
    - the panel is inert while the status stays visible;
    - volume, settings, key capture, resets and discard change nothing;
    - once released, the run shown is restored and the panel is live again.
  - **A suspend waiting for a lock and then refused:** the paused run is unchanged (state check, option changes, sensitivity, steps, volume), and focus returns to Suspend run.
  - **An unconfirmed write:** reported honestly, and the live run is closed.
  - **Review links:** Discard is disabled too.

## Limitations
- **Real devices.** Not tested by hand, on real gamepads, spinners or trackballs, on Safari, or with a screen reader. Mobile is checked only as a narrow window in desktop Chrome and Firefox. "Several tabs" was tested with two windows of one automated browser profile.
- **Mid-run resilience.** A resumed run is not stored until it is suspended again. There is no background autosave. A separate, opt-in autosave could be added on the same record format; it is not proposed until the manual flow has been tried.
- **New builds.** A record made by a build whose rules or data differ cannot be resumed after an update. The record is kept and the reason shown.
- **Without Web Locks** the cross-tab race is narrowed, not closed (see Several tabs). Chrome and Firefox both have Web Locks.
- **Storage failing twice in a row.** If both a write and its put-back cannot be confirmed, a live run is closed without being stored, rather than risking two copies (see the commit states).
- **The checks are not security.** The fingerprint and checksum find accidental damage. They do not stop deliberate editing.
- **Unconfirmed storage was simulated.** Read-back and removal failures were produced in tests by replacing storage methods, not by a real failing browser.

## Results (2026-12-15, after the PMO review of 923d994)
- `node --test tests/*.test.mjs` with `ARASHI_UPSTREAM` set: **234 tests, 234 pass** (227 at 923d994, plus 7).
- `node tools/build.mjs --check`: both pages match the sources.
- Google Chrome 150.0.7871.125: **202 checks passed** (192 at 923d994, plus 10). Web Locks available; auto-resume exercised; no console problems.
- Firefox 148.0.2: **200 checks passed** (190 at 923d994, plus 10). Web Locks available; auto-resume exercised; no console problems.
- Screenshots in `docs/evidence/m4b/` were retaken from this run. The layout is unchanged; the settings window is in `*-40-settings-window.png`.
