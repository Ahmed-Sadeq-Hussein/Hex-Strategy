/* The Challenge page: some credits, a random enemy, and a shop. Prices were learned from simulated fights (see prices.js). */
const Shop = (() => {
  const LV = PRICES.levels;                                                  // what a member of the test parties cost, low to high
  /* What one creature or character costs, or null if it is not for sale. Any subclass costs the same. */
  function unit(ref) { if (ref.startsWith("quick:")) { const [, c, l] = ref.split(":"), p = PRICES.pc[c]; return p && p[l - 1] || null; } return Object.hasOwn(PRICES.c, ref) ? PRICES.c[ref] : null; }
  /* A buff or item costs a share of its wearer, because it is worth more on someone stronger. */
  function gear(tok, base) {
    if (Arms.is(tok)) return Arms.buff(tok) ? 0 : null;   // ordinary weapons and armour are free
    const [k, id, n] = String(tok).split(":"), key = k === "item" ? "item:" + id : k === "feat" ? "feat:" + (featIds([id])[0] || id) : tok, g = Object.hasOwn(PRICES.gear, key) ? PRICES.gear[key] : null; if (!g) return null;
    if (k === "item" || k === "tip" && id === "ward" || (BUFFS.find(b => b.id === tok) || {}).group === "Items that call allies") base = Math.max(base, LV[0]);   // a horn that calls allies is worth as much to a rat as to a knight
    const x = Math.log(base); let s = g[0]; for (let i = 0; i < 2; i++) { const a = Math.log(LV[i]), b = Math.log(LV[i + 1]); if (x > a) s = g[i] + (g[i + 1] - g[i]) * Math.min(1, (x - a) / (b - a)); }
    return Math.max(1, Math.round(base * s)) * (k === "item" ? Math.max(1, +n || 1) : 1);
  }
  /* Buffs multiply each other's worth, so each is charged on the price including the ones before it. Items are charged on the bare creature. */
  const row = ([ref, n, toks]) => {
    const u = unit(ref); if (u == null) return Infinity; let p = u, items = 0;
    for (const t of (toks || []).slice().sort()) { const item = t.startsWith("item:"), g = gear(t, item ? u : p); if (g == null) return Infinity; if (item) items += g; else p += g; }
    return n * (p + items);
  };
  const total = rows => rows.reduce((a, r) => a + row(r), 0);
  const LIST = Object.keys(PRICES.gear).filter(t => Extras.buff(t.startsWith("item:") ? t + ":1" : t));
  return { unit, gear, row, total, LIST };
})();
const Challenge = (() => {
  const esc = Describe.esc, MOST = 12, SIZES = [[250, "Scuffle"], [500, "Skirmish"], [1000, "Battle"], [2500, "Big battle"], [6000, "Legends"]];
  const HARD = { easy: ["Easy", 0.75], fair: ["Fair", 1], hard: ["Hard", 1.25] }, FIELDS = ["arena", "field", "forest", "cave", "dungeon", "graves", "market", "bridge", "tavern", "glacier"];
  let A, C = null, setup = null, busy = 0, shown = null, look = { q: "", kind: "" };
  const num = n => Math.round(n).toLocaleString("en"), any = (R, l) => l[Math.floor(R() * l.length)], count = t => t.reduce((a, r) => a + r[1], 0);
  const find = id => MONSTERS.find(m => m.id === id);

  /* ---- a random army worth about `worth` credits ---- */
  function army(R, worth, heroes) {
    const T = Builder.THEMES, keys = Object.keys(T); let best = null;
    for (let g = 0; g < 80; g++) {
      const pcs = R() < heroes, f = T[any(R, keys)][1], ok = f instanceof RegExp ? m => f.test(m.name) : f, cap = pcs ? 5 : MOST - 2;
      const pool = pcs ? (() => { const lv = Array.from({ length: 20 }, (_, i) => i + 1).filter(l => PRICES.pc.fighter[l - 1] <= worth * 0.7 && PRICES.pc.fighter[l - 1] >= worth / 7); return lv.length ? (l => Object.keys(CLASSES).map(c => `quick:${c}:${l}`))(any(R, lv)) : []; })() : MONSTERS.filter(m => { const p = Shop.unit(m.id); return p != null && p <= worth * 1.04 && p >= worth / 16 && ok(m); }).map(m => m.id);
      if (!pool.length) continue;
      const out = [], kinds = pcs ? 5 : 1 + Math.floor(R() * 3); let left = worth;
      for (let k = 0; k < kinds; k++) { const fit = pool.filter(id => Shop.unit(id) <= left * 1.04 && !out.some(r => r[0] === id)); if (!fit.length || count(out) >= cap) break; const id = any(R, fit), p = Shop.unit(id), n = pcs ? 1 : Math.max(1, Math.min(cap - count(out), Math.floor(left * (k === kinds - 1 ? 1 : 0.3 + R() * 0.7) / p + 0.04))); out.push([id, n]); left -= n * p; }
      while (!pcs) { const r = out.find(q => Shop.unit(q[0]) <= left * 1.04); if (!r || count(out) >= cap) break; r[1]++; left -= Shop.unit(r[0]); }
      const miss = Math.abs(left) / worth; if (!best || miss < best.miss) best = { miss, rows: out }; if (miss < 0.04) break;
    }
    return best ? best.rows : [];
  }
  /* The same three numbers always give the same challenge, so it can be shared as a link. */
  function generate(credits, hard, seed) {
    const R = Engine.rng((seed * 2654435761 + credits * 31 + hard.length) >>> 0), worth = credits * HARD[hard][1];
    for (let g = 0; g < 12; g++) {
      const foes = army(R, worth, 0.12), map = any(R, FIELDS); if (!foes.length) continue;
      try { Engine.fight(Engine.prepare(Object.assign(make(foes, foes, map), { maxRounds: 0 })), 1); return { foes, map }; } catch (e) { /* somebody is too big for this map */ }
    }
    return { foes: [["goblin", Math.max(1, Math.min(10, Math.round(worth / Shop.unit("goblin"))))]], map: "field" };
  }
  function make(us, them, map) {
    const d = [us, them].map(l => l.flatMap(([r, n, b]) => Array(n).fill(Extras.dress(A.sheet(r), b, {})))), sides = d.map(x => x.map(y => y.sheet));
    return { map: MAPS.find(m => m.id === map), sides, start: d.map(x => x.map(y => y.start)), book: Extras.book(sides, find), policy: ["all", "all"], plan: ["clever", "clever"], maxRounds: 25, rules: {}, surprise: 0, gap: 0, spots: null };
  }

  /* ---- keeping score ---- */
  const record = () => Object.assign({ won: 0, played: 0, streak: 0, best: 0 }, A.load("challenge-record", {}));
  const left = () => C.credits - Shop.total(C.team), save = () => A.keep("challenge", C);
  /* Stars: win, lose nobody, keep a tenth of the credits. */
  const stars = (won, lost, spare, credits) => won ? 1 + (lost ? 0 : 1) + (spare >= credits / 10 ? 1 : 0) : 0;
  function finish(f, undone) {
    const won = f.winner === 0, mine = f.units.filter(u => u.team === 0), lost = mine.filter(u => u.dead || u.down || u.hp <= 0).length, first = !C.tries && !undone; C.tries = (C.tries || 0) + 1; save();
    if (first) { const r = record(); r.played++; if (won) { r.won++; r.streak++; r.best = Math.max(r.best, r.streak); } else r.streak = 0; A.keep("challenge-record", r); }
    shown = { won, tie: f.winner < 0, lost, of: mine.length, n: stars(won, lost, left(), C.credits), first, undone }; drawEnd();
  }

  /* ---- the page ---- */
  function fresh(credits, hard, seed) { C = { credits, hard, seed: seed || 1 + Math.floor(Math.random() * 1e6), team: [], tries: 0 }; Object.assign(C, generate(C.credits, C.hard, C.seed)); shown = null; setup = null; save(); }
  const sound = c => c && c.credits >= 100 && c.credits <= 20000 && HARD[c.hard] && Array.isArray(c.foes) && MAPS.some(m => m.id === c.map) && [...c.foes, ...(c.team || [])].every(r => Array.isArray(r) && typeof r[0] === "string" && A.sheet(r[0]) && Number.isInteger(r[1]) && r[1] > 0) && Shop.total(c.team) <= c.credits;
  function page(main, app, code) {
    A = app; busy++; shown = null;
    const m = /^(\d{3,5})-(easy|fair|hard)-(\d{1,7})$/.exec(code || "");
    if (m && +m[1] >= 100 && +m[1] <= 20000) { fresh(+m[1], m[2], +m[3]); history.replaceState(null, "", "#challenge"); } else if (!C) { const old = A.load("challenge", null); if (sound(old)) C = old; else fresh(500, "fair"); }
    main.innerHTML = `<div class="row between"><div class="stack" style="gap:6px"><h1>Challenge</h1><p class="dim">You get credits and a random enemy. Buy a team that beats it, then fight it yourself or let the computer play your side.</p></div><p class="small dim" id="crec"></p></div>
      <section class="card stack"><div class="fields"><label>Credits<select data-c="credits">${SIZES.concat(SIZES.some(s => s[0] === C.credits) ? [] : [[C.credits, "Custom"]]).map(([n, t]) => `<option value="${n}"${n === C.credits ? " selected" : ""}>${num(n)}: ${t}</option>`).join("")}<option value="own">Choose a number</option></select></label><label>Enemy strength<select data-c="hard">${Object.entries(HARD).map(([k, [n, x]]) => `<option value="${k}"${k === C.hard ? " selected" : ""}>${n}: worth ${Math.round(x * 100)}% of your credits</option>`).join("")}</select></label></div><div class="row"><button class="btn main" data-cd="new">New random enemy</button><button class="btn" data-cd="link">Copy link to this challenge</button></div></section>
      <div class="two"><section class="card team stack" id="cteam"></section><section class="card team enemy stack" id="cfoes"></section></div>
      <div class="row" id="cgo"><button class="btn main" data-cd="play">Fight it yourself</button><button class="btn" data-cd="watch">Let the computer fight</button></div><div class="stack" id="cend" role="status"></div><div class="stack" id="cfight"></div>`;
    main.onclick = e => { const b = e.target.closest("button"); if (b) click(b); };
    main.onchange = e => { const k = e.target.dataset.c; if (!k) return; let v = e.target.value; if (v === "own") v = Math.max(100, Math.min(20000, Math.round(+prompt("How many credits? 100 to 20,000", C.credits)) || C.credits)); clearFight(); fresh(k === "credits" ? +v : C.credits, k === "hard" ? v : C.hard); page(main, A); };
    draw();
  }
  const info = (s, z) => `${s.level ? "Level " + s.level : "CR " + esc(Describe.crText(s.cr) || "?")}, AC ${esc(z.ac)}, ${esc(z.hp)} hp`;
  function draw() {
    const t = document.getElementById("cteam"), f = document.getElementById("cfoes"); if (!t) return; const L = left(), full = count(C.team) >= MOST, r = record();
    document.getElementById("crec").textContent = r.played ? `First tries: ${r.won} of ${r.played} won. Winning streak ${r.streak}, best ${r.best}.` : "";
    t.innerHTML = `<div class="row between"><h2>Your team</h2><p><b class="num" style="font-size:24px">${num(L)}</b> <span class="dim">of ${num(C.credits)} credits left</span></p></div><div>${C.team.map(([ref, n, b], i) => { const s = A.sheet(ref), z = Extras.dress(s, b, {}).sheet, one = Shop.row([ref, 1, b]); return `<div class="unit">${Art.token(s)}<div><button class="link" data-cd="see" data-ref="${esc(ref)}">${esc(s.name)}</button><div class="dim small">${info(s, z)}, ${num(one)} credits${n > 1 ? " each" : ""}</div>${(b || []).length ? `<div class="row chips">${b.map((k, j) => `<button class="chip on" data-cd="sell" data-i="${i}" data-j="${j}" title="${esc(Extras.buff(k).text)}" aria-label="Sell ${esc(Extras.buff(k).name)}">${esc(Extras.buff(k).name)} &times;</button>`).join("")}</div>` : ""}<button class="btn tiny" data-cd="gear" data-i="${i}">Buffs, feats and gear</button>${s.built ? ` <button class="btn tiny" data-cd="arms" data-i="${i}" aria-label="Weapons and armour for ${esc(s.name)}">Weapons and armour</button>` : ""}</div><div class="count"><button data-cd="less" data-i="${i}" aria-label="One fewer ${esc(s.name)}">&minus;</button><b>${n}</b><button data-cd="more" data-i="${i}" ${full || one > L ? "disabled" : ""} aria-label="One more ${esc(s.name)}">+</button></div></div>`; }).join("") || `<p class="dim">Nobody yet. Look at the enemy, then go shopping.</p>`}</div>
      <div class="row"><button class="btn" data-cd="pick" data-v="pc" ${full ? "disabled" : ""}>+ Playable character</button><button class="btn" data-cd="pick" data-v="monster" ${full ? "disabled" : ""}>+ Creature</button>${C.team.length ? `<button class="link small" data-cd="empty">Sell everything</button>` : ""}</div>${full ? `<p class="small dim">Twelve is the limit.</p>` : ""}`;
    const map = MAPS.find(m => m.id === C.map);
    f.innerHTML = `<div class="row between"><h2>The enemy</h2><p class="dim">worth ${num(Shop.total(C.foes))} credits</p></div><div>${C.foes.map(([ref, n]) => { const s = A.sheet(ref); return `<div class="unit">${Art.token(s, 1)}<div><button class="link" data-cd="see" data-ref="${esc(ref)}">${esc(s.name)}</button><div class="dim small">${info(s, s)}, ${num(Shop.unit(ref))} credits${n > 1 ? " each" : ""}</div></div><b>x ${n}</b></div>`; }).join("")}</div><p><b>${esc(map.name)}.</b> <span class="dim">${esc(map.text)}${map.light === "dark" ? " It is dark." : ""}</span></p>`;
    document.querySelectorAll("#cgo button").forEach(b => { b.disabled = !C.team.length; });
  }
  function drawEnd(more) {
    const el = document.getElementById("cend"), s = shown; if (!el || !s) return;
    el.innerHTML = `<section class="card stack"><h2>${s.won ? "You won" : s.tie ? "Nobody won in 25 rounds" : "You lost"}</h2>${s.won ? `<p style="font-size:28px;line-height:1" aria-label="${s.n} of 3 stars">${"&#9733;".repeat(s.n)}<span class="dim">${"&#9734;".repeat(3 - s.n)}</span></p><p class="small dim">One star for winning, one for losing nobody${s.lost ? ` (${s.lost} of ${s.of} fell)` : ""}, one for keeping a tenth of your credits (you kept ${num(left())}).</p>` : `<p class="dim">Change your team and try again, or see what the computer would buy.</p>`}${s.first ? "" : `<p class="small dim">Only a first try without taking moves back counts towards your streak.</p>`}
      <div class="row"><button class="btn main" data-cd="new">Next enemy</button><button class="btn" data-cd="luck">Was that luck?</button><button class="btn" data-cd="solve">Show me a team that works</button></div><div data-cmore class="stack">${more || ""}</div></section>`;
    draw();
  }
  const tell = html => { const el = document.querySelector("[data-cmore]"); if (el) el.innerHTML = html; };

  /* ---- buying ---- */
  function shopping(mode) { Picker.open({ mode, side: "your team", sheet: A.sheet, custom: () => [], count: () => count(C.team), view: A.view, price: Shop.unit, left, room: () => MOST - count(C.team), add: (ref, n) => { const e = C.team.find(r => r[0] === ref && !(r[2] || []).length); if (e) e[1] += n; else C.team.push([ref, n]); changed(); } }); }
  const changed = () => { save(); draw(); };
  /* Buy one buff or item for a line of the team. Returns why not, or nothing. */
  function buy(i, id) {
    const e = C.team[i], now = e[2] || [], item = id.startsWith("item:"), it = item && Items.get(id.slice(5)), many = it && (it.slot === "potion" || it.slot === "gear"), old = item ? now.find(t => t.startsWith(id + ":")) : now.includes(id) ? id : null, n = old && item ? +old.split(":")[2] : 0;
    if (old && !many) return "Already has it.";
    const kind = /^tip:(?!res:)[a-z]+:/.exec(id), rest = now.filter(t => t !== old && !(kind && t.startsWith(kind[0]))), next = rest.concat(item ? `${id}:${n + 1}` : id);
    if (n >= 5) return "Five of one kind is the limit."; if (it && it.upgrade && Arms.same(A.sheet(e[0]), now, next)) return "That weapon is already +3.";
    if (Shop.total(C.team.map((r, k) => k === i ? [r[0], r[1], next] : r)) > C.credits) return "Not enough credits.";
    const bad = (item || id.startsWith("feat:")) && Extras.dress(A.sheet(e[0]), next, {}).unused.find(x => x[0] === (item ? id.slice(5) : id)); if (bad) return `Cannot use it: ${bad[1]}.`;
    e[2] = next; changed();
  }
  const openArms = i => { const e = C.team[i], s = A.sheet(e[0]); Arms.open({ name: s.name, sheet: s, get: () => e[2] || [], set: l => { e[2] = l; if (!l.length) e.length = 2; changed(); } }); };
  let box;
  function openGear(i) {
    if (!box) { box = document.createElement("dialog"); box.className = "popup"; box.id = "cshop"; document.body.append(box); }
    const e = C.team[i], s = A.sheet(e[0]), groups = { "": "Everything", buff: "Blessings", tip: "Training", v: "Variants", feat: "Feats", item: "Items" }, kindOf = t => t.startsWith("feat:") ? "feat" : t.startsWith("item:") ? "item" : t.startsWith("tip:") ? "tip" : t.startsWith("v-") ? "v" : "buff";
    box.setAttribute("aria-label", "Buffs and gear for " + s.name);
    box.innerHTML = `<div class="stack"><div class="row between"><h2>Buffs and gear for ${esc(s.name)}${e[1] > 1 ? ` (all ${e[1]})` : ""}</h2><button class="btn" data-x>Done</button></div><p><b data-l></b> credits left. <span class="dim small">Prices suit this buyer: the same thing costs more on someone stronger.</span></p><div class="fields"><label>Search<input data-q value="${esc(look.q)}" placeholder="Name or effect"></label><label>Kind<select data-k>${Object.entries(groups).map(([k, n]) => `<option value="${k}"${k === look.kind ? " selected" : ""}>${n}</option>`).join("")}</select></label></div><p class="small" data-s role="status"></p><div class="items" data-list></div></div>`;
    const el = q => box.querySelector(q), info = t => Extras.buff(t.startsWith("item:") ? t + ":1" : t);
    const suits = t => !t.startsWith("feat:") || !Extras.dress(s, (e[2] || []).filter(x => x !== t).concat(t), {}).unused.some(x => x[0] === t);   // only the feats this one could use
    /* What this one adds to the bill, counting what is already there. */
    const extra = t => { const now = e[2] || [], item = t.startsWith("item:"), old = item && now.find(x => x.startsWith(t + ":")), kind = /^tip:(?!res:)[a-z]+:/.exec(t), rest = now.filter(x => x !== old && !(kind && x.startsWith(kind[0]))); return now.includes(t) ? Shop.row(e) - Shop.row([e[0], e[1], now.filter(x => x !== t)]) : Shop.row([e[0], e[1], rest.concat(item ? `${t}:${(old ? +old.split(":")[2] : 0) + 1}` : t)]) - Shop.row(e); };
    const list = () => {
      const q = look.q.trim().toLowerCase(), L = left(); el("[data-l]").textContent = num(L);
      const hit = Shop.LIST.map(t => [t, info(t), extra(t)]).filter(([t, b]) => b && (!look.kind || kindOf(t) === look.kind) && suits(t) && (b.name + " " + b.text).toLowerCase().includes(q)).sort((a, b) => a[2] - b[2]);
      el("[data-list]").innerHTML = hit.map(([t, b, p]) => { const own = (e[2] || []).find(x => x === t || x.startsWith(t + ":")); return `<div class="item"><div><b>${esc(b.name)}</b>${own ? ` <span class="small">owned${t.startsWith("item:") && own.split(":")[2] > 1 ? " x" + own.split(":")[2] : ""}</span>` : ""}<p class="small dim">${esc(b.text)}</p></div><div class="row" style="flex-wrap:nowrap">${own ? `<button class="btn tiny" data-back="${esc(own)}" aria-label="Sell ${esc(b.name)}">Sell</button>` : ""}<button class="btn tiny" data-buy="${esc(t)}" ${p > L ? "disabled" : ""} aria-label="Buy ${esc(b.name)} for ${num(p)}">${num(p)}</button></div></div>`; }).join("") || `<p class="dim">Nothing matches that.</p>`;
    };
    box.oninput = q => { if ("q" in q.target.dataset) { look.q = q.target.value; list(); } }; box.onchange = q => { if ("k" in q.target.dataset) { look.kind = q.target.value; list(); } };
    box.onclick = q => {
      if (q.target === box) return box.close(); const b = q.target.closest("button"); if (!b) return; if ("x" in b.dataset) return box.close();
      const at = el("[data-list]").scrollTop; if (b.dataset.buy) { const why = buy(i, b.dataset.buy); el("[data-s]").textContent = why || info(b.dataset.buy).name + " bought."; } else if (b.dataset.back) { e[2] = e[2].filter(t => t !== b.dataset.back); changed(); el("[data-s]").textContent = "Sold for full price."; }
      list(); el("[data-list]").scrollTop = at; const same = b.dataset.buy && el(`[data-buy="${b.dataset.buy}"]`); if (same) same.focus();
    };
    list(); box.showModal();
  }

  /* ---- fighting ---- */
  function clearFight() { busy++; Play.stop(); A.replay(null); const a = document.getElementById("cfight"), b = document.getElementById("cend"); if (a) a.innerHTML = ""; if (b) b.innerHTML = ""; shown = null; }
  function fight(hand) {
    clearFight(); const root = document.getElementById("cfight"), seed = 1 + Math.floor(Math.random() * 1e9);
    try {
      setup = make(C.team, C.foes, C.map); const sheets = setup.sides.flat();
      root.innerHTML = `<section class="card stack"><div class="row between"><h2>${hand ? "Your fight" : "The computer plays your side"}</h2>${hand ? "" : `<button class="btn tiny" data-cd="skip">Skip to the result</button>`}</div><div data-cr></div></section>`;
      if (hand) Play.start({ root: root.querySelector("[data-cr]"), setup, sheets, team: 0, seed, done: finish });
      else { const f = Engine.fight(Engine.prepare(setup), seed, { log: 1, why: 1 }), me = busy; let over = false; const end = () => { if (over || me !== busy) return; over = true; finish(f, 0); }; const r = Replay(root.querySelector("[data-cr]"), f, setup.map, sheets); root.querySelector("[data-cr]").addEventListener("fightend", end); root.skip = () => { r.stop(); r.go(r.length - 1); end(); document.getElementById("cend").scrollIntoView({ block: "center" }); }; A.replay(r); r.play(); }
      root.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    } catch (e) { root.innerHTML = `<p class="note err">${esc(e.message)}</p>`; }
  }
  async function luck(b) {
    const me = busy; b.disabled = true; tell(`<p class="dim">Running the same fight 100 times...</p>`);
    try { const s = Score.summarise(await Runner.run(setup, 100, 1)); if (me !== busy) return; const w = Math.round(s.win * 100); tell(`<p>With this team the computer wins <b>${w}%</b> of 100 fights. ${shown.won ? (w >= 60 ? "You earned that one." : w >= 35 ? "It was close to a coin toss." : "You got lucky, or you play better than the computer.") : (w >= 60 ? "You were unlucky." : w >= 35 ? "It could have gone either way." : "The team was the problem, not the dice.")}</p>`); } catch (e) { tell(`<p class="note err">${esc(e.message)}</p>`); }
    b.disabled = false;
  }
  /* The computer goes shopping: random teams within the credits, a quick trial each, then a proper test of the best. */
  async function solve(b) {
    const me = busy; b.disabled = true; tell(`<p class="dim">The computer is shopping...</p>`); const R = Engine.rng(C.seed + 99 + C.tries), teams = [], run = async (t, n, from) => { try { return Score.summarise(await Runner.run(make(t, C.foes, C.map), n, from)); } catch (e) { return null; } };
    for (let g = 0; g < 60 && teams.length < 16; g++) { const t = army(R, C.credits * 0.97, 0.5); if (t.length && Shop.total(t) <= C.credits) teams.push(t); }
    const first = (await Promise.all(teams.map(async t => ({ t, s: await run(t, 12, 1) })))).filter(x => x.s).sort((x, y) => y.s.win - x.s.win || x.s.danger - y.s.danger).slice(0, 3); if (me !== busy) return;
    const best = (await Promise.all(first.map(async x => ({ t: x.t, s: await run(x.t, 60, 500) })))).filter(x => x.s).sort((x, y) => y.s.win - x.s.win)[0]; if (me !== busy) return; b.disabled = false;
    if (!best) return tell(`<p>It found nothing that fits.</p>`); C.idea = best.t;
    tell(`<p>Best of ${teams.length} random teams: <b>${best.t.map(([r, n]) => (n > 1 ? n + " x " : "") + esc(A.sheet(r).name) + (A.sheet(r).level ? " level " + A.sheet(r).level : "")).join(", ")}</b> for ${num(Shop.total(best.t))} credits. It wins ${Math.round(best.s.win * 100)}% of 60 fights.</p><div><button class="btn" data-cd="idea">Use this team</button></div>`);
  }
  function click(b) {
    const d = b.dataset, i = +d.i; if (!d.cd) return;
    if (d.cd === "new") { clearFight(); fresh(C.credits, C.hard); draw(); scrollTo(0, 0); }
    else if (d.cd === "link") { const u = location.href.split("#")[0] + `#challenge/${C.credits}-${C.hard}-${C.seed}`; (navigator.clipboard ? navigator.clipboard.writeText(u) : Promise.reject()).then(() => A.toast("Link copied. It gives the same enemy and credits."), () => prompt("Copy this link", u)); }
    else if (d.cd === "pick") shopping(d.v);
    else if (d.cd === "gear") openGear(i); else if (d.cd === "arms") openArms(i);
    else if (d.cd === "see") A.show(d.ref);
    else if (d.cd === "less") { if (--C.team[i][1] < 1) C.team.splice(i, 1); changed(); }
    else if (d.cd === "more") { if (count(C.team) < MOST && Shop.row([C.team[i][0], 1, C.team[i][2]]) <= left()) C.team[i][1]++; changed(); }
    else if (d.cd === "sell") { C.team[i][2].splice(+d.j, 1); changed(); }
    else if (d.cd === "empty") { C.team = []; changed(); }
    else if (d.cd === "play" || d.cd === "watch") fight(d.cd === "play");
    else if (d.cd === "skip") document.getElementById("cfight").skip();
    else if (d.cd === "luck") luck(b); else if (d.cd === "solve") solve(b);
    else if (d.cd === "idea") { C.team = C.idea.map(r => r.slice()); changed(); A.toast("The computer's team is yours."); document.getElementById("cteam").scrollIntoView({ block: "center" }); }
  }
  return { page, generate, army, make, stars, stop: () => { busy++; }, init: a => { A = a; } };
})();
