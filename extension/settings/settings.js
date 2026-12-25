// The settings page. Every change is saved at once, and what adds, moves or removes
// something can be undone.

import { bracePath } from '../lib/brace.js';
import { FOLD, load, MIN, sameName, takeBack, update } from '../lib/settings.js';
import { cleanSite } from '../lib/sites.js';
import { keyOf } from '../lib/sort.js';
import { COLORS, TOPICS } from '../lib/topics.js';

const FEW = 8; // sites shown for a closed topic
const NEVER = 'never';
const BAD = 'Write an address like example.org.';
const $ = (id) => document.getElementById(id);
const at = (key) => document.querySelector(`[data-key="${CSS.escape(key)}"]`);

let settings = await load();
const open = new Set(); // the topics being edited

function el(tag, props, ...children) {
  const e = document.createElement(tag);
  for (const [name, value] of Object.entries(props)) {
    if (name in e) e[name] = value;
    else e.setAttribute(name, value);
  }
  e.append(...children);
  return e;
}

function brace(color, height) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  const width = matchMedia('(max-width: 720px)').matches ? 18 : 24;
  svg.setAttribute('width', width);
  svg.setAttribute('height', height);
  path.setAttribute('fill', `var(--${color})`);
  path.setAttribute('d', bracePath(width, height, Math.min(7, 4 + height * 0.015)));
  svg.append(path);
  return svg;
}

// --- Saving, and the way back

let undoable = null; // the settings before and after the change that Undo takes back
let leaving;

function say(message, change = null, stays = false) {
  undoable = change;
  $('said').textContent = message;
  $('undo').hidden = !message;
  $('bar').classList.toggle('empty', !message);
  clearTimeout(leaving);
  if (message && !stays) leave();
}

// The message goes away by itself, unless it is being pointed at.
function leave() {
  leaving = setTimeout(() => ($('bar').matches(':hover, :focus-within') ? leave() : say('')), 10000);
}

// Saves a change. With a message it can be undone; `stays` keeps that offer on the
// page. `focus` is the data-key of what is selected next.
async function change(edit, { message, stays, focus } = {}) {
  let before;
  settings = await update((s) => { before = structuredClone(s); edit(s); });
  if (message) say(message, { before, after: settings }, stays);
  draw(focus);
}

const topicOf = (s, id) => s.topics.find((t) => t.id === id) ?? { sites: [] };

// Puts a site in a topic or among those without a group, and out of wherever it was.
// New sites come first, where they can be seen.
function put(site, id) {
  const from = settings.topics.find((t) => t.id !== id && t.sites.includes(site));
  const { name } = topicOf(settings, id);
  return change((s) => {
    for (const t of s.topics) t.sites = t.sites.filter((x) => x !== site);
    s.never = s.never.filter((x) => x !== site);
    (id === NEVER ? s.never : topicOf(s, id).sites).unshift(site);
  }, {
    message: id === NEVER ? `${site} is never grouped.`
      : from ? `${site} moved from ${from.name} to ${name}.`
        : `${site} now goes to ${name}.`,
  });
}

function remove(site, id) {
  return change((s) => {
    if (id === NEVER) s.never = s.never.filter((x) => x !== site);
    else topicOf(s, id).sites = topicOf(s, id).sites.filter((x) => x !== site);
  }, { message: id === NEVER ? `${site} can be grouped again.` : `${site} removed from ${topicOf(settings, id).name}.` });
}

// --- Drawing

function chips(sites, id) {
  const label = id === NEVER ? 'Add a site without a group' : `Add a site to ${topicOf(settings, id).name}`;
  const note = el('p', { className: 'note', ariaLive: 'polite' });
  const input = el('input', { className: 'add', placeholder: 'Add a site', ariaLabel: label, autocomplete: 'off', autocapitalize: 'off', spellcheck: false, 'data-key': `add ${id}` });
  const add = () => {
    const site = cleanSite(input.value);
    if (!site) { note.textContent = BAD; return; }
    input.value = '';
    put(site, id);
  };
  input.oninput = () => { note.textContent = ''; };
  // Leaving the field saves too, but looking at another window does not.
  input.onblur = () => { if (!drawing && document.activeElement !== input && cleanSite(input.value)) add(); };
  return [el('ul', { className: 'sites' },
    ...sites.map((site, i) => el('li', {}, el('span', { title: site }, site), el('button', {
      ariaLabel: `Remove ${site}`,
      title: 'Remove',
      'data-key': `site ${id} ${i}`, // the next site takes this place
      onclick: () => remove(site, id),
    }, '×'))),
    el('li', { className: 'last' }, el('form', { noValidate: true, onsubmit: (e) => { e.preventDefault(); add(); } }, input))), note];
}

function editor(topic, toggle) {
  const note = el('p', { className: 'note', ariaLive: 'polite' });
  const name = el('input', { className: 'name', value: topic.name, maxLength: 60, autocomplete: 'off', 'data-key': `name ${topic.id}` });
  name.onchange = () => {
    if (drawing) return;
    const value = name.value.trim();
    const taken = settings.topics.some((t) => t.id !== topic.id && sameName(t.name, value));
    note.textContent = taken ? 'Another topic has that name.' : '';
    if (!value) name.value = topic.name;
    else if (!taken && value !== topic.name) change((s) => { topicOf(s, topic.id).name = value; });
  };
  const colors = COLORS.map((color) => {
    const label = color[0].toUpperCase() + color.slice(1);
    return el('input', {
      type: 'radio',
      name: `color ${topic.id}`,
      checked: topic.color === color,
      ariaLabel: label,
      title: label,
      style: `--c: var(--${color})`,
      'data-key': `color ${topic.id} ${color}`,
      onchange: () => change((s) => { topicOf(s, topic.id).color = color; }),
    });
  });
  const drop = () => {
    const i = settings.topics.findIndex((t) => t.id === topic.id);
    const next = settings.topics[i + 1] ?? settings.topics[i - 1];
    change((s) => { s.topics = s.topics.filter((t) => t.id !== topic.id); },
      { message: `${topicOf(settings, topic.id).name} deleted.`, stays: true, focus: next && `topic ${next.id}` });
  };
  return el('div', { className: 'edit' },
    el('label', {}, 'Name', name),
    el('fieldset', { className: 'colors', ariaLabel: 'Colour' }, ...colors),
    note,
    el('button', { className: 'quiet', onclick: toggle, 'data-key': `done ${topic.id}` }, 'Done'),
    el('button', { className: 'link', onclick: drop, 'data-key': `drop ${topic.id}` }, 'Delete topic'));
}

function section(topic) {
  const isOpen = open.has(topic.id);
  const toggle = () => { if (!open.delete(topic.id)) open.add(topic.id); draw(`topic ${topic.id}`); };
  const more = topic.sites.length - FEW;
  const few = topic.sites.slice(0, FEW).join(', ') || 'No sites yet';
  const edit = el('button', { className: 'link', ariaLabel: `Edit ${topic.name}`, onclick: toggle, 'data-key': `edit ${topic.id}` }, 'Edit');
  return el('section', { className: 'line' },
    el('h2', {}, el('button', { ariaExpanded: String(isOpen), onclick: toggle, 'data-key': `topic ${topic.id}` }, topic.name)),
    isOpen
      ? el('div', { className: 'rest' }, ...chips(topic.sites, topic.id), editor(topic, toggle))
      : el('p', { className: 'rest few' }, few, ' ', el('span', {}, more > 0 ? el('span', {}, `and ${more} more`) : '', edit)));
}

function hint() {
  const text = $('site').value.trim();
  const site = cleanSite(text);
  if (site) $('hint').className = 'soft';
  if ($('hint').className === 'note') return; // still wrong
  const goes = site && keyOf(`https://${site.replace('*', 'com')}`, settings);
  $('hint').textContent = !site ? 'A whole link works too. A star stands for any ending, like amazon.*'
    : goes === 'never' ? 'Now it is never grouped.'
      : !goes ? 'Now it stays with the group it is opened from.'
        : goes.listed ? `Now it goes to ${topicOf(settings, goes.key.slice(6)).name}.`
          : 'Now it gets a group of its own.';
}

// While the mouse is down, drawing waits: what is being clicked must still be there
// when the mouse goes up.
let pressed = false;
let late = null;
let drawing = false; // fields then lose the selection without being left
addEventListener('pointerdown', (e) => { pressed = e.button === 0 && !e.target.closest('select'); }, true);
for (const type of ['pointerup', 'pointercancel']) {
  addEventListener(type, () => setTimeout(() => { pressed = false; if (late) draw(late.focus); }), true);
}

// Draws the page again. What is selected or being typed stays as it is, unless
// `focus` names something else to select.
function draw(focus) {
  if (pressed) { late = { focus: focus ?? late?.focus }; return; }
  late = null;
  const active = document.activeElement;
  const key = focus ?? active?.dataset.key;
  const typed = !focus && key && active.matches('input:not([type])') ? [active.value, active.selectionStart, active.selectionEnd] : null;

  drawing = true;
  const sections = settings.topics.map(section);
  $('topics').replaceChildren(...sections);
  sections.forEach((s, i) => s.firstElementChild.after(brace(settings.topics[i].color, Math.max(40, s.lastElementChild.offsetHeight))));
  $('never').replaceChildren(el('section', { className: 'line' }, el('h2', { className: 'soft' }, 'No group'),
    el('div', { className: 'rest' }, ...chips(settings.never, NEVER))));
  drawing = false;

  const chosen = $('topic').value;
  $('topic').replaceChildren(...settings.topics.map((t) => new Option(t.name, t.id)), new Option('no group', NEVER));
  if ([...$('topic').options].some((o) => o.value === chosen)) $('topic').value = chosen;
  $('min').value = settings.min;
  $('fold').value = settings.foldAfter;
  hint();

  if (!key || (!focus && active.isConnected)) return;
  const [kind, id, n] = key.split(' ');
  const again = at(key) ?? (kind === 'site' ? at(`site ${id} ${n - 1}`) ?? at(`add ${id}`) : null);
  again?.focus();
  if (typed && again) { again.value = typed[0]; again.setSelectionRange(typed[1], typed[2]); }
  else if (kind === 'name') again?.select();
}

// --- The parts that are always there

const time = (minutes) => (minutes === 0 ? 'never' : `after ${minutes === 60 ? '1 hour' : `${minutes} minutes`} without use`);
$('min').replaceChildren(...MIN.map((n) => new Option(n, n)));
$('fold').replaceChildren(...FOLD.map((n) => new Option(time(n), n)));
$('min').onchange = () => { const n = Number($('min').value); change((s) => { s.min = n; }); };
$('fold').onchange = () => { const n = Number($('fold').value); change((s) => { s.foldAfter = n; }); };

$('site').oninput = () => { $('hint').className = 'soft'; hint(); };
$('put').onsubmit = async (e) => {
  e.preventDefault();
  const site = cleanSite($('site').value);
  if (site) {
    $('site').value = '';
    await put(site, $('topic').value);
  } else {
    $('hint').className = 'note';
    $('hint').textContent = BAD;
  }
  $('site').focus();
};

$('new').onclick = () => {
  const id = crypto.randomUUID();
  open.add(id);
  change((s) => {
    const color = COLORS.find((c) => !s.topics.some((t) => t.color === c)) ?? COLORS[s.topics.length % COLORS.length];
    let name = 'New topic';
    for (let n = 2; s.topics.some((t) => sameName(t.name, name)); n += 1) name = `New topic ${n}`;
    s.topics.push({ id, name, color, sites: [] });
  }, { focus: `name ${id}` });
};

$('restore').onclick = () => change((s) => { s.topics = structuredClone(TOPICS); }, { message: 'The original topics are back.', stays: true });

$('undo').onclick = () => {
  const { before, after } = undoable;
  say('');
  change((s) => takeBack(s, before, after));
};

// Names and colours can also change in the tab strip.
chrome.storage.onChanged.addListener(async (changes, area) => {
  if (area !== 'local' || !changes.settings) return;
  const now = await load();
  if (JSON.stringify(now) === JSON.stringify(settings)) return;
  settings = now;
  draw();
});
addEventListener('resize', () => draw());

await Promise.all([500, 700, 800].map((w) => document.fonts.load(`${w} 17px "Alegreya Sans"`)));
draw();
document.body.dataset.ready = 'yes';
