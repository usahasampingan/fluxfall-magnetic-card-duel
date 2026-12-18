// FLUXFALL card catalog: 36 unique two-faced cards = 72 faces.
// Six families of six cards each. Every card can be played pole-North (red)
// or pole-South (blue); the two faces carry different power, so flipping a
// card before playing it is a real decision, not a cosmetic one.
//
// Family identity (each family owns one signature chain reaction):
//   Coil   -> INDUCTION     harvests +1 energy when a neighbour shifts
//   Anchor -> PIN           too heavy to be repelled; chains stop on it
//   Lancer -> SLINGSHOT     its repel sends the far card one extra cell
//   Mirror -> POLARITY SWAP flips the weakest adjacent enemy on entry
//   Surge  -> SURGE BREAK   breaks flux locks and shoves Anchors
//   Warden -> LAST STAND    clings to the rim instead of ringing out, once
//
// Row format per card: [name, tier, energyCost, powerNorth, powerSouth].
// Tier 1 cards are cheap filler, tier 2 are the workhorses, tier 3 are the
// expensive finishers whose faces reach power 6 (flux-lock overcharge fuel).

export const FAMILIES = [
  {
    id: 'coil', name: 'Coil', glyph: '◎', reaction: 'INDUCTION',
    blurb: 'Gains +1 energy whenever a neighbouring card shifts.',
    cards: [
      ['Copper Wisp', 1, 1, 2, 3],
      ['Induction Pup', 1, 1, 3, 2],
      ['Helix Runner', 2, 2, 3, 4],
      ['Tesla Pupil', 2, 2, 4, 3],
      ['Dynamo Saint', 3, 3, 5, 4],
      ['Perpetual Coil', 3, 4, 4, 6],
    ],
  },
  {
    id: 'anchor', name: 'Anchor', glyph: '⚓', reaction: 'PIN',
    blurb: 'Never repelled. Push chains stop dead against an Anchor.',
    cards: [
      ['Harbour Stone', 1, 1, 3, 2],
      ['Keel Weight', 1, 2, 2, 4],
      ['Iron Mooring', 2, 2, 4, 3],
      ['Ballast Duke', 2, 3, 3, 5],
      ['Continental Root', 3, 3, 6, 3],
      ['The Immovable', 3, 4, 5, 5],
    ],
  },
  {
    id: 'lancer', name: 'Lancer', glyph: '➤', reaction: 'SLINGSHOT',
    blurb: 'Its repel slingshots the far card one extra cell.',
    cards: [
      ['Needle Squire', 1, 1, 3, 2],
      ['Vector Imp', 1, 1, 2, 3],
      ['Rail Lancer', 2, 2, 4, 3],
      ['Comet Jouster', 2, 2, 3, 5],
      ['Perihelion Knight', 3, 3, 6, 4],
      ['Event Horizon Lance', 3, 4, 5, 6],
    ],
  },
  {
    id: 'mirror', name: 'Mirror', glyph: '◐', reaction: 'POLARITY SWAP',
    blurb: 'On entry, flips the pole of the weakest adjacent enemy.',
    cards: [
      ['Puddle Mirror', 1, 1, 2, 2],
      ['Silver Liar', 1, 1, 3, 3],
      ['Prism Trickster', 2, 2, 4, 2],
      ['Janus Clerk', 2, 2, 2, 5],
      ['Mirror Duchess', 3, 3, 5, 5],
      ['The Other Side', 3, 4, 6, 5],
    ],
  },
  {
    id: 'surge', name: 'Surge', glyph: '⚡', reaction: 'SURGE BREAK',
    blurb: 'Breaks adjacent flux locks; its repel shoves even Anchors.',
    cards: [
      ['Static Sprite', 1, 1, 3, 2],
      ['Spark Hound', 1, 1, 2, 3],
      ['Arc Breaker', 2, 2, 4, 4],
      ['Overvolt Witch', 2, 3, 5, 3],
      ['Capacitor Tyrant', 3, 3, 4, 6],
      ['Living Thunderhead', 3, 4, 6, 6],
    ],
  },
  {
    id: 'warden', name: 'Warden', glyph: '♜', reaction: 'LAST STAND',
    blurb: 'Would ring out? It clings to the rim instead, once.',
    cards: [
      ['Rim Watcher', 1, 1, 2, 3],
      ['Gate Pupil', 1, 2, 3, 3],
      ['Cliff Warden', 2, 2, 4, 3],
      ['Oathbound Sentinel', 2, 3, 3, 5],
      ['Warden of the Edge', 3, 3, 5, 4],
      ['The Last Lighthouse', 3, 4, 6, 5],
    ],
  },
];

// Flattened catalog. Card ids are stable: familyIndex * 6 + slotInFamily.
export const CARDS_36 = [];
for (let f = 0; f < FAMILIES.length; f++) {
  const fam = FAMILIES[f];
  for (let i = 0; i < fam.cards.length; i++) {
    const [name, tier, cost, powerN, powerS] = fam.cards[i];
    CARDS_36.push({
      id: f * 6 + i,
      name,
      family: fam.id,
      familyName: fam.name,
      glyph: fam.glyph,
      reaction: fam.reaction,
      tier,
      cost,
      // The two faces of the card: 36 cards x 2 faces = 72 faces total.
      faces: {
        N: { pole: 'N', power: powerN },
        S: { pole: 'S', power: powerS },
      },
    });
  }
}

export const TOTAL_CARDS = CARDS_36.length; // 36
export const TOTAL_FACES = TOTAL_CARDS * 2; // 72

export function cardById(id) {
  return CARDS_36[id];
}

export function facePower(cardId, pole) {
  return CARDS_36[cardId].faces[pole].power;
}

export function oppositePole(pole) {
  return pole === 'N' ? 'S' : 'N';
}

// Deterministic seeded RNG (mulberry32). All shuffles, decks, puzzle
// generation and AI tie-breaks flow through this so a seed fully
// determines a game: ?seed=1234 replays the exact same duel.
export function makeRng(seed) {
  let a = (seed >>> 0) || 1;
  return function rng() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffleWith(rng, arr) {
  const out = arr.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = out[i];
    out[i] = out[j];
    out[j] = tmp;
  }
  return out;
}

// A duel deck: 18 distinct cards drawn from the 36-card catalog, so two
// seeded decks overlap in interesting ways but never mirror exactly.
export function buildDeck(rng, size = 18) {
  const ids = CARDS_36.map((c) => c.id);
  return shuffleWith(rng, ids).slice(0, size);
}
