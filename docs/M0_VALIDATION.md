# M0 validation — local results (2026-12-14)

Engineering close-out of handoff section A. Everything here was run on the owner's Mac (macOS 12.7, Intel, Node 20.20.2) against branch `research/m0-original-resource-recovery`. "Verified" means run or byte-compared here; anything else is marked.

## A1. Extraction identity and geometry tests — verified
- `node research/extract-resources.mjs "<upstream>/__MACOSX/Arashi/Game Source/._ STORM.rsrc" out.json`: exit 0; output is byte-identical to `research/arashi-resource-inventory.json` (SHA-256 `a677c3049a3d382410571eb7c0459c09c684b41321860842e9625f89dccc1097`). Upstream clone: pulkomandy/Arashi at `9478ac6a1786c46b23c122a8f414b0e552576f41`.
- `node research/test-geometry.mjs`: "1512 geometry assertions passed; source and embedded data match."
- Independent cross-check: ArashiJS `src/grid.js` (pinned `cb8c908`) stores the same 16 primary shapes in degrees; its Circle16 angles `165,-21,-21,-21,-27,…` are our SPCE 1 deltas `55,-7,-7,-7,-9,…` times 3 (ANGLES = 120). Two separate extractions agree.

## A2. Geometry lab in real browsers — verified, one defect fixed
Command: `NODE_PATH="$(npm root -g)" node research/browser-check.mjs chrome|firefox <screenshot-dir>` (new script; needs a Playwright install, not a project dependency).

| Browser | Result |
|---|---|
| Google Chrome 150.0.7871.125 (headless) | 128 checks passed, no console errors. Pointer lock is not granted to headless Chrome, so that one branch was not exercised there. |
| Firefox 148.0.2 (headless) | 130 checks passed, no console errors, pointer capture exercised (movement while locked; losing the lock pauses). |

Covered: all 16 primary shapes plus alternates 100, 103 and 200 render (lit-pixel count); start paused; keys ignored while paused; closed shapes wrap past lane 1 and open shapes clamp at substep 0 and at `lanes*8-1`; Escape pauses; 40 px horizontal drag = 40 substeps at sensitivity 8; vertical motion ignored on the horizontal axis; no movement without drag or capture; vertical axis (up = positive); geometry-relative drag; one wheel notch = one lane each way; sensitivity 16 doubles movement; invert reverses; an 80 px jump is capped at 12 substeps per 20 Hz step and the remainder is carried; window blur pauses, stays paused after focus returns, and a key held across the pause is cleared.

Defect fixed: after clicking **Resume** the keyboard did nothing until the canvas was clicked, because focus stayed on the button and the key handler ignores events aimed at buttons. `setPaused(false)` now focuses the canvas. No other lab change.

Automation note: Playwright's bundled Chromium 147 cannot draw a 2D canvas headless on this Mac unless started with `--disable-gpu` (the canvas shows the broken-content icon). The script handles this; it is a test-environment limit, not a lab defect.

Screenshots (labelled candidate geometry, neutral test palette): `docs/evidence/m0/chrome-shape-001.png`, `chrome-shape-008.png`, `chrome-shape-016.png`, `firefox-shape-011.png`, `firefox-shape-103.png`.

Not done by a person: nobody has yet used the lab by hand with a physical mouse. Play feel of capture, wheel and sensitivity is an owner assessment.

## A3. Shipped 1.1.1 application located and compared — verified
- Archive: the author's own posting, `arashi1.11.cpt.hqx` (mail header `Date: Thu, 1 Sep 1994`, `From: Juri Munkki`, resent to macgifts@sumex-aim), 318704 bytes, SHA-256 `531536b1248cc15aab0aeb0bf99ea1d25a3beb7aacc98ef6712500f0b592e44e`. Fetched from the discmaster.textfiles.com index of the UMich archive (`www.umich.edu/~archive/mac/game/arcade/arashi1.11.cpt.hqx`); an identical file is on the Executor 2.0 CD.
- Unpacked with BinHex 4 and Compact Pro decoders written for this task (all CRCs pass). Nothing was executed.
- Application `Arashi 1.1.1` (`APPL`/`AR|F`): resource fork 295106 bytes, SHA-256 `a92617a42d3adf806e7947fa4c5188390fc3141b57bdde80294225a98839b97e`; data fork empty. `vers 1` = 1.1.1, stage 0x80 (final), "1.1.1, ©1994". 157 resources in 34 types.
- Against our 1.1d2 fork (146 resources): 141 identical, 5 differ, 11 exist only in the application (CODE 0–6, DATA, DREL, ZERO, SIZE).

| Resource | Shipped 1.1.1 vs recovered 1.1d2 |
|---|---|
| SPCE (all 35), CLOT (all 15), GNRL 1000–1003 | identical |
| TEXT 2128 (prescript) | identical |
| TEXT 2129 (default script) | differs only in two lines of the opening comment ("Arashi 1.1 / ©1993" vs "Arashi 1.1.1 / ©1993-1995"); the parsed script is the same |
| KEYS 128, SKIT 1000–1002, STR, SCOR, MYGA, SVGM | identical |
| DFLT 128 | one byte: `restart` is 0 (Arcade) in the shipped app, 1 (Practice) in 1.1d2 |
| vers 1, AR\|F 0, TEXT 128 | version and copyright text only |

**Conclusion: for gameplay data the recovered 1.1d2 resources are the shipped 1.1.1 data.** The baseline is no longer "candidate" for geometry, palettes, explosion tables and the level script. Use Arcade restart as the Classic default.

Still open:
- Code parity is not established. The 1.1d2 archive has no built application, so whether its C source compiles to the shipped CODE resources is unknown. Source headers say "Version 1.1.1, 3/17/95"; every shipped copy examined is dated 1 Sep 1994. Source files dated after that (`STPlayer.c` 25 Nov 1994, `Parser.c` 22 Nov 1994, VA files Aug 1995) may differ from the shipped binary.
- No gameplay footage was frame-analysed and the game was not run in an emulator here. That comparison is still owed before any behaviour is called "verified against the original in motion".
- The harder optional `Juri's Arashi Script` ships beside the application and is only used if the player moves it next to the app. It is not the default.

## A4. Original audio — format verified, nothing imported yet
- The 18 `(F:X)` sound files are headerless raw PCM: 8-bit unsigned, mono, silence 0x80. Source: `DataFiles.c` reads the whole data fork; `SoundKit.c` sets 8-bit, 1 channel, no compression.
- Playback rate is 11127.27 Hz for every sound: `SoundKit.c` plays at `KHZ22` (0x56EE8BA3 = 22254.5455 Hz) and writes each sample twice. File names with "11Khz" have no effect.
- `SKIT 1002` in the application is not those files verbatim. It is a 7-bit copy (`sample >> 1`), delta-coded and Huffman-packed. `research/skit-decode.mjs` decodes it; checked here: 18/18 decoded sounds equal `file >> 1` exactly, all 1,116,543 bits consumed.
- **So the files can be wrapped directly as WAV**: 44-byte RIFF header (PCM, mono, 8-bit, 11127 Hz) + data fork unchanged (+ pad byte when the length is odd). The game itself played the 7-bit version, two channels summed, each at half scale.
- ArashiJS `snd/*.wav` (pinned `cb8c908`): all 19 payloads are byte-identical to the MIT archive data forks (spot-checked again here for blast, bonk, fallyell, zzsuperzap). Their header says 11025 Hz, 0.92 % slow. `tadaum.wav` is the unused `Unused/Tadaum 11Khz`, not a game sound. No SKSample cartoon clips are present.
- Recommendation: regenerate WAVs from the MIT archive with the correct 11127 Hz header rather than import the ArashiJS files; the bytes are the same and provenance then rests on the original archive. Either route is acceptable under docs/LICENSING.md.
- Exclude: everything under `SKSample/` (four cartoon voice clips and their compressed resource).
- Playback model for later (from `SoundKit.c`): two channels A and B; `PlayA(sound, priority)` restarts A if `priority >= PriA` or A is idle, otherwise borrows B if idle, otherwise drops the sound. "Loud" = same sound on both channels. Pulsar and fuseball deaths call `PlayB` twice, so they are never loud in the original.

**Provenance gap for the owner/PMO:** no file in either repository says who recorded or synthesised any sound, and none names a sampled source. The MIT relicensing note in the upstream README says "the code"; it does not mention the samples. `FallYell` is a voice-like sound of unknown origin. This does not block M1 (which has no audio) but should be decided before sounds are distributed.

## A5. Script, scoring and timing trace — from source
- **Active script**: `Parser.c LoadProgram` loads TEXT 2128, then an external file named "Arashi Script" beside the app if present, otherwise TEXT 2129. Default play therefore runs TEXT 2128 + TEXT 2129. `Game Source/Full Arashi Script` equals those two concatenated (it adds one explanatory comment block); `Game Source/Arashi Script` is the post-script alone with `ShotPower = 3` repeated at level 30 (no effect).
- **Evaluation**: lazy per-variable evaluation in `double`, cached per level; assignments later in the file replace earlier ones; a `level n` line ends the definitions for levels below n. Precedence: compare < min/max < + − < * / % < ^ < unary. `a min b` is a lower bound (result is the larger) and `a max b` an upper bound. `int` is `floor`, `round` is `floor(x+0.5)`, `%` is `fmod`. Values are stored into C `int`/`long` fields by truncation.
- **Level 1 as evaluated**: field 1, colour table 1, 4 flippers, spawn chance 1000/65536 per step (plus 2062 when fewer than 2 enemies are active), flipper rotation 2 angle units per step, flipper climb 67128/65536 depth units per step, shots 4 depth units per step, 1 superzap, end timer 90 steps, level bonus 100, start bonus 0. No spikers before level 5, first tanker at level 3.
- **Uncertain**: `FlipTankCount = (SubLevel - 1) ^ 0.7 …` is `pow(-1, 0.7)` on levels 1, 17, 33…, which is NaN. The C code then converts NaN to `int`. The result depends on the compiler's conversion; 0 is the only value consistent with level 1 being completable with 4 flippers, so 0 is used.
- **Score and lives** (`STPlayer.c`, `GameLoop.c`): start with 2 spare ships; free ship when the score passes each 20000 multiple, only while spares < 5 (≤ 5 during the level-end award); level bonus and, once per game, the start bonus are paid at the start of the next level; flipper 150 points.
- **Timing** (`VABuffers.c VAStep`, `GameLoop.c`): one game update per `VAStep`; the ticker advances `FrameSpeed` = 3 ticks per step. At 60.15 ticks/s that is 20.05 updates/s. When late, drawing is skipped (at most 4 in a row) but the game update still runs, so game speed stays at one update per 3 ticks. ArashiJS independently uses a 50 ms interval.
- **Input defaults** (shipped DFLT 128 and KEYS 128): absolute horizontal mouse, sensitivity 4 (`delta = (pixels*4) >> 3` substeps per step, excess over 12 carried), keys right = Z, left = Shift, fire = comma, zap = Space. Keyboard movement is `±sensitivity` substeps per step.

## ArashiJS reuse assessment (pinned `cb8c908`, GPL v2)
| Part | Assessment |
|---|---|
| Player, shots, Flippers, collisions, scoring, level flow | Not present. `gamestates/game.js` stops at the fly-in with `// FIXME`. Nothing to reuse; translate the original C. |
| `random.js` | A xorshift generator, not the original `VARandom` (16807 Lehmer). Not used: original behaviour outranks it. |
| `grid.js` | Floating-point geometry inside canvas transforms. The original gameplay code depends on integer pixel tables (`ww.x/y/xc/yc/unitlen`), so the M0 integer implementation is kept. Used as a data cross-check (above). |
| `vakit/7segment.js`, `vakit/14segment.js` | Faithful conversions of the original segment tables. Reused for the M1 score and message display; see THIRD_PARTY.md. |
| `engine.js`, `soundkit.js` | jQuery-based loop and `<audio>` player; not suitable for a dependency-free build. |
| `snd/*.wav` | Verified equal to the originals; see A4. |
| `enemies/*.js`, starfield, lightning, logo | Drawing sketches for later milestones; not needed for M1. |
