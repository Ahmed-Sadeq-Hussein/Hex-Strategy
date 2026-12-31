/* The Library page: import, export, back up and edit everything you made. All the rules live in content.js. */
const Library = (() => {
  const esc = Describe.esc, K = Content.KINDS, ORDER = Content.ORDER;
  let A, main, plan = null, replace = false, saves = false, text = "", editing = "", files = 0;
  const $ = s => main.querySelector(s), many = (n, k) => `${n} ${n === 1 ? K[k].one : K[k].many.toLowerCase()}`;
  const count = l => ORDER.map(k => [k, l.filter(e => e.kind === k).length]).filter(x => x[1]).map(([k, n]) => many(n, k)).join(", ");
  function page(m, app) {
    main = m; A = app; plan = null; text = ""; editing = ""; replace = saves = false;
    main.innerHTML = `<div class="stack" style="gap:6px"><h1>Library</h1><p class="dim">Import, export and back up everything you can make here. It all stays in this browser, so download a backup now and then.</p></div>
      <section class="card stack" id="libin"><h2 id="libtitle">Import</h2><p class="small dim">Paste a creature's stat block, a line like <b>Frost Breath (Recharge 5-6). Each creature in...</b>, or a file's text. You can also open or drop files: anything downloaded from here, fillable PDF character sheets, Foundry characters and open 5e API creatures. Nothing leaves this computer.</p>
        <textarea data-lt aria-label="What to import" spellcheck="false" placeholder="Paste here, or drop files anywhere in this box"></textarea>
        <div class="row"><button class="btn main" data-l="check">Check it</button><label class="btn">Open files<input type="file" multiple class="unseen" data-lfile accept=".pdf,.json,.txt,application/pdf,application/json,text/plain"></label><label class="row small" style="display:flex">Start from an example <select data-lex style="width:auto"><option value="">Choose a kind</option>${ORDER.map(k => `<option value="${k}">${esc(K[k].one[0].toUpperCase() + K[k].one.slice(1))}</option>`).join("")}<option value="text">Stat block text</option></select></label></div>
        <div id="libplan" class="stack" role="status"></div></section>
      <div id="libown" class="stack" style="gap:24px"></div>`;
    main.onclick = click; main.onchange = change;
    const box = $("#libin"), over = on => box.classList.toggle("dropping", on);
    box.ondragover = e => { if ([...e.dataTransfer.types].includes("Files")) { e.preventDefault(); over(true); } }; box.ondragleave = e => { if (!box.contains(e.relatedTarget)) over(false); }; box.ondrop = e => { if (e.dataTransfer.files.length) { e.preventDefault(); over(false); open(e.dataTransfer.files); } };
    drawOwn();
  }
  /* ---------- your things ---------- */
  function drawOwn() {
    const total = ORDER.reduce((n, k) => n + Content.all(k).length, 0);
    $("#libown").innerHTML = `<div class="row between"><h2>Yours</h2><button class="btn" data-l="backup">Download a backup</button></div><p class="small dim">${total ? "A download brings along whatever it needs, such as the race of a character. " : "Nothing here yet. Import something above, or start from an example. "}The backup also holds your campaign, challenge, adventuring day and current fights. Your own pictures are left out.</p>` +
      ORDER.filter(k => Content.all(k).length).map(k => `<section class="card stack"><h3>${esc(K[k].many)} (${Content.all(k).length})</h3>${Content.all(k).map(d => { const w = `data-kind="${k}" data-id="${esc(d.id)}"`, n = esc(d.name); return `<div class="item"><div><b>${n}</b><p class="small dim">${esc(line(k, d))}</p></div><div class="row">${k === "fight" ? `<button class="btn tiny" data-l="play" ${w} aria-label="Open ${n}">Open</button>` : k === "creature" || k === "character" ? `<button class="btn tiny" data-l="see" ${w} aria-label="Show ${n}">Show</button>` : ""}<button class="btn tiny" data-l="get" ${w} aria-label="Download ${n}">Download</button><button class="btn tiny" data-l="edit" ${w} aria-label="Edit ${n} as text">Edit</button><button class="btn tiny" data-l="del" ${w} aria-label="Delete ${n}">Delete</button></div></div>`; }).join("")}</section>`).join("");
  }
  const line = (k, d) => { try { return K[k].about(d); } catch (e) { return ""; } };
  /* ---------- importing ---------- */
  const say = (t, bad) => { $("#libplan").innerHTML = `<div class="note ${bad ? "err" : ""}">${esc(t)}</div>`; };
  function check(input) { try { plan = Content.read(input, { replace }); drawPlan(); } catch (e) { plan = null; say(e.message, true); } }
  function drawPlan() {
    const l = plan.list, ok = l.filter(e => !e.problems.length && e.state !== "same"), had = l.filter(e => e.state === "same").length, S = { new: "", same: "You already have this", replaces: "Replaces yours" };
    const clash = l.some(e => ["new", "replaces"].includes(e.state) && (e.state === "replaces" || /-\d+$/.test(e.data.id) || / \(\d+\)$/.test(e.data.id || "")));
    $("#libplan").innerHTML = `<h3>${ok.length ? `Ready: ${esc(count(ok))}` : had ? "You already have all of this" : l.length ? "Nothing can be added yet" : "Only saved games in this file"}</h3>
      <div class="stack" style="gap:8px;max-height:420px;overflow:auto">${l.slice(0, 200).map(e => `<div class="item"><div><b>${esc(e.data.name || "No name")}</b> <span class="tag">${esc(K[e.kind].one)}</span>${S[e.state] && !e.problems.length ? ` <span class="tag">${S[e.state]}</span>` : ""}<p class="small dim">${esc(e.about)}</p>${e.problems.length ? `<div class="note err small"><b>Cannot be added:</b><ul>${e.problems.map(p => `<li>${esc(p)}</li>`).join("")}</ul></div>` : ""}${e.notes.length ? `<div class="note small"><b>Check these:</b><ul>${e.notes.map(p => `<li>${esc(p)}</li>`).join("")}</ul></div>` : ""}</div></div>`).join("")}${l.length > 200 ? `<p class="dim">And ${l.length - 200} more.</p>` : ""}</div>
      ${clash && !editing ? `<label class="check small"><input type="checkbox" data-lrep ${replace ? "checked" : ""}>Replace the ones I already have, instead of adding copies</label>` : ""}
      ${plan.saves ? `<label class="check small"><input type="checkbox" data-lsaves ${saves ? "checked" : ""}>Also load the saved games (${esc(Object.keys(plan.saves).map(k => ({ setup: "Fight page", sandbox: "Sandbox", day: "adventuring day" }[k] || k)).join(", "))}). This replaces the ones in this browser.</label>` : ""}
      ${ok.length || plan.saves ? `<div class="row"><button class="btn main" data-l="add">${editing ? "Save changes" : "Add to my library"}</button></div>` : ""}
      ${ok.length === 1 && ["creature", "character"].includes(ok[0].kind) ? `<details open><summary>The finished sheet</summary>${A.view(ok[0].data)}</details>` : ""}`;
  }
  async function open(list) {
    const me = ++files, all = [], bad = []; say("Reading...");
    for (const f of [...list].slice(0, 50)) try { const r = await SheetFiles.read(f); if (r.text != null) all.push(Content.read(r.text, { replace })); else if (r.sheet) { const p = Content.read({ kind: "character", data: r.sheet }, { replace }); p.list[0].notes.push(...r.problems); all.push(p); } else throw new Error(r.problems.join(" ")); } catch (e) { bad.push(f.name + ": " + e.message); }
    if (me !== files || !main.contains($("#libplan"))) return;
    if (all.length > 1) {                                            // read together, so that names and links between files work out
      try { const p = Content.read(all.flatMap(x => x.list.map(e => ({ kind: e.kind, data: e.data }))), { replace }); p.saves = (all.find(x => x.saves) || {}).saves || null; plan = p; } catch (e) { bad.push(e.message); plan = null; }
    } else plan = all[0] || null;
    editing = ""; if (plan) drawPlan(); else $("#libplan").innerHTML = "";
    if (bad.length) $("#libplan").insertAdjacentHTML("afterbegin", `<div class="note err"><ul>${bad.map(b => `<li>${esc(b)}</li>`).join("")}</ul></div>`);
  }
  function change(e) {
    const t = e.target, d = t.dataset;
    if ("lfile" in d) { if (t.files.length) open(t.files); t.value = ""; }
    else if ("lex" in d && t.value) { editing = ""; replace = false; $("#libtitle").textContent = "Import"; $("[data-lt]").value = t.value === "text" ? SAMPLE_SHEET : JSON.stringify(Content.file(t.value, K[t.value].example), null, 2); t.value = ""; check($("[data-lt]").value); }
    else if ("lrep" in d) { replace = t.checked; const src = plan.list.map(x => ({ kind: x.kind, data: x.data })), keep = plan.saves; if ($("[data-lt]").value.trim()) check($("[data-lt]").value); else { src.forEach(x => { x.data = JSON.parse(JSON.stringify(x.data)); if (replace && x.data.id) x.data.id = x.data.id.replace(/-\d+$/, ""); }); check(src); if (plan) { plan.saves = keep; drawPlan(); } } const f = $("[data-lrep]"); if (f) f.focus(); }
    else if ("lsaves" in d) saves = t.checked;
  }
  function click(e) {
    const b = e.target.closest("[data-l]"); if (!b) return; const { l, kind, id } = b.dataset;
    if (l === "check") check($("[data-lt]").value);
    else if (l === "add") {
      const done = Content.commit(plan, { saves }), was = plan.saves && saves; plan = null; editing = ""; replace = saves = false; $("[data-lt]").value = ""; $("#libtitle").textContent = "Import"; A.reread(); drawOwn();
      say(done.length ? `Added: ${count(done)}.` + (done.some(x => ["race", "background", "subclass", "feat", "feature", "item"].includes(x.kind)) ? " Find them when you create a character." : "") : "Saved games loaded."); if (was) { A.toast("Loading your saved games."); setTimeout(() => location.reload(), 600); }
    }
    else if (l === "backup") Content.download(Content.backup(), "hex-strategy-backup");
    else if (l === "get") Content.download(Content.out(kind, id), Content.find(kind, id).name);
    else if (l === "see") A.see(id);
    else if (l === "play") A.open(Content.find(kind, id).st);
    else if (l === "edit") { const d = Content.find(kind, id); editing = id; replace = true; $("[data-lt]").value = JSON.stringify(Content.file(kind, d), null, 2); $("#libtitle").textContent = "Change " + d.name; $("#libplan").innerHTML = `<p class="small dim">Change the text, then press Check it.</p>`; $("#libin").scrollIntoView(); $("[data-lt]").focus({ preventScroll: true }); }
    else if (l === "del") {
      const who = kind === "creature" || kind === "character" || kind === "fight" || kind === "feature" ? [] : Content.users(id); if (who.length) return A.toast(`Still used by ${who.slice(0, 3).join(", ")}${who.length > 3 ? " and others" : ""}. Delete that first.`);
      if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = "Really delete?"; return; } Content.drop(kind, id); A.reread(); drawOwn(); A.toast("Deleted.");
    }
  }
  return { page };
})();
