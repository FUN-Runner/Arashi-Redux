# M6B / M6C playable visual review
This is a separate testing build on draft PR #24, not a production promotion. The M5 game and the M3C and M6A pages remain byte-identical. The existing preview's index, candidate and visual-lab are not replaced. The review pages are `redux-study.html` (replays) and `redux-candidate.html` (actual game).
 
## How to review
Start normally for the title, level select and play, or use `?level=8&seed=108` to start a non-recorded fixed-seed run. Escape pauses. Choose A (Spectral vector), B (Holographic glass), C (Electric rails), Classic or previous Redux in **Redux playtest**. A is a provisional starting look for this candidate only, not a production default. Expand **Redux DevTools** to adjust the material and gameplay effects. The paused-frame miniature redraws the current frame as settings change. The intensity presets and previous approved settings (all nine switches, 70% activity, subtle trail) remain available. Export produces human-readable JSON; import validates version, look and fields before applying. The new presets and all ordinary game data live under the separate `arashi-redux.m6-review.` local-storage prefix; no production scores, settings or suspended runs are read or written.
 
## Added effects
- Swept-wing and split-wing chassis fitted to actual player projected bounds; original selectable. Both retain the real position and movement rules.
- Plasma dart and charged core; original plasma selectable. Actual hazard geometry and shots still determine collisions.
- Shaded needle spike with tip marker, highlighted line, and original. Static and flying spike paths use their actual emitted endpoints.
- Strong superzap triggers a lane-border cascade from its actual event; weak zap is not promoted visually. No filled-screen effect.
- Player-death shards tagged by the real nuke/crack calls augment the original break events; no expanding rings.
- Title logo, name entry, menus and game-over lines receive A/B/C material treatment, using actual emitted marks and the existing branding overlay. Title lightning no longer fills the screen in A/B/C; Classic has its original path. The actual attract-mode demo runs through the same Redux renderer as normal play.
- Travel fields and stars retain the M6 transition treatment.
 
## Validation
14 targeted Node checks pass, including parity of 550 real input steps and 1,100 title/demo frames, deterministic seek, all replay windows, storage isolation, preset validation, and unchanged M5 / M3C / M6A artifact hashes. 2,715 native offscreen 2D render cases cover the play windows, title/demo and game-over across looks and settings; 182 Classic pixel comparisons were byte-identical. The actual transition demo has no spikes; a separate geometry fixture checks the existing flySpikes method. All five generated pages match their sources.
 
## Caveats
The candidate is built with exact, fail-closed substitutions in the existing app shell for display, per-step observation, candidate-only storage, and review UI. It is not a fork of the core or a production integration. The candidate is not yet certified for accessibility, performance, or play feel. The local Chromium binary was unavailable; hosted browser checks are tracked separately. Real hardware, Safari and phone play are not tested. New effects are deliberately presentation-only; a suspended run does not preserve presentation-only history, so its first paused frame can show the underlying silhouettes until the next observed step. The existing score, progress and suspend rules are unchanged. No original sound provenance issue is resolved by this work.
