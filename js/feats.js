/* Feats. Those marked SRD follow the free rules (SRD 5.2.1, CC-BY-4.0); the rest are original to this project.
   A character gets one at level 1. Each one after that takes the place of a +2 to ability scores, at levels 4, 8, 12, 16 and 19 (fighters also at 6 and 14, rogues at 10).
   f(b) runs while the character is being built, after(sheet, b) once it is finished, need(b) says why it would not work. */
const FEATS = (() => {
  const L = {}, add = (id, name, group, text, o) => { L[id] = Object.assign({ id, name, group, text, own: 1 }, o); }, SRD = { own: 0 };
  const arms = s => s.abilities.filter(a => a.weapon && a.attack != null && !a.multi && !a.item), up = (a, n) => { a.dmg[0][0] += "+" + n; };
  const shield = b => b.w.shield ? "" : "needs a shield", casts = b => b.cast ? "" : "casts no spells", heavy = b => b.w.fin || b.w.range || b.cls === "monk" ? "needs a heavier melee weapon" : "", bow = b => b.w.range ? "" : "needs a ranged weapon", light = b => b.w.fin || b.cls === "monk" ? "" : "needs a light, quick weapon", had = (b, k) => (b.styles || []).includes(k) ? "already has it as a fighting style" : "", armoured = b => ["heavy", "medium", "light"].includes(b.armour) ? "" : "wears no armour";
  const learn = (stat, cantrip, spell) => ({ own: 0, f: b => { const m = Math.max(b.m(stat), 1), c = { dc: 8 + b.pb + m, atk: b.pb + m, mod: m, level: b.L }; for (const [n, per] of [[cantrip, 0], [spell, 1]]) for (const a of makeSpell(n, per ? Object.assign({ per }, c) : c)) { if (b.abilities.some(x => x.id === a.id) || b.spells.includes(n) && !per) continue; a.id = "feat-" + a.id; b.abilities.push(a); } } });

  const R = "Reactions";
  add("riposte", "Turn the Blade", R, "Reaction: when a melee attack misses you, strike back.", { f: b => b.react("feat-riposte", "Turn the Blade", "missed") });
  add("stand-fast", "Stand Fast", R, "Reaction: strike an enemy in reach that hurts one of your allies. Your opportunity attacks also stop people in their tracks.", { f: b => { b.t.pin = 1; b.react("feat-standfast", "Stand Fast", "avenge"); } });
  add("set-spear", "Set Against the Charge", R, "Reaction: strike an enemy as it steps into your reach.", { f: b => b.react("feat-enter", "Set Against the Charge", "enter") });
  add("shield-friend", "Shield Friend", R, "Reaction: hold your shield in front of an ally within 5 feet, so the attack has disadvantage.", { need: b => shield(b) || had(b, "protection"), f: b => b.react("feat-ward", "Shield Friend", "ward", { only: undefined }) });
  add("take-the-blow", "Step In", R, "Reaction: step into a blow aimed at an ally within 5 feet, cutting the damage by 1d10 plus your proficiency bonus.", { f: b => b.react("feat-guard", "Step In", "guard", { die: "1d10+" + b.pb }) });
  add("blade-guard", "Blade Guard", R, "Reaction: with a light, quick weapon, add your proficiency bonus to AC against a melee hit.", { need: light, f: b => b.react("feat-parry", "Blade Guard", "hit", { special: "parry", bonus: b.pb }) });
  add("roll-with-it", "Roll with It", R, "Reaction: cut a hit by 1d8 plus your proficiency bonus, that many times a day.", { f: b => b.react("feat-soak", "Roll with It", "soak", { die: "1d8+" + b.pb, use: { per: b.pb } }) });
  add("elemental-brace", "Elemental Brace", R, "Reaction: halve acid, cold, fire, lightning or thunder damage. Works as often as your proficiency bonus.", { f: b => b.react("feat-brace", "Elemental Brace", "brace", { use: { per: b.pb } }) });
  add("spell-breaker", "Spell Breaker", R, "Reaction: strike anyone who casts a spell within your reach.", { f: b => b.react("feat-breaker", "Spell Breaker", "breaker") });
  add("vengeful-spark", "Vengeful Spark", R, "Reaction: burn whoever hurts you, within 60 feet. Works as often as your proficiency bonus.", { f: b => b.react("feat-rebuke", "Vengeful Spark", "rebuke", { range: 60, magical: 1, use: { per: b.pb }, save: { stat: "dex", dc: b.dc, half: true }, dmg: [[(1 + Math.ceil(b.L / 4)) + "d8", "fire"]] }) });
  add("sidestep", "Impossible Sidestep", R, "Reaction: when hurt, vanish and reappear up to 20 feet away. Works twice a day.", { f: b => b.react("feat-slip", "Impossible Sidestep", "slip", { teleport: 20, use: { per: 2 } }) });

  const W = "Fighting";
  add("savage", "Savage Attacker", W, "Once a turn, roll weapon damage twice and keep the better.", { own: 0, f: b => { b.t.savage = 1; } });
  add("archery", "Archery", W, "+2 to hit with ranged weapons.", { own: 0, need: b => bow(b) || had(b, "archery"), after: s => { for (const a of arms(s)) if (!a.melee && a.ammo) a.attack += 2; } });
  add("defence", "Defence", W, "+1 AC in armour.", { own: 0, need: b => armoured(b) || had(b, "defence"), after: s => { s.ac++; } });
  add("great-weapon", "Great Weapon Fighting", W, "Damage dice of a two-handed weapon never count as less than 3.", { own: 0, need: b => STYLES["great-weapon"].need(b.w) || had(b, "great-weapon"), f: b => { b.t.greatWeapon = 1; } });
  add("two-weapon", "Two-Weapon Fighting", W, "The off-hand strike adds your ability score to damage.", { own: 0, need: b => (b.w.two ? "" : "needs two weapons") || had(b, "two-weapon"), after: (s, b) => { const o = s.abilities.find(a => a.id === "off-hand"); if (o) up(o, Math.max(0, b.m(b.w.fin ? "dex" : "str"))); } });
  add("heavy-swing", "Heavy Swing", W, "Trades 5 to hit for 10 damage with a heavy melee weapon, whenever the odds favour it.", { need: heavy, f: b => { b.t.heavySwing = 1; } });
  add("long-shot", "Long Shot", W, "Trades 5 to hit for 10 damage with a ranged weapon, whenever the odds favour it.", { need: bow, f: b => { b.t.longShot = 1; } });
  add("quick-loader", "Quick Loader", W, "Reloads crossbows and firearms in no time, so Extra Attack works with them.", { need: b => !b.w.load ? "needs a crossbow or firearm" : b.quickLoad ? "already reloads that fast" : b.extra > 1 ? "" : "only helps with Extra Attack", f: b => { b.quickLoad = 1; } });
  add("follow-through", "Follow Through", W, "A critical hit or a kill gives one more swing as a bonus action.", { f: b => { b.t.cleave = 1; } });
  add("bull-rush", "Bull Rush", W, "A charge adds 1d8 damage and can knock the target down.", { need: b => b.w.range ? "needs a melee weapon" : "", after: (s, b) => { for (const a of arms(s)) if (a.melee && (a.id === "w" || a.id === "fist")) a.charge = { dmg: "1d8", dc: 8 + b.pb + Math.max(b.m("str"), b.m("dex")) }; } });
  add("shield-bash", "Shield Bash", W, "After attacking, shove with your shield as a bonus action to knock someone down.", { need: shield, f: b => b.add({ id: "feat-bash", name: "Shield Bash", cost: "bonus", follow: 1, range: 5, save: { stat: "str", dc: 8 + b.pb + b.m("str") }, status: { name: "Prone", conds: ["prone"], until: "stand", rounds: 99 } }) });

  const M = "Magic and support";
  add("initiate-cleric", "Magic Initiate: Cleric", M, "Sacred Flame, and Healing Word once a day.", learn("wis", "sacred flame", "healing word"));
  add("initiate-druid", "Magic Initiate: Druid", M, "Produce Flame, and Entangle once a day.", learn("wis", "produce flame", "entangle"));
  add("initiate-wizard", "Magic Initiate: Wizard", M, "Fire Bolt, and Shield once a day.", learn("int", "fire bolt", "shield"));
  add("steady-mind", "Steady Mind", M, "Advantage on saves to keep concentrating.", { need: casts, f: b => { b.t.warCaster = 1; } });
  add("far-caster", "Far Caster", M, "Spells that need an attack roll reach twice as far.", { need: casts, after: s => { for (const a of s.abilities) if (a.spell != null && a.attack != null && !a.melee && !a.item) a.range *= 2; } });
  for (const t of ["fire", "cold", "lightning"]) add("pierce-" + t, "Piercing " + t[0].toUpperCase() + t.slice(1), M, `Your ${t} damage ignores resistance.`, { f: b => { b.t.pierce = t; } });
  add("rousing-words", "Rousing Words", M, "Once a day, a bonus action gives six allies extra hit points.", { f: b => b.add({ id: "feat-rouse", name: "Rousing Words", cost: "bonus", side: "ally", range: 30, targets: 6, use: { per: 1 }, status: { name: "Roused", temp: String(b.L + Math.max(1, b.m("cha"))) } }) });
  add("field-surgeon", "Field Surgeon", M, "Patches up someone within 5 feet for 1d6+4 plus your level, twice a day. Potions take only a bonus action.", { f: b => { b.quickPotion = 1; b.add({ id: "feat-surgeon", name: "Field Surgery", cost: "action", side: "ally", range: 5, use: { per: 2 }, heal: "1d6+" + (4 + b.L) }); } });

  const B = "Body and mind";
  add("alert", "Alert", B, "Adds your proficiency bonus to initiative. This app also makes you impossible to surprise.", { own: 0, f: b => { b.t.init = (b.t.init || 0) + b.pb; b.t.alert = 1; } });
  add("hardy", "Hardy", B, "+2 hit points for every level.", { f: b => { b.hpPer += 2; } });
  add("quick-feet", "Quick Feet", B, "+10 feet of speed.", { f: b => { b.speed += 10; } });
  add("second-chance", "Second Chance", B, "Three times a day, reroll a missed attack or an important failed save.", { f: b => { b.t.second = 3; } });
  add("iron-body", "Iron Body", B, "Proficient in Constitution saves.", { need: b => b.saves.includes("con") ? "already proficient" : "", f: b => { b.saves.push("con"); } });
  add("iron-will", "Iron Will", B, "Proficient in Wisdom saves.", { need: b => b.saves.includes("wis") ? "already proficient" : "", f: b => { b.saves.push("wis"); } });
  add("quick-reflexes", "Quick Reflexes", B, "Proficient in Dexterity saves.", { need: b => b.saves.includes("dex") ? "already proficient" : "", f: b => { b.saves.push("dex"); } });
  add("thick-plate", "Thick Plate", B, "Heavy armour takes 3 off every hit from a weapon that is not magical.", { need: b => b.armour === "heavy" ? "" : "needs heavy armour", f: b => { b.t.plate = 3; } });
  add("blind-fighter", "Blind Fighter", B, "Senses everything within 10 feet without looking.", { after: s => { s.blind = Math.max(s.blind || 0, 10); } });

  // One at most. It always takes the place of the +2 at level 19, and adds 1 to an ability score (see boonScore).
  const E = "Epic boons (level 19)";
  const boon = (id, name, text, o) => add(id, name, E, text, Object.assign({ min: 19, boon: 1 }, o));
  boon("boon-prowess", "Boon of Combat Prowess", "Once a turn, a miss with a weapon becomes a hit.", { own: 0, f: b => { b.t.prowess = 1; } });
  boon("boon-fate", "Boon of Fate", "Reaction: take 2d4 off the attack of an enemy within 60 feet. Twice in a fight here (once per rest in the real rules, which also cover other rolls).", { own: 0, f: b => b.react("feat-fate", "Boon of Fate", "hit", { special: "cut", die: "2d4", range: 60, use: { per: 2 } }) });
  boon("boon-recall", "Boon of Spell Recall", "Spell slots of level 1 to 4 are sometimes not used up.", { own: 0, stats: ["int", "wis", "cha"], need: casts, f: b => { b.t.recall = 1; } });
  boon("boon-truesight", "Boon of Truesight", "Sees through darkness, fog and invisibility within 60 feet.", { own: 0, after: s => { s.blind = Math.max(s.blind || 0, 60); } });
  boon("boon-reflexes", "Boon of Endless Reflexes", "One extra reaction every round.", { f: b => { b.t.extraReact = (b.t.extraReact || 0) + 1; } });
  return L;
})();
const featLevels = cls => [1].concat(boostLevels(cls));
const featRoom = (level, cls) => featLevels(cls).filter(l => level >= l).length;
/* A sensible choice for each class, best first. Anything that does not fit the weapon or armour is skipped. */
const FEAT_PICKS = {
  barbarian: ["heavy-swing", "savage", "stand-fast", "hardy", "follow-through", "roll-with-it"], bard: ["steady-mind", "sidestep", "alert", "iron-body", "vengeful-spark", "second-chance"], cleric: ["shield-friend", "steady-mind", "iron-body", "hardy", "elemental-brace", "stand-fast"], druid: ["steady-mind", "hardy", "elemental-brace", "iron-body", "sidestep", "alert"],
  fighter: ["savage", "heavy-swing", "long-shot", "stand-fast", "defence", "shield-friend", "hardy", "riposte", "second-chance", "roll-with-it"], monk: ["riposte", "blade-guard", "hardy", "alert", "second-chance", "quick-feet"], paladin: ["shield-friend", "heavy-swing", "stand-fast", "hardy", "thick-plate", "savage"], ranger: ["long-shot", "savage", "two-weapon", "alert", "riposte", "second-chance", "hardy"],
  rogue: ["riposte", "blade-guard", "alert", "second-chance", "two-weapon", "sidestep", "hardy"], sorcerer: ["vengeful-spark", "hardy", "sidestep", "alert", "far-caster", "elemental-brace"], warlock: ["far-caster", "steady-mind", "hardy", "sidestep", "vengeful-spark", "iron-body"], wizard: ["steady-mind", "iron-body", "sidestep", "hardy", "alert", "elemental-brace"]
};
