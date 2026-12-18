// FLUXFALL modes: PUZZLE (30 solver-verified set-pieces), DUEL (5 AI
// rivals across a 5-arena campaign), DAILY SEED (one seeded duel per
// calendar day, score chase) and ENDLESS ARENA (rising waves, carry your
// score). This module owns session state transitions so the browser game
// and the Node AI-vs-AI simulation play by exactly the same rules.

import { buildDeck, makeRng } from './card_catalog_36.js';
import {
  applyPass, applyPlacement, finalScore, legalMoves, newState,
} from './magnetic_chain_engine.js';
import { chooseMove } from './ai_rivals_5.js';

export const MODES_4 = [
  { id: 'puzzle', key: '1', name: 'PUZZLE', blurb: '30 solver-verified puzzles' },
  { id: 'duel', key: '2', name: 'DUEL', blurb: '5 AI rivals, 5-arena campaign' },
  { id: 'daily', key: '3', name: 'DAILY SEED', blurb: 'One seeded duel per day' },
  { id: 'arena', key: '4', name: 'ENDLESS ARENA', blurb: 'Rising waves, carry your score' },
];

// Campaign: each arena pairs a rival tier with a field rule twist.
export const ARENAS_5 = [
  { name: 'Copper Yard', tier: 1, rules: {}, blurb: 'Plain field. Learn the shove.' },
  { name: 'Magnetic Rim', tier: 2, rules: { ringOutPoints: 6 }, blurb: 'Ring-outs pay 6. The rim is hungry.' },
  { name: 'North Gravity', tier: 3, rules: { northBonus: 1 }, blurb: 'Every N face gains +1 power.' },
  { name: 'Flux Storm', tier: 4, rules: { turnEnergy: 2 }, blurb: '+2 energy a turn. Big cards fly.' },
  { name: 'Fluxfall Throne', tier: 5, rules: { ringOutPoints: 5, turnEnergy: 2, northBonus: 1 }, blurb: 'Every rule at once, against the Fluxmaster.' },
];

export const HAND_SIZE = 4;
export const MAX_PLIES = 60;

// A duel session: engine state + decks/hands + turn bookkeeping.
// Player 0 is "you" in the browser; in simulation both sides are AI.
export function createDuel(seed, options) {
  const opts = options || {};
  const deckRng = makeRng(seed * 7919 + 13);
  const decks = [buildDeck(deckRng), buildDeck(deckRng)];
  const hands = [decks[0].splice(0, HAND_SIZE), decks[1].splice(0, HAND_SIZE)];
  return {
    seed,
    tier: opts.tier || 3,
    arena: opts.arena || null,
    state: newState(opts.rules),
    decks,
    hands,
    turn: opts.first || 0,
    plies: 0,
    passes: 0,
    over: false,
    winner: -1,
    lastEvents: [],
    aiRng: makeRng(seed * 104729 + 7),
  };
}

export function duelLegalMoves(session, owner) {
  return legalMoves(session.state, owner, session.hands[owner]);
}

function finishIfOver(session) {
  const boardFull = session.state.board.every((c) => c !== null);
  const empty = session.hands[0].length + session.decks[0].length === 0 &&
    session.hands[1].length + session.decks[1].length === 0;
  if (boardFull || empty || session.plies >= MAX_PLIES || session.passes >= 4) {
    session.over = true;
    const a = finalScore(session.state, 0);
    const b = finalScore(session.state, 1);
    session.winner = a === b ? -1 : a > b ? 0 : 1;
  }
}

// Play one ply: a placement move for session.turn, or null to pass.
// Draws a replacement, banks the next player's turn energy, ends the duel
// when the board fills or both decks run dry. Returns the reaction events.
export function duelStep(session, move) {
  if (session.over) return [];
  const owner = session.turn;
  let result;
  if (move) {
    result = applyPlacement(session.state, owner, move);
    if (!result.ok) return [];
    session.hands[owner].splice(move.handIndex, 1);
    if (session.decks[owner].length > 0) {
      session.hands[owner].push(session.decks[owner].shift());
    }
    session.passes = 0;
  } else {
    result = applyPass(session.state, owner);
    session.passes++;
  }
  session.state = result.state;
  session.lastEvents = result.events;
  session.plies++;
  session.turn = 1 - owner;
  if (!session.over) {
    const next = session.turn;
    session.state.energy[next] = Math.min(
      10, session.state.energy[next] + session.state.rules.turnEnergy,
    );
  }
  finishIfOver(session);
  return result.events;
}

// One AI ply at the given tier (used by the browser rival and by sims).
export function aiStep(session, tier) {
  const owner = session.turn;
  const move = chooseMove(
    tier, session.state, owner, session.hands[owner], session.hands[1 - owner], session.aiRng,
  );
  return duelStep(session, move);
}

// Full AI-vs-AI duel for calibration. First player alternates with seed
// parity so neither tier keeps a first-move edge across a match series.
export function simulateDuel(tierA, tierB, seed) {
  const session = createDuel(seed, { first: seed % 2 });
  const tiers = [tierA, tierB];
  while (!session.over) {
    aiStep(session, tiers[session.turn]);
  }
  return {
    winner: session.winner,
    scores: [finalScore(session.state, 0), finalScore(session.state, 1)],
    plies: session.plies,
    ringOuts: session.state.ringOuts.slice(),
  };
}

// Daily seed: the calendar date is the seed, so everyone who plays today
// faces the same decks against the same Chain Tactician.
export function dailySeed(date) {
  const d = date || new Date();
  return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
}

export function createDaily(date) {
  const seed = dailySeed(date);
  const session = createDuel(seed, { tier: 3 });
  session.dailyTarget = 58; // final-score target for the daily chase
  return session;
}

// Endless arena: wave w fields a stronger rival under harsher field rules;
// your banked score carries between waves, the rival's does not.
export function arenaWaveConfig(wave) {
  const tier = Math.min(5, 1 + Math.floor((wave - 1) / 1));
  return {
    wave,
    tier,
    rules: {
      ringOutPoints: 4 + Math.min(3, Math.floor(wave / 3)),
      turnEnergy: wave >= 4 ? 2 : 1,
      northBonus: wave >= 6 ? 1 : 0,
    },
  };
}

export function createArenaWave(seed, wave, carryScore) {
  const config = arenaWaveConfig(wave);
  const session = createDuel(seed + wave * 331, { tier: config.tier, rules: config.rules });
  session.wave = wave;
  session.carryScore = carryScore || 0;
  return session;
}

// Collection: every card you play or ring out is catalogued. 36 to find.
export function emptyCollection() {
  return new Array(36).fill(false);
}

export function collectionCount(collection) {
  return collection.filter(Boolean).length;
}

export function catalogueEvents(collection, events, ownHand) {
  const next = collection.slice();
  for (const id of ownHand || []) next[id] = true;
  for (const e of events || []) {
    if (e.card !== undefined) next[e.card] = true;
  }
  return next;
}
