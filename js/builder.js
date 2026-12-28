/* The encounter builder: tries many combinations against the party and keeps the ones closest to the danger asked for. */
const Builder = (() => {
  const esc = Describe.esc, pc = x => Results.pc(x);
  const THEMES = {
    goblins: ["Goblins and their friends", /goblin|bugbear|\bworg|^wolf$|goblin/i], undead: ["Undead", m => m.type.startsWith("undead")], vermin: ["Rats, spiders and vermin", /\brat|spider|centipede|swarm|stirge|ettercap|beetle|wasp/i], bandits: ["Bandits, cultists and soldiers", /bandit|thug|spy|cult|guard$|knight|veteran|scout|mage$|priest|acolyte|gladiator|assassin|berserker/i], beasts: ["Wild beasts", m => m.type.startsWith("beast") && !/horse|shark|whale|plesio/.test(m.id)],
    orcs: ["Orcs, ogres and giants", /\borc\b|ogre|giant$|troll|ettin/i], dragons: ["Dragons and kobolds", /dragon|kobold|drake|wyvern|wyrmling/i], fiends: ["Demons and devils", m => m.type.startsWith("fiend")], oozes: ["Oozes and mimics", m => m.type.startsWith("ooze") || /mimic/i.test(m.name)], magic: ["Constructs and elementals", m => /^(construct|elemental)/.test(m.type)], any: ["Anything", () => true]
  };
  const AIM = { easy: ["Easy", 15, "some bruises"], fair: ["Fair", 27, "a real fight they should win"], hard: ["Dangerous", 45, "someone probably goes down"], deadly: ["Deadly", 65, "losing is a real possibility"] };
  const SHAPE = { any: ["Whatever fits best", 1, 14], solo: ["One big creature", 1, 1], few: ["A few (2 to 4)", 2, 4], many: ["A crowd (5 or more)", 5, 16] };
  let A, o = { theme: "goblins", aim: "hard", shape: "any", map: "cave", book: "2014" }, found = null, busy = false, turn = 0;
  const opts = (l, v) => Object.entries(l).map(([k, n]) => `<option value="${k}"${k === v ? " selected" : ""}>${esc(Array.isArray(n) ? n[0] : n)}</option>`).join("");
  const words = c => c.map(([m, n]) => (n > 1 ? n + " x " : "") + m.name).join(", ");
  function page(main, app) {
    A = app; Object.assign(o, app.load("builder", {})); for (const [k, l, d] of [["theme", THEMES, "goblins"], ["aim", AIM, "hard"], ["shape", SHAPE, "any"]]) if (!l[o[k]]) o[k] = d; if (!MAPS.some(m => m.id === o.map)) o.map = "cave"; turn++;
    const p = A.partySheets();
    main.innerHTML = `<div class="stack" style="gap:6px"><h1>Encounter builder</h1><p class="dim">Say what kind of fight you want. Hex Strategy tries dozens of combinations against your party and suggests the ones that come closest.</p></div>
      <section class="card stack"><div class="row between"><h2>Party</h2><a class="link" href="#fight">Change it on the Fight page</a></div><p>${p.length ? p.map(s => esc(s.name) + (s.level ? ` <span class="dim">(level ${s.level})</span>` : "")).join(", ") : `<span class="dim">Nobody yet.</span>`}</p>
      <div class="fields"><label>Enemies<select data-b="theme">${opts(THEMES, o.theme)}</select></label><label>How dangerous<select data-b="aim">${Object.entries(AIM).map(([k, v]) => `<option value="${k}"${k === o.aim ? " selected" : ""}>${v[0]}: ${v[2]}</option>`).join("")}</select></label><label>How many<select data-b="shape">${opts(SHAPE, o.shape)}</select></label><label>Where<select data-b="map">${MAPS.filter(m => m.rows.length < 60).map(m => `<option value="${m.id}"${m.id === o.map ? " selected" : ""}>${esc(m.name)}</option>`).join("")}</select></label><label>Creatures from<select data-b="book">${opts({ 2014: "2014 rules", 2024: "2024 rules", bf: "Black Flag", own: "Originals only", all: "Every source" }, o.book)}</select></label></div>
      <div class="row"><button class="btn main" data-bgo ${p.length ? "" : "disabled"}>Find fights</button></div><div id="bprog" role="status"></div></section><div id="bres" class="stack" style="gap:16px"></div>`;
    main.onclick = e => { const b = e.target.closest("button"); if (!b) return; if ("bgo" in b.dataset) go(b); const c = found && found[+b.dataset.k]; if (!c) return; const foes = c.c.map(([m, n]) => [m.id, n]); if (b.dataset.buse) A.use(foes, o.map); else if (b.dataset.bday) { Day.init(A); A.toast(Day.add({ name: words(c.c).slice(0, 60), map: o.map, foes }) ? "Added to the adventuring day." : "The day already has eight fights."); } };
    main.onchange = e => { const k = e.target.dataset.b; if (k) { o[k] = e.target.value; A.keep("builder", o); } };
    if (found) show();
  }
  const seen = c => c.map(([m, n]) => m.id + n).sort().join();
  async function go(btn) {
    if (busy) return; busy = true; const me = ++turn, prog = document.querySelector("#bprog"), out = document.querySelector("#bres"); btn.disabled = true; btn.textContent = "Trying combinations..."; out.innerHTML = "";
    try {
      const { list, tried } = await search(A.partyRaw(), Object.assign({}, o), (p, t) => { if (prog.isConnected) prog.innerHTML = `<p class="small dim">${t}</p><div class="bar"><i style="width:${Math.round(p * 100)}%"></i></div>`; });
      if (me === turn) { found = list; found.tried = tried; found.aim = o.aim; show(); }
      if (prog.isConnected) prog.innerHTML = "";
    } catch (e) { if (prog.isConnected) prog.innerHTML = `<p class="note err">${esc(e.message)}</p>`; }
    busy = false; if (btn.isConnected) { btn.disabled = false; btn.textContent = "Find fights"; }
  }
  /* A local search: random starts, then more or fewer creatures until the danger is close to the target. */
  async function search(party, q, tell) {
    const want = AIM[q.aim][1], [, lo, hi] = SHAPE[q.shape], f = THEMES[q.theme][1], ok = f instanceof RegExp ? m => f.test(m.name) : f, P = party.sides[0], L = P.reduce((a, s) => a + (s.level || s.cr || 1), 0) / P.length, map = MAPS.find(m => m.id === q.map), R = Engine.rng(Math.floor(Math.random() * 1e9));
    const pool = MONSTERS.filter(m => ok(m) && (q.book === "all" || (m.src || "2014") === q.book) && Score.xpOf(m) > 0 && m.cr <= L + (q.shape === "solo" ? 6 : 4) && m.cr >= (q.shape === "solo" ? L / 2 - 0.5 : L / 12 - 0.1) && Engine.SIZES[m.size] <= 4);
    if (!pool.length) throw new Error("No creature of that kind suits this party's level. Try another kind, another source or fewer limits.");
    const budget = P.reduce((a, s) => a + Score.XP[Math.max(1, Math.min(20, Math.round(s.level || s.cr || 1))) - 1][2], 0) * want / 40, any = l => l[Math.floor(R() * l.length)], total = c => c.reduce((a, x) => a + x[1], 0), done = new Map();
    const fit = c => { while (total(c) > hi) { const x = c.slice().sort((a, b) => b[1] - a[1])[0]; if (x[1] > 1) x[1]--; else c.pop(); } while (total(c) < lo) c[c.length - 1][1]++; return c; };
    const begin = () => { const a = any(pool), c = [[a, 1]]; if (hi > 1 && R() < 0.6) { const b = any(pool); if (b !== a) c.push([b, 1]); } const share = budget / c.length; for (const x of c) x[1] = Math.max(1, Math.min(12, Math.round(share / Score.xpOf(x[0]) * (0.6 + R() * 0.8)))); return fit(c); };
    const test = async (c, n) => { const k = seen(c), old = done.get(k); if (old && old.n >= n) return old; const them = c.flatMap(([m, x]) => Array(x).fill(m)), sides = [P, them]; let r; try { const s = Score.summarise(await Runner.run(Object.assign({}, party, { map, sides, start: [party.start[0], them.map(() => [])], book: Extras.book(sides, id => MONSTERS.find(m => m.id === id)) }), n, 77)); r = { c: c.map(x => x.slice()), s, n }; } catch (e) { r = { c, bad: 1, n: 1e9, s: { danger: 1e9 } }; } done.set(k, r); return r; };
    const far = r => Math.abs(r.s.danger - want); let now = Array.from({ length: 18 }, begin), best = []; const rounds = 4;
    for (let g = 0; g < rounds; g++) {
      tell(g / (rounds + 1), `${done.size} combinations tried`);
      const res = (await Promise.all(now.map(c => test(c, 16)))).filter(r => !r.bad); best = [...new Map(best.concat(res).map(r => [seen(r.c), r])).values()].sort((a, b) => far(a) - far(b)); if (!best.length) throw new Error("Nothing fits on that map.");
      now = res.filter(r => far(r) > 4).map(r => { const c = r.c.map(x => x.slice()), t = total(c), k = Math.max(1, Math.round(t * Math.min(0.5, Math.abs(r.s.danger - want) / 70))); for (let i = 0; i < k; i++) { const x = any(c); if (r.s.danger < want) x[1]++; else if (x[1] > 1) x[1]--; else if (c.length > 1) c.splice(c.indexOf(x), 1); } return fit(c); });
      while (now.length < 14) now.push(begin());
    }
    tell(rounds / (rounds + 1), "Checking the best ones properly");
    const top = []; for (const r of best) { if (top.length >= 7) break; if (!top.some(t => t.c.map(x => x[0].id).sort().join() === r.c.map(x => x[0].id).sort().join())) top.push(r); }
    const sure = (await Promise.all(top.map(r => test(r.c, 100)))).filter(r => !r.bad).sort((a, b) => far(a) - far(b));
    return { list: sure.slice(0, 3), tried: done.size };
  }
  function show() {
    const el = document.querySelector("#bres"); if (!el) return; const p = A.partySheets(), want = AIM[found.aim];
    el.innerHTML = `<h2>${found.tried} combinations tried. The closest:</h2><div class="kits">${found.map((r, k) => { const bk = Score.book(p, r.c.flatMap(([m, n]) => Array(n).fill(m))), off = Math.abs(r.s.danger - want[1]) > 10; return `<section class="card stack"><div><h3>${esc(words(r.c))}</h3><p class="small dim">${r.c.map(([m]) => `CR ${esc(Describe.crText(m.cr))}`).join(", ")}</p></div><div class="tiles" style="grid-template-columns:repeat(3,1fr)"><div><div class="num">${Math.round(r.s.danger)}</div><span>danger, ${esc(r.s.band[1].toLowerCase())}</span></div><div><div class="num">${pc(r.s.win)}</div><span>party wins</span></div><div><div class="num">${pc(r.s.anyDown)}</div><span>someone falls</span></div></div>${off ? `<p class="note small">Not very close to "${want[0]}". This kind of enemy may not reach it at this level.</p>` : ""}<p class="small dim">${bk ? "Official budget: " + bk.label.toLowerCase() + "." : ""} About ${r.s.rounds.toFixed(0)} rounds.</p><div class="row"><button class="btn main" data-buse="1" data-k="${k}">Use this fight</button><button class="btn" data-bday="1" data-k="${k}">Add to the day</button></div></section>`; }).join("")}</div><p class="small dim">Each of these was run ${found[0].n} times. Press Find fights again for different ones.</p>`;
  }
  return { page, search, THEMES, AIM, SHAPE };
})();
