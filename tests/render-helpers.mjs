// A stand-in 2D canvas context that records every call and property set, for renderer tests.
import { createHash } from 'node:crypto';

const round = (v) => (typeof v === 'number' ? Math.round(v * 1e4) / 1e4 : v && typeof v === 'object' && v.id ? v.id : v);

export function recordingContext(width = 1280, height = 960) {
  const log = [];
  let gradients = 0;
  const canvas = { width, height };
  const target = { canvas };
  const ctx = new Proxy(target, {
    get(t, key) {
      if (key in t) return t[key];
      if (key === 'log') return log;
      if (key === 'createRadialGradient' || key === 'createLinearGradient') {
        return (...args) => { const g = { id: 'gradient' + gradients++, stops: [], addColorStop(o, c) { log.push(['stop', g.id, round(o), c]); } }; log.push([key, ...args.map(round)]); return g; };
      }
      if (key === 'getImageData') return () => ({ data: new Uint8ClampedArray(4) });
      return (...args) => { log.push([key, ...args.map(round)]); };
    },
    set(t, key, value) { if (key === 'canvas') t.canvas = value; else log.push(['set', key, round(value)]); return true; },
  });
  return ctx;
}

export function hashLog(log) { return createHash('sha256').update(JSON.stringify(log)).digest('hex').slice(0, 16); }
