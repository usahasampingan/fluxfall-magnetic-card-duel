// FLUXFALL magnetic chain engine — pure, deterministic, no DOM, no RNG.
// One decision (which pole faces up, N-red or S-blue) drives the whole
// chain: same poles repel and shove neighbours (possibly off the rim for a
// RING-OUT), opposite poles attract into a FLUX LOCK, Coils harvest
// INDUCTION energy from every shift, and each family bends the chain with
// its signature reaction. The same module runs in the browser game, in the
// puzzle BFS solver, in the AI minimax search and in the Node test sweep.
//
// Board: 4 columns x 3 rows = 12 slots, index = row * 4 + col.
// Cell:  { card, owner, pole: 'N'|'S', locked, wardUsed } or null.
// State: { board, scores:[a,b], energy:[a,b], ringOuts:[a,b],
//          locksMade:[a,b], moves, rules:{ ringOutPoints, turnEnergy,
//          northBonus } }

import { CARDS_36, cardById, facePower, oppositePole } from './card_catalog_36.js';

export const COLS = 4;
export const ROWS = 3;
export const SLOTS = COLS * ROWS;
export const ENERGY_CAP = 10;

// The 12 named chain reactions. Every one is emitted by applyPlacement
// below and labelled on screen when it fires; the Node sweep proves all
// 12 actually trigger (12/12) across seeded random boards.
export const REACTIONS_12 = [
  { id: 'REPEL', label: 'REPEL', text: 'Same poles shove: the neighbour slides one cell.' },
  { id: 'RING_OUT', label: 'RING-OUT', text: 'Shoved off the rim: +4 points, +1 energy.' },
  { id: 'FLUX_LOCK', label: 'FLUX LOCK', text: 'Opposite poles lock: +1 power each, shield vs one shove.' },
  { id: 'INDUCTION', label: 'INDUCTION', text: 'A Coil beside a shifting card harvests +1 energy.' },
  { id: 'CASCADE', label: 'CASCADE', text: 'Three or more cards shoved by one play: bonus points.' },
  { id: 'PIN', label: 'PIN', text: 'The shove stops dead: Anchor, or a flux-lock shield absorbs it.' },
  { id: 'SLINGSHOT', label: 'SLINGSHOT', text: 'A Lancer flings the far card one extra cell.' },
  { id: 'OVERCHARGE', label: 'OVERCHARGE', text: 'A flux-locked pair at power 9+ discharges for +2.' },
  { id: 'DEADLOCK', label: 'DEADLOCK', text: 'Two shoves stall at once: the field stalls, both +1 energy.' },
  { id: 'POLARITY_SWAP', label: 'POLARITY SWAP', text: 'A Mirror flips the weakest adjacent enemy pole.' },
  { id: 'SURGE_BREAK', label: 'SURGE BREAK', text: 'A Surge shatters flux locks and shoves even Anchors.' },
  { id: 'LAST_STAND', label: 'LAST STAND', text: 'A Warden clings to the rim instead of ringing out, once.' },
];

const DIRS = [
  { dx: 1, dy: 0, name: 'right' },
  { dx: 0, dy: 1, name: 'down' },
  { dx: -1, dy: 0, name: 'left' },
  { dx: 0, dy: -1, name: 'up' },
];

export function slotXY(slot) {
  return { x: slot % COLS, y: Math.floor(slot / COLS) };
}

export function xySlot(x, y) {
  if (x < 0 || x >= COLS || y < 0 || y >= ROWS) return -1;
  return y * COLS + x;
}

export function neighboursOf(slot) {
  const { x, y } = slotXY(slot);
  const out = [];
  for (const d of DIRS) {
    const s = xySlot(x + d.dx, y + d.dy);
    if (s >= 0) out.push({ slot: s, dir: d });
  }
  return out;
}

export function defaultRules() {
  return { ringOutPoints: 4, turnEnergy: 1, northBonus: 0 };
}

export function newState(rules) {
  return {
    board: new Array(SLOTS).fill(null),
    scores: [0, 0],
    energy: [5, 5],
    ringOuts: [0, 0],
    locksMade: [0, 0],
    moves: 0,
    rules: Object.assign(defaultRules(), rules || {}),
  };
}

export function cloneState(state) {
  return {
    board: state.board.map((c) => (c ? { ...c } : null)),
    scores: state.scores.slice(),
    energy: state.energy.slice(),
    ringOuts: state.ringOuts.slice(),
    locksMade: state.locksMade.slice(),
    moves: state.moves,
    rules: { ...state.rules },
  };
}

export function makeCell(cardId, owner, pole) {
  return { card: cardId, owner, pole, locked: false, wardUsed: false };
}

// Effective power: face power + flux-lock bonus + arena north-pole bonus.
export function effectivePower(state, cell) {
  if (!cell) return 0;
  let p = facePower(cell.card, cell.pole);
  if (cell.locked) p += 1;
  if (cell.pole === 'N') p += state.rules.northBonus || 0;
  return p;
}

export function boardPower(state, owner) {
  let sum = 0;
  for (const cell of state.board) {
    if (cell && cell.owner === owner) sum += effectivePower(state, cell);
  }
  return sum;
}

export function countCards(state, owner) {
  let n = 0;
  for (const cell of state.board) if (cell && cell.owner === owner) n++;
  return n;
}

export function lockedCount(state, owner) {
  let n = 0;
  for (const cell of state.board) if (cell && cell.owner === owner && cell.locked) n++;
  return n;
}

// Final standing: banked reaction points plus the power still on the board.
export function finalScore(state, owner) {
  return state.scores[owner] + boardPower(state, owner);
}

// Position evaluation from `owner`'s perspective, shared by every AI tier
// (tiers differ in search depth and in which terms they can "see").
export function evaluate(state, owner) {
  const foe = 1 - owner;
  return (
    (state.scores[owner] - state.scores[foe]) * 1.0 +
    (boardPower(state, owner) - boardPower(state, foe)) * 0.55 +
    (state.energy[owner] - state.energy[foe]) * 0.25 +
    (lockedCount(state, owner) - lockedCount(state, foe)) * 0.4 +
    (countCards(state, owner) - countCards(state, foe)) * 0.3 +
    (state.ringOuts[owner] - state.ringOuts[foe]) * 0.5
  );
}

// All legal placements for a hand of card ids. A move is
// { handIndex, card, slot, pole }.
export function legalMoves(state, owner, hand) {
  const moves = [];
  for (let h = 0; h < hand.length; h++) {
    const card = cardById(hand[h]);
    if (state.energy[owner] < card.cost) continue;
    for (let slot = 0; slot < SLOTS; slot++) {
      if (state.board[slot]) continue;
      moves.push({ handIndex: h, card: card.id, slot, pole: 'N' });
      moves.push({ handIndex: h, card: card.id, slot, pole: 'S' });
    }
  }
  return moves;
}

function gainEnergy(state, owner, amount) {
  state.energy[owner] = Math.min(ENERGY_CAP, state.energy[owner] + amount);
}

// Apply one placement. Pure: the input state is never mutated.
// Returns { ok, state, events } where events describe every reaction that
// fired, in firing order, for the on-screen labels and the reaction ledger.
export function applyPlacement(input, owner, move) {
  const card = CARDS_36[move.card];
  if (!card) return { ok: false, reason: 'unknown card', state: input, events: [] };
  if (move.slot < 0 || move.slot >= SLOTS || input.board[move.slot]) {
    return { ok: false, reason: 'slot occupied', state: input, events: [] };
  }
  if (!move.free && input.energy[owner] < card.cost) {
    return { ok: false, reason: 'not enough energy', state: input, events: [] };
  }

  const state = cloneState(input);
  const foe = 1 - owner;
  const events = [];
  const emit = (type, label, extra) =>
    events.push(Object.assign({ type, label, owner, slot: move.slot, points: 0 }, extra || {}));

  if (!move.free) state.energy[owner] -= card.cost;
  const placed = makeCell(card.id, owner, move.pole);
  state.board[move.slot] = placed;
  state.moves++;
  emit('PLACE', card.name, { card: card.id, pole: move.pole });

  // --- Signature entry reactions -------------------------------------------
  // Mirror: flip the weakest adjacent enemy before poles are compared, so
  // a swapped enemy can suddenly be repelled or flux-locked by this play.
  if (card.family === 'mirror') {
    let victim = null;
    for (const { slot } of neighboursOf(move.slot)) {
      const cell = state.board[slot];
      if (!cell || cell.owner === owner) continue;
      if (!victim || effectivePower(state, cell) < effectivePower(state, victim.cell)) {
        victim = { slot, cell };
      }
    }
    if (victim) {
      victim.cell.pole = oppositePole(victim.cell.pole);
      victim.cell.locked = false;
      emit('POLARITY_SWAP', 'POLARITY SWAP', { slot: victim.slot, card: victim.cell.card });
    }
  }

  // Surge: shatter every adjacent flux lock on entry.
  let surgeBroke = 0;
  if (card.family === 'surge') {
    for (const { slot } of neighboursOf(move.slot)) {
      const cell = state.board[slot];
      if (cell && cell.locked) {
        cell.locked = false;
        surgeBroke++;
      }
    }
  }

  // --- Repel chains ---------------------------------------------------------
  let totalShifted = 0;
  let blockedShoves = 0;
  const induction = [0, 0]; // energy harvested per owner, capped below

  const harvestInduction = (shiftedSlots) => {
    for (const slot of shiftedSlots) {
      for (const { slot: nSlot } of neighboursOf(slot)) {
        const cell = state.board[nSlot];
        if (cell && cardById(cell.card).family === 'coil' && induction[cell.owner] < 3) {
          induction[cell.owner]++;
        }
      }
    }
  };

  const ringOut = (slot, cell, dirName) => {
    state.board[slot] = null;
    if (cell.owner !== owner) {
      const pts = state.rules.ringOutPoints;
      state.scores[owner] += pts;
      state.ringOuts[owner]++;
      gainEnergy(state, owner, 1);
      emit('RING_OUT', `RING-OUT +${pts}`, { slot, card: cell.card, points: pts, dir: dirName });
    } else {
      state.scores[foe] += 2;
      state.ringOuts[foe]++;
      emit('RING_OUT', 'RING-OUT (own card) +2 rival', { slot, card: cell.card, points: -2, dir: dirName });
    }
  };

  const { x: px, y: py } = slotXY(move.slot);
  for (const dir of DIRS) {
    const first = xySlot(px + dir.dx, py + dir.dy);
    if (first < 0) continue;
    const head = state.board[first];
    if (!head || head.pole !== move.pole) continue; // only same poles repel

    // Collect the contiguous chain running away from the placed card.
    const chain = [];
    let cx = px + dir.dx;
    let cy = py + dir.dy;
    while (true) {
      const s = xySlot(cx, cy);
      if (s < 0 || !state.board[s]) break;
      chain.push(s);
      cx += dir.dx;
      cy += dir.dy;
    }
    const beyond = xySlot(cx, cy); // -1 means the chain ends at the rim

    // Blockers: Anchors never move; a flux-lock shield absorbs one shove.
    // A Surge ignores both (that is its SURGE BREAK).
    if (card.family !== 'surge') {
      const anchorSlot = chain.find((s) => cardById(state.board[s].card).family === 'anchor');
      if (anchorSlot !== undefined) {
        blockedShoves++;
        emit('PIN', 'PIN', { slot: anchorSlot, card: state.board[anchorSlot].card, dir: dir.name });
        continue;
      }
      const lockedSlot = chain.find((s) => state.board[s].locked);
      if (lockedSlot !== undefined) {
        state.board[lockedSlot].locked = false; // shield spent
        blockedShoves++;
        emit('PIN', 'PIN (lock shield)', { slot: lockedSlot, card: state.board[lockedSlot].card, dir: dir.name });
        continue;
      }
    } else {
      for (const s of chain) {
        if (state.board[s].locked) {
          state.board[s].locked = false;
          surgeBroke++;
        }
      }
    }

    // Warden at the rim: LAST STAND, the whole chain stays put.
    const farSlot = chain[chain.length - 1];
    const farCell = state.board[farSlot];
    if (beyond < 0 && cardById(farCell.card).family === 'warden' && !farCell.wardUsed) {
      farCell.wardUsed = true;
      blockedShoves++;
      emit('LAST_STAND', 'LAST STAND', { slot: farSlot, card: farCell.card, dir: dir.name });
      continue;
    }

    // Shift the chain one cell away, far card first.
    const shiftedTo = [];
    if (beyond < 0) {
      ringOut(farSlot, farCell, dir.name);
      for (let i = chain.length - 2; i >= 0; i--) {
        const to = chain[i + 1];
        state.board[to] = state.board[chain[i]];
        state.board[chain[i]] = null;
        shiftedTo.push(to);
      }
    } else {
      for (let i = chain.length - 1; i >= 0; i--) {
        const from = chain[i];
        const { x, y } = slotXY(from);
        const to = xySlot(x + dir.dx, y + dir.dy);
        state.board[to] = state.board[from];
        state.board[from] = null;
        shiftedTo.push(to);
      }
    }
    totalShifted += chain.length;
    emit('REPEL', 'REPEL', {
      slot: first, dir: dir.name, count: chain.length,
      fromSlot: move.slot, toSlot: beyond >= 0 ? beyond : farSlot,
    });
    harvestInduction(shiftedTo);

    // Lancer SLINGSHOT: the far card flies one extra cell.
    if (card.family === 'lancer' && beyond >= 0) {
      const farNow = beyond;
      const far = state.board[farNow];
      const { x: fx, y: fy } = slotXY(farNow);
      const extra = xySlot(fx + dir.dx, fy + dir.dy);
      if (far && extra < 0) {
        if (cardById(far.card).family === 'warden' && !far.wardUsed) {
          far.wardUsed = true;
          emit('LAST_STAND', 'LAST STAND', { slot: farNow, card: far.card, dir: dir.name });
        } else {
          emit('SLINGSHOT', 'SLINGSHOT', { slot: farNow, dir: dir.name });
          ringOut(farNow, far, dir.name);
          totalShifted++;
        }
      } else if (far && !state.board[extra]) {
        state.board[extra] = far;
        state.board[farNow] = null;
        totalShifted++;
        emit('SLINGSHOT', 'SLINGSHOT', { slot: extra, dir: dir.name });
        harvestInduction([extra]);
      }
    }
  }

  if (surgeBroke > 0) {
    emit('SURGE_BREAK', 'SURGE BREAK', { count: surgeBroke });
  }

  // CASCADE: one play shoved three or more cards.
  if (totalShifted >= 3) {
    const bonus = totalShifted - 2;
    state.scores[owner] += bonus;
    emit('CASCADE', `CASCADE ×${totalShifted}`, { count: totalShifted, points: bonus });
  }

  // DEADLOCK: two or more shoves stalled against pins in one play.
  if (blockedShoves >= 2) {
    gainEnergy(state, owner, 1);
    gainEnergy(state, foe, 1);
    emit('DEADLOCK', 'DEADLOCK', { count: blockedShoves });
  }

  // INDUCTION harvest lands after all shifts settle.
  for (let o = 0; o < 2; o++) {
    if (induction[o] > 0) {
      gainEnergy(state, o, induction[o]);
      emit('INDUCTION', `INDUCTION +${induction[o]}⚡`, { owner: o, amount: induction[o] });
    }
  }

  // --- Flux locks -----------------------------------------------------------
  for (const { slot } of neighboursOf(move.slot)) {
    const cell = state.board[slot];
    if (!cell || cell.pole === move.pole) continue; // opposite poles attract
    const fresh = !placed.locked || !cell.locked;
    placed.locked = true;
    cell.locked = true;
    if (fresh) {
      state.scores[owner] += 1;
      state.locksMade[owner]++;
      emit('FLUX_LOCK', 'FLUX LOCK +1', { slot, card: cell.card, points: 1 });
      const pairPower = effectivePower(state, placed) + effectivePower(state, cell);
      if (pairPower >= 9) {
        state.scores[owner] += 2;
        emit('OVERCHARGE', 'OVERCHARGE +2', { slot, points: 2, pairPower });
      }
    }
  }

  return { ok: true, state, events };
}

// Passing (no affordable card): bank energy and yield the turn.
export function applyPass(input, owner) {
  const state = cloneState(input);
  gainEnergy(state, owner, 2);
  state.moves++;
  return { ok: true, state, events: [{ type: 'PASS', label: 'PASS +2⚡', owner, points: 0 }] };
}

// Compact board fingerprint for the puzzle solver's visited set.
export function boardKey(state, hand) {
  let key = '';
  for (const cell of state.board) {
    key += cell
      ? `${cell.card}${cell.owner}${cell.pole}${cell.locked ? 'L' : ''}${cell.wardUsed ? 'W' : ''}.`
      : '_.';
  }
  return key + '|' + hand.slice().sort((a, b) => a - b).join(',');
}
