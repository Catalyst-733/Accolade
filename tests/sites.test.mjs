import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cleanSite, domainOf, nameOf, parse, score } from '../extension/lib/sites.js';

const at = (url) => parse(url);

test('only websites have a place', () => {
  assert.deepEqual(parse('https://www.GitHub.com/a/B?c=1#d'), { host: 'github.com', path: '/a/b' });
  assert.deepEqual(parse('http://localhost:3000/'), { host: 'localhost', path: '/' });
  for (const url of ['chrome://newtab/', 'chrome-extension://abc/x.html', 'file:///home/a.pdf', 'about:blank', 'data:text/html,hi', '', undefined])
    assert.equal(parse(url), null, String(url));
});

test('a site entry covers its subdomains and nothing that only looks similar', () => {
  assert.ok(score('youtube.com', at('https://m.youtube.com/watch')) > 0);
  assert.equal(score('youtube.com', at('https://notyoutube.com/')), 0);
  assert.equal(score('youtube.com', at('https://youtube.com.example.org/')), 0);
});

test('an entry with a folder covers only that folder', () => {
  assert.ok(score('google.com/maps', at('https://www.google.com/maps/@48.8,2.3,12z')) > 0);
  assert.ok(score('google.com/maps', at('https://www.google.com/maps')) > 0);
  assert.equal(score('google.com/maps', at('https://www.google.com/mapsfoo')), 0);
  assert.equal(score('google.com/maps', at('https://www.google.com/search?q=maps')), 0);
});

test('a star covers the same service on any domain', () => {
  assert.ok(score('moodle.*', at('https://moodle.some-school.fr/course')) > 0);
  assert.ok(score('google.*/maps', at('https://www.google.fr/maps/place')) > 0);
  assert.equal(score('moodle.*', at('https://mymoodle.org/')), 0);
});

test('the more specific entry scores higher', () => {
  const music = at('https://music.youtube.com/');
  assert.ok(score('music.youtube.com', music) > score('youtube.com', music));
  const maps = at('https://www.google.com/maps');
  assert.ok(score('google.*/maps', maps) > score('google.com', maps));
  assert.ok(score('google.com', maps) > score('google.*', maps));
});

test('domains keep what belongs together and separate what does not', () => {
  const cases = {
    'en.wikipedia.org': 'wikipedia.org', 'news.bbc.co.uk': 'bbc.co.uk', 'bbc.co.uk': 'bbc.co.uk',
    'me.github.io': 'me.github.io', 'deep.me.github.io': 'me.github.io', 'my-app.vercel.app': 'my-app.vercel.app',
    't.co': 't.co', localhost: 'localhost', '192.168.1.10': '192.168.1.10', '[::1]': '[::1]',
  };
  for (const [host, domain] of Object.entries(cases)) assert.equal(domainOf(host), domain, host);
});

test('sites get a readable name', () => {
  const cases = { 'example.org': 'Example', 'bbc.co.uk': 'BBC', 'some-blog.dev': 'Some blog', '192.168.1.10': '192.168.1.10', localhost: 'Localhost' };
  for (const [domain, name] of Object.entries(cases)) assert.equal(nameOf(domain), name);
});

test('what people type or paste becomes a clean entry', () => {
  const cases = {
    ' YouTube.com ': 'youtube.com', 'www.ikea.com/': 'ikea.com', 'https://github.com/me/repo?tab=readme': 'github.com',
    'google.com/maps': 'google.com/maps', 'localhost:3000': 'localhost', 'moodle.*': 'moodle.*', 'google.*/maps/': 'google.*/maps',
    '*.example.org': 'example.org', 'example.org.': 'example.org', 'example.org:8080/a/?b': 'example.org/a', 'http://192.168.1.10/x': '192.168.1.10',
    'https://user:pw@example.org/': 'example.org', 'a_b.example.org': 'a_b.example.org', 'bücher.de': 'xn--bcher-kva.de', 'example.org/Été': 'example.org/%c3%a9t%c3%a9',
  };
  for (const [typed, entry] of Object.entries(cases)) {
    assert.equal(cleanSite(typed), entry, typed);
    assert.equal(cleanSite(entry), entry, `${entry} is saved as it is`);
  }
  for (const junk of ['', '   ', 'hello world', 'youtube', 'me@mail.com', 'chrome://settings', '*', '.*', 'a..b', '.example.org', 'javascript:alert(1)',
    'a.org,b.com', 'a.org;b.com', '<b>x</b>.org', 'a.*.org', 'http://nas:5000/files', 'http://[::1]:3000/', 'https://', 'file:///home/x.html'])
    assert.equal(cleanSite(junk), null, junk);
});
