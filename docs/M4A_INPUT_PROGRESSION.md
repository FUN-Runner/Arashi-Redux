# M4A — Persistent progress, modern input, remapping, gamepad, autofire, settings (issue #16)

Branch `feature/m4a-input-progression`, based on `feature/m3c-visuals` at dd17bec. Builds:
- `dist/index.html`: the game.
- `dist/visual-lab.html`: the visual lab, unchanged in behaviour.

The approved visual defaults (Classic renderer, Dynamic background, title B), all audio defaults, the game rules, the random generator, movement tuning and step timing are unchanged. Classic rendering is still tested call-for-call against the M3B renderer. The original rotary mouse default is kept, pending the owner's choice (docs/INPUT_DIRECTION.md).

## 1. Arcade progress
| Setting | Rule |
|---|---|
| **Remember the highest level completed** (default, PMO ruling) | the highest level ever completed in an **Arcade** game, kept between visits |
| Original: last game only | the original `GameLoop.c` rule: the last game's completed level, in any mode, forgotten when the page closes |

- **The level list keeps its original shape.** The progress value only replaces the original's `highestLastLevel`. The list itself is still built by `CreateStable`: the level script's Arcade starts, at least up to 9, dropping a last entry past the limit. Start bonuses, ranking and saved games are unchanged.
- **What changes progress.** Only Arcade games. The completed level is written the moment the next level begins (reliability pass, below), and again at game over, End game or Restart; statistics only at the end. Never Practice games (the original would let a Practice game raise Arcade starts), title demos, or review starts (`?level`, `?seed`). Review starts also leave the session value alone.
- **"Completed"** is the original's `lvNumber - 1` at the end of a game. A game can only start at a level already offered, so no level can be unlocked without being reached.
- **Storage.** Progress lives in its own key, `arashi-redux.progress.v1`. The score tables and saved games stay in `arashi-redux.records.v1`, untouched, so the promoted M3C build and this one share them safely.
- **No invented unlocks.** Nothing is inferred from earlier data: a first visit starts with no progress (starts up to 9).
- **Corrupt or refused storage.** Unreadable progress text is kept as `.corrupt` and progress starts empty. A browser that refuses storage keeps progress until the page closes, and the page says so.
- **Reset.** "Reset Arcade progress…" and "Reset statistics…" each ask first (focus on Cancel). Each resets only its own part; scores and saved games are never touched.

## 2. Keyboard and mouse
- **Five actions:**
  - Turn clockwise ("right", as the original's right key).
  - Turn counter-clockwise ("left").
  - Fire.
  - Superzapper.
  - Pause.
- **Bindings.** Two keys each, by physical key (`KeyboardEvent.code`), so layouts do not matter. Changed in the Controls table: press **Change**, then the key; Escape cancels, Backspace clears. Everything is reachable with Tab and Enter.
- **A key does one thing.** Binding a key that is already in use moves it, and says from where. An action left with no key and no button is reported.
- **Reserved keys** can't be bound: Escape (always pauses, and releases the mouse), Tab (moving between controls), - and + (the original volume keys), function keys and system keys.
- **Browser shortcuts are left alone.** A key pressed with Ctrl, Cmd or Alt / Option always goes to the browser, bound or not, on every screen and in the key-change prompt (reliability pass). Ctrl, Alt / Option, Cmd and Fn themselves cannot be bound; Shift can (the original keyboard uses it). Bound keys don't scroll the page during play. Key repeat is ignored.
- **Presets:**
  - **Modern** (default, the browser controls since M1): arrows or A / D, Space fire, E zap, P pause.
  - **Original:** Z right, Shift left, comma fire, Space zap; P pause, as the original. This is the shipped game's `KEYS 128` resource, decoded and checked by a test: Mac key codes 6, 56, 43, 49.
  - **Restore default controls** returns keys, mouse buttons, wheel, gamepad, autofire, mouse mode and sensitivity to the defaults.
- **Mouse buttons.** Each can be Fire, Superzapper, Pause or Nothing (default: left fire, middle pause, right zap). Two buttons may both fire: each is tracked on its own, so letting go of one keeps firing while the other is held. The five original mouse modes and the sensitivity are unchanged.
- **Wheel and spinners.** The wheel can be switched off (it is a browser addition) and reversed on its own. "Reverse keys" now covers left/right keys and gamepad directions, but no longer the wheel. Older settings with the box ticked keep both reversed.
  - Spinners and trackballs that act as a mouse work through the original rotary modes; nothing extra is needed. One input source never moves the ship twice: keys override the mouse in a step, as in the original (`STPlayer.c`).

## 3. Gamepad
- **Gamepad API only;** no dependencies. A pad with the browser's "standard" layout is preferred; another layout works, with a note that buttons may differ.
- **Movement is digital, like keys:** the left stick past the dead zone (default 0.3, adjustable 0.05–0.9) or the D-pad. A stick does not give analogue speed, because that would be a new movement rule.
- **Buttons** (rebindable, each action needs its own button): A fire, X superzapper, Start pause. On the other screens, A accepts, B goes back, and the D-pad scrolls the level select and turns the letter ring. On name entry, B deletes and Start finishes (it does not pause there). Elsewhere Start pauses; when paused, Start resumes. The pad does nothing while the page has no focus.
- **Held input is never stale.** Whatever is held when the pad appears, at a pause, or at resume is ignored until released. The button that wakes the pad never fires.
- **Disconnects and handoffs.** A pad disconnected during play pauses the game; reconnecting needs a manual resume. If another pad takes over (the one in use is unplugged while a second remains, or a different pad appears at its index), that also pauses, and everything the new pad holds is ignored until released.
- **Not tested on real hardware.** Tests use stand-in pads, in Node and in the browsers. Real pads vary: browsers only show a pad after a button press, some report non-standard layouts, and Firefox and Chrome may number them differently.

## 4. Autofire (off by default)
- **Modes:** Toggle (a fire press, from a key, a mouse button or the gamepad alike, starts or stops continuous fire; while Toggle is chosen the fire controls only switch it) and Always (fire whenever possible).
- **It does nothing that holding fire does not.** In the original, holding the fire key sets `pendingshot` every step (`STPlayer.c`), and holding the mouse button fires every step it can. Autofire only sets the same "fire held" input, so it can never fire faster or differently.
- **Score categories are therefore not split.** A test plays 400 steps with Always and with the fire key held: identical games.
- **It is recorded anyway.** A game started with autofire is marked "assisted" in the run, the replay record (`assists`) and the statistics. If the owner later wants separate tables, the information is there.

## 5. Settings, pause and play
- **Sections.** The options panel is in labelled sections: Game, Controls, Gamepad, Play and accessibility, Display, Sound. Every control is a native form control with a label, reachable with Tab.
- **Visible focus.** Every control shows a focus ring. The panel is a modal dialog (`aria-modal`, labelled and described), and focus goes to its main button when it opens.
- **Pause and resume.** Resume needs a click or Enter, as before (manual resume stays the default). Held keys, buttons and pad input are cleared on pause and on resume, and no time is replayed.
- **Auto-resume (optional, off).** Only after a pause caused by the window or tab, one second after it comes back with focus. Escape during that second keeps it paused. A pause by P, Escape, a button or a lost pad is never resumed by itself.
- **Restart** (pause panel, during a game). The run ends: it counts for progress and statistics, as End game does, but its score is **not** entered in the table. A new game starts the same way (the same level, or the same saved game). The saved game itself is never changed.
- **Information line (optional, off).** Enemies left and the superzapper state (ready, weak zap left, used) in the footer below the screen, so the original HUD is not covered.
- **Name entry.** P and other bound keys type letters there (as in the original `GetInitials`); only Escape pauses. Before M4A, P paused even on this screen.

## 6. Statistics, and what is deferred
- **Statistics** (local only, shown under Game): games played (Arcade, Practice), levels cleared, highest level reached per mode, about how long played, and games played with autofire. Review starts and demos are never counted.
- **Deferred to M4B:** full-run checkpoints. They would differ from the original Save Game (which keeps one slot per mode), so they are not added here; Save Game is unchanged.

## Settings across updates (v6)
- **Version 6** adds: control preset, keys, mouse buttons, wheel, wheel reversal, gamepad, autofire, progression, auto-resume and the information line.
- **From v5 and earlier,** every existing choice is kept (display choices as recorded in M3C, sound, controls, mode). The old "Reverse keys and wheel" box sets both reversals.
- **Invalid parts fall back one by one.** Examples: a key bound twice, a reserved key, two gamepad actions on one button.
- **Older keys are left in place** for older builds on the same site.

## Tests (run 2026-12-16)
- `node --test tests/*.test.mjs` with `ARASHI_UPSTREAM` set: **206 tests, 206 pass**.
- `node tools/build.mjs --check`: both pages match the sources.

| Issue #16 item | Where |
|---|---|
| Storage migration and corruption | `tests/records.test.mjs` (v1 to v5 into v6, invalid control parts, older keys kept); `tests/m4a.test.mjs` (progress key, corrupt progress, refusing storage, tables untouched) |
| Progress isolation and reset | `tests/m4a.test.mjs`: Arcade only, highest not last, Practice / demo / review change nothing, session rule, the original level list, resets keep the other part |
| Input mappings and conflicts | presets (the original checked against `KEYS 128`), moving a taken key, reserved keys, clearing, stranded actions, mouse button actions, original keys in play |
| Keyboard / mouse / gamepad / autofire timing | autofire identical to holding fire over 400 steps; zap once per press; gamepad dead zone, D-pad, edges, rebinding |
| Focus loss and disconnection | stale pad input ignored after a pause; disconnect reported and pauses (browser) |
| Assist / record handling | runs with autofire marked assisted; no score-table split (identical play) |
| Pause / restart | browser: Restart counts the run and enters no score; manual pause never auto-resumes |
| Settings keyboard accessibility | browser: Tab reaches the key table, the focus ring shows, Enter and a key rebind, Escape cancels without pausing, focus returns to the changed control, reset asks first with focus on Cancel |
| Exact Classic rendering | `tests/render-classic.test.mjs` (unchanged, passing) |
| Deterministic simulation | the input pipeline (original keys, gamepad, toggle autofire) replays identically; all earlier replay and demo tests pass |
| Builds | `node tools/build.mjs --check` |

Browser (`tests/browser-smoke.mjs`, headless; stand-in gamepad through `navigator.getGamepads`):

| Browser | Result |
|---|---|
| Google Chrome 150.0.7871.125 | 129 checks passed; auto-resume exercised; no console problems; pointer lock not granted headless (drag mode exercised) |
| Firefox 148.0.2 | 127 checks passed; auto-resume exercised; no console problems |

The M4A browser checks:
- **Settings and defaults.** Defaults; the labelled sections.
- **Keyboard-only remapping.** Tab reaches the key table; a visible focus ring; Enter and F rebinds fire; a taken key is reported; Escape cancels without pausing; restore defaults.
- **Playing with the original keys.** The original preset; Z moves, comma fires.
- **Stand-in gamepad.** Noticed; the stick moves; A fires; unplugging pauses; Start resumes after the waking press is ignored.
- **Autofire and the information line.** Autofire fires with no input and marks the run; the information line shows.
- **Restart.** It counts the run and enters no score.
- **Auto-resume.** After a focus loss it resumes after a second, while a manual pause is never resumed.
- **Progress.** Saved progress gives Arcade starts to 20; reset asks first, Cancel keeps, Yes resets, and the confirmation closes.
- **Layout.** Every control fits inside the panel.

Screenshots: `docs/evidence/m4a/` (`chrome-40-settings-panel`, `firefox-40-…`, `chrome-41-info-line-autofire`, `firefox-41-…`).

## Reliability pass (PMO review of f3eb016)
Same branch and PR (#17), one commit on f3eb016. Shell only: no change to assets, levels, rules, timing, scoring, physics, visual or audio defaults. Defaults kept: original rotary mouse, Modern keys, autofire off, manual resume, shared score tables with autofire.

| # | Gap | Correction | Regression tests |
|---|---|---|---|
| 1 | Ctrl / Cmd / Alt + a bound key reached the game, pause and volume, and was blocked from the browser; key capture took combinations | One ordered router (`src/app/routing.mjs` `keyRoute`): a modifier combination goes to the browser first, before key capture, the auto-resume countdown, volume, pause, menus and the game. Ctrl, Alt / Option, Cmd, AltGraph and Fn are reserved (Shift is not). A Cmd press lets go of held keys, because macOS browsers send no key-up while Cmd is down | Node: every modifier with bound and unbound keys on every screen, in capture and countdown; reserved keys; Cmd release. Browser: 11 combinations never blocked and never reaching game, pause or volume; plain D still the game's; capture ignores Ctrl+K and Ctrl |
| 2 | If pad A went away while pad B remained, B took over silently with its held input live; the pad could resume while the page was unfocused | `GamepadInput.read` reports `replaced` when the index or id in use changes and blocks every control of the new pad until released; the page pauses as for a disconnect. While the page is hidden or unfocused the pad does nothing and anything held stays blocked after focus returns | Node: two pads, A unplugged while B holds fire, Start and stick; same index with a new id; A returning; unfocused routes. Browser: handoff pauses and names the pad; B's held stick and fire ignored after resume until released; Start ignored while unfocused and while still held when focus returns |
| 3 | Start on the name entry paused instead of finishing; an arrow explicitly bound the other way still scrolled the level select its own way | `padRoute` routes by screen: on the name entry Start finishes, A picks, B deletes, D-pad turns the ring; Start pauses the other screens and resumes a pause. `selectScroll`: a key bound to turning scrolls the way it is bound; arrows scroll only when unbound | Node: every screen's pad routes; remapped and unbound arrows, reversal. Browser: pad finishes the name entry and the score is entered; A opens the level select, D-pad moves, B goes back, Start pauses and resumes the title; ArrowRight bound to counter-clockwise scrolls back |
| 4 | One shared mouse fire flag: with fire on two buttons, releasing one stopped fire; Toggle autofire ignored mouse fire | Mouse fire buttons tracked one by one (the original's single button is down while any is). With Toggle, a mouse fire press switches it like a key or pad press, and the held button no longer fires on its own, so every device behaves the same. Fire rate is unchanged | Node: two buttons, pause and late releases; toggle from key, mouse and pad; 500-step games: toggle from the mouse identical to holding the fire key, two fire buttons identical to one. Browser: two buttons, toggle on and off from the mouse |
| 5 | Progress was written only at game end, so a reload after completing a level lost it | When a new level begins in an Arcade game the shell writes `lvNumber - 1` (exactly what the original records at game end) at once, raising only. Statistics still wait for the end. Every write is applied to the record as stored now (`Storage.updateProgress`), so a second tab or an old copy cannot lower it; only a reset does. Review starts, Practice and demos never write; Save Game is unchanged; the session-only rule still changes only at game end, as the original | Node: `checkpointArcade` raises only; the observed edge equals the original's game-end value (also for a resumed saved game, record unchanged); reload before game over; stale tab; reset isolation; refused storage. Browser: level completed, stored mid-game, statistics untouched; reload keeps it; a review start and a Practice game completing levels change nothing |

The level-completion edge needs no rule change: the shell already watched `lvNumber` after each step (for the footer note). A new level begins only after the fly-through succeeds (`finishFlyThru` → `beginLevel`); a ship lost on a spike during the ride replays the same level, and a doomsday restart keeps the number, so neither counts.

Results (2026-12-15):
- `node --test tests/*.test.mjs` with `ARASHI_UPSTREAM` set: **219 tests, 219 pass** (206 before, 13 new in `tests/m4a-reliability.test.mjs`).
- `node tools/build.mjs --check`: both pages match the sources.
- Google Chrome 150.0.7871.125: **155 checks passed** (129 before, 26 new); auto-resume exercised; no console problems.
- Firefox 148.0.2: **153 checks passed** (127 before, 26 new); auto-resume exercised; no console problems.

The browser checks use stand-ins: several pads through `navigator.getGamepads`, and a page without focus through `document.hasFocus` (`window.__noFocus`), so the real window is never touched.

## Limitations
- No real gamepad, spinner or trackball was tested; nothing was played by hand; no Safari. Real controllers differ in when browsers expose them (after a button press), in their numbering after a replug, and in layouts; the handoff rule uses the index and id the browser reports. The macOS Cmd key-up behaviour is handled by rule, not observed on hardware here (headless).
- Screen-reader use was not tested, so no accessibility claim is made beyond what is listed.
- Statistics count steps, not wall-clock time.

## For the owner (when convenient; nothing blocks)
- **Default mouse direction** (docs/INPUT_DIRECTION.md) is still the original rotary setting.
- **Autofire and score tables:** autofire is recorded but not separated, because it cannot fire faster than holding fire. Say if assisted games should get their own tables.
