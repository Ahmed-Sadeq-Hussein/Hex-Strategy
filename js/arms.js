/* Weapons and armour: which ones a character carries, chosen from everything its class is trained with.
   A choice is a token on a character, like items are: arm:weapon:musket, arm:second:handaxe, arm:armour:plate, arm:shield:1. */
const Arms = (() => {
  const esc = Describe.esc, KEYS = { weapon: "Main weapon", second: "Fallback weapon", armour: "Armour", shield: "Shield" };
  const is = t => String(t).startsWith("arm:");
  function buff(id) {
    const [, k, v] = String(id).split(":");
    if (k === "shield") return v === "1" ? { id, name: "Shield", text: "+2 AC, if a hand is free for it", arm: [k, true] } : v === "0" ? { id, name: "No shield", text: "Leaves the shield behind", arm: [k, false] } : undefined;
    if (k === "fitted") return { id, name: "Fitted armour", text: "Never too heavy for its wearer", arm: [k, true] };
    const from = k === "armour" ? ARMOUR : k === "weapon" || k === "second" ? WEAPONS : null; if (!from || !Object.hasOwn(from, v)) return undefined;
    return { id, name: from[v].name + (k === "second" ? " (fallback)" : ""), text: k === "armour" ? suitText(v) : weaponText(v), arm: [k, v] };
  }
  const weaponText = k => { const w = WEAPONS[k], r = w.range ? `${w.range}/${w.long || w.range * 4} feet` : w.hurl ? `thrown ${w.hurl[0]}/${w.hurl[1]} feet` : ""; return [`${w.d}${w.d2 ? ` (${w.d2} in two hands)` : ""} ${w.t}`, r, w.reach ? "10-foot reach" : "", w.both ? "two hands" : w.two ? "one in each hand" : "", w.load ? "one shot an action" : "", w.own ? "original to this app" : ""].filter(Boolean).join(", "); };
  const suitText = k => { const a = ARMOUR[k]; return `AC ${a.ac}${a.cap === 0 ? "" : " + Dexterity" + (a.cap ? " (up to " + a.cap + ")" : "")}${a.str ? `, 10 feet slower below ${a.str} Strength` : ""}${a.min ? `, from level ${a.min}` : ""}`; };
  /* The same character with other equipment. Suits that would come too early are left out. */
  function fit(built, toks) {
    const o = Object.assign({}, built); for (const t of toks) { const b = buff(t); if (!b) continue; const [k, v] = b.arm; if (k === "armour" && (ARMOUR[v].min || 0) > (+o.level || 1)) continue; o[k] = v; }
    return o;
  }
  /* What a character built from o can choose, for menus. */
  const weaponsOf = cls => Object.entries(ARSENAL).map(([g, l]) => [g, l.filter(k => CLASSES[cls].weapons.includes(k))]).filter(g => g[1].length);
  const spareOf = (cls, main) => weaponsOf(cls).map(([g, l]) => [g, l.filter(k => k !== main && k !== "unarmed" && (WEAPONS[main].range ? !WEAPONS[k].range : WEAPONS[k].range || WEAPONS[k].hurl))]).filter(g => g[1].length);
  const trained = o => { const c = CLASSES[o.cls], b = { armour: c.armour }; const s = makeCharacter(Object.assign({}, o, { armour: "" })); return suitsFor(s.trained || b.armour); };
  const menu = (groups, at, first) => (first ? `<option value="">${first}</option>` : "") + groups.map(([g, l]) => `<optgroup label="${g}">${l.map(k => `<option value="${k}"${k === at ? " selected" : ""}>${esc(WEAPONS[k].name)}</option>`).join("")}</optgroup>`).join("");
  /* The three menus. attr(k) gives the attributes that a page listens for. */
  function fields(o, attr, early, shop) {
    const mine = (l, slot) => shop ? l.map(([g, w]) => [g, w.filter(k => shop.has(slot, k))]).filter(g => g[1].length) : l;
    const h = handsOf(o), suits = trained(o).filter(k => (early || (ARMOUR[k].min || 0) <= (+o.level || 1)) && (!shop || k !== shop.start && shop.has("armour", k)));
    return `<label>Main weapon<select ${attr("weapon")}>${menu(mine(weaponsOf(o.cls), "weapon"), h.wk)}</select></label><label>Fallback weapon<select ${attr("second")}>${menu(mine(spareOf(o.cls, h.wk), "weapon"), o.second, "Suits the class")}</select></label>` +
      (suits.length ? `<label>Armour<select ${attr("armour")}><option value="">${shop ? (shop.start ? esc(ARMOUR[shop.start].name) + ` (AC ${ARMOUR[shop.start].ac})` : "None, as usual for the class") : "Suits the level"}</option>${suits.map(k => `<option value="${k}"${k === o.armour ? " selected" : ""}>${esc(ARMOUR[k].name)} (AC ${ARMOUR[k].ac})</option>`).join("")}</select></label>` : "");
  }
  /* Whether a change of tokens leaves the attacks as they were, for instance an upgrade past +3. */
  const same = (sheet, a, b) => { const f = l => JSON.stringify(Extras.dress(sheet, l, {}).sheet.abilities); return f(a) === f(b); };
  let box;
  /* o = { name, sheet, get(), set(tokens), more(), click(dataset, box), shop }. The page keeps the tokens; this only changes the arm: ones.
     shop is for places where equipment has to be bought: { has(kind, id), start: the armour that is worn without buying any }. wear(tokens) and raw give what is really worn, for the numbers in the window. */
  function open(o) {
    if (!box) { box = document.createElement("dialog"); box.className = "popup"; box.id = "armsbox"; document.body.append(box); }
    box.setAttribute("aria-label", "Weapons and armour for " + o.name); let said = "";
    const draw = () => {
      const toks = o.get(), now = fit(o.sheet.built, toks.filter(is)), h = handsOf(now), bare = o.shop && !o.shop.has("shield"), z = Extras.dress(o.raw || o.sheet, o.wear ? o.wear(toks) : toks, {}).sheet, hits = z.abilities.filter(a => a.attack != null && a.weapon && !a.passive && (a.id === "w" || a.id === "off-hand" || ["javelin", "sidearm", "blade", "fist"].includes(a.id)));
      box.innerHTML = `<div class="stack"><div class="row between"><h2>Weapons and armour for ${esc(o.name)}</h2><button class="btn" data-x>Done</button></div><p class="dim small">${o.shop ? "The menus show what this character owns. You can buy more below." : "Ordinary weapons and armour cost nothing. The menus show what this class is trained with."}</p><div class="fields">${fields(now, k => `data-arm="${k}"`, false, o.shop)}</div><p class="small dim">${esc(WEAPONS[h.wk].name)}: ${esc(weaponText(h.wk))}.</p>
        <label class="check"><input type="checkbox" data-arm="shield" ${h.w.shield ? "checked" : ""} ${h.why || bare ? "disabled" : ""}><span>Shield, +2 AC${!h.why && bare ? ` <span class="dim">(not owned yet)</span>` : h.why ? ` <span class="dim">(not possible: ${esc(h.why)})</span>` : ""}</span></label>
        <div class="card stack" style="gap:6px"><p><b>AC ${esc(z.ac)}</b>, speed ${esc(z.speed)} feet</p>${hits.map(a => `<p class="small"><b>${esc(a.name)}</b>: +${esc(a.attack)} to hit, ${a.dmg.map(d => esc(Engine.dice(d[0]).avg.toFixed(1).replace(/\.0$/, "")) + " " + esc(d[1])).join(" + ")} on average, ${a.melee ? a.range + "-foot reach" : a.range + " feet"}</p>`).join("")}</div>${o.more ? o.more() : ""}<p class="small" role="status">${esc(said)}</p>${toks.some(is) ? `<div><button class="link small" data-usual>Back to the usual equipment</button></div>` : ""}</div>`;
    };
    box.onchange = e => {
      const k = e.target.dataset.arm; if (!k) return; const v = k === "shield" ? (e.target.checked ? "1" : "0") : e.target.value;
      let l = o.get().filter(t => !t.startsWith("arm:" + k + ":")); if (k === "weapon") l = l.filter(t => !t.startsWith("arm:second:")); if (v) l.push(`arm:${k}:${v}`); o.set(l); draw(); const el = box.querySelector(`[data-arm="${k}"]`); if (el) el.focus();
    };
    box.onclick = e => { if (e.target === box) return box.close(); const b = e.target.closest("button"); if (!b) return; if ("x" in b.dataset) return box.close(); if ("usual" in b.dataset) o.set(o.get().filter(t => !is(t))); else if (o.click) said = o.click(b.dataset, box) || ""; draw(); };
    draw(); box.showModal();
  }
  return { is, buff, fit, fields, open, same, weaponsOf, trained, weaponText, suitText, KEYS };
})();
