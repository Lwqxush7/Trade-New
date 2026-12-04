import {
  CRYPTO_SYMBOLS as CATALOG_CRYPTO_SYMBOLS,
  SAMPLE_ASSETS as CATALOG_SAMPLE_ASSETS,
  EXCHANGES as CATALOG_EXCHANGES,
  IDEAS_AND_NEWS as CATALOG_IDEAS_AND_NEWS,
  YIELD_CURVE as CATALOG_YIELD_CURVE,
  FEATURED_IPOS as CATALOG_FEATURED_IPOS,
  COMMUNITY_SCRIPTS as CATALOG_COMMUNITY_SCRIPTS,
  TOP_STORIES as CATALOG_TOP_STORIES,
  COUNTRIES_MACRO as CATALOG_COUNTRIES_MACRO,
  ECONOMIC_CALENDAR as CATALOG_ECONOMIC_CALENDAR
} from '../data_catalog.js';
import { calcSMA, calcEMA, calcBollinger, calcRSI, computeTechnicalGauge, getAssetVolatilityPct, detectCandlePatterns } from '../indicator_math.js';
import { loadJSON, saveJSON, STORAGE_KEYS, formatPrice, formatPct, parseCustomTimeframe, resampleBars } from './config.js';
import { AppState, NotifCenter } from './state.js';

const DataLayer = {
  CRYPTO_SYMBOLS: CATALOG_CRYPTO_SYMBOLS,
  SAMPLE_ASSETS: CATALOG_SAMPLE_ASSETS,
  EXCHANGES: CATALOG_EXCHANGES,
  IDEAS_AND_NEWS: CATALOG_IDEAS_AND_NEWS,
  YIELD_CURVE: CATALOG_YIELD_CURVE,
  FEATURED_IPOS: CATALOG_FEATURED_IPOS,
  COMMUNITY_SCRIPTS: CATALOG_COMMUNITY_SCRIPTS,
  TOP_STORIES: CATALOG_TOP_STORIES,
  COUNTRIES_MACRO: CATALOG_COUNTRIES_MACRO,
  ECONOMIC_CALENDAR: CATALOG_ECONOMIC_CALENDAR,

  assetMetricsCache: {},

  computeAssetMetrics(asset) {
    if (!asset) {
      return {
        rsi: 50,
        sma20: 0,
        signal: { label: 'Nötr', cls: 'sig-neutral', key: 'neutral' },
        mtfDirs: [
          { tf: '15m', dir: 'flat' },
          { tf: '1sa', dir: 'flat' },
          { tf: '4sa', dir: 'flat' },
          { tf: '1G', dir: 'flat' }
        ],
        pattern: { label: '—', bias: 'flat' }
      };
    }
    const cacheKey = `${asset.symbol}|${Number(asset.price).toFixed(asset.decimals || 2)}|${Number(asset.changePct || 0).toFixed(2)}`;
    if (this.assetMetricsCache[cacheKey]) return this.assetMetricsCache[cacheKey];

    const bars = this.generateSampleBars(asset, '1d', 45);
    const chg = Number(asset.changePct || 0);
    // Son 10 barda gün içi değişim yönünü yansıtarak gerçekçi RSI(14) ve SMA(20) dağılımı üret
    const len = bars.length;
    if (len >= 15) {
      const driftPerBar = (chg / 100) / 7;
      for (let i = len - 10; i < len; i++) {
        const step = i - (len - 10) + 1;
        const factor = 1 + driftPerBar * (step - 5);
        const adj = Math.max(0.0001, asset.price * factor * (1 + Math.sin(i * 1.7 + asset.symbol.charCodeAt(0)) * 0.003));
        bars[i].close = adj;
        bars[i].high = Math.max(bars[i].high, adj);
        bars[i].low = Math.min(bars[i].low, adj);
      }
      bars[len - 1].close = asset.price;
    }

    const rsiArr = calcRSI(bars, 14);
    const smaArr = calcSMA(bars, 20);
    const ema9Arr = calcEMA(bars, 9);
    const ema20Arr = calcEMA(bars, 20);
    const ema21Arr = calcEMA(bars, 21);
    const bbRes = calcBollinger(bars, 20, 2);
    const rsi = rsiArr.length ? Number(rsiArr[rsiArr.length - 1].value.toFixed(1)) : 50;
    const sma20 = smaArr.length ? smaArr[smaArr.length - 1].value : asset.price;
    const ema20 = ema20Arr.length ? ema20Arr[ema20Arr.length - 1].value : asset.price;
    const ema20DiffPct = ema20 > 0 ? Number((((asset.price - ema20) / ema20) * 100).toFixed(2)) : 0;
    const bbU = bbRes.upper.length ? bbRes.upper[bbRes.upper.length - 1].value : asset.price;
    const bbL = bbRes.lower.length ? bbRes.lower[bbRes.lower.length - 1].value : asset.price;
    const bbM = bbRes.mid.length ? bbRes.mid[bbRes.mid.length - 1].value : asset.price;
    const bbwPct = bbM > 0 ? Number((((bbU - bbL) / bbM) * 100).toFixed(2)) : 0;

    let signal;
    if (chg >= 2.1 || (asset.price > sma20 * 1.015 && rsi >= 58)) {
      signal = { label: 'Güçlü Al', cls: 'sig-buy sig-strong-buy', key: 'strong_buy' };
    } else if (chg >= 0.45 || (asset.price > sma20 && rsi >= 52)) {
      signal = { label: 'Al', cls: 'sig-buy', key: 'buy' };
    } else if (chg <= -1.65 || (asset.price < sma20 * 0.985 && rsi <= 38)) {
      signal = { label: 'Güçlü Sat', cls: 'sig-sell sig-strong-sell', key: 'strong_sell' };
    } else if (chg <= -0.45 || (asset.price < sma20 && rsi <= 47)) {
      signal = { label: 'Sat', cls: 'sig-sell', key: 'sell' };
    } else {
      signal = { label: 'Nötr', cls: 'sig-neutral', key: 'neutral' };
    }

    const e9 = ema9Arr.length ? ema9Arr[ema9Arr.length - 1].value : asset.price;
    const e21 = ema21Arr.length ? ema21Arr[ema21Arr.length - 1].value : sma20;
    const dir15m = chg > 0.35 ? 'up' : chg < -0.35 ? 'down' : 'flat';
    const dir1h = asset.price > e9 * 1.001 ? 'up' : asset.price < e9 * 0.999 ? 'down' : 'flat';
    const dir4h = e9 > e21 * 1.001 ? 'up' : e9 < e21 * 0.999 ? 'down' : 'flat';
    const dir1d = asset.price > sma20 * 1.002 ? 'up' : asset.price < sma20 * 0.998 ? 'down' : 'flat';
    const mtfDirs = [
      { tf: '15m', dir: dir15m },
      { tf: '1sa', dir: dir1h },
      { tf: '4sa', dir: dir4h },
      { tf: '1G', dir: dir1d }
    ];

    const patRes = detectCandlePatterns(bars);
    const pattern = patRes && patRes.latest ? patRes.latest : { label: '—', bias: 'flat' };

    // RVOL (Göreceli Hacim) & Teknik Derecelendirme Skoru (0-100)
    const vols = bars.map(b => Number(b.volume || 0)).filter(v => v > 0);
    const avgVol = vols.length > 5 ? vols.slice(0, -1).reduce((s, v) => s + v, 0) / (vols.length - 1) : 1;
    const lastVol = vols.length ? vols[vols.length - 1] : avgVol;
    const driftBoost = Math.min(0.9, Math.abs(chg) * 0.14);
    const rawRvol = avgVol > 0 ? (lastVol / avgVol) * (1 + driftBoost) : 1;
    const rvol = Number(Math.max(0.55, Math.min(3.9, rawRvol)).toFixed(2));

    let score = 50 + chg * 5.2 + (rsi - 50) * 0.45 + (e9 > e21 ? 8 : -8) + (asset.price > sma20 ? 7 : -7);
    if (rvol >= 1.4 && chg > 0) score += 6;
    if (rvol >= 1.4 && chg < 0) score -= 6;
    const ratingScore = Math.max(5, Math.min(98, Math.round(score)));

    const res = { rsi, sma20, ema20DiffPct, bbwPct, signal, mtfDirs, pattern, rvol, ratingScore };
    this.assetMetricsCache[cacheKey] = res;
    return res;
  },

  computeTechnicalSignal(asset) {
    return this.computeAssetMetrics(asset).signal;
  },

  // Binance REST Cache
  liveCryptoMap: {},
  binanceReachable: false,

  getAllAssets() {
    const list = [];
    this.CRYPTO_SYMBOLS.forEach(c => {
      const live = this.liveCryptoMap[c.symbol];
      list.push({
        symbol: c.symbol,
        name: c.name,
        exchange: c.exchange,
        category: 'crypto',
        isLive: true,
        decimals: c.decimals,
        price: live ? live.price : c.basePrice,
        changePct: live ? live.changePct : c.changePct,
        high: live ? live.high : c.basePrice * 1.024,
        low: live ? live.low : c.basePrice * 0.976,
        volume: live ? live.volume : c.volume
      });
    });
    Object.keys(this.SAMPLE_ASSETS).forEach(cat => {
      this.SAMPLE_ASSETS[cat].forEach(item => {
        list.push({
          ...item,
          category: cat,
          isLive: false
        });
      });
    });
    return list;
  },

  findAsset(symbol) {
    return this.getAllAssets().find(a => a.symbol === symbol) || this.getAllAssets()[0];
  },

  async fetchBinanceTickers() {
    try {
      const proxyRes = await fetch('/api/market/ticker');
      if (proxyRes.ok) {
        const pData = await proxyRes.json();
        if (pData && Array.isArray(pData.crypto) && pData.crypto.length) {
          let validCount = 0;
          pData.crypto.forEach(d => {
            const px = parseFloat(d.price ?? d.lastPrice);
            if (!d.symbol || !Number.isFinite(px) || px <= 0) return;
            const chg = parseFloat(d.changePct ?? d.priceChangePercent);
            const hi = parseFloat(d.high24 ?? d.highPrice);
            const lo = parseFloat(d.low24 ?? d.lowPrice);
            const vol = parseFloat(d.volume ?? d.quoteVolume);
            this.liveCryptoMap[d.symbol] = {
              price: px,
              changePct: Number.isFinite(chg) ? chg : 0,
              high: Number.isFinite(hi) && hi > 0 ? hi : px * 1.02,
              low: Number.isFinite(lo) && lo > 0 ? lo : px * 0.98,
              volume: Number.isFinite(vol) && vol >= 0 ? vol : 0
            };
            validCount++;
          });
          if (pData.fx && typeof pData.fx === 'object') {
            const fxRates = pData.fx;
            const setFx = (sym, px) => {
              const f = this.SAMPLE_ASSETS.forex.find(x => x.symbol === sym);
              if (f && Number.isFinite(px) && px > 0) {
                f.price = Number(px.toFixed(f.decimals || 4));
              }
            };
            if (fxRates.EURUSD) setFx('EURUSD', fxRates.EURUSD);
            else if (fxRates.EUR) setFx('EURUSD', 1 / fxRates.EUR);
            if (fxRates.GBPUSD) setFx('GBPUSD', fxRates.GBPUSD);
            else if (fxRates.GBP) setFx('GBPUSD', 1 / fxRates.GBP);
            if (fxRates.USDTRY) setFx('USDTRY', fxRates.USDTRY);
            else if (fxRates.TRY) setFx('USDTRY', fxRates.TRY);
            if (fxRates.EURUSD && fxRates.USDTRY) setFx('EURTRY', fxRates.USDTRY * fxRates.EURUSD);
            else if (fxRates.TRY && fxRates.EUR) setFx('EURTRY', fxRates.TRY / fxRates.EUR);
            if (fxRates.USDJPY) setFx('USDJPY', fxRates.USDJPY);
            else if (fxRates.JPY) setFx('USDJPY', fxRates.JPY);
          }
          if (validCount > 0) {
            this.binanceReachable = true;
            return true;
          }
        }
      }
    } catch {}

    const syms = JSON.stringify(this.CRYPTO_SYMBOLS.map(c => c.symbol));
    const url = 'https://api.binance.com/api/v3/ticker/24hr?symbols=' + encodeURIComponent(syms);
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const data = await res.json();
      if (!Array.isArray(data)) throw new Error('Geçersiz yanıt');
      data.forEach(d => {
        this.liveCryptoMap[d.symbol] = {
          price: parseFloat(d.lastPrice),
          changePct: parseFloat(d.priceChangePercent),
          high: parseFloat(d.highPrice),
          low: parseFloat(d.lowPrice),
          volume: parseFloat(d.quoteVolume)
        };
      });
      this.binanceReachable = true;
      return true;
    } catch (err) {
      this.binanceReachable = false;
      return false;
    }
  },

  async fetchBinanceKlines(symbol, interval, limit = 500, beforeSec = 0) {
    const parsed = parseCustomTimeframe(interval);
    const reqInterval = parsed && parsed.binanceInterval ? parsed.binanceInterval : (parsed ? parsed.baseInterval : interval);
    const needResample = Boolean(parsed && !parsed.binanceInterval);
    const fetchLimit = needResample ? Math.min(1000, limit * Math.max(2, Math.min(6, parsed.mult || 3))) : limit;
    let rawBars = null;
    try {
      const beforeQ = beforeSec > 0 ? `&before=${Math.floor(beforeSec)}` : '';
      const pRes = await fetch(`/api/market/klines?symbol=${encodeURIComponent(symbol)}&interval=${encodeURIComponent(reqInterval)}&limit=${fetchLimit}${beforeQ}`);
      if (pRes.ok) {
        const pJson = await pRes.json();
        if (pJson && Array.isArray(pJson.bars) && pJson.bars.length) rawBars = pJson.bars;
      }
    } catch {}
    if (!rawBars) {
      const endQ = beforeSec > 0 ? `&endTime=${Math.floor(beforeSec * 1000) - 1}` : '';
      const url = `https://api.binance.com/api/v3/klines?symbol=${encodeURIComponent(symbol)}&interval=${encodeURIComponent(reqInterval)}&limit=${fetchLimit}${endQ}`;
      const res = await fetch(url);
      if (!res.ok) throw new Error('Binance kline hatası: ' + res.status);
      const rows = await res.json();
      rawBars = rows.map(r => ({
        time: Math.floor(r[0] / 1000),
        open: parseFloat(r[1]),
        high: parseFloat(r[2]),
        low: parseFloat(r[3]),
        close: parseFloat(r[4]),
        volume: parseFloat(r[5])
      }));
    }
    return needResample ? resampleBars(rawBars, parsed.sec).slice(-limit) : rawBars;
  },

  async fetchAssetBars(asset, interval, limit = 300, beforeSec = 0) {
    if (!asset) return [];
    const parsed = parseCustomTimeframe(interval);
    const reqInterval = parsed && parsed.binanceInterval ? parsed.binanceInterval : (parsed ? parsed.baseInterval : interval);
    const needResample = Boolean(parsed && !parsed.binanceInterval);
    const fetchLimit = needResample ? Math.min(1000, limit * Math.max(2, Math.min(6, parsed.mult || 3))) : limit;
    try {
      const beforeQ = beforeSec > 0 ? `&before=${Math.floor(beforeSec)}` : '';
      const res = await fetch(`/api/market/klines?symbol=${encodeURIComponent(asset.symbol)}&interval=${encodeURIComponent(reqInterval)}&limit=${fetchLimit}${beforeQ}`);
      if (res.ok) {
        const data = await res.json();
        if (data && Array.isArray(data.bars) && data.bars.length >= 10) {
          return needResample ? resampleBars(data.bars, parsed.sec).slice(-limit) : data.bars;
        }
      }
    } catch {}
    if (asset.isLive && beforeSec === 0) {
      try {
        return await this.fetchBinanceKlines(asset.symbol, interval, limit, beforeSec);
      } catch {}
    }
    return beforeSec > 0
      ? this.generateSampleBarsBefore(asset, interval, beforeSec, limit)
      : this.generateSampleBars(asset, interval, limit);
  },

  async fetchMultiAssetLiveQuotes() {
    try {
      const res = await fetch('/api/market/multi-quote');
      if (!res.ok) return false;
      const data = await res.json();
      if (!data || !data.quotes) return false;
      Object.keys(this.SAMPLE_ASSETS).forEach(cat => {
        this.SAMPLE_ASSETS[cat].forEach(item => {
          const q = data.quotes[item.symbol];
          if (q && Number.isFinite(q.price) && q.price > 0) {
            item.price = Number(q.price.toFixed(item.decimals || 2));
            item.changePct = Number((q.changePct || 0).toFixed(2));
            if (Number.isFinite(q.high) && q.high > 0) item.high = Number(q.high.toFixed(item.decimals || 2));
            if (Number.isFinite(q.low) && q.low > 0) item.low = Number(q.low.toFixed(item.decimals || 2));
            item.liveQuote = true;
          }
        });
      });
      this.assetMetricsCache = {};
      return data.liveCount > 0;
    } catch {
      return false;
    }
  },

  async fetchLiveMarketNews() {
    try {
      const res = await fetch('/api/market/feed');
      if (!res.ok) return false;
      const data = await res.json();
      if (!data || !Array.isArray(data.news) || !data.news.length) return false;
      const existingIds = new Set(this.IDEAS_AND_NEWS.map(x => x.id));
      data.news.slice().reverse().forEach(item => {
        if (!existingIds.has(item.id)) {
          this.IDEAS_AND_NEWS.unshift(item);
          existingIds.add(item.id);
        }
      });
      if (this.IDEAS_AND_NEWS.length > 26) {
        this.IDEAS_AND_NEWS.length = 26;
      }
      return true;
    } catch {
      return false;
    }
  },

  async fetchCommunityIdeas() {
    const localIdeas = loadJSON(STORAGE_KEYS.COMMUNITY_IDEAS, []);
    let serverIdeas = [];
    try {
      const res = await fetch('/api/community/ideas');
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data?.ideas)) serverIdeas = data.ideas;
      }
    } catch {}
    const merged = [...serverIdeas, ...(Array.isArray(localIdeas) ? localIdeas : [])];
    const existingIds = new Set(this.IDEAS_AND_NEWS.map(x => x.id));
    merged.slice().reverse().forEach(item => {
      if (item && item.id && !existingIds.has(item.id)) {
        this.IDEAS_AND_NEWS.unshift(item);
        existingIds.add(item.id);
      }
    });
    if (this.IDEAS_AND_NEWS.length > 36) this.IDEAS_AND_NEWS.length = 36;
    return merged.length > 0;
  },

  async publishCommunityIdea({ symbol, bias, title, body, author }) {
    const cleanSym = String(symbol || 'BTCUSDT').trim().toUpperCase() || 'BTCUSDT';
    const cleanTitle = String(title || '').trim();
    const cleanBody = String(body || '').trim();
    const cleanAuthor = String(author || (AppState.session?.name) || 'Apex_Trader').trim() || 'Apex_Trader';
    const cleanBias = bias === 'bear' ? 'bear' : 'bull';

    let created = null;
    try {
      const res = await fetch('/api/community/ideas', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          symbol: cleanSym,
          bias: cleanBias,
          title: cleanTitle,
          body: cleanBody,
          author: cleanAuthor
        })
      });
      if (res.ok) {
        const data = await res.json();
        if (data && data.idea) created = data.idea;
      } else if (res.status === 400) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'Başlık veya analiz metni geçersiz.');
      }
    } catch (err) {
      if (err && err.message && err.message.includes('en az')) throw err;
    }

    if (!created) {
      if (cleanTitle.length < 4 || cleanBody.length < 10) {
        throw new Error('Başlık en az 4, analiz metni en az 10 karakter olmalıdır.');
      }
      created = {
        id: 'usr-idea-' + Date.now(),
        symbol: cleanSym,
        category: 'Topluluk Analizi',
        source: 'Topluluk Yayını',
        author: cleanAuthor,
        time: 'Az önce',
        comments: 0,
        boosts: 1,
        popularScore: 99,
        chartType: cleanBias,
        title: cleanTitle.slice(0, 120),
        excerpt: cleanBody.slice(0, 150),
        body: cleanBody.slice(0, 600),
        isUserIdea: true
      };
    }

    this.IDEAS_AND_NEWS.unshift(created);
    const saved = loadJSON(STORAGE_KEYS.COMMUNITY_IDEAS, []);
    const nextSaved = [created, ...(Array.isArray(saved) ? saved.filter(x => x && x.id !== created.id) : [])].slice(0, 30);
    saveJSON(STORAGE_KEYS.COMMUNITY_IDEAS, nextSaved);
    return created;
  },

  async fetchBinanceDepth(symbol, limit = 14) {
    try {
      const pRes = await fetch(`/api/market/depth?symbol=${encodeURIComponent(symbol)}&limit=${limit}`);
      if (pRes.ok) {
        const pd = await pRes.json();
        if (pd && Array.isArray(pd.asks) && Array.isArray(pd.bids) && pd.asks.length) {
          return { asks: pd.asks.slice(0, 10), bids: pd.bids.slice(0, 10) };
        }
      }
    } catch {}
    const url = `https://api.binance.com/api/v3/depth?symbol=${encodeURIComponent(symbol)}&limit=${limit}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error('Depth hatası');
    const d = await res.json();
    return {
      asks: (d.asks || []).slice(0, 10).map(x => ({ price: parseFloat(x[0]), qty: parseFloat(x[1]) })),
      bids: (d.bids || []).slice(0, 10).map(x => ({ price: parseFloat(x[0]), qty: parseFloat(x[1]) }))
    };
  },

  async fetchBinanceTrades(symbol, limit = 20) {
    try {
      const pRes = await fetch(`/api/market/trades?symbol=${encodeURIComponent(symbol)}&limit=${limit}`);
      if (pRes.ok) {
        const pt = await pRes.json();
        if (pt && Array.isArray(pt.trades) && pt.trades.length) return pt.trades;
      }
    } catch {}
    const url = `https://api.binance.com/api/v3/trades?symbol=${encodeURIComponent(symbol)}&limit=${limit}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error('Trades hatası');
    const rows = await res.json();
    return rows.reverse().map(t => ({
      price: parseFloat(t.price),
      qty: parseFloat(t.qty),
      time: t.time,
      isSell: Boolean(t.isBuyerMaker)
    }));
  },

  sseSource: null,
  startSseTickerStream(onUpdate, onServerAlert) {
    if (typeof window.EventSource === 'undefined' || this.sseSource) return;
    try {
      const es = new EventSource('/api/market/stream');
      this.sseSource = es;
      es.addEventListener('ticker', evt => {
        try {
          const pData = JSON.parse(evt.data);
          if (!pData || !Array.isArray(pData.crypto) || !pData.crypto.length) return;
          pData.crypto.forEach(d => {
            const px = parseFloat(d.price ?? d.lastPrice);
            if (!d.symbol || !Number.isFinite(px) || px <= 0) return;
            const chg = parseFloat(d.changePct ?? d.priceChangePercent);
            const hi = parseFloat(d.high24 ?? d.highPrice);
            const lo = parseFloat(d.low24 ?? d.lowPrice);
            const vol = parseFloat(d.volume ?? d.quoteVolume);
            this.liveCryptoMap[d.symbol] = {
              price: px,
              changePct: Number.isFinite(chg) ? chg : 0,
              high: Number.isFinite(hi) && hi > 0 ? hi : px * 1.02,
              low: Number.isFinite(lo) && lo > 0 ? lo : px * 0.98,
              volume: Number.isFinite(vol) && vol >= 0 ? vol : 0
            };
          });
          this.binanceReachable = true;
          if (typeof onUpdate === 'function') onUpdate(pData);
        } catch {}
      });
      es.addEventListener('alert', evt => {
        try {
          const alertData = JSON.parse(evt.data);
          if (alertData && typeof onServerAlert === 'function') onServerAlert(alertData);
        } catch {}
      });
      es.onerror = () => {
        // SSE kesilirse tarayıcı otomatik yeniden bağlanır; sessiz geç
      };
    } catch {}
  },

  klinePreviewCache: new Map(),

  async fetchLivePreviewBars(symbol, interval = '15m', limit = 60) {
    const key = `${symbol}:${interval}:${limit}`;
    const hit = this.klinePreviewCache.get(key);
    if (hit && Date.now() - hit.ts < 20000) return hit.bars;
    try {
      const bars = await this.fetchBinanceKlines(symbol, interval, limit);
      if (Array.isArray(bars) && bars.length > 10) {
        this.klinePreviewCache.set(key, { ts: Date.now(), bars });
        return bars;
      }
    } catch {}
    return null;
  },

  // Gerçekçi piyasa mikro-yapısına sahip, hedef fiyata akıcı bağlanan sentetik mum üretici
  generateSampleBars(asset, interval, count = 240) {
    const secMap = { '1m': 60, '3m': 180, '5m': 300, '15m': 900, '30m': 1800, '1h': 3600, '2h': 7200, '4h': 14400, '6h': 21600, '8h': 28800, '12h': 43200, '1d': 86400, '3d': 259200, '1w': 604800, '1M': 2592000 };
    const parsed = !secMap[interval] ? parseCustomTimeframe(interval) : null;
    const step = secMap[interval] || (parsed ? parsed.sec : 900);
    const nowSec = Math.floor(Date.now() / 1000);
    const endTime = Math.floor(nowSec / step) * step;
    const targetPrice = Math.max(1e-6, Number(asset.price) || 100);
    const chgRatio = Math.max(-0.15, Math.min(0.15, Number(asset.changePct || 0) / 100));

    let seed = 17;
    for (let i = 0; i < asset.symbol.length; i++) seed = (seed * 31 + asset.symbol.charCodeAt(i) * (i + 3)) % 233280;
    for (let i = 0; i < interval.length; i++) seed = (seed * 19 + interval.charCodeAt(i) * (i + 7)) % 233280;
    const rand = () => {
      seed = (seed * 9301 + 49297) % 233280;
      return seed / 233280;
    };
    // Yaklaşık Gaussian dağılım (-2..+2 civarı)
    const randNorm = () => ((rand() + rand() + rand()) / 3 - 0.5) * 3.2;

    const volPctMap = { '1m': 0.0014, '3m': 0.0022, '5m': 0.0028, '15m': 0.0042, '30m': 0.0056, '1h': 0.0075, '2h': 0.010, '4h': 0.013, '6h': 0.016, '12h': 0.019, '1d': 0.022, '1w': 0.042 };
    const barVolPct = volPctMap[interval] || Math.min(0.05, Math.max(0.0014, 0.0042 * Math.sqrt(step / 900)));
    const baseAmp = targetPrice * barVolPct;

    // 1) Saf rastgele yürüyüş + sinüzoidal swing dalgası üret
    const closes = new Array(count);
    let walk = targetPrice * (1 - chgRatio * 1.15);
    const phase1 = rand() * Math.PI * 2;
    const phase2 = rand() * Math.PI * 2;
    for (let idx = 0; idx < count; idx++) {
      const progress = idx / Math.max(1, count - 1);
      const wave = Math.sin(progress * Math.PI * 4.5 + phase1) * 0.35 + Math.cos(progress * Math.PI * 9 + phase2) * 0.2;
      const volRegime = 0.65 + 0.85 * Math.abs(Math.sin(progress * Math.PI * 3 + phase2));
      walk = Math.max(targetPrice * 0.45, walk + (randNorm() * 0.85 + wave * 0.22) * baseAmp * volRegime);
      closes[idx] = walk;
    }

    // 2) Brownian bridge düzeltmesi: son bar tam olarak targetPrice'a kesintisiz otursun
    const startVal = closes[0];
    const endErr = targetPrice - closes[count - 1];
    for (let idx = 0; idx < count; idx++) {
      const tNorm = idx / Math.max(1, count - 1);
      // Hafif S-eğrisiyle hedefe yakınsama (son barda asla ani sıçrama olmaz)
      const bridge = Math.pow(tNorm, 1.35);
      closes[idx] = Math.max(targetPrice * 0.4, closes[idx] + endErr * bridge);
    }
    closes[count - 1] = targetPrice;

    // 3) OHLC mumları ve aralıkla orantılı hacim üret
    const bars = [];
    let prevClose = startVal;
    for (let idx = 0; idx < count; idx++) {
      const t = endTime - (count - 1 - idx) * step;
      const open = idx === 0 ? prevClose * (1 + (rand() - 0.5) * barVolPct * 0.35) : prevClose;
      const close = closes[idx];
      const body = Math.abs(close - open);
      const bodyScale = Math.max(baseAmp * 0.22, body);
      const wickUp = rand() * rand() * (baseAmp * 1.25 + bodyScale * 0.45);
      const wickDn = rand() * rand() * (baseAmp * 1.25 + bodyScale * 0.45);
      const high = Math.max(open, close) + wickUp;
      const low = Math.max(1e-6, Math.min(open, close) - wickDn);
      const rangeFactor = Math.min(3.4, (high - low) / Math.max(1e-9, baseAmp));
      const volume = Math.max(10, Math.round((asset.volume / 650) * (0.45 + rangeFactor * 0.85 + rand() * 0.4)));
      bars.push({
        time: t,
        open: Number(open.toFixed(asset.decimals)),
        high: Number(high.toFixed(asset.decimals)),
        low: Number(low.toFixed(asset.decimals)),
        close: Number(close.toFixed(asset.decimals)),
        volume
      });
      prevClose = close;
    }
    return bars;
  },

  generateSampleBarsBefore(asset, interval, beforeSec, count = 200) {
    const secMap = { '1m': 60, '3m': 180, '5m': 300, '15m': 900, '30m': 1800, '1h': 3600, '2h': 7200, '4h': 14400, '6h': 21600, '8h': 28800, '12h': 43200, '1d': 86400, '3d': 259200, '1w': 604800, '1M': 2592000 };
    const parsed = !secMap[interval] ? parseCustomTimeframe(interval) : null;
    const step = secMap[interval] || (parsed ? parsed.sec : 900);
    const anchor = Math.max(step, Number(beforeSec) || Math.floor(Date.now() / 1000)) - step;
    const seedBars = this.generateSampleBars(asset, interval, count);
    const oldestExisting = (typeof AppState !== 'undefined' && AppState.term?.bars?.length) ? AppState.term.bars[0].open : (Number(asset.price) || 100);
    const lastSeedClose = seedBars.length ? seedBars[seedBars.length - 1].close : oldestExisting;
    const scale = lastSeedClose > 0 ? (oldestExisting / lastSeedClose) : 1;
    return seedBars.map((b, idx) => {
      const t = anchor - (seedBars.length - 1 - idx) * step;
      return {
        time: t,
        open: Number((b.open * scale).toFixed(asset.decimals || 2)),
        high: Number((b.high * scale).toFixed(asset.decimals || 2)),
        low: Number((b.low * scale).toFixed(asset.decimals || 2)),
        close: Number((b.close * scale).toFixed(asset.decimals || 2)),
        volume: b.volume
      };
    });
  },

  generateSampleBook(asset) {
    const step = Math.pow(10, -asset.decimals) * (asset.price > 500 ? 15 : asset.price > 20 ? 3 : 1);
    const asks = [];
    const bids = [];
    for (let i = 1; i <= 10; i++) {
      asks.push({
        price: Number((asset.price + i * step).toFixed(asset.decimals)),
        qty: Number((1.2 + ((i * 7) % 9) * 0.85).toFixed(3))
      });
      bids.push({
        price: Number((asset.price - i * step).toFixed(asset.decimals)),
        qty: Number((1.4 + ((i * 5) % 8) * 0.92).toFixed(3))
      });
    }
    return { asks, bids };
  }
};

// =========================================================================
// 2. YARDIMCI FORMATLAMA VE GÖSTERGE HESAPLAMALARI

const SignalPulseEngine = {
  lastSignalHash: {},
  scanAssets(pushAlerts = false) {
    const syms = Array.from(new Set([...(AppState.watchlist || []).slice(0, 8), 'BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'NVDA', 'XAUUSD']));
    const items = [];
    syms.forEach(sym => {
      const asset = DataLayer.findAsset(sym);
      if (!asset) return;
      const m = DataLayer.computeAssetMetrics(asset);
      let tag = null;
      let dir = 'flat';
      if (m.rsi <= 32) { tag = `RSI Aşırı Satım (${m.rsi})`; dir = 'up'; }
      else if (m.rsi >= 68) { tag = `RSI Aşırı Alım (${m.rsi})`; dir = 'down'; }
      else if (m.rvol >= 1.55) { tag = `Hacim Patlaması (${m.rvol}x)`; dir = asset.changePct >= 0 ? 'up' : 'down'; }
      else if (m.signal.key === 'strong_buy') { tag = 'Güçlü Momentum Al'; dir = 'up'; }
      else if (m.signal.key === 'strong_sell') { tag = 'Güçlü Satış Baskısı'; dir = 'down'; }
      else if (m.pattern && m.pattern.label !== '—') { tag = `Formasyon: ${m.pattern.label}`; dir = m.pattern.bias === 'bull' ? 'up' : m.pattern.bias === 'bear' ? 'down' : 'flat'; }

      if (tag) {
        items.push({ symbol: sym, name: asset.name, price: asset.price, decimals: asset.decimals, changePct: asset.changePct, rvol: m.rvol, ratingScore: m.ratingScore, tag, dir });
        const key = `${sym}|${tag}`;
        if (pushAlerts && this.lastSignalHash[sym] !== key) {
          this.lastSignalHash[sym] = key;
          NotifCenter.push(`${sym} Sinyali`, `${tag} · ${formatPct(asset.changePct)}`, dir, sym);
        }
      }
    });
    return items.sort((a, b) => b.rvol - a.rvol);
  }
};

export { DataLayer, SignalPulseEngine };
