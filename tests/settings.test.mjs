import assert from 'node:assert/strict';
import { test } from 'node:test';
import { clean, lookOf, takeBack } from '../extension/lib/settings.js';
import { cleanSite } from '../extension/lib/sites.js';
import { COLORS, NEUTRAL, TOPICS } from '../extension/lib/topics.js';

test('a new install is automatic, starts groups at 2 tabs and folds after 15 minutes', () => {
  const s = clean(undefined);
  assert.deepEqual([s.auto, s.min, s.foldAfter, s.never, s.looks], [true, 2, 15, [], {}]);
  assert.deepEqual(s.topics, TOPICS);
  assert.notEqual(s.topics, TOPICS, 'the built-in list must not be shared');
});

test('the built-in topics are sound', () => {
  assert.deepEqual([...COLORS].sort(), ['blue', 'cyan', 'green', 'grey', 'orange', 'pink', 'purple', 'red', 'yellow']);
  assert.equal(new Set(TOPICS.map((t) => t.color)).size, TOPICS.length, 'each topic has its own colour');
  const all = [...TOPICS.flatMap((t) => t.sites), ...NEUTRAL];
  assert.deepEqual(all.filter((s, i) => all.indexOf(s) !== i), [], 'no site is listed twice');
  assert.deepEqual(all.filter((s) => cleanSite(s) !== s), [], 'every entry is written the clean way');
});

test('damaged saved settings fall back one by one, and good ones survive', () => {
  const s = clean({
    auto: 'yes', min: 99, foldAfter: 5, never: ['ikea.com', 7, 'not a site'],
    topics: [
      { id: 'a', name: ' Games ', color: 'red', sites: ['lichess.org', 'chess.com', 'chess.com'] },
      { id: 'a', name: 'Twin', color: 'red', sites: [] },
      { id: 'b', name: '', color: 'red', sites: [] },
      { id: 'c', name: 'Art', color: 'mauve', sites: ['lichess.org', 'moma.org'] },
      null,
    ],
    looks: { 'example.org': { name: 'Mine', color: 'pink' }, 'x.org': { name: 3, color: 'mauve' }, 'y.org': null },
  });
  assert.deepEqual([s.auto, s.min, s.foldAfter, s.never], [true, 2, 5, ['ikea.com']]);
  assert.deepEqual(s.topics, [
    { id: 'a', name: 'Games', color: 'red', sites: ['lichess.org', 'chess.com'] },
    { id: 'c', name: 'Art', color: 'grey', sites: ['moma.org'] },
  ]);
  assert.deepEqual(s.looks, { 'example.org': { name: 'Mine', color: 'pink' } });
});

test('someone who deleted every topic keeps an empty list', () => assert.deepEqual(clean({ topics: [] }).topics, []));

test('a group looks like its topic, or like its site', () => {
  const s = clean({ looks: { 'mine.org': { name: 'Club', color: 'pink' } } });
  assert.deepEqual(lookOf('topic:code', s), { name: 'Code', color: 'blue' });
  assert.equal(lookOf('topic:gone', s), null);
  assert.deepEqual(lookOf('site:mine.org', s), { name: 'Club', color: 'pink' });
  const first = lookOf('site:example.org', s);
  assert.equal(first.name, 'Example');
  assert.deepEqual(lookOf('site:example.org', s), first, 'the colour is always the same');
  assert.notEqual(lookOf('site:example.org', s, [first.color]).color, first.color, 'unless it is taken');
  assert.deepEqual(lookOf('site:example.org', s, COLORS), first, 'or everything is taken');
});

test("a site's group never has the name of a topic", () => {
  assert.equal(lookOf('site:code.org', clean()).name, 'code.org');
  assert.equal(lookOf('site:code.org', clean({ topics: [] })).name, 'Code');
});

// what is left after `edit`, then `later`, and then taking `edit` back
const undone = (edit, later = () => {}) => {
  const [before, after] = [clean(), clean()];
  edit(after);
  const now = structuredClone(after);
  later(now);
  takeBack(now, before, after);
  return now;
};
const topic = (s, id) => s.topics.find((t) => t.id === id);
const drop = (id) => (s) => { s.topics = s.topics.filter((t) => t.id !== id); };
const move = (site, id) => (s) => {
  for (const t of s.topics) t.sites = t.sites.filter((x) => x !== site);
  topic(s, id).sites.unshift(site);
};

test('a change can be taken back, whatever it was', () => {
  const edits = [
    drop('music'), move('github.com', 'study'), move('example.org', 'study'),
    (s) => { s.never.push('gitlab.com'); topic(s, 'code').sites = topic(s, 'code').sites.filter((x) => x !== 'gitlab.com'); },
    (s) => { topic(s, 'code').sites.splice(3, 1); },
    (s) => { s.topics = [{ id: 'mine', name: 'Mine', color: 'red', sites: ['github.com', 'example.org'] }]; },
  ];
  for (const edit of edits) assert.deepEqual(undone(edit), clean(), String(edit));
});

test('taking a change back leaves alone what was changed since', () => {
  let s = undone(drop('music'), (now) => { topic(now, 'code').name = 'Dev'; move('lichess.org', 'social')(now); now.min = 4; });
  assert.deepEqual(s.topics.map((t) => t.name), clean().topics.map((t) => (t.id === 'code' ? 'Dev' : t.name)));
  assert.deepEqual([topic(s, 'social').sites[0], s.min], ['lichess.org', 4]);
  s = undone(move('github.com', 'study'), move('github.com', 'work'));
  assert.deepEqual(['code', 'study', 'work'].map((id) => topic(s, id).sites.includes('github.com')), [false, false, true]);
  s = undone(drop('code'), move('github.com', 'study'));
  assert.deepEqual(['code', 'study'].map((id) => topic(s, id).sites.includes('github.com')), [false, true]);
  s = undone(move('github.com', 'study'), drop('code'));
  assert.deepEqual([topic(s, 'code'), topic(s, 'study').sites.includes('github.com')], [undefined, true], 'there is nowhere to put it back');
  s = undone((now) => { topic(now, 'code').name = 'A'; topic(now, 'code').color = 'red'; }, (now) => { topic(now, 'code').name = 'B'; });
  assert.deepEqual([topic(s, 'code').name, topic(s, 'code').color], ['B', 'blue']);
});
