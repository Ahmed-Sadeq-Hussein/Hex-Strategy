/* What a feature, feat, race, background, subclass or item gives its owner, written as plain data.
   Every kind of content uses the same words, so there is one place that applies them and one place that checks them.

   { ac, hp, hpPerLevel, speed, init, temp, saveBonus, attack }      numbers that are added
   { fly, swim, dark, blind }                                        feet; the best one counts
   { scores: { str: 2 }, saves: ["wis"], known: ["fireball"] }       only while a character is being built
   { res, imm, vuln, ci, saveAdv }                                   lists of damage types or conditions
   { damage: [["1d6", "fire"]], magicWeapons: 1 }                    added to every weapon hit
   { traits: { packTactics: 1 }, spells: [["shield", 2]] }           engine traits; spells with uses a fight
   { abilities: [ ... ] }                                            see "How abilities are written" in the README

   In an ability, "cha" as an attack bonus means proficiency + Charisma, and as a DC 8 + proficiency + Charisma.
   Dice may end in "+cha", "+prof", "+level" or "+half" (half the level). `level: 5` on an ability holds it back until level 5. */
const Grants = (() => {
  const ABIL = ["str", "dex", "con", "int", "wis", "cha"], WORD = "str|dex|con|int|wis|cha|prof|level|half";
  const TERM = "(?:\\d*d\\d+|\\d+|" + WORD + ")", ROLL = new RegExp("^[+-]?" + TERM + "(?:[+-]" + TERM + ")+$"), HAS = new RegExp("([+-]?)\\b(" + WORD + ")\\b", "g");
  const ADD = ["ac", "hp", "hpPerLevel", "speed", "init", "temp", "saveBonus", "attack"], BEST = ["fly", "swim", "dark", "blind"], LISTS = ["res", "imm", "vuln", "ci", "saveAdv"];
  const KEYS = [...ADD, ...BEST, ...LISTS, "scores", "saves", "known", "damage", "magicWeapons", "traits", "spells", "abilities"];
  const copy = v => JSON.parse(JSON.stringify(v)), union = (a, b) => [...new Set([...(a || []), ...b])], mod = v => Math.floor((v - 10) / 2);
  /* The numbers words stand for, for one owner. */
  function numbers(s) {
    const L = s.level || 1, o = { prof: s.prof || 2, level: L, half: Math.floor(L / 2) };
    for (const k of ABIL) o[k] = mod(s.abil[k]);
    return o;
  }
  /* Swaps the words in an ability for this owner's numbers. */
  function resolve(ability, s) {
    const N = numbers(s), a = copy(ability); delete a.level;
    const walk = (o, dc) => {
      for (const k in o) {
        const v = o[k];
        if (typeof v === "string") {
          if (k === "dc" || k === "escape") { if (v in N) o[k] = 8 + N.prof + N[v]; }
          else if (k === "attack") { if (v in N) o[k] = N.prof + N[v]; }
          else if (k === "per" || k === "bonus" || k === "targets") { if (v in N) o[k] = Math.max(1, N[v]); }
          else if (!["id", "name", "text", "stat"].includes(k) && ROLL.test(v.replace(/\s/g, "").toLowerCase())) o[k] = v.replace(/\s/g, "").toLowerCase().replace(HAS, (_, sign, w) => { const n = sign === "-" ? -N[w] : N[w]; return (n < 0 ? "-" : sign ? "+" : "") + Math.abs(n); });
        } else if (v && typeof v === "object") walk(v);
      }
    };
    walk(a); return a;
  }
  const weapons = s => s.abilities.filter(a => a.weapon && a.attack != null && !a.multi && !a.item);
  const free = (s, id) => { let k = id, n = 2; while (s.abilities.some(a => a.id === k)) k = id + "-" + n++; return k; };
  function mergeTraits(t, more) {
    for (const k in more) {
      const v = more[k], w = t[k];
      if (k === "critRange") t[k] = Math.min(w || 20, v);
      else if (Array.isArray(v) && Array.isArray(w) && v.every(x => typeof x === "string") && k !== "retaliate") t[k] = union(w, v);
      else if (typeof v === "number" && typeof w === "number" && v !== 1) t[k] = Math.max(w, v);
      else t[k] = copy(v);
    }
  }
  /* Changes a finished sheet. `from` is where it comes from, used for ids. o.item marks things a "no magic" rule can take away; o.uses multiplies the uses. */
  function apply(s, g, from, o) {
    o = o || {}; g = g || {}; s.traits = s.traits || {}; s.saves = s.saves || {};
    const N = numbers(s), L = s.level || Math.max(1, Math.round(s.hp / 9)), id = from || "extra";
    s.ac += g.ac || 0; s.speed = Math.max(0, s.speed + (g.speed || 0)); s.hp = Math.max(1, s.hp + (g.hp || 0) + (g.hpPerLevel || 0) * L);
    if (g.temp) s.temp = (s.temp || 0) + g.temp;
    if (g.init) s.traits.init = (s.traits.init || 0) + g.init;
    for (const k of BEST) if (g[k]) s[k] = Math.max(s[k] || 0, g[k]);
    for (const k of ["res", "imm", "vuln", "ci"]) if (g[k]) s[k] = union(s[k], g[k]);
    if (g.saveAdv) s.traits.saveAdv = union(s.traits.saveAdv, g.saveAdv);
    if (!o.built) for (const k of g.saves || []) s.saves[k] = Math.max(s.saves[k] == null ? -99 : s.saves[k], N[k] + N.prof);
    if (g.saveBonus) for (const k of ABIL) s.saves[k] = (s.saves[k] == null ? N[k] : s.saves[k]) + g.saveBonus;
    for (const a of weapons(s)) {
      if (g.attack) a.attack += g.attack;
      if (g.damage) a.dmg = (a.dmg || []).concat(resolve({ d: g.damage }, s).d);
      if (g.magicWeapons) a.magical = true;
    }
    mergeTraits(s.traits, g.traits || {});
    const take = a => { a.id = free(s, a.id); if (o.item) a.item = 1; if (o.uses > 1 && a.use && a.use.per) a.use.per *= o.uses; s.abilities.push(a); };
    for (const a of g.abilities || []) if ((a.level || 1) <= L) take(Object.assign(resolve(a, s), { id: id + "-" + a.id }));
    const best = Math.max(N.int, N.wis, N.cha);
    for (const [n, per] of g.spells || []) for (const a of makeSpell(n, { dc: 8 + N.prof + best, atk: N.prof + best, mod: best, level: L, per: per || 1 })) take(Object.assign(a, { id: id + "-" + a.id }));
    return s;
  }
  /* The parts a character needs before its numbers are worked out. */
  function early(list, abil) { for (const g of list) for (const k in g.scores || {}) abil[k] = Math.max(1, Math.min(30, abil[k] + g.scores[k])); }
  /* A subclass gives more at higher levels: { levels: { 1: { text, grants }, 5: ... } }. */
  const upTo = (levels, L) => Object.keys(levels || {}).map(Number).filter(n => n <= L).sort((a, b) => a - b).map(n => levels[n]);

  /* The same thing in words, for lists and previews. */
  function words(g) {
    g = g || {}; const sign = n => (n < 0 ? "" : "+") + n, o = [], add = (k, t) => { if (g[k]) o.push(t); }, list = (k, t) => { if (g[k] && g[k].length) o.push(t + " " + g[k].join(", ")); };
    add("ac", sign(g.ac) + " AC"); add("hp", sign(g.hp) + " hit points"); add("hpPerLevel", sign(g.hpPerLevel) + " hit points a level"); add("temp", g.temp + " temporary hit points"); add("speed", sign(g.speed) + " feet of speed"); add("init", sign(g.init) + " initiative"); add("saveBonus", sign(g.saveBonus) + " to saves"); add("attack", sign(g.attack) + " to hit with weapons");
    add("fly", "flies " + g.fly + " feet"); add("swim", "swims " + g.swim + " feet"); add("dark", "darkvision " + g.dark + " feet"); add("blind", "blindsight " + g.blind + " feet");
    if (g.scores) o.push(Object.entries(g.scores).map(([k, v]) => sign(v) + " " + k.toUpperCase()).join(", "));
    list("saves", "proficient saves:"); list("res", "resists"); list("imm", "immune to"); list("vuln", "vulnerable to"); list("ci", "cannot be"); list("saveAdv", "advantage against being");
    if (g.damage) o.push("weapons deal +" + g.damage.map(d => d.join(" ")).join(" and ")); add("magicWeapons", "weapons count as magical");
    if (g.traits && Object.keys(g.traits).length) { const t = Describe.traits({ traits: g.traits }); o.push(t.length ? t.join(", ") : Object.keys(g.traits).join(", ")); }
    if (g.spells) o.push("casts " + g.spells.map(([n, p]) => titleCase(n) + (p > 1 ? " x" + p : "")).join(", ")); if (g.known) o.push("learns " + g.known.map(titleCase).join(", "));
    for (const a of g.abilities || []) o.push(a.name + (a.level > 1 ? ` (level ${a.level})` : ""));
    return o.join("; ");
  }
  return { ABIL, KEYS, ADD, BEST, LISTS, apply, early, resolve, upTo, words };
})();
