/* "Tip the scales": after a run, tests changes on the same fight and puts the one you like into the setup.
   A "deal" is one change: { tok, side, row } gives a buff to a side (row = null) or to one line of it; tok "more" and "fewer" change how many there are. */
const TipPanel = (() => {
  const esc = Describe.esc, LOOK = 60, FULL = 200, TOP = 8, SEED = 7001, MOST = 60;
  let A;
  const pc = x => Results.pc(x), who = (r, t) => r.sand ? ["Blue", "Orange"][t] : ["Party", "Enemies"][t], the = (r, t) => r.sand ? ["blue", "orange"][t] : ["the party", "the enemies"][t], wins = r => r.sand ? "Blue wins" : "Party wins";
  const state = r => r.tip = r.tip || { rows: null, mix: [], side: 0, row: "", kind: "hp", level: "25", aim: Math.round(r.s.win * 100) >= 50 ? 40 : 60, note: "", found: null, dir: null };
  const nameOf = d => d.tok === "more" ? "One more" : d.tok === "fewer" ? "One fewer" : Extras.buff(d.tok).name;
  const target = (r, d) => d.row == null ? who(r, d.side) : A.sheet(r.from.sides[d.side][d.row][0]).name;
  const words = (r, d) => d.tok === "more" || d.tok === "fewer" ? `${nameOf(d)} ${A.sheet(r.from.sides[d.side][d.row][0]).name}` : `${target(r, d)}: ${nameOf(d)}`;
  /* The setup with these changes made. Works on a copy. */
  function change(from, deals) {
    const s = JSON.parse(JSON.stringify(from));
    for (const d of deals) s.sides[d.side].forEach((e, i) => {
      if (d.row != null && d.row !== i) return;
      if (d.tok === "more") e[1]++; else if (d.tok === "fewer") e[1]--;
      else { const kind = d.tok.startsWith("tip:") && !d.tok.startsWith("tip:res:") ? d.tok.split(":").slice(0, 2).join(":") + ":" : null; e[2] = [...(e[2] || []).filter(k => k !== d.tok && !(kind && k.startsWith(kind))), d.tok]; }   // a new level replaces the old one
    });
    if (deals.some(d => d.tok === "more" || d.tok === "fewer")) s.spots = null;
    s.sides = s.sides.map(l => l.filter(e => e[1] > 0));
    return s;
  }
  const size = s => s.sides.flat().reduce((a, e) => a + e[1], 0), fits = s => s.sides.every(l => l.length) && size(s) <= MOST;
  const play = (r, deals, n, from) => Runner.run(A.build(change(r.from, deals), r.sand), n, SEED + (from || 0)), test = async (r, deals) => Score.summarise(await play(r, deals, FULL));
  /* Runs jobs a few at a time, so Stop takes effect quickly. */
  async function each(S, l, f) { let i = 0; await Promise.all([0, 1, 2].map(async () => { while (i < l.length && !S.stop) await f(l[i++]); })); }
  /* What to try when helping side t: strengthen it, or weaken the other side. */
  function ideas(r, t) {
    const o = 1 - t, l = [], biggest = k => r.from.sides[k].map((e, i) => [e[1], i]).sort((a, b) => b[0] - a[0])[0];
    for (const tok of Tips.HELP) l.push({ tok, side: t, row: null });
    const w = Tips.worst(r.s.taken && r.s.taken[t]); if (w && !["bludgeoning", "piercing", "slashing"].includes(w)) l.push({ tok: "tip:res:" + w, side: t, row: null });
    for (const tok of Tips.HINDER) l.push({ tok, side: o, row: null });
    const m = biggest(t), f = biggest(o); l.push({ tok: "more", side: t, row: m[1] }); if (f[0] > 1) l.push({ tok: "fewer", side: o, row: f[1] });
    return l.filter(d => fits(change(r.from, [d])) && !(d.row == null && r.from.sides[d.side].every(e => (e[2] || []).includes(d.tok))));
  }
  const logit = p => { const q = Math.max(0.01, Math.min(0.99, p)); return Math.log(q / (1 - q)); };
  const kindOf = d => d.side + d.tok.replace(/^(tip:[a-z]+):.*$/, "$1");
  /* Up to three changes whose tested effects should add up to the win rate asked for. Effects add in log-odds, not in points. */
  function guess(base, rows, aim, k) {
    const want = logit(aim) - logit(base), R = rows.map(x => ({ x, v: logit(x.s.win) - logit(base) })).filter(q => Math.sign(q.v) === Math.sign(want) && Math.abs(q.v) > 0.1), out = [];
    const put = set => { const v = set.reduce((a, q) => a + q.v, 0); out.push({ deals: set.map(q => q.x.d), miss: Math.abs(v - want) + 0.06 * (set.length - 1) }); };
    R.forEach((a, i) => { put([a]); R.slice(i + 1).forEach((b, j) => { if (kindOf(a.x.d) === kindOf(b.x.d)) return; put([a, b]); R.slice(i + j + 2).forEach(c => { if (kindOf(c.x.d) !== kindOf(a.x.d) && kindOf(c.x.d) !== kindOf(b.x.d)) put([a, b, c]); }); }); });
    return out.sort((a, b) => a.miss - b.miss).slice(0, k).map(o => o.deals);
  }

  /* ---- drawing ---- */
  const shift = (base, s) => { const j = Compare.judge(base, s), w = Math.round(j.w * 100); return { j, text: !j.sure ? "no clear change" : w ? `${w > 0 ? "+" : ""}${w} points` : `danger ${j.d > 0 ? "up" : "down"} ${Math.abs(Math.round(j.d))}` }; };
  function table(r, S) {
    const rows = S.rows.slice().sort((a, b) => gain(S, b) - gain(S, a)), b = S.base;
    return `<div class="scroll"><table><thead><tr><th>Change</th><th class="n">${wins(r)}</th><th class="n">Shift</th><th class="n">Danger</th><th></th></tr></thead><tbody><tr><td><b>As set up</b></td><td class="n">${pc(b.win)}</td><td></td><td class="n">${Math.round(b.danger)}</td><td></td></tr>${rows.map(x => { const q = shift(b, x.s), i = S.rows.indexOf(x), t = Extras.buff(x.d.tok); return `<tr class="${q.j.sure ? "" : "dim"}"><td title="${esc(t ? t.text : "")}">${esc(words(r, x.d))}</td><td class="n">${pc(x.s.win)}</td><td class="n">${q.text}</td><td class="n">${Math.round(x.s.danger)}</td><td class="n"><button class="btn tiny" data-tip-mix="${i}" aria-label="Add ${esc(words(r, x.d))} to the mix">Add to mix</button></td></tr>`; }).join("")}</tbody></table></div>`;
  }
  const opt = (l, v) => l.map(([k, n]) => `<option value="${esc(k)}"${String(k) === String(v) ? " selected" : ""}>${esc(n)}</option>`).join("");
  const levels = k => k === "fixed" ? Tips.FIXED.map(t => [t, Extras.buff(t).name]) : k === "count" ? [["more", "One more"], ["fewer", "One fewer"]] : Tips.LIST[k].levels.map(l => [l, Tips.LIST[k].label(l)]);
  const token = S => S.kind === "fixed" || S.kind === "count" ? S.level : `tip:${S.kind}:${S.level}`;
  function mixBox(r, S) {
    const l = r.from.sides[S.side], t = token(S), b = Extras.buff(t), typ = typical(t, S.side);
    return `<div class="fields"><label>Who<select data-tip-set="side">${opt([[0, who(r, 0)], [1, who(r, 1)]], S.side)}</select></label><label>Which of them<select data-tip-set="row">${(S.kind === "count" ? "" : opt([["", "All of them"]], S.row)) + opt(l.map((e, i) => [i, A.sheet(e[0]).name + (e[1] > 1 ? " x" + e[1] : "")]), S.row)}</select></label><label>What<select data-tip-set="kind">${opt([...Object.entries(Tips.LIST).map(([k, d]) => [k, d.name]), ["fixed", "Buffs, curses and potions"], ["count", "How many there are"]], S.kind)}</select></label><label>How much<select data-tip-set="level">${opt(levels(S.kind), S.level)}</select></label></div>
      <p class="small dim">${b ? esc(b.text) + ". " : ""}${typ}</p><div><button class="btn" data-tip-do="add">Add to the mix</button></div>
      ${S.mix.length ? `<div class="row chips">${S.mix.map((d, i) => `<button class="chip on" data-tip-drop="${i}" aria-label="Take out ${esc(words(r, d))}">${esc(words(r, d))} &times;</button>`).join("")}</div><div class="row"><button class="btn" data-tip-do="test">Test this mix</button><button class="btn main" data-tip-do="use">Put it in the fight and run again</button></div>` : `<p class="dim small">The mix is empty. Add a change here or from a list of tested changes.</p>`}
      ${S.tried ? tried(r, S) : ""}`;
  }
  function tried(r, S) { const q = shift(S.base, S.tried.s); return `<p role="status"><b>${wins(r)} ${pc(S.base.win)} before, ${pc(S.tried.s.win)} with ${S.tried.text}.</b> Danger ${Math.round(S.base.danger)} to ${Math.round(S.tried.s.danger)}. ${q.j.sure ? `The change is ${q.text}, give or take ${Math.round(q.j.we * 100)}.` : "That is within luck, so it may do nothing."}</p>`; }
  const list = (r, S) => !S.rows || !S.rows.length ? "" : `<h3>Helping ${the(r, S.dir)}</h3>${table(r, S)}<p class="small dim">Strongest first. Grey rows are within luck. Points are percentage points of ${wins(r).toLowerCase()}. The strongest ${TOP} are tested ${FULL} times, the others ${LOOK}.</p>`;
  function html(r) {
    const S = state(r), busy = S.busy;
    return `<p class="dim">Tests changes on this same fight and shows how far each one moves the result.</p>
      <div class="row"><button class="btn" data-tip-do="help0" ${busy ? "disabled" : ""}>What would help ${the(r, 0)}?</button><button class="btn" data-tip-do="help1" ${busy ? "disabled" : ""}>What would help ${the(r, 1)}?</button></div>
      <div class="row"><label class="row small" style="display:flex">Or aim for ${r.sand ? "blue" : "the party"} winning <input type="number" min="5" max="95" data-tip-set="aim" value="${S.aim}" style="width:76px"> % of fights</label><button class="btn" data-tip-do="aim" ${busy ? "disabled" : ""}>Find a mix</button></div>
      <div data-tip-status role="status">${busy ? `<p class="dim">${esc(busy)}</p><div class="bar"><i style="width:2%"></i></div><div><button class="btn tiny" data-tip-do="stop">Stop</button></div>` : S.note ? `<p>${S.note}</p>` : ""}</div>
      <div class="stack" data-tip-table>${list(r, S)}</div>
      <details><summary>What usually works</summary>${findings()}</details>
      <h3>Your mix</h3><div class="stack" data-tip-mixbox>${mixBox(r, S)}</div>`;
  }
  const draw = r => { const el = document.querySelector("[data-r=tip]"); if (el && A.current() === r) el.innerHTML = html(r); };
  const drawMix = r => { const el = document.querySelector("[data-tip-mixbox]"); if (el && A.current() === r) el.innerHTML = mixBox(r, state(r)); };

  /* ---- running ---- */
  async function base(r) { const S = state(r); return S.base = S.base || await test(r, []); }
  const bar = p => { const i = document.querySelector("[data-tip-status] .bar i"); if (i) i.style.width = Math.round(p * 100) + "%"; };
  /* Every idea gets a short look. The strongest ones then get more fights, so the ones worth using are measured best. */
  async function measure(r, t) {
    const S = state(r); if (S.rows && S.dir === t && !S.part) return;
    await base(r); S.rows = []; S.dir = t; S.part = true; const l = ideas(r, t), all = l.length * LOOK + TOP * (FULL - LOOK); let done = 0;
    const tell = n => { done += n; if (A.current() !== r) return; bar(done / all); const el = document.querySelector("[data-tip-table]"); if (el) el.innerHTML = list(r, S); };
    await each(S, l, async d => { try { const f = await play(r, [d], LOOK); S.rows.push({ d, f, s: Score.summarise(f) }); } catch (e) { /* no room on the map for this one */ } tell(LOOK); });
    const best = S.rows.slice().sort((a, b) => gain(S, b) - gain(S, a)).slice(0, TOP);
    await each(S, best, async x => { x.f = x.f.concat(await play(r, [x.d], FULL - LOOK, LOOK)); x.s = Score.summarise(x.f); tell(FULL - LOOK); });
    for (const x of S.rows) delete x.f; S.part = !!S.stop;
  }
  const gain = (S, x) => (S.dir === 0 ? 1 : -1) * ((x.s.win - S.base.win) * 100 - (x.s.danger - S.base.danger));
  async function guard(r, text, f) {
    const S = state(r); if (S.busy) return; S.busy = text; S.stop = false; S.note = ""; draw(r);
    try { await f(S); } catch (e) { S.note = esc(e.message); }
    if (S.stop && !S.note) S.note = "Stopped early. The changes below were tested before that."; S.busy = null; draw(r);
  }
  const help = (r, t) => guard(r, `Testing changes that help ${the(r, t)}...`, () => measure(r, t));
  const findMix = r => guard(r, "Testing changes one by one, then the best mixes...", async S => {
    const aim = S.aim / 100, b = await base(r), W = r.sand ? "Blue" : "The party"; if (Math.abs(b.win - aim) < 0.04) { S.note = `${W} already wins ${pc(b.win)}, which is close enough.`; return; }
    await measure(r, aim > b.win ? 0 : 1); if (S.stop) return;
    const sets = guess(b.win, S.rows.filter(x => Compare.judge(b, x.s).sure), aim, 4)   // only changes that clearly did something
     .filter(x => fits(change(r.from, x))); if (!sets.length) { S.note = "None of the tested changes moves the fight that way."; return; }
    const got = (await Promise.all(sets.map(async deals => { try { return { deals, s: await test(r, deals) }; } catch (e) { return null; } }))).filter(Boolean).sort((x, y) => Math.abs(x.s.win - aim) - Math.abs(y.s.win - aim))[0];
    if (!got) { S.note = "None of the mixes fits on this map."; return; }
    S.mix = got.deals; S.tried = { s: got.s, text: "this mix" }; const off = Math.abs(got.s.win - aim);
    S.note = off < 0.08 ? `Found a mix that gives ${pc(got.s.win)}. It is under "Your mix" below.` : `The closest mix gives ${pc(got.s.win)}. It is under "Your mix" below. Bigger changes would be needed to get to ${S.aim}%.`;
  });
  const tryMix = r => guard(r, "Testing your mix...", async S => { await base(r); const m = S.mix.slice(), c = change(r.from, m); if (!fits(c)) throw new Error("Each side needs at least one creature, and sixty is the limit."); S.tried = { s: await test(r, m), text: m.length > 1 ? "this mix" : esc(words(r, m[0])) }; });
  function put(S, d) { const same = S.mix.findIndex(x => kindOf(x) === kindOf(d) && x.row === d.row && !d.tok.startsWith("tip:res:") && !["more", "fewer"].includes(d.tok)); if (same >= 0) S.mix[same] = d; else if (["more", "fewer"].includes(d.tok) || !S.mix.some(x => x.tok === d.tok && x.side === d.side && x.row === d.row)) S.mix.push(d); S.tried = null; }
  function click(b, r) {
    const S = state(r), d = b.dataset;
    if (d.tipDo === "stop") { S.stop = true; b.disabled = true; b.textContent = "Stopping..."; return; }
    if (S.busy) return A.toast("Wait for the test to finish, or stop it.");
    if (d.tipMix) { put(S, S.rows[+d.tipMix].d); drawMix(r); A.toast("Added to your mix below."); }
    else if (d.tipDrop) { S.mix.splice(+d.tipDrop, 1); S.tried = null; drawMix(r); }
    else if (d.tipDo === "help0" || d.tipDo === "help1") help(r, +d.tipDo.slice(4));
    else if (d.tipDo === "aim") findMix(r);
    else if (d.tipDo === "test") tryMix(r);
    else if (d.tipDo === "add") { put(S, { tok: token(S), side: S.side, row: S.row === "" ? null : +S.row }); drawMix(r); }
    else if (d.tipDo === "use") { const c = change(r.from, S.mix); if (!fits(c)) return A.toast("Each side needs at least one creature, and sixty is the limit."); A.apply(r, S.mix.slice()); }
  }
  function set(t, r) {
    const S = state(r), k = t.dataset.tipSet;
    if (k === "aim") { S.aim = t.value = Math.max(5, Math.min(95, Math.round(+t.value) || 50)); return; }
    S[k] = k === "side" ? +t.value : t.value;
    if (k === "side") S.row = ""; if (k === "kind") S.level = String(levels(S.kind)[0][0]); if (S.kind === "count" && S.row === "") S.row = "0";
    drawMix(r); const el = document.querySelector(`[data-tip-set="${k}"]`); if (el) el.focus();
  }

  /* ---- what the experiment found (see TIP_STUDY in tip-study.js) ---- */
  const study = tok => typeof TIP_STUDY === "undefined" ? null : TIP_STUDY.rows.find(x => x[0] === tok);
  const typical = (tok, side) => { const x = study(tok); if (!x) return ""; const v = x[1 + side]; return `In an even fight this usually moves the win rate by about ${Math.abs(v)} points ${v >= 0 ? "in their favour" : "against them"}.`; };
  function findings() {
    const label = k => k === "worst" ? "Resists the damage they suffer most" : k === "more" ? "One more of the most common creature" : Extras.buff(k).name, bar = v => `<td class="n">${v > 0 ? "+" : ""}${v}</td><td style="width:22%"><div class="bar" style="height:10px"><i style="width:${Math.min(100, Math.abs(v) * 2)}%;background:var(${v < 0 ? "--enemy" : "--party"})"></i></div></td>`;
    return `<div class="scroll"><table><thead><tr><th>Given to a whole side</th><th class="n" colspan="2">If the party has it</th><th class="n" colspan="2">If the enemies have it</th></tr></thead><tbody>${TIP_STUDY.rows.map(([k, p, e]) => `<tr><td>${esc(label(k))}</td>${bar(p)}${bar(e)}</tr>`).join("")}</tbody></table></div><p class="small dim">Percentage points added to, or taken from, the win rate of the side that has it. Averages over ${TIP_STUDY.fights} near-even fights, ${TIP_STUDY.runs} runs of each, good to about 3 to 10 points. One fight can differ a lot from the average.</p>`;
  }
  return { html, findings, click, set, change, guess, ideas, start: o => { A = o; } };
})();
