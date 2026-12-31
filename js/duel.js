/* The Online 1v1 page: two people, two browsers, no server. Link keeps them connected, Match keeps the rules, and this shows both.
   Everything about a match is saved after every step, so closing the tab or losing the network never ends it. */
const Duel = (() => {
  const esc = Describe.esc, num = n => Math.round(n).toLocaleString("en"), FIELDS = ["arena", "field", "forest", "cave", "dungeon", "graves", "market", "bridge", "tavern", "glacier"], REACT = 20, POINTS = [250, 500, 1000, 2500, 6000];
  let A, main = null, M = null, L = null, stageKey = "", board = null, clock = null, tick = 0, print = "", draft = null, codes = {}, swap = false, busy = false, late = 0, lastPhase = "";
  const pause = Date.now, $ = q => main && main.querySelector(q), mins = s => s < 60 ? s + " seconds" : s / 60 + (s === 60 ? " minute" : " minutes");
  const name = s => String(s == null ? "" : s).replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069]/g, "").trim().slice(0, 20), who = i => M.S.names[i] || (i ? "Player 2" : "Player 1"), foe = () => who(M.them);

  /* ---- keeping it ---- */
  const KEY = "duel:", slot = s => KEY + s.id + ":" + s.me;
  function save() { if (!M || !L) return; try { localStorage.setItem(slot(M.S), JSON.stringify({ S: M.S, W: L.wire.state, t: pause() })); sessionStorage.setItem("duel-now", slot(M.S)); } catch (e) { /* the match goes on, it just cannot be picked up again */ } }
  function forget() { try { if (M) localStorage.removeItem(slot(M.S)); sessionStorage.removeItem("duel-now"); } catch (e) { /* nothing to do */ } }
  function kept(key) { try { const x = JSON.parse(localStorage.getItem(key)); return x && x.S && x.W && Match.settings(x.S.cfg) && Array.isArray(x.S.games) ? x : null; } catch (e) { return null; } }
  function unfinished() { const out = []; try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (!k.startsWith(KEY)) continue; const x = kept(k); if (!x || pause() - x.t > 864e5) { localStorage.removeItem(k); i--; } else out.push([k, x]); } } catch (e) { /* no storage */ } return out.sort((a, b) => b[1].t - a[1].t); }

  /* ---- starting and connecting ---- */
  function open(state, wire) {
    end(); print = print || Match.print(A);
    L = Link.make({ id: state.id, kept: wire, save, deliver: b => { if (M) M.hear(b); }, changed: line,
      about: () => ({ v: print, name: state.names[state.me], cfg: state.me ? undefined : state.cfg }), hello: () => ({ v: print, name: state.names[state.me], me: state.me }),
      welcome: h => { if (h.v !== print) return "You have different versions of the app. Both reload the page, then start again."; if (h.me !== M.them) return "That code is for the other player."; M.S.names[M.them] = name(h.name); return ""; } });
    M = Match.make({ app: A, state, send: b => L.send(b), changed: moved }); if (wire) L.resume(); stageKey = ""; late = 0; clock = null; save();
  }
  function end() { if (board) { board.stop(); board = null; } Play.stop(); basket.close(); if (L) L.close(); L = M = null; codes = {}; swap = false; clock = null; stageKey = ""; }
  const basket = Basket.make({ app: () => A, team: () => M.S.cart, credits: () => M.S.cfg.credits, changed: () => { save(); shop(); } });
  const defaults = () => Object.assign({ credits: 500, map: "arena", mode: "auto", best: 3, turn: 120, shop: 300, name: "" }, A.load("duel-setup", {}));
  async function work(f) { if (busy) return; busy = true; say(""); try { await f(); } catch (e) { say(e.message || "Something went wrong."); } busy = false; }
  const say = t => { const el = $("[data-say]"); if (el) el.textContent = t; };
  const host = () => work(async () => { const { name: n, ...c } = draft, cfg = Match.settings(c); if (!cfg) throw new Error("Choose between 100 and 20,000 points."); A.keep("duel-setup", draft); say("Making your invite..."); open(Match.fresh(Match.random(6), 0, cfg, [name(n), ""])); codes = { mine: await L.invite() }; draw(); });
  /* A code from the other player: an invite, a reply, or either of them again after a dropout. */
  async function read(text) {
    const x = await Link.unpack(text);
    if (x.t === "answer") { if (!M || M.me !== 0) throw new Error("That is a reply. It goes to whoever sent the invite."); await L.accept(x); swap = false; codes.sent = true; return draw(); }
    if (M && M.S.id === x.id) { if (M.me === 0) throw new Error("That is your own invite. Send it to the other player."); codes = { mine: await L.reply(x) }; return draw(); }
    if (M && M.champion() === null && L.met) throw new Error("You are still in another match. Leave that one first.");
    const old = unfinished().find(([, o]) => o.S.id === x.id && o.S.me === 1); if (old) { open(old[1].S, old[1].W); swap = true; codes = { mine: await L.reply(x) }; return draw(); }
    const cfg = Match.settings(x.cfg); if (!cfg) throw new Error("That invite has settings this version does not know. Both reload the page and try again.");
    if (M) forget(); end(); codes = { offer: x, cfg, from: name(x.name) }; draw();
  }
  const join = () => work(async () => { const { offer, cfg, from } = codes; if (offer.v !== (print = print || Match.print(A))) throw new Error("You have different versions of the app. Both reload the page, then ask for a new invite."); A.keep("duel-setup", Object.assign(defaults(), { name: draft.name })); say("Making your reply..."); open(Match.fresh(offer.id, 1, cfg, [from, name(draft.name)])); codes = { mine: await L.reply(offer) }; draw(); });
  const again = () => work(async () => { swap = true; codes = {}; draw(); if (M.me === 0) { codes = { mine: await L.invite() }; draw(); } });

  /* ---- what changed ---- */
  function line(s) { if (s === "on") { if (swap || codes.mine) { swap = false; codes = {}; } save(); stageKey = stageKey === "wait" ? "" : stageKey; draw(); } else if (s === "refused") draw(); chip(); }
  function moved(what) {
    save(); if (!main) return;
    if ((what === "do" || what === "jump" || what === "sync") && Play.state && stageKey.includes("fight") && M.game().quit.every(q => !q)) { if (what !== "sync") Play.sync(what === "jump"); if (what !== "do") A.toast(what === "sync" ? "The two games drifted apart. Lining them up again." : "Both games match again."); return chip(); }
    draw();
  }
  const phase = () => { const g = M.game(), r = M.result(M.S.at); if (M.S.over) return "over"; if (g.quit[0] || g.quit[1]) return "done"; if (g.broken) return "done"; if ((M.stage(M.S.at) || {}).err) return "done"; if (r !== null && g.seen) return "done"; if (M.started(g)) return "fight"; return g.mine ? "wait" : "shop"; };

  /* ---- the page ---- */
  function page(el, app, code) {
    main = el; A = app; Challenge.init(app); draft = draft || defaults(); stageKey = ""; clearInterval(tick); tick = setInterval(beat, 500);
    if (code) history.replaceState(null, "", "#duel");
    if (!M && !code) { let k = null; try { k = sessionStorage.getItem("duel-now"); } catch (e) { /* none */ } const x = k && kept(k); if (x) { open(x.S, x.W); if (M.champion() === null) again(); } }
    el.onclick = e => { const b = e.target.closest("button"); if (b) click(b); };
    el.onchange = el.oninput = e => { const k = e.target.dataset.d; if (!k) return; draft[k] = ["credits", "best", "turn", "shop"].includes(k) ? +e.target.value : e.target.value; if (k === "mode") { const t = $("[data-turns]"); if (t) t.hidden = draft.mode === "auto"; } };
    draw(); if (code) work(() => read(code));
  }
  /* The match itself carries on when the player looks at another page. */
  function stop() { if (board) { board.stop(); board = null; } basket.close(); clearInterval(tick); tick = M ? setInterval(beat, 500) : 0; main = null; stageKey = ""; }
  const opts = (l, v) => l.map(([k, t]) => `<option value="${k}"${String(k) === String(v) ? " selected" : ""}>${t}</option>`).join("");
  const terms = c => `<ul class="small"><li><b>${num(c.credits)} points</b> each, on ${esc((MAPS.find(m => m.id === c.map) || {}).name)}</li><li>${c.mode === "auto" ? "<b>Automatic:</b> the computer plays both teams" : `<b>Manual:</b> you each play your own team${c.turn ? `, with ${mins(c.turn)} for a turn` : ", with no time limit"}`}</li><li>${c.best === 1 ? "One game" : `Best of ${c.best}`}${c.shop ? `, with ${mins(c.shop)} to buy a team` : ", with no time limit for buying"}</li></ul>`;
  const field = n => `<label>Your name<input data-d="name" maxlength="20" value="${esc(draft.name)}" placeholder="${n}"></label>`;
  const privacy = `<p class="small dim">The two browsers connect directly, so each can see the other's internet (IP) address. Only play with people you are happy to share that with. Public servers from Cloudflare and Google help the browsers find each other. They do not see the match.</p>`;
  const give = (label, text, link) => `<label>${label}<textarea readonly rows="3" data-code>${esc(text)}</textarea></label><div class="row"><button class="btn main" data-du="copy">${link ? "Copy invite link" : "Copy reply code"}</button></div>`;
  const ask = (label, go) => `<label>${label}<textarea rows="3" data-paste spellcheck="false" autocomplete="off"></textarea></label><div class="row"><button class="btn" data-du="read">${go}</button></div>`;
  const inviteLink = () => location.href.split("#")[0] + "#duel/" + codes.mine;

  function home() {
    const d = draft, old = unfinished(), T = [[0, "No limit"], [60, "1 minute"], [120, "2 minutes"], [300, "5 minutes"]], P = [[0, "No limit"], [180, "3 minutes"], [300, "5 minutes"], [600, "10 minutes"]];
    return `<div class="stack" style="gap:6px"><h1>Online 1v1</h1><p class="dim">Agree on a number of points, each buy a team in secret, then see whose is better.</p></div>
      ${old.length ? `<section class="card stack"><h2>Unfinished match</h2>${old.slice(0, 3).map(([k, x]) => `<div class="row between"><p>Against <b>${esc(x.S.names[1 - x.S.me]) || "somebody who has not joined yet"}</b>, ${num(x.S.cfg.credits)} points</p><div class="row"><button class="btn main" data-du="resume" data-k="${esc(k)}">Pick it up</button><button class="btn" data-du="drop" data-k="${esc(k)}">Throw it away</button></div></div>`).join("")}</section>` : ""}
      <div class="two"><section class="card stack"><h2>Invite someone</h2><div class="fields">${field("Player 1")}<label>Points each<input type="number" data-d="credits" min="100" max="20000" step="50" value="${d.credits}" list="duelpts"><datalist id="duelpts">${POINTS.map(p => `<option value="${p}">`).join("")}</datalist></label><label>Who plays the teams<select data-d="mode">${opts([["auto", "Automatic: the computer"], ["manual", "Manual: each player"]], d.mode)}</select></label><label>Games<select data-d="best">${opts([[1, "One game"], [3, "Best of 3"], [5, "Best of 5"]], d.best)}</select></label><label>Map<select data-d="map">${opts(FIELDS.map(f => [f, esc(MAPS.find(m => m.id === f).name)]), d.map)}</select></label><label>Time to buy a team<select data-d="shop">${opts(P, d.shop)}</select></label><label data-turns ${d.mode === "auto" ? "hidden" : ""}>Time for a turn<select data-d="turn">${opts(T, d.turn)}</select></label></div><div class="row"><button class="btn main" data-du="host">Make an invite</button></div></section>
      <section class="card stack"><h2>Join a match</h2><p class="dim">Open the link you were sent, or paste it here.</p>${ask("Invite", "Read the invite")}</section></div><p class="note" data-say role="status"></p>${privacy}`;
  }
  const accept = () => `<h1>Online 1v1</h1><section class="card stack"><h2>${codes.from ? esc(codes.from) : "Somebody"} invites you</h2>${terms(codes.cfg)}<div class="fields">${field("Player 2")}</div><div class="row"><button class="btn main" data-du="join">Join</button><button class="btn" data-du="home">No thanks</button></div><p class="note" data-say role="status"></p>${privacy}</section>`;
  /* Swapping codes, at the start or to get back together. */
  function connect(first) {
    const h = M.me === 0, wait = h ? `<p class="dim">Keep this page open. The reply code comes from the other player.</p>` : `<p class="dim">Send this back to ${esc(foe())}. The match opens by itself once they have pasted it. Keep this page open.</p>`;
    return `<section class="card stack"><h2>${first ? (h ? "Send your invite" : "Send your reply") : "Reconnect with new codes"}</h2>${first ? terms(M.S.cfg) : `<p>Nothing is lost. ${h ? "Send this new link, and paste the new reply." : `Ask ${esc(foe())} to press Reconnect and send you a new link, then paste it here.`}</p>`}
      ${codes.mine ? give(h ? "1. Send this link" : first ? "Send this code back" : "2. Send this code back", h ? inviteLink() : codes.mine, h) : h ? `<p class="dim">Making the link...</p>` : ""}
      ${h ? ask("2. Paste the reply code", "Connect") : !codes.mine ? ask("1. Paste the new link", "Read it") : ""}${codes.mine ? (codes.sent ? `<p><b>Connecting...</b></p>` : wait) : ""}
      <p class="note" data-say role="status">${L.state === "refused" ? esc(L.why) + " Some home, school and mobile networks block direct connections. Try again, or try another network." : ""}</p>
      <div class="row">${first ? `<button class="btn" data-du="cancel">Cancel</button>` : `<button class="btn" data-du="later">Back to the match</button>`}${L.state === "refused" ? `<button class="btn main" data-du="again">Try again with new codes</button>` : ""}</div></section>`;
  }
  function draw() {
    if (!main) return;
    if (!M) { main.innerHTML = codes.offer ? accept() : home(); stageKey = ""; return; }
    if (!L.met) { main.innerHTML = `<h1>Online 1v1</h1>${connect(true)}`; stageKey = "wait"; return; }
    if (!$("#dstage")) { main.innerHTML = `<section class="card stack duelbar"><div class="row between"><h1 style="font-size:26px" data-score></h1><p id="dline" role="status"></p></div><div class="row between"><p class="small dim" data-terms></p><div class="row" data-out></div></div><div id="dhelp" class="stack"></div></section><div id="dswap" class="stack"></div><div id="dstage" class="stack"></div>`; stageKey = ""; }
    const s = M.score(), S = M.S, p = phase(), c = S.cfg;
    $("[data-score]").innerHTML = `${esc(who(0))} <span class="num">${s[0]} : ${s[1]}</span> ${esc(who(1))}`;
    $("[data-terms]").textContent = `Game ${S.at + 1}${c.best > 1 ? `, first to ${M.need()} wins` : ""}. ${num(c.credits)} points, ${c.mode === "auto" ? "automatic" : "manual"}, ${(MAPS.find(m => m.id === c.map) || {}).name}.`;
    $("[data-out]").innerHTML = `${["shop", "wait", "fight"].includes(p) && M.result(S.at) === null ? `<button class="btn tiny" data-du="forfeit">Forfeit this game</button>` : ""}<button class="btn tiny" data-du="leave">Leave match</button>`;
    const sk = swap ? "swap" + !!codes.mine + codes.sent + L.state : ""; if ($("#dswap").dataset.k !== sk) { $("#dswap").dataset.k = sk; $("#dswap").innerHTML = swap ? connect(false) : ""; }
    chip(); const key = [S.epoch, S.at, p, p === "wait" ? S.games[S.at].lock.map(Boolean) : "", p === "over" || p === "done" ? S.again + ":" + S.gone + M.champion() : ""].join(); if (key === stageKey) return;
    const from = stageKey; stageKey = key; stage(p, from);
  }
  /* The connection, in words. Being slow or gone never ends a match. */
  function chip() {
    const el = $("#dline"); if (!el || !L) return; const s = L.state, out = L.waiting, left = M.S.gone || M.S.over && ["left", "claim"].includes(M.S.over.why) && M.S.over.by === M.me, T = { on: ["good", "Connected"], slow: ["warn", "Slow connection, still waiting"], lost: ["bad", "Connection lost, trying again"], refused: ["bad", "Not connected"] }[s] || ["warn", "Connecting"];
    const t = `<span class="dot ${left ? "bad" : T[0]}"></span>${left ? esc(foe()) + " has left" : T[1]}${s === "on" && L.trip && !left ? ` <span class="dim">${L.trip} ms</span>` : ""}${out && s !== "on" ? ` <span class="dim">(${out} ${out === 1 ? "move" : "moves"} to send)</span>` : ""}`; if (el.innerHTML !== t) el.innerHTML = t;
    const off = s === "lost" || s === "refused", stuck = late && pause() > late, h = $("#dhelp"), k = M.champion() !== null || swap ? "" : off ? "off" : stuck ? "late" : ""; if (h.dataset.k === k) return; h.dataset.k = k;
    h.innerHTML = k === "off" ? `<div class="note stack" style="gap:8px"><p><b>You are not connected right now, and the match is safe.</b> Short dropouts fix themselves. If it takes longer than a minute, or somebody changed network or closed the page, swap new codes. You can keep playing your own turn.</p><div class="row"><button class="btn main" data-du="again">Reconnect with new codes</button><button class="btn" data-du="claim">Stop waiting and take the win</button></div></div>` : k === "late" ? `<div class="note stack" style="gap:8px"><p>${esc(foe())} is connected but has gone well over time.</p><div class="row"><button class="btn" data-du="claim">Stop waiting and take the win</button></div></div>` : "";
  }

  /* ---- buying, fighting, and the end ---- */
  function stage(p, from) {
    const el = $("#dstage"), S = M.S, g = M.game(); if (board) { board.stop(); board = null; } if (p !== "fight") Play.stop(); if (p !== "shop") document.querySelectorAll("dialog[open]").forEach(d => d.close()); late = 0;
    if (p === "shop") {
      if (!clock || clock.k !== "shop" + S.epoch + S.at) clock = { k: "shop" + S.epoch + S.at, left: S.cfg.shop * 1000, on: S.cfg.shop > 0, done: rush };
      el.innerHTML = `<div class="row between"><h2>${S.at ? "Change your team, or keep it" : "Buy your team"}</h2><p data-time class="num"></p></div><section class="card team stack" id="dteam"></section><div class="row"><button class="btn main" data-du="lock">Lock in this team</button><p class="small dim">${esc(foe())} cannot see your team until you have both locked in.</p></div><p class="note" data-lock role="status"></p>`; shop();
    } else if (p === "wait") { clock = null; if (S.cfg.shop) late = pause() + (S.cfg.shop + 60) * 1000; el.innerHTML = `<section class="card stack"><h2>Your team is locked in</h2><p class="dim">Waiting for ${esc(foe())} to finish buying.</p></section>`; }
    else if (p === "fight") fight(from); else { clock = null; over(p); }
  }
  function shop() { const el = $("#dteam"); if (el) { el.innerHTML = basket.html(); const b = $("[data-du=lock]"); b.disabled = !M.S.cart.length; } }
  /* Out of time: what is in the basket goes in, or something simple if it is empty. */
  function rush() { if (!M.S.cart.length) M.S.cart = Challenge.army(Math.random, M.S.cfg.credits * 0.97, 0.5); const bad = M.lock(M.S.cart); if (bad) { M.S.cart = Challenge.army(Math.random, M.S.cfg.credits * 0.97, 0); M.lock(M.S.cart); } A.toast("Time is up. Your team is locked in."); }
  const roster = i => M.game().show[i].team.map(([r, n]) => (n > 1 ? n + " x " : "") + esc(A.sheet(r).name) + (A.sheet(r).level ? " level " + A.sheet(r).level : "")).join(", ");
  function fight(from) {
    const el = $("#dstage"), S = M.S, at = S.at, X = M.stage(at), manual = S.cfg.mode === "manual", here = from.split(",").slice(0, 2).join() === S.epoch + "," + at;
    el.innerHTML = `<section class="card stack"><div class="row between"><h2>${manual ? "Your fight" : "The computer plays both teams"}</h2><div class="row"><p data-time class="num"></p>${manual ? "" : `<button class="btn tiny" data-du="skip">Skip to the result</button>`}</div></div><p class="small"><b style="color:var(--partyInk)">${esc(who(0))}:</b> ${roster(0)}<br><b style="color:var(--enemyInk)">${esc(who(1))}:</b> ${roster(1)}</p><div data-dr></div></section>`; clock = null;
    const root = $("[data-dr]"), done = () => { if (M && M.S.at === at) { clock = null; M.seen(); } };
    if (!manual) { const f = M.fight(at); board = Replay(root, f, X.setup.map, X.sheets); root.addEventListener("fightend", done, { once: true }); el.skip = () => { board.stop(); board.go(board.length - 1); done(); }; board.play(); return; }
    Play.start({ root, setup: X.setup, sheets: X.sheets, team: M.me, seed: X.seed, once: 1, jump: !here && M.game().script.length > 0, done, duel: {
      fight: () => M.fight(at), send: c => { clock = null; if (!M.decide(c)) A.toast("One moment, the two games are being lined up."); },
      waiting: (a, n) => `<div class="note"><b>${esc(foe())}'s move.</b> ${a.react ? `Choosing a reaction for ${esc(n)}.` : `${esc(n)} is up, round ${a.round}.`}</div>`,
      asked: a => timed(a) } });
    if (matchMedia("(prefers-reduced-motion: reduce)").matches === false) root.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }
  /* A turn has one clock, however many decisions it takes. Reactions have a short one of their own. */
  let turn = { k: "", left: 0 };
  function timed(a) {
    const T = M.S.cfg.turn; late = 0; if (!a || !T) { clock = null; return; }
    if (a.t !== M.me) { clock = null; late = pause() + (T + 45) * 1000; return; }
    if (a.react) { clock = { k: "react", left: REACT * 1000, on: true, done: () => M.decide(["react", "auto"]) }; return; }
    const k = [M.S.epoch, M.S.at, a.round, a.u].join(); if (turn.k !== k) turn = { k, left: T * 1000 }; clock = turn; turn.on = true; turn.done = () => { turn.k = ""; M.decide(["auto"]); };
  }
  /* Clocks stand still while the line is down, because that is nobody's fault. */
  let last = 0, asked = 0;
  function beat() {
    const now = pause(), away = document.hidden || !main, dt = Math.min(away ? 65000 : 5000, now - (last || now)); last = now; if (!M || !L) return; if (L.state === "on" && !L.waiting && now - asked > 5000) { asked = now; M.check(); } const ok = L.state === "on" || L.state === "slow", el = $("[data-time]");
    if (away && !clock && M.S.cfg.turn) { const a = M.asking(M.S.at); if (a && a.t === M.me && M.result(M.S.at) === null) timed(a); }   // somebody who wandered off still has a clock
    if (!ok && late) late += dt; if (clock && clock.on && ok) { clock.left -= dt; if (clock.left <= 0) { const f = clock.done; clock = null; if (el) el.textContent = ""; f(); return; } }
    if (el) { const s = clock && clock.on ? Math.ceil(clock.left / 1000) : null, t = s === null ? "" : `${ok ? "" : "Paused, "}${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; if (el.textContent !== t) el.textContent = t; el.style.color = s !== null && s <= 15 ? "var(--bad)" : ""; }
    if (!M.asking(M.S.at) && phase() === "fight" && M.S.cfg.mode === "manual") late = 0; chip();
  }
  function over(p) {
    const el = $("#dstage"), S = M.S, g = M.game(), r = M.result(S.at), c = M.champion(), me = M.me, X = M.stage(S.at) || {}, f = foe(); let text = "";
    if (S.over) text = { left: S.over.by === me ? `${f} left the match.` : "You left the match.", claim: S.over.by === me ? `You stopped waiting for ${f}.` : `${f} stopped waiting for you.`, team: `${S.over.text || ""} You win by default.`, refused: `${f}'s browser refused your team, so the match is over.` }[S.over.why] || "";
    else if (g.quit[0] || g.quit[1]) text = g.quit[0] && g.quit[1] ? "You both forfeited." : g.quit[me] ? "You forfeited this game." : `${f} forfeited this game.`;
    else if (X.err) text = `These two teams do not fit on this map: ${X.err}`; else if (g.broken) text = "The two browsers saw different fights, so nobody gets this one. This should be rare. If it happens again, both use the same browser.";
    else text = r < 0 ? "Nobody won in 25 rounds, so nobody gets a point." : "";
    const head = c !== null ? (c === me ? "You win the match" : c < 0 ? "The match is a draw" : `${f} wins the match`) : r === me ? "You won this game" : r < 0 ? "No winner this time" : `${f} won this game`;
    el.innerHTML = `<section class="card stack"><h2>${esc(head)}</h2>${text ? `<p>${esc(text)}</p>` : ""}${M.started(g) ? `<p class="small"><b style="color:var(--partyInk)">${esc(who(0))}:</b> ${roster(0)}<br><b style="color:var(--enemyInk)">${esc(who(1))}:</b> ${roster(1)}</p>` : ""}<div class="row">${c === null ? `<button class="btn main" data-du="next">Next game</button>` : S.over ? "" : S.gone ? "" : S.again[me] ? `<p class="dim">Waiting for ${esc(f)} to agree to a rematch.</p>` : `<button class="btn main" data-du="rematch">${S.again[M.them] ? `Accept ${esc(f)}'s rematch` : "Ask for a rematch"}</button>`}${c !== null ? `<button class="btn" data-du="quit">Back to the start</button>` : ""}</div></section>${M.started(g) && !X.err && r !== null && !(M.fight(S.at) || {}).ask ? `<section class="card stack"><h3>The fight again</h3><div data-dr></div></section>` : ""}`;
    const root = $("[data-dr]"); if (root) { board = Replay(root, M.fight(S.at), X.setup.map, X.sheets); board.go(board.length - 1); }
  }

  /* ---- buttons ---- */
  /* Leaving needs a second press, so that nobody does it by accident. */
  function sure(b, words, f) { if (b.dataset.sure) return f(); const was = b.textContent; b.dataset.sure = 1; b.textContent = words; setTimeout(() => { if (b.isConnected) { delete b.dataset.sure; b.textContent = was; } }, 4000); }
  /* The goodbye gets a moment to arrive. */
  function out() { const l = L; forget(); L = null; M = null; let n = 0; const t = setInterval(() => { if (!l.waiting || l.state !== "on" || ++n > 8) { clearInterval(t); l.close(); } }, 250); end(); draw(); }
  function click(b) {
    const d = b.dataset, k = d.du; if (d.cd) { if (M && phase() === "shop") { if (d.cd === "see") A.show(d.ref); else basket.click(d); } return; } if (!k) return;
    if (k === "host") host(); else if (k === "join") join(); else if (k === "home") { codes = {}; draw(); }
    else if (k === "read") work(() => { const t = $("[data-paste]").value; if (!t.trim()) throw new Error("Paste the code first."); return read(t); });
    else if (k === "copy") { const t = $("[data-code]"); (navigator.clipboard ? navigator.clipboard.writeText(t.value) : Promise.reject()).then(() => A.toast("Copied."), () => { t.select(); A.toast("Press Ctrl+C to copy."); }); }
    else if (k === "resume") { const x = kept(d.k); if (!x) return draw(); open(x.S, x.W); draw(); if (M.champion() === null) again(); } else if (k === "drop") { try { localStorage.removeItem(d.k); } catch (e) { /* gone already */ } draw(); }
    else if (k === "cancel") { forget(); end(); draw(); } else if (k === "later") { swap = false; draw(); }
    else if (k === "again") { if (L.met) again(); else work(async () => { if (M.me === 0) { codes = { mine: await L.invite() }; draw(); } else { forget(); end(); draw(); } }); }
    else if (k === "lock") { const bad = M.lock(M.S.cart); if (bad) $("[data-lock]").textContent = bad; }
    else if (k === "skip") $("#dstage").skip(); else if (k === "next") M.next(); else if (k === "rematch") M.again(); else if (k === "claim") sure(b, "Press again to end the match", M.claim);
    else if (k === "forfeit") sure(b, "Press again to forfeit", M.quit);
    else if (k === "leave") { if (M.champion() !== null) { M.leave(); out(); } else sure(b, "Press again to leave", () => { M.leave(); out(); }); } else if (k === "quit") { M.leave(); out(); }
  }
  addEventListener("beforeunload", save);
  return { page, stop, get match() { return M; }, get link() { return L; } };
})();
