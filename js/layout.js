// Regex Game World — turns a parsed pattern into a 2D arena.
// Sequences run left to right on one rail, lanes (|) stack vertically behind a Switch Operator,
// and pods / drones / vaults / lap hoarders are frames drawn around the pieces they contain.
const Layout = (() => {
  const U = { LEAF_W: 124, LEAF_H: 178, REP_W: 156, ANCHOR_W: 122, GAP: 10, PAD: 12, TAB: 32, PADB: 8, OP_W: 76, LGAP: 14, EMPTY_W: 64, EMPTY_H: 80 };

  const isSprite = nd => nd.t === "leaf" || nd.t === "anchor" || nd.t === "backref" || (nd.t === "rep" && nd.child.t === "leaf");
  const isFrame = nd => ["group", "nc", "atomic", "look"].includes(nd.t) || (nd.t === "rep" && nd.child.t !== "leaf");
  const isChoice = nd => (nd.t === "rep" && nd.min !== nd.max) || nd.t === "alt";

  function measure(nd) {
    if (nd._m) return nd._m;
    let m;
    if (nd.t === "seq") {
      if (!nd.items.length) m = { w: U.EMPTY_W, h: U.EMPTY_H };
      else {
        const ms = nd.items.map(measure);
        m = { w: ms.reduce((a, x) => a + x.w, 0) + U.GAP * (ms.length - 1), h: Math.max(...ms.map(x => x.h)) };
      }
    } else if (nd.t === "alt") {
      const ms = nd.lanes.map(measure);
      m = { w: U.OP_W + Math.max(...ms.map(x => x.w)), h: ms.reduce((a, x) => a + x.h, 0) + U.LGAP * (ms.length - 1) };
    } else if (isSprite(nd)) {
      m = { w: nd.t === "rep" ? U.REP_W : nd.t === "anchor" ? U.ANCHOR_W : U.LEAF_W, h: U.LEAF_H };
    } else {
      const c = measure(nd.child);
      m = { w: c.w + U.PAD * 2, h: c.h + U.TAB + U.PADB };
    }
    nd._m = m;
    return m;
  }

  function place(nd, x, yb, out) {
    const m = measure(nd);
    if (nd.t === "seq") {
      if (!nd.items.length) { out.push({ kind: "empty", node: nd, x, y: yb, w: m.w, h: m.h }); return; }
      out.push({ kind: "rail", node: nd, x1: x, x2: x + m.w, y: yb });
      let cx = x;
      for (const it of nd.items) { place(it, cx, yb, out); cx += measure(it).w + U.GAP; }
      return;
    }
    if (nd.t === "alt") {
      const top = yb - m.h;
      let ly = top;
      const lanes = [];
      for (const ln of nd.lanes) {
        const lm = measure(ln);
        ly += lm.h;
        lanes.push({ y: ly, x: x + U.OP_W, h: lm.h, w: lm.w });
        place(ln, x + U.OP_W, ly, out);
        ly += U.LGAP;
      }
      out.push({ kind: "op", node: nd, x: x + 30, y: top + m.h / 2 + 40, lanes, box: { x, y: top, w: m.w, h: m.h } });
      return;
    }
    if (isSprite(nd)) { out.push({ kind: "sprite", node: nd, x: x + m.w / 2, y: yb - 30, w: m.w }); return; }
    out.push({ kind: "frame", node: nd, x, y: yb - m.h, w: m.w, h: m.h });
    place(nd.child, x + U.PAD, yb - U.PADB, out);
  }

  // region: {x, y, w, h} in stage pixels. Returns placed items in stage coordinates + scale.
  function build(prog, region) {
    for (const nd of prog.nodes) delete nd._m;
    const m = measure(prog.root);
    const s = Math.max(0.26, Math.min(1.25, region.w / m.w, region.h / m.h));
    const ox = region.x + (region.w - m.w * s) / 2, by = region.y + region.h;
    const raw = [];
    place(prog.root, 0, m.h, raw);
    const X = v => ox + v * s, Y = v => by - (m.h - v) * s;
    const items = raw.map(it => {
      const o = { ...it, s };
      if ("x" in it) o.x = X(it.x);
      if ("y" in it) o.y = Y(it.y);
      if ("w" in it) o.w = it.w * s;
      if ("h" in it) o.h = it.h * s;
      if (it.kind === "rail") { o.x1 = X(it.x1); o.x2 = X(it.x2); o.y = Y(it.y); }
      if (it.kind === "op") { o.lanes = it.lanes.map(l => ({ x: X(l.x), y: Y(l.y), h: l.h * s, w: l.w * s })); o.box = { x: X(it.box.x), y: Y(it.box.y), w: it.box.w * s, h: it.box.h * s }; }
      return o;
    });
    const byNode = {};
    for (const it of items) if (it.kind !== "rail") byNode[it.node.id] = it;
    return { items, s, byNode, size: m };
  }

  // ---------- which sprite a node gets ----------
  function hoarderKind(nd) {
    if (nd.min === nd.max) return "counter";
    if (nd.mode === "lazy") return "lazy";
    if (nd.mode === "possessive") return "ruthless";
    if (nd.min === 0 && nd.max === 1) return "gate";
    return "greedy";
  }
  function moodOf(state, nd) {
    if (nd.t === "rep") return { idle: "happy", ok: "happy", grab: "grab", worried: "worried", spit: "spit", blocked: "worried", ruthless: "angry", sealed: "happy" }[state] || "happy";
    if (nd.t === "anchor") return { open: "open", blocked: "blocked" }[state] || "wait";
    return { ok: "ok", blocked: "blocked" }[state] || "wait";
  }
  function spriteSVG(skin, nd, state = "idle") {
    const mood = moodOf(state, nd);
    if (nd.t === "rep") return Art.hoarder(skin, mood, nd.qlabel, nd.child.label, hoarderKind(nd));
    if (nd.t === "anchor") return Art.gate(skin, nd.kind, mood);
    if (nd.t === "backref") return Art.keeper(skin, mood, { label: nd.label, tint: "clone", robot: true, barrier: false });
    // leaves
    if (nd.kind === "any") return Art.keeper(skin, mood, { label: ".", tint: "masked", mask: true, nightPass: nd.dotall, hat: false });
    if (nd.kind === "cls") return Art.keeper(skin, mood, { label: nd.label, tint: "badge", badge: true, badgeCross: nd.cls === nd.cls.toUpperCase(), hatColor: "#f3c560" });
    if (nd.kind === "set") return Art.keeper(skin, mood, { label: nd.label, tint: "bouncer", glasses: true, clipboard: true, neg: nd.neg, hat: false, barrier: false });
    const ci = nd.ci && nd.ch.toLowerCase() !== nd.ch.toUpperCase();
    if (ci) return Art.keeper(skin, mood, { label: nd.ch.toLowerCase() + "/" + nd.ch.toUpperCase() });
    return Art.keeper(skin, mood, { label: nd.ch === " " ? "␣" : nd.ch === "\n" ? "↵" : nd.ch === "\t" ? "⇥" : nd.label, stripped: nd.kind === "stripped" });
  }
  function frameIcon(nd) {
    if (nd.t === "group") return "pod";
    if (nd.t === "nc") return nd.mut ? "mut" : "purge";
    if (nd.t === "atomic") return "vault";
    if (nd.t === "look") return nd.behind ? (nd.neg ? "ban" : "scanner") : (nd.neg ? "hazard" : "drone");
    if (nd.t === "rep") return "lap";
    return "pod";
  }
  function frameLabel(nd) {
    if (nd.t === "group") return nd.gname ? `Pod <${nd.gname}> #${nd.idx}` : `DNA Pod #${nd.idx}`;
    if (nd.t === "nc") return nd.mut ? `Pocket (?${nd.flagLabel}:)` : "Self-purging (?:)";
    if (nd.t === "atomic") return "Ruthless Pod (?>)";
    if (nd.t === "look") return (nd.behind ? (nd.neg ? "Ban Scanner (?<!)" : "Tray Scanner (?<=)") : (nd.neg ? "Hazard Drone (?!)" : "Scout Drone (?=)"));
    if (nd.t === "rep") return `${nd.name.replace("the ", "")} ${nd.qlabel}`;
    return nd.token;
  }

  return { build, U, isSprite, isFrame, isChoice, spriteSVG, frameIcon, frameLabel, hoarderKind, moodOf };
})();
