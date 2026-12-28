/* Changes that tip a fight. Each one is a token such as "tip:hp:50" that can be put on a creature like any buff,
   so a tested change and an applied change are the same thing. */
const Tips = (() => {
  const WEAPONS = ["bludgeoning", "piercing", "slashing"], ALL = "acid bludgeoning cold fire force lightning necrotic piercing poison psychic radiant slashing thunder".split(" ");
  const sg = n => (n > 0 ? "+" : "") + n, armed = (s, f) => { for (const a of s.abilities) if (a.weapon && a.attack != null && !a.multi) f(a); }, has = (s, o) => { s.traits = Object.assign({}, s.traits, o); };
  const DC = (s, n) => { for (const a of s.abilities) if (a.spell != null) for (const q of [a.save, a.zone && a.zone.save]) if (q) q.dc += n; };
  /* levels: what it can be set to. The sign says who it helps. */
  const LIST = {
    hp: { name: "Hit points", levels: [25, 50, 100, -25, -50], label: n => `${sg(n)}% hit points`, text: () => "More or fewer hit points", patch: (s, n) => { s.hp = Math.max(1, Math.round(s.hp * (1 + n / 100))); } },
    ac: { name: "Armour", levels: [1, 2, 3, -1, -2], label: n => `${sg(n)} armour`, text: n => `${sg(n)} AC, on top of what they wear`, patch: (s, n) => { s.ac += n; } },
    arms: { name: "Weapons and spells", levels: [1, 2, 3, -1, -2], label: n => `${sg(n)} weapons and spells`, text: n => `${sg(n)} to hit, ${sg(n)} weapon damage and ${sg(n)} to spell save DCs, on top of what they carry`,
      patch: (s, n) => { for (const a of s.abilities) if (a.attack != null && !a.multi) a.attack += n; armed(s, a => { if (a.dmg && a.dmg[0]) a.dmg[0][0] += sg(n); if (n > 0) a.magical = true; }); DC(s, n); } },
    dice: { name: "Bonus damage", levels: [1, 2], label: n => `+${n}d6 weapon damage`, text: n => `Every weapon hit deals ${n}d6 more`, patch: (s, n) => armed(s, a => { if (a.dmg && a.dmg[0]) a.dmg.push([n + "d6", a.dmg[0][1]]); }) },
    saves: { name: "Saving throws", levels: [1, 2, 3, -2], label: n => `${sg(n)} to saves`, text: n => `${sg(n)} to every saving throw`, patch: (s, n) => { s.saves = s.saves || {}; for (const k of Engine.ABIL) s.saves[k] = (s.saves[k] == null ? Engine.mod(s.abil[k]) : s.saves[k]) + n; } },
    act: { name: "Extra action", levels: [1], label: () => "Extra action", text: () => "One more whole action every turn", patch: s => has(s, { extraAct: ((s.traits || {}).extraAct || 0) + 1 }) },
    res: { name: "Resistance", levels: ["weapons", "all", ...ALL], label: k => k === "all" ? "Resists everything" : `Resists ${k}`, text: k => `Halves ${k === "all" ? "all" : k === "weapons" ? "bludgeoning, piercing and slashing" : k} damage`, patch: (s, k) => { s.res = [...new Set([...(s.res || []), ...(k === "all" ? ALL : k === "weapons" ? WEAPONS : [k])])]; } },
    ward: { name: "Refilling shield", levels: [5, 10, 20], label: n => `${n}-point shield`, text: n => `${n} temporary hit points at the start of every turn`, status: n => ({ name: "Warded", tempTurn: n }) },
    first: { name: "Initiative", levels: [5, 10], label: n => `+${n} initiative`, text: n => `+${n} to initiative, so they usually act first`, patch: (s, n) => has(s, { init: ((s.traits || {}).init || 0) + n }) },
    speed: { name: "Speed", levels: [10, 20, -10], label: n => `${sg(n)} feet of speed`, text: n => `${sg(n)} feet of movement`, patch: (s, n) => { s.speed = Math.max(5, (s.speed == null ? 30 : s.speed) + n); for (const k of ["fly", "swim"]) if (s[k]) s[k] = Math.max(5, s[k] + n); } },
    shrug: { name: "Legendary resistance", levels: [1, 3], label: n => `${n} legendary resistance${n > 1 ? "s" : ""}`, text: n => `Turns ${n > 1 ? n + " failed saves" : "one failed save"} into success`, patch: (s, n) => has(s, { legRes: ((s.traits || {}).legRes || 0) + n }) },
    magic: { name: "Magic resistance", levels: [1], label: () => "Magic resistance", text: () => "Advantage on saves against spells and magic", patch: s => has(s, { magicRes: 1 }) }
  };
  /* "tip:hp:50" as a buff, or undefined if it is not one of ours (tokens also arrive in shared links). */
  function buff(tok) {
    const [k, id, v] = String(tok).split(":"), d = k === "tip" && Object.hasOwn(LIST, id) ? LIST[id] : null, lv = d && d.levels.find(x => String(x) === v);
    return lv === undefined || lv === null ? undefined : { id: tok, name: d.label(lv), text: d.text(lv), group: "Tuning", patch: d.patch && (s => d.patch(s, lv)), status: d.status && d.status(lv) };
  }
  const fixed = ["bless", "haste", "blur", "foresight", "death-ward", "stoneskin", "item:greater-healing:2"], bad = ["bane", "poisoned", "slow", "outlined"];
  /* What to try, for the side being helped and the side being held back. */
  const HELP = ["tip:hp:25", "tip:hp:50", "tip:ac:1", "tip:ac:2", "tip:arms:1", "tip:arms:2", "tip:dice:1", "tip:saves:2", "tip:act:1", "tip:res:weapons", "tip:ward:5", "tip:first:5", "tip:magic:1", "bless", "haste", "item:greater-healing:2"], HINDER = ["tip:hp:-25", "tip:ac:-2", "tip:arms:-2", "bane", "slow"];
  /* The kind of damage a side suffers most from, out of a finished run. */
  const worst = o => Object.entries(o || {}).sort((a, b) => b[1] - a[1]).filter(x => ALL.includes(x[0])).map(x => x[0])[0];
  return { LIST, ALL, buff, HELP, HINDER, FIXED: fixed.concat(bad), worst };
})();
