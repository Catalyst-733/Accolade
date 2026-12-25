// The way back to an earlier order of the tabs, for Undo. Like sort.js it only says what
// to do: which tab or group goes to which place, one step after the other.
//
// Chrome ends a split view when one of its halves is moved or something is put between
// them. So a split view stays where it is, and what stands in its way goes to the end.

export const isSplit = (tab) => (tab.splitViewId ?? -1) !== -1;

// tabs are one window's tabs in order, already in the right groups. ids is the order
// that is wanted. Tabs that are not in it end up behind the others.
export function stepsBack(tabs, ids) {
  const order = [...tabs];
  const steps = [];

  // What moves as one: a split view, or a tab. Seen from outside, also a whole group.
  const alone = (tab) => (isSplit(tab) ? order.filter((t) => t.splitViewId === tab.splitViewId) : [tab]);
  const whole = (tab) => (tab.groupId === -1 ? alone(tab) : order.filter((t) => t.groupId === tab.groupId));

  // Puts blocks in their places from `index` on. Everything before `index` is final.
  function place(wanted, blockOf, index, end) {
    const move = (block, to) => {
      steps.push(blockOf === whole && block[0].groupId !== -1 ? { group: block[0].groupId, index: to } : { tab: block[0].id, index: to });
      order.splice(0, order.length, ...order.filter((t) => !block.includes(t)));
      order.splice(to === -1 ? order.length : to, 0, ...block);
    };
    const fixed = (block) => isSplit(block[0]) && !(blockOf === whole && block[0].groupId !== -1);
    const done = new Set();
    for (const tab of wanted) {
      if (done.has(tab)) continue;
      const block = blockOf(tab);
      for (const t of block) done.add(t);
      if (!fixed(block)) {
        if (order[index] !== block[0]) move(block, index);
      } else {
        while (order[index] !== block[0] && !fixed(blockOf(order[index]))) move(blockOf(order[index]), end);
        if (order[index] !== block[0]) continue; // behind another split view, and neither can move
      }
      index += block.length;
    }
  }

  const wanted = ids.map((id) => tabs.find((t) => t.id === id)).filter((t) => t && !t.pinned);
  place(wanted, whole, tabs.filter((t) => t.pinned).length, -1);
  for (const groupId of new Set(wanted.map((t) => t.groupId))) {
    if (groupId === -1) continue;
    const inside = order.filter((t) => t.groupId === groupId);
    const start = order.indexOf(inside[0]);
    place(wanted.filter((t) => t.groupId === groupId), alone, start, start + inside.length - 1);
  }
  return steps;
}
