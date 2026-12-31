/* A team bought with credits: the list with its prices, the pickers, and the gear window. Challenge and Online 1v1 both use it. */
const Basket = (() => {
  const esc = Describe.esc, MOST = 12, num = n => Math.round(n).toLocaleString("en"), count = t => t.reduce((a, r) => a + r[1], 0);
  const info = (s, z) => `${s.level ? "Level " + s.level : "CR " + esc(Describe.crText(s.cr) || "?")}, AC ${esc(z.ac)}, ${esc(z.hp)} hp`;
  const many = it => !!it && (it.slot === "potion" || it.slot === "gear"), tipKind = t => /^tip:(?!res:)[a-z]+:/.exec(t);
  let box, look = { q: "", kind: "" };
  /* o = { app(), team(): [[ref, how many, tokens]], credits(), changed() } */
  function make(o) {
    const left = () => o.credits() - Shop.total(o.team()), changed = () => o.changed();
    function html() {
      const A = o.app(), team = o.team(), L = left(), full = count(team) >= MOST;
      return `<div class="row between"><h2>Your team</h2><p><b class="num" style="font-size:24px">${num(L)}</b> <span class="dim">of ${num(o.credits())} credits left</span></p></div><div>${team.map(([ref, n, b], i) => { const s = o.app().sheet(ref), z = Extras.dress(s, b, {}).sheet, one = Shop.row([ref, 1, b]); return `<div class="unit">${Art.token(s)}<div><button class="link" data-cd="see" data-ref="${esc(ref)}">${esc(s.name)}</button><div class="dim small">${info(s, z)}, ${num(one)} credits${n > 1 ? " each" : ""}</div>${(b || []).length ? `<div class="row chips">${b.map((k, j) => `<button class="chip on" data-cd="sell" data-i="${i}" data-j="${j}" title="${esc(Extras.buff(k).text)}" aria-label="Sell ${esc(Extras.buff(k).name)}">${esc(Extras.buff(k).name)} &times;</button>`).join("")}</div>` : ""}<button class="btn tiny" data-cd="gear" data-i="${i}">Buffs, feats and gear</button>${s.built ? ` <button class="btn tiny" data-cd="arms" data-i="${i}" aria-label="Weapons and armour for ${esc(s.name)}">Weapons and armour</button>` : ""}</div><div class="count"><button data-cd="less" data-i="${i}" aria-label="One fewer ${esc(s.name)}">&minus;</button><b>${n}</b><button data-cd="more" data-i="${i}" ${full || one > L ? "disabled" : ""} aria-label="One more ${esc(s.name)}">+</button></div></div>`; }).join("") || `<p class="dim">Nobody yet. Look at the enemy, then go shopping.</p>`}</div>
        <div class="row"><button class="btn" data-cd="pick" data-v="pc" ${full ? "disabled" : ""}>+ Playable character</button><button class="btn" data-cd="pick" data-v="monster" ${full ? "disabled" : ""}>+ Creature</button>${team.length ? `<button class="link small" data-cd="empty">Sell everything</button>` : ""}</div>${full ? `<p class="small dim">Twelve is the limit.</p>` : ""}`;
    }
    function shopping(mode) { Picker.open({ mode, side: "your team", sheet: o.app().sheet, custom: () => [], count: () => count(o.team()), view: o.app().view, price: Shop.unit, left, room: () => MOST - count(o.team()), add: (ref, n) => { const e = o.team().find(r => r[0] === ref && !(r[2] || []).length); if (e) e[1] += n; else o.team().push([ref, n]); changed(); } }); }
    /* Buy one buff or item for a line of the team. Returns why not, or nothing. */
    function buy(i, id) {
      const e = o.team()[i], now = e[2] || [], item = id.startsWith("item:"), it = item && Items.get(id.slice(5)), many = it && (it.slot === "potion" || it.slot === "gear"), old = item ? now.find(t => t.startsWith(id + ":")) : now.includes(id) ? id : null, n = old && item ? +old.split(":")[2] : 0;
      if (old && !many) return "Already has it.";
      const kind = /^tip:(?!res:)[a-z]+:/.exec(id), rest = now.filter(t => t !== old && !(kind && t.startsWith(kind[0]))), next = rest.concat(item ? `${id}:${n + 1}` : id);
      if (n >= 5) return "Five of one kind is the limit."; if (it && it.upgrade && Arms.same(o.app().sheet(e[0]), now, next)) return "That weapon is already +3.";
      if (Shop.total(o.team().map((r, k) => k === i ? [r[0], r[1], next] : r)) > o.credits()) return "Not enough credits.";
      const bad = (item || id.startsWith("feat:")) && Extras.dress(o.app().sheet(e[0]), next, {}).unused.find(x => x[0] === (item ? id.slice(5) : id)); if (bad) return `Cannot use it: ${bad[1]}.`;
      e[2] = next; changed();
    }
    const openArms = i => { const e = o.team()[i], s = o.app().sheet(e[0]); Arms.open({ name: s.name, sheet: s, get: () => e[2] || [], set: l => { e[2] = l; if (!l.length) e.length = 2; changed(); } }); };
    function openGear(i) {
      if (!box) { box = document.createElement("dialog"); box.className = "popup"; box.id = "cshop"; document.body.append(box); }
      const e = o.team()[i], s = o.app().sheet(e[0]), groups = { "": "Everything", buff: "Blessings", tip: "Training", v: "Variants", feat: "Feats", item: "Items" }, kindOf = t => t.startsWith("feat:") ? "feat" : t.startsWith("item:") ? "item" : t.startsWith("tip:") ? "tip" : t.startsWith("v-") ? "v" : "buff";
      box.setAttribute("aria-label", "Buffs and gear for " + s.name);
      box.innerHTML = `<div class="stack"><div class="row between"><h2>Buffs and gear for ${esc(s.name)}${e[1] > 1 ? ` (all ${e[1]})` : ""}</h2><button class="btn" data-x>Done</button></div><p><b data-l></b> credits left. <span class="dim small">Prices suit this buyer: the same thing costs more on someone stronger.</span></p><div class="fields"><label>Search<input data-q value="${esc(look.q)}" placeholder="Name or effect"></label><label>Kind<select data-k>${Object.entries(groups).map(([k, n]) => `<option value="${k}"${k === look.kind ? " selected" : ""}>${n}</option>`).join("")}</select></label></div><p class="small" data-s role="status"></p><div class="items" data-list></div></div>`;
      const el = q => box.querySelector(q), info = t => Extras.buff(t.startsWith("item:") ? t + ":1" : t);
      const suits = t => !t.startsWith("feat:") || !Extras.dress(s, (e[2] || []).filter(x => x !== t).concat(t), {}).unused.some(x => x[0] === t);   // only the feats this one could use
      /* What this one adds to the bill, counting what is already there. */
      const extra = t => { const now = e[2] || [], item = t.startsWith("item:"), old = item && now.find(x => x.startsWith(t + ":")), kind = /^tip:(?!res:)[a-z]+:/.exec(t), rest = now.filter(x => x !== old && !(kind && x.startsWith(kind[0]))); return now.includes(t) ? Shop.row(e) - Shop.row([e[0], e[1], now.filter(x => x !== t)]) : Shop.row([e[0], e[1], rest.concat(item ? `${t}:${(old ? +old.split(":")[2] : 0) + 1}` : t)]) - Shop.row(e); };
      const list = () => {
        const q = look.q.trim().toLowerCase(), L = left(); el("[data-l]").textContent = num(L);
        const hit = Shop.LIST.map(t => [t, info(t), extra(t)]).filter(([t, b]) => b && (!look.kind || kindOf(t) === look.kind) && suits(t) && (b.name + " " + b.text).toLowerCase().includes(q)).sort((a, b) => a[2] - b[2]);
        el("[data-list]").innerHTML = hit.map(([t, b, p]) => { const own = (e[2] || []).find(x => x === t || x.startsWith(t + ":")); return `<div class="item"><div><b>${esc(b.name)}</b>${own ? ` <span class="small">owned${t.startsWith("item:") && own.split(":")[2] > 1 ? " x" + own.split(":")[2] : ""}</span>` : ""}<p class="small dim">${esc(b.text)}</p></div><div class="row" style="flex-wrap:nowrap">${own ? `<button class="btn tiny" data-back="${esc(own)}" aria-label="Sell ${esc(b.name)}">Sell</button>` : ""}<button class="btn tiny" data-buy="${esc(t)}" ${p > L ? "disabled" : ""} aria-label="Buy ${esc(b.name)} for ${num(p)}">${num(p)}</button></div></div>`; }).join("") || `<p class="dim">Nothing matches that.</p>`;
      };
      box.oninput = q => { if ("q" in q.target.dataset) { look.q = q.target.value; list(); } }; box.onchange = q => { if ("k" in q.target.dataset) { look.kind = q.target.value; list(); } };
      box.onclick = q => {
        if (q.target === box) return box.close(); const b = q.target.closest("button"); if (!b) return; if ("x" in b.dataset) return box.close();
        const at = el("[data-list]").scrollTop; if (b.dataset.buy) { const why = buy(i, b.dataset.buy); el("[data-s]").textContent = why || info(b.dataset.buy).name + " bought."; } else if (b.dataset.back) { e[2] = e[2].filter(t => t !== b.dataset.back); changed(); el("[data-s]").textContent = "Sold for full price."; }
        list(); el("[data-list]").scrollTop = at; const same = b.dataset.buy && el(`[data-buy="${b.dataset.buy}"]`); if (same) same.focus();
      };
      list(); box.showModal();
    }

    /* Buttons that belong to the basket. Returns whether this was one of them. */
    function click(d) {
      const team = o.team(), i = +d.i;
      if (d.cd === "pick") shopping(d.v);
      else if (d.cd === "gear") openGear(i); else if (d.cd === "arms") openArms(i);
      else if (d.cd === "less") { if (--team[i][1] < 1) team.splice(i, 1); changed(); }
      else if (d.cd === "more") { if (count(team) < MOST && Shop.row([team[i][0], 1, team[i][2]]) <= left()) team[i][1]++; changed(); }
      else if (d.cd === "sell") { team[i][2].splice(+d.j, 1); changed(); }
      else if (d.cd === "empty") { team.length = 0; changed(); }
      else return false;
      return true;
    }
    return { html, click, left, buy, close: () => { if (box && box.open) box.close(); } };
  }
  /* What is wrong with a team that came from somebody else, or "" if it could have been bought here. */
  function check(A, rows, credits) {
    if (!Array.isArray(rows) || !rows.length || rows.length > MOST) return "There is nobody in it.";
    for (const r of rows) {
      if (!Array.isArray(r) || typeof r[0] !== "string" || !/^[a-z0-9:_-]{1,90}$/i.test(r[0]) || !Number.isInteger(r[1]) || r[1] < 1 || r[1] > MOST || (r[2] !== undefined && !Array.isArray(r[2]))) return "It could not be read.";
      const q = r[0].split(":"); if (Shop.unit(r[0]) == null) return "It has somebody who is not for sale.";
      if (q[0] === "quick" && ((q[3] && !Object.hasOwn(CLASSES[q[1]].subs, q[3])) || (q[4] && !Object.hasOwn(RACES, q[4])) || q.length > 5)) return "It has a subclass or race that this browser does not know.";
      if (q[0] === "quick" && (Content.find("subclass", q[3]) || Content.find("race", q[4]))) return "It uses a subclass or race from somebody's own Library.";
      const s = A.sheet(r[0]), seen = new Set(), T = r[2] || []; if (!s || T.length > 60) return "It could not be read.";
      for (const t of T) {
        if (typeof t !== "string" || !/^[\w:.+-]{1,80}$/.test(t)) return "It could not be read.";
        const [k, id, n] = t.split(":"), kind = tipKind(t), key = Arms.is(t) ? k + id : k === "item" ? k + id : kind ? kind[0] : t;
        if (seen.has(key)) return "It has the same thing twice."; seen.add(key);
        if (Shop.gear(t, 100) == null || !(Arms.is(t) || Extras.buff(t))) return "It has something that is not for sale.";
        if (k === "item" && !(/^[1-5]$/.test(n || "1") && (many(Items.get(id)) || (n || "1") === "1"))) return "It has too many of one item.";
        if (Arms.is(t)) { const v = t.split(":")[2], o = s.built; if (!o || !Arms.buff(t) || !Arms.KEYS[id] || ((id === "weapon" || id === "second") && !CLASSES[o.cls].weapons.includes(v)) || (id === "armour" && !Arms.trained(o).includes(v))) return "It has equipment that its owner cannot use."; }
      }
    }
    if (count(rows) > MOST) return "It has more than twelve members."; if (!(Shop.total(rows) <= credits)) return "It costs more than the limit.";
    return "";
  }
  return { make, check, info, MOST };
})();
