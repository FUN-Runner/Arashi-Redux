# M3B — Sound engine, effects and sound settings (issue #12)

Branch `feature/m3b-audio`, based on `feature/m3a-classic-shell` at fdd04ea. Runnable build: `dist/index.html` (single file, no requests). Controls, defaults, tuning, timing and the renderer are unchanged. Arcade progress is still session-only.

## What it does
- **The original sound events.** Every `PlayA`/`PlayB` call that 1.1.1 can reach is made at the same place in the port, with the original channel and priority (table below).
- **The original two-channel rules,** carried out by a pure model (`src/audio/channels.mjs`), as described below.
- **Sound effects.** New effects, authored as written recipes. They have the original lengths and broad character, but contain no original recordings (see "Rights" below).
- **Settings.** Master and effects volume, Mute, Loud sounds (the original "No Loud Sounds" option, inverted), mixing (Classic or Layered). They are stored in `localStorage` (settings v3).
- **Volume keys.** The original - and + keys step the master volume through eight steps.
- **Sound check.** Each effect can be played on its own from the options panel.

### The two-channel rules
These are the original Sound Kit rules from `SoundKit.c`:
- There are two channels, A and B.
- A call takes its channel if its priority is at least the channel's priority, or if the channel is idle. It then cuts off whatever was playing there.
- Otherwise it borrows the other channel, if that one is idle, at priority 0.
- Otherwise the call is dropped.
- Each channel plays at half level. A "loud" sound is the same sound on both channels at once, so it plays at full level.

## Architecture: the game never hears the sound
- `Game.sound(id, ...calls)` records a name in `events` (unchanged) and the original calls in `sounds`, e.g. `'B999!'` = PlayB priority 999, made only with loud sounds on. The title, level select and game-over screens do the same.
- Nothing in the simulation reads `sounds`. They are not in `snapshot()`, use no random numbers and change no state. `tests/audio.test.mjs` plays 1500 steps with and without an engine consuming every call: identical snapshots.
- `src/app/main.mjs` hands each step's calls to `AudioEngine.handle(calls, time)`, where `time` is game time (the sum of the steps' ticks), never the wall clock. So the channel decisions are deterministic and reproducible (`tools/sound-trace.mjs`).
- `src/audio/engine.mjs` is the only Web Audio code. Its graph is source → voice gain 0.5 → effects gain → master gain → output. No Web Audio, a context that throws or a start refused by autoplay rules all leave the game running silently. The page says which applies.

## Sound events (from the 1.1.1 source)
| Sound | Calls | Where |
|---|---|---|
| Blast | A999 + B999 loud | title lightning (`Flashmain.c` HitBlast) |
| PhazerOut | B0 | zoom box arrives (`RectZoom.c`) |
| PhazerIn | A0 + B0 (always both) | level chosen (`STLevelSelect.c`) |
| PhazerIn | A2 | shot fired (`STPlayer.c` WannaShoot) |
| Bonk | A1 | lane change (`STPlayer.c`) |
| ZZSuperZap | B998 + A998 loud | superzapper |
| ZZFreeLife | B999 + A999 loud, the A call only when not flying | extra ship (`STPlayer.c` IncreaseScore) |
| FallYell | B999 + A999 loud | caught by a Flipper |
| FallZap | B999 + B999 loud (both on B, so never louder) | Pulsar, Fuseball death |
| PhazerOut | B999 + A999 (always both) | plasma death |
| FallZap | B999 + A999 loud | spike death |
| Blow | B100 | ship reaches the bottom |
| FlyThru | A999 + B999 loud | level cleared (`STFlyThru.c`) |
| Swoosh | B10 | Flipper destroyed |
| Zroom | B11 | Tanker splits |
| Dziung | B0 | Spiker or plasma destroyed |
| Whiz | B0 | plasma reaches the rim |
| Blow | B11 | Fuseball destroyed |
| Splitter | B13 | Pulsar destroyed |
| Phazer2 | B9 | Pulsar pulse, every 32 steps |
| Bonk | A1 | each score-table scroll step (`Highscores.c`) |
| Springy / Whiz / Bonk | A1 / B1 / A1 | letter taken / deleted / typed (GetInitials) |

Not reachable in 1.1.1, so left out:
- `Swish` (no call anywhere).
- `LogoEffects.c` (Blow) and `STDemoMode.c` (Blast), which are never called.
- `GameEvent.c`'s PhazerOut + Bonk when Tab or an arrow key switches the mouse mode in play. That switch lives on the options page here.

Defaults are those of the shipped DFLT 128: sound on (`soundOff` 0), loud sounds on (`noLoudSounds` 0).

What this means in play: with rapid fire, PhazerIn (A2) keeps re-taking channel A, and once B is borrowed the lane-change knocks (A1) are mostly dropped. Likewise the level-select PhazerIn is dropped if the title's lightning (999, 3 s) still holds both channels. This is the original behaviour; the trace shows it (`docs/evidence/m3b/demo129-sound-trace.txt`).

## Rights and provenance
- **No original sound data is in this repository or the build.** That covers the PCM, the `SKIT 1002` resource and the ArashiJS WAV conversions.
- **Why.** M0 found that no file in either repository states who made the samples. The upstream README says "the code is now MIT Licenced"; it does not mention the sounds. The 1.1.1 ReadMe allowed only non-profit distribution of the whole game. ArashiJS's GPL cannot grant more than it received.
- **What is used from the originals.** Only facts: the sample lengths (`SKIT 1001`, 18 numbers, used so channels stay busy as long as in the original) and the event, channel and priority table above (from the MIT source).
- **How the new effects were made.** The originals were measured for coarse features (length, loudness over time, noisy or tonal, pitch direction) in a scratch folder. The recipes in `src/audio/synth.mjs` were then written by hand from those notes. They are rendered at 11127.27 Hz and rounded to 7 bits, like the Sound Kit's data.
- **Check.** The highest normalised cross-correlation with each original, over ±64 samples of lag, is 0.012–0.144 (Zroom highest). This is tested when `ARASHI_UPSTREAM` is set.
- **FallYell** is a voice in the original. Here it is a falling, wavering whistle, deliberately not a voice.
- **Path for the originals later.** `AudioEngine` takes a `sounds` function (id → samples at 11127.27 Hz). A verified original set needs no other change. It needs an owner/PMO rights decision recorded in THIRD_PARTY.md first.

## Browser behaviour
- **Unlock.** The audio context is created on the first click or key: the Start button, a click on the field, or a key in play. Before that the page says "Sound starts with the first click or key".
- **Pause, hidden tab, lost focus.** Every sound stops at once, the channels are cleared and the context is suspended. Calls made meanwhile are not kept. Resume starts clean, with no backlog.
- **Catch-up after a stall.** Steps (at most 8) still play their sounds at once, as before, with the channel rules applied in game time.
- **Music.** There is none (composition deferred), so there is no music setting.

## Adaptations and differences from the original
- **Pausing stops sounds.** The original's sounds played on through its pause dialog.
- **Volume.** The original - / + keys set the system sound volume (0–8). Here they set the page's master volume in eight steps (0, 13, 25 … 100). There is also an effects volume and a mute.
- **Layered mixing** (option, not original): every call plays, up to eight voices, no priorities. Classic is the default.
- **Sound check** (option panel): plays one effect outside the channel rules.
- **Replacement effects.** The effects are not the original recordings; their character needs owner assessment.

## Tests (run 2026-12-15)
`node --test tests/*.test.mjs` with `ARASHI_UPSTREAM` set: **178 tests, 178 pass**. `node tools/build.mjs --check`: dist matches the sources.

| Issue #12 item | Where |
|---|---|
| Event coverage, order | `tests/audio.test.mjs`: inventory against STORM.h and SKIT 1001; every `sound()` call in the code equals the inventory and back; the level 18 demo's calls (exact counts, FlyThru A999 + B999! on step 405); shot, lane change, superzapper, every capture type; extra ship flying or not; title, level select, score scroll and name entry |
| Channel priority, volume | interrupt / borrow / drop, expired channels, loud pairs, FallZap's double B, No Loud Sounds, layered mode; master, effects, mute and voice gains on a stand-in AudioContext |
| Unavailable / blocked AudioContext | no Web Audio, a throwing constructor, a refused `resume()` |
| Focus, pause, resume | sources stopped, context suspended, nothing kept, clean resume (Node and both browsers) |
| Storage | `tests/records.test.mjs`: v1 and v2 settings migrate to v3, the v2 key is left for older builds, bad values fall back one by one, corrupt v3 falls back to v2 |
| Deterministic gameplay and replays unchanged | snapshots with and without sound; all earlier fixtures, including the demo recordings and the M1/M2A replays |
| No network requests | built page scanned for request APIs; browsers record every request (only the page itself) |
| Standalone build | `node tools/build.mjs --check` |

Browser (`tests/browser-smoke.mjs`, headless). The sound part:
- No context before a gesture; Start creates and runs it, and its clock advances.
- The title's Blast arrives as `A999 -> A | B999! -> B`.
- The level-select PhazerIn pair and shots (A2) reach the engine.
- P suspends; nothing plays while paused; mute and volume are stored; resume restarts.
- `-` and `=` step the volume.
- The sound check plays.
- No requests beyond the page.

| Browser | Result |
|---|---|
| Google Chrome 150.0.7871.125 | 77 checks passed; audio context running, clock advancing; no console problems |
| Firefox 148.0.2 | 75 checks passed; audio context running, clock advancing; no console problems |

Nothing was listened to by a person: headless browsers show that the context runs and sources start, not what it sounds like.

## Review instructions (listening)
1. **In the game.** Open `dist/index.html`, press Start (this also starts sound) and let the title run: lightning, zoom box. Then play.
2. **One effect at a time.** In the options panel (press P), choose an effect under "Sound check" and press Play.
3. **As files.** `node tools/render-sounds.mjs <folder>` writes all 17 effects as WAV files at the game's 11 kHz. `node tools/render-sounds.mjs <folder> 44100` renders the same recipes at 44.1 kHz.
4. **Event trace.** `node tools/sound-trace.mjs 129` prints every call of the level 18 demo and where it went (A, B, borrowed, dropped). Add `--quiet-loud` for No Loud Sounds or `--layered` for the layered mix. Browser traces from the smoke runs are in `docs/evidence/m3b/`.

## For owner assessment
1. The character of each effect against your memory of the original, especially FallYell (deliberately not a voice), FlyThru, Blast and ZZSuperZap.
2. Whether the dropped knocks during rapid fire (original behaviour) feel right, or should be offered as part of the Layered option.
3. The default master volume (70 %).
4. Original recordings: only with a recorded rights decision (see "Rights and provenance").
