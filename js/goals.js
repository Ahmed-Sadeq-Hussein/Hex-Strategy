/* What the party is trying to do. Each goal changes the setup a little; the engine decides who has won. */
const Goals = (() => {
  const LIST = {
    "": ["Defeat them all", "The usual: one side is left standing."],
    survive: ["Hold out", "The party wins if anyone is still standing when help arrives."],
    protect: ["Protect someone", "A villager with little training is with the party. If they fall, the party loses."],
    ritual: ["Stop a ritual", "The strongest enemy only chants. Bring it down before the ritual is finished."],
    escape: ["Get away", "Reach the right-hand edge. The party wins if at least half of it gets out alive."]
  };
  const TIMED = { survive: 1, ritual: 1 };
  function vip(level) { return { id: "vip", name: "Villager", kind: "monster", role: "vip", size: "medium", type: "humanoid", ac: 12, hp: 8 + 5 * level, speed: 30, abil: { str: 10, dex: 12, con: 10, int: 10, wis: 10, cha: 12 }, saves: {}, prof: 2, res: [], imm: [], vuln: [], ci: [], dark: 0, blind: 0, traits: {}, pools: {}, notes: [], abilities: [{ id: "club", name: "Club", cost: "action", attack: 2, weapon: true, melee: true, range: 5, dmg: [["1d4", "bludgeoning"]] }] }; }
  /* Returns a changed copy of an engine setup. */
  function apply(raw, k, n) {
    if (!LIST[k] || !k || !raw.sides[0].length || !raw.sides[1].length) return raw;
    const o = Object.assign({}, raw, { sides: raw.sides.map(s => s.slice()), start: (raw.start || [[], []]).map(s => s.slice()), goal: { k, n: TIMED[k] ? n : 999 } });
    if (TIMED[k]) o.maxRounds = Math.max(o.maxRounds || 25, n);
    if (k === "protect") { const L = o.sides[0].map(s => s.level || Math.max(1, Math.round(s.cr || 1))); o.sides[0].push(vip(Math.round(L.reduce((a, b) => a + b, 0) / L.length))); o.start[0][o.sides[0].length - 1] = []; }
    if (k === "ritual") { const s = o.sides[1], i = s.reduce((b, x, j) => (x.cr || x.level || 0) > (s[b].cr || s[b].level || 0) ? j : b, 0); s[i] = Object.assign({}, s[i], { role: "ritual", id: s[i].id + "+ritual", name: s[i].name + " (chanting)" }); }
    return o;
  }
  return { LIST, TIMED, apply, text: (k, n) => !k ? "" : LIST[k][0] + (TIMED[k] ? ` (${n} rounds)` : "") + ". " + LIST[k][1] };
})();
