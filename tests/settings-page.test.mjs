// The settings page in a real Chromium.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { wait } from './browser.mjs';
import { checker } from './helpers.mjs';

const NAMES = ['Code', 'Study', 'Work', 'Video', 'Music', 'Social', 'Shopping', 'Travel', 'Reading'];

async function openSettings(b, size = { width: 1280, height: 900 }) {
  const page = await b.context.newPage();
  page.setDefaultTimeout(5000);
  await page.setViewportSize(size);
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') page.errors.push(m.text()); });
  await page.goto(`chrome-extension://${b.id}/settings/settings.html`);
  await page.locator('body[data-ready]').waitFor();
  const topic = (name) => page.locator('#topics section').filter({ has: page.getByRole('heading', { name, exact: true }) });
  return Object.assign(page, {
    topic,
    names: () => page.locator('#topics h2').allInnerTexts(),
    openTopic: (name) => page.getByRole('button', { name, exact: true }).click(),
    status: async (text) => { await page.getByRole('status').filter({ hasText: text }).waitFor({ timeout: 3000 }); },
    undo: () => page.getByRole('button', { name: 'Undo' }).click(),
    put: async (site, where) => {
      await page.getByLabel('Site', { exact: true }).fill(site);
      if (where) await page.getByLabel('Topic', { exact: true }).selectOption({ label: where });
    },
  });
}
const find = (settings, name) => settings.topics.find((t) => t.name === name);

describe('the settings page', { concurrency: 4 }, () => {
  const check = checker(test);

  check('shows the topics with their first sites, and the rules', async (b) => {
    const page = await openSettings(b);
    assert.deepEqual(await page.names(), NAMES);
    assert.match(await page.topic('Code').innerText(), /github\.com, .*and \d+ more/s);
    assert.equal(await page.getByLabel('Tabs needed to start a group').inputValue(), '2');
    assert.equal(await page.getByLabel('Fold groups').inputValue(), '15');
    await page.getByLabel('Tabs needed to start a group').selectOption('4');
    await page.getByLabel('Fold groups').selectOption({ label: 'never' });
    await wait(200);
    const { min, foldAfter } = await b.settings();
    assert.deepEqual([min, foldAfter], [4, 0]);
    assert.deepEqual(page.errors, []);
  });

  check('a site can be put in a topic, and open tabs follow', async (b) => {
    await b.open('example.org/1', 'example.org/2', 'khanacademy.org');
    await b.becomes('Example(example.org/1 example.org/2) khanacademy.org');
    const page = await openSettings(b);
    await page.put('https://www.example.org/some/page?x=1', 'Study');
    await page.keyboard.press('Enter');
    await page.status('example.org now goes to Study.');
    assert.equal(find(await b.settings(), 'Study').sites[0], 'example.org');
    assert.match(await page.topic('Study').innerText(), /example\.org/);
    assert.equal(await page.getByLabel('Site', { exact: true }).inputValue(), '');
    await b.becomes('Study(example.org/1 example.org/2 khanacademy.org)');
    await page.undo();
    await b.becomes('Example(example.org/1 example.org/2) Study(khanacademy.org)');
    assert.ok(!find(await b.settings(), 'Study').sites.includes('example.org'));
  });

  check('it says where a site goes now, and moves it when asked', async (b) => {
    const page = await openSettings(b);
    await page.put('gist.github.com');
    await page.getByText('Now it goes to Code.').waitFor({ timeout: 2000 });
    await page.put('nobody-knows.dev');
    await page.getByText('Now it gets a group of its own.').waitFor({ timeout: 2000 });
    await page.put('github.com', 'Study');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await page.status('github.com moved from Code to Study.');
    let s = await b.settings();
    assert.deepEqual([find(s, 'Code').sites.includes('github.com'), find(s, 'Study').sites[0]], [false, 'github.com']);
    await page.undo();
    await wait(200);
    s = await b.settings();
    assert.deepEqual([find(s, 'Code').sites[0], find(s, 'Study').sites.includes('github.com')], ['github.com', false]);
    await page.put('github.com', 'no group');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await page.status('github.com is never grouped.');
    s = await b.settings();
    assert.deepEqual([s.never, find(s, 'Code').sites.includes('github.com')], [['github.com'], false]);
  });

  check('what is not a site is refused with a hint', async (b) => {
    const page = await openSettings(b);
    const before = await b.settings();
    for (const text of ['hello world', 'youtube', 'http://nas:5000/files', 'a.org,b.com', '']) {
      await page.put(text);
      await page.getByRole('button', { name: 'Save', exact: true }).click();
      await page.getByText('Write an address like example.org.').waitFor({ timeout: 2000 });
      assert.equal(await page.getByLabel('Site', { exact: true }).inputValue(), text, 'what was typed is kept');
    }
    await page.openTopic('Music');
    await page.getByLabel('Add a site to Music').fill('hello world');
    await page.keyboard.press('Enter');
    await page.topic('Music').getByText('Write an address like example.org.').waitFor({ timeout: 2000 });
    assert.equal(await page.getByLabel('Add a site to Music').inputValue(), 'hello world');
    assert.deepEqual(await b.settings(), before);
  });

  check('Undo takes back one change and leaves later ones', async (b) => {
    const page = await openSettings(b);
    await page.put('example.org', 'Study');
    await page.keyboard.press('Enter');
    await page.status('example.org now goes to Study.');
    await page.openTopic('Study');
    await page.getByRole('radio', { name: 'Red' }).check();
    await page.getByLabel('Fold groups').selectOption({ label: 'never' });
    await wait(200);
    await page.undo();
    await wait(200);
    const s = await b.settings();
    const study = find(s, 'Study');
    assert.deepEqual([study.sites.includes('example.org'), study.color, s.foldAfter], [false, 'red', 0]);
  });

  check('Undo leaves alone what was changed elsewhere in the meantime', async (b) => {
    await b.open('github.com', 'gitlab.com');
    await b.becomes('Code(github.com gitlab.com)');
    await wait(1600);
    const page = await openSettings(b);
    await page.openTopic('Music');
    await page.getByRole('button', { name: 'Delete topic' }).click();
    await page.status('Music deleted.');
    await b.run(async () => { await chrome.tabGroups.update((await chrome.tabGroups.query({ title: 'Code' }))[0].id, { title: 'Dev', color: 'red' }); });
    await page.getByRole('button', { name: 'Dev', exact: true }).waitFor();
    const other = await openSettings(b);
    await other.put('lichess.org', 'Social');
    await other.keyboard.press('Enter');
    await other.status('lichess.org now goes to Social.');
    await page.undo();
    await wait(200);
    const s = await b.settings();
    assert.deepEqual(s.topics.map((t) => t.name), NAMES.map((n) => (n === 'Code' ? 'Dev' : n)));
    assert.deepEqual([find(s, 'Dev').color, find(s, 'Social').sites[0]], ['red', 'lichess.org']);
    await b.stays('Dev(github.com gitlab.com)');
  });

  check('with the keyboard, the selection goes to the next thing', async (b) => {
    await b.edit((s) => { s.topics.find((t) => t.id === 'music').sites = ['spotify.com']; });
    const page = await openSettings(b);
    const label = () => page.evaluate(() => document.activeElement.ariaLabel || document.activeElement.innerText);
    await page.openTopic('Music');
    await page.getByRole('button', { name: 'Remove spotify.com' }).focus();
    await page.keyboard.press('Enter');
    await page.status('spotify.com removed from Music.');
    assert.equal(await label(), 'Add a site to Music');
    await page.getByRole('button', { name: 'Delete topic' }).focus();
    await page.keyboard.press('Enter');
    await page.status('Music deleted.');
    assert.equal(await label(), 'Social');
  });

  check('a topic can be renamed, recoloured, emptied and deleted', async (b) => {
    const page = await openSettings(b);
    await page.openTopic('Music');
    const music = page.locator('#topics section', { has: page.getByRole('button', { name: 'Delete topic' }) });
    await music.getByLabel('Name').fill('Sound');
    await page.keyboard.press('Enter');
    await music.getByRole('radio', { name: 'Pink' }).check();
    await music.getByRole('button', { name: 'Remove spotify.com' }).click();
    await page.status('spotify.com removed from Sound.');
    assert.match(await page.evaluate(() => document.activeElement.ariaLabel), /^Remove soundcloud\.com$/, 'the next one is selected');
    await music.getByLabel('Add a site to Sound').fill('radio.garden');
    await page.keyboard.press('Enter');
    await page.status('radio.garden now goes to Sound.');
    let sound = find(await b.settings(), 'Sound');
    assert.deepEqual([sound.id, sound.color, sound.sites.includes('spotify.com'), sound.sites[0]], ['music', 'pink', false, 'radio.garden']);

    await music.getByLabel('Name').fill('Video');
    await page.keyboard.press('Enter');
    await page.getByText('Another topic has that name.').waitFor({ timeout: 2000 });
    await music.getByLabel('Name').fill('');
    await page.keyboard.press('Enter');
    assert.ok(find(await b.settings(), 'Sound'));

    await music.getByRole('button', { name: 'Delete topic' }).click();
    await page.status('Sound deleted.');
    assert.deepEqual(await page.names(), NAMES.filter((n) => n !== 'Music'));
    await page.undo();
    await wait(200);
    sound = find(await b.settings(), 'Sound');
    assert.equal(sound.sites[0], 'radio.garden');
    assert.deepEqual(await page.names(), NAMES.map((n) => (n === 'Music' ? 'Sound' : n)));
    assert.deepEqual(page.errors, []);
  });

  check('Edit opens a topic and Done closes it', async (b) => {
    const page = await openSettings(b);
    const gap = await page.getByRole('button', { name: 'Edit Music' }).evaluate((edit) => {
      const before = document.createRange();
      before.selectNodeContents(edit.closest('p'));
      before.setEndBefore(edit);
      const word = document.createRange();
      word.selectNodeContents(edit);
      return word.getBoundingClientRect().left - [...before.getClientRects()].at(-1).right;
    });
    assert.ok(gap > 4 && gap < 12, `${gap} pixels between the text and Edit`);
    const focus = () => page.evaluate(() => document.activeElement.innerText);
    await page.getByRole('button', { name: 'Edit Travel' }).click();
    await page.getByLabel('Add a site to Travel').waitFor();
    assert.equal(await focus(), 'Travel');
    await page.getByRole('button', { name: 'Done' }).click();
    await page.getByRole('button', { name: 'Edit Travel' }).waitFor();
    assert.equal(await focus(), 'Travel');
  });

  check('typing and then clicking something else keeps both', async (b) => {
    const page = await openSettings(b);
    await page.openTopic('Music');
    await page.getByLabel('Name').fill('Sound');
    const red = await page.getByRole('radio', { name: 'Red' }).boundingBox();
    await page.mouse.move(red.x + 10, red.y + 10);
    await page.mouse.down();
    await wait(150); // a slow click: the new name is saved while the button is down
    await page.mouse.up();
    await wait(200);
    let sound = find(await b.settings(), 'Sound');
    assert.equal(sound.color, 'red');
    await page.getByLabel('Add a site to Sound').fill('radio.garden');
    await page.getByRole('heading', { name: 'Settings' }).click();
    await page.status('radio.garden now goes to Sound.');
    sound = find(await b.settings(), 'Sound');
    assert.equal(sound.sites[0], 'radio.garden');
  });

  check('the message goes away by itself, but not from under the mouse', async (b) => {
    const page = await openSettings(b);
    await page.evaluate(() => { const real = setTimeout; window.setTimeout = (f, ms) => real(f, ms >= 5000 ? 400 : ms); });
    const undo = page.getByRole('button', { name: 'Undo' });
    await page.put('example.org', 'Study');
    await page.keyboard.press('Enter');
    await undo.hover();
    await wait(1000);
    assert.equal(await undo.isVisible(), true);
    await page.mouse.move(5, 5);
    await undo.waitFor({ state: 'hidden', timeout: 2000 });
    await page.openTopic('Music');
    await page.getByRole('button', { name: 'Delete topic' }).click();
    await page.mouse.move(5, 5);
    await wait(1000);
    assert.equal(await undo.isVisible(), true, 'after losing something, the way back stays');
  });

  check('a new topic can be made, and the original topics restored', async (b) => {
    const page = await openSettings(b);
    await page.getByRole('button', { name: 'Add a topic' }).click();
    await page.waitForFunction(() => document.activeElement.value === 'New topic'); // ready to type a name
    await page.keyboard.type('Games');
    await page.keyboard.press('Enter');
    await page.getByLabel('Add a site to Games').fill('lichess.org');
    await page.keyboard.press('Enter');
    await page.status('lichess.org now goes to Games.');
    await page.getByRole('button', { name: 'Add a topic' }).click();
    await page.getByRole('button', { name: 'Add a topic' }).click();
    await page.getByRole('button', { name: 'New topic 2' }).waitFor();
    assert.deepEqual(await page.names(), [...NAMES, 'Games', 'New topic', 'New topic 2']);
    await page.getByRole('button', { name: 'Restore the original topics' }).click();
    await page.status('The original topics are back.');
    assert.deepEqual(await page.names(), NAMES);
    await page.undo();
    await wait(200);
    assert.deepEqual(find(await b.settings(), 'Games').sites, ['lichess.org']);
  });

  check('it follows changes from elsewhere without losing what is being typed', async (b) => {
    const page = await openSettings(b);
    await page.put('exam');
    await b.edit((s) => { s.topics[0].name = 'Dev'; });
    await page.getByRole('button', { name: 'Dev', exact: true }).waitFor({ timeout: 2000 });
    await page.keyboard.type('ple.org');
    assert.equal(await page.getByLabel('Site', { exact: true }).inputValue(), 'example.org');
    await page.openTopic('Study');
    await page.getByLabel('Name').fill('Sch');
    await b.edit((s) => { s.topics[0].name = 'Code'; });
    await page.getByRole('button', { name: 'Code', exact: true }).waitFor({ timeout: 2000 });
    await wait(200);
    assert.ok(find(await b.settings(), 'Study'), 'half a name is not saved');
    await page.keyboard.type('ool');
    await page.keyboard.press('Enter');
    await wait(200);
    assert.ok(find(await b.settings(), 'School'));
    await page.getByLabel('Add a site to School').fill('radio.gar');
    await b.edit((x) => { x.topics[0].name = 'Dev'; });
    await page.getByRole('button', { name: 'Dev', exact: true }).waitFor({ timeout: 2000 });
    await page.keyboard.type('den');
    assert.equal(await page.getByLabel('Add a site to School').inputValue(), 'radio.garden');
    assert.ok(!find(await b.settings(), 'School').sites.includes('radio.gar'), 'half an address is not saved');
  });

  for (const width of [1280, 760, 400]) {
    check(`nothing sticks out at ${width} pixels wide`, async (b) => {
      await b.edit((s) => { s.topics[1].name = 'Donaudampfschifffahrtsgesellschaft and more'; s.never = ['a-very-long-address-that-never-seems-to-end.some-school.example.org/with/a/folder']; });
      const page = await openSettings(b, { width, height: 800 });
      await page.openTopic('Code');
      await page.openTopic('Donaudampfschifffahrtsgesellschaft and more');
      const { out, sideways } = await page.evaluate(() => {
        const { clientWidth, scrollWidth } = document.documentElement; // the first is the window without its scroll bar
        const out = [...document.querySelectorAll('body *')].filter((e) => {
          const r = e.getBoundingClientRect();
          return r.width && (r.right > clientWidth + 0.5 || r.left < -0.5);
        }).map((e) => `${e.tagName} ${e.className} ${e.textContent.slice(0, 30)}`);
        return { out, sideways: scrollWidth - clientWidth };
      });
      assert.deepEqual(out, []);
      assert.equal(sideways, 0);
    });
  }
});
