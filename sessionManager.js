'use strict';

const fs = require('fs');
const path = require('path');
const puppeteer = require('puppeteer-extra');
const StealthPlugin = require('puppeteer-extra-plugin-stealth');
puppeteer.use(StealthPlugin());

const SESSIONS = new Map();
const DEBUG_DIR = process.env.DEBUG_DIR || path.join(__dirname, 'data', 'debug');
const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/118 Safari/537.36';

const now = () => new Date().toISOString();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function ensureDir(dir) { await fs.promises.mkdir(dir, { recursive: true }); }

async function snap(page, label, { fullPage = true } = {}) {
  try {
    await ensureDir(DEBUG_DIR);
    const file = path.join(DEBUG_DIR, `${Date.now()}_${label}.png`);
    await page.screenshot({ path: file, fullPage });
    console.log('📸', file);
    return file;
  } catch (e) {
    console.warn('screenshot failed:', e.message);
    return null;
  }
}

async function dumpHtml(page, label) {
  try {
    await ensureDir(DEBUG_DIR);
    const file = path.join(DEBUG_DIR, `${Date.now()}_${label}.html`);
    const html = await page.content();
    await fs.promises.writeFile(file, html, 'utf8');
    console.log('📝 HTML dump:', file);
    return file;
  } catch (e) {
    console.warn('html dump failed:', e.message);
    return null;
  }
}

// Proxy-Parser: URL-Format oder host:port:user:pass
function parseProxy(p) {
  if (!p) return null;
  if (p.startsWith('http://') || p.startsWith('https://')) {
    const u = new URL(p);
    return {
      scheme: u.protocol.replace(':','') || 'http',
      host: u.hostname,
      port: u.port || '8080',
      username: decodeURIComponent(u.username || ''),
      password: decodeURIComponent(u.password || ''),
    };
  }
  const parts = p.split(':');
  if (parts.length >= 4) {
    const [host, port, username, password] = parts;
    return { scheme: 'http', host, port, username, password };
  }
  if (parts.length >= 2) {
    const [host, port] = parts;
    return { scheme: 'http', host, port, username: '', password: '' };
  }
  return null;
}

function sessionInfo(s) {
  return {
    name: s.name,
    status: s.status,
    lastSeen: s.lastSeen,
    url: (() => { try { return s.page?.url?.() || null; } catch { return null; } })(),
  };
}

async function launchBrowser(cfg) {
  const proxy = parseProxy(cfg.proxy);
  const args = [
    '--no-sandbox',
    '--disable-setuid-sandbox',
    '--disable-dev-shm-usage',
    '--lang=de-DE,de',
    '--window-size=1366,900',
  ];
  if (proxy?.host && proxy?.port) {
    const proxyArg = `${proxy.scheme || 'http'}://${proxy.host}:${proxy.port}`;
    args.push(`--proxy-server=${proxyArg}`);
    console.log('🌐 Proxy via --proxy-server =', proxyArg);
  }
  const browser = await puppeteer.launch({
    headless: cfg.headless !== false,
    args,
    defaultViewport: { width: 1366, height: 900 },
  });
  const page = await browser.newPage();
  if (proxy?.username) {
    await page.authenticate({ username: proxy.username, password: proxy.password || '' });
  }
  await page.setUserAgent(USER_AGENT);
  await page.setExtraHTTPHeaders({ 'Accept-Language':'de-DE,de;q=0.9' });
  page.on('response', (resp) => { if (resp.status() === 407) console.warn('⚠️ resp 407', resp.url()); });
  return { browser, page };
}

async function handleCookieBanner(page) {
  const selectors = [
    '#onetrust-accept-btn-handler',
    '[data-qa="cookie-accept"]',
    'button[aria-label="Alle akzeptieren"]',
    'button[aria-label="Akzeptieren"]',
    '#didomi-notice-agree-button'
  ];
  const start = Date.now();
  while (Date.now() - start < 4000) {
    for (const sel of selectors) {
      const el = await page.$(sel);
      if (el) { await el.click().catch(()=>{}); await sleep(300); return; }
    }
    await sleep(200);
  }
}

async function loginKaufmich(page, { username, password }) {
  const loginUrl = 'https://www.kaufmich.com/login?r=%2Fmessenger';
  const resp = await page.goto(loginUrl, { waitUntil:'domcontentloaded', timeout: 45000 });
  if (resp && [407,401,403,429,503].includes(resp.status())) {
    await snap(page, `blocked_${resp.status()}`);
    await dumpHtml(page, `blocked_${resp.status()}`);
    throw new Error('Zugriff blockiert (HTTP ' + resp.status() + ')');
  }
  await handleCookieBanner(page);
  const userSels = [
    '[data-testid="login-widget-username-input"]',
    'input[name="username"]',
    'input[name="email"]',
    '#username',
    'input[type="text"]'
  ];
  const passSels = [
    '[data-testid="login-widget-password-input"]',
    'input[name="password"]',
    '#password',
    'input[type="password"]'
  ];
  let userSel=null, passSel=null;
  for (const s of userSels) { if (!userSel && await page.$(s)) userSel=s; }
  for (const s of passSels) { if (!passSel && await page.$(s)) passSel=s; }
  if (!userSel || !passSel) {
    await snap(page, 'login_selectors_missing');
    await dumpHtml(page, 'login_selectors_missing');
    throw new Error('Login-Selektoren nicht gefunden');
  }
  await page.click(userSel); await page.type(userSel, username, { delay: 30 });
  await page.click(passSel); await page.type(passSel, password, { delay: 30 });
  const submitSel = '[data-testid="login-widget-login-button"]';
  if (await page.$(submitSel)) {
    await page.click(submitSel).catch(()=>{});
  } else {
    // Fallback: sichtbarer Button oder Enter
    const clicked = await page.evaluate(() => {
      const want = ['login','einloggen','anmelden','log in'];
      const norm = s => (s||'').trim().toLowerCase();
      for (const el of document.querySelectorAll('button,a,div,span')) {
        const t = norm(el.innerText || el.textContent);
        if (want.some(w => t.includes(w))) { el.click(); return true; }
      }
      return false;
    }).catch(()=>false);
    if (!clicked) await page.keyboard.press('Enter');
  }
  await sleep(2000);
  if (page.url().toLowerCase().includes('captcha')) {
    await snap(page, 'captcha_detected');
    await dumpHtml(page, 'captcha_detected');
    throw new Error('Captcha während Login erkannt');
  }
}

async function gotoMessenger(page) {
  if (!page.url().includes('/messenger')) {
    const resp = await page.goto('https://www.kaufmich.com/messenger', { waitUntil:'domcontentloaded', timeout: 45000 });
    if (resp && [403,429,503].includes(resp.status())) {
      await snap(page, `messenger_blocked_${resp.status()}`);
      await dumpHtml(page, `messenger_blocked_${resp.status()}`);
      throw new Error('Messenger blockiert (HTTP ' + resp.status() + ')');
    }
  }
  await sleep(1500);
}

async function pollOnce(sess) {
  const { page, name } = sess;
  const ok = await page.evaluate(() =>
    document.readyState === 'complete' || document.readyState === 'interactive'
  ).catch(() => false);
  if (!ok) await page.reload({ waitUntil:'domcontentloaded' });
  sess.lastSeen = now();
  const maybeLoggedOut = await page.$('[data-testid="header-login-button"]');
  if (maybeLoggedOut) console.warn(`[${name}] ⚠️ Eventuell ausgeloggt.`);
}

async function startLoop(sess) {
  const base=25000, jitter=()=> base + Math.random()*15000|0;
  const tick=async ()=>{
    if (sess.status!=='running') return;
    await pollOnce(sess).catch(e=>console.warn(`[${sess.name}] poll error:`, e.message));
    sess.timer = setTimeout(tick, jitter());
  };
  sess.timer = setTimeout(tick, 3000);
}

module.exports = {
  async list() {
    return Array.from(SESSIONS.values()).map(sessionInfo);
  },

  async start(cfg) {
    const name = cfg?.name || 'default';
    if (!cfg?.username || !cfg?.password) throw new Error('username/password erforderlich');
    if (SESSIONS.has(name)) await this.stop(name).catch(()=>{});
    await ensureDir(DEBUG_DIR);
    const sess = { name, cfg, status:'starting', lastSeen:now(), browser:null, page:null, timer:null };
    SESSIONS.set(name, sess);
    try {
      const { browser, page } = await launchBrowser(cfg);
      sess.browser = browser; sess.page = page;
      await loginKaufmich(page, { username: cfg.username, password: cfg.password })
        .catch(async (e) => { await snap(page, 'login_failed'); await dumpHtml(page,'login_failed'); throw e; });
      await gotoMessenger(page)
        .catch(async (e) => { await snap(page, 'goto_messenger_failed'); await dumpHtml(page,'goto_messenger_failed'); throw e; });
      await snap(page, 'after_login_ok');
      sess.status='running'; sess.lastSeen=now();
      await startLoop(sess);
      console.log(`[${name}] ✅ Session läuft.`);
    } catch (e) {
      console.error(`[${name}] ❌ start error:`, e.message);
      sess.status='error'; sess.lastSeen=now();
      try { await sess.browser?.close(); } catch {}
    }
  },

  async stop(name) {
    const s = SESSIONS.get(name); if (!s) return;
    s.status='stopping'; if (s.timer){ clearTimeout(s.timer); s.timer=null; }
    try { await s.browser?.close(); } catch {}
    s.status='stopped'; s.lastSeen=now();
    console.log(`[${name}] ⏹️ gestoppt`);
  },

  async restart(name) {
    const s = SESSIONS.get(name); if (!s) throw new Error('unknown session');
    const cfg = s.cfg; await this.stop(name); await this.start(cfg);
  },

  async handleChatwootWebhook(payload) {
    if (payload?.message_type !== 'outgoing') return;
    console.log('[webhook] outgoing:', (payload?.content || '').slice(0, 140));
    // TODO: Chatwoot-Outbox an Kaufmich senden (Mapping über s.cfg.chatwoot etc.)
  },

  async shutdown() {
    for (const n of Array.from(SESSIONS.keys())) {
      try { await this.stop(n); } catch {}
    }
  }
};
