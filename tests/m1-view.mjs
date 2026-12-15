// The part of the game state that existed in the M1 slice, in a fixed form, so later
// milestones can prove that levels 1 and 2 still play out exactly as M1 did.
import { createHash } from 'node:crypto';

export function m1View(game) {
  const H = game.hero, L = game.level;
  return {
    phase: game.phase, frameCounter: game.frameCounter, seed: game.rng.seed,
    hero: [H.state, H.timer, H.endtimer, H.rawpos, H.lane, H.oldlane, H.shifter, H.flydepth, H.dropdepth, H.pendingshot, H.superzapping, H.lives, H.score, H.freeLives, H.flags],
    level: [L.lvNumber, L.flCount, L.totalCount, L.edgeCount, L.plSuperZaps],
    shots: game.shots.map((s) => [s.lane, s.level]),
    flippers: game.flippers.map((f) => [f.state, f.lane, f.levelF, f.vertex, f.mirror, f.rotation, f.direction]),
    stars: game.stars.map((s) => [s.index[0], s.index[1], s.direction[0], s.direction[1], s.ratio, s.color, s.state, s.notify]),
    cracks: game.cracks.map((c) => [c.x, c.y, c.xv, c.yv, c.color, c.size, c.partcode, c.rotation, c.rotspeed, c.count]),
    explosions: game.explosions.map((e) => [e.x, e.y, e.size, e.color, e.frame]),
    colors: game.colors, fieldVisible: game.fieldVisible,
    dl: [game.dl.lines, game.dl.spots, game.dl.pixels],
  };
}

export function digest(view, previous = '') {
  return createHash('sha256').update(previous).update(JSON.stringify(view)).digest('hex');
}
