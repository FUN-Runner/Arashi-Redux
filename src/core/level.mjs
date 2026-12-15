// SPDX-License-Identifier: GPL-2.0-only
// Level definition. Translated from STResource.c (STLoadLevel) and STStruct.h, Arashi 1.1.1,
// Copyright (c) 1991-1993 Juri Munkki (MIT). Values come from the original game script.
import { ArashiScript } from './script.mjs';

// The shipped code stores the script's values into int and long fields by truncation toward zero
// (SANE FTINTX, then FX2I or FX2L). No value of the shipped script is NaN or infinite at this
// point: the one candidate, FlipTankCount on levels 1, 17, 33..., is minus infinity from pow and
// becomes 0 through "min 0". The guard is for edited scripts only.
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
    fuCount: ev('iFuseCount'), puCount: ev('iPulsarCount'),
    spPoints: ev('iSpikerPoints'), spProb: ev('iSpikerProb'), spSpeed: ev('iSpikerSpeed'), spStart: ev('iSpikerStart'),
    spTop: ev('iSpikerTop'), spPlasma: ev('iSpikerPlasma'), spPlSpeed: ev('iSpikerPlSpeed'), spPlPoints: ev('iSpikerPlPoints'),
    spSpikePoints: ev('iSpikerSpikePoints'), spColor: [0, 1, 2].map((n) => ev(`iSpikerColor[${n}]`)),
    boredomCount: ev('iBoredomCount'), boredProb: ev('iBoredProb'), endTimer: ev('iEndTimer'),
    showSpikesMsg: ev('iShowSpikesMsg'), doomsday: ev('iDoomsday'),
    allowArcadeRestart: ev('iAllowArcadeRestart'),
    activeCount: 0, totalCount: 0, starCount: 0, edgeCount: 0, probIncrease: 0,
  };
  // What the original would also send on this level but is not simulated yet: Fuseballs,
  // Pulsars and the Tankers that carry them. Flippers, Flipper Tankers and Spikers are simulated.
  level.omitted = {
    fuseTankers: Math.max(0, level.tk[1].count), pulsarTankers: Math.max(0, level.tk[2].count),
    fuseballs: Math.max(0, level.fuCount), pulsars: Math.max(0, level.puCount),
  };
  level.tk[1].count = 0;
  level.tk[2].count = 0;
  // Original: totalCount = flCount + fuCount + puCount + all tanker counts. Enemies that are not
  // simulated cannot be destroyed, so they are left out of the count.
  level.totalCount = level.flCount + level.tk[0].count;
  return level;
}
