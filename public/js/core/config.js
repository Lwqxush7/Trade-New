import { calcPivotPoints } from '../indicator_math.js';

const PLATFORM_CONFIG = {
  brandName: 'ApexChart',
  externalJournal: {
    enabled: true,
    name: 'Prop Journal',
    badge: 'Diğer Sitemiz · Prop Journal',
    title: 'İşlemlerinizi Kaydedin, Performansınızı Analiz Edin',
    description: 'ApexChart üzerinde analiz ettiğiniz fırsatları kendi Prop Journal işlem günlüğünüze kaydedin; win rate, R:R oranı, aylık kâr/zarar ve psikoloji istatistiklerinizi profesyonelce takip edin.',
    buttonText: 'İşlem Günlüğüne Git',
    url: 'https://lwqxush7.github.io/Trade/',
    highlights: [
      'Otomatik Win Rate & Profit Factor Hesabı',
      'R:R & Maksimum Drawdown Takibi',
      'Strateji Etiketleri & Psikoloji Notları'
    ]
  }
};

function applyExternalJournalConfig() {
  const cfg = PLATFORM_CONFIG.externalJournal;
  const show = Boolean(cfg && cfg.enabled && cfg.url);
  const ids = ['nav-journal-link', 'mobile-journal-link', 'hero-journal-btn', 'home-journal-section', 'footer-journal-link'];
  ids.forEach(id => {
    const el = document.getElementById(id);
    if (el) el.style.display = show ? '' : 'none';
  });
  if (!show) return;

  ['nav-journal-link', 'mobile-journal-link', 'hero-journal-btn', 'home-journal-cta', 'footer-journal-link'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.setAttribute('href', cfg.url);
  });

  const setTxt = (id, val) => {
    const el = document.getElementById(id);
    if (el && val) el.textContent = val;
  };
  setTxt('hero-journal-btn-text', 'İşlem Günlüğü');
  setTxt('journal-promo-badge', cfg.badge);
  setTxt('journal-promo-title', cfg.title);
  setTxt('journal-promo-desc', cfg.description);
  setTxt('home-journal-cta-text', cfg.buttonText);
  setTxt('journal-url-chip', cfg.url);
  setTxt('journal-card-brand', cfg.name);

  const hlBox = document.getElementById('journal-promo-highlights');
  if (hlBox && Array.isArray(cfg.highlights)) {
    hlBox.innerHTML = cfg.highlights.map(item => (
      `<span class="journal-highlight-item"><span aria-hidden="true" style="color:var(--up);font-weight:700;">✓</span>${escapeHtml(item)}</span>`
    )).join('');
  }
}

function formatPrice(val, decimals = 2) {
  if (val === null || val === undefined || isNaN(val)) return '--';
  return Number(val).toLocaleString('tr-TR', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals
  });
}

function formatCompact(num) {
  if (!num || isNaN(num)) return '--';
  if (num >= 1e9) return (num / 1e9).toFixed(2) + ' Mr';
  if (num >= 1e6) return (num / 1e6).toFixed(2) + ' Mn';
  if (num >= 1e3) return (num / 1e3).toFixed(1) + ' B';
  return num.toFixed(0);
}

function formatPct(pct) {
  if (pct === null || pct === undefined || isNaN(pct)) return '--';
  const arrow = pct >= 0 ? '▲ +' : '▼ ';
  return arrow + pct.toFixed(2) + '%';
}

function showToast(msg, type = 'info') {
  const box = document.getElementById('toast-container');
  while (box.children.length >= 3) {
    box.firstElementChild.remove();
  }
  const item = document.createElement('div');
  item.className = 'toast-item ' + type;
  item.innerHTML = `<span>${escapeHtml(msg)}</span><button type="button" style="color:var(--text-muted);font-weight:700;">✕</button>`;
  item.querySelector('button').addEventListener('click', () => item.remove());
  box.appendChild(item);
  setTimeout(() => {
    if (item.parentNode) item.remove();
  }, 4200);
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// Teknik göstergeler & Backtest motorları ./public/js/indicator_math.js ve ./public/js/backtest_engine.js modüllerinden yüklenir.

function downloadCSV(filename, headers, rows) {
  const esc = v => {
    const s = String(v ?? '').replace(/"/g, '""');
    return `"${s}"`;
  };
  const lines = [headers.map(esc).join(',')];
  rows.forEach(r => lines.push(r.map(esc).join(',')));
  const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function getExchangeSessionStatus(exId) {
  if (exId === 'BINANCE') {
    return { cls: 'always', label: '7/24 Açık', detail: 'Kesintisiz Spot & Vadeli' };
  }
  const now = new Date();
  const day = now.getUTCDay();
  const mins = now.getUTCHours() * 60 + now.getUTCMinutes();
  const windows = {
    NASDAQ: { open: 13 * 60 + 30, close: 20 * 60 },
    NYSE: { open: 13 * 60 + 30, close: 20 * 60 },
    BIST: { open: 7 * 60, close: 15 * 60 + 10 },
    LSE: { open: 8 * 60, close: 16 * 60 + 30 },
    XETRA: { open: 8 * 60, close: 16 * 60 + 30 },
    TSE: { open: 0, close: 6 * 60 },
    HKEX: { open: 1 * 60 + 30, close: 8 * 60 }
  };
  const w = windows[exId] || { open: 8 * 60, close: 16 * 60 };
  const fmtDur = m => {
    const hh = Math.floor(m / 60);
    const mm = m % 60;
    return hh > 0 ? `${hh}sa ${mm}dk` : `${mm}dk`;
  };
  if (day === 0 || day === 6) {
    return { cls: 'closed', label: 'Hafta Sonu Kapalı', detail: 'Pazartesi açılır' };
  }
  if (mins >= w.open && mins < w.close) {
    return { cls: 'open', label: 'Seans Açık', detail: `Kapanışa ${fmtDur(w.close - mins)}` };
  }
  const untilOpen = mins < w.open ? (w.open - mins) : ((1440 - mins) + w.open);
  return { cls: 'closed', label: 'Seans Kapalı', detail: `Açılışa ${fmtDur(untilOpen)}` };
}

function getAssetUnit(asset) {
  if (!asset) return 'USD';
  if (asset.category === 'bonds') return '%';
  if (asset.symbol === 'NI225') return 'JPY';
  if (['XU100', 'SPX', 'NDX', 'DAX', 'UKX', 'PX1', '000001'].includes(asset.symbol)) return 'PUAN';
  if (['THYAO', 'ASELS', 'USDTRY', 'EURTRY'].includes(asset.symbol)) return 'TRY';
  if (asset.exchange === 'XETRA') return 'EUR';
  if (asset.exchange === 'LSE') return 'GBP';
  return 'USD';
}

let sparkSeq = 0;
function nextSparkId() { return ++sparkSeq; }

// Catmull-Rom spline -> düzgün SVG Cubic Bezier yolu üretir
function catmullRomPath(pts) {
  if (!Array.isArray(pts) || pts.length < 2) return '';
  const clean = pts.filter(p => p && Number.isFinite(p.x) && Number.isFinite(p.y));
  if (clean.length < 2) return '';
  let d = `M ${clean[0].x.toFixed(1)},${clean[0].y.toFixed(1)}`;
  for (let i = 0; i < clean.length - 1; i++) {
    const p0 = clean[Math.max(0, i - 1)];
    const p1 = clean[i];
    const p2 = clean[i + 1];
    const p3 = clean[Math.min(clean.length - 1, i + 2)];
    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = p1.y + (p2.y - p0.y) / 6;
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = p2.y - (p3.y - p1.y) / 6;
    d += ` C ${cp1x.toFixed(1)},${cp1y.toFixed(1)} ${cp2x.toFixed(1)},${cp2y.toFixed(1)} ${p2.x.toFixed(1)},${p2.y.toFixed(1)}`;
  }
  return d;
}

function buildSparklineSVG(base, pct, width = 120, height = 34, withArea = false) {
  const safeBase = Number.isFinite(Number(base)) && Number(base) > 0 ? Number(base) : 100;
  const safePct = Number.isFinite(Number(pct)) ? Number(pct) : 0;
  const color = safePct >= 0 ? 'var(--up)' : 'var(--down)';
  const strokeHex = safePct >= 0 ? '#10b981' : '#f43f5e';
  const pts = [];
  let val = safeBase * (safePct >= 0 ? 0.96 : 1.04);
  for (let i = 0; i < 16; i++) {
    const wave = Math.sin(i * 0.95 + safeBase) * 0.011 * safeBase;
    val = val + ((safeBase - val) * 0.16) + wave;
    pts.push(val);
  }
  pts.push(safeBase);
  const min = Math.min(...pts);
  const max = Math.max(...pts);
  const range = max - min || 1;
  const pointObjs = pts.map((v, idx) => ({
    x: (idx / (pts.length - 1)) * width,
    y: height - 4 - ((v - min) / range) * (height - 8)
  }));
  const smoothD = catmullRomPath(pointObjs);
  if (!withArea) {
    return `<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" aria-hidden="true"><path d="${smoothD}" fill="none" stroke="${color}" stroke-width="1.9" stroke-linecap="round" /></svg>`;
  }
  const gid = 'sg-' + (++sparkSeq);
  const areaD = `${smoothD} L ${width},${height} L 0,${height} Z`;
  return `<svg width="100%" height="${height}" viewBox="0 0 ${width} ${height}" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="${gid}" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="${strokeHex}" stop-opacity="0.32"/><stop offset="100%" stop-color="${strokeHex}" stop-opacity="0.01"/></linearGradient></defs><path d="${areaD}" fill="url(#${gid})" /><path d="${smoothD}" fill="none" stroke="${strokeHex}" stroke-width="2.1" stroke-linecap="round" /></svg>`;
}

function formatChartAxisTime(time, tzMode) {
  if (!time) return '';
  const date = typeof time === 'number'
    ? new Date(time * 1000)
    : new Date(Date.UTC(time.year, (time.month || 1) - 1, time.day || 1));
  const tz = tzMode === 'utc' ? 'UTC' : tzMode === 'ny' ? 'America/New_York' : 'Europe/Istanbul';
  return date.toLocaleString('tr-TR', {
    timeZone: tz,
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  });
}

// =========================================================================
// 3. UYGULAMA DURUMU (APP STATE)
// =========================================================================
const STORAGE_KEYS = {
  THEME: 'apexchart_theme',
  USERS: 'apexchart_users',
  SESSION: 'apexchart_session',
  ACCOUNTS: 'apexchart_accounts',
  ACTIVE_ACCOUNT: 'apexchart_active_account',
  WATCHLIST: 'apexchart_watchlist',
  WL_FLAGS: 'apexchart_wl_flags',
  DRAWINGS: 'apexchart_drawings',
  SETTINGS: 'apexchart_chart_settings',
  PAPER: 'apexchart_paper',
  ALERTS: 'apexchart_alerts',
  WORKSPACES: 'apexchart_workspaces',
  LIKES: 'apexchart_likes',
  PREFS: 'apexchart_tv_prefs',
  REPLAY_PRACTICE: 'apexchart_replay_practice',
  COMMUNITY_IDEAS: 'apexchart_community_ideas'
};

function loadJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function saveJSON(key, val) {
  try {
    localStorage.setItem(key, JSON.stringify(val));
  } catch {
    // Depolama doluysa sessiz geç
  }
}

const FEATURE_FLAGS = Object.freeze({
  SHOW_TRADING: false
});

function parseCustomTimeframe(raw) {
  const clean = String(raw || '').trim();
  if (!clean) return null;
  if (clean === '1M') {
    return { tf: '1M', sec: 2592000, label: '1A', binanceInterval: '1M', baseInterval: '1d', mult: 30, custom: false };
  }
  const m = clean.match(/^(\d{1,3})\s*(dk|m|sa|h|g|d|w|H)$/i);
  if (!m) return null;
  const num = Math.max(1, Math.min(365, parseInt(m[1], 10)));
  const rawUnit = m[2];
  let unit = 'm';
  let labelUnit = 'dk';
  let unitSec = 60;
  if (rawUnit === 'H' || rawUnit.toLowerCase() === 'w') {
    unit = 'w'; labelUnit = 'H'; unitSec = 604800;
  } else if (rawUnit.toLowerCase() === 'd' || rawUnit.toLowerCase() === 'g') {
    unit = 'd'; labelUnit = 'G'; unitSec = 86400;
  } else if (rawUnit.toLowerCase() === 'h' || rawUnit.toLowerCase() === 'sa') {
    unit = 'h'; labelUnit = 'sa'; unitSec = 3600;
  } else {
    unit = 'm'; labelUnit = 'dk'; unitSec = 60;
  }
  const tf = `${num}${unit}`;
  const sec = num * unitSec;
  const label = `${num}${labelUnit}`;
  const directBinance = new Set(['1m', '3m', '5m', '15m', '30m', '1h', '2h', '4h', '6h', '8h', '12h', '1d', '3d', '1w']);
  const binanceInterval = directBinance.has(tf) ? tf : null;
  let baseInterval = '1m';
  if (unit === 'w' || (unit === 'd' && num >= 1)) baseInterval = '1d';
  else if (unit === 'h') baseInterval = sec % 3600 === 0 ? '1h' : '15m';
  else if (num % 15 === 0) baseInterval = '15m';
  else if (num % 5 === 0) baseInterval = '5m';
  return { tf, sec, label, binanceInterval, baseInterval, mult: num, custom: !directBinance.has(tf) };
}

function resampleBars(bars, targetSec) {
  if (!Array.isArray(bars) || !bars.length || !Number.isFinite(targetSec) || targetSec <= 0) {
    return Array.isArray(bars) ? bars : [];
  }
  const out = [];
  let cur = null;
  let curBucket = -1;
  for (let i = 0; i < bars.length; i++) {
    const b = bars[i];
    const t = Number(b.time);
    if (!Number.isFinite(t)) continue;
    const bucket = Math.floor(t / targetSec) * targetSec;
    if (bucket !== curBucket) {
      if (cur) out.push(cur);
      curBucket = bucket;
      cur = {
        time: bucket,
        open: Number(b.open),
        high: Number(b.high),
        low: Number(b.low),
        close: Number(b.close),
        volume: Number(b.volume) || 0
      };
    } else if (cur) {
      cur.high = Math.max(cur.high, Number(b.high));
      cur.low = Math.min(cur.low, Number(b.low));
      cur.close = Number(b.close);
      cur.volume += Number(b.volume) || 0;
    }
  }
  if (cur) out.push(cur);
  return out;
}

function computeBarCountdownSec(tf, nowMs = Date.now()) {
  const tfSecMap = {
    '1m': 60,
    '3m': 180,
    '5m': 300,
    '15m': 900,
    '30m': 1800,
    '45m': 2700,
    '1h': 3600,
    '2h': 7200,
    '4h': 14400,
    '6h': 21600,
    '8h': 28800,
    '12h': 43200,
    '1d': 86400,
    '3d': 259200,
    '1w': 604800,
    '1M': 2592000
  };
  const parsed = !tfSecMap[tf] ? parseCustomTimeframe(tf) : null;
  const sec = tfSecMap[tf] || (parsed ? parsed.sec : 900);
  const nowSec = Math.floor(nowMs / 1000);
  let elapsed;
  if (tf === '1w') {
    elapsed = (((nowSec - 345600) % sec) + sec) % sec;
  } else {
    elapsed = ((nowSec % sec) + sec) % sec;
  }
  const rem = sec - elapsed;
  return rem <= 0 ? sec : rem;
}

function computeBarCountdownProgress(tf, nowMs = Date.now()) {
  const parsed = parseCustomTimeframe(tf);
  const totalSec = parsed ? parsed.sec : 900;
  const rem = computeBarCountdownSec(tf, nowMs);
  const elapsed = Math.max(0, totalSec - rem);
  return Math.max(2, Math.min(100, Math.round((elapsed / Math.max(1, totalSec)) * 100)));
}

function formatBarCountdown(sec) {
  const s = Math.max(0, Math.floor(sec));
  if (s >= 86400) {
    const d = Math.floor(s / 86400);
    const h = Math.floor((s % 86400) / 3600);
    const m = Math.floor((s % 3600) / 60);
    return `${d}g ${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }
  if (s >= 3600) {
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const ss = s % 60;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
  }
  const m = Math.floor(s / 60);
  const ss = s % 60;
  return `${String(m).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
}

function projectSpherePoint(latDeg, lonDeg, yawRad, pitchRad, radius, cx, cy) {
  const lat = (Number(latDeg) || 0) * Math.PI / 180;
  const lon = (Number(lonDeg) || 0) * Math.PI / 180;
  const cosLat = Math.cos(lat);
  const x0 = cosLat * Math.sin(lon);
  const y0 = Math.sin(lat);
  const z0 = cosLat * Math.cos(lon);

  const cosY = Math.cos(yawRad);
  const sinY = Math.sin(yawRad);
  const x1 = x0 * cosY + z0 * sinY;
  const z1 = -x0 * sinY + z0 * cosY;

  const cosP = Math.cos(pitchRad);
  const sinP = Math.sin(pitchRad);
  const y2 = y0 * cosP - z1 * sinP;
  const z2 = y0 * sinP + z1 * cosP;

  return {
    x: cx + x1 * radius,
    y: cy - y2 * radius,
    z: z2,
    visible: z2 > 0
  };
}

function computeGlobalSessionsStatus(nowMs = Date.now()) {
  const d = new Date(nowMs);
  const utcSec = d.getUTCHours() * 3600 + d.getUTCMinutes() * 60 + d.getUTCSeconds();
  const defs = [
    { id: 'asia', title: 'Asya Seansı', utcWindow: '00:00–07:00 UTC', startH: 0, endH: 7, symbol: 'NI225', city: 'Tokyo / Seul' },
    { id: 'london_kz', title: 'Londra Killzone', utcWindow: '07:00–11:00 UTC', startH: 7, endH: 11, symbol: 'EURUSD', city: 'Londra / Frankfurt' },
    { id: 'ny_kz', title: 'New York Killzone', utcWindow: '12:00–16:00 UTC', startH: 12, endH: 16, symbol: 'SPX', city: 'New York (NYSE)' },
    { id: 'crypto_247', title: 'Kripto 7/24 Akışı', utcWindow: 'Kesintisiz 24 Saat', startH: 0, endH: 24, symbol: 'BTCUSDT', city: 'Binance Global', alwaysOpen: true }
  ];
  return defs.map(s => {
    if (s.alwaysOpen) {
      return {
        id: s.id,
        title: s.title,
        city: s.city,
        utcWindow: s.utcWindow,
        symbol: s.symbol,
        isOpen: true,
        statusLabel: '7/24 Aktif',
        cls: 'always',
        countdownText: 'Kesintisiz likidite',
        nextEventSec: 0,
        progressPct: 100
      };
    }
    const startSec = s.startH * 3600;
    const endSec = s.endH * 3600;
    const isOpen = utcSec >= startSec && utcSec < endSec;
    const remSec = isOpen
      ? (endSec - utcSec)
      : (utcSec < startSec ? (startSec - utcSec) : (86400 - utcSec + startSec));
    const durSec = Math.max(1, endSec - startSec);
    const progressPct = isOpen
      ? Math.max(4, Math.min(100, Math.round(((utcSec - startSec) / durSec) * 100)))
      : 0;
    return {
      id: s.id,
      title: s.title,
      city: s.city,
      utcWindow: s.utcWindow,
      symbol: s.symbol,
      isOpen,
      statusLabel: isOpen ? 'Açık' : 'Kapalı',
      cls: isOpen ? 'open' : 'closed',
      countdownText: (isOpen ? 'Kapanışa ' : 'Açılışa ') + formatBarCountdown(remSec),
      nextEventSec: remSec,
      progressPct
    };
  });
}

function computeMarketBreadthStats(assets, computeMetricsFn) {
  const list = Array.isArray(assets) ? assets : [];
  if (!list.length) {
    return {
      total: 0, advancers: 0, decliners: 0, breadthPct: 50,
      avgRsi: 50, avgRating: 50, hotRvolCount: 0, strongBull: 0, strongBear: 0,
      fearGreedScore: 50, regimeLabel: 'Nötr', byCategory: []
    };
  }
  let advancers = 0, decliners = 0, rsiSum = 0, ratingSum = 0, hotRvolCount = 0, strongBull = 0, strongBear = 0;
  const catAgg = {};
  list.forEach(a => {
    const chg = Number(a.changePct) || 0;
    if (chg > 0.05) advancers++;
    else if (chg < -0.05) decliners++;
    const m = typeof computeMetricsFn === 'function' ? computeMetricsFn(a) : null;
    const rsi = m && Number.isFinite(m.rsi) ? m.rsi : 50;
    const rating = m && Number.isFinite(m.ratingScore) ? m.ratingScore : 50;
    const rvol = m && Number.isFinite(m.rvol) ? m.rvol : 1;
    const sigKey = m && m.signal ? m.signal.key : 'neutral';
    rsiSum += rsi;
    ratingSum += rating;
    if (rvol >= 1.5) hotRvolCount++;
    if (sigKey === 'strong_buy') strongBull++;
    if (sigKey === 'strong_sell') strongBear++;
    const cat = a.category || 'other';
    if (!catAgg[cat]) catAgg[cat] = { cat, count: 0, chgSum: 0, adv: 0 };
    catAgg[cat].count++;
    catAgg[cat].chgSum += chg;
    if (chg > 0.05) catAgg[cat].adv++;
  });
  const total = list.length;
  const breadthPct = Math.round((advancers / total) * 100);
  const avgRsi = Number((rsiSum / total).toFixed(1));
  const avgRating = Math.round(ratingSum / total);
  const fearGreedScore = Math.max(0, Math.min(100, Math.round(breadthPct * 0.4 + avgRating * 0.4 + Math.min(100, Math.max(0, avgRsi)) * 0.2)));
  const regimeLabel = fearGreedScore >= 68 ? 'Güçlü Açgözlülük'
    : fearGreedScore >= 55 ? 'Risk Açık (Boğa)'
    : fearGreedScore <= 32 ? 'Aşırı Korku'
    : fearGreedScore <= 45 ? 'Temkinli (Ayı)'
    : 'Dengeli Konsolidasyon';
  const byCategory = Object.values(catAgg).map(c => ({
    cat: c.cat,
    count: c.count,
    avgChangePct: Number((c.chgSum / c.count).toFixed(2)),
    advPct: Math.round((c.adv / c.count) * 100)
  })).sort((a, b) => b.avgChangePct - a.avgChangePct);
  return {
    total, advancers, decliners, breadthPct,
    avgRsi, avgRating, hotRvolCount, strongBull, strongBear,
    fearGreedScore, regimeLabel, byCategory
  };
}

function computeQuantAssetStats(bars) {
  if (!Array.isArray(bars) || bars.length < 5) {
    return {
      totalBars: 0, bullBars: 0, bearBars: 0, bullPct: 50,
      maxWinStreak: 0, maxLossStreak: 0, atr14: 0, atrPct: 0, zScore: 0,
      pivots: null, fibLevels: null, sessionStats: []
    };
  }
  let bullBars = 0, bearBars = 0, winStreak = 0, lossStreak = 0, maxWinStreak = 0, maxLossStreak = 0;
  const closes = [];
  const trs = [];
  const sessAgg = {
    asia: { id: 'asia', label: 'Asya (00–07)', bars: 0, rangeSum: 0, up: 0 },
    london: { id: 'london', label: 'Londra (07–12)', bars: 0, rangeSum: 0, up: 0 },
    ny: { id: 'ny', label: 'New York (12–21)', bars: 0, rangeSum: 0, up: 0 }
  };
  for (let i = 0; i < bars.length; i++) {
    const b = bars[i];
    const up = b.close >= b.open;
    if (up) {
      bullBars++;
      winStreak++;
      lossStreak = 0;
      if (winStreak > maxWinStreak) maxWinStreak = winStreak;
    } else {
      bearBars++;
      lossStreak++;
      winStreak = 0;
      if (lossStreak > maxLossStreak) maxLossStreak = lossStreak;
    }
    closes.push(b.close);
    const prevClose = i > 0 ? bars[i - 1].close : b.open;
    const tr = Math.max(b.high - b.low, Math.abs(b.high - prevClose), Math.abs(b.low - prevClose));
    trs.push(tr);
    const hr = new Date((b.time || 0) * 1000).getUTCHours();
    const rangePct = b.open > 0 ? ((b.high - b.low) / b.open) * 100 : 0;
    const bucket = hr < 7 ? sessAgg.asia : hr < 12 ? sessAgg.london : hr < 21 ? sessAgg.ny : null;
    if (bucket) {
      bucket.bars++;
      bucket.rangeSum += rangePct;
      if (up) bucket.up++;
    }
  }
  const totalBars = bars.length;
  const bullPct = Math.round((bullBars / totalBars) * 100);
  const atrSlice = trs.slice(-14);
  const atr14 = atrSlice.reduce((s, v) => s + v, 0) / Math.max(1, atrSlice.length);
  const lastClose = closes[closes.length - 1] || 1;
  const atrPct = lastClose > 0 ? Number(((atr14 / lastClose) * 100).toFixed(2)) : 0;

  const lookback = closes.slice(-20);
  const mean = lookback.reduce((s, v) => s + v, 0) / lookback.length;
  const variance = lookback.reduce((s, v) => s + Math.pow(v - mean, 2), 0) / lookback.length;
  const std = Math.sqrt(variance);
  const zScore = std > 1e-9 ? Number(((lastClose - mean) / std).toFixed(2)) : 0;

  const pivots = typeof calcPivotPoints === 'function' ? calcPivotPoints(bars) : null;
  const fibSlice = bars.slice(-60);
  let hi = -Infinity, lo = Infinity;
  fibSlice.forEach(b => { if (b.high > hi) hi = b.high; if (b.low < lo) lo = b.low; });
  const span = Math.max(1e-9, hi - lo);
  const fibLevels = {
    hi, lo,
    f382: hi - span * 0.382,
    f500: hi - span * 0.5,
    f618: hi - span * 0.618
  };
  const sessionStats = Object.values(sessAgg).map(s => ({
    id: s.id,
    label: s.label,
    bars: s.bars,
    avgRangePct: s.bars ? Number((s.rangeSum / s.bars).toFixed(2)) : 0,
    bullPct: s.bars ? Math.round((s.up / s.bars) * 100) : 50
  }));
  return {
    totalBars, bullBars, bearBars, bullPct,
    maxWinStreak, maxLossStreak, atr14, atrPct, zScore,
    pivots, fibLevels, sessionStats
  };
}

function computeYieldCurveRates(country) {
  const parsePct = val => parseFloat(String(val || '0').replace(/[^0-9.-]/g, '')) || 0;
  const policyRate = parsePct(country?.rate);
  const cpiRate = parsePct(country?.cpi);
  const y10 = parsePct(country?.bond10y) || policyRate;
  const realRate = Number((policyRate - cpiRate).toFixed(2));
  const y3m = Number((policyRate * 0.96 + y10 * 0.04).toFixed(2));
  const y2 = Number((policyRate * 0.58 + y10 * 0.42).toFixed(2));
  const y5 = Number((y2 * 0.45 + y10 * 0.55).toFixed(2));
  const y30 = Number((y10 + (y10 >= y2 ? 0.28 : 0.14)).toFixed(2));
  const spread10y2y = Number((y10 - y2).toFixed(2));
  return {
    countryId: country?.id || 'USA',
    countryName: country?.name || 'ABD',
    policyRate,
    cpiRate,
    realRate,
    spread10y2y,
    inverted: spread10y2y < 0,
    points: [
      { tenor: '3A', rate: y3m },
      { tenor: '2Y', rate: y2 },
      { tenor: '5Y', rate: y5 },
      { tenor: '10Y', rate: Number(y10.toFixed(2)) },
      { tenor: '30Y', rate: y30 }
    ]
  };
}

// =========================================================================
// 2.9. TERMİNAL SAF YARDIMCI MOTORLARI (KISAYOL / ÇİZİM / DEFTER / LİSTE)
// =========================================================================
const CHART_SHORTCUT_GROUPS = [
  { id: 'tools', label: 'Çizim Araçları', items: [
    { keys: 'V', desc: 'İmleç / Crosshair Aracı', action: 'tool:cursor' },
    { keys: 'T', desc: 'Trend Çizgisi', action: 'tool:trendline' },
    { keys: 'H / Alt+H', desc: 'Yatay Destek / Direnç Çizgisi', action: 'tool:hline' },
    { keys: 'Alt+V', desc: 'Dikey Zaman Çizgisi', action: 'tool:vline' },
    { keys: 'F', desc: 'Fibonacci Düzeltmesi', action: 'tool:fib' },
    { keys: 'R', desc: 'Dikdörtgen Bölge', action: 'tool:rect' },
    { keys: 'L', desc: 'Long R:R Pozisyon Aracı', action: 'tool:long' },
    { keys: 'K', desc: 'Paralel Kanal', action: 'tool:channel' },
    { keys: 'X', desc: 'Fiyat & Yüzde Ölçüm Aracı', action: 'tool:measure' },
    { keys: 'N', desc: 'Grafik Metin Notu', action: 'tool:text' },
    { keys: 'B', desc: 'Serbest Fırça', action: 'tool:brush' },
    { keys: 'A', desc: 'Yön Oku', action: 'tool:arrow' },
    { keys: 'M', desc: 'OHLC Mıknatıs Modunu Aç/Kapat', action: 'toggleMagnet' },
    { keys: 'S', desc: 'Ardışık Çizim Modunda Kal', action: 'toggleStay' },
    { keys: 'Shift+H', desc: 'Tüm Çizimleri Gizle / Göster', action: 'toggleHideDrawings' },
    { keys: 'Shift (Çizerken)', desc: 'Çizgi Açısını 45° Katlarına Kilitle', action: 'angleSnap' },
    { keys: 'Enter / Çift Tık', desc: 'Çoklu Yol (Path) Çizimini Tamamla', action: 'finishPath' },
    { keys: 'Ctrl+Z / Ctrl+Y', desc: 'Çizimi Geri Al / Yinele', action: 'undoRedo' },
    { keys: 'Ctrl+C / Ctrl+V', desc: 'Çizimi Kopyala & Sembole Yapıştır', action: 'copyPasteDrawing' },
    { keys: 'Ctrl+D', desc: 'Seçili Çizimi Klonla', action: 'cloneSelected' },
    { keys: '↑ / ↓', desc: 'Seçili Çizimi Adım Adım Kaydır (Shift = 10x)', action: 'nudgeDrawing' },
    { keys: 'Del / Backspace', desc: 'Seçili Çizimi Sil', action: 'deleteSelected' }
  ]},
  { id: 'nav', label: 'Grafik & Ölçek', items: [
    { keys: '1 - 7', desc: 'Zaman Dilimleri (1dk, 5dk, 15dk, 1sa, 4sa, 1G, 1H)', action: 'timeframe' },
    { keys: 'Alt+↑ / ↓', desc: 'İzleme Listesinde Önceki / Sonraki Sembol', action: 'stepSymbol' },
    { keys: '+ / =', desc: 'Grafiğe Yakınlaş (Zoom In)', action: 'zoomIn' },
    { keys: '-', desc: 'Grafikten Uzaklaş (Zoom Out)', action: 'zoomOut' },
    { keys: '0 / Alt+R', desc: 'Otomatik Ölçek & Görünümü Sıfırla', action: 'resetScale' },
    { keys: 'Alt+I / L / P', desc: 'Ters Ölçek / Logaritmik / Yüzde (%)', action: 'scaleModes' },
    { keys: 'Ctrl+Shift+M', desc: 'Crosshair Modu (Normal / Magnet / Gizli)', action: 'cycleCrosshair' },
    { keys: 'Shift+F', desc: 'Tam Ekran Modu Aç / Kapat', action: 'fullscreen' },
    { keys: 'Ctrl+K / /', desc: 'Sembol, Pazar ve Komut Hızlı Arama (>)', action: 'search' }
  ]},
  { id: 'ind', label: 'Gösterge & Replay', items: [
    { keys: 'I', desc: 'Göstergeler Menüsünü Aç / Kapat', action: 'toggleIndicators' },
    { keys: 'G', desc: 'Tarihe Git Penceresini Aç', action: 'openGotoDate' },
    { keys: 'Space', desc: 'Bar Replay Oynat / Duraklat', action: 'replayPlay' },
    { keys: '← / →', desc: 'Replay 1 Adım Geri / İleri (veya [ / ])', action: 'replayStep' },
    { keys: 'Alt+S', desc: 'Kompozit PNG Ekran Görüntüsü İndir', action: 'screenshot' },
    { keys: '? / Esc', desc: 'Kısayol Listesi / Aktif Aracı İptal Et', action: 'helpEsc' }
  ]}
];

function resolveChartShortcutAction(evt, ctx = {}) {
  if (!evt) return null;
  const key = String(evt.key || '');
  if (key === 'Escape' && (!evt.inInput || ctx.hasOpenOverlay)) return { type: 'escape' };
  if (evt.inInput) return null;
  const low = key.toLowerCase();
  const mod = Boolean(evt.ctrlKey || evt.metaKey);

  if (mod && low === 'k') return { type: 'globalSearch' };
  if (key === '/' && !mod && !evt.altKey) return { type: 'slashSearch' };
  if (key === '?' && !mod) return { type: 'openShortcuts' };
  if (ctx.route !== 'chart') return null;

  if (mod && evt.shiftKey && low === 'm') return { type: 'cycleCrosshair' };
  if (mod && low === 'z') return { type: evt.shiftKey ? 'redoDrawing' : 'undoDrawing' };
  if (mod && low === 'y') return { type: 'redoDrawing' };
  if (mod && low === 'c' && ctx.hasSelected) return { type: 'copyDrawing' };
  if (mod && low === 'v') return { type: 'pasteDrawing' };
  if (mod && low === 'd' && ctx.hasSelected) return { type: 'cloneSelected' };

  if (evt.altKey && !mod) {
    if (key === 'ArrowUp') return { type: 'stepSymbol', dir: -1 };
    if (key === 'ArrowDown') return { type: 'stepSymbol', dir: 1 };
    if (low === 'h') return { type: 'tool', tool: 'hline' };
    if (low === 'v') return { type: 'tool', tool: 'vline' };
    if (low === 't') return { type: 'tool', tool: 'trendline' };
    if (low === 'r') return { type: 'fitChart' };
    if (low === 'l') return { type: 'scaleLog' };
    if (low === 'p') return { type: 'scalePct' };
    if (low === 'a') return { type: 'scaleAuto' };
    if (low === 'i') return { type: 'scaleInvert' };
    if (low === 's') return { type: 'screenshot' };
  }
  if (mod || evt.altKey) return null;

  if (evt.shiftKey && low === 'h') return { type: 'toggleHideDrawings' };
  if (evt.shiftKey && low === 'f') return { type: 'fullscreen' };

  if (key === ' ' && ctx.replayOpen) return { type: 'replayPlay' };
  if (key === 'ArrowRight' && ctx.replayOpen) return { type: 'replayStep', dir: 1 };
  if (key === 'ArrowLeft' && ctx.replayOpen) return { type: 'replayStep', dir: -1 };
  if (key === '[') return ctx.replayOpen ? { type: 'replayStep', dir: -1 } : { type: 'pan', dir: -8 };
  if (key === ']') return ctx.replayOpen ? { type: 'replayStep', dir: 1 } : { type: 'pan', dir: 8 };
  if ((key === 'ArrowUp' || key === 'ArrowDown') && !ctx.replayOpen && ctx.hasSelected) {
    return { type: 'nudgeDrawing', dir: key === 'ArrowUp' ? 1 : -1, mult: evt.shiftKey ? 10 : 1 };
  }
  if ((key === 'Delete' || key === 'Backspace') && ctx.hasSelected) return { type: 'deleteSelected' };

  const tfKeys = { '1': '1m', '2': '5m', '3': '15m', '4': '1h', '5': '4h', '6': '1d', '7': '1w' };
  if (tfKeys[key]) return { type: 'timeframe', tf: tfKeys[key] };

  if (key === '+' || key === '=') return { type: 'zoom', factor: 0.72 };
  if (key === '-' || key === '_') return { type: 'zoom', factor: 1.38 };
  if (key === '0') return { type: 'resetScale' };

  const toolMap = {
    v: 'cursor', t: 'trendline', h: 'hline', f: 'fib', r: 'rect',
    k: 'channel', b: 'brush', a: 'arrow', n: 'text', l: 'long', x: 'measure'
  };
  if (toolMap[low]) return { type: 'tool', tool: toolMap[low] };
  if (low === 'm') return { type: 'toggleMagnet' };
  if (low === 's') return { type: 'toggleStay' };
  if (low === 'i') return { type: 'toggleIndicators' };
  if (low === 'g') return { type: 'openGotoDate' };
  return null;
}

function snapPriceToBarOHLC(price, bar) {
  if (!bar || !Number.isFinite(price)) return price;
  const pts = [
    { lbl: 'A', val: Number(bar.open) },
    { lbl: 'Y', val: Number(bar.high) },
    { lbl: 'D', val: Number(bar.low) },
    { lbl: 'K', val: Number(bar.close) }
  ].filter(p => Number.isFinite(p.val));
  if (!pts.length) return price;
  let best = pts[0], minDist = Math.abs(price - pts[0].val);
  for (let i = 1; i < pts.length; i++) {
    const d = Math.abs(price - pts[i].val);
    if (d < minDist) { minDist = d; best = pts[i]; }
  }
  return best.val;
}

function snapAnglePoint(p1, p2) {
  if (!p1 || !p2) return p2;
  const dx = Number(p2.x) - Number(p1.x);
  const dy = Number(p2.y) - Number(p1.y);
  const len = Math.hypot(dx, dy);
  if (!Number.isFinite(len) || len < 1) return { x: Number(p2.x), y: Number(p2.y) };
  const rawAngle = Math.atan2(dy, dx);
  const step = Math.PI / 4; // 45 derece
  const snapped = Math.round(rawAngle / step) * step;
  return {
    x: Number(p1.x) + Math.cos(snapped) * len,
    y: Number(p1.y) + Math.sin(snapped) * len
  };
}

function computeDrawingMetrics(d, decimals = 2) {
  if (!d || !d.p1) return { rr: 0, riskPct: 0, rewardPct: 0, priceDiff: 0, pctDiff: 0, barCount: 0, text: '' };
  const p1 = Number(d.p1.price) || 0;
  const p2 = d.p2 ? Number(d.p2.price) : p1;
  const barCount = d.p2 ? Math.max(1, Math.round(Math.abs((d.p2.logical || 0) - (d.p1.logical || 0)))) : 1;
  if (d.type === 'long' || d.type === 'short') {
    const tp = Number(d.tpPrice !== undefined ? d.tpPrice : p1);
    const risk = Math.abs(p1 - p2);
    const reward = Math.abs(tp - p1);
    const rr = risk > 1e-12 ? reward / risk : 0;
    const riskPct = p1 > 0 ? (risk / p1) * 100 : 0;
    const rewardPct = p1 > 0 ? (reward / p1) * 100 : 0;
    const f = n => Number(n).toFixed(decimals);
    return {
      rr, riskPct, rewardPct, priceDiff: reward, pctDiff: rewardPct, barCount,
      text: `${d.type.toUpperCase()} Giriş: ${f(p1)} | SL: ${f(p2)} (-${riskPct.toFixed(2)}%) | TP: ${f(tp)} (+${rewardPct.toFixed(2)}%) | R:R 1:${rr.toFixed(2)}`
    };
  }
  const priceDiff = p2 - p1;
  const pctDiff = p1 !== 0 ? (priceDiff / p1) * 100 : 0;
  return { rr: 0, riskPct: 0, rewardPct: 0, priceDiff, pctDiff, barCount, text: `${priceDiff >= 0 ? '+' : ''}${pctDiff.toFixed(2)}% (${barCount} mum)` };
}

function groupOrderBookLevels(asks, bids, tickSize = 0, cumulative = false) {
  const bucket = (rows, isAsk) => {
    const src = Array.isArray(rows) ? rows : [];
    let list;
    if (!tickSize || tickSize <= 0) {
      list = src.map(r => ({ price: Number(r.price), qty: Number(r.qty) || 0 }));
    } else {
      const map = new Map();
      src.forEach(r => {
        const p = Number(r.price);
        const q = Number(r.qty) || 0;
        const b = isAsk ? Math.ceil(p / tickSize) * tickSize : Math.floor(p / tickSize) * tickSize;
        const key = b.toFixed(8);
        const cur = map.get(key) || { price: b, qty: 0 };
        cur.qty += q;
        map.set(key, cur);
      });
      list = Array.from(map.values()).sort((a, b) => isAsk ? a.price - b.price : b.price - a.price);
    }
    let running = 0;
    return list.map(item => {
      running += item.qty;
      return { price: item.price, qty: item.qty, cumQty: running, displayQty: cumulative ? running : item.qty };
    });
  };
  return { asks: bucket(asks, true), bids: bucket(bids, false) };
}

function filterWatchlistSymbols(watchlist, assetsMap, opts = {}) {
  const query = String(opts.query || '').trim().toLowerCase();
  const flagFilter = opts.flagFilter || 'all';
  const flags = opts.flags || {};
  const sort = opts.sort || 'default';
  const out = (Array.isArray(watchlist) ? watchlist : []).filter(sym => {
    if (flagFilter !== 'all' && flags[sym] !== flagFilter) return false;
    if (!query) return true;
    const a = assetsMap && assetsMap[sym] ? assetsMap[sym] : null;
    return sym.toLowerCase().includes(query) || (a && String(a.name || '').toLowerCase().includes(query));
  });
  if (sort === 'alpha') {
    return [...out].sort((a, b) => a.localeCompare(b));
  }
  if (sort === 'chg_desc' || sort === 'chg_asc') {
    return [...out].sort((a, b) => {
      const ca = (assetsMap && assetsMap[a] ? assetsMap[a].changePct : 0) || 0;
      const cb = (assetsMap && assetsMap[b] ? assetsMap[b].changePct : 0) || 0;
      return sort === 'chg_desc' ? cb - ca : ca - cb;
    });
  }
  return out;
}

const DEFAULT_PREFS = {
  pinnedTFs: [],
  customTFs: [],
  sound: true,
  scalePct: false,
  scaleLog: false,
  scaleAuto: true,
  invertScale: false,
  leftScaleVisible: false,
  sessionBreaks: true,
  showVisHiLo: true,
  showCountdown: true,
  staysInDrawing: false,
  lockedAll: false,
  watermark: false,
  syncPanes: true,
  syncOpts: { crosshair: true, range: true, timeframe: false, symbol: false },
  propDailyDdPct: 5,
  propDdLock: true,
  dailyTrack: null,
  mutedInds: [],
  calReminders: [],
  glassDensity: 'med',
  tilt3d: false,
  quickHud: true,
  heroTf: '15m',
  legendCollapsed: false,
  showFavTools: true,
  favBarPos: null,
  soundProfile: 'chime',
  calChartMarkers: false,
  compareNormalized: true,
  replayBookmarks: [],
  chartNotes: [],
  customFormula: 'ema(close, 9)',
  pineScript: 'fast = ema(close, 9)\nslow = ema(close, 21)\nplot(fast, "EMA 9", "#38bdf8")\nplot(slow, "EMA 21", "#f59e0b")\nplotshape(crossover(fast, slow), "AL", "#10b981")',
  pinePane: 'main',
  screenerCols: { ema20: true, bbw: true, atr: true, signal: true },
  propChallenge: { phase: 'Faz 1', targetPct: 8, maxTotalDdPct: 10, minDays: 5, consistencyLimitPct: 35, tradingDays: [] },
  orderTemplates: [
    { id: 'tpl-scalp', name: 'Scalp %0.5 · 1:1.5', qtyMode: 'risk', qty: 0.5, slPct: 0.6, tpPct: 0.9, tp2Pct: 1.5, tp1Pct: 50, setupTag: 'Scalp', psychTag: 'Planlı' },
    { id: 'tpl-swing', name: 'Swing %1.0 · 1:2.5', qtyMode: 'risk', qty: 1.0, slPct: 1.5, tpPct: 3.75, tp2Pct: 5.5, tp1Pct: 50, setupTag: 'Trend', psychTag: 'Planlı' },
    { id: 'tpl-break', name: 'Kırılım %2.0 · 1:3', qtyMode: 'risk', qty: 2.0, slPct: 1.2, tpPct: 3.6, tp2Pct: 5.0, tp1Pct: 60, setupTag: 'Breakout', psychTag: 'Planlı' }
  ],
  chartTabs: [
    { id: 'tab-1', symbol: 'BTCUSDT', interval: '15m', chartType: 'candlestick' },
    { id: 'tab-2', symbol: 'ETHUSDT', interval: '1h', chartType: 'candlestick' }
  ],
  activeChartTabId: 'tab-1',
  activeWatchlistFolder: 'all',
  watchlistFolders: [
    { id: 'crypto', name: 'Kripto Spot', symbols: ['BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'BNBUSDT', 'XRPUSDT', 'AVAXUSDT'] },
    { id: 'bist30', name: 'BIST & Endeks', symbols: ['XU100', 'THYAO', 'ASELS', 'SPX', 'NDX', 'DAX'] },
    { id: 'fx_comm', name: 'Emtia & FX', symbols: ['XAUUSD', 'XAGUSD', 'CL1!', 'EURUSD', 'USDTRY', 'US10Y'] }
  ],
  drawingTemplates: {},
  customScreeners: [],
  signalLog: [],
  unreadSignals: 0,
  indConfig: {
    sma20: { period: 20, color: '#f59e0b' },
    sma50: { period: 50, color: '#8b5cf6' },
    ema9: { period: 9, color: '#06b6d4' },
    ema21: { period: 21, color: '#ec4899' },
    ema50: { period: 50, color: '#10b981' },
    ema200: { period: 200, color: '#e11d48' },
    mtf_ema: { period: 21, mult: 4, color: '#a855f7' },
    bb: { period: 20, mult: 2, color: '#2962ff' },
    keltner: { period: 20, mult: 2, color: '#14b8a6' },
    supertrend: { period: 10, mult: 3, color: '#089981' },
    donchian: { period: 20, color: '#38bdf8' },
    rsi: { period: 14, color: '#a855f7' },
    cci: { period: 20, color: '#f59e0b' },
    atr: { period: 14, color: '#06b6d4' },
    willr: { period: 14, color: '#fb7185' },
    obv: { period: 14, color: '#38bdf8' },
    adx: { period: 14, color: '#f59e0b' },
    cvd: { period: 14, color: '#089981' },
    vwma20: { period: 20, color: '#0ea5e9' },
    hma20: { period: 20, color: '#fb7185' },
    mfi: { period: 14, color: '#38bdf8' },
    cmf: { period: 20, color: '#10b981' },
    roc: { period: 12, color: '#f97316' },
    custom_formula: { period: 9, color: '#f43f5e' }
  }
};

const DEFAULT_WORKSPACES = [
  {
    id: 'ws-default',
    name: 'Supercharts Varsayılan',
    symbol: 'BTCUSDT',
    interval: '15m',
    chartType: 'candlestick',
    layout: '1',
    indicators: ['sma20', 'volume'],
    panes: [
      { symbol: 'BTCUSDT', interval: '15m' },
      { symbol: 'ETHUSDT', interval: '1h' },
      { symbol: 'SOLUSDT', interval: '15m' },
      { symbol: 'BNBUSDT', interval: '4h' }
    ],
    rightRailTab: 'watchlist',
    rightDockOpen: true
  },
  {
    id: 'ws-vpvr-scalp',
    name: 'BTC Volume Profile + 2×2',
    symbol: 'BTCUSDT',
    interval: '15m',
    chartType: 'candlestick',
    layout: '4',
    indicators: ['vpvr', 'vwap', 'volume'],
    panes: [
      { symbol: 'BTCUSDT', interval: '15m' },
      { symbol: 'ETHUSDT', interval: '1h' },
      { symbol: 'SOLUSDT', interval: '15m' },
      { symbol: 'NVDA', interval: '1d' }
    ],
    rightRailTab: FEATURE_FLAGS.SHOW_TRADING ? 'trade' : 'watchlist',
    rightDockOpen: true
  }
];

const DEFAULT_WATCHLIST = ['BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'BNBUSDT', 'NVDA', 'AAPL', 'XU100', 'EURUSD', 'XAUUSD', 'CL1!', 'US10Y', 'SPY'];

function getCurrencySign(currency) {
  if (currency === 'TRY') return '₺';
  if (currency === 'EUR') return '€';
  return '$';
}

function sanitizeFirestoreObj(obj) {
  const clean = {};
  Object.keys(obj || {}).forEach(k => {
    if (obj[k] !== undefined) clean[k] = obj[k];
  });
  return clean;
}

function highlightMatch(text, query) {
  const safe = escapeHtml(text || '');
  if (!query) return safe;
  const escQ = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  try {
    return safe.replace(new RegExp(`(${escQ})`, 'gi'), '<mark class="search-hl">$1</mark>');
  } catch {
    return safe;
  }
}

function normalizeDrawingLineStyle(d) {
  const style = d?.lineStyle || (d?.dashed ? 'dashed' : 'solid');
  if (style === 'dashed') return '6 4';
  if (style === 'dotted') return '2 3';
  if (style === 'dashdot') return '9 3 2 3';
  return '';
}

function isDrawingVisibleForTimeframe(d, tf = '15m') {
  const vis = d?.tfVisibility || 'all';
  if (vis === 'all') return true;
  if (vis === 'custom' && Array.isArray(d?.customTFs) && d.customTFs.length > 0) {
    return d.customTFs.includes(tf);
  }
  const intraday = ['1m', '3m', '5m', '10m', '15m', '30m', '45m', '1h', '2h', '4h'];
  const swing = ['1h', '2h', '4h', '6h', '12h', '1d', '3d', '1w', '1M'];
  if (vis === 'intraday') {
    if (intraday.includes(tf)) return true;
    const p = parseCustomTimeframe(tf);
    return p ? p.sec <= 14400 : true;
  }
  if (vis === 'swing') {
    if (swing.includes(tf)) return true;
    const p = parseCustomTimeframe(tf);
    return p ? p.sec >= 3600 : true;
  }
  return true;
}

function findNearestBarForTime(bars, targetTime) {
  if (!Array.isArray(bars) || !bars.length || !Number.isFinite(Number(targetTime))) return null;
  const t = Number(targetTime);
  if (t <= bars[0].time) return bars[0];
  const last = bars[bars.length - 1];
  if (t >= last.time) return last;
  let lo = 0;
  let hi = bars.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const mt = bars[mid].time;
    if (mt === t) return bars[mid];
    if (mt < t) lo = mid + 1;
    else hi = mid - 1;
  }
  return bars[Math.max(0, hi)];
}

function computeBidirectionalRangeSync(srcBars, srcRange, dstBars) {
  if (!srcRange || !Number.isFinite(srcRange.from) || !Number.isFinite(srcRange.to)) return null;
  const srcLen = Array.isArray(srcBars) ? srcBars.length : 0;
  const dstLen = Array.isArray(dstBars) ? dstBars.length : 0;
  if (srcLen < 2 || dstLen < 2) return null;

  const span = Math.max(8, srcRange.to - srcRange.from);
  const clampedFrom = Math.max(0, Math.min(srcLen - 1, Math.floor(srcRange.from)));
  const clampedTo = Math.max(0, Math.min(srcLen - 1, Math.ceil(srcRange.to)));
  const tFrom = srcBars[clampedFrom]?.time;
  const tTo = srcBars[clampedTo]?.time;
  const dstFirst = dstBars[0].time;
  const dstLast = dstBars[dstLen - 1].time;

  // Timestamp-aligned sync when windows overlap meaningfully
  if (Number.isFinite(tFrom) && Number.isFinite(tTo) && tTo > tFrom && tTo >= dstFirst && tFrom <= dstLast) {
    const srcStep = Math.max(1, srcBars[srcLen - 1].time - srcBars[srcLen - 2].time);
    const dstStep = Math.max(1, dstBars[dstLen - 1].time - dstBars[dstLen - 2].time);
    const findIdx = target => {
      if (target <= dstFirst) return (target - dstFirst) / dstStep;
      if (target >= dstLast) return (dstLen - 1) + (target - dstLast) / dstStep;
      let lo = 0, hi = dstLen - 1;
      while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        if (dstBars[mid].time === target) return mid;
        if (dstBars[mid].time < target) lo = mid + 1;
        else hi = mid - 1;
      }
      const leftIdx = Math.max(0, hi);
      const rightIdx = Math.min(dstLen - 1, leftIdx + 1);
      const dt = Math.max(1, dstBars[rightIdx].time - dstBars[leftIdx].time);
      return leftIdx + (target - dstBars[leftIdx].time) / dt;
    };
    const rightOvershootSec = Math.max(0, srcRange.to - (srcLen - 1)) * srcStep;
    const leftUndershootSec = Math.max(0, -srcRange.from) * srcStep;
    const fromIdx = findIdx(tFrom - leftUndershootSec);
    const toIdx = findIdx(tTo + rightOvershootSec);
    if (Number.isFinite(fromIdx) && Number.isFinite(toIdx) && toIdx - fromIdx >= 5) {
      return { from: fromIdx, to: toIdx };
    }
  }

  // Fallback: proportional right-gap sync
  const rightGap = srcLen - srcRange.to;
  const dstTo = Math.min(dstLen + 20, Math.max(8, dstLen - rightGap));
  const dstFrom = dstTo - span;
  return { from: dstFrom, to: dstTo };
}

const VALID_ROUTES = ['home', 'markets', 'exchanges', 'chart', 'auth'];

const MACRO_COUNTRIES_DATA = [
  { id: 'USA', name: 'ABD', flag: 'US', sym: 'SPX', rate: '%4.50', cpi: '%2.7', gdp: '%2.8', bond10y: '%4.28' },
  { id: 'EUR', name: 'Euro Bölgesi', flag: 'EU', sym: 'DAX', rate: '%3.15', cpi: '%2.3', gdp: '%0.9', bond10y: '%2.24' },
  { id: 'GBR', name: 'İngiltere', flag: 'UK', sym: 'UKX', rate: '%4.75', cpi: '%2.6', gdp: '%1.1', bond10y: '%4.36' },
  { id: 'TUR', name: 'Türkiye', flag: 'TR', sym: 'XU100', rate: '%45.00', cpi: '%42.1', gdp: '%3.2', bond10y: '%27.80' },
  { id: 'JPN', name: 'Japonya', flag: 'JP', sym: 'NI225', rate: '%0.25', cpi: '%2.5', gdp: '%1.2', bond10y: '%1.06' },
  { id: 'CHN', name: 'Çin', flag: 'CN', sym: '000001', rate: '%3.10', cpi: '%0.4', gdp: '%4.8', bond10y: '%2.04' }
];

function buildChartShareUrl({ symbol = 'BTCUSDT', interval = '15m', layout = '1' } = {}, baseUrl = '') {
  const safeSym = String(symbol || 'BTCUSDT').toUpperCase().replace(/[^A-Z0-9!]/g, '').slice(0, 16) || 'BTCUSDT';
  const safeTf = String(interval || '15m').replace(/[^a-zA-Z0-9]/g, '').slice(0, 8) || '15m';
  const validLayouts = new Set(['1', '2h', '2v', '3', '4']);
  const safeLayout = validLayouts.has(String(layout)) ? String(layout) : '1';
  const params = new URLSearchParams({ sym: safeSym, tf: safeTf, layout: safeLayout });
  const prefix = baseUrl ? String(baseUrl).split('?')[0].split('#')[0] : '';
  return `${prefix}?${params.toString()}#chart`;
}

function parseChartShareParams(searchStr = '') {
  const qs = String(searchStr || '').replace(/^\?/, '');
  if (!qs) return null;
  const params = new URLSearchParams(qs);
  const rawSym = params.get('sym');
  const rawTf = params.get('tf');
  const rawLayout = params.get('layout');
  if (!rawSym && !rawTf && !rawLayout) return null;
  const validLayouts = new Set(['1', '2h', '2v', '3', '4']);
  return {
    symbol: rawSym ? rawSym.toUpperCase().replace(/[^A-Z0-9!]/g, '').slice(0, 16) : null,
    interval: rawTf ? rawTf.replace(/[^a-zA-Z0-9]/g, '').slice(0, 8) : null,
    layout: rawLayout && validLayouts.has(rawLayout) ? rawLayout : null
  };
}

export {
  PLATFORM_CONFIG,
  applyExternalJournalConfig,
  formatPrice,
  formatCompact,
  formatPct,
  showToast,
  escapeHtml,
  downloadCSV,
  getExchangeSessionStatus,
  getAssetUnit,
  catmullRomPath,
  buildSparklineSVG,
  formatChartAxisTime,
  STORAGE_KEYS,
  loadJSON,
  saveJSON,
  FEATURE_FLAGS,
  parseCustomTimeframe,
  resampleBars,
  computeBarCountdownSec,
  computeBarCountdownProgress,
  formatBarCountdown,
  projectSpherePoint,
  computeGlobalSessionsStatus,
  computeMarketBreadthStats,
  computeQuantAssetStats,
  computeYieldCurveRates,
  CHART_SHORTCUT_GROUPS,
  resolveChartShortcutAction,
  snapPriceToBarOHLC,
  snapAnglePoint,
  computeDrawingMetrics,
  groupOrderBookLevels,
  filterWatchlistSymbols,
  DEFAULT_PREFS,
  DEFAULT_WORKSPACES,
  DEFAULT_WATCHLIST,
  getCurrencySign,
  sanitizeFirestoreObj,
  highlightMatch,
  VALID_ROUTES,
  MACRO_COUNTRIES_DATA,
  nextSparkId,
  normalizeDrawingLineStyle,
  isDrawingVisibleForTimeframe,
  findNearestBarForTime,
  computeBidirectionalRangeSync,
  buildChartShareUrl,
  parseChartShareParams
};
