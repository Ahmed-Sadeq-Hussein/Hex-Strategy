/* A direct connection between two browsers (WebRTC), made for bad networks.
   Wire: numbers every message, keeps it until the other side has it, and sends it again after a dropout. It never gives up by itself.
   Link: makes and reads the codes that the players swap, watches the line, and can move the same Wire onto a new connection. */
const Wire = (() => {
  const MAX = 200000, AGAIN = 3000;
  /* o = { raw(text): put it on the line, deliver(body), kept: { n, got, out } from an earlier visit, save() } */
  function make(o) {
    const W = Object.assign({ n: 0, got: 0, out: [] }, o.kept); let sent = 0;
    const raw = p => o.raw(JSON.stringify(p)), save = () => o.save && o.save();
    const flush = () => { sent = Date.now(); for (const [n, b] of W.out) raw({ n, b, a: W.got }); };
    function send(b) { W.out.push([++W.n, b]); save(); sent = sent || Date.now(); raw({ n: W.n, b, a: W.got }); }
    const heard = a => { if (Number.isInteger(a) && a <= W.n) { const was = W.out.length; W.out = W.out.filter(x => x[0] > a); if (W.out.length !== was) { sent = Date.now(); save(); } } };
    /* Takes a numbered message. Repeats are dropped, and a gap waits for the missing one to be sent again. */
    function take(p) {
      heard(p.a); if (!Number.isInteger(p.n)) return;
      if (p.n === W.got + 1) { W.got = p.n; try { o.deliver(p.b); } catch (e) { console.error(e); } save(); }
      raw({ a: W.got });
    }
    const tick = () => { if (W.out.length && Date.now() - sent > AGAIN) flush(); };
    return { state: W, send, take, heard, flush, tick };
  }
  return { make, MAX };
})();
const Link = (() => {
  const ICE = [{ urls: ["stun:stun.cloudflare.com:3478", "stun:stun.l.google.com:19302"] }], SLOW = 5000, LOST = 12000;
  /* ---- codes ---- */
  const b64 = u => btoa(Array.from(u, c => String.fromCharCode(c)).join("")).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const un64 = s => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
  const pipe = async (u, via, most) => { const r = new Blob([u]).stream().pipeThrough(via).getReader(), out = []; let n = 0; for (;;) { const { done, value } = await r.read(); if (done) break; n += value.length; if (n > most) { r.cancel(); throw new Error("too long"); } out.push(value); } const all = new Uint8Array(n); n = 0; for (const c of out) { all.set(c, n); n += c.length; } return all; };
  async function pack(x) { const u = new TextEncoder().encode(JSON.stringify(x)); try { return "1" + b64(await pipe(u, new CompressionStream("deflate-raw"), 1e5)); } catch (e) { return "0" + b64(u); } }
  /* Accepts the bare code, or a whole link that ends in it. */
  async function unpack(s) {
    s = String(s).replace(/\s+/g, "").split("/").pop(); if (!/^[01][\w-]{20,8000}$/.test(s)) throw new Error("That is not a complete code. Copy all of it.");
    try { const u = un64(s.slice(1)), x = JSON.parse(new TextDecoder().decode(s[0] === "1" ? await pipe(u, new DecompressionStream("deflate-raw"), 30000) : u)); if (!x || typeof x.sdp !== "string" || typeof x.id !== "string" || (x.t !== "offer" && x.t !== "answer")) throw 0; return x; }
    catch (e) { throw new Error("That code is damaged. Copy all of it again."); }
  }
  /* ---- the line ----
     o = { id, about(): what the codes also say, hello(): sent when a line opens, welcome(hello): "" or why not, deliver(body), changed(), kept, save() }
     state: new, waiting (for a code), joining, on, slow, lost, refused, closed */
  function make(o) {
    let pc = null, dc = null, state = "new", heard = 0, open = false, met = false, began = 0, ping = 0, trip = 0, why = "";
    const L = { mute: false }, set = s => { if (s !== state && state !== "closed") { state = s; o.changed(s); } };
    const raw = t => { if (dc && dc.readyState === "open" && !L.mute) try { dc.send(t); } catch (e) { /* it is sent again later */ } };
    const wire = Wire.make({ raw: t => { if (open) raw(t); }, deliver: o.deliver, kept: o.kept, save: o.save });
    function attach(c) {
      dc = c; open = false;
      c.onopen = () => { if (c === dc) { heard = Date.now(); raw(JSON.stringify({ h: Object.assign({ id: o.id }, o.hello()), a: wire.state.got })); } };
      c.onmessage = e => { if (c === dc && !L.mute && typeof e.data === "string" && e.data.length <= Wire.MAX) { let p; try { p = JSON.parse(e.data); } catch (x) { return; } if (p && typeof p === "object") take(p); } };
    }
    function take(p) {
      heard = Date.now();
      if (p.h) { if (open) return; why = p.h.id !== o.id ? "That code belongs to another match." : o.welcome(p.h) || ""; if (why) return set("refused"); raw(JSON.stringify({ h: Object.assign({ id: o.id }, o.hello()), a: wire.state.got })); open = met = true; began = 0; wire.heard(p.a); wire.flush(); set("on"); return; }
      if (!open) return;
      if (state !== "on") { set("on"); wire.flush(); }
      if (p.p) return raw(JSON.stringify({ q: p.p })); if (p.q) { trip = Date.now() - p.q; return; }
      wire.take(p);
    }
    function fresh() { if (pc) { pc.onconnectionstatechange = null; pc.close(); } pc = new RTCPeerConnection({ iceServers: ICE }); open = false; attach(pc.createDataChannel("duel", { negotiated: true, id: 0 })); }
    /* Waits until the browser knows its own addresses, so that one code is enough. */
    const settled = () => new Promise(ok => { const c = pc; if (c.iceGatheringState === "complete") return ok(); const t = setTimeout(ok, 5000); c.addEventListener("icegatheringstatechange", () => { if (c.iceGatheringState === "complete") { clearTimeout(t); ok(); } }); });
    const code = async t => { await settled(); return pack(Object.assign({ t, id: o.id, sdp: pc.localDescription.sdp }, o.about())); };
    async function invite() { fresh(); await pc.setLocalDescription(await pc.createOffer()); const c = await code("offer"); if (!met) set("waiting"); return c; }
    async function reply(x) { fresh(); await pc.setRemoteDescription({ type: "offer", sdp: x.sdp }); await pc.setLocalDescription(await pc.createAnswer()); began = 0; const c = await code("answer"); if (!met) set("waiting"); return c; }
    async function accept(x) { if (!pc || pc.signalingState !== "have-local-offer") throw new Error("That reply was already used. Make a new invite."); if (x.id !== o.id) throw new Error("That reply belongs to another match."); await pc.setRemoteDescription({ type: "answer", sdp: x.sdp }); began = Date.now(); if (!met) set("joining"); }
    const timer = setInterval(() => {
      const now = Date.now(); if (!open) { if (began && now - began > 25000) { began = 0; why = "The two browsers could not reach each other."; set("refused"); } return; }
      if (now - ping > 2000) { ping = now; raw(JSON.stringify({ p: now })); } wire.tick();
      const quiet = now - heard; if (quiet > LOST) set("lost"); else if (quiet > SLOW && state === "on") set("slow");
    }, 1000);
    return Object.defineProperties(L, Object.getOwnPropertyDescriptors({ invite, reply, accept, send: b => wire.send(b), wire, get state() { return state; }, get met() { return met; }, get trip() { return trip; }, get why() { return why; }, get waiting() { return wire.state.out.length; },
      /* After an earlier visit: the match is known, the line is not. */
      resume() { met = true; state = "lost"; },
      close() { state = "closed"; clearInterval(timer); if (pc) { pc.onconnectionstatechange = null; pc.close(); } pc = dc = null; } }));   // copies the getters, not today's values
  }
  return { make, pack, unpack };
})();
