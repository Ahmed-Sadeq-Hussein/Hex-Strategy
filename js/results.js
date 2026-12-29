/* The evaluation screen: verdict, scores, charts and advice. */
const Results = (() => {
  /* The Sandbox has a blue and an orange side instead of a party and its enemies. */
  let N = {}; const FIGHT = { a: "party", A: "Party", the: "the party", The: "The party", b: "enemies", B: "Enemies", rounds: 25 }, SAND = { a: "blue", A: "Blue", the: "blue", The: "Blue", b: "orange", B: "Orange", rounds: 25 };
  const esc = Describe.esc, pc = x => (x > 0 && x < 0.01 ? "<1" : x < 1 && x > 0.99 ? ">99" : Math.round(x * 100)) + "%", f1 = x => x >= 10 ? Math.round(x) : x.toFixed(1);
  const PARTS = [["damage", "Damage", "--c1"], ["support", "Buffs and protection", "--c2"], ["control", "Control", "--c3"], ["healing", "Healing", "--c4"]];
  function dial(d) {
    const pt = (v, r) => { const a = Math.PI * (1 - v / 100); return [100 + Math.cos(a) * r, 100 - Math.sin(a) * r]; };
    const arc = (a, b, r) => { const p = pt(a, r), q = pt(b, r); return `M${p} A${r} ${r} 0 0 1 ${q}`; };
    let from = 0; const segs = Score.BANDS.map((b, i) => { const to = Math.min(100, b[0]), s = `<path d="${arc(from + 0.6, to - 0.6, 82)}" fill="none" stroke="var(--enemy)" stroke-opacity="${0.18 + i * 0.16}" stroke-width="16"/>`; from = to; return s; }).join("");
    const [x, y] = pt(d, 82);
    return `<svg class="dial" viewBox="0 0 200 122" role="img" aria-label="Danger score ${Math.round(d)} out of 100">${segs}<circle cx="${x}" cy="${y}" r="11" fill="var(--paper)" stroke="var(--ink)" stroke-width="4"/><text x="100" y="98" text-anchor="middle" style="font:600 46px var(--head);fill:var(--ink)">${Math.round(d)}</text><text x="100" y="117" text-anchor="middle">${N === FIGHT ? "danger" : "danger to blue"}, out of 100</text></svg>`;
  }
  function curve(c) {
    const W = 560, H = 220, L = 38, R = 86, T = 10, B = 30, n = c.length - 1 || 1, X = i => L + (W - L - R) * i / n, Y = v => T + (H - T - B) * (1 - v);
    const line = t => c.map((p, i) => (i ? "L" : "M") + X(i).toFixed(1) + " " + Y(p[t]).toFixed(1)).join("");
    let ya = Y(c[n][0]), yb = Y(c[n][1]); if (Math.abs(ya - yb) < 16) { const m = (ya + yb) / 2; if (ya <= yb) { ya = m - 8; yb = m + 8; } else { ya = m + 8; yb = m - 8; } }
    const every = Math.ceil(n / 8);
    return `<svg class="chart" viewBox="0 0 ${W} ${H}" data-curve role="img" aria-label="Average hit points left on each side, round by round">${[0, 0.5, 1].map(v => `<line x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--line)"/><text x="${L - 6}" y="${Y(v) + 4}" text-anchor="end">${v * 100}%</text>`).join("")}${c.map((_, i) => i % every ? "" : `<text x="${X(i)}" y="${H - 10}" text-anchor="middle">${i ? i : "Start"}</text>`).join("")}
      <path d="${line(0)}" fill="none" stroke="var(--party)" stroke-width="2.5"/><path d="${line(1)}" fill="none" stroke="var(--enemy)" stroke-width="2.5"/><text x="${W - R + 8}" y="${ya + 4}">${N.A}</text><text x="${W - R + 8}" y="${yb + 4}">${N.B}</text><line class="cross" y1="${T}" y2="${H - B}" stroke="var(--ink2)" visibility="hidden"/><rect x="${L}" y="0" width="${W - L - R}" height="${H}" fill="transparent"/></svg>`;
  }
  function hist(h) {
    const W = 420, H = 180, L = 6, B = 40, bw = (W - L * 2) / 10, m = Math.max(...h, 0.01);
    return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="How often each danger score came up">${h.map((v, i) => { const y = 18 + (H - B - 18) * (1 - v / m), hh = H - B - y; return `<g data-tip="Danger ${i * 10} to ${i * 10 + 9}: ${pc(v)} of fights"><rect x="${L + i * bw}" y="0" width="${bw}" height="${H - B}" fill="transparent"/>${v ? `<path d="M${L + i * bw + 1} ${H - B}v${-Math.max(0, hh - 4)}q0 -4 4 -4h${bw - 10}q4 0 4 4v${Math.max(0, hh - 4)}z" fill="var(--enemy)"/>` : ""}${v === m ? `<text x="${L + (i + 0.5) * bw}" y="${y - 5}" text-anchor="middle">${pc(v)}</text>` : ""}</g><text x="${L + (i + 0.5) * bw}" y="${H - B + 16}" text-anchor="middle">${i * 10}</text>`; }).join("")}<line x1="${L}" x2="${W - L}" y1="${H - B}" y2="${H - B}" stroke="var(--ink2)"/><text x="${W / 2}" y="${H - 6}" text-anchor="middle">Danger score of single fights</text></svg>`;
  }
  function contributions(s) {
    const max = Math.max(...s.kinds.map(u => u.total), 1);
    const rows = t => s.kinds.filter(u => u.team === t).map(u => `<tr class="${t ? "enemy" : ""}"><td><div class="row" style="flex-wrap:nowrap"><span class="tok ${t ? "enemy" : ""}" style="width:30px;height:30px;font-size:11px">${esc(Board.initials(u.name))}</span><b>${esc(u.name)}${u.count > 1 ? " x" + u.count : ""}</b></div></td><td>${u.grade ? `<span class="grade" title="Compared with the average of its own side">${u.grade}</span>` : ""}</td><td style="width:26%"><div class="mix" style="width:${Math.max(6, u.total / max * 100)}%">${PARTS.map(([k, n, c]) => u[k] / Math.max(1, u.total) > 0.005 ? `<i style="flex:${u[k]};background:var(${c})" data-tip="${esc(u.name)}: ${n.toLowerCase()} ${f1(u[k])} a fight"></i>` : "").join("")}</div></td>${PARTS.map(([k]) => `<td class="n">${f1(u[k])}</td>`).join("")}<td class="n">${f1(u.taken)}</td><td class="n">${pc(u.fell)}</td></tr>`).join("");
    return `<div class="scroll"><table><thead><tr><th>Creature</th><th>Grade</th><th>Share of the work</th>${PARTS.map(p => `<th class="n">${p[1]}</th>`).join("")}<th class="n">Damage taken</th><th class="n">Falls in</th></tr></thead><tbody>${rows(0)}${rows(1)}</tbody></table></div>`;
  }
  function abilities(s) {
    const list = []; for (const u of s.kinds) for (const [k, b] of Object.entries(u.by)) if (b.uses > 0.05 || b.dmg > 0.5) list.push([u, k, b]);
    list.sort((a, b) => b[2].dmg - a[2].dmg);
    return `<div class="scroll"><table><thead><tr><th>Ability</th><th>Used by</th><th class="n">Uses a fight</th><th class="n">Damage a fight</th><th class="n">Damage a use</th></tr></thead><tbody>${list.slice(0, 14).map(([u, k, b]) => `<tr><td><b>${esc(k)}</b></td><td>${esc(u.name)}</td><td class="n">${f1(b.uses)}</td><td class="n">${f1(b.dmg)}</td><td class="n">${b.uses > 0.05 ? f1(b.dmg / b.uses) : ""}</td></tr>`).join("")}</tbody></table></div>`;
  }
  function ablation(list, s) {
    if (!list) return `<p class="dim">Testing the fight again without each kind of ability...</p><div class="bar"><i style="width:30%"></i></div>`;
    if (!list.length) return `<p class="dim">Nobody here has areas, buffs, control, healing or limited uses to take away.</p>`;
    const row = (n, r, base) => `<tr><td>${n}</td><td class="n">${pc(r.win)}</td><td class="n"><b>${Math.round(r.danger)}</b></td><td style="width:34%"><div class="bar" style="height:12px"><i style="width:${r.danger}%;background:var(--enemy)"></i></div></td><td class="n">${base ? "" : (d => (Math.abs(d) < 2 ? "no real change" : (d > 0 ? "+" : "") + Math.round(d)))(r.danger - s.danger)}</td></tr>`;
    return `<div class="scroll"><table><thead><tr><th>Version of the fight</th><th class="n">${N.A} wins</th><th class="n">Danger</th><th></th><th class="n">Change</th></tr></thead><tbody>${row("<b>As set up</b>", s, 1)}${list.map(a => row(esc(a.name), a.s)).join("")}</tbody></table></div>`;
  }
  function advice(s, bk, abl, sheets) {
    const o = [], P = s.kinds.filter(u => u.team === 0), E = s.kinds.filter(u => u.team === 1);
    if (bk) { const w = { Trivial: 5, Low: 14, Moderate: 25, High: 45, "Beyond high": 70 }[bk.label], d = s.danger - w; o.push(`The official budget calls this <b>${bk.label.toLowerCase()}</b> difficulty (${bk.xp.toLocaleString("en")} XP, against ${bk.budget.map(x => x.toLocaleString("en")).join(" / ")} for low / moderate / high). ` + (Math.abs(d) < 14 ? "The simulation roughly agrees." : d > 0 ? "<b>The simulation finds it harsher than that.</b>" : "<b>The simulation finds it gentler than that.</b>")); }
    const weak = P.slice().sort((a, b) => b.fell - a.fell)[0];
    if (weak && weak.fell >= 0.2) o.push(`<b>${esc(weak.name)}</b> is the weak point, falling in ${pc(weak.fell)} of fights.`);
    const top = E.slice().sort((a, b) => b.total - a.total)[0];
    if (top && E.length > 1 && top.grade === "A") o.push(`<b>${esc(top.name)}</b> does ${pc(top.share)} of ${N === FIGHT ? "the enemies'" : "orange's"} work. Stopping ${top.count > 1 ? "them" : "it"} early changes the fight most.`);
    if (abl) {
      const big = abl.filter(a => Math.abs(a.s.danger - s.danger) >= 6).sort((a, b) => Math.abs(b.s.danger - s.danger) - Math.abs(a.s.danger - s.danger))[0];
      if (big) { const up = big.s.danger > s.danger; o.push(`Biggest lever: <b>${esc(big.name.toLowerCase())}</b>, danger goes from ${Math.round(s.danger)} to ${Math.round(big.s.danger)}. ${big.team === 0 && up ? N.The + " leans on this, so blunting it would change the fight a lot." : big.team === 1 && !up ? `This is what makes ${N === FIGHT ? "the enemies" : "orange"} dangerous.` : "Taking it away actually helps, so it may be used poorly here."}`); }
      const flat = abl.filter(a => Math.abs(a.s.danger - s.danger) < 2); if (flat.length && abl.length > 1) o.push(`Little difference: ${flat.map(a => esc(a.name.toLowerCase())).join("; ")}.`);
    }
    const area = P.filter(u => u.casts > 0.2); if (area.length) { const c = area.reduce((a, u) => a + u.casts, 0), h = area.reduce((a, u) => a + u.hits, 0); o.push(`${N.The}'s area effects catch <b>${(h / c).toFixed(1)}</b> enemies a use.` + (h / c < 1.6 && E.reduce((a, u) => a + u.count, 0) > 3 ? " Enemies stay spread out, or a bigger target group is rarely in reach." : "")); }
    const wasted = P.filter(u => u.resisted > 6 && u.resisted > u.damage * 0.25)[0]; if (wasted) o.push(`<b>${esc(wasted.name)}</b> loses about ${f1(wasted.resisted)} damage a fight to resistances and immunities. Magic weapons or another damage type would help.`);
    if (s.swing > 17) o.push("Very swingy: a few early rolls decide it. Expect a different story each time.");
    if (s.stall > 0.05) o.push(`${pc(s.stall)} of fights stall, because neither side can finish the other in ${N.rounds} rounds.`);
    const notes = [...new Set(sheets.filter(x => x.notes && x.notes.length).map(x => x.name + " (" + x.notes.slice(0, 3).join(", ") + ")"))]; if (notes.length) o.push(`Not simulated: ${esc(notes.slice(0, 4).join("; "))}.`);
    return `<ul class="advice">${o.map(x => `<li>${x}</li>`).join("")}</ul>`;
  }
  function sweep(sw) {
    if (!sw) return ""; const W = 560, H = 190, n = sw.points.length, bw = Math.min(62, (W - 20) / n), B = 38;
    return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" style="max-width:640px" aria-label="Danger for each number of ${esc(sw.name)}">${sw.points.map((p, i) => { const h = Math.max(2, (H - B - 20) * p.danger / 100), x = 10 + i * bw, y = H - B - h; return `<g data-tip="${p.k} x ${esc(sw.name)}: danger ${Math.round(p.danger)}, ${N.a} wins ${pc(p.win)}"><rect x="${x}" y="0" width="${bw}" height="${H - B}" fill="transparent"/><path d="M${x + 2} ${H - B}v${-Math.max(0, h - 4)}q0 -4 4 -4h${bw - 12}q4 0 4 4v${Math.max(0, h - 4)}z" fill="var(--enemy)" fill-opacity="${p.k === sw.now ? 1 : 0.45}"/><text x="${x + bw / 2}" y="${y - 5}" text-anchor="middle">${Math.round(p.danger)}</text><text x="${x + bw / 2}" y="${H - B + 16}" text-anchor="middle">${p.k}</text></g>`; }).join("")}<line x1="10" x2="${10 + bw * n}" y1="${H - B}" y2="${H - B}" stroke="var(--ink2)"/><text x="${10 + bw * n / 2}" y="${H - 5}" text-anchor="middle">How many: ${esc(sw.name)}</text></svg>`;
  }
  const planButtons = () => `<p class="dim">Runs this fight again with one side following each battle plan. "Think ahead" is left out because it is slow.</p><div class="row"><button class="btn" data-a="plans" data-side="0">Test plans for ${N.the}</button><button class="btn" data-a="plans" data-side="1">Test plans for ${N === FIGHT ? "the enemies" : "orange"}</button></div>`;
  function plans(p) {
    const good = r => p.side ? r.s.lose : r.s.win, ci = r => { const n = r.s.n, q = good(r); return 1.96 * Math.sqrt(Math.max(0.0025, q * (1 - q)) / n); }, rows = p.rows.slice().sort((a, b) => good(b) - good(a) || (p.side ? b.s.danger - a.s.danger : a.s.danger - b.s.danger)), a = rows[0], z = rows[1], who = p.side ? (N === FIGHT ? "The enemies" : "Orange") : N.The;
    const clear = good(a) - good(z) > Math.hypot(ci(a), ci(z));
    return `<p>${clear ? `<b>${Engine.PLANS[a.k].name}</b> works best for ${who.toLowerCase()} here.` : `No plan is clearly best for ${who.toLowerCase()} here: the top ones are within luck of each other.`}</p><div class="scroll"><table><thead><tr><th>Plan</th><th class="n">${who} win${N === FIGHT && p.side ? "" : "s"}</th><th class="n">Danger</th></tr></thead><tbody>${rows.map(r => `<tr><td><b>${Engine.PLANS[r.k].name}</b><div class="small dim">${Engine.PLANS[r.k].text}</div></td><td class="n">${pc(good(r))}</td><td class="n">${Math.round(r.s.danger)}</td></tr>`).join("")}</tbody></table></div>` + planButtons();
  }
  function html(r) {
    N = Object.assign(r.sand ? SAND : FIGHT, { rounds: r.setup.maxRounds });
    const s = r.s, tile = (n, t) => `<div><div class="num">${n}</div><span>${t}</span></div>`;
    return `<section class="card verdict"><div>${dial(s.danger)}</div><div class="stack"><p class="dim small">${s.n} simulated fights, played by the ${r.rust ? "Rust" : "JavaScript"} engine</p><h2>${N === FIGHT ? s.band[1] : s.win - s.lose > 0.1 ? "Blue is favoured" : s.lose - s.win > 0.1 ? "Orange is favoured" : "Too close to call"}</h2><p>${N === FIGHT ? s.band[2] + " " : ""}${N.The} wins <b>${pc(s.win)}</b> of the time (likely range ${pc(s.ci[0])} to ${pc(s.ci[1])})${N === FIGHT ? "" : `, orange <b>${pc(s.lose)}</b>${s.stall ? ` and nobody <b>${pc(s.stall)}</b>` : ""}`}.${r.setup.goal ? ` <span class="dim">Goal: ${esc(Goals.text(r.setup.goal.k, r.setup.goal.n))}</span>` : ""}</p></div></section>
      <div class="tiles">${tile(pc(s.win), N.a + " wins")}${tile(pc(s.anyDown), "fights where someone falls")}${tile(s.deaths.toFixed(2), N.a + " deaths a fight")}${tile(pc(s.hpLeft), "hit points left after a win")}${tile(s.rounds.toFixed(1), "rounds")}${s.fled > 0.05 ? tile(s.fled.toFixed(1), "run away a fight") : ""}${tile(s.swing < 8 ? "Low" : s.swing < 17 ? "Medium" : "High", "swinginess")}</div>
      <section class="card stack"><h2>What to know</h2><div data-r="advice">${advice(s, r.book, r.abl, r.sheets)}</div></section>
      ${r.from ? `<section class="card stack"><h2>Tip the scales</h2><div class="stack" data-r="tip">${TipPanel.html(r)}</div></section>` : ""}
      <section class="card stack"><h2>Compare with another setup</h2><div class="stack" data-r="cmp">${Compare.html(r)}</div></section>
      <section class="card stack"><div class="row between"><h2>Watch a fight</h2><div class="row">${[["typical", "Typical"], ["closest", "Closest"], ["worst", "Worst for " + N.the], ["best", "Best for " + N.the]].map(([k, n]) => `<button class="btn" data-watch="${k}">${n}</button>`).join("")}</div></div><div data-r="replay"></div></section>
      <section class="card stack"><h2>What decided it</h2><p class="dim">The same fight again, with one kind of ability taken away each time.</p><div data-r="abl">${ablation(r.abl, s)}</div></section>
      <section class="card stack"><h2>Who did what</h2><p class="dim">Average a fight for one creature of each kind, all counted in hit points. Grades compare it with the average of its own side: A is far above, C is about average, E is far below. A buff earns credit when it turns a miss into a hit or stops damage. Control earns the damage the enemy would have dealt.</p><div class="key">${PARTS.map(p => `<span><i style="background:var(${p[2]})"></i>${p[1]}</span>`).join("")}</div>${contributions(s)}</section>
      <div class="two"><section class="card stack"><h2>Hit points by round</h2>${curve(s.curve)}</section><section class="card stack"><h2>How much it varies</h2>${hist(s.hist)}</section></div>
      <section class="card stack"><h2>Which plan works best?</h2><div data-r="plans">${r.plans ? plans(r.plans) : planButtons()}</div></section>
      <section class="card stack"><h2>How many is too many?</h2><div data-r="sweep">${r.sweep ? sweep(r.sweep) : `<p class="dim">Tries this fight with different numbers of the most common creature on ${N === FIGHT ? "the enemy" : "the orange"} side.</p><div><button class="btn" data-a="sweep">Test the numbers</button></div>`}</div></section>
      <section class="card stack"><h2>Hardest-working abilities</h2>${abilities(s)}</section>`;
  }
  function wire(root, s) {
    root.addEventListener("mousemove", e => { const t = e.target.closest("[data-tip]"); if (t) return Tip.show(e, esc(t.dataset.tip)); const c = e.target.closest("[data-curve]"); if (!c) return Tip.hide(); const r = c.getBoundingClientRect(), n = s.curve.length - 1, x = (e.clientX - r.left) / r.width * 560, i = Math.round((x - 38) / (560 - 38 - 86) * n), cr = c.querySelector(".cross"); if (i < 0 || i > n) { cr.setAttribute("visibility", "hidden"); return Tip.hide(); } const X = 38 + 436 * i / (n || 1); cr.setAttribute("x1", X); cr.setAttribute("x2", X); cr.setAttribute("visibility", "visible"); Tip.show(e, `${i ? "Round " + i : "Start"}<br>${N.A} ${pc(s.curve[i][0])}<br>${N.B} ${pc(s.curve[i][1])}`); });
    root.addEventListener("mouseleave", () => Tip.hide());
  }
  return { html, plans, planButtons, wire, advice, ablation, sweep, pc };
})();
