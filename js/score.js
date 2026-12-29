/* Runs many fights in Web Workers and turns the results into scores.
   The Rust engine plays the fights it covers, the JavaScript one the rest. The same seed gives the same result in both.
   The danger score is defined in Score.danger, and the page prints the same formula. */
const Runner = (() => {
  const packed = typeof RUST_ENGINE === "string" && typeof RustBridgeFactory === "function" && typeof WebAssembly === "object" ? RUST_ENGINE : "";
  const src = EngineFactory.toString() + (packed ? RustBridgeFactory.toString() : "function RustBridgeFactory() {}") + `
    const E = EngineFactory(), B = RustBridgeFactory(E), cache = {}; let rust = null;
    /* Anything unexpected in the Rust engine: JavaScript takes over for good. */
    const attempt = f => { if (!rust) return null; try { return f(); } catch (err) { rust = null; return null; } };
    onmessage = e => { const { id, key, raw, from, n, wasm } = e.data;
      if (wasm) { try { rust = B.start(wasm); } catch (err) { rust = null; } return; }
      try {
        if (raw) { const P = raw.day ? E.prepareDay(raw) : E.prepare(raw); cache[key] = { P, R: P.fights ? null : attempt(() => B.plan(rust, P)) }; }
        const { P, R } = cache[key]; let out = R && attempt(() => R.fights(from, n)); const byRust = out ? n : 0;
        if (!out) { out = []; for (let i = 0; i < n; i++) out.push(P.fights ? E.day(P, from + i) : E.fight(P, from + i)); }
        postMessage({ id, out, byRust }); }
      catch (err) { postMessage({ id, error: err.message }); } };`;
  let url, wasm, only = "", idle = [], all = [], jobs = [], seq = 0, keys = 0, waiting = new Map();
  const size = Math.max(1, Math.min(3, (navigator.hardwareConcurrency || 2) - 1));
  function spawn() {
    url = url || URL.createObjectURL(new Blob([src], { type: "text/javascript" }));
    if (packed && !wasm) wasm = Uint8Array.from(atob(packed), c => c.charCodeAt(0));
    while (all.length < size) { const w = new Worker(url); w.seen = new Set(); if (wasm && only !== "js") w.postMessage({ wasm }); w.onmessage = e => { const j = waiting.get(e.data.id); waiting.delete(e.data.id); idle.push(w); if (j) e.data.error ? j.no(new Error(e.data.error)) : j.yes(e.data.out, e.data.byRust); pump(); }; all.push(w); idle.push(w); }
  }
  function pump() { while (idle.length && jobs.length) { const j = jobs.shift(), w = idle.pop(), first = !w.seen.has(j.key); w.seen.add(j.key); waiting.set(j.id, j); w.postMessage({ id: j.id, key: j.key, raw: first ? j.raw : null, from: j.from, n: j.n }); } }
  function run(raw, n, seed, onProgress) {
    spawn();
    const key = ++keys, chunk = (raw.plan || []).includes("ahead") ? 4 : Math.max(5, Math.min(25, Math.ceil(n / 12))), ps = [];
    let done = 0, rust = 0;
    for (let i = 0; i < n; i += chunk) { const c = Math.min(chunk, n - i); ps.push(new Promise((yes, no) => jobs.push({ id: ++seq, key, raw, from: seed + i, n: c, yes: (o, r) => { done += c; rust += r; if (onProgress) onProgress(done / n); yes(o); }, no }))); }
    pump();
    return Promise.all(ps).then(a => Object.assign(a.flat(), { rust }));                  // how many of them the Rust engine played
  }
  function stop() { all.forEach(w => w.terminate()); all = []; idle = []; jobs = []; waiting.clear(); }
  /* "js" keeps everything in JavaScript, to compare the two. */
  function use(k) { stop(); only = k; }
  return { run, stop, use };
})();

const Score = (() => {
  /* XP budget per character, by level: low, moderate, high (2024 rules, SRD 5.2.1). */
  const XP = [[50, 75, 100], [100, 150, 200], [150, 225, 400], [250, 375, 500], [500, 750, 1100], [600, 1000, 1400], [750, 1300, 1700], [1000, 1700, 2100], [1300, 2000, 2600], [1600, 2300, 3100], [1900, 2900, 4100], [2200, 3700, 4700], [2600, 4200, 5400], [2900, 4900, 6200], [3300, 5400, 7800], [3800, 6100, 9800], [4500, 7200, 11700], [5000, 8700, 14200], [5500, 10700, 17200], [6400, 13200, 22000]];
  const CR_XP = { 0: 10, 0.125: 25, 0.25: 50, 0.5: 100, 1: 200, 2: 450, 3: 700, 4: 1100, 5: 1800, 6: 2300, 7: 2900, 8: 3900, 9: 5000, 10: 5900, 11: 7200, 12: 8400, 13: 10000, 14: 11500, 15: 13000, 16: 15000, 17: 18000, 18: 20000, 19: 22000, 20: 25000, 21: 33000, 22: 41000, 23: 50000, 24: 62000, 30: 155000 };
  const xpOf = s => s.xp != null ? s.xp : CR_XP[s.cr];
  const BANDS = [[10, "Walkover", "The party is barely scratched."], [20, "Easy", "Some bruises, little risk."], [35, "Fair", "A real fight that the party should win."], [55, "Dangerous", "Someone probably goes down."], [80, "Deadly", "Losing is a real possibility."], [101, "Hopeless", "The party should run."]];
  const band = d => BANDS.find(b => d < b[0]);

  function book(partySide, foes) {
    if (!partySide.length || partySide.some(s => !s.level) || foes.some(s => xpOf(s) == null)) return null;
    const sum = i => partySide.reduce((a, s) => a + XP[Math.min(20, s.level) - 1][i], 0), xp = foes.reduce((a, s) => a + xpOf(s), 0), b = [sum(0), sum(1), sum(2)];
    return { xp, budget: b, label: xp <= b[0] * 0.5 ? "Trivial" : xp <= b[0] ? "Low" : xp <= b[1] ? "Moderate" : xp <= b[2] ? "High" : "Beyond high" };
  }
  function wilson(w, n) { const z = 1.96, p = w / n, d = 1 + z * z / n, c = (p + z * z / (2 * n)) / d, h = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d; return [Math.max(0, c - h), Math.min(1, c + h)]; }
  /* How bad one fight was for the party, 0 to 100. */
  function danger(f) {
    const p = f.units.filter(u => u.team === 0), lost = f.winner === 0 ? 0 : f.winner === 1 ? 1 : 0.5;
    const fell = p.some(u => u.S.downs || u.dead) ? 1 : 0, died = p.some(u => u.dead) ? 1 : 0;
    const wear = Math.min(1, p.reduce((a, u) => a + u.S.taken, 0) / p.reduce((a, u) => a + u.max, 0));   // damage taken, healing not deducted
    return 45 * lost + 20 * fell + 10 * died + 25 * wear;
  }
  const mean = a => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);

  function summarise(fights) {
    const n = fights.length, d = fights.map(danger), won = fights.filter(f => f.winner === 0), avg = mean(d);
    const units = fights[0].units.map((u, i) => {
      const g = k => mean(fights.map(f => f.units[i].S[k])), by = {};
      for (const f of fights) for (const [k, v] of Object.entries(f.units[i].S.by)) { const b = by[k] = by[k] || { uses: 0, dmg: 0, hits: 0 }; b.uses += v.uses / n; b.dmg += v.dmg / n; b.hits += v.hits / n; }
      const r = { i, team: u.team, name: u.name, id: u.id, max: u.max, damage: g("dmg"), support: g("assist") + g("prevented"), control: g("control"), healing: g("heal"), taken: g("taken"), over: g("over"), resisted: g("resisted"), kills: g("kills"),
        fell: mean(fights.map(f => f.units[i].S.downs || f.units[i].dead ? 1 : 0)), died: mean(fights.map(f => f.units[i].dead ? 1 : 0)), hpEnd: mean(fights.map(f => f.units[i].hp)) / u.max, casts: g("aoeCasts"), hits: g("aoeHits"), lost: g("lost"), turns: g("turns"),
        slots: u.had ? mean(fights.map(f => (f.units[i].had - f.units[i].left) / f.units[i].had)) : null, by };
      r.total = r.damage + r.support + r.control + r.healing;
      return r;
    });
    // Creatures of the same kind are one row: their numbers depend on who was attacked first, not on who is better.
    const kinds = [];
    for (const u of units) {
      let k = kinds.find(x => x.team === u.team && x.id === u.id);
      if (!k) kinds.push(k = { team: u.team, id: u.id, name: u.name.replace(/ \d+$/, ""), all: [] });
      k.all.push(u);
    }
    for (const k of kinds) {
      k.count = k.all.length; if (k.count < 2) k.name = k.all[0].name;
      for (const f of ["damage", "support", "control", "healing", "total", "taken", "over", "resisted", "fell", "died", "casts", "hits"]) k[f] = mean(k.all.map(u => u[f]));
      k.by = {};
      for (const u of k.all) for (const [n, v] of Object.entries(u.by)) { const b = k.by[n] = k.by[n] || { uses: 0, dmg: 0, hits: 0 }; b.uses += v.uses; b.dmg += v.dmg; b.hits += v.hits; }
      delete k.all;
    }
    // Grade each kind against its own side's average contribution for one creature.
    for (const t of [0, 1]) {
      const s = kinds.filter(u => u.team === t), whole = s.reduce((a, k) => a + k.total * k.count, 0), m = whole / s.reduce((a, k) => a + k.count, 0);
      for (const k of s) { const q = m ? k.total / m : 1; k.share = k.total * k.count / Math.max(1e-9, whole); k.grade = s.length < 2 ? "" : q >= 1.4 ? "A" : q >= 1.05 ? "B" : q >= 0.7 ? "C" : q >= 0.4 ? "D" : "E"; }
    }
    const rounds = Math.max(...fights.map(f => f.curve.length)), curve = [];
    for (let r = 0; r < Math.min(rounds, 26); r++) curve.push([0, 1].map(t => mean(fights.map(f => f.curve[Math.min(r, f.curve.length - 1)][t]))));
    const sorted = fights.map((f, i) => [d[i], f]).sort((a, b) => a[0] - b[0]);
    const close = fights.filter(f => f.winner >= 0).map(f => [f.units.filter(u => u.team === f.winner).reduce((a, u) => a + u.hp / u.max, 0) / f.units.filter(u => u.team === f.winner).length, f]).sort((a, b) => a[0] - b[0])[0];
    return {
      n, win: won.length / n, ci: wilson(won.length, n), lose: fights.filter(f => f.winner === 1).length / n, stall: fights.filter(f => f.winner < 0).length / n, danger: avg, band: band(avg), swing: Math.sqrt(mean(d.map(x => (x - avg) ** 2))),
      rounds: mean(fights.map(f => f.rounds)), fled: mean(fights.map(f => f.units.filter(u => u.fled).length)), hpLeft: won.length ? mean(won.map(f => { const p = f.units.filter(u => u.team === 0); return p.reduce((a, u) => a + u.hp, 0) / p.reduce((a, u) => a + u.max, 0); })) : 0,
      taken: [0, 1].map(t => { const o = {}; for (const f of fights) for (const u of f.units) if (u.team === t) for (const [k, v] of Object.entries(u.S.types || {})) o[k] = (o[k] || 0) + v / n; return o; }),
      anyDown: mean(fights.map(f => f.units.some(u => u.team === 0 && (u.S.downs || u.dead)) ? 1 : 0)), deaths: mean(fights.map(f => f.units.filter(u => u.team === 0 && u.dead).length)), units, kinds, curve,
      hist: Array.from({ length: 10 }, (_, i) => d.filter(x => Math.min(9, Math.floor(x / 10)) === i).length / n),
      watch: { typical: sorted[Math.floor(n / 2)][1].seed, best: sorted[0][1].seed, worst: sorted[n - 1][1].seed, closest: close ? close[1].seed : sorted[0][1].seed }
    };
  }
  return { XP, xpOf, band, BANDS, book, danger, summarise, wilson, mean };
})();
