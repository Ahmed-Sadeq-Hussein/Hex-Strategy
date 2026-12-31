/* Runs the same fights in both engines. Used by compare.py, on a laptop and on GitHub. */
const Compare = (() => {
  "use strict";
  const book = Object.fromEntries(MONSTERS.map(m => [m.id, m]));               // everybody who can be called or turned into
  const ready = raw => Engine.prepare(Object.assign({ book }, raw));
  const pool = () => MONSTERS.filter(m => RustBridge.encode(ready({ map: MAPS[0], sides: [[m], [m]] })).data);
  const maps = () => MAPS.filter(m => RustBridge.encode(ready({ map: m, sides: [[MONSTERS.find(x => x.id === "goblin")], [MONSTERS.find(x => x.id === "wolf")]] })).data);
  /* Playable characters, with the race and background the app gives its ready-made ones. */
  const BASE = { barbarian: ["orc", "soldier"], bard: ["tiefling", "performer"], cleric: ["human", "acolyte"], druid: ["gnome", "fieldmedic"], fighter: ["dwarf", "soldier"], monk: ["human", "criminal"], paladin: ["dragonborn", "noble"], ranger: ["elf", "poacher"], rogue: ["halfling", "criminal"], sorcerer: ["dragonborn", "performer"], warlock: ["tiefling", "noble"], wizard: ["elf", "sage"] };
  const made = new Map();
  /* null when the Rust engine does not cover this one yet. */
  function hero(cls, level, sub) {
    const id = [cls, level, sub || "usual"].join(":"); if (made.has(id)) return made.get(id);
    const m = makeCharacter(Object.assign({ name: CLASSES[cls].name, cls, level, race: BASE[cls][0], bg: BASE[cls][1] }, sub ? { sub } : {}));
    m.id = id; const ok = RustBridge.encode(ready({ map: MAPS[0], sides: [[m], [m]] })).data; made.set(id, ok ? m : null); return made.get(id);
  }
  /* Somebody with a particular feat, of a race that may have it, and a few more by chance. The weapon is whatever makes the feat useful. */
  const FEAT = Object.keys(FEATS), known = {};
  function gifted(n, level, R) {
    const pick = a => a[Math.floor(R() * a.length)], f = FEAT[n % FEAT.length], F = FEATS[f], races = F.race || Object.keys(RACES), l = Math.max(level, F.min || (F.boon ? 19 : 1));
    for (let i = 0; i < 200; i++) {
      const cls = pick(Object.keys(CLASSES)), o = { name: CLASSES[cls].name, cls, level: l, race: pick(races), feats: [f, pick(FEAT), pick(FEAT), pick(FEAT)], sub: pick(Object.keys(CLASSES[cls].subs)) }; if (R() < 0.7) o.weapon = pick(Object.keys(WEAPONS));
      const m = makeCharacter(o); if (!(m.feats || []).includes(f)) continue;
      m.id = [cls, l, o.sub, o.race, o.weapon || "usual", m.feats.join("&")].join(":"); if (RustBridge.encode(ready({ map: MAPS[0], sides: [[m], [m]] })).data) { known[f] = 1; return m; }
    }
    return null;
  }
  /* Somebody whose only spells are webs and fire. */
  const webby = h => Object.assign({}, h, { abilities: h.abilities.filter(a => a.spell == null || /^(web|burning hands|fireball|fire bolt)$/i.test(a.name)) });
  /* Somebody whose only big spell is a wall of stone. */
  function waller(cls, level) { const id = "wall:" + cls + ":" + level; if (!made.has(id)) { const m = makeCharacter({ name: CLASSES[cls].name, cls, level, race: BASE[cls][0], bg: BASE[cls][1], spells: ["wall of stone"] }); m.id = id; m.abilities = m.abilities.filter(a => !a.spell || a.name === "Wall of Stone"); made.set(id, m); } return made.get(id); }
  /* A random but repeatable match-up. Every creature gets a turn before any comes round again. Half of them have a party in it. */
  function matchup(k, P, Q) {
    const R = Engine.rng(k * 7919 + 13), pick = a => a[Math.floor(R() * a.length)], small = Q.filter(m => m.rows.length * m.rows[0].length <= 1600), map = k % 12 === 11 ? pick(Q) : pick(small);
    const side = lead => { const b = pick(P), l = [lead]; for (let i = 0, n = Math.floor(R() * 5); i < n; i++) l.push(R() < 0.6 ? lead : b); return l; };
    const plans = ["clever", "clever", "basic", "hunt", "giant", "distance", "bold"], a = P[k * 2 % P.length], b = P[(k * 2 + 1 + Math.floor(k * 2 / P.length)) % P.length];
    const plan = [pick(plans), pick(plans)]; if (k % 2 === 0) return { map, sides: [side(a), side(b)], plan };
    const level = 1 + Math.floor(R() * 20), all = Object.keys(CLASSES);
    const party = () => { const l = []; for (let n = 2 + Math.floor(R() * 4), i = 0; i < 60 && l.length < n; i++) { const c = pick(all), h = hero(c, level, R() < 0.4 ? null : pick(Object.keys(CLASSES[c].subs))); if (h) l.push(h); } return l; };
    if (k % 4 === 1) {                                                        // feats, one after another; one time in five against each other
      const mine = [0, 1, 2].map(i => gifted((k >> 2) * 3 + i, level, R)).filter(Boolean), top = Math.max(...mine.map(m => m.level)); let foe = pick(P); for (let i = 0; i < 40 && (foe.cr > top * 0.9 || foe.cr < top * 0.15); i++) foe = pick(P);
      return { map, sides: [mine, (k >> 2) % 5 === 4 ? [0, 1, 2].map(i => gifted((k >> 2) * 3 + i + 40, top, R)).filter(Boolean) : side(foe)], plan };
    }
    if (k % 20 === 7) {                                                       // webs against fire, which chance alone hardly ever brings together
      const l = 3 + Math.floor(R() * 9), hot = P.filter(m => m.cr >= 1 && m.cr <= l && m.abilities.some(a => a.area && (a.dmg || []).some(d => d[1] === "fire")));
      return { map, sides: [[hero("wizard", l), hero("sorcerer", l), hero("fighter", l)].filter(Boolean).map(webby), side(pick(hot))], plan };
    }
    if (k % 40 === 31) {                                                      // stone walls, against several strong enemies who may have to break through
      const l = 9 + Math.floor(R() * 12), hard = P.filter(m => m.cr >= l * 0.25 && m.cr <= l * 0.6), foe = pick(hard);
      return { map, sides: [[waller(k % 80 === 31 ? "druid" : "wizard", l), hero("fighter", l), hero("cleric", l)].filter(Boolean), Array(3 + Math.floor(R() * 3)).fill(foe)], plan };
    }
    if (k % 20 === 3) {                                                       // a party against somebody with legendary powers
      const l = 5 + Math.floor(R() * 16), big = P.filter(m => (m.traits || {}).legendary || (m.traits || {}).legRes), fit = big.filter(m => m.cr >= l * 0.6 && m.cr <= l * 1.5), boss = R() < 0.5 && fit.length ? pick(fit) : big[Math.floor(k / 20) % big.length];
      return { map, sides: [["fighter", "cleric", "wizard", "druid", "sorcerer", "monk"].filter(() => R() < 0.7).concat("paladin").map(c => hero(c, l, pick(Object.keys(CLASSES[c].subs))) || hero(c, l)).filter(Boolean), [boss]], plan };
    }
    if (k % 20 === 13 || k % 20 === 17) {                                     // everybody who can calls for help or changes shape
      const calls = m => m && m.abilities.some(a => a.summon || a.shape), l = [];
      for (let i = 0; i < 80 && l.length < 3; i++) { const c = i % 2 ? "druid" : pick(all), h = hero(c, level, pick(Object.keys(CLASSES[c].subs))); if (calls(h)) l.push(h); }
      if (l.length) { const own = P.filter(m => m.abilities.some(a => a.summon)); let foe = own[Math.floor(k / 20) % own.length]; if (k % 20 === 17) for (let i = 0; i < 60 && (i === 0 || foe.cr > level || foe.cr < level * 0.3); i++) foe = pick(P);
        return { map, sides: [l, foe.abilities.some(a => a.summon && a.summon.corpse) ? [foe, foe].concat(Array(4).fill(P.find(m => m.id === "bandit"))) : side(foe)], plan }; }   // raising the dead takes somebody dead
    }
    if (k % 10 === 9) return { map, sides: [party(), party()], plan };
    let foe = P[(k * 5 + 1) % P.length]; for (let i = 0; i < 40 && (foe.cr > level * 1.1 || foe.cr < level * 0.15); i++) foe = pick(P);   // somebody worth fighting
    return { map, sides: [party(), side(foe)], plan };
  }
  /* The same match-up with one side, or both, thinking ahead. */
  const thinking = (r, k) => Object.assign({}, r, { plan: [["ahead", "ahead"], ["ahead", r.plan[1]], [r.plan[0], "ahead"]][k % 3] });
  const label = r => r.sides.map(s => s.map(m => m.id).join("+")).join(" v ") + " on " + r.map.id + " (" + r.plan.join("/") + ")";
  function js(P, seed) { try { return Engine.fight(P, seed, { log: 1 }); } catch (e) { if (/Not enough room/.test(e.message)) return null; throw e; } }

  function fixtures() {
    const P = pool(), Q = maps(), out = [];
    const odd = [2535, 3303, 3339], deep = [0, 3, 7, 9, 13, 21, 25, 32, 43, 49];                                          // beaten out of shape on the way to an attack, and teleporting in fog
    for (let k = 0; k < 90 + odd.length + deep.length; k++) {
      const d = k - 90 - odd.length, r = d >= 0 ? thinking(matchup(deep[d], P, Q), d) : matchup(k < 90 ? k * 3 : odd[k - 90], P, Q); if (r.map.rows.length * r.map.rows[0].length > 1600 && k > 12) r.map = Q[0];
      const p = ready(r), e = RustBridge.encode(p), L = [];
      for (let s = 1; s <= 3; s++) { const f = js(p, s); if (!f) continue; const t = RustBridge.trace(f); L.push("fight " + s + " " + t.length + " " + RustBridge.hash(RustBridge.totals(f), RustBridge.hash(t))); }
      if (L.length) out.push("name " + label(r), "setup " + Array.from(e.data).join(" "), ...L);
    }
    return out.join("\n");
  }
  const RARE = ["shares its luck", "roll again (", "luck point", "in fury", "orcish fury", "Dwarven Fortitude", "ducks behind", "fades from", "Grapple and strike", "Telekinetic", "with Charge", "burns away", "to counter", "loses concentration", "stands", "Blink", "answers with", "Second", "falls asleep", "drifts", "breaks free", " calls ", " raises ", "disappears", "turns into", "turns back (beaten", "legendary resistance", "legendary action to move", "through hell", "Rage keeps it standing", " pushes ", "lethargic", "turning to stone", "petrified", "lies helpless", ": banished", "is dispelled", "returns to life", "loses the turn (commanded)", "mirror image", "gave itself away", "patron's luck", "Power Word Kill", "Volley", "casts Lesser Restoration", "takes aim", "casts Wall of Stone", "batters the wall", "breaks through the wall"];
  /* A result without the things the Rust engine leaves out. */
  const lean = f => Object.assign({}, f, { log: null, units: (f.units || []).map(u => { const S = Object.assign({}, u.S); delete S.slots; delete S.did; delete S.called; return Object.assign({}, u, { S }); }) });
  /* The first place where two results differ. */
  function where(a, b, at) {
    if (typeof a !== "object" || !a || typeof b !== "object" || !b) return (at || "") + " is " + JSON.stringify(a) + " in JavaScript, " + JSON.stringify(b) + " in Rust";
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) if (JSON.stringify(a[k]) !== JSON.stringify(b[k])) return where(a[k], b[k], (at || "") + "." + k);
    return (at || "") + " is in another order";
  }
  function check(rust, n, seeds, from, deep) {
    const P = pool(), Q = maps(), bad = [], met = new Set(), heroes = new Set(), rare = {}; let fights = 0, events = 0, full = 0; const blame = {};
    for (let k = from || 0, end = k + n; k < end; k++) {
      const q = matchup(k, P, Q), r = deep ? thinking(q, k) : q, p = ready(r), e = RustBridge.encode(p);
      if (!e.data) { bad.push(label(r) + ": refused, " + e.why); continue; }
      if (!rust.load(e.data)) { bad.push(label(r) + ": Rust could not read it"); continue; }
      let all = null; const worse = bad.length;
      for (let s = 1; s <= seeds; s++) {
        const f = js(p, s), g = rust.trace(s);
        if (!f || !g) { full++; if (!f !== !g) bad.push(label(r) + " seed " + s + ": only one engine found room"); continue; }
        fights++; events += f.log.events.length; p.sides.flat().forEach((s, i) => { for (const a of s.abilities) if (a.cost === "legendary") rare["legendary actions"] = (rare["legendary actions"] || 0) + (f.units[i].S.did[a.id] || 0); }); for (const e of f.log.events) for (const w of RARE) if (e.txt && e.txt.includes(w)) rare[w] = (rare[w] || 0) + 1; r.sides.flat().forEach(m => (m.kind === "pc" ? heroes : met).add(m.id));
        const L = lean(f), G = lean((all || (all = RustBridge.plan(rust, p).fights(1, seeds)) || [])[s - 1] || {}), J = JSON.stringify(L); if (J !== JSON.stringify(G)) bad.push(label(r) + " seed " + s + ": statistics, " + where(L, G));
        rust.load(e.data);
        const a = RustBridge.trace(f), i = a.findIndex((v, i) => v !== g.trace[i]), T = RustBridge.totals(f), j = T.findIndex((v, i) => v !== g.totals[i]);
        if (i < 0 && a.length === g.trace.length && j < 0) continue;
        if (i < 0 && a.length === g.trace.length) { bad.push(label(r) + " seed " + s + ": total " + j + " is " + T[j] + " in JavaScript, " + g.totals[j] + " in Rust"); continue; }
        // Which event was it?
        let at = 0, no = 0; const stop = i < 0 ? a.length : i;
        while (at < a.length) { let q = at + 6 + a[at + 5]; q += 1 + a[q] * 7; if (q > stop) break; at = q; no++; }
        const all = f.log.events, ev = all.filter(e => !e.soft)[no] || {}, was = all.indexOf(ev), before = all.slice(Math.max(0, was - 6), Math.max(0, was)).map(e => e.txt).join(" | ");
        bad.push(label(r) + " seed " + s + ": event " + no + " of " + f.log.events.length + ", " + ev.k + " '" + ev.txt + "' js[" + a.slice(at, at + 18) + "] rust[" + g.trace.slice(at, at + 18) + "] after: " + before);
      }
      for (const x of new Set(r.sides.flat().flatMap(m => m.id.split(":").length > 5 ? m.id.split(":").pop().split("&") : []))) { const b = blame[x] = blame[x] || [0, 0]; b[1]++; if (bad.length > worse) b[0]++; }
    }
    for (const f in blame) if (blame[f][0]) blame[f] = blame[f][0] + "/" + blame[f][1]; else delete blame[f];   // which feats were around when something differed
    return { blame, fights, events, creatures: met.size, heroes: heroes.size, of: P.length, full, rare, bad };
  }
  /* Milliseconds a fight in each engine, neither recording anything. Alternates, and keeps the middle of several goes. */
  function speed(rust, goes) {
    const by = id => MONSTERS.find(m => m.id === id), map = id => MAPS.find(m => m.id === id), x = (id, n) => Array(n).fill(by(id)), party = l => ["fighter", "cleric", "rogue", "wizard"].map(c => hero(c, l)), mid = l => l.slice().sort((a, b) => a - b)[l.length >> 1];
    const list = [["6 goblins v 4 orcs", "forest", [x("orc", 4), x("goblin", 6)], 300], ["10 kobolds v 5 guards", "cave", [x("guard", 5), x("kobold", 10)], 200], ["8 skeletons v 4 thugs", "dungeon", [x("thug", 4), x("skeleton", 8)], 200],
      ["5 wolves v 2 ogres", "field", [x("ogre", 2), x("wolf", 5)], 400], ["2 trolls v 6 veterans", "bridge", [x("veteran", 6), x("troll", 2)], 200], ["Party of 4 v 6 goblins, level 1", "forest", [party(1), x("goblin", 6)], 200], ["Party of 4 v 5 ghouls, level 3", "dungeon", [party(3), x("ghoul", 5)], 150], ["Party of 4 v 3 trolls, level 7", "bridge", [party(7), x("troll", 3)], 60], ["Party of 4 v 2 stone giants, level 11", "field", [party(11), x("stone-giant", 2)], 60], ["Party of 4 v an adult red dragon, level 12", "field", [party(12), x("adult-red-dragon", 1)], 60], ["Druids and a ranger v 3 trolls, level 8", "forest", [["druid", "druid", "ranger", "cleric"].map(c => hero(c, 8)), x("troll", 3)], 40], ["12 v 12 bandits and orcs", "wilds100", [x("bandit", 12), x("orc", 12)], 12],
      ["Think ahead: 6 goblins v 4 orcs", "forest", [x("orc", 4), x("goblin", 6)], 4, 1], ["Think ahead: party of 4 v 3 trolls, level 7", "bridge", [party(7), x("troll", 3)], 3, 1], ["Think ahead: party of 4 v an adult red dragon, level 12", "field", [party(12), x("adult-red-dragon", 1)], 2, 1]];
    return list.map(([name, m, sides, n, deep]) => {
      const p = ready(Object.assign({ map: map(m), sides }, deep ? { plan: ["ahead", "ahead"] } : {})), e = RustBridge.encode(p), R = e.data && RustBridge.plan(rust, p); if (!R) return { name, why: e.why || "not read" };
      const J = [], W = []; let same = true;
      const goJ = n => { const w = [0, 0, 0]; const t = performance.now(); for (let s = 1; s <= n; s++) w[Engine.fight(p, s).winner + 1]++; return [performance.now() - t, w]; }, goW = n => { const t = performance.now(); const w = [0, 0, 0]; for (const f of R.fights(1, n)) w[f.winner + 1]++; return [performance.now() - t, w]; };
      goJ(Math.ceil(n / 2)); goW(Math.ceil(n / 2));                          // warm up both
      for (let g = 0; g < goes; g++) { const a = goJ(n), b = goW(n); J.push(a[0] / n); W.push(b[0] / n); same = same && "" + a[1] === "" + b[1]; }
      return { name, js: mid(J), rust: mid(W), times: mid(J) / mid(W), same };
    });
  }
  return { fixtures, check, gifted, speed, pool, maps, matchup, ready, hero };
})();
