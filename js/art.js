// Regex Game World — code-drawn art.
// Every character is one function returning an SVG group with named layers
// (body, head, eyes, mouth, arm-left, arm-right, sack, badge, sign, barrier, door, curtain-left, curtain-right, lever).
// Animations in css/style.css target these class names, so hand-drawn SVGs with the same layer names can drop in later.
// Colours live in THEMES: Palace and Rubber-hose are one switch, not two codebases.
const Art = (() => {
  const esc = s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const T = (x, y, s, size, fill, weight = 800, extra = "") =>
    `<text x="${x}" y="${y}" font-size="${size}" font-weight="${weight}" fill="${fill}" text-anchor="middle" style="font-family:var(--mono)" ${extra}>${esc(s)}</text>`;
  const fit = (s, base, w) => Math.max(9, Math.min(base, (w / Math.max(1, [...s].length)) * 1.6));

  const THEMES = {
    palace: {
      ink: "#3d3561", line: "#3d3561", paper: "#fff", cream: "#fff8e6", accent: "#e2557f", gold: "#f7c873", goldDark: "#c9922e",
      skin: "#ffe6d6", skinLine: "#e7b08f", cheek: "#ffb3c7",
      keeper: ["#cfe4ff", "#9cc3f2", "#6f9fdc"], badge: ["#ffe7a8", "#f3c560", "#c9922e"], bouncer: ["#d9c9ff", "#b49ae8", "#7d64c4"],
      masked: ["#ffd6e5", "#f7a8c6", "#d9719b"], greedy: ["#c6f0de", "#8fd9b9", "#4fa383"], lazy: ["#d5efff", "#a5d6f3", "#5aa5cf"],
      ruthless: ["#d8d2ea", "#aaa0cc", "#6f6690"], counter: ["#ffe2c4", "#f5bf8a", "#cf8a4a"], gate: ["#ffd9d9", "#f4a9a9", "#cf6b6b"],
      clone: ["#e1f7c9", "#b8e38c", "#79b04a"], door: ["#f3e3ff", "#d6b8f5", "#9b76cf"], sack: ["#ffe9b0", "#f7d58c", "#d8a840"],
      pod: "#4fa383", purge: "#9b8bd0", vault: "#6f6690", drone: "#5aa5cf", scanner: "#cf8a4a", mut: "#e2557f", lap: "#4fa383", fork: "#7d64c4",
      eye: "#3d3561", glove: "#fff",
    },
    hose: {
      ink: "#1a1410", line: "#1a1410", paper: "#fff8e6", cream: "#f1e2c0", accent: "#c8312b", gold: "#e8b04a", goldDark: "#1a1410",
      skin: "#f1e2c0", skinLine: "#1a1410", cheek: "#e0a08c",
      keeper: ["#fff8e6", "#f1e2c0", "#d8c294"], badge: ["#f6dfa0", "#e8c46a", "#b08a1e"], bouncer: ["#3a2a1a", "#2a1d12", "#1a1410"],
      masked: ["#f1e2c0", "#e3cfa3", "#c9ad74"], greedy: ["#3a2a1a", "#2a1d12", "#1a1410"], lazy: ["#5a4632", "#3e2e1f", "#1a1410"],
      ruthless: ["#555", "#3a3a3a", "#1a1410"], counter: ["#7a2420", "#5c1b18", "#1a1410"], gate: ["#c8312b", "#a82a24", "#1a1410"],
      clone: ["#e8d3a6", "#d9bf8d", "#1a1410"], door: ["#f1e2c0", "#d9bf8d", "#1a1410"], sack: ["#e8d3a6", "#d9bf8d", "#1a1410"],
      pod: "#1a1410", purge: "#5a3b1c", vault: "#1a1410", drone: "#1a1410", scanner: "#5a3b1c", mut: "#c8312b", lap: "#1a1410", fork: "#1a1410",
      eye: "#1a1410", glove: "#fff",
    },
  };
  const th = skin => THEMES[skin] || THEMES.palace;

  // Global gradient/filter defs, injected once per skin.
  function defs(skin) {
    const t = th(skin);
    const grad = (id, c) => `<radialGradient id="${id}" cx=".35" cy=".3" r=".85"><stop offset="0" stop-color="${c[0]}"/><stop offset=".6" stop-color="${c[1]}"/><stop offset="1" stop-color="${c[2]}"/></radialGradient>`;
    let o = "";
    for (const k of ["keeper", "badge", "bouncer", "masked", "greedy", "lazy", "ruthless", "counter", "gate", "clone", "door", "sack"]) o += grad(`g-${k}`, t[k]);
    o += `<linearGradient id="g-pole" x1="0" x2="1"><stop offset="0" stop-color="${skin === "hose" ? "#fff8e6" : "#fff"}"/><stop offset="1" stop-color="${skin === "hose" ? "#d8c294" : "#e8e0ff"}"/></linearGradient>`;
    o += `<pattern id="p-stripe" width="14" height="14" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="7" height="14" fill="${t.accent}"/><rect x="7" width="7" height="14" fill="${t.paper}"/></pattern>`;
    o += `<radialGradient id="g-shadow"><stop offset="0" stop-color="#000" stop-opacity=".28"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient>`;
    o += `<linearGradient id="g-gold" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${skin === "hose" ? "#e05a4c" : "#ffe08a"}"/><stop offset="1" stop-color="${skin === "hose" ? "#a82a24" : "#e9a93a"}"/></linearGradient>`;
    o += `<linearGradient id="g-crate" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${skin === "hose" ? "#fffaf0" : "#fff4d6"}"/><stop offset="1" stop-color="${skin === "hose" ? "#efe0bd" : "#ffdc94"}"/></linearGradient>`;
    return o;
  }

  const shadow = (w = 70) => `<ellipse class="shadow" cx="0" cy="62" rx="${w}" ry="10" fill="url(#g-shadow)"/>`;

  // ---------- faces ----------
  function eyes(skin, x, y, s, mood) {
    const t = th(skin);
    if (skin === "hose") {
      const pie = (ex) => `<g transform="translate(${ex} ${y}) scale(${s})"><ellipse rx="8" ry="12" fill="#fff" stroke="${t.ink}" stroke-width="3"/>` +
        `<path d="M-4.5 -4 A4.5 8 0 0 0 4.5 -4 V8 A4.5 8 0 0 1 -4.5 8 Z" fill="${t.ink}"/><path d="M4.5 -5 l-3.5 5 l3.5 1.5z" fill="#fff"/></g>`;
      let o = `<g class="eyes">${pie(-x)}${pie(x)}</g>`;
      if (mood === "angry") o += `<path d="M${-x - 10} ${y - 16} l14 6 M${x + 10} ${y - 16} l-14 6" stroke="${t.ink}" stroke-width="4" stroke-linecap="round"/>`;
      if (mood === "worried") o += `<path d="M${-x - 10} ${y - 12} l14 -5 M${x + 10} ${y - 12} l-14 -5" stroke="${t.ink}" stroke-width="3" stroke-linecap="round"/>`;
      return o;
    }
    const r = 8 * s, pr = 4.6 * s;
    const sleepy = mood === "sleepy";
    let o = `<g class="eyes">`;
    for (const ex of [-x, x]) {
      if (sleepy) o += `<path d="M${ex - r} ${y} q${r} ${r * .8} ${r * 2} 0" stroke="${t.eye}" stroke-width="${3 * s}" fill="none" stroke-linecap="round"/>`;
      else o += `<circle cx="${ex}" cy="${y}" r="${r}" fill="#fff" stroke="${t.eye}" stroke-opacity=".15" stroke-width="1.5"/><circle class="pupil" cx="${ex + 1.5 * s}" cy="${y + 1.5 * s}" r="${pr}" fill="${t.eye}"/><circle cx="${ex + 3 * s}" cy="${y - 1 * s}" r="${1.6 * s}" fill="#fff"/>`;
    }
    o += `</g>`;
    if (mood === "angry") o += `<path d="M${-x - r - 2} ${y - r - 6} l${r + 6} ${6} M${x + r + 2} ${y - r - 6} l${-r - 6} ${6}" stroke="${t.eye}" stroke-width="${4 * s}" stroke-linecap="round"/>`;
    if (mood === "worried") o += `<path d="M${-x - r} ${y - r - 3} l${r + 4} ${-5} M${x + r} ${y - r - 3} l${-r - 4} ${-5}" stroke="${t.eye}" stroke-width="${3 * s}" stroke-linecap="round"/>`;
    return o;
  }
  function mouth(skin, y, mood, w = 12) {
    const t = th(skin);
    const fillOpen = skin === "hose" ? "#c8312b" : "#e2557f";
    const d = {
      happy: `M${-w} ${y} q${w} ${w * .9} ${w * 2} 0`, grab: `M${-w} ${y - 2} q${w} ${w * 1.3} ${w * 2} 0 z`, ok: `M${-w} ${y} q${w} ${w} ${w * 2} 0 z`,
      worried: `M${-w * .8} ${y + 5} q${w * .8} ${-w * .7} ${w * 1.6} 0`, spit: `M${-w * .6} ${y} q${w * .6} ${w} ${w * 1.2} 0`,
      angry: `M${-w} ${y + 4} h${w * 2}`, blocked: `M${-w * .7} ${y + 6} q${w * .7} ${-w * .8} ${w * 1.4} 0`, wait: `M${-w * .7} ${y} q${w * .7} ${w * .5} ${w * 1.4} 0`,
      sleepy: `M${-w * .5} ${y + 2} q${w * .5} ${w * .4} ${w} 0`,
    }[mood] || `M${-w} ${y} q${w} ${w * .9} ${w * 2} 0`;
    const filled = mood === "grab" || mood === "ok";
    let o = `<g class="mouth"><path d="${d}" stroke="${t.eye}" stroke-width="3" fill="${filled ? fillOpen : "none"}" stroke-linecap="round" stroke-linejoin="round"/>`;
    if (mood === "spit") o += `<ellipse cx="0" cy="${y + 3}" rx="5" ry="4.5" fill="${t.eye}"/>`;
    if (mood === "blocked" && skin === "hose") o += `<ellipse cx="0" cy="${y + 4}" rx="5" ry="4" fill="${t.eye}"/>`;
    return o + `</g>`;
  }
  const glove = (skin, x, y, r = 0, s = .8) =>
    `<g transform="translate(${x} ${y}) rotate(${r}) scale(${s})"><path d="M-11 -6 q0 -10 9 -8 l2 -6 q7 -2 7 5 l2 -3 q7 0 5 7 q7 4 0 13 q-7 9 -20 4 q-9 -4 -5 -12z" fill="#fff" stroke="${th(skin).ink}" stroke-width="3"/></g>`;
  const hand = (skin, x, y) => skin === "hose" ? glove(skin, x, y, 0, .7) : `<circle cx="${x}" cy="${y}" r="7" fill="${th(skin).skin}" stroke="${th(skin).skinLine}" stroke-width="2.5"/>`;

  // ---------- Keepers (literal, badge, bouncer, masked, clone bridge) ----------
  // state: wait | ok | blocked
  function keeper(skin, state, opts) {
    const t = th(skin), hose = skin === "hose";
    const label = opts.label;
    const fill = `url(#g-${opts.tint || "keeper"})`;
    const signW = Math.max(44, Math.min(96, [...label].length * 13 + 18));
    const size = fit(label, 26, signW - 8);
    const mood = state === "ok" ? "ok" : state === "blocked" ? "blocked" : "wait";
    let o = shadow(56);
    // barrier pole (literal toll bridges and badges)
    if (opts.barrier !== false) {
      o += `<g class="barrier"><rect x="40" y="-6" width="10" height="66" rx="3" fill="${hose ? t.paper : "#e6dcff"}" stroke="${t.line}" stroke-width="3"/>` +
        `<g class="barrier-arm"><rect x="44" y="-10" width="50" height="11" rx="5" fill="url(#p-stripe)" stroke="${t.line}" stroke-width="2.5"/><circle cx="45" cy="-4" r="6" fill="${t.accent}" stroke="${t.line}" stroke-width="2"/></g></g>`;
    }
    // legs
    o += `<path d="M-12 42 v16 M12 42 v16" stroke="${t.ink}" stroke-width="7" stroke-linecap="round"/>` +
      `<ellipse cx="-15" cy="60" rx="11" ry="5" fill="${t.ink}"/><ellipse cx="15" cy="60" rx="11" ry="5" fill="${t.ink}"/>`;
    // body
    if (hose) o += `<g class="body"><path d="M-30 -2 q30 -12 60 0 l4 46 q-34 8 -68 0z" fill="${opts.tint === "bouncer" ? "#1a1410" : t.paper}" stroke="${t.ink}" stroke-width="4"/>` +
      `<rect x="-34" y="-10" width="68" height="12" rx="2" fill="${t.accent}" stroke="${t.ink}" stroke-width="3"/></g>`;
    else o += `<g class="body"><rect x="-30" y="-8" width="60" height="54" rx="20" fill="${fill}" stroke="${t.line}" stroke-opacity=".35" stroke-width="3"/>` +
      `<path d="M-30 14 h60" stroke="#fff" stroke-opacity=".45" stroke-width="3"/></g>`;
    // badge on chest
    if (opts.badge) o += `<g class="badge" transform="translate(-17 22)"><path d="M0 -11 l3.2 6.8 7.4 .9 -5.4 5.1 1.4 7.4 -6.6 -3.6 -6.6 3.6 1.4 -7.4 -5.4 -5.1 7.4 -.9z" fill="${hose ? t.gold : "#ffd76b"}" stroke="${t.line}" stroke-width="1.8"/>` +
      (opts.badgeCross ? `<path d="M-8 -8 L8 8" stroke="${t.accent}" stroke-width="3.5" stroke-linecap="round"/>` : "") + `</g>`;
    // head
    const hy = -34;
    if (hose) {
      o += `<g class="head"><circle cx="0" cy="${hy}" r="25" fill="${t.ink}"/><ellipse cx="0" cy="${hy + 8}" rx="17" ry="14" fill="${t.cream}"/>` +
        eyes(skin, 8, hy - 4, .75, state === "blocked" ? "worried" : "") + mouth(skin, hy + 11, mood, 7) + `</g>`;
    } else {
      o += `<g class="head"><circle cx="0" cy="${hy}" r="24" fill="${t.skin}" stroke="${t.skinLine}" stroke-width="3"/>` +
        `<circle cx="-15" cy="${hy + 8}" r="5" fill="${t.cheek}" opacity=".7"/><circle cx="15" cy="${hy + 8}" r="5" fill="${t.cheek}" opacity=".7"/>` +
        eyes(skin, 8, hy - 2, .6, state === "blocked" ? "worried" : "") + mouth(skin, hy + 9, mood, 7) + `</g>`;
    }
    // headwear
    if (opts.mask) o += `<path d="M-24 ${hy - 6} q24 -10 48 0 q-2 12 -12 12 q-6 0 -12 -6 q-6 6 -12 6 q-10 0 -12 -12z" fill="${hose ? t.ink : "#3d3561"}" opacity=".92"/>` +
      `<circle cx="-9" cy="${hy - 2}" r="4" fill="#fff"/><circle cx="9" cy="${hy - 2}" r="4" fill="#fff"/>` +
      (opts.nightPass ? `<g transform="translate(22 ${hy - 26})"><path d="M0 -10 a10 10 0 1 0 8 15 a8 8 0 1 1 -8 -15z" fill="#ffd76b" stroke="${t.line}" stroke-width="2"/></g>` : "");
    else if (opts.glasses) o += `<g><rect x="-21" y="${hy - 9}" width="17" height="10" rx="3" fill="${t.ink}"/><rect x="4" y="${hy - 9}" width="17" height="10" rx="3" fill="${t.ink}"/><path d="M-4 ${hy - 5} h8" stroke="${t.ink}" stroke-width="3"/></g>`;
    else if (opts.robot) o += `<g><rect x="-20" y="${hy - 14}" width="40" height="22" rx="8" fill="#bfe8ff" stroke="${t.line}" stroke-width="2.5" opacity=".9"/><path d="M-14 ${hy - 6} q7 -6 14 0 t14 0" stroke="${t.line}" stroke-width="2" fill="none"/><line x1="0" y1="${hy - 24}" x2="0" y2="${hy - 34}" stroke="${t.line}" stroke-width="3"/><circle cx="0" cy="${hy - 36}" r="4" fill="${t.accent}"/></g>`;
    if (opts.hat !== false && !opts.robot) {
      if (hose) o += `<path d="M-26 ${hy - 18} h52 M-16 ${hy - 18} q0 -20 16 -20 q16 0 16 20" fill="${t.ink}" stroke="${t.ink}" stroke-width="5"/>`;
      else o += `<path d="M-22 ${hy - 16} q22 -22 44 0 z" fill="${opts.hatColor || "#7fa8e0"}" stroke="${t.line}" stroke-opacity=".3" stroke-width="2"/><rect x="-26" y="${hy - 18}" width="52" height="6" rx="3" fill="${opts.hatColor || "#7fa8e0"}"/>`;
    }
    // arms + sign
    const armUp = state === "ok";
    o += `<g class="arm-left"><path d="M-28 4 q-16 ${armUp ? -18 : 4} -22 ${armUp ? -30 : 18}" stroke="${hose ? t.ink : t.line}" stroke-opacity="${hose ? 1 : .55}" stroke-width="7" fill="none" stroke-linecap="round"/>${hand(skin, -50, armUp ? -26 : 22)}</g>`;
    if (opts.clipboard) {
      o += `<g class="sign" transform="translate(-4 4)"><rect x="-6" y="-2" width="${signW}" height="40" rx="5" fill="${opts.neg ? "#ffe1e1" : "#f2fff0"}" stroke="${opts.neg ? t.accent : (hose ? t.ink : "#79b04a")}" stroke-width="3"/>` +
        `<rect x="${signW / 2 - 14}" y="-7" width="16" height="8" rx="2" fill="${t.goldDark}"/>` + T(signW / 2 - 6, 26, label, size * .82, hose ? t.ink : "#3d3561", 900) + `</g>`;
    } else if (opts.sign !== false) {
      o += `<g class="sign"><rect x="${-signW / 2}" y="2" width="${signW}" height="36" rx="${hose ? 2 : 10}" fill="${t.paper}" stroke="${hose ? t.ink : "#7fa8e0"}" stroke-width="3"/>` +
        T(0, 20 + size / 3, label, size, hose ? t.ink : "#4f7cc0", 900) + `</g>`;
    }
    o += `<g class="arm-right"><path d="M28 4 q14 ${armUp ? -14 : 6} 20 ${armUp ? -26 : 14}" stroke="${hose ? t.ink : t.line}" stroke-opacity="${hose ? 1 : .55}" stroke-width="7" fill="none" stroke-linecap="round"/>${hand(skin, 48, armUp ? -22 : 18)}</g>`;
    if (state === "ok") o += `<g class="tick" transform="translate(30 -66)"><circle r="13" fill="${hose ? t.ink : "#4fa383"}"/>${T(0, 6, "✓", 16, "#fff")}</g>`;
    if (state === "blocked") o += `<g class="tick" transform="translate(30 -66)"><circle r="13" fill="${t.accent}"/>${T(0, 6, "✗", 16, "#fff")}</g>`;
    return o;
  }

  // ---------- Hoarders (single-tile quantifiers) ----------
  // mood: happy | worried | spit | grab | angry ; kind: greedy | lazy | ruthless | counter | gate
  function hoarder(skin, mood, badge, tag, kind) {
    const t = th(skin), hose = skin === "hose";
    const tagW = Math.max(26, [...tag].length * 8 + 14);
    const badgeW = Math.max(32, [...badge].length * 11 + 16);
    const eyeMood = kind === "lazy" && mood === "happy" ? "sleepy" : mood;
    let o = shadow(64);
    // feet
    o += `<path d="M-16 40 q-4 12 -16 18 M16 40 q4 12 16 18" stroke="${t.ink}" stroke-width="6" fill="none" stroke-linecap="round"/>` +
      `<ellipse cx="-34" cy="58" rx="13" ry="6" fill="${t.ink}"/><ellipse cx="34" cy="58" rx="13" ry="6" fill="${t.ink}"/>`;
    // sack
    o += `<g class="sack"><path d="M32 -16 q46 -10 48 32 q2 34 -36 36 q-30 0 -30 -34z" fill="url(#g-sack)" stroke="${hose ? t.ink : "#d8a840"}" stroke-width="${hose ? 4 : 3}"/>` +
      `<path d="M40 -18 q10 -10 22 0" stroke="${hose ? t.ink : "#c99a3a"}" stroke-width="3" fill="none"/>` +
      `<rect x="36" y="8" width="${tagW}" height="20" rx="${hose ? 1 : 6}" fill="${t.cream}" stroke="${hose ? t.ink : "#d8a840"}" stroke-width="2"/>` + T(36 + tagW / 2, 23, tag, fit(tag, 14, tagW), hose ? t.ink : "#8a5a14", 800) +
      (kind === "ruthless" ? `<g transform="translate(70 -10)"><rect x="-9" y="-2" width="18" height="15" rx="3" fill="${t.ruthless ? (hose ? t.ink : "#6f6690") : t.ink}"/><path d="M-5.5 -2 v-5 a5.5 5.5 0 0 1 11 0 v5" stroke="${hose ? t.ink : "#6f6690"}" stroke-width="3" fill="none"/><circle cy="5" r="2" fill="#fff"/></g>` : "") + `</g>`;
    // arms
    const up = mood === "grab" || mood === "happy" || mood === "spit";
    if (hose || true) {
      o += `<g class="arm-right"><path d="M34 2 q16 -22 24 -12" stroke="${t.ink}" stroke-width="6" fill="none" stroke-linecap="round"/>${hose ? glove(skin, 56, -14, 0, .75) : hand(skin, 58, -12)}</g>`;
      o += `<g class="arm-left"><path d="${up ? "M-36 4 q-26 -6 -32 -30" : "M-36 4 q-22 6 -30 -8"}" stroke="${t.ink}" stroke-width="6" fill="none" stroke-linecap="round"/>${hose ? glove(skin, -66, up ? -28 : -12, -30, .75) : hand(skin, -66, up ? -28 : -10)}</g>`;
    }
    // body
    const bodyGrad = `url(#g-${kind === "lazy" ? "lazy" : kind === "ruthless" ? "ruthless" : kind === "counter" ? "counter" : kind === "gate" ? "gate" : "greedy"})`;
    if (hose) o += `<g class="body"><circle cx="0" cy="6" r="42" fill="${t.ink}"/><ellipse cx="0" cy="22" rx="28" ry="21" fill="${t.cream}"/></g>`;
    else o += `<g class="body"><circle cx="0" cy="6" r="42" fill="${bodyGrad}" stroke="${t.line}" stroke-opacity=".25" stroke-width="3"/>` +
      `<ellipse cx="-14" cy="-18" rx="12" ry="7" fill="#fff" opacity=".35" transform="rotate(-25 -14 -18)"/>` +
      `<circle cx="-27" cy="16" r="6" fill="${t.cheek}" opacity=".7"/><circle cx="27" cy="16" r="6" fill="${t.cheek}" opacity=".7"/></g>`;
    o += eyes(skin, 13, -4, hose ? 1 : 1.05, eyeMood);
    o += mouth(skin, hose ? 24 : 20, mood === "happy" && kind === "lazy" ? "sleepy" : mood, 12);
    // hats by kind
    if (hose) {
      const hat = kind === "ruthless" ? "#555" : t.ink;
      o += `<path d="M-30 -34 h60 M-19 -34 q0 -26 19 -26 q19 0 19 26" fill="${hat}" stroke="${t.ink}" stroke-width="5"/>`;
      if (kind === "lazy") o += `<path d="M-19 -50 q-8 -14 -18 -8" stroke="${t.ink}" stroke-width="3" fill="none"/><circle cx="-38" cy="-58" r="5" fill="#fff" stroke="${t.ink}" stroke-width="2"/>`;
    } else {
      if (kind === "lazy") o += `<path d="M-30 -30 q30 -40 62 -6 l-6 6 q-26 -22 -52 4z" fill="#7cc0e8"/><circle cx="34" cy="-30" r="7" fill="#fff"/>`;
      else if (kind === "ruthless") o += `<path d="M-30 -30 l8 -22 l10 12 l12 -18 l12 18 l10 -12 l8 22z" fill="#8f86b8" stroke="#6f6690" stroke-width="2"/>`;
      else if (kind === "counter") o += `<g><rect x="-26" y="-48" width="52" height="14" rx="4" fill="#cf8a4a"/>${[0, 1, 2, 3].map(k => `<circle cx="${-18 + k * 12}" cy="-41" r="4" fill="#fff"/>`).join("")}</g>`;
      else if (kind === "gate") o += `<path d="M-22 -36 q22 -26 44 0" fill="none" stroke="#cf6b6b" stroke-width="6" stroke-linecap="round"/>`;
      else o += `<path d="M-6 -46 q6 -16 14 -2" fill="#4fa383"/>`;
    }
    // badge
    const by = hose ? -90 : -64;
    o += `<g class="badge"><rect x="${-badgeW / 2}" y="${by}" width="${badgeW}" height="28" rx="${hose ? 3 : 14}" fill="${hose ? t.accent : "#fff"}" stroke="${hose ? t.ink : t.line}" stroke-opacity="${hose ? 1 : .35}" stroke-width="3"/>` +
      T(0, by + 21, badge, fit(badge, 18, badgeW), hose ? t.paper : "#3f8f70", 900) + `</g>`;
    if (mood === "angry") o += `<g class="steam"><path d="M-40 -60 q-6 -10 2 -16 M40 -60 q6 -10 -2 -16" stroke="${t.accent}" stroke-width="3" fill="none" stroke-linecap="round"/></g>`;
    return o;
  }

  // ---------- Gates, Doormen and Curtains (zero-width anchors) ----------
  function gate(skin, kind, state) {
    const t = th(skin), hose = skin === "hose";
    const open = state === "open";
    const blocked = state === "blocked";
    let o = shadow(52);
    if (kind === "^" || kind === "A") {
      // Start Gate: posts, arch, two doors
      const col = hose ? t.paper : "#f7b7cf";
      o += `<rect x="-42" y="-50" width="14" height="110" rx="3" fill="${col}" stroke="${t.line}" stroke-width="3"/><rect x="28" y="-50" width="14" height="110" rx="3" fill="${col}" stroke="${t.line}" stroke-width="3"/>`;
      o += `<path d="M-48 -50 q48 -46 96 0z" fill="${hose ? t.accent : "#ffd4e4"}" stroke="${t.line}" stroke-width="3"/>`;
      o += T(0, -60, kind === "^" ? "^" : "\\A", 24, hose ? t.paper : t.accent, 900);
      o += `<g class="door door-l" style="transform-origin:-28px 0"><rect x="-28" y="-40" width="28" height="98" fill="${hose ? t.cream : "#fff"}" stroke="${t.line}" stroke-width="3"/>${[0, 1, 2].map(k => `<path d="M-24 ${-30 + k * 30} h20" stroke="${t.line}" stroke-opacity=".4" stroke-width="2"/>`).join("")}</g>`;
      o += `<g class="door door-r" style="transform-origin:28px 0"><rect x="0" y="-40" width="28" height="98" fill="${hose ? t.cream : "#fff"}" stroke="${t.line}" stroke-width="3"/>${[0, 1, 2].map(k => `<path d="M4 ${-30 + k * 30} h20" stroke="${t.line}" stroke-opacity=".4" stroke-width="2"/>`).join("")}</g>`;
      if (kind === "A") o += `<g transform="translate(0 6)"><rect x="-10" y="-4" width="20" height="16" rx="3" fill="${t.goldDark}"/><path d="M-6 -4 v-6 a6 6 0 0 1 12 0 v6" stroke="${t.goldDark}" stroke-width="3" fill="none"/></g>`;
      // little guard face on the arch
      o += `<g class="head" transform="translate(0 -84)"><circle r="14" fill="${hose ? t.ink : t.skin}" stroke="${t.skinLine}" stroke-width="2"/>${hose ? `<ellipse cy="5" rx="9" ry="7" fill="${t.cream}"/>` : ""}${eyes(skin, 5, -2, .45, blocked ? "worried" : "")}${mouth(skin, 5, open ? "ok" : blocked ? "blocked" : "wait", 5)}</g>`;
    } else if (kind === "$" || kind === "Z") {
      // Doorman with top hat holding a door
      o += `<g class="door door-single" style="transform-origin:24px 0"><rect x="24" y="-56" width="40" height="114" rx="3" fill="url(#g-door)" stroke="${t.line}" stroke-width="3"/><circle cx="32" cy="4" r="4" fill="${t.goldDark}"/>` +
        T(44, -30, kind === "$" ? "$" : "\\Z", 22, hose ? t.ink : "#7d64c4", 900) + `</g>`;
      o += `<path d="M-14 40 v18 M8 40 v18" stroke="${t.ink}" stroke-width="7" stroke-linecap="round"/>`;
      o += `<g class="body"><path d="M-30 -4 q20 -10 40 0 l4 46 h-48z" fill="${hose ? t.ink : "#6f6690"}" stroke="${t.line}" stroke-width="3"/><path d="M-10 -4 l0 40" stroke="#fff" stroke-width="3"/><circle cx="-10" cy="10" r="2.5" fill="#ffd76b"/><circle cx="-10" cy="22" r="2.5" fill="#ffd76b"/></g>`;
      o += `<g class="head"><circle cx="-10" cy="-26" r="20" fill="${hose ? t.ink : t.skin}" stroke="${t.skinLine}" stroke-width="2.5"/>${hose ? `<ellipse cx="-10" cy="-20" rx="13" ry="11" fill="${t.cream}"/>` : ""}<g transform="translate(-10 0)">${eyes(skin, 6, -30, .55, blocked ? "worried" : "")}${mouth(skin, -16, open ? "ok" : blocked ? "blocked" : "wait", 6)}</g></g>`;
      o += `<rect x="-26" y="-74" width="32" height="28" fill="${t.ink}"/><rect x="-34" y="-48" width="48" height="6" rx="2" fill="${t.ink}"/><rect x="-26" y="-56" width="32" height="5" fill="${t.accent}"/>`;
      o += `<g class="arm-right"><path d="M8 4 q12 0 18 6" stroke="${hose ? t.ink : "#6f6690"}" stroke-width="7" stroke-linecap="round" fill="none"/>${hand(skin, 26, 10)}</g>`;
      if (kind === "Z") o += `<g transform="translate(-44 -4)"><rect x="-8" y="-10" width="16" height="22" rx="2" fill="#fff" stroke="${t.line}" stroke-width="2"/><path d="M-4 -4 h8 M-4 1 h8 M-4 6 h5" stroke="${t.line}" stroke-width="1.5"/></g>`;
    } else {
      // Scanning Curtain \b / Same-Team Curtain \B
      const cc = hose ? "#a82a24" : kind === "b" ? "#e98fb1" : "#9b8bd0";
      o += `<rect x="-52" y="-62" width="104" height="122" rx="${hose ? 2 : 8}" fill="${hose ? "#1a1410" : "#3d3561"}" opacity=".85"/>`;
      o += `<rect x="-58" y="-74" width="116" height="16" rx="${hose ? 2 : 6}" fill="${t.goldDark}" stroke="${t.line}" stroke-width="2"/>`;
      o += T(0, -78, kind === "b" ? "\\b" : "\\B", 18, hose ? t.paper : t.accent, 900, `class="curtain-label"`);
      const folds = (x0, dir) => [0, 1, 2, 3].map(k => `<path d="M${x0 + dir * k * 12} -58 q${dir * 4} 60 0 116" stroke="#000" stroke-opacity=".18" stroke-width="3" fill="none"/>`).join("");
      o += `<g class="curtain-left" style="transform-origin:-52px 0"><path d="M-52 -58 h52 v116 q-26 -6 -52 0z" fill="${cc}"/>${folds(-46, 1)}</g>`;
      o += `<g class="curtain-right" style="transform-origin:52px 0"><path d="M52 -58 h-52 v116 q26 -6 52 0z" fill="${cc}"/>${folds(46, -1)}</g>`;
      o += `<g class="head" transform="translate(0 70)"></g>`;
      if (kind === "B") o += `<g transform="translate(0 -40)"><circle r="11" fill="#fff" stroke="${t.line}" stroke-width="2"/>${T(0, 5, "=", 16, t.ink)}</g>`;
    }
    if (open) o += `<g class="tick" transform="translate(40 -74)"><circle r="13" fill="${hose ? t.ink : "#4fa383"}"/>${T(0, 6, "✓", 16, "#fff")}</g>`;
    if (blocked) o += `<g class="tick" transform="translate(40 -74)"><circle r="13" fill="${t.accent}"/>${T(0, 6, "✗", 16, "#fff")}</g>`;
    return o;
  }

  // ---------- Switch Operator (|) ----------
  function operator(skin, lane, lanes, state) {
    const t = th(skin), hose = skin === "hose";
    const ang = lanes > 1 ? -50 + (100 * Math.max(0, lane)) / (lanes - 1) : 0;
    let o = shadow(34);
    o += `<rect x="-6" y="18" width="40" height="40" rx="4" fill="${hose ? t.ink : "#c9bdf2"}" stroke="${t.line}" stroke-width="3"/>`;
    o += `<g class="lever" style="transform:rotate(${ang}deg);transform-origin:14px 24px"><rect x="11" y="-26" width="6" height="52" rx="3" fill="${hose ? t.paper : "#fff"}" stroke="${t.line}" stroke-width="2.5"/><circle cx="14" cy="-28" r="9" fill="${t.accent}" stroke="${t.line}" stroke-width="2.5"/></g>`;
    o += `<path d="M-22 40 v18" stroke="${t.ink}" stroke-width="7" stroke-linecap="round"/>`;
    o += `<g class="body"><rect x="-38" y="-2" width="34" height="44" rx="${hose ? 3 : 14}" fill="${hose ? t.paper : "url(#g-bouncer)"}" stroke="${t.line}" stroke-width="3"/></g>`;
    o += `<g class="head"><circle cx="-21" cy="-20" r="18" fill="${hose ? t.ink : t.skin}" stroke="${t.skinLine}" stroke-width="2.5"/>${hose ? `<ellipse cx="-21" cy="-14" rx="12" ry="10" fill="${t.cream}"/>` : ""}<g transform="translate(-21 0)">${eyes(skin, 6, -22, .5, state === "worried" ? "worried" : "")}${mouth(skin, -10, "wait", 5)}</g></g>`;
    o += `<path d="M-40 -34 h38 l-4 -10 h-30z" fill="${hose ? t.ink : "#7d64c4"}"/>`;
    o += `<g class="arm-right"><path d="M-8 6 q14 -6 18 -20" stroke="${t.ink}" stroke-width="6" fill="none" stroke-linecap="round"/></g>`;
    return o;
  }

  // ---------- small icons used on container tabs and in the Code Map ----------
  function icon(kind, skin, size = 22) {
    const t = th(skin);
    const s = size / 24;
    const g = inner => `<svg viewBox="-12 -12 24 24" width="${size}" height="${size}" aria-hidden="true">${inner}</svg>`;
    switch (kind) {
      case "pod": return g(`<path d="M-6 -10 q12 5 0 10 q-12 5 0 10 M6 -10 q-12 5 0 10 q12 5 0 10" stroke="${t.pod}" stroke-width="2.6" fill="none"/><path d="M-5 -5 h10 M-5 5 h10" stroke="${t.pod}" stroke-width="1.6"/>`);
      case "purge": return g(`<path d="M-8 2 a8 8 0 0 1 14 -6 l2 -3 v8 h-8 l3 -2 a5 5 0 0 0 -8 3z M8 -2 a8 8 0 0 1 -14 6 l-2 3 v-8 h8 l-3 2 a5 5 0 0 0 8 -3z" fill="${t.purge}"/>`);
      case "vault": return g(`<rect x="-10" y="-10" width="20" height="20" rx="3" fill="${t.vault}"/><circle r="5.5" fill="none" stroke="#fff" stroke-width="2"/><path d="M0 -5.5 v11 M-5.5 0 h11" stroke="#fff" stroke-width="1.6"/>`);
      case "drone": return g(`<rect x="-6" y="-2" width="12" height="7" rx="3" fill="${t.drone}"/><path d="M-10 -5 h8 M2 -5 h8" stroke="${t.drone}" stroke-width="2.4" stroke-linecap="round"/><path d="M-6 -5 v3 M6 -5 v3" stroke="${t.drone}" stroke-width="2"/><circle cy="1.5" r="1.8" fill="#fff"/>`);
      case "hazard": return g(`<path d="M0 -10 l10 18 h-20z" fill="${t.accent}"/><path d="M0 -3 v5" stroke="#fff" stroke-width="2.4"/><circle cy="5" r="1.3" fill="#fff"/>`);
      case "scanner": return g(`<path d="M4 10 v-14 h-10 v-4 h14 v18z" fill="${t.scanner}"/><circle cx="-8" cy="-6" r="3.5" fill="#fff" stroke="${t.scanner}" stroke-width="2"/>`);
      case "ban": return g(`<circle r="9" fill="none" stroke="${t.accent}" stroke-width="3"/><path d="M-6 -6 l12 12" stroke="${t.accent}" stroke-width="3"/>`);
      case "mut": return g(`<path d="M-9 6 l6 -14 l4 8 l4 -6 l4 12z" fill="${t.mut}"/><circle cx="6" cy="-7" r="2.5" fill="${t.gold}"/>`);
      case "lap": return g(`<path d="M-8 2 a8 8 0 1 0 3 -8" stroke="${t.lap}" stroke-width="3" fill="none" stroke-linecap="round"/><path d="M-9 -10 l4 4 l-6 2z" fill="${t.lap}"/>`);
      case "fork": return g(`<path d="M-10 0 h6 l8 -7 h6 M-4 0 l8 7 h6" stroke="${t.fork}" stroke-width="3" fill="none" stroke-linecap="round"/>`);
      case "clone": return g(`<rect x="-10" y="-8" width="9" height="16" rx="2" fill="${t.pod}"/><rect x="1" y="-8" width="9" height="16" rx="2" fill="none" stroke="${t.pod}" stroke-width="2" stroke-dasharray="3 2"/>`);
      default: return g(`<circle r="8" fill="${t.ink}"/>`);
    }
  }

  // ---------- crates (tiles) ----------
  function crate(skin, ch) {
    const hose = skin === "hose";
    const edge = hose ? "#1a1410" : "#d9a54a", slat = hose ? "#e3cfa3" : "#f3d08a", lc = hose ? "#1a1410" : "#8a5a14";
    const r = hose ? 3 : 9;
    const label = ch === "\n" ? "↵" : ch === " " ? "␣" : ch === "\t" ? "⇥" : ch;
    const special = ch === "\n" || ch === " " || ch === "\t";
    return `<svg viewBox="-32 -32 64 64" width="100%" height="100%"><rect x="-30" y="-30" width="60" height="60" rx="${r}" fill="url(#g-crate)" stroke="${edge}" stroke-width="4"/>` +
      `<path d="M-30 -18 H30 M-30 18 H30" stroke="${slat}" stroke-width="5"/><rect x="-19" y="-19" width="38" height="38" rx="${r}" fill="url(#g-crate)" stroke="${edge}" stroke-width="2.5"/>` +
      `<text x="0" y="12" font-size="32" font-weight="800" fill="${special ? (hose ? "#c8312b" : "#e2557f") : lc}" text-anchor="middle" style="font-family:var(--mono)">${esc(label)}</text></svg>`;
  }

  function chest(skin, open, count) {
    const hose = skin === "hose";
    const dark = hose ? "#1a1410" : "#c9922e";
    if (!open) return `<ellipse cx="0" cy="38" rx="40" ry="7" fill="url(#g-shadow)"/><rect x="-32" y="-6" width="64" height="40" rx="6" fill="url(#g-gold)" stroke="${dark}" stroke-width="3"/><path d="M-32 2 q32 -30 64 0" fill="url(#g-gold)" stroke="${dark}" stroke-width="3"/><path d="M-32 14 h64" stroke="${dark}" stroke-width="2" opacity=".5"/><rect x="-6" y="6" width="12" height="16" rx="2" fill="${dark}"/>`;
    return `<ellipse cx="0" cy="38" rx="40" ry="7" fill="url(#g-shadow)"/><g class="chest-glow"><circle cy="-6" r="34" fill="${hose ? "#f6dfa0" : "#fff3b0"}" opacity=".6"/></g><rect x="-32" y="0" width="64" height="34" rx="6" fill="url(#g-gold)" stroke="${dark}" stroke-width="3"/><path d="M-32 0 l8 -34 h48 l8 34" fill="${hose ? "#e05a4c" : "#ffe7a8"}" stroke="${dark}" stroke-width="3"/>` + (count ? T(0, 26, "×" + count, 14, dark, 900) : "");
  }

  function heart(kind, shattered) {
    const col = kind === "black" ? "#2b2340" : kind === "mixed" ? "url(#g-mixed)" : "#ff5d86";
    const path = "M0 10 C-14 0 -18 -8 -12 -13 C-7 -17 -2 -14 0 -10 C2 -14 7 -17 12 -13 C18 -8 14 0 0 10Z";
    if (shattered) return `<svg viewBox="-20 -20 40 36" width="38" height="34"><g transform="translate(-3 2) rotate(-14)"><path d="M0 10 C-14 0 -18 -8 -12 -13 C-7 -17 -2 -14 0 -10 L-3 -3 L2 2 Z" fill="${col}"/></g><g transform="translate(4 3) rotate(16)"><path d="M0 -10 C2 -14 7 -17 12 -13 C18 -8 14 0 0 10 L2 2 L-3 -3Z" fill="${col}"/></g></svg>`;
    return `<svg viewBox="-20 -20 40 36" width="38" height="34"><defs><linearGradient id="g-mixed" x1="0" x2="1"><stop offset=".5" stop-color="#2b2340"/><stop offset=".5" stop-color="#ff5d86"/></linearGradient></defs><path d="${path}" fill="${col}"/><ellipse cx="-6" cy="-8" rx="3" ry="2" fill="#fff" opacity=".5"/></svg>`;
  }

  // ---------- backgrounds ----------
  function background(skin) {
    const W = 1280, H = 720;
    if (skin === "palace") {
      let o = `<defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#bfe0ff"/><stop offset=".55" stop-color="#f3e6ff"/><stop offset="1" stop-color="#ffe6f0"/></linearGradient>` +
        `<linearGradient id="floor" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#efe3ff"/><stop offset="1" stop-color="#dccbff"/></linearGradient></defs>`;
      o += `<rect width="${W}" height="${H}" fill="url(#sky)"/>`;
      o += `<circle cx="1100" cy="120" r="56" fill="#fff6c8" opacity=".9"/><circle cx="1100" cy="120" r="80" fill="#fff6c8" opacity=".25"/>`;
      for (const [cx, cy, s, d] of [[200, 150, 1, 70], [760, 110, 1.2, 95], [470, 210, .8, 60], [980, 230, .9, 80]])
        o += `<g class="cloud" style="animation-duration:${d}s"><g transform="translate(${cx} ${cy}) scale(${s})" fill="#fff" opacity=".9"><circle r="34"/><circle cx="40" cy="8" r="28"/><circle cx="-40" cy="10" r="24"/><rect x="-64" y="10" width="130" height="26" rx="13"/></g></g>`;
      // castle
      o += `<g fill="#e3d4fb" stroke="#c7b2f0" stroke-width="4"><rect x="20" y="230" width="120" height="270"/><path d="M10 230 L80 140 L150 230Z" fill="#f7b7cf" stroke="#e98fb1"/>` +
        `<rect x="1140" y="220" width="120" height="280"/><path d="M1130 220 L1200 130 L1270 220Z" fill="#f7b7cf" stroke="#e98fb1"/>` +
        `<rect x="420" y="290" width="440" height="210" rx="10"/><path d="M550 290 a90 90 0 0 1 180 0" fill="#d7c5f7"/></g>`;
      o += `<g class="flag"><path d="M80 140 v-40" stroke="#c7b2f0" stroke-width="3"/><path class="flag-cloth" d="M80 100 q14 -6 28 0 q-14 6 -28 12z" fill="#e2557f"/></g>`;
      o += `<g class="flag"><path d="M1200 130 v-40" stroke="#c7b2f0" stroke-width="3"/><path class="flag-cloth" d="M1200 90 q14 -6 28 0 q-14 6 -28 12z" fill="#7cc0e8"/></g>`;
      o += `<g fill="#fff5c8" stroke="#c7b2f0" stroke-width="3"><rect x="57" y="290" width="46" height="64" rx="23"/><rect x="1177" y="280" width="46" height="64" rx="23"/>${[0, 1, 2, 3].map(k => `<rect x="${470 + k * 100}" y="360" width="36" height="52" rx="18"/>`).join("")}</g>`;
      o += `<path d="M0 490 H${W} V${H} H0Z" fill="url(#floor)"/><g stroke="#e0cff7" stroke-width="3">` +
        [...Array(13).keys()].map(k => `<path d="M${k * 110} 490 L${k * 110 * 1.35 - 220} ${H}"/>`).join("") + `<path d="M0 560 H${W} M0 650 H${W}"/></g>`;
      o += `<g class="sparkle-bg">${[...Array(14).keys()].map(k => `<circle cx="${(k * 97) % W}" cy="${60 + (k * 53) % 360}" r="${1.5 + (k % 3)}" fill="#fff" style="animation-delay:${-k * .7}s"/>`).join("")}</g>`;
      return o;
    }
    let o = `<defs><pattern id="stripes" width="36" height="36" patternUnits="userSpaceOnUse"><rect width="18" height="36" fill="#a82a24"/><rect x="18" width="18" height="36" fill="#8e2420"/></pattern>` +
      `<filter id="grain"><feTurbulence type="fractalNoise" baseFrequency=".85" numOctaves="2" seed="9"/><feColorMatrix values="0 0 0 0 .1  0 0 0 0 .08  0 0 0 0 .05  0 0 0 .3 0"/></filter>` +
      `<radialGradient id="vig" cx=".5" cy=".5" r=".75"><stop offset=".6" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#2a1a0c" stop-opacity=".7"/></radialGradient></defs>`;
    o += `<rect width="${W}" height="${H}" fill="#efe0bd"/>`;
    o += `<g class="sunburst" style="transform-origin:640px 300px">` + [...Array(16).keys()].map(a => { const a0 = a / 16 * 6.283, a1 = (a + .5) / 16 * 6.283; return `<path d="M640 300 L${(640 + 900 * Math.cos(a0)).toFixed(0)} ${(300 + 900 * Math.sin(a0)).toFixed(0)} L${(640 + 900 * Math.cos(a1)).toFixed(0)} ${(300 + 900 * Math.sin(a1)).toFixed(0)}Z" fill="#e6d3a8"/>`; }).join("") + `</g>`;
    o += `<circle cx="640" cy="300" r="130" fill="#f6dfa0" stroke="#1a1410" stroke-width="4"/>`;
    o += `<path d="M0 430 Q200 340 420 410 T840 390 T${W} 410 V490 H0Z" fill="#c9ad74" stroke="#1a1410" stroke-width="4"/>`;
    o += `<rect x="0" y="490" width="${W}" height="${H - 490}" fill="#d9bf8d"/><path d="M0 490 H${W}" stroke="#1a1410" stroke-width="5"/>`;
    o += `<g stroke="#b99a63" stroke-width="2"><path d="M0 560H${W}M0 640H${W}"/></g>`;
    o += `<g class="curtain-side"><path d="M0 0 H110 Q90 250 120 490 H0z" fill="url(#stripes)" stroke="#1a1410" stroke-width="5"/></g>` +
      `<g class="curtain-side r"><path d="M${W} 0 H${W - 110} Q${W - 90} 250 ${W - 120} 490 H${W}z" fill="url(#stripes)" stroke="#1a1410" stroke-width="5"/></g>`;
    o += `<path d="M0 0 H${W} V26 q-${W / 16} 22 -${W / 8} 0 ${[...Array(7).keys()].map(() => `q-${W / 16} 22 -${W / 8} 0`).join(" ")} V0z" fill="url(#stripes)" stroke="#1a1410" stroke-width="4"/>`;
    return o;
  }

  function overlay(skin) {
    if (skin === "palace") return "";
    return `<g class="grain-layer"><rect x="-40" y="-40" width="1360" height="800" filter="url(#grain)" opacity=".45"/></g><rect width="1280" height="720" fill="url(#vig)"/>` +
      `<g class="scratches"><path d="M300 0 v720" stroke="#1a1410" stroke-opacity=".12" stroke-width="1.5"/><path d="M930 0 v720" stroke="#1a1410" stroke-opacity=".08" stroke-width="1"/></g>`;
  }

  function decor(skin) {
    const pal = skin === "palace";
    let o = "";
    // conveyor
    if (pal) o += `<rect x="150" y="528" width="1010" height="70" rx="35" fill="#9b8bd0"/><rect x="160" y="536" width="990" height="26" rx="13" fill="#5f4f97"/><g class="rollers">` + [...Array(11).keys()].map(k => `<g transform="translate(${195 + k * 92} 580)"><circle r="11" fill="#c9bdf2" stroke="#5f4f97" stroke-width="3"/><path class="spoke" d="M-7 0 h14 M0 -7 v14" stroke="#5f4f97" stroke-width="2.5"/></g>`).join("") + `</g>`;
    else o += `<rect x="150" y="528" width="1010" height="70" rx="35" fill="#3a2a1a" stroke="#1a1410" stroke-width="5"/><rect x="164" y="538" width="982" height="22" rx="11" fill="#c9a46a" stroke="#1a1410" stroke-width="3"/><g class="rollers">` + [...Array(11).keys()].map(k => `<g transform="translate(${195 + k * 92} 580)"><circle r="11" fill="#f1e2c0" stroke="#1a1410" stroke-width="3"/><path class="spoke" d="M-7 0 h14 M0 -7 v14" stroke="#1a1410" stroke-width="2.5"/></g>`).join("") + `</g>`;
    // tray label under the belt
    o += `<text x="160" y="622" font-size="13" font-weight="900" fill="${pal ? "#7d64c4" : "#1a1410"}" style="font-family:var(--font)">TRAY ◂ (passed tiles)</text>`;
    // chest pedestal
    o += pal ? `<ellipse cx="1110" cy="462" rx="80" ry="16" fill="#d9c8fb" stroke="#b49ae8" stroke-width="4"/><ellipse cx="1110" cy="456" rx="64" ry="11" fill="#ece2ff"/>` : `<rect x="1035" y="448" width="150" height="26" fill="#fff8e6" stroke="#1a1410" stroke-width="4"/>`;
    return o;
  }

  return { THEMES, defs, keeper, hoarder, gate, operator, icon, crate, chest, heart, background, overlay, decor, esc };
})();
