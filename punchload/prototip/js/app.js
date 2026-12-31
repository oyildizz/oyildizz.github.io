// Punchload web prototype: screens, save and flow. All visible text comes from strings.json.
import {
  T, loadStrings, levelInfo, rivalHealth, LEAGUE_COUNT, LEVELS_PER_LEAGUE, MODELS, LOOK_COLORS, GLOVES, WEAPONS, SKILLS, STORE,
  TUNE, PASS_TIERS, PASS_POINTS_PER_TIER, passReward, passLook, outfitColors, seasonSet, isCosmetic, FINISHER_TIER, OUTFIT_TIERS, SEASON_MAIN, HIT_TINTS, ALBUM_KEYS, MOODS, MOOD_GOLD, MOOD_GEMS, SURPRISE_GEMS, GYM_STATS, DAILY, CARDS, crowdLooks, rivalLook, playerLook, OUTFITS, PLAYER_BUILDS, START_KIT, rivalType,
  GEAR_MAX_LEVEL, gearGrow, PIGGY, WEEKLY, today, dayNo, month, seasonNo, seasonDaysLeft,
} from './data.js';
import { THREE, startLoop, facePicture, loadCore, manager, Showcase, PEOPLE, ORIGINALS, KIT_COLORS, view, renderer, preloadBody, loadRingAssets, loadStand } from './engine.js';
import { Fight, warmUp, previewFinisher } from './fight.js';
import { FINISHERS, finisherOf, tintsOf, MASTERY } from './finishers.js';
import { sfx, unlockAudio, setSound, setMusic, playMusic, fetchSounds, soundState } from './sfx.js';
import * as story from './story.js';
import { isTurned, turn, pointer } from './stage.js';
import { GymRoom } from './gymroom.js';
import { openChest, polishCard } from './chest.js';
import { Drill, DRILL, drillFor, multiplier, GEAR_MAX, GEAR_STEP, GEAR_COST } from './drill.js';

// ---------- stage scaling ----------
const bg = document.getElementById('bg');
const ui = document.getElementById('ui');
const S = { s: 1, W: 844, H: 390, sl: 0, sr: 0, sb: 0 };
const probe = document.createElement('div');
probe.style.cssText = 'position:fixed;left:0;top:0;padding-left:env(safe-area-inset-left);padding-right:env(safe-area-inset-right);padding-top:env(safe-area-inset-top);padding-bottom:env(safe-area-inset-bottom);visibility:hidden;pointer-events:none';
document.body.appendChild(probe);
// iPhone Safari: size to the visible area (toolbars and tab bar excluded) and keep the stage pinned to it,
// so the screens don't slide or get cut when the bars move or the page is nudged.
const vv = window.visualViewport;
function layout() {
  // The keyboard makes the window low; the screen keeps its size until the typing is over.
  if (document.activeElement && document.activeElement.tagName === 'INPUT') return;
  const vw = vv ? vv.width : window.innerWidth, vh = vv ? vv.height : window.innerHeight, side = isTurned();
  const w = side ? vh : vw, h = side ? vw : vh;
  const ox = vv ? vv.offsetLeft : 0, oy = vv ? vv.offsetTop : 0;
  const cs = getComputedStyle(probe), inset = (side1, turned1) => parseFloat(cs['padding' + (side ? turned1 : side1)]) || 0;
  const sb = inset('Bottom', 'Left');
  S.s = Math.min(w / 760, (h - sb) / 390); // 390 of the design's pixels always stay above the phone's home bar
  S.W = w / S.s; S.H = h / S.s;
  S.sl = inset('Left', 'Top') / S.s; S.sr = inset('Right', 'Bottom') / S.s; S.sb = sb / S.s;
  for (const el of [bg, ui]) { el.style.width = S.W + 'px'; el.style.height = S.H + 'px'; el.style.left = ox + 'px'; el.style.top = oy + 'px'; el.style.transform = `${turn(vw)}scale(${S.s})`; }
  document.body.classList.toggle('turned', side);
  ui.style.setProperty('--sl', S.sl + 'px'); ui.style.setProperty('--sr', S.sr + 'px'); ui.style.setProperty('--sb', S.sb + 'px');
}
window.addEventListener('resize', layout);
window.addEventListener('orientationchange', () => setTimeout(layout, 300));
if (vv) { vv.addEventListener('resize', layout); vv.addEventListener('scroll', layout); }
document.addEventListener('focusout', () => setTimeout(layout, 120)); // whatever changed while someone was typing
// Double taps are kept from zooming by touch-action in style.css (every tap still counts); this stops Safari's pinch.
for (const g of ['gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(g, (e) => e.preventDefault(), { passive: false });
document.addEventListener('scroll', () => { if (window.scrollX || window.scrollY) window.scrollTo(0, 0); });
layout();

// ---------- save ----------
const KEY = 'punchload.proto.v2';
const mem = {};
const store = {
  get() { try { return localStorage.getItem(KEY); } catch (e) { return mem[KEY] || null; } },
  set(v) { try { localStorage.setItem(KEY, v); } catch (e) { mem[KEY] = v; } },
  clear() { try { localStorage.removeItem(KEY); } catch (e) { delete mem[KEY]; } },
};
function fresh() {
  return {
    v: 2, asMade: 1, prologueDone: false, charDone: false, model: 'FighterA', paint: null, kit: { ...START_KIT }, nick: '',
    level: 1, maxLevel: 1, story: 0, stars: {}, attempts: {},
    gold: 300, gems: 50, energy: 5, energyMax: 5, energyAt: Date.now(), gunCharges: 3,
    xp: 0, plevel: 1,
    stats: { power: 0, stamina: 0, speed: 0, agility: 0, accuracy: 0 },
    glove: 'boxing', weapon: 'pistol', skill: 'rage', gearLv: {},
    daily: { day: today(), prog: { clear: 0, punch_ko: 0, gym: 0 }, claimed: {} },
    pass: { season: seasonNo(), month: month(), points: 0, owned: false, claimed: {} }, passGlove: false,
    set: { owned: [], worn: { outfit: -1, season: 0, hit: -1, move: -1, entrance: -1 }, loopDay: '' }, finisher: null, finKo: {}, finTint: {},
    album: {}, cardLv: {}, freshCards: {}, albumPaid: {}, nameStyle: -1, settings: { sound: true, stick: 'left', vibration: true },
    history: [], met: {}, wins: 0, punchKo: 0, gunKo: 0, streak: 0, bestStreak: 0, fastestKo: 0, bestCombo: 0, adPass: false, owned: {}, piggy: 0, weekly: { from: '', last: '' },
  };
}
// How a piece of a season set is written down: kind, number (a finisher's id) and, for outfits and finishers, the season it was won in.
function piece(kind, n, season) { return kind + ':' + n + (kind === 'outfit' || kind === 'finisher' ? ':' + season : ''); }
// Card polish: copies and gold give a card its next frame (silver, gold, legend). Looks only, never strength.
const ALBUM_TIER = (i) => (i % 10 === 9 ? 'gold' : i % 10 >= 7 ? 'rare' : 'common');
const CARD_STEPS = { common: [2, 4, 8], rare: [2, 3, 5], gold: [1, 2, 3] };
const CARD_COST = [100, 300, 800];
const CARD_GOLD = { common: 25, rare: 75, gold: 250 }; // for a copy the card has no use for
const CARD_FRAME = ['#cfd6e4', '#FFC857', '#FF5A7A'];
const CARD_NEED = (i) => CARD_STEPS[ALBUM_TIER(i)].reduce((a, b) => a + b, 0);
let save = (() => { try { const s = JSON.parse(store.get()); if (s && s.v === 2) return upgrade(Object.assign(fresh(), s), s); } catch (e) {} return fresh(); })();
// Saves from before the story: earlier scenes count as seen (they can be replayed in the file), the latest one plays.
function upgrade(s, old) {
  if (old.story == null) s.story = Math.max(0, story.reached(s.maxLevel) - 1);
  if (s.model === 'Mannequin') { s.model = 'FighterA'; s.paint = { top: { orange: 0xFF9500, teal: 0x3DA89F, white: 0xE8E6EE, yellow: 0xE7C531 }[s.outfit] || 0xFF9500 }; }
  // The uploaded fighters are back: whoever never picked clothes gets them as they were made.
  if (!old.asMade) { s.asMade = 1; const k = s.kit || {}; if (s.model.startsWith('Fighter') && !s.paint && k.top === 'bare' && !k.ink) s.kit = { ...k, top: 'own' }; }
  if (!old.cardLv) { // copies past what a card can use turn into gold once
    ALBUM_KEYS.forEach((k, i) => { s.gold += Math.max(0, (s.album[k] || 0) - 1 - CARD_NEED(i)) * CARD_GOLD[ALBUM_TIER(i)]; });
  }
  s.level = s.maxLevel; // playing an old level again used to move the next fight back
  // The pass runs by the calendar month; what was earned before that belongs to the running one. Set pieces carry their season.
  // Whoever played before the first season's January is already in it and keeps the points.
  if (!s.pass.month || s.pass.month < month() && seasonNo(s.pass.month) === seasonNo()) { s.pass.month = month(); s.pass.season = seasonNo(); }
  if (s.set.owned.some((o) => typeof o === 'number')) s.set.owned = s.set.owned.map((o) => (typeof o === 'number' ? piece('outfit', o, s.pass.season) : o));
  if (s.set.worn.outfit >= 0 && !s.set.worn.season) s.set.worn.season = s.pass.season;
  for (const k of ['hit', 'move', 'entrance']) if (s.set.worn[k] >= 0 && !s.set.owned.includes(piece(k, s.set.worn[k]))) s.set.owned.push(piece(k, s.set.worn[k]));
  // Tier 25 used to be a gold chest: whoever took it already may take the finisher too.
  if (s.pass.claimed['paid' + FINISHER_TIER]) { const r = passReward(FINISHER_TIER, 'paid', s.pass.season, s.set.owned); if (r.finisher && !s.set.owned.includes(piece('finisher', r.finisher, s.pass.season))) delete s.pass.claimed['paid' + FINISHER_TIER]; }
  if (s.maxLevel === 60 && s.stars[60]) { s.maxLevel = 61; if (s.level === 60) s.level = 61; } // the road used to end at 60
  return s;
}
function persist() { store.set(JSON.stringify(save)); }
const ENERGY_MIN = 20;
// Bought energy can stand above the full tank; '25/5' would only confuse.
const energyText = () => (save.energy > save.energyMax ? save.energy : save.energy + '/' + save.energyMax);
function tickEnergy() {
  if (save.energy >= save.energyMax) { save.energyAt = Date.now(); return; }
  const n = Math.floor((Date.now() - save.energyAt) / (ENERGY_MIN * 60000));
  if (n > 0) { save.energy = Math.min(save.energyMax, save.energy + n); save.energyAt += n * ENERGY_MIN * 60000; persist(); }
}
function tickDaily() {
  tickSeason();
  if (save.daily.day !== today()) { save.daily = { day: today(), prog: { clear: 0, punch_ko: 0, gym: 0 }, claimed: {} }; persist(); }
}
// A new month is a new pass: points, claims and the premium lane start over, the set pieces stay. Rewards that were
// reached but never taken are added first; the lobby then says what came (save.seasonNews).
function tickSeason() {
  if (save.pass.month === month()) return;
  const keys = passClaims(), old = save.pass.season, sure = passCards(), news = { season: old, n: keys.length, gold: 0, gems: 0, energy: 0, cards: 0, looks: 0 };
  for (const key of keys) {
    const r = rewardAt(+key.slice(4), key.slice(0, 4), old);
    for (const k of ['gold', 'gems', 'energy']) { save[k] += r[k] || 0; news[k] += r[k] || 0; }
    if (r.chest) news.cards += chestCards(key, r, sure).length;
    if (isCosmetic(r)) { ownPiece(r, old); news.looks++; }
  }
  save.pass = { season: seasonNo(), month: month(), points: 0, owned: false, claimed: {} }; save.set.loopDay = '';
  if (news.n) save.seasonNews = news;
  persist();
}
const COSMETICS = ['outfit', 'hit', 'move', 'entrance', 'finisher'];
const rewardAt = (t, lane, season = save.pass.season) => passReward(t, lane, season, save.set.owned);
// Puts a set piece into the wardrobe; returns its kind and number.
function ownPiece(r, season) {
  const kind = COSMETICS.find((k) => r[k] != null), id = piece(kind, r[kind], season);
  if (!save.set.owned.includes(id)) save.set.owned.push(id);
  return kind;
}
function task(kind, n = 1) {
  tickDaily();
  const d = DAILY.find((t) => t.id === kind);
  if (!d) return;
  const before = save.daily.prog[kind] || 0;
  save.daily.prog[kind] = Math.min(d.goal, before + n);
  if (before < d.goal && save.daily.prog[kind] >= d.goal) { toast(T('game.daily.task_done')); addPass(20); }
  persist();
}
function addPass(p) { tickSeason(); save.pass.points = Math.min(PASS_TIERS * PASS_POINTS_PER_TIER, save.pass.points + p); }
function give(g) {
  if (!g) return;
  if (g.gold) save.gold += g.gold;
  if (g.gems) save.gems += g.gems;
  if (g.energy) save.energy += g.energy;
  if (g.fullEnergy) save.energy = Math.max(save.energy, save.energyMax);
  if (g.adPass) save.adPass = true;
  if (g.glove) save.passGlove = true;
  if (g.finisher) { ownPiece(g, save.pass.season); save.finisher = g.finisher; } else if (isCosmetic(g)) { const kind = ownPiece(g, save.pass.season); save.set.worn[kind] = g[kind]; if (kind === 'outfit') save.set.worn.season = save.pass.season; }
  persist();
}
// Album cards out of a chest (as many as in the game: bronze 1, silver 2, gold 3), from the leagues reached so far.
const CHEST_CARDS = { bronze: 1, silver: 2, gold: 3 };
const CARD_COLOR = { common: '#C9CBD6', rare: '#8FC7E8', gold: '#E8B04B' };
const openCards = () => Math.min(4, Math.floor((save.maxLevel - 1) / 10) + 1) * 10;
function drawCards(n) {
  const open = openCards();
  return Array.from({ length: n }, () => addCard(Math.floor(Math.random() * open)));
}
// Whatever is paid for holds no luck: the next `n` cards the album needs, the missing ones first, then copies for the
// cards that stand lowest. The same album always gives the same cards, so they can be named before anything is paid.
// `taken`: cards already promised by chests in front of this one, by number; it is filled on.
function nextCards(n, taken = {}) {
  const open = openCards(), list = [];
  const rank = (i) => { const k = ALBUM_KEYS[i], have = (save.album[k] || 0) + (taken[i] || 0); return [have ? 1 : 0, have - 1 < CARD_NEED(i) ? 0 : 1, save.cardLv[k] || 0, have, i]; };
  while (list.length < n) {
    let best = 0, top = null;
    for (let i = 0; i < open; i++) { const r = rank(i), d = top ? r.findIndex((v, j) => v !== top[j]) : 0; if (!top || d >= 0 && r[d] < top[d]) { top = r; best = i; } }
    taken[best] = (taken[best] || 0) + 1; list.push(best);
  }
  return list;
}
// The cards in the paid lane's chests, by tier. They follow the album until the pass is bought; from then on they are
// written down, so everybody gets exactly the cards they saw.
function passCards() {
  const P = save.pass; if (P.owned && P.cards) return P.cards;
  const out = {}, taken = {};
  for (let t = 1; t <= PASS_TIERS; t++) { const r = rewardAt(t, 'paid'); if (r.chest && !P.claimed['paid' + t]) out[t] = nextCards(CHEST_CARDS[r.chest], taken); }
  if (P.owned) { P.cards = out; persist(); }
  return out;
}
// Opens one chest of the pass: luck in the free lane, the promised cards in the paid one.
const chestCards = (key, r, sure) => (key.startsWith('paid') && sure[+key.slice(4)] ? sure[+key.slice(4)].map(addCard) : drawCards(CHEST_CARDS[r.chest]));
const cardName = (i) => T('album.card.' + ALBUM_KEYS[i] + '.name');
// One card into the album. A copy fills the card's next frame; one it has no use for pays gold.
function addCard(i) {
  const key = ALBUM_KEYS[i], had = save.album[key] || 0, gold = had && had - 1 >= CARD_NEED(i) ? CARD_GOLD[ALBUM_TIER(i)] : 0;
  save.album[key] = had + 1; save.gold += gold;
  if (!had) save.freshCards[key] = 1;
  const p = polish(i);
  return { i, key, isNew: !had, gold, note: !had ? T('chest.card.new') : gold ? T('album.copy.gold', gold) : p.full ? T('chest.card.again') : p.ready ? T('album.copy.ready') : T('album.copy.count', p.have, p.need) };
}
// Where a card stands: its level, the copies in hand for the next frame and what that frame asks for.
function polish(i) {
  const key = ALBUM_KEYS[i], lv = save.cardLv[key] || 0, steps = CARD_STEPS[ALBUM_TIER(i)], owned = save.album[key] || 0;
  const have = Math.max(0, owned - 1 - steps.slice(0, lv).reduce((a, b) => a + b, 0)), full = lv >= steps.length;
  return { lv, full, have, need: full ? 0 : steps[lv], cost: full ? 0 : CARD_COST[lv], ready: !!owned && !full && have >= steps[lv] };
}
// Album rewards of one league: the whole set, then the whole set in each frame. Returns the first one not taken yet.
function setGoal(t) {
  for (let lv = 0; lv <= 3; lv++) {
    if (save.albumPaid[t + '.' + lv]) continue;
    const got = ALBUM_KEYS.slice(t * 10, t * 10 + 10).filter((k) => save.album[k] && (save.cardLv[k] || 0) >= lv).length;
    return { id: t + '.' + lv, lv, got, ready: got === 10 };
  }
  return null;
}
const polishReady = () => ALBUM_KEYS.filter((k, i) => { const p = polish(i); return p.ready && save.gold >= p.cost; }).length + [0, 1, 2, 3].filter((t) => setGoal(t)?.ready).length;
// Shows one chest opening for rewards that are already given. chests: the kinds opened together (the best one is drawn),
// g: { gold, gems, energy }, looks: pass looks won in the same tap, pack: a store pack shown in a gold chest instead,
// cards: what addCard returned for the cards inside; left out, the chests draw theirs.
function chestShow(chests, g, looks, done, pack = null, cards = null) {
  const kind = ['gold', 'silver', 'bronze'].find((k) => chests.includes(k)) || 'gold';
  cards = cards || drawCards(chests.reduce((n, k) => n + CHEST_CARDS[k], 0)); persist();
  const pic = (n) => `<img src="./img/pass/${n}.png" alt="">`, items = [];
  if (g.gold) items.push({ art: pic('coins'), name: '+' + fmt(g.gold), amount: g.gold, note: T('result.reward.gold'), color: '#E8B04B' });
  if (g.gems) items.push({ art: pic('gems'), name: '+' + fmt(g.gems), amount: g.gems, note: T('result.reward.gems'), color: '#8FC7E8' });
  if (g.energy) items.push({ art: pic('energy'), name: '+' + g.energy, amount: g.energy, note: T('chest.energy'), color: '#3DA89F' });
  cards.sort((x, y) => y.isNew - x.isNew).slice(0, 3).reverse().forEach((c) => items.push({ art: `<img src="${cardArt(c.key)}" alt="">`, name: T('album.card.' + c.key + '.name'), note: c.note, color: CARD_COLOR[ALBUM_TIER(c.i)], card: true, isNew: c.isNew, rare: c.isNew && ALBUM_TIER(c.i) !== 'common' }));
  if (cards.length > 3) items.push({ art: ic('album'), name: '+' + (cards.length - 3), note: T('chest.cards.more'), color: '#C9CBD6' });
  looks.slice(0, 3).forEach((r) => items.push({ art: rewardArt(r), name: rewardName(r), note: rewardKind(r), color: '#E1252B', rare: true }));
  if (looks.length > 3) items.push({ art: ic('star'), name: '+' + (looks.length - 3), note: T('chest.looks.more'), color: '#E1252B' });
  if (pack) items.push(...pack.items);
  const title = pack ? pack.title : T('gear.chest.' + kind).toLocaleUpperCase('tr') + (chests.length > 1 ? ` x${chests.length}` : '');
  openChest(ui, { kind, items, done,
    text: { title, tap: T('chest.tap'), next: T('chest.next'), left: (n) => T('chest.left', n), all: T('chest.all'), skip: T('chest.skip'), take: T('chest.take'), fresh: T('album.card.new') },
    sounds: { land: () => sfx.crackSoft(), hit: (n) => sfx.punch(n), open: () => { sfx.ko(); sfx.jackpot(); }, item: (it) => (it.rare ? sfx.rare() : it.card ? sfx.page() : sfx.coin()), charge: () => sfx.charge(), all: () => sfx.win() } });
}
function addXp(n) {
  save.xp += n;
  while (save.xp >= xpNeed()) { save.xp -= xpNeed(); save.plevel++; }
}
const xpNeed = () => 100 + (save.plevel - 1) * 40;
const power = () => Math.round(100 + Object.values(save.stats).reduce((a, b) => a + b, 0) * STAT_POWER + (save.plevel - 1) * 10 + (gearLv(save.glove) + gearLv(save.weapon) - 2) * GEAR_POWER + (GLOVES.findIndex((g) => g.id === save.glove)) * 20);
const STAT_POWER = 12, GEAR_POWER = 15; // what one stat point and one gear level add to the power rating
const gearLv = (id) => save.gearLv[id] || 1;

// ---------- helpers ----------
const $ = (sel, root = ui) => root.querySelector(sel);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
// Re-trigger a CSS animation class on an element.
function restart(el, cls) { if (!el) return; el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); }
const TOUCH = window.matchMedia('(pointer:coarse)').matches || navigator.maxTouchPoints > 0; // no keyboard hints there
const GUN_PRICE = 150;
const ic = (name, cls = '') => `<i class="ic ${cls}" style="--ic:url(./img/icons/${name}.png)"></i>`;
const fmt = (n) => Math.round(n).toLocaleString('tr-TR');
const hex = (c) => '#' + c.toString(16).padStart(6, '0');
const starsHtml = (n, max = 3, size = 14) => `<span class="stars">${[0, 1, 2].slice(0, max).map((i) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24"><path d="M12 2l3 7 7 .6-5.3 4.7 1.6 7.2L12 17.8 5.7 21.5l1.6-7.2L2 9.6 9 9z" fill="${i < n ? '#E8B04B' : '#2A2A31'}"/></svg>`).join('')}</span>`;
let safeEl = null;
function mount(html, cls = '') {
  const toasts = ui.querySelectorAll('.toast'); // a message shown just before a redraw stays up
  ui.innerHTML = `<div class="safe ${cls}"><div class="screen fadein">${html}</div></div>`;
  safeEl = ui.firstChild;
  toasts.forEach((t) => ui.appendChild(t));
  return safeEl;
}
function on(sel, ev, fn, root = ui) { root.querySelectorAll(sel).forEach((el) => el.addEventListener(ev, (e) => { if (ev === 'click') sfx.tap(); fn(e, el); })); }
function toast(text) {
  const t = document.createElement('div'); t.className = 'toast body b6'; t.textContent = text;
  ui.appendChild(t); setTimeout(() => t.remove(), 2500);
}
function modal(html, onMount) {
  const m = document.createElement('div'); m.className = 'modal'; m.innerHTML = `<div class="panel">${html}</div>`;
  ui.appendChild(m);
  const close = () => m.remove();
  if (onMount) onMount(m, close);
  return close;
}
function backdrop(kind = 'lobby') {
  if (kind === 'none') { bg.innerHTML = ''; return; }
  if (kind === 'plain') { bg.innerHTML = '<div class="bd-plain"></div>'; return; }
  if (kind === 'look') { bg.innerHTML = '<div class="bd-look"></div><div class="bd-name" id="bigname"></div>'; return; }
  if (kind === 'poster') { bg.innerHTML = '<div class="bd-arena vs-bg"></div><div class="po-l"></div><div class="po-r"></div><div class="po-seam"></div>'; return; }
  if (kind === 'arena') { bg.innerHTML = '<div class="bd-arena"></div>'; return; }
  if (kind.startsWith('city')) { bg.innerHTML = `<div class="bd-city" style="background-image:url(${art('c' + kind.slice(4))})"></div><div class="bd-shade"></div>`; return; }
  bg.innerHTML = '<div class="bd-hall"></div>'; // the ring itself, seen from where the fighter stands
}
function no3d() { view.scene = null; view.camera = null; view.update = null; renderer.setClearColor(0x000000, 0); }

// ---------- 3D showcase ----------
const show = new Showcase();
let showKey = '';
// The poster before a fight: the player on the left, the people of the level on the right, turned to each other.
async function showFoes(L) {
  const look = passLook(save), key = 'foe|' + L.n + '|' + JSON.stringify([save.model, save.paint, save.kit, save.glove, look]);
  if (key !== showKey) {
    showKey = key;
    const c = crowdLooks(L.city), who = L.type === 'crowd' ? [c.normal[0], c.fast[L.n % 3], c.armored[0]] : [L.rivalLook];
    const glove = GLOVES.find((g) => g.id === save.glove) || GLOVES[0];
    const me = { name: save.model, opts: { ...playerLook(save), glove: look ? look.glove : null, gearTint: !!look, gear: glove.icon, band: look && look.band, trim: look && look.trim, pose: 'Guard' } };
    await show.setGroup([me, ...who.map((id) => { const r = rivalLook(id, L.rivalModel); r.opts.glove = 0x1C1B22; r.opts.pose = 'Guard'; return r; })]);
    if (showKey !== key) return;
    // World x is mirrored: the left of the picture is +x.
    show.group.forEach((f, i) => { const at = (L.type === 'crowd' ? [[1.18, 0], [-1.2, 0], [-0.5, 1.1], [-2.15, 0.9]] : [[1.18, 0], [-1.12, 0]])[i]; f.root.position.set(at[0], 0, at[1]); f.face(Math.PI + (i ? 0.5 : -0.5), true); });
  }
  if (current !== 'brief') return;
  show.framing('brief', 0.5 + (S.sl - S.sr) / 2 / S.W); show.activate();
}
// In the menus the player stands tall with the fists down, so the face and the body can be seen.
const HERO = { pose: 'Idle_Loop', stance: null };
async function showFighter(frame = 'lobby', tryVariant = -1, at = null) {
  const screen = current;
  const look = passLook(save, tryVariant);
  const key = save.model + '|' + JSON.stringify([save.paint, save.kit]) + '|' + save.glove + '|' + JSON.stringify(look);
  if (key !== showKey) {
    showKey = key;
    const glove = GLOVES.find((g) => g.id === save.glove) || GLOVES[0];
    await show.setFighter(save.model, { ...playerLook(save), glove: look ? look.glove : null, gearTint: !!look, gear: glove.icon,
      robe: look && look.robe, trim: look && look.trim, band: look && look.band, robeOn: true, ...HERO });
  } else if (show.fighter) { show.fighter.release(0.2); show.fighter.setBase(HERO.pose); }
  if (current !== screen) return; // the player went on while the fighter was loading
  show.framing(frame, at);
  show.activate();
}

// A finger turns the fighter around. Returns { set(yaw) } to turn it from code.
function turnable(el, down) {
  let from = null, yaw = Math.PI + 0.3;
  el.addEventListener('pointerdown', (e) => { from = [pointer(e)[0], yaw]; if (down) down(); try { el.setPointerCapture(e.pointerId); } catch (x) {} });
  el.addEventListener('pointermove', (e) => { if (!from || !show.fighter) return; yaw = from[1] + (pointer(e)[0] - from[0]) * 0.012; show.fighter.face(yaw, true); });
  for (const n of ['pointerup', 'pointercancel']) el.addEventListener(n, () => { from = null; });
  return { set(to = yaw) { yaw = to; if (show.fighter) show.fighter.face(yaw, true); } };
}

// Filled signs for the fight buttons and the map (the icon pictures have none of these).
const svg = (d) => `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">${d}</svg>`;
const SVG = {
  fist: svg('<rect x="2.8" y="5.2" width="4.2" height="7.6" rx="2"/><rect x="7.6" y="4" width="4.2" height="8.8" rx="2"/><rect x="12.4" y="4.2" width="4.2" height="8.6" rx="2"/><rect x="17.2" y="5.6" width="4" height="7.6" rx="2"/><path d="M2.8 14.2c0-.5.4-.8.8-.8h9.2a2.1 2.1 0 0 1 0 4.2H9.2v1.2h3.6a3.3 3.3 0 0 0 3.2-4.4h5.2v1.4c0 3-2 5.2-4.8 5.2H8.2c-3.200 0-5.400-2.400-5.400-5.600z"/>'),
  boot: svg('<path d="M6.200 2.500h7.300l-.5 8.800 5 2.300c2 .9 3 2.200 3 4.200H4.800c0-2.500 1-4.200 1.200-6.600z"/><path d="M4.600 19h16.500v2.700h-3.800l-.8-1h-4l-.8 1H4.600z"/>'),
  dash: svg('<path d="M10.500 4h4.600l7 8-7 8h-4.600l6.800-8z"/><rect x="3.500" y="6.700" width="7" height="2.200" rx="1"/><rect x="1.200" y="10.900" width="11" height="2.200" rx="1"/><rect x="3.500" y="15.100" width="7" height="2.200" rx="1"/>'),
  gun: ic('gun'),
  map: svg('<path d="M9 3.200 3 5.400v15.400l6-2.200zM10.500 3.200v15.400l4 2.200V5.400zM16 5.400v15.400l5-2.200V3.200z"/>'),
};

// ---------- top bar ----------
function topbar() {
  tickEnergy();
  return `
  <div class="abs row gap12 pressable" id="prof" style="top:16px;left:24px">
    <div class="topface"><img src="./img/hero/${save.model}.webp" alt=""></div>
    <div><div class="body b6">${esc(save.nick)}</div>
      <div class="row gap8" style="margin-top:3px"><span class="small">Sv ${save.plevel}</span><div class="bar" style="width:84px"><i style="width:${Math.round((save.xp / xpNeed()) * 100)}%"></i></div></div></div>
  </div>
  <div class="abs row gap14" style="top:22px;right:24px">
    <div class="row gap6 pressable" data-go="store">${ic('bolt')}<span class="body b6 tab">${energyText()}</span></div><div class="sep"></div>
    <div class="row gap6 pressable" id="gold"><span class="gold row">${ic('coin')}</span><span class="body b6 tab">${fmt(save.gold)}</span></div><div class="sep"></div>
    <div class="row gap6 pressable" data-go="store"><span class="row" style="color:var(--gem)">${ic('gem')}</span><span class="body b6 tab">${fmt(save.gems)}</span></div><div class="sep"></div>
    <button class="muted row" id="set">${ic('gear', 'l')}</button>
  </div>`;
}
function wireTop() {
  on('#prof', 'click', () => go('profile'));
  on('#set', 'click', () => go('settings'));
  on('#gold', 'click', goldModal);
  on('[data-go]', 'click', (e, el) => go(el.dataset.go));
}
const CARD_ICON = { iron_fist: 'glove', combo_master: 'flame', dash_strike: 'bolt', stun: 'spark', shockwave: 'target', life_steal: 'heart', adrenaline: 'flame', shield: 'shield', light_step: 'bolt', one_punch: 'glove', cage_match: 'lock', rapid_fire: 'gun', spare_magazine: 'ammo', second_wind: 'heart' };
const NAV = [['gym', 'dumbbell', 'lobby.nav.gym'], ['gear', 'glove', 'lobby.nav.gear'], ['store', 'chest', 'lobby.nav.store'], ['album', 'album', 'lobby.nav.album']];
// Game-style nav on the lobby: a row of chunky tiles bottom left, under the fighter, instead of an app tab bar.
function nav() {
  const album = polishReady(), fresh = Object.keys(save.freshCards).length;
  const badge = (id) => id === 'gear' && gearReady() ? '<i class="rail-up">\u25b2</i>' : id === 'store' && (!save.owned.starter || save.piggy >= PIGGY.open) ? '<i class="rail-dot"></i>'
    : id === 'album' && album ? `<b class="count rail-n">${album}</b>` : id === 'album' && fresh ? `<i class="rail-up">${T('album.card.new')}</i>`
    : id === 'gym' && save.energy >= save.energyMax ? `<i class="rail-up" style="background:#3DA89F">${ic('bolt')}</i>` : '';
  return `<div class="rail">${NAV.map(([id, icon, k]) => `<a data-nav="${id}" class="rail-tile pressable ${id === 'store' ? 'rt-store' : ''}">${badge(id)}<span class="rail-ic">${ic(icon, 'l')}</span><span class="rail-lbl">${T(k)}</span></a>`).join('')}</div>`;
}
// Gold is enough for the next level of something the player wears.
const gearReady = () => [save.weapon, save.glove, save.skill].some((id) => gearLv(id) < GEAR_MAX_LEVEL && save.gold >= gearCost(gearLv(id)));
// The gold counter answers "what is this for": the three places that take gold, each one a tap away.
function goldModal() {
  const pro = GYMS.find((g) => g.id === 'pro'), up = Math.min(...[save.weapon, save.glove, save.skill].map((id) => (gearLv(id) < GEAR_MAX_LEVEL ? gearCost(gearLv(id)) : Infinity)));
  const row = (id, icon, title, note, price) => `<button class="statrow pressable goldrow" data-to="${id}">${ic(icon, 'l')}<div class="grow"><div class="body b6">${title}</div><div class="small">${note}</div></div>${price ? `<span class="row gap4 gold">${ic('coin')}<span class="num">${price}</span></span>` : ''}<span class="num">\u203a</span></button>`;
  modal(`<div class="row"><div class="h2" style="white-space:nowrap">${T('gold.title')}</div><span class="row gap6 gold" style="margin:0 14px">${ic('coin')}<span class="num">${fmt(save.gold)}</span></span><button class="iconbtn ml-auto" id="x">${ic('close')}</button></div>
    <div class="col gap8" style="margin-top:12px;width:510px">
      ${row('gear', 'glove', T('gold.gear'), T('gold.gear.note'), up < Infinity ? fmt(up) : '')}
      ${row('gym', 'dumbbell', T('gold.gym'), gymOpen(pro) ? T('gold.gym.note') : T('gold.gym.locked', pro.at), gymOpen(pro) ? fmt(GEAR_COST[0]) + '+' : '')}
      ${row('brief', 'target', T('gold.gun'), T('gold.gun.note'), fmt(GUN_PRICE))}
    </div><div class="small" style="margin-top:10px">${T('gold.source')}</div>`, (m, c) => {
    on('#x', 'click', c, m);
    on('[data-to]', 'click', (e, el) => { c(); const to = el.dataset.to; go(to, to === 'brief' ? { level: save.level } : to === 'gym' && gymOpen(pro) ? { gym: 'pro' } : {}); }, m);
  });
}
function wireNav() { on('[data-nav]', 'click', (e, el) => go(el.dataset.nav)); }
function header(title, extra = '') {
  return `<div class="hdr"><button class="iconbtn" id="back">${ic('back')}</button><div class="h2">${title}</div><div class="ml-auto row gap14">${extra}</div></div>`;
}
function wallet() {
  return `<span class="row gap6">${ic('bolt')}<span class="body b6 tab">${energyText()}</span></span><span class="row gap6"><span class="gold row">${ic('coin')}</span><span class="body b6 tab">${fmt(save.gold)}</span></span><span class="row gap6"><span class="row" style="color:var(--gem)">${ic('gem')}</span><span class="body b6 tab">${fmt(save.gems)}</span></span>`;
}

// ---------- router ----------
let current = null, fight = null, hudNow = null;
const screens = {};
// Where the player came from: the lobby is the ground, every other screen lies on the one it was opened from.
let trail = [];
const PASSING = ['boot', 'prologue', 'fight', 'result', 'training', 'scene', 'lobby']; // back never returns to these
function endFight() {
  if (hudNow) { hudNow.detach(); hudNow = null; }
  if (fight) { fight.dispose(); fight = null; sfx.crowdOff(); }
}
function go(name, params = {}) {
  if (watching) watching();
  if (name !== 'fight') endFight();
  if (['lobby', 'fight', 'result', 'boot', 'prologue'].includes(name)) trail = [];
  else if (!PASSING.includes(name)) { const at = trail.findIndex((t) => t.name === name); if (at >= 0) trail.length = at; trail.push({ name, params }); }
  current = name;
  playMusic(name === 'boot' || name === 'prologue' ? null : name === 'fight' ? 'fight' : 'menu');
  (screens[name] || screens.lobby)(params);
}
function back() { trail.pop(); const to = trail[trail.length - 1]; if (to) go(to.name, to.params); else go('lobby'); }
window.__go = go; window.__sound = soundState;

// ---------- boot ----------
// Browsers keep a page silent until it is touched: the first touch anywhere switches the sound on.
function firstTouch() {
  unlockAudio(); setSound(save.settings.sound); setMusic(save.settings.music !== false);
  if (soundState().state === 'running') for (const n of TOUCHES) document.removeEventListener(n, firstTouch, true);
}
const TOUCHES = ['touchend', 'pointerup', 'click', 'keydown'];
for (const n of TOUCHES) document.addEventListener(n, firstTouch, true);

const BOOT_TIME = 2600, BOOT_STALL = 30000;
// Shown when the start got stuck. The texts may be what did not come, so these stand here too.
function bootTrouble() {
  if (current !== 'boot' || $('#trouble')) return;
  const t = (key, own) => (T(key) === key ? own : T(key)), m = document.createElement('div'); m.className = 'modal'; m.id = 'trouble';
  m.innerHTML = `<div class="panel" style="width:420px"><div class="h2">${t('boot.error.world.title', 'Oyun a\u00e7\u0131lamad\u0131')}</div><div class="body muted" style="margin-top:8px">${t('boot.error.stuck', 'Dosyalar gelmedi. \u0130nternetini kontrol edip tekrar dene.')}</div>
    <button class="btn" id="again" style="width:100%;margin-top:16px"><span class="num">${t('boot.button.retry', 'Tekrar dene')}</span><span class="num">\u203a</span></button></div>`;
  ui.appendChild(m); m.querySelector('#again').addEventListener('click', () => location.reload());
}
// A picture that is loaded and unpacked, kept so a screen that uses it never opens without it.
const kept = [];
const picture = (url) => { const i = new Image(); i.src = url; kept.push(i); return i.decode().catch(() => null); };
screens.boot = async () => {
  bg.innerHTML = '<div class="bd-boot"></div><div class="bd-boot-s"></div>'; no3d();
  mount(`<div class="abs col boot">
    <div class="logo">PUNCH<b>LOAD</b></div>
    <div class="lbl boot-tag" id="tag">&nbsp;</div></div>
    <div class="abs boot-bar"><div class="row"><span class="small" id="step">&nbsp;</span><span class="small ml-auto tab" id="pct"></span></div><div class="bar"><i id="pb" style="width:0%"></i></div></div>`);
  const pb = $('#pb'), step = $('#step'), pct = $('#pct');
  // The picture stays long enough to be seen, however fast the phone is; the bar fills along with it.
  await Promise.race([picture('./img/boot.jpg'), sleep(1500)]);
  const since = performance.now();
  let loaded = 0, shown = 0, named = false;
  manager.onProgress = (url, a, b) => { loaded = Math.max(loaded, Math.min(0.95, a / Math.max(b, 1))); };
  const tick = setInterval(() => {
    shown = Math.max(shown, Math.min(loaded, (performance.now() - since) / BOOT_TIME));
    pb.style.width = Math.round(shown * 100) + '%'; if (named) pct.textContent = T('boot.percent', Math.round(shown * 100));
  }, 60);
  // A step that fails, or half a minute in which nothing arrives, shows what happened and a way to try again.
  // A slow phone that gets there after all simply goes on.
  let alive = performance.now();
  const seen = manager.onProgress; manager.onProgress = (...a) => { alive = performance.now(); seen(...a); };
  const stuck = setInterval(() => { if (performance.now() - alive > BOOT_STALL) bootTrouble(); }, 1000);
  const mark = () => { alive = performance.now(); };
  try {
    await Promise.all([loadStrings(), fetch('./img/map/routes.json?v=1').then((r) => r.json()).then((r) => { ROUTES = r; })]);
    named = true; $('#tag').textContent = T('boot.tagline');
    step.textContent = T('boot.step.save');
    step.textContent = T('boot.step.world');
    fetchSounds();
    mark();
    await loadCore();
    await Promise.all([preloadBody(save.model), loadRingAssets(), preloadBody('Referee'), preloadBody('Coach')]);
    await picture('./img/arena.jpg');
    mark();
    // A phone that can't prepare ahead just does it when the fight opens.
    const worn = GLOVES.find((g) => g.id === save.glove) || GLOVES[0];
    await warmUp(save.model, { ...playerLook(save), gear: worn.icon }, [[show.scene, show.camera]]).catch((e) => console.warn(e));
  } catch (e) { console.error(e); clearInterval(tick); clearInterval(stuck); bootTrouble(); return; }
  clearInterval(stuck); const bad = $('#trouble'); if (bad) bad.remove();
  loaded = 1;
  await sleep(Math.max(0, BOOT_TIME - (performance.now() - since)));
  clearInterval(tick); manager.onProgress = undefined;
  pb.style.width = '100%'; pct.textContent = T('boot.percent', 100); step.textContent = T('boot.step.ready');
  if (!save.prologueDone) go('prologue');
  else if (!save.charDone) go('character', { first: true });
  else go('lobby');
};

// ---------- prologue ----------
screens.prologue = () => {
  backdrop('none');
  mount(`<div class="abs col" style="inset:0;align-items:center;justify-content:center;background:#000">
    <div class="lbl red">${T('game.prologue.level')}</div><div class="h1" style="margin-top:10px">${T('fight.cinematic.title')}</div></div>`);
  no3d();
  setTimeout(() => startFight({ prologue: true }), 1600);
};
function prologueFlashback() {
  endFight(); no3d(); backdrop('none');
  mount(`<div class="abs col" style="inset:0;align-items:center;justify-content:center;background:#000;gap:6px">
    <div class="think" id="c0">${T('story.prologue.punch')}</div><div class="caption" id="c1" style="display:none">${T('game.prologue.caption.time')}</div><div class="caption red" id="c2" style="display:none">${T('game.prologue.caption.league')}</div></div>`);
  setTimeout(() => { const a = $('#c0'), c = $('#c1'); if (a) a.remove(); if (c) c.style.display = ''; }, 3200);
  setTimeout(() => { const c = $('#c2'); if (c) c.style.display = ''; }, 4600);
  setTimeout(() => { save.prologueDone = true; persist(); go(save.charDone ? 'lobby' : 'character', { first: true }); }, 7400);
}

// ---------- character ----------
const NICKS = ['Demir Aslan', 'Kara Yumruk', 'Gece Kartal', 'Kor Bilek', 'Liman Kurdu', 'Sessiz F\u0131rt\u0131na', 'Tek Darbe', 'K\u0131z\u0131l Tilki', '\u00c7elik \u00c7ene', '\u015eim\u015fek'];
function nickCheck(s) {
  s = s.trim();
  if (!s) return T('character.nickname.empty');
  if (s.length < 3) return T('character.nickname.too_short', 3);
  if (s.length > 14) return T('character.nickname.too_long', 14);
  if (!/^[\p{L}\p{N}]+( [\p{L}\p{N}]+)?$/u.test(s)) return T('character.nickname.bad_character');
  if (!/^\p{L}/u.test(s) || (s.match(/\p{L}/gu) || []).length < 2) return T('character.nickname.too_few_letters', 2);
  return '';
}
screens.character = async ({ first } = {}) => {
  backdrop('look');
  const AT = (S.sl + 104 + S.W - S.sr - 24 - 372) / 2 / S.W; // the middle of the room between the rail and the panel
  const any = (a) => a[Math.floor(Math.random() * a.length)];
  const draft = { model: save.model, paint: { ...(save.paint || {}) }, kit: { ...START_KIT, ...(save.kit || {}) }, nick: save.nick || any(NICKS) };
  const woman = () => !!born().woman;
  // The uploaded fighters in their own clothes: the parts they were made with, each "as made" until a colour is picked.
  const asMade = () => !!ORIGINALS[draft.model] && draft.kit.top === 'own', born = () => PEOPLE[draft.model] || ORIGINALS[draft.model];
  const STEPS = [['fighter', 'glove'], ['body', 'dumbbell'], ['head', 'spark'], ['outfit', 'robe']];
  const VIEW = { fighter: 'full', body: 'full', head: 'head', outfit: 'full' };
  let step = first ? 'fighter' : save.lookStep || 'fighter';
  mount(`${first ? `<div class="abs h2 lk-title">${T('character.title')}</div>` : header(T('character.title'))}
    <div class="abs lk-turn" id="turn"></div>
    <div class="abs lk-rail">${STEPS.map(([id, icon]) => `<button data-step="${id}">${ic(icon, 'l')}<span class="rail-lbl">${T('character.step.' + id)}</span></button>`).join('')}</div>
    <div class="abs lk-name"><div class="lk-plate"><div class="grow"><div class="small">${T('character.nickname.label')}</div><input id="nick" maxlength="14" value="${esc(draft.nick)}" placeholder="${T('character.nickname.placeholder')}" autocomplete="off" autocorrect="off" spellcheck="false"></div>
      <button class="lk-dice" id="suggest"><span class="num">${T('character.button.suggest')}</span></button></div><div class="small red" id="nmsg"></div></div>
    <div class="abs lk-panel"><div id="lk"></div>
      <div class="row gap8 lk-foot"><button class="btn ghost" id="random"><span class="num">${T('character.button.random')}</span></button><button class="btn grow" id="ok"><span class="num">${T(first ? 'character.button.continue' : 'character.button.save')}</span><span class="num">\u203a</span></button></div></div>`);
  const paint = () => (Object.keys(draft.paint).length ? { ...draft.paint } : null);
  const swatches = (p, name) => {
    const kitOwn = p !== 'skin' && p !== 'hair' && !asMade(), now = draft.paint[p] == null ? null : draft.paint[p];
    // The first swatch is the kit's own colour; on skin and hair it is the one this fighter was born with.
    const list = kitOwn ? [KIT_COLORS[p], ...LOOK_COLORS[p].filter((c) => c !== KIT_COLORS[p])] : [null, ...LOOK_COLORS[p]];
    return `<div class="lk-row"><span class="lbl">${name}</span><div class="lk-sws">${list.map((c, i) => `<button class="lk-sw ${now === c || (kitOwn && now === null && i === 0) ? 'on' : ''} ${c == null && p !== 'skin' && p !== 'hair' ? 'own' : ''}" data-p="${p}" data-c="${c == null ? '' : c}" ${c == null && p !== 'skin' && p !== 'hair' ? '' : `style="--c:${hex(c == null ? born()[p === 'skin' ? 'tone' : 'hairColor'] : c)}"`}></button>`).join('')}</div></div>`;
  };
  const wears = () => OUTFITS.filter((o) => !(woman() && o === 'vest'));
  const PAGE = {
    fighter: () => `<div class="lk-who"><span class="lbl red">${T('character.from.' + draft.model)} · ${T('character.stance.' + draft.model)}</span><span class="small">${T('character.line.' + draft.model)}</span></div><div class="lk-grid" id="lkgrid">${MODELS.map((m) => `<button class="lk-face ${draft.model === m.id ? 'on' : ''}" data-model="${m.id}"><img src="./img/hero/${m.id}.webp" alt=""><span class="num">${T('character.name.' + m.id)}</span></button>`).join('')}</div>`,
    body: () => `<div class="lbl muted">${T('character.build.title')}</div>
      <div class="lk-builds">${PLAYER_BUILDS.map((b) => `<button class="lk-build ${draft.kit.build === b ? 'on' : ''}" data-build="${b}"><img src="./img/hero/build-${b}.webp" alt=""><span class="rail-lbl">${T('character.build.' + b)}</span></button>`).join('')}</div>
      <div class="small">${T('character.build.note')}</div>
      ${asMade() ? '' : `<div class="row lk-ink"><span class="lbl muted grow">${T('character.ink.title')}</span>${[false, true].map((v) => `<button class="lk-chip ${!!draft.kit.ink === v ? 'on' : ''}" data-ink="${v ? 1 : ''}"><span class="num">${T('character.ink.' + (v ? 'on' : 'off'))}</span></button>`).join('')}</div>`}`,
    head: () => `<div class="lk-rows big">${swatches('skin', T('character.color.skin'))}${swatches('hair', T('character.color.hair'))}</div>`,
    outfit: () => `<div class="lk-wears">${wears().map((o) => `<button class="lk-wear ${draft.kit.top === o ? 'on' : ''}" data-wear="${o}"><img src="./img/hero/${draft.model}-${o}.webp" alt=""><span class="num">${T('character.wear.' + o)}</span></button>`).join('')}</div>
      <div class="lk-rows">${(asMade() ? ['top', 'bottom', 'trim'].map((p) => [p, p]) : [['bottom', 'shorts'], ['trim', 'trim'], ['boot', 'boot'], ...(draft.kit.top !== 'bare' || woman() ? [['top', draft.kit.top === 'own' ? 'jacket' : woman() ? 'top' : 'vest']] : [])]).map(([p, n]) => swatches(p, T('character.color.' + n))).join('')}</div>`,
  };
  const body = () => {
    ui.querySelectorAll('[data-step]').forEach((el) => el.classList.toggle('on', el.dataset.step === step));
    const box = $('#lk');
    const at = $('#lkgrid') ? $('#lkgrid').scrollTop : null; box.className = 'pg-' + step; box.innerHTML = PAGE[step]();
    const grid = $('#lkgrid'); if (grid) { if (at != null) grid.scrollTop = at; const el = grid.querySelector('.on'); if (el && (at == null || el.offsetTop < grid.scrollTop || el.offsetTop + el.offsetHeight > grid.scrollTop + grid.clientHeight)) grid.scrollTop = el.offsetTop - grid.clientHeight / 2 + el.offsetHeight / 2; }
    const big = $('#bigname', bg); if (big) { big.style.left = (AT * 100) + '%'; big.innerHTML = T('character.name.' + draft.model).split(' ').map((w) => `<span>${w}</span>`).join(''); }
    const pick = (sel, fn) => on(sel, 'click', (e, el) => { fn(el); body(); preview(); }, box);
    pick('[data-model]', (el) => { if (draft.model !== el.dataset.model) view3.set(Math.PI + 0.3); draft.model = el.dataset.model; if (woman() && draft.kit.top === 'vest') draft.kit.top = 'bare'; });
    pick('[data-build]', (el) => { draft.kit.build = el.dataset.build; });
    pick('[data-ink]', (el) => { draft.kit.ink = !!el.dataset.ink; });
    pick('[data-wear]', (el) => { draft.kit.top = el.dataset.wear; });
    pick('[data-p]', (el) => { if (el.dataset.c === '') delete draft.paint[el.dataset.p]; else draft.paint[el.dataset.p] = +el.dataset.c; });
  };
  const nick = $('#nick'), msg = $('#nmsg');
  nick.addEventListener('input', () => { draft.nick = nick.value; msg.textContent = nickCheck(nick.value); });
  nick.addEventListener('keydown', (e) => { if (e.key === 'Enter') nick.blur(); });
  on('[data-step]', 'click', (e, el) => { step = el.dataset.step; if (step === 'head') view3.set(Math.PI); body(); show.framing(VIEW[step], AT, true); });
  on('#suggest', 'click', () => { nick.value = any(NICKS.filter((n) => n !== draft.nick)); nick.dispatchEvent(new Event('input')); });
  // A new look for the picked fighter: only what this page shows changes.
  on('#random', 'click', () => {
    const roll = (ps) => { for (const p of ps) draft.paint[p] = any(LOOK_COLORS[p]); };
    if (step === 'fighter') { draft.model = any(MODELS.filter((m) => m.id !== draft.model)).id; if (woman() && draft.kit.top === 'vest') draft.kit.top = 'bare'; }
    else if (step === 'body') { draft.kit.build = any(PLAYER_BUILDS.filter((b) => b !== draft.kit.build)); draft.kit.ink = Math.random() < 0.5; }
    else if (step === 'head') roll(['skin', 'hair']);
    else { roll(['top', 'bottom', 'boot']); draft.paint.trim = any(LOOK_COLORS.trim.filter((c) => c !== draft.paint.bottom)); }
    body(); preview();
  });
  on('#back', 'click', back);
  on('#ok', 'click', () => {
    const e = nickCheck(draft.nick);
    if (e) { msg.textContent = e; return; }
    save.model = draft.model; save.paint = paint(); save.kit = { ...draft.kit }; save.nick = draft.nick.trim(); save.charDone = true; persist();
    if (first) go('lobby'); else back();
  });
  const view3 = turnable($('#turn'), () => nick.blur());
  let shown = false;
  const glove = GLOVES.find((g) => g.id === save.glove) || GLOVES[0], lookOf = (model) => ({ ...playerLook({ paint: paint(), kit: draft.kit }), gear: glove.icon, ...HERO });
  const preview = async () => {
    showKey = '';
    const model = draft.model;
    try { await show.setFighter(model, lookOf(model), shown); } catch (e) { toast(T('app.loading.failed')); } 
    if (current !== 'character' || model !== draft.model) return;
    view3.set();
    if (!shown) { shown = true; show.framing(VIEW[step], AT); show.activate(); } else nearby();
  };
  let ahead = 0;
  const nearby = async () => {
    const turn = ++ahead, i = MODELS.findIndex((m) => m.id === draft.model), near = [1, -1, 3, -3, 2, -2].map((d) => MODELS[i + d]).filter(Boolean);
    await sleep(350);
    for (const m of near) { if (turn !== ahead || current !== 'character') return; await preloadBody(m.id).catch(() => {}); }
    if (near[0] && turn === ahead && current === 'character') await show.ready(near[0].id, lookOf(near[0].id)).catch(() => {});
  };
  body(); await preview();
  // Every fighter's standing picture comes first, then the files of the ones next to the picked one, then one is built ahead.
  await Promise.all(MODELS.map((m) => loadStand(m.id).catch(() => {})));
  nearby();
};

// ---------- lobby ----------
screens.lobby = async () => {
  tickDaily();
  backdrop('lobby');
  const card = claimWeekly();
  const L = levelInfo(save.level), crowd = L.type === 'crowd';
  const done = DAILY.filter((d) => (save.daily.prog[d.id] || 0) >= d.goal).length;
  const tier = passTier();
  const passN = passWaiting(), taskN = DAILY.filter((d) => (save.daily.prog[d.id] || 0) >= d.goal && !save.daily.claimed[d.id]).length;
  const rivalLine = crowd ? T('lobby.waves', L.waves.length) : esc(L.rivalName);
  const tag = L.type === 'champion' ? `<span class="pill" style="background:var(--reward);color:#000">${T('game.rival.champion')}</span>` : L.type === 'mini_boss' ? `<span class="pill">${T('game.rival.mini_boss')}</span>` : '';
  const face = crowd ? `./img/rivals/face/${crowdLooks(L.city).normal[0]}.webp` : L.face;
  const small = (id, icon, name, wait, now, share, gold) => `<button class="lbtile pressable ${wait ? 'waiting' : ''}" id="${id}"><span class="lt-ic ${gold ? 'gold' : 'red'}">${ic(icon, 'l')}</span><span class="grow"><span class="row"><span class="lbl muted">${name}</span>${wait ? `<b class="count ml-auto">${wait}</b>` : ''}</span>
          <span class="body b6 ${wait ? 'gold' : ''}">${wait ? T('lobby.waiting', wait) : now}</span><span class="bar"><i style="width:${share}%${gold ? ';background:var(--reward)' : ''}"></i></span></span></button>`;
  mount(`${topbar()}
    <div class="abs lbside">
      <div class="lbfight pressable" id="fightcard"><img class="lbface" src="${face}" alt=""><div class="lbfade"></div>
        <div class="lbtext"><div class="row gap8"><span class="lbl red">${T('league.' + L.league)}</span>${tag || moodTag(L)}</div>
          <div class="row gap10"><div class="h1">${T('lobby.fight.title', save.level)}</div>${nightOf(L) ? `<span class="nightdot" title="${T('level.night.' + L.surprise)}">${ic({ gold: 'coin', card: 'album', gem: 'gem' }[L.surprise])}</span>` : ''}</div>
          <div class="num lbrival">${rivalLine}</div>
          <div class="small lbpast">${pastWith(L)}</div></div>
      </div>
      <div class="row lbgo"><button class="btn big grow" id="fight"><span class="num">${T('lobby.fight.button')}</span><span class="lbl row gap4" style="color:#fff;letter-spacing:.5px">${ic('bolt')}1</span></button>
        <button class="lbmap pressable" id="map">${SVG.map}<span class="rail-lbl">${T('lobby.map')}</span></button></div>
      <div class="row gap10" style="margin-top:8px">
        ${small('daily', 'tasks', T('hud.tasks.title').split(' ')[0], taskN, `${done}/${DAILY.length}`, (done / DAILY.length) * 100, false)}
        ${small('pass', 'star', T('pass.screen.title'), passN, T('pass.menu', tier, PASS_TIERS), Math.round((tier / PASS_TIERS) * 100), true)}
      </div>
      ${storyReady() ? storyStrip() : goalRow(nextGoal())}
    </div>
    ${nav()}`);
  wireTop(); wireNav();
  on('#fight', 'click', () => go('brief', { level: save.level }));
  on('#fightcard', 'click', () => go('brief', { level: save.level }));
  on('#map', 'click', () => go('road'));
  on('#daily', 'click', dailyModal);
  on('#story', 'click', () => playStory(() => go('lobby')));
  on('#goal', 'click', (e, el) => { const to = el.dataset.to; if (to === 'daily') dailyModal(); else go(to, to === 'brief' ? { level: save.level } : {}); });
  on('#pass', 'click', () => go('pass'));
  if (card) { toast(T('store.weekly.claimed', WEEKLY.energy, WEEKLY.gems)); sfx.coin(); }
  if (save.seasonNews) seasonModal();
  await showFighter('lobby');
  if (L.rivalModel) preloadBody(L.rivalModel).catch(() => {}); // the next rival is on the way while the player looks around
};
// One line of history with the rival, or what kind of fighter they are.
function pastWith(L) {
  if (L.type === 'crowd') return T('lobby.trait.crowd');
  const [won, lost] = save.met[L.rivalName] || [0, 0];
  if (lost) return `<b class="red">${T('lobby.past.lost', lost)}</b>`;
  return won ? T('lobby.past.won', won) : T('lobby.trait.' + rivalType(L.rivalLook, L.rivalModel));
}
// The reward the player is closest to, counted in fights: league final, daily chest, pass tier, album set, streak, own record.
function nextGoal() {
  const list = [], add = (left, share, pic, text, to) => { if (left > 0) list.push({ left, share, pic, text, to }); };
  const stage = (save.maxLevel - 1) % 10 + 1, final = levelInfo(save.maxLevel + 10 - stage);
  if (stage === 10) add(1, 0.95, `<img class="face" src="${final.face}" alt="">`, T('goal.final.now', esc(final.rivalName)), 'brief');
  else add(10 - stage, (stage - 1) / 9, `<img class="face" src="${final.face}" alt="">`, T('goal.final', 10 - stage, esc(final.rivalName)), 'road');
  const open = DAILY.filter((d) => (save.daily.prog[d.id] || 0) < d.goal), prog = DAILY.reduce((n, d) => n + Math.min(1, (save.daily.prog[d.id] || 0) / d.goal), 0) / DAILY.length;
  if (open.length) add(open.length === 1 ? 1.5 : open.length + 1, prog, '<img src="./img/pass/chest-bronze.png" alt="">', T('goal.chest', open.length), 'daily');
  const tier = passTier();
  if (tier < PASS_TIERS) { const into = save.pass.points % PASS_POINTS_PER_TIER, r = passReward(tier + 1, 'free', save.pass.season); add(Math.ceil((PASS_POINTS_PER_TIER - into) / PASS_WIN), into / PASS_POINTS_PER_TIER, rewardArt(r), T('goal.pass', PASS_POINTS_PER_TIER - into, r.chest ? rewardName(r).toLocaleLowerCase('tr') : r.energy ? T('pass.amount.energy', r.energy) : T('goal.gold', r.gold)), 'pass'); }
  const t = Math.min(3, Math.floor((save.maxLevel - 1) / 10)), set = setGoal(t);
  if (set && !set.ready && set.got >= 5) add((10 - set.got) * 1.6, set.got / 10, ic('album', 'l'), T('goal.album', 10 - set.got), 'album');
  if (save.streak > 0 && save.streak < STREAK_AT) add(STREAK_AT - save.streak, save.streak / STREAK_AT, ic('flame', 'l'), T('goal.streak', STREAK_AT - save.streak), 'brief');
  const rec = save.bestStreak - save.streak + 1;
  if (save.streak >= STREAK_AT && rec > 0) add(rec, save.streak / (save.bestStreak + 1), ic('flame', 'l'), T('goal.record', rec), 'brief');
  return list.sort((a, b) => a.left - b.left || b.share - a.share)[0];
}
const goalRow = (g) => `<button class="goalrow pressable" id="goal" data-to="${g.to}"><span class="gr-pic">${g.pic}</span><span class="grow"><span class="lbl red">${T('goal.title')}</span><span class="gr-t">${g.text}</span><span class="bar"><i style="width:${Math.round(Math.max(0.04, g.share) * 100)}%"></i></span></span><span class="num">\u203a</span></button>`;
// What the last pass season left behind.
function seasonModal() {
  const n = save.seasonNews; delete save.seasonNews; persist();
  const got = [n.gold && T('pass.got.gold', fmt(n.gold)), n.gems && T('pass.got.gems', n.gems), n.energy && T('pass.got.energy', n.energy), n.cards && T('season.cards', n.cards), n.looks && T('season.looks', n.looks)].filter(Boolean);
  modal(`<div class="lbl red">${T('pass.screen.title')}</div><div class="h2" style="margin-top:4px">${T('season.over')}</div><div class="body" style="margin-top:8px;max-width:420px">${T('season.body', n.n)}</div>
    <div class="num gold" style="margin-top:10px;font-size:20px;line-height:26px;max-width:420px">${got.join(' \u00b7 ')}</div><button class="btn" id="ok" style="width:100%;margin-top:14px"><span class="num">${T('chest.take')}</span><span class="num">\u203a</span></button>`, (m, c) => on('#ok', 'click', c, m));
}
// The weekly card: seven days counted from the day it was bought, each day's part taken when the lobby first opens.
const weeklyLeft = () => (save.weekly.from ? Math.max(0, dayNo(save.weekly.from) + WEEKLY.days - dayNo(today())) : 0);
function claimWeekly() {
  if (!weeklyLeft() || save.weekly.last === today()) return false;
  save.weekly.last = today(); give({ energy: WEEKLY.energy, gems: WEEKLY.gems }); return true;
}
function dailyModal() {
  tickDaily();
  const close = modal(`<div class="row"><div class="h2">${T('hud.tasks.title')}</div><button class="iconbtn ml-auto" id="x">${ic('close')}</button></div>
    <div class="col gap8" style="margin-top:14px;width:440px">${DAILY.map((d) => {
      const p = save.daily.prog[d.id] || 0, ok = p >= d.goal, got = save.daily.claimed[d.id];
      return `<div class="statrow ${ok && !got ? 'on' : ''}"><span class="body b6 grow">${T(d.key, d.goal)}</span><span class="small tab">${p}/${d.goal}</span>
        ${got ? `<span class="lbl teal">${T('game.daily.done')}</span>` : `<button class="btn sm ${ok ? '' : 'dis'}" data-claim="${d.id}"><span class="num">${T('pass.cell.claim')}</span></button>`}</div>`;
    }).join('')}</div>
    <div class="small" style="margin-top:10px">${T('game.daily.footer.rewards', 100, 5)}</div>`, (m, c) => {
    on('#x', 'click', c, m);
    on('[data-claim]', 'click', (e, el) => {
      save.daily.claimed[el.dataset.claim] = true; give({ gold: 100, gems: 5 }); sfx.coin();
      c();
      if (DAILY.every((d) => save.daily.claimed[d.id])) { const g = { gold: 300, gems: 15 }; give(g); chestShow(['bronze'], g, [], () => go('lobby')); return; }
      go('lobby'); dailyModal();
    }, m);
  });
  return close;
}

// ---------- story ----------
const art = (name) => `./img/story/${name}.${/^(page|salih|defne|usta|kerem|hood|seat|champ)/.test(name) ? 'webp' : 'jpg'}`;
const PORTRAIT = { salih: 'salih', defne: 'defne', usta: 'usta', kerem: 'kerem', hood: 'hood', rival: 'seat', champ0: 'champ-0', champ1: 'champ-1', champ2: 'champ-2', champ3: 'champ-3', champ4: 'champ-4' };
const storyReady = () => save.story < story.reached(save.maxLevel);
// The strip under the lobby's fight card while a scene is waiting.
function storyStrip() {
  return `<button class="story-strip pressable on" id="story" style="background-image:linear-gradient(90deg,#141418 38%,rgba(20,20,24,.25)),url(${art('c' + story.cityOf(Math.floor(save.story / story.SCENES)))})">
    <span class="lbl red">${T('story.title')}</span><span class="small">${T('story.next.now')}</span><span class="num ml-auto">\u203a</span></button>`;
}
// Plays the next unseen scene and then goes on; a scene counts as seen once it is over or skipped.
function playStory(then) {
  const id = save.story;
  go('scene', { id, then: () => { save.story = Math.max(save.story, id + 1); persist(); then(); } });
}
screens.scene = ({ id, then }) => {
  no3d(); backdrop('none');
  const sc = story.scene(id);
  // The pictures of the scene are fetched together, so a tap never waits for one.
  for (const l of sc.lines) { new Image().src = art(l.art === 'page' ? 'tape' : l.art); if (PORTRAIT[l.speaker]) new Image().src = art(PORTRAIT[l.speaker]); }
  mount(`<div class="sc-pics" id="pics"></div><div class="sc-shade"></div>
    <div class="abs lbl sc-place"><span class="red">${story.title(sc.chapter)}</span> \u00b7 ${T('story.kind.' + sc.kind)}</div>
    <button class="abs chip sc-skip" id="skip"><span class="lbl" style="font-size:12px">${T('story.skip')}</span></button>
    <div class="sc-text" id="text"></div>
    <div class="abs row gap6 sc-dots">${sc.lines.map(() => '<i></i>').join('')}<span class="small sc-tap">${T('story.tap')} \u203a</span></div>`, 'sc');
  let i = -1, over = false, shownArt = '';
  const pics = $('#pics'), text = $('#text');
  const end = () => { if (over) return; over = true; then(); };
  const next = () => {
    if (over) return;
    if (++i >= sc.lines.length) { end(); return; }
    const l = sc.lines[i], paper = l.speaker === 'page';
    const face = l.art[0] === 'c' && l.art.length === 2 ? PORTRAIT[l.speaker] : '';
    const key = l.art + '|' + face + (paper ? i : '');
    if (key !== shownArt) {
      shownArt = key;
      const pic = document.createElement('div'); pic.className = 'sc-pic' + (face ? '' : ' item');
      pic.innerHTML = `<div class="sc-bg" style="background-image:url(${art(paper ? 'tape' : l.art)})"></div>${face ? `<img class="sc-face ${l.speaker}" src="${art(face)}" alt="">` : ''}${paper ? `<div class="sc-page"><span>${esc(l.text)}</span></div>` : ''}`;
      pics.appendChild(pic);
      while (pics.children.length > 2) pics.firstChild.remove();
    }
    text.innerHTML = paper ? '' : `<div class="lbl red">${esc(l.name)}</div><p class="${l.art === 'phone' ? 'msg' : ''}">${esc(l.text)}</p>`;
    restart(text, 'in');
    ui.querySelectorAll('.sc-dots i').forEach((d, k) => d.classList.toggle('on', k <= i));
    if (l.art === 'phone') sfx.buzz(); else if (paper) sfx.page();
  };
  safeEl.addEventListener('click', (e) => { if (!e.target.closest('#skip')) next(); });
  on('#skip', 'click', end);
  next();
};
// The file: every chapter so far, the lessons found, and each scene to watch again.
screens.file = ({ chapter } = {}) => {
  no3d(); backdrop('plain');
  const last = Math.floor((save.story - 1) / story.SCENES), top = Math.max(0, last);
  let sel = chapter != null ? chapter : top;
  const seen = (id) => id < save.story;
  const pages = Array.from({ length: story.CITIES }, (_, c) => seen(c * story.SCENES + 3)).filter(Boolean).length;
  const render = () => {
    const base = sel * story.SCENES, done = seen(base + 3), les = story.lesson(sel);
    const b = story.book(sel), books = [0, 1, 2].filter((k) => k <= story.book(top));
    const list = Array.from({ length: top + 2 }, (_, c) => c).filter((c) => story.book(c) === b);
    mount(`${header(T('story.title'), `<span class="small">${T('story.pages', pages)}</span>`)}
      ${books.length > 1 ? `<div class="abs tabs" style="left:190px;top:18px">${books.map((k) => `<button class="${k === b ? 'on' : ''}" data-book="${k}"><span class="lbl" style="font-size:12px">${T('story.book.' + k)}</span></button>`).join('')}</div>` : ''}
      <div class="fl-stage" style="background-image:linear-gradient(0deg,rgba(10,10,12,.9),rgba(10,10,12,0) 60%),url(${art('c' + story.cityOf(sel))})">
        ${les ? `<div class="sc-page ${done ? '' : 'blank'}"><span>${done ? esc(les) : '?'}</span></div>` : `<img class="fl-face" src="${art('seat')}" alt="">`}
        <div class="fl-name"><div class="lbl red">${les ? T('story.book.0') : T('road.tab.' + story.cityOf(sel))}</div><div class="h2" style="margin-top:4px">${story.title(sel)}</div></div></div>
      <div class="fl-list">${[0, 1, 2, 3].map((k) => { const id = base + k, ok = seen(id); return `<button class="fl-row ${ok ? 'pressable' : 'off'}" data-id="${id}">
          <span class="grow"><span class="body b6">${T('story.kind.' + k)}</span><span class="small fl-line">${ok ? esc(story.scene(id).lines[0].text) : T('story.locked', story.levelOf(id))}</span></span>${ok ? '<span class="num">\u203a</span>' : ic('lock')}</button>`; }).join('')}</div>
      <div class="fl-shelf scrollx">${list.map((c) => { const open = c <= top; return `<button class="fl-card ${c === sel ? 'on' : ''} ${open ? '' : 'off'}" data-c="${c}" style="background-image:linear-gradient(0deg,rgba(10,10,12,.95),rgba(10,10,12,.15)),url(${art('c' + story.cityOf(c))})">
          ${seen(c * story.SCENES + 3) ? '<i class="fl-tick"></i>' : ''}<span class="num">${open ? story.title(c) : '?'}</span></button>`; }).join('')}</div>`);
    on('#back', 'click', back);
    on('[data-book]', 'click', (e, el) => { const k = +el.dataset.book; sel = k === story.book(top) ? top : k === 0 ? 0 : story.CITIES; render(); });
    on('[data-c]', 'click', (e, el) => { const c = +el.dataset.c; if (c > top) { toast(T('story.locked', story.levelOf(c * story.SCENES))); return; } sel = c; render(); });
    on('[data-id]', 'click', (e, el) => { const id = +el.dataset.id; if (seen(id)) { trail[trail.length - 1].params = { chapter: sel }; go('scene', { id, then: () => go('file', { chapter: sel }) }); } });
    const cur = ui.querySelector('.fl-card.on'); if (cur) cur.scrollIntoView({ block: 'nearest', inline: 'center' });
  };
  render();
};

// ---------- road ----------
let ROUTES = [];
screens.road = ({ league, sel: picked } = {}) => {
  no3d();
  const curLeague = Math.floor((save.maxLevel - 1) / LEVELS_PER_LEAGUE); // past the island the tens go on, one tab per chapter of the story
  const tabName = (i) => (i < LEAGUE_COUNT ? T('road.tab.' + i) : story.title(i));
  let lg = league != null ? league : Math.min(curLeague, Math.floor((save.level - 1) / LEVELS_PER_LEAGUE));
  let sel = picked || save.level;
  if (Math.floor((sel - 1) / LEVELS_PER_LEAGUE) !== lg) sel = Math.min(save.maxLevel, lg * 10 + 1);
  const render = () => {
    bg.innerHTML = `<div class="bd-map" style="background-image:url(./img/map/${story.cityOf(lg)}.jpg)"></div><div class="bd-map-s"></div>`;
    const W = S.W - S.sl - S.sr;
    // The road follows the streets of the city's picture, which fills the screen.
    // On a phone with a notch both ends are drawn closer, evenly, so no face slides under it or onto its neighbour.
    const raw = ROUTES[story.cityOf(lg)].map((p) => p[0] * S.W - S.sl), a = W * 0.4, z = W * 0.6;
    const low = Math.min(44, ...raw), high = Math.max(W - 44, ...raw);
    const px = (p) => { const x = p[0] * S.W - S.sl; return [x < a ? a - (a - x) * (a - 44) / (a - low) : x > z ? z + (x - z) * (W - 44 - z) / (high - z) : x, Math.min(S.H - S.sb - 84, p[1] * S.H)]; };
    const route = ROUTES[story.cityOf(lg)].map((p) => [...px(p), p[2]]), pts = route.filter((p) => p[2]);
    const walked = Math.max(0, Math.min(10, save.maxLevel - lg * 10)); // stops the red line reaches
    const L = levelInfo(sel), line = (a) => a.map((p) => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' ');
    const gone = []; let seen = 0;
    for (const p of route) { if (p[2]) seen++; if (seen > walked) break; gone.push(p); if (p[2] && seen === walked) break; }
    const cleared = Object.keys(save.stars).filter((k) => Math.floor((k - 1) / 10) === lg).length;
    mount(`${header(T('road.title'), `<button class="chip pressable" id="file"><span class="lbl" style="font-size:11px">${T('story.title')}</span></button>${wallet()}`)}
      <div class="abs tabs scrollx" style="left:24px;right:24px;top:60px">${Array.from({ length: Math.max(LEAGUE_COUNT, curLeague + 1) }, (_, i) => {
        const locked = i > curLeague;
        return `<button class="${i === lg ? 'on' : ''} ${locked ? 'lock' : ''}" data-lg="${i}"><span class="lbl" style="font-size:12px">${tabName(i)}</span><span class="small" style="margin-left:6px">${locked ? ic('lock') : T('road.city.progress', Object.keys(save.stars).filter((k) => Math.floor((k - 1) / 10) === i).length, 10)}</span></button>`;
      }).join('')}</div>
      <svg class="abs road-l" width="${W}" height="${S.H}"><polyline points="${line(route)}" class="under"/><polyline points="${line(route)}" class="way"/><polyline points="${line(gone)}" class="gone"/></svg>
      ${pts.map((p, i) => {
        const n = lg * 10 + i + 1, inf = levelInfo(n), st = save.stars[n] || 0, open = n <= save.maxLevel, boss = inf.type === 'champion';
        const cls = ['pin', open ? '' : 'shut', st ? 'done' : '', n === save.maxLevel ? 'cur' : '', n === sel ? 'sel' : '', boss ? 'boss' : '', inf.mood === 'h' ? 'hard' : inf.mood === 'v' ? 'vhard' : ''].join(' ');
        const note = n === save.maxLevel ? T('road.note.here') : boss ? T('road.note.final') : '';
        return `<button class="${cls}" data-n="${n}" style="left:${p[0]}px;top:${p[1]}px;z-index:${n === sel ? 40 : boss ? 39 : 10 + Math.round(p[1] / 20)}"><i class="spot"></i>
          <span class="who">${inf.type === 'crowd' ? crowdFaces(inf) : `<img src="${inf.face}" alt="">`}</span><span class="no">${boss ? ic('flame') : ''}${open ? n : ic('lock')}</span>${st ? `<span class="st">${starsHtml(st, 3, 9)}</span>` : ''}${nightOf(inf) ? `<span class="gift">${ic({ gold: 'coin', card: 'album', gem: 'gem' }[inf.surprise])}</span>` : ''}${note ? `<span class="nt">${note}</span>` : ''}</button>`;
      }).join('')}
      <div class="abs row gap14" style="left:24px;right:24px;bottom:16px">
        ${L.type === 'crowd' ? '' : `<img class="roadface" src="${L.face}" alt="">`}<div class="grow"><div class="body b6 row gap10">${moodTag(L)}<span>${T('brief.title', sel)} \u00b7 ${L.type === 'crowd' ? T('lobby.waves', L.waves.length) : esc(L.rivalName)}</span></div>
          <div class="small" style="margin-top:3px">${T('road.next.detail', T('brief.rule.' + L.type + '.title').replace(/^[^:]*: /, ''), L.power)}</div></div>
        <button class="btn big ${sel <= save.maxLevel ? '' : 'dis'}" id="ready" style="width:240px"><span class="num">${T('road.button.ready')}</span><span class="num">\u203a</span></button>
      </div>`);
    const cur = ui.querySelector('.tabs .on'); if (cur) cur.scrollIntoView({ block: 'nearest', inline: 'center' });
    on('#back', 'click', back);
    on('#file', 'click', () => { trail[trail.length - 1].params = { league: lg, sel }; go('file'); });
    on('[data-lg]', 'click', (e, el) => { const i = +el.dataset.lg; if (i > curLeague) { toast(T('album.tab.locked', tabName(i))); return; } lg = i; sel = Math.min(save.maxLevel, lg * 10 + 10); if (Math.floor((save.maxLevel - 1) / 10) !== lg) sel = lg * 10 + 1; render(); });
    on('[data-n]', 'click', (e, el) => { const n = +el.dataset.n; if (n > save.maxLevel) return; sel = n; render(); });
    on('#ready', 'click', () => { trail[trail.length - 1].params = { league: lg, sel }; go('brief', { level: sel }); });
  };
  render();
};

// Two of the city's people stand for a crowd.
const crowdFaces = (L) => { const c = crowdLooks(L.city), ids = [c.normal[0], c.fast[L.n % 3]]; return ids.map((id) => `<img src="./img/rivals/face/${id}.webp" alt="">`).join(''); };
// The surprise of a level, until it is won for the first time.
function nightOf(L) { return save.stars[L.n] ? '' : L.surprise; }
const moodTag = (L) => (L.mood === 'h' || L.mood === 'v' ? `<span class="diff ${MOODS[L.mood]}" style="font-size:13px;padding:2px 8px">${T('brief.difficulty.' + MOODS[L.mood])}</span>` : '');
// ---------- brief ----------
screens.brief = ({ level }) => {
  if (storyReady()) { playStory(() => go('brief', { level })); return; }
  no3d(); backdrop('poster');
  const L = levelInfo(level), crowd = L.type === 'crowd';
  const glove = GLOVES.find((g) => g.id === save.glove) || GLOVES[0], weapon = WEAPONS.find((w) => w.id === save.weapon) || WEAPONS[0], skill = SKILLS.find((k) => k.id === save.skill) || SKILLS[0];
  const pw = power(), ready = pw >= L.power;
  if (save.gunCharges == null) save.gunCharges = 3;
  if (save.gunWanted == null) save.gunWanted = true;
  const gunOn = crowd && save.gunWanted && save.gunCharges > 0;
  // Same rule as LevelBrief.DifficultyOf in the game.
  const DIFF = ['easy', 'normal', 'hard', 'very_hard'];
  let di = DIFF.indexOf(MOODS[L.mood]);
  if (!ready) di++; if (crowd && !gunOn) di++;
  const diff = DIFF[Math.min(3, di)];
  const boosterNote = gunOn ? T('brief.booster.on') : save.gunCharges > 0 ? T('brief.booster.off')
    : save.gold >= GUN_PRICE ? T('brief.booster.buy', GUN_PRICE) : T('brief.booster.poor', GUN_PRICE);
  const kind = L.type === 'champion' ? T('game.rival.champion') : L.type === 'mini_boss' ? T('game.rival.mini_boss') : crowd ? T('lobby.waves', L.waves.length) : T('game.rival.kicker');
  const title = crowd ? T('brief.rule.crowd.title').replace(/^[^:]*: /, '') : L.rivalName, size = (s) => (s.length > 13 ? 'long' : '');
  const slot = (tab, icon, id, off = '') => `<button class="po-slot pressable ${off ? 'off' : ''}" data-tab="${tab}" ${off ? `data-off="${off}"` : ''}><img src="./img/gear/${icon}.png" alt=""><span class="small">${T('gear.level.short', gearLv(id))}</span></button>`;
  const noGun = skill.id === 'magazine' && !gunOn ? T('brief.skill.no_gun') : '';
  mount(`${header(T('brief.title', level), wallet())}
    <div class="po-top row gap8"><span class="diff ${diff}">${T('brief.difficulty.' + diff)}</span>${nightOf(L) ? `<span class="po-night row gap6">${ic({ gold: 'coin', card: 'album', gem: 'gem' }[L.surprise])}<span>${T('level.night.' + L.surprise + '.body', SURPRISE_GEMS)}</span></span>` : MOOD_GOLD[L.mood] > 1 ? `<span class="po-night row gap6">${ic('coin')}<span>${T('brief.gold', String(MOOD_GOLD[L.mood]).replace('.', ','))}</span></span>` : ''}</div>
    <div class="po-shade"></div>
    <div class="po-side l"><div class="row gap6">${slot('glove', glove.icon, glove.id)}${crowd ? slot('weapon', weapon.icon, weapon.id) : ''}${slot('skill', skill.icon, skill.id, noGun)}</div>
      <div class="h1 ${size(save.nick)}">${esc(save.nick)}</div>
      <div class="small">${T('brief.power.label')} <b class="${ready ? 'teal' : 'gold'}">${pw}</b> ${T('brief.power.recommended', L.power)}</div></div>
    <div class="po-side r"><span class="lbl red">${kind}</span><div class="h1 ${size(title)}">${esc(title)}</div>
      <div class="small">${crowd ? T('brief.wave.sizes', L.waves.map((w) => w.normal + w.fast + w.armored).join(' + ')) : `${T('brief.duel.health')} <b>${rivalHealth(L, save)}</b> \u00b7 ${pastWith(L)}`}</div></div>
    <div class="po-go">
      ${crowd ? `<button class="po-gun pressable ${gunOn ? 'on' : ''}" id="boost"><img src="./img/gear/${weapon.icon}.png" alt=""><span class="col grow"><span class="body b6">${T('brief.booster.title')}</span><span class="small">${boosterNote}</span></span><span class="tick">${gunOn ? '\u2713' : ''}</span></button>`
      : `<div class="small po-tip">\u201c${T('brief.coach.' + L.type)}\u201d</div>`}
      <button class="btn big" id="go"><span class="num">${T('brief.fight')}</span><span class="lbl row gap4" style="color:#fff">${ic('bolt')}1</span></button></div>`);
  showFoes(L);
  on('#back', 'click', back);
  on('[data-tab]', 'click', (e, el) => { if (el.dataset.off) toast(el.dataset.off); go('gear', { tab: el.dataset.tab }); });
  on('#boost', 'click', () => {
    if (save.gunCharges > 0) save.gunWanted = !save.gunWanted;
    else if (save.gold >= GUN_PRICE) { save.gold -= GUN_PRICE; save.gunCharges++; save.gunWanted = true; sfx.coin(); }
    else { toast(T('brief.booster.poor', GUN_PRICE)); return; }
    persist(); go('brief', { level });
  });
  on('#go', 'click', () => {
    tickEnergy();
    if (save.energy < 1) { noEnergy(); return; }
    save.energy--; if (save.energy < save.energyMax && save.energy === save.energyMax - 1) save.energyAt = Date.now(); persist();
    if (gunOn) { save.gunCharges--; persist(); }
    startFight({ level, gunTaken: gunOn });
  });
};
function noEnergy() {
  modal(`<div class="h2">${T('proto.no_energy.title')}</div><div class="body muted" style="margin-top:8px;max-width:420px">${T('proto.no_energy.body')}</div>
    <div class="row gap10" style="margin-top:16px"><button class="btn grow" id="s"><span class="num">${T('store.menu')}</span><span class="num">\u203a</span></button><button class="btn ghost" id="c"><span class="num">${T('character.button.cancel')}</span></button></div>`,
  (m, c) => { on('#s', 'click', () => { c(); go('store'); }, m); on('#c', 'click', c, m); });
}

// ---------- fight ----------
async function startFight({ level, prologue, gunTaken }) {
  go('fight', { level, prologue, gunTaken });
}
screens.fight = async ({ level, prologue, gunTaken }) => {
  backdrop('none');
  const L = prologue ? null : levelInfo(level);
  if (!prologue) save.attempts[level] = (save.attempts[level] || 0) + 1;
  const hud = hudNow = new Hud(prologue);
  fight = new Fight({
    level, prologue, gunTaken, save, ui: hud,
    onTask: (k) => { if (prologue) return; if (k === 'punch_ko') { save.punchKo++; task('punch_ko'); } else if (k === 'gun_ko') { save.gunKo++; persist(); } },
    onEnd: (r) => {
      if (prologue) { prologueFlashback(); return; }
      const R = fight.rival; // how much of the opposition was left standing
      r.left = r.won ? 0 : R ? Math.max(0, R.hp / R.max) : (fight.waves.length - fight.waveIndex - 1 + (fight.pending.length + fight.enemies.filter((e) => !e.dead).length) / Math.max(1, fight.waveTotal)) / fight.waves.length;
      if (r.won) winLevel(level, r); else loseLevel(level, r);
    },
  });
  const mine = window.__fight = fight; hud.attach(fight);
  no3d(); hud.waiting(fight.info);
  await new Promise((res) => { requestAnimationFrame(() => setTimeout(res, 30)); setTimeout(res, 200); }); // the picture is drawn before the heavy work starts
  await ringFree; // a finisher being shown leaves the ring first
  if (mine.gone) return;
  try { await fight.start(); } catch (e) {
    console.error(e);
    if (mine.gone) return;
    hud.detach(); mine.dispose();
    modal(`<div class="h2">${T('boot.error.no_connection.title')}</div><div class="body muted" style="margin-top:8px;max-width:420px">${T('boot.error.no_connection.body')}</div>
      <div class="row gap10" style="margin-top:16px"><button class="btn grow" id="r"><span class="num">${T('boot.button.retry')}</span></button>${prologue ? '' : `<button class="btn ghost" id="m"><span class="num">${T('game.button.menu')}</span></button>`}</div>`,
    (m, c) => {
      on('#r', 'click', () => { c(); go('fight', { level, prologue, gunTaken }); }, m);
      on('#m', 'click', () => { c(); save.energy++; if (gunTaken) save.gunCharges++; persist(); go('lobby'); }, m); // nothing was fought, nothing is spent
    });
  }
};

class Hud {
  constructor(prologue) {
    this.prologue = prologue;
    const side = (me) => `<div class="hp ${me ? 'me' : 'foe'}" ${me ? '' : 'id="rwrap"'}>
        <div class="hp-face"><img id="${me ? 'pface' : 'rface'}" alt=""></div>
        <div class="hp-body"><div class="hp-name"><span id="${me ? 'pname' : 'rname'}"></span></div>
          <div class="hp-bar" id="${me ? 'pbar' : 'rbar'}"><b id="${me ? 'pb2' : 'rb2'}"></b><i id="${me ? 'pb' : 'rb'}"></i><span class="tab" id="${me ? 'php' : 'rhp'}"></span></div>
          <div class="hp-sub">${me ? `<span class="row gap4">${ic('ammo')}<span id="ammo" class="tab"></span></span><span class="teal" id="shield"></span>` : '<span id="wave"></span>'}</div></div>
        ${me ? '<div id="pdmg" class="abs"></div>' : ''}</div>`;
    mount(`<div id="hud" class="abs" style="inset:0">
      <div class="abs" id="touch"></div>
      ${side(true)}${side(false)}
      <div class="lastb" id="lb"></div>
      <button class="hp-pause ${prologue ? 'skip' : ''}" id="pause" aria-label="${T('proto.pause')}">${prologue ? '<span class="lbl" style="font-size:11px">' + T('fight.cinematic.skip') + '</span>' : '<i></i><i></i>'}</button>
      <div class="joy" id="joy" style="display:none"><i></i></div>
      <div id="btns"></div>
    </div>
    <div class="vig" id="vig"></div>`);
    this.fx = document.createElement('div'); this.fx.className = 'abs'; this.fx.style.cssText = 'inset:0;pointer-events:none;overflow:hidden';
    ui.appendChild(this.fx);
    this.els = {};
    for (const id of ['pbar', 'pdmg', 'rbar', 'pname', 'php', 'pb', 'pb2', 'ammo', 'shield', 'rhp', 'rname', 'rface', 'rb', 'rb2', 'wave', 'lb', 'vig', 'rwrap']) this.els[id] = document.getElementById(id);
    this.v = new THREE.Vector3();
    this.held = { attack: false };
  }
  attach(f) {
    this.f = f;
    this.buttons();
    this.controls();
    // On touch, not on click: a tap right after a punch would be taken for a double tap and dropped.
    document.getElementById('pause').addEventListener('pointerup', (e) => { e.preventDefault(); this.pause(); });
  }
  buttons() {
    const side = save.settings.stick !== 'right' ? 'right' : 'left', K = this.f.skill;
    // The round ones sit on an arc around the big one, all under the same thumb.
    const btn = (id, r, b, size, art, label) => `<button class="fbtn ${id}" id="b-${id}" style="${side}:${r}px;bottom:${b}px;width:${size}px;height:${size}px" aria-label="${label}">${id === 'attack' ? '' : '<span class="cd"></span>'}<span class="fb-i">${art}</span><span class="fb-l">${label}</span><b class="fb-t"></b></button>`;
    document.getElementById('btns').innerHTML = btn('attack', 24, 22, 108, SVG.fist, T('fight.button.attack')) + btn('dash', 146, 20, 66, SVG.dash, T('fight.button.dash'))
      + (this.prologue ? '' : btn('skill', 118, 104, 66, `<img src="./img/gear/${K.icon}.png" alt="">`, T('card.skill.' + K.id + '.name')) + btn('kick', 36, 144, 66, SVG.boot, T('fight.button.kick')));
    const bind = (id, down, up) => {
      const el = document.getElementById(id); if (!el) return;
      el.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); el.classList.add('press'); down(); try { el.setPointerCapture(e.pointerId); } catch (x) {} });
      const end = () => { el.classList.remove('press'); if (up) up(); };
      el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end); el.addEventListener('lostpointercapture', end);
    };
    bind('b-attack', () => { this.held.attack = true; this.f.input.attack = true; }, () => { this.held.attack = false; });
    for (const k of ['dash', 'kick', 'skill']) bind('b-' + k, () => { this.f.input[k] = true; });
    this.btn = {}; for (const k of ['attack', 'dash', 'kick', 'skill']) { const el = document.getElementById('b-' + k); if (el) this.btn[k] = { el, cd: el.querySelector('.cd'), t: el.querySelector('.fb-t'), icon: el.querySelector('.fb-i'), label: el.querySelector('.fb-l'), p: -1, secs: '', firing: false }; }
  }
  // One button's ring: `left` of `max` seconds to wait; `on` while the skill works, then the ring runs out in gold.
  ring(k, left, max, on = false) {
    const b = this.btn[k]; if (!b) return;
    const p = Math.round((on ? left / max : 1 - left / max) * 100), secs = !on && left > 0.95 ? Math.ceil(left) + '' : '';
    if (p !== b.p) { if (p === 100 && b.p >= 0 && !on) restart(b.el, 'ready'); b.p = p; b.cd.style.setProperty('--p', p + '%'); b.el.classList.toggle('cool', !on && p < 100); }
    if (b.on !== on) { b.on = on; b.el.classList.toggle('live', on); }
    if (secs !== b.secs) { b.secs = secs; b.t.textContent = secs; }
  }
  controls() {
    const touch = document.getElementById('touch'), joy = document.getElementById('joy'), knob = joy.firstChild;
    const left = save.settings.stick !== 'right';
    let id = null, ox = 0, oy = 0;
    const toStage = (e) => pointer(e).map((v) => v / S.s);
    touch.addEventListener('pointerdown', (e) => {
      const [x, y] = toStage(e);
      if (id !== null) return;
      if (left ? x > S.W * 0.5 : x < S.W * 0.5) { this.f.input.attack = true; return; }
      id = e.pointerId; ox = x; oy = y;
      joy.style.display = ''; joy.style.left = (x - S.sl - 66) + 'px'; joy.style.top = (y - 66) + 'px'; knob.style.transform = '';
      try { touch.setPointerCapture(id); } catch (x2) {}
    });
    touch.addEventListener('pointermove', (e) => {
      if (e.pointerId !== id) return;
      const [x, y] = toStage(e);
      let dx = x - ox, dy = y - oy; const d = Math.hypot(dx, dy), max = 52;
      if (d > max) { dx *= max / d; dy *= max / d; }
      knob.style.transform = `translate(${dx}px,${dy}px)`;
      const k = Math.min(1, d / max);
      const a = Math.atan2(dy, dx);
      this.f.input.x = d > 6 ? Math.cos(a) * k : 0;
      this.f.input.z = d > 6 ? -Math.sin(a) * k : 0;
    });
    const end = (e) => { if (e.pointerId !== id) return; id = null; joy.style.display = 'none'; this.f.input.x = 0; this.f.input.z = 0; };
    touch.addEventListener('pointerup', end); touch.addEventListener('pointercancel', end);
    // Keyboard for desktop testing.
    const keys = new Set();
    this.kd = (e) => {
      const k = e.key.toLowerCase(); keys.add(k);
      if (k === 'j' || k === ' ') this.held.attack = true;
      if (k === 'k' || k === 'shift') this.f.input.dash = true;
      if (k === 'l') this.f.input.kick = true;
      if (k === 'i') this.f.input.skill = true;
      upd();
    };
    this.ku = (e) => { const k = e.key.toLowerCase(); keys.delete(k); if (k === 'j' || k === ' ') this.held.attack = false; upd(); };
    const upd = () => {
      let x = 0, z = 0;
      if (keys.has('a') || keys.has('arrowleft')) x -= 1; if (keys.has('d') || keys.has('arrowright')) x += 1;
      if (keys.has('w') || keys.has('arrowup')) z += 1; if (keys.has('s') || keys.has('arrowdown')) z -= 1;
      if (id === null) { const l = Math.hypot(x, z) || 1; this.f.input.x = x / l; this.f.input.z = z / l; }
    };
    window.addEventListener('keydown', this.kd); window.addEventListener('keyup', this.ku);
    // A call or another app: the fight waits. The opening scene has no pause menu, it stands still with the picture.
    this.vis = () => { if (document.hidden && !this.prologue) this.pause(); };
    document.addEventListener('visibilitychange', this.vis);
  }
  pause() {
    const f = this.f;
    if (this.prologue) { if (f.state === 'fight' || f.state === 'intro') { f.state = 'done'; prologueFlashback(); } return; }
    if (f.state !== 'fight') return;
    f.state = 'paused';
    modal(`<div class="h2">${T('proto.pause')}</div>${TOUCH ? '' : `<div class="small" style="margin-top:6px">${T('proto.keyboard')}</div>`}
      <div class="row gap10" style="margin-top:16px"><button class="btn grow" id="r"><span class="num">${T('proto.resume')}</span></button><button class="btn ghost" id="m"><span class="num">${T('game.button.menu')}</span></button></div>`,
    (m, c) => { on('#r', 'click', () => { c(); f.state = 'fight'; }, m); on('#m', 'click', () => { c(); this.quit(); }, m); });
  }
  // One wrong tap must not cost a fight: leaving is asked first, and the way back sits where the menu button was.
  quit() {
    modal(`<div class="h2">${T('proto.quit.title')}</div><div class="body muted" style="margin-top:8px;max-width:420px">${T('proto.quit.body')}</div>
      <div class="row gap10" style="margin-top:16px"><button class="btn ghost" id="q"><span class="num">${T('proto.quit.leave')}</span></button><button class="btn grow" id="b"><span class="num">${T('proto.quit.stay')}</span></button></div>`,
    (m, c) => { on('#b', 'click', () => { c(); this.f.state = 'fight'; }, m); on('#q', 'click', () => { c(); walkOut(this.f); go('lobby'); }, m); });
  }
  detach() { window.removeEventListener('keydown', this.kd); window.removeEventListener('keyup', this.ku); document.removeEventListener('visibilitychange', this.vis); }
  // From the tap until the fighters are ready: who fights whom, never an empty screen.
  waiting(I) {
    document.getElementById('hud').style.visibility = 'hidden';
    if (I.prologue) return;
    this.versus(I);
    this.vs.insertAdjacentHTML('beforeend', '<div class="vs-wait"><i></i></div>');
  }
  versus(I) {
    const crowd = I.type === 'crowd', rn = crowd ? T('brief.rule.crowd.title').replace(/^[^:]*: /, '') : I.rivalName;
    const kick = I.type === 'champion' ? T('game.rival.champion') : I.type === 'mini_boss' ? T('game.rival.mini_boss') : crowd ? T('lobby.waves', I.waves.length) : T('game.rival.kicker');
    bg.innerHTML = '<div class="bd-arena vs-bg"></div><div class="vs-l"></div><div class="vs-r"></div>';
    const el = this.vs = document.createElement('div'); el.className = 'vs-ui';
    const size = (s) => (s.length > 14 ? 'long' : '');
    el.innerHTML = `<div class="vs-top"><span class="lbl">${T('brief.title', I.n)}</span><span class="lbl muted">${T('brief.subtitle', T('league.' + I.league), I.stage, LEVELS_PER_LEAGUE)}</span></div><div class="vs-mid">VS</div>
      <div class="vs-n l"><span class="lbl orange">${T('proto.you')}</span><span class="h1 ${size(save.nick)}">${esc(save.nick)}</span></div>
      <div class="vs-n r"><span class="lbl red">${kick}</span><span class="h1 ${size(rn)}">${esc(rn)}</span></div>`;
    this.fx.appendChild(el);
  }
  // --- called by Fight ---
  onIntro(f) {
    const I = f.info;
    if (I.prologue) {
      document.getElementById('hud').style.visibility = '';
      const el = document.createElement('div'); el.className = 'abs col'; el.style.cssText = 'inset:0;align-items:center;justify-content:center;pointer-events:none;animation:ban 2.6s ease forwards';
      el.innerHTML = `<div class="lbl red">${T('game.prologue.level')}</div><div class="h1">${esc(T('fight.cinematic.title'))}</div>`;
      this.fx.appendChild(el); setTimeout(() => el.remove(), 2700);
    } else {
      this.vs.querySelector('.vs-wait').remove();
    }
    if (f.skillOff) this.btn.skill.el.classList.add('off');
    this.els.pname.textContent = I.prologue ? '' : save.nick;
    document.getElementById('pface').src = facePicture(f.player.f);
  }
  // The face-off is over, the ring is in view.
  onRing() {
    if (this.vs) { this.vs.remove(); this.vs = null; }
    backdrop('none');
    const hudEl = document.getElementById('hud'); if (hudEl) hudEl.style.visibility = '';
    const f = document.createElement('div'); f.className = 'flash'; this.fx.appendChild(f); setTimeout(() => f.remove(), 520);
  }
  banner(text, cls = '') {
    const el = document.createElement('div'); el.className = 'banner';
    const color = cls === 'gold' ? 'var(--reward)' : cls === 'red' ? 'var(--action)' : 'var(--text)';
    el.innerHTML = `<div class="h1" style="font-size:${cls === 'big' ? 96 : 60}px;color:${color};text-shadow:0 4px 0 #000">${esc(text)}</div>`;
    this.fx.appendChild(el); setTimeout(() => el.remove(), 1400);
  }
  // Last breath: says what to do, one glove for every hit that is still needed and a bar with the time left.
  lastBreath(lb, ok) {
    const el = this.els.lb;
    document.getElementById('b-attack').classList.toggle('urge', !!lb);
    if (!lb) { el.className = 'lastb ' + (ok ? 'ok' : ''); setTimeout(() => { if (el.className !== 'lastb on') el.innerHTML = ''; }, 500); this.lbBar = null; return; }
    el.innerHTML = `<div class="lastb-t">${T('proto.lastbreath.title')}</div><div class="lastb-s">${T('proto.lastbreath.how', TUNE.lastBreathHits)}</div>
      <div class="lastb-p">${`<span>${ic('glove')}</span>`.repeat(TUNE.lastBreathHits)}</div><div class="lastb-b"><i></i></div><div class="lastb-n">${T('proto.lastbreath.safe')}</div>`;
    el.className = 'lastb on'; this.lbBar = el.querySelector('.lastb-b i');
  }
  lastBreathHit(n) { const g = this.els.lb.querySelectorAll('.lastb-p span')[n - 1]; if (g) g.className = 'full'; }
  bossIn(a, name) { this.banner(name, 'gold'); }
  screen(lx, lz, y = 2.1) {
    const cam = this.f.r.camera; this.v.set(-lx, y, lz).project(cam);
    return [(this.v.x + 1) / 2 * S.W, (1 - this.v.y) / 2 * S.H];
  }
  float(a, text, cls = '') {
    const [x, y] = this.screen(a.lx, a.lz, 2.15);
    const el = document.createElement('div'); el.className = 'float ' + cls;
    el.style.left = (x + (Math.random() * 30 - 15)) + 'px'; el.style.top = (y - Math.random() * 10) + 'px';
    el.textContent = text; this.fx.appendChild(el); setTimeout(() => el.remove(), 900);
  }
  telegraph(e) {
    const [x, y] = this.screen(e.lx, e.lz, 1.6);
    const el = document.createElement('div'); el.className = 'tele'; el.style.left = x + 'px'; el.style.top = y + 'px';
    this.fx.appendChild(el); setTimeout(() => el.remove(), 380);
  }
  cooldown() {} // the rings read the fight itself
  combo(n) { if (n === 3 || n === 5 || n === 8 || n % 10 === 0) this.float(this.f.player, n + 'x ' + T('proto.combo'), 'gold'); }
  // Taking a hit is always red and happens at the player's own health bar, so it never
  // reads like a hit the player landed (those are white numbers over the rival).
  hurt(dmg, from) {
    const e = this.els;
    e.vig.style.opacity = 1; clearTimeout(this.vt); this.vt = setTimeout(() => (e.vig.style.opacity = 0), 320);
    restart(e.pbar, 'hit'); restart(e.php, 'hit');
    const tag = document.createElement('div'); tag.className = 'dmgtag'; tag.textContent = '-' + dmg;
    e.pdmg.appendChild(tag); setTimeout(() => tag.remove(), 900);
    if (from) this.arrow(from);
    if (save.settings.vibration && navigator.vibrate) navigator.vibrate(55);
  }
  // Red arrow on the screen edge pointing at an attacker the camera does not show.
  arrow(from) {
    const [x, y] = this.screen(from.lx, from.lz, 1.4), m = 40;
    if (x > m && x < S.W - m && y > m && y < S.H - m) return;
    const cx = S.W / 2, cy = S.H / 2, ang = Math.atan2(y - cy, x - cx);
    const ax = Math.min(S.W - m, Math.max(m, x)), ay = Math.min(S.H - m, Math.max(m, y));
    const el = document.createElement('div'); el.className = 'edgearrow';
    el.style.left = ax + 'px'; el.style.top = ay + 'px'; el.style.setProperty('--a', ang + 'rad');
    this.fx.appendChild(el); setTimeout(() => el.remove(), 700);
  }
  // Ring entrance: a light, smoke or spark show around the player during the intro.
  entrance(f, id) {
    const P = f.player, [x, y] = this.screen(P.lx, P.lz, 0);
    const el = document.createElement('div'); el.className = 'entr e' + id;
    el.style.left = x + 'px'; el.style.top = y + 'px';
    this.fx.appendChild(el); setTimeout(() => el.remove(), 2300);
  }
  // Hits the player lands: a white burst on the rival and a flash on the rival's bar.
  spark(a, shot) {
    const [x, y] = this.screen(a.lx, a.lz, 1.55);
    const hit = save.set && save.set.worn ? save.set.worn.hit : -1;
    const el = document.createElement('div'); el.className = 'spark' + (shot ? ' shot' : hit >= 0 ? ' tint' : '');
    if (hit >= 0 && !shot) el.style.setProperty('--hit', HIT_TINTS[hit]);
    el.style.left = x + 'px'; el.style.top = y + 'px';
    this.fx.appendChild(el); setTimeout(() => el.remove(), 320);
    if (this.f.rival === a || this.f.info.type !== 'crowd') restart(this.els.rbar, 'lit');
  }
  hud(f) {
    const P = f.player, e = this.els;
    const over = f.state === 'ko' || f.state === 'won' || f.state === 'lost' || f.state === 'done' || f.state === 'revive';
    if (over !== this.over) { this.over = over; document.getElementById('hud').classList.toggle('over', over); }
    // The face on the right is the rival's, in a crowd the one the player is facing.
    const facing = f.info.type === 'crowd' || f.info.prologue ? (f.nearestEnemy(P, 99) || {}).look : f.info.rivalLook;
    if (facing && facing !== this.facing) { this.facing = facing; e.rface.src = `./img/rivals/face/${facing}.webp`; }
    else if (!facing && !this.facing && f.info.face) { this.facing = 'own'; e.rface.src = f.info.face; }
    if (this.held.attack) f.input.attack = true;
    e.pb.style.width = Math.max(0, (P.hp / P.max) * 100) + '%'; e.pb2.style.width = e.pb.style.width;
    e.php.textContent = Math.min(P.max, Math.max(0, Math.ceil(P.hp))) + ' / ' + P.max;
    e.ammo.textContent = T('hud.ammo', Math.floor(f.ammo), f.ammoMax);
    e.ammo.parentElement.style.display = f.ammoMax > 0 ? '' : 'none';
    e.shield.textContent = f.mods.shield ? T('hud.shield', f.mods.shield) : '';
    const R = f.rival;
    if (f.info.type === 'crowd' || f.info.prologue) {
      const alive = f.enemies.filter((x) => !x.dead).length + f.pending.length;
      e.wave.textContent = T('hud.wave', f.waveIndex + 1, f.waves.length, alive);
      if (R && !R.dead) { e.rname.textContent = f.info.bossName || ''; e.rb.style.width = (R.hp / R.max) * 100 + '%'; e.rhp.textContent = Math.ceil(R.hp); e.rwrap.style.opacity = 1; }
      else { e.rname.textContent = T('brief.waves'); e.rb.style.width = e.rb2.style.width = Math.min(1, alive / Math.max(1, f.waveTotal)) * 100 + '%'; e.rhp.textContent = alive; }
    } else if (R) {
      e.rname.textContent = f.info.rivalName; e.rb.style.width = Math.max(0, (R.hp / R.max) * 100) + '%'; e.rb2.style.width = e.rb.style.width;
      e.rhp.textContent = Math.max(0, Math.ceil(R.hp)) + ' / ' + R.max;
      e.wave.textContent = R.guard ? T('game.float.block') : '';
    }
    const lb = f.lastBreath;
    if (lb && this.lbBar) this.lbBar.style.transform = `scaleX(${Math.max(0, lb.t / TUNE.lastBreathSeconds)})`;
    e.vig.style.opacity = lb ? 0.85 : e.vig.style.opacity === '1' ? 1 : P.hp < P.max * 0.25 ? 0.45 : 0;
    if (P.dashCd > 0) this.ring('dash', P.dashCd, P.dashMax || TUNE.dash.cooldown); else this.ring('dash', 0, 1);
    this.ring('kick', P.kickCd, TUNE.kick.cooldown);
    if (f.skill) { const on = f.skillT > 0; this.ring('skill', on ? f.skillT : f.skillCd, on ? f.skillMax : TUNE.skill.cooldown, on); this.rage(on && !!f.skill.punch); }
    const a = this.btn.attack, firing = f.ammo > 0 && !f.nearestEnemy(P, 2.4) && !!f.nearestEnemy(P, 9.5);
    if (firing !== a.firing) { a.firing = firing; a.icon.innerHTML = firing ? SVG.gun : SVG.fist; a.label.textContent = T(firing ? 'proto.fire' : 'fight.button.attack'); }
  }
  rage(on) { if (on !== this.raging) { this.raging = on; document.getElementById('hud').classList.toggle('raging', !!on); } }
  cards(pick, cb) {
    const close = modal(`<div class="col" style="align-items:center"><div class="h2">${T('card.picker.title')}</div><div class="small" style="margin-top:4px">${T('card.picker.subtitle')}</div>
      <div class="row gap12" style="margin-top:14px">${pick.map((c, i) => `<button class="pcard ${c.risky ? 'risky' : ''}" data-i="${i}" style="animation-delay:${i * 0.08}s">
        <div class="pc-art r-${c.rarity}">${ic(CARD_ICON[c.id] || 'star')}<span class="pc-rar">${T('card.rarity.' + c.rarity)}</span></div>
        <span class="lbl ${c.risky ? 'gold' : 'red'}" style="font-size:11px">${T('card.group.' + c.group)}</span>
        <div class="h2" style="font-size:26px">${T('card.' + c.id + '.name')}</div>
        <div class="body">${T('card.' + c.id + '.desc')}</div>
        ${c.risky ? `<div class="small gold">${T('card.' + c.id + '.risk')}</div>` : ''}
        <span class="pc-take num">${T('pass.cell.claim')}</span></button>`).join('')}</div></div>`,
    (m, c) => { on('[data-i]', 'click', (e, el) => { c(); cb(pick[+el.dataset.i]); }, m); });
    const panel = ui.querySelector('.modal:last-child .panel'); if (panel) { panel.style.background = 'transparent'; panel.style.border = 'none'; }
  }
  reviveOffer(onRevive, onGive) {
    let n = 5;
    const close = modal(`<div class="col" style="align-items:center;width:420px"><div class="h1" style="font-size:48px">${T('revive.title')}</div>
      <div class="small" style="margin-top:8px;text-align:center">${T(this.f.mods.cageMatch ? (this.f.ammoMax ? 'revive.info.cage' : 'revive.info.cage_fists') : this.f.ammoMax ? 'revive.info' : 'revive.info.fists').replace('\n', '<br>')}</div>
      <div class="lbl red" id="cd" style="margin-top:10px">${T('revive.countdown', n)}</div>
      <button class="btn big" id="rv" style="width:320px;margin-top:14px"><span class="num">${T(save.adPass ? 'revive.button.pass' : 'proto.revive.free')}</span><span class="num">\u203a</span></button>
      <button class="btn ghost sm center" id="gv" style="width:320px;margin-top:8px"><span class="num">${T('revive.button.give_up')}</span></button></div>`,
    (m, c) => {
      const t = setInterval(() => { if (document.hidden) return; n--; const el = m.querySelector('#cd'); if (el) el.textContent = T('revive.countdown', n); if (n <= 0) { clearInterval(t); c(); onGive(); } }, 1000);
      on('#rv', 'click', () => { clearInterval(t); c(); onRevive(); }, m);
      on('#gv', 'click', () => { clearInterval(t); c(); onGive(); }, m);
    });
  }
  prologueFall() {
    const b = document.createElement('div'); b.className = 'black'; b.style.transition = 'opacity 1.2s ease'; this.fx.appendChild(b);
    setTimeout(() => (b.style.opacity = 1), 1100);
  }
}

// ---------- after the fight ----------
const clock = (s) => Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
// Personal records (longest win streak, fastest knockout of a one-on-one, highest combo). Saves them and returns the
// lines of the ones just broken; the very first value of a record is kept quietly.
function records(r) {
  const broken = [];
  if (r.maxCombo > save.bestCombo) {
    if (save.bestCombo >= 3) broken.push(`${T('record.combo')} ${r.maxCombo}x`);
    save.bestCombo = r.maxCombo;
  }
  if (!r.won) return broken;
  if (r.info.type !== 'crowd' && (!save.fastestKo || r.secs < save.fastestKo)) {
    if (save.fastestKo) broken.unshift(`${T('record.fastest')} ${clock(r.secs)}`);
    save.fastestKo = r.secs;
  }
  if (save.streak > save.bestStreak) {
    if (save.streak >= 3) broken.push(`${T('record.streak')} ${save.streak}`);
    save.bestStreak = save.streak;
  }
  return broken;
}
// Leaving a fight counts as losing it: the streak ends and the match goes into the list. No consolation gold.
function walkOut(f) {
  save.streak = 0; logFight(f.info, false, f.waveIndex + 1); persist();
}
// The last matches, and how often each named rival was met: [won, lost], for the lobby's line about them.
function logFight(L, won, wave) {
  save.history.unshift({ n: L.n, won, wave }); save.history = save.history.slice(0, 8);
  if (L.type !== 'crowd') { const m = save.met[L.rivalName] = save.met[L.rivalName] || [0, 0]; m[won ? 0 : 1]++; }
}
const recordLine = (list) => (list.length ? `<div class="newrec"><b>${T('record.new')}</b><span>${list.slice(0, 2).join(' \u00b7 ')}</span></div>` : '');
const PASS_WIN = 40, STREAK_AT = 3; // pass points of a win; from this many wins in a row the gold is +20%
function winLevel(level, r) {
  tickDaily();
  const L = r.info, passFrom = save.pass.points;
  const first = !save.stars[level];
  save.stars[level] = Math.max(save.stars[level] || 0, r.stars);
  let gold = Math.round((40 + 6 * L.stage) * (1 + 0.3 * L.league) * (L.type === 'champion' ? 1.7 : L.type === 'mini_boss' ? 1.2 : 1) * MOOD_GOLD[L.mood]);
  const night = first ? L.surprise : '';
  if (night === 'gold') gold *= 3;
  if (first) gold *= 2;
  if (r.cage) gold *= 2;
  save.streak++;
  const recs = records(r);
  if (save.streak >= STREAK_AT) gold = Math.round(gold * 1.2);
  save.piggy = Math.min(PIGGY.max, save.piggy + PIGGY.perWin);
  const boss = L.type === 'champion' && first; // the champion's gems and card are won once
  const gems = (boss ? 25 : L.type === 'mini_boss' ? 8 : first ? 3 : 0) + (first ? MOOD_GEMS[L.mood] : 0) + (night === 'gem' ? SURPRISE_GEMS : 0);
  const xp = 30 + L.stage * 4 + L.league * 15;
  const dye = countFinisher(r.finisher);
  save.gold += gold; save.gems += gems; addXp(xp); addPass(PASS_WIN);
  save.wins++;
  let card = null, cards = 0, cardNote = '';
  for (let k = night === 'card' ? 2 : Math.random() < 0.65 || boss ? 1 : 0; k > 0; k--) {
    const base = Math.min(3, L.league) * 10;
    const i = boss ? base + 9 : base + Math.floor(Math.random() * 9);
    const c = addCard(i); card = c.key; cardNote = c.note; cards++;
  }
  if (level === save.maxLevel) save.maxLevel = level + 1; // the island never ends
  save.level = save.maxLevel; // an old level played again does not move the next fight
  logFight(L, true, r.wave);
  task('clear'); persist();
  go('result', { level, r, gold, gems, xp, card, cards, cardNote, first, night, recs, passFrom, dye });
}
function loseLevel(level, r) {
  const L = r.info;
  const gold = 15 + L.stage * 2;
  save.gold += gold; addPass(15);
  const lost = save.streak; save.streak = 0;
  const recs = records(r);
  logFight(L, false, r.wave);
  persist();
  go('loss', { level, r, gold, lost, recs });
}

// The end of a won fight in three beats: the winner and one word, then the stars, then what it paid. A tap goes on.
screens.result = async ({ level, r, gold, gems, xp, card, cards = 1, cardNote = '', first, night, recs = [], passFrom = 0, dye = null }) => {
  backdrop('lobby');
  const L = r.info, gone = () => current !== 'result' || !box.isConnected;
  const passTo = save.pass.points, T0 = Math.floor(passFrom / PASS_POINTS_PER_TIER), T1 = Math.floor(passTo / PASS_POINTS_PER_TIER), part = (p) => (p >= PASS_TIERS * PASS_POINTS_PER_TIER ? 100 : p % PASS_POINTS_PER_TIER);
  const reward = (icon, color, n, label, pre = '+') => `<div class="rw" style="--c:${color}">${icon}<span class="num" data-n="${n}" data-pre="${pre}">${pre}0</span><span class="small">${label}</span></div>`;
  const pic = (n) => `<img src="./img/pass/${n}.png" alt="">`;
  const box = mount(`<div class="rs" id="rs">
      <button class="iconbtn rs-home" id="menu" aria-label="${T('game.button.menu')}">${ic('home')}</button>
      <div class="rs-word"><span class="lbl ${night ? 'gold' : 'red'}">${night ? T('level.night.' + night) : T('result.kicker.win', T('league.' + L.league))} \u00b7 ${T('brief.title', level)}</span>
        <div class="h1">${L.type === 'crowd' ? T('result.title.crowd') : T('result.title.knockout')}</div>
        <div class="rs-stars">${[0, 1, 2].map((i) => `<svg viewBox="0 0 24 24" class="${i < r.stars ? 'on' : ''}" style="--i:${i}"><path d="M12 2l3 7 7 .6-5.3 4.7 1.6 7.2L12 17.8 5.7 21.5l1.6-7.2L2 9.6 9 9z"/></svg>`).join('')}</div>
        ${recs.length ? `<div class="rs-rec"><b>${T('record.new')}</b><span>${recs[0]}</span></div>` : ''}${dye ? `<div class="rs-rec rs-dye" style="--h:${hex(dye.color)}"><b>${T('fin.new')}</b><span><i></i>${dye.name} \u00b7 ${finisherOf(r.finisher).tr}</span></div>` : ''}</div>
      <div class="rs-panel">
        <div class="rs-stat">${[[T('result.stat.damage'), fmt(r.dmg)], [T('gym.stat.accuracy'), '%' + r.acc], [T('proto.combo'), r.maxCombo + 'x']].map(([k, v]) => `<span>${k} <b>${v}</b></span>`).join('')}</div>
        <div class="rs-row">${reward(pic('coins'), 'var(--reward)', gold, T('result.reward.gold'))}${gems ? reward(pic('gems'), 'var(--gem)', gems, T('result.reward.gems')) : ''}${card ? reward(`<img class="cardpic" src="${cardArt(card)}" alt="">`, '#C9CBD6', cards, T('result.reward.card')) : ''}${reward(ic('star', 'l'), 'var(--text)', xp, T('result.reward.xp'))}</div>
        ${card ? `<div class="small rs-card">${T('album.card.' + card + '.name')} \u00b7 ${cardNote}</div>` : ''}
        <div class="rs-pass"><div class="row"><span class="lbl">${T('pass.screen.title')}</span><span class="small ml-auto">${T('result.pass', passTo - passFrom)} \u00b7 <b id="ptier">${T('pass.tier', T0, PASS_TIERS)}</b></span></div><div class="bar"><i id="pbar" style="width:${part(passFrom)}%"></i></div></div>
        <button class="rs-ad" id="dbl"></button>
        <button class="btn big" id="next"><span class="num">${T('game.win.button.next')}</span><span class="num">\u203a</span></button>
      </div></div>`);
  let doubled = false, beat = 0;
  const rs = $('#rs'), ad = $('#dbl'), timers = [];
  const offer = () => { ad.classList.toggle('done', doubled); ad.innerHTML = doubled ? `<span>${T('proto.double.done')}</span>` : `${ic('coin')}<span>${T(save.adPass ? 'result.double.pass' : 'result.double.ad', fmt(gold))}</span>`; };
  // Numbers run up from `from` to their amount.
  const count = (el, from, to, ms = 700) => { const t0 = performance.now(), pre = el.dataset.pre || ''; const step = () => { if (!el.isConnected) return; const k = Math.min(1, (performance.now() - t0) / ms); el.textContent = pre + fmt(from + (to - from) * (1 - (1 - k) ** 3)); if (k < 1) requestAnimationFrame(step); }; step(); };
  const to = (n) => {
    if (gone() || beat >= n) return;
    beat = n; rs.classList.add('b' + n);
    if (n === 2) for (let i = 0; i < r.stars; i++) timers.push(setTimeout(() => { if (!gone()) sfx.punch(i); }, 120 + i * 170));
    if (n === 3) {
      rs.classList.add('b2'); show.framing('result', winnerAt(), true);
      rs.querySelectorAll('[data-n]').forEach((el) => count(el, 0, +el.dataset.n)); sfx.coin();
      timers.push(setTimeout(() => {
        const bar = $('#pbar'); if (!bar) return;
        if (T1 > T0) { bar.style.width = '100%'; setTimeout(() => { if (!bar.isConnected) return; bar.style.transition = 'none'; bar.style.width = '0%'; void bar.offsetWidth; bar.style.transition = ''; bar.style.width = part(passTo) + '%'; $('#ptier').textContent = T('pass.tier', T1, PASS_TIERS); $('.rs-pass').classList.add('up'); sfx.rare(); }, 650); } else bar.style.width = part(passTo) + '%';
      }, 500));
    }
  };
  offer();
  const winnerAt = () => (S.sl + (S.W - S.sl - S.sr - 392) / 2) / S.W;
  on('#next', 'click', () => go('brief', { level: save.level }));
  on('#menu', 'click', () => { if (storyReady()) playStory(() => go('lobby')); else go('lobby'); });
  on('#dbl', 'click', () => { if (doubled) return; doubled = true; save.gold += gold; persist(); sfx.coin(); offer(); count(rs.querySelector('[data-n]'), gold, gold * 2, 500); });
  rs.addEventListener('pointerdown', (e) => { if (beat && beat < 3 && !e.target.closest('button')) to(beat + 1); });
  sfx.win();
  await showFighter('full');
  if (gone()) return;
  show.framing('crowd', 0.5 + (S.sl - S.sr) / 2 / S.W); // room for the raised hands
  if (show.fighter) show.fighter.victory();
  beat = 1; rs.classList.add('b1');
  timers.push(setTimeout(() => to(2), 1300), setTimeout(() => to(3), recs.length || dye ? 3100 : 2500));
};

// What helps most right now: gear the player can pay for, otherwise the weakest side in the gym. Each with what it adds.
function lossFixes() {
  const fixes = [], stat = GYM_STATS.slice().sort((a, b) => save.stats[a] - save.stats[b])[0], g = GLOVES.find((x) => x.id === save.glove) || GLOVES[0], lv = gearLv(g.id), cost = gearCost(lv);
  const G = GYMS[0], gain = gymGain(G, stat);
  const gym = { to: 'gym', params: { gym: G.id, picked: [stat] }, art: ic('dumbbell', 'xl'), title: T('loss.fix.gym', T('coach.stat.' + stat)), gain: `${T('gym.fx.' + stat)} ${fxText(stat, save.stats[stat])} \u2192 <b>${fxText(stat, save.stats[stat] + gain)}</b>`, plus: Math.round(gain * STAT_POWER), cost: `${ic('bolt')}${G.cost}`, link: T('loss.fix.gym.link', T('coach.stat.' + stat)) };
  const gear = { to: 'gear', params: { tab: 'glove' }, art: `<img src="./img/gear/${g.icon}.png" alt="">`, title: T('loss.fix.gear', T('loadout.glove.' + g.id + '.full_name')), gain: `${T('gym.fx.power')} %${Math.round(g.dmg * gearGrow(lv) * 100)} \u2192 <b>%${Math.round(g.dmg * gearGrow(lv + 1) * 100)}</b>`, plus: GEAR_POWER, cost: `${ic('coin')}${fmt(cost)}`, link: T('loss.fix.gear.link') };
  if (lv < GEAR_MAX_LEVEL && save.gold >= cost) fixes.push(gear, gym); else fixes.push(gym, gear);
  return fixes;
}
screens.loss = (args) => {
  const { level, r, gold, lost, recs = [] } = args, L = r.info, crowd = L.type === 'crowd';
  no3d(); backdrop('city' + story.cityOf(L.ten));
  const pw = power(), [fix, other] = lossFixes(), left = Math.max(1, Math.round((r.left ?? 1) * 100));
  const sub = crowd ? T('loss.subtitle.waves', level, r.wave, save.attempts[level] || 1) : T('loss.subtitle.duel', level, L.rivalName, save.attempts[level] || 1);
  const foe = crowd ? `./img/rivals/face/${crowdLooks(L.city).normal[0]}.webp` : L.face;
  mount(`<div class="lossfade"></div><img class="lossface" src="${foe}" alt="">
    <button class="iconbtn rs-home" id="menu" aria-label="${T('game.button.menu')}">${ic('home')}</button>
    <div class="abs ls-top"><div class="h1">${T('loss.title')}</div><div class="small">${esc(sub)}</div>
      <div class="ls-left"><div class="row"><span class="lbl">${crowd ? T('loss.left.crowd') : T('loss.left')}</span><span class="num ml-auto">%${left}</span></div><div class="bar"><i style="width:${left}%"></i></div>
        <div class="small">${left <= 35 ? T('loss.left.close') : lost >= 2 ? `<span class="gold">${T('loss.streak.ended', lost)}</span>` : `${T('loss.power.label')} <b>${pw}</b> ${T('loss.power.recommended', L.power)}`}</div></div>
      ${recordLine(recs)}</div>
    <div class="abs small ls-gold">${T('loss.gold.label')} <b class="gold">${T('loss.gold.value', gold)}</b></div>
    <div class="abs ls-low">
      <button class="ls-fix pressable" id="fix"><span class="ls-art">${fix.art}</span><span class="grow"><span class="lbl red">${T('loss.fix.title')}</span><span class="num">${fix.title}</span><span class="small">${fix.gain}</span></span>
        <span class="ls-plus"><span class="num">+${fix.plus}</span><span class="small">${T('loss.fix.power')}</span><span class="ls-cost">${fix.cost}</span></span></button>
      <div class="ls-re"><button class="btn big" id="retry"><span class="num">${T('game.lose.button.retry')}</span><span class="lbl row gap4" style="color:#fff">${ic('bolt')}1</span></button>
        <button class="ls-link" id="other">${other.link} \u203a</button></div></div>`);
  on('#retry', 'click', () => go('brief', { level }));
  on('#menu', 'click', () => go('lobby'));
  on('#fix', 'click', () => go(fix.to, fix.params));
  on('#other', 'click', () => go(other.to, other.params));
};

// ---------- store ----------
const packOwned = (it) => (it.id === 'ad_pass' && save.adPass) || (it.id === 'starter' && !!save.owned.starter);
screens.store = ({ tab = 'featured' } = {}) => {
  if (tab !== 'currency') tab = 'featured';
  no3d(); backdrop('plain');
  const left = weeklyLeft(), piggyOpen = save.piggy >= PIGGY.open, sure = nextCards(CHEST_CARDS.silver);
  const line = (it) => ({ starter: () => T('store.starter.short'), weekly: () => (left ? T('store.weekly.days_left', left) : T('store.weekly.short', WEEKLY.days, WEEKLY.energy, WEEKLY.gems)), piggy: () => T(piggyOpen ? 'store.piggy.ready' : 'store.piggy.fill', PIGGY.perWin, PIGGY.open), ad_pass: () => T('store.ad_pass.short'), full: () => T('store.full_energy.body', save.energyMax), silver: () => T('chest.silver.sure', fmt(it.give.gold), it.give.gems, sure.map(cardName).join(', ')) }[it.id] || (() => (it.id.startsWith('energy') ? T('store.energy.body') : it.bonus ? T('store.gems.bonus', it.bonus) : T('store.gems.base'))))();
  const off = (it) => packOwned(it) || (it.id === 'weekly' && left > 0) || (it.id === 'piggy' && !piggyOpen);
  const price = (it) => (packOwned(it) ? T('store.owned') : it.id === 'weekly' && left ? T('store.active') : it.cost ? `<span class="row gap6">${ic('gem')}${it.cost}</span>` : it.price);
  const buy = (it, big = '') => `<button class="btn ${big || 'sm'} center ${off(it) ? 'dis' : ''} ${it.cost ? 'gemcost' : ''}" data-buy="${it.id}"><span class="num">${price(it)}</span></button>`;
  let html;
  if (tab === 'featured') {
    const list = STORE.filter((s) => s.tab === tab), hero = list.find((it) => it.id !== 'piggy' && !off(it)) || list.find((it) => !off(it)) || list[0], pic = (n) => `<img src="./img/pass/${n}.png" alt="">`;
    const inside = { starter: [['<img src="./img/gear/MachineGun.png" alt="">', T('loadout.weapon.machine_gun.name'), 'wide'], [pic('gems'), T('store.gems.amount', 200)], [pic('energy'), T('store.energy.title', 10)]],
      weekly: [[pic('energy'), T('store.weekly.day.energy', WEEKLY.energy)], [pic('gems'), T('store.weekly.day.gems', WEEKLY.gems)]], ad_pass: [['<img src="./img/store/AdPass.webp" alt="">', T('store.ad_pass.short'), 'wide']], piggy: [['<img src="./img/store/PiggyBank.webp" alt="">', T('store.gems.amount', save.piggy), 'wide']] }[hero.id];
    html = `<div class="st-hero"><div class="row"><div><div class="lbl gold">${hero.id === 'starter' ? T('store.hero.once') : T('store.tab.featured')}</div><div class="h2">${hero.title()}</div></div></div>
        <div class="st-in">${inside.map(([art, name, c = '']) => `<div class="${c}"><span class="st-art">${art}</span><span class="num">${name}</span></div>`).join('')}</div>
        ${buy(hero, 'big')}</div>
      <div class="st-list">${list.filter((it) => it !== hero).map((it) => `<div class="st-row ${packOwned(it) ? 'got' : ''}"><img src="./img/store/${it.img}.webp" alt=""><div class="grow"><div class="num">${it.title()}</div><div class="small">${line(it)}</div>${it.id === 'piggy' ? `<div class="row gap8 st-pig"><div class="bar grow"><i style="width:${Math.min(100, (save.piggy / PIGGY.max) * 100)}%"></i><b style="left:${(PIGGY.open / PIGGY.max) * 100}%"></b></div><span class="small tab">${save.piggy}/${PIGGY.max}</span></div>` : ''}</div>${buy(it)}</div>`).join('')}</div>`;
  } else {
    html = `<div class="abs row gap10 scrollx st-shelf">${STORE.filter((s) => s.tab === tab).map((it) => `<div class="shop"><div class="pic ${it.id === 'silver' ? 'with' : ''}"><img src="./img/store/${it.img}.webp" alt="">${it.id === 'silver' ? `<div class="shopcards">${sure.map(miniCard).join('')}</div>` : ''}</div>
        <div class="col gap6" style="padding:10px 12px;flex:1"><div class="num" style="font-size:21px;white-space:nowrap">${it.title()}</div><div class="small" style="flex:1">${line(it)}</div>${buy(it)}</div></div>`).join('')}</div>`;
  }
  mount(`${header(T('store.title'), wallet())}
    <div class="abs tabs st-tabs">${['featured', 'currency'].map((t) => `<button class="${t === tab ? 'on' : ''}" data-tab="${t}"><span class="lbl" style="font-size:12px">${T('store.tab.' + t)}</span></button>`).join('')}</div>
    ${html}<div class="abs small st-note">${T('store.note.free')}</div>`);
  on('#back', 'click', back);
  on('[data-tab]', 'click', (e, el) => go('store', { tab: el.dataset.tab }));
  on('[data-buy]', 'click', (e, el) => {
    const it = STORE.find((s) => s.id === el.dataset.buy), again = () => go('store', { tab });
    if (off(it)) return;
    if (it.cost) {
      if (save.gems < it.cost) { toast(T('store.need_gems', it.cost - save.gems)); return; }
      if (it.id === 'full' && save.energy >= save.energyMax) { toast(T('store.energy_full')); return; }
      save.gems -= it.cost;
    }
    if (it.id === 'weekly') { save.weekly = { from: today(), last: '' }; claimWeekly(); toast(T('store.weekly.claimed', WEEKLY.energy, WEEKLY.gems)); } else if (it.id === 'piggy') { const n = save.piggy; save.piggy = 0; give({ gems: n }); toast(T('store.toast.gems', n)); } else give(it.give);
    if (it.id === 'silver') { chestShow(['silver'], it.give, [], again, null, sure.map(addCard)); return; }
    if (it.id === 'starter') {
      save.owned.starter = true; save.owned.machine_gun = true; persist();
      chestShow([], it.give, [], again, { title: it.title(), items: [{ art: '<img src="./img/gear/MachineGun.png" alt="">', name: T('loadout.weapon.machine_gun.name'), note: T('chest.gun'), color: '#E1252B', rare: true }] }, []);
      return;
    }
    if (it.id === 'ad_pass') toast(T('store.grant.ad_pass')); else if (it.id.startsWith('gems')) toast(T('store.toast.gems', fmt(it.give.gems))); else if (it.id.startsWith('energy')) toast(T('store.toast.energy', it.give.energy)); else if (it.id === 'full') toast(T('store.grant.done'));
    persist(); sfx.coin(); setTimeout(() => { if (current === 'store') again(); }, 60);
  });
};

// ---------- arena pass ----------
// Mirrors the Unity pass screen: a showcase with the season gloves on top, and the 30 tiers as one road under it,
// the free lane above the tier line and the black and gold premium lane below it.
let passTry = -1, passScroll = null;
// Pass rewards ready to be taken: every reached tier not claimed yet, and the daily chest after the last one.
const passClaims = () => { const list = []; for (let t = 1; t <= passTier(); t++) for (const lane of save.pass.owned ? ['free', 'paid'] : ['free']) if (!save.pass.claimed[lane + t]) list.push(lane + t); return list; };
const passWaiting = () => passClaims().length + (save.pass.owned && passTier() >= PASS_TIERS && save.set.loopDay !== today() ? 1 : 0);
const passTier = () => Math.min(PASS_TIERS, Math.floor(save.pass.points / PASS_POINTS_PER_TIER));
function passSeasonName() { return T('pass.glove.' + seasonSet(save.pass.season).look); }
function rewardName(r) {
  if (r.outfit != null) return T('pass.outfit.' + r.outfit, passSeasonName());
  if (r.hit != null) return T('pass.hit.' + r.hit);
  if (r.move != null) return T('pass.move.' + r.move);
  if (r.entrance != null) return T('pass.entrance.' + r.entrance);
  if (r.finisher) return finisherOf(r.finisher).tr;
  if (r.chest) return T('gear.chest.' + r.chest);
  return '';
}
function rewardKind(r) {
  return r.finisher ? T('pass.kind.finisher') : r.outfit != null ? T('pass.kind.outfit') : r.hit != null ? T('pass.kind.hit') : r.move != null ? T('pass.kind.move') : r.entrance != null ? T('pass.kind.entrance') : '';
}
// The season gloves are one neutral render in three layers (leather, trim, highlights), painted here in any outfit colour.
const GLOVE_LAYERS = ['leather', 'trim', 'shine'];
const gloveArt = {};
let gloveLayers = null;
function loadGloveLayers() {
  if (!gloveLayers) {
    gloveLayers = Promise.all(GLOVE_LAYERS.map((n) => new Promise((done) => {
      const im = new Image(); im.onload = () => done(im); im.onerror = () => done(null); im.src = `./img/pass/glove-${n}.png`;
    })));
  }
  return gloveLayers;
}
function paintGloves(layers, main, trim) {
  const w = 640, h = 480, out = document.createElement('canvas'); out.width = w; out.height = h;
  const ctx = out.getContext('2d');
  layers.forEach((im, i) => {
    if (!im) return;
    if (i === 2) { ctx.drawImage(im, 0, 0, w, h); return; }
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const x = c.getContext('2d');
    x.drawImage(im, 0, 0, w, h);
    x.globalCompositeOperation = 'multiply'; x.fillStyle = hex(i ? trim : main); x.fillRect(0, 0, w, h);
    x.globalCompositeOperation = 'destination-in'; x.drawImage(im, 0, 0, w, h);
    ctx.drawImage(c, 0, 0);
  });
  return out.toDataURL('image/png');
}
async function loadGloveArt(season) {
  if (gloveArt.season === season) return;
  const layers = await loadGloveLayers();
  for (let v = 0; v < 3; v++) { const c = outfitColors(season, v); gloveArt[v] = paintGloves(layers, c.main, c.trim); }
  gloveArt.season = season;
}
function rewardArt(r) {
  if (r.finisher) return `<img class="finpic" src="${finPic(r.finisher)}" alt="">`;
  if (r.outfit != null) return `<img src="${gloveArt[r.outfit]}" alt="">`;
  if (r.hit != null) return `<b class="hitglow" style="--h:${HIT_TINTS[r.hit]}"></b><img class="hitglove" src="${gloveArt[0]}" alt="">`;
  const n = r.move != null ? 'move-' + r.move : r.entrance != null ? 'entrance-' + r.entrance : r.chest ? 'chest-' + r.chest : r.energy ? 'energy' : r.gems ? 'gems' : 'coins';
  return `<img src="./img/pass/${n}.png" alt="">`;
}
const rewardAmount = (r) => r.energy ? T('pass.amount.energy', r.energy) : r.gems && !r.chest ? T('pass.amount.gems', r.gems) : r.gold && !r.chest ? fmt(r.gold) : '';
function passGotText(r) {
  if (r.finisher) return T('pass.got.finisher', rewardName(r));
  if (r.outfit != null) return T('pass.got.outfit', rewardName(r));
  if (r.hit != null) return T('pass.got.hit', rewardName(r));
  if (r.move != null) return T('pass.got.move', rewardName(r));
  if (r.entrance != null) return T('pass.got.entrance', rewardName(r));
  if (r.chest) return T('pass.got.chest', rewardName(r), r.gold, r.gems);
  return '';
}
// ---------- finishers ----------
const PLAY = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 4.500v15l12.500-7.500z"/></svg>';
const finPic = (id) => `./img/finishers/${id}.webp`;
// A finisher ended the fight: counts it. Returns the colour this very knockout won, which is put on at once.
function countFinisher(id) {
  if (!finisherOf(id)) return null;
  const n = save.finKo[id] = (save.finKo[id] || 0) + 1, i = MASTERY.indexOf(n); if (i < 0) return null;
  save.finTint[id] = i + 1; return tintsOf(id)[i];
}
// The full-screen look at one finisher, over whatever screen is open; closing it brings that screen back untouched.
let watching = null, ringFree = Promise.resolve();
function watchFinisher(id) {
  if (watching) return;
  const f = finisherOf(id), el = document.createElement('div'); el.className = 'watch wait';
  el.innerHTML = `<div class="wt-fx"></div><div class="wt-load"><img src="${finPic(id)}" alt=""><div class="vs-wait"><i></i></div></div>
    <div class="wt-top"><span class="lbl">${T('pass.kind.finisher')}</span><span class="h2">${f.tr}</span></div><button class="iconbtn wt-x" aria-label="${T('fin.close')}">${ic('close')}</button>
    <div class="wt-end"><button class="btn ghost center" data-w="again"><span class="num">${T('fin.again')}</span></button><button class="btn center" data-w="close"><span class="num">${T('fin.close')}</span></button></div>`;
  ui.appendChild(el); ui.classList.add('watching'); bg.style.visibility = 'hidden';
  let shown = null, gone = false;
  const leave = () => { if (shown) { shown.dispose(); shown = null; no3d(); } };
  const close = watching = () => { if (gone) return; gone = true; watching = null; leave(); sfx.crowdOff(); el.remove(); ui.classList.remove('watching'); bg.style.visibility = ''; };
  // One show at a time owns the ring: a new one waits until the last has left it.
  const run = () => {
    leave(); el.className = 'watch wait';
    ringFree = ringFree.then(async () => {
      if (gone) return;
      const F = await previewFinisher(id, save, { layer: el.querySelector('.wt-fx'), onEnd: () => { if (!gone) el.classList.add('over'); } });
      shown = F; if (gone) { leave(); return; } el.classList.remove('wait');
    }).catch((e) => { console.error(e); if (!gone) { close(); toast(T('boot.error.no_connection.title')); } });
  };
  on('.wt-x,[data-w=close]', 'click', close, el); on('[data-w=again]', 'click', run, el);
  run();
}
// What a finisher is, with the button that shows it. `take`: hands it over when it is ready.
function finisherCard(id, state, take) {
  const f = finisherOf(id);
  modal(`<div class="fincard"><button class="fincard-pic pressable" id="see"><img src="${finPic(id)}" alt=""><span class="pplay">${PLAY}</span></button>
    <div class="col"><div class="row"><span class="lbl red">${T('pass.kind.finisher')}</span><button class="iconbtn ml-auto" id="x">${ic('close')}</button></div>
      <div class="h2">${f.tr}</div><div class="body">${f.desc}</div>${state ? `<div class="small gold">${state}</div>` : ''}
      <div class="row gap8 fincard-do"><button class="btn center ${take ? 'ghost' : ''} grow" id="see2"><span class="fin-play">${PLAY}</span><span class="num">${T('fin.watch')}</span></button>${take ? `<button class="btn center goldbtn grow" id="take"><span class="num">${T('pass.cell.claim')}</span></button>` : ''}</div></div></div>`, (m, c) => {
    m.classList.add('wide'); on('#x', 'click', c, m); on('#see,#see2', 'click', () => watchFinisher(id), m); on('#take', 'click', () => { c(); take(); }, m);
  });
}
// The whole content of a chest that money or gems buy, card by card, before anything is paid.
const miniCard = (i) => `<span class="minicard" style="--c:${CARD_COLOR[ALBUM_TIER(i)]}"><img src="${cardArt(ALBUM_KEYS[i])}" alt=""></span>`;
function chestInside(r, cards, state) {
  const pic = (n) => `<img src="./img/pass/${n}.png" alt="">`;
  modal(`<div class="row gap14 ch-in"><img class="ch-pic" src="./img/pass/chest-${r.chest}.png" alt=""><div class="grow"><div class="lbl gold">${T('chest.sure')}</div><div class="h2">${rewardName(r)}</div><div class="small">${state}</div></div><button class="iconbtn" id="x">${ic('close')}</button></div>
    <div class="ch-list"><div><span class="ch-art">${pic('coins')}</span><span class="num gold">${fmt(r.gold)}</span><span class="small">${T('result.reward.gold')}</span></div><div><span class="ch-art">${pic('gems')}</span><span class="num" style="color:var(--gem)">${r.gems}</span><span class="small">${T('result.reward.gems')}</span></div>
      ${cards.map((i) => `<div><span class="ch-art">${miniCard(i)}</span><span class="small b6 ch-name">${cardName(i)}</span><span class="small">${T('chest.card.again')}</span></div>`).join('')}</div>`, (m, c) => { m.classList.add('wide'); on('#x', 'click', c, m); });
}
// Everything won in every season, to put on or take off again, and the finishers with their colours.
function wardrobe(at = 0) {
  const W = save.set.worn, has = (kind, n, season) => W[kind] === n && (kind !== 'outfit' || W.season === season);
  const list = save.set.owned.filter((id) => !id.startsWith('finisher')).map((id) => { const [kind, n, season] = id.split(':'); return { id, kind, n: +n, season: +season }; });
  const row = (kind) => { const mine = list.filter((x) => x.kind === kind); return mine.length ? `<div class="wd-row"><span class="lbl muted">${T('pass.kind.' + kind)}</span><div class="wd-items">${mine.map((x) => { const c = kind === 'outfit' && outfitColors(x.season, x.n);
    return `<button class="wd ${has(kind, x.n, x.season) ? 'on' : ''}" data-wd="${x.id}">${c ? `<i style="--c:${hex(c.main)};--t:${hex(c.trim)}"></i>` : ''}<span class="small">${c ? T('pass.outfit.' + x.n, T('pass.glove.' + seasonSet(x.season).look)) : T('pass.' + kind + '.' + x.n)}</span></button>`; }).join('')}</div></div>` : ''; };
  const fins = FINISHERS.filter((f) => save.set.owned.some((o) => o.startsWith(`finisher:${f.id}:`))).concat(FINISHERS.filter((f) => f.free));
  const see = (id) => `<button class="fin-see" data-see="${id}"><span class="fin-play">${PLAY}</span><span class="num">${T('fin.watch')}</span></button>`;
  const auto = FINISHERS.filter((f) => f.free);
  const finRow = (f) => {
    const n = save.finKo[f.id] || 0, tints = tintsOf(f.id), next = tints.find((t) => n < t.at), worn = save.finTint[f.id] || 0;
    return `<div class="fin-item ${save.finisher === f.id ? 'on' : ''}" data-fin="${f.id}"><img src="${finPic(f.id)}" alt=""><div class="fin-mid"><div class="row gap8"><span class="num">${f.tr}</span>${see(f.id)}</div>
      <div class="fin-tints">${[{ at: 0 }, ...tints].map((t, i) => `<button class="${worn === i ? 'on' : ''} ${n < t.at ? 'shut' : ''}" data-tint="${f.id}:${i}" aria-label="${t.name || T('fin.plain')}"><i style="${t.color ? `--h:${hex(t.color)}` : ''}" class="${t.color ? '' : 'plain'}">${n < t.at ? ic('lock') : ''}</i></button>`).join('')}</div>
      <div class="bar"><i style="width:${next ? n / next.at * 100 : 100}%"></i></div><span class="small">${next ? T('fin.next', n, next.at, next.name) : T('fin.full', n)}</span></div></div>`;
  };
  modal(`<div class="row"><div class="h2">${T('pass.wardrobe.title')}</div><button class="iconbtn ml-auto" id="x">${ic('close')}</button></div>
    <div class="col gap10 scroll wd-all"><div class="lbl red">${T('pass.kind.finisher')}</div>
      <div class="fin-grid"><div class="fin-item auto ${finisherOf(save.finisher) ? '' : 'on'}" data-fin=""><span class="fin-three">${auto.map((f) => `<img src="${finPic(f.id)}" alt="">`).join('')}</span><div class="fin-mid"><div class="row gap8"><span class="num">${T('fin.auto')}</span>${see('')}</div><span class="small">${T('fin.auto.note')}</span></div></div>${fins.map(finRow).join('')}</div>
      ${COSMETICS.map(row).join('')}</div>`, (m, c) => {
    m.classList.add('wide', 'robe'); const all = m.querySelector('.wd-all'); all.scrollTop = at;
    const again = () => { persist(); const y = all.scrollTop; c(); wardrobe(y); };
    on('#x', 'click', () => { c(); go('pass'); }, m);
    on('[data-wd]', 'click', (e, el) => { const x = list.find((y) => y.id === el.dataset.wd), off = has(x.kind, x.n, x.season); W[x.kind] = off ? -1 : x.n; if (x.kind === 'outfit') W.season = off ? 0 : x.season; passTry = -1; again(); }, m);
    on('[data-see]', 'click', (e, el) => { e.stopPropagation(); watchFinisher(el.dataset.see || auto[autoTurn++ % auto.length].id); }, m);
    on('[data-tint]', 'click', (e, el) => { e.stopPropagation(); const [id, i] = el.dataset.tint.split(':'), need = +i ? MASTERY[i - 1] : 0; if ((save.finKo[id] || 0) < need) { toast(T('fin.shut', need, tintsOf(id)[i - 1].name)); return; } save.finTint[id] = +i; again(); }, m);
    on('[data-fin]', 'click', (e, el) => { save.finisher = el.dataset.fin || null; again(); }, m);
  });
}
let autoTurn = 0; // the automatic one shows its three finishers in turn
const PASS_GAP = 6;
const passBig = (t) => t % 10 === 0;
const passCardWidth = (t) => (passBig(t) ? 132 : t % 5 === 0 ? 92 : 78);
screens.pass = async () => {
  no3d(); backdrop('plain');
  const tier = passTier(), season = save.pass.season, owned = save.pass.owned, full = tier >= PASS_TIERS;
  await loadGloveArt(season);
  if (current !== 'pass') return;
  const claimable = passClaims(), sure = passCards(), prize = rewardAt(FINISHER_TIER, 'paid', season).finisher;
  const day = today(), loopOn = owned && full, loopReady = loopOn && save.set.loopDay !== day, loopCards = nextCards(CHEST_CARDS.silver);

  // the road: left edge and middle of every tier's column
  const mid = [0]; let x = 0;
  const left = [0];
  for (let t = 1; t <= PASS_TIERS; t++) { left[t] = x; mid[t] = x + passCardWidth(t) / 2; x += passCardWidth(t) + PASS_GAP; }
  const roadWidth = x - PASS_GAP;
  const into = (save.pass.points % PASS_POINTS_PER_TIER) / PASS_POINTS_PER_TIER;
  const done = full ? roadWidth : mid[tier] + (mid[tier + 1] - mid[tier]) * into;
  const card = (kind, t) => {
    const r = rewardAt(t, kind, season), key = kind + t, paid = kind === 'paid';
    const got = save.pass.claimed[key], ok = t <= tier && (!paid || owned) && !got;
    const label = got ? T('pass.cell.claimed') : ok ? T('pass.cell.claim') : isCosmetic(r) || r.chest ? rewardName(r) : rewardAmount(r);
    return `<button class="pcard2 ${paid ? 'paid' : ''} ${passBig(t) ? 'big' : ''} ${ok ? 'ok' : ''} ${got ? 'got' : ''} ${r.finisher ? 'fin' : ''}" data-cl="${key}" style="left:${left[t]}px;width:${passCardWidth(t)}px">
      <span class="art">${rewardArt(r)}</span>${got ? '<i class="tickmark"></i>' : paid && !owned ? `<span class="plock">${ic('lock')}</span>` : ''}${r.finisher ? `<span class="pplay">${PLAY}</span>` : paid && r.chest && !got ? '<span class="pinfo">i</span>' : ''}<span class="pname">${label}</span></button>`;
  };
  const lane = (kind) => Array.from({ length: PASS_TIERS }, (_, i) => card(kind, i + 1)).join('');
  const marks = Array.from({ length: PASS_TIERS }, (_, i) => `<span class="pmark ${i + 1 === tier ? 'cur' : i + 1 < tier ? 'done' : ''}" style="left:${mid[i + 1]}px">${i + 1}</span>`).join('');

  const worn = save.set.worn.season === season ? save.set.worn.outfit : -1, shown = passTry >= 0 ? passTry : worn >= 0 ? worn : 0;
  const colors = OUTFIT_TIERS.map((t, v) => {
    const c = outfitColors(season, v);
    return `<button class="setcolor ${shown === v ? 'on' : ''}" data-sw="${v}" style="--c:${hex(c.main)};--t:${hex(c.trim)}"><i></i></button>`;
  }).join('');
  const note = passTry >= 0 ? T('pass.set.try', OUTFIT_TIERS[passTry]) : worn >= 0 ? T('pass.glove.owned') : T('pass.set.tap');
  const actions = [];
  if (!owned) actions.push(`<button class="btn center" id="buy"><span class="num">${T('pass.buy.premium')}</span><span class="num bar2"></span><span class="num">4,99 $</span></button><div class="small">${T('pass.premium.note')}</div>`);
  if (claimable.length) actions.push(`<button class="btn center goldbtn" id="all"><span class="num">${T('pass.claim_all', claimable.length)}</span></button>`);
  if (loopOn) actions.push(`<button class="btn center ${loopReady ? 'goldbtn' : 'dis'}" id="loop"><span class="num">${loopReady ? T('pass.loop.ready') : T('pass.loop.done')}</span></button>${loopReady ? `<div class="small loopsay">${loopCards.map(cardName).join(', ')}</div>` : ''}`);
  if (owned && !actions.length) actions.push(`<div class="lbl gold">${T('pass.buy.owned')}</div>`);
  mount(`<div class="passhero">
      <div class="glow"></div>
      <button class="heroglove" id="glove" data-sw="${(shown + 1) % 3}"><img src="${gloveArt[shown]}" alt=""></button>
      ${prize ? `<button class="passfin pressable" id="fin"><img src="${finPic(prize)}" alt=""><span class="pplay">${PLAY}</span><span class="pf-say"><span class="lbl">${T('pass.kind.finisher')}</span><span class="num">${finisherOf(prize).tr}</span></span></button>` : ''}
      <div class="passinfo">
        <div class="lbl red">${T('pass.season', season)} \u00b7 ${T('pass.days_left', seasonDaysLeft())}</div>
        <div class="h1">${rewardName({ outfit: shown })}</div>
        <div class="row"><span class="lbl">${T('pass.tier', tier, PASS_TIERS)}</span><span class="small ml-auto">${full ? T('pass.points.full') : T('pass.points.short', save.pass.points % PASS_POINTS_PER_TIER, PASS_POINTS_PER_TIER)}</span></div>
        <div class="bar"><i style="width:${full ? 100 : into * 100}%"></i></div>
        <div class="row setcolors">${colors}<span class="small">${note}</span></div>
      </div>
      <div class="passactions ${actions.length > 1 ? 'two' : ''}">${actions.join('')}</div>
    </div>
    ${header(T('pass.screen.title'), wallet())}<button class="chip pressable passrobe" id="robe">${ic('robe')}<span class="lbl">${T('pass.wardrobe')}</span></button>
    <div class="passroad">
      <div class="lanetag">${T('pass.lane.free')}</div><div class="lanetag paid">${T('pass.lane.premium')}</div>
      <div class="roadscroll scrollx"><div class="road" style="width:${roadWidth + 24}px">
        <div class="lane">${lane('free')}</div>
        <div class="roadline" style="width:${roadWidth}px"><i style="width:${done}px"></i></div>${marks}
        <div class="lane paid">${lane('paid')}</div>
      </div></div>
    </div>`, 'passscreen');
  const road = $('.roadscroll');
  const firstClaim = claimable.length ? +claimable[0].slice(4) : Math.max(1, tier);
  road.scrollLeft = passScroll == null ? Math.max(0, left[firstClaim] - 90) : passScroll;
  road.addEventListener('scroll', () => { passScroll = road.scrollLeft; }, { passive: true });
  // a mouse drags the road or turns the wheel; fingers scroll it natively
  let drag = null, moved = false;
  road.addEventListener('wheel', (e) => { e.preventDefault(); road.scrollLeft += (Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY) / S.s; }, { passive: false });
  road.addEventListener('pointerdown', (e) => { moved = false; if (e.pointerType === 'mouse') drag = { x: e.clientX, s: road.scrollLeft }; });
  road.addEventListener('pointermove', (e) => { if (!drag) return; const d = e.clientX - drag.x; if (Math.abs(d) > 6) moved = true; if (moved) road.scrollLeft = drag.s - d / S.s; });
  for (const ev of ['pointerup', 'pointerleave']) road.addEventListener(ev, () => { drag = null; });

  on('#back', 'click', () => { passTry = -1; passScroll = null; back(); });
  const claim = (key) => { const r = { ...rewardAt(+key.slice(4), key.slice(0, 4), season), key }; save.pass.claimed[key] = true; give(r); return r; };
  const after = (rs) => {
    if (rs.some(isCosmetic)) passTry = -1;
    persist();
    const chests = rs.filter((r) => r.chest).map((r) => r.chest);
    if (chests.length) {
      const sum = (k) => rs.reduce((n, r) => n + (r[k] || 0), 0);
      chestShow(chests, { gold: sum('gold'), gems: sum('gems'), energy: sum('energy') }, rs.filter(isCosmetic), () => go('pass'), null, rs.filter((r) => r.chest).flatMap((r) => chestCards(r.key, r, sure)));
      return;
    }
    sfx.coin();
    const named = rs.find(isCosmetic) || rs.find((r) => r.chest), r = rs[0];
    toast(rs.length > 1 ? T('pass.got.many', rs.length) : named ? passGotText(named) : r.energy ? T('pass.got.energy', r.energy) : r.gems ? T('pass.got.gems', r.gems) : T('pass.got.gold', r.gold));
    go('pass');
  };
  on('[data-cl]', 'click', (e, el) => {
    if (moved) return;
    const key = el.dataset.cl, t = +key.slice(4);
    const r = rewardAt(t, key.slice(0, 4), season), ready = claimable.includes(key);
    if (r.finisher) { finisherCard(r.finisher, save.pass.claimed[key] ? T('pass.cell.claimed') : ready ? '' : T(owned ? 'fin.at' : 'fin.at.paid', t), ready ? () => after([claim(key)]) : null); return; }
    if (ready) { after([claim(key)]); return; }
    if (r.chest && sure[t] && !save.pass.claimed[key]) { chestInside(r, sure[t], T(owned ? 'fin.at' : 'fin.at.paid', t)); return; }
    // any other card says what it is
    const parts = [T('pass.tier', t, PASS_TIERS), rewardKind(r), isCosmetic(r) || r.chest ? rewardName(r) : rewardAmount(r) + (r.gold ? ' ' + T('pass.unit.gold') : ''),
      save.pass.claimed[key] ? T('pass.cell.claimed') : key.startsWith('paid') && !owned ? T('pass.cell.locked') : ''];
    toast(parts.filter(Boolean).join(' \u00b7 '));
  });
  on('#all', 'click', () => after(claimable.map(claim)));
  on('#buy', 'click', () => { save.pass.owned = true; persist(); toast(T('pass.bought')); go('pass'); });
  on('#robe', 'click', () => wardrobe());
  on('#fin', 'click', () => { const key = 'paid' + FINISHER_TIER, ready = claimable.includes(key); finisherCard(prize, save.pass.claimed[key] ? T('pass.cell.claimed') : ready ? '' : T(owned ? 'fin.at' : 'fin.at.paid', FINISHER_TIER), ready ? () => after([claim(key)]) : null); });
  on('#loop', 'click', () => {
    if (!loopReady) return;
    save.set.loopDay = day; const g = { gold: 450, gems: 10 }; give(g);
    chestShow(['silver'], g, [], () => go('pass'), null, loopCards.map(addCard));
  });
  on('[data-sw]', 'click', (e, el) => {
    const v = +el.dataset.sw;
    if (save.set.owned.includes(piece('outfit', v, season))) { save.set.worn.outfit = v; save.set.worn.season = season; passTry = -1; persist(); } else passTry = v;
    go('pass');
  });
};

// ---------- gear ----------
// Mirrors the Unity gear screen: the picked item large on a stage in its rarity colour, its level and stats with the
// next level's gain beside it, and a shelf of four items to pick from.
const gearSel = {};
const gearCost = (lv) => 120 * lv;
const gearIsOpen = (tab, it) => tab === 'skill' || (it.unlock || 1) <= 1 || save.maxLevel > it.unlock || (it.id === 'machine_gun' && save.owned.machine_gun);
const gearOn = (tab) => (tab === 'weapon' ? save.weapon : tab === 'glove' ? save.glove : save.skill);
const dec = (v) => v.toFixed(1).replace('.', ',');
// The skill numbers of the game (SkillLevels, SkillTuning): seconds that grow with the level, or the ammo box bonus.
const SKILL_STAT = { rage: 'gear.skill.duration', wall: 'gear.skill.duration', roar: 'gear.skill.stun', magazine: 'gear.stat.ammo' };
function gearStats(tab, it, lv) {
  const maxed = lv >= GEAR_MAX_LEVEL, grow = gearGrow, top = (list, f) => Math.max(...list.map(f));
  const same = (label, text, share) => ({ label, now: text, a: share, b: share });
  if (tab === 'weapon') {
    const hi = top(WEAPONS, (w) => w.dmg) * grow(GEAR_MAX_LEVEL), rate = (w) => 1 / w.rate;
    return [
      { label: 'gear.damage.weapon', now: dec(it.dmg * grow(lv)), next: maxed ? '' : dec(it.dmg * grow(lv + 1)), a: it.dmg * grow(lv) / hi, b: it.dmg * grow(lv + 1) / hi },
      same('gear.stat.rate', T('gear.stat.per_second', dec(rate(it))), rate(it) / top(WEAPONS, rate)),
      same('gear.stat.ammo', it.ammo, it.ammo / top(WEAPONS, (w) => w.ammo)),
    ];
  }
  if (tab === 'glove') {
    const hi = top(GLOVES, (g) => g.dmg) * grow(GEAR_MAX_LEVEL), pct = (v) => '%' + Math.round(v * 100);
    return [
      { label: 'gear.damage.fist', now: pct(it.dmg * grow(lv)), next: maxed ? '' : pct(it.dmg * grow(lv + 1)), a: it.dmg * grow(lv) / hi, b: it.dmg * grow(lv + 1) / hi },
      same('gear.stat.speed', pct(it.speed), it.speed / top(GLOVES, (g) => g.speed)),
      same('gear.stat.range', pct(it.reach), it.reach / top(GLOVES, (g) => g.reach)),
    ];
  }
  const label = SKILL_STAT[it.id], base = it.secs, text = (l) => (base ? T('gear.stat.seconds', dec(base * grow(l))) : '%' + Math.round(grow(l) * 100));
  return [{ label, now: text(lv), next: maxed ? '' : text(lv + 1), a: grow(lv) / grow(GEAR_MAX_LEVEL), b: grow(lv + 1) / grow(GEAR_MAX_LEVEL) }];
}
screens.gear = ({ tab = 'weapon', up = false } = {}) => {
  no3d(); backdrop('plain');
  const list = tab === 'weapon' ? WEAPONS : tab === 'glove' ? GLOVES : SKILLS;
  const it = list.find((x) => x.id === (gearSel[tab] || gearOn(tab))) || list[0];
  const name = (x) => (tab === 'skill' ? T('card.skill.' + x.id + '.name') : T(`loadout.${tab}.${x.id}.${tab === 'glove' ? 'full_name' : 'name'}`));
  const lv = gearLv(it.id), open = gearIsOpen(tab, it), worn = gearOn(tab) === it.id, maxed = lv >= GEAR_MAX_LEVEL, cost = gearCost(lv);
  const desc = !open ? T('gear.unlock.after', it.unlock) : tab === 'skill' ? T('card.skill.' + it.id + '.desc') : T(`loadout.${tab}.${it.id}.role`);
  // every item of the prototype is common; the colours of the other rarities are the game's
  const rarity = tab === 'skill' ? '' : `<span class="tagchip rar">${T('gear.rarity.common')}</span>`;
  const stat = (s) => `<div class="gstat"><div class="row"><span class="small">${T(s.label)}</span><span class="num ml-auto">${s.now}${s.next && open ? ` <em>\u2192</em> <b>${s.next}</b>` : ''}</span></div>
    <div class="bar"><i style="width:${s.a * 100}%"></i>${s.next && open ? `<b style="left:${s.a * 100}%;width:${(s.b - s.a) * 100}%"></b>` : ''}</div></div>`;
  const shelf = list.map((x) => {
    const o = gearIsOpen(tab, x), e = gearOn(tab) === x.id;
    return `<button class="shelfcard ${x === it ? 'on' : ''} ${o ? '' : 'locked'}" data-it="${x.id}"><img src="./img/gear/${x.icon}.png" alt="">
      ${e ? `<span class="tagchip eq">${T('gear.tag.equipped')}</span>` : ''}${o ? '' : `<span class="plock">${ic('lock')}</span>`}
      <span class="num">${name(x)}</span><span class="small">${o ? T('gear.level.short', gearLv(x.id)) : T('gear.unlock.short', x.unlock)}</span></button>`;
  }).join('');
  mount(`${header(T('gear.title'), wallet())}
    <div class="geartabs">${['weapon', 'glove', 'skill'].map((t) => `<button class="${t === tab ? 'on' : ''}" data-tab="${t}"><span class="lbl">${T('gear.tab.' + t)}</span></button>`).join('')}</div>
    <div class="gearstage ${tab === 'skill' ? 'skill' : ''}">
      <img class="${tab === 'weapon' ? 'wide' : ''} ${open ? '' : 'dark'} ${up ? 'bump' : ''}" src="./img/gear/${it.icon}.png" alt="">
      <div class="gtags">${rarity}${worn ? `<span class="tagchip eq">${T('gear.tag.equipped')}</span>` : ''}</div>
      <div class="gname"><div class="h1">${name(it)}</div><div class="small">${desc}</div></div>
      ${open && !worn ? `<button class="btn ghost center equip" id="equip"><span class="num">${T('proto.equip')}</span></button>` : ''}
    </div>
    <div class="gearpanel ${tab === 'skill' ? 'skill' : ''}">
      <div class="row gap8"><span class="num">${T('gear.level', lv, GEAR_MAX_LEVEL)}</span><div class="bar lv grow"><i style="width:${lv / GEAR_MAX_LEVEL * 100}%"></i></div></div>
      <div class="gstats">${gearStats(tab, it, lv).map(stat).join('')}</div>
      ${!open ? `<button class="btn center dis">${ic('lock')}<span class="num">${T('gear.button.locked')}</span></button>`
    : maxed ? `<button class="btn center dis"><span class="num">${T('gear.button.max')}</span></button>`
      : `<button class="btn center ${save.gold < cost ? 'poor' : ''}" id="up"><span class="num">${T('gear.button.upgrade.short')}</span><span class="row gap6">${ic('coin')}<span class="num">${fmt(cost)}</span></span></button>`}
    </div>
    <div class="gearshelf">${shelf}</div>`, 'gearscreen');
  on('#back', 'click', () => { for (const k of Object.keys(gearSel)) delete gearSel[k]; back(); });
  on('[data-tab]', 'click', (e, el) => go('gear', { tab: el.dataset.tab }));
  on('[data-it]', 'click', (e, el) => { gearSel[tab] = el.dataset.it; go('gear', { tab }); });
  on('#equip', 'click', () => { if (tab === 'weapon') save.weapon = it.id; else if (tab === 'glove') save.glove = it.id; else save.skill = it.id; persist(); go('gear', { tab }); });
  on('#up', 'click', () => {
    if (save.gold < cost) { toast(T('gear.need_gold', fmt(cost - save.gold))); return; }
    save.gold -= cost; save.gearLv[it.id] = lv + 1; persist(); sfx.coin(); go('gear', { tab, up: true });
  });
};

// ---------- album ----------
const cardArt = (k) => `./img/album/${k.slice(0, 2)}.webp`;
const stars = (lv) => (lv ? `<span class="cardstars">${'\u2605'.repeat(lv)}</span>` : '');
// One card face; lv is its frame.
const cardFace = (i, lv, extra = '', attr = '', cls = '') => { const k = ALBUM_KEYS[i], have = save.album[k]; return `<button class="acard ${ALBUM_TIER(i)} ${lv ? 'lv' + lv : ''} ${have ? '' : 'miss'} ${cls}" ${attr}><img src="${cardArt(k)}" alt="">${stars(lv)}<span class="acard-n">${have ? T('album.card.' + k + '.name') : '???'}</span>${extra}</button>`; };
screens.album = ({ tab = 0, pick = null } = {}) => {
  no3d(); backdrop('plain');
  const owned = ALBUM_KEYS.filter((k) => save.album[k]).length;
  const curLeague = Math.floor((save.maxLevel - 1) / 10);
  const base = tab * 10, all = Array.from({ length: 10 }, (_, i) => base + i), fresh = { ...save.freshCards };
  all.forEach((i) => { delete save.freshCards[ALBUM_KEYS[i]]; }); persist(); // seen now
  const payable = (i) => { const p = polish(i); return p.ready && save.gold >= p.cost; };
  let sel = pick ?? all.find(payable) ?? all.find((i) => polish(i).ready) ?? all.find((i) => save.album[ALBUM_KEYS[i]]) ?? base;
  // The picked card, large, with the back of the card and its way to the next frame under the portrait.
  const big = () => {
    const k = ALBUM_KEYS[sel], have = save.album[k], tier = ALBUM_TIER(sel), p = polish(sel);
    const step = !have ? '' : p.full ? `<div class="small gold" style="margin-top:7px">${T('album.polish.full', CARD_GOLD[tier])}</div>`
      : p.ready ? `<button class="btn ${save.gold >= p.cost ? '' : 'dis'}" id="polish"><span class="num">${T('album.polish.do')}</span><span class="row gap4 num" style="font-size:19px">${ic('coin')}${p.cost}</span></button>`
        : `<div class="copies"><span class="small" style="white-space:nowrap">${T('album.frame.' + (p.lv + 1))}</span><div class="bar"><i style="width:${(p.have / p.need) * 100}%;background:${CARD_FRAME[p.lv]}"></i></div><span class="small tab b6">${p.have}/${p.need}</span></div>`;
    return `<div class="abig ${tier} ${p.lv ? 'lv' + p.lv : ''} ${have ? '' : 'miss'}"><img src="${cardArt(k)}" alt="">${stars(p.lv)}<div class="abig-t">
      <div class="lbl" style="font-size:11px;color:var(--rar)">${T('album.rarity.' + tier)}${p.lv ? ` <span style="color:${CARD_FRAME[p.lv - 1]}">\u00b7 ${T('album.frame.' + p.lv)}</span>` : ''}</div>
      <div class="h2" style="margin-top:4px;font-size:25px;line-height:25px">${have ? T('album.card.' + k + '.name') : '???'}</div>
      <div class="small" style="margin-top:5px;color:var(--text)">${have ? T('album.card.' + k + '.story') : T('album.detail.missing')}</div>${step}</div></div>`;
  };
  const chip = (i) => { const p = polish(i), k = ALBUM_KEYS[i]; return p.ready ? '<span class="acard-p up">\u25b2</span>' : fresh[k] ? `<span class="acard-p up">${T('album.card.new')}</span>` : save.album[k] && !p.full ? `<span class="acard-p">${p.have}/${p.need}</span>` : ''; };
  const goal = setGoal(tab);
  mount(`${header(T('album.screen.title'), `<span class="row gap10"><span class="row gap4 gold">${ic('coin')}<span class="num" style="font-size:20px">${fmt(save.gold)}</span></span><span class="small">${T('album.total', owned, ALBUM_KEYS.length, T('album.title.album'))}</span></span>`)}
    <div class="abs tabs" style="left:24px;top:56px">${[0, 1, 2, 3].map((i) => {
      const n = ALBUM_KEYS.slice(i * 10, i * 10 + 10).filter((k) => save.album[k]).length, locked = i > curLeague;
      const wait = setGoal(i)?.ready || Array.from({ length: 10 }, (_, j) => i * 10 + j).some(payable);
      return `<button class="${i === tab ? 'on' : ''} ${locked ? 'lock' : ''}" data-tab="${i}" style="position:relative"><span class="lbl" style="font-size:12px">${locked ? T('album.tab.locked', T('album.tab.' + i)) : T('album.tab.count', T('album.tab.' + i), n, 10)}</span>${wait ? '<i class="rail-dot" style="top:4px;right:4px"></i>' : ''}</button>`;
    }).join('')}</div>
    <div class="abs" id="big" style="left:24px;top:100px;width:238px;bottom:14px">${big()}</div>
    <div class="agrid">${all.map((i) => cardFace(i, polish(i).lv, chip(i), `data-i="${i}"`, i === sel ? 'sel' : '')).join('')}</div>
    <div class="agoal">${!goal ? `<span class="small gold">${T('album.reward.complete', T('album.title.set.' + tab))}</span>`
      : goal.ready ? `<button class="btn sm goldbtn" id="setgo" style="height:30px;margin:-3px 0"><span class="num">${T('album.reward.take')}</span></button>`
        : `<div class="bar" style="height:4px;width:90px"><i style="width:${goal.got * 10}%"></i></div><span class="small tab">${goal.got}/10</span>`}
      ${goal ? `<span class="small" style="white-space:nowrap">${goal.lv ? T('album.reward.frame', T('album.frame.' + goal.lv)) : T('album.reward.goal', T('album.title.set.' + tab))}</span>` : ''}</div>`);
  on('#back', 'click', back);
  on('[data-tab]', 'click', (e, el) => go('album', { tab: +el.dataset.tab }));
  const wire = () => on('#polish', 'click', () => {
    const p = polish(sel), k = ALBUM_KEYS[sel];
    if (!p.ready) return;
    if (save.gold < p.cost) { toast(T('album.polish.poor', p.cost - save.gold)); return; }
    save.gold -= p.cost; save.cardLv[k] = p.lv + 1; persist();
    polishCard(ui, { from: p.lv, to: p.lv + 1, color: CARD_FRAME[p.lv], card: (lv) => cardFace(sel, lv),
      text: { title: T('album.frame.' + (p.lv + 1)).toLocaleUpperCase('tr'), name: T('album.card.' + k + '.name'), tap: T('album.polish.tap') },
      sounds: { charge: () => sfx.charge(), done: () => { sfx.punch(3); sfx.win(); } }, done: () => go('album', { tab, pick: sel }) });
  });
  on('#setgo', 'click', () => {
    if (!goal?.ready || save.albumPaid[goal.id]) return;
    save.albumPaid[goal.id] = 1; if (!goal.lv) save.nameStyle = tab;
    const g = { gold: 1500 + Math.floor(Math.random() * 1001), gems: 30 }; give(g);
    const title = goal.lv ? null : { art: ic('star'), name: T('album.title.set.' + tab), note: T('album.reward.style'), color: '#E8B04B', rare: true };
    chestShow(['gold'], g, [], () => go('album', { tab }), { title: T('gear.chest.gold').toLocaleUpperCase('tr'), items: title ? [title] : [] }, []); // set chests hold no cards
  });
  on('[data-i]', 'click', (e, el) => {
    sel = +el.dataset.i;
    ui.querySelectorAll('.agrid .acard').forEach((c) => c.classList.toggle('sel', +c.dataset.i === sel));
    $('#big').innerHTML = big(); wire();
  });
  wire();
};

// ---------- gym ----------
// Gyms: a 3D room per gym; the fighter walks to the equipment of the chosen stat and trains there.
const GYMS = [
  { id: 'neighborhood', at: 1, cost: 1, gain: 2, pick: 1, title: 'gym.option.neighborhood' },
  { id: 'pro', at: 10, cost: 2, gain: 5, pick: 1, title: 'gym.name.pro' },
  { id: 'camp', at: 20, cost: 3, gain: 4, pick: 2, title: 'gym.option.camp' },
];
const gymOpen = (g) => g.id === 'neighborhood' || save.maxLevel > g.at;
const gymGearLv = (stat) => (save.gymGear && save.gymGear[stat]) || 0;
function gearName(gym, stat) {
  const k = drillFor(stat);
  if (k === 'weights') return T('drill.name.pushup');
  if (gym === 'neighborhood') return T('drill.name.' + k);
  return T(k === 'bag' ? 'drill.name.heavy_bag' : k === 'rope' ? 'drill.name.speed_rope' : 'drill.name.pads');
}
let gymRoom = null;
async function enterRoom(gym) {
  if (!gymRoom) gymRoom = new GymRoom();
  const glove = GLOVES.find((g) => g.id === save.glove) || GLOVES[0];
  await gymRoom.open(gym, save.model, { ...playerLook(save), gear: glove.icon, ...(passLook(save) ? { glove: passLook(save).glove, gearTint: true } : {}) });
  return gymRoom;
}
// The coach's plan: every day one stat, the weakest when the day starts, trains COACH_BONUS faster in every gym.
const COACH_BONUS = 0.2;
function coachStat() {
  const d = today();
  if (!save.coach || save.coach.day !== d) {
    const low = Math.min(...GYM_STATS.map((st) => save.stats[st])), weak = GYM_STATS.filter((st) => save.stats[st] === low);
    save.coach = { day: d, stat: weak[Math.floor(Date.parse(d) / 864e5) % weak.length] }; persist();
  }
  return save.coach.stat;
}
const tenth = (v) => Math.round(v * 10) / 10;
const pts = (v) => String(tenth(v)).replace('.', ',');
// Gain of one session before the mini game: the gym, its equipment (Pro) and the coach's plan.
const gymGain = (g, st, mult = 1) => tenth(g.gain * mult * (g.id === 'pro' ? 1 + gymGearLv(st) * GEAR_STEP : 1) * (coachStat() === st ? 1 + COACH_BONUS : 1));
// What a point does in a fight of this prototype, in percent (see fight.js).
const STAT_FX = { power: 4, stamina: 600 / TUNE.playerHp, speed: 2, agility: 1.5, accuracy: 4 };
const fxText = (st, v) => T('gym.fx.' + st + '.value', pts(STAT_FX[st] * v));
screens.gym = async ({ gym = 'neighborhood', picked = null } = {}) => {
  backdrop('none'); tickEnergy();
  const G = GYMS.find((g) => g.id === gym) || GYMS[0], open = gymOpen(G), coach = coachStat();
  // Opens with the coach's stat (and the weakest other one) picked, so there is always something to press.
  const pick = picked && picked.length === G.pick ? picked
    : [coach, ...GYM_STATS.filter((s) => s !== coach).sort((a, b) => save.stats[a] - save.stats[b])].slice(0, G.pick);
  const st = pick[pick.length - 1], gear = gym === 'pro', poor = save.energy < G.cost;
  const scale = Math.max(20, ...GYM_STATS.map((k) => save.stats[k])) * 1.15; // the bars of all stats share one scale
  const row = (s) => {
    const now = save.stats[s], next = now + gymGain(G, s);
    return `<div class="gstat"><div class="row"><span class="lbl">${T('gym.stat.' + s)}</span><span class="num ml-auto">${pts(now)}${open ? ` <em>\u2192</em> <b>${pts(next)}</b>` : ''}</span></div>
      <div class="bar"><i style="width:${Math.min(100, now / scale * 100)}%"></i>${open ? `<b style="left:${Math.min(100, now / scale * 100)}%;width:${Math.min(100, gymGain(G, s) / scale * 100)}%"></b>` : ''}</div>
      <div class="row small"><span>${T('gym.fx.' + s)}</span><span class="ml-auto">${fxText(s, now)}${open ? ` \u2192 <b class="gold">${fxText(s, next)}</b>` : ''}</span></div></div>`;
  };
  const lv = gymGearLv(st), cost = GEAR_COST[lv];
  const machine = !gear ? '' : `<div class="machine row"><div class="col"><span class="small">${T('gym.gear.level', lv, GEAR_MAX)} \u00b7 ${T('gym.fx.power.value', Math.round(lv * GEAR_STEP * 100))}</span><span class="pips">${[1, 2, 3].map((i) => `<i class="${i <= lv ? 'on' : ''}"></i>`).join('')}</span></div>
      ${lv >= GEAR_MAX ? `<span class="lbl gold ml-auto">${T('gym.gear.max')}</span>` : `<button class="chip pressable ml-auto ${open && save.gold >= cost ? '' : 'off'}" id="gup"><span class="lbl">${T('gym.gear.upgrade')}</span><span class="gold row">${ic('coin')}</span><span class="b6 tab">${fmt(cost)}</span></button>`}</div>`;
  const plan = pick.includes(coach);
  mount(`${header(T('gym.title'), wallet())}
    <div class="geartabs gymtabs">${GYMS.map((g) => `<button class="${g.id === gym ? 'on' : ''}" data-gym="${g.id}">${gymOpen(g) ? '' : ic('lock')}<span class="lbl">${T('gym.tab.' + g.id)}</span></button>`).join('')}</div>
    <div class="gymname"><div class="tagchip ${plan ? 'eq' : 'dim'}">${T('gym.coach.today', T('gym.stat.' + coach), COACH_BONUS * 100)}</div><div class="h1">${gearName(gym, st)}</div></div>
    <div class="gearpanel gym ${G.pick > 1 ? 'two' : ''}">
      <div class="gstats">${pick.map(row).join('')}</div>
      <div class="row gympw"><span class="lbl">${T('gym.next.power')}</span><span class="num ml-auto">${power()}${open ? ` <em>\u2192</em> <b>${power() + Math.round(pick.reduce((n, k) => n + gymGain(G, k), 0) * STAT_POWER)}</b>` : ''}</span></div>
      ${machine}
      ${G.pick > 1 ? `<div class="small">${T('gym.pick.two')}</div>` : gear ? '' : `<div class="small row gap6 gymnrg">${ic('bolt')}${save.energy >= save.energyMax ? T('gym.energy.full') : T('gym.energy.next', Math.max(1, Math.ceil((save.energyAt + ENERGY_MIN * 60000 - Date.now()) / 60000)))}</div>`}
      ${open ? `<div class="gymgo"><button class="btn ${poor ? 'poor' : ''}" id="train"><span class="num">${T('gym.button.train')}</span><span class="row gap4">${ic('bolt')}<span class="num">${G.cost}</span></span></button>
        <button class="btn ghost" id="auto"><span class="lbl">${T('gym.button.auto.short')}</span><span class="small">x1,0</span></button></div>`
    : `<button class="btn center dis">${ic('lock')}<span class="num" style="font-size:18px">${T('gym.option.locked', G.at)}</span></button>`}
    </div>
    <div class="gearshelf gymshelf">${GYM_STATS.map((s) => `<button class="shelfcard ${pick.includes(s) ? 'on' : ''}" data-s="${s}">${s === coach ? `<span class="tagchip eq">${T('gym.coach.tag')}</span>` : ''}
      <span class="big num">${pts(save.stats[s])}</span><span class="lbl">${T('gym.stat.' + s)}</span><span class="small">${T('gym.fx.' + s)}</span></button>`).join('')}</div>`, 'gymscreen');
  on('#back', 'click', back);
  on('[data-gym]', 'click', (e, el) => go('gym', { gym: el.dataset.gym }));
  on('[data-s]', 'click', (e, el) => {
    const s = el.dataset.s;
    // The tapped stat becomes the last pick; with two picks the older one drops out.
    go('gym', { gym, picked: [...pick.filter((x) => x !== s), s].slice(-G.pick) });
  });
  on('#gup', 'click', () => {
    if (!open) { toast(T('gym.gear.locked')); return; }
    if (save.gold < cost) { toast(T('gear.need_gold', fmt(cost - save.gold))); return; }
    save.gold -= cost; save.gymGear = { ...(save.gymGear || {}), [st]: lv + 1 }; persist(); sfx.coin();
    toast(T('gym.gear.done', gearName(gym, st), lv + 1, Math.round((lv + 1) * GEAR_STEP * 100)));
    go('gym', { gym, picked: pick });
  });
  const start = (auto) => {
    if (save.energy < G.cost) { noEnergy(); return; }
    if (save.energy >= save.energyMax) save.energyAt = Date.now();
    save.energy -= G.cost; persist();
    go('training', { gym, stats: pick, auto });
  };
  on('#train', 'click', () => start(false));
  on('#auto', 'click', () => start(true));
  const room = await enterRoom(gym);
  if (current !== 'gym') return;
  room.activate();
  room.goTo(drillFor(st), true);
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
screens.training = async ({ gym, stats, auto }) => {
  backdrop('none');
  const G = GYMS.find((g) => g.id === gym);
  const room = await enterRoom(gym);
  const secs = stats.length > 1 ? DRILL.split : DRILL.single;
  const gains = [];
  if (current !== 'training') return;
  mount(`<div class="drill" id="dr"></div><button class="chip pressable drill-exit" id="exit">${ic('back')}<span class="lbl">${T('gym.exit')}</span></button>`);
  const dr = ui.querySelector('#dr');
  let begun = false; // a drill has started: from here on the energy is spent
  let state = null;
  room.activate((dt) => { if (state) state(dt); });
  const tapHandlers = [];
  const onTap = (e) => { if (e.type === 'keydown' && e.code !== 'Space') return; e.preventDefault(); for (const h of tapHandlers) h(); };
  dr.addEventListener('pointerdown', onTap);
  window.addEventListener('keydown', onTap);
  const cleanup = () => window.removeEventListener('keydown', onTap);
  const left = () => !dr.isConnected; // the player went out; this training is over, whatever is on the screen now
  on('#exit', 'click', () => {
    state = null; cleanup(); room.stopDrill();
    if (!begun) { save.energy += G.cost; persist(); }
    go('gym', { gym, picked: stats }); toast(T(begun ? 'gym.exit.note' : 'gym.exit.back'));
  });
  for (let i = 0; i < stats.length; i++) {
    const st = stats[i], kind = drillFor(st);
    const name = gearName(gym, st);
    room.goTo(kind, false);
    dr.innerHTML = `<div class="drill-top"><div class="lbl red">${T('gym.stat.' + st)}</div><div class="h1" style="font-size:40px">${name}</div></div>`;
    while (!room.arrived) { await sleep(60); if (left()) { cleanup(); return; } }
    if (left()) return;
    let mult = DRILL.autoMult, perfects = 0;
    if (auto) {
      begun = true;
      room.startDrill(kind, true);
      dr.innerHTML = `<div class="drill-top"><div class="lbl red">${T('gym.stat.' + st)}</div><div class="h1" style="font-size:40px">${name}</div><div class="body muted">${T('gym.auto.running')}</div></div>
        <div class="drill-timer"><i id="tb" style="width:100%"></i></div>`;
      const tb = dr.querySelector('#tb');
      let t = 0; const len = 3;
      await new Promise((res) => { state = (dt) => { t += dt; tb.style.width = Math.max(0, 100 - (t / len) * 100) + '%'; if (t >= len) { state = null; res(); } }; });
    } else {
      dr.innerHTML = `<div class="drill-top"><div class="lbl red">${T('gym.stat.' + st)}</div><div class="h1" style="font-size:40px">${name}</div><div class="body">${T('drill.instruction.' + (kind === 'target' ? 'target' : kind))}</div></div>
        <div class="drill-big" id="cd">${T('drill.ready')}</div>`;
      room.startDrill(kind, false);
      await sleep(1100);
      if (left()) { cleanup(); return; }
      begun = true;
      const cd = dr.querySelector('#cd'); cd.textContent = T('drill.go'); cd.classList.add('go');
      await sleep(500);
      if (left()) return;
      const d = new Drill(kind, secs);
      dr.innerHTML = `<div class="drill-top"><div class="lbl red">${T('gym.stat.' + st)}</div><div class="h1" style="font-size:34px">${name}</div></div>
        <div class="drill-timer"><i id="tb" style="width:100%"></i></div>
        ${kind === 'bag' || kind === 'rope' ? '<div class="cue" id="cue"><i class="cue-in"></i><i class="cue-out" id="co"></i></div>' : ''}
        ${kind === 'target' ? '<div class="sweep" id="sw"><i class="z-good"></i><i class="z-perf"></i><i class="mark" id="mk"></i></div>' : ''}
        ${kind === 'weights' ? '<div class="meter" id="me"><i class="line"></i><i class="fill" id="mf"></i></div>' : ''}
        <div class="drill-q"><span class="small">x</span><span class="num tab" id="q">1,00</span></div>`;
      const tb = dr.querySelector('#tb'), q = dr.querySelector('#q');
      const cue = dr.querySelector('#cue'), co = dr.querySelector('#co'), mk = dr.querySelector('#mk'), mf = dr.querySelector('#mf');
      const pop = (g) => {
        const el = document.createElement('div'); el.className = 'drill-pop ' + g; el.textContent = T('drill.grade.' + g);
        const at = room.project(room.anchor(kind), S.W, S.H);
        el.style.left = at.x + 'px'; el.style.top = (at.y - 70) + 'px'; dr.appendChild(el); setTimeout(() => el.remove(), 700);
      };
      tapHandlers.length = 0;
      tapHandlers.push(() => {
        const g = d.tap();
        if (kind === 'weights') { sfx.swing(); return; }
        if (!g) return;
        room.strike(g); pop(g);
        if (g === 'miss') sfx.swing(); else { sfx.punch(g === 'perfect' ? 0 : 2); }
      });
      await new Promise((res) => {
        state = (dt) => {
          const missed = d.update(dt);
          if (missed && kind === 'rope') { room.strike('miss'); pop('miss'); }
          else if (missed) pop('miss');
          if (kind === 'rope') room.setRope(d.t, d.beats);
          if (kind === 'weights') { room.setWeights(d.fill); mf.style.height = (d.fill * 100) + '%'; mf.classList.toggle('ok', d.fill >= DRILL.weightsFull); }
          if (kind === 'target') mk.style.left = (50 + d.sight() * 50) + '%';
          if (cue) {
            const at = room.project(room.anchor(kind), S.W, S.H);
            cue.style.left = at.x + 'px'; cue.style.top = at.y + 'px';
            const nb = d.nextBeat();
            const lead = nb >= 0 ? d.beats[nb] - d.t : 9;
            if (nb >= 0 && lead < 0.9) { co.style.opacity = 1; const r = 1 + Math.max(0, lead) / 0.9 * 2.2; co.style.transform = `translate(-50%,-50%) scale(${r})`; co.classList.toggle('hot', Math.abs(lead) <= DRILL.good); }
            else co.style.opacity = 0;
          }
          tb.style.width = (d.left / d.dur * 100) + '%';
          q.textContent = multiplier(d.quality).toFixed(2).replace('.', ',');
          if (d.done) { state = null; res(); }
        };
      });
      tapHandlers.length = 0;
      mult = multiplier(d.quality); perfects = d.perfects;
    }
    room.stopDrill();
    const gain = gymGain(G, st, mult);
    save.stats[st] = tenth(save.stats[st] + gain); gains.push([st, gain, mult, perfects]);
    persist();
  }
  task('gym'); persist(); sfx.win();
  cleanup(); $('#exit').remove();
  const best = Math.max(...gains.map((g) => g[2]));
  const title = auto ? T('drill.result.title') : best >= 1.25 ? T('drill.result.great') : best >= 1.12 ? T('drill.result.good') : T('drill.result.warm');
  dr.innerHTML = `<div class="drill-res card acc"><div class="lbl red">${T('drill.result.title')}</div><div class="h1" style="font-size:36px;margin-top:4px">${title}</div>
    ${gains.map(([st, g, m, p]) => `<div class="row gap10" style="margin-top:10px"><span class="num" style="font-size:24px">${T('gym.result.gain', T('gym.stat.' + st), pts(g))}</span>${st === coachStat() ? `<span class="tagchip eq">${T('gym.coach.tag')}</span>` : ''}<span class="small ml-auto">${T('gym.result.mult', m.toFixed(2).replace('.', ','))}${!auto && p ? ' \u00b7 ' + T('drill.grade.perfect').replace('!', '') + ' ' + p : ''}</span></div>`).join('')}
    <div class="small" style="margin-top:14px">${T('drill.result.tap')}</div></div>`;
  room.fighter.oneShot('Mx_Victory', { from: 0, speed: 1, hold: 2.5, fade: 0.25 });
  await sleep(400);
  if (left()) return;
  dr.addEventListener('pointerdown', () => go('gym', { gym, picked: stats }), { once: true });
};

// ---------- settings ----------
screens.settings = () => {
  no3d(); backdrop('plain');
  const V = save.settings, shakes = !!navigator.vibrate, left = V.stick === 'left';
  const row = (k, val, detail, id) => `<button class="setrow" id="${id}" role="switch" aria-checked="${!!val}"><span class="grow"><span class="lbl">${T(k)}</span><span class="small">${detail}</span></span><i class="sw ${val ? 'on' : ''}"></i></button>`;
  mount(`${header(T('settings.title'))}
    <div class="abs setgrid scroll">
      ${row('settings.row.sound', V.sound, T('settings.sound.detail'), 'snd')}
      ${row('settings.row.music', V.music !== false, T('settings.music.detail'), 'mus')}
      <button class="setrow" id="stk"><span class="grow"><span class="lbl">${T('settings.row.stick')}</span><span class="small">${T(left ? 'settings.stick.left' : 'settings.stick.right')}</span></span><span class="seg"><i class="${left ? 'on' : ''}">${T('settings.toggle.left')}</i><i class="${left ? '' : 'on'}">${T('settings.toggle.right')}</i></span></button>
      ${shakes ? row('settings.row.vibration', V.vibration, T('settings.vibration.detail'), 'vib') : ''}
      <div class="wide row gap10 setmore"><button class="btn ghost sm grow center" id="char"><span class="num">${T('game.menu.character')}</span></button><button class="btn ghost sm grow center" id="cred"><span class="num">${T('settings.button.credits')}</span></button><button class="btn ghost sm grow center" id="reset"><span class="num red">${T('proto.reset')}</span></button></div>
      <div class="small wide">${TOUCH ? '' : T('proto.keyboard') + '<br>'}${T('settings.hint')} \u00b7 ${T('proto.version')}</div>
    </div>`);
  on('#back', 'click', back);
  // The switch slides where it is; the screen is not drawn again.
  const flip = (sel, fn) => on(sel, 'click', (e, el) => { const v = fn(); el.setAttribute('aria-checked', v); $('.sw', el).classList.toggle('on', v); persist(); });
  flip('#snd', () => { V.sound = !V.sound; setSound(V.sound); return V.sound; });
  flip('#mus', () => { V.music = V.music === false; setMusic(V.music); return V.music; });
  flip('#vib', () => { V.vibration = !V.vibration; if (V.vibration) navigator.vibrate(40); return V.vibration; });
  on('#stk', 'click', () => { V.stick = left ? 'right' : 'left'; persist(); go('settings'); });
  on('#char', 'click', () => go('character'));
  on('#cred', 'click', () => modal(`<div class="row"><div class="h2">${T('credits.title')}</div><button class="iconbtn ml-auto" id="x">${ic('close')}</button></div>
    <div class="col gap8 scroll" style="margin-top:10px;max-height:240px;width:520px">${['people', 'meshy', 'quaternius', 'cmu', 'fonts'].map((k) => `<div><div class="lbl red">${T('credits.' + k + '.title')}</div><div class="small" style="color:var(--text)">${T('credits.' + k + '.body')}</div></div>`).join('')}
    <div><div class="lbl red">${T('credits.sound.title')}</div><div class="small" style="color:var(--text)">${T('credits.sound.body')}</div></div><div><div class="lbl red">three.js</div><div class="small" style="color:var(--text)">three.js, MIT License</div></div></div>`, (m, c) => on('#x', 'click', c, m)));
  on('#reset', 'click', () => modal(`<div class="h2">${T('proto.reset')}</div><div class="body muted" style="margin-top:8px;max-width:420px">${T('proto.reset.confirm')}</div>
    <div class="row gap10" style="margin-top:16px"><button class="btn grow" id="y"><span class="num">${T('proto.reset.yes')}</span></button><button class="btn ghost" id="n"><span class="num">${T('character.button.cancel')}</span></button></div>`,
  (m, c) => { on('#y', 'click', () => { store.clear(); save = fresh(); persist(); c(); showKey = ''; go('prologue'); }, m); on('#n', 'click', c, m); }));
};

// ---------- profile ----------
screens.profile = async () => {
  for (const m of MODELS) loadStand(m.id).catch(() => {}); // "edit" is one tap away: every fighter's picture is here by then
  backdrop('look');
  const AT = (S.sl + 64 + S.W - S.sr - 24 - 432) / 2 / S.W; // a little right of the middle, clear of the title
  const big = $('#bigname', bg); big.style.left = AT * 100 + '%'; big.innerHTML = esc(save.nick).split(' ').map((w) => `<span>${w}</span>`).join('');
  const kos = save.punchKo + save.gunKo, punchShare = kos ? Math.round((save.punchKo / kos) * 100) : 0;
  const league = T('league.' + Math.min(LEAGUE_COUNT - 1, Math.floor((save.maxLevel - 1) / 10)));
  const need = xpNeed(), part = Math.min(1, save.xp / need), round = 2 * Math.PI * 31;
  // The body's bars share one scale, so the weakest side is seen at a glance.
  const stats = GYM_STATS.map((k) => [k, save.stats[k] || 0]), top = Math.max(20, ...stats.map((x) => x[1])), best = Math.max(...stats.map((x) => x[1]));
  const worn = [[GLOVES.find((g) => g.id === save.glove) || GLOVES[0], 'glove'], [WEAPONS.find((g) => g.id === save.weapon) || WEAPONS[0], 'weapon'], [SKILLS.find((g) => g.id === save.skill) || SKILLS[0], 'skill']];
  const recs = [[save.bestStreak || '\u2013', 'record.streak', 'flame'], [save.fastestKo ? clock(save.fastestKo) : '\u2013', 'record.fastest', 'bolt'], [save.bestCombo ? save.bestCombo + 'x' : '\u2013', 'record.combo', 'glove']];
  mount(`${header(T('profile.title'))}
    <div class="abs lk-turn pf-turn" id="turn"></div>
    <button class="abs btn pf-edit" id="edit"><span class="num">${T('profile.edit')}</span><span class="num">\u203a</span></button>
    <div class="abs pf">
      <div class="pf-head">
        <div class="pf-ring"><svg viewBox="0 0 72 72"><circle cx="36" cy="36" r="31"/><circle class="on" cx="36" cy="36" r="31" stroke-dasharray="${(round * part).toFixed(1)} ${round.toFixed(1)}"/></svg><b>${save.plevel}</b><span>${T('profile.level')}</span></div>
        <div class="grow"><div class="row gap8"><div class="h2 pf-nick">${esc(save.nick)}</div></div>
          <div class="row gap8 pf-sub"><span class="pill">${league}</span>${save.nameStyle >= 0 ? `<span class="lbl gold">${T('album.title.set.' + save.nameStyle)}</span>` : ''}<span class="small">${T('profile.next_level', need - save.xp)}</span></div></div>
        <div class="pf-count"><b>${save.wins}</b><span>${T('profile.wins')}</span></div><div class="pf-count"><b>${save.punchKo}</b><span>${T('profile.kos')}</span></div>
      </div>
      <div class="pf-recs">${recs.map(([v, k, i]) => `<div class="pf-rec ${v === '\u2013' ? 'none' : ''}">${ic(i, 'l')}<div><div class="num">${v}</div><div class="small">${T(k)}</div></div></div>`).join('')}</div>
      <div class="pf-two">
        <button class="pf-card pressable" id="gym"><div class="lbl">${T('profile.body.title')}</div>
          ${stats.map(([k, v]) => `<div class="pf-stat ${v === best && v ? 'best' : ''}"><span>${T('gym.stat.' + k)}</span><i><u style="width:${v ? Math.max(3, (v / top) * 100) : 0}%"></u></i><b>${Math.round(v)}</b></div>`).join('')}</button>
        <div class="col pf-right">
          <button class="pf-card pressable" id="gear"><div class="lbl">${T('profile.gear.title')}</div><div class="pf-worn">${worn.map(([g]) => `<span><img src="./img/gear/${g.icon}.png" alt=""></span>`).join('')}</div></button>
          <div class="pf-card"><div class="row"><span class="lbl grow">${T('profile.form.title')}</span></div>
            ${save.history.length ? `<div class="pf-form">${save.history.slice(0, 7).reverse().map((h) => `<span class="${h.won ? 'w' : ''}">${h.n}</span>`).join('')}</div>` : `<div class="small">${T('profile.recent.none')}</div>`}
            ${kos ? `<div class="pf-style"><span>${T('profile.style.punch', punchShare)}</span><i><u style="width:${punchShare}%"></u></i><span>${T('profile.style.gun', 100 - punchShare)}</span></div>` : `<div class="small">${T('profile.style.none')}</div>`}</div>
        </div>
      </div>
    </div>`);
  on('#back', 'click', back);
  on('#edit', 'click', () => go('character'));
  on('#gym', 'click', () => go('gym'));
  on('#gear', 'click', () => go('gear'));
  turnable($('#turn'));
  await showFighter('full', -1, AT);
};

// ---------- start ----------
startLoop();
go('boot');
setInterval(() => { tickEnergy(); if (current === 'lobby' && save.daily.day !== today() && !$('.modal')) go('lobby'); }, 30000);
