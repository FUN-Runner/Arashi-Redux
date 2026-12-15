// SPDX-License-Identifier: GPL-2.0-only
// Arcade progress and local statistics (M4A). Pure: validation, defaults and the rules for what a
// finished game changes; storage is in src/app/storage.mjs (its own key, so builds that know nothing
// of it never overwrite it).
//
// Arcade progress. The original keeps highestLastLevel in a static variable (GameLoop.c): the last
// level completed in the previous game of any mode, forgotten when the program quits; the level select
// then offers Arcade starts up to it (at least 9, STLevelSelect.c CreateStable).
//   'saved' (default, PMO ruling): the highest level ever completed in an Arcade game, kept between
//           visits. Practice games, title demos and review starts (?level, ?seed) never change it.
//   'session' (the original rule): last game's completed level, any mode, until the page is closed.
// Either way the Arcade list keeps its original shape (the level script's Arcade starts, at least up
// to 9, CreateStable's drop-last rule),
// start bonuses and ranking are unchanged, and nothing is ever unlocked that was not completed.

export const PROGRESS_VERSION = 1;
export const PROGRESSIONS = ['saved', 'session'];
const MAX_LEVEL = 32000;
const isWhole = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;

export function defaultProgress() {
  return {
    version: PROGRESS_VERSION,
    arcadeHighest: null,                       // highest Arcade level completed; null: none yet
    stats: { games: { arcade: 0, practice: 0 }, levelsCleared: 0, highestLevel: { arcade: 0, practice: 0 }, steps: 0, assistedGames: 0 },
  };
}

// Repairs what it can and reports the rest; never invents progress.
export function checkProgress(raw) {
  const def = defaultProgress(), problems = [];
  if (raw === null || raw === undefined) return { progress: def, problems };
  if (typeof raw !== 'object' || raw.version !== PROGRESS_VERSION) return { progress: def, problems: ['progress: unknown version or shape'] };
  const out = defaultProgress();
  if (raw.arcadeHighest === null || isWhole(raw.arcadeHighest, 0, MAX_LEVEL)) out.arcadeHighest = raw.arcadeHighest;
  else problems.push('progress.arcadeHighest');
  const s = raw.stats;
  if (s && typeof s === 'object') {
    for (const m of ['arcade', 'practice']) {
      if (s.games && isWhole(s.games[m], 0, 1e9)) out.stats.games[m] = s.games[m]; else problems.push('progress.stats.games.' + m);
      if (s.highestLevel && isWhole(s.highestLevel[m], 0, MAX_LEVEL)) out.stats.highestLevel[m] = s.highestLevel[m]; else problems.push('progress.stats.highestLevel.' + m);
    }
    for (const k of ['levelsCleared', 'steps', 'assistedGames']) if (isWhole(s[k], 0, 1e12)) out.stats[k] = s[k]; else problems.push('progress.stats.' + k);
  } else problems.push('progress.stats');
  return { progress: out, problems };
}

// What a finished game changes. game: { restart, startLevel, lastLevel (the level it ended on),
// completed (the highest level completed: lastLevel - 1, as the original), steps, assisted }.
// kind: 'normal', or 'review' / 'demo', which change nothing. Returns a new progress record.
export function recordGame(progress, game, kind = 'normal') {
  if (kind !== 'normal') return progress;
  const p = JSON.parse(JSON.stringify(progress)), mode = game.restart ? 'practice' : 'arcade';
  if (mode === 'arcade' && isWhole(game.completed, 0, MAX_LEVEL)) p.arcadeHighest = Math.max(p.arcadeHighest ?? 0, game.completed);
  p.stats.games[mode]++;
  p.stats.levelsCleared += Math.max(0, game.lastLevel - game.startLevel);
  p.stats.highestLevel[mode] = Math.max(p.stats.highestLevel[mode], game.lastLevel);
  p.stats.steps += Math.max(0, game.steps | 0);
  if (game.assisted) p.stats.assistedGames++;
  return p;
}

// A level completed during an Arcade game (M4A reliability pass): the progress is written the moment
// the next level begins, not only when the game ends, so closing or reloading the page mid-game keeps
// it. completed is what the original would record if the game ended there (GameLoop.c
// highestLastLevel = lvNumber - 1). Only ever raises arcadeHighest; statistics wait for the game's end.
// Returns the same object when nothing changes.
export function checkpointArcade(progress, completed) {
  if (!isWhole(completed, 0, MAX_LEVEL) || (progress.arcadeHighest ?? -1) >= completed) return progress;
  return { ...JSON.parse(JSON.stringify(progress)), arcadeHighest: completed };
}

// The highestLastLevel the level select gets.
export function arcadeLimit(progress, sessionHighest, progression) {
  if (progression === 'session') return sessionHighest;
  return Math.max(9, progress.arcadeHighest ?? 0);
}

export function resetProgress(progress) { return { ...JSON.parse(JSON.stringify(progress)), arcadeHighest: null }; }
export function resetStats(progress) { return { ...JSON.parse(JSON.stringify(progress)), stats: defaultProgress().stats }; }
