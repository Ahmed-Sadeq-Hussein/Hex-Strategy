/* Everything a user can make or import, in one format and one registry.

   A file is { "format": "hex-strategy", "version": 1, "kind": "creature", "data": { ... } }.
   A pack holds several: { "format": "hex-strategy", "version": 1, "kind": "pack", "name": "...", "content": [{ kind, data }, ...] }.

   Every kind is registered the same way, with add(kind, { ... }):
     one, many   its name in words                      store   the key it is saved under in this browser
     check(d)    problems in words, [] when it is fine   on(d)   puts it into the live lists; off(id) takes it out
     about(d)    one line for lists                      example a small working one to start from
   Importing, exporting, backups, the Library page and the tests all go through this list, so a new kind needs nothing else.

   Imported files are not trusted: they are data only, never code. tidy() limits their size and strips anything that could end up as markup. */
const Content = (() => {
  const FORMAT = "hex-strategy", VERSION = 1, KINDS = {}, own = {};
  const copy = v => JSON.parse(JSON.stringify(v)), cap = s => s[0].toUpperCase() + s.slice(1), plain = v => !!v && typeof v === "object" && !Array.isArray(v);
  let A = null;                                                     // the app: load, keep
  const add = (id, k) => { KINDS[id] = Object.assign({ id, on: () => { }, off: () => { }, about: () => "" }, k); own[id] = []; };

  /* ---------- cleaning ---------- */
  function tidy(v) {
    let left = 250000;
    const go = (x, depth) => {
      if (--left < 0) throw new Error("That file is too big.");
      if (typeof x === "string") return x.slice(0, 4000).replace(/[<>\u0000-\u0008\u000b-\u001f]/g, "").replace(/"/g, "\u201d").replace(/`/g, "'");
      if (typeof x === "number") return Number.isFinite(x) ? Math.max(-1e6, Math.min(1e6, x)) : 0;
      if (x == null || typeof x === "boolean") return x;
      if (depth > 16) throw new Error("That file is nested too deeply.");
      if (Array.isArray(x)) return x.slice(0, 5000).map(y => go(y, depth + 1));
      const o = {}; for (const k of Object.keys(x)) if (/^[\w .,:+'()\-]{1,80}$/.test(k) && !["__proto__", "constructor", "prototype", "toString", "valueOf", "hasOwnProperty"].includes(k)) o[k] = go(x[k], depth + 1);
      return o;
    };
    return go(v, 0);
  }

  /* ---------- checking ---------- */
  const TYPES = "acid bludgeoning cold fire force lightning necrotic piercing poison psychic radiant slashing thunder".split(" "), RESIST = [...TYPES, "nonmagical", "all"], CI = ["deafened", "exhaustion"];
  const COSTS = ["action", "bonus", "reaction", "legendary", "lair"], SHAPES = ["cone", "line", "sphere", "cube", "aura", "wall"], LIGHTS = ["bright", "dark", "sun"];
  const DOES = ["attack", "save", "heal", "status", "multi", "summon", "zone", "special", "when", "teleport", "shape", "dash", "dmg", "cure", "raise", "pool", "slay", "vs", "copy", "darts", "stepFeet", "step", "leave", "charge"];
  const one = (l, v, what) => l.includes(v) ? [] : [`${what} is “${v}”. It can be: ${l.join(", ")}.`];
  const num = (v, lo, hi, what) => typeof v === "number" && v >= lo && v <= hi ? [] : [`${what} should be a number from ${lo} to ${hi}.`];
  const text = (d, k, max, need) => d[k] == null || d[k] === "" ? (need ? [`It needs a ${k}.`] : []) : typeof d[k] !== "string" ? [`Its ${k} should be text.`] : d[k].length > max ? [`Its ${k} is longer than ${max} letters.`] : [];
  const listOf = (v, l, what) => v == null ? [] : !Array.isArray(v) ? [`${what} should be a list.`] : v.flatMap(x => one(l, x, what));
  function dice(v, what) {
    if (typeof v !== "string" && typeof v !== "number") return [`${what} should be dice, like "2d6+3".`];
    try { const d = Engine.dice(v); return d.terms.some(([n, s]) => Math.abs(n) > 100 || s > 1000 || s < 1) || Math.abs(d.flat) > 1000 ? [`${what} rolls too many dice.`] : []; } catch (e) { return [`${what}: “${v}” is not a dice roll.`]; }
  }
  const damage = (l, what) => l == null ? [] : !Array.isArray(l) || !l.every(d => Array.isArray(d) && d.length >= 2) ? [`${what} should look like [["2d6", "fire"]].`] : l.flatMap(d => dice(d[0], what).concat(one(TYPES, d[1], what + " type")));
  function status(st, what) {
    if (st == null) return []; if (!plain(st)) return [`${what}: the effect should be an object.`];
    const m = st.mods || {};
    return [...(st.conds == null ? [] : listOf(st.conds, Object.keys(Engine.COND), what + ": condition")), ...(st.rounds == null ? [] : num(st.rounds, 0, 1000, what + ": rounds")), ...(st.temp == null ? [] : dice(st.temp, what + ": temporary hit points")), ...(plain(m) ? ["atkDice", "saveDice", "dmg"].filter(k => m[k] != null).flatMap(k => dice(m[k], `${what}: ${k}`)) : [`${what}: mods should be an object.`])];
  }
  const save = (q, what) => q == null ? [] : !plain(q) ? [`${what}: the save should be an object.`] : [...one(Engine.ABIL, q.stat, what + ": the save"), ...num(q.dc, 1, 50, what + ": the save DC")];
  function ability(a, ids) {
    if (!plain(a)) return ["An ability should be an object."];
    const n = a.name || a.id || "An ability", o = [...text(a, "name", 80, true)];
    if (typeof a.id !== "string" || !/^[\w-]{1,80}$/.test(a.id)) o.push(`${n}: it needs an id made of letters, numbers and dashes.`);
    if (a.cost != null) o.push(...one(COSTS, a.cost, n + ": cost"));
    if (!DOES.some(k => a[k] != null)) o.push(`${n}: it does nothing yet. Give it an attack, a save, healing, an effect or damage.`);
    if (a.attack != null) o.push(...num(a.attack, -20, 60, n + ": attack bonus"));
    if (a.range != null) o.push(...num(a.range, 0, 6000, n + ": range")); if (a.targets != null) o.push(...num(a.targets, 1, 30, n + ": targets")); if (a.count != null) o.push(...num(a.count, 1, 20, n + ": count"));
    o.push(...damage(a.dmg, n + ": damage"), ...save(a.save, n), ...status(a.status, n)); if (a.heal != null) o.push(...dice(a.heal, n + ": healing")); if (a.die != null) o.push(...dice(a.die, n + ": die"));
    if (a.area != null) o.push(...(plain(a.area) ? [...one(SHAPES, a.area.shape, n + ": area shape"), ...num(a.area.size, 0, 500, n + ": area size")] : [`${n}: the area should be an object.`]));
    if (a.use != null && !plain(a.use)) o.push(`${n}: use should look like { "per": 2 } or { "recharge": 5 }.`); else if (a.use && a.use.per != null) o.push(...num(a.use.per, 1, 1000, n + ": uses"));
    for (const k of ["rider", "combo"]) if (a[k] != null) o.push(...(plain(a[k]) ? [...save(a[k].save, n), ...status(a[k].status, n), ...damage(a[k].dmg, n + ": extra damage")] : [`${n}: ${k} should be an object.`]));
    if (a.zone != null) o.push(...(plain(a.zone) ? [...save(a.zone.save, n), ...status(a.zone.status, n), ...damage(a.zone.dmg, n + ": lasting damage")] : [`${n}: zone should be an object.`]));
    if (a.multi != null) { if (!Array.isArray(a.multi) || !a.multi.length || a.multi.length > 20) o.push(`${n}: multi should list 1 to 20 attacks.`); else if (ids) for (const m of new Set(a.multi)) if (!ids.has(m)) o.push(`${n} uses “${m}”, which is not one of its attacks.`); }
    if (a.summon != null) o.push(...picks(a.summon, n)); if (a.shape != null && !(plain(a.shape) && Array.isArray(a.shape.pick) && a.shape.pick.length <= 20)) o.push(`${n}: shape should have a list called pick.`);
    return o;
  }
  const creatureOf = id => typeof id === "string" && (MONSTERS.some(m => m.id === id) || Object.hasOwn(SUMMONS, id) || own.creature.some(c => c.id === id));
  function picks(m, n) {
    if (!plain(m) || !Array.isArray(m.pick) || !m.pick.length || m.pick.length > 20) return [`${n}: summon should have a list called pick, like [["wolf", 2]].`];
    return m.pick.flatMap(p => !Array.isArray(p) ? [`${n}: summon.pick should look like [["wolf", 2]].`] : [...(m.sheets && plain(m.sheets) && m.sheets[p[0]] ? body(m.sheets[p[0]]).map(x => `${n}, summoned creature: ${x}`) : creatureOf(p[0]) ? [] : [`${n} calls “${p[0]}”, which is not a creature here.`]), ...num(p[1], 1, 20, n + ": how many it calls")]);
  }
  /* The kind of value each engine trait takes, learnt from the creatures and classes that use it. */
  let kinds = null; const sort = v => Array.isArray(v) ? "a list" : v === true ? "a number" : plain(v) ? "an object" : typeof v === "string" ? "dice or text" : "a number";
  function traits(t, strict) {
    if (t == null) return []; if (!plain(t)) return ["Traits should be an object, like { \"packTactics\": 1 }."];
    if (!kinds) { kinds = {}; for (const s of MONSTERS.concat(Object.keys(CLASSES).flatMap(cls => Object.entries(CLASSES[cls].subs).filter(x => !x[1].mine).map(([sub]) => makeCharacter({ name: "x", cls, sub, level: 20 }))))) for (const k in s.traits || {}) (kinds[k] = kinds[k] || new Set()).add(sort(s.traits[k])); }
    return Object.keys(t).flatMap(k => !kinds[k] ? (strict ? [`“${k}” is not a trait this app knows.`] : []) : kinds[k].has(sort(t[k])) ? [] : [`The trait “${k}” should be ${[...kinds[k]].join(" or ")}.`]);
  }
  /* A sheet's own numbers and abilities, without fighting. */
  function body(s) {
    if (!plain(s)) return ["The sheet should be an object."];
    if (!Array.isArray(s.abilities)) return ["It has no list of abilities."]; if (!plain(s.abil)) return ["It needs all six ability scores."];
    const ids = new Set(s.abilities.map(a => a && a.id)), o = [...text(s, "name", 80, true), ...num(s.ac, 1, 60, "Armour Class"), ...num(s.hp, 1, 10000, "Hit points"), ...num(s.speed, 0, 1000, "Speed"), ...one(Object.keys(Engine.SIZES), s.size, "Size")];
    for (const k of Engine.ABIL) o.push(...num(s.abil[k], 1, 60, k.toUpperCase())); if (typeof s.type !== "string") o.push("It needs a type, such as beast or humanoid."); if (s.abilities.length > 120) o.push("It has more than 120 abilities.");
    for (const k of ["fly", "swim", "dark", "blind", "level", "prof", "temp"]) if (s[k] != null) o.push(...num(s[k], 0, 1000, cap(k)));
    if (s.cr != null) o.push(...num(s.cr, 0, 100, "Challenge rating"));
    for (const k of ["res", "imm", "vuln"]) o.push(...listOf(s[k], RESIST, { res: "Resistance", imm: "Immunity", vuln: "Vulnerability" }[k])); o.push(...listOf(s.ci, Object.keys(Engine.COND).concat(CI), "Condition immunity"));
    for (const k of ["notes", "features"]) if (s[k] != null && !(Array.isArray(s[k]) && s[k].every(x => typeof x === "string"))) o.push(`Its ${k} should be a list of texts.`);
    for (const k of ["saves", "pools"]) if (s[k] != null && !(plain(s[k]) && Object.values(s[k]).every(x => typeof x === "number"))) o.push(`Its ${k} should be numbers.`);
    return o.concat(traits(s.traits), s.abilities.flatMap(a => ability(a, ids)));
  }
  /* The last word: show it and let it fight. Three short fights on each side of the map. */
  function trial(s) {
    try {
      const seen = Describe.traits(s).join(" ") + s.abilities.map(a => JSON.stringify(Describe.ability(a, s))).join(" "); if (/undefined|NaN|\[object/.test(seen)) return ["Part of it is incomplete, so its description would show gaps."];
      const foe = MONSTERS.find(m => m.id === "ogre"), find = id => own.creature.find(c => c.id === id) || MONSTERS.find(m => m.id === id);
      for (const sides of [[[s], [foe]], [[foe], [s]]]) { const P = Engine.prepare({ map: MAPS[0], sides, book: Extras.book(sides, find), maxRounds: 5, rules: {} }); for (let i = 1; i <= 3; i++) Engine.fight(P, i, { log: 1 }); }
      return [];
    } catch (e) { return ["The simulator cannot play it: " + e.message]; }
  }
  function sheet(s) { const o = body(s); return o.length ? o : trial(s); }
  /* Effects written as data. Unknown words are named, so a typing mistake is easy to find. */
  function grants(g, o) {
    o = o || {}; if (g == null) return ["It gives nothing yet. Add a part called grants."]; if (!plain(g)) return ["Grants should be an object."];
    const bad = Object.keys(g).filter(k => !Grants.KEYS.includes(k)), out = bad.length ? [`Grants has words this app does not know: ${bad.join(", ")}.`] : []; if (!Object.keys(g).length && !o.empty) out.push("It gives nothing yet.");
    for (const k of Grants.ADD.concat(Grants.BEST)) if (g[k] != null) out.push(...num(g[k], -1000, 1000, "Grants, " + k));
    for (const k of ["res", "imm", "vuln"]) out.push(...listOf(g[k], RESIST, "Grants, " + k)); out.push(...listOf(g.ci, Object.keys(Engine.COND).concat(CI), "Grants, ci"), ...listOf(g.saveAdv, Object.keys(Engine.COND), "Grants, saveAdv"), ...listOf(g.saves, Engine.ABIL, "Grants, saves"), ...listOf(g.known, Object.keys(SPELLS), "Grants, known"));
    if ((g.scores || g.known) && o.late) out.push(`${o.late} cannot give scores or known spells, because those are needed while a character is being built.`);
    if (g.scores != null) out.push(...(plain(g.scores) ? Object.entries(g.scores).flatMap(([k, v]) => [...one(Engine.ABIL, k, "Grants, scores"), ...num(v, -10, 10, "Grants, scores")]) : ["Grants, scores should look like { \"str\": 2 }."]));
    if (g.spells != null) out.push(...(Array.isArray(g.spells) ? g.spells.flatMap(x => Array.isArray(x) ? [...one(Object.keys(SPELLS), x[0], "Grants, spells"), ...(x[1] == null ? [] : num(x[1], 1, 20, "Uses of " + x[0]))] : ["Grants, spells should look like [[\"shield\", 2]]."]) : ["Grants, spells should be a list."]));
    if (g.abilities != null && (!Array.isArray(g.abilities) || g.abilities.length > 40)) return out.concat("Grants, abilities should be a list of at most 40.");
    out.push(...traits(g.traits, true)); if (out.length) return out;
    const test = { name: "x", kind: "pc", level: 20, prof: 6, ac: 15, hp: 100, speed: 30, abil: { str: 14, dex: 14, con: 14, int: 14, wis: 14, cha: 14 }, saves: {}, traits: {}, abilities: [] };
    for (const a of g.abilities || []) if (plain(a) && a.level != null) out.push(...num(a.level, 1, 20, `${a.name}: level`));
    out.push(...damage(g.damage && Array.isArray(g.damage) ? Grants.resolve({ d: g.damage }, test).d : g.damage, "Grants, damage"));
    for (const a of g.abilities || []) out.push(...(plain(a) ? ability(Grants.resolve(a, test), new Set((g.abilities || []).map(x => x && x.id))) : ["An ability should be an object."]));
    return out;
  }
  const HERO = { name: "Tester", cls: "fighter", sub: "champion", race: "human", bg: "soldier" };
  const plays = o => { try { for (const level of [1, 20]) { const s = makeCharacter(Object.assign({}, HERO, o, { level })), p = trial(s); if (p.length) return p; } return []; } catch (e) { return ["It does not work on a character: " + e.message]; } };
  const basics = d => [...text(d, "name", 60, true), ...text(d, "text", 1000)];
  /* Checks a definition, then tries it on a character. It is in the live lists while that happens. */
  const checked = (id, first, o) => d => { const bad = first(d); if (bad.length) return bad; const K = KINDS[id], had = own[id].find(x => x.id === d.id); K.on(d); try { return plays(o(d)); } finally { K.off(d.id); if (had) K.on(had); } };
  /* Adding to a live list, and taking it out again. Built-in entries cannot be replaced. */
  const into = (list, make) => ({ on: d => { const l = list(); if (Object.hasOwn(l, d.id) && !l[d.id].mine) throw new Error("That id belongs to the app."); l[d.id] = Object.assign(make(d), { id: d.id, mine: 1, own: 1 }); }, off: id => { const l = list(); if (l[id] && l[id].mine) delete l[id]; } });

  /* ---------- the kinds, in the order they are loaded: later ones may use earlier ones ---------- */
  add("race", { one: "race", many: "Races", store: "races", about: d => Grants.words(d.grants),
    ...into(() => RACES, d => ({ name: d.name, text: d.text || Grants.words(d.grants), size: d.size || "medium", speed: d.speed == null ? 30 : d.speed, dark: d.dark || 0, grants: d.grants })),
    check: d => checked("race", d => [...basics(d), ...(d.size == null ? [] : one(["small", "medium"], d.size, "Size")), ...(d.speed == null ? [] : num(d.speed, 0, 200, "Speed")), ...(d.dark == null ? [] : num(d.dark, 0, 1000, "Darkvision")), ...grants(d.grants, { empty: 1 })], d => ({ race: d.id }))(d),
    example: { name: "Emberkin", text: "Born near a volcano. Shrugs off fire and glows when angry.", size: "medium", speed: 30, dark: 60, grants: { res: ["fire"], abilities: [{ id: "flare", name: "Flare Up", cost: "bonus", side: "self", use: { per: "prof" }, status: { name: "Flaring", rounds: 3, mods: { dmg: "1d4" } } }] } } });
  add("background", { one: "background", many: "Backgrounds", store: "backgrounds", about: d => Grants.words(d.grants),
    ...into(() => BACKGROUNDS, d => ({ name: d.name, text: d.text || Grants.words(d.grants), bonus: d.bonus, grants: d.grants })),
    check: d => checked("background", d => [...basics(d), ...(Array.isArray(d.bonus) && d.bonus.length === 2 && d.bonus[0] !== d.bonus[1] ? listOf(d.bonus, Engine.ABIL, "Bonus") : ["Bonus should name two ability scores, like [\"str\", \"con\"]: +2 to the first, +1 to the second."]), ...grants(d.grants, { empty: 1 })], d => ({ bg: d.id }))(d),
    example: { name: "Lighthouse Keeper", text: "Long nights and good eyes.", bonus: ["wis", "con"], grants: { dark: 60, init: 2 } } });
  add("subclass", { one: "subclass", many: "Subclasses", store: "subclasses", about: d => (CLASSES[d.cls] || { name: "?" }).name + ". " + (d.text || ""),
    on: d => { const l = CLASSES[d.cls].subs; if (Object.hasOwn(l, d.id) && !l[d.id].mine) throw new Error("That id belongs to the app."); l[d.id] = { id: d.id, name: d.name, text: d.text || "", levels: d.levels, own: 1, mine: 1 }; },
    off: id => { for (const c in CLASSES) if (CLASSES[c].subs[id] && CLASSES[c].subs[id].mine) delete CLASSES[c].subs[id]; },
    check: d => checked("subclass", d => { const L = plain(d.levels) ? Object.entries(d.levels) : []; return [...basics(d), ...one(Object.keys(CLASSES), d.cls, "Class (cls)"), ...(L.length ? [] : ["It needs levels, like { \"1\": { \"text\": \"...\", \"grants\": { ... } } }."]), ...L.flatMap(([n, x]) => +n >= 1 && +n <= 20 && Number.isInteger(+n) && plain(x) ? [...text(x, "text", 1000), ...grants(x.grants)].map(m => `Level ${n}: ${m}`) : [`“${n}” is not a level from 1 to 20.`])]; }, d => ({ cls: d.cls, sub: d.id }))(d),
    example: { name: "Oath of the Lantern", cls: "paladin", text: "Carries a light that hurts what hides from it.", levels: { 1: { text: "Weapon hits burn with a little light.", grants: { damage: [["1", "radiant"]], dark: 60 } }, 5: { text: "Lantern burst.", grants: { abilities: [{ id: "burst", name: "Lantern Burst", cost: "action", range: 0, magical: 1, use: { per: 2 }, save: { stat: "con", dc: "cha", half: true }, dmg: [["4d6+cha", "radiant"]], area: { shape: "aura", size: 15, self: 1, selective: 1 } }] } }, 11: { text: "Harder to frighten.", grants: { saveAdv: ["frightened"], ac: 1 } } } } });
  add("feat", { one: "feat", many: "Feats", store: "feats", about: d => Grants.words(d.grants),
    ...into(() => FEATS, d => ({ name: d.name, group: "Yours", text: d.text || Grants.words(d.grants), min: d.min || 1, after: s => { Grants.apply(s, d.grants, d.id); } })),
    check: d => checked("feat", d => [...basics(d), ...(d.min == null ? [] : num(d.min, 1, 20, "Lowest level (min)")), ...grants(d.grants, { late: "A feat" })], d => ({ feats: [d.id] }))(d),
    example: { name: "Shield of Spite", text: "Whoever hits you up close gets hurt too.", min: 4, grants: { ac: 1, abilities: [{ id: "spite", name: "Spite", cost: "reaction", when: "rebuke", range: 5, save: { stat: "dex", dc: "con", half: true }, dmg: [["1d8+prof", "force"]] }] } } });
  add("feature", { one: "feature", many: "Features", store: "features", about: d => Grants.words(d.grants),
    check: d => { const bad = [...basics(d), ...grants(d.grants)]; return bad.length ? bad : plays({ extras: [d] }); },
    example: { name: "Frost Breath", text: "Breathes frost in a cone.", grants: { res: ["cold"], abilities: [{ id: "breath", name: "Frost Breath", cost: "action", range: 0, magical: 1, use: { recharge: 5 }, save: { stat: "con", dc: "con", half: true }, dmg: [["3d6+level", "cold"]], area: { shape: "cone", size: 15, self: 1 } }] } } });
  const RARITY = ["Common", "Uncommon", "Rare", "Very rare", "Legendary"];
  add("item", { one: "item", many: "Items", store: "items", about: d => Grants.words(d.grants), on: d => { if (Items.get(d.id)) Items.dropOwn(d.id); Items.addOwn(d); }, off: id => Items.dropOwn(id),
    check: d => checked("item", d => [...basics(d), ...one(Items.SLOTS, d.slot || "", "Slot"), ...one(RARITY, d.rarity || "Common", "Rarity"), ...(d.plus == null ? [] : num(d.plus, 0, 3, "Plus")), ...(d.plus && !["weapon", "bow"].includes(d.slot) ? ["Only a weapon or a bow can have a plus."] : []), ...(d.plus && d.grants == null ? [] : grants(d.grants, { late: "An item", empty: !!d.plus }))], d => ({ items: [[d.id, 1]] }))(d),
    example: { name: "Storm Pennant", text: "Lightning jumps from the flag once a fight.", slot: "held", rarity: "Rare", att: 1, grants: { init: 1, abilities: [{ id: "bolt", name: "Pennant Bolt", cost: "action", range: 60, magical: 1, use: { per: 1 }, save: { stat: "dex", dc: 14, half: true }, dmg: [["6d6", "lightning"]] }] } } });
  add("creature", { one: "creature", many: "Creatures", store: "custom", about: s => `CR ${Describe.crText(s.cr) || "?"} ${s.size} ${s.type}, AC ${s.ac}, ${s.hp} hit points`, check: sheet,
    example: { name: "Marsh Lurker", kind: "monster", size: "medium", type: "beast", ac: 13, hp: 27, speed: 30, swim: 30, cr: 1, abil: { str: 15, dex: 14, con: 13, int: 3, wis: 12, cha: 5 }, traits: { packTactics: 1 }, abilities: [{ id: "bite", name: "Bite", cost: "action", attack: 4, weapon: true, melee: true, range: 5, dmg: [["1d8+2", "piercing"]], rider: { save: { stat: "str", dc: 12 }, status: { name: "Prone", conds: ["prone"], until: "stand", rounds: 99 } } }] } });
  add("character", { one: "character", many: "Characters", store: "custom", about: s => `Level ${s.level} ${s.race || ""} ${s.cls || ""}`.replace(/ +/g, " "),
    ready: (d, say) => {                                            // a short recipe becomes a full sheet
      if (Array.isArray(d.abilities) && d.abil) { const b = d.built, lost = plain(b) ? missing(b) : []; if (b && (!plain(b) || !CLASSES[b.cls] || lost.length)) { delete d.built; if (lost.length) say(`It was made with ${lost.join(" and ")}, which you do not have. The character works, but its weapons and armour cannot be changed.`); } return d; }
      const lost = missing(d); if (!CLASSES[d.cls]) throw new Error(`“${d.cls}” is not a class. It can be: ${Object.keys(CLASSES).join(", ")}.`); if (lost.length) throw new Error(`It needs ${lost.join(" and ")}, which you do not have.`);
      return Object.assign(makeCharacter(d), { id: d.id });
    },
    check: s => [...(s.level >= 1 && s.level <= 20 ? [] : ["A character needs a level from 1 to 20."]), ...(plain(s.built) && Array.isArray(s.built.extras) ? s.built.extras.flatMap(x => plain(x) ? grants(x.grants) : ["An extra feature should be an object."]) : []), ...sheet(s)],
    example: { name: "Mira Quickstep", cls: "rogue", level: 5, race: "halfling", bg: "criminal", weapon: "shortswords", feats: ["alert"], items: [["healing", 2]] } });
  add("kit", { one: "kit", many: "Kits", store: "kits", about: d => Items.words(d.items), ready: d => ({ id: d.id, name: d.name, text: "Made by you", items: d.items }),
    check: d => [...text(d, "name", 40, true), ...(!Array.isArray(d.items) || !d.items.length ? ["It has no items."] : d.items.flatMap(x => !Array.isArray(x) || !Items.get(x[0]) ? [`“${Array.isArray(x) ? x[0] : x}” is not an item here.`] : num(x[1], 1, 20, "How many " + x[0])))],
    example: { name: "Cave kit", items: [["healing", 2], ["net", 1], ["alchemist-fire", 2]] } });
  add("map", { one: "map", many: "Maps", store: "maps", about: d => `${d.rows[0].length} x ${d.rows.length} squares`,
    on: d => { KINDS.map.off(d.id); MAPS.push({ id: d.id, name: d.name, text: d.text || "Made by you.", light: d.light || "bright", rows: d.rows, ...(d.hazard ? { hazard: d.hazard } : {}), mine: 1 }); }, off: id => { const i = MAPS.findIndex(m => m.id === id && m.mine); if (i >= 0) MAPS.splice(i, 1); },
    check: d => { const r = d.rows, bad = [...basics(d), ...(d.light == null ? [] : one(LIGHTS, d.light, "Light")), ...(d.hazard == null ? [] : damage([d.hazard], "Hazard"))]; if (!Array.isArray(r) || r.length < 6 || r.length > 100 || !r.every(x => typeof x === "string" && x.length === r[0].length && x.length >= 6 && x.length <= 100)) return bad.concat("Rows should be 6 to 100 lines of text, all equally long, 6 to 100 squares wide."); const odd = r.join("").match(/[^.#~o^xsw+]/); if (odd) bad.push(`“${odd[0]}” is not a kind of square. Use . floor, # wall, ~ difficult, o cover, ^ fire, x chasm, s shallow water, w deep water, + door.`); if ((r.join("").match(/[^#x]/g) || []).length < 12) bad.push("There is not enough floor to stand on."); return bad; },
    example: { name: "Two rooms", text: "A door between two rooms.", light: "bright", rows: ["################", "#......#.......#", "#......#.......#", "#..o...+...~...#", "#......#...~...#", "#......#.......#", "################"] } });
  add("fight", { one: "fight", many: "Saved fights", store: "scenes", about: d => (d.st.sides || []).map(s => s.reduce((a, e) => a + e[1], 0)).join(" against "),
    check: d => { const s = d.st; if (!plain(s) || !Array.isArray(s.sides) || s.sides.length !== 2) return ["A fight needs st.sides with two teams, like [[[\"quick:fighter:3\", 1]], [[\"goblin\", 4]]]."]; const o = text(d, "name", 80, true); for (const e of s.sides.flat()) if (!Array.isArray(e) || typeof e[0] !== "string" || !A.sheet(e[0])) o.push(`“${Array.isArray(e) ? e[0] : e}” is not a creature or character here.`); else o.push(...num(e[1], 1, 30, "How many " + e[0])); if (s.map && s.map !== "custom" && !MAPS.some(m => m.id === s.map)) o.push(`The map “${s.map}” is not here.`); if (s.map === "custom" || s.rows) o.push(...KINDS.map.check({ name: "x", rows: s.rows })); return o; },
    example: { name: "Goblins at the bridge", st: { sides: [[["quick:fighter:3", 1], ["quick:cleric:3", 1]], [["goblin", 5]]], map: "bridge" } } });
  const ORDER = Object.keys(KINDS);

  /* Own races, classes and so on that a character asks for but are not here. */
  function missing(b) {
    const o = []; if (b.race && !Object.hasOwn(RACES, b.race)) o.push(`the race “${b.race}”`); if (b.bg && !Object.hasOwn(BACKGROUNDS, b.bg)) o.push(`the background “${b.bg}”`);
    if (b.sub && CLASSES[b.cls] && !Object.hasOwn(CLASSES[b.cls].subs, b.sub)) o.push(`the subclass “${b.sub}”`);
    for (const f of [].concat(b.feats || [], b.bought || [])) if (!Object.hasOwn(FEATS, f)) o.push(`the feat “${f}”`); for (const i of b.items || []) if (!Array.isArray(i) || !Items.get(i[0])) o.push(`the item “${i[0]}”`);
    return o;
  }

  /* ---------- keeping ---------- */
  const isPc = s => s.kind === "pc" || !!s.level;
  const nameOf = (kind, d) => kind === "fight" ? d.name : d.id;
  function store(kind) {
    const key = KINDS[kind].store; if (key === "custom") return A.keep("custom", own.creature.concat(own.character));
    A.keep(key, kind === "fight" ? own.fight.map(({ name, st }) => ({ name, st })) : own[kind]);
  }
  /* Saved content is checked lightly on every start: one broken entry must not stop the app. */
  function init(app) {
    A = app; const list = k => { const v = A.load(KINDS[k].store, []); return Array.isArray(v) ? v.filter(plain) : []; };
    for (const k of ORDER) {
      own[k] = k === "creature" || k === "character" ? list(k).filter(s => isPc(s) === (k === "character") && usable(s)) : k === "fight" ? list(k).filter(x => x.st).map(x => ({ id: x.name, name: x.name, st: x.st })) : k === "kit" ? Gear.valid(list(k)) : list(k).filter(d => typeof d.id === "string" && d.id.startsWith("my-"));
      own[k] = own[k].filter(d => { try { KINDS[k].on(d); return true; } catch (e) { return false; } });
    }
    Items.mine = own.kit;
  }
  const usable = s => { try { return !Engine.checkSheet(s).length; } catch (e) { return false; } };
  const taken = id => MONSTERS.some(m => m.id === id) || ORDER.some(k => own[k].some(d => d.id === id));
  const freshId = base => { let id = base, n = 2; while (taken(id)) id = base + "-" + n++; return id; };
  function put(kind, d) {
    if (kind === "creature" || kind === "character") { kind = isPc(d) ? "character" : "creature"; for (const k of ["creature", "character"]) own[k] = own[k].filter(x => x.id !== d.id); } else own[kind] = own[kind].filter(x => x.id !== d.id);
    if (kind === "kit") d = KINDS.kit.ready(d);
    KINDS[kind].on(d); own[kind].push(d); if (kind === "fight") own.fight = own.fight.slice(-60); if (kind === "kit") Items.mine = own.kit; store(kind); return d;
  }
  const find = (kind, id) => own[kind].find(d => d.id === id), kindOf = id => ORDER.find(k => find(k, id));
  /* Which of your things mention this id. */
  const mentions = (d, id) => new RegExp("(^|[^\\w-])" + id.replace(/[^\w-]/g, "\\$&") + "(?![\\w-])").test(JSON.stringify(d));
  const users = id => ORDER.flatMap(k => own[k].filter(d => d.id !== id && mentions(d, id)).map(d => d.name));
  function drop(kind, id) { own[kind] = own[kind].filter(d => d.id !== id); KINDS[kind].off(id); if (kind === "kit") Items.mine = own.kit; store(kind); }

  /* ---------- exporting ---------- */
  /* Whatever of yours this needs, and what that needs, first things first. */
  function needs(kind, d) {
    const got = new Map(), look = x => { for (const k of ORDER) for (const y of own[k]) if (k !== "fight" && y !== d && !got.has(k + y.id) && y.id !== d.id && mentions(x, y.id)) { got.set(k + y.id, { kind: k, data: y }); look(y); } };
    look(d); return [...got.values()].sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind));
  }
  const file = (kind, data) => ({ format: FORMAT, version: VERSION, kind, data }), pack = (name, content, more) => Object.assign({ format: FORMAT, version: VERSION, kind: "pack", name, content }, more);
  function out(kind, id) { const d = find(kind, id), more = needs(kind, d); return more.length ? pack(d.name, more.concat({ kind, data: d })) : file(kind, d); }
  const SAVES = ["campaign", "challenge", "day", "setup", "sandbox"];
  const backup = () => pack("Hex Strategy backup", ORDER.flatMap(kind => own[kind].map(data => ({ kind, data }))), { saves: Object.fromEntries(SAVES.map(k => [k, A.load(k, null)]).filter(x => x[1])) });
  function download(v, name) { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([JSON.stringify(v, null, 2)], { type: "application/json" })); a.download = (Importer.slug(name) || "hex-strategy") + ".json"; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); }

  /* ---------- importing ---------- */
  /* "Frost Breath (Recharge 5-6). Each creature in a 15-foot cone..." is read like a line of a stat block. */
  function featureText(t) {
    const m = /^\s*([^.:\n]{2,80})[.:\n]\s*([\s\S]+)$/.exec(t); if (!m) return null;
    const r = Importer.fromText(`Carrier\nMedium humanoid, neutral\nArmor Class 10\nHit Points 10 (3d6)\nSpeed 30 ft.\nSTR DEX CON INT WIS CHA\n10 (+0) 10 (+0) 10 (+0) 10 (+0) 10 (+0) 10 (+0)\nChallenge 1 (200 XP)\nActions\n${m[1].trim()}. ${m[2].replace(/\s+/g, " ").trim()}\n`), s = r.sheet; if (!s) return null;
    const list = (s.abilities || []).filter(a => Importer.slug(a.name || "").includes(Importer.slug(m[1]).slice(0, 12))); if (!list.length) return null;
    return { name: m[1].replace(/\s*\(.*\)/, "").trim(), text: m[2].replace(/\s+/g, " ").trim().slice(0, 1000), grants: { abilities: list } };
  }
  const about = j => Array.isArray(j.abilities) && plain(j.abil);
  /* Turns whatever was given into [{ kind, data, notes }]. */
  function sortOut(j) {
    if (Array.isArray(j)) return j.flatMap(sortOut); if (!plain(j)) throw new Error("That is not something this app can read.");
    if (j.format === FORMAT && j.version > VERSION) throw new Error("That file was made by a newer version of this app.");
    if (j.kind === "pack") { if (!Array.isArray(j.content)) throw new Error("That pack has nothing in it."); return j.content.flatMap(sortOut); }
    if (KINDS[j.kind] && plain(j.data)) return [{ kind: j.kind, data: j.data, notes: [] }];
    if (j.type === "character" && (plain(j.system) || plain(j.data))) { const r = SheetFiles.build(SheetFiles.fromFoundry(j)); if (!r.sheet) throw new Error(r.problems[0]); return [{ kind: "character", data: r.sheet, notes: r.problems }]; }
    if (Array.isArray(j.results)) return j.results.flatMap(sortOut);
    if (about(j)) return [{ kind: isPc(j) ? "character" : "creature", data: j, notes: [] }];
    if (j.hit_points && j.name) { const s = Importer.fromApi(j); return [{ kind: "creature", data: s, notes: [] }]; }
    if (CLASSES[j.cls] && j.level) return [{ kind: "character", data: j, notes: [] }];
    if (j.type === "npc" && j.system) throw new Error("Foundry creatures cannot be read yet. Copy the creature's stat block text and paste that instead.");
    if (j.format === FORMAT || j.kind) throw new Error(`“${j.kind}” is not a kind this app knows. It can be: ${ORDER.join(", ")} or pack.`);
    throw new Error("That file is not from this app and is not a creature this app can read. Press an example below to see what a file should look like.");
  }
  function parse(t) {
    t = String(t).trim(); if (!t) throw new Error("There is nothing to read yet."); if (t.length > 2e7) throw new Error("That file is too big.");
    if (/^[{[]/.test(t)) { let j; try { j = JSON.parse(t); } catch (e) { throw new Error("This is not complete JSON: " + e.message); } return { list: sortOut(j), saves: plain(j.saves) ? j.saves : null }; }
    const hp = /hit points|\bhp\b/i.test(t), r = hp ? Importer.fromText(t) : null; if (r && r.sheet) return { list: [{ kind: isPc(r.sheet) ? "character" : "creature", data: r.sheet, notes: r.problems || [] }], saves: null };
    const f = hp ? null : featureText(t); if (f) return { list: [{ kind: "feature", data: f, notes: ["Read from text, so compare it with the original."] }], saves: null };
    throw new Error(r && r.problems.length ? "That sheet is incomplete. " + r.problems.join(" ") : "No creature or feature was found in that text. A creature needs a name, Armour Class and hit points. A feature needs a name, a full stop, and what it does.");
  }
  /* Same ids inside a pack follow along when something has to be renamed. */
  const rename = (d, from, to) => JSON.parse(JSON.stringify(d).replace(new RegExp("(^|[^\\w-])" + from.replace(/[^\w-]/g, "\\$&") + "(?![\\w-])", "g"), (_, a) => a + to));
  const same = (a, b) => { const s = v => JSON.stringify(v, (_, x) => plain(x) ? Object.fromEntries(Object.entries(x).sort((p, q) => p[0] < q[0] ? -1 : 1)) : x); return s(a) === s(b); };
  /* Reads, cleans and checks. Nothing is saved: the result is a plan for commit(). o.replace: change the ones you already have instead of adding a copy. */
  function read(input, o) {
    o = o || {}; const src = typeof input === "string" ? parse(input) : { list: sortOut(input), saves: plain(input) && plain(input.saves) ? input.saves : null };
    if (src.list.length > 1000) throw new Error("That is more than 1,000 things at once."); if (!src.list.length && !src.saves) throw new Error("There is nothing in that file.");
    let list = src.list.map(e => ({ kind: e.kind, data: tidy(e.data), notes: tidy(e.notes || []) })).sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind));
    const plan = [], used = new Set(), live = [];
    try {
      for (let i = 0; i < list.length; i++) {
        const e = list[i], K = KINDS[e.kind]; let d = e.data; e.problems = []; e.state = "new";
        try {
          if (e.kind === "creature" || e.kind === "character") { for (const a of Array.isArray(d.abilities) ? d.abilities : []) if (plain(a) && a.name && !a.id) a.id = Importer.slug(String(a.name)); if (e.kind === "creature") d = Object.assign({ kind: "monster", res: [], imm: [], vuln: [], ci: [], saves: {}, traits: {}, notes: [], dark: 0, blind: 0 }, d); else if (d.abilities) d.kind = "pc"; }
          const asked = d.id; if (K.ready) { d = K.ready(d, t => e.notes.push(t)); d.id = asked; } e.data = d;
          const name = typeof d.name === "string" && d.name.trim() ? d.name.trim() : ""; if (name) d.name = name;
          if (e.kind === "fight") { d.id = name; if (find("fight", name) && !o.replace) { if (same(find("fight", name), d)) e.state = "same"; else { let n = 2; while (find("fight", `${name} (${n})`)) n++; d.id = d.name = `${name} (${n})`; } } else if (find("fight", name)) e.state = "replaces"; }
          else {
            const was = typeof d.id === "string" ? d.id : "", base = /^my-[\w-]{1,80}$/.test(was) ? was : "my-" + (Importer.slug(was.replace(/^my-/, "") || "") || Importer.slug(name) || e.kind), mine = find(e.kind, base);
            const now = mine && same(Object.assign({}, mine), Object.assign({}, d, { id: base })) ? (e.state = "same", base) : mine && o.replace ? (e.state = "replaces", base) : (() => { let id = base, n = 2; while (taken(id) || used.has(id)) id = base + "-" + n++; return id; })();
            used.add(now); d.id = now;
            if (was && was !== now && was.startsWith("my-")) for (let j = i + 1; j < list.length; j++) list[j].data = rename(list[j].data, was, now);
          }
          if (e.state !== "same") { e.problems = [...new Set(K.check(d))].slice(0, 8); if (!e.problems.length) { const had = find(e.kind, d.id); K.on(d); own[e.kind] = own[e.kind].filter(x => x !== had).concat(d); live.push([e.kind, d, had]); } }
        } catch (err) { e.problems = [err.message]; }
        e.about = ""; if (!e.problems.length) try { e.about = K.about(d); } catch (err) { /* a list line is not worth failing for */ }
        plan.push(e);
      }
    } finally { for (const [k, d, had] of live.reverse()) { KINDS[k].off(d.id); own[k] = own[k].filter(x => x !== d); if (had) { own[k].push(had); KINDS[k].on(had); } } }
    return { list: plan, saves: src.saves ? tidy(Object.fromEntries(SAVES.filter(k => plain(src.saves[k])).map(k => [k, src.saves[k]]))) : null };
  }
  /* Saves everything in a plan that is fine. Returns what was added. */
  function commit(plan, o) {
    const done = plan.list.filter(e => !e.problems.length && e.state !== "same").map(e => ({ kind: e.kind, data: put(e.kind, e.data) }));
    if (plan.saves && o && o.saves) for (const k in plan.saves) A.keep(k, plan.saves[k]);
    return done;
  }
  /* What a creature or character looks like with a feature added. */
  function attach(s, f) {
    const c = copy(s); if (c.built) { const q = makeCharacter(Object.assign({}, c.built, { extras: (c.built.extras || []).filter(x => x.id !== f.id).concat(copy(f)) })); q.id = c.id; return q; }
    if (f.grants.scores || f.grants.known) throw new Error("This feature changes ability scores or known spells, so it only works on characters made in this app.");
    Grants.apply(c, f.grants, f.id); c.features = (c.features || []).concat(f.name + ": " + (f.text || Grants.words(f.grants))); return c;
  }
  return { FORMAT, VERSION, KINDS, ORDER, SAVES, add, init, all: k => own[k], sheets: () => own.creature.concat(own.character), find, kindOf, put, drop, users, freshId, needs, out, file, pack, backup, download, read, commit, attach, sheet, body, ability, grants, tidy };
})();
