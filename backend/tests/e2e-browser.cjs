/* BTBMS authenticated browser click-through via CDP (Node global WebSocket).
   Flow: register fresh passenger -> search -> open seat map -> select seat ->
   confirm booking -> pay exact amount -> e-ticket visible. Then screenshots. */
const fs = require('fs');

const BASE = 'http://localhost:5173';
const CDP = 'http://localhost:9222';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(new Date().toISOString(), ...a);

async function getWsUrl() {
  const targets = await (await fetch(`${CDP}/json/list`)).json();
  let page = targets.find((t) => t.type === 'page');
  if (!page) {
    page = await (await fetch(`${CDP}/json/new?about:blank`, { method: 'PUT' })).json();
  }
  return page.webSocketDebuggerUrl;
}

class CDPClient {
  constructor(ws) {
    this.ws = ws;
    this.id = 0;
    this.pending = new Map();
    ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(JSON.stringify(msg.error)));
        else resolve(msg.result);
      }
    };
  }
  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async evalJS(expression) {
    const res = await this.send('Runtime.evaluate', {
      expression, awaitPromise: true, returnByValue: true,
    });
    if (res.exceptionDetails) {
      throw new Error('JS exception: ' + JSON.stringify(res.exceptionDetails.exception?.description || res.exceptionDetails.text));
    }
    return res.result.value;
  }
  async screenshot(path) {
    const { data } = await this.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path, Buffer.from(data, 'base64'));
    log('screenshot:', path, fs.statSync(path).size, 'bytes');
  }
}

async function main() {
  const wsUrl = await getWsUrl();
  const ws = new WebSocket(wsUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  const c = new CDPClient(ws);
  await c.send('Page.enable');
  await c.send('Runtime.enable');
  await c.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });

  const email = `e2e${Date.now()}@test.rw`;
  const password = 'secret123';

  log('STEP 0 reset session (anonymous start)');
  await c.send('Page.navigate', { url: `${BASE}/` });
  await sleep(2500);
  await c.evalJS(`(() => { localStorage.clear(); sessionStorage.clear(); return 'cleared'; })()`);

  // 1) Register fresh passenger via UI — focus each field, then type real keystrokes
  log('STEP 1 register', email);
  await c.send('Page.navigate', { url: `${BASE}/register` });
  // Poll until the React form mounts (instead of a fixed sleep)
  let formReady = false;
  for (let i = 0; i < 40; i++) {
    const ready = await c.evalJS(`document.querySelectorAll('input').length >= 5`).catch(() => false);
    if (ready) { formReady = true; break; }
    await sleep(600);
  }
  if (!formReady) {
    const at = await c.evalJS(`location.href`).catch(() => 'eval-failed');
    throw new Error('register form never mounted; at=' + at);
  }
  const typeInto = async (selectorJs, text) => {
    const found = await c.evalJS(`(() => { const el = ${selectorJs}; if (!el) return false; el.focus(); el.select(); return true; })()`);
    if (!found) throw new Error('field not found: ' + selectorJs);
    await c.send('Input.insertText', { text });
    await sleep(250);
  };
  await typeInto(`document.querySelectorAll('input')[0]`, 'E2E Traveler');
  await typeInto(`document.querySelector('input[type="email"]')`, email);
  await typeInto(`document.querySelector('input[autocomplete="tel"]')`, '0788000777');
  await typeInto(`document.querySelectorAll('input[type="password"]')[0]`, password);
  await typeInto(`document.querySelectorAll('input[type="password"]')[1]`, password);
  let ok = await c.evalJS(`(() => { const inputs = [...document.querySelectorAll('input')]; return { values: inputs.map(i => i.value ? '[set]' : '[empty]'), n: inputs.length }; })()`);
  log('filled:', JSON.stringify(ok));
  await c.evalJS(`(() => { const b = [...document.querySelectorAll('button')].find(x => /register/i.test(x.textContent)); b && b.click(); return !!b; })()`);
  await sleep(4000);
  let state = await c.evalJS(`({ url: location.href, hasToken: !!localStorage.getItem('btbms_token'), bodyStart: document.body.innerText.slice(0,120) })`);
  log('after register:', JSON.stringify(state));
  if (!state.hasToken) throw new Error('FAIL: no token after register -> ' + JSON.stringify(state));

  // 2) Search trips
  log('STEP 2 search');
  await c.send('Page.navigate', { url: `${BASE}/search` });
  await sleep(4000);
  state = await c.evalJS(`({ url: location.href, trips: document.querySelectorAll('.trip-card').length, text: document.body.innerText.includes('Kigali') })`);
  log('search:', JSON.stringify(state));
  if (!state.trips) throw new Error('FAIL: no trip cards on search');

  // 3) Open seat map for first trip (link to /book/:id/seats)
  await c.evalJS(`(() => { const a = document.querySelector('.trip-card a[href^="/book/"]'); a && a.click(); return a ? a.getAttribute('href') : null; })()`);
  await sleep(4000);
  state = await c.evalJS(`({ url: location.href, seats: document.querySelectorAll('.seat').length, avail: document.querySelectorAll('.seat:not(.booked)').length })`);
  log('seatmap:', JSON.stringify(state));
  if (!state.seats) throw new Error('FAIL: seat map empty');

  // 4) Select first available seat, capture selection state
  await c.evalJS(`(() => { const s = document.querySelector('.seat:not(.booked)'); s && s.click(); return s ? s.textContent.trim() : null; })()`);
  await sleep(1200);
  state = await c.evalJS(`({ selected: document.querySelectorAll('.seat.selected').length, summary: document.body.innerText.match(/Selected seats:[^\\n]*/)?.[0] || '' })`);
  log('selected:', JSON.stringify(state));
  if (!state.selected) throw new Error('FAIL: seat not selected');
  await c.screenshot(require('os').tmpdir() + '/btbms-e2e-seats.png');

  // 5) Confirm booking -> navigates to payment
  await c.evalJS(`(() => { const b = [...document.querySelectorAll('button')].find(x => /confirm/i.test(x.textContent)); b && b.click(); return !!b; })()`);
  await sleep(4500);
  state = await c.evalJS(`({ url: location.href, hasPay: /complete payment/i.test(document.body.innerText), text: document.body.innerText.slice(0,200) })`);
  log('after confirm:', JSON.stringify(state));
  if (!/pay/.test(state.url)) throw new Error('FAIL: did not reach payment page');
  await c.screenshot(require('os').tmpdir() + '/btbms-e2e-payment.png');

  // 6) Pay (amount prefilled by PaymentPanel; if empty, fill booking total)
  const fillRes = await c.evalJS(`(() => {
    const amt = [...document.querySelectorAll('input')].find(i => i.type === 'number');
    if (amt && !amt.value) {
      const m = document.body.innerText.match(/Total amount\\s*RWF ([\\d,]+)/);
      const v = m ? m[1].replace(/,/g,'') : '';
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      setter.call(amt, v); amt.dispatchEvent(new Event('input', { bubbles: true }));
      return 'filled:' + v;
    }
    return 'prefilled:' + (amt ? amt.value : 'none');
  })()`);
  log('amount:', fillRes);
  await sleep(600);
  await c.evalJS(`(() => { const b = [...document.querySelectorAll('button')].find(x => /^Pay RWF/i.test(x.textContent.trim())); b && b.click(); return b ? b.textContent.trim() : 'no-pay-btn'; })()`);
  await sleep(5000);
  state = await c.evalJS(`({ url: location.href, hasTicket: /E-Ticket|Ticket number|TKT-/i.test(document.body.innerText), snippet: document.body.innerText.slice(0,300) })`);
  log('after pay:', JSON.stringify(state));
  const ticketText = state.snippet || '';
  if (!state.hasTicket && !/ticket/i.test(state.url)) {
    await c.screenshot(require('os').tmpdir() + '/btbms-e2e-fail.png');
    throw new Error('FAIL: no ticket after payment. snippet=' + ticketText);
  }
  await c.screenshot(require('os').tmpdir() + '/btbms-e2e-ticket.png');

  // 7) My bookings shows the paid booking
  await c.send('Page.navigate', { url: `${BASE}/app/bookings` });
  await sleep(4000);
  state = await c.evalJS(`({ hasPaid: /Paid/.test(document.body.innerText), hasRef: /BK-/.test(document.body.innerText) })`);
  log('mybookings:', JSON.stringify(state));

  log('E2E_PASS email=' + email);
  ws.close();
  process.exit(0);
}

main().catch((e) => { console.error('E2E_FAIL', e.message); process.exit(1); });
