# Accolade Implementation Plan

**Goal:** A Chrome extension that sorts tabs into Chrome's tab groups by topic, without being asked.

**Architecture:** Pure rules in `lib/` decide where tabs go. One background worker listens to Chrome, asks the rules, and makes the changes one at a time through a queue. The popup and the settings page only talk to the worker or to saved settings.

**Tech Stack:** Manifest V3, plain JavaScript modules, no build step. Tests: `node:test`, and Playwright with the installed Chromium.

**Spec:** `docs/design.md`

## Global Constraints

- Permissions, and no others: `tabs`, `tabGroups`, `storage`, `alarms`, `favicon`.
- No network requests from the extension; its content security policy (`default-src 'self'`) enforces that.
- Group colours are Chrome's nine: grey, blue, red, yellow, green, pink, purple, cyan, orange. Nothing else in the interface has a colour.
- Defaults: automatic on, a group starts at 2 tabs, a group folds after 15 minutes.
- Type: Alegreya Sans 500, 700, 800, shipped in the extension.
- Wording: sentence case, plain words, the button says "Group 21 tabs" and the result says "Grouped 21 tabs".

## What Chrome does (observed in Chromium 159)

- A link opened from a grouped tab is created already inside that group.
- `tabs.group` fails for the whole batch if one tab is gone, and gathers tabs at the first one's place.
- Putting the active tab in a folded group unfolds it. Folding the group that holds the active tab hides the active tab, so never do that.
- A tab joins a group at the edge it is nearest to: from the left it becomes the first, from the right the last.
- Putting a tab to sleep gives it another id (`onReplaced`). A group that moves to another window keeps its id.
- Moving a tab into the middle of a group makes it join the group. Moving whole blocks left to right is safe.
- After the extension is turned off and on again its worker runs, but gets no event for it.
- Chrome saves every group, pins it to the bookmarks bar by default, and asks before the last tab of a group is closed by hand. Extensions neither cause that question nor can avoid it.
- Nothing says that a tab was reopened, but in `onCreated` it already has its address and has no opener. A new tab has no address yet, a duplicate has an opener.
- A group is always created without a name. A reopened one gets its whole name within milliseconds, a typed one letter by letter.
- A split view survives being grouped, ungrouped or moved with its group. Moving one or both of its tabs, or a tab in between, ends it.

## Review Focus

1. Chrome refuses edits while the user drags a tab: retry, then finish the job.
2. A tab closes between deciding and grouping: the others are still grouped.
3. After a browser restart groups have new ids: reuse them, never make a second "Code".
4. An old tab that waits for the button goes to another page of the same site: it still waits.
5. A sign-in or search page on the way to somewhere: the tab does not jump out and back.

## Sorting rules

- `topic:<id>` when a listed site matches, else `site:<domain>`. The most specific entry wins. On a tie, "Never group" wins over topics.
- Search and sign-in pages are neutral: the tab stays wherever it is.
- A tab in a topic group that goes to an unlisted site stays there. A tab in a site group that leaves the site leaves the group.
- A tab moves to a listed topic only if that group exists or enough tabs are ready to start it.
- Groups are recognised by id during a session, and by name after a restart or when they are reopened. The name of a topic counts at any time, the name of an unlisted site does not: the user can have a group called that.

## Tasks

### Task 1: Sites, topics, settings
**Files:** `extension/lib/sites.js`, `topics.js`, `settings.js`; test `tests/sites.test.mjs`, `tests/settings.test.mjs`
**Produces:** `parse(url) → {host, path}|null`, `domainOf(host) → string`, `score(entry, place) → number` (0 is no match), `cleanSite(text) → string|null`, `nameOf(domain) → string`; `COLORS`, `TOPICS: {id,name,color,sites}[]`, `NEUTRAL`; `clean(raw) → {auto,min,foldAfter,topics,never,looks}`, `load()`, `update(change) → settings`, `lookOf(key, settings, taken=[]) → {name,color}|null`, `takeBack(settings, before, after)`
- [x] Tests: hosts with and without `www.`, `google.com/maps` but not `/mapsfoo`, `moodle.*`, `bbc.co.uk`, `me.github.io`, IP addresses, `localhost:3000`, pasted addresses, junk text; damaged saved settings fall back per field; no site is in two topics
- [x] Implement, run `node --test tests/*.test.mjs`, all pass

### Task 2: Where each tab goes
**Files:** `extension/lib/sort.js`, `order.js`; test `tests/sort.test.mjs`, `tests/order.test.mjs`
**Produces:** `keyOf(url, settings) → {key, listed}|'never'|null`, `adopt({tabs, groups, owned, settings, bySite}) → {groupId, key, held: id[]}[]`, `plan({tabs, owned, held, waiting, settings, all}) → {join: {groupId, tabIds}[], create: {key, tabIds}[], leave: id[]}`, `evicted({tabs, owned, before, after}) → id[]`, `stepsBack(tabs, ids) → {tab|group, index}[]` for Undo
- [x] Tests: one per sorting rule above, plus pinned, split view, user groups, held, waiting, `all`
- [x] Implement, all pass

### Task 3: Background
**Files:** `extension/background/engine.js`, `worker.js`; test `tests/browser.test.mjs`, `tests/engine.test.mjs`
**Produces:** messages `{do:'view'|'group'|'undo', windowId}` and `{do:'auto', on}`; `view → {auto, total, pinned, groups, loose, canGroup, undo}`
- [x] Tests in Chromium: every line of "What it does" in the spec, and every line of Review Focus
- [x] Implement, all pass

### Task 4: Popup and icons
**Files:** `extension/popup/*`, `lib/brace.js`, `lib/theme.css`, `icons/*`, `fonts/*`; test `tests/popup.test.mjs`
- [x] Tests: counts, folding, switching tabs, group then undo, pause, long names, 100 tabs, keyboard
- [x] Implement, compare screenshots with the approved design in light and dark

### Task 5: Settings page
**Files:** `extension/settings/*`; test `tests/settings-page.test.mjs`
- [x] Tests: add, remove and move a site, bad input, rename, recolour, delete and undo, restore, numbers, changes reach open tabs
- [x] Implement, look at it in light and dark, wide and narrow

### Task 6: Review and package
- [x] Independent review, fix what it finds, full run, check that no request leaves the extension
- [x] `README.md` with install steps, zip, load the unzipped copy in a fresh Chromium
