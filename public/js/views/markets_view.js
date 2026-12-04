import {
  COUNTRIES_MACRO as CATALOG_COUNTRIES_MACRO,
  EXCHANGES as CATALOG_EXCHANGES
} from '../data_catalog.js';
import { detectCandlePatterns, getAssetVolatilityPct, computeMacroMoneyFlow, computeSquarifiedTreemap } from '../indicator_math.js';
import { computePearsonCorrelation as calcPairPearsonCorrelation } from '../pro_engines.js';
import {
  STORAGE_KEYS, FEATURE_FLAGS, MACRO_COUNTRIES_DATA,
  loadJSON, saveJSON, formatPrice, formatCompact, formatPct, showToast, escapeHtml,
  computeMarketBreadthStats, computeQuantAssetStats, computeYieldCurveRates,
  getExchangeSessionStatus, catmullRomPath, buildSparklineSVG, getCurrencySign
} from '../core/config.js';
import { AppState, AppActions, savePrefs, toggleWatchlistSymbol } from '../core/state.js';
import { DataLayer } from '../core/data_layer.js';
import { FirebaseBridge, AccountManager } from '../core/firebase_bridge.js';
import { PaperBroker, AlertsEngine, renderEquityCurve } from '../terminal/paper_alerts.js';

function getFilteredMarketRows() {
  const cat = AppState.marketsCat || 'all';
  const q = AppState.marketsSearch.trim().toLowerCase();
  const sort = AppState.marketsSort;
  const sc = AppState.screener;

  let rows = DataLayer.getAllAssets().map(a => {
    const m = DataLayer.computeAssetMetrics(a);
    const atrPct = getAssetVolatilityPct(a);
    return {
      ...a,
      rsi: m.rsi,
      rvol: m.rvol,
      ratingScore: m.ratingScore,
      ema20DiffPct: m.ema20DiffPct ?? 0,
      bbwPct: m.bbwPct ?? 0,
      sig: m.signal,
      atrPct,
      mtfDirs: m.mtfDirs,
      pattern: m.pattern
    };
  });

  if (cat !== 'all') rows = rows.filter(a => a.category === cat);
  if (q) {
    rows = rows.filter(a =>
      a.symbol.toLowerCase().includes(q) ||
      a.name.toLowerCase().includes(q) ||
      a.exchange.toLowerCase().includes(q)
    );
  }

  if (sc.preset === 'bull_breakout') {
    rows = rows.filter(a => a.changePct > 0.6 && a.ratingScore >= 60);
  } else if (sc.preset === 'high_rvol') {
    rows = rows.filter(a => a.rvol >= 1.4);
  }

  if (sc.perf === 'gainers') rows = rows.filter(a => a.changePct > 1.5);
  else if (sc.perf === 'losers') rows = rows.filter(a => a.changePct < -1.0);
  if (sc.signal !== 'all') rows = rows.filter(a => a.sig.key === sc.signal);
  if (sc.rsi === 'oversold') rows = rows.filter(a => a.rsi < 30);
  else if (sc.rsi === 'neutral') rows = rows.filter(a => a.rsi >= 30 && a.rsi <= 70);
  else if (sc.rsi === 'overbought') rows = rows.filter(a => a.rsi > 70);
  if (sc.exchange && sc.exchange !== 'all') {
    if (sc.exchange === 'COMEX') rows = rows.filter(a => a.exchange === 'COMEX' || a.exchange === 'NYMEX');
    else rows = rows.filter(a => a.exchange === sc.exchange);
  }
  if (sc.volat === 'low') rows = rows.filter(a => a.atrPct < 1.2);
  else if (sc.volat === 'mid') rows = rows.filter(a => a.atrPct >= 1.2 && a.atrPct <= 2.5);
  else if (sc.volat === 'high') rows = rows.filter(a => a.atrPct > 2.5);
  if (sc.vol > 0) rows = rows.filter(a => a.volume >= sc.vol);

  const minRvol = Number(sc.minRvol) || 0;
  const rsiMax = sc.rsiMax !== undefined && sc.rsiMax !== '' ? Number(sc.rsiMax) : 100;
  const minChg = sc.minChg !== undefined && sc.minChg !== '' ? Number(sc.minChg) : -100;
  const patFilter = sc.pattern || 'all';
  if (minRvol > 0) rows = rows.filter(a => a.rvol >= minRvol);
  if (!isNaN(rsiMax) && rsiMax < 100) rows = rows.filter(a => a.rsi <= rsiMax);
  if (!isNaN(minChg) && minChg > -100) rows = rows.filter(a => a.changePct >= minChg);
  if (patFilter !== 'all') rows = rows.filter(a => a.pattern && a.pattern.bias === patFilter);

  rows.sort((a, b) => {
    const va = a[sort.key];
    const vb = b[sort.key];
    if (typeof va === 'string') {
      return sort.dir === 'asc' ? va.localeCompare(vb) : vb.localeCompare(va);
    }
    return sort.dir === 'asc' ? va - vb : vb - va;
  });
  return rows;
}

function renderSavedScreenerPresets() {
  const bar = document.getElementById('sc-saved-presets-bar');
  if (!bar) return;
  const list = AppState.prefs.customScreeners || [];
  if (!list.length) {
    bar.style.display = 'none';
    bar.innerHTML = '';
    return;
  }
  bar.style.display = 'flex';
  bar.innerHTML = '<span class="muted-tag" style="font-weight:700;">Kayıtlı Taramalar:</span>' + list.map(p => `
    <span class="tv3-preset-pill-wrap">
      <button type="button" class="tv3-preset-apply" data-sc-custom-apply="${p.id}">${escapeHtml(p.name)}</button>
      <button type="button" class="tv3-preset-del" data-sc-custom-del="${p.id}" title="Şablonu Sil">✕</button>
    </span>
  `).join('');

  bar.querySelectorAll('[data-sc-custom-apply]').forEach(btn => {
    btn.addEventListener('click', () => applySavedScreenerPreset(btn.getAttribute('data-sc-custom-apply')));
  });
  bar.querySelectorAll('[data-sc-custom-del]').forEach(btn => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-sc-custom-del');
      AppState.prefs.customScreeners = (AppState.prefs.customScreeners || []).filter(x => x.id !== id);
      savePrefs();
      renderSavedScreenerPresets();
      showToast('Kayıtlı tarama şablonu silindi.', 'info');
    });
  });
}

function applySavedScreenerPreset(id) {
  const found = (AppState.prefs.customScreeners || []).find(p => p.id === id);
  if (!found) return;
  AppState.screener = { ...AppState.screener, ...found.screener, preset: 'custom' };
  AppState.marketsCat = found.marketsCat || 'all';
  const setV = (elId, val) => { const el = document.getElementById(elId); if (el) el.value = val; };
  setV('screener-perf', AppState.screener.perf || 'all');
  setV('screener-signal', AppState.screener.signal || 'all');
  setV('screener-rsi', AppState.screener.rsi || 'all');
  setV('screener-exchange', AppState.screener.exchange || 'all');
  setV('screener-volat', AppState.screener.volat || 'all');
  setV('screener-vol', String(AppState.screener.vol || 0));
  setV('sc-cond-min-rvol', AppState.screener.minRvol || '');
  setV('sc-cond-rsi-max', AppState.screener.rsiMax < 100 ? AppState.screener.rsiMax : '');
  setV('sc-cond-min-chg', AppState.screener.minChg > -100 ? AppState.screener.minChg : '');
  setV('sc-cond-pattern', AppState.screener.pattern || 'all');
  document.querySelectorAll('#markets-tabs .seg-tab').forEach(t => {
    t.classList.toggle('active', t.getAttribute('data-mkt-cat') === (AppState.marketsCat || 'all'));
  });
  renderMarketsTable();
  showToast(`"${found.name}" tarama şablonu uygulandı.`, 'success');
}

function saveCustomScreenerPreset() {
  const inp = document.getElementById('sc-save-preset-name');
  const name = (inp?.value || '').trim();
  if (!name) {
    showToast('Lütfen özel tarama şablonu için bir ad girin.', 'error');
    return;
  }
  const list = AppState.prefs.customScreeners || [];
  list.unshift({
    id: 'sc-' + Date.now(),
    name: name.slice(0, 32),
    marketsCat: AppState.marketsCat || 'all',
    screener: { ...AppState.screener }
  });
  AppState.prefs.customScreeners = list.slice(0, 12);
  savePrefs();
  if (inp) inp.value = '';
  renderSavedScreenerPresets();
  showToast(`"${name}" özel tarama şablonu kaydedildi.`, 'success');
}

function batchAddFilteredToWatchlist() {
  const rows = getFilteredMarketRows();
  if (!rows.length) {
    showToast('İzleme listesine eklenecek filtrelenmiş sembol bulunamadı.', 'info');
    return;
  }
  let added = 0;
  rows.forEach(r => {
    if (!AppState.watchlist.includes(r.symbol)) {
      AppState.watchlist.push(r.symbol);
      added++;
    }
  });
  saveJSON(STORAGE_KEYS.WATCHLIST, AppState.watchlist);
  AccountManager.syncActiveFromBroker(true);
  renderMarketsTable();
  if (AppState.route === 'chart') AppActions.ChartTerminal.renderWatchlist();
  showToast(added > 0 ? `${added} yeni sembol izleme listesine eklendi.` : 'Filtrelenen tüm semboller zaten izleme listenizde.', 'success');
}

let _scPeekChart = null;

function closeScreenerQuickPeek() {
  AppState.screenerPeekSym = null;
  if (_scPeekChart) {
    try { _scPeekChart.remove(); } catch {}
    _scPeekChart = null;
  }
  const box = document.getElementById('screener-quick-peek');
  if (box) {
    box.classList.remove('open');
    box.innerHTML = '';
  }
}

function openScreenerQuickPeek(symbol) {
  const asset = DataLayer.findAsset(symbol);
  const box = document.getElementById('screener-quick-peek');
  if (!asset || !box) return;
  AppState.screenerPeekSym = asset.symbol;
  if (_scPeekChart) {
    try { _scPeekChart.remove(); } catch {}
    _scPeekChart = null;
  }
  const m = DataLayer.computeAssetMetrics(asset);
  const bars = DataLayer.generateSampleBars(asset, '1h', 90);
  const q = computeQuantAssetStats(bars);
  const pv = q.pivots;
  const cls = asset.changePct >= 0 ? 'positive' : 'negative';

  const starred = AppState.watchlist.includes(asset.symbol);
  const lo24 = asset.low || asset.price * 0.985;
  const hi24 = asset.high || asset.price * 1.015;
  const pos24 = Math.max(4, Math.min(96, Math.round(((asset.price - lo24) / Math.max(1e-9, hi24 - lo24)) * 100)));

  box.classList.add('open');
  box.innerHTML = `
    <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:10px;">
      <div style="display:flex;align-items:baseline;gap:10px;flex-wrap:wrap;">
        <strong class="mono" style="font-size:16px;">${asset.symbol}</strong>
        <span style="font-size:13px;color:var(--text-secondary);">${escapeHtml(asset.name)} · ${asset.exchange}</span>
        <span class="mono" style="font-size:15px;font-weight:700;">${formatPrice(asset.price, asset.decimals)}</span>
        <span class="mono ${cls}" style="font-weight:700;">${formatPct(asset.changePct)}</span>
      </div>
      <div style="display:flex;align-items:center;gap:8px;">
        <button type="button" class="btn btn-secondary" style="padding:5px 10px;font-size:12px;" id="sc-peek-wl-toggle">${starred ? '★ İzlemede' : '☆ İzlemeye Al'}</button>
        <button type="button" class="btn btn-primary" style="padding:5px 12px;font-size:12px;" id="sc-peek-open-chart">Tam Grafikte Aç</button>
        <button type="button" class="btn btn-secondary" style="padding:5px 12px;font-size:12px;" id="sc-peek-open-replay">Bar Replay'de Aç</button>
        <button type="button" class="icon-btn" style="width:28px;height:28px;" id="sc-peek-close" title="Önizlemeyi Kapat">✕</button>
      </div>
    </div>
    <div class="v4-sc-peek-grid">
      <div id="sc-peek-lw" class="v4-sc-peek-chart"></div>
      <div class="v4-sc-peek-stats">
        <div class="v4-quant-card"><span class="stat-label">RSI (14) &amp; Sinyal</span><div class="mono" style="font-weight:700;margin-top:2px;">${m.rsi.toFixed(1)} · ${m.signal.label}</div></div>
        <div class="v4-quant-card"><span class="stat-label">RVOL &amp; Derece</span><div class="mono" style="font-weight:700;margin-top:2px;">${m.rvol.toFixed(2)}x · ${m.ratingScore}/100</div></div>
        <div class="v4-quant-card"><span class="stat-label">ATR(14) Volatilite</span><div class="mono" style="font-weight:700;margin-top:2px;">${formatPrice(q.atr14, asset.decimals)} (%${q.atrPct})</div></div>
        <div class="v4-quant-card"><span class="stat-label">Z-Skoru &amp; 24s Konum</span><div class="mono" style="font-weight:700;margin-top:2px;">${q.zScore >= 0 ? '+' : ''}${q.zScore}σ · %${pos24}</div><div class="hero-range-bar" style="margin-top:4px;"><div class="hero-range-fill" style="width:${pos24}%;"></div></div></div>
        <div class="v4-quant-card"><span class="stat-label">Pivot PP / R1 / S1</span><div class="mono" style="font-size:11px;font-weight:600;margin-top:2px;">${pv ? `${formatPrice(pv.pp, asset.decimals)} / ${formatPrice(pv.r1, asset.decimals)} / ${formatPrice(pv.s1, asset.decimals)}` : '--'}</div></div>
        <div class="v4-quant-card"><span class="stat-label">Mum Bias (%Boğa)</span><div class="mono" style="font-weight:700;margin-top:2px;">%${q.bullPct} (${q.bullBars}↑ / ${q.bearBars}↓)</div></div>
      </div>
    </div>
  `;

  document.getElementById('sc-peek-close')?.addEventListener('click', closeScreenerQuickPeek);
  document.getElementById('sc-peek-wl-toggle')?.addEventListener('click', () => {
    toggleWatchlistSymbol(asset.symbol);
    const btn = document.getElementById('sc-peek-wl-toggle');
    if (btn) btn.textContent = AppState.watchlist.includes(asset.symbol) ? '★ İzlemede' : '☆ İzlemeye Al';
  });
  document.getElementById('sc-peek-open-chart')?.addEventListener('click', () => AppActions.openSymbolInChart?.(asset.symbol));
  document.getElementById('sc-peek-open-replay')?.addEventListener('click', () => {
    AppActions.openSymbolInChart?.(asset.symbol);
    setTimeout(() => AppActions.ChartTerminal.rewind60(), 220);
  });

  requestAnimationFrame(() => {
    const container = document.getElementById('sc-peek-lw');
    if (!container || typeof LightweightCharts === 'undefined') return;
    const dark = AppState.theme === 'dark';
    _scPeekChart = LightweightCharts.createChart(container, {
      width: container.clientWidth || 520,
      height: 210,
      layout: {
        background: { color: dark ? '#131722' : '#ffffff' },
        textColor: dark ? '#94a3b8' : '#475569',
        fontFamily: "'JetBrains Mono', monospace",
        fontSize: 10
      },
      grid: {
        vertLines: { color: dark ? 'rgba(148,163,184,0.06)' : 'rgba(15,23,42,0.06)' },
        horzLines: { color: dark ? 'rgba(148,163,184,0.06)' : 'rgba(15,23,42,0.06)' }
      },
      rightPriceScale: { borderColor: dark ? '#1e293b' : '#cbd5e1' },
      timeScale: { borderColor: dark ? '#1e293b' : '#cbd5e1', timeVisible: true }
    });
    const cs = _scPeekChart.addCandlestickSeries({
      upColor: '#089981', downColor: '#f23645',
      borderUpColor: '#089981', borderDownColor: '#f23645',
      wickUpColor: '#089981', wickDownColor: '#f23645'
    });
    cs.setData(bars);
    _scPeekChart.timeScale().fitContent();
  });
}

function renderScreenerKPIStrip(rows) {
  const strip = document.getElementById('screener-kpi-strip');
  if (!strip) return;
  const stats = computeMarketBreadthStats(rows, a => DataLayer.computeAssetMetrics(a));
  const topBull = [...rows].sort((a, b) => b.ratingScore - a.ratingScore)[0];
  strip.innerHTML = `
    <div class="v4-sc-kpi">
      <span class="stat-label">Filtrelenen Enstrüman</span>
      <strong class="mono" style="font-size:15px;">${stats.total}</strong>
      <span class="muted-tag mono">${stats.advancers}↑ Yükselen · ${stats.decliners}↓ Düşen</span>
    </div>
    <div class="v4-sc-kpi">
      <span class="stat-label">Piyasa Genişliği</span>
      <strong class="mono" style="font-size:15px;color:${stats.breadthPct >= 50 ? 'var(--up)' : 'var(--down)'};">%${stats.breadthPct}</strong>
      <span class="muted-tag mono">Ort. Skor: ${stats.avgRating}/100</span>
    </div>
    <div class="v4-sc-kpi">
      <span class="stat-label">Ortalama RSI (14)</span>
      <strong class="mono" style="font-size:15px;">${stats.avgRsi}</strong>
      <span class="muted-tag mono">${stats.avgRsi > 65 ? 'Aşırı Alım Eğilimi' : stats.avgRsi < 35 ? 'Aşırı Satım Eğilimi' : 'Dengeli Momentum'}</span>
    </div>
    <div class="v4-sc-kpi">
      <span class="stat-label">Yüksek RVOL (1.5x+)</span>
      <strong class="mono" style="font-size:15px;color:var(--amber);">${stats.hotRvolCount}</strong>
      <span class="muted-tag mono">${stats.strongBull} Güçlü Al · ${stats.strongBear} Güçlü Sat</span>
    </div>
    <button type="button" class="v4-sc-kpi clickable" id="sc-kpi-top-bull" ${topBull ? `data-peek="${topBull.symbol}"` : ''}>
      <span class="stat-label">En Güçlü Teknik Skor</span>
      <strong class="mono" style="font-size:15px;color:var(--accent);">${topBull ? `${topBull.symbol} (${topBull.ratingScore})` : '--'}</strong>
      <span class="muted-tag">${topBull ? 'Hızlı Önizle →' : 'Veri yok'}</span>
    </button>
  `;
  document.getElementById('sc-kpi-top-bull')?.addEventListener('click', e => {
    const sym = e.currentTarget.getAttribute('data-peek');
    if (sym) openScreenerQuickPeek(sym);
  });
}

function renderMarketsTable() {
  renderSavedScreenerPresets();
  const cat = AppState.marketsCat || 'all';
  const sort = AppState.marketsSort;
  const view = AppState.screenerView || 'overview';
  const cols = { ema20: true, bbw: true, atr: true, signal: true, ...(AppState.prefs.screenerCols || {}) };
  document.querySelectorAll('#markets-cols-menu [data-sc-col]').forEach(chk => {
    const k = chk.getAttribute('data-sc-col');
    chk.checked = cols[k] !== false;
  });
  const srcLabel = document.getElementById('markets-source-label');
  srcLabel.textContent = cat === 'all'
    ? (DataLayer.binanceReachable ? 'Binance canlı + örnek veri' : 'örnek veri')
    : ((cat === 'crypto' && DataLayer.binanceReachable) ? 'Binance canlı veri' : 'örnek veri');

  const rows = getFilteredMarketRows();
  renderScreenerKPIStrip(rows);

  const viewMeta = document.getElementById('screener-view-meta');
  if (viewMeta) {
    const viewLabels = { overview: 'Genel Bakış', perf: 'Performans & Volatilite', osc: 'Osilatör & Sinyal Matrisi', cards: 'Kart / Isı Izgarası', treemap: 'Isı Haritası' };
    viewMeta.textContent = `${viewLabels[view] || 'Genel Bakış'} · ${rows.length} sonuç`;
  }

  document.querySelectorAll('#screener-view-tabs [data-sc-view]').forEach(t => {
    t.classList.toggle('active', t.getAttribute('data-sc-view') === view);
  });

  const thead = document.getElementById('markets-thead');
  const tableEl = thead?.closest('table');
  const cardsGrid = document.getElementById('markets-cards-grid');
  const treemapEl = document.getElementById('markets-treemap');
  const tbody = document.getElementById('markets-tbody');
  const empty = document.getElementById('markets-empty');

  if (rows.length === 0) {
    if (tableEl) tableEl.style.display = 'none';
    if (cardsGrid) { cardsGrid.style.display = 'none'; cardsGrid.innerHTML = ''; }
    if (treemapEl) { treemapEl.style.display = 'none'; treemapEl.innerHTML = ''; }
    tbody.innerHTML = '';
    empty.style.display = 'flex';
    return;
  }
  empty.style.display = 'none';

  if (view === 'treemap') {
    if (tableEl) tableEl.style.display = 'none';
    if (cardsGrid) cardsGrid.style.display = 'none';
    if (treemapEl) {
      treemapEl.style.display = 'block';
      const catNames = {
        crypto: 'Kripto Paralar',
        stocks: 'Hisse Senetleri',
        indices: 'Küresel Endeksler',
        forex: 'Forex & Pariteler',
        commodities: 'Emtia & Enerji',
        futures: 'Vadeli İşlemler',
        bonds: 'Tahviller',
        etf: 'ETF'
      };
      const groups = {};
      rows.forEach(r => {
        const c = r.category || 'other';
        if (!groups[c]) groups[c] = [];
        groups[c].push(r);
      });
      const W = 520;
      const H = 250;
      treemapEl.innerHTML = `
        <div class="mkt-treemap-wrap">
          ${Object.entries(groups).map(([cKey, items]) => {
            const weighted = items.map((a, idx) => ({
              ...a,
              weight: Math.max(100, Math.sqrt(Math.max(1000, a.volume || 1000)) * (idx === 0 ? 1.25 : 1))
            }));
            const rects = computeSquarifiedTreemap(weighted, 0, 0, W, H);
            return `
              <div class="mkt-treemap-group">
                <div class="mkt-treemap-hdr">
                  <span>${escapeHtml(catNames[cKey] || cKey.toUpperCase())}</span>
                  <span class="mono muted-tag">${items.length} varlık</span>
                </div>
                <div class="mkt-treemap-canvas">
                  ${rects.map(r => {
                    const a = r.item;
                    const chg = Number(a.changePct || 0);
                    const intensity = Math.min(0.88, 0.34 + Math.abs(chg) * 0.11);
                    const bg = chg >= 0
                      ? `linear-gradient(145deg, rgba(16, 185, 129, ${intensity.toFixed(2)}), rgba(6, 182, 212, ${(intensity * 0.72).toFixed(2)}))`
                      : `linear-gradient(145deg, rgba(244, 63, 94, ${intensity.toFixed(2)}), rgba(245, 158, 11, ${(intensity * 0.65).toFixed(2)}))`;
                    const showPx = r.w >= 95 && r.h >= 62;
                    return `
                      <button type="button" class="tv3-treemap-node" data-tm-sym="${escapeHtml(a.symbol)}"
                        style="left:${(r.x / W * 100).toFixed(3)}%;top:${(r.y / H * 100).toFixed(3)}%;width:${(r.w / W * 100).toFixed(3)}%;height:${(r.h / H * 100).toFixed(3)}%;background:${bg};"
                        title="${escapeHtml(a.name)} · Fiyat: ${formatPrice(a.price, a.decimals)} · Hacim: ${formatCompact(a.volume)}">
                        <div>
                          <div class="tv3-treemap-sym">${escapeHtml(a.symbol)}</div>
                          ${showPx ? `<div class="tv3-treemap-px">${formatPrice(a.price, a.decimals)}</div>` : ''}
                        </div>
                        <div class="tv3-treemap-chg">${formatPct(chg)}</div>
                      </button>
                    `;
                  }).join('')}
                </div>
              </div>
            `;
          }).join('')}
        </div>
      `;
      treemapEl.querySelectorAll('[data-tm-sym]').forEach(btn => {
        btn.addEventListener('click', () => AppActions.openSymbolInChart?.(btn.getAttribute('data-tm-sym')));
      });
    }
    return;
  }

  if (treemapEl) treemapEl.style.display = 'none';

  if (view === 'cards') {
    if (tableEl) tableEl.style.display = 'none';
    if (cardsGrid) {
      cardsGrid.style.display = 'grid';
      cardsGrid.innerHTML = rows.map(a => {
        const cls = a.changePct >= 0 ? 'positive' : 'negative';
        const starred = AppState.watchlist.includes(a.symbol);
        return `
          <div class="v4-sc-card" data-card-sym="${a.symbol}">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
              <div>
                <strong class="mono" style="font-size:14px;">${a.symbol}</strong>
                <span class="muted-tag" style="margin-left:4px;">${a.exchange}</span>
              </div>
              <button type="button" class="wl-star-btn ${starred ? 'starred' : ''}" data-mkt-star="${a.symbol}">${starred ? '★' : '☆'}</button>
            </div>
            <div style="font-size:11.5px;color:var(--text-secondary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(a.name)}</div>
            <div>${buildSparklineSVG(a.price, a.changePct, 190, 34, true)}</div>
            <div style="display:flex;justify-content:space-between;align-items:baseline;">
              <span class="mono" style="font-weight:700;font-size:14px;">${formatPrice(a.price, a.decimals)}</span>
              <span class="mono ${cls}" style="font-weight:700;font-size:12.5px;">${formatPct(a.changePct)}</span>
            </div>
            <div style="display:flex;justify-content:space-between;align-items:center;font-size:11px;border-top:1px solid var(--border-hairline);padding-top:6px;" class="mono">
              <span>RSI ${a.rsi.toFixed(1)} · RVOL ${a.rvol.toFixed(2)}x</span>
              <span class="sig-badge ${a.sig.cls}">${a.sig.label}</span>
            </div>
            <div style="display:flex;gap:6px;">
              <button type="button" class="btn btn-secondary" style="flex:1;padding:4px 8px;font-size:11px;" data-peek-sym="${a.symbol}">Önizle</button>
              <button type="button" class="btn btn-primary" style="flex:1;padding:4px 8px;font-size:11px;" data-open-chart="${a.symbol}">Grafik</button>
            </div>
          </div>
        `;
      }).join('');
      cardsGrid.querySelectorAll('[data-mkt-star]').forEach(btn => btn.addEventListener('click', e => { e.stopPropagation(); toggleWatchlistSymbol(btn.getAttribute('data-mkt-star')); }));
      cardsGrid.querySelectorAll('[data-peek-sym]').forEach(btn => btn.addEventListener('click', e => { e.stopPropagation(); openScreenerQuickPeek(btn.getAttribute('data-peek-sym')); }));
      cardsGrid.querySelectorAll('[data-open-chart]').forEach(btn => btn.addEventListener('click', e => { e.stopPropagation(); AppActions.openSymbolInChart?.(btn.getAttribute('data-open-chart')); }));
      cardsGrid.querySelectorAll('[data-card-sym]').forEach(el => el.addEventListener('click', () => openScreenerQuickPeek(el.getAttribute('data-card-sym'))));
    }
    return;
  }

  if (cardsGrid) cardsGrid.style.display = 'none';
  if (tableEl) tableEl.style.display = 'table';

  if (thead) {
    if (view === 'perf') {
      thead.innerHTML = `
        <tr>
          <th style="width:36px;">★</th>
          <th><button type="button" class="sort-btn" data-sort="symbol">Sembol <span class="sort-ind"></span></button></th>
          <th>Borsa</th>
          <th class="num"><button type="button" class="sort-btn" data-sort="price">Son Fiyat <span class="sort-ind"></span></button></th>
          <th class="num"><button type="button" class="sort-btn" data-sort="changePct">24s Değişim <span class="sort-ind"></span></button></th>
          <th class="num">Tahm. 7G %</th>
          <th class="num">Tahm. 1A %</th>
          <th class="num"><button type="button" class="sort-btn" data-sort="atrPct">ATR % <span class="sort-ind"></span></button></th>
          <th>52H Konum</th>
          <th class="num"><button type="button" class="sort-btn" data-sort="rvol">RVOL <span class="sort-ind"></span></button></th>
          <th class="num"><button type="button" class="sort-btn" data-sort="volume">Hacim <span class="sort-ind"></span></button></th>
          <th class="num">İşlem</th>
        </tr>`;
    } else if (view === 'osc') {
      thead.innerHTML = `
        <tr>
          <th style="width:36px;">★</th>
          <th><button type="button" class="sort-btn" data-sort="symbol">Sembol <span class="sort-ind"></span></button></th>
          <th class="num"><button type="button" class="sort-btn" data-sort="price">Son Fiyat <span class="sort-ind"></span></button></th>
          <th class="num"><button type="button" class="sort-btn" data-sort="rsi">RSI (14) <span class="sort-ind"></span></button></th>
          <th class="num">Stoch %K</th>
          <th>MACD Eğilimi</th>
          <th>EMA 20/50</th>
          <th class="num"><button type="button" class="sort-btn" data-sort="ratingScore">Derece <span class="sort-ind"></span></button></th>
          <th>Teknik Sinyal</th>
          <th>MTF Trend</th>
          <th>Formasyon</th>
          <th class="num">İşlem</th>
        </tr>`;
    } else {
      thead.innerHTML = `
        <tr>
          <th style="width:36px;">★</th>
          <th><button type="button" class="sort-btn" data-sort="symbol">Sembol <span class="sort-ind"></span></button></th>
          <th><button type="button" class="sort-btn" data-sort="name">Varlık <span class="sort-ind"></span></button></th>
          <th>Borsa</th>
          <th class="num"><button type="button" class="sort-btn" data-sort="price">Son Fiyat <span class="sort-ind"></span></button></th>
          <th class="num"><button type="button" class="sort-btn" data-sort="changePct">24s Değişim <span class="sort-ind"></span></button></th>
          <th class="num"><button type="button" class="sort-btn" data-sort="rsi">RSI (14) <span class="sort-ind"></span></button></th>
          ${cols.ema20 ? '<th class="num">EMA20 %</th>' : ''}
          ${cols.bbw ? '<th class="num">BBW %</th>' : ''}
          ${cols.atr ? '<th class="num"><button type="button" class="sort-btn" data-sort="atrPct">ATR % <span class="sort-ind"></span></button></th>' : ''}
          <th class="num"><button type="button" class="sort-btn" data-sort="rvol">RVOL <span class="sort-ind"></span></button></th>
          <th class="num"><button type="button" class="sort-btn" data-sort="ratingScore">Derece <span class="sort-ind"></span></button></th>
          ${cols.signal ? '<th>Teknik Sinyal</th>' : ''}
          <th>MTF Trend</th>
          <th>Formasyon</th>
          <th>Mini Grafik</th>
          <th class="num"><button type="button" class="sort-btn" data-sort="volume">Hacim <span class="sort-ind"></span></button></th>
          <th class="num">İşlem</th>
        </tr>`;
    }
    thead.querySelectorAll('.sort-btn').forEach(btn => {
      const key = btn.getAttribute('data-sort');
      const ind = btn.querySelector('.sort-ind');
      btn.classList.toggle('active', key === sort.key);
      if (ind) ind.textContent = key === sort.key ? (sort.dir === 'asc' ? '▲' : '▼') : '';
      btn.addEventListener('click', () => {
        if (AppState.marketsSort.key === key) AppState.marketsSort.dir = AppState.marketsSort.dir === 'asc' ? 'desc' : 'asc';
        else AppState.marketsSort = { key, dir: 'desc' };
        renderMarketsTable();
      });
    });
  }

  tbody.innerHTML = rows.map(a => {
    const cls = a.changePct >= 0 ? 'positive' : 'negative';
    const rsiCls = a.rsi < 30 ? 'rsi-low' : a.rsi > 70 ? 'rsi-high' : 'rsi-mid';
    const rvolCls = a.rvol >= 1.5 ? 'hot' : a.rvol >= 1.15 ? 'warm' : '';
    const scoreCls = a.ratingScore >= 65 ? 'bull' : a.ratingScore <= 40 ? 'bear' : 'mid';
    const starred = AppState.watchlist.includes(a.symbol);
    const mtfHtml = (a.mtfDirs || []).map(d => {
      const arrow = d.dir === 'up' ? '▲' : d.dir === 'down' ? '▼' : '•';
      return `<span class="tv2-sc-mtf-dot ${d.dir}" title="${d.tf}">${d.tf.replace('sa', 's')}${arrow}</span>`;
    }).join('');
    const pat = a.pattern || { label: '—', bias: 'flat' };
    const patCls = pat.bias === 'bull' ? 'bull' : pat.bias === 'bear' ? 'bear' : '';
    const actionHtml = `
      <div style="display:inline-flex;gap:3px;">
        <button type="button" class="btn btn-secondary" style="padding:3px 6px;font-size:11px;" data-peek-sym="${a.symbol}" title="Grafik ve Quant özetini burada aç">Önizle</button>
        <button type="button" class="btn btn-secondary" style="padding:3px 7px;font-size:11px;" data-open-chart="${a.symbol}">Grafik</button>
      </div>`;

    if (view === 'perf') {
      const w7 = a.changePct * 2.1 + (a.ratingScore - 50) * 0.08;
      const m1 = a.changePct * 4.4 + (a.ratingScore - 50) * 0.16;
      const pos52 = Math.max(6, Math.min(94, 50 + a.changePct * 6 + (a.ratingScore - 50) * 0.5));
      return `
        <tr data-row-sym="${a.symbol}">
          <td><button type="button" class="wl-star-btn ${starred ? 'starred' : ''}" data-mkt-star="${a.symbol}">${starred ? '★' : '☆'}</button></td>
          <td><span class="mono" style="font-weight:700;">${a.symbol}</span></td>
          <td style="color:var(--text-secondary);">${a.exchange}</td>
          <td class="num mono" style="font-weight:600;">${formatPrice(a.price, a.decimals)}</td>
          <td class="num mono ${cls}" style="font-weight:600;">${formatPct(a.changePct)}</td>
          <td class="num mono ${w7 >= 0 ? 'positive' : 'negative'}">${formatPct(w7)}</td>
          <td class="num mono ${m1 >= 0 ? 'positive' : 'negative'}">${formatPct(m1)}</td>
          <td class="num mono">%${a.atrPct.toFixed(2)}</td>
          <td><span class="v4-range-bar" title="52 Hafta Konumu %${pos52.toFixed(0)}"><span class="v4-range-dot" style="left:${pos52.toFixed(0)}%;"></span></span> <span class="muted-tag mono">%${pos52.toFixed(0)}</span></td>
          <td class="num"><span class="tv3-rvol-badge ${rvolCls}">${a.rvol.toFixed(2)}x</span></td>
          <td class="num mono">${formatCompact(a.volume)}</td>
          <td class="num">${actionHtml}</td>
        </tr>`;
    }

    if (view === 'osc') {
      const stochK = Math.max(5, Math.min(95, a.rsi * 0.85 + a.changePct * 2.2));
      const macdBull = a.ratingScore >= 52;
      const emaAlign = a.ratingScore >= 62 ? 'Üstünde (Boğa)' : a.ratingScore <= 42 ? 'Altında (Ayı)' : 'Karışık';
      return `
        <tr data-row-sym="${a.symbol}">
          <td><button type="button" class="wl-star-btn ${starred ? 'starred' : ''}" data-mkt-star="${a.symbol}">${starred ? '★' : '☆'}</button></td>
          <td><span class="mono" style="font-weight:700;">${a.symbol}</span></td>
          <td class="num mono" style="font-weight:600;">${formatPrice(a.price, a.decimals)}</td>
          <td class="num"><span class="rsi-pill ${rsiCls}">${a.rsi.toFixed(1)}</span></td>
          <td class="num mono">${stochK.toFixed(1)}</td>
          <td class="${macdBull ? 'positive' : 'negative'}" style="font-weight:600;font-size:12px;">${macdBull ? 'Pozitif Kesişim' : 'Negatif Baskı'}</td>
          <td class="muted-tag">${emaAlign}</td>
          <td class="num"><span class="tv3-rating-score ${scoreCls}">${a.ratingScore}</span></td>
          <td><span class="sig-badge ${a.sig.cls}">${a.sig.label}</span></td>
          <td><div class="tv2-sc-mtf-wrap">${mtfHtml}</div></td>
          <td><span class="tv2-pat-pill ${patCls}">${escapeHtml(pat.label)}</span></td>
          <td class="num">${actionHtml}</td>
        </tr>`;
    }

    const emaCls = a.ema20DiffPct >= 0 ? 'positive' : 'negative';
    return `
      <tr data-row-sym="${a.symbol}">
        <td>
          <button type="button" class="wl-star-btn ${starred ? 'starred' : ''}" data-mkt-star="${a.symbol}" title="${starred ? 'İzleme listesinden çıkar' : 'İzleme listesine ekle'}">${starred ? '★' : '☆'}</button>
        </td>
        <td>
          <span class="mono" style="font-weight:700;">${a.symbol}</span>
        </td>
        <td class="sc-name-cell" title="${escapeHtml(a.name)}">${escapeHtml(a.name)}</td>
        <td style="color:var(--text-secondary);">${a.exchange}</td>
        <td class="num mono" style="font-weight:600;">${formatPrice(a.price, a.decimals)}</td>
        <td class="num mono ${cls}" style="font-weight:600;">${formatPct(a.changePct)}</td>
        <td class="num"><span class="rsi-pill ${rsiCls}">${a.rsi.toFixed(1)}</span></td>
        ${cols.ema20 ? `<td class="num mono ${emaCls}">${formatPct(a.ema20DiffPct)}</td>` : ''}
        ${cols.bbw ? `<td class="num mono">%${a.bbwPct.toFixed(2)}</td>` : ''}
        ${cols.atr ? `<td class="num mono">%${a.atrPct.toFixed(2)}</td>` : ''}
        <td class="num"><span class="tv3-rvol-badge ${rvolCls}">${a.rvol.toFixed(2)}x</span></td>
        <td class="num"><span class="tv3-rating-score ${scoreCls}">${a.ratingScore}</span></td>
        ${cols.signal ? `<td><span class="sig-badge ${a.sig.cls}">${a.sig.label}</span></td>` : ''}
        <td><div class="tv2-sc-mtf-wrap">${mtfHtml}</div></td>
        <td><span class="tv2-pat-pill ${patCls}">${escapeHtml(pat.label)}</span></td>
        <td>${buildSparklineSVG(a.price, a.changePct, 74, 24, true)}</td>
        <td class="num mono">${formatCompact(a.volume)}</td>
        <td class="num">${actionHtml}</td>
      </tr>
    `;
  }).join('');

  tbody.querySelectorAll('[data-mkt-star]').forEach(btn => {
    btn.addEventListener('click', e => {
      e.stopPropagation();
      toggleWatchlistSymbol(btn.getAttribute('data-mkt-star'));
    });
  });
  tbody.querySelectorAll('[data-peek-sym]').forEach(btn => {
    btn.addEventListener('click', e => {
      e.stopPropagation();
      openScreenerQuickPeek(btn.getAttribute('data-peek-sym'));
    });
  });
  tbody.querySelectorAll('[data-open-chart]').forEach(btn => {
    btn.addEventListener('click', e => {
      e.stopPropagation();
      AppActions.openSymbolInChart?.(btn.getAttribute('data-open-chart'));
    });
  });
  tbody.querySelectorAll('tr[data-row-sym]').forEach(tr => {
    tr.addEventListener('click', () => AppActions.openSymbolInChart?.(tr.getAttribute('data-row-sym')));
  });
}


function renderExchangesMacroPanel() {
  const panel = document.getElementById('exchanges-macro-panel');
  if (!panel) return;
  const tab = AppState.exchangesMacroTab || 'overview';
  const metric = AppState.exchangesMacroMetric || 'rate';
  const selCountryId = AppState.exchangesYieldCountry || 'USA';
  const metricLabels = {
    rate: 'Merkez Bankası Faizi',
    cpi: 'Yıllık Enflasyon (TÜFE)',
    gdp: 'GSYH Büyümesi',
    bond10y: '10 Yıllık Tahvil Getirisi'
  };
  const now = new Date();
  const utcFrac = (now.getUTCHours() + now.getUTCMinutes() / 60) / 24 * 100;
  const utcStr = `${String(now.getUTCHours()).padStart(2, '0')}:${String(now.getUTCMinutes()).padStart(2, '0')} UTC`;

  const selCountry = MACRO_COUNTRIES_DATA.find(c => c.id === selCountryId) || MACRO_COUNTRIES_DATA[0];
  const yc = computeYieldCurveRates(selCountry);
  const yRates = yc.points.map(p => p.rate);
  const minR = Math.min(...yRates) - 0.35;
  const maxR = Math.max(...yRates) + 0.35;
  const rSpan = Math.max(0.5, maxR - minR);
  const yCoords = yc.points.map((pt, i) => ({
    ...pt,
    x: 34 + (i / (yc.points.length - 1)) * 340,
    y: 132 - ((pt.rate - minR) / rSpan) * 102
  }));
  const yPath = catmullRomPath(yCoords);
  const yArea = `${yPath} L ${yCoords[yCoords.length - 1].x.toFixed(1)},142 L ${yCoords[0].x.toFixed(1)},142 Z`;

  panel.innerHTML = `
    <div class="v4-ex-tabs-head">
      <div id="ex-panel-mode-tabs" class="seg-tabs" role="tablist">
        <button type="button" class="seg-tab ${tab === 'overview' ? 'active' : ''}" data-ex-panel="overview">Küresel Makro Harita &amp; Seanslar</button>
        <button type="button" class="seg-tab ${tab === 'yield' ? 'active' : ''}" data-ex-panel="yield">Tahvil Getiri Eğrisi &amp; Spread</button>
      </div>
      <span class="muted-tag mono">UTC: ${utcStr} · Canlı / Örnek Makro Katman</span>
    </div>

    ${tab === 'yield' ? `
      <div class="v4-yield-split">
        <div class="v4-yield-box">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
            <div>
              <strong style="font-size:14px;">${yc.countryName} Tahvil Getiri Eğrisi (3A – 30Y)</strong>
              <div class="muted-tag mono">2Y–10Y Spread: <strong style="color:${yc.inverted ? 'var(--down)' : 'var(--up)'};">${yc.spread10y2y >= 0 ? '+' : ''}${yc.spread10y2y.toFixed(2)}% (${Math.round(yc.spread10y2y * 100)} bps)</strong> · 3A–10Y: <strong style="color:${(yc.points[3].rate - yc.points[0].rate) < 0 ? 'var(--down)' : 'var(--up)'};">${Math.round((yc.points[3].rate - yc.points[0].rate) * 100)} bps</strong> · ${yc.inverted ? 'Ters Eğri (Resesyon Sinyali)' : 'Normal Eğim'}</div>
            </div>
            <div class="seg-tabs" id="ex-yield-country-tabs">
              ${MACRO_COUNTRIES_DATA.map(c => `<button type="button" class="seg-tab ${c.id === selCountry.id ? 'active' : ''}" data-yc-country="${c.id}" style="padding:4px 8px;font-size:11px;">${c.flag}</button>`).join('')}
            </div>
          </div>
          <svg viewBox="0 0 400 164" style="width:100%;height:175px;" aria-label="Ülke Tahvil Getiri Eğrisi">
            <defs>
              <linearGradient id="ex-yc-grad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stop-color="${yc.inverted ? '#f23645' : '#2962ff'}" stop-opacity="0.30" />
                <stop offset="100%" stop-color="${yc.inverted ? '#f23645' : '#2962ff'}" stop-opacity="0.01" />
              </linearGradient>
            </defs>
            <line x1="30" y1="30" x2="380" y2="30" stroke="var(--border-hairline)" stroke-dasharray="3 3" />
            <line x1="30" y1="86" x2="380" y2="86" stroke="var(--border-hairline)" stroke-dasharray="3 3" />
            <line x1="30" y1="142" x2="380" y2="142" stroke="var(--border-hairline)" />
            <text x="4" y="34" fill="var(--text-muted)" font-size="9" font-family="JetBrains Mono">${maxR.toFixed(1)}%</text>
            <text x="4" y="90" fill="var(--text-muted)" font-size="9" font-family="JetBrains Mono">${((maxR + minR) / 2).toFixed(1)}%</text>
            <text x="4" y="144" fill="var(--text-muted)" font-size="9" font-family="JetBrains Mono">${minR.toFixed(1)}%</text>
            <path d="${yArea}" fill="url(#ex-yc-grad)" />
            <path d="${yPath}" fill="none" stroke="${yc.inverted ? '#f23645' : '#2962ff'}" stroke-width="2.4" stroke-linecap="round" />
            ${yCoords.map(pt => `
              <circle cx="${pt.x.toFixed(1)}" cy="${pt.y.toFixed(1)}" r="4" fill="${yc.inverted ? '#f23645' : '#2962ff'}" stroke="#ffffff" stroke-width="1.2" />
              <text x="${pt.x.toFixed(1)}" y="${(pt.y - 9).toFixed(1)}" text-anchor="middle" fill="var(--text-primary)" font-size="9.5" font-weight="700" font-family="JetBrains Mono">%${pt.rate.toFixed(2)}</text>
              <text x="${pt.x.toFixed(1)}" y="158" text-anchor="middle" fill="var(--text-muted)" font-size="9.5" font-family="JetBrains Mono">${pt.tenor}</text>
            `).join('')}
          </svg>
        </div>
        <div class="v4-yield-box">
          <strong style="font-size:13.5px;">Merkez Bankası &amp; Reel Faiz Kıyaslaması</strong>
          <table class="tv3-attr-table">
            <thead>
              <tr><th>Ülke</th><th class="num">Politika</th><th class="num">TÜFE</th><th class="num">Reel Faiz</th><th class="num">2Y–10Y</th></tr>
            </thead>
            <tbody>
              ${MACRO_COUNTRIES_DATA.map(c => {
                const rowYc = computeYieldCurveRates(c);
                return `
                  <tr style="cursor:pointer;${c.id === selCountry.id ? 'background:var(--accent-soft);' : ''}" data-yc-country="${c.id}">
                    <td><strong>${c.name}</strong></td>
                    <td class="num mono">%${rowYc.policyRate.toFixed(2)}</td>
                    <td class="num mono">%${rowYc.cpiRate.toFixed(1)}</td>
                    <td class="num mono ${rowYc.realRate >= 0 ? 'positive' : 'negative'}">${rowYc.realRate >= 0 ? '+' : ''}${rowYc.realRate.toFixed(2)}%</td>
                    <td class="num mono ${rowYc.inverted ? 'negative' : 'positive'}">${rowYc.spread10y2y >= 0 ? '+' : ''}${rowYc.spread10y2y.toFixed(2)}%</td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
      </div>
    ` : `
      <div class="ex-timeline-wrap">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;">
          <div>
            <h2 style="font-size:15px;font-weight:700;">24 Saat Küresel Seans Zaman Çizelgesi</h2>
            <div class="muted-tag">UTC Saat Dilimi · Şu an <strong class="mono" style="color:var(--text-primary);">${utcStr}</strong></div>
          </div>
          <div class="muted-tag mono" style="font-size:11px;">Asya 00–09 · BIST 07–15 · Londra 08–16:30 · New York 14:30–21 UTC</div>
        </div>
        <div class="ex-timeline-track" aria-label="24 saat borsa seansları zaman çizelgesi">
          <div class="ex-tl-band" style="left:0%;width:37.5%;background:rgba(56,189,248,0.18);color:#38bdf8;">Tokyo / Asya</div>
          <div class="ex-tl-band" style="left:29.1%;width:33.3%;background:rgba(168,85,247,0.16);color:#c084fc;">BIST</div>
          <div class="ex-tl-band" style="left:33.3%;width:35.4%;background:rgba(245,158,11,0.2);color:#fbbf24;">Londra / Avrupa</div>
          <div class="ex-tl-band" style="left:60.4%;width:27.1%;background:rgba(8,153,129,0.22);color:#34d399;">New York (NYSE)</div>
          <div class="ex-tl-now" style="left:${utcFrac.toFixed(2)}%;" title="Şu an: ${utcStr}"></div>
        </div>
        <div class="ex-tl-ticks"><span>00:00</span><span>06:00</span><span>12:00</span><span>18:00</span><span>24:00 UTC</span></div>
      </div>

      <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;">
        <div>
          <h2 style="font-size:15px;font-weight:700;">Küresel Makro Veri Haritası</h2>
          <div class="muted-tag">${metricLabels[metric]} · örnek makro veri · ülkeye tıklayıp amiral endeks grafiğini açın</div>
        </div>
        <div id="ex-macro-tabs" class="seg-tabs" role="tablist">
          <button type="button" class="seg-tab ${metric === 'rate' ? 'active' : ''}" data-macro-metric="rate">Faiz</button>
          <button type="button" class="seg-tab ${metric === 'cpi' ? 'active' : ''}" data-macro-metric="cpi">TÜFE</button>
          <button type="button" class="seg-tab ${metric === 'gdp' ? 'active' : ''}" data-macro-metric="gdp">GSYH</button>
          <button type="button" class="seg-tab ${metric === 'bond10y' ? 'active' : ''}" data-macro-metric="bond10y">10Y Tahvil</button>
        </div>
      </div>

      <div class="ex-macro-grid">
        ${MACRO_COUNTRIES_DATA.map(c => {
          const idxAsset = DataLayer.findAsset(c.sym);
          const chg = idxAsset ? formatPct(idxAsset.changePct) : '--';
          const cls = idxAsset && idxAsset.changePct >= 0 ? 'positive' : 'negative';
          const cYc = computeYieldCurveRates(c);
          return `
            <button type="button" class="ex-macro-card" data-macro-sym="${c.sym}">
              <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;">
                <strong style="font-size:13px;">${c.name}</strong>
                <span class="muted-tag mono">${c.flag}</span>
              </div>
              <div class="mono" style="font-size:20px;font-weight:800;color:var(--text-primary);">${c[metric]}</div>
              <div class="muted-tag mono" style="font-size:10.5px;">Reel Faiz: <strong class="${cYc.realRate >= 0 ? 'positive' : 'negative'}">${cYc.realRate >= 0 ? '+' : ''}${cYc.realRate.toFixed(1)}%</strong></div>
              <div style="display:flex;align-items:center;justify-content:space-between;font-size:11.5px;" class="mono">
                <span class="muted-tag">${c.sym}</span>
                <span class="${cls}" style="font-weight:700;">${chg}</span>
              </div>
            </button>
          `;
        }).join('')}
      </div>
    `}
  `;

  panel.querySelectorAll('#ex-panel-mode-tabs [data-ex-panel]').forEach(btn => {
    btn.addEventListener('click', () => {
      AppState.exchangesMacroTab = btn.getAttribute('data-ex-panel');
      renderExchangesMacroPanel();
    });
  });
  panel.querySelectorAll('[data-yc-country]').forEach(el => {
    el.addEventListener('click', () => {
      AppState.exchangesYieldCountry = el.getAttribute('data-yc-country');
      renderExchangesMacroPanel();
    });
  });
  panel.querySelectorAll('#ex-macro-tabs [data-macro-metric]').forEach(btn => {
    btn.addEventListener('click', () => {
      AppState.exchangesMacroMetric = btn.getAttribute('data-macro-metric');
      renderExchangesMacroPanel();
    });
  });
  panel.querySelectorAll('[data-macro-sym]').forEach(card => {
    card.addEventListener('click', () => AppActions.openSymbolInChart?.(card.getAttribute('data-macro-sym')));
  });
}

function renderExchangesCorrelationMatrix() {
  const box = document.getElementById('exchanges-corr-matrix');
  if (!box) return;
  const days = AppState.corrDays === 90 ? 90 : 30;
  const syms = ['BTCUSDT', 'ETHUSDT', 'SPX', 'XAUUSD', 'DXY', 'US10Y'];
  const closesMap = {};
  syms.forEach(sym => {
    const asset = DataLayer.findAsset(sym);
    const bars = DataLayer.generateSampleBars(asset, '1d', Math.max(95, days + 5));
    closesMap[sym] = bars.slice(-days).map(b => b.close);
  });
  const flow = computeMacroMoneyFlow(sym => DataLayer.findAsset(sym));
  const dotLeft = Math.max(4, Math.min(96, 50 + flow.netFlowScore / 2));
  const toneColor = flow.regimeTone === 'risk_on' ? 'var(--up)' : flow.regimeTone === 'risk_off' ? 'var(--down)' : 'var(--accent)';
  box.innerHTML = `
    <div class="ex-corr-hdr">
      <div>
        <strong style="font-size:14px;">Çoklu Varlık Korelasyon Matrisi (Pearson r · ${days} Gün)</strong>
        <span class="muted-tag" style="margin-left:8px;">Sembole tıklayarak grafikte açın</span>
      </div>
      <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
        <div class="seg-tabs" role="group" aria-label="Korelasyon Penceresi">
          <button type="button" class="seg-tab ${days === 30 ? 'active' : ''}" data-corr-days="30">30 Gün</button>
          <button type="button" class="seg-tab ${days === 90 ? 'active' : ''}" data-corr-days="90">90 Gün</button>
        </div>
        <span class="muted-tag mono">-1.00 (Ters) · +1.00 (Paralel)</span>
      </div>
    </div>
    <div style="overflow-x:auto;">
      <table class="ex-corr-table">
        <thead>
          <tr>
            <th>Varlık</th>
            ${syms.map(s => `<th><button type="button" class="ex-corr-sym-btn" data-corr-open="${s}">${s}</button></th>`).join('')}
          </tr>
        </thead>
        <tbody>
          ${syms.map(rSym => `
            <tr>
              <th><button type="button" class="ex-corr-sym-btn" data-corr-open="${rSym}">${rSym}</button></th>
              ${syms.map(cSym => {
                const r = rSym === cSym ? 1 : calcPairPearsonCorrelation(closesMap[rSym], closesMap[cSym]);
                const alpha = Math.min(0.75, Math.abs(r) * 0.65);
                const bg = rSym === cSym
                  ? 'rgba(41, 98, 255, 0.22)'
                  : (r >= 0 ? `rgba(8, 153, 129, ${alpha.toFixed(2)})` : `rgba(242, 54, 69, ${alpha.toFixed(2)})`);
                return `<td style="background:${bg};color:${Math.abs(r) > 0.35 || rSym === cSym ? '#f8fafc' : 'var(--text-primary)'};font-weight:${rSym === cSym ? '700' : '600'};">${r.toFixed(2)}</td>`;
              }).join('')}
            </tr>
          `).join('')}
        </tbody>
      </table>
    </div>
    <div class="ex-flow-strip">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
        <div>
          <strong style="font-size:13px;">Makro Para Akışı (Risk-On / Risk-Off)</strong>
          <span class="muted-tag" style="margin-left:8px;">Skor: <b class="mono" style="color:${toneColor};">${flow.netFlowScore >= 0 ? '+' : ''}${flow.netFlowScore}</b></span>
        </div>
        <span class="mono" style="font-size:12px;font-weight:700;color:${toneColor};">${escapeHtml(flow.regimeLabel)}</span>
      </div>
      <div class="ex-flow-meter-track" title="Risk-Off (-100) ↔ Risk-On (+100)">
        <div class="ex-flow-meter-dot" style="left:${dotLeft.toFixed(1)}%;"></div>
      </div>
      <div class="ex-flow-buckets">
        ${flow.buckets.map(b => `
          <div class="ex-flow-bucket">
            <span class="muted-tag">${escapeHtml(b.label)}</span>
            <span class="mono ${b.chg >= 0 ? 'positive' : 'negative'}" style="font-weight:700;">${b.chg >= 0 ? '+' : ''}%${b.chg.toFixed(2)}</span>
          </div>
        `).join('')}
      </div>
    </div>
  `;
  box.querySelectorAll('[data-corr-open]').forEach(btn => {
    btn.addEventListener('click', () => AppActions.openSymbolInChart?.(btn.getAttribute('data-corr-open')));
  });
  box.querySelectorAll('[data-corr-days]').forEach(btn => {
    btn.addEventListener('click', () => {
      AppState.corrDays = Number(btn.getAttribute('data-corr-days')) === 90 ? 90 : 30;
      renderExchangesCorrelationMatrix();
    });
  });
}

function renderExchangesPage() {
  renderExchangesMacroPanel();
  renderExchangesCorrelationMatrix();
  const grid = document.getElementById('exchanges-grid');
  const allAssets = DataLayer.getAllAssets();

  grid.innerHTML = DataLayer.EXCHANGES.map(ex => {
    const count = allAssets.filter(a => a.exchange === ex.id).length;
    const activeCls = AppState.selectedExchange === ex.id ? 'active' : '';
    const sess = getExchangeSessionStatus(ex.id);
    return `
      <button type="button" class="exchange-card ${activeCls}" data-ex-id="${ex.id}">
        <div class="exchange-card-top">
          <span class="exchange-code">${ex.name}</span>
          <span class="ex-session-pill ${sess.cls}">${sess.label}</span>
        </div>
        <div style="font-size:12.5px;color:var(--text-secondary);">${escapeHtml(ex.desc)}</div>
        <div class="muted-tag">${ex.country} · ${sess.detail} · ${count} sembol</div>
      </button>
    `;
  }).join('');

  grid.querySelectorAll('[data-ex-id]').forEach(btn => {
    btn.addEventListener('click', () => {
      AppState.selectedExchange = btn.getAttribute('data-ex-id');
      renderExchangesPage();
    });
  });

  const selectedEx = DataLayer.EXCHANGES.find(e => e.id === AppState.selectedExchange) || DataLayer.EXCHANGES[0];
  const selSess = getExchangeSessionStatus(selectedEx.id);
  document.getElementById('selected-exchange-title').textContent = selectedEx.name + ' Sembolleri';
  document.getElementById('selected-exchange-meta').textContent =
    `${selectedEx.country} · ${selSess.label} (${selSess.detail})`;

  const q = AppState.exchangeSearch.trim().toLowerCase();
  const exRows = allAssets.filter(a => a.exchange === selectedEx.id && (!q || a.symbol.toLowerCase().includes(q) || a.name.toLowerCase().includes(q)));

  const exStatsEl = document.getElementById('exchange-stats-strip');
  if (exStatsEl) {
    const exStats = computeMarketBreadthStats(exRows, a => DataLayer.computeAssetMetrics(a));
    const totalVol = exRows.reduce((s, a) => s + (Number(a.volume) || 0), 0);
    const topGain = [...exRows].sort((a, b) => b.changePct - a.changePct)[0];
    exStatsEl.innerHTML = `
      <div class="v4-sc-kpi">
        <span class="stat-label">Borsa Genişliği</span>
        <strong class="mono" style="font-size:14px;color:${exStats.breadthPct >= 50 ? 'var(--up)' : 'var(--down)'};">%${exStats.breadthPct}</strong>
        <span class="muted-tag mono">${exStats.advancers}↑ / ${exStats.decliners}↓</span>
      </div>
      <div class="v4-sc-kpi">
        <span class="stat-label">Toplam Hacim</span>
        <strong class="mono" style="font-size:14px;">${formatCompact(totalVol)}</strong>
        <span class="muted-tag mono">${exRows.length} aktif enstrüman</span>
      </div>
      <button type="button" class="v4-sc-kpi clickable" id="ex-top-gainer-btn" ${topGain ? `data-sym="${topGain.symbol}"` : ''}>
        <span class="stat-label">Günün Lideri</span>
        <strong class="mono" style="font-size:14px;">${topGain ? `${topGain.symbol} ${formatPct(topGain.changePct)}` : '--'}</strong>
        <span class="muted-tag">${topGain ? 'Grafiği aç →' : '--'}</span>
      </button>
      <div class="v4-sc-kpi">
        <span class="stat-label">Sıcak RVOL (1.5x+)</span>
        <strong class="mono" style="font-size:14px;color:var(--amber);">${exStats.hotRvolCount}</strong>
        <span class="muted-tag mono">Ort. RSI: ${exStats.avgRsi}</span>
      </div>
    `;
    document.getElementById('ex-top-gainer-btn')?.addEventListener('click', e => {
      const sym = e.currentTarget.getAttribute('data-sym');
      if (sym) AppActions.openSymbolInChart?.(sym);
    });
  }

  const tbody = document.getElementById('exchange-symbols-tbody');
  if (exRows.length === 0) {
    tbody.innerHTML = `<tr><td colspan="10" style="text-align:center;color:var(--text-muted);padding:28px;">Eşleşen sembol bulunamadı.</td></tr>`;
    return;
  }

  tbody.innerHTML = exRows.map(a => {
    const cls = a.changePct >= 0 ? 'positive' : 'negative';
    const starred = AppState.watchlist.includes(a.symbol);
    const m = DataLayer.computeAssetMetrics(a);
    const rsiCls = m.rsi < 30 ? 'rsi-low' : m.rsi > 70 ? 'rsi-high' : 'rsi-mid';
    const rvolCls = m.rvol >= 1.5 ? 'hot' : m.rvol >= 1.15 ? 'warm' : '';
    return `
      <tr data-ex-sym="${a.symbol}">
        <td>
          <span style="display:inline-flex;align-items:center;gap:6px;">
            <button type="button" class="wl-star-btn ${starred ? 'starred' : ''}" data-ex-star="${a.symbol}" title="İzleme Listesi">${starred ? '★' : '☆'}</button>
            <span class="mono" style="font-weight:700;">${a.symbol}</span>
          </span>
        </td>
        <td>${escapeHtml(a.name)}</td>
        <td class="muted-tag">${a.category.toUpperCase()}</td>
        <td class="num mono">${formatPrice(a.price, a.decimals)}</td>
        <td class="num mono ${cls}">${formatPct(a.changePct)}</td>
        <td class="num"><span class="rsi-pill ${rsiCls}">${m.rsi.toFixed(1)}</span></td>
        <td class="num"><span class="tv3-rvol-badge ${rvolCls}">${m.rvol.toFixed(2)}x</span></td>
        <td><span class="sig-badge ${m.signal.cls}">${m.signal.label}</span></td>
        <td class="num mono">${formatCompact(a.volume)}</td>
        <td class="num">
          <button type="button" class="btn btn-primary" style="padding:5px 10px;font-size:12px;">Grafiği Aç</button>
        </td>
      </tr>
    `;
  }).join('');

  tbody.querySelectorAll('[data-ex-star]').forEach(btn => {
    btn.addEventListener('click', e => {
      e.stopPropagation();
      toggleWatchlistSymbol(btn.getAttribute('data-ex-star'));
    });
  });

  tbody.querySelectorAll('tr[data-ex-sym]').forEach(tr => {
    tr.addEventListener('click', () => AppActions.openSymbolInChart?.(tr.getAttribute('data-ex-sym')));
  });
}


function renderAuthPage() {
  const guest = document.getElementById('auth-card-guest');
  const userCard = document.getElementById('auth-card-user');
  const errBox = document.getElementById('auth-error');
  if (errBox) errBox.classList.remove('visible');

  const syncTag = document.getElementById('auth-sync-mode-tag');
  if (syncTag) {
    syncTag.textContent = FirebaseBridge.ready ? 'Firebase Bulut Senkronizasyon' : 'Yerel Tarayıcı Modu';
  }

  if (!AppState.session) {
    guest.style.display = 'block';
    userCard.style.display = 'none';
    const gCount = document.getElementById('guest-accounts-count');
    const gList = document.getElementById('guest-accounts-list');
    const activeAcc = AccountManager.getActive();
    if (gCount) gCount.textContent = `${AppState.accounts.length} hesap`;
    if (gList) {
      gList.innerHTML = AppState.accounts.map(acc => {
        const isActive = acc.accountId === (activeAcc && activeAcc.accountId);
        const bal = isActive ? PaperBroker.state.balance : acc.balance;
        const sign = getCurrencySign(acc.currency);
        return `
          <div class="acct-item ${isActive ? 'active' : ''}" style="cursor:default;">
            <div>
              <div style="font-weight:700;font-size:12.5px;">${escapeHtml(acc.name)}</div>
              <span class="acct-badge" style="margin-top:2px;display:inline-block;">${escapeHtml(acc.accountType)}</span>
            </div>
            <div style="display:flex;align-items:center;gap:6px;">
              <span class="mono" style="font-weight:700;font-size:12px;">${formatPrice(bal, 0)} ${sign}</span>
              ${!isActive ? `<button type="button" class="btn btn-secondary" style="padding:3px 7px;font-size:11px;" data-guest-switch="${acc.accountId}">Seç</button>` : `<span style="font-size:10.5px;color:var(--accent);font-weight:700;">Aktif</span>`}
              ${AppState.accounts.length > 1 ? `<button type="button" class="btn btn-ghost" style="padding:3px 6px;font-size:11px;color:var(--down);" data-guest-del="${acc.accountId}">Sil</button>` : ''}
            </div>
          </div>
        `;
      }).join('');
      gList.querySelectorAll('[data-guest-switch]').forEach(btn => {
        btn.addEventListener('click', () => AccountManager.switchAccount(btn.getAttribute('data-guest-switch')));
      });
      gList.querySelectorAll('[data-guest-del]').forEach(btn => {
        btn.addEventListener('click', () => AccountManager.deleteAccount(btn.getAttribute('data-guest-del')));
      });
    }
  } else {
    guest.style.display = 'none';
    userCard.style.display = 'block';
    const u = AppState.session;
    const verified = Boolean(u.emailVerified);
    document.getElementById('profile-avatar').textContent = (u.name || 'K').trim().slice(0, 2).toUpperCase();
    document.getElementById('profile-name').textContent = u.name;
    document.getElementById('profile-email').textContent = u.email;

    const verifyBanner = document.getElementById('auth-verify-banner');
    const verifiedBadge = document.getElementById('profile-email-verified-badge');
    if (verifyBanner) verifyBanner.style.display = verified ? 'none' : 'flex';
    if (verifiedBadge) {
      verifiedBadge.textContent = verified ? 'DOĞRULANDI' : 'DOĞRULANMADI';
      verifiedBadge.style.color = verified ? 'var(--up)' : 'var(--amber)';
    }

    const activeAcc = AccountManager.getActive();
    const activeAccEl = document.getElementById('profile-active-acc-name');
    if (activeAccEl && activeAcc) {
      activeAccEl.textContent = `${activeAcc.name} (${formatPrice(PaperBroker.state.balance, 0)} ${getCurrencySign(activeAcc.currency)})`;
    }
    document.getElementById('profile-wl-count').textContent = AppState.watchlist.length;
    const totalDraws = Object.values(AppState.term.drawingsBySymbol).reduce((acc, arr) => acc + arr.length, 0);
    document.getElementById('profile-draw-count').textContent = totalDraws;

    const accGrid = document.getElementById('accounts-list-grid');
    if (accGrid) {
      accGrid.innerHTML = AppState.accounts.map(acc => {
        const isActive = acc.accountId === (activeAcc && activeAcc.accountId);
        const bal = isActive ? PaperBroker.state.balance : acc.balance;
        const sign = getCurrencySign(acc.currency);
        const initBal = Number(acc.initialBalance) || 10000;
        const retPct = ((bal - initBal) / initBal) * 100;
        const targetFill = Math.min(100, Math.max(0, (retPct / 10) * 100));
        const ddPct = bal < initBal ? ((initBal - bal) / initBal) * 100 : 0;
        const ddFill = Math.min(100, (ddPct / 10) * 100);
        const isProp = acc.accountType === 'prop';
        return `
          <div class="account-card ${isActive ? 'active' : ''}">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
              <strong style="font-size:14px;">${escapeHtml(acc.name)}</strong>
              <span class="acct-badge">${escapeHtml(acc.accountType)}</span>
            </div>
            <div class="mono" style="font-size:19px;font-weight:800;">${formatPrice(bal, 2)} ${sign}</div>
            <div class="muted-tag mono">Başlangıç: ${formatPrice(initBal, 0)} ${sign} · ${(acc.positions || []).length} açık poz.</div>
            <div class="prop-progress-wrap">
              <div style="display:flex;justify-content:space-between;font-size:11px;">
                <span class="muted-tag">${isProp ? 'Prop Kâr Hedefi (%10)' : 'Portföy Getirisi (%10)'}</span>
                <span class="mono ${retPct >= 0 ? 'positive' : 'negative'}" style="font-weight:700;">${retPct >= 0 ? '+' : ''}${retPct.toFixed(2)}%</span>
              </div>
              <div class="prop-bar-track">
                <div class="prop-bar-fill" style="width:${targetFill.toFixed(0)}%;background:var(--up);"></div>
              </div>
              <div style="display:flex;justify-content:space-between;font-size:10.5px;">
                <span class="muted-tag">Max DD Limiti (%10)</span>
                <span class="mono" style="color:${ddPct > 5 ? 'var(--down)' : 'var(--text-secondary)'};">%${ddPct.toFixed(2)}</span>
              </div>
              <div class="prop-bar-track">
                <div class="prop-bar-fill" style="width:${ddFill.toFixed(0)}%;background:var(--down);"></div>
              </div>
            </div>
            <div style="display:flex;gap:6px;margin-top:4px;">
              <button type="button" class="btn ${isActive ? 'btn-primary' : 'btn-secondary'}" style="flex:1;padding:5px 8px;font-size:12px;" data-acc-switch="${acc.accountId}" ${isActive ? 'disabled' : ''}>${isActive ? 'Aktif Hesap ✓' : 'Bu Hesaba Geç'}</button>
              ${AppState.accounts.length > 1 ? `<button type="button" class="btn btn-ghost" style="padding:5px 8px;font-size:12px;color:var(--down);" data-acc-del="${acc.accountId}">Sil</button>` : ''}
            </div>
          </div>
        `;
      }).join('');

      accGrid.querySelectorAll('[data-acc-switch]').forEach(btn => {
        btn.addEventListener('click', () => AccountManager.switchAccount(btn.getAttribute('data-acc-switch')));
      });
      accGrid.querySelectorAll('[data-acc-del]').forEach(btn => {
        btn.addEventListener('click', () => AccountManager.deleteAccount(btn.getAttribute('data-acc-del')));
      });
    }

    requestAnimationFrame(() => {
      renderEquityCurve('auth-equity-chart', 'authEquityChart');
      PaperBroker.renderPropChallengeTracker();
    });
  }
  renderAuthResearchHub();
}

function renderAuthResearchHub() {
  const hub = document.getElementById('auth-research-hub');
  if (!hub) return;
  const wlCount = AppState.watchlist.length;
  const drawCount = Object.values(AppState.term.drawingsBySymbol || {}).reduce((acc, arr) => acc + (Array.isArray(arr) ? arr.length : 0), 0);
  const alertActiveCount = (AlertsEngine.alerts || []).filter(a => !a.triggered).length;
  const bmCount = (AppState.prefs?.replayBookmarks || []).length;
  const notesCount = (AppState.prefs?.chartNotes || []).length;
  const customScCount = (AppState.prefs?.customScreeners || []).length;

  const catLabels = {
    crypto: 'Kripto',
    stocks: 'Hisse',
    forex: 'Forex',
    indices: 'Endeks',
    commodities: 'Emtia',
    futures: 'Vadeli',
    bonds: 'Tahvil',
    etf: 'ETF'
  };
  const catCounts = {};
  AppState.watchlist.forEach(sym => {
    const a = DataLayer.findAsset(sym);
    const k = a ? a.category : 'other';
    catCounts[k] = (catCounts[k] || 0) + 1;
  });
  const catRows = Object.entries(catCounts).sort((a, b) => b[1] - a[1]);

  hub.innerHTML = `
    <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;">
      <div>
        <h2 class="section-title" style="font-size:17px;">Araştırma &amp; Analiz Çalışma Merkezi</h2>
        <span class="muted-tag">İzleme listesi dağılımı, grafik çizimleri, Replay kayıtları ve taşınabilir analiz yedeği</span>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <button type="button" id="rh-export-all-btn" class="btn btn-primary" style="padding:6px 12px;font-size:12px;">Tüm Analiz Verilerini Dışa Aktar (JSON)</button>
        <button type="button" id="rh-import-all-btn" class="btn btn-secondary" style="padding:6px 12px;font-size:12px;">Yedek Yükle (JSON)</button>
        <input type="file" id="rh-import-file" accept=".json,application/json" style="display:none;" />
      </div>
    </div>

    <div class="v4-rh-grid">
      <div class="v4-quant-card">
        <span class="stat-label">İzleme Listesi</span>
        <div class="stat-val mono">${wlCount}</div>
        <div class="muted-tag">Aktif takip edilen</div>
      </div>
      <div class="v4-quant-card">
        <span class="stat-label">Grafik Çizimleri</span>
        <div class="stat-val mono">${drawCount}</div>
        <div class="muted-tag">Kayıtlı teknik çizim</div>
      </div>
      <div class="v4-quant-card">
        <span class="stat-label">Aktif Alarmlar</span>
        <div class="stat-val mono">${alertActiveCount}</div>
        <div class="muted-tag">${customScCount} özel tarama şablonu</div>
      </div>
      <div class="v4-quant-card">
        <span class="stat-label">Replay &amp; Notlar</span>
        <div class="stat-val mono">${bmCount + notesCount}</div>
        <div class="muted-tag">${bmCount} an · ${notesCount} not</div>
      </div>
    </div>

    <div class="v4-quant-card">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
        <strong style="font-size:12.5px;">İzleme Listesi Varlık Sınıfı Dağılımı</strong>
        <a href="#chart" class="muted-tag" style="color:var(--accent);font-weight:600;">Terminalde Düzenle →</a>
      </div>
      <div class="v4-cat-bars">
        ${catRows.length ? catRows.map(([k, count]) => {
          const pct = wlCount > 0 ? Math.round((count / wlCount) * 100) : 0;
          return `
            <div class="v4-cat-row" style="cursor:default;">
              <span>${catLabels[k] || k}</span>
              <span class="v4-cat-track"><span class="v4-cat-fill" style="display:block;width:${pct}%;background:var(--accent);"></span></span>
              <span class="mono">${count} (%${pct})</span>
            </div>
          `;
        }).join('') : '<div class="muted-tag">İzleme listenizde henüz sembol bulunmuyor.</div>'}
      </div>
    </div>
  `;

  document.getElementById('rh-export-all-btn')?.addEventListener('click', () => {
    const backup = {
      app: 'ApexChart',
      version: 4,
      exportedAt: new Date().toISOString(),
      watchlist: AppState.watchlist,
      watchlistFlags: AppState.watchlistFlags,
      drawingsBySymbol: AppState.term.drawingsBySymbol,
      alerts: AlertsEngine.alerts,
      workspaces: AppState.workspaces,
      prefs: AppState.prefs
    };
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `apexchart-analiz-yedek-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast('Tüm analiz verileri (çizimler, alarmlar, izleme listesi, notlar) JSON olarak indirildi.', 'success');
  });

  document.getElementById('rh-import-all-btn')?.addEventListener('click', () => {
    document.getElementById('rh-import-file')?.click();
  });

  document.getElementById('rh-import-file')?.addEventListener('change', e => {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || ''));
        if (!parsed || typeof parsed !== 'object' || parsed.app !== 'ApexChart') {
          showToast('Geçersiz ApexChart analiz yedek dosyası. Mevcut veriler korundu.', 'error');
          return;
        }
        if (Array.isArray(parsed.watchlist) && parsed.watchlist.length) {
          AppState.watchlist = parsed.watchlist.slice(0, 100);
          saveJSON(STORAGE_KEYS.WATCHLIST, AppState.watchlist);
        }
        if (parsed.watchlistFlags && typeof parsed.watchlistFlags === 'object') {
          AppState.watchlistFlags = parsed.watchlistFlags;
          saveJSON(STORAGE_KEYS.WL_FLAGS, AppState.watchlistFlags);
        }
        if (parsed.drawingsBySymbol && typeof parsed.drawingsBySymbol === 'object') {
          AppState.term.drawingsBySymbol = parsed.drawingsBySymbol;
          saveJSON(STORAGE_KEYS.DRAWINGS, AppState.term.drawingsBySymbol);
        }
        if (Array.isArray(parsed.alerts)) {
          AlertsEngine.alerts = parsed.alerts;
          AlertsEngine.save();
          AlertsEngine.render();
        }
        if (Array.isArray(parsed.workspaces) && parsed.workspaces.length) {
          AppState.workspaces = parsed.workspaces;
          saveJSON(STORAGE_KEYS.WORKSPACES, AppState.workspaces);
        }
        if (parsed.prefs && typeof parsed.prefs === 'object') {
          AppState.prefs = { ...AppState.prefs, ...parsed.prefs };
          savePrefs();
        }
        renderAuthResearchHub();
        AppActions.ChartTerminal.renderWatchlist();
        AppActions.ChartTerminal.renderReplayBookmarksCount();
        const impWl = Array.isArray(parsed.watchlist) ? parsed.watchlist.length : 0;
        const impDrw = parsed.drawingsBySymbol ? Object.values(parsed.drawingsBySymbol).reduce((s, a) => s + (Array.isArray(a) ? a.length : 0), 0) : 0;
        const impAlr = Array.isArray(parsed.alerts) ? parsed.alerts.length : 0;
        const impNot = Array.isArray(parsed.prefs?.chartNotes) ? parsed.prefs.chartNotes.length : 0;
        showToast(`Analiz yedeği geri yüklendi: ${impWl} izleme, ${impDrw} çizim, ${impAlr} alarm, ${impNot} not.`, 'success');
      } catch {
        showToast('JSON dosyası okunamadı. Mevcut verileriniz korundu.', 'error');
      }
    };
    reader.readAsText(file);
  });
}

function showAuthError(msg) {
  const err = document.getElementById('auth-error');
  err.textContent = msg;
  err.classList.add('visible');
}

export {
  getFilteredMarketRows,
  renderSavedScreenerPresets,
  applySavedScreenerPreset,
  saveCustomScreenerPreset,
  batchAddFilteredToWatchlist,
  closeScreenerQuickPeek,
  openScreenerQuickPeek,
  renderScreenerKPIStrip,
  renderMarketsTable,
  renderExchangesMacroPanel,
  renderExchangesCorrelationMatrix,
  renderExchangesPage,
  renderAuthPage,
  renderAuthResearchHub,
  showAuthError
};
