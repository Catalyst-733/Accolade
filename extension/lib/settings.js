// The saved settings. They stay in chrome.storage.local, on this computer.

import { cleanSite, nameOf } from './sites.js';
import { COLORS, TOPICS } from './topics.js';

export const MIN = [2, 3, 4, 5];
export const FOLD = [5, 15, 60, 0]; // minutes, 0 is never

const isObject = (x) => x !== null && typeof x === 'object';
const isName = (x) => typeof x === 'string' && x.trim() !== '';
export const sameName = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();

function sitesFrom(raw, taken = new Set()) {
  const sites = [];
  for (const item of Array.isArray(raw) ? raw : []) {
    const site = typeof item === 'string' ? cleanSite(item) : null;
    if (site && !taken.has(site)) { taken.add(site); sites.push(site); }
  }
  return sites;
}

function topicsFrom(raw) {
  const ids = new Set();
  const taken = new Set();
  const topics = [];
  for (const t of raw) {
    if (!isObject(t) || typeof t.id !== 'string' || !isName(t.name) || ids.has(t.id)) continue;
    ids.add(t.id);
    topics.push({ id: t.id, name: t.name.trim(), color: COLORS.includes(t.color) ? t.color : 'grey', sites: sitesFrom(t.sites, taken) });
  }
  return topics;
}

function looksFrom(raw) {
  const looks = {};
  for (const [domain, look] of Object.entries(isObject(raw) ? raw : {})) {
    const kept = {};
    if (isName(look?.name)) kept.name = look.name.trim();
    if (COLORS.includes(look?.color)) kept.color = look.color;
    if (Object.keys(kept).length) looks[domain] = kept;
  }
  return looks;
}

// Makes whole settings out of whatever was saved, field by field.
export function clean(raw) {
  const r = isObject(raw) ? raw : {};
  return {
    auto: typeof r.auto === 'boolean' ? r.auto : true,
    min: MIN.includes(r.min) ? r.min : 2,
    foldAfter: FOLD.includes(r.foldAfter) ? r.foldAfter : 15,
    topics: topicsFrom(Array.isArray(r.topics) ? r.topics : TOPICS),
    never: sitesFrom(r.never),
    looks: looksFrom(r.looks), // names and colours given to the groups of unlisted sites
  };
}

export const load = async () => clean((await chrome.storage.local.get('settings')).settings);

// The worker and the settings page both write, so each change takes its turn.
export const update = (change) => navigator.locks.request('settings', async () => {
  const settings = await load();
  change(settings);
  const next = clean(settings);
  await chrome.storage.local.set({ settings: next });
  return next;
});

// Puts an item back in a list, after the nearest one that stood before it.
function putBack(list, item, old, same = (a, b) => a === b) {
  const earlier = old.slice(0, old.findIndex((x) => same(x, item))).reverse();
  const before = earlier.find((x) => list.some((y) => same(x, y)));
  list.splice(before === undefined ? 0 : list.findIndex((y) => same(before, y)) + 1, 0, item);
}

// Takes back the change of the topics and sites that made `after` out of `before`. What
// was changed since then, on this page or elsewhere, stays.
export function takeBack(settings, before, after) {
  const topic = (s, id) => s.topics.find((t) => t.id === id);
  const sites = (s, place) => (place === 'never' ? s.never : topic(s, place)?.sites);
  const places = (s) => new Map([['never', s.never], ...s.topics.map((t) => [t.id, t.sites])].flatMap(([place, list]) => list.map((site) => [site, place])));
  const [was, is, now] = [before, after, settings].map(places);

  for (const t of before.topics) {
    if (!topic(after, t.id) && !topic(settings, t.id)) putBack(settings.topics, { ...t, sites: [] }, before.topics, (a, b) => a.id === b.id);
    const [then, here] = [topic(after, t.id), topic(settings, t.id)];
    for (const field of then && here ? ['name', 'color'] : []) if (here[field] === then[field]) here[field] = t[field];
  }
  for (const site of new Set([...was.keys(), ...is.keys()])) {
    const [from, to] = [is.get(site), was.get(site)];
    if (from === to || now.get(site) !== from || (to && !sites(settings, to))) continue;
    if (from) sites(settings, from).splice(sites(settings, from).indexOf(site), 1);
    if (to) putBack(sites(settings, to), site, sites(before, to));
  }
  settings.topics = settings.topics.filter((t) => topic(before, t.id) || !topic(after, t.id));
}

const hash = (text) => [...text].reduce((n, c) => (n * 31 + c.codePointAt(0)) >>> 0, 7);

// The name and colour for a group, or null if its topic no longer exists.
export function lookOf(key, settings, taken = []) {
  const id = key.slice(key.indexOf(':') + 1);
  if (key.startsWith('topic:')) {
    const topic = settings.topics.find((t) => t.id === id);
    return topic ? { name: topic.name, color: topic.color } : null;
  }
  const start = hash(id) % COLORS.length;
  const inOrder = COLORS.map((_, i) => COLORS[(start + i) % COLORS.length]);
  const look = settings.looks[id];
  const short = nameOf(id);
  const name = settings.topics.some((t) => sameName(t.name, short)) ? id : short; // code.org is not the topic Code
  return { name: look?.name ?? name, color: look?.color ?? inOrder.find((c) => !taken.includes(c)) ?? inOrder[0] };
}
