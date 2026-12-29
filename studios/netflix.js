const clamp = (val, min, max) => Math.min(Math.max(val, min), max);
const lerp = (a, b, t) => a + (b - a) * t;

const navLinks = Array.from(document.querySelectorAll('.nav-links a[href^="#"]'));
const wheelRail = document.querySelector('.wheel-rail');
const spokes = Array.from(document.querySelectorAll('.spoke'));

const studios = Array.from(document.querySelectorAll('.studio')).map((el, index) => ({
  index,
  el,
  id: el.id,
  wheelIndex: Number(el.dataset.wheel),
  theme: el.dataset.theme,
  bgRgb: el.dataset.bg.split(',').map(Number),
  backdrop: el.querySelector('.studio-backdrop'),
  targetOpacity: index === 0 ? 1 : 0,
  currentOpacity: index === 0 ? 1 : 0,
}));

let activeIndex = 0;

function setActive(index) {
  activeIndex = index;
  const current = studios[index];

  document.body.dataset.active = current.theme;
  studios.forEach((s, i) => s.el.classList.toggle('is-active', i === index));
  navLinks.forEach((link) => {
    link.classList.toggle('is-active', link.getAttribute('href') === `#${current.id}`);
  });

  // Cachée sur l'intro (wheelIndex === -1), visible et orientée sur les 6 sections (60° par étape)
  if (current.wheelIndex >= 0) {
    wheelRail.classList.add('is-visible');
    document.documentElement.style.setProperty('--wheel-angle', `${current.wheelIndex * 60}deg`);
    spokes.forEach((sp, i) => sp.classList.toggle('is-active', i === current.wheelIndex));
  } else {
    wheelRail.classList.remove('is-visible');
    spokes.forEach((sp) => sp.classList.remove('is-active'));
  }
}

function updateScroll() {
  const vh = window.innerHeight;
  const centerY = vh * 0.5;
  const fadeZone = vh * 0.85;

  let blendedBg = [...studios[0].bgRgb];
  let closestIndex = activeIndex;
  let closestDist = Infinity;

  studios.forEach((s, i) => {
    const rect = s.el.getBoundingClientRect();
    const mid = rect.top + rect.height / 2;
    const dist = Math.abs(mid - centerY);

    if (dist < closestDist) {
      closestDist = dist;
      closestIndex = i;
    }

    const entry = i === 0 ? 1 : clamp((vh - rect.top) / fadeZone, 0, 1);
    const exit = i === studios.length - 1 ? 1 : clamp((rect.bottom) / fadeZone, 0, 1);
    s.targetOpacity = Math.min(entry, exit);

    if (i > 0 && entry > 0) {
      const prev = studios[i - 1].bgRgb;
      blendedBg = [
        Math.round(lerp(prev[0], s.bgRgb[0], entry)),
        Math.round(lerp(prev[1], s.bgRgb[1], entry)),
        Math.round(lerp(prev[2], s.bgRgb[2], entry)),
      ];
    }
  });

  document.documentElement.style.setProperty('--bg-rgb', blendedBg.join(', '));

  if (closestIndex !== activeIndex) {
    setActive(closestIndex);
  }
}

function animate() {
  studios.forEach((s) => {
    s.currentOpacity += (s.targetOpacity - s.currentOpacity) * 0.08;

    if (s.currentOpacity < 0.004) {
      s.backdrop.style.opacity = '0';
      s.backdrop.style.visibility = 'hidden';
      return;
    }

    s.backdrop.style.visibility = 'visible';
    s.backdrop.style.opacity = s.currentOpacity.toFixed(3);

    const scale = 1 + (1 - s.currentOpacity) * 0.05;
    s.backdrop.style.transform = `scale(${scale.toFixed(4)})`;
  });

  requestAnimationFrame(animate);
}

window.addEventListener('scroll', updateScroll, { passive: true });
window.addEventListener('resize', updateScroll);

window.addEventListener('DOMContentLoaded', () => {
  const hash = window.location.hash.slice(1);
  const start = studios.findIndex((s) => s.id === hash);
  setActive(start !== -1 ? start : 0);
  updateScroll();
  animate();
});