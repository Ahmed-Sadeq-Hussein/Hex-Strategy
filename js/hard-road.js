/* The hard campaign: one fight for every level, as [name, level, enemies, map]. Each was made tougher until test parties of five
   with sensible gear, played by the computer, won about four in five. */
const HARD_ROAD = [
  ["Goblin ambush, with friends", 1, [["goblin", 1, ["v-elite", "ph-second"]], ["goblin", 9]], "forest"],
  ["The crypt keeps filling", 2, [["wight", 1, ["v-brute"]], ["skeleton", 5], ["zombie", 3]], "dungeon"],
  ["The goblin king's guard", 3, [["own-goblin-king", 1, ["ph-second"]], ["own-goblin-shieldbiter", 5], ["goblin", 5]], "cave"],
  ["All hands on deck", 4, [["own-pirate-captain", 1, ["v-swift"]], ["own-pirate-harpooner", 3], ["own-pirate-cutthroat", 5]], "ship"],
  ["The troll family", 5, [["troll", 1, ["v-elite", "ph-second", "v-brute"]], ["troll", 3]], "cave"],
  ["Hill giants on the march", 6, [["hill-giant", 1, ["v-elite", "ph-second"]], ["hill-giant", 5]], "field"],
  ["Medusa's collection", 7, [["medusa", 1, ["v-elite", "ph-rage"]], ["gargoyle", 6]], "dungeon"],
  ["Every grave is open", 8, [["own-grave-knight", 1, ["v-elite", "ph-second", "v-swift"]], ["own-bone-drummer", 2], ["skeleton", 9]], "dungeon"],
  ["The vampire's whole court", 9, [["vampire-vampire-form", 1, ["v-elite", "ph-rage"]], ["vampire-spawn", 6]], "dungeon"],
  ["Four wizards, one grudge", 10, [["own-twice-born-wizard", 1, ["v-elite", "ph-second", "v-swift"]], ["own-wizard-s-echo", 7]], "vault"],
  ["The ghost ship boards you", 11, [["own-ghost-ship-captain", 2, ["v-elite", "ph-second"]], ["own-drowned-sailor", 6]], "storm"],
  ["The Kingpin is expecting you", 12, [["own-many-eyed-kingpin", 1, ["v-elite", "ph-second"]], ["own-kingpin-s-enforcer", 5], ["own-watching-eyelet", 9]], "den"],
  ["The dracolich's honour guard", 13, [["own-adult-dracolich", 1, ["v-elite", "ph-second"]], ["wight", 9]], "graves"],
  ["Balor at the gate", 14, [["balor", 1, ["v-elite", "ph-second", "v-brute"]], ["hell-hound", 8]], "lava"],
  ["The lich has guests", 15, [["lich", 1, ["v-elite", "ph-second"]], ["wraith", 9]], "dungeon"],
  ["The red dragon's brood", 16, [["adult-red-dragon", 1, ["v-brute"]], ["young-red-dragon", 2]], "lava"],
  ["The fire giants' war", 17, [["fire-giant", 8, ["v-elite"]], ["hell-hound", 4]], "lava"],
  ["The kraken and its court", 18, [["kraken", 1, ["v-brute"]], ["giant-shark", 5]], "storm"],
  ["The Tarrasque wakes up angry", 19, [["tarrasque", 1, ["ph-rage"]]], "field"],
  ["The Unwritten King, rewritten", 20, [["own-unwritten-king", 1, ["v-elite", "ph-second"]], ["wraith", 5]], "throne"]
];
