// The size of the picture. A phone held upright shows the game lying on its side (turned a quarter to the right),
// so the player only has to tilt the phone. Everything that asks for the window's size asks here.
const upright = window.matchMedia('(orientation:portrait)');
let turned = false;
// An open keyboard makes the window low or narrow; the picture must not turn while someone is typing.
export function isTurned() {
  const a = document.activeElement;
  if (!(a && a.tagName === 'INPUT')) turned = upright.matches && navigator.maxTouchPoints > 0;
  return turned;
}
export const turn = (across) => (isTurned() ? `translate(${across}px,0) rotate(90deg) ` : '');
export const viewW = () => (isTurned() ? window.innerHeight : window.innerWidth);
export const viewH = () => (isTurned() ? window.innerWidth : window.innerHeight);
export const aspect = () => viewW() / viewH();
// A pointer's place along the picture's own axes, in screen pixels.
export function pointer(e) {
  const v = window.visualViewport, ox = v ? v.offsetLeft : 0, oy = v ? v.offsetTop : 0;
  const x = e.clientX - ox, y = e.clientY - oy;
  return isTurned() ? [y, (v ? v.width : window.innerWidth) - x] : [x, y];
}

// Browsers do not agree on how a finger scrolls a list that lies on its side, so while turned the lists are moved here,
// with a short glide after the finger lifts.
let hold = null;
document.addEventListener('touchstart', (e) => {
  hold = null;
  const el = isTurned() && e.touches.length === 1 && e.target.closest && e.target.closest('.scroll,.scrollx');
  if (!el) return;
  const [x, y] = pointer(e.touches[0]);
  hold = { el, x, y, vx: 0, vy: 0, far: 0, k: el.getBoundingClientRect().width / el.offsetHeight || 1 };
}, { passive: true });
document.addEventListener('touchmove', (e) => {
  if (!hold) return;
  const [x, y] = pointer(e.touches[0]), dx = (hold.x - x) / hold.k, dy = (hold.y - y) / hold.k;
  hold.x = x; hold.y = y; hold.far += Math.abs(dx) + Math.abs(dy);
  if (hold.far < 6) return;
  e.preventDefault();
  hold.vx = dx; hold.vy = dy; hold.el.scrollLeft += dx; hold.el.scrollTop += dy;
}, { passive: false });
document.addEventListener('touchend', () => {
  const h = hold; hold = null;
  if (!h || h.far < 6) return;
  const glide = () => {
    if (hold || !h.el.isConnected || Math.abs(h.vx) + Math.abs(h.vy) < 0.4) return;
    h.el.scrollLeft += h.vx; h.el.scrollTop += h.vy; h.vx *= 0.94; h.vy *= 0.94;
    requestAnimationFrame(glide);
  };
  glide();
}, { passive: true });
