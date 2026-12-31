/* The Campaign page: one party of up to five fights its way through the ready-made encounters, buying gear and gaining levels.
   The hard campaign has one tougher fight for every level, so nobody can ever be ahead of the enemy. */
const Campaign = (() => {
  const esc = Describe.esc, MOST = 5, FLAGS = 3, KINDS = { normal: "Campaign", hard: "Hard campaign" };
  /* What gear costs in points. Potions and other supplies are refilled before every fight, so they cost the same as things that last. */
  const COST = { Common: 40, Uncommon: 150, Rare: 500, "Very rare": 1400, Legendary: 3500, Feat: 250, "Epic boon": 1400 }, BANNER = 150;
  /* Ordinary equipment. Everybody owns what its class starts with; the rest is bought. Selling gives half back. */
  const WARES = { weapon: { Simple: 20, Martial: 60, Firearms: 150 }, armour: { padded: 10, leather: 10, studded: 40, hide: 20, chainshirt: 30, scale: 40, breastplate: 40, halfplate: 80, ring: 30, chainmail: 60, splint: 80, plate: 120 }, shield: 60 }, START = { heavy: "chainmail", medium: "scale", light: "leather" };
  const PARTY = [["paladin", "devotion"], ["wizard", "evoker"], ["cleric", "life"], ["fighter", "champion"], ["rogue", "firstblood"]];
  let A, S = null, C = null, busy = 0, now = null, look = { q: "", tier: "" };
  const num = n => Math.round(n).toLocaleString("en"), firstSub = c => Object.keys(CLASSES[c].subs)[0];
  /* Feats sit in the same bag as items, as "feat:alert". */
  const FEAT = Object.values(FEATS).map(f => ({ id: "feat:" + f.id, name: f.name, text: [f.text, featFor(f)].filter(Boolean).join(" "), rarity: f.boon ? "Epic boon" : "Feat", kind: "Feats", feat: 1 })), GOODS = FEAT.concat(Items.LIST), thing = id => String(id).startsWith("feat:") ? FEAT.find(f => f.id === "feat:" + (FEATS[id.slice(5)] || {}).id) : Items.get(id), token = (id, n) => String(id).startsWith("feat:") ? id : `item:${id}:${n}`;
  /* have: how many steps of an upgrade there are already. Each step costs what a weapon with the bonus it reaches would, so sheet (with everything on) says where the weapon is now. */
  const price = (id, have, sheet) => { const it = thing(id); return !it ? Infinity : it.upgrade ? [COST.Uncommon, COST.Rare, COST["Very rare"]][sheet ? Math.max(0, it.f.at(sheet)) : have || 0] || Infinity : COST[it.rarity]; };
  const wareName = key => { const [k, v] = key.split(":"); return k === "shield" ? "Shield" : k === "weapon" ? WEAPONS[v].name : ARMOUR[v].name; };
  function warePrice(key) { const [k, v] = key.split(":"); if (k === "shield") return WARES.shield; if (k === "armour") return WARES.armour[v] || 0; const g = Object.keys(ARSENAL).find(g => ARSENAL[g].includes(v)); return !g || v === "unarmed" ? 0 : WARES.weapon[g.split(",")[0]]; }
  const ref = (h, level) => `quick:${h.cls}:${level}:${h.sub}:${h.race || ""}`;

  /* ---- the road ---- */
  const levelOf = p => +p[1][0][0].split(":")[2];
  const road = mode => mode === "hard" ? HARD_ROAD.map(([name, level, foes, map]) => ({ name, level, foes, map, text: "" })) : A.presets.map(p => ({ name: p[0], level: levelOf(p), foes: p[2], map: p[3], text: p[4] || "" })).sort((a, b) => a.level - b.level);
  const LAST = "The Unwritten King's last stand";
  /* Which fights can be picked now: everything up to the party's level, and the next level above it. The last boss waits for the others of its level. */
  function open(c) {
    const left = road(c.mode).filter(f => !c.done.includes(f.name)); if (c.mode === "hard") return left.slice(0, 1);
    const above = Math.min(...left.filter(f => f.level > c.level).map(f => f.level)), l = left.filter(f => f.level <= c.level || f.level === above);
    return l.filter(f => f.name !== LAST || !left.some(o => o.level === f.level && o.name !== LAST));
  }
  /* Points for a win: more for higher fights, half as much again above your level, half below it, a quarter extra if nobody went down. */
  function reward(c, f, clean) { const base = (60 + 30 * f.level) * (c.mode === "hard" ? 2 : f.level > c.level ? 1.5 : f.level < c.level ? 0.5 : 1); return Math.round(base * (clean ? 1.25 : 1) / 5) * 5; }
  /* What one fight does to the campaign. Returns what happened, in numbers. */
  function settle(c, f, res) {
    const mine = res.units.slice(0, c.heroes.length), won = res.winner === 0, tie = res.winner < 0, clean = won && !mine.some(u => u.dead || u.S.downs), out = { won, tie, clean, points: 0, up: 0, over: 0 };
    for (const h of c.heroes) delete h.green;
    c.fights++; c.dice = 1 + Math.floor(Engine.rng(c.dice + 7)() * 1e9);
    if (won) { out.points = reward(c, f, clean); c.points += out.points; c.earned += out.points; c.done.push(f.name); if (f.level > c.level || c.mode === "hard" && c.level < 20) { c.level++; out.up = 1; } if (f.name === LAST || !road(c.mode).some(x => !c.done.includes(x.name))) c.over = out.over = 1; }
    else if (!tie) { c.flags--; if (c.flags < 1) c.over = out.over = -1; }
    return out;
  }
  const fresh = mode => ({ mode, heroes: PARTY.slice(0, mode === "hard" ? 5 : 4).map(([cls, sub]) => ({ cls, sub: CLASSES[cls].subs[sub] ? sub : firstSub(cls), race: "", gear: [] })), level: 1, points: 100, earned: 0, flags: FLAGS, done: [], fights: 0, on: 0, over: 0, dice: 1 + Math.floor(Math.random() * 1e9) });
  /* Anything odd in the saved game means a new one, rather than a page that breaks. */
  function sound(c, mode) {
    if (!c || c.mode !== mode || !Array.isArray(c.heroes) || c.heroes.length > MOST || !Array.isArray(c.done)) return null;
    if (![c.level, c.points, c.earned, c.flags, c.fights, c.dice].every(Number.isInteger) || c.level < 1 || c.level > 20 || c.points < 0) return null;
    for (const h of c.heroes) if (h && Array.isArray(h.gear)) { const seen = new Set(); h.gear = h.gear.map(g => Array.isArray(g) && String(g[0]).startsWith("feat:") && thing(g[0]) ? [thing(g[0]).id, 1] : g).filter(g => !Array.isArray(g) || !String(g[0]).startsWith("feat:") || !(seen.has(g[0]) || !seen.add(g[0]))); }   // feats that have a new name now
    return c.heroes.every(h => h && CLASSES[h.cls] && CLASSES[h.cls].subs[h.sub] && (!h.race || RACES[h.race]) && (!h.arms || Array.isArray(h.arms) && h.arms.every(t => Arms.is(t) && Arms.buff(t))) && (!h.own || Array.isArray(h.own) && h.own.every(o => Array.isArray(o) && /^(weapon|armour|shield)(:|$)/.test(o[0]) && (o[0] === "shield" || Arms.buff("arm:" + o[0])) && Number.isInteger(o[1]) && o[1] >= 0)) && Array.isArray(h.gear) && h.gear.every(g => Array.isArray(g) && thing(g[0]) && Number.isInteger(g[1]) && g[1] > 0)) ? inherit(c) : null;
  }
  const save = () => A.keep("campaign", S);
  /* What a character's class starts with, and what it owns by now. h.own holds [what, points paid]. Two of a weapon can also be used as one. */
  const starts = h => { const s = A.sheet(ref(h, 1)), w = handsOf(s.built); return { weapon: w.wk, shield: !!w.w.shield, armour: START[s.trained || CLASSES[h.cls].armour] || "" }; };
  function owns(h, k, v) { const st = starts(h), got = x => (h.own || []).some(o => o[0] === x); return k === "shield" ? st.shield || got("shield") : k === "armour" ? v === "none" || v === st.armour || got("armour:" + v) : v === "unarmed" || [v, v === "pistol" ? "" : v + "s"].some(x => x && (x === st.weapon || got("weapon:" + x))); }
  /* The best suit of a class is what ready-made characters wear from level 5. It is made to fit, as theirs is, so it never slows anybody. */
  const BEST = { chainmail: "plate", scale: "halfplate", leather: "studded" };
  const worn = h => { const a = starts(h).armour, l = h.arms || [], best = "arm:armour:" + BEST[a]; if (a && l.includes(best)) return l.concat("arm:fitted:1"); return a && !l.some(t => t.startsWith("arm:armour:")) ? [`arm:armour:${a}`].concat(l) : l; };
  /* Buys ordinary equipment. Returns why not, or nothing. */
  function buyWare(c, i, key) {
    const h = c.heroes[i], [k, v] = key.split(":"), cost = warePrice(key), s = A.sheet(ref(h, c.level)); if (owns(h, k, v)) return "Already has it."; if (!cost) return "That is not for sale.";
    if (k === "weapon" ? !CLASSES[h.cls].weapons.includes(v) : k === "armour" ? !Arms.trained(s.built).includes(v) : !SHIELD_CLASSES.includes(h.cls)) return "This class is not trained with it."; if (k === "armour" && (ARMOUR[v].min || 0) > c.level) return `Only from level ${ARMOUR[v].min}.`; if (cost > c.points) return "Not enough points.";
    c.points -= cost; h.own = (h.own || []).concat([[key, cost]]);
  }
  function sellWare(c, i, key) { const h = c.heroes[i], g = (h.own || []).find(o => o[0] === key); if (!g) return; h.own = h.own.filter(o => o !== g); c.points += Math.floor(g[1] / 2); tidy(h); }
  /* Puts away what a character does not own, after a sale or a change of subclass. */
  const tidy = h => { h.arms = (h.arms || []).filter(t => { const [, k, v] = t.split(":"); return k === "shield" ? v === "0" || owns(h, k) : owns(h, k === "armour" ? k : "weapon", v); }); };
  /* Campaigns from before equipment had a price keep what they were using, but cannot sell it. */
  function inherit(c) {
    for (const h of c.heroes) if (!h.own) {
      h.own = []; if (!c.on) { h.arms = []; continue; } const add = (k, v) => { if (!owns(h, k, v)) h.own.push([v ? k + ":" + v : k, 0]); }, a = starts(h).armour;
      if (c.level >= 5 && a && !(h.arms || []).some(t => t.startsWith("arm:armour:"))) h.arms = (h.arms || []).concat("arm:armour:" + BEST[a]);
      for (const t of h.arms || []) { const [, k, v] = t.split(":"); if (k !== "shield") add(k === "armour" ? k : "weapon", v); else if (v === "1") add("shield"); }
    }
    return c;
  }
  const tokens = h => worn(h).concat(h.gear.map(([id, n]) => token(id, n))), team = c => c.heroes.map(h => [ref(h, c.level), 1, tokens(h)]);
  /* The names stay short: the gear is on the page already. */
  function setup(c, f) { const s = Challenge.make(team(c), f.foes, f.map); s.sides[0] = s.sides[0].map((x, i) => Object.assign({}, x, { name: A.sheet(ref(c.heroes[i], c.level)).name })); return s; }
  /* Buys one item for a hero. Returns why not, or nothing. */
  function buy(c, i, id) {
    const h = c.heroes[i], it = thing(id), many = it.slot === "potion" || it.slot === "gear", have = h.gear.find(g => g[0] === id), next = h.gear.filter(g => g[0] !== id).concat([[id, (have ? have[1] : 0) + 1]]);
    if (have && !many) return "Already has it."; if (have && have[1] >= 3) return "Three of one kind is the limit."; const sheet = A.sheet(ref(h, c.level)), cost = price(id, 0, Extras.dress(sheet, tokens(h), {}).sheet); if (cost === Infinity && it.upgrade) return "That weapon is already +3."; if (cost > c.points) return "Not enough points.";
    const after = tokens(Object.assign({}, h, { gear: next })), bad = Extras.dress(sheet, after, {}).unused.find(x => x[0] === id); if (bad) return `Cannot use it: ${bad[1]}.`; if (it.upgrade && Arms.same(sheet, tokens(h), after)) return "That weapon is already +3.";
    h.gear = next; c.points -= cost;
  }
  function sell(c, i, id) { const h = c.heroes[i], g = h.gear.find(x => x[0] === id); if (!g) return; if (--g[1] < 1) h.gear = h.gear.filter(x => x !== g); c.points += Math.floor(price(id, g[1]) / 2); }

  /* Nothing is lost when a character is changed or removed before its first fight. */
  const refund = h => { for (const [id, n] of h.gear) for (let i = 0; i < n; i++) C.points += price(id, i); for (const o of h.own || []) C.points += o[1]; }, green = h => !C.on || h.green;

  /* ---- the page ---- */
  function page(main, app) {
    A = app; Challenge.init(app); busy++; now = null;
    const old = A.load("campaign", null) || {}; S = { at: KINDS[old.at] ? old.at : "normal", normal: sound(old.normal, "normal") || fresh("normal"), hard: sound(old.hard, "hard") || fresh("hard") }; C = S[S.at];
    main.innerHTML = `<div class="stack" style="gap:6px"><h1>Campaign</h1><p class="dim">Take one party from level 1 to the last boss. Win fights for points, spend the points on gear, and pick fights above your level to level up.</p></div><div class="row" role="group" aria-label="Which campaign">${Object.entries(KINDS).map(([k, n]) => `<button class="btn" data-cp="mode" data-v="${k}" aria-pressed="${k === S.at}">${n}</button>`).join("")}</div><div id="cphead" class="stack" style="gap:24px"></div><div class="two" id="cpmid"></div><div id="cpend" class="stack" role="status"></div><div id="cpfight" class="stack"></div>`;
    main.onclick = e => { const b = e.target.closest("[data-cp]"); if (b && !b.disabled) click(b); };
    main.onchange = e => { const t = e.target, i = +t.dataset.i, k = t.dataset.hero; if (!k) return; const h = C.heroes[i]; if (k === "cls") { refund(h); Object.assign(h, { cls: t.value, sub: firstSub(t.value), gear: [], arms: [], own: [] }); } else { h[k] = t.value; if (k === "sub") tidy(h); } save(); draw(); const el = document.querySelector(`[data-hero="${k}"][data-i="${i}"]`); if (el) el.focus(); };
    draw();
  }
  const RULES = { normal: `<li>Up to five characters. They share one purse of points.</li><li><b>Beat a fight above your level and everybody gains a level.</b> It also pays half as many points again.</li><li>Fights below your level pay half.</li><li>You have three chances, and losing a fight costs one. Between fights everyone recovers and supplies are refilled.</li><li>Everybody starts with the usual equipment of their class. Better weapons and armour cost points.</li>`,
    hard: `<li>Twenty fights in a row, one for each level. Every enemy is your level, but stronger than usual.</li><li>There are no easy fights to go back to. Each win gives you the next level and double points.</li><li>Bring all five characters: the fights are made for that. When the computer played both sides, an ordinary party reached the end about one time in four, and a strong one nearly always.</li><li>One purse of points and three chances. Losing a fight costs one.</li><li>Everybody starts with the usual equipment of their class. Better weapons and armour cost points.</li>` };
  function draw() {
    const head = document.getElementById("cphead"), mid = document.getElementById("cpmid"); if (!head) return; const all = road(C.mode), L = C.level;
    head.innerHTML = C.on ? `<section class="card stack"><div class="row between cpstats"><span><b class="num">${L}</b> <span class="dim">party level</span></span><span><b class="num">${num(C.points)}</b> <span class="dim">points to spend</span></span><span><b class="num">${C.done.length}</b> <span class="dim">of ${all.length} fights won</span></span><span><b class="num">${Math.max(0, C.flags)}</b> <span class="dim">${C.flags === 1 ? "chance" : "chances"} left</span></span></div><div class="bar" title="${C.done.length} of ${all.length}"><i style="width:${100 * C.done.length / all.length}%"></i></div><div class="row"><button class="btn tiny" data-cp="flag" ${C.points < BANNER || C.over ? "disabled" : ""}>Buy one more chance (${BANNER} points)</button><button class="link small" data-cp="new">Start over</button><details class="small"><summary>The rules</summary><ul class="advice">${RULES[C.mode]}</ul></details></div></section>` : `<section class="card stack"><h2>${KINDS[C.mode]}</h2><ul class="advice">${RULES[C.mode]}</ul></section>`;
    mid.innerHTML = `<section class="card team stack"><div class="row between"><h2>Your party</h2><span class="dim">${C.heroes.length} of ${MOST}</span></div><div>${C.heroes.map(hero).join("")}</div>${C.heroes.length < MOST && !C.over ? `<div class="row"><button class="btn" data-cp="add">+ Add a character</button>${C.on ? `<span class="small dim">Joins at level ${L}, without gear. You choose the class.</span>` : ""}</div>` : ""}</section>` + (C.on ? where() : `<section class="card team enemy stack"><h2>The road</h2><p>${C.mode === "hard" ? "It starts with" : "You start with a choice of"} ${open(C).slice(0, 3).map(f => `<b>${esc(f.name)}</b>`).join(", ")}${C.mode === "hard" ? ". Nineteen more follow." : " and more."}</p><p class="dim">You have 100 points for a first purchase. A character's class is fixed after its first fight.</p><div><button class="btn main" data-cp="go" ${C.heroes.length ? "" : "disabled"}>Set out</button></div></section>`);
  }
  const pick = (k, i, list, v) => `<select data-hero="${k}" data-i="${i}" aria-label="${{ cls: "Class", sub: "Subclass", race: "Race" }[k]} of character ${i + 1}">${list.map(([a, b]) => `<option value="${a}"${a === v ? " selected" : ""}>${esc(b)}</option>`).join("")}</select>`;
  function hero(h, i) {
    const s = A.sheet(ref(h, C.level)), z = Extras.dress(s, tokens(h), {}).sheet;
    return `<div class="unit">${Art.token(s)}<div><button class="link" data-cp="see" data-i="${i}">${esc(s.name)}</button><div class="dim small">Level ${C.level}, AC ${esc(z.ac)}, ${esc(z.hp)} hp</div>${!green(h) ? "" : `<div class="fields cpick">${pick("cls", i, Object.entries(CLASSES).map(([k, c]) => [k, c.name]), h.cls)}${pick("sub", i, Object.entries(CLASSES[h.cls].subs).map(([k, x]) => [k, x.name]), h.sub)}${pick("race", i, [["", "Usual race"], ...Object.entries(RACES).map(([k, r]) => [k, r.name])], h.race)}</div>`}${h.gear.length ? `<div class="row chips">${h.gear.map(([id, n]) => `<span class="chip on" title="${esc(thing(id).text)}">${n > 1 ? n + " x " : ""}${esc(thing(id).name)}</span>`).join("")}</div>` : ""}<div class="row small"><button class="btn tiny" data-cp="gear" data-i="${i}" ${C.over ? "disabled" : ""} aria-label="Gear and feats for ${esc(s.name)}">Gear and feats</button><button class="btn tiny" data-cp="arms" data-i="${i}" ${C.over ? "disabled" : ""} aria-label="Weapons and armour for ${esc(s.name)}">Weapons and armour</button></div></div>${!green(h) ? "" : `<button class="btn tiny" data-cp="drop" data-i="${i}" aria-label="Remove ${esc(s.name)}">Remove</button>`}</div>`;
  }
  const words = foes => foes.map(([r, n, b]) => (n > 1 ? n + " x " : "") + esc(A.sheet(r).name) + (b ? ` (${b.map(k => `<span title="${esc(Extras.buff(k).text)}">${esc(Extras.buff(k).name)}</span>`).join(", ")})` : "")).join(", ");
  function card(f) {
    const up = f.level > C.level;
    return `<div class="cpfoe${up ? " up" : ""}"><div class="row between"><b>${esc(f.name)}</b><span class="small">${up ? `Level ${f.level}, <b>gives a level</b>` : `Level ${f.level}`}, ${num(reward(C, f, false))} points</span></div><p class="small dim">${words(f.foes)}. ${esc(MAPS.find(m => m.id === f.map).name)}.${f.text ? " " + esc(f.text) : ""}</p><div class="row"><button class="btn main tiny" data-cp="play" data-f="${esc(f.name)}">Fight it yourself</button><button class="btn tiny" data-cp="watch" data-f="${esc(f.name)}">Let the computer fight</button><button class="btn tiny" data-cp="scout" data-f="${esc(f.name)}">Scout the odds</button></div><p class="small" data-odds="${esc(f.name)}" role="status"></p></div>`;
  }
  function where() {
    if (C.over) return `<section class="card team enemy stack"><h2>${C.over > 0 ? "You finished the campaign" : "The campaign is over"}</h2><p>${C.over > 0 ? "The last enemy is down and your party walks home." : "Your party has lost its last fight."} You won <b>${C.done.length}</b> fight${C.done.length === 1 ? "" : "s"}, reached level <b>${C.level}</b> and earned <b>${num(C.earned)}</b> points.</p><div><button class="btn main" data-cp="again">Start a new one</button></div></section>`;
    const l = open(C), hi = l.filter(f => f.level > C.level), same = l.filter(f => f.level === C.level), low = l.filter(f => f.level < C.level).reverse();
    return `<section class="card team enemy stack"><h2>${C.mode === "hard" ? `Fight ${C.done.length + 1} of ${road("hard").length}` : "Where next?"}</h2>${hi.length ? `<h3>Above your level</h3>${hi.map(card).join("")}` : ""}${same.length ? `${C.mode === "hard" ? "" : "<h3>Your level</h3>"}${same.map(card).join("")}` : ""}${low.length ? `<details><summary>${low.length} easier fight${low.length === 1 ? "" : "s"} for half points</summary><div class="stack" style="margin-top:10px">${low.map(card).join("")}</div></details>` : ""}</section>`;
  }

  /* ---- gear ---- */
  /* Weapons and armour, with the enchantments that can be raised a step at a time. */
  function openArms(i) {
    const h = C.heroes[i], s = A.sheet(ref(h, C.level));
    Arms.open({ name: s.name, sheet: Extras.dress(s, worn(Object.assign({}, h, { arms: [] })), {}).sheet, shop: { has: (k, v) => owns(h, k, v), start: starts(h).armour }, wear: l => { const [a, g] = [l.filter(Arms.is), l.filter(t => !Arms.is(t))]; return worn(Object.assign({}, h, { arms: a })).concat(g); }, raw: s, get: () => (h.arms || []).concat(h.gear.map(([id, n]) => token(id, n))), set: l => { h.arms = l.filter(t => Arms.is(t) && t !== "arm:fitted:1"); save(); draw(); }, click: (d, box) => {
      if (d.ware) { const key = box.querySelector(`[data-shop="${d.ware}"]`).value, [k, v] = key.split(":"), why = key ? buyWare(C, i, key) : "Choose something first."; if (!why && k !== "weapon") h.arms = (h.arms || []).filter(t => !t.startsWith(`arm:${k}:`)).concat(k === "shield" ? "arm:shield:1" : "arm:armour:" + v); save(); draw(); return why || (k === "weapon" ? `${wareName(key)} bought. Pick it in the menus above to use it.` : `${wareName(key)} bought.`); }
      if (d.unware) { sellWare(C, i, d.unware); save(); draw(); return wareName(d.unware) + " sold."; } if (!d.up) return ""; const why = buy(C, i, d.up); save(); draw(); return why || "Upgraded."; }, more: () => {
      const z = Extras.dress(s, tokens(h), {}).sheet, rows = [["temper-main", "Main weapon", ["w", "fist"]], ["temper-off", "Off-hand weapon", ["off-hand"]], ["temper-spare", "Fallback weapon", ["javelin", "sidearm", "blade"]]].map(([id, n, ids]) => { const a = z.abilities.find(x => ids.includes(x.id) && !(id === "temper-spare" && x.thrown && x.plus != null && z.abilities.some(w => w.id === "w" && x.name.startsWith(w.name + " (")))), p = price(id, 0, z); if (!a) return ""; const at = a.plus || 0; return `<div class="row between"><span>${n}: <b>${esc(a.name)}${at ? " +" + at : ""}</b></span>${at >= 3 ? `<span class="small dim">as good as it gets</span>` : `<button class="btn tiny" data-up="${id}" ${p > C.points ? "disabled" : ""} aria-label="Upgrade ${esc(a.name)} to +${at + 1} for ${num(p)} points">Upgrade to +${at + 1}: ${num(p)} points</button>`}</div>`; }).join("");
      const opt = key => { const p = warePrice(key), v = key.split(":")[1], low = key.startsWith("armour") && (ARMOUR[v].min || 0) > C.level; return `<option value="${key}" ${low || p > C.points ? "disabled" : ""}>${esc(wareName(key))}: ${low ? `from level ${ARMOUR[v].min}` : num(p) + " points"}${key === "shield" ? ", +2 AC" : key.startsWith("armour") ? ", AC " + ARMOUR[v].ac : ", " + esc(WEAPONS[v].d + " " + WEAPONS[v].t)}</option>`; };
      const guns = Arms.weaponsOf(h.cls).map(([g, l]) => [g, l.filter(k => !owns(h, "weapon", k))]).filter(g => g[1].length), suits = Arms.trained(s.built).filter(k => !owns(h, "armour", k)).map(k => "armour:" + k).concat(SHIELD_CLASSES.includes(h.cls) && !owns(h, "shield") ? ["shield"] : []), sold = (h.own || []).filter(o => o[1]);
      const row = (k, name, body) => body ? `<div class="row" style="align-items:end"><label style="flex:1;min-width:0">${name}<select data-shop="${k}"><option value="">Choose</option>${body}</select></label><button class="btn" data-ware="${k}" aria-label="Buy the chosen ${k === "weapon" ? "weapon" : "armour"}">Buy</button></div>` : "";
      const shop = `<h3>Buy equipment</h3><p class="small dim">${num(C.points)} points left. Selling gives half back.</p>${row("weapon", "Weapons", guns.map(([g, l]) => `<optgroup label="${g}">${l.map(k => opt("weapon:" + k)).join("")}</optgroup>`).join(""))}${row("armour", "Armour and shields", suits.map(opt).join(""))}${sold.length ? `<div class="row chips">${sold.map(([key, p]) => `<button class="btn tiny" data-unware="${key}">Sell ${esc(wareName(key))}: ${num(Math.floor(p / 2))} points</button>`).join("")}</div>` : ""}`;
      return `${shop}<h3>Enchantment</h3><p class="small dim">Raise one weapon at a time. ${num(C.points)} points left.</p>${rows}`; } });
  }
  let box;
  function openGear(i) {
    if (!box) { box = document.createElement("dialog"); box.className = "popup"; box.id = "cpshop"; document.body.append(box); }
    const h = C.heroes[i], name = A.sheet(ref(h, C.level)).name; box.setAttribute("aria-label", "Gear for " + name);
    box.innerHTML = `<div class="stack"><div class="row between"><h2>Gear for ${esc(name)}</h2><button class="btn" data-x>Done</button></div><p><b data-l></b> points left. <span class="dim small">Supplies are refilled before every fight. A feat bought here is extra, but nobody can have more than their level allows. Selling gives half back.</span></p><div class="fields"><label>Search<input data-q value="${esc(look.q)}" placeholder="Name or effect"></label><label>Show<select data-k>${[["", "Everything it can use"], ["buy", "What you can afford"], ["own", "What it has"], ...["Feats", "Poisons", "Ammunition", "Weapon upgrades"].map(k => ["kind:" + k, k])].map(([k, n]) => `<option value="${k}"${k === look.tier ? " selected" : ""}>${n}</option>`).join("")}</select></label></div><p class="small" data-s role="status"></p><div class="items" data-list></div></div>`;
    const el = q => box.querySelector(q), sheet = Extras.dress(A.sheet(ref(h, C.level)), h.arms || [], {}).sheet, able = new Set(GOODS.filter(it => !Extras.dress(sheet, [token(it.id, 1)], {}).unused.length).map(it => it.id));
    const list = () => {
      let z; const full = () => z || (z = Extras.dress(A.sheet(ref(h, C.level)), tokens(h), {}).sheet);
      const q = look.q.trim().toLowerCase(); el("[data-l]").textContent = num(C.points);
      const hit = GOODS.filter(it => { const own = h.gear.some(g => g[0] === it.id); return (own || able.has(it.id)) && (look.tier !== "own" || own) && (look.tier !== "buy" || price(it.id, 0, full()) <= C.points) && (!look.tier.startsWith("kind:") || it.kind === look.tier.slice(5)) && (it.name + " " + it.text).toLowerCase().includes(q); }).sort((a, b) => price(a.id) - price(b.id) || a.name.localeCompare(b.name));
      el("[data-list]").innerHTML = hit.map(it => { const own = h.gear.find(g => g[0] === it.id), p = price(it.id, 0, full()); return `<div class="item"><div><b>${esc(it.name)}</b> <span class="small dim">${esc(it.rarity)}</span>${own ? ` <span class="small">owned${own[1] > 1 ? " x" + own[1] : ""}</span>` : ""}<p class="small dim">${esc(it.text)}</p></div><div class="row" style="flex-wrap:nowrap">${own ? `<button class="btn tiny" data-back="${it.id}" aria-label="Sell ${esc(it.name)}">Sell</button>` : ""}<button class="btn tiny" data-buy="${it.id}" ${p > C.points ? "disabled" : ""} aria-label="Buy ${esc(it.name)} for ${num(p)}">${p === Infinity ? "Done" : num(p)}</button></div></div>`; }).join("") || `<p class="dim">${el("[data-k]").value === "kind:Ammunition" ? "Nothing fits. Ammunition needs a bow, crossbow, sling or gun, which you can choose under Weapons and armour." : "Nothing here."}</p>`;
    };
    box.oninput = e => { if ("q" in e.target.dataset) { look.q = e.target.value; list(); } }; box.onchange = e => { if ("k" in e.target.dataset) { look.tier = e.target.value; list(); } };
    box.onclick = e => {
      if (e.target === box) return box.close(); const b = e.target.closest("button"); if (!b) return; if ("x" in b.dataset) return box.close();
      const at = el("[data-list]").scrollTop, d = b.dataset; if (d.buy) { const why = buy(C, i, d.buy); el("[data-s]").textContent = why || thing(d.buy).name + " bought."; } else if (d.back) { sell(C, i, d.back); el("[data-s]").textContent = thing(d.back).name + " sold."; }
      save(); draw(); list(); el("[data-list]").scrollTop = at; const same = el(`[data-buy="${d.buy || d.back}"]`); if (same) same.focus();
    };
    list(); box.showModal();
  }

  /* ---- fighting ---- */
  function clear() { busy++; Play.stop(); A.replay(null); now = null; for (const id of ["cpfight", "cpend"]) { const el = document.getElementById(id); if (el) el.innerHTML = ""; } }
  function finish(res) {
    if (!now || now.told) return; now.told = 1; const f = now.f, was = C.level, r = settle(C, f, res); save(); draw();
    document.getElementById("cpend").innerHTML = `<section class="card stack"><h2>${r.won ? "You won: " + esc(f.name) : r.tie ? "Nobody won in 25 rounds" : "You lost: " + esc(f.name)}</h2>${r.won ? `<p><b>+${num(r.points)} points</b>${r.clean ? ", with a quarter extra because nobody went down" : ""}.${r.up ? ` <b>Everybody is now level ${C.level}.</b>` : f.level <= was && C.mode === "normal" && was < 20 ? " Pick a fight above your level to level up." : ""}</p>` : r.tie ? `<p>It does not count as a loss. Try again.</p>` : r.over ? "" : `<p>${C.flags === 1 ? "This is your last chance" : `You have ${C.flags} chances left`}. Buy gear, or try another way.</p>`}<div><button class="btn main" data-cp="on">${r.over ? "See how it went" : "Carry on"}</button></div></section>`;
  }
  function fight(f, hand) {
    clear(); const root = document.getElementById("cpfight"), me = busy; now = { f };
    try {
      const s = setup(C, f), sheets = s.sides.flat();
      root.innerHTML = `<section class="card stack"><div class="row between"><h2>${esc(f.name)}</h2>${hand ? "" : `<button class="btn tiny" data-cp="skip">Skip to the result</button>`}</div><div data-cr></div></section>`; const at = root.querySelector("[data-cr]");
      if (hand) Play.start({ root: at, setup: s, sheets, team: 0, seed: C.dice, done: finish, once: 1 });
      else { const res = Engine.fight(Engine.prepare(s), C.dice, { log: 1, why: 1 }), end = () => { if (me === busy) finish(res); }, r = Replay(at, res, s.map, sheets); at.addEventListener("fightend", end); root.skip = () => { r.stop(); r.go(r.length - 1); end(); document.getElementById("cpend").scrollIntoView({ block: "center" }); }; A.replay(r); r.play(); }
      root.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    } catch (e) { now = null; root.innerHTML = `<p class="note err">${esc(e.message)}</p>`; }
  }
  async function scout(f, b) {
    const me = busy, tell = t => { const el = [...document.querySelectorAll("[data-odds]")].find(x => x.dataset.odds === f.name); if (el) el.textContent = t; }; b.disabled = true; tell("Scouting...");
    try { const s = Score.summarise(await Runner.run(setup(C, f), 100, 1)); if (me === busy) tell(`With the computer playing, your party wins ${Math.round(s.win * 100)}% of 100 fights, in about ${Math.round(s.rounds)} rounds.`); } catch (e) { tell(e.message); }
    b.disabled = false;
  }
  function click(b) {
    const d = b.dataset, i = +d.i, k = d.cp, f = d.f && open(C).find(x => x.name === d.f);
    if (k === "mode") { clear(); S.at = d.v; C = S[d.v]; save(); document.querySelectorAll("[data-cp=mode]").forEach(x => x.setAttribute("aria-pressed", x === b)); draw(); }
    else if (k === "add") { const [cls, sub] = PARTY.find(p => !C.heroes.some(h => h.cls === p[0])) || PARTY[0]; C.heroes.push(Object.assign({ cls, sub: CLASSES[cls].subs[sub] ? sub : firstSub(cls), race: "", gear: [] }, C.on ? { green: 1 } : {})); save(); draw(); }
    else if (k === "drop") { refund(C.heroes.splice(i, 1)[0]); save(); draw(); }
    else if (k === "go") { C.on = 1; save(); draw(); document.getElementById("cphead").scrollIntoView(); }
    else if (k === "gear") openGear(i); else if (k === "arms") openArms(i); else if (k === "see") A.show(ref(C.heroes[i], C.level));
    else if (k === "flag") { if (C.points >= BANNER) { C.points -= BANNER; C.flags++; save(); draw(); } }
    else if (k === "new" && !b.dataset.sure) { b.dataset.sure = 1; b.textContent = "Really start over? Press again."; }
    else if (k === "new" || k === "again") { clear(); C = S[S.at] = fresh(S.at); save(); draw(); scrollTo(0, 0); }
    else if (k === "on") { clear(); document.getElementById("cphead").scrollIntoView(); }
    else if (k === "skip") document.getElementById("cpfight").skip();
    else if (f && k === "scout") scout(f, b); else if (f) fight(f, k === "play");
  }
  return { page, open, reward, settle, fresh, sound, buy, sell, buyWare, sellWare, owns, warePrice, setup, price, road, init: a => { A = a; Challenge.init(a); }, stop: () => { busy++; } };
})();
