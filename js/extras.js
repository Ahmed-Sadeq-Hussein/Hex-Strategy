/* Things that can be handed to a creature before a fight, and the creatures that spells and items call in. */
const LIVELY = (name, size, hp, ac, atk, d) => ({ id: "animated-" + size, name, kind: "monster", size, type: "construct", ac, hp, speed: 30, abil: { str: 10, dex: 12, con: 10, int: 3, wis: 3, cha: 1 }, saves: {}, cr: 1, prof: 2, res: [], imm: ["poison", "psychic"], vuln: [], ci: ["blinded", "charmed", "frightened", "paralyzed", "poisoned"], dark: 0, blind: 30, traits: {}, abilities: [{ id: "slam", name: "Slam", cost: "action", attack: atk, weapon: true, magical: true, melee: true, range: 5, dmg: [[d, "bludgeoning"]] }], notes: [] });
const SUMMONS = {
  "animated-medium": LIVELY("Animated Object", "medium", 40, 13, 5, "2d6+1"), "animated-large": LIVELY("Animated Large Object", "large", 50, 10, 6, "2d10+2"),
  "draconic-spirit": { id: "draconic-spirit", name: "Draconic Spirit", kind: "monster", size: "large", type: "dragon", ac: 19, hp: 50, speed: 30, fly: 60, abil: { str: 19, dex: 14, con: 17, int: 10, wis: 14, cha: 14 }, saves: {}, cr: 5, prof: 3, res: ["acid", "cold", "fire", "lightning", "poison"], imm: [], vuln: [], ci: ["charmed", "frightened", "poisoned"], dark: 60, blind: 30, traits: {},
    abilities: [{ id: "rend", name: "Rend", cost: "action", attack: 8, weapon: true, magical: true, melee: true, range: 10, dmg: [["1d6+9", "piercing"]] }, { id: "breath", name: "Breath Weapon", cost: "bonus", range: 0, magical: true, save: { stat: "dex", dc: 16, half: true }, dmg: [["2d6", "fire"]], area: { shape: "cone", size: 30, self: 1, selective: 1 } }, { id: "multiattack", name: "Multiattack", cost: "action", multi: ["rend", "rend"] }], notes: [] }
};
const horn = (id, name, text, pick, more) => ({ id, name, group: "Items that call allies", text, ability: { id: "item-" + id, name, cost: "action", side: "self", magical: true, use: { per: 1 }, summon: Object.assign({ pick, range: 60, rounds: 100 }, more) } });
/* status: put on the creature as the fight starts. patch: changes its sheet. ability: something it can do. */
const VARIANT = (id, name, text, steps, f) => ({ id: "v-" + id, name, group: "Variants", text, patch: s => { f(s); if (s.cr != null && !s.level) { const L = [0, 0.125, 0.25, 0.5, ...Array.from({ length: 30 }, (_, i) => i + 1)], i = L.indexOf(s.cr); if (i >= 0 && steps) { s.cr = L[Math.max(0, Math.min(L.length - 1, i + steps))]; const m = MONSTERS.find(q => q.cr === s.cr && q.xp); s.xp = m ? m.xp : s.xp; } } } });
const armed_ = (s, f) => { for (const a of s.abilities) if (a.weapon && a.attack != null && !a.multi) f(a); }, more_ = (s, k, ...v) => { s[k] = [...new Set([...(s[k] || []), ...v])]; }, extra_ = (s, d, t) => armed_(s, a => a.dmg.push([d, t])), DC_ = s => 10 + Math.max(1, Engine.mod(s.abil.con)) + (s.prof || 2) - 2;
const BUFFS = [
  VARIANT("elite", "Elite", "Double hit points, +1 AC, +2 to hit and save DCs. Two steps up in challenge", 2, s => { s.hp *= 2; s.ac++; for (const a of s.abilities) { if (a.attack != null) a.attack += 2; if (a.save) a.save.dc += 2; if (a.zone && a.zone.save) a.zone.save.dc += 2; } }),
  VARIANT("minion", "Minion", "A quarter of the hit points. Two steps down in challenge", -2, s => { s.hp = Math.max(1, Math.floor(s.hp / 4)); }),
  VARIANT("fiery", "Fiery", "+1d6 fire on every hit, immune to fire, bursts when killed", 1, s => { extra_(s, "1d6", "fire"); more_(s, "imm", "fire"); s.traits = Object.assign({}, s.traits, { deathBurst: { radius: 5, save: { dc: DC_(s), stat: "dex" }, dmg: [["2d6", "fire"]], half: 1 } }); }),
  VARIANT("frost", "Frostbound", "+1d6 cold on every hit, immune to cold, weak to fire, chills everyone beside it", 1, s => { extra_(s, "1d6", "cold"); more_(s, "imm", "cold"); more_(s, "vuln", "fire"); s.innate = (s.innate || []).concat({ name: "Bitter Cold", radius: 5, startOnly: 1, save: { stat: "con", dc: DC_(s) }, dmg: [["1d6", "cold"]] }); }),
  VARIANT("venomous", "Venomous", "+1d6 poison on every hit, immune to poison", 1, s => { extra_(s, "1d6", "poison"); more_(s, "imm", "poison"); more_(s, "ci", "poisoned"); }),
  VARIANT("spectral", "Spectral", "Undead. Flies, resists nonmagical weapons, deals necrotic damage", 1, s => { s.type = "undead"; s.fly = Math.max(s.fly || 0, 40); more_(s, "res", "nonmagical"); more_(s, "imm", "poison", "necrotic"); more_(s, "ci", "poisoned", "prone", "grappled", "restrained"); armed_(s, a => { a.magical = true; if (a.dmg[0]) a.dmg[0][1] = "necrotic"; }); }),
  VARIANT("skeletal", "Skeletal", "Undead. Immune to poison, weak to bludgeoning", 0, s => { s.type = "undead"; more_(s, "imm", "poison"); more_(s, "vuln", "bludgeoning"); more_(s, "ci", "poisoned", "exhaustion"); }),
  VARIANT("dracolich", "Dracolich", "For a dragon: undead, resists magic, +2d6 necrotic on every bite and claw, immune to most conditions", 2, s => { s.type = "undead"; extra_(s, "2d6", "necrotic"); more_(s, "res", "necrotic"); more_(s, "imm", "poison"); more_(s, "ci", "charmed", "exhaustion", "frightened", "paralyzed", "poisoned"); s.traits = Object.assign({}, s.traits, { magicRes: 1 }); }),
  VARIANT("brute", "Brute", "Half again as many hit points, +1d8 melee damage, -2 AC", 1, s => { s.hp = Math.floor(s.hp * 1.5); s.ac -= 2; armed_(s, a => { if (a.melee && a.dmg[0]) a.dmg.push(["1d8", a.dmg[0][1]]); }); }),
  VARIANT("swift", "Swift", "+20 feet of speed, +2 AC, Disengages or hides as a bonus action", 1, s => { s.speed += 20; if (s.fly) s.fly += 20; s.ac += 2; s.traits = Object.assign({}, s.traits, { nimble: 1 }); }),
  VARIANT("webspinner", "Web-spinner", "Sprays webs that stay on the map (recharges on 5-6)", 1, s => { const dc = DC_(s); s.abilities.push({ id: "v-web", name: "Web Spray", cost: "action", range: 40, use: { recharge: 5 }, area: { shape: "cube", size: 15 }, zone: { any: 1, left: 10, difficult: 1, late: 1, burns: 1, look: "web", save: { stat: "dex", dc }, status: { name: "Webbed", conds: ["restrained"], escape: dc } } }); }),
  VARIANT("warlord", "Warlord", "Aura: allies within 20 feet add 1d4 to attacks and saves", 1, s => { s.innate = (s.innate || []).concat({ name: "Warlord", radius: 20, follow: 1, look: "boon", ally: { mods: { atkDice: "1d4", saveDice: "1d4" } } }); }),
  { id: "bless", name: "Bless", group: "Blessings", text: "+1d4 to hit and to saves", status: { name: "Blessed", mods: { atkDice: "1d4", saveDice: "1d4" } } },
  { id: "haste", name: "Haste", group: "Blessings", text: "+2 AC, double speed, one extra attack", status: { name: "Hasted", mods: { ac: 2, speed: 2, hasteAct: 1, saveAdv: ["dex"] } } },
  { id: "shield-of-faith", name: "Shield of Faith", group: "Blessings", text: "+2 AC", status: { name: "Shield of Faith", mods: { ac: 2 } } },
  { id: "mage-armour", name: "Mage Armour", group: "Blessings", text: "AC becomes 13 + Dexterity if that is better", patch: s => { s.ac = Math.max(s.ac, 13 + Engine.mod(s.abil.dex)); } },
  { id: "aid", name: "Aid", group: "Blessings", text: "+5 hit points", patch: s => { s.hp += 5; } },
  { id: "false-life", name: "False Life", group: "Blessings", text: "1d4+4 temporary hit points", status: { name: "False Life", temp: "1d4+4" } },
  { id: "heroism", name: "Heroism", group: "Blessings", text: "3 temporary hit points every turn, cannot be frightened", status: { name: "Heroism", tempTurn: 3 }, patch: s => { s.ci = [...new Set([...(s.ci || []), "frightened"])]; } },
  { id: "inspired", name: "Inspired", group: "Blessings", text: "One near miss becomes a hit (+1d8)", status: { name: "Inspired", mods: { atkDice: "1d8" }, once: 1 } },
  { id: "magic-weapon", name: "Magic Weapon", group: "Blessings", text: "+1 to hit and damage, counts as magical", status: { name: "Magic Weapon", mods: { atk: 1, dmg: "1" } }, patch: s => s.abilities.forEach(a => { if (a.weapon) a.magical = true; }) },
  { id: "stoneskin", name: "Stoneskin", group: "Blessings", text: "Halves damage from nonmagical weapons", status: { name: "Stoneskin", mods: { resist: ["nonmagical"] } } },
  { id: "elements", name: "Protection from Energy", group: "Blessings", text: "Halves acid, cold, fire, lightning and thunder (the spell protects from one)", status: { name: "Protected", mods: { resist: ["acid", "cold", "fire", "lightning", "thunder"] } } },
  { id: "blur", name: "Blur", group: "Blessings", text: "Attacks against it have disadvantage", status: { name: "Blurred", mods: { disAgainst: 1 } } },
  { id: "invisible", name: "Greater Invisibility", group: "Blessings", text: "Unseen even while attacking", status: { name: "Invisible", conds: ["invisible"] } },
  { id: "foresight", name: "Foresight", group: "Blessings", text: "Advantage on attacks and saves, disadvantage against it", status: { name: "Foresight", mods: { advAtk: 1, disAgainst: 1, saveAdv: ["str", "dex", "con", "int", "wis", "cha"] } } },
  { id: "fly", name: "Fly", group: "Blessings", text: "Flies at 60 feet a turn", patch: s => { s.fly = Math.max(60, s.fly || 0); } },
  { id: "gills", name: "Gills and fins", group: "Blessings", text: "Swims at 40 feet a turn and fights normally in deep water", patch: s => { s.swim = Math.max(40, s.swim || 0); } },
  { id: "enlarge", name: "Enlarge", group: "Blessings", text: "One size bigger, +1d4 weapon damage", status: { name: "Enlarged", mods: { dmg: "1d4" } }, patch: s => { const z = Object.keys(Engine.SIZE_RANK).sort((a, b) => Engine.SIZE_RANK[a] - Engine.SIZE_RANK[b]); s.size = z[Math.min(z.length - 1, z.indexOf(s.size) + 1)]; } },
  { id: "death-ward", name: "Death Ward", group: "Blessings", text: "The first time it would fall, it stays at 1 hit point", patch: s => { s.traits = Object.assign({}, s.traits, { relentless: 1 }); } },
  { id: "tough", name: "Twice as tough", group: "Blessings", text: "Double hit points", patch: s => { s.hp *= 2; } },
  { id: "poisoned", name: "Poisoned", group: "Curses", text: "Disadvantage on attacks", status: { name: "Poisoned", conds: ["poisoned"] } },
  { id: "bane", name: "Bane", group: "Curses", text: "-1d4 to hit and to saves", status: { name: "Baned", mods: { atkDice: "-1d4", saveDice: "-1d4" } } },
  { id: "slow", name: "Slow", group: "Curses", text: "Half speed, -2 AC, one attack a turn", status: { name: "Slowed", mods: { ac: -2, speed: 0.5, dexSave: -2, oneAttack: 1, noReact: 1 } } },
  { id: "outlined", name: "Faerie Fire", group: "Curses", text: "Attacks against it have advantage", status: { name: "Outlined", mods: { advAgainst: 1 } } },
  { id: "blinded", name: "Blinded", group: "Curses", text: "Cannot see for 3 rounds", status: { name: "Blinded", conds: ["blinded"], rounds: 3 } },
  { id: "asleep", name: "Asleep", group: "Curses", text: "Sleeps until hurt or shaken awake", status: { name: "Asleep", conds: ["unconscious"], endOnDmg: 1, wake: 1 } },
  { id: "wounded", name: "Wounded", group: "Curses", text: "Starts at half its hit points", hurt: 0.5 },
  { id: "spent", name: "Spent", group: "Curses", text: "Spell slots and limited abilities are used up", patch: s => { s.abilities = s.abilities.filter(a => !(a.use && (a.use.per || a.use.res)) || s.abilities.some(b => b.multi && b.multi.includes(a.id))); for (const k in s.pools || {}) s.pools[k] = 0; } },
  horn("onyx-dog", "Onyx Dog", "A figurine that turns into a mastiff", [["mastiff", 1]]),
  horn("wolf-whistle", "Wolf Whistle", "Calls 3 wolves (an item made for this app)", [["wolf", 3]]),
  horn("elemental-gem", "Elemental Gem", "Shatters to release an elemental", [["fire-elemental", 1], ["earth-elemental", 1], ["air-elemental", 1], ["water-elemental", 1]]),
  horn("valhalla", "Horn of Valhalla", "7 berserkers answer (silver horn, average roll)", [["berserker", 7]], { range: 60 })
];
/* Boss phases: something changes once, when the boss is half dead (or first drops). */
const PHASE = (id, name, text, f) => ({ id: "ph-" + id, name, group: "Boss phases", text, patch: s => { s.phase = Object.assign({ name, at: 0.5 }, f(s, Math.max(1, Math.round((s.cr != null ? s.cr : s.level) || 1)))); } });
const HELP = { undead: ["skeleton", 4, "ghast", 3], beast: ["wolf", 3, "dire-wolf", 3], dragon: ["kobold", 5, "guard", 6], fiend: ["imp", 2, "hell-hound", 2], construct: ["flying-sword", 3, "animated-armor", 3], goblin: ["goblin", 4, "bugbear", 3], "": ["cultist", 4, "veteran", 2] };
BUFFS.push(
  PHASE("rage", "Enraged", "At half health: advantage on attacks and extra damage, but easier to hit", (s, c) => ({ text: "It attacks recklessly", status: { name: "Enraged", rounds: 100, mods: { advAtk: 1, dmg: String(Math.max(1, Math.min(6, 1 + (c >> 2)))), advAgainst: 1 } } })),
  PHASE("second", "Second form", "The first time it would fall, it rises with half its hit points and shakes everything off", () => ({ at: 0, text: "It rises again, stronger", heal: 0.5, shed: 1, status: { name: "Second form", rounds: 100, mods: { ac: 1, atkDice: "1d4" } } })),
  PHASE("burst", "Eruption", "At half health: a burst that hurts everyone within 20 feet, and its limited attacks come back", (s, c) => ({ text: "Power erupts from it", burst: { radius: 20, save: { stat: "con", dc: DC_(s) }, dmg: [[Math.max(1, Math.min(12, Math.ceil(c * 0.6))) + "d6", "force"]] } })),
  PHASE("shell", "Hardened shell", "At half health: a quarter of its hit points as a shield, and it halves all damage for 2 rounds", () => ({ text: "Its hide turns to stone", temp: 0.25, status: { name: "Hardened", rounds: 2, mods: { resist: "acid bludgeoning cold fire force lightning necrotic piercing poison psychic radiant slashing thunder".split(" ") } } })),
  PHASE("help", "Calls for help", "At half health: reinforcements that suit it arrive", (s, c) => { const h = /goblin/i.test(s.name) ? HELP.goblin : HELP[Object.keys(HELP).find(k => k && s.type.startsWith(k)) || ""], k = c >= 5 ? 2 : 0; return { text: "Reinforcements arrive", summon: { pick: [[h[k], h[k + 1]]], range: 60, rounds: 100 } }; })
);
/* Lairs: the room takes one action as each round begins, chosen by whoever the lair belongs to. */
const LAIR = (id, name, text, f) => ({ id: "lr-" + id, name, group: "Lairs", text, patch: s => { const c = Math.max(1, Math.round(s.cr || s.level || 1)), dc = Math.max(11, DC_(s) - 1), n = Math.max(1, Math.min(6, Math.ceil(c / 3))); for (const a of f(n, dc)) s.abilities.push(Object.assign({ cost: "lair", range: 120, magical: true }, a, { id: "lair-" + id + "-" + a.id })); } });
BUFFS.push(
  LAIR("fire", "Volcanic lair", "Each round: a jet of fire, or choking smoke", (n, dc) => [{ id: "jet", name: "Magma Jet", area: { shape: "sphere", size: 5, selective: 1 }, save: { stat: "dex", dc, half: true }, dmg: [[n + "d6", "fire"]] }, { id: "smoke", name: "Choking Smoke", area: { shape: "sphere", size: 10, selective: 1 }, save: { stat: "con", dc }, status: { name: "Choking", conds: ["poisoned"], rounds: 1 } }]),
  LAIR("roots", "Living roots", "Each round: roots grab someone, or thorns cover the ground", (n, dc) => [{ id: "grab", name: "Grasping Roots", save: { stat: "str", dc }, status: { name: "Rooted", conds: ["restrained"], escape: dc, saveEnds: "str" } }, { id: "thorns", name: "Thorn Patch", area: { shape: "sphere", size: 10 }, zone: { left: 1, difficult: 1, late: 1, step: 1, ground: 1, look: "spikes", dmg: [["1d4", "piercing"]] } }]),
  LAIR("crypt", "Cursed crypt", "Each round: a draining chill, or a voice that frightens", (n, dc) => [{ id: "chill", name: "Grave Chill", save: { stat: "con", dc, half: true }, dmg: [[n + "d8", "necrotic"]] }, { id: "voice", name: "Whispers", area: { shape: "sphere", size: 10, selective: 1 }, save: { stat: "wis", dc }, status: { name: "Haunted", conds: ["frightened"], rounds: 1 } }]),
  LAIR("quake", "Shaking cavern", "Each round: rocks fall, or the ground throws people down", (n, dc) => [{ id: "rocks", name: "Falling Rocks", area: { shape: "sphere", size: 5, selective: 1 }, save: { stat: "dex", dc, half: true }, dmg: [[n + "d8", "bludgeoning"]] }, { id: "tremor", name: "Tremor", area: { shape: "sphere", size: 15, selective: 1 }, save: { stat: "dex", dc }, status: { name: "Prone", conds: ["prone"], until: "stand", rounds: 99 } }]),
  LAIR("storm", "Storm-wracked peak", "Each round: lightning strikes, or fog rolls in", (n, dc) => [{ id: "bolt", name: "Lightning Strike", save: { stat: "dex", dc, half: true }, dmg: [[(n + 1) + "d6", "lightning"]] }, { id: "gust", name: "Howling Gust", area: { shape: "sphere", size: 10, selective: 1 }, save: { stat: "str", dc }, status: { name: "Buffeted", mods: { speed: 0.5, disAtk: 1 }, rounds: 1 } }])
);
const Extras = (() => {
  /* A buff, "item:id:how many", or "kit:id". */
  function buff(id) {
    const [k, a, n] = String(id).split(":");
    if (k === "arm") return Arms.buff(id);
    if (k === "feat") return Object.hasOwn(FEATS, a) && id === "feat:" + a ? { id, name: FEATS[a].name, text: [FEATS[a].text, featFor(FEATS[a])].filter(Boolean).join(" "), feat: FEATS[a].id } : undefined;
    if (k === "item") { const i = Items.get(a), c = Math.max(1, Math.min(20, +n || 1)); return i ? { id, name: (c > 1 ? c + " x " : "") + i.name, text: i.text, items: [[a, c]] } : undefined; }
    if (k === "kit") { const q = Items.kit(a); return q ? { id, name: q.name, text: Items.words(q.items), items: q.items, kit: 1 } : undefined; }
    if (k === "tip") return Tips.buff(id);
    return BUFFS.find(b => b.id === id);
  }
  /* A copy of the sheet with its starting effects, and the statuses to apply when the fight begins. */
  function dress(sheet, ids, rules) {
    const arms = (ids || []).filter(t => Arms.is(t) && Arms.buff(t));
    if (arms.length) { if (sheet.built) sheet = Object.assign(makeCharacter(Arms.fit(sheet.built, arms)), { id: sheet.id + "+" + arms.join("+") }); ids = ids.filter(t => !Arms.is(t)); }
    // Feats that were bought are part of the character too.
    const learnt = (ids || []).filter(t => String(t).startsWith("feat:") && buff(t)), lost = [];
    if (learnt.length) {
      ids = ids.filter(t => !learnt.includes(t));
      if (!sheet.built) for (const t of learnt) lost.push([t, "only for characters made in this app"]);
      else { sheet = Object.assign(makeCharacter(Object.assign({}, sheet.built, { bought: featIds(learnt.map(t => t.slice(5))) })), { id: sheet.id + "+" + learnt.join("+") }); for (const [f, why] of sheet.featsUnused || []) { const t = learnt.find(t => FEATS[t.slice(5)].id === f); if (t) lost.push([t, why]); } }
    }
    // Without magic, a character goes back to what they are without their magic items.
    if (rules && rules.noMagic && sheet.built && (sheet.built.items || []).some(([i]) => (Items.get(i) || {}).magic)) sheet = Object.assign(makeCharacter(Object.assign({}, sheet.built, { items: sheet.built.items.filter(([i]) => !(Items.get(i) || {}).magic) })), { id: sheet.id });
    if (rules && rules.feats && sheet.built && !(sheet.built.feats || []).length) sheet = Object.assign(makeCharacter(Object.assign({}, sheet.built, { items: rules.noMagic ? (sheet.built.items || []).filter(([i]) => !(Items.get(i) || {}).magic) : sheet.built.items, feats: FEAT_PICKS[sheet.built.cls] })), { id: sheet.id });
    const list = [...new Set(ids || [])].map(buff).filter(Boolean);
    if (!list.length) return { sheet, start: [], unused: lost.concat(sheet.unused || []) };
    const s = JSON.parse(JSON.stringify(sheet));
    s.id += "+" + list.map(b => b.id).join("+"); const tags = list.filter(b => !b.items || b.kit).map(b => b.name), loose = list.length - tags.length; if (loose) tags.push(loose > 1 ? loose + " items" : list.find(b => b.items && !b.kit).name); s.name += " (" + tags.join(", ") + ")";
    const unused = Items.equip(s, list.flatMap(b => b.items || []), rules);
    for (const b of list) { if (b.patch) b.patch(s); if (b.ability) s.abilities.push(JSON.parse(JSON.stringify(b.ability))); }
    for (const b of list) if (b.hurt) s.startHp = Math.max(1, Math.floor(s.hp * b.hurt));
    if (!s.abilities.length) s.abilities.push({ id: "fists", name: "Unarmed strike", cost: "action", attack: 2, weapon: true, melee: true, range: 5, dmg: [["1", "bludgeoning"]] });
    return { sheet: s, start: list.filter(b => b.status).map(b => b.status), unused: lost.concat(unused) };
  }
  /* Every sheet that the summoning abilities on these sides could need. */
  function book(sides, find) {
    const out = {};
    for (const s of sides.flat()) { for (const a of s.abilities || []) if (a.shape) for (const id of a.shape.pick) { const x = find(id); if (x) out[id] = x; } if (s.phase && s.phase.summon) for (const [id] of s.phase.summon.pick) { const x = find(id); if (x) out[id] = x; } }
    for (const s of sides.flat()) for (const a of s.abilities || []) if (a.summon) for (const [id] of a.summon.pick) if (!out[id] && !(a.summon.sheets && a.summon.sheets[id])) { const x = SUMMONS[id] || find(id); if (x) out[id] = x; }
    return out;
  }
  return { buff, dress, book, name: id => (buff(id) || {}).name };
})();
