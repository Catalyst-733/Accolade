// What a real browser does too rarely to wait for.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { clean } from '../extension/lib/settings.js';

const area = (saved) => ({ saved, get: async () => structuredClone(saved), set: async (more) => { Object.assign(saved, structuredClone(more)); } });

test('a start that fails half-way is done again, so tabs that were open still wait', async () => {
  let failures = 1;
  const tab = (id, url) => ({ id, url, windowId: 1, groupId: -1, pinned: false });
  Object.defineProperty(globalThis, 'navigator', { value: { locks: { request: (name, job) => job() } } });
  globalThis.chrome = {
    storage: { session: area({}), local: area({ settings: clean({}) }) },
    windows: { getAll: async () => [{ id: 1 }] },
    tabs: { query: async () => { if (failures-- > 0) throw new Error('not ready yet'); return [tab(1, 'https://github.com/'), tab(2, 'https://gitlab.com/')]; } },
    tabGroups: { query: async () => [] },
  };
  const { queue } = await import('../extension/background/engine.js');
  await assert.rejects(queue(() => {}), /not ready yet/);
  await queue(() => {});
  assert.deepEqual(chrome.storage.session.saved.state.waiting, { 1: 'github.com', 2: 'gitlab.com' });
});
