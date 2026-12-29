// Small synthesized sound set (no audio files). iOS needs a user gesture before audio starts.
let ctx = null, master = null, on = true, crowdNode = null, crowdGain = null;
export function unlockAudio() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC(); master = ctx.createGain(); master.gain.value = 0.6; master.connect(ctx.destination);
  }
  if (ctx.state === 'suspended') ctx.resume();
}
export function setSound(v) { on = v; if (master) master.gain.value = v ? 0.6 : 0; }
function noiseBuf(sec) {
  const b = ctx.createBuffer(1, Math.floor(ctx.sampleRate * sec), ctx.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return b;
}
function noise(dur, freq, q, vol, type = 'bandpass') {
  if (!ctx || !on) return;
  const s = ctx.createBufferSource(); s.buffer = noiseBuf(dur);
  const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
  const g = ctx.createGain(); const t = ctx.currentTime;
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  s.connect(f); f.connect(g); g.connect(master); s.start(t); s.stop(t + dur);
}
function tone(f0, f1, dur, vol, type = 'sine', delay = 0) {
  if (!ctx || !on) return;
  const o = ctx.createOscillator(); o.type = type; const g = ctx.createGain(); const t = ctx.currentTime + delay;
  o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.02);
}
export const sfx = {
  punch(i = 0) { tone(150 - i * 15, 45, 0.12, 0.7, 'sine'); noise(0.07, 1800 - i * 200, 0.8, 0.5); },
  swing() { noise(0.12, 2400, 1.2, 0.12, 'highpass'); },
  whoosh() { noise(0.2, 900, 0.7, 0.25); },
  block() { tone(420, 300, 0.06, 0.25, 'square'); noise(0.05, 3000, 1, 0.2); },
  hurt() { tone(110, 40, 0.18, 0.7, 'sine'); tone(62, 30, 0.3, 0.9, 'triangle'); noise(0.14, 500, 0.6, 0.55); },
  crack() { noise(0.15, 1200, 0.5, 0.7); tone(220, 60, 0.15, 0.4, 'triangle'); },
  shot() { noise(0.09, 1400, 0.4, 0.5); tone(90, 40, 0.08, 0.5, 'square'); },
  ko() { tone(90, 30, 0.6, 0.9, 'sine'); noise(0.4, 500, 0.5, 0.5, 'lowpass'); },
  bell() { [0, 0.28, 0.56].forEach((d) => { tone(1320, 1300, 0.5, 0.18, 'triangle', d); tone(2640, 2600, 0.3, 0.06, 'sine', d); }); },
  buzz() { [0, 0.16].forEach((d) => tone(95, 90, 0.1, 0.3, 'square', d)); },
  page() { noise(0.22, 2600, 0.6, 0.16, 'highpass'); },
  tap() { tone(900, 700, 0.04, 0.12, 'triangle'); },
  coin() { tone(1100, 1100, 0.07, 0.15, 'square'); tone(1650, 1650, 0.12, 0.12, 'square', 0.07); },
  win() { [523, 659, 784, 1046].forEach((f, i) => tone(f, f, 0.25, 0.15, 'triangle', i * 0.1)); },
  crowd(level) {
    if (!ctx || !on) return;
    if (!crowdNode) {
      crowdNode = ctx.createBufferSource(); crowdNode.buffer = noiseBuf(2); crowdNode.loop = true;
      const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 650; f.Q.value = 0.4;
      crowdGain = ctx.createGain(); crowdGain.gain.value = 0;
      crowdNode.connect(f); f.connect(crowdGain); crowdGain.connect(master); crowdNode.start();
    }
    crowdGain.gain.setTargetAtTime(0.05 + level * 0.12, ctx.currentTime, 0.4);
  },
  crowdOff() { if (crowdGain) crowdGain.gain.setTargetAtTime(0, ctx.currentTime, 0.3); },
};
