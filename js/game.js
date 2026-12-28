// Regex Game World — screens, Live Inspection, stage rendering, Code Map, Workshop and Free Arena.
(() => {
  const DATA = window.LEVEL_DATA;
  const ROUNDS = DATA.rounds, BUILDS = DATA.build_levels, WORLDS = DATA.worlds;
  const $ = s => document.querySelector(s);
  const $$ = s => [...document.querySelectorAll(s)];
  const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html !== undefined) e.innerHTML = html; return e; };
  const esc = Art.esc;
  const cap = s => s ? s[0].toUpperCase() + s.slice(1) : s;
  const store = {
    get(k, d) { try { const v = localStorage.getItem("rgw2:" + k); return v === null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) { try { localStorage.setItem("rgw2:" + k, JSON.stringify(v)); } catch {} },
  };
  const sysReduce = (() => { try { return matchMedia("(prefers-reduced-motion: reduce)").matches; } catch { return false; } })();

  const G = {
    skin: store.get("skin", "palace"), speed: store.get("speed", 1), reduce: store.get("reduce", sysReduce),
    screen: "title", mode: null, round: null, build: null, arena: null,
    prog: null, lay: null, res: null, steps: [], k: 0, calls: {}, answered: {},
    stamps: 3, maxStamps: 3, combo: 0, bestCombo: 0, playing: false, timer: null, belt: "", outcome: null, picked: null, pendingCall: null,
    cmTab: "arena", cmPin: null, wasPlaying: false,
  };
  window.RGW = G;

  // ---------- geometry ----------
  const REGION = { x: 224, y: 130, w: 790, h: 336 };
  const BELT_Y = 560, CHEST_X = 1110, CHEST_Y = 372;
  const slotGeo = n => { const sp = Math.min(78, 900 / Math.max(n, 1)); return { sp, x0: 655 - (sp * (n - 1)) / 2, n }; };
  const dur = ms => (G.reduce ? Math.min(ms, 350) : ms) / G.speed;

  function fit() {
    // Measure the real screen, not the page: the 1280px board must never set the page width.
    const de = document.documentElement, vv = window.visualViewport;
    const vw = Math.min(de.clientWidth || innerWidth, vv ? vv.width * vv.scale : Infinity);
    const vh = Math.min(de.clientHeight || innerHeight, vv ? vv.height * vv.scale : Infinity);
    const s = Math.min(vw / 1280, vh / 720);
    const w = $("#wrap");
    w.style.transform = `scale(${s})`;
    w.style.left = `${(vw - 1280 * s) / 2}px`;
    w.style.top = `${(vh - 720 * s) / 2}px`;
    const touch = matchMedia("(pointer: coarse)").matches;
    $("#rotate").hidden = !(touch && vh > vw && !G.rotateOk);
  }

  // ---------- helpers ----------
  const pyStr = s => Engine.pyrepr(s);
  const rawPat = p => (p.includes('"') && !p.includes("'") ? `r'${p}'` : `r"${p}"`);
  const flagStr = fl => (fl && fl.length ? ", " + fl.join(" | ") : "");
  const callCode = (call, pattern, beltRepr, flags, repl) => call === "sub" ? `re.sub(${rawPat(pattern)}, ${rawPat(repl ?? "")}, ${beltRepr}${flagStr(flags) ? ", flags=" + flags.join(" | ") : ""})` : `re.${call}(${rawPat(pattern)}, ${beltRepr}${flagStr(flags)})`;
  const heartOf = (call, ht) => ht === "mixed" ? "mixed" : (call === "match" || call === "fullmatch") ? "black" : "red";
  const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const unescapeBelt = s => s.replace(/\\(n|t|r|\\)/g, (_, c) => ({ n: "\n", t: "\t", r: "\r", "\\": "\\" }[c]));
  const escapeBelt = s => s.replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/\t/g, "\\t").replace(/\r/g, "\\r");

  function toast(msg, kind = "info", life = 1700) {
    const t = el("div", "toast " + kind, esc(msg)); $("#toasts").appendChild(t);
    t.animate([{ opacity: 0, transform: "translateY(10px)" }, { opacity: 1, transform: "none", offset: .12 }, { opacity: 1, offset: .85 }, { opacity: 0 }], { duration: life });
    setTimeout(() => t.remove(), life);
  }

  // ---------- skin ----------
  function applySkin() {
    document.body.dataset.skin = G.skin;
    document.body.classList.toggle("reduce", !!G.reduce);
    $("#gdefs defs").innerHTML = Art.defs(G.skin);
    $("#bg").innerHTML = Art.background(G.skin);
    $("#fx-over").innerHTML = Art.overlay(G.skin);
    $("#decor").innerHTML = Art.decor(G.skin);
    $("#startpost").innerHTML = startPost();
    $("#skinBtn").textContent = G.skin === "palace" ? "Style: Palace" : "Style: Rubber-hose";
    Sound.setSkin(G.skin);
    if (G.prog) { buildStage(); render(false); }
    if (["title", "map", "world", "workshop"].includes(G.screen)) rerenderMenu();
    if ($("#codemap").classList.contains("open")) renderCodeMap();
  }
  function startPost() {
    const pal = G.skin === "palace";
    return `<svg viewBox="-35 -170 70 175" width="70" height="175"><rect x="-6" y="-130" width="12" height="130" fill="${pal ? "#f7b7cf" : "#fff8e6"}" stroke="${pal ? "#e98fb1" : "#1a1410"}" stroke-width="3"/>` +
      `<rect x="-34" y="-166" width="68" height="36" rx="${pal ? 10 : 2}" fill="${pal ? "#fff" : "#1a1410"}" stroke="${pal ? "#e98fb1" : "#1a1410"}" stroke-width="4"/>` +
      `<text x="0" y="-142" font-size="16" font-weight="900" fill="${pal ? "#e2557f" : "#f1e2c0"}" text-anchor="middle" style="font-family:var(--font)">START</text></svg>`;
  }

  // ---------- pattern tokens (blueprint + code map) ----------
  function tokenSpans(prog) {
    const src = prog.src, owner = Array(src.length).fill(-1);
    const order = [];
    const walk = nd => { order.push(nd); for (const c of Engine.children(nd)) walk(c); };
    walk(prog.root);
    for (const nd of order) { if (nd.t === "seq") continue; for (let i = nd.s; i < nd.e; i++) owner[i] = nd.id; }
    for (let i = 0; i < src.length; i++) {
      const nd = prog.byId[owner[i]];
      if (nd && nd.t === "leaf" && nd.parent != null && prog.byId[nd.parent].t === "rep") owner[i] = nd.parent;
    }
    const spans = [];
    for (let i = 0; i < src.length;) {
      let j = i; while (j < src.length && owner[j] === owner[i]) j++;
      const nd = prog.byId[owner[i]];
      const cls = !nd ? "esc" : nd.t === "leaf" ? (nd.kind === "lit" || nd.kind === "stripped" || nd.kind === "esc" ? "lit" : "esc") : nd.t === "rep" ? "q" : nd.t === "anchor" ? "anc" : nd.t === "look" ? "look" : nd.t === "alt" ? "alt" : nd.t === "backref" ? "esc" : "grp";
      spans.push({ text: src.slice(i, j), id: nd ? nd.id : -1, cls });
      i = j;
    }
    return spans;
  }
  const tokenHTML = prog => tokenSpans(prog).map(s => `<span class="tok ${s.cls}" data-node="${s.id}">${esc(s.text)}</span>`).join("");

  function highlightNode(id, on) {
    $$(`[data-node="${id}"]`).forEach(e => e.classList.toggle("hl", on));
    const p = $(`.piece[data-i="${id}"]`); if (p) p.classList.toggle("hl", on);
    const f = $(`#frames .frame[data-i="${id}"]`); if (f) f.classList.toggle("hl", on);
  }
  function wireTokens(root) {
    root.querySelectorAll(".tok").forEach(t => {
      const id = +t.dataset.node; if (id < 0) return;
      t.onmouseenter = () => highlightNode(id, true);
      t.onmouseleave = () => highlightNode(id, false);
    });
  }

  // ======================================================================
  // STAGE
  // ======================================================================
  function setProgram(pattern, flags) {
    G.prog = Engine.compile(pattern, flags || []);
    return G.prog;
  }

  function buildStage() {
    const prog = G.prog; if (!prog) return;
    G.lay = Layout.build(prog, REGION);
    const lay = G.lay;
    // frames layer
    let f = "";
    for (const it of lay.items) {
      if (it.kind === "rail") f += `<line class="rail" x1="${it.x1}" y1="${it.y + 4}" x2="${it.x2}" y2="${it.y + 4}"/>`;
      if (it.kind === "empty") f += `<rect class="emptylane" x="${it.x + 6 * it.s}" y="${it.y - 40 * it.s}" width="${it.w - 12 * it.s}" height="${36 * it.s}" rx="10"/><text x="${it.x + it.w / 2}" y="${it.y - 16 * it.s}" font-size="${Math.max(9, 12 * it.s)}" text-anchor="middle" fill="#9b8bd0" font-weight="800" style="font-family:var(--font)">empty</text>`;
    }
    for (const it of lay.items) {
      if (it.kind === "op") {
        it.lanes.forEach((ln, li) => {
          const sx = it.x + 24 * it.s, sy = it.y - 60 * it.s;
          f += `<path class="forkline" data-op="${it.node.id}" data-lane="${li}" d="M${sx} ${sy} C ${sx + 30 * it.s} ${sy}, ${ln.x - 30 * it.s} ${ln.y - 20 * it.s}, ${ln.x} ${ln.y - 20 * it.s}"/>`;
        });
      }
    }
    const frames = lay.items.filter(it => it.kind === "frame").sort((a, b) => a.node.depth - b.node.depth);
    for (const it of frames) {
      const nd = it.node;
      const typ = nd.t === "look" ? (nd.neg ? "lookneg" : "look") : nd.t === "nc" && nd.mut ? "mut" : nd.t;
      f += `<g class="frame f-${typ}" data-i="${nd.id}"><rect class="box" x="${it.x}" y="${it.y}" width="${it.w}" height="${it.h}" rx="${G.skin === "hose" ? 4 : 18 * it.s}"/>`;
      if (nd.t === "atomic") for (const [bx, by] of [[it.x + 8, it.y + 8], [it.x + it.w - 8, it.y + 8], [it.x + 8, it.y + it.h - 8], [it.x + it.w - 8, it.y + it.h - 8]]) f += `<circle class="bolt" cx="${bx}" cy="${by}" r="4"/>`;
      f += `</g>`;
    }
    $("#frames").innerHTML = f;
    // pieces layer
    const P = $("#pieces"); P.innerHTML = "";
    for (const it of lay.items) {
      if (it.kind === "sprite") {
        const d = el("div", "piece"); d.dataset.i = it.node.id;
        d.style.left = `${it.x - 130}px`; d.style.top = `${it.y - 200}px`;
        d.style.transformOrigin = "130px 200px"; d.style.transform = `scale(${it.s})`;
        d.innerHTML = `<div class="plat"></div><div class="sprite"></div><div class="plate">${esc(it.node.token.replace(/ /g, "␣").replace(/\n/g, "↵"))}</div><div class="bubble" hidden></div>`;
        d.onclick = () => onPieceTap(it.node.id);
        d.onmouseenter = () => cmHover(it.node.id, true); d.onmouseleave = () => cmHover(it.node.id, false);
        P.appendChild(d);
      } else if (it.kind === "frame") {
        const nd = it.node;
        const t = el("div", "ftab");
        t.dataset.i = nd.id;
        t.style.left = `${it.x + 6}px`; t.style.top = `${it.y - 13}px`;
        t.style.transform = `scale(${Math.max(.62, Math.min(1, it.s * 1.1))})`;
        t.innerHTML = `${Art.icon(Layout.frameIcon(nd), G.skin, 20)}<span>${esc(Layout.frameLabel(nd))}</span><span class="lapc"></span><span class="clonev" hidden></span>`;
        t.onclick = () => onPieceTap(nd.id);
        t.onmouseenter = () => cmHover(nd.id, true); t.onmouseleave = () => cmHover(nd.id, false);
        P.appendChild(t);
      } else if (it.kind === "op") {
        const d = el("div", "op"); d.dataset.i = it.node.id;
        d.style.left = `${it.x - 80}px`; d.style.top = `${it.y - 110}px`;
        d.style.transformOrigin = "80px 110px"; d.style.transform = `scale(${it.s})`;
        d.innerHTML = `<div class="sprite"></div><div class="bubble" hidden style="position:absolute;left:50%;top:-10px;transform:translateX(-50%)"></div>`;
        d.onclick = () => onPieceTap(it.node.id);
        P.appendChild(d);
      }
    }
    // HUD
    drawPlaque(); drawBlueprint(); drawHud();
  }

  function drawPlaque() {
    let kicker = "", title = "";
    if (G.mode === "round") { const r = G.round; kicker = `World ${r.world} · Round ${r.id}<b>${"☆".repeat(r.difficulty)}</b>`; title = r.title.replace("Boss: ", ""); }
    else if (G.mode === "build") { kicker = `Workshop · ${G.build.id}<b>${"☆".repeat(G.build.difficulty)}</b>`; title = G.build.title; }
    else if (G.mode === "arena") { kicker = "Free Arena"; title = "Sandbox"; }
    $("#plaque").innerHTML = `<div class="pk">${kicker}</div><div class="pt">${esc(title)}</div>`;
  }
  function currentCallInfo() {
    if (G.mode === "round") { const r = G.round; return { call: r.call, flags: r.flags, repl: r.repl, belt: G.belt }; }
    if (G.mode === "build") { const b = G.build; return { call: b.call, flags: b.flags || [], belt: G.belt }; }
    if (G.mode === "arena") { const a = G.arena; return { call: a.call, flags: a.flags, repl: a.repl, belt: G.belt }; }
    return null;
  }
  function drawBlueprint() {
    const ci = currentCallInfo(); if (!ci || !G.prog) { $("#blueprint").innerHTML = ""; return; }
    const beltRepr = G.mode === "round" && G.round.belt_mode !== "fixed" && G.screen === "brief" ? "belt" : pyStr(ci.belt);
    $("#blueprint").innerHTML = `<div class="bk">BLUEPRINT · re.${ci.call} · tap for the Code Map</div><div class="code"><span class="str">re.${ci.call}(r"</span>${tokenHTML(G.prog)}<span class="str">", ${esc(beltRepr.length > 26 ? beltRepr.slice(0, 24) + "…'" : beltRepr)}${ci.flags && ci.flags.length ? ", " + ci.flags.join("|") : ""})</span></div>`;
    wireTokens($("#blueprint"));
  }
  function drawHud() {
    const ci = currentCallInfo(); if (!ci) return;
    const kind = G.mode === "round" ? heartOf(ci.call, G.round.heart_type) : heartOf(ci.call);
    const label = { red: "Red Heart arena<br><small>search: every position</small>", black: "Black Heart arena<br><small>Tile #1 only</small>", mixed: "Mixed arena<br><small>Black + Red tracks</small>" }[kind];
    let st = "";
    for (let i = 0; i < G.maxStamps; i++) st += `<span class="stamp ${i < G.stamps ? "" : "lost"}">✓</span>`;
    const multi = ["findall", "finditer", "sub", "split"].includes(ci.call);
    $("#hearts").innerHTML = `<span class="heart ${kind}">${Art.heart(kind, false)}</span><span class="hl">${multi ? "Sweeper arena<br><small>" + ci.call + ": keeps sweeping</small>" : label}</span><span class="stamps">${G.mode === "arena" ? "" : st}</span>`;
  }

  // ---------- run preparation ----------
  function prepareRun(belt, opts = {}) {
    const ci = currentCallInfo();
    G.belt = belt;
    G.res = Engine.run(G.prog, belt, ci.call, { repl: ci.repl });
    G.steps = G.res.steps || []; G.k = 0; G.answered = {};
    G.calls = opts.noCalls ? {} : buildCalls(G.steps);
    const tiles = [...belt];
    G.slot = slotGeo(tiles.length);
    const T = $("#tiles"); T.innerHTML = "";
    tiles.forEach((c, j) => {
      const t = el("div", "tile"); t.dataset.j = j;
      t.innerHTML = Art.crate(G.skin, c) + `<span class="idx">${j}</span>`;
      t.style.transform = `translate(${G.slot.x0 + j * G.slot.sp - 30}px, ${BELT_Y - 30}px) scale(${Math.min(1, G.slot.sp / 70)})`;
      T.appendChild(t);
    });
    drawBlueprint();
    renderSide();
  }

  // ======================================================================
  // LIVE INSPECTION: which moments pause for a call
  // ======================================================================
  function buildCalls(steps) {
    const calls = {};
    if (G.mode === "build" || (G.mode === "arena" && !G.arena.inspect)) return calls;
    const dens = G.mode === "round" ? G.round.inspection : "medium";
    const prog = G.prog;
    const choiceNodes = prog.nodes.filter(Layout.isChoice);
    const asked = {}; let guilts = 0, total = 0;
    const once = (key, max = 1) => { asked[key] = (asked[key] || 0) + 1; return asked[key] <= max; };
    const guiltOpts = () => [...choiceNodes.map(nd => ({ label: `${cap(nd.name.replace(/^the /, ""))} ${nd.token.length < 12 ? nd.token : ""}`.trim(), value: nd.id })), { label: "Nobody: the attempt fails", value: "none" }];
    steps.forEach((st, k) => {
      if (total >= 14) return;
      const nd = st.piece != null ? prog.byId[st.piece] : null;
      if (st.type === "guilt" && choiceNodes.length) {
        if (guilts < 10 && once(`g:${st.piece}:${st.from}`, 2)) { calls[k] = { kind: "guilt", prompt: "CRASH! Who does Guilt rewind to?", options: guiltOpts(), answer: st.guiltTarget, tapPieces: true }; guilts++; total++; }
      } else if ((st.type === "revive" || st.type === "shatter") && st.guiltNone && choiceNodes.length && once("none", 2)) {
        calls[k] = { kind: "guilt", prompt: "CRASH! Who does Guilt rewind to?", options: guiltOpts(), answer: "none", tapPieces: true, note: steps[k - 1] && steps[k - 1].type === "ruthless" ? "Nothing ruthless ever gives a tile back." : "" }; total++;
      } else if (dens !== "light" && st.attempt <= 2 && nd) {
        if (st.type === "grab" && nd.t === "rep" && once(`grab:${nd.id}`)) {
          const hi = Math.min(Math.max(st.run, st.count) + 1, 7);
          const opts = []; for (let c = 0; c <= hi; c++) opts.push({ label: String(c), value: c });
          calls[k] = { kind: "grab", prompt: `How many tiles will ${nd.name} take${nd.mode === "lazy" ? " first" : ""}?`, options: opts, answer: st.count }; total++;
        } else if ((st.type === "gate" || (st.type === "block" && st.gate)) && once(`gate:${nd.id}`, 2)) {
          calls[k] = { kind: "bridge", prompt: `Does ${nd.name} open here?`, options: [{ label: "Open", value: "gate" }, { label: "Shut: CRASH", value: "block" }], answer: st.type }; total++;
        } else if (nd.t === "look" && (st.type === "look_ok" || st.type === "block") && once(`look:${nd.id}`, 2)) {
          const ok = st.type === "look_ok";
          calls[k] = { kind: "bridge", prompt: `What does ${nd.name} report?`, options: nd.neg ? [{ label: "All clear: pass", value: "ok" }, { label: "Hazard: CRASH", value: "bad" }] : [{ label: "Found it: pass", value: "ok" }, { label: "Not there: CRASH", value: "bad" }], answer: ok ? "ok" : "bad" }; total++;
        } else if (dens === "full" && (st.type === "pass" || st.type === "block") && nd.t === "leaf" && once(`b:${nd.id}`)) {
          const prompt = st.tile == null ? `${cap(nd.name)} is next, but no tiles are left. Can it pass?` : `Can ${nd.name} take tile ${st.tile + 1}?`;
          calls[k] = { kind: "bridge", prompt, options: [{ label: "Yes, it passes", value: "pass" }, { label: "No: CRASH", value: "block" }], answer: st.type }; total++;
        }
      }
    });
    const last = steps.length - 1;
    if (G.mode === "round" && G.round.belt_mode === "fixed" && last >= 0) {
      const r = G.round;
      calls[last] = { kind: "chest", prompt: describeView(r), options: shuffle(r.choices.slice()).map(c => ({ label: c, value: c, code: true })), answer: r.answer };
    }
    return calls;
  }
  function describeView(r) {
    const v = r.view, a = r.view_arg;
    if (v === "group") return a !== undefined ? `Final call: what will .group(${typeof a === "string" ? "'" + a + "'" : a}) return?` : "Final call: what will .group() return?";
    if (v === "groups") return "Final call: what will .groups() return?";
    if (v === "span") return "Final call: what will .span() return?";
    if (v === "bool") return "Final call: bool(result)?";
    if (v === "finditer_starts") return "Final call: [m.start() for m in finditer(...)]?";
    return "Final call: what will the call return?";
  }

  // ======================================================================
  // PLAYBACK
  // ======================================================================
  function play() { if (!G.steps.length) return; G.playing = true; $("#playBtn").textContent = "❚❚"; document.body.classList.add("running"); tick(); }
  function stop() { G.playing = false; clearTimeout(G.timer); $("#playBtn").textContent = "▶"; document.body.classList.remove("running"); }
  function tick() {
    clearTimeout(G.timer);
    if (!G.playing) return;
    if (G.k >= G.steps.length - 1) { finish(); return; }
    const next = G.k + 1;
    if (G.calls[next] && !G.answered[next]) { stop(); showCall(G.calls[next], next); return; }
    advance();
    G.timer = setTimeout(tick, dur(stepTime(G.steps[G.k])));
  }
  function stepTime(st) { return { attempt: 850, pass: 800, grab: 1100, spit: 950, take_more: 900, guilt: 1300, block: 1250, gate: 800, fork: 800, switch: 950, clone: 900, launch: 900, look_ok: 900, seal: 1100, ruthless: 1400, lap: 750, lap_done: 700, revive: 1050, shatter: 1300, end_fail: 1200, win: 1500, sweep: 800, lose: 1500, done: 1300, skip: 900, pocket: 700 }[st.type] || 900; }
  function advance() { G.k++; render(true); }
  function stepBack() { stop(); if (G.k > 0) { G.k--; render(false); } }
  function stepFwd() {
    stop();
    if (G.k >= G.steps.length - 1) { finish(); return; }
    const next = G.k + 1;
    if (G.calls[next] && !G.answered[next]) { showCall(G.calls[next], next); return; }
    advance();
  }

  // ---------- the call ----------
  function showCall(call, k) {
    const c = $("#call");
    c.innerHTML = `<div class="call-head">YOUR CALL, INSPECTOR</div><div class="call-q">${esc(call.prompt)}</div>`;
    const row = el("div", "call-opts");
    call.options.forEach((o, i) => {
      const b = el("button", "copt" + (o.code ? " code" : ""), `${i < 9 ? `<kbd>${i + 1}</kbd>` : ""}${esc(o.label)}`);
      b.onclick = () => answer(call, k, o.value);
      b.onmouseenter = () => { if (typeof o.value === "number" && call.kind === "guilt") highlightNode(o.value, true); };
      b.onmouseleave = () => { if (typeof o.value === "number" && call.kind === "guilt") highlightNode(o.value, false); };
      row.appendChild(b);
    });
    c.appendChild(row);
    if (call.tapPieces) {
      c.appendChild(el("div", "call-hint", call.kind === "culprit" ? "Tap the character (or pod tab) on the track." : "Tip: you can also tap the character on the track. Hover an option to see who it is."));
      $$(".piece,.ftab,.op").forEach(p => p.classList.add("tappable"));
    }
    G.pendingCall = { call, k };
    c.hidden = false; $("#narr").hidden = true;
    Sound.play("call"); Sound.duck(true);
  }
  function onPieceTap(id) {
    if (!G.pendingCall) { if (G.prog) openCodeMap("arena", id); return; }
    if (!G.pendingCall.call.tapPieces) return;
    const { call, k } = G.pendingCall;
    if (call.kind === "culprit") return answerCulprit(id);
    if (!call.options.some(o => o.value === id)) { answer(call, k, "wrong-piece:" + id); return; }
    answer(call, k, id);
  }
  function answer(call, k, value) {
    const right = value === call.answer;
    $$(".tappable").forEach(p => p.classList.remove("tappable"));
    $$(".hl").forEach(p => p.classList.remove("hl"));
    $("#call").hidden = true; $("#narr").hidden = false;
    G.pendingCall = null; G.answered[k] = true; Sound.duck(false);
    if (right) {
      G.combo++; G.bestCombo = Math.max(G.bestCombo, G.combo);
      toast(G.combo >= 3 ? `✓ Correct call · combo ×${G.combo}` : "✓ Correct call", "good"); Sound.play("right");
    } else {
      G.combo = 0;
      const ans = call.options.find(o => o.value === call.answer);
      const msg = `The right call was: ${ans ? ans.label : call.answer}.${call.note ? " " + call.note : ""}`;
      Sound.play("wrong");
      if (!loseStamp(msg)) return;
    }
    drawCombo();
    if (call.kind === "chest") { advance(); setTimeout(finish, dur(1600)); return; }
    advance();
    if (G.screen === "run") { G.playing = true; $("#playBtn").textContent = "❚❚"; document.body.classList.add("running"); G.timer = setTimeout(tick, dur(stepTime(G.steps[G.k]))); }
  }
  function drawCombo() { $("#combo").textContent = G.combo >= 2 ? `combo ×${G.combo}` : ""; }
  function loseStamp(msg) {
    if (G.mode === "arena") { toast("✗ " + msg, "bad", 3000); return true; }
    G.stamps--; drawHud();
    toast("✗ " + msg, "bad", 3400);
    Sound.play("stamp");
    const stamps = $$(".stamp");
    if (stamps[G.stamps]) stamps[G.stamps].animate([{ transform: "scale(1.7) rotate(-20deg)" }, { transform: "scale(1)" }], { duration: 500 });
    if (G.stamps <= 0) {
      stop(); G.outcome = { ok: false, msg: "Out of Inspector Stamps. Inspection failed. " + msg };
      setTimeout(showReport, 1800);
      return false;
    }
    return true;
  }

  // ======================================================================
  // RENDER one snapshot
  // ======================================================================
  function render(animate) {
    const st = G.steps[G.k]; if (!st || !G.lay) return;
    const prog = G.prog, lay = G.lay;
    // sprites
    $$("#pieces .piece").forEach(d => {
      const id = +d.dataset.i, nd = prog.byId[id], state = st.pstate[id];
      const sprite = d.querySelector(".sprite");
      const key = G.skin + Layout.moodOf(state, nd);
      if (sprite.dataset.key !== key) {
        sprite.dataset.key = key;
        sprite.innerHTML = `<svg viewBox="-130 -140 260 224" width="260" height="224" overflow="visible"><g class="puppet">${Layout.spriteSVG(G.skin, nd, state)}</g></svg>`;
      }
      d.className = "piece st-" + state + (d.classList.contains("tappable") ? " tappable" : "") + (d.classList.contains("hl") ? " hl" : "");
    });
    // switch operators
    $$("#pieces .op").forEach(d => {
      const id = +d.dataset.i, nd = prog.byId[id];
      const lane = st.lane[id];
      const key = G.skin + lane + st.pstate[id];
      const sp = d.querySelector(".sprite");
      if (sp.dataset.key !== key) { sp.dataset.key = key; sp.innerHTML = `<svg viewBox="-80 -110 160 150" width="160" height="150" overflow="visible"><g class="puppet">${Art.operator(G.skin, lane, nd.lanes.length, st.pstate[id])}</g></svg>`; }
      $$(`.forkline[data-op="${id}"]`).forEach(p => p.classList.toggle("on", +p.dataset.lane === lane));
    });
    // frames + tabs
    $$("#frames .frame").forEach(g => {
      const id = +g.dataset.i;
      g.setAttribute("class", g.getAttribute("class").replace(/ st-\S+/g, "") + " st-" + st.pstate[id]);
    });
    $$("#pieces .ftab").forEach(t => {
      const id = +t.dataset.i, nd = prog.byId[id];
      const lapc = t.querySelector(".lapc"), cv = t.querySelector(".clonev");
      lapc.textContent = nd.t === "rep" && st.lap[id] ? `lap ${st.lap[id]}` : "";
      if (nd.t === "group" && st.caps[nd.idx]) { cv.hidden = false; cv.textContent = pyStr([...G.belt].slice(st.caps[nd.idx][0], st.caps[nd.idx][1]).join("")); }
      else cv.hidden = true;
    });
    // tiles
    const tiles = $$("#tiles .tile");
    const pile = {};
    const chestCount = st.holders.filter(h => h === "chest").length;
    const csp = Math.min(26, 190 / Math.max(1, chestCount));
    let chestIdx = 0;
    const baseScale = Math.min(1, G.slot.sp / 70);
    let beams = "";
    const holdPos = {};
    tiles.forEach(t => {
      const j = +t.dataset.j, h = st.holders[j];
      let x = G.slot.x0 + j * G.slot.sp, y = BELT_Y, s = baseScale, z = 1, cls = "";
      if (h === "tray") { y = BELT_Y + 20; s = baseScale * .8; cls = "tray"; }
      else if (h === "done") { y = BELT_Y + 20; s = baseScale * .8; cls = "done"; }
      else if (h === "chest") { x = CHEST_X - (chestCount - 1) * csp / 2 + chestIdx * csp; y = CHEST_Y - 52; s = .45; z = 5; chestIdx++; cls = "up"; }
      else if (typeof h === "number") {
        const it = lay.byNode[h], nd = prog.byId[h];
        if (it) {
          const ps = it.s;
          if (nd.t === "rep") { const k = pile[h] = (pile[h] || 0); pile[h]++; const kk = Math.min(k, 11); x = it.x + (66 + (kk % 2) * 28 - Math.floor(kk / 4) * 4) * ps; y = it.y - (44 + Math.floor(kk / 2) * 24) * ps; s = .55 * ps; }
          else if (nd.t === "backref") { const k = holdPos[h] = (holdPos[h] || 0); holdPos[h]++; x = it.x + (-24 + k * 30) * ps; y = it.y - 178 * ps; s = .5 * ps; }
          else { x = it.x + 54 * ps; y = it.y - 88 * ps; s = .6 * ps; }
          z = 3; cls = "up";
        }
      }
      const scanned = st.scan[j] >= 0;
      if (scanned) {
        cls += " scanned";
        const look = lookOwner(st.scan[j]);
        const lit = look != null ? lay.byNode[look] : null;
        if (lit) beams += `<path class="beam" d="M${lit.x + lit.w / 2} ${lit.y + 10} Q ${(lit.x + lit.w / 2 + x) / 2} ${Math.min(lit.y, y) - 40} ${x} ${y - 26}"/>`;
      }
      t.className = "tile " + cls + ((st.type === "block" || st.type === "end_fail") && st.tile === j ? " hot" : "");
      t.style.zIndex = z;
      t.style.transitionDuration = animate ? `${dur(430)}ms` : "0ms";
      t.style.transform = `translate(${x - 30}px, ${y - 30}px) scale(${s})`;
    });
    $("#beams").innerHTML = beams;
    // feed head and start flag
    const n = G.slot.n;
    const fx = G.slot.x0 + (Math.min(st.feed, n) - 0.5) * G.slot.sp;
    $("#feed").style.transform = `translateX(${fx}px)`; $("#feed").style.opacity = 1;
    $("#startflag").style.transform = `translateX(${G.slot.x0 + (Math.min(st.start, n) - 0.5) * G.slot.sp}px)`;
    // chest
    const open = st.type === "win" || st.type === "done";
    const ci = currentCallInfo();
    const multi = ["findall", "finditer", "sub", "split"].includes(ci.call);
    let label = "";
    if (st.type === "win") label = pyStr([...G.belt].slice(st.span[0], st.span[1]).join(""));
    if (st.type === "done") label = G.res.value !== undefined ? (ci.call === "finditer" ? `${G.res.value.length} matches` : Engine.pyrepr(G.res.value)) : "";
    $("#chest").innerHTML = `<svg viewBox="-60 -60 120 110" width="180" height="165" overflow="visible"><g transform="translate(0 6) scale(1.3)">${Art.chest(G.skin, open, multi ? st.rack.length : 0)}</g></svg>` +
      (open ? `<div class="chest-label">${esc(label)}</div>` : `<div class="chest-q">?</div>`) + `<div class="chest-cap">${multi ? "SWEEPER CART" : "VICTORY LOOT CHEST"}</div>`;
    // heart
    const h = $(".heart");
    if (h) { const kind = h.classList.contains("black") ? "black" : h.classList.contains("mixed") ? "mixed" : "red"; const sh = st.heartState === "shattered"; if (h.dataset.sh !== String(sh)) { h.dataset.sh = sh; h.innerHTML = Art.heart(kind, sh); h.classList.toggle("shattered", sh); } }
    $("#narr").textContent = st.msg;
    $$(".bubble").forEach(b => (b.hidden = true));
    renderSide(st);
    if (animate) effects(st);
    if ($("#codemap").classList.contains("open") && G.cmTab === "arena") updateCodeMapLive();
  }
  function lookOwner(id) {
    let nd = G.prog.byId[id];
    while (nd && nd.t !== "look") nd = nd.parent != null ? G.prog.byId[nd.parent] : null;
    return nd ? nd.id : null;
  }

  function renderSide(st) {
    const side = $("#side");
    const ci = currentCallInfo(); if (!ci || !G.prog) { side.hidden = true; return; }
    st = st || G.steps[G.k];
    let html = "";
    if (G.mode === "build" && G.build.results) {
      html += `<h4>TEST BENCH</h4>` + G.build.results.map(r => `<div class="row"><span>${esc(r.label)}</span><span class="${r.ok ? "t-ok" : "t-bad"}">${r.ok ? "✓" : "✗"} ${esc(r.got)}</span></div>`).join("");
    }
    if (G.prog.ngroups && st) {
      html += `<h4>DNA PODS (groups)</h4>`;
      for (let g = 1; g <= G.prog.ngroups; g++) {
        const c = st.caps[g];
        const name = Object.entries(G.prog.names).find(([, i]) => i === g);
        html += `<div class="row"><b>#${g}${name ? " &lt;" + esc(name[0]) + "&gt;" : ""}</b><span>${c ? esc(pyStr([...G.belt].slice(c[0], c[1]).join(""))) : "None"}</span></div>`;
      }
    }
    const multi = ["findall", "finditer", "sub", "split"].includes(ci.call);
    if (multi && st) {
      html += `<h4>${ci.call === "sub" ? "WELDED OUTPUT" : ci.call === "split" ? "CUT PIECES" : ci.call === "finditer" ? "EXIT CHEST SPANS" : "SWEEPER RACK"}</h4>`;
      if (ci.call === "sub") html += `<div class="out">${esc(Engine.pyrepr(st.out ?? ""))}</div>` + (st.rack.length ? `<div class="rack" style="margin-top:4px">${st.rack.map(r => `<span>${esc(r)}</span>`).join("")}</div>` : "");
      else html += `<div class="rack">${st.rack.length ? st.rack.map(r => `<span>${esc(r)}</span>`).join("") : "<i>empty</i>"}</div>`;
    }
    side.innerHTML = html;
    side.hidden = !html || G.screen === "title" || G.screen === "map";
  }

  // ---------- effects ----------
  function anchorOf(id) {
    const it = G.lay && G.lay.byNode[id];
    if (!it) return { x: CHEST_X - 70, y: 380 };
    if (it.kind === "sprite") return { x: it.x, y: it.y - 150 * it.s };
    if (it.kind === "frame") return { x: it.x + it.w / 2, y: it.y };
    if (it.kind === "op") return { x: it.x, y: it.y - 110 * it.s };
    return { x: it.x, y: it.y };
  }
  function pop(x, y, html, cls, life = 1100) {
    const e = el("div", "pop " + cls, html); e.style.left = x + "px"; e.style.top = y + "px"; $("#fx").appendChild(e);
    e.animate([{ transform: "translate(-50%,-50%) scale(.3)", opacity: 0 }, { transform: "translate(-50%,-50%) scale(1.12)", opacity: 1, offset: .3 }, { transform: "translate(-50%,-50%) scale(1)", opacity: 1, offset: .8 }, { transform: "translate(-50%,-62%) scale(1)", opacity: 0 }], { duration: dur(life), easing: "ease-out" });
    setTimeout(() => e.remove(), dur(life));
  }
  function bubble(id, text) {
    const b = $(`.piece[data-i="${id}"] .bubble`) || $(`.op[data-i="${id}"] .bubble`);
    if (!b) { const a = anchorOf(id); pop(a.x, a.y - 16, esc(text), "start", 1100); return; }
    b.textContent = text; b.hidden = false;
    b.animate([{ transform: "translateX(-50%) scale(.4)", opacity: 0 }, { transform: "translateX(-50%) scale(1)", opacity: 1 }], { duration: dur(220), easing: "ease-out" });
  }
  function burst(x, y, color) {
    const b = el("div", "burst");
    b.style.left = x - 60 + "px"; b.style.top = y - 60 + "px";
    const pts = [...Array(16).keys()].map(k => { const r = k % 2 ? 26 : 58, a = k / 16 * Math.PI * 2; return `${60 + r * Math.cos(a)},${60 + r * Math.sin(a)}`; }).join(" ");
    b.innerHTML = `<svg width="120" height="120"><polygon points="${pts}" fill="${G.skin === "hose" ? "#fff8e6" : "#fff27a"}" stroke="${color || (G.skin === "hose" ? "#1a1410" : "#e2557f")}" stroke-width="4"/></svg>`;
    $("#fx").appendChild(b);
    b.animate([{ transform: "scale(.2) rotate(0)", opacity: 1 }, { transform: "scale(1.1) rotate(20deg)", opacity: 1, offset: .4 }, { transform: "scale(1.2) rotate(30deg)", opacity: 0 }], { duration: dur(650), easing: "ease-out" });
    setTimeout(() => b.remove(), dur(650));
  }
  function puffs(x, y, n = 5) {
    for (let k = 0; k < n; k++) {
      const p = el("div", "puff"); p.style.left = x - 13 + "px"; p.style.top = y - 13 + "px"; $("#fx").appendChild(p);
      const a = (k / n) * Math.PI * 2;
      p.animate([{ transform: "scale(.4)", opacity: .9 }, { transform: `translate(${Math.cos(a) * 40}px,${Math.sin(a) * 26 - 10}px) scale(1.3)`, opacity: 0 }], { duration: dur(600), easing: "ease-out" });
      setTimeout(() => p.remove(), dur(600));
    }
  }
  function shake(power = 7) {
    if (G.reduce) return;
    $("#shake").animate([{ transform: "translate(0,0)" }, { transform: `translate(${-power}px,${power / 2}px)` }, { transform: `translate(${power}px,${-power / 2}px)` }, { transform: `translate(${-power / 2}px,0)` }, { transform: "translate(0,0)" }], { duration: 300 });
  }
  function confetti(x, y) {
    const cols = G.skin === "hose" ? ["#c8312b", "#1a1410", "#f1e2c0", "#e8b04a"] : ["#e2557f", "#7cc0e8", "#ffd76b", "#8fd9b9", "#b49ae8"];
    for (let k = 0; k < 26; k++) {
      const c = el("div", "confetti"); c.style.left = x + "px"; c.style.top = y + "px"; c.style.background = cols[k % cols.length]; $("#fx").appendChild(c);
      const a = -Math.PI / 2 + (Math.random() - .5) * 2.4, v = 120 + Math.random() * 160;
      c.animate([{ transform: "translate(0,0) rotate(0)", opacity: 1 }, { transform: `translate(${Math.cos(a) * v}px,${Math.sin(a) * v}px) rotate(${360 * Math.random()}deg)`, opacity: 1, offset: .5 }, { transform: `translate(${Math.cos(a) * v * 1.3}px,${Math.sin(a) * v + 220}px) rotate(${720 * Math.random()}deg)`, opacity: 0 }], { duration: dur(1500), easing: "cubic-bezier(.2,.7,.4,1)" });
      setTimeout(() => c.remove(), dur(1500));
    }
  }
  function sparkles(x, y) {
    for (let k = 0; k < 14; k++) {
      const s = el("div", "spark", "✦"); s.style.left = x + "px"; s.style.top = y + "px"; $("#fx").appendChild(s);
      const a = (k / 14) * Math.PI * 2, r = 70 + (k % 3) * 25;
      s.animate([{ transform: "translate(-50%,-50%) scale(.3)", opacity: 1 }, { transform: `translate(${Math.cos(a) * r - 10}px, ${Math.sin(a) * r - 10}px) scale(1.2)`, opacity: 0 }], { duration: dur(1100), easing: "ease-out" });
      setTimeout(() => s.remove(), dur(1100));
    }
  }
  function dominoes(fromId, toId, blocked) {
    const a = fromId == null || fromId < 0 ? { x: CHEST_X - 80, y: 420 } : anchorOf(fromId);
    const b = anchorOf(toId);
    const y = Math.max(a.y, b.y) + 50;
    const x1 = a.x - 30, x0 = b.x + 40;
    const n = Math.max(3, Math.min(14, Math.round(Math.abs(x1 - x0) / 44)));
    for (let k = 0; k < n; k++) {
      const d = el("div", "domino");
      const x = x1 - (k * (x1 - x0)) / Math.max(n - 1, 1);
      d.style.left = x + "px"; d.style.top = y - 20 + "px";
      $("#fx").appendChild(d);
      d.animate([{ transform: "rotate(0deg)", opacity: 0 }, { transform: "rotate(0deg)", opacity: 1, offset: .2 }, { transform: `rotate(${x1 > x0 ? -72 : 72}deg)`, opacity: 1, offset: .6 }, { transform: `rotate(${x1 > x0 ? -82 : 82}deg)`, opacity: 0 }], { duration: dur(1150), delay: dur(k * 85), fill: "both", easing: "ease-in" });
      setTimeout(() => d.remove(), dur(1350 + k * 85));
    }
    pop((x0 + x1) / 2, y - 60, blocked ? "Guilt… blocked!" : "Guilt!", "guilt", 1300);
    Sound.play("guilt", n);
  }
  function droneFly(lookId) {
    const it = G.lay.byNode[lookId]; if (!it) return;
    const nd = G.prog.byId[lookId];
    const d = el("div", "drone-fly", Art.icon(Layout.frameIcon(nd), G.skin, 34));
    const sx = it.x + 20, sy = it.y - 10;
    d.style.left = sx + "px"; d.style.top = sy + "px"; $("#fx").appendChild(d);
    const tx = G.slot.x0 + Math.min(G.steps[G.k].feed, G.slot.n) * G.slot.sp + (nd.behind ? -G.slot.sp : 0);
    d.animate([{ transform: "translate(0,0)" }, { transform: `translate(${tx - sx}px, ${BELT_Y - 90 - sy}px)`, offset: .5 }, { transform: `translate(${tx - sx + (nd.behind ? -30 : 30)}px, ${BELT_Y - 100 - sy}px)` }], { duration: dur(900), easing: "ease-in-out" });
    setTimeout(() => d.remove(), dur(900));
  }

  function effects(st) {
    const id = st.piece;
    const nd = id != null && id >= 0 ? G.prog.byId[id] : null;
    switch (st.type) {
      case "attempt":
        Sound.play("roll");
        if (st.attempt > 1) pop(G.slot.x0 + (Math.min(st.start, G.slot.n) - .5) * G.slot.sp, BELT_Y - 70, "q1 →", "start", 900);
        break;
      case "pass": Sound.play("pass"); if (nd) bubble(id, nd.t === "backref" ? "Perfect copy!" : lookOwner(id) != null ? "Checked!" : "Thank you!"); break;
      case "grab": Sound.play("grab", st.count); if (nd) bubble(id, st.count ? (nd.mode === "lazy" ? "Just what I must." : nd.mode === "possessive" ? "ALL of it. Forever." : "Mine! All mine!") : "Nothing for me."); break;
      case "take_more": Sound.play("take"); bubble(id, "Fine, one more."); break;
      case "spit": Sound.play("spit"); bubble(id, "Take it back!"); { const a = anchorOf(id); puffs(a.x + 40, a.y + 60, 3); } break;
      case "block": {
        Sound.play(st.gate ? "gateShut" : "crash"); shake(st.gate ? 3 : 7);
        if (nd) {
          const msg = nd.t === "rep" ? "Not enough!" : nd.t === "anchor" ? "Shut!" : nd.t === "look" ? (nd.neg ? "Hazard!" : "Not there!") : nd.t === "backref" ? "Not a copy!" : `I need ${nd.kind === "lit" || nd.kind === "stripped" ? Engine.show(nd.ch) : nd.label}!`;
          bubble(id, msg);
          const x = st.tile != null ? G.slot.x0 + st.tile * G.slot.sp : anchorOf(id).x + 40;
          const y = st.tile != null ? BELT_Y - 70 : anchorOf(id).y + 40;
          burst(x, y); pop(x, y, "CRASH!", "crash", 1200);
        }
        break;
      }
      case "end_fail": Sound.play("crash"); shake(5); pop(CHEST_X, 260, st.msg.startsWith("Total") ? "Belt not clear!" : "Must advance!", "crash", 1300); break;
      case "guilt": dominoes(st.from, id, false); break;
      case "ruthless": Sound.play("ruthless"); bubble(id, "NEVER!"); shake(4); if (nd && nd.t !== "rep") { const a = anchorOf(id); pop(a.x, a.y - 10, "Vault sealed", "guilt", 1200); } break;
      case "seal": Sound.play("seal"); { const a = anchorOf(id); puffs(a.x, a.y + 20, 6); } break;
      case "fork": Sound.play("lever"); break;
      case "switch": Sound.play("lever"); bubble(id, `Lane ${st.laneIdx + 1}!`); break;
      case "gate": Sound.play("gateOpen"); break;
      case "clone": { Sound.play("clone"); const a = anchorOf(id); const c = G.steps[G.k].caps[nd.idx]; pop(a.x, a.y - 22, "clone " + esc(pyStr([...G.belt].slice(c[0], c[1]).join(""))), "clone", 1200); break; }
      case "launch": Sound.play("drone"); droneFly(id); break;
      case "look_ok": Sound.play("droneOk"); break;
      case "lap": Sound.play("take"); break;
      case "pocket": Sound.play("clone"); break;
      case "revive": Sound.play("revive"); pop(250, 520, "Red Heart revive: pay 1 tile", "revive", 1300); pulseHeart(); break;
      case "shatter": Sound.play("shatter"); shake(9); pop(1120, 100, "Black Heart shatters!", "crash", 1500); break;
      case "end_belt": break;
      case "win": {
        const multi = ["findall", "finditer", "sub", "split"].includes(currentCallInfo().call);
        if (multi) { Sound.play("collect"); pop(CHEST_X, 240, "+1", "win", 900); sparkles(CHEST_X, 330); }
        else { Sound.play("win"); pop(CHEST_X, 210, "WIN!", "win", 1600); sparkles(CHEST_X, 330); confetti(CHEST_X, 320); }
        break;
      }
      case "sweep": Sound.play("sweep"); break;
      case "done": Sound.play("fanfare"); confetti(CHEST_X, 320); break;
      case "lose": Sound.play("lose"); pop(640, 330, "None", "none", 2200); break;
      case "skip": toast(st.msg, "info", 2400); break;
    }
  }
  function pulseHeart() { const h = $(".heart"); h && h.animate([{ transform: "scale(1)" }, { transform: "scale(1.5)" }, { transform: "scale(1)" }], { duration: dur(500) }); }

  // ======================================================================
  // SCREENS
  // ======================================================================
  function hideAll() {
    for (const id of ["#panel", "#call", "#dock"]) $(id).hidden = true;
    Sound.duck(false); G.pendingCall = null;
    $("#controls").hidden = true;
    const menu = ["title", "map", "world", "workshop"].includes(G.screen);
    $("#stage").classList.toggle("dim", menu);
    document.body.classList.toggle("on-menu", menu);
    $("#narr").hidden = false;
    $$(".tappable").forEach(p => p.classList.remove("tappable"));
  }
  function showPanel(cls, html) {
    const p = $("#panel"); p.className = cls; p.innerHTML = html; p.hidden = false; p.scrollTop = 0; return p;
  }
  function rerenderMenu() { if (G.screen === "title") showTitle(); else if (G.screen === "map") showMap(); else if (G.screen === "world") showWorld(G.worldId); else if (G.screen === "workshop") showWorkshop(); }

  // ---------- progress ----------
  const best = () => store.get("best", {});
  const unlockAll = () => store.get("unlockAll", false);
  const worldRounds = w => ROUNDS.filter(r => r.world === w);
  function worldUnlocked(w) {
    if (w === 1 || unlockAll()) return true;
    const b = best(); const boss = worldRounds(w - 1).find(r => r.boss);
    return boss ? !!b[boss.id] : true;
  }
  function roundUnlocked(r) {
    if (unlockAll()) return true;
    if (!worldUnlocked(r.world)) return false;
    const list = worldRounds(r.world), idx = list.indexOf(r), b = best();
    if (r.boss) return list.filter(x => !x.boss).every(x => b[x.id]);
    return idx === 0 || !!b[list[idx - 1].id];
  }
  const modeIcon = r => r.boss ? "Boss" : r.belt_mode === "options" ? "Pick a belt" : r.belt_mode === "palette" ? (r.possible === false ? "Prove it" : "Build a belt") : "Inspect";

  // ---------- title ----------
  function showTitle() {
    G.screen = "title"; G.mode = null; stop(); hideAll(); Sound.setMood("map");
    const cast = [
      Art.keeper(G.skin, "ok", { label: "a" }),
      Art.hoarder(G.skin, "grab", "*", ".", "greedy"),
      Art.gate(G.skin, "^", "open"),
      Art.hoarder(G.skin, "happy", "*?", ".", "lazy"),
      Art.keeper(G.skin, "wait", { label: "[aeiou]", tint: "bouncer", glasses: true, clipboard: true, hat: false, barrier: false }),
    ].map((s, i) => `<svg viewBox="-130 -140 260 224" width="${i === 1 ? 210 : 170}" height="${i === 1 ? 181 : 146}" overflow="visible"><g class="puppet" style="animation-delay:${-i * .5}s">${s}</g></svg>`).join("");
    const done = Object.keys(best()).length;
    showPanel("full", `<div class="title"><div class="kicker">A PYTHON <code>re</code> ADVENTURE</div><h1 class="logo">Regex <span class="rx">Game</span> World</h1>
      <div class="tagline">Watch the belt. Call the engine's moves. Never memorise a regex again.</div>
      <div class="cast">${cast}</div>
      <div class="menu">
        <button class="big" id="tPlay">${done ? "Continue" : "Play"} · World Map</button>
        <div style="display:flex;gap:8px"><button class="big ghost" id="tShop" style="flex:1">Workshop</button><button class="big ghost" id="tArena" style="flex:1">Free Arena</button></div>
        <div style="display:flex;gap:8px"><button class="small" id="tCode" style="flex:1">{ } Code Map</button><button class="small" id="tSet" style="flex:1">Settings</button></div>
      </div>
      <div class="foot">${ROUNDS.length} rounds · 8 worlds · ${BUILDS.length} workshop builds · every answer verified against CPython ${esc(DATA.python || "3")} · keys: Space play, ←/→ step, M Code Map</div></div>`);
    $("#tPlay").onclick = () => { Sound.play("click"); showMap(); };
    $("#tShop").onclick = () => { Sound.play("click"); showWorkshop(); };
    $("#tArena").onclick = () => { Sound.play("click"); openArena(); };
    $("#tCode").onclick = () => openCodeMap("atlas");
    $("#tSet").onclick = showSettings;
  }

  // ---------- world map ----------
  const WPOS = { 1: [140, 130], 2: [420, 100], 3: [700, 140], 4: [980, 110], 5: [1010, 340], 6: [730, 380], 7: [450, 340], 8: [170, 380] };
  const WICON = { 1: ["keeper", "a"], 2: ["hoarder", "*"], 3: ["op"], 4: ["gate", "^"], 5: ["icon", "drone"], 6: ["icon", "pod"], 7: ["icon", "vault"], 8: ["icon", "lap"] };
  function worldIcon(w) {
    const [k, a] = WICON[w];
    const wrap = s => `<svg viewBox="-130 -140 260 224" width="60" height="52" overflow="visible">${s}</svg>`;
    if (k === "keeper") return wrap(Art.keeper(G.skin, "wait", { label: a }));
    if (k === "hoarder") return wrap(Art.hoarder(G.skin, "happy", a, ".", "greedy"));
    if (k === "gate") return wrap(Art.gate(G.skin, a, "wait"));
    if (k === "op") return `<svg viewBox="-80 -110 160 150" width="56" height="52" overflow="visible">${Art.operator(G.skin, 0, 2, "idle")}</svg>`;
    return Art.icon(a, G.skin, 40);
  }
  function showMap() {
    G.screen = "map"; G.mode = null; stop(); hideAll(); Sound.setMood("map");
    const b = best();
    let path = "";
    const ws = Object.keys(WORLDS).map(Number);
    for (let i = 0; i < ws.length - 1; i++) { const [x1, y1] = WPOS[ws[i]], [x2, y2] = WPOS[ws[i + 1]]; path += `M${x1} ${y1} C ${x1 + (x2 - x1) * .5} ${y1 - 60}, ${x2 - (x2 - x1) * .5} ${y2 + 60}, ${x2} ${y2} `; }
    let nodes = "";
    for (const w of ws) {
      const rs = worldRounds(w), stars = rs.reduce((a, r) => a + (b[r.id] || 0), 0), un = worldUnlocked(w);
      const boss = rs.find(r => r.boss);
      const [x, y] = WPOS[w];
      nodes += `<button class="wnode" data-w="${w}" style="left:${x}px;top:${y}px" ${un ? "" : "disabled"}><div class="wicon">${worldIcon(w)}</div><div class="wn">WORLD ${w}</div><div class="wt">${esc(WORLDS[w])}</div><div class="ws">★ ${stars}/${rs.length * 3}</div><div class="wb">${un ? (boss && b[boss.id] ? "Boss beaten ✓" : `${rs.filter(r => b[r.id]).length}/${rs.length} rounds`) : "🔒 beat the World " + (w - 1) + " boss"}</div></button>`;
    }
    showPanel("full", `<div class="mapwrap"><div class="maphead"><div><div class="kicker">THE WORLD MAP</div><h1>Regex Game World</h1></div>
      <div class="btnrow" style="margin:0"><button class="small" id="mBack">◀ Title</button><button class="small" id="mShop">Workshop</button><button class="small" id="mArena">Free Arena</button><button class="small" id="mCode">{ } Code Map</button><button class="link" id="mUnlock">${unlockAll() ? "Lock rounds again" : "Unlock all (prototype)"}</button></div></div>
      <div class="worldmap"><svg class="path" width="1200" height="500"><path d="${path}" fill="none" stroke="${G.skin === "hose" ? "#1a1410" : "#c9bdf2"}" stroke-width="8" stroke-dasharray="2 16" stroke-linecap="round"/></svg>${nodes}</div></div>`);
    $$(".wnode").forEach(n => n.onclick = () => { Sound.play("click"); showWorld(+n.dataset.w); });
    $("#mBack").onclick = showTitle; $("#mShop").onclick = showWorkshop; $("#mArena").onclick = () => openArena(); $("#mCode").onclick = () => openCodeMap("atlas");
    $("#mUnlock").onclick = () => { store.set("unlockAll", !unlockAll()); showMap(); };
  }
  function showWorld(w) {
    G.screen = "world"; G.worldId = w; G.mode = null; stop(); hideAll();
    const b = best();
    const cards = worldRounds(w).map(r => {
      const un = roundUnlocked(r), e = b[r.id] || 0, ht = heartOf(r.call, r.heart_type);
      return `<button class="card ${r.boss ? "boss" : ""}" data-id="${r.id}" ${un ? "" : "disabled"}><div class="cid">${r.id}</div><div class="ct">${esc(r.title.replace("Boss: ", ""))}</div><div class="cpat">${esc(r.pattern)}</div><div class="diff" style="font-size:13px">${"☆".repeat(r.difficulty)}</div><div class="cm">${modeIcon(r)} · <span class="hearttag ${ht}">${ht}</span></div><div class="ce">${"★".repeat(e)}<span>${"★".repeat(3 - e)}</span></div></button>`;
    }).join("");
    showPanel("full", `<div class="mapwrap"><div class="maphead"><div><div class="kicker">WORLD ${w}</div><h1>${esc(WORLDS[w])}</h1></div><div class="btnrow" style="margin:0"><button class="small" id="wBack">◀ World Map</button><button class="small" id="wCode">{ } Code Map</button></div></div>
      <p style="text-align:left">${worldBlurb(w)}</p><div class="grid">${cards}</div></div>`);
    $$(".card").forEach(c => c.onclick = () => { Sound.play("click"); openRound(ROUNDS.find(r => r.id === c.dataset.id)); });
    $("#wBack").onclick = showMap; $("#wCode").onclick = () => openCodeMap("atlas");
  }
  function worldBlurb(w) {
    return {
      1: "Tiles roll in on the belt. Toll Keepers, Badge Keepers, Bouncers and the Masked Keeper each take exactly one tile — or CRASH.",
      2: "Hoarders grab runs of tiles. When a later piece crashes, Guilt rewinds right to left and makes them spit tiles back.",
      3: "The Switch Operator tries lanes in order, and the Red Heart buys a new attempt at the next position.",
      4: "Start Gates, Doormen and Scanning Curtains consume nothing — they only open or stay shut. Black Hearts shatter at Tile #1.",
      5: "Scout Drones fly ahead and Tray Scanners peek behind, without moving the feed head.",
      6: "DNA Pods clone what they match. Clone-Linked Bridges demand an exact copy.",
      7: "Ruthless Pods seal their choices forever. Mutator Pockets switch flags for a few pieces.",
      8: "The Sweeper Cart keeps going after each win: findall, finditer, split and sub.",
    }[w];
  }

  // ---------- settings ----------
  function showSettings() {
    const back = G.screen;
    showPanel("card", `<div class="kicker">SETTINGS</div><h2>Arena settings</h2><div class="settings">
      <label>Sound effects</label><input type="range" id="sSfx" min="0" max="1" step="0.05" value="${Sound.prefs.sfx}">
      <label>Music</label><input type="range" id="sMus" min="0" max="1" step="0.05" value="${Sound.prefs.music}">
      <label>Mute everything</label><input type="checkbox" id="sMute" ${Sound.prefs.muted ? "checked" : ""}>
      <label>Style</label><select id="sSkin"><option value="palace">Palace (pastel)</option><option value="hose">Rubber-hose (1930s)</option></select>
      <label>Belt speed</label><select id="sSpeed"><option value="0.5">0.5x</option><option value="1">1x</option><option value="2">2x</option><option value="4">4x</option></select>
      <label>Reduce motion</label><input type="checkbox" id="sReduce" ${G.reduce ? "checked" : ""}>
      <label>Unlock all rounds</label><input type="checkbox" id="sUnlock" ${unlockAll() ? "checked" : ""}>
      <label>Progress</label><button class="small" id="sReset">Reset all progress</button></div>
      <div class="btnrow"><button class="big" id="sDone">Done</button></div>`);
    $("#sSkin").value = G.skin; $("#sSpeed").value = String(G.speed);
    $("#sSfx").oninput = e => { Sound.init(); Sound.set("sfx", +e.target.value); Sound.play("pass"); };
    $("#sMus").oninput = e => { Sound.init(); Sound.set("music", +e.target.value); Sound.startMusic(); };
    $("#sMute").onchange = e => { Sound.set("muted", e.target.checked); drawSoundBtn(); };
    $("#sSkin").onchange = e => { G.skin = e.target.value; store.set("skin", G.skin); applySkin(); showSettings(); };
    $("#sSpeed").onchange = e => { G.speed = +e.target.value; store.set("speed", G.speed); $("#speedSel").value = String(G.speed); };
    $("#sReduce").onchange = e => { G.reduce = e.target.checked; store.set("reduce", G.reduce); document.body.classList.toggle("reduce", G.reduce); };
    $("#sUnlock").onchange = e => store.set("unlockAll", e.target.checked);
    $("#sReset").onclick = () => { if (confirmReset()) { for (const k of Object.keys(localStorage)) if (k.startsWith("rgw2:best") || k.startsWith("rgw2:found") || k.startsWith("rgw2:build")) localStorage.removeItem(k); toast("Progress reset", "info"); } };
    $("#sDone").onclick = () => { if (back === "title") showTitle(); else if (back === "map") showMap(); else if (back === "world") showWorld(G.worldId); else if (back === "workshop") showWorkshop(); else $("#panel").hidden = true; };
  }
  let resetArmed = false;
  function confirmReset() { if (resetArmed) { resetArmed = false; return true; } resetArmed = true; toast("Press Reset again to confirm", "bad", 2000); setTimeout(() => (resetArmed = false), 2500); return false; }

  // ======================================================================
  // ROUNDS
  // ======================================================================
  function openRound(r) {
    G.mode = "round"; G.round = r; G.screen = "brief"; stop(); hideAll(); Sound.setMood("run");
    setProgram(r.pattern, r.flags);
    G.maxStamps = (r.stamps.black || 0) + (r.stamps.red || 0); G.stamps = G.maxStamps; G.combo = 0; G.bestCombo = 0; drawCombo();
    G.belt = r.belt_mode === "fixed" ? r.string : ""; G.picked = null; G.outcome = null;
    buildStage(); prepareRun(G.belt); render(false);
    const beltRepr = r.belt_mode === "fixed" ? pyStr(r.string) : "belt";
    const goal = r.belt_mode === "fixed" ? "Watch the belt run, make the calls when it pauses, then say what the call returns." : r.goal;
    const ht = heartOf(r.call, r.heart_type);
    showPanel("card", `<div class="kicker">${r.boss ? "BOSS · " : ""}World ${r.world} · Round ${r.id} · ${modeIcon(r)}</div><h2>${esc(r.title.replace("Boss: ", ""))}</h2>
      <div class="diff">${"☆".repeat(r.difficulty)}</div><code class="brief-call">${esc(callCode(r.call, r.pattern, beltRepr, r.flags, r.repl))}</code><p>${esc(goal)}</p>
      <p style="font-size:14px"><span class="hearttag ${ht}">${ht} heart</span> · Live Inspection: <b>${r.inspection}</b> · You have ${G.maxStamps} Inspector Stamp${G.maxStamps > 1 ? "s" : ""}. A wrong call costs one.</p>
      <div class="btnrow"><button class="small" id="bBack">◀ World ${r.world}</button><button class="small" id="bCode">{ } Code Map</button><button class="big" id="bGo">${r.belt_mode === "fixed" ? "Start the belt" : "Load the belt"}</button></div>`);
    $("#bBack").onclick = () => showWorld(r.world);
    $("#bCode").onclick = () => openCodeMap("arena");
    $("#bGo").onclick = () => { Sound.play("click"); $("#panel").hidden = true; r.belt_mode === "fixed" ? startRun() : showLoader(); };
  }

  function showLoader() {
    G.screen = "load"; const r = G.round; hideAll();
    const D = $("#dock"); D.innerHTML = ""; D.hidden = false; $("#narr").hidden = true;
    if (r.belt_mode === "options") {
      D.appendChild(el("div", "col", `<label>GOAL</label><div style="font-weight:800;max-width:260px">${esc(r.goal)}</div>`));
      const row = el("div", "opts");
      r.belt_options.forEach(o => {
        const b = el("button", "opt", `<div class="mini">${[...o.belt].map(c => `<span class="mc">${Art.crate(G.skin, c)}</span>`).join("")}</div><code>${esc(pyStr(o.belt))}</code>`);
        b.onclick = () => { Sound.play("click"); G.belt = o.belt; G.picked = o; D.hidden = true; startRun(); };
        b.onmouseenter = () => { prepareRun(o.belt, { noCalls: true }); render(false); };
        row.appendChild(b);
      });
      D.appendChild(row);
    } else {
      const found = store.get("found:" + r.id, []);
      const left = el("div", "col", `<label>GOAL</label><div style="font-weight:800;max-width:250px;font-size:14px">${esc(r.goal)}</div>${r.possible !== false ? `<div style="font-size:12px;color:var(--soft);font-weight:800">Winning belts found: ${found.length} of ${r.winning_belts.length}</div>` : ""}`);
      const prev = el("div", "bprev");
      const pal = el("div", "pal");
      const draw = () => {
        prev.innerHTML = G.belt.length ? [...G.belt].map(c => `<span class="mc lg">${Art.crate(G.skin, c)}</span>`).join("") : `<span style="color:var(--soft);font-weight:700">Empty belt — tap tiles (up to ${r.max_length})</span>`;
        prepareRun(G.belt, { noCalls: true }); render(false);
      };
      r.palette.forEach(t => {
        const b = el("button", "pt", `<span class="mc lg">${Art.crate(G.skin, t)}</span>`);
        b.title = t === "\n" ? "newline" : t === " " ? "space" : t;
        b.onclick = () => { if ([...G.belt].length < r.max_length) { G.belt += t; Sound.play("take"); draw(); } };
        pal.appendChild(b);
      });
      const ctl = el("div", "col");
      const r1 = el("div", "", ""); r1.style.display = "flex"; r1.style.gap = "6px";
      const undo = el("button", "small", "Undo"); undo.onclick = () => { G.belt = [...G.belt].slice(0, -1).join(""); draw(); };
      const clr = el("button", "small", "Clear"); clr.onclick = () => { G.belt = ""; draw(); };
      r1.append(undo, clr);
      const r2 = el("div", ""); r2.style.display = "flex"; r2.style.gap = "6px";
      const go = el("button", "big", "Run belt"); go.onclick = () => { Sound.play("click"); D.hidden = true; startRun(); };
      r2.append(go);
      if (r.possible === false || /prove no belt/.test(r.goal)) { const imp = el("button", "big alt", "Impossible!"); imp.onclick = () => claimImpossible(); r2.append(imp); }
      ctl.append(r1, r2);
      D.append(left, prev, pal, ctl);
      draw();
    }
  }
  function claimImpossible() {
    const r = G.round;
    if (r.possible !== false) { Sound.play("wrong"); loseStamp("A winning belt does exist. Keep building!"); return; }
    $("#dock").hidden = true; $("#narr").hidden = false;
    G.screen = "culprit";
    Sound.play("right");
    showCall({ kind: "culprit", prompt: "Right: no belt can win. Now tap the piece responsible.", options: [], tapPieces: true }, -1);
  }
  function culpritNode(r) {
    const c = r.culprit || "";
    const cands = G.prog.nodes.filter(nd => nd.t !== "seq" && nd.token && c.includes(nd.token)).sort((a, b) => b.token.length - a.token.length);
    if (/lane/i.test(c)) { const alt = G.prog.nodes.find(nd => nd.t === "alt"); if (alt) return alt.id; }
    return cands.length ? cands[0].id : null;
  }
  function answerCulprit(id) {
    const r = G.round;
    $$(".tappable").forEach(p => p.classList.remove("tappable"));
    $("#call").hidden = true; G.pendingCall = null;
    const want = culpritNode(r);
    if (id === want) { Sound.play("right"); G.outcome = { ok: true, msg: `Proven: no belt can win. ${r.lesson}` }; showReport(); }
    else { Sound.play("wrong"); if (!loseStamp(`Not quite: the culprit is ${r.culprit}.`)) return; G.outcome = { ok: true, msg: `Proven, with help. ${r.lesson}` }; showReport(); }
  }

  function startRun() {
    G.screen = "run"; hideAll();
    if (G.mode === "round") Sound.setMood("run");
    prepareRun(G.belt); render(false);
    $("#controls").hidden = false;
    setTimeout(play, 250);
  }

  function finish() {
    stop();
    if (G.screen !== "run") return;
    if (G.mode === "arena") { const v = G.res; toast(v.error ? v.error.message : "Result: " + resultRepr(v), "info", 4000); return; }
    if (G.mode === "build") { buildFinished(); return; }
    const r = G.round;
    if (r.belt_mode === "fixed") { G.outcome = { ok: true, msg: r.lesson }; showReport(); return; }
    const won = r.belt_mode === "options" ? G.picked.wins : r.winning_belts.includes(G.belt);
    if (won) {
      if (r.belt_mode === "palette") { const f = new Set(store.get("found:" + r.id, [])); f.add(G.belt); store.set("found:" + r.id, [...f]); }
      G.outcome = { ok: true, msg: r.lesson, belt: G.belt };
      showReport();
    } else {
      Sound.play("wrong");
      if (!loseStamp("That belt misses the goal. Try another one.")) return;
      setTimeout(() => { if (r.belt_mode === "options") G.belt = ""; showLoader(); }, 1600);
    }
  }
  function resultRepr(res) {
    if (res.call === "finditer") return Engine.pyrepr(res.value.map(mo => Engine.tuple([Engine.tuple(mo.span), Engine.tuple(mo.groups)])));
    return Engine.pyrepr(res.value);
  }

  function showReport() {
    G.screen = "report"; stop(); hideAll();
    const r = G.round;
    const stars = G.outcome.ok ? Math.max(1, G.stamps) : 0;
    let extra = "";
    if (G.outcome.ok) {
      const b = best(); b[r.id] = Math.max(b[r.id] || 0, stars); store.set("best", b);
      if (r.belt_mode === "palette" && r.possible !== false) {
        const f = store.get("found:" + r.id, []);
        extra = `<p><b>Winning belts found: ${f.length} of ${r.winning_belts.length}</b>${[...G.belt].length === [...r.shortest_winners[0]].length ? " · Shortest belt!" : ""}</p>`;
      }
      if (r.belt_mode === "fixed") extra += `<p style="font-size:14px">Python says: <code>${esc(callCode(r.call, r.pattern, pyStr(r.string), r.flags, r.repl))}</code> → <code>${esc(r.answer)}</code></p>`;
      if (G.bestCombo >= 3) extra += `<p style="font-size:14px">Best combo: ×${G.bestCombo}</p>`;
    }
    showPanel("card", `<div class="kicker">${G.outcome.ok ? "INSPECTION REPORT" : "INSPECTION FAILED"}</div>
      <div class="stars">${G.outcome.ok ? "★".repeat(stars) + `<span>${"★".repeat(3 - stars)}</span>` : "✗"}</div><p>${esc(G.outcome.msg)}</p>${extra}<div class="btnrow" id="repBtns"></div>`);
    if (G.outcome.ok && r.boss) { setTimeout(() => { confetti(640, 200); confetti(400, 260); confetti(880, 260); sparkles(640, 180); }, 200); toast(`Boss defeated! World ${r.world} cleared`, "good", 3000); }
    if (G.outcome.ok) { Sound.play("fanfare"); for (let i = 0; i < stars; i++) setTimeout(() => Sound.play("star", i), 300 + i * 200); } else Sound.play("lose");
    const row = $("#repBtns");
    const again = el("button", "small", "Retry"); again.onclick = () => openRound(r);
    const watch = el("button", "small", "Watch replay"); watch.onclick = () => { $("#panel").hidden = true; G.screen = "run"; prepareRun(G.belt, { noCalls: true }); render(false); $("#controls").hidden = false; play(); };
    const map = el("button", "small", `World ${r.world}`); map.onclick = () => showWorld(r.world);
    const code = el("button", "small", "{ } Code Map"); code.onclick = () => openCodeMap("arena");
    row.append(again, watch, map, code);
    const list = ROUNDS, idx = list.indexOf(r);
    const nxt = list[idx + 1];
    if (G.outcome.ok && nxt && roundUnlocked(nxt)) { const nx = el("button", "big", nxt.world !== r.world ? `World ${nxt.world} ▶` : "Next round ▶"); nx.onclick = () => openRound(nxt); row.append(nx); }
  }

  // ======================================================================
  // WORKSHOP (build levels)
  // ======================================================================
  function showWorkshop() {
    G.screen = "workshop"; G.mode = null; stop(); hideAll(); Sound.setMood("map");
    const b = store.get("build", {});
    const cards = BUILDS.map(x => `<button class="card" data-id="${x.id}"><div class="cid">${x.id}</div><div class="ct">${esc(x.title)}</div><div class="cpat">re.${x.call}</div><div class="diff" style="font-size:13px">${"☆".repeat(x.difficulty)}</div><div class="cm">${x.accept ? `${x.accept.length} accept · ${x.reject.length} reject` : "target output"}</div><div class="ce">${"★".repeat(b[x.id] || 0)}<span>${"★".repeat(3 - (b[x.id] || 0))}</span></div></button>`).join("");
    showPanel("full", `<div class="mapwrap"><div class="maphead"><div><div class="kicker">THE WORKSHOP</div><h1>Build the pattern</h1></div><div class="btnrow" style="margin:0"><button class="small" id="wsBack">◀ World Map</button><button class="small" id="wsCode">{ } Code Map</button></div></div>
      <p style="text-align:left">Now you write the regex. Type a pattern and watch its characters appear on the track as you type; the test bench checks it against every string with the real engine.</p><div class="grid">${cards}</div></div>`);
    $$(".card").forEach(c => c.onclick = () => { Sound.play("click"); openBuild(BUILDS.find(x => x.id === c.dataset.id)); });
    $("#wsBack").onclick = showMap; $("#wsCode").onclick = () => openCodeMap("atlas");
  }
  const BUILD_CHIPS = ["\\d", "\\w", "\\s", ".", "[ ]", "[^ ]", "-", "*", "+", "?", "*?", "{n}", "{m,}", "( )", "(?: )", "|", "\\1", "^", "$", "\\b", "(?= )", "(?! )", "(?<= )"];
  function buildTests(bl) {
    if (bl.accept) return [...bl.accept.map(s => ({ s, want: true })), ...bl.reject.map(s => ({ s, want: false }))];
    return [{ s: bl.string, target: bl.target }];
  }
  function openBuild(bl) {
    G.mode = "build"; G.build = { ...bl, pattern: store.get("draft:" + bl.id, ""), results: null, revealed: false }; G.screen = "build"; stop(); hideAll(); Sound.setMood("run");
    G.maxStamps = 3; G.stamps = 3; G.combo = 0;
    const tests = buildTests(bl);
    G.belt = tests[0].s;
    const D = $("#dock"); D.hidden = false; $("#narr").hidden = true;
    D.innerHTML = `<div class="col" style="width:250px"><label>${esc(bl.id)} · ${esc(bl.title.toUpperCase())}</label><div style="font-size:13px;font-weight:800">${bl.accept ? `re.${bl.call} must accept ${bl.accept.map(pyStr).join(", ")} and reject ${bl.reject.map(pyStr).join(", ")}` : `re.${bl.call} on ${pyStr(bl.string)} must return ${esc(bl.target)}`}</div><div style="font-size:11px;color:var(--soft)">Suggested pieces: ${esc(bl.allowed_pieces)}${bl.flags && bl.flags.length ? " · flags " + bl.flags.join("|") : ""}</div></div>
      <div class="col grow"><label>YOUR PATTERN</label><input type="text" id="bIn" spellcheck="false" autocomplete="off" placeholder="type a regex…"><div class="err" id="bErr"></div><div class="chips" id="bChips"></div></div>
      <div class="col"><button class="big" id="bTest">Test</button><div style="display:flex;gap:6px"><button class="small" id="bHint">Show answer</button><button class="small" id="bBackW">◀</button></div></div>`;
    const inp = $("#bIn");
    inp.value = G.build.pattern;
    BUILD_CHIPS.forEach(c => { const b = el("button", "chip", esc(c)); b.onclick = () => insertChip(inp, c); $("#bChips").appendChild(b); });
    inp.oninput = () => { Sound.play("typing"); G.build.pattern = inp.value; store.set("draft:" + bl.id, inp.value); livePreview(); };
    inp.onkeydown = e => { if (e.key === "Enter") runBuildTests(); e.stopPropagation(); };
    $("#bTest").onclick = runBuildTests;
    $("#bHint").onclick = () => { G.build.revealed = true; inp.value = bl.reference; G.build.pattern = bl.reference; livePreview(); toast("Answer revealed: completing now earns 1 ★ at most.", "info", 2600); };
    $("#bBackW").onclick = showWorkshop;
    drawPlaque(); drawHud();
    livePreview();
    setTimeout(() => inp.focus(), 50);
  }
  function insertChip(inp, c) {
    const s = inp.selectionStart ?? inp.value.length, e = inp.selectionEnd ?? s;
    let text = c, caret;
    if (c.includes(" ") && /[()[\]]/.test(c)) { const sel = inp.value.slice(s, e); text = c.replace(" ", sel); caret = s + c.indexOf(" ") + sel.length; }
    else if (c === "{n}") { text = "{2}"; caret = s + 2; } else if (c === "{m,}") { text = "{1,}"; caret = s + 2; }
    inp.value = inp.value.slice(0, s) + text + inp.value.slice(e);
    inp.focus(); const p = caret ?? s + text.length; inp.setSelectionRange(p, p);
    inp.dispatchEvent(new Event("input"));
  }
  function livePreview() {
    const bl = G.build, inp = $("#bIn");
    const p = bl.pattern;
    $("#bErr").textContent = "";
    inp.classList.remove("bad");
    if (!p) { G.prog = null; $("#pieces").innerHTML = ""; $("#frames").innerHTML = ""; $("#tiles").innerHTML = ""; $("#blueprint").innerHTML = `<div class="bk">BLUEPRINT</div><div class="code"><span class="str">type a pattern below</span></div>`; $("#side").hidden = true; return; }
    try { setProgram(p, bl.flags || []); }
    catch (e) { $("#bErr").textContent = "re.error: " + e.message; inp.classList.add("bad"); return; }
    buildStage(); prepareRun(G.belt, { noCalls: true }); render(false);
  }
  function runBuildTests() {
    const bl = G.build;
    if (!G.prog || !bl.pattern) { toast("Type a pattern first", "bad"); return; }
    const tests = buildTests(bl);
    const results = tests.map(t => {
      const res = Engine.run(G.prog, t.s, bl.call, { trace: false });
      if (res.error) return { label: pyStr(t.s), ok: false, got: "error", s: t.s };
      if (t.target !== undefined) { const got = resultRepr(res); return { label: pyStr(t.s), ok: got === t.target, got, s: t.s }; }
      const matched = !!res.value;
      return { label: pyStr(t.s), ok: matched === t.want, got: matched ? "match" : "None", s: t.s, want: t.want };
    });
    bl.results = results;
    const allOk = results.every(r => r.ok);
    const showS = (results.find(r => !r.ok) || results[0]).s;
    G.belt = showS;
    if (allOk) { Sound.play("right"); toast("✓ Every test passes! Watch it run…", "good", 2000); }
    else { Sound.play("wrong"); G.stamps = Math.max(0, G.stamps - 1); drawHud(); toast(`✗ ${results.filter(r => !r.ok).length} test${results.filter(r => !r.ok).length > 1 ? "s" : ""} failed — watch ${pyStr(showS)} to see why.`, "bad", 2600); }
    bl.allOk = allOk;
    $("#dock").hidden = true;
    G.screen = "run"; prepareRun(showS, { noCalls: true }); render(false); renderSide();
    $("#controls").hidden = false; $("#narr").hidden = false;
    setTimeout(play, 300);
  }
  function buildFinished() {
    const bl = G.build;
    if (bl.allOk) {
      const stars = bl.revealed ? 1 : Math.max(1, G.stamps);
      const b = store.get("build", {}); b[bl.id] = Math.max(b[bl.id] || 0, stars); store.set("build", b);
      G.screen = "report"; hideAll();
      showPanel("card", `<div class="kicker">WORKSHOP REPORT</div><div class="stars">${"★".repeat(stars)}<span>${"★".repeat(3 - stars)}</span></div><p>Your pattern <code>${esc(bl.pattern)}</code> passes every test.</p><p style="font-size:14px">Reference answer: <code>${esc(bl.reference)}</code></p><div class="btnrow"><button class="small" id="brAgain">Edit again</button><button class="small" id="brShop">Workshop</button></div>`);
      Sound.play("fanfare");
      $("#brAgain").onclick = () => openBuild(BUILDS.find(x => x.id === bl.id));
      $("#brShop").onclick = showWorkshop;
      const i = BUILDS.findIndex(x => x.id === bl.id);
      if (BUILDS[i + 1]) { const nx = el("button", "big", "Next build ▶"); nx.onclick = () => openBuild(BUILDS[i + 1]); $(".btnrow:last-child").append(nx); }
    } else {
      setTimeout(() => { G.screen = "build"; $("#controls").hidden = true; $("#dock").hidden = false; $("#narr").hidden = true; $("#bIn").focus(); }, 1200);
    }
  }

  // ======================================================================
  // FREE ARENA (sandbox)
  // ======================================================================
  function openArena(preset) {
    const saved = store.get("arena", { pattern: "(\\w+)@(\\w+)", string: "me@site", call: "search", flags: [], repl: "\\2 at \\1", inspect: false });
    G.arena = { ...saved, ...(preset || {}) };
    G.mode = "arena"; G.screen = "arena"; stop(); hideAll(); Sound.setMood("run");
    G.maxStamps = 0; G.stamps = 0;
    const a = G.arena;
    const D = $("#dock"); D.hidden = false; $("#narr").hidden = true;
    D.innerHTML = `<div class="col grow"><label>PATTERN</label><input type="text" id="aPat" spellcheck="false" autocomplete="off"><div class="err" id="aErr"></div></div>
      <div class="col grow"><label>BELT (string · \\n \\t escapes allowed)</label><input type="text" id="aStr" spellcheck="false" autocomplete="off"><div class="flags"><label><input type="checkbox" data-f="re.I"> re.I</label><label><input type="checkbox" data-f="re.M"> re.M</label><label><input type="checkbox" data-f="re.S"> re.S</label><label style="margin-left:6px"><input type="checkbox" id="aIns"> Inspector calls</label></div></div>
      <div class="col" style="width:150px"><label>CALL</label><select id="aCall">${["search", "match", "fullmatch", "findall", "finditer", "split", "sub"].map(c => `<option>${c}</option>`).join("")}</select><input type="text" id="aRepl" placeholder="repl" spellcheck="false"></div>
      <div class="col"><button class="big" id="aRun">Run ▶</button><div style="display:flex;gap:6px"><button class="small" id="aShare" title="Copy a link to this arena">Link</button><button class="small" id="aBack">◀</button></div></div>`;
    $("#aPat").value = a.pattern; $("#aStr").value = escapeBelt(a.string); $("#aCall").value = a.call; $("#aRepl").value = a.repl || ""; $("#aIns").checked = !!a.inspect;
    $$("#dock [data-f]").forEach(c => { c.checked = a.flags.includes(c.dataset.f); });
    const read = () => {
      a.pattern = $("#aPat").value; a.string = unescapeBelt($("#aStr").value); a.call = $("#aCall").value; a.repl = $("#aRepl").value; a.inspect = $("#aIns").checked;
      a.flags = $$("#dock [data-f]").filter(c => c.checked).map(c => c.dataset.f);
      $("#aRepl").hidden = a.call !== "sub";
      store.set("arena", a);
    };
    const preview = () => {
      read(); $("#aErr").textContent = ""; $("#aPat").classList.remove("bad");
      try { setProgram(a.pattern, a.flags); } catch (e) { $("#aErr").textContent = "re.error: " + e.message; $("#aPat").classList.add("bad"); return; }
      G.belt = a.string; buildStage(); prepareRun(a.string, { noCalls: true }); render(false);
    };
    for (const id of ["#aPat", "#aStr", "#aRepl"]) { $(id).oninput = () => { Sound.play("typing"); preview(); }; $(id).onkeydown = e => { e.stopPropagation(); if (e.key === "Enter") $("#aRun").click(); }; }
    $("#aCall").onchange = preview; $$("#dock input[type=checkbox]").forEach(c => c.onchange = preview);
    $("#aRun").onclick = () => {
      preview(); if (!G.prog) return;
      const res = Engine.run(G.prog, a.string, a.call, { repl: a.repl, trace: false });
      if (res.error) { $("#aErr").textContent = res.error.message; return; }
      $("#dock").hidden = true; G.screen = "run"; prepareRun(a.string); render(false); $("#controls").hidden = false; $("#narr").hidden = false;
      const back = el("button", "small", "Edit"); back.id = "aEdit"; back.onclick = () => openArena(); $("#aEdit") && $("#aEdit").remove(); $("#controls").appendChild(back);
      setTimeout(play, 250);
    };
    $("#aShare").onclick = () => {
      read();
      const hash = "#arena=" + btoa(unescape(encodeURIComponent(JSON.stringify({ p: a.pattern, s: a.string, c: a.call, f: a.flags, r: a.repl }))));
      const url = location.href.split("#")[0] + hash;
      try { navigator.clipboard.writeText(url); toast("Link copied", "good"); } catch { toast(url, "info", 5000); }
      history.replaceState(null, "", hash);
    };
    $("#aBack").onclick = showTitle;
    drawPlaque();
    preview();
  }

  // ======================================================================
  // CODE MAP (always available: button, blueprint bar, key M)
  // ======================================================================
  function openCodeMap(tab, focusId) {
    const cm = $("#codemap");
    if (!cm.classList.contains("open")) { G.wasPlaying = G.playing; stop(); }
    G.cmTab = tab || (G.prog ? "arena" : "atlas");
    if (G.cmTab === "arena" && !G.prog) G.cmTab = "atlas";
    G.cmPin = focusId ?? null;
    cm.classList.add("open"); cm.setAttribute("aria-hidden", "false");
    renderCodeMap();
    Sound.play("click");
    if (focusId != null) { const row = cm.querySelector(`.cm-node[data-node="${focusId}"]`); if (row) { row.scrollIntoView({ block: "center" }); row.classList.add("pin"); highlightNode(focusId, true); } }
  }
  function closeCodeMap() {
    const cm = $("#codemap"); if (!cm.classList.contains("open")) return;
    cm.classList.remove("open"); cm.setAttribute("aria-hidden", "true");
    $$(".hl").forEach(e => e.classList.remove("hl"));
    if (G.wasPlaying && G.screen === "run" && !G.pendingCall) play();
  }
  function toggleCodeMap() { $("#codemap").classList.contains("open") ? closeCodeMap() : openCodeMap(); }
  function cmHover(id, on) { const row = $(`#codemap.open .cm-node[data-node="${id}"]`); if (row) row.classList.toggle("pin", on); }

  function miniFor(nd) {
    if (Layout.isSprite(nd)) return `<svg viewBox="-130 -140 260 224" width="40" height="36">${Layout.spriteSVG(G.skin, nd, "idle")}</svg>`;
    if (nd.t === "alt") return `<svg viewBox="-80 -110 160 150" width="38" height="36">${Art.operator(G.skin, 0, nd.lanes.length, "idle")}</svg>`;
    if (Layout.isFrame(nd)) return Art.icon(Layout.frameIcon(nd), G.skin, 28);
    return "";
  }
  function renderCodeMap() {
    const cm = $("#codemap");
    const tabs = [["arena", "This arena"], ["atlas", "Syntax Atlas"], ["calls", "Calls & Hearts"]];
    cm.innerHTML = `<div class="cm-head">${Art.icon("fork", G.skin, 26)}<h3>Code Map</h3><button class="small" id="cmClose">Close ✕</button></div>
      <div class="cm-tabs">${tabs.map(([k, l]) => `<button data-tab="${k}" class="${G.cmTab === k ? "on" : ""}" ${k === "arena" && !G.prog ? "disabled" : ""}>${l}</button>`).join("")}</div><div class="cm-body" id="cmBody"></div>`;
    $("#cmClose").onclick = closeCodeMap;
    cm.querySelectorAll("[data-tab]").forEach(b => b.onclick = () => { G.cmTab = b.dataset.tab; renderCodeMap(); });
    const body = $("#cmBody");
    if (G.cmTab === "arena" && G.prog) body.innerHTML = cmArena();
    else if (G.cmTab === "calls") body.innerHTML = cmCalls();
    else body.innerHTML = cmAtlas();
    if (G.cmTab === "arena") {
      wireTokens(body);
      body.querySelectorAll(".cm-node").forEach(r => {
        const id = +r.dataset.node;
        r.onmouseenter = () => highlightNode(id, true);
        r.onmouseleave = () => { if (G.cmPin !== id) highlightNode(id, false); };
        r.onclick = () => { if (G.cmPin != null) highlightNode(G.cmPin, false); body.querySelectorAll(".cm-node.pin").forEach(x => x.classList.remove("pin")); G.cmPin = G.cmPin === id ? null : id; if (G.cmPin != null) { highlightNode(id, true); r.classList.add("pin"); } };
      });
      updateCodeMapLive();
    }
    if (G.cmTab === "atlas") {
      const s = $("#cmSearch");
      s.oninput = () => { const q = s.value.toLowerCase(); body.querySelectorAll(".atlas-row").forEach(r => r.hidden = q && !r.textContent.toLowerCase().includes(q)); body.querySelectorAll(".atlas-world").forEach(h => { let n = h.nextElementSibling, any = false; while (n && n.classList.contains("atlas-row")) { any = any || !n.hidden; n = n.nextElementSibling; } h.hidden = !any; }); };
      s.onkeydown = e => e.stopPropagation();
      body.querySelectorAll(".try").forEach(b => b.onclick = () => { const e = Codex.ATLAS[+b.dataset.i]; closeCodeMap(); openArena({ pattern: e[4], string: e[5], call: e[6], flags: [], repl: e[6] === "sub" ? "\\2 at \\1" : "" }); });
    }
  }
  function cmArena() {
    const ci = currentCallInfo();
    const nodes = [];
    const walk = nd => { if (nd.t !== "seq" || !nd.items.length) nodes.push(nd); if (!(nd.t === "rep" && nd.child.t === "leaf")) for (const c of Engine.children(nd)) walk(c); };
    walk(G.prog.root);
    const depthOf = nd => { let d = 0, p = nd.parent; while (p != null) { if (G.prog.byId[p].t !== "seq") d++; p = G.prog.byId[p].parent; } return d; };
    const beltRepr = ci ? pyStr(ci.belt) : "''";
    return `<div class="cm-code"><span class="fn">re.${ci.call}(r"</span>${tokenHTML(G.prog)}<span class="fn">", ${esc(beltRepr)}${ci.flags && ci.flags.length ? ", " + ci.flags.join(" | ") : ""}${ci.call === "sub" ? `, repl=${esc(pyStr(ci.repl || ""))}` : ""})</span></div>
      <div class="cm-sub">THE MAP · hover a row to find its character on the track</div>
      ${nodes.map(nd => `<div class="cm-node" data-node="${nd.id}" style="margin-left:${depthOf(nd) * 16}px"><div class="mini-sprite">${miniFor(nd)}</div><div class="nm"><code>${esc(nd.token || "(empty)")}</code>${esc(cap(nd.name.replace(/^the /, "")))}<span class="live" data-live="${nd.id}"></span></div><div class="ds">${esc(Codex.describe(nd))}</div></div>`).join("")}
      <div class="cm-sub">LIVE STATE</div><div class="cm-state" id="cmState"></div>
      ${G.mode === "round" ? `<div class="cm-sub">LESSON (shown after the round)</div><div class="ds" style="font-size:13px;color:var(--soft)">${G.screen === "report" ? esc(G.round.lesson) : "Finish the round to reveal it."}</div>` : ""}`;
  }
  function updateCodeMapLive() {
    const st = G.steps[G.k]; const box = $("#cmState");
    if (!st || !box) return;
    const tiles = [...G.belt];
    const live = {};
    st.holders.forEach(h => { if (typeof h === "number") live[h] = (live[h] || 0) + 1; });
    $$("#codemap [data-live]").forEach(s => {
      const id = +s.dataset.live, nd = G.prog.byId[id];
      let t = "";
      if (live[id]) t = `holds ${live[id]}`;
      if (nd.t === "group" && st.caps[nd.idx]) t = "clone " + pyStr(tiles.slice(st.caps[nd.idx][0], st.caps[nd.idx][1]).join(""));
      if (nd.t === "alt" && st.lane[id] >= 0) t = `lane ${st.lane[id] + 1}`;
      if (nd.t === "rep" && nd.child.t !== "leaf" && st.lap[id]) t = `lap ${st.lap[id]}`;
      if (st.piece === id) t = (t ? t + " · " : "") + st.type;
      s.textContent = t ? "● " + t : "";
    });
    const tray = tiles.slice(0, st.start).join("");
    let rows = `<b>Step</b><span>${G.k + 1} / ${G.steps.length} · <code>${st.type}</code></span><b>Attempt from</b><code>position ${st.start}</code><b>Feed head</b><code>position ${st.feed}</code><b>Tray</b><code>${esc(pyStr(tray))}</code><b>Left on belt</b><code>${esc(pyStr(tiles.slice(st.feed).join("")))}</code>`;
    for (let g = 1; g <= G.prog.ngroups; g++) { const c = st.caps[g]; rows += `<b>group(${g})</b><code>${c ? esc(pyStr(tiles.slice(c[0], c[1]).join(""))) : "None"}</code>`; }
    if (st.rack.length) rows += `<b>Collected</b><code>${esc(st.rack.join(", "))}</code>`;
    if (G.res && G.k === G.steps.length - 1 && G.res.value !== undefined) rows += `<b>Result</b><code>${esc(resultRepr(G.res))}</code>`;
    box.innerHTML = rows;
  }
  function cmAtlas() {
    const reached = Math.max(1, ...Object.keys(WORLDS).map(Number).filter(worldUnlocked));
    let o = `<input class="cm-search" id="cmSearch" placeholder="Search syntax, characters, calls…">`;
    for (const w of Object.keys(WORLDS).map(Number)) {
      o += `<div class="atlas-world">WORLD ${w} · ${esc(WORLDS[w]).toUpperCase()}</div>`;
      Codex.ATLAS.forEach((e, i) => {
        if (e[2] !== w) return;
        let ex = "";
        try {
          const res = Engine.run(e[4], e[5], e[6], { trace: false, repl: e[6] === "sub" ? "\\2 at \\1" : undefined });
          ex = `${callCode(e[6], e[4], pyStr(e[5]), [], e[6] === "sub" ? "\\2 at \\1" : undefined)} → ${e[6] === "search" || e[6] === "match" || e[6] === "fullmatch" ? (res.value ? pyStr(res.value.text) : "None") : resultRepr(res)}`;
        } catch { ex = ""; }
        o += `<div class="atlas-row ${w > reached ? "locked" : ""}"><code>${esc(e[0])}</code><div><div class="an">${esc(e[1])}${w > reached ? " · <small>ahead</small>" : ""}<button class="try" data-i="${i}">try ▶</button></div><div class="ad">${esc(e[3])}</div><div class="ex">${esc(ex)}</div></div></div>`;
      });
    }
    return o;
  }
  function cmCalls() {
    const rows = [
      ["re.search", "Red Heart", "Tries position 0, 1, 2… When an attempt fails, the Red Heart pays the front tile into the tray. First win anywhere."],
      ["re.match", "Black Heart", "Only Tile #1. If every choice fails there, the Black Heart shatters → None."],
      ["re.fullmatch", "Black Heart + Total Clear", "Tile #1 only, and the belt must end empty."],
      ["re.findall", "Sweeper Cart", "Sweeps the whole belt; returns strings, or clones (tuples with 2+ pods)."],
      ["re.finditer", "Exit Chests", "Like findall but yields match objects."],
      ["re.split", "Cut Zones", "Cuts at every win; pods add the cut tiles."],
      ["re.sub", "Welding", "Replaces every win; \\1 \\g<name> weld clones."],
      [".group() / .group(n)", "Victory Loot Chest", "The whole win, or one pod's clone."],
      [".groups()", "All pods", "A tuple of every pod's clone (None if a pod never ran)."],
      [".span()", "Chest stamp", "(start, end) positions of the win on the belt."],
      ["Guilt", "Backtracking", "On a crash, rewind right to left to the newest piece with a choice left: a Hoarder that can spit, a lane not yet tried."],
      ["Inspector Stamps", "Your lives", "3 per round; a wrong call costs one. Stamps left become your ★."],
    ];
    return `<div class="cm-sub">CALLS, HEARTS AND RESULTS</div>` + rows.map(r => `<div class="atlas-row"><code>${esc(r[0])}</code><div><div class="an">${esc(r[1])}</div><div class="ad">${esc(r[2])}</div></div></div>`).join("") +
      `<div class="cm-sub">KEYS</div><div class="ad">Space play/pause · ← → step · M Code Map · 1–9 pick a call · Esc close</div>`;
  }

  // ======================================================================
  // WIRING
  // ======================================================================
  function drawSoundBtn() { $("#soundBtn").textContent = Sound.prefs.muted ? "✕♪" : "♪"; $("#soundBtn").classList.toggle("on", !Sound.prefs.muted); }
  window.addEventListener("resize", fit);
  window.addEventListener("orientationchange", () => setTimeout(fit, 200));
  if (window.visualViewport) visualViewport.addEventListener("resize", fit);
  $("#rotateOk").onclick = () => { G.rotateOk = true; fit(); };
  document.addEventListener("pointerdown", () => { if (Sound.init() && Sound.prefs.music > 0) Sound.startMusic(); }, { once: true });
  $("#skinBtn").onclick = () => { G.skin = G.skin === "palace" ? "hose" : "palace"; store.set("skin", G.skin); applySkin(); Sound.play("click"); };
  $("#menuBtn").onclick = () => { Sound.play("click"); closeCodeMap(); stop(); G.mode === "round" ? showWorld(G.round.world) : G.mode === "build" ? showWorkshop() : showMap(); };
  $("#soundBtn").onclick = () => { Sound.init(); Sound.toggleMute(); if (!Sound.prefs.muted) Sound.startMusic(); drawSoundBtn(); };
  $("#mapCodeBtn").onclick = toggleCodeMap;
  $("#blueprint").onclick = () => openCodeMap("arena");
  $("#playBtn").onclick = () => (G.playing ? stop() : play());
  $("#backBtn").onclick = stepBack;
  $("#fwdBtn").onclick = stepFwd;
  $("#speedSel").value = String(G.speed);
  $("#speedSel").onchange = e => { G.speed = +e.target.value; store.set("speed", G.speed); };
  document.addEventListener("keydown", e => {
    if (e.target.matches("input,select,textarea")) return;
    if (e.key === "m" || e.key === "M") { toggleCodeMap(); e.preventDefault(); }
    else if (e.key === "Escape") closeCodeMap();
    else if (G.pendingCall && /^[1-9]$/.test(e.key)) { const o = G.pendingCall.call.options[+e.key - 1]; if (o) answer(G.pendingCall.call, G.pendingCall.k, o.value); }
    else if (G.screen === "run" && !G.pendingCall) {
      if (e.key === " ") { G.playing ? stop() : play(); e.preventDefault(); }
      else if (e.key === "ArrowRight") stepFwd();
      else if (e.key === "ArrowLeft") stepBack();
    }
  });

  fit(); applySkin(); drawSoundBtn();
  // deep links: #arena=..., #round=2-5, #build=B-3
  const h = location.hash;
  try {
    if (h.startsWith("#arena=")) { const o = JSON.parse(decodeURIComponent(escape(atob(h.slice(7))))); openArena({ pattern: o.p, string: o.s, call: o.c, flags: o.f || [], repl: o.r || "" }); }
    else if (h.startsWith("#round=")) { const r = ROUNDS.find(x => x.id === h.slice(7)); r ? openRound(r) : showTitle(); }
    else if (h.startsWith("#build=")) { const b = BUILDS.find(x => x.id === h.slice(7)); b ? openBuild(b) : showTitle(); }
    else showTitle();
  } catch { showTitle(); }
})();
