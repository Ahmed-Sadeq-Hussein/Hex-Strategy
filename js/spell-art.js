/* Pictures for single spells, on top of the general effects in effects.js: an emblem that appears over whoever is affected,
   walls that stand up, figures for lasting areas, and what a creature looks like while a spell holds it.
   Everything is painted here at run time and is original. */
const SpellArt = (() => {
  "use strict";
  const { field, canvas, once, rnd, near } = Effects.paint, N = 24, FRAMES = 8;
  const disc = (x, y, a, b, r) => Math.hypot(x - a, y - b) < r, ring = (x, y, a, b, r, w) => Math.abs(Math.hypot(x - a, y - b) - r) < w, box = (x, y, a, b, c, d) => x >= a && x < c && y >= b && y < d, seg = (x, y, a, b, c, d, w) => near(x, y, a, b, c, d) < w;
  const lit = (x, y, a, b, r) => 0.95 - Math.hypot(x - a + r * 0.4, y - b + r * 0.4) / (r * 1.6);          // a ball lit from the top left
  /* Each emblem: [kind of colour, (x, y, t from 0 to 1, frame) => brightness]. */
  const E = {
    sleep: ["psychic", (x, y, t) => { for (const [a, b, s, w] of [[2, 14, 6, 0], [9, 8, 7, 0.15], [16, 1, 8, 0.3]]) { if (t < w) continue; const X = x - a, Y = y - b; if (X < 0 || Y < 0 || X >= s || Y >= s) continue; if (Y < 1.8 || Y >= s - 1.8 || Math.abs(X + Y - s) < 1.3) return 0.85; } return 0; }],
    bands: ["force", (x, y, t) => { for (const b of [6, 12, 18]) { const Y = y - b - Math.sin(x / 24 * 3.14) * 2.5, w = 11 * Math.min(1, t * 3); if (Math.abs(x - 12) < w && Math.abs(Y) < 1.7) return Math.floor(x / 3) % 2 ? 0.9 : 0.5; } return 0; }],
    skull: ["necrotic", (x, y) => { if (disc(x, y, 8.5, 10.5, 2.4) || disc(x, y, 15.5, 10.5, 2.4)) return 0.05; if (seg(x, y, 12, 13.5, 12, 15.5, 0.9)) return 0.1; if (box(x, y, 7, 16, 17, 21)) return Math.floor(x) % 3 === 0 ? 0.15 : 0.85; return disc(x, y, 12, 10, 8.6) ? lit(x, y, 12, 10, 8.6) + 0.12 : 0; }],
    eye: ["web", (x, y, t) => { const h = 8 * Math.max(0.14, 1 - t * 1.4), u = Math.abs(x - 12) / 11.5; if (u >= 1) return 0; const d = Math.abs(y - 12) / (h * (1 - u * u) + 0.01); if (d > 1) return d < 1.3 && u < 0.9 ? 0.05 : 0; return disc(x, y, 12, 12, 2) ? 0.02 : disc(x, y, 12, 12, 4.6) ? 0.3 : 1; }],
    dome: ["force", (x, y, t, f) => { const d = Math.hypot(x - 12, y - 12); if (d > 11.5) return 0; if (d > 9.8) return 0.95; const h = (Math.floor(y / 4) % 2 ? x + 3 : x) % 6 < 1 || y % 4 < 0.9; return h ? 0.55 : (x + y - f * 6 + 48) % 48 < 6 ? 0.75 : 0; }],
    hammer: ["force", (x, y, t) => { const g = -0.9 + Math.min(1, t * 2) * 1.4, c = Math.cos(g), s = Math.sin(g), X = (x - 12) * c + (y - 20) * s, Y = -(x - 12) * s + (y - 20) * c; if (box(X, Y, -6, -18, 6, -11)) return Y < -16 ? 1 : X < 0 ? 0.8 : 0.55; return box(X, Y, -1.2, -11, 1.2, 3) ? 0.4 : 0; }],
    clock: ["magic", (x, y, t) => { if (ring(x, y, 12, 12, 10, 1.2)) return 0.9; const g = t * 3, h = t * 0.6; if (seg(x, y, 12, 12, 12 + Math.sin(g) * 7, 12 - Math.cos(g) * 7, 0.9)) return 1; if (seg(x, y, 12, 12, 12 + Math.sin(h) * 5, 12 - Math.cos(h) * 5, 1.1)) return 0.8; return disc(x, y, 12, 12, 9) ? 0.15 : 0; }],
    speed: ["lightning", (x, y, t) => { for (const a of [2, 9, 16]) { const X = x - a - (t * 14) % 7 + 3.5, u = Math.abs(y - 12); if (u < 8 && X - (8 - u) * 0.7 > -2.6 && X - (8 - u) * 0.7 < 0) return 0.95 - a * 0.02; } return 0; }],
    portal: ["magic", (x, y, t) => { const r = 10.5 * Math.sin(Math.min(1, t * 1.05 + 0.08) * 3.14), d = Math.hypot((x - 12) * 1.25, y - 12); if (d > r) return 0; const a = ((Math.atan2(y - 12, x - 12) / 6.283 + d * 0.09 - t * 2) % 1 + 2) % 1; return d > r - 1.6 ? 1 : a < 0.35 ? 0.6 : 0.1; }],
    paw: ["plant", (x, y) => { for (const [a, b] of [[5, 9], [10, 5], [15, 5], [19.5, 9]]) if (disc(x, y, a, b, 2.6)) return lit(x, y, a, b, 2.6); return Math.hypot((x - 12.2) / 1.25, y - 16) < 5 ? lit(x, y, 12, 16, 6) : 0; }],
    halo: ["bless", (x, y, t) => { const Y = (y - 7) * 2.6, d = Math.hypot(x - 12, Y); if (Math.abs(d - 9.5) < 1.7) return y < 7 ? 0.65 : 1; if (y > 9 && y < 9 + t * 14) return Math.floor(x + t * 9) % 6 === 0 && Math.abs(x - 12) < 9 ? 0.7 - (y - 9) * 0.03 : 0; return 0; }],
    mark: ["fire", (x, y, t) => { const r = 12 - Math.min(1, t * 3) * 4; if (ring(x, y, 12, 12, r, 1)) return 0.85; if ((Math.abs(x - 12) < 0.9 || Math.abs(y - 12) < 0.9) && Math.max(Math.abs(x - 12), Math.abs(y - 12)) > r - 3 && Math.max(Math.abs(x - 12), Math.abs(y - 12)) < r + 3) return 0.7; return disc(x, y, 12, 12, 1.6) ? 1 : 0; }],
    broken: ["force", (x, y, t) => { const s = t * 4, k = x + Math.sin(y * 1.4) * 1.6 > 12 ? 1 : -1, X = x - k * s; if (Math.abs(x + Math.sin(y * 1.4) * 1.6 - 12) < s) return 0; if (ring(X, y, 12, 12, 9.4, 1.2)) return 0.95; for (let i = 0; i < 5; i++) { const a = i * 2.513 - 1.57, b = a + 2.513; if (seg(X, y, 12 + Math.cos(a) * 9, 12 + Math.sin(a) * 9, 12 + Math.cos(b) * 9, 12 + Math.sin(b) * 9, 0.7)) return 0.6; } return 0; }],
    wings: ["heal", (x, y, t) => { const X = Math.abs(x - 12), up = Math.min(1, t * 2.5); for (let i = 0; i < 4; i++) if (seg(X, y, 1.5, 17 - i * 2.4, 11 - i * 1.6, 17 - i * 3 - 6 * up, 1.3)) return 1 - i * 0.2; return 0; }],
    storm: ["lightning", (x, y, t, f) => { for (const [a, b, r] of [[7, 7, 4.5], [13, 5.5, 5], [18, 8, 3.8]]) if (disc(x, y, a, b, r)) return lit(x, y, a, b, r) * 0.55; return f % 3 !== 2 && (seg(x, y, 13, 11, 9.5, 16, 1.1) || seg(x, y, 9.5, 16, 14, 16, 1) || seg(x, y, 14, 16, 10.5, 23, 1)) ? 1 : 0; }],
    halt: ["psychic", (x, y) => { for (const [a, h] of [[6, 5], [9.7, 2.5], [13.4, 2.5], [17, 4.5]]) if (seg(x, y, a, h, a, 14, 1.4)) return 0.9 - (x > a ? 0.35 : 0); if (seg(x, y, 4, 15, 7, 19, 1.5)) return 0.8; return box(x, y, 5, 12, 18.5, 21) ? 0.85 - (x - 5) * 0.03 : box(x, y, 7, 21, 16.5, 23.5) ? 0.35 : 0; }],
    rock: ["earth", (x, y, t) => { const X = x - 12, Y = y - 12; if (Math.abs(X) + Math.abs(Y) * 0.6 > 11 * Math.min(1, t * 3)) return 0; const row = Math.floor(y / 5), u = (x + (row % 2) * 4) % 8, v = y % 5; return u < 1 || v < 1 ? 0.12 : v < 2 ? 0.9 : 0.55; }],
    mute: ["thunder", (x, y, t) => { if (seg(x, y, 4, 20, 20, 4, 1.4)) return 1; if (box(x, y, 3, 9, 8, 15)) return 0.6; if (x >= 8 && x < 13 && Math.abs(y - 12) < 3 + (x - 8) * 0.9) return 0.75; for (const r of [6, 9]) if (ring(x, y, 12, 12, r, 0.7) && x > 14) return 0.4; return 0; }],
    ghost: ["radiant", (x, y, t, f) => { const w = Math.sin(y * 0.6 + f * 0.8) * 1.3; if (disc(x, y, 9.6, 9, 1.5) || disc(x, y, 14.4, 9, 1.5)) return 0.12; if (y < 10 ? disc(x, y, 12, 10, 7) : y < 21 + Math.sin(x * 1.3 + f) * 2 && Math.abs(x - 12 - w * (y - 10) / 10) < 7) return 0.95 - Math.abs(x - 9) * 0.05 - Math.max(0, y - 14) * 0.03; return 0; }],
    speech: ["psychic", (x, y, t, f) => { if (box(x, y, 2, 3, 22, 15) || (y >= 15 && y < 20 && x > 5 && x < 10 - (y - 15) * 0.9)) { const s = [6, 9, 12, 15, 18][Math.floor((x - 4) / 3)] || 0; return x > 4 && x < 20 && y > 6 && y < 12 && (x + (y % 4 > 2 ? 1 : 0) + f) % 3 < 1.2 && s ? 0.1 : y < 4.5 || x < 3.5 ? 1 : 0.7; } return 0; }],
    banner: ["bless", (x, y, t, f) => { if (seg(x, y, 4, 2, 4, 23, 0.9)) return 0.25; const w = Math.sin(x * 0.5 + f * 0.9) * 1.1, Y = y - w; if (x < 5 || x > 21 || Y < 3 || Y > 14 || x > 21 - (4 - Math.abs(Y - 8.5) * 0.75)) return 0; return Math.abs(x - 11) < 1 || Math.abs(Y - 8.5) < 1 ? 1 : 0.5 - (Y > 11 ? 0.2 : 0); }],
    vines: ["plant", (x, y, t) => { for (const [a, d] of [[4, 1], [12, -1], [20, 1]]) { const top = 23 - 21 * Math.min(1, t * 2.2), X = a + Math.sin(y * 0.55 + a) * 3 * d; if (y < top) continue; if (Math.abs(x - X) < 1.3) return 0.6; if (y % 6 < 2.4 && Math.abs(x - X - d * 2.4) < 1.7) return 0.9; } return 0; }],
    claw: ["necrotic", (x, y, t) => { const up = 4 * (1 - Math.min(1, t * 2.5)); y -= up; for (const [a, b, c, d, e, g] of [[8, 14, 4, 9, 5, 3], [10.5, 13, 9, 7, 10, 1], [13.5, 13, 14, 7, 14.5, 1.5], [16, 14, 18, 9, 18.5, 4]]) { if (seg(x, y, a, b, c, d, 1.2)) return 0.8; if (seg(x, y, c, d, e, g, 1)) return 1; } if (seg(x, y, 7, 17, 3, 14, 1.3)) return 0.7; return Math.hypot((x - 12) / 1.2, y - 16) < 4.4 ? 0.7 - (x - 8) * 0.03 : box(x, y, 10, 19, 14, 24) ? (x < 12 ? 0.8 : 0.4) : 0; }],
    star: ["radiant", (x, y, t) => { const X = Math.abs(x - 12), Y = Math.abs(y - 12), r = 11 * Math.sin(Math.min(1, t * 1.1 + 0.15) * 3.14), k = (X * Y) ** 0.5; return X + Y < r && k < r * 0.22 + 0.6 ? 1 - (X + Y) / 14 : 0; }],
    heart: ["heal", (x, y, t, f) => { const s = 1 + 0.12 * Math.sin(f * 1.6), X = Math.abs(x - 12) / s, Y = (y - 11) / s; return (Math.hypot(X - 4, Y + 2) < 4.8 || (Y > -1 && X + Y * 0.95 < 9.6 && Y < 10)) ? 0.95 - (x - 6) * 0.03 - Math.max(0, Y) * 0.04 : 0; }],
    curse: ["necrotic", (x, y, t) => { for (const a of [3, 10, 17]) { const Y = y - (t * 16 + a * 3) % 12, u = Math.abs(x - a - 2); if ((u < 1.2 && Y > 0 && Y < 7) || (Y >= 7 && Y < 11 && u < 11 - Y)) return 0.85; } return 0; }],
    sun: ["radiant", (x, y, t, f) => { const d = Math.hypot(x - 12, y - 12), a = Math.atan2(y - 12, x - 12) + f * 0.12; if (d < 5.5) return lit(x, y, 12, 12, 5.5) + 0.3; const s = Math.cos(a * 8); return d > 6.8 && d < 11.5 && s > 0.55 + (d - 7) * 0.08 ? 0.8 : 0; }],
    whirl: ["psychic", (x, y, t) => { const X = x - 12, Y = y - 12, d = Math.hypot(X, Y); if (d > 11) return 0; const a = ((Math.atan2(Y, X) / 6.283 * 2 + d * 0.22 - t * 2.5) % 1 + 3) % 1; return a < 0.5 ? 0.95 - d * 0.035 : 0.2; }],
    circle: ["magic", (x, y, t, f) => { const Y = (y - 15) * 1.9, d = Math.hypot(x - 12, Y); if (Math.abs(d - 10.5) < 1.3 || Math.abs(d - 6) < 0.9) return 0.8; const a = ((Math.atan2(Y, x - 12) / 6.283 * 6 + f * 0.25) % 1 + 1) % 1; if (d > 6 && d < 10 && a < 0.2) return 1; return Math.abs(x - 12) < 5 && y < 15 && y > 15 - t * 13 && Math.floor(x * 1.3 + y * 0.4) % 4 === 0 ? 0.6 : 0; }],
    mist: ["water", (x, y, t) => { let b = 0; for (let i = 0; i < 7; i++) { const g = i * 0.9, r = 2 + t * 8, a = 12 + Math.cos(g) * r, c = 13 + Math.sin(g) * r * 0.7, q = 4.5 * (1 - t * 0.75); if (disc(x, y, a, c, q)) b = Math.max(b, lit(x, y, a, c, q) + 0.1); } return b; }],
    blurred: ["water", (x, y, t, f) => { for (const o of [0, -6, 6]) { const X = Math.abs(x - 12 - o * Math.min(1, t * 2.5)); if (Math.hypot(X, y - 5) < 2.9 || (y > 8.6 && y < 15 && X < 3.6) || (y >= 15 && y < 22 && X < 3.2 && X > 0.7)) return o ? (Math.floor(y) + f) % 2 ? 0.5 : 0 : 0.95 - y * 0.015; } return 0; }],
    fists: ["steel", (x, y, t) => { const X = x - Math.min(1, t * 2.5) * 5, k = Math.abs(y - 12); if (X > 9 && X < 17 && k < (17 - X) * 0.95) return y < 12 ? 0.95 : 0.6; if (X > 1 && X <= 9 && k < 2.6) return y < 12 ? 0.85 : 0.45; return X > -4 && X < 0 && k > 3 && k < 7 && Math.floor(y) % 3 === 0 ? 0.5 : 0; }],
    potion: ["heal", (x, y, t, f) => { if (box(x, y, 9.5, 2, 14.5, 5)) return 0.25; if (box(x, y, 10.5, 5, 13.5, 9)) return 0.9; const d = Math.hypot(x - 12, y - 15); return d < 7.4 ? d > 6.2 ? 1 : y > 13 + Math.sin(x + f) * 0.8 ? 0.55 : 0.1 : 0; }]
  };
  /* Which emblem a spell shows, by its name. The first that matches wins. */
  const NAMES = [[/^sleep|sleeping|slumber/, "sleep"], [/hold (person|monster)|paraly|grapple|binding|net\b/, "bands"], [/finger of death|power word kill|circle of death|slay|inflict/, "skull"], [/blind/, "eye"], [/^shield$|shield of faith|sanctuary|ward|protection|warding|arcane shield|mage armou?r/, "dome"],
    [/spiritual weapon|hammer/, "hammer"], [/^slow$|time stop|borrowed moment/, "clock"], [/haste|expeditious|speed|action surge|dash/, "speed"], [/banish|hurl through|gate|dimension door/, "portal"], [/polymorph|wild shape|beast/, "paw"], [/bless|holy aura|sacred|devotion|prayer|divine favou?r/, "halo"], [/hunter's mark|hex\b|faerie fire|marked/, "mark"],
    [/counterspell|dispel/, "broken"], [/revivify|raise|resurrect|mass (cure|healing)|^heal$/, "wings"], [/call lightning|storm/, "storm"], [/command|halt|hold!/, "halt"], [/stoneskin|petrif|stone/, "rock"], [/silence/, "mute"], [/mockery|taunt|insult|suggestion|cutting/, "speech"], [/heroism|inspir|rally|courage|rous|war cry|banner/, "banner"],
    [/entangle|grasping|vine|thorn/, "vines"], [/chill touch|vampiric|grave|blight|wither/, "claw"], [/guiding|starr|moon/, "star"], [/false life|aid\b|second wind|cure|healing word|lay on hands|restoration/, "heart"], [/bane|curse|weaken|bestow/, "curse"], [/sunb|daylight|turn undead|channel/, "sun"], [/hypnotic|confusion|charm|fear|dominate|stun|dread|terror/, "whirl"],
    [/conjure|summon|animate|calls?\b|horn of/, "circle"], [/misty step|teleport|blink|sidestep/, "mist"], [/blur|mirror image|invisib|displace/, "blurred"], [/shove|help\b|bash/, "fists"], [/potion|elixir|tonic|liquid/, "potion"]];
  const emblem = name => { const n = String(name || "").toLowerCase(), h = NAMES.find(([r]) => r.test(n)); return h ? h[1] : ""; };
  const emblemData = (id, f) => { const [k, p] = E[id], t = f / (FRAMES - 1); return field(N, N, k, (x, y) => f === FRAMES - 1 && (Math.floor(x) + Math.floor(y)) % 2 ? 0 : p(x, y, t, f)); };
  const crisp = cx => { cx.imageSmoothingEnabled = false; };
  /* f: { id, b: [x, y] middle of the creature, r: its size, t, d }. It rises a little and hangs above the head. */
  function show(cx, f, S) { const q = Math.min(1, f.t / f.d), s = Math.max(S * 1.25, S * f.r * 0.7), k = Math.min(FRAMES - 1, Math.floor(q * FRAMES)); crisp(cx); cx.drawImage(once("e" + f.id + k, () => canvas(N, N, emblemData(f.id, k))), f.b[0] - s / 2, f.b[1] - s * 0.62 - Math.min(1, q * 3) * S * 0.35, s, s); }

  /* Walls stand up from the ground: 20 x 32, with the ground at the bottom. */
  const WW = 20, WH = 32, noise = Effects.paint.noise;
  const WALL = {
    stone: ["steel", (x, y, v, f, low) => { const top = 5 + Math.floor(rnd(Math.floor((x + v * 20) / 5) + 3) * 3); if (y < top) return 0; if (y < top + 5) return y < top + 1.2 ? 1 : 0.72; const Y = y - top, row = Math.floor(Y / 6), u = (x + (row % 2) * 5 + v * 20) % 10; return u < 1 || Y % 6 < 1 ? 0.04 : 0.24 + rnd(row * 7 + Math.floor((x + (row % 2) * 5) / 10) + v * 3) * 0.28 + (Y % 6 < 2 ? 0.14 : 0) - (low ? 0 : Y * 0.003); }],
    force: ["force", (x, y, v, f) => { const s = (x + y * 0.8 + f * 6 + v * 20) % 36; if (y < 3 || x < 0.9) return y < 1 ? 0 : 0.95; return s < 3 ? 1 : s < 5 ? 0.6 : (Math.floor(x) + Math.floor(y)) % 2 ? 0 : 0.35; }],
    flames: ["fire", (x, y, v, f) => { const w = f / 6 * 6.2832; let b = 0; for (const [a, h] of [[3, 23], [10, 29], [17, 25]]) { const t = (31 - y) / (h * (0.86 + 0.14 * Math.sin(w + a + v * 2))); if (t < 0 || t > 1) continue; const u = Math.abs(x - a - Math.sin(w + t * 5 + v + a) * 2.4 * t) / (6.4 * (1 - t) + 0.5); if (u < 1) b = Math.max(b, 1.1 - u * 0.45 - t * 0.7); } return b; }],
    thorns: ["plant", (x, y, v, f) => { const top = 6 + Math.sin(x * 0.7 + v * 2) * 3; if (y < top) return Math.abs((x + v * 3) % 7 - 3) < 0.8 && y > top - 4 ? 0.8 : 0; const n = noise(x * 0.45 + v * 9, y * 0.45); return Math.abs(Math.sin(x * 0.5 + y * 0.35 + v)) < 0.16 ? 0.95 : 0.1 + n * 0.55; }],
    ice: ["cold", (x, y, v) => { const top = 4 + Math.abs(((x + v * 7) % 10) - 5) * 1.2; if (y < top) return 0; return (x + y * 0.5 + v * 5) % 9 < 1.4 ? 1 : 0.4 + noise(x * 0.3 + v * 5, y * 0.2) * 0.4; }]
  };
  const wallKind = g => g.w === 2 ? "stone" : g.w === 3 ? "force" : /wall of fire/i.test(g.n || "") ? "flames" : /wall of thorns/i.test(g.n || "") ? "thorns" : /wall of ice/i.test(g.n || "") ? "ice" : "";
  const wallData = (k, v, f) => field(WW, WH, WALL[k][0], (x, y) => WALL[k][1](x, y, v, f));
  function wall(cx, k, x, y, S, tick) { crisp(cx); const v = Math.abs(x * 3 + y * 5) % 3, f = k === "flames" || k === "force" ? tick % 6 : 0; cx.drawImage(once(`w${k}${v}.${f}`, () => canvas(WW, WH, wallData(k, v, f))), x * S, (y + 1) * S - S * 1.6, S + 0.5, S * 1.6); }

  /* Something that stands or turns in the middle of a lasting area, or around whoever carries it. */
  const FIGURE = {
    ball: ["fire", (x, y, f) => { const d = Math.hypot(x - 12, y - 13), g = f / 6 * 6.283; if (d < 8.6) return lit(x, y, 12, 13, 8.6) + (Math.sin((x - 12) * Math.cos(g) * 0.8 + (y - 13) * Math.sin(g) * 0.8 + d * 0.5) > 0.5 ? -0.35 : 0.18); return d < 11.5 && y < 13 && Math.sin(x * 1.4 + f * 2) > 0.1 && d < 9 + rnd(Math.floor(x) + f) * 3 ? 0.5 : 0; }],
    sentinel: ["radiant", (x, y, f) => { if (disc(x, y, 12, 4.6, 3)) return y > 3.8 && y < 5.4 && x > 10.4 ? 0.1 : 0.95; if (seg(x, y, 19, 1, 19, 22, 0.8)) return y < 4 ? 1 : 0.5; if (Math.hypot((x - 6) / 0.8, y - 13) < 4.4) return Math.abs(x - 6) < 0.8 || Math.abs(y - 13) < 0.8 ? 1 : 0.45; if (y > 7.5 && y < 23 && Math.abs(x - 12) < 3 + (y - 8) * 0.2) return 0.8 - Math.abs(x - 10) * 0.07; return y > 8 && y < 11 && x > 12 && x < 19.5 ? 0.6 : 0; }],
    spirit: ["radiant", (x, y, f) => E.ghost[1](x, y, 0, f)],
    beam: ["radiant", (x, y, f) => Math.abs(x - 12) < 9 ? 0.35 + 0.5 * (1 - Math.abs(x - 12) / 9) - (24 - y) * 0.006 - ((Math.floor(x) + Math.floor(y) + f) % 2 ? 0.3 : 0) : 0]
  };
  const figureOf = n => /flaming sphere/i.test(n) ? "ball" : /guardian of faith/i.test(n) ? "sentinel" : /spirit guardians/i.test(n) ? "spirit" : /moonbeam/i.test(n) ? "beam" : "";
  const figureData = (k, f) => field(N, N, FIGURE[k][0], (x, y) => FIGURE[k][1](x, y, f));
  /* x, y: the middle of the area in squares; r: how far it reaches in squares. */
  function figure(cx, k, x, y, r, S, tick) {
    crisp(cx); const pic = f => once(`p${k}${f}`, () => canvas(N, N, figureData(k, f)));
    if (k === "spirit") { for (let i = 0; i < 4; i++) { const a = i * 1.571 + tick * 0.13, s = S * 1.3; cx.drawImage(pic((tick + i) % 6), x * S + Math.cos(a) * r * S * 0.8 - s / 2, y * S + Math.sin(a) * r * S * 0.62 - s / 2, s, s); } return; }
    if (k === "beam") { const w = r * 2 * S, a = cx.globalAlpha; cx.globalAlpha = a * 0.55; cx.drawImage(pic(tick % 2), x * S - w / 2, (y + r) * S - w * 1.7, w, w * 1.7); cx.globalAlpha = a; return; }
    const s = S * (k === "ball" ? 1.5 : 1.9); cx.drawImage(pic(tick % 6), x * S - s / 2, y * S - s * 0.6, s, s);
  }

  /* While a spell or condition holds somebody: a small loop over the token. */
  const HELD = [[/^asleep/i, "sleep"], [/^held\b|^paraly/i, "bands"], [/^entangled/i, "vines"], [/^webbed/i, "web"], [/^petrif|turning to stone/i, "rock"], [/^burning/i, "flame"], [/^mirror image/i, "copies"], [/^hasted/i, "speed"], [/^stunned|^hypnotised|^confus/i, "whirl"], [/^frightened|^terrified/i, "skull"]];
  const held = names => { for (const [r, k] of HELD) if (names.some(n => r.test(n))) return k; return ""; };
  function hold(cx, k, x, y, r, tick) {
    crisp(cx); const a = cx.globalAlpha;
    if (k === "web") { const s = r * 2.1; cx.globalAlpha = a * 0.85; cx.drawImage(once("hweb", () => canvas(40, 40, field(40, 40, "web", (X, Y) => { const u = X - 20, v = Y - 20, d = Math.hypot(u, v); if (d > 19.5) return 0; const g = ((Math.atan2(v, u) / 0.7854) % 1 + 1) % 1, e = Math.min(g, 1 - g) * d * 0.78; return e < 0.7 ? 0.9 : Math.abs((d + Math.cos((g - 0.5) * 3.14) * 2) % 6 - 3) < 0.6 ? 0.6 : 0; }))), x - s / 2, y - s / 2, s, s); }
    else if (k === "flame") { const s = r * 1.5; cx.drawImage(once("hf" + tick % 6, () => canvas(WW, WH, wallData("flames", 1, tick % 6))), x - s / 2, y + r - s * 1.5, s, s * 1.5); }
    else if (k === "bands" || k === "vines" || k === "rock") { const s = r * 2; cx.globalAlpha = a * (k === "rock" ? 0.6 : 0.85); cx.drawImage(once("e" + k + "6", () => canvas(N, N, emblemData(k, 6))), x - s / 2, y - s / 2, s, s); }
    else if (k !== "copies") { const s = r * 1.05, f = 2 + tick % 5; cx.drawImage(once("e" + k + f, () => canvas(N, N, emblemData(k, f))), x + r * 0.25, y - r * 1.35, s, s); }
    cx.globalAlpha = a;
  }
  return { E, NAMES, WALL, FIGURE, FRAMES, N, WW, WH, emblem, emblemData, show, wallKind, wallData, wall, figureOf, figureData, figure, held, hold };
})();
