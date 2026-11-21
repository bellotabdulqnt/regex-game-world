// Regex Game World — full engine.
// A backtracking matcher that follows CPython's `re` (sre) semantics closely enough to be
// differential-tested against it, and that records one snapshot per event for the animator.
//
// Supported: literals and escapes, . \d \D \w \W \s \S, [...] [^...] with ranges,
// * + ? {n} {m,} {,n} {m,n} each greedy / lazy (?) / possessive (+),
// | lanes, ( ) (?: ) (?P<name> ) (?P=name) \1..\99, (?> ), (?= ) (?! ) (?<= ) (?<! ),
// ^ $ \A \Z \b \B, global (?imsx) and scoped (?i:...) (?-i:...) flags, (?#comments),
// calls search / match / fullmatch / findall / finditer / sub / split.
const Engine = (() => {
  class PatternError extends Error {
    constructor(msg, pos) { super(pos == null ? msg : `${msg} at position ${pos}`); this.pos = pos; this.isPatternError = true; }
  }

  // ---------- character tests (Python str semantics) ----------
  const isWordCh = c => /[\p{L}\p{N}_]/u.test(c);
  const isDigitCh = c => /\p{Nd}/u.test(c);
  const isSpaceCh = c => (/\s/u.test(c) && c !== "﻿") || "\x1c\x1d\x1e\x1f\x85".includes(c);
  const lower = c => { const l = c.toLowerCase(); return [...l].length === 1 ? l : c; };
  const upper = c => { const u = c.toUpperCase(); return [...u].length === 1 ? u : c; };
  const CLASS = {
    d: [isDigitCh, "a digit tile", "Digit Badge"], D: [c => !isDigitCh(c), "a non-digit tile", "No-Digit Badge"],
    w: [isWordCh, "a word tile", "Word Badge"], W: [c => !isWordCh(c), "a non-word tile", "No-Word Badge"],
    s: [isSpaceCh, "a space tile", "Space Badge"], S: [c => !isSpaceCh(c), "a non-space tile", "No-Space Badge"],
  };
  const SIMPLE_ESC = { n: "\n", t: "\t", r: "\r", f: "\f", v: "\v", a: "\x07" };

  function show(c) {
    if (c === "\n") return "\\n"; if (c === "\t") return "\\t"; if (c === " ") return "space";
    if (c === "\r") return "\\r"; return c;
  }

  // ---------- parser ----------
  const FLAG_NAMES = { "re.I": "i", "re.IGNORECASE": "i", "re.M": "m", "re.MULTILINE": "m", "re.S": "s", "re.DOTALL": "s", "re.X": "x", "re.VERBOSE": "x" };

  function compile(src, flagList = []) {
    const g = { i: false, m: false, s: false, x: false };
    for (const f of flagList) { const k = FLAG_NAMES[f] || f; if (k in g) g[k] = true; }
    let i = 0, idc = 0, gcount = 0;
    const names = {}, openGroups = new Set(), nodes = [];
    const mk = (t, props, s, e) => { const nd = { id: idc++, t, s, e, token: src.slice(s, e), ...props }; nodes.push(nd); return nd; };

    // leading global inline flags
    for (;;) {
      const m = /^\(\?([aiLmsux]+)\)/.exec(src.slice(i));
      if (!m) break;
      for (const ch of m[1]) if (ch in g) g[ch] = true;
      i += m[0].length;
    }
    const startI = i;

    function skipVerbose(fl) {
      if (!fl.x) return;
      for (;;) {
        while (i < src.length && /\s/.test(src[i])) i++;
        if (src[i] === "#") { while (i < src.length && src[i] !== "\n") i++; continue; }
        break;
      }
    }

    function parseAlt(fl) {
      const s = i;
      const lanes = [parseSeq(fl)];
      while (src[i] === "|") { i++; lanes.push(parseSeq(fl)); }
      if (lanes.length === 1) return lanes[0];
      return mk("alt", { lanes }, s, i);
    }

    function parseSeq(fl) {
      const s = i, items = [];
      for (;;) {
        skipVerbose(fl);
        if (i >= src.length || src[i] === "|" || src[i] === ")") break;
        const atom = parseAtom(fl);
        if (atom === null) continue;
        items.push(parseQuant(atom, fl));
      }
      return mk("seq", { items }, s, i);
    }

    function quantAt(j) {
      const c = src[j];
      if (c === "*") return { min: 0, max: Infinity, len: 1 };
      if (c === "+") return { min: 1, max: Infinity, len: 1 };
      if (c === "?") return { min: 0, max: 1, len: 1 };
      if (c === "{") {
        const m = /^\{(\d*)(,?)(\d*)\}/.exec(src.slice(j));
        if (!m || (m[1] === "" && m[2] === "")) return null;
        if (m[2] === "" && m[3] !== "") return null;
        const min = m[1] === "" ? 0 : +m[1];
        const max = m[2] ? (m[3] === "" ? Infinity : +m[3]) : min;
        return { min, max, len: m[0].length, curly: true };
      }
      return null;
    }

    function parseQuant(atom, fl) {
      skipVerbose(fl);
      const q = quantAt(i);
      if (!q) return atom;
      if (atom.t === "anchor") throw new PatternError("nothing to repeat", i);
      if (q.max < q.min) throw new PatternError("min repeat greater than max repeat", i + 1);
      const qs = i; i += q.len;
      let mode = "greedy";
      if (src[i] === "?") { mode = "lazy"; i++; } else if (src[i] === "+") { mode = "possessive"; i++; }
      skipVerbose(fl);
      if (i < src.length && (quantAt(i) || src[i] === "*" || src[i] === "+" || src[i] === "?")) throw new PatternError("multiple repeat", i);
      return mk("rep", { child: atom, min: q.min, max: q.max, mode, qlabel: src.slice(qs, i) }, atom.s, i);
    }

    function leafChar(ch, fl, s, label, kind = "lit") {
      const ci = fl.i;
      const lc = lower(ch);
      const test = ci ? c => c === ch || lower(c) === lc : c => c === ch;
      return mk("leaf", { kind, label, test, says: kind === "lit" ? `a ${show(ch)} tile` : show(ch), ch, ci }, s, i);
    }

    function parseEscapeInClass() {
      // returns {cls: letter} or {ch}
      const s = i; i++;
      const c = src[i];
      if (c === undefined) throw new PatternError("bad escape (end of pattern)", s);
      if (CLASS[c]) { i++; return { cls: c }; }
      if (SIMPLE_ESC[c]) { i++; return { ch: SIMPLE_ESC[c] }; }
      if (c === "b") { i++; return { ch: "\b" }; }
      if (c === "x") { const m = /^[0-9a-fA-F]{2}/.exec(src.slice(i + 1)); if (!m) throw new PatternError("incomplete escape \\x", s); i += 3; return { ch: String.fromCodePoint(parseInt(m[0], 16)) }; }
      if (c === "u") { const m = /^[0-9a-fA-F]{4}/.exec(src.slice(i + 1)); if (!m) throw new PatternError("incomplete escape \\u", s); i += 5; return { ch: String.fromCodePoint(parseInt(m[0], 16)) }; }
      if (/[0-7]/.test(c)) { const m = /^[0-7]{1,3}/.exec(src.slice(i)); i += m[0].length; return { ch: String.fromCodePoint(parseInt(m[0], 8)) }; }
      if (/[A-Za-z0-9]/.test(c)) throw new PatternError("bad escape \\" + c, s);
      i++; return { ch: c };
    }

    function parseSet(fl) {
      const s = i; i++;
      let neg = false;
      if (src[i] === "^") { neg = true; i++; }
      const tests = [];
      let first = true;
      for (;;) {
        if (i >= src.length) throw new PatternError("unterminated character set", s);
        if (src[i] === "]" && !first) break;
        first = false;
        const itemStart = i;
        let lo;
        if (src[i] === "\\") lo = parseEscapeInClass(); else { lo = { ch: [...src.slice(i)][0] }; i += lo.ch.length; }
        if (src[i] === "-" && i + 1 < src.length && src[i + 1] !== "]") {
          i++;
          let hi;
          const hs = i;
          if (src[i] === "\\") hi = parseEscapeInClass(); else { hi = { ch: [...src.slice(i)][0] }; i += hi.ch.length; }
          if (lo.cls || hi.cls) throw new PatternError("bad character range " + src.slice(itemStart, i), itemStart);
          const a = lo.ch.codePointAt(0), b = hi.ch.codePointAt(0);
          if (a > b) throw new PatternError("bad character range " + src.slice(itemStart, i), itemStart);
          void hs;
          tests.push(c => { const k = c.codePointAt(0); return k >= a && k <= b; });
        } else if (lo.cls) tests.push(CLASS[lo.cls][0]);
        else { const ch = lo.ch; tests.push(c => c === ch); }
      }
      i++;
      const label = src.slice(s, i);
      const base = c => tests.some(t => t(c));
      const ci = fl.i;
      const hit = ci ? c => base(c) || base(lower(c)) || base(upper(c)) : base;
      const test = c => hit(c) !== neg;
      return mk("leaf", { kind: "set", neg, label, test, says: neg ? `a tile that is not on the ban list ${label}` : `a tile on the guest list ${label}` }, s, i);
    }

    function parseAtom(fl) {
      const s = i, ch = src[i];
      if (ch === "(") return parseGroup(fl);
      if (ch === "[") return parseSet(fl);
      if (ch === ".") { i++; const dot = fl.s; return mk("leaf", { kind: "any", label: ".", dotall: dot, test: dot ? () => true : c => c !== "\n", says: dot ? "any tile (night pass on)" : "any tile except \\n" }, s, i); }
      if (ch === "^") { i++; return mk("anchor", { kind: "^", ml: fl.m }, s, i); }
      if (ch === "$") { i++; return mk("anchor", { kind: "$", ml: fl.m }, s, i); }
      if (ch === "*" || ch === "+" || ch === "?") throw new PatternError("nothing to repeat", i);
      if (ch === "{" && quantAt(i)) throw new PatternError("nothing to repeat", i);
      if (ch === ")") throw new PatternError("unbalanced parenthesis", i);
      if (ch === "\\") {
        const c = src[i + 1];
        if (c === undefined) throw new PatternError("bad escape (end of pattern)", i);
        if (CLASS[c]) { i += 2; return mk("leaf", { kind: "cls", cls: c, label: "\\" + c, test: CLASS[c][0], says: CLASS[c][1] }, s, i); }
        if ("AZbB".includes(c)) { i += 2; return mk("anchor", { kind: c }, s, i); }
        if (c === "G") throw new PatternError("bad escape \\G", i);
        if (/[1-9]/.test(c)) {
          // backreference, or octal if 3 octal digits
          const m3 = /^[0-7]{3}/.exec(src.slice(i + 1));
          if (m3 && parseInt(m3[0], 8) <= 0o377) { i += 4; return leafChar(String.fromCodePoint(parseInt(m3[0], 8)), fl, s, src.slice(s, i), "esc"); }
          const m = /^\d\d?/.exec(src.slice(i + 1));
          const idx = +m[0];
          i += 1 + m[0].length;
          if (idx > gcount) throw new PatternError("invalid group reference " + idx, s + 1);
          if (openGroups.has(idx)) throw new PatternError("cannot refer to an open group", s);
          return mk("backref", { idx, ci: fl.i, label: src.slice(s, i) }, s, i);
        }
        if (c === "0") { const m = /^[0-7]{1,3}/.exec(src.slice(i + 1)); i += 1 + m[0].length; return leafChar(String.fromCodePoint(parseInt(m[0], 8)), fl, s, src.slice(s, i), "esc"); }
        if (SIMPLE_ESC[c]) { i += 2; return leafChar(SIMPLE_ESC[c], fl, s, "\\" + c, "esc"); }
        if (c === "x") { const m = /^[0-9a-fA-F]{2}/.exec(src.slice(i + 2)); if (!m) throw new PatternError("incomplete escape \\x", i); i += 4; return leafChar(String.fromCodePoint(parseInt(m[0], 16)), fl, s, src.slice(s, i), "esc"); }
        if (c === "u") { const m = /^[0-9a-fA-F]{4}/.exec(src.slice(i + 2)); if (!m) throw new PatternError("incomplete escape \\u", i); i += 6; return leafChar(String.fromCodePoint(parseInt(m[0], 16)), fl, s, src.slice(s, i), "esc"); }
        if (/[A-Za-z]/.test(c)) throw new PatternError("bad escape \\" + c, i);
        i += 2;
        return leafChar(c, fl, s, "\\" + c, "stripped");
      }
      const chr = [...src.slice(i)][0];
      i += chr.length;
      return leafChar(chr, fl, s, chr);
    }

    function parseGroup(fl) {
      const s = i; i++;
      const close = () => { if (src[i] !== ")") throw new PatternError("missing ), unterminated subpattern", s); i++; };
      if (src[i] !== "?") {
        const idx = ++gcount; openGroups.add(idx);
        const child = parseAlt(fl); close(); openGroups.delete(idx);
        return mk("group", { idx, gname: null, child }, s, i);
      }
      i++;
      const c = src[i];
      if (c === ":") { i++; const child = parseAlt(fl); close(); return mk("nc", { child }, s, i); }
      if (c === ">") { i++; const child = parseAlt(fl); close(); return mk("atomic", { child }, s, i); }
      if (c === "=" || c === "!") { i++; const child = parseAlt(fl); close(); return mk("look", { behind: false, neg: c === "!", child }, s, i); }
      if (c === "#") { while (i < src.length && src[i] !== ")") i++; if (i >= src.length) throw new PatternError("missing ), unterminated comment", s); i++; return null; }
      if (c === "<") {
        const d = src[i + 1];
        if (d === "=" || d === "!") {
          i += 2; const child = parseAlt(fl); close();
          const w = width(child);
          if (w[0] !== w[1]) throw new PatternError("look-behind requires fixed-width pattern");
          return mk("look", { behind: true, neg: d === "!", child, width: w[0] }, s, i);
        }
        throw new PatternError("unknown extension ?<" + (d || ""), s + 1);
      }
      if (c === "P") {
        if (src[i + 1] === "<") {
          const m = /^<([A-Za-z_]\w*)>/.exec(src.slice(i + 1));
          if (!m) throw new PatternError("bad character in group name", i + 2);
          if (names[m[1]]) throw new PatternError(`redefinition of group name '${m[1]}'`, i + 2);
          i += 1 + m[0].length;
          const idx = ++gcount; names[m[1]] = idx; openGroups.add(idx);
          const child = parseAlt(fl); close(); openGroups.delete(idx);
          return mk("group", { idx, gname: m[1], child }, s, i);
        }
        if (src[i + 1] === "=") {
          const m = /^=([A-Za-z_]\w*)\)/.exec(src.slice(i + 1));
          if (!m) throw new PatternError("bad group name", i + 2);
          if (!names[m[1]]) throw new PatternError(`unknown group name '${m[1]}'`, i + 2);
          if (openGroups.has(names[m[1]])) throw new PatternError("cannot refer to an open group", s);
          i += 1 + m[0].length;
          return mk("backref", { idx: names[m[1]], ci: fl.i, label: src.slice(s, i), named: m[1] }, s, i);
        }
        throw new PatternError("unknown extension ?P" + (src[i + 1] || ""), s + 1);
      }
      if (c === "(") throw new PatternError("conditional groups (?(...)) are not in this world yet", s);
      const fm = /^([aiLmsux]*)(?:-([imsx]+))?(:|\))/.exec(src.slice(i));
      if (fm && (fm[1] || fm[2])) {
        if (fm[3] === ")") {
          if (fm[2]) throw new PatternError("missing :", i + fm[0].length - 1);
          throw new PatternError("global flags not at the start of the expression", s);
        }
        i += fm[0].length;
        const nf = { ...fl };
        for (const ch of fm[1]) if (ch in nf) nf[ch] = true;
        for (const ch of fm[2] || "") if (ch in nf) nf[ch] = false;
        const child = parseAlt(nf); close();
        return mk("nc", { child, flagLabel: src.slice(s + 2, s + 2 + fm[0].length - 1), mut: { on: fm[1], off: fm[2] || "" } }, s, i);
      }
      throw new PatternError("unknown extension ?" + (c || ""), s + 1);
    }

    function width(nd) {
      switch (nd.t) {
        case "leaf": return [1, 1];
        case "anchor": case "look": return [0, 0];
        case "seq": return nd.items.reduce((a, x) => { const w = width(x); return [a[0] + w[0], a[1] + w[1]]; }, [0, 0]);
        case "alt": { const ws = nd.lanes.map(width); return [Math.min(...ws.map(w => w[0])), Math.max(...ws.map(w => w[1]))]; }
        case "group": case "nc": case "atomic": return width(nd.child);
        case "rep": { const w = width(nd.child); return [w[0] * nd.min, nd.max === Infinity ? (w[1] ? Infinity : 0) : w[1] * nd.max]; }
        case "backref": throw new PatternError("cannot use group reference in look-behind");
      }
      return [0, 0];
    }

    let root = parseAlt(g);
    if (i < src.length) throw new PatternError(src[i] === ")" ? "unbalanced parenthesis" : "unexpected character", i);
    void startI;
    // parent links and depth
    const walk = (nd, parent, depth) => {
      nd.parent = parent ? parent.id : null; nd.depth = depth;
      for (const ch of children(nd)) walk(ch, nd, depth + 1);
    };
    walk(root, null, 0);
    for (const nd of nodes) nd.name = nodeName(nd);
    return { src, flags: g, root, nodes, ngroups: gcount, names, byId: Object.fromEntries(nodes.map(n => [n.id, n])) };
  }

  function children(nd) {
    if (nd.t === "seq") return nd.items;
    if (nd.t === "alt") return nd.lanes;
    if (nd.child) return [nd.child];
    return [];
  }

  // ---------- names in the game's vocabulary ----------
  function repName(nd) {
    const q = nd;
    const pod = nd.child.t !== "leaf";
    if (q.min === q.max) return pod ? "the Lap Counter" : "the Counter";
    if (q.min === 0 && q.max === 1) return q.mode === "lazy" ? "the Cautious Gate" : q.mode === "possessive" ? "the Ruthless Gate" : "the Bypass Gate";
    const base = pod ? "Lap Hoarder" : "Hoarder";
    if (q.mode === "lazy") return "the Cautious " + base;
    if (q.mode === "possessive") return "the Ruthless " + base;
    return "the " + base;
  }
  function nodeName(nd) {
    switch (nd.t) {
      case "leaf":
        if (nd.kind === "any") return "the Masked Keeper";
        if (nd.kind === "cls") return "Badge Keeper " + nd.label;
        if (nd.kind === "set") return "the Bouncer " + nd.label;
        if (nd.kind === "stripped") return "Toll Keeper " + nd.label;
        return "Toll Keeper " + (nd.ch === " " ? "␣" : nd.label);
      case "anchor":
        return { "^": "the Start Gate ^", "$": "the Doorman $", A: "the Sealed Gate \\A", Z: "the Strict Doorman \\Z", b: "the Scanning Curtain \\b", B: "the Same-Team Curtain \\B" }[nd.kind];
      case "rep": return repName(nd);
      case "group": return nd.gname ? `Nicknamed Pod <${nd.gname}>` : `DNA Pod #${nd.idx}`;
      case "nc": return nd.mut ? "the Mutator Pocket" : "the Self-Purging Pod";
      case "atomic": return "the Ruthless Pod";
      case "look": return nd.behind ? (nd.neg ? "the Ban Scanner" : "the Tray Scanner") : (nd.neg ? "the Hazard Drone" : "the Scout Drone");
      case "alt": return "the Switch Operator";
      case "backref": return "the Clone-Linked Bridge " + nd.label;
      case "seq": return "the track";
    }
    return nd.t;
  }
  const cap = s => s ? s[0].toUpperCase() + s.slice(1) : s;

  // ---------- Python repr ----------
  function pyrepr(v) {
    if (v === null || v === undefined) return "None";
    if (v === true) return "True"; if (v === false) return "False";
    if (typeof v === "number") return String(v);
    if (Array.isArray(v)) return "[" + v.map(pyrepr).join(", ") + "]";
    if (typeof v === "object" && v.tuple) return v.items.length === 1 ? "(" + pyrepr(v.items[0]) + ",)" : "(" + v.items.map(pyrepr).join(", ") + ")";
    if (typeof v === "object" && v.match === true) return `<re.Match object; span=(${v.span[0]}, ${v.span[1]}), match=${pyrepr(v.text)}>`;
    const s = String(v);
    const q = s.includes("'") && !s.includes('"') ? '"' : "'";
    let out = q;
    for (const c of s) {
      const k = c.codePointAt(0);
      if (c === "\\") out += "\\\\";
      else if (c === q) out += "\\" + q;
      else if (c === "\n") out += "\\n";
      else if (c === "\t") out += "\\t";
      else if (c === "\r") out += "\\r";
      else if (k < 32 || k === 127) out += "\\x" + k.toString(16).padStart(2, "0");
      else if (k >= 0x80 && k <= 0xa0) out += "\\x" + k.toString(16).padStart(2, "0");
      else out += c;
    }
    return out + q;
  }
  const tuple = items => ({ tuple: true, items });

  // ---------- the matcher ----------
  const MAX_SNAPS = 2600;
  const MAX_WORK = 400000;

  function Runner(prog, s, opts = {}) {
    const tiles = [...s], n = tiles.length;
    const N = prog.nodes.length;
    let trace = opts.trace !== false;
    const R = {
      tiles, n, steps: [], truncated: false, work: 0,
      holders: Array(n).fill("belt"), scan: Array(n).fill(-1),
      pstate: Array(N).fill("idle"), lane: Array(N).fill(-1), lap: Array(N).fill(0),
      caps: Array(prog.ngroups + 1).fill(null),
      stack: [], failStack: [], lastFail: null, feed: 0, start: 0, attempt: 0, sweep: 0,
      heart: "red", heartState: "ok", rack: [], out: null, scanning: 0,
    };
    const byId = prog.byId;
    const snap = (type, msg, extra = {}) => {
      if (!trace) return;
      if (R.steps.length >= MAX_SNAPS) { trace = false; R.truncated = true; R.steps.push(mkSnap("skip", "The belt is very long here — fast-forwarding to the result.", {})); return; }
      R.steps.push(mkSnap(type, msg, extra));
    };
    const mkSnap = (type, msg, extra) => ({
      type, msg, holders: R.holders.slice(), scan: R.scan.slice(), pstate: R.pstate.slice(), lane: R.lane.slice(), lap: R.lap.slice(),
      caps: R.caps.map(c => c && c.slice()), feed: R.feed, start: R.start, attempt: R.attempt, sweep: R.sweep,
      heart: R.heart, heartState: R.heartState, rack: R.rack.slice(), out: R.out, stack: R.stack.slice(), ...extra,
    });
    const ps = (nd, st) => { R.pstate[nd.id] = st; };
    const tileName = p => p < n ? `tile ${p + 1} (${show(tiles[p])})` : "the empty end of the belt";
    const work = () => { if (++R.work > MAX_WORK) { const e = new Error("catastrophic backtracking: the arena gave up after " + MAX_WORK + " moves"); e.isBudget = true; throw e; } };

    function fail(nd, msg, extra = {}) {
      R.lastFail = nd ? nd.id : null; R.failStack = R.stack.slice();
      if (nd) ps(nd, "blocked");
      snap("block", msg, { piece: nd ? nd.id : null, failStack: R.failStack.slice(), ...extra });
      if (nd) ps(nd, "idle");
      return false;
    }

    function guilt(nd, msg) {
      ps(nd, "worried");
      snap("guilt", msg, { piece: nd.id, from: R.lastFail, options: R.failStack.slice(), guiltTarget: nd.id });
    }

    function anchorOk(nd, p) {
      switch (nd.kind) {
        case "^": return p === 0 || (nd.ml && tiles[p - 1] === "\n");
        case "$": return nd.ml ? p === n || tiles[p] === "\n" : p === n || (p === n - 1 && tiles[p] === "\n");
        case "A": return p === 0;
        case "Z": return p === n;
        case "b": case "B": {
          if (n === 0) return false;
          const a = p > 0 && isWordCh(tiles[p - 1]), b = p < n && isWordCh(tiles[p]);
          return nd.kind === "b" ? a !== b : a === b;
        }
      }
      return false;
    }
    function anchorWhy(nd, p, ok) {
      switch (nd.kind) {
        case "^": return ok ? (p === 0 ? "the tray is empty, so the Start Gate opens." : "the tray's top tile is \\n, so the Start Gate opens (re.M).") : (nd.ml ? "the tray's top tile is not \\n, so the Start Gate stays shut." : "the tray is not empty, so the Start Gate stays shut.");
        case "A": return ok ? "the tray is empty, so the Sealed Gate opens." : "the tray is not empty; \\A ignores re.M and stays shut.";
        case "$": return ok ? (p === n ? "the belt is empty, so the Doorman lets you out." : nd.ml ? "the next tile is \\n, so the Doorman opens (re.M)." : "only one final \\n is left: the grace allowance applies.") : "tiles are still waiting, so the Doorman refuses.";
        case "Z": return ok ? "the belt is completely empty, so the Strict Doorman opens." : "the Strict Doorman needs a completely empty belt.";
        case "b": return ok ? "a word tile meets a non-word tile here, so the curtain opens." : "both sides are on the same team, so the curtain stays shut.";
        case "B": return ok ? "both sides are on the same team, so the curtain opens." : "a word tile meets a non-word side here, so the curtain stays shut.";
      }
      return "";
    }

    function m(nd, pos, k) {
      work();
      switch (nd.t) {
        case "seq": return mSeq(nd.items, 0, pos, k);
        case "leaf": {
          if (pos < n && nd.test(tiles[pos])) {
            const prevH = R.holders[pos], prevS = R.scan[pos];
            if (R.scanning) R.scan[pos] = nd.id; else R.holders[pos] = nd.id;
            R.feed = pos + 1; ps(nd, "ok");
            snap("pass", `${cap(nd.name)} ${R.scanning ? "checks" : "takes"} ${tileName(pos)}.`, { piece: nd.id, tile: pos });
            const r = k(pos + 1);
            if (r !== false) return r;
            R.holders[pos] = prevH; R.scan[pos] = prevS; ps(nd, "idle"); R.feed = pos;
            return false;
          }
          return fail(nd, pos < n ? `${cap(nd.name)} needs ${nd.says}, but ${tileName(pos)} arrives. CRASH!` : `${cap(nd.name)} needs ${nd.says}, but the belt is empty. CRASH!`, { tile: pos < n ? pos : null });
        }
        case "anchor": {
          const ok = anchorOk(nd, pos);
          if (!ok) return fail(nd, `${cap(nd.name)}: ${anchorWhy(nd, pos, false)}`, { tile: null, gate: true });
          ps(nd, "open"); snap("gate", `${cap(nd.name)}: ${anchorWhy(nd, pos, true)}`, { piece: nd.id, open: true });
          const r = k(pos);
          ps(nd, "idle");
          return r;
        }
        case "alt": {
          const L = nd.lanes.length;
          for (let li = 0; li < L; li++) {
            const more = li < L - 1;
            R.lane[nd.id] = li; ps(nd, "lane");
            if (li === 0) snap("fork", `${cap(nd.name)} sends the tiles down lane ${li + 1} (${nd.lanes[li].token || "empty lane"}).`, { piece: nd.id, laneIdx: li });
            else snap("switch", `${cap(nd.name)} pulls the lever: lane ${li + 1} (${nd.lanes[li].token || "empty lane"}).`, { piece: nd.id, laneIdx: li });
            if (more) R.stack.push(nd.id);
            const r = m(nd.lanes[li], pos, k);
            if (more) R.stack.pop();
            if (r !== false) return r;
            if (more) guilt(nd, `Guilt rewinds right to left, to ${nd.name}: lane ${li + 1} failed, try lane ${li + 2}.`);
          }
          R.lane[nd.id] = -1; ps(nd, "idle");
          return false;
        }
        case "group": {
          ps(nd, "open");
          const r = m(nd.child, pos, p => {
            const old = R.caps[nd.idx];
            R.caps[nd.idx] = [pos, p]; ps(nd, "cloned");
            snap("clone", `${cap(nd.name)} clones ${pyrepr(tiles.slice(pos, p).join(""))}.`, { piece: nd.id });
            const r2 = k(p);
            if (r2 === false) { R.caps[nd.idx] = old; ps(nd, "open"); }
            return r2;
          });
          if (r === false) ps(nd, "idle");
          return r;
        }
        case "nc": {
          if (nd.mut) snap("pocket", `${cap(nd.name)} ${nd.mut.on ? "switches on " + nd.mut.on.split("").map(f => "re." + f.toUpperCase()).join(", ") : ""}${nd.mut.on && nd.mut.off ? " and " : ""}${nd.mut.off ? "switches off " + nd.mut.off.split("").map(f => "re." + f.toUpperCase()).join(", ") : ""} inside it.`, { piece: nd.id });
          return m(nd.child, pos, k);
        }
        case "backref": {
          const g = R.caps[nd.idx];
          if (!g) return fail(nd, `${cap(nd.name)} needs the clone from pod #${nd.idx}, but that pod never ran. CRASH!`, { tile: pos < n ? pos : null });
          const want = tiles.slice(g[0], g[1]);
          for (let j = 0; j < want.length; j++) {
            const c = tiles[pos + j];
            if (c === undefined || !(c === want[j] || (nd.ci && lower(c) === lower(want[j]))))
              return fail(nd, `${cap(nd.name)} needs a copy of ${pyrepr(want.join(""))}, but the belt offers ${pyrepr(tiles.slice(pos, pos + want.length).join(""))}. CRASH!`, { tile: pos + j < n ? pos + j : null });
          }
          const prevH = R.holders.slice(pos, pos + want.length);
          for (let j = 0; j < want.length; j++) R.holders[pos + j] = nd.id;
          R.feed = pos + want.length; ps(nd, "ok");
          snap("pass", `${cap(nd.name)} matches the clone ${pyrepr(want.join(""))}.`, { piece: nd.id, tile: pos });
          const r = k(pos + want.length);
          if (r !== false) return r;
          for (let j = 0; j < want.length; j++) R.holders[pos + j] = prevH[j];
          R.feed = pos; ps(nd, "idle");
          return false;
        }
        case "atomic": return atomic(nd, nd.child, pos, k);
        case "look": return look(nd, pos, k);
        case "rep": return nd.child.t === "leaf" ? repLeaf(nd, pos, k) : repPod(nd, pos, k);
      }
      throw new Error("unknown node " + nd.t);
    }

    function mSeq(items, idx, pos, k) {
      if (idx === items.length) return k(pos);
      return m(items[idx], pos, p => mSeq(items, idx + 1, p, k));
    }

    function atomic(nd, child, pos, k, label) {
      const saveCaps = R.caps.map(c => c), saveH = R.holders.slice(), saveLane = R.lane.slice(), saveLap = R.lap.slice();
      ps(nd, "open");
      const end = child === null ? pos : m(child, pos, p => p);
      if (end === false) { ps(nd, "idle"); return false; }
      ps(nd, "sealed"); R.feed = end;
      snap("seal", label || `${cap(nd.name)} is exited: the vault doors slam and every choice inside is frozen.`, { piece: nd.id });
      const r = k(end);
      if (r !== false) return r;
      ps(nd, "ruthless");
      snap("ruthless", `${cap(nd.name)} refuses to reopen. Guilt cannot get past the vault.`, { piece: nd.id });
      R.caps = saveCaps; R.holders = saveH; R.lane = saveLane; R.lap = saveLap; R.feed = pos;
      ps(nd, "idle");
      return false;
    }

    function look(nd, pos, k) {
      const saveCaps = R.caps.map(c => c), saveScan = R.scan.slice(), saveLane = R.lane.slice(), saveLap = R.lap.slice();
      const kind = nd.behind ? "scanner" : "drone";
      ps(nd, "scanning");
      const from = nd.behind ? pos - nd.width : pos;
      snap("launch", nd.behind ? `${cap(nd.name)} peeks ${nd.width} tile${nd.width === 1 ? "" : "s"} back into the tray.` : `${cap(nd.name)} flies ahead to scout the belt.`, { piece: nd.id, kind });
      let r;
      R.scanning++;
      if (from < 0) r = false;
      else r = m(nd.child, from, p => (nd.behind && p !== pos ? false : p));
      R.scanning--;
      R.scan = saveScan; R.lane = saveLane; R.lap = saveLap;
      const saw = r !== false;
      if (from < 0 && !nd.neg) {
        R.caps = saveCaps;
        return fail(nd, `${cap(nd.name)} needs ${nd.width} tile${nd.width === 1 ? "" : "s"} in the tray, but there ${pos === 1 ? "is only 1" : "are only " + pos}. CRASH!`, { tile: null });
      }
      if (nd.neg) {
        R.caps = saveCaps;
        if (saw) return fail(nd, `${cap(nd.name)} spots ${nd.child.token} — hazard! CRASH!`, { tile: null });
        ps(nd, "clear");
        snap("look_ok", `${cap(nd.name)} reports all clear: no ${nd.child.token} ${nd.behind ? "behind" : "ahead"}.`, { piece: nd.id });
        const r2 = k(pos);
        ps(nd, "idle");
        return r2;
      }
      if (!saw) { R.caps = saveCaps; return fail(nd, `${cap(nd.name)} cannot find ${nd.child.token} ${nd.behind ? "in the tray" : "ahead"}. CRASH!`, { tile: null }); }
      ps(nd, "clear");
      R.feed = pos;
      snap("look_ok", `${cap(nd.name)} confirms ${nd.child.token} ${nd.behind ? "behind" : "ahead"} — without moving the feed head.`, { piece: nd.id });
      const r2 = k(pos);
      if (r2 === false) { R.caps = saveCaps; ps(nd, "idle"); }
      return r2;
    }

    function repLeaf(nd, pos, k) {
      const t = nd.child.test;
      let runLen = 0;
      while (pos + runLen < n && runLen < nd.max && t(tiles[pos + runLen])) runLen++;
      if (runLen < nd.min) {
        return fail(nd, `${cap(nd.name)} must take at least ${nd.min}, but only ${runLen} matching tile${runLen === 1 ? "" : "s"} wait${runLen === 1 ? "s" : ""} in a row. CRASH!`, { tile: pos + runLen < n ? pos + runLen : null, starve: true });
      }
      const counts = [];
      if (nd.mode === "greedy") for (let c = runLen; c >= nd.min; c--) counts.push(c);
      else if (nd.mode === "lazy") for (let c = nd.min; c <= runLen; c++) counts.push(c);
      else counts.push(runLen);
      const field = R.scanning ? R.scan : R.holders;
      const prev = field.slice(pos, pos + runLen);
      for (let ki = 0; ki < counts.length; ki++) {
        const c = counts[ki];
        for (let j = 0; j < runLen; j++) field[pos + j] = j < c ? nd.id : prev[j];
        R.feed = pos + c;
        const more = ki + 1 < counts.length;
        if (ki === 0) {
          ps(nd, "grab");
          const verb = nd.mode === "lazy" ? (c === 0 ? "peeks and takes nothing yet" : `takes only the ${c} it must`) : c === 0 ? "finds nothing to take" : `grabs ${c} tile${c > 1 ? "s" : ""}`;
          snap("grab", `${cap(nd.name)} ${verb}.`, { piece: nd.id, count: c, run: runLen, mode: nd.mode, min: nd.min });
        } else if (nd.mode === "lazy") {
          ps(nd, "grab");
          snap("take_more", `${cap(nd.name)} takes one more tile (tile ${pos + c}).`, { piece: nd.id, tile: pos + c - 1, count: c });
        } else {
          ps(nd, "spit");
          snap("spit", `${cap(nd.name)} spits ${tileName(pos + c)} back onto the belt.`, { piece: nd.id, tile: pos + c, count: c });
        }
        ps(nd, "ok");
        if (more) R.stack.push(nd.id);
        const r = k(pos + c);
        if (more) R.stack.pop();
        if (r !== false) return r;
        if (more) guilt(nd, `Guilt rewinds right to left, to ${nd.name}.`);
      }
      for (let j = 0; j < runLen; j++) field[pos + j] = prev[j];
      R.feed = pos;
      if (nd.mode === "possessive" && runLen > 0 && R.lastFail !== nd.id) {
        ps(nd, "ruthless");
        snap("ruthless", `${cap(nd.name)} refuses to give a single tile back.`, { piece: nd.id });
      }
      ps(nd, "idle");
      return false;
    }

    function repPod(nd, pos, k) {
      if (nd.mode === "possessive") return atomicRep(nd, { ...nd, mode: "greedy" }, pos, k);
      return iter(nd, 0, pos, null, k);
    }
    function atomicRep(nd, inner, pos, k) {
      const saveCaps = R.caps.map(c => c), saveH = R.holders.slice();
      const end = iter(inner, 0, pos, null, p => p);
      if (end === false) return false;
      ps(nd, "sealed");
      snap("seal", `${cap(nd.name)} finishes its laps and locks them in.`, { piece: nd.id });
      const r = k(end);
      if (r !== false) return r;
      ps(nd, "ruthless");
      snap("ruthless", `${cap(nd.name)} refuses to undo a single lap.`, { piece: nd.id });
      R.caps = saveCaps; R.holders = saveH; ps(nd, "idle");
      return false;
    }
    function iter(nd, count, pos, lastStart, k) {
      work();
      const canMore = count < nd.max && (count < nd.min || pos !== lastStart);
      const nextLast = count >= nd.min ? pos : null;
      R.lap[nd.id] = count;
      if (nd.mode !== "lazy") {
        if (canMore) {
          const optional = count >= nd.min;
          if (optional) R.stack.push(nd.id);
          ps(nd, "grab");
          snap("lap", `${cap(nd.name)} starts lap ${count + 1}.`, { piece: nd.id, count: count + 1 });
          const r = m(nd.child, pos, p => iter(nd, count + 1, p, nextLast, k));
          if (optional) R.stack.pop();
          if (r !== false) return r;
          R.lap[nd.id] = count;
          if (!optional) { ps(nd, "idle"); return false; }
          guilt(nd, `Guilt rewinds to ${nd.name}: it gives up lap ${count + 1} and stops after ${count}.`);
        }
        if (count >= nd.min) {
          ps(nd, "ok");
          if (!canMore || count === 0) snap("lap_done", `${cap(nd.name)} stops after ${count} lap${count === 1 ? "" : "s"}.`, { piece: nd.id, count });
          return k(pos);
        }
        ps(nd, "idle");
        return false;
      }
      // lazy
      if (count >= nd.min) {
        if (canMore) R.stack.push(nd.id);
        ps(nd, "ok");
        snap("lap_done", `${cap(nd.name)} stops after ${count} lap${count === 1 ? "" : "s"} for now.`, { piece: nd.id, count });
        const r = k(pos);
        if (canMore) R.stack.pop();
        if (r !== false) return r;
        if (!canMore) return false;
        guilt(nd, `Guilt rewinds to ${nd.name}: it agrees to run lap ${count + 1}.`);
      } else if (!canMore) return false;
      ps(nd, "grab");
      snap("lap", `${cap(nd.name)} runs lap ${count + 1}.`, { piece: nd.id, count: count + 1 });
      const r = m(nd.child, pos, p => iter(nd, count + 1, p, nextLast, k));
      if (r === false) R.lap[nd.id] = count;
      return r;
    }

    // ---------- one search (sre_search) ----------
    function resetAttempt(p) {
      R.caps = Array(prog.ngroups + 1).fill(null);
      R.pstate.fill("idle"); R.lane.fill(-1); R.lap.fill(0);
      R.scan.fill(-1); R.stack = []; R.failStack = []; R.lastFail = null;
      for (let j = 0; j < n; j++) if (R.holders[j] !== "done" && R.holders[j] !== "out") R.holders[j] = j < p ? "tray" : "belt";
    }

    function searchOnce(from, mode, mustAdvance) {
      // mode: search | match | fullmatch
      const positions = mode === "search" ? [] : [from];
      if (mode === "search") for (let p = from; p <= n; p++) positions.push(p);
      R.heart = mode === "search" ? "red" : "black";
      for (let pi = 0; pi < positions.length; pi++) {
        const p = positions[pi];
        const ma = mustAdvance && pi === 0;
        R.start = p; R.feed = p; R.attempt++;
        resetAttempt(p);
        snap("attempt", p === 0 && R.sweep === 0 ? "The belt rolls in. The first tile reaches the start (q1)." : `New attempt from ${tileName(p)}.`, { tile: p < n ? p : null });
        const r = m(prog.root, p, end => {
          if (mode === "fullmatch" && end !== n) { R.lastFail = -1; R.failStack = R.stack.slice(); snap("end_fail", `Total Clear: ${n - end} tile${n - end > 1 ? "s" : ""} still on the belt, so the finish refuses.`, { piece: null, failStack: R.failStack.slice() }); return false; }
          if (ma && end === p) { R.lastFail = -1; R.failStack = R.stack.slice(); snap("end_fail", "A zero-tile win right where the last win ended is not allowed — the arena must advance.", { piece: null, failStack: R.failStack.slice() }); return false; }
          return end;
        });
        if (r !== false) {
          const caps = R.caps.map(c => c && c.slice());
          return { span: [p, r], caps };
        }
        const choiceless = true;
        void choiceless;
        if (mode === "search" && p < n) {
          R.holders[p] = "tray";
          snap("revive", `Every choice is used up. The Red Heart pays ${tileName(p)} into the tray.`, { tile: p, guiltNone: R.lastFail !== null });
        } else if (mode !== "search") {
          R.heartState = "shattered";
          snap("shatter", `Every choice is used up at tile ${p + 1}. The Black Heart shatters.`, { guiltNone: R.lastFail !== null });
        } else {
          snap("end_belt", "No tiles left to pay: the Red Heart runs out of belt.", {});
        }
      }
      return null;
    }

    function matchObj(res) {
      const groups = [];
      for (let g = 1; g <= prog.ngroups; g++) { const c = res.caps[g]; groups.push(c ? tiles.slice(c[0], c[1]).join("") : null); }
      const spans = [res.span].concat(res.caps.slice(1).map(c => c ? c.slice() : [-1, -1]));
      return { match: true, span: res.span, text: tiles.slice(res.span[0], res.span[1]).join(""), groups, spans, names: prog.names };
    }

    function winSnap(res, label) {
      for (let j = 0; j < n; j++) if (j >= res.span[0] && j < res.span[1]) R.holders[j] = "chest";
      snap("win", label, { span: res.span.slice(), piece: null });
    }

    return { R, searchOnce, matchObj, winSnap, snap, setTrace: v => (trace = v) };
  }

  // ---------- template expansion for sub ----------
  function expandTemplate(repl, mo, prog) {
    let out = "";
    for (let i = 0; i < repl.length; i++) {
      const c = repl[i];
      if (c !== "\\") { out += c; continue; }
      const d = repl[++i];
      if (d === undefined) throw new PatternError("bad escape (end of pattern)", i - 1);
      if (/[0-9]/.test(d)) {
        const m = /^\d\d?/.exec(repl.slice(i));
        if (d === "0" || /^[0-7]{3}/.test(repl.slice(i))) { const o = /^[0-7]{1,3}/.exec(repl.slice(i))[0]; out += String.fromCodePoint(parseInt(o, 8)); i += o.length - 1; continue; }
        const g = +m[0]; i += m[0].length - 1;
        if (g > prog.ngroups) throw new PatternError("invalid group reference " + g, i);
        out += mo.groups[g - 1] ?? "";
        continue;
      }
      if (d === "g") {
        const m = /^g<([^>]*)>/.exec(repl.slice(i));
        if (!m) throw new PatternError("missing <", i);
        const key = m[1]; i += m[0].length - 1;
        const g = /^\d+$/.test(key) ? +key : prog.names[key];
        if (g === undefined || g > prog.ngroups) throw new PatternError("unknown group name '" + key + "'", i);
        out += g === 0 ? mo.text : (mo.groups[g - 1] ?? "");
        continue;
      }
      if (SIMPLE_ESC[d]) { out += SIMPLE_ESC[d]; continue; }
      if (d === "\\") { out += "\\"; continue; }
      if (/[A-Za-z]/.test(d)) throw new PatternError("bad escape \\" + d, i - 1);
      out += "\\" + d;
    }
    return out;
  }

  // ---------- public run ----------
  // Returns { prog, steps, value, matches, error }
  function run(pattern, s, call = "search", opts = {}) {
    let prog;
    try { prog = typeof pattern === "string" ? compile(pattern, opts.flags || []) : pattern; }
    catch (e) { if (e.isPatternError) return { error: e, steps: [], value: undefined }; throw e; }
    const X = Runner(prog, s, opts);
    const { R } = X;
    const tiles = R.tiles, n = R.n;
    let value, matches = [];
    try {
      if (call === "search" || call === "match" || call === "fullmatch") {
        const res = X.searchOnce(0, call, false);
        if (res) {
          const mo = X.matchObj(res); matches.push(mo);
          X.winSnap(res, `The Victory Loot Chest opens: ${pyrepr(mo.text)}.`);
          value = mo;
        } else {
          X.snap("lose", `No win anywhere. The arena returns None.`, {});
          value = null;
        }
      } else {
        // multi-sweep calls
        let start = 0, mustAdvance = false;
        const out = [], pieces = [];
        let last = 0;
        R.out = call === "sub" ? "" : null;
        if (call === "sub") expandTemplate(opts.repl ?? "", { text: "", groups: Array(prog.ngroups).fill(null) }, prog); // Python checks the template up front
        while (start <= n) {
          const res = X.searchOnce(start, "search", mustAdvance);
          if (!res) break;
          const mo = X.matchObj(res); matches.push(mo);
          const [b, e] = res.span;
          let item;
          if (call === "findall") item = prog.ngroups === 0 ? mo.text : prog.ngroups === 1 ? (mo.groups[0] ?? "") : tuple(mo.groups.map(g => g ?? ""));
          if (call === "findall") { out.push(item); R.rack.push(pyrepr(item)); }
          else if (call === "finditer") { out.push(mo); R.rack.push(`(${b}, ${e})`); }
          else if (call === "split") {
            pieces.push(tiles.slice(last, b).join("")); for (const g of mo.groups) pieces.push(g);
            R.rack = pieces.map(pyrepr);
          } else if (call === "sub") {
            const rep = expandTemplate(opts.repl ?? "", mo, prog);
            pieces.push(tiles.slice(last, b).join(""), rep);
            R.out = pieces.join("");
            R.rack.push(pyrepr(mo.text) + " → " + pyrepr(rep));
          }
          last = e;
          X.winSnap(res, call === "findall" ? `The Sweeper Cart collects ${pyrepr(item)}.` : call === "finditer" ? `Exit chest at span (${b}, ${e}): ${pyrepr(mo.text)}.` : call === "split" ? `Cut Zone at (${b}, ${e}): ${pyrepr(mo.text)} is cut out.` : `Weld at (${b}, ${e}): ${pyrepr(mo.text)} becomes ${pyrepr(expandTemplate(opts.repl ?? "", mo, prog))}.`);
          for (let j = b; j < e; j++) R.holders[j] = "done";
          mustAdvance = e === b;
          start = e; R.sweep++;
          X.snap("sweep", start <= n ? `The Sweeper Cart moves on to ${start < n ? "tile " + (start + 1) : "the end edge"}${mustAdvance ? " (a zero-tile win here, so the next win must not be empty at this spot)" : ""}.` : "The Sweeper Cart reaches the end of the belt.", { tile: start < n ? start : null });
        }
        if (call === "split") { pieces.push(tiles.slice(last).join("")); value = pieces; R.rack = pieces.map(pyrepr); }
        else if (call === "sub") { pieces.push(tiles.slice(last).join("")); value = pieces.join(""); R.out = value; }
        else value = out;
        X.snap("done", call === "sub" ? `Welding finished: ${pyrepr(value)}.` : `The sweep is over: ${pyrepr(call === "finditer" ? out.map(mo => tuple([mo.span[0], mo.span[1]])) : value)}.`, { final: true });
      }
    } catch (e) {
      if (e.isPatternError || e.isBudget) return { prog, error: e, steps: R.steps, value: undefined };
      throw e;
    }
    return { prog, steps: R.steps, value, matches, truncated: R.truncated, call, tiles };
  }

  // Python repr of what a level shows (view) for a finished run.
  function viewRepr(res, view, arg) {
    const v = res.value;
    const call = res.call;
    if (view === "result") {
      if (call === "finditer") return pyrepr(v.map(mo => tuple([tuple(mo.span), tuple(mo.groups)])));
      return pyrepr(v);
    }
    if (view === "bool") return v ? "True" : "False";
    if (view === "finditer_starts") return pyrepr(v.map(mo => mo.span[0]));
    if (!v) return "None";
    if (view === "group") {
      if (arg === undefined || arg === 0) return pyrepr(v.text);
      const g = typeof arg === "number" ? arg : v.names[arg];
      return pyrepr(v.groups[g - 1]);
    }
    if (view === "groups") return pyrepr(tuple(v.groups));
    if (view === "span") return `(${v.span[0]}, ${v.span[1]})`;
    if (view === "groupdict") return "{" + Object.entries(v.names).map(([k, i]) => pyrepr(k) + ": " + pyrepr(v.groups[i - 1])).join(", ") + "}";
    throw new Error("view not supported: " + view);
  }

  // repr in the format of tests/make_cases.py
  function caseRepr(res) {
    const v = res.value, call = res.call;
    if (call === "search" || call === "match" || call === "fullmatch") return v ? pyrepr(tuple([tuple(v.span), tuple(v.groups)])) : "None";
    if (call === "finditer") return pyrepr(v.map(mo => tuple([tuple(mo.span), tuple(mo.groups)])));
    return pyrepr(v);
  }

  return { compile, run, pyrepr, tuple, viewRepr, caseRepr, show, nodeName, children, PatternError, isWordCh };
})();
if (typeof module !== "undefined") module.exports = Engine;
