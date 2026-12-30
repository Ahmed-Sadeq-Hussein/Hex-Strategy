/* Corrections to imported creatures.
   First: reactions that creatures have in the free rules but which text import alone could not read. Each one replaces a line in the
   creature's "not simulated" list. `when` says what sets a reaction off:
   hit (turn a hit into a miss), ward (disadvantage), swap, soak, guard (an ally steps in), brace, rebuke, slip, missed, avenge, breaker, enter. */
(() => {
  const S = (stat, dc) => ({ stat, dc }), slug = s => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const rx = (when, o) => Object.assign({ cost: "reaction", when, range: 5 }, o), next = (name, conds, mods) => ({ name, conds, mods, rounds: 1 });
  const flinch = (save, o) => rx("ward", Object.assign({ self: 1, only: 1, save }, o)), parry = (bonus, o) => rx("hit", Object.assign({ special: "parry", bonus }, o));
  const retort = (stat, dc, o) => rx("rebuke", Object.assign({ melee: 1, save: S(stat, dc) }, o)), PRONE = { name: "Prone", conds: ["prone"], until: "stand", rounds: 99 };
  const KNOWN = {
    "Redirect Attack": rx("swap"), "Protect Me!": rx("swap"), "Protect Friend": rx("avenge"), "For the Cause!": rx("guard", { take: 1, dire: 1 }),
    "Startling Display": flinch(S("wis", 11), { near: 5 }), "Shrieking Crow": flinch(S("wis", 11), { near: 30 }), "Crystalline Flash": flinch(S("dex", 12), { near: 5 }), "Puffed Up Display": flinch(undefined, { near: 30 }), "Magnetic Pulse": flinch(S("dex", 13), { near: 5 }), "Call on Fate": flinch(), "Interruptive Hiss": flinch(S("wis", 14)), "Rainbow Shield": rx("ward", { self: 1, range: 30, magical: 1 }),
    "Cirrus Deflection": parry(4, { any: 1 }), "Shield Wall": parry(2, { any: 1 }), "Missile Deflection": parry(3, { far: 1 }), "Protector's Parry": parry(2, { ally: 1, any: 1 }), "Riposte": parry(3, { counter: 1 }),
    "Shimmering Shield": parry(3, { ally: 1, any: 1, range: 30 }), "Solidify": rx("soak", { die: "1d4" }), "Barnacle Block": rx("soak", { die: "1d8" }), "Detach Tail": rx("soak", { die: "1d4", use: { per: 1 } }), "Ice Shield": [rx("soak", { half: 1 }), rx("guard", { half: 1, range: 60 })],
    "Spiky Retaliation": retort("dex", 13, { dmg: [["2d4", "poison"]] }), "Reflexive Sting": retort("dex", 12, { range: 10, dmg: [["1d10", "piercing"]] }), "Reflexive Nip": retort("con", 11, { status: next("Poisoned", ["poisoned"]) }), "Defensive Bile": retort("con", 11, { status: next("Retching", ["incapacitated"]) }), "Fearsome Mien": rx("rebuke", { range: 60, save: S("wis", 13), status: next("Frightened", ["frightened"]) }),
    "Poisonous Retort": rx("rebuke", { range: 10, save: S("con", 16), status: next("Poisoned", ["poisoned"]) }), "Retributive Shriek": rx("rebuke", { range: 30, save: S("wis", 12), status: next("Frightened", ["frightened"]) }), "Stormy Rebuke": retort("str", 17, { status: PRONE }), "Defensive Kick": retort("str", 14, { status: PRONE }), "Coral Scrape": retort("dex", 11, { status: { name: "Scraped", mods: { disAtk: 1 }, once: 1, rounds: 1 } }),
    "Brambly Bark": rx("rebuke", { melee: 1, dmg: [["1d4", "piercing"]] }), "Counter Spell": { cost: "reaction", special: "counterspell", range: 30, mod: 5 }, "Absorb Spell": { cost: "reaction", special: "counterspell", range: 60, mod: 12 },
    "Deflect Missile": m => { m.traits.deflect = "1d10+6"; }, "Counterattack": m => { m.traits.retaliation = 1; }, "Shoving Counter": rx("missed", { save: S("str", 12), status: PRONE })
  };
  let n = 0;
  for (const m of MONSTERS) {
    for (const a of m.abilities) if (/hellish-rebuke/.test(a.id) && a.cost !== "reaction") { a.cost = "reaction"; a.when = "rebuke"; n++; }
    const left = [];
    for (const note of m.notes || []) {
      const k = KNOWN[note]; if (!k || m.src === "own") { left.push(note); continue; }
      n++;
      if (typeof k === "function") { k(m); continue; }
      for (const o of [].concat(k)) { let id = "rx-" + slug(note), i = 2; while (m.abilities.some(a => a.id === id)) id = "rx-" + slug(note) + "-" + i++; m.abilities.push(Object.assign({ id, name: note }, JSON.parse(JSON.stringify(o)))); }
    }
    m.notes = left;
  }
  MONSTERS.reactionsAdded = n;

  /* What happens when two hits of a multiattack land on the same target. `combo` works like a rider on the whole sequence. */
  const by = new Map(MONSTERS.map(m => [m.id, m])), hold = (escape, maxSize, more) => ({ status: Object.assign({ name: "Grappled", conds: ["grappled"], escape, bound: 1 }, maxSize ? { maxSize } : {}, more) });
  const pin = (escape, maxSize) => ({ status: Object.assign({ name: "Restrained", conds: ["grappled", "restrained"], escape, bound: 1 }, maxSize ? { maxSize } : {}) }), fail = (stat, dc, status) => ({ save: S(stat, dc), status }), P1 = next("Poisoned", ["poisoned"]), B1 = next("Blinded", ["blinded"]);
  const COMBO = {
    "ape-bf": hold(13, "medium"), "giant-ape-bf": hold(16, "large"), "brown-bear-bf": hold(14), "polar-bear-bf": hold(15), "owlbear-bf": hold(15, "medium"), "shambling-mound-bf": hold(14, "medium"), "vampire-spawn-bf": hold(14, "large"), "vampire-bf": hold(17, "large"), "werebear-bf": hold(15), "golmana-bf": pin(15, "medium"), "roc-bf": pin(17),
    "giant-boar-bf": fail("str", 13, PRONE), "earth-elemental-bf": fail("str", 16, PRONE), "treant-bf": fail("str", 17, PRONE), "wereboar-bf": fail("str", 13, PRONE), "gibbering-mouther-bf": fail("str", 13, Object.assign({ maxSize: "medium" }, PRONE)),
    "basilisk-bf": { status: P1 }, "manticore-bf": fail("con", 13, P1), "spirit-naga-bf": fail("con", 14, { name: "Poisoned", conds: ["poisoned"], saveEnds: 1 }), "dryad-bf": fail("str", 14, next("Vines", ["restrained"])), "hinn-bf": fail("con", 16, next("Stunned", ["stunned"])), "planetar-bf": fail("con", 19, B1), "solar-bf": fail("con", 22, B1),
    "green-hag-bf": fail("wis", 14, next("In pain", [], { disAtk: 1 })), "tiger-bf": fail("con", 13, { name: "Bleeding", dot: ["2d4", "necrotic"], rounds: 1 })
  };
  const ONLY = { "werebear-bf": /claw/, "vampire-bf": /claw/, "vampire-spawn-bf": /claw/, "wereboar-bf": /maul|slam/, "giant-ape-bf": /fist/, "treant-bf": /slam/, "roc-bf": /talon/, "golmana-bf": /claw/, "dryad-bf": /vine/, "ape-bf": /fist/ };   // where the text names the attacks that count
  for (const id in COMBO) {
    const m = by.get(id); if (!m) continue; let done = 0;
    for (const a of m.abilities) if (a.multi && a.cost === "action" && !a.combo && a.multi.length > 1 && (!ONLY[id] || a.multi.filter(x => ONLY[id].test(x)).length > 1)) { a.combo = JSON.parse(JSON.stringify(COMBO[id])); done = 1; }
    if (done) m.notes = (m.notes || []).filter(x => x !== "Extra effect when several attacks hit");
  }

  /* Abilities the importer misread, so that nobody could ever use them. */
  const fix = (id, ab, f) => { const m = by.get(id), a = m && m.abilities.find(q => q.id === ab); if (a) f(a, m); };
  for (const id of ["aboleth/enslave", "aboleth-2024/dominate-mind"]) fix(...id.split("/"), a => { a.status = { name: "Enthralled", conds: ["charmed", "thrall"], mods: { noReact: 1 }, saveHurt: 1, rounds: 99 }; if (a.area) { delete a.area; a.range = 30; } });
  // Charms that hold until the victim is hurt (saveHurt) or saves each turn, how many one creature can keep, and whether shaking it off makes you immune.
  const CHARM = { "dryad/fey-charm": [1, 1, 1], "vampire-bat-form/charm": [1, 0, 1], "vampire-vampire-form/charm": [1, 0, 1], "vampire-bf/charm": [1, 2, 0], "succubus-incubus/charm": [1, 1, 1], "succubus-bf/charm": [1, 1, 1], "dryad-bf/charming-scent": [0, 2, 0], "rakshasa-bf/charming-gaze": [0, 3, 0], "cat-bf/charming-mewl": [0, 0, 1] };
  for (const id in CHARM) fix(...id.split("/"), a => { const s = a.status, [hurt, cap, shrug] = CHARM[id]; if (hurt) { delete s.saveEnds; s.saveHurt = 1; s.rounds = 99; } if (cap) s.cap = cap; if (shrug) s.shrug = 1; });
  fix("dryad", "fey-charm", a => { a.status.only = ["humanoid", "beast"]; });
  fix("dryad-bf", "charming-scent", a => { delete a.area; a.range = 30; a.status.only = ["humanoid", "beast"]; });
  fix("ankheg-2024", "bite", a => { delete a.held; a.vsGrappled = 1; });
  fix("mimic-bf", "pseudopod", a => { a.rider = hold(13, "large"); });
  for (const id of ["vampire-spawn-bf", "vampire-bf"]) fix(id, "draining-bite", (a, m) => { a.held = 2; const c = m.abilities.find(q => q.multi && q.multi.length > 1); if (c) m.abilities.push({ id: "multiattack-drain", name: "Multiattack", cost: "action", held: 2, multi: [...c.multi.slice(0, -1), "draining-bite"] }); });
  fix("giant-ape-bf", "throw", a => { a.status = Object.assign({ maxSize: "large" }, PRONE); });
  fix("giant-crab-bf", "pincer-pinch", a => { a.status = { name: "Choked", conds: [], mods: { noCast: 1 }, bound: 1, rounds: 99 }; });
  fix("rust-monster", "antennae", a => { a.eager = 4; });                 // what the creature is known for
  fix("dretch", "fetid-cloud", a => { a.area = { shape: "aura", size: 10, self: 1 }; a.range = 0; });
  fix("air-elemental-bf", "whirlwind", a => { a.area = { shape: "aura", size: 5, self: 1 }; a.range = 0; });
  /* Holds that were never holds: the text only says when the creature may use the ability. */
  const noStatus = a => { delete a.status; };
  for (const id of ["ankheg", "ankheg-bf"]) fix(id, "acid-spray", noStatus);
  fix("zombie-bf", "rotten-hold", a => { delete a.status; a.held = 1; });
  for (const id of ["crocodile-bf", "giant-crocodile-bf"]) fix(id, "death-roll", noStatus);
  fix("mimic-2024", "bite", a => { delete a.rider; });
  fix("kraken-bf", "fling", a => { a.status = Object.assign({ maxSize: "large" }, PRONE); });
  fix("darkmantle-bf", "topple", a => { a.status = Object.assign({}, PRONE); });
  fix("phase-spider-bf", "phasing-web", a => { a.rider.status.escape = 13; });
  fix("stone-giant-bf", "wrestle", a => { a.held = 1; a.status = { name: "Pinned", conds: ["prone", "restrained"], escape: 17, bound: 1 }; });
  fix("frost-giant-bf", "wintry-blast", a => { a.status = { name: "Chilled", conds: [], mods: { speed: 0.5 }, until: "tgtEnd", rounds: 1 }; });
  fix("fire-giant-bf", "pyroclastic-surge", a => { a.push = 3; a.status = { name: "Poisoned", conds: ["poisoned"], until: "tgtEnd", rounds: 1 }; });
  /* Turning to stone takes two failed saves. */
  const stony = dc => ({ name: "Turning to stone", conds: ["restrained"], saveEnds: 1, dc, worsen: { name: "Petrified", conds: ["petrified"], rounds: 99 } });
  for (const id of ["gorgon", "gorgon-bf"]) fix(id, "petrifying-breath", a => { a.status = stony(13); });
  fix("cockatrice-bf", "serrated-beak", a => { a.rider.status = stony(11); });
  for (const [id, dc] of [["basilisk-bf", 12], ["medusa-bf", 14]]) for (const z of (by.get(id) || {}).innate || []) if (z.name === "Petrifying Gaze") z.status = stony(dc);
  /* Magic resistance is no help against a claw, a web or a cloud of gas. */
  const BODILY = /breath|spray|spit|(^|-)webs?(-|$)|spore|gas$|constrict|death-roll|engulf|swallow|whelm|topple|avalanche|thrash|trampl|charge|rush|slap|bash|kick|butt|shoulder|pummel|(^|-)(maul|rend|rake|sting|bite|punch|tail|dash|rope|hold|grapple|trap)(-|$)|leap|stomp|tremor|quak|boulder|(^|-)ink(-|$)|wing-attack|slide|bounce|sweep|fling|tentacle|squeeze|flask|poison|mushroom|wrestle/, SPELLISH = ["gelatinous-cube-2024", "horned-devil-2024", "rend-mind", "breath-of-flinders"];
  for (const m of MONSTERS) for (const a of m.abilities) {
    if (a.save && a.spell == null && a.magical && m.src !== "own" && BODILY.test(a.id) && !SPELLISH.includes(m.id) && !SPELLISH.includes(a.id)) a.magical = false;
    const c = a.spell != null && SPELLS[a.name.toLowerCase()]; if (!c) continue;                          // spells written out on a sheet
    for (const k of ["push", "darts", "noCover"]) if (c[k]) a[k] = c[k];
    if (c.status && c.status.crash && a.status) a.status.crash = 1; if (c.zone && c.zone.status && c.zone.status.deft && a.zone && a.zone.status) a.zone.status.deft = 1;
  }
  for (const m of MONSTERS) Engine.wayOut(m);
  fix("gibbering-mouther", "blinding-spittle", a => { a.area = { shape: "sphere", size: 5 }; a.range = 15; });
})();
