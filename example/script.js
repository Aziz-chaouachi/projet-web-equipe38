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

  const images = [];
  for (let i = 0; i < frameCount; i++) {
    const img = new Image();
    img.src = `${folder}/frame_${String(i + 1).padStart(4, '0')}.webp`;
    images.push(img);
  }

  return {
    index,
    section,
    backdrop,
    canvas,
    ctx,
    overlay,
    frameCount,
    bgRgb,
    images,
    targetFrame: 0,
    currentFrame: 0,
    lastDrawn: -1,
    targetOpacity: index === 0 ? 1 : 0,
    currentOpacity: index === 0 ? 1 : 0,
  };
});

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
  const crossfadeZone = vh * 0.75; // Distance over which two studios crossfade

  let blendedBg = [...studios[0].bgRgb];

  studios.forEach((s, i) => {
    const rect = s.section.getBoundingClientRect();

    // 1. Crossfade opacity (next studio fades in at the exact rate previous fades out)
    const entryAlpha =
      i === 0 ? 1 : clamp((vh - rect.top) / crossfadeZone, 0, 1);
    const exitAlpha =
      i === studios.length - 1
        ? 1
        : clamp((rect.bottom - (vh - crossfadeZone)) / crossfadeZone, 0, 1);

    s.targetOpacity = Math.min(entryAlpha, exitAlpha);

    // 2. Morph ambient background color smoothly between studios
    if (i > 0 && entryAlpha > 0) {
      const prevBg = studios[i - 1].bgRgb;
      blendedBg = [
        Math.round(lerp(prevBg[0], s.bgRgb[0], entryAlpha)),
        Math.round(lerp(prevBg[1], s.bgRgb[1], entryAlpha)),
        Math.round(lerp(prevBg[2], s.bgRgb[2], entryAlpha)),
      ];
    }

    // 3. Map scroll progress to frame index
    const startOffset = i === 0 ? 0 : vh * 0.25;
    const endOffset = -(s.section.offsetHeight - vh);
    const progress = clamp((startOffset - rect.top) / (startOffset - endOffset), 0, 1);

    // Finish intro by 76% scroll so the final logo holds while user reads the overlay
    const videoProgress = Math.min(progress / 0.76, 1);
    s.targetFrame = videoProgress * (s.frameCount - 1);

    // Show left-side overlay after intro finishes, hide it cleanly before crossfade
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

    if (frameIndex !== s.lastDrawn && s.images[frameIndex]?.complete) {
      drawCover(s, s.images[frameIndex]);
      s.lastDrawn = frameIndex;
    }
  });

  requestAnimationFrame(animate);
}

// Draw first frame as soon as it loads
studios.forEach((s) => {
  s.images[0].onload = () => drawCover(s, s.images[0]);
});

window.addEventListener('resize', resizeAll);
window.addEventListener('scroll', updateScrollTargets, { passive: true });

resizeAll();
updateScrollTargets();
animate();