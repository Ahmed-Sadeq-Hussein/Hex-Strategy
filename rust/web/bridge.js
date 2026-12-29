/* Between the JavaScript app and the Rust engine.
   encode() turns a prepared setup into a flat list of numbers, or says why stage 1 cannot run it.
   Nothing is ever dropped silently: a sheet with a field this file does not know is refused. */
const RustBridge = (() => {
  "use strict";
  const TYPES = ["bludgeoning", "piercing", "slashing", "acid", "cold", "fire", "force", "lightning", "necrotic", "poison", "psychic", "radiant", "thunder", "nonmagical"];
  const CONDS = ["blinded", "charmed", "grappled", "incapacitated", "paralyzed", "petrified", "poisoned", "prone", "restrained", "stunned", "unconscious"];
  const STATS = ["str", "dex", "con", "int", "wis", "cha"];
  const EVENTS = ["round", "turn", "move", "hit", "miss", "dmg", "dead", "cond", "heal", "buff", "lost", "dash", "end"];
  const RANK = { tiny: 0, small: 1, medium: 2, large: 3, huge: 4, gargantuan: 5 };
  // What stage 1 understands. "Harmless" fields never change how a weapon fight plays out.
  const AB_USED = "id name cost attack weapon melee range long dmg multi magical finesse avg covered parts ranges rider vsGrappled advDmg charge use".split(" "), AB_HARMLESS = "text desc note src up grows daily tag".split(" ");
  const TRAITS = "packTactics flyby nimble cunning aggressive reckless sneak martialAdv undeadFort relentless regen magicRes saveAdv extraReact sunlight evasion".split(" ");   // evasion only matters against areas
  const ST = "name conds until rounds saveEnds escape bound maxSize".split(" "), RIDER = ["save", "dmg", "half", "status"];
  const no = why => { throw new Refused(why); };
  class Refused extends Error {}
  const known = (o, list, what) => { for (const k in o) if (o[k] != null && o[k] !== false && !list.includes(k)) no(what + " uses " + k); };

  function dice(out, s) { const d = Engine.dice(s); if (d.terms.length > 1 || d.terms.some(t => t[0] < 0)) no("the dice " + s); out.push(d.terms[0] ? d.terms[0][0] : 0, d.terms[0] ? d.terms[0][1] : 1, d.flat); }
  const typeOf = t => { const i = TYPES.indexOf(t); if (i < 0) no("damage type " + t); return i; };
  const typeMask = l => l.reduce((m, t) => m | (TYPES.includes(t) ? 1 << TYPES.indexOf(t) : 0), 0);
  const condMask = (l, strict) => l.reduce((m, c) => { const i = CONDS.indexOf(c); if (i < 0) { if (strict) no("the condition " + c); return m; } return m | 1 << i; }, 0);
  const parts = (out, list) => { out.push(list.length); for (const [s, ty] of list) { dice(out, s); out.push(typeOf(ty)); } };
  const keys = {};
  const keyOf = n => n === "Prone" ? 0 : n === "Reckless" ? 1 : n === "Dodging" ? 2 : n === "Hidden" ? 3 : keys[n] || (keys[n] = 4 + Object.keys(keys).length);

  function ability(out, sh, a) {
    const at = sh.name + ": " + a.name;
    known(a, AB_USED.concat(AB_HARMLESS), at);
    if (a.cost !== "action") no(at + " is a " + a.cost);
    if (!a.multi && a.attack == null) no(at + " is not a weapon attack");
    if (Object.keys(a.up || {}).length) no(at + " has slots");
    if (a.use && !(a.use.recharge && Object.keys(a.use).length === 1)) no(at + " has limited uses");
    out.push(a.multi ? 1 : 0, a.attack || 0, a.weapon ? 1 : 0, a.melee ? 1 : 0, a.covered ? 1 : 0, a.range, a.long || 0, a.avg, a.magical ? 1 : 0, a.finesse ? 1 : 0, a.vsGrappled ? 1 : 0, a.use ? a.use.recharge : 0);
    parts(out, a.dmg || []);
    out.push(a.multi ? a.parts.length : 0); if (a.multi) for (const p of a.parts) out.push(sh.abilities.indexOf(p));
    const rg = a.ranges || [a.range]; out.push(rg.length, ...rg);
    out.push(a.advDmg ? 1 : 0); if (a.advDmg) { dice(out, a.advDmg[0]); out.push(typeOf(a.advDmg[1])); }
    out.push(a.charge ? 1 : 0); if (a.charge) { known(a.charge, ["dmg", "dc"], at + " charge"); dice(out, a.charge.dmg); out.push(a.charge.dc); }
    const r = a.rider; out.push(r ? 1 : 0); if (!r) return;
    known(r, RIDER, at + " rider");
    out.push(r.save ? 1 : 0, r.save ? STATS.indexOf(r.save.stat) : 4, r.save ? r.save.dc : 10); parts(out, r.dmg || []); out.push(r.dmg ? 1 : 0, r.half ? 1 : 0);
    const s = r.status; out.push(s ? 1 : 0); if (!s) return;
    known(s, ST, at + " " + s.name);
    if (s.until && s.until !== "stand") no(at + " lasts until " + s.until);
    if (s.saveEnds && typeof s.saveEnds === "string") no(at + " has its own kind of save");
    out.push(keyOf(s.name), condMask(s.conds || [], true), s.rounds || 0, s.until ? 1 : 0, s.saveEnds ? 1 : 0, s.escape || 0, s.bound ? 1 : 0, s.maxSize ? RANK[s.maxSize] : 9);
  }
  function sheet(out, s) {
    if (s.kind === "pc") no(s.name + " is a playable character");
    for (const k of ["temp", "startHp", "phase", "role", "lair", "blinks", "rusts", "hasArea"]) if (s[k]) no(s.name + " uses " + k);
    for (const k of ["always", "innate"]) if (s[k] && s[k].length) no(s.name + " uses " + k);
    if (Object.keys(s.rx).length) no(s.name + " has reactions");
    known(s.traits, TRAITS, s.name);
    const T = s.traits, bit = k => T[k] ? 1 : 0;
    out.push(s.n, s.rank, s.ac, s.hp, s.speed, s.fly || 0, s.reach, s.threat, s.ranged ? 1 : 0, s.canShoot ? 1 : 0, s.abil.int, s.mods.str, s.mods.dex, s.prof || 2,
      s.stealth != null ? s.stealth : s.mods.dex + (s.prof || 2) * 2, s.passive || 10 + s.mods.wis, ...STATS.map(k => s.sv[k]), s.dark || 0, s.blind || 0, typeMask(s.res), typeMask(s.imm), typeMask(s.vuln), condMask(s.ci),
      bit("packTactics"), bit("flyby"), bit("nimble"), T.cunning || T.aggressive ? 1 : 0, bit("reckless"), bit("undeadFort"), bit("relentless"), bit("magicRes"), bit("sunlight"), T.extraReact || 0,
      condMask(T.saveAdv || []), T.regen ? T.regen.n : 0, T.regen ? typeMask(T.regen.stop) : 0);
    for (const k of ["sneak", "martialAdv"]) { out.push(bit(k)); if (T[k]) dice(out, T[k]); }
    out.push(s.abilities.length); for (const a of s.abilities) ability(out, s, a);
    out.push(s.oas.length); for (const a of s.oas) out.push(s.abilities.indexOf(a));
  }
  function encode(P) {
    try {
      const M = P.map, out = [1];
      if (M.wet) no("the map has deep water"); if (M.doors.length) no("the map has doors");
      if (P.goal) no("the fight has a goal"); if (P.surprise) no("a side is surprised"); if (P.gap) no("a custom starting distance"); if (P.spots && P.spots.some(s => s && s.some(Boolean))) no("hand-placed creatures");
      if (P.start && P.start.some(s => (s || []).some(l => l && l.length))) no("starting buffs"); if (P.rules && Object.values(P.rules).some(Boolean)) no("house rules"); if (P.ablate && P.ablate.some(a => Object.keys(a || {}).length)) no("a switched-off kind of ability");
      out.push(M.w, M.h, M.light === "dark" ? 1 : M.light === "sun" ? 2 : 0); dice(out, M.hazard[0]); out.push(typeOf(M.hazard[1]), ...M.g, P.maxRounds == null ? 25 : P.maxRounds);
      for (const t of [0, 1]) {
        const p = (P.plan || [])[t] || "clever", o = typeof p === "string" ? Engine.PLANS[p] || Engine.PLANS.clever : p; if (o.think) no("the Think ahead plan");
        out.push(o.focus == null ? 0 : 1, ...["focus", "guard", "far", "prey", "big", "shy", "cover", "hide", "wound", "kill", "rush"].map(k => o[k] || 0));
      }
      for (const side of P.sides) { out.push(side.length); for (const s of side) sheet(out, s); }
      if (out.some(v => typeof v !== "number" || !isFinite(v))) no("a value that is not a number");
      return { data: Float64Array.from(out) };
    } catch (e) { if (e instanceof Refused) return { why: e.message }; throw e; }
  }

  /* A recorded JavaScript fight as whole numbers: every event in order, and everyone it changed. */
  function trace(f) {
    const t = [];
    for (const e of f.log.events) {
      const k = EVENTS.indexOf(e.k); if (k < 0) throw new Error("Unexpected event " + e.k);
      t.push(k, e.u, e.tg == null ? -1 : e.tg, e.d || 0, e.path ? e.path.length : 0, ...(e.path || []));
      const ids = Object.keys(e.s); t.push(ids.length);
      for (const i of ids) { const a = e.s[i]; t.push(+i, a[0], a[1], a[2], a[4].length, a[5]); }
    }
    return t;
  }
  /* The end of a fight, in the order the Rust engine reports it. */
  const totals = f => [f.winner, f.rounds, ...f.units.flatMap(u => [u.hp, u.dead ? 1 : 0, ...["dmg", "taken", "over", "resisted", "kills", "crits", "turns", "lost", "heal"].map(k => u.S[k])])];
  function hash(list, h) { h = h || 2166136261; for (const v of list) h = Math.imul(h ^ v, 16777619); return h >>> 0; }

  /* The WebAssembly build. */
  function start(bytes) {
    const x = new WebAssembly.Instance(new WebAssembly.Module(bytes), {}).exports, ints = (p, n) => new Int32Array(x.memory.buffer, p, n);
    return {
      load(data) { const at = x.room(data.length); new Float64Array(x.memory.buffer, at, data.length).set(data);   // room() first: it can move the memory
        return x.load(data.length) === 1; },
      /* Fights with seeds from..from+n-1 and returns the last one's totals. */
      fights(from, n) { const k = x.fights(from, n); return k ? Array.from(ints(x.totals(), k)) : null; },
      wins(t) { return x.wins(t); },
      trace(seed) { const k = x.trace(seed); return k ? { trace: Array.from(ints(x.trace_at(), k)), totals: Array.from(ints(x.totals(), x.totals_len())) } : null; }
    };
  }
  return { encode, trace, totals, hash, start, EVENTS };
})();
