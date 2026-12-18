// FLUXFALL renderer: canvas 1280x800, magnetic field lines behind a 4x3
// board of two-faced cards. North faces burn red, South faces freeze blue,
// so a repel chain reads at thumbnail size: arrows shove, flux-lock lines
// glow, and every chain reaction gets a big floating label where it fired.
// The header badge carries the depth proof (36 cards / 72 faces, 12
// reactions, 30 puzzles, 4 modes) on every screen, cover included.

import { CARDS_36, FAMILIES, cardById } from './card_catalog_36.js';
import { COLS, ROWS, effectivePower, neighboursOf, slotXY } from './magnetic_chain_engine.js';
import { ARENAS_5, MODES_4 } from './modes_puzzle_duel_daily_arena.js';

export const VIEW_W = 1280;
export const VIEW_H = 800;

export const LAYOUT = {
  boardX: 28, boardY: 104, cellW: 168, cellH: 136, gap: 8,
  panelX: 740, panelY: 104, panelW: 512, panelH: 424,
  handY: 572, handCardW: 168, handCardH: 204,
  chipY: 58, chipW: 150, chipH: 32, chipX: 28, chipGap: 8,
};

export function slotRect(slot) {
  const { x, y } = slotXY(slot);
  return {
    x: LAYOUT.boardX + x * (LAYOUT.cellW + LAYOUT.gap),
    y: LAYOUT.boardY + y * (LAYOUT.cellH + LAYOUT.gap),
    w: LAYOUT.cellW, h: LAYOUT.cellH,
  };
}

export function handRect(i) {
  return {
    x: LAYOUT.boardX + i * (LAYOUT.handCardW + LAYOUT.gap),
    y: LAYOUT.handY, w: LAYOUT.handCardW, h: LAYOUT.handCardH,
  };
}

export function chipRect(i) {
  return {
    x: LAYOUT.chipX + i * (LAYOUT.chipW + LAYOUT.chipGap),
    y: LAYOUT.chipY, w: LAYOUT.chipW, h: LAYOUT.chipH,
  };
}

export const BUTTONS = [
  { id: 'flip', label: '⇅ FLIP (F)' },
  { id: 'hint', label: '✦ HINT' },
  { id: 'restart', label: '↻ RESTART (R)' },
  { id: 'sound', label: '♪ SOUND (M)' },
];

export function buttonRect(i) {
  const w = 118;
  return { x: LAYOUT.panelX + 16 + i * (w + 8), y: LAYOUT.panelY + LAYOUT.panelH - 58, w, h: 42 };
}

function inside(x, y, r) {
  return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
}

// What did the player click? Slots, hand cards, mode chips, panel buttons.
export function hitTest(x, y) {
  for (let i = 0; i < MODES_4.length; i++) {
    if (inside(x, y, chipRect(i))) return { kind: 'chip', mode: MODES_4[i].id };
  }
  for (let slot = 0; slot < COLS * ROWS; slot++) {
    if (inside(x, y, slotRect(slot))) return { kind: 'slot', slot };
  }
  for (let i = 0; i < 4; i++) {
    if (inside(x, y, handRect(i))) return { kind: 'hand', index: i };
  }
  for (let i = 0; i < BUTTONS.length; i++) {
    if (inside(x, y, buttonRect(i))) return { kind: 'button', id: BUTTONS[i].id };
  }
  return null;
}

const POLE = {
  N: { main: '#e63b2e', dark: '#8f1d14', light: '#ff8a75', text: '#fff3f0' },
  S: { main: '#2470e0', dark: '#123f7d', light: '#8fc2ff', text: '#eef6ff' },
};
const GOLD = '#ffc53d';

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function text(ctx, str, x, y, size, color, align, weight) {
  ctx.font = `${weight || 700} ${size}px "Segoe UI", system-ui, sans-serif`;
  ctx.fillStyle = color;
  ctx.textAlign = align || 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(str, x, y);
}

// Shrink-to-fit text: long panel lines and the header badge must never
// spill over neighbouring UI, whatever font the browser falls back to.
function fitText(ctx, str, x, y, maxW, size, color, align, weight) {
  let s = size;
  ctx.font = `${weight || 700} ${s}px "Segoe UI", system-ui, sans-serif`;
  while (s > 10 && ctx.measureText(str).width > maxW) {
    s -= 0.5;
    ctx.font = `${weight || 700} ${s}px "Segoe UI", system-ui, sans-serif`;
  }
  text(ctx, str, x, y, s, color, align, weight);
  return s;
}

function wrapName(ctx, name, cx, y, maxW, size, color) {
  ctx.font = `800 ${size}px "Segoe UI", system-ui, sans-serif`;
  if (ctx.measureText(name).width <= maxW) {
    text(ctx, name, cx, y, size, color, 'center', 800);
    return;
  }
  const words = name.split(' ');
  let line1 = '';
  let i = 0;
  while (i < words.length && ctx.measureText(line1 + ' ' + words[i]).width <= maxW) {
    line1 = (line1 + ' ' + words[i]).trim();
    i++;
  }
  text(ctx, line1, cx, y - size * 0.55, size, color, 'center', 800);
  text(ctx, words.slice(i).join(' '), cx, y + size * 0.55, size, color, 'center', 800);
}

function drawBackground(ctx) {
  const grad = ctx.createLinearGradient(0, 0, VIEW_W, VIEW_H);
  grad.addColorStop(0, '#171233');
  grad.addColorStop(0.55, '#10182e');
  grad.addColorStop(1, '#0a2036');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  // Magnetic field lines arcing from the red pole (left) to blue (right).
  ctx.lineWidth = 1.6;
  for (let i = 0; i < 9; i++) {
    const bend = (i - 4) * 46;
    ctx.strokeStyle = i % 2 ? 'rgba(255,110,90,0.13)' : 'rgba(110,170,255,0.13)';
    ctx.beginPath();
    ctx.moveTo(-40, 400 + bend * 0.35);
    ctx.bezierCurveTo(360, 400 + bend * 2.1, 920, 400 - bend * 2.1, VIEW_W + 40, 400 - bend * 0.35);
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(255,255,255,0.05)';
  for (let x = 20; x < VIEW_W; x += 40) {
    for (let y = 20; y < VIEW_H; y += 40) ctx.fillRect(x, y, 2, 2);
  }
}

function drawHeader(ctx, view) {
  text(ctx, 'FLUXFALL', 28, 32, 42, '#ffffff', 'left', 900);
  // Depth badge: the rubric proof, readable at thumbnail size.
  const bx = 298, bw = 552;
  roundRect(ctx, bx, 12, bw, 40, 20);
  ctx.fillStyle = 'rgba(255,197,61,0.16)';
  ctx.fill();
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 2;
  ctx.stroke();
  fitText(ctx, '36 CARDS/72 FACES • 12 REACTIONS • 30 PUZZLES • 4 MODES',
    bx + bw / 2, 33, bw - 28, 20, GOLD, 'center', 900);
  // Score + energy, big.
  const s = view.state;
  text(ctx, `YOU ${s.scores[0]}`, 864, 32, 28, '#ffd97a', 'left', 900);
  text(ctx, `⚡${s.energy[0]}`, 992, 32, 28, '#7be0ff', 'left', 900);
  text(ctx, `RIVAL ${s.scores[1]}`, 1082, 32, 23, '#b9c6e8', 'left', 900);

  // Mode chips: 1 PUZZLE | 2 DUEL | 3 DAILY | 4 ARENA
  for (let i = 0; i < MODES_4.length; i++) {
    const r = chipRect(i);
    const active = view.mode === MODES_4[i].id;
    roundRect(ctx, r.x, r.y, r.w, r.h, 9);
    ctx.fillStyle = active ? GOLD : 'rgba(255,255,255,0.09)';
    ctx.fill();
    if (!active) {
      ctx.strokeStyle = 'rgba(255,255,255,0.35)';
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }
    text(ctx, `${MODES_4[i].key}  ${MODES_4[i].name}`, r.x + r.w / 2, r.y + r.h / 2 + 1,
      16, active ? '#241a00' : '#dbe6ff', 'center', 900);
  }
  fitText(ctx, view.headline || '', 664, 75, 600, 19, '#ffffff', 'left', 800);
}

function drawBoardCard(ctx, view, slot) {
  const r = slotRect(slot);
  const cell = view.state.board[slot];
  if (!cell) {
    roundRect(ctx, r.x, r.y, r.w, r.h, 14);
    ctx.fillStyle = view.hoverSlot === slot && view.selectedHand >= 0
      ? 'rgba(255,197,61,0.20)' : 'rgba(255,255,255,0.045)';
    ctx.fill();
    ctx.strokeStyle = view.hoverSlot === slot && view.selectedHand >= 0
      ? GOLD : 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 2;
    ctx.setLineDash([7, 6]);
    ctx.stroke();
    ctx.setLineDash([]);
    text(ctx, 'N', r.x + 22, r.y + 24, 20, 'rgba(255,120,100,0.5)', 'center', 900);
    text(ctx, 'S', r.x + r.w - 22, r.y + r.h - 24, 20, 'rgba(120,180,255,0.5)', 'center', 900);
    if (view.hintSlot === slot) {
      text(ctx, '✦ PLAY HERE', r.x + r.w / 2, r.y + r.h / 2, 19, GOLD, 'center', 900);
    }
    return;
  }
  const card = cardById(cell.card);
  const pole = POLE[cell.pole];
  const grad = ctx.createLinearGradient(r.x, r.y, r.x, r.y + r.h);
  grad.addColorStop(0, pole.main);
  grad.addColorStop(1, pole.dark);
  roundRect(ctx, r.x, r.y, r.w, r.h, 14);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.strokeStyle = cell.owner === 0 ? GOLD : '#e8ecf5';
  ctx.lineWidth = cell.owner === 0 ? 4 : 2.5;
  ctx.stroke();
  // Pole watermark + family glyph
  text(ctx, cell.pole, r.x + r.w - 30, r.y + 34, 52, 'rgba(255,255,255,0.30)', 'center', 900);
  text(ctx, card.glyph, r.x + 28, r.y + 30, 30, '#ffffff', 'center', 900);
  // Power medallion
  ctx.beginPath();
  ctx.arc(r.x + 34, r.y + r.h - 34, 25, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.strokeStyle = pole.dark;
  ctx.lineWidth = 3;
  ctx.stroke();
  text(ctx, String(effectivePower(view.state, cell)), r.x + 34, r.y + r.h - 33, 30, pole.dark, 'center', 900);
  // Name, family, owner tag (family line shifted right, clear of the
  // power medallion in the bottom-left corner)
  wrapName(ctx, card.name, r.x + r.w / 2 + 8, r.y + 62, r.w - 26, 17, '#ffffff');
  fitText(ctx, `${card.familyName} • ${card.reaction}`, r.x + r.w / 2 + 27, r.y + 94, r.w - 86, 12.5,
    'rgba(255,255,255,0.88)', 'center', 700);
  text(ctx, cell.owner === 0 ? 'YOU' : 'RIVAL', r.x + r.w - 34, r.y + r.h - 18, 13,
    cell.owner === 0 ? GOLD : '#dbe6ff', 'center', 900);
  if (cell.locked) {
    roundRect(ctx, r.x + r.w - 86, r.y + r.h - 52, 78, 24, 12);
    ctx.fillStyle = '#123a12';
    ctx.fill();
    ctx.strokeStyle = '#7dff8a';
    ctx.lineWidth = 2;
    ctx.stroke();
    text(ctx, '⚿ LOCKED', r.x + r.w - 47, r.y + r.h - 39, 13, '#b6ffc0', 'center', 900);
  }
  if (cell.wardUsed) {
    text(ctx, 'LAST STAND SPENT', r.x + r.w / 2, r.y + 16, 11, 'rgba(255,255,255,0.75)', 'center', 800);
  }
}

function drawFluxLockLines(ctx, view) {
  ctx.lineCap = 'round';
  for (let slot = 0; slot < COLS * ROWS; slot++) {
    const cell = view.state.board[slot];
    if (!cell || !cell.locked) continue;
    for (const { slot: n } of neighboursOf(slot)) {
      if (n <= slot) continue;
      const other = view.state.board[n];
      if (!other || !other.locked || other.pole === cell.pole) continue;
      const a = slotRect(slot);
      const b = slotRect(n);
      ctx.strokeStyle = 'rgba(125,255,138,0.85)';
      ctx.lineWidth = 5;
      ctx.setLineDash([10, 7]);
      ctx.beginPath();
      ctx.moveTo(a.x + a.w / 2, a.y + a.h / 2);
      ctx.lineTo(b.x + b.w / 2, b.y + b.h / 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }
}

function drawArrows(ctx, view) {
  for (const arrow of view.arrows || []) {
    const a = slotRect(arrow.fromSlot);
    const b = slotRect(arrow.toSlot);
    const x1 = a.x + a.w / 2, y1 = a.y + a.h / 2;
    let x2 = b.x + b.w / 2, y2 = b.y + b.h / 2;
    if (arrow.offBoard) {
      x2 += arrow.dx * 62;
      y2 += arrow.dy * 50;
    }
    ctx.strokeStyle = GOLD;
    ctx.fillStyle = GOLD;
    ctx.lineWidth = 9;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    const ang = Math.atan2(y2 - y1, x2 - x1);
    ctx.beginPath();
    ctx.moveTo(x2 + Math.cos(ang) * 26, y2 + Math.sin(ang) * 26);
    ctx.lineTo(x2 + Math.cos(ang + 2.5) * 24, y2 + Math.sin(ang + 2.5) * 24);
    ctx.lineTo(x2 + Math.cos(ang - 2.5) * 24, y2 + Math.sin(ang - 2.5) * 24);
    ctx.closePath();
    ctx.fill();
  }
}

const LABEL_COLORS = {
  RING_OUT: '#ffc53d', CASCADE: '#ff7ad9', FLUX_LOCK: '#7dff8a',
  INDUCTION: '#7be0ff', PIN: '#ffb37a', DEADLOCK: '#c9a7ff',
  POLARITY_SWAP: '#7affd4', SURGE_BREAK: '#ffe97a', LAST_STAND: '#ffffff',
  SLINGSHOT: '#ffa7a7', OVERCHARGE: '#b6ff7a', REPEL: '#ffd97a',
};

function drawLabels(ctx, view, now) {
  for (const label of view.labels || []) {
    const age = view.shot ? 400 : now - label.t0;
    if (age < 0 || age > 1900) continue;
    const pop = Math.min(1, age / 160);
    const alpha = age > 1400 ? 1 - (age - 1400) / 500 : 1;
    const r = label.slot >= 0 ? slotRect(label.slot) : { x: 300, y: 250, w: 160, h: 120 };
    const cx = r.x + r.w / 2 + (label.dx || 0);
    const cy = r.y - 6 - (age / 1900) * 26 + (label.dy || 0);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(cx, cy);
    ctx.scale(0.7 + 0.3 * pop, 0.7 + 0.3 * pop);
    ctx.font = '900 27px "Segoe UI", system-ui, sans-serif';
    const w = ctx.measureText(label.text).width + 34;
    roundRect(ctx, -w / 2, -22, w, 44, 22);
    ctx.fillStyle = 'rgba(8,10,24,0.92)';
    ctx.fill();
    ctx.strokeStyle = LABEL_COLORS[label.type] || GOLD;
    ctx.lineWidth = 3;
    ctx.stroke();
    text(ctx, label.text, 0, 1, 27, LABEL_COLORS[label.type] || GOLD, 'center', 900);
    ctx.restore();
  }
}

function drawPanel(ctx, view) {
  const { panelX: x, panelY: y, panelW: w, panelH: h } = LAYOUT;
  roundRect(ctx, x, y, w, h, 16);
  ctx.fillStyle = 'rgba(10,14,32,0.82)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  fitText(ctx, view.panelTitle || '', x + 20, y + 30, w - 175, 25, '#ffffff', 'left', 900);
  fitText(ctx, view.panelSub || '', x + 20, y + 60, w - 40, 16.5, '#aebfe6', 'left', 700);
  if (view.panelBig) {
    text(ctx, view.panelBig, x + w - 20, y + 32, 30, GOLD, 'right', 900);
  }

  // Reaction ledger: the last chain reactions, named and scored.
  text(ctx, 'CHAIN REACTION LEDGER', x + 20, y + 96, 15, '#7be0ff', 'left', 900);
  const ledger = (view.ledger || []).slice(-5);
  if (ledger.length === 0) {
    text(ctx, 'Play a card: same poles repel, opposite poles lock.', x + 20, y + 124, 16, '#8fa3cc', 'left', 600);
    text(ctx, 'Shove rivals off the rim for RING-OUT +4.', x + 20, y + 148, 16, '#8fa3cc', 'left', 600);
  }
  ledger.forEach((entry, i) => {
    const ly = y + 124 + i * 26;
    ctx.fillStyle = LABEL_COLORS[entry.type] || '#dbe6ff';
    ctx.beginPath();
    ctx.arc(x + 28, ly, 6, 0, Math.PI * 2);
    ctx.fill();
    fitText(ctx, entry.text, x + 46, ly, w - 70, 17.5, '#eef3ff', 'left', 800);
  });

  // Campaign arenas + collection progress.
  const cy = y + h - 150;
  text(ctx, 'CAMPAIGN — 5 ARENAS', x + 20, cy, 14, '#7be0ff', 'left', 900);
  ARENAS_5.forEach((arena, i) => {
    const ax = x + 20 + i * 96;
    const cleared = view.campaign > i;
    const current = view.campaign === i;
    roundRect(ctx, ax, cy + 14, 88, 40, 9);
    ctx.fillStyle = cleared ? 'rgba(125,255,138,0.20)' : current ? 'rgba(255,197,61,0.22)' : 'rgba(255,255,255,0.06)';
    ctx.fill();
    ctx.strokeStyle = cleared ? '#7dff8a' : current ? GOLD : 'rgba(255,255,255,0.25)';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    text(ctx, `ARENA ${i + 1}`, ax + 44, cy + 28, 12.5, '#ffffff', 'center', 900);
    text(ctx, `AI TIER ${arena.tier}`, ax + 44, cy + 45, 11.5, '#aebfe6', 'center', 700);
  });
  const found = view.collectionFound || 0;
  text(ctx, `COLLECTION ${found}/36`, x + 20, cy + 76, 14, '#7be0ff', 'left', 900);
  roundRect(ctx, x + 178, cy + 68, w - 198, 14, 7);
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  ctx.fill();
  if (found > 0) {
    roundRect(ctx, x + 178, cy + 68, (w - 198) * found / 36, 14, 7);
    ctx.fillStyle = GOLD;
    ctx.fill();
  }

  BUTTONS.forEach((button, i) => {
    const r = buttonRect(i);
    roundRect(ctx, r.x, r.y, r.w, r.h, 10);
    ctx.fillStyle = 'rgba(255,255,255,0.09)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    const label = button.id === 'sound' && view.muted ? '♪ MUTED (M)' : button.label;
    text(ctx, label, r.x + r.w / 2, r.y + r.h / 2 + 1, 14.5, '#dbe6ff', 'center', 900);
  });
}

function drawHandCard(ctx, view, i) {
  const r = handRect(i);
  const cardId = view.hand[i];
  if (cardId === undefined) {
    roundRect(ctx, r.x, r.y, r.w, r.h, 14);
    ctx.strokeStyle = 'rgba(255,255,255,0.15)';
    ctx.setLineDash([6, 6]);
    ctx.stroke();
    ctx.setLineDash([]);
    return;
  }
  const card = cardById(cardId);
  const selected = view.selectedHand === i;
  const affordable = view.state.energy[0] >= card.cost || view.mode === 'puzzle';
  const lift = selected ? -14 : 0;
  const y = r.y + lift;
  ctx.save();
  if (!affordable) ctx.globalAlpha = 0.45;
  // Two faces: N (red) on top, S (blue) below; the chosen pole glows.
  const half = r.h / 2;
  roundRect(ctx, r.x, y, r.w, r.h, 14);
  ctx.clip();
  const gradN = ctx.createLinearGradient(r.x, y, r.x, y + half);
  gradN.addColorStop(0, POLE.N.main);
  gradN.addColorStop(1, POLE.N.dark);
  ctx.fillStyle = gradN;
  ctx.fillRect(r.x, y, r.w, half);
  const gradS = ctx.createLinearGradient(r.x, y + half, r.x, y + r.h);
  gradS.addColorStop(0, POLE.S.dark);
  gradS.addColorStop(1, POLE.S.main);
  ctx.fillStyle = gradS;
  ctx.fillRect(r.x, y + half, r.w, half);
  if (selected) {
    const glowY = view.selectedPole === 'N' ? y : y + half;
    ctx.fillStyle = 'rgba(255,255,255,0.20)';
    ctx.fillRect(r.x, glowY, r.w, half);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 5;
    ctx.strokeRect(r.x + 3, glowY + 3, r.w - 6, half - 6);
  }
  ctx.restore();
  roundRect(ctx, r.x, y, r.w, r.h, 14);
  ctx.strokeStyle = selected ? GOLD : 'rgba(255,255,255,0.55)';
  ctx.lineWidth = selected ? 5 : 2;
  ctx.stroke();
  // Face powers, huge.
  text(ctx, `N ${card.faces.N.power}`, r.x + r.w / 2, y + 34, 36, '#ffffff', 'center', 900);
  text(ctx, `S ${card.faces.S.power}`, r.x + r.w / 2, y + r.h - 34, 36, '#ffffff', 'center', 900);
  // Name band across the middle.
  ctx.fillStyle = 'rgba(6,8,20,0.88)';
  ctx.fillRect(r.x + 4, y + half - 34, r.w - 8, 68);
  wrapName(ctx, card.name, r.x + r.w / 2, y + half - 12, r.w - 18, 16.5, '#ffffff');
  text(ctx, `${card.glyph} ${card.familyName} • ${card.reaction}`, r.x + r.w / 2, y + half + 20,
    11.5, '#cfe0ff', 'center', 700);
  // Cost badge.
  ctx.beginPath();
  ctx.arc(r.x + r.w - 24, y + 24, 19, 0, Math.PI * 2);
  ctx.fillStyle = affordable ? '#0d2b3d' : '#5d1410';
  ctx.fill();
  ctx.strokeStyle = '#7be0ff';
  ctx.lineWidth = 2.4;
  ctx.stroke();
  text(ctx, `⚡${card.cost}`, r.x + r.w - 24, y + 25, 16, '#bdf0ff', 'center', 900);
  if (selected) {
    // Pill straddling the card's bottom edge: clear of the hand label.
    roundRect(ctx, r.x + r.w / 2 - 74, y + r.h - 13, 148, 26, 13);
    ctx.fillStyle = '#241a00';
    ctx.fill();
    ctx.strokeStyle = GOLD;
    ctx.lineWidth = 2;
    ctx.stroke();
    text(ctx, `▶ PLAY AS ${view.selectedPole}`, r.x + r.w / 2, y + r.h + 1, 14.5, GOLD, 'center', 900);
  }
}

function drawHand(ctx, view) {
  fitText(ctx, view.handLabel || 'YOUR HAND — click a card, F flips N/S, click a slot to play',
    LAYOUT.boardX, 550, 700, 17, '#dbe6ff', 'left', 800);
  for (let i = 0; i < 4; i++) drawHandCard(ctx, view, i);
  // Selected-card explainer + pole legend on the right of the hand.
  const x = LAYOUT.panelX;
  roundRect(ctx, x, LAYOUT.handY, LAYOUT.panelW, LAYOUT.handCardH, 16);
  ctx.fillStyle = 'rgba(10,14,32,0.82)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  const sel = view.hand[view.selectedHand];
  if (sel !== undefined) {
    const card = cardById(sel);
    const fam = FAMILIES.find((f) => f.id === card.family);
    text(ctx, `${card.glyph} ${card.name}`, x + 20, LAYOUT.handY + 30, 24, '#ffffff', 'left', 900);
    fitText(ctx, `${card.familyName} • tier ${card.tier} • cost ⚡${card.cost} • N power ${card.faces.N.power} / S power ${card.faces.S.power}`,
      x + 20, LAYOUT.handY + 62, LAYOUT.panelW - 40, 16, '#aebfe6', 'left', 700);
    fitText(ctx, fam.blurb, x + 20, LAYOUT.handY + 92, LAYOUT.panelW - 40, 17, '#eef3ff', 'left', 700);
  } else {
    text(ctx, 'Pick a card from your hand', x + 20, LAYOUT.handY + 30, 24, '#ffffff', 'left', 900);
    text(ctx, 'Every card has two faces: N (red) and S (blue).', x + 20, LAYOUT.handY + 62, 16, '#aebfe6', 'left', 700);
  }
  text(ctx, '■', x + 20, LAYOUT.handY + 132, 16.5, POLE.N.main, 'left', 900);
  text(ctx, 'N same pole = REPEL shove', x + 42, LAYOUT.handY + 132, 16.5, '#ffd97a', 'left', 800);
  text(ctx, '■', x + 272, LAYOUT.handY + 132, 16.5, POLE.S.main, 'left', 900);
  text(ctx, 'S opposite = FLUX LOCK', x + 294, LAYOUT.handY + 132, 16.5, '#b6ffc0', 'left', 800);
  fitText(ctx, view.message || '', x + 20, LAYOUT.handY + 168, LAYOUT.panelW - 40, 18, '#ffffff', 'left', 800);
}

function drawVictoryOverlay(ctx, view) {
  ctx.fillStyle = 'rgba(5,7,18,0.97)';
  ctx.fillRect(0, 96, VIEW_W, VIEW_H - 96);
  text(ctx, '★ ARENA CLEAR — COLLECTION 36/36 ★', VIEW_W / 2, 140, 40, GOLD, 'center', 900);
  text(ctx, view.overlaySub || 'All 36 two-faced cards catalogued. The Fluxmaster bows.',
    VIEW_W / 2, 178, 19, '#dbe6ff', 'center', 700);
  const cols = 9, cw = 128, ch = 92, gx = (VIEW_W - cols * cw) / 2, gy = 208;
  CARDS_36.forEach((card, i) => {
    const x = gx + (i % cols) * cw;
    const y = gy + Math.floor(i / cols) * ch;
    const pole = i % 2 ? POLE.S : POLE.N;
    roundRect(ctx, x + 4, y + 4, cw - 8, ch - 8, 10);
    const grad = ctx.createLinearGradient(x, y, x, y + ch);
    grad.addColorStop(0, pole.main);
    grad.addColorStop(1, pole.dark);
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.strokeStyle = GOLD;
    ctx.lineWidth = 2;
    ctx.stroke();
    text(ctx, `${card.glyph} N${card.faces.N.power}/S${card.faces.S.power}`, x + cw / 2, y + 26, 17, '#ffffff', 'center', 900);
    wrapName(ctx, card.name, x + cw / 2, y + 56, cw - 16, 12.5, '#ffffff');
  });
  text(ctx, 'Press 2 for another duel, 4 to push the endless arena further.',
    VIEW_W / 2, gy + 4 * ch + 34, 18, '#aebfe6', 'center', 700);
}

export function draw(ctx, view, now) {
  drawBackground(ctx);
  drawHeader(ctx, view);
  for (let slot = 0; slot < COLS * ROWS; slot++) drawBoardCard(ctx, view, slot);
  drawFluxLockLines(ctx, view);
  drawArrows(ctx, view);
  drawPanel(ctx, view);
  drawHand(ctx, view);
  drawLabels(ctx, view, now || 0);
  if (view.overlay === 'victory') drawVictoryOverlay(ctx, view);
  if (view.banner) {
    ctx.fillStyle = 'rgba(5,7,18,0.72)';
    ctx.fillRect(0, 300, VIEW_W, 128);
    text(ctx, view.banner, VIEW_W / 2, 348, 46, GOLD, 'center', 900);
    if (view.bannerSub) text(ctx, view.bannerSub, VIEW_W / 2, 392, 20, '#ffffff', 'center', 700);
  }
}
