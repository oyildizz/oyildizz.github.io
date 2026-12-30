// The chest opening: a chest drops in, every tap throws one reward out of it, and all of them line up at the end.
// "Skip" goes straight to that line-up. The rewards are already in the save when this starts, so closing the page
// in the middle loses nothing.
const FRAMES = 6, FRAME_MS = 60;
const sheet = (kind) => `./img/pass/open-${kind}.webp`;

function load(src) {
  return new Promise((done) => { const im = new Image(); im.onload = im.onerror = done; im.src = src; setTimeout(done, 2500); });
}

// items: [{ art, name, note, color }], text: { title, tap, next, left(n), all, skip, take }, sounds: { land, open, item, all }
export async function openChest(root, { kind, items, text, sounds, done }) {
  const el = document.createElement('div');
  el.className = `chestshow ${kind}`;
  el.innerHTML = `<div class="cs-rays"></div>
    <div class="cs-title num">${text.title}</div>
    <div class="cs-chest"><i></i><b></b></div>
    <div class="cs-item"></div>
    <div class="cs-hint lbl"></div>
    <button class="btn ghost center cs-skip"><span class="num">${text.skip}</span></button>`;
  root.appendChild(el);
  const q = (s) => el.querySelector(s), chest = q('.cs-chest'), pic = q('.cs-chest i'), slot = q('.cs-item'), hint = q('.cs-hint');
  let step = -1, busy = true, timer = 0, summed = false;
  const frame = (n) => { pic.style.backgroundPosition = `${(n % 3) * 50}% ${Math.floor(n / 3) * 100}%`; };
  const again = (node, cls) => { node.classList.remove(cls); void node.offsetWidth; node.classList.add(cls); };
  const free = (ms) => { busy = true; clearTimeout(timer); timer = setTimeout(() => { busy = false; }, ms); };
  const card = (it, big) => `<div class="cs-card ${big ? 'big' : ''}" style="--c:${it.color}"><span class="cs-art">${it.art}</span><span class="cs-text"><span class="num">${it.name}</span><span class="small">${it.note || '&nbsp;'}</span></span></div>`;

  function lid() {
    let n = 0;
    const id = setInterval(() => { n++; frame(n); if (n >= FRAMES - 1) clearInterval(id); }, FRAME_MS);
    el.classList.add('open');
    sounds.open();
  }
  function sparks() {
    const box = document.createElement('div'); box.className = 'cs-sparks';
    box.innerHTML = Array.from({ length: 14 }, (_, i) => `<i style="--a:${(-160 + i * 11 + Math.random() * 8).toFixed(0)}deg;--d:${(70 + Math.random() * 90).toFixed(0)}px;animation-delay:${(Math.random() * 0.08).toFixed(2)}s"></i>`).join('');
    chest.appendChild(box); setTimeout(() => box.remove(), 900);
  }
  function show() {
    const it = items[step], left = items.length - step - 1;
    slot.innerHTML = card(it, true); sparks(); again(chest, 'bump');
    sounds.item(it);
    hint.textContent = left ? `${text.next} \u00b7 ${text.left(left)}` : text.all;
  }
  function sum() {
    if (summed) return;
    summed = true; clearTimeout(timer); busy = true;
    if (step < 0) lid();
    el.classList.add('sum');
    slot.innerHTML = '';
    const grid = document.createElement('div'); grid.className = 'cs-all' + (items.length > 5 ? ' many' : '');
    grid.innerHTML = items.map((it) => card(it)).join('');
    [...grid.children].forEach((c, i) => { c.style.animationDelay = `${0.12 + i * 0.09}s`; });
    el.appendChild(grid);
    const take = document.createElement('button'); take.className = 'btn center cs-take'; take.innerHTML = `<span class="num">${text.take}</span>`;
    take.style.animationDelay = `${0.2 + items.length * 0.09}s`;
    el.appendChild(take);
    sounds.all();
    take.addEventListener('click', (e) => { e.stopPropagation(); el.remove(); done(); }, { once: true });
  }

  await load(sheet(kind));
  pic.style.backgroundImage = `url(${sheet(kind)})`; frame(0);
  el.classList.add('in'); setTimeout(() => sounds.land(), 330);
  hint.textContent = text.tap;
  free(520);
  q('.cs-skip').addEventListener('click', (e) => { e.stopPropagation(); sum(); });
  el.addEventListener('click', () => {
    if (busy || summed) return;
    step++;
    if (step >= items.length) { sum(); return; }
    if (step === 0) { lid(); free(620); setTimeout(() => { if (!summed) show(); }, 300); } else { show(); free(260); }
  });
}
