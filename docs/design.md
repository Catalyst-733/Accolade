# Accolade: design

Look: the Figma file "Accolade, automatic tab groups".

**Shown to the user and approved on 2026-12-25:** the popup, the icon and the
name; topics from an editable list; unlisted sites get a group once two of their
tabs are open; automatic from the start; tabs already open wait for the button,
which can be undone; groups fold after 15 minutes without use; pinned tabs and
groups the user made are left alone; nothing leaves the computer.

**Everything else here was decided while building**, including the whole settings
page.

## Why

Tabs pile up faster than anyone can sort them. Accolade sorts them into
Chrome's own tab groups without being asked, so the strip stays readable.

## What it does

**Groups by topic.** A built-in list says which sites belong to which topic
(Code, Study, Video, ...). The list can be edited. A site on no list gets a
group of its own once enough of its tabs are open. A topic group also needs
that many tabs before it appears; the default is 2.

**Works by itself.** With Automatic on, a tab is sorted when its address
changes, once the window has been quiet for a moment. Tabs that were already open
when Accolade was installed, or that were opened while it was paused, wait for
the button. After a restart, and when the user reopens a tab or a window, tabs
that would have moved wait too, or stay in the group they are in: the user had
left them there. That ends when such a tab goes to a different site.

**Keeps a tab where its reader is.** An unlisted page opened from a topic group
stays in that group. A tab that goes to another topic moves only if that topic
has a group, or enough tabs to start one. Search, sign-in and short-link pages
never move a tab.

**Group button.** Groups everything in this window that can be grouped, moves
ungrouped tabs to the end, and folds every group except the current one. Undo
puts tabs, order and groups back as they were, but leaves alone what the user
renamed since, and never breaks up a split view. It is offered for 10 minutes.

**Folds what is idle.** A group nobody has used for 15 minutes folds. The time
can be changed or turned off. The current group never folds, nor one that plays
sound, and nothing folds while paused. A folded group opens when a tab joins it.

**Leaves alone:**
- pinned tabs
- groups the user made, unless the group has the same name as a topic, in
  which case it is used as that topic's group for as long as it has that name
- groups shared with other people, who would see every tab that is added
- a tab the user moved by hand, until it goes to a different site
- sites in the "No group" list
- tabs in a split view, and pages that are not websites

**Remembers names and colours.** Renaming or recolouring a group that Accolade
made changes the topic too, in every window, so the new name sticks. It waits
until the user has finished typing. With the name of another topic, the group
becomes that topic's group instead.

**Follows the settings.** Changing a topic's sites moves the tabs that are open.
Deleting a topic leaves its open group to the user. If the topic comes back, it
takes up the group again.

**Private.** Everything is stored on the computer. Which tabs are open is never
written to the disk; the settings are, and they name a site once its group was
renamed or recoloured. The extension's own rules (its content security policy)
stop it from contacting any website.

## Screens

- **Popup**: as approved. Header with the tab count and the Automatic switch,
  one row per group behind a brace, loose tabs, then Settings and the button.
  On a small screen only the list scrolls.
- **Settings**: the same brace layout. First a sentence, "[site] goes to
  [topic]", which also says where the site goes now. Then the topics with their
  sites, name and colour, the "No group" list, when a group starts, when it
  folds, and a button that restores the original topics. Changes are saved at
  once. What adds, moves or removes something can be undone.
- **Toolbar icon**: coloured when on, grey when paused.

## What Chrome adds

Chrome saves every tab group and, by default, pins it to the bookmarks bar.
Extensions cannot change that. If Chrome starts with an empty window each day,
one more saved copy of each group is left behind each day; with "Continue where
you left off" there is only ever one. Closing the last tab of a group by hand
brings up Chrome's own question. The README tells the user which settings to
change. (Measured in Chromium 159.)

## Ways considered for deciding a topic

1. **A site list on the computer (chosen).** Instant, private, predictable,
   easy to correct. Does not understand a page it has never heard of, which is
   why unlisted sites get their own group.
2. **An online AI model.** Understands any page, but sends every tab title to
   a server, costs money and is slow. Rejected.
3. **Chrome's on-device model.** Private, but needs a large download and
   recent hardware, and gives different answers for the same tab. Could be
   added later for unlisted sites.

## Not included

Syncing between computers, closing or suspending tabs, saved sessions,
browsers other than Chrome.

## Decided by the builder

Plain JavaScript modules, no build step, so the folder can be loaded into
Chrome as it is. Logic that needs no browser lives in `lib/` and is tested
with Node; everything else is tested in a real Chromium. `tests/reopen/` is a
tiny second extension that only the tests use, to press Ctrl+Shift+T.

## Working on it

There is nothing to build: edit `extension/`, then press the round arrow on
Accolade's card in `chrome://extensions`.

The tests need Node 22, `openssl` and Playwright with its Chromium. They start
real browsers, but every address is answered by a small server on the same
computer.

```bash
node --test tests/*.test.mjs
```
