// FLUXFALL AI rivals: 5 tiers, from a random Spark Pupil to a depth-3
// minimax Fluxmaster. Tiers differ in what they can see and how far they
// search, not in hidden stat bonuses — the Node sweep plays seeded
// AI-vs-AI matches and checks that win rate rises monotonically by tier.
//
//   Tier 1 Spark Pupil      random legal play, loves cheap cards
//   Tier 2 Greedy Golem     1-ply greedy, blind to energy and locks
//   Tier 3 Chain Tactician  depth-2 minimax, pruned to 6 candidates
//   Tier 4 Flux Strategist  depth-2 minimax, 16 candidates, full eval
//   Tier 5 The Fluxmaster   depth-3 minimax with move ordering

import { cardById } from './card_catalog_36.js';
import {
  applyPass, applyPlacement, boardPower, evaluate, finalScore, legalMoves, SLOTS,
} from './magnetic_chain_engine.js';

export const AI_RIVALS_5 = [
  { tier: 1, name: 'Spark Pupil', style: 'Plays whatever sparkles. Random, cheap, cheerful.' },
  { tier: 2, name: 'Greedy Golem', style: 'Grabs immediate points. Blind to energy and locks.' },
  { tier: 3, name: 'Chain Tactician', style: 'Sees one reply ahead. Hunts cascades.' },
  { tier: 4, name: 'Flux Strategist', style: 'Full evaluation: energy, locks, rim pressure.' },
  { tier: 5, name: 'The Fluxmaster', style: 'Depth-3 minimax. Every pole is a trap.' },
];

// What lower tiers can "see": score and board power only.
function blindEvaluate(state, owner) {
  const foe = 1 - owner;
  return (state.scores[owner] - state.scores[foe]) +
    (boardPower(state, owner) - boardPower(state, foe)) * 0.55;
}

function isTerminal(state, hands) {
  if (hands[0].length === 0 && hands[1].length === 0) return true;
  return state.board.every((c) => c !== null);
}

function terminalValue(state, owner) {
  return (finalScore(state, owner) - finalScore(state, 1 - owner)) * 2;
}

// Candidate moves for `owner`, best-first by immediate evaluation, pruned
// to K so minimax stays fast on a near-empty 12-slot board.
function candidates(state, owner, hand, evalFn, k) {
  const scored = [];
  for (const move of legalMoves(state, owner, hand)) {
    const result = applyPlacement(state, owner, move);
    if (!result.ok) continue;
    scored.push({ move, state: result.state, value: evalFn(result.state, owner) });
  }
  scored.sort((a, b) => b.value - a.value);
  return scored.slice(0, k);
}

function removeFromHand(hand, handIndex) {
  const next = hand.slice();
  next.splice(handIndex, 1);
  return next;
}

// Minimax over placements. Hands shrink as cards are played (draws are
// not modelled — the search values the position, not the deck), and the
// side to move banks its turn energy before choosing, as in the real game.
function minimax(state, hands, toMove, rootOwner, depth, evalFn, k, passes) {
  if (isTerminal(state, hands)) return terminalValue(state, rootOwner);
  if (depth === 0) return evalFn(state, rootOwner);
  const hand = hands[toMove];
  const options = candidates(state, toMove, hand, evalFn, k);
  if (options.length === 0) {
    if (passes >= 1) return terminalValue(state, rootOwner);
    const passed = applyPass(state, toMove).state;
    return minimax(passed, hands, 1 - toMove, rootOwner, depth - 1, evalFn, k, passes + 1);
  }
  const maximising = toMove === rootOwner;
  let best = maximising ? -Infinity : Infinity;
  for (const option of options) {
    const nextHands = [hands[0], hands[1]];
    nextHands[toMove] = removeFromHand(hand, option.move.handIndex);
    const nextState = option.state;
    nextState.energy[1 - toMove] = Math.min(10, nextState.energy[1 - toMove] + nextState.rules.turnEnergy);
    const value = minimax(nextState, nextHands, 1 - toMove, rootOwner, depth - 1, evalFn, k, 0);
    if (maximising ? value > best : value < best) best = value;
  }
  return best;
}

// Choose a move for `owner` at the given tier, or null to pass.
// rng is used only by tier 1 and for tie-breaking, keeping games seeded.
export function chooseMove(tier, state, owner, hand, foeHand, rng) {
  const legal = legalMoves(state, owner, hand);
  if (legal.length === 0) return null;

  if (tier <= 1) {
    // Spark Pupil: mostly random, slight love of cheap cards.
    const cheap = legal.filter((m) => cardById(m.card).cost <= 2);
    const pool = cheap.length > 0 && rng() < 0.7 ? cheap : legal;
    return pool[Math.floor(rng() * pool.length)];
  }

  if (tier === 2) {
    // Greedy Golem: best immediate blind evaluation, noisy ties.
    let best = null;
    let bestValue = -Infinity;
    for (const move of legal) {
      const result = applyPlacement(state, owner, move);
      if (!result.ok) continue;
      const value = blindEvaluate(result.state, owner) + rng() * 0.35;
      if (value > bestValue) {
        bestValue = value;
        best = move;
      }
    }
    return best;
  }

  const config = tier === 3
    ? { depth: 2, k: 6, evalFn: blindEvaluate }
    : tier === 4
      ? { depth: 2, k: 16, evalFn: evaluate }
      : { depth: 3, k: 10, evalFn: evaluate };

  const hands = owner === 0 ? [hand, foeHand] : [foeHand, hand];
  const options = candidates(state, owner, hand, config.evalFn, config.k);
  let best = options[0].move;
  let bestValue = -Infinity;
  for (const option of options) {
    const nextHands = [hands[0], hands[1]];
    nextHands[owner] = removeFromHand(hand, option.move.handIndex);
    const nextState = option.state;
    nextState.energy[1 - owner] = Math.min(10, nextState.energy[1 - owner] + nextState.rules.turnEnergy);
    const value = minimax(
      nextState, nextHands, 1 - owner, owner, config.depth - 1, config.evalFn, config.k, 0,
    ) + rng() * 0.01;
    if (value > bestValue) {
      bestValue = value;
      best = option.move;
    }
  }
  return best;
}

export { SLOTS };
