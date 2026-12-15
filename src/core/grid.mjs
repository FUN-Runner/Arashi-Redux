// SPDX-License-Identifier: GPL-2.0-only
// Playfield geometry. Translated from GridTest.c (CreateFit, MakeSpots), STORM.h and VASins.c,
// Arashi 1.1.1, Copyright (c) 1989-1994 Juri Munkki (MIT, see research/ARASHI-LICENSE.txt).
// All tables are integer screen coordinates exactly as the original builds them; the gameplay
// code relies on that (it derives shapes with shifts of pixel distances).

export const ANGLES = 120;
export const DEPTH = 120;
export const STARTDEPTH = 20;
export const ZOOMDEPTH = -19;
export const STARDIVISION = 4;
export const FIELDSTART = 2 * DEPTH;
export const FIELDADVANCE = 8;
export const FRAME = { left: 0, top: 0, right: 640, bottom: 480 };   // the original 640 x 480 screen

const SOURCE_PI = 3.1415926535;
const TWIST_DIVIDE = 32;

// VAInitSins: Sins[a] = sin(a * 2 * PI / ANGLES) * 256, truncated to int.
export const SINS = [];
export const COSINS = [];
for (let a = 0; a < ANGLES; a++) {
  SINS.push(Math.trunc(Math.sin(a * 2 * SOURCE_PI / ANGLES) * 256));
  COSINS.push(Math.trunc(Math.cos(a * 2 * SOURCE_PI / ANGLES) * 256));
}

// A depth-indexed table. Depths run from ZOOMDEPTH to DEPTH, so the index can be negative,
// as with the original's offset pointers.
function depthTable() { return {}; }

export function createGrid(space, frame = FRAME) {
  const numsegs = space.ang.length;
  const angularConstant = SOURCE_PI * 2.0 / ANGLES;
  let x = 0, y = 0, a = 0, xmin = 0, xmax = 0, ymin = 0, ymax = 0;
  for (let i = 0; i < numsegs; i++) {
    a += space.ang[i];
    const t = a * angularConstant;
    x += Math.cos(t);
    y -= Math.sin(t);
    if (x < xmin) xmin = x; else if (x > xmax) xmax = x;
    if (y < ymin) ymin = y; else if (y > ymax) ymax = y;
  }
  // Margins, widened where the twisted far end would stick out.
  const normalmargin = 1.05;
  xmin -= normalmargin; ymin -= normalmargin; xmax += normalmargin; ymax += normalmargin;
  const xshift = space.xoff / TWIST_DIVIDE, yshift = space.yoff / TWIST_DIVIDE;
  let twistBot = (xmax - xshift) * STARTDEPTH / (DEPTH + STARTDEPTH) + xshift;
  if (twistBot > xmax) xmax = twistBot;
  twistBot = (xmin - xshift) * STARTDEPTH / (DEPTH + STARTDEPTH) + xshift;
  if (twistBot < xmin) xmin = twistBot;
  twistBot = (ymax - yshift) * STARTDEPTH / (DEPTH + STARTDEPTH) + yshift;
  if (twistBot > ymax) ymax = twistBot;
  twistBot = (ymin - yshift) * STARTDEPTH / (DEPTH + STARTDEPTH) + yshift;
  if (twistBot < ymin) ymin = twistBot;

  x = -(xmin + xmax) / 2;
  y = -(ymin + ymax) / 2;
  const xcen = Math.trunc((frame.right + frame.left) / 2);
  const ycen = Math.trunc((frame.bottom + frame.top) / 2);
  let sx = (frame.right - frame.left) / (xmax - xmin);
  const sy = (frame.bottom - frame.top) / (ymax - ymin);
  if (sy < sx) sx = sy;

  const outline = {
    numsegs, wraps: space.wraps,
    xoff: Math.trunc(space.xoff * sx / TWIST_DIVIDE),
    yoff: Math.trunc(space.yoff * sx / TWIST_DIVIDE),
    unitlen: Math.trunc(sx),
    x: [], y: [],
  };
  x = sx * x + 0.5;
  y = sx * y + 0.5;
  a = 0;
  for (let i = 0; i < numsegs; i++) {
    a += space.ang[i];
    const t = a * angularConstant;
    outline.x[i] = Math.trunc(x);
    outline.y[i] = Math.trunc(y);
    x += Math.cos(t) * sx;
    y -= Math.sin(t) * sx;
  }
  outline.x[numsegs] = Math.trunc(x);
  outline.y[numsegs] = Math.trunc(y);
  if (space.wraps) {
    outline.x[numsegs] = outline.x[0];
    outline.y[numsegs] = outline.y[0];
  }

  // Segment directions seen from each vertex, and the lane a hanging enemy belongs to.
  const nextSeg = [], prevSeg = [], laneSel = [];
  let j = 0, k = 0;
  for (let i = 0; i < numsegs; i++) {
    j += space.ang[i];
    nextSeg[i] = (j + 4 * ANGLES) % ANGLES;
  }
  nextSeg[numsegs] = nextSeg[0];
  for (let i = 0; i <= numsegs; i++) {
    prevSeg[i] = (ANGLES / 2 + nextSeg[(i - 1 + numsegs) % numsegs]) % ANGLES;
  }
  for (let i = 0; i <= numsegs; i++) {
    laneSel[i] = new Array(ANGLES).fill(0);
    k = Math.trunc((nextSeg[i] + prevSeg[i]) / 2);
    if (nextSeg[i] < k) k += ANGLES / 2;
    for (j = k; j < k + ANGLES / 2; j++) laneSel[i][j % ANGLES] = i;
    for (j = k + ANGLES / 2; j < k + ANGLES; j++) laneSel[i][j % ANGLES] = i - 1;
  }
  for (j = 0; j < ANGLES; j++) if (laneSel[0][j] === -1) laneSel[0][j] = numsegs - 1;
  for (j = k; j < k + ANGLES / 2; j++) laneSel[numsegs][j % ANGLES] = 0;
  if (!space.wraps) {
    prevSeg[0] = -999;
    nextSeg[numsegs] = -999;
    for (j = 0; j < ANGLES; j++) {
      laneSel[0][j] = 0;
      laneSel[numsegs][j] = numsegs - 1;
    }
  }

  // MakeSpots: perspective tables for every depth.
  const g = {
    numsegs, wraps: space.wraps ? 1 : 0, outline, xcen, ycen, frame,
    nextSeg, prevSeg, laneSel,
    x: [], y: [], xc: [], yc: [], unitlen: depthTable(),
    starsegs: numsegs * STARDIVISION, starx: [], stary: [],
  };
  for (let i = 0; i <= numsegs; i++) { g.x[i] = depthTable(); g.y[i] = depthTable(); g.xc[i] = depthTable(); g.yc[i] = depthTable(); }
  for (let d = ZOOMDEPTH; d <= DEPTH; d++) {
    for (let i = 0; i <= numsegs; i++) {
      g.x[i][d] = Math.trunc(((outline.x[i] - outline.xoff) * STARTDEPTH) / (STARTDEPTH + d)) + xcen + outline.xoff;
      g.y[i][d] = Math.trunc(((outline.y[i] - outline.yoff) * STARTDEPTH) / (STARTDEPTH + d)) + ycen + outline.yoff;
    }
    g.unitlen[d] = Math.trunc((outline.unitlen * STARTDEPTH) / (STARTDEPTH + d));
  }
  for (let d = ZOOMDEPTH + 1; d < DEPTH + 1; d++) {
    for (let i = 0; i < numsegs; i++) {
      g.xc[i][d] = (g.x[i][d] + g.x[i + 1][d]) >> 1;
      g.yc[i][d] = (g.y[i][d] + g.y[i + 1][d]) >> 1;
    }
  }
  // Paths of the stars that circle beyond the far end of the field.
  for (let i = 0; i <= g.starsegs; i++) { g.starx[i] = [0, 0]; g.stary[i] = [0, 0]; }
  for (let d = 0; d < 2; d++) {
    for (let i = 0; i <= numsegs; i++) {
      g.starx[i * STARDIVISION][d] = Math.trunc(((outline.x[i] - outline.xoff) * STARTDEPTH) / (STARTDEPTH + DEPTH + (DEPTH * 2) * d)) + xcen + outline.xoff;
      g.stary[i * STARDIVISION][d] = Math.trunc(((outline.y[i] - outline.yoff) * STARTDEPTH) / (STARTDEPTH + DEPTH + (DEPTH * 2) * d)) + ycen + outline.yoff;
    }
    for (let i = 0; i < g.starsegs; i += STARDIVISION) {
      for (j = 1; j < STARDIVISION; j++) {
        g.starx[i + j][d] = Math.trunc((g.starx[i + STARDIVISION][d] - g.starx[i][d]) * j / STARDIVISION) + g.starx[i][d];
        g.stary[i + j][d] = Math.trunc((g.stary[i + STARDIVISION][d] - g.stary[i][d]) * j / STARDIVISION) + g.stary[i][d];
      }
    }
  }
  return g;
}

// FieldRide: the whole field drawn at an extra distance, used while it flies in or away.
// Returns the line list [x1, y1, x2, y2, ...] in screen coordinates.
export function fieldRideLines(g, fieldDistance) {
  const w = g.outline, lines = [], x = [], y = [], xb = [], yb = [];
  for (let i = 0; i <= g.numsegs; i++) {
    x[i] = Math.trunc(((w.x[i] - w.xoff) * STARTDEPTH) / (STARTDEPTH + fieldDistance)) + g.xcen + w.xoff;
    y[i] = Math.trunc(((w.y[i] - w.yoff) * STARTDEPTH) / (STARTDEPTH + fieldDistance)) + g.ycen + w.yoff;
    xb[i] = Math.trunc(((w.x[i] - w.xoff) * STARTDEPTH) / (STARTDEPTH + DEPTH + fieldDistance)) + g.xcen + w.xoff;
    yb[i] = Math.trunc(((w.y[i] - w.yoff) * STARTDEPTH) / (STARTDEPTH + DEPTH + fieldDistance)) + g.ycen + w.yoff;
    lines.push(x[i], y[i], xb[i], yb[i]);
  }
  for (let i = 1; i <= g.numsegs; i++) lines.push(x[i - 1], y[i - 1], x[i], y[i]);
  for (let i = 1; i <= g.numsegs; i++) lines.push(xb[i - 1], yb[i - 1], xb[i], yb[i]);
  return lines;
}

// The static field of RedrawField: lane borders plus the near and far rims.
export function fieldLines(g) {
  const lines = [];
  let i;
  for (i = 0; i < g.numsegs; i++) lines.push(g.x[i][0], g.y[i][0], g.x[i][DEPTH], g.y[i][DEPTH]);
  if (!g.wraps) lines.push(g.x[i][0], g.y[i][0], g.x[i][DEPTH], g.y[i][DEPTH]);
  for (let j = 0; j <= DEPTH; j += DEPTH) {
    for (i = 0; i < g.numsegs; i++) lines.push(g.x[i][j], g.y[i][j], g.x[i + 1][j], g.y[i + 1][j]);
  }
  return lines;
}
