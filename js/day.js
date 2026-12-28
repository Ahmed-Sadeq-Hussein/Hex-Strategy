/* The Adventuring day page: several fights in a row for one party, with rests and loot in between. */
const Day = (() => {
  const esc = Describe.esc, pc = x => Results.pc(x), REST = { none: "No rest", short: "Short rest", long: "Long rest" };
  let A, d, res = null, busy = false, run_ = 0;
  const start = () => ({ fights: [], rests: [], loot: 1, patch: 1, save: 1, seed: 1 });
  const clean = v => { const o = Object.assign(start(), v && typeof v === "object" ? v : {}); o.fights = (Array.isArray(o.fights) ? o.fights : []).filter(f => f && Array.isArray(f.foes)).slice(0, 8).map(f => ({ name: String(f.name || "Fight").slice(0, 60), map: MAPS.some(m => m.id === f.map) ? f.map : "field", foes: A.clean(f.foes) })).filter(f => f.foes.length); o.rests = o.fights.map((_, i) => REST[(o.rests || [])[i]] ? o.rests[i] : "none"); return o; };
  const keep = () => A.keep("day", d);
  const party = () => A.party().flatMap(([r, n, b]) => Array(n).fill(0).map(() => ({ sheet: A.sheet(r), buffs: b || [] })));
  const words = foes => foes.map(([r, n]) => (n > 1 ? n + " x " : "") + A.sheet(r).name).join(", ");
  const xpHard = (p, foes) => { const b = Score.book(p.map(x => x.sheet), foes.flatMap(([r, n]) => Array(n).fill(A.sheet(r)))); return !!b && /igh/.test(b.label); };
  function loot() { const p = party(), L = Math.max(1, Math.round(p.reduce((a, x) => a + (x.sheet.level || x.sheet.cr || 1), 0) / Math.max(1, p.length))), bag = p.map(x => ({ sheet: x.sheet, buffs: x.buffs.slice() })); return d.fights.map((f, i) => { if (!p.length || i === d.fights.length - 1) return []; const l = Treasure.roll(bag, L, xpHard(p, f.foes), d.seed + i); for (const o of l) bag[o.who].buffs.push(`item:${o.id}:${o.n}`); return l; }); }
  /* The whole day as the engine wants it. */
  function raw(withLoot) {
    const p = party(), L = loot(), have = p.map(x => x.buffs.slice());
    return { day: 1, rests: d.rests, patch: !!d.patch, fights: d.fights.map((f, i) => {
      if (i && withLoot) for (const o of L[i - 1]) have[o.who].push(`item:${o.id}:${o.n}`);
      const us = p.map((x, k) => Extras.dress(x.sheet, have[k], A.rules())), them = f.foes.flatMap(([r, n, b]) => Array(n).fill(0).map(() => Extras.dress(A.sheet(r), b)));
      us.forEach((u, k) => { u.sheet = Object.assign({}, u.sheet, { name: p[k].sheet.name, id: p[k].sheet.id }); });
      const sides = [us.map(u => u.sheet), them.map(u => u.sheet)];
      return { map: MAPS.find(m => m.id === f.map), sides, start: [us.map(u => u.start), them.map(u => u.start)], book: Extras.book(sides, A.sheet), policy: [d.save && i < d.fights.length - 1 ? "careful" : "all", "all"], plan: ["clever", "clever"], maxRounds: 25, rules: A.rules() };
    }) };
  }
  function page(main, app) {
    A = app; if (!d) d = clean(app.load("day", {})); res = null; run_++;
    main.innerHTML = `<div class="stack" style="gap:6px"><h1>Adventuring day</h1><p class="dim">Several fights in a row. Wounds, spell slots, potions and deaths carry over, so the last fight is met by a tired party.</p></div><div id="dayset" class="stack" style="gap:24px"></div><div id="dayres" class="stack" style="gap:24px"></div>`;
    draw(); main.onclick = click; main.onchange = change;
  }
  function draw() {
    const p = party(), L = loot(), box = document.querySelector("#dayset");
    box.innerHTML = `<section class="card stack"><div class="row between"><h2>Party</h2><a class="link" href="#fight">Change it on the Fight page</a></div><p>${p.length ? p.map(x => esc(x.sheet.name) + (x.sheet.level ? ` <span class="dim">(level ${x.sheet.level})</span>` : "")).join(", ") : `<span class="dim">Nobody yet.</span>`}</p></section>
      <section class="card stack"><div class="row between"><h2>The day</h2><div class="row"><select data-dadd aria-label="Add an example fight" style="width:auto;max-width:250px"><option value="">Add an example fight</option>${app_presets()}</select><button class="btn" data-d="mine">Add the Fight page's enemies</button></div></div>
        ${d.fights.length ? `<ol class="dayfights">${d.fights.map((f, i) => `<li><div class="unit" style="grid-template-columns:minmax(0,1fr) auto"><div><b>${esc(f.name)}</b><div class="small dim">${esc(words(f.foes))}. ${esc(MAPS.find(m => m.id === f.map).name)}</div></div><div class="row"><button class="btn tiny" data-d="up" data-i="${i}" ${i ? "" : "disabled"} aria-label="Move ${esc(f.name)} earlier">Up</button><button class="btn tiny" data-d="down" data-i="${i}" ${i < d.fights.length - 1 ? "" : "disabled"} aria-label="Move ${esc(f.name)} later">Down</button><button class="btn tiny" data-d="del" data-i="${i}" aria-label="Remove ${esc(f.name)}">Remove</button></div></div>
          ${i < d.fights.length - 1 ? `<div class="between-fights small"><label class="row" style="display:flex">Then <select data-rest="${i}" style="width:auto">${Object.entries(REST).map(([k, n]) => `<option value="${k}"${d.rests[i] === k ? " selected" : ""}>${n.toLowerCase()}</option>`).join("")}</select></label>${d.loot && L[i].length ? `<span><b>Loot:</b> ${L[i].map(o => `<span title="${esc(Items.get(o.id).text)}">${o.n > 1 ? o.n + " x " : ""}${esc(Items.get(o.id).name)}</span> <span class="dim">to ${esc(p[o.who].sheet.name)}</span>`).join(", ")}</span>` : ""}</div>` : ""}</li>`).join("")}</ol>` : `<p class="dim">Add two or more fights. Most parties can take on three to six small ones between long rests.</p><div><button class="btn" data-d="sample">Start with an example day</button></div>`}
        <div class="row"><label class="check"><input type="checkbox" data-dopt="loot" ${d.loot ? "checked" : ""}>Hand out loot after each fight</label>${d.loot && d.fights.length > 1 ? `<button class="btn tiny" data-d="reroll">Different loot</button>` : ""}<label class="check"><input type="checkbox" data-dopt="save" ${d.save ? "checked" : ""}>Hold spells back until someone is hurt, except in the last fight</label><label class="check"><input type="checkbox" data-dopt="patch" ${d.patch ? "checked" : ""}>Heal with spare spells between fights</label></div>
      </section>
      <div class="stack"><div class="row"><button class="btn main" data-d="run" ${d.fights.length && p.length ? "" : "disabled"}>Run the day</button><span class="dim small">200 days, plus each fight on its own for comparison</span></div><div id="dayprog" role="status"></div></div>`;
  }
  const app_presets = () => A.presets.map((q, i) => [q, i, +q[1][0][0].split(":")[2]]).sort((x, y) => x[2] - y[2]).map(([q, i, l]) => `<option value="${i}">${esc(q[0])} (level ${l})</option>`).join("");
  function changed() { keep(); draw(); res = null; run_++; document.querySelector("#dayres").innerHTML = ""; }
  function click(e) {
    const b = e.target.closest("[data-d]"); if (!b) return; const i = +b.dataset.i, k = b.dataset.d;
    if (k === "mine") { const s = A.enemies(); if (!s.foes.length) return A.toast("There are no enemies on the Fight page."); if (d.fights.length >= 8) return A.toast("Eight fights is the limit."); d.fights.push(s); d.rests.push("none"); changed(); }
    else if (k === "sample") { d = clean({ fights: [["Goblin ambush", "forest", [["goblin", 4]]], ["Wolves at dusk", "forest", [["wolf", 4]]], ["Restless crypt", "dungeon", [["skeleton", 3], ["zombie", 2]]], ["Goblin boss's cave", "cave", [["goblin", 4], ["bugbear", 1]]]].map(([name, map, foes]) => ({ name, map, foes })), rests: ["none", "short", "none"] }); changed(); }
    else if (k === "del") { d.fights.splice(i, 1); d.rests.splice(i, 1); changed(); } else if (k === "up" || k === "down") { const j = i + (k === "up" ? -1 : 1);[d.fights[i], d.fights[j]] = [d.fights[j], d.fights[i]]; changed(); }
    else if (k === "reroll") { d.seed = 1 + Math.floor(Math.random() * 1e6); changed(); } else if (k === "run") run(b); else if (k === "watch") watch(i);
  }
  function change(e) { const t = e.target, x = t.dataset; if ("dadd" in x && t.value) { if (d.fights.length >= 8) return A.toast("Eight fights is the limit."); const q = A.presets[+t.value]; d.fights.push({ name: q[0], map: q[3], foes: A.clean(q[2]) }); d.rests.push("none"); changed(); } else if (x.rest) { d.rests[+x.rest] = t.value; changed(); } else if (x.dopt) { d[x.dopt] = t.checked ? 1 : 0; changed(); } }
  async function run(btn) {
    if (busy) return; busy = true; const me = ++run_, n = 200, prog = document.querySelector("#dayprog"); btn.disabled = true; btn.textContent = "Playing the day...";
    try {
      const R = raw(!!d.loot), p = R.fights[0].sides[0]; for (const f of R.fights) if (f.sides.flat().length > 60) throw new Error("Sixty creatures in one fight is the limit.");
      const days = await Runner.run(R, n, 1, q => { if (prog.isConnected) prog.innerHTML = `<div class="bar"><i style="width:${Math.round(q * 100)}%"></i></div>`; });
      const [alone, bare] = await Promise.all([Promise.all(raw(false).fights.map(f => Runner.run(Object.assign({}, f, { policy: ["all", "all"] }), 60, 1).then(Score.summarise))), d.loot && R.fights.length > 1 ? Runner.run(raw(false), n, 1) : null]);
      if (me === run_) { res = { R, days, alone, bare, n, p }; show(); }
    } catch (e) { if (prog.isConnected) prog.innerHTML = `<p class="note err">${esc(e.message)}</p>`; }
    busy = false; if (btn.isConnected) { btn.disabled = false; btn.textContent = "Run the day"; const q = document.querySelector("#dayprog"); if (q && !q.querySelector(".err")) q.innerHTML = ""; }
  }
  const mean = Score.mean;
  function stats(days, N) { return Array.from({ length: N }, (_, k) => { const g = days.filter(x => x.length > k).map(x => x[k]), won = g.filter(x => x.winner !== 1); return { reach: g.length / days.length, win: g.length ? won.length / g.length : 0, danger: g.length ? mean(g.map(x => Score.danger(x.fight))) : 0, hp: mean(g.map(x => mean(x.before))), after: mean(won.map(x => mean(x.after))), slots: g.length && g[0].slots.some(s => s !== null) ? mean(g.map(x => mean(x.slots.filter(s => s !== null)))) : null, dead: mean(won.map(x => x.out.filter(Boolean).length)) }; }); }
  const finish = (days, N) => days.filter(x => x.length === N && x[N - 1].winner !== 1).length / days.length;
  function show() {
    const N = d.fights.length, s = stats(res.days, N), done = finish(res.days, N), ci = Score.wilson(Math.round(done * res.n), res.n), all = res.days.filter(x => x.length === N && x[N - 1].winner !== 1), whole = all.filter(x => !x[N - 1].out.some(Boolean)).length / res.n, worst = s.map((x, i) => [x.reach * (1 - x.win), i]).sort((a, b) => b[0] - a[0])[0], tired = s.map((x, i) => [x.danger - res.alone[i].danger, i]).sort((a, b) => b[0] - a[0])[0], b = res.bare && stats(res.bare, N), bd = res.bare && finish(res.bare, N);
    const tips = [];
    if (worst[0] > 0.03) tips.push(`<b>${esc(d.fights[worst[1]].name)}</b> ends the most days: ${pc(worst[0])} of all of them.`);
    if (tired[0] >= 5) tips.push(`<b>${esc(d.fights[tired[1]].name)}</b> suffers most from coming late. Its danger is ${Math.round(s[tired[1]].danger)} here, against ${Math.round(res.alone[tired[1]].danger)} for a fresh party.`); else if (N > 1) tips.push("The order hardly matters: no fight is much harder here than it would be for a fresh party.");
    if (res.bare) { const gap = done - bd, noise = 1.96 * Math.sqrt((done * (1 - done) + bd * (1 - bd) + 0.002) / res.n), dg = s.slice(1).map((x, i) => b[i + 1].danger - x.danger), m = mean(dg); tips.push(Math.abs(gap) > noise ? `The loot changes the chance of finishing from ${pc(bd)} to <b>${pc(done)}</b>.` : `The loot makes no clear difference to finishing the day (${pc(bd)} without it, ${pc(done)} with it).` + (Math.abs(m) >= 2 ? ` It does ${m > 0 ? "lower" : "raise"} the danger of the later fights by about ${Math.round(Math.abs(m))}.` : "")); }
    const row = (f, i) => { const x = s[i]; return `<tr><td><b>${esc(f.name)}</b></td><td class="n">${pc(x.reach)}</td><td class="n">${x.reach ? pc(x.win) : ""}</td><td class="n"><b>${Math.round(x.danger)}</b></td><td class="n">${Math.round(res.alone[i].danger)}</td><td><div class="bar" style="height:12px;min-width:80px" title="${pc(x.hp)}"><i style="width:${x.hp * 100}%"></i></div></td><td class="n">${pc(x.hp)}</td><td class="n">${x.slots === null ? "" : pc(x.slots)}</td><td class="n">${x.dead.toFixed(1)}</td><td><button class="btn tiny" data-d="watch" data-i="${i}">Watch</button></td></tr>`; };
    document.querySelector("#dayres").innerHTML = `<section class="card stack"><p class="dim small">${res.n} simulated days</p><h2>${done > 0.95 ? "A comfortable day" : done > 0.75 ? "A demanding day" : done > 0.4 ? "A day that may end badly" : "Too much for one day"}</h2><p>The party gets through all ${N} fight${N === 1 ? "" : "s"} <b>${pc(done)}</b> of the time (likely range ${pc(ci[0])} to ${pc(ci[1])}), and <b>${pc(whole)}</b> of the time without losing anyone for good.</p><ul class="advice">${tips.map(t => `<li>${t}</li>`).join("")}</ul></section>
      <section class="card stack"><h2>Fight by fight</h2><div class="scroll"><table><thead><tr><th>Fight</th><th class="n">Reached</th><th class="n">Won</th><th class="n">Danger</th><th class="n">If fresh</th><th colspan="2">Hit points at the start</th><th class="n">Slots left after</th><th class="n">Dead so far</th><th></th></tr></thead><tbody>${d.fights.map(row).join("")}</tbody></table></div><p class="small dim">Slots are weighted by level. "If fresh" is the same fight with a fully rested party that holds nothing back. Fights that nobody wins within 25 rounds count as survived.</p></section><section class="card stack" id="daywatch" hidden><h2></h2><div data-dr></div></section>`;
    document.querySelector("#dayres").scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }
  let board = null;
  function watch(k) {
    const D = Engine.prepareDay(res.R), i = res.days.findIndex(x => x.length > k); if (i < 0) return A.toast("No day got that far.");
    const o = Engine.day(D, 1 + i, { log: k })[k], P = res.R.fights[k], prev = i >= 0 && k ? res.days[i][k - 1].out : P.sides[0].map(() => false), sheets = P.sides[0].filter((_, j) => !prev[j]).concat(P.sides[1]), w = document.querySelector("#daywatch");
    if (board) board.stop(); w.hidden = false; w.querySelector("h2").textContent = d.fights[k].name + ", day " + (i + 1); board = Replay(w.querySelector("[data-dr]"), o.full, P.map, sheets); w.scrollIntoView(); board.play();
  }
  function add(f) { if (!d) d = clean(A ? A.load("day", {}) : {}); if (d.fights.length >= 8) return false; d.fights.push(f); d.rests.push("none"); keep(); return true; }
  return { page, add, init: a => { A = a; if (!d) d = clean(a.load("day", {})); }, stop: () => { if (board) board.stop(); board = null; run_++; } };
})();
