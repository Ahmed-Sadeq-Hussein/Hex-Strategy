/* Hex Strategy fight engine.
   Pure and seeded: the same setup and seed always give the same fight.
   It is one self-contained function so its source can be handed to a Web Worker
   without a build step (this also works when index.html is opened from disk). */
function EngineFactory() {
  "use strict";

  /* ---------- dice and random numbers ---------- */
  function rng(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const diceCache = new Map();
  /* "8d6+3" -> {terms:[[8,6]], flat:3, avg:31} */
  function dice(s) {
    if (typeof s === "number") s = String(s);
    let d = diceCache.get(s);
    if (d) return d;
    d = { terms: [], flat: 0, avg: 0, max: 0 };
    const clean = s.replace(/\s+/g, "");
    if (!/^[+-]?(\d*d\d+|\d+)([+-](\d*d\d+|\d+))*$/i.test(clean)) throw new Error('Not a dice roll: "' + s + '"');
    for (const m of clean.matchAll(/([+-]?)(?:(\d*)d(\d+)|(\d+))/gi)) {
      const sign = m[1] === "-" ? -1 : 1;
      if (m[3]) { const n = sign * (m[2] ? +m[2] : 1); d.terms.push([n, +m[3]]); d.avg += n * (+m[3] + 1) / 2; d.max += Math.max(n, n * m[3]); }
      else { d.flat += sign * +m[4]; d.avg += sign * +m[4]; }
    }
    diceCache.set(s, d);
    return d;
  }
  function roll(R, s, crit, low) {                                        // low: every die counts as at least this much; -1: a 1 is rolled again, once
    const d = dice(s);
    let t = d.flat;
    for (const [n, f] of d.terms) {
      const k = Math.abs(n) * (crit ? 2 : 1);
      let sum = 0;
      for (let i = 0; i < k; i++) sum += low > 0 ? Math.max(low, 1 + Math.floor(R() * f)) : low ? again1(R, f) : 1 + Math.floor(R() * f);
      t += n < 0 ? -sum : sum;
    }
    return t;
  }
  const again1 = (R, f) => { const v = 1 + Math.floor(R() * f); return v === 1 ? 1 + Math.floor(R() * f) : v; };
  /* The same, but the worst die is rolled again when it came up in its lower half. */
  function rollBest(R, s, crit, low) {
    const d = dice(s); let t = d.flat, worst = 0, of = 0;
    for (const [n, f] of d.terms) for (let i = 0; i < n * (crit ? 2 : 1); i++) { const v = Math.max(low > 0 ? low : 1, 1 + Math.floor(R() * f)); t += v; if (!worst || v < worst) { worst = v; of = f; } }
    return worst && worst * 2 <= of ? t - worst + Math.max(low > 0 ? low : 1, 1 + Math.floor(R() * of)) : t;
  }

  /* ---------- constants ---------- */
  const SIZES = { tiny: 1, small: 1, medium: 1, large: 2, huge: 3, gargantuan: 4 };
  const SIZE_RANK = { tiny: 0, small: 1, medium: 2, large: 3, huge: 4, gargantuan: 5 };
  const PHYS = new Set(["bludgeoning", "piercing", "slashing"]);
  /* What each condition does. Everything the engine knows about conditions is here. */
  const COND = {
    blinded: { atkDis: 1, advAgainst: 1, w: 0.5 },
    charmed: { w: 0 },
    frightened: { atkDis: 1, w: 0.3 },
    grappled: { noMove: 1, w: 0.12 },
    incapacitated: { noAct: 1, w: 1 },
    invisible: { atkAdv: 1, disAgainst: 1, w: 0 },
    paralyzed: { noAct: 1, noMove: 1, advAgainst: 1, failStrDex: 1, meleeCrit: 1, w: 1.4 },
    petrified: { noAct: 1, noMove: 1, advAgainst: 1, failStrDex: 1, w: 1.2 },
    poisoned: { atkDis: 1, w: 0.3 },
    prone: { atkDis: 1, w: 0.25 },
    restrained: { atkDis: 1, noMove: 1, advAgainst: 1, dexDis: 1, w: 0.5 },
    stunned: { noAct: 1, noMove: 1, advAgainst: 1, failStrDex: 1, w: 1.25 },
    unconscious: { noAct: 1, noMove: 1, advAgainst: 1, failStrDex: 1, meleeCrit: 1, w: 1.2 },
    halted: { noAct: 1, noMove: 1, keep: 1, w: 1 },       // told to stand still for a turn, but still thinking
    banished: { noAct: 1, noMove: 1, w: 0.8 },             // out of this world: it cannot act, and nothing can touch it
    fleeing: { noAct: 1, atkDis: 1, w: 0.9 },   // frightened and spends its turn running
    stuck: { noMove: 1, w: 0 },
    surprised: { noAct: 1, noMove: 1, w: 1 },
    thrall: { w: 1.3 }                          // under the charmer's control: strikes its own friends
  };
  const ABIL = ["str", "dex", "con", "int", "wis", "cha"];
  const mod = s => Math.floor((s - 10) / 2);
  const clamp = (x, a, b) => x < a ? a : x > b ? b : x;

  /* ---------- sheets ---------- */
  function checkSheet(s) {
    const bad = [];
    if (!s || typeof s !== "object") return ["The sheet is not an object."];
    if (!s.name) bad.push("Missing a name.");
    for (const k of ["ac", "hp"]) if (!(s[k] > 0)) bad.push("Missing " + k.toUpperCase() + ".");
    if (!(s.size in SIZES)) bad.push("Unknown size: " + s.size);
    if (!s.abil || ABIL.some(k => !(s.abil[k] > 0))) bad.push("Needs all six ability scores.");
    const list = s.abilities || [];
    const ids = new Set(list.map(a => a.id));
    if (!list.length) bad.push("Has no attacks or abilities.");
    if (ids.size !== list.length) bad.push("Two abilities share an id.");
    for (const a of list) {
      try {
        (a.dmg || []).forEach(d => dice(d[0]));
        if (a.heal) dice(a.heal);
        if (a.zone && a.zone.dmg) a.zone.dmg.forEach(d => dice(d[0]));
        if (a.rider && a.rider.dmg) a.rider.dmg.forEach(d => dice(d[0]));
      } catch (e) { bad.push(a.name + ": " + e.message); }
      if (a.multi) for (const m of a.multi) if (!ids.has(m)) bad.push(a.name + ' uses unknown attack "' + m + '".');
      const st = a.status && a.status.conds || [];
      for (const c of st) if (!COND[c]) bad.push(a.name + ": unknown condition " + c);
      if (a.save && !ABIL.includes(a.save.stat)) bad.push(a.name + ": unknown save " + a.save.stat);
    }
    return bad;
  }

  /* Nobody is held for ever: a hold that says nothing about getting out can be fought at the holder's save DC. */
  function wayOut(s) {
    const m = s.abil ? mod(s.abil.str) : 0;
    for (const a of s.abilities || []) if (a.spell == null && a.side !== "ally" && a.side !== "self") for (const [q, by] of [[a.status, a.save], [a.rider && a.rider.status, a.rider && a.rider.save], [a.combo && a.combo.status, a.combo && a.combo.save]])
      if (q && (q.conds || []).some(c => c === "grappled" || c === "restrained") && !q.escape && !q.saveEnds && !q.saveHurt && !q.rounds && !q.until) q.escape = by ? by.dc : 8 + (s.prof || 2) + m;
  }
  /* Webs, vines and nets are torn apart by strength alone. A grip can also be slipped. */
  const byStrength = st => !!(st.escape && (st.conds || []).includes("restrained") && !st.conds.includes("grappled") && !st.bound && !st.deft);

  function compile(sheet) {
    const s = JSON.parse(JSON.stringify(sheet));
    s.n = SIZES[s.size] || 1;
    s.rank = SIZE_RANK[s.size];
    s.mods = {}; s.sv = {};
    for (const k of ABIL) { s.mods[k] = mod(s.abil[k]); s.sv[k] = s.saves && s.saves[k] != null ? s.saves[k] : s.mods[k]; }
    for (const k of ["res", "imm", "vuln", "ci"]) s[k] = s[k] || [];
    s.traits = s.traits || {};
    s.pools = s.pools || {};
    s.speed = s.speed == null ? 30 : s.speed;
    s.by = {};
    for (const a of s.abilities) {
      s.by[a.id] = a;
      a.cost = a.cost || "action";
      a.grows = !!(a.up && Object.keys(a.up).length);
      a.up = a.up || {};
      a.avg = (a.dmg || []).reduce((t, d) => t + dice(d[0]).avg, 0);
      if (a.range == null) a.range = 5;
      if (a.attack != null && a.melee == null) a.melee = a.range <= 15 && a.spell == null;
      a.daily = !!(a.slot || (a.use && (a.use.res || a.use.per)));
      if (a.summon) a.side = "self";
      const foe = a.side !== "ally" && a.side !== "self";
      a.tag = a.summon ? "summon" : a.shape ? "buff" : a.zone && a.zone.solid ? "control" : a.zone && a.zone.ally ? "buff" : a.heal ? "heal" : !foe ? "buff" : (a.area || a.zone) && (a.avg || a.zone) ? "aoe"
        : a.status && !a.avg && a.attack == null ? "control" : a.area ? "control" : "hit";
    }
    for (const a of s.abilities) if (a.multi) {
      a.parts = a.multi.map(id => s.by[id]);
      a.avg = a.parts.reduce((t, p) => t + p.avg, 0);
      const near = Math.min(...a.parts.map(p => p.range));
      a.range = Math.max(...a.parts.map(p => p.range));
      a.ranges = near < a.range ? [near, a.range] : [near];               // stand where everything reaches, or start with the long part
      // A lone swing is pointless when the same swing is part of a multiattack that is always available.
      if (a.cost === "action" && !a.daily && !a.use && !a.needs) for (const p of a.parts) if (p.attack != null && p.range <= a.range) p.covered = 1;
      a.melee = a.parts.every(p => p.melee);
      a.tag = "hit";
    }
    // Rough damage per round. The tactics use it to judge who is worth stopping.
    wayOut(s);
    /* Somebody holding axes or javelins fights up close and throws them when nobody is in reach. A single throw hits as hard, but would waste a second weapon, Rage and the like. Several throws a turn are worth keeping a distance for. */
    const inHand = s.kind === "pc" && s.abilities.some(a => a.id === "w" && a.melee);
    let t = 1, melee = 0, ranged = 0;
    for (const a of s.abilities) {
      if (a.side === "ally" || a.side === "self" || a.cost === "reaction") continue;
      let v = a.avg * (a.count || 1) * (a.area ? 0.9 : 0.65) + (a.zone && a.zone.dmg ? Math.max(8, a.zone.dmg.reduce((q, d) => q + dice(d[0]).avg, 0)) : 0);
      if (a.daily) v *= 0.75;
      if (a.cost === "action") t = Math.max(t, v);
      if (!(inHand && a.thrown) && !a.daily && !a.area && a.cost === "action") { if (a.melee || (a.range != null && a.range <= 10 && !a.multi)) melee = Math.max(melee, a.avg * (a.count || 1)); else ranged = Math.max(ranged, a.avg * (a.count || 1)); }
      if (a.attack != null && a.melee) s.reach = Math.max(s.reach || 0, a.range);
    }
    s.threat = t + (s.traits.sneak ? dice(s.traits.sneak).avg * 0.7 : 0);
    s.ranged = ranged > melee * (s.kind === "pc" && s.by.w && !s.by.w.melee ? 0.7 : 0.9);   // whoever chose a slow musket still means to shoot it
    s.canShoot = ranged > 0;
    s.reach = s.reach || 0;
    s.gaze = Math.max(0, ...(s.innate || []).filter(z => z.startOnly && z.status && z.radius >= 20).map(z => z.radius));
    s.attacks = Math.max(1, ...s.abilities.filter(a => a.multi && a.cost === "action").map(a => a.multi.length));
    s.oneHit = Math.max(0, ...s.abilities.filter(a => a.weapon && !a.multi).map(a => a.avg));
    s.oas = s.abilities.filter(a => a.attack != null && a.melee && a.cost === "action" && !a.multi && !a.area && !a.daily && !(a.use)).sort((x, y) => y.avg - x.avg);
    s.oa = s.oas[0] || null;
    const single = a => a.avg * (a.count || 1) * (a.melee || s.traits.closeShot ? 1 : 0.6);                // War Caster: an opportunity attack can be a cantrip
    s.slips = s.traits.warCaster ? s.oas.concat(s.abilities.filter(a => a.spell === 0 && a.attack != null && a.cost === "action" && !a.area && !a.multi && !a.use)).sort((x, y) => single(y) - single(x)) : s.oas;
    s.rusts = s.abilities.some(a => a.corrode);
    s.blinks = s.abilities.some(a => a.teleport);
    s.lair = s.abilities.some(a => a.cost === "lair");
    s.rx = {};                                                              // reactions, by what sets them off
    for (const a of s.abilities) if (a.cost === "reaction") { const k = a.when || (/^(shield|parry|cut)$/.test(a.special) ? "hit" : a.special || "other"); (s.rx[k] = s.rx[k] || []).push(a); }
    s.hasArea = s.abilities.some(a => a.area && a.side !== "ally");
    return s;
  }

  /* ---------- maps ----------
     '.' floor  '#' wall  '~' difficult  'o' low cover (climbable)  '^' hazard  'x' chasm  '+' door (shut at the start)
     's' shallow water (difficult)  'w' deep water (slow and clumsy without a swimming speed) */
  function compileMap(m) {
    const h = m.rows.length, w = m.rows[0].length, g = new Uint8Array(w * h);
    const doors = [], code = { ".": 0, "#": 1, "~": 2, o: 3, "^": 4, x: 5, s: 2, w: 6 };
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { g[y * w + x] = code[m.rows[y][x]] || 0; if (m.rows[y][x] === "+") doors.push(y * w + x); }
    return { w, h, g, doors, wet: g.includes(6), light: m.light || "bright", hazard: m.hazard || ["3d6", "fire"], los: w * h <= 1600 ? new Uint8Array(w * h * w * h) : null, far: w * h > 1600 ? [new Int32Array(1 << 20).fill(-1), new Uint8Array(1 << 20)] : null, name: m.name };
  }
  /* 1 blocked, 2 clear, 3 half cover (cached) */
  function sight(M, a, b) {
    if (a === b) return 2;
    if (a > b) { const t = a; a = b; b = t; }
    const k = a * M.w * M.h + b;
    // Small maps remember every pair of squares. Big ones keep the million most recent.
    const slot = M.far ? (k ^ (k >>> 11)) & 1048575 : 0;
    let r = M.far ? (M.far[0][slot] === k ? M.far[1][slot] : 0) : M.los[k];
    if (r) return r;
    const ax = a % M.w, ay = (a / M.w) | 0, bx = b % M.w, by = (b / M.w) | 0;
    const n = Math.max(Math.abs(bx - ax), Math.abs(by - ay)) * 3;
    r = 2;
    for (let i = 1; i < n; i++) {
      const x = Math.round(ax + (bx - ax) * i / n), y = Math.round(ay + (by - ay) * i / n), c = y * M.w + x;
      if (c === a || c === b) continue;
      if (M.g[c] === 1) { r = 1; break; }
      if (M.g[c] === 3) r = 3;
    }
    if (M.far) { M.far[0][slot] = k; M.far[1][slot] = r; } else M.los[k] = r;
    return r;
  }

  /* ---------- battle plans ----------
     How a side thinks. Creatures with animal wits (Intelligence 4 or less) always use the basic one.
     focus: finish what allies started; guard: protect shooters and casters; far: stay out of charging range;
     spread: do not bunch up; prey: go for casters, healers and archers; big: go for the most dangerous; shy: fall back when badly hurt. */
  const PLANS = {
    basic: { name: "Basic", text: "Picks the best move for this turn and nothing more." },
    clever: { name: "Clever", text: "Gangs up, protects its casters, uses cover, hides and swaps spells when a better one is worth it.", focus: 0.25, guard: 0.15, far: 0.3, spread: 0.5, prey: 0, big: 0, shy: 0.3, cover: 0.12, hide: 1, swap: 1, wound: 0.35, kill: 0.8 },
    hunt: { name: "Hunt the casters", text: "Like Clever, but goes for casters, healers and archers first.", focus: 0.2, guard: 0, far: 0.3, spread: 0.5, prey: 0.6, big: 0, shy: 0.3, cover: 0.12, hide: 1, swap: 1, wound: 0.35, kill: 0.8 },
    giant: { name: "Biggest threat first", text: "Like Clever, but everyone turns on the most dangerous enemy.", focus: 0.25, guard: 0, far: 0.3, spread: 0.5, prey: 0, big: 0.8, shy: 0.3, cover: 0.12, hide: 1, swap: 1, wound: 0.35, kill: 0.8 },
    distance: { name: "Keep away", text: "Shooters and casters give ground early and stay behind cover.", focus: 0.2, guard: 0.3, far: 1, spread: 0.8, prey: 0, big: 0, shy: 0.4, cover: 0.12, hide: 1, swap: 1, wound: 0.35, kill: 0.8 },
    ahead: { name: "Think ahead (slow)", text: "Plays its best few moves out in its head before choosing. The strongest, but fights take far longer to run.", focus: 0.2, guard: 0.15, far: 0.3, spread: 0.3, prey: 0, big: 0, shy: 0.3, cover: 0.12, hide: 1, swap: 1, wound: 0.35, kill: 0.8, think: { moves: 4, rounds: 1, floor: 0.45, sure: 1 } },
    bold: { rush: 1, name: "All-out attack", text: "Gangs up on one enemy at a time and never falls back.", focus: 0.6, guard: 0, far: 0, spread: 0, prey: 0, big: 0, shy: 0, cover: 0.12, hide: 1, swap: 1, wound: 0.35, kill: 0.8 }
  };

  /* ---------- one fight ---------- */
  function fight(setup, seed, opt) {
    opt = opt || {};
    let R = rng(seed);
    const M = setup.map, W = M.w, H = M.h, G = M.g;
    const units = [], zones = [];
    const policy = setup.policy || ["all", "all"], ablate = setup.ablate || [{}, {}];
    const plans = [0, 1].map(t => { const p = (setup.plan || [])[t] || "clever", o = typeof p === "string" ? PLANS[p] || PLANS.clever : p; return o.focus == null ? null : o; });
    const maxRounds = setup.maxRounds == null ? 25 : setup.maxRounds, rules = setup.rules || {};
    const goal = setup.goal || null, play = opt.play || null, script = play ? play.script : null; let done = null, si = 0, thought = null; const quiet = [0, 0], byHand = t => !!play && (play.team === 2 || play.team === t);   // team 2: two people, one on each side
    let round = 0, tick = 0, cur = null, sid = 0, acting = null;

    /* --- replay recording --- */
    let events = opt.log ? [] : null;
    /* Lasting areas: `fog` marks squares nobody can see through, `zver` changes whenever an area does. */
    /* Doors and conjured walls: 1 shut door, 2 stone, 3 force. Null while there are none, so ordinary fights pay nothing. */
    let solid = null, shut = M.doors.map(() => 1), hurtWall = {}, dver = 0, dlast = -1; const rays = new Map();
    function raise() {
      solid = null; rays.clear(); lookKey = "";
      M.doors.forEach((c, i) => { if (shut[i]) (solid = solid || new Uint8Array(W * H))[c] = 1; });
      for (const z of zones) if (z.solid) { solid = solid || new Uint8Array(W * H); for (let i = 0; i < solid.length; i++) if (z.cells[i]) solid[i] = z.solid; }
    }
    function los(a, b) {
      const r = sight(M, a, b);
      if (r === 1 || !solid) return r;
      if (a > b) { const t = a; a = b; b = t; }
      const k = a * W * H + b; let v = rays.get(k);
      if (v === undefined) {
        const ax = a % W, ay = (a / W) | 0, bx = b % W, by = (b / W) | 0, n = Math.max(Math.abs(bx - ax), Math.abs(by - ay)) * 3; v = false;
        for (let i = 1; i < n && !v; i++) { const c = Math.round(ay + (by - ay) * i / n) * W + Math.round(ax + (bx - ax) * i / n); if (c !== a && c !== b && solid[c]) v = true; }
        rays.set(k, v);
      }
      return v ? 1 : r;
    }
    const hands = u => !/beast|ooze|plant|swarm/.test(u.sh.type);           // who can work a door
    /* Can this body be here? 0 no, 1 yes, 2 yes after opening a door. */
    function gap(u, x, y, own) { let r = 1; for (let i = 0; i < u.n; i++) for (let j = 0; j < u.n; j++) { const q = solid[(y + i) * W + x + j]; if (q > 1 || (q && !own)) return 0; if (q) r = 2; } return r; }
    let fog = null, boons = false, zver = 0, zlast = -1, setUp = false;
    const drawn = z => { if (z.cells && z.pc !== z.cells) { z.pc = z.cells; z.pk = pack(z.cells); } return { n: z.name, u: z.src.i, t: z.src.team, any: z.any ? 1 : 0, ty: z.dmg ? z.dmg[0][1] : "", w: z.solid || 0, k: z.look || (z.ally ? "boon" : z.obscure ? "fog" : ""), r: z.follow ? z.radius : 0, c: z.follow ? null : z.pk }; };
    function rezone(same) {
      fog = null; boons = false; if (!same) zver++;
      if (solid || zones.some(z => z.solid)) raise();
      lookKey = "";
      for (const z of zones) { if (z.ally) boons = true; if (z.obscure && z.cells) { fog = fog || new Uint8Array(W * H); for (let i = 0; i < fog.length; i++) if (z.cells[i]) fog[i] = 1; } }
      if (!same && setUp) auras();
    }
    const snap = u => [u.x, u.y, Math.max(0, u.hp), u.temp, u.st.map(s => s.name), u.gone ? 3 : u.dead ? 2 : u.down ? 1 : 0];
    function ev(k, u, txt, more) {
      if (!events) return;
      const e = Object.assign({ k, u: u ? u.i : -1, txt: txt || "", r: round, s: {} }, more || {});
      if (thought && e.txt) { e.w = thought; thought = null; }
      if (dver !== dlast) { dlast = dver; e.o = M.doors.filter((c, i) => !shut[i]); }
      if (zver !== zlast) { zlast = zver; e.z = zones.map(drawn); }
      if (!e.soft) for (const v of units) { const a = snap(v), j = JSON.stringify(a); if (j !== v._snap) { v._snap = j; e.s[v.i] = a; } }
      events.push(e);
    }

    /* --- units --- */
    function addUnit(sh, team, label) {
      units.push({
        i: units.length, sh, team, name: label, x: -1, y: -1, n: sh.n, hp: sh.startHp || sh.hp, max: sh.hp, temp: sh.temp || 0, acLoss: 0,
        st: [], pools: Object.assign({}, sh.pools), used: {}, ready: {}, react: 1, leg: sh.traits.legendary || 0, legDone: {}, proof: {}, legRes: sh.traits.legRes || 0,
        down: false, dead: false, ds: 0, df: 0, conc: null, stopRegen: false, move: 0, bon: 0, slip: false, hitTick: -99, B: sh.abil.int > 4 ? plans[team] : null, turnTag: -1, onceTag: -1,
        S: { dmg: 0, assist: 0, prevented: 0, control: 0, heal: 0, taken: 0, over: 0, resisted: 0, types: {}, kills: 0, downs: 0, aoeCasts: 0, aoeHits: 0, turns: 0, lost: 0, crits: 0, slots: 0, by: {}, did: {} }
      });
    }
    [0, 1].forEach(t => {
      const names = {}, side = setup.sides[t];
      side.forEach(s => names[s.name] = (names[s.name] || 0) + 1);
      const k = {};
      side.forEach((s, i) => { k[s.name] = (k[s.name] || 0) + 1; addUnit(s, t, names[s.name] > 1 ? s.name + " " + k[s.name] : s.name); const u = units[units.length - 1], at = setup.spots && setup.spots[t] && setup.spots[t][i]; if (at) u.at = at; });
    });
    if (opt.carry) opt.carry.forEach((c, i) => { const u = units[i]; u.hp = Math.max(1, Math.min(u.max, c.hp)); for (const k in c.pools) if (k in u.pools) u.pools[k] = Math.min(u.pools[k], c.pools[k]); u.used = Object.assign({}, c.used); for (const k in u.sh.traits.refill || {}) if (!(u.pools[k] > 0)) u.pools[k] = u.sh.traits.refill[k]; });   // Perfect Self and Superior Inspiration
    const own = units.slice();                                             // everyone who was there from the start
    const on = u => !u.down && !u.dead;
    /* The charmed cannot attack whoever charmed them, so to them that creature is not an enemy. */
    const fond = (u, v) => u.st.length > 0 && u.st.some(s => s.src === v && s.conds.includes("charmed"));
    const banished = v => v.st.length > 0 && v.st.some(s => s.conds.includes("banished"));
    const foes = u => units.filter(v => v.team !== u.team && on(v) && !fond(u, v) && !banished(v));
    const mates = u => units.filter(v => v.team === u.team && on(v));

    /* --- geometry --- */
    function dist(ax, ay, an, bx, by, bn) {
      const dx = Math.max(0, bx - (ax + an - 1), ax - (bx + bn - 1)), dy = Math.max(0, by - (ay + an - 1), ay - (by + bn - 1));
      return Math.max(dx, dy) * 5;
    }
    const ud = (u, v) => dist(u.x, u.y, u.n, v.x, v.y, v.n);
    const THROUGH = { sh: { blind: 9999 } };                                 // a "viewer" that fog does not stop
    function murky(x, y, n, v, who) {
      const d = dist(x, y, n, v.x, v.y, v.n);
      if (d <= 5 || (who && (who.sh.blind || 0) >= d)) return false;
      const ax = x + (n - 1) / 2, ay = y + (n - 1) / 2, bx = v.x + (v.n - 1) / 2, by = v.y + (v.n - 1) / 2, k = Math.max(1, Math.ceil(Math.max(Math.abs(bx - ax), Math.abs(by - ay))));
      for (let i = 0; i <= k; i++) if (fog[Math.round(ay + (by - ay) * i / k) * W + Math.round(ax + (bx - ax) * i / k)]) return true;
      return false;
    }
    function seeFrom(x, y, n, v, who) {
      if (fog && murky(x, y, n, v, who)) return 1;
      let best = 1;
      const s = n === 1 && v.n === 1;
      if (s) return los(y * W + x, v.y * W + v.x);
      for (let i = 0; i < n; i += Math.max(1, n - 1)) for (let j = 0; j < n; j += Math.max(1, n - 1))
        for (let p = 0; p < v.n; p += Math.max(1, v.n - 1)) for (let q = 0; q < v.n; q += Math.max(1, v.n - 1)) {
          const r = los((y + i) * W + x + j, (v.y + p) * W + v.x + q);
          if (r === 2) return 2;
          if (r === 3) best = 3;
        }
      return best;
    }
    const sees = (u, v) => seeFrom(u.x, u.y, u.n, v, u);
    function fits(u, x, y) {
      if (x < 0 || y < 0 || x + u.n > W || y + u.n > H) return false;
      for (let i = 0; i < u.n; i++) for (let j = 0; j < u.n; j++) {
        const g = G[(y + i) * W + x + j];
        if (g === 1 || (g === 5 && !u.sh.fly) || (g !== 6 && M.wet && !u.sh.speed && swims(u))) return false;
      }
      if (solid && !gap(u, x, y)) return false;
      return true;
    }
    const overlap = (x, y, n, v) => x < v.x + v.n && v.x < x + n && y < v.y + v.n && v.y < y + n;
    function free(u, x, y) {
      for (const v of units) if (v !== u && !v.dead && !v.down && v.x >= 0 && overlap(x, y, u.n, v)) return false;
      return true;
    }
    const zoneAt = (z, x, y, n) => {
      if (z.follow) return !z.src.down && !z.src.dead && dist(x, y, n, z.src.x, z.src.y, z.src.n) <= z.radius;
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (z.cells[(y + i) * W + x + j]) return true;
      return false;
    };
    const zoneHits = (z, u) => !z.ally && (z.src === u ? z.any && !z.follow : z.any || z.src.team !== u.team) && !(z.ground && u.sh.fly) && !(z.memo && z.memo.has(u.i));
    const bites = z => !!(z.dmg || z.status), quietAt = (p, n) => zones.some(z => z.noCast && zoneAt(z, p % W, (p / W) | 0, n));
    /* Auras that help allies: on while inside, gone when outside. */
    function auras() {
      for (const u of units) {
        for (const s of u.st.slice()) if (s.aura && !(on(u) && zones.some(z => z.ally && z.src === s.src && z.name === s.key && zoneAt(z, u.x, u.y, u.n)))) u.st.splice(u.st.indexOf(s), 1);
        if (boons && on(u)) for (const z of zones) if (z.ally && z.src.team === u.team && zoneAt(z, u.x, u.y, u.n) && !u.st.some(s => s.key === z.name)) addStatus(z.src, u, Object.assign({ until: "aura", aura: 1, rounds: 999 }, z.ally, { name: z.name }), 0);
      }
    }
    /* The area an ability leaves behind when it is cast with this slot. */
    function zoneOf(ab, slot) {
      if (!ab.up || !ab.up.zone || !(slot > ab.slot) || !ab.zone.dmg) return ab.zone;
      const c = ab.grown = ab.grown || {};
      return c[slot] || (c[slot] = Object.assign({}, ab.zone, { dmg: ab.zone.dmg.map((d, i) => i ? d : [d[0] + ("+" + ab.up.zone).repeat(slot - ab.slot), d[1]]) }));
    }

    /* How it gets about: flying, on foot, or swimming. Swimmers carry how many times slower they are on land (9: cannot leave the water). */
    const inWater = u => M.wet && !u.sh.fly && G[u.y * W + u.x] === 6;
    const swims = u => M.wet && u.sh.swim > 0 && !u.sh.fly;
    const gait = u => u.sh.fly ? "f" : !swims(u) ? "g" : "s" + (!u.sh.speed ? 9 : inWater(u) ? Math.max(1, Math.min(8, Math.round(u.sh.swim / u.sh.speed))) : 1);
    /* Per creature size: 0 cannot stand here, 1 normal, 2 slow, 3 hazard. Worked out once per map. */
    function terrain(n, gait) {
      const key = n + gait, fly = gait === "f", dry = gait[0] === "s" ? +gait[1] : 0;
      M.pass = M.pass || {};
      if (M.pass[key]) return M.pass[key];
      const a = new Uint8Array(W * H);
      for (let y = 0; y + n <= H; y++) for (let x = 0; x + n <= W; x++) {
        let v = 1;
        for (let i = 0; i < n && v; i++) for (let j = 0; j < n; j++) {
          const g = G[(y + i) * W + x + j];
          if (g === 1 || (g === 5 && !fly) || (dry === 9 && g !== 6)) { v = 0; break; }
          if (!fly && g === 4) v = 3; else if (!fly && (g === 2 || g === 3 || (g === 6 && !dry)) && v < 2) v = 2;
        }
        a[y * W + x] = v;
      }
      return M.pass[key] = a;
    }
    const occ = new Uint8Array(W * H);
    /* Cheapest route to every square, for a creature of this size. */
    const costOf = new Int16Array(W * H), prevOf = new Int16Array(W * H);
    let lookKey = "";
    const riskOf = new Float64Array(W * H), nearOf = new Int32Array(W * H), hitOf = new Int32Array(W * H);
    /* For every square, the squares one step away and what they cost. Worked out once per map, size and kind of movement. */
    function steps(n, gait, hazardOk) {
      const key = n + gait + (hazardOk ? "h" : "");
      M.steps = M.steps || {};
      if (M.steps[key]) return M.steps[key];
      const g = terrain(n, gait), dry = gait[0] === "s" ? +gait[1] : 1, all = [];
      for (let p = 0; p < W * H; p++) {
        const px = p % W, py = (p / W) | 0, a = [];
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const x = px + dx, y = py + dy;
          if ((!dx && !dy) || x < 0 || y < 0 || x >= W || y >= H) continue;
          const k = g[y * W + x];
          if (!k || (k === 3 && !hazardOk)) continue;
          if (dx && dy && !(g[py * W + x] && g[y * W + px])) continue;      // no cutting wall corners
          a.push(y * W + x, (k === 2 ? 2 : 1) * (dry > 1 && G[y * W + x] !== 6 ? dry : 1));
        }
        all.push(Int16Array.from(a));
      }
      return M.steps[key] = all;
    }
    const buckets = [];
    function flood(u, budget, ghost, until) {                              // until: stop at the first (cheapest) square that passes
      lookKey = "";
      costOf.fill(-1);
      const start = u.y * W + u.x, out = [];
      costOf[start] = 0; prevOf[start] = -1;
      const fly = !!u.sh.fly, near = steps(u.n, gait(u), fly || u.sh.imm.includes(M.hazard[1]) || G[start] === 4);
      const own_ = solid && hands(u);
      const slowZones = zones.filter(z => z.difficult && zoneHits(z, u)), slowed = slowZones.length > 0;
      // Allies can be passed slowly. Enemies only when two sizes apart.
      occ.fill(0);
      if (!ghost) for (const v of units) if (v !== u && on(v)) {
        const k = v.team !== u.team && Math.abs(v.sh.rank - u.sh.rank) < 2 ? 2 : 1, x1 = Math.min(W, v.x + v.n), y1 = Math.min(H, v.y + v.n);
        for (let y = Math.max(0, v.y - u.n + 1); y < y1; y++) for (let x = Math.max(0, v.x - u.n + 1); x < x1; x++) if (occ[y * W + x] < k) occ[y * W + x] = k;
      }
      for (const b of buckets) b.length = 0;
      (buckets[0] = buckets[0] || []).push(start);
      for (let c = 0, last = 0; c <= last; c++) {
        const b = buckets[c];
        for (let qi = 0; qi < b.length; qi++) {
          const p = b[qi];
          if (costOf[p] !== c) continue;
          out.push(p);
          if (until && until(p)) return out;
          const a = near[p];
          for (let i = 0; i < a.length; i += 2) {
            const q = a[i], o = occ[q];
            if (o === 2) continue;
            let k = o ? Math.max(2, a[i + 1]) : a[i + 1];
            if (solid) {
              const x = q % W, y = (q / W) | 0, px = p % W, py = (p / W) | 0, g = gap(u, x, y, own_);
              if (!g || (x !== px && y !== py && !(gap(u, x, py) && gap(u, px, y)))) continue;
              if (g === 2) k++;
            }
            if (slowed && k === 1) for (const z of slowZones) if (zoneAt(z, q % W, (q / W) | 0, u.n)) { k = 2; break; }
            const nc = c + k, old = costOf[q];
            if (nc <= budget && (old < 0 || nc < old)) {
              costOf[q] = nc; prevOf[q] = p;
              while (buckets.length <= nc) buckets.push([]);
              buckets[nc].push(q);
              if (nc > last) last = nc;
            }
          }
        }
      }
      return out;
    }
    function pathTo(cell) { const p = []; while (cell >= 0) { p.push(cell); cell = prevOf[cell]; } return p.reverse(); }

    /* --- conditions and modifiers --- */
    const flag = (u, f) => { for (const s of u.st) for (const c of s.conds) if (COND[c][f]) return s; return null; };
    const hasCond = (u, c) => u.st.some(s => s.conds.includes(c));
    const canAct = u => on(u) && !flag(u, "noAct");
    const modSum = (u, k) => { let t = 0; for (const s of u.st) if (s.mods[k]) t += s.mods[k]; return t; };
    const modAny = (u, k) => u.st.find(s => s.mods[k]) || null;
    const speedOf = u => {
      if (flag(u, "noMove")) return 0;
      let v = swims(u) && (inWater(u) || !u.sh.speed) ? u.sh.swim : Math.max(u.sh.speed, u.sh.fly || 0);
      for (const s of u.st) if (s.mods.speed) v *= s.mods.speed;
      return Math.floor(v / 5);
    };
    const auraOf = v => v.sh.traits.wideAura ? 30 : 10;                     // how far a paladin's auras reach
    const kiDash = u => !!u.sh.traits.kiDash && u.pools.ki > 0 && !ablate[u.team].noDaily;   // Step of the Wind
    const acOf = u => u.sh.ac - u.acLoss + modSum(u, "ac");
    /* A d20. Lucky creatures reroll a natural 1. */
    const d20 = u => {
      const d = 1 + Math.floor(R() * 20); if (d !== 1 || !u) return d;
      if (u.sh.traits.lucky && !u.dry) return 1 + Math.floor(R() * 20);
      const v = units.find(v => v !== u && v.team === u.team && v.sh.traits.bountiful && canReact(v) && ud(v, u) <= 30);     // Bountiful Luck
      if (!v) return d; v.react--; v.dry = tick; ev("buff", v, v.name + " shares its luck, and " + u.name + " rolls again.", { ts: [u.i], rx: 1, soft: 1 }); return 1 + Math.floor(R() * 20);
    };

    const lieDown = t => { t.st.push({ id: ++sid, key: "Prone", name: "Prone", conds: ["prone"], mods: {}, src: t, left: 99, until: "stand", conc: 0, born: tick }); };
    /* When Haste ends, its target loses the next turn. */
    let dawn = false;                                                        // the very start of a turn, when that turn is still to come
    function slump(t, by) { if (on(t)) t.st.push({ id: ++sid, key: "Lethargic", name: "Lethargic", conds: ["incapacitated", "stuck"], mods: {}, src: by, left: 1, until: "tgtEnd", conc: 0, born: dawn && cur === t ? tick - 1 : tick }); }
    /* Someone who died in the last minute can still be called back, with 1 hit point. */
    const fallen = u => units.filter(t => t.team === u.team && t.dead && !t.gone && !t.raised && !t.summoner && !t.parent && t.died != null && round - t.died < 10 && !["undead", "construct"].includes(t.sh.type));
    function revive(t) {
      t.dead = t.down = false; t.ds = t.df = 0; t.stable = false; t.hp = 1; t.st = []; t.temp = 0;
      if (!free(t, t.x, t.y)) nudge(t);
      lieDown(t); ev("heal", t, t.name + " returns to life.", { d: 1 });
    }
    /* Attacking or casting a spell gives plain Invisibility away. */
    function reveal(u) { for (const s of u.st.slice()) if (s.frail) removeStatus(u, s, "it gave itself away"); }
    /* Dispel Magic: the enemy concentration spell most worth ending, and where to end it. */
    function undo(u, ab, slot, still) {
      let b = null;
      const at = (x, y, n) => !still ? spot(u, x, y, n, ab.range) : dist(u.x, u.y, u.n, x, y, n) <= ab.range && seeFrom(u.x, u.y, u.n, { x, y, n }, u) !== 1 ? { p: u.y * W + u.x, s: 0 } : null;
      for (const e of units) {
        if (e.team === u.team || !on(e) || !e.conc || !e.conc.l || units.some(v => v.from === e.conc.id && !v.dead)) continue;
        const id = e.conc.id, Z = ab.mine ? [] : zones.filter(z => z.conc === id && z.solid !== 3), T = units.filter(t => on(t) && !banished(t) && (!ab.mine || t.team === u.team) && t.st.some(s => s.conc === id)), n = units.filter(t => t.st.some(s => s.conc === id)).length + zones.filter(z => z.conc === id).length;
        const v = heldWorth(e) / Math.max(1, n) * (ab.sure || slot >= e.conc.l ? 1 : clamp((11 + ab.mod - e.conc.l) / 20, 0, 1));
        const add = (s, o) => { if (s && v + Math.min(0, s.s) > (b ? b.v : 0.01)) b = Object.assign({ v: v + Math.min(0, s.s), id, by: e, p: s.p }, o); };
        for (const t of T) add(t === u ? { p: u.y * W + u.x, s: 0 } : at(t.x, t.y, t.n), { t });
        for (const z of Z) { if (z.follow) { if (!banished(e)) add(at(e.x, e.y, e.n), { t: e, z }); } else if (z.c != null) add(at(z.c % W, (z.c / W) | 0, 1), { z }); }
      }
      return b;
    }
    function dispel(u, ab, o) {
      const q = o.undo, l = q.by.conc && q.by.conc.id === q.id ? q.by.conc.l : 0; if (!l) return;
      const slot = o.slot || ab.spell || 0, ok = ab.sure || slot >= l || 1 + Math.floor(R() * 20) + ab.mod >= 10 + l, name = q.by.conc.name;
      if (!ok) { ev("miss", u, name + " holds against it."); return; }
      if (q.z) { const i = zones.indexOf(q.z); if (i >= 0) { zones.splice(i, 1); rezone(); } } else for (const s of q.t.st.slice()) if (s.conc === q.id) removeStatus(q.t, s, "dispelled");
      endConc(q.by, q.id); ev("conc", q.by, name + " is dispelled.");
    }
    function removeStatus(u, s, why) {
      const i = u.st.indexOf(s);
      if (i < 0) return;
      u.st.splice(i, 1);
      if (s.conds.includes("unconscious") && on(u) && u.hp > 0 && !hasCond(u, "prone") && !hasCond(u, "unconscious") && !u.sh.ci.includes("prone")) lieDown(u);
      if (s.crash) slump(u, s.src);
      if (s.key === "Beast form") unform(u, "the spell ends");
      if (s.conc && s.src.conc && s.src.conc.id === s.conc && !units.some(v => v.st.some(q => q.conc === s.conc) || (v.from === s.conc && !v.dead)) && !zones.some(z => z.conc === s.conc)) s.src.conc = null;
      ev("cond", u, why ? u.name + ": " + s.name + " ends (" + why + ")." : "");
    }
    function dropConc(u, why) {
      if (!u.conc) return;
      const id = u.conc.id, nm = u.conc.name;
      u.conc = null;
      for (const v of units) for (const s of v.st.slice()) if (s.conc === id) { v.st.splice(v.st.indexOf(s), 1); if (s.crash) slump(v, s.src); if (s.key === "Beast form") unform(v, "the spell ends"); }
      for (let i = zones.length - 1; i >= 0; i--) if (zones[i].conc === id) { zones.splice(i, 1); rezone(); }
      for (const v of units) if (v.from === id && !v.dead) vanish(v);
      ev("conc", u, u.name + " loses concentration on " + nm + (why ? " (" + why + ")" : "") + ".");
    }
    function immuneTo(t, st, src) {
      const c = st.conds || [];
      if (banished(t)) return true;
      if (src && st.shrug && t.proof[src.i + st.name]) return true;          // shook this one off before
      if (src && st.cap && units.filter(v => v.st.some(s => s.src === src && s.name === st.name)).length >= st.cap) return true;
      if (st.maxSize && t.sh.rank > SIZE_RANK[st.maxSize]) return true;
      if (st.maxHp && t.hp > st.maxHp) return true;
      if (st.only && !st.only.includes(t.sh.type)) return true;
      if (st.not && st.not.includes(t.sh.type)) return true;
      if (c.includes("frightened") && units.some(v => v.team === t.team && v.sh.traits.courage && canAct(v) && ud(v, t) <= auraOf(v))) return true;
      if ((st.charm || c.includes("charmed")) && units.some(v => v.team === t.team && v.sh.traits.devotion && canAct(v) && ud(v, t) <= auraOf(v))) return true;
      return c.some(k => t.sh.ci.includes(k === "fleeing" ? "frightened" : k)) || (st.charm && t.sh.ci.includes("charmed"));
    }
    const resist = (t, st, src) => { t.proof = Object.assign({}, t.proof, { [src.i + st.name]: 1 }); };
    function addStatus(src, t, st, conc, dc, magic) {
      if (immuneTo(t, st, src)) return false;
      const old = t.st.find(s => s.key === (st.key || st.name));
      if (old) { if (st.temp) t.temp = Math.max(t.temp, roll(R, st.temp)); if (st.until || !conc) { old.left = Math.max(old.left, st.rounds || 1); old.src = src; } return false; }
      const se = st.saveEnds || st.saveHurt;
      t.st.push({
        id: ++sid, key: st.key || st.name, name: st.name, conds: st.conds || [], mods: st.mods || {}, src, left: st.rounds || 10,
        until: st.until || "srcStart", save: se ? { stat: typeof se === "string" ? se : st.saveStat || "wis", dc: st.dc || dc || 10 } : null,
        endOnDmg: st.endOnDmg, saveHurt: st.saveHurt, shrug: st.shrug, wake: st.wake, escape: st.escape, dot: st.dot, once: st.once, bound: st.bound, conc: conc || 0, born: tick, tempTurn: st.tempTurn, worsen: st.worsen, aura: st.aura, frail: st.frail, images: st.images,
        crash: st.crash, brute: byStrength(st), magic: !!magic
      });
      if (st.temp) t.temp = Math.max(t.temp, roll(R, st.temp));
      if (t.st.some(s => s.conds.some(c => COND[c].noAct && !COND[c].keep))) dropConc(t, "incapacitated");
      if ((st.conds || []).includes("banished")) {                            // whoever it held is free, and so is it
        for (const v of units) for (const s of v.st.slice()) if (s.src === t && (s.bound || s.conds.includes("grappled"))) removeStatus(v, s, "it is gone");
        for (const s of t.st.slice()) if (s.src !== t && s.conds.includes("grappled")) removeStatus(t, s, "it is gone");
      }
      if (flag(t, "noAct") || flag(t, "noMove")) t.st = t.st.filter(s => !(s.src === t && s.mods.disAgainst && s.mods.saveAdv && s.mods.saveAdv.includes("dex")));   // no dodging while stunned or held
      return true;
    }

    /* --- damage and healing --- */
    function factor(t, type, magical, weapon) {
      const nm = PHYS.has(type) && !magical && weapon !== false;
      const S = t.sh;
      if (S.imm.includes(type) || (nm && S.imm.includes("nonmagical"))) return 0;
      let f = 1;
      if (S.res.includes(type) || (nm && S.res.includes("nonmagical"))) f = 0.5;
      else for (const s of t.st) if (s.mods.resist && (s.mods.resist.includes(type) || s.mods.resist.includes("all") || (nm && s.mods.resist.includes("nonmagical")))) { f = 0.5; break; }
      if (f === 1 && hasCond(t, "petrified")) f = 0.5;                                  // stone is hard to hurt
      if (type === "fire" && f === 1 && swims(t) && inWater(t)) f = 0.5;                  // under the surface
      if (S.vuln.includes(type)) f *= 2;
      return f;
    }
    function note(src, ab, d) {
      const b = src.S.by[ab] = src.S.by[ab] || { uses: 0, dmg: 0, hits: 0 };
      b.dmg += d; b.hits++;
    }
    /* parts: [[amount, type], ...] already rolled. Returns hit points actually lost. */
    function hurt(src, t, parts, o) {
      if (t.dead || banished(t)) return 0;
      if (t.sh.rx.brace && src && !o.raw) parts = braced(src, t, parts, o);
      let total = 0, types = [], fire = false, drink = 0;
      for (const [amt, type] of parts) {
        let f = o.raw ? 1 : factor(t, type, o.magical, o.weapon);
        if (f === 0.5 && src && src.sh.traits.pierce && !o.weapon && src.sh.traits.pierce.includes(type)) f = 1;
        if (f === 0 && type === t.sh.traits.absorb) drink += Math.floor(Math.max(0, amt));
        const v = Math.floor(Math.max(0, amt) * f);
        if (f < 1) {
          const lost = Math.floor(amt) - v, st = t.st.find(s => s.mods.resist);
          if (st && f === 0.5 && !t.sh.res.includes(type)) st.src.S.prevented += Math.min(lost, t.hp);
          else if (src) src.S.resisted += lost;
        }
        total += v;
        if (v > 0) { types.push(type); if (src && src.team !== t.team) t.S.types[type] = (t.S.types[type] || 0) + v; if (t.sh.traits.regen && t.sh.traits.regen.stop.includes(type)) t.stopRegen = true; if (type === "radiant") fire = true; }
      }
      if (drink > 0) healUp(t, t, drink, "absorbing it");
      if (t.down) {   // hitting someone who is dying
        if (total > 0) { t.df += o.crit ? 2 : 1; if (t.stable) { t.stable = false; t.ds = 0; } if (t.df >= 3) die(t); }
        return 0;
      }
      const soak = Math.min(t.temp, total);
      t.temp -= soak;
      if (t.base) {                                                         // a borrowed body takes it first
        const x = total - soak, took = Math.min(t.hp, x), rest = x - took; t.hp -= took;
        if (src && src.team !== t.team) { t.hitTick = tick; src.S.dmg += took + soak; note(src, o.name || "Other", took + soak); }
        ev("dmg", t, t.name + " takes " + total + (types.length ? " " + [...new Set(types)].join(" and ") : "") + " damage" + (o.name ? " from " + o.name : "") + (o.note || "") + " (in beast shape).", { d: total, ty: types[0] });
        if (t.hp <= 0) { unform(t, "beaten out of shape"); if (rest > 0) hurt(src, t, [[rest, types[0] || "force"]], Object.assign({}, o, { raw: 1 })); }
        if (total > 0 && on(t)) jolt(t, total, o.darts, src);
        return took;
      }
      const before = t.hp, eff = Math.min(before, total - soak);
      t.hp -= total - soak;
      t.S.taken += eff;
      if (src && src.team !== t.team) t.hitTick = tick;
      if (src && src.team !== t.team) { src.S.dmg += eff + soak; src.S.over += total - soak - eff; note(src, o.name || "Other", eff + soak); }
      if (total > 0) for (const s of t.st.slice()) if (s.endOnDmg) removeStatus(t, s, "took damage"); else if (s.saveHurt && t.hp > 0 && s.src !== t && save(t, s.save.stat, s.save.dc, { conds: s.conds, magic: s.magic })) { removeStatus(t, s, "the pain breaks it"); if (s.shrug) resist(t, s, s.src); }
      const label = t.name + " takes " + total + (types.length ? " " + [...new Set(types)].join(" and ") : "") + " damage" + (o.name ? " from " + o.name : "") + (o.note || "") + ".";
      if (t.hp <= 0 && t.sh.phase && t.sh.phase.at === 0 && !t.used.phase) { t.hp = 1; ev("dmg", t, label, { d: total, ty: types[0] }); phase(t); return eff; }
      if (t.hp <= 0) {
        const tr = t.sh.traits;
        if (tr.undeadFort && !fire && !o.crit && 1 + Math.floor(R() * 20) + t.sh.sv.con >= 5 + total) { t.hp = 1; ev("dmg", t, label + " It refuses to fall.", { d: total, ty: types[0] }); return eff; }
        if (tr.relentless && !t.used.relentless) { t.used.relentless = 1; t.hp = 1; if (tr.orcFury) t.spite = 1; ev("dmg", t, label + " It fights on at 1 hit point.", { d: total, ty: types[0] }); return eff; }
        if (tr.relentlessRage && -t.hp < t.max && t.st.some(s => s.key === "Rage")) {      // Relentless Rage: harder every time
          const was = t.hp, dc = 10 + 5 * (t.used.fury || 0); t.used.fury = (t.used.fury || 0) + 1; t.hp = 1;
          if (save(t, "con", dc, { quiet: 1 })) { ev("dmg", t, label + " Rage keeps it standing at 1 hit point (DC " + dc + ").", { d: total, ty: types[0] }); return eff; }
          t.hp = was;
        }
        const left = -t.hp;
        t.hp = 0;
        if (src && src.team !== t.team) { src.S.kills++; if (src.sh.traits.killTemp) src.temp = Math.max(src.temp, src.sh.traits.killTemp); }
        ev("dmg", t, label, { d: total, ty: types[0] });
        if (t.sh.kind === "pc" && left < t.max && !rules.suddenDeath) fall(t); else die(t);
        return eff;
      }
      ev("dmg", t, label, { d: total, ty: types[0] });
      if (t.sh.phase && !t.used.phase && t.hp <= t.max * t.sh.phase.at) phase(t);
      const sp = t.sh.traits.split;
      if (sp && t.hp >= 10 && types.some(x => sp.includes(x)) || sp && t.hp >= 10 && parts.some(q => sp.includes(q[1]) && q[0] > 0)) divide(t);
      if (total > 0) jolt(t, total, o.darts, src);
      return eff;
    }
    /* Holding on to a spell through pain. Every dart of a Magic Missile is a hit of its own. */
    function jolt(t, total, darts, src) {
      const dc = Math.max(10, Math.floor(total / (darts || 1) / 2));
      for (let i = 0; i < (darts || 1) && t.conc; i++) if (!save(t, "con", dc, { quiet: 1, conc: 1, harry: src && src.team !== t.team && src.sh.traits.mageSlayer })) dropConc(t, "failed a DC " + dc + " save");
    }
    /* A boss changes for the second half of the fight, once. */
    function phase(t) {
      const p = t.sh.phase; t.used.phase = 1; ev("phase", t, t.name + ": " + p.name + "! " + p.text + ".");
      if (p.shed) for (const s of t.st.slice()) if (s.src.team !== t.team) removeStatus(t, s, "shaken off");
      if (p.heal) { t.down = false; healUp(t, t, Math.floor(t.max * p.heal), p.name); }
      if (p.temp) t.temp = Math.max(t.temp, Math.floor(t.max * p.temp));
      if (p.status) addStatus(t, t, p.status);
      for (const a of t.sh.abilities) if (a.use && a.use.recharge) t.ready[a.id] = true;
      if (p.summon) summon(t, { name: p.name, summon: p.summon }, 0, 0);
      if (p.burst) for (const v of foes(t)) if (ud(t, v) <= p.burst.radius && seeFrom(t.x, t.y, t.n, v, THROUGH) !== 1) { const ok = save(v, p.burst.save.stat, p.burst.save.dc, {}); hurt(t, v, p.burst.dmg.map(([d, ty]) => [Math.floor(roll(R, d) * (ok ? 0.5 : 1)), ty]), { name: p.name, magical: true, weapon: false }); }
    }
    /* Oozes that split: two bodies with half the hit points each, one size smaller. */
    function divide(t) {
      if (units.filter(v => v.team === t.team).length >= 24 || (t.gen || 0) >= 2) return;
      const half = Math.floor(t.hp / 2), kid = Object.assign({}, t, { i: units.length, name: t.name + " (split " + units.length + ")", st: [], used: {}, ready: {}, gen: (t.gen || 0) + 1, conc: null, parent: t.parent || t, react: 0, wait: round, _snap: null });
      const n = t.gen ? t.n : Math.max(1, t.n - 1);
      t.gen = (t.gen || 0) + 1; t.n = kid.n = n; t.hp = kid.hp = half;
      units.push(kid); nudge(kid);
      if (!free(kid, kid.x, kid.y)) { units.pop(); t.hp = half * 2; return; }
      order.push(kid);
      ev("spawn", kid, t.name + " splits in two.", { unit: { i: kid.i, name: kid.name, id: kid.sh.id, team: kid.team, n }, resize: [t.i, n] });
    }
    /* --- changing shape: a second body with its own hit points. Damage past them carries over. --- */
    function room(u, n) { const b = Object.assign({}, u, { n }); for (let r = 0; r < 3; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (Math.max(Math.abs(dx), Math.abs(dy)) === r && fits(b, u.x + dx, u.y + dy) && !units.some(v => v !== u && !v.dead && !v.down && v.x >= 0 && overlap(u.x + dx, u.y + dy, n, v))) return [u.x + dx, u.y + dy]; return null; }
    /* The best body a friend could be given, as [worth, form]. It needs room, and enough experience behind it. */
    function formFor(t, ab) {
      if (t.base || t.summoner || banished(t)) return null;
      let b = null, lv = t.sh.level || t.sh.cr || 0;
      for (const f of ab.shape.list) { if (f.cr > lv) continue; const v = vForm(t, f); if (v > (b ? b[0] : 0) && room(t, f.n)) b = [v, f]; }
      return b;
    }
    function vForm(u, f) {
      let slots = 0; for (let l = 1; l <= 9; l++) slots += (u.pools["slot" + l] || 0) > 0 ? l : 0;
      const n = Math.max(1.5, est()), press = foes(u).reduce((a, e) => a + e.sh.threat, 0) / Math.max(1, mates(u).length), can = u.sh.threat * (slots ? 1 : 0.45);
      return Math.min(f.hp, press * n * 1.2) * (u.hp < u.max * 0.5 ? 0.9 : 0.6) + (f.threat - can) * n * 0.8;
    }
    function become(u, f) {
      const at = room(u, f.n); if (!at) return;
      u.base = { sh: u.sh, hp: u.hp, max: u.max, n: u.n, temp: u.temp }; u.sh = f; u.hp = u.max = f.hp; u.n = f.n; [u.x, u.y] = at; lookKey = "";
      u.move = Math.max(0, Math.min(speedOf(u), u.move + Math.floor((Math.max(f.speed, f.fly || 0) - Math.max(u.base.sh.speed, u.base.sh.fly || 0)) / 5)));
      ev("form", u, u.name + " turns into a " + f.shape.toLowerCase() + ".", { form: [u.max, u.n, f.shape] }); enter(u);
    }
    function unform(u, why) {
      const b = u.base; if (!b) return; u.base = null; u.sh = b.sh; u.hp = b.hp; u.max = b.max; u.n = b.n; lookKey = "";
      const held = u.st.find(s => s.key === "Beast form"); if (held) { u.st.splice(u.st.indexOf(held), 1); endConc(held.src, held.conc); }
      if (why) ev("form", u, u.name + " turns back (" + why + ").", { form: [u.max, u.n, ""] });
    }
    /* --- summoning --- */
    function vanish(v, txt) {
      v.dead = v.gone = true; v.down = false; v.hp = 0; v.st = [];
      if (v.conc) dropConc(v);
      for (const w of units) for (const q of w.st.slice()) if (q.src === v && (q.bound || q.conds.includes("charmed") || q.conds.includes("grappled"))) w.st.splice(w.st.indexOf(q), 1);
      ev("gone", v, txt || v.name + " disappears.");
    }
    const crowd = team => units.filter(v => v.team === team && !v.dead).length;
    /* The dead body a "raise the dead" ability would use, if there is one close by. */
    const bodyFor = (u, m) => units.find(v => v.dead && !v.gone && !v.raised && m.corpse.includes(v.sh.type) && ud(u, v) <= m.range + u.move * 5) || null;
    /* Which of the offered groups helps most right now: enough bodies to matter, tough enough to last. */
    function pickSummon(u, ab, slot) {
      const m = ab.summon, room = 30 - crowd(u.team), turns = Math.max(0.6, est() - 0.4);
      if (m.max && units.filter(v => v.summoner === u && v.by === ab.name && !v.dead).length >= m.max) return null;
      if (m.corpse && !bodyFor(u, m)) return null;
      let b = null;
      for (const [sh, count, need] of m.list) {
        if (need && slot < need) continue;
        const k = Math.min(count, room); if (k < 1) continue;
        const v = k * (sh.threat * turns * 0.75 + Math.min(sh.hp, 60) * 0.12);
        if (!b || v > b.v) b = { sh, k, v };
      }
      return b;
    }
    function summon(u, ab, slot, conc) {
      const m = ab.summon, b = pickSummon(u, ab, slot);
      if (!b) return;
      const F = foes(u), body = m.corpse ? bodyFor(u, m) : null, made = [];
      if (body) body.raised = 1;
      for (let i = 0; i < b.k; i++) {
        addUnit(b.sh, u.team, b.sh.name + " (summoned " + (units.filter(v => v.summoner).length + 1) + ")");
        const kid = units[units.length - 1], ground = terrain(kid.n, gait(kid)), c = body || u, R0 = Math.min(Math.max(W, H), Math.ceil((body ? 10 : m.range) / 5) + 1);
        let at = null, bs = 1e9;
        for (let y = Math.max(0, c.y - R0); y <= Math.min(H - 1, c.y + R0); y++) for (let x = Math.max(0, c.x - R0); x <= Math.min(W - 1, c.x + R0); x++) {
          if (ground[y * W + x] !== 1 && ground[y * W + x] !== 2 || !free(kid, x, y) || (solid && !gap(kid, x, y)) || (!body && dist(x, y, kid.n, u.x, u.y, u.n) > m.range)) continue;
          let near = 99; for (const e of F) near = Math.min(near, dist(x, y, kid.n, e.x, e.y, e.n));
          const s = body ? dist(x, y, kid.n, body.x, body.y, body.n) : Math.abs(near - (kid.sh.ranged ? 30 : 5)) + dist(x, y, kid.n, u.x, u.y, u.n) * 0.1;
          if (s < bs && seeFrom(x, y, kid.n, u) !== 1) { bs = s; at = [x, y]; }
        }
        if (!at) { units.pop(); break; }
        kid.x = at[0]; kid.y = at[1]; kid.summoner = u; kid.by = ab.name; kid.from = conc; kid.until = round + (m.rounds || 10);
        for (const st of kid.sh.always || []) addStatus(kid, kid, st);
        for (const z of kid.sh.innate || []) { zones.push(Object.assign({ src: kid, left: 999, hit: {}, innate: 1, follow: 1 }, z)); rezone(); }
        // It acts right after whoever called it, or at the end of the round when called on someone else's turn.
        if (u === acting) order.splice(order.indexOf(u) + 1 + made.length, 0, kid); else { order.push(kid); kid.wait = round; }
        made.push(kid);
        ev("spawn", kid, i ? "" : u.name + (body ? " raises " + body.name + " as a " + b.sh.name.toLowerCase() : " calls " + (b.k > 1 ? b.k + " x " : "") + b.sh.name.toLowerCase()) + ".", { unit: { i: kid.i, name: kid.name, id: kid.sh.id, team: kid.team, n: kid.n, max: kid.max } });
      }
      u.S.called = (u.S.called || 0) + made.length;
      return made.length;
    }
    function fall(t) {
      t.down = true; t.ds = t.df = 0; t.S.downs++;
      dropConc(t, "fell unconscious");
      // What was done to it lasts. Its own stances and Rage end, and whoever held it lets go.
      t.st = t.st.filter(s => s.conc || (!s.aura && !s.bound && !s.conds.includes("prone") && !s.conds.includes("grappled") && s.key !== "Rage" && s.key !== "Hidden" && (s.src.team !== t.team || (s.left > 1 && (s.until === "srcStart" || s.until === "tgtEnd")))));
      ev("down", t, t.name + " falls unconscious.");
    }
    function die(t) {
      if (t.base) unform(t);
      if (goal && t.sh.role === "vip") done = 1; else if (goal && t.sh.role === "ritual") done = 0;
      t.dead = true; t.down = false; t.hp = 0; t.died = round;
      if (t.from) endConc(t.summoner, t.from);
      const boom = t.sh.traits.deathBurst;
      dropConc(t);
      for (let i = zones.length - 1; i >= 0; i--) if (zones[i].src === t && zones[i].follow) { zones.splice(i, 1); rezone(); }
      for (const v of units) for (const s of v.st.slice()) if (s.src === t && s.conds.includes("grappled")) removeStatus(v, s);
      for (const v of units) for (const s of v.st.slice()) if (s.src === t && (s.bound || s.conds.includes("charmed"))) removeStatus(v, s);
      const held = t.st.filter(s => s.conc);
      t.st = [];
      for (const s of held) endConc(s.src, s.conc);
      ev("dead", t, t.name + (t.sh.kind === "pc" ? " dies." : " is defeated."));
      if (boom) {
        const near = units.filter(v => !v.dead && v !== t && ud(v, t) <= boom.radius), rolled = boom.dmg.map(([s, ty]) => [roll(R, s), ty]);
        if (near.length) ev("cast", t, t.name + " bursts.", { ty: boom.dmg[0] && boom.dmg[0][1], cells: events ? pack(auraCells(t, boom.radius)) : undefined });
        for (const v of near) resolveSave(t, v, { name: "Death Burst", save: Object.assign({ half: boom.half }, boom.save), dmg: boom.dmg, status: boom.status, magical: true }, rolled, 0);
      }
    }
    function healUp(src, t, amt, name) {
      if (t.dead || modAny(t, "noHeal") || banished(t)) return 0;
      const h = Math.min(amt, t.max - t.hp), was = t.down;
      t.hp += h;
      if (was && h > 0) {
        t.down = false; t.ds = t.df = 0;
        if (!free(t, t.x, t.y)) nudge(t);
        lieDown(t);
      }
      if (src) { src.S.heal += h; }
      if (h > 0) ev("heal", t, t.name + " regains " + h + " hit points" + (name ? " from " + name : "") + (was ? " and wakes up." : "."), { d: h });
      return h;
    }
    function nudge(u) {
      for (let r = 1; r < 6; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++)
        if (fits(u, u.x + dx, u.y + dy) && free(u, u.x + dx, u.y + dy)) { u.x += dx; u.y += dy; return; }
    }

    /* --- saving throws --- */
    function saveBonus(t, stat) {
      let b = t.sh.sv[stat] + modSum(t, "saves") + (stat === "dex" ? modSum(t, "dexSave") : 0);
      for (const v of units) if (v.team === t.team && v.sh.traits.saveAura && canAct(v) && ud(v, t) <= auraOf(v)) { b += v.sh.traits.saveAura; break; }
      return b;
    }
    function saveAdv(t, stat, o) {
      let a = 0;
      if (o.magic && t.sh.traits.magicRes) a = 1;
      if (o.conds && t.sh.traits.saveAdv && o.conds.some(c => t.sh.traits.saveAdv.includes(c))) a = 1;
      if (o.conc && t.sh.traits.warCaster) a = 1;
      if (t.sh.traits.saveStatAdv && t.sh.traits.saveStatAdv.includes(stat)) a = 1;
      for (const s of t.st) if (s.mods.saveAdv && s.mods.saveAdv.includes(stat)) a = 1;
      if (stat === "dex" && (t.sh.traits.dangerSense)) a = 1;
      if (o.close && t.sh.traits.mageSlayer) a = 1;
      if (stat === "dex" && flag(t, "dexDis")) a--;
      if (o.harry) a--;
      return a;
    }
    function saveChance(t, stat, dc, o) {
      if ((stat === "str" || stat === "dex") && flag(t, "failStrDex")) return 0;
      let b = saveBonus(t, stat);
      for (const s of t.st) if (s.mods.saveDice) b += dice(s.mods.saveDice).avg;
      const p = clamp((21 - dc + b) / 20, 0, 1), a = saveAdv(t, stat, o || {});
      return a > 0 ? 1 - (1 - p) * (1 - p) : a < 0 ? p * p : p;
    }
    function save(t, stat, dc, o) {
      o = o || {}; o.stat = stat; o.dc = dc;
      if ((stat === "str" || stat === "dex") && flag(t, "failStrDex")) { o.txt = "cannot move"; return bigFail(t, o); }
      const a = saveAdv(t, stat, o);
      let d = d20(t);
      if (a) { const e = d20(t); d = a > 0 ? Math.max(d, e) : Math.min(d, e); }
      let v = d + saveBonus(t, stat) + (o.cover || 0), helped = null;
      for (const s of t.st) if (s.mods.saveDice) { const x = roll(R, s.mods.saveDice); if (v < dc && v + x >= dc) helped = s; v += x; }
      o.txt = "rolls " + v + " against DC " + dc;
      if (v >= dc) { if (helped && o.worth) helped.src.S.prevented += o.worth; return true; }
      if (t.sh.traits.ownLuck && o.severe && v + 10 >= dc && !t.used["own-luck"] && !ablate[t.team].noDaily) { t.used["own-luck"] = 1; v += roll(R, t.sh.traits.ownLuck); ev("buff", t, t.name + " leans on its patron's luck.", { ts: [t.i] }); if (v >= dc) { o.txt = "rolls " + v + " against DC " + dc; return true; } }
      return bigFail(t, o);
    }
    function bigFail(t, o) {
      const ind = t.sh.traits.indomitable;
      if (ind && o.severe && !o.again && (t.used.indomitable || 0) < ind && !ablate[t.team].noDaily) {
        t.used.indomitable = (t.used.indomitable || 0) + 1;
        const r = Object.assign({}, o, { again: 1 }), won = save(t, o.stat, o.dc, r);
        o.txt = "rerolls (Indomitable), " + r.txt; return won;
      }
      if (second(t, o.severe && !o.again)) { const r2 = Object.assign({}, o, { again: 1 }), won = save(t, o.stat, o.dc, r2); o.txt = "tries again, " + r2.txt; return won; }
      if (t.legRes > 0 && o.severe) { t.legRes--; o.txt = "uses a legendary resistance"; return true; }
      return false;
    }

    /* --- attacks --- */
    function edge(u, t, ab, d, first) {
      let adv = 0, dis = 0, aS = null, dS = null;
      const near = d <= 5;
      const watchful = t.sh.traits.watchful;                                   // no advantage for being unseen
      for (const s of u.st) for (const c of s.conds) { if (COND[c].atkDis) { dis = 1; dS = s; } if (COND[c].atkAdv && !watchful) { adv = 1; aS = s; } }
      for (const s of t.st) for (const c of s.conds) {
        if (COND[c].advAgainst) { adv = 1; aS = s; }
        if (COND[c].disAgainst) { dis = 1; dS = s; }
        if (c === "prone" || c === "unconscious") { if (near) { adv = 1; aS = s; } else { dis = 1; dS = s; } }
      }
      if (t.down) { if (near) adv = 1; }
      for (const s of u.st) { if (s.mods.advAtk && !(watchful && s.key === "Hidden") && (s.mods.advAtk !== "melee" || ab.melee)) { adv = 1; aS = s; } if (s.mods.disAtk) { dis = 1; dS = s; } }
      for (const s of t.st) { if (s.mods.advAgainst) { adv = 1; aS = s; } if (s.mods.disAgainst) { dis = 1; dS = s; } if (s.mods.vex && s.src === u) { adv = 1; aS = s; } }
      const T = u.sh.traits;
      if (T.packTactics && flankMate(u, t)) adv = 1;
      if (T.frenzy && t.hp < t.max && (ab.melee || T.frenzy > 1)) adv = 1;
      if (rules.flanking && ab.melee && d <= Math.max(5, u.sh.reach) && flanked(u, u.x, u.y, t, t)) adv = 1;
      if (ab.vsGrappled && hasCond(t, "grappled")) adv = 1;
      if (!ab.melee && !T.closeShot && units.some(v => v.team !== u.team && canAct(v) && v.sh.reach && ud(v, u) <= 5)) dis = 1;
      if (ab.long && d > ab.range) dis = 1;
      if (M.wet && ab.weapon && !u.sh.swim && inWater(u) && !(ab.dmg && ab.dmg[0] && ab.dmg[0][1] === "piercing")) dis = 1;   // swinging a blade while treading water
      if (M.light === "dark") {
        const eye = (p, q, dd) => (p.sh.dark || 0) >= dd || (p.sh.blind || 0) >= dd;
        if (!eye(u, t, d)) dis = 1;
        if (!watchful && !eye(t, u, d)) adv = 1;
      }
      if (M.light === "sun" && T.sunlight) dis = 1;
      if (adv && t.sh.traits.elusive && canAct(t)) adv = 0;                    // Elusive
      return { a: adv - dis, aS: adv && !dis ? aS : null, dS: dis && !adv ? dS : null };
    }
    /* House rule: an ally on the exact opposite side, also close enough to strike. */
    function flanked(u, x, y, b, t) {
      const side = (px, py, n) => [px + n <= b.x ? -1 : px >= b.x + b.n ? 1 : 0, py + n <= b.y ? -1 : py >= b.y + b.n ? 1 : 0], [sx, sy] = side(x, y, u.n);
      if (!sx && !sy) return false;
      for (const v of units) if (v !== u && v !== t && v.team === u.team && canAct(v) && v.sh.oa && dist(v.x, v.y, v.n, b.x, b.y, b.n) <= v.sh.reach) { const [qx, qy] = side(v.x, v.y, v.n); if (qx === -sx && qy === -sy) return true; }
      return false;
    }
    const flankMate = (u, t) => units.some(v => v !== u && v.team === u.team && canAct(v) && ud(v, t) <= 5);
    function bonusOn(u) { let b = modSum(u, "atk"); for (const s of u.st) if (s.mods.atkDice && !s.once) b += dice(s.mods.atkDice).avg; return b; }
    /* Elven Accuracy: a third die when there is advantage, for anything that does not lean on Strength. */
    const keen = (u, ab) => u.sh.traits.keenEye && (ab.finesse || ab.spell != null);
    /* Dice of spells that never roll low: Elemental Adept counts a 1 as 2, Hellfire Caster rolls it again. */
    const lowOf = (u, ab, ty) => ab.spell == null ? 0 : u.sh.traits.pierce && u.sh.traits.pierce.includes(ty) ? 2 : u.sh.traits.hellfire && ty === "fire" ? -1 : 0;
    function hitChance(u, t, ab, d, cov) {
      const p = clamp((21 - (acOf(t) + (cov === 3 && !ab.noCover ? 2 : 0) - ab.attack - bonusOn(u))) / 20, 0.05, 0.95), e = edge(u, t, ab, d);
      return e.a > 0 ? 1 - (1 - p) * (1 - p) * (keen(u, ab) ? 1 - p : 1) : e.a < 0 ? p * p : p;
    }
    /* Extra dice that ride on a weapon hit. */
    function extraDice(u, t, ab, e, d) {
      const T = u.sh.traits, x = [];
      if (ab.vs && ab.vs[0].some(k => t.sh.type.startsWith(k))) x.push([ab.vs[1], ab.vs[2]]);
      if (!ab.weapon) return x;
      const base = ab.dmg && ab.dmg[0] ? ab.dmg[0][1] : "bludgeoning";
      if (ab.advDmg && e.a > 0) x.push(ab.advDmg);
      if (T.sneak && ab.finesse && u.onceTag !== tick && e.a >= 0 && (e.a > 0 || flankMate(u, t))) x.push([T.sneak, base, "once"]);
      if (T.martialAdv && u.onceTag !== tick && flankMate(u, t)) x.push([T.martialAdv, base, "once"]);
      if (T.divineStrike && u.onceTag !== tick) x.push([T.divineStrike[0], T.divineStrike[1], "once"]);
      if (T.improvedSmite && ab.melee) x.push([T.improvedSmite, "radiant"]);
      if (T.hitDie && u.onceTag !== tick && (!T.hurtOnly || t.hp < t.max)) x.push([T.hitDie, base, "once"]);
      for (const s of u.st) if (s.mods.dmg && (!s.mods.meleeOnly || ab.melee)) x.push([s.mods.dmg, s.mods.dmgType || base, null, s.src]);
      for (const s of t.st) if (s.mods.mark && s.src === u) x.push([s.mods.mark, base]);
      return x;
    }
    /* ---- reactions ----
       A creature has one a round. `decide` picks: tactics for the computer, a question for a person playing by hand. */
    const canReact = v => v.react > 0 && canAct(v) && !modAny(v, "noReact");
    /* opts is [{ id, name, note }]; pick is what the computer would do, or null to let it pass. */
    function decide(v, say, opts, pick) {
      if (!opts.length) return null;
      if (!byHand(v.team) || trial || quiet[v.team] || v.summoner) return pick;
      const c = script[si];
      if (!c) throw { ask: { u: v.i, t: v.team, round, react: { say, opts: opts.map(o => [o.id, o.name, o.note || ""]) }, list: [], reach: [], cover: () => [], legal: () => false } };
      si++;
      if (c[1] === "ai") { quiet[v.team] = 1; return pick; }
      if (c[1] === "auto") return pick;                                       // just this once, for someone who ran out of time
      return opts.find(o => o.id === c[1]) || null;
    }
    const reactors = (team, when, not) => units.filter(v => v.team === team && v !== not && v.sh.rx[when] && canReact(v));
    const ready = (v, when) => canReact(v) && v.sh.rx[when] ? v.sh.rx[when].filter(a => pickSlot(v, a) !== null) : [];
    const second = (u, yes) => { const T = u.sh.traits; if (!yes || !T.second || (u.used.second || 0) >= T.second || ablate[u.team].noDaily) return false; u.used.second = (u.used.second || 0) + 1; return true; };
    function took(v, a, sl, txt, t) { spend(v, a, sl || 0); v.react--; ev("cast", v, v.name + " " + txt, { rx: 1, ty: "magic", a: a.name, tg: t ? t.i : -1 }); }
    /* Turning a hit into a miss: the target first, then allies who can put the attacker off. */
    function reactShield(t, total, ab, u) {
      const say = u.name + "'s " + ab.name + " hits " + t.name + " (" + total + " against AC " + acOf(t) + ").";
      for (const v of t.sh.rx.hit && canReact(t) ? [t, ...reactors(t.team, "hit", t)] : reactors(t.team, "hit", t)) {
        const opts = [];
        for (const a of v.sh.rx.hit) {
          const sl = pickSlot(v, a), gap = total - acOf(t); if (sl === null) continue;
          if (a.special === "cut") { if (gap < dice(a.die).avg * 2 - 1 && (v === t || (a.range && ud(v, u) <= a.range && sees(v, u) !== 1))) opts.push({ id: a.id, name: a.name, a, sl, note: "-" + a.die + " to the roll" }); }
          else if (a.special === "parry" && a.bonus > gap && (v === t || (a.ally && ud(v, t) <= a.range)) && (a.far ? !ab.melee : ab.melee || a.any)) opts.push({ id: a.id, name: a.name, a, sl, note: "+" + a.bonus + " AC, so it misses" });
          else if (v !== t) continue;
          else if (a.special === "shield" && gap < 5) opts.push({ id: a.id, name: a.name, a, sl, note: "+5 AC, so it misses" });
        }
        const o = decide(v, say, opts, opts[0]); if (!o) continue;
        const a = o.a;
        if (a.special === "shield") { spend(v, a, o.sl); v.react--; addStatus(v, v, { name: "Shield", mods: { ac: 5 }, rounds: 1 }); ev("cast", v, v.name + " casts Shield.", { rx: 1 }); return 5; }
        if (a.special === "parry") { spend(v, a, o.sl); v.react--; ev("cast", v, v.name + (a.name === "Parry" ? " parries." : " uses " + a.name + "."), { rx: 1 }); if (a.counter && v === t) t.counter = 1; return a.bonus; }
        spend(v, a, 0); v.react--; const x = roll(R, a.die); ev("cast", v, v.name + " uses " + a.name + " (-" + x + ").", { rx: 1 }); return x;
      }
      return 0;
    }
    /* Making an attacker roll again: a halfling's second chance, or a lucky target's luck. Returns the die that now counts. */
    function unlucky(u, t, ab, die, crit) {
      const bad = crit || ab.avg >= 9 || ab.avg >= t.hp;
      for (const a of ready(t, "hit")) if (a.special === "reroll") {
        if (!decide(t, u.name + "'s " + ab.name + (crit ? " is a critical hit on " : " hits ") + t.name + ".", [{ id: a.id, name: a.name, note: "the attacker rolls again" }], bad ? {} : null)) continue;
        spend(t, a, 0); t.react--; ev("cast", t, t.name + " makes " + u.name + " roll again (" + a.name + ").", { rx: 1, soft: 1 }); return d20(u);
      }
      if (t.sh.traits.charmed && second(t, bad)) { ev("buff", t, t.name + " spends a luck point on " + u.name + "'s attack.", { ts: [t.i], soft: 1 }); return Math.min(die, d20(u)); }
      return die;
    }
    /* Pulling somebody else into the way of an attack. */
    function redirect(u, t, ab) {
      const a = ready(t, "swap")[0]; if (!a || t.st.some(s => s.bound)) return t;
      const near = units.filter(v => v !== t && v !== u && v.team === t.team && on(v) && v.n === t.n && ud(v, t) <= (a.range || 5) && !v.st.some(s => s.bound) && dist(u.x, u.y, u.n, t.x, t.y, t.n) <= rangeOf(u, ab));
      const v = near.sort((x, y) => x.sh.threat - y.sh.threat || x.hp - y.hp)[0]; if (!v) return t;
      const o = decide(t, u.name + " attacks " + t.name + " with " + ab.name + ".", [{ id: a.id, name: a.name, note: "swap places with " + v.name + ", who becomes the target" }], v.sh.threat * v.max <= t.sh.threat * t.max ? {} : null); if (!o) return t;
      took(t, a, 0, "uses " + a.name + ".", v); [t.x, t.y, v.x, v.y] = [v.x, v.y, t.x, t.y]; lookKey = ""; ev("blink", t, v.name + " takes " + t.name + "'s place."); return v;
    }
    /* A shield held in front of a friend, or a trick that startles the attacker: the attack has disadvantage. */
    function warded(u, t, ab, e) {
      if (e.a < 0) return null;
      for (const v of reactors(t.team, "ward")) {
        const a = ready(v, "ward")[0]; if (!a || (v === t ? !a.self || (a.near && ud(t, u) > a.near) : a.only || ud(v, t) > a.range) || (a.far && ab.melee) || sees(v, u) === 1) continue;
        if (!decide(v, u.name + " attacks " + t.name + " with " + ab.name + ".", [{ id: a.id, name: a.name, note: "the attack has disadvantage" + (a.save ? " unless the attacker saves" : "") }], ab.avg >= 3 ? {} : null)) continue;
        took(v, a, 0, (v === t ? "uses " : "covers " + t.name + " with ") + a.name + ".", t);
        if (a.save && save(u, a.save.stat, a.save.dc, { quiet: 1 })) { ev("save", u, u.name + " is not put off."); continue; }
        return v;
      }
      return null;
    }
    const sum = parts => parts.reduce((a, p) => a + p[0], 0);
    function trim(parts, k) { let c = 0; for (const p of parts) { const q = Math.min(p[0], k); p[0] -= q; k -= q; c += q; } return c; }
    /* Making a hit hurt less: the target's own tricks, then an ally stepping in. */
    function soak(u, t, ab, parts) {
      const T = t.sh.traits, used = {}, say = () => u.name + "'s " + ab.name + " is about to deal " + sum(parts) + " damage to " + t.name + " (" + t.hp + " hit points left).";
      while (t.react && canAct(t)) {
        const opts = [], all = sum(parts); if (all <= 0) return;
        if (T.deflect && !ab.melee && ab.weapon && !used.deflect) opts.push({ id: "deflect", name: "Deflect Missiles", note: "-" + T.deflect });
        if (T.uncanny && !used.uncanny) opts.push({ id: "uncanny", name: "Uncanny Dodge", note: "half damage" });
        const gs = T.stoneEndurance; if (gs && !used.stone && (t.used.stone || 0) < gs[1] && !ablate[t.team].noDaily) opts.push({ id: "stone", name: "Stone's Endurance", note: "-" + gs[0], shy: all < 8 });
        for (const a of ready(t, "soak")) if (!used[a.id] && !(a.melee && !ab.melee)) opts.push({ id: a.id, name: a.name, a, note: a.half ? "half damage" : "-" + a.die, shy: all < (a.half ? 8 : Math.max(5, dice(a.die).avg * 0.6)) && all < t.hp });
        const o = decide(t, say(), opts, opts.find(o => !o.shy)); if (!o) break;
        t.react--; used[o.id] = 1; let c;
        if (o.id === "deflect") { c = trim(parts, roll(R, T.deflect)); ev("cast", t, t.name + " deflects the missile.", { rx: 1 }); }
        else if (o.id === "uncanny") { c = 0; for (const p of parts) { const h = Math.floor(p[0] / 2); c += p[0] - h; p[0] = h; } ev("cast", t, t.name + " rolls with the blow and takes half (Uncanny Dodge).", { rx: 1, soft: 1 }); }
        else if (o.id === "stone") { t.used.stone = (t.used.stone || 0) + 1; c = trim(parts, roll(R, gs[0])); }
        else { spend(t, o.a, 0); if (o.a.half) { c = 0; for (const p of parts) { const h = Math.floor(p[0] / 2); c += p[0] - h; p[0] = h; } } else c = trim(parts, roll(R, o.a.die)); ev("cast", t, t.name + " uses " + o.name + " (-" + c + " damage).", { rx: 1 }); }
        t.S.prevented += Math.min(c, t.hp);
      }
      for (const v of reactors(t.team, "guard", t)) {
        const a = ready(v, "guard")[0], all = sum(parts); if (!a || all <= 0 || ud(v, t) > a.range || t.down || (a.dire && all < t.hp)) continue;
        if (!decide(v, say(), [{ id: a.id, name: a.name, note: a.take ? v.name + " takes " + (a.dire ? "all" : "half") + " of it instead" : a.half ? "half damage" : "-" + a.die }], a.dire ? (v.sh.threat <= t.sh.threat ? {} : null) : all >= Math.min(8, Math.max(4, t.hp * 0.3)) && !(a.take && v.hp < all) ? {} : null)) continue;
        if (a.take) { let c = 0; const share = []; for (const p of parts) { const h = a.dire ? 0 : Math.floor(p[0] / 2); share.push([p[0] - h, p[1]]); c += p[0] - h; p[0] = h; } took(v, a, 0, "takes " + (a.dire ? "" : "half ") + "the blow for " + t.name + ".", t); v.S.prevented += Math.min(c, t.hp); hurt(u, v, share, { name: ab.name, magical: true }); }
        else { const c = trim(parts, a.half ? Math.ceil(all / 2) : roll(R, a.die)); took(v, a, 0, "uses " + a.name + " on " + t.name + " (-" + c + " damage).", t); v.S.prevented += Math.min(c, t.hp); }
      }
    }
    const ELEM = ["acid", "cold", "fire", "lightning", "thunder"];
    function braced(u, t, parts, o) {
      const a = ready(t, "brace")[0], types = a && (a.types || ELEM), x = a ? parts.reduce((k, p) => k + (types.includes(p[1]) ? p[0] * factor(t, p[1], true) : 0), 0) : 0;
      if (x < 1 || t.down || !decide(t, t.name + " is about to take " + Math.floor(x) + " " + parts.find(p => types.includes(p[1]))[1] + " damage" + (o.name ? " from " + o.name : "") + " (" + t.hp + " hit points left).", [{ id: a.id, name: a.name, note: "half of it" }], x >= 8 || x >= t.hp ? {} : null)) return parts;
      took(t, a, 0, "uses " + a.name + "."); t.S.prevented += Math.min(t.hp, Math.ceil(x / 2)); return parts.map(p => types.includes(p[1]) ? [Math.floor(p[0] / 2), p[1]] : p);
    }
    /* Hitting back once hurt, getting away, or an ally making the attacker pay. */
    function answer(u, t, ab, near) {
      if (t.spite) {                                                         // refusing to fall, and striking back for it
        t.spite = 0; const w = on(t) && on(u) && canReact(t) && t.sh.abilities.find(a => a.weapon && a.attack != null && !a.multi && !a.item && !a.passive && ud(t, u) <= a.range);
        if (w) { t.react--; ev("buff", t, t.name + " strikes back in fury.", { ts: [t.i], rx: 1, soft: 1 }); strike(t, u, w, { rx: 1 }); }
      }
      if (on(t) && canReact(t)) {
        const opts = [], d = ud(u, t), say = u.name + " has hurt " + t.name + " with " + ab.name + " (" + t.hp + " hit points left).";
        if (on(u)) {
          if (t.sh.traits.retaliation && near && d <= 5 && t.sh.oa) opts.push({ id: "retaliation", name: "Retaliation", note: "strike back with " + t.sh.oa.name });
          for (const a of ready(t, "rebuke")) if (d <= a.range && !(a.melee && !near) && sees(t, u) !== 1) { const sl = pickSlot(t, a); opts.push({ id: a.id, name: a.name, a, sl, note: (a.dmg ? a.dmg.map(q => q.join(" ")).join(" + ") + " damage" : a.status.name.toLowerCase() + " on a failed save") + (sl ? ", level " + sl + " slot" : ""), shy: sl > 2 && policy[t.team] !== "all" }); }
        }
        for (const a of ready(t, "slip")) if (a.teleport || !hasCond(t, "invisible")) opts.push({ id: a.id, name: a.name, a, note: a.teleport ? "appear up to " + a.teleport + " feet away, in the safest spot" : "turn invisible until the end of your next turn", shy: !(t.hp < t.max * (a.teleport ? 0.5 : 0.75) || (soft(t) && near)) });
        const o = decide(t, say, opts, opts.find(o => !o.shy));
        if (o && !o.a) { t.react--; ev("buff", t, t.name + " retaliates.", { ts: [t.i], rx: 1 }); strike(t, u, t.sh.oa); }
        else if (o && o.a.teleport) flit(t, o.a);
        else if (o && o.a.special === "fade") { took(t, o.a, 0, "fades from sight."); addStatus(t, t, o.a.status); }
        else if (o) { const a = o.a, up = o.sl > a.slot ? o.sl - a.slot : 0; took(t, a, o.sl, "answers with " + a.name + ".", u); const dm = (a.dmg || []).map(([s, ty], i) => [roll(R, s, false, lowOf(t, a, ty)) + (up && !i && a.up.dmg ? roll(R, times(a.up.dmg, up), false, lowOf(t, a, ty)) : 0), ty]); if (a.attack != null) strike(t, u, a, { rx: 1 }); else resolveSave(t, u, a, dm, 0); }
      }
      if (on(u)) for (const v of reactors(t.team, "avenge", t)) {
        const a = ready(v, "avenge")[0]; if (!on(u)) break; if (!a || !v.sh.oa || ud(v, u) > v.sh.reach || sees(v, u) === 1) continue;
        if (decide(v, u.name + " has struck " + t.name + ", within reach of " + v.name + ".", [{ id: a.id, name: a.name, note: "strike " + u.name + " with " + v.sh.oa.name }], {})) { took(v, a, 0, "makes " + u.name + " pay for it.", u); strike(v, u, v.sh.oa, { rx: 1 }); }
      }
    }
    const times = (s, n) => Array(n).fill(s).join("+");
    /* Appear on the square within range that is farthest from every enemy. */
    function flit(t, a) {
      let b = null, bs = -1; const F = foes(t), k = Math.ceil(a.teleport / 5);
      for (let y = Math.max(0, t.y - k); y <= Math.min(H - t.n, t.y + k); y++) for (let x = Math.max(0, t.x - k); x <= Math.min(W - t.n, t.x + k); x++) {
        if (!fits(t, x, y) || !free(t, x, y) || seeFrom(x, y, t.n, t) === 1) continue;
        const s = Math.min(60, ...F.map(f => dist(x, y, t.n, f.x, f.y, f.n))); if (s > bs) { bs = s; b = [x, y]; }
      }
      if (!b) return;
      took(t, a, 0, "uses " + a.name + "."); [t.x, t.y] = b; lookKey = ""; for (const s of t.st.slice()) if (s.bound || s.conds.includes("grappled")) removeStatus(t, s, "slipped away"); ev("blink", t, t.name + " reappears."); enter(t);
    }
    /* Making the most of an enemy's miss. */
    function riposte(u, t, d) {
      const a = ready(t, "missed")[0]; if (!a || !on(u) || !t.sh.oa || d > t.sh.reach) return;
      if (decide(t, u.name + " has missed " + t.name + ".", [{ id: a.id, name: a.name, note: a.save ? "shove back" : "strike back with " + t.sh.oa.name }], {})) { took(t, a, 0, "sees an opening.", u); if (a.save) resolveSave(t, u, a, [], 0); else strike(t, u, t.sh.oa, { rx: 1 }); }
    }
    /* Somebody casts a spell next to a creature trained to punish it. */
    function punish(u, ab) {
      for (const e of units) if (e.team !== u.team && e.sh.rx.breaker && on(u) && canReact(e) && e.sh.oa && ud(e, u) <= e.sh.reach && sees(e, u) !== 1) {
        const a = ready(e, "breaker")[0];
        if (a && decide(e, u.name + " casts " + ab.name + " within reach of " + e.name + ".", [{ id: a.id, name: a.name, note: "strike with " + e.sh.oa.name }], {})) { took(e, a, 0, "strikes at the caster.", u); strike(e, u, e.sh.oa, { rx: 1 }); }
      }
    }
    /* Somebody steps into reach of a braced weapon, or into the path of a readied attack. True if they were hit and cannot go on. */
    function greeted(u, was, flush) {
      for (const e of watch) {
        if (!on(u) || !canReact(e)) continue;
        const d = ud(e, u); let ab = null, name = "", id = "";
        if (e.readied && e.asked !== tick && d <= e.readied.range && sees(e, u) !== 1) { ab = e.readied; name = "Readied " + ab.name; id = "readied"; }
        else if (e.sh.rx.enter && e.sh.oa && was.get(e) > e.sh.reach && d <= e.sh.reach && sees(e, u) !== 1) { const a = ready(e, "enter")[0]; if (a) { ab = e.sh.oa; name = a.name; id = a.id; } }
        if (!ab || (hasCond(u, "invisible") && !e.sh.blind)) continue;
        flush(); if (id === "readied") e.asked = tick;
        if (!decide(e, u.name + " comes within reach of " + e.name + (id === "readied" ? "'s readied " + ab.name : "") + ".", [{ id, name, note: "strike with " + ab.name }], {})) continue;
        e.react--; if (id === "readied") e.readied = null; ev("buff", e, e.name + (id === "readied" ? " was waiting for this." : " uses " + name + "."), { ts: [e.i], rx: 1 }); e.S.did[id] = (e.S.did[id] || 0) + 1; strike(e, u, ab, { rx: 1 });
      }
      return !on(u) || !!flag(u, "noMove");
    }
    /* Weapon masteries: what a hit does on top. `more` is how many attacks are still to come, so nobody is pushed out of reach too early. */
    let more = 0;
    function mastered(u, t, ab) {
      const [k, n] = ab.mastery, say = x => ev("cond", t, t.name + " " + x + " (" + ab.name + ").");
      if (k === "cleave") {
        if (!ab.melee || u !== cur || u.cleaved === tick) return;
        const v = foes(u).filter(f => f !== t && ud(t, f) <= 5 && ud(u, f) <= ab.range && sees(u, f) !== 1).sort((x, y) => x.hp - y.hp)[0]; if (!v) return;
        u.cleaved = tick; const flat = ab.dmg[0][0].replace(/([+-]\d+)$/, (q, x) => { const y = +x - Math.max(0, u.sh.mods.str); return y > 0 ? "+" + y : y < 0 ? String(y) : ""; });
        ev("buff", u, u.name + " swings on at " + v.name + " (Cleave).", { ts: [u.i] }); strike(u, v, Object.assign({}, ab, { mastery: null, dmg: [[flat, ab.dmg[0][1]], ...ab.dmg.slice(1)] })); return;
      }
      if (!on(t)) return;
      if (k === "sap") { if (addStatus(u, t, { name: "Sapped", mods: { disAtk: 1 }, once: 1, rounds: 1 })) say("is sapped"); }
      else if (k === "vex") addStatus(u, t, { key: "Vexed " + u.i, name: "Vexed", mods: { vex: 1 }, rounds: 2 });
      else if (k === "slow") { if (t.sh.speed > 10 && addStatus(u, t, { name: "Hobbled", mods: { speed: (t.sh.speed - 10) / t.sh.speed }, rounds: 1 })) say("is slowed by 10 feet"); }
      else if (k === "topple") { if (!hasCond(t, "prone") && !immuneTo(t, PRONE_, u) && !save(t, "con", n, {}) && addStatus(u, t, PRONE_)) say("is knocked down"); }
      else if (k === "push" && !more && t.n <= 2 && !t.st.some(s => s.bound || s.conds.includes("grappled") || s.conds.includes("restrained"))) shove(u, t, 2);
    }
    const PRONE_ = { name: "Prone", conds: ["prone"], until: "stand", rounds: 99 };
    /* Nick: the off-hand strike is part of the Attack action, once a turn. */
    function nick(u, ab, t) {
      const q = rules.mastery && ab.cost === "action" && u === cur && u.nicked !== tick && (ab.id === "w" || (ab.multi && ab.multi.includes("w"))) && u.sh.by["off-hand"];
      if (!q || !q.mastery || q.mastery[0] !== "nick" || !on(u) || flag(u, "noAct")) return;
      const v = t && on(t) && ud(u, t) <= q.range ? t : foes(u).filter(f => ud(u, f) <= q.range && sees(u, f) !== 1).sort((x, y) => x.hp - y.hp)[0];
      if (v) { u.nicked = tick; strike(u, v, q, { rx: 1 }); }
    }
    let watch = [];
    const faceOf = ab => (/d(\d+)/.exec(ab.dmg[0][0]) || [0, 4])[1];
    function strike(u, t, ab, o) {
      o = o || {}; if (o.rx || ab.passive || ab.covered) u.S.did[ab.id] = (u.S.did[ab.id] || 0) + 1;
      if (t.sh.rx.swap && !o.rx) t = redirect(u, t, ab);
      const d = ud(u, t), cov = sees(u, t), e = edge(u, t, ab, d), T = u.sh.traits;
      const guard = warded(u, t, ab, e); if (guard) { e.a--; e.aS = null; e.dS = e.a < 0 ? { src: guard } : null; }
      const unseen = u.st.find(s => s.key === "Hidden"); if (unseen) u.st.splice(u.st.indexOf(unseen), 1);   // attacking gives it away
      reveal(u);
      if (rules.mastery) for (const s of t.st.slice()) if (s.mods.vex && s.src === u) t.st.splice(t.st.indexOf(s), 1);
      const r1 = d20(u), r2 = d20(u), r3 = e.a > 0 && keen(u, ab) ? d20(u) : 0;
      let die = e.a > 0 ? Math.max(r1, r2, r3) : e.a < 0 ? Math.min(r1, r2) : r1;
      for (const s of t.st.slice()) if (s.once && s.mods.advAgainst) t.st.splice(t.st.indexOf(s), 1);
      for (const s of u.st.slice()) if (s.once && (s.mods.disAtk || (s.mods.advAtk && !s.mods.dmg))) u.st.splice(u.st.indexOf(s), 1);
      let b = ab.attack + modSum(u, "atk"), helper = null;
      let ac = acOf(t) + (cov === 3 && !ab.noCover ? 2 : 0) + (t.sh.traits.multiDefense && t.hitBy === u.i + ":" + tick ? 4 : 0);
      for (const s of u.st) if (s.mods.atkDice && !s.once) { const x = roll(R, s.mods.atkDice); if (x > 0 && die + b < ac && die + b + x >= ac) helper = s; b += x; }
      const im = t.st.find(s => s.images > 0);                               // Mirror Image: the blow may land on a copy
      if (im && !u.sh.blind && !hasCond(u, "blinded") && 1 + Math.floor(R() * 20) >= [11, 8, 6][im.images - 1]) {
        const pop = die === 20 || (die !== 1 && die + b >= 10 + t.sh.mods.dex); if (pop) im.images--;
        ev("miss", u, u.name + " attacks " + t.name + " with " + ab.name + " and " + (pop ? "shatters a mirror image." : "misses."), { tg: t.i, a: ab.name });
        if (!im.images) removeStatus(t, im); return false;
      }
      let heavy = 0;                                                         // trading accuracy for weight, when the numbers favour it
      if (ab.weapon && !(ab.rider && (ab.rider.save || ab.rider.dmg)) && (ab.melee ? T.heavySwing && !ab.finesse : T.longShot)) { const p = clamp((21 + b - ac) / 20, 0.05, 0.95), q = clamp(p - 0.25, 0.05, 0.95), two = x => e.a > 0 ? 1 - (1 - x) * (1 - x) * (r3 ? 1 - x : 1) : e.a < 0 ? x * x : x; const w = extraDice(u, t, ab, e, d).reduce((n, [s]) => n + dice(s).avg, ab.avg), left = t.hp + t.temp; if (two(q) * Math.min(left, w + 10) > two(p) * Math.min(left, w)) { heavy = 10; b -= 5; } }   // everything a miss would waste counts, and nothing past the last hit point
      let total = die + b, crit = die >= (ab.weapon && u.sh.traits.critRange || 20), hit = crit || (die !== 1 && total >= ac);
      let slay = T.foeSlayer && u === cur && !o.rx && ab.attack != null && u.slayTag !== tick && T.foeSlayer.types.includes(t.sh.type) ? T.foeSlayer.n : 0;   // Foe Slayer: on the attack if that turns a miss into a hit, otherwise on the damage
      if (slay && !hit && die !== 1 && total + slay >= ac) { u.slayTag = tick; total += slay; slay = 0; hit = true; ev("buff", u, u.name + " knows this enemy, and the miss becomes a hit.", { ts: [u.i] }); }
      const insp = !hit && die !== 1 && u.st.find(s => s.once && s.mods.atkDice && s.mods.atkDice[0] !== "-" && total + dice(s.mods.atkDice).avg * 2 - 1 >= ac);
      if (!hit && u.sh.traits.strokeOfLuck && !u.used.luck && !ablate[u.team].noDaily) { u.used.luck = 1; hit = true; ev("buff", u, u.name + " uses Stroke of Luck.", { ts: [u.i] }); }
      if (!hit && T.prowess && ab.weapon && u.prowess !== tick) { u.prowess = tick; hit = true; ev("buff", u, u.name + " turns the miss into a hit.", { ts: [u.i] }); }
      if (!hit && !insp && second(u, ab.avg >= 4)) { const x = d20(u); ev("buff", u, u.name + " gets a second chance.", { ts: [u.i] }); die = x; crit = x >= (ab.weapon && T.critRange || 20); total = x + b; hit = crit || (x !== 1 && total >= ac); }
      if (insp) { total += roll(R, insp.mods.atkDice); removeStatus(u, insp); if (total >= ac) { hit = true; helper = insp; } }
      if (hit && !crit && ab.attack != null) { const s = reactShield(t, total, ab, u); if (s) { if (total < ac + s) { hit = false; t.S.prevented += ab.avg; } } }
      if (hit && ab.attack != null && (t.sh.rx.hit || t.sh.traits.charmed)) { const x = unlucky(u, t, ab, die, crit); if (x !== die) { total += x - die; die = x; crit = x >= (ab.weapon && T.critRange || 20); hit = crit || (x !== 1 && total >= ac); if (!hit) t.S.prevented += ab.avg; } }
      if (T.mobile && ab.melee && u === cur) t.brushed = u.i + ":" + tick;
      if (hit && !crit && d <= 5 && flag(t, "meleeCrit")) crit = true;
      if (hit && !crit && t.down && d <= 5) crit = true;
      if (ab.name) { const y = u.S.by[ab.name] = u.S.by[ab.name] || { uses: 0, dmg: 0, hits: 0 }; y.uses++; }
      if (!hit) {
        if (unseen && T.skulker && !ab.melee && on(u)) u.st.push(unseen);
        const wall = t.st.find(s => s.mods.ac > 0);
        if (wall && total >= ac - wall.mods.ac && die !== 1) wall.src.S.prevented += ab.avg;
        else if (e.dS && e.dS.src !== u && Math.max(r1, r2) + b >= ac) e.dS.src.S.prevented += ab.avg;
        ev("miss", u, u.name + (o.oa ? " strikes as " + t.name + " leaves" : " attacks " + t.name) + " with " + ab.name + ": " + total + " misses AC " + ac + ".", { tg: t.i, a: ab.name });
        if (rules.mastery && ab.mastery && ab.mastery[0] === "graze" && ab.mastery[1] > 0 && !t.dead) hurt(u, t, [[ab.mastery[1], ab.dmg[0][1]]], { name: ab.name, magical: ab.magical, weapon: true });
        if (t.counter) { t.counter = 0; if (on(u) && t.sh.oa && d <= t.sh.reach) strike(t, u, t.sh.oa, { rx: 1 }); }
        if (t.sh.rx.missed && ab.melee) riposte(u, t, d);
        return false;
      }
      if (crit && t.sh.traits.noCrit) crit = false;                          // adamantine
      if (crit) u.S.crits++;
      t.hitBy = u.i + ":" + tick;
      ev("hit", u, u.name + (o.oa ? " strikes as " + t.name + " leaves" : " attacks " + t.name) + " with " + ab.name + ": " + (crit ? "critical hit!" : total + " hits AC " + ac + "."), { tg: t.i, a: ab.name, rg: ab.melee ? 0 : 1, ty: ab.dmg && ab.dmg[0] && ab.dmg[0][1] });
      const parts = [], extras = extraDice(u, t, ab, e, d);
      if (crit && ab.critDmg && !["undead", "construct"].includes(t.sh.type)) extras.push(ab.critDmg);
      let assist = 0;
      for (const [s, ty] of ab.dmg || []) {
        const low = ab.melee && ab.weapon && T.greatWeapon ? 3 : lowOf(u, ab, ty), sharp = T.piercer && ab.weapon && !parts.length && ty === "piercing";
        if (sharp && u.pierced !== tick) { u.pierced = tick; parts.push([rollBest(R, s, crit, low), ty]); } else parts.push([roll(R, s, crit, low), ty]);
        if (sharp && crit) parts[0][0] += roll(R, "1d" + faceOf(ab));
      }
      if (T.orcFury && ab.weapon && !u.used["orc-fury"] && parts[0] && !ablate[u.team].noDaily) { u.used["orc-fury"] = 1; parts[0][0] += roll(R, "1d" + faceOf(ab)); ev("buff", u, u.name + " puts orcish fury into the blow.", { ts: [u.i], soft: 1 }); }
      if (T.savage && ab.weapon && u.savage !== tick && parts[0]) { u.savage = tick; parts[0][0] = Math.max(parts[0][0], roll(R, ab.dmg[0][0], crit)); }
      if (heavy && parts[0]) parts[0][0] += heavy;
      if (slay && parts[0]) { u.slayTag = tick; parts[0][0] += slay; }
      if (crit && rules.bigCrits) for (let i = 0; i < parts.length; i++) parts[i][0] = roll(R, ab.dmg[i][0]) + dice(ab.dmg[i][0]).max;
      if (crit && ab.melee && ab.weapon && u.sh.traits.brutal && parts[0]) parts[0][0] += roll(R, u.sh.traits.brutal + "d" + (/d(\d+)/.exec(ab.dmg[0][0]) || [0, 4])[1]);   // Brutal Critical
      if (ab.halfAt && u.hp <= u.max / 2 && parts[0]) parts[0][0] = Math.floor(parts[0][0] / 2);
      const sly = extras.some(x => x[2] === "once" && x[0] === T.sneak);
      for (const [s, ty, once, src] of extras) { const v = roll(R, s, crit); parts.push([v, ty]); if (once) u.onceTag = tick; if (src && src !== u) { src.S.assist += v; } }
      // Divine smite: spend a slot on a hit.
      if (u.sh.traits.smite && ab.weapon && ab.melee && !ablate[u.team].noDaily && t.hp > 8 && (policy[u.team] === "all" || crit)) {
        for (let l = 5; l >= 1; l--) if (u.pools["slot" + l] > 0) {
          u.pools["slot" + l]--; u.S.slots += l;
          const n = Math.min(5, l + 1) + (t.sh.type === "undead" || t.sh.type === "fiend" ? 1 : 0);
          parts.push([roll(R, n + "d8", crit), "radiant"]); ev("cast", u, u.name + " adds a divine smite."); break;
        }
      }
      if (ab.charge && u.moved >= 2 && u.onceTag !== tick) { u.onceTag = tick; parts.push([roll(R, ab.charge.dmg, crit), ab.dmg[0][1]]); if (!save(t, "str", ab.charge.dc, {})) addStatus(u, t, { name: "Prone", conds: ["prone"], until: "stand", rounds: 99 }); }
      if (t.sh.traits.plate && ab.weapon && !ab.magical) for (const p of parts) if (PHYS.has(p[1])) { p[0] = Math.max(0, p[0] - t.sh.traits.plate); break; }
      soak(u, t, ab, parts);
      const dealt = hurt(u, t, parts, { name: ab.name, magical: ab.magical || ab.spell != null, weapon: ab.weapon ? true : ab.spell != null ? false : true, crit, note: sly ? " with Sneak Attack" : "" });
      if (helper && helper.src !== u) helper.src.S.assist += dealt;
      else if (e.a > 0 && e.aS && e.aS.src !== u && e.aS.src.team === u.team && Math.min(r1, r2) !== 20 && r1 + b < ac) e.aS.src.S.assist += dealt;
      if (ab.lifesteal && dealt) healUp(u, u, Math.floor(dealt * ab.lifesteal), ab.name);
      const back = t.sh.traits.retaliate;
      if (back && d <= 5 && ab.melee && on(u)) hurt(t, u, [[roll(R, back[0]), back[1]]], { name: "touching " + t.name, magical: true });
      const flames = ab.melee && d <= 5 && on(u) && t.st.find(s => s.mods.scorch); if (flames) hurt(t, u, [[roll(R, flames.mods.scorch[0]), flames.mods.scorch[1]]], { name: "touching " + t.name, magical: true });
      if (ab.corrode && t.sh.metal && acOf(t) > 10 && !t.dead) { t.acLoss++; ev("cond", t, t.name + "'s armour corrodes: AC " + acOf(t) + "."); }
      if (ab.rider && !t.dead) applyRider(u, t, ab.rider, ab);
      if (crit && ab.critStatus && on(t)) addStatus(u, t, ab.critStatus);
      if (T.crusher && ab.weapon && u === cur && on(t) && ab.dmg && ab.dmg[0][1] === "bludgeoning" && u.crushed !== tick) { u.crushed = tick; u.crush = t; }
      if (ab.status && !ab.rider && !t.dead && !t.down) addStatus(u, t, ab.status, ab.conc ? u.conc && u.conc.id : 0, ab.status.dc, ab.spell != null || ab.magical);
      if (rules.mastery && ab.mastery && on(u)) mastered(u, t, ab);
      answer(u, t, ab, ab.melee || d <= 5);
      if (T.cleave && (crit || !on(t)) && ab.melee && u === cur && u.bon > 0 && on(u) && !o.rx) { const n = foes(u).filter(f => ud(u, f) <= ab.range && sees(u, f) !== 1).sort((x, y) => x.hp - y.hp)[0]; if (n) { u.bon = 0; ev("buff", u, u.name + " follows through (bonus action).", { ts: [u.i] }); strike(u, n, ab, { rx: 1 }); } }
      if (!on(u)) return true;
      if (u.sh.traits.hurl && !u.used.hurl && on(t) && t.hp > 20 && t.sh.type !== "fiend" && !ablate[u.team].noDaily) {   // Hurl Through Hell: any hit will do
        u.used.hurl = 1; const n = "Hurl Through Hell", y = u.S.by[n] = u.S.by[n] || { uses: 0, dmg: 0, hits: 0 }; y.uses++;
        ev("cast", u, u.name + " hurls " + t.name + " through hell.", { ty: "magic" });
        hurt(u, t, [[roll(R, u.sh.traits.hurl), "psychic"]], { name: n, magical: true });
        if (on(t)) addStatus(u, t, { name: "Hurled away", conds: ["incapacitated"], until: "srcStart", rounds: 1 });
        if (!on(u)) return true;
      }
      const ss = u.sh.traits.stunStrike;
      if (ss && ab.melee && ab.weapon && on(t) && u.pools.ki > 0 && !flag(t, "noAct") && u.stunTag !== tick && !ablate[u.team].noDaily && t.sh.threat > 6) {
        u.pools.ki--; u.stunTag = tick;
        const so = { severe: 1, conds: ["stunned"] };
        if (!save(t, "con", ss, so) && addStatus(u, t, { name: "Stunned", conds: ["stunned"], until: "srcStart", rounds: 1 })) ev("cond", t, t.name + " is stunned by " + u.name + ".");
      }
      return true;
    }
    function applyRider(u, t, r, ab) {
      const st = r.status;
      if (st && t.down) return;
      if (st && !r.dmg && immuneTo(t, st, u)) return;
      let ok = false;
      if (r.save) { const o = { severe: st && (st.conds || []).some(c => COND[c].noAct), conds: st && st.conds }; ok = save(t, r.save.stat, r.save.dc, o); }
      if (r.dmg && (!ok || r.half)) hurt(u, t, r.dmg.map(([s, ty]) => [Math.floor(roll(R, s) * (ok ? 0.5 : 1)), ty]), { name: ab.name, magical: true });
      if (st && !ok && on(t)) { if (addStatus(u, t, Object.assign({ saveStat: r.save && r.save.stat }, st), 0, r.save && r.save.dc)) ev("cond", t, t.name + ": " + st.name.toLowerCase() + "."); }
    }

    /* --- resources --- */
    const REST = {};
    function pickSlot(u, ab) {            // lowest usable slot, 0 when no slot is needed, null when unavailable
      if (!ab.slot) return usable(u, ab) ? 0 : null;
      if (ablate[u.team].noDaily) return null;
      for (let l = ab.slot; l <= 9; l++) if (u.pools["slot" + l] > 0) return l;
      return null;
    }
    function topSlot(u, ab) { for (let l = 9; l > ab.slot; l--) if (u.pools["slot" + l] > 0) return l; return ab.slot; }
    function usable(u, ab) {
      if (ab.id === "off-hand" && u.nicked === tick) return false;
      if (ab.onDash && u.rushed !== tick) return false;
      const us = ab.use;
      if (!us) return true;
      if (us.recharge) return u.ready[ab.id] !== false;
      if (ablate[u.team].noDaily) return false;
      if (us.res) return (u.pools[us.res] || 0) >= (us.n || 1);
      if (us.per) return (u.used[us.group || ab.id] || 0) < us.per;
      return true;
    }
    function spend(u, ab, slot) {
      u.S.did[ab.id] = (u.S.did[ab.id] || 0) + 1;
      if (slot) { if (u.sh.traits.recall && slot < 5 && 1 + Math.floor(R() * 4) === slot) { ev("buff", u, u.name + " keeps the spell slot.", { ts: [u.i] }); return; } u.pools["slot" + slot]--; u.S.slots += slot; return; }
      const us = ab.use;
      if (!us) return;
      if (us.recharge) u.ready[ab.id] = false;
      else if (us.res) u.pools[us.res] -= us.n || 1;
      else if (us.per) u.used[us.group || ab.id] = (u.used[us.group || ab.id] || 0) + 1;
    }

    /* --- areas --- */
    function areaCells(ar, ox, oy, dx, dy) {
      const c = new Uint8Array(W * H), r = ar.size / 5;
      const len = Math.hypot(dx, dy) || 1; dx /= len; dy /= len;
      const from = Math.round(oy) * W + Math.round(ox);
      const far = r + 2, x0 = Math.max(0, Math.floor(ox - far)), x1 = Math.min(W, Math.ceil(ox + far) + 1), y0 = Math.max(0, Math.floor(oy - far)), y1 = Math.min(H, Math.ceil(oy + far) + 1);
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
        const vx = x - ox, vy = y - oy;
        let hit;
        if (ar.shape === "wall") hit = Math.abs(vx * dx + vy * dy) <= r / 2 && Math.abs(vx * dy - vy * dx) <= (dx && dy ? 0.72 : 0.5);
        else if (ar.shape === "sphere") hit = Math.hypot(vx, vy) <= r + 0.01;
        else if (ar.shape === "cube") hit = Math.max(Math.abs(vx), Math.abs(vy)) <= (r - 1) / 2 + 0.01;
        else {
          const along = vx * dx + vy * dy, side = Math.abs(vx * dy - vy * dx);
          hit = along > 0.4 && along <= r + 0.5 && (ar.shape === "cone" ? side <= along / 2 + 0.3 && Math.hypot(vx, vy) <= r + 0.5 : side <= (ar.width || 5) / 10 + 0.05);
        }
        if (hit && G[y * W + x] !== 1 && los(from, y * W + x) !== 1) c[y * W + x] = 1;
      }
      return c;
    }
    const inCells = (c, x, y, n) => { for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (c[(y + i) * W + x + j]) return true; return false; };
    function origin(x, y, n, dx, dy) {     // where a cone or line leaves a creature's body
      const m = (n - 1) / 2, k = Math.max(Math.abs(dx), Math.abs(dy)) || 1;
      return [x + m + dx / k * m, y + m + dy / k * m];
    }

    /* --- judging options --- */
    const est = () => { let a = 0, b = 0; for (const u of units) if (on(u)) u.team === cur.team ? a += u.sh.threat : b += u.hp; return clamp(b / Math.max(1, a * 0.8), 1, 5); };
    function vDmg(u, t, x) {
      if (x <= 0) return 0;
      if (t.down) return -x * 0.2;
      const dumb = u.sh.abil.int <= 4;
      let v = Math.min(x, t.hp + t.temp);
      if (!dumb) {
        v *= 0.75 + 0.5 * clamp(t.sh.threat / Math.max(8, t.max) * 1.5, 0, 1);   // dangerous but fragile targets first
        v += v * (u.B ? u.B.wound : 0.35) * (1 - t.hp / t.max);                                        // finish the wounded
        if (t.conc) v *= 1.25;
      }
      if (u.B) v *= pull[t.i] || 1;
      if (x >= t.hp) v += t.sh.threat * (u.B ? u.B.kill : 0.8); else if (x * 1.5 >= t.hp) v += t.sh.threat * 0.35;
      // Do not wake sleepers while someone else is still fighting, unless this would finish them.
      if (x < t.hp && t.st.some(s => s.endOnDmg) && units.some(f => f !== t && f.team === t.team && canAct(f))) v -= t.sh.threat * 1.2;
      if (x < t.hp && t.st.some(s => s.saveHurt && s.src.team === u.team) && units.some(f => f !== t && f.team === t.team && canAct(f))) v -= t.sh.threat * 0.3;   // hurting the charmed may free them
      return v;
    }
    /* What the plan adds to hitting each enemy. Worked out before every choice. */
    let pull = [];
    const soft = t => t.sh.ranged || t.sh.abilities.some(a => a.heal || a.spell > 0);
    function aim(u) {
      const B = u.B; pull = [];
      if (!B) return;
      const F = foes(u), top = Math.max(1, ...F.map(f => f.sh.threat)), care = B.guard ? mates(u).filter(m => m !== u && (soft(m) || m.sh.role === "vip")) : [];
      for (const t of F) {
        let k = 1;
        if (tick - t.hitTick <= units.length) k += B.focus;                  // someone has already started on this one
        if (goal && t.sh.role) k += t.sh.role === "vip" ? 0.8 : 1.5;
        if (B.prey && soft(t)) k += B.prey;
        if (B.big) k += B.big * t.sh.threat / top;
        if (care.some(m => ud(m, t) <= Math.max(5, t.sh.reach))) k += B.guard;
        pull[t.i] = k;
      }
    }
    /* What the spell this creature is concentrating on is still worth. */
    function heldWorth(u) {
      const id = u.conc.id; let v = 0;
      for (const t of units) {
        if (!on(t)) continue;
        if (t.from === id) v += t.sh.threat * est() * 0.75;
        for (const s of t.st) if (s.conc === id) { const st = { key: s.key, conds: s.conds, mods: s.mods, rounds: s.left, saveEnds: !!s.save, endOnDmg: s.endOnDmg, escape: s.escape, tempTurn: s.tempTurn, frail: s.frail }; v += t.team === u.team ? vBuff(u, t, st, 1) : vStatus(u, t, st, 1, 1); }
      }
      for (const z of zones) if (z.conc === id) for (const t of foes(u)) if (zoneAt(z, t.x, t.y, t.n) || (z.follow && ud(u, t) <= z.radius + 25)) v += vZone(u, t, z);
      return v;
    }
    function vStatus(u, t, st, p, held) {
      if (t.down || (!held && (immuneTo(t, st, u) || t.st.some(s => s.key === (st.key || st.name))))) return 0;
      let w = 0;
      const act = !held && !!flag(t, "noAct");
      for (const c of st.conds || []) w = Math.max(w, COND[c].w);
      const m = st.mods || {}, shy = (st.conds || []).includes("charmed") && !w;
      if (shy) w = 0.75 / Math.max(1, mates(u).length);                      // it can still fight everybody else
      if (m.atkDice) w += 0.15; if (m.ac < 0) w += 0.12; if (m.speed != null && m.speed < 1) w += t.sh.ranged || t.sh.fly ? 0.1 : 0.2; if (m.noReact) w += 0.05; if (m.saveDice && m.saveDice[0] === "-") w += 0.05; if (m.noCast && t.sh.abilities.some(a => a.spell > 0)) w += 0.6; if (m.oneAttack && t.sh.abilities.some(a => a.multi)) w += 0.35;
      if (m.advAgainst) w += 0.45; if (m.disAtk) w += 0.3;
      if (act) w *= 0.15;
      if ((st.conds || []).includes("banished")) { const x = (foes(u).length - 1) / units.filter(v => v.team !== u.team && on(v)).length; w *= Math.max(0.05, x * x); }   // it only puts the fight off, so it is best while plenty of others are left to beat
      if (!w && !m.mark && !st.dot) return 0;
      let turns = st.rounds === 1 ? 1 : est();
      if (st.saveEnds) turns = Math.min(turns, 1 / Math.max(0.2, 1 - p));
      if (st.endOnDmg) turns *= 0.75; if (st.saveHurt) turns = Math.min(turns, 1.5 / Math.max(0.3, 1 - p));
      if (st.escape) turns = Math.min(turns, 2);
      let v = p * w * turns * t.sh.threat;
      if (u.sh.traits.grip && !held && (st.conds || []).includes("grappled") && !hasCond(t, "grappled")) v += p * 0.35 * Math.min(2, turns) * u.sh.threat;   // every attack on it gets better
      if (st.dot) v += p * Math.min(dice(st.dot[0]).avg * factor(t, st.dot[1], true, false) * Math.min(turns, 3), t.hp) * 0.9;
      if (m.mark) v += dice(m.mark).avg * 0.65 * turns * (u.sh.attacks || 1);
      if (t.legRes > 0 && w >= 0.9) v *= 0.35;
      return v;
    }
    /* What it is worth to be rid of a condition. */
    const vCure = (u, t, cure) => banished(t) ? 0 : t.st.reduce((v, s) => v + (s.conds.some(c => cure.includes(c)) ? vStatus(u, t, { key: s.key, conds: s.conds, mods: s.mods, rounds: s.left, saveEnds: !!s.save, endOnDmg: s.endOnDmg, escape: s.escape }, 1, 1) : 0), 0);
    function vBuff(u, t, st, held) {
      if (!held && (banished(t) || t.st.some(s => s.key === (st.key || st.name)))) return 0;
      const m = st.mods || {}, n = st.rounds === 1 || st.frail ? 1 : Math.max(1.5, est()), fs = foes(u), ms = mates(u);
      const press = fs.reduce((a, f) => a + f.sh.threat, 0) / Math.max(1, ms.length) * (t.sh.ranged ? 0.6 : 1.2);
      let v = 0;
      if (m.atkDice) v += dice(m.atkDice).avg / 13 * t.sh.threat * (st.once ? 1 : n);
      if (m.atk) v += m.atk / 13 * t.sh.threat * n;
      if (m.saveDice) v += 0.8 * n;
      if (m.ac) v += m.ac * 0.075 * press * n;
      if (m.dmg && !(m.meleeOnly && t.sh.ranged)) v += dice(m.dmg).avg * 0.65 * (t.sh.attacks || 1) * n;
      if (m.resist) v += 0.4 * press * n * (m.resist.includes("all") || m.resist.includes("bludgeoning") ? 1 : 0.35);
      if (m.advAtk && st.once) { if (foes(u).some(e => ud(u, e) <= 5 && ud(t, e) <= (t.sh.canShoot ? 30 : t.sh.reach + speedOf(t) * 5)) && !t.st.some(s => s.mods.advAtk)) v += 0.3 * t.sh.oneHit; }   // Help: only against an enemy beside the helper
      else if (m.advAtk) v += 0.3 * t.sh.threat * n;
      if (m.disAgainst || (st.conds || []).includes("invisible")) v += 0.32 * press * n + ((st.conds || []).length ? 0.3 * t.sh.threat * n : 0), v *= st.frail ? 0.5 : 1;   // one that ends with the first attack is worth less
      if (m.hasteAct) v += (t.sh.oneHit || t.sh.threat * 0.5) * 0.65 * n;
      if (st.temp) v += Math.max(0, dice(st.temp).avg - t.temp) * 0.7;
      if (st.tempTurn) v += st.tempTurn * 0.6 * n;
      if (st.images) v += 0.45 * press * Math.min(n, 2);
      return v;
    }
    function vHeal(u, t, amt) {
      if (t.dead || banished(t)) return 0;
      if (t.down) return t.sh.threat * 1.6 + 8 + t.df * 6 + Math.min(amt, t.max) * 0.3;
      const miss = t.max - t.hp, h = Math.min(amt, miss);
      return h < 4 ? 0 : h * (t.hp < t.max * 0.35 ? 0.95 : t.hp < t.max * 0.6 ? 0.5 : 0.12);
    }
    function upDmg(ab, slot) { return slot > ab.slot && ab.up && ab.up.dmg ? dice(ab.up.dmg).avg * (slot - ab.slot) : 0; }
    function expHit(u, t, ab, d, cov) {
      let x = 0;
      for (const [s, ty] of ab.dmg || []) x += dice(s).avg * factor(t, ty, ab.magical || ab.spell != null, ab.weapon ? true : ab.spell == null);
      if (ab.weapon || ab.vs) for (const [s, ty] of extraDice(u, t, ab, u.sh.traits.sneak || ab.advDmg ? edge(u, t, ab, d) : { a: 0 }, d)) x += dice(s).avg * factor(t, ty, ab.magical, true);
      const back = ab.melee && d <= 5 && t.sh.traits.retaliate;              // touching this one hurts
      if (ab.melee && ab.weapon && u.sh.metal && t.sh.rusts) x -= 3;          // and this one eats steel
      return Math.max(0, x - (back ? dice(back[0]).avg * factor(u, back[1], true, false) * 0.8 : 0)) * (ab.attack != null ? hitChance(u, t, ab, d, cov) : landed(t, ab, 1));
    }
    /* How much of a saving-throw ability gets through: the chance to fail, or the average share of the damage. */
    const landed = (t, ab, dmg) => { if (!ab.save) return 1; const f = 1 - saveChance(t, ab.save.stat, ab.save.dc, { magic: ab.spell != null, conds: ab.status && ab.status.conds }); return dmg && ab.save.half ? (1 + f) / 2 : f; };
    const farOf = a => a.long || a.range, rangeOf = (u, a) => u.far ? farOf(a) : a.range;
    const holds = (u, t) => t.st.some(s => s.src === u && s.conds.includes("grappled"));
    /* Some spells reach more creatures with a bigger slot: the best others in range. */
    function also(u, ab, slot, t, x, y) {
      const n = (ab.targets || 1) + (slot > ab.slot && ab.up.targets ? (slot - ab.slot) * ab.up.targets : 0) - 1;
      if (n < 1 || ab.attack != null || ab.multi || ab.area) return [];
      const l = []; for (const e of foes(u)) if (e !== t && dist(x, y, u.n, e.x, e.y, e.n) <= ab.range && seeFrom(x, y, u.n, e, u) !== 1) { const v = vSingle(u, e, ab, slot, ab.range, 2); if (v > 0) l.push([v, e]); }
      return l.sort((a, b) => b[0] - a[0]).slice(0, n);
    }
    function vSingle(u, t, ab, slot, d, cov) {
      if (ab.slay) return t.hp > ab.slay ? 0 : vDmg(u, t, t.hp + t.temp) + t.sh.threat * 2;   // no roll and no save: worth more than a stun that may fail
      if (ab.held && !holds(u, t) && !(ab.held === 2 && (hasCond(t, "restrained") || flag(t, "noAct")))) return 0;                               // swallowing needs a creature already held
      let v = 0;
      if (ab.multi) {
        let x = 0, st = 0;
        for (const p of ab.parts) if (d <= rangeOf(u, p)) { x += expHit(u, t, p, d, cov); if (p.rider && p.rider.dmg) { const r = p.rider, f = r.save ? 1 - saveChance(t, r.save.stat, r.save.dc, {}) : 1; x += r.dmg.reduce((a, [s, ty]) => a + dice(s).avg * factor(t, ty, true), 0) * hitChance(u, t, p, d, cov) * (r.half ? (1 + f) / 2 : f); } if (p.rider && p.rider.status) st = Math.max(st, vStatus(u, t, p.rider.status, hitChance(u, t, p, d, cov) * (p.rider.save ? 1 - saveChance(t, p.rider.save.stat, p.rider.save.dc, {}) : 1))); else if (p.attack == null && p.status) st = Math.max(st, vStatus(u, t, p.status, landed(t, p))); }
        if (ab.combo) { const p = hitChance(u, t, ab.parts.find(q => q.attack != null), d, cov), r = ab.combo, f = r.save ? 1 - saveChance(t, r.save.stat, r.save.dc, {}) : 1, two = ab.parts.length > 2 ? p * p * (3 - 2 * p) : p * p; if (r.status) st += vStatus(u, t, r.status, two * f); }
        const thirst = u.hp < u.max && ab.parts.find(q => q.lifesteal); if (thirst) st += Math.min(u.max - u.hp, thirst.avg * hitChance(u, t, thirst, d, cov) * thirst.lifesteal) * 0.6;
        if (modAny(u, "oneAttack")) x /= ab.parts.length;
        const spare = x - t.hp - t.temp;                                    // attacks left over go to somebody else
        return vDmg(u, t, x) + st + (spare > 0 && foes(u).length > 1 ? spare * 0.4 : 0);
      }
      if (ab.attack != null) {
        const n = (ab.count || 1) + (slot > ab.slot && ab.up && ab.up.count ? (slot - ab.slot) * ab.up.count : 0), p = hitChance(u, t, ab, d, cov);
        v = vDmg(u, t, expHit(u, t, ab, d, cov) * n + upDmg(ab, slot) * p);
        if (ab.rider) {
          const r = ab.rider, f = r.save ? 1 - saveChance(t, r.save.stat, r.save.dc, {}) : 1;
          if (r.dmg) v += r.dmg.reduce((a, [s, ty]) => a + dice(s).avg * factor(t, ty, true), 0) * p * (r.half ? (1 + f) / 2 : f);
          if (r.status) v += vStatus(u, t, r.status, p * f);
          // Grab first when the follow-up attacks are better against a held target.
          if (r.status && r.status.conds && r.status.conds.includes("grappled") && ab.vsGrappled && !hasCond(t, "grappled") && !immuneTo(t, r.status)) v += 5 * p;
        }
        if (ab.status) v += vStatus(u, t, ab.status, p);
        if (ab.lifesteal && u.hp < u.max) v += Math.min(u.max - u.hp, ab.avg * p * ab.lifesteal) * 0.6;
        if (ab.corrode && t.sh.metal && acOf(t) > 10) v += 4 * p;
        return v;
      }
      const dm = (ab.dmg || []).reduce((a, [s, ty]) => a + dice(s).avg * factor(t, ty, true, false), 0) + upDmg(ab, slot);
      const f = ab.save ? 1 - saveChance(t, ab.save.stat, ab.save.dc, { magic: ab.spell != null, conds: ab.status && ab.status.conds }) : 1;
      v = vDmg(u, t, dm * (ab.save && ab.save.half ? (1 + f) / 2 : f));
      if (ab.status) v += vStatus(u, t, ab.status, f);
      return v;
    }
    function vZone(u, t, z, stat) {
      let v = 0;
      if (z.dmg) { const f = z.save ? 1 - saveChance(t, z.save.stat, z.save.dc, {}) : 1; v += vDmg(u, t, z.dmg.reduce((a, [s, ty]) => a + dice(s).avg * factor(t, ty, true, false), 0) * (z.half ? (1 + f) / 2 : f)) * (z.follow ? Math.min(3, est()) : 1.5); }
      if (z.status) v += vStatus(u, t, z.status, z.save ? 1 - saveChance(t, z.save.stat, z.save.dc, {}) : 1);
      if (z.step) v *= t.sh.ranged ? 0.8 : 2;                               // hurts for every step taken inside
      if (z.difficult && !t.sh.ranged && !t.sh.fly) v += 1;
      if (z.obscure && (t.sh.ranged || t.sh.canShoot)) v += t.sh.threat * 0.5 * mates(u).filter(m => !m.sh.ranged).length / Math.max(1, mates(u).length);
      if (z.obscure && t.sh.ranged && u.hp < u.max * 0.5) v += t.sh.threat * 0.4;
      if (z.noCast && t.sh.abilities.some(a => a.spell != null && a.cost !== "reaction")) v += t.sh.threat * 0.7;
      return v;
    }

    /* --- choosing --- */
    let reach = [];
    const cellCache = new Map(), pScore = new Float64Array(W * H), seen = { keep: false, foes: [], mates: [], zones: [] };
    function look(u) {
      // Nothing that matters for movement has changed since the last look: keep the answers.
      let key = u.i + "," + u.move + "," + (u.safe || (u.slip && u.bon > 0)) + "," + u.hp + "," + sid + "," + zones.length, held = 0;
      for (const v of units) { held += v.st.length; key += "|" + v.x + "," + v.y + "," + v.n + (v.down ? "d" : v.dead ? "x" : "") + (v.react > 0 ? "r" : ""); }
      for (const z of zones) if (z.memo) held += z.memo.size * 1000;
      key += "|" + held;
      if (key === lookKey) return;
      const cells = flood(u, u.move), here = u.y * W + u.x;
      dangers(u, cells);
      // The frightened will not step closer to what scares them.
      const fear = u.st.filter(s => s.conds.includes("frightened") && s.src && s.src !== u && on(s.src)).map(s => [s.src, ud(u, s.src)]);
      reach = cells.filter(p => p === here || (!occ[p] && !fear.some(([e, d]) => dist(p % W, (p / W) | 0, u.n, e.x, e.y, e.n) < d)));
      cellCache.clear(); pScore.fill(NaN);
      seen.keep = wary(u); seen.B = u.B; seen.gaze = u.sh.gaze;
      seen.foes = units.filter(e => e.team !== u.team && on(e)).map(e => ({ x: e.x, y: e.y, n: e.n, reach: seen.keep && e.sh.reach && canAct(e) ? e.sh.reach : -1, run: u.B && u.B.far && seen.keep && e.sh.reach && canAct(e) ? e.sh.reach + speedOf(e) * 5 : -1, pen: 2 + e.sh.threat * 0.3, area: e.sh.hasArea }));
      seen.mates = units.filter(m => m !== u && m.team === u.team && on(m));
      seen.zones = zones.filter(z => zoneHits(z, u));
      lookKey = key;
    }
    /* Can e strike u when u leaves its reach? */
    const guards = (e, u) => !rules.noOA && e.brushed !== u.i + ":" + tick && !fond(e, u) && e.team !== u.team && e.react > 0 && !!e.sh.oa && canAct(e) && !modAny(e, "noReact") && !(hasCond(u, "invisible") && !e.sh.blind);
    /* The expected cost of opportunity attacks along the route to each square, not just at its two ends. */
    function dangers(u, cells) {
      for (const p of cells) riskOf[p] = 0;
      const Z = zones.filter(z => bites(z) && !z.startOnly && zoneHits(z, u) && (z.step || z.hit[u.i] !== tick)).map(z => [z, z.dmg ? z.dmg.reduce((a, [s, ty]) => a + dice(s).avg * factor(u, ty, true, false), 0) * 0.75 : immuneTo(u, z.status) ? 0 : 3]).filter(q => q[1]);
      if (Z.length) for (const p of cells) {
        const q = prevOf[p]; if (q < 0) continue;
        let r = riskOf[q];
        for (const [z, v] of Z) if (zoneAt(z, p % W, (p / W) | 0, u.n) && (z.step || !zoneAt(z, q % W, (q / W) | 0, u.n))) r += v;
        riskOf[p] = r;
      }
      const calm = u.safe || (u.slip && u.bon > 0), dog = e => e.sh.traits.dogged && !u.sh.traits.flyby;
      if (calm && !units.some(e => e.team !== u.team && dog(e))) return;
      const burn = Z.length ? riskOf.slice() : null;
      const G = units.filter(e => e.team !== u.team && ud(e, u) - u.move * 5 <= e.sh.reach && guards(e, u) && (!calm || dog(e))).slice(0, 30);
      if (!G.length) return;
      const care = 0.55 * (u.hp < u.max * 0.4 ? 1.8 : 1) * (u.sh.abil.int <= 4 ? 0.4 : 1);   // animals think less about it
      for (const p of cells) {                                            // cheapest first, so the square before is always done
        const x = p % W, y = (p / W) | 0, q = prevOf[p];
        let near = 0;
        for (let i = 0; i < G.length; i++) if (dist(x, y, u.n, G[i].x, G[i].y, G[i].n) <= G[i].sh.reach) near |= 1 << i;
        nearOf[p] = near;
        if (q < 0) { hitOf[p] = 0; continue; }
        const left = nearOf[q] & ~near & ~hitOf[q];
        hitOf[p] = hitOf[q] | left;
        let r = q === cells[0] ? 0 : riskOf[q];
        if (left) for (let i = 0; i < G.length; i++) if (left >> i & 1) r += G[i].sh.oa.avg * care;
        riskOf[p] = r;
      }
      if (burn) for (const p of cells) if (prevOf[p] >= 0) riskOf[p] += burn[p];
    }
    /* Who would rather keep their distance: shooters and casters, and anyone sensible who is badly hurt and has something to throw. */
    const wary = u => u.sh.ranged || (u.sh.canShoot && u.sh.abil.int > 4 && u.hp < u.max * 0.35);
    function place(u, p) {
      let s = pScore[p];
      if (s === s) return s;
      const x = p % W, y = (p / W) | 0;
      s = -costOf[p] * 0.03 - riskOf[p];
      let near = 99;
      let crowd = -1;
      for (const e of seen.foes) {
        const d = dist(x, y, u.n, e.x, e.y, e.n);
        if (d < near) near = d;
        if (d <= seen.gaze) s += 4;                                          // close enough to meet its eyes
        if (d <= e.reach) s -= e.pen; else if (d <= e.run) s -= e.pen * seen.B.far;
        if (e.area) {
          if (crowd < 0) { crowd = 0; for (const m of seen.mates) if (dist(x, y, u.n, m.x, m.y, m.n) <= 10) { crowd = 1; break; } }
          if (crowd) s -= seen.B ? 0.25 + seen.B.spread : 0.25;
        }
      }
      if (seen.keep) s += Math.min(near, 40) * 0.06;
      for (const z of seen.zones) if (!z.step && (bites(z) || (z.noCast && seen.keep)) && zoneAt(z, x, y, u.n)) s -= z.dmg ? z.dmg.reduce((a, [q, ty]) => a + dice(q).avg * factor(u, ty, true, false), 0) * 0.7 : 4;
      if (G[p] === 4 && !u.sh.fly && !u.sh.imm.includes(M.hazard[1])) s -= 12;
      if (M.wet && !u.sh.fly && (G[p] === 6) !== inWater(u)) { const like = u.sh.swim > u.sh.speed ? 0.6 : u.sh.swim ? 0 : u.sh.ranged ? -1 : -2.5; s += G[p] === 6 ? like : -like; }   // compared with staying put
      return pScore[p] = s;
    }
    /* Best reachable square from which something at (x,y,n) is within range and in sight. */
    function spot(u, x, y, n, range) {
      const k = range * 100000 + y * 1000 + x * 10 + n;
      let b = cellCache.get(k);
      if (b !== undefined) return b;
      b = null;
      if (dist(u.x, u.y, u.n, x, y, n) - u.move * 5 > range) { cellCache.set(k, b); return b; }   // too far even at a run
      let bs = -1e9;
      const v = { x, y, n };
      for (const p of reach) {
        const px = p % W, py = (p / W) | 0;
        if (dist(px, py, u.n, x, y, n) > range) continue;
        const s0 = place(u, p);
        if (s0 + (rules.flanking ? 2.5 : 0) <= bs) continue;
        const c = seeFrom(px, py, u.n, v, u);
        if (c === 1) continue;
        const s = s0 - (c === 3 ? 1 : 0) + (rules.flanking && range <= 10 && flanked(u, px, py, v, null) ? 2.5 : 0);
        if (s > bs) { bs = s; b = { p, s, cov: c, d: dist(px, py, u.n, x, y, n) }; }
      }
      cellCache.set(k, b);
      return b;
    }
    const blockedBy = (u, ab) => {
      const A = ablate[u.team];
      return (A.noAoe && ab.tag === "aoe") || (A.noBuff && ab.tag === "buff") || (A.noControl && ab.tag === "control") || (A.noHeal && ab.tag === "heal") || (A.noSummon && ab.tag === "summon");
    };
    function price(u, ab, slot) {
      const thrifty = policy[u.team] === "thrifty";
      if (policy[u.team] === "careful" && (slot || ab.daily)) { const calm = Math.max(0, Math.min(1, (share(u.team) - 0.35) / 0.4)); return slot ? slot * (1 + (CARE + 2) * calm) + CARE * calm + (slot > ab.slot ? (slot - ab.slot) * 2 : 0) : 1 + (CARE + 4) * calm; }   // held back until the party is hurt
      if (slot) return slot * (thrifty ? 4 : 0.35) + (slot > ab.slot ? (slot - ab.slot) * 0.8 : 0);
      return ab.daily ? (thrifty ? 6 : 0.2) : 0;
    }
    /* A spell aimed at one enemy needs to see it. */
    const sightless = (u, ab) => ab.spell != null && ab.attack == null && !ab.area && !ab.zone && !ab.side && hasCond(u, "blinded") && !u.sh.blind;
    /* With `all`, returns every option found instead of only the best one. */
    function best(u, cost, all_, only) {
      let top = null, held = -1;
      aim(u);
      const F = foes(u), my = mates(u), all = units.filter(v => v.team === u.team && !v.dead);
      const every = all_ ? [] : null;
      const mute = modAny(u, "noCast"), hush = zones.some(z => z.noCast), offer = (score, o) => { if (hush && o.ab.spell != null && !o.ab.innate && quietAt(o.p == null ? u.y * W + u.x : o.p, u.n)) return; if (o.ab.eager && score > 0.01) score += o.ab.eager; if (every && score > 0.01) { o.score = score; every.push(o); } if (score > 0.01 && (!top || score > top.score)) { o.score = score; top = o; } };
      for (const ab of u.sh.abilities) {
        if (ab.cost !== cost || ab.passive || (ab.covered && cost === "action") || blockedBy(u, ab) || sightless(u, ab)) continue;
        if (cost === "legendary" && ((ab.legend || 1) > u.leg || (ab.once && u.legDone[ab.id]))) continue;
        if (only && !only(ab)) continue;
        if (mute && ab.spell != null && !ab.innate) continue;
        if (ab.shape && ab.side !== "ally") { if (!u.base && pickSlot(u, ab) !== null) for (const f of ab.shape.list) { const v = vForm(u, f); if (v > 0 && room(u, f.n)) offer(v - price(u, ab, 0), { ab, slot: 0, form: f, p: u.y * W + u.x }); } continue; }
        if (ab.teleport || ab.dash) continue;                                       // see blink()
        if (ab.conc && u.conc) { if (!u.B || !u.B.swap || ab.name === u.conc.name) continue; if (held < 0) held = heldWorth(u) * 1.25 + 2; }
        if (ab.follow && !u.struck) continue;                            // needs the Attack action first
        const pressed = ab.crowd ? F.filter(e => e.n <= 3 && !hasCond(e, "grappled") && (ud(u, e) <= 5 || my.some(m => m !== u && soft(m) && ud(m, e) <= 5))) : null;
        if (ab.needs && !u.st.some(s => s.key === ab.needs)) continue;
        if (ab.grants && u.st.some(s => s.key === ab.grants.name)) continue;
        if (ab.slot && u.cast) continue;                                  // one levelled spell a turn with a bonus-action spell
        const lo = pickSlot(u, ab);
        if (lo === null) continue;
        const slots = ab.slot && ab.grows ? [...new Set([lo, topSlot(u, ab)])] : [lo];
        for (const slot of slots) {
          const pr = price(u, ab, slot) + (ab.conc && u.conc ? held : 0), upN = slot > (ab.slot || 99) ? slot - ab.slot : 0;
          if (ab.summon) { const m = pickSummon(u, ab, slot || ab.slot || 0); if (m) offer(m.v - pr, { ab, slot, p: u.y * W + u.x }); continue; }
          if (ab.special === "dispel") { const q = undo(u, ab, slot || 0); if (q) offer(q.v - pr, { ab, slot, t: q.t, undo: q, p: q.p }); continue; }
          if (ab.shape) {                                                   // a new body for a friend
            for (const t of my) { const q = formFor(t, ab); if (!q) continue; const s = t === u ? { p: u.y * W + u.x, s: 0 } : spot(u, t.x, t.y, t.n, ab.range); if (s) offer(q[0] + Math.min(0, s.s) - pr, { ab, slot, ts: [t], form: q[1], p: s.p }); }
            continue;
          }
          if (ab.side === "self" || ab.side === "ally") {
            const list = [];
            const amt = ab.heal ? dice(ab.heal).avg + (upN && ab.up.heal ? dice(ab.up.heal).avg * upN : 0) : 0;
            const pool = ab.side === "self" ? [u] : ab.raise ? fallen(u) : ab.heal ? all : my;
            for (const t of pool) {
              if (ab.notSelf && t === u) continue;
              const v = ab.raise ? t.sh.threat * 1.6 + 10 : ab.heal ? vHeal(u, t, amt) : ab.cure ? vCure(u, t, ab.cure) : vBuff(u, t, ab.status);
              if (v > 0) list.push([v, t]);
            }
            if (!list.length) continue;
            list.sort((a, b) => b[0] - a[0]);
            const max = (ab.targets || 1) + (upN && ab.up.targets ? upN * ab.up.targets : 0);
            if (ab.side === "self") { offer(list[0][0] - pr, { ab, slot, ts: [u], p: u.y * W + u.x }); continue; }
            const s = list[0][1] === u ? { p: u.y * W + u.x, s: place(u, u.y * W + u.x) } : spot(u, list[0][1].x, list[0][1].y, list[0][1].n, ab.range);
            if (!s) continue;
            const sx = s.p % W, sy = (s.p / W) | 0, ts = list.filter(q => q[1] === u || dist(sx, sy, u.n, q[1].x, q[1].y, q[1].n) <= ab.range).slice(0, max);
            offer(ts.reduce((a, q) => a + q[0], 0) + Math.min(0, s.s) - pr, { ab, slot, ts: ts.map(q => q[1]), p: s.p });
            continue;
          }
          if (ab.zone && ab.zone.solid) { for (const w of ab.zone.cage ? cages(u, ab) : walls(u, ab)) offer(w.v - pr, Object.assign({ ab, slot }, w)); continue; }
          if (ab.special === "sleep" || (ab.area && !ab.area.self)) {      // thrown at a point
            const pts = new Set();
            for (const e of F) { pts.add((e.y + (e.n >> 1)) * W + e.x + (e.n >> 1)); }
            for (let i = 0; i < F.length && i < 8; i++) for (let j = i + 1; j < F.length && j < 8; j++) pts.add(Math.round((F[i].y + F[j].y) / 2 + (F[i].n - 1) / 2) * W + Math.round((F[i].x + F[j].x) / 2 + (F[i].n - 1) / 2));
            for (const c of pts) {
              if (G[c] === 1) continue;
              const cx = c % W, cy = (c / W) | 0, s = spot(u, cx, cy, 1, ab.range);
              if (!s) continue;
              for (const [dx, dy] of ab.area.shape === "wall" ? [[1, 0], [0, 1], [1, 1], [1, -1]] : [[0, 0]]) {
                const cells = areaCells(ab.area, cx, cy, dx, dy);
                offer(vArea(u, ab, slot, cells, s.p, F, all) + Math.min(0, s.s) - pr, { ab, slot, cells, c, p: s.p });
              }
            }
            continue;
          }
          if (ab.area) {                                                    // starts at the caster
            const cand = new Set([u.y * W + u.x]);
            for (const e of F) { const s = spot(u, e.x, e.y, e.n, Math.max(5, Math.min(ab.area.size, 15))); if (s) cand.add(s.p); }
            for (const p of cand) {
              const x = p % W, y = (p / W) | 0;
              if (ab.area.shape === "aura") {
                const v = vArea(u, ab, slot, null, p, F, all);
                offer(v + Math.min(0, place(u, p)) - pr, { ab, slot, aura: 1, p });
                continue;
              }
              for (const e of F) {
                const dx = e.x + e.n / 2 - x - u.n / 2, dy = e.y + e.n / 2 - y - u.n / 2;
                if (Math.hypot(dx, dy) * 5 > ab.area.size + 15) continue;
                const [ox, oy] = origin(x, y, u.n, dx, dy), cells = areaCells(ab.area, ox, oy, dx, dy);
                offer(vArea(u, ab, slot, cells, p, F, all) + Math.min(0, place(u, p)) - pr, { ab, slot, cells, p });
              }
            }
            continue;
          }
          if (ab.zone && ab.zone.follow) {
            if (zones.some(z => z.src === u && z.name === ab.name)) continue;
            let v = 0;
            if (ab.zone.ally) { for (const m of my) if (ud(u, m) <= ab.zone.radius) v += vBuff(u, m, Object.assign({ key: ab.name }, ab.zone.ally)); }
            else for (const e of F) { const d = ud(u, e); if (d <= ab.zone.radius + 25) v += vZone(u, e, zoneOf(ab, slot)) * (d <= ab.zone.radius ? 1 : 0.5); }
            offer(v - pr, { ab, slot, p: u.y * W + u.x });
            continue;
          }
          for (const range of u.far ? [Math.max(...(ab.parts || [ab]).map(farOf))] : ab.ranges || [ab.range]) for (const e of F) { // one enemy
            const s = spot(u, e.x, e.y, e.n, range);
            if (!s) continue;
            let v = pressed ? (pressed.includes(e) && s.p === u.y * W + u.x ? 1 + e.sh.threat * 0.1 * (1 - saveChance(e, ab.save.stat, ab.save.dc, {})) : 0) : vSingle(u, e, ab, slot, s.d, s.cov);
            if (v > 0 && (ab.targets || ab.up.targets)) for (const q of also(u, ab, slot, e, s.p % W, (s.p / W) | 0)) v += q[0];
            const lazy = u.sh.abil.int <= 4 ? -ud(u, e) * 0.05 : 0;         // simple creatures go for whoever is close
            if (v > 0) offer(v + Math.min(0, s.s) + Math.max(0, s.s) * 0.2 + lazy - pr, { ab, slot, t: e, p: s.p });
          }
        }
      }
      return every || top;
    }
    /* Walls that stop movement: worth it when they split the enemy, so part of it can be beaten first. */
    const crosses = (cells, a, b) => { const ax = a.x + (a.n - 1) / 2, ay = a.y + (a.n - 1) / 2, bx = b.x + (b.n - 1) / 2, by = b.y + (b.n - 1) / 2, n = Math.max(1, Math.ceil(Math.max(Math.abs(bx - ax), Math.abs(by - ay)) * 3)); for (let i = 0; i <= n; i++) if (cells[Math.round(ay + (by - ay) * i / n) * W + Math.round(ax + (bx - ax) * i / n)]) return true; return false; };
    const closest = (t, L) => L.reduce((b, m) => !b || ud(t, m) < ud(t, b) ? m : b, null), clearOf = cells => !units.some(v => !v.dead && v.x >= 0 && inCells(cells, v.x, v.y, v.n));
    function walls(u, ab) {
      const F = foes(u), my = mates(u), out = [], n = Math.min(3, est()); if (F.length < 2) return out;
      for (const f of F.slice(0, 8)) {
        const m = closest(f, my); if (ud(f, m) < 15) continue;
        const dx = m.x - f.x, dy = m.y - f.y, cx = Math.round(f.x + (f.n - 1) / 2 + dx * 0.4), cy = Math.round(f.y + (f.n - 1) / 2 + dy * 0.4), g = Math.atan2(dy, dx) * 4 / Math.PI, k = ((Math.round(g) % 4) + 4) % 4, d = [[0, 1], [1, -1], [1, 0], [1, 1]][k];
        if (G[cy * W + cx] === 1) continue;
        const cells = areaCells(ab.area, cx, cy, d[0], d[1]); if (!clearOf(cells)) continue;
        const s = spot(u, cx, cy, 1, ab.range); if (!s || inCells(cells, s.p % W, (s.p / W) | 0, u.n)) continue;
        let v = 0, open = 0;
        for (const e of F) { const q = e.sh.fly || e.sh.blinks ? 0.2 : 1; if (crosses(cells, e, closest(e, my))) v += e.sh.threat * 0.5 * n * q; else open++; }
        for (const a of my) if (crosses(cells, a, closest(a, F))) v -= a.sh.threat * 0.5 * n;
        if (!open) v *= 0.3;
        out.push({ v: v + Math.min(0, s.s), cells, c: cy * W + cx, p: s.p });
      }
      return out;
    }
    const caged = t => zones.some(z => z.cage === t.i);
    function ring(t) { const c = new Uint8Array(W * H); for (let y = t.y - 1; y <= t.y + t.n; y++) for (let x = t.x - 1; x <= t.x + t.n; x++) if (x >= 0 && y >= 0 && x < W && y < H && (x < t.x || y < t.y || x >= t.x + t.n || y >= t.y + t.n) && G[y * W + x] !== 1) c[y * W + x] = 1; return c; }
    function cages(u, ab) {
      const F = foes(u).filter(f => !caged(f)), out = []; if (F.length < 2) return out;
      for (const f of F) { if (f.n > 4 || f.sh.blinks) continue; const cells = ring(f); if (!clearOf(cells)) continue; const s = spot(u, f.x, f.y, f.n, ab.range); if (!s || inCells(cells, s.p % W, (s.p / W) | 0, u.n)) continue; out.push({ v: f.sh.threat * 0.75 * Math.min(4, est()) * (0.4 + 0.6 * f.hp / f.max) + Math.min(0, s.s), t: f, cells, c: f.y * W + f.x, p: s.p }); }
      return out;
    }
    function vArea(u, ab, slot, cells, p, F, all) {
      const px = p % W, py = (p / W) | 0;
      const inside = (t, x, y) => cells ? inCells(cells, x, y, t.n) : t !== u && dist(px, py, u.n, x, y, t.n) <= ab.area.size;
      let v = 0, n = 0;
      if (ab.special === "sleep") {
        let pool = dice(ab.pool).avg + (slot > ab.slot ? 9 * (slot - ab.slot) : 0);
        for (const t of [...F, ...all].filter(t => t !== u && on(t) && inside(t, t.x, t.y) && !immuneTo(t, ab.status) && !t.st.some(s => s.key === ab.status.name)).sort((a, b) => a.hp - b.hp)) { if (t.hp > pool) break; pool -= t.hp; v += t.sh.threat * 1.6 * (t.team === u.team ? -1.2 : 1); }
        return v;
      }
      const one = t => (ab.zone && !ab.dmg && !ab.status ? 0 : vSingle(u, t, ab, slot, 30, 2)) + (ab.zone ? vZone(u, t, zoneOf(ab, slot)) : 0);
      const list = [];
      for (const t of F) if (inside(t, t.x, t.y)) list.push(one(t));
      list.sort((a, b) => b - a);
      for (const q of list.slice(0, ab.area.max || 99)) { v += q; n++; }
      if (!n) return 0;
      if (!ab.area.selective) for (const t of all) {
        const x = t === u ? px : t.x, y = t === u ? py : t.y;
        if (inside(t, x, y)) v -= t.down ? 12 : Math.max(2, one(t)) * 1.4;
      }
      return v;
    }

    /* --- moving --- */
    function walk(u, target) {
      if (target === u.y * W + u.x) return true;
      const path = pathTo(target), start = [u.x, u.y];
      let done = 0; watch = units.filter(e => e.team !== u.team && (e.readied || e.sh.rx.enter));
      for (let i = 1; i < path.length; i++) {
        const x = path[i] % W, y = (path[i] / W) | 0;
        for (const e of units) {
          const dog = e.sh.traits.dogged && !u.sh.traits.flyby;             // a sentinel does not care that you disengaged
          if ((u.safe && !dog) || !guards(e, u)) continue;
          if (dist(u.x, u.y, u.n, e.x, e.y, e.n) <= e.sh.reach && dist(x, y, u.n, e.x, e.y, e.n) > e.sh.reach && sees(e, u) !== 1) {
            if (!dog && u.slip && u.bon > 0) { u.bon = 0; u.slip = false; u.safe = true; ev("buff", u, u.name + " disengages (bonus action).", { ts: [u.i] }); continue; }
            if (done !== i - 1 || i > 1) { ev("move", u, "", { path: path.slice(done, i) }); done = i - 1; }
            const gap = ud(e, u), w = e.sh.slips.find(a => a.range >= gap && !(modAny(e, "noCast") && a.spell != null)) || e.sh.oa;
            if (!decide(e, u.name + " is leaving " + e.name + "'s reach.", [{ id: "oa", name: "Opportunity attack", note: "strike with " + w.name }], w)) continue;
            e.react--;
            let landed = false; for (let i = 0; i < (w.count || 1) && on(u) && on(e); i++) landed = strike(e, u, w, { oa: 1 }) || landed;
            if (landed && e.sh.traits.pin && on(u)) { u.move = 0; ev("cond", u, u.name + " is stopped in its tracks."); settle(u); return false; }
            if (!on(u) || flag(u, "noMove")) { settle(u); return false; }
          }
        }
        const was = watch.length ? new Map(watch.map(e => [e, ud(e, u)])) : null;
        u.move -= costOf[path[i]] - costOf[path[i - 1]];
        u.x = x; u.y = y; u.moved++;
        if (solid) swing(u);
        if (enter(u)) { ev("move", u, "", { path: path.slice(done, i + 1) }); settle(u); return false; }
        if (was && greeted(u, was, () => { if (done !== i) { ev("move", u, "", { path: path.slice(done, i + 1) }); done = i; } })) { settle(u); return false; }
      }
      ev("move", u, u.name + " moves " + (path.length - 1) * 5 + " feet.", { path: path.slice(done) });
      search(u);
      return true;
    }
    /* Walking into a shut door opens it. */
    function swing(u) {
      M.doors.forEach((c, i) => { if (shut[i] && inBody(u, c)) { shut[i] = 0; dver++; raise(); ev("door", u, u.name + " opens a door."); } });
    }
    const inBody = (u, c) => { const x = c % W, y = (c / W) | 0; return x >= u.x && x < u.x + u.n && y >= u.y && y < u.y + u.n; };
    /* Someone badly hurt pulls the door shut behind them when that hides them from every enemy. */
    function shutDoor(u) {
      if (!M.doors.length || !u.B || u.hp > u.max * 0.5 || !hands(u) || !foes(u).some(e => sees(e, u) !== 1)) return;
      const i = M.doors.findIndex((c, i) => !shut[i] && !hurtWall["d" + i] && dist(u.x, u.y, u.n, c % W, (c / W) | 0, 1) === 5 && !units.some(v => !v.dead && v.x >= 0 && inBody(v, c)));
      if (i < 0) return;
      shut[i] = 1; raise();
      if (foes(u).some(e => sees(e, u) !== 1)) { shut[i] = 0; raise(); return; }
      dver++; ev("door", u, u.name + " shuts the door.");
    }
    /* No way round: hack at the door or the stone. Force cannot be broken. */
    function batter(u) {
      look(u);
      const a = u.sh.abilities.filter(a => a.cost === "action" && !a.daily && !a.use && a.avg > 0 && a.side !== "ally" && !(a.needs && !u.st.some(s => s.key === a.needs))).sort((x, y) => y.avg - x.avg)[0], F = foes(u);
      if (!a || !F.length) return false;
      const far = Math.max(5, a.range); let b = null, bs = 1e9;
      for (let c = 0; c < solid.length; c++) if (solid[c] === 1 || solid[c] === 2) {
        const x = c % W, y = (c / W) | 0, s = Math.min(...F.map(e => dist(x, y, 1, e.x, e.y, e.n))) + ud(u, { x, y, n: 1 }); if (s >= bs) continue;
        const p = [...reach].find(p => dist(p % W, (p / W) | 0, u.n, x, y, 1) <= far && los(p, c) !== 1); if (p !== undefined) { bs = s; b = { c, p }; }
      }
      if (!b || !walk(u, b.p)) return !!b;
      let d = 0; const hit = a.parts ? a.parts : Array(a.count || 1).fill(a);
      for (const p of hit) if (p.save || 1 + Math.floor(R() * 20) + (p.attack || 0) >= 15) for (const q of p.dmg || []) d += roll(R, q[0]);
      const i = M.doors.indexOf(b.c), door = i >= 0 && shut[i], key = door ? "d" + i : "" + b.c;
      hurtWall = Object.assign({}, hurtWall, { [key]: (hurtWall[key] || 0) + d });
      const broke = hurtWall[key] >= (door ? 18 : 90);
      if (broke) { if (door) { shut[i] = 0; dver++; } else for (const z of zones) if (z.solid === 2 && z.cells[b.c]) { z.cells = z.cells.slice(); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (z.cells[y * W + x] && dist(x, y, 1, b.c % W, (b.c / W) | 0, 1) / 5 < u.n) z.cells[y * W + x] = 0; } zver++; raise(); }
      ev("door", u, u.name + (broke ? " breaks through the " : " batters the ") + (door ? "door" : "wall") + (d ? " (" + d + " damage)." : " and misses."));
      return true;
    }
    /* Hidden creatures are found by any enemy that gets them in view. */
    function search(u) { for (const v of units) if (v.team !== u.team && v.st.length) { const s = v.st.find(q => q.key === "Hidden"); if (s && sees(u, v) !== 1) removeStatus(v, s, "spotted by " + u.name); } }
    /* A teleport: to get out of trouble, or to reach an enemy it could not walk to. */
    function blink(u, act, stuck, leg) {
      const near = foes(u).filter(e => canAct(e) && e.sh.reach && ud(e, u) <= e.sh.reach), away = seen.keep && near.length > 0, bound = !!flag(u, "noMove");
      if (!away && !stuck && !(bound && near.length)) return false;
      const ab = u.sh.abilities.find(a => a.teleport && (leg ? a.cost === "legendary" && (a.legend || 1) <= u.leg && !(a.once && u.legDone[a.id]) : a.cost === "bonus" ? u.bon > 0 : a.cost === "action" && act && (stuck || (away && u.hp < u.max * 0.35 && u.B))) && !blockedBy(u, a) && pickSlot(u, a) !== null && !(a.slot && (u.cast || (act && u.hp > u.max * 0.5))));
      if (!ab) return false;
      const R0 = Math.floor(ab.teleport / 5), here = u.y * W + u.x, g = terrain(u.n, gait(u)), F = foes(u);
      const rate = (x, y) => {
        let n = 999, vis = 0; for (const e of F) { const d = dist(x, y, u.n, e.x, e.y, e.n); if (d < n) n = d; if (!vis && seeFrom(x, y, u.n, e) !== 1) vis = 1; }
        const danger = F.reduce((a, e) => a + (e.sh.reach && dist(x, y, u.n, e.x, e.y, e.n) <= e.sh.reach ? e.sh.threat : 0), 0);
        return seen.keep ? Math.min(n, 60) - danger * 3 + (vis ? 15 : 0) : -Math.max(0, n - u.sh.reach) - danger * 0.2;
      };
      let bs = rate(u.x, u.y) + 10, b = -1;
      for (let y = Math.max(0, u.y - R0); y <= Math.min(H - 1, u.y + R0); y++) for (let x = Math.max(0, u.x - R0); x <= Math.min(W - 1, u.x + R0); x++) {
        const p = y * W + x; if (p === here || (g[p] !== 1 && g[p] !== 2) || !free(u, x, y) || (solid && !gap(u, x, y))) continue;
        const s = rate(x, y); if (s > bs && seeFrom(x, y, u.n, u) !== 1) { bs = s; b = p; }
      }
      if (b < 0) return false;
      const slot = pickSlot(u, ab);
      spend(u, ab, slot); if (ab.slot) u.cast = 1; if (leg) u.leg -= ab.legend || 1; else if (ab.cost === "bonus") u.bon = 0; else u.gave = 1;
      ev("cast", u, u.name + (ab.spell != null ? " casts " : " uses ") + ab.name + ".", { a: ab.name, ty: "magic" });
      if (counter(u, ab, slot || ab.spell)) return true;
      if (ab.leave) for (const t of units.slice()) if (t !== u && on(t) && ud(u, t) <= ab.leave.radius) hurt(u, t, ab.leave.dmg.map(([s, ty]) => [roll(R, s), ty]), { name: ab.name, magical: true, weapon: false });
      u.x = b % W; u.y = (b / W) | 0;
      for (const s of u.st.slice()) if (s.bound || s.conds.includes("grappled")) removeStatus(u, s, "teleported away");
      ev("blink", u, u.name + " reappears " + dist(here % W, (here / W) | 0, u.n, u.x, u.y, u.n) + " feet away.");
      enter(u); search(u);
      return true;
    }
    /* Badly hurt and about to be finished: Disengage and get out of reach, if there is anywhere to go. */
    function fallBack(u, a) {
      if (!u.B || !u.B.shy || u.hp > u.max * u.B.shy || u.safe || (u.slip && u.bon > 0) || u.move <= 0 || flag(u, "noMove")) return null;
      const near = foes(u).filter(e => canAct(e) && e.sh.reach && ud(e, u) <= e.sh.reach);
      if (!near.length || mates(u).length < 2 || near.reduce((t, e) => t + e.sh.threat, 0) < u.hp) return null;
      if (a && a.score > u.sh.threat * 1.1) return null;                     // the blow, or the potion, is worth more
      let b = null, bd = 0;
      for (const p of reach) { let d = 999; for (const e of foes(u)) if (e.sh.reach) d = Math.min(d, dist(p % W, (p / W) | 0, u.n, e.x, e.y, e.n) - e.sh.reach - speedOf(e) * 5); if (d > bd) { bd = d; b = p; } }
      return b === null ? null : { p: b };
    }
    /* After acting: step back, get behind something, and hide if it knows how. */
    function tuckIn(u) {
      const S = foes(u).filter(e => canAct(e) && (e.sh.canShoot || e.sh.hasArea)).sort((a, b) => b.sh.threat - a.sh.threat).slice(0, 5), F = foes(u);
      const sly = u.B.hide && u.bon > 0 && u.sh.traits.nimble && S.length + F.length > 0, here = u.y * W + u.x;
      const rate = p => {
        const x = p % W, y = (p / W) | 0; let s = place(u, p);
        for (const e of S) { const c = seeFrom(x, y, u.n, e); s += c === 1 ? e.sh.threat * u.B.cover : c === 3 ? e.sh.threat * u.B.cover * 0.35 : 0; }
        if (sly && s > -4 && F.every(e => seeFrom(x, y, u.n, e) === 1)) s += u.sh.threat * 0.3;
        return s;
      };
      if (u.move > 0 && !flag(u, "noMove")) {
        let bp = here, bs = rate(here) + 0.5;
        for (const p of reach) { if (place(u, p) + 6 < bs) continue; const s = rate(p); if (s > bs && (u.fought || F.some(e => seeFrom(p % W, (p / W) | 0, u.n, e) !== 1))) { bs = s; bp = p; } }
        if (bp !== here) walk(u, bp);
      }
    }
    function hide(u) {
      if (!(u.bon > 0) || !u.B.hide || !u.sh.traits.nimble || !on(u) || hasCond(u, "invisible") || foes(u).some(e => sees(e, u) !== 1)) return;
      u.bon = 0;
      const sneak = 1 + Math.floor(R() * 20) + (u.sh.stealth != null ? u.sh.stealth : u.sh.mods.dex + (u.sh.prof || 2) * 2), ok = foes(u).every(e => sneak >= (e.sh.passive || 10 + e.sh.mods.wis));
      if (ok) addStatus(u, u, { name: "Hidden", mods: { advAtk: 1, disAgainst: 1 }, rounds: 2 });
      ev("buff", u, u.name + (ok ? " hides." : " tries to hide, but is noticed."), { ts: [u.i] });
    }
    /* Before attacking: slip out of everyone's sight, hide, and still have the movement to step out and strike with advantage.
       Only for those who live off Sneak Attack, and only when nothing else would set one up. */
    function stalk(u) {
      if (!u.sh.traits.sneak || !u.sh.traits.nimble || !(u.bon > 0) || !u.B || !u.B.hide || flag(u, "noMove") || hasCond(u, "invisible") || u.st.some(s => s.key === "Hidden")) return;
      u.slip = false; look(u);                                               // the bonus action is for hiding, not for slipping away
      const F = foes(u), a = best(u, "action"), here = u.y * W + u.x, W0 = u.sh.abilities.filter(q => q.weapon && q.finesse && q.attack != null).reduce((m, q) => Math.max(m, q.range), 0);
      if (!F.length || !W0 || (a && a.t && surprises(u, a.t, a.ab, a.p))) { u.slip = true; return; }
      let b = -1, bs = place(u, here) - 4;
      for (const p of reach) {
        const s = place(u, p); if (s <= bs) continue;
        const x = p % W, y = (p / W) | 0, left = u.move - costOf[p];
        if (left < 1 || F.some(e => seeFrom(x, y, u.n, e) !== 1)) continue;
        if (reach.some(q => { const qx = q % W, qy = (q / W) | 0; return Math.max(Math.abs(qx - x), Math.abs(qy - y)) <= left && F.some(e => dist(qx, qy, u.n, e.x, e.y, e.n) <= W0 && seeFrom(qx, qy, u.n, e) !== 1); })) { b = p; bs = s; }
      }
      if (b >= 0) { if (b !== here) walk(u, b); if (on(u)) hide(u); }
      u.slip = true;
    }
    /* Steady Aim: stand still and spend the bonus action for advantage on the next attack. An optional rule for rogues, from level 3. */
    function steady(u) {
      u.bon = 0; u.move = 0; u.slip = false; addStatus(u, u, { name: "Taking Aim", mods: { advAtk: 1 }, rounds: 1, once: 1 });
      ev("buff", u, u.name + " takes careful aim (Steady Aim).", { ts: [u.i] });
    }
    const canSteady = (u, act) => !!(act && u.sh.traits.aim && u.bon > 0 && !u.moved && !u.st.some(s => s.mods.advAtk));
    function takeAim(u, a) {
      if (!u.sh.traits.aim || !(u.bon > 0) || !u.B || u.move < speedOf(u) || u.st.some(s => s.mods.advAtk)) return false;
      if (a && a.t && surprises(u, a.t, a.ab, a.p)) return false;
      const keep = u.move; u.move = 0; look(u); let b = 0;
      for (const q of u.sh.abilities) if (q.weapon && q.finesse && q.attack != null && q.cost === "action") for (const t of foes(u)) {
        const d = ud(u, t), c = d <= q.range ? sees(u, t) : 1; if (c === 1 || edge(u, t, q, d).a !== 0) continue;
        const h = hitChance(u, t, q, d, c), sn = dice(u.sh.traits.sneak).avg; b = Math.max(b, Math.min(t.hp + 5, q.avg + sn) * (1 - (1 - h) * (1 - h)));
      }
      const go = b > (a ? a.score : 0);
      if (!go) { u.move = keep; return false; }
      steady(u); return true;
    }
    /* Would Sneak Attack work with this attack from that square? */
    function surprises(u, t, ab, p) {
      const d = p == null ? ud(u, t) : dist(p % W, (p / W) | 0, u.n, t.x, t.y, t.n), q = ab.multi ? ab.parts[0] : ab;
      if (!q || !q.finesse) return false;
      const e = edge(u, t, q, d).a; return e > 0 || (e === 0 && flankMate(u, t));
    }
    /* House rule: beaten creatures run. True when this one spends its turn doing so. */
    const FEARLESS = ["undead", "construct", "ooze", "plant"];
    function breaks(u) {
      if (!rules.morale || u.sh.kind === "pc" || u.summoner || FEARLESS.includes(u.sh.type)) return false;
      const team = own.filter(v => v.team === u.team), left = team.filter(on).length;
      if (!u.scared) {
        const why = (u.hp <= u.max * 0.25 ? 1 : 0) + (team.length > 2 && left <= team.length / 2 ? 2 : 0);
        if (!(why & ~(u.brave || 0))) return false;                          // one test for each reason to run
        u.brave = (u.brave || 0) | why;
        if (1 + Math.floor(R() * 20) + u.sh.sv.wis >= 10) return false;
        u.scared = 1; ev("cond", u, u.name + " loses heart and runs.");
      }
      if (flag(u, "noMove")) return false;                                    // cornered: fight on
      const x = u.x, y = u.y; u.safe = true;                                  // Disengages, then moves
      flee(u, 1);
      if (on(u) && (foes(u).every(e => sees(e, u) === 1) || u.x === 0 || u.y === 0 || u.x + u.n >= W || u.y + u.n >= H)) { u.fled = u.hp; vanish(u, u.name + " gets away."); return true; }
      return u.x !== x || u.y !== y;
    }
    const settle = u => { if (on(u) && !free(u, u.x, u.y)) nudge(u); };
    /* Zones and hazards on entry. True when it stops the mover. */
    function enter(u) {
      if (!u.sh.fly && G[u.y * W + u.x] === 4 && u.burn !== tick) { u.burn = tick; hurt(null, u, [[roll(R, M.hazard[0]), M.hazard[1]]], { name: "the terrain", magical: true }); }
      for (const z of zones.slice()) if (on(u) && bites(z) && zoneHits(z, u) && !z.startOnly && (z.step || z.hit[u.i] !== tick) && zoneAt(z, u.x, u.y, u.n)) zoneBite(z, u);
      return !on(u) || !!flag(u, "noMove");
    }
    function zoneBite(z, u) {
      z.hit[u.i] = tick;
      if (z.status && !z.dmg && (immuneTo(u, z.status) || u.st.some(s => s.key === z.status.name))) return;
      const o = { magic: !z.innate, conds: z.status && z.status.conds, severe: z.status && z.status.conds && z.status.conds.some(c => COND[c].noAct) };
      const ok = z.save && !u.down ? save(u, z.save.stat, z.save.dc, o) : false;
      if (z.dmg && (!ok || z.half)) {
        const lost = hurt(z.src, u, z.dmg.map(([s, ty]) => [Math.floor(roll(R, s) * (ok ? 0.5 : 1)), ty]), { name: z.name, magical: true, weapon: false });
        if (z.pool && (z.pool -= lost) <= 0 && zones.includes(z)) { zones.splice(zones.indexOf(z), 1); rezone(); }
      }
      if (ok && z.immuneOnSave) (z.memo = z.memo || new Set()).add(u.i);
      if (z.status && !ok && on(u) && addStatus(z.src, u, Object.assign({ saveStat: z.save && z.save.stat }, z.status), z.conc, z.save && z.save.dc, !z.innate)) ev("cond", u, u.name + ": " + z.status.name.toLowerCase() + " (" + z.name + ").");
    }
    /* Moving an area: clouds that drift, and flaming spheres that are steered. */
    function shift(z, c) { z.c = c; z.cells = areaCells(z.ar, c % W, (c / W) | 0, 0, 0); rezone(); }
    function drift(z) {
      const x = z.c % W, y = (z.c / W) | 0, dx = x - z.src.x, dy = y - z.src.y, l = Math.hypot(dx, dy) || 1, k = z.drift / 5, nx = Math.round(x + dx / l * k), ny = Math.round(y + dy / l * k);
      if (nx < 0 || ny < 0 || nx >= W || ny >= H || G[ny * W + nx] === 1) return;
      shift(z, ny * W + nx); ev("zone", z.src, z.name + " drifts " + z.drift + " feet.");
    }
    function steer(u) {
      const z = zones.find(q => q.src === u && q.steer); if (!z) return false;
      const worth = cells => { let v = 0; for (const t of units) if (on(t) && inCells(cells, t.x, t.y, t.n)) v += vZone(u, t, z) * (t.team === u.team ? -1.4 : 1); return v; };
      const cx = z.c % W, cy = (z.c / W) | 0; let b = null, bv = worth(z.cells) * 0.6 + 1;
      for (const e of foes(u)) { const c = e.y * W + e.x; if (dist(cx, cy, 1, e.x, e.y, 1) > z.steer || G[c] === 1 || los(z.c, c) === 1) continue; const v = worth(areaCells(z.ar, e.x, e.y, 0, 0)); if (v > bv) { bv = v; b = c; } }
      if (b === null) return false;
      shift(z, b); ev("zone", u, u.name + " steers " + z.name + ".");
      for (const t of units) if (on(t) && zoneHits(z, t) && z.hit[t.i] !== tick && zoneAt(z, t.x, t.y, t.n)) zoneBite(z, t);
      return true;
    }
    /* Fire eats webs. */
    function scorch(cells) {
      for (const z of zones.slice()) if (z.burns && z.cells && zones.includes(z)) {
        const left = z.cells.slice(); let n = 0, rest = 0;
        for (let i = 0; i < left.length; i++) if (left[i]) { if (cells[i]) { left[i] = 0; n++; } else rest++; }
        if (!n) continue;
        const inside = units.filter(t => on(t) && inCells(z.cells, t.x, t.y, t.n) && inCells(cells, t.x, t.y, t.n));
        z.cells = left; if (!rest) zones.splice(zones.indexOf(z), 1);
        rezone(); ev("zone", null, z.name + " burns away.");
        for (const t of inside) { for (const s of t.st.slice()) if (z.status && s.key === z.status.name) removeStatus(t, s, "burned through"); hurt(null, t, [[roll(R, "2d4"), "fire"]], { name: "the burning " + z.name.toLowerCase(), magical: true, weapon: false }); }
      }
    }
    /* Walk toward the nearest enemy that can be reached at all. */
    function approach(u, budget, exit) {
      if (budget <= 0) return false;
      const target = goal && !exit && u.B && u.team === 0 && foes(u).find(e => e.sh.role === "ritual"), F = target ? [target] : foes(u);
      if (!F.length && !exit) return false;
      const want = u.sh.ranged ? Math.max(5, Math.min(60, ...u.sh.abilities.filter(a => !a.melee && a.cost === "action" && a.side !== "ally" && a.side !== "self" && a.range > 5).map(a => a.range))) : Math.max(5, u.sh.reach);
      let goal_ = -1;
      flood(u, W * H > 1600 ? 3000 : 200, true, p => {
        const x = p % W, y = (p / W) | 0;
        if (exit) { if (x + u.n > exitCol) { goal_ = p; return true; } return false; }
        for (const e of F) if (dist(x, y, u.n, e.x, e.y, e.n) <= want && seeFrom(x, y, u.n, e, u) !== 1) { goal_ = p; return true; }
        return false;
      });
      if (goal_ < 0) return false;
      const line = pathTo(goal_);
      const old = u.move; u.move = budget;
      look(u);
      let pick = -1, bc = 1e9;
      const rank = new Map(line.map((p, i) => [p, line.length - i]));
      for (const p of reach) {
        let r = 1e9;
        const x = p % W, y = (p / W) | 0;
        for (const [q, k] of rank) { const d = Math.max(Math.abs(q % W - x), Math.abs(((q / W) | 0) - y)); if (k + d * 1.3 < r && (d < 2 || los(p, q) !== 1)) r = k + d * 1.3; }
        r -= clamp(place(u, p), -20, 0) * 0.25;
        if (r < bc) { bc = r; pick = p; }
      }
      const moved = pick >= 0 && pick !== u.y * W + u.x;
      if (moved) walk(u, pick);
      u.move = Math.max(0, Math.min(old, u.move));
      return moved;
    }

    /* --- doing --- */
    function targetsIn(u, o) {
      const ab = o.ab, hit = [];
      for (const t of units) {
        if (t.dead) continue;
        const inA = o.cells ? inCells(o.cells, t.x, t.y, t.n) : t !== u && ud(u, t) <= ab.area.size && seeFrom(u.x, u.y, u.n, t, THROUGH) !== 1;
        if (!inA) continue;
        if (ab.area.selective && t.team === u.team) continue;
        if (t.down && t.team !== u.team && (!ab.dmg || ab.area.max)) continue;   // a blast hurts the dying as well
        hit.push(t);
      }
      if (ab.area.max && hit.length > ab.area.max) { hit.sort((a, b) => vSingle(u, b, ab, o.slot, 30, 2) - vSingle(u, a, ab, o.slot, 30, 2)); hit.length = ab.area.max; }
      return hit;
    }
    function counter(u, ab, slot) {
      if (ab.spell == null || ab.spell < 1 || ab.innate) return false;
      for (const e of units) {
        if (e.team === u.team || !e.react || !canAct(e) || modAny(e, "noReact")) continue;
        const c = e.sh.abilities.find(a => a.special === "counterspell");
        if (!c || slot < 2 || ud(e, u) > 60 || sees(e, u) === 1 || (hasCond(e, "blinded") && !e.sh.blind)) continue;
        const sl = pickSlot(e, c);
        if (sl === null) continue;
        if (!decide(e, u.name + " casts " + ab.name + (slot ? " (level " + slot + ")" : "") + ".", [{ id: c.id, name: c.name, note: sl >= slot ? "stops it" : "may stop it" }], c)) continue;
        e.react--; spend(e, c, sl);
        const ok = sl >= slot || 1 + Math.floor(R() * 20) + c.mod >= 10 + slot;
        ev("cast", e, e.name + " tries to counter " + ab.name + (ok ? " and succeeds." : " and fails."));
        if (ok) { e.S.prevented += Math.max(ab.avg, 6); return true; }
      }
      return false;
    }
    function useOption(u, o) {
      carryOut(u, o); if (o.ab.spell == null || o.ab.none || !on(u)) return;
      if (u.sh.traits.hellfire && o.ab.dmg && o.ab.dmg.some(d => d[1] === "fire")) addStatus(u, u, { name: "Hellfire", mods: { scorch: ["1d4", "fire"] }, until: "tgtEnd", rounds: 1 });
      punish(u, o.ab);
    }
    function carryOut(u, o) {
      const ab = o.ab; if (ab.none) return;
      if (o.p !== u.y * W + u.x && !walk(u, o.p)) return;
      if (!on(u) || flag(u, "noAct")) return;
      if (o.t && !on(o.t)) return;
      spend(u, ab, o.slot);
      if (ab.cost === "action" && (ab.multi || ab.weapon)) u.struck = 1;
      if (ab.slot) u.cast = 1;
      if (!ab.multi && ab.attack == null) { const y = u.S.by[ab.name] = u.S.by[ab.name] || { uses: 0, dmg: 0, hits: 0 }; y.uses++; }
      if (ab.multi) { volley(u, ab, o.t); more = 0; nick(u, ab, o.t); return; }
      const up = o.slot > ab.slot ? o.slot - ab.slot : 0;
      if (ab.attack == null || ab.spell != null) ev("cast", u, u.name + (ab.spell != null ? " casts " : " uses ") + ab.name + (up ? " with a level " + o.slot + " slot" : "") + (o.t ? " on " + o.t.name : "") + ".", { tg: o.t ? o.t.i : -1, cells: events && o.cells ? pack(o.cells) : events && o.aura ? pack(auraCells(u, ab.area.size)) : undefined, ty: ab.dmg && ab.dmg[0] ? ab.dmg[0][1] : ab.heal ? "heal" : "magic", a: ab.name });
      if (counter(u, ab, o.slot || ab.spell)) return;
      if (ab.spell != null) reveal(u);
      let conc = 0;
      if (ab.conc) { dropConc(u); conc = ++sid; u.conc = { id: conc, name: ab.name, l: ab.spell ? o.slot || ab.spell : 0 }; }
      const heldBefore = conc;
      if (ab.grants) addStatus(u, u, Object.assign({ rounds: 10 }, ab.grants), conc);
      if (ab.shape && ab.side === "ally") {
        const t = o.ts[0]; if (!room(t, o.form.n)) return endConc(u, conc);
        addStatus(u, t, { name: "Beast form", rounds: 99 }, conc); become(t, Object.assign({}, o.form, { id: t.sh.id, name: t.sh.name, kind: t.sh.kind, level: t.sh.level, pools: {} })); return;
      }
      if (ab.shape) { become(u, o.form); return; }
      if (ab.special === "dispel") { dispel(u, ab, o); return; }
      if (ab.summon) { summon(u, ab, o.slot || ab.slot || 0, conc); return endConc(u, heldBefore); }

      if (ab.side === "self" || ab.side === "ally") {
        for (const t of o.ts) {
          if (ab.raise) { if (t.dead) revive(t); continue; }
          if (ab.heal) healUp(u, t, roll(R, ab.heal) + (up && ab.up.heal ? up2(ab.up.heal, up) : 0), ab.name);
          if (ab.status) addStatus(u, t, ab.status, conc);
          if (ab.cure) for (const s of t.st.slice()) if (s.conds.some(c => ab.cure.includes(c))) removeStatus(t, s, "cured");
        }
        if (ab.status) ev("buff", u, o.ts.map(t => t.name).join(", ") + ": " + ab.status.name + ".", { ts: o.ts.map(t => t.i) });
        return endConc(u, heldBefore);
      }
      if (ab.special === "sleep") {
        let pool = roll(R, ab.pool) + (up ? roll(R, up * 2 + "d8") : 0);
        for (const t of targetsIn(u, o).filter(t => t !== u && on(t) && !immuneTo(t, ab.status) && !t.st.some(s => s.key === ab.status.name)).sort((a, b) => a.hp - b.hp)) { if (t.hp > pool) break; pool -= t.hp; addStatus(u, t, ab.status, 0); ev("cond", t, t.name + " falls asleep."); }
        return;
      }
      if (ab.zone) {
        const z = Object.assign({ name: ab.name, src: u, left: 10, hit: {}, conc }, zoneOf(ab, o.slot));
        if (!z.follow) { z.cells = o.cells || auraCells(u, ab.area.size); z.c = o.c; z.ar = ab.area; if (ab.zone.cage) z.cage = o.t.i; }
        if (z.solid === 2) { for (const c in hurtWall) if (z.cells[c]) { hurtWall = Object.assign({}, hurtWall); delete hurtWall[c]; } }
        zones.push(z); rezone();
        if (z.follow) { ev("zone", u, "", { zone: z.name }); }
        else if (bites(z) && !z.startOnly && !z.late && !z.step) for (const t of units) if ((on(t) || (t.down && z.dmg)) && zoneHits(z, t) && zoneAt(z, t.x, t.y, t.n)) zoneBite(z, t);
        if (z.solid || (!ab.dmg && !ab.area)) return;
        if (!ab.dmg && !ab.status) return;
      }
      if (ab.area) {
        if (zones.length && (ab.dmg || []).some(q => q[1] === "fire") && zones.some(z => z.burns)) scorch(o.cells || auraCells(u, ab.area.size));
        const hits = targetsIn(u, o), rolled = (ab.dmg || []).map(([s, ty]) => [roll(R, s, false, lowOf(u, ab, ty)), ty]);
        if (up && ab.up && ab.up.dmg && rolled[0]) rolled[0][0] += up2(ab.up.dmg, up, lowOf(u, ab, rolled[0][1]));
        u.S.aoeCasts++; u.S.aoeHits += hits.filter(t => t.team !== u.team && on(t)).length;
        const from = !ab.area.self && o.c != null ? { x: o.c % W, y: (o.c / W) | 0, n: 1 } : u;
        for (const t of hits) if (ab.attack != null) { if (on(u) && on(t)) strike(u, t, ab); } else resolveSave(u, t, ab, rolled, conc, from);
        return endConc(u, heldBefore);
      }
      if (ab.attack != null) {
        const n = (ab.count || 1) + (ab.up && ab.up.count ? up * ab.up.count : 0);
        const shot = up && ab.up && ab.up.dmg ? Object.assign({}, ab, { dmg: ab.dmg.map((d, i) => i ? d : [d[0] + ("+" + ab.up.dmg).repeat(up), d[1]]) }) : ab;
        for (let i = 0; i < n && on(u); i++) {
          let t = o.t;
          if (!on(t)) t = foes(u).filter(e => ud(u, e) <= ab.range && sees(u, e) !== 1).sort((a, b) => vSingle(u, b, ab, 0, ud(u, b), 2) - vSingle(u, a, ab, 0, ud(u, a), 2))[0];
          if (!t) break;
          strike(u, t, shot);
        }
        nick(u, ab, o.t);
        return endConc(u, heldBefore);
      }
      if (ab.slay) {
        const was = o.t.used.phase;
        if (o.t.hp <= ab.slay) { hurt(u, o.t, [[o.t.hp + o.t.temp, "force"]], { name: ab.name, raw: 1 }); if (!o.t.dead && o.t.used.phase === was) die(o.t); }
        else ev("miss", u, o.t.name + " is too strong for the word.", { tg: o.t.i });
        return;
      }
      const rolled = (ab.dmg || []).map(([s, ty]) => [roll(R, s, false, lowOf(u, ab, ty)), ty]);
      if (up && ab.up && ab.up.dmg && rolled[0]) rolled[0][0] += up2(ab.up.dmg, up, lowOf(u, ab, rolled[0][1]));
      const others = also(u, ab, o.slot, o.t, u.x, u.y);
      resolveSave(u, o.t, ab, rolled, conc, u, ab.darts ? ab.darts + up : 0);
      for (const [, t] of others) if (on(t)) resolveSave(u, t, ab, rolled, conc, u);
      endConc(u, heldBefore);
    }
    const up2 = (d, n, low) => { let t = 0; for (let i = 0; i < n; i++) t += roll(R, d, false, low); return t; };
    /* A concentration spell nobody failed against is not worth holding. */
    function endConc(u, id) { if (id && u.conc && u.conc.id === id && !units.some(v => v.st.some(s => s.conc === id) || (v.from === id && !v.dead)) && !zones.some(z => z.conc === id)) u.conc = null; }
    const pack = c => { const a = []; for (let i = 0; i < c.length; i++) if (c[i]) a.push(i); return a; };
    function auraCells(u, r) { const c = new Uint8Array(W * H); const k = Math.ceil(r / 5) + 1, x1 = Math.min(W, u.x + u.n + k), y1 = Math.min(H, u.y + u.n + k); for (let y = Math.max(0, u.y - k); y < y1; y++) for (let x = Math.max(0, u.x - k); x < x1; x++) if (G[y * W + x] !== 1 && dist(x, y, 1, u.x, u.y, u.n) <= r) c[y * W + x] = 1; return c; }
    /* `from` is where it comes from, for cover: the caster, or the point an area spreads from. */
    function resolveSave(u, t, ab, rolled, conc, from, darts) {
      const st = ab.status, base = rolled.reduce((a, r) => a + r[0], 0);
      if (!ab.dmg && st && immuneTo(t, st, u)) { ev("miss", u, t.name + " is immune.", { tg: t.i }); return; }
      let ok = false;
      if (ab.save) {
        const o = { magic: ab.spell != null || ab.magical, conds: st && st.conds, worth: base / 2, severe: (st && ((st.conds || []).some(c => COND[c].noAct) || (st.mods || {}).oneAttack)) || base > t.max * 0.25 || (base > 0 && base >= t.hp + t.temp), txt: "lies helpless" };
        if (ab.save.stat === "dex" && !ab.noCover && t !== u) { const p = from || u; if (seeFrom(p.x, p.y, p.n, t, THROUGH) === 3) o.cover = 2; }   // half cover
        if (ab.save.stat === "dex" && !ab.area && !(ab.targets > 1) && t !== u && t.sh.traits.shieldWall && canAct(t)) o.cover = (o.cover || 0) + 2;
        if (ab.spell != null && t !== u && ud(u, t) <= 5) o.close = 1;
        ok = t.down ? false : save(t, ab.save.stat, ab.save.dc, o);
        ev("save", t, t.name + " " + o.txt + " and " + (ok ? "saves." : "fails."));
        if (ok && st && st.shrug) resist(t, st, u);
      }
      if (!ok && ab.destroy != null && t.sh.cr != null && t.sh.cr <= ab.destroy && t.sh.type === "undead") { hurt(u, t, [[t.hp + t.temp, "radiant"]], { name: ab.name, magical: true, weapon: false }); return; }
      if (rolled.length) {
        let k = ok ? (ab.save.half ? 0.5 : 0) : 1;
        if (t.sh.traits.evasion && ab.save && ab.save.stat === "dex" && ab.save.half) k = ok ? 0 : 0.5;
        else if (t.sh.traits.shieldWall && ok && ab.save.stat === "dex" && ab.save.half && t !== u && canReact(t) && decide(t, t.name + " has saved against " + ab.name + ".", [{ id: "shield-wall", name: "Shield Master", note: "take no damage" }], base >= 8 ? {} : null)) { t.react--; k = 0; t.S.prevented += Math.min(t.hp, Math.floor(base / 2)); ev("cast", t, t.name + " ducks behind the shield and takes nothing.", { rx: 1, soft: 1 }); }
        if (k > 0) hurt(u, t, rolled.map(([v, ty]) => [Math.floor(v * k), ty]), { name: ab.name, magical: true, weapon: false, darts });
        if (k > 0 && u.team !== t.team && base > 0 && (t.sh.rx.rebuke || t.sh.rx.slip || t.spite)) answer(u, t, ab, false);
      }
      if (ab.push && !ok && on(t)) shove(u, t, ab.push);
      if (st && !ok && on(t) && addStatus(u, t, Object.assign({ saveStat: ab.save && ab.save.stat }, st), conc, ab.save && ab.save.dc, ab.spell != null || ab.magical)) ev("cond", t, t.name + ": " + st.name.toLowerCase() + ".");
      if (ab.lifesteal && !ok) healUp(u, u, Math.floor(base * ab.lifesteal), ab.name);
    }
    /* Pushed straight away, until something is in the way. */
    function shove(u, t, squares) {
      const x0 = t.x, y0 = t.y, dx = t.x + (t.n - 1) / 2 - u.x - (u.n - 1) / 2, dy = t.y + (t.n - 1) / 2 - u.y - (u.n - 1) / 2, l = Math.max(Math.abs(dx), Math.abs(dy));
      if (!l) return;
      for (let i = 1; i <= squares; i++) { const x = Math.round(x0 + dx / l * i), y = Math.round(y0 + dy / l * i); if (!fits(t, x, y) || !free(t, x, y)) break; t.x = x; t.y = y; }
      if (t.x !== x0 || t.y !== y0) { ev("move", t, u.name + " pushes " + t.name + " back."); enter(t); }
    }
    /* Several attacks in a row; each may pick a new target if the first is down. */
    function volley(u, ab, t) {
      const parts = modAny(u, "oneAttack") ? ab.parts.slice(0, 1) : ab.parts, tally = {};
      more = parts.length;
      for (let p of parts) {
        more--; if (!on(u) || flag(u, "noAct")) return;
        if (!t || !on(t) || ud(u, t) > rangeOf(u, p) || sees(u, t) === 1) {
          look(u);
          let b = null, bs = 0;
          const hunt = p => { for (const e of foes(u)) { const s = spot(u, e.x, e.y, e.n, rangeOf(u, p)); if (!s) continue; const v = vSingle(u, e, p, 0, s.d, s.cov) + Math.min(0, s.s); if (v > bs) { bs = v; b = [e, s]; } } };
          hunt(p);
          if (!b && ab.alt) { p = u.sh.by[ab.alt]; hunt(p); }               // nobody left in reach: throw or shoot instead
          if (!b) continue;
          if (!walk(u, b[1].p)) return;
          t = b[0];
          if (!on(t)) continue;
        }
        if (p.attack != null) {
          const hit = strike(u, t, p); if (!hit || !ab.combo) continue;
          tally[t.i] = (tally[t.i] || 0) + 1;
          if (tally[t.i] === 2 && on(t) && on(u) && !(ab.combo.not && ab.combo.not.includes(t.sh.type))) { u.S.did[ab.id + "+"] = 1; applyRider(u, t, ab.combo, ab); }   // two hits on the same target
        }
        else { ev("cast", u, u.name + " uses " + p.name + " on " + t.name + ".", { tg: t.i, a: p.name, ty: "magic" }); resolveSave(u, t, p, (p.dmg || []).map(([s, ty]) => [roll(R, s), ty]), 0); }
      }
    }

    /* --- turns --- */
    const standing = t => own.some(u => u.team === t && on(u)) || units.some(u => u.parent && !u.summoner && u.team === t && on(u));
    const over = () => done !== null || !standing(0) || !standing(1);
    /* Nobody can be reached this turn, even at a run. If they are coming anyway, better to wait with a weapon up than to run into them. */
    function waitFor(u) {
      if (!u.B || u.B.rush || u.sh.abil.int <= 4 || !canReact(u) || goal) return null;
      const F = foes(u).filter(canAct); let top = null;
      for (const a of u.sh.abilities) {
        if (!canReady(a) || (top && a.avg <= top.avg)) continue;
        if (F.some(e => { const d = ud(u, e); return e.sh.reach && !e.sh.ranged && !flag(e, "noMove") && d > a.range && d - speedOf(e) * 5 <= Math.min(a.range, e.sh.reach) || (!a.melee && d <= a.range && sees(u, e) === 1); })) top = a;
      }
      return top;
    }
    /* Under somebody else's control: strikes the nearest friend. Returns false when there is nobody to turn on. */
    function betray(u, s) {
      const F = mates(u).filter(v => v !== u), a = u.sh.abilities.filter(q => q.weapon && q.attack != null && !q.area && !q.multi && !q.daily && !q.use && q.cost === "action").sort((x, y) => y.avg - x.avg);
      u.S.lost++; if (s.src.team !== u.team) { s.src.S.control += u.sh.threat; s.src.S.held = (s.src.S.held || 0) + 1; }
      look(u);
      const all = a.flatMap(ab => F.map(t => ({ ab, t, s: spot(u, t.x, t.y, t.n, ab.range) }))).filter(o => o.s).sort((x, y) => y.ab.avg - x.ab.avg || ud(u, x.t) - ud(u, y.t));
      if (!all.length) { ev("lost", u, u.name + " stands idle, under " + s.src.name + "'s control."); return; }
      const o = all[0]; ev("cond", u, u.name + " turns on " + o.t.name + ", under " + s.src.name + "'s control.");
      if (!walk(u, o.s.p)) return;
      for (let i = 0; i < u.sh.attacks && on(u) && on(o.t) && ud(u, o.t) <= o.ab.range; i++) strike(u, o.t, o.ab, { rx: 1 });
    }
    /* Reel: drag everyone this creature holds closer. */
    function reel(u, squares) {
      for (const v of foes(u)) if (holds(u, v)) {
        const was = v.x + "," + v.y;
        for (let i = 0; i < squares && ud(u, v) > 5; i++) {
          let b = null, bd = ud(u, v);
          for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
            const x = v.x + dx, y = v.y + dy;
            if (x < 0 || y < 0 || x >= W || y >= H || !fits(v, x, y) || !free(v, x, y)) continue;
            const d = dist(x, y, v.n, u.x, u.y, u.n);
            if (d < bd) { bd = d; b = [x, y]; }
          }
          if (!b) break;
          [v.x, v.y] = b;
        }
        if (was !== v.x + "," + v.y) { ev("move", v, u.name + " drags " + v.name + " closer."); enter(v); }
      }
    }
    function startTurn(u) {
      tick++; cur = u; dawn = true;
      u.cast = 0; u.moved = 0; u.struck = 0; u.bon = 0; u.slip = false; u.readied = null; u.safe = !!u.sh.traits.flyby; u.leg = u.sh.traits.legendary || 0; u.legDone = {}; u.crush = null; u.spite = 0;
      if (u.sh.traits.reel && canAct(u)) reel(u, u.sh.traits.reel / 5);
      // Effects that last until this creature's turn comes round.
      for (const v of units) for (const s of v.st.slice()) if (s.src === u && s.until === "srcStart" && s.born !== tick && --s.left <= 0) removeStatus(v, s, "time is up");
      for (let i = zones.length - 1; i >= 0; i--) if (zones[i].src === u && !zones[i].innate && --zones[i].left <= 0) { const z = zones[i]; zones.splice(i, 1); rezone(); if (z.conc && u.conc && u.conc.id === z.conc) dropConc(u, "time is up"); }
      dawn = false;
      if (boons) auras();
      if (u.sh.traits.displaced && on(u)) addStatus(u, u, { name: "Displaced", mods: { disAgainst: 1 }, endOnDmg: 1, until: "hurt", rounds: 99 });
      if (u.conc && on(u) && zones.some(z => z.cage != null && z.src === u && z.conc === u.conc.id) && foes(u).every(caged)) dropConc(u, "lets it go");
      for (const z of zones.slice()) if (z.drift && z.src === u && z.c != null) drift(z);
      if (u.down) {
        const d = 1 + Math.floor(R() * 20);
        if (d === 20) healUp(null, u, 1, "a natural 20");
        else { if (d === 1) u.df += 2; else if (d < 10) u.df++; else u.ds++; ev("death", u, u.name + " makes a death save: " + d + (d >= 10 ? ", success." : ", failure.")); if (u.df >= 3) die(u); else if (u.ds >= 3) u.stable = true; }
        if (u.down) for (const z of zones.slice()) if (!u.dead && z.dmg && !z.step && zoneHits(z, u) && z.hit[u.i] !== tick && zoneAt(z, u.x, u.y, u.n)) zoneBite(z, u);   // lying in a cloud of blades
        if (u.down || u.dead) return false;
      }
      u.react = modAny(u, "noReact") ? 0 : 1 + (u.sh.traits.extraReact || 0);
      ev("turn", u, u.name + "'s turn.");
      for (const a of u.sh.abilities) if (a.use && a.use.recharge && u.ready[a.id] === false && 1 + Math.floor(R() * 6) >= a.use.recharge) u.ready[a.id] = true;
      if (u.sh.traits.survivor && u.hp <= u.max / 2) healUp(u, u, u.sh.traits.survivor, "Survivor");
      const rg = u.sh.traits.regen;
      if (rg) { if (!u.stopRegen) healUp(u, u, rg.n, "regeneration"); u.stopRegen = false; }
      for (const s of u.st.slice()) if ((s.bound || s.conds.includes("grappled")) && (!canAct(s.src) || ud(u, s.src) > Math.max(5, s.src.sh.reach))) removeStatus(u, s, "no longer held");
      for (const s of u.st.slice()) {
        if (s.dot && on(u)) { hurt(s.src, u, [[roll(R, s.dot[0]), s.dot[1]]], { name: s.name, magical: true }); }
        if (s.tempTurn) u.temp = Math.max(u.temp, s.tempTurn);
      }
      if (!u.sh.fly && on(u) && G[u.y * W + u.x] === 4) enter(u);
      for (const z of zones.slice()) if (on(u) && bites(z) && !z.step && zoneHits(z, u) && z.hit[u.i] !== tick && zoneAt(z, u.x, u.y, u.n)) zoneBite(z, u);
      return on(u);
    }
    function endTurn(u) {
      if (u.dry && u.dry !== tick) u.dry = 0;
      const c = u.crush; u.crush = null;                                     // Crusher: one step back, unless a friend is busy with it
      if (c && on(u) && on(c) && SIZE_RANK[c.sh.size] <= SIZE_RANK[u.sh.size] + 1 && !c.st.some(s => s.bound || s.conds.includes("grappled")) && !units.some(v => v !== u && v.team === u.team && on(v) && !v.sh.ranged && ud(v, c) <= 5)) shove(u, c, 1);
      if (u.sh.traits.aim) u.st = u.st.filter(s => s.key !== "Taking Aim");   // an aim that was not used does not last
      for (const s of u.st.slice()) {
        if (!u.st.includes(s)) continue;
        if (s.until === "tgtEnd" && s.born !== tick && --s.left <= 0) { removeStatus(u, s, "time is up"); continue; }
        if (s.save && !s.saveHurt && s.born !== tick && on(u)) {
          if (save(u, s.save.stat, s.save.dc, { conds: s.conds, magic: s.magic })) { removeStatus(u, s, "saved"); if (s.shrug) resist(u, s, s.src); }
          else if (s.worsen) { u.st.splice(u.st.indexOf(s), 1); addStatus(s.src, u, s.worsen, 0); ev("cond", u, u.name + ": " + s.worsen.name.toLowerCase() + "."); }
        }
      }
    }
    function takeTurn(u) {
      u.S.turns++;
      const lock = flag(u, "noAct");
      if (lock) {
        u.S.lost++;
        if (lock.src.team !== u.team) { lock.src.S.control += u.sh.threat; lock.src.S.held = (lock.src.S.held || 0) + 1; }
        ev("lost", u, u.name + " loses the turn (" + lock.name.toLowerCase() + ").");
        if (lock.conds.includes("fleeing") && !flag(u, "noMove")) flee(u);
        return;
      }
      if (breaks(u)) return;
      if (!on(u)) return;
      search(u);
      u.move = speedOf(u); u.fought = 0; u.gave = 0;
      const prone = u.st.find(s => s.conds.includes("prone"));
      if (prone && u.move > 0) { u.move = u.sh.traits.athlete ? u.move - 1 : Math.floor(u.move / 2); removeStatus(u, prone, "stands up"); }
      u.bon = modAny(u, "oneAttack") ? 0 : 1;
      const own_ = u.st.find(s => s.conds.includes("thrall")); if (own_) return betray(u, own_);
      if (goal && u.sh.role === "ritual") { ev("goal", u, u.name + " keeps chanting (" + round + " of " + goal.n + ")."); return; }
      if (goal && u.sh.role === "vip") { u.safe = true; flee(u, 1); if (on(u)) addStatus(u, u, { name: "Dodging", mods: { disAgainst: 1, saveAdv: ["dex"] }, rounds: 1 }); return; }
      const T = { act: 1 + (u.sh.traits.extraAct || 0), quick: modAny(u, "hasteAct") ? 1 : 0, surge: u.sh.traits.surge && !ablate[u.team].noDaily ? u.sh.traits.surge : 0, dashed: false };
      u.slip = !!u.sh.traits.nimble;                                          // Disengage or Hide as a bonus action
      if (byHand(u.team) && !trial && !u.summoner) return human(u, T);
      if (goal && goal.k === "escape" && u.team === 0 && !u.summoner && bolt(u, T)) return;
      if (u.sh.traits.reckless && !u.sh.ranged) addStatus(u, u, { name: "Reckless", mods: { advAtk: "melee", advAgainst: 1 }, rounds: 1 });
      carryOn(u, T);
    }
    /* Goal: get off the far side of the map. Runs first and fights with what is left. */
    const exitCol = goal && goal.k === "escape" ? (() => { for (let x = W - 1; x > 0; x--) for (let y = 0; y < H; y++) if (G[y * W + x] !== 1 && G[y * W + x] !== 5) return x; return W - 1; })() : W - 1;
    function leave(u) { if (!on(u) || u.x + u.n <= exitCol) return false; if (u.base) unform(u); u.fled = u.hp; u.away = 1; vanish(u, u.name + " gets out."); if (!standing(0)) done = own.filter(v => v.team === 0 && v.away).length * 2 >= own.filter(v => v.team === 0).length ? 0 : 1; return true; }
    function bolt(u, T) {
      look(u);
      const hurtMate = mates(u).length < own.filter(v => v.team === 0 && !v.dead).length, h = hurtMate && T.act ? best(u, "action", false, a => !!a.heal) : null;
      if (h && h.ts && h.ts[0].down) { T.act = 0; useOption(u, h); }          // nobody is left behind if a potion can help it
      if (on(u) && u.move > 0) approach(u, u.move, true);
      if (leave(u) || !on(u)) return true;
      u.move = 0; look(u);
      const near = (exitCol + 1 - u.x - u.n) <= speedOf(u), a = T.act && !near ? best(u, "action") : null;
      if (T.act && speedOf(u) > 0 && (!a || a.score < u.sh.threat * 0.5)) { T.act = 0; u.move = speedOf(u); ev("dash", u, u.name + " dashes."); approach(u, u.move, true); u.move = 0; if (leave(u) || !on(u)) return true; }
      return false;
    }
    /* For the replay: what this creature weighed up before choosing. Only worked out when a fight is recorded. */
    const optName = (u, o) => { const f = Math.max(0, costOf[o.p]) * 5; return { n: o.ab.name + (o.form ? " (" + o.form.shape + ")" : o.slot > (o.ab.slot || 99) ? " (level " + o.slot + ")" : ""), t: o.t ? o.t.name : o.ts ? o.ts.map(t => t.name).slice(0, 3).join(", ") : "", hit: o.cells ? units.filter(v => on(v) && v.team !== u.team && inCells(o.cells, v.x, v.y, v.n)).length : 0, f, s: Math.round(o.score * 10) / 10 }; };
    function recall(u, cost, a) {
      if (!events || trial || !opt.why) return;
      const l = [], seenIt = new Set();
      for (const o of best(u, cost, true).concat(a).sort((x, y) => y.score - x.score)) { const q = optName(u, o), k = q.n + "/" + q.t + (o.t || o.ts ? "" : q.hit); if (seenIt.has(k)) continue; seenIt.add(k); l.push(q); if (l.length >= 6) break; }
      const me = optName(u, a), at = l.findIndex(q => q.n === me.n && q.t === me.t); if (at >= 0) l[at].me = 1; else l.push(Object.assign(me, { me: 1 }));
      thought = { u: u.i, c: cost, l, plan: u.B ? "" : "basic" };
    }
    /* The Dodge action. Dwarven Fortitude spends a hit die on it as well. */
    function dodge(u) {
      addStatus(u, u, { name: "Dodging", mods: { disAgainst: 1, saveAdv: ["dex"] }, rounds: 1 }); ev("buff", u, u.name + " takes the Dodge action.", { ts: [u.i] });
      const f = u.sh.traits.fort; if (f && (u.used.fort || 0) < f[1] && u.hp < u.max && !ablate[u.team].noDaily) { u.used.fort = (u.used.fort || 0) + 1; healUp(u, u, Math.max(1, roll(R, f[0])), "Dwarven Fortitude"); }
    }
    const digsIn = (u, a) => { const f = u.sh.traits.fort; return f && !trial && u.B && (u.used.fort || 0) < Math.min(2, f[1]) && !ablate[u.team].noDaily && u.hp <= u.max * 0.35 && dice(f[0]).avg * 1.6 > (a ? a.score : 0); };
    /* The rest of a turn. T holds what is left to spend; `first` is a move already decided on. */
    function carryOn(u, T, first) {
      let act = Math.min(1, T.act), more = T.act - act, quick = T.quick, surge = T.surge, dashed = T.dashed;   // more: whole extra actions
      const slowed = modAny(u, "oneAttack");
      if (first) { act = 0; if (first.ab.side !== "self") u.fought = 1; useOption(u, first); }
      if (act && !first && !trial) stalk(u);
      for (let guard = 0; guard < 10 && on(u) && !over() && !flag(u, "noAct"); guard++) {
        if (!act && more > 0) { more--; act = 1; if (dashed) dashed = false; }
        look(u);
        const b = u.bon && !(slowed && !act) ? best(u, "bonus") : null;
        if (b && (b.ab.side || b.ab.status || !act)) { recall(u, "bonus", b); u.bon = 0; useOption(u, b); continue; }   // buffs come before attacks
        if (act) {
          let a = best(u, "action"); if (!trial && takeAim(u, a)) continue; look(u); const w = wakeOption(u), x = escapeOption(u, a);
          // One big spell, or a bonus-action attack spell plus something that needs no slot? Only one levelled spell fits in a turn.
          if (a && a.ab.slot && u.B && u.bon && !u.cast) {
            const c = best(u, "bonus", false, q => q.slot && !q.side);
            if (c) { const plain = best(u, "action", false, q => !q.slot); if ((plain ? plain.score : 0) + c.score * (c.ab.grants ? Math.min(3, est()) : 1) > a.score * 1.05) { recall(u, "bonus", c); u.bon = 0; useOption(u, c); continue; } }
          }
          if (u.sh.blinks && blink(u, act, !a)) { if (u.gave) act = u.gave = 0; continue; }
          if (x) { act = 0; escape(u, x); continue; }
          if (digsIn(u, a)) { act = 0; dodge(u); continue; }
          const r = fallBack(u, a); if (r) { act = 0; u.safe = true; ev("buff", u, u.name + " disengages.", { ts: [u.i] }); walk(u, r.p); u.move = 0; continue; }
          if (w && (!a || w.v > a.score)) { act = 0; wake(u, w); continue; }
          const quickest = a; if (a && u.B && u.B.think && !trial) a = ponder(u, a, { act: act + more, quick, surge, dashed });
          if (a) recall(u, "action", a); if (a && a !== quickest && thought) thought.ahead = 1;
          if (a) { act = 0; if (a.ab.side !== "self") u.fought = 1; useOption(u, a); continue; }
          if (u.bon && !dashed && u.move > 0 && (u.sh.traits.cunning || u.sh.traits.aggressive || kiDash(u))) { u.bon = 0; if (!u.sh.traits.cunning && !u.sh.traits.aggressive) u.pools.ki--; dashed = 0.5; u.move += speedOf(u); continue; }   // dash as a bonus action, then try again
          if (u.sh.ranged || dashed === 2) { const l = longShot(u); if (l) { act = 0; useOption(u, l); u.far = 0; continue; } }
        }
        if (!b && u.bon && zones.length && steer(u)) { u.bon = 0; continue; }
        if (quick) { const q = quickHit(u); if (q) { quick = 0; if (walk(u, q.p) && on(q.t)) strike(u, q.t, q.ab); continue; } }
        if (!act && surge && (u.used.surge || 0) < surge) { const a = best(u, "action"); if (a && a.score > u.sh.threat * 0.4) { u.used.surge = (u.used.surge || 0) + 1; surge = 0; act = 1; ev("buff", u, u.name + " uses Action Surge.", { ts: [u.i] }); continue; } }
        if (!act && u.bon && u.sh.traits.quicken && u.pools.sorcery >= 2 && !ablate[u.team].noDaily) {   // Quickened Spell: one levelled spell and one cantrip
          const a = best(u, "action");
          if (a && a.ab.spell != null && (u.cast ? a.ab.spell === 0 : a.ab.spell > 0) && (!b || a.score > b.score)) { u.bon = 0; u.pools.sorcery -= 2; ev("buff", u, u.name + " quickens a spell.", { ts: [u.i] }); useOption(u, a); continue; }
        }
        if (b) { recall(u, "bonus", b); u.bon = 0; useOption(u, b); continue; }
        // Nothing in range: close in, dashing if that is all that is left to do.
        if (act && !(dashed >= 1)) {
          if (u.move > 0 && approach(u, u.move)) { dashed = 1; continue; }
          if (solid && !best(u, "action") && batter(u)) { act = 0; u.fought = 1; continue; }
          dashed = 2; continue;                                            // cannot get any closer
        }
        if (act && dashed && speedOf(u) > 0) {
          act = 0;
          const r = waitFor(u); if (r) { u.readied = r; u.S.did.ready = (u.S.did.ready || 0) + 1; ev("buff", u, u.name + " readies " + r.name + ".", { ts: [u.i] }); u.move = 0; continue; }
          const extra = speedOf(u);
          const from = u.moved; u.move = extra; if (approach(u, extra)) { ev("dash", u, u.name + " dashes."); if (u.moved - from >= 2) u.rushed = tick; }
          else if (!u.sh.ranged && u.sh.abil.int > 4) dodge(u);
          u.move = 0;
          continue;
        }
        break;
      }
      if (on(u) && !act && u.sh.blinks && u.bon > 0 && !over()) { look(u); blink(u, 0, false); }
      if (on(u) && u.B && (u.B.cover || u.B.hide) && !over() && (wary(u) || (u.bon > 0 && u.sh.traits.nimble && u.sh.canShoot))) { look(u); tuckIn(u); if (on(u) && !act) hide(u); u.slip = false; shutDoor(u); return; }
      // Step back to a safer square with whatever movement is left.
      if (on(u) && u.move > 0 && !flag(u, "noMove") && !over() && !(goal && goal.k === "escape" && u.team === 0)) {
        look(u);
        if (wary(u) || zones.some(z => zoneHits(z, u) && zoneAt(z, u.x, u.y, u.n))) {
          const here = u.y * W + u.x; let bp = here, bs = place(u, here) + 0.5;
          for (const p of reach) { const s = place(u, p); if (s > bs && foes(u).some(e => seeFrom(p % W, (p / W) | 0, u.n, e) !== 1)) { bs = s; bp = p; } }
          if (bp !== here) walk(u, bp);
        } else if (!foes(u).some(e => ud(u, e) <= Math.max(5, u.sh.reach))) approach(u, u.move);
      }
    }
    /* ---- a person decides ----
       The script holds every decision so far. When it runs out, the fight stops and asks for the next one.
       Because fights are seeded, playing the same script again always arrives at the same moment, which also makes undo free. */
    function human(u, T) {
      let act = T.act, quick = T.quick, surge = T.surge;
      u.slip = false;
      for (;;) {
        if (!on(u) || over() || flag(u, "noAct")) return;
        if (goal && goal.k === "escape" && u.team === 0 && leave(u)) return;
        look(u);
        const c = script[si], here = u.y * W + u.x;
        if (!c) throw { ask: menu(u, act, quick, surge) };
        si++;
        const k = c[0];
        if (k === "end") return;
        if (k === "auto") { u.slip = !!u.sh.traits.nimble; return carryOn(u, { act, quick, surge, dashed: false }); }
        if (k === "move") { if (reach.includes(c[1]) && !flag(u, "noMove")) walk(u, c[1]); continue; }
        if (k === "dash") { if (act) { act--; u.rushed = tick; } else if (u.bon && u.sh.traits.cunning) u.bon = 0; else if (u.bon && kiDash(u)) { u.bon = 0; u.pools.ki--; } else continue; u.move += speedOf(u); ev("dash", u, u.name + " dashes."); continue; }
        if (k === "disengage") { if (u.bon && u.sh.traits.nimble) u.bon = 0; else if (act) act--; else continue; u.safe = true; ev("buff", u, u.name + " disengages.", { ts: [u.i] }); continue; }
        if (k === "dodge") { if (!act) continue; act--; dodge(u); continue; }
        if (k === "quiet") { quiet[u.team] = c[1]; continue; }
        if (k === "ready") { const a = u.sh.by[c[1]]; if (!act || !a || !canReady(a)) continue; act--; u.readied = a; ev("buff", u, u.name + " readies " + a.name + ".", { ts: [u.i] }); continue; }
        if (k === "aim") { if (canSteady(u, act || quick)) steady(u); continue; }
        if (k === "hide") { const B = u.B; u.B = PLANS.clever; hide(u); u.B = B; continue; }
        if (k === "free") { const x = escapeOption(u, null); if (x && act) { act--; escape(u, x); } continue; }
        if (k === "surge") { if (surge && (u.used.surge || 0) < surge) { u.used.surge = (u.used.surge || 0) + 1; surge = 0; act++; ev("buff", u, u.name + " uses Action Surge.", { ts: [u.i] }); } continue; }
        if (k !== "use") continue;
        const ab = u.sh.by[c[1]], o = ab && offerFor(u, ab, c[2] || 0, c[3], act, quick); if (!o) continue;
        if (ab.cost === "bonus") u.bon = 0; else if (act) act--; else quick = 0;
        if (ab.side !== "self") u.fought = 1;
        const mv = u.move; u.move = 0; look(u); useOption(u, o); if (on(u) && !flag(u, "noMove")) u.move = o.form ? Math.max(mv, 0) : mv;   // extra attacks pick new targets in reach, but never walk for you
      }
    }
    const canReady = a => a.weapon && a.attack != null && !a.area && !a.multi && a.cost === "action" && !a.daily && !a.use && !a.passive;
    const allowed = (u, a, act, quick) => (a.cost === "action" ? act || (quick && a.weapon && !a.area && !a.multi && !a.daily) : a.cost === "bonus" && u.bon > 0) && !a.passive && !a.dash && !a.special_ && !blockedBy(u, a) && !sightless(u, a) && pickSlot(u, a) !== null
      && !(a.follow && !u.struck) && !(a.needs && !u.st.some(s => s.key === a.needs)) && !(a.grants && u.st.some(s => s.key === a.grants.name)) && !(a.slot && u.cast) && !(a.shape && a.side !== "ally" && u.base) && !(a.summon && !pickSummon(u, a, a.slot || 0)) && !(zones.length && a.spell != null && !a.innate && quietAt(u.y * W + u.x, u.n));
    const reachOf = a => a.multi ? Math.max(...a.parts.map(p => p.range)) : a.range;
    function aims(u, a) {
      const ids = L => L.map(t => t.i);
      if (a.teleport) { const out = []; for (let p = 0; p < W * H; p++) { const x = p % W, y = (p / W) | 0; if (p !== u.y * W + u.x && dist(x, y, u.n, u.x, u.y, u.n) <= a.teleport && fits(u, x, y) && free(u, x, y) && seeFrom(x, y, u.n, u) !== 1) out.push(p); } return { k: "cell", cells: out }; }
      if (a.special === "dispel") return undo(u, a, a.slot ? topSlot(u, a) : 0, 1) ? { k: "go" } : { k: "foe", ids: [] };
      if (a.raise) return { k: "ally", ids: ids(fallen(u).filter(t => ud(u, t) <= a.range)) };
      if (a.shape && a.side === "ally") return { k: "ally", ids: ids(mates(u).filter(t => ud(u, t) <= a.range && formFor(t, a))) };
      if (a.shape) return { k: "form", forms: a.shape.list.map((f, i) => [i, f.shape, f.hp, f.n]).filter(f => room(u, f[3])) };
      if (a.summon || (a.zone && a.zone.follow) || a.side === "self" || (a.area && a.area.shape === "aura")) return { k: "go" };
      if (a.side === "ally") return { k: "ally", ids: ids(units.filter(t => t.team === u.team && !t.dead && !(a.notSelf && t === u) && !(!a.heal && t.down) && ud(u, t) <= a.range)) };
      if (a.zone && a.zone.cage) return { k: "foe", ids: ids(foes(u).filter(t => ud(u, t) <= a.range && sees(u, t) !== 1 && !caged(t) && clearOf(ring(t)))) };
      if (a.area && !a.area.self) return { k: "point", range: a.range, wall: a.area.shape === "wall" ? 1 : 0 };
      if (a.area) return { k: "dir" };
      return { k: "foe", ids: ids(foes(u).filter(t => ud(u, t) <= reachOf(a) && sees(u, t) !== 1)) };
    }
    function shapeAt(u, a, c, rot) {                                          // the squares an area would cover if aimed here
      const x = c % W, y = (c / W) | 0;
      if (a.area.shape === "aura") return auraCells(u, a.area.size);
      if (!a.area.self) { const d = [[1, 0], [0, 1], [1, 1], [1, -1]][(rot || 0) & 3]; return areaCells(a.area, x, y, a.area.shape === "wall" ? d[0] : 0, a.area.shape === "wall" ? d[1] : 0); }
      const dx = x + 0.5 - u.x - u.n / 2, dy = y + 0.5 - u.y - u.n / 2, [ox, oy] = origin(u.x, u.y, u.n, dx, dy); return areaCells(a.area, ox, oy, dx, dy);
    }
    /* Turns a click into the same kind of option the tactics produce, or null when it is not allowed. */
    function offerFor(u, a, slot, at, act, quick) {
      if (!allowed(u, a, act, quick)) return null;
      const lo = pickSlot(u, a), sl = a.slot ? (slot >= a.slot && u.pools["slot" + slot] > 0 ? slot : lo) : 0, o = { ab: a, slot: sl, p: u.y * W + u.x }, q = aims(u, a);
      if (q.k === "cell") { if (!q.cells.includes(at)) return null; spend(u, a, sl); if (a.slot) u.cast = 1; ev("cast", u, u.name + (a.spell != null ? " casts " : " uses ") + a.name + ".", { a: a.name, ty: "magic" }); if (a.cost === "bonus") u.bon = 0; else u.gave = 1; u.x = at % W; u.y = (at / W) | 0; lookKey = ""; for (const s of u.st.slice()) if (s.bound || s.conds.includes("grappled")) removeStatus(u, s, "teleported away"); ev("blink", u, u.name + " reappears."); enter(u); return { ab: { side: "self", cost: a.cost, id: "", name: "", none: 1 }, ts: [], p: o.p }; }
      if (q.k === "form") { const f = a.shape.list[at]; return f && room(u, f.n) ? Object.assign(o, { form: f }) : null; }
      if (a.special === "dispel") { const b = undo(u, a, sl, 1); return b ? Object.assign(o, { t: b.t, undo: b }) : null; }
      if (q.k === "go") { if (a.area && a.area.shape === "aura") o.aura = 1; else if (a.side === "self") o.ts = [u]; return o; }
      if (q.k === "ally") { if (!q.ids.includes(at)) return null; if (a.raise) return Object.assign(o, { ts: [units[at]] }); if (a.shape) { const f = formFor(units[at], a); return f ? Object.assign(o, { ts: [units[at]], form: f[1] }) : null; } const n = (a.targets || 1) + (sl > a.slot && a.up.targets ? (sl - a.slot) * a.up.targets : 0); o.ts = [units[at], ...q.ids.filter(i => i !== at).map(i => units[i]).filter(t => a.heal ? t.hp < t.max : t.team === u.team).sort((x, y) => a.heal ? x.hp / x.max - y.hp / y.max : (a.status ? vBuff(u, y, a.status) : vCure(u, y, a.cure || [])) - (a.status ? vBuff(u, x, a.status) : vCure(u, x, a.cure || [])))].slice(0, n); return o; }
      if (q.k === "foe") { if (!q.ids.includes(at)) return null; o.t = units[at]; if (a.zone && a.zone.cage) { o.cells = ring(o.t); o.c = o.t.y * W + o.t.x; } return o; }
      const [c, rot] = Array.isArray(at) ? at : [at, 0]; if (!(c >= 0 && c < W * H)) return null;
      if (q.k === "point" && (G[c] === 1 || dist(c % W, (c / W) | 0, 1, u.x, u.y, u.n) > a.range || seeFrom(u.x, u.y, u.n, { x: c % W, y: (c / W) | 0, n: 1 }, u) === 1)) return null;
      o.cells = shapeAt(u, a, c, rot); o.c = c; if (a.zone && a.zone.solid && !clearOf(o.cells)) return null; return o;
    }
    function menu(u, act, quick, surge) {
      const T = u.sh.traits, list = u.sh.abilities.filter(a => allowed(u, a, act, quick) && !(a.covered && a.cost === "action" && !quick)).map(a => { const q = aims(u, a); return { id: a.id, name: a.name, cost: a.cost, slot: a.slot || 0, slots: a.slot ? [1, 2, 3, 4, 5, 6, 7, 8, 9].filter(l => l >= a.slot && u.pools["slot" + l] > 0 && (l === pickSlot(u, a) || a.grows)) : [], left: a.use ? (a.use.res ? u.pools[a.use.res] : a.use.per ? a.use.per - (u.used[a.use.group || a.id] || 0) : 1) : null, aim: q, area: a.area || null, conc: !!a.conc }; }).filter(a => !(a.aim.ids && !a.aim.ids.length) && !(a.aim.cells && !a.aim.cells.length) && !(a.aim.forms && !a.aim.forms.length));
      const stuck = !!flag(u, "noMove"), x = act ? escapeOption(u, null) : null;
      return { u: u.i, t: u.team, round, act, bonus: u.bon, quick, move: stuck ? 0 : u.move * 5, safe: !!u.safe, reach: stuck ? [] : [...reach].map(p => [p, costOf[p] * 5, !u.safe && riskOf[p] > 0.01 ? 1 : 0]), list, form: !!u.base, conc: u.conc ? u.conc.name : "",
        can: { dash: !!(act || (u.bon && (T.cunning || kiDash(u)))), disengage: !u.safe && !!(act || (u.bon && T.nimble)), dodge: !!act, hide: !!(u.bon && T.nimble && !hasCond(u, "invisible") && !u.st.some(s => s.key === "Hidden") && foes(u).every(e => sees(e, u) === 1)), aim: canSteady(u, act || quick), free: x ? x.s.name : "", surge: !!(surge && (u.used.surge || 0) < surge) },
        quiet: quiet[u.team], ready: act ? u.sh.abilities.filter(canReady).map(a => [a.id, a.name]) : [], slots: Object.fromEntries(Object.entries(u.pools).filter(([k, v]) => v > 0)), cover: (id, c, rot) => { const a = u.sh.by[id]; if (!a || !a.area) return []; return pack(shapeAt(u, a, c, rot)); }, legal: (id, at) => { const a = u.sh.by[id], q = aims(u, a), c = Array.isArray(at) ? at[0] : at; return q.k !== "point" || (G[c] !== 1 && dist(c % W, (c / W) | 0, 1, u.x, u.y, u.n) <= a.range && seeFrom(u.x, u.y, u.n, { x: c % W, y: (c / W) | 0, n: 1 }, u) !== 1 && !(a.zone && a.zone.solid && !clearOf(shapeAt(u, a, c, at[1])))); } };
    }
    /* ---- thinking ahead ----
       Plays the most promising moves out on a private copy of the fight, a few times each,
       with everyone else using the quick tactics, and keeps the move that leaves its side best off. */
    let trial = false;
    function save_() {
      const U = units.map(u => ({ u, p: Object.assign({}, u), st: u.st.map(s => [s, Object.assign({}, s)]), pools: Object.assign({}, u.pools), used: Object.assign({}, u.used), ready: Object.assign({}, u.ready) }));
      const Z = zones.map(z => ({ z, p: Object.assign({}, z), hit: Object.assign({}, z.hit), memo: z.memo && new Set(z.memo) }));
      return { U, Z, shut: shut.slice(), hurtWall, dver, dlast, done, zver, zlast, order: order.slice(), round, tick, cur, sid, acting, R, events };
    }
    function load_(s) {
      units.length = 0; zones.length = 0; order.length = 0;
      for (const q of s.U) {
        const u = q.u; for (const k in u) if (!(k in q.p)) delete u[k];
        Object.assign(u, q.p); u.st = q.st.map(([a, b]) => Object.assign(a, b));
        u.pools = Object.assign({}, q.pools); u.used = Object.assign({}, q.used); u.ready = Object.assign({}, q.ready); units.push(u);
      }
      for (const q of s.Z) { const z = q.z; for (const k in z) if (!(k in q.p)) delete z[k]; Object.assign(z, q.p); z.hit = Object.assign({}, q.hit); if (q.memo) z.memo = new Set(q.memo); zones.push(z); }
      for (const u of s.order) order.push(u);
      round = s.round; tick = s.tick; cur = s.cur; sid = s.sid; acting = s.acting; R = s.R; events = s.events; shut = s.shut.slice(); hurtWall = s.hurtWall; dver = s.dver; dlast = s.dlast; done = s.done; if (M.doors.length) raise(); rezone(true); zver = s.zver; zlast = s.zlast;
    }
    const blank = () => ({ dmg: 0, assist: 0, prevented: 0, control: 0, heal: 0, taken: 0, over: 0, resisted: 0, types: {}, kills: 0, downs: 0, aoeCasts: 0, aoeHits: 0, turns: 0, lost: 0, crits: 0, slots: 0, by: {}, did: {} });
    /* How well a side is doing, from 0 to 1: fighting strength times staying power, compared with the enemy's. */
    function outlook(team) {
      const P = [0, 0], Q = [0, 0];
      for (const u of units) {
        if (u.dead) continue;
        const k = u.down ? (u.stable ? 0.1 : 0.25) : flag(u, "noAct") ? 0.55 : hasCond(u, "restrained") || hasCond(u, "blinded") ? 0.8 : 1;
        let slots = 0; for (let l = 1; l <= 9; l++) slots += (u.pools["slot" + l] || 0) * l;
        P[u.team] += u.sh.threat * k * (0.75 + 0.25 * u.hp / u.max) * (1 + Math.min(0.3, slots * 0.012)); Q[u.team] += (u.hp + u.temp + (u.base ? u.base.hp : 0)) * (u.down ? 0 : 1) * (1 + (u.sh.ac - 14) * 0.04) + (u.down ? 2 : 0);
      }
      const a = P[team] * Q[team], b = P[1 - team] * Q[1 - team];
      return a + b > 0 ? Math.sqrt(a) / (Math.sqrt(a) + Math.sqrt(b)) : 0.5;
    }
    function ponder(u, a, T) {
      const B = u.B.think, seenIt = new Set(), pick = [];
      for (const o of best(u, "action", true).sort((x, y) => y.score - x.score)) {
        const k = o.ab.id + "/" + (o.t ? o.t.i : o.ts ? o.ts.map(t => t.i).join() : o.c != null ? "" : "") + "/" + (o.slot || 0);
        if (o.score < a.score * B.floor) break;                              // clearly worse: not worth the time
        if (seenIt.has(k)) continue;
        seenIt.add(k); pick.push(o);
        if (pick.length >= B.moves) break;
      }
      if (pick.length < 2) return a;
      const s = save_(), got = pick.map(() => []);
      trial = true;
      const go = (i, r) => {
        load_(s); events = null; R = rng((seed * 7919 + s.tick * 104729 + r * 1299709) >>> 0);   // the same luck for every move being compared
        for (const v of units) v.S = blank();
        look(u); aim(u);
        carryOn(u, T, pick[i]); if (on(u)) endTurn(u); after(u);
        let at = order.indexOf(u), turns = Math.round(order.length * B.rounds) - 1;
        while (turns-- > 0 && !over()) {
          if (++at >= order.length) { at = 0; if (++round > maxRounds) break; }
          oneTurn(order[at]);
        }
        got[i][r] = outlook(u.team) + (standing(1 - u.team) ? 0 : 0.2) - (standing(u.team) ? 0 : 0.2) + (done === null ? 0 : done === u.team ? 0.3 : -0.3);
      };
      // The first move is what quick thinking would do. Another has to beat it by more than luck explains.
      const lead = i => { const d = got[i].map((v, r) => v - got[0][r]), m = d.reduce((x, y) => x + y, 0) / d.length, sd = Math.sqrt(d.reduce((x, y) => x + (y - m) * (y - m), 0) / Math.max(1, d.length - 1)); return { m, sure: m / (sd / Math.sqrt(d.length) + 0.002) }; };
      const tries = clamp(Math.round(30 / order.length), 2, 4);
      for (let r = 0; r < tries; r++) for (let i = 0; i < pick.length; i++) go(i, r);
      let top = 0, tm = 0;
      for (let i = 1; i < pick.length; i++) { const m = lead(i).m; if (m > tm) { tm = m; top = i; } }
      if (top) { for (let r = tries; r < tries * 3; r++) { go(0, r); go(top, r); } if (lead(top).sure < B.sure) top = 0; }
      load_(s); trial = false;
      look(u); aim(u);
      return pick[top];
    }
    /* Beyond normal range, with disadvantage: only when nothing better is possible. */
    function longShot(u) { u.far = 1; const l = best(u, "action"); if (l && l.t) return l; u.far = 0; return null; }
    function quickHit(u) {
      let b = null, bs = 0;
      for (const a of u.sh.abilities) if (a.weapon && !a.area && !a.multi && a.cost === "action" && !a.daily) for (const e of foes(u)) {
        const s = spot(u, e.x, e.y, e.n, a.range); if (!s) continue;
        const v = vSingle(u, e, a, 0, s.d, s.cov); if (v > bs) { bs = v; b = { ab: a, t: e, p: s.p }; }
      }
      return b;
    }
    function flee(u, once) {
      u.move = speedOf(u) * (once ? 1 : 2);
      if (u.move <= 0) return;
      const cells = flood(u, u.move).filter(p => free(u, p % W, (p / W) | 0));
      let b = -1, bs = -1;
      for (const p of cells) { let d = Math.min(...foes(u).map(e => dist(p % W, (p / W) | 0, u.n, e.x, e.y, e.n))); if (once && foes(u).every(e => seeFrom(p % W, (p / W) | 0, u.n, e) === 1)) d += 100; if (d > bs) { bs = d; b = p; } }
      if (b >= 0) walk(u, b);
    }
    function escapeOption(u, a) {
      const s = u.st.find(s => s.escape && (s.dot || s.conds.some(c => COND[c].noMove)));
      if (!s) return null;
      const m = (s.brute ? u.sh.mods.str : Math.max(u.sh.mods.str, u.sh.mods.dex)) + (u.sh.prof || 2) * 0.5, q = clamp((21 - s.escape + m) / 20, 0.05, 0.95), p = u.sh.traits.squirm && s.conds.includes("grappled") ? 1 - (1 - q) * (1 - q) : q;
      return !a || a.score < u.sh.threat * 0.45 * p ? { s, m, p } : null;
    }
    function escape(u, x) {
      const ok = R() < x.p;
      ev("cond", u, u.name + (ok ? " breaks free of " : " struggles against ") + x.s.name + ".");
      if (ok) removeStatus(u, x.s);
    }
    function wakeOption(u) {
      let b = null;
      for (const t of mates(u)) if (t !== u && t.st.some(s => s.wake)) { const s = spot(u, t.x, t.y, t.n, 5); if (s) { const v = t.sh.threat * 1.1 + Math.min(0, s.s); if (!b || v > b.v) b = { t, p: s.p, v }; } }
      return b;
    }
    function wake(u, w) { if (walk(u, w.p)) for (const s of w.t.st.slice()) if (s.wake) { ev("cond", u, u.name + " shakes " + w.t.name + " awake."); removeStatus(w.t, s); } }

    /* --- setting up --- */
    function deploy() {
      [0, 1].forEach(team => {
        const us = units.filter(u => u.team === team && !u.set).sort((a, b) => b.n - a.n || (a.sh.ranged ? 1 : 0) - (b.sh.ranged ? 1 : 0));
        // Sides start about half a map apart, but never more than 80 feet unless asked for.
        const gap = setup.gap ? Math.round(setup.gap / 5) : 16, mid = (W - 1) / 2, far = W - 1 - 2 * Math.floor(W * 0.24);
        const near = Math.min(far, gap), front = !setup.gap && far <= 16 ? (team === 0 ? Math.floor(W * 0.24) : W - 1 - Math.floor(W * 0.24)) : team === 0 ? Math.max(1, Math.floor(mid - (setup.gap ? Math.min(W - 6, gap) : near) / 2)) : Math.min(W - 2, Math.ceil(mid + (setup.gap ? Math.min(W - 6, gap) : near) / 2));
        const wide = W * H > 1600, X0 = wide ? Math.max(0, front - 14) : 0, X1 = wide ? Math.min(W, front + 15) : W, Y0 = wide ? Math.max(0, (H >> 1) - 22) : 0, Y1 = wide ? Math.min(H, (H >> 1) + 22) : H;
        for (const u of us) {
          let b = null, bs = 1e9;
          const ground = terrain(u.n, gait(u));
          for (let y = Y0; y < Y1; y++) for (let x = X0; x < X1; x++) {
            if (!ground[y * W + x] || !free(u, x, y) || G[y * W + x] === 4 || G[y * W + x] === 5) continue;
            const edgeX = team === 0 ? x + u.n - 1 : x;
            const ahead = team === 0 ? edgeX - front : front - edgeX;
            if (ahead > 0) continue;
            const want = u.sh.ranged ? 3 : 0;
            const s = Math.abs(-ahead - want) * 2 + Math.abs(y + u.n / 2 - H / 2) + R() * 1.5 + (M.wet && !u.sh.fly && (G[y * W + x] === 6) !== (u.sh.swim > u.sh.speed) ? 40 : 0);
            if (s < bs) { bs = s; b = [x, y]; }
          }
          if (!b) { for (let y = 0; y < H && !b; y++) for (let x = 0; x < W && !b; x++) if (fits(u, x, y) && free(u, x, y) && (team === 0 ? x < W / 2 : x >= W / 2)) b = [x, y]; }
          if (!b) { for (let x = 0; x < W && !b; x++) for (let y = 0; y < H && !b; y++) { const q = team === 0 ? x : W - 1 - x; if (fits(u, q, y) && free(u, q, y)) b = [q, y]; } }
          if (!b) throw new Error("Not enough room on this map for " + u.name + ".");
          u.x = b[0]; u.y = b[1];
        }
      });
    }
    if (M.doors.length) raise();
    // Hand-placed creatures first, so nobody else takes their square.
    for (const u of units) if (u.at && u.at[0] >= 0 && fits(u, u.at[0], u.at[1]) && free(u, u.at[0], u.at[1])) { [u.x, u.y] = u.at; u.set = 1; }
    deploy();
    const begin = setup.start || [[], []], nth = [0, 0];
    for (const u of units) {
      for (const st of begin[u.team][nth[u.team]++] || []) addStatus(u, u, Object.assign({ rounds: 100 }, st));
      for (const st of u.sh.always || []) addStatus(u, u, st);
      if (u.sh.traits.displaced) addStatus(u, u, { name: "Displaced", mods: { disAgainst: 1 }, endOnDmg: 1, until: "hurt", rounds: 99 });
      for (const z of u.sh.innate || []) zones.push(Object.assign({ src: u, left: 999, hit: {}, innate: 1, follow: 1 }, z));
      u.init = 1 + Math.max(Math.floor(R() * 20), u.sh.traits.initAdv ? Math.floor(R() * 20) : 0) + u.sh.mods.dex + (u.sh.traits.init || 0) + R() * 0.5;
      if (setup.surprise === u.team + 1 && !u.sh.traits.alert) u.st.push({ id: ++sid, key: "Surprised", name: "Surprised", conds: ["surprised"], mods: {}, src: u, left: 1, until: "tgtEnd", conc: 0, born: -1 });
    }
    for (const u of units) if (u.sh.traits.inspire) { let n = 6; for (const v of units) if (n && v.team === u.team && ud(u, v) <= 30) { n--; v.temp = Math.max(v.temp, u.sh.traits.inspire); } }   // Inspiring Leader
    setUp = true; if (zones.length) rezone();
    const order = units.slice().sort((a, b) => b.init - a.init);
    const first = events ? units.map(u => { const s = snap(u); u._snap = JSON.stringify(s); return s; }) : null;
    const curve = [];
    const share = t => { let a = 0, b = 0; for (const u of units) if (u.team === t && !u.summoner) { a += Math.max(0, u.base ? u.base.hp : u.hp); if (!u.parent) b += u.base ? u.base.max : u.max; } return a / b; };

    /* The room fights too: one lair action as each round begins, never the same twice running. */
    function lair(L) {
      tick++; acting = null; cur = L; const mv = L.move, c = L.cast; L.move = 0; L.cast = 0; look(L);
      const o = best(L, "lair", false, a => a.id !== L.lairLast);
      if (o) { L.lairLast = o.ab.id; useOption(L, o); }
      L.move = mv; L.cast = c;
    }
    /* Legendary actions, at the end of others' turns. */
    function after(u) {
      for (const L of units) {
        if (L === u || !L.sh.traits.legendary || L.leg <= 0 || !canAct(L) || over()) continue;
        acting = null; cur = L; const keep = L.move, safe = L.safe, fly = !!L.sh.traits.flyby; L.cast = 0;
        // Standing still first, then the options that let it move and strike.
        const gait = a => a ? (a.stepFeet ? Math.floor(a.stepFeet / 5) : Math.floor(speedOf(L) * (a.step || 0))) : 0;
        const ready = (a, m, s) => { L.move = m; L.safe = s; look(L); return best(L, "legendary", false, a); };
        let o = ready(b => !b.step && !b.stepFeet, 0, fly), m = 0, s = fly;
        const seenGait = {};
        for (const a of L.sh.abilities) if (a.cost === "legendary" && (a.step || a.stepFeet)) {
          const g = gait(a), k = g + "/" + !!a.stepSafe; if (seenGait[k]) continue; seenGait[k] = 1;
          const q = ready(b => (b.step || b.stepFeet) && gait(b) === g && !!b.stepSafe === !!a.stepSafe, g, fly || !!a.stepSafe);
          if (q && (!o || q.score > o.score)) { o = q; m = g; s = fly || !!a.stepSafe; }
        }
        L.move = m; L.safe = s; look(L);
        if (o) {
          L.leg -= o.ab.legend || 1; L.legDone = Object.assign({}, L.legDone, { [o.ab.id]: 1 });
          useOption(L, o);
          if (o.ab.after && on(L) && !over() && !flag(L, "noMove") && !foes(L).some(e => ud(L, e) <= Math.max(5, L.sh.reach))) { L.move = Math.floor(speedOf(L) * o.ab.after); L.safe = fly || !!o.ab.stepSafe; approach(L, L.move); }
        } else if (!(L.sh.blinks && blink(L, 0, true, true))) {
          // Nobody in reach: spend one on closing the distance, if it has an option for that.
          const d = L.sh.abilities.find(a => a.dash && a.cost === "legendary" && (a.legend || 1) <= L.leg && !(a.once && L.legDone[a.id]));
          if (d && !flag(L, "noMove") && !foes(L).some(e => ud(L, e) <= Math.max(5, L.sh.reach))) { L.leg -= d.legend || 1; L.S.did[d.id] = (L.S.did[d.id] || 0) + 1; L.legDone = Object.assign({}, L.legDone, { [d.id]: 1 }); L.safe = fly || !!d.stepSafe; ev("buff", L, L.name + " uses a legendary action to move.", { ts: [L.i] }); L.move = Math.floor(speedOf(L) * d.dash); approach(L, L.move); }
        }
        L.move = keep; L.safe = safe; acting = u;
      }
      for (const v of units) if (v.stable && !v.down) v.stable = false;
    }
    function oneTurn(u) {
      if (u.dead || u.stable || u.wait === round) return;
      acting = u;
      if (u.summoner && round > u.until) { const k = u.from, w = u.summoner; vanish(u); if (k) endConc(w, k); return; }
      if (startTurn(u) && !over()) { takeTurn(u); if (on(u)) endTurn(u); }
      after(u);
    }
    let halt = null;
    try {
    while (round < maxRounds && !over()) {
      round++;
      curve.push([share(0), share(1)]);
      ev("round", null, "Round " + round);
      // Areas outlive whoever made them, but not for ever.
      for (let i = zones.length - 1; i >= 0; i--) if (zones[i].src.dead && !zones[i].follow && --zones[i].left <= 0) { zones.splice(i, 1); rezone(); }
      for (const L of units) if (L.sh.lair && canAct(L) && !over()) lair(L);
      for (const u of order) { if (over()) break; oneTurn(u); }
      if (goal && !over() && round >= goal.n) { if (goal.k === "survive") { done = 0; ev("goal", null, "Help arrives. The party held out."); } else if (goal.k === "ritual") { done = 1; ev("goal", null, "The ritual is complete."); } }
    }
    } catch (e) { if (!e || !e.ask) throw e; halt = e.ask; }
    curve.push([share(0), share(1)]);
    if (!halt) for (const u of units) if (u.base) { unform(u); if (u.dead) u.hp = 0; }
    const alive = [0, 1].map(standing);
    // What summoned creatures did counts for whoever called them.
    for (const v of units) if (v.summoner) {
      const S = v.summoner.S; for (const k of ["dmg", "assist", "prevented", "control", "heal", "kills", "over", "resisted"]) S[k] += v.S[k]; if (v.S.held) S.held = (S.held || 0) + v.S.held;
      for (const k in v.S.by) { const n = v.sh.name + ": " + k, b = S.by[n] = S.by[n] || { uses: 0, dmg: 0, hits: 0 }, q = v.S.by[k]; b.uses += q.uses; b.dmg += q.dmg; b.hits += q.hits; }
    }
    const got = goal && goal.k === "escape" && done === null && !alive[0] && own.filter(v => v.team === 0 && v.away).length * 2 >= own.filter(v => v.team === 0).length;   // enough got away before the rest fell
    const winner = got ? 0 : done !== null ? done : alive[0] && !alive[1] ? 0 : alive[1] && !alive[0] ? 1 : -1;
    if (!halt) ev("end", null, winner === 0 ? (setup.names ? setup.names[0] + " wins." : "The party wins.") : winner === 1 ? (setup.names ? setup.names[1] + " wins." : "The enemies win.") : "Nobody wins: the fight stalls.");
    return {
      seed, winner, rounds: round, curve, ask: halt,
      units: units.filter(u => !u.parent && !u.summoner).map(u => ({ team: u.team, name: u.name, id: u.sh.id, hp: units.reduce((a, v) => a + (v === u || (v.parent === u && !v.summoner) ? v.fled || Math.max(0, v.hp) : 0), 0), max: u.max, down: u.down, dead: units.every(v => (v !== u && v.parent !== u) || v.dead) && !u.fled, fled: !!u.fled, S: u.S, ...(opt.state ? { end: { hp: Math.max(0, u.fled || u.hp), pools: Object.assign({}, u.pools), used: Object.assign({}, u.used) } } : {}),
        left: Object.keys(u.sh.pools).filter(k => k.startsWith("slot")).reduce((a, k) => a + u.pools[k] * +k.slice(4), 0),
        had: Object.keys(u.sh.pools).filter(k => k.startsWith("slot")).reduce((a, k) => a + u.sh.pools[k] * +k.slice(4), 0) })),
      log: events ? { first, events, order: order.map(u => u.i) } : null
    };
  }

  /* ---------- many fights ---------- */
  const RULES = {
    flanking: ["Flanking", "Two allies on opposite sides of an enemy, both close enough to strike, get advantage on melee attacks."],
    mastery: ["Weapon masteries", "Barbarians, fighters, paladins, rangers and rogues use the mastery of their weapon, from the 2024 free rules: knocking down, pushing, slowing and more."],
    noMagic: ["No magic", "No spells, spell slots or smites. Breath weapons and other natural powers still work."],
    feats: ["Feats for everyone", "Ready-made characters, and saved ones without feats, get feats that suit their class. Later feats replace some ability increases."],
    noSummons: ["No summons", "Nobody can call in extra creatures."],
    noHealing: ["No healing", "No healing spells, potions or regeneration."],
    noLegendary: ["No legendary powers", "Bosses lose legendary actions and legendary resistance."],
    noOA: ["No opportunity attacks", "Creatures can leave each other's reach freely."],
    bigCrits: ["Brutal criticals", "A critical hit deals full dice plus a normal roll."],
    bonusPotions: ["Quick potions", "Drinking or giving a potion is a bonus action."],
    morale: ["Morale", "Monsters that are badly hurt, or have lost half their group, may lose heart (Wisdom save, DC 10) and run. Undead, constructs, oozes and plants never do."],
    suddenDeath: ["Sudden death", "Characters die at 0 hit points, with no death saves."]
  };
  /* House rules that simply take something away are applied to the sheet before the fight. */
  function houseRules(s, R) {
    if (!R || !Object.keys(R).some(k => R[k])) return s;
    s = JSON.parse(JSON.stringify(s)); const t = s.traits = s.traits || {}, spell = a => a.spell != null || a.slot;
    const cut = f => { const out = new Set(s.abilities.filter(f).map(a => a.id)); if (out.size) s.abilities = s.abilities.filter(a => !out.has(a.id) && !(a.multi && a.multi.some(id => out.has(id)))); };
    if (R.noMagic) { cut(spell); delete t.smite; delete t.quicken; s.pools = Object.fromEntries(Object.entries(s.pools || {}).filter(([k]) => !k.startsWith("slot"))); }
    if (R.noSummons) cut(a => a.summon);
    if (R.noHealing) { cut(a => a.heal); s.abilities.forEach(a => delete a.lifesteal); delete t.regen; delete t.survivor; }
    if (R.noLegendary) { cut(a => a.cost === "legendary"); delete t.legendary; delete t.legRes; }
    if (R.bonusPotions) s.abilities.forEach(a => { if (/^potion/.test(a.id)) a.cost = "bonus"; });
    if (!s.abilities.some(a => (a.dmg || []).length && a.cost === "action")) s.abilities.push({ id: "fists", name: "Unarmed strike", cost: "action", attack: (s.prof || 2) + mod(s.abil.str), weapon: true, melee: true, range: 5, dmg: [[String(Math.max(1, 1 + mod(s.abil.str))), "bludgeoning"]] });
    return s;
  }
  /* raw.book holds the sheets that summoning abilities refer to, by id. */
  function prepare(raw) {
    const book = {}, sheetFor = (id, m) => (m.sheets && m.sheets[id]) || (raw.book && raw.book[id]) || null;
    function make(sheet, kid) {
      let s = houseRules(sheet, raw.rules);
      if ((s.abilities || []).some(a => a.summon)) { s = Object.assign({}, s, { abilities: s.abilities.filter(a => !a.summon || (!kid && a.summon.pick.some(p => sheetFor(p[0], a.summon)))) }); }
      if ((s.abilities || []).some(a => a.shape)) s = Object.assign({}, s, { abilities: s.abilities.filter(a => !a.shape || a.shape.pick.some(id => raw.book && raw.book[id])) });
      const c = compile(s);
      if (c.phase && c.phase.summon) { const m = c.phase.summon; m.range = m.range || 30; m.list = kid ? [] : m.pick.map(([id, n]) => [sheetFor(id, m) ? book[id] = book[id] || make(raw.book[id], true) : null, n]).filter(x => x[0]); }
      for (const a of c.abilities) if (a.shape) a.shape.list = a.shape.pick.map(id => raw.book[id]).filter(Boolean).map(b => {
        const f = JSON.parse(JSON.stringify(b)); f.shape = b.name; f.id = c.id; f.name = c.name; f.kind = c.kind; f.level = c.level; f.pools = {};
        f.saves = Object.assign({}, f.saves, { int: c.sv.int, wis: c.sv.wis, cha: c.sv.cha }); for (const k of ["int", "wis", "cha"]) f.abil[k] = c.abil[k];
        f.abilities = f.abilities.filter(q => q.cost !== "legendary"); if (a.shape.magic) f.abilities.forEach(q => { if (q.weapon) q.magical = true; });
        return compile(f);
      });
      for (const a of c.abilities) if (a.summon) { a.summon.range = a.summon.range || 60; a.summon.list = a.summon.pick.map(([id, n, need]) => [a.summon.sheets && a.summon.sheets[id] ? make(a.summon.sheets[id], true) : sheetFor(id, a.summon) ? book[id] = book[id] || make(raw.book[id], true) : null, n, need]).filter(x => x[0]); }
      return c;
    }
    return { map: compileMap(raw.map), sides: raw.sides.map(s => s.map(x => make(x))), surprise: raw.surprise || 0, policy: raw.policy, plan: raw.plan, ablate: raw.ablate, maxRounds: raw.maxRounds, rules: raw.rules, spots: raw.spots, start: raw.start, gap: raw.gap, names: raw.names, goal: raw.goal || null };
  }
  /* ---------- a whole adventuring day ----------
     Several fights in a row for the same party. Wounds, slots, limited abilities and deaths carry over; rests give some back.
     raw: { fights: [setup, ...], rests: ["none" | "short" | "long", ...], patch } */
  const SHORT_POOLS = ["ki", "channel"], SHORT_USES = ["fury", "surge", "second-wind", "wild-shape", "breath", "orc-fury"];
  function prepareDay(raw) { return { fights: raw.fights.map(prepare), rests: raw.rests || [], patch: raw.patch !== false }; }
  function rest(party, S, kind, R, patch) {
    const log = [], alive = S.filter(c => !c.out);
    for (const c of alive) if (c.hp < 1) c.hp = 1;                            // the unconscious come round once it is quiet
    if (kind === "long") { party.forEach((sh, i) => { if (!S[i].out) { const asked = S[i].used["divine-intervention"]; S[i] = fresh(sh); if (asked) S[i].used["divine-intervention"] = asked; } });   /* the gods answer once a week */ return ["Long rest: everything back."]; }
    if (kind === "short") party.forEach((sh, i) => {
      const c = S[i]; if (c.out) return;
      const con = mod(sh.abil.con), was = c.hp, low = sh.traits && sh.traits.durable ? Math.max(1, con * 2) : 1; if (c.used.fort) { c.hd = Math.max(0, c.hd - c.used.fort); delete c.used.fort; } while (c.hd > 0 && c.hp < sh.hp * 0.85) { c.hd--; c.hp = Math.min(sh.hp, c.hp + Math.max(low, 1 + Math.floor(R() * (sh.hd || 8)) + con)); }
      if (c.hp > was) log.push(sh.name + " +" + (c.hp - was) + " hp");
      for (const k of SHORT_POOLS) if (k in sh.pools) c.pools[k] = sh.pools[k];
      if (sh.level >= 5 && "insp" in sh.pools) c.pools.insp = sh.pools.insp;
      if (sh.cls === "Warlock") for (const k in sh.pools) if (k.startsWith("slot")) c.pools[k] = sh.pools[k];
      if (sh.cls === "Sorcerer" && sh.level >= 20 && "sorcery" in sh.pools) c.pools.sorcery = Math.min(sh.pools.sorcery, c.pools.sorcery + 4);
      for (const k of SHORT_USES) delete c.used[k];
      for (const a of sh.abilities) if (a.use && a.use.short) delete c.used[a.use.group || a.id];
      if (sh.cls === "Wizard" && !c.recovered) { let n = Math.ceil(sh.level / 2); for (let l = 5; l >= 1; l--) while (n >= l && c.pools["slot" + l] < (sh.pools["slot" + l] || 0)) { c.pools["slot" + l]++; n -= l; c.recovered = 1; } }
    });
    // Eldritch Master: once a day, a minute's pleading brings the pact slots back. Kept until at least half are gone.
    party.forEach((sh, i) => {
      const c = S[i], l = sh.cls === "Warlock" && sh.level >= 20 && !c.out && !c.pleaded ? Object.keys(sh.pools).filter(k => k.startsWith("slot")) : [];
      if (l.length && l.reduce((a, k) => a + c.pools[k], 0) * 2 <= l.reduce((a, k) => a + sh.pools[k], 0)) { for (const k of l) c.pools[k] = sh.pools[k]; c.pleaded = 1; log.push(sh.name + " pleads with its patron and gets its spell slots back"); }
    });
    // Leftover healing spells between fights, cheapest slots first, only for people who are badly hurt.
    if (patch) party.forEach((sh, i) => {
      const c = S[i], a = c.out ? null : sh.abilities.filter(a => a.heal && a.slot && a.side === "ally" && a.slot <= 2).sort((x, y) => dice(y.heal).avg - dice(x.heal).avg)[0]; if (!a) return;
      for (let g = 0; g < 8; g++) {
        const j = party.map((_, k) => k).filter(k => !S[k].out).sort((x, y) => S[x].hp / party[x].hp - S[y].hp / party[y].hp)[0]; if (S[j].hp >= party[j].hp * 0.5) break;
        const l = [1, 2].find(l => l >= a.slot && c.pools["slot" + l] > 0); if (!l) break;
        c.pools["slot" + l]--; S[j].hp = Math.min(party[j].hp, S[j].hp + roll(R, a.heal) + (l > a.slot && a.up.heal ? roll(R, a.up.heal) : 0));
      }
    });
    return log;
  }
  const CARE = 5;
  const fresh = sh => ({ hp: sh.startHp || sh.hp, pools: Object.assign({}, sh.pools), used: {}, hd: sh.level || 0, out: false });
  function day(D, seed, opt) {
    const R = rng((seed * 48271 + 11) >>> 0), out = []; let S = D.fights[0].sides[0].map(fresh);
    for (let k = 0; k < D.fights.length; k++) {
      const P = D.fights[k], who = P.sides[0], keep = who.map((_, i) => i).filter(i => !S[i].out); if (!keep.length) break;
      who.forEach((sh, i) => { for (const p in sh.pools) if (!(p in S[i].pools)) S[i].pools[p] = sh.pools[p]; });
      const before = S.map((c, i) => c.out ? 0 : c.hp / who[i].hp), P2 = keep.length === who.length ? P : Object.assign({}, P, { sides: [keep.map(i => who[i]), P.sides[1]], start: P.start ? [keep.map(i => (P.start[0] || [])[i]), P.start[1]] : P.start, spots: null });
      const f = fight(P2, seed * 31 + k * 7919, { state: 1, carry: keep.map(i => S[i]), ...(opt && opt.log === k ? { log: 1, why: 1 } : {}) });
      keep.forEach((i, j) => { const u = f.units[j], c = S[i]; c.hp = u.dead ? 0 : u.end.hp; c.pools = u.end.pools; c.used = u.end.used; delete c.used.phase; if (u.dead) c.out = true; });
      const slots = i => Object.keys(who[i].pools).filter(q => q.startsWith("slot")).reduce((a, q) => a + (S[i].out ? 0 : S[i].pools[q]) * +q.slice(4), 0), full = i => Object.keys(who[i].pools).filter(q => q.startsWith("slot")).reduce((a, q) => a + who[i].pools[q] * +q.slice(4), 0);
      out.push({ winner: f.winner, rounds: f.rounds, before, after: S.map((c, i) => c.out ? 0 : Math.max(0, c.hp) / who[i].hp), slots: S.map((_, i) => full(i) ? slots(i) / full(i) : null), out: S.map(c => c.out), fell: keep.reduce((a, i, j) => a + (f.units[j].S.downs || f.units[j].dead ? 1 : 0), 0), fight: { units: f.units.map(u => ({ team: u.team, hp: u.hp, max: u.max, dead: u.dead, S: { downs: u.S.downs, taken: u.S.taken } })), winner: f.winner }, ...(opt && opt.log === k ? { full: f, who: P2.sides[0].length } : {}) });
      if (f.winner === 1) break;
      if (k < D.fights.length - 1) rest(who, S, D.rests[k] || "none", R, D.patch);
    }
    return out;
  }
  return { wayOut, byStrength, prepareDay, day, rest, RULES, PLANS, houseRules, rng, dice, roll, mod, SIZES, SIZE_RANK, COND, ABIL, checkSheet, compile, compileMap, sight, fight, prepare };
}
const Engine = EngineFactory();
