// SPDX-License-Identifier: GPL-2.0-only
// Level definition. Translated from STResource.c (STLoadLevel) and STStruct.h, Arashi 1.1.1,
// Copyright (c) 1991-1993 Juri Munkki (MIT). Values come from the original game script.
import { ArashiScript } from './script.mjs';

// C stores the script's doubles into int and long fields by truncation. A NaN result
// (FlipTankCount on levels 1, 17, 33...) is taken as 0; see docs/M1_FIDELITY.md.
function toInt(value) { return Number.isFinite(value) ? Math.trunc(value) : 0; }

export function createLevelScript(data, random) {
  return new ArashiScript(data.prescript + data.script, random);
}

export function loadLevel(script, number) {
  script.loadLevel(number);
  script.write('DEPTH', 120);
  const ev = (name) => toInt(script.evaluate(name));
  const tank = (n) => ({ points: ev(`iTank[${n}].points`), count: ev(`iTank[${n}].count`), prob: ev(`iTank[${n}].prob`), speed: ev(`iTank[${n}].speed`), color: ev(`iTank[${n}].color`) });
  const level = {
    lvNumber: number,
    lvField: ev('iLevelField'), lvColor: ev('iLevelColor'), lvBonus: ev('iLevelBonus'),
    lvStBonus: ev('iLevelStartBonus'), lvNext: ev('iLevelNext'),
    plMaxMove: ev('iPlayerMaxMove'), plSuperZaps: ev('iPlayerSuperZaps'),
    shSpeed: ev('iShotSpeed'), shPower: ev('iShotPower'),
    shColor: [0, 1, 2, 3, 4].map((n) => ev(`iShotColor[${n}]`)),
    flPoints: ev('iFlipperPoints'), flCount: ev('iFlipperCount'), flProb: ev('iFlipperProb'),
    flSpeed: ev('iFlipperSpeed'), flRot: ev('iFlipperRot'), flColor: ev('iFlipperColor'),
    tk: [tank(0), tank(1), tank(2)],
    fuCount: ev('iFuseCount'), puCount: ev('iPulsarCount'), spProb: ev('iSpikerProb'),
    boredomCount: ev('iBoredomCount'), boredProb: ev('iBoredProb'), endTimer: ev('iEndTimer'),
    showSpikesMsg: ev('iShowSpikesMsg'), doomsday: ev('iDoomsday'),
    allowArcadeRestart: ev('iAllowArcadeRestart'),
    activeCount: 0, totalCount: 0, starCount: 0, edgeCount: 0, probIncrease: 0,
  };
  // What the original would also send on this level but this slice does not simulate yet.
  level.omitted = {
    tankers: level.tk.reduce((n, t) => n + Math.max(0, t.count), 0),
    fuseballs: Math.max(0, level.fuCount), pulsars: Math.max(0, level.puCount), spikers: level.spProb > 0,
  };
  // M1 simulates Flippers only, so only they count toward clearing the level.
  // Original: totalCount = flCount + fuCount + puCount + all tanker counts.
  level.totalCount = level.flCount;
  return level;
}
