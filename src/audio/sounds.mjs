// SPDX-License-Identifier: GPL-2.0-only
// The original sound inventory and the calls the game makes, as data. Pure; no audio here.
// From the STORM Sound Kit (SoundKit.c, "Sound Kit" document) and the PlayA/PlayB calls of Arashi
// 1.1.1, Copyright (c) 1990-1994 Juri Munkki and the Project STORM team (MIT).
//
// Sound numbers follow the alphabetical order of the original sound files (enum in STORM.h).
// LENGTHS are the original sample counts (SKIT 1001, played at 11127.27 Hz). They are kept as timing
// data only: how long a channel stays busy decides which later sounds the original drops. No sample
// data of the original is used anywhere in this project.

export const SOUND_IDS = ['Blast', 'Blow', 'Bonk', 'Dziung', 'PhazerIn', 'PhazerOut', 'FallYell', 'FallZap', 'FlyThru',
  'Phazer2', 'Splitter', 'Springy', 'Swish', 'Swoosh', 'Whiz', 'Zroom', 'ZZFreeLife', 'ZZSuperZap'];

export const ORIGINAL_RATE = 22254.5455 / 2;    // KHZ22 with every sample written twice (SoundKit.c)

export const LENGTHS = {
  Blast: 34096, Blow: 7546, Bonk: 4356, Dziung: 11123, PhazerIn: 3008, PhazerOut: 3844, FallYell: 16700, FallZap: 6152,
  FlyThru: 48640, Phazer2: 3177, Splitter: 7648, Springy: 7078, Swish: 12699, Swoosh: 8567, Whiz: 5496, Zroom: 12256,
  ZZFreeLife: 5968, ZZSuperZap: 19067,
};

// Seconds a sound keeps its channel busy in the original: the kit plays whole blocks of 256 source
// samples (512 bytes at 22 kHz), so the count is rounded up to a block.
export function originalSeconds(id) {
  return Math.ceil(LENGTHS[id] / 256) * 256 / ORIGINAL_RATE;
}

// Every call that 1.1.1 can reach, in the form used by sound(): 'A999' = PlayA(sound, 999), '!' marks
// a call made only when the "No Loud Sounds" option is off. "where" names the original function.
export const CALLS = [
  { id: 'Blast', calls: ['A999', 'B999!'], where: 'Flashmain.c HitBlast (title lightning)' },
  { id: 'PhazerOut', calls: ['B0'], where: 'RectZoom.c (zoom box arrives)' },
  { id: 'PhazerIn', calls: ['A0', 'B0'], where: 'STLevelSelect.c DoLevelSelect (level chosen)' },
  { id: 'PhazerIn', calls: ['A2'], where: 'STPlayer.c WannaShoot (shot fired)' },
  { id: 'Bonk', calls: ['A1'], where: 'STPlayer.c UpdatePlayer (lane change)' },
  { id: 'ZZSuperZap', calls: ['B998', 'A998!'], where: 'STPlayer.c UpdatePlayer (superzapper)' },
  { id: 'ZZFreeLife', calls: ['B999', 'A999!'], where: 'STPlayer.c IncreaseScore (extra ship; the A call only when not flying)' },
  { id: 'FallYell', calls: ['B999', 'A999!'], where: 'STPlayer.c PlayerCapture (Flipper)' },
  { id: 'FallZap', calls: ['B999', 'B999!'], where: 'STPlayer.c PlayerCapture (Pulsar, Fuseball: both calls on B)' },
  { id: 'PhazerOut', calls: ['B999', 'A999'], where: 'STPlayer.c PlayerCapture (plasma)' },
  { id: 'FallZap', calls: ['B999', 'A999!'], where: 'STPlayer.c PlayerCapture (spike)' },
  { id: 'Blow', calls: ['B100'], where: 'STPlayer.c UpdatePlayer (ship reaches the bottom)' },
  { id: 'FlyThru', calls: ['A999', 'B999!'], where: 'STFlyThru.c STFlyThruLoop (level cleared)' },
  { id: 'Swoosh', calls: ['B10'], where: 'STFlipper.c (Flipper destroyed)' },
  { id: 'Zroom', calls: ['B11'], where: 'STTanker.c (Tanker splits)' },
  { id: 'Dziung', calls: ['B0'], where: 'STSpikes.c KillSpiker, BlowPlasma' },
  { id: 'Whiz', calls: ['B0'], where: 'STSpikes.c UpdateSpikes (plasma reaches the rim)' },
  { id: 'Blow', calls: ['B11'], where: 'STFuseBalls.c (Fuseball destroyed)' },
  { id: 'Splitter', calls: ['B13'], where: 'STPulsar.c (Pulsar destroyed)' },
  { id: 'Phazer2', calls: ['B9'], where: 'STPulsar.c UpdatePulsars (pulse, every 32 steps)' },
  { id: 'Bonk', calls: ['A1'], where: 'Highscores.c ScrollScores (each scroll step)' },
  { id: 'Springy', calls: ['A1'], where: 'Highscores.c GetInitials (letter taken)' },
  { id: 'Whiz', calls: ['B1'], where: 'Highscores.c GetInitials (letter deleted)' },
  { id: 'Bonk', calls: ['A1'], where: 'Highscores.c GetInitials (letter typed)' },
];

// Not reachable in 1.1.1: Swish has no call; LogoEffects.c (Blow) and STDemoMode.c (Blast) are not
// called; GameEvent.c plays PhazerOut + Bonk when Tab or an arrow key switches the mouse mode, which
// this port does on the options page instead.
export const UNREACHED = ['Swish'];

// 'B999!' -> { channel: 'B', id, priority: 999, loud: true }
export function parseCall(id, spec) {
  const m = /^([AB])(\d+)(!?)$/.exec(spec);
  if (!m) throw Error('Bad sound call ' + spec);
  return { channel: m[1], id, priority: Number(m[2]), loud: m[3] === '!' };
}
