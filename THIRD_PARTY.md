# Third-party credits and provenance

## Recovered original Arashi
- Juri Munkki and Project STORM contributors; original Macintosh Arashi.
- Upstream: https://github.com/pulkomandy/Arashi/tree/9478ac6a1786c46b23c122a8f414b0e552576f41
- License: MIT; original notice in research/ARASHI-LICENSE.txt.
- Used: recovered SPCE geometry and CLOT palette data in research/arashi-resource-inventory.json and embedded geometry lab; source-guided geometry implementation.
- Modification: resource extraction to JSON and browser projection/input adaptation. Resource version 1.1d2, not yet verified against final 1.1.1.

- Also used: `research/skit-decode.mjs`, a decoder for the original Sound Kit resources written for this project from the MIT sources `Huffman.c`, `DataFiles.c` and `SoundKit.c` (format only; no upstream code copied). No sound data is stored in this repository.
- Verified 2026-12-14: SPCE, CLOT, GNRL and TEXT 2128 are byte-identical to the shipped 1.1.1 application (docs/M0_VALIDATION.md).

## Planned / not yet imported
- ArashiJS — https://github.com/stephank/arashi-js/tree/cb8c908591e8c73cd23508d177c9803325b7d12b — GPL v2. Existing vector toolkit, browser geometry, enemy subset, audio WAV conversions. Confirm contributor notices and file-level provenance; no files imported as of this policy change.
- Tempest2021 — https://github.com/dabalroman/tempest2021 — reference only; code license not found. No files imported.

Update this register on each import. See docs/LICENSING.md.
