// SPDX-License-Identifier: GPL-2.0-only
// VARandom from VARandom.c, Arashi 1.1.1, Copyright (c) 1991-1992 Juri Munkki (MIT).
// The 68k assembly computes seed = seed * 16807 mod (2^31 - 1) and returns the low 16 bits.

const MODULUS = 0x7fffffff;

export class VARandomGenerator {
  constructor(seed = 1) { this.setSeed(seed); }

  // Any integer is accepted; 0 would lock the generator, so it is mapped into 1..2^31-2.
  setSeed(seed) {
    let s = Math.trunc(Number(seed)) % MODULUS;
    if (s < 0) s += MODULUS;
    if (s === 0) s = 1;
    this.seed = s;
  }

  advance() {
    this.seed = (this.seed * 16807) % MODULUS;   // below 2^46, exact in a double
    return this.seed;
  }

  // int VARandom(): low word of the new seed as a signed 16-bit value.
  random() { return (this.advance() << 16) >> 16; }

  // VAPosRandom(): the same word, unsigned.
  posRandom() { return this.advance() & 0xffff; }
}
