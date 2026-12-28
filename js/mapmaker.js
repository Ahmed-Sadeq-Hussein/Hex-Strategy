/* Builds maps from a style, a size and a number. The same three always give the same map.
   Every open square can be reached on foot from every other, apart from chasms. */
const MapMaker = (() => {
  const STYLES = { wilds: "Wilderness", caverns: "Caverns", halls: "Dungeon halls", town: "Town streets", marsh: "Marsh", warcamp: "Battlefield", coast: "Islands and sea" };
  function make(style, w, h, seed, again) {
    const R = Engine.rng(seed * 7919 + w * 31 + h), I = (a, b) => a + Math.floor(R() * (b - a + 1)), g = Array.from({ length: h }, () => Array(w).fill("."));
    const inside = (x, y) => x >= 0 && y >= 0 && x < w && y < h, put = (x, y, c) => { if (inside(x, y)) g[y][x] = c; };
    const blob = (x, y, r, c, p) => { for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) if (Math.hypot(i, j) <= r * (0.75 + R() * 0.4) && R() < (p || 1)) put(x + i, y + j, c); };
    const scatter = (share, f) => { for (let n = Math.round(w * h * share); n > 0; n--) f(I(0, w - 1), I(0, h - 1)); };
    const box = (x, y, bw, bh, wall, floor) => { for (let j = 0; j < bh; j++) for (let i = 0; i < bw; i++) put(x + i, y + j, i && j && i < bw - 1 && j < bh - 1 ? floor : wall); };
    /* a wandering band from top to bottom, with crossings */
    const river = (x, wide, c, gaps) => { const at = Array.from({ length: gaps }, (_, i) => Math.floor((i + 0.5) * h / gaps) + I(-2, 2)); for (let y = 0; y < h; y++) { if (R() < 0.45) x += I(-1, 1); x = Math.max(2, Math.min(w - wide - 2, x)); if (at.some(a => Math.abs(a - y) <= 1)) continue; for (let i = 0; i < wide; i++) put(x + i, y, c); } };
    if (style === "wilds") {
      scatter(0.004, (x, y) => blob(x, y, I(2, 4), "~", 0.85)); scatter(0.005, (x, y) => blob(x, y, I(1, 2), "#", 0.45)); scatter(0.02, (x, y) => put(x, y, "#")); scatter(0.012, (x, y) => put(x, y, "o"));
      if (w >= 40) river(Math.floor(w * 0.68), 4, "~", 3);
    } else if (style === "marsh") {
      scatter(0.013, (x, y) => blob(x, y, I(2, 4), "~")); scatter(0.02, (x, y) => put(x, y, "#")); scatter(0.02, (x, y) => put(x, y, "o"));
    } else if (style === "caverns") {
      let c = g.map((r, y) => r.map((_, x) => x < 1 || y < 1 || x > w - 2 || y > h - 2 || R() < 0.43));
      for (let k = 0; k < 5; k++) c = c.map((r, y) => r.map((_, x) => { let n = 0; for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) if (!inside(x + i, y + j) || c[y + j][x + i]) n++; return n >= 5; }));
      c.forEach((r, y) => r.forEach((v, x) => { if (v) g[y][x] = "#"; }));
      scatter(0.006, (x, y) => { for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) if (inside(x + i, y + j) && g[y + j][x + i] === "." && R() < 0.6) put(x + i, y + j, "~"); }); scatter(0.01, (x, y) => { if (g[y][x] === ".") put(x, y, "o"); });
    } else if (style === "halls") {
      for (const r of g) r.fill("#");
      const rooms = [], tries = Math.round(w * h / 12);
      for (let k = 0; k < tries; k++) { const rw = I(6, Math.min(16, w >> 1)), rh = I(5, Math.min(12, h >> 1)), x = I(1, w - rw - 1), y = I(1, h - rh - 1); if (rooms.some(q => x <= q[0] + q[2] && q[0] <= x + rw && y <= q[1] + q[3] && q[1] <= y + rh)) continue; rooms.push([x, y, rw, rh]); for (let j = 0; j < rh; j++) for (let i = 0; i < rw; i++) put(x + i, y + j, "."); }
      rooms.sort((a, b) => a[0] + a[2] / 2 - b[0] - b[2] / 2);
      const mid = q => [q[0] + (q[2] >> 1), q[1] + (q[3] >> 1)], dig = (a, b) => { let [x, y] = mid(a); const [tx, ty] = mid(b), wide = R() < 0.65 ? 2 : 1, spot = () => { for (let j = 0; j < wide; j++) for (let i = 0; i < wide; i++) if (x + i < w - 1 && y + j < h - 1) put(x + i, y + j, "."); }; const across = R() < 0.5; const goX = () => { while (x !== tx) { x += Math.sign(tx - x); spot(); } }, goY = () => { while (y !== ty) { y += Math.sign(ty - y); spot(); } }; across ? (goX(), goY()) : (goY(), goX()); };
      for (let i = 1; i < rooms.length; i++) { const near = rooms.slice(0, i).sort((a, b) => Math.hypot(mid(a)[0] - mid(rooms[i])[0], mid(a)[1] - mid(rooms[i])[1]) - Math.hypot(mid(b)[0] - mid(rooms[i])[0], mid(b)[1] - mid(rooms[i])[1])); dig(near[0], rooms[i]); if (near[1] && R() < 0.4) dig(near[1], rooms[i]); }
      for (const [x, y, rw, rh] of rooms) { const t = R(); if (t < 0.3 && rw > 7 && rh > 6) for (const [i, j] of [[2, 2], [rw - 3, 2], [2, rh - 3], [rw - 3, rh - 3]]) put(x + i, y + j, "#"); else if (t < 0.5) blob(x + (rw >> 1), y + (rh >> 1), 2, "~"); else if (t < 0.6) blob(x + (rw >> 1), y + (rh >> 1), 1, "x"); for (let k = I(0, 3); k > 0; k--) put(x + I(1, rw - 2), y + I(1, rh - 2), "o"); }
    } else if (style === "town") {
      for (let y = 3; y < h - 7; ) { const bh = I(6, 9); for (let x = 2; x < w - 7; ) { const bw = I(6, 11); if (x + bw < w - 1 && y + bh < h - 1 && R() < 0.95) { box(x, y, bw, bh, "#", "."); put(x + I(2, bw - 3), y + (R() < 0.5 ? 0 : bh - 1), "."); if (R() < 0.6) put(x + (R() < 0.5 ? 0 : bw - 1), y + I(2, bh - 3), "."); for (let k = I(1, 3); k > 0; k--) put(x + I(2, bw - 3), y + I(2, bh - 3), "o"); } x += bw + I(2, 4); } y += bh + I(3, 4); }
      scatter(0.008, (x, y) => { if (g[y][x] === ".") put(x, y, "o"); });
    } else {                                                    // battlefield: trenches, barricades, craters and fires
      scatter(0.004, (x, y) => blob(x, y, I(1, 3), "~")); scatter(0.0015, (x, y) => blob(x, y, 1, "^", 0.8)); scatter(0.003, (x, y) => { const len = I(3, 7), up = R() < 0.7; for (let i = 0; i < len; i++) put(x + (up ? 0 : i), y + (up ? i : 0), "o"); }); scatter(0.0012, (x, y) => { const s = I(4, 7); box(x, y, s, s, "#", "."); for (let k = 0; k < 4; k++) put(x + I(0, s - 1), y + I(0, s - 1), "."); });
      if (w >= 40) river(Math.floor(w / 2) - 1, 3, "x", Math.max(3, Math.round(h / 16)));
    }
    if (style === "coast") {
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) g[y][x] = "w";
      for (let k = Math.max(4, Math.round(w * h / 260)); k > 0; k--) { const x = I(2, w - 3), y = I(2, h - 3), r = I(3, 6); for (let j = -r - 2; j <= r + 2; j++) for (let i = -r - 2; i <= r + 2; i++) { const d = Math.hypot(i, j) + R() * 0.8; if (!inside(x + i, y + j)) continue; if (d <= r) put(x + i, y + j, "."); else if (d <= r + 2 && g[y + j][x + i] === "w") put(x + i, y + j, "s"); } }
      scatter(0.012, (x, y) => put(x, y, g[y][x] === "." ? (R() < 0.6 ? "#" : "o") : g[y][x] === "s" ? "o" : "#"));
    }
    // Keep the biggest connected piece and wall up anything cut off.
    const id = new Int32Array(w * h), sizes = [0];
    for (let s = 0; s < w * h; s++) { if (id[s] || "#x".includes(g[(s / w) | 0][s % w])) continue; const n = sizes.length, q = [s]; id[s] = n; let c = 0; while (q.length) { const p = q.pop(), x = p % w, y = (p / w) | 0; c++; for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const a = x + i, b = y + j; if (inside(a, b) && !id[b * w + a] && !"#x".includes(g[b][a])) { id[b * w + a] = n; q.push(b * w + a); } } } sizes.push(c); }
    const big = sizes.indexOf(Math.max(...sizes));
    if (sizes[big] < w * h * 0.38 && (again || 0) < 12) return make(style, w, h, seed + 100003, (again || 0) + 1);   // too cramped, try another
    for (let s = 0; s < w * h; s++) if (id[s] && id[s] !== big) g[(s / w) | 0][s % w] = "#";
    return g.map(r => r.join(""));
  }
  return { make, STYLES };
})();
MAPS.push(
  { id: "arena", name: "Fighting pit", text: "A round pit with four pillars. Nowhere to run.", light: "bright", rows: Array.from({ length: 24 }, (_, y) => Array.from({ length: 24 }, (_, x) => Math.hypot(x - 11.5, y - 11.5) > 11.7 ? "#" : [[7, 7], [16, 7], [7, 16], [16, 16]].some(([a, b]) => Math.abs(a - x) + Math.abs(b - y) < 1) ? "#" : Math.hypot(x - 11.5, y - 11.5) < 2.2 ? "~" : ".").join("")) },
  { id: "ship", name: "Two ships", text: "Boarding planks join two decks. Fall in and you had better swim.", light: "bright", rows: Array.from({ length: 18 }, (_, y) => Array.from({ length: 30 }, (_, x) => { const deck = (a, b) => x >= a && x <= b && y >= 2 + Math.max(0, 0) && y <= 15; return (y === 5 || y === 6 || y === 12) && x > 11 && x < 18 ? "." : deck(2, 12) || deck(17, 27) ? ((x === 7 || x === 22) && (y === 5 || y === 11) ? "#" : (x * 5 + y * 3) % 23 === 0 ? "o" : ".") : "w"; }).join("")) },
  { id: "gate", name: "Castle gate", text: "One gate, thick walls, and a moat in front.", light: "bright", rows: Array.from({ length: 24 }, (_, y) => Array.from({ length: 36 }, (_, x) => { const road = y >= 10 && y <= 13; if (x >= 15 && x <= 17) return road ? "." : "w"; if (x === 20 || x === 21) return y >= 11 && y <= 12 ? "." : "#"; if (x > 21 && (y === 0 || y === 23 || x === 35)) return "#"; if (x > 24 && x < 32 && (y === 5 || y === 18)) return x === 28 ? "." : "#"; return (x * 7 + y * 11) % 53 === 0 ? "o" : "."; }).join("")) },
  { id: "graves", name: "Old graveyard", text: "Headstones for cover, sunken graves underfoot, no moon.", light: "dark", rows: Array.from({ length: 22 }, (_, y) => Array.from({ length: 32 }, (_, x) => x > 12 && x < 19 && y > 7 && y < 14 ? (x > 13 && x < 18 && y > 8 && y < 13 || y === 13 && x > 14 && x < 17 ? "." : "#") : y % 4 === 2 && x % 4 === 1 ? "o" : y % 4 === 3 && x % 4 === 1 && (x + y) % 3 ? "~" : ".").join("")) },
  { id: "glacier", name: "Cracked glacier", text: "Slippery ice split by crevasses.", light: "sun", hazard: ["2d6", "cold"], rows: Array.from({ length: 24 }, (_, y) => Array.from({ length: 36 }, (_, x) => { const a = Math.round(12 + Math.sin(y / 3) * 3), b = Math.round(24 + Math.cos(y / 4) * 3); return (Math.abs(x - a) < 1 && y % 8 > 2) || (Math.abs(x - b) < 1 && (y + 4) % 9 > 2) ? "x" : Math.sin(x * 0.7) + Math.cos(y * 0.6 + x * 0.2) > 0.9 ? "~" : (x * 13 + y * 7) % 61 === 0 ? "#" : "."; }).join("")) },
  { id: "marsh", name: "Witch's marsh", text: "Deep mud with a few dry paths.", light: "dark", rows: MapMaker.make("marsh", 44, 30, 4) },
  { id: "shore", name: "Rocky shore", text: "Sand, then shallows, then deep water. Swimmers rule one half.", light: "bright", rows: Array.from({ length: 20 }, (_, y) => Array.from({ length: 34 }, (_, x) => { const a = 16 + Math.round(Math.sin(y / 3) * 2), rock = (x * 7 + y * 13) % 47 === 0; return x < a ? (rock ? "#" : (x * 5 + y * 3) % 37 === 0 ? "o" : ".") : x < a + 4 ? (rock ? "o" : "s") : (x * 11 + y * 5) % 83 === 0 ? "#" : "w"; }).join("")) },
  { id: "harbour", name: "Harbour piers", text: "Three wooden piers over deep water, with crates for cover.", light: "bright", rows: Array.from({ length: 24 }, (_, y) => Array.from({ length: 38 }, (_, x) => x < 9 ? (x < 3 && y % 8 < 5 ? "#" : (x * 3 + y * 7) % 29 === 0 ? "o" : ".") : x < 33 && [3, 4, 5, 11, 12, 13, 19, 20, 21].includes(y) ? ((x * 5 + y * 11) % 31 === 0 ? "o" : ".") : x > 28 && x < 32 && y > 4 && y < 20 ? "." : "w").join("")) },
  { id: "reef", name: "Drowned reef", text: "Open water with coral walls and a few sandbars.", light: "bright", rows: Array.from({ length: 26 }, (_, y) => Array.from({ length: 40 }, (_, x) => { const bar = [[9, 8], [9, 18], [20, 13], [31, 8], [31, 18]].map(([a, b]) => Math.hypot((a - x) * 0.7, b - y)); const d = Math.min(...bar); return d < 2.4 ? "." : d < 3.6 ? "s" : Math.sin(x * 0.9) + Math.cos(y * 0.8 + x * 0.3) > 1.55 ? "#" : "w"; }).join("")) },
  { id: "storm", name: "Ship in a storm", text: "One big deck with masts and crates, and black water on every side.", light: "dark", rows: Array.from({ length: 28 }, (_, y) => Array.from({ length: 48 }, (_, x) => { const dy = Math.abs(y - 13.5), half = x < 8 || x > 41 ? -1 : x > 33 ? 7 - (x - 33) * 0.8 : 7; return dy < half ? (dy < 1 && [14, 24, 33].includes(x) ? "#" : (x * 5 + y * 3) % 41 === 0 ? "o" : ".") : "w"; }).join("")) },
  { id: "vault", name: "Vault under the city", text: "A pillared hall with a shut door at each end and a ring of coin heaps.", light: "bright", rows: Array.from({ length: 24 }, (_, y) => Array.from({ length: 36 }, (_, x) => { if (!y || !x || y === 23 || x === 35) return "#"; if (x === 6 || x === 29) return y === 11 || y === 12 ? "+" : "#"; if ((x === 11 || x === 17 || x === 18 || x === 24) && (y === 4 || y === 5 || y === 18 || y === 19)) return "#"; const d = Math.hypot(x - 17.5, y - 11.5); return d > 3.2 && d < 4.6 ? "~" : (x * 7 + y * 5) % 59 === 0 ? "o" : "."; }).join("")) },
  { id: "den", name: "Crime lord's den", text: "A sunken throne room: canals, bridges and nowhere private.", light: "dark", rows: Array.from({ length: 24 }, (_, y) => Array.from({ length: 34 }, (_, x) => { if (!y || !x || y === 23 || x === 33) return "#"; if ((x === 11 || x === 12 || x === 21 || x === 22) && !(y > 9 && y < 14) && y !== 3 && y !== 20) return "w"; return (x === 6 || x === 16 || x === 27) && (y === 6 || y === 17) ? "#" : (x * 5 + y * 9) % 43 === 0 ? "o" : "."; }).join("")) },
  { id: "throne", name: "Throne beyond the stars", text: "A broken platform over nothing, joined by narrow bridges.", light: "dark", rows: Array.from({ length: 30 }, (_, y) => Array.from({ length: 44 }, (_, x) => { const d = Math.hypot(x - 21.5, y - 14.5), side = Math.min(Math.hypot(x - 6, y - 14.5), Math.hypot(x - 37, y - 14.5)); return d < 10 ? ([[15, 9], [28, 9], [15, 20], [28, 20]].some(([a, b]) => a === x && b === y) ? "#" : d > 6.5 && d < 7.4 && (x + y) % 3 === 0 ? "o" : ".") : side < 5 || (y > 11 && y < 18 && x > 3 && x < 40) ? "." : "x"; }).join("")) },
  { id: "market", name: "Market quarter", text: "Alleys, open doors and corners to fight over.", light: "bright", rows: MapMaker.make("town", 50, 36, 6) },
  { id: "warren", name: "Deep warren", text: "Winding tunnels and hidden chambers in the dark.", light: "dark", rows: MapMaker.make("caverns", 60, 44, 9) },
  { id: "wilds100", name: "Great wilds", text: "100 by 100 squares (500 feet across): woods, thickets and a river with three fords.", light: "bright", rows: MapMaker.make("wilds", 100, 100, 3) },
  { id: "under100", name: "Lost undercity", text: "100 by 100 squares: dozens of halls joined by corridors.", light: "dark", rows: MapMaker.make("halls", 100, 100, 5) },
  { id: "war100", name: "War front", text: "100 by 100 squares: barricades, craters, fires and a gorge down the middle.", light: "bright", rows: MapMaker.make("warcamp", 100, 100, 8) },
  { id: "city100", name: "City under siege", text: "100 by 100 squares of streets and houses.", light: "bright", rows: MapMaker.make("town", 100, 100, 2) },
  { id: "sea100", name: "Hundred-isle sea", text: "100 by 100 squares of islands, shallows and open water.", light: "bright", rows: MapMaker.make("coast", 100, 100, 7) }
);
