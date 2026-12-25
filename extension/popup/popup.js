// The popup shows the tab strip of its window, each group behind a brace, and asks
// the worker to do the work.

import { bracePath } from '../lib/brace.js';

const MANY = 21; // as many icons as fit on three lines
const $ = (id) => document.getElementById(id);
const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

const { id: windowId } = await chrome.windows.getCurrent();
const ask = (what, more) => chrome.runtime.sendMessage({ do: what, windowId, ...more }).catch((error) => ({ error }));

let shown = ''; // the view on screen
let view;
const open = new Map(); // which groups the user opened or closed in this popup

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
  svg.setAttribute('width', 18);
  svg.setAttribute('height', height);
  path.setAttribute('fill', `var(--${color})`);
  path.setAttribute('d', bracePath(18, height, Math.min(6, 3.4 + height * 0.018)));
  svg.append(path);
  return svg;
}

const icon = (url) => el('img', {
  src: `/_favicon/?pageUrl=${encodeURIComponent(url ?? '')}&size=32`, alt: '', onerror() { this.remove(); },
});

async function goTo(id) {
  try {
    await chrome.tabs.update(id, { active: true });
    window.close();
  } catch { refresh(); } // it was closed in the meantime
}

function tabButton(tab, asRow) {
  const title = tab.title || tab.url || 'New tab';
  const button = el('button', { title, 'data-key': `tab ${tab.id}`, onclick: () => goTo(tab.id) },
    el('span', { className: 'plate' }, icon(tab.url)));
  if (asRow) button.append(el('span', { className: 'title' }, title));
  else button.ariaLabel = title;
  if (tab.active) {
    button.className = 'on';
    button.ariaCurrent = 'true';
  }
  return el('li', {}, button);
}

function section({ id, name, color, tabs }) {
  const group = id !== undefined;
  const isOpen = group ? open.get(id) ?? tabs.some((t) => t.active) : name !== 'Pinned';
  const toggle = () => { open.set(id, !isOpen); draw(); };
  const heading = el('h2', {}, group ? el('button', { 'data-key': `group ${id}`, ariaExpanded: String(isOpen), onclick: toggle }, name || 'No name') : name);
  if (!group || !name) heading.className = 'soft';

  const few = isOpen || !group || tabs.length <= MANY ? tabs : tabs.slice(0, MANY - 1);
  const list = el('ul', { className: isOpen ? 'rows' : 'icons' }, ...few.map((t) => tabButton(t, isOpen)));
  if (few.length < tabs.length) {
    list.append(el('li', {}, el('button', { className: 'plate more', title: `Show all ${tabs.length} tabs`, onclick: toggle }, `+${tabs.length - few.length}`)));
  }
  const s = el('section', { className: tabs.length > 5 ? 'long' : '' }, heading, list);
  s.color = color;
  return s;
}

// A long name gets smaller, and is broken only if that is not enough.
function fit(heading) {
  const text = heading.querySelector('button') ?? heading;
  for (const size of [19, 17, 15.5, 14]) {
    heading.style.fontSize = `${size}px`;
    heading.style.lineHeight = `${Math.ceil(size * 1.15)}px`;
    if (text.scrollWidth <= heading.clientWidth) return;
  }
  heading.classList.add('wrap');
}

const button = (className, text, what) => el('button', {
  className,
  'data-key': what,
  async onclick() {
    this.disabled = true;
    await act(what);
    if (document.activeElement === document.body) document.querySelector('#action button')?.focus(); // the one in its place
  },
}, text);

function footer() {
  const parts = [];
  if (view.canGroup) parts.push(button('main', `Group ${count(view.canGroup, 'tab')}`, 'group'));
  else if (view.undo) parts.push(el('span', {}, `Grouped ${count(view.undo, 'tab')}`));
  else parts.push(el('span', { className: 'soft' }, 'Nothing to group'));
  if (view.undo) parts.push(button('quiet', 'Undo', 'undo'));
  return parts;
}

// While the mouse is down, drawing waits: what is being clicked must still be there
// when the mouse goes up.
let pressed = false;
let late = false;
addEventListener('pointerdown', (e) => { pressed = e.button === 0; }, true);
for (const type of ['pointerup', 'pointercancel']) {
  addEventListener(type, () => setTimeout(() => { pressed = false; if (late) draw(); }), true);
}

function draw() {
  late = pressed;
  if (pressed) return;
  const focus = document.activeElement?.dataset.key;
  const { scrollTop } = $('list');

  $('count').textContent = `${count(view.total, 'tab')}, ${view.groups.length ? count(view.groups.length, 'group') : 'no groups'}`;
  $('auto').checked = view.auto;
  document.querySelector('header img').src = `../icons/${view.auto ? 'on' : 'off'}.svg`;

  const sections = view.groups.map(section);
  if (view.pinned.length) sections.unshift(section({ name: 'Pinned', tabs: view.pinned }));
  if (view.loose.length) sections.push(section({ name: 'Loose', tabs: view.loose }));
  $('list').replaceChildren(...sections);
  $('action').replaceChildren(...footer());

  for (const s of sections) {
    const [heading, list] = s.children;
    fit(heading);
    if (s.color) heading.after(brace(s.color, Math.max(34, list.offsetHeight)));
  }
  settle();
  $('list').scrollTop = scrollTop;
  if (focus) document.querySelector(`[data-key="${focus}"]`)?.focus();
}

// Chrome makes the popup as tall as its content, if the screen has room for that. If
// it does not, the list gets shorter, so that the header and the button stay in view.
let settling;
function settle() {
  const fits = () => document.documentElement.scrollHeight <= innerHeight + 1;
  const done = () => {
    // A scroll bar takes its room from the margin, so rows still end where the button ends.
    $('list').style.paddingRight = `${Math.max(2, 16 - ($('list').offsetWidth - $('list').clientWidth))}px`;
    document.querySelector('footer').classList.toggle('cut', $('list').scrollHeight > $('list').clientHeight);
    document.body.dataset.ready = 'yes';
  };
  if (fits()) done();
  clearTimeout(settling);
  settling = setTimeout(() => {
    const { availTop = 0, availHeight } = screen;
    const atEdge = screenY + outerHeight > availTop + availHeight - 48 || screenY < availTop + 48;
    if (!fits() && atEdge) document.body.style.maxHeight = `${innerHeight}px`;
    done();
  }, 100);
}
addEventListener('resize', () => { if (view) settle(); }); // Chrome also resizes it before there is something to show

function show(answer, what) {
  if (!answer || answer.error) {
    $('action').replaceChildren(el('span', {}, 'That did not work.'), button('quiet', 'Try again', what));
    document.body.dataset.ready = 'yes';
    shown = '';
    return;
  }
  if (JSON.stringify(answer) === shown) return;
  shown = JSON.stringify(answer);
  view = answer;
  draw();
}

const act = async (what) => show(await ask(what), what);
const refresh = () => act('view');

let timer;
const changed = () => { clearTimeout(timer); timer = setTimeout(refresh, 120); };
const { tabs, tabGroups } = chrome;
for (const event of [tabs.onCreated, tabs.onUpdated, tabs.onRemoved, tabs.onMoved, tabs.onActivated, tabs.onAttached,
  tabs.onDetached, tabs.onReplaced, tabGroups.onCreated, tabGroups.onUpdated, tabGroups.onRemoved, tabGroups.onMoved]) event.addListener(changed);

$('auto').onchange = async () => {
  await ask('auto', { on: $('auto').checked });
  shown = ''; // the switch has to show what is true, also when nothing has changed
  refresh();
};
$('settings').onclick = async () => { await chrome.runtime.openOptionsPage(); window.close(); };

const [first] = await Promise.all([ask('view'), ...[500, 700, 800].map((w) => document.fonts.load(`${w} 16px "Alegreya Sans"`))]);
show(first, 'view');
