/* The gear popup and the Kits page. A gear list is [[item id, how many], ...]. */
const Gear = (() => {
  const esc = Describe.esc, KINDS = [...new Set(Items.LIST.map(i => i.kind))], RAR = ["Common", "Uncommon", "Rare", "Very rare", "Legendary"];
  const MANY = i => i.slot === "potion" || i.slot === "gear";
  const opts = (o, v) => o.map(([k, n]) => `<option value="${esc(k)}"${k === v ? " selected" : ""}>${esc(n)}</option>`).join("");
  let q = "", kind = "", rar = "", box = null;
  /* The item browser. o.get() gives the list, o.set(list) stores it, o.check(list) says what would not work. */
  function mount(root, o) {
    root.innerHTML = `<div class="gear2"><div class="stack"><input data-gq placeholder="Search items" aria-label="Search items" value="${esc(q)}"><div class="fields"><label>Kind<select data-gk>${opts([["", "Every kind"], ...KINDS.map(k => [k, k])], kind)}</select></label><label>Rarity<select data-gr>${opts([["", "Any rarity"], ...RAR.map(k => [k, k])], rar)}</select></label></div><p class="small dim" data-gn></p><div class="items" data-gl></div></div>
      <div class="stack"><h3>${esc(o.title)}</h3>${o.kits ? `<label>Add a whole kit<select data-gkit><option value="">Pick a kit</option>${opts(Items.mine.concat(Items.KITS).map(k => [k.id, k.name]), "")}</select></label>` : ""}<div data-gc class="stack"></div></div></div>`;
    const el = s => root.querySelector(s);
    const list = () => {
      const k = q.trim().toLowerCase(), hit = Items.LIST.filter(i => (!kind || i.kind === kind) && (!rar || i.rarity === rar) && (i.name + " " + i.text).toLowerCase().includes(k));
      el("[data-gn]").textContent = hit.length === 1 ? "1 item" : hit.length + " items";
      el("[data-gl]").innerHTML = hit.map(i => `<div class="item"><div><b>${esc(i.name)}</b> <span class="small dim">${esc(i.rarity)}${i.att ? ", needs attunement" : ""}${i.own ? ", original" : ""}</span><p class="small dim">${esc(i.text)}</p></div><button class="btn tiny" data-gadd="${i.id}" aria-label="Add ${esc(i.name)}">Add</button></div>`).join("") || `<p class="dim">No item matches that.</p>`;
    };
    const chosen = () => {
      const l = o.get(), bad = new Map(o.check ? o.check(l) : []);
      el("[data-gc]").innerHTML = l.map(([id, n]) => { const i = Items.get(id); return `<div class="item"><div><b>${esc(i.name)}</b><p class="small ${bad.has(id) ? "warn" : "dim"}">${bad.has(id) ? "Not used: " + esc(bad.get(id)) : esc(i.text)}</p></div><div class="count">${MANY(i) ? `<button data-gq1="${id},-1" aria-label="One fewer ${esc(i.name)}">&minus;</button><b>${n}</b><button data-gq1="${id},1" aria-label="One more ${esc(i.name)}">+</button>` : `<button class="btn tiny" data-gq1="${id},-1" aria-label="Remove ${esc(i.name)}">Remove</button>`}</div></div>`; }).join("") || `<p class="dim">Nothing yet.</p>`;
    };
    const change = (id, k) => { const l = o.get().map(x => x.slice()), e = l.find(x => x[0] === id), i = Items.get(id); if (e) e[1] = MANY(i) ? Math.min(20, e[1] + k) : k > 0 ? 1 : 0; else if (k > 0) l.push([id, Math.min(20, k)]); o.set(l.filter(x => x[1] > 0)); chosen(); };
    root.onclick = e => {
      const b = e.target.closest("button"); if (!b) return;
      if (b.dataset.gadd) change(b.dataset.gadd, 1);
      else if (b.dataset.gq1) { const [id, k] = b.dataset.gq1.split(","); change(id, +k); const f = root.querySelector(`[data-gq1="${id},${k}"]`); if (f) f.focus(); }
    };
    root.oninput = e => { if ("gq" in e.target.dataset) { q = e.target.value; list(); } };
    root.onchange = e => { const d = e.target.dataset; if ("gk" in d) { kind = e.target.value; list(); } if ("gr" in d) { rar = e.target.value; list(); } if ("gkit" in d && e.target.value) { for (const [id, n] of Items.kit(e.target.value).items) change(id, n); e.target.value = ""; } };
    list(); chosen();
  }
  function open(o) {
    if (!box) { box = document.createElement("dialog"); box.id = "gearbox"; box.className = "popup"; document.body.append(box); box.addEventListener("click", e => { if (e.target === box || e.target.closest("[data-gdone]")) box.close(); }); box.addEventListener("close", () => box.done && box.done()); }
    box.setAttribute("aria-label", "Gear for " + o.name); box.done = o.done;
    box.innerHTML = `<div class="stack"><div class="row between"><h2>Gear for ${esc(o.name)}</h2><button class="btn" data-gdone>Done</button></div><div data-gbody></div></div>`;
    mount(box.querySelector("[data-gbody]"), Object.assign({ title: "Carrying", kits: 1 }, o)); box.showModal();
  }
  /* --- the Kits page --- */
  let edit = null;
  function page(main, o) {
    const card = (k, mine) => `<section class="card stack kit"><div><h3>${esc(k.name)}</h3><p class="small dim">${esc(k.text || "")}</p></div><p class="small">${esc(Items.words(k.items)) || "Empty"}</p><div class="row"><button class="btn tiny" data-kparty="${esc(k.id)}">Give to the party</button><button class="btn tiny" data-kcopy="${esc(k.id)}">${mine ? "Copy" : "Copy and change"}</button>${mine ? `<button class="btn tiny" data-kedit="${esc(k.id)}">Edit</button><button class="btn tiny" data-kdel="${esc(k.id)}">Delete</button>` : ""}</div></section>`;
    main.innerHTML = `<div class="row between"><div class="stack" style="gap:6px"><h1>Kits</h1><p class="dim">Bundles of gear you can hand to anyone. Your kits are saved in this browser and also appear in the Sandbox tray and every Gear popup.</p></div><button class="btn main" data-knew>New kit</button></div><div id="kitedit"></div>
      ${Items.mine.length ? `<h2>Your kits</h2><div class="kits">${Items.mine.map(k => card(k, 1)).join("")}</div>` : ""}<h2>Ready-made kits</h2><div class="kits">${Items.KITS.map(k => card(k)).join("")}</div>`;
    const store = () => { o.keep(Items.mine); page(main, o); };
    const editor = () => {
      const r = main.querySelector("#kitedit"); if (!edit) { r.innerHTML = ""; return; }
      r.innerHTML = `<section class="card stack"><h2>${edit.fresh ? "New kit" : "Change this kit"}</h2><label>Name<input data-kname maxlength="40" value="${esc(edit.name)}" placeholder="My kit"></label><div data-kbody></div><div class="row"><button class="btn main" data-ksave>Save kit</button><button class="btn" data-kcancel>Cancel</button></div></section>`;
      mount(r.querySelector("[data-kbody]"), { title: "In this kit", kits: 1, get: () => edit.items, set: l => { edit.items = l; } });
    };
    main.onclick = e => {
      const b = e.target.closest("button"); if (!b || !main.querySelector("#kitedit")) return; const d = b.dataset;
      if ("knew" in d) { edit = { id: "my-" + Date.now().toString(36), name: "", items: [], fresh: 1 }; editor(); main.querySelector("[data-kname]").focus(); }
      else if (d.kcopy) { const k = Items.kit(d.kcopy); edit = { id: "my-" + Date.now().toString(36), name: k.name + " copy", items: k.items.map(x => x.slice()), fresh: 1 }; editor(); scrollTo(0, 0); }
      else if (d.kedit) { edit = JSON.parse(JSON.stringify(Items.kit(d.kedit))); editor(); scrollTo(0, 0); }
      else if ("kcancel" in d) { edit = null; editor(); }
      else if ("ksave" in d) { const name = main.querySelector("[data-kname]").value.trim() || "My kit"; if (!edit.items.length) return o.toast("Add at least one item first."); const k = { id: edit.id, name, text: "Made by you", items: edit.items }, at = Items.mine.findIndex(x => x.id === k.id); if (at < 0) Items.mine.push(k); else Items.mine[at] = k; edit = null; store(); o.toast(name + " saved."); }
      else if (d.kdel) { if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = "Really delete?"; return; } Items.mine = Items.mine.filter(k => k.id !== d.kdel); store(); o.removed(); o.toast("Deleted."); }
      else if (d.kparty) o.party(d.kparty);
    };
    editor();
  }
  const valid = v => (Array.isArray(v) ? v : []).filter(k => k && typeof k.id === "string" && /^my-\w+$/.test(k.id) && typeof k.name === "string" && Array.isArray(k.items)).map(k => ({ id: k.id, name: k.name.slice(0, 40), text: "Made by you", items: k.items.filter(x => Array.isArray(x) && Items.get(x[0])).map(([i, n]) => [i, Math.max(1, Math.min(20, n | 0))]) }));
  return { open, page, valid };
})();
