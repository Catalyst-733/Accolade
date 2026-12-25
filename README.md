# Accolade

Sorts your Chrome tabs into groups by topic, by itself.

![A Chrome window with 23 mixed tabs. One click on Accolade's button sorts them into the groups Code, Video, Study, Shopping and Travel. Two new tabs then move to their group by themselves, and the groups fold up again when they are not used.](docs/demo.gif)

## Install

1. On this page, press **Code**, then **Download ZIP**. Unzip it into a folder that can stay where it is, because Chrome reads the extension from there every time it starts.
2. Open `chrome://extensions`, switch on **Developer mode** at the top right, press **Load unpacked** and choose the `extension` folder. Leave Developer mode on: without it, Chrome switches Accolade off.
3. Press the puzzle piece next to the address bar and pin Accolade.

New tabs are sorted from now on. The tabs you already had open wait until you open Accolade and press **Group tabs**. **Undo** puts them back.

## Two Chrome settings to change

Chrome keeps a copy of every tab group, whoever makes it. With automatic groups those copies add up.

- In `chrome://settings/appearance`, switch off **Automatically pin new tab groups created on any device to the bookmarks bar**. Otherwise every group also gets a button there.
- In `chrome://settings/onStartup`, choose **Continue where you left off**. Otherwise Chrome keeps one more copy of each group every time you start it.

When you close the last tab of a group, Chrome asks whether to delete the group. Tick **Don't ask again**.

## What it does

- Every site on its list belongs to a topic: Code, Study, Work, Video, Music, Social, Shopping, Travel or Reading. A group starts when two of its tabs are open.
- A site that is not on the list gets a group of its own, also from two tabs. If you open it from a topic group, it stays in that group.
- A group you have not used for 15 minutes folds up. Groups that play sound stay open.
- It leaves alone: pinned tabs, split views, groups you made yourself, groups you share with other people, and a tab you moved by hand, until that tab goes to another site.
- Tabs that come back after a restart, or that you reopen, stay where they were.
- Rename or recolour a group in the tab strip and it keeps that name and colour. A group you give the name of a topic becomes that topic's group.
- **Automatic** in the popup pauses it. The icon is grey while it is paused.

Is a site in the wrong group? Open **Settings**, type the site, choose where it goes and press **Save**. Open tabs follow at once. If you delete a topic there, its open group stays and is yours from then on.

Accolade sends nothing anywhere. Its settings stay on your computer, and it cannot contact any website. Chrome itself may sync your tab groups to your other devices, as it does with groups you make by hand.

## Changing it

There is nothing to build: edit the files in `extension/`, then press the round arrow on Accolade's card in `chrome://extensions`. [docs/design.md](docs/design.md) says how it is meant to behave and how to run the tests.
