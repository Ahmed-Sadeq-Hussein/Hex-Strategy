/* Pixel sprites: full bodies painted straight onto a 64 x 64 grid, in five tones per colour and four frames of movement.
   Creatures of one race share a body, dragons and beasts change colour, and characters are built from a race and a class. */
const Sprites = (() => {
  const N = 64, OUT = [18, 14, 26], L = [-0.55, -0.68, 0.5].map(v => v / Math.hypot(0.55, 0.68, 0.5));
  const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map(v => (v / 16 - 0.47) * 0.55);
  const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)), set = s => s.split(" ").map(c => hex("#" + c));
  /* Five tones from one colour: shadows lean to violet and lights to yellow, as a painter would mix them. */
  const known = new Map(), ramp = c => { if (typeof c !== "string") return c; if (!known.has(c)) { const b = hex(c), mix = (t, k) => b.map((v, i) => Math.round(v + (t[i] - v) * k)); known.set(c, [mix([22, 10, 40], 0.76), mix([30, 14, 52], 0.46), mix([40, 20, 60], 0.14), mix([255, 236, 170], 0.24), mix([255, 248, 214], 0.56)]); } return known.get(c); };
  const GREEN = set("16301f 265a2f 43893a 74b548 b4de6c"), HIDE = set("2b1712 54301f 80502c ac7440 d8a565"), STEEL = set("262c40 51607d 8797b2 c2cfde f6fafd"), GOLD = set("5a2f10 9a5a18 d8952a f7c84a fff1a0"), SAND = set("7a3d1c b56a2c e0a048 f6cf7a fff0b8"), BONE = set("4a3f45 8b7c72 c4b596 ebe0bd fffbe6"), DARK = set("0c0a14 15121f 221c2e 30283c 40364c"), WOOD = set("2a130e 57291a 87451f b56a2c dc9748"), PINK = set("5a1030 9a2348 d2476a f07f92 ffbcc0"), BLUE = set("121c44 20397c 2f62b8 559bdc a3d8f6"), FIRE = set("8a1c14 d9431e ff8a22 ffd04a fff6b8"), MOUTH = [60, 14, 32], WHITE = [255, 255, 255];

  function pad() {
    const c = new Uint8ClampedArray(N * N * 4), S = { c };
    const has = (x, y) => x >= 0 && y >= 0 && x < N && y < N && c[(y * N + x) * 4 + 3] > 0, px = (x, y, q) => { if (x < 0 || y < 0 || x >= N || y >= N) return; const k = (y * N + x) * 4; c[k] = q[0]; c[k + 1] = q[1]; c[k + 2] = q[2]; c[k + 3] = 255; };
    /* f(x, y) gives the direction a spot faces, or null outside the shape. A dark rim keeps a limb apart from what lies behind it. */
    function lay(x0, y0, x1, y1, f, rmp, o = {}) {
      const r = ramp(rmp), hit = []; x0 = Math.max(0, Math.floor(x0)); y0 = Math.max(0, Math.floor(y0)); x1 = Math.min(N - 1, Math.ceil(x1)); y1 = Math.min(N - 1, Math.ceil(y1)); const w = x1 - x0 + 1, m = new Set();
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { if (o.clip && !o.clip(x, y)) continue; const n = f(x + 0.5, y + 0.5); if (n) { hit.push([x, y, n]); m.add(y * N + x); } }
      if (o.edge !== false) for (const [x, y] of hit) for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (!m.has((y + b) * N + x + a) && has(x + a, y + b)) px(x + a, y + b, r[0]);
      for (const [x, y, n] of hit) { const v = Math.max(0, Math.min(1, n[0] * L[0] + n[1] * L[1] + n[2] * L[2])) * 0.92 + 0.08 + (o.lift || 0); px(x, y, r[Math.max(0, Math.min(4, Math.floor(v * 5 + BAYER[(y % 4) * 4 + x % 4])))]); }
    }
    S.ball = (x, y, rx, ry, r, o = {}) => { const a = o.rot || 0, q = Math.cos(a), s = Math.sin(a), R = Math.max(rx, ry) + 1; lay(x - R, y - R, x + R, y + R, (X, Y) => { const u = ((X - x) * q + (Y - y) * s) / rx, v = (-(X - x) * s + (Y - y) * q) / ry, d = u * u + v * v; return d <= 1 ? [u * q - v * s, u * s + v * q, Math.sqrt(1 - d)] : null; }, r, o); };
    S.limb = (x0, y0, x1, y1, r0, r1, r, o) => { const dx = x1 - x0, dy = y1 - y0, l = dx * dx + dy * dy + 1e-9, R = Math.max(r0, r1) + 1; lay(Math.min(x0, x1) - R, Math.min(y0, y1) - R, Math.max(x0, x1) + R, Math.max(y0, y1) + R, (X, Y) => { const t = Math.max(0, Math.min(1, ((X - x0) * dx + (Y - y0) * dy) / l)), q = r0 + (r1 - r0) * t, u = (X - x0 - dx * t) / q, v = (Y - y0 - dy * t) / q, d = u * u + v * v; return d <= 1 ? [u, v, Math.sqrt(1 - d)] : null; }, r, o); };
    S.path = (P, r0, r1, r, o = {}) => { const n = P.length - 1; for (let i = 0; i < n; i++) S.limb(...P[i], ...P[i + 1], r0 + (r1 - r0) * i / n, r0 + (r1 - r0) * (i + 1) / n, r, i ? { ...o, edge: false } : o); };
    S.poly = (P, r, tone = 0.6, fall = 0, o) => { const xs = P.map(p => p[0]), ys = P.map(p => p[1]), a = Math.min(...ys), h = Math.max(...ys) - a + 1e-9; lay(Math.min(...xs), a, Math.max(...xs), a + h, (X, Y) => { let q = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) if ((P[i][1] > Y) !== (P[j][1] > Y) && X < (P[j][0] - P[i][0]) * (Y - P[i][1]) / (P[j][1] - P[i][1]) + P[i][0]) q = !q; const v = tone - fall * (Y - a) / h; return q ? [v * L[0], v * L[1], v * L[2]] : null; }, r, o); };
    S.dot = (x, y, q, w = 1, h = 1) => { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) px(Math.round(x) + i, Math.round(y) + j, q); };
    S.line = (x0, y0, x1, y1, q) => { const n = Math.round(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))) || 1; for (let i = 0; i <= n; i++) px(Math.round(x0 + (x1 - x0) * i / n), Math.round(y0 + (y1 - y0) * i / n), q); };
    S.each = f => { for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const k = (y * N + x) * 4; if (c[k + 3]) f(k, x, y); } };
    S.done = (line = OUT) => { const rim = []; for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (!has(x, y) && (has(x - 1, y) || has(x + 1, y) || has(x, y - 1) || has(x, y + 1))) rim.push([x, y]); for (const [x, y] of rim) px(x, y, line); return c; };
    return S;
  }
  const up = f => [0, 1, 1, 0][f], sway = f => [0, 0, 1, 1][f];

  /* ---------- characters ---------- */
  const RACE = {
    human: { skin: "#e8b48c", hair: "#6e3a1c", cut: "short" }, elf: { skin: "#f0cda8", hair: "#e8c868", cut: "long", ears: 7, w: -1 }, "half-elf": { skin: "#e6b690", hair: "#a8602f", cut: "long", ears: 5 }, dwarf: { skin: "#dea078", hair: "#c0602a", cut: "short", beard: 2, d: 7, w: 2.5 },
    halfling: { skin: "#eebd94", hair: "#8a4f28", cut: "wild", d: 11, w: -0.5 }, gnome: { skin: "#e8b08a", hair: "#e8eaf2", cut: "wild", d: 11, w: -0.5, ears: 5, beard: 1, nose: 1 }, goliath: { skin: "#a3adb8", w: 3, d: -2, marks: "#5f7086" }, orc: { skin: "#6f9a68", hair: "#23262c", cut: "knot", ears: 5, tusks: 1, w: 2.5 }, "half-orc": { skin: "#8aa57a", hair: "#23262c", cut: "knot", ears: 4, tusks: 1, w: 2 },
    tiefling: { skin: "#c9545a", hair: "#2a2038", cut: "long", ears: 5, horns: 1, tail: 1, eye: "#ffd23f" }, dragonborn: { skin: "#3f86b8", snout: 1, tail: 1, w: 2, eye: "#ffd23f" }
  };
  const WEAR = {
    barbarian: { cloth: null, legs: "#6a4228", kilt: HIDE, hold: "axe", fur: 1, paint: "#3f7fd0" }, bard: { cloth: "#a0408a", legs: "#4a2f5a", trim: GOLD, hat: "cap", hold: "lute" }, cleric: { cloth: "#ece2c8", robe: 1, trim: GOLD, hat: "mitre", hold: "mace", off: "sun" }, druid: { cloth: "#5f7a45", robe: 1, trim: WOOD, hat: "leaves", hold: "branch" },
    fighter: { cloth: STEEL, legs: STEEL, plate: 1, hat: "helm", plume: "#c43c3c", hold: "sword", off: "shield" }, monk: { cloth: "#e08a30", legs: "#b06a24", trim: "#7a3a1c", hat: "band", hold: "fists" }, paladin: { cloth: "#e2e8f2", legs: "#c8d0de", plate: 1, trim: GOLD, hat: "helm", helm: GOLD, plume: "#3f7fd0", cape: "#2f62b8", hold: "hammer", off: "kite" }, ranger: { cloth: "#7a5a38", legs: "#4a4030", hat: "hood", hood: "#4f8045", cape: "#4f8045", hold: "bow" },
    rogue: { cloth: "#3c4258", legs: "#2c3044", hat: "hood", hood: "#3c4258", mask: "#a8323a", cape: "#2c3044", hold: "daggers" }, sorcerer: { cloth: "#b8343c", robe: 1, trim: GOLD, hat: "circlet", glow: "#ff9a2e", hold: "flame" }, warlock: { cloth: "#5a3a86", robe: 1, trim: "#9df05a", hat: "hood", hood: "#5a3a86", glow: "#9df05a", hold: "hex" }, wizard: { cloth: "#3f58b0", robe: 1, trim: GOLD, hat: "point", hold: "staff" }
  };
  function hero(f, r, w) {
    const s = pad(), b = up(f), j = sway(f), d = r.d || 0, k = r.w || 0, skin = ramp(r.skin), hair = r.hair && ramp(r.hair), cloth = w.cloth ? ramp(w.cloth) : skin, trim = w.trim && ramp(w.trim), y = d + b, X = 32;
    const small = d > 9 ? 1 : 0, hip = 44 + d * 0.8, sh = 28 + y + small * 2, W = 7 + k - small, hy = 17 + y, handR = [49 + k * 0.6 - small, 36 + y - j], handL = [15 - k * 0.6 + small, 38 + y];
    /* `back` and `more` are extra painting behind and in front of the body, for creatures that share it. */
    const at = { X, hy, sh, hip, W, handR, handL, b, j, skin, cloth, f }, end = () => { if (w.more) w.more(s, at); return s.done(w.line); }; if (w.back) w.back(s, at);
    if (r.tail) s.path([[36, hip + 2], [46, hip + 7], [53, hip + 5 - j], [56, hip - 1 - j]], 2.6, 1, skin);
    if (w.cape) s.poly([[X - W - 3, sh - 2], [X + W + 3, sh - 2], [X + W + 7 + j, 55 + small], [X + 4, 53 + small], [X, 56], [X - 4, 53 + small], [X - W - 7, 55 + small]], w.cape, 0.5, 0.3);
    if (w.hold === "bow") { s.poly([[X - 12, sh - 9], [X - 6, sh - 11], [X - 2, sh + 5], [X - 7, sh + 7]], HIDE, 0.6); for (const q of [-11, -9, -7]) { s.line(X + q, sh - 14, X + q + 1, sh - 9, BONE[3]); s.dot(X + q - 1, sh - 15, PINK[2], 3, 2); } }
    if (r.cut === "long" && w.hat !== "hood") s.poly([[X - 11, hy - 3], [X + 11, hy - 3], [X + 12, hy + 14], [X + 6, hy + 17], [X - 6, hy + 17], [X - 12, hy + 14]], hair, 0.45, 0.2);
    // legs and body
    const leg = w.robe ? cloth : ramp(w.legs || "#5a4634"), boot = w.plate ? ramp(w.legs) : HIDE;
    for (const m of [-1, 1]) { s.limb(X + m * (3.6 + k * 0.3), hip, X + m * (6 + k * 0.4), 55, 3.3 + k * 0.2, 2.8, leg); s.ball(X + m * (7.6 + k * 0.4), 58, 4.6, 2.7, boot); }
    if (w.robe) { s.poly([[X - W + 1, hip - 6], [X + W - 1, hip - 6], [X + W + 5 + j, 57], [X - W - 5, 57]], cloth, 0.8, 0.35); s.line(X - 3, hip, X - 5, 55, cloth[1]); s.line(X + 4, hip + 2, X + 6, 55, cloth[1]); if (trim) s.poly([[X - W - 5, 54.5], [X + W + 5 + j, 54.5], [X + W + 5 + j, 57.5], [X - W - 5, 57.5]], trim, 0.65); }
    s.ball(X, sh + 5, W + 1.4, 8.4, cloth); s.ball(X, hip - 3, W, 5.4, cloth, { edge: false });
    if (w.kilt) s.poly([[X - W - 1, hip - 3], [X + W + 1, hip - 3], [X + W + 3, hip + 7], [X + 4, hip + 5], [X, hip + 8], [X - 4, hip + 5], [X - W - 3, hip + 7]], w.kilt, 0.7, 0.3);
    if (w.plate) { s.line(X, sh, X, hip - 5, cloth[1]); s.poly([[X - W, hip - 2], [X + W, hip - 2], [X + W + 2, hip + 4], [X, hip + 6], [X - W - 2, hip + 4]], cloth, 0.6, 0.3); }
    if (!w.cloth) { s.line(X - 4, sh + 5, X + 4, sh + 5, skin[1]); s.line(X, sh + 2, X, sh + 9, skin[1]); s.line(X - W, sh - 1, X + W - 1, hip - 5, HIDE[1]); s.line(X - W, sh, X + W - 2, hip - 5, HIDE[2]); }
    if (w.hold === "fists") { s.line(X - 5, sh - 1, X + 3, hip - 6, trim[2]); s.line(X + 5, sh - 1, X + 1, sh + 4, trim[2]); }
    s.poly([[X - W - 0.6, hip - 5], [X + W + 0.6, hip - 5], [X + W + 0.6, hip - 2.4], [X - W - 0.6, hip - 2.4]], trim && !w.plate ? trim : WOOD, 0.55); s.dot(X - 2, hip - 5, GOLD[3], 4, 3); s.dot(X - 1, hip - 4, GOLD[1], 2, 1);
    if (w.robe && trim && w.hat !== "mitre") { s.line(X - 4, sh - 2, X, sh + 4, trim[3]); s.line(X + 4, sh - 2, X, sh + 4, trim[3]); } if (w.hat === "mitre") { s.dot(X - 1, sh, GOLD[2], 2, 8); s.dot(X - 3, sh + 2, GOLD[2], 6, 2); }
    // head
    if (r.ears && !["hood", "helm"].includes(w.hat)) for (const m of [-1, 1]) s.poly([[X + m * 7, hy - 2], [X + m * (8 + r.ears), hy - 4 - r.ears * 0.4], [X + m * 8, hy + 4]], skin, m < 0 ? 0.75 : 0.5);
    if (r.horns && w.hat !== "point" && w.hat !== "mitre") for (const m of [-1, 1]) s.path([[X + m * 6, hy - 7], [X + m * 11, hy - 10], [X + m * 12, hy - 15]], 2, 0.8, DARK);
    s.ball(X, hy, 9.2, 9.2, skin, { lift: 0.17 }); if (r.tusks || r.w > 2) s.ball(X, hy + 4.5, 7.6, 5, skin, { edge: false, lift: 0.17 });
    if (r.marks) { const q = hex(r.marks); s.line(X + 5, hy - 8, X + 6, hy - 3, q); s.line(X - 6, hy + 3, X - 4, hy + 6, q); }
    if (r.snout) { s.ball(X, hy + 4.5, 7, 5.4, skin, { lift: 0.2 }); for (const m of [-1, 1]) s.poly([[X + m * 8, hy + 1], [X + m * 13, hy + 4], [X + m * 8, hy + 8]], skin, 0.5); s.dot(X - 3, hy + 2, OUT); s.dot(X + 2, hy + 2, OUT); s.line(X - 6, hy + 6, X + 5, hy + 6, skin[0]); s.dot(X - 5, hy + 7, WHITE, 1, 2); s.dot(X + 4, hy + 7, WHITE, 1, 2); if (!["hood", "helm", "point", "mitre"].includes(w.hat)) { for (const m of [-1, 1]) s.path([[X + m * 5, hy - 7], [X + m * 9, hy - 11], [X + m * 10, hy - 15]], 2.4, 0.8, SAND); for (const v of [-9, -6]) s.poly([[X - 2, hy + v + 2], [X + 2, hy + v + 2], [X, hy + v - 3]], SAND, 0.7); } }
    const eye = w.glow ? hex(w.glow) : r.eye ? hex(r.eye) : WHITE;
    for (const m of [-1, 1]) { const x = m < 0 ? X - 5 : X + 2; s.dot(x, hy - 1, eye, 3, 3); if (!w.glow) s.dot(m < 0 ? x + 1 : x + 1, hy - 1, OUT, 1, 3); else s.dot(x + 1, hy, WHITE); s.dot(x, hy - 3, hair && w.hat !== "helm" ? hair[0] : skin[0], 3, 1); }
    if (w.paint) { const q = hex(w.paint); s.dot(X - 7, hy + 3, q, 3, 1); s.dot(X + 4, hy + 3, q, 3, 1); s.dot(X - 6, hy + 5, q, 2, 1); s.dot(X + 4, hy + 5, q, 2, 1); }
    if (!r.snout) { s.dot(X - 1, hy + 2, r.nose ? skin[3] : skin[1], 2, r.nose ? 3 : 1); if (r.nose) s.dot(X - 1, hy + 4, skin[1], 2, 1); s.dot(X - 2, hy + 6, MOUTH, 4, 1); if (r.tusks) { s.dot(X - 4, hy + 4, BONE[4], 1, 3); s.dot(X + 3, hy + 4, BONE[4], 1, 3); } }
    if (hair && w.hat !== "hood") {
      const cap = (rx, ry, low) => s.ball(X, hy - 2, rx, ry, hair, { lift: 0.06, clip: (x, q) => q < hy - 5 + (Math.abs(x + 0.5 - X) > 6.5 ? low : 0), edge: false });
      if (r.cut === "knot") { s.ball(X, hy - 8, 5, 2.6, hair); s.ball(X, hy - 13, 3, 3.4, hair); } else { cap(10, 9, r.cut === "long" ? 14 : 5); if (r.cut === "wild" && !w.hat) for (const q of [-9, -5, 0, 5, 9]) s.ball(X + q, hy - 8 + Math.abs(q) * 0.35, 3.2, 3, hair, { edge: false }); if (r.cut === "wild") for (const m of [-1, 1]) s.ball(X + m * 9, hy - 1, 2.6, 3.6, hair); }
    }
    if (r.beard && !w.mask) { if (r.beard > 1) { s.poly([[X - 9, hy + 2], [X - 4, hy + 4], [X + 4, hy + 4], [X + 9, hy + 2], [X + 7, hy + 13], [X, hy + 19], [X - 7, hy + 13]], hair, 0.85, 0.35); s.line(X - 3, hy + 8, X - 2, hy + 15, hair[1]); s.line(X + 3, hy + 8, X + 2, hy + 15, hair[1]); s.dot(X - 2, hy + 5, MOUTH, 4, 1); } else s.poly([[X - 5, hy + 7], [X + 5, hy + 7], [X, hy + 15]], hair, 0.85, 0.2); }
    // headgear
    if (w.hat === "hood") { const q = ramp(w.hood); s.ball(X, hy - 1, 11.6, 12, q, { clip: (x, v) => ((x + 0.5 - X) / 7.6) ** 2 + ((v + 0.5 - hy - 1.5) / 7.6) ** 2 > 1 && v < hy + 10 }); for (let v = hy - 6; v < hy - 3; v++) for (let u = X - 7; u < X + 7; u++) if (((u + 0.5 - X) / 7.6) ** 2 + ((v + 0.5 - hy - 1.5) / 7.6) ** 2 <= 1) s.dot(u, v, q[0]); }
    if (w.mask) s.poly([[X - 8, hy + 3], [X + 8, hy + 3], [X + 6, hy + 10], [X, hy + 12], [X - 6, hy + 10]], w.mask, 0.75, 0.3);
    if (w.hat === "helm") { const q = ramp(w.helm || STEEL); if (w.plume) s.path([[X + 1, hy - 11], [X + 6, hy - 14 - j * 0.6], [X + 11, hy - 11], [X + 13, hy - 5]], 3, 1.6, w.plume); s.ball(X, hy - 2, 10.6, 10, q, { clip: (x, v) => v < hy - 3 || Math.abs(x + 0.5 - X) > 6.6 && v < hy + 6 }); s.dot(X - 1, hy - 4, q[3], 2, 6); s.dot(X + 1, hy - 4, q[1], 1, 6); s.line(X - 10, hy - 4, X + 9, hy - 4, q[1]); }
    if (w.hat === "cap") { s.poly([[X - 12, hy - 4], [X - 9, hy - 9], [X + 8, hy - 11], [X + 13, hy - 5]], cloth, 0.85, 0.2); s.poly([[X - 13, hy - 5], [X + 13, hy - 6], [X + 12, hy - 3.5], [X - 12, hy - 3.5]], cloth, 0.4); s.path([[X + 6, hy - 8], [X + 11, hy - 14], [X + 16, hy - 15 - j]], 1.8, 1, GOLD); }
    if (w.hat === "mitre") { s.poly([[X - 9, hy - 5], [X - 8, hy - 11], [X, hy - 18], [X + 8, hy - 11], [X + 9, hy - 5]], cloth, 0.95, 0.35); s.poly([[X - 9.5, hy - 7], [X + 9.5, hy - 7], [X + 9.5, hy - 4], [X - 9.5, hy - 4]], GOLD, 0.7); s.dot(X - 1, hy - 14, GOLD[2], 2, 6); s.dot(X - 3, hy - 12, GOLD[2], 6, 2); }
    if (w.hat === "leaves") for (const [q, v, a] of [[-10, -4, -0.7], [-7, -8, -1.1], [-3, -10, -1.4], [1, -10, -1.7], [5, -9, -2], [9, -5, -2.4]]) s.ball(X + q, hy + v, 4, 1.9, "#69b045", { rot: a });
    if (w.hat === "band") { s.poly([[X - 9.5, hy - 7], [X + 9.5, hy - 7], [X + 9.5, hy - 4], [X - 9.5, hy - 4]], trim, 0.75); s.path([[X + 9, hy - 5], [X + 14, hy - 3 + j], [X + 17, hy + 1 + j]], 1.5, 1, trim); }
    if (w.hat === "circlet") { s.line(X - 9, hy - 5, X + 8, hy - 5, GOLD[3]); s.line(X - 9, hy - 4, X + 8, hy - 4, GOLD[1]); s.ball(X, hy - 5.5, 2.2, 2.6, PINK); }
    if (w.hat === "crown") { s.poly([[X - 9, hy - 5], [X - 10, hy - 13], [X - 5, hy - 9], [X, hy - 15], [X + 5, hy - 9], [X + 10, hy - 13], [X + 9, hy - 5]], GOLD, 0.8, 0.2); s.dot(X - 1, hy - 8, PINK[2], 2, 2); }
    if (w.hat === "point") { s.poly([[X - 8, hy - 5], [X - 5, hy - 13], [X + 3, hy - 16], [X + 13, hy - 17 + j], [X + 7, hy - 11], [X + 8, hy - 5]], cloth, 0.85, 0.35); s.ball(X, hy - 5, 14, 2.9, cloth); s.line(X - 8, hy - 7, X + 8, hy - 7, GOLD[3]); s.dot(X - 2, hy - 12, GOLD[3], 1, 3); s.dot(X - 3, hy - 11, GOLD[3], 3, 1); }
    // left arm and what it holds
    const sleeve = w.cloth ? cloth : skin, sx = W + 1.5, arm = (m, hand, t) => { s.path([[X + m * sx, sh + 1], [X + m * (sx + 5), sh + 8], hand], 3.1 + k * 0.25, 2.4 + k * 0.15, sleeve); if (w.plate || w.fur) s.ball(X + m * (sx + 0.5), sh - 0.5, 4.6, 3.9, w.fur ? HIDE : trim || cloth); s.ball(hand[0], hand[1], 2.7, 2.6, t || skin); };
    if (w.hold === "lute") { arm(-1, [X - 8, sh + 12]); s.limb(X + 5, sh + 9, X + 20, sh - 3, 1.5, 1.3, WOOD); s.ball(X - 1, sh + 13, 8.4, 6.8, set("4a2010 8a4a1c c9803a eab060 ffe0a0"), { rot: -0.6 }); s.ball(X - 0.5, sh + 12.5, 2, 2, DARK, { edge: false }); s.line(X - 5, sh + 16, X + 19, sh - 3, BONE[3]); s.poly([[X + 18, sh - 4], [X + 22, sh - 8], [X + 25, sh - 5], [X + 21, sh - 1]], WOOD, 0.6); arm(1, [X + 13, sh + 5 + j]); return end(); }
    if (w.hold === "fists") { arm(-1, [X - 13, sh + 1 - j], BONE); arm(1, [X + 14, sh + 5 + j], BONE); return end(); }
    if (w.hold === "axe") {
      const [x, v] = handR; s.line(x - 3, 57, x + 3, v - 24, WOOD[0]); s.limb(x - 3, 56, x + 3, v - 24, 1.2, 1.2, WOOD); for (const m of [-1, 1]) s.poly([[x + 2 + m, v - 22], [x + 2 + m * 8, v - 26], [x + 2 + m * 9.5, v - 18], [x + 2 + m * 7, v - 11], [x + 2 + m, v - 15]], STEEL, m < 0 ? 0.95 : 0.7, 0.3); arm(1, [x, v]); arm(-1, handL); return end(); }
    arm(-1, handL);
    const [lx, ly] = handL, glowball = (x, v, r2) => { s.ball(x, v, 3.6 + j * 0.5, 3.6 + j * 0.5, r2); s.dot(x - 1, v - 1, WHITE, 2, 2); };
    if (w.off === "shield") { s.ball(lx - 1, ly + 1, 8.6, 9.4, BLUE); s.line(lx - 1, ly - 8, lx - 1, ly + 9, STEEL[3]); s.line(lx - 9, ly + 1, lx + 7, ly + 1, STEEL[3]); s.ball(lx - 0.5, ly + 1.5, 2.6, 2.6, GOLD); }
    if (w.off === "kite" || w.off === "sun") { const q = w.off === "kite" ? BLUE : ramp("#ece2c8"); s.poly([[lx - 9, ly - 8], [lx - 1, ly - 10], [lx + 7, ly - 8], [lx + 6, ly + 4], [lx - 1, ly + 12], [lx - 8, ly + 4]], q, 0.85, 0.35); s.ball(lx - 0.5, ly - 0.5, 3, 3, GOLD); for (const [a, c] of [[0, -6], [0, 5], [-6, 0], [5, 0], [-4, -4], [3, -4], [-4, 3], [3, 3]]) s.dot(lx - 1 + a, ly - 1 + c, GOLD[3], 1 + (a === 0), 1 + (c === 0)); }
    if (w.hold === "daggers") { s.poly([[lx - 1.5, ly + 1], [lx + 2, ly + 1], [lx - 1, ly + 13]], STEEL, 0.95); s.line(lx - 3, ly + 1, lx + 3, ly + 1, GOLD[2]); s.ball(lx, ly, 2.6, 2.4, skin); }
    if (w.hold === "hex") { s.poly([[lx - 7, ly - 5], [lx + 4, ly - 7], [lx + 6, ly + 4], [lx - 5, ly + 6]], "#6a2f3a", 0.75, 0.2); s.line(lx + 5, ly - 6, lx + 7, ly + 4, BONE[3]); s.ball(lx - 0.5, ly - 0.5, 2, 2, "#9df05a"); }
    // right arm and weapon
    const [x, v] = handR;
    if (w.hold === "sword") { s.poly([[x - 1, v - 3], [x + 2.6, v - 2], [x + 8, v - 22], [x + 7, v - 25], [x + 4, v - 22]], STEEL, 0.98, 0.1); s.line(x - 3, v - 4, x + 5, v - 2, GOLD[3]); s.line(x - 3, v - 3, x + 5, v - 1, GOLD[1]); }
    if (w.hold === "daggers") { s.poly([[x - 1, v - 2], [x + 2.6, v - 1], [x + 5, v - 14]], STEEL, 0.95); s.line(x - 3, v - 3, x + 4, v - 1, GOLD[2]); }
    if (w.hold === "mace") { s.limb(x, v + 5, x + 3, v - 13, 1.2, 1.2, WOOD); s.ball(x + 3.5, v - 16, 4.8, 4.8, GOLD); for (const [a, c] of [[-6, 0], [6, 0], [0, -6], [-4, -4], [4, -4]]) s.dot(x + 3 + a, v - 17 + c, GOLD[4], 2, 2); }
    if (w.hold === "hammer") { s.limb(x, v + 7, x + 3, v - 15, 1.3, 1.3, WOOD); s.poly([[x - 6, v - 22], [x + 11, v - 24], [x + 12, v - 15], [x - 5, v - 13]], STEEL, 0.95, 0.35); s.line(x - 2, v - 22, x - 1, v - 14, GOLD[3]); s.line(x + 7, v - 23, x + 8, v - 15, GOLD[3]); }
    if (w.hold === "spear") { s.limb(x - 2, 57, x + 3, v - 20, 1.1, 1.1, WOOD); s.poly([[x, v - 20], [x + 6, v - 20], [x + 4, v - 30]], STEEL, 0.95); }
    if (w.hold === "bow") { s.path([[x - 4, v - 17], [x + 4, v - 12], [x + 6, v], [x + 3, v + 12], [x - 5, v + 17]], 1.5, 1.4, WOOD); s.line(x - 5, v - 17, x - 6, v + 17, BONE[3]); s.line(x - 14, v, x + 8, v, BONE[2]); s.poly([[x + 7, v - 2], [x + 12, v + 0.5], [x + 7, v + 3]], STEEL, 0.9); }
    if (w.hold === "staff") { s.limb(x - 1, 58, x + 2, v - 17, 1.3, 1.3, WOOD); s.path([[x + 2, v - 17], [x - 2, v - 21], [x, v - 25]], 1.2, 0.9, WOOD); s.path([[x + 2, v - 17], [x + 7, v - 20], [x + 6, v - 25]], 1.2, 0.9, WOOD); s.poly([[x + 2.5, v - 28 - j], [x + 6, v - 22 - j], [x + 2.5, v - 17 - j], [x - 1, v - 22 - j]], set("1a5a7a 2f9ac0 5fd0ea b0f2ff ffffff"), 0.85, 0.3); }
    if (w.hold === "branch") { s.path([[x - 1, 58], [x + 1, v], [x - 1, v - 10], [x + 3, v - 18]], 1.5, 1.4, WOOD); s.path([[x, v - 11], [x + 6, v - 15]], 1.1, 0.8, WOOD); for (const [a, c, q] of [[-1, -20, -2.4], [6, -21, -0.8], [3, -24 - j * 0.6, -1.6], [8, -16, -0.3]]) s.ball(x + a, v + c, 3.6, 1.9, "#7ccc4a", { rot: q }); }
    if (w.hold === "club") { s.limb(x, v + 3, x + 5, v - 16, 1.6, 4, WOOD); s.dot(x + 3, v - 14, WOOD[4], 2, 2); }
    arm(1, handR);
    if (w.hold === "flame") { s.poly([[x - 5, v - 2], [x - 5, v - 9], [x - 2, v - 13], [x - 1 + j, v - 19 - j], [x + 3, v - 12], [x + 5, v - 13], [x + 5, v - 4], [x + 2, v - 1]], FIRE, 0.42, -0.1); s.poly([[x - 2, v - 3], [x - 2, v - 8], [x + 1, v - 12 - j], [x + 3, v - 6], [x + 2, v - 2]], FIRE, 0.95); }
    if (w.hold === "hex") { glowball(x, v - 8 - j, set("1f5a2a 3fa040 7fe04a c8ff8a ffffe0")); s.dot(x - 6, v - 11 + j, hex("#9df05a")); s.dot(x + 6, v - 13 - j, hex("#9df05a")); }
    return end();
  }

  /* ---------- creatures ---------- */
  function goblin(f, c) {
    const s = pad(), b = up(f), w = sway(f), g = GREEN;
    s.limb(27, 46, 24, 56, 3.4, 2.6, g); s.ball(22, 58.6, 5.4, 2.8, HIDE); s.limb(37, 46, 40, 56, 3.4, 2.6, g); s.ball(42.5, 58.6, 5.4, 2.8, HIDE);
    s.poly([[23, 32 + b], [41, 32 + b], [45, 50], [40, 48], [37, 52], [32, 49], [27, 52], [24, 48], [19, 50]], HIDE, 0.75, 0.35); s.ball(32, 38 + b, 9.5, 8, HIDE); s.poly([[22, 43 + b], [42, 43 + b], [43, 46 + b], [21, 46 + b]], WOOD, 0.5); s.dot(30, 43 + b, GOLD[3], 4, 3); s.dot(31, 44 + b, GOLD[1], 2, 1); s.line(25, 33 + b, 38, 42 + b, WOOD[0]); s.line(25, 34 + b, 37, 43 + b, WOOD[2]);
    s.path([[41, 35 + b], [48, 40 + b], [52, 33 + b - w]], 3, 2.6, g); s.poly([[51, 30 + b - w], [54, 30 + b - w], [58, 12 + b - w], [55, 14 + b - w]], STEEL, 0.95); s.line(49, 30 + b - w, 57, 32 + b - w, GOLD[3]); s.ball(52.5, 33 + b - w, 2.8, 2.6, g);
    for (const m of [-1, 1]) { s.poly([[32 + m * 9, 14 + b], [32 + m * 28, 6 + b + w], [32 + m * 22, 18 + b], [32 + m * 9, 24 + b]], g, m < 0 ? 0.72 : 0.45, 0.2); s.poly([[32 + m * 11, 17 + b], [32 + m * 24, 9 + b + w], [32 + m * 19, 17 + b], [32 + m * 11, 21 + b]], PINK, 0.5, 0.1, { edge: false }); }
    s.ball(32, 19 + b, 12.5, 11, g); s.ball(32, 26 + b, 8.5, 5.5, g, { edge: false }); for (const q of [0, -1]) { s.line(22 - q, 14 + b, 28, 17 + b + q, g[0]); s.line(42 + q, 14 + b, 36, 17 + b + q, g[0]); }
    for (const x of [24, 36]) { s.dot(x, 18 + b, [255, 224, 74], 4, 3); s.dot(x, 18 + b, [255, 246, 170]); s.dot(x + 2, 18 + b, OUT, 1, 3); }
    s.ball(32, 23 + b, 2.6, 3.8, g, { lift: 0.12 }); s.dot(26, 28 + b, MOUTH, 13, 2); for (const x of [27, 30, 34]) s.dot(x, 28 + b, BONE[4]); s.dot(37, 28 + b, BONE[4], 1, 2);
    if (c.crown) { s.poly([[23, 11 + b], [22, 3 + b], [27, 7 + b], [32, 1 + b], [37, 7 + b], [42, 3 + b], [41, 11 + b]], GOLD, 0.8, 0.2); s.dot(31, 7 + b, PINK[2], 2, 2); }
    s.path([[23, 35 + b], [17, 41 + b]], 3, 2.6, g); s.ball(14, 44 + b, 9, 9.5, WOOD); for (const [x, a, q] of [[9, 38, 50], [14, 35, 53], [19, 38, 50]]) s.line(x, a + b, x, q + b, WOOD[1]); s.ball(14, 44 + b, 3.4, 3.4, STEEL); return s.done();
  }
  function kobold(f) {
    const s = pad(), b = up(f), j = sway(f), c = ramp("#b8623a"), belly = SAND;
    s.path([[38, 48], [47, 53], [54, 50], [57, 43 - j]], 3.6, 1, c); s.limb(48, 58, 13, 16 + b, 1.1, 1.1, WOOD); s.poly([[11, 18 + b], [16, 16 + b], [9, 6 + b]], STEEL, 0.95); s.line(11, 20 + b, 17, 17 + b, PINK[2]);
    s.limb(28, 47, 25, 55, 3.4, 2.4, c); s.ball(22.5, 58.4, 5, 2.4, c); s.limb(37, 47, 39, 55, 3.8, 2.6, c); s.ball(37, 58.4, 5, 2.4, c); for (const x of [18, 21, 33, 36]) s.dot(x, 59, BONE[4], 1, 1);
    s.ball(33, 41 + b, 7.4, 9.4, c); s.ball(30.5, 42 + b, 4.2, 7.4, belly, { edge: false }); s.poly([[25, 46 + b], [41, 46 + b], [42, 53], [37, 51], [33, 55], [28, 51], [25, 53]], "#4a6a8a", 0.7, 0.3);
    s.path([[38, 36 + b], [43, 41 + b], [37, 44 + b]], 2.6, 2, c); s.ball(36.5, 45 + b, 2.4, 2.2, c); for (const [x, a] of [[41, 13], [37, 9]]) s.poly([[x - 4, 21 + b], [x + 9, a + b], [x + 1, 24 + b]], BONE, 0.7); s.poly([[42, 24 + b], [53, 21 + b + j], [43, 31 + b]], c, 0.5);
    s.ball(35, 26 + b, 9.4, 8, c); s.limb(30, 28 + b, 18, 31 + b, 5, 3.6, c); s.dot(14, 33 + b, MOUTH, 13, 1); for (const x of [15, 18, 21, 24]) s.dot(x, 34 + b, BONE[4]); s.dot(16, 28 + b, OUT, 1, 1); s.ball(31.5, 23.5 + b, 3.2, 3.2, set("7a4a10 d8952a ffd83e ffee7a fffbd0")); s.dot(31, 21 + b, OUT, 1, 5); s.line(27, 19 + b, 34, 20 + b, c[0]);
    s.path([[29, 36 + b], [25, 40 + b], [31, 38 + b]], 2.6, 2, c); s.ball(31.5, 38.5 + b, 2.4, 2.2, c); return s.done();
  }
  function skeleton(f, o = {}) {
    const s = pad(), b = up(f), j = sway(f), B = BONE;
    for (const [a, k, e] of [[29, 26, 25], [35, 39, 40]]) { s.limb(a, 43, k, 50, 1.9, 1.5, B); s.ball(k, 50.5, 2.3, 2.1, B); s.limb(k, 51, e, 57, 1.6, 1.3, B); s.ball(e + (e < 32 ? -1.5 : 1.5), 59, 4, 1.9, B); }
    s.limb(32, 24 + b, 32, 41, 1.7, 1.7, B); s.ball(32, 42, 6.4, 3, B); s.dot(31, 42, DARK[1], 2, 1); s.poly([[24, 43], [40, 43], [41, 52], [37, 49], [34, 54], [30, 50], [26, 53], [23, 49]], BLUE, 0.55, 0.3);
    [8, 8.5, 7.6, 6].forEach((w, i) => { const y = 26 + i * 3.7 + b; s.path([[32 - w, y + 1], [32 - w * 0.55, y - 0.3], [32, y + 0.3], [32 + w * 0.55, y - 0.3], [32 + w, y + 1]], 1.15, 1.15, B); });
    s.dot(23, 24 + b, B[3], 19, 1); s.ball(23, 25 + b, 2.6, 2.3, B); s.ball(41, 25 + b, 2.6, 2.3, B); s.limb(41, 26 + b, 47, 33 + b, 1.6, 1.4, B); s.ball(47, 33.5 + b, 2, 1.9, B); s.limb(47, 33 + b, 51, 26 + b - j, 1.5, 1.3, B);
    s.poly([[50, 23 + b - j], [53, 24 + b - j], [60, 4 + b - j], [59, 1 + b - j], [56, 3 + b - j]], STEEL, 0.9); s.line(47, 22 + b - j, 55, 25 + b - j, GOLD[2]); s.line(47, 23 + b - j, 55, 26 + b - j, GOLD[1]); s.ball(51, 27 + b - j, 2.4, 2.1, B);
    s.limb(23, 26 + b, 17, 33 + b, 1.6, 1.4, B); s.poly([[6, 29 + b], [14, 27 + b], [22, 29 + b], [21, 42 + b], [14, 49 + b], [7, 42 + b]], BLUE, 0.72, 0.3); s.line(14, 28 + b, 14, 47 + b, STEEL[3]); s.line(7, 35 + b, 21, 35 + b, STEEL[3]); s.dot(13, 34 + b, GOLD[3], 3, 3);
    s.poly([[26, 17 + b + j], [38, 17 + b + j], [37, 23 + b + j], [27, 23 + b + j]], B, 0.5); s.ball(32, 11 + b, 10, 9, B); s.poly([[25, 14 + b], [39, 14 + b], [38, 19 + b], [26, 19 + b]], B, 0.72, 0, { edge: false });
    for (const x of [25, 34]) { s.dot(x, 10 + b, DARK[0], 5, 5); s.dot(x, 10 + b, B[2]); s.dot(x + 4, 14 + b, B[1]); s.dot(x + 2, 12 + b, [255, 76, 60], 2, 2); s.dot(x + 2, 12 + b, [255, 214, 150]); }
    s.dot(31, 15 + b, DARK[0], 2, 2); for (const x of [27, 29, 31, 33, 35, 37]) s.dot(x, 18 + b, DARK[1], 1, 2); s.dot(27, 20 + b, DARK[0], 10, 1); s.line(37, 3 + b, 34, 7 + b, B[1]); if (o.more) o.more(s, b, j); return s.done();
  }
  function zombie(f) {
    const s = pad(), b = up(f), j = sway(f), c = ramp("#7f9a78"), t = ramp("#6a5a72");
    s.limb(35, 46, 38, 56, 3.4, 2.6, "#4a4658"); s.ball(39, 58.4, 4.8, 2.6, c); s.limb(28, 46, 24, 55, 3.4, 2.6, "#4a4658"); s.ball(22, 58.4, 4.8, 2.6, c); s.dot(22, 50, BONE[4], 3, 3);
    s.poly([[23, 28 + b], [42, 28 + b], [44, 48], [40, 46], [37, 50], [33, 47], [29, 51], [25, 47], [21, 49]], t, 0.7, 0.35); s.ball(33, 35 + b, 9.4, 8.4, t); s.poly([[34, 34 + b], [41, 33 + b], [40, 42 + b], [35, 42 + b]], "#7a2430", 0.4); for (const q of [35, 38, 41]) s.dot(35, q + b, BONE[4], 5, 1);
    s.path([[41, 31 + b], [32, 36 + b], [20, 34 + b - j]], 3.2, 2.5, c); s.path([[24, 31 + b], [16, 32 + b], [8, 28 + b + j]], 3.2, 2.5, c); s.poly([[21, 28 + b], [28, 28 + b], [22, 36 + b], [17, 34 + b]], t, 0.8); for (const [x, y] of [[5, 27 + j], [18, 33 - j]]) { s.ball(x + 1, y + b + 0.5, 2.8, 2.4, c); for (const q of [-1, 1, 3]) s.line(x - 1, y + q + b, x - 4, y + q + b + 1, c[3]); }
    s.ball(33, 17 + b, 9.4, 9.6, c, { rot: 0.2 }); s.ball(31, 23 + b, 6.6, 4.4, c, { edge: false }); s.poly([[36, 6 + b], [42, 10 + b], [40, 15 + b], [35, 12 + b]], PINK, 0.45); s.dot(26, 15 + b, [240, 244, 210], 4, 4); s.dot(27, 17 + b, OUT, 1, 1); s.dot(35, 16 + b, DARK[0], 4, 4); s.dot(36, 18 + b, [200, 40, 50], 2, 1); s.line(25, 13 + b, 30, 14 + b, c[0]);
    s.dot(27, 23 + b, MOUTH, 9, 3); for (const x of [28, 31, 34]) s.dot(x, 23 + b, BONE[3], 1, 1); s.dot(30, 25 + b, BONE[3]); for (const [x, y] of [[25, 8], [28, 6], [31, 6]]) s.line(x, y + b, x - 2, y + 5 + b, DARK[3]); return s.done();
  }
  const DRAGON = { red: ["#cc3a2c"], black: ["#4a4a5c", "#8f8aa0"], blue: ["#3468c4", "#a8d0f0"], green: ["#3f8a48", "#d8e08a"], white: ["#dce8f6", "#a8dcf4"], gold: ["#dfa52c", "#fff0b0"], silver: ["#8a98ae", "#e8eef6"], brass: ["#b88a48", "#f4dca0"], bronze: ["#8a6a3a", "#8fc4a4"], copper: ["#c0683a", "#f2c090"] };
  function dragon(f, o) {
    const s = pad(), b = sway(f), w = [0, -2, -3, -1][f], R = ramp(o.c), wing = o.wing ? ramp(o.wing) : ramp(o.c).map(q => [q[0] * 0.72 + 14, q[1] * 0.62 + 4, q[2] * 0.75 + 14]), S = o.belly ? ramp(o.belly) : SAND;
    s.path([[46, 48], [55, 53], [61, 47], [58, 39]], 5, 1.4, R); s.poly([[58, 40], [54, 34], [59, 29], [62, 35]], wing, 0.7); s.poly([[34, 36], [27, 9 + w], [31, 5 + w], [38, 14 + w], [46, 5 + w], [47, 15 + w], [59, 11 + w], [54, 23 + w], [59, 30], [44, 38]], wing, 0.62, 0.25); for (const [x, y] of [[29, 6 + w], [45, 7 + w], [57, 12 + w]]) { s.line(38, 36, x, y, R[1]); s.line(39, 36, x + 1, y, R[3]); }
    s.limb(45, 46, 47, 55, 7, 4, R); s.ball(44.5, 58.4, 6, 2.8, R); s.ball(37, 43 + b, 13.5, 10.5, R); s.limb(27, 44, 27, 56, 5, 3.4, R); s.ball(24.5, 58.4, 5.6, 2.8, R); for (const x of [20, 23, 26, 40, 43, 46]) s.dot(x, 59, BONE[3], 1, 2);
    s.path([[29, 40 + b], [24, 32 + b], [23, 24 + b], [21, 17 + b]], 7.6, 4.8, R); [[22, 40], [19.5, 36], [18.5, 32], [18.3, 28], [17.8, 24]].forEach(([x, y], i) => s.ball(x, y + b, 3.9 - i * 0.25, 2.3, S, { edge: false })); for (const [x, y] of [[37, 31], [33, 27], [30, 22], [29, 17]]) s.poly([[x - 3, y + 3 + b], [x + 3, y - 3 + b], [x + 2, y + 4 + b]], S, 0.7);
    if (o.frill) s.poly([[24, 9 + b], [34, 5 + b], [31, 11 + b], [36, 15 + b], [28, 19 + b]], S, 0.6); else s.limb(22, 10 + b, 31, 3 + b, 2.4, 0.8, BONE); s.ball(19, 14 + b, 7.4, 6.2, R); s.limb(16, 17 + b, 7, 18 + b, 4.4, 3.3, R); s.limb(17, 21 + b, 9, 22 + b, 2.4, 1.7, R); if (o.beard) for (const x of [10, 13, 16]) s.line(x, 24 + b, x + 1, 28 + b, S[3]); if (!o.frill) s.limb(24, 12 + b, 34, 7 + b, 2.6, 0.8, BONE); if (o.nose) s.poly([[8, 15 + b], [12, 14 + b], [7, 8 + b]], BONE, 0.8);
    s.dot(7, 20 + b, [70, 12, 26], 10, 1); for (const x of [7, 9, 12, 15]) s.dot(x, 20 + b, BONE[4]); s.dot(5, 15 + b, R[0]); s.dot(8, 15 + b, R[0]); s.dot(16, 12 + b, [255, 226, 80], 3, 3); s.dot(17, 12 + b, OUT, 1, 3); s.line(14, 10 + b, 19, 11 + b, R[0]);
    if (f === 1 || f === 2) { const q = o.breath ? ramp(o.breath) : FIRE; s.ball(3, 22 + b, 2.4 + f * 0.3, 2, q, { lift: 0.25 }); s.dot(1, 19 + b, q[3], 1, 2); } if (o.more) o.more(s, b); return s.done();
  }
  function mimic(f) {
    const s = pad(), b = [0, 1, 2, 1][f];
    for (const x of [13, 24, 40, 51]) s.poly([[x - 3, 54], [x + 3, 54], [x + 4, 60], [x + 1, 58], [x, 61], [x - 1, 58], [x - 4, 60]], PINK, 0.35); s.poly([[8, 30], [56, 30], [54, 42], [10, 42]], DARK, 0.5); s.poly([[11, 20 - b], [53, 20 - b], [56, 40], [8, 40]], set("1c0514 3a0b22 5e1330 7d1d3c 9a2c4a"), 0.55, 0.45);
    s.poly([[8, 40], [56, 40], [54, 57], [10, 57]], WOOD, 0.72, 0.3); for (const y of [45, 51]) { s.line(10, y, 54, y, WOOD[0]); s.line(10, y + 1, 54, y + 1, WOOD[3]); } s.poly([[7, 22 - b], [8, 11 - b], [15, 4 - b], [49, 4 - b], [56, 11 - b], [57, 22 - b]], WOOD, 0.98, 0.5); for (const y of [9, 15]) { s.line(9, y - b, 55, y - b, WOOD[1]); s.line(10, y + 1 - b, 54, y + 1 - b, y === 9 ? WOOD[4] : WOOD[3]); }
    for (const x of [12, 47]) { s.poly([[x, 4 - b], [x + 5, 4 - b], [x + 5, 22 - b], [x, 22 - b]], GOLD, 0.85, 0.4); s.poly([[x, 41], [x + 5, 41], [x + 5, 57], [x, 57]], GOLD, 0.6, 0.3); for (const y of [8 - b, 18 - b, 44, 53]) s.dot(x + 2, y, GOLD[4]); } s.poly([[6, 20 - b], [58, 20 - b], [58, 23 - b], [6, 23 - b]], GOLD, 0.75); s.poly([[6, 39], [58, 39], [58, 42], [6, 42]], GOLD, 0.6);
    for (let i = 0; i < 8; i++) { const x = 9 + i * 6; s.poly([[x, 23 - b], [x + 6, 23 - b], [x + 3, 30 - b + (i % 2) * 2]], BONE, 0.95, 0.2); } for (let i = 0; i < 7; i++) { const x = 12 + i * 6; s.poly([[x, 39], [x + 6, 39], [x + 3, 32 - (i % 2) * 2]], BONE, 0.8, 0.1); }
    s.path([[33, 34], [34, 42], [31, 49], [34, 55]], 5.4, 4, PINK); s.line(34, 38, 34, 45, PINK[1]); s.line(34, 45, 32, 51, PINK[1]); for (const x of [21, 37]) { s.ball(x + 3, 14 - b, 4.8, 4.8, set("7a4a10 d8952a ffd83e ffee7a fffbd0")); s.dot(x + 3, 11 - b, OUT, 2, 7); s.dot(x + 1, 11 - b, WHITE, 1, 2); } for (const q of [7, 8]) { s.line(18, q - b, 27, q + 4 - b, WOOD[0]); s.line(46, q - b, 37, q + 4 - b, WOOD[0]); } return s.done();
  }
  function jelly(f, o) {
    const s = pad(), q = [0, 1, 2, 1][f], c = ramp(o.c);
    s.ball(32, 53, 25 + q * 0.7, 7.4, c); s.poly([[9, 53], [12, 38 + q], [20, 24 + q], [32, 18 + q * 1.5], [44, 24 + q], [52, 38 + q], [55, 53]], c, 0.6, 0.2, { edge: false }); s.ball(32, 38 + q, 20 + q * 0.5, 19 - q, c, { edge: false }); s.ball(12, 57, 6, 3.2, c); s.ball(50, 57.5, 7, 3, c);
    s.path([[21, 27 + q], [25, 24 + q]], 2.2, 1.6, [c[4], c[4], c[4], c[4], c[4]], { edge: false }); s.dot(18, 32 + q, c[4], 2, 3); for (const [x, y, r] of [[45, 34, 2.6], [40, 27, 1.8], [18, 47, 2.2], [47, 48, 1.8]]) { s.ball(x, y + q, r, r, [c[1], c[1], c[1], c[3], c[4]], { edge: false }); s.dot(x - 1, y + q - 1, WHITE); }
    s.poly([[37, 46 + q], [46, 41 + q], [47, 43 + q], [38, 48 + q]], BONE, 0.7); s.ball(47.5, 41 + q, 1.8, 1.8, BONE);
    for (const x of [24, 36]) { s.ball(x + 1.5, 37 + q, 3.8, 4.2, BONE, { lift: 0.3 }); s.dot(x + 1, 36 + q, OUT, 2, 4); } s.dot(27, 46 + q, c[0], 9, 2); s.dot(29, 48 + q, c[0], 5, 1); return s.done();
  }
  function cube(f) {
    const s = pad(), q = sway(f), c = ramp("#5fc4a8"), fr = [[12, 22 - q], [42, 22 - q], [43, 58], [11, 58]];
    s.poly([[12, 22 - q], [22, 10 - q], [53, 10 - q], [42, 22 - q]], c, 0.92); s.poly([[42, 22 - q], [53, 10 - q], [54, 47], [43, 58]], c, 0.32); s.poly(fr, c, 0.66, 0.15);
    const dim = r => ramp(r).map(v => v.map((a, i) => Math.round(a * 0.68 + c[2][i] * 0.32))), B = dim(BONE), fl = [0, 1, 0, -1][f];
    s.ball(25, 34 + fl, 5.6, 5.2, B); s.dot(22, 34 + fl, c[0], 2, 3); s.dot(26, 34 + fl, c[0], 2, 3); s.dot(23, 39 + fl, B[2], 5, 2); s.limb(33, 48, 39, 42, 1.4, 1.4, B); s.ball(39.5, 41, 2, 1.8, B); s.limb(17, 50 - fl, 27, 52 - fl, 1.3, 1.3, B); s.poly([[33, 27], [36, 26], [37, 39], [34, 40]], dim(STEEL), 0.9); s.line(32, 38, 39, 37, GOLD[2]); s.ball(21, 45 + fl, 2.2, 2.2, dim(GOLD)); s.ball(38, 53, 2.2, 2.2, dim(GOLD));
    s.line(14, 24 - q, 14, 54, c[4]); s.line(14, 24 - q, 38, 24 - q, c[4]); s.line(24, 12 - q, 48, 12 - q, c[4]); s.dot(17, 28, WHITE, 2, 5); s.dot(17, 35, WHITE, 2, 2); s.dot(30, 44 - fl, c[4], 2, 2); s.dot(39, 31 + fl, c[4], 2, 2); return s.done();
  }
  /* Four-legged beasts seen from the side. */
  function beast(f, o) {
    const s = pad(), b = up(f), j = sway(f), c = ramp(o.c), m = ramp(o.m || o.c), big = o.big || 0, q0 = o.squat || 0, back = 34 - big * 5 + b + q0, belly = 44 + q0, far = c.map(v => v.map(a => a * 0.72));
    if (o.tail === "bush") s.path([[49, back + 2], [56, back + 3 - j], [59, back + 10 - j]], 3.6, 2, m); if (o.tail === "long") s.path([[50, back + 4], [57, back + 6], [60, back - 2 - j], [56, back - 8 - j]], 2.6, 1.7, c); if (o.tail === "stub") s.ball(56, back + 5, 2.6, 2.6, c); if (o.tail === "bare") s.path([[50, back + 9], [57, back + 11], [61, back + 4 - j], [58, back - 4 - j]], 2, 0.9, PINK);
    const leg = (x, r, q) => { s.limb(x, belly - 1, x - 0.5, 55, r, r * 0.68, q); s.ball(x - 2, 58, r * 1.15, 2.4, q); if (o.claw) for (const k of [-3, -1]) s.dot(x - 2 + k, 59, BONE[4]); };
    leg(26, 3 + big, far); leg(50 - big, 3.2 + big, far); s.ball(41, back + 7, 13 + big * 1.4, 8.4 + big * 3.4, c); s.ball(27, back + 6, 9.4 + big * 2, 9 + big * 3, o.mane ? m : c, { edge: false }); if (o.hump) s.ball(29, back - 2, 8, 6, c, { edge: false }); leg(21, 3.2 + big, c); leg(45 - big, 3.9 + big * 1.3, c); s.ball(46 - big, belly - 3, 6 + big, 6.4 + big, c, { edge: false });
    if (o.spikes) for (const x of [24, 30, 36, 42]) s.poly([[x - 3, back + 1], [x + 3, back + 1], [x + 2, back - 6]], m, 0.7);
    const hx = 17 - big, hy = back - 1 + (o.low || 0), hr = 7.4 + big * 1.4; if (o.ears === "up") for (const x of [3, 8]) s.poly([[hx + x - 4, hy - 4], [hx + x + 1, hy - 14], [hx + x + 4, hy - 2]], x > 5 ? c : m, 0.7); if (o.ears === "round") { s.ball(hx + 6, hy - 7 - big, 3.6, 3.6, c); s.ball(hx - 2, hy - 8 - big, 3.4, 3.4, c); s.ball(hx - 2, hy - 7.6 - big, 1.7, 1.7, PINK, { edge: false }); } if (o.ears === "big") { s.ball(hx + 7, hy - 7, 4.8, 5, c); s.ball(hx + 7, hy - 7, 2.8, 3, PINK, { edge: false }); }
    s.ball(hx + 3, hy, hr, hr - 0.6, c); s.limb(hx - 2, hy + 2.5, hx - 9 + big * 2, hy + 4, 4.2 + big, 2.8 + big * 0.9, o.m ? m : c, { edge: false }); if (o.open !== 0) { s.poly([[hx - 9 + big * 2, hy + 6 + big], [hx + 2, hy + 5 + big], [hx, hy + 9 + big + j], [hx - 7 + big * 2, hy + 9 + big + j]], [MOUTH, MOUTH, MOUTH, MOUTH, MOUTH], 0.5); for (const x of [-7, -4, -1]) s.dot(hx + x + big, hy + 6 + big, BONE[4], 1, 2); s.limb(hx + 2, hy + 8 + big, hx - 6 + big * 2, hy + 10 + big + j, 2, 1.3, c); }
    if (o.teeth) s.dot(hx - 9, hy + 6, BONE[4], 2, 4); s.dot(hx - 12 + big * 2.4, hy + 1 - big * 0.5, o.nose || OUT, 3, 3); s.dot(hx, hy - 2, hex(o.eye || "#ffe07a"), 3, 3); s.dot(hx, hy - 2, OUT, 1, 3); s.line(hx - 2, hy - 4, hx + 4, hy - 3, c[0]); if (o.whisk) { s.line(hx - 6, hy + 4, hx - 5, hy + 10, BONE[2]); s.line(hx - 4, hy + 4, hx - 1, hy + 9, BONE[2]); } if (o.crown) s.poly([[hx - 2, hy - 5], [hx - 4, hy - 12], [hx + 1, hy - 9], [hx + 3, hy - 14], [hx + 6, hy - 9], [hx + 10, hy - 11], [hx + 8, hy - 4]], GOLD, 0.8);
    if (o.fire) for (const [x, y] of [[25, back - 4], [34, back - 6], [43, back - 4], [hx + 9, hy - 8]]) s.poly([[x - 4, y + 5], [x - 3, y - 2], [x + (f % 2 ? 2 : -1), y - 8], [x + 3, y - 1], [x + 4, y + 5]], FIRE, 0.7, -0.15); if (o.more) o.more(s, { hx, hy, hr, back, belly, b, j, f, c, m }); return s.done();
  }
  function spider(f, o) {
    const s = pad(), b = up(f), c = ramp(o.c), leg = c.map(v => v.map(a => a * 0.85));
    [[-1, 0], [1, 1]].forEach(([m, g]) => { for (let i = 0; i < 4; i++) { const a = (f + i + g) % 4 < 2 ? 0 : 1, y = 37 + i * 2 + b; s.path([[32 + m * 6, y], [32 + m * (15 + i), 21 + i * 6 - a], [32 + m * (24 + (i === 1 || i === 2 ? 4 : 0)), 42 + i * 5 - (i > 1 ? 1 : 0)], [32 + m * (22 + i * 1.5), 47 + i * 4]], 1.9, 0.9, leg); } });
    s.ball(32, 22 + b, 13.5, 12.5, c); for (const [y, k] of [[14, 5], [20, 8], [26, 7]]) s.poly([[32 - k, y + 3 + b], [32, y - 1 + b], [32 + k, y + 3 + b], [32 + k, y + 5.5 + b], [32, y + 1.5 + b], [32 - k, y + 5.5 + b]], o.m, 0.75, 0, { edge: false }); s.ball(32, 41 + b, 9, 7.6, c); for (const m of [-1, 1]) { s.limb(32 + m * 3, 47 + b, 32 + m * 4, 51 + b, 2.6, 2, c); s.poly([[32 + m * 2.4, 51 + b], [32 + m * 5.6, 51 + b], [32 + m * 3, 58 + b]], BONE, 0.85); }
    for (const [x, y, w] of [[27, 40, 3], [34, 40, 3], [24, 37, 2], [38, 37, 2], [29, 36, 2], [33, 36, 2]]) { s.dot(x, y + b, hex(o.eye || "#ff5a4a"), w, w); s.dot(x, y + b, WHITE); } if (o.more) o.more(s, b); return s.done();
  }
  function bat(f, o) {
    const s = pad(), w = [0, 5, 9, 4][f], b = [0, -2, -3, -1][f], c = ramp(o.c), d = c.map(v => [v[0] * 0.8 + 16, v[1] * 0.66, v[2] * 0.8 + 6]);
    for (const m of [-1, 1]) { const x = q => 32 + m * q; s.poly([[x(5), 28 + b], [x(17), 15 + b + w], [x(30), 20 + b + w], [x(29), 40 + w], [x(23), 35 + w], [x(18), 43 + b + w * 0.4], [x(12), 38 + b], [x(5), 44 + b]], d, m < 0 ? 0.68 : 0.5, 0.2); s.path([[x(5), 30 + b], [x(17), 16 + b + w], [x(30), 21 + b + w]], 1.8, 1, c); s.line(x(17), 17 + b + w, x(18), 41 + b + w * 0.4, d[0]); s.line(x(18), 17 + b + w, x(27), 36 + w, d[0]); s.poly([[x(2), 20 + b], [x(9), 5 + b], [x(10), 20 + b]], c, 0.7); s.poly([[x(4.5), 18 + b], [x(8), 9 + b], [x(8.5), 18 + b]], PINK, 0.5, 0, { edge: false }); }
    s.ball(32, 38 + b, 7.4, 10.4, c); s.ball(32, 24 + b, 9.4, 8.4, c); for (const x of [25, 35]) { s.dot(x, 22 + b, [255, 210, 70], 4, 3); s.dot(x + 1, 22 + b, OUT, 2, 3); } s.ball(32, 27 + b, 2.4, 1.7, PINK); s.dot(28, 30 + b, MOUTH, 8, 2); s.dot(29, 30 + b, BONE[4], 1, 3); s.dot(34, 30 + b, BONE[4], 1, 3); for (const x of [28, 35]) { s.dot(x, 48 + b, c[1], 1, 4); s.dot(x - 1, 51 + b, BONE[2], 3, 1); } return s.done();
  }
  function brute(f, o) {
    const s = pad(), b = up(f), j = sway(f), c = ramp(o.c), h = ramp(o.hair || "#3a2a22"), tr = o.troll;
    for (const m of [-1, 1]) { s.limb(32 + m * 6, 46, 32 + m * 9, 55, 5 - (tr ? 1.2 : 0), 4 - (tr ? 0.8 : 0), c); s.ball(32 + m * 11, 58.4, 6.4, 3, c); for (const q of [-3, 0, 3]) s.dot(32 + m * 11 + q, 59, BONE[3], 1, 2); }
    if (tr) { s.ball(32, 36 + b, 10.5, 12.5, c); s.ball(32, 28 + b, 13, 8, c, { edge: false }); } else { s.ball(32, 39 + b, 15.5, 12.5, c); s.ball(32, 30 + b, 15, 8.4, c, { edge: false }); s.dot(31, 43 + b, c[1], 2, 2); }
    s.poly([[20, 46 + b], [44, 46 + b], [45, 55], [39, 52], [35, 56], [30, 52], [25, 55], [19, 53]], HIDE, 0.65, 0.3); if (!tr) { s.line(20, 27 + b, 43, 42 + b, WOOD[1]); s.line(20, 28 + b, 43, 43 + b, WOOD[2]); }
    if (tr) { for (const [m, y] of [[-1, 47 + j], [1, 47 - j]]) { s.path([[32 + m * 12, 27 + b], [32 + m * 21, 36 + b], [32 + m * 21, y]], 4.2, 3.2, c); s.ball(32 + m * 21, y + 2, 4, 3.6, c); for (const q of [-3, 0, 3]) s.line(32 + m * 21 + q, y + 4, 32 + m * 21 + q - m, y + 9, BONE[3]); } }
    else { s.path([[19, 29 + b], [11, 36 + b], [13, 45 + b]], 5, 4, c); s.ball(13.5, 47 + b, 4.4, 4, c); s.limb(51, 38 + b - j, 57, 12 + b - j, 2, 5.4, WOOD); for (const [x, y] of [[52, 14], [60, 18], [57, 8], [53, 21]]) s.dot(x, y + b - j, STEEL[4], 2, 2); s.path([[45, 29 + b], [53, 35 + b], [51, 38 + b - j]], 5, 4, c); s.ball(51, 39 + b - j, 4, 3.7, c); }
    const hy = 17 + b + (tr ? 4 : 0); for (const m of [-1, 1]) s.poly([[32 + m * 7, hy - 1], [32 + m * (tr ? 18 : 13), hy - (tr ? 7 : 3)], [32 + m * 8, hy + 5]], c, 0.6); if (tr) { for (const [x, y] of [[24, -6], [28, -10], [32, -12], [36, -10], [40, -6]]) s.path([[x, hy + y + 3], [x + (x - 32) * 0.5, hy + y - 4 - j * 0.5]], 2.6, 1.2, h); }
    s.ball(32, hy, tr ? 8.6 : 9.6, 9, c); s.ball(32, hy + 5, tr ? 7.4 : 9.4, 5.2, c, { edge: false }); if (!tr) { s.ball(32, hy - 8, 4.4, 2.6, h); s.ball(33, hy - 12, 2.2, 3.4, h); }
    for (const x of [26, 35]) { s.dot(x, hy - 2, tr ? [255, 206, 60] : WHITE, 3, 2); s.dot(x + 1, hy - 2, OUT, 1, 2); } s.line(24, hy - 5, 30, hy - 3, c[0]); s.line(40, hy - 5, 34, hy - 3, c[0]); s.dot(25, hy - 4, c[0], 14, 1);
    if (tr) s.path([[32, hy], [30, hy + 5], [27, hy + 8]], 2.6, 1.9, c); else s.ball(32, hy + 2, 3, 2.2, c, { lift: 0.08 }); s.dot(26, hy + 7, MOUTH, 12, 2); for (const x of [27, 36]) s.dot(x, hy + 4, BONE[4], 2, 4); return s.done();
  }
  function owlbear(f) {
    const s = pad(), b = up(f), j = sway(f), c = ramp("#8a5f38"), w = ramp("#cfa878");
    for (const m of [-1, 1]) { s.limb(32 + m * 7, 46, 32 + m * 9, 54, 6, 5, c); s.ball(32 + m * 11, 58, 7, 3.4, c); for (const q of [-4, -1, 2]) s.dot(32 + m * 11 + q, 58, BONE[4], 2, 3); }
    s.ball(32, 40 + b, 15, 14, c); s.ball(32, 43 + b, 9.4, 10, w, { edge: false }); for (const [x, y] of [[27, 37], [33, 37], [30, 41], [36, 41], [24, 41], [27, 45], [33, 45]]) { s.line(x, y + b, x + 1, y + 1 + b, c[1]); s.line(x + 2, y + 1 + b, x + 3, y + b, c[1]); }
    for (const [m, y] of [[-1, 24 - j * 2], [1, 27 + j * 2]]) { s.path([[32 + m * 12, 32 + b], [32 + m * 21, 34 + b], [32 + m * 24, y + b]], 5.6, 4.4, c); s.ball(32 + m * 24, y - 1 + b, 4.6, 4.2, c); for (const q of [-4, 0, 4]) s.poly([[32 + m * 24 + q - 1.5, y - 4 + b], [32 + m * 24 + q + 1.5, y - 4 + b], [32 + m * 24 + q - m, y - 11 + b]], BONE, 0.9); }
    for (const m of [-1, 1]) s.poly([[32 + m * 4, 10 + b], [32 + m * 15, 2 + b], [32 + m * 12, 17 + b]], c, m < 0 ? 0.75 : 0.5); s.ball(32, 18 + b, 13, 11, c); for (const m of [-1, 1]) { s.ball(32 + m * 5.6, 18 + b, 6, 6, w); s.ball(32 + m * 5.2, 18 + b, 3.6, 3.8, set("8a3a10 d8701a ffae2e ffd85a fff0b0")); s.dot(31.5 + m * 5 - 0.5, 16 + b, OUT, 2, 4); s.dot(31 + m * 5, 16 + b, WHITE); }
    s.line(20, 11 + b, 30, 15 + b, c[0]); s.line(44, 11 + b, 34, 15 + b, c[0]); s.line(20, 12 + b, 30, 16 + b, c[0]); s.line(44, 12 + b, 34, 16 + b, c[0]); s.poly([[28, 19 + b], [36, 19 + b], [33, 30 + b], [31, 30 + b]], GOLD, 0.85, 0.35); s.line(29, 24 + b, 35, 24 + b, GOLD[0]); return s.done();
  }
  function ghost(f, o) {
    const s = pad(), y = [0, -1, -2, -1][f], j = sway(f), c = ramp(o.c), d = o.dark;
    s.poly([[17, 26 + y], [47, 26 + y], [51, 46], [47 + j, 60], [42, 52], [37 + j, 61], [32, 53], [26 + j, 60], [22, 51], [15 + j, 58], [13, 44]], c, 0.72, 0.42); s.ball(32, 22 + y, 14.5, 16, c, { edge: false }); if (d) s.ball(32, 23 + y, 9, 10.5, DARK);
    for (const [m, q] of [[-1, 27 - j], [1, 34 + j]]) { s.path([[32 + m * 13, 33 + y], [32 + m * 21, 36 + y], [32 + m * 25, q + y]], 4, 2.4, c); for (const k of [-2, 0, 2]) s.line(32 + m * 25 + k, q + y, 32 + m * 26 + k * 1.5, q - 5 + y, c[3]); }
    const e = o.eye ? hex(o.eye) : DARK[0]; for (const x of [24, 34]) { s.ball(x + 3, 20 + y, 3.2, d ? 2 : 4.6, [e, e, e, e, e], { edge: false }); if (!d) s.dot(x + 3, 21 + y, hex("#7fe0ff"), 2, 2); } if (!d) { s.ball(32, 31 + y, 3.6, 4.8 + j * 0.6, DARK, { edge: false }); s.line(20, 12 + y, 26, 14 + y, c[1]); s.line(44, 12 + y, 38, 14 + y, c[1]); } else s.dot(28, 29 + y, e, 8, 1);
    s.each((k, x, v) => { if (v > 40) s.c[k + 3] = Math.max(90, 255 - (v - 40) * 8); }); return s.done(d ? OUT : hex("#2c4a6a"));
  }
  function snake(f, o) {
    const s = pad(), j = sway(f), b = up(f), c = ramp(o.c), m = ramp(o.m);
    s.path([[50, 56], [58, 53], [60, 47]], 2.6, 0.9, c); s.ball(33, 54, 22, 6.4, c); s.ball(33, 53, 13, 3.2, c.map(v => v.map(a => a * 0.6))); s.ball(34, 47, 16.5, 5.6, c); s.ball(34, 46, 9, 2.6, c.map(v => v.map(a => a * 0.6))); for (const [x, y] of [[16, 55], [24, 58], [33, 59], [42, 58], [50, 55], [22, 49], [30, 51], [39, 51], [47, 48]]) s.ball(x, y, 2.6, 1.7, m, { edge: false });
    s.path([[36, 45], [44, 36], [38, 27 + b], [29, 20 + b]], 6, 5, c); s.path([[33, 44], [39, 36], [33, 28 + b], [26, 23 + b]], 2.6, 2.2, SAND, { edge: false }); for (const [x, y] of [[46, 38], [43, 31], [37, 24 + b]]) s.ball(x, y, 1.9, 2.4, m, { edge: false });
    s.ball(26, 16 + b, 9.6, 7.4, c); s.limb(22, 18 + b, 14, 20 + b, 5, 3.4, c, { edge: false }); s.poly([[12, 21 + b], [25, 21 + b], [22, 27 + b + j], [14, 26 + b + j]], [MOUTH, MOUTH, MOUTH, MOUTH, MOUTH], 0.5); s.limb(23, 26 + b + j, 14, 27 + b + j, 2, 1.4, c); s.dot(14, 21 + b, BONE[4], 1, 4); s.dot(18, 21 + b, BONE[4], 1, 3); s.line(13, 25 + b, 6, 26 + b, PINK[2]); s.line(6, 26 + b, 3, 24 + b + j, PINK[2]); s.line(6, 26 + b, 3, 28 + b + j, PINK[2]);
    s.dot(21, 13 + b, [255, 220, 70], 4, 4); s.dot(22, 13 + b, OUT, 1, 4); s.line(19, 11 + b, 26, 12 + b, c[0]); s.dot(12, 17 + b, OUT); return s.done();
  }
  function flame(f) {
    const s = pad(), j = [0, 2, 0, -2][f], q = sway(f), R = set("6a1018 b8281a e8501e ff7a24 ffa53a"), Y = set("d8601a ff9a24 ffc23a ffe070 fff8c8");
    s.poly([[16, 59], [12, 44], [16, 32], [14 + j, 20], [22, 27], [24 - j, 10], [31, 20], [34 + j, 1 + q], [40, 18], [46 - j, 9], [45, 27], [52 + j, 19], [50, 36], [53, 46], [47, 59]], R, 0.78, 0.1); s.ball(32, 47, 18, 13, R, { edge: false });
    for (const [m, y] of [[-1, 32 - q * 2], [1, 38 + q * 2]]) { s.path([[32 + m * 16, 44], [32 + m * 25, 43], [32 + m * 27, y]], 4.4, 2.6, R); s.poly([[32 + m * 27 - 4, y + 1], [32 + m * 27 - 3, y - 6], [32 + m * 27 + j * 0.5, y - 11], [32 + m * 27 + 3, y - 5], [32 + m * 27 + 4, y + 1]], Y, 0.7); }
    s.poly([[21, 58], [19, 44], [23, 34], [25 + j * 0.5, 24], [30, 32], [34 + j * 0.5, 15], [39, 31], [43, 27], [45, 44], [42, 58]], Y, 0.6, -0.15); for (const m of [-1, 1]) s.poly([[32 + m * 3, 40], [32 + m * 10, 35], [32 + m * 9, 42], [32 + m * 4, 43]], DARK, 0.4); s.dot(26, 40, WHITE, 1, 1); s.dot(37, 40, WHITE, 1, 1); s.poly([[25, 47], [39, 47], [36, 54 + q], [32, 51 + q], [28, 54 + q]], [MOUTH, MOUTH, MOUTH, MOUTH, MOUTH], 0.5); for (const [x, y] of [[10, 12], [54, 8], [48, 3], [18, 6]]) s.dot(x, y - f * 2 + 4, Y[3], 2, 2); return s.done(set("5a0f14")[0]);
  }

  /* ---------- who gets which: the first match wins ---------- */
  const HUMAN = RACE.human, man = (wear, over) => f => hero(f, { ...HUMAN, ...(over || {}) }, wear), W = WEAR, dr = c => Object.assign({ c: DRAGON[c][0], belly: DRAGON[c][1] }, { black: { breath: "#8fd44a", nose: 0 }, blue: { nose: 1, breath: "#9ad8ff" }, green: { frill: 1, breath: "#b4e04a" }, white: { frill: 1, breath: "#bfeaff", wing: "#8fc4ea" }, gold: { beard: 1 }, silver: { breath: "#e0f0ff", beard: 1, wing: "#5a6a86" }, brass: { frill: 1 }, bronze: { nose: 1, breath: "#9ad8ff" }, copper: { breath: "#8fd44a" } }[c]);
  const goo = { ochre: "#d9a52e", crimson: "#d8425a", frost: "#7fc4ea", ember: "#f07a2a", lightning: "#6a8af0", gray: "#98a2ac", black: "#4c4a5e", tar: "#4a3c38", puddle: "#5fc27a" };
  const dog = (c, m, o) => f => beast(f, { c, m, tail: "bush", ears: "up", mane: 1, ...o }), bear = (c, m) => f => beast(f, { c, m, big: 1.6, tail: "stub", ears: "round", claw: 1, hump: 1 }), rat = (c, o) => f => beast(f, { c, m: c, tail: "bare", ears: "big", open: 0, teeth: 1, whisk: 1, nose: PINK[3], squat: 6, low: 3, eye: "#ff6a5a", ...o });
  const LIST = [
    ["^goblin king$", f => goblin(f, { crown: 1 })], ["^goblin(?! wolf)", f => goblin(f, {})], ["^kobold", kobold], ["^orc( |$)", f => hero(f, RACE.orc, { cloth: "#5a4a44", legs: "#4a3a30", fur: 1, kilt: HIDE, hold: "axe" })], ["^skeleton", f => skeleton(f)], ["^zombie$", zombie], ["^mimic$", mimic],
    ["^(?:(?:young|adult|ancient) )?(red|black|blue|green|white|gold|silver|brass|bronze|copper) dragon(?: wyrmling)?$", (f, m) => dragon(f, dr(m[1].toLowerCase()))],
    ["^gelatinous cube$", cube], ["^(ochre|crimson|frost|ember|lightning|gray|black|tar|puddle) (?:jelly|ooze|pudding|slime)$", (f, m) => jelly(f, { c: goo[m[1].toLowerCase()] })],
    ["^crowned rat$", rat("#8a7a70", { crown: 1 })], ["^plague rat$", rat("#7f8f5a")], ["^(giant |dire )?rat$", rat("#8a7466")], ["^winter wolf$", dog("#c4d4e8", "#f0f6ff", { eye: "#5ab4ff" })], ["^(hell|cinder) hound$", dog("#6a3530", "#3c2028", { fire: 1, eye: "#ffb02e" })], ["^worg$", dog("#5a5058", "#3c343e", { eye: "#ff5a4a" })], ["^(dire )?wolf$", dog("#8390a4", "#b8c2d0")], ["^jackal$", dog("#c08a4a", "#e8c890")], ["^mastiff$", dog("#a87040", "#5a3a28")],
    ["^black bear$", bear("#4a4250", "#a08060")], ["^brown bear$", bear("#8a5a34", "#c89a68")], ["^polar bear$", bear("#d8e2ee", "#f8fbff")], ["^owlbear$", owlbear], ["^phase spider$", f => spider(f, { c: "#4a62b0", m: "#a8dcff", eye: "#e8f8ff" })], ["^giant wolf spider$", f => spider(f, { c: "#8a6a48", m: "#e0c090", eye: "#2a2030" })], ["^(giant )?spider$", f => spider(f, { c: "#4a4058", m: "#d84a3a" })], ["^(giant )?bat$", f => bat(f, { c: "#6f5868" })],
    ["^ogre$", f => brute(f, { c: "#c09a62" })], ["^(bridge )?troll$", f => brute(f, { c: "#5f9a86", hair: "#a04a2a", troll: 1 })], ["^ghost$", f => ghost(f, { c: "#b4d4ea" })], ["^(specter|wraith|shadow)$", f => ghost(f, { c: "#4a4868", dark: 1, eye: "#ff6a5a" })], ["^(giant )?constrictor snake$", f => snake(f, { c: "#9a7a3a", m: "#5a3a22" })], ["^(giant )?(poisonous|venomous) snake$", f => snake(f, { c: "#4f9a4a", m: "#d8d84a" })], ["^fire elemental$", flame],
    ["^bandit captain$", man({ cloth: "#8a2f3a", legs: "#3a3040", trim: GOLD, hat: "cap", cape: "#5a2030", hold: "sword" })], ["^bandit$", man({ cloth: "#8a6a44", legs: "#4a4038", hat: "band", trim: "#a8323a", mask: "#a8323a", hold: "sword" })], ["^thug$", man({ cloth: "#5a5048", legs: "#3a3634", hold: "club" }, { w: 2, hair: "#2a2428" })], ["^(guard|guard captain)$", man({ cloth: STEEL, legs: "#6a4a3a", plate: 1, hat: "helm", hold: "spear", off: "shield" })], ["^(veteran|warrior veteran)$", man({ cloth: "#7f8aa0", legs: "#5a6070", plate: 1, trim: "#8a2f3a", hold: "sword", off: "shield" }, { hair: "#a8a4a0", beard: 1 })], ["^knight$", man({ ...W.fighter, plume: "#f0d060", cape: "#8a2f3a", hold: "sword", off: "kite" })],
    ["^(cultist|cult fanatic|cultist fanatic|fanatic cultist)$", man({ cloth: "#7a2436", robe: 1, trim: DARK, hat: "hood", hood: "#7a2436", glow: "#ffd04a", hold: "daggers" })], ["^(acolyte|priest|priest acolyte)$", man(W.cleric)], ["^(mage|archmage|mage apprentice)$", man({ ...W.wizard, cloth: "#2f8a80" }, { hair: "#dfe4ec", beard: 2 })], ["^scout$", man(W.ranger)], ["^spy$", man({ ...W.rogue, cloth: "#4a5a5a", hood: "#4a5a5a", mask: null })], ["^assassin$", man({ ...W.rogue, cloth: "#2a2430", hood: "#2a2430" })], ["^(arch)?druid$", man(W.druid, { hair: "#c8c4b8", cut: "long", beard: 2 })], ["^berserker$", man(W.barbarian, { hair: "#c0602a", cut: "wild", beard: 1, w: 2 })], ["^noble$", man({ ...W.bard, cloth: "#6a3a9a", hold: "sword" })], ["^commoner$", man({ cloth: "#a8895a", legs: "#6a5a48", hold: "club" })]
  ].map(([r, f]) => [new RegExp(r, "i"), f]);
  /* The square around the head, for small pictures in lists: left, top, size. Anything not named here shows its whole body. */
  const HEAD = [["goblin", 10, 0, 44], ["kobold", 8, 8, 40], ["orc", 13, 0, 38], ["skeleton", 13, 0, 38], ["zombie", 14, 3, 36], ["dragon", 0, 0, 38], ["ooze|jelly|pudding|slime", 6, 14, 52], ["rat$", 0, 24, 38], ["wolf$|worg|hound|jackal|mastiff", 0, 16, 38], [" bear$", 0, 8, 42], ["owlbear", 11, 0, 42], ["ogre", 13, 0, 38], ["troll", 11, 2, 42], ["ghost|specter|wraith|shadow", 10, 2, 44], ["snake", 2, 2, 44], ["elemental|spider|bat$|cube|mimic", 0, 0, 64], [".", 13, 0, 38]].map(([r, ...b]) => [new RegExp(r, "i"), b]);
  const bare = n => String(n || "").replace(/\s*\(.*?\)/g, "").replace(/ \d+$/, "").trim();
  /* The painter for a creature's name or for a race and class, or null when there is none yet. */
  const find = name => { const q = bare(name); for (const [r, f] of LIST) { const m = q.match(r); if (m) return k => f(k, m); } return null; };
  const pc = (race, cls) => { const r = String(race || "human").toLowerCase(), k = Object.keys(RACE).sort((a, b) => b.length - a.length).find(q => r.includes(q)) || "human"; return WEAR[cls] ? f => hero(f, RACE[k], WEAR[cls]) : null; };
  const head = name => HEAD.find(([r]) => r.test(bare(name)))[1], pcHead = race => { const d = (RACE[Object.keys(RACE).sort((a, b) => b.length - a.length).find(q => String(race || "").toLowerCase().includes(q))] || {}).d || 0; return [13, Math.max(0, d), 38]; };
  /* sprites-more.js adds to the lists through this. A box is the square around the head, as in HEAD. */
  const add = (rule, draw, box) => { const r = new RegExp(rule, "i"); LIST.push([r, draw]); HEAD.unshift([r, box || [13, 0, 38]]); };
  const kit = { beast, bat, snake, jelly, flame, owlbear, cube, goblin, zombie, mimic, pad, ramp, set, hex, up, sway, hero, brute, skeleton, dragon, spider, ghost, OUT, MOUTH, WHITE, GREEN, HIDE, STEEL, GOLD, SAND, BONE, DARK, WOOD, PINK, BLUE, FIRE };
  return { N, find, pc, head, pcHead, RACE, WEAR, LIST, add, kit };
})();
