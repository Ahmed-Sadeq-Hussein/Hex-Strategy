/* Pixel effects for spells and weapons, used with the pixel art style. Everything is painted here at run time, one small
   picture per frame, and kept. The drawings are original. A kind is a damage type or one of the extras in PAL. */
const Effects = (() => {
  "use strict";
  /* Five tones for each kind, dark to light. */
  const PAL = {
    fire: ["#6d1f1a", "#c2371c", "#f2701f", "#ffb63f", "#fff3b8"], cold: ["#23508c", "#3b86c8", "#6cc0ee", "#b4e8fb", "#ffffff"], lightning: ["#3a35a0", "#5c62e6", "#8f9dff", "#d3dcff", "#ffffff"],
    acid: ["#35591a", "#5d8f22", "#8fc833", "#c8f05a", "#f6ffc4"], poison: ["#274a26", "#3f7434", "#62a046", "#97c866", "#d2ee9f"], necrotic: ["#1c1230", "#3a2358", "#5f3c8c", "#8f63bd", "#cfa6ee"],
    radiant: ["#a8741a", "#dca12a", "#f8cf4c", "#ffeb9a", "#ffffff"], force: ["#5c1f7c", "#9038b8", "#c465e8", "#eaa6fb", "#ffffff"], thunder: ["#41546e", "#647d9c", "#93aac4", "#c9d8e6", "#ffffff"],
    psychic: ["#7a1f5c", "#b83a87", "#e866b0", "#ffa6d4", "#ffe6f3"], magic: ["#43359a", "#6a57cf", "#9484f0", "#c6bcff", "#ffffff"], heal: ["#146b3f", "#1fae5f", "#4fd886", "#a5f3bd", "#ffffff"],
    steel: ["#4a5568", "#7d8a9e", "#b4bfce", "#e2e8f0", "#ffffff"], earth: ["#4a3420", "#76552f", "#a37d48", "#cbab74", "#eddcb4"], plant: ["#2c4a1c", "#4b7328", "#74a03a", "#a4c95c", "#dcedaa"],
    web: ["#6f7a88", "#97a2b0", "#bcc6d1", "#dfe5eb", "#ffffff"], shadow: ["#0e1220", "#1b2134", "#2c3550", "#455172", "#7380a3"], water: ["#1d4f86", "#2f7dbb", "#55aadd", "#9ad8f3", "#ffffff"], bless: ["#a8741a", "#dca12a", "#f8cf4c", "#ffeb9a", "#ffffff"]
  };
  /* How a kind moves when it fills a square. */
  const FORM = { fire: "flame", cold: "crystal", lightning: "bolt", acid: "splash", poison: "cloud", necrotic: "cloud", radiant: "column", force: "burst", thunder: "wave", psychic: "spiral", magic: "sparks", heal: "plus", steel: "dust", earth: "dust", plant: "spike", web: "strands", shadow: "cloud", water: "splash", bless: "sparks" };
  const SAME = { slashing: "steel", piercing: "steel", bludgeoning: "earth", "": "steel" };
  /* Spells whose look is not their damage type. */
  const NAMED = [[/web/, "web"], [/ice storm|sleet|frost|ice\b|snow|blizzard/, "cold"], [/fear|fright|terror|dread|horrify|darkness|shadow|circle of death|turn undead/, "necrotic"], [/entangle|spike growth|thorn|plant|vine|grasping/, "plant"], [/tentacle/, "necrotic"], [/cloudkill|stinking|gas|spore|plague/, "poison"],
    [/sleep|hypnotic|confusion|charm|dominate|suggestion|hold (person|monster)|laughter/, "psychic"], [/moonbeam|guardian|bless|holy|sacred|faerie|daylight|sunb|aid\b/, "radiant"], [/tidal|wave of water|geyser|whirlpool/, "water"], [/earthquake|stone|rock|boulder|erupting/, "earth"], [/thunder|shatter|roar|shriek/, "thunder"], [/cure|heal|restor|revivify|goodberry/, "heal"],
    [/fire|flam|burn|scorch|inferno|lava|meteor/, "fire"], [/lightning|storm|spark/, "lightning"], [/acid/, "acid"], [/poison|venom/, "poison"], [/necro|blight|wither|death|drain/, "necrotic"], [/missile|force|eldritch|disintegrat|spiritual|shield|counterspell/, "force"], [/sword|blade/, "steel"]];
  const kind = (ty, name) => { const n = String(name || "").toLowerCase(), hit = !PAL[ty] || ty === "magic" ? NAMED.find(([r]) => r.test(n)) : null; return hit ? hit[1] : PAL[ty] ? ty : ty in SAME ? SAME[ty] : "magic"; };

  const rgb = Object.fromEntries(Object.entries(PAL).map(([k, l]) => [k, l.map(h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)))])), DITHER = [-0.09, 0.03, 0.09, -0.03];
  const wrap = (x, y) => { const m = v => ((v % 20) + 20) % 20, i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, h = (p, q) => rnd(m(p) * 3.17 + m(q) * 11.93 + 5), s = a * a * (3 - 2 * a), t = b * b * (3 - 2 * b); return (h(i, j) * (1 - s) + h(i + 1, j) * s) * (1 - t) + (h(i, j + 1) * (1 - s) + h(i + 1, j + 1) * s) * t; };   // noise that repeats every 20 steps, so patches of ground join up
  const rnd = n => { const v = Math.sin(n * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };
  const noise = (x, y) => { const i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, h = (p, q) => rnd(p * 7.3 + q * 157.7), s = a * a * (3 - 2 * a), t = b * b * (3 - 2 * b); return (h(i, j) * (1 - s) + h(i + 1, j) * s) * (1 - t) + (h(i, j + 1) * (1 - s) + h(i + 1, j + 1) * s) * t; };
  /* Paints f(x, y): 0 or less is empty, up to 1 is brightest. */
  function field(w, h, k, f) {
    const d = new Uint8ClampedArray(w * h * 4), c = rgb[k];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = f(x + 0.5, y + 0.5); if (!(v > 0)) continue; const q = c[Math.max(0, Math.min(4, Math.floor((v + DITHER[(x & 1) + 2 * (y & 1)]) * 5)))], i = (y * w + x) * 4; d[i] = q[0]; d[i + 1] = q[1]; d[i + 2] = q[2]; d[i + 3] = 255; }
    return d;
  }
  const near = (x, y, ax, ay, bx, by) => { const dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(x - ax - t * dx, y - ay - t * dy); };
  const plus = (x, y, a, b, r) => { const p = Math.abs(x - a), q = Math.abs(y - b); return (p < 1 && q < r) || (q < 1 && p < r) ? 1 - Math.max(p, q) / (r + 1) * 0.5 : 0; };

  /* One square of an effect. 24 x 36 with the ground at y = 32, so flames can rise above their square. */
  const CW = 24, CH = 36, FRAMES = 10, KINDS = 3;
  const CELL = {
    flame(q, v, f) { const up = Math.min(1, q * 4) * (1 - Math.max(0, q - 0.35) / 0.65), tall = 6 + 25 * up, lean = (rnd(v * 9) - 0.5) * 6; return (x, y) => { const h = (32.5 - y) / tall; if (h < 0 || h > 1.15) return 0; const u = Math.abs(x - 12 - lean * h + (noise(y * 0.25 + f * 1.7, v * 5) - 0.5) * 7 * h) / (10.5 * (0.4 + 0.6 * up)); return (1.12 - u * (0.55 + h) - h * 0.8 + (noise(x * 0.35 + v * 9, y * 0.3 + f * 1.6) - 0.5) * 0.7) * (1 - q * 0.45) - 0.12; }; },
    crystal(q, v) { const up = Math.min(1, q * 5), L = [0, 1, 2, 3].map(i => [4 + i * 5 + rnd(v * 7 + i) * 3, 9 + rnd(v * 3 + i * 5) * 16, (rnd(v + i * 11) - 0.5) * 8]), gone = Math.max(0, q - 0.6) / 0.4; return (x, y) => { let b = 0; for (const [a, h, l] of L) { const t = (32 - y) / (h * up); if (t < 0 || t > 1) continue; const u = (x - a - l * t) / (3.4 * (1 - t) + 0.3); if (Math.abs(u) <= 1) b = Math.max(b, u < -0.2 ? 0.95 : u < 0.35 ? 0.62 : 0.3); } return b && rnd(Math.floor(x / 2) * 13 + Math.floor(y / 2) * 71 + v) > gone * 1.1 ? b : 0; }; },
    bolt(q, v, f) { const on = q < 0.75 && f % 3 !== 2, P = [[12 + (rnd(v + f) - 0.5) * 10, 0]]; for (let i = 1; i <= 5; i++) P.push([i === 5 ? 12 : 12 + (rnd(v * 5 + i * 3 + f * 17) - 0.5) * 14, i * 6.3]); return (x, y) => { let d = 99; if (on) for (let i = 1; i < 6; i++) d = Math.min(d, near(x, y, ...P[i - 1], ...P[i])); if (d < 0.9) return 1; if (d < 2) return 0.55; for (let i = 0; i < 5; i++) { const a = i * 1.3 + v, r = 2 + q * 10; if (Math.abs(x - 12 - Math.cos(a) * r) < 1 && Math.abs(y - 30 - Math.sin(a) * r * 0.4) < 1) return 0.8 - q * 0.6; } return 0; }; },
    splash(q, v) { const r = 10.5 * Math.min(1, q * 3), fade = Math.max(0, q - 0.65) / 0.35; return (x, y) => { for (let i = 0; i < 6; i++) { const a = (rnd(v * 9 + i) - 0.5) * 20, t = q * 1.6 - rnd(i + v) * 0.3; if (t < 0 || t > 1) continue; const X = 12 + a * t, Y = 30 - Math.sin(t * Math.PI) * (12 + rnd(i * 3 + v) * 12); if (Math.hypot(x - X, y - Y) < 1.7) return x < X ? 1 : 0.6; } const e = Math.hypot((x - 12) / r, (y - 29) / (r * 0.42)); if (e > 1 || rnd(Math.floor(x) * 3 + Math.floor(y) * 91) < fade) return 0; return e > 0.8 ? 0.2 : 0.45 + (noise(x * 0.5 + v * 3, y * 0.7 + q * 6) > 0.62 ? 0.4 : 0); }; },
    cloud(q, v) { const L = [0, 1, 2, 3, 4].map(i => [4 + rnd(v * 3 + i) * 16, 29 - rnd(v + i * 7) * 9 - q * 10, (3.5 + rnd(i * 5 + v) * 4) * Math.sin(Math.min(1, q * 1.15 + 0.12) * Math.PI)]); return (x, y) => { let b = 0; for (const [a, c, r] of L) { const d = Math.hypot(x - a, y - c); if (d < r) b = Math.max(b, 0.28 + 0.62 * (1 - Math.hypot(x - a + r * 0.35, y - c + r * 0.4) / (r * 1.4))); } return b; }; },
    column(q, v, f) { const w = 9.5 * Math.min(1, q * 6) * (1 - Math.max(0, q - 0.35) / 0.65); return (x, y) => { const u = Math.abs(x - 12) / w; if (u < 1 && y < 32) return 0.35 + 0.65 * (1 - u) + (noise(x, y * 0.2 + f * 2) - 0.5) * 0.3 - Math.max(0, 14 - y) * 0.085; for (let i = 0; i < 5; i++) { const s = plus(x, y, 3 + rnd(i + v) * 18, 30 - ((rnd(i * 3 + v) + q) % 1) * 28, i % 2 ? 2 : 3); if (s && q < 0.92) return s; } return 0; }; },
    burst(q, v) { const r = 2 + q * 11; return (x, y) => { const d = Math.abs(x - 12) + Math.abs((y - 21) * 1.05), n = Math.abs(d - r); if (n < 2.6 * (1 - q) + 0.6) return 1 - n * 0.25 - q * 0.4; return d < r && q < 0.4 ? 0.55 + (noise(x * 0.6, y * 0.6 + v) - 0.5) * 0.5 : 0; }; },
    wave(q, v) { return (x, y) => { let b = 0; for (const o of [0, 0.22, 0.44]) { const t = (q - o) / 0.56; if (t < 0 || t > 1) continue; const n = Math.abs(Math.hypot(x - 12, (y - 25) * 1.9) - t * 15); if (n < 1.8 * (1 - t * 0.6)) b = Math.max(b, 1 - t * 0.7 - n * 0.2); } return b; }; },
    spiral(q, v) { const R = 11 * Math.sin(Math.min(1, q * 1.1 + 0.1) * Math.PI); return (x, y) => { const X = x - 12, Y = (y - 21) * 1.1, d = Math.hypot(X, Y), a = Math.atan2(Y, X) + v; if (d > R || d < 0.5) return d < 1.5 && R > 2 ? 1 : 0; const s = ((a / 6.283 + d * 0.17 - q * 2.2) % 1 + 2) % 1; return s < 0.42 ? 0.95 - s * 1.2 - d / 40 : 0; }; },
    sparks(q, v) { return (x, y) => { for (let i = 0; i < 6; i++) { const t = (q * 1.3 - i * 0.07), a = 3 + rnd(v * 5 + i) * 18, b = 31 - rnd(v + i * 9) * 16 - t * 9; if (t < 0 || t > 1) continue; const s = plus(x, y, a, b, 3.6 * Math.sin(t * Math.PI)); if (s) return s; } return 0; }; },
    plus(q, v) { return (x, y) => { for (let i = 0; i < 3; i++) { const t = q * 1.35 - i * 0.17; if (t < 0 || t > 1) continue; const a = 5 + i * 7, b = 29 - t * 20 - (i % 2) * 3, p = Math.abs(x - a), r = Math.abs(y - b), g = t > 0.8 ? 2 : 3.6; if ((p < 1.3 && r < g) || (r < 1.3 && p < g)) return p < 0.8 && r < 0.8 ? 1 : 0.62; } return 0; }; },
    dust(q, v) { return (x, y) => { let b = 0; for (let i = 0; i < 7; i++) { const a = rnd(v * 5 + i) * 3.14, d = 3 + q * (5 + rnd(i * 3 + v) * 9), X = 12 + Math.cos(a) * d, Y = 30 - Math.sin(a) * d, r = (1.4 + rnd(i + v * 2) * 2) * (1 - q * 0.8); if (Math.abs(x - X) < r && Math.abs(y - Y) < r) b = Math.max(b, x < X && y < Y ? 0.9 : 0.5); } return b; }; },
    spike(q, v) { const up = Math.sin(Math.min(1, q * 1.05 + 0.08) * Math.PI) ** 0.5, L = [0, 1, 2, 3].map(i => [3 + i * 6, 8 + rnd(v * 3 + i) * 14, (rnd(v + i * 5) - 0.5) * 12]); return (x, y) => { let b = 0; for (const [a, h, l] of L) { const t = (32 - y) / (h * up); if (t < 0 || t > 1) continue; const u = (x - a - Math.sin(t * 2) * l) / (2 * (1 - t) + 0.5); if (Math.abs(u) < 1) b = Math.max(b, u < 0 ? 0.75 : 0.35); } return b; }; },
    strands(q, v) { const r = 14 * Math.min(1, q * 3.5), fade = Math.max(0, q - 0.7) / 0.3; return (x, y) => { const X = x - 12, Y = y - 22, d = Math.hypot(X, Y); if (d > r || rnd(Math.floor(x) + Math.floor(y) * 57) < fade) return 0; const a = ((Math.atan2(Y, X) + v * 0.4) / 0.7854 % 1 + 1) % 1, side = Math.min(a, 1 - a) * d * 0.78; return side < 0.7 ? 0.95 : Math.abs((d + Math.cos((a - 0.5) * 3.14) * 1.4) % 4.5 - 2) < 0.6 ? 0.6 : 0; }; }
  };
  const canvas = (w, h, d) => { const c = document.createElement("canvas"); c.width = w; c.height = h; c.getContext("2d").putImageData(new ImageData(d, w, h), 0, 0); return c; }, kept = new Map();
  const once = (k, make) => { let c = kept.get(k); if (!c) kept.set(k, c = make()); return c; };
  const cellData = (k, v, f) => field(CW, CH, k, CELL[FORM[k]](f / (FRAMES - 1), v + 1, f));
  const cell = (k, v, f) => once(`c${k}${v}.${f}`, () => canvas(CW, CH, cellData(k, v, f)));

  /* Things in flight, painted once for each of 16 directions. */
  const FN = 32, TURNS = 16, arrowed = new Set(["steel"]);
  const flyData = (k, turn, f) => {
    const g = turn / TURNS * 6.2832, c = Math.cos(g), s = Math.sin(g);
    return field(FN, FN, k, (x, y) => {
      const X = x - 16, Y = y - 16, a = X * c + Y * s, b = -X * s + Y * c;
      if (arrowed.has(k)) return a > 6 && a < 13 && Math.abs(b) < (13 - a) * 0.45 ? 1 : Math.abs(b) < 0.8 && a > -11 && a <= 6 ? 0.45 : a < -7 && a > -13 && Math.abs(b) < 2.6 && Math.abs(b) > (a + 11) * 0.4 ? 0.8 : 0;
      if (k === "earth") return Math.hypot(a - 4, b) < 5 ? (X + Y < 2 ? 0.75 : 0.4) : a < 0 && a > -12 && Math.abs(b) < 3 && rnd(Math.floor(x / 2) * 7 + Math.floor(y / 2) * 31 + f) > 0.7 ? 0.7 : 0;
      if (k === "cold") { if (a > 13 || a < -15) return 0; const n = a < -10.5 ? 9 : Math.abs(b) / (a > 2 ? (14 - a) * 0.36 : 4.3 * (1 + (a - 2) / 13)); return n < 1 && a > -11 ? (b < 0 ? 0.95 : 0.6) - n * 0.2 : a < -4 && a > -15 && Math.abs(b) < 5 && rnd(Math.floor(x / 2) * 7 + Math.floor(y / 2) * 31 + f) > 0.82 ? 0.8 : 0; }
      const head = 1.15 - Math.hypot(a - 6, b) / 6, w = 5.4 * (1 + (a - 6) / 21), tail = a < 6 && w > 0 ? 0.92 - Math.abs(b + (noise(a * 0.3 + f * 1.9, 3) - 0.5) * 4 * (6 - a) / 14) / w * 0.75 + (a - 6) * 0.034 + (noise(a * 0.45 + f * 2.3, b * 0.45) - 0.5) * 0.6 : 0;
      return Math.max(head, tail > 0.12 ? tail : 0);
    });
  };
  /* Arrows, bolts, bullets and thrown weapons. Each is a shape pointing right, `a` along its flight and `b` across it. */
  const tri = (a, b, from, to, wide) => a >= from && a <= to && Math.abs(b) <= (to - a) / (to - from) * wide, bar = (a, b, from, to, half) => a >= from && a <= to && Math.abs(b) <= half;
  const MISSILE = {
    arrow: (a, b) => tri(a, b, 7, 13, 2.8) ? 1 : bar(a, b, -11, 7, 0.8) ? 0.4 : a < -7 && a > -13 && Math.abs(b) < 2.8 && Math.abs(b) > (a + 11) * 0.4 ? 0.8 : 0,
    bolt: (a, b) => tri(a, b, 3, 9, 3) ? 1 : bar(a, b, -7, 3, 1.3) ? 0.35 : bar(a, b, -8, -4, 2.6) ? 0.7 : 0,
    needle: (a, b) => bar(a, b, -3, 6, 0.6) ? 0.95 : bar(a, b, -6, -3, 1.6) ? 0.6 : 0,
    dart: (a, b) => tri(a, b, 2, 8, 1.9) ? 1 : bar(a, b, -4, 2, 0.8) ? 0.4 : bar(a, b, -8, -4, 2.6) ? 0.75 : 0,
    spear: (a, b) => tri(a, b, 7, 15, 3.2) ? 1 : bar(a, b, 5, 7, 2) ? 0.7 : bar(a, b, -15, 5, 1) ? 0.4 : 0,
    dagger: (a, b) => tri(a, b, 0, 9, 2.4) ? (b < 0 ? 1 : 0.75) : bar(a, b, -2, 0, 3.6) ? 0.55 : bar(a, b, -7, -2, 1.1) ? 0.3 : 0,
    axe: (a, b) => bar(a, b, -9, 7, 1) ? 0.35 : a > 0 && a < 9 && b > 0.8 && b < 7.5 && Math.abs(a - 4.5) < 1.6 + b * 0.42 ? (b > 5.8 ? 1 : 0.75) : 0,
    hammer: (a, b) => bar(a, b, 3, 8, 5.4) ? (b < -3 ? 1 : 0.75) : bar(a, b, -9, 3, 1) ? 0.35 : 0,
    stone: (a, b) => Math.hypot(a, b) < 3.4 ? (b < 0 ? 0.85 : 0.5) : 0,
    ball: (a, b) => Math.hypot(a - 5, b) < 2.1 ? 1 : a < 5 && a > -13 && Math.abs(b) < 1.3 * (a + 13) / 18 ? 0.25 + (a + 13) / 36 : 0,
    pellet: (a, b) => Math.hypot(a - 3, b) < 1.5 ? 1 : a < 3 && a > -6 && Math.abs(b) < 0.7 ? 0.45 : 0
  };
  /* Which one an attack sends off, from its name. spin: turns over in the air. flash: a gun going off, larger for bigger guns. */
  const SHOTS = [[/blunderbuss|shotgun/i, { m: "pellet", many: 6, flash: 1.5 }], [/musket|rifle/i, { m: "ball", flash: 1.25 }], [/pistol|pepperbox|revolver|\bgun\b/i, { m: "ball", flash: 0.85 }], [/cross-?bow/i, { m: "bolt" }], [/bow\b|arrow/i, { m: "arrow" }], [/blowgun|needle/i, { m: "needle" }], [/\bdarts?\b/i, { m: "dart" }], [/dagger|knife|knives/i, { m: "dagger", spin: 1 }], [/axe/i, { m: "axe", spin: 1 }], [/hammer|mace|club/i, { m: "hammer", spin: 1 }], [/javelin|spear|trident|pike|harpoon|lance/i, { m: "spear" }], [/\bsling|\bstones?\b/i, { m: "stone", spin: 1 }]];
  const missile = name => { const s = SHOTS.find(([r]) => r.test(name || "")); return s ? s[1] : null; };
  const laced = name => { const n = String(name || ""); return /flame ammunition/i.test(n) ? "fire" : /frost ammunition/i.test(n) ? "cold" : /storm ammunition/i.test(n) ? "lightning" : /blessed ammunition/i.test(n) ? "radiant" : /tangling/i.test(n) ? "web" : /\+\d ammunition/i.test(n) ? "force" : /poison|venom|numbing|stillblood/i.test(n) ? "poison" : ""; };
  /* Wooden shafts and steel heads, or hot lead, with a dark edge so they show on pale ground too. */
  const TINT = { wood: ["#5a3a1e", "#8a5a2c", "#b98a4e", "#cdd6e2", "#ffffff"], lead: PAL.fire }, EDGE = [24, 26, 38];
  const missileData = (m, turn) => {
    const g = turn / TURNS * 6.2832, c = Math.cos(g), s = Math.sin(g), d = new Uint8ClampedArray(FN * FN * 4), tint = TINT[m === "ball" || m === "pellet" ? "lead" : "wood"].map(h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)));
    const at = (x, y) => { const X = x - 15, Y = y - 15, v = MISSILE[m](X * c + Y * s, -X * s + Y * c); return v > 0 ? Math.min(4, Math.floor(v * 5)) : -1; }, put = (x, y, q) => { const i = (y * FN + x) * 4; d[i] = q[0]; d[i + 1] = q[1]; d[i + 2] = q[2]; d[i + 3] = 255; };
    for (let y = 0; y < FN; y++) for (let x = 0; x < FN; x++) { const v = at(x, y); if (v >= 0) put(x, y, tint[v]); else if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => at(x + a, y + b) >= 0)) put(x, y, EDGE); }
    return d;
  };
  const flying = (m, turn) => once(`m${m}${turn}`, () => canvas(FN, FN, missileData(m, turn)));
  function toss(cx, f, S) {
    if (f.t < 0) return; crisp(cx); const q = Math.min(1, f.t / f.d), x = f.a[0] + (f.b[0] - f.a[0]) * q, arc = f.spin ? Math.sin(q * Math.PI) * Math.min(S * 0.9, Math.hypot(f.b[0] - f.a[0], f.b[1] - f.a[1]) * 0.14) : 0, y = f.a[1] + (f.b[1] - f.a[1]) * q - arc, s = Math.max(FN * 1.3, S * 1.7);
    if (f.lace) { cx.fillStyle = PAL[f.lace][2]; for (let i = 1; i < 9; i++) { const k = q - i * 0.035; if (k <= 0) break; const p = Math.max(3, S * 0.2 - i * 0.7); cx.fillRect(Math.round(f.a[0] + (f.b[0] - f.a[0]) * k + (rnd(i * 7 + Math.floor(f.t / 40)) - 0.5) * 7), Math.round(f.a[1] + (f.b[1] - f.a[1]) * k - arc + (rnd(i * 11 + Math.floor(f.t / 40)) - 0.5) * 7), p, p); } }
    cx.drawImage(flying(f.m, (turnOf(f.a, f.b) + (f.spin ? Math.floor(f.t / 35) * 2 : 0)) % TURNS), x - s / 2, y - s / 2, s, s);
  }
  /* A gun going off: a star of fire at the muzzle, then smoke that spreads and thins. */
  function flash(cx, f, S) {
    if (f.t < 0) return; const L = Math.hypot(f.b[0] - f.a[0], f.b[1] - f.a[1]) || 1, ux = (f.b[0] - f.a[0]) / L, uy = (f.b[1] - f.a[1]) / L, x = f.a[0] + ux * S * 0.55, y = f.a[1] + uy * S * 0.55, z = S / 24 * f.size, dot = (a, b, p, c) => { cx.fillStyle = c; cx.fillRect(Math.round(a - p / 2), Math.round(b - p / 2), Math.ceil(p), Math.ceil(p)); };
    if (f.t < 110) { const F = PAL.fire; for (let i = 0; i < 9; i++) { const g = (i % 2 ? 1 : -1) * (i >> 1) * 0.32, r = (12 - (i >> 1) * 1.7) * z; for (let j = 0; j < 5; j++) { const k = j / 4 * r; dot(x + (ux * Math.cos(g) - uy * Math.sin(g)) * k, y + (uy * Math.cos(g) + ux * Math.sin(g)) * k, (4.4 - j * 0.6) * z, F[Math.max(1, 4 - j)]); } } }
    const q = f.t / f.d; cx.save(); cx.globalAlpha = 0.75 * (1 - q); for (let i = 0; i < 11; i++) { const g = (rnd(i * 3 + 1) - 0.5) * 1.5, r = (4 + rnd(i * 5) * 17 * Math.sqrt(q)) * z; dot(x + (ux * Math.cos(g) - uy * Math.sin(g)) * r, y + (uy * Math.cos(g) + ux * Math.sin(g)) * r - q * 9 * z, (2.5 + rnd(i * 9) * 3 + q * 3) * z, i % 3 ? "#c9ccd6" : "#8d919e"); } cx.restore();
  }
  const fly = (k, turn, f) => once(`f${k}${turn}.${f}`, () => canvas(FN, FN, flyData(k, turn, f)));
  /* A blow landing: a curved stroke that sweeps round and thins out. */
  const slashData = (k, turn, f) => { const g = turn / TURNS * 6.2832, head = -1.5 + (f + 1) / 6 * 3.2; return field(FN, FN, k, (x, y) => { const X = x - 16, Y = y - 16, d = Math.hypot(X, Y); let a = Math.atan2(Y, X) - g; a = ((a + 3.1416) % 6.2832 + 6.2832) % 6.2832 - 3.1416; const t = (head - a) / 2; return t < 0 || t > 1 || a < -1.5 || a > 1.5 ? 0 : Math.abs(d - 11.5) < 3.4 * (1 - t) * Math.cos(a) + 0.4 ? 1 - t * 0.75 - Math.max(0, 11 - d) * 0.12 : 0; }); };
  const slash = (k, turn, f) => once(`s${k}${turn}.${f}`, () => canvas(FN, FN, slashData(k, turn, f)));
  const turnOf = (a, b) => (Math.round(Math.atan2(b[1] - a[1], b[0] - a[0]) / 6.2832 * TURNS) + TURNS * 2) % TURNS;

  /* Lasting areas: one square of ground, looping. The look names are those in replay.js. */
  const GN = 20, LOOPS = 6, GROUND = { web: "web", fire: "fire", ice: "cold", spikes: "plant", tentacles: "necrotic", holy: "radiant", hush: "thunder", poison: "poison", swarm: "earth", blades: "steel", grease: "earth", boon: "water", force: "force", fog: "web", dark: "shadow" };
  const PATCH = 4, JOINED = new Set(["web", "ice", "fog", "dark", "poison", "grease"]);   // these run on from square to square, so they are painted four squares wide and keep step
  const groundData = (look, v, f) => { const k = GROUND[look], w = f / LOOPS * 6.2832; const size = JOINED.has(look) ? GN * PATCH : GN; return field(size, size, k, (x, y) => {
    if (look === "web") { x %= GN; y %= GN; const a = Math.abs(x - y), b = Math.abs(x + y - 20), d = Math.abs(x - 10) + Math.abs(y - 10); return a < 1 || b < 1 ? 0.8 : Math.abs(d % 6 - 3) < 0.6 ? 0.45 : 0; }
    if (look === "fire") { for (const [a, b, h] of [[5, 18, 13], [14, 19, 15], [10, 10, 8]]) { const t = (b - y) / (h * (0.8 + 0.2 * Math.sin(w + a + v))); if (t < 0 || t > 1) continue; const u = Math.abs(x - a - Math.sin(w + t * 4 + v + a) * 1.6 * t) / (4 * (1 - t) + 0.4); if (u < 1) return 1.05 - u * 0.5 - t * 0.6; } return 0; }
    if (look === "ice") { const p = Math.floor(x / GN) + Math.floor(y / GN) * 3, c = Math.abs(wrap(x * 0.25, y * 0.25) - 0.5); return c < 0.03 ? 0.95 : (x + y * 1.5) % 40 < 1.2 + (f === p % LOOPS ? 2 : 0) && wrap(x * 0.25 + 3, y * 0.25) > 0.45 ? 0.8 : 0; }
    if (look === "spikes") { for (const [a, b, h] of [[4, 17, 9], [11, 11, 8], [16, 19, 11]]) { const t = (b - y) / h, u = Math.abs(x - a - t * 2) / (2.3 * (1 - t) + 0.2); if (t >= 0 && t <= 1 && u < 1) return x < a + t * 2 ? 0.8 : 0.4; } return 0; }
    if (look === "tentacles") { for (const [a, b] of [[5, 19], [14, 17]]) { const t = (b - y) / 16, X = a + Math.sin(t * 4 + w + a + v) * 3 * t; if (t >= 0 && t <= 1 && Math.abs(x - X) < 2.4 * (1 - t) + 0.6) return x < X ? 0.7 : 0.35; } return 0; }
    if (look === "holy" || look === "boon") { for (let i = 0; i < 3; i++) { const t = ((f / LOOPS + rnd(i * 3 + v)) % 1), s = plus(x, y, 3 + rnd(i + v * 5) * 14, 18 - t * 15, 2.8 * Math.sin(t * Math.PI)); if (s) return s; } return 0; }
    if (look === "blades") { for (let i = 0; i < 2; i++) { const g = w + i * 3.14 + v, d = near(x, y, 10 + Math.cos(g) * 3, 10 + Math.sin(g) * 3, 10 + Math.cos(g + 0.7) * 8.5, 10 + Math.sin(g + 0.7) * 8.5); if (d < 1.1) return 0.95 - d * 0.3; } return 0; }
    if (look === "swarm") { for (let i = 0; i < 7; i++) if (Math.abs(x - 10 - Math.cos(w + i * 2.4 + v) * (3 + i)) < 1 && Math.abs(y - 10 - Math.sin(w * (i % 2 ? 1 : 2) + i * 1.7) * 7) < 1) return i % 2 ? 0.15 : 0.6; return 0; }
    if (look === "hush" || look === "force") { const d = Math.abs(Math.hypot(x - 10, y - 10) - 3 - f / LOOPS * 6); return d < 0.9 ? 0.9 - f / LOOPS * 0.7 : 0; }
    if (look === "grease") { const n = wrap(x * 0.25, y * 0.25) * 0.65 + wrap(x * 0.5, y * 0.5 + 2) * 0.35; return n > 0.5 ? (n > 0.6 && x + y < 26 ? 0.85 : 0.3) : 0; }
    const n = wrap(x * 0.25 + Math.cos(w) * 0.55, y * 0.25 + Math.sin(w) * 0.55) * 0.7 + wrap(x * 0.5 - Math.cos(w) * 0.4, y * 0.5) * 0.3; return n > (look === "poison" ? 0.46 : 0.36) ? 0.12 + (n - 0.4) * 1.5 : 0;   // drifting smoke, for clouds, fog and darkness
  }); };
  const ground = (look, v, f) => once(`g${look}${v}.${f}`, () => { const d = groundData(look, v, f), n = Math.sqrt(d.length / 4); return canvas(n, n, d); });

  /* Drawing on the map. S is the size of a square. */
  const crisp = cx => { cx.imageSmoothingEnabled = false; };
  /* f.cells fill outwards from f.from, a little later for each square further away. */
  function spread(f, W, S) {
    const xs = f.cells.map(c => [c % W, (c / W) | 0]), mid = f.from || [xs.reduce((a, p) => a + p[0], 0) / xs.length, xs.reduce((a, p) => a + p[1], 0) / xs.length];
    const far = Math.max(1, ...xs.map(p => Math.hypot(p[0] - mid[0], p[1] - mid[1])));
    f.at = xs.map(p => [p[0] * S, p[1] * S, Math.hypot(p[0] - mid[0], p[1] - mid[1]) / far * 0.38, (p[0] * 7 + p[1] * 13) % KINDS]).sort((a, b) => a[1] - b[1]);
  }
  function area(cx, f, W, S) {
    if (!f.at) spread(f, W, S); if (f.t < 0) return; crisp(cx); const q = f.t / f.d;
    for (const [x, y, wait, v] of f.at) { const p = (q - wait) / 0.62; if (p >= 0 && p < 1) cx.drawImage(cell(f.ty, v, Math.floor(p * FRAMES)), x - S * 0.1, y - S * 0.62, S * 1.2, S * 1.8); }
  }
  /* The same picture over a creature n squares wide. */
  function burst(cx, f, S) { if (f.t < 0) return; crisp(cx); const w = S * 1.25 * f.r, h = w * 1.5; cx.drawImage(cell(f.ty, f.v || 0, Math.min(FRAMES - 1, Math.floor(f.t / f.d * FRAMES))), f.b[0] - w / 2, f.b[1] + S * f.r * 0.5 - h * 0.9, w, h); }
  function shot(cx, f, S) {
    if (f.t < 0) return; crisp(cx); const q = Math.min(1, f.t / f.d);
    if (f.ty === "lightning" || f.beam) {   // a jagged line, new every few frames
      const n = Math.max(3, Math.round(Math.hypot(f.b[0] - f.a[0], f.b[1] - f.a[1]) / 22)), seed = Math.floor(f.t / 55), L = Math.hypot(f.b[0] - f.a[0], f.b[1] - f.a[1]) || 1, nx = -(f.b[1] - f.a[1]) / L, ny = (f.b[0] - f.a[0]) / L, end = Math.min(1, q * 3), P = [];
      for (let i = 0; i <= n; i++) { const t = i / n * end, o = i && i < n && !f.beam ? (rnd(seed * 13 + i * 7) - 0.5) * 26 : 0; P.push([f.a[0] + (f.b[0] - f.a[0]) * t + nx * o, f.a[1] + (f.b[1] - f.a[1]) * t + ny * o]); }
      const px = 2.5, c = PAL[f.ty]; for (const [col, w] of [[c[1], 7.5], [c[4], 2.5]]) { cx.fillStyle = col; for (let i = 1; i <= n; i++) { const [a, b] = [P[i - 1], P[i]], m = Math.ceil(Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1])) / px); for (let j = 0; j <= m; j++) cx.fillRect(Math.round((a[0] + (b[0] - a[0]) * j / m) / px) * px - w / 2, Math.round((a[1] + (b[1] - a[1]) * j / m) / px) * px - w / 2, w, w); } }
      return;
    }
    const s = FN * (f.big ? 2.2 : 1.35); cx.drawImage(fly(f.ty, turnOf(f.a, f.b), Math.floor(f.t / 60) % 4), f.a[0] + (f.b[0] - f.a[0]) * q - s / 2, f.a[1] + (f.b[1] - f.a[1]) * q - s / 2, s, s);
  }
  function blow(cx, f, S) { if (f.t < 0) return; crisp(cx); const s = S * 1.5 * (f.r || 1); cx.drawImage(slash(f.ty, turnOf(f.a, f.b), Math.min(5, Math.floor(f.t / f.d * 6))), f.b[0] - s / 2, f.b[1] - s / 2, s, s); }
  function floor(cx, look, x, y, S, tick) { crisp(cx); const joined = JOINED.has(look), i = Math.round(x), j = Math.round(y); if (joined) cx.drawImage(ground(look, 0, tick % LOOPS), (i & 3) * GN, (j & 3) * GN, GN, GN, x * S, y * S, S, S); else cx.drawImage(ground(look, Math.abs(i * 5 + j * 3) % 3, Math.abs(tick + i + j * 2) % LOOPS), x * S, y * S, S, S); }
  const DRAW = { shot, slash: blow, burst, toss, flash };
  /* Returns false for things that have no pixel version, such as damage numbers. */
  const draw = (cx, f, S) => { if (!DRAW[f.k] || !f.ty) return false; DRAW[f.k](cx, f, S); return true; };
  return { PAL, FORM, GROUND, CW, CH, FN, GN, FRAMES, LOOPS, TURNS, kind, cellData, flyData, MISSILE, missile, missileData, laced, slashData, groundData, area, draw, floor, paint: { field, canvas, once, rnd, near, noise } };
})();
