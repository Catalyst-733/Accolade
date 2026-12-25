// Starts a real Chromium with an extension loaded. Every address on the web is
// answered by a small local server, so tests can open github.com or youtube.com
// without leaving this machine.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import https from 'node:https';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');

// Pages can be given a real title and icon, and can take some milliseconds to answer:
// pages.set('github.com/', { title, icon, wait }).
export const pages = new Map();
const page = (host, url) => `<!doctype html><title>${pages.get(host + url)?.title ?? host + url}</title>
${pages.has(host + url) ? '<link rel="icon" href="/icon.svg?' + encodeURIComponent(host + url) + '">' : ''}
<a id="blank" target="_blank" href="https://www.youtube.com/watch?v=1">youtube</a>
<a id="blog" target="_blank" href="https://someones-blog.dev/post">blog</a>`;

// One server for all the browsers a test file starts.
let web;
function startWeb() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'accolade-web-'));
  const [key, cert] = [path.join(dir, 'key.pem'), path.join(dir, 'cert.pem')];
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-subj', '/CN=local',
    '-keyout', key, '-out', cert], { stdio: 'ignore' });
  const spki = execFileSync('sh', ['-c',
    `openssl x509 -in "${cert}" -pubkey -noout | openssl pkey -pubin -outform der | openssl dgst -sha256 -binary | base64`])
    .toString().trim();
  const asked = [];
  const server = https.createServer({ key: fs.readFileSync(key), cert: fs.readFileSync(cert) }, (req, res) => {
    asked.push(req.headers.host + req.url);
    if (req.url.startsWith('/icon.svg')) {
      res.setHeader('content-type', 'image/svg+xml');
      return res.end(pages.get(decodeURIComponent(req.url.split('?')[1]))?.icon);
    }
    res.setHeader('content-type', 'text/html');
    setTimeout(() => res.end(page(req.headers.host, req.url)), pages.get(req.headers.host + req.url)?.wait ?? 0);
  });
  fs.rmSync(dir, { recursive: true, force: true });
  server.unref();
  return new Promise((done) => server.listen(0, '127.0.0.1', () => done({ port: server.address().port, spki, asked })));
}

export const wait = (ms) => new Promise((done) => setTimeout(done, ms));

const REOPEN = new URL('reopen', import.meta.url).pathname;

export async function launch(extension, { dark = false, scale = 1, screen = '1600x1200', scrollBars = false, reopen = false } = {}) {
  const extensions = [extension, ...(reopen ? [REOPEN] : [])].join(',');
  const { port, spki, asked } = await (web ??= startWeb());
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'accolade-profile-'));
  const b = { wait, asked };

  const worker = async (path) => {
    const is = (w) => new URL(w.url()).pathname === path;
    return b.context.serviceWorkers().find(is) ?? b.context.waitForEvent('serviceworker', is);
  };
  const start = async (...more) => {
    b.context = await chromium.launchPersistentContext(profile, {
      channel: 'chromium',
      headless: true,
      colorScheme: dark ? 'dark' : 'light',
      ignoreDefaultArgs: scrollBars ? ['--hide-scrollbars'] : [],
      args: [
        `--disable-extensions-except=${extensions}`,
        `--load-extension=${extensions}`,
        `--screen-info={${screen} devicePixelRatio=${scale}}`,
        '--no-proxy-server',
        `--host-resolver-rules=MAP * 127.0.0.1:${port}`,
        `--ignore-certificate-errors-spki-list=${spki}`,
        ...more,
      ],
    });
    b.worker = await worker('/background/worker.js');
    b.id = b.worker.url().split('/')[2];
    await listen();
    await ready();
  };
  // Opening a tab before the extension has started would make it a tab that was already open.
  const ready = async () => {
    for (let i = 0; i < 50 && !await b.worker.evaluate(async () => !!chrome.storage && 'state' in await chrome.storage.session.get('state')); i++) await wait(50);
  };
  // Errors that nobody in the worker handled. Chrome shows these to the user.
  const listen = () => b.worker.evaluate(() => {
    self.problems = [];
    self.addEventListener('unhandledrejection', (e) => self.problems.push(String(e.reason?.stack ?? e.reason)));
    self.addEventListener('error', (e) => self.problems.push(e.message));
  });
  b.problems = () => b.worker.evaluate(() => self.problems);
  await start();

  b.run = (fn, arg) => b.worker.evaluate(fn, arg);
  // Opens the tab or window that was closed last, like Ctrl+Shift+T. Needs { reopen: true }.
  b.reopen = async () => { await (await worker('/worker.js')).evaluate(() => chrome.sessions.restore().then(() => {})); };
  // Quits the browser and opens it again with the tabs it had.
  b.restart = async () => { await b.context.close(); await start('--restore-last-session'); };
  // Turns the extension off and on again, on Chrome's own page for that.
  b.turnOffAndOn = async () => {
    const page = await b.context.newPage();
    await page.goto('chrome://extensions');
    const turn = (on) => page.evaluate(([id, on]) => new Promise((done) => { chrome.management.setEnabled(id, on, done); }), [b.id, on]);
    await turn(false);
    const started = b.context.waitForEvent('serviceworker');
    await turn(true);
    b.worker = await started;
    await listen();
    await ready();
    await page.close();
  };
  // Chrome stops a worker that has nothing to do and starts it again for the next event.
  // An update of the extension also empties the session storage.
  b.restartWorker = async ({ update = false } = {}) => {
    const page = await b.context.newPage();
    await page.goto(`chrome-extension://${b.id}/popup/popup.html`);
    const cdp = await b.context.newCDPSession(page);
    await cdp.send('ServiceWorker.enable');
    await wait(1000);
    await b.run((update) => { self.old = true; return update && chrome.storage.session.clear(); }, update);
    await cdp.send('ServiceWorker.stopAllWorkers');
    await wait(200);
    await page.close(); // wakes it up again
    await wait(300);
    if (await b.run(() => self.old)) throw new Error('the worker was not stopped');
    await listen();
    await ready();
  };
  // Opens the real toolbar popup. Playwright does not see it, so it is driven over
  // Chrome's debugging protocol, with real mouse and key events.
  b.popup = async () => {
    // Attached through the current tab, which stays open as long as the popup does.
    const { url } = await b.run(async () => (await chrome.tabs.query({ active: true, lastFocusedWindow: true }))[0]);
    const cdp = await b.context.newCDPSession(b.context.pages().find((x) => x.url() === url) ?? b.context.pages()[0]);
    await b.run(() => chrome.action.openPopup());
    let target;
    for (let i = 0; i < 40 && !target; i++) {
      target = (await cdp.send('Target.getTargets')).targetInfos.find((t) => t.type === 'page' && t.url.endsWith('/popup/popup.html'));
      if (!target) await wait(50);
    }
    const { sessionId } = await cdp.send('Target.attachToTarget', { targetId: target.targetId });
    const answers = new Map();
    let n = 0;
    cdp.on('Target.receivedMessageFromTarget', (e) => { const m = JSON.parse(e.message); answers.get(m.id)?.(m); });
    const send = (method, params = {}) => new Promise((done, fail) => {
      const id = (n += 1);
      answers.set(id, (m) => (m.error ? fail(new Error(m.error.message)) : done(m.result)));
      cdp.send('Target.sendMessageToTarget', { sessionId, message: JSON.stringify({ id, method, params }) }).catch(fail);
    });
    const p = {
      send,
      eval: async (fn, arg) => {
        const { result, exceptionDetails } = await send('Runtime.evaluate',
          { expression: `(${fn})(${JSON.stringify(arg)})`, awaitPromise: true, returnByValue: true });
        if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
        return result.value;
      },
      isOpen: async () => (await cdp.send('Target.getTargets')).targetInfos.some((t) => t.targetId === target.targetId),
      // Clicks what is called `name`: its text, or its label if it has no text.
      click: async (name) => {
        const at = await p.eval((name) => {
          const all = [...document.querySelectorAll('button, a, label')];
          const e = all.find((x) => (x.innerText.trim() || x.ariaLabel) === name);
          if (!e) return null;
          e.scrollIntoView({ block: 'nearest' });
          const r = e.getBoundingClientRect();
          return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
        }, name);
        if (!at) throw new Error(`nothing in the popup is called "${name}"`);
        for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, ...at, button: 'left', clickCount: 1 }).catch(() => {});
        await wait(50);
      },
      key: async (key, code = key, text) => {
        await send('Input.dispatchKeyEvent', { type: text ? 'keyDown' : 'rawKeyDown', key, code, text, windowsVirtualKeyCode: { Tab: 9, Enter: 13, ' ': 32 }[key] });
        await send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: { Tab: 9, Enter: 13, ' ': 32 }[key] });
      },
      screenshot: async (file) => fs.writeFileSync(file, Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64')),
    };
    for (let i = 0; i < 60 && !await p.eval(() => document.body.dataset.ready).catch(() => false); i++) await wait(50);
    return p;
  };
  b.close = async () => { await b.context.close(); fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); };
  return b;
}
