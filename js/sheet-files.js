/* Reads character sheet files in the browser: fillable PDFs, Foundry actor files and files downloaded from here. Nothing is uploaded. */
const SheetFiles = (() => {
  const latin = b => { let s = ""; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode.apply(null, b.subarray(i, i + 8192)); return s; };
  async function inflate(bytes) {
    const ds = new DecompressionStream("deflate"), w = ds.writable.getWriter(); w.write(bytes).catch(() => { }); w.close().catch(() => { });
    const r = ds.readable.getReader(), out = []; let n = 0;
    try { for (;;) { const { done, value } = await r.read(); if (done) break; out.push(value); n += value.length; if (n > 3e7) throw new Error("too big"); } } catch (e) { if (!n || /too big/.test(e.message)) throw e; }   // stray bytes after the end are common
    const b = new Uint8Array(n); let k = 0; for (const c of out) { b.set(c, k); k += c.length; } return b;
  }
  /* A PDF string at position i: (text) or <hex>. */
  function str(s, i) {
    let out = "";
    if (s[i] === "<") { const e = s.indexOf(">", i), h = s.slice(i + 1, e).replace(/\s/g, ""); for (let k = 0; k < h.length; k += 2) out += String.fromCharCode(parseInt(h.substr(k, 2).padEnd(2, "0"), 16)); }
    else for (let d = 1, k = i + 1; k < s.length; k++) {
      const c = s[k];
      if (c === "\\") { const n = s[++k], o = /^[0-7]{1,3}/.exec(s.substr(k, 3)); if (o) { out += String.fromCharCode(parseInt(o[0], 8)); k += o[0].length - 1; } else if (n === "\r" || n === "\n") { if (n === "\r" && s[k + 1] === "\n") k++; } else out += { n: "\n", r: "\n", t: "\t", b: "", f: "" }[n] ?? n; }
      else if (c === "(") { d++; out += c; } else if (c === ")") { if (!--d) break; out += c; } else out += c;
    }
    if (out.startsWith("\xfe\xff")) { let u = ""; for (let k = 2; k + 1 < out.length; k += 2) u += String.fromCharCode(out.charCodeAt(k) << 8 | out.charCodeAt(k + 1)); return u; }
    if (out.startsWith("\xef\xbb\xbf")) try { return decodeURIComponent(escape(out.slice(3))); } catch (e) { return out.slice(3); }
    return out;
  }
  /* Every form field in a PDF as { name: value }. */
  async function pdfFields(buf) {
    const b = new Uint8Array(buf), s = latin(b); if (!s.startsWith("%PDF")) throw new Error("That is not a PDF file.");
    if (/\/Encrypt\s+\d+\s+\d+\s+R/.test(s)) throw new Error("This PDF is locked. Print it to a new PDF, or paste the text instead.");
    const objs = new Map(), re = /(\d+)\s+\d+\s+obj\b/g; let m;
    while ((m = re.exec(s))) {
      const at = re.lastIndex, st = s.indexOf("stream", at), en = s.indexOf("endobj", at); if (en < 0) break;
      if (st > 0 && st < en) {
        const dict = s.slice(at, st), from = st + 6 + (s[st + 6] === "\r" ? 2 : 1), len = /\/Length\s+(\d+)(?!\s+\d+\s+R)/.exec(dict), to = len && /^\s*endstream/.test(s.substr(from + +len[1], 14)) ? from + +len[1] : s.indexOf("endstream", from);
        objs.set(+m[1], dict); re.lastIndex = Math.max(to, at);
        if (/\/Type\s*\/ObjStm/.test(dict)) {
          let t; try { t = latin(/FlateDecode/.test(dict) ? await inflate(b.subarray(from, to)) : b.subarray(from, to)); } catch (e) { continue; }
          const n = +/\/N\s+(\d+)/.exec(dict)[1], first = +/\/First\s+(\d+)/.exec(dict)[1], head = t.slice(0, first).trim().split(/\s+/).map(Number);
          for (let k = 0; k < n; k++) objs.set(head[2 * k], t.slice(first + head[2 * k + 1], k + 1 < n ? first + head[2 * k + 3] : undefined));
        }
      } else { objs.set(+m[1], s.slice(at, en)); re.lastIndex = en; }
    }
    const out = {}, key = (t, k) => { const q = new RegExp("/" + k + "\\s*(?=[(<])(?!<<)").exec(t); return q ? str(t, q.index + q[0].length) : null; };
    const full = (t, d = 0) => { const n = key(t, "T"), p = /\/Parent\s+(\d+)\s+\d+\s+R/.exec(t), up = p && d < 6 && objs.get(+p[1]) ? full(objs.get(+p[1]), d + 1) : ""; return [up, n].filter(Boolean).join("."); };
    const val = (t, d = 0) => { const v = key(t, "V"); if (v != null) return v; const r = /\/V\s+(\d+)\s+\d+\s+R/.exec(t); if (r && objs.get(+r[1])) { const o = objs.get(+r[1]).trim(); if (o[0] === "(" || (o[0] === "<" && o[1] !== "<")) return str(o, 0); } const p = /\/Parent\s+(\d+)\s+\d+\s+R/.exec(t); return p && d < 6 && !key(t, "T") && objs.get(+p[1]) ? val(objs.get(+p[1]), d + 1) : null; };
    for (const t of objs.values()) if (/\/T\s*[(<]/.test(t)) { const v = val(t), n = full(t); if (n && v != null && v.trim()) out[n] = v.trim(); }
    return out;
  }
  const plain = k => k.toLowerCase().replace(/[^a-z0-9]/g, "");
  /* Fields from the common fillable sheets, turned into the same shape as a character file. */
  function fromFields(F) {
    const N = {}; for (const [k, v] of Object.entries(F)) N[plain(k.split(".").pop())] = N[plain(k)] = v;
    const get = (...ks) => { for (const k of ks) if (N[k]) return N[k]; return ""; }, num = v => { const m = /-?\d+/.exec(String(v).replace(/,/g, "")); return m ? +m[0] : null; };
    const score = (a, b) => { const x = num(get(a, b, a + "score", b + "score")), y = num(get(a + "mod", b + "mod")); return x != null && x >= 3 ? x : y != null && y >= 3 && y <= 30 && x != null ? y : x; };   // some sheets swap score and modifier
    const abil = {}; for (const [k, n] of [["str", "strength"], ["dex", "dexterity"], ["con", "constitution"], ["int", "intelligence"], ["wis", "wisdom"], ["cha", "charisma"]]) abil[k] = score(k, n);
    const weapons = []; for (const i of ["", 2, 3, 4, 5]) { const n = i || 1, name = get("wpnname" + i, "weaponname" + n, "wpn" + n + "name"); if (name) weapons.push({ name, attack: num(get("wpn" + n + "atkbonus", "wpn" + n + "attackbonus")), dmg: get("wpn" + n + "damage") }); }
    return { name: get("charactername", "charactername2", "name"), cls: get("classlevel", "class", "classandlevel"), level: num(get("level", "characterlevel")), race: get("race", "species"), abil, ac: num(get("ac", "armorclass")), hp: num(get("hpmax", "maxhp", "hitpointmaximum", "hitpointsmax")), speed: num(get("speed")), weapons, spells: Object.entries(N).filter(([k]) => /^spell(s|name)?\d+/.test(k)).map(x => x[1]) };
  }
  /* A Foundry VTT dnd5e actor. */
  function fromFoundry(j) {
    const s = j.system || j.data || {}, a = s.attributes || {}, items = j.items || [], cls = items.find(i => i.type === "class"), d = i => i.system || i.data || {}, abil = {}; for (const k of Engine.ABIL) abil[k] = ((s.abilities || {})[k] || {}).value || null;
    const race = items.find(i => i.type === "race") || {}, lv = items.filter(i => i.type === "class").reduce((t, i) => t + (+d(i).levels || 0), 0), hp = a.hp || {}, ac = a.ac || {};
    return { name: j.name, cls: cls ? cls.name : "", level: lv || (s.details || {}).level || null, sub: (items.find(i => i.type === "subclass") || {}).name || "", race: race.name || (typeof (s.details || {}).race === "string" ? s.details.race : ""), abil, ac: ac.value || ac.flat || null, hp: hp.max || (hp.value > 0 ? hp.value : null), speed: +((a.movement || {}).walk) || null, weapons: items.filter(i => i.type === "weapon").map(i => ({ name: i.name, attack: null, dmg: "" })), spells: items.filter(i => i.type === "spell").map(i => i.name), many: items.filter(i => i.type === "class").length > 1 };
  }
  /* Builds a playable sheet. Class features come from this app's own version of the class; the numbers come from the file. */
  function build(c) {
    const notes = [], low = v => String(v || "").toLowerCase(), key = Object.keys(CLASSES).find(k => low(c.cls).includes(k)); if (!key) return { sheet: null, problems: [c.cls ? `The class "${c.cls}" is not one this app knows.` : "No class was found in the file."] };
    const lvs = String(c.cls || "").match(/\d+/g), level = Math.max(1, Math.min(20, c.level || (lvs ? lvs.reduce((a, b) => a + +b, 0) : 0) || 1)); if (!c.level && !lvs) notes.push("No level was found, so level 1 was used.");
    if (c.many || (lvs && lvs.length > 1)) notes.push(`More than one class was found. Everything is counted as ${CLASSES[key].name}.`);
    const miss = Engine.ABIL.filter(k => !(c.abil[k] >= 1 && c.abil[k] <= 30)), auto = autoScores(key, level, "soldier"), scores = {}; for (const k of Engine.ABIL) scores[k] = miss.includes(k) ? auto[k] : c.abil[k]; if (miss.length) notes.push(`No ${miss.map(k => k.toUpperCase()).join(", ")} score was found, so a typical one was used.`);
    const subs = Object.entries(CLASSES[key].subs), sub = subs.find(([k, v]) => low(c.sub + " " + c.cls).includes(low(v.name).split(" ").pop()) || (c.sub && low(v.name).includes(low(c.sub)))), race = Object.keys(RACES).sort((a, b) => RACES[b].name.length - RACES[a].name.length).find(k => low(c.race).includes(low(RACES[k].name))); if (!sub) notes.push(`The subclass was not recognised, so ${subs[0][1].name} was used.`); if (!race) notes.push("The race was not recognised, so Human was used.");
    // "Crossbow, light" is a light crossbow. The longest name that fits wins, so a greatclub is not a club.
    const W = CLASSES[key].weapons, tidy = n => low(n).replace(/([a-z]+), ([a-z]+)/, "$2 $1") + " " + low(n), nameOf = k => low(WEAPONS[k].w || WEAPONS[k].name).split(" (")[0], which = n => W.filter(k => tidy(n).includes(nameOf(k))).sort((a, b) => nameOf(b).length - nameOf(a).length)[0], main = c.weapons.find(w => which(w.name)), weapon = main && which(main.name); if (c.weapons.length && !main) notes.push(`None of its weapons (${c.weapons.map(w => w.name).slice(0, 3).join(", ")}) is one this app gives a ${CLASSES[key].name}, so ${WEAPONS[W[0]].name} was used.`);
    const o = { name: (c.name || "Imported character").slice(0, 40), cls: key, level, race: race || "human", bg: "soldier", scores, gear: 0, ...(sub ? { sub: sub[0] } : {}), ...(weapon ? { weapon } : {}) }, first = makeCharacter(o);
    if (first.avail && c.spells.length) { const known = first.avail.filter(n => c.spells.some(s => low(s).includes(n))); if (known.length) { o.spells = known; const lost = c.spells.length - known.length; if (lost > 0) notes.push(`${known.length} of its spells are simulated. The others are left out.`); } }
    const s = makeCharacter(o); if (c.ac >= 5 && c.ac <= 40) s.ac = c.ac; else notes.push("No Armour Class was found, so a typical one was used."); if (c.hp > 0 && c.hp < 1000) s.hp = c.hp; else notes.push("No hit point maximum was found, so the average was used."); if (c.speed >= 5 && c.speed <= 120) s.speed = c.speed;
    if (main && weapon) { const w = s.abilities.find(a => a.id === "w"), d = /(\d+d\d+(?:\s*[+-]\s*\d+)?)/.exec(main.dmg || ""), ids = s.abilities.filter(a => a.id === "w" || a.id === "off-hand"); if (w && main.attack != null) ids.forEach(a => a.attack = main.attack); if (w && d) w.dmg[0][0] = d[1].replace(/\s/g, ""); }
    delete s.built; s.features.push("Read from a file: scores, Armour Class, hit points and weapon. Class features are this app's own."); s.notes = [];
    return { sheet: s, problems: notes };
  }
  async function read(file) {
    if (file.size > 3e7) throw new Error("That file is too big.");
    const buf = await file.arrayBuffer(), head = latin(new Uint8Array(buf, 0, Math.min(8, buf.byteLength)));
    if (head.startsWith("%PDF")) { const F = await pdfFields(buf); if (Object.keys(F).length < 5) throw new Error("This PDF has no form fields to read, so it is probably a scan or a printed copy. Select its text, copy it and paste it here instead."); return build(fromFields(F)); }
    const t = new TextDecoder().decode(buf).trim(); if (!t.startsWith("{")) return { text: t };
    let j; try { j = JSON.parse(t); } catch (e) { throw new Error("That file is damaged or is not a character file."); }
    return j.type === "character" && (j.system || j.data) ? build(fromFoundry(j)) : { text: t };
  }
  return { read, pdfFields, fromFields, fromFoundry, build };
})();
