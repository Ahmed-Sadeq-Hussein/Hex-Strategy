/* What everybody did in one finished fight: a damage chart, then healing, damage taken and turns lost to crowd control.
   Summary.of(fight) gives the numbers, Summary.html(fight) the panel that a replay shows after the last blow. */
const Summary = (() => {
  const esc = s => Describe.esc(s), n = x => Math.round(x).toLocaleString("en"), SIDES = ["Party", "Enemies"];
  function of(f) {
    const why = f.units.map(() => ({}));
    for (const e of (f.log || { events: [] }).events) { const m = e.k === "lost" && why[e.u] && / loses the turn \((.+)\)\.$/.exec(e.txt || ""); if (m) why[e.u][m[1]] = (why[e.u][m[1]] || 0) + 1; }
    const rows = f.units.map((u, i) => {
      const s = u.S, by = Object.entries(s.by).map(([name, b]) => [name, b.dmg]).filter(b => b[1] > 0).sort((a, b) => b[1] - a[1]);
      return { name: u.name.replace(/ \([^)]*\)/g, ""), team: u.team, dmg: s.dmg, heal: s.heal, taken: s.taken, turns: s.turns, lost: s.lost, held: s.held || 0, why: Object.entries(why[i]), kills: s.kills, downs: s.downs, crits: s.crits, by, end: u.fled ? "fled" : u.dead ? "dead" : u.down || u.hp <= 0 ? "down" : "" };
    });
    return { rounds: f.rounds, rows, sides: [0, 1].map(t => { const l = rows.filter(r => r.team === t), sum = k => l.reduce((a, r) => a + r[k], 0); return { dmg: sum("dmg"), heal: sum("heal"), lost: sum("lost"), kills: sum("kills") }; }) };
  }
  function html(f) {
    const d = of(f), top = Math.max(1, ...d.rows.map(r => r.dmg)), side = t => d.rows.filter(r => r.team === t).sort((a, b) => b.dmg - a.dmg), per = Math.max(1, d.rounds);
    const bar = r => `<details class="dmg t${r.team}"><summary title="${esc(r.name)}: ${n(r.dmg)} damage, ${n(r.dmg / per)} a round"><span class="who">${esc(r.name)}</span><span class="track"><i style="width:${r.dmg ? Math.max(1, r.dmg / top * 100) : 0}%"></i></span><b class="num">${n(r.dmg)}</b></summary><p class="small dim">${r.by.length ? r.by.map(([k, v]) => `${esc(k)} ${n(v)}`).join(", ") + `. That is ${n(r.dmg / per)} a round.` : "Dealt no damage."}</p></details>`;
    const chart = [0, 1].map(t => `<div><h4>${SIDES[t]}: ${n(d.sides[t].dmg)} damage</h4>${side(t).map(bar).join("")}</div>`).join("");
    const line = r => `<tr><td>${esc(r.name)}${r.end ? ` <span class="dim small">${r.end}</span>` : ""}</td><td class="num">${n(r.heal)}</td><td class="num">${n(r.taken)}</td><td class="num">${r.lost ? `${r.lost} of ${r.turns}${r.why.length ? ` <span class="dim small">${r.why.map(([k, c]) => esc(k) + (c > 1 ? " x" + c : "")).join(", ")}</span>` : ""}` : "0"}</td><td class="num">${r.held}</td><td class="num">${r.crits}</td><td class="num">${r.kills}</td><td class="num">${r.downs}</td></tr>`;
    return `<section class="fightsum stack" aria-label="Fight summary"><h3>How the fight went</h3><p>${d.rounds} round${d.rounds === 1 ? "" : "s"}. Your party healed <b>${n(d.sides[0].heal)}</b> hit points and lost <b>${d.sides[0].lost}</b> turn${d.sides[0].lost === 1 ? "" : "s"} to crowd control. The enemies healed <b>${n(d.sides[1].heal)}</b> and lost <b>${d.sides[1].lost}</b>.</p><h4>Damage dealt</h4><p class="small dim">Press a bar to see which attacks and spells did it.</p><div class="dmgs">${chart}</div>
      <div class="scroll" tabindex="0" role="region" aria-label="Healing, damage taken and lost turns"><table><thead><tr><th>Who</th><th>Healing</th><th>Damage taken</th><th>Own turns lost</th><th>Enemy turns denied</th><th>Critical hits</th><th>Kills</th><th>Times down</th></tr></thead><tbody>${side(0).concat(side(1)).map(line).join("")}</tbody></table></div><p class="small dim">A turn counts as lost when a condition such as stunned or paralysed takes it away. Being at 0 hit points does not count.</p></section>`;
  }
  return { of, html };
})();
