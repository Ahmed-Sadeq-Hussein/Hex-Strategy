/* Battle map drawing and the fight player. */
const Board = (() => {
  const css = k => getComputedStyle(document.documentElement).getPropertyValue(k).trim();
  const TINT = { fire: "#f0602c", cold: "#58b7ea", lightning: "#6f7df2", acid: "#8cc63f", poison: "#5a9c3c", necrotic: "#6b4c8f", radiant: "#f3c12d", force: "#b25ce0", thunder: "#7f96b2", psychic: "#dd5fa8", heal: "#1fae6b", magic: "#8f7ae8", slashing: "#c94f4f", piercing: "#c94f4f", bludgeoning: "#c94f4f" };
  function ground(c, map, s) {
    if (!c.floor) c.addEventListener("contextrestored", () => ground(c, ...c.floor)); c.floor = [map, s];   // see canvases.js
    const x = c.getContext("2d"), rows = map.rows, col = { "#": css("--wall"), "~": css("--rough"), o: css("--floor"), "^": css("--hazard"), x: css("--chasm"), s: css("--shallow"), w: css("--deep"), ".": css("--floor"), "+": css("--floor") };
    x.fillStyle = col["."]; x.fillRect(0, 0, c.width, c.height);
    rows.forEach((r, j) => [...r].forEach((ch, i) => {
      if (ch !== "." && ch !== "o") { x.fillStyle = col[ch]; x.fillRect(i * s, j * s, s + 0.5, s + 0.5); }
      if (ch === "o") { x.fillStyle = css("--cover"); x.beginPath(); x.roundRect ? x.roundRect(i * s + s * 0.16, j * s + s * 0.16, s * 0.68, s * 0.68, s * 0.14) : x.rect(i * s + s * 0.16, j * s + s * 0.16, s * 0.68, s * 0.68); x.fill(); }
      if (ch === "+") door(x, i, j, s, true);
      if ("~sw".includes(ch) && s > 14) { x.strokeStyle = ch === "~" ? css("--ink2") : "#fff"; x.globalAlpha = ch === "~" ? 0.35 : 0.28; x.lineWidth = 1; for (const k of [0.35, 0.7]) { x.beginPath(); x.moveTo(i * s + s * 0.2, (j + k) * s); x.quadraticCurveTo((i + 0.5) * s, (j + k - 0.18) * s, (i + 0.8) * s, (j + k) * s); x.stroke(); } x.globalAlpha = 1; }
      if (ch === "^" && s > 14) { x.fillStyle = "#ffd27a"; x.globalAlpha = 0.7; x.beginPath(); x.arc((i + 0.3 + (i * 7 + j * 3) % 4 * 0.12) * s, (j + 0.5) * s, s * 0.09, 0, 7); x.fill(); x.globalAlpha = 1; }
    }));
    rows.forEach((r, j) => [...r].forEach((ch, i) => { if (ch === "x") drop(x, rows, i, j, s); }));
    if (s > 9) { x.strokeStyle = css("--ink"); x.globalAlpha = 0.12; x.lineWidth = 1; x.beginPath(); for (let i = 0; i <= rows[0].length; i++) { x.moveTo(i * s, 0); x.lineTo(i * s, c.height); } for (let j = 0; j <= rows.length; j++) { x.moveTo(0, j * s); x.lineTo(c.width, j * s); } x.stroke(); x.globalAlpha = 1; }
  }
  /* A chasm: stars far below and a broken rock edge where the floor stops, so that it cannot be mistaken for a wall. */
  function drop(x, rows, i, j, s) {
    const k = (i * 37 + j * 61 + i * j * 7) % 11, solid = (a, b) => rows[b] && rows[b][a] && rows[b][a] !== "x";
    if (k < 4) { x.fillStyle = "#cfe0ff"; x.globalAlpha = 0.25 + k * 0.15; x.beginPath(); x.arc((i + 0.2 + k * 0.18) * s, (j + 0.75 - k * 0.15) * s, Math.max(0.5, s * (k ? 0.035 : 0.06)), 0, 7); x.fill(); x.globalAlpha = 1; }
    const e = s * 0.24; x.fillStyle = "#7b6a58";
    for (const [a, b, X, Y, dx, dy] of [[i, j - 1, i, j, 0, 1], [i, j + 1, i, j + 1, 0, -1], [i - 1, j, i, j, 1, 0], [i + 1, j, i + 1, j, -1, 0]]) if (solid(a, b)) {
      const at = (t, d) => dy ? [(X + t) * s, Y * s + dy * d] : [X * s + dx * d, (Y + t) * s];
      x.beginPath(); x.moveTo(...at(0, 0)); [[0, 0.5], [0.2, 1], [0.4, 0.55], [0.65, 0.95], [0.85, 0.4], [1, 0.5], [1, 0]].forEach(([t, d]) => x.lineTo(...at(t, d * e))); x.fill();
    }
  }
  /* A door: a solid leaf when shut, just its frame when open. */
  function door(x, i, j, s, shut) {
    if (!shut) { x.fillStyle = css("--floor"); x.fillRect(i * s, j * s, s, s); }
    x.fillStyle = "#8a5a2b"; x.strokeStyle = "#8a5a2b"; x.lineWidth = Math.max(1, s * 0.08);
    if (shut) { x.fillRect(i * s + s * 0.1, j * s + s * 0.1, s * 0.8, s * 0.8); if (s > 12) { x.fillStyle = "#e7c48f"; x.beginPath(); x.arc((i + 0.68) * s, (j + 0.5) * s, s * 0.08, 0, 7); x.fill(); } } else x.strokeRect(i * s + s * 0.1, j * s + s * 0.1, s * 0.8, s * 0.8);
  }
  function thumb(c, map) { c.width = 220; c.height = 220 * map.rows.length / map.rows[0].length; ground(c, map, 220 / map.rows[0].length); }
  /* Lasting areas: colour, how it is drawn, and a plain name for what it does. */
  const LOOK = { web: ["#8d97a5", "x"], fog: ["#93a1b0", "s"], dark: ["#1b2030", "s"], fire: ["#f0602c", "u"], ice: ["#58b7ea", "/"], spikes: ["#6b8f34", "v"], tentacles: ["#7a4fa8", "~"], holy: ["#e0a81c", "."], hush: ["#6d83a0", "o"], poison: ["#5a9c3c", "."], swarm: ["#7d6a2c", "."], blades: ["#c94f4f", "x"], grease: ["#a3843c", "~"], boon: ["#2f8fe0", "."], stone: ["#7c8796", "x"], force: ["#b25ce0", "o"] };
  const BYTYPE = { fire: "fire", cold: "ice", poison: "poison", acid: "poison", radiant: "holy", piercing: "spikes", slashing: "blades" };
  const look = z => { const k = z.k || BYTYPE[z.ty]; return LOOK[k] || [TINT[z.ty] || "#8f7ae8", "."]; };
  /* One square of an area's pattern. */
  function mark(x, p, i, j, s) {
    const X = i * s, Y = j * s, a = s * 0.25, b = s * 0.75; x.beginPath();
    if (p === "x") { x.moveTo(X, Y); x.lineTo(X + s, Y + s); x.moveTo(X + s, Y); x.lineTo(X, Y + s); } else if (p === "/") { x.moveTo(X + a, Y + b); x.lineTo(X + b, Y + a); } else if (p === "v") { x.moveTo(X + a, Y + b); x.lineTo(X + s / 2, Y + a); x.lineTo(X + b, Y + b); } else if (p === "u") { x.moveTo(X + s / 2, Y + s * 0.18); x.quadraticCurveTo(X + s * 0.85, Y + s * 0.6, X + s / 2, Y + s * 0.8); x.quadraticCurveTo(X + s * 0.15, Y + s * 0.6, X + s / 2, Y + s * 0.18); }
    else if (p === "~") { x.moveTo(X + s * 0.15, Y + s / 2); x.bezierCurveTo(X + s * 0.4, Y + s * 0.1, X + s * 0.6, Y + s * 0.9, X + s * 0.85, Y + s / 2); } else if (p === "o") { x.arc(X + s / 2, Y + s / 2, s * 0.22, 0, 7); } else if (p === ".") { x.arc(X + s * 0.35, Y + s * 0.4, s * 0.05, 0, 7); x.moveTo(X + s * 0.73, Y + s * 0.68); x.arc(X + s * 0.68, Y + s * 0.68, s * 0.05, 0, 7); }
    if (p !== "s") x.stroke();
  }
  return { ground, thumb, css, TINT, look, lookName: z => z.k || BYTYPE[z.ty], mark, door };
})();

/* live: { cell(c, kind), over(c), paint(cx, S, state, units), ended() } turns the player into a board someone can act on. */
function Replay(root, fight, map, sheets, live) {
  const { first } = fight.log; let events = fight.log.events; const W = map.rows[0].length, H = map.rows.length, dpr = Math.min(2, window.devicePixelRatio || 1), S = 40;
  const esc = Describe.esc, calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  /* Big maps are seen through a camera that follows the fight, or all at once. */
  const big = W > 40, VW = big ? 34 : W, VH = big ? Math.min(H, 24) : H; let follow = big, cam = null;
  const base = fight.units.map((u, i) => ({ name: u.name, team: u.team, max: u.max, n: Engine.SIZES[sheets[i].size], who: sheets[i] }));
  root.innerHTML = `<div class="stage"><div class="stack"><canvas role="img" aria-label="Battle map"></canvas>
    <div data-a="panel" class="stack"></div><input type="range" ${live ? "hidden" : ""} min="0" max="${events.length - 1}" value="0" aria-label="Position in the fight">
    <div class="row"><button class="btn main" data-a="play" ${live ? "hidden" : ""}>Play</button><button class="btn" ${live ? "hidden" : ""} data-a="back" aria-label="One step back">Back</button><button class="btn" ${live ? "hidden" : ""} data-a="next" aria-label="One step forward">Next</button><label class="row small" style="display:flex">Speed <select data-a="speed" style="width:auto"><option value="1">Normal</option><option value="2.5">Fast</option><option value="6">Very fast</option></select></label>${big ? `<button class="btn" data-a="cam" aria-pressed="false">Whole map</button>` : ""}<span class="dim small" data-a="round" aria-live="off"></span></div>
    <p class="dim small">Outer ring: hit points. Faded: unconscious. Wings: flying over a drop. Small dots: conditions (point at a token to read them).</p><div class="key areas" data-a="areas" aria-label="Areas in effect"></div></div><div class="stack logs"><div class="log" tabindex="0" aria-label="Fight log"></div><div data-a="why" class="whybox small" role="status">${events.some(e => e.w) || live ? "Press <b>why?</b> beside a line to see what the creature was choosing between." : ""}</div></div></div><div data-a="sum"></div>`;
  const cv = root.querySelector("canvas"), cx = cv.getContext("2d"), bar = root.querySelector("input"), log = root.querySelector(".log"), play = root.querySelector("[data-a=play]"), rd = root.querySelector("[data-a=round]");
  cv.width = VW * S * dpr; cv.height = VH * S * dpr; cv.style.maxWidth = `calc(78vh * ${(VW / VH).toFixed(3)})`;
  const bs = Math.min(S * dpr, 2400 / Math.max(W, H)), bg = Canvases.make(Math.round(W * bs), Math.round(H * bs)); Board.ground(bg, map, bs);
  let areas = [], shown = null; const key = root.querySelector("[data-a=areas]"), inArea = (z, x, y) => { if (z.c) return z.c.includes(Math.floor(y) * W + Math.floor(x)); const s = state[z.u], u = units[z.u], r = z.r / 5; return s && u && s[5] < 1 && x >= s[0] - r && x < s[0] + u.n + r && y >= s[1] - r && y < s[1] + u.n + r; };
  let at = 0, playing = false, speed = 1, units, state, fx = [], raf = 0, last = 0, wait = 0, move = null, dead = false;
  const doors = []; map.rows.forEach((r, j) => [...r].forEach((ch, i) => { if (ch === "+") doors.push(j * W + i); })); let ajar = new Set();
  const line = (e, i) => e.k === "round" ? `<b data-i="${i}">${e.txt}</b>` : e.txt && e.k !== "turn" ? `<div class="${e.u >= 0 ? "t" + teamOf(e.u) : ""}" data-i="${i}">${esc(e.txt)}${e.w ? ` <button class="why" data-why="${i}">why?</button>` : ""}</div>` : "";
  function teamOf(i) { if (base[i]) return base[i].team; const s = events.find(e => e.k === "spawn" && e.unit.i === i); return s ? s.unit.team : 0; }
  let lineEls = [];
  function write() { log.innerHTML = events.map(line).join(""); lineEls = [...log.children].map(el => [+el.dataset.i, el]); bar.max = events.length - 1; }
  write();
  /* What it weighed up. The bars compare scores; the score is roughly hit points gained for its side. */
  log.onclick = e => {
    const b = e.target.closest("[data-why]"); if (!b) return; const ev = events[+b.dataset.why], w = ev.w, top = Math.max(...w.l.map(q => q.s), 1), who = (units[w.u] || {}).name || "";
    root.querySelector("[data-a=why]").innerHTML = `<b>${esc(who)}: ${w.c === "bonus" ? "bonus action" : "action"}</b>${w.l.map(q => `<div class="opt${q.me ? " me" : ""}"><span>${q.me ? "&#10003; " : ""}${esc(q.n)}${q.t ? " on " + esc(q.t) : ""}${q.hit ? `, catching ${q.hit}` : ""}${q.f ? `, after moving ${q.f} ft.` : ""}</span><span>${q.s}</span><i style="width:${Math.max(2, q.s / top * 100)}%"></i></div>`).join("")}<p class="dim">${w.ahead ? "The quick estimate liked another move better, but playing the fight ahead showed this one ends better. " : w.l.length < 2 ? "It had nothing else worth doing. " : ""}Scores are in hit points: damage expected, turns denied, healing and buffs, minus risks and resources spent.</p>`;
    b.scrollIntoView({ block: "nearest" });
  };
  function build(to) {
    units = base.map(u => Object.assign({}, u)); state = first.map(s => s.slice()); areas = []; ajar = new Set();
    for (let i = 0; i <= to; i++) apply(events[i]);
  }
  function apply(e) {
    if (e.unit) { units[e.unit.i] = { name: e.unit.name, team: e.unit.team, n: e.unit.n, max: e.unit.max || units[e.resize[0]].max, who: MONSTERS.find(m => m.id === e.unit.id) || { id: e.unit.id, name: e.unit.name } }; if (e.resize) units[e.resize[0]].n = e.resize[1]; }
    for (const k in e.s) state[k] = e.s[k];
    if (e.z) areas = e.z;
    if (e.o) ajar = new Set(e.o);
    if (e.form) { units[e.u].max = e.form[0]; units[e.u].n = e.form[1]; units[e.u].shape = e.form[2]; }
  }
  const sum = root.querySelector("[data-a=sum]"); let told = null;
  /* The summary comes with the last event, and goes away again when somebody steps back. */
  function tell() { const f = !fight.ask && at >= events.length - 1 ? fight : null; if (f === told) return; told = f; sum.innerHTML = f ? Summary.html(f) : ""; }
  function mark() {
    tell();
    bar.value = at; rd.textContent = "Round " + events[at].r;
    if (shown !== areas) { shown = areas; const seen = new Set(); key.innerHTML = areas.map(z => { const t = `${esc(z.n)} (${esc(units[z.u] ? units[z.u].name.replace(/ \([^)]*\)/g, "") : "")})`; if (seen.has(t)) return ""; seen.add(t); return `<span><i style="background:${Board.look(z)[0]}"></i>${t}</span>`; }).join(""); }
    let cur = null; for (const [i, el] of lineEls) { el.style.opacity = i <= at ? 1 : 0.35; if (i <= at) cur = el; }
    if (cur) log.scrollTop = cur.offsetTop - log.offsetTop - log.clientHeight * 0.6;
  }
  const mid = i => { const s = state[i], n = units[i].n; return [(s[0] + n / 2) * S, (s[1] + n / 2) * S]; };
  function step() {
    if (at >= events.length - 1) { playing = false; play.textContent = "Play again"; root.dispatchEvent(new Event("fightend")); if (live && live.ended) live.ended(); return; }
    const e = events[++at];
    const from = e.k === "move" && e.path && state[e.u] ? state[e.u].slice() : null;
    apply(e); mark();
    if (calm) { wait = 350; return; }
    wait = { move: Math.min(500, 70 * (e.path || []).length), hit: 330, miss: 300, cast: 480, dmg: 260, heal: 320, down: 450, dead: 380, round: 400, turn: 90, save: 160, cond: 220, spawn: 420, blink: 380, buff: 260, door: 260, form: 450, phase: 700, goal: 380 }[e.k] || 40;
    if (Art.style() === "pixel") { pixels(e); if (from) move = { u: e.u, path: e.path.map(p => [p % W, (p / W) | 0]), t: 0, d: wait }; return; }
    if (from) move = { u: e.u, path: e.path.map(p => [p % W, (p / W) | 0]), t: 0, d: wait };
    if ((e.k === "hit" || e.k === "miss") && e.tg >= 0 && state[e.tg]) fx.push({ k: e.rg || dist(e.u, e.tg) > 1.6 ? "shot" : "slash", a: mid(e.u), b: mid(e.tg), c: Board.TINT[e.ty] || "#888", t: 0, d: 300 });
    if (e.k === "miss" && e.tg >= 0 && state[e.tg]) fx.push({ k: "text", b: mid(e.tg), s: "miss", c: Board.css("--ink2"), t: -120, d: 600 });
    if (e.k === "cast") { if (e.cells) fx.push({ k: "area", cells: e.cells, c: Board.TINT[e.ty] || "#8f7ae8", t: 0, d: 750 }); else if (e.tg >= 0 && state[e.tg]) fx.push({ k: "shot", a: mid(e.u), b: mid(e.tg), c: Board.TINT[e.ty] || "#8f7ae8", t: 0, d: 380 }); }
    if (e.k === "dmg" && e.u >= 0) fx.push({ k: "text", b: mid(e.u), s: "-" + e.d, c: Board.TINT[e.ty] || Board.css("--bad"), t: 0, d: 850, big: 1 });
    if (e.k === "heal") fx.push({ k: "text", b: mid(e.u), s: "+" + e.d, c: Board.TINT.heal, t: 0, d: 850, big: 1 });
    if ((e.k === "form" || e.k === "phase") && state[e.u]) fx.push({ k: "ring", b: mid(e.u), c: e.k === "phase" ? "#f0602c" : "#1fae6b", t: 0, d: 700, r: units[e.u].n + 1 });
    if (e.k === "blink") fx.push({ k: "ring", b: mid(e.u), c: "#8f7ae8", t: 0, d: 500, r: units[e.u].n });
    if (e.k === "buff") for (const t of e.ts || []) if (state[t]) fx.push({ k: "ring", b: mid(t), c: Board.TINT.radiant, t: 0, d: 500, r: units[t].n });
  }
  /* Something shot or thrown. A miss flies on past its target. Returns how long to wait. */
  function launch(e, a, b, d, pop) {
    const m = Effects.missile(e.a), lace = Effects.laced(e.a), lag = m.flash ? 45 : 0, go = m.flash ? Math.max(90, d * 0.45) : m.spin ? d * 1.25 : d, L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, ux = (b[0] - a[0]) / L, uy = (b[1] - a[1]) / L, past = e.k === "miss" ? S * 1.1 : 0;
    if (m.flash) fx.push({ k: "flash", ty: "fire", px: 1, t: 0, d: 620, a, b, size: m.flash });
    for (let i = 0, n = m.many || 1; i < n; i++) { const off = n > 1 ? (i - (n - 1) / 2) * S * 0.26 : past ? S * 0.45 : 0; fx.push({ k: "toss", ty: "steel", px: 1, m: m.m, spin: m.spin, lace, t: -lag - (n > 1 ? i % 3 * 14 : 0), d: go * (past ? 1 + past / L : 1), a, b: [b[0] + ux * past - uy * off, b[1] + uy * past + ux * off] }); }
    if (e.k === "hit" && lace) pop(e.tg, lace, lag + go, 520); return lag + go + 60;
  }
  /* The same moments with pixel effects. `t` below zero means it starts a little later. */
  function pixels(e) {
    const here = i => i >= 0 && state[i] && units[i] && state[i][5] !== 3 && state[i][0] >= 0, add = (k, ty, o) => fx.push(Object.assign({ k, ty, px: 1, t: 0 }, o)), pop = (i, ty, lag, d) => { if (here(i)) add("burst", ty, { b: mid(i), r: units[i].n, v: i % 3, t: -(lag || 0), d: d || 520 }); };
    const sign = (i, name, lag) => { const id = SpellArt.emblem(name); if (id && here(i)) fx.push({ k: "sign", id, b: mid(i), r: units[i].n, t: -(lag || 0), d: 900 }); return id; };
    const rays = /\bray\b|eldritch blast|disintegrat|beam/i.test(e.a || "") ? 1 : 0, sky = /meteor|call lightning|flame strike|fire storm/i.test(e.a || "");
    const text = (i, s, c, big, lag) => fx.push({ k: "text", b: mid(i), s, c, t: -(lag || 0), d: big ? 850 : 600, big });
    if ((e.k === "hit" || e.k === "miss") && here(e.u) && here(e.tg)) {
      const ty = Effects.kind(e.ty || "", e.a), far = e.rg || dist(e.u, e.tg) > 1.6;
      if (far) { const d = Math.min(420, 160 + 9 * Math.hypot(mid(e.u)[0] - mid(e.tg)[0], mid(e.u)[1] - mid(e.tg)[1]) / 10); if (/magic missile/i.test(e.a || "")) for (const k of [-1, 0, 1]) add("shot", ty, { a: [mid(e.u)[0], mid(e.u)[1] + k * S * 0.9], b: mid(e.tg), d, t: -60 * (k + 1) }); else if ((ty === "steel" || Effects.laced(e.a)) && Effects.missile(e.a)) wait = Math.max(wait, launch(e, mid(e.u), mid(e.tg), d, pop)); else add("shot", ty, { a: mid(e.u), b: mid(e.tg), d, beam: rays }); wait = Math.max(wait, d + 60); if (e.k === "hit") pop(e.tg, ty, d - 20, 420); }
      else { add("slash", ty, { a: mid(e.u), b: mid(e.tg), r: units[e.tg].n, d: 260 }); if (e.k === "hit" && ty !== "steel") pop(e.tg, ty, 120, 420); if (e.k === "hit" && Effects.laced(e.a)) pop(e.tg, Effects.laced(e.a), 140, 480); }
      if (e.k === "miss") text(e.tg, "miss", Board.css("--ink2"), 0, 120);
    }
    if (e.k === "cast") {
      const ty = Effects.kind(e.ty || "magic", e.a || String(e.txt).replace((units[e.u] || {}).name || "", "")), next = events[at + 1] || {}, spell = / casts /.test(e.txt);
      if (e.cells && e.cells.length) {
        const cs = e.cells.map(c => [c % W, (c / W) | 0]), s = here(e.u) && state[e.u], n = s ? units[e.u].n : 1, c = [0, 1].map(k => cs.reduce((a, p) => a + p[k], 0) / cs.length), close = s && cs.some(p => p[0] >= s[0] - 1 && p[0] <= s[0] + n && p[1] >= s[1] - 1 && p[1] <= s[1] + n);
        const thrown = s && !close, lag = thrown ? 340 : 0; if (sky) for (let i = 0; i < Math.min(5, cs.length); i++) { const p = cs[Math.floor((i + 0.5) / 5 * cs.length)], b = [(p[0] + 0.5) * S, (p[1] + 0.5) * S]; add("shot", ty, { a: [b[0] - (ty === "lightning" ? 0 : S * 4), b[1] - S * 8], b, d: 340, t: -i * 50, big: 1 }); } else if (thrown) add("shot", ty, { a: mid(e.u), b: [(c[0] + 0.5) * S, (c[1] + 0.5) * S], d: lag, big: 1 });
        add("area", ty, { cells: e.cells, from: close ? [s[0] + n / 2 - 0.5, s[1] + n / 2 - 0.5] : c, t: -lag, d: 1000 }); wait = lag + 650;
      } else if (here(e.tg) && e.tg !== e.u && here(e.u) && units[e.tg].team !== units[e.u].team) {
        if ((next.k === "hit" || next.k === "miss") && next.u === e.u) { pop(e.u, "magic", 0, 360); wait = 260; }   // the attack itself follows
        else { if (sky) add("shot", ty, { a: [mid(e.tg)[0], mid(e.tg)[1] - S * 8], b: mid(e.tg), d: 340 }); else add("shot", ty, { a: mid(e.u), b: mid(e.tg), d: 340, beam: rays }); pop(e.tg, ty, 320); sign(e.tg, e.a || e.txt, 340); }
      } else { const who = here(e.tg) ? e.tg : e.u; pop(who, ty === "steel" ? "bless" : ty); sign(who, e.a || String(e.txt).replace((units[e.u] || {}).name || "", ""), 80); }
      if (spell && here(e.u) && (e.cells || e.tg !== e.u)) pop(e.u, "magic", 0, 420);
    }
    if (e.k === "dmg" && here(e.u)) text(e.u, "-" + e.d, Board.TINT[e.ty] || Board.css("--bad"), 1);
    if (e.k === "heal" && here(e.u)) { pop(e.u, "heal", 0, 700); text(e.u, "+" + e.d, Board.TINT.heal, 1); }
    if (e.k === "form" || e.k === "phase") pop(e.u, e.k === "phase" ? "fire" : "plant", 0, 700);
    if (e.k === "blink" || e.k === "spawn") { pop(e.u, "force", 0, 500); sign(e.u, e.k === "blink" ? "teleport" : "summon"); }
    if (e.k === "dead") pop(e.u, "shadow", 0, 600);
    if (e.k === "buff") for (const t of e.ts || []) pop(t, "bless", 0, 520);
  }
  const dist = (a, b) => { const p = state[a], q = state[b]; return Math.max(Math.abs(p[0] - q[0]), Math.abs(p[1] - q[1])) / Math.max(1, units[a].n, units[b].n); };
  function aim() {
    if (!follow) { const k = Math.max(W, H * VW / VH); return [W / 2 - k / 2, H / 2 - k * VH / VW / 2, k]; }
    let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1; units.forEach((u, i) => { const s = state[i]; if (u && s && s[5] < 2 && s[0] >= 0) { x0 = Math.min(x0, s[0]); y0 = Math.min(y0, s[1]); x1 = Math.max(x1, s[0] + u.n); y1 = Math.max(y1, s[1] + u.n); } });
    if (x1 < 0) return cam || [0, 0, VW];
    const k = Math.min(W, Math.max(26, x1 - x0 + 6, (y1 - y0 + 6) * VW / VH)), kh = k * VH / VW, hold = (v, size, all) => size >= all ? (all - size) / 2 : Math.max(0, Math.min(all - size, v));
    return [hold((x0 + x1) / 2 - k / 2, k, W), hold((y0 + y1) / 2 - kh / 2, kh, H), k];
  }
  let z = 1;
  function draw(dt) {
    if (big) { const g = aim(), q = !cam || !dt || calm ? 1 : Math.min(1, dt / 350); cam = cam ? cam.map((v, i) => v + (g[i] - v) * q) : g; } else cam = [0, 0, W];
    z = VW / cam[2]; const m = dpr * z;
    cx.setTransform(1, 0, 0, 1, 0, 0); cx.fillStyle = Board.css("--wall"); cx.fillRect(0, 0, cv.width, cv.height); cx.setTransform(m, 0, 0, m, -cam[0] * S * m, -cam[1] * S * m); cx.drawImage(bg, 0, 0, W * S, H * S);
    if (map.light === "dark") { cx.fillStyle = "rgb(10 18 40 / .16)"; cx.fillRect(0, 0, W * S, H * S); }
    for (const c of doors) if (ajar.has(c)) Board.door(cx, c % W, (c / W) | 0, S, false);
    const pixel = Art.style() === "pixel", tick = playing && !calm ? Math.floor(performance.now() / 170) : 0;
    for (const g of areas) {
      const tile = pixel && !g.w && Effects.GROUND[Board.lookName(g)] ? Board.lookName(g) : "";
      const wall = pixel && g.c && SpellArt.wallKind(g);
      if (wall) { cx.globalAlpha = wall === "force" ? 0.75 : 1; for (const q of g.c) SpellArt.wall(cx, wall, q % W, (q / W) | 0, S, tick); cx.globalAlpha = 1; continue; }
      if (g.w) { const [col, p] = Board.look(g); cx.fillStyle = col; cx.strokeStyle = g.w === 3 ? "#fff" : "#3c4654"; cx.lineWidth = 1.6; for (const q of g.c) { cx.globalAlpha = g.w === 3 ? 0.5 : 0.95; cx.fillRect((q % W) * S, ((q / W) | 0) * S, S + 0.5, S + 0.5); cx.globalAlpha = 0.6; Board.mark(cx, p, q % W, (q / W) | 0, S); } cx.globalAlpha = 1; continue; }
      const [col, p] = Board.look(g), dark = p === "s"; cx.fillStyle = col; cx.strokeStyle = col; cx.lineWidth = 1.6;
      if (g.c && tile) { cx.globalAlpha = dark ? 0.4 : 0.16; for (const q of g.c) cx.fillRect((q % W) * S, ((q / W) | 0) * S, S + 0.5, S + 0.5); cx.globalAlpha = dark || tile === "poison" ? 0.7 : 0.95; for (const q of g.c) Effects.floor(cx, tile, q % W, (q / W) | 0, S, tick); const fig = SpellArt.figureOf(g.n || ""); if (fig && g.c.length) { const xs = g.c.map(c => c % W), ys = g.c.map(c => (c / W) | 0), a = Math.min(...xs), b = Math.min(...ys); cx.globalAlpha = 1; SpellArt.figure(cx, fig, (a + Math.max(...xs) + 1) / 2, (b + Math.max(...ys) + 1) / 2, (Math.max(...xs) + 1 - a) / 2, S, tick); } }
      else if (g.c) { cx.globalAlpha = dark ? 0.62 : 0.28; for (const q of g.c) cx.fillRect((q % W) * S, ((q / W) | 0) * S, S + 0.5, S + 0.5); cx.globalAlpha = 0.75; if (!dark) for (const q of g.c) Board.mark(cx, p, q % W, (q / W) | 0, S); }
      else {
        const s = state[g.u], u = units[g.u]; if (!s || !u || s[5] > 0 || s[0] < 0) continue; let x = s[0], y = s[1];
        if (move && move.u === g.u) { const q = Math.min(1, move.t / move.d) * (move.path.length - 1), k = Math.min(move.path.length - 1, Math.floor(q)), a = move.path[k], b = move.path[Math.min(move.path.length - 1, k + 1)]; x = a[0] + (b[0] - a[0]) * (q - k); y = a[1] + (b[1] - a[1]) * (q - k); }
        const r = g.r / 5, w = (u.n + 2 * r) * S; cx.beginPath(); cx.roundRect ? cx.roundRect((x - r) * S, (y - r) * S, w, w, S * 0.5) : cx.rect((x - r) * S, (y - r) * S, w, w); cx.globalAlpha = dark ? 0.5 : 0.15; cx.fill(); if (tile) { cx.globalAlpha = dark ? 0.6 : 0.8; const m = Math.round(u.n + 2 * r); for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) Effects.floor(cx, tile, x - r + i, y - r + j, S, tick); } cx.globalAlpha = 0.85; cx.lineWidth = 2.5; cx.setLineDash([9, 6]); cx.stroke(); cx.setLineDash([]); if (tile && SpellArt.figureOf(g.n || "") === "spirit") { cx.globalAlpha = 0.9; SpellArt.figure(cx, "spirit", x + u.n / 2, y + u.n / 2, r + u.n / 2, S, tick); }
      }
      cx.globalAlpha = 1;
    }
    for (const f of fx) if (f.k === "area" && !f.px) { cx.globalAlpha = 0.55 * (1 - Math.max(0, f.t) / f.d); cx.fillStyle = f.c; for (const p of f.cells) cx.fillRect((p % W) * S + 1, ((p / W) | 0) * S + 1, S - 2, S - 2); cx.globalAlpha = 1; }
    if (live && live.paint && !playing) live.paint(cx, S, state, units);
    const turn = lastTurn(), order = units.map((_, i) => i).filter(i => units[i] && state[i]).sort((a, b) => (state[b][5] - state[a][5]) || units[b].n - units[a].n || state[a][1] - state[b][1]);
    for (const i of order) {
      const u = units[i], s = state[i]; let [x, y] = s;
      if (move && move.u === i) { const q = Math.min(1, move.t / move.d) * (move.path.length - 1), k = Math.min(move.path.length - 1, Math.floor(q)), a = move.path[k], b = move.path[Math.min(move.path.length - 1, k + 1)]; x = a[0] + (b[0] - a[0]) * (q - k); y = a[1] + (b[1] - a[1]) * (q - k); }
      const px = (x + u.n / 2) * S, py = (y + u.n / 2) * S, r = Math.max(u.n * S / 2 - 2, 9 / z), team = Board.css(u.team ? "--enemyInk" : "--partyInk"), ring = Board.css(u.team ? "--enemy" : "--party");
      if (s[5] === 3) continue;
      if (s[5] === 2) { cx.strokeStyle = team; cx.globalAlpha = 0.35; cx.lineWidth = 3; cx.beginPath(); cx.moveTo(px - r * 0.4, py - r * 0.4); cx.lineTo(px + r * 0.4, py + r * 0.4); cx.moveTo(px + r * 0.4, py - r * 0.4); cx.lineTo(px - r * 0.4, py + r * 0.4); cx.stroke(); cx.globalAlpha = 1; continue; }
      cx.globalAlpha = s[5] ? 0.4 : s[4].includes("Invisible") ? 0.55 : 1;
      if (i === turn) { cx.fillStyle = ring; cx.globalAlpha *= 0.3; cx.beginPath(); cx.arc(px, py, r + 5, 0, 7); cx.fill(); cx.globalAlpha = s[5] ? 0.4 : 1; }
      const air = map.rows[Math.floor(y + u.n / 2)] && map.rows[Math.floor(y + u.n / 2)][Math.floor(x + u.n / 2)] === "x";
      if (air) { cx.strokeStyle = "#e8f1ff"; cx.lineWidth = 3; cx.lineCap = "round"; for (const d of [-1, 1]) for (const [a, h] of [[0.62, -0.42], [0.5, -0.05]]) { cx.beginPath(); cx.moveTo(px + d * r * 0.95, py + r * (h + 0.35)); cx.quadraticCurveTo(px + d * r * (1 + a * 0.7), py + r * (h - 0.25), px + d * r * (1 + a), py + r * h); cx.stroke(); } cx.lineCap = "butt"; }   // wings: flying over a chasm
      cx.fillStyle = Board.css("--paper"); cx.beginPath(); cx.arc(px, py, r, 0, 7); cx.fill(); cx.fillStyle = team; cx.beginPath(); cx.arc(px, py, r - 4, 0, 7); cx.fill();
      cx.strokeStyle = ring; cx.lineWidth = 3.5; cx.beginPath(); cx.arc(px, py, r - 2, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, s[2] / u.max)); cx.stroke();
      if (pixel && !s[5] && s[4].some(c => /^mirror image/i.test(c))) for (const d of [-0.75, 0.75]) { cx.globalAlpha = 0.35; Art.paint(cx, u.shape ? { name: u.shape, type: "beast" } : u.who, u.name, px + r * d, py, r - 4, team, Board.css("--paper"), () => draw(0), 0); cx.globalAlpha = 1; }
      Art.paint(cx, u.shape ? { name: u.shape, type: "beast" } : u.who, u.name, px, py, r - 4, team, Board.css("--paper"), () => draw(0), playing && !calm && !s[5] ? Math.floor(performance.now() / 190) + i : 0);
      const grip = pixel && !s[5] && s[4].length ? SpellArt.held(s[4]) : "";
      if (grip) SpellArt.hold(cx, grip, px, py, r, tick);
      s[4].slice(0, 4).forEach((c, k) => { cx.fillStyle = Board.css("--c2"); cx.strokeStyle = Board.css("--ink"); cx.lineWidth = 1; cx.beginPath(); cx.arc(px - r * 0.6 + k * 9, py + r * 0.85, 3.5, 0, 7); cx.fill(); cx.stroke(); });
      cx.globalAlpha = 1;
    }
    for (const f of fx) {
      if (f.k === "area") { if (f.px) Effects.area(cx, f, W, S); continue; }
      if (f.k === "sign") { f.t += dt; if (f.t >= 0) SpellArt.show(cx, f, S); continue; }
      f.t += dt; if (f.t < 0 || (f.px && Effects.draw(cx, f, S))) continue;
      const q = Math.min(1, f.t / f.d);
      if (f.k === "shot") { const k = Math.min(1, q * 1.4), x = f.a[0] + (f.b[0] - f.a[0]) * k, y = f.a[1] + (f.b[1] - f.a[1]) * k; cx.strokeStyle = f.c; cx.lineWidth = 3; cx.globalAlpha = 1 - q; cx.beginPath(); cx.moveTo(x - (f.b[0] - f.a[0]) * 0.12, y - (f.b[1] - f.a[1]) * 0.12); cx.lineTo(x, y); cx.stroke(); cx.fillStyle = f.c; cx.beginPath(); cx.arc(x, y, 5, 0, 7); cx.fill(); }
      if (f.k === "slash") { cx.strokeStyle = f.c; cx.lineWidth = 4; cx.globalAlpha = 1 - q; const g = Math.atan2(f.b[1] - f.a[1], f.b[0] - f.a[0]); cx.beginPath(); cx.arc((f.a[0] + f.b[0]) / 2, (f.a[1] + f.b[1]) / 2, 17, g - 1 + q, g + 0.3 + q); cx.stroke(); }
      if (f.k === "ring") { cx.strokeStyle = f.c; cx.lineWidth = 3; cx.globalAlpha = 1 - q; cx.beginPath(); cx.arc(f.b[0], f.b[1], S * f.r * (0.4 + q * 0.4), 0, 7); cx.stroke(); }
      if (f.k === "text") { cx.globalAlpha = q < 0.6 ? 1 : (1 - q) / 0.4; cx.font = `700 ${f.big ? 19 : 14}px ${Board.css("--head")}`; cx.textAlign = "center"; cx.lineWidth = 4; cx.strokeStyle = Board.css("--paper"); cx.strokeText(f.s, f.b[0], f.b[1] - 14 - q * 20); cx.fillStyle = f.c; cx.fillText(f.s, f.b[0], f.b[1] - 14 - q * 20); }
      cx.globalAlpha = 1;
    }
    fx = fx.filter(f => f.t < f.d);
    for (const f of fx) if (f.k === "area") f.t += dt;
    if (move) { move.t += dt; if (move.t >= move.d) move = null; }
  }
  function lastTurn() { for (let i = at; i >= 0; i--) { if (events[i].k === "turn") return events[i].u; if (events[i].k === "round") return -1; } return -1; }
  function loop(t) {
    if (dead) return;
    if (!root.isConnected) { stop(); return; }
    const dt = Math.min(60, t - last) * speed; last = t;
    if (playing) { wait -= dt; let guard = 0; while (wait <= 0 && playing && guard++ < 12) { const w = wait; step(); wait += Math.min(0, w); } }
    draw(dt);
    if (playing || fx.length || move) raf = requestAnimationFrame(loop); else raf = 0;
  }
  Canvases.onReset(cv, () => { if (!raf) draw(0); });
  addEventListener("artstyle", function again() { if (dead || !root.isConnected) removeEventListener("artstyle", again); else if (!raf) draw(0); });
  const kick = () => { if (!raf) { last = performance.now(); raf = requestAnimationFrame(loop); } };
  function go(i) { cam = null; at = Math.max(0, Math.min(events.length - 1, i)); fx = []; move = null; build(at); mark(); draw(0); }
  function toggle(on) { playing = on; play.textContent = on ? "Pause" : "Play"; wait = 0; kick(); }
  function stop() { dead = true; cancelAnimationFrame(raf); }
  play.onclick = () => { if (!playing && at >= events.length - 1) go(0); toggle(!playing); };
  root.querySelector("[data-a=next]").onclick = () => { toggle(false); step(); kick(); };
  root.querySelector("[data-a=back]").onclick = () => { toggle(false); go(at - 1); };
  root.querySelector("[data-a=speed]").onchange = e => speed = +e.target.value;
  if (big) root.querySelector("[data-a=cam]").onclick = e => { follow = !follow; cam = null; e.currentTarget.setAttribute("aria-pressed", !follow); draw(0); };
  bar.oninput = () => { toggle(false); go(+bar.value); };
  const cellAt = e => { const r = cv.getBoundingClientRect(), x = Math.floor((e.clientX - r.left) / r.width * cam[2] + cam[0]), y = Math.floor((e.clientY - r.top) / r.height * cam[2] * VH / VW + cam[1]); return x < 0 || y < 0 || x >= W || y >= H ? -1 : y * W + x; };
  if (live) { cv.tabIndex = 0; cv.style.cursor = "pointer"; cv.onclick = e => { const c = cellAt(e); if (c >= 0 && !playing) live.cell(c); }; cv.addEventListener("mousemove", e => { if (!playing) live.over(cellAt(e)); }); cv.onkeydown = e => { if (!playing && live.key(e)) e.preventDefault(); }; }
  cv.onmousemove = e => { const r = cv.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * cam[2] + cam[0], y = (e.clientY - r.top) / r.height * cam[2] * VH / VW + cam[1], i = units.findIndex((u, k) => u && state[k] && state[k][5] < 2 && x >= state[k][0] && x < state[k][0] + u.n && y >= state[k][1] && y < state[k][1] + u.n); here = [...new Set(areas.filter(g => inArea(g, x, y)).map(g => g.n))].map(esc).join(", "); i < 0 ? here ? Tip.show(e, `<b>${here}</b>`) : Tip.hide() : Tip.show(e, `<b>${esc(units[i].name)}</b>${units[i].shape ? ", as a " + esc(units[i].shape.toLowerCase()) : ""}${here ? "<br>In " + here : ""}<br>${state[i][2]} of ${units[i].max} hit points${state[i][3] ? ", " + state[i][3] + " temporary" : ""}${state[i][4].length ? "<br>" + state[i][4].map(esc).join(", ") : ""}`); };
  cv.onmouseleave = () => Tip.hide();
  go(0);
  /* New events for the same fight: play on from here, or jump straight to the end (undo). */
  function extend(f, jump) { fight = f; events = f.log.events; write(); if (jump || at >= events.length) go(events.length - 1); else { mark(); toggle(true); } }
  return { stop, play: () => toggle(true), go, extend, redraw: () => { if (!raf) draw(0); }, panel: root.querySelector("[data-a=panel]"), get state() { return state; }, get units() { return units; }, get at() { return at; }, get playing() { return playing; }, get length() { return events.length; } };
}
const Tip = (() => { let el; return { show(e, html) { if (!el) { el = document.createElement("div"); el.className = "tip"; document.body.append(el); } el.hidden = false; el.innerHTML = html; el.style.left = Math.min(innerWidth - el.offsetWidth - 8, e.clientX + 14) + "px"; el.style.top = Math.min(innerHeight - el.offsetHeight - 8, e.clientY + 14) + "px"; }, hide() { if (el) el.hidden = true; } }; })();
