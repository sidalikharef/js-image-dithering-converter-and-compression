import {processColorImage} from './src/engine/color/color-diffusion.mjs';
import {getPalette} from './src/engine/palettes/registry.mjs';

const image = document.querySelector('.artwork img');
const canvas = document.querySelector('#demo-canvas');
const controls = document.querySelector('#demo-controls');
const slider = document.querySelector('#split');
const splitLine = document.querySelector('#split-line');
const selectors = [...document.querySelectorAll('[data-palette]')];
const status = document.querySelector('#demo-status');
let original;
function render(paletteId) {
  const palette = getPalette(paletteId);
  const output = processColorImage(original, {
    palette: palette.colors, algorithm: 'floyd-steinberg', strength: 1
  });
  canvas.getContext('2d').putImageData(new ImageData(output.data, output.width, output.height), 0, 0);
  canvas.dataset.palette = paletteId;
  status.textContent = `Real Floyd–Steinberg processing · ${palette.name} · ${palette.colors.length} colors.`;
  for (const selector of selectors) selector.setAttribute('aria-pressed', String(selector.dataset.palette === paletteId));
}
function updateSplit() {
  const value = slider.value;
  canvas.parentElement.style.setProperty('--split', `${value}%`);
  document.querySelector('#split-value').value = `${value}%`;
}
async function initializeDemo() {
  try {
    await image.decode();
    const context = canvas.getContext('2d', {willReadFrequently:true});
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    original = context.getImageData(0, 0, canvas.width, canvas.height);
    render('warm-sepia');
    canvas.hidden = false;
    splitLine.hidden = false;
    controls.hidden = false;
    slider.addEventListener('input', updateSplit);
    for (const selector of selectors) selector.addEventListener('click', () => render(selector.dataset.palette));
    updateSplit();
  } catch {
    document.querySelector('.art-label.right').hidden = true;
    // Original artwork and both editor links remain usable if Canvas is unavailable.
  }
}
initializeDemo();

// Add only real, approved screenshots here. An empty gallery doesn't render.
const gallery = [];
for (const shot of gallery) {
  const figure = document.createElement('figure');
  const img = document.createElement('img');
  img.src = shot.src; img.alt = shot.alt; img.loading = 'lazy';
  figure.append(img);
  document.querySelector('#gallery-items').append(figure);
}
document.querySelector('#gallery').hidden = gallery.length === 0;

// Leave null until the maintainer supplies a verified, DitherRune-specific Discord invite.
const discordInvite = null;
const community = document.querySelector('#discord-community');
if (discordInvite !== null && /^https:\/\/discord\.gg\/[A-Za-z0-9-]+$/.test(discordInvite)) {
  const invite = document.createElement('a');
  invite.href = discordInvite;
  invite.textContent = 'Join Discord →';
  community.replaceWith(invite);
}
