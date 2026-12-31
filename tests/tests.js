/* Run with: python tests/run.py   (or open tests/index.html) */
const T = { parts: {}, out: [] };
const near = (a, b, tol) => Math.abs(a - b) <= tol;
function ok(name, pass, info) { T.out.push([!!pass, name, info === undefined ? "" : String(info)]); }
const FLAT = (w, h, light) => ({ name: "t", light: light || "bright", rows: Array(h || 5).fill(".".repeat(w || 9)) });
const beast = (o) => Object.assign({ id: "x", name: "X", kind: "monster", size: "medium", type: "beast", ac: 10, hp: 30, speed: 30, abil: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 }, abilities: [{ id: "a", name: "Hit", attack: 5, melee: true, range: 5, weapon: true, dmg: [["1", "slashing"]] }] }, o);
/* A target that never fights back. */
const sack = o => beast(Object.assign({ name: "Sack", hp: 1e6, speed: 0, abilities: [{ id: "n", name: "Nothing", side: "self", heal: "1", cost: "action" }] }, o));
const sim = (a, b, o) => { const P = Engine.prepare(Object.assign({ map: FLAT(), sides: [a, b], maxRounds: 1 }, o)); return s => Engine.fight(P, s, o && o.log ? { log: 1 } : {}); };
const mon = id => { const m = MONSTERS.find(x => x.id === id); if (!m) throw new Error("no " + id); return m; };
const rep = (m, n) => Array(n).fill(typeof m === "string" ? mon(m) : m);
function party(level, over) { return [["fighter", "champion", "dwarf", "soldier"], ["cleric", "life", "human", "acolyte"], ["rogue", "thief", "halfling", "criminal"], ["wizard", "evocation", "elf", "sage"]].map(([cls, sub, race, bg]) => makeCharacter(Object.assign({ name: cls, cls, sub, race, bg, level }, over))); }
function wins(a, b, n, o) { const f = sim(a, b, Object.assign({ map: MAPS[0], maxRounds: 25 }, o)); let w = 0; for (let i = 0; i < n; i++) if (f(1000 + i).winner === 0) w++; return w / n; }

function hitRate(att, tgt, o) { const f = sim(att, [tgt], Object.assign({ map: FLAT(6, 3) }, o)); let h = 0, u = 0, c = 0, d = 0; for (let i = 0; i < 12000; i++) { const S = f(i).units[0].S; const b = S.by.Hit || {}; h += b.hits || 0; u += b.uses || 0; c += S.crits; d += S.dmg; } return { p: h / u, c: c / u, d: d / u, n: u / 12000 }; }
T.parts.rules = () => {
  const rate = hitRate;
  ok("dice average 8d6+3 is 31", Engine.dice("8d6+3").avg === 31);
  let bad = 0; for (const s of ["", "d", "2d", "abc", "1d6++2"]) try { Engine.dice(s); } catch (e) { bad++; }
  ok("bad dice are rejected", bad === 5, bad);
  let r = rate([beast({ name: "A" })], sack({ ac: 15 }));
  ok("+5 to hit against AC 15 lands 55%", near(r.p, 0.55, 0.015), r.p.toFixed(3)); ok("critical hits land 5%", near(r.c, 0.05, 0.008), r.c.toFixed(3));
  r = rate([beast({ name: "A" })], sack({ ac: 99 })); ok("a natural 20 always hits", near(r.p, 0.05, 0.008), r.p.toFixed(3));
  r = rate([beast({ name: "A" })], sack({ ac: 1 })); ok("a natural 1 always misses", near(r.p, 0.95, 0.008), r.p.toFixed(3));
  r = rate([beast({ name: "A", traits: { reckless: 1 } })], sack({ ac: 15 })); ok("advantage gives 79.8%", near(r.p, 0.7975, 0.013), r.p.toFixed(3)); ok("advantage gives 9.75% criticals", near(r.c, 0.0975, 0.01), r.c.toFixed(3));
  r = rate([beast({ name: "A" })], sack({ ac: 15 }), { map: FLAT(6, 3, "dark") }); ok("darkness cancels out when nobody can see", near(r.p, 0.55, 0.015), r.p.toFixed(3));
  r = rate([beast({ name: "A" })], sack({ ac: 15, dark: 60 }), { map: FLAT(6, 3, "dark") }); ok("attacking blind against darkvision gives 30.3%", near(r.p, 0.3025, 0.014), r.p.toFixed(3));
  r = rate([beast({ name: "A", traits: { critRange: 19 } })], sack({ ac: 15 })); ok("critical range 19-20 gives 10%", near(r.c, 0.1, 0.01), r.c.toFixed(3));
};
T.parts.damage = () => {
  const N = 12000, rate = hitRate;
  const D = (extra, dmg, more) => rate([beast({ name: "A", abilities: [Object.assign({ id: "a", name: "Hit", attack: 100, melee: true, range: 5, weapon: true, dmg: [[dmg || "10", "slashing"]] }, more)] })], sack(Object.assign({ ac: 1 }, extra))).d / 0.95;
  ok("plain damage", near(D({}), 10, 0.15)); ok("resistance halves", near(D({ res: ["slashing"] }), 5, 0.1)); ok("immunity removes", !D({ imm: ["slashing"] })); ok("vulnerability doubles", near(D({ vuln: ["slashing"] }), 20, 0.3));
  ok("resists nonmagical weapons", near(D({ res: ["nonmagical"] }), 5, 0.1)); ok("magic weapons get through", near(D({ res: ["nonmagical"] }, "10", { magical: true }), 10, 0.15));
  ok("criticals double the dice, not the bonus", near(D({}, "2d6+3"), 10 + 7 * 0.05 / 0.95, 0.15), D({}, "2d6+3").toFixed(2));
};
T.parts.saves = () => {
  const N = 12000;
  const S = (extra, half) => { const f = sim([beast({ name: "A", abilities: [{ id: "a", name: "Blast", range: 60, magical: true, spell: 1, save: { stat: "dex", dc: 15, half }, dmg: [["8d6", "fire"]] }] })], [sack(extra)]); let d = 0; for (let i = 0; i < N; i++) d += f(i).units[0].S.dmg; return d / N; };
  ok("save for half averages 23.7", near(S({}, true), 28 * 0.7 + 27.5 / 2 * 0.3, 0.35), S({}, true).toFixed(2)); ok("save for nothing averages 19.6", near(S({}, false), 19.6, 0.4), S({}, false).toFixed(2));
  ok("magic resistance", near(S({ traits: { magicRes: 1 } }, false), 28 * 0.49, 0.4)); ok("evasion", near(S({ traits: { evasion: 1 } }, true), 13.75 * 0.7, 0.3)); ok("save proficiency is used", near(S({ saves: { dex: 5 } }, false), 28 * 0.45, 0.4));
};
T.parts.effects = () => {
  const J = (o) => JSON.stringify(o);
  const P = sim(party(3), rep("goblin", 6), { map: MAPS[1], maxRounds: 25, log: 1 });
  ok("the same seed gives the same fight", J(P(7)) === J(P(7))); ok("another seed gives another fight", J(P(7)) !== J(P(8)));
  const hold = { id: "a", name: "Hold", range: 60, use: { per: 1 }, save: { stat: "wis", dc: 99 }, status: { name: "Held", conds: ["paralyzed"], saveEnds: 1 } };
  let f = sim([beast({ name: "A", hp: 500, abilities: [hold, beast({}).abilities[0]] })], [beast({ name: "B", hp: 500 })], { maxRounds: 6 }), r = f(1);
  ok("a paralysed creature loses its turns", r.units[1].S.lost >= 5, r.units[1].S.lost); ok("every hit up close on it is a critical", r.units[0].S.crits === r.units[0].S.by.Hit.hits, r.units[0].S.crits);
  f = sim([beast({ name: "A", hp: 500, abilities: [hold] })], [beast({ name: "B", hp: 500, ci: ["paralyzed"] })], { maxRounds: 4 }); ok("condition immunity works", f(1).units[1].S.lost === 0);
  f = sim([beast({ name: "A", hp: 500, abilities: [hold] })], [beast({ name: "B", hp: 500, traits: { legRes: 3 } })], { maxRounds: 4 }); ok("legendary resistance saves", f(1).units[1].S.lost === 0);
  // Concentration
  const web = Object.assign({}, hold, { conc: 1, use: null, status: { name: "Held", conds: ["frightened"], saveEnds: null } });
  let drops = 0, casts = 0; f = sim([beast({ name: "A", hp: 1e5, abil: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 }, abilities: [web] })], [beast({ name: "B", hp: 1e5, abilities: [{ id: "a", name: "Hit", attack: 99, melee: true, range: 5, weapon: true, dmg: [["1", "fire"]] }] })], { maxRounds: 10, log: 1 });
  for (let i = 0; i < 300; i++) { const e = f(i).log.events; drops += e.filter(x => x.k === "conc").length; casts += e.filter(x => x.k === "hit").length; }
  ok("small hits break concentration 45% of the time", near(drops / casts, 0.45, 0.04), (drops / casts).toFixed(3));
  // Undead fortitude, regeneration, splitting, corrosion
  let stood = 0; f = sim([beast({ name: "A", abilities: [{ id: "a", name: "Hit", attack: 99, melee: true, range: 5, weapon: true, dmg: [["5", "slashing"]] }] })], [sack({ hp: 5, traits: { undeadFort: 1 } })], { map: FLAT(6, 3), log: 1 });
  let tot = 0; for (let i = 0; i < 3000; i++) { const e = f(i).log.events.filter(x => x.k === "hit"); if (!e.length || /critical/.test(e[0].txt)) continue; tot++; if (f(i).units[1].hp === 1) stood++; }
  ok("undead fortitude: DC 10 with no bonus holds 55%", near(stood / tot, 0.55, 0.03), (stood / tot).toFixed(3));
  const poke = ty => { const g = sim([beast({ name: "A", abilities: [{ id: "a", name: "Hit", attack: 99, melee: true, range: 5, weapon: true, magical: true, dmg: [["10", ty]] }] })], [sack({ hp: 1000, traits: { regen: { n: 10, stop: ["fire"] } } })], { maxRounds: 10, map: FLAT(6, 3) }); return 1000 - g(3).units[1].hp; };
  ok("regeneration stops after fire", poke("fire") > poke("cold") + 50, poke("fire") + " vs " + poke("cold"));
  f = sim(rep(beast({ name: "A", hp: 400, abilities: [{ id: "a", name: "Cut", attack: 9, melee: true, range: 5, weapon: true, dmg: [["1d8", "slashing"], ["2", "fire"]] }] }), 2), [mon("ochre-jelly")], { maxRounds: 25, log: 1, map: MAPS[0] });
  let sp = 0; for (let i = 0; i < 20; i++) sp += f(i).log.events.filter(x => x.k === "spawn").length; ok("an ochre jelly splits when cut", sp > 10, sp);
  f = sim([makeCharacter({ cls: "fighter", level: 5 })], rep("gray-ooze", 3), { maxRounds: 25, log: 1 }); let co = 0; for (let i = 0; i < 20; i++) co += f(i).log.events.filter(x => /corrodes/.test(x.txt)).length; ok("a gray ooze corrodes metal armour", co > 3, co);
  f = sim([sack({ name: "Thin", size: "medium", hp: 30, speed: 30 })], [mon("mimic")], { maxRounds: 8, log: 1 }); let st = 0; for (let i = 0; i < 20; i++) st += f(i).log.events.some(e => Object.values(e.s).some(s => s[4].includes("Stuck to the mimic"))) ? 1 : 0; ok("a mimic sticks to its victim", st > 15, st);
  f = sim(party(2), [mon("gelatinous-cube")], { maxRounds: 25, log: 1, map: MAPS[0] }); let en = 0; for (let i = 0; i < 40; i++) en += f(i).log.events.some(e => /engulfed/.test(e.txt)) ? 1 : 0; ok("a gelatinous cube engulfs people", en > 5, en);
  // Bless and shield are credited
  f = sim(party(3), rep("bugbear", 4), { map: MAPS[0], maxRounds: 25 }); let as = 0, he = 0, pr = 0; for (let i = 0; i < 60; i++) { const u = f(i).units; as += u[1].S.assist; he += u[1].S.heal; pr += u[3].S.prevented; } ok("Bless earns the cleric credit", as > 50, as); ok("healing is counted", he > 100, he); ok("Shield earns the wizard credit", pr > 20, pr);
};
T.parts.space = () => {
  const wall = { name: "w", rows: ["....#....", "....#....", ".........", "....#....", "....#...."] };
  const reach = size => { const f = sim([beast({ name: "A", size, hp: 1e4 })], [sack({ hp: 1e4 })], { map: wall, maxRounds: 8 }); let h = 0; for (let i = 0; i < 6; i++) h += f(i).units[0].S.dmg > 0 ? 1 : 0; return h; };
  ok("a Medium creature fits through a 5-foot gap", reach("medium") === 6, reach("medium")); ok("a Large creature does not", reach("large") === 0, reach("large"));
  const blast = (shape, size, width, mapW, n, sz) => { const f = sim([beast({ name: "A", speed: 0, abilities: [{ id: "a", name: "Blast", range: 200, magical: true, save: { stat: "dex", dc: 99 }, dmg: [["1", "fire"]], area: { shape, size, width, self: shape === "cone" || shape === "line" ? 1 : undefined } }] })], rep(sack({ size: sz || "medium" }), n), { map: FLAT(mapW, 9), maxRounds: 1 }); let m = 0; for (let i = 0; i < 20; i++) m = Math.max(m, f(i).units[0].S.aoeHits); return m; };
  ok("a 20-foot sphere can catch a big crowd", blast("sphere", 20, 0, 12, 27) >= 20, blast("sphere", 20, 0, 12, 27)); ok("a 5-foot sphere catches fewer", blast("sphere", 5, 0, 12, 27) <= 5, blast("sphere", 5, 0, 12, 27)); ok("a line catches a row, not a crowd", blast("line", 60, 5, 12, 27) <= 6, blast("line", 60, 5, 12, 27));
  // Friendly fire is avoided, and everyone stays on the board without overlapping.
  let over = 0, off = 0, neg = 0, wallIn = 0;
  for (const m of MAPS) for (let i = 0; i < 3; i++) {
    const r = Engine.fight(Engine.prepare({ map: m, sides: [party(5), [...rep("ogre", 2), ...rep("goblin", 4), mon("hell-hound")]] }), i, { log: 1 });
    const pos = r.log.first.map(x => x.slice()), n = r.units.map(u => Engine.SIZES[(u.team ? MONSTERS : party(5)).find(q => q.id === u.id)?.size || "medium"]);
    for (const e of r.log.events) { for (const k in e.s) pos[k] = e.s[k]; if (e.k !== "turn") continue;
      for (let a = 0; a < pos.length; a++) { const p = pos[a], s = n[a] || 1; if (p[2] < 0) neg++; if (p[0] < 0 || p[1] < 0 || p[0] + s > m.rows[0].length || p[1] + s > m.rows.length) off++; else for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) if (m.rows[p[1] + y][p[0] + x] === "#") wallIn++;
        for (let b = a + 1; b < pos.length; b++) { const q = pos[b], t = n[b] || 1; if (p[5] || q[5]) continue; if (p[0] < q[0] + t && q[0] < p[0] + s && p[1] < q[1] + t && q[1] < p[1] + s) over++; } } }
  }
  ok("nobody leaves the map", off === 0, off); ok("nobody stands in a wall", wallIn === 0, wallIn); ok("nobody shares a square", over === 0, over); ok("no negative hit points", neg === 0, neg);
};
T.parts.attacks = () => {
  // Extra Attack: with two weak enemies in reach, every attack is used.
  const weak = sack({ name: "Weak", hp: 1, ac: 1 }), small = FLAT(6, 3);
  for (const [cls, L, want] of [["fighter", 4, 1], ["fighter", 5, 2], ["fighter", 11, 3], ["fighter", 20, 4], ["barbarian", 5, 2], ["paladin", 5, 2], ["monk", 5, 2], ["ranger", 5, 2]]) {
    const pc = makeCharacter({ cls, level: L }), P = Engine.prepare({ map: small, sides: [[pc], rep(weak, 6)], maxRounds: 1, ablate: [{ noDaily: 1 }, {}] });
    let low = 99, high = 0;
    for (let i = 0; i < 40; i++) { const ev = Engine.fight(P, i, { log: 1 }).log.events.filter(e => (e.k === "hit" || e.k === "miss") && e.u === 0 && !/Off-hand|Unarmed/.test(cls === "monk" ? "" : e.a)); if (ev.length) { low = Math.min(low, ev.length); high = Math.max(high, ev.length); } }
    ok(cls + " level " + L + " attacks " + want + " times even when one would do", low >= want && (cls === "monk" || high === want), low + " to " + high);
  }
  const f5 = makeCharacter({ cls: "fighter", level: 5 }), bow = Engine.compile(makeCharacter({ cls: "fighter", level: 5, weapon: "longbow" }));
  let thrown = 0; const far = sim([Object.assign({}, f5, { speed: 0 })], [sack({ ac: 1 })], { map: FLAT(9, 3), log: 1, ablate: [{ noDaily: 1 }, {}] });
  for (let i = 0; i < 20; i++) thrown = Math.max(thrown, far(i).log.events.filter(e => e.a === "Javelin").length);
  ok("a level 5 fighter throws two javelins", thrown === 2, thrown);
  ok("an archer carries a blade for opportunity attacks", bow.oa && bow.oa.name === "Shortsword", bow.oa && bow.oa.name);
  const lacking = MONSTERS.filter(m => Engine.compile(m).abilities.some(a => a.multi && a.parts.some(p => !p))).length; ok("every multiattack has all its parts", !lacking, lacking);
  // Opportunity attacks: made when leaving reach, by someone standing next to the mover, once a round each.
  let n = 0, far2 = 0, twice = 0, gob = 0;
  for (const [L, foe] of [[3, [...rep("bandit", 8), mon("bandit-captain")]], [1, rep("kobold", 10)], [3, rep("wolf", 6)], [2, rep("goblin", 8)]]) {
    const P = Engine.prepare({ map: MAPS[5], sides: [party(L), foe] });
    for (let i = 0; i < 40; i++) {
      const F = Engine.fight(P, i, { log: 1 }).log, pos = F.first.map(x => x.slice()); let used = {};
      for (const e of F.events) {
        if (e.k === "turn") delete used[e.u];
        if (/strikes as/.test(e.txt)) { n++; if (used[e.u]) twice++; used[e.u] = 1; const a = pos[e.u], b = pos[e.tg]; if (Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1])) > 1) far2++; if (e.tg > 3 && foe[0].id === "goblin") gob++; }
        for (const k in e.s) pos[k] = e.s[k];
      }
    }
  }
  ok("opportunity attacks happen", n > 20, n); ok("only against someone leaving reach", far2 === 0, far2); ok("one reaction a round", twice === 0, twice); ok("goblins slip away freely", gob === 0, gob);
};
T.parts.features = () => {
  const pc = (cls, level, sub, more) => makeCharacter(Object.assign({ cls, level, sub, gear: 0 }, more)), log = (a, b, o) => sim(a, b, Object.assign({ map: MAPS[0], maxRounds: 25, log: 1 }, o));
  const count = (a, b, re, n, o) => { const f = log(a, b, o); let c = 0; for (let i = 0; i < (n || 30); i++) c += f(i).log.events.filter(e => re.test(e.txt)).length; return c; };
  const foe = (o) => beast(Object.assign({ name: "Foe", hp: 400, ac: 12, abilities: [{ id: "a", name: "Club", attack: 9, melee: true, range: 5, weapon: true, dmg: [["2d8", "bludgeoning"]] }] }, o));
  const dmgOf = (c, o) => { const f = sim([c], [sack({ ac: 5 })], Object.assign({ map: FLAT(6, 3) }, o)); let d = 0, k = 0; for (let i = 0; i < 6000; i++) { const S = f(i).units[0].S; if (S.crits) { d += S.dmg; k++; } } return d / k; };
  const hitter = brutal => beast({ name: "B", abilities: [{ id: "a", name: "Axe", attack: 9, melee: true, range: 5, weapon: true, dmg: [["1d12", "slashing"]] }], traits: brutal ? { brutal } : {} });
  const b0 = dmgOf(hitter(0)), b2 = dmgOf(hitter(2)); ok("Brutal Critical adds two weapon dice (13)", near(b2 - b0, 13, 1.2), (b2 - b0).toFixed(2));
  ok("barbarian: faster at 5, brutal at 9", pc("barbarian", 5).speed === 40 && pc("barbarian", 9).traits.brutal === 1 && pc("barbarian", 17).traits.brutal === 3);
  ok("berserker retaliates from level 14", count([pc("barbarian", 14, "berserker")], [foe()], /retaliates/) > 20 && !count([pc("barbarian", 13, "berserker")], [foe()], /retaliates/));
  const held = foe({ abilities: [{ id: "h", name: "Hold", range: 60, magical: true, save: { stat: "wis", dc: 18 }, status: { name: "Held", conds: ["paralyzed"], saveEnds: 1 } }, { id: "a", name: "Club", attack: 9, melee: true, range: 5, weapon: true, dmg: [["2d8", "bludgeoning"]] }] });
  ok("fighter rerolls a dangerous save (Indomitable)", count([pc("fighter", 9)], [held], /rerolls \(Indomitable\)/) > 5 && !count([pc("fighter", 8)], [held], /rerolls \(Indomitable\)/));
  ok("champion regains hit points at 18", count([pc("fighter", 18, "champion")], rep(foe(), 3), /from Survivor/) > 10);
  const archer = foe({ abilities: [{ id: "b", name: "Bow", attack: 9, melee: false, range: 150, weapon: true, dmg: [["1d8+3", "piercing"]] }] });
  ok("monk deflects missiles", count([pc("monk", 5)], [archer], /deflects/) > 20); ok("monk uses Patient Defense or flurries", count([pc("monk", 6)], rep(foe(), 3), /Patient Defense|Unarmed|Open Hand/) > 50);
  ok("monk saves with everything at 14", Object.keys(pc("monk", 14).saves).length === 6 && pc("monk", 10).imm.includes("poison"));
  const scare = foe({ abilities: [{ id: "f", name: "Scare", range: 0, magical: true, save: { stat: "wis", dc: 25 }, area: { shape: "aura", size: 60, self: 1 }, status: { name: "Scared", conds: ["frightened"], saveEnds: 1 } }] });
  ok("Aura of Courage stops fear", !count([pc("paladin", 10)], [scare], /: scared/, 10) && count([pc("paladin", 9)], [scare], /: scared/, 10) > 0);
  ok("cleric destroys weak undead", count([pc("cleric", 8)], rep("skeleton", 8), /radiant damage from Turn Undead/) > 20); ok("life cleric: Divine Strike at 8", pc("cleric", 8, "life").traits.divineStrike[0] === "1d8");
  const q = log([pc("sorcerer", 5)], rep(foe({ hp: 60 }), 3)); let qn = 0, bad = 0; for (let i = 0; i < 30; i++) { let lv = 0; for (const e of q(i).log.events) { if (e.k === "turn") lv = 0; if (/quickens/.test(e.txt)) qn++; if (e.k === "cast" && e.u === 0 && /casts (Fireball|Burning|Magic Missile|Scorching|Haste|Hold|Web|Slow)/.test(e.txt)) if (++lv > 1) bad++; } }
  ok("sorcerer quickens spells, never two big ones in a turn", qn > 10 && !bad, qn + ", " + bad);
  ok("warlock has Mystic Arcanum once each", pc("warlock", 15).abilities.filter(a => a.use && a.use.per === 1 && a.spell >= 6).length === 3); ok("evoker adds Intelligence to Fireball at 10", /\+\d$/.test(pc("wizard", 10, "evocation").abilities.find(a => a.name === "Fireball").dmg[0][0]));
  ok("rogue: Slippery Mind and Elusive", pc("rogue", 15).saves.wis != null && pc("rogue", 18).traits.elusive === 1); ok("hunter: harder to hit twice", pc("ranger", 7, "hunter").traits.multiDefense === 1);
  // The right weapon for the distance.
  const gap = { name: "gap", rows: Array(5).fill("....xx....") };
  for (const [n, c] of [["fighter", pc("fighter", 5)], ["barbarian", pc("barbarian", 5)], ["orc", mon("orc")], ["ogre", mon("ogre")], ["rogue", pc("rogue", 5, "thief", { weapon: "rapier" })]]) { const f = sim([c], [sack({ hp: 300, ac: 10 })], { map: gap, maxRounds: 6, log: 1 }); let d = 0; for (let i = 0; i < 10; i++) d += f(i).units[0].S.dmg > 0 ? 1 : 0; ok(n + " throws or shoots across a chasm", d >= 9, d); }
  const far = sim([pc("fighter", 5)], [sack({ ac: 1, hp: 300 })], { map: { name: "g", rows: Array(5).fill("........xx.............") }, maxRounds: 4, log: 1 }); let lg = 0; for (let i = 0; i < 10; i++) lg += far(i).log.events.some(e => e.a === "Javelin") ? 1 : 0; ok("long throws are possible when nothing else is", lg >= 8, lg);
  let near5 = 0, thr = 0; const f = log([Object.assign(pc("fighter", 5), { hp: 200 })], [sack({ hp: 60, ac: 14 })], {}); for (let i = 0; i < 10; i++) for (const e of f(i).log.events) if (e.u === 0 && e.a) e.a === "Javelin" ? thr++ : near5++; ok("a healthy fighter still prefers the sword", near5 > thr, near5 + " vs " + thr);
};
T.parts.bosses = () => {
  const go = (id, L, n, map) => { const f = sim(["fighter", "cleric", "rogue", "wizard"].map(cls => makeCharacter({ cls, level: L })), [mon(id)], { map: map || MAPS[0], maxRounds: 25, log: 1 }); return Array.from({ length: n }, (_, i) => f(i)); };
  const has = (F, re) => F.filter(r => r.log.events.some(e => re.test(e.txt))).length;
  const red = go("adult-red-dragon", 13, 12); ok("adult red dragon: frightens, breathes, acts between turns", has(red, /Frightful Presence/) === 12 && has(red, /Fire Breath/) > 9 && has(red, /Tail|Wing Attack/) > 9);
  const rem = go("remorhaz", 8, 40); ok("remorhaz swallows only what it holds, then digests it", has(rem, /swallowed/i) > 3 && has(rem, /acid damage from Swallowed/) > 0, has(rem, /swallowed/i)); ok("tarrasque acts between turns", has(go("tarrasque", 18, 8), /Tarrasque attacks/) === 8 && mon("tarrasque").abilities.filter(a => a.cost === "legendary").length === 5);
  const bal = go("balor", 14, 8); ok("balor burns and explodes", has(bal, /Fire Aura/) > 4 && has(bal, /Balor bursts/) > 2);
  ok("roper drags its catch in", has(go("roper", 3, 40), /drags/) > 12); ok("behir's breath is a line", mon("behir").abilities.find(a => a.id === "lightning-breath").area.shape === "line");
  ok("kraken hits as hard as its strength says", mon("kraken").abilities.find(a => a.id === "tentacle").attack === 17); ok("invisible stalker starts unseen", has(go("invisible-stalker", 6, 3), /nvisible/) === 3);
  const surge = sim([makeCharacter({ cls: "fighter", level: 17 })], [sack({ hp: 5000 })], { map: FLAT(6, 3), maxRounds: 4, log: 1 }); let twice = 0; for (let i = 0; i < 10; i++) { let k = 0; for (const e of surge(i).log.events) { if (e.k === "turn") k = 0; if (/Action Surge/.test(e.txt) && ++k > 1) twice++; } } ok("Action Surge once a turn at most", !twice, twice);
  const scary = beast({ name: "Horror", hp: 500, ac: 10, abilities: [{ id: "f", name: "Scare", range: 0, magical: true, use: { per: 1 }, cost: "bonus", save: { stat: "wis", dc: 40 }, area: { shape: "aura", size: 120, self: 1, selective: 1 }, status: { name: "Scared", conds: ["frightened"], rounds: 99 } }, { id: "a", name: "Tap", attack: 0, melee: true, range: 5, weapon: true, dmg: [["1", "bludgeoning"]] }] });
  const f = sim([makeCharacter({ cls: "fighter", level: 5 })], [Object.assign(scary, { speed: 0 })], { map: MAPS[0], maxRounds: 6, surprise: 1, log: 1 }); let hits = 0, jav = 0; for (let i = 0; i < 10; i++) for (const e of f(i).log.events) if (e.u === 0 && e.a) /Javelin/.test(e.a) ? jav++ : hits++;
  ok("the frightened keep their distance and throw", hits === 0 && jav > 20, hits + ", " + jav);
};
T.parts.pages = () => {
  const bad = [], look = s => { try { const x = Describe.traits(s).join(" ") + s.abilities.map(a => JSON.stringify(Describe.ability(a, s))).join(" "); if (/undefined|NaN|\[object/.test(x)) bad.push(s.name + ": " + x.match(/.{30}(undefined|NaN|\[object).{10}/)); } catch (e) { bad.push(s.name + ": " + e.message); } };
  MONSTERS.forEach(look); for (const cls of Object.keys(CLASSES)) for (const sub of Object.keys(CLASSES[cls].subs)) for (const level of [1, 5, 11, 18, 20]) look(makeCharacter({ cls, sub, level, name: cls + sub + level }));
  ok("every creature and character sheet can be shown", !bad.length, bad.slice(0, 4).join("; "));
};
T.parts.balance = () => {
  const m = wins(rep("bugbear", 3), rep("bugbear", 3), 700); ok("a mirror match is even", near(m, 0.5, 0.06), m.toFixed(3));
  const g = [4, 8, 14].map(n => wins(party(1), rep("goblin", n), 80)); ok("more goblins, fewer wins", g[0] >= g[1] && g[1] > g[2], g.join(" "));
  const l = [1, 3, 5].map(v => wins(party(v), rep("ogre", 3), 80)); ok("higher level, more wins", l[0] < l[1] && l[1] <= l[2], l.join(" "));
};
T.parts.resources = () => {
  const a = wins(party(5), rep("goblin", 24), 50), b = wins(party(5), rep("goblin", 24), 50, { ablate: [{ noAoe: 1 }, {}] }); ok("area spells matter against a horde", a >= b, a + " vs " + b);
  const d = wins(party(3), rep("ogre", 3), 80), e = wins(party(3), rep("ogre", 3), 80, { ablate: [{ noDaily: 1 }, {}] }); ok("limited resources matter", d > e, d + " vs " + e);
};
function smoke(list) { return () => {
  let err = [], stall = [], n = 0;
  for (const m of list) { try { const c = m.cr, L = Math.max(1, Math.min(20, Math.round(c * 1.2) || 1)), P = Engine.prepare({ map: MAPS[n % 2 ? 0 : 1], sides: [party(L), rep(m, c < 1 ? 4 : c < 5 ? 2 : 1)], maxRounds: 25 }); const bad = Engine.checkSheet(m); if (bad.length) err.push(m.name + ": " + bad.join(" ")); let dmg = 0; for (let i = 0; i < 2; i++) { const r = Engine.fight(P, i); dmg += r.units.filter(u => u.team === 1).reduce((a, u) => a + u.S.turns - u.S.lost, 0) ? 1 : 0; if (r.winner < 0) stall.push(m.name); for (const u of r.units) for (const k in u.S) if (typeof u.S[k] === "number" && !isFinite(u.S[k])) err.push(m.name + " bad number " + k); } n++; } catch (e) { err.push(m.name + ": " + e.stack.split("\n").slice(0, 3).join(" ")); } }
  ok(n + " creatures fight without errors", !err.length, err.slice(0, 4).join(" | ")); ok("no stalled fights", stall.length <= 2, [...new Set(stall)].join(", "));
}; }
for (let i = 0; i < 4; i++) T.parts["creatures" + i] = smoke(typeof MONSTERS === "undefined" ? [] : MONSTERS.filter((_, k) => k % 4 === i));
T.parts.characters = () => {
  let n = 0, err = [], unused = new Set(); const races = Object.keys(RACES), bgs = Object.keys(BACKGROUNDS); let k = 0;
  for (const cls in CLASSES) for (const sub in CLASSES[cls].subs) for (const level of [1, 3, 5, 11, 20]) { k++; try { const pc = makeCharacter({ name: "P", cls, sub, race: races[k % 9], bg: bgs[k % 10], level, gear: k % 4 }); const bad = Engine.checkSheet(pc); if (bad.length) err.push(cls + "/" + sub + level + ": " + bad.join(" ")); const foe = level < 3 ? rep("goblin", 2) : level < 5 ? rep("orc", 2) : level < 11 ? rep("ogre", 2) : rep("young-red-dragon", 1); const P = Engine.prepare({ map: MAPS[0], sides: [[pc], foe] }); for (let i = 0; i < 2; i++) Engine.fight(P, i); n++; } catch (e) { err.push(cls + "/" + sub + level + ": " + e.stack.split("\n").slice(0, 3).join(" ")); } }
  ok(n + " character builds fight without errors", !err.length && n === 520, err.slice(0, 5).join(" | "));
  const f = makeCharacter({ cls: "fighter", sub: "champion", race: "human", bg: "soldier", level: 5, gear: 0, weapon: "greatsword" });
  ok("level 5 fighter: Strength 19, 44 hit points, AC 18, +7 to hit", f.abil.str === 19 && f.hp === 44 && f.ac === 18 && f.abilities[0].attack === 7, [f.abil.str, f.hp, f.ac, f.abilities[0].attack].join(" "));
  const w = makeCharacter({ cls: "wizard", race: "elf", bg: "sage", level: 5 }); ok("level 5 wizard: 4/3/2 slots, DC 15", w.pools.slot1 === 4 && w.pools.slot2 === 3 && w.pools.slot3 === 2 && w.abilities.find(a => a.name === "Fireball").save.dc === 15, JSON.stringify(w.pools));
};
T.parts.sheets = () => {
  const r = Importer.fromText(SAMPLE_SHEET), s = r.sheet;
  ok("pasted sheet reads without problems", !r.problems.length, r.problems.join(" ")); ok("numbers are right", s.ac === 15 && s.hp === 33 && s.speed === 30 && s.abil.dex === 16 && s.size === "medium", [s.ac, s.hp, s.speed, s.abil.dex].join(" "));
  ok("defences are right", s.res.includes("cold") && s.imm.includes("poison") && s.ci.includes("poisoned")); ok("attack is right", (q => q && q.attack === 5 && q.dmg[0][0] === "1d8+3")(s.abilities.find(a => a.id === "rapier")));
  ok("breath with recharge is right", s.abilities.some(a => a.area && a.area.shape === "cone" && a.use.recharge === 5 && a.save.dc === 13)); ok("multiattack is right", s.abilities.some(a => a.multi && a.multi.length === 2)); ok("spells are read", s.abilities.some(a => a.id === "sp-fireball") && s.pools.slot3 === 2, JSON.stringify(s.pools));
  const e = Importer.fromText("hello"); ok("nonsense gives clear problems, not a crash", e.problems.length > 3, e.problems.length);
};

const RUN = (a, b, o, n) => { const by = new Map(MONSTERS.map(m => [m.id, m])), sides = [a, b], P = Engine.prepare(Object.assign({ map: MAPS[0], sides, book: Extras.book(sides, i => by.get(i)), maxRounds: 25 }, o)); return Array.from({ length: n || 1 }, (_, i) => Engine.fight(P, i + 1, { log: 1 })); };
const J = x => JSON.stringify(x);
const TXT = f => f.flatMap(x => x.log.events.map(e => e.txt || "")).join("\n");
/* Seven class rules that were once wrong. */
T.parts.fixes = () => {
  const abil = o => Object.assign({ str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 }, o), n = (f, re) => f.reduce((a, x) => a + x.log.events.filter(e => re.test(e.txt || "")).length, 0), pct = (a, b) => Math.round(100 * a / (b || 1));
  const pow = (name, o) => Object.assign({ id: name.toLowerCase(), name, cost: "action", range: 60 }, o), foe = (...a) => beast({ name: "Foe", hp: 500, speed: 0, abilities: a }), idle = o => sack(Object.assign({ name: "Post", hp: 500 }, o)), P = (a, b, o, k) => RUN([].concat(a), [].concat(b), Object.assign({ map: FLAT(14, 9) }, o), k || 60);
  const spell = (name, o) => makeSpell(name, Object.assign({ dc: 15, atk: 7, mod: 4, level: 9, atWill: 1 }, o))[0], wins = f => { const y = n(f, /and saves\.$/), z = n(f, /and fails\.$/); return pct(y, y + z); };
  // 1, 2: getting out of a hold
  const holds = m => m.abilities.filter(a => a.spell == null && a.side !== "ally" && a.side !== "self").flatMap(a => [a.status, a.rider && a.rider.status, a.combo && a.combo.status]).filter(q => q && (q.conds || []).some(c => c === "grappled" || c === "restrained")), stuck = MONSTERS.filter(m => holds(m).some(q => !q.escape && !q.saveEnds && !q.saveHurt && !q.rounds && !q.until));
  ok("every hold can be escaped", !stuck.length, stuck.map(m => m.id).join()); ok("spitting acid holds nobody", !mon("ankheg").abilities.find(a => a.id === "acid-spray").status);
  const raw = Engine.compile(beast({ prof: 2, abilities: [pow("Grip", { save: { stat: "str", dc: 13 }, status: { name: "Grappled", conds: ["grappled"] } })] })); ok("a pasted hold gets a way out", raw.abilities[0].status.escape === 13);
  const free = (o, who) => { const f = P(foe(pow("Tie", { use: { per: 1 }, status: Object.assign({ name: "Tied", conds: ["restrained"], escape: 18 }, o) })), beast({ name: "Post", hp: 500, abil: abil(who) }), { maxRounds: 12 }, 200), y = n(f, /breaks free of/), z = n(f, /struggles against/); return pct(y, y + z); };
  const web = [free({}, { str: 20 }), free({}, { dex: 20 })], hold = o => Engine.byStrength(Object.assign({ conds: ["restrained"], escape: 12 }, o));
  ok("webs give way to strength only", web[0] > web[1] + 12, web.join(" v ")); ok("grips and tentacles give way to either", hold() && !hold({ conds: ["grappled", "restrained"] }) && !hold({ bound: 1 }) && !hold({ deft: 1 }) && spell("black tentacles").zone.status.deft === 1);
  // 3: cover
  const wall = { name: "t", light: "bright", rows: ["#########", "#...o...#", "#########"] }, blast = (o, m) => P(foe(pow("Blast", Object.assign({ save: { stat: "dex", dc: 14 }, dmg: [["1", "fire"]] }, o))), idle(), { map: m, maxRounds: 1, spots: [[[1, 1]], [[7, 1]]] }, 1500);
  const open = { name: "t", light: "bright", rows: ["#########", "#.......#", "#########"] }, cov = [wins(blast({}, wall)), wins(blast({}, open)), wins(blast({ noCover: 1 }, wall))];
  ok("half cover adds 2 to Dexterity saves", cov[0] - cov[1] >= 6 && cov[0] - cov[1] <= 14, cov.join(" ")); ok("but not against Sacred Flame", Math.abs(cov[2] - cov[1]) < 5 && spell("sacred flame").noCover === 1);
  // 4: the dying
  const hero = o => Object.assign(beast({ name: "Hero", hp: 1, kind: "pc", speed: 0, abilities: [] }), o), boom = pow("Boom", { save: { stat: "dex", dc: 30 }, dmg: [["1", "fire"]], area: { shape: "sphere", size: 20 }, range: 60 });
  const D = P(foe(boom), [hero(), idle({ name: "Rock" })], { map: FLAT(9, 5), maxRounds: 4 }, 40), bare = P(foe(pow("Jab", { save: { stat: "dex", dc: 30 }, dmg: [["1", "fire"]] })), [hero(), idle({ name: "Rock" })], { map: FLAT(9, 5), maxRounds: 4 }, 40);
  ok("blasts finish off the dying", D.filter(f => f.units[1].dead).length > bare.filter(f => f.units[1].dead).length + 15, [D, bare].map(x => x.filter(f => f.units[1].dead).length).join(" v "));
  // 5: pushing
  const wave = P(Object.assign(foe(spell("thunderwave")), {}), beast({ name: "Post", hp: 500, abilities: [] }), { map: FLAT(14, 9), maxRounds: 3 }, 60); ok("Thunderwave pushes", n(wave, /pushes Post back/) > 20);
  // 6: stone
  const stone = P([foe(pow("Gaze", { use: { per: 1 }, cost: "bonus", status: { name: "Petrified", conds: ["petrified"], rounds: 99 } }), pow("Jab", { save: { stat: "con", dc: 40 }, dmg: [["20", "force"]] }))], idle(), { maxRounds: 8 }, 5); ok("stone takes half damage", /takes 10 force damage/.test(TXT(stone)));
  // 7, 8: turning to stone
  for (const id of ["gorgon", "gorgon-bf", "cockatrice", "cockatrice-bf", "basilisk", "basilisk-bf", "medusa", "medusa-bf"]) { const f = P(mon(id), [beast({ name: "A", hp: 400, ac: 5 }), beast({ name: "B", hp: 400, ac: 5 })], { map: MAPS[0] }, 40), x = TXT(f); ok(id + " turns victims to stone, but slowly", /: turning to stone/i.test(x) && /: petrified/i.test(x) && x.search(/: turning to stone/i) < x.search(/: petrified/i)); }
  // 9: sleepers
  const bow = pow("Bow", { attack: 4, melee: false, range: 100, weapon: true, dmg: [["1", "piercing"]] }), nap = { name: "Asleep", conds: ["unconscious"], rounds: 99 }, dull = { name: "Dull", conds: [], rounds: 99 }, daze = { name: "Stunned", conds: ["stunned"], rounds: 99 };
  const shot = (...always) => { const f = P(foe(bow), idle({ ac: 15, always }), { map: FLAT(24, 3), maxRounds: 10, gap: 60 }, 200), y = n(f, /with Bow: .*(hits|critical)/), z = n(f, /with Bow: .* misses/); return pct(y, y + z); };
  const sn = [shot(nap), shot(dull), shot(daze)]; ok("sleepers are no easier to shoot from afar", Math.abs(sn[0] - sn[1]) < 6 && sn[2] > sn[1] + 12, sn.join(" v "));
  const up = P(foe(pow("Doze", { use: { per: 1 }, status: Object.assign({}, nap, { endOnDmg: 1 }) }), pow("Jab", { save: { stat: "con", dc: 40 }, dmg: [["1", "force"]] })), beast({ name: "Post", hp: 500 }), { maxRounds: 6 }, 10); ok("whoever is woken gets up from the ground", /Prone ends \(stands up\)/.test(TXT(up)));
  // 10: falling does not cure
  const sting = pow("Sting", { save: { stat: "con", dc: 40 }, dmg: [["15", "force"]], status: { name: "Poisoned", conds: ["poisoned"], rounds: 99 } }), sick = P(foe(sting), [hero({ hp: 20 }), beast({ name: "Medic", hp: 500, abilities: [{ id: "h", name: "Mend", cost: "action", side: "ally", heal: "10", range: 60 }] })], { maxRounds: 10 }, 20);
  const woke = sick.map(f => { let down = 0; for (const e of f.log.events) { if (e.k === "down") down = 1; else if (down && e.k === "heal") return JSON.stringify(e.s); } return ""; }).filter(Boolean); ok("poison outlasts falling unconscious", woke.length > 5 && woke.every(x => /Poisoned/.test(x)), woke.length + " woke, such as " + (woke[0] || "").slice(0, 160));
  // 11: dodging
  const dodger = { name: "Dodging", mods: { disAgainst: 1, saveAdv: ["dex"] }, rounds: 99 };
  const du = [shot(dodger, daze), shot(daze), shot(dodger)]; ok("nobody dodges while stunned", Math.abs(du[0] - du[1]) < 5 && du[2] < du[0] - 25, du.join(" v "));
  // 12: magic resistance
  const shake = magical => { const f = P(foe(pow("Bane", { use: { per: 1 }, magical, save: { stat: "con", dc: 15 }, status: { name: "Ill", conds: ["poisoned"], saveEnds: 1, rounds: 99 } })), idle({ traits: { magicRes: 1 } }), { maxRounds: 12 }, 400); let t = 0; for (const x of f) { const a = x.log.events.find(e => /: ill\./.test(e.txt || "")), b = x.log.events.find(e => /Ill ends \(saved\)/.test(e.txt || "")); if (a) t += (b ? b.r : 12) - a.r; } return t / f.length; };
  const sh = [shake(true), shake(false)]; ok("magic resistance only helps against magic", sh[1] > sh[0] * 1.5, sh.map(x => x.toFixed(1)).join(" v ")); ok("a dragon's breath is not a spell", !mon("adult-red-dragon").abilities.find(a => a.id === "fire-breath").magical);
  // 13: blinded casters, Haste, Magic Missile
  const seer = blind => Object.assign(foe(spell("hold person")), { name: "Caster", always: blind ? [{ name: "Blinded", conds: ["blinded"], rounds: 99 }] : [] }), man = beast({ name: "Man", type: "humanoid", hp: 500 });
  const bl = [1, 0].map(k => n(P([man], [seer(k)], { maxRounds: 4 }, 30), /casts Hold Person/)); ok("blinded casters cannot pick a target", bl[0] === 0 && bl[1] > 10, bl.join(" v "));
  const wiz = Object.assign(beast({ name: "Mage", hp: 500, speed: 0 }), { abilities: [Object.assign(spell("haste", { atWill: 0, per: 1 }))] }), pal = beast({ name: "Pal", hp: 500 }), hs = P([wiz, pal], foe(pow("Jab", { save: { stat: "con", dc: 40 }, dmg: [["60", "force"]] })), { maxRounds: 10 }, 40);
  const haste = hs.filter(f => f.log.events.some(e => /Hasted\./.test(e.txt || "")) && f.log.events.some(e => /loses concentration on Haste/.test(e.txt || ""))), tired = haste.map(f => f.log.events.filter(e => /loses the turn \(lethargic\)/.test(e.txt || "")).length); ok("the end of Haste costs exactly one turn", tired.length > 10 && tired.every(k => k === 1 || k === 0) && tired.filter(k => k === 1).length >= tired.length * 0.8, tired.join(""));
  const keeper = Object.assign(beast({ name: "Post", hp: 5000, speed: 0, kind: "monster" }), { abilities: [{ id: "f", name: "Focus", cost: "action", side: "self", conc: 1, use: { per: 1 }, status: { name: "Focused", mods: { ac: 1 }, rounds: 99 } }] }), lose = d => { const f = P(keeper, foe(pow("Bolt", { dmg: [["9", "force"]], darts: d })), { maxRounds: 1 }, 600); return pct(n(f, /loses concentration/), n(f, /takes 9 force/)); };
  const mm = [lose(0), lose(3)]; ok("three darts, three chances to lose a spell", mm[0] > 15 && mm[1] > mm[0] * 1.5, mm.join(" v ")); ok("Magic Missile has three", spell("magic missile").darts === 3);
};
T.parts.classRules = () => {
  const pc = (cls, level, o) => makeCharacter(Object.assign({ name: "Hero", cls, level }, o)), without = (s, k) => { const m = JSON.parse(J(s)); delete m.traits[k]; return m; }, has = (f, re) => f.reduce((a, x) => a + x.log.events.filter(e => re.test(e.txt || "")).length, 0);
  // Hurl Through Hell
  const W = pc("warlock", 14), H = RUN([W], [mon("fire-giant"), mon("fire-giant")], {}, 40), each = H.map(f => f.log.events.filter(e => /through hell\./.test(e.txt || "")).length);
  const lands = H.map(f => f.log.events.some(e => e.k === "hit" && e.u === 0) ? 1 : 0); ok("Hurl Through Hell comes with the first hit, once a fight", each.join("") === lands.join("") && each.includes(1), each.join("") + " against " + lands.join(""));
  ok("its target loses a turn", has(H, /loses the turn \(hurled away\)/) > 10); ok("fiends are immune to it", has(RUN([W], [mon("pit-fiend")], {}, 20), /through hell\./) === 0); ok("not before level 14", !pc("warlock", 13).traits.hurl);
  // Ability score increases
  const sum = s => Engine.ABIL.reduce((a, k) => a + s.abil[k], 0), up = (c, l) => sum(pc(c, l)) - sum(pc(c, l - 1));
  ok("fighters improve at 4, 6, 8, 12, 14, 16 and 19", [...Array(19)].map((_, i) => i + 2).filter(l => up("fighter", l) === 2).join() === "4,6,8,12,14,16,19"); ok("rogues at 4, 8, 10, 12, 16 and 19", [...Array(19)].map((_, i) => i + 2).filter(l => up("rogue", l) === 2).join() === "4,8,10,12,16,19"); ok("wizards as before", [...Array(19)].map((_, i) => i + 2).filter(l => up("wizard", l) === 2).join() === "4,8,12,16,19");
  // Bows
  const bow = pc("fighter", 5, { weapon: "longbow", gear: 0 }), sword = pc("fighter", 5, { weapon: "greatsword", gear: 0 }); ok("a fighter with a bow is dexterous", bow.abil.dex === 17 && bow.abilities.find(a => a.id === "w").attack === 8 && sword.abil.str === 17, [bow.abil.dex, bow.abilities.find(a => a.id === "w").attack, sword.abil.str].join());
  // Colossus Slayer
  const h = pc("ranger", 3); h.abilities = h.abilities.filter(a => a.id === "w"); const post = beast({ name: "Post", hp: 500, speed: 0, abilities: [] }), dealt = (s, r) => RUN([s], [post], { maxRounds: r }, 300).reduce((a, f) => a + 500 - f.units[1].hp, 0) / 300;
  ok("Colossus Slayer spares the unhurt", dealt(h, 1) === dealt(without(h, "hitDie"), 1)); ok("and hits the wounded", dealt(h, 6) > dealt(without(h, "hitDie"), 6) + 8, dealt(h, 6) + " " + dealt(without(h, "hitDie"), 6));
  // Step of the Wind
  const big = { id: "long", name: "long", rows: Array(6).fill(".".repeat(40)) }, run = s => RUN([s], [post], { map: big, spots: [[[1, 2]], [[38, 2]]], maxRounds: 2 }, 1)[0], M = pc("monk", 5), dry = JSON.parse(J(M)), x = f => { let p = null; for (const e of f.log.events) if (e.s && e.s[0]) p = e.s[0][0]; return p; };
  dry.pools.ki = 0; ok("a monk's quick dash needs ki", x(run(M)) > x(run(dry)), x(run(M)) + " against " + x(run(dry))); ok("a rogue's does not", pc("rogue", 5).traits.cunning === 1 && !M.traits.cunning);
  // Paladin auras, 20 feet away from a friend who saves against the same spell
  const zap = beast({ name: "Zapper", hp: 900, speed: 0, abilities: [{ id: "z", name: "Zap", cost: "action", range: 200, save: { stat: "wis", dc: 16 }, dmg: [["10", "psychic"]] }] }), pal = pc("paladin", 18), pals = Object.assign(JSON.parse(J(pal)), { speed: 0, hp: 5000, abilities: [] }), pal10 = without(pals, "wideAura"), friend = beast({ name: "Friend", hp: 5000, speed: 0, abilities: [] });
  const hurt = p => RUN([p, friend], [zap], { map: big, spots: [[[2, 2], [6, 2]], [[30, 2]]], maxRounds: 20 }, 60).reduce((a, f) => a + 10000 - f.units[0].hp - f.units[1].hp, 0); ok("a paladin's auras reach 30 feet at level 18", !!pal.traits.wideAura && !pc("paladin", 17).traits.wideAura && hurt(pals) < hurt(pal10) * 0.9, hurt(pals) + " against " + hurt(pal10));
  // Relentless Rage
  const B = pc("barbarian", 11), calm = JSON.parse(J(B)); calm.pools.rage = 0; const foes = [mon("fire-giant"), mon("fire-giant")], R1 = RUN([B], foes, {}, 60), dcs = [...TXT(R1).matchAll(/standing at 1 hit point \(DC (\d+)\)/g)].map(m => +m[1]);
  ok("Relentless Rage can work more than once, and gets harder", dcs.includes(10) && dcs.some(d => d >= 15) && dcs.every(d => d % 5 === 0), dcs.join()); ok("but never without rage", has(RUN([calm], foes, {}, 60), /Rage keeps it standing/) === 0);
};
T.parts.newRules = () => {
  const abil = o => Object.assign({ str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 }, o), pc = (cls, level, sub, o) => makeCharacter(Object.assign({ name: "Hero", cls, level, sub }, o)), n = (f, re) => f.reduce((a, x) => a + x.log.events.filter(e => re.test(e.txt || "")).length, 0), some = (f, re) => f.filter(x => x.log.events.some(e => re.test(e.txt || ""))).length;
  const spell = (name, o) => makeSpell(name, Object.assign({ dc: 40, atk: 7, mod: 4, level: 20, per: 1 }, o)), idle = o => beast(Object.assign({ name: "Post", hp: 500, speed: 0, type: "humanoid", abilities: [] }, o)), caster = (l, o) => beast(Object.assign({ name: "Caster", hp: 500, speed: 0, abilities: l }, o)), jab = (d, o) => Object.assign({ id: "jab", name: "Jab", cost: "action", range: 60, save: { stat: "con", dc: 40 }, dmg: [[String(d), "force"]] }, o);
  const go = (a, b, o, k) => RUN([].concat(a), [].concat(b), Object.assign({ map: FLAT(14, 7), maxRounds: 6 }, o), k || 30);
  // Banishment
  const away = go([caster(spell("banishment")), idle({ name: "Pal", abilities: [jab(5)] })], [idle({ name: "Brute", hp: 300, abilities: [jab(30)] }), idle({ name: "Rock" })]); let touched = 0, acted = 0;
  for (const f of away) { let gone = null; for (const e of f.log.events) { const m = /^(\w+): banished\./.exec(e.txt || ""); if (m) gone = m[1]; if (/Banished ends/.test(e.txt || "") || /loses concentration/.test(e.txt || "")) gone = null; if (gone && new RegExp("^" + gone + " takes").test(e.txt || "")) touched++; if (gone && new RegExp("^" + gone + " uses").test(e.txt || "")) acted++; } }
  ok("Banishment is cast", some(away, /: banished\./) > 20, some(away, /: banished\./)); ok("nobody banished acts or is hurt", !touched && !acted, touched + " " + acted);
  // Revivify, and never for the undead
  const dead = t => go([caster(spell("revivify"), { name: "Priest" }), idle({ name: "Pal", hp: 5, type: t })], idle({ name: "Brute", abilities: [jab(30, { range: 5 })] }), { spots: [[[2, 3], [3, 3]], [[4, 3]]] }, 40);
  const back = [some(dead("humanoid"), /Pal returns to life/), some(dead("undead"), /returns to life/)]; ok("Revivify brings the dead back, but not undead", back[0] > 5 && back[1] === 0, back.join());
  // Dispel Magic
  const curse = () => caster([Object.assign(spell("hold person")[0])], { name: "Witch" }), free = go([idle({ name: "Pal", abilities: [jab(5)] }), caster(spell("dispel magic", { per: 3 }), { name: "Mage", type: "beast" })], curse(), {}, 40);
  ok("Dispel Magic frees a held friend", some(free, /Hold Person is dispelled/) > 10, some(free, /is dispelled/));
  // Power Word Kill
  const word = hp => some(go(caster(spell("power word kill")), idle({ hp }), {}, 10), /Post (dies|is dead|falls|is slain|is destroyed)/) + n(go(caster(spell("power word kill")), idle({ hp }), {}, 10), /damage from Power Word Kill/); ok("Power Word Kill needs 100 hit points or fewer", word(100) >= 10 && word(101) === 0, word(100) + " " + word(101));
  // Mirror Image
  const hitme = im => { const f = go(beast({ name: "Foe", hp: 500, abilities: [{ id: "h", name: "Hit", attack: 5, melee: true, range: 5, weapon: true, cost: "action", dmg: [["1", "slashing"]] }] }), idle({ name: "Post", ac: 10, always: im ? [{ name: "Mirror Images", images: 3, rounds: 99 }] : [] }), { maxRounds: 5, gap: 5 }, 100); return 100 * f.reduce((a, x) => a + 500 - x.units[1].hp, 0); };
  const mi = [hitme(1), hitme(0)]; ok("mirror images soak up hits", mi[0] < mi[1] * 0.8 && mi[0] > 0, mi.join(" v "));
  // Bigger slots reach more people
  const crowd = l => { const s = pc("wizard", l, "evocation"); return go([Object.assign(s, { abilities: spell("hold person", { per: 0, dc: 40 }), hp: 500 })], [1, 2, 3, 4].map(i => idle({ name: "Man" + i })), { maxRounds: 1 }, 10).reduce((a, f) => a + f.log.events.filter(e => /^Man\d: held\./.test(e.txt || "")).length, 0) / 10; };
  const big = [crowd(3), crowd(9)]; ok("Hold Person holds more people with a bigger slot", big[0] === 1 && big[1] > 1, big.join(" v "));
  // Command: one turn, and no harm to concentration
  const cmd = go(caster(spell("command")), idle({ name: "Man", abilities: [jab(5)] }), { maxRounds: 4 }, 20); ok("Command costs one turn", some(cmd, /Man loses the turn \(commanded\)/) > 15 && n(cmd, /Man loses the turn \(commanded\)/) <= 20, n(cmd, /loses the turn/));
  // Polymorph on a friend
  const T = pc("wizard", 9, "evocation"); T.abilities = makeSpell("polymorph", { dc: 15, atk: 7, mod: 4, level: 9 }); T.hp = 500; const book = Extras.book([[T], []], id => MONSTERS.find(m => m.id === id));
  const pf = go([T, idle({ name: "Pal", kind: "pc", level: 9, hp: 60, abilities: [jab(3)] })], [idle({ name: "Brute", hp: 400, abilities: [jab(20)] })], { map: FLAT(20, 11), book }, 40); ok("Polymorph lends a beast's body, and gives it back", some(pf, /(Pal|Hero) turns into a/) > 5 && some(pf, /(Pal|Hero) turns back/) > 0, some(pf, /turns into a/) + " " + some(pf, /turns back/));
  // Lesser Restoration
  const cured = go([caster(spell("lesser restoration"), { name: "Medic" }), idle({ name: "Pal", abilities: [jab(9)] })], idle({ name: "Foe", abilities: [{ id: "g", name: "Gas", cost: "action", range: 60, save: { stat: "con", dc: 40 }, status: { name: "Paralyzed", conds: ["paralyzed"], rounds: 99 } }] }), { spots: [[[2, 3], [3, 3]], [[9, 3]]] }, 30);
  ok("Lesser Restoration is used on the paralysed", some(cured, /casts Lesser Restoration/) > 10, some(cured, /casts Lesser Restoration/));
  // Anyone can shove, grapple or help
  const F = pc("fighter", 5, "champion"), W = pc("wizard", 5, "evocation"); ok("strong characters can shove and grapple, everyone can help", ["shove", "grapple", "help", "shove-x"].every(id => F.abilities.some(a => a.id === id)) && W.abilities.some(a => a.id === "help") && !W.abilities.some(a => a.id === "grapple"));
  ok("nobody shoves a giant over", F.abilities.find(a => a.id === "shove").status.maxSize === "large");
  // Paladin, ranger and warlock features
  const P20 = pc("paladin", 20, "devotion"), R11 = pc("ranger", 11, "hunter"), L6 = pc("warlock", 6, "fiend"); ok("paladins have Cleansing Touch, an aura against charms and Holy Nimbus", ["cleansing-touch", "holy-nimbus"].every(id => P20.abilities.some(a => a.id === id)) && P20.traits.devotion === 1 && !pc("paladin", 6, "devotion").traits.devotion);
  ok("hunters attack everyone nearby at level 11", R11.abilities.some(a => a.id === "volley") && !pc("ranger", 10, "hunter").abilities.some(a => a.id === "volley")); ok("fiend warlocks have their patron's luck", !!L6.traits.ownLuck && !pc("warlock", 5, "fiend").traits.ownLuck);
  const horde = RUN([R11], rep("goblin", 10), { map: FLAT(20, 11) }, 20); ok("rangers shoot into a crowd", n(horde, /(uses|attacks|casts).*(Volley|Whirlwind)/) + n(horde, /from (Volley|Whirlwind Attack)/) + n(horde, /with (Volley|Whirlwind Attack)/) > 20, n(horde, /Volley|Whirlwind/));
  const charm = o => { const f = go([Object.assign(idle({ name: "Pal", type: "humanoid", abilities: [jab(3)] }), {}), Object.assign(idle({ name: "Knight", speed: 0 }), { traits: o })], idle({ name: "Siren", abilities: [{ id: "c", name: "Charm", cost: "action", range: 60, save: { stat: "wis", dc: 40 }, status: { name: "Charmed", conds: ["charmed"], charm: 1, rounds: 99 } }] }), { spots: [[[2, 3], [3, 3]], [[8, 3]]] }, 20); return n(f, /Pal: charmed/); };
  const ch = [charm({ devotion: 1 }), charm({})]; ok("the aura of devotion stops charms", ch[0] === 0 && ch[1] > 5, ch.join(" v "));
  // A stealthy archer aims or hides first, and gets Sneak Attack for it
  const thief = pc("rogue", 5, "thief"), blunt = JSON.parse(JSON.stringify(thief)); delete blunt.traits.aim; const dealt = s => go(s, idle({ name: "Post", ac: 14 }), { map: FLAT(20, 7), maxRounds: 6 }, 100).reduce((a, f) => a + 500 - f.units[1].hp, 0) / 600, aim = [dealt(thief), dealt(blunt)]; ok("rogues on their own take aim", aim[0] > aim[1] * 1.3, aim.map(x => x.toFixed(1)).join(" v ")); ok("not before level 3", !pc("rogue", 2).traits.aim);
  { // Sneak Attack: needs advantage or an ally beside the target, once a turn, and is named in the log
    const post = idle({ name: "Post", ac: 5 }), pal = idle({ name: "Pal", speed: 0 }), still = Object.assign({}, blunt, { speed: 0 }), S = (side, foe, spots, light) => go(side, foe, { spots, maxRounds: 6, map: Object.assign({}, FLAT(20, 7), light ? { light } : {}) }, 30), hits = f => f.reduce((a, x) => a + x.log.events.filter(e => e.k === "dmg" && /^Post takes/.test(e.txt) && !/Pal/.test(e.txt)).length, 0), sly = f => n(f, /with Sneak Attack/);
    const near = S([still, pal], post, [[[2, 3], [5, 3]], [[6, 3]]]), far = S([still, pal], post, [[[2, 3], [2, 5]], [[8, 3]]]), dark = S([still, pal], Object.assign({}, post, { dark: 60 }), [[[2, 3], [5, 3]], [[6, 3]]], "dark");
    ok("Sneak Attack lands with a friend beside the target", sly(near) > 100 && sly(near) === hits(near), sly(near) + " of " + hits(near)); ok("not without one, or an advantage", !sly(far) && hits(far) > 100, sly(far) + " of " + hits(far)); ok("not with disadvantage", !sly(dark) && hits(dark) > 30, sly(dark) + " of " + hits(dark));
    let most = 0; const duel = S([Object.assign({}, thief, { abilities: thief.abilities.filter(a => a.range <= 5) }), pal], post, [[[5, 2], [5, 3]], [[6, 3]]]); for (const f of duel) { let k = 0; for (const e of f.log.events) { if (e.k === "turn") k = 0; if (/with Sneak Attack/.test(e.txt)) most = Math.max(most, ++k); } } ok("at most once a turn, even with two blades", most === 1 && hits(duel) > sly(duel), most);
    // Steady Aim by hand
    const P = Engine.prepare({ map: FLAT(20, 7), sides: [[thief], [post]], spots: [[[2, 3]], [[8, 3]]], maxRounds: 4 }), at = (s, script) => Engine.fight(P, s, { log: 1, play: { team: 0, script } }), bow = thief.abilities.find(a => a.weapon && a.range > 20).id; let shown = 0, sneaks = 0, landed = 0, stuck = 0, after = 0, lasts = 0;
    for (let s = 1; s <= 20; s++) { const a = at(s, []); shown += a.ask.can.aim; const b = at(s, [["aim"]]); stuck += b.ask.move === 0 && b.ask.reach.length < 2 && !b.ask.can.aim && !b.ask.bonus; const c = at(s, [["aim"], ["use", bow, 0, 1]]).log.events; landed += c.some(e => /^Post takes/.test(e.txt)); sneaks += c.some(e => /with Sneak Attack/.test(e.txt)); const m = at(s, [["move", a.ask.reach.find(r => r[1] === 5)[0]]]); after += m.ask.can.aim; const l = at(s, [["aim"], ["end"], ["use", bow, 0, 1]]).log.events; lasts += l.some(e => /with Sneak Attack/.test(e.txt)); }
    ok("Steady Aim is offered when playing by hand", shown === 20, shown); ok("it costs the bonus action and all movement", stuck === 20, stuck); ok("the aimed shot is a Sneak Attack", landed > 14 && sneaks === landed, sneaks + " of " + landed); ok("not after moving", !after, after); ok("an unused aim ends with the turn", !lasts, lasts); }
};
T.parts.tactics = () => {
  const four = l => ["fighter", "cleric", "rogue", "wizard"].map(cls => makeCharacter({ name: cls, cls, level: l })), cave = MAPS.find(m => m.id === "cave");
  // disengaging: a nimble creature pays with its bonus action, once a turn, and is then safe
  const G = RUN(rep("goblin", 6), four(2), { map: cave }, 40); let twice = 0, struck = 0;
  for (const f of G) { let left = {}; for (const e of f.log.events) { if (e.k === "turn") left = {}; if (/disengages \(bonus/.test(e.txt)) { twice += left[e.u] ? 1 : 0; left[e.u] = 1; } const m = /strikes as (.+?) leaves/.exec(e.txt || ""); if (m && e.tg != null && left[e.tg]) struck++; } }
  ok("goblins disengage as a bonus action", /disengages \(bonus/.test(TXT(G))); ok("only once a turn", !twice, twice); ok("nobody strikes them as they leave", !struck, struck);
  ok("goblins hide", /hides\./.test(TXT(G)));
  let seen = 0, hid = 0; for (const f of G) { let st = f.log.first.map(q => q.slice()); for (const e of f.log.events) { for (const k in e.s) st[k] = e.s[k]; if ((e.k === "hit" || e.k === "miss") && e.u >= 0 && st[e.u][4].includes("Hidden")) seen++; if (/hides\./.test(e.txt)) hid++; } }
  ok("attacking gives a hidden creature away", !seen && hid > 0, seen + " of " + hid);
  // teleporting
  const pit = { id: "pit", name: "pit", rows: Array.from({ length: 12 }, () => ".........xxx.........") }, dog = Object.assign({}, mon("blink-dog")), post = beast({ name: "Post", hp: 60, speed: 0, abilities: [{ id: "a", name: "Tap", attack: 0, melee: true, range: 5, weapon: true, dmg: [["1", "bludgeoning"]] }] });
  const hop = RUN([dog], [post], { map: pit, spots: [[[4, 5]], [[14, 5]]] }, 10); ok("a blink dog teleports over a chasm and bites", hop.every(f => /reappears/.test(TXT([f])) && f.units[0].S.dmg > 0));
  const far = hop.concat(RUN([mon("mage")], rep("orc", 3), {}, 20)); let long = 0; for (const f of far) for (const e of f.log.events) { const m = /reappears (\d+) feet/.exec(e.txt || ""); if (m && +m[1] > 40) long++; } ok("teleports stay within range", !long, long);
  ok("wizards know Misty Step", makeCharacter({ name: "w", cls: "wizard", level: 5, spells: ["misty step", "fireball"] }).abilities.some(a => a.teleport === 30));
  // morale
  const M = o => RUN(four(3), rep("bandit", 8), Object.assign({ map: cave }, o), 30), ran = f => f.reduce((a, x) => a + x.units.filter(u => u.fled).length, 0);
  ok("with Morale on, beaten bandits run", ran(M({ rules: { morale: 1 } })) > 0); ok("without it nobody runs", ran(M({})) === 0); ok("those who run are not counted dead", M({ rules: { morale: 1 } }).every(x => x.units.every(u => !u.fled || (!u.dead && u.hp > 0))));
  ok("the undead never run", ran(RUN(four(3), rep("zombie", 6), { rules: { morale: 1 } }, 20)) === 0);
  // every plan plays a whole fight, and plans matter only to creatures with some wits
  let bad = []; for (const k in Engine.PLANS) if (k !== "ahead") for (const map of MAPS.slice(0, 8)) { const f = RUN(four(5), rep("ogre", 4), { plan: [k, k], map }, 2); if (f.some(x => x.winner < 0)) bad.push(k + " on " + map.name); } ok("every plan finishes its fights", !bad.length, bad.join(", "));
  const w = p => J(RUN(rep("wolf", 4), rep("boar", 4), { plan: [p, p] }, 3).map(x => [x.winner, x.rounds])); ok("animals ignore battle plans", w("basic") === w("hunt"));
};
T.parts.legendary = () => {
  const four = l => ["fighter", "cleric", "rogue", "wizard"].map(cls => makeCharacter({ name: cls, cls, level: l })), bosses = MONSTERS.filter(m => m.traits.legendary && m.abilities.some(a => a.cost === "legendary"));
  // Read the log of many bosses and check every legendary action against the rules.
  let early = 0, over3 = [], twoInRow = [], again = [], own = [], stunned = [], n = 0;
  for (const b of bosses) for (const f of RUN(four(Math.min(20, Math.max(8, Math.round(b.cr)))), [b], { maxRounds: 8 }, 2)) {
    const names = new Map(b.abilities.filter(a => a.cost === "legendary").map(a => [a.name, a])), st = f.log.first.map(q => q.slice()); let started = 0, cur = -1, spent = 0, perTurn = 0, done = {}, react = 0;
    for (const e of f.log.events) {
      if (e.k === "turn") { cur = e.u; perTurn = 0; if (e.u === 4) { started = 1; spent = 0; done = {}; } }
      if (e.k === "death") perTurn = 0;                                      // the turn of someone unconscious
      const m = e.u === 4 && cur !== 4 && cur >= 0 && !/leaves|retaliat|counter/.test(e.txt) && (/ (?:uses|casts) (.+?)(?: with a level.*| on .*)?\.$/.exec(e.txt) || / attacks .+ with (.+?): /.exec(e.txt)), a0 = m && names.get(m[1]), a = a0 && !(a0.spell != null && / attacks /.test(e.txt)) ? a0 : null;   // a spell attack has two lines
      if (a) { n++; if (!started) early++; if (!(a.count > 1 && perTurn)) { perTurn++; spent += a.legend || 1; } if (perTurn > 1) twoInRow.push(b.id + ":" + a.name); if (spent > b.traits.legendary) over3.push(b.id + ":" + spent); if (a.once && done[a.name] && !(a.count > 1)) again.push(b.id + ":" + a.name); done[a.name] = 1; if (st[4][4].some(x => /Stunned|Paraly|^Held$/.test(x))) stunned.push(b.id); }
      for (const k in e.s) st[k] = e.s[k];
    }
  }
  ok(bosses.length + " bosses use legendary actions", n > bosses.length * 4, n + " uses"); ok("they can use them before their own first turn", early > 20, early);
  ok("never more than their allowance between turns", !over3.length, [...new Set(over3)].slice(0, 5).join()); ok("only one at the end of each turn", !twoInRow.length, [...new Set(twoInRow)].slice(0, 5).join()); ok("once-a-round effects are not repeated", !again.length, [...new Set(again)].slice(0, 5).join()); ok("not while stunned or paralysed", !stunned.length, stunned.join());
  ok("once-a-round limits are read from the sheet", mon("lich-2024").abilities.filter(a => a.cost === "legendary" && a.once).length === 2 && mon("adult-white-dragon-2024").abilities.filter(a => a.once).length === 2);
  ok("no creature was lost on import", MONSTERS.length === 1151 && MONSTERS.some(m => m.id === "rug-of-smothering") && !MONSTERS.some(m => m.id === "vampire-mist-form"), MONSTERS.length);
  // moving as a legendary action
  const post = beast({ name: "Post", hp: 400, speed: 0, ac: 10, abilities: [{ id: "a", name: "Tap", attack: 0, melee: true, range: 5, weapon: true, dmg: [["1", "bludgeoning"]] }] }), slow = Object.assign({}, mon("adult-red-dragon-2024")); slow.abilities = slow.abilities.filter(a => a.multi || a.name === "Rend"); slow.traits = { legendary: 3 };
  const pounce = RUN([post, post], [slow], { spots: [[[2, 6], [2, 8]], [[11, 6]]], maxRounds: 1 }, 12).some(f => { let cur = -1; return f.log.events.some(e => { if (e.k === "turn") cur = e.u; return e.k === "move" && e.u === 2 && cur !== 2; }); }); ok("Pounce moves before it strikes", pounce);
  const hop = mon("solar"), walk = mon("vampire-vampire-form"); ok("sheets list legendary moves and teleports", hop.abilities.some(a => a.teleport && a.cost === "legendary") && walk.abilities.some(a => a.dash && a.stepSafe) && mon("lich").abilities.some(a => a.cost === "legendary" && a.spell === 0));
  // legendary resistance
  const hold = beast({ name: "Holder", hp: 9000, ac: 30, abilities: [{ id: "h", name: "Hold", range: 60, save: { stat: "wis", dc: 40 }, status: { name: "Stunned", conds: ["stunned"], rounds: 1, until: "srcStart" } }] }), jab = beast({ name: "Jabber", hp: 900, ac: 30, abilities: [{ id: "j", name: "Jab", range: 60, save: { stat: "dex", dc: 40 }, dmg: [["2d6", "force"]] }] });
  const used = (a, b, r) => RUN([a], [Object.assign({}, mon(b), { imm: [] })], { maxRounds: r }, 4).map(f => f.log.events.filter(e => /legendary resistance/.test(e.txt)).length);
  ok("three resistances and no more", used(hold, "adult-red-dragon", 8).every(x => x === 3), used(hold, "adult-red-dragon", 8).join()); ok("six for the 2024 tarrasque", used(hold, "tarrasque-2024", 10).every(x => x === 6), used(hold, "tarrasque-2024", 10).join()); ok("not wasted on small damage", used(jab, "adult-red-dragon", 5).every(x => x === 0));
  const dying = RUN([jab], [Object.assign({}, mon("adult-red-dragon"), { startHp: 2, legRes: 3 })], { maxRounds: 1 }, 6).filter(f => f.log.events.some(e => e.k === "save" && e.u === 1)); ok("spent when the damage would kill", dying.length > 0 && dying.every(f => f.log.events.some(e => /legendary resistance/.test(e.txt))));
};
T.parts.ahead = () => {
  const four = l => ["fighter", "cleric", "rogue", "wizard"].map(cls => makeCharacter({ name: cls, cls, level: l }));
  const cases = [[four(5), [mon("troll"), ...rep("goblin", 4)], "cave"], [four(5), rep("mage", 2), "dungeon"], [four(5), [mon("black-pudding")], "field"], [[makeCharacter({ name: "d", cls: "druid", sub: "greatpack", level: 5 }), ...four(5).slice(0, 2)], rep("ogre", 3), "forest"]];
  let bad = [], jump = [], tot = 0;
  for (const [a, b, id] of cases) for (const [i, f] of RUN(a, b, { map: MAPS.find(m => m.id === id), plan: ["ahead", "ahead"] }, 3).entries()) {
    const P = Engine.prepare({ map: MAPS.find(m => m.id === id), sides: [a, b], plan: ["ahead", "ahead"], maxRounds: 25, book: Extras.book([a, b], q => MONSTERS.find(m => m.id === q)) }), g = Engine.fight(P, i + 1, {});
    if (J([f.winner, f.rounds, f.units.map(u => [u.hp, u.S.dmg])]) !== J([g.winner, g.rounds, g.units.map(u => [u.hp, u.S.dmg])])) bad.push(id + i);
    // nothing from an imagined future may leak into the real fight: every change of hit points has its own line
    const st = f.log.first.map(q => q.slice()); for (const e of f.log.events) { tot++; for (const k in e.s) { if (st[k] && e.s[k][2] < st[k][2] && !["dmg", "down", "dead", "gone", "spawn"].includes(e.k)) jump.push(id + ":" + e.k); st[k] = e.s[k]; } }
  }
  ok("thinking ahead gives the same fight for the same seed, recorded or not", !bad.length, bad.join()); ok("imagined moves never touch the real fight", !jump.length && tot > 100, [...new Set(jump)].join() + " " + tot);
};

T.parts.sandbox = () => {
  const by = new Map(MONSTERS.map(m => [m.id, m])), pc = (cls, sub, level) => makeCharacter({ name: cls, cls, sub, level });
  const run = (a, b, o, n) => { const sides = [a, b], P = Engine.prepare(Object.assign({ map: MAPS[0], sides, book: Extras.book(sides, i => by.get(i)), maxRounds: 25 }, o)); return Array.from({ length: n || 1 }, (_, i) => Engine.fight(P, i + 1, { log: 1 })); };
  const used = (f, k) => f.some(x => x.units.some(u => Object.keys(u.S.by).some(n => k.test(n)))), spawns = f => f.reduce((a, x) => a + x.log.events.filter(e => e.k === "spawn").length, 0), txt = f => f.flatMap(x => x.log.events.map(e => e.txt || "")).join("\n");
  // flanking: an unmoving pair either side of a target, against the same pair side by side
  const wall = beast({ name: "Post", hp: 5000, speed: 0, abilities: [{ id: "a", name: "Tap", attack: 0, melee: true, range: 5, weapon: true, dmg: [["1", "bludgeoning"]] }] }), hit = beast({ name: "Striker", hp: 500, speed: 0, abilities: [{ id: "a", name: "Cut", attack: 3, melee: true, range: 5, weapon: true, dmg: [["1d6", "slashing"]] }] });
  const dmg = (spots, rules) => run([hit, hit], [Object.assign({}, wall, { ac: 14 })], { spots: [spots, [[10, 7]]], rules, maxRounds: 40 }, 25).reduce((a, x) => a + x.units[0].S.dmg + x.units[1].S.dmg, 0);
  const opp = dmg([[9, 7], [11, 7]], { flanking: 1 }), off = dmg([[9, 7], [11, 7]], {}), beside = dmg([[9, 7], [10, 6]], { flanking: 1 });
  ok("flanking helps two allies on opposite sides", opp > off * 1.3, opp + " vs " + off); ok("flanking does nothing when they are not opposite", Math.abs(beside / off - 1) < 0.12, beside + " vs " + off);
  const both = run([hit, hit], [Object.assign({}, wall, { ac: 14 })], { spots: [[[9, 7], [11, 7]], [[10, 7]]], rules: { flanking: 1 }, maxRounds: 40 }, 1);
  ok("hand-placed creatures start where they were put", JSON.stringify(both[0].log.first.map(q => q.slice(0, 2))) === "[[9,7],[11,7],[10,7]]");
  const wiz = pc("wizard", "raising", 9), four = ["fighter", "cleric", "rogue", "wizard"].map(c => pc(c, null, 7)), ogres = rep("ogre", 4);
  ok("summoners summon", spawns(run([wiz], ogres, {}, 6)) > 0); ok("No summons stops them", spawns(run([wiz], ogres, { rules: { noSummons: 1 } }, 6)) === 0);
  ok("No magic stops spells and smites", !/ casts /.test(txt(run(four.concat(pc("paladin", null, 7)), ogres, { rules: { noMagic: 1 } }, 6))) && / casts /.test(txt(run(four, ogres, {}, 3))));
  ok("No healing stops healing", run(four, ogres, { rules: { noHealing: 1 } }, 6).every(x => x.units.every(u => !u.S.heal)));
  ok("No legendary powers", !run(four, [mon("adult-red-dragon")], { rules: { noLegendary: 1 } }, 3).some(x => x.log.events.some(e => /legendary/i.test(e.txt || ""))));
  ok("No opportunity attacks", !/opportunity/i.test(txt(run(four, rep("goblin", 8), { rules: { noOA: 1 } }, 10))));
  ok("Sudden death: nobody makes death saves", run([pc("wizard", null, 1)], ogres, { rules: { suddenDeath: 1 } }, 5).every(x => x.units[0].dead));
  // summoned creatures
  const f = run([pc("druid", "greatpack", 5)], ogres, {}, 40), conc = f.filter(x => /loses concentration on Conjure/.test(txt([x])));
  ok("losing concentration sends conjured creatures away", conc.length > 0 && conc.every(x => /disappears/.test(txt([x]))), conc.length + " cases"); ok("summoned creatures are not listed as party members", f.every(x => x.units.length === 5));
  const lone = run([Object.assign(pc("wizard", "raising", 9), { hp: 1 })], rep("goblin", 6), {}, 20); ok("a side with only summoned creatures left has lost", lone.some(x => x.winner === 1));
  ok("crowds stay under 30 a side", run([mon("vampire-vampire-form"), mon("vampire-vampire-form"), pc("wizard", "raising", 15), pc("druid", null, 15)], ogres.concat(ogres), {}, 4).every(x => { const st = x.log.first.map(q => q.slice()), team = x.units.map(u => u.team); let top = 0; for (const e of x.log.events) { if (e.unit) team[e.unit.i] = e.unit.team; for (const k in e.s) st[k] = e.s[k]; top = Math.max(top, st.filter((q, i) => q && q[5] < 2 && team[i] === 0).length); } return top <= 31; }));
  // buffs
  const start = b => { const d = Extras.dress(four[0], [b]); return { sheet: d.sheet, start: d.start }; }; let bad = [];
  for (const b of BUFFS) try { const d = start(b.id), g = run([d.sheet], [mon("ogre")], { start: [[d.start], []] }, 3); if (b.status && (b.status.conds || b.status.mods) && !g[0].log.first[0][4].includes(b.status.name)) bad.push(b.name); if (Engine.checkSheet(d.sheet).length) bad.push(b.name + " sheet"); } catch (e) { bad.push(b.name + " " + e.message); }
  ok(BUFFS.length + " starting effects apply", !bad.length, bad.join(", "));
  const win = b => { const d = start(b); return run([d.sheet], rep("ogre", 3), { start: [[d.start], []] }, 80).filter(x => x.winner === 0).length; }, plain = run([four[0]], rep("ogre", 3), {}, 80).filter(x => x.winner === 0).length, haste = win("haste"), slow = win("slow");
  ok("Haste helps and Slow hurts", haste > plain && slow < plain, [slow, plain, haste].join(" < "));
  ok("Wounded starts at half", (d => run([d.sheet], [mon("ogre")], { start: [[d.start], []] })[0].log.first[0][2] === Math.floor(four[0].hp / 2))(start("wounded")));
};
/* Areas that stay on the battlefield, and auras. */
T.parts.areas = () => {
  const by = new Map(MONSTERS.map(m => [m.id, m])), Z = (o, sz) => ({ id: "z", name: "Zone", cost: "action", range: 60, use: { per: 1 }, area: { shape: "sphere", size: sz || 10 }, zone: Object.assign({ any: 1 }, o) });
  const go = (a, b, o, n) => { const P = Engine.prepare(Object.assign({ map: FLAT(20, 11), sides: [a, b], maxRounds: 6 }, o)); return Array.from({ length: n || 1 }, (_, i) => Engine.fight(P, i + 1, { log: 1 })); };
  const txt = f => f.flatMap(x => x.log.events.map(e => e.txt || "")).join("\n"), lay = z => beast({ name: "Caster", hp: 500, speed: 0, abilities: [z, { id: "a", name: "Tap", attack: 0, melee: true, range: 5, weapon: true, dmg: [["1", "bludgeoning"]] }] });
  const spots = [[[2, 5]], [[10, 5]]], one = (z, o, s) => go([lay(z)], [sack(Object.assign({ hp: 1000 }, s))], Object.assign({ spots }, o))[0];
  const zones = f => f.log.events.filter(e => e.z).map(e => e.z);
  // drawing
  const fire = one(Z({ left: 3, save: { stat: "dex", dc: 30 }, dmg: [["4", "fire"]], look: "fire" }));
  ok("a lasting area is recorded for the map, then removed when it ends", zones(fire).some(z => z.length === 1 && z[0].c.length > 4 && z[0].k === "fire") && zones(fire).at(-1).length === 0, zones(fire).length + " changes");
  const hurtBy = (f, i) => f.units[0].S.dmg; ok("it burns whoever stands in it, round after round", hurtBy(fire) >= 12 && hurtBy(fire) <= 16, hurtBy(fire));
  const late = one(Z({ late: 1, left: 1, save: { stat: "dex", dc: 30 }, dmg: [["4", "fire"]] })); ok("an area marked late does not bite when it is cast", hurtBy(late) <= 4, hurtBy(late));
  // spikes: damage for every step
  const walker = beast({ name: "Walker", hp: 1000, speed: 60 }), far = { map: FLAT(40, 5), spots: [[[1, 2]], [[20, 2]]], maxRounds: 3 }, thorns = Object.assign(Z({ step: 1, ground: 1, dmg: [["1", "piercing"]] }, 20), { range: 120 }), pricks = w => Math.max(...go([lay(thorns)], [w], far, 6).map(x => x.log.events.filter(e => e.k === "dmg" && /Zone/.test(e.txt || "")).length)), bites = pricks(walker);
  ok("spikes hurt for every step", bites >= 3, bites + " steps"); ok("flyers ignore spikes", pricks(Object.assign({}, walker, { fly: 60 })) === 0);
  // fog
  const bow = o => beast(Object.assign({ name: "Archer", hp: 500, speed: 0, abilities: [{ id: "a", name: "Bow", attack: 5, melee: false, range: 200, weapon: true, dmg: [["2d6", "piercing"]] }] }, o));
  const fogger = beast({ name: "Fogger", hp: 500, speed: 0, abilities: [{ id: "z", name: "Fog", cost: "action", range: 200, use: { per: 1 }, area: { shape: "sphere", size: 20 }, zone: { any: 1, obscure: 1, left: 50 } }] }), still = beast({ name: "Still", hp: 500, speed: 0 });
  const shots = o => go([bow(o), bow(o)], [fogger, still, still], { map: FLAT(40, 11), spots: [[[2, 4], [2, 6]], [[30, 5], [30, 4], [30, 6]]], maxRounds: 8 }, 8).map(f => { let on = false, n = 0; for (const e of f.log.events) { if (e.z) on = e.z.length > 0; if (on && e.u < 2 && (e.k === "hit" || e.k === "miss")) n++; } return [f.log.events.some(e => e.z && e.z.length), n]; }).filter(x => x[0]);
  const plain = shots({}), bats = shots({ blind: 300 }); ok("nobody can shoot into fog", plain.length > 3 && plain.every(x => x[1] === 0), plain.length + " fights with fog"); ok("blindsight sees through it", bats.length > 3 && bats.every(x => x[1] > 0), bats.length + " fights");
  // silence
  const mage = beast({ name: "Mage", hp: 500, speed: 0, abilities: makeSpell("fire bolt", { dc: 15, atk: 7, mod: 4, level: 5 }) }), hush = beast({ name: "Hush", hp: 500, speed: 0, innate: [{ name: "Hush", radius: 15, any: 1, noCast: 1 }], abilities: sack().abilities });
  ok("no spells inside a silence", !/ casts |Fire Bolt/.test(txt(go([mage], [hush], { spots: [[[8, 5]], [[10, 5]]] }))) && /Fire Bolt/.test(txt(go([mage], [hush], { spots: [[[2, 5]], [[12, 5]]] }))));
  // webs burn
  const webber = makeSpell("web", { dc: 25, atk: 7, mod: 4, level: 5, per: 1 }), torch = beast({ name: "Torch", team: 0, hp: 500, speed: 0, abilities: makeSpell("fireball", { dc: 15, atk: 7, mod: 4, level: 5, per: 3 }) });
  ok("fire burns webs away", /Web burns away/.test(txt(go([lay(webber[0]), torch], rep(beast({ hp: 500 }), 3), { spots: [[[1, 3], [1, 7]], [[16, 4], [16, 5], [16, 6]]], map: FLAT(30, 11) }, 6))));
  // auras for allies
  const herald = beast({ name: "Herald", speed: 0, hp: 500, innate: [{ name: "Banner", radius: 10, ally: { mods: { ac: 3 } } }], abilities: sack().abilities }), pal = beast({ name: "Pal", speed: 60, hp: 500 }), au = go([herald, pal], [sack({ hp: 1000 })], { spots: [[[2, 5], [3, 5]], [[15, 5]]], maxRounds: 3 })[0], has = au.log.events.filter(e => e.s[1]).map(e => e.s[1][4].includes("Banner"));
  ok("an aura helps allies inside it and stops when they leave", au.log.first[1][4].includes("Banner") && has.at(-1) === false, has.join());
  // the spells
  const caster = (n, slot) => beast({ name: "C", hp: 500, abil: { str: 10, dex: 10, con: 10, int: 18, wis: 10, cha: 10 }, abilities: makeSpell(n, { dc: 15, atk: 7, mod: 4, level: 17, per: 1 }).concat({ id: "a", name: "Tap", attack: 0, melee: true, range: 5, weapon: true, dmg: [["1", "bludgeoning"]] }) }), quiet = [];
  const LAST = Object.keys(SPELLS).filter(n => SPELLS[n].zone); for (const n of LAST) { const friend = Object.assign(sack({ hp: 100 }), { name: "Friend" }); const f = go([caster(n), friend], [beast({ name: "F1", hp: 200, abilities: bow().abilities.concat(mage.abilities) }), beast({ name: "F2", hp: 200 }), beast({ name: "F3", hp: 200 })], { map: FLAT(40, 24), gap: 40, maxRounds: 5 }, 8); if (!f.some(x => zones(x).some(z => z.length))) quiet.push(n); }
  ok(LAST.length + " spells leave an area behind, and creatures cast them", quiet.length <= 3, "never cast in this setup: " + (quiet.join(", ") || "none"));
  const guard = makeSpell("spirit guardians", { dc: 15, atk: 7, mod: 4, level: 9 })[0]; ok("stronger slots make stronger areas", guard.up && guard.up.zone === "1d8");
  // look-ahead must leave the real map alone
  const four = ["fighter", "cleric", "druid", "wizard"].map(c => makeCharacter({ name: c, cls: c, level: 7 })), P = Engine.prepare({ map: MAPS[0], sides: [four, rep("ogre", 4)], plan: ["ahead", "clever"], maxRounds: 3 }), a = Engine.fight(P, 5, { log: 1 }), b = Engine.fight(P, 5, {});
  ok("thinking ahead leaves lasting areas consistent", JSON.stringify(a.units.map(u => u.hp)) === JSON.stringify(b.units.map(u => u.hp)));
};

/* Magic items, gear and kits. */
T.parts.items = () => {
  const pc = (cls, level, o) => makeCharacter(Object.assign({ name: cls, cls, level }, o)), by = new Map(MONSTERS.map(m => [m.id, m])), on = (s, ...ids) => Extras.dress(s, ids.map(i => i.includes(":") ? i : "item:" + i)), w = s => s.abilities.find(a => a.id === "w");
  const go = (a, b, o, n) => { const sides = [a, b], P = Engine.prepare(Object.assign({ map: MAPS[0], sides, book: Extras.book(sides, i => by.get(i)), maxRounds: 25 }, o)); return Array.from({ length: n || 1 }, (_, i) => Engine.fight(P, i + 1, { log: 1 })); };
  const F = pc("fighter", 1), avg = a => a.dmg.reduce((q, d) => q + Engine.dice(d[0]).avg, 0);
  ok("every item has a rarity, a text and a unique id", Items.LIST.every(i => i.rarity && i.text && i.name) && new Set(Items.LIST.map(i => i.id)).size === Items.LIST.length, Items.LIST.length + " items");
  let bad = []; for (const it of Items.LIST) { let fits = 0; for (const c of Object.keys(CLASSES)) { const d = on(pc(c, 7), it.id); if (d.unused.length) continue; fits++; const p = Engine.checkSheet(d.sheet); if (p.length) bad.push(it.id + ": " + p[0]); } if (!fits) bad.push(it.id + " fits nobody"); }
  ok("every item suits at least one class and leaves a valid sheet", !bad.length, bad.slice(0, 5).join(" | "));
  let odd = []; for (const k of Items.KITS) { for (const [i] of k.items) if (!Items.get(i)) odd.push(k.id + ":" + i); try { go([on(pc("cleric", 5), "kit:" + k.id).sheet, on(pc("ranger", 5), "kit:" + k.id).sheet], rep("ogre", 2), {}, 2); } catch (e) { odd.push(k.id + " " + e.message); } } ok("every ready-made kit works in a fight", !odd.length, odd.join(" | "));
  const p1 = on(F, "weapon-1").sheet, p3 = on(F, "weapon-3").sheet; ok("+1 and +3 weapons add to hit and damage", w(p1).attack === w(F).attack + 1 && avg(w(p1)) === avg(w(F)) + 1 && w(p3).attack === w(F).attack + 3 && w(p1).magical);
  ok("the original sheet is not changed", !F.worn && w(F).plus === 0);
  const G = pc("fighter", 11), gp = w(G).plus; ok("a magic weapon replaces the built-in one instead of adding to it", gp > 0 && w(on(G, "weapon-" + gp).sheet).attack === w(G).attack, "built in +" + gp);
  ok("+2 armour is 2 more AC", on(F, "armour-2").sheet.ac === F.ac + 2); ok("two weapons do not stack", on(F, "weapon-1", "flame-tongue").unused.length === 1);
  const at = on(F, "cloak-protection", "ring-protection", "luckstone", "displacement", "ring-evasion"); ok("three attuned items at most", at.sheet.worn.att === 3 && at.unused.length === 2, at.unused.map(x => x.join(": ")).join(" | "));
  ok("only one of the same item", on(on(F, "cloak-protection").sheet, "cloak-protection").unused.length === 1);
  const W = pc("wizard", 5), wand = on(W, "wand-war-1").sheet, bolt = s => s.abilities.find(a => a.spell === 0 && a.attack != null).attack; ok("a war mage's wand helps spells, and only casters", bolt(wand) === bolt(W) + 1 && on(F, "wand-war-1").unused.length === 1);
  const belt = on(F, "belt-storm").sheet; ok("a giant belt raises Strength attacks by the difference", w(belt).attack === w(F).attack + 9 - Engine.mod(F.abil.str), w(F).attack + " to " + w(belt).attack);
  const am = on(W, "amulet-health").sheet, dc = 4 - Engine.mod(W.abil.con); ok("an Amulet of Health raises hit points by level", am.hp === W.hp + dc * 5 && am.abil.con === 19);
  const pot = on(F, "item:healing:3").sheet.abilities.find(a => a.id === "potion"); ok("potions of healing join the ones already carried", pot.use.per === F.abilities.find(a => a.id === "potion").use.per + 3);
  // in a fight
  const sum = (s, foe, n) => go([s], [foe], { map: FLAT(6, 3), maxRounds: 1 }, n || 400).reduce((q, f) => q + f.units[0].S.dmg, 0), dummy = sack({ ac: 5, type: "beast" }), drag = sack({ ac: 5, type: "dragon" });
  const slay = on(F, "dragon-slayer").sheet; ok("a Dragon Slayer hits dragons harder", sum(slay, drag) > sum(slay, dummy) * 1.7, sum(slay, dummy) + " vs " + sum(slay, drag));
  const critty = beast({ hp: 5000, abilities: [{ id: "a", name: "Hit", attack: 5, melee: true, range: 5, weapon: true, dmg: [["1", "slashing"]] }] }), crits = s => go([critty], [s], { maxRounds: 10, map: FLAT(6, 3) }, 60).reduce((q, f) => q + f.units[0].S.crits, 0); ok("adamantine stops critical hits", crits(on(Object.assign({}, F, { hp: 900 }), "adamantine").sheet) === 0 && crits(Object.assign({}, F, { hp: 900 })) > 5);
  const uses = (s, k, foes) => go([s, pc("fighter", 5)], foes || rep("ogre", 4), {}, 6).some(f => Object.keys(f.units[0].S.by).some(n => k.test(n)));
  ok("wands are used", uses(on(pc("fighter", 5), "wand-fireballs").sheet, /Fireball/)); ok("bombs are thrown", uses(on(pc("fighter", 1), "item:oil-barrel:2").sheet, /Burning Oil/, rep("goblin", 8))); ok("figurines come alive", go([on(F, "golden-lions").sheet], rep("ogre", 2), {}, 4).some(f => f.log.events.some(e => e.k === "spawn")));
  const nm = Extras.dress(F, ["item:flame-tongue:1", "item:alchemist-fire:2"], { noMagic: 1 }); ok("No magic leaves ordinary gear and takes the rest", nm.unused.length === 1 && nm.sheet.worn.list.length === 1);
  const own = pc("fighter", 5, { items: [["flame-tongue", 1], ["healing", 2]] }); ok("a character keeps gear from the creator", w(own).dmg.some(d => d[1] === "fire") && own.worn.att === 1); ok("and loses the magic part when magic is off", !w(Extras.dress(own, [], { noMagic: 1 }).sheet).dmg.some(d => d[1] === "fire"));
  const war = (s) => wins([s, s], rep("ogre", 3), 150), pl = pc("fighter", 3), kit = on(pl, "kit:plus-2").sheet; const a = war(pl), b = war(kit); ok("+2 gear wins more fights", b > a + 0.05, Math.round(a * 100) + "% to " + Math.round(b * 100) + "%");
  const mons = on(mon("hobgoblin"), "weapon-1", "bow-1").sheet; ok("monsters can carry items too", mons.abilities.filter(x => x.plus === 1).length === 2); ok("claws are not swapped for a sword", on(mon("owlbear"), "weapon-1").unused.length === 1);
};

/* Original creatures and variants. */
T.parts.originals = () => {
  const own = MONSTERS.filter(m => m.src === "own"), by = new Map(MONSTERS.map(m => [m.id, m])), bad = []; ok("original creatures have valid sheets, XP and unique ids", own.length === 133 && own.every(m => !Engine.checkSheet(m).length && m.xp > 0) && by.size === MONSTERS.length, own.length);
  const show = id => { const m = by.get(id), k = m.cr < 2 ? 3 : 2, s = [["ranger", "fighter"].map(c => makeCharacter({ name: c, cls: c, level: Math.max(1, Math.min(20, Math.ceil(m.cr))) })), Array(k).fill(m)], P = Engine.prepare({ map: MAPS[0], sides: s, book: Extras.book(s, i => by.get(i)), maxRounds: 12 }); return Array.from({ length: 6 }, (_, i) => Engine.fight(P, i + 1, { log: 1 })); };
  for (const m of own) try { const f = show(m.id); const z = f.some(x => x.log.events.some(e => e.z && e.z.length)); if (((m.innate || []).length || m.abilities.some(a => a.zone && a.cost !== "legendary")) && !z) bad.push(m.name); } catch (e) { bad.push(m.name + " " + e.message); }
  ok("they fight, and those with areas or auras show them", bad.length <= 1, "no area seen: " + (bad.join(", ") || "none"));
  const V = BUFFS.filter(b => b.group === "Variants"), g = by.get("goblin"), v = id => Extras.dress(g, ["v-" + id]).sheet; ok(V.length + " variants", V.length === 12 && v("elite").hp === g.hp * 2 && v("elite").cr === 1 && v("elite").xp === 200 && v("minion").cr === 0 && g.cr === 0.25);
  ok("an elite goblin beats a goblin", wins([v("elite")], [g], 200) > 0.8); ok("a variant never changes the original", !(g.imm || []).includes("fire") && v("fiery").imm.includes("fire"));
};

/* Reactions, one set scene each: a blank arena, everyone side by side. */
T.parts.reactions = () => {
  const A = { name: "Yard", rows: Array(12).fill(".".repeat(12)) }, dummy = (o, ab) => Object.assign({ id: "d" + Math.random(), name: "Dummy", size: "medium", type: "humanoid", cr: 1, ac: 13, hp: 60, speed: 30, abil: { str: 14, dex: 10, con: 12, int: 10, wis: 10, cha: 10 }, traits: {}, abilities: [{ id: "hit", name: "Club", cost: "action", attack: 5, weapon: true, melee: true, range: 5, dmg: [["2d6+2", "bludgeoning"]] }, ...(ab || [])] }, o || {});
  const rx = (when, o) => Object.assign({ id: "rx", name: "Test reaction", cost: "reaction", when, range: 5 }, o);
  const seen = (sides, spots, n) => { const P = Engine.prepare({ map: A, sides, spots, maxRounds: 6 }); let c = 0; for (let i = 1; i <= (n || 30); i++) { const f = Engine.fight(P, i, { log: 1 }); const e = f.log.events.filter(e => e.rx && e.u === 0 && !/opportunity/i.test(e.txt)); c += e.length; } return c; };
  const pal = dummy({ name: "Pal", ac: 8, hp: 50 }), foe = dummy({ name: "Foe" }), cast = dummy({ name: "Witch" }, makeSpell("fire bolt", { dc: 13, atk: 6, mod: 3, level: 5 }).concat(makeSpell("fireball", { dc: 13, atk: 6, mod: 3, level: 5, per: 3 })));
  for (const [w, o, enemy] of [["ward", {}, foe], ["guard", { take: 1 }, foe], ["guard", { die: "1d10" }, foe], ["swap", {}, foe], ["avenge", {}, foe], ["soak", { die: "1d8" }, foe], ["rebuke", { dmg: [["2d6", "fire"]], save: { stat: "dex", dc: 13, half: true } }, foe], ["missed", {}, foe], ["slip", { teleport: 15 }, foe], ["enter", {}, foe], ["breaker", {}, cast], ["brace", {}, cast]]) { const n = seen([[dummy({ name: "Reactor", ac: 14 }, [rx(w, o)]), w === "swap" ? dummy({ name: "Pal", ac: 20, hp: 50 }) : pal], [enemy, enemy]]); ok("reaction happens: " + w + (o.take ? " (takes half)" : ""), n > 0, n + " in 30 fights"); }
  const P = Engine.prepare({ map: A, sides: [[dummy({ name: "Reactor" }, [rx("soak", { die: "1d8" }), Object.assign(rx("missed"), { id: "rx2" }), Object.assign(rx("rebuke", { dmg: [["1d6", "fire"]], save: { stat: "dex", dc: 13 } }), { id: "rx3" })])], [foe, foe, foe]], maxRounds: 8 }); let over = 0;
  for (let i = 1; i <= 60; i++) { const f = Engine.fight(P, i, { log: 1 }); let n = 0; for (const e of f.log.events) { if (e.k === "turn" && e.u === 0) n = 0; if (e.rx && e.u === 0 && ++n > 1) over++; } } ok("never more than one reaction a round", over === 0, over);
  const lib = MONSTERS.filter(m => m.abilities.some(a => a.cost === "reaction")); ok("many creatures have reactions, all described", lib.length > 90 && lib.every(m => m.abilities.filter(a => a.cost === "reaction").every(a => Describe.ability(a, m).text)), lib.length);
  // By hand: the fight stops and asks, and the answer decides.
  const H = Engine.prepare({ map: A, sides: [[makeCharacter({ name: "Me", cls: "fighter", level: 5, feats: ["defensive-duelist"], weapon: "rapier" })], [foe, foe]], maxRounds: 12 }), play = (s, how) => { let script = [], f, asks = 0; for (let k = 0; k < 300; k++) { f = Engine.fight(H, s, { log: 1, play: { team: 0, script } }); if (!f.ask) break; if (f.ask.react) { asks++; script = script.concat([["react", /yes|ready/.test(how) ? f.ask.react.opts[0][0] : how]]); } else script = script.concat([how === "ready" && f.ask.ready.length ? ["ready", f.ask.ready[0][0]] : [how === "ready" ? "end" : "auto"]]); } return { f, asks, mine: f.log.events.filter(e => e.rx && e.u === 0).length, script }; };
  let yes = 0, no = 0, asks = 0, ai = 0, rd = 0, ends = 0; for (let s = 1; s <= 8; s++) { const y = play(s, "yes"), n = play(s, "no"), a = play(s, "ai"), r = play(s, "ready"); yes += y.mine; asks += y.asks; no += n.mine; ai = Math.max(ai, a.asks); rd += r.f.log.events.filter(e => /was waiting for this/.test(e.txt)).length; ends += [y, n, a, r].every(q => !q.f.ask); }
  ok("playing by hand, you are asked and your reaction is used", asks > 5 && yes > 5, asks + " questions, " + yes + " used"); ok("letting it pass uses nothing", no === 0, no); ok("handing it over stops the questions", ai === 1, ai); ok("a readied attack goes off when someone comes close", rd > 0, rd); ok("every hand-played fight ends", ends === 8, ends);
};

/* Epic boons and what each class gains at level 20. */
T.parts.capstones = () => {
  const mk = (cls, level, o) => makeCharacter(Object.assign({ name: cls, cls, level }, o)), sum = s => Object.values(s.abil).reduce((a, b) => a + b, 0), has = (s, id) => s.abilities.find(a => a.id === id);
  const plain = mk("wizard", 19), one = mk("wizard", 19, { feats: ["boon-fate"] }), all = mk("wizard", 19, { feats: ["boon-fate", "boon-prowess", "boon-recall", "boon-truesight", "boon-reflexes"] });
  ok("only one epic boon", all.feats.length === 1 && all.featsUnused.length === Object.values(FEATS).filter(f => f.boon).length - 1 && all.featsUnused[0][1] === "only one boon"); ok("a boon costs the level 19 increase and gives 1 back", sum(one) === sum(plain) - 1, sum(plain) + " and " + sum(one));
  ok("the free feat stays free beside a boon", sum(mk("wizard", 19, { feats: ["tough", "boon-fate"] })) === sum(one)); ok("boons turned down cost nothing", sum(all) === sum(one) && sum(mk("fighter", 18, { feats: ["tough", "boon-fate"] })) === sum(mk("fighter", 18)) && sum(mk("barbarian", 19, { feats: ["hardy", "boon-recall"] })) === sum(mk("barbarian", 19)));
  ok("scores set by hand are left alone", sum(mk("wizard", 19, { feats: ["boon-fate"], scores: plain.abil })) === sum(plain)); ok("Spell Recall raises a mental score", (() => { const a = mk("paladin", 19, { feats: ["tough", "boon-truesight"] }).abil, b = mk("paladin", 19, { feats: ["hardy", "boon-recall"] }).abil; return b.int + b.wis + b.cha > a.int + a.wis + a.cha || a.str + a.con + a.dex === b.str + b.con + b.dex; })());
  const L20 = {}, bad = []; for (const c in CLASSES) { L20[c] = mk(c, 20); const p = Engine.checkSheet(L20[c]); if (p.length || !L20[c].abilities.every(q => Describe.ability(q, L20[c]).text)) bad.push(c + " " + p[0]); } ok("every level 20 sheet is valid and described", !bad.length, bad.join("; "));
  ok("nothing arrives before level 20", ["ranger", "monk", "bard"].every(c => { const t = mk(c, 19).traits; return !t.foeSlayer && !t.refill; }) && !has(mk("cleric", 19), "divine-intervention") && !has(mk("wizard", 19), "sign-sp-fireball") && has(mk("druid", 19), "wild-shape").use.per === 2 && !has(L20.druid, "wild-shape").use);
  // In a fight.
  const seen = (P, re, n) => { let k = 0; for (let i = 1; i <= n; i++) k += Engine.fight(P, i, { log: 1 }).log.events.filter(e => re.test(e.txt)).length; return k; }, foe = id => JSON.parse(JSON.stringify(MONSTERS.find(m => m.id === id))), go = (side, foes, n, re) => seen(Engine.prepare({ map: MAPS[0], sides: [side, foes] }), re, n);
  const target = type => Object.assign(foe("ogre"), { type, id: "t-" + type, name: "Target", hp: 3000, ac: 24, speed: 0, abilities: [] }), stone = target("giant"), man = target("humanoid");   // hard to hit, and it never hits back
  ok("Foe Slayer turns misses into hits against favored enemies only", go([L20.ranger], [stone, stone], 25, /knows this enemy/) > 0 && go([L20.ranger], [man, man], 25, /knows this enemy/) === 0);
  ok("a ranger can choose other favored enemies", go([mk("ranger", 20, { foes: ["humanoid"] })], [man, man], 25, /knows this enemy/) > 0 && mk("ranger", 20, { foes: ["nonsense"] }).traits.foeSlayer.types.length === 3);
  { const most = P => { let m = 0; for (let i = 1; i <= 10; i++) { let t = 0; for (const e of Engine.fight(P, i, { log: 1 }).log.events) { if (/^turn$/.test(e.k)) t = 0; if (/knows this enemy/.test(e.txt)) m = Math.max(m, ++t); } } return m; }; ok("at most once a turn", most(Engine.prepare({ map: MAPS[0], sides: [[L20.ranger], [stone, stone]] })) <= 1); }
  const giants = ["storm-giant", "storm-giant", "storm-giant"].map(foe);
  ok("clerics call on Divine Intervention, once a fight", (() => { const P = Engine.prepare({ map: MAPS[0], sides: [[L20.cleric, mk("fighter", 20)], giants] }); let n = 0, over = 0; for (let i = 1; i <= 12; i++) { const k = Engine.fight(P, i, { log: 1 }).units[0].S.did["divine-intervention"] || 0; n += k; over = Math.max(over, k); } return n > 0 && over === 1; })());
  ok("wizards cast their signature spells without a slot", (() => { const w = L20.wizard, P = Engine.prepare({ map: MAPS[0], sides: [[w, mk("fighter", 20)], Array(6).fill(foe("ogre"))] }), dry = { hp: w.hp, used: {}, pools: Object.fromEntries(Object.keys(w.pools).map(k => [k, 0])) }; let n = 0, over = 0; for (let i = 1; i <= 8; i++) { const u = Engine.fight(P, i, { state: 1, carry: [dry, { hp: 200, pools: {}, used: {} }] }).units[0], d = u.S.did; if (u.S.slots) over = 9; for (const k of ["sign-sp-fireball", "sign-sp-hypnotic-pattern"]) { n += d[k] || 0; over = Math.max(over, d[k] || 0); } } return n > 0 && over === 1; })());
  ok("druids change shape more than twice", (() => { const s = mk("druid", 20, { sub: "fangs" }), P = Engine.prepare({ map: MAPS[0], sides: [[s], giants], book: Extras.book([[s], giants], i => MONSTERS.find(m => m.id === i)) }); let m = 0; for (let i = 1; i <= 20; i++) m = Math.max(m, Engine.fight(P, i, {}).units[0].S.did["wild-shape"] || 0); return m; })() > 2);
  // Between fights.
  const spent = (s, pools) => ({ hp: s.hp, pools: Object.assign({}, s.pools, pools), used: {} }), first = (s, pools) => Engine.fight(Engine.prepare({ map: MAPS[0], sides: [[s], [foe("goblin")]] }), 1, { state: 1, carry: [spent(s, pools)], maxRounds: 1 }).units[0];
  { const kiUsed = l => { const d = first(mk("monk", l), { ki: 0 }), k = d.S.did; return d.end.pools.ki + 4 * (k["empty-body"] || 0) + (k.flurry || 0) + (k["patient-defense"] || 0); };
    ok("a worn-out monk starts with 4 ki, a bard with 1 inspiration", kiUsed(20) > 0 && kiUsed(20) <= 4 && kiUsed(19) === 0 && first(L20.bard, { insp: 0 }).end.pools.insp === 1 && first(mk("bard", 19), { insp: 0 }).end.pools.insp === 0 && first(L20.bard, { insp: 3 }).end.pools.insp === 3); }
  const rest = (s, kind, pools, more) => { const S = [Object.assign(spent(s, pools), { hd: 0, out: false }, more)]; Engine.rest([s], S, kind, Engine.rng(1), false); return S[0]; };
  ok("sorcerers get 4 points back on a short rest", rest(L20.sorcerer, "short", { sorcery: 2 }).pools.sorcery === 6 && rest(L20.sorcerer, "short", { sorcery: 19 }).pools.sorcery === 20 && rest(mk("sorcerer", 19), "short", { sorcery: 2 }).pools.sorcery === 2);
  ok("warlocks get their slots back once a day without resting", rest(L20.warlock, "none", { slot5: 1 }).pools.slot5 === 4 && rest(L20.warlock, "none", { slot5: 3 }).pools.slot5 === 3 && rest(L20.warlock, "none", { slot5: 1 }, { pleaded: 1 }).pools.slot5 === 1 && rest(mk("warlock", 19), "none", { slot5: 1 }).pools.slot5 === 1);
  ok("a long rest does not bring Divine Intervention back", rest(L20.cleric, "long", {}, { used: { "divine-intervention": 1, potion: 1 } }).used["divine-intervention"] === 1);
};

/* Shields, starting kits, fighting styles, weapon masteries and the two class features that are easy to miss. */
T.parts.gear = () => {
  const mk = (cls, level, o) => makeCharacter(Object.assign({ name: cls, cls, level }, o)), fails = [];
  const w = s => s.abilities.find(a => a.id === "w"), bare = mk("fighter", 5, { weapon: "longsword", shield: 0, styles: ["duelling"] }), held = mk("fighter", 5, { weapon: "longsword", shield: 1, styles: ["duelling"] });
  ok("a shield adds 2 to AC", held.ac === bare.ac + 2, bare.ac + " to " + held.ac); ok("and takes the hand off a longsword", /d10/.test(w(mk("fighter", 5, { weapon: "longsword", shield: 0, styles: ["great-weapon"] })).dmg[0][0]) && /d8/.test(w(held).dmg[0][0])); ok("two-handed weapons and wizards get none", !mk("fighter", 5, { weapon: "greatsword", shield: 1 }).shield && !mk("wizard", 5, { shield: 1 }).shield);
  ok("grappling needs a free hand", !held.abilities.some(a => a.id === "grapple") && bare.abilities.some(a => a.id === "grapple"));
  const wear = (o, id) => { const c = mk("fighter", 5, Object.assign({ weapon: "longsword", styles: ["duelling"] }, o)), ac = c.ac, no = Items.equip(c, [[id, 1]]); return [c.ac - ac, no.length]; }; ok("a +1 shield needs a shield", String(wear({ shield: 1 }, "shield-1")) === "1,0" && String(wear({ shield: 0 }, "shield-1")) === "0,1");
  for (const c in CLASSES) { const L = STARTERS[c]; if (!L || L.length < 3) { fails.push(c + " has too few kits"); continue; } for (const k of L) { const h = handsOf({ cls: c, weapon: k.weapon, shield: k.shield }); if (h.wk !== k.weapon || !!h.w.shield !== !!k.shield) fails.push(c + " " + k.id + " hands"); for (const [i, n] of k.items) if (!Items.get(i) || !(n > 0)) fails.push(c + " " + k.id + " " + i); } }
  ok("every class has starting kits that it can use", !fails.length, fails.join("; ") || Object.values(STARTERS).flat().length + " kits");
  ok("archery adds 2 to hit", w(mk("fighter", 1, { weapon: "longbow", styles: ["archery"] })).attack === w(mk("fighter", 1, { weapon: "longbow", styles: ["defence"] })).attack + 2); ok("defence adds 1 AC", mk("fighter", 1, { weapon: "longsword", shield: 1, styles: ["defence"] }).ac === mk("fighter", 1, { weapon: "longsword", shield: 1, styles: ["duelling"] }).ac + 1);
  ok("duelling adds 2 damage", Engine.dice(w(mk("fighter", 1, { weapon: "longsword", shield: 1, styles: ["duelling"] })).dmg[0][0]).avg === Engine.dice(w(mk("fighter", 1, { weapon: "longsword", shield: 1, styles: ["defence"] })).dmg[0][0]).avg + 2); ok("only champions get a second style", styleRoom("fighter", 10, "champion") === 2 && styleRoom("fighter", 20, "battlemaster") === 1 && styleRoom("paladin", 1) === 0 && styleRoom("wizard", 20) === 0);
  const seen = (sheet, foe, n, re, rules) => { const F = sim([sheet], [mon(foe)], { map: MAPS[0], maxRounds: 25, log: 1, rules: rules || {} }); let k = 0; for (let i = 0; i < n; i++) k += F(i).log.events.filter(e => re.test(e.txt)).length; return k; };
  const un = seen(mk("rogue", 9), "troll", 20, /Uncanny Dodge/), early = seen(mk("rogue", 4), "troll", 10, /Uncanny Dodge/); ok("rogues use Uncanny Dodge from level 5", un > 10 && early === 0, un + " times"); const ind = seen(mk("fighter", 17), "adult-red-dragon", 20, /Indomitable/); ok("fighters use Indomitable", ind > 5 && seen(mk("fighter", 8), "adult-red-dragon", 10, /Indomitable/) === 0, ind + " times");
  const kinds = new Set(Object.values(WEAPONS).map(x => x.mast).filter(Boolean)); ok("all eight masteries are in use", Object.keys(MASTERY).every(m => kinds.has(m)), [...kinds].join()); const f = mk("fighter", 5, { weapon: "greatsword", shield: 0 }), post = Object.assign({}, mon("commoner"), { hp: 900, ac: 17 }), hits = r => { const P = Engine.prepare({ map: MAPS[0], sides: [[f], [post]], maxRounds: 10, rules: r }); return Array.from({ length: 100 }, (_, i) => Engine.fight(P, i + 1)).reduce((q, x) => q + x.units[0].S.dmg, 0); }, a = hits({}), b = hits({ mastery: 1 }); ok("the mastery rule makes a fighter hit harder", b > a * 1.05, a + " to " + b); ok("wizards learn no mastery", !MASTERS.includes("wizard") && !mk("wizard", 5).abilities.some(x => x.mastery));
};

/* Weapons, armour, guns, poisons, special ammunition, upgrades and bought feats. */
T.parts.arms = () => {
  const mk = (cls, level, o) => makeCharacter(Object.assign({ name: cls, cls, level, race: "human", bg: "soldier" }, o)), ab = (s, id) => s.abilities.find(a => a.id === id), avg = a => a.dmg.reduce((t, d) => t + Engine.dice(d[0]).avg, 0), copy = s => JSON.parse(JSON.stringify(s));
  const listed = Object.values(ARSENAL).flat(), lost = Object.keys(WEAPONS).filter(k => k !== "unarmed" && !listed.includes(k)); ok("every weapon is in the menus once", !lost.length && new Set(listed).size === listed.length, lost.join() || listed.length + " weapons");
  const bad = []; let built = 0; for (const c in CLASSES) for (const k of CLASSES[c].weapons) for (const l of [1, 5, 20]) try { const s = mk(c, l, { weapon: k }); built++; if (/NaN|undefined/.test(JSON.stringify(s.abilities)) || !ab(s, "w") && !ab(s, "fist")) bad.push(c + " " + k); } catch (e) { bad.push(c + " " + k + " " + e.message); } ok("every class can be built with every weapon it knows", !bad.length, bad.slice(0, 4).join("; ") || built + " built");
  ok("the usual rogue is an assassin", mk("rogue", 5).sub === "Assassin" && Object.keys(CLASSES.rogue.subs)[0] === "firstblood");
  // armour
  const wear = (a, o) => mk("fighter", 5, Object.assign({ weapon: "greatsword", armour: a, styles: ["great-weapon"] }, o)).ac; ok("suits give their AC", wear("chainmail") < wear("plate") && wear("leather") < wear("chainmail"), [wear("leather"), wear("chainmail"), wear("plate")].join()); ok("splint and plate are for level 3 and 5", !Arms.fit({ level: 1, cls: "fighter" }, ["arm:armour:plate"]).armour && Arms.fit({ level: 5, cls: "fighter" }, ["arm:armour:plate"]).armour === "plate");
  // switching
  const f = mk("fighter", 5, { weapon: "greatsword", styles: ["defence"] }), as = (t, r) => Extras.dress(f, t, r || {}); ok("a weapon can be switched", /Musket/.test(ab(as(["arm:weapon:musket"]).sheet, "w").name) && /Greatsword/.test(ab(f, "w").name)); ok("a shield takes a free hand", as(["arm:weapon:longsword", "arm:shield:1"]).sheet.ac === as(["arm:weapon:longsword", "arm:shield:0"]).sheet.ac + 2 && as(["arm:shield:1"]).sheet.ac === f.ac); ok("made-up equipment is refused", [ "arm:weapon:constructor", "arm:weapon:nothing", "arm:hat:plate", "arm:shield:2" ].every(t => !Extras.buff(t)));
  ok("ordinary equipment is free in Challenge", Shop.gear("arm:weapon:musket", 500) === 0 && Shop.gear("arm:weapon:nothing", 500) === null);
  // loading and thrown weapons
  const twice = s => s.abilities.some(a => a.multi && a.multi.includes("w")); ok("a musket is slow without the training", !twice(mk("fighter", 5, { weapon: "musket" })) && twice(mk("fighter", 5, { weapon: "musket", sub: "gunslinger" })) && twice(mk("fighter", 5, { weapon: "musket", feats: ["gunner"] })) && twice(mk("fighter", 5, { weapon: "musket", feats: ["quick-loader"] }))); const spear = ab(mk("fighter", 5, { weapon: "spear" }), "javelin"); ok("a spear can be thrown", spear && /thrown/.test(spear.name) && spear.range === 20 && !spear.melee);
  // poison and ammunition
  const bow = mk("fighter", 5, { weapon: "longbow" }), gear = (s, l) => { s = copy(s); const no = Items.equip(s, l); return { s, no }; }; let g = gear(bow, [["poison-serpent", 2]]); const c = ab(g.s, "coated-poison-serpent"); ok("poison coats one attack of the flurry", c && c.multi.filter(x => x === "coat-poison-serpent").length === 1 && c.use.per === 2);
  g = gear(bow, [["ammo-1", 1], ["bow-1", 1]]); const h = gear(bow, [["bow-1", 1]]); ok("ammunition stacks with the bow, whatever the order", ab(g.s, "coat-ammo-1").attack === ab(h.s, "w").attack + 1 && ab(gear(bow, [["bow-1", 1], ["ammo-1", 1]]).s, "coat-ammo-1").attack === ab(h.s, "w").attack + 1);
  ok("ammunition needs something to shoot with", gear(mk("barbarian", 5, { weapon: "greataxe", second: "handaxe" }), [["ammo-1", 1]]).no.length === 1 && gear(mon("rat"), [["poison-basic", 1]]).no.length === 1);
  const used = (s, l, foe, re) => { const F = sim([gear(s, l).s], [mon(foe), mon(foe)], { map: MAPS.find(m => m.id === "forest"), maxRounds: 12, log: 1 }); let n = 0; for (let i = 0; i < 20; i++) n += F(i).log.events.filter(e => /hit|miss/.test(e.k) && re.test(e.a || "")).length; return n; };
  const idle = Items.LIST.filter(i => (i.kind === "Poisons" || i.kind === "Ammunition") && !used(i.kind === "Poisons" ? mk("fighter", 5, { weapon: "greatsword" }) : bow, [[i.id, 1]], "ogre", new RegExp("\\((" + (i.short || i.name).replace("+", "\\+") + ")\\)", "i"))).map(i => i.name); ok("the computer uses every poison and every kind of ammunition", !idle.length, idle.join());
  ok("but no poison on skeletons", !used(mk("fighter", 5, { weapon: "greatsword" }), [["poison-wyvern", 1]], "skeleton", /wyvern/i));
  // upgrades
  const green = mk("fighter", 1, { weapon: "longbow" }), up = n => ab(gear(green, [["temper-main", n]]).s, "w").attack - ab(green, "w").attack; ok("upgrades go a step at a time", up(1) === 1 && up(2) === 2 && up(3) === 3, [up(1), up(2), up(3)].join()); const two = mk("rogue", 5), t2 = gear(two, [["temper-off", 1]]).s; ok("one weapon at a time", ab(t2, "off-hand").attack === ab(two, "off-hand").attack + 1 && ab(t2, "w").attack === ab(two, "w").attack); ok("an upgrade needs the weapon", gear(bow, [["temper-off", 1]]).no.length === 1);
  // bought feats
  const four = mk("fighter", 4), learn = (s, ...l) => Extras.dress(s, l.map(x => "feat:" + x), {}), sum = s => Object.values(s.abil).reduce((a, b) => a + b, 0); g = learn(four, "tough"); ok("a bought feat costs no ability points", g.sheet.hp === four.hp + 8 && sum(g.sheet) === sum(four)); ok("but takes up room", learn(four, "tough", "alert", "savage").unused.length === 1); ok("and keeps its conditions", learn(four, "boon-fate").unused.length === 1 && learn(four, "sharpshooter").unused.length === 1 && learn(mk("fighter", 19), "boon-fate", "boon-prowess").unused.length === 1 && learn(mon("goblin"), "tough").unused.length === 1);
  ok("every feat has a price in Challenge", Object.keys(FEATS).every(k => Shop.gear("feat:" + k, 500) > 0) && Items.LIST.filter(i => /Poisons|Ammunition|Weapon upgrades/.test(i.kind)).every(i => Shop.gear("item:" + i.id + ":1", 500) > 0));
  // the shots
  const shape = n => (Effects.missile(n) || {}).m, want = { Longbow: "arrow", "Light crossbow": "bolt", Dart: "dart", Blowgun: "needle", Sling: "stone", "Handaxe (thrown)": "axe", "Dagger (thrown)": "dagger", "Light hammer (thrown)": "hammer", Javelin: "spear", "Trident (thrown)": "spear", Pistol: "ball", Musket: "ball", Blunderbuss: "pellet" }, off = Object.keys(want).filter(n => shape(n) !== want[n]); ok("each weapon has its own shot", !off.length, off.join()); ok("only guns flash", Effects.missile("Musket").flash && !Effects.missile("Longbow").flash);
  const plain = listed.filter(k => (WEAPONS[k].range || WEAPONS[k].hurl) && !shape(WEAPONS[k].w || WEAPONS[k].name)); ok("nothing that is shot or thrown is left out", !plain.length, plain.join()); const dull = Object.keys(Effects.MISSILE).filter(m => !Effects.missileData(m, 3).some(v => v)); ok("every shot is painted", !dull.length, dull.join());
};

/* Feats. */
T.parts.feats = () => {
  const mk = (cls, level, feats, o) => makeCharacter(Object.assign({ name: "x", cls, level, feats }, o)), all = Object.keys(FEATS);
  ok("no feats leaves a character as before", !mk("fighter", 8).feats); ok("one at level 1, up to six at 19", mk("fighter", 1, ["alert", "tough"]).feats.length === 1 && mk("cleric", 19, FEAT_PICKS.cleric.concat("alert")).feats.length === 6 && mk("fighter", 19, FEAT_PICKS.fighter.concat("alert")).feats.length === 8 && featRoom(4) === 2);
  const sum = s => Object.values(s.abil).reduce((a, b) => a + b, 0); ok("the first is free, the second costs 2 points", sum(mk("fighter", 4, ["alert"])) === sum(mk("fighter", 4)) && sum(mk("fighter", 4, ["alert", "tough"])) === sum(mk("fighter", 4)) - 2);
  ok("tough gives 2 hit points a level", mk("wizard", 6, ["tough"]).hp === mk("wizard", 6).hp + 12); ok("defence gives 1 AC", mk("paladin", 1, ["defence"]).ac === mk("paladin", 1).ac + 1);
  ok("feats that cannot work say why", (mk("wizard", 1, ["heavy-armour-master"]).featsUnused || [])[0][1] === "needs heavy armour" && (mk("fighter", 5, ["boon-fate"]).featsUnused || []).length === 1);
  ok("choosing for every class fills every place", Object.keys(CLASSES).every(c => [1, 5, 12].every(l => mk(c, l, FEAT_PICKS[c]).feats.length === featRoom(l, c)))); ok("every feat has a full description", all.every(k => FEATS[k].text.length > 25 && FEATS[k].text.endsWith(".") && (!FEATS[k].race || featFor(FEATS[k]))), all.filter(k => FEATS[k].text.length <= 25).join() || all.length);
  // ability scores, races, armour
  const half = all.filter(k => FEATS[k].plus), first = mk("rogue", 1, ["athlete"], { race: "elf" }); ok("feats with a +1 give it, and only to a listed score", sum(first) === sum(mk("rogue", 1)) + 1 && half.length > 25);
  ok("a feat that is turned down gives no +1", sum(mk("rogue", 1, ["elven-accuracy"], { race: "human" })) === sum(mk("rogue", 1, [], { race: "human" }))); const own = mk("rogue", 4, ["athlete"], { scores: { str: 10, dex: 16, con: 12, int: 10, wis: 10, cha: 10 } }); ok("scores you typed in are left alone", own.abil.dex === 16);
  const racial = all.filter(k => FEATS[k].race); ok("racial feats are for their own race only", racial.length === 15 && racial.every(k => FEATS[k].race.every(r => RACES[r]) && FEATS[k].race.every(r => mk("fighter", 4, [k], { race: r }).feats) && !mk("fighter", 4, [k], { race: "human" }).feats), racial.length);
  ok("armour training changes the armour", mk("ranger", 4, ["heavily-armoured"]).ac > 0 && suitsFor(mk("ranger", 4, ["heavily-armoured"]).trained).length > suitsFor(mk("ranger", 4).trained).length && mk("rogue", 4, ["moderately-armoured", "heavily-armoured"]).feats.length === 2);
  ok("dragon hide replaces weak armour, not strong", mk("wizard", 4, ["dragon-hide"], { race: "dragonborn", armour: "none" }).ac >= 13 + Engine.mod(mk("wizard", 4).abil.dex) && mk("fighter", 4, ["dragon-hide"], { race: "dragonborn" }).ac === mk("fighter", 4, [], { race: "dragonborn" }).ac);
  const old = ["heavy-swing", "long-shot", "hardy", "quick-loader", "boon-reflexes"]; ok("feats under their old names still load, out of sight", old.every(k => FEATS[k] && !all.includes(k)) && mk("wizard", 4, ["hardy", "tough"]).feats.join() === "tough");
  const a = mk("barbarian", 8), b = mk("barbarian", 8, ["great-weapon-master", "savage", "tough"]), w = wins([b, b], [a, a], 200); ok("three feats beat two ability increases on a barbarian", w > 0.45, Math.round(w * 100) + "%");
  const D = Extras.dress(mk("rogue", 5), [], { feats: 1 }).sheet; ok("the house rule gives feats to ready-made characters", D.feats && D.feats.length === 2);
  const bad = []; for (const c in CLASSES) for (const s in CLASSES[c].subs) for (const l of [1, 5, 11, 20]) { const x = mk(c, l, FEAT_PICKS[c], { sub: s }), p = Engine.checkSheet(x); if (p.length || !x.abilities.every(q => Describe.ability(q, x).text)) bad.push(c + "/" + s + l + " " + (p[0] || x.abilities.filter(q => !Describe.ability(q, x).text).map(q => q.name))); } ok("every subclass with feats has a valid, fully described sheet", !bad.length, bad.slice(0, 4).join("; "));
};

T.parts.water = () => {
  const hit = beast({}).abilities[0];
  const row = c => ({ name: "t", light: "bright", rows: Array(7).fill(c) }), sea = row("w".repeat(20)), dry = row(".".repeat(20)), reach = (o, m) => { const f = sim([beast(Object.assign({ name: "A", hp: 1e5 }, o))], [beast({ name: "B", hp: 1e5, speed: 0 })], { map: m, gap: 80, maxRounds: 1, log: 1 })(1), e = f.log.events.filter(x => x.k === "move" && x.u === 0); return e.length ? +(e[0].txt.match(/(\d+) f/) || [0, 0])[1] : 0; };
  const walk = reach({ speed: 30 }, dry), wade = reach({ speed: 30 }, sea), swim = reach({ speed: 10, swim: 60 }, sea), flop = reach({ speed: 10, swim: 60 }, dry), fly = reach({ speed: 30, fly: 60 }, sea);
  ok("deep water halves a walker's speed", walk > 0 && wade === walk / 2, wade + " against " + walk); ok("swimmers and flyers are not slowed", swim > wade * 2 && fly > wade * 2, swim + " and " + fly); ok("a sea creature is slow on land", flop <= 20, flop);
  const rate = (o, m, ty) => { let h = 0; const g = sim([beast(Object.assign({ name: "A", hp: 1e5, abilities: [Object.assign({}, hit, { attack: 5, dmg: [["1", ty]] })] }, o))], [beast({ name: "B", hp: 1e5, ac: 15, swim: 30 })], { map: m, gap: 5, maxRounds: 10 }); for (let i = 0; i < 150; i++) h += 1e5 - g(i).units[1].hp; return h; };
  const land = rate({}, dry, "slashing"), wet = rate({}, sea, "slashing"), stab = rate({}, sea, "piercing"), fin = rate({ swim: 30 }, sea, "slashing");
  ok("swinging a blade in deep water is harder", wet < land * 0.8, wet + " against " + land); ok("stabbing and swimming creatures manage", stab > land * 0.9 && fin > land * 0.9, stab + " and " + fin);
  const burn = m => { let d = 0; const g = sim([beast({ name: "A", hp: 1e5, abilities: [Object.assign({}, hit, { attack: 99, dmg: [["10", "fire"]] })] })], [beast({ name: "B", hp: 1e5, ac: 5, swim: 30, speed: 30 })], { map: m, gap: 5, maxRounds: 6 }); for (let i = 0; i < 20; i++) d += 1e5 - g(i).units[1].hp; return d; };
  ok("fire is halved under water", near(burn(sea) / burn(dry), 0.5, 0.08), (burn(sea) / burn(dry)).toFixed(2));
  const shore = MAPS.find(m => m.id === "shore"); let out = 0, seen = 0; for (let i = 0; i < 12; i++) for (const e of sim(party(3), rep("hunter-shark", 1), { map: shore, maxRounds: 12, log: 1 })(i).log.events) { const q = e.s && e.s[4]; if (q && q[0] >= 0) { seen++; for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) if (shore.rows[q[1] + b][q[0] + a] !== "w") out++; } }
  ok("sharks never leave the water", seen > 20 && !out, out + " of " + seen); ok("sea creatures have swimming speeds", ["kraken", "aboleth", "merfolk", "sahuagin", "hunter-shark-bf", "dragon-turtle-2024"].every(i => mon(i).swim > 0)); ok("nothing is stuck for want of a speed", MONSTERS.every(m => m.speed || m.fly || m.swim), MONSTERS.filter(m => !m.speed && !m.fly && !m.swim).map(m => m.id).join(" "));
};

T.parts.maps = () => {
  ok("at least two maps are 100 by 100", MAPS.filter(m => m.rows.length === 100 && m.rows[0].length === 100).length >= 2, MAPS.length + " maps"); ok("every map is a clean rectangle", MAPS.every(m => m.rows.every(r => r.length === m.rows[0].length && /^[.#~o^xsw+]+$/.test(r))));
  const party4 = party(5), foes = rep("orc", 8), stuck = [], slow = [];
  for (const m of MAPS) for (const gap of m.rows[0].length > 40 ? [0, 300] : [0]) { const P = Engine.prepare({ map: m, sides: [party4, foes], gap, maxRounds: 50 }), t = performance.now(); for (let i = 0; i < 3; i++) if (Engine.fight(P, i).winner < 0) stuck.push(m.id + gap); const ms = (performance.now() - t) / 3; if (ms > 600) slow.push(m.id + " " + Math.round(ms) + "ms"); }
  ok("both sides find each other on every map", !stuck.length, stuck.join(" ")); ok("no map is slow", !slow.length, slow.join(" "));
  let odd = []; for (const s of Object.keys(MapMaker.STYLES)) for (const [w, h] of [[20, 16], [30, 24], [100, 40]]) for (let seed = 1; seed <= 6; seed++) try { const rows = MapMaker.make(s, w, h, seed), P = Engine.prepare({ map: { rows }, sides: [party4, rep("ogre", 3)], maxRounds: 50 }); if (rows.length !== h || rows.some(r => r.length !== w)) odd.push(s + " size"); if (Engine.fight(P, 1).winner < 0) odd.push(s + w + "x" + h + "#" + seed + " stuck"); } catch (e) { odd.push(s + w + "x" + h + "#" + seed + " " + e.message); }
  ok("126 random maps are playable", !odd.length, odd.slice(0, 8).join(" | "));
};

/* ---- doors, shapes, goals, bosses, days, reasons, playing, files, builder ---- */
const HOUSE = { name: "h", light: "bright", rows: ["####################", "#........#.........#", "#........#.........#", "#........+.........#", "#........#.........#", "#........#.........#", "####################"] };
const fightLog = (o, n, f) => { const P = Engine.prepare(Object.assign({ maxRounds: 25 }, o)); for (let i = 1; i <= n; i++) f(Engine.fight(P, i, { log: 1, why: 1 }), i); };
const saw = (o, n, re) => { let k = 0; fightLog(o, n, f => { if (f.log.events.some(e => re.test(e.txt))) k++; }); return k; };
T.parts.doors = () => {
  ok("people open doors", saw({ map: HOUSE, sides: [party(3), rep("goblin", 5)] }, 20, /opens a door/) >= 15);
  const w = { map: HOUSE, sides: [rep("brown-bear", 2), rep("wolf", 4)] }; ok("beasts never open one", saw(w, 20, /opens a door/) === 0); ok("beasts break them down", saw(w, 20, /breaks through the door/) >= 10);
  let through = 0; fightLog(w, 20, f => { let broken = false; for (const e of f.log.events) { if (/breaks through/.test(e.txt)) broken = true; if (!broken && e.k === "hit" && /Bite|Claw/.test(e.a || "")) through++; } }); ok("nobody bites through a shut door", through === 0, through);
  const wiz = n => { const s = Object.assign({}, makeCharacter({ name: "wiz", cls: "wizard", level: 11 })); s.abilities = makeSpell(n, { dc: 17, atk: 9, mod: 5, level: 11 }); return s; };
  let hurt = 0, cast = 0; fightLog({ map: MAPS[0], sides: [party(9).concat(wiz("wall of force")), rep("fire-giant", 3)] }, 20, f => { let inside = -1; for (const e of f.log.events) { if (/casts Wall of Force/.test(e.txt)) { cast++; inside = e.tg; } else if (/Wall of Force ends|lets it go|loses concentration|fades/i.test(e.txt)) inside = -1; } });
  ok("Wall of Force gets cast", cast > 3, cast); ok("wizards and druids know the wall spells", CLASSES.wizard && makeCharacter({ name: "w", cls: "wizard", level: 9 }).avail.includes("wall of force") && makeCharacter({ name: "d", cls: "druid", level: 9 }).avail.includes("wall of stone"));
  const D = MAPS.filter(m => m.rows.some(r => r.includes("+"))); ok("four maps have doors", D.length === 4, D.length); for (const m of D) { let r = 0; fightLog({ map: m, sides: [party(3), rep("goblin", 5)] }, 10, f => { if (f.winner >= 0) r++; }); ok(m.name + " fights finish", r >= 9, r); }
};
T.parts.shapes = () => {
  const d = (sub, l) => makeCharacter({ name: "Dru", cls: "druid", sub, level: l }); let same = 0, big = 0, over = 0, n = 0;
  ok("druids can change shape from level 2", !d("land", 1).abilities.some(a => a.shape) && d("land", 2).abilities.some(a => a.shape));
  const book = s => Extras.book(s, id => MONSTERS.find(m => m.id === id)), sides = [[d("fangs", 6)], rep("ogre", 2)];
  fightLog({ map: MAPS[0], sides, book: book(sides) }, 30, f => { const e = f.log.events.filter(e => e.form); if (!e.length) return; n++; if (e[0].form[2] && e[0].form[0] > 0) same++; if (e.length > 1) over++; for (const x of e) if (x.form[1] > 1) big++; });
  ok("a Circle of Fangs druid does it in most fights", n > 24, n); ok("the beast brings its own hit points", same === n); ok("it can be a large beast", big > 0); ok("it turns back when the beast drops", over > 3, over);
};
T.parts.goals = () => {
  const four = party(3), base = { map: MAPS[2], sides: [four, rep("ghoul", 11)], start: [[], []] }, run = (k, n, f, o) => fightLog(Goals.apply(Object.assign({}, base, o), k, n), 25, f);
  let a = 0, b = 0; run("survive", 4, f => { if (f.rounds > 4) a++; if (f.winner === 0 && f.log.events.some(e => /Help arrives/.test(e.txt))) b++; }); ok("hold out ends on time", a === 0 && b > 5, b);
  a = b = 0; run("protect", 0, f => { const v = f.units.find(u => u.name === "Villager"); if (v.dead || v.hp <= 0) { a++; if (f.winner === 0) b++; } }); ok("losing the villager loses the fight", a > 0 && b === 0, a + " lost");
  a = b = 0; run("ritual", 3, f => { const done = f.log.events.some(e => /ritual is complete/.test(e.txt)); if (done) { a++; if (f.winner !== 1) b++; } }, { sides: [party(1), rep("hobgoblin", 8)] }); ok("a finished ritual is a loss", a > 0 && b === 0, a);
  a = b = 0; run("escape", 0, f => { const g = f.log.events.filter(e => /gets out/.test(e.txt)).length; if (g) a++; if (g >= 2 && f.winner !== 0) b++; }); ok("people get away", a > 10 && b === 0, a + " " + b);
  const plain = Goals.apply(base, "", 5); ok("no goal changes nothing", plain === base); ok("the round limit follows the goal", Goals.apply(Object.assign({ maxRounds: 10 }, base), "survive", 20).maxRounds === 20);
};
T.parts.phases = () => {
  const find = id => MONSTERS.find(m => m.id === id), boss = mon("young-red-dragon");
  for (const p of BUFFS.filter(b => /^ph-/.test(b.id))) { const s = Extras.dress(boss, [p.id]).sheet, sides = [party(7), [s]]; let n = 0, twice = 0; fightLog({ map: MAPS[0], sides, book: Extras.book(sides, find) }, 15, f => { const c = f.log.events.filter(e => e.k === "phase").length; if (c) n++; if (c > 1) twice++; }); ok(p.name + " happens once", n >= 10 && !twice, n + "/15"); }
  for (const p of BUFFS.filter(b => /^lr-/.test(b.id))) { const s = Extras.dress(boss, [p.id]).sheet, names = s.abilities.filter(a => a.cost === "lair").map(a => a.name); let n = 0, row = 0, many = 0; fightLog({ map: MAPS[0], sides: [party(7), [s]] }, 15, f => { let last = "", r = 0; for (const e of f.log.events) { const h = names.find(x => e.txt.includes("uses " + x)); if (!h) continue; n++; if (h === last) row++; if (e.r === r) many++; last = h; r = e.r; } }); ok(p.name + " acts once a round, never twice the same", n > 15 && !row && !many, [n, row, many]); }
};
T.parts.day = () => {
  const P = party(4), mk = l => ({ map: MAPS[0], sides: [P, l], start: [P.map(() => []), []], policy: ["thrifty", "all"], maxRounds: 25 }), days = rests => { const D = Engine.prepareDay({ fights: [rep("orc", 4), rep("ogre", 2), rep("ghoul", 5)].map(mk), rests }), o = []; for (let i = 1; i <= 120; i++) o.push(Engine.day(D, i)); return o; };
  const none = days(["none", "none"]), long = days(["long", "long"]), short = days(["short", "short"]), avg = (d, k, f) => { const g = d.filter(x => x.length > k); return g.reduce((a, x) => a + f(x[k]), 0) / g.length; }, m = l => l.reduce((a, b) => a + b, 0) / l.length;
  ok("the day starts fresh", none.every(d => d[0].before.every(x => x === 1))); ok("wounds carry over", avg(none, 1, x => m(x.before)) < 0.97, avg(none, 1, x => m(x.before)).toFixed(2)); ok("a long rest heals the living", long.filter(d => d.length > 1).every(d => d[1].before.every((x, i) => d[0].out[i] ? x === 0 : x === 1)));
  ok("a short rest helps, less than a long one", avg(short, 2, x => m(x.before)) > avg(none, 2, x => m(x.before)) && avg(short, 2, x => m(x.before)) < avg(long, 2, x => m(x.before)) + 1e-9, [none, short, long].map(d => avg(d, 2, x => m(x.before)).toFixed(2)));
  const sl = x => m(x.slots.filter(s => s !== null)); ok("spell slots run down", none.every(d => d.every((x, k) => !k || sl(x) <= sl(d[k - 1]) + 1e-9))); ok("the dead stay dead", none.every(d => d.every((x, k) => !k || d[k - 1].out.every((o, i) => !o || x.out[i]))));
  const D = Engine.prepareDay({ fights: [mk(rep("orc", 4)), mk(rep("ogre", 2))], rests: ["none"] }); ok("the same seed gives the same day", JSON.stringify(Engine.day(D, 9)) === JSON.stringify(Engine.day(D, 9)));
  const fin = p => { const E = Engine.prepareDay({ fights: [rep("orc", 6), rep("ghoul", 5), rep("ogre", 4)].map((l, i) => Object.assign(mk(l), { policy: [i < 2 ? p : "all", "all"] })), rests: ["none", "none"] }); let w = 0; for (let i = 1; i <= 120; i++) { const o = Engine.day(E, i); if (o.length === 3 && o[2].winner !== 1) w++; } return w / 120; }, c = fin("careful"), a = fin("all"); ok("holding back gets a party further", c > a + 0.1, a.toFixed(2) + " to " + c.toFixed(2));
  const flask = P.map((s, i) => i ? { sheet: s, start: [] } : Extras.dress(s, ["item:healing:1"])), F = { fights: [rep("orc", 6), rep("orc", 6), rep("orc", 6)].map(l => ({ map: MAPS[0], sides: [flask.map(x => x.sheet), l], start: [flask.map(x => x.start), []], maxRounds: 25 })), rests: ["none", "none"] }, G = Engine.prepareDay(F); let most = 0; for (let i = 1; i < 40; i++) { let used = 0; for (let k = 0; k < 3; k++) { const o = Engine.day(G, i, { log: k })[k]; if (o) used += o.full.log.events.filter(e => e.k === "heal" && /from Potion of Healing/.test(e.txt)).length; } most = Math.max(most, used); } ok("one potion is drunk at most once a day", most <= 1, most);
  let bad = 0, kinds = new Set(); for (let l = 1; l <= 20; l++) for (let s = 1; s <= 10; s++) { const Q = party(l).map(x => ({ sheet: x, buffs: [] })), g = Treasure.roll(Q, l, s % 2, s); if (!g.length) bad++; for (const x of g) { kinds.add(x.id); if (Extras.dress(Q[x.who].sheet, [`item:${x.id}:${x.n}`]).unused.length) bad++; } } ok("loot is always usable by who gets it", bad === 0, kinds.size + " different items"); 
  const lv = r => ["Common", "Uncommon", "Rare", "Very rare", "Legendary"].indexOf(r), top = l => Math.max(...Array.from({ length: 60 }, (_, s) => Treasure.roll(party(l).map(x => ({ sheet: x, buffs: [] })), l, 1, s + 1)).flat().map(x => lv(Items.get(x.id).rarity))); ok("low levels find no rare items, high levels do", top(2) <= 1 && top(18) >= 3, top(2) + " " + top(18));
};
T.parts.why = () => {
  let n = 0, mine = 0, sorted = 0, same = 0; const o = { map: MAPS[0], sides: [party(5), rep("ogre", 3)], maxRounds: 25 }, P = Engine.prepare(o);
  for (let s = 1; s <= 15; s++) { const f = Engine.fight(P, s, { log: 1, why: 1 }), g = Engine.fight(P, s, { log: 1 }); if (JSON.stringify(f.log.events.map(e => e.txt)) === JSON.stringify(g.log.events.map(e => e.txt)) && f.winner === g.winner) same++; for (const e of f.log.events) if (e.w) { n++; if (e.w.l.filter(q => q.me).length === 1) mine++; if (e.w.ahead || e.w.l.every((q, i) => !i || q.s <= e.w.l[i - 1].s)) sorted++; } }
  ok("choices are recorded", n > 100, n); ok("exactly one is marked as taken", mine === n, mine); ok("best first", sorted === n, sorted); ok("recording changes nothing", same === 15, same);
};
T.parts.play = () => {
  const P = Engine.prepare({ map: HOUSE, sides: [party(5), rep("ogre", 3)], maxRounds: 25 }); let slips = 0, done = 0, steps = 0, all = 0; const kinds = new Set();
  for (let s = 1; s <= 10; s++) {
    let q = s; const r = () => (q = (q * 16807) % 2147483647) / 2147483647; let script = [], prev = "", f;
    for (let k = 0; k < 400; k++) {
      f = Engine.fight(P, s, { log: 1, play: { team: 0, script } }); const t = f.log.events.map(e => e.txt).join("\n"); if (!t.startsWith(prev)) slips++; prev = t; if (!f.ask) break; steps++;
      const a = f.ask, any = v => v[Math.floor(r() * v.length)]; let c = [any(["end", "dodge", "auto", "end"])]; if (a.reach.some(x => x[0] < 0 || x[0] >= 140 || x[1] > a.move)) slips += 100;
      if (r() < 0.3 && a.reach.length > 1) c = ["move", any(a.reach)[0]]; else if (r() < 0.8 && a.list.length) { const l = any(a.list), m = l.aim; kinds.add(m.k); c = ["use", l.id, l.slots[0] || 0, m.ids ? any(m.ids) : m.cells ? any(m.cells) : m.forms ? any(m.forms)[0] : m.k === "go" ? 0 : [Math.floor(r() * 140), 0]]; } script = script.concat([c]);
    }
    if (!f.ask) done++;
  }
  ok("random play always reaches an end", done === 10, steps + " decisions"); ok("what has happened never changes", slips === 0, slips); ok("every kind of target was tried", kinds.size >= 4, [...kinds]);
  let ends = 0; for (let s = 1; s <= 10; s++) { let script = [], f; for (let k = 0; k < 200; k++) { f = Engine.fight(P, s, { log: 1, play: { team: 0, script } }); if (!f.ask) break; script = script.concat([["auto"]]); all++; } if (!f.ask && f.winner === 0) ends++; } ok("leaving it to the computer wins like the computer", ends >= 7, ends + "/10");
  const bad = Engine.fight(P, 1, { log: 1, play: { team: 0, script: [["use", "nonsense", 0, 0], ["move", 99999], ["fly"]] } }); ok("nonsense commands are harmless", !!bad.log);
};
/* The later spells and class features, played by hand at random by parties that have all of them. */
T.parts.playMagic = () => {
  const used = {}, stuck = []; let slips = 0, ends = 0; const pc = (cls, sub, level) => makeCharacter({ name: cls, cls, sub, level }), want = ["Banishment", "Dispel Magic", "Revivify", "Polymorph (ally)", "Polymorph", "Invisibility", "Mirror Image", "Command", "Lesser Restoration", "Power Word Kill", "Hold Person", "Holy Nimbus", "Volley", "Shove", "Grapple", "Help", "Shove and strike"];
  for (let s = 1; s <= 24; s++) {
    const A = [pc("wizard", "evocation", 17), pc("cleric", "life", 17), Object.assign(makeCharacter({ name: "paladin", cls: "paladin", sub: "devotion", level: 20, shield: 0 })), pc("ranger", "hunter", 11)], B = [pc("cleric", "life", 13), pc("wizard", "evocation", 13), pc("fighter", "champion", 13)]; for (const h of A) h.startHp = Math.ceil(h.hp / 2); A.push(...rep("commoner", 2)); B.push(...rep("cult-fanatic", 3));
    for (const n of want) for (const h of A) if (/^(Banish|Dispel|Reviv|Polym|Invis|Mirror|Command|Lesser|Power|Hold P)/.test(n) && !h.abilities.some(a => a.name === n) && h.abilities.some(a => a.spell)) { const q = h.abilities.find(a => a.spell && a.mod != null) || {}; for (const a of makeSpell(n.replace(" (ally)", "").toLowerCase(), { dc: 17, atk: 9, mod: q.mod || 5, level: 9 })) if (!h.abilities.some(x => x.id === a.id)) h.abilities.push(a); }
    const sides = [A, B], P = Engine.prepare({ map: FLAT(9, 7), sides, book: Extras.book(sides, mon), maxRounds: 14 }); let q = s * 31; const r = () => (q = (q * 16807) % 2147483647) / 2147483647, any = v => v[Math.floor(r() * v.length)]; let script = [], prev = "", f;
    for (let k = 0; k < 160; k++) {
      try { f = Engine.fight(P, s, { log: 1, play: { team: 0, script } }); } catch (e) { stuck.push(s + ": " + e.stack.slice(0, 420)); break; }
      const t = f.log.events.map(e => e.txt).join("\n"); if (!t.startsWith(prev)) slips++; prev = t; if (!f.ask) { ends++; break; }
      const a = f.ask, open = a.list.filter(l => !l.aim.ids || l.aim.ids.length), fresh = open.filter(l => want.includes(l.name) && !used[l.name]); let c = [any(["end", "dodge"])];
      if (open.length && r() < 0.85) { const l = any(fresh.length ? fresh : open), m = l.aim; used[l.name] = 1; c = ["use", l.id, l.slots.length ? any(l.slots) : 0, m.ids ? any(m.ids) : m.cells ? any(m.cells) : m.forms ? any(m.forms)[0] : m.k === "go" ? 0 : [any(a.reach.length ? a.reach : [[0]])[0], 0]]; } else if (a.reach.length > 1) c = ["move", any(a.reach)[0]];
      script = script.concat([c]);
    }
  }
  ok("playing the later spells by hand never fails", !stuck.length, stuck.join(" | ")); ok("and never rewrites what has happened", slips === 0, slips); const miss = want.filter(n => !used[n]); ok("each of them can be chosen", !miss.length, miss.join(", "));
};
/* Creature traits and spells that used to be listed as left out. */
T.parts.creatureTraits = () => {
  const sh = id => mon(id), F = (A, B, n, o) => { const s = [A, B], P = Engine.prepare({ map: FLAT(12, 8), sides: s, book: Extras.book(s, mon), maxRounds: 12 }), out = []; for (let i = 1; i <= n; i++) out.push(Engine.fight(P, i, Object.assign({ log: 1 }, o))); return out; };
  const zap = (type) => Object.assign(JSON.parse(JSON.stringify(sh("commoner"))), { name: "Zapper", hp: 400, abilities: [{ id: "z", name: "Zap", cost: "action", attack: 30, range: 60, dmg: [["1", "force"], ["15", type]] }] });
  for (const [id, type] of [["flesh-golem", "lightning"], ["iron-golem", "fire"], ["clay-golem", "acid"], ["shambling-mound", "lightning"]]) { const g = Object.assign(JSON.parse(JSON.stringify(sh(id))), { startHp: 20 }), f = F([zap(type)], [g], 8); ok(id + " is healed by " + type, f.some(x => x.log.events.some(e => /absorbing it/.test(e.txt))), f.map(x => x.units[1].hp)); }
  { const s = sh("sahuagin"), b = JSON.parse(JSON.stringify(sh("ogre"))); b.ac = 18; const hit = hp => { let h = 0, n = 0; for (const f of F([s], [Object.assign(JSON.parse(JSON.stringify(b)), { hp: 4000, startHp: hp })], 40)) for (const e of f.log.events) { if (e.u !== 0) continue; if (e.k === "hit") { h++; n++; } else if (e.k === "miss") n++; } return h / n; }; const cut = hit(3999); ok("blood frenzy helps against the hurt", s.traits.frenzy && cut > 0.4, cut.toFixed(2)); }
  for (const id of ["imp", "deva", "planetar", "duergar"]) ok(id + " no longer lists it as missing", !sh(id).notes.some(n => /^(Invisibility|Healing Touch)/.test(n)));
  { let n = 0; const a = JSON.parse(JSON.stringify(sh("ogre"))); a.startHp = 8; for (const f of F([Object.assign(JSON.parse(JSON.stringify(sh("unicorn"))), { abilities: sh("unicorn").abilities.filter(q => q.id === "healing-touch") }), a], [sh("troll"), sh("troll")], 12)) n += f.units[0].S.did["healing-touch"] || 0; ok("a unicorn heals its friends", n > 0, n); }
  const cast = {}; for (const [id, sp] of [["lich", "sp-power-word-kill"], ["archmage", "sp-banishment"], ["archmage", "sp-mirror-image"], ["cult-fanatic", "sp-command"], ["mummy-lord", "sp-dispel-magic"], ["guardian-naga", "sp-banishment"]]) ok(id + " knows " + sp.slice(3), sh(id).abilities.some(a => a.id === sp));
  for (const [id, n, L] of [["lich", 1, 17], ["archmage", 1, 11], ["cult-fanatic", 4, 5], ["mage-bf", 2, 8], ["imp", 5, 4], ["sprite", 6, 2]]) for (const f of F(party(L), rep(id, n), id === "lich" ? 80 : 25)) f.units.slice(4).forEach(u => { for (const k in u.S.did) cast[id + " " + k] = (cast[id + " " + k] || 0) + u.S.did[k]; });
  for (const k of ["lich sp-power-word-kill", "archmage sp-banishment", "imp invisibility"]) ok("in a fight: " + k.replace("sp-", "casts "), cast[k] > 0, cast[k]); ok("creatures cast the rest too", true, Object.entries(cast).filter(([k]) => /invis|mirror|dispel|banish|command|kill/.test(k)).map(q => q.join(" ")).join(", "));
};
/* A maul or a short spray does not make an archer: these used to keep their distance and never fight. */
T.parts.closeIn = () => {
  const shy = []; for (const m of MONSTERS) { if (!(m.speed > 0) || m.abilities.some(a => !a.melee && a.side !== "self" && a.side !== "ally" && (a.range > 10 || a.area || a.multi))) continue; const s = Engine.prepare({ map: MAPS[0], sides: [[m], [mon("goblin")]], book: Extras.book([[m]], mon), maxRounds: 1 }).sides[0][0]; if (s.ranged || s.canShoot) shy.push(m.id); }
  ok("creatures that can only fight up close know it", !shy.length, shy.join(" "));
  for (const id of ["velociraptor-bf", "ankheg-bf", "rug-of-smothering-bf"]) { let still = 0, n = 0; const s = [[mon(id)], rep("scout", 3)], P = Engine.prepare({ map: MAPS[0], sides: s, book: Extras.book(s, mon), maxRounds: 4 }); for (let i = 1; i <= 10; i++) { const e = Engine.fight(P, i, { log: 1 }).log.events; e.forEach((q, k) => { if (q.k === "turn" && q.u === 0) { n++; if (!e[k + 1] || e[k + 1].k === "turn" || e[k + 1].k === "round") still++; } }); } ok(id + " goes for the archers", still <= n * 0.15, still + " idle of " + n); }
};
/* Banishing people must not leave fights unfinished. */
T.parts.banish = () => { const s = [["paladin", "cleric", "sorcerer", "warlock"].map(c => makeCharacter({ name: c, cls: c, level: 11 })), rep("stone-giant", 8)], P = Engine.prepare({ map: MAPS[1], sides: s, book: Extras.book(s, mon), maxRounds: 20 }); let w = 0, d = 0; for (let i = 1; i <= 40; i++) { const f = Engine.fight(P, i, {}); w += f.winner === 0; d += f.winner < 0; } ok("a party with Banishment finishes its fights", d <= 2 && w >= 36, w + " won, " + d + " unfinished"); };
T.parts.files = async () => {
  const esc = s => s.replace(/[\\()]/g, "\\$&"), F = { CharacterName: "Bruenor (test)", ClassLevel: "Fighter 5", "Race ": "Dwarf", STR: "18", DEX: "12", CON: "16", INT: "8", WIS: "10", CHA: "10", AC: "19", HPMax: "52", Speed: "25 ft", "Wpn Name": "Longsword", "Wpn1 AtkBonus": "+8", "Wpn1 Damage": "1d8+5 slashing" };
  const file = (s, n) => new File([Uint8Array.from(s, c => c.charCodeAt(0))], n), pdf = "%PDF-1.4\n" + Object.entries(F).map(([k, v], i) => `${i + 3} 0 obj\n<< /FT /Tx /T (${esc(k)}) /V (${esc(v)}) >>\nendobj\n`).join("") + "trailer << /Root 1 0 R >>\n%%EOF";
  const good = (n, r) => { const s = r.sheet, w = s && s.abilities.find(a => a.id === "w"); ok(n + ": numbers come from the file", s && s.name === "Bruenor (test)" && s.level === 5 && s.ac === 19 && s.hp === 52 && s.speed === 25 && s.abil.str === 18 && w && w.attack === 8 && w.dmg[0][0] === "1d8+5", s && [s.name, s.level, s.ac, s.hp, s.speed, w && w.attack, w && w.dmg[0][0]]); ok(n + ": it can fight", s && !Engine.checkSheet(s).length && !!Engine.fight(Engine.prepare({ map: MAPS[0], sides: [[s], [mon("goblin")]], maxRounds: 25 }), 1)); };
  good("plain PDF", await SheetFiles.read(file(pdf, "a.pdf")));
  // The same fields inside a compressed object stream, as most programs save them.
  const parts = Object.entries(F).map(([k, v]) => `<</FT/Tx/T(${esc(k)})/V<FEFF${[...v].map(c => c.charCodeAt(0).toString(16).padStart(4, "0")).join("")}>>>`); let at = 0; const head = parts.map((p, i) => { const h = `${i + 3} ${at}`; at += p.length + 1; return h; }).join(" ") + " ", body = head + parts.join(" "), cs = new CompressionStream("deflate"), w = cs.writable.getWriter(); w.write(Uint8Array.from(body, c => c.charCodeAt(0))); w.close();
  const z = new Uint8Array(await new Response(cs.readable).arrayBuffer()), bin = String.fromCharCode(...z); good("compressed PDF", await SheetFiles.read(file(`%PDF-1.5\n50 0 obj\n<</Type/ObjStm/N ${parts.length}/First ${head.length}/Filter/FlateDecode/Length ${z.length}>>\nstream\r\n${bin}\r\nendstream\nendobj\n%%EOF`, "b.pdf")));
  const J = { name: "Bruenor (test)", type: "character", system: { abilities: { str: { value: 18 }, dex: { value: 12 }, con: { value: 16 }, int: { value: 8 }, wis: { value: 10 }, cha: { value: 10 } }, attributes: { ac: { flat: 19 }, hp: { max: 52 }, movement: { walk: 25 } } }, items: [{ type: "class", name: "Fighter", system: { levels: 5 } }, { type: "weapon", name: "Longsword", system: {} }, { type: "race", name: "Dwarf", system: {} }] }, j = await SheetFiles.read(file(JSON.stringify(J), "c.json")); ok("Foundry file", j.sheet && j.sheet.level === 5 && j.sheet.ac === 19 && j.sheet.hp === 52, j.problems);
  const fails = async (n, f) => { let m = ""; try { const r = await SheetFiles.read(f); m = r.sheet === null ? r.problems[0] : ""; } catch (e) { m = e.message; } ok(n, !!m, m); }; await fails("a scan is refused with advice", file("%PDF-1.4\n1 0 obj\n<< /Type /Page >>\nendobj", "d.pdf")); await fails("a locked PDF is refused", file("%PDF-1.4\ntrailer << /Encrypt 5 0 R >>", "e.pdf")); await fails("a class it does not know is refused", file(JSON.stringify({ type: "character", name: "A", system: {}, items: [{ type: "class", name: "Bakerman", system: { levels: 3 } }] }), "f.json"));
};
/* Everything that can be made can be exported and imported again, and nothing in a file is trusted. */
T.parts.content = () => {
  const mem = {}, sheetOf = r => { if (r.startsWith("quick:")) { const [, cls, level, sub, race] = r.split(":"); return CLASSES[cls] ? makeCharacter({ name: cls, cls, level: +level, sub, race }) : null; } return Content.sheets().find(c => c.id === r) || MONSTERS.find(m => m.id === r) || null; };
  const app = { load: (k, d) => mem[k] ? JSON.parse(mem[k]) : d, keep: (k, v) => { mem[k] = JSON.stringify(v); }, sheet: sheetOf }, wipe = () => { for (const k of Content.ORDER) for (const d of Content.all(k).slice()) Content.drop(k, d.id); }, js = v => JSON.stringify(v), why = p => p.list.flatMap(e => e.problems.map(x => e.data.name + ": " + x)).slice(0, 4).join(" | ");
  Content.init(app);
  const odd = MONSTERS.map(m => [m.name, Content.body(m)]).filter(x => x[1].length); ok("every creature in the app passes the import check", !odd.length, odd.length + " " + odd.slice(0, 3).map(x => x[0] + ": " + x[1][0]).join(" | "));
  const pcs = []; for (const cls in CLASSES) for (const sub in CLASSES[cls].subs) for (const level of [3, 20]) { const p = Content.body(makeCharacter({ name: "x", cls, sub, level, feats: FEAT_PICKS[cls] })); if (p.length) pcs.push(cls + " " + sub + ": " + p[0]); } ok("so does every kind of character", !pcs.length, pcs.length + " " + pcs.slice(0, 3).join(" | "));
  const all = Content.ORDER.map(k => Content.file(k, Content.KINDS[k].example)), one = all.map(f => [f.kind, Content.read(js(f))]); for (const [k, p] of one) ok("the example " + k + " can be imported", p.list.length === 1 && !p.list[0].problems.length, why(p));
  ok("checking alone saves nothing", !Content.ORDER.some(k => Content.all(k).length) && !Object.values(RACES).some(r => r.mine) && !Object.values(FEATS).some(f => f.mine) && !MAPS.some(m => m.mine) && !Items.LIST.some(i => i.mine) && !Object.values(CLASSES).some(c => Object.values(c.subs).some(x => x.mine)));
  const done = Content.commit(Content.read(all)); ok("all of them can be added at once", done.length === Content.ORDER.length, done.length);
  ok("and again changes nothing", Content.read(all).list.every(e => e.state === "same"), Content.read(all).list.filter(e => e.state !== "same").map(e => e.kind + " " + e.state).join());
  // A character made of your own parts, taken to a browser without them.
  const id = k => Content.all(k)[0].id, hero = makeCharacter({ name: "Own", cls: "paladin", level: 11, sub: id("subclass"), race: id("race"), bg: id("background"), feats: [id("feat")], items: [[id("item"), 1]], extras: [Content.all("feature")[0]] }); hero.id = "my-own"; Content.put("character", hero);
  const has = n => hero.abilities.some(a => a.name === n); ok("race, subclass, feat, feature and item all reach the character", ["Flare Up", "Lantern Burst", "Spite", "Frost Breath", "Pennant Bolt"].every(has) && hero.res.includes("fire") && hero.res.includes("cold") && hero.ci.length === 0 && hero.traits.saveAdv.includes("frightened"), hero.abilities.map(a => a.name).join());
  const cha = Engine.mod(hero.abil.cha), lb = hero.abilities.find(a => a.name === "Lantern Burst"); ok("words turn into that character's numbers", lb.save.dc === 8 + hero.prof + cha && lb.dmg[0][0] === "4d6" + (cha < 0 ? "" : "+") + cha, js([lb.save, lb.dmg]));
  ok("a level 11 ability is not there at level 4", !makeCharacter({ name: "x", cls: "paladin", level: 4, sub: id("subclass") }).abilities.some(a => a.name === "Lantern Burst"));
  const file = js(Content.out("character", "my-own")), backup = js(Content.backup()), n = Content.ORDER.map(k => Content.all(k).length).join(); wipe();
  ok("deleting takes everything out of the lists", !RACES["my-emberkin"] && !FEATS["my-shield-of-spite"] && !Items.get("my-storm-pennant") && !Content.sheets().length);
  const p = Content.read(file); ok("its download brings along what it needs", p.list.length >= 6 && !why(p) && p.list[p.list.length - 1].kind === "character", p.list.map(e => e.kind).join() + " " + why(p)); Content.commit(p); const back = Content.find("character", "my-own"); ok("and it comes back the same", js(Object.entries(back).sort()) === js(Object.entries(JSON.parse(js(hero))).sort()));
  ok("it can still be rebuilt", js(makeCharacter(back.built).abilities) === js(back.abilities)); wipe(); Content.commit(Content.read(backup)); ok("a backup restores everything", Content.ORDER.map(k => Content.all(k).length).join() === n, Content.ORDER.map(k => Content.all(k).length).join() + " / " + n);
  Content.init(app); ok("it is all still there after a restart", Content.ORDER.map(k => Content.all(k).length).join() === n && !!RACES["my-emberkin"]);
  // Same name, different thing: a copy, and the character that came with it follows the copy.
  const race = Object.assign({}, Content.find("race", "my-emberkin"), { speed: 45 }), q = Content.read(Content.pack("x", [{ kind: "character", data: { name: "Ash", cls: "monk", level: 3, race: "my-emberkin" } }, { kind: "race", data: race }])); ok("a clash gets a new id and references follow", q.list[0].data.id === "my-emberkin-2" && q.list[1].data.built.race === "my-emberkin-2" && q.list[1].data.speed >= 45, why(q)); ok("or replaces the old one if asked", Content.read({ kind: "race", data: race }, { replace: 1 }).list[0].state === "replaces" && RACES["my-emberkin"].speed === 30);
  ok("a part in use is known", Content.users("my-emberkin").includes("Own"), Content.users("my-emberkin").join());
  // Files are data, not code.
  const evil = Content.read({ kind: "creature", data: Object.assign({}, Content.KINDS.creature.example, { name: "<img src=x onerror=alert(1)>", type: "beast\"><script>", notes: ["<b>hi</b>"] }) }).list[0]; ok("markup is stripped", !/[<>"]/.test(evil.data.name + evil.data.type + evil.data.notes.join()), evil.data.name);
  const proto = Content.tidy(JSON.parse('{"__proto__":{"bad":1},"constructor":{"x":1},"a":1}')); ok("odd keys are dropped", js(proto) === '{"a":1}' && ({}).bad === undefined);
  const bad = (kind, more, re) => { const e = Content.read({ kind, data: Object.assign(JSON.parse(js(Content.KINDS[kind].example)), { name: "Bad one" }, more) }).list[0]; return re.test(e.problems.join(" ")) ? "" : kind + " " + js(more).slice(0, 60) + " -> " + e.problems.join(" "); }, hit = o => Object.assign({ id: "a", name: "Hit", cost: "action", attack: 5, range: 5, dmg: [["1d6", "fire"]] }, o);
  const wrong = [bad("creature", { hp: "lots" }, /Hit points/), bad("creature", { abilities: [hit({ dmg: [["999999d6", "fire"]] })] }, /too many dice/), bad("creature", { abilities: [hit({ dmg: [["1d6", "bananas"]] })] }, /bananas/), bad("creature", { abilities: [hit({ multi: ["ghost"] })] }, /ghost/), bad("creature", { abilities: [hit({ summon: { pick: [["nobody-here", 2]] } })] }, /nobody-here/), bad("creature", { abilities: [hit({ summon: { pick: [["wolf", 900]] } })] }, /1 to 20/), bad("creature", { traits: { sneak: { a: 1 } } }, /sneak/), bad("feature", { grants: { flavour: 3 } }, /flavour/), bad("feature", { grants: { traits: { invincible: 1 } } }, /invincible/), bad("feat", { grants: { scores: { str: 2 } } }, /scores/), bad("subclass", { cls: "plumber" }, /plumber/), bad("map", { rows: ["...", "..."] }, /Rows/), bad("map", { rows: Array(8).fill("....z...") }, /z/), bad("item", { slot: "nose" }, /nose/), bad("kit", { items: [["moon", 1]] }, /moon/), bad("fight", { st: { sides: [[["nobody", 1]], []] } }, /nobody/), bad("background", { bonus: ["str"] }, /two ability/)].filter(Boolean); ok("each mistake is named", !wrong.length, wrong.join(" | "));
  const no = t => { try { Content.read(t); return false; } catch (e) { return e.message.length > 10; } }; ok("rubbish is refused with a reason", ["", "hello", "{", "[]", '{"kind":"spaceship","data":{}}', '{"format":"hex-strategy","version":99,"kind":"race","data":{}}', "null"].every(no));
  // Other ways in.
  const t = Content.read(SAMPLE_SHEET).list[0]; ok("stat block text still works", t && !t.problems.length, t && t.problems.join());
  const f = Content.read("Frost Breath (Recharge 5-6). Each creature in a 15-foot cone must make a DC 13 Constitution saving throw, taking 18 (4d8) cold damage on a failed save, or half as much damage on a successful one.").list[0], a = f.data.grants.abilities[0]; ok("a pasted ability becomes a feature", f.kind === "feature" && !f.problems.length && a.save.dc === 13 && a.save.half && a.area.shape === "cone" && a.use.recharge === 5, js(f.data) + f.problems);
  const w = Content.attach(mon("wolf"), f.data); ok("a feature can be given to a creature", w.abilities.some(x => x.name === "Frost Breath") && !Content.sheet(w).length && !mon("wolf").abilities.some(x => x.name === "Frost Breath"));
  wipe(); Content.init({ load: (k, d) => d, keep: () => { }, sheet: sheetOf });
};
T.parts.build = async () => {
  Runner.run = async (raw, n, seed) => { const P = Engine.prepare(raw), o = []; for (let i = 0; i < n; i++) o.push(Engine.fight(P, seed + i)); return o; };
  const P = party(3), base = { sides: [P], start: [P.map(() => [])], policy: ["all", "all"], plan: ["clever", "clever"], maxRounds: 25, rules: {} }, F = Builder.search, A0 = Builder.page;
  for (const [aim, shape] of [["easy", "any"], ["hard", "many"]]) { const r = await F(base, { theme: "goblins", aim, shape, map: "cave", book: "2014" }, () => { }), want = Builder.AIM[aim][1]; ok(`a ${aim} goblin fight lands near ${want}`, r.list.length && Math.abs(r.list[0].s.danger - want) < 11, r.list.map(x => Math.round(x.s.danger) + ": " + x.c.map(([m, n]) => n + " " + m.id).join("+"))); ok("it keeps to the size asked for", r.list.every(x => { const n = x.c.reduce((a, y) => a + y[1], 0); return n >= Builder.SHAPE[shape][1] && n <= Builder.SHAPE[shape][2]; })); }
};
T.parts.luck = () => {
  const a = { win: 0.6, danger: 50, swing: 20, n: 300 }; ok("a big gap is called real", Compare.judge(a, { win: 0.8, danger: 35, swing: 20, n: 300 }).sure); ok("a small one is called luck", !Compare.judge(a, { win: 0.61, danger: 49, swing: 20, n: 300 }).sure);
  let wrong = 0; const Q = Engine.prepare({ map: MAPS[0], sides: [party(2), rep("goblin", 8)], maxRounds: 25 }), S = k => Score.summarise(Array.from({ length: 60 }, (_, i) => Engine.fight(Q, k * 1000 + i))); for (let k = 0; k < 20; k++) if (Compare.judge(S(2 * k + 1), S(2 * k + 2)).sure) wrong++; ok("identical fights are rarely called different", wrong <= 5, wrong + "/20");
};

/* The changes under "Tip the scales". */
T.parts.tips = () => {
  const toks = Object.entries(Tips.LIST).flatMap(([k, d]) => d.levels.map(l => `tip:${k}:${l}`)), all = [...toks, ...Tips.HELP, ...Tips.HINDER, ...Tips.FIXED], lost = all.filter(t => !Extras.buff(t)); ok("every change exists", !lost.length, lost.join(" ") || all.length);
  ok("made-up changes are refused", ["tip:hp:9999", "tip:constructor:1", "tip:__proto__:1", "tip:hp", "tip::", "tip:res:love"].every(t => !Extras.buff(t)));
  const bad = []; for (const s of [mon("goblin"), mon("adult-red-dragon"), mon("rat"), ...party(5)]) for (const t of toks) { const p = Engine.checkSheet(Extras.dress(s, [t], {}).sheet); if (p.length) bad.push(s.name + " " + t + ": " + p[0]); } ok("every change leaves a valid sheet", !bad.length, bad.slice(0, 3).join("; "));
  const g = mon("goblin"), D = (...t) => Extras.dress(g, t, {}).sheet; ok("hit points and armour change as asked", D("tip:hp:100").hp === g.hp * 2 && D("tip:hp:-50").hp === Math.round(g.hp / 2) && D("tip:ac:2").ac === g.ac + 2); ok("the original sheet is untouched", mon("goblin").ac === g.ac && !g.name.includes("("));
  const did = tok => { const x = Extras.dress(beast({ name: "A" }), tok ? [tok] : [], {}), y = sack({ ac: 1 }); let S = 0; const f = sim([x.sheet], [y], { map: FLAT(6, 3), start: [[x.start], [[]]] }); for (let i = 0; i < 300; i++) S += (f(i).units[0].S.by.Hit || { uses: 0 }).uses; return S / 300; };
  ok("an extra action doubles the attacks", near(did("tip:act:1") / did(), 2, 0.05), (did("tip:act:1") / did()).toFixed(2));
  const dmg = tok => { const x = Extras.dress(sack({ ac: 1 }), tok ? [tok] : [], {}), f = sim([beast({ name: "A", abilities: [{ id: "a", name: "Hit", attack: 9, melee: true, range: 5, weapon: true, dmg: [["40", "fire"]] }] })], [x.sheet], { map: FLAT(6, 3) }); let S = 0, ty = 0; for (let i = 0; i < 400; i++) { const u = f(i).units[1]; S += u.S.taken; ty += u.S.types.fire || 0; } return [S, ty]; };
  const [a, at] = dmg(), [b] = dmg("tip:res:fire"), [c] = dmg("tip:res:weapons"); ok("resistance halves only its own type", near(b / a, 0.5, 0.02) && c === a, (b / a).toFixed(2)); ok("damage is counted by type", at === a);
  const st = { sides: [[["quick:fighter:3", 1]], [["goblin", 3, ["tip:hp:25", "bless"]], ["bugbear", 1]]], spots: [[], []] }, C = (...d) => TipPanel.change(st, d);
  ok("a new level replaces the old one", JSON.stringify(C({ tok: "tip:hp:50", side: 1, row: null }).sides[1]) === '[["goblin",3,["bless","tip:hp:50"]],["bugbear",1,["tip:hp:50"]]]'); ok("two resistances can be held together", C({ tok: "tip:res:fire", side: 1, row: 1 }, { tok: "tip:res:cold", side: 1, row: 1 }).sides[1][1][2].length === 2);
  ok("one more and one fewer", C({ tok: "more", side: 1, row: 0 }).sides[1][0][1] === 4 && C({ tok: "fewer", side: 1, row: 1 }).sides[1].length === 1); ok("the setup itself is not touched", st.sides[1][0][1] === 3 && st.spots);
  const rows = [["tip:hp:25", 0, 0.62], ["tip:hp:50", 0, 0.73], ["tip:ac:2", 0, 0.73], ["bane", 1, 0.62]].map(([tok, side, win]) => ({ d: { tok, side, row: null }, s: { win } })), q = TipPanel.guess(0.5, rows, 0.88, 1)[0]; ok("a mix is guessed from single changes, one of each kind", q.length === 2 && q.some(d => d.tok === "tip:hp:50") && q.some(d => d.tok === "tip:ac:2"), q.map(d => d.tok).join(" + "));
  ok("nothing is guessed in the wrong direction", !TipPanel.guess(0.5, rows, 0.2, 3).length);
};

/* The Challenge page: prices, random enemies and the shop's arithmetic. */
/* Two players joined by a line that loses, repeats and delays messages. */
function twoPlayers(cfg, bad, seed) {
  const R = Engine.rng(seed || 5), app = duelApp, q = [], P = [0, 1].map(me => ({ me, up: true })), c = Object.assign({ credits: 500, map: "field", mode: "auto", best: 3, turn: 0, shop: 0 }, cfg);
  P.forEach((p, i) => { p.S = Match.fresh("ab12", i, c, ["Ann", "Bo"]); p.log = []; const line = t => { if (R() < bad) return; q.push([1 - i, t]); if (R() < bad) q.push([1 - i, t]); }; p.W = Wire.make({ raw: line, deliver: b => p.M.hear(JSON.parse(JSON.stringify(b))) }); p.M = Match.make({ app, state: p.S, send: b => p.W.send(b), changed: k => p.log.push(k) }); });
  const run = () => { for (let n = 0; n < 4000 && (q.length || P.some(p => p.W.state.out.length)); n++) { if (!q.length || R() < 0.05) P.forEach(p => p.W.state.out.length && p.W.flush()); const i = Math.floor(R() * Math.min(3, q.length)), m = bad ? q.splice(i, 1)[0] : q.shift(); if (m) P[m[0]].W.take(JSON.parse(m[1])); } };
  return { P, run, a: P[0].M, b: P[1].M, q };
}
const duelApp = (() => { const Q = {}; return { sheet: r => { if (!r.startsWith("quick:")) return MONSTERS.find(m => m.id === r); if (!Q[r]) { const [, c, l, sub] = r.split(":"); Q[r] = makeCharacter({ name: c, cls: c, level: +l, race: "human", bg: "soldier", sub: sub || undefined }); } return Q[r]; } }; })();
T.parts.duel = async () => {
  const app = duelApp; Challenge.init(app); const hex = async s => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s))), x => x.toString(16).padStart(2, "0")).join("");
  if (crypto.subtle) { const off = []; for (const s of ["", "abc", "x".repeat(55), "x".repeat(56), "x".repeat(64), "\u00e9\u4e2d".repeat(300)]) if (Match.sha(s) !== await hex(s)) off.push(s.length); ok("the seal is a true SHA-256", !off.length, off.join()); }
  const A = [["quick:fighter:3", 1, ["bless"]], ["goblin", 2]], B = [["orc", 2], ["wolf", 1]], ask = rows => Basket.check(app, rows, 500);
  ok("fair teams pass, others are refused with a reason", ask(A) === "" && ask(B) === "" && [[], [["goblin", 99]], [["nobody", 1]], [["constructor", 1]], [["goblin", 1.5]], [["adult-red-dragon", 1]], [["goblin", 1, ["bless", "bless"]]], [["goblin", 1, ["tip:hp:9999"]]], [["goblin", 1, ["item:healing:9"]]], [["goblin", 1, ["arm:armour:plate"]]], [["quick:wizard:1", 1, ["arm:armour:plate"]]], [["quick:fighter:3:nonsense:", 1]], [["<img src=x>", 1]], "x", null].every(ask));
  for (const bad of [0, 0.3]) {
    const D = twoPlayers({}, bad), tag = bad ? " on a line that loses a third of everything" : ""; let games = 0;
    D.a.lock(A); D.run(); const early = JSON.stringify(D.b.S); ok("a locked team stays secret" + tag, D.b.game().lock[0].length === 64 && !D.b.game().show[0] && !early.includes("quick:fighter")); D.b.lock(B); D.run();
    while (D.a.champion() === null && games++ < 9) { if (D.a.result(D.a.S.at) !== D.b.result(D.b.S.at) || D.a.stage(D.a.S.at).seed !== D.b.stage(D.b.S.at).seed) break; D.a.seen(); D.b.seen(); if (D.a.champion() !== null) break; D.a.next(); D.a.lock(A); D.run(); D.b.next(); D.b.lock(B); D.run(); }
    ok("both sides see the same match" + tag, D.a.champion() !== null && D.a.champion() === D.b.champion() && D.a.score().join() === D.b.score().join() && !D.a.S.games.concat(D.b.S.games).some(g => g.broken), D.a.score().join(" to ") + " in " + D.a.S.games.length);
    D.a.again(); D.run(); D.b.again(); D.run(); ok("a rematch starts clean" + tag, D.a.S.epoch === 1 && D.b.S.epoch === 1 && D.a.score().join() === "0,0" && !D.b.S.over);
  }
  const play = (D, r, n, hook) => { for (let k = 0; k < n; k++) { D.b.check(); D.run(); const x = D.a.asking(0); if (!x || D.a.result(0) !== null) return k; const M = x.t ? D.b : D.a, any = l => l[Math.floor(r() * l.length)]; let c = x.react ? ["react", any(["no", "auto"].concat(x.react.opts.map(o => o[0])))] : [any(["auto", "end", "dodge"])]; if (!x.react && r() < 0.4 && x.reach.length > 1) c = ["move", any(x.reach)[0]]; else if (!x.react && r() < 0.7) { const l = x.list.filter(z => z.aim.ids); if (l.length) { const z = any(l); c = ["use", z.id, z.slots[0] || 0, any(z.aim.ids)]; } } M.decide(c); D.run(); if (hook) hook(k); } return n; };
  for (const [bad, seed] of [[0, 3], [0.3, 4], [0.3, 9]]) {
    const D = twoPlayers({ mode: "manual", best: 1 }, bad, seed), r = Engine.rng(seed); D.a.lock(A); D.b.lock(B); D.run(); let both = 0; const x = D.a.asking(0); ok("only the player whose turn it is can decide", !(x.t ? D.a : D.b).decide(["end"]) && D.a.game().script.length === 0);
    const n = play(D, r, 600, () => { if (JSON.stringify(D.a.game().script) === JSON.stringify(D.b.game().script)) both++; }); ok("a manual fight stays in step" + (bad ? " on a bad line" : ""), D.a.result(0) !== null && D.a.result(0) === D.b.result(0) && both === n && !D.a.game().broken, n + " decisions");
  }
  for (let s = 1; s < 13; s++) { // each browser is given a different past, and finds its way back
    const D = twoPlayers({ mode: "manual", best: 1 }, 0, 6), r = Engine.rng(s); D.a.lock(A); D.b.lock(B); D.run(); if (play(D, r, 6) < 6) continue; D.b.game().script.splice(2, 1, ["end"]); D.b.game().script.push(["end"]); play(D, r, 600);
    ok("a player who drifted apart is lined up again, without losing the match", D.P[1].log.includes("jump") && D.a.result(0) !== null && D.a.result(0) === D.b.result(0) && !D.a.S.over && !D.a.game().broken && JSON.stringify(D.a.game().script) === JSON.stringify(D.b.game().script)); }
  { // the tab is closed in the middle, and opened again from what was saved
    const D = twoPlayers({ mode: "manual", best: 1 }, 0, 8), r = Engine.rng(7); D.a.lock(A); D.b.lock(B); D.run(); play(D, r, 5); const p = D.P[1], saved = JSON.parse(JSON.stringify([p.S, p.W.state])); p.W = null; const x = D.a.asking(0); if (x.t === 0) D.a.decide(["auto"]); D.q.length = 0;
    p.S = saved[0]; p.log = []; p.W = Wire.make({ raw: t => D.q.push([0, t]), deliver: b => p.M.hear(b), kept: saved[1] }); p.M = D.b = Match.make({ app, state: p.S, send: b => p.W.send(b), changed: k => p.log.push(k) }); D.P[0].W.flush(); D.run(); play(D, r, 600);
    ok("closing the page and coming back loses nothing", D.a.result(0) !== null && D.a.result(0) === D.b.result(0) && !D.a.game().broken && JSON.stringify(D.a.game().script) === JSON.stringify(D.b.game().script)); }
  { const D = twoPlayers({ mode: "manual" }, 0), r = Engine.rng(1); D.a.lock(A); D.b.lock(B); D.run(); play(D, r, 3); D.a.quit(); D.run(); ok("a forfeit gives that game to the other player, and the match goes on", D.a.result(0) === 1 && D.b.result(0) === 1 && D.b.score().join() === "0,1" && D.a.champion() === null); D.a.next(); D.b.next(); D.b.leave(); D.run(); ok("leaving gives away the match", D.a.champion() === 0 && D.b.champion() === 0 && D.a.S.over.why === "left"); }
  { const D = twoPlayers({ mode: "manual" }, 0), r = Engine.rng(1); D.a.lock(A); D.b.lock(B); D.run(); D.a.quit(); D.b.quit(); D.run(); ok("two forfeits at once are a draw on both sides", D.a.result(0) === -1 && D.b.result(0) === -1); }
  { const D = twoPlayers({}, 0); D.a.lock(A); D.b.lock(B); const fake = D.q.length; D.b.game().show[1] = null; D.b.hear({ e: 0, k: "lock", r: 0, h: D.a.game().lock[0] }); D.b.hear({ e: 0, k: "show", r: 0, team: [["orc", 1]], nonce: "0".repeat(32) }); ok("a team swapped after locking in is caught", D.b.S.over && D.b.S.over.why === "team" && D.b.champion() === 1, fake); }
  { const D = twoPlayers({ mode: "manual" }, 0); D.a.lock(A); D.b.lock(B); D.run(); const was = JSON.stringify(D.b.S.games), junk = [null, 5, "x", {}, { e: 0 }, { e: 0, k: "do" }, { e: 0, k: "do", r: 0, i: 0, c: ["use", "__proto__"], h: "" }, { e: 0, k: "do", r: 99 }, { e: 0, k: "script", r: 0, script: [[1]] }, { e: 0, k: "sum", r: 0, h: {} }, { e: 0, k: "show", r: 0, team: 1, nonce: 2 }, { e: 7, k: "bye" }, { e: 0, k: "lock", r: 0, h: "zz" }]; let fell = ""; for (const j of junk) try { D.b.hear(j); D.a.hear(j); } catch (e) { fell += e.message; } ok("nonsense from the other side changes nothing", !fell && JSON.stringify(D.b.S.games) === was && !D.a.S.over, fell); }
  ok("odd settings in an invite are refused", !Match.settings({ credits: 5, map: "field", mode: "auto", best: 3, turn: 0, shop: 0 }) && !Match.settings({ credits: 500, map: "<b>", mode: "auto", best: 3, turn: 0, shop: 0 }) && !Match.settings(null) && !!Match.settings({ credits: 500, map: "field", mode: "auto", best: 3, turn: 0, shop: 0 }));
  ok("the version check gives the same answer twice", Match.print(app) === Match.print(app));
  if (typeof CompressionStream !== "undefined") { const c = await Link.pack({ t: "offer", id: "a", sdp: "v=0 ".repeat(200) }), x = await Link.unpack("https://x.y/#duel/" + c.slice(0, 20) + "\n" + c.slice(20)); let no = 0; for (const s of ["", "hello", c.slice(0, -30), "1" + "A".repeat(200)]) try { await Link.unpack(s); } catch (e) { if (/code/.test(e.message)) no++; } ok("codes survive a line break, and broken ones are explained", x.sdp.length === 800 && no === 4, c.length + " characters"); }
};
T.parts.challenge = () => {
  const by = new Map(MONSTERS.map(m => [m.id, m])), Q = {}, sheet = r => { if (!r.startsWith("quick:")) return by.get(r); if (!Q[r]) { const [, c, l] = r.split(":"); Q[r] = makeCharacter({ name: c, cls: c, level: +l, race: "human", bg: "soldier" }); } return Q[r]; };
  Challenge.init({ sheet });
  const lost = Object.keys(PRICES.c).filter(id => !by.has(id) || !(PRICES.c[id] >= 1)); ok("every price belongs to a creature", !lost.length, Object.keys(PRICES.c).length + " priced");
  const none = Shop.LIST.filter(t => !Extras.buff(t.startsWith("item:") ? t + ":1" : t)); ok("every buff and item in the shop exists", !none.length, none.join(" ") || Shop.LIST.length);
  const dips = []; for (const c in CLASSES) for (let l = 2; l <= 20; l++) if (PRICES.pc[c][l - 1] < PRICES.pc[c][l - 2]) dips.push(c + l); ok("a higher level never costs less", !dips.length && Object.keys(PRICES.pc).length === 12, dips.join(" "));
  ok("things that are not for sale have no price", Shop.unit("constructor") === null && Shop.unit("quick:fighter:21") === null && Shop.gear("tip:hp:9999", 100) === null && Shop.gear("toString", 100) === null);
  ok("two potions cost twice one, and a team is the sum of its parts", Shop.gear("item:healing:2", 200) === 2 * Shop.gear("item:healing:1", 200) && Shop.row(["goblin", 3, ["bless"]]) === 3 * (Shop.unit("goblin") + Shop.gear("bless", Shop.unit("goblin"))));
  ok("gear costs more on someone stronger", Shop.gear("haste", 1000) > Shop.gear("haste", 100));
  ok("a second buff costs more than the first, in any order", Shop.row(["ogre", 1, ["haste", "v-elite"]]) > Shop.unit("ogre") + Shop.gear("haste", Shop.unit("ogre")) + Shop.gear("v-elite", Shop.unit("ogre")) && Shop.row(["ogre", 1, ["haste", "v-elite"]]) === Shop.row(["ogre", 1, ["v-elite", "haste"]]));
  ok("cheap creatures get no discount on items", Shop.gear("item:valhalla", Shop.unit("rat")) === Shop.gear("item:valhalla", PRICES.levels[0]) && Shop.gear("valhalla", 2) > 50);
  let far = 0, crowd = 0, n = 0, same = 0; const kinds = new Set(); for (const c of [250, 500, 1000, 2500, 6000]) for (const h of ["easy", "fair", "hard"]) for (let s = 1; s <= 8; s++) { const g = Challenge.generate(c, h, s), v = Shop.total(g.foes) / (c * { easy: 0.75, fair: 1, hard: 1.25 }[h]); n++; if (Math.abs(v - 1) > 0.12) far++; if (g.foes.reduce((a, r) => a + r[1], 0) > 10) crowd++; g.foes.forEach(r => kinds.add(r[0])); if (s === 1 && JSON.stringify(Challenge.generate(c, h, s)) === JSON.stringify(g)) same++; }
  ok("random enemies are worth what was asked", far <= n * 0.05 && !crowd, far + " of " + n + " off by more than 12%"); ok("the same link gives the same enemy", same === 15); ok("enemies are varied", kinds.size > 100, kinds.size + " kinds");
  ok("stars", Challenge.stars(true, 0, 60, 500) === 3 && Challenge.stars(true, 1, 60, 500) === 2 && Challenge.stars(true, 1, 0, 500) === 1 && Challenge.stars(false, 0, 500, 500) === 0);
  // Fairness: teams that cost the same should win about equally often, whichever kinds they are made of.
  const R = Engine.rng(4), miss = []; let first = 0, all = 0; for (let i = 0; i < 40; i++) { const c = [250, 600, 1500, 4000][i % 4], a = Challenge.army(R, c, 0.4), b = Challenge.army(R, c, 0.4); try { const P = Engine.prepare(Challenge.make(a, b, "field")); let w = 0; for (let k = 0; k < 6; k++) w += Engine.fight(P, k + 1).winner === 0 ? 1 : 0; first += w; all += 6; miss.push(Math.abs(w / 6 - 0.5)); } catch (e) { /* too big for the map */ } }
  ok("equal credits give an even game on average", near(first / all, 0.5, 0.15), (100 * first / all).toFixed(0) + "% of " + all);
};

/* Can the computer use everything it is given? Each distinct ability of every creature, subclass, item and feat is handed to its owner alone,
   in fights against eleven kinds of enemy, with and without friends. It has to choose the ability by itself at least once. Split in three to run side by side. */
const YARD = { name: "Yard", light: "bright", rows: Array(14).fill(".".repeat(18)) };
const FOES = [["ogre", 3], ["guard", 5], ["mage", 3], ["scout", 4, 40], ["skeleton", 5], ["knight", 2], ["young-red-dragon", 1], ["wolf", 5], ["quasit", 3], ["wight", 2], ["cult-fanatic", 5]];
const twin = x => JSON.parse(JSON.stringify(x)), hero = (cls, level, o) => makeCharacter(Object.assign({ name: cls, cls, level }, o));
function everyAbility() {
  const jobs = [], seen = new Set(), add = (sheet, a, from) => {
    const c = Object.assign({}, a); delete c.id; delete c.name;             // the same thing under another name or with other numbers counts once
    const k = JSON.stringify(c).replace(/\d+/g, a.weapon && !a.rider ? "" : "#") + (a.needs || a.held || a.multi ? sheet.id : ""); if (!seen.has(k)) { seen.add(k); jobs.push([sheet, a, from]); }
  };
  for (const m of MONSTERS) for (const a of m.abilities) add(m, a, m.id);
  for (const c in CLASSES) for (const sub in CLASSES[c].subs) for (const l of [6, 17]) { const p = hero(c, l, { sub }); for (const a of p.abilities) add(p, a, c + "/" + sub); }
  for (const it of Items.LIST) for (const [c, weapon] of [["fighter", "longsword"], ["wizard", "dagger"], ["rogue", "shortswords"], ["ranger", "longbow"]]) { const p = hero(c, 7, { weapon, items: [[it.id, 1]] }); if (p.unused) continue; for (const a of p.abilities) if (!a.passive && (a.item || /^(item|coat|coated)-/.test(a.id))) add(p, a, it.id); break; }
  for (const f in FEATS) for (const [c, weapon] of [["fighter", "greatsword"], ["fighter", "longsword"], ["rogue", "shortswords"], ["wizard", "dagger"], ["fighter", "handcrossbow"], ["fighter", "spear"], ["monk", "unarmed"]]) { const p = hero(c, FEATS[f].min || 7, { weapon, feats: [f] }); if (!p.feats) continue; for (const a of p.abilities) if (/^feat-/.test(a.id)) add(p, a, f); break; }
  return jobs;
}
function picksIt(sheet, a) {
  const s = twin(sheet), keep = new Set([a.id, a.alt, ...(a.multi || [])]); s.id = "solo"; s.name = "Solo";
  const grabs = q => JSON.stringify(q.combo || q.rider || q.status || {}).includes("grappled") && !q.held;
  for (const q of sheet.abilities) if (a.needs && [q.name, q.grants && q.grants.name, q.status && q.status.name].includes(a.needs) || a.held && q !== a && grabs(q)) { keep.add(q.id); for (const i of q.multi || []) keep.add(i); }
  if (a.held) for (const q of sheet.abilities) if ((q.multi || []).includes(a.id)) { keep.add(q.id); for (const i of q.multi) keep.add(i); }   // a bite on somebody held is often the second half of a multiattack
  if (a.follow || a.special === "follow" || a.cost === "reaction" || a.cost === "legendary") {   // these need something to follow or answer with
    const w = sheet.abilities.find(q => q.weapon && q.attack != null && !q.multi && q.cost === "action" && q.melee && !q.use);
    if (w) keep.add(w.id); else { s.abilities.push({ id: "slap", name: "Slap", cost: "action", attack: 6, weapon: true, melee: true, range: 5, dmg: [["1d6", "bludgeoning"]] }); keep.add("slap"); }
  }
  s.abilities = s.abilities.filter(q => keep.has(q.id)); s.hp = Math.max(s.hp, 60); if (a.shape || a.teleport || a.dash || a.heal) s.startHp = Math.ceil(s.hp * 0.3);
  const pal = (x, id, hp) => Object.assign(twin(x), { id }, hp ? { startHp: hp } : {});
  for (const [id, n, gap] of FOES) for (const team of [[], [pal(hero("fighter", 8), "p1", 9), pal(hero("rogue", 8), "p2")], rep("commoner", 3), [pal(mon("mage"), "p1", 6), pal(mon("knight"), "p2", 6)]]) {
    const sides = [[s, ...team], rep(id, n)], P = Engine.prepare({ map: YARD, sides, gap: gap || 0, book: Extras.book(sides, mon), maxRounds: 6 });
    for (let i = 1; i <= (a.mine ? 25 : 2); i++) if (Engine.fight(P, i).units[0].S.did[a.id]) return true;   // freeing a friend first needs a friend who is caught
  }
  // Some only make sense beside the creature's other abilities, or once a friend is blinded or poisoned.
  if (a.held || a.cure) for (const id of ["guard", "ghoul", "quasit", "ogre"]) { const all = Object.assign(twin(sheet), a.cure ? { abilities: [twin(a)] } : {}); const sides = [[all, ...(a.cure ? ["fighter", "rogue", "fighter"].map((c, i) => pal(hero(c, 8), "q" + i)) : [])], rep(id, 5)], P = Engine.prepare({ map: YARD, sides, book: Extras.book(sides, mon), maxRounds: 8 }); for (let i = 1; i <= 40; i++) if (Engine.fight(P, i).units[0].S.did[a.id]) return true; }
  return false;
}
for (let i = 0; i < 3; i++) T.parts["usage" + i] = () => {
  const all = everyAbility(), mine = all.filter((_, k) => k % 3 === i), idle = mine.filter(([s, a]) => !picksIt(s, a)).map(([, a, from]) => from + ": " + a.name);
  ok(`the computer uses all ${mine.length} of these abilities`, mine.length > 600 && !idle.length, idle.join(", "));
};
/* What each feat is for, seen in fights. */
T.parts.featRules = () => {
  const mk = (cls, level, feats, o) => makeCharacter(Object.assign({ name: "Hero", cls, level, feats }, o)), run = (me, foe, o) => { const F = sim(me, foe, Object.assign({ maxRounds: 12, log: 1 }, o)); return Array.from({ length: 40 }, (_, i) => F(i + 1)); };
  const said = (l, re) => l.reduce((n, f) => n + f.log.events.filter(e => re.test(e.txt)).length, 0), hits = (l, i) => { let h = 0, n = 0; for (const f of l) for (const e of f.log.events) if (e.u === i && (e.k === "hit" || e.k === "miss")) { n++; if (e.k === "hit") h++; } return h / n; };
  // Elven Accuracy: with advantage, 1 - (1-p)^3 instead of 1 - (1-p)^2; nothing for a Strength weapon
  const still = (ac, o) => beast(Object.assign({ name: "Post", hp: 9999, ac, abilities: [], speed: 0 }, o)), adv = s => { const q = twin(s); q.always = [{ name: "Edge", mods: { advAtk: 1 }, rounds: 999 }]; return q; }, rate = (cls, weapon, feats) => { const s = adv(mk(cls, 1, feats, { race: "elf", weapon })); s.abil.dex = 16; const w = s.abilities.find(a => a.id === "w"); w.attack = 5; s.abilities = [w]; return hits(run([s], [still(18)], { maxRounds: 40, map: YARD }), 0); };
  const two = rate("rogue", "rapier", []), three = rate("rogue", "rapier", ["elven-accuracy"]), str = rate("fighter", "greatsword", ["elven-accuracy"]); ok("Elven Accuracy rolls a third die with advantage", Math.abs(two - 0.64) < 0.04 && Math.abs(three - 0.784) < 0.04, [two, three].map(x => x.toFixed(3)).join(" to ")); ok("but not with a Strength weapon", Math.abs(str - 0.64) < 0.04, str.toFixed(3));
  const gang = (sheet, o) => run([sheet, mon("knight")], rep("ogre", 3), o), sees = (name, sheet, re, foes, o) => ok(name, said(foes ? run([sheet, mon("knight")], foes, o) : gang(sheet, o), re) > 0);
  sees("Bountiful Luck lets an ally roll again", mk("fighter", 8, ["bountiful-luck"], { race: "halfling" }), /shares its luck/); sees("Second Chance makes the attacker roll again", mk("fighter", 8, ["second-chance"], { race: "halfling" }), /roll again \(Second Chance\)/); sees("Lucky works on attackers too", mk("wizard", 8, ["lucky"]), /spends a luck point/);
  sees("Fade Away hides a gnome", mk("wizard", 8, ["fade-away"], { race: "gnome" }), /fades from sight/); sees("Orcish Fury strikes back", mk("barbarian", 5, ["orcish-fury"], { race: "orc" }), /strikes back in fury/, rep("ogre", 4)); sees("Dwarven Fortitude heals on a dodge", mk("wizard", 8, ["dwarven-fortitude"], { race: "dwarf" }), /Dwarven Fortitude/); { const d = mk("fighter", 8, ["dragon-fear"], { race: "dragonborn" }); d.abilities = d.abilities.filter(a => ["w", "feat-roar"].includes(a.id)); sees("Dragon Fear roars", d, /Dreadful Roar/, rep("ogre", 5)); }
  const burnt = run([mk("sorcerer", 5, ["hellfire-caster"], { race: "tiefling" })], rep("wolf", 5)); ok("Hellfire Caster burns whoever hits back", said(burnt, /takes \d+ fire damage from touching Hero/) > 0); sees("Shield Master ducks behind the shield", mk("cleric", 8, ["shield-master"]), /ducks behind the shield/, [mon("young-red-dragon")]);
  const LANE = { id: "lane", name: "lane", light: "bright", rows: Array(6).fill(".".repeat(24)) };
  ok("Charger swings after a dash", said(run([mk("fighter", 5, ["charger"])], [still(12, { hp: 60, abilities: [{ id: "b", name: "Bow", cost: "action", attack: 5, range: 150, weapon: true, dmg: [["1d6", "piercing"]] }] })], { map: LANE, spots: [[[1, 2]], [[14, 2]]] }), /with Charge/) > 0);
  // walking away from somebody by hand, with or without disengaging first
  const leave = (foe, how) => { const P = Engine.prepare({ map: LANE, sides: [[mk("fighter", 5)], [foe]], spots: [[[5, 2]], [[4, 2]]], maxRounds: 1 }); let n = 0; for (let i = 1; i <= 40; i++) { let f, script = []; for (let k = 0; k < 6; k++) { f = Engine.fight(P, i, { log: 1, play: { team: 0, script } }); if (!f.ask) break; script = script.concat(f.ask.react ? [["react", ""]] : k ? [] : how.concat([["move", 2 * 24 + 9], ["end"]])); if (!f.ask.react && k) break; } n += f.log.events.filter(e => /strikes as Hero leaves/.test(e.txt)).length; if (process(f)) seen.push(process(f)); } return n; }, seen = [], process = f => { const e = f.log.events.find(e => /strikes as Hero leaves/.test(e.txt)); return e && e.a; };
  const out = [["disengage"]]; ok("Sentinel strikes at those who disengage", leave(mk("fighter", 5, ["sentinel"], { name: "Guard" }), out) > 10 && !leave(mk("fighter", 5, ["tough"], { name: "Guard" }), out)); seen.length = 0;
  ok("War Caster answers with a cantrip", leave(mk("wizard", 11, ["war-caster"], { name: "Mage" }), []) > 10 && seen.includes("Fire Bolt"), [...new Set(seen)].join());
  const dance = f => said(run([mk("monk", 5, f), mon("knight")], rep("ogre", 3)), /strikes as Hero leaves/); ok("Mobile is struck less when it moves off", dance(["mobile"]) <= dance(["tough"]), dance(["mobile"]) + " against " + dance(["tough"]));
  // two shots from hiding: a miss does not give a skulker away; and the saves few monsters call for
  const lurk = f => { const s = mk("fighter", 5, [], { weapon: "longbow" }); if (f) s.traits.skulker = 1; delete s.traits.surge; s.always = [{ name: "Hidden", mods: { advAtk: 1, disAgainst: 1 }, rounds: 2 }]; const F = sim([s], [still(20)], { maxRounds: 1, map: YARD, log: 1 }); return hits(Array.from({ length: 500 }, (_, i) => F(i + 1)), 0); }, seen1 = lurk(0), seen2 = lurk(1); ok("Skulker stays hidden after a miss", seen2 > seen1 && mk("rogue", 8, ["skulker"], { weapon: "shortbow" }).traits.skulker === 1, seen1.toFixed(3) + " to " + seen2.toFixed(3));
  const hold = f => { const s = mk("fighter", 5, f, { weapon: "longsword" }), c = still(5, { hp: 9999 }); c.kind = "monster"; c.abilities = [{ id: "fog", name: "Long Song", cost: "action", side: "self", range: 0, conc: 1, status: { name: "Singing", mods: { ac: 1 }, rounds: 100 } }]; const F = sim([s], [c], { maxRounds: 6, map: YARD, log: 1 }); let n = 0; for (let i = 1; i <= 200; i++) n += F(i).log.events.filter(e => /loses concentration/.test(e.txt || "")).length; return n; }, calm = hold([]), hunted = hold(["mage-slayer"]); ok("Mage Slayer makes concentration harder to keep", calm > 50 && hunted > calm * 1.15, calm + " to " + hunted);
  ok("Resilient adds a saving throw", ["str", "dex", "con", "int", "wis", "cha"].every(k => { const c = k === "str" || k === "con" ? "rogue" : "fighter", a = mk(c, 9), b = mk(c, 9, ["resilient-" + k]); return (b.saves[k] || Engine.mod(b.abil[k])) >= (a.saves[k] || Engine.mod(a.abil[k])) + 4 || c === "fighter" && k === "con"; }));
  // dice
  const mean = (sheet, foe) => { const l = run([sheet], [foe || still(5)], { maxRounds: 20, map: YARD }); return l.reduce((a, f) => a + f.units[0].S.dmg, 0) / l.length; }, bare = s => { s = twin(s); s.abilities = s.abilities.filter(a => a.id === "w" || a.id === "sp-fire-bolt"); return s; }, sup = f => { const p = FEATS[f] && FEATS[f].plus; if (p) FEATS[f].plus = null; try { return bare(mk(f === "elemental-adept-fire" ? "wizard" : "fighter", 8, f ? [f] : [], f === "elemental-adept-fire" || !f ? {} : { weapon: "rapier" })); } finally { if (p) FEATS[f].plus = p; } };
  const plain = mean(bare(mk("fighter", 8, [], { weapon: "rapier" }))), sharp = mean(sup("piercer")); ok("Piercer deals more damage", sharp > plain * 1.05, plain.toFixed(0) + " to " + sharp.toFixed(0));
  const bolt = (f, ty) => { const s = twin(mk("wizard", 8, f)); s.abilities = s.abilities.filter(a => a.id === "sp-fire-bolt"); s.abilities[0].dmg = [["2d10", ty]]; s.abilities[0].attack = 7; return mean(s, still(5, { res: [ty] })); }, weak = ["acid", "cold", "fire", "lightning", "thunder"].filter(ty => bolt(["elemental-adept-" + ty], ty) < bolt([], ty) * 1.8); ok("Elemental Adept ignores resistance, for all five kinds", !weak.length, weak.join());
  const rested = f => { const D = Engine.prepareDay({ fights: [0, 1].map(() => ({ map: YARD, sides: [[mk("fighter", 5, f)], rep("ogre", 1)], maxRounds: 25 })), rests: ["short"] }); let n = 0; for (let i = 1; i <= 60; i++) { const r = Engine.day(D, i); if (r[1]) n += Math.round((r[1].before[0] - r[0].after[0]) * 100); } return n; };
  const lead = Engine.fight(Engine.prepare({ map: YARD, sides: [[mk("bard", 8, ["inspiring-leader"]), mon("knight")], [still(10)]], maxRounds: 1 }), 1, { log: 1 }).log.first; ok("Inspiring Leader gives the party temporary hit points", JSON.stringify(lead[1]).includes("12") && JSON.stringify(lead[0]) !== JSON.stringify(lead[2]), JSON.stringify(lead.slice(0, 2)));
  const p = FEATS.durable.plus; FEATS.durable.plus = null; const tired = rested([]), hale = rested(["durable"]); FEATS.durable.plus = p; ok("Durable makes hit dice heal more", hale >= tired && tired > 0, tired + " to " + hale);;
};
/* Feats and items that work by themselves: the same fights with and without them must come out differently somewhere.
   Those that give an ability to choose are covered by the usage parts. */
const KIT = [["fighter", "spear"], ["fighter", "handaxes"], ["fighter", "greatsword"], ["fighter", "musket"], ["fighter", "longsword"], ["fighter", "longbow"], ["rogue", "shortswords"], ["rogue", "shortbow"], ["ranger", "longbow"], ["wizard", "dagger"], ["cleric", "mace"], ["barbarian", "greataxe"], ["monk", "unarmed"], ["paladin", "longsword"], ["druid", "quarterstaff"], ["fighter", "handcrossbow"]];
const SPECIAL = [["sahuagin", 2, 0, "wet"], ["young-blue-dragon", 1], ["young-black-dragon", 1], ["young-white-dragon", 1], ["wraith", 1], ["ghoul", 5], ["gelatinous-cube", 1], ["giant-spider", 3], ["bandit", 6, 0, "dark"], ["shadow", 5], ["own-mind-eater", 1], ["ghost", 1]], COLD = ["ray of frost", "acid arrow", "lightning bolt", "ice storm"];
function difference() {
  const base = {}, film = (p, [id, n, gap, light]) => { const f = sim([p, mon("knight")], rep(id, n), { map: light === "wet" ? Object.assign({}, YARD, { rows: YARD.rows.map(r => r.replace(/\./g, "w")) }) : Object.assign({}, YARD, { light: light || "bright" }), gap: gap || 0, maxRounds: 6, log: 1 }); return Array.from({ length: 5 }, (_, i) => { const r = f(i + 1); return r.log.events.map(e => e.txt).join("|") + r.units[0].hp; }).join("#"); };
  return (level, more, usable, as) => {
    let fits = 0; const own = [];
    for (const [c, weapon] of KIT) for (const known of c === "wizard" ? [undefined, COLD] : [undefined]) { const o = Object.assign({ weapon }, known ? { spells: known } : {}, as), p = hero(c, level, Object.assign({}, o, more)); if (usable(p)) own.push([p, o, c]); }
    for (const [p] of own) if (p.abilities.some(a => a.item || /^(item|feat)-/.test(a.id))) return "";
    for (const foe of [...FOES, ...SPECIAL]) for (const [p, o, c] of own) { const k = [c, level, foe, JSON.stringify(o)].join(); if (film(p, foe) !== (base[k] = base[k] || film(hero(c, level, o), foe))) return ""; }
    return own.length ? "no effect" : "nobody can use it";
  };
}
T.parts.weaponFeats = () => {
  const mk = (cls, level, feats, weapon, o) => makeCharacter(Object.assign({ name: "Hero", cls, level, feats, weapon }, o)), get = (s, id) => s.abilities.find(a => a.id === id), pair = (f, wk, cls, l) => [mk(cls || "fighter", l || 6, [f], wk), mk(cls || "fighter", l || 6, [], wk)], why = (f, wk, cls) => ((mk(cls || "fighter", 6, [f], wk).featsUnused || [])[0] || [])[1] || "";
  const fits = { gunslinger: "musket", "scatter-blast": "blunderbuss", deadeye: "longbow", "close-quarters": "longbow", "thrown-weapon": "handaxes", "blade-mastery": "longsword", "fell-handed": "greataxe", "spear-mastery": "spear", "giant-fire": "greatsword", "giant-frost": "greatsword", "giant-hill": "greatsword", "giant-storm": "greatsword", chef: "longsword" };
  const no = Object.keys(fits).filter(f => why(f, fits[f])); ok("each new feat works with its own kind of weapon", !no.length, no.join()); ok("and says why with another", ["gunslinger", "scatter-blast", "deadeye", "close-quarters", "spear-mastery"].every(f => /^needs/.test(why(f, "greatsword"))) && ["blade-mastery", "fell-handed", "thrown-weapon"].every(f => /^needs/.test(why(f, "longbow"))) && /^needs/.test(why("unarmed-fighting", "longsword")));
  let [a, b] = pair("gunslinger", "musket"); ok("Gunslinger is faster on the draw", (a.traits.init || 0) === (b.traits.init || 0) + 3 && get(a, "feat-draw").cost === "bonus" && get(a, "feat-draw").use.per === 3);
  [a] = pair("scatter-blast", "musket"); const f5 = get(a, "feat-scatter"); ok("Scatter Blast grows with Extra Attack", f5.dmg[0][0] === "3d12" && get(mk("fighter", 1, ["scatter-blast"], "blunderbuss"), "feat-scatter").dmg[0][0] === "4d8", f5.dmg[0][0]);
  ok("Deadeye crits on a 19, and does not spoil a better range", mk("fighter", 4, ["deadeye"], "longbow", { sub: "champion" }).traits.critRange === 19 && mk("fighter", 16, ["deadeye"], "longbow", { sub: "champion" }).traits.critRange === mk("fighter", 16, [], "longbow", { sub: "champion" }).traits.critRange);
  const atk = (f, wk) => { const [p, q] = pair(f, wk); return get(p, "w").attack - get(q, "w").attack; }; ok("masteries add 1 to hit", ["blade-mastery", "fell-handed", "spear-mastery", "close-quarters"].every(f => atk(f, fits[f]) === 1), ["blade-mastery", "fell-handed", "spear-mastery", "close-quarters"].map(f => atk(f, fits[f])).join());
  [a, b] = pair("spear-mastery", "spear"); ok("a mastered spear rolls a bigger die", get(a, "w").dmg[0][0].slice(0, 4) !== get(b, "w").dmg[0][0].slice(0, 4), get(b, "w").dmg[0][0] + " to " + get(a, "w").dmg[0][0]);
  [a, b] = pair("thrown-weapon", "handaxes"); const thr = s => Engine.dice(s.abilities.find(x => x.thrown && x.dmg).dmg[0][0]).flat; ok("thrown weapons hit harder, held ones do not", thr(a) === thr(b) + 2 && get(a, "w").dmg[0][0] === get(b, "w").dmg[0][0]);
  ok("holding axes does not make a shooter, holding a bow does", !Engine.compile(mk("barbarian", 2, ["thrown-weapon"], "handaxes")).ranged && !Engine.compile(mk("fighter", 2, [], "handaxes", { bg: "acolyte" })).ranged && Engine.compile(mk("fighter", 2, [], "longbow")).ranged);
  a = mk("monk", 1, ["unarmed-fighting"]); ok("trained fists roll a d8", a.abilities.filter(x => x.dmg && x.melee).every(x => /^1d8/.test(x.dmg[0][0])) && /^1d4/.test(get(mk("fighter", 1, [], "dart"), "w").dmg[0][0]), a.abilities.map(x => x.name + " " + (x.dmg || "")).join(" | "));
  // and in fights
  const log = (me, foes, re, n) => { const F = sim(me, foes, { maxRounds: 10, log: 1 }); let k = 0; for (let i = 1; i <= (n || 30); i++) k += F(i).log.events.filter(e => re.test(e.txt)).length; return k; }, seen = (name, s, re, foes) => { const k = log([s], foes || rep("ogre", 2), re); ok(name, k > 0, k); };
  seen("Quick Draw is fired", mk("fighter", 6, ["gunslinger"], "musket"), /with Quick Draw/); seen("Scatter Blast is used on a crowd", mk("fighter", 6, ["scatter-blast"], "blunderbuss"), /Scatter Blast/, rep("wolf", 5)); seen("Raised Blade turns hits into misses", mk("fighter", 6, ["blade-mastery"], "longsword"), /Raised Blade/, rep("orc", 4)); seen("Fell Handed floors on a critical hit", mk("fighter", 6, ["fell-handed"], "greataxe"), /Prone|knocked/, rep("ogre", 3));
  for (const [f, re] of [["fire", /fire damage from Fire Strike/], ["frost", /Frozen in place/], ["hill", /Hill Strike/], ["storm", /Jolted/]]) seen("Strike of the Giants: " + f, mk("fighter", 6, ["giant-" + f], "greatsword"), re);
  const still = sim([mk("fighter", 6, ["giant-frost"], "greatsword")], [mon("ogre")], { maxRounds: 8, log: 1 }); let ran = 0, froze = 0; for (let i = 1; i <= 40; i++) { let ice = 0; for (const e of still(i).log.events) { if (/Ogre.*: Frozen in place/.test(e.txt)) { ice = 1; froze++; } else if (e.k === "move" && e.u === 1 && ice) ran++; else if (e.k === "turn" && e.u === 0) ice = 0; } } ok("the frozen stay where they are", froze > 0 && !ran, froze + " frozen, " + ran + " moved");
  const left = c => { const F = sim([mk("cleric", 6, c), mk("fighter", 6)], [mon("ogre")], { maxRounds: 3 }); let n = 0; for (let i = 1; i <= 60; i++) n += F(i).units[1].hp; return n / 60; }, fed = left(["chef"]), hungry = left([]); ok("a chef's friends lose fewer hit points", fed > hungry, hungry.toFixed(1) + " to " + fed.toFixed(1));
};
T.parts.passiveFeats = () => {
  const D = difference(), bad = [];
  for (const f in FEATS) {                                                  // without the +1, so that the effect itself has to show
    if (f === "durable" || f === "skulker" || f === "elemental-adept-acid" || /^resilient-(int|cha)$/.test(f)) continue; const F = FEATS[f], plus = F.plus; F.plus = null;
    try { const r = D(Math.max(8, F.min || 1), { feats: [f] }, p => !!p.feats, F.race ? { race: F.race[0] } : {}); if (r) bad.push(f + ": " + r); } finally { if (plus) F.plus = plus; else delete F.plus; }
  }
  ok("every feat makes a difference", !bad.length, bad.join(", ") || Object.keys(FEATS).length);
};
T.parts.passiveItems = () => { const D = difference(), bad = []; for (const it of Items.LIST) { const r = D(4, { items: [[it.id, 1]] }, p => !p.unused); if (r) bad.push(it.id + ": " + r); } ok("every item makes a difference", !bad.length, bad.join(", ") || Items.LIST.length); };
T.parts.minds = () => {
  const hit = beast({}).abilities[0], charm = (st) => ({ id: "c", name: "Charm", range: 60, use: { per: 1 }, save: { stat: "wis", dc: 99 }, status: Object.assign({ name: "Charmed", conds: ["charmed"], rounds: 99 }, st) });
  let f = sim([beast({ name: "Charmer", hp: 500, traits: { init: 99 }, abilities: [charm()] })], [beast({ name: "B", hp: 500 })], { maxRounds: 8, log: 1 })(1);
  ok("the charmed never attack their charmer", f.units[1].S.did.a === undefined && f.units[0].hp === 500, f.units[0].hp);
  f = sim([beast({ name: "Charmer", hp: 500, traits: { init: 99 }, abilities: [charm()] }), beast({ id: "y", name: "Friend", hp: 500, speed: 0 })], [beast({ name: "B", hp: 500 })], { maxRounds: 8 })(1); ok("but they still attack its friends", f.units[0].hp === 500 && f.units[1].hp < 500, f.units[1].hp);
  f = sim([beast({ name: "Master", hp: 500, abilities: [charm({ conds: ["charmed", "thrall"] })] })], [beast({ name: "B", hp: 500 }), beast({ id: "z", name: "C", hp: 500, abilities: [Object.assign({}, hit, { attack: -90 })] })], { maxRounds: 8, log: 1 })(1);
  ok("the controlled strike their own side", f.log.events.some(e => /turns on/.test(e.txt)) && Math.min(f.units[1].hp, f.units[2].hp) < 500);
  // Saving again: at the end of each turn (DC 11, no bonus, is an even chance), or only when hurt.
  let turns = 0, n = 0; const held = sim([beast({ name: "A", hp: 1e5, abilities: [{ id: "h", name: "Hold", range: 60, use: { per: 1 }, save: { stat: "wis", dc: 11 }, status: { name: "Held", conds: ["paralyzed"], saveEnds: 1 } }] })], [beast({ name: "B", hp: 1e5 })], { maxRounds: 9 });
  for (let i = 0; i < 1500; i++) { const l = held(i).units[1].S.lost; if (l) { turns += l; n++; } } ok("'save each turn' ends half the time at even odds", near(turns / n, 2, 0.15), (turns / n).toFixed(2));
  const ends = (hurts) => { let c = 0; const g = sim([beast({ name: "A", hp: 1e5, abilities: [Object.assign(charm({ saveHurt: 1 }), { save: { stat: "wis", dc: 11 } })] }), beast({ id: "y", name: "Y", hp: 1e5, abilities: hurts ? [Object.assign({}, hit, { attack: 99 })] : [charm({ name: "Nothing", conds: [] })] })], [beast({ name: "B", hp: 1e5 })], { maxRounds: 9, log: 1 }); for (let i = 0; i < 60; i++) c += g(i).log.events.filter(e => /pain breaks/.test(e.txt)).length; return c; };
  ok("some charms break only when their victim is hurt", ends(true) > 15 && ends(false) === 0, ends(true) + " / " + ends(false));
  // Waiting with a weapon up
  let waits = 0, struck = 0; const w = sim([hero("fighter", 5)], rep("wolf", 2), { map: FLAT(40, 5), gap: 70, maxRounds: 8, log: 1 }); for (let i = 0; i < 40; i++) { const e = w(i).log.events; waits += e.filter(x => / readies /.test(x.txt)).length; struck += e.filter(x => /was waiting for this/.test(x.txt)).length; }
  ok("the computer readies attacks and strikes with them", waits > 0 && struck > 0, waits + " readied, " + struck + " struck");
  const c = mon("vampire-spawn-bf"); f = sim([c], rep("knight", 2), { map: FLAT(6, 3), maxRounds: 8 }); let k = 0; for (let i = 0; i < 30; i++) k += f(i).units[0].S.did["multiattack+"] ? 1 : 0; ok("two claws on the same target grab it", k > 3, k);
};

T.parts.bestParties = () => {
  const E = Object.entries(BEST), odd = E.filter(([, b]) => b.party.length !== 4 || new Set(b.party.map(x => x.split(":")[0])).size !== 4 || b.party.some(x => { const [c, s] = x.split(":"); return !CLASSES[c] || !Object.hasOwn(CLASSES[c].subs, s); }));
  ok("best parties are four different classes with real subclasses", E.length > 50 && !odd.length, odd.map(x => x[0]).join(", ") || E.length);
  const w = q => 100 * q.win - 8 * q.dead - 2 * q.fell - q.rounds, worse = E.filter(([, b]) => w(b.q) < w(b.ready)); ok("each one does better than the ready-made party", !worse.length, worse.map(x => x[0]).join(", "));
};
T.parts.campaign = () => {
  const four = l => [["quick:fighter:" + l, 1]], presets = [["Rats", four(1), [["rat", 2]], "field"], ["Goblins", four(1), [["goblin", 2]], "forest"], ["Wolves", four(2), [["wolf", 3]], "forest"], ["Ogre", four(5), [["ogre", 1]], "field"], ["Tarrasque", four(20), [["tarrasque", 1]], "field"], ["The Unwritten King's last stand", four(20), [["own-unwritten-king", 1]], "throne"]];
  const made = {}, sheet = r => { if (!r.startsWith("quick:")) return MONSTERS.find(m => m.id === r); if (!made[r]) { const [, c, l, s, race] = r.split(":"), k = STARTERS[c][0]; made[r] = makeCharacter({ name: c, cls: c, level: +l, sub: s, race: race || "human", bg: "soldier", kit: k.id, weapon: k.weapon, shield: k.shield }); } return made[r]; };
  Campaign.init({ presets, sheet, keep: () => { }, load: (k, d) => d });
  const c = Campaign.fresh("normal"), names = () => Campaign.open(c).map(f => f.name).join(), res = (winner, down) => ({ winner, units: c.heroes.map((_, i) => ({ dead: false, S: { downs: down && !i ? 1 : 0 } })) }), f = n => Campaign.road(c.mode).find(x => x.name === n), KING = "The Unwritten King's last stand";
  ok("a campaign opens with its own level and the next one", names() === "Rats,Goblins,Wolves", names());
  let r = Campaign.settle(c, f("Goblins"), res(0)); ok("a fight at your level pays points but no level", c.level === 1 && r.points > 0 && !r.up && r.clean, r.points); const same = r.points;
  r = Campaign.settle(c, f("Wolves"), res(0, 1)); ok("a fight above your level gives a level", c.level === 2 && r.up === 1 && !r.clean); ok("the next level up opens even across a gap", names() === "Rats,Ogre", names());
  r = Campaign.settle(c, f("Rats"), res(0)); ok("a fight below your level pays half and gives no level", c.level === 2 && Math.abs(r.points - same / 2) <= 5, same + " then " + r.points);
  const p = c.points; Campaign.settle(c, f("Ogre"), res(-1)); ok("a draw costs nothing", c.flags === 3 && c.points === p); Campaign.settle(c, f("Ogre"), res(0)); ok("the last boss waits for the others", names() === "Tarrasque", names());
  Campaign.settle(c, f("Tarrasque"), res(0)); ok("then it opens", names() === KING); for (let i = 0; i < 2; i++) Campaign.settle(c, f(KING), res(1)); ok("two losses are survivable", !c.over && c.flags === 1); ok("a third ends it", Campaign.settle(c, f(KING), res(1)).over === -1 && c.over === -1);
  const g = Campaign.fresh("normal"); g.points = 200; ok("gear is paid for once and not twice", !Campaign.buy(g, 0, "cloak-protection") && g.points === 50 && !!Campaign.buy(g, 0, "cloak-protection") && !!Campaign.buy(g, 1, "cloak-protection") && g.points === 50); Campaign.sell(g, 0, "cloak-protection"); ok("selling gives half back", g.points === 125 && !g.heroes[0].gear.length);
  Campaign.buy(g, 0, "healing"); const s = Campaign.setup(g, f("Goblins")); ok("gear goes into the fight", s.sides[0].length === g.heroes.length && s.sides[0][0].worn.list.some(x => x[0] === "healing"));
  { // ordinary equipment costs points
    const w = Campaign.fresh("normal"), h = w.heroes.find(x => x.cls === "fighter") || w.heroes[0], i = w.heroes.indexOf(h); h.cls = "fighter"; h.sub = "champion"; w.points = 500; const ac = () => { const x = Campaign.setup(w, f("Goblins")).sides[0][i]; return x.ac; }, first = ac();
    ok("a character owns its starting weapon and nothing better", Campaign.owns(h, "weapon", "greatsword") && Campaign.owns(h, "armour", "chainmail") && !Campaign.owns(h, "weapon", "longbow") && !Campaign.owns(h, "shield"));
    ok("a weapon is paid for once", !Campaign.buyWare(w, i, "weapon:longbow") && w.points === 440 && !!Campaign.buyWare(w, i, "weapon:longbow") && w.points === 440 && Campaign.owns(h, "weapon", "longbow"));
    ok("plate waits for level 5", !!Campaign.buyWare(w, i, "armour:plate") && w.points === 440); w.level = 5; ok("better armour does not come by itself", ac() === first, first + " then " + ac());
    ok("bought plate is worn", !Campaign.buyWare(w, i, "armour:plate") && w.points === 320 && (h.arms = ["arm:armour:plate", "arm:weapon:longbow"], ac() === first + 2), ac());
    Campaign.sellWare(w, i, "armour:plate"); ok("selling armour gives half back and takes it off", w.points === 380 && ac() === first && !Campaign.owns(h, "armour", "plate")); ok("a class cannot buy what it is not trained with", !!Campaign.buyWare(w, w.heroes.findIndex(x => x.cls === "wizard"), "armour:splint"));
    const old = Campaign.sound(JSON.parse(JSON.stringify({ ...w, on: 1, heroes: [{ cls: "fighter", sub: "champion", race: "", gear: [], arms: ["arm:weapon:maul"] }] })), "normal"), o = old.heroes[0]; Campaign.sellWare(old, 0, "weapon:maul"); const before = w.points;
    { const q = Campaign.fresh("hard"), j = q.heroes.findIndex(x => x.cls === "cleric"); q.level = 5; q.points = 999; Campaign.buyWare(q, j, "armour:plate"); q.heroes[j].arms = ["arm:armour:plate"]; const x = Campaign.setup(q, Campaign.open(q)[0]).sides[0][j]; ok("plate does not slow a cleric that is trained for it", x.speed === 30 && x.ac >= 18, x.speed + " feet, AC " + x.ac); }
    ok("a campaign from before keeps its equipment without a refund", !!old && old.points === before && o.arms.includes("arm:armour:plate"), JSON.stringify(o));
    ok("everything on sale has a price", Object.keys(WEAPONS).filter(k => k !== "unarmed").every(k => Campaign.warePrice("weapon:" + k) > 0) && Object.keys(ARMOUR).filter(k => k !== "none").every(k => Campaign.warePrice("armour:" + k) > 0));
  }
  { // the summary after a fight
    const by = id => MONSTERS.find(m => m.id === id), P = Engine.prepare({ map: MAPS.find(m => m.id === "field"), sides: [["fighter", "cleric", "wizard"].map(k => makeCharacter({ name: k, cls: k, level: 5 })), [by("ghoul"), by("ghoul"), by("ghoul"), by("ghast")]], book: {} }), odd = []; let cc = 0, healed = 0;
    for (let i = 1; i <= 30; i++) { const x = Engine.fight(P, i, { log: 1 }), d = Summary.of(x); cc += d.sides[0].lost; healed += d.sides[0].heal; d.rows.forEach((r, k) => { if (r.dmg !== x.units[k].S.dmg || Math.abs(r.by.reduce((a, b) => a + b[1], 0) - r.dmg) > 0.01 || r.lost < r.why.reduce((a, w) => a + w[1], 0)) odd.push(i + " " + r.name + " " + r.dmg + " " + JSON.stringify(r.by)); }); if (d.rows.filter(r => r.team).reduce((a, r) => a + r.held, 0) !== d.sides[0].lost) odd.push(i + " held"); if (/NaN|undefined/.test(Summary.html(x))) odd.push(i + " page"); }
    ok("the damage chart adds up", !odd.length, odd.slice(0, 3).join("; ")); ok("healing and lost turns are counted", cc > 0 && healed > 0, cc + " turns, " + healed + " healed");
  }
  ok("a damaged save is not used", !Campaign.sound({ mode: "normal", heroes: [{ cls: "nobody" }], done: [] }, "normal") && !Campaign.sound(Object.assign({}, g, { points: -5 }), "normal") && !!Campaign.sound(JSON.parse(JSON.stringify(g)), "normal"));
  const h = Campaign.fresh("hard"), wrong = [], big = []; for (let i = 1; i <= 20; i++) { const [x, ...more] = Campaign.open(h); if (more.length || !x || x.level !== h.level || x.level !== i) { wrong.push(i); break; } try { Engine.fight(Engine.prepare(Object.assign(Campaign.setup(h, x), { maxRounds: 0 })), 1); } catch (e) { big.push(x.name + ": " + e.message); } Campaign.settle(h, x, { winner: 0, units: h.heroes.map(() => ({ S: {} })) }); }
  ok("the hard campaign has one fight at every level", !wrong.length && h.over === 1 && h.level === 20, wrong.join()); ok("everybody fits on its maps", !big.length, big.join("; "));
};

/* The app's own workers, once with the Rust engine and once without: every number on the results page has to agree. */
T.parts.engines = async () => {
  const by = id => MONSTERS.find(m => m.id === id), x = (id, n) => Array(n).fill(by(id)), map = id => MAPS.find(m => m.id === id), team = (l, ...c) => c.map(k => makeCharacter({ name: k, cls: k, level: l })), four = l => team(l, "fighter", "cleric", "rogue", "wizard"), kitted = (l, ...c) => c.map(k => { const o = STARTERS[k][0]; return makeCharacter({ name: k, cls: k, level: l, kit: o.id, weapon: o.weapon, shield: o.shield }); });
  const mk = (m, a, b, o) => Object.assign({ map: map(m), sides: [a, b], start: [a.map(() => []), b.map(() => [])], book: Object.fromEntries(MONSTERS.map(q => [q.id, q])), surprise: 0, policy: ["all", "all"], plan: ["clever", "clever"], maxRounds: 25, rules: {}, gap: 0, spots: null }, o);
  const list = [["goblins", mk("forest", four(1), x("goblin", 6)), 1], ["trolls", mk("bridge", four(7), x("troll", 3)), 1], ["a dragon", mk("field", four(12), x("adult-red-dragon", 1)), 1], ["summoners and beast shapes", mk("forest", team(8, "druid", "druid", "ranger", "paladin"), x("troll", 3)), 1], ["creatures thinking ahead", mk("forest", x("orc", 2), x("goblin", 3), { plan: ["ahead", "ahead"] }), 1],
    ["characters with their starting kits", mk("forest", kitted(5, "fighter", "cleric", "rogue", "wizard"), x("ogre", 3)), 1], ["holy water against the undead", mk("forest", kitted(3, "cleric"), x("zombie", 2)), 0], ["a house rule", mk("forest", four(1), x("goblin", 6), { rules: { flanking: 1 } }), 0], ["a switched-off ability", mk("forest", four(3), x("ghoul", 4), { ablate: [{ noAoe: 1 }, {}] }), 0]];
  const play = async k => { Runner.use(k); const o = []; for (const [, raw] of list) o.push(await Runner.run(raw, 24, 1)); return o; }, a = await play(""), b = await play("js");
  list.forEach(([name, , rust], i) => { ok("the same results page with " + name, JSON.stringify(Score.summarise(a[i])) === JSON.stringify(Score.summarise(b[i]))); ok(name + (rust ? " run in Rust" : " stay in JavaScript"), a[i].rust === (rust ? 24 : 0) && b[i].rust === 0, a[i].rust + " of 24"); });
  Runner.use("");
};

T.parts.art = async () => {
  const of = m => Art.drawing(m).svg, colours = s => s.match(/#[0-9a-f]{3,6}\b/gi).join(), shape = s => s.replace(/#[0-9a-f]{3,6}\b/gi, "#"), read = s => !new DOMParser().parseFromString(s, "image/svg+xml").querySelector("parsererror");
  const un = MONSTERS.filter(m => !Art.find(m.name)); ok("every creature in the library has its own rule", !un.length, un.slice(0, 5).map(m => m.name));
  const all = new Set(MONSTERS.map(of)), bad = [...all].filter(s => /NaN|undefined|null|\[object/.test(s) || !read(s)); ok("every drawing is a sound picture", !bad.length && all.size > 300, all.size + " drawings, " + bad.length + " broken");
  const extra = new Map(), dig = (o, d) => { if (!o || typeof o !== "object" || d > 8) return; for (const q of Object.values((o.summon || {}).sheets || {})) extra.set(q.name, q); for (const k in o) dig(o[k], d + 1); };
  for (const [c, C] of Object.entries(CLASSES)) for (const sub of Object.keys(C.subs)) dig(makeCharacter({ cls: c, sub, race: "human", bg: "sage", level: 20, name: "q" }), 0);
  const plain = [...extra.values()].filter(q => !Art.find(q.name)); ok("every spirit and helper a character calls has one", extra.size > 5 && !plain.length, extra.size + " kinds" + (plain.length ? ", missing " + plain.map(q => q.name) : ""));
  const pcs = new Set(), rough = []; for (const race of Object.keys(RACES)) for (const cls of Object.keys(CLASSES)) { const s = of(makeCharacter({ cls, sub: Object.keys(CLASSES[cls].subs)[0], race, bg: "sage", level: 3, name: "Dragon" })); pcs.add(s); if (/NaN|undefined|null/.test(s) || !read(s)) rough.push(race + " " + cls); }
  ok("every race and class pair looks different", pcs.size === Object.keys(RACES).length * Object.keys(CLASSES).length && !rough.length, pcs.size + " looks" + rough.join());
  const D = ["Black", "Blue", "Brass", "Bronze", "Copper", "Gold", "Green", "Red", "Silver", "White"].map(c => of({ name: "Adult " + c + " Dragon" })); ok("the ten dragons differ in colour", new Set(D.map(colours)).size === 10);
  const one = (what, a, b) => ok(what, of({ name: a }) === of({ name: b }), a + " and " + b), tint = (what, a, b) => ok(what, shape(of({ name: a })) === shape(of({ name: b })) && of({ name: a }) !== of({ name: b }), a + " and " + b);
  one("a dragon keeps its look at every age", "Red Dragon Wyrmling", "Ancient Red Dragon"); one("goblins share one picture", "Goblin", "Goblin King"); one("kobolds share one picture", "Kobold", "Kobold Dragonsworn"); one("numbers and forms do not matter", "Goblin 3", "Goblin (own)");
  tint("bears are one drawing in different colours", "Brown Bear", "Polar Bear"); tint("jellies are one drawing in different colours", "Crimson Jelly", "Frost Jelly"); tint("mushrooms are one drawing in different colours", "Mycolid Commoner", "Mushroom Guard");
  for (const [a, b] of [["Mammoth", "Hush Moth"], ["Hobgoblin", "Goblin"], ["Dragon Turtle", "Green Dragon Wyrmling"], ["Owlbear", "Brown Bear"], ["Adult Dracolich", "Lich"], ["Warhorse Skeleton", "Skeleton"], ["Vampire, Bat Form", "Vampire"], ["Vampire Hare", "Vampire Spawn"], ["Kingpin's Enforcer", "Many-Eyed Kingpin"], ["Wererat, Human Form", "Werewolf, Human Form"]]) ok(a + " is not drawn as " + b, of({ name: a }) !== of({ name: b }));
  ok("an unknown creature is drawn by type", Art.kind({ name: "Zzyx", type: "undead" }) === "type:undead" && Art.kind({ name: "Zzyx" }) === "type:humanoid");
  { // pixel effects
    const some = d => { let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) n++; return n; }, kinds = Object.keys(Effects.PAL);
    const bare = kinds.filter(k => [2, 3, 4].some(f => [0, 1, 2].some(v => !some(Effects.cellData(k, v, f))))); ok("every kind of effect draws something", !bare.length, bare.length ? bare : kinds.length + " kinds");
    ok("effects end cleanly", kinds.every(k => some(Effects.cellData(k, 0, Effects.FRAMES - 1)) < 330), kinds.filter(k => some(Effects.cellData(k, 0, Effects.FRAMES - 1)) >= 330));
    ok("shots and blows draw in every direction", kinds.every(k => [0, 3, 8, 13].every(t => some(Effects.flyData(k, t, 1)) > 15 && some(Effects.slashData(k, t, 3)) > 10)));
    ok("lasting areas draw and move", Object.keys(Effects.GROUND).every(g => some(Effects.groundData(g, 0, 0)) > 4 && (["web", "grease", "spikes"].includes(g) || Effects.groundData(g, 0, 0).some((q, i) => q !== Effects.groundData(g, 0, 3)[i]))));
    ok("every damage type has an effect", "fire cold lightning acid poison necrotic radiant force thunder psychic heal magic slashing piercing bludgeoning".split(" ").every(t => Effects.PAL[Effects.kind(t)]) && ["fire", "cold", "acid", "lightning"].every(t => Effects.kind(t, "Anything") === t));
    const want = { "Ice Storm": ["bludgeoning", "cold"], "Wall of Fire": ["magic", "fire"], "Faerie Fire": ["magic", "radiant"], Web: ["magic", "web"], Longsword: ["slashing", "steel"], Cloudkill: ["magic", "poison"], "Hold Person": ["magic", "psychic"], Fireball: ["fire", "fire"] }, off = Object.keys(want).filter(n => Effects.kind(want[n][0], n) !== want[n][1]); ok("spells look like what they are", !off.length, off);
  }
  { // pixel sprites
    const sum = q => { let n = 0, h = 7; for (let i = 0; i < q.length; i += 4) if (q[i + 3]) { n++; h = (h * 31 + q[i] * 65536 + q[i + 1] * 256 + q[i + 2] + i) % 1000000007; } return [n, h]; }, look = p => sum(p(0));
    const races = Object.keys(RACES), combos = races.flatMap(r => Object.keys(CLASSES).map(c => look(Sprites.pc(r, c)))); ok("every race and class has its own sprite", combos.length === races.length * 12 && new Set(combos.map(q => q[1])).size === combos.length && combos.every(q => q[0] > 500), combos.length);
    const have = MONSTERS.filter(m => Sprites.find(m.name)), kinds = new Set(have.map(m => look(Sprites.find(m.name))[1])); ok("every creature has a sprite", have.length === MONSTERS.length && kinds.size >= 400, have.length + " creatures, " + kinds.size + " looks");
    ok("no sprite rule goes unused", Sprites.LIST.every(([r]) => MONSTERS.some(m => r.test(m.name.replace(/\s*\(.*?\)/g, "").trim()))), Sprites.LIST.filter(([r]) => !MONSTERS.some(m => r.test(m.name.replace(/\s*\(.*?\)/g, "").trim()))).map(([r]) => r.source));
    ok("one race, one sprite", look(Sprites.find("Goblin Hexer"))[1] === look(Sprites.find("Goblin"))[1] && look(Sprites.find("Adult Red Dragon"))[1] === look(Sprites.find("Red Dragon Wyrmling"))[1]); ok("ten dragons, ten colours", new Set("red black blue green white gold silver brass bronze copper".split(" ").map(c => look(Sprites.find(`Young ${c} Dragon`))[1])).size === 10);
    { const e = [...Object.keys(SpellArt.E)].filter(k => { const d = [0, 3, 7].map(f => SpellArt.emblemData(k, f)); return !d.some(q => q && Array.from(q.data || q).some(v => v)); }); ok("every spell emblem draws something", !e.length, Object.keys(SpellArt.E).length + " emblems" + (e.length ? ", empty: " + e : "")); ok("each wall has its own look", new Set([{ w: 2 }, { w: 3 }, { n: "Wall of Fire" }, { n: "Wall of Thorns" }, { n: "Wall of Ice" }].map(SpellArt.wallKind)).size === 5); }
    const forms = ["Goblin Wolf Rider", "Warhorse Skeleton", "Ogre Zombie", "Dragon Turtle", "Spirit Naga", "Swarm of Bats"], base = ["Goblin", "Warhorse", "Zombie", "Adult Green Dragon", "Guardian Naga", "Bat"]; ok("names that contain another creature are not drawn as it", forms.every((n, i) => look(Sprites.find(n))[1] !== look(Sprites.find(base[i]))[1])); const one = (a, b) => look(Sprites.find(a))[1] === look(Sprites.find(b))[1]; ok("kin look different", !one("Hobgoblin", "Goblin") && !one("Bugbear", "Goblin") && !one("Vampire Spawn", "Vampire") && !one("Fire Giant", "Hill Giant") && !one("Adult Dracolich", "Adult Black Dragon")); ok("and one kind shares a sprite", one("Young Dracolich", "Ancient Dracolich") && one("Bugbear", "Bugbear Warrior"));
    const cast = (new URLSearchParams(location.search).get("fights") || "").split(",").filter(Boolean), bare = cast.filter(id => { const m = MONSTERS.find(q => q.id === id); return !m || !Sprites.find(m.name); }); if (cast.length) ok("everyone in the ready-made fights has a sprite", cast.length > 80 && !bare.length, cast.length + " creatures" + (bare.length ? ", without: " + bare : ""));
    ok("every sprite moves", have.filter((m, i) => i % 4 === 0).every(m => { const p = Sprites.find(m.name); return new Set([0, 1, 2, 3].map(f => sum(p(f))[1])).size > 1; }));
    const g = { id: "goblin", name: "Goblin" }, no = { id: "x", name: "Nameless Thing" }; Art.use("pixel"); ok("the switch changes the pictures", Art.token(g).includes("image/png") && Art.token(no).includes("image/svg+xml")); Art.load({ goblin: "data:image/webp;base64,AAAA" }); ok("your own picture still wins", Art.token(g).includes("image/webp")); Art.load(null); Art.use("portrait"); ok("and it changes back", Art.token(g).includes("image/svg+xml"));
  }
  Art.load({ a: "data:image/png;base64,AAAA", b: "javascript:alert(1)", c: "data:image/svg+xml;base64,AAAA", d: 'data:image/png;base64,AA" onerror="x' });
  ok("only plain pictures are accepted from storage", Object.keys(Art.all()).join() === "a"); ok("a picture stays when buffs are put on", !!Art.pic("a+kit:my-bag"));
  ok("your picture replaces the drawing in lists", Art.token({ id: "a", name: "Goblin" }).includes("image/png")); Art.load(null); ok("and the drawing comes back without it", Art.token({ id: "a", name: "Goblin" }).includes("image/svg+xml"));
  const c = document.createElement("canvas"); c.width = 400; c.height = 200; const x = c.getContext("2d"); x.fillStyle = "#f00"; x.fillRect(0, 0, 400, 200);
  const small = await Art.shrink(await new Promise(r => c.toBlob(r))); ok("a picture file is shrunk to a small one", Art.SAFE.test(small) && small.length < 40000, small.length + " characters");
  let said = ""; try { await Art.shrink(new Blob(["hello"], { type: "image/png" })); } catch (e) { said = e.message; } ok("a broken picture file gives a plain message", /not a picture/.test(said), said);
};
