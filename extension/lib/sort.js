// The sorting rules. Nothing in here touches the browser: it takes a picture of
// one window and says what should change.

import { isSplit } from './order.js';
import { lookOf, sameName } from './settings.js';
import { domainOf, parse, score } from './sites.js';
import { NEUTRAL } from './topics.js';

const best = (entries, place) => Math.max(0, ...entries.map((entry) => score(entry, place)));

export function siteOf(tab) {
  const place = parse(tab.url);
  return place && domainOf(place.host);
}

// Which group an address belongs to. 'never' is for sites the user does not want
// grouped, null for pages that should stay wherever they are.
export function keyOf(url, settings) {
  const place = parse(url);
  if (!place) return null;
  let points = 0;
  let topic = null;
  for (const t of settings.topics) {
    const p = best(t.sites, place);
    if (p > points) [points, topic] = [p, t];
  }
  const never = best(settings.never, place);
  if (never && never >= points) return 'never';
  if (best(NEUTRAL, place) > points) return null;
  return topic ? { key: `topic:${topic.id}`, listed: true } : { key: `site:${domainOf(place.host)}`, listed: false };
}

// tabs are one window's tabs in order. owned says which groups are Accolade's and
// what they are for. held and waiting give, per tab, the site it was on when the
// user moved it by hand, or when it was told to wait for the button.
export function plan({ tabs, owned, held, waiting, settings, all = false }) {
  const home = new Map();
  for (const { groupId } of tabs) if (owned[groupId] && !home.has(owned[groupId])) home.set(owned[groupId], groupId);

  const join = new Map();
  const ready = new Map();
  const leave = [];
  const add = (map, key, tab) => map.set(key, [...(map.get(key) ?? []), tab]);
  const inSiteGroup = (tab) => owned[tab.groupId]?.startsWith('site:');

  for (const tab of tabs) {
    const grouped = tab.groupId !== -1;
    const current = owned[tab.groupId];
    if (tab.pinned || isSplit(tab) || (grouped && !current)) continue;
    const site = siteOf(tab);
    if (!site) continue;
    if (held[tab.id] === site && (grouped || !all)) continue;
    if (waiting[tab.id] === site && !all) continue;

    const to = keyOf(tab.url, settings);
    if (to === null || to.key === current) continue;
    if (to === 'never') {
      if (grouped) leave.push(tab.id);
    } else if (grouped && !to.listed && !inSiteGroup(tab)) {
      continue; // an unlisted page stays with the topic it was opened from
    } else if (home.has(to.key)) {
      add(join, home.get(to.key), tab);
    } else {
      add(ready, to.key, tab);
    }
  }

  const create = [];
  for (const [key, list] of ready) {
    if (list.length >= settings.min) create.push({ key, tabIds: list.map((t) => t.id) });
    else leave.push(...list.filter(inSiteGroup).map((t) => t.id));
  }
  return { join: [...join].map(([groupId, list]) => ({ groupId, tabIds: list.map((t) => t.id) })), create, leave };
}

// Groups get new ids when the browser restarts, so they are recognised by name: the
// name of a topic, or that of a site in the group. People also name their own groups
// after a site, so `bySite` says which groups can be old ones. Tabs that do not fit
// are taken to be there on purpose and are held.
export function adopt({ tabs, groups, owned, settings, bySite = () => false }) {
  const inWindow = new Set(groups.map((g) => String(g.id)));
  const used = new Set(Object.entries(owned).filter(([id]) => inWindow.has(id)).map(([, key]) => key));
  const adopted = [];
  for (const group of groups) {
    const { id, title, shared } = group;
    if (owned[id] || shared || !title?.trim()) continue;
    const inside = tabs.filter((t) => t.groupId === id).map((t) => ({ id: t.id, to: keyOf(t.url || t.pendingUrl, settings) }));
    const topic = settings.topics.find((t) => sameName(t.name, title));
    const site = bySite(group) && inside.find(({ to }) => to?.key?.startsWith('site:') && sameName(lookOf(to.key, settings).name, title));
    const key = topic ? `topic:${topic.id}` : site && site.to.key;
    if (!key || used.has(key)) continue;
    used.add(key);
    adopted.push({ groupId: id, key, held: inside.filter(({ to }) => to && to.key !== key).map((t) => t.id) });
  }
  return adopted;
}

// After the topics were edited: the tabs that are in a group only because of what the
// topics used to say. The group of a deleted topic stays as it is, for the user.
export function evicted({ tabs, owned, before, after }) {
  return tabs.filter((tab) => {
    const group = owned[tab.groupId];
    if (!group || !lookOf(group, after)) return false;
    return keyOf(tab.url, before)?.key === group && keyOf(tab.url, after)?.key !== group;
  }).map((tab) => tab.id);
}
