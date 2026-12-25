// What the browser tests have in common.
import assert from 'node:assert/strict';
import { launch, wait } from './browser.mjs';

const EXTENSION = new URL('../extension', import.meta.url).pathname;

const short = (url) => url.replace(/^https:\/\/(www\.)?/, '').replace(/\/$/, '');

export const helpers = (b) => ({
  open: (...urls) => b.run(async (urls) => {
    const ids = [];
    for (const url of urls) ids.push((await chrome.tabs.create({ url: `https://${url}`, active: false })).id);
    return ids;
  }, urls),
  go: (id, url) => b.run(([id, url]) => chrome.tabs.update(id, { url: `https://${url}` }).then(() => {}), [id, url]),
  show: (id) => b.run((id) => chrome.tabs.update(id, { active: true }).then(() => {}), id),

  // Groups the way people make them: first the group, then its name, letter by letter.
  type: (id, text) => b.run(async ([id, text]) => {
    for (const letter of text) {
      await chrome.tabGroups.update(id, { title: (await chrome.tabGroups.get(id)).title + letter });
      await new Promise((done) => setTimeout(done, 40));
    }
  }, [id, text]),
  make: async (tabIds, name = '') => {
    const id = await b.run((tabIds) => chrome.tabs.group({ tabIds }), tabIds);
    await wait(700);
    await b.type(id, name);
    return id;
  },

  // One window as text: "Code(github.com gitlab.com) ikea.com". A folded group is
  // "Code-(...)", a pinned tab starts with ^, the current tab ends with * and one that
  // is loading for the first time with ~.
  strip: async (windowId) => {
    const { tabs, groups } = await b.run(async (w) => {
      const windowId = w ?? (await chrome.windows.getAll({ windowTypes: ['normal'] }))[0].id;
      return { tabs: await chrome.tabs.query({ windowId }), groups: await chrome.tabGroups.query({ windowId }) };
    }, windowId);
    const parts = [];
    const web = tabs.filter((tab) => /^https?:/.test(tab.url || tab.pendingUrl));
    web.forEach((tab, i) => {
      const text = (tab.pinned ? '^' : '') + short(tab.url || tab.pendingUrl) + (tab.active ? '*' : '') + (tab.url ? '' : '~');
      const g = groups.find((g) => g.id === tab.groupId);
      if (!g) parts.push(text);
      else if (web[i - 1]?.groupId === g.id) parts.push(`${parts.pop().slice(0, -1)} ${text})`);
      else parts.push(`${g.title}${g.collapsed ? '-' : ''}(${text})`);
    });
    return parts.join(' ');
  },
  becomes: async (expected, windowId) => {
    let now;
    for (let i = 0; i < 80; i++) {
      now = await b.strip(windowId);
      if (now === expected) return;
      await wait(100);
    }
    assert.equal(now, expected);
  },
  stays: async (expected, windowId) => {
    await b.becomes(expected, windowId);
    await wait(1300);
    assert.equal(await b.strip(windowId), expected);
  },

  // Buttons are pressed from an extension page, the way the popup does it.
  ask: async (message) => {
    if (!b.page || b.page.isClosed()) {
      b.page = await b.context.newPage();
      await b.page.goto(`chrome-extension://${b.id}/popup/popup.html`);
    }
    return b.page.evaluate(async (m) => {
      const [{ id }] = await chrome.windows.getAll({ windowTypes: ['normal'] });
      return chrome.runtime.sendMessage({ windowId: id, ...m });
    }, message);
  },

  settings: () => b.run(async () => (await chrome.storage.local.get('settings')).settings),
  edit: async (change) => {
    const settings = await b.settings();
    change(settings);
    await b.run((settings) => chrome.storage.local.set({ settings }), settings);
  },

  // Moves the clock forward from where it really is, and lets the folding timer ring.
  later: (minutes) => b.run(async (ms) => {
    const real = (self.realNow ??= Date.now.bind(Date));
    Date.now = () => real() + ms;
    await chrome.alarms.create('fold', { when: real() + 50 });
  }, minutes * 60000),
});

// Makes check(name, body): a test with a browser of its own, which also fails when
// the worker had an error nobody handled.
export const checker = (test) => (name, body, options) => test(name, { timeout: 60000 }, async () => {
  const b = await launch(EXTENSION, options);
  Object.assign(b, helpers(b));
  try {
    await body(b);
    assert.deepEqual(await b.problems(), [], 'the worker had errors');
  } finally {
    await b.close();
  }
});
