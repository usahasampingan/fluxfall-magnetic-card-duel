// FLUXFALL puzzles: 30 seeded set-pieces, each proven solvable by the BFS
// solver in this module (the Node sweep re-proves 30/30 and records the
// minimal solution length of every puzzle). Puzzles are constructed from
// rim/chain/lock templates with seeded card choices, so the geometry
// guarantees a solution exists and the solver verifies it independently —
// the in-game HINT button literally asks this solver for its first move.
//
// Target kinds: ring out N rivals, bank N points, make N flux locks, or
// fire a named reaction — within maxMoves placements.

import { CARDS_36, makeRng } from './card_catalog_36.js';
import {
  applyPlacement, boardKey, legalMoves, makeCell, neighboursOf, newState, xySlot,
} from './magnetic_chain_engine.js';

export function puzzleState(puzzle) {
  const state = newState();
  state.energy = [puzzle.energy, 0];
  for (const s of puzzle.setup) {
    const cell = makeCell(s.card, s.owner, s.pole);
    if (s.locked) cell.locked = true;
    if (s.wardUsed) cell.wardUsed = true;
    state.board[s.slot] = cell;
  }
  return state;
}

export function goalMet(puzzle, state, eventSeen) {
  const t = puzzle.target;
  if (t.ringOuts && state.ringOuts[0] < t.ringOuts) return false;
  if (t.score && state.scores[0] < t.score) return false;
  if (t.locks && state.locksMade[0] < t.locks) return false;
  if (t.event && !(eventSeen && eventSeen.has(t.event))) return false;
  return true;
}

// Breadth-first search over placements: returns the shortest solution.
// Candidate slots are pruned to empty cells touching the action (a card
// played in empty space can never ring out, lock or cascade), which keeps
// depth-3 searches at a few thousand nodes instead of a hundred thousand.
export function solvePuzzle(puzzle) {
  const start = puzzleState(puzzle);
  if (goalMet(puzzle, start, new Set())) return { solvable: true, minMoves: 0, solution: [] };
  const queue = [{ state: start, hand: puzzle.hand.slice(), path: [], seen: new Set() }];
  const visited = new Set([boardKey(start, puzzle.hand) + '|0']);
  while (queue.length > 0) {
    const node = queue.shift();
    if (node.path.length >= puzzle.maxMoves) continue;
    const touching = new Set();
    for (let slot = 0; slot < 12; slot++) {
      if (!node.state.board[slot]) continue;
      for (const { slot: n } of neighboursOf(slot)) {
        if (!node.state.board[n]) touching.add(n);
      }
    }
    const tried = new Set();
    for (const move of legalMoves(node.state, 0, node.hand)) {
      if (touching.size > 0 && !touching.has(move.slot)) continue;
      const dedupe = `${move.card}@${move.slot}${move.pole}`;
      if (tried.has(dedupe)) continue;
      tried.add(dedupe);
      const result = applyPlacement(node.state, 0, move);
      if (!result.ok) continue;
      const seen = new Set(node.seen);
      for (const e of result.events) seen.add(e.type);
      const hand = node.hand.slice();
      hand.splice(move.handIndex, 1);
      const path = node.path.concat([move]);
      if (goalMet(puzzle, result.state, seen)) {
        return { solvable: true, minMoves: path.length, solution: path };
      }
      const key = boardKey(result.state, hand) + '|' + result.state.scores[0] + '|' + [...seen].sort().join('');
      if (!visited.has(key)) {
        visited.add(key);
        queue.push({ state: result.state, hand, path, seen });
      }
    }
  }
  return { solvable: false, minMoves: -1, solution: [] };
}

// --- Puzzle construction ----------------------------------------------------
// Rim setup: a rival card on the rim with an empty cell inside it. Playing
// the same pole in that inner cell repels the rival straight off the board.
function rim(side, lane) {
  if (side === 'R') return { enemy: xySlot(3, lane), inner: xySlot(2, lane), dir: 'right' };
  if (side === 'L') return { enemy: xySlot(0, lane), inner: xySlot(1, lane), dir: 'left' };
  if (side === 'T') return { enemy: xySlot(lane, 0), inner: xySlot(lane, 1), dir: 'up' };
  return { enemy: xySlot(lane, 2), inner: xySlot(lane, 1), dir: 'down' };
}

const ENEMY_POOL = CARDS_36.filter((c) => c.family !== 'anchor' && c.family !== 'warden').map((c) => c.id);
const HAND_POOL = CARDS_36.filter((c) => c.family !== 'mirror').map((c) => c.id);

function pick(rng, pool, exclude) {
  let id = pool[Math.floor(rng() * pool.length)];
  let guard = 0;
  while (exclude && exclude.includes(id) && guard++ < 50) {
    id = pool[Math.floor(rng() * pool.length)];
  }
  return id;
}

function handOf(rng, mainIds) {
  const hand = mainIds.slice();
  while (hand.length < 3) hand.push(pick(rng, HAND_POOL, hand));
  return hand;
}

function rimPuzzle(rng, sides, extra) {
  const setup = [];
  const poles = [];
  for (const [side, lane] of sides) {
    const pole = rng() < 0.5 ? 'N' : 'S';
    poles.push(pole);
    setup.push({ card: pick(rng, ENEMY_POOL), owner: 1, pole, slot: rim(side, lane).enemy });
  }
  return { setup, poles, ...(extra || {}) };
}

const SPECS = [
  // 1-8: one-move lessons, one mechanic each.
  { name: 'First Repel', hint: 'Play the same pole inside the rim card to shove it off.', build(rng) {
    const p = rimPuzzle(rng, [['R', 1]]);
    return { ...p, hand: handOf(rng, [pick(rng, HAND_POOL)]), target: { ringOuts: 1 }, maxMoves: 1 };
  } },
  { name: 'Left Edge', hint: 'Same poles repel — direction is everything.', build(rng) {
    const p = rimPuzzle(rng, [['L', 0]]);
    return { ...p, hand: handOf(rng, [pick(rng, HAND_POOL)]), target: { ringOuts: 1 }, maxMoves: 1 };
  } },
  { name: 'Top Rim', hint: 'Shove upward: the rim is only one cell away.', build(rng) {
    const p = rimPuzzle(rng, [['T', 2]]);
    return { ...p, hand: handOf(rng, [pick(rng, HAND_POOL)]), target: { ringOuts: 1 }, maxMoves: 1 };
  } },
  { name: 'Bottom Rim', hint: 'Flip with F until your pole matches the rim card.', build(rng) {
    const p = rimPuzzle(rng, [['B', 1]]);
    return { ...p, hand: handOf(rng, [pick(rng, HAND_POOL)]), target: { ringOuts: 1 }, maxMoves: 1 };
  } },
  { name: 'Two Poles, One Play', hint: 'Repel on one side, flux-lock on the other: 4 + 1 points.', build(rng) {
    const setup = [
      { card: pick(rng, ENEMY_POOL), owner: 1, pole: 'N', slot: xySlot(3, 1) },
      { card: pick(rng, ENEMY_POOL), owner: 1, pole: 'S', slot: xySlot(2, 0) },
    ];
    return { setup, hand: handOf(rng, [pick(rng, HAND_POOL)]), target: { score: 5 }, maxMoves: 1 };
  } },
  { name: 'Flux Pair', hint: 'Opposite poles attract. Sit between two S cards as N.', build(rng) {
    const setup = [
      { card: pick(rng, ENEMY_POOL), owner: 1, pole: 'S', slot: xySlot(1, 1) },
      { card: pick(rng, ENEMY_POOL), owner: 1, pole: 'S', slot: xySlot(3, 1) },
    ];
    return { setup, hand: handOf(rng, [pick(rng, HAND_POOL)]), target: { locks: 2 }, maxMoves: 1 };
  } },
  { name: 'Cascade Row', hint: 'One shove, three cards moving: that is a CASCADE.', build(rng) {
    const setup = [1, 2, 3].map((x) => ({ card: pick(rng, ENEMY_POOL), owner: 1, pole: 'N', slot: xySlot(x, 1) }));
    return { setup, hand: handOf(rng, [pick(rng, HAND_POOL)]), target: { event: 'CASCADE' }, maxMoves: 1 };
  } },
  { name: 'Cheap Coil', hint: 'Only 1 energy: the Coil is the card you can afford.', build(rng) {
    const p = rimPuzzle(rng, [['R', 2]]);
    return { ...p, energy: 1, hand: [0, 17, 29], target: { ringOuts: 1 }, maxMoves: 1 };
  } },
  // 9-16: two-move combinations.
  { name: 'Double Rim', hint: 'Two rim cards, two shoves. Order does not matter.', build(rng) {
    const p = rimPuzzle(rng, [['R', 0], ['L', 2]]);
    return { ...p, hand: handOf(rng, [pick(rng, HAND_POOL), pick(rng, HAND_POOL)]), target: { ringOuts: 2 }, maxMoves: 2 };
  } },
  { name: 'North and South', hint: 'One shove up, one shove down.', build(rng) {
    const p = rimPuzzle(rng, [['T', 0], ['B', 3]]);
    return { ...p, hand: handOf(rng, [pick(rng, HAND_POOL), pick(rng, HAND_POOL)]), target: { ringOuts: 2 }, maxMoves: 2 };
  } },
  { name: 'Corners', hint: 'Corner cards have nowhere to slide but out.', build(rng) {
    const p = rimPuzzle(rng, [['R', 2], ['L', 0]]);
    return { ...p, hand: handOf(rng, [pick(rng, HAND_POOL), pick(rng, HAND_POOL)]), target: { ringOuts: 2 }, maxMoves: 2 };
  } },
  { name: 'Locksmith', hint: 'Two seats, each between a pair of opposite poles.', build(rng) {
    const setup = [
      { card: pick(rng, ENEMY_POOL), owner: 1, pole: 'S', slot: xySlot(1, 0) },
      { card: pick(rng, ENEMY_POOL), owner: 1, pole: 'S', slot: xySlot(3, 0) },
      { card: pick(rng, ENEMY_POOL), owner: 1, pole: 'S', slot: xySlot(1, 2) },
      { card: pick(rng, ENEMY_POOL), owner: 1, pole: 'S', slot: xySlot(3, 2) },
    ];
    return { setup, hand: handOf(rng, [pick(rng, HAND_POOL), pick(rng, HAND_POOL)]), target: { locks: 3 }, maxMoves: 2 };
  } },
  { name: 'Score Chase', hint: 'Two ring-outs bank 8 points.', build(rng) {
    const p = rimPuzzle(rng, [['L', 1], ['R', 1]]);
    return { ...p, hand: handOf(rng, [pick(rng, HAND_POOL), pick(rng, HAND_POOL)]), target: { score: 8 }, maxMoves: 2 };
  } },
  { name: 'Cascade Plus One', hint: 'Cascade the top row, then clean up the rim.', build(rng) {
    const setup = [1, 2, 3].map((x) => ({ card: pick(rng, ENEMY_POOL), owner: 1, pole: 'N', slot: xySlot(x, 0) }));
    setup.push({ card: pick(rng, ENEMY_POOL), owner: 1, pole: 'S', slot: xySlot(0, 2) });
    return { setup, hand: handOf(rng, [pick(rng, HAND_POOL), pick(rng, HAND_POOL)]), target: { ringOuts: 2 }, maxMoves: 2 };
  } },
  { name: "Warden's Rim", hint: 'The Warden clings to the rim. Shove the other one.', build(rng) {
    const setup = [
      { card: 32, owner: 1, pole: 'N', slot: xySlot(3, 0) },
      { card: pick(rng, ENEMY_POOL), owner: 1, pole: 'N', slot: xySlot(3, 2) },
    ];
    return { setup, hand: handOf(rng, [pick(rng, HAND_POOL)]), target: { ringOuts: 1 }, maxMoves: 1 };
  } },
  { name: 'Pin Wall', hint: 'Shove into both Anchors at once: DEADLOCK.', build(rng) {
    const setup = [
      { card: 8, owner: 1, pole: 'N', slot: xySlot(1, 1) },
      { card: 9, owner: 1, pole: 'N', slot: xySlot(3, 1) },
    ];
    return { setup, hand: handOf(rng, [pick(rng, HAND_POOL)]), target: { event: 'DEADLOCK' }, maxMoves: 1 };
  } },
  // 17-24: three moves and signature family tricks.
  { name: 'Triple Rim', hint: 'Three rim cards in two plays: find the double shove.', build(rng) {
    const p = rimPuzzle(rng, [['R', 0], ['L', 2], ['T', 1]]);
    const hand = handOf(rng, [pick(rng, HAND_POOL), pick(rng, HAND_POOL), pick(rng, HAND_POOL)]);
    return { ...p, hand, target: { ringOuts: 3 }, maxMoves: 2 };
  } },
  { name: 'Triple Score', hint: 'Bank 12 points in two plays: one shove must do double duty.', build(rng) {
    const p = rimPuzzle(rng, [['L', 0], ['R', 2], ['B', 1]]);
    const hand = handOf(rng, [pick(rng, HAND_POOL), pick(rng, HAND_POOL), pick(rng, HAND_POOL)]);
    return { ...p, hand, target: { score: 12 }, maxMoves: 2 };
  } },
  { name: 'Locksmith II', hint: 'Four flux locks in two plays.', build(rng) {
    const setup = [
      { card: pick(rng, ENEMY_POOL), owner: 1, pole: 'N', slot: xySlot(0, 0) },
      { card: pick(rng, ENEMY_POOL), owner: 1, pole: 'N', slot: xySlot(0, 2) },
      { card: pick(rng, ENEMY_POOL), owner: 1, pole: 'N', slot: xySlot(3, 0) },
      { card: pick(rng, ENEMY_POOL), owner: 1, pole: 'N', slot: xySlot(3, 2) },
    ];
    return { setup, hand: handOf(rng, [pick(rng, HAND_POOL), pick(rng, HAND_POOL)]), target: { locks: 4 }, maxMoves: 2 };
  } },
  { name: 'Overcharge', hint: 'Lock a power-6 face against the Thunderhead: 9+ discharges.', build(rng) {
    const setup = [{ card: 29, owner: 1, pole: 'S', slot: xySlot(2, 0) }];
    return { setup, hand: [10, 3, 14], target: { event: 'OVERCHARGE' }, maxMoves: 1 };
  } },
  { name: 'Induction Harvest', hint: 'Shift a card past your Coil and harvest the energy.', build(rng) {
    const setup = [
      { card: 2, owner: 0, pole: 'S', slot: xySlot(3, 0) },
      { card: pick(rng, ENEMY_POOL), owner: 1, pole: 'N', slot: xySlot(2, 1) },
    ];
    return { setup, hand: handOf(rng, [pick(rng, HAND_POOL)]), target: { event: 'INDUCTION' }, maxMoves: 1 };
  } },
  { name: 'Mirror Swap', hint: 'The rim card is flux-locked. A Mirror flips its pole first.', build(rng) {
    const setup = [{ card: pick(rng, ENEMY_POOL), owner: 1, pole: 'N', slot: xySlot(3, 1), locked: true }];
    return { setup, hand: [20, 0, 13], target: { ringOuts: 1 }, maxMoves: 1 };
  } },
  { name: 'Surge Break', hint: 'Anchors cannot be shoved — unless a Surge does the shoving.', build(rng) {
    const setup = [{ card: 8, owner: 1, pole: 'N', slot: xySlot(3, 1) }];
    return { setup, hand: [26, 1, 15], target: { ringOuts: 1 }, maxMoves: 1 };
  } },
  { name: 'Slingshot', hint: 'A Lancer flings the far card one extra cell — off the rim.', build(rng) {
    const setup = [{ card: pick(rng, ENEMY_POOL), owner: 1, pole: 'N', slot: xySlot(2, 1) }];
    return { setup, hand: [14, 0, 19], target: { ringOuts: 1 }, maxMoves: 1 };
  } },
  // 25-30: finales combining everything.
  { name: 'Last Stand Trap', hint: 'Ring out the real target and lock for the bonus point.', build(rng) {
    const setup = [
      { card: 34, owner: 1, pole: 'N', slot: xySlot(3, 0) },
      { card: pick(rng, ENEMY_POOL), owner: 1, pole: 'N', slot: xySlot(3, 2) },
      { card: pick(rng, ENEMY_POOL), owner: 1, pole: 'S', slot: xySlot(2, 1) },
    ];
    return { setup, hand: handOf(rng, [pick(rng, HAND_POOL)]), target: { score: 5 }, maxMoves: 1 };
  } },
  { name: 'Double Cascade', hint: 'Two rows, two cascades, ten points.', build(rng) {
    const setup = [];
    for (const y of [0, 2]) {
      for (const x of [1, 2, 3]) {
        setup.push({ card: pick(rng, ENEMY_POOL), owner: 1, pole: 'N', slot: xySlot(x, y) });
      }
    }
    return { setup, hand: handOf(rng, [pick(rng, HAND_POOL), pick(rng, HAND_POOL)]), target: { score: 10 }, maxMoves: 2 };
  } },
  { name: 'Grand Rim', hint: 'Three rims, three directions, three plays.', build(rng) {
    const p = rimPuzzle(rng, [['L', 0], ['R', 2], ['T', 2]]);
    return { ...p, hand: handOf(rng, [pick(rng, HAND_POOL), pick(rng, HAND_POOL), pick(rng, HAND_POOL)]), target: { ringOuts: 3 }, maxMoves: 3 };
  } },
  { name: 'Energy Tight', hint: 'Two energy, two rim cards: cheap cards only.', build(rng) {
    const p = rimPuzzle(rng, [['R', 0], ['L', 2]]);
    return { ...p, energy: 2, hand: [0, 12, 29], target: { ringOuts: 2 }, maxMoves: 2 };
  } },
  { name: 'Flux Fortress', hint: 'One seat, three opposite poles: three flux locks.', build(rng) {
    const setup = [
      { card: pick(rng, ENEMY_POOL), owner: 1, pole: 'S', slot: xySlot(1, 0) },
      { card: pick(rng, ENEMY_POOL), owner: 1, pole: 'S', slot: xySlot(0, 1) },
      { card: pick(rng, ENEMY_POOL), owner: 1, pole: 'S', slot: xySlot(1, 2) },
    ];
    return { setup, hand: handOf(rng, [pick(rng, HAND_POOL)]), target: { locks: 3 }, maxMoves: 1 };
  } },
  { name: 'Fluxfall Finale', hint: 'Cascade the top row, then Mirror-swap the locked rim card.', build(rng) {
    const setup = [1, 2, 3].map((x) => ({ card: pick(rng, ENEMY_POOL), owner: 1, pole: 'N', slot: xySlot(x, 0) }));
    setup.push({ card: pick(rng, ENEMY_POOL), owner: 1, pole: 'N', slot: xySlot(3, 2), locked: true });
    return { setup, hand: [21, 4, 16], target: { ringOuts: 2, score: 9 }, maxMoves: 2 };
  } },
];

export const PUZZLES_30 = SPECS.map((spec, i) => {
  const rng = makeRng(7000 + i * 131);
  const built = spec.build(rng);
  return {
    id: i + 1,
    name: spec.name,
    hint: spec.hint,
    setup: built.setup,
    hand: built.hand,
    energy: built.energy !== undefined ? built.energy : 9,
    target: built.target,
    maxMoves: built.maxMoves,
  };
});

export function targetText(puzzle) {
  const t = puzzle.target;
  const parts = [];
  if (t.ringOuts) parts.push(`Ring out ${t.ringOuts}`);
  if (t.score) parts.push(`Bank ${t.score} pts`);
  if (t.locks) parts.push(`Make ${t.locks} flux locks`);
  if (t.event) parts.push(`Fire ${t.event.replace('_', ' ')}`);
  return parts.join(' + ') + ` in ≤${puzzle.maxMoves} plays`;
}
