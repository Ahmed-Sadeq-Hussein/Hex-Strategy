/* Spells, written as data. Numbers follow the free fifth edition rules (SRD 5.1, CC-BY-4.0).
   atk = a spell attack; save = the saving throw; MOD in dice = the caster's ability modifier.
   Cantrip dice grow at levels 5, 11 and 17. `up` is what one extra slot level adds. */
const SPELLS = {
  // cantrips
  "fire bolt": { l: 0, range: 120, atk: 1, dmg: [["1d10", "fire"]] },
  "sacred flame": { l: 0, noCover: 1, range: 60, save: "dex", dmg: [["1d8", "radiant"]] },
  "ray of frost": { l: 0, range: 60, atk: 1, dmg: [["1d8", "cold"]], status: { name: "Chilled", mods: { speed: 0.67 }, rounds: 1 } },
  "eldritch blast": { l: 0, range: 120, atk: 1, beams: 1, dmg: [["1d10", "force"]] },
  "vicious mockery": { l: 0, range: 60, save: "wis", dmg: [["1d4", "psychic"]], status: { name: "Mocked", mods: { disAtk: 1 }, once: 1, rounds: 1 } },
  "chill touch": { l: 0, range: 120, atk: 1, dmg: [["1d8", "necrotic"]], status: { name: "Grave chill", mods: { noHeal: 1 }, rounds: 1 } },
  "acid splash": { l: 0, range: 60, save: "dex", dmg: [["1d6", "acid"]], area: { shape: "sphere", size: 5, max: 2, selective: 1 } },
  "poison spray": { l: 0, range: 10, save: "con", dmg: [["1d12", "poison"]] },
  "shocking grasp": { l: 0, range: 5, atk: 1, melee: 1, dmg: [["1d8", "lightning"]], status: { name: "Shocked", mods: { noReact: 1 }, rounds: 1 } },
  "produce flame": { l: 0, range: 30, atk: 1, dmg: [["1d8", "fire"]] },
  // level 1
  "magic missile": { l: 1, darts: 3, range: 120, dmg: [["3d4+3", "force"]], up: { dmg: "1d4+1" } },
  "burning hands": { l: 1, save: "dex", half: 1, dmg: [["3d6", "fire"]], area: { shape: "cone", size: 15, self: 1 }, up: { dmg: "1d6" } },
  "thunderwave": { l: 1, push: 2, save: "con", half: 1, dmg: [["2d8", "thunder"]], area: { shape: "line", size: 15, width: 15, self: 1 }, up: { dmg: "1d8" } },
  "sleep": { l: 1, range: 90, special: "sleep", pool: "5d8", area: { shape: "sphere", size: 20 }, up: {}, status: { name: "Asleep", conds: ["unconscious"], endOnDmg: 1, wake: 1, charm: 1, not: ["undead"], rounds: 10 } },
  "bless": { l: 1, range: 30, side: "ally", targets: 3, conc: 1, up: { targets: 1 }, status: { name: "Blessed", mods: { atkDice: "1d4", saveDice: "1d4" } } },
  "bane": { l: 1, range: 30, save: "cha", conc: 1, area: { shape: "sphere", size: 15, selective: 1, max: 3 }, status: { name: "Baned", mods: { atkDice: "-1d4", saveDice: "-1d4" } } },
  "cure wounds": { l: 1, range: 5, side: "ally", heal: "1d8+MOD", up: { heal: "1d8" } },
  "healing word": { l: 1, range: 60, cost: "bonus", side: "ally", heal: "1d4+MOD", up: { heal: "1d4" } },
  "shield": { l: 1, cost: "reaction", special: "shield" },
  "guiding bolt": { l: 1, range: 120, atk: 1, dmg: [["4d6", "radiant"]], up: { dmg: "1d6" }, status: { name: "Lit up", mods: { advAgainst: 1 }, once: 1, rounds: 1 } },
  "faerie fire": { l: 1, range: 60, save: "dex", conc: 1, area: { shape: "cube", size: 20 }, status: { name: "Outlined", mods: { advAgainst: 1 } } },
  "hunter's mark": { l: 1, range: 90, cost: "bonus", conc: 1, status: { name: "Marked", mods: { mark: "1d6" } } },
  "shield of faith": { l: 1, range: 60, cost: "bonus", side: "ally", conc: 1, status: { name: "Shield of Faith", mods: { ac: 2 } } },
  "entangle": { l: 1, range: 90, save: "str", conc: 1, area: { shape: "cube", size: 20 }, status: { name: "Entangled", conds: ["restrained"], escape: "DC" } },
  "inflict wounds": { l: 1, range: 5, atk: 1, melee: 1, dmg: [["3d10", "necrotic"]], up: { dmg: "1d10" } },
  "command": { l: 1, range: 60, save: "wis", status: { name: "Commanded", conds: ["halted"], until: "tgtEnd", rounds: 1, not: ["undead"] }, up: { targets: 1 } },
  "heroism": { l: 1, range: 5, side: "ally", conc: 1, status: { name: "Heroism", tempTurn: "MOD" } },
  "false life": { l: 1, side: "self", status: { name: "False Life", temp: "1d4+4" } },
  "hellish rebuke": { l: 1, cost: "reaction", when: "rebuke", range: 60, save: "dex", half: 1, dmg: [["2d10", "fire"]], up: { dmg: "1d10" } },
  "grease": { l: 1, range: 60, area: { shape: "cube", size: 10 }, zone: { any: 1, ground: 1, difficult: 1, save: "dex", look: "grease", status: { name: "Prone", conds: ["prone"], until: "stand", rounds: 99 } } },
  "fog cloud": { l: 1, range: 120, conc: 1, area: { shape: "sphere", size: 20 }, zone: { any: 1, obscure: 1, look: "fog" } },
  // level 2
  "scorching ray": { l: 2, range: 120, atk: 1, count: 3, dmg: [["2d6", "fire"]], up: { count: 1 } },
  "acid arrow": { l: 2, range: 90, atk: 1, dmg: [["4d4", "acid"]], up: { dmg: "1d4" } },
  "hold person": { l: 2, range: 60, save: "wis", conc: 1, status: { name: "Held", conds: ["paralyzed"], saveEnds: 1, only: ["humanoid"] }, up: { targets: 1 } },
  "invisibility": { l: 2, range: 5, side: "ally", conc: 1, up: { targets: 1 }, status: { name: "Unseen", conds: ["invisible"], frail: 1 } },
  "mirror image": { l: 2, side: "self", status: { name: "Mirror Images", images: 3, rounds: 10 } },
  "lesser restoration": { l: 2, range: 5, side: "ally", cure: ["blinded", "paralyzed", "poisoned"] },
  "web": { l: 2, range: 60, conc: 1, area: { shape: "cube", size: 20 }, zone: { any: 1, difficult: 1, late: 1, burns: 1, look: "web", save: "dex", status: { name: "Webbed", conds: ["restrained"], escape: "DC" } } },
  "misty step": { l: 2, cost: "bonus", side: "self", teleport: 30 },
  "dimension door": { l: 4, side: "self", teleport: 500 },
  "shatter": { l: 2, range: 60, save: "con", half: 1, dmg: [["3d8", "thunder"]], area: { shape: "sphere", size: 10 }, up: { dmg: "1d8" } },
  "spiritual weapon": { l: 2, range: 60, cost: "bonus", atk: 1, dmg: [["1d8+MOD", "force"]], again: { cost: "bonus" } },
  "blur": { l: 2, side: "self", conc: 1, status: { name: "Blurred", mods: { disAgainst: 1 } } },
  "moonbeam": { l: 2, range: 120, conc: 1, area: { shape: "sphere", size: 5 }, zone: { any: 1, save: "con", half: 1, dmg: [["2d10", "radiant"]], late: 1, look: "holy" }, up: { zone: "1d10" } },
  "blindness": { l: 2, range: 30, save: "con", status: { name: "Blinded", conds: ["blinded"], saveEnds: 1 }, up: { targets: 1 } },
  "flaming sphere": { l: 2, range: 60, conc: 1, area: { shape: "sphere", size: 5 }, zone: { any: 1, startOnly: 1, save: "dex", half: 1, dmg: [["2d6", "fire"]], steer: 30, look: "fire" }, up: { zone: "1d6" } },
  "spike growth": { l: 2, range: 150, conc: 1, area: { shape: "sphere", size: 20 }, zone: { any: 1, ground: 1, difficult: 1, step: 1, dmg: [["2d4", "piercing"]], look: "spikes" } },
  "silence": { l: 2, range: 120, conc: 1, area: { shape: "sphere", size: 20 }, zone: { any: 1, noCast: 1, look: "hush" } },
  "darkness": { l: 2, range: 60, conc: 1, area: { shape: "sphere", size: 15 }, zone: { any: 1, obscure: 1, look: "dark" } },
  // level 3
  "fireball": { l: 3, range: 150, save: "dex", half: 1, dmg: [["8d6", "fire"]], area: { shape: "sphere", size: 20 }, up: { dmg: "1d6" } },
  "lightning bolt": { l: 3, save: "dex", half: 1, dmg: [["8d6", "lightning"]], area: { shape: "line", size: 100, width: 5, self: 1 }, up: { dmg: "1d6" } },
  "haste": { l: 3, range: 30, side: "ally", conc: 1, status: { name: "Hasted", crash: 1, mods: { ac: 2, speed: 2, hasteAct: 1, saveAdv: ["dex"] } } },
  "slow": { l: 3, range: 120, save: "wis", conc: 1, area: { shape: "cube", size: 40, selective: 1, max: 6 }, status: { name: "Slowed", mods: { ac: -2, speed: 0.5, dexSave: -2, oneAttack: 1, noReact: 1 }, saveEnds: 1 } },
  "spirit guardians": { l: 3, conc: 1, zone: { follow: 1, radius: 15, difficult: 1, save: "wis", half: 1, dmg: [["3d8", "radiant"]], look: "holy" }, up: { zone: "1d8" } },
  "mass healing word": { l: 3, range: 60, cost: "bonus", side: "ally", targets: 6, heal: "1d4+MOD", up: { heal: "1d4" } },
  "hypnotic pattern": { l: 3, range: 120, save: "wis", conc: 1, area: { shape: "cube", size: 30 }, status: { name: "Hypnotised", conds: ["charmed", "incapacitated", "stuck"], endOnDmg: 1, wake: 1 } },
  "fear": { l: 3, save: "wis", conc: 1, area: { shape: "cone", size: 30, self: 1 }, status: { name: "Terrified", conds: ["frightened", "fleeing"], saveEnds: 1 } },
  "dispel magic": { l: 3, range: 120, special: "dispel" },
  "revivify": { l: 3, range: 5, side: "ally", raise: 1 },
  "counterspell": { l: 3, cost: "reaction", special: "counterspell" },
  "call lightning": { l: 3, range: 120, conc: 1, save: "dex", half: 1, dmg: [["3d10", "lightning"]], area: { shape: "sphere", size: 5 }, up: { dmg: "1d10" }, again: {} },
  "stinking cloud": { l: 3, range: 90, conc: 1, area: { shape: "sphere", size: 20 }, zone: { any: 1, startOnly: 1, obscure: 1, look: "poison", save: "con", status: { name: "Retching", conds: ["incapacitated", "poisoned"], until: "tgtEnd", rounds: 1 } } },
  "sleet storm": { l: 3, range: 150, conc: 1, area: { shape: "sphere", size: 40 }, zone: { any: 1, ground: 1, obscure: 1, difficult: 1, save: "dex", look: "ice", status: { name: "Prone", conds: ["prone"], until: "stand", rounds: 99 } } },
  // level 4
  "greater invisibility": { l: 4, range: 5, side: "ally", conc: 1, status: { name: "Invisible", conds: ["invisible"] } },
  "banishment": { l: 4, range: 60, save: "cha", conc: 1, status: { name: "Banished", conds: ["banished"] }, up: { targets: 1 } },
  "polymorph": { l: 4, range: 60, save: "wis", conc: 1, status: { name: "Harmless beast", conds: ["incapacitated"], endOnDmg: 1, rounds: 99 }, friend: ["tyrannosaurus-rex", "giant-ape", "mammoth", "polar-bear"] },
  "ice storm": { l: 4, range: 300, save: "dex", half: 1, dmg: [["2d8", "bludgeoning"], ["4d6", "cold"]], area: { shape: "sphere", size: 20 }, zone: { any: 1, ground: 1, difficult: 1, left: 1, look: "ice" }, up: { dmg: "1d8" } },
  "blight": { l: 4, range: 30, save: "con", half: 1, dmg: [["8d8", "necrotic"]], up: { dmg: "1d8" } },
  "stoneskin": { l: 4, range: 5, side: "ally", conc: 1, status: { name: "Stoneskin", mods: { resist: ["nonmagical"] } } },
  "conjure animals": { l: 3, range: 60, conc: 1, summon: { pick: [["wolf", 8], ["dire-wolf", 2], ["black-bear", 4], ["polar-bear", 1]] } },
  "conjure woodland beings": { l: 4, range: 60, conc: 1, summon: { pick: [["satyr", 4], ["dryad", 2]] } },
  "conjure minor elementals": { l: 4, range: 90, conc: 1, summon: { pick: [["magma-mephit", 4], ["steam-mephit", 8]] } },
  "animate objects": { l: 5, range: 120, conc: 1, summon: { pick: [["animated-medium", 5], ["animated-large", 2]] } },
  "summon dragon": { l: 5, range: 60, conc: 1, summon: { pick: [["draconic-spirit", 1]] } },
  "wall of fire": { l: 4, range: 120, conc: 1, area: { shape: "wall", size: 60 }, zone: { any: 1, save: "dex", half: 1, dmg: [["5d8", "fire"]], look: "fire" }, up: { zone: "1d8" } },
  "black tentacles": { l: 4, range: 90, conc: 1, area: { shape: "cube", size: 20 }, zone: { any: 1, ground: 1, difficult: 1, late: 1, save: "dex", dmg: [["3d6", "bludgeoning"]], look: "tentacles", status: { name: "Held by tentacles", conds: ["restrained"], escape: "DC", deft: 1 } } },
  "guardian of faith": { l: 4, range: 30, area: { shape: "sphere", size: 10 }, zone: { late: 1, left: 100, pool: 60, save: "dex", half: 1, dmg: [["20", "radiant"]], look: "holy" } },
  // level 5
  "cone of cold": { l: 5, save: "con", half: 1, dmg: [["8d8", "cold"]], area: { shape: "cone", size: 60, self: 1 }, up: { dmg: "1d8" } },
  "wall of stone": { l: 5, range: 120, conc: 1, area: { shape: "wall", size: 60 }, zone: { any: 1, solid: 2, left: 100, look: "stone" } },
  "wall of force": { l: 5, range: 120, conc: 1, zone: { any: 1, solid: 3, cage: 1, left: 100, look: "force" } },
  "hold monster": { l: 5, range: 90, save: "wis", conc: 1, status: { name: "Held", conds: ["paralyzed"], saveEnds: 1, not: ["undead"] }, up: { targets: 1 } },
  "cloudkill": { l: 5, range: 120, conc: 1, area: { shape: "sphere", size: 20 }, zone: { any: 1, save: "con", half: 1, dmg: [["5d8", "poison"]], late: 1, obscure: 1, drift: 10, look: "poison" }, up: { zone: "1d8" } },
  "mass cure wounds": { l: 5, range: 60, side: "ally", targets: 6, heal: "3d8+MOD", up: { heal: "1d8" } },
  "flame strike": { l: 5, range: 60, save: "dex", half: 1, dmg: [["4d6", "fire"], ["4d6", "radiant"]], area: { shape: "sphere", size: 10 }, up: { dmg: "1d6" } },
  "insect plague": { l: 5, range: 300, conc: 1, area: { shape: "sphere", size: 20 }, zone: { any: 1, difficult: 1, save: "con", half: 1, dmg: [["4d10", "piercing"]], look: "swarm" }, up: { zone: "1d10" } },
  // level 6 to 9
  "chain lightning": { l: 6, range: 150, save: "dex", half: 1, dmg: [["10d8", "lightning"]], area: { shape: "sphere", size: 30, selective: 1, max: 4 } },
  "disintegrate": { l: 6, range: 60, save: "dex", dmg: [["10d6+40", "force"]], up: { dmg: "3d6" } },
  "circle of death": { l: 6, range: 150, save: "con", half: 1, dmg: [["8d6", "necrotic"]], area: { shape: "sphere", size: 60 }, up: { dmg: "2d6" } },
  "heal": { l: 6, range: 60, side: "ally", heal: "70", up: { heal: "10" } },
  "fire storm": { l: 7, range: 150, save: "dex", half: 1, dmg: [["7d10", "fire"]], area: { shape: "sphere", size: 25, selective: 1 } },
  "finger of death": { l: 7, range: 60, save: "con", half: 1, dmg: [["7d8+30", "necrotic"]] },
  "blade barrier": { l: 6, range: 90, conc: 1, area: { shape: "wall", size: 100 }, zone: { any: 1, difficult: 1, late: 1, save: "dex", half: 1, dmg: [["6d10", "slashing"]], look: "blades" } },
  "wall of thorns": { l: 6, range: 120, conc: 1, area: { shape: "wall", size: 60 }, zone: { any: 1, difficult: 1, save: "dex", half: 1, dmg: [["7d8", "piercing"]], look: "spikes" }, up: { zone: "1d8" } },
  "incendiary cloud": { l: 8, range: 150, conc: 1, area: { shape: "sphere", size: 20 }, zone: { any: 1, obscure: 1, drift: 10, save: "dex", half: 1, dmg: [["10d8", "fire"]], look: "fire" } },
  "holy aura": { l: 8, conc: 1, zone: { follow: 1, radius: 30, ally: { mods: { disAgainst: 1, saveAdv: ["str", "dex", "con", "int", "wis", "cha"] } }, look: "holy" } },
  "sunburst": { l: 8, range: 150, save: "con", half: 1, dmg: [["12d6", "radiant"]], area: { shape: "sphere", size: 60 }, status: { name: "Blinded", conds: ["blinded"], saveEnds: 1 } },
  "power word stun": { l: 8, range: 60, status: { name: "Stunned", conds: ["stunned"], saveEnds: "con", maxHp: 150 } },
  "power word kill": { l: 9, range: 60, slay: 100 },
  "meteor swarm": { l: 9, range: 5280, save: "dex", half: 1, dmg: [["20d6", "fire"], ["20d6", "bludgeoning"]], area: { shape: "sphere", size: 40 } }
};
const titleCase = s => s.replace(/(^|[\s-])([a-z])/g, (m, a, b) => a + b.toUpperCase()).replace(/\b(Of|The|And)\b/g, m => m.toLowerCase());

/* Turn a spell into abilities on a sheet.
   c = {dc, atk, mod, level, per (uses a day, for innate casters), atWill, cast (cast at this level)} */
function makeSpell(name, c) {
  const s = SPELLS[name];
  if (!s) return [];
  const fix = d => String(d).replace("MOD", Math.max(0, c.mod || 0)).replace(/\+0$/, "");
  const tier = c.level >= 17 ? 4 : c.level >= 11 ? 3 : c.level >= 5 ? 2 : 1;
  const saveOf = (st, half) => ({ stat: st, dc: c.dc, half: half ? true : undefined });
  const statusOf = st => {
    if (!st) return undefined;
    const o = JSON.parse(JSON.stringify(st));
    if (o.escape === "DC") o.escape = c.dc;
    if (o.tempTurn === "MOD") o.tempTurn = Math.max(1, c.mod || 1);
    o.dc = c.dc;
    return o;
  };
  const a = { id: "sp-" + name.replace(/[^a-z]+/g, "-"), name: titleCase(name), spell: s.l, cost: s.cost || "action", range: s.range || (s.area && s.area.self ? 0 : 5) };
  if (s.l > 0 && !c.per && !c.atWill) a.slot = s.l;
  if (c.per) { a.use = { per: c.per }; }
  if (s.atk) { a.attack = c.atk; a.melee = !!s.melee; }
  if (s.save) a.save = saveOf(s.save, s.half);
  if (s.dmg) a.dmg = s.dmg.map(([d, t]) => [s.l === 0 && !s.beams ? d.replace(/^\d+/, n => n * tier) : fix(d), t]);
  a.count = s.beams ? tier : s.count;
  if (a.count === undefined) delete a.count;
  for (const k of ["side", "targets", "conc", "special", "pool", "area", "up", "teleport", "when", "push", "darts", "noCover", "cure", "raise", "slay"]) if (s[k] !== undefined) a[k] = JSON.parse(JSON.stringify(s[k]));
  if (s.heal) a.heal = fix(s.heal);
  if (c.healBonus && s.heal && s.l) a.heal += "+" + (c.healBonus + s.l);
  if (s.status) a.status = statusOf(s.status);
  if (s.zone) { a.zone = JSON.parse(JSON.stringify(s.zone)); if (s.zone.save) a.zone.save = saveOf(s.zone.save); if (s.zone.status) a.zone.status = statusOf(s.zone.status); if (c.evil && a.zone.dmg && name === "spirit guardians") a.zone.dmg = [["3d8", "necrotic"]]; }
  if (s.summon) { a.side = "self"; a.summon = Object.assign({ range: a.range, rounds: 10 }, JSON.parse(JSON.stringify(s.summon))); }
  if (s.special === "counterspell" || s.special === "dispel") a.mod = c.mod || 0;
  if (c.sculpt && a.area && a.dmg) a.area.selective = 1;
  if (s.friend) { const b = JSON.parse(JSON.stringify(a)); delete b.save; delete b.status; return [a, Object.assign(b, { id: a.id + "-friend", name: a.name + " (ally)", side: "ally", shape: { pick: s.friend } })]; }
  if (!s.again) return [a];
  // Spells that keep attacking on later turns get a second, free ability while they last.
  a.grants = { name: a.name };
  const b = JSON.parse(JSON.stringify(a));
  delete b.grants; delete b.slot; delete b.conc; delete b.up; delete b.use;
  Object.assign(b, { id: a.id + "-again", name: a.name, needs: a.name, innate: 1, cost: s.again.cost || "action" });
  return [a, b];
}
