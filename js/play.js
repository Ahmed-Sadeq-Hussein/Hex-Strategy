/* Play one side yourself. The engine is given every decision so far and stops when it needs the next one.
   The dice are seeded, so running the same decisions again always reaches the same moment. Undo just drops the last one. */
const Play = (() => {
  const esc = Describe.esc, SLOT = l => "Level " + l;
  let G = null;
  function stop() { if (G && G.board) G.board.stop(); G = null; }
  /* o: root, setup, sheets, team, seed, again()
     duel: { fight(), send(decision), waiting(ask), asked(ask or null) } hands the decisions to a match between two people. jump skips to the present. */
  function start(o) {
    stop();
    const setup = Object.assign({}, o.setup, { plan: (o.setup.plan || ["clever", "clever"]).map(p => p === "ahead" ? "clever" : p) }), W = setup.map.rows[0].length;
    G = { o, setup, P: Engine.prepare(setup), W, script: [], pick: null, slot: 0, rot: 0, at: -1, ask: null, undo: 0 };
    const g = G, f = run(g);
    o.root.innerHTML = `<div class="playbox"></div>`;
    g.board = Replay(o.root.firstChild, f, setup.map, o.sheets, { cell: c => click(c), over: c => { if (G === g && c !== g.at) { g.at = c; if (g.ask) g.board.redraw(); } }, key: e => key(e), paint, ended: () => { if (G === g) menu(); } });
    g.board.panel.innerHTML = `<p class="dim">The fight is starting. You choose as soon as your first turn comes.</p>`; if (o.jump) { g.board.go(g.board.length - 1); menu(); } else g.board.play();
  }
  function run(g) { g.f = g.o.duel ? g.o.duel.fight() : Engine.fight(g.P, g.o.seed, { log: 1, why: 1, play: { team: g.o.team, script: g.script } }); g.next = g.f.ask; g.ask = null; return g.f; }
  function send(...c) { const g = G; if (g.o.duel) { g.pick = null; g.o.duel.send(c); return; } g.script = g.script.concat([c]); g.pick = null; g.board.panel.innerHTML = `<p class="dim">...</p>`; const f = run(g); g.board.extend(f); }
  /* The match has moved on, here or on the other side. */
  function sync(jump) { const g = G; if (!g || !g.o.duel) return; g.pick = null; g.board.panel.innerHTML = `<p class="dim">...</p>`; g.board.extend(run(g), jump); if (jump) menu(); }
  const back = () => G.o.duel ? "" : `<button class="btn" data-g="undo" ${G.script.length ? "" : "disabled"}>Undo</button>`;
  function undo() { const g = G; if (!g.script.length) return; g.script = g.script.slice(0, -1); g.undo++; g.pick = null; g.board.extend(run(g), true); menu(); }
  const name = i => (G.board.units[i] || {}).name || "", cellsOf = i => { const s = G.board.state[i], n = G.board.units[i].n, out = []; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) out.push((s[1] + y) * G.W + s[0] + x); return out; };
  function menu() {
    const g = G, p = g.board.panel, D = g.o.duel; g.ask = g.next; if (D) D.asked(g.ask);
    if (D && g.ask && g.ask.t !== g.o.team) { p.innerHTML = D.waiting(g.ask, name(g.ask.u)); g.ask = null; p.onclick = null; g.board.redraw(); return; }
    if (!g.ask) {
      const w = g.f.winner, mine = g.o.team; if (g.o.done && !g.told) { g.told = 1; g.o.done(g.f, g.undo); } p.innerHTML = `<div class="note"><b>${w === mine ? "You win." : w < 0 ? "Nobody wins." : "You lose."}</b> ${g.f.rounds} round${g.f.rounds === 1 ? "" : "s"}${D ? "" : `, ${g.script.length} decisions`}${g.undo ? `, ${g.undo} taken back` : ""}.</div>${g.o.once ? "" : `<div class="row"><button class="btn main" data-g="again">Play again with new dice</button><button class="btn" data-g="retry">Same dice, start over</button><button class="btn" data-g="undo">Take back the last decision</button></div>`}`; bind(p); g.board.redraw(); return;
    }
    if (g.ask.react) {
      const a = g.ask, r = a.react;
      p.innerHTML = `<div class="note stack react" style="gap:10px" role="group" aria-label="Reaction"><div class="row between"><h3>${esc(name(a.u))} can react</h3><span class="small dim">Round ${a.round}. One reaction a round.</span></div><p>${esc(r.say)}</p><div class="row">${r.opts.map(([id, n, note]) => `<button class="btn" data-g="react" data-v="${esc(id)}"><b>${esc(n)}</b>${note ? ` <span class="small dim">${esc(note)}</span>` : ""}</button>`).join("")}<button class="btn main" data-g="react" data-v="no">Let it pass</button></div></div>
        <div class="row"><button class="btn" data-g="react" data-v="ai">Let the computer decide reactions from now on</button>${back()}</div>`;
      bind(p); g.board.redraw(); return;
    }
    const a = g.ask, k = g.pick && a.list.find(x => x.id === g.pick), groups = [["action", a.act ? "Action" : "Extra attack"], ["bonus", "Bonus action"]];
    p.innerHTML = `<div class="row between"><h3>${esc(name(a.u))}'s turn</h3><span class="small dim">Round ${a.round}. ${a.move} ft. of movement${a.act ? ", action" : ""}${a.bonus ? ", bonus action" : ""}${a.conc ? ". Concentrating on " + esc(a.conc) : ""}</span></div>
      ${k ? aimBox(k) : `${groups.map(([c, n]) => { const l = a.list.filter(x => x.cost === c); return l.length ? `<div class="row"><span class="small dim traylab">${n}</span>${l.map(x => `<button class="chip" data-g="pick" data-v="${esc(x.id)}">${esc(x.name)}${x.slot ? ` <span class="dim">lv ${x.slot}</span>` : x.left != null ? ` <span class="dim">x${x.left}</span>` : ""}</button>`).join("")}</div>` : ""; }).join("")}
        <div class="row"><span class="small dim traylab">Other</span>${[["dash", "Dash", a.can.dash], ["disengage", "Disengage", a.can.disengage], ["dodge", "Dodge", a.can.dodge], ["hide", "Hide", a.can.hide], ["aim", "Steady Aim", a.can.aim], ["free", "Break free of " + a.can.free, a.can.free], ["surge", "Action Surge", a.can.surge]].filter(x => x[2]).map(([c, n]) => `<button class="chip" data-g="do" data-v="${c}"${c === "aim" ? ` title="Bonus action: advantage on your next attack this turn, but you cannot move. Only before you have moved."` : ""}>${esc(n)}</button>`).join("")}${(a.ready || []).map(([id, n]) => `<button class="chip" data-g="ready" data-v="${esc(id)}" title="Use your action to wait, then strike the first enemy that comes within range">Ready ${esc(n)}</button>`).join("")}</div>
        <p class="small dim">${a.reach.length > 1 ? "Press a shaded square to move. Squares with a dot let an enemy strike at you on the way." : "No movement left."}</p>`}
      <div class="row"><button class="btn main" data-g="do" data-v="end">End turn</button><button class="btn" data-g="do" data-v="auto">Let the computer finish this turn</button>${back()}<label class="check small"><input type="checkbox" data-g="quiet" ${a.quiet ? "" : "checked"}>Ask me about reactions</label></div>`;
    bind(p); g.board.redraw();
  }
  function aimBox(k) {
    const m = k.aim, say = { foe: "Pick an enemy on the map or here.", ally: "Pick who gets it.", point: "Press the spot to aim at. The preview shows what it covers.", dir: "Press the direction to aim in.", cell: "Press a shaded square to appear there.", form: "Pick a shape." }[m.k];
    return `<div class="note stack" style="gap:8px"><div class="row between"><b>${esc(k.name)}</b><button class="link small" data-g="cancel">Cancel</button></div>${k.slots.length > 1 ? `<div class="row small">Spell slot ${k.slots.map(l => `<button class="btn tiny" data-g="slot" data-v="${l}" aria-pressed="${l === G.slot}">${SLOT(l)}</button>`).join("")}</div>` : ""}<p class="small">${say || ""}${k.conc && G.ask.conc ? ` This ends ${esc(G.ask.conc)}.` : ""}</p>${m.ids ? `<div class="row">${m.ids.map(i => `<button class="btn tiny" data-g="tgt" data-v="${i}">${esc(name(i))} <span class="dim">${G.board.state[i][2]} hp</span></button>`).join("")}</div>` : ""}${m.forms ? `<div class="row">${m.forms.map(f => `<button class="btn tiny" data-g="tgt" data-v="${f[0]}">${esc(f[1])} <span class="dim">${f[2]} hp</span></button>`).join("")}</div>` : ""}${m.k === "go" ? `<div><button class="btn" data-g="tgt" data-v="0">Use it</button></div>` : ""}${m.wall ? `<div><button class="btn tiny" data-g="turn">Turn the wall</button></div>` : ""}</div>`;
  }
  function bind(p) {
    p.onclick = e => {
      const b = e.target.closest("[data-g]"); if (!b || !G || G.board.playing) return; const v = b.dataset.v, k = b.dataset.g;
      if (k === "pick") { const x = G.ask.list.find(q => q.id === v); if (x.aim.k === "go" && x.slots.length < 2) return send("use", x.id, x.slots[0] || 0, 0); G.pick = v; G.slot = x.slots[0] || 0; G.rot = 0; menu(); }
      else if (k === "cancel") { G.pick = null; menu(); } else if (k === "slot") { G.slot = +v; menu(); } else if (k === "turn") { G.rot = (G.rot + 1) % 4; G.board.redraw(); }
      else if (k === "tgt") send("use", G.pick, G.slot, +v); else if (k === "do") send(v); else if (k === "undo") undo(); else if (k === "react") send("react", v); else if (k === "ready") send("ready", v); else if (k === "quiet") send("quiet", b.checked ? 0 : 1);
      else if (k === "retry") start(G.o); else if (k === "again") start(Object.assign({}, G.o, { seed: 1 + Math.floor(Math.random() * 1e9) }));
    };
  }
  function click(c) {
    const g = G; if (!g || !g.ask || g.ask.react) return; const k = g.pick && g.ask.list.find(x => x.id === g.pick);
    if (!k) { if (g.ask.reach.some(r => r[0] === c)) send("move", c); return; }
    const m = k.aim;
    if (m.ids) { const i = m.ids.find(i => cellsOf(i).includes(c)); if (i !== undefined) send("use", k.id, g.slot, i); }
    else if (m.k === "cell") { if (m.cells.includes(c)) send("use", k.id, g.slot, c); }
    else if (m.k === "point" || m.k === "dir") { if (g.ask.legal(k.id, [c, g.rot])) send("use", k.id, g.slot, [c, g.rot]); }
  }
  /* Arrow keys move a cursor over the squares, Enter presses the one it is on, Escape cancels. */
  function key(e) {
    const g = G; if (!g || !g.ask || g.ask.react) return false; const s = g.board.state[g.ask.u]; if (g.at < 0) g.at = s[1] * g.W + s[0];
    const d = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -g.W, ArrowDown: g.W }[e.key];
    if (d) { const n = g.at + d, H = g.setup.map.rows.length; if (n >= 0 && n < g.W * H && !(Math.abs(d) === 1 && Math.floor(n / g.W) !== Math.floor(g.at / g.W))) g.at = n; g.cursor = 1; g.board.redraw(); return true; }
    if (e.key === "Enter" || e.key === " ") { click(g.at); return true; }
    if (e.key === "Escape" && g.pick) { g.pick = null; menu(); return true; }
    if (e.key.toLowerCase() === "r" && g.pick) { g.rot = (g.rot + 1) % 4; g.board.redraw(); return true; }
    return false;
  }
  function paint(x, S) {
    const g = G; if (!g || !g.ask) return; if (g.ask.react) { const u = g.board.state[g.ask.u], n = g.board.units[g.ask.u].n; if (u) { x.strokeStyle = Board.css("--warn") || "#e0a020"; x.lineWidth = 3; x.strokeRect(u[0] * S, u[1] * S, S * n, S * n); } return; } const W = g.W, k = g.pick && g.ask.list.find(q => q.id === g.pick), sq = (c, col, a, pad = 1) => { x.globalAlpha = a; x.fillStyle = col; x.fillRect((c % W) * S + pad, ((c / W) | 0) * S + pad, S - pad * 2, S - pad * 2); x.globalAlpha = 1; };
    const mine = Board.css(g.o.team ? "--enemy" : "--party"), foe = Board.css("--bad");
    if (!k) for (const [c, , risk] of g.ask.reach) { sq(c, mine, c === g.at ? 0.5 : 0.2); if (risk) { x.fillStyle = foe; x.beginPath(); x.arc((c % W + 0.5) * S, (((c / W) | 0) + 0.5) * S, S * 0.09, 0, 7); x.fill(); } }
    else if (k.aim.ids) { for (const i of k.aim.ids) for (const c of cellsOf(i)) sq(c, k.aim.k === "foe" ? foe : "#1fae6b", 0.4, 0); }
    else if (k.aim.cells) for (const c of k.aim.cells) sq(c, "#8f7ae8", c === g.at ? 0.55 : 0.25);
    else if (g.at >= 0 && (k.aim.k === "point" || k.aim.k === "dir")) { const ok = g.ask.legal(k.id, [g.at, g.rot]); if (ok) for (const c of g.ask.cover(k.id, g.at, g.rot)) sq(c, "#f0602c", 0.42); else sq(g.at, "#888", 0.5); }
    if (g.at >= 0) { x.strokeStyle = Board.css("--ink"); x.lineWidth = 2; x.strokeRect((g.at % W) * S + 1, ((g.at / W) | 0) * S + 1, S - 2, S - 2); }
  }
  return { start, stop, sync, get state() { return G; } };
})();
