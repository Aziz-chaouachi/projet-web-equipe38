const clamp = (val, min, max) => Math.min(Math.max(val, min), max);
const lerp = (a, b, t) => a + (b - a) * t;

const sections = Array.from(document.querySelectorAll('.studio-scrub'));

const studios = sections.map((section, index) => {
  const backdrop = section.querySelector('.scrub-backdrop');
  const canvas = section.querySelector('.scrub-canvas');
  const ctx = canvas.getContext('2d');
  const overlay = section.querySelector('.studio-overlay');

  const folder = section.dataset.folder;
  const frameCount = parseInt(section.dataset.frames, 10);
  const bgRgb = section.dataset.bg.split(',').map(Number);

  return {
    index,
    section,
    backdrop,
    canvas,
    ctx,
    overlay,
    folder,
    frameCount,
    bgRgb,
    images: new Array(frameCount),
    loading: false,
    loaded: false,
    doneCallbacks: [],
    targetFrame: 0,
    currentFrame: 0,
    lastDrawn: -1,
    targetOpacity: index === 0 ? 1 : 0,
    currentOpacity: index === 0 ? 1 : 0,
  };
});

function framePath(folder, i) {
  return `${folder}/frame_${String(i + 1).padStart(4, '0')}.webp`;
}

function drawCover(studio, img) {
  if (!img || !img.complete || img.naturalWidth === 0) return;

  const { canvas, ctx } = studio;
  const cw = canvas.width;
  const ch = canvas.height;
  const imgRatio = img.naturalWidth / img.naturalHeight;
  const canvasRatio = cw / ch;

  let drawW, drawH, offsetX, offsetY;
  if (imgRatio > canvasRatio) {
    drawH = ch;
    drawW = ch * imgRatio;
    offsetX = (cw - drawW) / 2;
    offsetY = 0;
  } else {
    drawW = cw;
    drawH = cw / imgRatio;
    offsetX = 0;
    offsetY = (ch - drawH) / 2;
  }

  ctx.clearRect(0, 0, cw, ch);
  ctx.drawImage(img, offsetX, offsetY, drawW, drawH);
}

// Charge les frames par lots de 8 (1 sur 4 d'abord) pour rester fluide sur les longues séquences
function loadStudio(studio, onDone) {
  if (studio.loaded) {
    if (onDone) onDone();
    return;
  }
  if (studio.loading) {
    if (onDone) studio.doneCallbacks.push(onDone);
    return;
  }

  studio.loading = true;
  studio.doneCallbacks = onDone ? [onDone] : [];

  const queue = [];
  for (let i = 0; i < studio.frameCount; i += 4) queue.push(i);
  for (let i = 0; i < studio.frameCount; i++) {
    if (i % 4 !== 0) queue.push(i);
  }

  const MAX_CONCURRENT = 8;
  let active = 0;
  let cursor = 0;
  let finished = 0;

  function finishOne() {
    finished++;
    if (finished === studio.frameCount) {
      studio.loading = false;
      studio.loaded = true;
      const cbs = studio.doneCallbacks;
      studio.doneCallbacks = [];
      cbs.forEach((cb) => cb());
    }
  }

  function pump() {
    while (active < MAX_CONCURRENT && cursor < queue.length) {
      const idx = queue[cursor++];
      if (studio.images[idx]) {
        finishOne();
        continue;
      }

      active++;
      const img = new Image();
      img.decoding = 'async';

      const done = () => {
        active--;
        if (idx === Math.round(studio.currentFrame) && img.naturalWidth > 0) {
          drawCover(studio, img);
          studio.lastDrawn = idx;
        }
        finishOne();
        pump();
      };

      img.onload = done;
      img.onerror = done;
      img.src = framePath(studio.folder, idx);
      studio.images[idx] = img;
    }
  }

  pump();
}

// Précharge la première frame de chaque section pour éviter les écrans vides
studios.forEach((s) => {
  const first = new Image();
  first.decoding = 'async';
  first.onload = () => drawCover(s, first);
  first.src = framePath(s.folder, 0);
  s.images[0] = first;
});

// Charge les sections dans l'ordre : Fandome -> Disney -> Marvel -> WB -> DC -> Netflix -> Paramount
function preloadSequentially(i = 0) {
  if (i >= studios.length) return;
  loadStudio(studios[i], () => preloadSequentially(i + 1));
}

function resizeAll() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  studios.forEach((s) => {
    s.canvas.width = window.innerWidth * dpr;
    s.canvas.height = window.innerHeight * dpr;
    s.lastDrawn = -1;
    drawCover(s, s.images[Math.round(s.currentFrame)]);
  });
}

function updateScrollTargets() {
  const vh = window.innerHeight;
  const crossfadeZone = vh * 0.75;

  let blendedBg = [...studios[0].bgRgb];

  studios.forEach((s, i) => {
    const rect = s.section.getBoundingClientRect();

    if (rect.top < vh * 2.5 && rect.bottom > -vh) {
      loadStudio(s);
    }

    // 1. Fondu enchaîné entre sections (y compris sortie de Paramount avant Contact)
    const entryAlpha =
      i === 0 ? 1 : clamp((vh - rect.top) / crossfadeZone, 0, 1);
    const exitAlpha = clamp(
      (rect.bottom - (vh - crossfadeZone)) / crossfadeZone,
      0,
      1
    );

    s.targetOpacity = Math.min(entryAlpha, exitAlpha);

    // 2. Morphing de la couleur ambiante au fil du scroll
    if (i > 0 && entryAlpha > 0) {
      const prevBg = studios[i - 1].bgRgb;
      blendedBg = [
        Math.round(lerp(prevBg[0], s.bgRgb[0], entryAlpha)),
        Math.round(lerp(prevBg[1], s.bgRgb[1], entryAlpha)),
        Math.round(lerp(prevBg[2], s.bgRgb[2], entryAlpha)),
      ];
    }

    // 3. Progression du scroll -> index de frame
    const startOffset = i === 0 ? 0 : vh * 0.25;
    const endOffset = -(s.section.offsetHeight - vh);
    const progress = clamp((startOffset - rect.top) / (startOffset - endOffset), 0, 1);

    const videoProgress = Math.min(progress / 0.76, 1);
    s.targetFrame = videoProgress * (s.frameCount - 1);

    // Affiche la carte à gauche une fois la séquence avancée
    const showOverlay = progress >= 0.68 && exitAlpha > 0.55;
    s.overlay.classList.toggle('is-visible', showOverlay);
  });

  document.documentElement.style.setProperty('--bg-rgb', blendedBg.join(', '));
}

function animate() {
  studios.forEach((s) => {
    s.currentOpacity += (s.targetOpacity - s.currentOpacity) * 0.14;
    if (s.currentOpacity < 0.004) {
      s.backdrop.style.opacity = '0';
      s.backdrop.style.visibility = 'hidden';
      return;
    }

    s.backdrop.style.visibility = 'visible';
    s.backdrop.style.opacity = s.currentOpacity.toFixed(3);
    const subtleScale = 1 + (1 - s.currentOpacity) * 0.04;
    s.backdrop.style.transform = `scale(${subtleScale.toFixed(4)})`;

    s.currentFrame += (s.targetFrame - s.currentFrame) * 0.14;
    const frameIndex = Math.round(s.currentFrame);
    const img = s.images[frameIndex];

    if (frameIndex !== s.lastDrawn && img?.complete && img.naturalWidth > 0) {
      drawCover(s, img);
      s.lastDrawn = frameIndex;
    }
  });

  requestAnimationFrame(animate);
}

window.addEventListener('resize', resizeAll);
window.addEventListener('scroll', updateScrollTargets, { passive: true });

resizeAll();
preloadSequentially(0);
updateScrollTargets();
animate();

// ---------- Navigation, recherche et contact ----------

function goToStudio(id) {
  const section = document.getElementById(id);
  if (!section) return;

  if (section.classList.contains('studio-scrub')) {
    const distance = section.offsetHeight - window.innerHeight;
    window.scrollTo({ top: section.offsetTop + distance * 0.8, behavior: 'smooth' });
  } else {
    section.scrollIntoView({ behavior: 'smooth' });
  }
}

document.querySelectorAll('a[href^="#"]').forEach((link) => {
  link.addEventListener('click', (event) => {
    event.preventDefault();
    goToStudio(link.getAttribute('href').slice(1));
  });
});

const keywords = {
  fandome: 'fandome accueil intro',
  disney: 'disney pixar star wars',
  marvel: 'marvel avengers spider-man spiderman deadpool iron man x-men fantastic four',
  wb: 'warner bros harry potter wizarding world looney tunes',
  dc: 'dc batman superman wonder woman justice league teen titans',
  netflix: 'netflix stranger things money heist casa de papel squid game lucifer witcher',
  paramount: 'paramount transformers nickelodeon sonic',
  contact: 'contact email telephone',
};

const searchForm = document.querySelector('.search');
const searchInput = searchForm.querySelector('input');

searchForm.addEventListener('submit', (event) => {
  event.preventDefault();
  const word = searchInput.value.trim().toLowerCase();
  const id = Object.keys(keywords).find((key) => keywords[key].includes(word));

  if (word.length >= 2 && id) {
    goToStudio(id);
    searchInput.blur();
  } else {
    searchInput.setCustomValidity('Aucun univers trouvé');
    searchInput.reportValidity();
  }
});

searchInput.addEventListener('input', () => searchInput.setCustomValidity(''));

const contactForm = document.querySelector('.contact-form');
if (contactForm) {
  contactForm.addEventListener('submit', (event) => {
    event.preventDefault();
    contactForm.querySelector('.contact-status').textContent =
      'Merci ! Votre message a bien été envoyé à FANDOME.';
    contactForm.reset();
  });
}
