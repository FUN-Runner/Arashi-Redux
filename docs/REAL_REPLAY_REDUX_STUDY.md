# Real-replay Redux review study

This is a separate visual study based on M6A PR #23, pinned at 4f4515b. It is not M6B integration or a release. Open the generated `dist/redux-study.html` locally; no server or network is needed. The existing M6A lab and game pages are not changed.

## Review

The page defaults to the level 20 capture replay at step 40 (ten actual enemy/hazard drawing calls), with three sandbox directions A Spectral vector, B Holographic glass and C Electric rails. D was removed at owner request. Pick Classic comparison for the reference versus one direction or Enemy silhouettes comparison for the same A/B/C rendering with original and new silhouettes side by side. These names refer to the later standalone design study, not the earlier M6A treatments with coincident letters.

Seven M6A sequences are selectable. Use Play, single-step, timeline and quarter/half speed. "Find enemy" scans real sequences for a large instance of the selected drawing class; continuing playback shows its actual behaviour. Actor counts are drawing calls for the frame, not an inferred inventory of active enemies. They omit debris calls, waiting enemies, offscreen objects and other untagged drawing. The frame link encodes sequence and step only, not settings.

## Approved study defaults

Intense: intensity 95%, lines 125%, surfaces 135%, halo 50%. Surface activity 70%, gameplay reactive, all nine surface switches on. Tapered streak, fine vector spray and the new subtle ship trail are under the collapsed archived tools. The default trace fades within four game steps (under 0.2 seconds), with peak opacity capped at 5.5% before quadratic fade. The optional extended trace is also muted (eight steps, 7.5% cap). Stationary or nearly overlapping ghost outlines are suppressed. These are review defaults, not the game's defaults. The spectral field palette is an explicit visual choice for this study, selectable against an original-led palette. Distinct material styles, actual class accents, fragment dynamics, optional nonblack backgrounds and HUD strokes can be compared. These are original shader/Canvas-style treatments of the game's geometry, not the synthetic sandbox's exact pixels.

## Observation boundary

The existing replay driver and Game remain unchanged. Lab-only temporary method wrappers record actual game draw calls, their raw vector/spot ranges, accepted crack births, explosion births and the original line being broken by blowUpLine. Wrappers are restored in finally. Debris drawing is excluded from the live actor tags. Original silhouette mode applies material fills only to closed chains in that display list. The new default Redux silhouettes replace only tagged live enemy drawing ranges with six original chassis, fitted to their live oriented projected bounds: twin-bladed Flipper, carrier Tanker (cargo details follow actual subtype), three-prong rotary Spiker, fractured multicolour Fuseball, electrode Pulsar (charge follows actual power), and plasma dart. The actor position, orientation, depth and movement are still from the real draw. Very small collapsed actors fall back to their original lines. Player, spikes, shots, damage and untagged debris retain their underlying geometry. The new silhouettes are artwork only; they are not new collision shapes. The original vector breakage remains authoritative; added fragment trajectories are deterministic presentation effects, seeded independently of the game. Original cracks and explosion pixels remain visible. Impacts never add expanding rings. Depth-scaled particle motion is an approximation, not a new physics simulation. The field, every original actor and collision are the actual replay's geometry and behaviour. No balance, input, sound, timing, scoring, progression or save changes.

## Validation and limitations

- Seven targeted Node tests pass, including identical snapshots, display lists, sounds and events across all seven replay windows, actual draw classes, original line-break events, deterministic seek and approved defaults.
- Generated previous M6A lab is byte-identical; both standalone study sources match their generated pages.
- 280 offscreen Canvas 2D sample renders cover all seven replays, all four looks (Classic and A–C) and both silhouette choices. The new silhouette and muted trail need owner visual/feel review. Safari, phones and physical devices were not tested. Reduced motion suppresses new motion/fragment/trail effects but isn't a photosensitivity certification.
- The study omits playable input, audio and persistent settings on purpose. It is a replay review, not a new production renderer. The complete repo-wide test suite was not run in the partial source checkout.
- The original game's resources, licenses, and unresolved sound provenance remain unchanged.
