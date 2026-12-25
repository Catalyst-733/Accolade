// Tells the engine what happened in the browser.

import { clean } from '../lib/settings.js';
import { applySettings, auto, fold, group, groupCreated, groupUpdated, queue, renumber, showState, soon, tabCreated, undo, view } from './engine.js';

queue(showState); // each time Chrome starts this worker, also when the extension is turned on again
chrome.runtime.onStartup.addListener(() => {}); // so that Chrome starts it as soon as it opens

chrome.tabs.onCreated.addListener(tabCreated);
chrome.tabs.onUpdated.addListener((id, change, tab) => {
  if ('url' in change || 'groupId' in change || 'pinned' in change) soon(tab.windowId);
});
chrome.tabs.onAttached.addListener((id, { newWindowId }) => soon(newWindowId));
chrome.tabs.onReplaced.addListener((now, before) => queue(() => renumber(now, before)));
chrome.tabs.onActivated.addListener(() => queue(fold));

chrome.tabGroups.onCreated.addListener(groupCreated);
chrome.tabGroups.onUpdated.addListener((group) => {
  queue(fold);
  groupUpdated(group);
});
chrome.alarms.onAlarm.addListener(() => queue(fold));

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local' || !changes.settings) return;
  const { oldValue, newValue } = changes.settings;
  if (oldValue) queue(() => applySettings(clean(oldValue), clean(newValue)));
});

const answers = { view, group, undo, auto };
chrome.runtime.onMessage.addListener((message, sender, reply) => {
  queue(() => answers[message.do](message)).then(reply, (error) => reply({ error: error.message }));
  return true;
});
