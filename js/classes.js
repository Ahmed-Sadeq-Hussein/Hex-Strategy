/* Character creator: race + class + subclass + background + level -> a sheet the engine can fight with.
   Class, race and the first subclass of each class follow the free rules (SRD 5.1 and 5.2, CC-BY-4.0).
   Subclasses and backgrounds marked `own` are original to this project.
   As in the 2024 rules, ability bonuses come from the background and traits from the race. */
const RACES = {
  human: { name: "Human", size: "medium", speed: 30, text: "Alert: quicker to act.", traits: { initProf: 1 } },
  elf: { name: "Elf", size: "medium", speed: 30, dark: 60, text: "Sees in the dark and is hard to charm.", saveAdv: ["charmed"] },
  dwarf: { name: "Dwarf", size: "medium", speed: 30, dark: 120, hpPer: 1, res: ["poison"], saveAdv: ["poisoned"], text: "Tough: +1 hit point a level, resists poison." },
  halfling: { name: "Halfling", size: "small", speed: 30, traits: { lucky: 1 }, saveAdv: ["frightened"], text: "Lucky: rerolls every natural 1. Brave." },
  gnome: { name: "Gnome", size: "small", speed: 30, dark: 60, traits: { saveStatAdv: ["int", "wis", "cha"] }, text: "Advantage on Intelligence, Wisdom and Charisma saves." },
  goliath: { name: "Goliath", size: "medium", speed: 35, text: "Shrugs off part of a heavy hit a few times a day.", stone: 1 },
  orc: { name: "Orc", size: "medium", speed: 30, dark: 120, traits: { relentless: 1, aggressive: 1 }, text: "Fights on at 1 hit point once, and charges in fast." },
  dragonborn: { name: "Dragonborn", size: "medium", speed: 30, dark: 60, breath: 1, res: ["fire"], text: "Fire breath in a 15-foot cone, and resists fire." },
  halfelf: { name: "Half-elf", size: "medium", speed: 30, dark: 60, traits: { initProf: 1 }, saveAdv: ["charmed"], text: "Sees in the dark, is hard to charm and quick to act." },
  halforc: { name: "Half-orc", size: "medium", speed: 30, dark: 60, traits: { relentless: 1, brutal: 1 }, text: "Fights on at 1 hit point once. Critical hits in melee roll one weapon die more." },
  woodelf: { name: "Wood elf", size: "medium", speed: 35, dark: 60, text: "Fast, sees in the dark and is hard to charm.", saveAdv: ["charmed"] },
  drow: { name: "Drow", size: "medium", speed: 30, dark: 120, saveAdv: ["charmed"], once: ["faerie fire", 3], text: "Sees far in the dark and is hard to charm. From level 3, outlines enemies in light once a day (Faerie Fire)." },
  deepgnome: { name: "Deep gnome", size: "small", speed: 30, dark: 120, traits: { saveStatAdv: ["int", "wis", "cha"] }, text: "Sees far in the dark, with advantage on Intelligence, Wisdom and Charisma saves." },
  tiefling: { name: "Tiefling", size: "medium", speed: 30, dark: 60, res: ["fire"], cantrip: "fire bolt", text: "Resists fire and can throw a fire bolt. From level 3, burns someone who hurts them, once a day (Hellish Rebuke)." }
};
/* bonus = [+2, +1] */
const BACKGROUNDS = {
  acolyte: { name: "Acolyte", bonus: ["wis", "cha"], cantrip: "sacred flame", text: "+2 Wis, +1 Cha. Knows Sacred Flame." },
  criminal: { name: "Criminal", bonus: ["dex", "con"], traits: { initProf: 1 }, text: "+2 Dex, +1 Con. Adds proficiency to initiative." },
  sage: { name: "Sage", bonus: ["int", "con"], cantrip: "ray of frost", text: "+2 Int, +1 Con. Knows Ray of Frost." },
  soldier: { name: "Soldier", bonus: ["str", "con"], dmg: 1, text: "+2 Str, +1 Con. +1 weapon damage." },
  performer: { name: "Travelling Player", own: 1, bonus: ["cha", "dex"], traits: { saveAdvAdd: ["frightened"] }, text: "+2 Cha, +1 Dex. Hard to frighten." },
  miner: { name: "Deep Miner", own: 1, bonus: ["con", "str"], hpPer: 1, text: "+2 Con, +1 Str. +1 hit point a level." },
  poacher: { name: "Poacher", own: 1, bonus: ["dex", "wis"], ranged: 1, text: "+2 Dex, +1 Wis. +1 to hit with ranged weapons." },
  fieldmedic: { name: "Field Medic", own: 1, bonus: ["wis", "con"], potions: 2, text: "+2 Wis, +1 Con. Carries two extra healing potions." },
  noble: { name: "Fallen Heir", own: 1, bonus: ["cha", "int"], ac: 1, text: "+2 Cha, +1 Int. Inherited gear: +1 AC." },
  brawler: { name: "Pit Fighter", own: 1, bonus: ["str", "dex"], hpFlat: 5, text: "+2 Str, +1 Dex. +5 hit points." }
};
/* d is the damage in one hand, d2 in two. both: always takes two hands. two: one weapon in each hand. mast: its mastery.
   range and long are for shooting, hurl for throwing a melee weapon. load: one shot an action. gun: a firearm. free: needs the other hand free to reload.
   Numbers follow the free rules (SRD 5.1 and 5.2.1, CC-BY-4.0) unless a weapon says `own`. */
const WEAPONS = {
  greatsword: { name: "Greatsword", d: "2d6", t: "slashing", st: "str", both: 1, mast: "graze" }, greataxe: { name: "Greataxe", d: "1d12", t: "slashing", st: "str", both: 1, mast: "cleave" }, maul: { name: "Maul", d: "2d6", t: "bludgeoning", st: "str", both: 1, mast: "topple" },
  longsword: { name: "Longsword", d: "1d8", d2: "1d10", t: "slashing", st: "str", mast: "sap" }, warhammer: { name: "Warhammer", d: "1d8", d2: "1d10", t: "bludgeoning", st: "str", mast: "push" }, battleaxe: { name: "Battleaxe", d: "1d8", d2: "1d10", t: "slashing", st: "str", mast: "topple" },
  glaive: { name: "Glaive (10 ft. reach)", w: "Glaive", d: "1d10", t: "slashing", st: "str", reach: 10, both: 1, mast: "graze" }, halberd: { name: "Halberd (10 ft. reach)", w: "Halberd", d: "1d10", t: "slashing", st: "str", reach: 10, both: 1, mast: "cleave" }, mace: { name: "Mace", d: "1d6", t: "bludgeoning", st: "str", mast: "sap" },
  rapier: { name: "Rapier", d: "1d8", t: "piercing", st: "dex", fin: 1, mast: "vex" },
  shortswords: { name: "Two shortswords", w: "Shortsword", d: "1d6", t: "piercing", st: "dex", fin: 1, two: 1, mast: "vex" }, scimitars: { name: "Two scimitars", w: "Scimitar", d: "1d6", t: "slashing", st: "dex", fin: 1, two: 1, mast: "nick" },
  longbow: { name: "Longbow", d: "1d8", t: "piercing", st: "dex", range: 150, fin: 1, both: 1, mast: "slow" }, shortbow: { name: "Shortbow", d: "1d6", t: "piercing", st: "dex", range: 80, fin: 1, both: 1, mast: "vex" },
  quarterstaff: { name: "Quarterstaff", d: "1d6", d2: "1d8", t: "bludgeoning", st: "str", mast: "topple" }, dagger: { name: "Dagger", d: "1d4", t: "piercing", st: "dex", fin: 1, mast: "nick" }, unarmed: { name: "Unarmed strikes", w: "Unarmed strike", d: "1d4", t: "bludgeoning", st: "dex" },
  club: { name: "Club", d: "1d4", t: "bludgeoning", st: "str", mast: "slow" }, greatclub: { name: "Greatclub", d: "1d8", t: "bludgeoning", st: "str", both: 1, mast: "push" }, handaxe: { name: "Handaxe", d: "1d6", t: "slashing", st: "str", hurl: [20, 60], mast: "vex" }, handaxes: { name: "Two handaxes", w: "Handaxe", d: "1d6", t: "slashing", st: "str", two: 1, hurl: [20, 60], mast: "vex" },
  javelin: { name: "Javelin", d: "1d6", t: "piercing", st: "str", hurl: [30, 120], mast: "slow" }, lighthammer: { name: "Light hammer", d: "1d4", t: "bludgeoning", st: "str", hurl: [20, 60], mast: "nick" }, lighthammers: { name: "Two light hammers", w: "Light hammer", d: "1d4", t: "bludgeoning", st: "str", two: 1, hurl: [20, 60], mast: "nick" },
  sickle: { name: "Sickle", d: "1d4", t: "slashing", st: "str", mast: "nick" }, sickles: { name: "Two sickles", w: "Sickle", d: "1d4", t: "slashing", st: "str", two: 1, mast: "nick" }, spear: { name: "Spear", d: "1d6", d2: "1d8", t: "piercing", st: "str", hurl: [20, 60], mast: "sap" }, daggers: { name: "Two daggers", w: "Dagger", d: "1d4", t: "piercing", st: "dex", fin: 1, two: 1, hurl: [20, 60], mast: "nick" },
  dart: { name: "Darts", w: "Dart", d: "1d4", t: "piercing", st: "dex", fin: 1, range: 20, long: 60, tossed: 1, mast: "vex" }, lightcrossbow: { name: "Light crossbow", d: "1d8", t: "piercing", st: "dex", fin: 1, range: 80, both: 1, load: 1, mast: "slow" }, sling: { name: "Sling", d: "1d4", t: "bludgeoning", st: "dex", fin: 1, range: 30, free: 1, mast: "slow" },
  flail: { name: "Flail", d: "1d8", t: "bludgeoning", st: "str", mast: "sap" }, morningstar: { name: "Morningstar", d: "1d8", t: "piercing", st: "str", mast: "sap" }, warpick: { name: "War pick", d: "1d8", d2: "1d10", t: "piercing", st: "str", mast: "sap" }, trident: { name: "Trident", d: "1d8", d2: "1d10", t: "piercing", st: "str", hurl: [20, 60], mast: "topple" },
  lance: { name: "Lance (10 ft. reach)", w: "Lance", d: "1d10", t: "piercing", st: "str", reach: 10, both: 1, mast: "topple" }, pike: { name: "Pike (10 ft. reach)", w: "Pike", d: "1d10", t: "piercing", st: "str", reach: 10, both: 1, mast: "push" }, whip: { name: "Whip (10 ft. reach)", w: "Whip", d: "1d4", t: "slashing", st: "dex", fin: 1, reach: 10, mast: "slow" },
  shortsword: { name: "Shortsword", d: "1d6", t: "piercing", st: "dex", fin: 1, mast: "vex" }, scimitar: { name: "Scimitar", d: "1d6", t: "slashing", st: "dex", fin: 1, mast: "nick" },
  blowgun: { name: "Blowgun", d: "1", t: "piercing", st: "dex", fin: 1, range: 25, free: 1, load: 1, mast: "vex" }, handcrossbow: { name: "Hand crossbow", d: "1d6", t: "piercing", st: "dex", fin: 1, range: 30, free: 1, load: 1, mast: "vex" }, heavycrossbow: { name: "Heavy crossbow", d: "1d10", t: "piercing", st: "dex", fin: 1, range: 100, both: 1, load: 1, mast: "push" },
  pistol: { name: "Pistol", d: "1d10", t: "piercing", st: "dex", fin: 1, range: 30, long: 90, free: 1, load: 1, gun: 1, mast: "vex" }, musket: { name: "Musket", d: "1d12", t: "piercing", st: "dex", fin: 1, range: 40, both: 1, long: 120, load: 1, gun: 1, mast: "slow" },
  pistols: { name: "Two pistols", w: "Pocket pistol", d: "1d8", t: "piercing", st: "dex", fin: 1, range: 30, long: 90, two: 1, load: 1, gun: 1, own: 1, mast: "vex" }, pepperbox: { name: "Pepperbox", d: "1d8", t: "piercing", st: "dex", fin: 1, range: 30, long: 90, free: 1, gun: 1, own: 1, mast: "vex" },
  blunderbuss: { name: "Blunderbuss", d: "2d8", t: "piercing", st: "dex", fin: 1, range: 15, long: 45, both: 1, load: 1, gun: 1, own: 1, mast: "push" }, longrifle: { name: "Long rifle", d: "1d12", t: "piercing", st: "dex", fin: 1, range: 120, long: 360, both: 1, load: 1, gun: 1, own: 1, mast: "slow" }
};
/* Every weapon by kind, in the order the menus show them. */
const ARSENAL = {
  "Simple, up close": ["club", "dagger", "daggers", "greatclub", "handaxe", "handaxes", "javelin", "lighthammer", "lighthammers", "mace", "quarterstaff", "sickle", "sickles", "spear", "unarmed"], "Simple, at range": ["dart", "lightcrossbow", "shortbow", "sling"],
  "Martial, up close": ["battleaxe", "flail", "glaive", "greataxe", "greatsword", "halberd", "lance", "longsword", "maul", "morningstar", "pike", "rapier", "scimitar", "scimitars", "shortsword", "shortswords", "trident", "warpick", "warhammer", "whip"],
  "Martial, at range": ["blowgun", "handcrossbow", "heavycrossbow", "longbow"], "Firearms": ["pistol", "pistols", "musket", "pepperbox", "blunderbuss", "longrifle"]
};
/* Suits of armour. cap: how much Dexterity counts. str: slower by 10 feet when weaker than this. min: the level from which ready-made characters can have it. */
const ARMOUR = {
  none: { name: "No armour", ac: 10 }, padded: { name: "Padded armour", k: "light", ac: 11 }, leather: { name: "Leather armour", k: "light", ac: 11 }, studded: { name: "Studded leather", k: "light", ac: 12, min: 5 },
  hide: { name: "Hide armour", k: "medium", ac: 12, cap: 2 }, chainshirt: { name: "Chain shirt", k: "medium", ac: 13, cap: 2 }, scale: { name: "Scale mail", k: "medium", ac: 14, cap: 2 }, breastplate: { name: "Breastplate", k: "medium", ac: 14, cap: 2 }, halfplate: { name: "Half plate", k: "medium", ac: 15, cap: 2, min: 5 },
  ring: { name: "Ring mail", k: "heavy", ac: 14, cap: 0 }, chainmail: { name: "Chain mail", k: "heavy", ac: 16, cap: 0, str: 13 }, splint: { name: "Splint armour", k: "heavy", ac: 17, cap: 0, str: 15, min: 3 }, plate: { name: "Plate armour", k: "heavy", ac: 18, cap: 0, str: 15, min: 5 }
};
/* What somebody trained in this kind of armour can put on. Monks and wizards have better protection without any. */
const suitsFor = kind => { const n = { light: 1, medium: 2, barb: 2, heavy: 3 }[kind]; return n ? Object.keys(ARMOUR).filter(k => k === "none" ? kind !== "barb" : ["light", "medium", "heavy"].indexOf(ARMOUR[k].k) < n) : []; };
/* What the hands hold. Characters saved before shields were a choice of their own carried one with these weapons. */
const SHIELD_BEFORE = ["longsword", "warhammer", "mace"], SHIELD_CLASSES = ["barbarian", "cleric", "druid", "fighter", "paladin", "ranger"];
function handsOf(o) {
  const c = CLASSES[o.cls], old = o.weapon === "rapiershield", id = old ? "rapier" : o.weapon, wk = c.weapons.includes(id) ? id : c.weapons[0], w = WEAPONS[wk];
  const why = !SHIELD_CLASSES.includes(o.cls) ? "a " + c.name.toLowerCase() + " is not trained with shields" : w.both ? "this weapon takes both hands" : w.two ? "there is a weapon in each hand" : w.free ? "reloading takes the other hand" : "";
  const want = o.shield == null ? old || SHIELD_BEFORE.includes(wk) : !!o.shield;
  return { wk, w: Object.assign({}, w, { shield: want && !why ? 1 : 0 }), why };
}
/* Fighting styles. The first that fits is used unless one is chosen. */
const STYLES = {
  archery: { name: "Archery", text: "+2 to hit with bows, crossbows, guns and other ranged weapons.", need: w => w.range ? "" : "needs a ranged weapon" },
  "two-weapon": { name: "Two-Weapon Fighting", text: "The off-hand strike adds your ability score to damage.", need: w => w.two ? "" : "needs two weapons" },
  "great-weapon": { name: "Great Weapon Fighting", text: "Damage dice of a weapon held in two hands never count as less than 3.", need: w => !w.range && !w.shield && (w.both || w.d2) ? "" : "needs a melee weapon in two hands" },
  defence: { name: "Defence", text: "+1 AC in armour.", need: (w, armour) => ["heavy", "medium", "light"].includes(armour) ? "" : "wears no armour" },
  duelling: { name: "Duelling", text: "+2 damage with a melee weapon in one hand and no other weapon.", need: w => !w.range && !w.both && !w.two ? "" : "needs a melee weapon in one hand" },
  protection: { name: "Protection", text: "Reaction: hold your shield in front of an ally within 5 feet, so the attack has disadvantage.", need: w => w.shield ? "" : "needs a shield" }
};
const STYLE_LISTS = { fighter: Object.keys(STYLES), paladin: ["great-weapon", "defence", "duelling", "protection"], ranger: ["archery", "two-weapon", "defence", "duelling"] };
/* How many styles somebody has: a champion learns a second at level 10. */
const styleRoom = (cls, level, sub) => !STYLE_LISTS[cls] ? 0 : cls === "fighter" ? (level >= 10 && sub === "champion" ? 2 : 1) : level >= 2 ? 1 : 0;
/* Weapon masteries (2024 free rules), used when the rule is switched on. */
const MASTERY = {
  cleave: ["Cleave", "a hit also swings at a second enemy beside the first, once a turn"], graze: ["Graze", "a miss still deals your ability score in damage"], nick: ["Nick", "the off-hand strike comes free with the Attack action"], push: ["Push", "a hit can push a Large or smaller target 10 feet"],
  sap: ["Sap", "a hit gives the target disadvantage on its next attack"], slow: ["Slow", "a hit takes 10 feet off the target's speed"], topple: ["Topple", "a hit knocks the target down unless it saves (Constitution)"], vex: ["Vex", "a hit gives you advantage on your next attack against that target"]
};
const MASTERS = ["barbarian", "fighter", "paladin", "ranger", "rogue"];
const FULL = [[2], [3], [4, 2], [4, 3], [4, 3, 2], [4, 3, 3], [4, 3, 3, 1], [4, 3, 3, 2], [4, 3, 3, 3, 1], [4, 3, 3, 3, 2], [4, 3, 3, 3, 2, 1], [4, 3, 3, 3, 2, 1], [4, 3, 3, 3, 2, 1, 1], [4, 3, 3, 3, 2, 1, 1], [4, 3, 3, 3, 2, 1, 1, 1], [4, 3, 3, 3, 2, 1, 1, 1], [4, 3, 3, 3, 2, 1, 1, 1, 1], [4, 3, 3, 3, 3, 1, 1, 1, 1], [4, 3, 3, 3, 3, 2, 1, 1, 1], [4, 3, 3, 3, 3, 2, 2, 1, 1]];

const self = (name, status, more) => Object.assign({ id: Importer.slug(name), name, cost: "bonus", side: "self", status: Object.assign({ name }, status) }, more);
/* Each class: hit die, save proficiencies, ability order, armour, weapon choices, casting, features(b) and subclasses.
   `b` is the builder: b.L level, b.m(stat) modifier, b.pb proficiency, b.t traits, b.add(ability), b.pool(name, n), b.say(text). */
const CLASSES = {
  barbarian: {
    name: "Barbarian", hd: 12, saves: ["str", "con"], order: ["str", "con", "dex", "wis", "cha", "int"], armour: "barb", weapons: ["greataxe", "greatsword", "maul", "halberd", "longsword", "battleaxe", "warhammer"], extra: 5,
    text: "Rages for damage and toughness, and attacks without a thought for defence.",
    f(b) {
      const dmg = b.L >= 16 ? 4 : b.L >= 9 ? 3 : 2;
      b.pool("rage", b.L >= 17 ? 6 : b.L >= 12 ? 5 : b.L >= 6 ? 4 : b.L >= 3 ? 3 : 2);
      b.rage = self("Rage", { mods: { dmg: String(dmg), meleeOnly: 1, resist: ["bludgeoning", "piercing", "slashing"], saveAdv: ["str"] }, rounds: 10 }, { use: { res: "rage" } });
      b.add(b.rage); b.say("Rage: +" + dmg + " melee damage, halves weapon damage taken.");
      if (b.L >= 2) { b.t.reckless = 1; b.t.dangerSense = 1; b.say("Reckless Attack and Danger Sense."); }
      if (b.L >= 5) b.speed += 10;
      if (b.L >= 7) { b.t.initAdv = 1; b.say("Fast Movement and Feral Instinct: quicker on the ground and to act."); }
      if (b.L >= 9) { b.t.brutal = (b.t.brutal || 0) + (b.L >= 17 ? 3 : b.L >= 13 ? 2 : 1); b.say("Brutal Critical: " + b.t.brutal + " extra weapon dice on a critical hit."); }
      if (b.L >= 11) { b.t.relentlessRage = 1; b.say("Relentless Rage: while raging, a Constitution save (DC 10, 5 more each time) keeps you standing at 1 hit point."); }
      if (b.L >= 20) { b.abil.str += 4; b.abil.con += 4; b.say("Primal Champion: +4 Strength and Constitution."); }
    },
    subs: {
      berserker: { name: "Berserker", text: "One more attack each turn while raging. From level 14, hits back when hurt up close.", f(b) { if (b.L >= 14) b.t.retaliation = 1; b.add({ id: "frenzy", name: "Frenzy", cost: "bonus", follow: 1, needs: "Rage", copy: "w" }); } },
      stonehide: { name: "Path of the Stone Hide", own: 1, text: "Rage halves all damage except psychic.", f(b) { b.rage.status.mods.resist = "acid bludgeoning cold fire force lightning necrotic piercing poison radiant slashing thunder".split(" "); } },
      stormheart: { name: "Path of the Storm Heart", own: 1, text: "Lightning strikes back at anyone who hits you up close.", f(b) { b.t.retaliate = ["1d6+" + Math.floor(b.L / 2), "lightning"]; b.res.push("lightning"); } }
    }
  },
  bard: {
    name: "Bard", hd: 8, saves: ["dex", "cha"], order: ["cha", "dex", "con", "wis", "int", "str"], armour: "light", weapons: ["rapier", "shortbow"], cast: "full", stat: "cha",
    cantrips: ["vicious mockery"], spells: ["healing word", "faerie fire", "sleep", "thunderwave", "heroism", "cure wounds", "bane", "hold person", "shatter", "blindness", "hypnotic pattern", "fear", "stinking cloud", "greater invisibility", "silence", "hold monster", "animate objects", "mass cure wounds", "power word stun", "invisibility", "lesser restoration", "dispel magic", "polymorph", "power word kill"],
    text: "Inspires allies and disrupts enemies.",
    f(b) {
      const die = b.L >= 15 ? "1d12" : b.L >= 10 ? "1d10" : b.L >= 5 ? "1d8" : "1d6";
      b.pool("insp", Math.max(1, b.m("cha"))); b.die = die;
      b.add({ id: "inspiration", name: "Bardic Inspiration", cost: "bonus", side: "ally", range: 60, use: { res: "insp" }, status: { name: "Inspired", mods: { atkDice: die }, once: 1 }, notSelf: 1 });
      b.say("Bardic Inspiration (" + die + ") turns one near miss into a hit.");
      if (b.L >= 20) { b.t.refill = { insp: 1 }; b.say("Superior Inspiration: starts a fight with one Bardic Inspiration if it had none left."); }
    },
    subs: {
      lore: { name: "College of Lore", text: "Cutting Words: subtracts a die from an attack on you or an ally.", f(b) { b.add({ id: "cutting", name: "Cutting Words", cost: "reaction", special: "cut", range: 60, die: b.die, use: { res: "insp" } }); } },
      wardrums: { name: "College of War Drums", own: 1, text: "A drumbeat gives the whole party extra hit points.", f(b) { b.add({ id: "war-beat", name: "War Beat", cost: "bonus", side: "ally", range: 30, targets: 4, use: { per: 2 }, status: { name: "War Beat", temp: "1d6+" + b.L } }); } },
      nightmares: { name: "College of Nightmares", own: 1, text: "A dreadful chord damages and frightens a group.", f(b) { b.add({ id: "dread-chord", name: "Dread Chord", cost: "action", range: 60, magical: 1, use: { per: 2 }, save: { stat: "wis", dc: b.dc, half: true }, dmg: [[(1 + Math.ceil(b.L / 2)) + "d6", "psychic"]], area: { shape: "sphere", size: 10, selective: 1 }, status: { name: "Frightened", conds: ["frightened"], saveEnds: 1 } }); } }
    }
  },
  cleric: {
    name: "Cleric", hd: 8, saves: ["wis", "cha"], order: ["wis", "con", "str", "cha", "dex", "int"], armour: "medium", weapons: ["mace", "warhammer"], cast: "full", stat: "wis",
    cantrips: ["sacred flame"], spells: ["bless", "healing word", "guiding bolt", "cure wounds", "shield of faith", "bane", "inflict wounds", "spiritual weapon", "hold person", "blindness", "spirit guardians", "mass healing word", "guardian of faith", "flame strike", "insect plague", "silence", "mass cure wounds", "blade barrier", "heal", "fire storm", "holy aura", "command", "lesser restoration", "dispel magic", "revivify", "banishment"],
    text: "Heals, blesses and stands in the front with holy spirits.",
    f(b) {
      if (b.L >= 2) { b.pool("channel", b.L >= 18 ? 3 : b.L >= 6 ? 2 : 1); b.add({ id: "turn-undead", name: "Turn Undead", cost: "action", range: 0, magical: 1, use: { res: "channel" }, save: { stat: "wis", dc: b.dc }, area: { shape: "aura", size: 30, self: 1, selective: 1 }, status: { name: "Turned", conds: ["frightened", "fleeing"], only: ["undead"], endOnDmg: 1 }, ...(b.L >= 5 ? { destroy: b.L >= 17 ? 4 : b.L >= 14 ? 3 : b.L >= 11 ? 2 : b.L >= 8 ? 1 : 0.5 } : {}) }); b.say(b.L >= 5 ? "Turn Undead, which destroys weaker undead outright." : "Turn Undead."); }
      if (b.L >= 20) { b.add({ id: "divine-intervention", name: "Divine Intervention", cost: "action", side: "ally", range: 60, targets: 4, magical: 1, use: { per: 1 }, heal: "175" }); b.say("Divine Intervention: once a week the call is always answered, here with a Mass Heal (700 hit points among four allies)."); }
    },
    subs: {
      life: { name: "Life Domain", text: "Stronger healing and heavy armour.", f(b) { b.armour = "heavy"; b.healBonus = 2; if (b.L >= 8) b.t.divineStrike = [b.L >= 14 ? "2d8" : "1d8", "radiant"]; if (b.L >= 2) b.add({ id: "preserve-life", name: "Preserve Life", cost: "action", side: "ally", range: 30, targets: 3, use: { res: "channel" }, heal: String(Math.floor(b.L * 5 / 3)) }); } },
      flame: { name: "Flame Domain", own: 1, text: "Fire spells, and weapons that burn.", f(b) { b.spells.unshift("burning hands", "scorching ray", "fireball"); b.riderDmg.push(["1d4", "fire"]); b.res.push("fire"); } },
      bulwark: { name: "Bulwark Domain", own: 1, text: "Heavy armour, and a ward that shields nearby allies.", f(b) { b.armour = "heavy"; b.add({ id: "bulwark", name: "Bulwark Prayer", cost: "bonus", side: "ally", range: 30, targets: 4, use: { per: 1 }, status: { name: "Bulwark", mods: { ac: 1 }, temp: String(4 + b.L) } }); } }
    }
  },
  druid: {
    name: "Druid", hd: 8, saves: ["int", "wis"], order: ["wis", "con", "dex", "int", "cha", "str"], armour: "medium", weapons: ["quarterstaff"], cast: "full", stat: "wis",
    cantrips: ["produce flame"], spells: ["entangle", "healing word", "faerie fire", "thunderwave", "cure wounds", "moonbeam", "spike growth", "flaming sphere", "fog cloud", "hold person", "sleet storm", "call lightning", "conjure animals", "conjure woodland beings", "wall of fire", "blight", "ice storm", "stoneskin", "insect plague", "wall of stone", "mass cure wounds", "wall of thorns", "heal", "fire storm", "sunburst", "lesser restoration", "dispel magic", "polymorph"],
    text: "Commands storms, vines and moonlight, or fights as a beast.", f(b) { if (b.L >= 2) { b.wild = b.wild || b.L >= 8 ? "brown-bear giant-spider dire-wolf" : b.L >= 4 ? "black-bear ape crocodile" : "wolf boar panther"; b.say("Wild Shape: " + (b.L >= 8 ? "beasts up to challenge 1" : b.L >= 4 ? "beasts up to challenge 1/2" : "beasts up to challenge 1/4") + ", with their own hit points."); } if (b.L >= 20) b.say("Archdruid: changes shape as often as it likes."); },
    subs: {
      land: { name: "Circle of the Land", text: "Extra spells from the wild.", f(b) { b.spells.push("web", "lightning bolt", "stinking cloud", "cone of cold"); if (b.L >= 10) { b.imm.push("poison"); b.ci.push("poisoned"); } } },
      fangs: { name: "Circle of Fangs", own: 1, text: "Changes shape as a bonus action, into stronger beasts.", f(b) {
        const L = b.L; b.moon = 1; b.wild = L >= 18 ? "mammoth triceratops" : L >= 15 ? "triceratops giant-crocodile" : L >= 12 ? "elephant giant-scorpion" : L >= 9 ? "giant-scorpion saber-toothed-tiger" : L >= 6 ? "saber-toothed-tiger polar-bear giant-constrictor-snake" : "brown-bear dire-wolf giant-spider";
        b.say("Combat Wild Shape: a bonus action, and beasts up to challenge " + Math.max(1, Math.floor(L / 3)) + "." + (L >= 6 ? " Their attacks count as magical." : "")); } },
      thorns: { name: "Circle of Thorns", own: 1, text: "Skin of thorns hurts attackers.", f(b) { b.t.retaliate = ["1d4+" + Math.ceil(b.L / 2), "piercing"]; b.acBonus += 1; } }
    }
  },
  fighter: {
    name: "Fighter", hd: 10, saves: ["str", "con"], order: ["str", "con", "dex", "wis", "cha", "int"], armour: "heavy", weapons: ["greatsword", "maul", "longsword", "battleaxe", "warhammer", "glaive", "halberd", "rapier", "shortswords", "scimitars", "longbow"], extra: 5, boosts: [6, 14], bowOrder: ["dex", "con", "str", "wis", "cha", "int"],
    text: "Reliable weapon master with a burst of extra action.",
    f(b) {
      b.add({ id: "second-wind", name: "Second Wind", cost: "bonus", side: "self", use: { per: 1 }, heal: "1d10+" + b.L }); b.say("Second Wind.");
      if (b.L >= 2) { b.t.surge = b.L >= 17 ? 2 : 1; b.say("Action Surge."); }
      if (b.L >= 5) b.say("Extra Attack: " + (b.L >= 20 ? 4 : b.L >= 11 ? 3 : 2) + " attacks.");
      if (b.L >= 11) b.extra = 3; if (b.L >= 20) b.extra = 4;
      if (b.L >= 9) { b.t.indomitable = b.L >= 17 ? 3 : b.L >= 13 ? 2 : 1; b.say("Indomitable: rerolls " + b.t.indomitable + " important failed saves."); }
    },
    subs: {
      champion: { name: "Champion", text: "Critical hits on a 19 or 20.", f(b) { b.t.critRange = b.L >= 15 ? 18 : 19; if (b.L >= 18) b.t.survivor = 5 + b.m("con"); } },
      vanguard: { name: "Vanguard", own: 1, text: "Parries blows and starts fights with extra hit points.", f(b) { b.temp += 3 + b.L; b.add({ id: "parry", name: "Parry", cost: "reaction", special: "parry", bonus: b.pb }); } },
      spellblade: { name: "Spellblade", own: 1, text: "A little fire and force magic between sword strokes.", f(b) { b.cast = "third"; b.stat = "int"; b.spells = ["shield", "burning hands", "magic missile", "blur", "scorching ray", "fireball", "haste"]; b.atWillInt = 1; } }
    }
  },
  monk: {
    name: "Monk", hd: 8, saves: ["str", "dex"], order: ["dex", "wis", "con", "str", "int", "cha"], armour: "monk", weapons: ["unarmed", "quarterstaff"], extra: 5,
    text: "Fast flurries and stunning blows.",
    f(b) {
      const die = b.L >= 17 ? "1d10" : b.L >= 11 ? "1d8" : b.L >= 5 ? "1d6" : "1d4";
      b.monkDie = die; b.speed += b.L >= 18 ? 30 : b.L >= 14 ? 25 : b.L >= 10 ? 20 : b.L >= 6 ? 15 : b.L >= 2 ? 10 : 0;
      b.fist = { id: "fist", name: "Unarmed strike", cost: "action", attack: b.pb + b.m("dex") + b.gear, melee: true, range: 5, weapon: true, magical: b.L >= 6 || b.gear > 0, plus: b.gear, dmg: [[die + "+" + (b.m("dex") + b.gear), "bludgeoning"]] };
      b.abilities.push(b.fist, Object.assign({}, b.fist, { id: "martial-arts", name: "Martial Arts", cost: "bonus", follow: 1 }));
      if (b.L >= 2) { b.pool("ki", b.L); b.abilities.push({ id: "flurry", name: "Flurry of Blows", cost: "bonus", follow: 1, use: { res: "ki" }, multi: ["fist", "fist"] }); b.say("Flurry of Blows (ki)."); b.add(self("Patient Defense", { mods: { disAgainst: 1, saveAdv: ["dex"] }, rounds: 1 }, { follow: 1, use: { res: "ki" } })); b.say("Patient Defense and Step of the Wind (ki)."); b.t.kiDash = 1; }
      if (b.L >= 3) { b.t.deflect = "1d10+" + (b.m("dex") + b.L); b.say("Deflect Missiles."); }
      if (b.L >= 5) { b.t.stunStrike = b.dc; b.say("Stunning Strike (ki)."); }
      if (b.L >= 7) { b.t.evasion = 1; b.say("Evasion."); }
      if (b.L >= 10) { b.imm.push("poison"); b.ci.push("poisoned"); b.say("Purity of Body."); }
      if (b.L >= 14) { b.saves = ["str", "dex", "con", "int", "wis", "cha"]; b.say("Diamond Soul: proficient in every save."); }
      if (b.L >= 18) { b.add(self("Empty Body", { conds: ["invisible"], mods: { resist: "acid bludgeoning cold fire lightning necrotic piercing poison psychic radiant slashing thunder".split(" ") }, rounds: 10 }, { use: { res: "ki", n: 4 } })); b.say("Empty Body (ki)."); }
      if (b.L >= 20) { b.t.refill = { ki: 4 }; b.say("Perfect Self: starts a fight with 4 ki if it had none left."); }
    },
    subs: {
      openhand: { name: "Way of the Open Hand", text: "Flurry blows knock enemies down.", f(b) { const k = JSON.parse(JSON.stringify(b.fist)); Object.assign(k, { id: "open-hand", name: "Open Hand strike", passive: 1, rider: { save: { stat: "dex", dc: b.dc }, status: { name: "Prone", conds: ["prone"], until: "stand", rounds: 99 } } }); b.abilities.push(k); const fl = b.abilities.find(a => a.id === "flurry"); if (fl) fl.multi = ["open-hand", "open-hand"]; } },
      ember: { name: "Way of the Ember", own: 1, text: "Fists burn, and ki becomes a cone of fire.", f(b) { b.fist.dmg.push(["1d4", "fire"]); b.abilities.push({ id: "ember-breath", name: "Ember Breath", cost: "action", range: 0, magical: 1, use: { res: "ki", n: 2 }, save: { stat: "dex", dc: b.dc, half: true }, dmg: [[(2 + Math.floor(b.L / 3)) + "d6", "fire"]], area: { shape: "cone", size: 15, self: 1 } }); } },
      quietstep: { name: "Way of the Quiet Step", own: 1, text: "Slips past blows: halves one hit a round and is hard to pin down.", f(b) { b.t.uncanny = 1; b.t.nimble = 1; } }
    }
  },
  paladin: {
    name: "Paladin", hd: 10, saves: ["wis", "cha"], order: ["str", "cha", "con", "wis", "dex", "int"], armour: "heavy", weapons: ["longsword", "battleaxe", "warhammer", "greatsword", "maul", "glaive", "halberd"], extra: 5, cast: "half", stat: "cha",
    spells: ["bless", "shield of faith", "cure wounds", "heroism", "command", "lesser restoration", "dispel magic", "revivify", "banishment"], text: "Smites with holy power and protects those nearby.",
    f(b) {
      const n = Math.max(1, Math.floor(b.L * 5 / 2));
      b.add({ id: "lay-on-hands", name: "Lay on Hands", cost: "action", side: "ally", range: 5, use: { per: 2 }, heal: String(n) }); b.say("Lay on Hands (" + b.L * 5 + " hit points, in two uses).");
      if (b.L >= 2) { b.t.smite = 1; b.say("Divine Smite."); }
      if (b.L >= 6) { b.t.saveAura = Math.max(1, b.m("cha")); b.say("Aura of Protection: +" + b.t.saveAura + " to nearby allies' saves."); }
      if (b.L >= 10) { b.t.courage = 1; b.say("Aura of Courage: nearby allies cannot be frightened."); }
      if (b.L >= 18) { b.t.wideAura = 1; b.say("Both auras reach 30 feet instead of 10."); }
      if (b.L >= 14) { b.add({ id: "cleansing-touch", name: "Cleansing Touch", cost: "action", side: "ally", range: 5, use: { per: Math.max(1, b.m("cha")) }, special: "dispel", mine: 1, sure: 1 }); b.say("Cleansing Touch: ends one spell on an ally."); }
      if (b.L >= 11) { b.t.improvedSmite = "1d8"; b.say("Improved Divine Smite."); }
    },
    subs: {
      devotion: { name: "Oath of Devotion", text: "Sacred Weapon: adds Charisma to hit.", f(b) { b.add(self("Sacred Weapon", { mods: { atk: Math.max(1, b.m("cha")) } }, { use: { per: 1 } }));
        b.spells.push("guardian of faith", "flame strike"); if (b.L >= 7) { b.t.devotion = 1; b.say("Aura of Devotion: nearby allies cannot be charmed."); }
        if (b.L >= 20) { b.add({ id: "holy-nimbus", name: "Holy Nimbus", cost: "action", range: 0, magical: 1, use: { per: 1 }, zone: { follow: 1, radius: 30, startOnly: 1, dmg: [["10", "radiant"]], look: "holy" } }); b.say("Holy Nimbus: sunlight that burns enemies within 30 feet."); } } },
      ashes: { name: "Oath of Ashes", own: 1, text: "Swears to destroy: advantage on attacks for a few rounds.", f(b) { b.add(self("Oath of Ashes", { mods: { advAtk: 1 }, rounds: 3 }, { use: { per: 1 } })); } },
      shelter: { name: "Oath of Shelter", own: 1, text: "Halves one blow a round against yourself and shields allies.", f(b) { b.t.uncanny = 1; b.add({ id: "shelter", name: "Sheltering Light", cost: "bonus", side: "ally", range: 30, targets: 4, use: { per: 1 }, status: { name: "Sheltered", temp: String(b.L + b.m("cha")) } }); } }
    }
  },
  ranger: {
    name: "Ranger", hd: 10, saves: ["str", "dex"], order: ["dex", "wis", "con", "str", "int", "cha"], armour: "medium", weapons: ["longbow", "shortswords", "scimitars", "rapier"], extra: 5, cast: "half", stat: "wis",
    spells: ["hunter's mark", "cure wounds", "spike growth", "fog cloud", "silence", "conjure animals", "lesser restoration", "stoneskin", "conjure woodland beings"], text: "Marks a target and wears it down from afar.", f(b) { if (b.L >= 20) { b.t.foeSlayer = { n: Math.max(0, b.m("wis")), types: b.foes }; b.say("Foe Slayer: once on each of its turns, adds its Wisdom bonus to an attack or its damage against " + b.foes.map(k => FOE_KINDS[k]).join(", ") + "."); } },
    subs: {
      hunter: { name: "Hunter", text: "Colossus Slayer: +1d8 damage once a turn against anyone already hurt. Later, hard to hit twice.", f(b) { b.t.hitDie = "1d8"; b.t.hurtOnly = 1; if (b.L >= 11) b.volley = 1; if (b.L >= 7) b.t.multiDefense = 1; if (b.L >= 15) b.t.uncanny = 1; } },
      snare: { name: "Snare Keeper", own: 1, text: "Throws nets and traps that hold a group in place.", f(b) { b.add({ id: "snare", name: "Snare Field", cost: "bonus", range: 60, use: { per: 2 }, save: { stat: "str", dc: b.dc }, area: { shape: "cube", size: 15, selective: 1 }, status: { name: "Snared", conds: ["restrained"], escape: b.dc } }); } },
      nightstalker: { name: "Night Stalker", own: 1, text: "Strikes first, unseen, and sees in the dark.", f(b) { b.dark = 120; b.t.init = (b.t.init || 0) + b.m("wis"); b.add(self("First Shadow", { conds: ["invisible"], rounds: 1 }, { use: { per: 1 } })); } }
    }
  },
  rogue: {
    name: "Rogue", hd: 8, saves: ["dex", "int"], order: ["dex", "con", "wis", "cha", "int", "str"], armour: "light", weapons: ["shortswords", "scimitars", "rapier", "dagger", "shortbow"], boosts: [10],
    text: "One precise, deadly hit a turn.",
    f(b) { b.t.sneak = Math.ceil(b.L / 2) + "d6"; b.say("Sneak Attack " + b.t.sneak + "."); if (b.L >= 2) { b.t.nimble = 1; b.t.cunning = 1; b.say("Cunning Action."); } if (b.L >= 3) { b.t.aim = 1; b.say("Steady Aim: stand still and use a bonus action for advantage on one attack."); } if (b.L >= 5) { b.t.uncanny = 1; b.say("Uncanny Dodge."); } if (b.L >= 7) { b.t.evasion = 1; b.say("Evasion."); } if (b.L >= 15) { b.saves.push("wis"); b.say("Slippery Mind."); } if (b.L >= 18) { b.t.elusive = 1; b.say("Elusive: no attack has advantage against you."); } if (b.L >= 20) { b.t.strokeOfLuck = 1; b.say("Stroke of Luck."); } },
    subs: {
      thief: { name: "Thief", text: "Fast Hands: drinks or gives a potion as a bonus action.", f(b) { b.quickPotion = 1; b.potions += 1; } },
      venom: { name: "Venomist", own: 1, text: "Coated blades poison the target.", f(b) { b.riderDmg.push(["1d4", "poison"]); b.rider = { save: { stat: "con", dc: 8 + b.pb + b.m("dex") }, status: { name: "Poisoned", conds: ["poisoned"], saveEnds: 1 } }; } },
      duellist: { name: "Duellist", own: 1, text: "Better guard and quick reflexes.", f(b) { b.acBonus += 1; b.t.init = (b.t.init || 0) + b.pb; b.riderDmg.push(["1d4", "piercing"]); } }
    }
  },
  sorcerer: {
    name: "Sorcerer", hd: 6, saves: ["con", "cha"], order: ["cha", "con", "dex", "wis", "int", "str"], armour: "mage", weapons: ["dagger"], cast: "full", stat: "cha",
    cantrips: ["fire bolt"], spells: ["shield", "burning hands", "magic missile", "sleep", "scorching ray", "web", "misty step", "hold person", "fireball", "haste", "counterspell", "slow", "sleet storm", "stinking cloud", "fog cloud", "darkness", "wall of fire", "ice storm", "greater invisibility", "cone of cold", "insect plague", "cloudkill", "wall of stone", "chain lightning", "disintegrate", "fire storm", "incendiary cloud", "sunburst", "meteor swarm", "mirror image", "invisibility", "dispel magic", "banishment", "polymorph", "power word kill"],
    text: "Born with magic; few spells, thrown hard.", f(b) { b.t.warCaster = 1; if (b.L >= 3) { b.t.quicken = 1; b.pool("sorcery", b.L); b.say("Quickened Spell: a spell and a cantrip in one turn, for 2 of " + b.L + " sorcery points."); } if (b.L >= 20) b.say("Sorcerous Restoration: 4 sorcery points back after a short rest."); },
    subs: {
      draconic: { name: "Draconic Bloodline", text: "Scaly skin, more hit points, hotter fire.", f(b) { b.hpPer += 1; if (b.L >= 6) b.element = ["fire", b.m("cha")]; if (b.L >= 14) b.fly = b.speed; } },
      tempest: { name: "Tempest Blood", own: 1, text: "Thunder and lightning.", f(b) { b.spells.unshift("thunderwave", "shatter", "lightning bolt"); b.res.push("lightning"); if (b.L >= 6) b.element = ["lightning", b.m("cha")]; } },
      void: { name: "Voidborn", own: 1, text: "Drains life to heal itself.", f(b) { b.res.push("necrotic"); b.add({ id: "void-drain", name: "Void Drain", cost: "bonus", range: 60, magical: 1, use: { per: 2 }, save: { stat: "con", dc: b.dc, half: true }, dmg: [[(1 + Math.ceil(b.L / 2)) + "d6", "necrotic"]], lifesteal: 0.5 }); } }
    }
  },
  warlock: {
    name: "Warlock", hd: 8, saves: ["wis", "cha"], order: ["cha", "con", "dex", "wis", "int", "str"], armour: "light", weapons: ["dagger"], cast: "pact", stat: "cha",
    cantrips: ["eldritch blast"], spells: ["burning hands", "bane", "hold person", "misty step", "shatter", "scorching ray", "fear", "hypnotic pattern", "counterspell", "darkness", "blight", "hold monster", "hellish rebuke", "mirror image", "invisibility", "dispel magic", "banishment"],
    text: "Steady force blasts and a few strong spells.", f(b) { if (b.L >= 2) { b.blast = b.m("cha"); b.temp += 8; b.say("Agonizing Blast: adds Charisma to every beam. Fiendish Vigor: 8 temporary hit points."); } if (b.L >= 5) { b.dark = Math.max(b.dark, 120); b.say("Devil's Sight: sees 120 feet in the dark."); } b.arcanum = [[11, "circle of death"], [13, "finger of death"], [15, "power word stun"], [17, "power word kill"]].filter(q => b.L >= q[0]).map(q => q[1]); if (b.arcanum.length) b.say("Mystic Arcanum: " + b.arcanum.map(titleCase).join(", ") + ", once each."); if (b.L >= 20) b.say("Eldritch Master: once a day, a minute between fights brings every pact slot back."); },
    subs: {
      fiend: { name: "The Fiend", text: "Kills grant extra hit points. Adds Fireball.", f(b) { b.t.killTemp = b.L + b.m("cha"); b.spells.unshift("fireball"); if (b.L >= 6) { b.t.ownLuck = "1d10"; b.say("Dark One's Own Luck: +1d10 to one dangerous save."); } if (b.L >= 10) b.res.push("fire"); if (b.L >= 14) { b.t.hurl = "10d10"; b.say("Hurl Through Hell: once a day, a hit sends the target away for a turn and deals 10d10 psychic damage. Fiends are immune."); } } },
      drowned: { name: "The Drowned One", own: 1, text: "Cold tentacles hold an enemy still.", f(b) { b.res.push("cold"); b.add({ id: "drowned-grasp", name: "Drowned Grasp", cost: "bonus", range: 60, magical: 1, use: { per: 2 }, save: { stat: "str", dc: b.dc }, dmg: [[(1 + Math.floor(b.L / 5)) + "d8", "cold"]], status: { name: "Grasped", conds: ["restrained"], escape: b.dc } }); } },
      palelady: { name: "The Pale Lady", own: 1, text: "Healing whispers, and invisibility at the start.", f(b) { b.add({ id: "pale-whisper", name: "Pale Whisper", cost: "bonus", side: "ally", range: 60, use: { per: 2 }, heal: (1 + Math.floor(b.L / 3)) + "d6+" + b.m("cha") }); b.add(self("Pale Veil", { conds: ["invisible"], rounds: 1 }, { use: { per: 1 } })); } }
    }
  },
  wizard: {
    name: "Wizard", hd: 6, saves: ["int", "wis"], order: ["int", "con", "dex", "wis", "cha", "str"], armour: "mage", weapons: ["dagger"], cast: "full", stat: "int",
    cantrips: ["fire bolt"], spells: ["shield", "magic missile", "sleep", "burning hands", "thunderwave", "web", "misty step", "shatter", "scorching ray", "blur", "fireball", "hypnotic pattern", "counterspell", "slow", "haste", "lightning bolt", "grease", "fog cloud", "flaming sphere", "stinking cloud", "sleet storm", "darkness", "wall of fire", "black tentacles", "ice storm", "greater invisibility", "cone of cold", "conjure minor elementals", "hold monster", "cloudkill", "animate objects", "wall of force", "wall of stone", "summon dragon", "chain lightning", "disintegrate", "finger of death", "sunburst", "power word stun", "meteor swarm", "mirror image", "invisibility", "dispel magic", "banishment", "polymorph", "power word kill"],
    text: "The widest choice of area and control spells.", f(b) { if (b.L >= 20) { b.signature = ["fireball", "hypnotic pattern"]; b.say("Signature Spells: Fireball and Hypnotic Pattern, once each without a spell slot."); } },
    subs: {
      evocation: { name: "School of Evocation", text: "Area spells spare allies.", f(b) { b.sculpt = 1; if (b.L >= 10) b.empower = b.m("int"); } },
      warding: { name: "School of Warding", own: 1, text: "A ward soaks damage first.", f(b) { b.temp += 2 * b.L + b.m("int"); b.acBonus += 1; } },
      hours: { name: "School of Hours", own: 1, text: "Bends time: acts early and lends allies speed.", f(b) { b.t.init = (b.t.init || 0) + b.m("int"); b.add({ id: "borrowed-moment", name: "Borrowed Moment", cost: "bonus", side: "ally", range: 60, use: { per: 2 }, status: { name: "Borrowed Moment", mods: { hasteAct: 1 }, rounds: 1 }, notSelf: 1 }); } }
    }
  }
};
/* A fighter who lives by the gun. Original to this project. */
CLASSES.fighter.subs.gunslinger = {
  name: "Gunslinger", own: 1, gun: 1, text: "Reloads firearms in a blink and spends grit on trick shots that floor a target. Quick on the draw, with more critical hits from level 7.",
  f(b) { b.quickLoad = 1; b.t.init = (b.t.init || 0) + b.pb; if (b.L >= 7) b.t.critRange = b.L >= 18 ? 18 : 19; b.pool("grit", b.L >= 15 ? 5 : b.L >= 7 ? 4 : 3); },
  after(s, b) {
    const w = s.abilities.find(a => a.id === "w"); if (!w || !b.w.gun) return;
    const die = b.L >= 18 ? "1d10" : b.L >= 10 ? "1d8" : "1d6", shot = Object.assign(JSON.parse(JSON.stringify(w)), { id: "trick-shot", name: w.name + " trick shot", rider: { save: { stat: "str", dc: 8 + b.pb + b.m("dex") }, status: { name: "Prone", conds: ["prone"], until: "stand", rounds: 99, maxSize: "large" } } });
    shot.dmg.push([die, w.dmg[0][1]]);
    if (b.extra > 1) { shot.passive = 1; s.abilities.push(shot, { id: "trick-volley", name: "Trick shot and " + (b.extra - 1) + " more", cost: "action", use: { res: "grit" }, multi: ["trick-shot"].concat(Array(b.extra - 1).fill("w")) }); } else s.abilities.push(Object.assign(shot, { use: { res: "grit" } }));
  }
};
/* Everything a class is trained with. What it already listed stays first, since the first one is its usual weapon. */
(() => {
  const A = ARSENAL, near = A["Simple, up close"].filter(k => k !== "unarmed"), simple = near.concat(A["Simple, at range"]), all = simple.concat(A["Martial, up close"], A["Martial, at range"], A.Firearms);
  const more = { barbarian: all, fighter: all, paladin: all, ranger: all, bard: simple.concat("longsword", "shortsword", "shortswords", "handcrossbow"), cleric: simple, druid: simple, monk: near.concat("shortsword", "shortswords"), rogue: simple.concat("shortsword", "scimitar", "whip", "handcrossbow"), sorcerer: simple, warlock: simple, wizard: simple };
  for (const c in more) CLASSES[c].weapons = [...new Set(CLASSES[c].weapons.concat(more[c]))];
})();
const ARRAY = [15, 14, 13, 12, 10, 8];
/* What a ranger can choose as a favored enemy. Three by level 14. */
const FOE_KINDS = { aberration: "aberrations", beast: "beasts", celestial: "celestials", construct: "constructs", dragon: "dragons", elemental: "elementals", fey: "fey", fiend: "fiends", giant: "giants", humanoid: "humanoids", monstrosity: "monstrosities", ooze: "oozes", plant: "plants", undead: "undead" };
const favored = l => { const q = [...new Set(l || [])].filter(k => FOE_KINDS[k]).slice(0, 3); return q.length ? q : ["dragon", "giant", "undead"]; };

/* Standard array in the class's favourite order, background bonuses, then level-up increases. */
function autoScores(cls, level, bg, feats, weapon, boon) {
  const c = CLASSES[cls], s = {}, order = c.bowOrder && (WEAPONS[weapon] || {}).fin ? c.bowOrder : c.order;
  order.forEach((k, i) => s[k] = ARRAY[i]);
  if (BACKGROUNDS[bg]) { s[BACKGROUNDS[bg].bonus[0]] += 2; s[BACKGROUNDS[bg].bonus[1]] += 1; }
  return raiseScores(s, order, boostLevels(cls), level, feats, boon);
}
/* Levels that raise ability scores. Fighters and rogues get more of them. */
const boostLevels = cls => [4, 8, 12, 16, 19].concat((CLASSES[cls] || {}).boosts || []).sort((a, b) => a - b);
function raiseScores(s, order, boosts, level, feats, boon) {      // the first feat is free, each later one takes the place of +2; so does an epic boon, always
  s = Object.assign({}, s);
  let pts = Math.max(0, boosts.filter(l => level >= l).length - Math.max(0, (feats || 0) - (boon ? 1 : 0) - 1) - (boon ? 1 : 0)) * 2;
  for (const k of order) while (pts > 0 && s[k] < 20) { s[k]++; pts--; }
  return s;
}

/* A feat that raises an ability score adds 1, up to 20: to the first of its scores that matters to the class and is odd, or else to the most important one. */
function featScore(cls, abil, feat) {
  const l = CLASSES[cls].order.filter(k => feat.plus.includes(k) && abil[k] < 20), k = l.find((k, i) => abil[k] % 2 && CLASSES[cls].order.indexOf(k) < 3) || l[0];
  if (k) abil[k]++; return k || "";
}
/* An epic boon also adds 1 to an ability score, up to 30: the first important one that is odd, since that raises its bonus, or else the best one. */
function boonScore(cls, abil, boon) {
  const l = CLASSES[cls].order.filter(k => !boon.stats || boon.stats.includes(k)), k = l.slice(0, 3).find(k => abil[k] % 2) || l[0];
  abil[k] = Math.min(30, abil[k] + 1); return k;
}

/* What the sprite holds, when that is not what its class usually has. */
const HOLDS = { sword: "longsword greatsword rapier shortsword scimitar whip", daggers: "shortswords scimitars dagger daggers sickle sickles", axe: "greataxe battleaxe halberd handaxe handaxes", hammer: "maul warhammer lighthammer lighthammers", mace: "mace flail morningstar warpick", spear: "spear glaive trident pike lance javelin", bow: "longbow shortbow", crossbow: "lightcrossbow handcrossbow heavycrossbow", pistol: "pistol pepperbox", pistols: "pistols", longgun: "musket blunderbuss longrifle", staff: "quarterstaff", club: "club greatclub", none: "dart sling blowgun" };
function lookOf(o, w, wk) {
  const gun = o.cls === "fighter" && o.sub === "gunslinger", first = STARTERS[o.cls][0]; if (!gun && wk === first.weapon && !!w.shield === !!first.shield) return "";
  const hold = Object.keys(HOLDS).find(k => HOLDS[k].split(" ").includes(wk)); return hold ? [hold, w.shield ? "shield" : "", gun ? "gunslinger" : ""].join("/") : "";
}
/* o = {name, race, cls, sub, bg, level, weapon, shield (true or false; left out, it suits the weapon), second (a weapon to fall back on), armour (a suit; left out, it suits the level), styles (up to two ids), kit (a starting kit id), feats (list of ids), bought (feats paid for with points or credits: they cost no ability points, but take up room like any other), foes (a ranger's favored enemies), extras (features written as data: [{ id, name, text, grants }]), gear (0 to 3, or left out to suit the level), scores (optional, final), spells (optional list)} */
function makeCharacter(o) {
  if ((WEAPONS[o.weapon] || {}).gun && [o.feats, o.bought].some(l => (l || []).includes("quick-loader"))) { const swap = l => (l || []).map(f => f === "quick-loader" ? "gunner" : f); o = Object.assign({}, o, { feats: swap(o.feats), bought: swap(o.bought) }); }   // an old feat that covered crossbows and guns
  let s = assemble(o); const built = s.built, lost = [];
  for (let i = 0; i < 4 && s.featsUnused; i++) {                            // a feat that was turned down costs no ability points and gives none
    lost.push(...s.featsUnused); const kept = s.feats || [], bought = featIds(o.bought).filter(f => kept.includes(f)); s = assemble(Object.assign({}, o, { bought, feats: kept.filter(f => !bought.includes(f)) }));
  }
  s.built = built; if (lost.length) s.featsUnused = lost; return s;
}
function assemble(o) {
  const c = CLASSES[o.cls], race = RACES[o.race] || RACES.human, bg = BACKGROUNDS[o.bg] || { bonus: [] }, L = Math.max(1, Math.min(20, o.level | 0 || 1));
  if (!c) throw new Error("Unknown class: " + o.cls);
  /* Content written as data (grants.js): [id, what it gives]. Features added by hand travel inside the character. */
  const chosenSub = c.subs[o.sub] || Object.values(c.subs)[0], given = [[race.id, race.grants], [bg.id, bg.grants], ...Grants.upTo(chosenSub.levels, L).map(x => [chosenSub.id, x.grants]), ...(o.extras || []).map(x => [x.id, x.grants])].filter(x => x[1]);
  const paid = featIds(o.bought), chosen = featIds(o.feats).filter(f => !paid.includes(f)), raised = {};
  const boon = L >= 19 && (o.feats || []).map(f => FEATS[f]).find(f => f && f.boon);
  const abil = o.scores ? Object.assign({}, o.scores) : autoScores(o.cls, L, o.bg, Math.min(featRoom(L, o.cls), featIds(o.feats).length), o.weapon, !!boon);
  for (const id of o.scores ? paid : paid.concat(chosen).slice(0, featRoom(L, o.cls))) if (FEATS[id].plus) raised[id] = featScore(o.cls, abil, FEATS[id]);
  if (!o.scores) Grants.early(given.map(x => x[1]), abil);
  const plus = boon && !o.scores ? boonScore(o.cls, abil, boon) : "";
  const m = k => Engine.mod(abil[k]), pb = 2 + Math.floor((L - 1) / 4), gear = o.gear == null || o.gear === "" ? (L >= 17 ? 3 : L >= 11 ? 2 : L >= 5 ? 1 : 0) : o.gear | 0;
  const b = {
    L, m, pb, gear, abil, t: {}, abilities: [], pools: {}, features: [], res: (race.res || []).slice(), speed: race.speed, dark: race.dark || 0, armour: c.armour, cast: c.cast, stat: c.stat, spells: (c.spells || []).slice(),
    extra: c.extra && L >= c.extra ? 2 : 1, saves: c.saves.slice(), imm: [], ci: [], fly: 0, hpPer: (race.hpPer || 0) + (bg.hpPer || 0), acBonus: bg.ac || 0, temp: 0, riderDmg: [], potions: 1 + (bg.potions || 0), dc: 8 + pb + (c.stat ? m(c.stat) : m(o.cls === "monk" ? "wis" : "dex")),
    add: a => b.abilities.push(a), pool: (k, n) => b.pools[k] = n, say: t => b.features.push(t), cls: o.cls, foes: favored(o.foes),
    react: (id, name, when, more) => b.abilities.push(Object.assign({ id, name, cost: "reaction", when, range: 5 }, more))
  };
  Object.assign(b.t, race.traits, bg.traits);
  const adv = [...(race.saveAdv || []), ...(b.t.saveAdvAdd || [])]; delete b.t.saveAdvAdd;
  if (adv.length) b.t.saveAdv = adv;
  if (b.t.initProf) { b.t.init = (b.t.init || 0) + pb; delete b.t.initProf; }
  if (race.stone) b.t.stoneEndurance = ["1d12+" + Math.max(0, m("con")), pb];
  b.features.push(race.name + ": " + race.text);
  if (bg.name) b.features.push(bg.name + ": " + bg.text);
  c.f(b);
  const subLevel = 1, sub = c.subs[o.sub] || Object.values(c.subs)[0];
  if (L >= subLevel) { if (sub.f) sub.f(b); b.features.push(sub.name + ": " + sub.text); }
  for (const x of Grants.upTo(sub.levels, L)) if (x.text) b.features.push(sub.name + ": " + x.text);
  for (const x of o.extras || []) b.features.push(x.name + ": " + (x.text || Grants.words(x.grants)));
  for (const [, g] of given) { b.saves.push(...(g.saves || [])); if (g.known) b.spells.unshift(...g.known); }

  for (const id of paid.concat(chosen)) if (FEATS[id].pre && !(FEATS[id].race && !FEATS[id].race.includes(o.race || "human"))) FEATS[id].pre(b);
  const trained = b.armour, suit = suitsFor(b.armour).includes(o.armour) ? ARMOUR[o.armour] : null;
  if (suit) { b.armour = suit.k || "bare"; const heavy = suit.str > abil.str && !o.fitted; if (heavy) b.speed -= 10; b.say("Wears " + suit.name.toLowerCase() + (heavy ? ", which is too heavy for its Strength (10 feet slower)" : "") + "."); }

  // Feats come after the class, so they can see its armour, weapon and saves.
  const hold = handsOf(o); b.wk = hold.wk; b.w = hold.w; b.styles = [];
  const styles = STYLE_LISTS[o.cls] || [], fits = k => styles.includes(k) && !b.styles.includes(k) && !STYLES[k].need(b.w, b.armour);
  for (let i = 0, n = styleRoom(o.cls, L, o.sub || Object.keys(c.subs)[0]); i < n; i++) { const k = [(o.styles || [])[i], ...styles].find(fits); if (k) { b.styles.push(k); b.say("Fighting Style, " + STYLES[k].name + ": " + STYLES[k].text); } }
  const styled = k => b.styles.includes(k);
  if (styled("great-weapon")) b.t.greatWeapon = 1;
  if (styled("defence")) b.acBonus++;
  if (styled("protection")) b.react("style-ward", "Protection", "ward");
  const feats = [], noFeat = [];
  for (const id of paid.concat(chosen)) {
    const f = FEATS[id];
    const why = feats.length >= featRoom(L, o.cls) ? "no room at this level" : L < (f.min || 1) ? "needs level " + f.min : f.boon && feats.some(x => x.boon) ? "only one boon" : f.race && !f.race.includes(o.race || "human") ? "for another race" : f.need ? f.need(b) : "";
    if (why) { noFeat.push([id, why]); continue; }
    if (f.f) f.f(b); feats.push(f); b.features.push(f.name + ": " + f.text + (f.boon && plus ? " +1 " + plus.toUpperCase() + "." : raised[id] ? " (+1 " + raised[id].toUpperCase() + ")" : ""));
  }

  if (o.race === "tiefling" && L >= 3) b.abilities.push(...makeSpell("hellish rebuke", { dc: 8 + pb + m("cha"), atk: 0, mod: m("cha"), level: L, per: 1 }).map(a => Object.assign(a, { id: "race-rebuke", dmg: [["3d10", "fire"]] })));

  if (race.once && L >= race.once[1]) b.abilities.push(...makeSpell(race.once[0], { dc: 8 + pb + m("cha"), atk: 0, mod: m("cha"), level: L, per: 1 }).map(a => Object.assign(a, { id: "race-spell" })));

  if (b.wild) b.abilities.push({ id: "wild-shape", name: "Wild Shape", cost: b.moon ? "bonus" : "action", side: "self", ...(L >= 20 && o.cls === "druid" ? {} : { use: { per: 2, short: 1 } }), shape: { pick: b.wild.split(" "), ...(b.moon && L >= 6 ? { magic: 1 } : {}) } });

  // Weapon
  const wk = b.wk, w = b.w, one = w.shield || styled("duelling"), die = w.d2 && !one ? w.d2 : w.d;
  const wst = o.cls === "monk" ? "dex" : w.fin ? "dex" : w.st, bow = !!w.range;
  const flat = m(wst) + gear + (bg.dmg || 0) + (styled("duelling") ? 2 : 0);
  if (!(o.cls === "monk" && wk === "unarmed")) {
    const atk = { id: "w", name: w.w || w.name, cost: "action", attack: pb + m(wst) + gear + (styled("archery") ? 2 : 0) + (bow && bg.ranged ? 1 : 0), melee: !bow, range: bow ? w.range : w.reach || 5, ...(bow ? { long: w.long || w.range * 4, ...(w.tossed ? { thrown: 1 } : { ammo: 1 }) } : {}), weapon: true, magical: gear > 0, plus: gear, dmg: [[die + (flat >= 0 ? "+" : "") + flat, w.t], ...b.riderDmg] };
    if (w.fin) atk.finesse = 1;
    if (b.rider) atk.rider = b.rider;
    b.abilities.unshift(atk);
    if (w.load && b.extra > 1 && !b.quickLoad) b.say("Loading: the " + (w.w || w.name).toLowerCase() + " fires only once an action.");
    else if (b.extra > 1) b.abilities.push({ id: "attack-action", name: "Attack x" + b.extra, cost: "action", alt: bow ? "blade" : "javelin", multi: Array(b.extra).fill("w") });
    if (w.two) b.abilities.push(Object.assign({}, atk, { id: "off-hand", name: "Off-hand strike", cost: "bonus", follow: 1, dmg: [[w.d + (gear + (styled("two-weapon") ? Math.max(0, m(wst)) : 0) ? "+" + (gear + (styled("two-weapon") ? Math.max(0, m(wst)) : 0)) : ""), w.t], ...b.riderDmg] }));
  } else if (b.extra > 1) b.abilities.push({ id: "attack-action", name: "Attack x2", cost: "action", alt: "sidearm", multi: ["fist", "fist"] });
  /* The other weapon: the one asked for, a throw of the main one, or whatever suits the class. */
  const W2 = o.second !== wk && c.weapons.includes(o.second) && o.second !== "unarmed" ? WEAPONS[o.second] : null, spare = W2 && (bow ? !W2.range : W2.range || W2.hurl) ? W2 : null, light = ["rogue", "bard", "monk"].includes(o.cls);
  const other = (id, x, plus) => { const near = bow, st = m(x.fin || o.cls === "monk" ? "dex" : "str"), n = st + plus, r = near ? [x.reach || 5] : x.range ? [x.range, x.long || x.range * 4] : x.hurl; b.abilities.push({ id, name: (x.w || x.name) + (!near && !x.range ? " (thrown)" : ""), cost: "action", attack: pb + n + (!near && styled("archery") && x.range ? 2 : 0), melee: near, range: r[0], ...(near ? {} : { long: r[1], ...(x.range && !x.tossed ? { ammo: 1 } : { thrown: 1 }) }), weapon: true, ...(plus ? { magical: true, plus } : {}), ...(x.fin ? { finesse: 1 } : {}), dmg: [[x.d + (n >= 0 ? "+" : "") + n, x.t]] }); };
  const hurls = w.hurl && !light && !spare && !(b.cast && wk === "dagger");
  if (spare) other(bow ? "blade" : light ? "sidearm" : "javelin", spare, 0);
  else if (hurls) other("javelin", w, gear);
  else if (!bow && ["fighter", "barbarian", "paladin", "ranger", "cleric"].includes(o.cls) && !w.range) {
    const js = Math.max(m("str"), m("dex")), j = { id: "javelin", name: "Javelin", cost: "action", attack: pb + js, melee: false, range: 30, long: 120, weapon: true, dmg: [["1d6" + (js >= 0 ? "+" : "") + js, "piercing"]] };
    b.abilities.push(j);
  }
  if (!bow && light && !spare) {      // something to do before closing in
    const d = m("dex"), far = o.cls === "monk" ? ["Dart", "1d4", 20] : ["Shortbow", "1d6", 80];
    b.abilities.push({ id: "sidearm", name: far[0], cost: "action", attack: pb + d, melee: false, range: far[2], long: far[2] === 20 ? 60 : 320, weapon: true, finesse: 1, dmg: [[far[1] + (d >= 0 ? "+" : "") + d, "piercing"]] });
  }
  if (bow && !spare) {                                         // a blade for when enemies close in, and for opportunity attacks
    const d = m("dex");
    b.abilities.push({ id: "blade", name: "Shortsword", cost: "action", attack: pb + d, melee: true, range: 5, weapon: true, finesse: 1, dmg: [["1d6" + (d >= 0 ? "+" : "") + d, "piercing"]] });
  }
  for (const id of ["javelin", "sidearm", "blade"]) {          // Extra Attack works with every weapon
    const a = b.abilities.find(x => x.id === id);
    if (a && b.extra > 1 && !(spare && spare.load && !b.quickLoad)) b.abilities.push({ id: id + "-x", name: a.name + " x" + (o.cls === "monk" ? 2 : b.extra), cost: "action", multi: Array(o.cls === "monk" ? 2 : b.extra).fill(id) });
  }
  for (const a of b.abilities) if (a.attack == null && a.alt && !b.abilities.some(x => x.id === a.alt)) delete a.alt;
  for (const a of b.abilities) if (a.copy) { const src = b.abilities.find(x => x.id === a.copy); delete a.copy; const keep = { id: a.id, name: a.name, cost: a.cost, needs: a.needs, follow: 1 }; Object.assign(a, JSON.parse(JSON.stringify(src)), keep); }

  // Weapon masteries. They do nothing unless the fight uses that rule.
  if (MASTERS.includes(o.cls)) for (const [id, k] of [["w", w.mast], ["off-hand", w.mast], ["javelin", spare ? spare.mast : hurls ? w.mast : "slow"], ["sidearm", spare ? spare.mast : "vex"], ["blade", spare ? spare.mast : "vex"]]) {
    const a = b.abilities.find(x => x.id === id); if (!a || !k) continue;
    const n = m(id === "w" || id === "off-hand" ? wst : id === "javelin" ? "str" : "dex"); a.mastery = [k, k === "graze" ? Math.max(0, n) : k === "topple" ? 8 + pb + n : 0];
  }

  // Volley and Whirlwind Attack: one swing or shot at everyone in a small area.
  if (b.volley) {
    const near = b.abilities.find(a => a.id === (bow ? "blade" : "w")), far = b.abilities.find(a => a.id === (bow ? "w" : "javelin"));
    const all = (a, more) => { const q = Object.assign(JSON.parse(JSON.stringify(a)), more); delete q.long; delete q.rider; b.abilities.push(q); };
    if (far) all(far, { id: "volley", name: "Volley", area: { shape: "sphere", size: 10, selective: 1 } });
    if (near) all(near, { id: "whirlwind", name: "Whirlwind Attack", range: 0, area: { shape: "aura", size: 5, self: 1, selective: 1 } });
    b.say("Volley and Whirlwind Attack: attacks everyone in a small area.");
  }
  // Things anyone can try. The strong grab and shove; with Extra Attack that takes the place of one swing.
  b.abilities.push({ id: "help", name: "Help", cost: "action", side: "ally", notSelf: 1, range: 5, status: { name: "Helped", mods: { advAtk: 1 }, once: 1, rounds: 1 } });
  if (m("str") >= 2) {
    const dc = 8 + pb + m("str"), big = race.size === "small" ? "medium" : "large";
    b.abilities.push({ id: "shove", name: "Shove", cost: "action", melee: true, range: 5, save: { stat: "str", dc }, status: { name: "Prone", conds: ["prone"], until: "stand", rounds: 99, maxSize: big } });
    if (!w.shield && !w.two) b.abilities.push({ id: "grapple", name: "Grapple", cost: "action", melee: true, range: 5, save: { stat: "str", dc }, status: { name: "Grappled", conds: ["grappled"], bound: 1, escape: dc, rounds: 99, maxSize: big } });
    const own = ["w", "fist"].find(id => b.abilities.some(a => a.id === id));
    if (b.extra > 1 && !bow && own) b.abilities.push({ id: "shove-x", name: "Shove and strike", cost: "action", multi: ["shove", ...Array(b.extra - 1).fill(own)] });
  }

  // Magic
  if (b.cast) {
    const eff = b.cast === "full" ? L : b.cast === "half" ? (L >= 2 ? Math.ceil(L / 2) : 0) : b.cast === "third" ? (L >= 3 ? Math.ceil(L / 3) : 0) : 0;
    let top = 0;
    if (b.cast === "pact") { top = Math.min(5, Math.ceil(L / 2)); b.pools["slot" + top] = L >= 17 ? 4 : L >= 11 ? 3 : L >= 2 ? 2 : 1; }
    else if (eff) { FULL[eff - 1].forEach((n, i) => { b.pools["slot" + (i + 1)] = n; top = i + 1; }); }
    b.dc = 8 + pb + m(b.stat);
    const ctx = { dc: b.dc, atk: pb + m(b.stat), mod: m(b.stat), level: L, healBonus: b.healBonus, sculpt: b.sculpt };
    const avail = [...new Set(b.spells)].filter(n => SPELLS[n] && SPELLS[n].l <= top);
    const limit = b.cast === "full" ? L + Math.max(1, m(b.stat)) : b.cast === "pact" ? L + 1 : Math.max(1, Math.floor(L / 2) + Math.max(1, m(b.stat)));
    let known = o.spells ? avail.filter(n => o.spells.includes(n)) : [];
    if (!o.spells) for (let i = 0; known.length < Math.min(limit, avail.length); i++) for (let l = top; l >= 1 && known.length < limit; l--) { const pick = avail.filter(n => SPELLS[n].l === l)[i]; if (pick) known.push(pick); }
    b.known = known; b.avail = avail; b.limit = limit;
    for (const [n, sign] of [...(c.cantrips || []), ...known].map(n => [n]).concat((b.signature || []).map(n => [n, 1]))) for (const a of makeSpell(n, sign ? Object.assign({ per: 1 }, ctx) : ctx)) {
      if (sign) { a.id = "sign-" + a.id; a.name += " (signature)"; a.use.short = 1; }
      if (n === "eldritch blast" && b.blast) a.dmg = [["1d10+" + b.blast, "force"]];
      if (b.empower && a.dmg && !a.count && /^(fire bolt|ray of frost|burning hands|fireball|lightning bolt|ice storm|cone of cold|chain lightning|sunburst|meteor swarm|shatter|thunderwave)$/.test(n)) a.dmg = a.dmg.map((d, i) => i ? d : [d[0] + "+" + b.empower, d[1]]);
      if (b.element && a.dmg && a.dmg.some(d => d[1] === b.element[0]) && a.cost === "action") a.dmg = a.dmg.map((d, i) => i ? d : [d[0] + "+" + b.element[1], d[1]]);
      b.abilities.push(a);
    }
  }
  for (const n of b.arcanum || []) b.abilities.push(...makeSpell(n, { dc: b.dc, atk: pb + m(b.stat), mod: m(b.stat), level: L, per: 1 }));
  for (const n of [race.cantrip, bg.cantrip]) if (n && !b.abilities.some(a => a.id === "sp-" + n.replace(/ /g, "-"))) { const st = b.stat || (n === "sacred flame" ? "wis" : "cha"), best = Math.max(m(st), m("int"), m("wis"), m("cha")); b.abilities.push(...makeSpell(n, { dc: 8 + pb + best, atk: pb + best, mod: best, level: L })); }
  if (race.breath) b.abilities.push({ id: "breath", name: "Dragon Breath", cost: "action", range: 0, magical: 1, use: { per: pb }, save: { stat: "dex", dc: 8 + pb + m("con"), half: true }, dmg: [[(L >= 17 ? 4 : L >= 11 ? 3 : L >= 5 ? 2 : 1) + "d10", "fire"]], area: { shape: "cone", size: 15, self: 1 } });
  if (b.potions) b.abilities.push({ id: "potion", name: "Healing Potion", cost: b.quickPotion ? "bonus" : "action", side: "ally", range: 5, use: { per: b.potions }, heal: "2d4+2" });

  // Armour and hit points
  const dx = m("dex"), sh = w.shield ? 2 : 0;
  const base = (suit ? suit.ac + Math.min(suit.cap == null ? 99 : suit.cap, dx) : { heavy: L >= 5 ? 18 : 16, medium: (L >= 5 ? 15 : 14) + Math.min(2, dx), light: (L >= 5 ? 12 : 11) + dx, mage: 13 + dx, barb: 10 + dx + m("con"), monk: 10 + dx + m("wis") }[b.armour]), ac = (b.scales && b.armour !== "heavy" && b.armour !== "medium" ? Math.max(base, 13 + dx) : base) + sh + b.acBonus + (gear > 1 ? gear - 1 : 0);
  const hp = c.hd + m("con") + (L - 1) * (c.hd / 2 + 1 + m("con")) + L * b.hpPer + (bg.hpFlat || 0);
  const saves = {}; [...new Set(b.saves)].forEach(k => saves[k] = m(k) + pb);
  const sheet = {
    id: "pc-" + Importer.slug(o.name || c.name), name: o.name || c.name, kind: "pc", size: race.size, type: "humanoid", level: L, hd: c.hd, cls: c.name, sub: sub.name, race: race.name, bg: bg.name || "", prof: pb,
    ac, hp: Math.max(1, hp), speed: b.speed, ...(b.fly ? { fly: b.fly } : {}), abil, saves, res: [...new Set(b.res)], imm: b.imm, vuln: [], ci: b.ci, dark: b.dark, blind: 0, metal: b.armour === "heavy" || b.armour === "medium", traits: b.t, pools: b.pools, abilities: b.abilities, features: b.features, notes: [], built: JSON.parse(JSON.stringify(o))
  };
  if (b.temp) sheet.temp = b.temp;
  if (w.shield) sheet.shield = 1;
  sheet.trained = trained;
  { const l = lookOf(o, w, wk); if (l) sheet.look = l; }
  if (gear > 1) sheet.plusArmour = gear - 1;
  if (b.known) { sheet.known = b.known; sheet.avail = b.avail; sheet.limit = b.limit; }
  const out = JSON.parse(JSON.stringify(sheet));
  if (sub.after) sub.after(out, b);
  for (const [id, g] of given) Grants.apply(out, g, id, { built: 1 });
  for (const f of feats) if (f.after) f.after(out, b);
  if (feats.length) out.feats = feats.map(f => f.id); if (noFeat.length) out.featsUnused = noFeat;
  const kit = (STARTERS[o.cls] || []).find(k => k.id === o.kit), stuff = (kit ? kit.items : []).concat(o.items || []);
  if (stuff.length) { const no = Items.equip(out, stuff); out.features.push("Items: " + (Items.words(out.worn.list) || "none in use")); if (no.length) out.unused = no; }
  return out;
}
