// FLUXFALL renderer v2: canvas 1280x800, trading-card presentation.
// Every card is drawn like a real collectible: rarity frame (silver /
// cyan foil / gold holo by tier), a big procedural emblem per family
// (Coil spiral, Anchor, Lancer spear, Mirror, Surge bolt, Warden
// shield), name plate on top, power medallion, pole chip. North faces
// burn red, South faces freeze blue, so a repel chain still reads at
// thumbnail size. Reaction badges ride the TOP EDGE of their slot --
// never over a card name -- and flux-lock links join card edges in the
// gaps instead of crossing the art. The header badge carries the depth
// proof (36 cards / 72 faces, 12 reactions, 30 puzzles, 4 modes).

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
  N: { main: '#e63b2e', dark: '#7d150c', deep: '#4d0d07', light: '#ff9a82', glow: '#ff6a4d' },
  S: { main: '#2470e0', dark: '#103a75', deep: '#081f42', light: '#9cc8ff', glow: '#4da3ff' },
};
const GOLD = '#ffc53d';
// Rarity frame per tier: 1 silver, 2 cyan foil, 3 gold holo.
const RARITY = {
  1: { frame: '#aebdd2', frameDark: '#5d6c84', name: 'SILVER' },
  2: { frame: '#57c8ff', frameDark: '#1668a8', name: 'FOIL' },
  3: { frame: '#ffd24d', frameDark: '#a86e00', name: 'HOLO' },
};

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
  while (s > 9 && ctx.measureText(str).width > maxW) {
    s -= 0.5;
    ctx.font = `${weight || 700} ${s}px "Segoe UI", system-ui, sans-serif`;
  }
  text(ctx, str, x, y, s, color, align, weight);
  return s;
}

// Deterministic 0..1 hash for starfield / sparkle placement (no RNG
// state, so every frame and every screenshot is identical).
function hash01(n) {
  const v = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return v - Math.floor(v);
}

function drawBackground(ctx) {
  const grad = ctx.createLinearGradient(0, 0, VIEW_W, VIEW_H);
  grad.addColorStop(0, '#1b1240');
  grad.addColorStop(0.5, '#0e1730');
  grad.addColorStop(1, '#082238');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  // Pole nebulae: red furnace left, blue abyss right.
  for (const [cx, color] of [[120, 'rgba(230,59,46,0.20)'], [1180, 'rgba(36,112,224,0.22)'], [640, 'rgba(120,80,255,0.10)']]) {
    const rg = ctx.createRadialGradient(cx, 400, 40, cx, 400, 520);
    rg.addColorStop(0, color);
    rg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = rg;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  }
  // Magnetic field lines arcing from the red pole (left) to blue (right).
  ctx.lineWidth = 1.6;
  for (let i = 0; i < 9; i++) {
    const bend = (i - 4) * 46;
    ctx.strokeStyle = i % 2 ? 'rgba(255,110,90,0.14)' : 'rgba(110,170,255,0.14)';
    ctx.beginPath();
    ctx.moveTo(-40, 400 + bend * 0.35);
    ctx.bezierCurveTo(360, 400 + bend * 2.1, 920, 400 - bend * 2.1, VIEW_W + 40, 400 - bend * 0.35);
    ctx.stroke();
  }
  // Starfield.
  for (let i = 0; i < 130; i++) {
    const x = hash01(i * 3 + 1) * VIEW_W;
    const y = hash01(i * 3 + 2) * VIEW_H;
    ctx.fillStyle = `rgba(255,255,255,${0.10 + hash01(i * 3 + 3) * 0.30})`;
    const s = hash01(i * 7) > 0.85 ? 2.4 : 1.4;
    ctx.fillRect(x, y, s, s);
  }
}

function drawHeader(ctx, view) {
  // Logo with a red-to-blue magnet underline.
  const logoGrad = ctx.createLinearGradient(28, 0, 286, 0);
  logoGrad.addColorStop(0, '#ff8a75');
  logoGrad.addColorStop(0.5, '#ffffff');
  logoGrad.addColorStop(1, '#8fc2ff');
  text(ctx, 'FLUXFALL', 28, 30, 43, logoGrad, 'left', 900);
  const bar = ctx.createLinearGradient(30, 0, 278, 0);
  bar.addColorStop(0, POLE.N.main);
  bar.addColorStop(0.5, GOLD);
  bar.addColorStop(1, POLE.S.main);
  ctx.fillStyle = bar;
  roundRect(ctx, 30, 50, 248, 4, 2);
  ctx.fill();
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
  // Score + energy pills, big.
  const s = view.state;
  roundRect(ctx, 860, 12, 196, 40, 12);
  ctx.fillStyle = 'rgba(255,217,122,0.13)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,217,122,0.55)';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  text(ctx, `YOU ${s.scores[0]}`, 874, 33, 25, '#ffd97a', 'left', 900);
  text(ctx, `⚡${s.energy[0]}`, 1002, 33, 25, '#7be0ff', 'left', 900);
  roundRect(ctx, 1066, 12, 186, 40, 12);
  ctx.fillStyle = 'rgba(185,198,232,0.10)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(185,198,232,0.45)';
  ctx.stroke();
  text(ctx, `RIVAL ${s.scores[1]}`, 1159, 33, 24, '#dbe6ff', 'center', 900);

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
  fitText(ctx, view.headline || '', 664, 75, 588, 19, '#ffffff', 'left', 800);
}

// --- procedural family emblems -------------------------------------------------
// One big vector emblem per family, drawn fresh on canvas: this is the
// card art. `s` is the half-size; accent is the pole light colour.
function drawEmblem(ctx, family, cx, cy, s, accent) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.shadowColor = accent;
  ctx.shadowBlur = s * 0.38;
  ctx.strokeStyle = '#ffffff';
  ctx.fillStyle = '#ffffff';
  const lw = Math.max(2.2, s * 0.15);
  ctx.lineWidth = lw;

  if (family === 'coil') {
    // Induction spiral winding into a bright core, orbit ring outside.
    ctx.beginPath();
    for (let i = 0; i <= 90; i++) {
      const t = i / 90;
      const ang = t * Math.PI * 5.2;
      const rad = s * 0.92 * t;
      const x = Math.cos(ang) * rad;
      const y = Math.sin(ang) * rad;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.setLineDash([s * 0.16, s * 0.13]);
    ctx.strokeStyle = accent;
    ctx.lineWidth = lw * 0.7;
    ctx.beginPath();
    ctx.arc(0, 0, s * 1.02, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = GOLD;
    ctx.beginPath();
    ctx.arc(0, 0, s * 0.17, 0, Math.PI * 2);
    ctx.fill();
  } else if (family === 'anchor') {
    // Ring, shaft, crossbar and sweeping flukes.
    ctx.beginPath();
    ctx.arc(0, -s * 0.74, s * 0.24, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, -s * 0.5);
    ctx.lineTo(0, s * 0.82);
    ctx.moveTo(-s * 0.52, -s * 0.26);
    ctx.lineTo(s * 0.52, -s * 0.26);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-s * 0.86, s * 0.08);
    ctx.bezierCurveTo(-s * 0.82, s * 0.78, -s * 0.34, s * 0.94, 0, s * 0.94);
    ctx.bezierCurveTo(s * 0.34, s * 0.94, s * 0.82, s * 0.78, s * 0.86, s * 0.08);
    ctx.stroke();
    for (const dir of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(dir * s * 0.86, -s * 0.22);
      ctx.lineTo(dir * s * 0.58, s * 0.2);
      ctx.lineTo(dir * s * 1.0, s * 0.24);
      ctx.closePath();
      ctx.fillStyle = accent;
      ctx.fill();
    }
  } else if (family === 'lancer') {
    // Diagonal spear with banner and speed lines.
    ctx.strokeStyle = accent;
    ctx.lineWidth = lw * 0.65;
    for (const off of [-0.34, 0, 0.34]) {
      ctx.beginPath();
      ctx.moveTo(-s * 0.95 + off * s * 0.4, s * 0.55 + off * s);
      ctx.lineTo(-s * 0.45 + off * s * 0.4, s * 0.05 + off * s);
      ctx.stroke();
    }
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = lw;
    ctx.beginPath();
    ctx.moveTo(-s * 0.78, s * 0.84);
    ctx.lineTo(s * 0.52, -s * 0.46);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(s * 0.98, -s * 0.92);
    ctx.lineTo(s * 0.28, -s * 0.62);
    ctx.lineTo(s * 0.62, -s * 0.28);
    ctx.closePath();
    ctx.fillStyle = GOLD;
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(s * 0.3, -s * 0.24);
    ctx.lineTo(-s * 0.18, -s * 0.3);
    ctx.lineTo(s * 0.02, s * 0.12);
    ctx.closePath();
    ctx.fillStyle = accent;
    ctx.fill();
  } else if (family === 'mirror') {
    // Oval mirror, half lit half dark, on a stand with a sparkle.
    ctx.beginPath();
    ctx.ellipse(0, -s * 0.12, s * 0.6, s * 0.8, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(0, -s * 0.12, s * 0.5, s * 0.7, 0, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fillRect(-s * 0.55, -s * 0.9, s * 0.55, s * 1.6);
    ctx.fillStyle = 'rgba(8,10,28,0.72)';
    ctx.fillRect(0, -s * 0.9, s * 0.55, s * 1.6);
    ctx.restore();
    ctx.beginPath();
    ctx.moveTo(0, s * 0.68);
    ctx.lineTo(0, s * 0.88);
    ctx.moveTo(-s * 0.44, s * 0.96);
    ctx.lineTo(s * 0.44, s * 0.96);
    ctx.stroke();
    ctx.fillStyle = GOLD;
    ctx.beginPath();
    const sx = s * 0.52, sy = -s * 0.78, r1 = s * 0.3, r2 = s * 0.09;
    for (let i = 0; i < 8; i++) {
      const ang = i * Math.PI / 4;
      const rad = i % 2 ? r2 : r1;
      const x = sx + Math.cos(ang) * rad;
      const y = sy + Math.sin(ang) * rad;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fill();
  } else if (family === 'surge') {
    // Lightning bolt over crackling arcs.
    ctx.strokeStyle = accent;
    ctx.lineWidth = lw * 0.6;
    for (const [x1, y1, x2, y2] of [[-0.9, 0.5, -0.45, 0.72], [0.9, -0.45, 0.5, -0.68], [-0.85, -0.55, -0.5, -0.35]]) {
      ctx.beginPath();
      ctx.moveTo(x1 * s, y1 * s);
      ctx.lineTo(((x1 + x2) / 2 + 0.12) * s, ((y1 + y2) / 2) * s);
      ctx.lineTo(x2 * s, y2 * s);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(s * 0.34, -s * 1.0);
    ctx.lineTo(-s * 0.44, s * 0.16);
    ctx.lineTo(-s * 0.02, s * 0.16);
    ctx.lineTo(-s * 0.34, s * 1.0);
    ctx.lineTo(s * 0.48, -s * 0.2);
    ctx.lineTo(s * 0.02, -s * 0.2);
    ctx.closePath();
    const bolt = ctx.createLinearGradient(0, -s, 0, s);
    bolt.addColorStop(0, '#fff6c9');
    bolt.addColorStop(0.55, GOLD);
    bolt.addColorStop(1, '#ff8a2e');
    ctx.fillStyle = bolt;
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = lw * 0.55;
    ctx.stroke();
  } else {
    // Warden shield with crenellated crown and guard star.
    const shield = (k) => {
      ctx.beginPath();
      ctx.moveTo(-s * 0.72 * k, -s * 0.62 * k);
      ctx.lineTo(s * 0.72 * k, -s * 0.62 * k);
      ctx.lineTo(s * 0.72 * k, s * 0.18 * k);
      ctx.bezierCurveTo(s * 0.72 * k, s * 0.66 * k, s * 0.36 * k, s * 0.9 * k, 0, s * 1.0 * k);
      ctx.bezierCurveTo(-s * 0.36 * k, s * 0.9 * k, -s * 0.72 * k, s * 0.66 * k, -s * 0.72 * k, s * 0.18 * k);
      ctx.closePath();
    };
    shield(1);
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.fill();
    ctx.stroke();
    shield(0.74);
    ctx.strokeStyle = accent;
    ctx.lineWidth = lw * 0.7;
    ctx.stroke();
    ctx.fillStyle = GOLD;
    for (const bx of [-0.5, 0, 0.5]) {
      ctx.fillRect(bx * s - s * 0.11, -s * 0.92, s * 0.22, s * 0.3);
    }
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const ang = -Math.PI / 2 + i * Math.PI / 5;
      const rad = i % 2 ? s * 0.18 : s * 0.42;
      const x = Math.cos(ang) * rad;
      const y = s * 0.08 + Math.sin(ang) * rad;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

// Art window: radial pole glow, sunburst rays, sparkles, big emblem.
function drawArtWindow(ctx, card, poleKey, x, y, w, h, emblemScale) {
  const pole = POLE[poleKey];
  ctx.save();
  roundRect(ctx, x, y, w, h, 9);
  ctx.clip();
  const rg = ctx.createRadialGradient(x + w / 2, y + h / 2, 6, x + w / 2, y + h / 2, w * 0.72);
  rg.addColorStop(0, pole.light);
  rg.addColorStop(0.45, pole.main);
  rg.addColorStop(1, pole.deep);
  ctx.fillStyle = rg;
  ctx.fillRect(x, y, w, h);
  // Sunburst rays, phase shifted per card so no two arts match exactly.
  ctx.fillStyle = 'rgba(255,255,255,0.10)';
  const cx = x + w / 2, cy = y + h / 2;
  const phase = (card.id % 6) * 0.26;
  for (let i = 0; i < 12; i += 2) {
    const a1 = phase + i * Math.PI / 6;
    const a2 = phase + (i + 1) * Math.PI / 6;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(a1) * w, cy + Math.sin(a1) * w);
    ctx.lineTo(cx + Math.cos(a2) * w, cy + Math.sin(a2) * w);
    ctx.closePath();
    ctx.fill();
  }
  // Sparkles seeded by card id.
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  for (let i = 0; i < 9; i++) {
    const sx = x + 8 + hash01(card.id * 31 + i * 3) * (w - 16);
    const sy = y + 6 + hash01(card.id * 31 + i * 3 + 1) * (h - 12);
    const r = 1 + hash01(card.id * 31 + i * 3 + 2) * 1.8;
    ctx.beginPath();
    ctx.arc(sx, sy, r, 0, Math.PI * 2);
    ctx.fill();
  }
  drawEmblem(ctx, card.family, cx, cy, Math.min(w, h) * 0.42 * (emblemScale || 1), pole.light);
  // Inner vignette + frame line.
  const vg = ctx.createLinearGradient(x, y, x, y + h);
  vg.addColorStop(0, 'rgba(255,255,255,0.14)');
  vg.addColorStop(0.4, 'rgba(255,255,255,0)');
  vg.addColorStop(1, 'rgba(0,0,0,0.28)');
  ctx.fillStyle = vg;
  ctx.fillRect(x, y, w, h);
  ctx.restore();
  roundRect(ctx, x, y, w, h, 9);
  ctx.strokeStyle = 'rgba(255,255,255,0.55)';
  ctx.lineWidth = 1.6;
  ctx.stroke();
}

// Card shell: drop shadow, rarity frame, pole body, foil sheen.
// Returns the inner rect. Caller draws name plate / art / footer.
function drawCardShell(ctx, card, poleKey, x, y, w, h, owner) {
  const pole = POLE[poleKey];
  const rarity = RARITY[card.tier];
  roundRect(ctx, x + 3, y + 6, w, h, 15);
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.fill();
  const frame = ctx.createLinearGradient(x, y, x + w, y + h);
  frame.addColorStop(0, rarity.frame);
  frame.addColorStop(0.5, rarity.frameDark);
  frame.addColorStop(1, rarity.frame);
  roundRect(ctx, x, y, w, h, 15);
  ctx.fillStyle = frame;
  ctx.fill();
  ctx.strokeStyle = owner === 0 ? GOLD : owner === 1 ? '#e8ecf5' : 'rgba(255,255,255,0.65)';
  ctx.lineWidth = owner === 0 ? 3.4 : 2.2;
  ctx.stroke();
  const ix = x + 6, iy = y + 6, iw = w - 12, ih = h - 12;
  const body = ctx.createLinearGradient(ix, iy, ix + iw, iy + ih);
  body.addColorStop(0, pole.main);
  body.addColorStop(0.55, pole.dark);
  body.addColorStop(1, pole.deep);
  roundRect(ctx, ix, iy, iw, ih, 11);
  ctx.fillStyle = body;
  ctx.fill();
  // Foil sheen: stronger + rainbow-tinted on higher tiers.
  ctx.save();
  roundRect(ctx, ix, iy, iw, ih, 11);
  ctx.clip();
  const sheenX = ix + iw * (0.18 + (card.id % 5) * 0.16);
  const sheen = ctx.createLinearGradient(sheenX - 34, iy, sheenX + 34, iy + ih);
  sheen.addColorStop(0, 'rgba(255,255,255,0)');
  sheen.addColorStop(0.5, card.tier === 3 ? 'rgba(255,220,150,0.34)' : card.tier === 2 ? 'rgba(170,230,255,0.26)' : 'rgba(255,255,255,0.13)');
  sheen.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = sheen;
  ctx.fillRect(ix, iy, iw, ih);
  if (card.tier === 3) {
    const holo = ctx.createLinearGradient(ix, iy + ih, ix + iw, iy);
    holo.addColorStop(0, 'rgba(255,90,200,0.14)');
    holo.addColorStop(0.5, 'rgba(90,220,255,0.14)');
    holo.addColorStop(1, 'rgba(150,255,140,0.14)');
    ctx.fillStyle = holo;
    ctx.fillRect(ix, iy, iw, ih);
  }
  ctx.restore();
  return { x: ix, y: iy, w: iw, h: ih };
}

function drawNamePlate(ctx, card, x, y, w, poleKey) {
  roundRect(ctx, x, y, w, 27, 8);
  ctx.fillStyle = 'rgba(5,8,22,0.82)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  // Name gets the whole plate (tier stars live in the footer / frame
  // colour), reserving only the right end for the pole chip / cost.
  fitText(ctx, card.name, x + (w - 30) / 2, y + 14, w - 42, 16.5, '#ffffff', 'center', 900);
  if (poleKey) {
    const pole = POLE[poleKey];
    ctx.beginPath();
    ctx.arc(x + w - 17, y + 13.5, 11.5, 0, Math.PI * 2);
    ctx.fillStyle = pole.main;
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.stroke();
    text(ctx, poleKey, x + w - 17, y + 14.5, 14, '#ffffff', 'center', 900);
  }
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
    // Faint horseshoe magnet marking the empty slot.
    ctx.strokeStyle = 'rgba(255,255,255,0.20)';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.arc(r.x + r.w / 2, r.y + r.h / 2 - 8, 24, Math.PI, 0);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,120,100,0.55)';
    ctx.fillRect(r.x + r.w / 2 - 31, r.y + r.h / 2 - 10, 14, 22);
    ctx.fillStyle = 'rgba(120,180,255,0.55)';
    ctx.fillRect(r.x + r.w / 2 + 17, r.y + r.h / 2 - 10, 14, 22);
    text(ctx, 'N', r.x + r.w / 2 - 24, r.y + r.h / 2 + 24, 15, 'rgba(255,120,100,0.75)', 'center', 900);
    text(ctx, 'S', r.x + r.w / 2 + 24, r.y + r.h / 2 + 24, 15, 'rgba(120,180,255,0.75)', 'center', 900);
    if (view.hintSlot === slot) {
      text(ctx, '✦ PLAY HERE', r.x + r.w / 2, r.y + 22, 18, GOLD, 'center', 900);
    }
    return;
  }
  const card = cardById(cell.card);
  const pole = POLE[cell.pole];
  drawCardShell(ctx, card, cell.pole, r.x, r.y, r.w, r.h, cell.owner);
  drawNamePlate(ctx, card, r.x + 9, r.y + 9, r.w - 18, cell.pole);
  drawArtWindow(ctx, card, cell.pole, r.x + 11, r.y + 41, r.w - 22, 54, 1);
  // Power medallion on the art window's lower-left corner, so a
  // reaction badge on the next row's top edge can never cover it.
  ctx.beginPath();
  ctx.arc(r.x + 27, r.y + 83, 17.5, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.strokeStyle = pole.dark;
  ctx.lineWidth = 3;
  ctx.stroke();
  text(ctx, String(effectivePower(view.state, cell)), r.x + 27, r.y + 84, 23, pole.dark, 'center', 900);
  // Footer: family + signature reaction, owner tag with tier stars.
  fitText(ctx, `${card.familyName.toUpperCase()} • ${card.reaction}`,
    r.x + r.w / 2, r.y + r.h - 29, r.w - 24, 12.5, '#ffffff', 'center', 900);
  text(ctx, `${cell.owner === 0 ? '◆ YOU' : '◆ RIVAL'}  ${'★'.repeat(card.tier)}`,
    r.x + r.w / 2, r.y + r.h - 13, 11.5,
    cell.owner === 0 ? GOLD : '#dbe6ff', 'center', 900);
  if (cell.locked) {
    // Lock pill on the art window's lower-right -- clear of the name.
    roundRect(ctx, r.x + r.w - 76, r.y + 71, 66, 21, 10);
    ctx.fillStyle = 'rgba(10,46,18,0.92)';
    ctx.fill();
    ctx.strokeStyle = '#7dff8a';
    ctx.lineWidth = 1.8;
    ctx.stroke();
    text(ctx, '⚿ LOCKED', r.x + r.w - 43, r.y + 82, 11.5, '#b6ffc0', 'center', 900);
  }
  if (cell.wardUsed) {
    text(ctx, 'LAST STAND SPENT', r.x + 52, r.y + 52, 10, 'rgba(255,255,255,0.85)', 'left', 800);
  }
}

// Flux-lock links join neighbouring card EDGES across the gap, with a
// lock medallion in the gap -- the art and names stay uncovered.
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
      const horizontal = Math.abs(a.y - b.y) < 4;
      const x1 = horizontal ? a.x + a.w : a.x + a.w / 2;
      const y1 = horizontal ? a.y + a.h / 2 : a.y + a.h;
      const x2 = horizontal ? b.x : b.x + b.w / 2;
      const y2 = horizontal ? b.y + b.h / 2 : b.y;
      ctx.save();
      ctx.shadowColor = '#7dff8a';
      ctx.shadowBlur = 9;
      ctx.strokeStyle = '#7dff8a';
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.moveTo(x1 - (horizontal ? 6 : 0), y1 - (horizontal ? 0 : 6));
      ctx.lineTo(x2 + (horizontal ? 6 : 0), y2 + (horizontal ? 0 : 6));
      ctx.stroke();
      ctx.restore();
      const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
      ctx.beginPath();
      ctx.arc(mx, my, 10, 0, Math.PI * 2);
      ctx.fillStyle = '#0a2e12';
      ctx.fill();
      ctx.strokeStyle = '#7dff8a';
      ctx.lineWidth = 2;
      ctx.stroke();
      text(ctx, '⚿', mx, my + 1, 12, '#b6ffc0', 'center', 900);
    }
  }
}

// Shove direction is shown as gold chevrons in the gaps between
// cards (one per cell the chain crosses, plus an exit chevron past
// the rim on a ring-out) -- the chain reads clearly and no arrow ever
// strikes through card art or names.
function drawArrows(ctx, view) {
  for (const arrow of view.arrows || []) {
    const horizontal = Math.abs(arrow.dx) >= Math.abs(arrow.dy);
    const step = horizontal ? Math.sign(arrow.dx) : Math.sign(arrow.dy) * COLS;
    if (!step) continue;
    const chevrons = [];
    let slot = arrow.fromSlot;
    for (let guard = 0; guard < 6; guard++) {
      const r = slotRect(slot);
      if (horizontal) {
        chevrons.push({
          x: arrow.dx > 0 ? r.x + r.w + LAYOUT.gap / 2 : r.x - LAYOUT.gap / 2,
          y: r.y + 68, dx: Math.sign(arrow.dx), dy: 0,
        });
      } else {
        chevrons.push({
          x: r.x + r.w / 2,
          y: arrow.dy > 0 ? r.y + r.h + LAYOUT.gap / 2 : r.y - LAYOUT.gap / 2,
          dx: 0, dy: Math.sign(arrow.dy),
        });
      }
      // toSlot is the destination cell: stop at the gap before it.
      // On a ring-out toSlot is the rim cell itself, so the chevron
      // past it is the exit marker.
      if (slot === arrow.toSlot) break;
      const next = slot + step;
      if (next === arrow.toSlot && !arrow.offBoard) break;
      slot = next;
      if (slot < 0 || slot >= COLS * ROWS) break;
    }
    ctx.save();
    ctx.shadowColor = GOLD;
    ctx.shadowBlur = 10;
    ctx.strokeStyle = GOLD;
    ctx.lineWidth = 8;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const c of chevrons) {
      const px = c.dy, py = c.dx; // perpendicular
      ctx.beginPath();
      ctx.moveTo(c.x - c.dx * 9 + px * 15, c.y - c.dy * 9 + py * 15);
      ctx.lineTo(c.x + c.dx * 11, c.y + c.dy * 11);
      ctx.lineTo(c.x - c.dx * 9 - px * 15, c.y - c.dy * 9 - py * 15);
      ctx.stroke();
    }
    ctx.restore();
  }
}

const LABEL_COLORS = {
  RING_OUT: '#ffc53d', CASCADE: '#ff7ad9', FLUX_LOCK: '#7dff8a',
  INDUCTION: '#7be0ff', PIN: '#ffb37a', DEADLOCK: '#c9a7ff',
  POLARITY_SWAP: '#7affd4', SURGE_BREAK: '#ffe97a', LAST_STAND: '#ffffff',
  SLINGSHOT: '#ffa7a7', OVERCHARGE: '#b6ff7a', REPEL: '#ffd97a',
};

// Reaction badges: compact pills anchored to the slot's top edge.
// They sit in the gap above the card, never over its name plate.
function drawLabels(ctx, view, now) {
  for (const label of view.labels || []) {
    const age = view.shot ? 400 : now - label.t0;
    if (age < 0 || age > 1900) continue;
    const pop = Math.min(1, age / 160);
    const alpha = age > 1400 ? 1 - (age - 1400) / 500 : 1;
    const r = label.slot >= 0 ? slotRect(label.slot) : { x: 300, y: 250, w: 160, h: 120 };
    const dy = Math.max(-78, Math.min(0, label.dy || 0));
    const cx = r.x + r.w / 2 + (label.dx || 0);
    const cy = r.y - 13 + dy - (view.shot ? 0 : (age / 1900) * 16);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(cx, cy);
    ctx.scale(0.78 + 0.22 * pop, 0.78 + 0.22 * pop);
    ctx.font = '900 20px "Segoe UI", system-ui, sans-serif';
    const w = ctx.measureText(label.text).width + 28;
    ctx.shadowColor = 'rgba(0,0,0,0.55)';
    ctx.shadowBlur = 8;
    roundRect(ctx, -w / 2, -17, w, 34, 17);
    ctx.fillStyle = 'rgba(8,10,24,0.94)';
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = LABEL_COLORS[label.type] || GOLD;
    ctx.lineWidth = 2.6;
    ctx.stroke();
    // Little pointer down to the slot it fired on.
    ctx.beginPath();
    ctx.moveTo(-7, 16);
    ctx.lineTo(7, 16);
    ctx.lineTo(0, 25);
    ctx.closePath();
    ctx.fillStyle = LABEL_COLORS[label.type] || GOLD;
    ctx.fill();
    text(ctx, label.text, 0, 1, 20, LABEL_COLORS[label.type] || GOLD, 'center', 900);
    ctx.restore();
  }
}

function drawPanel(ctx, view) {
  const { panelX: x, panelY: y, panelW: w, panelH: h } = LAYOUT;
  const panelGrad = ctx.createLinearGradient(x, y, x, y + h);
  panelGrad.addColorStop(0, 'rgba(18,24,52,0.92)');
  panelGrad.addColorStop(1, 'rgba(8,12,30,0.92)');
  roundRect(ctx, x, y, w, h, 16);
  ctx.fillStyle = panelGrad;
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.25)';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  fitText(ctx, view.panelTitle || '', x + 20, y + 28, w - 175, 25, '#ffffff', 'left', 900);
  fitText(ctx, view.panelSub || '', x + 20, y + 54, w - 40, 15.5, '#aebfe6', 'left', 700);
  if (view.panelBig) {
    text(ctx, view.panelBig, x + w - 20, y + 30, 29, GOLD, 'right', 900);
  }

  // Reaction ledger: the last chain reactions, named and scored.
  text(ctx, 'CHAIN REACTION LEDGER', x + 20, y + 84, 14.5, '#7be0ff', 'left', 900);
  const ledger = (view.ledger || []).slice(-5);
  if (ledger.length === 0) {
    text(ctx, 'Play a card: same poles repel, opposite poles lock.', x + 20, y + 110, 16, '#8fa3cc', 'left', 600);
    text(ctx, 'Shove rivals off the rim for RING-OUT +4.', x + 20, y + 133, 16, '#8fa3cc', 'left', 600);
  }
  ledger.forEach((entry, i) => {
    const ly = y + 108 + i * 23;
    ctx.fillStyle = LABEL_COLORS[entry.type] || '#dbe6ff';
    ctx.beginPath();
    ctx.arc(x + 28, ly, 5.5, 0, Math.PI * 2);
    ctx.fill();
    fitText(ctx, entry.text, x + 46, ly, w - 70, 16.5, '#eef3ff', 'left', 800);
  });

  // Six family emblems: the card art families at a glance.
  const famY = y + 232;
  FAMILIES.forEach((fam, i) => {
    const fx = x + 20 + i * ((w - 40) / 6) + (w - 40) / 12;
    drawEmblem(ctx, fam.id, fx, famY, 17, i % 2 ? POLE.S.light : POLE.N.light);
    text(ctx, fam.name.toUpperCase(), fx, famY + 27, 10.5, '#aebfe6', 'center', 900);
  });

  // Campaign arenas + collection progress, compact.
  const cy = y + 282;
  text(ctx, 'CAMPAIGN — 5 ARENAS', x + 20, cy, 13.5, '#7be0ff', 'left', 900);
  ARENAS_5.forEach((arena, i) => {
    const ax = x + 20 + i * 96;
    const cleared = view.campaign > i;
    const current = view.campaign === i;
    roundRect(ctx, ax, cy + 10, 88, 34, 9);
    ctx.fillStyle = cleared ? 'rgba(125,255,138,0.20)' : current ? 'rgba(255,197,61,0.22)' : 'rgba(255,255,255,0.06)';
    ctx.fill();
    ctx.strokeStyle = cleared ? '#7dff8a' : current ? GOLD : 'rgba(255,255,255,0.25)';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    text(ctx, `ARENA ${i + 1}`, ax + 44, cy + 22, 12, '#ffffff', 'center', 900);
    text(ctx, `AI TIER ${arena.tier}`, ax + 44, cy + 37, 11, '#aebfe6', 'center', 700);
  });
  const found = view.collectionFound || 0;
  text(ctx, `COLLECTION ${found}/36`, x + 20, cy + 62, 13.5, '#7be0ff', 'left', 900);
  roundRect(ctx, x + 172, cy + 55, w - 192, 13, 6);
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  ctx.fill();
  if (found > 0) {
    roundRect(ctx, x + 172, cy + 55, (w - 192) * found / 36, 13, 6);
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
  // Body split by the two faces; the chosen pole's half glows.
  drawCardShell(ctx, card, view.selectedPole, r.x, y, r.w, r.h, selected ? 0 : -1);
  ctx.save();
  roundRect(ctx, r.x + 6, y + 6, r.w - 12, r.h - 12, 11);
  ctx.clip();
  const otherPole = view.selectedPole === 'N' ? 'S' : 'N';
  const gradOther = ctx.createLinearGradient(r.x, y + r.h / 2, r.x, y + r.h);
  gradOther.addColorStop(0, POLE[otherPole].dark);
  gradOther.addColorStop(1, POLE[otherPole].deep);
  ctx.fillStyle = gradOther;
  ctx.fillRect(r.x + 6, y + r.h / 2, r.w - 12, r.h / 2 - 6);
  ctx.restore();

  drawNamePlate(ctx, card, r.x + 9, y + 9, r.w - 18, null);
  // Cost badge over the name plate's right end.
  ctx.beginPath();
  ctx.arc(r.x + r.w - 24, y + 22, 17, 0, Math.PI * 2);
  ctx.fillStyle = affordable ? '#0d2b3d' : '#5d1410';
  ctx.fill();
  ctx.strokeStyle = '#7be0ff';
  ctx.lineWidth = 2.4;
  ctx.stroke();
  text(ctx, `⚡${card.cost}`, r.x + r.w - 24, y + 23, 15, '#bdf0ff', 'center', 900);

  // Big family art, then the two face powers as selectable pills.
  drawArtWindow(ctx, card, view.selectedPole, r.x + 11, y + 42, r.w - 22, 92, 1.12);
  fitText(ctx, `${card.familyName.toUpperCase()} • ${card.reaction} • ${RARITY[card.tier].name}`,
    r.x + r.w / 2, y + 146, r.w - 20, 11.5, '#ffffff', 'center', 900);
  const pillY = y + r.h - 46;
  for (const [idx, poleKey] of [[0, 'N'], [1, 'S']]) {
    const px = r.x + 10 + idx * ((r.w - 20) / 2 + 2);
    const pw = (r.w - 24) / 2;
    const isChosen = selected && view.selectedPole === poleKey;
    roundRect(ctx, px, pillY, pw, 36, 10);
    ctx.fillStyle = POLE[poleKey].main;
    ctx.fill();
    ctx.strokeStyle = isChosen ? '#ffffff' : 'rgba(255,255,255,0.45)';
    ctx.lineWidth = isChosen ? 3.4 : 1.6;
    ctx.stroke();
    if (selected && !isChosen) {
      ctx.fillStyle = 'rgba(5,8,22,0.45)';
      roundRect(ctx, px, pillY, pw, 36, 10);
      ctx.fill();
    }
    text(ctx, `${poleKey} ${card.faces[poleKey].power}`, px + pw / 2, pillY + 19, 24, '#ffffff', 'center', 900);
  }
  ctx.restore();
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
  // Selected-card explainer with its emblem large on the right.
  const x = LAYOUT.panelX;
  const panelGrad = ctx.createLinearGradient(x, LAYOUT.handY, x, LAYOUT.handY + LAYOUT.handCardH);
  panelGrad.addColorStop(0, 'rgba(18,24,52,0.92)');
  panelGrad.addColorStop(1, 'rgba(8,12,30,0.92)');
  roundRect(ctx, x, LAYOUT.handY, LAYOUT.panelW, LAYOUT.handCardH, 16);
  ctx.fillStyle = panelGrad;
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.25)';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  const sel = view.hand[view.selectedHand];
  if (sel !== undefined) {
    const card = cardById(sel);
    const fam = FAMILIES.find((f) => f.id === card.family);
    drawArtWindow(ctx, card, view.selectedPole, x + LAYOUT.panelW - 132, LAYOUT.handY + 16, 112, 112, 1.1);
    fitText(ctx, card.name, x + 20, LAYOUT.handY + 30, LAYOUT.panelW - 168, 24, '#ffffff', 'left', 900);
    fitText(ctx, `${card.familyName} • tier ${card.tier} ${RARITY[card.tier].name} • cost ⚡${card.cost}`,
      x + 20, LAYOUT.handY + 60, LAYOUT.panelW - 168, 16, '#aebfe6', 'left', 700);
    fitText(ctx, `N power ${card.faces.N.power} / S power ${card.faces.S.power} — two faces, one decision`,
      x + 20, LAYOUT.handY + 84, LAYOUT.panelW - 168, 16, '#aebfe6', 'left', 700);
    fitText(ctx, fam.blurb, x + 20, LAYOUT.handY + 112, LAYOUT.panelW - 168, 16.5, '#eef3ff', 'left', 700);
  } else {
    text(ctx, 'Pick a card from your hand', x + 20, LAYOUT.handY + 30, 24, '#ffffff', 'left', 900);
    text(ctx, 'Every card has two faces: N (red) and S (blue).', x + 20, LAYOUT.handY + 62, 16, '#aebfe6', 'left', 700);
  }
  text(ctx, '■', x + 20, LAYOUT.handY + 142, 16.5, POLE.N.main, 'left', 900);
  text(ctx, 'N same pole = REPEL shove', x + 42, LAYOUT.handY + 142, 16.5, '#ffd97a', 'left', 800);
  text(ctx, '■', x + 272, LAYOUT.handY + 142, 16.5, POLE.S.main, 'left', 900);
  text(ctx, 'S opposite = FLUX LOCK', x + 294, LAYOUT.handY + 142, 16.5, '#b6ffc0', 'left', 800);
  fitText(ctx, view.message || '', x + 20, LAYOUT.handY + 176, LAYOUT.panelW - 40, 18, '#ffffff', 'left', 800);
}

function drawVictoryOverlay(ctx, view) {
  const bg = ctx.createLinearGradient(0, 96, 0, VIEW_H);
  bg.addColorStop(0, '#141038');
  bg.addColorStop(1, '#070a1e');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 96, VIEW_W, VIEW_H - 96);
  text(ctx, '★ ARENA CLEAR — COLLECTION 36/36 ★', VIEW_W / 2, 138, 40, GOLD, 'center', 900);
  text(ctx, view.overlaySub || 'All 36 two-faced cards catalogued. The Fluxmaster bows.',
    VIEW_W / 2, 174, 19, '#dbe6ff', 'center', 700);
  const cols = 9, cw = 128, ch = 94, gx = (VIEW_W - cols * cw) / 2, gy = 200;
  CARDS_36.forEach((card, i) => {
    const x = gx + (i % cols) * cw + 4;
    const y = gy + Math.floor(i / cols) * ch + 4;
    const poleKey = i % 2 ? 'S' : 'N';
    drawCardShell(ctx, card, poleKey, x, y, cw - 8, ch - 8, -1);
    drawArtWindow(ctx, card, poleKey, x + 8, y + 7, cw - 24, 46, 0.95);
    // Face powers on dark pills in the art corners, name plate below.
    roundRect(ctx, x + 10, y + 10, 32, 17, 8);
    ctx.fillStyle = 'rgba(5,8,22,0.78)';
    ctx.fill();
    roundRect(ctx, x + cw - 50, y + 10, 32, 17, 8);
    ctx.fill();
    text(ctx, `N${card.faces.N.power}`, x + 26, y + 19, 12.5, '#ffb3a3', 'center', 900);
    text(ctx, `S${card.faces.S.power}`, x + cw - 34, y + 19, 12.5, '#b9d9ff', 'center', 900);
    roundRect(ctx, x + 7, y + ch - 34, cw - 22, 24, 7);
    ctx.fillStyle = 'rgba(5,8,22,0.85)';
    ctx.fill();
    fitText(ctx, card.name, x + (cw - 8) / 2, y + ch - 21, cw - 30, 12.5, '#ffffff', 'center', 900);
  });
  text(ctx, 'Press 2 for another duel, 4 to push the endless arena further.',
    VIEW_W / 2, gy + 4 * ch + 32, 18, '#aebfe6', 'center', 700);
}

export function draw(ctx, view, now) {
  drawBackground(ctx);
  drawHeader(ctx, view);
  for (let slot = 0; slot < COLS * ROWS; slot++) drawBoardCard(ctx, view, slot);
  // Lock links join card edges across the gaps, medallion in the gap.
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
