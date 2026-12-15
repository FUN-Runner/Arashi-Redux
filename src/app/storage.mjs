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
