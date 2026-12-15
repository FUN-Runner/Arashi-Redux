// SPDX-License-Identifier: GPL-2.0-only
// Browser storage for settings, score tables and saved games (localStorage, versioned keys).
// Nothing is sent anywhere. A record that cannot be read is kept under a ".corrupt" key and the
// defaults are used instead.
import { checkRecords, checkSettings } from '../shell/records.mjs';
import { checkProgress } from '../shell/progress.mjs';

export const SETTINGS_KEY = 'arashi-redux.settings.v6';
// Older keys, newest first. They are read once when there is no current record and left in place,
// so an older build on the same site (the preview) still finds its own settings.
export const PREVIOUS_SETTINGS_KEYS = ['arashi-redux.settings.v5', 'arashi-redux.settings.v4', 'arashi-redux.settings.v3', 'arashi-redux.settings.v2'];
export const LEGACY_SETTINGS_KEY = 'arashi-redux.controls.v1';
export const RECORDS_KEY = 'arashi-redux.records.v1';
// Arcade progress and statistics (M4A): a key of their own, so older builds sharing the score tables
// never overwrite them.
export const PROGRESS_KEY = 'arashi-redux.progress.v1';
// Suspended runs (M4B): one key per mode, apart from everything else, so writing or removing one never
// touches the settings, the score tables, the original saved games or the progress.
export const SUSPEND_KEY_PREFIX = 'arashi-redux.suspend.v1.';
export const suspendKey = (mode) => SUSPEND_KEY_PREFIX + mode;

function read(store, key) {
  try {
    const text = store.getItem(key);
    if (text === null) return { value: null };
    return { value: JSON.parse(text) };
  } catch (e) {
    let text = null;
    try { text = store.getItem(key); } catch { /* unavailable */ }
    return { value: null, corrupt: text };
  }
}

function write(store, key, value) {
  try { store.setItem(key, JSON.stringify(value)); return true; } catch { return false; }
}

export class Storage {
  constructor(store, data) { this.store = store; this.data = data; this.problems = []; }

  loadSettings() {
    let { value, corrupt } = read(this.store, SETTINGS_KEY);
    if (corrupt !== undefined && corrupt !== null) { this.keepCorrupt(SETTINGS_KEY, corrupt); value = null; }
    let legacy = false;
    let previous = false;
    for (const key of PREVIOUS_SETTINGS_KEYS) {
      if (value !== null) break;
      const old = read(this.store, key);
      if (old.value) { value = old.value; previous = true; }
    }
    if (value === null) {
      const old = read(this.store, LEGACY_SETTINGS_KEY);
      if (old.value) { value = old.value; legacy = true; }
    }
    const { settings, problems } = checkSettings(value);
    this.problems.push(...problems);
    if (previous) this.saveSettings(settings);
    if (legacy) { this.saveSettings(settings); try { this.store.removeItem(LEGACY_SETTINGS_KEY); } catch { /* ignore */ } }
    return settings;
  }

  saveSettings(settings) { return write(this.store, SETTINGS_KEY, settings); }

  loadRecords() {
    const { value, corrupt } = read(this.store, RECORDS_KEY);
    if (corrupt !== undefined && corrupt !== null) this.keepCorrupt(RECORDS_KEY, corrupt);
    const { records, problems } = checkRecords(value, this.data);
    this.problems.push(...problems);
    return records;
  }

  saveRecords(records) { return write(this.store, RECORDS_KEY, records); }

  loadProgress() {
    const { value, corrupt } = read(this.store, PROGRESS_KEY);
    if (corrupt !== undefined && corrupt !== null) this.keepCorrupt(PROGRESS_KEY, corrupt);
    const { progress, problems } = checkProgress(value);
    this.problems.push(...problems);
    return progress;
  }

  saveProgress(progress) { return write(this.store, PROGRESS_KEY, progress); }

  // Apply one change (a level completed, a game ended, a reset) to the progress as stored now, so a
  // second tab or an old copy in memory never writes a lower value back; only a reset lowers it. If the
  // last write failed (storage full or refused), the change goes onto the copy in memory instead.
  // Returns { progress, stored }.
  updateProgress(change, current, lastStored = true) {
    const progress = change(lastStored ? this.loadProgress() : current);
    return { progress, stored: this.saveProgress(progress) };
  }

  // Suspended runs. load: { value (parsed or null), unreadable (true if the text is not JSON) }; the
  // text is never moved or changed here: a run that cannot be resumed stays until the player discards
  // or replaces it.
  loadSuspended(mode) {
    let text = null;
    try { text = this.store.getItem(suspendKey(mode)); } catch { return { value: null, unavailable: true }; }
    if (text === null) return { value: null, text };
    try { return { value: JSON.parse(text), text }; } catch { return { value: null, unreadable: true, text }; }
  }
  // Written, then read back and compared: true only if the stored text is exactly what was written.
  // A refused write (storage full, private mode) leaves whatever was there before.
  saveSuspended(mode, record) {
    const text = JSON.stringify(record);
    try { this.store.setItem(suspendKey(mode), text); return this.store.getItem(suspendKey(mode)) === text; } catch { return false; }
  }
  // Removed, and checked to be gone. expectText: remove only if the stored text is still this one
  // (another tab may have replaced it meanwhile).
  removeSuspended(mode, expectText = undefined) {
    try {
      if (expectText !== undefined && this.store.getItem(suspendKey(mode)) !== expectText) return false;
      this.store.removeItem(suspendKey(mode));
      return this.store.getItem(suspendKey(mode)) === null;
    } catch { return false; }
  }

  keepCorrupt(key, text) {
    this.problems.push(key + ': unreadable, kept as ' + key + '.corrupt');
    try { this.store.setItem(key + '.corrupt', text); } catch { /* ignore */ }
  }
}

// A stand-in when localStorage is unavailable (private windows, file:// restrictions).
export class MemoryStore {
  constructor() { this.map = new Map(); }
  getItem(k) { return this.map.has(k) ? this.map.get(k) : null; }
  setItem(k, v) { this.map.set(k, String(v)); }
  removeItem(k) { this.map.delete(k); }
}
