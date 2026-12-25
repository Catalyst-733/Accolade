import assert from 'node:assert/strict';
import { test } from 'node:test';
import { stepsBack } from '../extension/lib/order.js';

// strip('a b(c d) e|f') has the loose tabs a and e, c and d in group b, and e and f side by side in a split view.
const strip = (text) => {
  const tabs = [];
  let groupId = -1;
  for (const [, open, id, split, close] of text.matchAll(/(?:(\w+)\()?(\^?\w+)(\|)?(\))?/g)) {
    if (open) groupId = open;
    const before = tabs.at(-1);
    tabs.push({ id: id.replace('^', ''), groupId, pinned: id.startsWith('^'), splitViewId: before?.joined ? before.splitViewId : split ? tabs.length : -1, joined: !!split });
    if (close) groupId = -1;
  }
  return tabs;
};
const text = (tabs) => tabs.map((t, i) => (t.groupId !== -1 && tabs[i - 1]?.groupId !== t.groupId ? `${t.groupId}(` : '') + (t.pinned ? '^' : '') + t.id
  + (t.splitViewId !== -1 && tabs[i + 1]?.splitViewId === t.splitViewId ? '|' : ' ')
  + (t.groupId !== -1 && tabs[i + 1]?.groupId !== t.groupId ? ')' : '')).join('').replaceAll(' )', ') ').trim();

// Does what Chrome does, and fails where Chrome would end a split view or refuse.
const apply = (tabs, steps) => steps.reduce((now, { tab, group, index }) => {
  const moving = now.filter((t) => (group ? t.groupId === group : t.id === tab));
  assert.ok(moving.length, 'it is there');
  if (tab) assert.equal(moving[0].splitViewId, -1, `${tab} is half of a split view`);
  const rest = now.filter((t) => !moving.includes(t));
  const to = index === -1 ? rest.length : index;
  const [left, right] = [rest[to - 1], rest[to]];
  if (left && right) {
    assert.ok(left.splitViewId === -1 || left.splitViewId !== right.splitViewId, 'nothing goes between the halves of a split view');
    assert.ok(left.groupId === -1 || left.groupId !== right.groupId || left.groupId === moving[0].groupId, 'nothing goes into a group');
  }
  if (tab && moving[0].groupId !== -1) assert.ok([left, right].some((t) => t?.groupId === moving[0].groupId), 'it stays in its group');
  return [...rest.slice(0, to), ...moving, ...rest.slice(to)];
}, tabs);
const back = (now, was) => text(apply(strip(now), stepsBack(strip(now), strip(was).map((t) => t.id))));

test('tabs and groups go back to where they were', () => {
  assert.equal(back('G(a c) b d', 'a b G(c) d'), 'G(a c) b d');
  assert.equal(back('^p G(b a) d c', '^p a b c d'), '^p G(a b) c d');
  assert.equal(back('H(d e) G(b c) a', 'a G(b c) H(e d)'), 'a G(b c) H(e d)');
  assert.deepEqual(stepsBack(strip('a G(b c) d'), ['a', 'b', 'c', 'd']), []);
});

test('tabs opened since go last, closed ones do not matter', () => {
  assert.equal(back('n G(b x a) m c', 'a b gone c'), 'G(a b x) c n m');
});

test('a split view stays whole, and gets its place back when others can make room', () => {
  assert.equal(back('G(a c) s|t b', 's|t a b G(c)'), 's|t G(a c) b');
  assert.equal(back('a s|t b c', 'c b s|t a'), 'c b s|t a');
  assert.equal(back('G(a s|t b)', 'G(b s|t a)'), 'G(b s|t a)');
  assert.equal(back('x G(s|t a) b', 'b G(a s|t) x'), 'b G(a s|t) x');
  assert.equal(back('s|t x u|v a', 'a u|v s|t x'), 'a s|t x u|v', 'two of them cannot change places');
  assert.equal(back('a b s|t', 's a b t'), 's|t a b', 'one that was made since stands where its first tab stood');
});

test('any order can be restored', () => {
  let seed = 7;
  const random = (n) => { seed = (seed * 48271) % 2147483647; return seed % n; };
  const shuffled = (list) => list.map((x) => [random(1e6), x]).sort((a, b) => a[0] - b[0]).map(([, x]) => x);
  for (let round = 0; round < 500; round += 1) {
    let n = 0;
    const some = (most, make) => Array.from({ length: random(most + 1) }, make);
    const tab = (more = {}) => ({ id: `t${n += 1}`, groupId: -1, pinned: false, splitViewId: -1, ...more });
    const pair = (more = {}) => { const splitViewId = n + 1; return [tab({ splitViewId, ...more }), tab({ splitViewId, ...more })]; };
    const pinned = some(2, () => tab({ pinned: true }));
    const groups = some(4, () => { const groupId = `g${n += 1}`; return [tab({ groupId }), ...some(4, () => tab({ groupId })), ...(random(3) ? [] : pair({ groupId }))]; });
    const blocks = [...groups, ...some(6, () => [tab()]), ...(random(2) ? [pair()] : [])];
    const inside = (block) => { // the same tabs in another order, with the halves of a split view together
      const halves = block.filter((t) => t.splitViewId !== -1);
      const others = shuffled([...block.filter((t) => t.splitViewId === -1).map((t) => [t]), ...(halves.length ? [halves] : [])]);
      return others.flat();
    };
    const was = [...pinned, ...shuffled(blocks).flatMap(inside)];
    const now = [...pinned, ...shuffled(blocks).flatMap(inside)];
    assert.equal(text(apply(now, stepsBack(now, was.map((t) => t.id)))), text(was));
  }
});
