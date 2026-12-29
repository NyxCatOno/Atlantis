import views from './views.js';

const get = (id) => document.getElementById(id);
const frame = get('frame');
const strip = get('strip');
const slider = get('split');
const pad = (n) => String(n).padStart(2, '0');
let current = 0;

function reveal() {
  const amount = slider.valueAsNumber;
  frame.style.setProperty('--split', amount + '%');
  slider.setAttribute('aria-valuetext', [amount + '% before', (100 - amount) + '% after'].join(', '));
  const labels = document.querySelector('.tags').children;
  labels[0].style.visibility = amount < 10 ? 'hidden' : 'visible';
  labels[1].style.visibility = amount > 90 ? 'hidden' : 'visible';
}

function file(key, stage) {
  const image = new Image();
  image.src = './' + key + '-' + stage + '.jpg';
  return image;
}

async function load(i) {
  current = i;
  const { key, id, name, english, hour, population, w, h } = views[i];
  frame.setAttribute('aria-busy', 'true');
  const after = file(key, 'new');
  const before = file(key, 'old');
  after.alt = english + ' after';
  before.alt = english + ' before';
  try {
    await Promise.all([before.decode(), after.decode()]);
  } catch {
    if (current === i) {
      get('english').textContent = 'Could not load both views. Try again.';
      frame.removeAttribute('aria-busy');
    }
    return;
  }
  if (current !== i) return;
  get('pair').replaceChildren(after, before);
  frame.style.aspectRatio = w + ' / ' + h;
  get('name').textContent = name;
  get('english').textContent = english + '  ·  ' + pad(Math.floor(hour)) + ':' + pad(Math.round(60 * (hour % 1)));
  get('count').textContent = pad(i + 1) + ' / ' + views.length;
  get('open').href = '../?' + new URLSearchParams({ view: id, hour, hold: 1, population });
  strip.querySelector('[aria-current]')?.removeAttribute('aria-current');
  const selected = strip.children[i];
  selected.setAttribute('aria-current', 'true');
  if (strip.scrollWidth > strip.clientWidth) {
    strip.scrollLeft += selected.getBoundingClientRect().left - strip.getBoundingClientRect().left
      + (selected.clientWidth - strip.clientWidth) / 2;
  }
  frame.setAttribute('aria-busy', 'false');
}

function select(i) {
  const index = (i + views.length) % views.length;
  history.replaceState(null, '', '#' + views[index].key);
  load(index);
}

function followLink() {
  load(Math.max(0, views.findIndex(({ key }) => location.hash === '#' + key)));
}

views.forEach(({ key, english }, i) => {
  const button = document.createElement('button');
  const image = file(key, 'thumb');
  image.alt = english;
  button.title = english;
  button.append(image);
  button.addEventListener('click', () => select(i));
  strip.append(button);
});

get('prev').addEventListener('click', () => select(current - 1));
get('next').addEventListener('click', () => select(current + 1));
slider.addEventListener('input', reveal);
window.addEventListener('hashchange', followLink);
window.addEventListener('keydown', (event) => {
  if (event.target === slider || event.altKey || event.metaKey || event.ctrlKey) return;
  if (event.key === 'ArrowLeft') select(current - 1);
  if (event.key === 'ArrowRight') select(current + 1);
});
followLink();
