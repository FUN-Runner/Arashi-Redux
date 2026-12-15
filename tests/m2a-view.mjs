// The game state as it existed in the M2A build (Tankers, Spikers, spikes), in a fixed form, so
// later milestones can prove that levels 1 to 10 still play out exactly as M2A did.
import { createHash } from 'node:crypto';

export function m2aView(game) {
  const H = game.hero, L = game.level, n = game.grid.numsegs;
  return {
    phase: game.phase, introStage: game.introStage, frameCounter: game.frameCounter, seed: game.rng.seed,
    fieldDistance: game.fieldDistance, fieldVisible: game.fieldVisible, cumulativerr: game.cumulativerr,
    hero: [H.state, H.timer, H.endtimer, H.rawpos, H.lane, H.oldlane, H.shifter, H.flydepth, H.dropdepth, H.pendingshot, H.superzapping, H.lives, H.score, H.freeLives, H.flags],
    level: [L.lvNumber, L.flCount, L.totalCount, L.edgeCount, L.starCount, L.activeCount, L.probIncrease, L.plSuperZaps, L.spStart, L.tk[0].count],
    shots: game.shots.map((s) => [s.lane, s.level]),
    flippers: game.flippers.map((f) => [f.state, f.lane, f.levelF, f.vertex, f.mirror, f.rotation, f.direction]),
    tankers: game.tankers.map((t) => [t.state, t.tanktype, t.levelF, t.lane]),
    spikers: game.spikers.slice(0, n).map((s) => [s.top, s.ballF, s.direction, s.plasmaF]),
    stars: game.stars.map((s) => [s.index[0], s.index[1], s.direction[0], s.direction[1], s.ratio, s.color, s.state, s.notify]),
    cracks: game.cracks.map((c) => [c.x, c.y, c.xv, c.yv, c.color, c.size, c.partcode, c.rotation, c.rotspeed, c.count]),
    explosions: game.explosions.map((e) => [e.x, e.y, e.size, e.color, e.frame]),
    colors: game.colors, message: game.message, messageSteps: game.messageSteps,
    dl: [game.dl.lines, game.dl.spots, game.dl.pixels],
  };
}

export function digest(view, previous = '') {
  return createHash('sha256').update(previous).update(JSON.stringify(view)).digest('hex');
}

// Inputs are stored run-length encoded: [repeat, packed input] pairs.
export function encodeRuns(packed) {
  const out = [];
  for (const p of packed) {
    const last = out[out.length - 1];
    if (last && JSON.stringify(last[1]) === JSON.stringify(p)) last[0]++;
    else out.push([1, p]);
  }
  return out;
}
export function decodeRuns(runs) {
  const out = [];
  for (const [n, p] of runs) for (let i = 0; i < n; i++) out.push(p);
  return out;
}
