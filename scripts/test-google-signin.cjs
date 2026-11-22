// Drives the real app with a stubbed Firebase SDK + stubbed /auth/google.
const root = require('node:path').resolve(__dirname, '..');
const puppeteer = require(root + '/app/node_modules/puppeteer');
const { createServer } = require(root + '/scripts/serve.cjs');

const FAKE_APP = `export function initializeApp(c){ return { c }; }`;
const FAKE_AUTH = `
  const st = (window.__fb = window.__fb || { popups: 0, signOuts: 0, mode: 'ok', params: null });
  export function getAuth(){ return {}; }
  export function onAuthStateChanged(a, fn){ st.emit = fn; fn(null); }
  export class GoogleAuthProvider { setCustomParameters(p){ st.params = p; } }
  export function signInWithPopup(){
    st.popups++;
    // true only when called synchronously inside the click task
    st.syncWithClick = !!window.__inClick;
    if (st.mode === 'blocked') { const e = new Error('blocked'); e.code = 'auth/popup-blocked'; return Promise.reject(e); }
    if (st.mode === 'closed') { const e = new Error('closed'); e.code = 'auth/popup-closed-by-user'; return Promise.reject(e); }
    const user = { email: 'tester@example.com', getIdToken: async () => 'fb-id-token' };
    st.emit && st.emit(user);
    return Promise.resolve({ user });
  }
  export function signOut(){ st.signOuts++; st.emit && st.emit(null); return Promise.resolve(); }
`;

(async () => {
  const server = createServer();
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await puppeteer.launch({ headless: true });
  const fails = [];
  const check = (name, ok, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'} ${name} ${extra}`); if (!ok) fails.push(name); };
  try {
    const page = await browser.newPage();
    let exchangeMode = 'ok';
    let exchangeCalls = 0;
    await page.setRequestInterception(true);
    page.on('request', (req) => {
      const u = req.url();
      const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*' };
      if (u.includes('firebase-app.js')) return req.respond({ status: 200, contentType: 'text/javascript', headers: cors, body: FAKE_APP });
      if (u.includes('firebase-auth.js')) return req.respond({ status: 200, contentType: 'text/javascript', headers: cors, body: FAKE_AUTH });
      if (u.includes('takbeertime.com/api')) {
        if (req.method() === 'OPTIONS') return req.respond({ status: 204, headers: cors });
        if (u.endsWith('/auth/google')) {
          exchangeCalls++;
          if (exchangeMode === 'fail') return req.respond({ status: 401, headers: cors, contentType: 'application/json', body: '{"error":"Invalid token"}' });
          if (exchangeMode === 'flaky' && exchangeCalls === 1) return req.respond({ status: 503, headers: cors, contentType: 'application/json', body: '{"error":"restarting"}' });
          return req.respond({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify({ token: 'app-jwt', user: { id: 'u1', email: 'tester@example.com' } }) });
        }
        if (u.includes('/users/me/favorites')) return req.respond({ status: 200, headers: cors, contentType: 'application/json', body: '{"data":[]}' });
        if (u.includes('/users/me')) return req.respond({ status: 200, headers: cors, contentType: 'application/json', body: '{"id":"u1","email":"tester@example.com"}' });
        return req.respond({ status: 200, headers: cors, contentType: 'application/json', body: '{"data":[],"suggestions":[],"records":[]}' });
      }
      if (u.startsWith(base)) return req.continue();
      return req.abort();
    });
    const errors = [];
    page.on('pageerror', e => errors.push(String(e)));

    const open = async () => {
      await page.goto(base + '/app/', { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => window.auth && window.auth.isReady && window.auth.isReady(), { timeout: 10000 });
      await page.evaluate(() => {
        document.getElementById('login-google').addEventListener('click', () => {
          window.__inClick = true; queueMicrotask(() => { window.__inClick = false; });
        }, true);
      });
      // Boot wires the button after async work; click until the modal opens.
      for (let i = 0; i < 40; i++) {
        const opened = await page.evaluate(() => {
          const m = document.getElementById('login-modal');
          if (m.getAttribute('aria-hidden') === 'false') return true;
          document.getElementById('auth-btn').click();
          return m.getAttribute('aria-hidden') === 'false';
        });
        if (opened) break;
        await new Promise(r => setTimeout(r, 250));
      }
      await page.waitForFunction(() => document.getElementById('login-modal').getAttribute('aria-hidden') === 'false', { timeout: 3000 });
    };
    const statusText = () => page.evaluate(() => { const e = document.getElementById('login-status'); return e.hidden ? '' : e.textContent; });
    const state = () => page.evaluate(() => ({ fb: window.__fb, jwt: localStorage.getItem('jamat_app_jwt'), email: localStorage.getItem('jamat_dev_email'),
      modal: document.getElementById('login-modal').getAttribute('aria-hidden'), btnDisabled: document.getElementById('login-google').disabled,
      btnHidden: document.getElementById('login-google').hidden }));

    // 1. popup blocked -> inline message, button usable again
    await open();
    check('google button visible', !(await state()).btnHidden);
    await page.evaluate(() => { window.__fb.mode = 'blocked'; document.getElementById('login-google').click(); });
    await page.waitForFunction(() => !document.getElementById('login-status').hidden);
    let st = await state();
    check('popup opened inside the click', st.fb.syncWithClick === true);
    check('account chooser forced', st.fb.params && st.fb.params.prompt === 'select_account');
    check('popup-blocked message inline', /pop-ups/i.test(await statusText()), JSON.stringify(await statusText()));
    check('button re-enabled after failure', st.btnDisabled === false);

    // 2. user closes the popup -> silent
    await page.evaluate(() => { window.__fb.mode = 'closed'; document.getElementById('login-google').click(); });
    await new Promise(r => setTimeout(r, 300));
    check('cancel shows no error', (await statusText()) === '');

    // 3. exchange rejected -> firebase signed out, nothing stored
    exchangeMode = 'fail'; exchangeCalls = 0;
    await page.evaluate(() => { window.__fb.mode = 'ok'; document.getElementById('login-google').click(); });
    await page.waitForFunction(() => { const e = document.getElementById('login-status'); return !e.hidden && e.dataset.kind === 'error'; });
    st = await state();
    check('rejected exchange leaves no session', !st.jwt && !st.email && st.fb.signOuts === 1, JSON.stringify({ jwt: st.jwt, email: st.email, so: st.fb.signOuts }));
    check('rejected exchange not retried', exchangeCalls === 1);

    // 4. one 503 then success -> signed in after a single retry
    exchangeMode = 'flaky'; exchangeCalls = 0;
    await page.evaluate(() => { document.getElementById('login-google').click(); });
    await page.waitForFunction(() => localStorage.getItem('jamat_app_jwt') === 'app-jwt', { timeout: 8000 });
    await page.waitForFunction(() => document.getElementById('login-modal').getAttribute('aria-hidden') === 'true', { timeout: 8000 });
    st = await state();
    check('transient 503 recovered by retry', exchangeCalls === 2 && st.email === 'tester@example.com');
    check('modal closed after sign-in', st.modal === 'true');
    check('no page errors', errors.length === 0, errors.join(' | '));
  } finally {
    await browser.close();
    server.close();
  }
  if (fails.length) { console.log('FAILED: ' + fails.join(', ')); process.exit(1); }
})().catch(e => { console.error(e); process.exit(1); });
