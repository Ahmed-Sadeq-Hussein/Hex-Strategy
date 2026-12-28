/* Hand-written fixes for creatures whose signature trick is told in prose the importer cannot read.
   Each entry edits the imported sheet. */
const SPECIALS = {
  "black-pudding": s => { s.traits.split = ["slashing", "lightning"]; drop(s, "Split"); },
  "ochre-jelly": s => { s.traits.split = ["slashing", "lightning"]; drop(s, "Split"); },
  "gelatinous-cube": s => {
    s.abilities = s.abilities.filter(a => a.id !== "engulf");
    s.abilities.push({ id: "engulf", name: "Engulf", cost: "action", range: 0, magical: true, save: { stat: "dex", dc: 12 }, dmg: [["3d6", "acid"]], area: { shape: "line", size: 15, width: 10, self: 1, max: 4, selective: 1 },
      status: { name: "Engulfed", conds: ["restrained"], dot: ["6d6", "acid"], escape: 12, bound: 1, maxSize: "large" } });
    drop(s, "Engulf");
  },
  "mimic": s => {
    const p = s.abilities.find(a => a.id === "pseudopod");
    p.rider = { status: { name: "Stuck to the mimic", conds: ["grappled"], escape: 13, bound: 1, maxSize: "huge" } };
    s.abilities.forEach(a => { if (a.weapon) a.vsGrappled = 1; });
  },
  "stirge": s => { const b = s.abilities[0]; b.rider = { status: { name: "Blood drain", dot: ["1d4+3", "piercing"], escape: 5, bound: 1 } }; },
  "darkmantle": s => { const b = s.abilities.find(a => a.id === "crush"); b.rider = { status: { name: "Smothered", conds: ["blinded"], escape: 13, bound: 1, maxSize: "medium" } }; },
  "rust-monster": s => { s.abilities.push({ id: "antennae", name: "Antennae", cost: "action", attack: 3, melee: true, range: 5, weapon: true, dmg: [["1", "bludgeoning"]], corrode: 1 }); s.abilities.find(a => a.id === "bite").corrode = 1; drop(s, "Antennae"); },
  "violet-fungus": s => { const r = s.abilities.find(a => a.id === "rotting-touch"); s.abilities = [r, { id: "multiattack", name: "Multiattack", cost: "action", multi: ["rotting-touch", "rotting-touch"] }]; drop(s, "Multiattack"); },
  "cockatrice": s => stone(s.abilities.find(a => a.id === "bite").rider),
  "basilisk": s => { s.innate = [{ name: "Petrifying Gaze", radius: 30, startOnly: 1, save: { stat: "con", dc: 12 }, status: turning(12) }]; drop(s, "Petrifying Gaze"); },
  "medusa": s => { s.innate = [{ name: "Petrifying Gaze", radius: 30, startOnly: 1, save: { stat: "con", dc: 14 }, status: turning(14) }]; drop(s, "Petrifying Gaze"); sets(s, ["snake-hair", "shortsword", "shortsword"], ["longbow", "longbow"]); },
  "ghoul": s => bothAttacks(s), "ghast": s => bothAttacks(s),
  "gnoll": s => { s.notes = s.notes.filter(n => n !== "Rampage"); s.notes.push("Rampage (bonus bite after a kill)"); },
  "mummy": s => { const g = s.abilities.find(a => a.id === "dreadful-glare"); if (g) { g.status = { name: "Dreadful Glare", conds: ["frightened"], rounds: 1 }; g.cost = "bonus"; } s.abilities = s.abilities.filter(a => !a.multi); },
  "harpy": s => { const g = s.abilities.find(a => a.id === "luring-song"); if (g) { g.area = { shape: "aura", size: 60, self: 1, selective: 1 }; g.range = 0; g.use = { per: 1 }; g.status = { name: "Lured", conds: ["charmed", "incapacitated"], only: ["humanoid", "giant"], saveEnds: 1 }; } },
  "air-elemental": s => { const w = s.abilities.find(a => a.id === "whirlwind"); if (w) { w.area = { shape: "aura", size: 5, self: 1, max: 2, selective: 1 }; w.range = 0; w.status = { name: "Prone", conds: ["prone"], until: "stand", rounds: 99 }; } },
  "fire-elemental": s => { const t = s.abilities.find(a => a.id === "touch"); t.rider = { status: { name: "Burning", dot: ["1d10", "fire"], rounds: 3 } }; },
  "knight": s => { s.abilities.push({ id: "leadership", name: "Leadership", cost: "action", side: "ally", range: 30, targets: 4, use: { per: 1 }, status: { name: "Leadership", mods: { atkDice: "1d4", saveDice: "1d4" } } }); drop(s, "Leadership"); },
  "vampire-spawn": s => { const c = s.abilities.find(a => a.id === "claws"), b = s.abilities.find(a => a.id === "bite"); if (c) c.rider = { status: { name: "Grappled", conds: ["grappled"], escape: 13, bound: 1 } }; if (b) { b.lifesteal = 0.5; b.vsGrappled = 1; } },
  "veteran": s => sets(s, ["longsword", "longsword", "shortsword"], ["heavy-crossbow"]), "half-red-dragon-veteran": s => sets(s, ["longsword", "longsword", "shortsword"]),
  "werebear-hybrid-form": s => sets(s, ["claw", "claw"], ["greataxe", "greataxe"]), "shambling-mound": s => sets(s, ["slam", "slam"]),
  "behir": s => { line(s, "lightning-breath", 20); swallow(s, 14, "6d6", "medium"); }, "remorhaz": s => swallow(s, 15, "6d6", "medium"),
  "purple-worm": s => { s.abilities.forEach(a => { if (a.attack) a.attack = 14; }); find(s, "bite").rider = { save: { stat: "dex", dc: 19 }, status: inside(21, "6d6", "large") }; },
  "kraken": s => {                                                         // the free rules misprint its attack bonus as +7
    s.abilities = s.abilities.filter(a => a.id !== "fling" && a.id !== "leg-ink-cloud"); s.abilities.forEach(a => { if (a.attack) a.attack = 17; if (/lightning-storm/.test(a.id)) { a.area.max = 3; a.area.selective = 1; } });
    delete find(s, "bite").rider; swallow(s, 25, "12d6", "large"); legend(s, "tentacle", 1); drop(s, "Tentacle Attack"); s.notes.push("Fling", "Ink Cloud (only works underwater)"); },
  "tarrasque": s => { swallow(s, 20, "16d6", "large"); legend(s, "claw", 1); legend(s, "tail", 1); legend(s, "bite", 2); legend(s, "swallow", 2); drop(s, "Attack"); drop(s, "Chomp"); },
  "balor": s => { s.traits.deathBurst = { radius: 30, save: { stat: "dex", dc: 20 }, dmg: [["20d6", "fire"]], half: 1 }; s.traits.retaliate = ["3d6", "fire"]; s.innate = [{ name: "Fire Aura", radius: 5, startOnly: 1, dmg: [["3d6", "fire"]] }]; drop(s, "Death Throes"); drop(s, "Fire Aura"); },
  "vrock": s => { const p = find(s, "spores"); p.range = 0; p.area = { shape: "aura", size: 15, self: 1, selective: 1 };
    s.abilities.push({ id: "screech", name: "Stunning Screech", cost: "action", range: 0, magical: true, use: { per: 1 }, save: { stat: "con", dc: 14 }, area: { shape: "aura", size: 20, self: 1, selective: 1 }, status: { name: "Stunned", conds: ["stunned"], rounds: 1 } }); drop(s, "Stunning Screech"); },
  "ankheg": s => line(s, "acid-spray", 30), "solar": s => { const b = find(s, "leg-searing-burst"); b.range = 0; b.area = { shape: "aura", size: 10, self: 1, selective: 1 }; },
  "aboleth": s => { legend(s, "tail", 1); drop(s, "Tail Swipe"); }, "mummy-lord": s => { legend(s, "rotting-fist", 1); drop(s, "Attack"); },
  "roper": s => { s.traits.reel = 25; drop(s, "Reel"); drop(s, "Grasping Tendrils"); },
  "invisible-stalker": s => { s.always = [{ name: "Invisible", conds: ["invisible"], rounds: 999 }]; drop(s, "Invisibility"); },
  "hydra": s => { s.abilities = s.abilities.filter(a => !a.multi); s.abilities.push({ id: "multiattack", name: "Multiattack", cost: "action", multi: Array(5).fill("bite") }); drop(s, "Multiattack"); s.notes.push("Growing new heads (always fights with five)"); }
};
/* The same creatures in the newer libraries, where their wording needs help too. */
const heads = s => { SPECIALS.hydra(s); }, ooze = s => { if (!s.traits.split) s.traits.split = ["slashing", "lightning"]; s.abilities = s.abilities.filter(a => a.name !== "Parry"); drop(s, "Split"); drop(s, "Parry"); };
for (const v of ["-2024", "-bf"]) {
  Object.assign(SPECIALS, { ["hydra" + v]: heads, ["black-pudding" + v]: ooze, ["ochre-jelly" + v]: ooze, ["gelatinous-cube" + v]: s => { SPECIALS["gelatinous-cube"](s); if (v === "-bf") find(s, "engulf").save.dc = 13; },
    ["invisible-stalker" + v]: SPECIALS["invisible-stalker"] });
}
SPECIALS["tarrasque-2024"] = s => sets(s, ["bite", "claw", "claw", "claw"], ["bite", "tail", "tail", "tail"]);
SPECIALS["behir-2024"] = s => { find(s, "constrict").cost = "bonus"; drop(s, "Multiattack"); }; SPECIALS["giant-constrictor-snake-2024"] = SPECIALS["behir-2024"];
SPECIALS["rust-monster-2024"] = s => { s.abilities.push({ id: "antennae", name: "Antennae", cost: "bonus", attack: 3, weapon: true, range: 5, melee: true, dmg: [["1", "bludgeoning"]], corrode: 1 }); drop(s, "Antennae"); drop(s, "Multiattack"); };
const find = (s, id) => s.abilities.find(a => a.id === id);
function line(s, id, size) { const a = find(s, id); a.range = 0; a.area = { shape: "line", size, width: 5, self: 1 }; }
/* Being swallowed. Struggling free stands in for hurting the creature from inside. */
function inside(dc, acid, size) { return { name: "Swallowed", conds: ["blinded", "restrained"], dot: [acid, "acid"], escape: dc, bound: 1, maxSize: size }; }
function swallow(s, dc, acid, size) { const b = find(s, "bite"); s.abilities = s.abilities.filter(a => a.id !== "swallow"); s.abilities.push({ id: "swallow", name: "Swallow", cost: "action", attack: b.attack, weapon: true, melee: true, range: b.range, dmg: b.dmg, held: 1, rider: { status: inside(dc, acid, size) } }); }
function legend(s, id, cost) { const a = JSON.parse(JSON.stringify(find(s, id))); s.abilities.push(Object.assign(a, { id: "leg-" + id, cost: "legendary", legend: cost })); }
/* Replace the multiattacks with these sets of attack ids. */
function sets(s, ...list) { s.abilities = s.abilities.filter(a => !a.multi); list.filter(l => l.length > 1).forEach((l, i) => s.abilities.push({ id: "multiattack" + (i || ""), name: "Multiattack", cost: "action", multi: l.map(id => (s.abilities.find(a => a.id === id) || s.abilities.find(a => a.id.startsWith(id))).id) })); drop(s, "Multiattack"); }
function drop(s, n) { s.notes = s.notes.filter(x => !x.toLowerCase().startsWith(n.toLowerCase())); }
function turning(dc) { return { name: "Turning to stone", conds: ["restrained"], saveEnds: 1, dc, worsen: { name: "Petrified", conds: ["petrified"], rounds: 99 } }; }
function stone(r) { r.status = turning(r.save.dc); delete r.status.dc; }
function bothAttacks(s) { /* The rules give one attack a turn; the tactics pick between bite and claws. */ }
function applySpecials(s) { const f = SPECIALS[s.id]; if (f) f(s); if (s.type === "swarm") s.traits.saveAdv = s.traits.saveAdv || []; s.notes = [...new Set(s.notes)]; return s; }
