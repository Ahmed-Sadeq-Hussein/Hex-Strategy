/* Loot that suits a party's level, and who can use it. The odds are this project's own, not an official table. */
const Treasure = (() => {
  const TIERS = [[4, [["Common", 6], ["Uncommon", 4]]], [10, [["Uncommon", 6], ["Rare", 3], ["Common", 2]]], [16, [["Rare", 6], ["Very rare", 3], ["Uncommon", 3]]], [20, [["Very rare", 5], ["Legendary", 3], ["Rare", 4]]]];
  const use = i => i.slot === "potion" || i.slot === "gear";
  /* party: [{ sheet, buffs }]. Returns [{ who, id, n }], one lasting item (more after a hard fight) and a few supplies. */
  function roll(party, level, hard, seed) {
    const R = Engine.rng(seed * 7717 + 3), odds = TIERS.find(t => level <= t[0])[1], out = [], given = party.map(() => []);
    const pick = f => { let t = odds.reduce((a, o) => a + o[1], 0) * R(), rar = odds[0][0]; for (const [r, w] of odds) { if ((t -= w) <= 0) { rar = r; break; } } const ok = Items.LIST.filter(i => !i.mine && f(i) && i.rarity === rar), l = ok.length ? ok : Items.LIST.filter(i => !i.mine && f(i) && odds.some(o => o[0] === i.rarity)); return l[Math.floor(R() * l.length)]; };
    const fits = (k, id) => { const p = party[k]; return !Extras.dress(p.sheet, p.buffs.concat(given[k], "item:" + id + ":1")).unused.some(u => u[0] === id); };
    const hand = (id, n) => { const who = party.map((_, k) => k).filter(k => fits(k, id)).sort((a, b) => given[a].length - given[b].length || R() - 0.5)[0]; if (who === undefined) return false; given[who].push(`item:${id}:${n}`); out.push({ who, id, n }); return true; };
    for (let k = 0, got = 0; k < 40 && got < (hard ? 2 : 1); k++) { const i = pick(x => !use(x)); if (i && !out.some(o => o.id === i.id) && hand(i.id, 1)) got++; }
    for (let k = 0, got = 0; k < 20 && got < 2; k++) { const i = k ? pick(use) : Items.get(level >= 5 ? "greater-healing" : "healing"); if (i && !out.some(o => o.id === i.id) && hand(i.id, i.slot === "potion" && k === 0 ? 2 : 1)) got++; }
    return out;
  }
  return { roll };
})();
