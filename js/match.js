/* The rules of a match between two people, without any screen or network. Both browsers hold the same facts and work out the rest.
   Teams stay secret: each side first sends a seal (SHA-256 of the team and a random number), and shows the team only when both seals are in.
   The dice come from both random numbers, so neither side picks them. The fight itself is never sent, only decisions. */
const Match = (() => {
  const BEST = [1, 3, 5], TURNS = [0, 60, 120, 300], SHOPS = [0, 180, 300, 600], VERSION = 1;
  /* A quick fingerprint for comparing, not for secrets. */
  function mark(s) { let a = 0xdeadbeef, b = 0x41c6ce57; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); } a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909); b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909); return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36); }
  function sha(text) {
    const K = sha.K = sha.K || (() => { const k = []; for (let n = 2; k.length < 64; n++) { let p = true; for (let i = 2; i * i <= n; i++) if (n % i === 0) p = false; if (p) { const r = Math.cbrt(n); k.push(((r - Math.floor(r)) * 4294967296) | 0); } } return k; })();
    const u = new TextEncoder().encode(text), L = u.length, N = ((L + 8) >> 6) + 1, d = new DataView(new ArrayBuffer(N * 64)), H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19].map(x => x | 0), w = new Int32Array(64), R = (x, n) => (x >>> n) | (x << (32 - n));
    u.forEach((c, i) => d.setUint8(i, c)); d.setUint8(L, 128); d.setUint32(N * 64 - 8, Math.floor(L / 536870912)); d.setUint32(N * 64 - 4, (L * 8) >>> 0);
    for (let b = 0; b < N; b++) {
      for (let i = 0; i < 16; i++) w[i] = d.getInt32(b * 64 + i * 4);
      for (let i = 16; i < 64; i++) { const x = w[i - 15], y = w[i - 2]; w[i] = w[i - 16] + (R(x, 7) ^ R(x, 18) ^ (x >>> 3)) + w[i - 7] + (R(y, 17) ^ R(y, 19) ^ (y >>> 10)); }
      let [a, B, c, D, e, f, g, h] = H;
      for (let i = 0; i < 64; i++) { const t = (h + (R(e, 6) ^ R(e, 11) ^ R(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) | 0, q = ((R(a, 2) ^ R(a, 13) ^ R(a, 22)) + ((a & B) ^ (a & c) ^ (B & c))) | 0; h = g; g = f; f = e; e = (D + t) | 0; D = c; c = B; B = a; a = (t + q) | 0; }
      [a, B, c, D, e, f, g, h].forEach((x, i) => { H[i] = (H[i] + x) | 0; });
    }
    return H.map(x => (x >>> 0).toString(16).padStart(8, "0")).join("");
  }
  const random = n => Array.from(crypto.getRandomValues(new Uint8Array(n)), x => x.toString(16).padStart(2, "0")).join("");
  const blank = () => ({ mine: null, lock: ["", ""], show: [null, null], script: [], quit: [0, 0], sum: ["", ""], err: "", broken: 0, seen: 0 });
  const fresh = (id, me, cfg, names) => ({ id, me, cfg, names, epoch: 0, at: 0, games: [blank()], again: [0, 0], over: null, cart: [] });
  /* Settings that arrive in an invite. Returns null if they make no sense. */
  function settings(c) { return c && typeof c === "object" && Number.isInteger(c.credits) && c.credits >= 100 && c.credits <= 20000 && MAPS.some(m => m.id === c.map) && !Content.find("map", c.map) && (c.mode === "auto" || c.mode === "manual") && BEST.includes(c.best) && TURNS.includes(c.turn) && SHOPS.includes(c.shop) ? { credits: c.credits, map: c.map, mode: c.mode, best: c.best, turn: c.turn, shop: c.shop } : null; }
  /* Decisions are small lists of words and numbers. */
  const clean = c => Array.isArray(c) && c.length >= 1 && c.length <= 4 && typeof c[0] === "string" && JSON.stringify(c).length < 200 && c.every(x => (typeof x === "string" && !/^(__proto__|constructor|prototype|toString|valueOf|hasOwnProperty)$/.test(x)) || Number.isInteger(x) || (Array.isArray(x) && x.length === 2 && x.every(Number.isInteger)));

  /* o = { app, state, send(body), changed(what) } */
  function make(o) {
    const S = o.state, me = S.me, them = 1 - me; let memo = {}, waitSync = false, strikes = 0;
    const game = (r = S.at) => { while (S.games.length <= r) S.games.push(blank()); return S.games[r]; }, now = () => game(S.at), say = b => o.send(Object.assign({ e: S.epoch }, b));
    const hush = k => { o.changed(k); };
    const seal = (r, who, x) => sha(JSON.stringify([S.id, S.epoch, r, who, x.team, x.nonce]));
    const started = g => !!(g.show[0] && g.show[1]);
    /* Everything needed to play game r, worked out once. */
    function stage(r) {
      const g = S.games[r], key = S.epoch + ":" + r; if (memo.key === key) return memo; if (!g || !started(g)) return null;
      const m = { key, seed: 1 + parseInt(sha(g.show[0].nonce + g.show[1].nonce).slice(0, 8), 16) % 999999999, at: -1, f: null };
      try { m.setup = Challenge.make(g.show[0].team, g.show[1].team, S.cfg.map); m.setup.names = S.names.slice(); m.sheets = m.setup.sides.flat(); m.P = Engine.prepare(m.setup); } catch (e) { m.err = e.message; }
      return memo = m;
    }
    function fight(r) {
      const m = stage(r), g = S.games[r]; if (!m || m.err) return null;
      if (m.at !== g.script.length || !m.f) { m.f = Engine.fight(m.P, m.seed, Object.assign({ log: 1, why: 1 }, S.cfg.mode === "manual" ? { play: { team: 2, script: g.script } } : {})); m.at = g.script.length; m.mark = mark(m.f.log.events.map(e => e.txt || "").join("\n") + m.f.units.map(u => u.hp).join()); }
      return m.f;
    }
    /* 0 or 1 for the winner, -1 when nobody won, null while it is not decided. */
    function result(r) {
      const g = S.games[r]; if (!g) return null; if (g.quit[0] && g.quit[1]) return -1; if (g.quit[0]) return 1; if (g.quit[1]) return 0;
      if (!started(g)) return null; if (g.broken || (stage(r) || {}).err) return -1; if (g.won !== undefined) return g.won; const f = fight(r); return f.ask ? null : (g.won = f.winner);
    }
    /* Only counts games that this player has finished watching, so the score never spoils a fight. */
    const score = () => S.games.reduce((a, g, r) => { if (g.seen || g.quit[0] || g.quit[1]) { const w = result(r); if (w >= 0 && w !== null) a[w]++; } return a; }, [0, 0]);
    const need = () => (S.cfg.best + 1) / 2;
    function champion() { if (S.over) return S.over.by === undefined ? -1 : S.over.by; const s = score(); return s[0] >= need() ? 0 : s[1] >= need() ? 1 : S.at + 1 >= S.cfg.best + 4 && result(S.at) !== null && now().seen ? -1 : null; }

    function lock(team) {
      const g = now(); if (g.mine || S.over) return ""; const bad = Basket.check(o.app, team, S.cfg.credits); if (bad) return bad;
      try { const p = Challenge.make(team, team, S.cfg.map); p.maxRounds = 0; Engine.fight(Engine.prepare(p), 1); } catch (e) { return e.message; }
      g.mine = { team: JSON.parse(JSON.stringify(team)), nonce: random(16) }; g.lock[me] = seal(S.at, me, g.mine); say({ k: "lock", r: S.at, h: g.lock[me] }); reveal(S.at); hush("lock"); return "";
    }
    function reveal(r) { const g = S.games[r]; if (g.lock[0] && g.lock[1] && g.mine && !g.show[me]) { g.show[me] = g.mine; say({ k: "show", r, team: g.mine.team, nonce: g.mine.nonce }); begun(r); } }
    function begun(r) { if (started(S.games[r])) { settle(r); hush("start"); } }
    /* When a fight is over, both sides compare what they saw. */
    function settle(r) { const g = S.games[r], f = fight(r); if (!f || f.ask || g.sum[me]) return; const n = g.script.length; g.sum[me] = n + ":" + memo.mark; say({ k: "sum", r, h: g.sum[me] }); compare(r); }
    /* A manual game is first lined up again. An automatic one has nothing to line up. */
    const compare = r => { const g = S.games[r]; if (!g.sum[0] || !g.sum[1] || g.sum[0] === g.sum[1] || g.broken) return; if (S.cfg.mode === "auto") { g.broken = 1; delete g.won; } else if (me === 0) resync(r); };
    /* Said every few seconds, so that two browsers that drifted apart cannot both sit waiting for the other. */
    const check = () => { const r = S.at, g = now(); if (me === 1 && S.cfg.mode === "manual" && started(g) && !g.broken && !waitSync && !g.quit[0] && !g.quit[1] && !S.over && fight(r)) say({ k: "check", r, n: g.script.length, h: memo.mark }); };
    const asking = r => { const f = started(S.games[r]) && S.cfg.mode === "manual" && !S.games[r].broken ? fight(r) : null; return f && f.ask || null; };
    function decide(c) {
      const r = S.at, g = now(), a = result(r) === null && asking(r); if (!a || a.t !== me || waitSync || S.over || !clean(c)) return false;
      const h = memo.mark, i = g.script.length; g.script.push(c); say({ k: "do", r, i, c, h }); settle(r); hush("do"); return true;
    }
    const quit = () => { const g = now(); if (S.over || result(S.at) !== null) return; g.quit[me] = 1; say({ k: "quit", r: S.at }); hush("end"); };
    const leave = () => { if (!S.over || S.over.why === "claim") { if (champion() === null) S.over = { by: them, why: "left" }; else S.gone = 1; say({ k: "bye" }); hush("end"); } };
    /* The other side is not coming back, so this player stops waiting. */
    const claim = () => { if (S.over) return; S.over = { by: me, why: "claim" }; say({ k: "claim" }); hush("end"); };
    function seen() { const g = now(); if (!g.seen) { g.seen = 1; hush("seen"); } }
    function next() { if (result(S.at) === null || champion() !== null) return; S.at++; game(S.at); hush("next"); }
    function again() { if (S.again[me] || S.gone) return; S.again[me] = 1; say({ k: "again" }); restart(); hush("again"); }
    function restart() { if (S.again[0] && S.again[1]) { S.epoch++; S.at = 0; S.games = [blank()]; S.again = [0, 0]; S.over = null; memo = {}; hush("next"); } }

    /* ---- out of step ----
       The first player's list of decisions counts. If both lists match and the fights still differ, nobody wins that game. */
    const resync = r => { if (me === 0) { S.games[r].sum[them] = ""; say({ k: "script", r, script: S.games[r].script }); } else if (!waitSync) { waitSync = true; say({ k: "sync", r }); hush("sync"); } };
    function hear(b) {
      if (!b || typeof b !== "object" || b.e !== S.epoch || typeof b.k !== "string") return;
      if (b.k === "bye") { if (champion() === null) S.over = { by: me, why: "left" }; else S.gone = 1; return hush("end"); }
      if (b.k === "claim") { if (champion() === null) S.over = { by: them, why: b.bad ? "refused" : "claim" }; return hush("end"); }
      if (b.k === "again") { S.again[them] = 1; restart(); return hush("again"); }
      const r = b.r; if (!Number.isInteger(r) || r < 0 || r > S.at + 1) return; const g = game(r);
      if (b.k === "lock") { if (!g.lock[them] && /^[0-9a-f]{64}$/.test(b.h)) { g.lock[them] = b.h; reveal(r); hush("lock"); } return; }
      if (b.k === "show") {
        if (g.show[them] || !g.lock[them]) return; const x = { team: b.team, nonce: b.nonce };
        if (typeof b.nonce !== "string" || !/^[0-9a-f]{32}$/.test(b.nonce) || seal(r, them, x) !== g.lock[them]) g.err = "Their team is not the one they locked in."; else g.err = Basket.check(o.app, b.team, S.cfg.credits).replace(/^It /, "Their team was refused: it ");
        if (g.err) { S.over = { by: me, why: "team", text: g.err }; say({ k: "claim", bad: 1 }); return hush("end"); }
        g.show[them] = x; reveal(r); return begun(r);
      }
      if (b.k === "quit") { if (r <= S.at || !g.quit[them]) { g.quit[them] = 1; hush("end"); } return; }
      if (b.k === "sum") { if (typeof b.h === "string" && b.h.length < 40) { if (g.broken) return; g.sum[them] = b.h; if (b.h === "broken" && me === 1) { g.broken = 1; delete g.won; } else if (started(g)) compare(r); if (g.broken) hush("end"); } return; }
      if (S.cfg.mode !== "manual" || !started(g)) return;
      if (b.k === "do") {
        if (waitSync) return; const i = g.script.length; if (b.i < i) { if (JSON.stringify(g.script[b.i]) !== JSON.stringify(b.c)) resync(r); return; }
        const a = asking(r); if (b.i !== i || !clean(b.c) || !a || a.t !== them || b.h !== memo.mark) return resync(r);
        g.script.push(b.c); settle(r); return hush("do");
      }
      if (b.k === "check" && me === 0) { if (g.broken || !fight(r)) return; const n = g.script.length; if (b.n > n || b.n === n && b.h !== memo.mark) resync(r); return; }
      if (b.k === "sync" && me === 0) return say({ k: "script", r, script: g.script });
      if (b.k === "script" && me === 1) {
        if (!Array.isArray(b.script) || b.script.length > 5000 || !b.script.every(clean)) return; waitSync = false;
        g.script = b.script; g.sum[me] = ""; delete g.won; memo = {}; if (fight(r).ask && r === S.at) g.seen = 0; say({ k: "same", r, n: g.script.length, h: memo.mark }); settle(r); return hush("jump");
      }
      if (b.k === "same" && me === 0 && b.n === g.script.length) { fight(r); if (b.h !== memo.mark && ++strikes > 1) { g.broken = 1; delete g.won; g.sum[me] = "broken"; say({ k: "sum", r, h: "broken" }); hush("end"); } else if (b.h !== memo.mark) resync(r); else strikes = 0; }
    }
    return { S, me, them, game, now, started, stage, fight, result, score, need, champion, asking, lock, decide, quit, leave, claim, seen, next, again, hear, check, get syncing() { return waitSync; } };
  }
  /* Two versions of the app could play the same decisions differently, so they compare this before a match starts. */
  function print(app) {
    const one = (a, b, seed) => { const f = Engine.fight(Engine.prepare(Challenge.make(a, b, "field")), seed, { log: 1 }); return f.winner + f.log.events.map(e => e.txt || "").join("\n"); };
    Challenge.init(app); return mark([VERSION, JSON.stringify(PRICES), one([["quick:wizard:7", 1], ["quick:fighter:5", 1]], [["ogre", 2], ["goblin", 3]], 11), one([["quick:druid:9", 1], ["quick:rogue:9", 1]], [["quick:cleric:9", 1], ["quick:warlock:9", 1]], 12), one([["lich", 1]], [["adult-red-dragon", 1]], 13)].join("|"));
  }
  return { make, fresh, settings, sha, mark, clean, random, print, BEST, TURNS, SHOPS, VERSION };
})();
