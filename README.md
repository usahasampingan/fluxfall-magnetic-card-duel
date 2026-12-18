# FLUXFALL — magnetic card duel

[![make.fun](https://make.fun/badge/best-card-game-20261218-0000.svg)](https://make.fun/bounty/best-card-game-20261218-0000)
[![rank](https://make.fun/badge/best-card-game-20261218-0000/usahasampingan/fluxfall-magnetic-card-duel/rank.svg)](https://make.fun/bounty/best-card-game-20261218-0000)
[![reward](https://make.fun/badge/best-card-game-20261218-0000/usahasampingan/fluxfall-magnetic-card-duel/reward.svg)](https://make.fun/bounty/best-card-game-20261218-0000)

**36 two-faced cards (72 faces) • 12 chain reactions • 30 solver-verified
puzzles • 5 AI rivals • 4 modes Puzzle/Duel/Daily/Arena** — repel,
ring-out, flux-lock.

Every card can be played pole-**N** (red) or pole-**S** (blue), and the
two faces carry different power. Same poles **repel**: your card shoves
its neighbours one cell, chains and all, and a rival shoved off the rim
is a **RING-OUT +4**. Opposite poles **attract** into a **FLUX LOCK**
(+1 power, shield against one shove). One decision — which pole faces
up — drives the whole chain: shove, shift, induction, counter-shove.

Every card is presented like a collectible: a rarity frame (silver /
cyan foil / gold holo by tier), a large procedural emblem per family
(Coil spiral, Anchor, Lancer spear, Mirror, Surge bolt, Warden shield)
drawn on canvas, a name plate, and N/S face-power pills. Reaction
badges ride the top edge of the slot they fired on, so the chain reads
without ever covering a card name.

## Depth, counted

- **36 unique cards × 2 faces = 72 faces**, 6 families of 6 (Coil,
  Anchor, Lancer, Mirror, Surge, Warden), each family owning a signature
  reaction: Induction, Pin, Slingshot, Polarity Swap, Surge Break,
  Last Stand.
- **12 named chain reactions**, all fired by the engine and labelled on
  screen where they happen: Repel, Ring-Out, Flux Lock, Induction,
  Cascade, Pin, Slingshot, Overcharge, Deadlock, Polarity Swap,
  Surge Break, Last Stand. A Node sweep over ~5,600 seeded random
  placements triggers **12/12**.
- **30 puzzles**, each proven solvable by the BFS solver in
  `game/src/puzzle_solver_verifier.js` (**30/30**, minimal solutions
  recorded; the in-game HINT button asks that same solver).
- **5 AI rivals**, random Spark Pupil → depth-3 minimax Fluxmaster.
  Seeded AI-vs-AI calibration: each tier beats the one below it
  (win rates rise monotonically with tier).
- **4 modes**: PUZZLE (30), DUEL (5-arena campaign, field-rule twists:
  magnetic rim, north gravity, flux storm), DAILY SEED (date-seeded
  score chase), ENDLESS ARENA (rising waves, carry your score).
  Collection tracking catalogues all 36 cards.

## How to play

Click a hand card, press **F** to flip its pole (or click the selected
card again), then click a board slot. Keys: **1–4** modes, **F** flip,
**R** restart/next, **H** solver hint, **P** pass (+2 energy),
**A** next arena, **M** mute. Energy pays card costs; ring-outs and
Coil induction refund it, so a rival's shove can fuel your comeback.
Final score = banked reaction points + power still on the board.
Deterministic per `?seed=`; `?shot=cover|puzzle|duel|victory` renders
the screenshot scenes.

## Run it

No build step, no dependencies (Node 22+ for the tooling; the game is
plain canvas + ES modules and runs offline in any desktop browser).

```sh
node serve.ts                          # play at http://localhost:8080
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts   # build the dossier
```

## Source map

- `game/src/card_catalog_36.js` — 36 cards / 72 faces, 6 families, seeded RNG
- `game/src/magnetic_chain_engine.js` — pure deterministic engine, 12 reactions
- `game/src/puzzle_solver_verifier.js` — 30 puzzles + BFS solver/verifier
- `game/src/ai_rivals_5.js` — 5 AI tiers, minimax with move ordering
- `game/src/modes_puzzle_duel_daily_arena.js` — 4 modes, campaign, daily, arena
- `game/src/field_lines_renderer.js` — canvas board, field lines, reaction labels
- `game/src/main.js` — controller, input, audio, screenshot scenes
- `vendor/makefun-game.ts` — make.fun kit library (copied from the kit)
