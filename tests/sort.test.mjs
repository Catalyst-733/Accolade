import assert from 'node:assert/strict';
import { test } from 'node:test';
import { clean } from '../extension/lib/settings.js';
import { adopt, evicted, keyOf, plan } from '../extension/lib/sort.js';

// strip('github.com', 'youtube.com@7') is a window with a loose tab (id 1) and a tab in group 7 (id 2).
const strip = (...list) => list.map((text, i) => {
  const [url, group] = text.split('@');
  return { id: i + 1, url: url.includes(':') ? url : `https://${url}`, groupId: group ? Number(group) : -1, pinned: false };
});
const CODE = 'topic:code', VIDEO = 'topic:video', EXAMPLE = 'site:example.org';
const sorted = (tabs, more = {}) => {
  const { settings = {}, ...rest } = more;
  const p = plan({ tabs, owned: {}, held: {}, waiting: {}, settings: clean(settings), ...rest });
  return Object.fromEntries(Object.entries(p).filter(([, list]) => list.length));
};
const NOTHING = {};

test('a listed site has a topic, any other site stands for itself', () => {
  const s = clean({ never: ['calendar.google.com'] });
  assert.deepEqual(keyOf('https://gist.github.com/x', s), { key: CODE, listed: true });
  assert.deepEqual(keyOf('https://music.youtube.com/', s), { key: 'topic:music', listed: true });
  assert.deepEqual(keyOf('https://www.google.fr/maps/@1,2', s), { key: 'topic:travel', listed: true });
  assert.deepEqual(keyOf('https://shop.example.org/', s), { key: EXAMPLE, listed: false });
  assert.equal(keyOf('https://calendar.google.com/', s), 'never');
  for (const url of ['chrome://newtab/', 'https://www.google.com/search?q=x', 'https://accounts.google.com/signin',
    'https://login.my-school.fr/cas', 'https://t.co/abc', 'https://l.facebook.com/l.php', 'https://www.youtube.com/redirect?q=x'])
    assert.equal(keyOf(url, s), null, url);
});

test('two tabs on one topic start a group, in the order they stand', () => {
  assert.deepEqual(sorted(strip('github.com', 'ikea.com', 'gitlab.com')), { create: [{ key: CODE, tabIds: [1, 3] }] });
});

test('one tab alone stays loose', () => assert.deepEqual(sorted(strip('github.com', 'ikea.com', 'youtube.com')), NOTHING));

test('the number of tabs that starts a group can be raised', () => {
  const settings = { min: 3 };
  assert.deepEqual(sorted(strip('github.com', 'gitlab.com'), { settings }), NOTHING);
  assert.deepEqual(sorted(strip('github.com', 'gitlab.com', 'npmjs.com'), { settings }), { create: [{ key: CODE, tabIds: [1, 2, 3] }] });
});

test('a single tab joins a group that is already there', () => {
  assert.deepEqual(sorted(strip('github.com@7', 'gitlab.com'), { owned: { 7: CODE } }), { join: [{ groupId: 7, tabIds: [2] }] });
});

test('tabs of one unlisted site get their own group, different sites do not', () => {
  assert.deepEqual(sorted(strip('example.org', 'shop.example.org/x', 'other.dev')), { create: [{ key: EXAMPLE, tabIds: [1, 2] }] });
});

test('a tab whose page has not answered yet stays, because its address can still change', () => {
  const tabs = strip('github.com', 'gitlab.com');
  tabs[1] = { ...tabs[1], url: '', pendingUrl: tabs[1].url };
  assert.deepEqual(sorted(tabs), NOTHING);
});

test('pinned tabs, split views, browser pages and searches are not moved', () => {
  const tabs = strip('github.com', 'github.com/2', 'chrome://settings', 'chrome://settings', 'www.google.com/search', 'www.google.com/search', 'gitlab.com');
  tabs[0].pinned = true;
  tabs[1].splitViewId = 4;
  tabs[6].splitViewId = -1;
  assert.deepEqual(sorted(tabs), NOTHING);
});

test("the user's own groups are neither emptied nor filled", () => {
  assert.deepEqual(sorted(strip('github.com@9', 'gitlab.com', 'npmjs.com')), { create: [{ key: CODE, tabIds: [2, 3] }] });
  assert.deepEqual(sorted(strip('github.com@9', 'gitlab.com'), { all: true }), NOTHING);
});

test('a tab that goes to another topic moves there if it can', () => {
  const owned = { 7: CODE, 8: VIDEO };
  assert.deepEqual(sorted(strip('youtube.com@7', 'github.com@7', 'twitch.tv@8'), { owned }), { join: [{ groupId: 8, tabIds: [1] }] });
  assert.deepEqual(sorted(strip('youtube.com@7', 'github.com@7', 'twitch.tv'), { owned }), { create: [{ key: VIDEO, tabIds: [1, 3] }] });
  assert.deepEqual(sorted(strip('youtube.com@7', 'github.com@7'), { owned }), NOTHING, 'and stays if it cannot');
});

test('an unlisted page opened from a topic stays with it', () => {
  const owned = { 7: CODE, 8: 'site:blog.dev' };
  assert.deepEqual(sorted(strip('github.com@7', 'blog.dev/1@7', 'blog.dev/2@7'), { owned }), NOTHING);
  assert.deepEqual(sorted(strip('github.com@7', 'blog.dev/1@7', 'blog.dev/2@8'), { owned }), NOTHING);
});

test('a tab that leaves the site leaves the group of that site', () => {
  const owned = { 7: CODE, 8: EXAMPLE };
  assert.deepEqual(sorted(strip('example.org@8', 'other.dev@8'), { owned }), { leave: [2] });
  assert.deepEqual(sorted(strip('example.org@8', 'youtube.com@8'), { owned }), { leave: [2] });
  assert.deepEqual(sorted(strip('example.org@8', 'github.com@8', 'gitlab.com@7'), { owned }), { join: [{ groupId: 7, tabIds: [2] }] });
  assert.deepEqual(sorted(strip('example.org@8', 'www.google.com/search@8'), { owned }), NOTHING, 'a search is only on the way');
});

test('sites on the never list are not grouped, and leave the group they were in', () => {
  const settings = { never: ['github.com'] };
  assert.deepEqual(sorted(strip('github.com', 'github.com/2', 'gitlab.com'), { settings }), NOTHING);
  assert.deepEqual(sorted(strip('github.com@7', 'gitlab.com@7'), { settings, owned: { 7: CODE } }), { leave: [1] });
  assert.deepEqual(sorted(strip('github.com@9', 'gitlab.com@9'), { settings }), NOTHING, "but not the user's own group");
});

test('a narrow entry beats a wide one', () => {
  const settings = { never: ['google.com'] };
  assert.deepEqual(sorted(strip('www.google.com/maps/a', 'www.google.com/maps/b'), { settings }), { create: [{ key: 'topic:travel', tabIds: [1, 2] }] });
});

test('a tab moved by hand is left there until it goes to another site', () => {
  const tabs = strip('github.com', 'gitlab.com', 'npmjs.com');
  assert.deepEqual(sorted(tabs, { held: { 1: 'github.com' } }), { create: [{ key: CODE, tabIds: [2, 3] }] });
  assert.deepEqual(sorted(tabs, { held: { 1: 'ikea.com' } }), { create: [{ key: CODE, tabIds: [1, 2, 3] }] });
  assert.deepEqual(sorted(tabs, { held: { 1: 'github.com' }, all: true }), { create: [{ key: CODE, tabIds: [1, 2, 3] }] }, 'the button takes loose ones');
  const placed = { owned: { 7: CODE, 8: VIDEO }, held: { 1: 'youtube.com' }, all: true };
  assert.deepEqual(sorted(strip('youtube.com@7', 'github.com@7', 'twitch.tv@8'), placed), NOTHING, 'but not ones placed in a group');
});

test('tabs that were already open wait for the button', () => {
  const tabs = strip('github.com/new-page', 'gitlab.com');
  const waiting = { 1: 'github.com' };
  assert.deepEqual(sorted(tabs, { waiting }), NOTHING);
  assert.deepEqual(sorted(tabs, { waiting, all: true }), { create: [{ key: CODE, tabIds: [1, 2] }] });
});

test('after a restart, groups are recognised by name, and what is in them stays', () => {
  const tabs = strip('github.com@7', 'youtube.com@7', 'example.org@8', 'other.dev@8', 'ikea.com@9', 'ikea.com@10');
  const groups = [{ id: 7, title: ' code ' }, { id: 8, title: 'Example' }, { id: 9, title: 'Flat' }, { id: 10, title: '' }];
  assert.deepEqual(adopt({ tabs, groups, owned: {}, settings: clean(), bySite: () => true }), [
    { groupId: 7, key: CODE, held: [2] },
    { groupId: 8, key: EXAMPLE, held: [4] },
  ]);
  tabs[1] = { ...tabs[1], url: '', pendingUrl: tabs[1].url };
  assert.deepEqual(adopt({ tabs, groups, owned: {}, settings: clean() }), [{ groupId: 7, key: CODE, held: [2] }], 'also while they are loading');
});

test('a group is recognised by the name of a site only if it can be an old one', () => {
  const tabs = strip('example.org@7', 'other.dev@7', 'example.org@8');
  const groups = [{ id: 7, title: 'Example' }, { id: 8, title: 'Example' }];
  const adopted = (more) => adopt({ tabs, groups, owned: {}, settings: clean(), ...more }).map((a) => a.groupId);
  assert.deepEqual(adopted(), []);
  assert.deepEqual(adopted({ bySite: (group) => group.id === 8 }), [8]);
});

test('a window never gets two groups for one topic', () => {
  const tabs = strip('github.com@7', 'gitlab.com@8', 'npmjs.com@9');
  const groups = [{ id: 7, title: 'Code' }, { id: 8, title: 'Code' }, { id: 9, title: 'Code' }];
  assert.deepEqual(adopt({ tabs, groups, owned: { 8: CODE }, settings: clean() }), []);
  assert.deepEqual(adopt({ tabs, groups, owned: {}, settings: clean() }).map((a) => a.groupId), [7]);
});

test('a group shared with other people is never used', () => {
  const groups = [{ id: 7, title: 'Code', shared: true }, { id: 8, title: 'Code', shared: false }];
  assert.deepEqual(adopt({ tabs: strip('github.com@7', 'gitlab.com@8'), groups, owned: {}, settings: clean() }).map((a) => a.groupId), [8]);
});

test('editing the topics moves out the tabs that no longer belong, but a deleted topic leaves its group', () => {
  const before = clean();
  const after = clean();
  after.topics = after.topics.filter((t) => t.id !== 'video');
  after.topics.find((t) => t.id === 'code').sites = ['gitlab.com'];
  const tabs = strip('github.com@7', 'gitlab.com@7', 'blog.dev@7', 'youtube.com@8', 'www.google.com/search@8', 'github.com@9', 'github.com');
  assert.deepEqual(evicted({ tabs, owned: { 7: CODE, 8: VIDEO }, before, after }), [1]);
  assert.deepEqual(evicted({ tabs, owned: { 7: CODE, 8: VIDEO }, before, after: before }), []);
});
