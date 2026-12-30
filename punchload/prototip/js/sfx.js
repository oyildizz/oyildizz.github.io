// Sounds: CC0 recordings from ./audio (sources in audio/LISANS.txt), a few tiny synthesized ones for the menus.
// iOS needs a user gesture before audio starts; the files are fetched early and decoded after that first tap.
const FILES = ['punch1', 'punch2', 'punch3', 'punch4', 'heavy', 'hurt', 'kick', 'ko', 'block', 'swing1', 'swing2', 'whoosh',
  'pistol', 'shotgun', 'sniper', 'bell', 'cheer', 'ooh', 'crowd', 'music-menu', 'music-fight'];
const LOOPS = { crowd: 14, 'music-menu': 97.216, 'music-fight': 127.887 }; // seconds; every loop file has 0.1 s to spare at both ends
let ctx = null, master = null, sounds = null, music = null, on = true, musicOn = true;
let raw = null;
const bufs = {}, beds = {};
let wanted = null; // the music that should be playing

export function fetchSounds() {
  if (!raw) raw = FILES.map((n) => [n, fetch(`./audio/${n}.mp3?v=21`).then((r) => (r.ok ? r.arrayBuffer() : null)).catch(() => null)]);
}
export function unlockAudio() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    // Everything passes a soft limiter, so many hits at once never crackle.
    const lim = ctx.createDynamicsCompressor(); lim.threshold.value = -8; lim.knee.value = 6; lim.ratio.value = 12; lim.attack.value = 0.002; lim.release.value = 0.12;
    lim.connect(ctx.destination);
    master = ctx.createGain(); master.gain.value = 0.9; master.connect(lim);
    sounds = ctx.createGain(); sounds.gain.value = on ? 1 : 0; sounds.connect(master);
    music = ctx.createGain(); music.gain.value = musicOn ? 1 : 0; music.connect(master);
    fetchSounds();
    for (const [n, p] of raw) p.then((data) => { if (data) ctx.decodeAudioData(data, (b) => { bufs[n] = b; if (n === wanted) startBed(n, music, 1); }, () => {}); });
    document.addEventListener('visibilitychange', () => { if (document.hidden) ctx.suspend(); else ctx.resume(); });
  }
  if (ctx.state !== 'running') ctx.resume();
}
export function setSound(v) { on = v; if (sounds) sounds.gain.setTargetAtTime(v ? 1 : 0, ctx.currentTime, 0.03); }
export function setMusic(v) { musicOn = v; if (music) music.gain.setTargetAtTime(v ? 1 : 0, ctx.currentTime, 0.1); }

// One recording, once. Small changes of pitch keep repeated hits from sounding like a machine.
function play(name, vol = 1, rate = 1, delay = 0) {
  if (!ctx || !on || !bufs[name]) return false;
  const s = ctx.createBufferSource(), g = ctx.createGain();
  s.buffer = bufs[name]; s.playbackRate.value = rate * (0.96 + Math.random() * 0.08);
  g.gain.value = vol; s.connect(g); g.connect(sounds); s.start(ctx.currentTime + delay);
  return true;
}
// A loop that keeps playing underneath (music, the hall).
function startBed(name, out, vol) {
  if (!ctx || !bufs[name] || beds[name]) return;
  const s = ctx.createBufferSource(), g = ctx.createGain();
  s.buffer = bufs[name]; s.loop = true; s.loopStart = 0.1; s.loopEnd = 0.1 + LOOPS[name];
  g.gain.value = 0; g.gain.setTargetAtTime(vol, ctx.currentTime, 0.5);
  s.connect(g); g.connect(out); s.start(ctx.currentTime, 0.1);
  beds[name] = { s, g };
}
function stopBed(name, sec = 0.5) {
  const b = beds[name]; if (!b) return;
  delete beds[name];
  b.g.gain.setTargetAtTime(0, ctx.currentTime, sec / 3); b.s.stop(ctx.currentTime + sec * 2);
}
// 'menu', 'fight' or null.
export function playMusic(kind) {
  const name = kind ? 'music-' + kind : null;
  if (name === wanted && (!name || beds[name])) return;
  wanted = name;
  for (const n of ['music-menu', 'music-fight']) if (n !== name) stopBed(n, 0.8);
  if (name) startBed(name, music, 1);
}
export const soundState = () => ({ state: ctx && ctx.state, ready: Object.keys(bufs), beds: Object.keys(beds) });

function tone(f0, f1, dur, vol, type = 'sine', delay = 0) {
  if (!ctx || !on) return;
  const o = ctx.createOscillator(); o.type = type; const g = ctx.createGain(); const t = ctx.currentTime + delay;
  o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.004); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g); g.connect(sounds); o.start(t); o.stop(t + dur + 0.02);
}
let lastPunch = 0;
export const sfx = {
  punch(i = 0) { if (i >= 3) { play('heavy', 0.9); return; } lastPunch = (lastPunch + 1 + Math.floor(Math.random() * 3)) % 4; play('punch' + (lastPunch + 1), 0.8, 1.04 - i * 0.04); },
  swing() { play(Math.random() < 0.5 ? 'swing1' : 'swing2', 0.3, 0.9); },
  whoosh() { play('whoosh', 0.5, 0.8); },
  block() { play('block', 0.6); },
  hurt() { play('hurt', 0.85, 0.95); },
  crackSoft() { play('kick', 0.7); },
  crack() { play('kick', 0.95); play('ooh', 0.35, 1, 0.12); },
  shot(gun) { if (gun === 'Shotgun') play('shotgun', 0.6); else if (gun === 'Sniper') play('sniper', 0.6); else play('pistol', gun === 'MachineGun' ? 0.4 : 0.6, gun === 'MachineGun' ? 1.12 : 1); },
  ko() { play('ko', 1, 0.95); play('ooh', 0.6, 1, 0.15); },
  bell() { for (const d of [0, 0.3, 0.6]) play('bell', 0.55, 1, d); },
  cheer() { play('cheer', 0.6); },
  buzz() { [0, 0.16].forEach((d) => tone(95, 90, 0.1, 0.18, 'square', d)); },
  page() { play('swing2', 0.25, 0.7); },
  tap() { tone(900, 700, 0.04, 0.09, 'triangle'); },
  coin() { tone(1100, 1100, 0.07, 0.08, 'square'); tone(1650, 1650, 0.12, 0.07, 'square', 0.07); },
  // The chest: a coin shower when it bursts, a rising hum before a rare reward and the chord when it lands.
  jackpot() { for (let i = 0; i < 14; i++) tone(1300 + Math.random() * 1500, 1300 + Math.random() * 900, 0.09, 0.045, 'triangle', 0.06 + i * 0.045); },
  charge() { tone(110, 640, 0.6, 0.12, 'sawtooth'); tone(220, 1280, 0.6, 0.06, 'sine'); },
  rare() { play('heavy', 0.7, 0.8); [523, 659, 784, 1046, 1318].forEach((h, i) => tone(h, h, 0.5, 0.075, 'triangle', i * 0.045)); },
  gem() { [784, 1175, 1568].forEach((h, i) => tone(h, h, 0.18, 0.09, 'triangle', i * 0.07)); },
  win() { [523, 659, 784, 1046].forEach((f, i) => tone(f, f, 0.25, 0.1, 'triangle', i * 0.1)); play('cheer', 0.55); },
  // The hall: a real crowd, quiet under the fight and louder when it gets exciting.
  crowd(level) {
    startBed('crowd', sounds, 0.0001);
    if (beds.crowd) beds.crowd.g.gain.setTargetAtTime(0.16 + level * 0.3, ctx.currentTime, 0.4);
  },
  crowdOff() { stopBed('crowd', 0.6); },
};
