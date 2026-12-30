// The chest opening, full screen: the chest slams down, the player's glove punches it open in three taps, and every tap
// after that throws one reward up into the light. "Skip" goes straight to the line-up of everything, "take" closes it.
// The rewards are already in the save when this starts, so closing the page in the middle loses nothing.
import { Fx, wait, countUp } from './fx.js';

const FRAMES = 6, FRAME_MS = 45, HITS = 3;
const sheet = (kind) => `./img/pass/show-${kind}.webp`;
const GLOW = { gold: '#FFC857', silver: '#9CC4FF', bronze: '#FF9E5C' };

function load(src) {
  return new Promise((done) => { const im = new Image(); im.onload = im.onerror = done; im.src = src; setTimeout(done, 2500); });
}

// One reward as a card for the line-up. items: { art, name, note, color, rare, card, isNew, amount }
const tile = (it) => `<div class="cs-card ${it.card ? 'pic' : ''}" style="--c:${it.color}"><span class="cs-art">${it.art}</span><span class="cs-text"><span class="num">${it.name}</span><span class="small">${it.note || '&nbsp;'}</span></span></div>`;

// text: { title, tap, next, left(n), all, skip, take, fresh }, sounds: { land, hit(n), open, item(it), charge, all }
export async function openChest(root, { kind, items, text, sounds, done }) {
  const el = document.createElement('div');
  el.className = `chestshow ${kind}`; el.style.setProperty('--glow', GLOW[kind]); el.style.setProperty('--c', GLOW[kind]);
  el.innerHTML = `<div class="cs-world"><div class="cs-rays"></div><div class="cs-beam"></div><div class="cs-floor"></div>
    <div class="cs-chest"><i></i><b></b></div><canvas class="cs-fx"></canvas>
    <img class="cs-glove" src="./img/pass/punch.webp" alt=""><div class="cs-item"></div></div>
    <div class="cs-title num">${text.title}</div><div class="cs-hits">${'<i></i>'.repeat(HITS)}</div>
    <div class="cs-tray"></div><div class="cs-hint lbl"></div><div class="cs-flash"></div>
    <button class="btn ghost center cs-skip"><span class="num">${text.skip}</span></button>`;
  root.appendChild(el);
  const q = (s) => el.querySelector(s), world = q('.cs-world'), chest = q('.cs-chest'), pic = q('.cs-chest i'), slot = q('.cs-item'), hint = q('.cs-hint'), glove = q('.cs-glove');
  const fx = new Fx(q('.cs-fx')), W = () => el.clientWidth, H = () => el.clientHeight;
  let hits = 0, step = -1, busy = true, summed = false, last = null, stopCount = null;
  const frame = (n) => { pic.style.backgroundPosition = `${(n % 3) * 50}% ${Math.floor(n / 3) * 100}%`; };
  const flash = (a, ms) => q('.cs-flash').animate([{ opacity: a }, { opacity: 0 }], { duration: ms, easing: 'ease-out' });
  const shake = (px, ms = 260) => world.animate(Array.from({ length: 9 }, (_, i) => ({ transform: `translate(${((i % 2 ? 1 : -1) * px * (1 - i / 8)).toFixed(1)}px,${((i % 3 - 1) * px * 0.7 * (1 - i / 8)).toFixed(1)}px)` })), { duration: ms });
  const mouth = () => [W() / 2, H() - 92];

  async function drop() {
    el.classList.add('in');
    chest.animate([{ transform: 'translateY(-430px) rotate(-9deg)', easing: 'cubic-bezier(.6,0,1,.8)' }, { transform: 'none', offset: 0.55 }, { transform: 'scale(1.12,.86)', offset: 0.66 }, { transform: 'translateY(-14px) scale(.96,1.05)', offset: 0.82 }, { transform: 'none' }], { duration: 640 });
    await wait(350); if (summed) return;
    sounds.land(); shake(9, 320); fx.dust(W() / 2, H() * 0.86, 26); fx.ring(W() / 2, H() * 0.86, 210, GLOW[kind], 0.28);
    await wait(200); hint.textContent = text.tap; el.classList.add('ready'); busy = false;
  }
  // One punch: the glove flies in from the corner; the light behind the lid grows with every hit.
  async function hit() {
    busy = true; hits++;
    const n = hits, x = W() / 2 + (n % 2 ? 10 : -14), y = H() * 0.6, side = n % 2 ? 1 : -1;
    glove.animate([{ transform: `translate(${side * 330}px,230px) scale(${side * 1.5},1.5)`, opacity: 1, easing: 'cubic-bezier(.5,0,.9,.6)' }, { transform: `translate(${side * 4}px,10px) scale(${side * 0.92},.92)`, opacity: 1, offset: 0.34 }, { transform: `translate(${side * 18}px,20px) scale(${side * 0.95},.95)`, opacity: 1, offset: 0.5 }, { transform: `translate(${side * 340}px,240px) scale(${side * 1.4},1.4)`, opacity: 1 }], { duration: 340 });
    await wait(115); if (summed) return;
    sounds.hit(n); q(`.cs-hits i:nth-child(${n})`).classList.add('on');
    el.style.setProperty('--leak', n / HITS);
    fx.burst(x, y, 16 + n * 8, GLOW[kind], 190 + n * 60); fx.ring(x, y, 70 + n * 24, '#ffffff', 0.5);
    shake(4 + n * 4, 240); flash(0.12 + n * 0.08, 160);
    chest.animate([{ transform: 'none' }, { transform: `translate(${-side * (8 + n * 4)}px,5px) rotate(${-side * (3 + n * 1.6)}deg) scale(1.07,.9)` }, { transform: `translateY(${-8 - n * 5}px) rotate(${side * 2}deg) scale(.97,1.05)` }, { transform: 'none' }], { duration: 300 });
    if (n < HITS) { hint.textContent = text.tap; await wait(150); busy = false; return; }
    await wait(130); if (summed) return;
    burst(); await wait(620); if (!summed) next();
  }
  function burst() {
    let n = 0;
    const id = setInterval(() => { n++; frame(n); if (n >= FRAMES - 1) clearInterval(id); }, FRAME_MS);
    el.classList.add('open'); sounds.open(); flash(0.95, 520); shake(14, 480);
    const [x, y] = [W() / 2, H() * 0.56];
    fx.ring(x, y, 420, GLOW[kind], 1); fx.coins(x, y, kind === 'gold' ? 46 : kind === 'silver' ? 34 : 24); fx.burst(x, y, 50, GLOW[kind], 460); fx.embers(GLOW[kind]);
  }
  function stow() {
    if (!last) return;
    const mini = document.createElement('span'); mini.style.setProperty('--c', last.color); mini.className = last.card ? 'pic' : ''; mini.innerHTML = last.art;
    q('.cs-tray').appendChild(mini);
  }
  // The next reward rises out of the chest. A rare one makes the light change colour and holds its breath first.
  async function next() {
    busy = true; stow(); stopCount?.();
    step++;
    const it = items[step], left = items.length - step - 1, old = slot.firstElementChild;
    last = it;
    if (old) { old.animate([{ transform: 'none', opacity: 1 }, { transform: 'translate(-300px,120px) scale(.12)', opacity: 0.2 }], { duration: 200, easing: 'ease-in', fill: 'forwards' }); await wait(130); if (summed) return; }
    slot.innerHTML = ''; hint.textContent = '';
    el.style.setProperty('--c', it.color);
    const [x, y] = mouth();
    if (it.rare) {
      el.classList.add('hold'); sounds.charge(); fx.gather(x, y - 90, it.color, 0.55); shake(3, 560);
      await wait(560); el.classList.remove('hold'); if (summed) return;
      flash(0.8, 420); shake(10, 320);
    }
    chest.animate([{ transform: 'none' }, { transform: 'scale(1.06,.9)' }, { transform: 'translateY(-10px) scale(.97,1.05)' }, { transform: 'none' }], { duration: 300 });
    const box = document.createElement('div'); box.className = `cs-big ${it.card ? 'pic' : ''} ${it.rare ? 'rare' : ''}`; box.style.setProperty('--c', it.color);
    box.innerHTML = `<div class="cs-obj">${it.card ? `<div class="cs-flip"><span class="cs-front">${it.art}</span><span class="cs-back">P</span></div>` : it.art}${it.isNew ? `<em class="num">${text.fresh}</em>` : ''}</div><div class="cs-name num">${it.name}</div><div class="cs-note">${it.note || ''}</div>`;
    slot.appendChild(box);
    const obj = box.querySelector('.cs-obj');
    obj.animate([{ transform: 'translateY(190px) scale(.12)', easing: 'cubic-bezier(.2,.7,.3,1)' }, { transform: 'translateY(-26px) scale(1.14)', offset: 0.55 }, { transform: 'translateY(5px) scale(.97)', offset: 0.78 }, { transform: 'none' }], { duration: 560 });
    if (it.card) box.querySelector('.cs-flip').animate([{ transform: 'rotateY(900deg)' }, { transform: 'rotateY(0deg)' }], { duration: 780, easing: 'cubic-bezier(.2,.7,.25,1)' });
    fx.burst(x, y, it.rare ? 40 : 22, it.color, it.rare ? 420 : 300, true);
    sounds.item(it);
    setTimeout(() => {
      if (summed || last !== it) return;
      fx.ring(W() / 2, 122, it.rare ? 260 : 150, it.color, it.rare ? 0.9 : 0.5);
      if (it.rare) fx.confetti(W() / 2, 120, it.color, 46); else if (it.color === '#E8B04B') fx.coins(x, y, 10);
    }, 300);
    if (it.amount) stopCount = countUp(box.querySelector('.cs-name'), it.amount, 620);
    await wait(it.rare ? 620 : 330); if (summed) return;
    hint.textContent = left ? `${text.next} \u00b7 ${text.left(left)}` : text.all;
    busy = false;
  }
  function sum() {
    if (summed) return;
    summed = true; stopCount?.();
    if (hits < HITS || !el.classList.contains('open')) { burst(); hits = HITS; }
    frame(FRAMES - 1);
    el.classList.remove('hold'); el.classList.add('sum'); el.style.setProperty('--c', GLOW[kind]);
    slot.innerHTML = '';
    const grid = document.createElement('div'); grid.className = 'cs-all' + (items.length > 5 ? ' many' : '');
    grid.innerHTML = items.map(tile).join('');
    el.appendChild(grid);
    // Everything shoots out of the chest and lands in its place, one after the other.
    const [mx, my] = mouth(), at = el.getBoundingClientRect(), k = at.width / W() || 1;
    [...grid.children].forEach((c, i) => {
      const r = c.getBoundingClientRect(), dx = mx - ((r.left + r.width / 2 - at.left) / k), dy = my - ((r.top + r.height / 2 - at.top) / k), delay = 160 + i * 95;
      c.animate([{ transform: `translate(${dx}px,${dy}px) scale(.08) rotate(${i % 2 ? 50 : -50}deg)`, opacity: 0 }, { opacity: 1, offset: 0.2 }, { transform: `translate(${dx * 0.06}px,${dy * 0.06 - 14}px) scale(1.16) rotate(${i % 2 ? -4 : 4}deg)`, offset: 0.7 }, { transform: 'none', opacity: 1 }], { duration: 460, delay, fill: 'backwards', easing: 'ease-out' });
      setTimeout(() => { if (!el.isConnected) return; fx.burst(mx - dx, my - dy, items[i].rare ? 18 : 8, items[i].color, 190); if (i < 8) sounds.item({}); }, delay + 330);
    });
    const take = document.createElement('button'); take.className = 'btn center cs-take'; take.innerHTML = `<span class="num">${text.take}</span>`;
    take.style.animationDelay = `${0.35 + items.length * 0.095}s`;
    el.appendChild(take);
    setTimeout(() => { if (el.isConnected) { sounds.all(); fx.confetti(W() * 0.2, H(), '#E1252B', 40, true); fx.confetti(W() * 0.8, H(), GLOW[kind], 40, true); } }, 420 + items.length * 95);
    take.addEventListener('click', (e) => { e.stopPropagation(); fx.stop(); el.remove(); done(); }, { once: true });
  }

  await Promise.all([load(sheet(kind)), load('./img/pass/punch.webp')]);
  pic.style.backgroundImage = `url(${sheet(kind)})`; frame(0);
  q('.cs-skip').addEventListener('click', (e) => { e.stopPropagation(); sum(); });
  el.addEventListener('click', () => {
    if (busy || summed) return;
    if (hits < HITS) { hit(); return; }
    if (step + 1 >= items.length) { stow(); sum(); return; }
    next();
  });
  drop();
}

// A fighter card gets its next frame: it lifts off, spins faster and faster and lands polished.
// card(level): html of the card face; text: { title, name, tap }, sounds: { charge, done }
export function polishCard(root, { card, from, to, color, text, sounds, done }) {
  const el = document.createElement('div');
  el.className = 'chestshow polish open'; el.style.setProperty('--glow', color); el.style.setProperty('--c', color);
  el.innerHTML = `<div class="cs-world"><div class="cs-rays"></div><div class="cs-beam"></div><canvas class="cs-fx"></canvas><div class="ps-card">${card(from)}</div></div>
    <div class="ps-text"><div class="num">${text.title}</div><div class="body">${text.name}</div></div><div class="cs-hint lbl"></div><div class="cs-flash"></div>`;
  root.appendChild(el);
  const q = (s) => el.querySelector(s), box = q('.ps-card'), fx = new Fx(q('.cs-fx')), cx = el.clientWidth / 2, cy = 160;
  let over = false;
  el.classList.add('hold'); sounds.charge(); fx.gather(cx, cy, color, 0.9);
  box.animate([{ transform: 'scale(.6)', opacity: 0 }, { transform: 'scale(1)', opacity: 1, offset: 0.2 }, { transform: 'rotateY(0deg) scale(1)', offset: 0.3, easing: 'cubic-bezier(.6,0,1,.6)' }, { transform: 'rotateY(1440deg) scale(1.12)' }], { duration: 1050 });
  setTimeout(() => {
    box.innerHTML = card(to); el.classList.remove('hold'); el.classList.add('done');
    q('.cs-flash').animate([{ opacity: 1 }, { opacity: 0 }], { duration: 560 });
    box.animate([{ transform: 'scale(1.4)' }, { transform: 'scale(.95)', offset: 0.6 }, { transform: 'none' }], { duration: 380 });
    fx.ring(cx, cy, 330, color, 1); fx.burst(cx, cy, 60, color, 460); fx.confetti(cx, cy, color, 60); fx.embers(color); sounds.done();
    setTimeout(() => { over = true; q('.cs-hint').textContent = text.tap; }, 500);
  }, 1050);
  el.addEventListener('click', () => { if (!over) return; over = false; fx.stop(); el.remove(); done(); });
}
