# Source audit and fidelity policy

## Primary: Arashi
https://github.com/pulkomandy/Arashi (master)
Repository README explicitly supersedes older shareware terms; root MIT license copyright 1992–1993 Juri Munkki. Preserve license and applicable author notices. Verify provenance of individual assets before redistribution.

Initial tree audit: C gameplay modules STPlayer, STFlipper, STFuseBalls, STPulsar, STTanker, STSpikes, STShots, STFlyThru, GameLoop, Shapes, STResource; VA vector toolkit; level scripts (Arashi Script and Full Arashi Script); script compiler Parser.c; original sound data; level editor; manuals. Several .rsrc and classic application files are zero bytes. Investigate __MACOSX AppleDouble entries and original distribution archives rather than assuming data missing. Classic Think C and Macintosh APIs are platform-specific; translate gameplay logic, not the OS.

Initial verified observations: GameLoop.c handles level bonuses, flythrough, practice-only counts and distinct arcade/practice high-score resources. STPlayer.c has mouse sensitivity, four key actions (right/left/fire/zap), replay seed and move data, free life interval 20000 and MAXLIVES 5 (verify exact semantics). Arashi Script contains level-dependent formulas and restart flags. Do not assume script variants or duplicate source files are canonical; compare release 1.1.1 behavior.

## Secondary: Tempest2021
https://github.com/dabalroman/tempest2021 (master)
JavaScript remake using three.js 0.128, Vue 2, webpack/Vue CLI. Tree includes surface geometry, enemy classes, projectile managers, renderers, input, audio, level and score screens. Useful conceptual reference for separation of surface, simulation and presentation. README identifies sounds from Freesound and VectorBattle font as non-commercial freeware; no repository code license found in root metadata or recursive tree. Do not copy its code, models, font, sounds or other assets without verified permission. Not a drop-in Arashi port and not chosen as engine base. Independently implement browser techniques from general principles. If permission is obtained, reconsider selective reuse.

## Further research / acceptance gate
- Pin exact upstream commits, inventory AppleDouble resources and identify original shape/level data, timing, palettes, sound format and license provenance.
- Compare original playable release or reliable footage/manuals; record discrepancies and unknowns.
- Search other GPLv2-compatible Arashi/Tempest ports and vector engines; document license, exact revision, useful modules and risks before copying.
- Create fidelity matrix with source file/function, expected behavior, implementation/test and evidence. Original Arashi outranks secondary projects.
- No original game binaries or third-party assets imported yet. No gameplay code or tests exist yet.

## Additional reference: ArashiJS
https://github.com/stephank/arashi-js — pinned cb8c908591e8c73cd23508d177c9803325b7d12b. README states incomplete JS/HTML5 port of Arashi, GPL v2. Includes grid, vector toolkit, sounds as WAV, enemy subset and resource extraction tools. Priority reuse candidate under the owner-approved GPLv2 software policy; no code/assets imported yet. HACKING.md identifies snd/ as original WAV PCM sound conversions. Audit attribution, file-level provenance and source compatibility, then selectively reuse suitable components. Original Macintosh Arashi remains authoritative. See docs/LICENSING.md and THIRD_PARTY.md.

## Original-release reference candidates
- https://www.macintoshrepository.org/5615-arashi-including-s-t-o-r-m- lists Arashi 1.1.1 and a separate ArashiSource11d2 archive; useful for reconciling version difference. Archive not downloaded or executed here.
- https://macemu.com/run/arashi/ offers an emulated original; version and behavior not yet independently confirmed.
- https://systemless.org/arashi/ provides browser emulation; verify exact release before using as parity evidence.
- https://www.youtube.com/watch?v=xad6Rw97igo original Mac OS 9 gameplay footage candidate; not yet frame-analyzed.

## Original release located (2026-12-14)
Shipped Arashi 1.1.1 application: `arashi1.11.cpt.hqx`, Juri Munkki's macgifts posting of 1 Sep 1994, SHA-256 `531536b1248cc15aab0aeb0bf99ea1d25a3beb7aacc98ef6712500f0b592e44e`, via https://discmaster.textfiles.com (UMich archive `mac/game/arcade/`). Application resource fork SHA-256 `a92617a42d3adf806e7947fa4c5188390fc3141b57bdde80294225a98839b97e`, `vers` 1.1.1 final. Inspected only; not imported and not executed. Comparison in docs/M0_VALIDATION.md. The systemless.org and vintageapplemac.com copies are Arashi 1.1, not 1.1.1; macemu.com states it hosts 1.1.
