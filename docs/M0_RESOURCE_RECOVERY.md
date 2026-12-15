# M0 checkpoint — original resource recovery

## Provenance and correction
Pinned Arashi upstream: https://github.com/pulkomandy/Arashi/tree/9478ac6a1786c46b23c122a8f414b0e552576f41
Resource: `__MACOSX/Arashi/Game Source/._ STORM.rsrc`, blob 8ad817818eec74756f65329057ad3f99bb90071e.
The previously displayed rectangular arena screenshot is not Arashi (owner suggests Crystal Crazy); exclude it from all visual references. No claim of verified identity for that screenshot.

AppleDouble magic 0x00051607; entry 9 offset 50 length 32; entry 2 offset 82 length 209509. Classic resource map parsed big-endian. 146 resources, including 35 SPCE, 15 CLOT, 4 GNRL, 3 SKIT, 8 MYGA, 5 SCOR. SKIT 1002 is 140080 bytes; audio decoding not completed. Resource vers 1 identifies ARASHI 1.1d2, while source headers identify 1.1.1 (3/17/95). Treat these as candidate source data, not verified shipping-release data. Preserve upstream MIT license; confirm asset provenance separately.

## Geometry and colors
`research/arashi-resource-inventory.json` contains all 35 parsed SPCE records and 15 CLOT tables, with inventory metadata. SPCE header agrees with STORM.h shape struct: big-endian int16 segment count, signed wrap byte (nonzero true), segment-length byte, signed x/y offsets, filler uint16, signed int16 angle deltas. Validate payload length; trailing data not interpreted. CLOT is 8-byte ColorSpec entries: value tag and three uint16 RGB channels. No assumption yet about exact display palette role mappings.

Primary IDs 1–16 present: 10 wrap, 6 open (8,9,10,11,14,15), 15 or 16 lanes. Additional IDs 100–119 and 200 present selectively, not proven in normal progression. ANGLES=120 (3 degrees per unit), DEPTH=120, STARTDEPTH=20, ZOOMDEPTH=-19 (STORM.h, VA.h). GridTest.c CreateFit accumulates each angle, x+=cos(a), y-=sin(a), fits bounds with 1.05 margin and offset twist /32. MakeSpots projects with 20/(20+d), centered about offset pivot. For closed shapes follow original forced closure, not floating point drift.

## Fidelity matrix (initial)
| System | Evidence | Candidate behavior | Status |
|---|---|---|---|
| Geometry | STORM.h, GridTest.c, SPCE | 8 substeps/lane separate from geometric rendering; original angle sequence and pivot | decoded, projection not implemented/tested |
| Level sequence | Full Arashi Script | field ((level+15)%16)+1; color expression clamp 1..6 | candidate; parser rounding and exact release not verified |
| Input | STPlayer.c | horizontal/vertical relative axis or geometry-relative direction; sensitivity scaling, carried excess delta, max movement; rawpos wraps or clamps, lane=rawpos/8 | source verified, implementation pending |
| Fire | STPlayer.c, STShots.c | shoot opportunity on lane change or odd frame; buffered fire; MAXSHOTS=9 | partial source verified; shot behavior pending |
| Timing | VA.h, VAHeart.c, GameLoop.c | DEFAULT_FRAMESPEED=3; ticker advances using QuickTicks; do not assume 60/120 Hz game rules | actual clock frequency pending |
| Scoring | STPlayer.c, Full Arashi Script | free-life interval 20000; MAXLIVES=5; script-dependent scores/bonuses | exact edge conditions pending |
| Level configuration | Parser.c LoadProgram | TEXT 2128 prescript + external Arashi Script, otherwise TEXT 2129 | source verified; resource availability/variant pending |
| Superzap | STORM.h, STPlayer.c, Full Arashi Script | one initial charge in candidate script; two zap states in source | behavior pending |
| Enemy simulation | STFlipper, STFuses, STPulsar, STTanker, STSpikes | translate original C, not Tempest2021 | pending |
| Audio | SKIT, SoundKit.c, Huffman.c | recover original samples and decode | pending |
| Visual reference | original executable or verified footage | no unverified screenshots | pending |

## Next engineering gate
Build deterministic extraction and compare generated JSON to committed inventory; inspect remaining resource and script variants; identify timing (QuickTicks source, VBL, frame skip); trace original player and projectile updates. Locate verified original release reference; produce geometry gallery from recovered data, explicitly labeled candidate. Confirm licensing for additional sources before reuse. Then prepare M1 review prototype with primary shapes, authentic projection and mouse movement, keyboard/wheel options, and hard vectors. No speculative enemy rules presented as classic parity.

## Continued checkpoint
- Reproducible `research/extract-resources.mjs` verifies pinned Git blob SHA and exports JSON. The extractor logic was rerun on upstream bytes in the connector JS runtime and matched committed JSON exactly; Node CLI itself has not been executed here.
- `research/geometry-core.mjs`: source-guided fit, projection, rim wrapping/clamping and geometry-relative direction. In-runtime verification passed 1,512 assertions across 35 shapes. `research/test-geometry.mjs` adds standalone/core consistency assertions for local execution. Browser and Node tests still required.
- `research/geometry-lab.html`: standalone viewer with all recovered shape records, neutral test palette, provisional player lane marker, mouse capture/drag, wheel, keyboard, sensitivity/invert, focus-loss pause and manual resume. Not a finished ship renderer or game.
- VABuffers.c explicitly says QuickTicks aliases TickCount(); DEFAULT_FRAMESPEED=3 in VA.h and GameLoop.c. With approximately 60 system ticks/sec, nominal original cadence is ~20 gameplay updates/sec. VABuffers.c VAStep advances ticker and marks late frames; browser engine should decouple simulation and rendering, not multiply original per-step constants by rendering FPS. Viewer now uses nominal 20 Hz; exact timing/play feel remains to verify. 
- Existing ArashiJS GPLv2 port identified and recorded in SOURCES; no borrowed code. Original executable archive and emulated browser candidates identified, not executed. Owner-approved operating cadence recorded in README.

## Owner licensing decision (supersedes earlier independent-only preference)
GPLv2-compatible code and appropriately licensed media reuse are encouraged. ArashiJS is a priority implementation and audio candidate; see docs/LICENSING.md. No new third-party files have been imported yet.

## M0 validation result (2026-12-14) — see docs/M0_VALIDATION.md
Local validation is complete. Status changes to the matrix above:
- Geometry: extraction reproduced byte-for-byte under Node; 1,512 assertions pass; lab exercised in Chrome 150 and Firefox 148. Data confirmed identical to the shipped 1.1.1 application (all SPCE, CLOT, GNRL, TEXT 2128; TEXT 2129 differs only in a comment). No longer candidate data.
- Level sequence / configuration: active script is TEXT 2128 + TEXT 2129; evaluation rules traced; one NaN case recorded as uncertain.
- Timing: one game update per 3 system ticks (20.05 Hz) confirmed from `VAStep`.
- Scoring, input defaults, superzap rules: traced from source; implemented and tested in M1.
- Audio: format decoded and verified; no audio imported; provenance gap recorded.
- Visual reference: still pending. No footage or emulator comparison has been made, and code parity between the 1.1d2 source and the shipped binary is not established.
