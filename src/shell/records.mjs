// SPDX-License-Identifier: GPL-2.0-only
// Score tables, saved games and settings: validation and defaults, independent of any storage.
// The defaults are the shipped resources: SCOR 128 / 129 (tables), SVGM 128 / 129 (saved games).
import { presetBindings, validKeys, validMouse, validPad, DEFAULT_PAD, PRESETS } from '../app/bindings.mjs';

export const RECORDS_VERSION = 1;
export const SETTINGS_VERSION = 6;
export const AUTOFIRE_NAMES = ['off', 'toggle', 'always'];
export const PROGRESSION_NAMES = ['saved', 'session'];
export const AUDIO_MIXING = ['classic', 'layered'];
export const SOUND_SET_NAMES = ['original', 'authored'];
export const LOOK_NAMES = ['classic', 'redux'];
export const BACKGROUND_NAMES = ['black', 'subtle', 'dynamic'];
export const REDUCE_FLASHING_NAMES = ['auto', 'off', 'on', 'strict'];
export const TITLE_NAMES = ['classic', 'rule', 'outline', 'segment'];
export const MOUSE_MODE_NAMES = ['right-clockwise', 'left-clockwise', 'up-clockwise', 'down-clockwise', 'directional'];

const isInt = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;

export function defaultRecords(data) {
  return {
    version: RECORDS_VERSION,
    scores: { arcade: data.scoreTables.arcade.map((e) => ({ ...e })), practice: data.scoreTables.practice.map((e) => ({ ...e })) },
    saved: { arcade: { ...data.savedGames.arcade }, practice: { ...data.savedGames.practice } },
  };
}

export function defaultSettings() {
  return {
    version: SETTINGS_VERSION, mouseMode: 'right-clockwise', sensitivity: 4, reverseKeys: false, restart: 0, showFuseScores: true,
    // Sound (M3B). Sound on and loud sounds on, as DFLT 128 of the shipped game (soundOff 0, noLoudSounds 0).
    masterVolume: 70, sfxVolume: 100, muted: false, loudSounds: true, audioMixing: 'classic', soundSet: 'original',
    // Display (M3C, owner approval 2026-12-15): the Classic renderer, the Dynamic background and title
    // B by default; Redux optional with the PMO's starting values. Reduced flashing follows the system's
    // reduced-motion setting unless set. explicit: the display settings the player has chosen; every
    // other display setting follows the current defaults, so a later change of default reaches it.
    ...visualDefaults(), explicit: [],
    // Controls and play (M4A). The original rotary mouse default and the M1 keys are kept.
    ...controlDefaults(),
  };
}

export function controlDefaults() {
  const b = presetBindings('modern');
  return {
    controlPreset: 'modern', keys: b.keys, mouseButtons: b.mouse, wheel: true, reverseWheel: false,
    pad: { ...DEFAULT_PAD, buttons: { ...DEFAULT_PAD.buttons } }, autofire: 'off', progression: 'saved', autoResume: false, hudInfo: false,
  };
}

// A table must have 51 entries of a whole score (0 to 2^31-1) and a name of up to six characters.
export function validTable(t) {
  return Array.isArray(t) && t.length === 51 && t.every((e) => e && isInt(e.score, 0, 2147483647) && typeof e.name === 'string' && e.name.length <= 6);
}

export function validSaved(r, restart) {
  return !!r && isInt(r.lvnum, 1, 32000) && isInt(r.doomsday, 0, 1) && isInt(r.score, 0, 2147483647) && isInt(r.lives, 0, 8)
    && isInt(r.freelives, 0, 2147483647) && r.restart === restart && isInt(r.flags, 0, 0x7fff) && isInt(r.numZaps, -1, 9);
}

// Repairs what it can and reports the rest; never throws on bad input.
export function checkRecords(raw, data) {
  const def = defaultRecords(data), problems = [];
  if (!raw || typeof raw !== 'object' || raw.version !== RECORDS_VERSION) {
    if (raw !== null && raw !== undefined) problems.push('records: unknown version or shape');
    return { records: def, problems };
  }
  const out = { version: RECORDS_VERSION, scores: {}, saved: {} };
  for (const [mode, restart] of [['arcade', 0], ['practice', 1]]) {
    const t = raw.scores && raw.scores[mode];
    if (validTable(t)) out.scores[mode] = t.map((e) => ({ score: e.score, name: e.name.padEnd(6, ' ') }));
    else { out.scores[mode] = def.scores[mode]; problems.push(`scores.${mode}: invalid, defaults used`); }
    const s = raw.saved && raw.saved[mode];
    if (validSaved(s, restart)) out.saved[mode] = { lvnum: s.lvnum, doomsday: s.doomsday, score: s.score, lives: s.lives, freelives: s.freelives, restart, flags: s.flags, numZaps: s.numZaps };
    else { out.saved[mode] = def.saved[mode]; problems.push(`saved.${mode}: invalid, default used`); }
  }
  return { records: out, problems };
}

// Settings version 1 (M2A input options) had only the three control choices; version 2 (M3A) added
// the mode and Show Fuseball Scores; version 3 (M3B) sound; version 4 (the M3C review candidate) the
// display settings; version 5 (M3C final) records which display settings were chosen.
export const VISUAL_KEYS = ['look', 'background', 'glow', 'thickness', 'particles', 'trails', 'reduceFlashing', 'titleTreatment'];
export function visualDefaults() {
  return { look: 'classic', background: 'dynamic', glow: 40, thickness: 125, particles: 40, trails: 0, reduceFlashing: 'auto', titleTreatment: 'outline' };
}
// What the M3C review candidate (settings v4) used as defaults. It saved every value, so a v4 value is
// taken as the player's choice only when it differs from these; equal values get today's defaults.
export const V4_VISUAL_DEFAULTS = { look: 'classic', background: 'black', glow: 50, thickness: 150, particles: 40, trails: 0, reduceFlashing: 'auto', titleTreatment: 'classic' };
// The exact original presentation, for purists: Classic renderer, black background, original title.
export const ORIGINAL_PRESET = { look: 'classic', background: 'black', titleTreatment: 'classic' };

function audioDefaults(def) {
  return { masterVolume: def.masterVolume, sfxVolume: def.sfxVolume, muted: def.muted, loudSounds: def.loudSounds, audioMixing: def.audioMixing, soundSet: def.soundSet };
}

export function checkSettings(raw) {
  const def = defaultSettings(), problems = [];
  if (!raw || typeof raw !== 'object') return { settings: def, problems, migrated: false };
  let migrated = false;
  const src = { ...raw };
  if (raw.version === undefined || raw.version === 1) { migrated = true; src.restart = 0; src.showFuseScores = true; }
  if (raw.version === undefined || raw.version === 1 || raw.version === 2) { migrated = true; Object.assign(src, audioDefaults(def)); }
  if (raw.version === undefined || raw.version === 1 || raw.version === 2 || raw.version === 3) { migrated = true; Object.assign(src, visualDefaults(), { explicit: [] }); }
  else if (raw.version === 4) { migrated = true; src.explicit = VISUAL_KEYS.filter((k) => raw[k] !== undefined && raw[k] !== V4_VISUAL_DEFAULTS[k]); }
  // Up to version 5, "Reverse keys and wheel" was one box: it now sets both reversals.
  if (raw.version === undefined || (raw.version >= 1 && raw.version <= 5)) { migrated = true; Object.assign(src, controlDefaults(), { reverseWheel: !!raw.reverseKeys }); }
  else if (raw.version !== SETTINGS_VERSION) { problems.push('settings: unknown version'); return { settings: def, problems, migrated: false }; }
  const out = { ...def };
  if (MOUSE_MODE_NAMES.includes(src.mouseMode)) out.mouseMode = src.mouseMode; else if (src.mouseMode !== undefined) problems.push('settings.mouseMode');
  if ([2, 3, 4, 7].includes(src.sensitivity)) out.sensitivity = src.sensitivity; else if (src.sensitivity !== undefined) problems.push('settings.sensitivity');
  if (typeof src.reverseKeys === 'boolean') out.reverseKeys = src.reverseKeys;
  if (src.restart === 0 || src.restart === 1) out.restart = src.restart; else problems.push('settings.restart');
  if (typeof src.showFuseScores === 'boolean') out.showFuseScores = src.showFuseScores; else problems.push('settings.showFuseScores');
  for (const k of ['masterVolume', 'sfxVolume']) if (isInt(src[k], 0, 100)) out[k] = src[k]; else problems.push('settings.' + k);
  for (const k of ['muted', 'loudSounds']) if (typeof src[k] === 'boolean') out[k] = src[k]; else problems.push('settings.' + k);
  if (AUDIO_MIXING.includes(src.audioMixing)) out.audioMixing = src.audioMixing; else problems.push('settings.audioMixing');
  if (SOUND_SET_NAMES.includes(src.soundSet)) out.soundSet = src.soundSet; else if (src.soundSet !== undefined) problems.push('settings.soundSet');
  // Controls and play.
  if (['modern', 'original', 'custom'].includes(src.controlPreset)) out.controlPreset = src.controlPreset; else problems.push('settings.controlPreset');
  if (validKeys(src.keys)) out.keys = Object.fromEntries(Object.entries(src.keys).map(([a, l]) => [a, [...l]])); else problems.push('settings.keys');
  if (validMouse(src.mouseButtons)) out.mouseButtons = { 0: src.mouseButtons[0], 1: src.mouseButtons[1], 2: src.mouseButtons[2] }; else problems.push('settings.mouseButtons');
  if (validPad(src.pad)) out.pad = { enabled: src.pad.enabled, deadZone: src.pad.deadZone, buttons: { ...src.pad.buttons } }; else problems.push('settings.pad');
  for (const k of ['wheel', 'reverseWheel', 'autoResume', 'hudInfo']) if (typeof src[k] === 'boolean') out[k] = src[k]; else problems.push('settings.' + k);
  if (AUTOFIRE_NAMES.includes(src.autofire)) out.autofire = src.autofire; else problems.push('settings.autofire');
  if (PROGRESSION_NAMES.includes(src.progression)) out.progression = src.progression; else problems.push('settings.progression');
  if (out.controlPreset !== 'custom' && problems.some((p) => p === 'settings.keys' || p === 'settings.mouseButtons')) out.controlPreset = 'modern';

  // Display: only chosen values are kept; the rest take the current defaults.
  const explicit = Array.isArray(src.explicit) ? src.explicit.filter((k, i, a) => VISUAL_KEYS.includes(k) && a.indexOf(k) === i) : [];
  if (src.explicit !== undefined && !Array.isArray(src.explicit)) problems.push('settings.explicit');
  out.explicit = [];
  const valid = {
    look: (v) => LOOK_NAMES.includes(v), background: (v) => BACKGROUND_NAMES.includes(v), reduceFlashing: (v) => REDUCE_FLASHING_NAMES.includes(v),
    titleTreatment: (v) => TITLE_NAMES.includes(v), glow: (v) => isInt(v, 0, 100), thickness: (v) => isInt(v, 50, 300), particles: (v) => isInt(v, 0, 100), trails: (v) => isInt(v, 0, 60),
  };
  for (const k of explicit) {
    if (valid[k](src[k])) { out[k] = src[k]; out.explicit.push(k); } else problems.push('settings.' + k);
  }
  return { settings: out, problems, migrated };
}
