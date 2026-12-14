'use strict';
/* Saltbound Chart — static game data: terrain, unit classes and the 3-mission campaign. */

const COLS = 12;
const ROWS = 9;

const TERRAIN = {
  '.': { name: 'Salt flat', icon: '', move: 1, cover: 0, css: 't-plain', note: 'Open ground' },
  '=': { name: 'Causeway', icon: '', move: 1, cover: 0, css: 't-causeway', note: 'Dry stone road' },
  'F': { name: 'Kelpwood', icon: '♣', move: 2, cover: 25, css: 't-forest', note: '+25% evade, slow' },
  'H': { name: 'Beacon hill', icon: '▲', move: 2, cover: 10, css: 't-hill', note: '+1 range, +2 dmg, +10% evade' },
  '~': { name: 'Shallows', icon: '≈', move: 2, cover: 0, css: 't-water', note: 'Floods with the tide' },
  '#': { name: 'Wreck rock', icon: '◆', move: 99, cover: 0, css: 't-rock', note: 'Impassable' },
  'S': { name: 'Lantern shrine', icon: '✦', move: 1, cover: 15, css: 't-shrine', note: 'Heals 4 HP each round' },
};

const HERO_CLASSES = {
  chartkeeper: {
    name: 'Mara', title: 'Chartkeeper · leader', glyph: 'M', hp: 32, move: 5, speed: 7,
    weapon: 'Surveyor sabre', range: [1, 1], dmg: 9, hit: 90,
    ability: 'Redraw the Line', abilityKind: 'swap', cooldown: 3,
    abilityText: 'Swap places with any ally within 4 tiles. Rescue, flank, reposition.',
    blurb: 'Reads the drowned coast like a ledger. Adjacent allies gain +10 hit.',
  },
  lanternier: {
    name: 'Ivo', title: 'Lanternier · marksman', glyph: 'I', hp: 24, move: 4, speed: 8,
    weapon: 'Prism lantern', range: [2, 3], dmg: 8, hit: 85,
    ability: 'Flare Bloom', abilityKind: 'flare', cooldown: 3,
    abilityText: 'Blast a 3x3 area at range 2-4 for 6 damage and Blind (-30 hit, 1 round).',
    blurb: 'His light bends through salt glass and finds every hollow eye.',
  },
  harpooner: {
    name: 'Sef', title: 'Harpooner · controller', glyph: 'S', hp: 28, move: 5, speed: 9,
    weapon: 'Whalebone harpoon', range: [1, 2], dmg: 7, hit: 88,
    ability: 'Drag the Deep', abilityKind: 'pull', cooldown: 2,
    abilityText: 'Hook an enemy within 3 tiles: 4 damage and pull it 2 tiles toward Sef.',
    blurb: 'What the tide takes, Sef hauls back — usually by the ribs.',
  },
  tidecaller: {
    name: 'Ana', title: 'Tidecaller · mender', glyph: 'A', hp: 23, move: 4, speed: 6,
    weapon: 'Moonwater staff', range: [1, 2], dmg: 6, hit: 86,
    ability: 'Second Breath', abilityKind: 'heal', cooldown: 2,
    abilityText: 'Heal an ally within 3 tiles for 12 HP and cleanse Blind and Root.',
    blurb: 'She negotiates with the sea. The sea usually accepts her terms.',
  },
  breakwater: {
    name: 'Bram', title: 'Breakwater · bulwark', glyph: 'B', hp: 44, move: 4, speed: 4,
    weapon: 'Anchor maul', range: [1, 1], dmg: 10, hit: 84,
    ability: 'Hold the Shore', abilityKind: 'shield', cooldown: 3,
    abilityText: 'Shield Bram and every adjacent ally for 10. Shield soaks damage first.',
    blurb: 'A harbour wall that learned to walk. Enemies break on him.',
  },
};

const FOE_CLASSES = {
  husk: {
    name: 'Drowned Husk', title: 'Melee shambler', glyph: 'H', hp: 18, move: 4, speed: 5,
    weapon: 'Barnacle claws', range: [1, 1], dmg: 7, hit: 82,
    abilityText: 'Shambles toward the nearest warden.', blurb: 'Salt in the lungs, orders in the bones.',
  },
  fogarcher: {
    name: 'Fog Archer', title: 'Ranged shade', glyph: 'F', hp: 15, move: 4, speed: 7,
    weapon: 'Mist bow', range: [2, 3], dmg: 7, hit: 80,
    abilityText: 'Kites at range 3 and shoots the frailest target.', blurb: 'You hear the bowstring after the arrow.',
  },
  brute: {
    name: 'Brine Brute', title: 'Armoured tide-beast', glyph: '◆', hp: 34, move: 3, speed: 3,
    weapon: 'Coral fists', range: [1, 1], dmg: 11, hit: 78,
    abilityText: 'Slow, huge, and shrugs off 2 damage from every hit.', blurb: 'The reef stood up and chose violence.',
    armour: 2,
  },
  skitter: {
    name: 'Eel Skitter', title: 'Fast flanker', glyph: 'E', hp: 14, move: 7, speed: 10,
    weapon: 'Glass teeth', range: [1, 1], dmg: 6, hit: 90,
    abilityText: 'Races around your line to bite the back rank.', blurb: 'Seven tiles of bad intentions.',
  },
  mother: {
    name: 'Mother of Low Water', title: 'Boss · the drowning bell', glyph: '♛', hp: 62, move: 3, speed: 6,
    weapon: 'Bell-toll wave', range: [1, 3], dmg: 11, hit: 85,
    abilityText: 'Every other round she tolls: all wardens in the shallows take 6 and are Rooted.',
    blurb: 'She rang the harbour bell under the water for a hundred years.',
    boss: true, armour: 1,
  },
};

/* Map legend: heroes deploy on the left, foes on the right. Positions are [col,row]. */
const MISSIONS = [
  {
    id: 1, name: 'The Drowned Causeway', short: 'Causeway',
    objective: 'Objective: defeat every drowned foe on the causeway',
    intro: 'The causeway to the lighthouse drowned at dawn. Five wardens, one dry road, and the tide already arguing.',
    map: [
      '....F...~~..',
      '..F.....~.F.',
      '....##..~~..',
      '.==..===..=.',
      'S===========',
      '.==..===..=.',
      '....##..~~..',
      '..F.....~.F.',
      '....F...~~H.',
    ],
    heroes: [
      ['chartkeeper', 1, 4], ['lanternier', 1, 2], ['harpooner', 2, 5],
      ['tidecaller', 0, 6], ['breakwater', 2, 3],
    ],
    foes: [
      ['husk', 8, 4], ['husk', 9, 3], ['fogarcher', 10, 2], ['skitter', 9, 6],
      ['husk', 10, 5], ['fogarcher', 11, 4],
    ],
    tideStart: 'falling',
  },
  {
    id: 2, name: 'Kelpwood Ambush', short: 'Kelpwood',
    objective: 'Objective: clear the kelpwood — mind the flooding shallows',
    intro: 'Something nested in the kelpwood and learned to shoot. Forest cover is your friend; the rising tide is not.',
    map: [
      '.FF...~~.FF.',
      '.F..H.~~..F.',
      '...FF....##.',
      '~~..F.S..F..',
      '~~~....F..H.',
      '~~..F....F..',
      '...FF.##....',
      '.F...~~..F..',
      '.FF.H.~~.FF.',
    ],
    heroes: [
      ['chartkeeper', 1, 4], ['lanternier', 0, 3], ['harpooner', 2, 5],
      ['tidecaller', 0, 5], ['breakwater', 2, 3],
    ],
    foes: [
      ['skitter', 7, 1], ['fogarcher', 10, 2], ['husk', 8, 4], ['brute', 9, 5],
      ['fogarcher', 11, 6], ['skitter', 8, 7], ['husk', 10, 4],
    ],
    tideStart: 'rising',
  },
  {
    id: 3, name: 'The Bell Under Water', short: 'The Bell',
    objective: 'Objective: silence the Mother of Low Water',
    intro: 'The harbour bell tolls from the seabed and the drowned answer. Break the Mother, and the coast can breathe.',
    map: [
      '..F..~~...F.',
      '....H~~..#..',
      '.##....~~...',
      '...F.S...F..',
      '==..====..=S',
      '...F....F...',
      '.##..~~.....',
      '....H~~..#..',
      '..F..~~...F.',
    ],
    heroes: [
      ['chartkeeper', 1, 4], ['lanternier', 0, 2], ['harpooner', 2, 6],
      ['tidecaller', 0, 6], ['breakwater', 2, 3],
    ],
    foes: [
      ['mother', 10, 4], ['brute', 8, 3], ['fogarcher', 11, 2], ['skitter', 8, 7],
      ['husk', 9, 5], ['fogarcher', 11, 6], ['skitter', 7, 1],
    ],
    tideStart: 'rising',
  },
];

const DIFFICULTY = {
  story: { label: 'Story', foeHp: 0.8, foeDmg: 0.75, heroHealBonus: 4 },
  standard: { label: 'Standard', foeHp: 1, foeDmg: 0.9, heroHealBonus: 0 },
  hard: { label: 'Hard', foeHp: 1.2, foeDmg: 1.25, heroHealBonus: 0 },
};
