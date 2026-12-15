// Writes tests/fixtures/script-levels-1-10.json: the level values for levels 1 to 10, worked out
// with plain arithmetic from the formulas of the original script (TEXT 2128 prescript and
// TEXT 2129 script, quoted beside each line). It does not use the project's script parser, so
// the two can be checked against each other.
import { writeFileSync } from 'node:fs';

const DEPTH = 120, int = Math.trunc;
const lowerBound = (a, b) => (a < b ? b : a);     // the script's "a min b"
const upperBound = (a, b) => (a > b ? b : a);     // the script's "a max b"

export function levelRow(Level) {
  const SubLevel = (Level + 15) % 16;                                           // SubLevel = (Level+15) % 16
  const row = { level: Level };
  row.field = upperBound(lowerBound((Level + 15) % 16 + 1, 1), 16);            // iLevelField = (iLevelNumber + 15) % 16 + 1 min 1 max 16
  row.color = int(upperBound(lowerBound((Level + 15) / 16, 1), 6));            // iLevelColor = ((iLevelNumber+15) / 16) min 1 max 6
  row.levelBonus = 100 * Math.floor((Level + 15) / 16);                        // iLevelBonus = 100 * int((iLevelNumber+15) / 16)
  row.startBonus = 500 * Math.floor(Math.pow(Level, 1.5)) - 500;               // iLevelStartBonus = 500 * int(iLevelNumber^1.5) - 500
  row.flippers = int(lowerBound(upperBound(4 + SubLevel / 3 + Level / 8 - 0 / 3, 16), 0));   // FlipperCount = 4 + SubLevel / 3 + Level / 8 - PulsarCount / 3 max 16 (no Pulsars before level 17)
  row.flipperProb = int(lowerBound((1 + SubLevel / 15) * 1000, 0));            // FlipperProb = 1 + SubLevel / 15; iFlipperProb = FlipperProb * 1000 min 0
  row.flipperRot = int(upperBound(lowerBound(upperBound(Math.pow(4 + Level / 1.5, 0.7), 12), 0), 100));   // FlipperRot = (4 + Level/1.5) ^ 0.7 max 12
  row.flipperSpeed = int(lowerBound(Math.pow(1.0 + Level / 12, 0.3) * 65536, 1000));          // FlipperSpeed = (1.0 + Level / 12) ^ 0.3
  // FlipTankCount = (SubLevel - 1) ^ 0.7 - FuseTankCount / 2. On level 1 the base is -1; the shipped
  // library pow answers that with minus infinity (disassembly, docs/M2A_FIDELITY.md).
  const tankCount = (SubLevel - 1 < 0 ? -Infinity : Math.pow(SubLevel - 1, 0.7)) - 0 / 2;
  row.tankers = int(lowerBound(tankCount, 0));                                 // iTank[0].count = FlipTankCount min 0
  row.tankerProb = int(lowerBound((0.3 + SubLevel / 20) * 1000, 0));           // FlipTankProb = 0.3 + SubLevel / 20
  row.tankerSpeed = int(lowerBound(Math.pow(1.0 + Level / 12, 0.4) * 65536, 1000));           // FlipTankSpeed = (1.0 + Level / 12) ^ 0.4
  const spikeTop = upperBound(lowerBound(DEPTH * 0.1, DEPTH * 0.05), DEPTH);   // SpikeTop = DEPTH * 0.1; iSpikerTop = SpikeTop min (DEPTH * 0.05) max DEPTH
  row.spikerTop = int(spikeTop);
  const spikerProb = (0.5 + SubLevel / 32) * (SubLevel > 3 ? 1 : 0);           // SpikerProb = (0.5 + SubLevel / 32) * (SubLevel > 3)
  row.spikerProb = int(upperBound(lowerBound((spikeTop < DEPTH ? 1 : 0) * spikerProb * 100, 0), 200));   // iSpikerProb = (iSpikerTop < DEPTH) * SpikerProb * 100 min 0 max 200
  const spikeStart = DEPTH - lowerBound((SubLevel - 2) * DEPTH / 15, 0);       // SpikeStart = DEPTH - ((SubLevel - 2) * DEPTH / 15 min 0)
  row.spikeStart = int(upperBound(lowerBound(spikeStart, DEPTH * 0.05), DEPTH));              // iSpikerStart = SpikeStart min (DEPTH * 0.05) max DEPTH
  row.spikerSpeed = int(lowerBound(upperBound(1 + Level / 40, 2.5) * 65536, 10000));          // SpikerSpeed = 1 + Level / 40 max 2.5
  row.endTimer = int(lowerBound(upperBound(3.2 / Level, 1.5) * 60, 1));        // EndTimer = 3.2 / Level max 1.5; iEndTimer = EndTimer * 60 min 1
  row.boredomCount = int(upperBound(2 + Level / 10, 7));                       // BoredomCount = 2 + Level / 10 max 7
  row.boredProb = int(lowerBound((1.0 + Level / 32) * 2000, 0));               // BoredProb = 1.0 + Level / 32
  row.showSpikesMsg = (Level > 3 ? 1 : 0) - (Level > 8 ? 1 : 0);               // iShowSpikesMsg = (Level > 3) - (Level > 8)
  return row;
}

if (process.argv[1] && process.argv[1].endsWith('make-level-table.mjs')) {
  const rows = [];
  for (let n = 1; n <= 10; n++) rows.push(levelRow(n));
  writeFileSync(new URL('./script-levels-1-10.json', import.meta.url), JSON.stringify({ source: 'Formulas of TEXT 2128 + TEXT 2129 (Arashi 1.1.1), evaluated by tests/fixtures/make-level-table.mjs', rows }, null, 1) + '\n');
  console.table(rows.map((r) => ({ L: r.level, field: r.field, fl: r.flippers, tk: r.tankers, spProb: r.spikerProb, spStart: r.spikeStart, spSpeed: r.spikerSpeed, end: r.endTimer, msg: r.showSpikesMsg, rot: r.flipperRot, stB: r.startBonus })));
}
