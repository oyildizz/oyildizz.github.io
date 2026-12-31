// Game data for the Punchload web prototype. Mirrors the Unity V1 rules in a simplified form.
export let STR = {};
// Fails when the texts did not come: without them no screen can be read, so the start screen offers a retry.
export async function loadStrings() {
  const r = await fetch('./strings.json?v=29');
  if (!r.ok) throw new Error('strings ' + r.status);
  STR = await r.json();
}
export function T(key, ...args) {
  let s = STR[key];
  if (s === undefined) return key;
  return s.replace(/\{(\d+)\}/g, (m, i) => (args[+i] !== undefined ? args[+i] : ''));
}

export const PAL = {
  ground: 0x0A0A0C, floor: 0x2A2833, danger: 0xFF3B30, action: 0xE1252B, actionDark: 0x8E1418,
  reward: 0xE8B04B, energy: 0x3DA89F, player: 0xFF9500, enemy: 0xD7263D, surface: 0x141418,
  line: 0x2A2A31, gem: 0x8FC7E8, muted: 0x9A9AA3, text: 0xF4F4F6,
};

export const LEAGUE_COUNT = 6;
export const LEVELS_PER_LEAGUE = 10;
export const CHAMPION_MODEL = ['ChampionIstanbul', 'ChampionBerlin', 'ChampionRio', 'ChampionMarseille', null, null];
// Every named rival is a person of their own: a body of people.js in their own colours (RIVAL_KIT).
// Ids: <city>_<place in CITY_NAMES>; Dewi and Kerem are the champions of Jakarta and the island.
export const RIVAL_BODY = {
  '0_0': 'RivalStreet', '0_1': 'ChampionMarseille', '0_2': 'RivalNorth', '0_3': 'RivalRuby', '0_4': 'RivalFreya', '0_5': 'RivalRuby',
  '1_0': 'RivalVeteran', '1_1': 'ChampionBerlin', '1_2': 'RivalNorth', '1_3': 'RivalFreya', '1_4': 'RivalRuby', '1_5': 'RivalFreya',
  '2_0': 'ChampionRio', '2_1': 'ChampionMarseille', '2_2': 'ChampionRio', '2_3': 'RivalNoor', '2_4': 'RivalRuby', '2_5': 'RivalNoor',
  '3_0': 'RivalStreet', '3_1': 'RivalNorth', '3_2': 'RivalVeteran', '3_3': 'RivalRuby', '3_4': 'RivalFreya', '3_5': 'RivalNoor',
  '4_0': 'ChampionIstanbul', '4_1': 'RivalEast', '4_2': 'RivalEast', '4_3': 'RivalMei', '4_4': 'RivalMei', '4_5': 'RivalMei',
  Dewi: 'RivalMei', Kerem: 'ChampionBerlin', Armored: 'ChampionMarseille', Elite: 'RivalVeteran',
};
// What kind of fighter each of them is: the build of the body (builds.js) and the way they stand and move (motion.js).
const TYPE_LOOK = {
  boxer: { build: 'athlete', stance: 'boxer' }, tank: { build: 'tank', stance: 'tank' }, brawler: { build: 'brawler', stance: 'brawler' },
  tall: { build: 'tall', stance: 'tall' }, quick: { build: 'quick', stance: 'quick' }, champion: { build: 'champion', stance: 'boxer' },
};
const RIVAL_TYPE = {
  '0_0': 'boxer', '0_1': 'tank', '0_2': 'tall', '0_3': 'quick', '0_4': 'boxer', '0_5': 'tall',
  '1_0': 'tank', '1_1': 'brawler', '1_2': 'quick', '1_3': 'tall', '1_4': 'quick', '1_5': 'boxer',
  '2_0': 'brawler', '2_1': 'tank', '2_2': 'tall', '2_3': 'quick', '2_4': 'tall', '2_5': 'boxer',
  '3_0': 'quick', '3_1': 'boxer', '3_2': 'brawler', '3_3': 'boxer', '3_4': 'quick', '3_5': 'tall',
  '4_0': 'tank', '4_1': 'tall', '4_2': 'brawler', '4_3': 'quick', '4_4': 'boxer', '4_5': 'quick',
  Dewi: 'champion', Kerem: 'champion', Armored: 'tank', Elite: 'champion',
  ChampionIstanbul: 'tank', ChampionBerlin: 'champion', ChampionRio: 'champion', ChampionMarseille: 'brawler',
};
export const rivalType = (look, body) => RIVAL_TYPE[look || body] || 'boxer';
export const typeLook = (type) => TYPE_LOOK[type] || TYPE_LOOK.boxer;
// The player's own fighter, as picked on the character screen; without a save the one every new player starts with.
export const playerLook = (s) => {
  const kit = (s && s.kit) || START_KIT, paint = (s && s.paint) || null;
  return { build: kit.build || 'athlete', stance: 'boxer', kit: { top: kit.top, ink: kit.ink, colors: paint || {} } };
};
export const CHAMPION_LOOK = [null, null, null, null, 'Dewi', 'Kerem'];
// A crowd's plain fighters are the city's lean men, the quick ones its women; the armored one reads the same everywhere.
export const crowdLooks = (city) => ({
  normal: [0, 1, 2].map((i) => city + '_' + i).filter((id) => RIVAL_TYPE[id] !== 'tank'),
  fast: [3, 4, 5].map((i) => city + '_' + i), armored: ['Armored'],
});
// What each of them wears. head: a shaved scalp, a denser or a missing beard.
const RIVAL_KIT = {
  '0_0': { top: 'bare', ink: false, colors: { skin: 0xCF9A72, hair: 0x2A1B14, top: 0x1B1B20, bottom: 0xB3121C, trim: 0xEDEDF0, boot: 0x17171B } },
  '0_1': { top: 'own', ink: true, colors: { skin: 0xD39B74, hair: 0x17110E, top: 0x2B2A2E, bottom: 0x5B1218, trim: 0xEDEDF0, boot: 0x17171B } },
  '0_2': { top: 'vest', ink: false, colors: { skin: 0xDCA684, hair: 0x2A1B14, top: 0x8E1418, bottom: 0x1B1B20, trim: 0xEDEDF0, boot: 0x17171B }, head: { beard: 0.8 } },
  '0_3': { top: 'bare', ink: false, colors: { skin: 0xE2AE88, hair: 0x2A1712, top: 0xB3121C, bottom: 0x1B1B20, trim: 0xEDEDF0, boot: 0x17171B } },
  '0_4': { top: 'bare', ink: false, colors: { skin: 0xD8A07A, hair: 0x1C1411, top: 0xE6E4EA, bottom: 0xA3131B, trim: 0x1B1B20, boot: 0x17171B } },
  '0_5': { top: 'bare', ink: true, colors: { skin: 0xE9B696, hair: 0x5A2A1A, top: 0x1B1B20, bottom: 0x8E1418, trim: 0xE0A92E, boot: 0xE8E6EE } },
  '1_0': { top: 'bare', ink: false, colors: { skin: 0xE2AE88, hair: 0x8A8783, top: 0x2B3F73, bottom: 0x24262E, trim: 0xE0A92E, boot: 0x17171B } },
  '1_1': { top: 'vest', ink: false, colors: { skin: 0xF0C4A4, hair: 0xB98A4C, top: 0xE0A92E, bottom: 0x24262E, trim: 0x9FB2C8, boot: 0xE8E6EE } },
  '1_2': { top: 'bare', ink: true, colors: { skin: 0xE8B897, hair: 0xC79B55, top: 0x2A2D36, bottom: 0x31518A, trim: 0xE0A92E, boot: 0xE8E6EE } },
  '1_3': { top: 'bare', ink: false, colors: { skin: 0xEBBB9C, hair: 0xD9B26A, top: 0x31518A, bottom: 0x24262E, trim: 0xE0A92E, boot: 0xE8E6EE } },
  '1_4': { top: 'bare', ink: false, colors: { skin: 0xEBBB9C, hair: 0xC79B55, top: 0x24262E, bottom: 0x3B5BA5, trim: 0xE8E6EE, boot: 0x17171B } },
  '1_5': { top: 'bare', ink: true, colors: { skin: 0xE2AE88, hair: 0x7A3A1E, top: 0x2B3F73, bottom: 0xE0A92E, trim: 0x24262E, boot: 0x17171B } },
  '2_0': { top: 'bare', ink: true, colors: { skin: 0x8F5B3A, hair: 0x15110F, top: 0x0E8A4C, bottom: 0xE7C531, trim: 0xE8E6EE, boot: 0x17171B } },
  '2_1': { top: 'bare', ink: false, colors: { skin: 0x9A6440, hair: 0x15110F, top: 0x1C6FB5, bottom: 0xE7C531, trim: 0xE8E6EE, boot: 0x17171B }, head: { beard: 0.8, shaved: true } },
  '2_2': { top: 'bare', ink: false, colors: { skin: 0x5A3826, hair: 0x15110F, top: 0x0E8A4C, bottom: 0x1C6FB5, trim: 0xE7C531, boot: 0x17171B }, head: { hair: null, scalp: 0.6 } },
  '2_3': { top: 'bare', ink: false, colors: { skin: 0x8F5B3A, hair: 0x15110F, top: 0xE7C531, bottom: 0x0E8A4C, trim: 0x1C6FB5, boot: 0x17171B } },
  '2_4': { top: 'bare', ink: false, colors: { skin: 0xB57A50, hair: 0x2A1712, top: 0x0E8A4C, bottom: 0xE7C531, trim: 0xE8E6EE, boot: 0xE8E6EE } },
  '2_5': { top: 'bare', ink: true, colors: { skin: 0x64402B, hair: 0x3A2116, top: 0x1C6FB5, bottom: 0x23303C, trim: 0xE7C531, boot: 0x17171B } },
  '3_0': { top: 'bare', ink: true, colors: { skin: 0xB57A50, hair: 0x15110F, top: 0xE8E6EE, bottom: 0x1E4A7A, trim: 0xE8E6EE, boot: 0xE8E6EE }, head: { beard: 0.85 } },
  '3_1': { top: 'vest', ink: false, colors: { skin: 0xF0C4A4, hair: 0x7A4A22, top: 0xE8E6EE, bottom: 0x4FA8D8, trim: 0x1E2D4A, boot: 0xE8E6EE } },
  '3_2': { top: 'vest', ink: false, colors: { skin: 0xB57A50, hair: 0x2A2420, top: 0x4FA8D8, bottom: 0xE8E6EE, trim: 0x4FA8D8, boot: 0xE8E6EE } },
  '3_3': { top: 'bare', ink: false, colors: { skin: 0xCF9A72, hair: 0x15110F, top: 0xE8E6EE, bottom: 0x1E2D4A, trim: 0x4FA8D8, boot: 0x17171B } },
  '3_4': { top: 'bare', ink: false, colors: { skin: 0xF0C4A4, hair: 0xB07A3C, top: 0x1E2D4A, bottom: 0x4FA8D8, trim: 0xE8E6EE, boot: 0xE8E6EE } },
  '3_5': { top: 'bare', ink: false, colors: { skin: 0x9A6440, hair: 0x15110F, top: 0x4FA8D8, bottom: 0xE8E6EE, trim: 0x1E2D4A, boot: 0xE8E6EE } },
  '4_0': { top: 'bare', ink: true, colors: { skin: 0xB57A50, hair: 0x15110F, top: 0x7A1F2A, bottom: 0x3A2A20, trim: 0xD79A35, boot: 0x17171B } },
  '4_1': { top: 'bare', ink: true, colors: { skin: 0xB57A50, hair: 0x15110F, top: 0x5A1520, bottom: 0xD79A35, trim: 0x12695F, boot: 0x17171B } },
  '4_2': { top: 'own', ink: false, colors: { skin: 0xA66E48, hair: 0x15110F, top: 0x2A2420, bottom: 0x12695F, trim: 0xD79A35, boot: 0x17171B }, head: { hair: null, scalp: 0.7, beard: 0.5 } },
  '4_3': { top: 'bare', ink: false, colors: { skin: 0xC98F68, hair: 0x17120F, top: 0x12695F, bottom: 0xD79A35, trim: 0x7A1F2A, boot: 0x17171B } },
  '4_4': { top: 'bare', ink: true, colors: { skin: 0xCF9A72, hair: 0x3A1C14, top: 0xD79A35, bottom: 0x12695F, trim: 0x7A1F2A, boot: 0x17171B } },
  '4_5': { top: 'bare', ink: false, colors: { skin: 0xB57A50, hair: 0x17120F, top: 0x7A1F2A, bottom: 0x3A2A20, trim: 0xD79A35, boot: 0x17171B } },
  'Dewi': { top: 'bare', ink: true, colors: { skin: 0xB57A50, hair: 0x15110F, top: 0x0F5A48, bottom: 0x101513, trim: 0xE0AE3C, boot: 0x17171B } },
  'Kerem': { top: 'bare', ink: true, colors: { skin: 0xD8A583, hair: 0x1A1412, top: 0x0E0E11, bottom: 0x17171B, trim: 0xC9952E, boot: 0x17171B }, head: { beard: 0.95 } },
  'Armored': { top: 'vest', ink: true, colors: { skin: 0xB57A50, hair: 0x15110F, top: 0x3A3D46, bottom: 0x24262E, trim: 0x9FB2C8, boot: 0x17171B } },
  'Elite': { top: 'bare', ink: true, colors: { skin: 0xE2AE88, hair: 0x2A2420, top: 0x5A1218, bottom: 0xD9A038, trim: 0xE8E6EE, boot: 0x17171B } },
  'ChampionIstanbul': { top: 'bare', ink: false, colors: { skin: 0xD8A583, hair: 0x2A1C15, top: 0x1B1B20, bottom: 0x5B1218, trim: 0xE8B04B, boot: 0x17171B } },
  'ChampionBerlin': { top: 'bare', ink: true, colors: { skin: 0xE8B897, hair: 0xA9783F, top: 0x24262E, bottom: 0x24262E, trim: 0xE0A92E, boot: 0x17171B } },
  'ChampionRio': { top: 'bare', ink: true, colors: { skin: 0x7C4B30, hair: 0x15110F, top: 0x0E8A4C, bottom: 0x0E8A4C, trim: 0xE7C531, boot: 0xE8E6EE } },
  'ChampionMarseille': { top: 'own', ink: true, colors: { skin: 0xC98F68, hair: 0x17110E, top: 0x1E2D4A, bottom: 0x1E2D4A, trim: 0xE8E6EE, boot: 0x17171B } },
};
// Everything makeFighter needs to draw a rival. `model`: the body of a champion who has one of their own.
export const rivalLook = (id, model) => { const kit = RIVAL_KIT[id || model] || null; return { name: id ? RIVAL_BODY[id] : model, opts: { ...typeLook(rivalType(id, model)), kit, head: kit && kit.head || null } }; };
export const CITY_NAMES = [
  ['Emre', 'Kemal', 'Burak', 'Aylin', 'Selin', 'Zeynep'],
  ['Lukas', 'Felix', 'Leon', 'Lena', 'Mia', 'Hannah'],
  ['Rafael', 'Bruno', 'Caio', 'Larissa', 'Camila', 'Beatriz'],
  ['Yanis', 'Mathis', 'Sofiane', 'Nadia', 'Lea', 'Ines'],
  ['Budi', 'Rizky', 'Agus', 'Putri', 'Sari', 'Wulan'],
];
// Each city's colours, the first one tints its page on the road.
export const CITY_TINTS = [
  [0xD7263D, 0x8E1418, 0xB33A3A, 0x6E2A2A],
  [0x3B5BA5, 0x2B3F73, 0x4E6CB8, 0x23314F],
  [0x2E9D5B, 0x1F6E3F, 0x3DA89F, 0x227A5E],
  [0x2F6FB0, 0xE8E6EE, 0x1E4A7A, 0x9AA7B8],
  [0xC9862E, 0x8C5A1C, 0xD9A548, 0x6B4416],
  [0x5A5A66, 0x2A2833, 0x3E3E48, 0x7A7A86],
];
export const MODELS = [
  { id: 'FighterA', face: '0_0' }, { id: 'FighterD', face: '0_3' }, { id: 'ChampionBerlin', face: '2_0' },
  { id: 'ChampionRio', face: '1_2' }, { id: 'ChampionIstanbul', face: '1_0' }, { id: 'ChampionMarseille', face: '0_1' },
];
// Colours the player can pick for each part of the body.
const KIT = [0xB3121C, 0xFF9500, 0xE7C531, 0x0E8A4C, 0x3DA89F, 0x1C6FB5, 0x6B3FA0, 0xD94F8A, 0xE8E6EE, 0x1B1B20];
// What the player wears over the trunks: nothing, a vest or an open sleeveless jacket ('own'). Looks only.
export const OUTFITS = ['bare', 'vest', 'own'];
// How the player is built. Looks only: reach, speed and strength come from the gym.
export const PLAYER_BUILDS = ['quick', 'athlete', 'brawler', 'tank', 'tall'];
export const START_KIT = { top: 'own', ink: false, build: 'athlete' };
export const LOOK_COLORS = {
  skin: [0xF0C4A4, 0xE2AE88, 0xCF9A72, 0xB57A50, 0x8F5B3A, 0x64402B],
  hair: [0x15110F, 0x3A2116, 0x7A4A22, 0xD9B26A, 0x9C3A1C, 0x8A8783, 0x3D6FB8, 0xC43A6B],
  top: KIT, bottom: KIT, trim: KIT, boot: KIT,
};

// The difficulty wave. Levels do not get harder one by one: every ten levels has its own rise and fall
// (e easy, n normal, h hard, v very hard), and the base only steps up from one ten to the next.
const WAVES = ['eennhenehv', 'enhennevnh', 'nenhnenehv', 'evnenehnnv', 'nhenvenehh', 'enenhevnev'];
export const MOODS = { e: 'easy', n: 'normal', h: 'hard', v: 'very_hard' };
const MOOD_DIFF = { e: 0.84, n: 1, h: 1.16, v: 1.28 };
const MOOD_POWER = { e: 0.9, n: 1, h: 1.1, v: 1.18 };
export const MOOD_GOLD = { e: 0.8, n: 1, h: 1.5, v: 2 };
export const MOOD_GEMS = { e: 0, n: 0, h: 3, v: 6 };
// Two surprise nights in every ten levels: triple gold, two album cards or a handful of gems, on the first win.
const SURPRISES = [{ 4: 'gold', 8: 'card' }, { 3: 'gem', 6: 'gold' }, { 2: 'card', 8: 'gold' }, { 4: 'gem', 6: 'card' }, { 3: 'gold', 7: 'gem' }, { 1: 'card', 6: 'gold' }];
export const SURPRISE_GEMS = 15;
const waveOf = (ten) => (ten < LEAGUE_COUNT ? ten : 1 + (ten * 2) % (WAVES.length - 1));

// story.js knows who comes for the belt; it hands the function over so the two files need not import each other.
let challengerName = () => ({ name: '', look: '0_0' });
export function setChallenger(fn) { challengerName = fn; }

export function levelInfo(n) {
  const league = Math.min(LEAGUE_COUNT - 1, Math.floor((n - 1) / LEVELS_PER_LEAGUE));
  const stage = ((n - 1) % LEVELS_PER_LEAGUE) + 1;
  let type = 'duel';
  if (stage === 10) type = 'champion';
  else if (stage === 5) type = 'mini_boss';
  else if (stage === 2 || stage === 7) type = 'crowd';
  const L = league;
  const ten = Math.floor((n - 1) / LEVELS_PER_LEAGUE), past = Math.max(0, ten - (LEAGUE_COUNT - 1)); // tens past the island's first
  const wave = waveOf(ten), mood = WAVES[wave][stage - 1], surprise = SURPRISES[wave][stage] || '';
  const diff = (1.1 + 0.22 * L + 0.06 * past + 0.012 * (stage - 1)) * MOOD_DIFF[mood];
  // The island's fighters come from every city.
  const city = L < CITY_NAMES.length ? L : (n * 3 + ten) % CITY_NAMES.length;
  let rivalName, rivalModel = null, rivalLook = null, face;
  if (type === 'champion' && n > LEAGUE_COUNT * LEVELS_PER_LEAGUE) {
    const who = challengerName(Math.floor((n - 1) / LEVELS_PER_LEAGUE)); // the story's challenger for the belt
    rivalName = who.name; rivalLook = who.look;
  } else if (type === 'champion') {
    rivalName = T('rival.boss.' + L);
    rivalModel = CHAMPION_MODEL[L]; rivalLook = CHAMPION_LOOK[L];
    if (rivalModel) face = `./img/story/champ-${L}.webp`;
  } else {
    const names = CITY_NAMES[city], who = (n * 5) % names.length;
    const nick = (n * 7 + 3) % 12;
    rivalName = T('rival.name.format', T('rival.nick.' + nick), names[who]);
    rivalLook = city + '_' + who;
  }
  if (rivalLook) { rivalModel = RIVAL_BODY[rivalLook]; face = `./img/rivals/face/${rivalLook}.webp`; }
  const waves = type === 'crowd' ? crowdWaves(L, stage) : null;
  const power = Math.max(100, Math.round((100 + 380 * L + 120 * past + 24 * (stage - 1)) * MOOD_POWER[mood] / 10) * 10);
  return { n, league: L, ten, stage, type, diff, mood, surprise, hp: type === 'crowd' ? 44 : Math.round(115 * (type === 'champion' ? 2.1 : type === 'mini_boss' ? 1.5 : 1)), rivalName, rivalModel, rivalLook, face, city, waves, power };
}

function crowdWaves(L, stage) {
  const extra = stage === 7 ? 1 : 0;
  return [
    { normal: 3 + extra, fast: 0, armored: 0 },
    { normal: 3 + extra, fast: 1 + Math.min(L, 2), armored: 0 },
    { normal: 2 + extra, fast: 1, armored: 1 + Math.min(L, 2) },
  ];
}

// Every level of a glove, a weapon or a skill makes it this much stronger, exactly as the gear screen says.
export const GEAR_MAX_LEVEL = 10, GEAR_LEVEL_GAIN = 0.08;
export const gearGrow = (lv) => 1 + (lv - 1) * GEAR_LEVEL_GAIN;
export const gearPower = (save, id) => gearGrow((save.gearLv && save.gearLv[id]) || 1);
// Average punch of the player (the four of a chain), with the worn glove but without its level.
const barePunch = (save, g) => (1 + save.stats.power * 0.04 + ((save.maxLevel || save.level) - 1) * 0.01) * g.dmg;
export function punchPower(save, glove) {
  const g = glove || GLOVES.find((x) => x.id === save.glove) || GLOVES[0];
  return barePunch(save, g) * gearPower(save, g.id);
}
// Only the gym (stamina) makes the player's health grow.
export const playerHealth = (stamina) => Math.round(TUNE.playerHp + stamina * 6);
// A named rival's health. It grows with the levels, and a player who is far stronger than the level still has to
// land about this many punches: every upgrade shortens the fight, but nobody falls in two seconds. The glove's level
// is left out of the count, so what the gold bought is felt in full.
const LAST = { duel: 14, mini_boss: 30, champion: 42 };
export function rivalHealth(L, save) {
  const base = L.hp * L.diff, chain = TUNE.punch.reduce((a, p) => a + p.dmg, 0) / TUNE.punch.length;
  const g = GLOVES.find((x) => x.id === save.glove) || GLOVES[0];
  const full = (LAST[L.type] || LAST.duel) * chain * barePunch(save, g) * g.speed;
  return Math.round(full > base ? Math.pow(base, 0.2) * Math.pow(full, 0.8) : base);
}

export const RULE_KEY = { duel: 'duel', crowd: 'crowd', mini_boss: 'mini_boss', champion: 'champion' };

// Fight tuning (seconds, metres, points). Rival numbers follow RivalBrain where it has them.
export const TUNE = {
  arenaX: 10.2, arenaZ: 5.7,
  playerSpeed: 4.3, playerHp: 100,
  punchReach: 1.9, kickReach: 2.1, attackRange: 1.7,
  comboWindow: 0.75,
  // After the 4th punch of a chain the player is open for a moment; brings the punch rate near the game's 2.5 a second.
  comboRecover: 0.4,
  // Where a striker plants the feet: this far from the rival, at most `step` metres away from where they stood.
  closeTo: 1.02, closeKick: 1.3, step: 1.25, rivalStep: 0.6,
  punch: [
    { clip: 'Mx_Jab', dmg: 7, contact: 0.12, stay: 0.2, name: 'jab', limb: 'L', kind: 'straight' },
    { clip: 'Mx_Cross', dmg: 9, contact: 0.14, stay: 0.22, name: 'cross', limb: 'R', kind: 'straight' },
    { clip: 'Mx_Hook', dmg: 12, contact: 0.17, stay: 0.22, name: 'hook', limb: 'R', kind: 'side' },
    { clip: 'Mx_Uppercut', dmg: 16, contact: 0.2, stay: 0.2, name: 'uppercut', limb: 'L', kind: 'up' },
  ],
  kick: { clip: 'Mx_Kick', dmg: 9, contact: 0.2, stay: 0.32, cooldown: 2.6 },
  dash: { dist: 3.6, time: 0.2, iframes: 0.28, cooldown: 1.2 },
  shot: { dmg: 6, range: 9.5, rate: 0.28 },
  // A press of kick, dash or skill waits this long for its turn; an older one is forgotten.
  pressKeep: 0.15,
  // Seconds before the skill can be used again, and for the first time after the bell. What each skill does is in SKILLS.
  skill: { cooldown: 18, first: 4 },
  ammoBox: 0.25, // of the weapon's full load
  revive: { hp: 0.5, safe: 3, range: 4, push: 3 },
  rival: {
    attackRange: 1.7, chaseBoost: 1.35,
    windUp: 0.3, hitGap: 0.28, recover: 0.25, guardMin: 0.8, guardMax: 1.6, guardTaken: 0.25,
    retreatMin: 0.4, retreatMax: 0.9, guardChance: 0.3, guardOnHit: 0.35,
    // Poise (same as the game): this many hits inside the window and the rival throws a fast counter.
    poiseHits: 3, poiseWindow: 1.4, counterWindUp: 0.25,
    dashMin: 3, dashMax: 6, dashTime: 0.35, dashCd: 4, dashChance: 0.5,
    speed: 3.0, guardSpeed: 0.5, strikeSpeed: 0.6, retreatSpeed: 0.8, dashSpeed: 4.3, dmg: { jab: 6, cross: 8, uppercut: 11, kick: 10 },
    plainOdds: [30, 25, 30, 15, 0], advOdds: [20, 20, 25, 15, 20],
  },
  lastBreathHits: 5, lastBreathSeconds: 8,
};

// Clip timing (seconds in the Unity import) from ActionClips.cs; scaled to the GLB clip length at runtime.
export const CLIP_TIMES = {
  Mx_Jab: [0.2083, 0.5, 1.7917], Mx_Cross: [0.7083, 1.125, 2], Mx_Hook: [0.8333, 1.1667, 2.1667],
  Mx_Uppercut: [0.375, 0.5833, 1.3333], Mx_Kick: [0.25, 0.6667, 1.5833], Mx_HitHeadLeft: [0, 0, 1.25],
  Mx_HitHeadStraight: [0, 0, 1.25], Mx_HitBody: [0, 0, 1.2083], Mx_Block: [0, 0.2083, 1.75],
  Mx_DodgeRight: [0, 0, 1.4167], Mx_Idle: [0, 0, 3.2917], Mx_KnockedOut: [0, 2.25, 4.9167],
  Mx_GetUp: [0, 0, 8.3333], Mx_Victory: [0, 0, 4.5],
};

export const CARDS = [
  { id: 'iron_fist', group: 'melee', rarity: 'common' },
  { id: 'combo_master', group: 'melee', rarity: 'rare' },
  { id: 'dash_strike', group: 'melee', rarity: 'common' },
  { id: 'stun', group: 'melee', rarity: 'rare' },
  { id: 'shockwave', group: 'melee', rarity: 'epic' },
  { id: 'life_steal', group: 'survival', rarity: 'rare' },
  { id: 'adrenaline', group: 'survival', rarity: 'common' },
  { id: 'shield', group: 'survival', rarity: 'rare' },
  { id: 'light_step', group: 'survival', rarity: 'common' },
  { id: 'one_punch', group: 'bet', rarity: 'epic', risky: true },
  { id: 'cage_match', group: 'bet', rarity: 'rare', risky: true },
  { id: 'rapid_fire', group: 'weapon', rarity: 'common', crowdOnly: true },
  { id: 'spare_magazine', group: 'weapon', rarity: 'common', crowdOnly: true },
  { id: 'second_wind', group: 'survival', rarity: 'rare', crowdOnly: true },
];

export const GLOVES = [
  { id: 'boxing', icon: 'BoxingGlove', dmg: 1, speed: 1, reach: 1, color: 0xE1252B, unlock: 1 },
  { id: 'brass_knuckles', icon: 'BrassKnuckles', dmg: 1.3, speed: 0.85, reach: 1, color: 0xC9A24B, unlock: 6 },
  { id: 'tiger_claw', icon: 'TigerClaw', dmg: 0.9, speed: 1.25, reach: 1, color: 0xFF9500, unlock: 12 },
  { id: 'chain_wrap', icon: 'ChainWrap', dmg: 1.05, speed: 0.95, reach: 1.3, color: 0x9A9AA3, unlock: 18 },
];
export const WEAPONS = [
  { id: 'pistol', icon: 'Pistol', ammo: 24, dmg: 6, rate: 0.28, unlock: 1 },
  { id: 'shotgun', icon: 'Shotgun', ammo: 8, dmg: 16, rate: 0.7, unlock: 9 },
  { id: 'machine_gun', icon: 'MachineGun', ammo: 60, dmg: 3.2, rate: 0.1, unlock: 15 },
  { id: 'sniper', icon: 'Sniper', ammo: 6, dmg: 28, rate: 0.9, unlock: 24 },
];
// The numbers of the game (SkillTuning): `secs` grows with the skill's level, the magazine's box does the same.
export const SKILLS = [
  { id: 'rage', icon: 'Rage', secs: 5, punch: 1.5 }, { id: 'roar', icon: 'Roar', secs: 2, range: 4.5 },
  { id: 'wall', icon: 'Wall', secs: 2, width: 4.4, ahead: 1.4 }, { id: 'magazine', icon: 'Magazine', secs: 0 },
];

// What the piggy bank and the weekly card do (spec 8.7).
export const PIGGY = { perWin: 5, open: 150, max: 500 };
export const WEEKLY = { days: 7, energy: 5, gems: 30 };
// The packs of the spec's table. `price` is the real price (this prototype gives everything for free), `cost` is paid in gems.
export const STORE = [
  { id: 'starter', img: 'Starter', tab: 'featured', price: '1,99 $', title: () => T('store.starter.title'), give: { energy: 10, gems: 200 } },
  { id: 'weekly', img: 'WeeklyCard', tab: 'featured', price: '2,99 $', title: () => T('store.weekly.title') },
  { id: 'piggy', img: 'PiggyBank', tab: 'featured', price: '1,99 $', title: () => T('store.piggy.title') },
  { id: 'ad_pass', img: 'AdPass', tab: 'featured', price: '4,99 $', title: () => T('store.ad_pass.title'), give: { adPass: true } },
  { id: 'full', img: 'FullEnergy', tab: 'currency', cost: 40, title: () => T('store.full_energy.title'), give: { fullEnergy: true } },
  { id: 'silver', img: 'ChestSilver', tab: 'currency', cost: 150, title: () => T('store.silver.title'), give: { gold: 600, gems: 10 } },
  ...[[10, '0,99 $'], [30, '2,49 $'], [80, '4,99 $']].map(([n, price], i) => ({ id: 'energy' + (i + 1), img: 'Energy' + (i + 1), tab: 'currency', price, title: () => T('store.energy.title', n), give: { energy: n } })),
  ...[[100, '0,99 $'], [550, '4,99 $'], [1200, '9,99 $'], [2500, '19,99 $'], [6500, '49,99 $']].map(([n, price], i) => ({ id: 'gems' + (i + 1), img: 'Gems' + (i + 1), tab: 'currency', price, title: () => T('store.gems.amount', n.toLocaleString('tr-TR')), bonus: [0, 10, 20, 26, 30][i], give: { gems: n } })),
];

// The game's day and month turn at midnight in Istanbul (UTC+3 all year), wherever the phone is.
const istanbul = () => new Date(Date.now() + 3 * 36e5);
export const today = () => istanbul().toISOString().slice(0, 10);
export const dayNo = (day) => Math.round(Date.parse(day) / 864e5);
export const month = () => today().slice(0, 7);
// A pass season is a calendar month, the first one January 2027; the months of testing before it count as the first too.
export const seasonNo = (m = month()) => Math.max(1, (m.slice(0, 4) - 2027) * 12 + +m.slice(5));
// Days until the season ends, the running one included.
export function seasonDaysLeft() { const d = istanbul(); return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate() - d.getUTCDate() + 1; }
export const PASS_TIERS = 30;
export const PASS_POINTS_PER_TIER = 100;
// Season fighter set (mirrors Unity SeasonSet and SeasonLooks): 12 season colours, 3 outfit colours each,
// 4 victory moves, 6 hit colours and 4 ring entrances, each picked by the season number.
export const SEASON_MAIN = [0xE1252B, 0x9FD8FF, 0x1A1A22, 0xD9A441, 0x5BD15B, 0x1E6FD9, 0xFF7A3D, 0x7B3FE4, 0xC9CBD6, 0x1FA37A, 0xFF3FA4, 0xB8653A];
export const SEASON_RIM = [0xE8B04B, 0xFFFFFF, 0xE1252B, 0xFFF0C0, 0xD8FF7A, 0x7FD6FF, 0xFFD27A, 0xD7B8FF, 0xFFFFFF, 0x9DF5D1, 0xFFC2E2, 0xFFB27A];
export const HIT_TINTS = ['#FF6A1E', '#7FD6FF', '#8BFF4A', '#B06BFF', '#E8B04B', '#FF3FA4'];
export const OUTFIT_TIERS = [1, 10, 30];
const wrap = (v, n) => ((v % n) + n) % n;
// save.pass.season is the number on screen (1 = first season); the pools count from 0, as in Unity.
export const seasonSet = (season) => ({ look: wrap(season - 1, 12), move: wrap(season - 1, 4), hit: wrap(season, 6), entrance: wrap(season + 1, 4) });
const luma = (c) => (0.2126 * ((c >> 16) & 255) + 0.7152 * ((c >> 8) & 255) + 0.0722 * (c & 255)) / 255;
// Main and trim colour of one outfit variant: 0 the season colour, 1 night, 2 gold.
export function outfitColors(season, variant) {
  const { look } = seasonSet(season), main = SEASON_MAIN[look], rim = SEASON_RIM[look];
  if (variant === 1) return { main: 0x101014, trim: luma(main) < 0.2 ? rim : main };
  if (variant === 2) return { main: 0xE8B04B, trim: luma(main) > 0.55 ? 0x101014 : main, glove: 0xE8B04B };
  return { main, trim: rim };
}
export function passReward(tier, lane, season = 1) {
  // tier is 1-based. Free lane: gold, energy and a chest every fifth tier. Paid lane: the season fighter set.
  if (lane === 'free') {
    if (tier % 5 === 0) return tier === 30 ? { chest: 'gold', gold: 900, gems: 25 } : tier >= 15 ? { chest: 'silver', gold: 450, gems: 10 } : { chest: 'bronze', gold: 220, gems: 5 };
    if (tier % 2 === 0) return { energy: 5 };
    return { gold: 150 + tier * 10 };
  }
  const set = seasonSet(season);
  switch (tier) {
    case 1: return { outfit: 0 };
    case 5: return { hit: set.hit };
    case 10: return { outfit: 1 };
    case 15: return { move: set.move };
    case 20: return { entrance: set.entrance };
    case 25: return { chest: 'gold', gold: 900, gems: 25 };
    case 30: return { outfit: 2 };
  }
  if (tier % 5 === 3) return { chest: 'silver', gold: 450, gems: 10 };
  if (tier % 2 === 1) return { gems: 15 };
  return { gold: 300 + tier * 20 };
}
// The fighter's look from the season set: what a worn (or tried-on) outfit paints, or null when nothing is worn.
export function passLook(save, tryVariant = -1) {
  const worn = save.set && save.set.worn ? save.set.worn.outfit : -1;
  const v = tryVariant >= 0 ? tryVariant : worn;
  if (v == null || v < 0) return save.passGlove ? { glove: 0x3DA89F } : null;
  const c = outfitColors((tryVariant < 0 && save.set.worn.season) || save.pass.season, v); // an older season's set keeps its colours
  return { glove: c.glove != null ? c.glove : c.main, robe: c.main, trim: c.trim, band: c.main };
}
export const isCosmetic = (r) => r.outfit != null || r.hit != null || r.move != null || r.entrance != null;

export const ALBUM_KEYS = [
  '00.cemil', '01.elif', '02.tayfun', '03.riza', '04.nuri', '05.mahmut', '06.deniz', '07.sami', '08.hulya', '09.ayla',
  '10.burak', '11.leyla', '12.hakan', '13.can', '14.ozan', '15.gul', '16.ece', '17.kemal', '18.selin', '19.kaan',
  '20.yusuf', '21.zeynep', '22.erol', '23.arda', '24.huseyin', '25.nazli', '26.asli', '27.levent', '28.oguz', '29.nermin',
  '30.kenji', '31.lucas', '32.aigerim', '33.somchai', '34.ingrid', '35.marcus', '36.mei', '37.diego', '38.amara', '39.volkan',
];

export const GYM_STATS = ['power', 'stamina', 'speed', 'agility', 'accuracy'];

export const DAILY = [
  { id: 'clear', goal: 2, key: 'task.clear_levels' },
  { id: 'punch_ko', goal: 3, key: 'task.punch_knockouts' },
  { id: 'gym', goal: 1, key: 'task.gym_sessions' },
];
