/* Reads a creature or character sheet and turns it into data the engine can fight with.
   Two ways in: pasted stat-block text, or the JSON used by the open 5e API.
   Whatever cannot be simulated is listed in sheet.notes instead of being dropped silently. */
const Importer = (() => {
  const TYPES = "acid|bludgeoning|cold|fire|force|lightning|necrotic|piercing|poison|psychic|radiant|slashing|thunder";
  const CONDS = ["blinded", "charmed", "frightened", "grappled", "paralyzed", "petrified", "poisoned", "prone", "restrained", "stunned", "unconscious", "incapacitated"];
  const NUM = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8 };
  const STAT = { strength: "str", dexterity: "dex", constitution: "con", intelligence: "int", wisdom: "wis", charisma: "cha" };
  const slug = s => s.toLowerCase().replace(/\(.*?\)/g, "").trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const cap = s => s[0].toUpperCase() + s.slice(1);

  /* "10 (2d6 + 3) slashing damage plus 7 (2d6) fire damage" -> [["2d6+3","slashing"],["2d6","fire"]] */
  function damageIn(t) {
    const out = [], re = new RegExp("(\\d+)(?:\\s*\\(([^)]+)\\))?\\s+(" + TYPES + ")\\s+damage", "gi");
    let m, last = 0;
    while ((m = re.exec(t))) {
      if (out.length && /\bor\b|\bif\b/i.test(t.slice(last, m.index))) break;      // versatile grips, "or 5 (1d6)..."
      out.push([(m[2] || m[1]).replace(/\s+/g, "").replace(/[−–]/g, "-"), m[3].toLowerCase()]);
      last = re.lastIndex;
    }
    return out;
  }
  const saveIn = t => {
    const m = t.match(/DC\s*(\d+)\s+(Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma)\s+sav/i) || t.match(/(Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma)\s+Saving Throw:\s*DC\s*(\d+)/i);
    if (!m) return null;
    return /^\d/.test(m[1]) ? { dc: +m[1], stat: STAT[m[2].toLowerCase()] } : { dc: +m[2], stat: STAT[m[1].toLowerCase()] };
  };
  function condIn(t, name) {
    const conds = [];
    t = t.replace(/If the [^.]*reduces the target to 0[^.]*\.?/gi, "");          // effects on someone already at 0
    let clean = t.replace(/\b(immune|advantage|resist|can't be|isn't|against being|while poisoned|already)[^.;,]*/gi, "").replace(/if the target is [^,]*,/gi, "");
    for (const c of CONDS) if (new RegExp("\\b(be|is|becomes?|and|knocked|falls?|has the|creature|target|,|magically)\\s+(?:also\\s+)?(?:\\w+\\s+)?" + c + "\\b", "i").test(clean)) conds.push(c);
    if (!conds.length) return null;
    const st = { name: cap(conds.includes("restrained") ? "restrained" : conds[conds.length - 1]), conds };
    if (conds.includes("unconscious")) { st.endOnDmg = /damage/i.test(t); st.wake = /action to/i.test(t); }
    const esc = t.match(/escape DC\s*(\d+)/i) || (/\bas an action\b|\baction to\b|\btaking an action\b/i.test(t) && t.match(/DC\s*(\d+)\s+Strength check/i));
    if (esc) st.escape = +esc[1];
    if (conds.includes("grappled")) st.bound = 1;
    if (conds.length === 1 && conds[0] === "prone") { st.until = "stand"; st.rounds = 99; }
    else if (conds.includes("prone")) st.conds = conds.filter(c => c !== "prone");
    if (/repeat(s|ing)? the sav/i.test(t) || /at the end of each of its turns/i.test(t)) st.saveEnds = 1;
    else if (/until the (start|end) of (its|the|their)[^.]*next turn/i.test(t)) st.rounds = 1;
    const sz = t.match(/if the target is (?:a )?(Tiny|Small|Medium|Large|Huge) or smaller/i) || t.match(/one (Tiny|Small|Medium|Large|Huge) or smaller/i) || t.match(/(Tiny|Small|Medium|Large|Huge) or smaller (?:creature|target)/i);
    if (sz) st.maxSize = sz[1].toLowerCase();
    if (/other than an? [^.]*undead/i.test(t)) st.not = ["undead", "construct"];
    if (/humanoid/i.test(t) && /if the target is a humanoid|each humanoid|one humanoid/i.test(t)) st.only = ["humanoid"];
    return st;
  }
  function useIn(name, desc, usage) {
    let m;
    if (usage && usage.type && /recharge/.test(usage.type) && usage.min_value) return { recharge: usage.min_value };
    if (usage && usage.type === "per day") return { per: usage.times };
    if ((m = name.match(/Recharge\s+(\d)/i))) return { recharge: +m[1] };
    if ((m = name.match(/\((\d+)\/(?:Day|Short|Long)/i))) return { per: +m[1] };
    if (/Recharges? after/i.test(name) || (usage && /rest/.test(usage.type || ""))) return { per: 1 };
    return null;
  }

  /* One action entry -> an ability, or null when it has no effect the engine knows. */
  function readAction(name, desc, usage, cost) {
    const base = name.replace(/\s*\(.*$/, "").trim();
    const a = { id: slug(name.replace(/\((Recharge|Costs|\d+\/).*$/i, "")), name: base, cost: cost || "action" };
    const use = useIn(name, desc, usage);
    if (use) a.use = use;
    const c = (name + " " + desc).match(/Costs (\d) Actions/i);
    if (cost === "legendary") a.legend = c ? +c[1] : 1;
    const hit = desc.match(/(Melee or Ranged|Melee|Ranged)\s+(?:(Weapon|Spell)\s+)?Attack(?: Roll)?:\s*\+?\s*(-?\d+)/i);
    if (hit) {
      a.attack = +hit[3];
      if (/spell/i.test(hit[2] || "")) a.magical = true; else a.weapon = true;
      const reach = desc.match(/reach (\d+)/i), range = desc.match(/range (\d+)(?:\/(\d+))?/i);
      const body = desc.slice(desc.search(/Hit:/i) + 4);
      const cut = body.search(/must (?:also )?(?:succeed|make)|DC\s*\d+/i);
      const first = cut >= 0 ? body.slice(0, cut) : body, rest = cut >= 0 ? body.slice(cut) : "";
      a.dmg = damageIn(first);
      if (/half of its hit points or fewer/i.test(first)) a.halfAt = 1;
      if (/armor[^.]*penalty to the AC/i.test(body)) a.corrode = 1;
      const s = saveIn(rest);
      if (s) {
        const r = { save: s }, d = damageIn(rest), st = condIn(rest, base);
        if (d.length) { r.dmg = d; r.half = /half as much/i.test(rest) ? 1 : undefined; }
        if (st) r.status = st;
        if (r.dmg || r.status) a.rider = r;
      } else {
        const st = condIn(body, base);
        if (st) { a.rider = { status: st }; const dot = body.match(/start of each of [^.]*?(?:takes|loses)\s+\d+\s*\(([^)]+)\)\s*(\w+)?/i); if (dot) st.dot = [dot[1].replace(/\s+/g, ""), new RegExp("^(" + TYPES + ")$").test(dot[2]) ? dot[2] : "bludgeoning"]; }
      }
      a.melee = !/^Ranged/i.test(hit[1]);
      a.range = a.melee ? Math.max(5, reach ? +reach[1] : 5) : range ? +range[1] : 30;
      if (!a.melee && range && range[2]) a.long = +range[2];
      if (!a.dmg.length && !a.rider) return null;
      if (/^Melee or/i.test(hit[1]) && range) return [a, Object.assign(JSON.parse(JSON.stringify(a)), { id: a.id + "-thrown", name: base + " (thrown)", melee: false, range: +range[1], long: range[2] ? +range[2] : undefined, dmg: thrown(desc) || a.dmg })];
      return a;
    }
    const s = saveIn(desc);
    if (!s) return null;
    a.save = s; a.magical = true;
    let m;
    if ((m = desc.match(/(\d+)[- ]f(?:oo|ee)?t\.?[- ]cone/i))) { a.area = { shape: "cone", size: +m[1], self: 1 }; a.range = 0; }
    else if ((m = desc.match(/(\d+)[- ]f(?:oo|ee)?t\.?(?:[- ]long)?[ ,-]*line/i))) { const w = desc.match(/(\d+)[- ]f(?:ee|oo)?t\.? wide/i); a.area = { shape: "line", size: +m[1], width: w ? +w[1] : 5, self: 1 }; a.range = 0; }
    else if ((m = desc.match(/(\d+)[- ]foot[- ]radius sphere/i))) { a.area = { shape: "sphere", size: +m[1] }; const r = desc.match(/within (\d+) (?:feet|ft)/i); a.range = r ? +r[1] : 60; }
    else if ((m = desc.match(/(\d+)-foot cube/i))) { const r = desc.match(/within (\d+) (?:feet|ft)/i); if (r) { a.area = { shape: "cube", size: +m[1] }; a.range = +r[1]; } else { a.area = { shape: "line", size: +m[1], width: +m[1], self: 1 }; a.range = 0; } }
    else if ((m = desc.match(/(?:each|every|any|all)[^.]{0,70}?within (\d+) (?:feet|ft)/i) || desc.match(/one or more creatures[^.]*within (\d+) (?:feet|ft)/i))) { a.area = { shape: "aura", size: Math.min(120, +m[1]), self: 1 }; if (/of (?:the \w+'s|its) choice|one or more creatures|hostile/i.test(desc)) a.area.selective = 1; a.range = 0; }
    else { m = desc.match(/within (\d+) (?:feet|ft)/i); a.range = m ? +m[1] : 5; }
    a.dmg = damageIn(desc);
    if (!a.dmg.length) delete a.dmg;
    if (/half as much|Success:\s*Half/i.test(desc)) a.save.half = true;
    const st = condIn(/Failure:/.test(desc) ? desc.slice(desc.indexOf("Failure:")) : desc, base);
    if (st) a.status = st;
    else if (/disadvantage on attack rolls (?:until|for)/i.test(desc)) a.status = { name: "Shaken", mods: { disAtk: 1 }, rounds: 1 };
    if (/speed is halved/i.test(desc) && /can't (use|take) reactions/i.test(desc)) a.status = { name: "Slowed", mods: { speed: 0.5, oneAttack: 1, noReact: 1 }, saveEnds: 1 };
    if (!a.dmg && !a.status) return null;
    return a;
  }
  /* Creatures whose own text says they bring in others. */
  function readCall(e, cost) {
    const n = e.name.toLowerCase(), mk = (pick, more) => Object.assign({ id: slug(e.name), name: e.name.replace(/\s*\(.*$/, ""), cost, side: "self", magical: true }, more, { summon: Object.assign({ pick, range: 60, rounds: 100 }, more && more.summon) });
    if (/^children of the night/.test(n)) return mk([["wolf", 10], ["swarm-of-bats", 5], ["swarm-of-rats", 5]], { use: { per: 1 } });
    if (/^create specter/.test(n)) return mk([["specter", 1]], { summon: { corpse: ["humanoid"], range: 10, max: 7 } });
    if (/^animate trees/.test(n)) return mk([["awakened-tree", 2]], { use: { per: 1 } });
    return null;
  }
  function thrown(desc) { const m = desc.match(/or (\d+ \([^)]+\) \w+) damage at range/i); return m ? damageIn(m[1] + " damage") : null; }

  /* "makes three attacks: one with its bite and two with its claws" -> ["bite","claw","claw"] */
  function readMulti(desc, acts, struct) {
    const find = w => { w = slug(w); const s = w.replace(/s$/, ""); return acts.find(a => a.id === w) || acts.find(a => a.id === s) || acts.find(a => a.id.startsWith(s)) || acts.find(a => s && a.id.split("-").some(q => q.replace(/s$/, "") === s)); };
    const sets = [];
    for (const list of struct || []) {
      const out = [];
      for (const q of list) { const a = find(q.action_name); if (a) for (let i = 0; i < Math.min(8, parseInt(q.count) || 1); i++) out.push(a.id); }
      if (out.length) sets.push(out);
    }
    if (sets.length) return sets;
    for (const half of desc.split(/\bor (?=the |it |two |three |uses )|\. (?:Alternatively|Or),? /i)) {
      const out = [], re = /\b(a|an|one|two|three|four|five|six)\s+(?:attacks?\s+)?(?:with (?:its|his|her|their)\s+)?([a-z' -]+?)(?=\s+and\b|,|\.|:|--|\bor\b|$)/gi;
      const tail = half.includes(":") ? half.slice(half.indexOf(":")) : half;
      let m;
      while ((m = re.exec(tail))) { const a = find(m[2].replace(/\b(melee|ranged|weapon|attacks?|with|its)\b/gi, "").trim() || "-"); if (a) for (let i = 0; i < NUM[m[1].toLowerCase()]; i++) out.push(a.id); }
      if (!out.length && (m = half.match(/\b(two|three|four|five)\b[^.]*attacks?/i))) {
        const want = /ranged/i.test(m[0]) ? acts.filter(a => a.weapon && !a.melee) : acts.filter(a => a.weapon && a.melee);
        const b = (want.length ? want : acts.filter(a => a.attack != null)).slice().sort((x, y) => avg(y) - avg(x))[0];
        if (b) for (let i = 0; i < NUM[m[1].toLowerCase()]; i++) out.push(b.id);
      }
      if (out.length > 1) sets.push(out);
    }
    return sets;
  }
  const avg = a => (a.dmg || []).reduce((t, d) => t + Engine.dice(d[0]).avg, 0);

  /* Traits by name. Each returns what the engine needs, or true for "no effect in a fight". */
  const TRAITS = {
    "pack tactics": () => ({ packTactics: 1 }), "blood frenzy": d => ({ frenzy: /melee attack/i.test(d) ? 1 : 2 }), ...Object.fromEntries(["acid", "cold", "fire", "lightning", "poison"].map(t => [t + " absorption", () => ({ absorb: t })])), "magic resistance": () => ({ magicRes: 1 }), "undead fortitude": () => ({ undeadFort: 1 }),
    "nimble escape": () => ({ nimble: 1 }), "aggressive": () => ({ aggressive: 1 }), "flyby": () => ({ flyby: 1 }), "evasion": () => ({ evasion: 1 }),
    "reckless": () => ({ reckless: 1 }), "sunlight sensitivity": () => ({ sunlight: 1 }), "sunlight weakness": () => ({ sunlight: 1 }), "light sensitivity": () => ({ sunlight: 1 }),
    "relentless": d => ({ relentless: 1 }), "cunning action": () => ({ nimble: 1 }), "grappler": () => ({ grappler: 1 }),
    "legendary resistance": (d, u, n) => ({ legRes: u && u.times || +(n.match(/(\d)\/Day/i) || [0, 3])[1] }),
    "martial advantage": d => ({ martialAdv: (d.match(/\(([^)]+)\)/) || [0, "2d6"])[1] }), "sneak attack": d => ({ sneak: (d.match(/\((\d+d\d+)\)/) || [0, "2d6"])[1], allFinesse: 1 }),
    "regeneration": d => ({ regen: { n: +(d.match(/regains (\d+)/) || [0, 10])[1], stop: ["acid", "fire", "radiant"].filter(t => new RegExp("takes[^.]*" + t, "i").test(d)) } }),
    "dark devotion": () => ({ saveAdv: ["charmed", "frightened"] }), "brave": () => ({ saveAdv: ["frightened"] }), "fey ancestry": () => ({ saveAdv: ["charmed"] }),
    "split": d => /slashing/i.test(d) ? { split: ["slashing", "lightning"] } : null,
    "two heads": () => ({ saveAdv: ["blinded", "charmed", "frightened", "stunned", "unconscious"] }), "two-headed": () => ({ saveAdv: ["blinded", "charmed", "frightened", "stunned", "unconscious"] }),
    "multiple heads": () => ({ saveAdv: ["blinded", "charmed", "frightened", "stunned", "unconscious"] }), "reactive heads": () => ({ extraReact: 4 }),
    "duergar resilience": () => ({ saveAdv: ["poisoned", "charmed", "paralyzed"] }), "gnome cunning": () => ({ saveStatAdv: ["int", "wis", "cha"] }),
    "magic weapons": () => ({ magicWeapons: 1 }), "hellish weapons": () => ({ magicWeapons: 1 }), "angelic weapons": () => ({ magicWeapons: 1 })
  };
  for (const [k, re] of [["corrosive form"], ["heated body"], ["fire form"], ["barbed hide"]].map(x => [x[0]])) TRAITS[k] = d => { const x = damageIn(d)[0]; return x ? { retaliate: x } : null; };
  const HARMLESS = /^(keen |amphibious|water breathing|hold breath|false appearance|spider climb|amorphous|web sense|illumination|standing leap|siege monster|echolocation|devil's sight|stone camouflage|underwater camouflage|snow camouflage|speak with|telepathic|limited telepathy|divine awareness|immutable form|brute|shapechanger|incorporeal|air form|water form|mimicry|labyrinthine|beast of burden|rejuvenation|transparent|ooze cube|ice walk|sure-footed|earth glide|tunneler|iron scent|treasure sense|wakeful|ephemeral|variable illumination|web walker|swarm|tail spike|detect$|move$|innate spellcasting|spellcasting|shark telepathy|faultless|running leap|sense magic|freedom of movement|inscrutable|hellish rejuvenation|teleport$|change shape|corrode metal|rust metal|vampire weaknesses|aversion of fire|adhesive|elemental demise|turn resistance|turn defiance|limited amphibiousness|blind senses|probing|heightened |accustomed|undead nature|construct nature|ooze nature|elemental nature|hungry dead nature|immortal nature|[\w ]*resilience$|[\w ]*restoration$|giant attributes|illusory appearance|travel the planes|shape-shift|genie shape|woodland walk|seabird|draft animal|keensense|woods|telepathic bond|carrion sense|blood sense|angelic senses|ethereal sight|training|read thoughts|heart sight|void dweller|quiet wings|cast a spell|hover|jumper|undead restoration|resting place|stake to the heart|vampiric connection|destroy metal|wishes|move$|soul bag)/i;

  /* A healing touch, and turning invisible until it attacks. */
  function readBoon(e, d) {
    const id = slug(e.name.replace(/\s*\(.*$/, "")), name = e.name.replace(/\s*\(.*$/, ""), cost = e.kind === "bonus" ? "bonus" : "action", us = useIn(e.name, d, e.usage), h = d.match(/target (?:magically )?regains \d+ \(([^)]+)\) (?:hit points|HP)/i);
    if (e.kind === "legendary" || saveIn(d) || /construct|object/i.test(d)) return null;
    if (h) { const a = { id, name, cost, side: "ally", range: 5, heal: h[1].replace(/\s/g, "") }, c = ["blind", "poison"].filter(w => new RegExp(w, "i").test(d)).map(w => w === "blind" ? "blinded" : "poisoned"); if (/another creature/i.test(d)) a.notSelf = 1; if (c.length) a.cure = c; if (us) a.use = us; return a; }
    if (id === "invisibility" && /turns? invisible until|become invisible until|casts invisibility on itself/i.test(d)) { const a = { id, name, cost, side: "self", range: 0, conc: 1, magical: true, status: { name: "Unseen", conds: ["invisible"], frail: 1 } }; if (us) a.use = us; return a; }
    return null;
  }
  /* A teleport. When a bite comes with it, the action stays free for the bite. */
  function readHop(e, d) {
    const m = /teleport|misty|blink|step/i.test(e.name) && !/tree/i.test(e.name) && e.kind !== "legendary" && !saveIn(d) && d.match(/teleports?\b.*?up to (\d+) (?:feet|ft)/i);
    if (!m) return null;
    const a = { id: "teleport", name: e.name.replace(/\s*\(.*$/, ""), cost: e.kind === "bonus" || /can (?:also )?make one/i.test(d) ? "bonus" : "action", side: "self", range: 0, teleport: +m[1] }, us = useIn(e.name, d, e.usage);
    if (us) a.use = us;
    return a;
  }

  /* Legendary actions that are not an attack or a save: moving, teleporting, and casting something already on the sheet. */
  function readLegend(s, e, d, cost) {
    if (e.kind !== "legendary") return null;
    const n = e.name.replace(/\s*\(.*$/, "").trim(), base = { cost: "legendary", legend: cost, side: "self", range: 0 };
    const tp = !saveIn(d) && !/makes? (one|an?) /i.test(d) && d.match(/teleports?\b.*?up to (\d+) (?:feet|ft)/i);
    if (tp) { const x = /space it left/i.test(d) && damageIn(d); return [Object.assign({ id: "leg-teleport", name: n, teleport: +tp[1] }, base, x && x.length ? { leave: { radius: 10, dmg: x } } : {})]; }
    if (/^the [\w' ]+? (?:moves|flies) up to (half )?its (?:\w+ )?speed(?: without provoking opportunity attacks)?\.(?:\s|$)/i.test(d) && !/shock wave/i.test(d)) return [Object.assign({ id: "leg-move", name: n, dash: /up to half/i.test(d) ? 0.5 : 1 }, base)];
    if (/casts a cantrip|casts a spell from|uses spellcasting\.$/i.test(d.trim())) {
      const only = /cantrip/i.test(d), from = s.abilities.filter(a => a.spell != null && a.cost === "action" && !a.needs && !a.grants && (only ? a.spell === 0 : true));
      if (from.length) return from.map(a => { const c = JSON.parse(JSON.stringify(a)); if (c.use && c.use.per) c.use.group = c.use.group || a.id; if (a.use && a.use.per) a.use.group = a.use.group || a.id; return Object.assign(c, { id: "leg-" + a.id, cost: "legendary", legend: cost }); });
    }
    return null;
  }
  /* Limits and movement that come with a legendary action. */
  function tagLegend(a, d, once) {
    if (a.cost !== "legendary") return a;
    if (once || /can't take this action again until/i.test(d)) a.once = 1;
    if (/without provoking/i.test(d)) a.stepSafe = 1;
    if (a.attack != null) {
      const m = d.match(/(?:can )?(?:moves?|fly|flies) up to (half )?its (?:\w+ )?speed[^.]*,? and (?:it )?makes?/i), t = d.match(/teleport up to (\d+) feet[^.]*,? and (?:it )?makes?/i);
      if (m) a.step = m[1] ? 0.5 : 1; else if (t) { a.stepFeet = +t[1]; a.stepSafe = 1; }
    } else if (/then (?:fly|move)s? up to half/i.test(d)) a.after = 0.5;
    return a;
  }

  function interpret(raw) {
    const s = {
      id: slug(raw.name), name: raw.name, kind: raw.kind || "monster", size: raw.size, type: raw.type, ac: raw.ac, hp: raw.hp, speed: raw.speed, fly: raw.fly || undefined, ...(raw.swim ? { swim: raw.swim } : {}),
      abil: raw.abil, saves: raw.saves, cr: raw.cr, xp: raw.xp, prof: raw.prof || 2, res: raw.res, imm: raw.imm, vuln: raw.vuln, ci: raw.ci, dark: raw.dark || 0, blind: raw.blind || 0, stealth: raw.stealth, passive: raw.passive,
      metal: raw.metal || undefined, traits: {}, abilities: [], notes: []
    };
    let now = null;
    const multi = [], add = x => { for (const a of [].concat(x)) { if (now && now.kind === "legendary") tagLegend(a, now.desc, now.once); let id = a.id, n = 2; while (s.abilities.some(b => b.id === id)) id = a.id + "-" + n++; a.id = id; s.abilities.push(a); } };
    for (const e of raw.entries) {
      now = e;
      const key = e.name.toLowerCase().replace(/\s*\(.*$/, "").replace(/\.$/, "").trim(), d = e.desc;
      if (e.kind === "trait") {
        if (/spellcasting/.test(key)) { readSpells(s, d, e, /innate/.test(key)); continue; }
        if (key === "charge" || key === "pounce" || key === "trampling charge") {
          const x = damageIn(d)[0], sv = saveIn(d), w = d.match(/with an? (\w+)/i);
          s.traits._charge = { dmg: x ? x[0] : "0", dc: sv ? sv.dc : 0, with: w && w[1] }; continue;
        }
        const f = TRAITS[key];
        if (f) { const r = f(d, e.usage, e.name); if (r) Object.assign(s.traits, r); continue; }
        if (HARMLESS.test(key)) continue;
        if (key === "death burst" || key === "death throes") {
          const r = d.match(/within (\d+)/i), x = damageIn(d), sv = saveIn(d), st = condIn(d, e.name);
          if (sv) { s.traits.deathBurst = { radius: r ? +r[1] : 5, save: sv, dmg: x, half: /half as much/i.test(d) ? 1 : 0, status: st || undefined }; continue; }
        }
        if (/starts its turn within (\d+)/i.test(d) && saveIn(d)) {
          const r = +d.match(/starts its turn within (\d+)/i)[1], st = condIn(d, e.name), dm = damageIn(d);
          (s.innate = s.innate || []).push({ name: e.name, radius: r, save: saveIn(d), dmg: dm.length ? dm : undefined, half: /half as much/i.test(d) ? 1 : undefined, status: st ? Object.assign(st, { name: key === "stench" ? "Sickened" : st.name, rounds: 1 }) : undefined, immuneOnSave: /immune to/i.test(d) ? 1 : undefined, startOnly: 1 });
          continue;
        }
        s.notes.push(e.name);
        continue;
      }
      if (e.kind === "reaction") {
        const p = d.match(/adds (\d+) to its AC/i);
        if (p) add({ id: "parry", name: "Parry", cost: "reaction", special: "parry", bonus: +p[1] });
        else s.notes.push(e.name);
        continue;
      }
      if (/^multiattack/i.test(e.name)) { multi.push(e); continue; }
      if (e.options) { let n = 0; for (const o of e.options) { const a = readAction(o.name, o.desc, e.usage, "action"); if (a) { if (e.usage) a.use = Object.assign({ group: slug(e.name) }, useIn(e.name, d, e.usage)); add(a); n++; } } if (n) continue; }
      if (e.kind === "legendary") {
        s.traits.legendary = 3;
        const own = readLegend(s, e, d, +(e.name.match(/Costs (\d)/i) || [0, 1])[1]); if (own) { add(own); continue; }
        const same = s.abilities.find(a => (a.attack != null || a.save) && !a.multi && slug(e.name.replace(/\(.*$/, "").replace(/attack/i, "")) && a.id.startsWith(slug(e.name.replace(/\(.*$/, "").replace(/attack/i, "")).replace(/s$/, "")));
        if (same && !saveIn(d)) { const c = e.name.match(/Costs (\d)/i); add(Object.assign(JSON.parse(JSON.stringify(same)), { id: "leg-" + same.id, cost: "legendary", legend: c ? +c[1] : 1 })); continue; }
      }
      const hop = readHop(e, d) || readBoon(e, d); if (hop) { add(hop); continue; }
      const calls = readCall(e, e.kind === "bonus" ? "bonus" : "action"); if (calls) { add(calls); continue; }
      const a = readAction(e.name, d, e.usage, e.kind === "legendary" ? "legendary" : e.kind === "bonus" ? "bonus" : "action");
      if (a) { if (e.kind === "legendary") [].concat(a).forEach(x => x.id = "leg-" + x.id); add(a); }
      else if (!HARMLESS.test(key) && !/^(cantrip|make an ability)/.test(key)) s.notes.push(e.name);
    }
    if (s.traits.magicWeapons) s.abilities.forEach(a => { if (a.weapon) a.magical = true; });
    if (s.traits.allFinesse) { delete s.traits.allFinesse; s.abilities.forEach(a => { if (a.weapon) a.finesse = 1; }); }
    if (s.traits.grappler) { delete s.traits.grappler; s.abilities.forEach(a => { if (a.weapon) a.vsGrappled = 1; }); }
    if (s.traits._charge) {
      const c = s.traits._charge; delete s.traits._charge;
      const a = s.abilities.find(a => a.weapon && c.with && a.id.startsWith(slug(c.with).replace(/s$/, ""))) || s.abilities.find(a => a.weapon && a.melee);
      if (a) a.charge = { dmg: c.dmg, dc: c.dc || 0 };
    }
    for (const e of multi) {
      const acts = s.abilities.filter(a => a.cost === "action" && a.spell == null && !a.multi && !(a.area));
      const sets = readMulti(e.desc, acts, e.struct);
      if (!sets.length) s.notes.push("Multiattack");
      // "can use its Frightful Presence, then attacks": the extra comes free with the attacks, once.
      for (const a of s.abilities) if (a.save && !a.dmg && a.status && a.cost === "action" && new RegExp("(can|may) use its " + a.name, "i").test(e.desc)) { a.cost = "bonus"; if (!a.use) a.use = { per: 1 }; }
      sets.forEach((set, i) => {
        add({ id: "multiattack" + (i ? "-" + (i + 1) : ""), name: "Multiattack", cost: "action", multi: set });
        // If every weapon in the set can also be thrown, offer the thrown version too.
        const far = set.map(id => id + "-thrown");
        if (far.every(id => s.abilities.some(a => a.id === id))) add({ id: "multiattack-thrown" + (i || ""), name: "Multiattack (thrown)", cost: "action", multi: far });
      });
    }
    for (const k of Object.keys(s)) if (s[k] === undefined) delete s[k];
    return s;
  }

  function readSpells(s, d, e, innate) {
    const dc = (d.match(/save DC (\d+)/i) || [0, 10])[1], atk = (d.match(/([+-]\d+) to hit/) || [0, dc - 8])[1];
    const lv = +(d.match(/(\d+)(?:st|nd|rd|th)-level spellcaster/i) || [0, Math.max(1, Math.floor(s.cr || 1))])[1];
    const st = STAT[(d.match(/ability is (\w+)/i) || d.match(/using (\w+) as the spellcasting/i) || [0, "wisdom"])[1].toLowerCase()] || "wis";
    const c = { dc: +dc, atk: +atk, mod: Math.floor((s.abil[st] - 10) / 2), level: lv, evil: s.kind !== "pc" };
    const pools = {}, skipped = [];
    const names = Object.keys(SPELLS).sort((a, b) => b.length - a.length);
    for (const line of d.replace(/\n+/g, "\n").replace(/\s(?=(?:\d(?:st|nd|rd|th) level|At will|\d\/day|Cantrips))/gi, "\n").split("\n")) {
      const slot = line.match(/(\d)(?:st|nd|rd|th)(?:[- ]\w+)*? level \((\d+)(?:\s*(?:level\s*)?\w*)? slots?\)/i) || line.match(/(\d)(?:st|nd|rd|th) level \((\d+) slot/i);
      const per = line.match(/(\d+)\/day/i), will = /at will/i.test(line) && !/cantrips/i.test(line);
      if (!slot && !per && !will && !/cantrips/i.test(line)) continue;
      if (slot) pools["slot" + slot[1]] = +slot[2];
      const list = line.slice(line.indexOf(":") + 1).split(/,/).map(x => x.replace(/\(.*?\)|\(.*$/g, "").replace(/^\s*-\s*/, "").replace(/[*_.]/g, "").replace(/’/g, "'").trim().toLowerCase()).filter(Boolean);
      for (let n of list) {
        if (n === "blindness/deafness") n = "blindness";
        const k = names.find(q => q === n);
        if (!k || SPELLS[k].special === "x") { skipped.push(n); continue; }
        for (const a of makeSpell(k, Object.assign({}, c, per ? { per: +per[1] } : will ? { atWill: 1 } : {}))) if (!s.abilities.some(b => b.id === a.id)) s.abilities.push(a);
      }
    }
    if (Object.keys(pools).length) s.pools = Object.assign(s.pools || {}, pools);
    if (skipped.length) s.notes.push("Spells left out: " + skipped.join(", "));
  }

  const defences = list => {
    const out = [];
    for (const t of [].concat(list || [])) {
      if (/nonmagical/i.test(t)) out.push("nonmagical");
      const plain = t.replace(/(?:bludgeoning|piercing|slashing)[^;]*nonmagical[^;]*/i, "");
      for (const m of plain.toLowerCase().matchAll(new RegExp(TYPES, "g"))) out.push(m[0]);
    }
    return [...new Set(out)];
  };
  const crNum = c => typeof c === "number" ? c : /\//.test(c) ? c.split("/")[0] / c.split("/")[1] : +c;

  function fromApi(d) {
    const ab = {}, saves = {};
    for (const k in STAT) ab[STAT[k]] = d[k];
    for (const p of d.proficiencies || []) { const m = p.proficiency.name.match(/Saving Throw: (\w+)/); if (m) saves[m[1].toLowerCase()] = p.value; }
    const ft = v => v ? parseInt(v) : 0, entries = [];
    const grab = (list, kind) => { for (const a of list || []) entries.push({ kind, name: a.name, desc: a.desc || "", usage: a.usage, options: Array.isArray(a.options && a.options.from && a.options.from.options) ? a.options.from.options.filter(o => o.desc || o.damage).map(o => ({ name: o.name, desc: o.desc || a.desc })) : null, struct: a.name === "Multiattack" && a.actions && a.actions.length ? [a.actions] : null }); };
    grab(d.special_abilities, "trait"); grab(d.actions, "action"); grab(d.reactions, "reaction"); grab(d.legendary_actions, "legendary");
    entries.forEach(e => { if (e.options && (!e.options.length || /^multi/i.test(e.name))) e.options = null; });
    return interpret({
      name: d.name, size: d.size.toLowerCase(), type: /swarm/i.test(d.type) ? "swarm" : d.type.toLowerCase().split(" ")[0], ac: d.armor_class[0].value, hp: d.hit_points,
      speed: ft(d.speed.walk), fly: ft(d.speed.fly), abil: ab, saves, cr: d.challenge_rating, xp: d.xp, prof: d.proficiency_bonus, res: defences(d.damage_resistances), imm: defences(d.damage_immunities), vuln: defences(d.damage_vulnerabilities),
      ci: (d.condition_immunities || []).map(c => c.index), dark: ft(d.senses.darkvision || d.senses.truesight), blind: ft(d.senses.blindsight || d.senses.truesight), passive: d.senses.passive_perception, stealth: ((d.proficiencies || []).find(p => p.proficiency.index === "skill-stealth") || {}).value,
      metal: d.armor_class.some(a => (a.armor || []).some(x => /mail|plate|splint|ring|breast/i.test(x.name))), entries
    });
  }

  /* ---------- the newer layouts (2024 rules and Black Flag), as served by the Open5e API ---------- */
  const FULL = { STR: "Strength", DEX: "Dexterity", CON: "Constitution", INT: "Intelligence", WIS: "Wisdom", CHA: "Charisma" };
  /* Rewrites newer wording into the older wording that readAction understands. */
  function tidy(t) {
    return t.replace(/<br\s*\/?>/gi, "\n").replace(/ ?\[Area of Effect\]\|XPHB\|\w+/g, "").replace(/[*_]+/g, "").replace(/[−–—]+/g, "-").replace(/’/g, "'")
      .replace(/\b(STR|DEX|CON|INT|WIS|CHA) (saves?|saving throws?)\b/g, (m, a) => FULL[a] + " saving throw").replace(/\b(STR|DEX|CON|INT|WIS|CHA) as the/g, (m, a) => FULL[a] + " as the")
      .replace(/(Attack Roll:\s*\+?\d+[^.]*?,\s*(?:reach \d+ ft\.)?(?:\s*or\s*)?(?:range [\d/]+ ft\.)?)\s*(?=\S)(?!Hit:)/gi, "$1 Hit: ")
      .replace(/(\d+)-foot-long, (\d+)-foot-wide Line/gi, "$1-foot line that is $2 feet wide").replace(/in an? (\d+)-foot Emanation/gi, "within $1 feet")
      .replace(new RegExp("\\b(" + TYPES + ")(?:, (?:" + TYPES + "))*,? or (?:" + TYPES + ") damage", "gi"), "$1 damage").replace(new RegExp("(\\) )(" + TYPES + ") and (?=\\d)", "gi"), "$1$2 damage and ")
      .replace(/(\)) damage of the type chosen/gi, "$1 fire damage").replace(/lose (\d+ \([^)]+\)) HP/gi, "take $1 necrotic damage").replace(/If (?:the|a) target is reduced to 0 Hit Points by[\s\S]*$/i, "").replace(/Failure or Success:[\s\S]*$/i, "");
  }
  const COUNT = "one|two|three|four|five|six|seven|eight";
  /* "makes two Claw attacks and one Bite attack, or it makes three Longbow attacks" -> sets of attack ids */
  function newMulti(desc, acts) {
    const find = n => { const q = slug(n.replace(/\battacks?\b/gi, "")), z = q.replace(/s$/, ""); return acts.find(a => a.id === q) || acts.find(a => a.id === z || a.id === z + "s") || acts.find(a => z && a.id.startsWith(z)); };
    const sets = [], text = desc.replace(/(?:It|The \w+) can replace[\s\S]*$/i, "").replace(/If (?:both|two|all)[\s\S]*$/i, "");
    for (const part of text.split(/,? or (?:it |the [\w' ]+? )makes /i)) {
      let m = part.match(new RegExp("\\b(" + COUNT + ") attacks,? using (.+?)(?: in any combination|\\.|$)", "i"));
      if (m) { for (const n of m[2].split(/,\s*(?:or\s+|and\s+)?|\s+(?:or|and)\s+/)) { const a = find(n); if (a) sets.push(Array(NUM[m[1].toLowerCase()]).fill(a.id)); } continue; }
      let all = [[]];
      for (m of part.matchAll(new RegExp("\\b(" + COUNT + ") ([A-Z][\\w'’ ,-]*?) attacks?\\b", "g"))) {
        const alt = m[2].split(/,\s*(?:or\s+)?|\s+or\s+/).map(find).filter(Boolean);
        if (alt.length) all = all.flatMap(x => alt.map(a => x.concat(Array(NUM[m[1].toLowerCase()]).fill(a.id))));
      }
      sets.push(...all);
    }
    const seen = new Set();
    return sets.filter(x => x.length > 1 && !seen.has(x.join()) && seen.add(x.join())).slice(0, 6);
  }
  function fromOpen5e(d) {
    const doc = d.document && d.document.key || "", new24 = /2024/.test(doc), flip = n => { const m = n.match(/^([^,]+), ([^,]+)$/); return m ? m[2] + " " + m[1] : n; };
    const name = flip(d.name.trim()), sc = d.ability_scores, ri = d.resistances_and_immunities, abil = {}, saves = {}, key = l => (l || []).map(x => x.key);
    for (const k in STAT) { abil[STAT[k]] = sc[k]; const v = d.saving_throws[k]; if (v != null && v !== Math.floor((sc[k] - 10) / 2)) saves[STAT[k]] = v; }
    const dmg = f => { const l = key(ri["damage_" + f]), t = ri["damage_" + f + "_display"] || ""; return /nonmagical/i.test(t) ? l.filter(x => !/bludg|pierc|slash/.test(x)).concat("nonmagical") : l; };
    const res = dmg("resistances"), imm = dmg("immunities"), vuln = dmg("vulnerabilities"), ci = key(ri.condition_immunities), adv = [];
    for (const t of d.traits) {
      if (/(resilience|nature|form)$/i.test(t.name) && /immune to|resistant to/i.test(t.desc)) for (const cl of t.desc.split(/\.|, but|;| and is /)) {
        const im = /immune to/i.test(cl), rs = /resistant to/i.test(cl); if (!im && !rs) continue;
        for (const x of cl.toLowerCase().matchAll(new RegExp("(" + TYPES + ") damage", "g"))) (im ? imm : res).push(x[1]);
        for (const c of CONDS) if (new RegExp("\\b" + c + "\\b", "i").test(cl)) (im ? ci : adv).push(c);
      }
    }
    let size = d.size.key; if (new24 && size === "small" && (d.type.key === "humanoid" || /^(Vampire|Were|Mummy|Wraith)/.test(name))) size = "medium";      // "Medium or Small" in print
    const ORDER = ["trait", "action", "bonus", "reaction", "legendary"], KIND = { ACTION: "action", BONUS_ACTION: "bonus", REACTION: "reaction", LEGENDARY_ACTION: "legendary" };
    const plain = n => n.replace(/\s*\(.*$/, ""), leg = new Set(d.actions.filter(a => a.action_type === "LEGENDARY_ACTION").map(a => plain(a.name))), dear = {};
    for (const a of d.actions) { const m = a.name.match(/Costs (\d)/i); if (m) dear[plain(a.name)] = +m[1]; }
    const seen = new Set(), entries = d.traits.map(t => ({ kind: "trait", name: t.name, desc: tidy(t.desc) })), special = [], multi = [];
    for (const a of d.actions) {
      const kind = /Costs \d/i.test(a.name) || (a.action_type === "ACTION" && leg.has(plain(a.name)) && dear[plain(a.name)]) ? "legendary" : KIND[a.action_type] || "action", id = kind + plain(a.name);
      if (seen.has(id)) continue; seen.add(id);
      const u = a.usage_limits, usage = u ? u.type === "RECHARGE_ON_ROLL" ? { type: "recharge on roll", min_value: u.param } : u.type === "PER_DAY" ? { type: "per day", times: u.param } : { type: "rest" } : null;
      const e = { kind, name: a.name, desc: tidy(a.desc), usage, cost: dear[plain(a.name)] || a.legendary_action_cost || 1, once: /can't take this action again until/i.test(a.desc) };
      if (/^multiattack/i.test(a.name)) multi.push(e); else if (/^(innate )?spellcasting$/i.test(plain(a.name))) entries.push(Object.assign(e, { kind: "trait" })); else entries.push(e);
    }
    entries.sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind));
    // Entries that point at another entry or a spell are resolved after the plain ones.
    for (let i = entries.length - 1; i >= 0; i--) { const e = entries[i]; if (e.kind !== "trait" && e.kind !== "action" && !/Attack(?: Roll)?:|saving throw/i.test(e.desc)) special.unshift(entries.splice(i, 1)[0]); }
    const bonusDmg = {};
    for (const e of entries) {
      if (e.kind === "trait") continue;
      if (/^swallow/i.test(e.name)) e.desc = e.desc.replace(/If the [\w ]+ takes \d+ damage[\s\S]*$/i, "");
      let m = e.desc.match(/,? plus \d+ \(([^)]+)\) (\w+) damage if the attack roll had Advantage/i); if (m) { bonusDmg[e.name] = [m[1].replace(/\s/g, ""), m[2].toLowerCase()]; e.desc = e.desc.replace(m[0], ""); }
      m = e.desc.match(/If the target is[^.]*moved (\d+)\+? feet straight[^.]*\./i); if (m) { const x = m[0].match(/\((\d+d\d+[^)]*)\)/); e.charge = { dmg: x ? x[1].replace(/\s/g, "") : "0", dc: /Prone/.test(m[0]) ? 99 : 0 }; e.desc = e.desc.replace(m[0], ""); }
      m = e.desc.match(/First Failure:?([\s\S]*?)Second Failure:?([\s\S]*?)(?:Success:|$)/i); if (m) { const st2 = condIn(m[2], e.name); if (st2) { e.worsen = { name: st2.name, conds: st2.conds, rounds: 10, endOnDmg: st2.endOnDmg || undefined }; e.desc = e.desc.replace(/Second Failure:?[\s\S]*?(?=Success:|$)/i, ""); } }
    }
    const s = interpret({ name, size, type: /^swarm/i.test(name) ? "swarm" : d.type.key, ac: d.armor_class, hp: d.hit_points, speed: d.speed.walk || 0, fly: d.speed.fly, abil, saves, cr: +d.challenge_rating, xp: d.experience_points, prof: 2 + Math.floor(Math.max(0, +d.challenge_rating - 1) / 4),
      res: [...new Set(res)], imm: [...new Set(imm)], vuln: [...new Set(vuln)], ci: [...new Set(ci)], dark: d.darkvision_range || d.truesight_range || 0, blind: d.blindsight_range || d.truesight_range || 0, passive: d.passive_perception || undefined, stealth: (d.skill_bonuses || {}).stealth, metal: /mail|plate|splint|ring|breast/i.test(d.armor_detail || "") || undefined, entries });
    for (const e of entries) {
      const list = s.abilities.filter(x => x.name === plain(e.name)), t = e.desc; let m;
      if (e.kind === "trait") {
        if ((m = t.match(/(?:each|any|a) creature (?:in|within|that (?:starts|ends)[^.]*?within) (?:a )?(\d+)[^.]*?takes \d+ \(([^)]+)\) (\w+) damage/i)) && !/saving throw|hits/i.test(t)) { (s.innate = s.innate || []).push({ name: e.name, radius: +m[1], startOnly: 1, dmg: [[m[2].replace(/\s/g, ""), m[3].toLowerCase()]] }); s.notes = s.notes.filter(n => n !== e.name); }
        continue;
      }
      for (const a of list) {
        if (/^swallow/i.test(e.name) && a.save) { const x = t.match(/takes \d+ \((\d+d\d+)\) (\w+)/i); a.held = 1; a.status = { name: "Swallowed", conds: ["blinded", "restrained"], escape: Math.min(25, a.save.dc), bound: 1, maxSize: "large" }; if (x) a.status.dot = [x[1], x[2].toLowerCase()]; delete a.dmg; }
        else if (/\bgrappled by the|(?:one|a) grappled creature|has the Grappled,|that is grappled|willing or that has/i.test(t.split(/Hit:|Failure/)[0])) a.held = 1;
        if (/or be swallowed/i.test(t) && a.rider) { const x = t.match(/takes \d+ \((\d+d\d+)\) (\w+)/i); a.rider.status = { name: "Swallowed", conds: ["blinded", "restrained"], escape: a.rider.save.dc, bound: 1, maxSize: "medium" }; if (x) a.rider.status.dot = [x[1], x[2].toLowerCase()]; delete a.rider.dmg; }
        if (/regains (?:Hit Points|HP)[^.]*equal to/i.test(t) && a.dmg) a.lifesteal = 0.5;
        if (/penalty to (?:the|its) AC/i.test(t) && a.attack != null) a.corrode = 1;
        if (!/acid|bludg|cold|fire|lightn|pierc|slash|poison|thunder/.test(((a.dmg || [])[0] || ["", "slash"])[1])) for (const y of s.abilities) if (y.id === a.id + "-thrown") y.name = a.name + " (ranged)";
      }
    }
    if (adv.length) s.traits.saveAdv = [...new Set((s.traits.saveAdv || []).concat(adv))];
    for (const e of entries) {
      const a = s.abilities.filter(x => x.name.replace(" (thrown)", "") === plain(e.name)); if (!a.length) continue;
      for (const x of a) { if (e.charge && x.melee) x.charge = e.charge; if (bonusDmg[e.name]) x.advDmg = bonusDmg[e.name]; if (e.worsen && x.status) { x.status.saveEnds = 1; x.status.worsen = e.worsen; delete x.status.rounds; } if (e.kind === "legendary") { x.cost = "legendary"; x.legend = e.cost; tagLegend(x, e.desc, e.once); } }
    }
    let now = null;
    const put = a => { if (now) tagLegend(a, now.desc, now.once); let id = a.id, n = 2; while (s.abilities.some(b => b.id === id)) id = a.id + "-" + n++; a.id = id; s.abilities.push(a); }, copy = a => JSON.parse(JSON.stringify(a));
    const caster = d.actions.find(a => /spellcasting/i.test(a.name)) || { desc: "" }, cd = tidy(caster.desc), ctx = spellCtx(s, cd);
    for (const e of special) {
      const nm = plain(e.name), k = nm.toLowerCase(), t = e.desc; let done = false;
      now = e.kind === "legendary" ? e : null;
      const own = readLegend(s, e, t, e.cost || 1); if (own) { s.traits.legendary = 3; own.forEach(put); continue; }
      const hop = e.kind !== "trait" && e.kind !== "reaction" && readHop(e, t); if (hop) { put(hop); continue; }
      if (e.kind === "bonus" && TRAITS[k]) { Object.assign(s.traits, TRAITS[k](t, e.usage, e.name) || {}); continue; }
      if (e.kind === "reaction" && /adds? (\d+) to (?:its|their|the \w+'s) AC/i.test(t)) { put({ id: "parry", name: nm, cost: "reaction", special: "parry", bonus: +t.match(/adds? (\d+) to/i)[1] }); continue; }
      const cost = e.kind === "legendary" ? { cost: "legendary", legend: e.cost } : { cost: e.kind };
      const spells = Object.keys(SPELLS).filter(n => new RegExp("\\bcasts? [^.]*\\b" + n + "\\b", "i").test(t));
      for (const n of spells) for (const a of makeSpell(n, Object.assign({}, ctx, e.usage && e.usage.times ? { per: e.usage.times } : { atWill: 1 }))) if (a.cost === "reaction" ? e.kind === "reaction" : e.kind !== "reaction" && !/-again$/.test(a.id)) { Object.assign(a, a.cost === "reaction" ? {} : cost, { id: e.kind.slice(0, 3) + "-" + a.id }); if (a.cost === "reaction") s.abilities = s.abilities.filter(b => b.special !== a.special); put(a); done = true; }
      const at = !done && t.match(new RegExp("makes? (?:" + COUNT + "|an?) ([A-Z][\\w' ]*?) attacks?")), from = at ? at[1].split(" or ") : /makes? (?:one|a) (?:melee |weapon )?attack|^(?:The [\w' ]+ )?(?:uses|makes) /i.test(t) ? [((t.match(/(?:uses|with) (?:its |an? )?([A-Z][\w' ]+)/) || [])[1] || "")] : [];
      for (const n of from) { const a = n && s.abilities.find(x => !x.multi && x.cost === "action" && x.spell == null && x.name.toLowerCase() === n.trim().toLowerCase()); if (a && e.kind !== "reaction") { const c = Object.assign(copy(a), cost, { id: e.kind.slice(0, 3) + "-" + a.id }); if (cost.cost === "legendary") s.traits.legendary = 3; put(c); done = true; } }
      if (done && cost.cost === "legendary") s.traits.legendary = 3;
      if (!done && !HARMLESS.test(k)) s.notes.push(e.name);
    }
    for (const e of multi) {
      const acts = s.abilities.filter(a => a.cost === "action" && a.spell == null && !a.multi && a.attack != null), sets = newMulti(e.desc, acts);
      if (!sets.length) s.notes.push("Multiattack");
      if (/If (?:both|two|one)\b[^.]*\bhit\b/i.test(e.desc)) s.notes.push("Extra effect when several attacks hit");
      sets.forEach((set, i) => { put({ id: "multiattack" + (i ? "-" + (i + 1) : ""), name: "Multiattack", cost: "action", multi: set }); const far = set.map(id => id + "-thrown"); if (far.every(id => s.abilities.some(a => a.id === id))) put({ id: "multiattack-thrown" + (i || ""), name: "Multiattack (thrown)", cost: "action", multi: far }); });
      // "... and uses X" comes free with the attacks.
      for (const m of e.desc.replace(/(?:It|The \w+) can replace[\s\S]*$/i, "").matchAll(/(?:uses|can use) (?:its |either )?([A-Z][^.,]*)/g)) for (const n of m[1].split(/ or | and |,/)) { const a = s.abilities.find(x => x.save && x.cost === "action" && x.spell == null && x.name.toLowerCase() === n.trim().toLowerCase()); if (a) a.cost = "bonus"; }
    }
    s.id += new24 ? "-2024" : "-bf"; s.src = new24 ? "2024" : "bf"; s.notes = [...new Set(s.notes)];
    return s;
  }
  function spellCtx(s, d) {
    const st = STAT[((d.match(/(?:ability is|using) (Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma)/i) || [])[1] || "charisma").toLowerCase()], mod = Math.floor((s.abil[st] - 10) / 2);
    const dc = +(d.match(/save DC (\d+)/i) || [0, 8 + s.prof + mod])[1];
    return { dc, atk: +(d.match(/([+-]\d+) to hit/) || [0, dc - 8])[1], mod, level: Math.max(1, Math.floor(s.cr || 1)), evil: true };
  }

  /* Pasted text: the layout used in the free rules, for monsters and for simple character sheets. */
  function fromText(text) {
    const problems = [];
    const lines = text.replace(/\r/g, "").replace(/[−–—]/g, "-").replace(/[*_#>|]+/g, " ").split("\n").map(l => l.trim()).filter(Boolean);
    if (!lines.length) return { sheet: null, problems: ["Paste a sheet first."] };
    const all = lines.join("\n"), one = re => (all.match(re) || [])[1];
    const kindLine = all.match(/\b(Tiny|Small|Medium|Large|Huge|Gargantuan)\b(?: or \w+)?\s+(swarm of \w+ \w+|\w+)/i);
    if (!kindLine) problems.push("No size found, so Medium was used.");
    const ab = {}, saves = {};
    const row = all.match(/STR\s+DEX\s+CON\s+INT\s+WIS\s+CHA\s+((?:\d+\s*(?:\([+-]?\d+\))?\s*){6})/i);
    if (row) row[1].replace(/\([^)]*\)/g, " ").trim().split(/\s+/).slice(0, 6).forEach((v, i) => ab[Engine.ABIL[i]] = +v);
    else for (const [k, v] of Object.entries(STAT)) { const m = all.match(new RegExp("\\b(?:" + v + "|" + k + ")\\b[:\\s]+(\\d+)", "i")); if (m) ab[v] = +m[1]; }
    for (const k of Engine.ABIL) if (!ab[k]) { ab[k] = 10; problems.push("No " + k.toUpperCase() + " score found, so 10 was used."); }
    const sv = one(/^Saving Throws?:?\s+(.+)$/im) || "";
    for (const m of sv.matchAll(/(Str|Dex|Con|Int|Wis|Cha)\w*\s*([+-]\d+)/gi)) saves[m[1].toLowerCase()] = +m[2];
    const ac = +one(/^(?:Armor Class|AC)[:\s]+(\d+)/im), hp = +one(/^(?:Hit Points|HP)[:\s]+(\d+)/im);
    if (!ac) problems.push("No Armor Class line found."); if (!hp) problems.push("No Hit Points line found.");
    const sp = one(/^Speed[:\s]+(.+)$/im) || "30 ft.", se = one(/^Senses[:\s]+(.+)$/im) || "", level = +one(/\bLevel[:\s]+(\d+)/i) || 0;
    const cr = one(/^(?:Challenge|CR)(?: Rating)?[:\s]+([\d/]+)/im);
    const entries = [];
    let kind = "trait", from = -1;
    const START = /^(Senses|Languages|Challenge|CR|Skills|Damage|Condition|Saving|Proficiency|Speed|Level|STR|Immunities|Resistances|Vulnerabilities|Gear)\b/i;
    lines.forEach((l, i) => { if (START.test(l)) from = i; });
    for (const l of lines.slice(from + 1)) {
      if (/^(Legendary Actions?)$/i.test(l)) { kind = "legendary"; continue; }
      if (/^Bonus Actions?$/i.test(l)) { kind = "bonus"; continue; }
      if (/^Reactions?$/i.test(l)) { kind = "reaction"; continue; }
      if (/^Actions?$/i.test(l)) { kind = "action"; continue; }
      if (/^Traits?$/i.test(l)) { kind = "trait"; continue; }
      const m = l.match(/^([A-Z][\w'’/,-]*(?:\s+(?:of|the|and|with|in|[A-Z][\w'’/-]*))*(?:\s*\([^)]*\))?)[.:]\s+(.+)$/);
      if (m && m[1].length < 60 && !/^(Hit|Cantrips|At Will)\b/i.test(m[1])) entries.push({ kind, name: m[1], desc: m[2] });
      else if (entries.length) entries[entries.length - 1].desc += "\n" + l;
    }
    for (const e of entries) e.desc = tidy(e.desc);
    if (!entries.length) problems.push("No attacks or abilities were found.");
    const grabLine = re => (one(re) || "").split(";");
    const raw = {
      name: lines[0].slice(0, 60), kind: level && !cr ? "pc" : "monster", size: kindLine ? kindLine[1].toLowerCase() : "medium", type: kindLine ? (/swarm/i.test(kindLine[2]) ? "swarm" : kindLine[2].toLowerCase()) : "humanoid",
      ac: ac || 10, hp: hp || 1, speed: parseInt(sp) || 0, fly: +(sp.match(/fly (\d+)/i) || [0, 0])[1], swim: +(sp.match(/swim (\d+)/i) || [0, 0])[1], abil: ab, saves, cr: cr ? crNum(cr) : undefined, prof: cr ? 2 + Math.floor(Math.max(0, crNum(cr) - 1) / 4) : 2 + Math.floor((Math.max(1, level) - 1) / 4),
      res: defences(grabLine(/^(?:Damage )?Resistances?[:\s]+(.+)$/im)), imm: defences(grabLine(/^(?:Damage )?Immunities[:\s]+(.+)$/im)), vuln: defences(grabLine(/^(?:Damage )?Vulnerabilit(?:y|ies)[:\s]+(.+)$/im)),
      ci: CONDS.filter(c => new RegExp(c, "i").test((one(/^Condition Immunities[:\s]+(.+)$/im) || "") + (one(/^Immunities[:\s]+(.+)$/im) || ""))),
      dark: +(se.match(/(?:darkvision|truesight) (\d+)/i) || [0, 0])[1], blind: +(se.match(/(?:blindsight|truesight) (\d+)/i) || [0, 0])[1], passive: +(se.match(/passive perception (\d+)/i) || [])[1] || undefined, stealth: +(String(text || "").match(/stealth \+(\d+)/i) || [])[1] || undefined, metal: /mail|plate|splint/i.test(one(/^(?:Armor Class|AC)[:\s]+(.+)$/im) || ""), entries
    };
    const xp = all.match(/([\d,]+)\s*XP/i);
    if (xp) raw.xp = +xp[1].replace(/,/g, "");
    const s = interpret(raw);
    if (level) s.level = level;
    // A bare "Spells:" line on a character sheet, with the DC and attack bonus given separately.
    problems.push(...Engine.checkSheet(s));
    return { sheet: s, problems };
  }
  return { fromOpen5e, tidy, condIn, fromApi, fromText, readAction, damageIn, slug, crNum };
})();
