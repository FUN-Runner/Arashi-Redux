// SPDX-License-Identifier: GPL-2.0-only
// Classic simulation: player, shots, Flippers, Tankers, Spikers with spikes and plasma,
// Fuseballs, Pulsars, centre stars, debris, floating Fuseball scores, level flow.
// Translated from the original Macintosh sources of Arashi 1.1.1 (STPlayer.c, STShots.c,
// STFlipper.c, STTanker.c, STSpikes.c, STFuseBalls.c, STPulsar.c, STStars.c, STCrack.c, Shapes.c,
// STFlyThru.c, GameLoop.c, STResource.c, STInterface.c, VAExplode.c, STFloatingScores.c),
// Copyright (c) 1989-1994 Juri Munkki and the Project STORM team, MIT licence
// (research/ARASHI-LICENSE.txt). Function names follow the C so each rule can be traced.
//
// One call of step() is one original animation step (VAStep): 3 system ticks, about 1/20 s.
// The simulation never looks at the clock and draws nothing itself: each step fills a display
// list that a renderer may show. Differences from the original are listed in docs/M1_FIDELITY.md.
import { ANGLES, DEPTH, ZOOMDEPTH, STARDIVISION, FIELDSTART, FIELDADVANCE, STARTDEPTH, SINS, COSINS, createGrid, fieldRideLines, fieldLines } from './grid.mjs';
import { VARandomGenerator } from './rng.mjs';
import { createLevelScript, loadLevel } from './level.mjs';
import { parseCall } from '../audio/sounds.mjs';

export const MAXSHOTS = 9;
export const MAXFLIPPERS = 20;
export const MAXTANKERS = 10;
export const MAXFUSEBALLS = 20;
export const MAXPULSARS = 20;
export const MAXFLSCORES = 20;
export const MAXSEGS = 32;
export const MAXCRACKS = 60;
export const MAXCENTERSTARS = 10;
export const NUMEXPLOSIONS = 30;
export const FREE_LIFE_SCORE = 20000;
export const MAXLIVES = 5;
export const STEP_TICKS = 3;                 // VA.FrameSpeed
export const TICKS_PER_SECOND = 60.15;       // Macintosh system tick rate
export const STEP_MS = 1000 * STEP_TICKS / TICKS_PER_SECOND;

const DROPSPEED = 5;
const POSTMORTEMTIMER = 60;
const NEXTBLOWTIMER = 2;
const PLASMARANGE = 5;
// DoWatchSpikesMsg holds the game for 120 ticks: 41 steps of 3 ticks (ticks 0, 3, ... 120).
export const SPIKE_MESSAGE_STEPS = 41;
// STFuseBalls.c
const FUSESTARCOLOR = 0;
const WARPRANGE = (DEPTH + DEPTH / 5) << 4;
const MAXWARP = DEPTH << 3;
const WARPSPEED = 50;
const MAXLEVELSPEED = 3;
const LANEDIVISIONS = 256;
const MAXLANESPEED = LANEDIVISIONS / 8;
const FUSE_ROTATIONSPEED = 2;
const FUSEDANGERLEVEL = 1;
const FUSESEGMENTS = 3;
const FUSEDIVS = [1500, 800, 600];
export const FuseWaiting = 0, FuseBrownian = 1, FuseWarp = 2, FuseEdge = 3;
// STFloatingScores.c: a floating score stays 40 steps, drawn at Getfontscale() = 2 on 640 x 480.
const FLSCORE_AGE = 40;
const FLSCORE_SCALE = 2;
// VAStarfield.c
const MAXSTARS = 75;
const NEWSTARS = 2;
const STARSPEED = 5;
const ARRIVALSPEED = 8;
const CENTERSTARTRATIO = 96;
const HERO_SHIFTS = [1, 2, 3, 4, 4, 5, 6, 7];

export const HeroPlaying = 0, HeroFlying = 1, HeroDropping = 2, HeroCracking = 3,
  HeroDisintegrating = 4, HeroPostMortem = 5, HeroDead = 6;
export const FlipMask = 1, PlasMask = 2, FuseMask = 4, PulsMask = 8, SpikeMask = 16;
export const FlipTank = 0, FuseTank = 1, PulsTank = 2, TANKTYPES = 3;
const STAR = 0, INACTIVE = 1, ACTIVE = 2;                    // Flipper states; negative = star arrived
const STAR_AVAILABLE = 0, STAR_USED = 1, STAR_UNAVAILABLE = 2;
const FlipperLeft = 0, FlipperRight = 1, PlayerLeft = 2, PlayerRight = 3, PulsarCrack = 4, FlyingVector = 5;   // debris kinds (STCrack.h)
const NOTIFY_FLIPPER = 0, NOTIFY_TANKER = 1, NOTIFY_FUSEBALL = 2, NOTIFY_PULSAR = 3;   // who a centre star turns into
const STBonusGivenMask = 0x0010, ShowSuperZapMsgMask = 0x0020, FLAGSMASK = 0x7fff;
export const SavedGameStartMask = 0x0040, SavedgameFirstLVLCompleteMask = 0x0080;

// Colour numbers in the display list: 0-6 are the animated colours, 7-9 the three
// background colours of the level's colour table (BG1, BG2, black).
export const COLOR_BG1 = 7, COLOR_BG2 = 8;

export const DEFAULT_OPTIONS = {
  absMove: true,        // PlayOptions.absMoveFlag: one mouse axis; false = follow the rim
  rotationType: 0,      // 0 right, 1 left, 2 up, 3 down is clockwise
  sensitivity: 4,       // PlayOptions.mouseSensitivity: 2, 3, 4 or 7 (shipped default 4)
  showFuseScores: true, // PlayOptions.showfscores: points shown where a Fuseball dies (shipped default on)
};

export function emptyInput() {
  return { mx: 0, my: 0, wheel: 0, left: false, right: false, fire: false, button: false, buttonDown: false, zap: false };
}

export class Game {
  // restart: 0 Arcade, 1 Practice (PlayOptions.restart). scoreTable: the 51-entry table whose
  // scores the "score to beat" display climbs (SCOR 128 or 129). savedGame: an SVGM record to
  // resume (level select slot 0). playback: a MYGA demo record to replay instead of taking input.
  constructor(data, { seed = 1, startLevel = 1, options = {}, restart = 0, scoreTable = null, savedGame = null, playback = null } = {}) {
    this.data = data;
    this.options = { ...DEFAULT_OPTIONS, ...options };
    this.rng = new VARandomGenerator(seed);
    // FastRandom: the same generator on QuickDraw's separate seed, used only for looks (Fuseball
    // wobble, starfield). The original seeds it from the clock; here it follows the game seed.
    this.fastRng = new VARandomGenerator(seed + 0x5eed);
    this.script = createLevelScript(data);
    this.frameCounter = 0;
    this.va = { color: 0, x: 0, y: 0 };
    this.dl = { lines: [], spots: [], pixels: [] };
    this.events = [];
    this.sounds = [];
    this.shotRotation = 0;
    this.cumulativerr = 0;
    this.explosions = [];
    this.hero = {
      state: HeroPlaying, timer: 0, endtimer: 0, rawpos: 0, lane: 0, oldlane: 0, shifter: 0,
      flydepth: 0, dropdepth: 0, pendingshot: 0, couldshoot: 0, superzapping: 0,
      lanestat: new Array(33).fill(0), segmstat: new Array(34).fill(0), lanemissing: new Array(32).fill(0),
      lives: 2, score: 0, freeLives: FREE_LIFE_SCORE, flags: 0,   // ZeroScore
    };
    this.shots = [];
    this.flippers = [];
    for (let i = 0; i < MAXFLIPPERS; i++) this.flippers.push({ state: INACTIVE, lane: 0, levelF: 0, vertex: 0, mirror: 0, rotation: 0, direction: 0 });
    this.activeFlippers = 0;
    this.tankers = [];
    for (let i = 0; i < MAXTANKERS; i++) this.tankers.push({ tanktype: 0, state: INACTIVE, levelF: 0, lane: 0 });
    this.activeTankers = 0;
    this.activeTypes = [0, 0, 0];
    // One Spiker record per lane: top of the spike, the Spiker ("ball"), its direction, a plasma bolt.
    this.spikers = [];
    for (let i = 0; i < MAXSEGS; i++) this.spikers.push({ top: DEPTH, ballF: 0, direction: 0, plasmaF: 0 });
    this.spikeRotAngle = 0;
    this.fuseballs = [];
    for (let i = 0; i < MAXFUSEBALLS; i++) this.fuseballs.push({ activeflag: 0, mode: 0, lane: 0, sublane: 0, level: 0, warplevel: 0, lanespeed: 0, levelspeed: 0, rotation: 0 });
    this.numBalls = 0;
    this.fuseoff = [[0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]];
    this.pulsars = [];
    for (let i = 0; i < MAXPULSARS; i++) this.pulsars.push({ state: INACTIVE, pulscounter: 0, lane: 0, levelF: 0, vertex: 0, mirror: 0, rotation: 0, direction: 0 });
    this.activePulsars = 0;
    this.pulsarPower = 0;
    // The starfield shown while a new field is built (VAStarfield.c). The twist values carry over
    // from field to field as in the original; they start at 0 for a new game.
    this.megaStars = [];
    this.starTwist = [0, 0];
    this.newStarTwist = [0, 0];
    this.oldStarTwist = [0, 0];
    this.twister = 0;
    this.introPlan = [];
    this.introRides = 0;
    this.flScores = [];
    for (let i = 0; i < MAXFLSCORES; i++) this.flScores.push({ age: 0, score: 0, x: 0, y: 0, scale: 0 });
    this.fsCount = 0;
    this.fsStart = 0;
    this.fsDrawn = [];                           // floating score numbers currently on screen
    this.stars = [];
    this.firstUnused = 0;
    this.cracks = [];
    this.level = { lvNext: startLevel };
    this.levelComplete = false;
    this.levelBonus = 0;
    this.levelStBonus = 0;
    this.fieldVisible = false;
    this.fieldDistance = 0;
    this.flyField = 6;
    this.flySpike = 5;
    this.messageSteps = 0;
    this.message = '';
    this.restart = restart ? 1 : 0;
    this.finalDeathMode = 1;                     // NATURALDEATH; quitting makes it UNNATURALDEATH
    this.highestLastLevel = null;                // set when a normal game ends (GameLoop.c)
    // Score to beat (GameLoop.c, STPlayer.c IncreaseScore): starts below entry 50 of the table.
    this.scoreTable = (scoreTable || data.scoreTables[this.restart ? 'practice' : 'arcade']).map((e) => ({ ...e }));
    this.scoretoBeatIndex = 50;
    this.scoreToBeat = null;
    this.counters = null;                        // Practice mode: enemies left and on the edge
    // Demo playback (STPlayer.c StartPlayback): the recording's seed, frame counter and level.
    this.playback = playback;
    this.recordCount = 0;
    this.credit = null;
    this.creditLen = 0;
    if (playback) {
      this.rng.setSeed(playback.seed);
      this.frameCounter = playback.frameCounter;
      this.level.lvNext = playback.levelNumber;
      this.hero.lives = 0;                       // GameLoop: one ship only
    }
    // Saved game (loadsave.c LoadGameF, then PlayGame / ZeroScore keep its values).
    if (savedGame) {
      const H = this.hero;
      this.level.lvNext = savedGame.lvnum;
      this.savedZaps = savedGame.numZaps;
      H.lives = savedGame.lives;
      H.score = savedGame.score;
      H.freeLives = savedGame.freelives;
      H.flags = (savedGame.flags | SavedGameStartMask) & ~SavedgameFirstLVLCompleteMask;
    }
    this.beginLevel();
  }

  // Every game step is one VAStep: 3 ticks (VA.FrameSpeed).
  stepTicks() { return STEP_TICKS; }

  // GameLoop: Q, Escape or Return ends the game at once, without the fly-out.
  quit() {
    if (this.phase === 'over') return;
    this.finalDeathMode = 0;
    this.hero.state = HeroDead;
    this.hero.lives = 0;
    this.endGame();
  }

  endGame() {
    this.phase = 'over';
    if (!this.playback) this.highestLastLevel = this.level.lvNumber - 1;   // highest level *completed*
  }

  // loadsave.c SaveGameF: what the pause dialog's Save Game button writes (only during play).
  saveRecord() {
    const H = this.hero, L = this.level;
    return { lvnum: L.lvNumber, doomsday: L.doomsday, score: H.score, lives: H.lives, freelives: H.freeLives, restart: this.restart, flags: H.flags, numZaps: L.plSuperZaps };
  }

  // ---- display list -------------------------------------------------------------------------
  // Animated drawing uses a 3-bit colour field in which 7 means "nothing", so colour 7 is invisible.
  moveTo(x, y) { this.va.x = x; this.va.y = y; }
  lineTo(x, y) { if (this.va.color !== 7) this.dl.lines.push(this.va.x, this.va.y, x, y, this.va.color); this.va.x = x; this.va.y = y; }
  line(x1, y1, x2, y2) { if (this.va.color !== 7) this.dl.lines.push(x1, y1, x2, y2, this.va.color); }
  spot(x, y) { if (this.va.color !== 7) this.dl.spots.push(x, y, this.va.color); }
  safeSpot(x, y) {                               // VASafeSpot: nothing within 2 pixels of the frame edge
    const f = this.grid.frame;
    if (x <= f.left || x >= f.right - 2 || y - 1 <= f.top || y - 1 >= f.bottom - 2) return;
    this.spot(x, y);
  }
  pixel(x, y) {
    const f = this.grid.frame;
    if (this.va.color !== 7 && x >= f.left && x < f.right && y >= f.top && y < f.bottom) this.dl.pixels.push(x, y, this.va.color);
  }
  // A sound: its name goes into events (what happened this step) and the original's PlayA/PlayB
  // calls into sounds ('B999!' = PlayB at priority 999, only with loud sounds). Audio reads sounds;
  // nothing in the game reads either back.
  sound(id, ...calls) {
    this.events.push(id);
    for (const c of calls) this.sounds.push(parseCall(id, c));
  }

  // ---- colours (VAColor.c, VAStarfield.c OpenStars, STFlyThru.c MapFlyColors) ------------------
  clot(id) { return this.data.palettes[id].slice(0, 10).map((c) => c.slice()); }
  levelClot() { return this.clot(this.level.lvColor); }
  starColors() {
    // Alternate grey table for the "invisible" colour 5 levels.
    const colors = this.clot(this.level.lvColor !== 5 ? this.level.lvColor : this.level.lvColor + 128);
    for (let i = 0; i < 7; i++) colors[i] = colors[8].map((c) => Math.trunc(c * (7 - i) / 7));
    return colors;
  }

  // ---- level flow (GameLoop.c) ----------------------------------------------------------------
  beginLevel() {
    const H = this.hero;
    this.addLife();
    if (this.levelComplete) {
      if (!(H.flags & STBonusGivenMask)) {
        H.flags |= ShowSuperZapMsgMask + STBonusGivenMask;
        this.increaseScore(this.levelStBonus);
      }
      H.flags |= ShowSuperZapMsgMask;
      this.increaseScore(this.levelBonus);
    } else if (!(H.flags & SavedgameFirstLVLCompleteMask)) {
      H.flags &= FLAGSMASK - ShowSuperZapMsgMask;
    }
    this.levelComplete = false;
    this.levelBonus = 0;
    this.levelStBonus = 0;
    this.level = loadLevel(this.script, this.level.lvNext);                // STLoadLevel
    this.doomsdayField();
    // A saved game resumed on a doomsday level keeps the superzappers it had.
    if (this.level.doomsday === 1 && (H.flags & SavedGameStartMask)) {
      H.flags &= FLAGSMASK - SavedGameStartMask;
      this.level.plSuperZaps = this.savedZaps;
    }
    this.grid = createGrid(this.data.shapes[this.level.lvField]);          // CreateFit
    this.colors = this.starColors();
    this.openStars();
    this.message = H.flags & ShowSuperZapMsgMask ? 'SUPERZAPPER RECHARGE' : '';
    this.fieldVisible = false;
    this.fieldDistance = FIELDSTART;
    this.phase = 'intro';
    this.introStage = 0;
  }

  // STLoadLevel: from level 97 (doomsday levels) the field is drawn at random.
  doomsdayField() {
    if (this.level.doomsday === 1) this.level.lvField = (this.rng.posRandom() % 16) + 1;
  }

  // GameLoop DoomsdayDeath: a ship lost on a doomsday level restarts the whole level on a new
  // random field, keeping the superzappers left. The original reloads it with ThisLevel.lvNext,
  // so the values come from the next level's script while the number shown stays the same.
  doomsdayRestart() {
    const H = this.hero, numzaps = this.level.plSuperZaps, lvl = this.level.lvNumber;
    this.level = loadLevel(this.script, this.level.lvNext);
    this.doomsdayField();
    this.level.plSuperZaps = numzaps;
    this.level.lvNumber = lvl;
    this.level.lvNext = lvl + 1;
    H.flags &= FLAGSMASK - ShowSuperZapMsgMask;
    this.grid = createGrid(this.data.shapes[this.level.lvField]);
    this.colors = this.starColors();
    this.openStars();
    this.message = '';
    this.fieldVisible = false;
    this.fieldDistance = FIELDSTART;
    this.phase = 'intro';
    this.introStage = 0;
    H.flags |= ShowSuperZapMsgMask;
  }

  // The steps CreateFit and MakeSpots spend on the starfield before the field flies in, one entry
  // per VAStep (StarStep feeds and moves the stars; StarsOut only moves them), in source order.
  starfieldPlan() {
    const n = this.grid.numsegs, plan = [];
    for (let i = 0; i < n; i++) plan.push('starstep');          // CreateFit: first pass over the shape
    plan.push('twist');                                          // NewStarTwist = the field's offsets
    for (let i = 0; i < n; i++) plan.push('starstep');          // second pass, building the outline
    for (let i = 0; i <= n; i++) if (!(i & 7)) plan.push('starstep');   // lane selection tables
    plan.push('starstep', 'msgoff', 'starstep', 'starstep');    // DoZapRecharge(0) after the first
    for (let i = 0; i < 4; i++) plan.push('starstep');          // MakeSpots: depths 0, 32, 64, 96
    // MakeSpots, centre tables: depths -18 to 120 where (d & 15) == 0. In C that includes -16
    // (two's complement), so 9 steps, not 8. Found by replaying the original demo recordings.
    for (let i = 0; i < 9; i++) plan.push('starsout');
    return plan;
  }

  openStars() {
    this.starTwist = [0, 0];
    this.megaStars = [];
    this.introPlan = this.starfieldPlan();
    this.introRides = 0;
  }

  feedStars() {
    if (this.megaStars.length < MAXSTARS) {
      const f = this.grid.frame, count = Math.min(NEWSTARS, MAXSTARS - this.megaStars.length);
      for (let i = 0; i < count; i++) {
        const x = (this.fastRng.posRandom() % f.right) - (f.right >> 1) + this.starTwist[0];
        const y = (this.fastRng.posRandom() % f.bottom) - (f.bottom >> 1) + this.starTwist[1];
        this.megaStars.push({ x, y, z: DEPTH + STARTDEPTH });
      }
    }
  }

  rideStars() {
    const f = this.grid.frame;
    if (this.starTwist[0] !== this.newStarTwist[0] || this.starTwist[1] !== this.newStarTwist[1]) {
      this.twister++;                            // swing the star centre to the new field over 32 steps
      for (let k = 0; k < 2; k++) this.starTwist[k] = this.oldStarTwist[k] + (((this.newStarTwist[k] - this.oldStarTwist[k]) * this.twister) >> 5);
    } else {
      this.oldStarTwist = this.starTwist.slice();
      this.twister = 0;
    }
    const mx = (f.right >> 1) + this.starTwist[0], my = (f.bottom >> 1) + this.starTwist[1];
    for (let i = 0; i < this.megaStars.length; i++) {
      const st = this.megaStars[i];
      const x = Math.trunc(((st.x - this.starTwist[0]) * STARTDEPTH) / st.z) + mx;
      const y = Math.trunc(((st.y - this.starTwist[1]) * STARTDEPTH) / st.z) + my;
      if (x <= 0 || x >= f.right || y <= 0 || y >= f.bottom || st.z <= STARSPEED) {
        this.megaStars[i] = this.megaStars[this.megaStars.length - 1];
        this.megaStars.pop();
        i--;
      } else {
        // Far stars use the dim end of the fade, near ones the bright end; colour 7 is not drawn.
        this.va.color = st.z < STARTDEPTH * 2 ? 0 : Math.trunc(((st.z - STARTDEPTH) * 7) / (DEPTH - 1));
        this.safeSpot(x, y);
        st.z -= STARSPEED;
      }
    }
  }

  stepIntro() {
    // CreateFit: starfield while the new field is being built.
    while (this.introPlan.length) {
      const op = this.introPlan.shift();
      if (op === 'starstep') { this.feedStars(); this.rideStars(); return; }
      if (op === 'twist') { this.newStarTwist = [this.grid.outline.xoff, this.grid.outline.yoff]; continue; }
      if (op === 'msgoff') { this.message = ''; continue; }
      if (op === 'starsout') {                   // no frame at all once every star has gone
        if (this.megaStars.length) this.rideStars();
        if (this.megaStars.length) return;
      }
    }
    // MakeSpots: the field rides in from FIELDSTART, FIELDADVANCE closer per step; the stars keep
    // moving during the first 2 x lanes steps of it.
    if (this.introStage === 0) {
      this.fieldRide(-FIELDADVANCE);
      if (this.introRides++ < 2 * this.grid.numsegs && this.megaStars.length) this.rideStars();
      if (this.fieldDistance === 0) this.introStage = 1;
    } else if (this.introStage === 1) {
      this.fieldRide(-FIELDADVANCE);
      this.introStage = 2;
    } else {
      this.fieldVisible = true;
      this.colors = this.levelClot();
      this.message = '';
      this.megaStars = [];                       // CloseStars
      this.removeLife();
      this.stInitialize();
      this.phase = 'play';
    }
  }

  fieldRide(advance) {
    let color = this.fieldDistance < STARTDEPTH * 2 ? 0 : Math.trunc((this.fieldDistance - STARTDEPTH) * 7 / (FIELDSTART - STARTDEPTH - 1));
    if (color > 6) color = 6;
    this.va.color = color;
    const l = fieldRideLines(this.grid, this.fieldDistance);
    for (let i = 0; i < l.length; i += 4) this.line(l[i], l[i + 1], l[i + 2], l[i + 3]);
    this.fieldDistance += advance;
    if (this.fieldDistance < 0) this.fieldDistance = 0;
  }

  // STInitialize, in the original order.
  stInitialize() {
    this.initCStars();
    this.initPlayer();
    this.initSpikes();
    this.shots.length = 0;
    for (const f of this.flippers) f.state = INACTIVE;
    this.activeFlippers = 0;
    for (const p of this.pulsars) p.state = INACTIVE;
    this.activePulsars = 0;
    for (const b of this.fuseballs) b.activeflag = 0;
    this.numBalls = 0;
    for (const t of this.tankers) t.state = INACTIVE;
    this.activeTankers = 0;
    this.activeTypes = [0, 0, 0];
    this.cracks.length = 0;
    this.initFloatingScores();
  }

  // One original animation step. input: see emptyInput().
  step(input = emptyInput()) {
    if (this.playback) input = emptyInput();     // the original ignores the controls during a demo
    this.dl = { lines: [], spots: [], pixels: [] };
    this.events = [];
    this.sounds = [];
    const H = this.hero, L = this.level;
    switch (this.phase) {
      case 'intro':
        this.stepIntro();
        break;
      case 'play':
        L.probIncrease = L.activeCount < L.boredomCount ? L.boredProb : 0;
        L.activeCount = 0;
        this.stUpdate(input);
        if (this.restart) this.counters = { total: L.totalCount, edge: L.edgeCount };   // Practice only
        if (H.state === HeroPlaying && L.edgeCount === L.totalCount) {
          H.endtimer--;
          if (H.endtimer <= 0) {
            H.state = HeroFlying;
            H.flydepth = 0;
            this.levelComplete = true;
            this.levelStBonus = L.lvStBonus;
            this.levelBonus = L.lvBonus;
          }
        }
        if (H.state === HeroFlying) this.beginFlyThru();
        else if (H.state === HeroDead) this.afterDeath();
        break;
      case 'spikemsg':
        this.stepSpikeMessage(input);
        break;
      case 'fly':
        this.stepFlyThru(input);
        break;
      case 'flywait':
        // A ship that hit a spike finishes its last moments after the ride has ended.
        this.updatePlayer(input);
        this.updateCracks();
        if (H.state === HeroFlying || H.state === HeroDead) this.finishFlyThru();
        break;
      case 'flyout':
        this.stepFlyOut();
        break;
      default:
        break;
    }
    this.vaStep();
  }

  // VAStep: explosions advance once per step.
  vaStep() {
    this.frameCounter++;
    for (let n = 0; n < this.explosions.length; n++) {
      const e = this.explosions[n], frames = this.data.explosions[e.size], frame = frames[e.frame];
      this.va.color = e.color;
      for (let i = 0; i < frame.length; i += 2) this.pixel(e.x + frame[i], e.y + frame[i + 1]);
      e.frame++;
      if (e.frame >= frames.length) {
        this.explosions[n] = this.explosions[this.explosions.length - 1];
        this.explosions.pop();
        n--;
      }
    }
  }

  afterDeath() {
    if (this.hero.lives > 0 && this.level.doomsday === 1) this.doomsdayRestart();
    else if (this.hero.lives > 0) {
      // Next ship on the same level: enemies still owed stay owed, spikes stay as they were,
      // the field is not reloaded.
      this.fieldVisible = true;                 // RedrawField
      this.removeLife();
      this.stInitialize();
      this.phase = 'play';
    } else if (!this.finalDeathMode || this.playback) {
      this.endGame();                            // quit, or the end of a demo: no fly-out
    } else {
      // STFlyOutLoop
      this.colors = this.starColors();
      this.starTwist = [0, 0];                   // OpenStars, without any stars fed
      this.megaStars = [];
      this.level.totalCount = 0;
      this.level.flCount = 0;
      this.fieldDistance = 0;
      this.phase = 'flyout';
    }
  }

  stepFlyOut() {
    if (this.fieldDistance === 1) this.fieldVisible = false;
    this.fieldRide(1 + (this.fieldDistance >> 2));
    if (this.fieldDistance >= (DEPTH << 5)) this.endGame();
  }

  beginFlyThru() {
    // MapFlyColors: the first two animated colours not used by shots become the field and spike
    // colours for the ride. Whatever else is drawn in them changes colour too, as in the original.
    const L = this.level;
    let colorbits = 0;
    for (let i = 0; i < 5; i++) colorbits |= 1 << L.shColor[i];
    let spikeColor = 5;
    this.flyField = 6;
    for (let i = 0; i < 6; i++) if ((colorbits & (1 << i)) === 0) { this.flyField = i; colorbits |= 1 << i; break; }
    for (let i = 0; i < 6; i++) if ((colorbits & (1 << i)) === 0) { spikeColor = i; colorbits |= 1 << i; break; }
    const colors = this.clot(L.lvColor === 5 ? L.lvColor + 128 : L.lvColor);
    colors[spikeColor] = colors[7].slice();
    colors[this.flyField] = colors[8].slice();
    this.colors = colors;
    this.flySpike = spikeColor;
    L.totalCount = 0;
    L.flCount = 0;
    L.fuCount = 0;
    L.puCount = 0;
    for (const t of L.tk) t.count = 0;
    if (this.options.showFuseScores) this.updateFloatingScores();   // clears them: the ship is flying
    if (L.showSpikesMsg) {
      // DoWatchSpikesMsg (levels 4 to 8): the warning stays up while ship, shots and Spikers go on.
      this.message = 'AVOID SPIKES';
      this.messageSteps = SPIKE_MESSAGE_STEPS;
      this.phase = 'spikemsg';
    } else this.startFlyThru();
  }

  stepSpikeMessage(input) {
    this.updatePlayer(input);
    this.updateShots();
    this.updateSpikes();
    this.updateCracks();
    if (--this.messageSteps <= 0) { this.message = ''; this.startFlyThru(); }
  }

  startFlyThru() {
    this.sound('FlyThru', 'A999', 'B999!');
    this.phase = 'fly';
  }

  stepFlyThru(input) {
    const H = this.hero;
    if (H.flydepth === 2) {
      // After the first ride frame was shown the still field and spikes are erased (RedrawField,
      // RedrawSpikes); RedrawSpikes also stops every Spiker.
      this.fieldVisible = false;
      for (let i = 0; i < this.grid.numsegs; i++) this.spikers[i].direction = 0;
    }
    if (H.flydepth < DEPTH) this.updateShots();
    this.flyGrid();
    this.flySpikes(this.flySpike);
    if (H.flydepth < DEPTH) this.updatePlayer(input);
    this.updateCracks();
    H.flydepth += 2;
    if (H.flydepth >= DEPTH - ZOOMDEPTH || H.state === HeroDead) {
      if (H.state !== HeroFlying && H.state !== HeroDead) this.phase = 'flywait';
      else this.finishFlyThru();
    }
  }

  finishFlyThru() {
    if (this.hero.state === HeroDead) {
      // Lost on a spike: same level again, nothing left to shoot, the spikes as they now are.
      this.colors = this.levelClot();
      this.afterDeath();
    } else this.beginLevel();
  }

  flyGrid() {
    const H = this.hero, g = this.grid, L = this.level;
    const depper = DEPTH - H.flydepth;
    let upper = Math.trunc((depper - DEPTH) / 3);
    if (upper < ZOOMDEPTH) upper = ZOOMDEPTH;
    let j = g.numsegs;
    if (g.wraps) j--;
    for (let i = j; i >= 0; i--) {
      if (H.lane === i || H.lane + 1 === i) this.va.color = L.shColor[0];
      else if (i === 0 && g.wraps && H.lane === g.numsegs - 1) this.va.color = L.shColor[0];
      else this.va.color = this.flyField;
      this.line(g.x[i][upper], g.y[i][upper], g.x[i][depper], g.y[i][depper]);
    }
    this.va.color = this.flyField;
    for (const d of [upper, depper]) {
      this.moveTo(g.x[g.numsegs][d], g.y[g.numsegs][d]);
      for (let i = j; i >= 0; i--) this.lineTo(g.x[i][d], g.y[i][d]);
    }
  }

  // STUpdate
  stUpdate(input) {
    const L = this.level;
    this.updateCStars();
    L.edgeCount = 0;
    L.starCount = 0;
    this.updatePlayer(input);
    this.updateFuseBalls();
    this.updatePulsars();
    this.updateFlippers();
    this.updateShots();
    this.updateSpikes();
    this.updateTankers();
    this.updateCracks();
    if (this.options.showFuseScores) this.updateFloatingScores();
  }

  // ---- score and lives (STPlayer.c) -----------------------------------------------------------
  addLife() { this.hero.lives++; }
  removeLife() { this.hero.lives--; }

  increaseScore(points) {
    const H = this.hero;
    H.score += points;
    if (H.score > H.freeLives) {
      if (H.lives < MAXLIVES || (H.lives <= MAXLIVES && H.state === HeroFlying)) {
        if (H.flags & 0x0010) {
          this.sound('ZZFreeLife', 'B999', ...(H.state !== HeroFlying ? ['A999!'] : []));
          H.flags |= 0x0001;                 // start the colour flash
        }
        this.addLife();
      }
      H.freeLives = H.score - (H.score % FREE_LIFE_SCORE) + FREE_LIFE_SCORE;
    }
    // Score to beat: once passed, climb to the next entry above; past entry 1 it reads "HI".
    const T = this.scoreTable;
    if (H.score > T[this.scoretoBeatIndex].score) {
      while (H.score > T[this.scoretoBeatIndex].score && this.scoretoBeatIndex >= 1) this.scoretoBeatIndex--;
      if (this.scoretoBeatIndex < 1) {
        this.scoretoBeatIndex = 1;
        this.scoreToBeat = { rank: 'HI-', name: 'SCORE', score: H.score };
      } else {
        const i = this.scoretoBeatIndex;
        this.scoreToBeat = { rank: (i >= 10 ? String(Math.trunc(i / 10)) : ' ') + String(i % 10) + '-', name: T[i].name.slice(0, 5), score: T[i].score };
      }
    }
  }

  // ---- player (STPlayer.c, Shapes.c) ----------------------------------------------------------
  initPlayer() {
    const H = this.hero;
    this.cumulativerr = 0;
    H.flydepth = 0;
    H.dropdepth = 0;
    H.state = HeroPlaying;
    H.timer = 0;
    H.lanestat.fill(0);
    H.segmstat.fill(0);
    H.lanemissing.fill(0);
    H.endtimer = this.level.endTimer;
  }

  nukePlayer() {
    const H = this.hero, g = this.grid, d = H.dropdepth;
    this.va.color = this.level.shColor[0];
    this.blowUpPlayer(g.x[H.lane][d], g.y[H.lane][d], g.x[H.lane + 1][d] - g.x[H.lane][d], g.y[H.lane + 1][d] - g.y[H.lane][d], H.shifter);
  }

  // UpdateEdgeLines: the near-rim edge of a lane a Pulsar is charging disappears until it stops.
  updateEdgeLines() {
    const H = this.hero;
    for (let i = 0; i < this.grid.numsegs; i++) {
      if (H.lanemissing[i]) { if (!(H.lanestat[i] & PulsMask)) H.lanemissing[i] = 0; }
      else if (H.lanestat[i] & PulsMask) H.lanemissing[i] = 1;
    }
  }

  // The ship splits down the middle (spike hit).
  crackPlayer() {
    const H = this.hero, g = this.grid;
    const x = g.x[H.lane][0], y = g.y[H.lane][0], x2 = g.x[H.lane + 1][0], y2 = g.y[H.lane + 1][0];
    const dx = x - x2, dy = y - y2, delta = Math.trunc(g.unitlen[0] * 4 / 3);
    let angle = g.nextSeg[H.lane];
    this.addCrack(x, y, (dx >> 3) - (dy >> 2), (dy >> 3) + (dx >> 2), this.level.shColor[0], delta, PlayerLeft, angle, 4, POSTMORTEMTIMER);
    angle = ANGLES - angle;
    if (angle >= ANGLES) angle -= ANGLES;
    this.addCrack(x2, y2, -(dx >> 3) - (dy >> 2), -(dy >> 3) + (dx >> 2), this.level.shColor[0], delta, PlayerRight, angle, 4, POSTMORTEMTIMER);
  }

  playerCapture(status) {
    const H = this.hero;
    if (status & FlipMask) {
      H.state = HeroDropping;
      this.sound('FallYell', 'B999', 'A999!');
    } else if (status & PulsMask) {
      H.state = HeroPostMortem;
      H.timer = POSTMORTEMTIMER;
      this.crackPlayer();
      this.nukePlayer();
      this.sound('FallZap', 'B999', 'B999!');
    } else if (status & FuseMask) {
      H.state = HeroDisintegrating;
      H.timer = NEXTBLOWTIMER;
      this.nukePlayer();
      this.sound('FallZap', 'B999', 'B999!');
    } else if (status & PlasMask) {
      H.state = HeroDisintegrating;
      H.timer = NEXTBLOWTIMER;
      this.nukePlayer();
      this.sound('PhazerOut', 'B999', 'A999');
    } else if (status & SpikeMask) {
      H.state = HeroPostMortem;
      H.timer = POSTMORTEMTIMER;
      this.crackPlayer();
      this.sound('FallZap', 'B999', 'A999!');
    }
    this.cumulativerr = 0;
  }

  // TextStuff: during a demo the credit lines (STR 129 to 131) take turns at the bottom, 128 steps each.
  textStuff(count) {
    const thecount = count + 64;
    if ((thecount & 127) === 0) {
      this.credit = null;
      const id = 128 + (thecount >> 7), text = this.data.strings[id];
      if (id < 132 && text) {
        const scale = 3;                         // ScoreSegmentScale / 4
        this.credit = { text, x: Math.trunc((this.grid.frame.right - text.length * (scale * 3 + 3)) / 2), y: this.grid.frame.bottom - (scale << 3), scale, color: COLOR_BG1 };
      }
    }
  }

  wannaShoot(enable, input) {
    const H = this.hero;
    if (enable) {
      H.couldshoot = -1;
      if (input.button || H.pendingshot) {
        if (this.addShot(H.lane)) this.sound('PhazerIn', 'A2');
        H.pendingshot = 0;
      }
    } else {
      H.couldshoot = 0;
      H.pendingshot = input.buttonDown ? 1 : 0;
    }
  }

  updatePlayer(input) {
    const H = this.hero, g = this.grid, L = this.level, O = this.options;
    const steps = g.numsegs * 8, SENSITIVITY = O.sensitivity;
    let delta, shootenable = false, drawPlayerFlag;

    if (H.state !== HeroFlying && H.state !== HeroPostMortem) this.updateEdgeLines();

    if (O.absMove) {
      if (O.rotationType < 2) delta = input.mx; else delta = -input.my;
      if (O.rotationType & 1) delta = -delta;
      delta = ((delta * SENSITIVITY) >> 3) + this.cumulativerr;
    } else {
      let lane1 = H.lane - 1, lane2 = H.lane + 2;
      if (g.wraps) {
        if (lane1 < 0) lane1 += g.numsegs;
        if (lane2 > g.numsegs) lane2 -= g.numsegs;
      } else {
        if (lane1 < 0) lane1 = 0;
        if (lane2 > g.numsegs) lane2 = g.numsegs;
      }
      const hort = (g.x[lane2][0] - g.x[lane1][0]) * input.mx;
      const vort = (g.y[lane2][0] - g.y[lane1][0]) * input.my;
      delta = (input.mx < 0 ? input.mx : -input.mx) + (input.my < 0 ? input.my : -input.my);
      if (hort + vort > 0) delta = -delta;
      delta = (delta * SENSITIVITY) >> 3;
    }
    // Browser addition: the wheel moves in whole substeps, before the per-step cap.
    delta += input.wheel;

    if (input.right) delta = SENSITIVITY;
    else if (input.left) delta = -SENSITIVITY;
    if (input.fire) H.pendingshot = 1;

    let zapPressed = input.zap;
    if (H.state === HeroFlying || H.state === HeroPlaying) {
      this.cumulativerr = delta;
      if (delta > L.plMaxMove) delta = L.plMaxMove;
      if (delta < -L.plMaxMove) delta = -L.plMaxMove;
      if (this.playback) {
        // The recording replaces movement, fire and zap: (delta << 2) + fire + 2 * zap per step.
        this.textStuff(this.recordCount);
        if (this.recordCount < this.playback.count) {
          const m = this.playback.moves[this.recordCount++];
          H.pendingshot = m & 1;
          zapPressed = (m & 2) !== 0;
          delta = m >> 2;
        } else {
          this.playbackDone = true;
          H.state = HeroDead;
          H.lives = 0;
        }
      }
      this.cumulativerr -= delta;
      H.rawpos += delta;
      if (H.rawpos < 0) {
        if (g.wraps) { while (H.rawpos < 0) H.rawpos += steps; } else H.rawpos = 0;
      } else if (H.rawpos >= steps) {
        if (g.wraps) { while (H.rawpos >= steps) H.rawpos -= steps; } else H.rawpos = steps - 1;
      }
      H.shifter = HERO_SHIFTS[H.rawpos & 7];
      H.lane = H.rawpos >> 3;
      shootenable = H.oldlane !== H.lane || (this.frameCounter & 1) === 1;
      if (H.lanestat[H.oldlane]) {
        H.lane = H.oldlane;
        this.playerCapture(H.lanestat[H.oldlane]);
      }
    }

    switch (H.state) {
      case HeroDropping:
        H.dropdepth += (H.dropdepth >> 3) + DROPSPEED;
        if (H.dropdepth >= DEPTH) {
          H.state = HeroPostMortem;
          H.timer = POSTMORTEMTIMER;
          H.dropdepth = DEPTH;
          this.nukePlayer();
          this.sound('Blow', 'B100');
        }
        drawPlayerFlag = true;
        break;
      case HeroDisintegrating:
        drawPlayerFlag = false;
        H.timer--;
        if (H.timer <= 0) {
          H.state = HeroPostMortem;
          H.timer = POSTMORTEMTIMER;
          H.shifter = (H.shifter + 4) & 7;
          this.nukePlayer();
        }
        break;
      case HeroPostMortem:
        drawPlayerFlag = false;
        H.timer--;
        if (H.timer <= 0) H.state = HeroDead;
        break;
      default:
        drawPlayerFlag = true;
        break;
    }

    if (H.oldlane !== H.lane) {
      this.sound('Bonk', 'A1');
      const i = delta > 0 ? 1 : -1, j = delta > 0 ? 1 : 0;
      while (H.oldlane !== H.lane) {
        if (H.segmstat[H.oldlane + j] || H.lanestat[H.oldlane]) {
          if (H.segmstat[H.oldlane + j]) {
            H.lane = H.oldlane + j;
            this.playerCapture(H.segmstat[H.lane]);
          }
          H.lane = H.oldlane;
          if (H.lanestat[H.oldlane]) this.playerCapture(H.lanestat[H.oldlane]);
        } else {
          H.oldlane += i;
          if (H.oldlane < 0) H.oldlane = g.numsegs - 1;
          else if (H.oldlane >= g.numsegs) H.oldlane = 0;
        }
      }
    }

    if (drawPlayerFlag) {
      const d = H.dropdepth;
      this.va.color = L.shColor[0];
      this.drawPlayer(g.x[H.lane][d], g.y[H.lane][d], g.x[H.lane + 1][d] - g.x[H.lane][d], g.y[H.lane + 1][d] - g.y[H.lane][d], H.shifter);
      if (H.flydepth === 0) {
        this.line(g.x[H.lane][d], g.y[H.lane][d], g.x[H.lane][DEPTH], g.y[H.lane][DEPTH]);
        this.line(g.x[H.lane + 1][d], g.y[H.lane + 1][d], g.x[H.lane + 1][DEPTH], g.y[H.lane + 1][DEPTH]);
      }
    }

    // Colour flashes: one step of white field after a superzap; a run through the colour
    // tables after a free ship (low four flag bits count the steps).
    if ((H.superzapping === 1 || (H.flags & 0x000f)) && H.state !== HeroFlying) {
      if (!(H.flags & 0x000f) || (H.flags & 0x000c) === 0x000c) {
        this.colors = this.levelClot();
        H.flags &= 0x7ff0;
      } else {
        this.colors = this.clot((H.flags & 0x000f) % 6 + 1);
        H.flags++;
      }
    }

    if (H.state === HeroPlaying) {
      H.superzapping = 0;
      if (zapPressed) {
        if (L.plSuperZaps > 0) {
          L.plSuperZaps--;
          H.superzapping = 1;                // every enemy that tests for a hit this step dies
          this.sound('ZZSuperZap', 'B998', 'A998!');
          this.colors[8] = [65535, 65535, 65535];
        } else if (L.plSuperZaps === 0) {
          L.plSuperZaps--;
          H.superzapping = 2;                // second use: a single enemy
        }
      }
    }
    if (H.state === HeroPlaying || H.state === HeroFlying) this.wannaShoot(shootenable, input);

    for (let i = 0; i < g.numsegs; i++) { H.lanestat[i] = 0; H.segmstat[i] = 0; }
    H.segmstat[g.numsegs] = 0;
  }

  // The ship. slant is the 1..7 twist that follows the substep inside the lane.
  playerOutline(cx, cy, dx, dy, slant) {
    if (slant < 1) slant = 1;
    if (slant > 7) slant = 7;
    const x1 = cx + dx, y1 = cy + dy, x4 = dx >> 2, y4 = dy >> 2, x8 = dx >> 3, y8 = dy >> 3;
    const dxs = dx * slant, dys = dy * slant, p = [cx, cy];
    let x2 = (dxs >> 3) + y4, y2 = (dys >> 3) - x4;
    p.push(cx + x2, cy + y2, x1, y1);
    x2 = -(dxs >> 4) - y4; y2 = -(dys >> 4) + x4;
    p.push(x1 + x2, y1 + y2, x1 - x8, y1 - y8);
    x2 = (dxs >> 3) + y8; y2 = (dys >> 3) - x8;
    p.push(cx + x2, cy + y2, cx + x8, cy + y8);
    x2 = (((8 - slant) * dx) >> 4) - y4; y2 = (((8 - slant) * dy) >> 4) + x4;
    p.push(cx + x2, cy + y2, cx, cy);
    return p;
  }

  drawPlayer(cx, cy, dx, dy, slant) {
    const p = this.playerOutline(cx, cy, dx, dy, slant);
    this.moveTo(p[0], p[1]);
    for (let i = 2; i < p.length; i += 2) this.lineTo(p[i], p[i + 1]);
  }

  blowUpPlayer(cx, cy, dx, dy, slant) {
    const p = this.playerOutline(cx, cy, dx, dy, slant);
    const blow = { cx: (cx + cx + dx) >> 1, cy: (cy + cy + dy) >> 1, rotSpeed: 1, size: 40 };
    this.moveTo(p[0], p[1]);
    for (let i = 2; i < p.length; i += 2) {          // BlowUpHalfLine: each edge leaves as two halves
      this.blowUpLine((p[i] + this.va.x) >> 1, (p[i + 1] + this.va.y) >> 1, blow);
      this.blowUpLine(p[i], p[i + 1], blow);
    }
  }

  blowUpLine(x, y, blow) {
    let dh = x - this.va.x, dv = y - this.va.y;
    const unitsize = Math.floor(Math.sqrt(dh * dh + dv * dv));           // FracSqrt(...) >> 15
    let angle = Math.trunc(Math.atan2(-dv, dh) * ANGLES / (2 * Math.PI)); // FixATan2
    angle = (ANGLES + angle) % ANGLES;
    dh = x - blow.cx - (dh >> 1);
    dv = y - blow.cy - (dv >> 1);
    this.addCrack((this.va.x + x) >> 1, (this.va.y + y) >> 1, dh, dv, this.va.color, unitsize, FlyingVector, angle, blow.rotSpeed, blow.size);
    blow.rotSpeed = -blow.rotSpeed;
    this.moveTo(x, y);
  }

  // DrawStaticPlayer: the spare-ship symbol of the lives display.
  static staticPlayerOutline(cx, cy, dx, dy) {
    const x1 = cx + dx, y1 = cy + dy, x4 = dx >> 2, y4 = dy >> 2, x8 = dx >> 3, y8 = dy >> 3, p = [cx, cy];
    let x2 = (dx >> 1) + y4, y2 = (dy >> 1) - x4;
    p.push(cx + x2, cy + y2, x1, y1);
    x2 = -(dx >> 2) - y4; y2 = -(dy >> 2) + x4;
    p.push(x1 + x2, y1 + y2, x1 - x8, y1 - y8);
    x2 = (dx >> 1) + y8; y2 = (dy >> 1) - x8;
    p.push(cx + x2, cy + y2, cx + x8, cy + y8);
    x2 = (dx >> 2) - y4; y2 = (dy >> 2) + x4;
    p.push(cx + x2, cy + y2, cx, cy);
    return p;
  }

  // ---- shots (STShots.c) ----------------------------------------------------------------------
  addShot(lane) {
    if (this.shots.length < MAXSHOTS) { this.shots.push({ lane, level: 0 }); return -1; }
    return 0;
  }

  // VAExplosion. A position outside the depth tables (the original reads stray memory there)
  // shows nothing.
  vaExplosion(x, y, size, color) {
    if (this.explosions.length < NUMEXPLOSIONS && Number.isInteger(x) && Number.isInteger(y)) this.explosions.push({ x, y, size, color, frame: 0 });
  }

  explodeShot(lane, level) {
    this.vaExplosion(this.grid.xc[lane][level], this.grid.yc[lane][level], 3 - Math.trunc((level << 2) / (DEPTH + 1)), this.va.color);
  }

  drawShot(lane, level) {
    const g = this.grid, c = this.level.shColor;
    this.shotRotation += 7;
    if (this.shotRotation >= ANGLES) this.shotRotation -= ANGLES;
    const dx = ((g.unitlen[level] >> 3) * COSINS[this.shotRotation]) >> 8;
    const dy = ((g.unitlen[level] >> 3) * SINS[this.shotRotation]) >> 8;
    const x = g.xc[lane][level], y = g.yc[lane][level];
    this.va.color = c[4]; this.spot(x + dx, y + dy);
    if (level < DEPTH / 3) {
      this.va.color = c[3]; this.spot(x - dx, y - dy);
      this.va.color = c[2]; this.spot(x + dy, y - dx);
      this.va.color = c[1]; this.spot(x - dy, y + dx);
    }
    this.va.color = c[0]; this.spot(x, y);
  }

  // Returns -2 when a superzap is in force, -1 when a shot was within reach, else 0.
  shotHitTest(lane, level) {
    const H = this.hero;
    if (H.superzapping) {
      if (H.superzapping === 2) H.superzapping = 0;
      return -2;
    }
    for (let i = 0; i < this.shots.length; i++) {
      const sp = this.shots[i];
      if (sp.lane === lane && level <= sp.level && level + 4 >= sp.level) {
        this.explodeShot(lane, level);
        this.shots[i] = this.shots[this.shots.length - 1];
        this.shots.pop();
        return -1;
      }
    }
    return 0;
  }

  updateShots() {
    const H = this.hero, bottomlevel = H.flydepth ? DEPTH - H.flydepth : DEPTH;
    for (let i = 0; i < this.shots.length; i++) {
      const shp = this.shots[i];
      if (shp.level >= bottomlevel) {
        this.shots[i] = this.shots[this.shots.length - 1];
        this.shots.pop();
        i--;
      } else {
        if (shp.level) this.drawShot(shp.lane, shp.level);
        shp.level += this.level.shSpeed;
        if (shp.level > bottomlevel) shp.level = bottomlevel;
      }
    }
  }

  // ---- Flippers (STFlipper.c) -----------------------------------------------------------------
  drawFlipper(cx, cy, dx, dy) {
    this.va.color = this.level.flColor;
    const dx4 = dx >> 2, dy4 = dy >> 2, dx8 = dx >> 3, dy8 = dy >> 3, x1 = cx + dx, y1 = cy + dy;
    this.moveTo(cx, cy);
    let x2 = dx8 - dy4, y2 = dy8 + dx4;
    this.lineTo(x1 - x2, y1 - y2);
    x2 = dx4 - dy8; y2 = dy4 + dx8;
    this.lineTo(x1 - x2, y1 - y2);
    this.lineTo(x1, y1);
    x2 = dx8 + dy4; y2 = dy8 - dx4;
    this.lineTo(cx + x2, cy + y2);
    x2 = dx4 + dy8; y2 = dy4 - dx8;
    this.lineTo(cx + x2, cy + y2);
    this.lineTo(cx, cy);
  }

  createNewFlipper() {
    if (this.activeFlippers < MAXFLIPPERS) {
      const index = this.flippers.findIndex((f) => f.state === INACTIVE);
      const f = this.flippers[index];
      f.state = STAR;
      f.lane = 0;
      f.levelF = DEPTH << 16;
      f.mirror = 0;
      f.direction = this.rng.random() < 0 ? this.level.flRot : -this.level.flRot;
      this.starApproach(NOTIFY_FLIPPER, index, this.level.flColor);
      this.activeFlippers++;
    }
  }

  segSkip(f) {
    f.rotation += ANGLES / 2;
    if (f.rotation >= ANGLES) f.rotation -= ANGLES;
    f.mirror = f.mirror ? 0 : 1;
    if ((f.levelF >> 16) === 0) this.hero.lanestat[this.grid.laneSel[f.vertex][f.rotation]] |= FlipMask;
  }

  // One rotation hop to a neighbouring vertex. up = +1 toward higher vertex numbers.
  flipToVertex(f, up) {
    const g = this.grid;
    let bounced = false;
    if (up) {
      f.vertex++;
      if (g.wraps) { if (f.vertex >= g.numsegs) f.vertex = 0; } else if (f.vertex >= g.numsegs) {
        f.vertex = g.numsegs - 1;
        bounced = true;
        if ((f.levelF >> 16) === 0) this.hero.lanestat[f.vertex] |= FlipMask;
      }
    } else {
      f.vertex--;
      if (g.wraps) { if (f.vertex < 0) f.vertex = g.numsegs - 1; } else if (f.vertex === 0) {
        f.vertex = 1;
        bounced = true;
        if ((f.levelF >> 16) === 0) this.hero.lanestat[0] |= FlipMask;
      }
    }
    if (bounced) f.direction = -f.direction; else this.segSkip(f);
    return bounced;
  }

  updateActiveFlipper(f) {
    const g = this.grid, L = this.level, H = this.hero;
    f.levelF = (f.levelF - L.flSpeed) | 0;       // 16.16 fixed point; the integer part is the depth
    if ((f.levelF >> 16) <= 0) {
      f.levelF &= 0xffff;
      L.edgeCount++;
    }

    let y = f.direction, guard = 0;
    while (y) {
      if (++guard > 1000) throw Error('Flipper rotation did not settle');
      const x = f.rotation;
      let dx = g.nextSeg[f.vertex] - x, dy = g.prevSeg[f.vertex] - x;
      if (dx < -ANGLES) dx = y + y;              // -999 marks "no vertex on that side"
      if (dy < -ANGLES) dy = y + y;
      if (y > 0) {
        if (dx <= 0) dx += ANGLES;
        if (dy <= 0) dy += ANGLES;
        if (dx < dy) {
          if (y >= dx) { y -= dx; f.rotation += dx; if (this.flipToVertex(f, true)) y = -y; } else { f.rotation += y; y = 0; }
        } else if (y >= dy) { y -= dy; f.rotation += dy; if (this.flipToVertex(f, false)) y = -y; } else { f.rotation += y; y = 0; }
        if (f.rotation >= ANGLES) f.rotation -= ANGLES;
      } else {
        if (dx >= 0) dx -= ANGLES;
        if (dy >= 0) dy -= ANGLES;
        if (dx > dy) {
          if (y <= dx) { y -= dx; f.rotation += dx; if (this.flipToVertex(f, true)) y = -y; } else { f.rotation += y; y = 0; }
        } else if (y <= dy) { y -= dy; f.rotation += dy; if (this.flipToVertex(f, false)) y = -y; } else { f.rotation += y; y = 0; }
        if (f.rotation < 0) f.rotation += ANGLES;
      }
    }

    const depth = f.levelF >> 16;
    f.lane = g.laneSel[f.vertex][f.rotation];
    let dx = g.unitlen[depth];
    const dy = (dx * -SINS[f.rotation]) >> 8;
    dx = (dx * COSINS[f.rotation]) >> 8;
    const x = g.x[f.vertex][depth], yy = g.y[f.vertex][depth];
    if (f.mirror) this.drawFlipper(x + dx, yy + dy, -dx, -dy); else this.drawFlipper(x, yy, dx, dy);

    if (depth === 0) H.segmstat[f.vertex] |= FlipMask;

    if (this.shotHitTest(f.lane, depth)) {
      const sc = g.unitlen[depth];
      this.addCrack(x, yy, -dx >> 3, -dy >> 3, L.flColor, sc, FlipperLeft, f.rotation, f.direction, 20);
      this.addCrack(x + dx, yy + dy, dx >> 3, dy >> 3, L.flColor, sc, FlipperRight, f.rotation + ANGLES / 2, f.direction, 20);
      this.sound('Swoosh', 'B10');
      L.flCount--;
      L.totalCount--;
      this.increaseScore(L.flPoints);
      f.state = INACTIVE;
      this.activeFlippers--;
    }
  }

  updateFlippers() {
    const g = this.grid, L = this.level;
    for (const f of this.flippers) {
      if (f.state < 0) {
        // The star reached the far rim: grow into a Flipper hanging from that vertex.
        f.vertex = (-(f.state + 1) / STARDIVISION) | 0;
        f.state = ACTIVE;
        if (!g.wraps && f.vertex === 0) f.vertex = 1;
        if (f.vertex > g.numsegs) f.vertex = g.numsegs;
        f.rotation = f.direction < 0 ? g.nextSeg[f.vertex] : g.prevSeg[f.vertex];
      } else if (f.state === ACTIVE) this.updateActiveFlipper(f);
    }
    if (this.activeFlippers < MAXFLIPPERS && L.flCount > this.activeFlippers) {
      if (this.rng.posRandom() < L.flProb + L.probIncrease) this.createNewFlipper();
    }
    L.starCount += L.flCount - this.activeFlippers;
    L.activeCount += this.activeFlippers;
  }

  // CreateSplitFlippers: the two Flippers left by a Tanker, one on each side of its lane.
  createSplitFlippers(lane, level) {
    const g = this.grid;
    for (let i = 0; i < 2; i++) {
      if (this.activeFlippers < MAXFLIPPERS) {
        const f = this.flippers.find((x) => x.state === INACTIVE);
        f.vertex = lane + i;
        if (f.vertex >= g.numsegs) f.vertex -= g.numsegs;
        f.state = ACTIVE;
        f.levelF = level << 16;
        f.mirror = 0;
        f.direction = i ? this.level.flRot : -this.level.flRot;
        let delta = g.nextSeg[f.vertex] - g.prevSeg[f.vertex];
        if (delta < 0) delta += ANGLES;
        if (f.direction < 0) f.rotation = g.nextSeg[f.vertex] - Math.trunc(delta / 2);
        else f.rotation = g.prevSeg[f.vertex] + Math.trunc(delta / 2);
        // The angle is not brought into range here; the first rotation step does that. The lane
        // is recomputed then too, before anything reads it (the C indexes past the table row here).
        f.lane = g.laneSel[f.vertex][((f.rotation % ANGLES) + ANGLES) % ANGLES];
        this.activeFlippers++;
      }
    }
  }

  // ---- Tankers (STTanker.c) -------------------------------------------------------------------
  drawTanker(cx, cy, dx, dy, tanktype) {
    this.va.color = this.level.tk[tanktype].color;
    const x1 = dx >> 1, y1 = dy >> 1, x2 = dx >> 2, y2 = dy >> 2;
    this.moveTo(cx, cy);
    this.lineTo(cx + x1 + y1, cy + y1 - x1);
    this.lineTo(cx + dx, cy + dy);
    this.lineTo(cx + x1 - y1, cy + y1 + x1);
    this.lineTo(cx, cy);
    this.lineTo(cx + x2, cy + y2);
    this.lineTo(cx + x1 - y2, cy + y1 + x2);
    this.lineTo(cx + dx - x2, cy + dy - y2);
    this.lineTo(cx + x1 + y2, cy + y1 - x2);
    this.lineTo(cx + x2, cy + y2);
    this.moveTo(cx + dx - x2, cy + dy - y2);
    this.lineTo(cx + dx, cy + dy);
  }

  createNewTanker(tanktype) {
    if (this.activeTankers < MAXTANKERS) {
      const index = this.tankers.findIndex((t) => t.state === INACTIVE), t = this.tankers[index];
      t.tanktype = tanktype;
      t.state = STAR;
      t.lane = 0;
      t.levelF = DEPTH << 16;
      this.starApproach(NOTIFY_TANKER, index, this.level.tk[tanktype].color);
      this.activeTankers++;
      this.activeTypes[tanktype]++;
    }
  }

  updateActiveTanker(t) {
    const g = this.grid, L = this.level, type = L.tk[t.tanktype];
    let split = false;
    t.levelF = (t.levelF - type.speed) | 0;
    if ((t.levelF >> 16) <= 0) {
      // Reached the rim: it opens there, and the lane is deadly for that step.
      t.levelF &= 0xffff;
      this.hero.lanestat[t.lane] |= FlipMask;
      split = true;
    } else {
      const depth = t.levelF >> 16, x = g.x[t.lane][depth], y = g.y[t.lane][depth];
      this.drawTanker(x, y, g.x[t.lane + 1][depth] - x, g.y[t.lane + 1][depth] - y, t.tanktype);
      const zap = this.shotHitTest(t.lane, depth);
      if (zap) {
        this.sound('Zroom', 'B11');
        this.increaseScore(type.points);
        if (zap !== -2) split = true;
        else {
          // A superzap destroys it whole.
          L.totalCount--;
          t.state = INACTIVE;
          this.activeTankers--;
          this.activeTypes[t.tanktype]--;
          type.count--;
        }
      }
    }
    if (split) {
      type.count--;
      if (t.tanktype === FlipTank) {
        L.flCount += 2;
        this.createSplitFlippers(t.lane, t.levelF >> 16);
      } else if (t.tanktype === FuseTank) {
        L.fuCount += 2;
        this.createSplitFuseBalls(t.lane, t.levelF >> 16);
      } else if (t.tanktype === PulsTank) {
        L.puCount += 2;
        this.createSplitPulsars(t.lane, t.levelF >> 16);
      }
      L.totalCount++;                            // one Tanker fewer, two Flippers more
      t.state = INACTIVE;
      this.activeTankers--;
      this.activeTypes[t.tanktype]--;
    }
  }

  updateTankers() {
    const g = this.grid, L = this.level;
    for (const t of this.tankers) {
      if (t.state < 0) {
        t.lane = (-(t.state + 1) / STARDIVISION) | 0;
        t.state = ACTIVE;
        if (g.wraps) {
          if (t.lane >= g.numsegs) t.lane = g.numsegs - 1;
        } else if (t.lane > g.numsegs - 2) t.lane = g.numsegs - 2;
        else if (t.lane <= 0) t.lane = 1;
      } else if (t.state === ACTIVE) this.updateActiveTanker(t);
    }
    for (let i = 0; i < TANKTYPES; i++) {
      if (this.activeTankers < MAXTANKERS && L.tk[i].count > this.activeTypes[i]) {
        if (this.rng.posRandom() < L.tk[i].prob + L.probIncrease) this.createNewTanker(i);
      }
      L.starCount += L.tk[i].count - this.activeTypes[i];
      L.activeCount += this.activeTypes[i];
    }
  }

  // ---- Spikers, spikes and plasma (STSpikes.c) ------------------------------------------------
  // Depths are 16.16 fixed point as in the C union; these read and write the integer part.
  static fixedInt(f) { return f >> 16; }
  static setFixedInt(f, i) { return (i << 16) | (f & 0xffff); }

  initSpikes() {
    const L = this.level;
    this.spikeRotAngle = 0;
    for (let i = 0; i < this.grid.numsegs; i++) {
      const sp = this.spikers[i];
      sp.direction = 0;
      sp.plasmaF = Game.setFixedInt(sp.plasmaF, DEPTH + 1);    // no plasma flying
      if (L.spStart >= 0) sp.top = L.spStart;
    }
    L.spStart = -1;                              // spikes are laid once per level, not once per ship
  }

  // The dice for a new Spiker. The original rolls for every idle lane on every step, on every
  // level, even where the chance is zero.
  spikerDice() { return this.rng.posRandom(); }

  drawSpiker(cx, cy, size, angle) {
    this.va.color = this.level.spColor[0];
    size >>= 2;
    let dx = Math.trunc((size * COSINS[angle]) / 256), dy = Math.trunc((size * SINS[angle]) / 256);
    for (let i = 0; i < 5; i++) {
      angle += ANGLES / 5;
      if (angle >= ANGLES) angle -= ANGLES;
      this.moveTo(cx + dx, cy + dy);
      dx = Math.trunc((size * COSINS[angle]) / 256);
      dy = Math.trunc((size * SINS[angle]) / 256);
      this.lineTo(cx + dx, cy + dy);
    }
  }

  drawPlasma(lane, level) {
    const g = this.grid, size = g.unitlen[level], x = g.xc[lane][level], y = g.yc[lane][level];
    let angle = (level * 21 + ANGLES) % ANGLES;
    this.moveTo(x, y);
    for (let i = 0; i < 3; i++) {
      angle += ANGLES / 3;
      if (angle >= ANGLES) angle -= ANGLES;
      const dx = (COSINS[angle] * size) >> 10, dy = (SINS[angle] * size) >> 10;
      this.va.color = this.level.spColor[1];
      this.lineTo(x + dx, y + dy);
      this.va.color = this.level.spColor[2];
      this.spot(x - (dx >> 1), y - (dy >> 1));
    }
  }

  // A shot takes shPower depth units off the spike for 1 point.
  dropSpike(lane) {
    const g = this.grid, sp = this.spikers[lane], H = this.hero, d = sp.top - H.flydepth;
    this.vaExplosion(g.xc[lane][d], g.yc[lane][d], sp.top > DEPTH / 2 ? 0 : 1, 5);
    this.increaseScore(this.level.spSpikePoints);
    sp.top += this.level.shPower;
    if (sp.top >= DEPTH) sp.top = DEPTH + 999;
  }

  killSpiker(lane) {
    const g = this.grid, sp = this.spikers[lane], ball = Game.fixedInt(sp.ballF);
    if (sp.direction && ball < DEPTH) {
      this.vaExplosion(g.xc[lane][ball], g.yc[lane][ball], ball > DEPTH / 2 ? 1 : 2, 0);
      this.sound('Dziung', 'B0');
      this.increaseScore(this.level.spPoints);
      sp.direction = 0;
    }
  }

  blowPlasma(lane) {
    const g = this.grid, sp = this.spikers[lane], level = Game.fixedInt(sp.plasmaF);
    this.vaExplosion(g.xc[lane][level] + 1, g.yc[lane][level] + 1, 1, this.level.spColor[2]);
    this.sound('Dziung', 'B0');
    this.increaseScore(this.level.spPlPoints);
    sp.plasmaF = Game.setFixedInt(sp.plasmaF, DEPTH + 1);
  }

  spikeShotTests() {
    const H = this.hero, g = this.grid;
    if (H.superzapping === 1 && H.flydepth === 0) {
      for (let i = 0; i < g.numsegs; i++) {
        if (Game.fixedInt(this.spikers[i].ballF) < DEPTH) this.killSpiker(i);
        if (Game.fixedInt(this.spikers[i].plasmaF) < DEPTH) this.blowPlasma(i);
      }
    }
    for (let i = 0; i < this.shots.length; i++) {
      const shp = this.shots[i], sp = this.spikers[shp.lane], shotlevel = shp.level + H.flydepth;
      let used = false;
      if (shotlevel > sp.top) {
        if (shotlevel <= DEPTH) this.dropSpike(shp.lane);
        if (shotlevel > Game.fixedInt(sp.ballF)) this.killSpiker(shp.lane);
        used = true;
      } else if (H.flydepth === 0 && shotlevel > Game.fixedInt(sp.plasmaF)) {
        this.explodeShot(shp.lane, shotlevel);
        this.blowPlasma(shp.lane);
        used = true;
      }
      if (used) {
        this.shots[i] = this.shots[this.shots.length - 1];
        this.shots.pop();
        i--;
      }
    }
  }

  updateSpikes() {
    const g = this.grid, L = this.level, H = this.hero;
    this.spikeRotAngle += 5;
    if (this.spikeRotAngle >= ANGLES) this.spikeRotAngle -= ANGLES;
    this.va.color = 0;
    for (let i = 0; i < g.numsegs; i++) {
      const sp = this.spikers[i];
      let j = sp.top;
      if (sp.direction) {
        sp.ballF = (sp.ballF + sp.direction) | 0;
        const k = Game.fixedInt(sp.ballF);
        if (k <= L.spTop) sp.direction = L.spSpeed;          // at the top: turn back down
        else if (k >= DEPTH) sp.direction = 0;               // back at the far end: gone
        if (k < j) { j = k; sp.top = k; }                    // ChangeSpike: the spike grows behind it
        if (sp.direction) this.drawSpiker(g.xc[i][k], g.yc[i][k], g.unitlen[k], this.spikeRotAngle);
      } else if (this.spikerDice() < L.spProb) {
        sp.direction = -L.spSpeed;
        sp.ballF = Game.setFixedInt(sp.ballF, DEPTH);
        if (Game.fixedInt(sp.plasmaF) > DEPTH && L.spPlasma) sp.plasmaF = Game.setFixedInt(sp.plasmaF, DEPTH);
      }
      if (Game.fixedInt(sp.plasmaF) <= DEPTH) {
        sp.plasmaF = (sp.plasmaF - L.spPlSpeed) | 0;
        const p = Game.fixedInt(sp.plasmaF);
        this.drawPlasma(i, p);
        if (p < 0) {
          this.sound('Whiz', 'B0');
          sp.plasmaF = Game.setFixedInt(sp.plasmaF, DEPTH + 1);
          H.lanestat[i] |= PlasMask;
        } else if (p < PLASMARANGE) H.lanestat[i] |= PlasMask;
      }
      if (j < DEPTH) {
        this.va.color = L.spColor[1];
        this.pixel(g.xc[i][j], g.yc[i][j]);
      }
    }
    this.spikeShotTests();
  }

  // FlySpikes: spikes during the ride. One that has reached the ship's depth makes its lane deadly.
  flySpikes(color) {
    const g = this.grid, H = this.hero;
    this.spikeShotTests();
    const botlevel = DEPTH - H.flydepth;
    for (let i = 0; i < g.numsegs; i++) {
      let toplevel = this.spikers[i].top - H.flydepth;
      if (toplevel <= ZOOMDEPTH) toplevel = ZOOMDEPTH + 1;
      if (toplevel < botlevel) {
        if (toplevel <= 0) H.lanestat[i] |= SpikeMask;
        this.va.color = this.level.spColor[1];
        this.pixel(g.xc[i][toplevel], g.yc[i][toplevel]);
        this.va.color = color;
        this.line(g.xc[i][botlevel], g.yc[i][botlevel], g.xc[i][toplevel], g.yc[i][toplevel]);
      }
    }
  }

  // ---- Fuseballs (STFuseBalls.c, Shapes.c) ----------------------------------------------------
  // Depth is kept in sixteenths (level = depth << 4) and the position across a lane in 256ths.
  updateFuseOff() {
    for (let j = FUSESEGMENTS - 1; j > 0; j--) for (let i = 0; i < 5; i++) this.fuseoff[i][j] = this.fuseoff[i][j - 1];
    for (let i = 0; i < 5; i++) this.fuseoff[i][0] = (this.fastRng.random() & 15) - 7;
  }

  fuseBallPoints(cx, cy, size, angle) {
    const arms = [];
    for (let i = 0; i < 5; i++) {
      const p = [];
      for (let j = 0; j < FUSESEGMENTS; j++) {
        let a = angle + this.fuseoff[i][j];
        if (a < 0) a += ANGLES;
        if (a >= ANGLES) a -= ANGLES;
        p.push(cx + Math.trunc((size * COSINS[a]) / FUSEDIVS[j]), cy + Math.trunc((size * SINS[a]) / FUSEDIVS[j]));
      }
      arms.push(p);
      angle += ANGLES / 5;
      if (angle >= ANGLES) angle -= ANGLES;
    }
    return arms;
  }

  drawFuseBall(cx, cy, size, angle) {
    this.fuseBallPoints(cx, cy, size, angle).forEach((p, i) => {
      this.va.color = this.level.fuColor[i];
      this.moveTo(cx, cy);
      for (let k = 0; k < p.length; k += 2) this.lineTo(p[k], p[k + 1]);
    });
  }

  blowFuseBall(cx, cy, size, angle) {
    const blow = { cx, cy, rotSpeed: 4, size: 10 };
    this.fuseBallPoints(cx, cy, size, angle).forEach((p, i) => {
      this.va.color = this.level.fuColor[i];
      this.moveTo(cx, cy);
      for (let k = 0; k < p.length; k += 2) this.blowUpLine(p[k], p[k + 1], blow);
    });
  }

  createNewBall() {
    if (this.numBalls < MAXFUSEBALLS) {
      this.numBalls++;
      const index = this.fuseballs.findIndex((b) => !b.activeflag), b = this.fuseballs[index];
      b.mode = FuseWaiting;
      b.level = DEPTH << 4;
      b.rotation = 0;
      b.activeflag = -1;
      this.starApproach(NOTIFY_FUSEBALL, index, FUSESTARCOLOR);
    }
  }

  // CreateSplitFuseBalls: two Fuseballs inside the Tanker's lane, a quarter in from each edge,
  // drifting apart.
  createSplitFuseBalls(lane, level) {
    for (let i = 0; i < 2; i++) {
      if (this.numBalls < MAXFUSEBALLS) {
        const b = this.fuseballs.find((x) => !x.activeflag);
        b.mode = FuseBrownian;
        b.lane = lane;
        b.activeflag = 1;
        b.level = level << 4;
        b.sublane = i ? LANEDIVISIONS - LANEDIVISIONS / 4 : LANEDIVISIONS / 4;
        b.lanespeed = i ? MAXLANESPEED : -MAXLANESPEED;
        b.levelspeed = 0;
        b.rotation = i ? 0 : ANGLES / 3;
        this.numBalls++;
      }
    }
  }

  // The Brownian case, which in the C then falls through to the sideways movement.
  fuseBallBrownian(b, rd) {
    const L = this.level, H = this.hero;
    // Near the end of a level Fuseballs stop sinking (the "(mz)" rule of 1.1.1).
    if (L.fuCount + (L.lvNumber >> 3) < L.totalCount) b.level += b.levelspeed;
    else b.level += b.levelspeed > 0 ? -b.levelspeed : b.levelspeed;
    if (b.level > (DEPTH << 4)) {
      b.level = DEPTH << 4;
      if (b.levelspeed > 0) b.levelspeed = -(b.levelspeed >> 1);
    } else if (b.level <= 0) {
      b.level = 0;
      b.levelspeed = 0;
      if (L.fuCount + Math.trunc(L.lvNumber / 8) >= L.totalCount) b.mode = FuseEdge;   // stays on the rim
    }
    if (b.level > (DEPTH << 3)) b.levelspeed -= ((rd & 0x3000) >> 12) - 1;
    else b.levelspeed += ((rd & 0x3000) >> 12) - 1;
    if (b.levelspeed > MAXLEVELSPEED || b.levelspeed <= -MAXLEVELSPEED) b.levelspeed = Math.trunc(b.levelspeed / 3);
    let j = rd & 0xff;
    if (b.lane === H.lane) j -= L.fuPlayerPlus;          // more likely to jump in the ship's lane
    if (j < L.fuWarpP) {
      b.mode = FuseWarp;
      j = (this.rng.posRandom() % WARPRANGE) - WARPRANGE + (DEPTH << 4);
      if (j < 0) j = 0;
      if (j > (DEPTH << 4)) j = DEPTH << 4;
      if (j > b.level + MAXWARP) j = b.level + MAXWARP;
      else if (j < b.level - MAXWARP) j = b.level - MAXWARP;
      b.warplevel = j;
      b.levelspeed = j < b.level ? -WARPSPEED : WARPSPEED;
    }
  }

  fuseBallSideways(b, rd) {
    const g = this.grid;
    b.sublane += b.lanespeed;
    while (b.sublane < 0) { b.lane -= 1; b.sublane += LANEDIVISIONS; }
    while (b.sublane >= LANEDIVISIONS) { b.sublane -= LANEDIVISIONS; b.lane += 1; }
    if (b.lane < 0) {
      if (g.wraps) b.lane += g.numsegs;
      else { b.lane = 0; b.sublane = 0; b.lanespeed = -b.lanespeed; }
    } else if (b.lane >= g.numsegs) {
      if (g.wraps) b.lane -= g.numsegs;
      else { b.lane--; b.sublane += LANEDIVISIONS - b.lanespeed; b.lanespeed = -b.lanespeed; }
    }
    b.lanespeed += (rd & 8192) ? -1 : 1;
    if (b.lanespeed > MAXLANESPEED || b.lanespeed < -MAXLANESPEED) b.lanespeed = Math.trunc(b.lanespeed / 2);
  }

  updateFuseBalls() {
    const g = this.grid, L = this.level, H = this.hero;
    this.updateFuseOff();
    for (const b of this.fuseballs) {
      if (!b.activeflag) continue;
      if (b.mode <= 0) {
        if (b.mode < 0) {                         // the star has arrived: jump down into the field
          b.lane = (-(b.mode + 1) / STARDIVISION) | 0;
          b.sublane = 0;
          b.mode = FuseWarp;
          b.warplevel = ((DEPTH << 4) / 3) | 0;
          b.levelspeed = -WARPSPEED;
          b.lanespeed = 0;
        }
        continue;
      }
      const rd = this.rng.random();
      if (b.mode === FuseEdge) L.edgeCount++;
      if (b.mode === FuseWarp) {
        b.level += b.levelspeed;
        if (b.levelspeed < 0 ? b.level < b.warplevel : b.level > b.warplevel) {
          b.level = b.warplevel;
          b.levelspeed = 0;
          b.mode = FuseBrownian;
        }
      } else {
        if (b.mode === FuseBrownian) this.fuseBallBrownian(b, rd);
        this.fuseBallSideways(b, rd);
      }
      b.rotation += FUSE_ROTATIONSPEED;
      if (b.rotation >= ANGLES) b.rotation -= ANGLES;

      const l = b.level >> 4;
      let x = g.x[b.lane][l], y = g.y[b.lane][l];
      // With no offset across the lane the far edge is not read (it may lie past the last lane).
      if (b.sublane) {
        x += Math.trunc(((g.x[b.lane + 1][l] - x) * b.sublane) / LANEDIVISIONS);
        y += Math.trunc(((g.y[b.lane + 1][l] - y) * b.sublane) / LANEDIVISIONS);
      }
      this.drawFuseBall(x, y, g.unitlen[l], b.rotation);

      // On the rim it is deadly unless it sits right on a lane edge (outer 8 of 256).
      if (l < FUSEDANGERLEVEL && b.sublane > (LANEDIVISIONS >> 5) && b.sublane < LANEDIVISIONS - (LANEDIVISIONS >> 5)) H.lanestat[b.lane] |= FuseMask;

      // It can be shot only in the middle half of a lane (a superzap gets it anywhere).
      if ((b.sublane > (LANEDIVISIONS >> 2) && b.sublane < LANEDIVISIONS - (LANEDIVISIONS >> 2)) || H.superzapping) {
        const zap = this.shotHitTest(b.lane, l);
        if (zap) {
          b.activeflag = 0;
          this.numBalls--;
          L.fuCount--;
          L.totalCount--;
          // Scored by depth: far third 750, middle third 500, near third 250 (and the far end itself).
          let points;
          if (DEPTH > l && l >= Math.trunc(DEPTH * 2 / 3)) points = L.fuBullseye;
          else if (Math.trunc(DEPTH * 2 / 3) > l && l >= Math.trunc(DEPTH / 3)) points = L.fuPoints;
          else points = L.fuPoints >> 1;
          this.increaseScore(points);
          if (this.options.showFuseScores && zap !== -2) this.addFLScore(x, y, points);
          this.blowFuseBall(x, y, g.unitlen[l], b.rotation);
          this.sound('Blow', 'B11');
        }
      }
    }
    if (this.numBalls < MAXFUSEBALLS && L.fuCount > this.numBalls) {
      if (this.rng.posRandom() < L.fuProb + L.probIncrease) this.createNewBall();
    }
    L.starCount += L.fuCount - this.numBalls;
    L.activeCount += this.numBalls;
  }

  // ---- floating Fuseball scores (STFloatingScores.c) ------------------------------------------
  initFloatingScores() {
    for (const f of this.flScores) f.age = 0;
    this.fsCount = 0;
    this.fsStart = 0;
  }

  addFLScore(x, y, score) {
    const f = this.flScores[(this.fsCount + this.fsStart) % MAXFLSCORES];
    this.fsDrawn.push({ value: score, x, y, scale: FLSCORE_SCALE });
    Object.assign(f, { age: FLSCORE_AGE, score, x, y, scale: FLSCORE_SCALE });
    this.fsCount++;
  }

  // Kept as written, including its loop bound: once the slot index wraps past 19 within one life
  // the bound falls below the start and the remaining numbers stay on screen (docs/M2B_FIDELITY.md).
  updateFloatingScores() {
    for (let i = this.fsStart; i < (this.fsCount + this.fsStart) % MAXFLSCORES; i++) {
      const f = this.flScores[i % MAXFLSCORES];
      f.age -= 1;
      if (f.age === 0 || this.hero.state === HeroFlying) {
        const k = this.fsDrawn.findIndex((d) => d.value === f.score && d.x === f.x && d.y === f.y && d.scale === f.scale);
        if (k >= 0) this.fsDrawn.splice(k, 1);
        f.age = 0;
        this.fsCount--;
        this.fsStart++;
      }
    }
  }

  // ---- Pulsars (STPulsar.c) -------------------------------------------------------------------
  drawPulsar(cx, cy, dx, dy, power) {
    dx >>= 1;
    dy >>= 1;
    const ex = cx + dx, ey = cy + dy;
    dx -= (power * dx) >> 5;
    dy -= (power * dy) >> 5;
    const bx = Math.trunc(dx / 3), by = Math.trunc(dy / 3);
    const normx = (-dy * power) >> 4, normy = (dx * power) >> 4;
    this.va.color = this.level.puColor;
    this.moveTo(ex + dx, ey + dy);
    this.lineTo(ex + dx - bx + normx, ey + dy - by + normy);
    this.lineTo(ex + bx - normx, ey + by - normy);
    this.lineTo(ex + normx, ey + normy);
    this.lineTo(ex - bx - normx, ey - by - normy);
    this.lineTo(ex - dx + bx + normx, ey - dy + by + normy);
    this.lineTo(ex - dx, ey - dy);
  }

  createNewPulsar() {
    if (this.activePulsars < MAXPULSARS) {
      const index = this.pulsars.findIndex((p) => p.state === INACTIVE), p = this.pulsars[index];
      p.state = STAR;
      p.lane = 0;
      p.levelF = DEPTH << 16;
      p.mirror = 0;
      p.pulscounter = 0;
      p.direction = this.rng.random() < 0 ? this.level.puRot : -this.level.puRot;
      this.starApproach(NOTIFY_PULSAR, index, this.level.puColor);
      this.activePulsars++;
    }
  }

  createSplitPulsars(lane, level) {
    const g = this.grid;
    for (let i = 0; i < 2; i++) {
      if (this.activePulsars < MAXPULSARS) {
        const p = this.pulsars.find((x) => x.state === INACTIVE);
        p.vertex = lane + i;
        if (p.vertex >= g.numsegs) p.vertex -= g.numsegs;
        p.state = ACTIVE;
        p.levelF = level << 16;
        p.mirror = 0;
        p.pulscounter = 0;
        p.direction = i ? this.level.puRot : -this.level.puRot;
        let delta = g.nextSeg[p.vertex] - g.prevSeg[p.vertex];
        if (delta < 0) delta += ANGLES;
        if (p.direction < 0) p.rotation = g.nextSeg[p.vertex] - Math.trunc(delta / 2);
        else p.rotation = g.prevSeg[p.vertex] + Math.trunc(delta / 2);
        // As with split Flippers the lane is recomputed before anything reads it.
        p.lane = g.laneSel[p.vertex][((p.rotation % ANGLES) + ANGLES) % ANGLES];
        this.activePulsars++;
      }
    }
  }

  pulsarSegSkip(p) {
    p.rotation += ANGLES / 2;
    if (p.rotation >= ANGLES) p.rotation -= ANGLES;
    p.mirror = p.mirror ? 0 : 1;
    if ((p.levelF >> 16) === 0) this.hero.lanestat[this.grid.laneSel[p.vertex][p.rotation]] |= PulsMask;
  }

  // Unlike a Flipper, a Pulsar stops on every vertex it reaches and charges there.
  pulsarToVertex(p, up) {
    const g = this.grid;
    let bounced = false;
    p.pulscounter = this.level.puTime;           // DoPulsing
    if (up) {
      p.vertex++;
      if (g.wraps) { if (p.vertex >= g.numsegs) p.vertex = 0; } else if (p.vertex >= g.numsegs) {
        p.vertex = g.numsegs - 1;
        bounced = true;
        if ((p.levelF >> 16) === 0) this.hero.lanestat[p.vertex] |= PulsMask;
      }
    } else {
      p.vertex--;
      if (g.wraps) { if (p.vertex < 0) p.vertex = g.numsegs - 1; } else if (p.vertex === 0) {
        p.vertex = 1;
        bounced = true;
        if ((p.levelF >> 16) === 0) this.hero.lanestat[0] |= PulsMask;
      }
    }
    if (bounced) p.direction = -p.direction; else this.pulsarSegSkip(p);
  }

  updateActivePulsar(p) {
    const g = this.grid, L = this.level, H = this.hero;
    p.levelF = (p.levelF - L.puSpeed) | 0;
    if ((p.levelF >> 16) <= 0) {
      p.levelF &= 0xffff;
      L.edgeCount++;
    }
    const y = p.direction;
    if (p.pulscounter === 0) {
      const x = p.rotation;
      let dx = g.nextSeg[p.vertex] - x, dy = g.prevSeg[p.vertex] - x;
      if (dx < -ANGLES) dx = y + y;
      if (dy < -ANGLES) dy = y + y;
      if (y > 0) {
        if (dx <= 0) dx += ANGLES;
        if (dy <= 0) dy += ANGLES;
        if (dx < dy) {
          if (y >= dx) { p.rotation += dx; this.pulsarToVertex(p, true); } else p.rotation += y;
        } else if (y >= dy) { p.rotation += dy; this.pulsarToVertex(p, false); } else p.rotation += y;
        if (p.rotation >= ANGLES) p.rotation -= ANGLES;
      } else {
        if (dx >= 0) dx -= ANGLES;
        if (dy >= 0) dy -= ANGLES;
        if (dx > dy) {
          if (y <= dx) { p.rotation += dx; this.pulsarToVertex(p, true); } else p.rotation += y;
        } else if (y <= dy) { p.rotation += dy; this.pulsarToVertex(p, false); } else p.rotation += y;
        if (p.rotation < 0) p.rotation += ANGLES;
      }
    }
    p.lane = g.laneSel[p.vertex][p.rotation];

    const depth = p.levelF >> 16;
    if (p.pulscounter) {
      if (L.puPulsDepth > depth) {
        p.pulscounter--;
        // Deadly in its lane for the middle part of the charge, from 3/4 down to 3/10 of puTime.
        if (p.pulscounter < Math.trunc(L.puTime * 0.75) && p.pulscounter > Math.trunc(L.puTime * 0.30)) H.lanestat[p.lane] |= PulsMask;
        if (this.pulsarPower >= 13 && p.pulscounter < (L.puTime >> 2)) p.pulscounter = 0;
      } else p.pulscounter = 0;                  // too deep to charge
    }

    let dx = g.unitlen[depth];
    const dy = (dx * -SINS[p.rotation]) >> 8;
    dx = (dx * COSINS[p.rotation]) >> 8;
    const x = g.x[p.vertex][depth], yy = g.y[p.vertex][depth];
    if (p.mirror) this.drawPulsar(x + dx, yy + dy, -dx, -dy, this.pulsarPower);
    else this.drawPulsar(x, yy, dx, dy, this.pulsarPower);

    if (depth === 0) H.segmstat[p.vertex] |= PulsMask;

    if (this.shotHitTest(p.lane, depth)) {
      this.addCrack(x, yy, -dx >> 2, -dy >> 2, L.puColor, g.unitlen[depth], PulsarCrack, p.rotation, -2 * p.direction, 10);
      L.puCount--;
      L.totalCount--;
      this.sound('Splitter', 'B13');
      this.increaseScore(L.puPoints);
      p.state = INACTIVE;
      this.activePulsars--;
    }
  }

  updatePulsars() {
    const g = this.grid, L = this.level;
    let power = this.frameCounter & 31;
    if (this.activePulsars && power === 30) this.sound('Phazer2', 'B9');
    if (power > 15) power = 31 - power;
    this.pulsarPower = power;                    // 0..15..0 over 32 steps: how flat Pulsars are drawn
    for (const p of this.pulsars) {
      if (p.state < 0) {
        p.vertex = (-(p.state + 1) / STARDIVISION) | 0;
        p.state = ACTIVE;
        if (!g.wraps && p.vertex === 0) p.vertex = 1;
        if (p.vertex > g.numsegs) p.vertex = g.numsegs;
        p.rotation = p.direction < 0 ? g.nextSeg[p.vertex] : g.prevSeg[p.vertex];
      } else if (p.state === ACTIVE) this.updateActivePulsar(p);
    }
    if (this.activePulsars < MAXPULSARS && L.puCount > this.activePulsars) {
      if (this.rng.posRandom() < L.puProb + L.probIncrease) this.createNewPulsar();
    }
    L.starCount += L.puCount - this.activePulsars;
    L.activeCount += this.activePulsars;
  }

  // ---- centre stars (STStars.c): enemies wait and arrive as stars beyond the far rim ---------
  initCStars() {
    this.firstUnused = 0;
    this.stars = [];
    for (let i = 0; i < MAXCENTERSTARS; i++) {
      const s = { index: [0, 0], direction: [0, 0], ratio: CENTERSTARTRATIO, color: i & 7, state: STAR_AVAILABLE, notify: -1, kind: NOTIFY_FLIPPER };
      for (let d = 0; d < 2; d++) {
        s.index[d] = this.rng.posRandom() % this.grid.starsegs;
        s.direction[d] = ((this.rng.random() & 1) << 1) - 1;
      }
      this.stars.push(s);
    }
  }

  updateCStars() {
    const g = this.grid;
    let availcount = this.level.starCount;
    for (let i = 0; i < this.stars.length; i++) {
      let csp = this.stars[i];
      const x1 = g.starx[csp.index[1]][1], x0 = g.starx[csp.index[0]][0] - x1;
      const y1 = g.stary[csp.index[1]][1], y0 = g.stary[csp.index[0]][0] - y1;
      if (csp.state === STAR_USED) {
        csp.ratio += ARRIVALSPEED;
        if (csp.ratio >= 256) {
          csp.ratio = CENTERSTARTRATIO;
          csp.state = STAR_AVAILABLE;
          csp.color = 0;
          const temp = csp;
          // The original rolls a new path here and then overwrites it; the rolls still happen.
          for (let d = 0; d < 2; d++) { this.rng.posRandom(); this.rng.random(); }
          this.firstUnused--;
          this.stars[i] = this.stars[this.firstUnused];
          this.stars[this.firstUnused] = temp;
          csp = this.stars[i];
          this.notifyList(temp.kind)[temp.notify][this.notifyField(temp.kind)] = -1 - temp.index[0];
        }
      } else if (availcount-- > 0) {
        csp.color++;
        if (csp.color > 6) csp.color = 0;
      } else csp.state = STAR_UNAVAILABLE;

      if (csp.state !== STAR_UNAVAILABLE) {
        this.va.color = csp.color;
        this.pixel(x1 + Math.trunc(x0 * csp.ratio / 256), y1 + Math.trunc(y0 * csp.ratio / 256));
      } else csp.state = STAR_AVAILABLE;

      for (let d = 0; d < 2; d++) {
        csp.index[d] += csp.direction[d];
        if (g.wraps) {
          if (csp.index[d] < 0) csp.index[d] += g.starsegs;
          else if (csp.index[d] >= g.starsegs) csp.index[d] -= g.starsegs;
        } else {
          if (csp.index[d] <= 0) { csp.index[d] = 0; csp.direction[d] = -csp.direction[d]; }
          if (csp.index[d] >= g.starsegs) { csp.index[d] = g.starsegs; csp.direction[d] = -csp.direction[d]; }
        }
      }
    }
  }

  notifyList(kind) {
    return kind === NOTIFY_TANKER ? this.tankers : kind === NOTIFY_FUSEBALL ? this.fuseballs : kind === NOTIFY_PULSAR ? this.pulsars : this.flippers;
  }
  // The field the star writes on arrival: Fuseballs keep it in their movement mode.
  notifyField(kind) { return kind === NOTIFY_FUSEBALL ? 'mode' : 'state'; }

  // kind and index name the enemy whose state the star will set on arrival (the C passes a pointer).
  starApproach(kind, index, color) {
    const enemy = this.notifyList(kind)[index], field = this.notifyField(kind);
    if (this.firstUnused >= this.stars.length) {
      enemy[field] = -(this.rng.posRandom() % (this.grid.numsegs - 1) + 1);
    } else {
      const s = this.stars[this.firstUnused];
      s.state = STAR_USED;
      s.notify = index;
      s.kind = kind;
      s.color = color;
      this.firstUnused++;
      enemy[field] = 0;                          // star (Fuseballs: Waiting)
    }
  }

  // ---- debris (STCrack.c) ---------------------------------------------------------------------
  addCrack(x, y, xv, yv, color, size, partcode, rotation, rotspeed, count) {
    if (this.cracks.length < MAXCRACKS) this.cracks.push({ x, y, xv, yv, color, size, partcode, rotation, rotspeed, count });
  }

  flipperHalf1(cx, cy, dx, dy) {
    this.va.color = 2;                           // fixed colour 2 in the original, not the level's
    const dx4 = dx >> 2, dy4 = dy >> 2, dx8 = dx >> 3, dy8 = dy >> 3;
    this.moveTo(cx, cy);
    this.lineTo(cx + Math.trunc(dx / 2) + dy8, cy + Math.trunc(dy / 2) - dx8);
    this.lineTo(cx + dx8 + dy4, cy + dy8 - dx4);
    this.lineTo(cx + dx4 + dy8, cy + dy4 - dx8);
    this.lineTo(cx, cy);
  }

  playerHalf(cx, cy, dx, dy, side) {             // PlayerHalf1 (side 1) and PlayerHalf2 (side -1)
    const x4 = dx >> 2, y4 = dy >> 2, x8 = dx >> 3, y8 = dy >> 3;
    this.moveTo(cx, cy);
    this.lineTo(cx + side * ((dx >> 1) + y4), cy + (dy >> 1) - x4);
    this.lineTo(cx + side * ((dx >> 1) + y8), cy + (dy >> 1) - x8);
    this.lineTo(cx + side * x8, cy + y8);
    this.lineTo(cx + side * (x4 - y4), cy + y4 + x4);
    this.lineTo(cx, cy);
  }

  updateCracks() {
    for (let i = 0; i < this.cracks.length; i++) {
      const cp = this.cracks[i];
      cp.x += cp.xv;
      cp.y += cp.yv;
      cp.rotation += cp.rotspeed;
      while (cp.rotation >= ANGLES) cp.rotation -= ANGLES;
      while (cp.rotation < 0) cp.rotation += ANGLES;
      let dx = (cp.size * COSINS[cp.rotation]) >> 8, dy = (cp.size * -SINS[cp.rotation]) >> 8;
      this.va.color = cp.color;
      if (cp.partcode === FlipperLeft || cp.partcode === FlipperRight) this.flipperHalf1(cp.x, cp.y, dx, dy);
      else if (cp.partcode === PlayerLeft) this.playerHalf(cp.x, cp.y, dx, dy, 1);
      else if (cp.partcode === PlayerRight) this.playerHalf(cp.x, cp.y, dx, dy, -1);
      else if (cp.partcode === PulsarCrack) this.drawPulsar(cp.x, cp.y, dx, dy, 30 - cp.count * 2);
      else if (cp.partcode === FlyingVector) {
        dx >>= 1; dy >>= 1;
        this.line(cp.x - dx, cp.y - dy, cp.x + dx, cp.y + dy);
      }
      if (--cp.count <= 0) {
        this.cracks[i] = this.cracks[this.cracks.length - 1];
        this.cracks.pop();
        i--;
      }
    }
  }

  // ---- views for renderers and tests ----------------------------------------------------------
  // Lines that stay on screen between steps: the field, score, spare ships, level number.
  // Returned as { lines: [x1, y1, x2, y2, color, ...], score, level, lives, message }.
  staticScene() {
    const lines = [];
    if (this.fieldVisible) {
      const g = this.grid, l = fieldLines(g), borders = g.numsegs + (g.wraps ? 0 : 1);
      for (let i = 0; i < l.length; i += 4) {
        const k = i / 4 - borders;                // near-rim edges follow the lane borders
        if (k >= 0 && k < g.numsegs && this.hero.lanemissing[k]) continue;
        lines.push(l[i], l[i + 1], l[i + 2], l[i + 3], COLOR_BG2);
      }
      // Spikes are still lines too, from the far end up to their top, in the first background colour.
      for (let i = 0; i < g.numsegs; i++) {
        const top = this.spikers[i].top;
        if (top < DEPTH) lines.push(g.xc[i][top], g.yc[i][top], g.xc[i][DEPTH], g.yc[i][DEPTH], COLOR_BG1);
      }
    }
    // DisplayLives: ScoreSegmentScale is 15 on a 640 x 480 screen.
    const S = 15, dx = S + S, sx = (dx * 3) >> 2, y = S + S + 4 + S;
    for (let i = 0; i < Math.min(this.hero.lives, 8); i++) {
      const p = Game.staticPlayerOutline(S + dx * i, y, sx, 0);
      for (let k = 2; k < p.length; k += 2) lines.push(p[k - 2], p[k - 1], p[k], p[k + 1], COLOR_BG1);
    }
    return {
      lines,
      score: { value: this.hero.score, x: (S + 7) * 8 + 10, y: S + S + 4, scale: S, color: COLOR_BG1 },
      level: { value: this.level.lvNumber, x: (this.grid.frame.right >> 1) - 7 - 3, y: 7 * 2 + 4, scale: 7, color: COLOR_BG2 },
      message: this.messageScene(),
      scoreToBeat: this.scoreToBeatScene(),
      counters: this.counters ? [
        { value: this.counters.total, x: this.grid.frame.right - 10, y: 60, scale: 5, color: this.level.lvColor === 5 ? COLOR_BG1 : COLOR_BG2 },
        { value: this.counters.edge, x: this.grid.frame.right - 10, y: 80, scale: 5, color: this.level.lvColor === 5 ? COLOR_BG1 : COLOR_BG2 },
      ] : [],
      credit: this.credit,
      numbers: this.fsDrawn.map((d) => ({ ...d, color: COLOR_BG1 })),
    };
  }

  // IncreaseScore's display, top right: rank and name at scale 2, the score at scale 4.
  scoreToBeatScene() {
    if (!this.scoreToBeat) return null;
    const f = this.grid.frame, small = 1 + (15 >> 3), big = small * 2, color = this.level.lvColor === 5 ? COLOR_BG1 : COLOR_BG2;
    return {
      text: this.scoreToBeat.rank + this.scoreToBeat.name, x: f.right - 1 - 8 * (small * 3 + 3), y: (small << 2) + 4, textScale: small,
      score: this.scoreToBeat.score, scoreX: f.right - (big + 7) + 1, scoreY: big * 6 + 5, scoreScale: big, color,
    };
  }

  // DoZapRecharge (bottom of the screen, scale 3) and DoWatchSpikesMsg (mid-screen, scale 8).
  messageScene() {
    if (!this.message) return null;
    const f = this.grid.frame, big = this.message === 'AVOID SPIKES', scale = big ? 8 : 3;
    return { text: this.message, x: (f.right - this.message.length * (scale * 3 + 3)) >> 1, y: big ? (f.bottom >> 1) - 2 : f.bottom - 2, scale, color: COLOR_BG1 };
  }

  // Everything that decides future behaviour, as plain data (for replay comparison).
  snapshot() {
    const H = this.hero, L = this.level;
    return {
      phase: this.phase, introStage: this.introStage, frameCounter: this.frameCounter, seed: this.rng.seed,
      fieldDistance: this.fieldDistance, fieldVisible: this.fieldVisible, cumulativerr: this.cumulativerr,
      shotRotation: this.shotRotation, firstUnused: this.firstUnused, activeFlippers: this.activeFlippers,
      levelComplete: this.levelComplete, levelBonus: this.levelBonus, levelStBonus: this.levelStBonus,
      hero: { ...H, lanestat: H.lanestat.slice(), segmstat: H.segmstat.slice() },
      level: { number: L.lvNumber, field: L.lvField, flCount: L.flCount, fuCount: L.fuCount, puCount: L.puCount, totalCount: L.totalCount, edgeCount: L.edgeCount, starCount: L.starCount, activeCount: L.activeCount, probIncrease: L.probIncrease, plSuperZaps: L.plSuperZaps, spStart: L.spStart, tankCounts: L.tk.map((t) => t.count) },
      tankers: this.tankers.map((t) => ({ ...t })), activeTankers: this.activeTankers, activeTypes: this.activeTypes.slice(),
      fuseballs: this.fuseballs.map((b) => ({ ...b })), numBalls: this.numBalls, fuseoff: this.fuseoff.map((r) => r.slice()), fastSeed: this.fastRng.seed,
      pulsars: this.pulsars.map((p) => ({ ...p })), activePulsars: this.activePulsars, pulsarPower: this.pulsarPower,
      flScores: this.flScores.map((f) => ({ ...f })), fsCount: this.fsCount, fsStart: this.fsStart, fsDrawn: this.fsDrawn.map((d) => ({ ...d })),
      megaStars: this.megaStars.map((st) => ({ ...st })), starTwist: this.starTwist.slice(), newStarTwist: this.newStarTwist.slice(), oldStarTwist: this.oldStarTwist.slice(), twister: this.twister, introPlan: this.introPlan.slice(), introRides: this.introRides,
      spikers: this.spikers.slice(0, this.grid.numsegs).map((s) => ({ ...s })), spikeRotAngle: this.spikeRotAngle,
      messageSteps: this.messageSteps, message: this.message, flyField: this.flyField, flySpike: this.flySpike,
      restart: this.restart, scoretoBeatIndex: this.scoretoBeatIndex, scoreToBeat: this.scoreToBeat && { ...this.scoreToBeat }, counters: this.counters && { ...this.counters },
      recordCount: this.recordCount, credit: this.credit && { ...this.credit }, finalDeathMode: this.finalDeathMode, highestLastLevel: this.highestLastLevel,
      shots: this.shots.map((s) => ({ ...s })),
      flippers: this.flippers.map((f) => ({ ...f })),
      stars: this.stars.map((s) => ({ ...s, index: s.index.slice(), direction: s.direction.slice() })),
      cracks: this.cracks.map((c) => ({ ...c })),
      explosions: this.explosions.map((e) => ({ ...e })),
      colors: this.colors.map((c) => c.slice()),
    };
  }
}
