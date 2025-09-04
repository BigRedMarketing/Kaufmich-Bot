'use strict';

const fs = require('fs');
const path = require('path');
const os = require('os');
const express = require('express');

const PORT = Number(process.env.PORT || 3000);
const DEBUG_DIR = process.env.DEBUG_DIR || path.join(__dirname, 'data', 'debug');
const HEADLESS = (process.env.HEADLESS || 'true').toLowerCase() !== 'false';
const CHATWOOT_URL   = process.env.CHATWOOT_URL   || '';
const CHATWOOT_TOKEN = process.env.CHATWOOT_TOKEN || '';
const CHATWOOT_INBOX = process.env.CHATWOOT_INBOX || '';

let SessionManager;
try {
  SessionManager = require('./sessionManager');
} catch (e) {
  console.warn('⚠️  sessionManager.js nicht gefunden – verwende No-Op-Stubs:', e.message);
  SessionManager = {
    list: async () => [],
    start: async (cfg) => { console.log('Stub start()', cfg?.name); },
    stop: async (name) => { console.log('Stub stop()', name); },
    restart: async (name) => { console.log('Stub restart()', name); },
    handleChatwootWebhook: async (payload) => { console.log('Stub handleChatwootWebhook()', payload?.event); },
    shutdown: async () => { console.log('Stub shutdown()'); },
  };
}

const app = express();
app.set('trust proxy', true);
app.disable('x-powered-by');
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: false }));

app.use((req, _res, next) => {
  console.log(`[${new Date().toISOString()}] ${req.method} ${req.path}`);
  next();
});

app.use('/ui', express.static(path.join(__dirname, 'ui'), {
  maxAge: '1h',
  setHeaders: (res) => { res.setHeader('Cache-Control', 'public, max-age=3600'); }
}));

app.use('/debug', express.static(DEBUG_DIR, {
  maxAge: '300',
  setHeaders: (res) => { res.setHeader('Cache-Control', 'public, max-age=300'); }
}));

app.get('/', (req, res) => {
  const indexPath = path.join(__dirname, 'ui', 'index.html');
  fs.access(indexPath, fs.constants.F_OK, (err) => {
    if (err) {
      res.status(200).type('html').send(`<!doctype html><html lang="de"><head><meta charset="utf-8"/><title>Kaufmich-Bot</title></head><body style="font-family: system-ui, sans-serif; padding: 24px;"><h1>🧩 Kaufmich-Bot</h1><p>Die UI ist (noch) nicht vorhanden. Lege <code>./ui/index.html</code> an.</p><ul><li><a href="/health">/health</a></li><li><a href="/api/sessions">/api/sessions</a></li><li><a href="/debug/">/debug/</a> (Screenshots/HTML-Dumps)</li></ul></body></html>`);
    } else {
      res.sendFile(indexPath);
    }
  });
});

app.get('/health', (_req, res) => {
  res.json({
    ok: true,
    uptime: process.uptime(),
    pid: process.pid,
    hostname: os.hostname(),
    headless: HEADLESS,
    chatwoot: {
      url: Boolean(CHATWOOT_URL),
      token: CHATWOOT_TOKEN ? `set(${CHATWOOT_TOKEN.length} chars)` : 'unset',
      inbox: CHATWOOT_INBOX || 'unset',
    },
    ts: Date.now(),
  });
});

app.get('/api/version', (_req, res) => {
  res.json({
    node: process.version,
    platform: process.platform,
    arch: process.arch,
    cwd: process.cwd(),
  });
});

app.get('/api/sessions', async (_req, res) => {
  try {
    const list = await SessionManager.list();
    res.json(Array.isArray(list) ? list : []);
  } catch (e) {
    console.error('list() error:', e);
    res.status(500).json({ error: String(e) });
  }
});

app.post('/api/accounts', async (req, res) => {
  try {
    const payload = req.body || {};
    if (!payload.name)     return res.status(400).json({ error: 'name required' });
    if (!payload.username) return res.status(400).json({ error: 'username required' });
    if (!payload.password) return res.status(400).json({ error: 'password required' });
    payload.chatwoot = payload.chatwoot || {};
    payload.chatwoot.url = payload.chatwoot.url || CHATWOOT_URL;
    payload.chatwoot.token = payload.chatwoot.token || CHATWOOT_TOKEN;
    payload.chatwoot.inbox_identifier = payload.chatwoot.inbox_identifier || CHATWOOT_INBOX;
    payload.headless = (typeof payload.headless === 'boolean') ? payload.headless : HEADLESS;
    payload.debugDir = DEBUG_DIR;
    await SessionManager.start(payload);
    res.json({ ok: true });
  } catch (e) {
    console.error('start() error:', e);
    res.status(500).json({ error: String(e) });
  }
});

app.post('/api/accounts/:name/stop', async (req, res) => {
  try {
    await SessionManager.stop(req.params.name);
    res.json({ ok: true });
  } catch (e) {
    console.error('stop() error:', e);
    res.status(500).json({ error: String(e) });
  }
});

app.post('/api/accounts/:name/restart', async (req, res) => {
  try {
    await SessionManager.restart(req.params.name);
    res.json({ ok: true });
  } catch (e) {
    console.error('restart() error:', e);
    res.status(500).json({ error: String(e) });
  }
});

app.post('/webhook/chatwoot', async (req, res) => {
  try {
    const payload = req.body || {};
    res.status(200).json({ ok: true });
    process.nextTick(async () => {
      try {
        await SessionManager.handleChatwootWebhook(payload);
      } catch (err) {
        console.error('handleChatwootWebhook() error:', err);
      }
    });
  } catch (e) {
    console.error('webhook error:', e);
    res.status(200).json({ ok: true, note: 'handled with error' });
  }
});

app.use((err, _req, res, _next) => {
  console.error('Unexpected error middleware:', err);
  res.status(500).json({ error: 'internal_error', detail: String(err) });
});

const server = app.listen(PORT, '0.0.0.0', () => {
  console.log(`🚀 Kaufmich-Bot HTTP server listening on http://0.0.0.0:${PORT}`);
});

async function shutdown(signal) {
  try {
    console.log(`\n${signal} received — shutting down gracefully…`);
    if (server) {
      await new Promise((resolve) => server.close(resolve));
      console.log('HTTP server closed.');
    }
    if (typeof SessionManager.shutdown === 'function') {
      await SessionManager.shutdown();
    }
  } catch (e) {
    console.error('shutdown error:', e);
  } finally {
    process.exit(0);
  }
}

process.on('SIGINT',  () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('unhandledRejection', (reason) => { console.error('UnhandledRejection:', reason); });
process.on('uncaughtException', (err) => { console.error('UncaughtException:', err); });
