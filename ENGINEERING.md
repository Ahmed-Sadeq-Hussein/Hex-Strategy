# How Hex Strategy works inside

Hex Strategy answers one question: how dangerous is this fight? It plays the fight hundreds of times and counts what happens. This page explains the three parts that took the most thought. It is plain JavaScript with no framework and no server. A Rust version of the engine, compiled to WebAssembly, plays most fights.

## 1. The same seed always gives the same fight

Every fight gets its own random number generator, started from a seed. Nothing in the engine calls `Math.random()`. Fight 217 of a setup is therefore the same fight every time, and several features follow from that:

- **Replays cost nothing to store.** The results keep a seed. When you press Watch, the engine runs that one fight again with logging on.
- **Fights can be split across workers.** Each worker gets a range of seeds, so the split does not change the answer.
- **Rewrites can be checked.** While tuning the engine, 660 fights were compared event by event before and after. Any difference meant a bug.
- **Playing by hand needs no save files.** See below.

### Playing by hand

The engine is ordinary code that runs a fight from start to finish. It has no pause. Rather than rewrite it as a state machine, playing by hand works by running the fight again:

1. The page keeps a list of the player's decisions, such as "move here" or "cast this there".
2. The engine runs from the seed and follows the list.
3. When the list runs out on the player's turn, it throws a special object that describes the legal choices. The fight function catches it and returns it.
4. The page shows the choices, adds the next decision to the list, and runs the fight again.

A fight takes milliseconds, so this is not noticeable. Undo removes the last decision from the list. The tests play random games and check that what has already happened never changes.

## 2. Thinking ahead

Most creatures score each move they could make and take the best. The score is roughly "hit points gained for my side": expected damage, turns denied, healing, protection, minus risks and resources. It is quick, but blind to consequences.

**Think ahead** adds a search on top:

1. Take the few best-scoring moves. Moves that score far below the best are dropped.
2. Save the whole fight: every creature, every lasting area, doors and the random number generator.
3. For each move, play it out with everyone using the quick tactics, for about a round.
4. Judge the position by comparing both sides' remaining strength and toughness.
5. Restore the fight and repeat with different dice.

Two details matter more than the search depth:

- **Every move is tried with the same dice.** Otherwise a good roll looks like a good move. The random numbers in each trial depend on the trial, not on the move, so luck mostly cancels out.
- **The quick choice wins ties.** Another move must beat it by more than its own variation explains, after extra trials. Without that rule the search would keep chasing noise.

With identical teams on both sides, Think ahead won about 61% of fights against the normal tactics. It costs roughly half a second a fight, so the normal tactics stay the default.

## 3. Making it faster

I planned to move only movement and line of sight to Rust. Measuring first changed that. They looked like the obvious parts to rewrite, but took only 15 to 25% of the time, so making them free would have sped fights up by about 1.3 times at most. The larger cost was choosing where to stand, because creatures scored the same squares again and again. Together with movement and sight, that was half to nearly three quarters of the time, depending on the fight.

So the first fix was to stop repeating work, in JavaScript:

- What can be seen from a square is worked out once and kept.
- The risk of standing on a square is kept for the length of one decision, and worked out only for squares that matter.
- Targets that cannot be reached even at a run are skipped before any scoring.

With the same rules, fights became 1.4 to 1.9 times faster, and the 660-fight comparison showed no change in any result.

Later the whole engine was ported to Rust, one group of rules at a time. The JavaScript engine stayed as the reference: on every change to the port, GitHub plays 16,200 random fights in both and compares every event and every number on the results page. That caught faults no ordinary test would, such as credit for a knock-down going to the wrong creature in 8 fights.

Whole runs in the app became 5 to 8 times faster on my laptop. The Rust engine refuses anything it does not cover yet, such as doors and deep water, and JavaScript plays those fights instead. It also takes over if WebAssembly cannot start.

## 4. Searching for a fight

The encounter builder looks for enemies that reach a danger you choose. Danger is noisy and slow to measure, so it spends its fights unevenly: 16 fights for each rough candidate, then 100 for the few that come closest. Between rounds it adds creatures to fights that were too easy and removes them from fights that were too hard.

The comparison tool faces the same noise. It shows the difference between two setups with a margin of error, and says "no clear difference" when luck could explain it. In the tests, two runs of the same fight are compared 20 times to check that this rarely raises a false alarm.

## 5. Checking that the AI can use what it is given

A creature that never picks an ability looks the same as one that has none, so this kind of fault stays hidden. One test part hands the computer each of about 2,000 distinct abilities on its own, against ten kinds of enemy, and fails if it never uses one.

Writing it exposed real faults. Charms did nothing. A feat for archers had no effect. While fixing charms, I found that "save each turn to end it" always failed, so paralysis and fear ran for their full duration. None of the older tests checked that such a save could succeed.

## 6. Something the tests did not catch

Adventuring days carry wounds and spell slots from fight to fight. All the tests passed, but the numbers looked odd: a party told to save its spells still arrived at the last fight with almost none. The rule put a small fixed price on each slot, which a decent target always outweighed.

The new rule makes slots expensive while the party is healthy and cheap once it is hurt. In four sample days, the share of days finished went from 25% to 53% at level 3, and from 42% to 86% at level 5.

## 7. One registry for everything users can make

At first each kind of content had its own way in. Creatures could be pasted, kits had a form, and a new race meant editing code. Now there is one registry, `js/content.js`, and one file format.

**To add a kind of content,** call `add(kind, { ... })` in `js/content.js` with a name, the key it is saved under, `check`, and `on` and `off` to put it into the live lists and take it out. Importing, exporting, backups, the Library page and most of the tests loop over the registry, so they need no changes.

**To add an effect,** add a word to `js/grants.js`. Features, feats, races, backgrounds, subclasses and items all use it, so the new word works in all six.

**To add a page,** write a file with a `page(main, app)` function and add one line to `PAGES` in `js/app.js`. `app` is the only way pages reach each other. New files go in `index.html`, and in `tests/index.html` if a test needs them. A test fails if a file is never loaded.

Imported files are treated as untrusted data:

1. They are parsed as JSON or text and never run as code.
2. Sizes and nesting are limited, and characters that could become markup are removed.
3. Every field the engine depends on is checked, with a message that names the mistake. The checks accept all 1,151 built-in creatures and every subclass, which is how their limits were set.
4. Whatever passes has to be shown and fight six short fights. If that throws an error, it is refused.
5. Nothing is saved until the user has seen the result. A clash of names adds a copy unless they choose to replace, and references inside the file follow the new name.

The built-in classes, feats and items are still written as JavaScript functions. Moving them to the data format would touch most of the rules for no gain to players, so only new content uses it.

## 8. Two browsers, one fight

Online 1v1 has no server, so nobody can say who is right. Three things make that work.

- **Only decisions are sent.** The same seed and the same decisions give the same fight, so a move is a few words, and both browsers work out the rest.
- **Teams are sealed first.** Each browser sends a SHA-256 of its team and a random number, and only then the team itself. The dice are seeded from both random numbers, so neither player can choose them. Each browser also checks what the other's team costs.
- **Every message is numbered and repeated until it is confirmed.** The numbers are saved with the match, so they carry on over a new connection or a reopened page. With each decision goes a fingerprint of the fight so far. If they differ, the list of decisions is sent whole and the fight is worked out again.

`js/link.js` knows nothing about fights and `js/match.js` knows nothing about networks. The tests join two matches with a line that loses, repeats and reorders a third of all messages. `tests/two.html` opens the app twice to try the real connection.

It is not proof against cheating: a player who changes the app can see the dice before deciding. A ranked ladder would need a server.

## Tests

`python -X utf8 tests/run.py` runs the parts in headless Edge, three at a time. They check dice odds against the exact probabilities, creature numbers, class features, every map, house rules, goals, doors, days, imports, reactions, feats and random hand-played games.

## Limits

- The danger score's weights are my choice. It compares fights and does not predict a real table.
- The AI sees everyone's hit points, which real players cannot.
- PDF import was tested with files made for the tests, not with exports from other programs.
