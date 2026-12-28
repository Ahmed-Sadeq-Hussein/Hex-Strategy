/* Compare two setups: is B really different from A, or is it luck? */
const Compare = (() => {
  const esc = Describe.esc, pc = x => Results.pc(x); let A = null;
  const side = s => { const c = {}; for (const x of s) c[x.name] = (c[x.name] || 0) + 1; return c; };
  /* What changed, in words. */
  function diff(a, b, names) {
    const out = [], P = n => n === undefined ? "" : n;
    [0, 1].forEach(t => {
      const x = side(a.sides[t]), y = side(b.sides[t]), gone = [], come = [];
      for (const k of new Set([...Object.keys(x), ...Object.keys(y)])) { const d = (y[k] || 0) - (x[k] || 0); if (d < 0) gone.push((d < -1 ? -d + " " : "") + k); if (d > 0) come.push((d > 1 ? d + " " : "") + k); }
      if (gone.length || come.length) out.push(`${names[t]}: ` + (gone.length && come.length ? `${gone.join(", ")} became ${come.join(", ")}` : come.length ? `added ${come.join(", ")}` : `removed ${gone.join(", ")}`));
      else if (JSON.stringify(a.sides[t]) !== JSON.stringify(b.sides[t]) || JSON.stringify((a.start || [])[t]) !== JSON.stringify((b.start || [])[t])) out.push(`${names[t]}: gear, buffs or numbers`);
      if ((a.plan || [])[t] !== (b.plan || [])[t]) out.push(`${names[t]} plan: ${Engine.PLANS[a.plan[t]].name} became ${Engine.PLANS[b.plan[t]].name}`);
      if ((a.policy || [])[t] !== (b.policy || [])[t]) out.push(`${names[t]} powers: ${b.policy[t] === "all" ? "use everything" : "hold resources back"}`);
    });
    if (JSON.stringify(a.map.rows) !== JSON.stringify(b.map.rows)) out.push(`map: ${a.map.name} became ${b.map.name}`); if (a.map.light !== b.map.light) out.push("light");
    if (JSON.stringify(a.rules || {}) !== JSON.stringify(b.rules || {})) out.push("house rules"); if (a.surprise !== b.surprise) out.push("surprise"); if (a.gap !== b.gap || JSON.stringify(a.spots) !== JSON.stringify(b.spots)) out.push("starting positions"); if (JSON.stringify(a.goal || 0) !== JSON.stringify(b.goal || 0)) out.push("the goal");
    return out;
  }
  /* The difference, its margin of error, and how many fights would settle it. */
  function judge(a, b) {
    const w = b.win - a.win, we = 1.96 * Math.sqrt(Math.max(0.0025, a.win * (1 - a.win)) / a.n + Math.max(0.0025, b.win * (1 - b.win)) / b.n), d = b.danger - a.danger, de = 1.96 * Math.sqrt(a.swing ** 2 / a.n + b.swing ** 2 / b.n);
    return { w, we, d, de, sure: Math.abs(d) > de || Math.abs(w) > we, need: Math.abs(d) > 0.5 ? Math.ceil((a.swing ** 2 + b.swing ** 2) * 1.96 ** 2 / d ** 2 / 50) * 50 : null };
  }
  function html(r) {
    const same = A && A.sand === r.sand, nm = r.sand ? ["Blue", "Orange"] : ["Party", "Enemies"], who = r.sand ? "Blue" : "The party";
    if (!same) return `<p class="dim">Keep this result, change one thing such as an item or a creature, and run again. The two are then compared, with a check for luck.</p><div><button class="btn" data-a="keepA">Keep this as A</button></div>`;
    if (A === r) return `<p>This is <b>A</b>. Now change one thing above and run the fights again.</p><div><button class="btn" data-a="dropA">Forget it</button></div>`;
    const j = judge(A.s, r.s), ch = diff(A.setup, r.setup, nm), s1 = v => (v > 0 ? "+" : "") + v;
    return `<p>${!ch.length ? "<b>Nothing changed</b> between A and B, so any difference is the dice." : j.sure ? `<b>${j.d < 0 ? "B is safer" : "B is more dangerous"}</b> for ${r.sand ? "blue" : "the party"}, by more than luck explains.` : `<b>No clear difference.</b> A gap this small could be luck.${j.need && j.need <= 20000 ? ` Settling it would take about ${j.need.toLocaleString("en")} fights of each.` : ""}`}</p>
      <div class="scroll"><table><thead><tr><th></th><th class="n">${who} wins</th><th class="n">Danger</th><th class="n">Someone falls</th><th class="n">Rounds</th></tr></thead><tbody>${[["A", A.s], ["B, this run", r.s]].map(([n, s]) => `<tr><td><b>${n}</b></td><td class="n">${pc(s.win)}</td><td class="n">${s.danger.toFixed(0)}</td><td class="n">${pc(s.anyDown)}</td><td class="n">${s.rounds.toFixed(1)}</td></tr>`).join("")}<tr><td>Difference</td><td class="n">${s1(Math.round(j.w * 100))} points<br><span class="dim small">give or take ${Math.round(j.we * 100)}</span></td><td class="n">${s1(+j.d.toFixed(1))}<br><span class="dim small">give or take ${j.de.toFixed(1)}</span></td><td></td><td></td></tr></tbody></table></div>${ch.length ? `<p class="small dim">Changed: ${esc(ch.join("; "))}.</p>` : ""}${ch.length > 1 ? `<p class="small dim">More than one thing changed, so this does not show which one mattered.</p>` : ""}<div class="row"><button class="btn" data-a="keepA">Make this the new A</button><button class="btn" data-a="dropA">Forget A</button></div>`;
  }
  return { html, judge, diff, set: r => { A = r; } };
})();
