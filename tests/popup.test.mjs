// The popup, opened from the toolbar in a real Chromium.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { wait } from './browser.mjs';
import { checker } from './helpers.mjs';

// The popup as text. A tab that is only an icon is in brackets, the current one has a *.
const read = (p) => p.eval(() => ({
  count: document.querySelector('header b').innerText,
  auto: document.querySelector('header input').checked,
  list: [...document.querySelectorAll('main section')].map((s) => `${s.querySelector('h2').innerText}: ${
    [...s.querySelectorAll('li button')].map((t) => (t.innerText || `[${t.ariaLabel}]`) + (t.ariaCurrent === 'true' ? '*' : '')).join(', ')}`),
  foot: document.querySelector('footer').innerText.split('\n').map((x) => x.trim()).filter(Boolean),
}));
const shows = async (p, what, expected) => {
  let now;
  for (let i = 0; i < 60; i++) {
    now = (await read(p))[what];
    try { assert.deepEqual(now, expected); return; } catch { await wait(100); }
  }
  assert.deepEqual(now, expected);
};
// Leaves only the given tabs, with the first of them current.
const only = (b, ids) => b.run(async (ids) => {
  await chrome.tabs.update(ids[0], { active: true });
  const others = (await chrome.tabs.query({})).filter((t) => !ids.includes(t.id)).map((t) => t.id);
  await chrome.tabs.remove(others);
}, ids);

describe('the popup', { concurrency: 4 }, () => {
  const check = checker(test);

  check('shows the window: current group open, the others as icons', async (b) => {
    const [mail, ...rest] = await b.open('mail.google.com', 'github.com', 'gitlab.com', 'youtube.com', 'twitch.tv', 'vimeo.com', 'ikea.com');
    await b.run((id) => chrome.tabs.update(id, { pinned: true }).then(() => {}), mail);
    await only(b, [...rest, mail]);
    await b.becomes('^mail.google.com Code(github.com* gitlab.com) Video(youtube.com twitch.tv vimeo.com) ikea.com');
    const p = await b.popup();
    assert.deepEqual(await read(p), {
      count: '7 tabs, 2 groups',
      auto: true,
      list: [
        'Pinned: [mail.google.com/]',
        'Code: github.com/*, gitlab.com/',
        'Video: [www.youtube.com/], [twitch.tv/], [vimeo.com/]'.replace('www.', ''),
        'Loose: ikea.com/',
      ],
      foot: ['Settings', 'Nothing to group'],
    });
  });

  check('one tab and no groups', async (b) => {
    await only(b, await b.open('github.com'));
    const p = await b.popup();
    assert.deepEqual(await read(p), { count: '1 tab, no groups', auto: true, list: ['Loose: github.com/*'], foot: ['Settings', 'Nothing to group'] });
  });

  check('the button groups, and Undo undoes', async (b) => {
    await b.run(async () => { const { settings } = await chrome.storage.local.get('settings'); await chrome.storage.local.set({ settings: { ...settings, auto: false } }); });
    await only(b, await b.open('github.com', 'ikea.com', 'gitlab.com', 'etsy.com', 'reddit.com'));
    const p = await b.popup();
    assert.deepEqual(await read(p), {
      count: '5 tabs, no groups',
      auto: false,
      list: ['Loose: github.com/*, ikea.com/, gitlab.com/, etsy.com/, reddit.com/'],
      foot: ['Settings', 'Group 4 tabs'],
    });
    await p.click('Group 4 tabs');
    await shows(p, 'foot', ['Settings', 'Grouped 4 tabs', 'Undo']);
    await shows(p, 'list', ['Code: github.com/*, gitlab.com/', 'Shopping: [ikea.com/], [etsy.com/]', 'Loose: reddit.com/']);
    await b.becomes('Code(github.com* gitlab.com) Shopping-(ikea.com etsy.com) reddit.com');
    await p.click('Undo');
    await shows(p, 'foot', ['Settings', 'Group 4 tabs']);
    await b.becomes('github.com* ikea.com gitlab.com etsy.com reddit.com');
  });

  check('the switch pauses and resumes', async (b) => {
    await only(b, await b.open('github.com'));
    const p = await b.popup();
    const mark = () => p.eval(() => document.querySelector('header img').src.split('/').pop());
    assert.equal(await mark(), 'on.svg');
    await p.click('Automatic');
    await shows(p, 'auto', false);
    await wait(200);
    assert.deepEqual([(await b.settings()).auto, await mark()], [false, 'off.svg']);
    await p.click('Automatic');
    await wait(200);
    assert.deepEqual([(await b.settings()).auto, await mark()], [true, 'on.svg']);
  });

  check('a name opens its group, and a tab can be clicked to go there', async (b) => {
    await only(b, await b.open('github.com', 'gitlab.com', 'youtube.com', 'twitch.tv'));
    await b.becomes('Code(github.com* gitlab.com) Video(youtube.com twitch.tv)');
    const p = await b.popup();
    await p.click('Video');
    await shows(p, 'list', ['Code: github.com/*, gitlab.com/', 'Video: youtube.com/, twitch.tv/']);
    await p.click('Code');
    await shows(p, 'list', ['Code: [github.com/]*, [gitlab.com/]', 'Video: youtube.com/, twitch.tv/']);
    await b.stays('Code(github.com* gitlab.com) Video(youtube.com twitch.tv)');
    await p.click('twitch.tv/');
    await b.becomes('Code(github.com gitlab.com) Video(youtube.com twitch.tv*)');
    await wait(300);
    assert.equal(await p.isOpen(), false, 'the popup closes');
  });

  check('follows what happens to the tabs while it is open', async (b) => {
    const ids = await b.open('github.com', 'ikea.com', 'reddit.com');
    await only(b, ids);
    const p = await b.popup();
    await shows(p, 'list', ['Loose: github.com/*, ikea.com/, reddit.com/']);
    await b.run((id) => chrome.tabs.remove(id), ids[1]);
    await b.open('gitlab.com');
    await shows(p, 'list', ['Code: github.com/*, gitlab.com/', 'Loose: reddit.com/']);
    await shows(p, 'count', '3 tabs, 1 group');
  });

  check('a click works also while the tabs keep changing', async (b) => {
    await only(b, await b.open('github.com', 'gitlab.com', 'youtube.com', 'twitch.tv'));
    await b.becomes('Code(github.com* gitlab.com) Video(youtube.com twitch.tv)');
    await b.context.pages().find((x) => x.url() === 'https://twitch.tv/').evaluate(() => { let n = 0; setInterval(() => { document.title = `${n += 1}`; }, 130); });
    const p = await b.popup();
    const video = () => p.eval(() => {
      const e = [...document.querySelectorAll('h2 button')].find((x) => x.innerText === 'Video');
      const r = e.getBoundingClientRect();
      return { x: r.x + 10, y: r.y + r.height / 2, open: e.ariaExpanded };
    });
    let [last, clicks] = [await video(), 0];
    for (let i = 0; i < 8; i++) {
      const mouse = (type) => p.send('Input.dispatchMouseEvent', { type, x: last.x, y: last.y, button: 'left', clickCount: 1 });
      await mouse('mousePressed');
      await wait(200);
      await mouse('mouseReleased');
      await wait(100);
      const now = await video();
      if (now.open !== last.open) clicks += 1;
      last = now;
    }
    assert.equal(clicks, 8);
    const title = () => p.eval(() => [...document.querySelectorAll('section:nth-child(2) li button')].at(-1).title);
    const before = await title();
    await wait(600);
    assert.notEqual(await title(), before, 'and the popup still follows the tabs');
  });

  check('when something goes wrong it says so, and can try again', async (b) => {
    await b.ask({ do: 'auto', on: false });
    await only(b, await b.open('github.com', 'gitlab.com'));
    await b.run(() => {
      const real = chrome.tabs.group;
      chrome.tabs.group = async (options) => {
        if (!self.free) throw new Error('Tabs cannot be edited right now (user may be dragging a tab).');
        return real(options);
      };
    });
    const p = await b.popup();
    await p.click('Group 2 tabs');
    await shows(p, 'foot', ['Settings', 'That did not work.', 'Try again']);
    await b.run(() => { self.free = true; });
    await p.click('Try again');
    await shows(p, 'foot', ['Settings', 'Grouped 2 tabs', 'Undo']);
    await b.becomes('Code(github.com* gitlab.com)');
  });

  check('titles are shown as plain text, and groups without a name are listed', async (b) => {
    const ids = await b.open('github.com', 'ikea.com');
    await only(b, ids);
    await b.context.pages().find((x) => x.url() === 'https://github.com/').evaluate(() => { document.title = '<b>R&D</b> <img src=x onerror="document.title=1">'; });
    await b.run((id) => chrome.tabs.group({ tabIds: [id] }).then(() => {}), ids[1]);
    const p = await b.popup();
    await shows(p, 'list', ['Loose: <b>R&D</b> <img src=x onerror="document.title=1">*', 'No name: [ikea.com/]']
      .sort((x, y) => x.startsWith('Loose') - y.startsWith('Loose')));
  });

  check('stays tidy with very many tabs and very long names', async (b) => {
    await b.run(async () => {
      const { settings } = await chrome.storage.local.get('settings');
      settings.topics.find((t) => t.id === 'study').name = 'Donaudampfschifffahrtsgesellschaft and more';
      settings.topics.find((t) => t.id === 'video').name = 'Entertainment';
      await chrome.storage.local.set({ settings });
    });
    const ids = await b.open('en.wikipedia.org/start', 'en.wikipedia.org/second', 'youtube.com', 'vimeo.com', ...Array.from({ length: 70 }, (_, i) => `github.com/${i}`), 'reddit.com');
    await only(b, ids);
    await b.context.pages().find((x) => x.url().endsWith('/start')).evaluate(() => { document.title = 'A very long title '.repeat(30); });
    await wait(1500);
    const started = Date.now();
    const p = await b.popup();
    const took = Date.now() - started;
    const box = await p.eval(() => {
      const inside = [...document.querySelectorAll('h2, li, footer *, header *')].every((e) => { const r = e.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth; });
      const foot = document.querySelector('footer').getBoundingClientRect();
      const names = [...document.querySelectorAll('h2')].map((h) => ({ name: h.innerText, fits: h.scrollWidth <= h.clientWidth && (h.firstElementChild ?? h).scrollWidth <= h.clientWidth + 1 }));
      return { width: innerWidth, height: innerHeight, sideways: document.documentElement.scrollWidth > innerWidth, down: document.documentElement.scrollHeight > innerHeight,
        inside, footVisible: foot.bottom <= innerHeight, names, icons: [...document.querySelectorAll('section')].map((s) => s.querySelectorAll('li').length) };
    });
    assert.equal(box.width, 400);
    assert.ok(box.height <= 600, `height ${box.height}`);
    assert.deepEqual([box.sideways, box.down, box.inside, box.footVisible], [false, false, true, true]);
    assert.deepEqual(box.names.filter((n) => !n.fits), []);
    assert.deepEqual(box.icons, [2, 2, 21, 1], 'a big group shows 20 icons and how many more there are');
    await p.click('+50');
    assert.equal(await p.eval(() => document.querySelectorAll('section:nth-child(3) li').length), 70);
    assert.ok(took < 2500, `opened in ${took} ms`);
  });

  check('on a small screen only the list scrolls', async (b) => {
    await only(b, await b.open(...Array.from({ length: 16 }, (_, i) => `example.org/${i}`)));
    await b.becomes(`Example(example.org/0* ${Array.from({ length: 15 }, (_, i) => `example.org/${i + 1}`).join(' ')})`);
    const p = await b.popup();
    await wait(300);
    const box = () => p.eval(() => ({
      width: innerWidth, room: innerHeight < 600, scrolls: document.documentElement.scrollHeight > innerHeight,
      foot: Math.round(document.querySelector('footer').getBoundingClientRect().bottom) <= innerHeight,
      list: document.querySelector('main').scrollHeight > document.querySelector('main').clientHeight, line: document.querySelector('footer').className.includes('cut'),
    }));
    assert.deepEqual(await box(), { width: 400, room: true, scrolls: false, foot: true, list: true, line: true });
  }, { screen: '800x600' });

  check('appears only when its tabs are there', async (b) => {
    await only(b, await b.open('github.com', 'gitlab.com'));
    await b.becomes('Code(github.com* gitlab.com)');
    await b.run(() => {
      const real = chrome.tabGroups.query;
      chrome.tabGroups.query = async (what) => { await new Promise((done) => setTimeout(done, 500)); return real(what); };
    });
    const p = await b.popup();
    assert.equal(await p.eval(() => document.querySelectorAll('section').length), 1);
  });

  check('with a scroll bar the rows still end where the button ends', async (b) => {
    await b.ask({ do: 'auto', on: false });
    await only(b, await b.open(...Array.from({ length: 30 }, (_, i) => `example.org/${i}`)));
    await wait(500);
    const p = await b.popup();
    await wait(300);
    const right = (what) => p.eval((what) => document.querySelector(what).getBoundingClientRect().right, what);
    assert.ok(await p.eval(() => document.querySelector('main').offsetWidth > document.querySelector('main').clientWidth), 'there is a scroll bar');
    assert.equal(await right('.rows button'), await right('#action .main'));
  }, { scrollBars: true });

  check('works with the keyboard', async (b) => {
    await only(b, await b.open('github.com', 'gitlab.com', 'youtube.com', 'twitch.tv'));
    await b.becomes('Code(github.com* gitlab.com) Video(youtube.com twitch.tv)');
    const p = await b.popup();
    const focus = () => p.eval(() => { const e = document.activeElement; return { on: e.innerText || e.ariaLabel || e.closest('label')?.innerText.trim() || e.tagName, ring: getComputedStyle(e).outlineStyle }; });
    const seen = [];
    for (let i = 0; i < 9; i++) { await p.key('Tab'); const f = await focus(); seen.push(f.on); assert.notEqual(f.ring, 'none', `${f.on} shows that it is selected`); if (f.on === 'Settings') break; }
    assert.deepEqual(seen, ['Automatic', 'Code', 'github.com/', 'gitlab.com/', 'Video', 'youtube.com/', 'twitch.tv/', 'Settings']);
    await p.eval(() => { [...document.querySelectorAll('h2 button')].find((x) => x.innerText === 'Video').focus(); });
    await p.key('Enter', 'Enter', '\r');
    await shows(p, 'list', ['Code: github.com/*, gitlab.com/', 'Video: youtube.com/, twitch.tv/']);
    assert.equal((await focus()).on, 'Video', 'the selection stays where it was');
  });

  check('after a button was used with the keyboard, the one in its place is selected', async (b) => {
    await b.ask({ do: 'auto', on: false });
    await only(b, await b.open('github.com', 'gitlab.com'));
    const p = await b.popup();
    const enter = async (then) => {
      await p.key('Enter', 'Enter', '\r');
      await shows(p, 'foot', ['Settings', ...then]);
      await wait(100);
      return p.eval(() => document.activeElement.innerText);
    };
    await p.eval(() => document.querySelector('#action button').focus());
    assert.equal(await enter(['Grouped 2 tabs', 'Undo']), 'Undo');
    await b.context.pages().find((x) => x.url() === 'https://gitlab.com/').evaluate(() => { document.title = 'another title'; });
    await shows(p, 'list', ['Code: github.com/*, another title']);
    assert.equal(await enter(['Group 2 tabs']), 'Group 2 tabs', 'it stays selected when the popup is drawn again');
  });

  check('Settings opens the settings page', async (b) => {
    await only(b, await b.open('github.com'));
    const p = await b.popup();
    await p.click('Settings');
    await wait(600);
    assert.ok(b.context.pages().some((x) => x.url().endsWith('/settings/settings.html')));
  });
});
