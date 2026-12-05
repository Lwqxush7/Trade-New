import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import dns from 'dns/promises';
import net from 'net';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.disable('x-powered-by');
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  next();
});
app.use(express.json({ limit: '32kb' }));

// Lightweight in-memory IP rate limiter for /api/* routes
const apiRateBuckets = new Map();
function createRateLimiter(maxPerMin, bucketPrefix) {
  return (req, res, next) => {
    const ip = String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'local').split(',')[0].trim();
    const key = `${bucketPrefix}:${ip}`;
    const now = Date.now();
    let entry = apiRateBuckets.get(key);
    if (!entry || now - entry.windowStart > 60000) {
      entry = { windowStart: now, count: 0 };
    }
    entry.count += 1;
    apiRateBuckets.set(key, entry);
    if (apiRateBuckets.size > 1200) {
      for (const [k, v] of apiRateBuckets.entries()) {
        if (now - v.windowStart > 60000) apiRateBuckets.delete(k);
      }
    }
    if (entry.count > maxPerMin) {
      return res.status(429).json({ error: 'Çok fazla istek gönderildi. Lütfen kısa süre sonra tekrar deneyin.' });
    }
    return next();
  };
}
app.use('/api/', createRateLimiter(180, 'read'));
app.use(['/api/alerts/webhook', '/api/alerts/sync', '/api/community/ideas'], (req, res, next) => {
  if (req.method === 'POST') return createRateLimiter(30, 'write')(req, res, next);
  return next();
});

// Serve /public assets both at /public/* and /* without exposing repository root files
const publicDir = path.join(__dirname, 'public');
app.use('/public', express.static(publicDir));
app.use(express.static(publicDir));

// Explicit root asset allowlist (blocks /server.js, /package.json, /tests/*, /firestore.rules, etc.)
const ROOT_PUBLIC_FILES = Object.freeze({
  '/sw.js': { file: 'sw.js', headers: { 'Cache-Control': 'no-cache, no-store, must-revalidate', 'Content-Type': 'application/javascript; charset=utf-8' } },
  '/manifest.json': { file: 'manifest.json', headers: { 'Content-Type': 'application/manifest+json; charset=utf-8' } },
  '/icon.svg': { file: 'icon.svg', headers: { 'Content-Type': 'image/svg+xml; charset=utf-8' } },
  '/apple-touch-icon.png': { file: 'apple-touch-icon.png', headers: { 'Content-Type': 'image/png' } },
  '/pwa-192x192.png': { file: 'pwa-192x192.png', headers: { 'Content-Type': 'image/png' } },
  '/firebase-applet-config.json': { file: 'firebase-applet-config.json', headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-cache' } },
  '/index.html': { file: 'index.html', headers: { 'Content-Type': 'text/html; charset=utf-8' } }
});
for (const [routePath, meta] of Object.entries(ROOT_PUBLIC_FILES)) {
  app.get(routePath, (_req, res) => {
    for (const [hk, hv] of Object.entries(meta.headers)) res.setHeader(hk, hv);
    res.sendFile(path.join(__dirname, meta.file), err => {
      if (err && !res.headersSent) res.status(404).end();
    });
  });
}

const ALLOWED_INTERVALS = new Set(['1m', '3m', '5m', '15m', '30m', '1h', '2h', '4h', '6h', '12h', '1d', '3d', '1w', '1M']);
const YAHOO_SYMBOL_MAP = Object.freeze({
  AAPL: 'AAPL', NVDA: 'NVDA', MSFT: 'MSFT', TSLA: 'TSLA', NFLX: 'NFLX',
  JPM: 'JPM', KO: 'KO', THYAO: 'THYAO.IS', ASELS: 'ASELS.IS', SHEL: 'SHEL.L', SAP: 'SAP.DE',
  EURUSD: 'EURUSD=X', GBPUSD: 'GBPUSD=X', USDTRY: 'TRY=X', EURTRY: 'EURTRY=X', USDJPY: 'JPY=X', DXY: 'DX-Y.NYB',
  SPX: '^GSPC', NDX: '^NDX', XU100: 'XU100.IS', NI225: '^N225', '000001': '000001.SS',
  UKX: '^FTSE', DAX: '^GDAXI', PX1: '^FCHI',
  XAUUSD: 'GC=F', XAGUSD: 'SI=F', USOIL: 'CL=F', NGAS: 'NG=F',
  'CL1!': 'CL=F', 'NG1!': 'NG=F', 'GC1!': 'GC=F', 'HG1!': 'HG=F',
  US10Y: '^TNX', SPY: 'SPY', QQQ: 'QQQ', IWM: 'IWM'
});
const YAHOO_INTERVAL_MAP = Object.freeze({
  '1m': '1m', '3m': '5m', '5m': '5m', '15m': '15m', '30m': '30m',
  '1h': '60m', '2h': '60m', '4h': '60m', '6h': '60m', '12h': '60m',
  '1d': '1d', '3d': '1d', '1w': '1wk', '1M': '1mo'
});
const INTERVAL_SEC_MAP = Object.freeze({
  '1m': 60, '3m': 180, '5m': 300, '15m': 900, '30m': 1800,
  '1h': 3600, '2h': 7200, '4h': 14400, '6h': 21600, '12h': 43200,
  '1d': 86400, '3d': 259200, '1w': 604800, '1M': 2592000
});
const CACHE_TTL_MS = 25000;
const proxyCache = new Map();
const serverAlertsStore = new Map();
const communityIdeasStore = [];
const sseClients = new Set();

function resolveAlertScope(req) {
  const hdr = String(req.headers['x-client-id'] || req.body?.clientId || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40);
  if (hdr.length >= 6) return `cid:${hdr}`;
  const ip = String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'local').split(',')[0].trim();
  return `ip:${ip.replace(/[^a-zA-Z0-9.:_-]/g, '').slice(0, 45) || 'local'}`;
}

function getCached(key) {
  const item = proxyCache.get(key);
  if (!item) return null;
  if (Date.now() - item.ts > CACHE_TTL_MS) {
    proxyCache.delete(key);
    return null;
  }
  return item.data;
}

function setCached(key, data) {
  if (proxyCache.size > 140) {
    const firstKey = proxyCache.keys().next().value;
    if (firstKey) proxyCache.delete(firstKey);
  }
  proxyCache.set(key, { ts: Date.now(), data });
}

function stripXmlTags(raw) {
  return String(raw || '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function isPrivateOrBlockedIp(ip) {
  if (!ip) return true;
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    if (parts[0] === 10 || parts[0] === 127 || parts[0] === 0) return true;
    if (parts[0] === 169 && parts[1] === 254) return true;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
    if (parts[0] >= 224) return true;
    return false;
  }
  if (net.isIPv6(ip)) {
    const low = ip.toLowerCase();
    if (low.startsWith('::ffff:')) {
      const mapped = low.slice(7);
      if (net.isIPv4(mapped)) return isPrivateOrBlockedIp(mapped);
    }
    return low === '::1' || low === '::' || low.startsWith('fc') || low.startsWith('fd') || low.startsWith('fe80');
  }
  return true;
}

async function validateExternalWebhookUrl(rawUrl) {
  let parsed;
  try {
    parsed = new URL(String(rawUrl || '').trim());
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:') return null;
  const host = parsed.hostname.toLowerCase();
  if (!host || host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) return null;
  if (net.isIP(host)) {
    if (isPrivateOrBlockedIp(host)) return null;
    return parsed;
  }
  try {
    const records = await dns.lookup(host, { all: true });
    if (!records.length || records.some(r => isPrivateOrBlockedIp(r.address))) return null;
  } catch {
    return null;
  }
  return parsed;
}

const DEFAULT_TICKER_PAIRS = ['BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'BNBUSDT', 'XRPUSDT', 'ADAUSDT', 'AVAXUSDT', 'LINKUSDT', 'DOGEUSDT', 'DOTUSDT'];

async function buildTickerBundle() {
  const cached = getCached('ticker_bundle');
  if (cached) return cached;

  let crypto = [];
  let fx = null;
  try {
    const r = await fetch(`https://api.binance.com/api/v3/ticker/24hr?symbols=${encodeURIComponent(JSON.stringify(DEFAULT_TICKER_PAIRS))}`, {
      signal: AbortSignal.timeout(4500)
    });
    if (r.ok) {
      const rows = await r.json();
      if (Array.isArray(rows)) {
        crypto = rows.map(row => ({
          symbol: String(row.symbol || ''),
          price: Number(row.lastPrice) || 0,
          changePct: Number(row.priceChangePercent) || 0,
          high24: Number(row.highPrice) || 0,
          low24: Number(row.lowPrice) || 0,
          volume: Number(row.quoteVolume) || 0
        })).filter(x => x.symbol && x.price > 0);
      }
    }
  } catch {}

  try {
    const fxRes = await fetch('https://open.er-api.com/v6/latest/USD', { signal: AbortSignal.timeout(4000) });
    if (fxRes.ok) {
      const fxJson = await fxRes.json();
      if (fxJson && fxJson.rates) {
        fx = {
          EURUSD: fxJson.rates.EUR ? Number((1 / fxJson.rates.EUR).toFixed(4)) : null,
          GBPUSD: fxJson.rates.GBP ? Number((1 / fxJson.rates.GBP).toFixed(4)) : null,
          USDJPY: fxJson.rates.JPY ? Number(fxJson.rates.JPY.toFixed(2)) : null,
          USDTRY: fxJson.rates.TRY ? Number(fxJson.rates.TRY.toFixed(4)) : null
        };
      }
    }
  } catch {}

  const payload = { ts: Date.now(), source: crypto.length ? 'proxy-live' : 'proxy-partial', crypto, fx };
  setCached('ticker_bundle', payload);
  return payload;
}

async function fetchYahooBars(symbol, interval, limit = 260, beforeSec = 0) {
  const ySym = YAHOO_SYMBOL_MAP[symbol];
  if (!ySym) return null;
  const yInt = YAHOO_INTERVAL_MAP[interval] || '15m';
  const stepSec = INTERVAL_SEC_MAP[interval] || 900;
  const period2 = beforeSec > 0 ? Math.floor(beforeSec) : Math.floor(Date.now() / 1000);
  const lookbackMult = yInt === '1m' ? 5 : yInt === '5m' || yInt === '15m' ? 40 : yInt === '60m' ? 120 : 400;
  const maxSpan = yInt === '1m' ? 5 * 86400 : (yInt === '5m' || yInt === '15m' || yInt === '30m') ? 55 * 86400 : 720 * 86400;
  const spanSec = Math.min(maxSpan, Math.max(86400 * 3, limit * stepSec * (interval === '4h' ? 1 : 2) + lookbackMult * 60));
  const period1 = Math.max(0, period2 - spanSec);
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ySym)}?interval=${encodeURIComponent(yInt)}&period1=${period1}&period2=${period2}`;
  const r = await fetch(url, {
    headers: { 'User-Agent': 'ApexChart/1.0' },
    signal: AbortSignal.timeout(4500)
  });
  if (!r.ok) return null;
  const json = await r.json();
  const result = json?.chart?.result?.[0];
  const tsList = result?.timestamp;
  const quote = result?.indicators?.quote?.[0];
  if (!Array.isArray(tsList) || !quote) return null;

  let bars = [];
  for (let i = 0; i < tsList.length; i++) {
    const t = Number(tsList[i]);
    const o = Number(quote.open?.[i]);
    const h = Number(quote.high?.[i]);
    const l = Number(quote.low?.[i]);
    const c = Number(quote.close?.[i]);
    const v = Number(quote.volume?.[i]) || 0;
    if (!Number.isFinite(t) || !Number.isFinite(c) || c <= 0) continue;
    bars.push({
      time: t,
      open: Number.isFinite(o) ? o : c,
      high: Number.isFinite(h) ? h : c,
      low: Number.isFinite(l) ? l : c,
      close: c,
      volume: Math.max(10, Math.round(v || 1000))
    });
  }
  if (interval === '4h' && bars.length >= 4) {
    const agg = [];
    for (let i = 0; i < bars.length; i += 4) {
      const slice = bars.slice(i, i + 4);
      if (!slice.length) continue;
      agg.push({
        time: slice[0].time,
        open: slice[0].open,
        high: Math.max(...slice.map(x => x.high)),
        low: Math.min(...slice.map(x => x.low)),
        close: slice[slice.length - 1].close,
        volume: slice.reduce((s, x) => s + x.volume, 0)
      });
    }
    bars = agg;
  }
  if (beforeSec > 0) {
    bars = bars.filter(b => b.time < beforeSec);
  }
  return bars.slice(-limit);
}

function buildWebhookPayload(body, format = 'generic') {
  const sym = String(body.symbol || 'SEMBOl').slice(0, 24);
  const cond = String(body.condition || 'alert').slice(0, 48);
  const target = Number(body.targetPrice ?? body.price) || 0;
  const trigger = Number(body.triggeredPrice ?? body.price) || target;
  const note = String(body.note || '').slice(0, 140);
  const isTest = Boolean(body.isTest);
  const title = isTest ? `ApexChart Webhook Testi (${sym})` : `ApexChart Alarmı: ${sym}`;
  const textLine = `${title} · Koşul: ${cond} · Hedef: ${target} · Anlık: ${trigger}${note ? ` · Not: ${note}` : ''}`;

  if (format === 'discord') {
    return {
      content: textLine,
      embeds: [{
        title,
        color: 2712319,
        fields: [
          { name: 'Sembol', value: sym, inline: true },
          { name: 'Koşul', value: cond, inline: true },
          { name: 'Fiyat', value: `${trigger} (Hedef: ${target})`, inline: true }
        ],
        footer: { text: 'ApexChart Terminal' },
        timestamp: new Date().toISOString()
      }]
    };
  }
  if (format === 'telegram') {
    return {
      text: `<b>${title}</b>\nSembol: <code>${sym}</code>\nKoşul: ${cond}\nHedef: <b>${target}</b> | Güncel: <b>${trigger}</b>${note ? `\nNot: ${note}` : ''}`,
      parse_mode: 'HTML'
    };
  }
  return {
    event: isTest ? 'webhook_test' : 'price_alert',
    symbol: sym,
    condition: cond,
    targetPrice: target,
    triggeredPrice: trigger,
    note,
    ts: new Date().toISOString()
  };
}

async function deliverWebhook(rawUrl, body, format = 'generic') {
  const validUrl = await validateExternalWebhookUrl(rawUrl);
  if (!validUrl) return { delivered: false, error: 'Geçersiz webhook adresi' };
  const payload = buildWebhookPayload(body, format);
  try {
    const r = await fetch(validUrl.toString(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(3500)
    });
    return { delivered: r.ok, status: r.status };
  } catch {
    return { delivered: false, error: 'Webhook bağlantısı başarısız' };
  }
}

app.get('/api/market/ticker', async (_req, res) => {
  const payload = await buildTickerBundle();
  return res.json(payload);
});

app.get('/api/market/multi-quote', async (_req, res) => {
  const cached = getCached('multi_quote_v1');
  if (cached) return res.json(cached);

  const quotes = {};
  const prioritySyms = ['AAPL', 'NVDA', 'MSFT', 'TSLA', 'THYAO', 'XU100', 'SPX', 'NDX', 'XAUUSD', 'USOIL', 'US10Y', 'SPY'];
  await Promise.allSettled(prioritySyms.map(async sym => {
    const ySym = YAHOO_SYMBOL_MAP[sym];
    if (!ySym) return;
    try {
      const r = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ySym)}?interval=1d&range=5d`, {
        headers: { 'User-Agent': 'ApexChart/1.0' },
        signal: AbortSignal.timeout(3200)
      });
      if (!r.ok) return;
      const json = await r.json();
      const meta = json?.chart?.result?.[0]?.meta;
      const price = Number(meta?.regularMarketPrice);
      const prevClose = Number(meta?.chartPreviousClose || meta?.previousClose);
      if (Number.isFinite(price) && price > 0) {
        const chg = Number.isFinite(prevClose) && prevClose > 0 ? Number((((price - prevClose) / prevClose) * 100).toFixed(2)) : 0;
        quotes[sym] = {
          symbol: sym,
          price,
          changePct: chg,
          high: Number(meta?.regularMarketDayHigh) || price,
          low: Number(meta?.regularMarketDayLow) || price
        };
      }
    } catch {}
  }));

  const payload = { ts: Date.now(), liveCount: Object.keys(quotes).length, quotes };
  proxyCache.set('multi_quote_v1', { ts: Date.now() + 20000, data: payload }); // ~45s effective cache
  return res.json(payload);
});

app.get('/api/market/feed', async (_req, res) => {
  const cached = getCached('market_feed_v1');
  if (cached) return res.json(cached);

  const feeds = [
    { url: 'https://cointelegraph.com/rss', cat: 'Kripto Analizi', source: 'CoinTelegraph RSS' },
    { url: 'https://www.coindesk.com/arc/outboundfeeds/rss/', cat: 'Kripto Piyasası', source: 'CoinDesk RSS' }
  ];
  const news = [];
  await Promise.allSettled(feeds.map(async f => {
    try {
      const r = await fetch(f.url, { headers: { 'User-Agent': 'ApexChart/1.0' }, signal: AbortSignal.timeout(3500) });
      if (!r.ok) return;
      const xml = await r.text();
      const items = xml.match(/<item[\s\S]*?<\/item>/gi) || [];
      for (const rawItem of items.slice(0, 6)) {
        const title = stripXmlTags((rawItem.match(/<title>([\s\S]*?)<\/title>/i) || [])[1]).slice(0, 140);
        const desc = stripXmlTags((rawItem.match(/<description>([\s\S]*?)<\/description>/i) || [])[1]).slice(0, 240);
        const pub = stripXmlTags((rawItem.match(/<pubDate>([\s\S]*?)<\/pubDate>/i) || [])[1]);
        if (!title) continue;
        const upTitle = title.toUpperCase();
        const symbol = upTitle.includes('ETH') ? 'ETHUSDT' : upTitle.includes('SOL') ? 'SOLUSDT' : upTitle.includes('XRP') ? 'XRPUSDT' : 'BTCUSDT';
        news.push({
          id: 'rss-' + Math.abs(title.split('').reduce((a, c) => ((a << 5) - a + c.charCodeAt(0)) | 0, 0)),
          symbol,
          category: f.cat,
          source: f.source,
          author: f.source,
          time: pub ? new Date(pub).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' }) : 'Canlı',
          title,
          excerpt: desc || title,
          body: desc || title,
          boosts: 42 + news.length * 7,
          comments: 6 + news.length,
          popularScore: 95 - news.length,
          chartType: upTitle.includes('DROP') || upTitle.includes('FALL') || upTitle.includes('CRASH') ? 'bear' : 'bull',
          isLiveFeed: true
        });
      }
    } catch {}
  }));

  const payload = { ts: Date.now(), live: news.length > 0, news: news.slice(0, 10) };
  proxyCache.set('market_feed_v1', { ts: Date.now() + 90000, data: payload }); // ~2 min cache
  return res.json(payload);
});

app.get('/api/market/klines', async (req, res) => {
  const rawSym = String(req.query.symbol || '').toUpperCase().replace(/[^A-Z0-9!]/g, '');
  const interval = String(req.query.interval || '15m');
  const limit = Math.max(30, Math.min(500, Number(req.query.limit) || 260));
  const beforeSec = Math.max(0, Number(req.query.before) || 0);
  if (!/^[A-Z0-9!]{2,16}$/.test(rawSym) || !ALLOWED_INTERVALS.has(interval)) {
    return res.status(400).json({ error: 'Geçersiz sembol veya zaman dilimi.' });
  }
  const cacheKey = `kline:${rawSym}:${interval}:${limit}:${beforeSec}`;
  const cached = getCached(cacheKey);
  if (cached) return res.json(cached);

  if (YAHOO_SYMBOL_MAP[rawSym]) {
    try {
      const yBars = await fetchYahooBars(rawSym, interval, limit, beforeSec);
      if (Array.isArray(yBars) && yBars.length) {
        const payload = { symbol: rawSym, interval, source: 'yahoo-live', bars: yBars };
        setCached(cacheKey, payload);
        return res.json(payload);
      }
    } catch {}
    return res.status(502).json({ error: 'Harici piyasa verisi geçici olarak alınamadı.' });
  }

  try {
    const endTimeQuery = beforeSec > 0 ? `&endTime=${Math.floor(beforeSec * 1000) - 1}` : '';
    const upstream = `https://api.binance.com/api/v3/klines?symbol=${encodeURIComponent(rawSym)}&interval=${encodeURIComponent(interval)}&limit=${limit}${endTimeQuery}`;
    const r = await fetch(upstream, { signal: AbortSignal.timeout(4500) });
    if (!r.ok) return res.status(502).json({ error: 'Üst piyasa kaynağı yanıt vermedi.' });
    const raw = await r.json();
    const bars = Array.isArray(raw) ? raw.map(k => ({
      time: Math.floor(Number(k[0]) / 1000),
      open: Number(k[1]),
      high: Number(k[2]),
      low: Number(k[3]),
      close: Number(k[4]),
      volume: Number(k[5])
    })) : [];
    const payload = { symbol: rawSym, interval, source: 'binance-live', bars };
    setCached(cacheKey, payload);
    return res.json(payload);
  } catch {
    return res.status(502).json({ error: 'Piyasa verisi alınamadı.' });
  }
});

app.get('/api/market/depth', async (req, res) => {
  const symbol = String(req.query.symbol || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const limit = Math.max(5, Math.min(50, Number(req.query.limit) || 14));
  if (!/^[A-Z0-9]{4,16}$/.test(symbol)) {
    return res.status(400).json({ error: 'Geçersiz sembol.' });
  }
  const cacheKey = `depth:${symbol}:${limit}`;
  const cached = getCached(cacheKey);
  if (cached) return res.json(cached);

  try {
    const upstream = `https://api.binance.com/api/v3/depth?symbol=${encodeURIComponent(symbol)}&limit=${limit}`;
    const r = await fetch(upstream, { signal: AbortSignal.timeout(4000) });
    if (!r.ok) return res.status(502).json({ error: 'Emir defteri alınamadı.' });
    const d = await r.json();
    const payload = {
      symbol,
      asks: (d.asks || []).slice(0, limit).map(x => ({ price: parseFloat(x[0]), qty: parseFloat(x[1]) })).filter(x => Number.isFinite(x.price)),
      bids: (d.bids || []).slice(0, limit).map(x => ({ price: parseFloat(x[0]), qty: parseFloat(x[1]) })).filter(x => Number.isFinite(x.price))
    };
    proxyCache.set(cacheKey, { ts: Date.now() - 18000, data: payload });
    return res.json(payload);
  } catch {
    return res.status(502).json({ error: 'Emir defteri kaynağına ulaşılamadı.' });
  }
});

app.get('/api/market/trades', async (req, res) => {
  const symbol = String(req.query.symbol || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const limit = Math.max(5, Math.min(50, Number(req.query.limit) || 20));
  if (!/^[A-Z0-9]{4,16}$/.test(symbol)) {
    return res.status(400).json({ error: 'Geçersiz sembol.' });
  }
  const cacheKey = `trades:${symbol}:${limit}`;
  const cached = getCached(cacheKey);
  if (cached) return res.json(cached);

  try {
    const upstream = `https://api.binance.com/api/v3/trades?symbol=${encodeURIComponent(symbol)}&limit=${limit}`;
    const r = await fetch(upstream, { signal: AbortSignal.timeout(4000) });
    if (!r.ok) return res.status(502).json({ error: 'Son işlemler alınamadı.' });
    const rows = await r.json();
    const trades = Array.isArray(rows) ? rows.reverse().map(t => ({
      price: parseFloat(t.price),
      qty: parseFloat(t.qty),
      time: Number(t.time) || Date.now(),
      isSell: Boolean(t.isBuyerMaker)
    })).filter(t => Number.isFinite(t.price)) : [];
    const payload = { symbol, trades };
    proxyCache.set(cacheKey, { ts: Date.now() - 18000, data: payload });
    return res.json(payload);
  } catch {
    return res.status(502).json({ error: 'Son işlem kaynağına ulaşılamadı.' });
  }
});

app.get('/api/market/stream', async (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  if (typeof res.flushHeaders === 'function') res.flushHeaders();

  let closed = false;
  sseClients.add(res);
  const pushUpdate = async () => {
    if (closed) return;
    try {
      const bundle = await buildTickerBundle();
      if (!closed) res.write(`event: ticker\ndata: ${JSON.stringify(bundle)}\n\n`);
    } catch {}
  };

  await pushUpdate();
  const timer = setInterval(pushUpdate, 8000);
  req.on('close', () => {
    closed = true;
    sseClients.delete(res);
    clearInterval(timer);
  });
});

app.post('/api/alerts/webhook', async (req, res) => {
  const body = req.body || {};
  const format = ['generic', 'discord', 'telegram'].includes(body.webhookFormat) ? body.webhookFormat : 'generic';
  const result = await deliverWebhook(body.webhookUrl || body.url, body, format);
  if (!result.delivered && result.error === 'Geçersiz webhook adresi') {
    return res.status(400).json({ error: 'Yalnızca geçerli harici HTTPS webhook adresleri kabul edilir.' });
  }
  return res.status(result.delivered ? 200 : 502).json(result);
});

app.post('/api/alerts/sync', (req, res) => {
  const scope = resolveAlertScope(req);
  const list = Array.isArray(req.body?.alerts) ? req.body.alerts : [];
  // Replace only this client's scoped alerts without wiping other visitors' alerts
  for (const [key, val] of serverAlertsStore.entries()) {
    if (val.scope === scope) serverAlertsStore.delete(key);
  }
  let syncedForScope = 0;
  for (const a of list.slice(0, 40)) {
    const id = String(a?.id || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48);
    const symbol = String(a?.symbol || '').toUpperCase().replace(/[^A-Z0-9!]/g, '').slice(0, 16);
    const cond = String(a?.condition || 'above').slice(0, 24);
    const price = Number(a?.price);
    if (!id || !symbol || a?.triggered) continue;
    if ((cond === 'above' || cond === 'below') && (!Number.isFinite(price) || price <= 0)) continue;
    if (serverAlertsStore.size >= 800) break;
    serverAlertsStore.set(`${scope}:${id}`, {
      id,
      scope,
      symbol,
      condition: cond,
      price: Number.isFinite(price) ? price : 0,
      webhookUrl: typeof a.webhookUrl === 'string' ? a.webhookUrl.slice(0, 320) : '',
      webhookFormat: ['generic', 'discord', 'telegram'].includes(a.webhookFormat) ? a.webhookFormat : 'generic',
      triggered: false
    });
    syncedForScope += 1;
  }
  return res.json({ synced: syncedForScope });
});

app.get('/api/alerts/server-status', (req, res) => {
  const scope = resolveAlertScope(req);
  let activeCount = 0;
  for (const val of serverAlertsStore.values()) {
    if (val.scope === scope && !val.triggered) activeCount += 1;
  }
  return res.json({ activeCount });
});

app.get('/api/community/ideas', (_req, res) => {
  return res.json({ ideas: communityIdeasStore.slice(0, 30) });
});

app.post('/api/community/ideas', (req, res) => {
  const b = req.body || {};
  const symbol = String(b.symbol || 'BTCUSDT').toUpperCase().replace(/[^A-Z0-9!]/g, '').slice(0, 16);
  const title = String(b.title || '').trim().slice(0, 120);
  const body = String(b.body || '').trim().slice(0, 600);
  const bias = b.bias === 'bear' ? 'bear' : 'bull';
  const author = String(b.author || 'Apex_Trader').trim().slice(0, 40);
  if (!title || title.length < 4 || !body || body.length < 10) {
    return res.status(400).json({ error: 'Başlık en az 4, analiz metni en az 10 karakter olmalıdır.' });
  }
  const entry = {
    id: 'usr-idea-' + Date.now(),
    symbol,
    category: 'Topluluk Analizi',
    source: 'Topluluk Yayını',
    author,
    time: 'Az önce',
    comments: 0,
    boosts: 1,
    popularScore: 99,
    chartType: bias,
    title,
    excerpt: body.slice(0, 150),
    body,
    isUserIdea: true
  };
  communityIdeasStore.unshift(entry);
  if (communityIdeasStore.length > 40) communityIdeasStore.length = 40;
  return res.status(201).json({ idea: entry });
});

// Background 24/7 Server Alert Watcher (fires SSE + Telegram/Discord/HTTPS webhooks even when tab is inactive)
setInterval(async () => {
  if (!serverAlertsStore.size) return;
  try {
    const bundle = await buildTickerBundle();
    const priceMap = {};
    (bundle.crypto || []).forEach(c => { priceMap[c.symbol] = c.price; });
    if (bundle.fx) {
      Object.entries(bundle.fx).forEach(([k, v]) => { if (v) priceMap[k] = v; });
    }
    for (const [id, al] of serverAlertsStore.entries()) {
      if (al.triggered) continue;
      const px = priceMap[al.symbol];
      if (!Number.isFinite(px) || px <= 0) continue;
      const hit = (al.condition === 'above' && px >= al.price) || (al.condition === 'below' && px <= al.price);
      if (hit) {
        al.triggered = true;
        const payload = { id: al.id, symbol: al.symbol, condition: al.condition, targetPrice: al.price, triggeredPrice: px, ts: Date.now() };
        sseClients.forEach(client => {
          try { client.write(`event: alert\ndata: ${JSON.stringify(payload)}\n\n`); } catch {}
        });
        if (al.webhookUrl) {
          deliverWebhook(al.webhookUrl, { ...payload, isTest: false }, al.webhookFormat).catch(() => {});
        }
        serverAlertsStore.delete(id);
      }
    }
  } catch {}
}, 20000);

app.use((req, res) => {
  if (req.path.startsWith('/api/') || /\.(js|mjs|cjs|ts|json|rules|env|map|md|lock|yml|yaml|sql|sh)$/i.test(req.path)) {
    return res.status(404).json({ error: 'Not found' });
  }
  return res.sendFile(path.join(__dirname, 'index.html'));
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Server listening on http://0.0.0.0:${PORT}`);
});
