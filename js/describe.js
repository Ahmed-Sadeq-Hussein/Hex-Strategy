/* Plain-language text for abilities, so every rule the engine uses can be read on the page. */
const Describe = (() => {
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const S = { str: "Strength", dex: "Dexterity", con: "Constitution", int: "Intelligence", wis: "Wisdom", cha: "Charisma" };
  const dmg = d => d.map(([x, t]) => `${x} ${t}`).join(" + ");
  const COST = { action: "", bonus: "Bonus action", reaction: "Reaction", legendary: "Legendary action", lair: "Lair action, at the start of the round" };
  function area(a) { const n = a.size + "-foot "; return a.shape === "cone" ? n + "cone" : a.shape === "line" ? `${n}line, ${a.width || 5} feet wide` : a.shape === "sphere" ? n + "radius" : a.shape === "cube" ? n + "cube" : a.shape === "wall" ? n + "wall" : `everyone within ${a.size} feet`; }
  function status(s) {
    if (!s) return "";
    const m = s.mods || {}, x = [];
    if (s.conds && s.conds.length) x.push(s.conds.filter(c => c !== "stuck").map(c => c === "fleeing" ? "runs away" : c === "thrall" ? "attacks its own friends" : c).join(", "));
    if (m.ac) x.push((m.ac > 0 ? "+" : "") + m.ac + " AC"); if (m.atkDice) x.push((m.atkDice[0] === "-" ? "" : "+") + m.atkDice + " to hit"); if (m.atk) x.push("+" + m.atk + " to hit"); if (m.saveDice) x.push((m.saveDice[0] === "-" ? "" : "+") + m.saveDice + " to saves");
    if (m.dmg) x.push("+" + m.dmg + " damage"); if (m.mark) x.push("takes +" + m.mark + " from the caster's hits"); if (m.resist) x.push("resists " + (m.resist.length > 5 ? "almost all damage" : m.resist.join(", "))); if (m.speed) x.push("speed x" + m.speed);
    if (m.advAtk) x.push("advantage on attacks"); if (m.disAtk) x.push("disadvantage on attacks"); if (m.advAgainst) x.push("attacks against it have advantage"); if (m.disAgainst) x.push("attacks against it have disadvantage"); if (m.hasteAct) x.push("one extra attack"); if (m.oneAttack) x.push("only one attack a turn"); if (m.noReact) x.push("no reactions"); if (m.noHeal) x.push("cannot heal"); if (m.noCast) x.push("cannot cast spells");
    if (s.temp) x.push(s.temp + " temporary hit points"); if (s.tempTurn) x.push(s.tempTurn + " temporary hit points every turn"); if (s.dot) x.push(`${s.dot[0]} ${s.dot[1]} damage each turn`);
    const end = []; if (s.saveEnds) end.push("save each turn to end it"); if (s.saveHurt) end.push("save each time it is hurt to end it"); if (s.cap) end.push("at most " + s.cap + " at a time"); if (s.shrug) end.push("immune after saving"); if (s.escape) end.push("DC " + s.escape + " to break free"); if (s.endOnDmg) end.push("ends when hurt"); if (s.rounds === 1) end.push("1 round"); if (s.once) end.push("next roll only"); if (s.maxSize) end.push(s.maxSize + " or smaller"); if (s.only) end.push(s.only.join("/") + " only");
    if (s.worsen) end.push("then " + s.worsen.name.toLowerCase());
    return x.join(", ") + (end.length ? ` (${end.join("; ")})` : "");
  }
  /* What a lasting area does. */
  function zone(z) {
    const x = [z.follow || z.radius ? `aura of ${z.radius} feet` : z.left === 1 ? "area stays for a round" : z.left && z.left < 100 ? `area stays for ${z.left} rounds` : "area stays"];
    if (z.ally) x.push("allies inside: " + status(z.ally)); if (z.save) x.push(`DC ${z.save.dc} ${S[z.save.stat]} save`); if (z.dmg) x.push(dmg(z.dmg) + " damage" + (z.step ? " for every step" : "") + (z.half ? ", half on a save" : "")); if (z.status) x.push(status(z.status));
    if (z.cage) x.push("shuts in whoever is inside, and nothing gets in or out"); else if (z.solid) x.push("blocks movement" + (z.solid === 3 ? " but not sight" : " and sight, until it is broken down")); if (z.difficult) x.push("slows movement"); if (z.obscure) x.push("blocks sight"); if (z.noCast) x.push("no spells inside"); if (z.burns) x.push("burns away in fire"); if (z.drift) x.push(`drifts ${z.drift} feet a turn`); if (z.steer) x.push(`can be moved ${z.steer} feet as a bonus action`); if (z.pool) x.push(`gone after dealing ${z.pool} damage`);
    return x.join(", ");
  }
  /* What sets a reaction off, and what it does. */
  function when(a) {
    const near = a.range > 5 ? `within ${a.range} feet` : "beside it", less = a.half ? "halves the damage" : `takes ${a.die} off the damage`;
    return { hit: "", ward: `when ${a.only ? "it is" : a.self ? `it or an ally ${near} is` : `an ally ${near} is`} attacked${a.far ? " from range" : ""}, the attack has disadvantage${a.save ? " unless the attacker saves" : ""}`, swap: `when attacked, swaps places with an ally ${near}, who becomes the target`,
      soak: `when hit${a.melee ? " in melee" : ""}, ${less}`, guard: `when an ally ${near} is hit${a.dire ? " by a blow that would fell them" : ""}, ${a.take ? `takes ${a.dire ? "all" : "half"} of the damage instead` : less}`, brace: `halves one lot of ${(a.types || ["acid", "cold", "fire", "lightning", "thunder"]).join(", ")} damage`,
      rebuke: `against whoever has just hurt it${a.melee ? " in melee" : ""}`, slip: "when hurt, moves out of the way", missed: a.save ? "when a melee attack misses it" : "when a melee attack misses it, strikes back", avenge: "strikes an enemy in reach that has hit an ally", breaker: "strikes an enemy in reach that casts a spell", enter: "strikes an enemy that steps into reach" }[a.when] || "";
  }
  function ability(a, sheet) {
    const p = [];
    if (COST[a.cost]) p.push(COST[a.cost] + (a.legend > 1 ? ` (costs ${a.legend})` : ""));
    if (a.spell != null) p.push(a.spell ? `Level ${a.spell} spell` : "Cantrip");
    if (a.use) p.push(a.use.recharge ? `Recharges on ${a.use.recharge}${a.use.recharge < 6 ? "-6" : ""}` : a.use.res ? `Uses ${a.use.res === "insp" ? "inspiration" : a.use.res}` : `${a.use.per} use${a.use.per > 1 ? "s" : ""}`);
    if (a.conc) p.push("Concentration");
    const d = [];
    if (a.multi) { const c = {}; a.multi.forEach(id => { const q = sheet.abilities.find(x => x.id === id); c[q ? q.name : id] = (c[q ? q.name : id] || 0) + 1; }); d.push(Object.entries(c).map(([k, v]) => v + " x " + k).join(", ")); }
    if (a.attack != null) d.push(`+${a.attack} to hit, ${a.melee ? "reach" : "range"} ${a.range}${a.long ? "/" + a.long : ""} ft.${a.count > 1 ? `, ${a.count} attacks` : ""}`);
    if (a.save) d.push(`DC ${a.save.dc} ${S[a.save.stat]} save`);
    if (a.area) d.push(area(a.area) + (a.area.selective ? ", spares allies" : "") + (a.area.max ? `, up to ${a.area.max}` : ""));
    if (a.held) d.push(a.held === 2 ? "only a creature it is holding, or one that is restrained or helpless" : "only a creature it is holding");
    if (!a.area && a.attack == null && a.range > 5) d.push(`range ${a.range} ft.`);
    if (a.dmg && a.dmg.length) d.push(dmg(a.dmg) + " damage" + (a.vs ? `, +${a.vs[1]} ${a.vs[2]} against ${a.vs[0].join(" or ")}` : "") + (a.critDmg ? `, +${a.critDmg.join(" ")} on a critical hit` : "") + (a.save && a.save.half ? ", half on a save" : ""));
    if (a.heal) d.push(`heals ${a.heal}`); if (a.targets > 1) d.push(`up to ${a.targets} targets`);
    if (a.lifesteal) d.push("heals the user for part of it");
    if (a.vs && !(a.dmg && a.dmg.length)) d.push(`${a.vs[1]} ${a.vs[2]} damage, only against ${a.vs[0].join(" or ")}`);
    if (a.pool) d.push(`${a.pool} hit points' worth of creatures fall asleep`);
    if (a.status && !a.pool) d.push(status(a.status));
    if (a.rider) d.push("on a hit" + (a.rider.save ? `, DC ${a.rider.save.dc} ${S[a.rider.save.stat]} save or` : ":") + " " + [a.rider.dmg ? dmg(a.rider.dmg) + " damage" + (a.rider.half ? " (half on a save)" : "") : "", status(a.rider.status)].filter(Boolean).join(" and "));
    if (a.combo) d.push("if two hits land on the same target" + (a.combo.save ? `, DC ${a.combo.save.dc} ${S[a.combo.save.stat]} save or` : ":") + " " + status(a.combo.status));
    if (a.zone) d.push(zone(a.zone));
    if (a.shape) d.push("turns into a " + (a.shape.pick || a.shape.list.map(x => x.id || x)).map(id => { const m = typeof id === "string" && typeof MONSTERS !== "undefined" && MONSTERS.find(q => q.id === id); return (m ? m.name : id.name || String(id)).toLowerCase(); }).join(" or a ") + " with that beast's hit points and attacks, and turns back when they run out");
    if (a.summon) { const nm = id => { const q = (a.summon.sheets || {})[id] || (typeof SUMMONS !== "undefined" && SUMMONS[id]) || (typeof MONSTERS !== "undefined" && MONSTERS.find(m => m.id === id)); return q ? q.name.toLowerCase() : id; }; d.push(`${a.summon.corpse ? "raises a nearby dead " + a.summon.corpse.join(" or ") + " as" : "calls"} ${a.summon.pick.map(([id, n]) => n + " x " + nm(id)).join(" or ")}${a.summon.rounds < 50 ? ` for ${a.summon.rounds} rounds` : ""}`); }
    if (a.corrode) d.push("corrodes metal armour (-1 AC)"); if (a.charge) d.push(`+${a.charge.dmg} after a charge`);
    if (a.teleport) d.push(`teleports up to ${a.teleport} feet` + (a.leave ? `, dealing ${dmg(a.leave.dmg)} damage within ${a.leave.radius} feet of where it was` : "")); if (a.dash) d.push(`moves up to ${a.dash < 1 ? "half its" : "its"} speed`); if (a.step || a.stepFeet) d.push(a.step ? `can move up to ${a.step < 1 ? "half its" : "its"} speed first` : `can teleport up to ${a.stepFeet} feet first`); if (a.after) d.push("can then fly up to half its speed"); if (a.once) d.push("once a round"); if (a.special === "shield") d.push("+5 AC when it would turn a hit into a miss"); if (a.special === "parry") d.push(`+${a.bonus} AC against one ${a.far ? "ranged " : a.any ? "" : "melee "}hit` + (a.ally ? `, for itself or an ally within ${a.range} feet` : "") + (a.counter ? ", then strikes back" : "")); if (a.special === "counterspell") d.push("stops a spell of level 2 or higher within 60 feet"); if (a.special === "cut") d.push(`-${a.die} from an enemy's attack roll`);
    if (a.when) d.push(when(a));
    return { tags: p, text: d.filter(Boolean).join("; ") };
  }
  const TR = { packTactics: "Pack tactics", magicRes: "Magic resistance", undeadFort: "Undead fortitude", nimble: "Disengages or hides as a bonus action", aggressive: "Charges in fast", flyby: "Flyby", evasion: "Evasion", reckless: "Reckless attacks", sunlight: "Weak in sunlight", relentless: "Fights on at 1 hit point once", lucky: "Lucky", uncanny: "Halves one hit a round", dangerSense: "Danger sense", warCaster: "Steady concentration", smite: "Divine smite", magicWeapons: "Magic weapons", cunning: "Dashes as a bonus action", kiDash: "Dashes as a bonus action for 1 ki", relentlessRage: "While raging, can save to fight on at 1 hit point", initAdv: "Advantage on initiative", retaliation: "Hits back when hurt up close", courage: "Nearby allies cannot be frightened", multiDefense: "+4 AC against repeat attacks by one enemy", elusive: "Attacks never have advantage against it", strokeOfLuck: "Turns one miss into a hit", quicken: "Quickened spells", noCrit: "Cannot be critically hit", displaced: "Displaced until hurt", alert: "Never surprised", heavySwing: "Trades 5 to hit for 10 damage in melee when it pays", longShot: "Trades 5 to hit for 10 damage at range when it pays", prowess: "Turns one miss a turn into a hit", savage: "Rolls weapon damage twice once a turn", greatWeapon: "Weapon dice count as at least 3", cleave: "Extra swing after a kill or critical hit", recall: "Sometimes keeps a spell slot", pin: "Opportunity attacks stop movement" };
  function traits(s) {
    const t = s.traits || {}, o = Object.keys(TR).filter(k => t[k]).map(k => TR[k]);
    if (t.legRes) o.push(`Legendary resistance (${t.legRes})`); if (t.legendary) o.push(`${t.legendary} legendary actions`); if (t.regen) o.push(`Regenerates ${t.regen.n} (stopped by ${t.regen.stop.join(", ") || "nothing"})`); if (t.sneak) o.push(`Sneak attack ${t.sneak}`); if (t.martialAdv) o.push(`Martial advantage ${t.martialAdv}`); if (t.split) o.push(`Splits when hit by ${t.split.join(" or ")}`);
    if (t.retaliate) o.push(`Hurts melee attackers (${t.retaliate.join(" ")})`); if (t.deathBurst) o.push(`Bursts when killed (${dmg(t.deathBurst.dmg)})`); if (t.saveAdv && t.saveAdv.length) o.push(`Advantage against being ${t.saveAdv.join(", ")}`); if (t.saveAura) o.push(`+${t.saveAura} to nearby allies' saves`); if (t.critRange) o.push(`Critical on ${t.critRange}-20`); if (t.surge) o.push("Action surge"); if (t.reel) o.push(`Drags held creatures ${t.reel} ft closer`); if (t.brutal) o.push(`Brutal critical (+${t.brutal} dice)`); if (t.indomitable) o.push(`Rerolls ${t.indomitable} failed saves`); if (t.deflect) o.push(`Deflects missiles (-${t.deflect})`); if (t.divineStrike) o.push(`+${t.divineStrike.join(" ")} once a turn`); if (t.survivor) o.push(`Regains ${t.survivor} a turn below half hit points`); if (t.stunStrike) o.push("Stunning strike"); if (t.hitDie) o.push(`+${t.hitDie} damage once a turn${t.hurtOnly ? " against anyone already hurt" : ""}`); if (t.hurl) o.push(`Hurl Through Hell (${t.hurl} psychic, once a day)`); if (t.wideAura) o.push("Auras reach 30 ft"); if (t.killTemp) o.push(`${t.killTemp} temporary hit points on a kill`); if (t.stoneEndurance) o.push("Stone's endurance"); if (t.extraReact) o.push(`${t.extraReact} extra reaction${t.extraReact > 1 ? "s" : ""}`); if (t.second) o.push(`Rerolls ${t.second} missed attack${t.second > 1 ? "s" : ""} or important failed save${t.second > 1 ? "s" : ""}`); if (t.plate) o.push(`Takes ${t.plate} less from weapons that are not magical`); if (t.pierce) o.push(`${t.pierce[0].toUpperCase() + t.pierce.slice(1)} damage ignores resistance`);
    for (const z of s.always || []) o.push(`Always ${z.name.toLowerCase()}`);
    for (const z of s.innate || []) o.push(`${z.name}: ${zone(Object.assign({ follow: 1 }, z))}`);
    return o;
  }
  const crText = c => c == null ? "" : c === 0.125 ? "1/8" : c === 0.25 ? "1/4" : c === 0.5 ? "1/2" : String(c);
  return { esc, ability, traits, status, zone, area, crText, STAT: S };
})();
