// Everything Accolade does to the tab strip.
//
// Jobs run one after the other, so no two of them work from the same outdated
// picture of the strip.

import { isSplit, stepsBack } from '../lib/order.js';
import { load, lookOf, sameName, update } from '../lib/settings.js';
import { adopt, evicted, keyOf, plan, siteOf } from '../lib/sort.js';

const MINUTE = 60000;
const UNDO_FOR = 10 * MINUTE;

// What Accolade knows about the open tabs. The browser keeps this in memory and
// drops it when it quits, because tabs and groups have other ids after that.
const nothing = () => ({
  owned: {}, //   group: what it is for, "topic:code" or "site:example.org"
  looks: {}, //   group: the name and colour it had when Accolade last looked
  made: {}, //    group: true if Accolade made it, and the user did not
  at: {}, //      tab: the group it was in when Accolade last looked
  held: {}, //    tab: the site it was on when the user moved it by hand
  waiting: {}, // tab: the site it was on when it was told to wait for the button
  seen: {}, //    group: when somebody last used it
  using: [], //   the groups in use right now
  undo: {}, //    window: how its strip was before the button was pressed
});

let state;
let last = Promise.resolve();
const save = () => chrome.storage.session.set({ state });

export function queue(job) {
  const run = last.then(async () => {
    if (!state) state = (await chrome.storage.session.get('state')).state;
    if (!state) await begin().catch((error) => { state = undefined; throw error; }); // the next job tries again
    try { return await job(); } finally { await save(); }
  });
  last = run.catch(() => {});
  return run;
}

// Chrome refuses changes while a tab is being dragged, and a tab can close at any
// moment. Jobs look at the strip again each time, so trying again is safe.
async function stubborn(job) {
  for (let left = 10; ; left -= 1) {
    try { return await job(); } catch (error) { if (!left) throw error; }
    await new Promise((done) => setTimeout(done, 200));
  }
}

// Sorts a window once it has been quiet for a moment. A page that keeps changing its
// address can put that off for three seconds, a name that is being typed for longer.
const due = new Map(); //   window: the timer, and since when it is wanted
const typed = new Map(); // window: when a letter was last typed in the name of a group
export function soon(windowId, delay = 600, tries = 30) {
  const now = performance.now();
  const { timer, since = now } = due.get(windowId) ?? {};
  clearTimeout(timer);
  const at = Math.max(Math.min(now + delay, since + 3000), (typed.get(windowId) ?? -Infinity) + 1500);
  due.set(windowId, { since, timer: setTimeout(() => {
    due.delete(windowId);
    queue(() => sort(windowId)).catch(() => { if (tries && !due.has(windowId)) soon(windowId, 1000, tries - 1); });
  }, at - now) });
}

// Closed tabs and groups that the user opens again. Chrome does not say that they are
// old ones, but such a tab has its address from the start (a copy of a tab too, but that
// one has an opener), and such a group its whole name within moments.
const born = new Map(); // group: when it appeared
const again = { tabs: new Set(), groups: new Map() }; // groups with the name they came back with

export function tabCreated(tab) {
  if (siteOf(tab) && tab.openerTabId === undefined) again.tabs.add(tab.id);
  soon(tab.windowId);
}

export const groupCreated = ({ id }) => born.set(id, performance.now());

export function groupUpdated({ id, title, color, windowId }) {
  if (title && performance.now() - born.get(id) < 500) again.groups.set(id, title);
  if (title) born.delete(id);
  const known = state?.looks[id];
  if (known ? known.name === title && known.color === color : !title || state?.owned[id]) return; // folded, new, or named by Accolade
  typed.set(windowId, performance.now());
  soon(windowId);
}

const normalWindows = async () => (await chrome.windows.getAll({ windowTypes: ['normal'] })).map((w) => w.id);
const note = (tabIds, groupId) => { for (const id of tabIds) state.at[id] = groupId; };
const release = (groupId) => { delete state.owned[groupId]; delete state.looks[groupId]; }; // it is the user's own from now on
const mark = (tab) => (tab.url ? siteOf(tab) : ''); // empty while it loads for the first time: it can still end up anywhere

// The first job after an install, an update or a start of the browser. Tabs that
// are open already must not move by themselves. After an install that means all of
// them. Later it means those that would move now: Accolade had left them alone, so
// the user moved them by hand or never pressed the button.
async function begin() {
  state = nothing();
  const first = !(await chrome.storage.local.get('settings')).settings;
  const settings = first ? await update(() => {}) : await load();
  for (const windowId of await normalWindows()) stay(await look(windowId, settings, !first), { all: first });
}

// Tells the tabs that would move now to wait for the button, or all of them. Of the ones
// that were just reopened, those in a group were put there: only the user moves them.
function stay(strip, { all = false, reopened } = {}) {
  const tabs = strip.tabs.map((tab) => ({ ...tab, url: tab.url || tab.pendingUrl })); // it may still be loading
  const { join, create, leave } = plan({ ...strip, ...state, tabs });
  const moving = new Set([...join, ...create].flatMap((x) => x.tabIds).concat(leave));
  for (const tab of reopened ?? strip.tabs) {
    if (all || moving.has(tab.id)) state[reopened && tab.groupId !== -1 ? 'held' : 'waiting'][tab.id] = mark(tab);
  }
}

// Reads a window, and notes what the user changed by hand since the last time.
// `started` means that every group in it can be one that Accolade made earlier.
async function look(windowId, settings, started = false) {
  const tabs = await chrome.tabs.query({ windowId, windowType: 'normal' });
  const groups = tabs.length ? await chrome.tabGroups.query({ windowId }) : [];

  for (const group of groups) {
    const { id, title, color, shared } = group;
    const [key, known] = [state.owned[id], state.looks[id]];
    if (!key) continue;
    if (shared || !lookOf(key, settings)) { release(id); continue; } // other people see what is in it, or its topic was deleted
    if (!known || (known.name === title && known.color === color)) continue;
    const other = settings.topics.some((t) => key !== `topic:${t.id}` && sameName(t.name, title));
    if (known.name !== title && (other || !state.made[id])) { // it is not for this topic any more
      release(id);
      delete state.made[id];
    } else {
      state.looks[id] = { name: title, color };
      if (state.made[id]) settings = await learn(key, group, known) ?? settings;
    }
  }

  const old = ({ id, title }) => started || again.groups.get(id) === title;
  for (const { groupId, key, held } of adopt({ tabs, groups, owned: state.owned, settings, bySite: old })) {
    const group = groups.find((g) => g.id === groupId);
    state.owned[groupId] = key;
    state.looks[groupId] = { name: group.title, color: group.color };
    if (old(group)) state.made[groupId] = true;
    for (const tab of tabs) if (held.includes(tab.id)) state.held[tab.id] = mark(tab);
  }

  for (const tab of tabs) {
    const to = keyOf(tab.url, settings);
    for (const list of tab.url ? [state.held, state.waiting] : []) {
      if (list[tab.id] === '') list[tab.id] = siteOf(tab);
      else if (tab.id in list && to && list[tab.id] !== siteOf(tab)) delete list[tab.id]; // it went on to another site
    }
    const before = state.at[tab.id];
    state.at[tab.id] = tab.groupId;
    if (before === undefined || before === tab.groupId) continue;
    if (to?.key && to.key === state.owned[tab.groupId]) delete state.held[tab.id]; // put back where it belongs
    else state.held[tab.id] = mark(tab);
  }
  return { windowId, tabs, groups, settings };
}

// A name or colour the user gave a group in the tab strip becomes the topic's.
async function learn(key, group, known) {
  if ((await chrome.windows.get(group.windowId)).incognito) return null; // leaves no trace on the disk
  return update((settings) => {
    const topic = settings.topics.find((t) => key === `topic:${t.id}`);
    const name = group.title.trim();
    const taken = settings.topics.some((t) => t !== topic && sameName(t.name, name));
    const look = topic ?? (settings.looks[key.slice(key.indexOf(':') + 1)] ??= {});
    if (name && !taken && group.title !== known.name) look.name = name;
    if (group.color !== known.color) look.color = group.color;
  });
}

export async function sort(windowId) {
  const strip = await look(windowId, await load());
  const reopened = strip.tabs.filter((tab) => again.tabs.delete(tab.id));
  if (strip.settings.auto) {
    stay(strip, { reopened });
    await arrange(strip);
  } else {
    stay(strip);
  }
  await fold();
}

async function arrange(strip, all = false) {
  const { windowId, groups, settings } = strip;
  const { join, create, leave } = plan({ ...strip, ...state, all });
  if (leave.length) {
    await chrome.tabs.ungroup(leave);
    note(leave, -1);
  }
  for (const { groupId, tabIds } of join) {
    await chrome.tabs.group({ groupId, tabIds });
    note(tabIds, groupId);
    if (groups.find((g) => g.id === groupId).collapsed) await chrome.tabGroups.update(groupId, { collapsed: false });
  }
  for (const { key, tabIds } of create) {
    const groupId = await chrome.tabs.group({ createProperties: { windowId }, tabIds });
    note(tabIds, groupId);
    state.owned[groupId] = key;
    state.made[groupId] = true;
    await save(); // if Chrome stops the worker now, it still knows that this group needs a name
  }
  // Separate from the step above, so a group that could not be named is named next time.
  const now = await chrome.tabGroups.query({ windowId });
  for (const { id } of now) {
    if (!state.owned[id] || state.looks[id]) continue;
    const { name, color } = lookOf(state.owned[id], settings, now.filter((g) => g.id !== id).map((g) => g.color));
    await chrome.tabGroups.update(id, { title: name, color });
    state.looks[id] = { name, color };
  }
}

// Folds the groups nobody has used for a while, and sets the timer for the next one.
export async function fold() {
  const { auto, foldAfter } = await load();
  const now = Date.now();
  const tabs = await chrome.tabs.query({});
  const groups = await chrome.tabGroups.query({});
  forget(tabs, groups);

  const using = new Set(tabs.filter((t) => t.active || t.audible).map((t) => t.groupId));
  for (const id of [...state.using, ...using]) if (id !== -1) state.seen[id] = now; // in use, or just left
  state.using = [...using];

  let next = Infinity;
  for (const { id, collapsed } of groups) {
    if (collapsed) { delete state.seen[id]; continue; }
    if (!state.owned[id] || !auto || !foldAfter || using.has(id)) continue;
    const due = (state.seen[id] ??= now) + foldAfter * MINUTE;
    if (due > now) next = Math.min(next, due);
    else await chrome.tabGroups.update(id, { collapsed: true }).catch(() => { next = now + MINUTE; });
  }
  if (next < Infinity) await chrome.alarms.create('fold', { when: next });
  else await chrome.alarms.clear('fold');
}

function forget(tabs, groups) {
  const keep = (map, list) => {
    const ids = new Set(list.map((x) => String(x.id)));
    for (const id of Object.keys(map)) if (!ids.has(id)) delete map[id];
  };
  for (const map of [state.at, state.held, state.waiting]) keep(map, tabs);
  for (const map of [state.owned, state.looks, state.made, state.seen]) keep(map, groups);
  keep(state.undo, tabs.map((t) => ({ id: t.windowId })));
}

// A tab gets another id when it is put to sleep.
export async function renumber(now, before) {
  for (const was of [state, ...Object.values(state.undo)]) {
    for (const map of [was.at, was.held, was.waiting]) if (map && before in map) { map[now] = map[before]; delete map[before]; }
    for (const tab of was.tabs ?? []) if (tab.id === before) tab.id = now;
    if (was.grouped) was.grouped = was.grouped.map((id) => (id === before ? now : id));
  }
}

export async function showState() {
  const { auto } = await load();
  const icon = (size) => `/icons/${auto ? 'on' : 'off'}-${size}.png`;
  await chrome.action.setIcon({ path: { 16: icon(16), 32: icon(32), 48: icon(48) } });
  await chrome.action.setTitle({ title: auto ? 'Accolade' : 'Accolade (paused)' });
}

export async function applySettings(before, after) {
  if (before.auto !== after.auto) await showState();
  await stubborn(async () => {
    for (const { id, title, color, shared } of await chrome.tabGroups.query({})) {
      const [key, known] = [!shared && state.owned[id], state.looks[id]];
      const [was, is] = [key && lookOf(key, before), key && lookOf(key, after)];
      if (!was || !is || !known) continue;
      // Only what is new for this group. It can be the one that was renamed, and the user may still be typing.
      const change = {};
      if (was.name !== is.name && title === known.name && title !== is.name) change.title = is.name;
      if (was.color !== is.color && color === known.color && color !== is.color) change.color = is.color;
      if (!Object.keys(change).length) continue;
      const now = await chrome.tabGroups.update(id, change);
      state.looks[id] = { name: now.title, color: now.color };
    }
  });
  for (const windowId of await normalWindows()) {
    if (after.auto) {
      await stubborn(async () => {
        const { tabs } = await look(windowId, after);
        const ids = evicted({ tabs, owned: state.owned, before, after });
        if (ids.length) await chrome.tabs.ungroup(ids);
        note(ids, -1);
      });
    }
    soon(windowId, 0);
  }
}

// What the popup shows.
export async function view({ windowId }) {
  const strip = await look(windowId, await load());
  const { tabs, groups, settings } = strip;
  const { join, create } = plan({ ...strip, ...state, all: true });
  const show = (list) => list.map(({ id, title, url, pendingUrl, active }) => ({ id, title, url: url || pendingUrl, active }));
  const undo = state.undo[windowId];
  return {
    auto: settings.auto,
    total: tabs.length,
    pinned: show(tabs.filter((t) => t.pinned)),
    groups: groups
      .map(({ id, title, color, collapsed }) => ({ id, name: title, color, collapsed, tabs: show(tabs.filter((t) => t.groupId === id)) }))
      .sort((a, b) => tabs.findIndex((t) => t.groupId === a.id) - tabs.findIndex((t) => t.groupId === b.id)),
    loose: show(tabs.filter((t) => !t.pinned && t.groupId === -1)),
    canGroup: [...join, ...create].reduce((sum, x) => sum + x.tabIds.length, 0),
    undo: undo && Date.now() - undo.when < UNDO_FOR ? undo.grouped.length : 0,
  };
}

// Switching Automatic on moves nothing: what was opened meanwhile waits for the button.
export async function auto({ on }) {
  if (on) for (const windowId of await normalWindows()) stay(await look(windowId, await load()));
  await update((settings) => { settings.auto = on; });
}

// The button: groups what can be grouped, puts loose tabs last, and folds all but
// the current group.
export async function group({ windowId }) {
  const { tabs, groups } = await look(windowId, await load());
  const was = {
    when: Date.now(),
    tabs: tabs.map(({ id, groupId }) => ({ id, groupId })),
    groups: groups.map(({ id, title, color, collapsed }) => ({ id, title, color, collapsed, key: state.owned[id], made: state.made[id] })),
    held: { ...state.held },
    waiting: { ...state.waiting },
  };
  await stubborn(async () => arrange(await look(windowId, await load()), true));
  await stubborn(async () => {
    const now = await chrome.tabs.query({ windowId });
    const loose = now.filter((t) => t.groupId === -1 && !t.pinned && !isSplit(t)).map((t) => t.id);
    if (loose.length) await chrome.tabs.move(loose, { index: -1 });
    const current = now.find((t) => t.active)?.groupId;
    for (const { id } of await chrome.tabGroups.query({ windowId, collapsed: false })) {
      if (state.owned[id] && id !== current) await chrome.tabGroups.update(id, { collapsed: true });
    }
  });
  const before = new Map(was.tabs.map((t) => [t.id, t.groupId]));
  const now = await chrome.tabs.query({ windowId });
  was.grouped = now.filter((t) => t.groupId !== -1 && before.has(t.id) && t.groupId !== before.get(t.id)).map((t) => t.id);
  state.undo[windowId] = was;
  for (const { id, groupId } of now) {
    delete state.waiting[id];
    if (groupId === -1 || was.grouped.includes(id)) delete state.held[id];
  }
  await fold();
  return view({ windowId });
}

export async function undo({ windowId }) {
  const was = state.undo[windowId];
  if (was) {
    await stubborn(() => restore(windowId, was));
    delete state.undo[windowId];
    const now = await chrome.tabs.query({ windowId });
    for (const tab of now) {
      state.at[tab.id] = tab.groupId;
      if (!was.tabs.some((t) => t.id === tab.id)) continue;
      for (const list of ['held', 'waiting']) {
        if (tab.id in was[list]) state[list][tab.id] = was[list][tab.id];
        else delete state[list][tab.id];
      }
      if (was.grouped.includes(tab.id)) state.waiting[tab.id] = mark(tab); // or they would be grouped again at once
    }
    await fold();
  }
  return view({ windowId });
}

async function restore(windowId, was) {
  const now = await chrome.tabs.query({ windowId });
  const before = (tab) => was.tabs.find((t) => t.id === tab.id)?.groupId;
  // The halves of a split view are always in the same group. If they were not, it was made since, and stays where it is.
  const torn = (tab) => isSplit(tab) && now.some((t) => t.splitViewId === tab.splitViewId && before(t) !== before(tab));
  const tabs = was.tabs.map((t) => now.find((n) => n.id === t.id)).filter((t) => t && !t.pinned && !torn(t));

  const loose = tabs.filter((t) => before(t) === -1 && t.groupId !== -1).map((t) => t.id);
  if (loose.length) await chrome.tabs.ungroup(loose);

  for (const g of was.groups) {
    const exists = (await chrome.tabGroups.query({ windowId })).some((x) => x.id === g.id);
    const inside = tabs.filter((t) => before(t) === g.id);
    const missing = inside.filter((t) => t.groupId !== g.id).map((t) => t.id);
    if (!exists && !missing.length) continue; // all its tabs were closed
    g.gone ||= !exists;
    if (missing.length) {
      const id = await chrome.tabs.group({ tabIds: missing, ...(exists ? { groupId: g.id } : { createProperties: { windowId } }) });
      for (const t of was.tabs) if (t.groupId === g.id) t.groupId = id;
      g.id = id;
    }
    // A group that is still there keeps the name and colour it has now.
    const { id, title, color, key, made } = g;
    const collapsed = g.collapsed && !inside.some((t) => t.active);
    if (g.gone) await chrome.tabGroups.update(id, { title, color, collapsed });
    else if (key) await chrome.tabGroups.update(id, { collapsed });
    if (g.gone && key) { state.owned[id] = key; state.looks[id] = { name: title, color }; }
    if (g.gone && made) state.made[id] = true;
  }

  for (const { group, tab, index } of stepsBack(await chrome.tabs.query({ windowId }), was.tabs.map((t) => t.id))) {
    await (group === undefined ? chrome.tabs.move(tab, { index }) : chrome.tabGroups.move(group, { index }));
  }
}
