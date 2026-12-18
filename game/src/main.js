// FLUXFALL — magnetic card duel. 36 two-faced cards (72 faces), 12 chain
// reactions, 30 solver-verified puzzles, 5 AI rivals, 4 modes.
// Click a hand card, flip its pole with F, click a board slot to play.
// Same poles repel (shove rivals off the rim: RING-OUT +4), opposite
// poles attract into a FLUX LOCK. Keys: 1-4 modes, F flip, R restart,
// H solver hint, M mute. Deterministic per ?seed=; ?shot=cover|puzzle|
// duel|victory renders the four deterministic screenshot scenes.

import { cardById } from './card_catalog_36.js';
import {
  applyPlacement, finalScore, makeCell, newState,
} from './magnetic_chain_engine.js';
import { PUZZLES_30, goalMet, puzzleState, solvePuzzle, targetText } from './puzzle_solver_verifier.js';
import { AI_RIVALS_5 } from './ai_rivals_5.js';
import {
  ARENAS_5, aiStep, catalogueEvents, collectionCount, createArenaWave,
  createDaily, createDuel, dailySeed, duelStep, emptyCollection,
} from './modes_puzzle_duel_daily_arena.js';
import { VIEW_H, VIEW_W, draw, hitTest } from './field_lines_renderer.js';

const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed')) || 20261218;
const shot = params.get('shot');

// --- persistent progress -----------------------------------------------------
function load(key, fallback) {
  try {
    const raw = localStorage.getItem('fluxfall.' + key);
    return raw ? JSON.parse(raw) : fallback;
  } catch { return fallback; }
}
function save(key, value) {
  try { localStorage.setItem('fluxfall.' + key, JSON.stringify(value)); } catch { /* private mode */ }
}
let solvedPuzzles = new Set(load('solved', []));
let campaign = load('campaign', 0); // arenas cleared, 0..5
let collection = load('collection', emptyCollection());
let muted = load('muted', false);

// --- audio: tiny WebAudio blips per reaction --------------------------------
let audioCtx = null;
const TONES = {
  PLACE: 330, REPEL: 440, RING_OUT: 880, FLUX_LOCK: 523, INDUCTION: 659,
  CASCADE: 988, PIN: 220, SLINGSHOT: 740, OVERCHARGE: 1046, DEADLOCK: 196,
  POLARITY_SWAP: 587, SURGE_BREAK: 784, LAST_STAND: 392, PASS: 262,
};
function beep(type) {
  if (muted) return;
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.frequency.value = TONES[type] || 440;
    osc.type = type === 'RING_OUT' || type === 'CASCADE' ? 'triangle' : 'sine';
    gain.gain.setValueAtTime(0.08, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.18);
    osc.connect(gain).connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + 0.2);
  } catch { /* audio unavailable */ }
}

// --- session state ------------------------------------------------------------
let mode = 'duel';
let session = null; // duel-like session (duel / daily / arena)
let arenaIndex = Math.min(campaign, 4);
let wave = 1;
let carryScore = 0;
let puzzleIndex = 0;
let puzzle = null; // { def, state, hand, movesUsed, seen:Set, done }
let selectedHand = 0;
let selectedPole = 'N';
let hoverSlot = -1;
let hintSlot = -1;
let ledger = [];
let labels = [];
let arrows = [];
let message = '';
let banner = '';
let bannerSub = '';
let aiTimer = null;

const DIRV = { right: [1, 0], left: [-1, 0], down: [0, 1], up: [0, -1] };

function showEvents(events) {
  const now = performance.now();
  labels = [];
  arrows = [];
  let stagger = 0;
  for (const e of events) {
    if (e.type !== 'PLACE') {
      const cardName = e.card !== undefined ? ` — ${cardById(e.card).name}` : '';
      ledger.push({ type: e.type, text: e.label + cardName });
      labels.push({
        type: e.type, text: e.label, slot: e.slot !== undefined ? e.slot : -1,
        t0: now, dy: -stagger * 30,
      });
      stagger++;
    }
    if (e.type === 'REPEL' && e.fromSlot !== undefined) {
      const [dx, dy] = DIRV[e.dir] || [1, 0];
      const ring = events.some((o) => o.type === 'RING_OUT' && o.dir === e.dir);
      arrows.push({ fromSlot: e.fromSlot, toSlot: e.toSlot, dx, dy, offBoard: ring });
    }
    beep(e.type);
  }
  ledger = ledger.slice(-14);
  collection = catalogueEvents(collection, events, currentHand());
  save('collection', collection);
}

function currentHand() {
  if (mode === 'puzzle') return puzzle ? puzzle.hand : [];
  return session ? session.hands[0] : [];
}

function currentState() {
  if (mode === 'puzzle') return puzzle.state;
  return session.state;
}

function startPuzzle(index) {
  puzzleIndex = ((index % 30) + 30) % 30;
  const def = PUZZLES_30[puzzleIndex];
  puzzle = {
    def, state: puzzleState(def), hand: def.hand.slice(),
    movesUsed: 0, seen: new Set(), done: false,
  };
  selectedHand = 0;
  selectedPole = 'N';
  hintSlot = -1;
  banner = '';
  message = def.hint;
  ledger = [{ type: 'FLUX_LOCK', text: `TARGET: ${targetText(def)}` }];
  labels = [];
  arrows = [];
}

function startDuel() {
  const arena = ARENAS_5[arenaIndex];
  session = createDuel(seed + arenaIndex * 101, { tier: arena.tier, rules: arena.rules, arena });
  resetDuelUi(`Arena ${arenaIndex + 1}: ${arena.name} — ${arena.blurb}`);
}

function startDaily() {
  session = createDaily();
  resetDuelUi(`Daily seed ${dailySeed()} — beat ${session.dailyTarget} final points.`);
}

function startArena() {
  session = createArenaWave(seed, wave, carryScore);
  resetDuelUi(`Wave ${wave} — rival tier ${session.tier}. Carry score ${carryScore}.`);
}

function resetDuelUi(msg) {
  selectedHand = 0;
  selectedPole = 'N';
  hintSlot = -1;
  banner = '';
  message = msg;
  ledger = [];
  labels = [];
  arrows = [];
  collection = catalogueEvents(collection, [], session.hands[0]);
  save('collection', collection);
  maybeAiTurn();
}

function setMode(next) {
  mode = next;
  clearTimeout(aiTimer);
  if (mode === 'puzzle') {
    const firstUnsolved = PUZZLES_30.findIndex((p) => !solvedPuzzles.has(p.id));
    startPuzzle(firstUnsolved === -1 ? 0 : firstUnsolved);
  } else if (mode === 'duel') startDuel();
  else if (mode === 'daily') startDaily();
  else if (mode === 'arena') { wave = 1; carryScore = 0; startArena(); }
}

function restart() {
  if (mode === 'puzzle') {
    if (puzzle.done && goalMet(puzzle.def, puzzle.state, puzzle.seen)) {
      startPuzzle(puzzleIndex + 1);
    } else startPuzzle(puzzleIndex);
  } else if (mode === 'duel') startDuel();
  else if (mode === 'daily') startDaily();
  else if (mode === 'arena') {
    if (session.over && session.winner === 0) {
      carryScore += finalScore(session.state, 0);
      wave++;
    } else if (session.over) {
      wave = 1;
      carryScore = 0;
    }
    startArena();
  }
}

function maybeAiTurn() {
  if (shot || mode === 'puzzle' || !session || session.over || session.turn !== 1) return;
  clearTimeout(aiTimer);
  aiTimer = setTimeout(() => {
    const events = aiStep(session, session.tier);
    showEvents(events);
    message = session.over ? '' : 'Your move — click a card, F flips its pole.';
    checkDuelEnd();
    maybeAiTurn();
  }, 700);
}

function checkDuelEnd() {
  if (!session.over) return;
  const mine = finalScore(session.state, 0);
  const theirs = finalScore(session.state, 1);
  if (mode === 'duel') {
    if (session.winner === 0) {
      campaign = Math.max(campaign, Math.min(5, arenaIndex + 1));
      save('campaign', campaign);
      banner = `★ ARENA ${arenaIndex + 1} CLEAR ★`;
      bannerSub = `You ${mine} — ${theirs} rival. Press A for the next arena, R to replay.`;
    } else {
      banner = session.winner === -1 ? 'DRAWN FIELD' : 'RIVAL WINS';
      bannerSub = `You ${mine} — ${theirs} rival. Press R to run it back.`;
    }
  } else if (mode === 'daily') {
    banner = mine >= session.dailyTarget ? '★ DAILY TARGET BEATEN ★' : 'DAILY COMPLETE';
    bannerSub = `Final ${mine} vs target ${session.dailyTarget} (rival ${theirs}). Press R to retry today's seed.`;
  } else if (mode === 'arena') {
    if (session.winner === 0) {
      banner = `★ WAVE ${wave} CLEAR ★`;
      bannerSub = `You ${mine} — ${theirs} rival. Press R for wave ${wave + 1}.`;
    } else {
      banner = 'ARENA RUN OVER';
      bannerSub = `Wave ${wave}, carry ${carryScore}. Press R for a fresh run.`;
    }
  }
}

function playAtSlot(slot) {
  if (selectedHand < 0 || currentHand()[selectedHand] === undefined) {
    message = 'Pick a card from your hand first.';
    return;
  }
  const cardId = currentHand()[selectedHand];
  if (mode === 'puzzle') {
    if (puzzle.done) { message = 'Puzzle finished — press R for the next one.'; return; }
    const result = applyPlacement(puzzle.state, 0, {
      handIndex: selectedHand, card: cardId, slot, pole: selectedPole,
    });
    if (!result.ok) { message = `Cannot play there: ${result.reason}.`; return; }
    puzzle.state = result.state;
    puzzle.hand.splice(selectedHand, 1);
    puzzle.movesUsed++;
    for (const e of result.events) puzzle.seen.add(e.type);
    hintSlot = -1;
    showEvents(result.events);
    if (goalMet(puzzle.def, puzzle.state, puzzle.seen)) {
      puzzle.done = true;
      solvedPuzzles.add(puzzle.def.id);
      save('solved', [...solvedPuzzles]);
      banner = `★ PUZZLE ${puzzle.def.id} SOLVED — ${solvedPuzzles.size}/30 ★`;
      bannerSub = 'Press R for the next puzzle.';
      message = '';
    } else if (puzzle.movesUsed >= puzzle.def.maxMoves) {
      puzzle.done = true;
      banner = 'OUT OF PLAYS';
      bannerSub = `${targetText(puzzle.def)}. Press R to retry, H for a solver hint.`;
    } else {
      message = `${puzzle.def.maxMoves - puzzle.movesUsed} plays left — ${targetText(puzzle.def)}.`;
    }
    selectedHand = Math.min(selectedHand, Math.max(0, puzzle.hand.length - 1));
    return;
  }
  if (!session || session.over || session.turn !== 0) return;
  const events = duelStep(session, {
    handIndex: selectedHand, card: cardId, slot, pole: selectedPole,
  });
  if (events.length === 0) {
    message = 'Cannot play there — slot taken or not enough energy.';
    return;
  }
  hintSlot = -1;
  showEvents(events);
  selectedHand = Math.min(selectedHand, Math.max(0, session.hands[0].length - 1));
  message = session.over ? '' : 'Rival is thinking…';
  checkDuelEnd();
  maybeAiTurn();
}

function passTurn() {
  if (mode === 'puzzle' || !session || session.over || session.turn !== 0) return;
  const events = duelStep(session, null);
  showEvents(events);
  message = 'Passed: +2⚡ banked.';
  checkDuelEnd();
  maybeAiTurn();
}

function solverHint() {
  if (mode !== 'puzzle' || puzzle.done) {
    message = 'Hints come from the puzzle solver — try PUZZLE mode (1).';
    return;
  }
  const def = puzzle.def;
  const remaining = {
    ringOuts: Math.max(0, (def.target.ringOuts || 0) - puzzle.state.ringOuts[0]),
    score: Math.max(0, (def.target.score || 0) - puzzle.state.scores[0]),
    locks: Math.max(0, (def.target.locks || 0) - puzzle.state.locksMade[0]),
    event: def.target.event && !puzzle.seen.has(def.target.event) ? def.target.event : undefined,
  };
  const setup = [];
  puzzle.state.board.forEach((cell, slot) => {
    if (cell) setup.push({ card: cell.card, owner: cell.owner, pole: cell.pole, slot, locked: cell.locked, wardUsed: cell.wardUsed });
  });
  const result = solvePuzzle({
    setup, hand: puzzle.hand.slice(), energy: puzzle.state.energy[0],
    target: remaining, maxMoves: def.maxMoves - puzzle.movesUsed,
  });
  if (result.solvable && result.solution.length > 0) {
    const move = result.solution[0];
    selectedHand = move.handIndex;
    selectedPole = move.pole;
    hintSlot = move.slot;
    message = `Solver: play ${cardById(move.card).name} as ${move.pole} on the marked slot.`;
  } else {
    message = 'Solver: no solution from here — press R to reset the puzzle.';
  }
}

// --- view construction ---------------------------------------------------------
function buildView() {
  const state = currentState();
  const view = {
    mode, state, hand: currentHand(), selectedHand, selectedPole,
    hoverSlot, hintSlot, ledger, labels, arrows, message, banner, bannerSub,
    muted, campaign, collectionFound: collectionCount(collection),
    headline: '', panelTitle: '', panelSub: '', panelBig: '', handLabel: undefined,
    shot: Boolean(shot),
  };
  if (mode === 'puzzle') {
    view.headline = `Solved ${solvedPuzzles.size}/30 — solver-verified`;
    view.panelTitle = `PUZZLE ${puzzle.def.id}/30 — ${puzzle.def.name}`;
    view.panelSub = `${targetText(puzzle.def)} • plays used ${puzzle.movesUsed}/${puzzle.def.maxMoves}`;
    view.panelBig = `${solvedPuzzles.size}/30`;
    view.handLabel = 'PUZZLE HAND — click a card, F flips N/S, H asks the solver';
  } else if (mode === 'duel') {
    const arena = ARENAS_5[arenaIndex];
    const rival = AI_RIVALS_5[arena.tier - 1];
    view.headline = `Arena ${arenaIndex + 1}/5 — ${arena.name}`;
    view.panelTitle = `vs ${rival.name} (AI TIER ${arena.tier})`;
    view.panelSub = `${rival.style} ${arena.blurb}`;
    view.panelBig = `TURN ${Math.floor(session.plies / 2) + 1}`;
  } else if (mode === 'daily') {
    view.headline = `Daily seed ${dailySeed()} — target ${session.dailyTarget}`;
    view.panelTitle = 'DAILY SEED — vs Chain Tactician (AI TIER 3)';
    view.panelSub = 'Same decks for everyone today. Final score chase.';
    view.panelBig = `TURN ${Math.floor(session.plies / 2) + 1}`;
  } else if (mode === 'arena') {
    const rival = AI_RIVALS_5[session.tier - 1];
    view.headline = `Endless arena — wave ${wave}, carry ${carryScore}`;
    view.panelTitle = `WAVE ${wave} — vs ${rival.name} (AI TIER ${session.tier})`;
    view.panelSub = 'Win to advance. Rival tier and field rules keep rising.';
    view.panelBig = `WAVE ${wave}`;
  }
  return view;
}

// --- deterministic screenshot scenes -------------------------------------------
function shotCell(card, owner, pole, locked) {
  const cell = makeCell(card, owner, pole);
  if (locked) cell.locked = true;
  return cell;
}

function setupShot(name) {
  if (name === 'cover') {
    mode = 'duel';
    arenaIndex = 4;
    campaign = 4;
    collection = collection.map((_, i) => i < 29);
    session = createDuel(seed, { tier: 5, rules: ARENAS_5[4].rules });
    const s = newState(ARENAS_5[4].rules);
    s.board = [
      shotCell(4, 0, 'S', true), shotCell(21, 1, 'N', true), shotCell(26, 1, 'N'), shotCell(34, 0, 'S'),
      shotCell(8, 1, 'S'), shotCell(16, 0, 'N'), shotCell(2, 1, 'N'), null,
      shotCell(20, 0, 'N'), shotCell(32, 1, 'S', true), shotCell(27, 0, 'N', true), shotCell(14, 1, 'S'),
    ];
    s.scores = [24, 18];
    s.energy = [7, 4];
    s.ringOuts = [3, 2];
    session.state = s;
    session.hands[0] = [5, 17, 23, 29];
    session.plies = 16;
    selectedHand = 1;
    selectedPole = 'N';
    message = 'Cascade! The Lancer shoves two rivals — one rings out.';
    ledger = [
      { type: 'POLARITY_SWAP', text: 'POLARITY SWAP — Mirror Duchess flips a pole' },
      { type: 'REPEL', text: 'REPEL — Perihelion Knight shoves the chain' },
      { type: 'SLINGSHOT', text: 'SLINGSHOT — far card flies one extra cell' },
      { type: 'RING_OUT', text: 'RING-OUT +4 — Helix Runner off the rim' },
      { type: 'CASCADE', text: 'CASCADE ×3 +1 — three cards moved at once' },
      { type: 'FLUX_LOCK', text: 'FLUX LOCK +1 — opposite poles attract' },
      { type: 'INDUCTION', text: 'INDUCTION +1⚡ — Dynamo Saint harvests the shift' },
    ];
    // Badges ride each slot's top edge (renderer anchors dy<=0 there),
    // so no reaction label ever covers a card name on the cover.
    labels = [
      { type: 'RING_OUT', text: 'RING-OUT +4', slot: 7, t0: 0, dy: 0, dx: -38 },
      { type: 'CASCADE', text: 'CASCADE ×3', slot: 5, t0: 0, dy: 0, dx: 16 },
      { type: 'FLUX_LOCK', text: 'FLUX LOCK +1', slot: 10, t0: 0, dy: 0 },
      { type: 'INDUCTION', text: 'INDUCTION +1⚡', slot: 4, t0: 0, dy: 0, dx: 4 },
    ];
    arrows = [{ fromSlot: 5, toSlot: 7, dx: 1, dy: 0, offBoard: true }];
  } else if (name === 'puzzle') {
    mode = 'puzzle';
    solvedPuzzles = new Set(PUZZLES_30.slice(0, 27).map((p) => p.id));
    campaign = 3;
    collection = collection.map((_, i) => i < 31);
    startPuzzle(29); // the finale: cascade row + locked rim card
    const solution = solvePuzzle(puzzle.def);
    if (solution.solution.length > 0) {
      selectedHand = solution.solution[0].handIndex;
      selectedPole = solution.solution[0].pole;
      hintSlot = solution.solution[0].slot;
    }
    message = 'Solver hint marked — the Mirror does double duty here.';
    ledger = [
      { type: 'RING_OUT', text: `TARGET: ${targetText(puzzle.def)}` },
      { type: 'FLUX_LOCK', text: 'Every puzzle BFS-proven solvable' },
      { type: 'CASCADE', text: 'Cascade the top row for the first ring-out' },
      { type: 'POLARITY_SWAP', text: 'Mirror-swap the flux-locked rim card' },
    ];
    labels = [{ type: 'RING_OUT', text: 'SOLVED 27/30', slot: 7, t0: 0, dy: 0, dx: -38 }];
  } else if (name === 'duel') {
    mode = 'duel';
    arenaIndex = 4;
    campaign = 4;
    collection = collection.map((_, i) => i < 33);
    session = createDuel(777, { tier: 5, rules: ARENAS_5[4].rules });
    ledger = [];
    for (let i = 0; i < 11 && !session.over; i++) {
      const events = aiStep(session, session.turn === 0 ? 4 : 5);
      for (const e of events) {
        if (e.type !== 'PLACE') ledger.push({ type: e.type, text: e.label });
      }
    }
    session.turn = 0;
    session.state.energy[0] = 2;
    selectedHand = 0;
    selectedPole = 'S';
    message = 'Low energy, board crowded — the Fluxmaster is pressing.';
    labels = [
      { type: 'CASCADE', text: 'CASCADE ×3', slot: 6, t0: 0, dy: 0 },
      { type: 'PIN', text: 'PIN', slot: 4, t0: 0, dy: 0 },
    ];
    arrows = [{ fromSlot: 6, toSlot: 4, dx: -1, dy: 0, offBoard: false }];
  } else if (name === 'victory') {
    mode = 'arena';
    wave = 7;
    carryScore = 214;
    campaign = 5;
    collection = collection.map(() => true);
    session = createArenaWave(seed, 7, carryScore);
    session.state.scores = [38, 21];
    session.state.energy = [6, 3];
    message = 'Wave 7 cleared. Collection complete: 36/36.';
    ledger = [
      { type: 'RING_OUT', text: 'RING-OUT +6 — The Last Lighthouse off the rim' },
      { type: 'OVERCHARGE', text: 'OVERCHARGE +2 — locked pair at power 11' },
      { type: 'CASCADE', text: 'CASCADE ×4 +2 — the whole row moved' },
    ];
    labels = [];
    arrows = [];
  }
}

// --- input ----------------------------------------------------------------------
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
canvas.width = VIEW_W;
canvas.height = VIEW_H;

function resize() {
  const scale = Math.min(innerWidth / VIEW_W, innerHeight / VIEW_H);
  canvas.style.width = `${Math.floor(VIEW_W * scale)}px`;
  canvas.style.height = `${Math.floor(VIEW_H * scale)}px`;
}
addEventListener('resize', resize);
resize();

function toLogical(event) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: (event.clientX - rect.left) / rect.width * VIEW_W,
    y: (event.clientY - rect.top) / rect.height * VIEW_H,
  };
}

function handleClick(x, y) {
  const hit = hitTest(x, y);
  if (!hit) return;
  if (hit.kind === 'chip') setMode(hit.mode);
  else if (hit.kind === 'hand') {
    if (currentHand()[hit.index] !== undefined) {
      if (selectedHand === hit.index) selectedPole = selectedPole === 'N' ? 'S' : 'N';
      selectedHand = hit.index;
    }
  } else if (hit.kind === 'slot') playAtSlot(hit.slot);
  else if (hit.kind === 'button') {
    if (hit.id === 'flip') selectedPole = selectedPole === 'N' ? 'S' : 'N';
    else if (hit.id === 'hint') solverHint();
    else if (hit.id === 'restart') restart();
    else if (hit.id === 'sound') { muted = !muted; save('muted', muted); }
  }
}

canvas.addEventListener('click', (event) => {
  const { x, y } = toLogical(event);
  handleClick(x, y);
});
canvas.addEventListener('mousemove', (event) => {
  const { x, y } = toLogical(event);
  const hit = hitTest(x, y);
  hoverSlot = hit && hit.kind === 'slot' ? hit.slot : -1;
});

addEventListener('keydown', (event) => {
  const key = event.key.toLowerCase();
  if (key === '1') setMode('puzzle');
  else if (key === '2') setMode('duel');
  else if (key === '3') setMode('daily');
  else if (key === '4') setMode('arena');
  else if (key === 'f') selectedPole = selectedPole === 'N' ? 'S' : 'N';
  else if (key === 'r') restart();
  else if (key === 'h') solverHint();
  else if (key === 'm') { muted = !muted; save('muted', muted); }
  else if (key === 'p') passTurn();
  else if (key === 'a' && mode === 'duel') {
    arenaIndex = (arenaIndex + 1) % (Math.min(campaign, 4) + 1);
    startDuel();
  } else if (key === 'enter' && mode === 'puzzle' && puzzle.done) restart();
});

// --- boot + render loop -----------------------------------------------------------
if (shot) setupShot(shot);
else setMode('duel');

function frame(now) {
  const view = buildView();
  if (shot === 'victory') {
    view.overlay = 'victory';
    view.overlaySub = 'Wave 7 clear • carry 214 • all 36 two-faced cards catalogued';
  }
  draw(ctx, view, now);
  const status = document.getElementById('status');
  if (status) {
    status.textContent = `${view.headline}. You ${view.state.scores[0]}, rival ${view.state.scores[1]}. ${message}`;
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Playtest / inspection hook (also handy for curious players in devtools).
window.FLUXFALL = {
  view: buildView,
  click: handleClick,
  setMode,
  summary() {
    const v = buildView();
    return {
      mode, headline: v.headline, scores: v.state.scores, energy: v.state.energy,
      hand: v.hand, selectedHand, selectedPole, banner,
      solved: solvedPuzzles.size, campaign,
      collection: collectionCount(collection),
      board: v.state.board.map((c) => (c ? `${c.card}${c.pole}${c.owner}` : null)),
    };
  },
};
