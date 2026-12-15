// SPDX-License-Identifier: GPL-2.0-only
// ArashiScript compiler and evaluator. Translated from Parser.c (GameCompiler), Arashi 1.1.1,
// Copyright (c) 1993-1994 Juri Munkki (MIT, see research/ARASHI-LICENSE.txt).
// Behaviour kept from the original: lazy evaluation cached per level, later assignments replace
// earlier ones, "a min b" is a lower bound and "a max b" an upper bound, a circular reference
// reads the stale value, a parse error stops reading the script for good.
//
// Three details follow the shipped 1.1.1 68k code rather than plain C semantics; they were read
// from its disassembly (docs/M2A_FIDELITY.md):
//  - "^" is the THINK C library pow, which answers a domain error with minus infinity, not NaN;
//  - "<" is true and "min" takes its right-hand side when a NaN is involved (the code branches
//    on integer-style conditions after the SANE compare);
//  - ">" , "=" and "max" treat a NaN the ordinary way.

// THINK C ANSI pow as compiled into Arashi 1.1.1 (CODE 4, "pow"): a negative base with a
// non-integer exponent sets errno to EDOM and returns the library's minus-infinity constant.
// The zero-base case is as reported from the same disassembly; the shipped script never reaches it.
export function thinkCPow(x, y) {
  if (x < 0 && y !== Math.trunc(y)) return -Infinity;
  if (x === 0 && y <= 0) return -Infinity;
  return Math.pow(x, y);
}

const KEYWORDS = new Map([['min', 'min'], ['max', 'max'], ['random', 'fun0'], ['sin', 'fun1'], ['cos', 'fun1'], ['int', 'fun1'], ['round', 'fun1'], ['level', 'level']]);

function isLetter(c) { return (c >= 97 && c <= 122) || (c >= 65 && c <= 90); }
// MatchVariable: after the first letter the original accepts 'a'..'}', 'A'..']', '_', '.', digits.
function isNameChar(c) { return (c >= 97 && c <= 125) || c === 95 || (c >= 65 && c <= 93) || c === 46 || (c >= 48 && c <= 57); }
function isDigit(c) { return c >= 48 && c <= 57; }

export class ArashiScript {
  // text keeps the original CR line ends; random() supplies the script's "random" function (0..1).
  constructor(text, random = () => 0) {
    this.text = text;
    this.random = random;
    this.fromLevel = 32000;
    this.upToLevel = -1;
    this.currentLevel = 0;
    this.reset();
  }

  reset() {
    this.vars = new Map();      // name -> {value, calcLevel}
    this.programs = new Map();  // name -> instruction list (reverse Polish)
    this.pos = 0;
    this.lookahead = null;
  }

  variable(name) {
    let v = this.vars.get(name);
    if (!v) { v = { value: 0, calcLevel: -1 }; this.vars.set(name, v); }
    return v;
  }

  // LexRead
  lex() {
    const t = this.text;
    for (;;) {
      let c = t.charCodeAt(this.pos);
      while (c <= 32 && c > 0) c = t.charCodeAt(++this.pos);
      if (this.pos >= t.length || c === 0) return { kind: 'eof' };
      const ch = t[this.pos];
      if (ch === '/') {
        if (t[this.pos + 1] === '*') { const e = t.indexOf('*/', this.pos + 2); this.pos = e < 0 ? t.length : e + 2; continue; }
        if (t[this.pos + 1] === '/') { const e = t.indexOf('\r', this.pos + 2); this.pos = e < 0 ? t.length : e + 1; continue; }
        this.pos++; return { kind: '/' };
      }
      if ('+-|*%^><=()'.includes(ch)) { this.pos++; return { kind: ch }; }
      if (isLetter(c)) {
        let e = this.pos + 1;
        while (e < t.length && isNameChar(t.charCodeAt(e))) e++;
        const name = t.slice(this.pos, e);
        this.pos = e;
        const key = KEYWORDS.get(name);
        if (key) return { kind: key, name };
        this.variable(name);
        return { kind: 'var', name };
      }
      if (isDigit(c)) {   // MatchFloat; a leading sign never reaches here, '+' and '-' are operators
        let e = this.pos + 1;
        while (isDigit(t.charCodeAt(e))) e++;
        if (t[e] === '.') { e++; while (isDigit(t.charCodeAt(e))) e++; }
        if (t[e] === 'e' || t[e] === 'E') {
          let x = e + 1;
          if (t[x] === '+' || t[x] === '-' || isDigit(t.charCodeAt(x))) { x++; while (isDigit(t.charCodeAt(x))) x++; e = x; }
        }
        const value = Number(t.slice(this.pos, e));
        this.pos = e;
        return { kind: 'const', value };
      }
      return { kind: 'error' };
    }
  }

  match() { this.lookahead = this.lex(); }
  fail() { this.lookahead = { kind: 'error' }; }

  parseFactor(out) {
    const la = this.lookahead;
    switch (la.kind) {
      case 'fun0': out.push({ op: 'random' }); this.match(); break;
      case 'fun1': this.match(); this.parseFactor(out); out.push({ op: la.name }); break;
      case 'const': out.push({ op: 'const', value: la.value }); this.match(); break;
      case 'var': out.push({ op: 'var', name: la.name }); this.match(); break;
      case '-': this.match(); this.parseFactor(out); out.push({ op: 'neg' }); break;
      case '|': this.match(); this.parseFactor(out); out.push({ op: 'abs' }); break;
      case '+': this.match(); this.parseFactor(out); break;
      case '(':
        this.match(); this.parseCompare(out);
        if (this.lookahead.kind === ')') this.match(); else this.fail();
        break;
      default: this.fail();
    }
  }
  parseBinary(out, kinds, next) {
    next.call(this, out);
    while (kinds.includes(this.lookahead.kind)) {
      const op = this.lookahead.kind;
      this.match(); next.call(this, out); out.push({ op });
    }
  }
  parsePower(out) { this.parseBinary(out, ['^'], this.parseFactor); }
  parseTerm(out) { this.parseBinary(out, ['*', '/', '%'], this.parsePower); }
  parseExpr(out) { this.parseBinary(out, ['+', '-'], this.parseTerm); }
  parseMinMax(out) { this.parseBinary(out, ['min', 'max'], this.parseExpr); }
  parseCompare(out) { this.parseBinary(out, ['>', '=', '<'], this.parseMinMax); }

  // ParseStatement: returns {kind:'assign',name,program} or {kind:'level',level} or null.
  parseStatement() {
    const la = this.lookahead;
    if (la.kind === 'var') {
      this.match();
      if (this.lookahead.kind !== '=') { this.fail(); return null; }
      this.match();
      const program = [];
      this.parseCompare(program);
      return { kind: 'assign', name: la.name, program };
    }
    if (la.kind === 'level') {
      this.match();
      if (this.lookahead.kind !== 'const') { this.fail(); return null; }
      const level = Math.trunc(this.lookahead.value);
      this.match();
      return { kind: 'level', level };
    }
    this.fail();
    return null;
  }

  // LoadLevel
  loadLevel(whichLevel) {
    this.currentLevel = whichLevel;
    if (this.fromLevel > this.currentLevel) {
      this.reset();
      this.lookahead = this.lex();
      this.fromLevel = -1;
      this.upToLevel = -1;
    }
    while (whichLevel >= this.upToLevel) {
      const st = this.parseStatement();
      if (this.lookahead.kind === 'error') this.upToLevel = 32000;
      else if (st.kind === 'assign') this.programs.set(st.name, st.program);
      else { this.fromLevel = this.upToLevel; this.upToLevel = st.level; }
      if (this.lookahead.kind === 'eof') this.upToLevel = 32000;
    }
    this.write('iLevelNumber', this.currentLevel);
  }

  // WriteVariable
  write(name, value) { const v = this.variable(name); v.calcLevel = this.currentLevel; v.value = value; }

  // EvalVariable
  evaluate(name) {
    const v = this.variable(name);
    if (v.calcLevel !== this.currentLevel) {
      v.calcLevel = this.currentLevel;
      const program = this.programs.get(name);
      if (program) {
        const st = [];
        for (const ins of program) {
          let b;
          switch (ins.op) {
            case 'const': st.push(ins.value); break;
            case 'var': st.push(this.evaluate(ins.name)); break;
            case '+': b = st.pop(); st[st.length - 1] += b; break;
            case '-': b = st.pop(); st[st.length - 1] -= b; break;
            case '*': b = st.pop(); st[st.length - 1] *= b; break;
            case '/': b = st.pop(); st[st.length - 1] /= b; break;
            case '%': b = st.pop(); st[st.length - 1] %= b; break;   // fmod
            case '^': b = st.pop(); st[st.length - 1] = thinkCPow(st[st.length - 1], b); break;
            case '>': b = st.pop(); st[st.length - 1] = st[st.length - 1] > b ? 1 : 0; break;
            case '<': b = st.pop(); st[st.length - 1] = !(st[st.length - 1] >= b) ? 1 : 0; break;      // true for a NaN
            case '=': b = st.pop(); st[st.length - 1] = st[st.length - 1] === b ? 1 : 0; break;
            case 'min': b = st.pop(); if (!(st[st.length - 1] >= b)) st[st.length - 1] = b; break;       // also replaces a NaN
            case 'max': b = st.pop(); if (st[st.length - 1] > b) st[st.length - 1] = b; break;
            case 'neg': st[st.length - 1] = -st[st.length - 1]; break;
            case 'abs': if (st[st.length - 1] < 0) st[st.length - 1] = -st[st.length - 1]; break;
            case 'random': st.push(this.random()); break;
            case 'sin': st[st.length - 1] = Math.sin(st[st.length - 1]); break;
            case 'cos': st[st.length - 1] = Math.cos(st[st.length - 1]); break;
            case 'round': st[st.length - 1] = Math.floor(st[st.length - 1] + 0.5); break;
            case 'int': st[st.length - 1] = Math.floor(st[st.length - 1]); break;
          }
        }
        v.value = st.pop();
      }
    }
    return v.value;
  }
}
