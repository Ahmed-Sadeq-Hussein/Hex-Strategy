# Hex Strategy

[![Tests](https://github.com/Ahmed-Sadeq-Hussein/Hex-Strategy/actions/workflows/tests.yml/badge.svg)](https://github.com/Ahmed-Sadeq-Hussein/Hex-Strategy/actions/workflows/tests.yml)

Set up a fight for a fifth edition game, play it hundreds of times on a real grid, and see how dangerous it is and why.

**Try it:** https://dramatizer.dev/Hex-Strategy/ or go straight to [a fight](https://dramatizer.dev/Hex-Strategy/#watch).

**To open it on your own computer:** double-click `index.html`. There is nothing to install.

## What it does

- **Fight:** pick a party, enemies and a map. You get a danger score, win rate, grades for each creature, a fight you can watch move by move, and the same fight again without area attacks, buffs, control, healing or limited-use abilities.
- **Sandbox:** any creatures or characters against any others. Drag buffs, curses and items onto them, move them on the map, switch house rules on, then watch one fight or run hundreds. Setups can be saved or shared as a link.
- **Portraits and pictures:** all 1,151 creatures and every character have a portrait on the map and in lists. There are 365 original drawings, made in code from shared shapes, so ten dragons are one design in different colours and horns, and all goblins share a face. A character's face comes from the race and the outfit from the class, which gives 108 looks. You can give a creature or character you made your own picture, which stays in your browser.
- **Pixel art:** a switch in the header swaps portraits for full-body pixel sprites, which move while a fight plays. They cover the 12 classes in every race and all 1,151 creatures. Creatures of one kind share a sprite, and families share a body: horses, birds, dragons and so on.
- **Pixel spell effects:** with pixel art on, spells, shots and blows are animated by what they are: fireballs burst outwards, lightning jumps, clouds drift and fire walls burn. Lasting areas move too. Walls of stone, force, fire, thorns and ice stand up from the ground, webs, charms and stone cling to whoever they catch, and 33 emblems mark other spells. If your device asks for less motion, they are left out.
- **Challenge:** a small game. You get credits and a random enemy, buy creatures, characters, buffs, feats and gear, then fight it yourself or let the computer play your side. Prices were learned from tens of thousands of simulated battles. Every challenge has a link.
- **Online 1v1:** two people play each other directly, browser to browser, with no server. Agree on points, buy teams in secret, then watch the computer play both or each play your own team. Lag and dropouts pause the match instead of ending it, and new codes pick it up where it stopped.
- **Best parties:** for each of the 53 ready-made fights, a search over 103 of the 104 subclasses looked for the strongest party of four different classes. The Fight page loads it, shows how it compares with the ready-made one, and tells you if you beat it.
- **Fight summary:** after each replay or hand-played fight, a damage chart per character and creature, with healing, turns lost to crowd control, critical hits and kills.
- **Campaign:** up to five characters from level 1 to the last boss. Fights pay points for weapons, armour, gear, weapon upgrades and feats, and beating a fight above your level gives everybody a level. The **hard campaign** is twenty tougher fights in a row, each at exactly your level.
- **Adventuring day:** up to eight fights in a row. Hit points, slots, potions and deaths carry over, with rests and loot in between.
- **Encounter builder:** ask for a kind of enemy and a danger level, and it tests combinations against your party.
- **Play it yourself:** run either side by hand against the computer, with undo.
- **Compare:** keep one result, change something, and see whether the difference is more than luck.
- **Tip the scales:** after a run, test what would make the fight easier or harder (hit points, armour, weapons, resistances, extra actions, buffs, numbers), aim for a win rate, and put the change in the fight. The guide lists how much 30 such changes usually matter, measured on 17 near-even fights.
- **Why?** Every choice in a replay can show the options the creature weighed up.
- **Goals:** hold out, protect someone, stop a ritual or escape.
- **Boss phases and lairs:** five of each, to add to any creature.
- **DM sheet:** a printable summary with tactics, hit point boxes and tested ways to make the fight easier or harder.
- **House rules:** flanking, no magic, no summons, no healing, no legendary powers, no opportunity attacks, morale, brutal criticals, quick potions, sudden death, and weapon masteries from the 2024 free rules.
- **Battle plans:** choose how each side thinks, from Basic to Think ahead, or test which plan works best for a fight.
- **Maps:** 23, from a tavern to four of 100 by 100 squares, three of them with doors, plus random ones and your own drawings.
- **Examples:** 53 ready-made fights, from cellar rats to a tarrasque.
- **Creatures:** 1,151 stat blocks: 1,018 from three free rule sets (330 from SRD 5.1, 328 from SRD 5.2.1, 360 from Black Flag) and 133 originals, with a "Campaign classics" list. Many creatures appear in more than one set, with different numbers. Some famous creatures are not in the free rules, so they are not included. Copy and edit them, or add abilities with a form.
- **Lasting areas and auras:** webs, fog, spikes, walls of fire, drifting clouds and auras stay on the map and are drawn in the replay.
- **Water:** shallow water slows everyone. Deep water halves movement for anyone who cannot swim or fly and makes swinging weapons harder (stabbing is fine). Swimmers use their real swimming speeds, resist fire in deep water, and some cannot leave it. Drowning and depth are not simulated.
- **Story fights:** a crime lord's den, a vault heist with five endings, and a god-king's last stand. The characters and places are original.
- **Weapons and armour:** 49 weapons and 13 suits, including everything in the free rules, crossbows, pistols, muskets and four original guns. Switch them on any page. Poisons, special ammunition and step-by-step weapon upgrades can be bought, and arrows, bolts, bullets and thrown weapons each have their own animation.
- **Items and kits:** 211 items, 16 ready-made kits and a kit builder. Attunement and item slots are enforced.
- **Starting kits, shields and fighting styles:** each class has at least three starting kits to choose from. A shield is its own choice: it adds 2 to AC, needs a free hand, and rules out two-handed weapons and grappling. Fighters, paladins and rangers pick from six fighting styles.
- **Variants:** 11 ways to change any creature, such as Elite, Minion or Fiery.
- **Create a character:** 14 races, 12 classes with 8 to 10 subclasses each, 10 backgrounds, 100 feats including 15 racial ones, levels 1 to 20.
- **Library:** import, export and back up everything you can make: creatures, characters, features, feats, races, backgrounds, subclasses, items, kits, maps and fights. It reads its own files, stat block text, a single pasted ability, fillable PDF character sheets, Foundry characters and open 5e API creatures. Everything is checked and test-fought before it is added.
- **Reactions:** turn a hit aside, soften it, strike back, step in for an ally, punish a spell and more. When you play by hand, the fight stops and asks which reaction to take. You and the computer can both ready an attack.

Everything stays in your browser. Nothing is uploaded.

## Making your own content

Every file has the same shape, and a pack holds several:

```json
{ "format": "hex-strategy", "version": 1, "kind": "feature",
  "data": { "name": "Frost Breath", "text": "Breathes frost in a cone.",
    "grants": { "res": ["cold"], "abilities": [
      { "id": "breath", "name": "Frost Breath", "cost": "action", "range": 0, "use": { "recharge": 5 },
        "save": { "stat": "con", "dc": "con", "half": true }, "dmg": [["3d6+level", "cold"]],
        "area": { "shape": "cone", "size": 15, "self": 1 } } ] } } }
```

`kind` is one of creature, character, feature, feat, race, background, subclass, item, kit, map, fight or pack. The Library page has a working example of each. `js/grants.js` lists every word `grants` understands.

## The danger score

The average over all fights of: 45 for a loss, 20 if anyone in the party falls, 10 more if anyone dies, and up to 25 for damage taken compared with the party's hit points. The weights are this project's choice, not an official rule.

## How abilities are written

Plain data, so new ones need no new code:

```json
{ "id": "frost-breath", "name": "Frost Breath", "cost": "action", "use": { "recharge": 5 },
  "save": { "stat": "con", "dc": 13, "half": true }, "area": { "shape": "cone", "size": 15, "self": 1 },
  "dmg": [["4d6", "cold"]] }
```

A `summon` lists the creatures it can call in, as `{ "pick": [["wolf", 8], ["dire-wolf", 2]] }`. A `zone` leaves an area behind (`left` rounds, `dmg`, `status`, `difficult`, `obscure`, `noCast`, `step`), or an aura with `follow` and `radius`. A `status` adds conditions or bonuses, `side: "ally"` makes it help friends, and `conc` makes it need concentration.

## How creatures think

Each creature scores every move it could make this turn and takes the best. A battle plan (`PLANS` in `js/engine.js`) adjusts those scores: who to gang up on, how far to stay back, when to fall back. Creatures with Intelligence 4 or lower ignore plans.

**Think ahead** takes the best few moves, saves the whole fight, plays each move out for a full round with the same dice, and restores the fight. It changes its mind only when another move wins by more than luck explains. Fights stay repeatable: the same seed gives the same fight.

## Files

| File | Job |
|---|---|
| `js/engine.js` | Rules, grid, and how creatures choose what to do |
| `rust/` | The same engine in Rust, and the check that both play identical fights |
| `js/rust-bridge.js`, `js/rust-engine.js` | Hands a fight to the Rust engine and reads the result; the compiled engine, built on GitHub |
| `js/score.js` | Runs fights in background workers, in Rust where it can, and scores them |
| `js/swim.js` | Swimming speeds, from the same free rules |
| `js/spells.js`, `js/classes.js`, `js/maps.js` | Spells, characters and maps |
| `js/monsters.js`, `js/monsters-more.js` | Creatures, written by `tools/fetch_srd.py` and `tools/fetch_more.py` |
| `js/feats.js`, `js/reactions.js` | Feats and who they suit; reactions for creatures whose text the importer could not read |
| `js/subclasses.js`, `js/extras.js` | Extra subclasses; starting buffs, items and summoned creatures |
| `js/content.js`, `js/library.js` | The registry of everything a user can make: checks, import, export and backup; the Library page |
| `js/grants.js` | What a feature, feat, race, background, subclass or item gives, as plain data |
| `js/arms.js` | Choosing weapons, armour and shields |
| `js/monsters-own.js`, `js/items.js`, `js/kits.js` | Original creatures; items and ready-made kits; the gear popup and Kits page |
| `js/mapmaker.js`, `js/sandbox.js` | Random and large maps; the picker, and the starting-position board |
| `js/importer.js`, `js/sheet-files.js`, `js/specials.js` | Reads sheets, PDFs and Foundry files; hand fixes for odd creatures |
| `js/day.js`, `js/treasure.js`, `js/builder.js` | Adventuring days, loot, and the encounter builder |
| `js/play.js`, `js/goals.js`, `js/compare.js`, `js/dm-sheet.js` | Playing by hand, fight goals, comparing setups, the DM sheet |
| `js/basket.js` | The shop that Challenge and Online 1v1 share |
| `js/link.js`, `js/match.js`, `js/duel.js` | Online 1v1: the connection, the rules of a match, and the page |
| `js/sprites.js` | Pixel sprites: the painter, the creature bodies, and characters built from a race and a class |
| `js/sprites-more.js` | More sprites: giants, undead, pirates, sea creatures, mimics and great beasts |
| `js/effects.js` | Pixel effects: how each kind of spell, shot, blow and lasting area is painted |
| `js/canvases.js` | Keeps painted pictures where a graphics restart cannot wipe them |
| `js/draw.js`, `js/portraits.js`, `js/art.js` | The shapes portraits are drawn from; which portrait each creature gets; showing them, and your own pictures |
| `js/app.js`, `js/results.js`, `js/replay.js` | The screens |

[ENGINEERING.md](ENGINEERING.md) explains the seeded fights, the look-ahead AI and how the engine got faster.

Run the tests with `python -X utf8 tests/run.py` (needs Python, and Edge or Chrome). GitHub runs them on every push.

Three of the parts (`usage0` to `usage2`) give the computer every distinct ability in the game, one at a time, and fail if it never chooses one. Two more check that every feat and item changes how fights go.

## What is simplified

- Legendary actions follow the turn order, costs and once-a-round limits. A few unusual ones, such as Elemental Roar, Psychic Drain and Command, are left out. Legendary resistance is saved for serious effects.
- Druids change shape, but shape-changing monsters are left out, and Polymorph has a short list of beasts. Dispel Magic only ends spells that need concentration. Shove and Grapple use a Strength save instead of an opposed check. Nobody surrenders. Only weapon attacks can be readied. Flyers can be reached in melee.
- Charmed creatures avoid attacking their charmer but do not otherwise help it, unless they are under its full control.
- Swallowed creatures escape by struggling, not by cutting their way out.
- Turning to stone always takes two failed saves, even when the first is missed by 5 or more.
- Regenerating creatures die at 0 hit points. Subclasses start at level 1.
- Imps, duergar and other creatures that turn themselves invisible use the Invisibility spell's rules. Blood Frenzy, damage absorption and healing touches are simulated.
- Each creature's sheet lists its own abilities that are not simulated.
- The free rules include one subclass per class. The other seven to nine in each class, and six of the ten backgrounds, are originals written for this project. So are 101 creatures, and some items, all marked. The feats work like the ones players know, but every description here is written from scratch.
- Walls of fire and blades do not block movement or sight. Wall of Stone, Wall of Force and doors do. Moonbeam stays where it was cast.
- Loot odds, boss phases and lairs were written for this project.
- Characters read from a file keep their numbers, but use this app's version of their class.

## Publishing

The live copy is hosted on Cloudflare. To host your own on GitHub Pages, set Settings > Pages > Source to GitHub Actions, then run `.github/workflows/pages.yml` by hand from the Actions tab.

Use the scores to compare fights, not as a promise about your table.

## Credits

This work includes material taken from the System Reference Document 5.1 (“SRD 5.1”) by Wizards of the Coast LLC and available at https://dnd.wizards.com/resources/systems-reference-document. The SRD 5.1 is licensed under the Creative Commons Attribution 4.0 International License available at https://creativecommons.org/licenses/by/4.0/legalcode.

This work includes material from the System Reference Document 5.2.1 (“SRD 5.2.1”) by Wizards of the Coast LLC, available at https://www.dndbeyond.com/srd. The SRD 5.2.1 is licensed under the Creative Commons Attribution 4.0 International License, available at https://creativecommons.org/licenses/by/4.0/legalcode.

This work includes material taken from the Black Flag Reference Document 0.2 (“BFRD 0.2”) by Kobold Press and available at https://koboldpress.com/Black-Flag-Roleplaying. The BFRD 0.2 is licensed under the Creative Commons Attribution 4.0 International License available at https://creativecommons.org/licenses/by/4.0/legalcode. Black Flag Roleplaying Reference Document v0.2, © Open Design LLC d/b/a Kobold Press

The portraits, pixel sprites and spell effects are original drawings, made in code for this project.

Changes made: the text was turned into data for simulation, simplified in places and corrected where noted in the guide. Everything marked Original was written for this app.

Creature data was collected through https://www.dnd5eapi.co and https://open5e.com.

An independent project, compatible with fifth edition.
