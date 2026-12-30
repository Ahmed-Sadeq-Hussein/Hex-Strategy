/* Pieces of the Sandbox page: the picker popup, the buff tray and the starting-position board. */
const Picker = (() => {
  const esc = Describe.esc, BOOKS = { "": "All rule sets", 2014: "2014 rules", 2024: "2024 rules", bf: "Black Flag", own: "Original" };
  const bookOf = s => s.src || "2014", bookName = s => s.cr == null || s.level ? "" : BOOKS[bookOf(s)];
  let box, ctx, mode = "monster", q = "", cr = "", book = "", type = "", sel = null, pc = { cls: "fighter", sub: "champion", level: 5, race: "" }, many = 1;
  const CR = { "": ["Any CR", () => true], a: ["0 to 1/2", c => c <= 0.5], b: ["1 to 2", c => c >= 1 && c <= 2], c: ["3 to 5", c => c >= 3 && c <= 5], d: ["6 to 10", c => c >= 6 && c <= 10], e: ["11 and up", c => c >= 11] };
  const opts = (o, v) => o.map(([k, n]) => `<option value="${esc(k)}"${String(k) === String(v) ? " selected" : ""}>${esc(n)}</option>`).join("");
  const pcRef = () => `quick:${pc.cls}:${pc.level}:${pc.sub}:${pc.race}`;
  function open(o) {
    ctx = o; mode = o.mode; sel = null; many = 1;
    if (o.price) for (pc.level = 20; pc.level > 1 && !(o.price(pcRef()) <= o.left());) pc.level--;   // start on the best level the credits can pay for
    if (!box) {
      box = document.createElement("dialog"); box.id = "picker"; box.setAttribute("aria-label", "Pick a fighter"); document.body.append(box);
      box.addEventListener("click", e => {
        if (e.target === box) return box.close();
        const b = e.target.closest("button"); if (!b) return; const d = b.dataset;
        if (d.p === "close") box.close();
        else if (d.p === "mode") { mode = d.v; sel = null; draw(); }
        else if (d.p === "cls") { pc.cls = d.v; pc.sub = Object.keys(CLASSES[d.v].subs)[0]; sel = null; draw(); box.querySelector(`[data-p=cls][data-v="${d.v}"]`).focus(); }
        else if (d.p === "sub") { pc.sub = d.v; sel = null; draw(); box.querySelector(`[data-p=sub][data-v="${d.v}"]`).focus(); }
        else if (d.p === "row") { sel = d.v; box.querySelectorAll("[data-p=row]").forEach(x => x.setAttribute("aria-pressed", x === b)); side(); if (innerWidth < 821) box.querySelector(".pv").scrollIntoView(); }
        else if (d.p === "add") { const ref = sel || (mode === "pc" ? pcRef() : null); if (ref && ctx.price) { const c = cost(ref) * many, no = c > ctx.left() ? "Not enough credits: that costs " + c.toLocaleString("en") + "." : many > ctx.room() ? "Your team can have twelve at most." : ""; if (no) { box.querySelector("[data-said]").textContent = no; return; } ctx.add(ref, many); const said = `Bought ${many} x ${ctx.sheet(ref).name}.`; if (mode === "monster") rows(); side(); box.querySelector("[data-said]").textContent = said; return; }
          if (ref) { ctx.add(ref, many); box.querySelector("[data-said]").textContent = `Added ${many} x ${ctx.sheet(ref).name}. ${ctx.count()} on this side now.`; } }
      });
      box.addEventListener("input", e => { const d = e.target.dataset; if (d.f === "q") { q = e.target.value; rows(); } if (d.f === "many") many = Math.max(1, Math.min(30, +e.target.value | 0)); });
      box.addEventListener("change", e => { const d = e.target.dataset, v = e.target.value; if (d.f === "cr") { cr = v; rows(); } if (d.f === "book") { book = v; rows(); } if (d.f === "type") { type = v; rows(); } if (d.f === "level") { pc.level = +v; sel = null; side(); } if (d.f === "race") { pc.race = v; sel = null; side(); } });
    }
    draw(); box.showModal();
  }
  function draw() {
    const mine = ctx.custom().filter(s => mode === "pc" ? s.level : !s.level);
    box.innerHTML = `<div class="stack"><div class="row between"><h2>${ctx.price ? "Buy for" : "Add to"} ${esc(ctx.side)}</h2><button class="btn" data-p="close">Done</button></div>
      <div class="row" role="group" aria-label="Kind">${[["pc", "Playable character"], ["monster", "Creature"]].map(([k, n]) => `<button class="btn" data-p="mode" data-v="${k}" aria-pressed="${k === mode}">${n}</button>`).join("")}</div>
      <div class="side pick2"><div class="stack">${mode === "pc" ? `
        <div class="classes">${Object.entries(CLASSES).map(([k, c]) => `<button class="btn tiny" data-p="cls" data-v="${k}" aria-pressed="${k === pc.cls}">${c.name}</button>`).join("")}</div>
        <div class="fields"><label>Level<select data-f="level">${opts(Array.from({ length: 20 }, (_, i) => [i + 1, ctx.price ? `${i + 1}: ${ctx.price(`quick:${pc.cls}:${i + 1}`).toLocaleString("en")} credits` : i + 1]), pc.level)}</select></label><label>Race<select data-f="race">${opts([["", "Suits the class"], ...Object.entries(RACES).map(([k, r]) => [k, r.name])], pc.race)}</select></label></div>
        <div class="subs">${Object.entries(CLASSES[pc.cls].subs).map(([k, s]) => `<button data-p="sub" data-v="${k}" aria-pressed="${k === pc.sub}"><b>${esc(s.name)}</b><span class="small dim">${esc(s.text)}</span></button>`).join("")}</div>
        ${mine.length ? `<h3>Your characters</h3><div class="list" style="max-height:200px">${mine.map(row).join("")}</div>` : `<p class="small dim">Characters you save under Create a character also show up here.</p>`}` : `
        <input data-f="q" placeholder="Search by name" aria-label="Search creatures" value="${esc(q)}"><div class="fields"><label>Challenge<select data-f="cr">${opts(Object.entries(CR).map(([k, v]) => [k, v[0]]), cr)}</select></label><label>Rule set<select data-f="book">${opts([["", BOOKS[""]], ["2014", BOOKS[2014]], ["2024", BOOKS[2024]], ["bf", BOOKS.bf], ["own", BOOKS.own], ["mine", "Yours"]], book)}</select></label><label>Type<select data-f="type">${opts([["", "Any type"], ...[...new Set(MONSTERS.map(m => m.type.split(/[ ,(]/)[0]))].sort().map(t => [t, t[0].toUpperCase() + t.slice(1)])], type)}</select></label></div>
        <p class="small dim" data-n></p><div class="list" data-l></div>`}</div>
      <div class="stack pv"></div></div></div>`;
    if (mode === "monster") rows(); side();
  }
  const cost = id => ctx.price ? ctx.price(id) : null;
  const row = m => `<button data-p="row" data-v="${esc(m.id)}" aria-pressed="${m.id === sel}"><span>${Art.mini(m)}<b>${esc(m.name)}</b> <span class="dim small">${esc(m.size)} ${esc(m.type)}${m.src ? ", " + bookName(m) : ""}</span></span><span class="small dim">${cost(m.id) != null ? `<b>${cost(m.id).toLocaleString("en")}</b> credits` : esc(m.hp) + " hp"}</span><span class="small">${m.level ? "Level " + esc(m.level) : "CR " + esc(Describe.crText(m.cr) || "?")}</span></button>`;
  function rows() {
    const k = q.trim().toLowerCase(), base = book === "mine" ? ctx.custom().filter(s => !s.level) : MONSTERS.filter(m => !book || bookOf(m) === book), hit = base.filter(m => m.name.toLowerCase().includes(k) && CR[cr][1](m.cr == null ? 0 : m.cr) && (!type || m.type.startsWith(type)) && (!ctx.price || (cost(m.id) != null && cost(m.id) <= ctx.left())));
    if (ctx.price && !k) hit.sort((a, b) => cost(b.id) - cost(a.id)); else hit.sort((a, b) => k ? b.name.toLowerCase().startsWith(k) - a.name.toLowerCase().startsWith(k) : a.cr - b.cr || a.name.localeCompare(b.name));
    box.querySelector("[data-n]").textContent = hit.length > 120 ? `${hit.length} creatures. Showing the first 120, so search to narrow it down.` : hit.length === 1 ? "1 creature" : hit.length + " creatures";
    box.querySelector("[data-l]").innerHTML = hit.slice(0, 120).map(row).join("");
  }
  function side() {
    const ref = sel || (mode === "pc" ? pcRef() : null), el = box.querySelector(".pv"), s = ref && ctx.sheet(ref), each = ref && cost(ref);
    el.innerHTML = s ? `<div class="row addbar"><label class="row small" style="display:flex">How many <input data-f="many" type="number" min="1" max="30" value="${many}" style="width:76px"></label><button class="btn main" data-p="add">${ctx.price ? "Buy" : `Add to ${esc(ctx.side)}`}</button>${ctx.price ? `<span><b>${each.toLocaleString("en")}</b> credits each, ${ctx.left().toLocaleString("en")} left</span>` : ""}</div><p class="small" data-said role="status"></p>${ctx.view(s)}` : `<p class="dim">Pick a creature to see its sheet and add it.</p>`;
  }
  return { open, bookName, bookOf, BOOKS };
})();

/* Where everyone starts. Drag a token to move it; drop a buff on it to give it. */
function Placement(root, o) {
  let S, w, h, view, drag = null, whole = false, units = [], bg = null;
  root.innerHTML = `<canvas role="img" aria-label="Starting positions. Drag a token to move it."></canvas>`;
  const cv = root.firstChild, cx = cv.getContext("2d");
  const map = o.map; w = map.rows[0].length; h = map.rows.length;
  function setup() {
    units = o.units();
    let [x0, y0, x1, y1] = [0, 0, w, h];
    if (!whole && w > 40 && units.length) { x0 = Math.min(...units.map(u => u.x)) - 6; x1 = Math.max(...units.map(u => u.x + u.n)) + 6; y0 = Math.min(...units.map(u => u.y)) - 6; y1 = Math.max(...units.map(u => u.y + u.n)) + 6; const need = Math.max(x1 - x0, (y1 - y0) * 1.6, 30); const mx = (x0 + x1) / 2, my = (y0 + y1) / 2; x0 = mx - need / 2; x1 = mx + need / 2; y0 = my - need / 3.2; y1 = my + need / 3.2; x0 = Math.max(0, Math.floor(x0)); y0 = Math.max(0, Math.floor(y0)); x1 = Math.min(w, Math.ceil(x1)); y1 = Math.min(h, Math.ceil(y1)); }
    view = [x0, y0, x1 - x0, y1 - y0]; S = Math.min(44, 1300 / view[2]);
    cv.width = Math.round(view[2] * S); cv.height = Math.round(view[3] * S); cv.style.maxWidth = `calc(68vh * ${(view[2] / view[3]).toFixed(3)})`;
    bg = document.createElement("canvas"); bg.width = cv.width; bg.height = cv.height; Board.ground(bg, { rows: map.rows.slice(view[1], view[1] + view[3]).map(r => r.slice(view[0], view[0] + view[2])) }, S);
    draw();
  }
  function draw() {
    cx.drawImage(bg, 0, 0);
    for (const u of units) {
      const [x, y] = drag && drag.u === u ? [drag.x, drag.y] : [u.x, u.y], px = (x - view[0] + u.n / 2) * S, py = (y - view[1] + u.n / 2) * S, r = Math.max(6, u.n * S / 2 - 2);
      cx.globalAlpha = drag && drag.u === u ? 0.8 : 1; cx.fillStyle = Board.css("--paper"); cx.beginPath(); cx.arc(px, py, r, 0, 7); cx.fill(); cx.fillStyle = Board.css(u.team ? "--enemyInk" : "--partyInk"); cx.beginPath(); cx.arc(px, py, r - 2, 0, 7); cx.fill();
      Art.paint(cx, u.who, u.name, px, py, r - 2, Board.css(u.team ? "--enemyInk" : "--partyInk"), Board.css("--paper"), draw);
      if (u.buffs) { cx.fillStyle = Board.css("--c2"); cx.beginPath(); cx.arc(px + r * 0.7, py - r * 0.7, Math.max(3, S * 0.13), 0, 7); cx.fill(); } cx.globalAlpha = 1;
    }
  }
  const at = e => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * view[2] + view[0], (e.clientY - r.top) / r.height * view[3] + view[1]]; };
  const hit = e => { const [x, y] = at(e); return units.find(u => x >= u.x && x < u.x + u.n && y >= u.y && y < u.y + u.n); };
  cv.onpointerdown = e => { const u = hit(e); if (!u) return; const [x, y] = at(e); if (o.tap(u)) return; e.preventDefault(); drag = { u, dx: x - u.x, dy: y - u.y, x: u.x, y: u.y }; cv.setPointerCapture(e.pointerId); };
  cv.onpointermove = e => { if (!drag) { const u = hit(e); cv.style.cursor = u ? "grab" : ""; u ? Tip.show(e, `<b>${Describe.esc(u.name)}</b>${u.buffs ? "<br>" + Describe.esc(u.buffs) : ""}`) : Tip.hide(); return; } Tip.hide(); const [x, y] = at(e); drag.x = Math.round(x - drag.dx); drag.y = Math.round(y - drag.dy); draw(); };
  cv.onpointerup = () => { if (!drag) return; const d = drag; drag = null; if (d.x !== d.u.x || d.y !== d.u.y) o.move(d.u, d.x, d.y, units); else draw(); };
  cv.onpointercancel = () => { drag = null; draw(); }; cv.onpointerleave = () => Tip.hide();
  addEventListener("artstyle", function again() { if (!cv.isConnected) removeEventListener("artstyle", again); else draw(); });
  setup();
  return { redraw: setup, drop: (e, id) => { const u = hit(e); if (u) o.drop(u, id); }, whole: v => { whole = v; setup(); }, big: w > 40 };
}
