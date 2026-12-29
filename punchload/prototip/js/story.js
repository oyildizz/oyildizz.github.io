// The story: four scenes for every ten levels, and it never runs out.
// Chapters 0-5 are the six cities (Usta's notebook). Chapters 6-17 are the written cases about the Table.
// From chapter 18 on every chapter is an envelope put together from the pools below, with a new challenger and city.
import { T, CITY_NAMES, LEVELS_PER_LEAGUE, setChallenger } from './data.js';

// [speaker, picture]; 'c' is the city of the chapter. The words are in strings.json under story.*
const CITY = [
  [[['salih', 'c'], ['salih', 'tape'], ['usta', 'tape']], [['salih', 'bandage'], ['salih', 'c']], [['champ0', 'c'], ['champ0', 'c']], [['champ0', 'c'], ['page', 'page'], ['page', 'page'], ['unknown', 'phone']]],
  [[['salih', 'c'], ['defne', 'c'], ['defne', 'c']], [['defne', 'cctv'], ['defne', 'cctv']], [['champ1', 'c'], ['champ1', 'c']], [['champ1', 'c'], ['page', 'page'], ['page', 'page'], ['salih', 'c'], ['defne', 'c']]],
  [[['defne', 'c'], ['salih', 'c']], [['defne', 'poster'], ['defne', 'poster']], [['salih', 'c'], ['champ2', 'c']], [['salih', 'poster'], ['salih', 'c'], ['page', 'page'], ['page', 'page'], ['unknown', 'phone']]],
  [[['defne', 'c'], ['salih', 'c']], [['defne', 'ledger'], ['defne', 'ledger']], [['champ3', 'c'], ['champ3', 'c']], [['champ3', 'c'], ['page', 'page'], ['page', 'page'], ['usta', 'phone'], ['defne', 'c']]],
  [[['salih', 'c'], ['salih', 'c']], [['defne', 'map']], [['champ4', 'c'], ['champ4', 'c']], [['page', 'page'], ['page', 'page'], ['salih', 'c'], ['hood', 'phone']]],
  [[['defne', 'c'], ['salih', 'c']], [['usta', 'c'], ['usta', 'c']], [['hood', 'c'], ['kerem', 'c']], [['page', 'page'], ['usta', 'c'], ['kerem', 'belt'], ['unknown', 'phone']]],
];
const CASE = [
  { city: 1, scenes: [[['defne', 'belt'], ['kerem', 'table'], ['salih', 'c']], [['defne', 'ledger'], ['defne', 'ledger']], [['rival', 'c']], [['rival', 'c'], ['defne', 'c'], ['unknown', 'phone']]] },
  { city: 3, scenes: [[['kerem', 'c'], ['champ3', 'c']], [['champ3', 'c'], ['defne', 'envelope']], [['rival', 'c']], [['rival', 'c'], ['champ3', 'c'], ['unknown', 'phone']]] },
  { city: 0, scenes: [[['salih', 'c'], ['usta', 'c']], [['defne', 'poster'], ['kerem', 'c']], [['rival', 'c'], ['rival', 'c']], [['usta', 'c'], ['kerem', 'c'], ['unknown', 'phone']]] },
  { city: 2, scenes: [[['defne', 'c'], ['champ2', 'c']], [['defne', 'c']], [['rival', 'c']], [['rival', 'c'], ['kerem', 'c'], ['unknown', 'phone']]] },
  { city: 4, scenes: [[['salih', 'c'], ['champ4', 'c']], [['defne', 'envelope']], [['rival', 'c']], [['defne', 'c'], ['usta', 'table'], ['unknown', 'phone']]] },
  { city: 1, scenes: [[['usta', 'table'], ['kerem', 'c'], ['usta', 'c']], [['defne', 'table']], [['rival', 'envelope']], [['rival', 'c'], ['defne', 'table'], ['unknown', 'phone']]] },
  { city: 3, scenes: [[['defne', 'c'], ['salih', 'table']], [['champ3', 'c'], ['page', 'page']], [['rival', 'c']], [['rival', 'c'], ['defne', 'c'], ['unknown', 'phone']]] },
  { city: 2, scenes: [[['champ2', 'c'], ['champ2', 'c']], [['defne', 'phone'], ['defne', 'c']], [['rival', 'c']], [['champ2', 'c'], ['unknown', 'phone']]] },
  { city: 4, scenes: [[['champ4', 'map'], ['salih', 'c']], [['defne', 'map']], [['rival', 'c']], [['rival', 'c'], ['champ4', 'c'], ['unknown', 'phone']]] },
  { city: 1, scenes: [[['champ1', 'c']], [['defne', 'ledger'], ['salih', 'c']], [['rival', 'c']], [['champ1', 'c'], ['unknown', 'phone']]] },
  { city: 2, scenes: [[['usta', 'c'], ['kerem', 'c'], ['usta', 'c']], [['defne', 'poster']], [['rival', 'c']], [['rival', 'c'], ['salih', 'c'], ['unknown', 'phone']]] },
  { city: 0, scenes: [[['salih', 'phone'], ['defne', 'c'], ['champ0', 'c']], [['usta', 'c'], ['champ0', 'c']], [['champ0', 'c'], ['rival', 'c']], [['page', 'page'], ['usta', 'c'], ['defne', 'envelope'], ['champ0', 'phone']]] },
];
const POOL = {
  arrive: [['defne', 'envelope'], ['salih', 'belt'], ['kerem', 'c'], ['defne', 'envelope'], ['salih', 'c'], ['kerem', 'envelope'], ['defne', 'c'], ['salih', 'c']],
  clue: [['defne', 'phone'], ['salih', 'bandage'], ['defne', 'ledger'], ['kerem', 'phone'], ['defne', 'cctv'], ['usta', 'tape'], ['defne', 'envelope'], ['salih', 'c']],
  eve: [['rival', 'c'], ['rival', 'c'], ['rival', 'c'], ['rival', 'c'], ['rival', 'c'], ['rival', 'c'], ['rival', 'c'], ['rival', 'c']],
  end: [['rival', 'c'], ['rival', 'c'], ['rival', 'map'], ['rival', 'c'], ['rival', 'bandage'], ['rival', 'c'], ['rival', 'c'], ['rival', 'table']],
  last: [['champ0', 'phone'], ['champ0', 'phone'], ['champ0', 'phone'], ['champ0', 'phone'], ['champ0', 'phone'], ['champ0', 'phone'], ['champ0', 'phone'], ['champ0', 'phone']],
};

const KIND = ['arrive', 'clue', 'eve', 'end'];
export const CITIES = 6;
export const SCENES = 4;
const WRITTEN = CITIES + CASE.length;

// How many scenes a player whose furthest level is maxLevel has reached.
export function reached(maxLevel) {
  const c = Math.floor((maxLevel - 1) / LEVELS_PER_LEAGUE), stage = ((maxLevel - 1) % LEVELS_PER_LEAGUE) + 1;
  return c * SCENES + 1 + (stage > 5 ? 1 : 0) + (stage === 10 ? 1 : 0);
}
// The level a player has to reach (or, for the last scene, pass) to see a scene.
export function levelOf(id) { return Math.floor(id / SCENES) * LEVELS_PER_LEAGUE + [1, 6, 10, 11][id % SCENES]; }

export function cityOf(chapter) {
  if (chapter < CITIES) return chapter;
  if (chapter < WRITTEN) return CASE[chapter - CITIES].city;
  return ((chapter - WRITTEN) * 3 + 1) % 5; // never the same city twice in a row
}
// The man or woman who comes for the belt in this chapter; also the champion of its tenth level.
export function challenger(chapter) {
  const names = CITY_NAMES[cityOf(chapter) % CITY_NAMES.length], who = (chapter * 7 + 1) % names.length;
  return T('rival.name.format', T('rival.nick.' + ((chapter * 5 + 2) % 12)), names[who]);
}
setChallenger((chapter) => ({ name: challenger(chapter), look: (cityOf(chapter) % CITY_NAMES.length) + '_' + ((chapter * 7 + 1) % 6) }));
export const book = (chapter) => (chapter < CITIES ? 0 : chapter < WRITTEN ? 1 : 2);
export function title(chapter) {
  if (chapter < CITIES) return T('road.tab.' + chapter);
  return chapter < WRITTEN ? T('story.case.' + (chapter - CITIES) + '.title') : T('story.envelope', chapter - WRITTEN + 1);
}
export const lesson = (chapter) => (chapter < CITIES ? T('story.city.' + chapter + '.title') : '');

const who = (id, chapter) => (id === 'rival' ? challenger(chapter) : id === 'hood' ? '?' : id === 'page' ? '' : id.startsWith('champ') ? T('rival.boss.' + id[5]) : T('story.who.' + id));

// The lines of a scene, ready to show.
export function scene(id) {
  const chapter = Math.floor(id / SCENES), kind = id % SCENES, city = cityOf(chapter);
  const args = [challenger(chapter), T('road.tab.' + city), T('road.tab.' + cityOf(chapter + 1))];
  const line = ([speaker, art], key) => ({ speaker, name: who(speaker, chapter), art: art === 'c' ? 'c' + city : art, text: T(key, ...args) });
  let lines;
  if (chapter < CITIES) lines = CITY[chapter][kind].map((l, i) => line(l, `story.city.${chapter}.${KIND[kind]}.${i}`));
  else if (chapter < WRITTEN) lines = CASE[chapter - CITIES].scenes[kind].map((l, i) => line(l, `story.case.${chapter - CITIES}.${KIND[kind]}.${i}`));
  else {
    const n = chapter - WRITTEN, turn = Math.floor(n / 8);
    // Each pool is walked with its own step, so the same two lines meet again only after many chapters.
    const pick = (pool, step) => { const i = (n * step + turn * ((step + 1) / 2)) % 8; return line(POOL[pool][i], `story.pool.${pool}.${i}`); };
    lines = kind === 0 ? [pick('arrive', 1)] : kind === 1 ? [pick('clue', 3)] : kind === 2 ? [pick('eve', 5)] : [pick('end', 7), pick('last', 1)];
  }
  return { id, chapter, kind, city, lines };
}
