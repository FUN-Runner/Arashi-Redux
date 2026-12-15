// Writes tests/fixtures/script-levels-11-48.json: Fuseball, Pulsar and Tanker values for levels 11
// to 48 and the first doomsday levels, worked out with plain arithmetic from the formulas of the
// original script (TEXT 2128 prescript and TEXT 2129 script, quoted beside each line). It does not
// use the project's parser, so the two can be checked against each other.
import { writeFileSync } from 'node:fs';

const int = Math.trunc;
const lowerBound = (a, b) => (a < b ? b : a);     // the script's "a min b"
const upperBound = (a, b) => (a > b ? b : a);     // the script's "a max b"

export function laterRow(Level) {
  const SubLevel = (Level + 15) % 16;                                           // SubLevel = (Level+15) % 16
  const row = { level: Level, field: (Level + 15) % 16 + 1 };
  // Pulsars exist from level 17 (the "level 17" block).
  const PulsarCount = Level >= 17 ? upperBound(4 + SubLevel / 5 + Level / 10, 12) : 0;     // PulsarCount = 4 + SubLevel / 5 + Level / 10 max 12
  row.pulsars = int(PulsarCount);                                               // iPulsarCount = PulsarCount
  row.pulsarProb = int(lowerBound((Level >= 17 ? 0.7 + SubLevel / 20 : 0) * 1000, 0));    // PulsarProb = 0.7 + SubLevel / 20
  row.pulsarRot = Level >= 17 ? int(upperBound(lowerBound(upperBound(Math.pow(4 + Level / 2, 0.6), 11), 0), 100)) : 0;   // PulsarRot = (4 + Level/2) ^ 0.6 max 11
  row.pulsarSpeed = int(lowerBound((Level >= 17 ? Math.pow(Level / 20, 0.3) : 0) * 65536, 1000));   // PulsarSpeed = (Level / 20) ^ 0.3
  row.pulsarTime = Level >= 17 ? int(lowerBound(20 - Level / 20, 5)) : 0;      // PulsarTime = 20 - Level / 20 min 5
  // Fuseballs: 2 on levels 11 to 16, none on 17 and 18, (Level / 3) ^ 0.7 max 6 from 19.
  const FuseCount = Level >= 19 ? upperBound(Math.pow(Level / 3, 0.7), 6) : Level >= 17 ? 0 : Level >= 11 ? 2 : 0;
  row.fuseballs = int(FuseCount);                                               // iFuseCount = FuseCount
  row.fuseProb = int(lowerBound((Level >= 11 ? 0.5 + SubLevel / 15 : 0) * 1000, 0));       // FuseProb = 0.5 + SubLevel / 15
  row.fuseWarpP = int(lowerBound((Level >= 11 ? upperBound(Level / 100, 0.5) : 0) * 10, 0));   // FuseWarpP = Level / 100 max 0.5; iFuseWarpP = *10
  row.fusePlayerPlus = int(lowerBound((Level >= 11 ? upperBound(Level / 40, 0.9) : 0) * 100, 0)); // FusePlayerPlus = Level / 40 max 0.9; *100
  // Tankers: Pulsar Tankers from level 40, Fuseball Tankers from level 33.
  const PulsarTankCount = Level >= 40 ? Math.pow(SubLevel, 0.3) + 2 : 0;       // PulsarTankCount = SubLevel ^ 0.3 + 2
  const FuseTankCount = Level >= 33 ? Math.pow(SubLevel, 0.3) + 2 - PulsarTankCount / 2 : 0;   // FuseTankCount = SubLevel ^ 0.3 + 2 - PulsarTankCount / 2
  // FlipTankCount = (SubLevel - 1) ^ 0.7 - FuseTankCount / 2; the shipped pow gives minus infinity for a negative base.
  const FlipTankCount = (SubLevel - 1 < 0 ? -Infinity : Math.pow(SubLevel - 1, 0.7)) - FuseTankCount / 2;
  row.flipTankers = int(lowerBound(FlipTankCount, 0));                         // iTank[0].count = FlipTankCount min 0
  row.fuseTankers = int(lowerBound(FuseTankCount, 0));                         // iTank[1].count = FuseTankCount min 0
  row.pulsarTankers = int(lowerBound(PulsarTankCount, 0));                     // iTank[2].count = PulsarTankCount min 0
  row.flippers = int(lowerBound(upperBound(4 + SubLevel / 3 + Level / 8 - PulsarCount / 3, 16), 0));   // FlipperCount = 4 + SubLevel / 3 + Level / 8 - PulsarCount / 3 max 16
  row.total = row.flippers + row.fuseballs + row.pulsars + row.flipTankers + row.fuseTankers + row.pulsarTankers;
  row.doomsday = Level > 96 ? 1 : 0;                                            // iDoomsday = (Level > 96)
  return row;
}

if (process.argv[1] && process.argv[1].endsWith('make-level-table-11-48.mjs')) {
  const rows = [];
  for (let n = 11; n <= 48; n++) rows.push(laterRow(n));
  for (const n of [96, 97, 98]) rows.push(laterRow(n));
  writeFileSync(new URL('./script-levels-11-48.json', import.meta.url), JSON.stringify({ source: 'Formulas of TEXT 2128 + TEXT 2129 (Arashi 1.1.1), evaluated by tests/fixtures/make-level-table-11-48.mjs', rows }, null, 1) + '\n');
  console.table(rows.map((r) => ({ L: r.level, fl: r.flippers, fu: r.fuseballs, pu: r.pulsars, tkF: r.flipTankers, tkU: r.fuseTankers, tkP: r.pulsarTankers, tot: r.total, puRot: r.pulsarRot, puT: r.pulsarTime, warp: r.fuseWarpP, plus: r.fusePlayerPlus })));
}
