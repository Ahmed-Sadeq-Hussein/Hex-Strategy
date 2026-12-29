/* Pages, setup and storage. Everything stays in this browser. */
(() => {
  "use strict";
  const $ = (s, r) => (r || document).querySelector(s), main = $("#main"), esc = Describe.esc, D = Describe;
  const load = (k, d) => { try { const v = JSON.parse(localStorage.getItem("elab-" + k)); return v == null ? d : v; } catch (e) { return d; } };
  const keep = (k, v) => { try { localStorage.setItem("elab-" + k, JSON.stringify(v)); } catch (e) { toast("This browser would not save that."); } };
  let toastT; function toast(t) { const el = $("#toast"); el.textContent = t; el.classList.add("on"); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove("on"), 2600); }
  const byId = new Map(MONSTERS.map(m => [m.id, m]));
  const usable = s => { try { return !Engine.checkSheet(s).length; } catch (e) { return false; } };
  Items.mine = Gear.valid(load("kits", []));
  let custom = load("custom", []).filter(usable);
  const saveCustom = s => { custom = custom.filter(c => c.id !== s.id).concat(s); keep("custom", custom); };
  const freshId = (base, except) => { let id = base, n = 2; while (id !== except && (byId.has(id) || custom.some(c => c.id === id))) id = base + "-" + n++; return id; };
  const quickCache = {};
  /* A ref is a creature id, or "quick:class:level" for a ready-made character. */
  function sheetOf(ref) {
    if (ref.startsWith("quick:")) { if (!quickCache[ref]) { const [, cls, lv, sub, race] = ref.split(":"), c = CLASSES[cls]; if (!c) return null; const o = Object.assign({ name: c.name, cls, level: +lv }, QUICK[cls]); if (c.subs[sub]) { o.sub = sub; o.name += " (" + c.subs[sub].name + ")"; } if (RACES[race]) o.race = race; quickCache[ref] = makeCharacter(o); if (sub) quickCache[ref].id = "pc-" + Importer.slug(ref); } return quickCache[ref]; }
    return custom.find(c => c.id === ref) || byId.get(ref) || null;
  }
  const QUICK = { barbarian: { race: "orc", bg: "soldier" }, bard: { race: "tiefling", bg: "performer" }, cleric: { race: "human", bg: "acolyte" }, druid: { race: "gnome", bg: "fieldmedic" }, fighter: { race: "dwarf", bg: "soldier" }, monk: { race: "human", bg: "criminal" }, paladin: { race: "dragonborn", bg: "noble" }, ranger: { race: "elf", bg: "poacher" }, rogue: { race: "halfling", bg: "criminal" }, sorcerer: { race: "dragonborn", bg: "performer" }, warlock: { race: "tiefling", bg: "noble" }, wizard: { race: "elf", bg: "sage" } };
  const four = l => ["fighter", "cleric", "rogue", "wizard"].map(c => ["quick:" + c + ":" + l, 1]);
  const PRESETS = [["Rats in the cellar", four(1), [["giant-rat", 5], ["swarm-of-rats", 1]], "tavern"], ["Goblin ambush", four(1), [["goblin", 6]], "forest"], ["Kobold warren", four(1), [["kobold", 10]], "cave"], ["Goblin boss's cave", four(2), [["goblin", 4], ["bugbear", 1]], "cave"], ["Wolves at dusk", four(2), [["wolf", 5]], "forest"], ["Restless crypt", four(2), [["skeleton", 5], ["zombie", 3]], "dungeon"],
    ["That chest is a mimic", four(2), [["mimic", 1]], "dungeon"], ["Ooze in the sewer", four(3), [["gelatinous-cube", 1], ["gray-ooze", 2]], "sewer"], ["Ghoul pack", four(3), [["ghoul", 5]], "dungeon"], ["Tavern brawl", four(2), [["bandit", 6], ["bandit-captain", 1]], "tavern"], ["Black pudding", four(5), [["black-pudding", 1], ["ochre-jelly", 1]], "sewer"], ["Young red dragon", four(7), [["young-red-dragon", 1]], "lava"],
    ["Orc war party", four(2), [["orc", 5]], "field"], ["Owlbear in the woods", four(2), [["owlbear", 1]], "forest"], ["Manticore at the bridge", four(4), [["manticore", 2]], "bridge"], ["Ogre toll", four(3), [["ogre", 3]], "bridge"], ["Werewolves by night", four(3), [["werewolf-hybrid-form", 2]], "forest"], ["Troll den", four(5), [["troll", 2]], "cave"], ["Medusa's halls", four(7), [["medusa", 1], ["gargoyle", 2]], "dungeon"], ["Wyvern hunt", four(6), [["wyvern", 2]], "field"],
    ["Hill giant raid", four(6), [["hill-giant", 3]], "field"], ["Hydra in the swamp", four(6), [["hydra", 1]], "sewer"], ["Fire giant forge", four(9), [["fire-giant", 2], ["hell-hound", 3]], "lava"], ["Vampire's court", four(9), [["vampire-vampire-form", 1], ["vampire-spawn", 3]], "dungeon"], ["Adult red dragon", four(12), [["adult-red-dragon", 1]], "lava"], ["The lich's sanctum", four(15), [["lich", 1], ["wraith", 4]], "dungeon"], ["Balor unleashed", four(14), [["balor", 1]], "lava"], ["Tarrasque", four(20), [["tarrasque", 1]], "field"],
    ["Rat piper's cellar", four(1), [["own-rat-piper", 1], ["own-plague-rat", 3]], "tavern"], ["Goblin war band", four(2), [["own-goblin-drummer", 1], ["own-goblin-firebug", 2], ["own-goblin-trapper", 2], ["goblin", 2]], "forest"], ["The webmother's larder", four(5), [["own-webmother", 1], ["own-cellar-spinner", 4]], "cave"], ["The cottage is hungry", four(7), [["own-cottage-mimic", 1], ["own-coin-mimic", 4]], "field"], ["Open graves", four(8), [["own-grave-knight", 1], ["own-bone-drummer", 1], ["skeleton", 6]], "dungeon"],
    ["The goblin king's court", four(3), [["own-goblin-king", 1], ["own-goblin-shieldbiter", 3], ["goblin", 3]], "cave"], ["Puddles in the drain", four(1), [["own-puddle-slime", 6], ["own-dire-rat", 1]], "sewer"], ["Duel at the manor", four(4), [["own-skeleton-duellist", 3], ["own-weeping-portrait", 1]], "dungeon"], ["The furniture bites", four(5), [["own-bookcase-mimic", 1], ["own-armour-mimic", 2]], "tavern"], ["Bridge troll", four(5), [["own-bridge-troll", 1]], "bridge"]];
  /* Fights with a story behind them. The people and places are made up for this app. */
  PRESETS.push(["Sharks at the reef", four(3), [["hunter-shark", 2], ["reef-shark", 3]], "reef"], ["Raid from the sea", four(4), [["sahuagin", 6], ["own-tide-priest", 1]], "shore"], ["Boarding party", four(4), [["own-pirate-captain", 1], ["own-pirate-harpooner", 2], ["own-pirate-cutthroat", 4]], "ship"], ["The lamp under the pier", four(6), [["own-lantern-angler", 2], ["own-reef-siren", 2]], "harbour"],
    ["Ghost ship", four(11), [["own-ghost-ship-captain", 2], ["own-drowned-sailor", 6]], "storm"], ["The kraken takes the ship", four(18), [["kraken", 1], ["giant-shark", 2]], "storm"], ["Dracolich in the graveyard", four(14), [["own-adult-dracolich", 1], ["wight", 4]], "graves"], ["Ancient dracolich", four(20), [["own-ancient-dracolich", 1], ["own-young-dracolich", 2]], "field"],
    ["The Many-Eyed Kingpin", four(12), [["own-many-eyed-kingpin", 1], ["own-kingpin-s-enforcer", 2], ["own-watching-eyelet", 4]], "den", "The city's crime lord never blinks, and you have walked into the throne room. Canals cut the floor into islands."],
    ["Vault heist: the Kingpin arrives", four(9), [["own-many-eyed-kingpin", 1], ["own-kingpin-s-enforcer", 3]], "vault", "You found the gold under the city first. In this ending, the crime lord comes to collect in person."],
    ["Vault heist: the Smiling Corsair", four(9), [["own-smiling-corsair", 1], ["own-corsair-duellist", 4]], "vault", "In this ending, a charming captain thanks you for opening the vault, and draws."],
    ["Vault heist: the devoted couple", four(9), [["own-lord-of-the-bargain", 1], ["own-lady-of-the-bargain", 1], ["own-masked-guest", 4]], "vault", "In this ending, two loving nobles need the gold to buy back what they promised to a devil."],
    ["Vault heist: the Twice-Born Wizard", four(10), [["own-twice-born-wizard", 1], ["own-wizard-s-echo", 3]], "vault", "In this ending, you beat the wizard last week. All four of them would like a word."],
    ["Vault heist: the keeper wakes", four(12), [["adult-gold-dragon", 1], ["own-vault-golem", 1]], "vault", "In this ending, nobody else shows up. The gold already had an owner."],
    ["The Unwritten King's last stand", four(20), [["own-unwritten-king", 1, ["ph-second", "lr-crypt"]]], "throne", "A lich who became a god by erasing every other name. The first time it falls, it gets up again."]);
  /* Two setups with the same shape: the encounter page and the sandbox. `st` is whichever is on screen. */
  const EMPTY = { light: "", surprise: 0, policy: ["all", "all"], plan: ["clever", "clever"], n: 300, rows: null, rules: {}, gap: 0, rounds: 25, spots: null, goal: "", goaln: 5 };
  const clean = s => { s = Object.assign({}, EMPTY, s); s.sides = [0, 1].map(t => (Array.isArray(s.sides && s.sides[t]) ? s.sides[t] : []).filter(e => Array.isArray(e) && typeof e[0] === "string" && sheetOf(e[0])).map(([r, n, b]) => [r, Math.max(1, Math.min(30, n | 0)), ...(Array.isArray(b) && b.some(Extras.buff) ? [b.filter(Extras.buff)] : [])])); return s; };
  const setups = { fight: clean(Object.assign({ sides: [four(1), [["goblin", 6]]], map: "forest" }, load("setup", {}))), sandbox: clean(Object.assign({ sides: [[["quick:druid:5:greatpack:", 1], ["owlbear", 1]], [["quick:barbarian:5:avalanche:", 1], ["troll", 1]]], map: "arena", n: 100 }, load("sandbox", {}))) };
  let st = setups.fight;
  const sand = () => st === setups.sandbox, save = () => keep(sand() ? "sandbox" : "setup", st);
  const mapNow = (s = st) => { const m = s.map === "custom" && s.rows ? { id: "custom", name: "Your map", rows: s.rows, light: "bright" } : MAPS.find(m => m.id === s.map) || MAPS[0]; return Object.assign({}, m, s.light ? { light: s.light } : {}); };
  const list = t => st.sides[t].flatMap(([r, n]) => Array(n).fill(sheetOf(r)));
  /* The same creatures with their starting buffs on: changed sheets, and effects to apply when the fight starts. */
  const dressed = (t, s = st) => s.sides[t].flatMap(([r, n, b]) => Array(n).fill(Extras.dress(sheetOf(r), b, s.rules)));
  const sideName = t => sand() ? ["the blue side", "the orange side"][t] : ["the party", "the enemies"][t];
  let results = {}, result = null, board = null, armed = null, replay = null, busy = false, page = "";
  const tok = (name, enemy) => `<span class="tok ${enemy ? "enemy" : ""}" aria-hidden="true">${esc(Board.initials(name))}</span>`;
  const sub = s => s.level ? `Level ${esc(s.level)} ${esc(s.race || "")} ${esc(s.cls || s.type)}` : `CR ${esc(D.crText(s.cr) || "?")} ${esc(s.size)} ${esc(s.type)}`;

  /* ---------- fight page ---------- */
  function teamCard(t) {
    const rows = st.sides[t].map(([r, n, bf], i) => { const s = sheetOf(r), on = Extras.dress(s, bf, st.rules), z = on.sheet, items = (z.worn || { list: [] }).list, no = on.unused; return `<div class="unit" data-unit="${t},${i}">${tok(s.name, t)}<div><button class="link" data-show="${esc(r)}">${esc(s.name)}</button><div class="dim small">${sub(s)}, AC ${esc(z.ac)}, ${esc(z.hp)} hp</div>${(bf || []).length ? `<div class="row chips">${bf.map(k => `<button class="chip on" data-unbuff="${t},${i},${k}" aria-label="Take ${esc(Extras.buff(k).name)} off ${esc(s.name)}" title="${esc(Extras.buff(k).text)}">${esc(Extras.buff(k).name)} &times;</button>`).join("")}</div>` : ""}${no.length ? `<details class="small"><summary>${items.length ? "Using " + items.length + " of " + (items.length + no.length) + " items" : "None of its items can be used"}</summary><p>${items.length ? "In use: " + esc(Items.words(items)) + ".<br>" : ""}Not used: ${no.map(([k, why]) => esc(Items.get(k).name + " (" + why + ")")).join(", ")}.</p></details>` : ""}<div class="row small"><button class="btn tiny" data-gear="${t},${i}" aria-label="Gear for ${esc(s.name)}">Gear</button>${!sand() && t ? `<select class="tinysel" data-boss="${t},${i}" aria-label="Boss trait for ${esc(s.name)}"><option value="">Boss trait</option>${["Boss phases", "Lairs"].map(g => `<optgroup label="${g}">${BUFFS.filter(b => b.group === g).map(b => `<option value="${b.id}">${esc(b.name)}</option>`).join("")}</optgroup>`).join("")}</select>` : ""}${sand() ? `${armed ? `<button class="btn tiny give" data-give="${t},${i}">Give ${esc(Extras.buff(armed).name)}</button>` : ""}${n > 1 ? `<button class="link small" data-split="${t},${i}">Split one off</button>` : ""}` : ""}</div></div><div class="count"><button data-n="${t},${i},-1" aria-label="One fewer ${esc(s.name)}">&minus;</button><b>${n}</b><button data-n="${t},${i},1" aria-label="One more ${esc(s.name)}">+</button></div></div>`; }).join("");
    return `<section class="card team stack ${t ? "enemy" : ""}"><div class="row between"><h2>${sand() ? ["Blue side", "Orange side"][t] : t ? "Enemies" : "Party"}</h2>${sand() ? (rows ? `<button class="link small" data-clear="${t}">Clear</button>` : "") : t ? "" : `<label class="row small" style="display:flex">Ready-made party <select data-party style="width:auto"><option value="">Pick a level</option>${Array.from({ length: 20 }, (_, i) => `<option>${i + 1}</option>`).join("")}</select></label>`}</div><div>${rows || `<p class="dim">Nobody here yet.</p>`}</div><div class="row"><button class="btn" data-pick="${t},pc">+ Playable character</button><button class="btn" data-pick="${t},monster">+ Creature</button></div>${sand() ? "" : `<div class="pick"><input data-find="${t}" placeholder="Or type a name" aria-label="Add to ${t ? "enemies" : "party"}" autocomplete="off"><div class="drop" hidden></div></div>`}</section>`;
  }
  const rulesCard = () => `<section class="card stack"><h2>House rules</h2><div class="rules">${Object.entries(Engine.RULES).map(([k, [n, t]]) => `<label class="check"><input type="checkbox" data-rule="${k}" ${st.rules[k] ? "checked" : ""}><span><b>${n}</b><span class="small dim">${t}</span></span></label>`).join("")}</div></section>`;
  const mapCard = () => `<section class="card stack"><div class="row between"><h2>Battlefield</h2><div class="row"><button class="btn tiny" data-a="genmap">Make a random map</button><button class="btn tiny" data-a="editmap">Draw your own</button></div></div><div class="maps" id="maps"></div><div id="mapgen"></div><div id="mapedit"></div>
        <div class="fields"><label>Light<select data-set="light"><option value="">As the map says</option><option value="bright">Bright</option><option value="dark">Dark</option><option value="sun">Full sunlight</option></select></label><label>Starting distance<select data-set="gap"><option value="0">Suits the map</option>${[15, 30, 60, 120, 200, 300, 450].map(g => `<option value="${g}">About ${g} feet</option>`).join("")}</select></label><label>Surprise<select data-set="surprise"><option value="0">Nobody</option><option value="1">${sand() ? "Blue" : "The party"} is surprised</option><option value="2">${sand() ? "Orange is" : "The enemies are"} surprised</option></select></label>
        ${[0, 1].map(t => `<label>How ${sand() ? ["blue", "orange"][t] : ["the party", "enemies"][t]} think${sand() ? "s" : t ? "" : "s"}<select data-plan="${t}">${Object.entries(Engine.PLANS).map(([k, p]) => `<option value="${k}">${p.name}</option>`).join("")}</select></label>`).join("")}<label>${sand() ? "Blue" : "Party"} powers<select data-pol="0"><option value="all">Use everything</option><option value="thrifty">Save a little</option><option value="careful">Hold back until hurt</option></select></label><label>${sand() ? "Orange" : "Enemy"} powers<select data-pol="1"><option value="all">Use everything</option><option value="thrifty">Save a little</option><option value="careful">Hold back until hurt</option></select></label><label>Stop after<select data-set="rounds"><option value="10">10 rounds</option><option value="25">25 rounds</option><option value="50">50 rounds</option><option value="100">100 rounds</option></select></label><label>Goal<select data-set="goal">${Object.entries(Goals.LIST).map(([k, g]) => `<option value="${k}">${g[0]}</option>`).join("")}</select></label><label id="goaln">Rounds for the goal<input type="number" min="2" max="30" data-set="goaln"></label><label>Fights to run<select data-set="n"><option value="100">100 (quick)</option><option value="300">300</option><option value="1000">1,000 (steady)</option></select></label></div><p class="small dim" id="goalnote"></p><p class="small dim" id="plannote"></p></section>`;
  const planNote = () => { const el = $("#plannote"); if (el) el.innerHTML = [...new Set(st.plan)].map(k => `<b>${Engine.PLANS[k].name}:</b> ${Engine.PLANS[k].text}`).join("<br>"); };
  const goalNote = () => { const el = $("#goalnote"); if (!el) return; el.innerHTML = st.goal ? `<b>${Goals.LIST[st.goal][0]}:</b> ${esc(Goals.LIST[st.goal][1])}` + (sand() ? " Blue plays the party's part." : "") : ""; $("#goaln").hidden = !Goals.TIMED[st.goal]; };
  function fill() { drawTeams(); drawMaps(); goalNote(); for (const k of ["light", "surprise", "n", "gap", "rounds", "goal", "goaln"]) $(`[data-set=${k}]`).value = String(st[k]); for (const k of [0, 1]) { $(`[data-pol="${k}"]`).value = st.policy[k]; $(`[data-plan="${k}"]`).value = st.plan[k]; } planNote(); if (result) showResults(); }
  function sandboxPage() {
    const groups = [...new Set(BUFFS.map(b => b.group))];
    main.innerHTML = `<div class="row between"><div class="stack" style="gap:6px"><h1>Sandbox</h1><p class="dim">Any creature or character against any other. Pick both sides, hand out buffs, bend the rules and watch.</p></div><div class="row"><button class="btn" data-a="surpriseme">Surprise me</button><button class="btn" data-a="swap">Swap sides</button><button class="btn" data-a="savescene">Save</button><button class="btn" data-a="share">Copy link</button></div></div><div id="scenes"></div>
      <div class="two" id="teams"></div>
      <section class="card stack tray"><div class="row between"><h2>Before the fight</h2><p class="dim small">Drag onto a name or a token, or press one and then press who gets it. Point at a kit to see what is inside.</p></div>${groups.map(g => `<div class="row"><span class="small dim traylab">${g}</span>${BUFFS.filter(b => b.group === g).map(b => `<button class="chip ${g === "Curses" ? "bad" : ""}" data-buff="${b.id}" aria-pressed="false" title="${esc(b.text)}">${esc(b.name)}</button>`).join("")}</div>`).join("")}<div class="row"><span class="small dim traylab">Kits</span><span class="row" id="traykits"></span></div><div class="row"><span class="small dim traylab">Items</span><input data-tray placeholder="Find an item" aria-label="Find an item" style="width:170px"><span class="row" id="trayitems"></span></div><p class="small dim" id="armed" role="status">Effects last the whole fight unless they say otherwise. The items are used during the fight, on the carrier's turn.</p></section>
      <section class="card stack"><div class="row between"><h2>Starting positions</h2><div class="row"><button class="btn tiny" data-a="wholemap" id="wholemap" hidden>Whole map</button><button class="btn tiny" data-a="unplace" id="unplace">Place them for me</button></div></div><div id="place"></div><p class="small dim">Drag a token to move it.</p></section>
      ${mapCard()}${rulesCard()}
      <div class="stack" id="go"><div class="row"><button class="btn main" data-a="one">Watch one fight</button><button class="btn main" data-a="run">Run the fights</button><span class="row playpick"><button class="btn" data-a="hand">Play it yourself</button><label class="row small" style="display:flex">as <select data-side style="width:auto"><option value="0">blue</option><option value="1">orange</option></select></label></span></div><div id="progress" role="status"></div></div><div class="stack" id="results" style="gap:24px"></div>`;
    armed = null; drawTray(); fill(); drawScenes();
  }
  /* Gear: item tokens on a row of the setup, as [id, how many]. Whole kits stay as they are. */
  const loose = b => (b || []).filter(k => k.startsWith("item:")).map(k => { const [, id, n] = k.split(":"); return [id, +n || 1]; });
  function openGear(t, i) {
    const e = st.sides[t][i], s = sheetOf(e[0]), rest = () => (e[2] || []).filter(k => !k.startsWith("item:"));
    Gear.open({ name: s.name, get: () => loose(e[2]), check: () => Extras.dress(s, e[2], st.rules).unused, set: l => { const b = rest().concat(l.map(([id, n]) => `item:${id}:${n}`)); if (b.length) e[2] = b; else e.length = 2; }, done: () => { drawTeams(); if (sand()) place(); } });
  }
  const POPULAR = ["healing", "greater-healing", "speed", "alchemist-fire", "web-bomb", "wand-fireballs", "wand-web", "flame-tongue", "cloak-protection", "rally-banner"];
  function drawTray() {
    const q = ($("[data-tray]") || { value: "" }).value.trim().toLowerCase(), l = q ? Items.LIST.filter(i => i.name.toLowerCase().includes(q)).slice(0, 16) : POPULAR.map(Items.get), chip = (id, n, x) => `<button class="chip" data-buff="${id}" aria-pressed="${armed === id}" title="${esc(x)}">${esc(n)}</button>`;
    $("#traykits").innerHTML = Items.mine.concat(Items.KITS).map(k => chip("kit:" + k.id, k.name, Items.words(k.items))).join(""); $("#trayitems").innerHTML = l.map(i => chip("item:" + i.id, i.name, i.text)).join("") || `<span class="small dim">No item by that name.</span>`;
  }
  let placeT; const place = () => { clearTimeout(placeT); placeT = setTimeout(placeNow, 30); };
  function placeNow() {
    const root = $("#place"); if (!root) return; board = null;
    if (!st.sides[0].length && !st.sides[1].length) { root.innerHTML = `<p class="dim">Add someone to either side first.</p>`; return; }
    if (list(0).length + list(1).length > 60) { root.innerHTML = `<p class="note err">Sixty creatures is the limit.</p>`; return; }
    const units = () => {
      const setup = Object.assign(raw(), { maxRounds: 0 }), dummy = byId.get("commoner") || byId.get("goblin"), empty = [0, 1].filter(t => !setup.sides[t].length); for (const t of empty) setup.sides[t] = [dummy];
      const f = Engine.fight(Engine.prepare(setup), 1, { log: 1 }), n0 = setup.sides[0].length, flat = st.sides.map(s => s.flatMap((e, i) => Array(e[1]).fill([i, e])));
      return f.units.map((u, i) => { const t = i < n0 ? 0 : 1, k = i - (t ? n0 : 0), e = flat[t][k]; return e && { name: u.name.replace(/ \([^)]*\)/g, ""), team: t, k, row: e[0], n: Engine.SIZES[setup.sides[t][k].size], x: f.log.first[i][0], y: f.log.first[i][1], buffs: (e[1][2] || []).map(b => Extras.buff(b).name).join(", ") }; }).filter(Boolean);
    };
    try {
      board = Placement(root, { map: mapNow(), units,
        move: (u, x, y, all) => { const spots = [[], []]; for (const v of all) spots[v.team][v.k] = v === u ? [x, y] : [v.x, v.y]; const old = st.spots; st.spots = spots; const now = units().find(v => v.team === u.team && v.k === u.k); if (now.x !== x || now.y !== y) { st.spots = old; toast(u.name + " does not fit there."); } save(); board.redraw(); },
        tap: u => { if (!armed) return false; give(u.team, u.row, armed); return true; }, drop: (u, id) => give(u.team, u.row, id) });
      $("#wholemap").hidden = !board.big; $("#wholemap").textContent = "Whole map";
    } catch (e) { root.innerHTML = `<p class="note err">${esc(e.message)}</p>`; }
  }
  function give(t, i, id) {
    const e = st.sides[t] && st.sides[t][i], b = Extras.buff(id); if (!e || !b) return;
    if (id.startsWith("item:")) { const [, k] = id.split(":"), old = loose(e[2]).find(x => x[0] === k), it = Items.get(k), n = old ? (it.slot === "potion" || it.slot === "gear" ? Math.min(20, old[1] + 1) : 1) : 1; e[2] = [...(e[2] || []).filter(x => !x.startsWith("item:" + k + ":") && x !== id), `item:${k}:${n}`]; }
    else e[2] = [...new Set([...(e[2] || []), id])]; arm(null); drawTeams(); toast(`${sheetOf(e[0]).name}${e[1] > 1 ? " (all " + e[1] + ")" : ""}: ${b.name}, ${b.text}.`);
  }
  function arm(id) { armed = id; document.querySelectorAll("[data-buff]").forEach(x => x.setAttribute("aria-pressed", x.dataset.buff === id)); const el = $("#armed"); if (el) el.textContent = id ? `${Extras.buff(id).name}: ${Extras.buff(id).text}. Now press who gets it.` : "Effects last the whole fight unless they say otherwise. The items are used during the fight, on the carrier's turn."; }
  const picker = (t, mode) => Picker.open({ mode, side: sideName(t), sheet: sheetOf, custom: () => custom, count: () => list(t).length, view: s => sheetView(s), add: (ref, n) => { add(t, ref, n); drawTeams(); } });
  /* A random but roughly even match, judged by XP. */
  function surpriseMe() {
    const any = a => a[Math.floor(Math.random() * a.length)], L = 1 + Math.floor(Math.random() * 12), cls = Object.keys(CLASSES).sort(() => Math.random() - 0.5).slice(0, 3 + Math.floor(Math.random() * 2));
    const party = cls.map(c => [`quick:${c}:${L}:${any(Object.keys(CLASSES[c].subs))}:`, 1]), want = Score.XP[L - 1][2] * party.length, pool = MONSTERS.filter(m => { const x = Score.xpOf(m); return x > 0 && x <= want * 1.05 && x >= want / 9; }), foes = []; let left = want;
    for (let k = 0; k < 3 && pool.length; k++) { const m = any(pool), n = Math.min(8, Math.floor(left / Score.xpOf(m))); if (n < 1) continue; const take = k < 1 && n > 2 ? Math.ceil(n / 2) : n; foes.push([m.id, take]); left -= take * Score.xpOf(m); }
    st.sides = Math.random() < 0.25 ? [party, party.map(() => [`quick:${any(Object.keys(CLASSES))}:${L}::`, 1])] : [party, foes.length ? foes : [["goblin", 6]]];
    st.map = any(MAPS).id; st.spots = null; results.sandbox = result = null; save(); sandboxPage(); toast(`Level ${L}. Good luck.`);
  }
  /* saved scenes and links */
  const scenes = () => load("scenes", []);
  function drawScenes() { const l = scenes(); $("#scenes").innerHTML = l.length ? `<div class="row"><span class="small dim">Saved</span>${l.map((x, i) => `<span class="chip"><button class="link small" data-scene="${i}">${esc(x.name)}</button> <button class="x" data-unscene="${i}" aria-label="Forget ${esc(x.name)}">&times;</button></span>`).join("")}</div>` : ""; }
  const title = () => [0, 1].map(t => st.sides[t].map(([r, n]) => (n > 1 ? n + " " : "") + sheetOf(r).name.replace(/ \(.*\)/, "")).slice(0, 2).join(", ") || "nobody").join(" vs ");
  const slim = () => { const o = JSON.parse(JSON.stringify(st)); if (o.map !== "custom") delete o.rows; for (const e of o.sides.flat()) if (e[2]) e[2] = [...new Set(e[2].flatMap(k => k.startsWith("kit:my-") ? Items.kit(k.slice(4)).items.map(([i, n]) => `item:${i}:${n}`) : [k]))]; return o; };
  function share() {
    if (st.sides.flat().some(([r]) => custom.some(c => c.id === r))) toast("Copied, but your own creatures cannot travel in a link. Download and send those separately."); else toast("Link copied.");
    const u = location.href.split("#")[0] + "#sandbox/" + btoa(unescape(encodeURIComponent(JSON.stringify(slim())))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=/g, "");
    (navigator.clipboard ? navigator.clipboard.writeText(u) : Promise.reject()).catch(() => prompt("Copy this link", u));
  }
  function readLink(code) {
    try {
      const o = JSON.parse(decodeURIComponent(escape(atob(code.replace(/-/g, "+").replace(/_/g, "/"))))), c = clean({ sides: o.sides }), pickOne = (v, l, d) => l.includes(v) ? v : d;
      c.rows = Array.isArray(o.rows) && o.rows.length >= 6 && o.rows.length <= 100 && o.rows.every(r => typeof r === "string" && r.length === o.rows[0].length && r.length >= 6 && r.length <= 100 && /^[.#~o^xsw+]+$/.test(r)) ? o.rows : null;
      c.map = o.map === "custom" && c.rows ? "custom" : MAPS.some(m => m.id === o.map) ? o.map : "field"; c.light = pickOne(o.light, ["", "bright", "dark", "sun"], ""); c.surprise = pickOne(o.surprise, [0, 1, 2], 0); c.n = pickOne(o.n, [100, 300, 1000], 100); c.rounds = pickOne(o.rounds, [10, 25, 50, 100], 25); c.goal = pickOne(o.goal, Object.keys(Goals.LIST), ""); c.goaln = Math.max(2, Math.min(30, o.goaln | 0 || 5)); c.gap = pickOne(o.gap, [0, 15, 30, 60, 120, 200, 300, 450], 0);
      c.policy = [0, 1].map(i => pickOne((o.policy || [])[i], ["all", "thrifty", "careful"], "all")); c.plan = [0, 1].map(i => pickOne((o.plan || [])[i], Object.keys(Engine.PLANS), "clever")); c.rules = Object.fromEntries(Object.keys(Engine.RULES).filter(k => (o.rules || {})[k]).map(k => [k, 1]));
      if (Array.isArray(o.spots) && o.spots.length === 2 && o.spots.every(a => Array.isArray(a) && a.every(p => p == null || Array.isArray(p) && p.length === 2 && p.every(Number.isInteger)))) c.spots = o.spots;
      setups.sandbox = c; keep("sandbox", c); results.sandbox = null; return true;
    } catch (e) { return false; }
  }
  function budget() { const b = Score.book(list(0), list(1)); return b ? `Official budget: <b>${b.label}</b> difficulty, ${b.xp.toLocaleString("en")} XP.` : st.sides[0].length && st.sides[1].length ? "No official budget for this mix (it needs a party with levels and enemies with XP)." : ""; }
  function fightPage() {
    main.innerHTML = `<div class="stack"><h1>How dangerous is this fight, really?</h1><p class="dim">Set up both sides. Hex Strategy plays the fight hundreds of times on a real grid, with every spell slot and trick available, and scores the result.</p><div class="row"><button class="btn main" data-a="show">Watch a fight</button><span class="dim">Nothing to set up. Or build your own below.</span></div></div>
      <div id="show"></div>
      <label style="max-width:360px">Start from an example<select data-preset><option value="">Choose an encounter</option>${[[1, 4], [5, 10], [11, 20]].map(([a, b]) => `<optgroup label="Party level ${a} to ${b}">${PRESETS.map((p, i) => [p, i, +p[1][0][0].split(":")[2]]).filter(x => !x[0][4] && x[2] >= a && x[2] <= b).sort((x, y) => x[2] - y[2]).map(([p, i, l]) => `<option value="${i}">${p[0]} (level ${l})</option>`).join("")}</optgroup>`).join("")}<optgroup label="Story fights">${PRESETS.map((p, i) => p[4] ? `<option value="${i}">${p[0]} (level ${p[1][0][0].split(":")[2]})</option>` : "").join("")}</optgroup></select></label><p id="blurb" class="dim" hidden></p>
      <div class="two" id="teams"></div>
      ${mapCard()}${rulesCard()}
      <div class="stack" id="go"><div class="row"><button class="btn main" data-a="run">Run the fights</button><span class="row playpick"><button class="btn" data-a="hand">Play it yourself</button><label class="row small" style="display:flex">as <select data-side style="width:auto"><option value="0">the party</option><option value="1">the enemies</option></select></label></span><span class="dim" id="budget"></span></div><div id="progress" role="status"></div></div><div class="stack" id="results" style="gap:24px"></div>`;
    fill();
  }
  /* The quick start: a close fight from the examples, playing within a click. It leaves the visitor's own setup alone. */
  const SHOW = ["Young red dragon", "Goblin war band", "Medusa's halls", "The webmother's larder", "Vampire's court", "Ghoul pack"]; let showing = -1;
  function show() {
    if (busy) return toast("Wait for the fights to finish first.");
    Play.stop(); if (replay) { replay.stop(); replay = null; } if ($("[data-r=play]")) $("#results").innerHTML = "";
    showing = (showing + 1) % SHOW.length; const p = PRESETS.find(x => x[0] === SHOW[showing]), sides = [p[1], p[2]].map(l => l.flatMap(([r, n]) => Array(n).fill(sheetOf(r)))), map = MAPS.find(m => m.id === p[3]);
    const setup = { map, sides, book: Extras.book(sides, id => byId.get(id)), policy: ["all", "all"], plan: ["clever", "clever"], maxRounds: 25 }, P = Engine.prepare(setup); let seed = 1, best = 9;
    for (let i = 1; i <= 10; i++) { const f = Engine.fight(P, i); if (f.winner !== 0 || f.rounds < 4 || f.rounds > 8) continue; const u = f.units.slice(0, sides[0].length), left = u.reduce((a, x) => a + Math.max(0, x.hp) / x.max, 0) / u.length; if (left < best) { best = left; seed = i; } }
    const foes = p[2].map(([r, n]) => (n > 1 ? n + " x " : "") + sheetOf(r).name).join(", ");
    $("#show").innerHTML = `<section class="card stack"><div class="row between"><div><h2>${esc(p[0])}</h2><p class="dim small"><b style="color:var(--partyInk)">Blue:</b> a level ${p[1][0][0].split(":")[2]} fighter, cleric, rogue and wizard. <b style="color:var(--enemyInk)">Orange:</b> ${esc(foes)}. The computer plays both sides.</p></div><div class="row"><button class="btn" data-a="show">Another fight</button><button class="btn" data-a="closeshow">Close</button></div></div><div data-r="show"></div><div class="row"><button class="btn main" data-a="showrun">How dangerous is this fight?</button><span class="dim small">Loads it below and runs it ${st.n} times.</span></div></section>`;
    replay = Replay($("[data-r=show]"), Engine.fight(P, seed, { log: 1, why: 1 }), map, sides.flat()); $("#show").scrollIntoView({ behavior: calm() ? "auto" : "smooth" }); replay.play();
  }
  function closeShow() { const el = $("#show"); if (el && el.innerHTML) { if (replay) { replay.stop(); replay = null; } el.innerHTML = ""; } }
  function usePreset(p) { const b = $("#blurb"); b.textContent = p[4] || ""; b.hidden = !p[4]; st.sides = JSON.parse(JSON.stringify([p[1], p[2]])); st.map = p[3]; st.light = ""; st.spots = null; $("[data-set=light]").value = ""; drawTeams(); drawMaps(); }
  function drawTeams() { $("#teams").innerHTML = teamCard(0) + teamCard(1); if (sand()) place(); else $("#budget").innerHTML = budget(); save(); }
  function drawMaps() {
    const all = st.rows ? MAPS.concat({ id: "custom", name: "Your map", text: "Drawn or made by you.", rows: st.rows }) : MAPS;
    $("#maps").innerHTML = all.map(m => `<button data-map="${m.id}" aria-pressed="${m.id === st.map}" title="${esc(m.text)}"><canvas></canvas><span>${esc(m.name)}<br><span class="small dim">${m.rows[0].length} x ${m.rows.length}</span></span></button>`).join("");
    $("#maps").querySelectorAll("canvas").forEach((c, i) => Board.thumb(c, all[i]));
  }
  let brush = "#";
  function mapEditor() {
    const box = $("#mapedit"); if (box.innerHTML) { box.innerHTML = ""; return; }
    st.rows = mapNow().rows.slice(); st.map = "custom"; save(); drawMaps();
    const B = { ".": "Floor", "#": "Wall", "~": "Difficult", o: "Cover", "^": "Fire", x: "Chasm", s: "Shallow water", w: "Deep water", "+": "Door" };
    box.innerHTML = `<div class="stack"><p class="dim small">Pick a brush, then drag on the map. It started as a copy of the map you had selected.</p><div class="row">${Object.entries(B).map(([k, n]) => `<button class="btn tiny" data-brush="${k}" aria-pressed="${k === brush}">${n}</button>`).join("")}</div><canvas style="width:100%;max-width:720px;border-radius:8px;touch-action:none;cursor:crosshair"></canvas></div>`;
    const c = $("canvas", box), w = st.rows[0].length, h = st.rows.length, Z = Math.min(32, Math.floor(1600 / Math.max(w, h))); c.width = w * Z; c.height = h * Z;
    const draw = () => Board.ground(c, { rows: st.rows }, Z); draw();
    const paint = e => { const r = c.getBoundingClientRect(), x = Math.floor((e.clientX - r.left) / r.width * w), y = Math.floor((e.clientY - r.top) / r.height * h); if (x < 0 || y < 0 || x >= w || y >= h) return; st.rows[y] = st.rows[y].slice(0, x) + brush + st.rows[y].slice(x + 1); draw(); };
    c.onpointerdown = e => { c.setPointerCapture(e.pointerId); paint(e); c.onpointermove = paint; }; c.onpointerup = () => { c.onpointermove = null; save(); drawMaps(); if (sand()) place(); };
  }
  let gen = { style: "wilds", w: 40, h: 28, seed: 1 };
  function mapGen() {
    const box = $("#mapgen"); if (box.innerHTML) { box.innerHTML = ""; return; }
    box.innerHTML = `<div class="stack"><div class="fields"><label>Kind<select data-gen="style">${opts(Object.entries(MapMaker.STYLES), gen.style)}</select></label><label>Width in squares<input type="number" data-gen="w" min="20" max="100" value="${gen.w}"></label><label>Height in squares<input type="number" data-gen="h" min="16" max="100" value="${gen.h}"></label></div><div><button class="btn" data-a="roll">Make one</button></div><p class="small dim">Press again for a different one. It becomes "Your map".</p></div>`;
  }
  function rollMap() { gen.seed = 1 + Math.floor(Math.random() * 1e6); st.rows = MapMaker.make(gen.style, gen.w, gen.h, gen.seed); st.map = "custom"; st.spots = null; save(); drawMaps(); if (sand()) place(); }
  function suggest(input) {
    const box = input.nextElementSibling, q = input.value.trim().toLowerCase(), t = +input.dataset.find;
    const quick = Object.keys(CLASSES).flatMap(c => [1, 3, 5, 8, 11, 15, 20].map(l => ({ id: `quick:${c}:${l}`, name: CLASSES[c].name + " level " + l, info: "ready-made" })));
    const mine = custom.map(s => ({ id: s.id, name: s.name, info: "yours, " + (s.level ? "level " + s.level : "CR " + (D.crText(s.cr) || "?")) })), beasts = MONSTERS.map(s => ({ id: s.id, name: s.name, info: "CR " + D.crText(s.cr) + (s.src ? ", " + Picker.bookName(s) : "") }));
    const all = t ? mine.concat(beasts, quick) : mine.concat(quick, beasts), hit = all.filter(x => x.name.toLowerCase().includes(q)).sort((a, b) => q ? (b.name.toLowerCase().startsWith(q) - a.name.toLowerCase().startsWith(q)) : 0).slice(0, 40);
    box.innerHTML = hit.map(x => `<button data-add="${t},${esc(x.id)}"><span>${esc(x.name)}</span><span class="dim small">${esc(x.info)}</span></button>`).join("") || `<p class="dim" style="padding:10px">Nothing by that name.</p>`; box.hidden = false;
  }
  function add(t, ref, n) { const e = st.sides[t].find(x => x[0] === ref && !(x[2] || []).length); if (e) e[1] = Math.min(30, e[1] + (n || 1)); else st.sides[t].push([ref, n || 1]); st.spots = null; save(); }

  /* A setup for the engine, from the page's own settings or from a changed copy of them. */
  const build = (s, isSand, o) => { const d = [0, 1].map(t => dressed(t, s)), sides = d.map(x => x.map(y => y.sheet)); return Goals.apply(Object.assign({ map: mapNow(s), sides, start: d.map(x => x.map(y => y.start)), book: Extras.book(sides, id => byId.get(id)), surprise: +s.surprise, policy: s.policy, plan: s.plan, maxRounds: +s.rounds, rules: s.rules, gap: +s.gap || 0, spots: s.spots, ...(isSand ? { names: ["Blue", "Orange"] } : {}) }, o), s.goal, +s.goaln); };
  const raw = o => build(st, sand(), o);
  const ready = () => !st.sides[0].length || !st.sides[1].length ? "Both sides need at least one creature." : list(0).length + list(1).length > 60 ? "Sixty creatures is the limit." : "";
  /* Take a side yourself. */
  function playIt() {
    if (busy) return; const no = ready(); if (no) return toast(no); const team = +$("[data-side]").value; closeShow();
    if (replay) { replay.stop(); replay = null; } results[page] = result = null;
    try {
      const setup = raw(); $("#progress").innerHTML = ""; $("#results").innerHTML = `<section class="card stack"><div class="row between"><h2>You are playing ${sideName(team)}</h2><span class="small dim">Arrow keys and Enter also work on the map</span></div><div data-r="play"></div></section>`;
      Play.start({ root: $("[data-r=play]"), setup, sheets: setup.sides.flat(), team, seed: 1 + Math.floor(Math.random() * 1e9) }); $("#results").scrollIntoView({ behavior: calm() ? "auto" : "smooth" });
    } catch (e) { $("#progress").innerHTML = `<p class="note err">${esc(e.message)}</p>`; }
  }
  /* One fight, straight to the replay. */
  function one() {
    if (busy) return; const no = ready(); if (no) return toast(no); Play.stop();
    try {
      const setup = raw(), f = Engine.fight(Engine.prepare(setup), 1 + Math.floor(Math.random() * 1e9), { log: 1, why: 1 }), left = f.units.filter(u => u.team === f.winner && !u.dead && u.hp > 0).length; results.sandbox = result = null; if (replay) replay.stop();
      $("#progress").innerHTML = ""; $("#results").innerHTML = `<section class="card stack"><div class="row between"><h2>One fight</h2><div class="row"><button class="btn" data-a="one">Another one</button></div></div><details><summary>Who wins this one?</summary><p>${f.winner < 0 ? "Nobody" : f.winner ? "Orange" : "Blue"}, after ${f.rounds} round${f.rounds === 1 ? "" : "s"}${f.winner < 0 ? "" : `, with ${left} still standing`}.</p></details><div data-r="replay"></div></section>`;
      replay = Replay($("[data-r=replay]"), f, setup.map, setup.sides.flat()); $("#results").scrollIntoView({ behavior: calm() ? "auto" : "smooth" }); replay.play();
    } catch (e) { $("#progress").innerHTML = `<p class="note err">${esc(e.message)}</p>`; }
  }
  const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  const KINDS = [["noAoe", "aoe", "area attacks"], ["noBuff", "buff", "buffs"], ["noControl", "control", "control effects"], ["noHeal", "heal", "healing"], ["noSummon", "summon", "summoning"]];
  const sheetTags = (s, setup) => Engine.compile(Engine.houseRules(Object.assign({}, s, { abilities: s.abilities }), setup.rules)).abilities;
  let runId = 0;
  async function run() {
    if (busy) return;
    const total = list(0).length + list(1).length;
    if (!st.sides[0].length || !st.sides[1].length) return toast("Both sides need at least one creature.");
    if (total > 60) return toast("Sixty creatures is the limit."); const where = page; Play.stop(); closeShow();
    busy = true; const me = ++runId, btn = $("[data-a=run]"), pr = $("#progress"), n = +st.n, setup = raw(), from = JSON.parse(JSON.stringify(st)), sheets = setup.sides.flat(), isSand = sand(); btn.disabled = true; btn.textContent = "Fighting...";
    try {
      Engine.fight(Engine.prepare(setup), 1, {});                          // fails early if somebody does not fit on the map
      const fights = await Runner.run(setup, n, 1, p => { if (pr.isConnected) pr.innerHTML = `<div class="bar"><i style="width:${Math.round(p * 100)}%"></i></div>`; });
      const res = results[where] = { s: Score.summarise(fights), setup, from, sheets, sand: isSand, book: isSand || Object.values(setup.rules).some(Boolean) ? null : Score.book(setup.sides[0].filter(x => x.role !== "vip"), setup.sides[1]), abl: null, sweep: null, me, rust: fights.rust === fights.length };
      if (page === where) { result = res; showResults(); $("#results").scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); }
      busy = false; if (btn.isConnected) { btn.disabled = false; btn.textContent = "Run the fights"; pr.innerHTML = ""; }
      // Then the "without it" versions, with fewer fights each.
      const abl = [], k = Math.max(60, Math.round(n / 3));
      for (const t of [0, 1]) {
        const has = tag => setup.sides[t].some(s => sheetTags(s, setup).some(a => a.tag === tag && a.id !== "potion"));
        for (const [flag, tag, name] of KINDS) if (has(tag)) abl.push([t, flag, name]);
        if (setup.sides[t].some(s => sheetTags(s, setup).some(a => a.daily) || (s.traits || {}).smite)) abl.push([t, "noDaily", "limited-use abilities"]);
      }
      const out = await Promise.all(abl.map(async ([t, flag, name]) => { const ab = [{}, {}]; ab[t][flag] = 1; const f = await Runner.run(Object.assign({}, setup, { ablate: ab }), k, 1); return { team: t, name: (isSand ? ["Blue", "Orange"] : ["Party", "Enemies"])[t] + " without " + name, s: Score.summarise(f) }; }));
      res.abl = out; if (result === res && page === where && $("[data-r=abl]")) { $("[data-r=abl]").innerHTML = Results.ablation(out, res.s); $("[data-r=advice]").innerHTML = Results.advice(res.s, res.book, out, res.sheets); }
    } catch (e) { busy = false; if (btn.isConnected) { btn.disabled = false; btn.textContent = "Run the fights"; pr.innerHTML = `<p class="note err">${esc(e.message)}</p>`; } }
  }
  function showResults() { Play.stop(); const r = $("#results"); r.innerHTML = Results.html(result); Results.wire(r, result.s); watch("typical", true); }
  function watch(k, quiet) {
    if (replay) replay.stop();
    const f = Engine.fight(Engine.prepare(result.setup), result.s.watch[k], { log: 1, why: 1 });
    document.querySelectorAll("[data-watch]").forEach(b => b.setAttribute("aria-pressed", b.dataset.watch === k));
    replay = Replay($("[data-r=replay]"), f, result.setup.map, result.sheets); if (!quiet) replay.play();
  }
  /* Changes picked under "Tip the scales" go into the setup on screen, and the old result is kept to compare with. */
  TipPanel.start({ current: () => result, build, sheet: sheetOf, toast, apply: (r, deals) => {
    if (busy) return toast("Wait for the fights to finish first.");
    const same = st.sides.every((l, t) => l.length === r.from.sides[t].length && l.every((e, i) => e[0] === r.from.sides[t][i][0])), c = TipPanel.change(same ? st : r.from, deals);   // keep edits made since the run when the line-up is the same
    st.sides = c.sides; if (!c.spots) st.spots = null; Compare.set(r); drawTeams(); toast("Added to the fight. The old result is kept as A."); run(); } });
  /* The same fight with one side following each battle plan in turn. */
  async function planRun(btn) {
    const res = result, t = +btn.dataset.side, box = $("[data-r=plans]"), n = 200, names = Object.keys(Engine.PLANS).filter(k => k !== "ahead" && k !== "basic"); box.innerHTML = `<p class="dim">Trying ${names.length} plans, ${n} fights each...</p>`;
    try {
      const rows = await Promise.all(names.map(async k => { const plan = (res.setup.plan || ["clever", "clever"]).slice(); plan[t] = k; return { k, s: Score.summarise(await Runner.run(Object.assign({}, res.setup, { plan }), n, 5001)) }; }));
      res.plans = { side: t, rows }; if (result === res && $("[data-r=plans]")) $("[data-r=plans]").innerHTML = Results.plans(res.plans);
    } catch (e) { toast(e.message); if (box.isConnected) box.innerHTML = Results.planButtons(); }
  }
  async function sweepRun(btn) {
    const res = result, E = res.setup.sides[1], c = {}; E.forEach(s => { if (!s.role) c[s.id] = (c[s.id] || 0) + 1; }); if (!Object.keys(c).length) return toast("Only the chanting creature is here, so there is nothing to count.");
    const id = Object.keys(c).sort((a, b) => c[b] - c[a])[0], one = E.find(s => s.id === id), rest = E.filter(s => s.id !== id), top = Math.min(12, Math.max(6, c[id] * 2)), ks = Array.from({ length: top }, (_, i) => i + 1);
    btn.disabled = true; btn.textContent = "Testing...";
    try {
      const pts = await Promise.all(ks.map(async k => { try { const s = Score.summarise(await Runner.run(Object.assign({}, res.setup, { sides: [res.setup.sides[0], rest.concat(Array(k).fill(one))], spots: null, start: [res.setup.start[0], E.map((s, i) => [s, res.setup.start[1][i]]).filter(x => x[0].id !== id).map(x => x[1]).concat(Array(k).fill(res.setup.start[1][E.findIndex(s => s.id === id)]))] }), 60, 1)); return { k, danger: s.danger, win: s.win }; } catch (e) { return null; } }));
      res.sweep = { name: one.name, now: c[id], points: pts.filter(Boolean) };
      if (result === res && $("[data-r=sweep]")) { const t = res.sweep.points.filter(p => p.danger >= 20 && p.danger < 45); $("[data-r=sweep]").innerHTML = Results.sweep(res.sweep) + `<p>${t.length ? `For a tense but winnable fight, use <b>${t.length > 1 ? t[0].k + " to " + t[t.length - 1].k : t[0].k}</b>.` : "None of these numbers gives a tense but winnable fight."} <span class="dim">60 fights for each bar.</span></p>`; }
    } catch (e) { btn.disabled = false; btn.textContent = "Test the numbers"; toast(e.message); }
  }

  /* ---------- sheets ---------- */
  function sheetView(s, tools) {
    const def = [["Resists", s.res], ["Immune to", s.imm], ["Vulnerable to", s.vuln], ["Cannot be", s.ci]].filter(x => x[1] && x[1].length).map(([k, v]) => `<p class="small"><b>${k}</b> ${esc(v.map(q => q === "nonmagical" ? "nonmagical weapons" : q).join(", "))}</p>`).join("");
    const sees = [s.dark ? `darkvision ${s.dark} ft.` : "", s.blind ? `blindsight ${s.blind} ft.` : ""].filter(Boolean).join(", "), tr = D.traits(s), slots = Object.entries(s.pools || {}).filter(([k, v]) => k.startsWith("slot") && v).map(([k, v]) => `${v} x level ${k.slice(4)}`).join(", ");
    return `<div class="stack"><div><h2>${esc(s.name)}</h2><p class="dim">${sub(s)}${s.sub ? ", " + esc(s.sub) : ""}</p></div>
      <div class="tiles" style="grid-template-columns:repeat(3,1fr)"><div><div class="num">${esc(s.ac)}</div><span>Armour Class</span></div><div><div class="num">${esc(s.hp)}</div><span>hit points</span></div><div><div class="num">${esc(s.fly || s.speed)}</div><span>${s.fly ? "feet, flying" : "feet a turn"}${s.swim ? ", swims " + s.swim : ""}</span></div></div>
      <div class="stats">${Engine.ABIL.map(k => { const m = Engine.mod(s.abil[k]), sv = s.saves && s.saves[k]; return `<div><span>${k.toUpperCase()}</span><b>${esc(s.abil[k])}</b><span>${m >= 0 ? "+" : ""}${m}${sv != null && sv !== m ? `, save ${sv >= 0 ? "+" : ""}${esc(sv)}` : ""}</span></div>`; }).join("")}</div>${def}${sees ? `<p class="small"><b>Sees</b> ${esc(sees)}</p>` : ""}${tr.length ? `<p class="small"><b>Traits</b> ${esc(tr.join("; "))}</p>` : ""}${s.features ? `<details><summary>Where it comes from</summary><ul>${s.features.map(f => `<li class="small">${esc(f)}</li>`).join("")}</ul></details>` : ""}${slots ? `<p class="small"><b>Spell slots</b> ${esc(slots)}</p>` : ""}
      <dl>${s.abilities.filter(a => !a.passive && !/-again$/.test(a.id)).map(a => { const d = D.ability(a, s); return `<div><dt class="row">${esc(a.name)} ${d.tags.map(t => `<span class="tag">${esc(t)}</span>`).join(" ")}${tools && tools.del ? `<button class="link small" data-del="${esc(a.id)}">Remove</button>` : ""}</dt><dd>${esc(d.text)}</dd></div>`; }).join("")}</dl>
      ${s.notes && s.notes.length ? `<p class="note"><b>Not simulated:</b> ${esc(s.notes.join("; "))}</p>` : ""}</div>`;
  }
  let sel = "goblin", filt = { q: "", cr: "iconic", type: "", book: "2014" };
  const CRS = { iconic: ["Campaign classics", null], low: ["CR 0 to 1", c => c <= 1], mid: ["CR 2 to 4", c => c >= 2 && c <= 4], high: ["CR 5 to 10", c => c >= 5 && c <= 10], top: ["CR 11 and up", c => c >= 11], mine: ["Yours", null], all: ["All", () => true] };
  const ICONIC = "giant-rat swarm-of-rats kobold goblin skeleton zombie wolf bandit cultist orc hobgoblin gnoll lizardfolk bugbear stirge giant-spider dire-wolf cockatrice rust-monster gray-ooze ochre-jelly gelatinous-cube black-pudding mimic ghoul ghast specter shadow harpy ogre gargoyle owlbear minotaur manticore basilisk hell-hound werewolf-hybrid-form mummy wight wraith ghost doppelganger griffon green-hag night-hag bandit-captain cult-fanatic knight veteran gladiator mage archmage assassin troll ettin medusa chimera hydra wyvern roper bulette gorgon shambling-mound oni drider hill-giant stone-giant frost-giant fire-giant cloud-giant storm-giant fire-elemental water-elemental earth-elemental air-elemental invisible-stalker flesh-golem stone-golem iron-golem treant behir remorhaz purple-worm vampire-spawn vampire-vampire-form mummy-lord rakshasa lich vrock glabrezu marilith balor erinyes horned-devil pit-fiend red-dragon-wyrmling young-white-dragon young-black-dragon young-green-dragon young-blue-dragon young-red-dragon adult-white-dragon adult-black-dragon adult-green-dragon adult-blue-dragon adult-red-dragon ancient-red-dragon aboleth kraken tarrasque".split(" ").sort((a, b) => (byId.get(a) || {}).cr - (byId.get(b) || {}).cr);
  function creaturesPage() {
    main.innerHTML = `<div class="row between"><div class="stack" style="gap:6px"><h1>Creatures</h1><p class="dim">${MONSTERS.length} creatures: ${MONSTERS.filter(m => m.src !== "own").length} from three free rule sets, where many appear more than once with different numbers, and ${MONSTERS.filter(m => m.src === "own").length} originals written for this app.</p></div><button class="btn main" data-a="paste">Paste a sheet</button></div><div id="paste"></div><div class="side"><section class="card stack"><input data-q placeholder="Search by name" aria-label="Search creatures" value="${esc(filt.q)}"><label>Rule set<select data-book>${opts([["", "All rule sets"], ["2014", "2014 rules"], ["2024", "2024 rules"], ["bf", "Black Flag"], ["own", "Original"]], filt.book)}</select></label><div class="row" id="crs"></div><div class="list" id="list"></div></section><section class="card" id="sheet"></section></div>`;
    drawList(); drawSheet();
  }
  const inBook = m => !filt.book || Picker.bookOf(m) === filt.book;
  function drawList() {
    $("#crs").innerHTML = Object.entries(CRS).map(([k, v]) => `<button class="btn tiny" data-cr="${k}" aria-pressed="${k === filt.cr}">${v[0]}</button>`).join("");
    const base = filt.cr === "mine" ? custom : filt.cr === "iconic" ? ICONIC.map(i => byId.get(i)).filter(Boolean) : MONSTERS.filter(m => inBook(m) && (filt.q ? true : CRS[filt.cr][1](m.cr))), q = filt.q.toLowerCase(), l = (q && filt.cr !== "mine" ? custom.concat(MONSTERS.filter(inBook)) : base).filter(m => m.name.toLowerCase().includes(q));
    $("#list").innerHTML = l.slice(0, 300).map(m => `<button data-sel="${esc(m.id)}" aria-pressed="${m.id === sel}"><span><b>${esc(m.name)}</b> <span class="dim small">${esc(m.size)} ${esc(m.type)}${m.src ? ", " + Picker.bookName(m) : ""}</span></span><span class="small dim">${esc(m.hp)} hp</span><span class="small">${m.level ? "Level " + esc(m.level) : "CR " + esc(D.crText(m.cr) || "?")}</span></button>`).join("") || `<p class="dim" style="padding:14px 0">${filt.cr === "mine" && !q ? "Nothing here yet. Paste a sheet, copy a creature or create a character." : "No creature by that name."}</p>`;
  }
  const isMine = s => custom.some(c => c.id === s.id);
  function drawSheet() {
    const s = sheetOf(sel) || byId.get("goblin"), mine = isMine(s);
    $("#sheet").innerHTML = `<div class="stack"><div class="row"><button class="btn" data-to="0">Add to party</button><button class="btn" data-to="1">Add to enemies</button><button class="btn" data-tosand="0">Sandbox: blue</button><button class="btn" data-tosand="1">Sandbox: orange</button>${mine ? `<button class="btn" data-a="exp">Download</button><button class="btn" data-a="delsheet">Delete</button>` : `<button class="btn" data-a="copy">Make an editable copy</button>`}</div>${sheetView(s, mine ? { del: 1 } : null)}${mine ? editor(s) : ""}</div>`;
  }
  const opts = (o, v) => o.map(x => { const [k, n] = Array.isArray(x) ? x : [x, x[0].toUpperCase() + x.slice(1)]; return `<option value="${esc(k)}"${k === v ? " selected" : ""}>${esc(n)}</option>`; }).join("");
  const DT = "acid bludgeoning cold fire force lightning necrotic piercing poison psychic radiant slashing thunder".split(" ");
  function editor(s) {
    return `<hr style="border:0;border-top:1px solid var(--line);width:100%"><form data-form="basics" class="stack"><h3>Change the basics</h3><div class="fields"><label>Name<input name="name" value="${esc(s.name)}" maxlength="50" required></label><label>Armour Class<input name="ac" type="number" min="1" max="40" value="${esc(s.ac)}" required></label><label>Hit points<input name="hp" type="number" min="1" max="2000" value="${esc(s.hp)}" required></label><label>Speed<input name="speed" type="number" min="0" max="200" step="5" value="${esc(s.speed)}" required></label><label>Fly speed<input name="fly" type="number" min="0" max="200" step="5" value="${esc(s.fly || 0)}"></label><label>Size<select name="size">${opts(Object.keys(Engine.SIZES), s.size)}</select></label></div>
      <div class="fields">${[["res", "Resists"], ["imm", "Immune to"], ["vuln", "Vulnerable to"], ["ci", "Cannot be"]].map(([k, n]) => `<label>${n}<input name="${k}" value="${esc((s[k] || []).join(", "))}" placeholder="${k === "ci" ? "poisoned, prone" : "fire, nonmagical"}"></label>`).join("")}</div><div><button class="btn">Save changes</button></div></form>
      <form data-form="ability" class="stack"><h3>Add an ability</h3><div class="fields"><label>Name<input name="name" required maxlength="40" placeholder="Ice Breath"></label><label>What it does<select name="kind">${opts([["attack", "Attack roll"], ["save", "Saving throw"], ["heal", "Heals"], ["buff", "Helps allies"], ["react", "Reaction"]])}</select></label><label>Reaction happens<select name="when">${opts([["missed", "When missed in melee: strike back"], ["parry", "When hit in melee: +2 AC"], ["soak", "When hit: less damage (uses dice)"], ["rebuke", "When hurt: hurt them back (uses dice and save)"], ["slip", "When hurt: teleport away (uses range)"], ["ward", "When an ally is attacked: disadvantage (uses range)"], ["guard", "When an ally is hit: take half (uses range)"], ["avenge", "When an ally is hit: strike the attacker"], ["enter", "When an enemy steps close: strike"], ["breaker", "When a spell is cast close by: strike"]])}</select></label><label>Costs<select name="cost">${opts([["action", "Action"], ["bonus", "Bonus action"]])}</select></label><label>To hit, or save DC<input name="num" type="number" min="0" max="30" value="13"></label><label>Save<select name="stat">${opts(Object.entries(D.STAT), "dex")}</select></label><label>Range in feet<input name="range" type="number" min="5" max="600" step="5" value="30"></label>
      <label>Damage or healing dice<input name="dice" placeholder="4d6+2"></label><label>Damage type<select name="dtype">${opts(DT, "fire")}</select></label><label>Area<select name="shape">${opts([["", "None"], ["cone", "Cone"], ["line", "Line"], ["sphere", "Radius around a point"], ["cube", "Cube"], ["aura", "Everyone around it"]])}</select></label><label>Area size in feet<input name="size" type="number" min="5" max="120" step="5" value="15"></label><label>Condition<select name="cond">${opts([["", "None"], ...["blinded", "frightened", "paralyzed", "poisoned", "prone", "restrained", "stunned"].map(c => [c, c[0].toUpperCase() + c.slice(1)])])}</select></label><label>Buff<select name="buff">${opts([["ac", "+2 AC"], ["bless", "+1d4 to hit and saves"], ["adv", "Advantage on attacks"], ["resist", "Resists weapons"], ["haste", "One extra attack"], ["temp", "Temporary hit points (uses dice)"]])}</select></label><label>Limit<select name="limit">${opts([["", "No limit"], ["r5", "Recharges on 5-6"], ["r6", "Recharges on 6"], ["1", "Once a fight"], ["2", "Twice"], ["3", "Three times"]])}</select></label></div>
      <div class="row"><label class="check"><input type="checkbox" name="half" checked>Half damage on a save</label><label class="check"><input type="checkbox" name="safe">Area spares allies</label><label class="check"><input type="checkbox" name="conc">Needs concentration</label><label class="check"><input type="checkbox" name="magic">Magical</label></div><div><button class="btn">Add ability</button></div></form>`;
  }
  function buildAbility(f, s) {
    const v = k => (f.get(k) || "").trim(), kind = v("kind"), a = { id: Importer.slug(v("name")) || "ability", name: v("name"), cost: v("cost"), range: Math.max(5, +v("range") || 5) }, dc = v("dice");
    let n = 2, id = a.id; while (s.abilities.some(x => x.id === a.id)) a.id = id + "-" + n++;
    if (dc) Engine.dice(dc);
    const cond = v("cond"), dur = cond ? { name: cond[0].toUpperCase() + cond.slice(1), conds: [cond], ...(cond === "prone" ? { until: "stand", rounds: 99 } : { saveEnds: 1 }) } : null, L = v("limit"), num = +v("num");
    if (L) a.use = L[0] === "r" ? { recharge: +L[1] } : { per: +L };
    if (f.get("magic")) a.magical = true;
    if (kind === "attack") { if (!dc) throw new Error("An attack needs damage dice."); a.attack = num; a.weapon = true; a.melee = a.range <= 15; a.dmg = [[dc, v("dtype")]]; if (dur) a.rider = { save: { stat: v("stat"), dc: 8 + (s.prof || 2) + 2 }, status: dur }; }
    if (kind === "save") {
      if (!dc && !cond) throw new Error("Give it damage dice, a condition, or both.");
      a.save = { stat: v("stat"), dc: num }; if (dc) { a.dmg = [[dc, v("dtype")]]; if (f.get("half")) a.save.half = true; } if (dur) a.status = dur; if (f.get("conc") && dur) a.conc = 1;
      if (v("shape")) { a.area = { shape: v("shape"), size: +v("size") || 15 }; if (/cone|line|aura/.test(v("shape"))) { a.area.self = 1; a.range = 0; } if (f.get("safe")) a.area.selective = 1; }
    }
    if (kind === "react") { const w = v("when"); a.cost = "reaction"; if (w === "parry") { a.special = "parry"; a.bonus = 2; a.range = 5; } else a.when = w; if (/missed|avenge|enter|breaker|soak/.test(w)) a.range = 5; if (/soak|rebuke/.test(w) && !dc) throw new Error("That reaction needs dice."); if (w === "soak") a.die = dc; if (w === "rebuke") { a.dmg = [[dc, v("dtype")]]; a.save = { stat: v("stat"), dc: num, half: !!f.get("half") }; } if (w === "slip") a.teleport = a.range; if (w === "guard") a.take = 1; if (L[0] === "r") delete a.use; }
    if (kind === "heal") { if (!dc) throw new Error("Healing needs dice."); a.side = "ally"; a.heal = dc; }
    if (kind === "buff") { const b = v("buff"); a.side = "ally"; a.targets = 3; if (b === "temp" && !dc) throw new Error("Temporary hit points need dice."); a.status = { name: a.name, ...(b === "temp" ? { temp: dc } : { mods: { ac: { ac: 2 }, bless: { atkDice: "1d4", saveDice: "1d4" }, adv: { advAtk: 1 }, resist: { resist: ["bludgeoning", "piercing", "slashing"] }, haste: { hasteAct: 1 } }[b] }) }; if (f.get("conc")) a.conc = 1; }
    return a;
  }
  let draft = null;
  function pasteBox() {
    const b = $("#paste"); if (b.innerHTML) { b.innerHTML = ""; return; }
    b.innerHTML = `<section class="card side"><div class="stack"><h2>Paste a sheet</h2><p class="dim small">Works with monster stat blocks and simple character sheets as text (name, AC, hit points, speed, ability scores, then attacks), with creature data from the open 5e API, and with Foundry actor files. <b>Files:</b> open a fillable PDF character sheet, a Foundry export or a file downloaded from here. Nothing leaves this computer. Add a line like <b>Level 3</b> to have it treated as a player character.</p><textarea aria-label="Sheet text" spellcheck="false" placeholder="Paste the text here"></textarea><label>Open a file<input type="file" data-file accept=".pdf,.json,.txt,application/pdf,application/json,text/plain"></label><div class="row"><button class="btn main" data-a="read">Read it</button><button class="btn" data-a="sample">Use an example</button></div></div><div id="draft" class="stack"><p class="dim">The result appears here, so you can check it before saving.</p></div></section>`; $("textarea", b).focus();
  }
  function readSheet() {
    const t = $("#paste textarea").value.trim(), out = $("#draft"); let r; draft = null;
    try { if (t.startsWith("{")) { const j = JSON.parse(t); if (j.type === "character" && (j.system || j.data)) r = SheetFiles.build(SheetFiles.fromFoundry(j)); else { const s = j.hit_points ? Importer.fromApi(j) : j; r = { sheet: s, problems: Engine.checkSheet(s) }; } } else r = Importer.fromText(t); if (r.sheet) { Engine.prepare({ map: MAPS[0], sides: [[r.sheet], [byId.get("goblin")]] }); } } catch (e) { r = { sheet: null, problems: [t.startsWith("{") ? "That is not a complete creature file. It needs a name, size, scores, AC, hit points and abilities." : "That could not be read: " + e.message] }; }
    showDraft(r);
  }
  async function openFile(f) {
    if (!f) return; const out = $("#draft"); out.innerHTML = `<p class="dim">Reading ${esc(f.name)}...</p>`;
    try { const r = await SheetFiles.read(f); if (!out.isConnected) return; if (r.text != null) { $("#paste textarea").value = r.text; readSheet(); } else showDraft(r); } catch (e) { draft = null; if (out.isConnected) out.innerHTML = `<div class="note err">${esc(e.message)}</div>`; }
  }
  function showDraft(r) {
    const out = $("#draft"); draft = null; const fatal = !r.sheet || !usable(r.sheet);
    if (!fatal) { draft = r.sheet; draft.id = freshId("my-" + (Importer.slug(String(draft.name)) || "creature")); }
    out.innerHTML = (r.problems.length ? `<div class="note ${fatal ? "err" : ""}"><b>${fatal ? "This cannot be used yet" : "Check these"}</b><ul>${r.problems.map(p => `<li>${esc(p)}</li>`).join("")}</ul></div>` : "") + (draft ? `<div><button class="btn main" data-a="savedraft">Save this creature</button></div>` + sheetView(draft) : "");
  }

  /* ---------- character creator ---------- */
  let ch = Object.assign({ name: "", race: "human", cls: "fighter", sub: "champion", bg: "soldier", level: 1, weapon: "", gear: "", scores: null, spells: null, items: [], feats: [], id: null }, load("creator", {}));
  if (!CLASSES[ch.cls]) ch.cls = "fighter";
  function built() { return makeCharacter(Object.assign({}, ch, { name: ch.name.trim() || "Nameless " + CLASSES[ch.cls].name, spells: ch.spells || undefined, scores: ch.scores || undefined })); }
  const openFeats = new Set();
  function createPage() {
    if (!Array.isArray(ch.feats)) ch.feats = []; ch.feats = ch.feats.filter(f => FEATS[f]).slice(0, featRoom(+ch.level, ch.cls)); document.querySelectorAll("[data-fg]").forEach(d => d.open ? openFeats.add(d.dataset.fg) : openFeats.delete(d.dataset.fg));
    const c = CLASSES[ch.cls]; if (!c.subs[ch.sub]) ch.sub = Object.keys(c.subs)[0]; if (!c.weapons.includes(ch.weapon)) ch.weapon = c.weapons[0];
    const s = built(), pick = (k, o) => `<select data-ch="${k}">${opts(Object.entries(o).map(([i, v]) => [i, v.name + (v.own ? " (original)" : "")]), String(ch[k]))}</select>`; keep("creator", ch);
    const scr = ch.scores || s.abil, room = featRoom(+ch.level, ch.cls), took = ch.feats || [], groups = [...new Set(Object.values(FEATS).map(f => f.group))].filter(g => +ch.level >= 19 || !/^Epic/.test(g));
    main.innerHTML = `<div class="stack" style="gap:6px"><h1>Create a character</h1><p class="dim">Choices update the sheet straight away. Save it to use it in fights.</p></div><div class="side" style="grid-template-columns:repeat(auto-fit,minmax(min(100%,400px),1fr))"><section class="card stack"><label>Name<input data-ch="name" maxlength="40" value="${esc(ch.name)}" placeholder="Nameless ${esc(c.name)}"></label>
      <div class="fields"><label>Race${pick("race", RACES)}</label><label>Class${pick("cls", CLASSES)}</label><label>Level<select data-ch="level">${opts(Array.from({ length: 20 }, (_, i) => [String(i + 1), String(i + 1)]), String(ch.level))}</select></label></div><p class="small dim">${esc(RACES[ch.race].name)}: ${esc(RACES[ch.race].text)}<br>${esc(c.name)}: ${esc(c.text)}</p>
      <div class="stack" style="gap:6px"><h3>Subclass</h3><div class="subs">${Object.entries(c.subs).map(([k, v]) => `<button data-sub="${k}" aria-pressed="${k === ch.sub}"><b>${esc(v.name)}${v.own ? ` <span class="tag">Original</span>` : ""}</b><span class="small dim">${esc(v.text)}</span></button>`).join("")}</div></div>
      <div class="fields"><label>Background${pick("bg", BACKGROUNDS)}</label><label>Weapon<select data-ch="weapon">${opts(c.weapons.map(w => [w, WEAPONS[w].name]), ch.weapon)}</select></label><label>Magic gear<select data-ch="gear">${opts([["", "Suits the level"], ["0", "None"], ["1", "+1"], ["2", "+2"], ["3", "+3"]], String(ch.gear))}</select></label></div><p class="small dim">${esc(BACKGROUNDS[ch.bg].name)}: ${esc(BACKGROUNDS[ch.bg].text)}</p>
      <div class="stack" style="gap:6px"><div class="row between"><h3>Items and kits</h3><button class="btn tiny" data-a="mygear">Choose gear</button></div><p class="small">${(ch.items || []).length ? esc(Items.words(ch.items)) : `<span class="dim">Nothing extra. Add potions, magic items or a whole kit.</span>`}</p>${(s.unused || []).length ? `<p class="note small">Not used: ${s.unused.map(([k, why]) => esc(Items.get(k).name + " (" + why + ")")).join(", ")}.</p>` : ""}</div>
      <div class="stack" style="gap:6px"><div class="row between"><h3>Feats (${(s.feats || []).length} of ${room})</h3><span class="row">${took.length ? `<button class="link small" data-a="nofeats">Clear</button>` : ""}<button class="link small" data-a="autofeats">Choose for me</button></span></div><p class="small dim">The first is free.${room > 1 && !ch.scores ? " Each one after that replaces +2 to ability scores." : ""}${featLevels(ch.cls)[room] ? ` The next place opens at level ${featLevels(ch.cls)[room]}.` : ""}</p>
        ${(s.featsUnused || []).length ? `<p class="note small">Not used: ${s.featsUnused.map(([k, why]) => esc(FEATS[k].name + " (" + why + ")")).join(", ")}.</p>` : ""}
        ${groups.map(g => { const l = Object.values(FEATS).filter(f => f.group === g), n = l.filter(f => took.includes(f.id)).length; return `<details data-fg="${esc(g)}" ${openFeats.has(g) ? "open" : ""}><summary>${esc(g)}${n ? ` <span class="dim">${n} chosen</span>` : ""}</summary><div class="stack" style="gap:6px;padding-top:6px">${l.map(f => `<label class="check small"><input type="checkbox" data-feat="${f.id}" ${took.includes(f.id) ? "checked" : ""} ${!took.includes(f.id) && took.length >= room ? "disabled" : ""}><span><b>${esc(f.name)}</b>${f.own ? ` <span class="tag">Original</span>` : ""} <span class="dim">${esc(f.text)}</span></span></label>`).join("")}</div></details>`; }).join("")}</div>
      <div class="stack" style="gap:6px"><div class="row between"><h3>Ability scores</h3><label class="check small"><input type="checkbox" data-own ${ch.scores ? "checked" : ""}>Set them myself</label></div>${ch.scores ? `<div class="fields" style="grid-template-columns:repeat(6,minmax(52px,1fr))">${Engine.ABIL.map(k => `<label>${k.toUpperCase()}<input type="number" min="3" max="30" data-score="${k}" value="${esc(scr[k])}"></label>`).join("")}</div><p class="small dim">These are final scores. Background and level bonuses are not added on top.</p>` : `<p class="small dim">Standard array (15, 14, 13, 12, 10, 8) placed to suit the class, plus background and level increases.</p>`}</div>
      ${s.avail && s.avail.length ? `<div class="stack" style="gap:6px"><div class="row between"><h3>Spells (${s.known.length} of about ${s.limit})</h3>${ch.spells ? `<button class="link small" data-a="autospells">Choose for me</button>` : ""}</div><div class="row">${s.avail.map(n => `<label class="check small"><input type="checkbox" data-spell="${esc(n)}" ${s.known.includes(n) ? "checked" : ""}>${esc(titleCase(n))} <span class="dim">${SPELLS[n].l}</span></label>`).join("")}</div>${s.known.length > s.limit ? `<p class="note">That is more than a character of this level normally has ready.</p>` : ""}</div>` : ""}</section>
      <section class="card stack"><div class="row"><button class="btn main" data-a="savechar">${ch.id && custom.some(x => x.id === ch.id) ? "Save changes" : "Save character"}</button><button class="btn" data-a="savejoin">Save and add to party</button>${ch.id ? `<button class="btn" data-a="newchar">Start a new one</button>` : ""}</div>${sheetView(s)}</section></div>`;
  }
  const openMine = () => Gear.open({ name: ch.name.trim() || "this character", get: () => ch.items || [], check: () => built().unused || [], set: l => { ch.items = l; keep("creator", ch); }, done: createPage });
  function saveChar() { const s = built(); if (!ch.id || !custom.some(c => c.id === ch.id)) ch.id = freshId("my-" + (Importer.slug(s.name) || "character")); s.id = ch.id; saveCustom(s); keep("creator", ch); toast(s.name + " saved."); return s; }

  function kitsPage() {
    Gear.page(main, { keep: v => keep("kits", v), toast,
      party: id => { const s = setups.fight; for (const e of s.sides[0]) e[2] = [...new Set([...(e[2] || []), "kit:" + id])]; keep("setup", s); toast(s.sides[0].length ? `${Items.kit(id).name} given to everyone in the party on the Fight page.` : "The party on the Fight page is empty."); },
      removed: () => { for (const k of ["fight", "sandbox"]) setups[k] = clean(setups[k]); st = setups.fight; keep("setup", setups.fight); keep("sandbox", setups.sandbox); } });
  }

  /* ---------- guide ---------- */
  function guidePage() {
    main.innerHTML = `<div class="guide stack" style="gap:16px"><h1>How it works</h1><p>Every fight is played out turn by turn on a grid of 5-foot squares. Dice are random but seeded, so the same setup always gives the same results and any fight can be watched again.</p>
      <h2>Water</h2><p>Shallow water is difficult ground. Deep water costs double for anyone who cannot swim or fly, and gives them disadvantage on weapon attacks that do not stab. Swimmers use their swimming speed and take half damage from fire there. Sharks and other creatures with no walking speed cannot leave it. Nobody drowns, and depth is ignored.</p>
      <h2>What the rules cover</h2><ul><li><b>Attacks and saves:</b> Armour Class, advantage, critical hits, cover, natural 1s and 20s.</li><li><b>Damage types:</b> resistance, immunity, vulnerability, and weapons that are not magical.</li><li><b>Areas:</b> cones, lines, spheres, cubes and auras are laid on the grid. Allies standing in a Fireball get hurt.</li><li><b>Conditions:</b> all the common ones, with saves to end them. Concentration breaks when it should.</li><li><b>Size:</b> a Large creature fills 2 by 2 squares and a Huge one 3 by 3. Big creatures cannot fit through small gaps, are easier to catch in areas, and cannot be grappled by much smaller ones.</li><li><b>Turns:</b> bonus actions, reactions, opportunity attacks, death saves and healing someone back up.</li><li><b>Bosses:</b> legendary actions are used one at a time at the end of other creatures' turns, from the first turn of the fight, and come back when the boss's own turn starts. Costs, once-a-round limits and movement count. Legendary resistance is saved for what matters: losing turns, or damage that would kill or take a quarter of its hit points.</li><li><b>Areas that last:</b> webs, fog, spikes, fire, tentacles and clouds stay on the map until they run out, their caster loses concentration, or fire burns them away. Fog blocks sight beyond 5 feet, silence stops spells, spikes hurt for every step, and poison clouds drift. Creatures count the harm before walking through.</li><li><b>Auras:</b> Spirit Guardians and similar effects move with their owner. Some help allies instead, and stop when they step outside.</li><li><b>Ground:</b> walls, difficult ground, low cover, fire, chasms, darkness and sunlight.</li></ul>
      <h2>How creatures decide</h2><p>On each turn a creature lists everything it could do: every ability, every target or placement, and the best square to do it from. It scores each option by expected damage, chance to finish someone, turns denied, healing and buffs, and subtracts harm to allies and opportunity attacks. Then it takes the best one. If it cannot reach anyone in melee it throws or shoots instead, at long range with disadvantage if it must, and a badly hurt creature with a ranged weapon tries to keep its distance. Creatures with Intelligence 4 or lower just go for whoever is close, whatever plan you pick.</p><p>On top of that, <b>Clever</b> creatures gang up on someone an ally has already hurt, protect their casters, stay out of charging range, step behind cover after shooting, fall back when nearly dead, and drop a concentration spell when a better one is clearly worth it.</p>
      <p><b>Think ahead</b> goes further. A creature takes its best few moves, plays each one out on a private copy of the fight for a full round several times, and changes its mind only if another move does better by more than luck explains. It knows everyone's hit points and abilities, which real players would not. Fights run much slower this way.</p>
      <h2>Hiding, falling back and teleporting</h2><ul><li><b>Disengage and Hide</b> cost rogues, goblins and other nimble creatures their bonus action. Hiding needs a spot no enemy can see, and a Stealth roll against every enemy's passive Perception. A hidden creature has advantage on its next attack and is found when an enemy gets it in view.</li><li><b>Falling back:</b> a badly hurt creature with allies may use its action to Disengage, but only if it can get out of reach.</li><li><b>Teleports</b> such as Misty Step are used to escape a melee or a grapple, or to reach an enemy it could not walk to.</li><li><b>Morale</b> is a house rule. With it on, beaten monsters may run, and one that gets out of sight or off the map is out of the fight.</li></ul>
      <h2>The danger score</h2><p>Each fight gets up to 100 points, and the score is the average:</p><ul><li><b>45</b> if the party loses (half if nobody wins before the round limit)</li><li><b>20</b> if anyone in the party falls, and <b>10</b> more if anyone dies</li><li>up to <b>25</b> for damage taken, as a share of the party's total hit points, before healing</li></ul><p>${Score.BANDS.map((b, i) => `<b>${b[1]}</b> ${i ? "from " + Score.BANDS[i - 1][0] : "below " + b[0]}`).join(", ")}. The weights are this project's own choice, not an official rule. The official difficulty shown beside it is the 2024 XP budget.</p>
      <h2>The Challenge page</h2><p>You get credits and a random enemy worth a share of them, then buy a team. Prices were learned from random simulated battles between mixed armies, starting from each creature's hit points and damage: whoever won more often than their price said became dearer. Challenge ratings play no part. Buffs and gear were measured by giving them to one of two identical parties, and cost more on a stronger wearer. Selling gives the full price back. Prices are averages, so some buys are bargains against a particular enemy. Finding those is the game.</p>
      <h2>Tipping the scales</h2><p>After a run, <b>Tip the scales</b> tests changes on the same fight: hit points, armour, weapons, resistances, extra actions, buffs and numbers. Ask what would help a side, aim for a win rate, or build your own mix, then put it in the fight. The old result is kept to compare with.</p><p>What we found by trying every change on both sides of ${TIP_STUDY.fights} near-even fights:</p><ul><li><b>More actions and staying power count most.</b> Haste, an extra action, one more ally or double hit points each move an even fight by about 30 to 45 points.</li><li><b>+1 armour barely shows.</b> It is worth about 5 points. +1 weapons and spells are worth about 11 to 16, and +2 about 20.</li><li><b>Hit points are the finest dial.</b> 25% more or less is worth about 13 to 22 points, and it behaves much the same at every level.</li><li><b>One resistance only pays if it fits.</b> Resisting the damage a side suffers most is worth about 30 points to a party. Saves and initiative do little on their own.</li><li><b>Small flat bonuses fade.</b> A shield of 5 or 10 points a turn matters far more at low level than at high level.</li></ul>${TipPanel.findings()}
      <h2>Sandbox, buffs and house rules</h2><ul><li><b>Sides:</b> either side can mix characters and creatures. The danger score there is danger to the blue side.</li><li><b>Buffs and curses</b> handed out before the fight need no concentration and last up to 100 rounds unless they say otherwise.</li><li><b>Flanking</b> counts when two allies stand on exactly opposite sides or corners of an enemy and both can reach it. Creatures look for these spots when the rule is on.</li><li><b>No magic</b> removes spells, spell slots and smites. Breath weapons, auras and other natural powers stay.</li></ul>
      <h2>Items and kits</h2><p>Press <b>Gear</b> beside anyone on the Fight or Sandbox page, choose gear in the character creator, or make your own bundles under Kits. In the Sandbox you can also drag them.</p><ul><li>Three attuned items at most, one item for each part of the body, two rings, and no doubling up on the same item. Anything that cannot be used is listed with the reason.</li><li>A magic weapon or armour replaces the bonus a higher-level character already has, so +1 gear does nothing for someone who has +2.</li><li>Monsters use a magic weapon in place of their best one. Claws and bites do not count.</li><li><b>No magic</b> takes magic items away but leaves ordinary gear such as alchemist's fire.</li><li>Items with a choice, such as Defender, always use the attacking option. Each description says what is left out.</li></ul>
      <h2>Variants</h2><p>The Sandbox tray can turn any creature into an elite, a minion, or a fiery, frostbound, spectral or web-spinning version. The change in challenge rating is this project's estimate.</p>
      <h2>Reactions</h2><p>Everyone has one reaction a round. Besides opportunity attacks, creatures and characters can turn a hit into a miss, soften it, strike back, step in for an ally, swap places, punish spellcasting, or strike whoever steps too close. The computer saves a reaction with limited uses for a hit worth stopping. Each sheet says what sets its reactions off.</p><p>The computer also <b>readies</b> attacks. If it cannot reach anyone this turn but an enemy is about to come to it, it waits and strikes first.</p>
      <h2>Charm and control</h2><p>A charmed creature cannot attack whoever charmed it, but still fights everyone else. One under full control, such as an aboleth's victim, attacks its own friends. Some charms allow a new save every turn. Others, such as a vampire's, only when the victim is hurt.</p>
      <h2>Feats</h2><p>A character can have one feat at level 1 and swap later ability increases for more. Some follow the free rules. The rest are original and marked so. The house rule <b>Feats for everyone</b> gives ready-made characters feats too.</p>
      <h2>Summoning</h2><p>Spells, class features, items and some monsters call in extra creatures. The caller picks whichever group on offer should help most. Summoned creatures act straight after the caller, vanish when their time or the caller's concentration ends, and what they do is credited to the caller. They cannot win alone: a side loses once everyone it started with is down. Each side stops at 30 creatures.</p>
      <h2>Doors and solid walls</h2><p>Anyone with hands opens a door as it walks through, and a badly hurt creature may shut one behind it. Beasts and oozes have to break doors down (AC 15, 18 hit points). Wall of Stone blocks movement and sight until it is broken. Wall of Force shuts its targets away until the caster loses concentration, and cannot be broken.</p>
      <h2>Changing shape</h2><p>Druids turn into beasts from level 2. The beast has its own hit points and attacks, and damage left over when it drops carries through to the druid. The free rules limit which beasts a druid knows, so each picks from a short list for its level.</p>
      <h2>Goals, boss phases and lairs</h2><ul><li><b>Goals</b> change how a fight is won: hold out, protect a villager, stop a ritual or get away. The round limit is raised to match.</li><li><b>Boss phases</b> happen once, at half hit points or on the first drop. <b>Lairs</b> act at the start of every round, never the same way twice running. Both were written for this app and make a creature harder than its challenge rating says.</li></ul>
      <h2>Playing yourself</h2><p>Press <b>Play it yourself</b> on the Fight or Sandbox page. The computer runs the other side, extra attacks from features, and spell details such as which allies a blessing reaches. When one of your fighters could react, the fight stops and asks: take an opportunity attack, raise a Shield, step in front of a friend, or let it pass. You can hand those choices to the computer at any time, and ask for them back on your turn. <b>Ready</b> spends your action to wait: you strike the first enemy that comes within range before your next turn. The dice are fixed, so taking a decision back and making it again gives the same roll.</p>
      <h2>Why did it do that?</h2><p>In any replay, press <b>why?</b> beside a line to see the moves the creature compared and how it scored them.</p>
      <h2>Adventuring days and loot</h2><p>Hit points, spell slots, limited abilities, potions and deaths carry from fight to fight. A short rest spends hit dice and restores what a short rest should. A long rest restores everything except the dead. Loot is drawn from odds written for this project, and only offered to someone who can use it.</p>
      <h2>The encounter builder</h2><p>It starts from random combinations, runs 16 fights with each, then adds or removes creatures to move the danger towards what you asked for. The best few are run 100 times before you see them.</p>
      <h2>Character files</h2><p>Fillable PDFs with the usual field names and Foundry actor files can be opened under Creatures, Paste a sheet. Scores, Armour Class, hit points, speed and the main weapon come from the file. Class features, items and spells are this app's versions, so check the preview. Scans and printed copies have no fields to read.</p>
      <h2>What is simplified</h2><ul><li>Walls of fire and blades are lines one square wide that hurt whoever is in them. They do not block movement or sight. Moonbeam stays where it was cast.</li><li>Flying creatures ignore the ground but can still be reached in melee.</li><li>Nobody talks, surrenders, sets traps or readies an action. Shape-changing monsters and polymorph are left out, and so are teleports that carry others and a few legendary actions, such as Elemental Roar. Each sheet lists what is missing.</li><li>A swallowed creature gets out by struggling, not by cutting its way free.</li><li>A regenerating creature dies at 0 hit points.</li><li>Good players will beat the tactics here, and tired ones will do worse. Treat the scores as a comparison between fights, not a promise.</li><li>Every creature sheet lists its own abilities that are not simulated.</li></ul>
      <h2>Rules used</h2><p>Creatures, classes and spells follow the free 2014 rules (SRD 5.1). Races, backgrounds and the XP budget follow the 2024 approach (SRD 5.2.1), with small simplifications. The character sheet lists the class features that are simulated. Features that only matter outside a fight are left out. The free rules misprint the attack bonuses of the kraken and purple worm, so those are corrected. The third creature set is the Black Flag Reference Document by Kobold Press. Creatures marked 2024 rules come from SRD 5.2.1. Those marked Original were written for this app and compared with free-rules creatures of the same challenge rating. Items follow SRD 5.1 unless marked original. The free rules include one subclass for each class, so the other four, marked Original, were written for this project, as were six of the ten backgrounds. Subclasses start at level 1 here.</p>
      <h2>How abilities are described</h2><p>Every ability is plain data: what it costs, how it hits, its shape, its damage and what it leaves behind. This is Fireball:</p><pre class="card scroll" style="margin:0;font-size:13px">${esc(JSON.stringify(makeSpell("fireball", { dc: 15, mod: 4, level: 5 })[0], null, 2))}</pre></div>`;
  }

  /* What the other pages may ask of this one. They all work with the Fight page's party. */
  const F = () => setups.fight, partyOf = () => F().sides[0].flatMap(([r, n, b]) => Array(n).fill(0).map(() => Extras.dress(sheetOf(r), b, F().rules)));
  const app = {
    load, keep, toast, presets: PRESETS, sheet: r => sheetOf(r), party: () => F().sides[0], rules: () => F().rules, clean: foes => clean({ sides: [[], foes] }).sides[1], partySheets: () => partyOf().map(x => x.sheet), result: () => results.fight,
    partyRaw: () => { const p = partyOf(), q = F(); return { sides: [p.map(x => x.sheet)], start: [p.map(x => x.start)], policy: q.policy, plan: q.plan.map(k => k === "ahead" ? "clever" : k), maxRounds: 25, rules: q.rules }; },
    enemies: () => { const q = F(), foes = JSON.parse(JSON.stringify(q.sides[1])); return { name: foes.map(([r, n]) => (n > 1 ? n + " " : "") + sheetOf(r).name).join(", ").slice(0, 60) || "Fight", map: MAPS.some(m => m.id === q.map) ? q.map : "field", foes }; },
    view: s => sheetView(s), replay: r => { if (replay) replay.stop(); replay = r; }, show: ref => {   // a sheet in a popup, without leaving the page
      let d = $("#peek"); if (!d) { d = document.createElement("dialog"); d.id = "peek"; d.className = "popup"; document.body.append(d); d.onclick = e => { if (e.target === d || e.target.closest("[data-x]")) d.close(); }; }
      d.setAttribute("aria-label", sheetOf(ref).name); d.innerHTML = `<div class="stack"><div style="text-align:right"><button class="btn" data-x>Close</button></div>${sheetView(sheetOf(ref))}</div>`; d.showModal(); d.scrollTop = 0;
    },
    use: (foes, map) => { const q = F(); Object.assign(q, { sides: [q.sides[0], foes], map, light: "", spots: null }); keep("setup", q); results.fight = null; location.hash = "fight"; }
  };

  /* ---------- events ---------- */
  function go() { const quick = location.hash === "#watch"; if (quick) history.replaceState(null, "", "#fight"); const [p, code] = (location.hash.slice(1) || "fight").split("/"); if (p === "sandbox" && code) { toast(readLink(code) ? "Scenario loaded from the link." : "That link could not be read."); history.replaceState(null, "", "#sandbox"); } page = { fight: 1, sandbox: 1, creatures: 1, create: 1, kits: 1, guide: 1, day: 1, build: 1, dm: 1, challenge: 1 }[p] ? p : "fight"; if (replay) { replay.stop(); replay = null; } Play.stop(); Day.stop(); Challenge.stop(); main.onclick = main.onchange = null; Tip.hide(); document.querySelectorAll("#nav a").forEach(a => a.hash === "#" + page ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current")); if (page === "fight" || page === "sandbox") { st = setups[page]; result = results[page] || null; } else st = setups.fight; ({ fight: fightPage, sandbox: sandboxPage, creatures: creaturesPage, create: createPage, kits: kitsPage, guide: guidePage, day: () => Day.page(main, app), build: () => Builder.page(main, app), dm: () => DmSheet.page(main, app), challenge: () => Challenge.page(main, app, code) })[page](); scrollTo(0, 0); if (quick) show(); }
  addEventListener("hashchange", go);
  main.addEventListener("click", e => {
    const b = e.target.closest("button"); if (!b) return; const d = b.dataset;
    if (d.tipDo || d.tipMix || d.tipDrop) { if (result) TipPanel.click(b, result); return; }
    if (d.n) { const [t, i, k] = d.n.split(",").map(Number), r = st.sides[t][i]; r[1] = Math.min(30, r[1] + k); if (r[1] < 1) st.sides[t].splice(i, 1); st.spots = null; drawTeams(); const again = $(`[data-n="${d.n}"]`); if (again) again.focus(); }
    else if (d.add) { const k = d.add.indexOf(","); add(+d.add.slice(0, k), d.add.slice(k + 1)); drawTeams(); $(`[data-find="${d.add.slice(0, k)}"]`).focus(); document.querySelectorAll(".drop").forEach(x => x.hidden = true); }
    else if (d.gear) { const [t, i] = d.gear.split(",").map(Number); openGear(t, i); }
    else if (d.pick) { const [t, m] = d.pick.split(","); picker(+t, m); }
    else if (d.buff) arm(armed === d.buff ? null : d.buff), drawTeams();
    else if (d.give) { const [t, i] = d.give.split(",").map(Number); give(t, i, armed); }
    else if (d.unbuff) { const [t, i, k] = d.unbuff.split(","), x = st.sides[t][i]; x[2] = x[2].filter(y => y !== k); if (!x[2].length) x.length = 2; drawTeams(); }
    else if (d.split) { const [t, i] = d.split.split(",").map(Number), x = st.sides[t][i]; x[1]--; st.sides[t].splice(i + 1, 0, [x[0], 1, ...(x[2] ? [x[2].slice()] : [])]); drawTeams(); }
    else if (d.clear) { st.sides[+d.clear] = []; st.spots = null; drawTeams(); }
    else if (d.scene) { const x = scenes()[+d.scene]; if (x) { st = setups.sandbox = clean(x.st); results.sandbox = result = null; save(); sandboxPage(); toast(x.name + " loaded."); } }
    else if (d.unscene) { const l = scenes(); l.splice(+d.unscene, 1); keep("scenes", l); drawScenes(); }
    else if (d.tosand) { const s = sheetOf(sel); st = setups.sandbox; add(+d.tosand, s.id); st = setups.fight; toast(s.name + " added to the " + (+d.tosand ? "orange" : "blue") + " side of the Sandbox."); }
    else if (d.show) { if (d.show.startsWith("quick:")) { const [, cls, lv, sb, race] = d.show.split(":"); ch = Object.assign(ch, { cls, level: +lv, name: "", sub: "", weapon: "", gear: "", scores: null, spells: null, items: [], feats: [], id: null }, QUICK[cls], sb ? { sub: sb } : {}, race ? { race } : {}); location.hash = "create"; } else { sel = d.show; location.hash = "creatures"; } }
    else if (d.map) { st.map = d.map; st.spots = null; if (sand()) place(); save(); $("#mapedit").innerHTML = ""; drawMaps(); }
    else if (d.brush) { brush = d.brush; document.querySelectorAll("[data-brush]").forEach(x => x.setAttribute("aria-pressed", x === b)); }
    else if (d.watch) watch(d.watch);
    else if (d.cr) { filt.cr = d.cr; filt.q = ""; $("[data-q]").value = ""; drawList(); }
    else if (d.sel) { sel = d.sel; document.querySelectorAll("[data-sel]").forEach(x => x.setAttribute("aria-pressed", x === b)); drawSheet(); if (innerWidth < 821) $("#sheet").scrollIntoView(); }
    else if (d.to) { const s = sheetOf(sel); add(+d.to, s.id); toast(s.name + " added to " + (+d.to ? "the enemies." : "the party.")); }
    else if (d.del) { const s = JSON.parse(JSON.stringify(sheetOf(sel))); s.abilities = s.abilities.filter(a => a.id !== d.del && a.id !== d.del + "-again" && !(a.multi && a.multi.includes(d.del))); if (!s.abilities.length) return toast("It needs at least one ability."); saveCustom(s); drawSheet(); }
    else if (d.sub) { ch.sub = d.sub; createPage(); $(`[data-sub="${d.sub}"]`).focus(); }
    else ({
      run, one, hand: playIt, show, closeshow: () => { closeShow(); $("[data-a=show]").focus(); }, showrun: () => { usePreset(PRESETS.find(x => x[0] === SHOW[showing])); run(); }, keepA: () => { Compare.set(result); $("[data-r=cmp]").innerHTML = Compare.html(result); }, dropA: () => { Compare.set(null); $("[data-r=cmp]").innerHTML = Compare.html(result); }, editmap: mapEditor, genmap: mapGen, roll: rollMap, share, surpriseme: surpriseMe,
      swap: () => { st.sides.reverse(); st.policy.reverse(); st.plan.reverse(); st.spots = null; st.surprise = [0, 2, 1][st.surprise]; results.sandbox = result = null; save(); sandboxPage(); },
      savescene: () => { const l = scenes(), name = title(); keep("scenes", l.filter(x => x.name !== name).concat({ name, st: slim() }).slice(-20)); drawScenes(); toast("Saved in this browser."); },
      unplace: () => { st.spots = null; save(); place(); }, wholemap: () => { if (board) { const on = b.textContent === "Whole map"; board.whole(on); b.textContent = on ? "Zoom in" : "Whole map"; } }, sweep: () => sweepRun(b), plans: () => planRun(b), paste: pasteBox, read: readSheet, sample: () => { $("#paste textarea").value = SAMPLE_SHEET; readSheet(); },
      savedraft: () => { saveCustom(draft); sel = draft.id; filt = { q: "", cr: "mine", book: filt.book }; toast(draft.name + " saved."); creaturesPage(); },
      copy: () => { const s = JSON.parse(JSON.stringify(sheetOf(sel))); s.name = "My " + s.name; s.id = freshId("my-" + sel); saveCustom(s); sel = s.id; filt = { q: "", cr: "mine", book: filt.book }; drawList(); drawSheet(); },
      delsheet: () => { if (b.dataset.sure) { custom = custom.filter(c => c.id !== sel); keep("custom", custom); st.sides = st.sides.map(x => x.filter(([r]) => sheetOf(r))); save(); sel = "goblin"; drawList(); drawSheet(); toast("Deleted."); } else { b.dataset.sure = 1; b.textContent = "Really delete?"; } },
      exp: () => { const s = sheetOf(sel), a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([JSON.stringify(s, null, 2)], { type: "application/json" })); a.download = s.id + ".json"; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); },
      nofeats: () => { ch.feats = []; createPage(); }, autofeats: () => { ch.feats = makeCharacter(Object.assign({}, ch, { name: "x", spells: undefined, scores: ch.scores || undefined, feats: FEAT_PICKS[ch.cls] })).feats || []; createPage(); },
      autospells: () => { ch.spells = null; createPage(); }, savechar: () => { saveChar(); createPage(); }, savejoin: () => { const s = saveChar(); if (!st.sides[0].some(x => x[0] === s.id)) add(0, s.id); createPage(); toast(s.name + " joined the party."); }, mygear: openMine, newchar: () => { ch.id = null; ch.name = ""; ch.items = []; createPage(); }
    }[d.a] || (() => { }))();
  });
  main.addEventListener("input", e => { const t = e.target; if ("tray" in t.dataset) drawTray(); if (t.dataset.find) suggest(t); if ("q" in t.dataset) { filt.q = t.value; drawList(); } });
  /* Dragging a buff with the mouse or a pen. On touch screens a tap picks it up instead, so the page still scrolls. */
  main.addEventListener("pointerdown", e => {
    const b = e.target.closest("[data-buff]"); if (!b || e.pointerType === "touch" || e.button) return;
    e.preventDefault(); const id = b.dataset.buff, x0 = e.clientX, y0 = e.clientY; let ghost = null, last = e, timer = 0;
    const over = q => { const el = document.elementFromPoint(q.clientX, q.clientY); return el && el.closest("[data-unit], #place canvas"); };
    const paint = q => { const u = over(q); document.querySelectorAll(".over").forEach(x => x !== u && x.classList.remove("over")); if (u) u.classList.add("over"); };
    const move = q => { last = q; if (!ghost) { if (Math.hypot(q.clientX - x0, q.clientY - y0) < 6) return; ghost = document.createElement("div"); ghost.className = "chip ghost"; ghost.textContent = Extras.buff(id).name; document.body.append(ghost); main.classList.add("dragging"); timer = setInterval(() => { const dy = last.clientY < 90 ? -14 : last.clientY > innerHeight - 50 ? 14 : 0; if (dy) { scrollBy(0, dy); paint(last); } }, 16); } ghost.style.left = q.clientX + 10 + "px"; ghost.style.top = q.clientY + 8 + "px"; paint(q); };
    const end = q => { removeEventListener("pointermove", move); removeEventListener("pointerup", end); removeEventListener("pointercancel", end); removeEventListener("keydown", esc2); clearInterval(timer); main.classList.remove("dragging"); if (!ghost) return; ghost.remove(); const u = q.type === "pointerup" && over(q); document.querySelectorAll(".over").forEach(x => x.classList.remove("over")); if (!u) return; if (u.dataset.unit) { const [t, i] = u.dataset.unit.split(",").map(Number); give(t, i, id); } else if (board) board.drop(q, id); };
    const esc2 = q => { if (q.key === "Escape") end(q); };
    addEventListener("pointermove", move); addEventListener("pointerup", end); addEventListener("pointercancel", end); addEventListener("keydown", esc2);
  });
  main.addEventListener("focusin", e => { if (e.target.dataset.find) suggest(e.target); });
  document.addEventListener("click", e => { document.querySelectorAll(".drop").forEach(x => { if (!x.parentElement.contains(e.target)) x.hidden = true; }); });
  main.addEventListener("keydown", e => { const p = e.target.closest(".pick"); if (!p) return; const box = $(".drop", p); if (e.key === "Escape") { box.hidden = true; } else if (e.key === "Enter" && e.target.dataset.find) { const f = $("button", box); if (f && !box.hidden) f.click(); } else if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); const all = [e.target.closest(".pick").querySelector("input"), ...box.querySelectorAll("button")], i = all.indexOf(document.activeElement); (all[i + (e.key === "ArrowDown" ? 1 : -1)] || all[0]).focus(); } });
  main.addEventListener("change", e => {
    const t = e.target, d = t.dataset;
    if ("file" in d) return openFile(t.files[0]);
    if (d.tipSet) { if (result) TipPanel.set(t, result); return; }
    if (d.boss) { if (t.value) { const [k, i] = d.boss.split(",").map(Number); give(k, i, t.value); } return; }
    if (d.set) { st[d.set] = d.set === "light" || d.set === "goal" ? t.value : +t.value; if (d.set === "goaln") t.value = st.goaln = Math.max(2, Math.min(30, Math.round(+t.value) || 5)); if (d.set === "goal") goalNote(); if (d.set === "gap") st.spots = null; save(); if (sand() && d.set === "gap") place(); }
    else if (d.rule) { if (t.checked) st.rules[d.rule] = 1; else delete st.rules[d.rule]; save(); }
    else if (d.gen) { gen[d.gen] = d.gen === "style" ? t.value : Math.max(d.gen === "w" ? 20 : 16, Math.min(100, Math.round(+t.value) || 30)); t.value = gen[d.gen]; }
    else if ("book" in d) { filt.book = t.value; if (filt.cr === "iconic" && t.value !== "2014") filt.cr = "all"; drawList(); } else if (d.pol) { st.policy[+d.pol] = t.value; save(); } else if (d.plan) { st.plan[+d.plan] = t.value; save(); planNote(); }
    else if ("preset" in d && t.value !== "") usePreset(PRESETS[+t.value]);
    else if ("party" in d && t.value) { st.sides[0] = four(+t.value); drawTeams(); }
    else if (d.ch) { ch[d.ch] = t.value; if (d.ch === "cls") { ch.sub = ""; ch.weapon = ""; ch.scores = null; ch.feats = []; } if (["cls", "level"].includes(d.ch)) ch.spells = null; createPage(); const f = $(`[data-ch="${d.ch}"]`); if (f) f.focus(); }
    else if ("own" in d) { ch.scores = t.checked ? Object.assign({}, built().abil) : null; createPage(); }
    else if (d.feat) { ch.feats = t.checked ? ch.feats.concat(d.feat) : ch.feats.filter(x => x !== d.feat); createPage(); const f = $(`[data-feat="${d.feat}"]`); if (f) f.focus(); }
    else if (d.score) { ch.scores[d.score] = Math.max(3, Math.min(30, Math.round(+t.value) || 10)); createPage(); $(`[data-score="${d.score}"]`).focus(); }
    else if (d.spell) { const k = built().known; ch.spells = t.checked ? k.concat(d.spell) : k.filter(x => x !== d.spell); createPage(); const f = $(`[data-spell="${d.spell}"]`); if (f) f.focus(); }
  });
  main.addEventListener("submit", e => {
    e.preventDefault(); const f = new FormData(e.target), s = JSON.parse(JSON.stringify(sheetOf(sel)));
    try {
      if (e.target.dataset.form === "ability") { s.abilities.push(buildAbility(f, s)); toast("Ability added."); }
      else { s.name = f.get("name").trim() || s.name; for (const k of ["ac", "hp", "speed", "fly"]) s[k] = +f.get(k) || 0; s.size = f.get("size"); for (const k of ["res", "imm", "vuln", "ci"]) s[k] = f.get(k).toLowerCase().split(",").map(x => x.trim()).filter(Boolean); const ok = new Set([...DT, "nonmagical"]), bad = [...s.res, ...s.imm, ...s.vuln].filter(x => !ok.has(x)).concat(s.ci.filter(x => !Engine.COND[x] && !["deafened", "exhaustion"].includes(x))); if (bad.length) throw new Error("Not a known type or condition: " + bad.join(", ")); toast("Saved."); }
      const p = Engine.checkSheet(s); if (p.length) throw new Error(p[0]);
      saveCustom(s); drawSheet(); drawList();
    } catch (err) { toast(err.message); }
  });
  history.scrollRestoration = "manual";
  go();
})();
