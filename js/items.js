/* Magic items, adventuring gear and kits. Numbers follow the free rules (SRD 5.1, CC-BY-4.0) unless an item says `own`.
   slot = where it is worn (one each, two rings); att = needs attunement (three at most); n = how many uses one gives. */
const Items = (() => {
  const mod = x => Math.floor((x - 10) / 2), ALL6 = ["str", "dex", "con", "int", "wis", "cha"], cap = s => s[0].toUpperCase() + s.slice(1);
  const L = [], add = (id, name, slot, rarity, text, f, o) => L.push(Object.assign({ id, name, slot, rarity, text, f, kind: slot === "potion" ? "Potions and oils" : slot === "gear" ? "Adventuring gear" : /^(weapon|bow|hands2)$/.test(slot) ? "Weapons" : /^(armour|shield)$/.test(slot) ? "Armour and shields" : slot === "wand" ? "Wands and staffs" : "Worn and carried", magic: slot !== "gear" }, o));
  const A = { att: 1 }, OWN = { own: 1 }, AOWN = { att: 1, own: 1 };

  /* --- changing a sheet --- */
  const singles = s => s.abilities.filter(a => a.weapon && a.attack != null && !a.multi && !a.item);
  /* The weapon an item replaces: a character's own weapon, or a monster's best attack of that sort. */
  function arm(s, how) {
    const all = singles(s), far = how === "bow", w = all.find(a => a.id === "w");
    if (how === "fist") return all.filter(a => a.id === "fist");
    if (s.kind === "pc") { if (w && !!w.melee === !far) return [w, ...(far ? [] : all.filter(a => a.id === "javelin" && a.thrown && a.plus != null && a.name.startsWith(w.name)))]; return all.filter(a => (far ? ["sidearm", "javelin"] : ["blade"]).includes(a.id)).slice(0, 1); }
    return all.filter(a => !!a.melee === !far && !/bite|claw|tail|gore|hoof|hooves|horn|slam|tentacle|sting|talon|beak|ram|fist|constrict|tusk|touch|pseudopod/i.test(a.name)).sort((a, b) => Engine.dice(b.dmg[0] ? b.dmg[0][0] : "0").avg - Engine.dice(a.dmg[0] ? a.dmg[0][0] : "0").avg).slice(0, 1);
  }
  const plus = (a, n) => { if (n) { a.attack += n; if (a.dmg && a.dmg[0]) a.dmg[0][0] += (n > 0 ? "+" : "") + n; } };
  function enchant(a, n) { plus(a, Math.max(0, n - (a.plus || 0))); a.plus = Math.max(a.plus || 0, n); a.magical = true; }
  const weapon = (n, more, how) => s => { const w = arm(s, how || "blade"); if (!w.length) return how === "bow" ? "nothing to shoot or throw" : how === "fist" ? "does not fight unarmed" : "no weapon to replace"; for (const a of w) { enchant(a, n); if (more) more(a, s); } };
  const rider = (d, t) => a => a.dmg.push([d, t]);
  const armour = (n, more) => s => { const d = Math.max(0, n - (s.plusArmour || 0)); s.ac += d; s.plusArmour = Math.max(s.plusArmour || 0, n); if (more) more(s); };
  const res = (...t) => s => { s.res = [...new Set([...(s.res || []), ...t])]; };
  const trait = o => s => { Object.assign(s.traits, o); };
  const saves = n => s => { s.saves = s.saves || {}; for (const k of ALL6) s.saves[k] = (s.saves[k] == null ? mod(s.abil[k]) : s.saves[k]) + n; };
  function strength(s, to) {
    const a = mod(s.abil.str), d = mod(to) - a; if (to <= s.abil.str) return "already that strong";
    const dx = mod(s.abil.dex); s.abil.str = to; if (s.saves && s.saves.str != null) s.saves.str += d;
    for (const w of singles(s)) if (w.id === "javelin" && !w.thrown) plus(w, Math.max(a + d, dx) - Math.max(a, dx)); else if ((w.melee || w.thrown) && !w.finesse && w.id !== "fist") plus(w, d);
  }
  function health(s, to) {
    const d = mod(to) - mod(s.abil.con); if (to <= s.abil.con) return "already that tough";
    s.abil.con = to; if (s.saves && s.saves.con != null) s.saves.con += d; s.hp += d * (s.level || Math.max(1, Math.round(s.hp / 9)));
  }
  const casting = (atk, dc) => s => { let n = 0; for (const a of s.abilities) if (a.spell != null && !a.item) { n++; if (a.attack != null) a.attack += atk; if (dc) for (const q of [a.save, a.zone && a.zone.save]) if (q) q.dc += dc; } if (!n) return "casts no spells"; };
  const both = (...f) => (s, it, n) => { let bad = null; for (const g of f) bad = g(s, it, n) || bad; return bad; };
  const always = st => s => { s.always = (s.always || []).concat(st); };
  const aura = z => s => { s.innate = (s.innate || []).concat(z); };
  /* Things that are used in the fight. */
  const put = (s, a) => { a.item = 1; let id = a.id, n = 2; while (s.abilities.some(x => x.id === a.id)) a.id = id + "-" + n++; s.abilities.push(a); };
  const use = o => (s, it, n) => put(s, Object.assign({ id: "item-" + it.id, name: it.name, cost: "action", magical: it.magic || undefined, range: 5 }, JSON.parse(JSON.stringify(o)), { use: { per: (o.per || 1) * n } }));
  const drink = (status, o) => (s, it, n) => put(s, Object.assign({ id: "potion-" + it.id, name: it.name, cost: (s.abilities.find(a => a.id === "potion") || {}).cost || "action", side: "self", range: 5, use: { per: n }, status: Object.assign({ rounds: 100, name: it.name.replace(/^Potion of /, "") }, status) }, o));
  const heal = d => (s, it, n) => { const p = d === "2d4+2" && s.abilities.find(a => a.id === "potion"); if (p) p.use.per += n; else put(s, { id: "potion-" + it.id, name: it.name, cost: (s.abilities.find(a => a.id === "potion") || {}).cost || "action", side: "ally", range: 5, use: { per: n }, heal: d }); };
  /* A spell stored in an item. dc 0 means the wielder's own save DC. */
  const own = s => Math.max(10, ...s.abilities.filter(a => a.spell != null && !a.item).map(a => (a.save || (a.zone && a.zone.save) || {}).dc || 0)), hand = s => { const x = s.abilities.find(a => a.spell != null && a.attack != null && !a.item); return x ? x.attack : 5; };
  const cast = (...list) => (s, it, n) => { for (const [name, per, dc, o] of list) for (const a of makeSpell(name, { dc: dc || own(s), atk: (o && o.atk) || hand(s), mod: 3, level: 5, per: per * n })) { if (o) for (const k in o) if (k !== "atk") a[k] = JSON.parse(JSON.stringify(o[k])); a.id = "item-" + it.id + "-" + a.id; a.name = titleCase(name) + " (" + it.name.replace(/^(Wand|Staff|Necklace|Circlet|Helm|Robe|Ring|Oil) of .*/, "$1").toLowerCase() + ")"; put(s, a); } };
  const calls = pick => use({ side: "self", summon: { pick, range: 60, rounds: 100 } });
  const thrown = (dmg, o) => (s, it, n) => put(s, Object.assign({ id: "item-" + it.id, name: it.name, cost: "action", attack: (s.kind === "pc" ? s.prof : 0) + mod(s.abil.dex), melee: false, range: 20, magical: false, dmg, use: { per: n } }, JSON.parse(JSON.stringify(o || {}))));
  const carries = s => s.shield || (s.built && CLASSES[s.built.cls] && handsOf(s.built).w.shield), needShield = f => (s, it, n) => s.kind === "pc" && !carries(s) ? "not carrying a shield" : f(s, it, n);
  const splash = (area, zone, o) => use(Object.assign({ range: 20, area, zone: Object.assign({ any: 1 }, zone) }, o));
  const PRONE = { name: "Prone", conds: ["prone"], until: "stand", rounds: 99 };

  /* --- weapons --- */
  for (const n of [1, 2, 3]) {
    const r = ["", "Uncommon", "Rare", "Very rare"][n];
    add("weapon-" + n, "Weapon +" + n, "weapon", r, `+${n} to hit and damage with a melee weapon`, weapon(n)); add("bow-" + n, "Bow or thrown weapon +" + n, "bow", r, `+${n} to hit and damage at range`, weapon(n, null, "bow"));
    add("wraps-" + n, "Fighting Wraps +" + n, "hands2", r, `+${n} to hit and damage with unarmed strikes`, weapon(n, null, "fist"), OWN);
    add("armour-" + n, "Armour +" + n, "armour", ["", "Rare", "Very rare", "Legendary"][n], `+${n} AC`, armour(n));
    add("shield-" + n, "Shield +" + n, "shield", r, `+${n} AC on top of the shield`, s => { if (s.kind === "pc" && !carries(s)) return "not carrying a shield"; s.ac += n; });
    add("wand-war-" + n, "Wand of the War Mage +" + n, "wand", r, `+${n} to hit with spells`, casting(n, 0), A);
  }
  add("flame-tongue", "Flame Tongue", "weapon", "Rare", "+2d6 fire damage on every hit", weapon(0, rider("2d6", "fire")), A);
  add("frost-brand", "Frost Brand", "weapon", "Very rare", "+1d6 cold damage, and resists fire", both(weapon(0, rider("1d6", "cold")), res("fire")), A);
  add("vicious", "Vicious Weapon", "weapon", "Rare", "+2d6 damage on a critical hit", weapon(0, a => { a.critDmg = ["2d6", a.dmg[0][1]]; }));
  add("dragon-slayer", "Dragon Slayer", "weapon", "Rare", "+1, and +3d6 damage against dragons", weapon(1, a => { a.vs = [["dragon"], "3d6", a.dmg[0][1]]; }));
  add("giant-slayer", "Giant Slayer", "weapon", "Rare", "+1, and +2d6 damage against giants", weapon(1, a => { a.vs = [["giant"], "2d6", a.dmg[0][1]]; }));
  add("mace-disruption", "Mace of Disruption", "weapon", "Rare", "+2d6 radiant damage against undead and fiends", weapon(0, a => { a.vs = [["undead", "fiend"], "2d6", "radiant"]; }), A);
  add("mace-smiting", "Mace of Smiting", "weapon", "Rare", "+1, and +2d6 damage on a critical hit", weapon(1, a => { a.critDmg = ["2d6", "bludgeoning"]; }));
  add("mace-terror", "Mace of Terror", "weapon", "Rare", "Three times, foes within 30 feet must save (Wisdom, DC 15) or run away", both(weapon(0), (s, it, n) => use({ per: 3, range: 0, save: { stat: "wis", dc: 15 }, area: { shape: "aura", size: 30, self: 1, selective: 1 }, status: { name: "Terrified", conds: ["frightened", "fleeing"], saveEnds: 1 } })(s, { id: "mace-terror", name: "Wave of Terror", magic: 1 }, 1)), A);
  add("sun-blade", "Sun Blade", "weapon", "Rare", "+2, deals radiant damage, and +1d8 against undead", weapon(2, a => { a.dmg[0][1] = "radiant"; a.vs = [["undead"], "1d8", "radiant"]; }), A);
  add("holy-avenger", "Holy Avenger", "weapon", "Legendary", "+3, +2d10 radiant against undead and fiends, and allies within 10 feet get advantage on saves (the real one: only against magic)", both(weapon(3, a => { a.vs = [["undead", "fiend"], "2d10", "radiant"]; }), aura({ name: "Holy Avenger", radius: 10, look: "holy", ally: { mods: { saveAdv: ALL6 } } })), A);
  add("life-stealing", "Sword of Life Stealing", "weapon", "Rare", "+3d6 necrotic damage on a critical hit", weapon(0, a => { a.critDmg = ["3d6", "necrotic"]; }), A);
  add("wounding", "Sword of Wounding", "weapon", "Rare", "Wounds bleed for 1d4 a turn until a Constitution save (DC 15)", weapon(0, a => { if (!a.rider) a.rider = { status: { name: "Bleeding", dot: ["1d4", "necrotic"], saveEnds: "con", dc: 15 } }; }), A);
  add("sharpness", "Sword of Sharpness", "weapon", "Very rare", "+4d6 damage on a critical hit", weapon(0, a => { a.critDmg = ["4d6", a.dmg[0][1]]; }), A);
  add("vorpal", "Vorpal Sword", "weapon", "Legendary", "+3, and +6d8 damage on a critical hit (beheading is left out)", weapon(3, a => { a.critDmg = ["6d8", a.dmg[0][1]]; }), A);
  add("nine-lives", "Nine Lives Stealer", "weapon", "Very rare", "+2 (the instant kill is left out)", weapon(2), A);
  add("defender", "Defender", "weapon", "Legendary", "+3, all used to attack", weapon(3), A);
  add("warning", "Weapon of Warning", "weapon", "Uncommon", "Advantage on initiative, and never surprised", trait({ initAdv: 1, alert: 1 }), A);
  add("venom-dagger", "Dagger of Venom", "weapon", "Rare", "+1, and one poisoned strike: 2d10 poison (Constitution, DC 15)", both(weapon(1), (s) => { const w = arm(s, "blade")[0]; if (w) put(s, Object.assign(JSON.parse(JSON.stringify(w)), { id: "item-venom", name: "Venom Strike", use: { per: 1 }, rider: { save: { stat: "con", dc: 15 }, dmg: [["2d10", "poison"]], status: { name: "Poisoned", conds: ["poisoned"] } } })); }));
  add("thunder-staff", "Staff of Thunder and Lightning", "weapon", "Very rare", "+2, plus one lightning bolt (9d6, DC 17)", both(weapon(2), s => put(s, { id: "item-stafflightning", name: "Lightning Strike", cost: "action", magical: true, range: 0, use: { per: 1 }, save: { stat: "dex", dc: 17, half: true }, dmg: [["9d6", "lightning"]], area: { shape: "line", size: 120, width: 5, self: 1 } })), A);
  add("staff-striking", "Staff of Striking", "weapon", "Very rare", "+3 (its charges are left out)", weapon(3), A);
  add("giant-slaying-arrow", "Arrow of Dragon Slaying", "gear", "Very rare", "One shot: +6d10 against a dragon (Constitution, DC 17, for half)", (s, it, n) => { const w = arm(s, "bow")[0]; if (!w) return "nothing to shoot"; put(s, Object.assign(JSON.parse(JSON.stringify(w)), { id: "item-slaying", name: "Arrow of Dragon Slaying", magical: true, use: { per: n }, vs: [["dragon"], "6d10", "piercing"] })); }, { magic: true, many: 1 });
  add("oathbow", "Oathbow", "bow", "Very rare", "+3d6 damage (assumes the target is the sworn enemy)", weapon(0, rider("3d6", "piercing"), "bow"), A);
  add("lightning-javelin", "Javelin of Lightning", "gear", "Uncommon", "Once: a 120-foot bolt, 4d6 lightning (Dexterity, DC 13)", use({ range: 0, save: { stat: "dex", dc: 13, half: true }, dmg: [["4d6", "lightning"]], area: { shape: "line", size: 120, width: 5, self: 1 } }), { magic: true, many: 1 });
  add("dwarven-thrower", "Dwarven Thrower", "weapon", "Very rare", "+3, can be thrown 20/60 feet for +1d8 (+2d8 against giants)", both(weapon(3), s => { const w = arm(s, "blade")[0]; if (w) { put(s, Object.assign(JSON.parse(JSON.stringify(w)), { id: "item-thrower", name: "Dwarven Thrower", melee: false, range: 20, long: 60, dmg: w.dmg.concat([["1d8", w.dmg[0][1]]]), vs: [["giant"], "1d8", w.dmg[0][1]] })); } }), A);

  /* --- armour --- */
  add("adamantine", "Adamantine Armour", "armour", "Uncommon", "Critical hits against the wearer become normal hits", trait({ noCrit: 1 }));
  add("dwarven-plate", "Dwarven Plate", "armour", "Very rare", "+2 AC", armour(2)); add("elven-chain", "Elven Chain", "armour", "Rare", "+1 AC", armour(1));
  add("invulnerability", "Armour of Invulnerability", "armour", "Legendary", "Resists nonmagical weapons, and can ignore them for one fight", both(res("nonmagical"), use({ side: "self", status: { name: "Invulnerable", mods: { resist: ["nonmagical"] } } })), A);
  add("dragon-scale", "Red Dragon Scale Mail", "armour", "Very rare", "+1 AC and resists fire", armour(1, res("fire")), A);
  for (const [t, n] of [["fire", "Fire"], ["cold", "Cold"], ["lightning", "Lightning"], ["acid", "Acid"], ["poison", "Poison"], ["necrotic", "Necrotic"]]) {
    add("armour-" + t, "Armour of " + n + " Resistance", "armour", "Rare", "Resists " + t, res(t), A); add("ring-" + t, "Ring of " + n + " Resistance", "ring", "Rare", "Resists " + t, res(t), A);
    add("resist-" + t, "Potion of " + n + " Resistance", "potion", "Uncommon", "Resists " + t + " for the fight", drink({ mods: { resist: [t] } }));
  }
  add("archmagi", "Robe of the Archmagi", "armour", "Legendary", "Base AC 15, advantage on saves against magic, +2 to spell attacks and save DC", both(s => { if (!s.abilities.some(a => a.spell != null)) return "casts no spells"; if (s.built && ["sorcerer", "wizard"].includes(s.built.cls)) s.ac += 2; else s.ac = Math.max(s.ac, 15 + mod(s.abil.dex)); s.traits.magicRes = 1; }, casting(2, 2)), A);
  add("animated-shield", "Animated Shield", "shield", "Very rare", "+2 AC with both hands free (assumes it is already up)", s => { if (carries(s)) return "already carrying a shield"; s.ac += 2; }, A);
  add("spellguard", "Spellguard Shield", "shield", "Very rare", "Advantage on saves against magic", needShield(trait({ magicRes: 1 })), A);

  /* --- worn --- */
  add("cloak-protection", "Cloak of Protection", "cloak", "Uncommon", "+1 AC and saves", both(s => { s.ac++; }, saves(1)), A); add("ring-protection", "Ring of Protection", "ring", "Rare", "+1 AC and saves", both(s => { s.ac++; }, saves(1)), A);
  add("displacement", "Cloak of Displacement", "cloak", "Rare", "Attacks have disadvantage until it is hurt; comes back each turn", trait({ displaced: 1 }), A);
  add("spell-mantle", "Mantle of Spell Resistance", "cloak", "Rare", "Advantage on saves against magic", trait({ magicRes: 1 }), A);
  add("ring-evasion", "Ring of Evasion", "ring", "Rare", "Avoids damage on a successful Dexterity save", trait({ evasion: 1 }), A);
  add("free-action", "Ring of Free Action", "ring", "Rare", "Cannot be paralysed or restrained (only by magic, in the real rules)", s => { s.ci = [...new Set([...(s.ci || []), "paralyzed", "restrained"])]; }, A);
  add("ring-ram", "Ring of the Ram", "ring", "Rare", "Three times: +7 to hit, 2d10 force at 60 feet", use({ per: 3, attack: 7, melee: false, range: 60, dmg: [["2d10", "force"]] }), A);
  add("amulet-health", "Amulet of Health", "neck", "Rare", "Constitution becomes 19", s => health(s, 19), A);
  add("fireball-necklace", "Necklace of Fireballs", "neck", "Rare", "Three beads, each a fireball (DC 15)", cast(["fireball", 3, 15, { range: 60 }]));
  add("wound-closure", "Periapt of Wound Closure", "neck", "Uncommon", "Fights on once at 1 hit point instead of falling (simplified)", trait({ relentless: 1 }), A);
  add("poison-periapt", "Periapt of Proof against Poison", "neck", "Rare", "Immune to poison", s => { s.imm = [...new Set([...(s.imm || []), "poison"])]; s.ci = [...new Set([...(s.ci || []), "poisoned"])]; });
  add("brooch", "Brooch of Shielding", "neck", "Uncommon", "Resists force damage", res("force"), A);
  add("luckstone", "Stone of Good Luck", "", "Uncommon", "+1 to saves", saves(1), A);
  add("ogre-gauntlets", "Gauntlets of Ogre Power", "hands", "Uncommon", "Strength becomes 19", s => strength(s, 19), A);
  for (const [k, n, v, r] of [["hill", "Hill", 21, "Rare"], ["frost", "Frost", 23, "Very rare"], ["fire", "Fire", 25, "Very rare"], ["cloud", "Cloud", 27, "Legendary"], ["storm", "Storm", 29, "Legendary"]]) add("belt-" + k, `Belt of ${n} Giant Strength`, "belt", r, "Strength becomes " + v, s => strength(s, v), A);
  add("bracers-defence", "Bracers of Defence", "wrists", "Rare", "+2 AC without armour or shield", s => { if (carries(s)) return "carrying a shield"; if (s.metal || (s.built && !["mage", "monk", "barb"].includes(CLASSES[s.built.cls].armour))) return "wearing armour"; s.ac += 2; }, A);
  add("bracers-archery", "Bracers of Archery", "wrists", "Uncommon", "+2 damage with bows", s => { const w = singles(s).filter(a => !a.melee && /bow/i.test(a.name)); if (!w.length) return "no bow"; w.forEach(a => { a.dmg[0][0] += "+2"; }); }, A);
  add("speed-boots", "Boots of Speed", "feet", "Rare", "Doubles walking speed (assumes they are already on)", s => { s.speed *= 2; }, A);
  add("winged-boots", "Winged Boots", "feet", "Uncommon", "Flies at walking speed", s => { s.fly = Math.max(s.fly || 0, s.speed); }, A);
  add("swim-ring", "Ring of Swimming", "ring", "Uncommon", "Swims at 40 feet", s => { s.swim = Math.max(s.swim || 0, 40); });
  add("manta-cloak", "Cloak of the Manta Ray", "cloak", "Uncommon", "Swims at 60 feet", s => { s.swim = Math.max(s.swim || 0, 60); });
  add("broom", "Broom of Flying", "", "Uncommon", "Flies at 50 feet", s => { s.fly = Math.max(s.fly || 0, 50); });
  add("circlet", "Circlet of Blasting", "head", "Uncommon", "One scorching ray (+5 to hit)", cast(["scorching ray", 1, 0, { atk: 5 }]));
  add("brilliance", "Helm of Brilliance", "head", "Very rare", "Resists fire, +1d6 fire damage, two fireballs and a wall of fire (DC 18)", both(res("fire"), weapon(0, rider("1d6", "fire")), cast(["fireball", 2, 18], ["wall of fire", 1, 18])), A);
  add("gem-brightness", "Gem of Brightness", "", "Uncommon", "Five times: blinds one creature (Constitution, DC 15)", use({ per: 5, range: 60, save: { stat: "con", dc: 15 }, status: { name: "Blinded", conds: ["blinded"], saveEnds: 1 } }));
  add("ioun-protection", "Ioun Stone of Protection", "", "Rare", "+1 AC", s => { s.ac++; }, A); add("ioun-strength", "Ioun Stone of Strength", "", "Very rare", "+2 Strength, up to 20", s => strength(s, Math.min(20, s.abil.str + 2)), A); add("ioun-fortitude", "Ioun Stone of Fortitude", "", "Very rare", "+2 Constitution, up to 20", s => health(s, Math.min(20, s.abil.con + 2)), A);
  add("pearl", "Pearl of Power", "", "Uncommon", "One extra spell slot, up to level 3", s => { let l = 3; while (l && !(s.pools && s.pools["slot" + l])) l--; if (!l) return "has no spell slots"; s.pools["slot" + l]++; }, A);
  add("haunting-pipes", "Pipes of Haunting", "", "Uncommon", "Three times: foes within 30 feet are frightened (Wisdom, DC 15)", use({ per: 3, range: 0, save: { stat: "wis", dc: 15 }, area: { shape: "aura", size: 30, self: 1, selective: 1 }, status: { name: "Frightened", conds: ["frightened"], saveEnds: 1 } }));
  add("blasting-horn", "Horn of Blasting", "", "Rare", "Once: 5d6 thunder in a 30-foot cone (Constitution, DC 15)", use({ range: 0, save: { stat: "con", dc: 15, half: true }, dmg: [["5d6", "thunder"]], area: { shape: "cone", size: 30, self: 1 } }));
  add("entangling-rope", "Rope of Entanglement", "", "Rare", "Ties up a creature within 20 feet (Dexterity, DC 15)", use({ per: 3, range: 20, save: { stat: "dex", dc: 15 }, status: { name: "Tied up", conds: ["restrained"], escape: 15 } }));
  add("smoking-bottle", "Eversmoking Bottle", "", "Uncommon", "Fills a 60-foot radius with smoke nobody can see through", use({ range: 0, area: { shape: "aura", size: 60, self: 1 }, zone: { any: 1, obscure: 1, left: 100, look: "fog" } }));
  add("golden-lions", "Golden Lions", "", "Rare", "Two figurines that turn into lions", calls([["lion", 2]])); add("bronze-griffon", "Bronze Griffon", "", "Rare", "A figurine that turns into a griffon", calls([["griffon", 1]])); add("marble-elephant", "Marble Elephant", "", "Rare", "A figurine that turns into an elephant", calls([["elephant", 1]]));

  /* --- wands and staffs --- */
  add("wand-missiles", "Wand of Magic Missiles", "held", "Uncommon", "Seven castings of magic missile", cast(["magic missile", 7]), { kind: "Wands and staffs" });
  add("wand-web", "Wand of Web", "held", "Uncommon", "Seven webs that stay on the map (DC 15)", cast(["web", 7, 15]), { kind: "Wands and staffs", att: 1 });
  add("wand-fireballs", "Wand of Fireballs", "held", "Rare", "Seven fireballs (DC 15)", cast(["fireball", 7, 15]), { kind: "Wands and staffs", att: 1 });
  add("wand-lightning", "Wand of Lightning Bolts", "held", "Rare", "Seven lightning bolts (DC 15)", cast(["lightning bolt", 7, 15]), { kind: "Wands and staffs", att: 1 });
  add("wand-paralysis", "Wand of Paralysis", "held", "Rare", "Seven rays that paralyse (Constitution, DC 15)", use({ per: 7, range: 60, save: { stat: "con", dc: 15 }, status: { name: "Paralysed", conds: ["paralyzed"], saveEnds: 1 } }), { kind: "Wands and staffs", att: 1 });
  add("wand-fear", "Wand of Fear", "held", "Rare", "Three 60-foot cones of terror (Wisdom, DC 15)", use({ per: 3, range: 0, save: { stat: "wis", dc: 15 }, area: { shape: "cone", size: 60, self: 1 }, status: { name: "Terrified", conds: ["frightened", "fleeing"], saveEnds: 1 } }), { kind: "Wands and staffs", att: 1 });
  add("wand-binding", "Wand of Binding", "held", "Rare", "Hold Monster and Hold Person, once each (DC 17)", cast(["hold monster", 1, 17], ["hold person", 1, 17]), { kind: "Wands and staffs", att: 1 });
  add("staff-fire", "Staff of Fire", "held", "Very rare", "Resists fire. Two fireballs and a wall of fire", both(res("fire"), cast(["fireball", 2], ["wall of fire", 1])), { kind: "Wands and staffs", att: 1 });
  add("staff-frost", "Staff of Frost", "held", "Very rare", "Resists cold. Cone of cold, ice storm and fog cloud, once each", both(res("cold"), cast(["cone of cold", 1], ["ice storm", 1], ["fog cloud", 1])), { kind: "Wands and staffs", att: 1 });
  add("staff-healing", "Staff of Healing", "held", "Rare", "One mass cure wounds and five cure wounds", cast(["mass cure wounds", 1], ["cure wounds", 5]), { kind: "Wands and staffs", att: 1 });
  add("staff-swarm", "Staff of Swarming Insects", "held", "Rare", "Two insect plagues", cast(["insect plague", 2]), { kind: "Wands and staffs", att: 1 });
  add("staff-woodlands", "Staff of the Woodlands", "held", "Rare", "+2 to spell attacks and one wall of thorns", both(casting(2, 0), cast(["wall of thorns", 1])), { kind: "Wands and staffs", att: 1 });
  add("staff-power", "Staff of Power", "held", "Very rare", "+2 AC, saves and spell attacks. Two cones of cold and two fireballs (10d6)", both(s => { s.ac += 2; }, saves(2), casting(2, 0), cast(["cone of cold", 2], ["fireball", 2, 0, { dmg: [["10d6", "fire"]] }])), { kind: "Wands and staffs", att: 1 });
  for (const [sp, l] of [["bless", 1], ["web", 2], ["fireball", 3], ["spirit guardians", 3], ["wall of fire", 4], ["cone of cold", 5]]) add("scroll-" + sp.replace(/ /g, "-"), "Scroll of " + titleCase(sp), "gear", l < 2 ? "Common" : l < 4 ? "Uncommon" : "Rare", `One casting (DC ${l < 3 ? 13 : l < 5 ? 15 : 17}), for anyone who casts spells`, (s, it, n) => { if (!s.abilities.some(a => a.spell != null)) return "casts no spells"; cast([sp, 1, l < 3 ? 13 : l < 5 ? 15 : 17])(s, { id: it.id, name: "scroll" }, n); }, { kind: "Wands and staffs", magic: true, many: 1 });

  /* --- potions and oils --- */
  add("healing", "Potion of Healing", "potion", "Common", "Heals 2d4+2", heal("2d4+2")); add("greater-healing", "Potion of Greater Healing", "potion", "Uncommon", "Heals 4d4+4", heal("4d4+4")); add("superior-healing", "Potion of Superior Healing", "potion", "Rare", "Heals 8d4+8", heal("8d4+8")); add("supreme-healing", "Potion of Supreme Healing", "potion", "Very rare", "Heals 10d4+20", heal("10d4+20"));
  add("speed", "Potion of Speed", "potion", "Very rare", "Haste for ten rounds, without concentration", drink({ rounds: 10, name: "Hasted", mods: { ac: 2, speed: 2, hasteAct: 1, saveAdv: ["dex"] } }));
  add("heroism", "Potion of Heroism", "potion", "Rare", "10 temporary hit points and +1d4 to hit and saves", drink({ temp: "10", mods: { atkDice: "1d4", saveDice: "1d4" } }));
  add("growth", "Potion of Growth", "potion", "Uncommon", "+1d4 weapon damage for the fight", drink({ mods: { dmg: "1d4" } }));
  for (const [k, n, v, r] of [["hill", "Hill", 21, "Uncommon"], ["frost", "Frost", 23, "Rare"], ["fire", "Fire", 25, "Rare"], ["storm", "Storm", 29, "Legendary"]]) add("strength-" + k, `Potion of ${n} Giant Strength`, "potion", r, `Strength becomes ${v} for the fight`, (s, it, c) => { const d = mod(v) - mod(s.abil.str); if (d <= 0) return "already that strong"; if (!singles(s).some(a => a.melee && !a.finesse)) return "no weapon that uses Strength"; drink({ name: "Giant strength", mods: { atk: d, dmg: String(d), meleeOnly: 1 } })(s, it, c); });
  add("fire-breath", "Potion of Fire Breath", "potion", "Uncommon", "Three breaths: 4d6 fire at 30 feet (Dexterity, DC 13)", use({ per: 3, cost: "bonus", range: 30, save: { stat: "dex", dc: 13, half: true }, dmg: [["4d6", "fire"]] }));
  add("sharp-oil", "Oil of Sharpness", "potion", "Very rare", "Weapon counts as +3 for this fight (already applied)", weapon(3)); add("slippery-oil", "Oil of Slipperiness", "potion", "Uncommon", "Covers a 10-foot square in grease (DC 13)", cast(["grease", 1, 13]));

  /* --- adventuring gear --- */
  add("alchemist-fire", "Alchemist's Fire", "gear", "Common", "Thrown: burns for 1d4 a turn until put out", thrown([["1d4", "fire"]], { eager: 3, status: { name: "Burning", dot: ["1d4", "fire"], escape: 10 } })); add("acid-vial", "Vial of Acid", "gear", "Common", "Thrown: 2d6 acid", thrown([["2d6", "acid"]]));
  add("holy-water", "Holy Water", "gear", "Common", "Thrown: 2d6 radiant, only against undead and fiends", thrown([], { vs: [["undead", "fiend"], "2d6", "radiant"] })); add("net", "Net", "gear", "Common", "Thrown: restrains a large or smaller creature (DC 10 to escape)", thrown([], { eager: 3, range: 5, long: 15, status: { name: "Netted", conds: ["restrained"], escape: 10, maxSize: "large" } }));
  add("caltrops", "Caltrops", "gear", "Common", "Covers a 5-foot square: 1 damage and slowed (Dexterity, DC 15)", splash({ shape: "cube", size: 5 }, { ground: 1, late: 1, left: 100, save: { stat: "dex", dc: 15 }, dmg: [["1", "piercing"]], status: { name: "Sore foot", mods: { speed: 0.67 }, rounds: 10 }, look: "spikes" }, { eager: 4, range: 5 }));
  add("ball-bearings", "Ball Bearings", "gear", "Common", "Covers a 10-foot square: fall prone (Dexterity, DC 10)", splash({ shape: "cube", size: 10 }, { ground: 1, late: 1, left: 100, save: { stat: "dex", dc: 10 }, status: PRONE, look: "grease" }, { eager: 4, range: 5 }));
  add("antitoxin", "Antitoxin", "gear", "Common", "Resists being poisoned (already drunk)", s => { s.traits.saveAdv = [...new Set([...(s.traits.saveAdv || []), "poisoned"])]; });

  /* --- poison for blades and ammunition, and special ammunition ---
     Each use is a copy of the wearer's own attack with something extra. With more than one attack an action, it is part of the usual flurry. */
  function coat(s, it, uses, how, change) {
    const l = singles(s).filter(a => a.id !== "fist" && !a.passive && a.cost === "action"), order = ["w", "javelin", "sidearm", "blade"], rank = a => { const i = s.kind === "pc" ? order.indexOf(a.id) : 9; return i < 0 ? 9 : i; };
    const shoots = a => a.ammo || (s.kind !== "pc" && !a.melee && /bow|gun|pistol|musket|rifle|sling|arrow|bolt/i.test(a.name)), fits = a => how === "ammo" ? shoots(a) : a.dmg && a.dmg[0] && /piercing|slashing/.test(a.dmg[0][1]) && (s.kind === "pc" || !/bite|claw|tail|gore|hoof|hooves|horn|slam|tentacle|sting|talon|beak|tusk|spine/i.test(a.name));
    const w = l.filter(fits).sort((a, b) => rank(a) - rank(b) || Engine.dice(b.dmg[0][0]).avg - Engine.dice(a.dmg[0][0]).avg)[0]; if (!w) return how === "ammo" ? "nothing to load it into" : "no blade or ammunition to coat";
    const label = it.short || it.name.toLowerCase(), hit = Object.assign(JSON.parse(JSON.stringify(w)), { id: "coat-" + it.id, name: `${w.name} (${label})` }); change(hit, s);
    const m = s.abilities.find(a => a.multi && a.cost === "action" && !a.use && !a.item && a.multi.includes(w.id)), n = m ? m.multi.filter(x => x === w.id).length : 1;
    if (!m) { put(s, Object.assign(hit, { use: { per: uses } })); return; }
    hit.passive = 1; put(s, hit); let left = how === "ammo" && it.all ? n : 1;
    put(s, Object.assign(JSON.parse(JSON.stringify(m)), { id: "coated-" + it.id, name: `${m.name} (${label})`, multi: m.multi.map(x => x === w.id && left-- > 0 ? hit.id : x), use: { per: how === "ammo" && it.all ? Math.max(1, Math.ceil(uses / n)) : uses } }));
  }
  const venom = (uses, change) => (s, it, n) => coat(s, it, uses * n, "blade", change), rounds = (uses, change) => (s, it, n) => coat(s, it, uses * n, "ammo", change);
  const POISON = { kind: "Poisons", last: 2 }, AMMO = { kind: "Ammunition", magic: true, all: 1, last: 2 }, con = (dc, half) => ({ stat: "con", dc, ...(half ? { half: true } : {}) });
  add("poison-basic", "Basic Poison", "gear", "Common", "Coats a blade or ammunition for three attacks: +1d4 poison", venom(3, a => a.dmg.push(["1d4", "poison"])), Object.assign({ short: "poisoned" }, POISON));
  add("poison-serpent", "Serpent Venom", "gear", "Uncommon", "Coats a blade or ammunition for one attack: 3d6 poison (Constitution, DC 11, for half)", venom(1, a => { a.rider = { save: con(11, 1), dmg: [["3d6", "poison"]], half: true }; }), POISON);
  add("poison-numbing", "Numbing Sap", "gear", "Uncommon", "Coats a blade or ammunition for two attacks: poisoned (Constitution, DC 13, each turn)", venom(2, a => { a.rider = { save: con(13), status: { name: "Numbed", conds: ["poisoned"], saveEnds: 1 } }; }), Object.assign({ own: 1 }, POISON));
  add("poison-wyvern", "Wyvern Poison", "gear", "Rare", "Coats a blade or ammunition for one attack: 7d6 poison (Constitution, DC 15, for half)", venom(1, a => { a.rider = { save: con(15, 1), dmg: [["7d6", "poison"]], half: true }; }), POISON);
  add("poison-stillblood", "Stillblood", "gear", "Rare", "Coats a blade or ammunition for one attack: paralysed (Constitution, DC 13, each turn)", venom(1, a => { a.rider = { save: con(13), status: { name: "Stillblood", conds: ["paralyzed"], saveEnds: 1 } }; }), Object.assign({ own: 1 }, POISON));
  add("poison-worm", "Purple Worm Poison", "gear", "Very rare", "Coats a blade or ammunition for one attack: 12d6 poison (Constitution, DC 19, for half)", venom(1, a => { a.rider = { save: con(19, 1), dmg: [["12d6", "poison"]], half: true }; }), POISON);
  for (const n of [1, 2, 3]) add("ammo-" + n, "Ammunition +" + n, "gear", ["", "Uncommon", "Rare", "Very rare"][n], `Ten arrows, bolts or bullets: +${n} to hit and damage, on top of the weapon's own bonus`, rounds(10, a => { plus(a, n); a.magical = true; }), Object.assign({ short: "+" + n + " ammunition" }, AMMO));
  for (const [id, name, ty, r, o] of [["fire", "Flame", "fire", "Uncommon"], ["frost", "Frost", "cold", "Uncommon"], ["storm", "Storm", "lightning", "Uncommon"], ["blessed", "Blessed", "radiant", "Rare"]]) add("ammo-" + id, name + " Ammunition", "gear", r, `Ten arrows, bolts or bullets: magical, and +1d6 ${ty} damage`, rounds(10, a => { a.magical = true; a.dmg.push(["1d6", ty]); }), Object.assign({ own: 1, short: name.toLowerCase() + " ammunition" }, AMMO));
  add("ammo-tangle", "Tangling Ammunition", "gear", "Uncommon", "Three arrows, bolts or bullets that burst into cord: restrained (Strength, DC 13; the same to break free)", rounds(3, a => { a.magical = true; a.rider = { save: { stat: "str", dc: 13 }, status: { name: "Tangled", conds: ["restrained"], escape: 13, maxSize: "large" } }; }), Object.assign({}, AMMO, { own: 1, all: 0, short: "tangling ammunition" }));

  /* --- raising the enchantment on one weapon, a step at a time. These come after other items, and poison and ammunition after these, whatever order they were bought in. --- */
  const STEP = { upgrade: 1, magic: true, kind: "Weapon upgrades", last: 1 };
  const temper = (which, none) => Object.assign((s, it, n) => { const l = singles(s).filter(a => which(a, s)); if (!l.length) return none; const top = Math.max(...l.map(a => a.plus || 0)); if (top >= 3) return "already +3"; for (const a of l) enchant(a, Math.min(3, (a.plus || 0) + n)); }, { at: s => Math.max(-1, ...singles(s).filter(a => which(a, s)).map(a => a.plus || 0)) });   // at: the bonus now, or -1 without such a weapon
  const best = s => arm(s, "blade").concat(arm(s, "bow")).sort((a, b) => Engine.dice(b.dmg[0][0]).avg - Engine.dice(a.dmg[0][0]).avg)[0];
  add("temper-main", "Upgrade: Main Weapon", "gear", "Uncommon", "+1 to hit and damage with the main weapon for every step, up to +3 in all", temper((a, s) => s.kind === "pc" ? ["w", "fist"].includes(a.id) || (a.id === "javelin" && a.thrown && a.name.startsWith((s.abilities.find(x => x.id === "w") || {}).name + " (")) : a === best(s), "no weapon to upgrade"), STEP);
  add("temper-off", "Upgrade: Off-hand Weapon", "gear", "Uncommon", "+1 to hit and damage with the weapon in the other hand for every step, up to +3 in all", temper(a => a.id === "off-hand", "nothing in the other hand"), STEP);
  add("temper-spare", "Upgrade: Fallback Weapon", "gear", "Uncommon", "+1 to hit and damage with the fallback weapon for every step, up to +3 in all", temper((a, s) => ["javelin", "sidearm", "blade"].includes(a.id) && !(a.thrown && a.name.startsWith((s.abilities.find(x => x.id === "w") || {}).name + " (")), "no fallback weapon"), STEP);

  /* --- originals, made for this app --- */
  add("rally-banner", "Rallying Banner", "", "Rare", "Aura: allies within 15 feet add 1d4 to attacks and saves", aura({ name: "Rallied", radius: 15, look: "boon", ally: { mods: { atkDice: "1d4", saveDice: "1d4" } } }), AOWN);
  add("warm-censer", "Censer of Warm Light", "", "Rare", "Aura: allies within 15 feet gain 3 temporary hit points every turn", aura({ name: "Warm Light", radius: 15, look: "holy", ally: { tempTurn: 3 } }), AOWN);
  add("storm-drum", "Storm Drum", "", "Rare", "Aura: enemies within 10 feet take 1d6 thunder a turn (Constitution, DC 14, for none)", aura({ name: "Storm Drum", radius: 10, startOnly: 1, save: { stat: "con", dc: 14 }, dmg: [["1d6", "thunder"]] }), AOWN);
  add("smoke-bomb", "Smoke Bomb", "gear", "Common", "Thrown: a 10-foot radius of smoke for 3 rounds", splash({ shape: "sphere", size: 10 }, { obscure: 1, left: 3, look: "fog" }, { range: 30 }), OWN);
  add("web-bomb", "Web Bomb", "gear", "Uncommon", "Thrown: sticky webs in a 15-foot square for 3 rounds (Dexterity, DC 13)", splash({ shape: "cube", size: 15 }, { difficult: 1, burns: 1, left: 3, save: { stat: "dex", dc: 13 }, status: { name: "Webbed", conds: ["restrained"], escape: 13 }, look: "web" }, { range: 30 }), OWN);
  add("oil-barrel", "Burning Oil", "gear", "Common", "Thrown: a 10-foot square burns for 3 rounds, 1d10 fire (Dexterity, DC 12, for half)", splash({ shape: "cube", size: 10 }, { left: 3, save: { stat: "dex", dc: 12 }, half: 1, dmg: [["1d10", "fire"]], look: "fire" }), OWN);
  add("thorn-seeds", "Thorn Seeds", "gear", "Uncommon", "Thrown: a 10-foot radius of spikes for 5 rounds, 2d4 for every step", splash({ shape: "sphere", size: 10 }, { ground: 1, difficult: 1, step: 1, left: 5, dmg: [["2d4", "piercing"]], look: "spikes" }, { range: 30 }), OWN);
  add("frost-flask", "Frost Flask", "gear", "Uncommon", "Thrown: 2d6 cold in a 10-foot radius (Constitution, DC 13) and slick ice for 3 rounds", splash({ shape: "sphere", size: 10 }, { ground: 1, difficult: 1, left: 3, look: "ice" }, { range: 30, save: { stat: "con", dc: 13, half: true }, dmg: [["2d6", "cold"]] }), OWN);

  /* --- more from the free rules --- */
  const reactOf = (when, o) => (s, it, n) => put(s, Object.assign({ id: "item-" + it.id, name: it.name, cost: "reaction", when, range: 5, magical: it.magic || undefined }, JSON.parse(JSON.stringify(o || {}))));
  const daily = (when, per, o) => reactOf(when, Object.assign({ use: { per } }, o));
  const needBlade = f => (s, it, n) => arm(s, "blade").length || arm(s, "fist").length ? f(s, it, n) : "no melee weapon";
  add("scimitar-speed", "Scimitar of Speed", "weapon", "Very rare", "+2, and one more strike as a bonus action", both(weapon(2), s => { const w = arm(s, "blade")[0]; if (w) put(s, Object.assign(JSON.parse(JSON.stringify(w)), { id: "item-speedstrike", name: "Swift Strike", cost: "bonus", follow: undefined, passive: undefined })); }), A);
  add("luck-blade", "Luck Blade", "weapon", "Legendary", "+1 to hit, damage and saves, and one reroll a day (wishes are left out)", both(weapon(1), saves(1), s => { s.traits.second = (s.traits.second || 0) + 1; }), A);
  add("berserker-axe", "Berserker Axe", "weapon", "Rare", "+1, and one extra hit point per level (its curse is left out)", both(weapon(1), s => { s.hp += s.level || Math.max(1, Math.round(s.hp / 9)); }), A);
  add("staff-withering", "Staff of Withering", "weapon", "Rare", "Three times: a strike with +2d10 necrotic damage", needBlade(s => { const w = arm(s, "blade")[0] || arm(s, "fist")[0]; put(s, Object.assign(JSON.parse(JSON.stringify(w)), { id: "item-wither", name: "Withering Strike", cost: "action", passive: undefined, magical: true, use: { per: 3 }, dmg: w.dmg.concat([["2d10", "necrotic"]]) })); }), A);
  add("efreeti-chain", "Efreeti Chain", "armour", "Legendary", "+3 AC and immune to fire", both(armour(3), s => { s.imm = [...new Set([...(s.imm || []), "fire"])]; }), A);
  add("glamoured-leather", "Glamoured Studded Leather", "armour", "Rare", "+1 AC", armour(1));
  add("robe-stars", "Robe of Stars", "cloak", "Very rare", "+1 to saves, and six star-shaped missiles (5d4+5 force each)", both(saves(1), use({ per: 6, range: 120, dmg: [["5d4+5", "force"]] })), A);
  add("scintillating-robe", "Robe of Scintillating Colours", "cloak", "Very rare", "Three times: foes within 30 feet are stunned for a round (Wisdom, DC 15)", use({ per: 3, range: 0, save: { stat: "wis", dc: 15 }, area: { shape: "aura", size: 30, self: 1, selective: 1 }, status: { name: "Dazzled", conds: ["stunned"], rounds: 1 } }), A);
  add("mountebank", "Cape of the Mountebank", "cloak", "Rare", "Once: step up to 500 feet away", cast(["dimension door", 1]));
  add("arachnida", "Cloak of Arachnida", "cloak", "Very rare", "Resists poison, and one web that stays on the map (DC 13)", both(res("poison"), cast(["web", 1, 13])), A);
  add("spell-turning", "Ring of Spell Turning", "ring", "Legendary", "Advantage on saves against magic (sending spells back is left out)", trait({ magicRes: 1 }), A);
  add("shooting-stars", "Ring of Shooting Stars", "ring", "Very rare", "Three shooting stars: 5d4 fire in a 15-foot cube (Dexterity, DC 15, for half)", use({ per: 3, range: 60, save: { stat: "dex", dc: 15, half: true }, dmg: [["5d4", "fire"]], area: { shape: "cube", size: 15 } }), A);
  add("scarab", "Scarab of Protection", "neck", "Legendary", "Advantage on saves against magic", trait({ magicRes: 1 }), A);
  add("missile-gloves", "Gloves of Missile Snaring", "hands", "Uncommon", "Reaction: cuts the damage of a ranged weapon hit by 1d10 plus Dexterity", s => { if (s.traits.deflect) return "already deflects missiles"; s.traits.deflect = "1d10+" + Math.max(0, mod(s.abil.dex)); }, A);
  add("arrow-shield", "Arrow-Catching Shield", "shield", "Rare", "Reaction: ranged attacks on you or an ally within 5 feet have disadvantage (simplified)", needShield(daily("ward", 99, { self: 1, far: 1 })), A);
  add("bead-force", "Bead of Force", "gear", "Rare", "Thrown: 5d4 force in a 10-foot radius (Dexterity, DC 15, for nothing)", use({ range: 60, save: { stat: "dex", dc: 15 }, dmg: [["5d4", "force"]], area: { shape: "sphere", size: 10 } }), { magic: true, many: 1 });
  add("valhalla", "Horn of Valhalla", "", "Rare", "Once: three berserker spirits answer", calls([["berserker", 3]]));
  add("python-staff", "Staff of the Python", "held", "Uncommon", "Turns into a giant constrictor snake", calls([["giant-constrictor-snake", 1]]), { kind: "Wands and staffs", att: 1 });
  add("elemental-gem", "Elemental Gem", "gear", "Uncommon", "Breaks to release an earth or fire elemental", calls([["earth-elemental", 1], ["fire-elemental", 1]]), { magic: true, many: 1 });
  add("invisibility", "Potion of Invisibility", "potion", "Very rare", "Invisible until the drinker attacks", drink({ name: "Hidden", conds: ["invisible"] }));
  add("invulnerability-potion", "Potion of Invulnerability", "potion", "Rare", "Resists all damage for ten rounds", drink({ rounds: 10, mods: { resist: ["all"] } }));

  /* --- things that react, all original --- */
  add("parrying-dagger", "Parrying Dagger", "gear", "Common", "Reaction: +2 AC against a melee hit", needBlade(reactOf("hit", { special: "parry", bonus: 2 })), OWN);
  add("quick-return", "Bracers of the Quick Return", "wrists", "Uncommon", "Reaction: strike back when a melee attack misses you", needBlade(reactOf("missed")), AOWN);
  add("last-embers", "Cloak of Last Embers", "cloak", "Rare", "Reaction, three times: 3d8 fire to whoever hurts you (Dexterity, DC 15, for half)", daily("rebuke", 3, { range: 60, save: { stat: "dex", dc: 15, half: true }, dmg: [["3d8", "fire"]] }), AOWN);
  add("sidestep-ring", "Ring of the Sidestep", "ring", "Uncommon", "Reaction, twice: when hurt, appear up to 20 feet away", daily("slip", 2, { teleport: 20 }), AOWN);
  add("bodyguard-buckler", "Bodyguard's Buckler", "shield", "Uncommon", "Reaction: an attack on an ally within 5 feet has disadvantage", needShield(reactOf("ward")), OWN);
  add("vow-ring", "Vow Ring", "ring", "Rare", "Reaction: take half of a blow meant for an ally within 30 feet", reactOf("guard", { range: 30, take: 1 }), AOWN);
  add("stormglass", "Stormglass Amulet", "neck", "Uncommon", "Reaction, three times: halve acid, cold, fire, lightning or thunder damage", daily("brace", 3), AOWN);
  add("boar-spear", "Boar Spear", "weapon", "Uncommon", "+1. Reaction: strike an enemy as it steps into reach", both(weapon(1), s => arm(s, "blade").length ? reactOf("enter")(s, { id: "boar-spear", name: "Boar Spear", magic: 1 }) : undefined), OWN);
  add("witch-gloves", "Witch-hunter's Gloves", "hands", "Rare", "Reaction: strike anyone who casts a spell within reach", needBlade(reactOf("breaker")), AOWN);
  add("turtle-charm", "Turtle Charm", "", "Common", "Reaction, once: cut a hit by 2d8", daily("soak", 1, { die: "2d8" }), OWN);
  add("second-hourglass", "Hourglass of Second Tries", "", "Rare", "Reroll one missed attack or important failed save", s => { s.traits.second = (s.traits.second || 0) + 1; }, AOWN);
  add("heavy-boots", "Boots of the Anvil", "feet", "Uncommon", "Your opportunity attacks stop people in their tracks", needBlade(trait({ pin: 1 })), OWN);

  /* --- more to throw and drink, original --- */
  add("glue-bomb", "Glue Bomb", "gear", "Uncommon", "Thrown: a 10-foot square of glue for 3 rounds (Strength, DC 13, or stuck)", splash({ shape: "cube", size: 10 }, { ground: 1, difficult: 1, left: 3, save: { stat: "str", dc: 13 }, status: { name: "Glued", conds: ["restrained"], escape: 13 }, look: "grease" }), OWN);
  add("shock-bottle", "Bottled Lightning", "gear", "Uncommon", "Thrown: 3d6 lightning in a 5-foot radius (Dexterity, DC 13, for half)", use({ range: 30, save: { stat: "dex", dc: 13, half: true }, dmg: [["3d6", "lightning"]], area: { shape: "sphere", size: 5 } }), { own: 1, many: 1 });
  add("sleep-dust", "Sleeping Dust", "gear", "Uncommon", "Thrown: puts one creature to sleep until it is hurt (Constitution, DC 13)", use({ range: 20, save: { stat: "con", dc: 13 }, status: { name: "Asleep", conds: ["unconscious"], endOnDmg: 1, wake: 1, saveEnds: 1, not: ["undead", "construct"] } }), { own: 1, many: 1 });
  add("liquid-courage", "Liquid Courage", "potion", "Common", "8 temporary hit points", drink({ name: "Brave", temp: "8" }), OWN);
  add("bear-tonic", "Bear Tonic", "potion", "Uncommon", "Resists bludgeoning, piercing and slashing damage for three rounds", drink({ rounds: 3, mods: { resist: ["bludgeoning", "piercing", "slashing"] } }), OWN);

  const byId = new Map(L.map(i => [i.id, i]));
  /* An item written as data (grants.js). Potions and gear are used up, so carrying more gives more uses. */
  const SLOTS = ["weapon", "bow", "armour", "shield", "cloak", "neck", "hands", "wrists", "belt", "feet", "head", "ring", "held", "potion", "gear", ""];
  function addOwn(d) {
    const g = d.grants || {}, plusTo = d.slot === "weapon" || d.slot === "bow" ? weapon(d.plus || 0, null, d.slot === "bow" ? "bow" : "blade") : null;
    add(d.id, d.name, d.slot || "", d.rarity || "Common", d.text || "", (s, it, n) => { const no = d.slot === "shield" && s.kind === "pc" && !carries(s) ? "not carrying a shield" : plusTo && plusTo(s); if (no) return no; Grants.apply(s, g, d.id, { item: 1, uses: n }); }, { own: 1, mine: 1, magic: d.magic !== false, ...(d.att ? { att: 1 } : {}) });
    byId.set(d.id, L[L.length - 1]);
  }
  function dropOwn(id) { const i = L.findIndex(x => x.id === id && x.mine); if (i >= 0) { L.splice(i, 1); byId.delete(id); } }
  const KITS = [
    { id: "potion-bag", name: "Potion bag", text: "Healing for a long fight", items: [["healing", 4], ["greater-healing", 1]] }, { id: "big-potion-bag", name: "Big potion bag", text: "For tougher days", items: [["greater-healing", 3], ["superior-healing", 1], ["heroism", 1], ["speed", 1]] },
    { id: "plus-1", name: "+1 gear", text: "+1 weapon, bow, armour and wand", items: [["weapon-1", 1], ["bow-1", 1], ["wraps-1", 1], ["armour-1", 1], ["wand-war-1", 1]] }, { id: "plus-2", name: "+2 gear", text: "+2 weapon, bow, armour and wand", items: [["weapon-2", 1], ["bow-2", 1], ["wraps-2", 1], ["armour-2", 1], ["wand-war-2", 1]] }, { id: "plus-3", name: "+3 gear", text: "+3 weapon, bow, armour and wand", items: [["weapon-3", 1], ["bow-3", 1], ["wraps-3", 1], ["armour-3", 1], ["wand-war-3", 1]] },
    { id: "bombs", name: "Bomb satchel", text: "Fire, acid and things that stay on the floor", items: [["alchemist-fire", 2], ["acid-vial", 2], ["oil-barrel", 2], ["frost-flask", 1]] }, { id: "trapper", name: "Trapper's bag", text: "Webs, thorns, nets and caltrops", items: [["web-bomb", 2], ["thorn-seeds", 1], ["caltrops", 2], ["net", 1]] },
    { id: "guardian", name: "Guardian's set", text: "Hard to hurt", items: [["cloak-protection", 1], ["ring-protection", 1], ["adamantine", 1], ["healing", 2]] }, { id: "undead-hunter", name: "Undead hunter", text: "Radiant against the restless dead", items: [["mace-disruption", 1], ["holy-water", 3], ["scroll-spirit-guardians", 1]] }, { id: "dragon-hunter", name: "Dragon hunter", text: "Made for one job", items: [["dragon-slayer", 1], ["giant-slaying-arrow", 2], ["ring-fire", 1], ["resist-fire", 1]] },
    { id: "war-wizard", name: "War wizard", text: "Extra spells and safety", items: [["wand-fireballs", 1], ["wand-war-1", 1], ["pearl", 1], ["cloak-protection", 1]] }, { id: "standard-bearer", name: "Standard bearer", text: "Auras that carry the team", items: [["rally-banner", 1], ["warm-censer", 1], ["healing", 2]] },
    { id: "duellist", name: "Duellist's kit", text: "An answer for every blow", items: [["parrying-dagger", 1], ["quick-return", 1], ["sidestep-ring", 1]] }, { id: "bodyguard", name: "Bodyguard's kit", text: "Keeps somebody else alive", items: [["bodyguard-buckler", 1], ["vow-ring", 1], ["heavy-boots", 1], ["healing", 2]] },
    { id: "witch-hunter", name: "Witch-hunter's kit", text: "For fighting casters", items: [["witch-gloves", 1], ["stormglass", 1], ["scarab", 1], ["sleep-dust", 1]] }, { id: "troublemaker", name: "Troublemaker's bag", text: "Glue, sparks and sleep", items: [["glue-bomb", 2], ["shock-bottle", 2], ["sleep-dust", 1], ["liquid-courage", 1]] }
  ];
  const LIMIT = { ring: 2 }, SLOT = { weapon: "weapon", bow: "bow", hands2: "pair of wraps", armour: "suit of armour", shield: "shield", cloak: "cloak", neck: "necklace", hands: "pair of gloves", wrists: "pair of bracers", belt: "belt", feet: "pair of boots", head: "hat", ring: "ring", wand: "war wand", held: "staff or wand" };
  /* Put items on a sheet (changes it). Returns what could not be used, and why. */
  function equip(s, list, rules) {
    const worn = s.worn = s.worn || { slots: {}, att: 0, list: [] }, skipped = [], sum = new Map();
    for (const [id, n] of list || []) if (byId.has(id)) sum.set(id, (sum.get(id) || 0) + Math.max(1, Math.min(20, n | 0)));
    s.traits = s.traits || {};
    for (const [id, n0] of [...sum].sort((a, b) => (byId.get(a[0]).last || 0) - (byId.get(b[0]).last || 0))) {
      const it = byId.get(id), many = it.slot === "potion" || it.slot === "gear", n = many ? n0 : 1, no = why => skipped.push([id, why]);
      if (rules && rules.noMagic && it.magic) { no("no magic in this fight"); continue; }
      if (!many && worn.list.some(x => x[0] === id)) { no("already has one"); continue; }
      const room = LIMIT[it.slot] || 1; if (!many && it.slot && (worn.slots[it.slot] || 0) >= room) { no("already uses a " + SLOT[it.slot]); continue; }
      if (it.att && worn.att >= 3) { no("only three items can be attuned"); continue; }
      const before = JSON.stringify(s), bad = it.f(s, it, n);
      if (bad && JSON.stringify(s) === before) { no(bad); continue; }
      if (!many && it.slot) worn.slots[it.slot] = (worn.slots[it.slot] || 0) + 1;
      if (it.att) worn.att++; worn.list.push([id, n]);
    }
    return skipped;
  }
  let mine = [];
  const kit = id => KITS.concat(mine).find(k => k.id === id) || null;
  return { LIST: L, KITS, SLOTS, addOwn, dropOwn, coat, get: id => byId.get(id), kit, equip, get mine() { return mine; }, set mine(v) { mine = v; }, words: l => l.filter(([i]) => byId.has(i)).map(([i, n]) => (n > 1 ? n + " x " : "") + byId.get(i).name).join(", ") };
})();

/* Starting kits, three for each class: what is in the hands and what is in the bag. The first is what ready-made characters carry. Everything in them is ordinary gear. */
const STARTERS = (() => {
  const k = (id, name, text, weapon, shield, ...items) => ({ id, name, text, weapon, shield, items: items.map(x => Array.isArray(x) ? x : [x, 1]) }), H = "healing", F = "alchemist-fire", A = "acid-vial", W = "holy-water", N = "net", C = "caltrops", B = "ball-bearings", T = "antitoxin", O = "oil-barrel", S = "smoke-bomb", L = "liquid-courage", D = "parrying-dagger";
  return {
    barbarian: [k("raider", "Raider", "A big axe and something that burns", "greataxe", false, H, [F, 2]), k("bulwark", "Shieldbearer", "An axe, a shield and a strong drink", "battleaxe", true, [H, 2], L), k("breaker", "Breaker", "A maul, and a net to hold them still", "maul", false, H, N, O)],
    bard: [k("performer", "Performer", "A rapier and a few tricks", "rapier", false, H, S, B), k("fencer", "Fencer", "A rapier, with a dagger to turn blows aside", "rapier", false, H, D), k("archer", "Travelling archer", "A bow, and thorns for the road behind", "shortbow", false, H, [C, 2])],
    cleric: [k("priest", "Priest", "Mace, shield and holy water", "mace", true, H, [W, 2]), k("warpriest", "War priest", "Hammer, shield and courage", "warhammer", true, H, L, F), k("healer", "Healer", "A two-handed hammer and a bag full of potions", "warhammer", false, [H, 4], T)],
    druid: [k("hermit", "Hermit", "Staff, wooden shield and an antitoxin", "quarterstaff", true, H, T), k("wanderer", "Wanderer", "A staff in both hands and things to slow a chase", "quarterstaff", false, H, [C, 2], N), k("herbalist", "Herbalist", "Staff, shield and extra potions", "quarterstaff", true, [H, 3])],
    fighter: [k("soldier", "Soldier", "A greatsword and fire to throw", "greatsword", false, H, [F, 2]), k("guard", "Guard", "Longsword, shield and extra potions", "longsword", true, [H, 2], L), k("archer", "Archer", "A longbow, and caltrops to keep them away", "longbow", false, H, [C, 2]), k("duellist", "Duellist", "A rapier and a parrying dagger", "rapier", false, H, D), Object.assign(k("gunner", "Gunner", "A musket, and caltrops to keep them away", "musket", false, H, [C, 2]), { sub: "gunslinger" })],
    monk: [k("pilgrim", "Pilgrim", "Bare hands and a clear head", "unarmed", false, [H, 2], T), k("temple", "Temple guard", "A staff and a net", "quarterstaff", false, H, N), k("shadow", "Night walker", "Bare hands, smoke and ball bearings", "unarmed", false, H, S, B)],
    paladin: [k("knight", "Knight", "Longsword, shield and holy water", "longsword", true, H, [W, 2]), k("crusader", "Crusader", "A greatsword and fire", "greatsword", false, H, W, F), k("guardian", "Guardian", "Warhammer, shield and extra potions", "warhammer", true, [H, 2], L)],
    ranger: [k("hunter", "Hunter", "A longbow and a net", "longbow", false, H, N, C), k("skirmisher", "Skirmisher", "Two shortswords and fire", "shortswords", false, H, [F, 2]), k("warden", "Warden", "Rapier, shield and an antitoxin", "rapier", true, [H, 2], T)],
    rogue: [k("burglar", "Burglar", "Two shortswords, smoke and ball bearings", "shortswords", false, H, S, B), k("poisoner", "Poisoner", "A rapier, poison for the blade and a vial of acid", "rapier", false, H, "poison-basic", A), k("sniper", "Sniper", "A shortbow, and caltrops for followers", "shortbow", false, H, [C, 2])],
    sorcerer: [k("noble", "Runaway noble", "A dagger and good potions", "dagger", false, [H, 2]), k("firebrand", "Firebrand", "More things that burn", "dagger", false, H, [F, 2]), k("escape", "Escape artist", "Smoke and caltrops", "dagger", false, H, S, C)],
    warlock: [k("occultist", "Occultist", "A dagger, acid and a potion", "dagger", false, H, [A, 2]), k("survivor", "Survivor", "Extra potions and an antitoxin", "dagger", false, [H, 2], T), k("trickster", "Trickster", "Smoke and ball bearings", "dagger", false, H, S, B)],
    wizard: [k("scholar", "Scholar", "A dagger and good potions", "dagger", false, [H, 2]), k("alchemist", "Alchemist", "Fire and acid in bottles", "dagger", false, H, F, A), k("careful", "Careful traveller", "Things that keep enemies away", "dagger", false, H, [C, 2], B)]
  };
})();
