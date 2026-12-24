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

// Load frames in batches of 8 (every 4th frame first) so 443-frame sequences stay responsive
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

// Preload frame 1 of every studio immediately so crossfades never flash empty
studios.forEach((s) => {
  const first = new Image();
  first.decoding = 'async';
  first.onload = () => drawCover(s, first);
  first.src = framePath(s.folder, 0);
  s.images[0] = first;
});

// Chain-load studios in page order: Disney -> Marvel -> WB -> DC -> Netflix -> Paramount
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

    // Priority-load any studio when the user scrolls near or clicks its nav link
    if (rect.top < vh * 2.5 && rect.bottom > -vh) {
      loadStudio(s);
    }

    // 1. Crossfade opacity between consecutive studios
    const entryAlpha =
      i === 0 ? 1 : clamp((vh - rect.top) / crossfadeZone, 0, 1);
    const exitAlpha =
      i === studios.length - 1
        ? 1
        : clamp((rect.bottom - (vh - crossfadeZone)) / crossfadeZone, 0, 1);

    s.targetOpacity = Math.min(entryAlpha, exitAlpha);

    // 2. Morph ambient background color across Disney -> Marvel -> WB -> DC -> Netflix -> Paramount
    if (i > 0 && entryAlpha > 0) {
      const prevBg = studios[i - 1].bgRgb;
      blendedBg = [
        Math.round(lerp(prevBg[0], s.bgRgb[0], entryAlpha)),
        Math.round(lerp(prevBg[1], s.bgRgb[1], entryAlpha)),
        Math.round(lerp(prevBg[2], s.bgRgb[2], entryAlpha)),
      ];
    }

    // 3. Map scroll progress to frame index (scales automatically with each studio's height)
    const startOffset = i === 0 ? 0 : vh * 0.25;
    const endOffset = -(s.section.offsetHeight - vh);
    const progress = clamp((startOffset - rect.top) / (startOffset - endOffset), 0, 1);

    // Finish intro by 76% scroll so the final frame holds while user reads the overlay
    const videoProgress = Math.min(progress / 0.76, 1);
    s.targetFrame = videoProgress * (s.frameCount - 1);

    // Show left-side overlay after intro finishes, hide cleanly before crossfade
    const showOverlay = progress >= 0.68 && exitAlpha > 0.55;
    s.overlay.classList.toggle('is-visible', showOverlay);
  });

  document.documentElement.style.setProperty('--bg-rgb', blendedBg.join(', '));
}

function animate() {
  studios.forEach((s) => {
    // Smoothly ease opacity & subtle zoom during crossfade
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

    // Smoothly ease frame scrubbing (forward & rewind)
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

// ---------- Navigation and search ----------

// Scroll to the part of a studio section where its card is visible
function goToStudio(id) {
  const section = document.getElementById(id);
  const distance = section.offsetHeight - window.innerHeight;
  window.scrollTo({ top: section.offsetTop + distance * 0.8, behavior: 'smooth' });
}

// Every link that starts with # uses goToStudio
document.querySelectorAll('a[href^="#"]').forEach((link) => {
  link.addEventListener('click', (event) => {
    event.preventDefault();
    goToStudio(link.getAttribute('href').slice(1));
  });
});

// Words that lead to each section
const keywords = {
  disney: 'disney pixar star wars',
  marvel: 'marvel avengers spider-man spiderman iron man x-men',
  wb: 'warner bros harry potter looney tunes',
  dc: 'dc batman superman wonder woman justice league',
  netflix: 'netflix stranger things wednesday squid game',
  paramount: 'paramount transformers nickelodeon sonic',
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

// Remove the error message when the user types again
searchInput.addEventListener('input', () => searchInput.setCustomValidity(''));
