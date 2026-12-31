/* Between the JavaScript app and the Rust engine.
   encode() turns a prepared setup into a flat list of numbers, or says why the Rust engine cannot run it yet.
   Nothing is ever dropped silently: a sheet with a field this file does not know is refused.
   The order of the numbers is the order rust/src/setup.rs reads them in.
   A factory, like the engine, so that the Web Workers can have their own. */
function RustBridgeFactory(Engine) {
  "use strict";
  const TYPES = ["bludgeoning", "piercing", "slashing", "acid", "cold", "fire", "force", "lightning", "necrotic", "poison", "psychic", "radiant", "thunder", "nonmagical", "all"];
  const CONDS = ["blinded", "charmed", "grappled", "incapacitated", "paralyzed", "petrified", "poisoned", "prone", "restrained", "stunned", "unconscious", "frightened", "invisible", "fleeing", "stuck", "halted", "banished"];
  const STATS = ["str", "dex", "con", "int", "wis", "cha"];
  const EVENTS = ["round", "turn", "move", "hit", "miss", "dmg", "dead", "cond", "heal", "buff", "lost", "dash", "end", "cast", "save", "down", "death", "conc", "zone", "blink", "form", "spawn", "gone", "door"];
  const RANK = { tiny: 0, small: 1, medium: 2, large: 3, huge: 4, gargantuan: 5 };
  const WHEN = ["hit", "swap", "ward", "soak", "guard", "brace", "rebuke", "slip", "avenge", "missed", "breaker", "enter", "counterspell"];
  const SPECIAL = ["", "sleep", "counterspell", "shield", "parry", "cut", "dispel", "reroll", "fade"], SHAPES = ["sphere", "cube", "cone", "line", "wall", "aura"], UNTIL = ["srcStart", "stand", "tgtEnd", "hurt", "aura"];
  // Fields the Rust engine understands, then fields that never change how a fight plays out.
  const ABILITY = ("cost attack weapon melee range long dmg multi magical finesse avg covered parts ranges rider vsGrappled advDmg critDmg charge use passive side spell slot grows daily innate conc follow notSelf needs count targets alt combo " +
    "save status heal up area zone grants special pool destroy eager lifesteal corrode halfAt held teleport leave cure when die bonus any ally far self near only half take dire types counter mod summon shape legend push darts noCover once step stepFeet stepSafe after dash raise slay mine sure id name text desc note src tag plus ammo thrown versatile grown mastery item critStatus onDash crowd").split(" ");
  const STATUS = "name conds mods rounds until saveEnds saveHurt saveStat dc endOnDmg shrug wake escape dot once bound temp tempTurn worsen cap maxSize maxHp only not charm aura crash deft frail images text".split(" ");
  const MODS = "atk atkDice saves dexSave saveDice ac speed advAtk disAtk advAgainst disAgainst saveAdv dmg dmgType meleeOnly resist mark hasteAct oneAttack noReact noCast noHeal".split(" ");
  const ZONE = "name any late difficult obscure burns ground step startOnly noCast follow immuneOnSave half radius steer drift left pool solid save dmg status ally look text".split(" ");
  const FLAGS = "packTactics flyby nimble reckless undeadFort relentless magicRes sunlight lucky warCaster dangerSense evasion courage uncanny elusive strokeOfLuck retaliation multiDefense smite quicken pin cleave greatWeapon savage heavySwing longShot prowess noCrit closeShot keenEye bountiful mageSlayer shieldWall mobile crusher piercer watchful athlete skulker squirm hellfire orcFury charmed dogged grip".split(" ");
  const COUNTS = "extraReact extraAct init initAdv surge critRange brutal indomitable second saveAura survivor stunStrike killTemp plate legendary legRes inspire".split(" ");
  const TRAITS = FLAGS.concat(COUNTS, "cunning aggressive saveAdv saveStatAdv regen sneak martialAdv improvedSmite hitDie deflect divineStrike retaliate stoneEndurance deathBurst alert magicWeapons pierce fort durable".split(" "));   // alert only matters for surprise, durable only between fights; magicWeapons is already part of the attacks
  // A build older than OLDEST plays by older rules, so it is not used at all and JavaScript takes over. Format 5 added walls of stone, and values Power Word Kill as a kill. Format 6 counts poison and the like when it judges several attacks at once. Format 7 added the feats. "refill" matters between fights, never during one.
  const FORMAT = 7, NEWER = ["hurtOnly", "kiDash", "wideAura", "relentlessRage", "aim", "devotion"], LATER = NEWER.concat("ownLuck", "hurl", "frenzy", "absorb", "foeSlayer", "refill"); const OLDEST = 7; let format = FORMAT;
  class Refused extends Error {}
  const no = why => { throw new Refused(why); };
  const known = (o, list, what, also) => { for (const k in o) if (o[k] != null && o[k] !== false && !list.includes(k) && k !== also) no(what + " uses " + k); };
  const yes = v => v ? 1 : 0;

  const typeOf = t => { const i = TYPES.indexOf(t); if (i < 0 || i > 12) no("damage type " + t); return i; };
  const typeMask = l => l.reduce((m, t) => m | (TYPES.includes(t) ? 1 << TYPES.indexOf(t) : 0), 0);
  const condMask = (l, strict) => l.reduce((m, c) => { const i = CONDS.indexOf(c); if (i < 0) { if (strict) no("the condition " + c); return m; } return m | 1 << i; }, 0);
  const statMask = l => l.reduce((m, s) => m | 1 << STATS.indexOf(s), 0);

  /* One setup being written down. Names become numbers as they turn up. */
  function Writer() {
    const out = [8], extra = new Map(), queue = [], keys = new Map(["Prone", "Reckless", "Dodging", "Hidden", "Shield", "Stunned", "Rage", "Hurled away", "Lethargic", "Taking Aim", "Hellfire"].map((k, i) => [k, i])), pools = new Map([["ki", 10], ["sorcery", 11]]), kinds = new Map();
    const id = (map, k, base) => { if (!map.has(k)) map.set(k, base + map.size); return map.get(k); };
    const key = n => id(keys, n, 0), pool = p => /^slot\d$/.test(p) ? +p[4] : id(pools, p, 10), kind = t => { const i = id(kinds, t, 0); if (i > 29) no("too many kinds of creature"); return i; };
    let own = 0;                                                              // how many sheets are fighting from the start; the others come after them
    /* The number of a sheet that turns up during the fight. A beast shape shares its limited uses with whoever wears it. */
    const later = (s, used) => { if (!extra.has(s)) { extra.set(s, own + extra.size); queue.push([s, used]); } return extra.get(s); };
    const put = (...v) => { for (const x of v) out.push(x); };
    const picky = [], present = new Set();   // extra damage against some types only: the Rust engine leaves it out, so nobody of those types may be here
    const dice = s => { const d = Engine.dice(s); if (d.terms.length > 1) no("the dice " + s); const t = d.terms[0] || [0, 1]; put(t[0], t[1], d.flat); };
    const maybe = (v, f) => { put(v != null && v !== false ? 1 : 0); if (v != null && v !== false) f(v); };
    const dmg = d => { dice(d[0]); put(typeOf(d[1])); };
    const list = (l, f) => { l = l || []; put(l.length); l.forEach(f); };
    const ends = (v, at) => !v ? 0 : typeof v === "string" ? STATS.includes(v) ? 2 + STATS.indexOf(v) : no(at + " has an unknown save") : 1;

    function mods(m, at) {
      known(m, MODS, at);
      put(m.atk || 0); maybe(m.atkDice, dice); put(m.saves || 0, m.dexSave || 0); maybe(m.saveDice, dice);
      put(m.ac || 0, m.speed == null ? -1 : m.speed, m.advAtk ? m.advAtk === "melee" ? 1 : 2 : 0, yes(m.disAtk), yes(m.advAgainst), yes(m.disAgainst), statMask(m.saveAdv || []));
      maybe(m.dmg, dice); put(m.dmgType ? typeOf(m.dmgType) : 99, yes(m.meleeOnly), typeMask(m.resist || [])); maybe(m.mark, dice);
      put(yes(m.hasteAct), yes(m.oneAttack), yes(m.noReact), yes(m.noCast), yes(m.noHeal));
    }
    function status(s, at) {
      known(s, STATUS, at + " " + s.name);
      const u = UNTIL.indexOf(s.until || "srcStart"); if (u < 0) no(at + " lasts until " + s.until);
      put(key(s.name), condMask(s.conds || [], true)); mods(s.mods || {}, at + " " + s.name);
      put(s.rounds || 0, s.until ? 1 : 0, u, ends(s.saveEnds, at), ends(s.saveHurt, at), s.saveStat ? STATS.indexOf(s.saveStat) : -1, s.dc || 0, yes(s.endOnDmg), yes(s.shrug), yes(s.wake), s.escape || 0);
      maybe(s.dot, dmg); put(yes(s.once), yes(s.bound)); maybe(s.temp, dice); put(s.tempTurn || 0); maybe(s.worsen, w => status(w, at));
      put(s.cap || 0, s.maxSize ? RANK[s.maxSize] : 9, s.maxHp || 0, yes(s.only), (s.only || []).reduce((m, t) => m | 1 << kind(t), 0), (s.not || []).reduce((m, t) => m | 1 << kind(t), 0), yes(s.charm), yes(s.aura), yes(s.crash), yes(Engine.byStrength(s)), yes(s.frail), s.images || 0);
    }
    const saving = s => { put(STATS.indexOf(s.stat), s.dc, yes(s.half)); };
    function zone(z, name, at) {
      known(z, ZONE, at + " area");
      put(key(z.name || name), ...["any", "late", "difficult", "obscure", "burns", "ground", "step", "startOnly", "noCast", "follow", "immuneOnSave", "half"].map(k => yes(z[k])), z.radius || 0, z.steer || 0, z.drift || 0, z.left == null ? 10 : z.left, z.pool || 0, z.solid || 0);
      maybe(z.save, saving); put(yes(z.dmg)); list(z.dmg, dmg); maybe(z.status, s => status(s, at));
      maybe(z.ally, s => status(Object.assign({ until: "aura", aura: 1, rounds: 999 }, s, { name: z.name || name }), at));
    }
    function rider(r, at) {
      known(r, ["save", "dmg", "half", "status", "not", "text"], at + " rider");
      maybe(r.save, saving); put(yes(r.dmg)); list(r.dmg, dmg); put(yes(r.half)); maybe(r.status, s => status(s, at)); put((r.not || []).reduce((m, t) => m | 1 << kind(t), 0));
    }
    function area(a, at) { known(a, ["shape", "size", "self", "selective", "max", "width"], at + " area"); const k = SHAPES.indexOf(a.shape); if (k < 0) no(at + " has a " + a.shape + " area"); put(k, a.size, yes(a.self), yes(a.selective), a.max || 0, a.width || 5); }
    function ability(sh, a, used) {
      const at = sh.name + ": " + a.name, cost = ["action", "bonus", "reaction", "legendary"].indexOf(a.cost), side = [undefined, "ally", "self"].indexOf(a.side), special = SPECIAL.indexOf(a.special || "");
      if (cost < 0) no(at + " is a " + a.cost); if (a.dash && a.cost !== "legendary") no(at + " is a dash"); if (a.zone && (a.zone.cage || a.zone.solid > 2)) no(at + " uses walls of force");
      if (a.shape && a.side === "ally") no(at + " changes a friend's shape");
      if (a.vs) picky.push([a.vs[0], at]);
      known(a, ABILITY, at, "vs"); if (side < 0) no(at + " is for " + a.side); if (special < 0) no(at + " uses " + a.special);
      put(cost, yes(a.multi), yes(a.attack != null), a.attack || 0, yes(a.weapon), yes(a.melee), yes(a.covered), yes(a.passive), side, a.spell == null ? -1 : a.spell, a.slot || 0, yes(a.grows), yes(a.daily), a.range, a.long || 0, a.avg,
        yes(a.magical), yes(a.finesse), yes(a.vsGrappled), yes(a.innate), yes(a.conc), yes(a.follow), yes(a.notSelf), a.needs ? key(a.needs) : -1, key(a.name));
      const u = a.use; if (u) known(u, ["recharge", "res", "n", "per", "group", "short"], at + " use");
      put(...(!u ? [0, 0, 0] : u.recharge ? [1, id(used, "again " + a.id, 0), u.recharge] : u.res ? [2, pool(u.res), u.n || 1] : u.per ? [3, id(used, u.group || a.id, 0), u.per] : no(at + " has odd limits")));
      put(a.count || 1, a.targets || 1, yes(a.dmg)); list(a.dmg, dmg); list(a.multi && a.parts, p => put(sh.abilities.indexOf(p))); list(a.ranges || [a.range], r => put(r)); put(a.alt ? sh.abilities.findIndex(q => q.id === a.alt) : -1);
      maybe(a.advDmg, dmg); maybe(a.critDmg, dmg); maybe(a.charge, c => { known(c, ["dmg", "dc"], at + " charge"); dice(c.dmg); put(c.dc); }); maybe(a.rider, r => rider(r, at)); maybe(a.combo, r => rider(r, at));
      maybe(a.save, saving); maybe(a.status, s => status(s, at)); maybe(a.heal, dice);
      const up = a.up || {}; known(up, ["dmg", "heal", "zone", "targets", "count"], at + " slots"); maybe(up.dmg, dice); maybe(up.heal, dice); maybe(up.zone, dice); put(up.targets || 0, up.count || 0);
      maybe(a.area, r => area(r, at)); maybe(a.zone, z => zone(z, a.name, at)); maybe(a.grants, s => status(s, at)); put(special); maybe(a.pool, dice);
      put(a.destroy == null ? -1 : a.destroy, a.eager || 0, a.lifesteal || 0, yes(a.corrode), yes(a.halfAt), a.held || 0, a.teleport || 0); maybe(a.leave, l => { put(l.radius); list(l.dmg, dmg); }); put(condMask(a.cure || [], false));
      maybe(a.die, dice); put(a.bonus || 0, ...["any", "ally", "far", "self"].map(k => yes(a[k])), a.near || 0, ...["only", "half", "take", "dire"].map(k => yes(a[k])), a.types ? typeMask(a.types) : typeMask(["acid", "cold", "fire", "lightning", "thunder"]), yes(a.counter), a.mod || 0);
      put(a.legend || 1, yes(a.once), a.step || 0, a.stepFeet || 0, yes(a.stepSafe), a.after || 0, a.dash || 0, a.push || 0, a.darts || 0, yes(a.noCover), yes(a.raise), a.slay || 0, yes(a.mine), yes(a.sure), yes(a.onDash), yes(a.crowd), yes(a.item)); maybe(a.critStatus, s => status(s, at));
      if (a.shape) { known(a.shape, ["pick", "magic", "list"], at + " shape"); if (!a.shape.list) no(at + " has no shapes to take"); }
      list(a.shape ? a.shape.list : [], f => put(later(f, used)));
      maybe(a.summon, m => { known(m, ["pick", "range", "rounds", "corpse", "max", "sheets", "list"], at + " summon"); if (!m.list) no(at + " has nobody to call");
        put(m.range, m.rounds || 10, m.max || 0, yes(m.corpse), (m.corpse || []).reduce((q, t) => q | 1 << kind(t), 0)); list(m.list, l => put(later(l[0], new Map()), l[1], l[2] || 0)); });
    }
    function sheet(s, used) {
      for (const k of ["startHp", "phase", "role", "lair"]) if (s[k]) no(s.name + " uses " + k);
      known(s.traits, TRAITS.concat(LATER), s.name); present.add(s.type);
      const T = s.traits, spell = f => yes(s.abilities.some(f)); used = used || new Map();
      put(s.n, s.rank, yes(s.kind === "pc"), s.ac, s.hp, s.temp || 0, s.speed, s.fly || 0, s.reach, s.threat, yes(s.ranged), yes(s.canShoot), yes(s.ranged || s.abilities.some(a => a.heal || a.spell > 0)), yes(s.hasArea), yes(s.metal), yes(s.rusts), yes(s.blinks), s.oneHit, s.attacks,
        spell(a => a.multi), spell(a => a.spell > 0), spell(a => a.spell != null && a.cost !== "reaction"), s.cr == null ? -1 : s.cr, kind(s.type), yes(s.type === "undead"), yes(s.type === "fiend"), yes(s.type === "construct"), s.abil.int, s.mods.str, s.mods.dex, s.prof || 2,
        s.stealth != null ? s.stealth : s.mods.dex + (s.prof || 2) * 2, s.passive || 10 + s.mods.wis, ...STATS.map(k => s.sv[k]), s.dark || 0, s.blind || 0, typeMask(s.res), typeMask(s.imm), typeMask(s.vuln), condMask(s.ci) | (s.ci.includes("frightened") ? 1 << 13 : 0));
      put(yes(T.cunning || T.aggressive), ...FLAGS.map(k => yes(T[k])), ...COUNTS.map(k => T[k] === true ? 1 : T[k] || 0), condMask(T.saveAdv || []), statMask(T.saveStatAdv || []), T.regen ? T.regen.n : 0, T.regen ? typeMask(T.regen.stop) : 0);
      put(...NEWER.map(k => yes(T[k]))); put(T.frenzy || 0, T.absorb ? TYPES.indexOf(T.absorb) : -1); maybe(T.ownLuck, dice); maybe(T.hurl, d => { put(key("Hurl Through Hell")); dice(d); });
      maybe(T.foeSlayer, f => put(f.n, f.types.reduce((q, t) => q | 1 << kind(t), 0))); put(typeMask(T.pierce || [])); maybe(T.fort, f => { dice(f[0]); put(f[1]); });
      for (const k of ["sneak", "martialAdv", "improvedSmite", "hitDie", "deflect"]) maybe(T[k], dice);
      maybe(T.divineStrike, dmg); maybe(T.retaliate, dmg); maybe(T.stoneEndurance, g => { dice(g[0]); put(g[1]); });
      maybe(T.deathBurst, b => { put(b.radius, key("Death Burst")); list(b.dmg, dmg); saving(Object.assign({}, b.save, { half: b.half })); maybe(b.status, x => status(x, s.name)); });
      list(Object.keys(s.pools), k => put(pool(k), s.pools[k]));
      list(s.abilities, a => ability(s, a, used)); put(used.size); list(s.oas, a => put(s.abilities.indexOf(a))); list(s.slips, a => put(s.abilities.indexOf(a)));
      for (const k in s.rx) if (!WHEN.includes(k)) no(s.name + " reacts to " + k);
      for (const k of WHEN) list(s.rx[k], a => put(s.abilities.indexOf(a)));
      list(s.always, x => status(x, s.name)); list(s.innate, z => zone(Object.assign({ left: 999, follow: 1 }, z), "", s.name));
    }
    /* Everyone who fights from the start, then every sheet they can bring in: 1 before each, 0 at the end. */
    function sides(l) { own = l[0].length + l[1].length; for (const side of l) { put(side.length); for (const s of side) sheet(s); } for (let i = 0; i < queue.length; i++) { put(1); sheet(...queue[i]); } put(0);
      for (const [types, at] of picky) if ([...present].some(t => types.some(k => t.startsWith(k)))) no(at + " is stronger against somebody here"); }
    /* The words behind the numbers, for reading results back: abilities, areas and effects by key, and sheets by number. */
    const names = l => ({ keys: [...keys.keys()], sheets: l.flat().concat([...extra.keys()]).map(s => s.name) });
    return { out, put, dice, sides, names };
  }
  function encode(P) {
    try {
      if (format < OLDEST) no("the Rust engine still plays by older rules");
      const M = P.map, w = Writer(), { put } = w;
      if (M.wet) no("the map has deep water"); if (M.doors.length) no("the map has doors");
      if (P.goal) no("the fight has a goal"); if (P.surprise) no("a side is surprised"); if (P.gap) no("a custom starting distance"); if (P.spots && P.spots.some(s => s && s.some(Boolean))) no("hand-placed creatures");
      if (P.policy && P.policy.some(p => p !== "all")) no("saving resources for later");
      if (P.start && P.start.some(s => (s || []).some(l => l && l.length))) no("starting buffs"); if (P.rules && Object.values(P.rules).some(Boolean)) no("house rules"); if (P.ablate && P.ablate.some(a => Object.keys(a || {}).length)) no("a switched-off kind of ability");
      put(M.w, M.h, M.light === "dark" ? 1 : M.light === "sun" ? 2 : 0); w.dice(M.hazard[0]); put(typeOf(M.hazard[1]), ...M.g, P.maxRounds == null ? 25 : P.maxRounds);
      for (const t of [0, 1]) {
        const p = (P.plan || [])[t] || "clever", o = typeof p === "string" ? Engine.PLANS[p] || Engine.PLANS.clever : p;
        put(o.focus == null ? 0 : 1, ...["focus", "guard", "far", "spread", "prey", "big", "shy", "cover", "hide", "swap", "wound", "kill", "rush"].map(k => o[k] || 0));
        put(...(o.think ? [1, o.think.moves, o.think.rounds, o.think.floor, o.think.sure] : [0]));
      }
      w.sides(P.sides);
      const bad = w.out.findIndex(v => typeof v !== "number" || !isFinite(v)); if (bad >= 0) no("a value that is not a number (" + w.out[bad] + " at " + bad + ")");
      return { data: Float64Array.from(w.out), names: w.names(P.sides) };
    } catch (e) { if (e instanceof Refused) return { why: e.message }; throw e; }
  }

  /* A recorded JavaScript fight as whole numbers: every event in order, and everyone it changed. */
  function trace(f) {
    const t = [];
    for (const e of f.log.events) {
      if (e.soft) continue;                       // words for the reader only: the Rust engine does not note these
      const k = EVENTS.indexOf(e.k); if (k < 0) throw new Error("Unexpected event " + e.k);
      t.push(k, e.u, e.tg == null ? -1 : e.tg, e.d || 0, e.cells ? e.cells.length : 0, e.path ? e.path.length : 0, ...(e.path || []));
      const ids = Object.keys(e.s); t.push(ids.length);
      for (const i of ids) { const a = e.s[i]; t.push(+i, a[0], a[1], a[2], a[3], a[4].length, a[5]); }
    }
    return t;
  }
  /* The end of a fight, in the order the Rust engine reports it. */
  const totals = f => [f.winner, f.rounds, ...f.units.flatMap(u => [u.hp, u.dead ? 1 : 0, u.down ? 1 : 0, u.S.downs, ...["dmg", "taken", "over", "resisted", "kills", "crits", "turns", "lost", "heal"].map(k => u.S[k])])];
  function hash(list, h) { h = h || 2166136261; for (const v of list) h = Math.imul(h ^ v, 16777619); return h >>> 0; }

  /* Turns one fight's numbers back into what Engine.fight returns, starting at `at`. Only `slots`, `did` and `called` are left out: nothing outside the tests reads them. */
  function decode(v, at, seed, names, who) {
    const next = () => v[at++], winner = next(), rounds = next(), curve = [];
    for (let k = next(); k > 0; k--) curve.push([next(), next()]);
    const units = who.map(w => {
      const hp = next(), down = !!next(), dead = !!next(), left = next(), S = { dmg: next(), assist: next(), prevented: next(), control: next(), heal: next(), taken: next(), over: next(), resisted: next(), types: {}, kills: next(), downs: next(), aoeCasts: next(), aoeHits: next(), turns: next(), lost: next(), crits: next(), by: {} };
      for (let k = next(); k > 0; k--) { const t = TYPES[next()]; S.types[t] = next(); }
      for (let k = next(); k > 0; k--) {
        const kid = next(), sheet = next(), key = next(), touch = key >= 65536, called = names.sheets[sheet];
        const a = touch ? "touching " + (kid < 0 ? w.name : called + " (summoned " + (kid - who.length + 1) + ")") : names.keys[key] || "Other", n = kid < 0 ? a : called + ": " + a, b = S.by[n] = S.by[n] || { uses: 0, dmg: 0, hits: 0 };
        b.uses += next(); b.dmg += next(); b.hits += next();
      }
      return { team: w.team, name: w.name, id: w.id, hp, max: w.max, down, dead, fled: false, S, left, had: w.had };
    });
    return [{ seed, winner, rounds, curve, ask: null, units, log: null }, at];
  }
  let loaded = null;
  /* A prepared setup the Rust engine can fight, or null when it has to stay in JavaScript.
     fights(from, n) gives the same list as calling Engine.fight for each seed, or null if somebody has no room. */
  function plan(rust, P) {
    const e = encode(P); if (!e.data) return null;
    const me = {}; let who; try { who = Engine.fight(Object.assign({}, P, { maxRounds: 0 }), 1).units; } catch (err) { return null; }   // no room: JavaScript says so in words
    const load = () => loaded === me || (loaded = rust.load(e.data) ? me : null) === me;
    if (!load()) return null;
    me.fights = (from, n) => {
      const v = load() && rust.batch(from, n); if (!v) return null;
      const out = []; for (let i = 0, at = 0, f; i < n; i++) { [f, at] = decode(v, at, from + i, e.names, who); out.push(f); }
      return out;
    };
    return me;
  }

  /* The WebAssembly build. */
  function start(bytes) {
    loaded = null;
    const x = new WebAssembly.Instance(new WebAssembly.Module(bytes), {}).exports, ints = (p, n) => new Int32Array(x.memory.buffer, p, n);
    format = x.format ? x.format() : 1;
    return {
      load(data) { const at = x.room(data.length); new Float64Array(x.memory.buffer, at, data.length).set(data);   // room() first: it can move the memory
        return x.load(data.length) === 1; },
      /* Fights with seeds from..from+n-1 and returns the last one's totals. */
      fights(from, n) { const k = x.fights(from, n); return k ? Array.from(ints(x.totals(), k)) : null; },
      wins(t) { return x.wins(t); },
      /* Everything about n fights, one after another, or null when one cannot be set up. Read it before the next call. */
      batch(from, n) { const k = x.batch(from, n); return k ? new Float64Array(x.memory.buffer, x.report_at(), k) : null; },
      trace(seed) { const k = x.trace(seed); return k ? { trace: Array.from(ints(x.trace_at(), k)), totals: Array.from(ints(x.totals(), x.totals_len())) } : null; }
    };
  }
  return { encode, trace, totals, hash, start, plan, EVENTS };
}
const RustBridge = RustBridgeFactory(Engine);
