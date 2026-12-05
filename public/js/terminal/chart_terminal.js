import {
  computeFixedRangeVolumeProfile,
  computeFootprintSeries,
  detectSmartMoneyStructures,
  aggregateHTFCandles,
  computePearsonCorrelation as calcPairPearsonCorrelation,
  applyReplaySpreadSlippage,
  classifyTradingSession,
  calcReplayPracticeUnrealized,
  openReplayPracticeOrder,
  stepReplayPracticeBar,
  summarizeReplayPractice
} from '../pro_engines.js';
import { evaluateFormula, evaluatePineScript } from '../formula_engine.js';
import {
  IDEAS_AND_NEWS as CATALOG_IDEAS_AND_NEWS,
  ECONOMIC_CALENDAR as CATALOG_ECONOMIC_CALENDAR,
  computeCalendarSurprise
} from '../data_catalog.js';
import {
  calcSMA,
  calcEMA,
  calcBollinger,
  calcVWAP,
  calcRSI,
  calcMACD,
  calcATR,
  calcSupertrend,
  toHeikinAshi,
  convertToRenkoBars,
  convertToKagiBars,
  convertToRangeBars,
  convertToPointAndFigureBars,
  convertToLineBreakBars,
  calcVolumeProfile,
  calcIchimoku,
  calcPSAR,
  calcDonchian,
  calcPivotPoints,
  calcStochRSI,
  calcCCI,
  computeTechnicalGauge,
  getAssetVolatilityPct,
  calcKeltner,
  calcWilliamsR,
  calcAutoSRZones,
  detectCandlePatterns,
  detectRSIDivergence,
  computePearsonCorrelation,
  calcOBV,
  calcADX,
  calcFVGandOB,
  calcSessionsLevels,
  calcCVD,
  calcRangeStats,
  computeSquarifiedTreemap,
  computeRiskRewardPosition,
  computeMacroMoneyFlow,
  calcRSISignal,
  calcOBVEma,
  calcMTFIndicatorEMA,
  calcVWMA,
  calcHMA,
  calcMFI,
  calcCMF,
  calcROC,
  detectPivotHighLow,
  detectPriceGaps
} from '../indicator_math.js';
import {
  STRATEGY_META,
  runStrategyBacktest,
  runMultiStrategyCompare,
  runMonteCarloSimulation,
  runParameterOptimizer,
  computeKellyAndExpectancy,
  computeSessionBreakdown,
  runPortfolioBacktest,
  runWalkForwardBacktest,
  computeTagAttribution
} from '../backtest_engine.js';
import {
  STORAGE_KEYS, FEATURE_FLAGS, DEFAULT_PREFS, DEFAULT_WORKSPACES, CHART_SHORTCUT_GROUPS,
  loadJSON, saveJSON, formatPrice, formatCompact, formatPct, showToast, escapeHtml,
  downloadCSV, parseCustomTimeframe, computeBarCountdownSec, computeBarCountdownProgress, formatBarCountdown,
  computeGlobalSessionsStatus, computeQuantAssetStats, resolveChartShortcutAction, snapPriceToBarOHLC,
  snapAnglePoint, computeDrawingMetrics, groupOrderBookLevels, filterWatchlistSymbols,
  getExchangeSessionStatus, getAssetUnit, formatChartAxisTime,
  normalizeDrawingLineStyle, isDrawingVisibleForTimeframe, findNearestBarForTime, computeBidirectionalRangeSync
} from '../core/config.js';
import { AppState, AppActions, NotifCenter, savePrefs, toggleWatchlistSymbol } from '../core/state.js';
import { DataLayer, SignalPulseEngine } from '../core/data_layer.js';
import { FirebaseBridge, AccountManager } from '../core/firebase_bridge.js';
import { PaperBroker, AlertsEngine, equityChartInstances } from './paper_alerts.js';

const ChartTerminal = {
  mainChart: null,
  mainSeries: null,
  volumeSeries: null,
  compareSeries: null,
  overlaySeriesMap: {},
  overlayPriceLines: [],
  pineOverlaySeries: [],
  pineChart: null,
  pineSeriesList: [],
  _pineLastResult: null,
  rsiChart: null,
  rsiSeries: null,
  rsiMaSeries: null,
  stochChart: null,
  stochKSeries: null,
  stochDSeries: null,
  macdChart: null,
  macdSeries: null,
  macdSigSeries: null,
  macdHistSeries: null,
  cciChart: null,
  cciSeries: null,
  atrChart: null,
  atrSeries: null,
  willrChart: null,
  willrSeries: null,
  obvChart: null,
  obvSeries: null,
  adxChart: null,
  adxSeries: null,
  pdiSeries: null,
  mdiSeries: null,
  cvdChart: null,
  cvdHistSeries: null,
  cvdLineSeries: null,
  secCharts: [null, null, null, null],
  mtfCache: {},
  ws: null,
  wsSessionId: 0,
  sampleTimer: null,
  clockTimer: null,
  resizeObserver: null,
  isSyncingRange: false,
  _isSyncingCrosshair: false,
  libraryErrorShown: false,
  isBrushing: false,
  _pulseScanTick: 0,

  applyVisualPrefs() {
    document.body.classList.toggle('trading-hidden', !FEATURE_FLAGS.SHOW_TRADING);
    const showHud = FEATURE_FLAGS.SHOW_TRADING && (AppState.prefs?.quickHud !== false);
    const qt = document.getElementById('chart-quick-trade');
    if (qt) qt.style.display = showHud ? '' : 'none';
    const hudBtn = document.getElementById('hud-toggle-btn');
    if (hudBtn) hudBtn.classList.toggle('active', showHud);

    const legInds = document.getElementById('legend-inds');
    const legBtn = document.getElementById('legend-collapse-btn');
    const isLegCol = Boolean(AppState.prefs?.legendCollapsed);
    if (legInds) legInds.classList.toggle('legend-collapsed', isLegCol);
    if (legBtn) legBtn.textContent = isLegCol ? '⌄' : '⌃';

    const favBar = document.getElementById('floating-fav-tools');
    const favToggle = document.getElementById('btn-toggle-fav-tools');
    const showFav = AppState.prefs?.showFavTools !== false;
    if (favBar) {
      favBar.classList.toggle('hidden', !showFav);
      const pos = AppState.prefs?.favBarPos;
      if (pos && typeof pos.left === 'number' && typeof pos.top === 'number') {
        favBar.style.left = pos.left + 'px';
        favBar.style.top = pos.top + 'px';
        favBar.style.right = 'auto';
        favBar.style.bottom = 'auto';
        favBar.style.transform = 'none';
      } else {
        favBar.style.left = '';
        favBar.style.top = '';
        favBar.style.right = '';
        favBar.style.bottom = '';
        favBar.style.transform = '';
      }
    }
    if (favToggle) favToggle.classList.toggle('active', showFav);
    this.syncSymbolStarBtn();
    this.syncHistoryButtonsUI();
    this.markWorkspaceDirty(Boolean(AppState.term.wsDirty));
  },

  syncSymbolStarBtn() {
    const btn = document.getElementById('btn-sym-star');
    if (!btn) return;
    const sym = AppState.term.symbol;
    const starred = Array.isArray(AppState.watchlist) && AppState.watchlist.includes(sym);
    btn.textContent = starred ? '★' : '☆';
    btn.classList.toggle('active', starred);
    btn.style.color = starred ? '#f59e0b' : '';
  },

  markWorkspaceDirty(dirty = true) {
    AppState.term.wsDirty = Boolean(dirty);
    document.getElementById('btn-save-workspace')?.classList.toggle('dirty', AppState.term.wsDirty);
  },

  syncHistoryButtonsUI() {
    const sym = AppState.term.symbol;
    const undoLen = (AppState.term.drawUndoStack[sym] || []).length;
    const activeLen = (AppState.term.drawingsBySymbol[sym] || []).length;
    const redoLen = (AppState.term.drawRedoStack[sym] || []).length;
    const canUndo = undoLen > 0 || activeLen > 0;
    const canRedo = redoLen > 0;
    document.getElementById('btn-undo-drawing')?.classList.toggle('is-disabled', !canUndo);
    document.getElementById('btn-term-undo')?.classList.toggle('is-disabled', !canUndo);
    document.getElementById('btn-term-redo')?.classList.toggle('is-disabled', !canRedo);
  },

  getPalette() {
    const isDark = AppState.theme === 'dark';
    const palette = AppState.term.settings.candlePalette;
    const up = palette === 'contrast' ? '#8b5cf6' : '#10b981';
    const down = palette === 'contrast' ? '#f59e0b' : '#f43f5e';
    return {
      bg: isDark ? '#0b0c12' : '#ffffff',
      text: isDark ? '#8b93a7' : '#475569',
      grid: isDark ? 'rgba(255, 255, 255, 0.042)' : 'rgba(15, 23, 42, 0.06)',
      border: isDark ? 'rgba(255, 255, 255, 0.085)' : '#e2e8f0',
      crosshair: isDark ? '#8b5cf6' : '#64748b',
      up,
      down
    };
  },

  startClock() {
    if (this.clockTimer) clearInterval(this.clockTimer);
    const tick = () => {
      const el = document.getElementById('chart-live-clock');
      if (el) {
        const tzMode = AppState.term.settings.timezone;
        const tz = tzMode === 'utc' ? 'UTC' : tzMode === 'ny' ? 'America/New_York' : 'Europe/Istanbul';
        const suffix = tzMode === 'utc' ? 'UTC' : tzMode === 'ny' ? 'NY' : 'TR';
        el.textContent = new Date().toLocaleTimeString('tr-TR', { timeZone: tz, hour12: false }) + ' ' + suffix;
      }
      this.updateBarCountdown();
    };
    tick();
    this.clockTimer = setInterval(tick, 1000);
  },

  getDisplayCurrencyInfo(asset) {
    const nativeUnit = getAssetUnit(asset);
    const pref = AppState.term.displayCurrency || 'native';
    if (pref === 'native' || pref === nativeUnit || !['USD', 'EUR', 'TRY'].includes(nativeUnit)) {
      return { unit: nativeUnit, factor: 1 };
    }
    const usdTry = DataLayer.findAsset('USDTRY')?.price || 36.2;
    const eurUsd = DataLayer.findAsset('EURUSD')?.price || 1.085;
    let usdPerNative = 1;
    if (nativeUnit === 'TRY') usdPerNative = 1 / usdTry;
    else if (nativeUnit === 'EUR') usdPerNative = eurUsd;
    let targetPerUsd = 1;
    if (pref === 'TRY') targetPerUsd = usdTry;
    else if (pref === 'EUR') targetPerUsd = 1 / eurUsd;
    return { unit: pref, factor: usdPerNative * targetPerUsd };
  },

  cycleDisplayCurrency() {
    const asset = DataLayer.findAsset(AppState.term.symbol);
    const nativeUnit = getAssetUnit(asset);
    if (!['USD', 'EUR', 'TRY'].includes(nativeUnit)) {
      showToast(`${asset?.symbol || 'Bu varlık'} için birim dönüştürme desteklenmiyor (${nativeUnit}).`, 'info');
      return;
    }
    const order = ['native', 'USD', 'EUR', 'TRY'];
    let idx = order.indexOf(AppState.term.displayCurrency || 'native');
    let next = 'native';
    for (let step = 1; step <= order.length; step++) {
      const cand = order[(idx + step) % order.length];
      if (cand === 'native' || cand !== nativeUnit) {
        next = cand;
        break;
      }
    }
    AppState.term.displayCurrency = next;
    const info = this.getDisplayCurrencyInfo(asset);
    const dec = asset ? asset.decimals : 2;
    if (this.mainChart) {
      this.mainChart.applyOptions({
        localization: {
          priceFormatter: info.factor === 1 ? undefined : (p => formatPrice(p * info.factor, dec))
        }
      });
    }
    this.updatePaneLabels();
    this.refreshHeaderStats(asset);
    this.updateLegend(null);
    showToast(`Görüntü para birimi: ${info.unit}`, 'info');
  },

  getChartLayoutBg(p) {
    if (AppState.term.settings.bgStyle === 'gradient') {
      return {
        type: 'vertical-gradient',
        topColor: AppState.theme === 'dark' ? '#172033' : '#f1f5f9',
        bottomColor: p.bg
      };
    }
    return { type: 'solid', color: p.bg };
  },

  updateBarCountdown() {
    const pill = document.getElementById('bar-countdown-pill');
    if (!pill) return;
    const bars = AppState.term.bars;
    if (AppState.prefs?.showCountdown === false || !bars || !bars.length || !this.mainSeries || AppState.route !== 'chart') {
      pill.style.display = 'none';
      return;
    }
    const lastBar = bars[bars.length - 1];
    const nowMs = Date.now();
    const rem = computeBarCountdownSec(AppState.term.interval, nowMs);
    const pct = computeBarCountdownProgress(AppState.term.interval, nowMs);
    const txtEl = document.getElementById('bar-countdown-txt');
    const fillEl = document.getElementById('bar-countdown-fill');
    if (txtEl) txtEl.textContent = formatBarCountdown(rem);
    else pill.textContent = formatBarCountdown(rem);
    if (fillEl) fillEl.style.width = `${pct}%`;
    pill.classList.toggle('down', lastBar.close < lastBar.open);
    const y = this.mainSeries.priceToCoordinate(lastBar.close);
    const paneH = document.querySelector('.pane-1 .pane-canvas')?.clientHeight || 420;
    if (y !== null && Number.isFinite(y)) {
      const offset = this.overlayPriceLines.length ? 22 : 12;
      const top = Math.max(18, Math.min(paneH - 36, Math.round(y + offset)));
      pill.style.top = top + 'px';
      pill.style.display = 'block';
    } else {
      pill.style.display = 'none';
    }
  },

  syncFavToolbarActive() {
    const activeTool = AppState.term.activeTool || 'cursor';
    document.querySelectorAll('#floating-fav-tools [data-fav-tool]').forEach(btn => {
      btn.classList.toggle('active', btn.getAttribute('data-fav-tool') === activeTool);
    });
    const mode = AppState.term.magnetMode || (AppState.term.magnet ? 'strong' : 'off');
    const favMag = document.getElementById('btn-fav-magnet');
    if (favMag) {
      favMag.classList.toggle('active', mode !== 'off');
      favMag.title = mode === 'strong' ? 'Güçlü Mıknatıs (Her zaman OHLC)' : mode === 'weak' ? 'Zayıf Mıknatıs (Yakın OHLC)' : 'Mıknatıs Kapalı';
    }
    const magBtn = document.getElementById('btn-magnet');
    if (magBtn) {
      magBtn.classList.toggle('active', mode !== 'off');
      magBtn.classList.toggle('magnet-weak', mode === 'weak');
      magBtn.classList.toggle('magnet-strong', mode === 'strong');
      magBtn.title = mode === 'strong' ? 'Güçlü Mıknatıs (M) · Her zaman OHLC' : mode === 'weak' ? 'Zayıf Mıknatıs (M) · 18px içi OHLC' : 'Mıknatıs Modu Kapalı (M)';
    }
  },

  bindFloatingFavTools() {
    if (this._favToolsBound) {
      this.syncFavToolbarActive();
      return;
    }
    this._favToolsBound = true;
    const bar = document.getElementById('floating-fav-tools');
    const dragHandle = document.getElementById('fav-bar-drag');
    const toggleBtn = document.getElementById('btn-toggle-fav-tools');

    document.querySelectorAll('#floating-fav-tools [data-fav-tool]').forEach(btn => {
      btn.addEventListener('click', e => {
        e.stopPropagation();
        const t = btn.getAttribute('data-fav-tool');
        if (t) this.setDrawingTool(t);
      });
    });

    document.getElementById('btn-fav-magnet')?.addEventListener('click', e => {
      e.stopPropagation();
      document.getElementById('btn-magnet')?.click();
      this.syncFavToolbarActive();
    });

    toggleBtn?.addEventListener('click', e => {
      e.stopPropagation();
      AppState.prefs.showFavTools = !(AppState.prefs?.showFavTools !== false);
      savePrefs();
      this.applyVisualPrefs();
    });

    if (bar && dragHandle) {
      dragHandle.addEventListener('dblclick', e => {
        e.preventDefault();
        e.stopPropagation();
        AppState.prefs.favBarPos = null;
        savePrefs();
        this.applyVisualPrefs();
        showToast('Hızlı çizim çubuğu konumu sıfırlandı.', 'info');
      });
      dragHandle.addEventListener('pointerdown', e => {
        if (e.button !== undefined && e.button !== 0) return;
        e.preventDefault();
        e.stopPropagation();
        const canvas = document.querySelector('.pane-1 .pane-canvas');
        if (!canvas) return;
        const cRect = canvas.getBoundingClientRect();
        const bRect = bar.getBoundingClientRect();
        const offX = e.clientX - bRect.left;
        const offY = e.clientY - bRect.top;
        try { dragHandle.setPointerCapture?.(e.pointerId); } catch {}
        const onMove = ev => {
          const maxLeft = Math.max(8, cRect.width - bRect.width - 72);
          const maxTop = Math.max(8, cRect.height - bRect.height - 28);
          const left = Math.max(8, Math.min(maxLeft, Math.round(ev.clientX - cRect.left - offX)));
          const top = Math.max(8, Math.min(maxTop, Math.round(ev.clientY - cRect.top - offY)));
          bar.style.left = left + 'px';
          bar.style.top = top + 'px';
          bar.style.right = 'auto';
          bar.style.bottom = 'auto';
          bar.style.transform = 'none';
          AppState.prefs.favBarPos = { left, top };
        };
        const onUp = () => {
          window.removeEventListener('pointermove', onMove);
          window.removeEventListener('pointerup', onUp);
          window.removeEventListener('pointercancel', onUp);
          savePrefs();
        };
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
        window.addEventListener('pointercancel', onUp);
      });
    }

    this.applyVisualPrefs();
    this.syncFavToolbarActive();
  },

  cycleTimezone() {
    const order = ['local', 'utc', 'ny'];
    const cur = AppState.term.settings.timezone || 'local';
    const next = order[(order.indexOf(cur) + 1) % order.length];
    AppState.term.settings.timezone = next;
    saveJSON(STORAGE_KEYS.SETTINGS, AppState.term.settings);
    const locOpts = {
      localization: {
        locale: next === 'local' ? 'tr-TR' : 'en-GB',
        timeFormatter: t => formatChartAxisTime(t, next)
      }
    };
    if (this.mainChart) this.mainChart.applyOptions(locOpts);
    for (let i = 1; i <= 3; i++) {
      if (this.secCharts[i] && this.secCharts[i].chart) {
        this.secCharts[i].chart.applyOptions(locOpts);
      }
    }
    this.startClock();
    this.updateLegend(null);
    showToast(`Saat dilimi: ${next === 'utc' ? 'UTC' : next === 'ny' ? 'New York (NY)' : 'İstanbul (TR)'}`, 'info');
  },

  mountOrUpdate() {
    if (typeof window.LightweightCharts === 'undefined') {
      if (!this.libraryErrorShown) {
        this.libraryErrorShown = true;
        showToast('Grafik kütüphanesi (lightweight-charts) yüklenemedi. İnternet bağlantınızı kontrol edin.', 'error');
      }
      document.getElementById('tv-main-chart').innerHTML =
        '<div class="empty-state" style="height:100%;justify-content:center;"><div>Grafik kütüphanesi yüklenemedi. Diğer sayfalar normal çalışmaya devam etmektedir.</div></div>';
      this.renderWatchlist();
      this.renderSymbolDetail();
      return;
    }

    if (!this.mainChart) {
      this.initCharts();
    }
    this.bindFloatingFavTools();
    this.bindDrawingGroups();
    this.applyVisualPrefs();
    this.startClock();
    this.renderPinnedTFBar();
    this.syncScaleButtonsUI();
    this.syncDrawingRailButtonsUI();
    document.getElementById('btn-sync-panes')?.classList.toggle('active', AppState.prefs.syncPanes !== false);
    this.updateWatermark();
    this.setRightRailTab(AppState.term.rightRailTab, false);
    this.renderWorkspaceMenu();
    this.resizeAll();
    this.loadActiveSymbol();
    this.renderWatchlist();
    this.renderSymbolDetail();
    this.renderDockCalendar();
    this.renderDockNews();
    this.renderObjectTree();
    this.syncHistoryButtonsUI();
    this.syncSymbolStarBtn();
    this.updateBarCountdown();
    PaperBroker.render();
    AlertsEngine.render();
    NotifCenter.render();
  },

  initCharts() {
    const container = document.getElementById('tv-main-chart');
    const p = this.getPalette();
    const tzMode = AppState.term.settings.timezone;

    const leftVisible = Boolean(AppState.prefs.leftScaleVisible) || Boolean(AppState.term.compareSymbol && !AppState.term.compareHidden);
    this.mainChart = LightweightCharts.createChart(container, {
      layout: { background: this.getChartLayoutBg(p), textColor: p.text, fontFamily: "'JetBrains Mono', monospace", fontSize: 11 },
      localization: {
        locale: tzMode === 'local' ? 'tr-TR' : 'en-GB',
        timeFormatter: t => formatChartAxisTime(t, tzMode)
      },
      grid: {
        vertLines: { color: p.grid, visible: AppState.term.settings.gridVert !== false },
        horzLines: { color: p.grid, visible: AppState.term.settings.gridHorz !== false }
      },
      crosshair: {
        mode: LightweightCharts.CrosshairMode.Normal,
        vertLine: { color: p.crosshair, labelBackgroundColor: '#7c3aed' },
        horzLine: { color: p.crosshair, labelBackgroundColor: '#7c3aed' }
      },
      leftPriceScale: {
        visible: leftVisible,
        borderColor: p.border
      },
      rightPriceScale: {
        borderColor: p.border,
        mode: Number(AppState.term.settings.scaleMode),
        autoScale: AppState.prefs.scaleAuto !== false,
        invertScale: Boolean(AppState.prefs.invertScale),
        scaleMargins: { top: 0.08, bottom: 0.20 }
      },
      timeScale: {
        borderColor: p.border,
        timeVisible: true,
        secondsVisible: false,
        rightOffset: Number(AppState.term.settings.rightOffset) || 8,
        barSpacing: Number(AppState.term.settings.barSpacing) || 8,
        minBarSpacing: 3
      }
    });
    document.querySelector('.pane-1 .pane-canvas')?.classList.toggle('has-left-scale', leftVisible);

    this.mainChart.subscribeCrosshairMove(param => {
      this.updateLegend(param);
      if (AppState.term.rightRailTab === 'data' && AppState.term.rightDockOpen) {
        this.renderDataWindow(param);
      }
      this.syncCrosshairFromPane(0, param && param.time ? param.time : null);
    });

    this.mainChart.subscribeClick(param => {
      this.closeContextMenu();
      if (AppState.term.replay.picking && param && param.time) {
        const source = AppState.term.replay.fullBars.length ? AppState.term.replay.fullBars : AppState.term.bars;
        const idx = source.findIndex(b => b.time >= param.time);
        if (idx !== -1) {
          this.startReplayAt(idx);
        }
      } else if (AppState.term.selectedDrawingId && AppState.term.activeTool === 'cursor') {
        AppState.term.selectedDrawingId = null;
        this.updateStyleBar();
        this.renderDrawings();
        this.renderObjectTree();
      }
    });

    this.mainChart.timeScale().subscribeVisibleLogicalRangeChange(range => {
      this.renderDrawings();
      this.renderKillzones();
      this.renderVolumeProfile();
      this.renderAutoSRZones();
      this.renderLiquidityHeatmap();
      this.renderSMCOverlay();
      this.renderProOverlays();
      this.renderTradeHandles();
      this.updateBarCountdown();
      if (this.isSyncingRange || !range) return;
      this.isSyncingRange = true;
      if (this.rsiChart && (AppState.term.indicators.has('rsi') || AppState.term.indicators.has('rsi_ma'))) {
        this.rsiChart.timeScale().setVisibleLogicalRange(range);
      }
      if (this.stochChart && AppState.term.indicators.has('stochrsi')) {
        this.stochChart.timeScale().setVisibleLogicalRange(range);
      }
      if (this.macdChart && AppState.term.indicators.has('macd')) {
        this.macdChart.timeScale().setVisibleLogicalRange(range);
      }
      if (this.cciChart && AppState.term.indicators.has('cci')) {
        this.cciChart.timeScale().setVisibleLogicalRange(range);
      }
      if (this.atrChart && AppState.term.indicators.has('atr')) {
        this.atrChart.timeScale().setVisibleLogicalRange(range);
      }
      if (this.willrChart && AppState.term.indicators.has('willr')) {
        this.willrChart.timeScale().setVisibleLogicalRange(range);
      }
      if (this.mfiChart && AppState.term.indicators.has('mfi')) {
        this.mfiChart.timeScale().setVisibleLogicalRange(range);
      }
      if (this.cmfChart && AppState.term.indicators.has('cmf')) {
        this.cmfChart.timeScale().setVisibleLogicalRange(range);
      }
      if (this.rocChart && AppState.term.indicators.has('roc')) {
        this.rocChart.timeScale().setVisibleLogicalRange(range);
      }
      if (this.obvChart && (AppState.term.indicators.has('obv') || AppState.term.indicators.has('obv_ema'))) {
        this.obvChart.timeScale().setVisibleLogicalRange(range);
      }
      if (this.adxChart && AppState.term.indicators.has('adx')) {
        this.adxChart.timeScale().setVisibleLogicalRange(range);
      }
      if (this.cvdChart && AppState.term.indicators.has('cvd')) {
        this.cvdChart.timeScale().setVisibleLogicalRange(range);
      }
      if (this.pineChart && AppState.term.indicators.has('custom_formula') && this._pineLastResult?.pane === 'sub') {
        this.pineChart.timeScale().setVisibleLogicalRange(range);
      }
      const sOptsRange = AppState.prefs.syncOpts || {};
      if (AppState.prefs.syncPanes !== false && sOptsRange.range !== false && AppState.term.layout !== '1') {
        for (let i = 1; i <= 3; i++) {
          const sec = this.secCharts[i];
          if (sec && sec.chart) {
            const dstBars = sec.plotBars?.length ? sec.plotBars : sec.fullBars;
            const target = computeBidirectionalRangeSync(AppState.term.bars, range, dstBars);
            try { sec.chart.timeScale().setVisibleLogicalRange(target || range); } catch {}
          }
        }
      }
      this.isSyncingRange = false;
      if (range.from < 8 && !AppState.term.replay.active && AppState.term.bars.length >= 20) {
        this.loadOlderHistoricalBars();
      }
    });

    // Shift + Sürükle Hızlı Cetvel Ölçüm Katmanı + OHLC Mıknatıs Göstergesi
    const paneCanvas = document.querySelector('.pane-1 .pane-canvas');
    if (paneCanvas && !paneCanvas.dataset.rulerBound) {
      paneCanvas.dataset.rulerBound = '1';
      paneCanvas.addEventListener('dblclick', e => {
        if (!this.mainChart) return;
        const rect = paneCanvas.getBoundingClientRect();
        const relX = e.clientX - rect.left;
        const relY = e.clientY - rect.top;
        if (rect.height - relY <= 28) {
          this.fitTimeAxisOnly();
        } else if (relX <= 68 && (AppState.prefs.leftScaleVisible || (AppState.term.compareSymbol && !AppState.term.compareHidden))) {
          this.mainChart.priceScale('left').applyOptions({ autoScale: true });
          showToast('Sol fiyat ölçeği otomatik sığdırıldı.', 'info');
        } else if (rect.width - relX <= 72) {
          AppState.prefs.scaleAuto = true;
          savePrefs();
          this.mainChart.priceScale('right').applyOptions({ autoScale: true });
          this.syncScaleButtonsUI();
          showToast('Fiyat ölçeği otomatik sığdırıldı.', 'info');
        } else if (!e.target.closest('[data-draw-id], .drawing-style-bar, .quick-trade-overlay, .drawing-status-bar') && AppState.term.activeTool !== 'path') {
          const len = AppState.term.bars.length;
          AppState.prefs.scaleAuto = true;
          savePrefs();
          this.mainChart.priceScale('right').applyOptions({ autoScale: true });
          if (len > 10) {
            this.mainChart.timeScale().setVisibleLogicalRange({ from: Math.max(0, len - 105), to: len + 6 });
          } else {
            this.mainChart.timeScale().fitContent();
          }
          this.syncScaleButtonsUI();
          showToast('Grafik görünümü sığdırıldı.', 'info');
        }
      });
      paneCanvas.addEventListener('mousemove', e => {
        const badge = document.getElementById('magnet-snap-badge');
        const snapSvg = document.getElementById('magnet-snap-svg');
        if (!badge) return;
        const magMode = AppState.term.magnetMode || (AppState.term.magnet ? 'strong' : 'off');
        if (magMode === 'off' || !this.mainChart || !this.mainSeries || !AppState.term.bars.length) {
          badge.style.display = 'none';
          if (snapSvg) snapSvg.innerHTML = '';
          return;
        }
        const rect = paneCanvas.getBoundingClientRect();
        const curY = e.clientY - rect.top;
        const logical = this.mainChart.timeScale().coordinateToLogical(e.clientX - rect.left);
        const price = this.mainSeries.coordinateToPrice(curY);
        if (logical === null || price === null) {
          badge.style.display = 'none';
          if (snapSvg) snapSvg.innerHTML = '';
          return;
        }
        const idx = Math.max(0, Math.min(AppState.term.bars.length - 1, Math.round(logical)));
        const b = AppState.term.bars[idx];
        const pts = [
          { lbl: 'A', val: b.open },
          { lbl: 'Y', val: b.high },
          { lbl: 'D', val: b.low },
          { lbl: 'K', val: b.close }
        ];
        let best = pts[0], minD = Math.abs(price - pts[0].val);
        pts.forEach(pt => { const d = Math.abs(price - pt.val); if (d < minD) { minD = d; best = pt; } });
        const sx = this.mainChart.timeScale().logicalToCoordinate(idx);
        const sy = this.mainSeries.priceToCoordinate(best.val);
        if (magMode === 'weak' && (sy === null || Math.abs(curY - sy) > 18)) {
          badge.style.display = 'none';
          if (snapSvg) snapSvg.innerHTML = '';
          return;
        }
        const asset = DataLayer.findAsset(AppState.term.symbol);
        badge.textContent = `${magMode === 'strong' ? '🧲 Güçlü' : '🧲 Zayıf'} ${best.lbl}: ${formatPrice(best.val, asset ? asset.decimals : 2)}`;
        badge.style.display = 'inline-flex';
        if (snapSvg) {
          if (sx !== null && sy !== null && Number.isFinite(sx) && Number.isFinite(sy)) {
            const col = magMode === 'strong' ? '#f59e0b' : '#38bdf8';
            snapSvg.innerHTML = `
              <circle cx="${sx.toFixed(1)}" cy="${sy.toFixed(1)}" r="7.5" fill="${magMode === 'strong' ? 'rgba(245,158,11,0.18)' : 'rgba(56,189,248,0.16)'}" stroke="${col}" stroke-width="1.4" />
              <circle cx="${sx.toFixed(1)}" cy="${sy.toFixed(1)}" r="3.2" fill="${col}" stroke="#ffffff" stroke-width="1.2" />
            `;
          } else {
            snapSvg.innerHTML = '';
          }
        }
      });
      paneCanvas.addEventListener('mouseleave', () => {
        const badge = document.getElementById('magnet-snap-badge');
        const snapSvg = document.getElementById('magnet-snap-svg');
        if (badge) badge.style.display = 'none';
        if (snapSvg) snapSvg.innerHTML = '';
      });
      paneCanvas.addEventListener('mousedown', e => {
        if (!e.shiftKey || e.button !== 0 || !this.mainChart || !this.mainSeries) return;
        e.preventDefault();
        e.stopPropagation();
        const rect = paneCanvas.getBoundingClientRect();
        const sx = e.clientX - rect.left;
        const sy = e.clientY - rect.top;
        const startPt = this.pixelToLogicalPoint(sx, sy);
        const rSvg = document.getElementById('shift-ruler-svg');
        if (!startPt || !rSvg) return;

        this.mainChart.applyOptions({ handleScroll: false, handleScale: false });
        const asset = DataLayer.findAsset(AppState.term.symbol);

        const onMove = ev => {
          const cx = Math.max(0, Math.min(rect.width, ev.clientX - rect.left));
          const cy = Math.max(0, Math.min(rect.height, ev.clientY - rect.top));
          const endPt = this.pixelToLogicalPoint(cx, cy);
          if (!endPt) return;
          const rx = Math.min(sx, cx), ry = Math.min(sy, cy);
          const rw = Math.abs(cx - sx), rh = Math.abs(cy - sy);
          const diff = endPt.price - startPt.price;
          const pct = (diff / (startPt.price || 1)) * 100;
          const barsCnt = Math.max(1, Math.round(Math.abs(endPt.logical - startPt.logical)));
          const col = diff >= 0 ? '#089981' : '#f23645';
          const fill = diff >= 0 ? 'rgba(8,153,129,0.18)' : 'rgba(242,54,69,0.18)';
          const lbl = `${diff >= 0 ? '+' : ''}${formatPrice(diff, asset.decimals)} (${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%) · ${barsCnt} mum`;
          const bw = Math.max(150, lbl.length * 6.9 + 18);
          const bx = Math.max(6, Math.min(rect.width - bw - 6, rx));
          const by = ry >= 28 ? ry - 26 : ry + rh + 4;
          rSvg.innerHTML = `
            <rect x="${rx.toFixed(1)}" y="${ry.toFixed(1)}" width="${rw.toFixed(1)}" height="${rh.toFixed(1)}" fill="${fill}" stroke="${col}" stroke-width="1.4" stroke-dasharray="4 3" />
            <line x1="${sx.toFixed(1)}" y1="${sy.toFixed(1)}" x2="${cx.toFixed(1)}" y2="${cy.toFixed(1)}" stroke="${col}" stroke-width="1.6" />
            <rect x="${bx.toFixed(1)}" y="${by.toFixed(1)}" width="${bw}" height="22" rx="4" fill="${col}" />
            <text x="${(bx + 9).toFixed(1)}" y="${(by + 15).toFixed(1)}" fill="#ffffff" font-size="11" font-family="JetBrains Mono" font-weight="700">${lbl}</text>
          `;
        };

        const onUp = () => {
          window.removeEventListener('mousemove', onMove);
          window.removeEventListener('mouseup', onUp);
          if (rSvg) rSvg.innerHTML = '';
          this.mainChart?.applyOptions({ handleScroll: true, handleScale: true });
        };

        window.addEventListener('mousemove', onMove);
        window.addEventListener('mouseup', onUp);
      });
    }

    if (window.ResizeObserver) {
      this.resizeObserver = new ResizeObserver(() => {
        if (AppState.route === 'chart') {
          this.resizeAll();
          this.renderDrawings();
          this.renderKillzones();
          this.renderVolumeProfile();
          this.renderAutoSRZones();
          this.renderLiquidityHeatmap();
          this.renderSMCOverlay();
          this.renderProOverlays();
          this.renderTradeHandles();
        }
      });
      this.resizeObserver.observe(document.getElementById('terminal-workspace'));
    }
  },

  resizeAll() {
    if (!this.mainChart) return;
    const mainEl = document.getElementById('tv-main-chart');
    if (mainEl && mainEl.clientWidth > 0 && mainEl.clientHeight > 0) {
      this.mainChart.resize(mainEl.clientWidth, mainEl.clientHeight);
    }
    const subMap = [
      [this.rsiChart, 'tv-rsi-chart'],
      [this.stochChart, 'tv-stoch-chart'],
      [this.macdChart, 'tv-macd-chart'],
      [this.cciChart, 'tv-cci-chart'],
      [this.atrChart, 'tv-atr-chart'],
      [this.willrChart, 'tv-willr-chart'],
      [this.mfiChart, 'tv-mfi-chart'],
      [this.cmfChart, 'tv-cmf-chart'],
      [this.rocChart, 'tv-roc-chart'],
      [this.obvChart, 'tv-obv-chart'],
      [this.adxChart, 'tv-adx-chart'],
      [this.cvdChart, 'tv-cvd-chart'],
      [this.pineChart, 'tv-pine-chart']
    ];
    subMap.forEach(([ch, id]) => {
      const el = document.getElementById(id);
      if (ch && el && el.clientWidth > 0 && el.clientHeight > 0) {
        ch.resize(el.clientWidth, el.clientHeight);
      }
    });
    for (let i = 1; i <= 3; i++) {
      const sec = this.secCharts[i];
      const el = document.getElementById('tv-sec-chart-' + i);
      if (sec && sec.chart && el && el.clientWidth > 0 && el.clientHeight > 0) {
        sec.chart.resize(el.clientWidth, el.clientHeight);
      }
    }
    this.renderKillzones();
    this.renderVolumeProfile();
    this.renderAutoSRZones();
    this.renderLiquidityHeatmap();
    this.renderSMCOverlay();
    this.renderProOverlays();
    this.renderTradeHandles();
  },

  applyChartTheme() {
    if (!this.mainChart) return;
    const p = this.getPalette();
    const bgOpt = this.getChartLayoutBg(p);
    const gridV = AppState.term.settings.gridVert !== false;
    const gridH = AppState.term.settings.gridHorz !== false;
    const leftVisible = Boolean(AppState.prefs.leftScaleVisible) || Boolean(AppState.term.compareSymbol && !AppState.term.compareHidden);
    const mainOpts = {
      layout: { background: bgOpt, textColor: p.text },
      grid: {
        vertLines: { color: p.grid, visible: gridV },
        horzLines: { color: p.grid, visible: gridH }
      },
      leftPriceScale: {
        visible: leftVisible,
        borderColor: p.border
      },
      rightPriceScale: {
        borderColor: p.border,
        mode: Number(AppState.term.settings.scaleMode),
        autoScale: AppState.prefs.scaleAuto !== false,
        invertScale: Boolean(AppState.prefs.invertScale),
        scaleMargins: { top: 0.08, bottom: 0.20 }
      },
      timeScale: {
        borderColor: p.border,
        rightOffset: Number(AppState.term.settings.rightOffset) || 8,
        barSpacing: Number(AppState.term.settings.barSpacing) || 8
      }
    };
    const subOpts = {
      layout: { background: { color: p.bg }, textColor: p.text },
      grid: {
        vertLines: { color: p.grid, visible: gridV },
        horzLines: { color: p.grid, visible: gridH }
      },
      rightPriceScale: {
        borderColor: p.border,
        mode: Number(AppState.term.settings.scaleMode),
        autoScale: AppState.prefs.scaleAuto !== false,
        scaleMargins: { top: 0.08, bottom: 0.20 }
      },
      timeScale: { borderColor: p.border }
    };
    this.mainChart.applyOptions(mainOpts);
    document.querySelector('.pane-1 .pane-canvas')?.classList.toggle('has-left-scale', leftVisible);
    if (this.rsiChart) this.rsiChart.applyOptions(subOpts);
    if (this.stochChart) this.stochChart.applyOptions(subOpts);
    if (this.macdChart) this.macdChart.applyOptions(subOpts);
    if (this.cciChart) this.cciChart.applyOptions(subOpts);
    if (this.atrChart) this.atrChart.applyOptions(subOpts);
    if (this.willrChart) this.willrChart.applyOptions(subOpts);
    if (this.mfiChart) this.mfiChart.applyOptions(subOpts);
    if (this.cmfChart) this.cmfChart.applyOptions(subOpts);
    if (this.rocChart) this.rocChart.applyOptions(subOpts);
    if (this.obvChart) this.obvChart.applyOptions(subOpts);
    if (this.adxChart) this.adxChart.applyOptions(subOpts);
    if (this.cvdChart) this.cvdChart.applyOptions(subOpts);
    if (this.pineChart) this.pineChart.applyOptions(subOpts);
    for (let i = 1; i <= 3; i++) {
      if (this.secCharts[i] && this.secCharts[i].chart) {
        this.secCharts[i].chart.applyOptions(mainOpts);
        this.secCharts[i].series.applyOptions({
          upColor: p.up,
          downColor: p.down,
          borderUpColor: p.up,
          borderDownColor: p.down,
          wickUpColor: p.up,
          wickDownColor: p.down
        });
      }
    }
    this.updateWatermark();
    this.rebuildSeries(true);
    this.renderDrawings();
  },

  syncScaleButtonsUI() {
    const mode = Number(AppState.term.settings.scaleMode) || 0;
    document.getElementById('btn-scale-pct')?.classList.toggle('active', mode === 2);
    document.getElementById('btn-scale-log')?.classList.toggle('active', mode === 1);
    document.getElementById('btn-scale-auto')?.classList.toggle('active', AppState.prefs.scaleAuto !== false);
    document.getElementById('btn-scale-invert')?.classList.toggle('active', Boolean(AppState.prefs.invertScale));
    document.getElementById('btn-scale-left')?.classList.toggle('active', Boolean(AppState.prefs.leftScaleVisible));
    document.getElementById('btn-session-breaks')?.classList.toggle('active', AppState.prefs.sessionBreaks !== false);
  },

  setScaleOption(kind) {
    if (!this.mainChart) return;
    if (kind === 'pct') {
      AppState.term.settings.scaleMode = Number(AppState.term.settings.scaleMode) === 2 ? 0 : 2;
    } else if (kind === 'log') {
      AppState.term.settings.scaleMode = Number(AppState.term.settings.scaleMode) === 1 ? 0 : 1;
    } else if (kind === 'auto') {
      AppState.prefs.scaleAuto = !(AppState.prefs.scaleAuto !== false);
      savePrefs();
    } else if (kind === 'invert') {
      AppState.prefs.invertScale = !Boolean(AppState.prefs.invertScale);
      savePrefs();
      showToast(AppState.prefs.invertScale ? 'Fiyat ölçeği ters çevrildi (Ters Ölçek).' : 'Normal fiyat ölçeğine dönüldü.', 'info');
    } else if (kind === 'left') {
      AppState.prefs.leftScaleVisible = !Boolean(AppState.prefs.leftScaleVisible);
      savePrefs();
      const vis = Boolean(AppState.prefs.leftScaleVisible) || Boolean(AppState.term.compareSymbol && !AppState.term.compareHidden);
      this.mainChart.priceScale('left').applyOptions({ visible: vis, borderColor: this.getPalette().border });
      document.querySelector('.pane-1 .pane-canvas')?.classList.toggle('has-left-scale', vis);
      this.syncScaleButtonsUI();
      showToast(AppState.prefs.leftScaleVisible ? 'Sol fiyat ekseni açıldı.' : 'Sol fiyat ekseni gizlendi.', 'info');
      return;
    }
    saveJSON(STORAGE_KEYS.SETTINGS, AppState.term.settings);
    const scaleOpts = {
      mode: Number(AppState.term.settings.scaleMode),
      autoScale: AppState.prefs.scaleAuto !== false,
      invertScale: Boolean(AppState.prefs.invertScale)
    };
    this.mainChart.priceScale('right').applyOptions(scaleOpts);
    for (let i = 1; i <= 3; i++) {
      if (this.secCharts[i] && this.secCharts[i].chart) {
        this.secCharts[i].chart.priceScale('right').applyOptions(scaleOpts);
      }
    }
    this.syncScaleButtonsUI();
    this.updateLegend(null);
  },

  fitTimeAxisOnly() {
    if (!this.mainChart) return;
    this.mainChart.timeScale().fitContent();
    showToast('Zaman ekseni tüm verilere sığdırıldı.', 'info');
  },

  toggleSessionBreaks() {
    AppState.prefs.sessionBreaks = !(AppState.prefs.sessionBreaks !== false);
    savePrefs();
    this.syncScaleButtonsUI();
    this.renderProOverlays();
    showToast(AppState.prefs.sessionBreaks ? 'Seans / gün ayracları açıldı.' : 'Seans ayracları gizlendi.', 'info');
  },

  toggleVisHiLo() {
    AppState.prefs.showVisHiLo = !(AppState.prefs.showVisHiLo !== false);
    savePrefs();
    this.renderProOverlays();
    showToast(AppState.prefs.showVisHiLo ? 'Görünür tepe/dip (Y/D) etiketleri açıldı.' : 'Görünür tepe/dip etiketleri gizlendi.', 'info');
  },

  toggleCountdown() {
    AppState.prefs.showCountdown = !(AppState.prefs.showCountdown !== false);
    savePrefs();
    this.updateBarCountdown();
    showToast(AppState.prefs.showCountdown ? 'Mum geri sayım sayacı açıldı.' : 'Mum geri sayım sayacı gizlendi.', 'info');
  },

  zoomChart(factor) {
    if (!this.mainChart) return;
    const ts = this.mainChart.timeScale();
    const rng = ts.getVisibleLogicalRange();
    if (!rng) return;
    const span = Math.max(10, rng.to - rng.from);
    const newSpan = Math.max(12, Math.min(600, span * factor));
    const rightAnchor = rng.to;
    ts.setVisibleLogicalRange({ from: rightAnchor - newSpan, to: rightAnchor });
  },

  resetChartScaleAndRange() {
    if (!this.mainChart) return;
    AppState.prefs.scaleAuto = true;
    AppState.prefs.invertScale = false;
    AppState.term.settings.scaleMode = 0;
    savePrefs();
    saveJSON(STORAGE_KEYS.SETTINGS, AppState.term.settings);
    this.mainChart.priceScale('right').applyOptions({ autoScale: true, mode: 0, invertScale: false, scaleMargins: { top: 0.08, bottom: 0.20 } });
    const bars = AppState.term.bars || [];
    if (bars.length > 108) {
      this.mainChart.timeScale().setVisibleLogicalRange({
        from: Math.max(0, bars.length - 105),
        to: bars.length + (Number(AppState.term.settings.rightOffset) || 8)
      });
    } else {
      this.mainChart.timeScale().fitContent();
    }
    for (let i = 1; i <= 3; i++) {
      if (this.secCharts[i] && this.secCharts[i].chart) {
        this.secCharts[i].chart.priceScale('right').applyOptions({ autoScale: true, mode: 0, invertScale: false });
        this.secCharts[i].chart.timeScale().fitContent();
      }
    }
    this.syncScaleButtonsUI();
    this.updateLegend(null);
    showToast('Grafik ölçeği ve görünüm sıfırlandı.', 'info');
  },

  cycleCrosshairMode(forced) {
    const order = ['Normal', 'Magnet', 'Hidden'];
    const cur = AppState.term.crosshairMode || 'Normal';
    const next = forced && order.includes(forced) ? forced : order[(order.indexOf(cur) + 1) % order.length];
    AppState.term.crosshairMode = next;
    const btn = document.getElementById('btn-crosshair-mode');
    const labels = { Normal: 'Cross: Normal', Magnet: 'Cross: Mıknatıs', Hidden: 'Cross: Gizli' };
    if (btn) {
      btn.textContent = labels[next] || 'Cross: Normal';
      btn.classList.toggle('active', next !== 'Hidden');
    }
    if (this.mainChart) {
      const p = this.getPalette();
      const cm = window.LightweightCharts?.CrosshairMode || { Normal: 0, Magnet: 1 };
      const isHidden = next === 'Hidden';
      this.mainChart.applyOptions({
        crosshair: {
          mode: next === 'Magnet' ? (cm.Magnet ?? 1) : (cm.Normal ?? 0),
          vertLine: { visible: !isHidden, color: p.crosshair, labelBackgroundColor: '#2962ff' },
          horzLine: { visible: !isHidden, color: p.crosshair, labelBackgroundColor: '#2962ff' }
        }
      });
    }
    showToast(`Crosshair modu: ${next === 'Magnet' ? 'Mıknatıs' : next === 'Hidden' ? 'Gizli' : 'Normal'}`, 'info');
  },

  closeAllFixedPopovers(exceptEl = null) {
    document.querySelectorAll('.dropdown-menu.fixed-popover.open, .term-nav-menu.open, #goto-date-popover.open').forEach(el => {
      if (el !== exceptEl) el.classList.remove('open');
    });
    if (!exceptEl || exceptEl.id !== 'term-nav-menu') {
      document.getElementById('term-nav-wrap')?.classList.remove('open');
    }
  },

  openFixedPopover(anchorBtn, menuEl, opts = {}) {
    if (!anchorBtn || !menuEl) return;
    const willOpen = !menuEl.classList.contains('open');
    this.closeDrawingFlyouts?.();
    this.closeContextMenu?.();
    this.closeAllFixedPopovers(menuEl);
    if (!willOpen) {
      menuEl.classList.remove('open');
      if (menuEl.id === 'term-nav-menu') document.getElementById('term-nav-wrap')?.classList.remove('open');
      return;
    }
    if (!menuEl._ownerParent && menuEl.parentElement) {
      menuEl._ownerParent = menuEl.parentElement;
    }
    if (menuEl.parentElement !== document.body && (menuEl.classList.contains('fixed-popover') || menuEl.id === 'term-nav-menu' || menuEl.id === 'goto-date-popover')) {
      document.body.appendChild(menuEl);
    }
    menuEl.classList.add('open');
    if (menuEl.id === 'term-nav-menu') {
      document.getElementById('term-nav-wrap')?.classList.add('open');
    }
    const rect = anchorBtn.getBoundingClientRect();
    const mw = Math.min(window.innerWidth - 16, menuEl.offsetWidth || 240);
    const mh = Math.min(480, menuEl.offsetHeight || menuEl.scrollHeight || 260);
    const left = Math.max(8, Math.min(window.innerWidth - mw - 8, rect.left));
    let top;
    if (opts.preferAbove) {
      top = rect.top - mh - 6;
      if (top < 42) top = Math.min(window.innerHeight - mh - 8, rect.bottom + 6);
    } else {
      top = Math.min(window.innerHeight - mh - 8, rect.bottom + 6);
    }
    top = Math.max(8, top);
    menuEl.style.left = Math.round(left) + 'px';
    menuEl.style.top = Math.round(top) + 'px';
    menuEl.style.right = 'auto';
    menuEl.style.bottom = 'auto';
  },

  renderPinnedTFBar() {
    const bar = document.getElementById('term-timeframes');
    if (!bar) return;
    const defaults = [
      { tf: '1m', label: '1dk' },
      { tf: '5m', label: '5dk' },
      { tf: '15m', label: '15dk' },
      { tf: '1h', label: '1sa' },
      { tf: '4h', label: '4sa' },
      { tf: '1d', label: '1G' },
      { tf: '1w', label: '1H' }
    ];
    const extras = [
      { tf: '3m', label: '3dk' },
      { tf: '30m', label: '30dk' },
      { tf: '2h', label: '2sa' },
      { tf: '6h', label: '6sa' },
      { tf: '12h', label: '12sa' },
      { tf: '1M', label: '1A' }
    ];
    const customArr = (AppState.prefs.customTFs || []).map(raw => {
      const p = parseCustomTimeframe(raw);
      return p ? { tf: p.tf, label: p.label, custom: true } : null;
    }).filter(Boolean);
    const allExtras = [...extras];
    customArr.forEach(c => {
      if (!allExtras.some(e => e.tf === c.tf) && !defaults.some(d => d.tf === c.tf)) {
        allExtras.push(c);
      }
    });
    const pinned = AppState.prefs.pinnedTFs || [];
    const wrap = bar.querySelector('.tf-extra-wrap');
    bar.querySelectorAll('.tf-btn[data-tf]').forEach(b => b.remove());

    const activeList = [...defaults, ...allExtras.filter(e => pinned.includes(e.tf))];
    if (!activeList.some(item => item.tf === AppState.term.interval)) {
      const parsedCur = parseCustomTimeframe(AppState.term.interval);
      if (parsedCur) activeList.push({ tf: parsedCur.tf, label: parsedCur.label, temp: true });
    }
    activeList.forEach(item => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'tf-btn' + (AppState.term.interval === item.tf ? ' active' : '');
      b.setAttribute('data-tf', item.tf);
      b.textContent = item.label;
      b.addEventListener('click', () => {
        const paneIdx = AppState.term.activePaneIdx;
        if (paneIdx > 0 && AppState.term.layout !== '1') {
          AppState.term.panes[paneIdx].interval = item.tf;
          if (this.secCharts[paneIdx]) {
            this.secCharts[paneIdx].loadedKey = '';
            this.loadSecondaryPaneData(paneIdx);
          }
          this.updatePaneLabels();
          return;
        }
        AppState.term.interval = item.tf;
        this.loadActiveSymbol();
      });
      bar.insertBefore(b, wrap);
    });

    const listEl = document.getElementById('tf-extra-list');
    if (listEl) {
      listEl.innerHTML = allExtras.map(item => {
        const isPin = pinned.includes(item.tf);
        return `
          <div class="tf-extra-row">
            <button type="button" class="ind-option" data-tf-pick="${item.tf}" style="flex:1;padding:5px 8px;">
              <span>${item.label}</span>
              <span class="muted-tag">${item.tf}</span>
            </button>
            <button type="button" class="tf-pin-btn ${isPin ? 'pinned' : ''}" data-tf-pin="${item.tf}" title="Üst çubuğa sabitle">${isPin ? '★' : '☆'}</button>
            ${item.custom ? `<button type="button" class="tf-pin-btn" data-tf-del="${item.tf}" title="Özel periyodu sil" style="color:var(--down);">✕</button>` : ''}
          </div>
        `;
      }).join('');
      listEl.querySelectorAll('[data-tf-pick]').forEach(btn => {
        btn.addEventListener('click', () => {
          AppState.term.interval = btn.getAttribute('data-tf-pick');
          document.getElementById('tf-extra-menu')?.classList.remove('open');
          this.loadActiveSymbol();
        });
      });
      listEl.querySelectorAll('[data-tf-pin]').forEach(btn => {
        btn.addEventListener('click', e => {
          e.stopPropagation();
          const tf = btn.getAttribute('data-tf-pin');
          const arr = AppState.prefs.pinnedTFs || [];
          if (arr.includes(tf)) AppState.prefs.pinnedTFs = arr.filter(x => x !== tf);
          else arr.push(tf);
          savePrefs();
          this.renderPinnedTFBar();
        });
      });
      listEl.querySelectorAll('[data-tf-del]').forEach(btn => {
        btn.addEventListener('click', e => {
          e.stopPropagation();
          const tf = btn.getAttribute('data-tf-del');
          AppState.prefs.customTFs = (AppState.prefs.customTFs || []).filter(x => x !== tf);
          AppState.prefs.pinnedTFs = (AppState.prefs.pinnedTFs || []).filter(x => x !== tf);
          savePrefs();
          this.renderPinnedTFBar();
        });
      });
    }
  },

  addCustomTimeframe(val, unit = 'm') {
    const n = Math.max(1, Math.min(365, Math.round(Number(val) || 0)));
    const parsed = parseCustomTimeframe(`${n}${unit}`);
    if (!parsed) {
      showToast('Geçersiz özel zaman dilimi.', 'error');
      return;
    }
    if (!Array.isArray(AppState.prefs.customTFs)) AppState.prefs.customTFs = [];
    if (!AppState.prefs.customTFs.includes(parsed.tf)) AppState.prefs.customTFs.push(parsed.tf);
    if (!Array.isArray(AppState.prefs.pinnedTFs)) AppState.prefs.pinnedTFs = [];
    if (!AppState.prefs.pinnedTFs.includes(parsed.tf)) AppState.prefs.pinnedTFs.push(parsed.tf);
    savePrefs();
    AppState.term.interval = parsed.tf;
    document.getElementById('tf-extra-menu')?.classList.remove('open');
    this.renderPinnedTFBar();
    this.loadActiveSymbol();
    showToast(`Özel zaman dilimi eklendi: ${parsed.label}`, 'success');
    return true;
  },

  teardownStreams() {
    this.wsSessionId += 1;
    if (this.ws) {
      try {
        this.ws.onopen = null;
        this.ws.onmessage = null;
        this.ws.onerror = null;
        this.ws.onclose = null;
        this.ws.close();
      } catch {}
      this.ws = null;
    }
    if (this.sampleTimer) {
      clearInterval(this.sampleTimer);
      this.sampleTimer = null;
    }
    if (this.clockTimer) {
      clearInterval(this.clockTimer);
      this.clockTimer = null;
    }
    if (AppState.term.replay.timer) {
      clearInterval(AppState.term.replay.timer);
      AppState.term.replay.timer = null;
      AppState.term.replay.playing = false;
      const playBtn = document.getElementById('replay-play-btn');
      if (playBtn) playBtn.textContent = '▶ Oynat';
    }
  },

  setLayout(layout) {
    AppState.term.layout = String(layout);
    AppState.term.maximizedPane = null;
    const grid = document.getElementById('chart-grid');
    grid.classList.remove('has-maximized');
    grid.querySelectorAll('.chart-pane').forEach(p => p.classList.remove('maximized'));
    grid.setAttribute('data-layout', AppState.term.layout);
    if (layout === '1') {
      this.setActivePane(0);
    }
    this.updatePaneLabels();
    requestAnimationFrame(() => {
      this.resizeAll();
      if (layout === '2' || layout === '2v') {
        this.ensureSecondaryPane(1);
      } else if (layout === '3') {
        this.ensureSecondaryPane(1);
        this.ensureSecondaryPane(2);
      } else if (layout === '4') {
        this.ensureSecondaryPane(1);
        this.ensureSecondaryPane(2);
        this.ensureSecondaryPane(3);
      }
      this.resizeAll();
      this.renderDrawings();
      setTimeout(() => {
        this.resizeAll();
        this.renderDrawings();
      }, 120);
    });
    if (!this._loadingWs) this.markWorkspaceDirty(true);
  },

  toggleMaximizePane(idx) {
    const grid = document.getElementById('chart-grid');
    if (!grid) return;
    if (AppState.term.maximizedPane === idx) {
      AppState.term.maximizedPane = null;
      grid.classList.remove('has-maximized');
      grid.querySelectorAll('.chart-pane').forEach(p => p.classList.remove('maximized'));
    } else {
      AppState.term.maximizedPane = idx;
      grid.classList.add('has-maximized');
      grid.querySelectorAll('.chart-pane').forEach(p => {
        p.classList.toggle('maximized', Number(p.getAttribute('data-pane-idx')) === idx);
      });
      if (idx > 0) this.ensureSecondaryPane(idx);
    }
    requestAnimationFrame(() => {
      this.resizeAll();
      this.renderDrawings();
    });
  },

  openContextMenu(clientX, clientY, price) {
    const menu = document.getElementById('chart-context-menu');
    if (!menu) return;
    const asset = DataLayer.findAsset(AppState.term.symbol);
    AppState.term.ctxMenuPrice = price;
    document.getElementById('ctx-price-val').textContent = price !== null ? formatPrice(price, asset.decimals) : '--';
    const selDraw = this.getSelectedDrawing();
    const ctxDrwAlert = document.getElementById('ctx-drawing-alert-btn');
    if (ctxDrwAlert) {
      const canAlert = selDraw && ['trendline', 'ray', 'hline', 'hray', 'rect', 'pricerange', 'regchannel'].includes(selDraw.type);
      ctxDrwAlert.style.display = canAlert ? 'flex' : 'none';
    }
    menu.classList.add('open');
    const cx = Number.isFinite(clientX) ? clientX : 120;
    const cy = Number.isFinite(clientY) ? clientY : 120;
    const mw = menu.offsetWidth || 244;
    const mh = menu.offsetHeight || 240;
    const left = Math.max(8, Math.min(window.innerWidth - mw - 8, cx));
    const top = Math.max(8, Math.min(window.innerHeight - mh - 8, cy));
    menu.style.left = left + 'px';
    menu.style.top = top + 'px';
  },

  closeContextMenu() {
    document.getElementById('chart-context-menu')?.classList.remove('open');
  },

  setActivePane(idx) {
    AppState.term.activePaneIdx = idx;
    document.querySelectorAll('#chart-grid .chart-pane').forEach(p => {
      p.classList.toggle('active-pane', Number(p.getAttribute('data-pane-idx')) === idx);
    });
  },

  populatePaneSymbolSelects() {
    if (this._paneSymsPopulated) return;
    const assets = DataLayer.getAllAssets();
    const catNames = { crypto: 'Kripto', forex: 'Forex', stock: 'Hisse', index: 'Endeks', commodity: 'Emtia' };
    const groups = {};
    assets.forEach(a => {
      const cat = a.category || 'other';
      if (!groups[cat]) groups[cat] = [];
      groups[cat].push(a);
    });
    const optsHtml = Object.keys(groups).map(cat => `
      <optgroup label="${catNames[cat] || cat}">
        ${groups[cat].map(a => `<option value="${a.symbol}">${a.symbol}</option>`).join('')}
      </optgroup>
    `).join('');
    document.querySelectorAll('.pane-mini-select[data-pane-sym]').forEach(sel => {
      const cur = sel.value;
      sel.innerHTML = optsHtml;
      if (cur) sel.value = cur;
    });
    this._paneSymsPopulated = true;
  },

  updatePaneLabels() {
    this.populatePaneSymbolSelects();
    AppState.term.panes[0] = {
      symbol: AppState.term.symbol,
      interval: AppState.term.interval,
      chartType: AppState.term.chartType || 'candlestick',
      ind: 'none'
    };
    for (let i = 0; i < 4; i++) {
      const el = document.getElementById('pane-label-' + i);
      const cfg = AppState.term.panes[i];
      if (el && cfg) el.textContent = `${cfg.symbol} · ${cfg.interval}`;
      const unitEl = document.getElementById('pane-unit-' + i);
      const asset = cfg ? DataLayer.findAsset(cfg.symbol) : null;
      if (unitEl && cfg) {
        unitEl.textContent = i === 0 ? this.getDisplayCurrencyInfo(asset).unit : getAssetUnit(asset);
      }
      if (i > 0 && cfg) {
        const symSel = document.querySelector(`.pane-mini-select[data-pane-sym="${i}"]`);
        if (symSel && symSel.value !== cfg.symbol) symSel.value = cfg.symbol;
        const tfSel = document.querySelector(`.pane-mini-select[data-pane-tf="${i}"]`);
        if (tfSel && tfSel.value !== cfg.interval) tfSel.value = cfg.interval;
        const typeSel = document.querySelector(`.pane-mini-select[data-pane-type="${i}"]`);
        if (typeSel && typeSel.value !== (cfg.chartType || 'candlestick')) typeSel.value = cfg.chartType || 'candlestick';
        const indSel = document.querySelector(`.pane-mini-select[data-pane-ind="${i}"]`);
        if (indSel && indSel.value !== (cfg.ind || 'none')) indSel.value = cfg.ind || 'none';
        const pricePill = document.getElementById('pane-price-' + i);
        if (pricePill && asset) {
          const live = asset.isLive ? DataLayer.liveCryptoMap[asset.symbol] : null;
          const px = live && live.price ? live.price : asset.price;
          const chg = live && Number.isFinite(live.changePct) ? live.changePct : asset.changePct;
          pricePill.textContent = `${formatPrice(px, asset.decimals)} (${formatPct(chg)})`;
          pricePill.classList.toggle('positive', chg >= 0);
          pricePill.classList.toggle('negative', chg < 0);
        }
      }
    }
    this.renderChartTabs();
  },

  renderChartTabs() {
    const listEl = document.getElementById('chart-tabs-list');
    if (!listEl || !AppState.prefs) return;
    if (!Array.isArray(AppState.prefs.chartTabs) || !AppState.prefs.chartTabs.length) {
      AppState.prefs.chartTabs = [{ id: 'tab-1', symbol: AppState.term.symbol, interval: AppState.term.interval, chartType: AppState.term.chartType }];
      AppState.prefs.activeChartTabId = 'tab-1';
    }
    const activeId = AppState.prefs.activeChartTabId;
    listEl.innerHTML = AppState.prefs.chartTabs.map(tab => {
      const isAct = tab.id === activeId;
      return `
        <div class="chart-tab-item ${isAct ? 'active' : ''}" data-chart-tab-id="${escapeHtml(tab.id)}">
          <span class="mono">${escapeHtml(tab.symbol)} · ${escapeHtml(tab.interval)}</span>
          ${AppState.prefs.chartTabs.length > 1 ? `<button type="button" class="chart-tab-close" data-close-chart-tab="${escapeHtml(tab.id)}" title="Sekmeyi Kapat">✕</button>` : ''}
        </div>
      `;
    }).join('');
    listEl.querySelectorAll('[data-chart-tab-id]').forEach(el => {
      el.addEventListener('click', e => {
        if (e.target.closest('[data-close-chart-tab]')) return;
        this.switchChartTab(el.getAttribute('data-chart-tab-id'));
      });
    });
    listEl.querySelectorAll('[data-close-chart-tab]').forEach(btn => {
      btn.addEventListener('click', e => {
        e.stopPropagation();
        this.closeChartTab(btn.getAttribute('data-close-chart-tab'));
      });
    });
  },

  syncActiveTabMeta() {
    if (!AppState.prefs || !Array.isArray(AppState.prefs.chartTabs)) return;
    const active = AppState.prefs.chartTabs.find(t => t.id === AppState.prefs.activeChartTabId);
    if (active) {
      active.symbol = AppState.term.symbol;
      active.interval = AppState.term.interval;
      active.chartType = AppState.term.chartType || 'candlestick';
      savePrefs();
    }
  },

  switchChartTab(id) {
    const tab = (AppState.prefs?.chartTabs || []).find(t => t.id === id);
    if (!tab) return;
    AppState.prefs.activeChartTabId = id;
    savePrefs();
    AppState.term.activePaneIdx = 0;
    this.setActivePane(0);
    AppState.term.symbol = tab.symbol || 'BTCUSDT';
    AppState.term.interval = tab.interval || '15m';
    AppState.term.chartType = tab.chartType || 'candlestick';
    const typeSel = document.getElementById('chart-type-select');
    if (typeSel) typeSel.value = AppState.term.chartType;
    this.loadActiveSymbol();
  },

  addChartTab() {
    if (!AppState.prefs) return;
    if (!Array.isArray(AppState.prefs.chartTabs)) AppState.prefs.chartTabs = [];
    if (AppState.prefs.chartTabs.length >= 8) {
      showToast('En fazla 8 grafik sekmesi açılabilir.', 'info');
      return;
    }
    const candidates = ['SOLUSDT', 'NVDA', 'XAUUSD', 'XU100', 'EURUSD', 'BTCUSDT', 'ETHUSDT'];
    const used = new Set(AppState.prefs.chartTabs.map(t => t.symbol));
    const nextSym = candidates.find(s => !used.has(s)) || AppState.term.symbol;
    const newTab = {
      id: 'tab-' + Date.now(),
      symbol: nextSym,
      interval: AppState.term.interval || '15m',
      chartType: 'candlestick'
    };
    AppState.prefs.chartTabs.push(newTab);
    savePrefs();
    this.switchChartTab(newTab.id);
  },

  closeChartTab(id) {
    if (!AppState.prefs || !Array.isArray(AppState.prefs.chartTabs) || AppState.prefs.chartTabs.length <= 1) return;
    const idx = AppState.prefs.chartTabs.findIndex(t => t.id === id);
    if (idx === -1) return;
    AppState.prefs.chartTabs.splice(idx, 1);
    if (AppState.prefs.activeChartTabId === id) {
      const next = AppState.prefs.chartTabs[Math.max(0, idx - 1)];
      AppState.prefs.activeChartTabId = next.id;
      savePrefs();
      this.switchChartTab(next.id);
      return;
    }
    savePrefs();
    this.renderChartTabs();
  },

  renderWorkspaceMenu() {
    const nameEl = document.getElementById('workspace-active-name');
    if (nameEl) nameEl.textContent = AppState.activeWorkspaceName || 'Supercharts';
    const listEl = document.getElementById('ws-presets-list');
    if (!listEl) return;
    listEl.innerHTML = AppState.workspaces.map(ws => `
      <div class="ws-item">
        <button type="button" class="ws-item-btn" data-ws-load="${ws.id}">
          <span>${escapeHtml(ws.name)}</span>
          <span class="ws-item-sub mono">${ws.symbol} · ${ws.interval} · ${ws.layout === '4' ? '2×2' : ws.layout === '2' ? '2×1' : ws.layout === '2v' ? '1×2' : ws.layout === '3' ? '1+2' : '1×1'}</span>
        </button>
        ${ws.id !== 'ws-default' ? `<button type="button" class="btn btn-secondary" style="padding:2px 6px;font-size:10.5px;" data-ws-del="${ws.id}" title="Sil">✕</button>` : ''}
      </div>
    `).join('');

    listEl.querySelectorAll('[data-ws-load]').forEach(btn => {
      btn.addEventListener('click', () => this.loadWorkspacePreset(btn.getAttribute('data-ws-load')));
    });
    listEl.querySelectorAll('[data-ws-del]').forEach(btn => {
      btn.addEventListener('click', e => {
        e.stopPropagation();
        this.deleteWorkspacePreset(btn.getAttribute('data-ws-del'));
      });
    });
  },

  saveCurrentWorkspace(name) {
    const clean = (name || '').trim();
    if (!clean) {
      showToast('Çalışma alanı adı girin.', 'error');
      return;
    }
    const existingIdx = AppState.workspaces.findIndex(w => w.id !== 'ws-default' && w.name.toLowerCase() === clean.toLowerCase());
    const preset = {
      id: existingIdx !== -1 ? AppState.workspaces[existingIdx].id : ('ws-' + Date.now()),
      name: clean,
      symbol: AppState.term.symbol,
      interval: AppState.term.interval,
      chartType: AppState.term.chartType,
      layout: AppState.term.layout,
      indicators: Array.from(AppState.term.indicators),
      mutedInds: [...(AppState.prefs.mutedInds || [])],
      scaleMode: AppState.term.settings.scaleMode,
      candlePalette: AppState.term.settings.candlePalette,
      timezone: AppState.term.settings.timezone,
      panes: JSON.parse(JSON.stringify(AppState.term.panes)),
      rightRailTab: AppState.term.rightRailTab,
      rightDockOpen: AppState.term.rightDockOpen
    };
    if (existingIdx !== -1) {
      AppState.workspaces[existingIdx] = preset;
    } else {
      AppState.workspaces.unshift(preset);
    }
    AppState.activeWorkspaceName = clean;
    saveJSON(STORAGE_KEYS.WORKSPACES, AppState.workspaces);
    if (FirebaseBridge.isVerifiedSession() && FirebaseBridge.currentUser) {
      FirebaseBridge.saveWorkspace(FirebaseBridge.currentUser.uid, preset);
    }
    this.renderWorkspaceMenu();
    this.markWorkspaceDirty(false);
    document.getElementById('workspace-menu')?.classList.remove('open');
    const inp = document.getElementById('ws-name-input');
    if (inp) inp.value = '';
    showToast(existingIdx !== -1 ? `"${clean}" çalışma alanı güncellendi.` : `"${clean}" çalışma alanı kaydedildi.`, 'success');
  },

  loadWorkspacePreset(id) {
    const ws = AppState.workspaces.find(w => w.id === id);
    if (!ws) return;
    this._loadingWs = true;
    AppState.activeWorkspaceName = ws.name;
    AppState.term.symbol = ws.symbol || 'BTCUSDT';
    AppState.term.interval = ws.interval || '15m';
    AppState.term.chartType = ws.chartType || 'candlestick';
    AppState.term.indicators = new Set(ws.indicators || ['sma20', 'volume']);
    if (Array.isArray(ws.mutedInds)) {
      AppState.prefs.mutedInds = [...ws.mutedInds];
      savePrefs();
    }
    if (ws.scaleMode !== undefined) AppState.term.settings.scaleMode = Number(ws.scaleMode);
    if (ws.candlePalette) AppState.term.settings.candlePalette = ws.candlePalette;
    if (ws.timezone) AppState.term.settings.timezone = ws.timezone;
    saveJSON(STORAGE_KEYS.SETTINGS, AppState.term.settings);
    if (Array.isArray(ws.panes) && ws.panes.length === 4) {
      AppState.term.panes = JSON.parse(JSON.stringify(ws.panes));
    }
    const typeSel = document.getElementById('chart-type-select');
    if (typeSel) typeSel.value = AppState.term.chartType;
    const laySel = document.getElementById('layout-select');
    if (laySel) laySel.value = ws.layout || '1';
    this.applyChartTheme();
    this.syncScaleButtonsUI();
    this.setLayout(ws.layout || '1');
    if (ws.rightRailTab) {
      AppState.term.rightDockOpen = !ws.rightDockOpen;
      this.setRightRailTab(ws.rightRailTab, false);
    }
    this.loadActiveSymbol();
    this.renderWorkspaceMenu();
    this.markWorkspaceDirty(false);
    this._loadingWs = false;
    document.getElementById('workspace-menu')?.classList.remove('open');
    showToast(`"${ws.name}" yüklendi.`, 'info');
  },

  deleteWorkspacePreset(id) {
    AppState.workspaces = AppState.workspaces.filter(w => w.id !== id);
    saveJSON(STORAGE_KEYS.WORKSPACES, AppState.workspaces);
    if (FirebaseBridge.isVerifiedSession() && FirebaseBridge.currentUser) {
      FirebaseBridge.deleteWorkspace(FirebaseBridge.currentUser.uid, id);
    }
    this.renderWorkspaceMenu();
    showToast('Çalışma alanı önayarı silindi.');
  },

  resetWorkspaceDefault() {
    AppState.activeWorkspaceName = 'Supercharts';
    this.loadWorkspacePreset('ws-default');
  },

  exportWorkspaceJSON() {
    const bundle = {
      version: 3,
      exportedAt: new Date().toISOString(),
      activeWorkspaceName: AppState.activeWorkspaceName,
      symbol: AppState.term.symbol,
      interval: AppState.term.interval,
      chartType: AppState.term.chartType,
      layout: AppState.term.layout,
      indicators: Array.from(AppState.term.indicators),
      panes: AppState.term.panes,
      drawingsBySymbol: AppState.term.drawingsBySymbol,
      workspaces: AppState.workspaces,
      settings: AppState.term.settings
    };
    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `apexchart-workspace-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast('Çalışma alanı ve çizimler JSON olarak dışa aktarıldı.', 'success');
  },

  importWorkspaceJSON(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const data = JSON.parse(String(reader.result || '{}'));
        if (Array.isArray(data.workspaces) && data.workspaces.length) {
          AppState.workspaces = data.workspaces;
          saveJSON(STORAGE_KEYS.WORKSPACES, AppState.workspaces);
        }
        if (data.drawingsBySymbol && typeof data.drawingsBySymbol === 'object') {
          AppState.term.drawingsBySymbol = data.drawingsBySymbol;
          this.saveDrawings();
        }
        if (data.symbol) AppState.term.symbol = data.symbol;
        if (data.interval) AppState.term.interval = data.interval;
        if (data.chartType) AppState.term.chartType = data.chartType;
        if (Array.isArray(data.indicators)) AppState.term.indicators = new Set(data.indicators);
        if (Array.isArray(data.panes) && data.panes.length === 4) AppState.term.panes = data.panes;
        if (data.layout) this.setLayout(data.layout);
        this.loadActiveSymbol();
        this.renderWorkspaceMenu();
        this.renderObjectTree();
        showToast('Çalışma alanı JSON yedeği içe aktarıldı.', 'success');
      } catch {
        showToast('Geçersiz JSON çalışma alanı dosyası.', 'error');
      }
    };
    reader.readAsText(file);
  },

  createShareLink() {
    try {
      const payload = {
        v: 1,
        symbol: AppState.term.symbol,
        interval: AppState.term.interval,
        chartType: AppState.term.chartType,
        indicators: Array.from(AppState.term.indicators).slice(0, 12),
        drawings: (this.getActiveDrawings() || []).slice(-25)
      };
      const json = JSON.stringify(payload);
      const b64 = btoa(unescape(encodeURIComponent(json))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
      const url = `${window.location.origin}/#share=${b64}`;
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        navigator.clipboard.writeText(url).then(() => {
          showToast('Paylaşılabilir analiz bağlantısı panoya kopyalandı.', 'success');
        }).catch(() => {
          showToast('Bağlantı oluşturuldu (adres çubuğuna yazıldı).', 'info');
        });
      } else {
        showToast('Paylaşılabilir analiz bağlantısı oluşturuldu.', 'success');
      }
      return url;
    } catch {
      showToast('Paylaşım bağlantısı oluşturulamadı.', 'error');
      return '';
    }
  },

  applySharedSnapshot(encoded) {
    if (!encoded || typeof encoded !== 'string') return false;
    try {
      const padLen = (4 - (encoded.length % 4)) % 4;
      const b64 = encoded.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat(padLen);
      const json = decodeURIComponent(escape(atob(b64)));
      const data = JSON.parse(json);
      if (!data || typeof data !== 'object') return false;
      const validTf = ['1m', '3m', '5m', '15m', '30m', '45m', '1h', '2h', '4h', '6h', '8h', '12h', '1d', '1w', '1M'];
      const validTypes = ['candlestick', 'hollow', 'bar', 'highlow', 'line', 'stepline', 'area', 'baseline', 'heikin', 'renko', 'kagi', 'range', 'pnf', 'linebreak'];
      const knownAsset = DataLayer.ALL_ASSETS.some(a => a.symbol === data.symbol);
      if (knownAsset) AppState.term.symbol = data.symbol;
      if (validTf.includes(data.interval) || parseCustomTimeframe(data.interval)) AppState.term.interval = data.interval;
      if (validTypes.includes(data.chartType)) AppState.term.chartType = data.chartType;
      if (Array.isArray(data.indicators)) {
        AppState.term.indicators = new Set(data.indicators.filter(x => typeof x === 'string').slice(0, 12));
      }
      if (Array.isArray(data.drawings)) {
        const cleanDraws = data.drawings.filter(d => d && typeof d === 'object' && d.type && d.p1 && Number.isFinite(Number(d.p1.price))).slice(0, 25);
        AppState.term.drawingsBySymbol[AppState.term.symbol] = cleanDraws;
        this.saveDrawings();
      }
      if (Array.isArray(AppState.term.panes) && AppState.term.panes[0]) {
        AppState.term.panes[0].symbol = AppState.term.symbol;
        AppState.term.panes[0].interval = AppState.term.interval;
        AppState.term.panes[0].chartType = AppState.term.chartType;
      }
      return true;
    } catch {
      return false;
    }
  },

  promotePaneToMain(idx) {
    const cfg = AppState.term.panes[idx];
    if (!cfg) return;
    const prevMain = { symbol: AppState.term.symbol, interval: AppState.term.interval };
    AppState.term.symbol = cfg.symbol;
    AppState.term.interval = cfg.interval;
    AppState.term.panes[idx] = prevMain;
    AppState.term.activePaneIdx = 0;
    this.setActivePane(0);
    if (this.secCharts[idx]) {
      this.secCharts[idx].loadedKey = '';
      this.loadSecondaryPaneData(idx);
    }
    this.loadActiveSymbol();
    showToast(`${cfg.symbol} ana grafiğe alındı.`, 'info');
  },

  updateQuickTradePrices(asset) {
    if (!asset) asset = DataLayer.findAsset(AppState.term.symbol);
    if (!asset) return;
    const quote = PaperBroker.getQuickQuote(asset.symbol);
    const sEl = document.getElementById('qt-sell-px');
    const bEl = document.getElementById('qt-buy-px');
    const spEl = document.getElementById('qt-spread');
    if (sEl) sEl.textContent = formatPrice(quote.bid, quote.decimals);
    if (bEl) bEl.textContent = formatPrice(quote.ask, quote.decimals);
    if (spEl) spEl.textContent = formatPrice(quote.spread, quote.decimals);
    PaperBroker.updateRightTicketUI();
  },

  refreshHeaderStats(asset) {
    if (!asset) asset = DataLayer.findAsset(AppState.term.symbol);
    if (!asset) return;
    const lastBar = AppState.term.bars.length ? AppState.term.bars[AppState.term.bars.length - 1] : null;
    const liveEntry = asset.isLive ? DataLayer.liveCryptoMap[asset.symbol] : null;
    const rawPrice = (liveEntry && liveEntry.price)
      ? liveEntry.price
      : (lastBar ? lastBar.close : asset.price);
    const ccy = this.getDisplayCurrencyInfo(asset);
    const f = ccy.factor;

    document.getElementById('term-active-symbol').textContent = asset.symbol;
    document.getElementById('term-price').textContent = formatPrice(rawPrice * f, asset.decimals);
    const chgEl = document.getElementById('term-chg');
    chgEl.textContent = formatPct(asset.changePct);
    chgEl.className = 'mono ' + (asset.changePct >= 0 ? 'positive' : 'negative');
    document.getElementById('term-high').textContent = formatPrice(asset.high * f, asset.decimals);
    document.getElementById('term-low').textContent = formatPrice(asset.low * f, asset.decimals);
    document.getElementById('term-vol').textContent = formatCompact(asset.volume);
    this.updateQuickTradePrices(asset);
    this.renderSymbolDetail(asset);
    this.syncSymbolStarBtn();
  },

  async ensureSecondaryPane(idx) {
    this.populatePaneSymbolSelects();
    const container = document.getElementById('tv-sec-chart-' + idx);
    if (!container || container.clientWidth === 0 || container.clientHeight === 0) return;
    const p = this.getPalette();
    const tzMode = AppState.term.settings.timezone || 'local';
    if (!this.secCharts[idx]) {
      const chart = LightweightCharts.createChart(container, {
        layout: { background: { color: p.bg }, textColor: p.text, fontFamily: "'JetBrains Mono', monospace", fontSize: 10 },
        localization: {
          locale: tzMode === 'local' ? 'tr-TR' : 'en-GB',
          timeFormatter: t => formatChartAxisTime(t, tzMode)
        },
        grid: {
          vertLines: { color: p.grid, visible: AppState.term.settings.gridLines },
          horzLines: { color: p.grid, visible: AppState.term.settings.gridLines }
        },
        rightPriceScale: {
          borderColor: p.border,
          mode: Number(AppState.term.settings.scaleMode),
          autoScale: AppState.prefs.scaleAuto !== false,
          scaleMargins: { top: 0.08, bottom: 0.14 }
        },
        timeScale: {
          borderColor: p.border,
          timeVisible: true,
          secondsVisible: false,
          rightOffset: 6,
          barSpacing: 6,
          minBarSpacing: 3
        }
      });
      const series = chart.addCandlestickSeries({
        upColor: p.up,
        downColor: p.down,
        borderUpColor: p.up,
        borderDownColor: p.down,
        wickUpColor: p.up,
        wickDownColor: p.down
      });
      this.secCharts[idx] = { chart, series, loadedKey: '', fullBars: [], plotBars: [] };

      chart.subscribeCrosshairMove(param => {
        const secRef = this.secCharts[idx];
        const ohlcEl = document.getElementById('pane-ohlc-' + idx);
        if (ohlcEl && secRef?.plotBars?.length) {
          if (param && param.time) {
            const b = findNearestBarForTime(secRef.plotBars, param.time);
            const asset = DataLayer.findAsset(AppState.term.panes[idx]?.symbol);
            const dec = asset ? asset.decimals : 2;
            if (b) {
              const chg = b.open ? ((b.close - b.open) / b.open) * 100 : 0;
              ohlcEl.textContent = `A:${formatPrice(b.open, dec)} K:${formatPrice(b.close, dec)} (${chg >= 0 ? '+' : ''}${chg.toFixed(2)}%)`;
              ohlcEl.classList.toggle('positive', chg >= 0);
              ohlcEl.classList.toggle('negative', chg < 0);
            }
          } else {
            ohlcEl.textContent = '';
          }
        }
        this.syncCrosshairFromPane(idx, param && param.time ? param.time : null);
      });

      chart.timeScale().subscribeVisibleLogicalRangeChange(range => {
        this.syncRangeFromPane(idx, range);
      });
    }
    await this.loadSecondaryPaneData(idx);
  },

  syncCrosshairFromPane(sourceIdx, time) {
    const sOpts = AppState.prefs.syncOpts || {};
    if (AppState.prefs.syncPanes === false || sOpts.crosshair === false || this._isSyncingCrosshair) return;
    this._isSyncingCrosshair = true;
    try {
      // Sync to main chart if triggered by a secondary pane
      if (sourceIdx !== 0 && this.mainChart && this.mainSeries) {
        try {
          if (time && AppState.term.bars.length) {
            const mb = findNearestBarForTime(AppState.term.bars, time);
            if (mb) this.mainChart.setCrosshairPosition(mb.close, mb.time, this.mainSeries);
          } else {
            this.mainChart.clearCrosshairPosition();
          }
        } catch {}
      }
      // Sync to secondary panes (skip source pane)
      for (let i = 1; i <= 3; i++) {
        if (i === sourceIdx) continue;
        const sec = this.secCharts[i];
        if (!sec || !sec.chart || !sec.series) continue;
        try {
          if (time && sec.plotBars?.length) {
            const sb = findNearestBarForTime(sec.plotBars, time);
            if (sb) sec.chart.setCrosshairPosition(sb.close, sb.time, sec.series);
          } else {
            sec.chart.clearCrosshairPosition();
          }
        } catch {}
      }
      // Sync indicator subpanes under main chart
      const subCharts = [];
      if (this.rsiChart && this.rsiSeries && (AppState.term.indicators.has('rsi') || AppState.term.indicators.has('rsi_ma'))) subCharts.push({ chart: this.rsiChart, series: this.rsiSeries });
      if (this.stochChart && this.stochKSeries && AppState.term.indicators.has('stochrsi')) subCharts.push({ chart: this.stochChart, series: this.stochKSeries });
      if (this.macdChart && this.macdSeries && AppState.term.indicators.has('macd')) subCharts.push({ chart: this.macdChart, series: this.macdSeries });
      if (this.cciChart && this.cciSeries && AppState.term.indicators.has('cci')) subCharts.push({ chart: this.cciChart, series: this.cciSeries });
      if (this.atrChart && this.atrSeries && AppState.term.indicators.has('atr')) subCharts.push({ chart: this.atrChart, series: this.atrSeries });
      if (this.willrChart && this.willrSeries && AppState.term.indicators.has('willr')) subCharts.push({ chart: this.willrChart, series: this.willrSeries });
      if (this.mfiChart && this.mfiSeries && AppState.term.indicators.has('mfi')) subCharts.push({ chart: this.mfiChart, series: this.mfiSeries });
      if (this.cmfChart && this.cmfSeries && AppState.term.indicators.has('cmf')) subCharts.push({ chart: this.cmfChart, series: this.cmfSeries });
      if (this.rocChart && this.rocSeries && AppState.term.indicators.has('roc')) subCharts.push({ chart: this.rocChart, series: this.rocSeries });
      if (this.obvChart && this.obvSeries && (AppState.term.indicators.has('obv') || AppState.term.indicators.has('obv_ema'))) subCharts.push({ chart: this.obvChart, series: this.obvSeries });
      if (this.adxChart && this.adxSeries && AppState.term.indicators.has('adx')) subCharts.push({ chart: this.adxChart, series: this.adxSeries });
      if (this.cvdChart && this.cvdLineSeries && AppState.term.indicators.has('cvd')) subCharts.push({ chart: this.cvdChart, series: this.cvdLineSeries });
      if (this.pineChart && this.pineSeriesList?.length && AppState.term.indicators.has('custom_formula') && this._pineLastResult?.pane === 'sub') subCharts.push({ chart: this.pineChart, series: this.pineSeriesList[0] });
      const mbSub = (time && AppState.term.bars.length) ? findNearestBarForTime(AppState.term.bars, time) : null;
      subCharts.forEach(item => {
        try {
          if (mbSub) item.chart.setCrosshairPosition(50, mbSub.time, item.series);
          else item.chart.clearCrosshairPosition();
        } catch {}
      });
    } finally {
      this._isSyncingCrosshair = false;
    }
  },

  syncRangeFromPane(sourceIdx, range) {
    const sOptsRange = AppState.prefs.syncOpts || {};
    if (this.isSyncingRange || !range || AppState.prefs.syncPanes === false || sOptsRange.range === false || AppState.term.layout === '1') return;
    const srcSec = this.secCharts[sourceIdx];
    const srcBars = sourceIdx === 0 ? AppState.term.bars : (srcSec?.plotBars || []);
    if (!srcBars.length) return;
    this.isSyncingRange = true;
    try {
      if (sourceIdx !== 0 && this.mainChart && AppState.term.bars.length) {
        const mainTarget = computeBidirectionalRangeSync(srcBars, range, AppState.term.bars);
        if (mainTarget) {
          try { this.mainChart.timeScale().setVisibleLogicalRange(mainTarget); } catch {}
        }
      }
      for (let i = 1; i <= 3; i++) {
        if (i === sourceIdx) continue;
        const sec = this.secCharts[i];
        if (!sec || !sec.chart || !sec.plotBars?.length) continue;
        const target = computeBidirectionalRangeSync(srcBars, range, sec.plotBars);
        if (target) {
          try { sec.chart.timeScale().setVisibleLogicalRange(target); } catch {}
        }
      }
    } finally {
      this.isSyncingRange = false;
    }
  },

  applySymbolToAllPanes() {
    const sym = AppState.term.symbol;
    for (let i = 1; i <= 3; i++) {
      if (AppState.term.panes[i]) {
        AppState.term.panes[i].symbol = sym;
        if (this.secCharts[i]) {
          this.secCharts[i].loadedKey = '';
          this.loadSecondaryPaneData(i);
        }
      }
    }
    this.updatePaneLabels();
    showToast(`${sym} tüm bölmelere uygulandı.`, 'success');
  },

  applyTimeframeToAllPanes() {
    const tf = AppState.term.interval;
    for (let i = 1; i <= 3; i++) {
      if (AppState.term.panes[i]) {
        AppState.term.panes[i].interval = tf;
        if (this.secCharts[i]) {
          this.secCharts[i].loadedKey = '';
          this.loadSecondaryPaneData(i);
        }
      }
    }
    this.updatePaneLabels();
    showToast(`${tf} zaman dilimi tüm bölmelere uygulandı.`, 'success');
  },

  async applyMTFQuadPreset() {
    const sym = AppState.term.symbol;
    AppState.term.activePaneIdx = 0;
    AppState.term.interval = '5m';
    AppState.term.panes[1] = { ...(AppState.term.panes[1] || {}), symbol: sym, interval: '15m' };
    AppState.term.panes[2] = { ...(AppState.term.panes[2] || {}), symbol: sym, interval: '1h' };
    AppState.term.panes[3] = { ...(AppState.term.panes[3] || {}), symbol: sym, interval: '4h' };
    const laySel = document.getElementById('layout-select');
    if (laySel) laySel.value = '4';
    this.maximizedPaneIdx = null;
    document.getElementById('chart-grid')?.classList.remove('chart-grid-maximized');
    document.querySelectorAll('#chart-grid .chart-pane').forEach(p => p.classList.remove('pane-maximized-active'));
    this._syncingRange = true;
    try {
      this.setLayout('4');
      const tasks = [Promise.resolve(this.loadActiveSymbol())];
      for (let i = 1; i <= 3; i++) {
        if (this.secCharts[i]) {
          this.secCharts[i].loadedKey = '';
          tasks.push(Promise.resolve(this.loadSecondaryPaneData(i)));
        }
      }
      await Promise.allSettled(tasks);
      this.resizeAll();
      this.fitAllPanes(true);
      // Frame main 5m chart explicitly to recent candles after container resize settles
      setTimeout(() => {
        const prev = this._syncingRange;
        this._syncingRange = true;
        try {
          this.resizeAll();
          const len = Array.isArray(this.bars) ? this.bars.length : 0;
          if (this.mainChart && len > 20) {
            this.mainChart.timeScale().setVisibleLogicalRange({
              from: Math.max(0, len - Math.min(95, len)),
              to: len + 4
            });
          } else if (this.mainChart) {
            this.mainChart.timeScale().fitContent();
          }
          this.syncHorizontalLevelsToSecondaryPanes();
        } finally {
          this._syncingRange = prev;
        }
      }, 220);
    } finally {
      setTimeout(() => { this._syncingRange = false; }, 380);
    }
    showToast(`${sym} için MTF 2×2 (5dk / 15dk / 1sa / 4sa) hazırlandı.`, 'success');
  },

  fitAllPanes(silent = false) {
    const prev = this._syncingRange;
    this._syncingRange = true;
    try {
      if (this.mainChart) {
        const len = Array.isArray(this.bars) ? this.bars.length : 0;
        if (len > 110) {
          this.mainChart.timeScale().setVisibleLogicalRange({ from: len - 95, to: len + 4 });
        } else {
          this.mainChart.timeScale().fitContent();
        }
      }
      for (let i = 1; i <= 3; i++) {
        const sc = this.secCharts[i];
        if (!sc?.chart) continue;
        const slen = Array.isArray(sc.bars) ? sc.bars.length : 0;
        if (slen > 90) {
          sc.chart.timeScale().setVisibleLogicalRange({ from: slen - 80, to: slen + 4 });
        } else {
          sc.chart.timeScale().fitContent();
        }
      }
    } finally {
      this._syncingRange = prev;
    }
    if (!silent) showToast('Tüm grafik bölmeleri ekrana sığdırıldı.', 'info');
  },

  toggleMaximizePane(paneIdx = AppState.term.activePaneIdx || 0) {
    const grid = document.getElementById('chart-grid');
    if (!grid || AppState.term.layout === '1') return;
    const targetIdx = Number(paneIdx) || 0;
    const panes = grid.querySelectorAll('.chart-pane');
    if (this.maximizedPaneIdx === targetIdx) {
      this.maximizedPaneIdx = null;
      grid.classList.remove('chart-grid-maximized');
      panes.forEach(p => p.classList.remove('pane-maximized-active'));
      showToast('Çoklu grafik düzenine dönüldü.', 'info');
    } else {
      this.maximizedPaneIdx = targetIdx;
      grid.classList.add('chart-grid-maximized');
      panes.forEach(p => {
        const idx = Number(p.getAttribute('data-pane-idx'));
        p.classList.toggle('pane-maximized-active', idx === targetIdx);
      });
      showToast(`${targetIdx + 1}. bölme tam ekran büyütüldü (Alt+Enter ile çık).`, 'info');
    }
    setTimeout(() => this.resizeAll(), 80);
  },

  syncHorizontalLevelsToSecondaryPanes() {
    const enabled = document.getElementById('sync-opt-drawings')?.checked !== false;
    const mainSym = AppState.term.symbol;
    const list = (AppState.term?.drawingsBySymbol && Array.isArray(AppState.term.drawingsBySymbol[mainSym]))
      ? AppState.term.drawingsBySymbol[mainSym]
      : [];
    for (let i = 1; i <= 3; i++) {
      const sc = this.secCharts[i];
      const cfg = AppState.term.panes[i];
      if (!sc || !sc.series) continue;
      if (Array.isArray(sc.syncedLines)) {
        sc.syncedLines.forEach(pl => { try { sc.series.removePriceLine(pl); } catch {} });
      }
      sc.syncedLines = [];
      if (!enabled || !cfg || cfg.symbol !== mainSym) continue;
      for (const d of list.slice(0, 20)) {
        if (d.hidden) continue;
        if ((d.type === 'hline' || d.type === 'hray') && Number.isFinite(d.p1?.price)) {
          try {
            sc.syncedLines.push(sc.series.createPriceLine({
              price: d.p1.price,
              color: d.color || '#8b5cf6',
              lineWidth: 1,
              lineStyle: 2,
              axisLabelVisible: true,
              title: d.text || ''
            }));
          } catch {}
        }
      }
    }
  },

  async loadSecondaryPaneData(idx) {
    const sec = this.secCharts[idx];
    const cfg = AppState.term.panes[idx];
    if (!sec || !cfg) return;
    const pType = cfg.chartType || 'candlestick';
    const pInd = cfg.ind || 'none';
    const key = `${cfg.symbol}_${cfg.interval}_${pType}_${pInd}`;
    if (sec.loadedKey === key) return;
    sec.loadedKey = key;
    const asset = DataLayer.findAsset(cfg.symbol);
    let bars = [];
    try {
      bars = await DataLayer.fetchAssetBars(asset, cfg.interval, 300);
    } catch {
      bars = DataLayer.generateSampleBars(asset, cfg.interval, 300);
    }
    sec.fullBars = [...bars];
    const p = this.getPalette();
    const pf = { type: 'price', precision: asset.decimals, minMove: Math.pow(10, -asset.decimals) };
    if (sec.series) {
      try { sec.chart.removeSeries(sec.series); } catch {}
      sec.series = null;
    }
    if (Array.isArray(sec.indSeries)) {
      sec.indSeries.forEach(s => { try { sec.chart.removeSeries(s); } catch {} });
    }
    sec.indSeries = [];

    const rp = AppState.term.replay;
    let activeBars = bars;
    if (rp && rp.active && AppState.prefs.syncPanes !== false && AppState.term.bars.length) {
      const cutoffTime = AppState.term.bars[AppState.term.bars.length - 1].time;
      const sliced = sec.fullBars.filter(b => b.time <= cutoffTime);
      activeBars = sliced.length ? sliced : sec.fullBars.slice(0, 1);
    }

    let plotBars = activeBars;
    if (pType === 'heikin') plotBars = toHeikinAshi(activeBars);
    else if (pType === 'renko') plotBars = convertToRenkoBars(activeBars);
    sec.plotBars = plotBars;

    if (pType === 'line' || pType === 'stepline') {
      sec.series = sec.chart.addLineSeries({
        color: pType === 'stepline' ? '#38bdf8' : '#8b5cf6',
        lineWidth: 2,
        lineType: pType === 'stepline' ? 1 : 0,
        priceFormat: pf
      });
    } else if (pType === 'area') {
      sec.series = sec.chart.addAreaSeries({
        lineColor: '#10b981',
        topColor: 'rgba(16,185,129,0.28)',
        bottomColor: 'rgba(16,185,129,0.01)',
        lineWidth: 2,
        priceFormat: pf
      });
    } else if (pType === 'baseline') {
      const midPrice = plotBars.length ? plotBars[Math.floor(plotBars.length / 2)].close : asset.price;
      sec.series = sec.chart.addBaselineSeries({
        baseValue: { type: 'price', price: midPrice },
        topLineColor: p.up,
        topFillColor1: 'rgba(16,185,129,0.28)',
        topFillColor2: 'rgba(16,185,129,0.02)',
        bottomLineColor: p.down,
        bottomFillColor1: 'rgba(244,63,94,0.02)',
        bottomFillColor2: 'rgba(244,63,94,0.28)',
        priceFormat: pf
      });
    } else if (pType === 'bar') {
      sec.series = sec.chart.addBarSeries({ upColor: p.up, downColor: p.down, priceFormat: pf });
    } else if (pType === 'hollow') {
      sec.series = sec.chart.addCandlestickSeries({
        upColor: 'transparent',
        downColor: p.down,
        borderUpColor: p.up,
        borderDownColor: p.down,
        wickUpColor: p.up,
        wickDownColor: p.down,
        priceFormat: pf
      });
    } else {
      sec.series = sec.chart.addCandlestickSeries({
        upColor: p.up,
        downColor: p.down,
        borderUpColor: p.up,
        borderDownColor: p.down,
        wickUpColor: p.up,
        wickDownColor: p.down,
        priceFormat: pf
      });
    }

    const containerEl = document.getElementById('tv-sec-chart-' + idx);
    if (containerEl && containerEl.clientWidth > 0 && containerEl.clientHeight > 0) {
      sec.chart.resize(containerEl.clientWidth, containerEl.clientHeight);
    }

    const prevSync = this._syncingRange;
    this._syncingRange = true;
    try {
      if (pType === 'line' || pType === 'stepline' || pType === 'area' || pType === 'baseline') {
        sec.series.setData(plotBars.map(b => ({ time: b.time, value: b.close })));
      } else {
        sec.series.setData(plotBars);
      }

      if (pInd === 'ema21' && plotBars.length >= 21) {
        const s = sec.chart.addLineSeries({ color: '#ec4899', lineWidth: 1.5, priceLineVisible: false, lastValueVisible: false });
        s.setData(calcEMA(plotBars, 21));
        sec.indSeries.push(s);
      } else if (pInd === 'sma20' && plotBars.length >= 20) {
        const s = sec.chart.addLineSeries({ color: '#f59e0b', lineWidth: 1.5, priceLineVisible: false, lastValueVisible: false });
        s.setData(calcSMA(plotBars, 20));
        sec.indSeries.push(s);
      } else if (pInd === 'hma20' && plotBars.length >= 20) {
        const s = sec.chart.addLineSeries({ color: '#f43f5e', lineWidth: 1.6, priceLineVisible: false, lastValueVisible: false });
        s.setData(calcHMA(plotBars, 20));
        sec.indSeries.push(s);
      } else if (pInd === 'vwma20' && plotBars.length >= 20) {
        const s = sec.chart.addLineSeries({ color: '#38bdf8', lineWidth: 1.5, priceLineVisible: false, lastValueVisible: false });
        s.setData(calcVWMA(plotBars, 20));
        sec.indSeries.push(s);
      } else if (pInd === 'vwap' && plotBars.length >= 5) {
        const s = sec.chart.addLineSeries({ color: '#a855f7', lineWidth: 1.5, priceLineVisible: false, lastValueVisible: false });
        s.setData(calcVWAP(plotBars));
        sec.indSeries.push(s);
      } else if (pInd === 'supertrend' && plotBars.length >= 14) {
        const st = calcSupertrend(plotBars, 10, 3);
        const s = sec.chart.addLineSeries({ color: '#10b981', lineWidth: 1.6, priceLineVisible: false, lastValueVisible: false });
        s.setData(st.map(pt => ({ time: pt.time, value: pt.value, color: pt.dir === 1 ? '#10b981' : '#f43f5e' })));
        sec.indSeries.push(s);
      } else if (pInd === 'bb' && plotBars.length >= 20) {
        const bb = calcBollinger(plotBars, 20, 2);
        const su = sec.chart.addLineSeries({ color: 'rgba(139,92,246,0.7)', lineWidth: 1, priceLineVisible: false, lastValueVisible: false });
        const sl = sec.chart.addLineSeries({ color: 'rgba(139,92,246,0.7)', lineWidth: 1, priceLineVisible: false, lastValueVisible: false });
        su.setData(bb.upper);
        sl.setData(bb.lower);
        sec.indSeries.push(su, sl);
      }

      if (plotBars.length > 85) {
        sec.chart.timeScale().setVisibleLogicalRange({ from: Math.max(0, plotBars.length - 85), to: plotBars.length + 4 });
      } else {
        sec.chart.timeScale().fitContent();
      }
      this.syncHorizontalLevelsToSecondaryPanes();
    } finally {
      this._syncingRange = prevSync;
    }
    this.updatePaneLabels();
  },

  async loadActiveSymbol() {
    const paneIdx = AppState.term.activePaneIdx;
    if (paneIdx > 0 && AppState.term.layout !== '1') {
      AppState.term.panes[paneIdx] = {
        ...(AppState.term.panes[paneIdx] || {}),
        symbol: AppState.term.symbol,
        interval: AppState.term.interval
      };
      this.updatePaneLabels();
      if (this.secCharts[paneIdx]) {
        this.secCharts[paneIdx].loadedKey = '';
        await this.loadSecondaryPaneData(paneIdx);
      }
      // Ana grafik sembolünü bozmayalım, panes[0]'ı geri yükle
      AppState.term.symbol = AppState.term.panes[0].symbol;
      AppState.term.interval = AppState.term.panes[0].interval;
      return;
    }

    if (AppState.term.replay.active) {
      this.resetReplayStateOnly();
    }

    this.teardownStreams();
    const asset = DataLayer.findAsset(AppState.term.symbol);
    AppState.term.symbol = asset.symbol;
    AppState.term.panes[0] = {
      symbol: asset.symbol,
      interval: AppState.term.interval,
      chartType: AppState.term.chartType || 'candlestick',
      ind: 'none'
    };
    this.syncActiveTabMeta();
    AppState.term.selectedDrawingId = null;
    AppState.term.pendingPoints = [];
    AppState.term.backtestMarkers = [];
    this.updateWatermark();
    document.getElementById('btn-sync-panes')?.classList.toggle('active', AppState.prefs.syncPanes !== false);
    if (AppState.term.layout !== '1' && AppState.prefs.syncPanes !== false) {
      const sOpts = AppState.prefs.syncOpts || {};
      for (let i = 1; i <= 3; i++) {
        let changed = false;
        if (sOpts.timeframe && AppState.term.panes[i] && AppState.term.panes[i].interval !== AppState.term.interval) {
          AppState.term.panes[i].interval = AppState.term.interval;
          changed = true;
        }
        if (sOpts.symbol && AppState.term.panes[i] && AppState.term.panes[i].symbol !== asset.symbol) {
          AppState.term.panes[i].symbol = asset.symbol;
          changed = true;
        }
        if (changed && this.secCharts[i]) {
          this.secCharts[i].loadedKey = '';
          this.loadSecondaryPaneData(i);
        }
      }
    }
    this.updateStyleBar();
    this.updatePaneLabels();
    this.refreshHeaderStats(asset);
    this.syncHistoryButtonsUI();
    this.renderPinnedTFBar();
    if (this.mainChart) {
      const ccy = this.getDisplayCurrencyInfo(asset);
      this.mainChart.applyOptions({
        localization: {
          priceFormatter: ccy.factor === 1 ? undefined : (p => formatPrice(p * ccy.factor, asset.decimals))
        }
      });
    }

    document.querySelectorAll('#term-timeframes .tf-btn[data-tf]').forEach(b => {
      b.classList.toggle('active', b.getAttribute('data-tf') === AppState.term.interval);
    });

    this.renderWatchlist();
    PaperBroker.render();
    if (AppState.term.rightRailTab === 'mtf' && AppState.term.rightDockOpen) {
      this.renderMTFMatrix();
    }

    if (asset.isLive) {
      this.setWsStatus('connecting', 'Binance bağlanıyor');
      document.getElementById('ob-source-tag').textContent = 'Binance Canlı';
      try {
        const [bars, depth, trades] = await Promise.all([
          DataLayer.fetchBinanceKlines(asset.symbol, AppState.term.interval, 500),
          DataLayer.fetchBinanceDepth(asset.symbol, 14),
          DataLayer.fetchBinanceTrades(asset.symbol, 20)
        ]);
        AppState.term.bars = bars;
        if (bars.length && !DataLayer.liveCryptoMap[asset.symbol]) {
          const lastClose = bars[bars.length - 1].close;
          const baseObj = DataLayer.CRYPTO_SYMBOLS.find(c => c.symbol === asset.symbol);
          if (baseObj) baseObj.basePrice = lastClose;
        }
        AppState.term.orderBook = depth;
        AppState.term.recentTrades = trades;
        this.rebuildSeries();
        this.refreshHeaderStats(DataLayer.findAsset(asset.symbol));
        this.renderOrderBook();
        this.renderTrades();
        this.connectBinanceWs(asset);
      } catch (err) {
        this.setWsStatus('offline', 'Bağlantı yok · örnek veri');
        document.getElementById('ob-source-tag').textContent = 'örnek veri';
        AppState.term.bars = DataLayer.generateSampleBars(asset, AppState.term.interval, 300);
        AppState.term.orderBook = DataLayer.generateSampleBook(asset);
        AppState.term.recentTrades = this.buildSampleTrades(asset);
        this.rebuildSeries();
        this.refreshHeaderStats(asset);
        this.renderOrderBook();
        this.renderTrades();
        showToast('Binance API erişilemedi, örnek grafik verisi yüklendi.', 'error');
      }
    } else {
      this.setWsStatus('connecting', 'Piyasa verisi yükleniyor');
      const liveBars = await DataLayer.fetchAssetBars(asset, AppState.term.interval, 300);
      AppState.term.bars = liveBars;
      const isYahooLive = Boolean(asset.liveQuote || (liveBars && liveBars.length >= 10 && liveBars._source !== 'sample'));
      this.setWsStatus(asset.liveQuote ? 'live' : 'offline', asset.liveQuote ? 'Yahoo Finans Canlı' : 'Piyasa / Örnek Veri');
      document.getElementById('ob-source-tag').textContent = asset.liveQuote ? 'Canlı Kotasyon' : 'simüle derinlik';
      AppState.term.orderBook = DataLayer.generateSampleBook(asset);
      AppState.term.recentTrades = this.buildSampleTrades(asset);
      this.rebuildSeries();
      this.refreshHeaderStats(asset);
      this.renderOrderBook();
      this.renderTrades();
      this.startSampleTicker(asset);
    }
  },

  async loadOlderHistoricalBars() {
    if (this._loadingOlderBars || !AppState.term.bars.length || AppState.term.replay.active) return;
    const key = `${AppState.term.symbol}|${AppState.term.interval}`;
    this._noMoreHistoryKeys = this._noMoreHistoryKeys || new Set();
    if (this._noMoreHistoryKeys.has(key)) return;
    if (AppState.term.bars.length >= 2400) return;

    this._loadingOlderBars = true;
    const prevSym = AppState.term.symbol;
    const prevInt = AppState.term.interval;
    const oldestTime = Number(AppState.term.bars[0].time);
    try {
      const asset = DataLayer.findAsset(prevSym);
      const older = await DataLayer.fetchAssetBars(asset, prevInt, 220, oldestTime);
      if (AppState.term.symbol !== prevSym || AppState.term.interval !== prevInt || AppState.term.replay.active) return;
      const filtered = (older || []).filter(b => Number(b.time) < oldestTime).sort((a, b) => a.time - b.time);
      const uniqueOlder = [];
      let lastT = -1;
      filtered.forEach(b => {
        if (b.time > lastT) {
          uniqueOlder.push(b);
          lastT = b.time;
        }
      });
      if (!uniqueOlder.length) {
        this._noMoreHistoryKeys.add(key);
        return;
      }
      const prevRange = this.mainChart?.timeScale().getVisibleLogicalRange();
      AppState.term.bars = uniqueOlder.concat(AppState.term.bars);
      const added = uniqueOlder.length;
      this.isSyncingRange = true;
      this.rebuildSeries(false);
      if (prevRange && this.mainChart) {
        try {
          this.mainChart.timeScale().setVisibleLogicalRange({
            from: prevRange.from + added,
            to: prevRange.to + added
          });
        } catch {}
      }
      this.isSyncingRange = false;
    } catch {
      this._noMoreHistoryKeys.add(key);
    } finally {
      this._loadingOlderBars = false;
    }
  },

  setWsStatus(mode, text) {
    const box = document.getElementById('term-ws-status');
    const txt = document.getElementById('term-ws-text');
    txt.textContent = text;
    if (mode === 'live') {
      box.className = 'live-indicator';
    } else {
      box.className = 'live-indicator offline';
    }
  },

  connectBinanceWs(asset) {
    const sessionId = ++this.wsSessionId;
    const symLow = asset.symbol.toLowerCase();
    const parsedTf = parseCustomTimeframe(AppState.term.interval);
    const wsInt = parsedTf ? (parsedTf.binanceInterval || parsedTf.baseInterval || '1m') : AppState.term.interval;
    const customBucketSec = parsedTf && parsedTf.custom ? parsedTf.sec : 0;
    const url = `wss://stream.binance.com:9443/stream?streams=${symLow}@kline_${wsInt}/${symLow}@depth10@1000ms/${symLow}@trade`;

    try {
      const ws = new WebSocket(url);
      this.ws = ws;

      ws.onopen = () => {
        if (sessionId !== this.wsSessionId || AppState.route !== 'chart' || AppState.term.replay.active) {
          ws.close();
          return;
        }
        this.setWsStatus('live', 'Binance Canlı');
      };

      ws.onmessage = evt => {
        if (sessionId !== this.wsSessionId || AppState.route !== 'chart' || AppState.term.replay.active) return;
        try {
          const msg = JSON.parse(evt.data);
          const stream = msg.stream || '';
          const data = msg.data;
          if (!data) return;

          if (stream.includes('@kline_') && data.k) {
            const k = data.k;
            const rawT = Math.floor(k.t / 1000);
            const bucketT = customBucketSec > 0 ? Math.floor(rawT / customBucketSec) * customBucketSec : rawT;
            const bar = {
              time: bucketT,
              open: parseFloat(k.o),
              high: parseFloat(k.h),
              low: parseFloat(k.l),
              close: parseFloat(k.c),
              volume: parseFloat(k.v)
            };
            const bars = AppState.term.bars;
            if (bars.length > 0 && bars[bars.length - 1].time === bucketT) {
              const prev = bars[bars.length - 1];
              const merged = customBucketSec > 0 ? {
                time: bucketT,
                open: prev.open,
                high: Math.max(prev.high, bar.high),
                low: Math.min(prev.low, bar.low),
                close: bar.close,
                volume: prev.volume + (k.x ? bar.volume : 0)
              } : bar;
              bars[bars.length - 1] = merged;
              this.pushLiveBarToSeries(merged, asset);
            } else {
              bars.push(bar);
              if (bars.length > 560) bars.shift();
              this.pushLiveBarToSeries(bar, asset);
            }
          } else if (stream.includes('@depth10')) {
            AppState.term.orderBook = {
              asks: (data.asks || []).map(x => ({ price: parseFloat(x[0]), qty: parseFloat(x[1]) })),
              bids: (data.bids || []).map(x => ({ price: parseFloat(x[0]), qty: parseFloat(x[1]) }))
            };
            this.renderOrderBook();
          } else if (stream.includes('@trade')) {
            AppState.term.recentTrades.unshift({
              price: parseFloat(data.p),
              qty: parseFloat(data.q),
              time: data.T,
              isSell: Boolean(data.m)
            });
            if (AppState.term.recentTrades.length > 24) AppState.term.recentTrades.pop();
            if (AppState.term.obTab === 'trades') this.renderTrades();
          }
        } catch {}
      };

      ws.onerror = () => {
        if (sessionId !== this.wsSessionId) return;
        this.setWsStatus('offline', 'WS Bağlantısı Kesildi');
      };

      ws.onclose = () => {
        if (sessionId !== this.wsSessionId || AppState.term.replay.active) return;
        this.setWsStatus('offline', 'Bağlantı Kapalı');
      };
    } catch {
      this.setWsStatus('offline', 'WS Desteklenmiyor');
    }
  },

  startSampleTicker(asset) {
    const sessionId = this.wsSessionId;
    this.sampleTimer = setInterval(() => {
      if (sessionId !== this.wsSessionId || AppState.route !== 'chart' || AppState.term.replay.active) return;
      const bars = AppState.term.bars;
      if (!bars.length) return;
      const last = { ...bars[bars.length - 1] };
      const delta = (Math.random() - 0.49) * asset.price * 0.0012;
      last.close = Number(Math.max(0.0001, last.close + delta).toFixed(asset.decimals));
      last.high = Math.max(last.high, last.close);
      last.low = Math.min(last.low, last.close);
      bars[bars.length - 1] = last;
      this.pushLiveBarToSeries(last, asset);
    }, 1800);
  },

  buildSampleTrades(asset) {
    const list = [];
    const now = Date.now();
    for (let i = 0; i < 16; i++) {
      const jitter = ((i % 5) - 2) * Math.pow(10, -asset.decimals) * 4;
      list.push({
        price: Number((asset.price + jitter).toFixed(asset.decimals)),
        qty: Number((0.4 + (i % 6) * 0.55).toFixed(3)),
        time: now - i * 4500,
        isSell: i % 2 === 1
      });
    }
    return list;
  },

  getTransformedBars(bars, type) {
    if (!bars || !bars.length) return [];
    if (type === 'heikin') return toHeikinAshi(bars);
    if (type === 'renko') return convertToRenkoBars(bars);
    if (type === 'kagi') return convertToKagiBars(bars);
    if (type === 'range') return convertToRangeBars(bars);
    if (type === 'pnf') return convertToPointAndFigureBars(bars);
    if (type === 'linebreak') return convertToLineBreakBars(bars);
    return bars;
  },

  pushLiveBarToSeries(bar, asset) {
    if (!this.mainSeries) return;
    const type = AppState.term.chartType;
    if (type === 'line' || type === 'stepline' || type === 'area' || type === 'baseline') {
      this.mainSeries.update({ time: bar.time, value: bar.close });
    } else if (type === 'heikin') {
      const ha = toHeikinAshi(AppState.term.bars);
      this.mainSeries.update(ha[ha.length - 1]);
    } else if (['renko', 'kagi', 'range', 'pnf', 'linebreak'].includes(type)) {
      const converted = this.getTransformedBars(AppState.term.bars, type);
      this.mainSeries.setData(converted);
    } else {
      this.mainSeries.update(bar);
    }
    if (this.volumeSeries) {
      const p = this.getPalette();
      this.volumeSeries.update({
        time: bar.time,
        value: bar.volume,
        color: bar.close >= bar.open ? p.up + '44' : p.down + '44'
      });
    }
    const ccy = this.getDisplayCurrencyInfo(asset);
    document.getElementById('term-price').textContent = formatPrice(bar.close * ccy.factor, asset.decimals);
    this.updateQuickTradePrices(asset);
    this.updateLegend(null);
    this.renderDrawings();
    this.renderKillzones();
    this.renderVolumeProfile();
    this.renderAutoSRZones();
    this.renderLiquidityHeatmap();
    this.renderSMCOverlay();
    this.renderProOverlays();
    PaperBroker.onBar(asset.symbol, bar);
    AlertsEngine.checkPrice(asset.symbol, bar.close);
    AlertsEngine.checkIndicators(asset.symbol, AppState.term.bars);
    AlertsEngine.checkDrawingAlerts(asset.symbol, AppState.term.bars, this.getActiveDrawings());
    this.renderTradeHandles();
    this.updateBarCountdown();
    if (AppState.term.rightDockOpen && AppState.term.rightRailTab === 'orderbook' && AppState.term.obTab === 'dom') {
      this.renderDOMLadder();
    }
    this._pulseScanTick = (this._pulseScanTick || 0) + 1;
    if (this._pulseScanTick % 12 === 0) {
      SignalPulseEngine.scanAssets(true);
      if (AppState.term.rightDockOpen && AppState.term.rightRailTab === 'pulse') {
        this.renderPulseDock();
      }
    }
  },

  renderVolumeProfile() {
    const svg = document.getElementById('vpvr-svg');
    if (!svg) return;
    const muted = AppState.prefs.mutedInds || [];
    const hasVpvr = AppState.term.indicators.has('vpvr') && !muted.includes('vpvr');
    const hasFrvp = AppState.term.indicators.has('frvp') && !muted.includes('frvp');
    if ((!hasVpvr && !hasFrvp) || !this.mainChart || !this.mainSeries || !AppState.term.bars.length) {
      svg.innerHTML = '';
      return;
    }
    const w = svg.clientWidth || 800;
    const rightEdge = Math.max(220, w - 76);
    const maxBarW = Math.min(140, Math.max(64, w * 0.17));

    const range = this.mainChart.timeScale().getVisibleLogicalRange();
    const bars = AppState.term.bars;
    const fromIdx = range ? Math.max(0, Math.floor(range.from)) : 0;
    const toIdx = range ? Math.min(bars.length - 1, Math.ceil(range.to)) : bars.length - 1;
    const vp = computeFixedRangeVolumeProfile(bars, fromIdx, toIdx, 28);
    if (!vp || !vp.bins.length || vp.maxVol <= 0) {
      svg.innerHTML = '';
      return;
    }

    const asset = DataLayer.findAsset(AppState.term.symbol);
    let out = '';

    const vahY = this.mainSeries.priceToCoordinate(vp.vahPrice);
    const valY = this.mainSeries.priceToCoordinate(vp.valPrice);
    if (vahY !== null && valY !== null) {
      const vaTop = Math.min(vahY, valY);
      const vaH = Math.max(2, Math.abs(valY - vahY));
      out += `<rect x="0" y="${vaTop.toFixed(1)}" width="${rightEdge}" height="${vaH.toFixed(1)}" fill="rgba(59, 130, 246, 0.06)" />`;
    }

    vp.bins.forEach(b => {
      const y1 = this.mainSeries.priceToCoordinate(b.priceHigh);
      const y2 = this.mainSeries.priceToCoordinate(b.priceLow);
      if (y1 === null || y2 === null) return;
      const top = Math.min(y1, y2);
      const h = Math.max(2, Math.abs(y2 - y1) - 1);
      const bw = Math.max(3, (b.totalVol / vp.maxVol) * maxBarW);
      const x = rightEdge - bw;
      const isPoc = b.idx === vp.pocIdx;
      if (hasFrvp) {
        const buyRatio = b.totalVol > 0 ? (b.buyVol / b.totalVol) : 0.5;
        const buyW = Math.max(1, bw * buyRatio);
        const sellW = Math.max(0, bw - buyW);
        out += `<rect x="${x.toFixed(1)}" y="${top.toFixed(1)}" width="${buyW.toFixed(1)}" height="${h.toFixed(1)}" rx="1" fill="${isPoc ? 'rgba(16, 185, 129, 0.92)' : 'rgba(8, 153, 129, 0.62)'}" />`;
        if (sellW > 0.5) {
          out += `<rect x="${(x + buyW).toFixed(1)}" y="${top.toFixed(1)}" width="${sellW.toFixed(1)}" height="${h.toFixed(1)}" rx="1" fill="${isPoc ? 'rgba(244, 63, 94, 0.92)' : 'rgba(242, 54, 69, 0.62)'}" />`;
        }
      } else {
        const inVA = b.midPrice >= vp.valPrice && b.midPrice <= vp.vahPrice;
        const fill = isPoc
          ? 'rgba(244, 63, 94, 0.88)'
          : (inVA ? 'rgba(56, 189, 248, 0.48)' : 'rgba(148, 163, 184, 0.25)');
        out += `<rect x="${x.toFixed(1)}" y="${top.toFixed(1)}" width="${bw.toFixed(1)}" height="${h.toFixed(1)}" rx="1" fill="${fill}" />`;
      }
    });

    const pocY = this.mainSeries.priceToCoordinate(vp.pocPrice);
    if (pocY !== null) {
      out += `<line x1="0" y1="${pocY.toFixed(1)}" x2="${rightEdge}" y2="${pocY.toFixed(1)}" stroke="#f43f5e" stroke-width="1.5" />`;
      out += `<rect x="${rightEdge - 98}" y="${(pocY - 16).toFixed(1)}" width="96" height="14" rx="3" fill="#f43f5e" />`;
      out += `<text x="${rightEdge - 93}" y="${(pocY - 6).toFixed(1)}" fill="#ffffff" font-size="9.5" font-family="JetBrains Mono" font-weight="700">POC ${formatPrice(vp.pocPrice, asset.decimals)}</text>`;
    }

    if (vahY !== null) {
      out += `<line x1="0" y1="${vahY.toFixed(1)}" x2="${rightEdge}" y2="${vahY.toFixed(1)}" stroke="rgba(56,189,248,0.68)" stroke-width="1" stroke-dasharray="4 3" />`;
      out += `<rect x="${rightEdge - 92}" y="${(vahY - 15).toFixed(1)}" width="90" height="13" rx="3" fill="rgba(14,116,144,0.88)" />`;
      out += `<text x="${rightEdge - 88}" y="${(vahY - 5.5).toFixed(1)}" fill="#e0f2fe" font-size="9" font-family="JetBrains Mono" font-weight="700">VAH ${formatPrice(vp.vahPrice, asset.decimals)}</text>`;
    }
    if (valY !== null) {
      out += `<line x1="0" y1="${valY.toFixed(1)}" x2="${rightEdge}" y2="${valY.toFixed(1)}" stroke="rgba(167,139,250,0.68)" stroke-width="1" stroke-dasharray="4 3" />`;
      out += `<rect x="${rightEdge - 92}" y="${(valY + 2).toFixed(1)}" width="90" height="13" rx="3" fill="rgba(109,40,217,0.88)" />`;
      out += `<text x="${rightEdge - 88}" y="${(valY + 11.5).toFixed(1)}" fill="#ede9fe" font-size="9" font-family="JetBrains Mono" font-weight="700">VAL ${formatPrice(vp.valPrice, asset.decimals)}</text>`;
    }
    svg.innerHTML = out;
  },

  clearMainSeries() {
    if (!this.mainChart) return;
    this.overlayPriceLines = [];
    const kzSvg = document.getElementById('killzones-svg');
    if (kzSvg) kzSvg.innerHTML = '';
    const vpvrSvg = document.getElementById('vpvr-svg');
    if (vpvrSvg) vpvrSvg.innerHTML = '';
    const srSvg = document.getElementById('autosr-svg');
    if (srSvg) srSvg.innerHTML = '';
    const liqSvg = document.getElementById('liquidity-svg');
    if (liqSvg) liqSvg.innerHTML = '';
    const smcSvg = document.getElementById('smc-svg');
    if (smcSvg) smcSvg.innerHTML = '';
    const proSvg = document.getElementById('pro-overlays-svg');
    if (proSvg) proSvg.innerHTML = '';
    const handlesEl = document.getElementById('trade-handles-layer');
    if (handlesEl) handlesEl.innerHTML = '';
    if (this.mainSeries) {
      try { this.mainSeries.setMarkers([]); } catch {}
      try { this.mainChart.removeSeries(this.mainSeries); } catch {}
      this.mainSeries = null;
    }
    if (this.volumeSeries) {
      try { this.mainChart.removeSeries(this.volumeSeries); } catch {}
      this.volumeSeries = null;
    }
    if (this.compareSeries) {
      try { this.mainChart.removeSeries(this.compareSeries); } catch {}
      this.compareSeries = null;
    }
    if (!AppState.prefs?.leftScaleVisible) {
      document.querySelector('.pane-1 .pane-canvas')?.classList.remove('has-left-scale');
    }
    Object.values(this.overlaySeriesMap).forEach(s => {
      try { this.mainChart.removeSeries(s); } catch {}
    });
    this.overlaySeriesMap = {};
    (this.pineOverlaySeries || []).forEach(s => {
      try { this.mainChart.removeSeries(s); } catch {}
    });
    this.pineOverlaySeries = [];
  },

  rebuildSeries(preserveRange = false) {
    if (!this.mainChart || !AppState.term.bars.length) return;
    const savedRange = preserveRange ? this.mainChart.timeScale().getVisibleLogicalRange() : null;
    this.clearMainSeries();

    const p = this.getPalette();
    const asset = DataLayer.findAsset(AppState.term.symbol);
    const bars = AppState.term.bars;
    const type = AppState.term.chartType;
    const priceFormat = { type: 'price', precision: asset.decimals, minMove: Math.pow(10, -asset.decimals) };

    if (['candlestick', 'heikin', 'renko', 'kagi', 'range', 'pnf', 'linebreak'].includes(type)) {
      this.mainSeries = this.mainChart.addCandlestickSeries({
        upColor: p.up,
        downColor: p.down,
        borderUpColor: p.up,
        borderDownColor: p.down,
        wickUpColor: p.up,
        wickDownColor: p.down,
        priceFormat
      });
      this.mainSeries.setData(this.getTransformedBars(bars, type));
    } else if (type === 'hollow') {
      this.mainSeries = this.mainChart.addCandlestickSeries({
        upColor: 'transparent',
        downColor: p.down,
        borderUpColor: p.up,
        borderDownColor: p.down,
        wickUpColor: p.up,
        wickDownColor: p.down,
        priceFormat
      });
      this.mainSeries.setData(bars);
    } else if (type === 'bar' || type === 'highlow') {
      this.mainSeries = this.mainChart.addBarSeries({
        openVisible: type === 'bar',
        thinBars: false,
        upColor: p.up,
        downColor: p.down,
        priceFormat
      });
      this.mainSeries.setData(bars);
    } else if (type === 'baseline') {
      const baseVal = bars[0].close;
      this.mainSeries = this.mainChart.addBaselineSeries({
        baseValue: { type: 'price', price: baseVal },
        topLineColor: p.up,
        topFillColor1: 'rgba(8, 153, 129, 0.28)',
        topFillColor2: 'rgba(8, 153, 129, 0.02)',
        bottomLineColor: p.down,
        bottomFillColor1: 'rgba(242, 54, 69, 0.02)',
        bottomFillColor2: 'rgba(242, 54, 69, 0.28)',
        lineWidth: 2,
        priceFormat
      });
      this.mainSeries.setData(bars.map(b => ({ time: b.time, value: b.close })));
    } else if (type === 'line' || type === 'stepline') {
      this.mainSeries = this.mainChart.addLineSeries({
        color: type === 'stepline' ? '#38bdf8' : '#2962ff',
        lineWidth: 2,
        lineType: type === 'stepline' ? 1 : 0,
        priceFormat
      });
      this.mainSeries.setData(bars.map(b => ({ time: b.time, value: b.close })));
    } else if (type === 'area') {
      this.mainSeries = this.mainChart.addAreaSeries({
        lineColor: '#2962ff',
        topColor: 'rgba(41, 98, 255, 0.34)',
        bottomColor: 'rgba(41, 98, 255, 0.02)',
        lineWidth: 2,
        priceFormat
      });
      this.mainSeries.setData(bars.map(b => ({ time: b.time, value: b.close })));
    }

    const inds = AppState.term.indicators;
    const muted = AppState.prefs.mutedInds || [];
    const cfg = AppState.prefs.indConfig || DEFAULT_PREFS.indConfig;
    const isActiveVis = id => inds.has(id) && !muted.includes(id);

    if (isActiveVis('volume')) {
      this.volumeSeries = this.mainChart.addHistogramSeries({
        priceFormat: { type: 'volume' },
        priceScaleId: 'vol'
      });
      this.mainChart.priceScale('vol').applyOptions({
        scaleMargins: { top: 0.84, bottom: 0 }
      });
      this.volumeSeries.setData(bars.map(b => ({
        time: b.time,
        value: b.volume,
        color: b.close >= b.open ? p.up + '58' : p.down + '58'
      })));
    }

    const addLineInd = (id, fn, defPeriod, defColor) => {
      if (!isActiveVis(id)) return;
      const c = cfg[id] || { period: defPeriod, color: defColor };
      const s = this.mainChart.addLineSeries({ color: c.color || defColor, lineWidth: 1.5, priceLineVisible: false, lastValueVisible: false });
      s.setData(fn(bars, Number(c.period) || defPeriod));
      this.overlaySeriesMap[id] = s;
    };

    addLineInd('sma20', calcSMA, 20, '#f59e0b');
    addLineInd('sma50', calcSMA, 50, '#8b5cf6');
    addLineInd('ema9', calcEMA, 9, '#06b6d4');
    addLineInd('ema21', calcEMA, 21, '#ec4899');
    addLineInd('ema50', calcEMA, 50, '#10b981');
    addLineInd('ema200', calcEMA, 200, '#e11d48');
    addLineInd('vwma20', calcVWMA, 20, '#0ea5e9');
    addLineInd('hma20', calcHMA, 20, '#fb7185');
    if (isActiveVis('ema_ribbon')) {
      const ribPeriods = [8, 13, 21, 34, 55];
      const ribColors = ['#38bdf8', '#0ea5e9', '#2563eb', '#7c3aed', '#a855f7'];
      ribPeriods.forEach((rp, idx) => {
        const rs = this.mainChart.addLineSeries({
          color: ribColors[idx],
          lineWidth: idx === 2 ? 1.6 : 1.1,
          priceLineVisible: false,
          lastValueVisible: false
        });
        rs.setData(calcEMA(bars, rp));
        this.overlaySeriesMap[`ema_rib_${rp}`] = rs;
      });
    }

    if (isActiveVis('bb')) {
      const bc = cfg.bb || { period: 20, mult: 2, color: '#2962ff' };
      const bb = calcBollinger(bars, Number(bc.period) || 20, Number(bc.mult) || 2);
      const col = bc.color || '#2962ff';
      const u = this.mainChart.addLineSeries({ color: col, lineWidth: 1, priceLineVisible: false, lastValueVisible: false });
      const m = this.mainChart.addLineSeries({ color: col, lineWidth: 1, lineStyle: 2, priceLineVisible: false, lastValueVisible: false });
      const l = this.mainChart.addLineSeries({ color: col, lineWidth: 1, priceLineVisible: false, lastValueVisible: false });
      u.setData(bb.upper);
      m.setData(bb.mid);
      l.setData(bb.lower);
      this.overlaySeriesMap.bbU = u;
      this.overlaySeriesMap.bbM = m;
      this.overlaySeriesMap.bbL = l;
    }
    if (isActiveVis('ichimoku')) {
      const ich = calcIchimoku(bars);
      const tS = this.mainChart.addLineSeries({ color: '#2962ff', lineWidth: 1.3, priceLineVisible: false, lastValueVisible: false });
      const kS = this.mainChart.addLineSeries({ color: '#f23645', lineWidth: 1.3, priceLineVisible: false, lastValueVisible: false });
      const aS = this.mainChart.addLineSeries({ color: 'rgba(8, 153, 129, 0.72)', lineWidth: 1, lineStyle: 2, priceLineVisible: false, lastValueVisible: false });
      const bS = this.mainChart.addLineSeries({ color: 'rgba(242, 54, 69, 0.65)', lineWidth: 1, lineStyle: 2, priceLineVisible: false, lastValueVisible: false });
      tS.setData(ich.tenkan);
      kS.setData(ich.kijun);
      aS.setData(ich.spanA);
      bS.setData(ich.spanB);
      this.overlaySeriesMap.ichT = tS;
      this.overlaySeriesMap.ichK = kS;
      this.overlaySeriesMap.ichA = aS;
      this.overlaySeriesMap.ichB = bS;
    }
    if (isActiveVis('psar')) {
      const ps = this.mainChart.addLineSeries({
        lineVisible: false,
        pointMarkersVisible: true,
        pointMarkersRadius: 2.5,
        priceLineVisible: false,
        lastValueVisible: false
      });
      ps.setData(calcPSAR(bars, 0.02, 0.2));
      this.overlaySeriesMap.psar = ps;
    }
    if (isActiveVis('donchian')) {
      const dcCfg = cfg.donchian || { period: 20, color: '#38bdf8' };
      const dc = calcDonchian(bars, Number(dcCfg.period) || 20);
      const col = dcCfg.color || '#38bdf8';
      const u = this.mainChart.addLineSeries({ color: col, lineWidth: 1.2, priceLineVisible: false, lastValueVisible: false });
      const m = this.mainChart.addLineSeries({ color: col, lineWidth: 1, lineStyle: 2, priceLineVisible: false, lastValueVisible: false });
      const l = this.mainChart.addLineSeries({ color: col, lineWidth: 1.2, priceLineVisible: false, lastValueVisible: false });
      u.setData(dc.upper);
      m.setData(dc.mid);
      l.setData(dc.lower);
      this.overlaySeriesMap.dcU = u;
      this.overlaySeriesMap.dcM = m;
      this.overlaySeriesMap.dcL = l;
    }
    if (isActiveVis('supertrend')) {
      const sc = cfg.supertrend || { period: 10, mult: 3, color: '#089981' };
      const st = this.mainChart.addLineSeries({ lineWidth: 2, priceLineVisible: false, lastValueVisible: false });
      st.setData(calcSupertrend(bars, Number(sc.period) || 10, Number(sc.mult) || 3));
      this.overlaySeriesMap.supertrend = st;
    }
    if (isActiveVis('vwap')) {
      const s = this.mainChart.addLineSeries({ color: '#eab308', lineWidth: 1.5, lineStyle: 1, priceLineVisible: false, lastValueVisible: false });
      s.setData(calcVWAP(bars));
      this.overlaySeriesMap.vwap = s;
    }
    if (isActiveVis('keltner')) {
      const kcCfg = cfg.keltner || { period: 20, mult: 2, color: '#14b8a6' };
      const kc = calcKeltner(bars, Number(kcCfg.period) || 20, Number(kcCfg.mult) || 2);
      const col = kcCfg.color || '#14b8a6';
      const u = this.mainChart.addLineSeries({ color: col, lineWidth: 1.2, priceLineVisible: false, lastValueVisible: false });
      const m = this.mainChart.addLineSeries({ color: col, lineWidth: 1, lineStyle: 2, priceLineVisible: false, lastValueVisible: false });
      const l = this.mainChart.addLineSeries({ color: col, lineWidth: 1.2, priceLineVisible: false, lastValueVisible: false });
      u.setData(kc.upper);
      m.setData(kc.mid);
      l.setData(kc.lower);
      this.overlaySeriesMap.kcU = u;
      this.overlaySeriesMap.kcM = m;
      this.overlaySeriesMap.kcL = l;
    }
    if (isActiveVis('mtf_ema')) {
      const mc = cfg.mtf_ema || { period: 21, mult: 4, color: '#a855f7' };
      const mtfData = calcMTFIndicatorEMA(bars, Number(mc.mult) || 4, Number(mc.period) || 21);
      if (mtfData.length) {
        const ms = this.mainChart.addLineSeries({
          color: mc.color || '#a855f7',
          lineWidth: 2,
          lineStyle: 2,
          priceLineVisible: false,
          lastValueVisible: true,
          title: `MTF(${mc.mult || 4}x)`
        });
        ms.setData(mtfData);
        this.overlaySeriesMap.mtf_ema = ms;
      }
    }
    this._pineLastResult = null;
    if (isActiveVis('custom_formula')) {
      try {
        const script = AppState.prefs.pineScript || AppState.prefs.customFormula || 'ema(close, 9)';
        const defaultPane = AppState.prefs.pinePane || 'main';
        const res = evaluatePineScript(script, bars, defaultPane);
        this._pineLastResult = res;
        if (res.ok && res.pane === 'main') {
          this.pineOverlaySeries = [];
          res.plots.forEach((pl, idx) => {
            if (!pl.data.length) return;
            const fs = this.mainChart.addLineSeries({
              color: pl.color || '#38bdf8',
              lineWidth: idx === 0 ? 2 : 1.5,
              lineStyle: 0,
              priceLineVisible: false,
              lastValueVisible: idx === 0,
              title: pl.title || 'fx'
            });
            fs.setData(pl.data);
            if (idx === 0) {
              (res.hlines || []).forEach(hl => {
                fs.createPriceLine({
                  price: hl.value,
                  color: hl.color || '#64748b',
                  lineWidth: 1,
                  lineStyle: 2,
                  axisLabelVisible: true,
                  title: hl.title || ''
                });
              });
              this.overlaySeriesMap.custom_formula = fs;
            } else {
              this.pineOverlaySeries.push(fs);
            }
          });
        }
      } catch {}
    }

    this.syncMainMarkers();
    this.syncOverlayPriceLines();
    this.syncSubPanes();
    this.updateIndicatorMenuUI();
    this.updateLegend(null);
    if (AppState.term.rightRailTab === 'data' && AppState.term.rightDockOpen) {
      this.renderDataWindow(null);
    }
    this.renderReplayBookmarksCount();
    if (AppState.term.rightRailTab === 'quant' && AppState.term.rightDockOpen) {
      this.renderQuantDock();
    }
    if (document.getElementById('drw-pane-levels')?.style.display !== 'none') {
      this.renderDrawerLevels();
    }
    if (document.getElementById('drw-pane-notes')?.style.display !== 'none') {
      this.renderReplayNotesDrawer();
    }

    if (AppState.term.compareSymbol) {
      this.renderCompareSeries();
    } else {
      const cmpRow = document.getElementById('legend-compare-row');
      if (cmpRow) { cmpRow.style.display = 'none'; cmpRow.innerHTML = ''; }
    }

    if (savedRange) {
      this.mainChart.timeScale().setVisibleLogicalRange(savedRange);
    } else if (AppState.term.activeRange && AppState.term.activeRange !== 'ALL') {
      this.applyDateRange(AppState.term.activeRange);
    } else if (bars.length > 108) {
      this.mainChart.timeScale().setVisibleLogicalRange({
        from: Math.max(0, bars.length - 105),
        to: bars.length + 6
      });
    } else {
      this.mainChart.timeScale().fitContent();
    }
    requestAnimationFrame(() => {
      this.renderDrawings();
      this.renderKillzones();
      this.renderVolumeProfile();
      this.renderAutoSRZones();
      this.renderLiquidityHeatmap();
      this.renderSMCOverlay();
      this.renderProOverlays();
      this.renderTradeHandles();
      this.updateBarCountdown();
      this.syncReplayToolStates();
    });
  },

  updateWatermark() {
    const wm = document.getElementById('chart-watermark');
    if (!wm) return;
    const show = AppState.prefs.watermark !== false;
    wm.classList.toggle('hidden', !show);
    const asset = DataLayer.findAsset(AppState.term.symbol);
    const symEl = wm.querySelector('.tv2-wm-sym');
    const subEl = wm.querySelector('.tv2-wm-sub');
    if (symEl) symEl.textContent = `${AppState.term.symbol} · ${AppState.term.interval}`;
    if (subEl && asset) subEl.textContent = `${asset.name} (${asset.exchange})`;
  },

  syncMainMarkers() {
    if (!this.mainSeries || !AppState.term.bars.length) return;
    const bars = AppState.term.bars;
    const inds = AppState.term.indicators;
    const muted = AppState.prefs.mutedInds || [];
    let markers = [];
    if (inds.has('patterns') && !muted.includes('patterns')) {
      markers = markers.concat(detectCandlePatterns(bars).markers || []);
    }
    if (inds.has('div') && !muted.includes('div')) {
      markers = markers.concat(detectRSIDivergence(bars) || []);
    }
    if (inds.has('pivot_hl') && !muted.includes('pivot_hl')) {
      markers = markers.concat(detectPivotHighLow(bars, 5, 5) || []);
    }
    if (Array.isArray(AppState.term.backtestMarkers) && AppState.term.backtestMarkers.length) {
      markers = markers.concat(AppState.term.backtestMarkers);
    }
    if (inds.has('custom_formula') && !muted.includes('custom_formula') && this._pineLastResult?.ok && Array.isArray(this._pineLastResult.markers)) {
      markers = markers.concat(this._pineLastResult.markers);
    }
    if (AppState.prefs?.calChartMarkers) {
      const evs = (DataLayer.ECONOMIC_CALENDAR || []).slice(0, 5);
      evs.forEach((ev, idx) => {
        const barIdx = Math.max(2, bars.length - 2 - idx * 6);
        if (bars[barIdx]) {
          const surp = computeCalendarSurprise(ev);
          markers.push({
            time: bars[barIdx].time,
            position: 'aboveBar',
            color: ev.impact === 'high' ? '#f23645' : ev.impact === 'med' ? '#f59e0b' : '#38bdf8',
            shape: 'circle',
            text: `📅 ${surp.shortMarker}`
          });
        }
      });
    }
    const barTimeSet = new Set(bars.map(b => b.time));
    const bms = (AppState.prefs?.replayBookmarks || []).filter(bm => bm.symbol === AppState.term.symbol && barTimeSet.has(bm.time));
    bms.forEach(bm => {
      markers.push({
        time: bm.time,
        position: 'aboveBar',
        color: '#f59e0b',
        shape: 'arrowDown',
        text: `📌 ${bm.tag}`
      });
    });
    markers.sort((a, b) => a.time - b.time);
    try {
      this.mainSeries.setMarkers(markers);
    } catch {}
  },

  renderLiquidityHeatmap() {
    const svg = document.getElementById('liquidity-svg');
    if (!svg) return;
    const muted = AppState.prefs.mutedInds || [];
    if (!AppState.term.indicators.has('liquidity') || muted.includes('liquidity') || !this.mainChart || !this.mainSeries || !AppState.term.bars.length) {
      svg.innerHTML = '';
      return;
    }
    const bars = AppState.term.bars;
    const range = this.mainChart.timeScale().getVisibleLogicalRange();
    const fromIdx = range ? Math.max(0, Math.floor(range.from)) : 0;
    const toIdx = range ? Math.min(bars.length - 1, Math.ceil(range.to)) : bars.length - 1;
    const slice = bars.slice(fromIdx, toIdx + 1);
    const vp = calcVolumeProfile(slice.length > 5 ? slice : bars, 24);
    if (!vp) { svg.innerHTML = ''; return; }
    const w = svg.clientWidth || 800;
    const rightEdge = Math.max(200, w - 72);
    const asset = DataLayer.findAsset(AppState.term.symbol);
    let out = '';
    vp.items.forEach(b => {
      const intensity = b.vol / vp.maxVol;
      if (intensity < 0.35) return;
      const y1 = this.mainSeries.priceToCoordinate(b.high);
      const y2 = this.mainSeries.priceToCoordinate(b.low);
      if (y1 === null || y2 === null) return;
      const top = Math.min(y1, y2);
      const h = Math.max(3, Math.abs(y2 - y1));
      const col = intensity >= 0.8 ? `rgba(251, 146, 60, ${(intensity * 0.34).toFixed(2)})` : `rgba(56, 189, 248, ${(intensity * 0.25).toFixed(2)})`;
      out += `<rect x="0" y="${top.toFixed(1)}" width="${rightEdge}" height="${h.toFixed(1)}" fill="${col}" />`;
      if (b.isPOC) {
        out += `<text x="${rightEdge - 134}" y="${(top + h * 0.72).toFixed(1)}" fill="#fdba74" font-size="9.5" font-family="JetBrains Mono" font-weight="700">LİKİDİTE HAVUZU ${formatPrice(b.mid, asset.decimals)}</text>`;
      }
    });
    svg.innerHTML = out;
  },

  renderKillzones() {
    const svg = document.getElementById('killzones-svg');
    if (!svg) return;
    const muted = AppState.prefs.mutedInds || [];
    if (!AppState.term.indicators.has('killzones') || muted.includes('killzones') || !this.mainChart || !this.mainSeries || !AppState.term.bars.length) {
      svg.innerHTML = '';
      return;
    }
    const bars = AppState.term.bars;
    const ts = this.mainChart.timeScale();
    const range = ts.getVisibleLogicalRange();
    const fromIdx = range ? Math.max(0, Math.floor(range.from)) : 0;
    const toIdx = range ? Math.min(bars.length - 1, Math.ceil(range.to)) : bars.length - 1;
    const h = svg.clientHeight || 420;
    const w = svg.clientWidth || 800;
    const rightEdge = Math.max(180, w - 72);

    const zones = [
      { key: 'asia', label: 'ASYA', check: hr => hr >= 0 && hr < 7, fill: 'rgba(56, 189, 248, 0.08)', stroke: '#38bdf8' },
      { key: 'london', label: 'LONDRA KZ', check: hr => hr >= 7 && hr < 11, fill: 'rgba(245, 158, 11, 0.09)', stroke: '#f59e0b' },
      { key: 'ny', label: 'NEW YORK KZ', check: hr => hr >= 12 && hr < 16, fill: 'rgba(8, 153, 129, 0.09)', stroke: '#10b981' }
    ];

    let out = '';
    let asiaHigh = -Infinity, asiaLow = Infinity, asiaLastIdx = -1;
    let ldnHigh = -Infinity, ldnLow = Infinity, ldnLastIdx = -1;

    zones.forEach(z => {
      let runStart = -1;
      for (let i = fromIdx; i <= toIdx + 1; i++) {
        const hr = i <= toIdx ? new Date(bars[i].time * 1000).getUTCHours() : -1;
        const hit = i <= toIdx && z.check(hr);
        if (hit && z.key === 'asia') {
          asiaHigh = Math.max(asiaHigh, bars[i].high);
          asiaLow = Math.min(asiaLow, bars[i].low);
          asiaLastIdx = i;
        }
        if (hit && z.key === 'london') {
          ldnHigh = Math.max(ldnHigh, bars[i].high);
          ldnLow = Math.min(ldnLow, bars[i].low);
          ldnLastIdx = i;
        }
        if (hit && runStart === -1) {
          runStart = i;
        } else if (!hit && runStart !== -1) {
          const x1 = ts.logicalToCoordinate(runStart);
          const x2 = ts.logicalToCoordinate(i - 1);
          if (x1 !== null && x2 !== null) {
            const left = Math.max(0, Math.min(x1, x2) - 4);
            const right = Math.min(rightEdge, Math.max(x1, x2) + 4);
            const bw = Math.max(6, right - left);
            out += `<rect x="${left.toFixed(1)}" y="0" width="${bw.toFixed(1)}" height="${h}" fill="${z.fill}" />`;
            if (bw >= 34) {
              const pw = Math.min(bw - 4, z.label.length * 6.3 + 12);
              out += `<rect x="${(left + 3).toFixed(1)}" y="66" width="${pw.toFixed(1)}" height="14" rx="4" fill="rgba(15, 23, 42, 0.86)" stroke="${z.stroke}" stroke-width="0.7" />`;
              out += `<text x="${(left + 8).toFixed(1)}" y="76" fill="${z.stroke}" font-size="8.8" font-family="JetBrains Mono" font-weight="700">${z.label}</text>`;
            }
          }
          runStart = -1;
        }
      }
    });

    if (asiaLastIdx !== -1 && isFinite(asiaHigh) && isFinite(asiaLow)) {
      const yH = this.mainSeries.priceToCoordinate(asiaHigh);
      const yL = this.mainSeries.priceToCoordinate(asiaLow);
      const xStart = Math.max(0, ts.logicalToCoordinate(Math.max(fromIdx, asiaLastIdx - 10)) ?? 0);
      if (yH !== null) {
        const labelHY = Math.max(86, Math.min(h - 26, yH - 4));
        const ax = Math.max(8, rightEdge - 72);
        out += `<line x1="${xStart.toFixed(1)}" y1="${yH.toFixed(1)}" x2="${rightEdge}" y2="${yH.toFixed(1)}" stroke="rgba(56,189,248,0.65)" stroke-width="1" stroke-dasharray="4 3" />`;
        out += `<rect x="${ax - 4}" y="${(labelHY - 9).toFixed(1)}" width="58" height="12" rx="3" fill="rgba(11, 16, 30, 0.86)" />`;
        out += `<text x="${ax}" y="${labelHY.toFixed(1)}" fill="#38bdf8" font-size="8.5" font-family="JetBrains Mono" font-weight="700">ASYA HIGH</text>`;
      }
      if (yL !== null) {
        const labelLY = Math.max(98, Math.min(h - 14, yL + 11));
        const ax = Math.max(8, rightEdge - 66);
        out += `<line x1="${xStart.toFixed(1)}" y1="${yL.toFixed(1)}" x2="${rightEdge}" y2="${yL.toFixed(1)}" stroke="rgba(56,189,248,0.65)" stroke-width="1" stroke-dasharray="4 3" />`;
        out += `<rect x="${ax - 4}" y="${(labelLY - 9).toFixed(1)}" width="52" height="12" rx="3" fill="rgba(11, 16, 30, 0.86)" />`;
        out += `<text x="${ax}" y="${labelLY.toFixed(1)}" fill="#38bdf8" font-size="8.5" font-family="JetBrains Mono" font-weight="700">ASYA LOW</text>`;
      }
    }
    if (ldnLastIdx !== -1 && isFinite(ldnHigh) && isFinite(ldnLow)) {
      const yLH = this.mainSeries.priceToCoordinate(ldnHigh);
      const yLL = this.mainSeries.priceToCoordinate(ldnLow);
      const xStart = Math.max(0, ts.logicalToCoordinate(Math.max(fromIdx, ldnLastIdx - 10)) ?? 0);
      if (yLH !== null) {
        const labelHY = Math.max(86, Math.min(h - 26, yLH - 4));
        const lx = Math.max(8, rightEdge - 148);
        out += `<line x1="${xStart.toFixed(1)}" y1="${yLH.toFixed(1)}" x2="${rightEdge}" y2="${yLH.toFixed(1)}" stroke="rgba(245,158,11,0.58)" stroke-width="1" stroke-dasharray="3 3" />`;
        out += `<rect x="${lx - 4}" y="${(labelHY - 9).toFixed(1)}" width="68" height="12" rx="3" fill="rgba(11, 16, 30, 0.86)" />`;
        out += `<text x="${lx}" y="${labelHY.toFixed(1)}" fill="#fbbf24" font-size="8.5" font-family="JetBrains Mono" font-weight="700">LONDRA HIGH</text>`;
      }
      if (yLL !== null) {
        const labelLY = Math.max(98, Math.min(h - 14, yLL + 11));
        const lx = Math.max(8, rightEdge - 142);
        out += `<line x1="${xStart.toFixed(1)}" y1="${yLL.toFixed(1)}" x2="${rightEdge}" y2="${yLL.toFixed(1)}" stroke="rgba(245,158,11,0.58)" stroke-width="1" stroke-dasharray="3 3" />`;
        out += `<rect x="${lx - 4}" y="${(labelLY - 9).toFixed(1)}" width="62" height="12" rx="3" fill="rgba(11, 16, 30, 0.86)" />`;
        out += `<text x="${lx}" y="${labelLY.toFixed(1)}" fill="#fbbf24" font-size="8.5" font-family="JetBrains Mono" font-weight="700">LONDRA LOW</text>`;
      }
    }
    svg.innerHTML = out;
  },

  renderSMCOverlay() {
    const svg = document.getElementById('smc-svg');
    if (!svg) return;
    const muted = AppState.prefs.mutedInds || [];
    if (!AppState.term.indicators.has('smc') || muted.includes('smc') || !this.mainChart || !this.mainSeries || !AppState.term.bars.length) {
      svg.innerHTML = '';
      return;
    }
    const bars = AppState.term.bars;
    const { fvgs, orderBlocks, structures, liquidityPools } = detectSmartMoneyStructures(bars);
    const w = svg.clientWidth || 800;
    const rightEdge = Math.max(200, w - 74);
    const ts = this.mainChart.timeScale();
    const asset = DataLayer.findAsset(AppState.term.symbol);
    const dec = asset ? asset.decimals : 2;
    const idxToX = idx => {
      const x = ts.logicalToCoordinate(idx);
      return x !== null ? Math.max(0, Math.min(rightEdge - 16, x)) : 40;
    };
    const hasVpvr = (AppState.term.indicators.has('vpvr') && !muted.includes('vpvr')) || (AppState.term.indicators.has('frvp') && !muted.includes('frvp'));
    const labelLimitX = hasVpvr ? Math.max(120, rightEdge - 190) : rightEdge - 96;
    const smcSvgH = svg.clientHeight || 420;
    const placedSmcYs = [];
    const clampSmcY = rawY => {
      let y = Math.max(88, Math.min(smcSvgH - 14, rawY));
      let guard = 0;
      while (placedSmcYs.some(py => Math.abs(py - y) < 18) && guard < 14) {
        y += 18;
        if (y > smcSvgH - 14) y = Math.max(88, rawY - guard * 18);
        guard++;
      }
      placedSmcYs.push(y);
      return y;
    };
    let out = '';
    fvgs.forEach(f => {
      const y1 = this.mainSeries.priceToCoordinate(f.top);
      const y2 = this.mainSeries.priceToCoordinate(f.bottom);
      if (y1 === null || y2 === null) return;
      const x1 = idxToX(f.startIdx);
      const top = Math.min(y1, y2);
      const h = Math.max(4, Math.abs(y2 - y1));
      const ceY = top + h * 0.5;
      const cePrice = (f.top + f.bottom) / 2;
      const isBull = f.dir === 'bull';
      const fill = isBull ? 'rgba(16, 185, 129, 0.15)' : 'rgba(244, 63, 94, 0.15)';
      const stroke = isBull ? 'rgba(16, 185, 129, 0.72)' : 'rgba(244, 63, 94, 0.72)';
      const txtCol = isBull ? '#34d399' : '#fb7185';
      const bw = Math.max(20, rightEdge - x1);
      out += `<rect x="${x1.toFixed(1)}" y="${top.toFixed(1)}" width="${bw.toFixed(1)}" height="${h.toFixed(1)}" fill="${fill}" stroke="${stroke}" stroke-width="0.9" stroke-dasharray="3 2" />`;
      out += `<line x1="${x1.toFixed(1)}" y1="${ceY.toFixed(1)}" x2="${rightEdge.toFixed(1)}" y2="${ceY.toFixed(1)}" stroke="${stroke}" stroke-width="0.85" stroke-dasharray="2 3" />`;
      const textX = Math.min(x1 + 6, labelLimitX);
      const textY = clampSmcY(top + 11);
      const lbl = `${isBull ? 'FVG+' : 'FVG-'} ${formatPrice(cePrice, dec)}`;
      const pw = lbl.length * 5.6 + 10;
      out += `<rect x="${(textX - 4).toFixed(1)}" y="${(textY - 10).toFixed(1)}" width="${pw.toFixed(1)}" height="13" rx="3" fill="rgba(11, 16, 30, 0.88)" stroke="${stroke}" stroke-width="0.6" />`;
      out += `<text x="${textX.toFixed(1)}" y="${textY.toFixed(1)}" fill="${txtCol}" font-size="8.5" font-family="JetBrains Mono" font-weight="700">${lbl}</text>`;
    });
    orderBlocks.forEach(o => {
      const y1 = this.mainSeries.priceToCoordinate(o.top);
      const y2 = this.mainSeries.priceToCoordinate(o.bottom);
      if (y1 === null || y2 === null) return;
      const x1 = idxToX(o.idx);
      const top = Math.min(y1, y2);
      const h = Math.max(6, Math.abs(y2 - y1));
      const isBull = o.dir === 'bull';
      const fill = isBull ? 'rgba(56, 189, 248, 0.14)' : 'rgba(168, 85, 247, 0.14)';
      const stroke = isBull ? '#38bdf8' : '#a855f7';
      out += `<rect x="${x1.toFixed(1)}" y="${top.toFixed(1)}" width="${Math.max(24, rightEdge - x1).toFixed(1)}" height="${h.toFixed(1)}" fill="${fill}" stroke="${stroke}" stroke-width="1" />`;
      const obTextX = Math.min(x1 + 6, labelLimitX);
      const obTextY = clampSmcY(top + 11);
      const obLbl = isBull ? 'OB+' : 'OB-';
      out += `<rect x="${(obTextX - 4).toFixed(1)}" y="${(obTextY - 10).toFixed(1)}" width="28" height="13" rx="3" fill="rgba(11, 16, 30, 0.88)" stroke="${stroke}" stroke-width="0.6" />`;
      out += `<text x="${obTextX.toFixed(1)}" y="${obTextY.toFixed(1)}" fill="${stroke}" font-size="8.5" font-family="JetBrains Mono" font-weight="700">${obLbl}</text>`;
    });
    structures.forEach(st => {
      const y = this.mainSeries.priceToCoordinate(st.price);
      if (y === null || y < 20 || y > smcSvgH - 12) return;
      const x1 = idxToX(st.fromIdx);
      const x2 = idxToX(st.toIdx);
      const left = Math.min(x1, x2);
      const right = Math.max(left + 22, Math.max(x1, x2));
      const isChoch = st.type === 'CHoCH';
      const col = st.dir === 'bull' ? (isChoch ? '#22d3ee' : '#10b981') : (isChoch ? '#f97316' : '#f43f5e');
      out += `<line x1="${left.toFixed(1)}" y1="${y.toFixed(1)}" x2="${right.toFixed(1)}" y2="${y.toFixed(1)}" stroke="${col}" stroke-width="1.3" stroke-dasharray="${isChoch ? '4 2' : 'none'}" />`;
      const midX = (left + right) / 2 - 18;
      out += `<rect x="${midX.toFixed(1)}" y="${(y - 13).toFixed(1)}" width="36" height="12" rx="3" fill="rgba(11, 16, 30, 0.9)" stroke="${col}" stroke-width="0.7" />`;
      out += `<text x="${(midX + 4).toFixed(1)}" y="${(y - 4.5).toFixed(1)}" fill="${col}" font-size="8" font-family="JetBrains Mono" font-weight="700">${st.type}</text>`;
    });
    liquidityPools.forEach(lp => {
      const y = this.mainSeries.priceToCoordinate(lp.price);
      if (y === null || y < 20 || y > smcSvgH - 12) return;
      const x1 = idxToX(lp.idx);
      const col = lp.kind === 'BSL' ? '#fb923c' : '#c084fc';
      out += `<line x1="${x1.toFixed(1)}" y1="${y.toFixed(1)}" x2="${rightEdge.toFixed(1)}" y2="${y.toFixed(1)}" stroke="${col}" stroke-width="1" stroke-dasharray="2 3" />`;
      const lx = Math.max(x1 + 4, rightEdge - 72);
      out += `<rect x="${lx.toFixed(1)}" y="${(y - 12).toFixed(1)}" width="32" height="11" rx="2.5" fill="rgba(11, 16, 30, 0.88)" />`;
      out += `<text x="${(lx + 4).toFixed(1)}" y="${(y - 4).toFixed(1)}" fill="${col}" font-size="8" font-family="JetBrains Mono" font-weight="700">${lp.kind}</text>`;
    });
    svg.innerHTML = out;
  },

  renderProOverlays() {
    const svg = document.getElementById('pro-overlays-svg');
    if (!svg) return;
    const muted = AppState.prefs.mutedInds || [];
    const hasHtf = AppState.term.indicators.has('htf_candles') && !muted.includes('htf_candles');
    const hasFp = AppState.term.indicators.has('footprint') && !muted.includes('footprint');
    const hasGaps = AppState.term.indicators.has('price_gaps') && !muted.includes('price_gaps');
    const hasRounds = AppState.term.indicators.has('round_levels') && !muted.includes('round_levels');
    const showSess = AppState.prefs.sessionBreaks !== false;
    const showVisHL = AppState.prefs.showVisHiLo !== false;
    if ((!hasHtf && !hasFp && !hasGaps && !hasRounds && !showSess && !showVisHL) || !this.mainChart || !this.mainSeries || !AppState.term.bars.length) {
      svg.innerHTML = '';
      return;
    }
    const bars = AppState.term.bars;
    const ts = this.mainChart.timeScale();
    const w = svg.clientWidth || 800;
    const h = svg.clientHeight || 420;
    const rightEdge = Math.max(180, w - 74);
    const range = ts.getVisibleLogicalRange();
    const fromIdx = range ? Math.max(0, Math.floor(range.from)) : 0;
    const toIdx = range ? Math.min(bars.length - 1, Math.ceil(range.to)) : bars.length - 1;
    let out = '';

    if (showSess && toIdx > fromIdx) {
      let lastX = -100;
      const sessStroke = AppState.theme === 'dark' ? 'rgba(148, 163, 184, 0.22)' : 'rgba(15, 23, 42, 0.14)';
      for (let i = Math.max(1, fromIdx); i <= toIdx; i++) {
        const dayCur = Math.floor(bars[i].time / 86400);
        const dayPrev = Math.floor(bars[i - 1].time / 86400);
        if (dayCur !== dayPrev) {
          const x = ts.logicalToCoordinate(i);
          if (x !== null && x > 12 && x < rightEdge - 10 && x - lastX > 36) {
            lastX = x;
            const dt = new Date(bars[i].time * 1000).toLocaleDateString('tr-TR', { day: '2-digit', month: 'short' });
            out += `<line x1="${x.toFixed(1)}" y1="6" x2="${x.toFixed(1)}" y2="${(h - 24).toFixed(1)}" stroke="${sessStroke}" stroke-width="1" stroke-dasharray="3 4" />`;
            out += `<text x="${(x + 3).toFixed(1)}" y="${(h - 28).toFixed(1)}" fill="rgba(148,163,184,0.72)" font-size="9" font-family="JetBrains Mono">${dt}</text>`;
          }
        }
      }
    }

    if (showVisHL && toIdx >= fromIdx && ['candlestick', 'hollow', 'bar', 'highlow', 'heikin', 'line', 'stepline', 'area', 'baseline'].includes(AppState.term.chartType)) {
      let maxHi = -Infinity, maxIdx = -1, minLo = Infinity, minIdx = -1;
      for (let i = fromIdx; i <= toIdx; i++) {
        if (bars[i].high > maxHi) { maxHi = bars[i].high; maxIdx = i; }
        if (bars[i].low < minLo) { minLo = bars[i].low; minIdx = i; }
      }
      const asset = DataLayer.findAsset(AppState.term.symbol);
      const dec = asset ? asset.decimals : 2;
      const ccy = this.getDisplayCurrencyInfo(asset);
      if (maxIdx >= 0) {
        const hx = ts.logicalToCoordinate(maxIdx);
        const hy = this.mainSeries.priceToCoordinate(maxHi);
        if (hx !== null && hy !== null && hx > 20 && hx < rightEdge - 20) {
          const lbl = `Y ${formatPrice(maxHi * ccy.factor, dec)}`;
          const bw = Math.max(58, lbl.length * 6.1 + 10);
          const bx = Math.max(6, Math.min(rightEdge - bw - 4, hx - bw / 2));
          const by = Math.max(6, hy - 18);
          out += `<rect x="${bx.toFixed(1)}" y="${by.toFixed(1)}" width="${bw.toFixed(1)}" height="14" rx="3" fill="rgba(8,153,129,0.88)" />`;
          out += `<text x="${(bx + 5).toFixed(1)}" y="${(by + 10).toFixed(1)}" fill="#ffffff" font-size="9" font-family="JetBrains Mono" font-weight="700">${lbl}</text>`;
        }
      }
      if (minIdx >= 0) {
        const lx = ts.logicalToCoordinate(minIdx);
        const ly = this.mainSeries.priceToCoordinate(minLo);
        if (lx !== null && ly !== null && lx > 20 && lx < rightEdge - 20) {
          const lbl = `D ${formatPrice(minLo * ccy.factor, dec)}`;
          const bw = Math.max(58, lbl.length * 6.1 + 10);
          const bx = Math.max(6, Math.min(rightEdge - bw - 4, lx - bw / 2));
          const by = Math.min(h - 32, ly + 4);
          out += `<rect x="${bx.toFixed(1)}" y="${by.toFixed(1)}" width="${bw.toFixed(1)}" height="14" rx="3" fill="rgba(242,54,69,0.88)" />`;
          out += `<text x="${(bx + 5).toFixed(1)}" y="${(by + 10).toFixed(1)}" fill="#ffffff" font-size="9" font-family="JetBrains Mono" font-weight="700">${lbl}</text>`;
        }
      }
    }

    if (hasHtf) {
      const groups = aggregateHTFCandles(bars, 4);
      groups.forEach(g => {
        if (g.endIdx < fromIdx || g.startIdx > toIdx) return;
        const x1 = ts.logicalToCoordinate(g.startIdx);
        const x2 = ts.logicalToCoordinate(g.endIdx);
        const yO = this.mainSeries.priceToCoordinate(g.open);
        const yC = this.mainSeries.priceToCoordinate(g.close);
        const yH = this.mainSeries.priceToCoordinate(g.high);
        const yL = this.mainSeries.priceToCoordinate(g.low);
        if (x1 === null || x2 === null || yO === null || yC === null || yH === null || yL === null) return;
        const left = Math.max(0, Math.min(x1, x2) - 4);
        const right = Math.min(rightEdge, Math.max(x1, x2) + 4);
        const bw = Math.max(8, right - left);
        const isBull = g.close >= g.open;
        const fill = isBull ? 'rgba(16, 185, 129, 0.08)' : 'rgba(244, 63, 94, 0.08)';
        const stroke = isBull ? 'rgba(16, 185, 129, 0.6)' : 'rgba(244, 63, 94, 0.6)';
        const top = Math.min(yO, yC);
        const bh = Math.max(3, Math.abs(yC - yO));
        const midX = left + bw / 2;
        out += `<line x1="${midX.toFixed(1)}" y1="${yH.toFixed(1)}" x2="${midX.toFixed(1)}" y2="${yL.toFixed(1)}" stroke="${stroke}" stroke-width="1" stroke-dasharray="2 2" />`;
        out += `<rect x="${left.toFixed(1)}" y="${top.toFixed(1)}" width="${bw.toFixed(1)}" height="${bh.toFixed(1)}" fill="${fill}" stroke="${stroke}" stroke-width="1.2" rx="2" />`;
      });
    }

    if (hasFp) {
      const fpSeries = computeFootprintSeries(bars);
      let maxAbsDelta = 1;
      for (let i = fromIdx; i <= toIdx; i++) {
        const fp = fpSeries[i];
        if (fp) maxAbsDelta = Math.max(maxAbsDelta, Math.abs(fp.delta));
      }
      const stripBaseY = Math.max(60, h - 8);
      for (let i = fromIdx; i <= toIdx; i++) {
        const fp = fpSeries[i];
        if (!fp) continue;
        const x = ts.logicalToCoordinate(i);
        if (x === null || x < 4 || x > rightEdge) continue;
        const ratio = Math.min(1, Math.abs(fp.delta) / maxAbsDelta);
        const bh = Math.max(4, ratio * 28);
        const col = fp.delta >= 0
          ? (fp.isHighImbalance ? 'rgba(16, 185, 129, 0.92)' : 'rgba(8, 153, 129, 0.56)')
          : (fp.isHighImbalance ? 'rgba(244, 63, 94, 0.92)' : 'rgba(242, 54, 69, 0.56)');
        out += `<rect x="${(x - 3).toFixed(1)}" y="${(stripBaseY - bh).toFixed(1)}" width="6" height="${bh.toFixed(1)}" rx="1" fill="${col}" />`;
        if (fp.isHighImbalance && bh >= 16) {
          out += `<circle cx="${x.toFixed(1)}" cy="${(stripBaseY - bh - 4).toFixed(1)}" r="2" fill="${fp.delta >= 0 ? '#34d399' : '#fb7185'}" />`;
        }
      }
    }

    if (hasGaps) {
      const gaps = detectPriceGaps(bars, 0.06);
      const asset = DataLayer.findAsset(AppState.term.symbol);
      const dec = asset ? asset.decimals : 2;
      gaps.forEach(g => {
        const y1 = this.mainSeries.priceToCoordinate(g.top);
        const y2 = this.mainSeries.priceToCoordinate(g.bottom);
        const x1 = ts.logicalToCoordinate(g.startIdx);
        if (y1 === null || y2 === null || x1 === null) return;
        const left = Math.max(0, Math.min(rightEdge - 24, x1));
        const top = Math.min(y1, y2);
        const gh = Math.max(4, Math.abs(y2 - y1));
        const isUp = g.dir === 'up';
        const fill = isUp ? 'rgba(14, 165, 233, 0.14)' : 'rgba(249, 115, 22, 0.14)';
        const stroke = isUp ? '#38bdf8' : '#fb923c';
        out += `<rect x="${left.toFixed(1)}" y="${top.toFixed(1)}" width="${Math.max(20, rightEdge - left).toFixed(1)}" height="${gh.toFixed(1)}" fill="${fill}" stroke="${stroke}" stroke-width="1" stroke-dasharray="4 3" />`;
        const lbl = `GAP ${isUp ? '▲' : '▼'} %${g.pct.toFixed(2)} (${formatPrice((g.top + g.bottom) / 2, dec)})`;
        out += `<rect x="${(left + 4).toFixed(1)}" y="${(top + 2).toFixed(1)}" width="${Math.max(88, lbl.length * 5.6 + 10).toFixed(1)}" height="12" rx="3" fill="rgba(11,16,30,0.85)" />`;
        out += `<text x="${(left + 9).toFixed(1)}" y="${(top + 11).toFixed(1)}" fill="${stroke}" font-size="8.5" font-family="JetBrains Mono" font-weight="700">${lbl}</text>`;
      });
    }

    if (hasRounds && toIdx >= fromIdx) {
      let minP = Infinity, maxP = -Infinity;
      for (let i = fromIdx; i <= toIdx; i++) {
        if (bars[i].low < minP) minP = bars[i].low;
        if (bars[i].high > maxP) maxP = bars[i].high;
      }
      const span = maxP - minP;
      if (Number.isFinite(span) && span > 0) {
        const asset = DataLayer.findAsset(AppState.term.symbol);
        const dec = asset ? asset.decimals : 2;
        const rawStep = span / 5;
        const pow10 = Math.pow(10, Math.floor(Math.log10(rawStep)));
        const norm = rawStep / pow10;
        const nice = norm <= 1.5 ? 1 : norm <= 3.5 ? 2.5 : norm <= 7 ? 5 : 10;
        const step = nice * pow10;
        const startLvl = Math.ceil(minP / step) * step;
        for (let lvl = startLvl, guard = 0; lvl <= maxP && guard < 12; lvl += step, guard++) {
          const y = this.mainSeries.priceToCoordinate(lvl);
          if (y === null || y < 14 || y > h - 22) continue;
          const lbl = `◎ ${formatPrice(lvl, dec)}`;
          out += `<line x1="0" y1="${y.toFixed(1)}" x2="${rightEdge.toFixed(1)}" y2="${y.toFixed(1)}" stroke="rgba(148,163,184,0.34)" stroke-width="1" stroke-dasharray="2 4" />`;
          out += `<text x="${(rightEdge - Math.max(54, lbl.length * 5.8)).toFixed(1)}" y="${(y - 3).toFixed(1)}" fill="rgba(148,163,184,0.82)" font-size="8.8" font-family="JetBrains Mono" font-weight="600">${lbl}</text>`;
        }
      }
    }

    svg.innerHTML = out;
  },

  renderAutoSRZones() {
    const svg = document.getElementById('autosr-svg');
    if (!svg) return;
    const muted = AppState.prefs.mutedInds || [];
    if (!AppState.term.indicators.has('autosr') || muted.includes('autosr') || !this.mainChart || !this.mainSeries || !AppState.term.bars.length) {
      svg.innerHTML = '';
      return;
    }
    const zones = calcAutoSRZones(AppState.term.bars);
    const w = svg.clientWidth || 800;
    const srSvgH = svg.clientHeight || 420;
    const rightEdge = Math.max(200, w - 70);
    const asset = DataLayer.findAsset(AppState.term.symbol);
    let out = '';
    let rIdx = 1, sIdx = 1;
    const placedSrYs = [];
    zones.forEach(z => {
      const y1 = this.mainSeries.priceToCoordinate(z.high);
      const y2 = this.mainSeries.priceToCoordinate(z.low);
      const yMid = this.mainSeries.priceToCoordinate(z.mid);
      if (y1 === null || y2 === null || yMid === null) return;
      const top = Math.min(y1, y2);
      const h = Math.max(6, Math.abs(y2 - y1));
      const isRes = z.type === 'resistance';
      const fill = isRes ? 'rgba(244, 63, 94, 0.14)' : 'rgba(16, 185, 129, 0.14)';
      const stroke = isRes ? 'rgba(244, 63, 94, 0.68)' : 'rgba(16, 185, 129, 0.68)';
      const tag = isRes ? `R${rIdx++}` : `S${sIdx++}`;
      const pips = '●'.repeat(Math.max(1, Math.min(4, z.touches || 1)));
      const label = `${tag} ${pips} (${z.touches}x) ${formatPrice(z.mid, asset.decimals)}`;
      let pillTop = Math.max(86, Math.min(srSvgH - 22, yMid - 14));
      let guard = 0;
      while (placedSrYs.some(py => Math.abs(py - pillTop) < 16) && guard < 10) {
        pillTop += isRes ? -16 : 16;
        pillTop = Math.max(86, Math.min(srSvgH - 22, pillTop));
        guard++;
      }
      placedSrYs.push(pillTop);
      out += `<rect x="0" y="${top.toFixed(1)}" width="${rightEdge}" height="${h.toFixed(1)}" fill="${fill}" />`;
      out += `<line x1="0" y1="${yMid.toFixed(1)}" x2="${rightEdge}" y2="${yMid.toFixed(1)}" stroke="${stroke}" stroke-width="1" stroke-dasharray="4 3" />`;
      out += `<rect x="10" y="${pillTop.toFixed(1)}" width="${Math.max(108, label.length * 6.2 + 14)}" height="14" rx="3" fill="${isRes ? '#f43f5e' : '#10b981'}" fill-opacity="0.90" />`;
      out += `<text x="16" y="${(pillTop + 10).toFixed(1)}" fill="#ffffff" font-size="9.5" font-family="JetBrains Mono" font-weight="700">${label}</text>`;
    });
    svg.innerHTML = out;
  },

  renderTradeHandles() {
    if (this._isDraggingTradeHandle) return;
    const layer = document.getElementById('trade-handles-layer');
    if (!layer) return;
    if (!FEATURE_FLAGS.SHOW_TRADING || !this.mainChart || !this.mainSeries || AppState.route !== 'chart') {
      layer.innerHTML = '';
      return;
    }
    const sym = AppState.term.symbol;
    const asset = DataLayer.findAsset(sym);
    const dec = asset ? asset.decimals : 2;
    const h = layer.clientHeight || 400;
    const pills = [];

    PaperBroker.state.positions.filter(p => p.symbol === sym).forEach(pos => {
      const yEntry = this.mainSeries.priceToCoordinate(pos.entry);
      if (yEntry !== null && yEntry >= 8 && yEntry <= h - 8) {
        const curPx = PaperBroker.getMarkPrice(sym) || pos.entry;
        const livePnl = (pos.side === 'long' ? (curPx - pos.entry) : (pos.entry - curPx)) * pos.qty;
        pills.push({
          kind: 'pos-entry',
          id: pos.id,
          cls: 'entry',
          y: yEntry,
          price: pos.entry,
          draggable: false,
          text: `${pos.side.toUpperCase()} ${pos.qty} @ ${formatPrice(pos.entry, dec)} (${livePnl >= 0 ? '+' : ''}${livePnl.toFixed(1)}$)`,
          actionsHtml: `
            <span class="tv2-handle-acts">
              <button type="button" class="tv2-handle-btn" data-th-act="be" data-th-id="${pos.id}" title="Stop Loss'u giriş fiyatına çek (Breakeven)">BE</button>
              <button type="button" class="tv2-handle-btn" data-th-act="half" data-th-id="${pos.id}" title="Pozisyonun %50'sini kapat">%50</button>
              <button type="button" class="tv2-handle-btn close" data-th-act="close" data-th-id="${pos.id}" title="Pozisyonu kapat">✕</button>
            </span>
          `
        });
      }
      if (pos.sl) {
        const y = this.mainSeries.priceToCoordinate(pos.sl);
        if (y !== null && y >= 8 && y <= h - 8) {
          const estUsd = (pos.side === 'long' ? (pos.sl - pos.entry) : (pos.entry - pos.sl)) * pos.qty;
          pills.push({
            kind: 'pos-sl',
            id: pos.id,
            cls: 'sl',
            y,
            price: pos.sl,
            draggable: true,
            text: `SL ${formatPrice(pos.sl, dec)} (${estUsd >= 0 ? '+' : ''}${estUsd.toFixed(1)}$)`
          });
        }
      }
      if (pos.tp) {
        const y = this.mainSeries.priceToCoordinate(pos.tp);
        if (y !== null && y >= 8 && y <= h - 8) {
          const estUsd = (pos.side === 'long' ? (pos.tp - pos.entry) : (pos.entry - pos.tp)) * pos.qty;
          const rr = pos.sl && Math.abs(pos.entry - pos.sl) > 0 ? (Math.abs(pos.tp - pos.entry) / Math.abs(pos.entry - pos.sl)).toFixed(2) : null;
          pills.push({
            kind: 'pos-tp',
            id: pos.id,
            cls: 'tp',
            y,
            price: pos.tp,
            draggable: true,
            text: `${pos.tp2 ? 'TP1' : 'TP'} ${formatPrice(pos.tp, dec)} (${estUsd >= 0 ? '+' : ''}${estUsd.toFixed(1)}${rr ? ' · ' + rr + 'R' : ''})`
          });
        }
      }
      if (pos.tp2) {
        const y = this.mainSeries.priceToCoordinate(pos.tp2);
        if (y !== null && y >= 8 && y <= h - 8) {
          const estUsd = (pos.side === 'long' ? (pos.tp2 - pos.entry) : (pos.entry - pos.tp2)) * pos.qty;
          const rr = pos.sl && Math.abs(pos.entry - pos.sl) > 0 ? (Math.abs(pos.tp2 - pos.entry) / Math.abs(pos.entry - pos.sl)).toFixed(2) : null;
          pills.push({
            kind: 'pos-tp2',
            id: pos.id,
            cls: 'tp2',
            y,
            price: pos.tp2,
            draggable: true,
            text: `TP2 ${formatPrice(pos.tp2, dec)} (${estUsd >= 0 ? '+' : ''}${estUsd.toFixed(1)}${rr ? ' · ' + rr + 'R' : ''})`
          });
        }
      }
    });

    PaperBroker.state.orders.filter(o => o.symbol === sym).forEach(o => {
      const y = this.mainSeries.priceToCoordinate(o.entry);
      if (y !== null && y >= 8 && y <= h - 8) {
        pills.push({
          kind: 'ord-entry',
          id: o.id,
          cls: 'ord',
          y,
          price: o.entry,
          draggable: true,
          text: `${o.orderType === 'stop' ? 'STOP' : 'LİMİT'} ${o.side.toUpperCase()} ${formatPrice(o.entry, dec)}`
        });
      }
    });

    layer.innerHTML = pills.map(p => `
      <div class="tv2-handle-pill ${p.cls}" data-th-kind="${p.kind}" data-th-id="${p.id}" style="top:${p.y.toFixed(1)}px;" title="${p.draggable ? 'Yukarı/aşağı sürükleyerek fiyat seviyesini güncelle' : 'Pozisyon kontrol çubuğu'}">
        ${p.draggable ? '<span class="tv2-handle-grip">⋮⋮</span>' : ''}
        <span>${p.text}</span>
        ${p.actionsHtml || ''}
      </div>
    `).join('');

    // Dikey olarak çakışan hapları yatayda kaydırarak üst üste binmeyi ve buton kapanmasını önle
    const placedPills = [];
    layer.querySelectorAll('.tv2-handle-pill').forEach(el => {
      const y = parseFloat(el.style.top) || 0;
      const w = el.offsetWidth || 150;
      let right = 68;
      const rowHits = placedPills.filter(p => Math.abs(p.y - y) < 22).sort((a, b) => a.right - b.right);
      rowHits.forEach(prev => {
        if (right < prev.right + prev.w + 8 && right + w + 8 > prev.right) {
          right = prev.right + prev.w + 8;
        }
      });
      el.style.right = right + 'px';
      placedPills.push({ y, right, w });
    });

    layer.querySelectorAll('.tv2-handle-btn').forEach(btn => {
      btn.addEventListener('mousedown', e => {
        e.preventDefault();
        e.stopPropagation();
      });
      btn.addEventListener('click', e => {
        e.preventDefault();
        e.stopPropagation();
        const act = btn.getAttribute('data-th-act');
        const id = btn.getAttribute('data-th-id');
        if (act === 'be') PaperBroker.movePositionToBreakeven(id);
        else if (act === 'half') PaperBroker.closeHalfPosition(id);
        else if (act === 'close') {
          PaperBroker.closePosition(id, undefined, 'Grafik Hızlı Kapat');
          showToast('Pozisyon grafik üzerinden kapatıldı.', 'info');
        }
        this.renderTradeHandles();
      });
    });

    layer.querySelectorAll('.tv2-handle-pill').forEach(pill => {
      const kind = pill.getAttribute('data-th-kind');
      if (kind === 'pos-entry') return;
      pill.addEventListener('mousedown', e => {
        if (e.target.closest('.tv2-handle-btn')) return;
        e.preventDefault();
        e.stopPropagation();
        if (!this.mainChart || !this.mainSeries) return;
        const id = pill.getAttribute('data-th-id');
        const layerRect = layer.getBoundingClientRect();
        const preview = document.getElementById('tv2-drag-preview');
        this._isDraggingTradeHandle = true;
        this.mainChart.applyOptions({ handleScroll: false, handleScale: false });

        let latestPrice = null;
        const onMove = ev => {
          const cy = Math.max(8, Math.min(layerRect.height - 8, ev.clientY - layerRect.top));
          const pr = this.mainSeries.coordinateToPrice(cy);
          if (pr === null || pr <= 0) return;
          latestPrice = Number(pr.toFixed(dec));
          pill.style.top = cy.toFixed(1) + 'px';
          if (preview) {
            let extraTxt = '';
            if (kind === 'pos-sl' || kind === 'pos-tp' || kind === 'pos-tp2') {
              const pos = PaperBroker.state.positions.find(x => x.id === id);
              if (pos) {
                const est = (pos.side === 'long' ? (latestPrice - pos.entry) : (pos.entry - latestPrice)) * pos.qty;
                let rrStr = '';
                if (kind === 'pos-sl' && pos.tp && Math.abs(pos.entry - latestPrice) > 0) {
                  rrStr = ` · R:R 1:${(Math.abs(pos.tp - pos.entry) / Math.abs(pos.entry - latestPrice)).toFixed(2)}`;
                } else if ((kind === 'pos-tp' || kind === 'pos-tp2') && pos.sl && Math.abs(pos.entry - pos.sl) > 0) {
                  rrStr = ` · R:R 1:${(Math.abs(latestPrice - pos.entry) / Math.abs(pos.entry - pos.sl)).toFixed(2)}`;
                }
                extraTxt = ` · K/Z: ${est >= 0 ? '+' : ''}${est.toFixed(2)} $${rrStr}`;
              }
            }
            const lblPrefix = kind === 'pos-sl' ? 'SL' : kind === 'pos-tp' ? 'TP1' : kind === 'pos-tp2' ? 'TP2' : 'Emir';
            preview.textContent = `${lblPrefix} → ${formatPrice(latestPrice, dec)}${extraTxt}`;
            preview.classList.add('visible');
          }
        };

        const onUp = () => {
          this._isDraggingTradeHandle = false;
          window.removeEventListener('mousemove', onMove);
          window.removeEventListener('mouseup', onUp);
          if (preview) preview.classList.remove('visible');
          this.mainChart?.applyOptions({ handleScroll: true, handleScale: true });
          if (latestPrice === null) {
            this.renderTradeHandles();
            return;
          }
          if (kind === 'pos-sl' || kind === 'pos-tp' || kind === 'pos-tp2') {
            const pos = PaperBroker.state.positions.find(x => x.id === id);
            if (pos) {
              if (kind === 'pos-sl') {
                if ((pos.side === 'long' && latestPrice >= pos.entry) || (pos.side === 'short' && latestPrice <= pos.entry)) {
                  showToast('Stop Loss pozisyon giriş fiyatının doğru tarafında olmalıdır.', 'error');
                  this.renderTradeHandles();
                  return;
                }
                pos.sl = latestPrice;
              } else if (kind === 'pos-tp') {
                if ((pos.side === 'long' && latestPrice <= pos.entry) || (pos.side === 'short' && latestPrice >= pos.entry)) {
                  showToast('Take Profit pozisyon giriş fiyatının kârlı tarafında olmalıdır.', 'error');
                  this.renderTradeHandles();
                  return;
                }
                pos.tp = latestPrice;
              } else if (kind === 'pos-tp2') {
                if ((pos.side === 'long' && latestPrice <= pos.entry) || (pos.side === 'short' && latestPrice >= pos.entry)) {
                  showToast('TP2 pozisyon giriş fiyatının kârlı tarafında olmalıdır.', 'error');
                  this.renderTradeHandles();
                  return;
                }
                pos.tp2 = latestPrice;
              }
              PaperBroker.save();
              this.syncOverlayPriceLines();
              PaperBroker.render();
              const lblPrefix = kind === 'pos-sl' ? 'SL' : kind === 'pos-tp2' ? 'TP2' : 'TP';
              showToast(`${pos.symbol} ${lblPrefix} seviyesi ${formatPrice(latestPrice, dec)} olarak güncellendi.`, 'success');
            }
          } else if (kind === 'ord-entry') {
            const ord = PaperBroker.state.orders.find(x => x.id === id);
            if (ord) {
              ord.entry = latestPrice;
              PaperBroker.save();
              this.syncOverlayPriceLines();
              PaperBroker.render();
              showToast(`${ord.symbol} bekleyen emir fiyatı ${formatPrice(latestPrice, dec)} olarak güncellendi.`, 'success');
            }
          }
        };

        window.addEventListener('mousemove', onMove);
        window.addEventListener('mouseup', onUp);
      });
    });
  },

  buildCompositeScreenshotCanvas: async function () {
    const baseCanvas = this.mainChart.takeScreenshot();
    const out = document.createElement('canvas');
    const hdrH = 38;
    out.width = baseCanvas.width;
    out.height = baseCanvas.height + hdrH;
    const ctx = out.getContext('2d');
    const isDark = AppState.theme === 'dark';
    ctx.fillStyle = isDark ? '#0b1120' : '#f8fafc';
    ctx.fillRect(0, 0, out.width, out.height);

    const asset = DataLayer.findAsset(AppState.term.symbol);
    const lastBar = AppState.term.bars.length ? AppState.term.bars[AppState.term.bars.length - 1] : null;
    const px = lastBar ? lastBar.close : (asset ? asset.price : 0);
    const ccy = this.getDisplayCurrencyInfo(asset);
    ctx.fillStyle = isDark ? '#e2e8f0' : '#0f172a';
    ctx.font = 'bold 14px "JetBrains Mono", monospace';
    ctx.fillText(`ApexChart Pro  ·  ${AppState.term.symbol} (${AppState.term.interval})  ·  ${formatPrice(px * ccy.factor, asset ? asset.decimals : 2)} ${ccy.unit} (${formatPct(asset ? asset.changePct : 0)})`, 14, 24);
    ctx.fillStyle = isDark ? '#94a3b8' : '#64748b';
    ctx.font = '11px "JetBrains Mono", monospace';
    const dtStr = new Date().toLocaleString('tr-TR');
    ctx.fillText(dtStr, Math.max(14, out.width - ctx.measureText(dtStr).width - 14), 23);
    ctx.drawImage(baseCanvas, 0, hdrH);

    const svgIds = ['killzones-svg', 'liquidity-svg', 'smc-svg', 'pro-overlays-svg', 'autosr-svg', 'vpvr-svg', 'drawing-svg'];
    for (const sid of svgIds) {
      const svgEl = document.getElementById(sid);
      if (!svgEl || !svgEl.innerHTML.trim()) continue;
      const sw = svgEl.clientWidth || baseCanvas.width;
      const sh = svgEl.clientHeight || baseCanvas.height;
      const xml = `<svg xmlns="http://www.w3.org/2000/svg" width="${sw}" height="${sh}" viewBox="0 0 ${sw} ${sh}">${svgEl.innerHTML}</svg>`;
      const blob = new Blob([xml], { type: 'image/svg+xml;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      await new Promise(resolve => {
        const img = new Image();
        img.onload = () => {
          try { ctx.drawImage(img, 0, hdrH, baseCanvas.width, baseCanvas.height); } catch {}
          URL.revokeObjectURL(url);
          resolve();
        };
        img.onerror = () => { URL.revokeObjectURL(url); resolve(); };
        img.src = url;
      });
    }
    return out;
  },

  async copyChartImageToClipboard() {
    if (!this.mainChart) return;
    try {
      const canvas = await this.buildCompositeScreenshotCanvas();
      const blob = await new Promise(res => canvas.toBlob(res, 'image/png'));
      if (blob && navigator.clipboard && window.ClipboardItem) {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        showToast('Kompozit grafik görüntüsü PNG olarak panoya kopyalandı.', 'success');
        return;
      }
      const a = document.createElement('a');
      a.href = canvas.toDataURL('image/png');
      a.download = `ApexChart-${AppState.term.symbol}-${AppState.term.interval}.png`;
      a.click();
      showToast('Tarayıcı pano PNG desteklemiyor; dosya indirildi.', 'info');
    } catch {
      showToast('Pano PNG kopyalanamadı.', 'error');
    }
  },

  exportOHLCToCSV() {
    const bars = AppState.term.bars || [];
    if (!bars.length) {
      showToast('Dışa aktarılacak mum verisi yok.', 'info');
      return;
    }
    const asset = DataLayer.findAsset(AppState.term.symbol);
    const dec = asset ? asset.decimals : 2;
    downloadCSV(
      `ApexChart-${AppState.term.symbol}-${AppState.term.interval}-OHLC.csv`,
      ['Zaman (ISO)', 'Unix', 'Açılış', 'Yüksek', 'Düşük', 'Kapanış', 'Hacim'],
      bars.map(b => [
        new Date(b.time * 1000).toISOString(),
        b.time,
        Number(b.open).toFixed(dec),
        Number(b.high).toFixed(dec),
        Number(b.low).toFixed(dec),
        Number(b.close).toFixed(dec),
        Number(b.volume || 0).toFixed(2)
      ])
    );
    showToast(`${bars.length} mum OHLC CSV olarak indirildi.`, 'success');
  },

  stepWatchlistSymbol(dir = 1) {
    const syms = this.getActiveWatchlistSymbols();
    if (!syms.length) return;
    const cur = AppState.term.symbol;
    const idx = syms.indexOf(cur);
    const nextIdx = idx === -1 ? 0 : (idx + dir + syms.length) % syms.length;
    AppState.term.activePaneIdx = 0;
    this.setActivePane(0);
    AppState.term.symbol = syms[nextIdx];
    this.loadActiveSymbol();
  },

  async copyChartSummary() {
    const sym = AppState.term.symbol;
    const asset = DataLayer.findAsset(sym);
    const bars = AppState.term.bars;
    const last = bars.length ? bars[bars.length - 1] : null;
    const px = last ? last.close : asset.price;
    const rsiArr = calcRSI(bars, 14);
    const rsiVal = rsiArr.length ? rsiArr[rsiArr.length - 1].value.toFixed(1) : '--';
    const atrArr = calcATR(bars, 14);
    const atrVal = atrArr.length ? formatPrice(atrArr[atrArr.length - 1].value, asset.decimals) : '--';
    const pv = calcPivotPoints(bars);
    const pvTxt = pv ? ` | Pivot PP:${formatPrice(pv.pp, asset.decimals)} R1:${formatPrice(pv.r1, asset.decimals)} S1:${formatPrice(pv.s1, asset.decimals)}` : '';
    const gauge = computeTechnicalGauge(bars);
    const txt = `📊 ${sym} (${AppState.term.interval}) | Fiyat: ${formatPrice(px, asset.decimals)} (${formatPct(asset.changePct)}) | 24s Y/D: ${formatPrice(asset.high, asset.decimals)}/${formatPrice(asset.low, asset.decimals)} | RSI(14): ${rsiVal} | ATR(14): ${atrVal}${pvTxt} | Teknik Özet: ${gauge.label} (${gauge.buy} Al / ${gauge.neutral} Nötr / ${gauge.sell} Sat) — ApexChart Pro`;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(txt);
      } else {
        const ta = document.createElement('textarea');
        ta.value = txt;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        ta.remove();
      }
      showToast('Grafik ve teknik özet panoya kopyalandı.', 'success');
    } catch {
      showToast(txt, 'info');
    }
  },

  async renderMTFMatrix() {
    const box = document.getElementById('mtf-matrix-box');
    if (!box) return;
    const sym = AppState.term.symbol;
    const asset = DataLayer.findAsset(sym);
    const tfs = [
      { tf: '1m', label: '1dk' },
      { tf: '5m', label: '5dk' },
      { tf: '15m', label: '15dk' },
      { tf: '1h', label: '1sa' },
      { tf: '4h', label: '4sa' },
      { tf: '1d', label: '1G' }
    ];
    box.innerHTML = `<div class="muted-tag" style="padding:10px;text-align:center;">${sym} çoklu zaman dilimi verileri hesaplanıyor...</div>`;

    const rows = await Promise.all(tfs.map(async item => {
      const cacheKey = `${sym}_${item.tf}`;
      const cached = this.mtfCache[cacheKey];
      let bars = null;
      if (cached && Date.now() - cached.ts < 30000) {
        bars = cached.bars;
      } else if (item.tf === AppState.term.interval && AppState.term.bars.length >= 30) {
        bars = AppState.term.bars;
      } else if (asset.isLive) {
        try {
          bars = await DataLayer.fetchBinanceKlines(sym, item.tf, 80);
        } catch {
          bars = DataLayer.generateSampleBars(asset, item.tf, 80);
        }
      } else {
        bars = DataLayer.generateSampleBars(asset, item.tf, 80);
      }
      this.mtfCache[cacheKey] = { ts: Date.now(), bars };
      const e9 = calcEMA(bars, 9);
      const e21 = calcEMA(bars, 21);
      const rsiArr = calcRSI(bars, 14);
      const v9 = e9.length ? e9[e9.length - 1].value : 0;
      const v21 = e21.length ? e21[e21.length - 1].value : 0;
      const rsiVal = rsiArr.length ? rsiArr[rsiArr.length - 1].value : 50;
      const firstC = bars.length > 10 ? bars[bars.length - 10].close : (bars[0]?.close || 1);
      const lastC = bars.length ? bars[bars.length - 1].close : 1;
      const chg = ((lastC - firstC) / (firstC || 1)) * 100;
      let dir = 'flat', dirLabel = 'NÖTR';
      if (v9 > v21 * 1.0005 && rsiVal >= 48) { dir = 'up'; dirLabel = 'YÜKSELİŞ'; }
      else if (v9 < v21 * 0.9995 && rsiVal <= 52) { dir = 'down'; dirLabel = 'DÜŞÜŞ'; }
      return { ...item, dir, dirLabel, rsiVal, chg };
    }));

    const upCount = rows.filter(r => r.dir === 'up').length;
    const downCount = rows.filter(r => r.dir === 'down').length;
    const consDir = upCount >= 4 ? 'up' : downCount >= 4 ? 'down' : 'flat';
    const consLbl = upCount >= 4 ? `${upCount}/${rows.length} Yükseliş Konsensüsü` : downCount >= 4 ? `${downCount}/${rows.length} Düşüş Konsensüsü` : `${upCount} Yükseliş · ${downCount} Düşüş (Karışık)`;

    box.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;font-size:11px;color:var(--text-muted);margin-bottom:8px;">
        <span><strong style="color:var(--text-primary);">${sym}</strong> · EMA(9/21) &amp; RSI(14) uyumu (Geçiş için satıra tıkla)</span>
        <span class="tv2-mtf-pill ${consDir}">${consLbl}</span>
      </div>
      <div class="tv2-mtf-grid">
        ${rows.map(r => `
          <button type="button" class="tv2-mtf-row" data-mtf-tf="${r.tf}" style="text-align:left;cursor:pointer;">
            <span class="mono" style="font-weight:700;">${r.label}</span>
            <span class="tv2-mtf-pill ${r.dir}">${r.dirLabel}</span>
            <span class="mono" style="font-size:10.5px;">RSI ${r.rsiVal.toFixed(0)}</span>
            <span class="mono ${r.chg >= 0 ? 'positive' : 'negative'}" style="text-align:right;font-weight:700;">${r.chg >= 0 ? '+' : ''}${r.chg.toFixed(1)}%</span>
          </button>
        `).join('')}
      </div>
    `;
    box.querySelectorAll('[data-mtf-tf]').forEach(btn => {
      btn.addEventListener('click', () => {
        AppState.term.interval = btn.getAttribute('data-mtf-tf');
        this.loadActiveSymbol();
      });
    });
  },

  renderCorrelationMatrix() {
    const box = document.getElementById('corr-matrix-box');
    if (!box) return;
    const days = AppState.corrDays === 90 ? 90 : 30;
    const pool = Array.from(new Set([AppState.term.symbol, 'BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'NVDA', 'XAUUSD'])).slice(0, 5);
    const res = computePearsonCorrelation(pool, sym => {
      if (sym === AppState.term.symbol && AppState.term.bars.length >= days + 5) return AppState.term.bars;
      const a = DataLayer.findAsset(sym);
      return DataLayer.generateSampleBars(a, AppState.term.interval || '1h', Math.max(95, days + 10));
    }, days);
    const shortSym = s => s.replace('USDT', '');
    const cellStyle = v => {
      if (v >= 0.99) return 'background:var(--accent-soft);color:var(--accent);';
      if (v >= 0.35) return `background:rgba(8,153,129,${Math.min(0.45, v * 0.45).toFixed(2)});color:var(--up);`;
      if (v <= -0.2) return `background:rgba(242,54,69,${Math.min(0.45, Math.abs(v) * 0.45).toFixed(2)});color:var(--down);`;
      return 'background:var(--bg-elevated);color:var(--text-secondary);';
    };
    box.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:8px;">
        <span style="font-size:11px;color:var(--text-muted);">Son ${days} barlık Pearson r (-1 ters, +1 paralel)</span>
        <div class="seg-tabs" style="flex-shrink:0;">
          <button type="button" class="seg-tab ${days === 30 ? 'active' : ''}" data-dock-corr-days="30" style="padding:2px 7px;font-size:10px;">30G</button>
          <button type="button" class="seg-tab ${days === 90 ? 'active' : ''}" data-dock-corr-days="90" style="padding:2px 7px;font-size:10px;">90G</button>
        </div>
      </div>
      <table class="tv2-corr-table">
        <thead>
          <tr>
            <th></th>
            ${res.symbols.map(s => `<th>${shortSym(s)}</th>`).join('')}
          </tr>
        </thead>
        <tbody>
          ${res.symbols.map((s1, i) => `
            <tr>
              <th style="text-align:left;padding-left:4px;">${shortSym(s1)}</th>
              ${res.matrix[i].map((val, j) => {
                const s2 = res.symbols[j];
                const canCmp = i !== j && s2 !== AppState.term.symbol;
                return `<td class="tv2-corr-cell" style="${cellStyle(val)}" ${canCmp ? `data-corr-sym="${s2}" title="Grafikte karşılaştır: ${s2}"` : ''}>${val.toFixed(2)}</td>`;
              }).join('')}
            </tr>
          `).join('')}
        </tbody>
      </table>
    `;
    box.querySelectorAll('.tv2-corr-cell[data-corr-sym]').forEach(cell => {
      cell.addEventListener('click', () => {
        const sym = cell.getAttribute('data-corr-sym');
        if (sym) this.setCompareSymbol(sym);
      });
    });
    box.querySelectorAll('[data-dock-corr-days]').forEach(btn => {
      btn.addEventListener('click', () => {
        AppState.corrDays = Number(btn.getAttribute('data-dock-corr-days')) === 90 ? 90 : 30;
        this.renderCorrelationMatrix();
      });
    });
  },

  setBtSubMode(mode) {
    AppState.term.btMode = mode || 'single';
    document.querySelectorAll('[data-bt-sub]').forEach(b => b.classList.toggle('active', b.getAttribute('data-bt-sub') === AppState.term.btMode));
    const views = {
      single: 'bt-single-view',
      compare: 'bt-compare-view',
      montecarlo: 'bt-mc-view',
      opt: 'bt-opt-view',
      portfolio: 'bt-portfolio-view',
      walkforward: 'bt-wf-view'
    };
    Object.entries(views).forEach(([k, id]) => {
      const el = document.getElementById(id);
      if (el) el.style.display = k === AppState.term.btMode ? 'block' : 'none';
    });
    this.runTerminalBacktest();
  },

  runTerminalBacktest() {
    const bars = AppState.term.bars;
    if (!bars || bars.length < 40) {
      showToast('Backtest için en az 40 mum verisi gereklidir.', 'error');
      return;
    }
    const strategy = document.getElementById('bt-strategy')?.value || 'ema_cross';
    const capital = parseFloat(document.getElementById('bt-capital')?.value) || 10000;
    const slPct = parseFloat(document.getElementById('bt-sl-pct')?.value) || 1.5;
    const tpPct = parseFloat(document.getElementById('bt-tp-pct')?.value) || 3.0;
    const feePct = parseFloat(document.getElementById('bt-fee-pct')?.value) || 0.04;
    const spreadBps = Math.max(0, parseFloat(document.getElementById('bt-spread-bps')?.value) || 0);
    const slippageBps = Math.max(0, parseFloat(document.getElementById('bt-slippage-bps')?.value) || 0);
    const sessionFilter = document.getElementById('bt-session-filter')?.value || 'all';
    const showMarkers = Boolean(document.getElementById('bt-show-markers')?.checked);
    const mode = AppState.term.btMode || 'single';

    const res = runStrategyBacktest(bars, { strategy, capital, slPct, tpPct, feePct, spreadBps, slippageBps, sessionFilter });
    AppState.term.btLastResult = res;
    AppState.term.backtestMarkers = showMarkers ? res.markers : [];
    this.syncMainMarkers();

    const sbEl = document.getElementById('bt-session-breakdown');
    if (sbEl && res.sessionBreakdown) {
      const sessLabels = [
        ['asia', 'Asya'],
        ['london', 'Londra'],
        ['ny', 'New York']
      ];
      sbEl.innerHTML = sessLabels.map(([k, lbl]) => {
        const st = res.sessionBreakdown[k] || { count: 0, wins: 0, pnl: 0 };
        const wr = st.count ? Math.round((st.wins / st.count) * 100) : 0;
        const cls = st.pnl > 0 ? 'positive' : st.pnl < 0 ? 'negative' : '';
        return `
          <div class="bt-session-card">
            <div>
              <div style="font-weight:700;">${lbl}</div>
              <div class="muted-tag mono">${st.count} işlem · %${wr}</div>
            </div>
            <strong class="mono ${cls}">${st.pnl >= 0 ? '+' : ''}${st.pnl.toFixed(1)} $</strong>
          </div>
        `;
      }).join('');
    }

    const retEl = document.getElementById('bt-kpi-ret');
    if (retEl) {
      const bh = Number(res.buyAndHoldRetPct || 0);
      retEl.textContent = `${res.netRetPct >= 0 ? '+' : ''}${res.netRetPct.toFixed(2)}%`;
      retEl.title = `Buy & Hold: ${bh >= 0 ? '+' : ''}${bh.toFixed(2)}%`;
      retEl.className = 'stat-val mono ' + (res.netRetPct >= 0 ? 'positive' : 'negative');
    }
    const setBt = (id, val, cls) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.textContent = val;
      if (cls !== undefined) el.className = 'stat-val mono ' + cls;
    };
    setBt('bt-kpi-wr', `%${res.winRate.toFixed(1)}`, res.winRate >= 50 ? 'positive' : 'negative');
    setBt('bt-kpi-pf', res.profitFactor.toFixed(2), res.profitFactor >= 1.3 ? 'positive' : res.profitFactor < 1 ? 'negative' : '');
    setBt('bt-kpi-sharpe', res.sharpe.toFixed(2), res.sharpe >= 1 ? 'positive' : res.sharpe < 0 ? 'negative' : '');
    setBt('bt-kpi-dd', `%${res.maxDdPct.toFixed(2)}`, res.maxDdPct > 15 ? 'negative' : '');
    const trEl = document.getElementById('bt-kpi-trades');
    if (trEl) {
      const tot = res.trades.length;
      const wins = res.trades.filter(t => t.pnl > 0).length;
      const wPct = tot ? Math.round((wins / tot) * 100) : 0;
      const lPct = tot ? 100 - wPct : 0;
      trEl.innerHTML = `${tot}<div class="bt-wl-bar" title="${wins} Kazanç / ${tot - wins} Kayıp"><span style="width:${wPct}%;background:var(--up);"></span><span style="width:${lPct}%;background:var(--down);"></span></div>`;
    }

    const asset = DataLayer.findAsset(AppState.term.symbol);
    const dec = asset ? asset.decimals : 2;
    const tbody = document.getElementById('bt-trades-tbody');
    if (tbody) {
      tbody.innerHTML = res.trades.slice().reverse().map(t => `
        <tr>
          <td class="mono">#${t.idx}</td>
          <td class="mono ${t.side === 'long' ? 'positive' : 'negative'}" style="font-weight:700;">${t.side.toUpperCase()}</td>
          <td class="num mono">${formatPrice(t.entry, dec)}</td>
          <td class="num mono">${formatPrice(t.exit, dec)}</td>
          <td class="num mono ${t.retPct >= 0 ? 'positive' : 'negative'}">${t.retPct >= 0 ? '+' : ''}${t.retPct.toFixed(2)}%</td>
          <td class="num mono ${t.pnl >= 0 ? 'positive' : 'negative'}" style="font-weight:700;">${t.pnl >= 0 ? '+' : ''}${t.pnl.toFixed(2)} $</td>
          <td>${escapeHtml(t.reason)}</td>
        </tr>
      `).join('') || '<tr><td colspan="7" style="text-align:center;color:var(--text-muted);padding:14px;">Bu periyot ve parametrelerde işlem sinyali oluşmadı.</td></tr>';
    }
    const sCanvas = document.getElementById('bt-single-equity-chart');
    if (sCanvas && typeof window.Chart !== 'undefined') {
      if (equityChartInstances.btSingleChart) { try { equityChartInstances.btSingleChart.destroy(); } catch {} }
      const curve = Array.isArray(res.equityCurve) && res.equityCurve.length ? res.equityCurve : [capital];
      const bhCurve = Array.isArray(res.buyAndHoldCurve) && res.buyAndHoldCurve.length === curve.length ? res.buyAndHoldCurve : null;
      const isDark = AppState.theme === 'dark';
      const upColor = res.netRetPct >= 0 ? '#089981' : '#f23645';
      const fillCol = res.netRetPct >= 0 ? 'rgba(8,153,129,0.16)' : 'rgba(242,54,69,0.16)';
      const datasets = [{
        label: 'Strateji ($)',
        data: curve,
        borderColor: upColor,
        backgroundColor: fillCol,
        borderWidth: 2,
        pointRadius: 0,
        fill: true,
        tension: 0.22
      }];
      if (bhCurve) {
        datasets.push({
          label: 'Buy & Hold ($)',
          data: bhCurve,
          borderColor: '#94a3b8',
          borderWidth: 1.5,
          borderDash: [4, 4],
          pointRadius: 0,
          fill: false,
          tension: 0.15
        });
      }
      equityChartInstances.btSingleChart = new window.Chart(sCanvas.getContext('2d'), {
        type: 'line',
        data: {
          labels: curve.map((_, i) => i === 0 ? 'Başlangıç' : `#${i}`),
          datasets
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: {
              display: true,
              labels: { boxWidth: 10, font: { size: 10 }, color: isDark ? '#9aa3b2' : '#475569' }
            }
          },
          scales: {
            x: { ticks: { color: isDark ? '#9aa3b2' : '#475569', font: { size: 9 }, maxTicksLimit: 6 }, grid: { display: false } },
            y: { ticks: { color: isDark ? '#9aa3b2' : '#475569', font: { size: 9 } }, grid: { color: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.06)' } }
          }
        }
      });
    }

    if (mode === 'compare') {
      const all = runMultiStrategyCompare(bars, { capital, slPct, tpPct, feePct, spreadBps, slippageBps, sessionFilter });
      const cmpBody = document.getElementById('bt-compare-tbody');
      if (cmpBody) {
        cmpBody.innerHTML = all.map(s => `
          <tr>
            <td><span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${s.color};margin-right:6px;"></span><strong>${escapeHtml(s.name)}</strong></td>
            <td class="num mono ${s.netRetPct >= 0 ? 'positive' : 'negative'}" style="font-weight:700;">${s.netRetPct >= 0 ? '+' : ''}${s.netRetPct.toFixed(2)}%</td>
            <td class="num mono">%${s.winRate.toFixed(1)}</td>
            <td class="num mono">${s.profitFactor.toFixed(2)}</td>
            <td class="num mono">%${s.maxDdPct.toFixed(2)}</td>
            <td class="num mono">${s.trades.length}</td>
          </tr>
        `).join('');
      }
      const cCanvas = document.getElementById('bt-compare-chart');
      if (cCanvas && typeof window.Chart !== 'undefined') {
        if (equityChartInstances.btCompareChart) { try { equityChartInstances.btCompareChart.destroy(); } catch {} }
        const maxLen = Math.max(...all.map(a => a.equityCurve.length), 2);
        const labels = Array.from({ length: maxLen }, (_, i) => i === 0 ? '0' : `#${i}`);
        const isDark = AppState.theme === 'dark';
        equityChartInstances.btCompareChart = new window.Chart(cCanvas.getContext('2d'), {
          type: 'line',
          data: {
            labels,
            datasets: all.map(s => ({
              label: s.name.split(' ')[0],
              data: labels.map((_, i) => s.equityCurve[Math.min(i, s.equityCurve.length - 1)]),
              borderColor: s.color,
              borderWidth: 1.8,
              pointRadius: 0,
              tension: 0.2
            }))
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: { legend: { labels: { color: isDark ? '#d1d4dc' : '#0f172a', boxWidth: 10, font: { size: 10 } } } },
            scales: {
              x: { ticks: { color: isDark ? '#9aa3b2' : '#475569', font: { size: 9 } }, grid: { display: false } },
              y: { ticks: { color: isDark ? '#9aa3b2' : '#475569', font: { size: 9 } }, grid: { color: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.06)' } }
            }
          }
        });
      }
    } else if (mode === 'montecarlo') {
      const mc = runMonteCarloSimulation(res.trades, capital, 1000, AppState.prefs?.propDailyDdPct || 5);
      const mcStats = document.getElementById('bt-mc-stats');
      if (mcStats) {
        mcStats.innerHTML = `
          <div class="kpi-box"><span class="stat-label">P5 En Kötü (%5)</span><span class="stat-val mono ${mc.p5RetPct >= 0 ? 'positive' : 'negative'}">${mc.p5RetPct >= 0 ? '+' : ''}${mc.p5RetPct.toFixed(1)}%</span></div>
          <div class="kpi-box"><span class="stat-label">P50 Medyan</span><span class="stat-val mono ${mc.medianRetPct >= 0 ? 'positive' : 'negative'}">${mc.medianRetPct >= 0 ? '+' : ''}${mc.medianRetPct.toFixed(1)}%</span></div>
          <div class="kpi-box"><span class="stat-label">P95 İyimser (%95)</span><span class="stat-val mono positive">${mc.p95RetPct >= 0 ? '+' : ''}${mc.p95RetPct.toFixed(1)}%</span></div>
          <div class="kpi-box"><span class="stat-label">Prop DD İhlal Olasılığı</span><span class="stat-val mono ${mc.propFailProbPct > 35 ? 'negative' : ''}">%${mc.propFailProbPct.toFixed(1)}</span></div>
          <div class="kpi-box"><span class="stat-label">İflas (%50 Kayıp) Riski</span><span class="stat-val mono">%${mc.ruinProbPct.toFixed(1)}</span></div>
        `;
      }
      const mCanvas = document.getElementById('bt-mc-chart');
      if (mCanvas && typeof window.Chart !== 'undefined') {
        if (equityChartInstances.btMcChart) { try { equityChartInstances.btMcChart.destroy(); } catch {} }
        const isDark = AppState.theme === 'dark';
        equityChartInstances.btMcChart = new window.Chart(mCanvas.getContext('2d'), {
          type: 'line',
          data: {
            labels: mc.p50.map((_, i) => `#${i}`),
            datasets: [
              { label: 'P95 İyimser', data: mc.p95, borderColor: '#089981', borderWidth: 1.5, pointRadius: 0, fill: false },
              { label: 'P50 Medyan', data: mc.p50, borderColor: '#2962ff', borderWidth: 2.2, pointRadius: 0, fill: false },
              { label: 'P5 Kötümser', data: mc.p5, borderColor: '#f23645', borderWidth: 1.5, borderDash: [4, 3], pointRadius: 0, fill: false }
            ]
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: { legend: { labels: { color: isDark ? '#d1d4dc' : '#0f172a', boxWidth: 10, font: { size: 10 } } } },
            scales: {
              x: { ticks: { color: isDark ? '#9aa3b2' : '#475569', font: { size: 9 } }, grid: { display: false } },
              y: { ticks: { color: isDark ? '#9aa3b2' : '#475569', font: { size: 9 } }, grid: { color: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.06)' } }
            }
          }
        });
      }
    } else if (mode === 'opt') {
      const grid = document.getElementById('bt-opt-grid');
      const combos = runParameterOptimizer(bars, { strategy, capital, slPct, feePct });
      if (grid) {
        grid.innerHTML = combos.map((c, idx) => `
          <button type="button" class="tv3-opt-card ${idx === 0 ? 'best' : ''}" data-opt-sl="${c.slPct}" data-opt-tp="${c.tpPct}">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;">
              <strong class="mono">SL %${c.slPct} · TP %${c.tpPct} (1:${c.rr})</strong>
              ${idx === 0 ? '<span class="sig-badge sig-buy" style="font-size:9.5px;padding:1px 6px;">EN İYİ</span>' : ''}
            </div>
            <div class="mono ${c.netRetPct >= 0 ? 'positive' : 'negative'}" style="font-size:15px;font-weight:800;">${c.netRetPct >= 0 ? '+' : ''}${c.netRetPct.toFixed(2)}%</div>
            <div class="muted-tag mono" style="margin-top:3px;">WR %${c.winRate.toFixed(1)} · PF ${c.profitFactor.toFixed(2)} · DD %${c.maxDdPct.toFixed(1)}</div>
          </button>
        `).join('');
        grid.querySelectorAll('[data-opt-sl]').forEach(card => {
          card.addEventListener('click', () => {
            const slInp = document.getElementById('bt-sl-pct');
            const tpInp = document.getElementById('bt-tp-pct');
            if (slInp) slInp.value = card.getAttribute('data-opt-sl');
            if (tpInp) tpInp.value = card.getAttribute('data-opt-tp');
            this.setBtSubMode('single');
            showToast('Optimum SL/TP parametreleri uygulandı.', 'success');
          });
        });
      }
    } else if (mode === 'portfolio') {
      const basePool = AppState.watchlist && AppState.watchlist.length ? AppState.watchlist : ['BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'NVDA', 'AAPL'];
      const basket = Array.from(new Set([AppState.term.symbol, ...basePool])).slice(0, 6);
      const getBarsFn = sym => {
        if (sym === AppState.term.symbol && bars.length >= 40) return bars;
        return DataLayer.generateSampleBars(DataLayer.findAsset(sym), AppState.term.interval || '1h', Math.max(120, bars.length || 120));
      };
      const pf = runPortfolioBacktest(basket, getBarsFn, { strategy, capital, slPct, tpPct, feePct });
      const pfStats = document.getElementById('bt-portfolio-stats');
      if (pfStats) {
        pfStats.innerHTML = `
          <div class="kpi-box"><span class="stat-label">Sepet Net Getiri</span><span class="stat-val mono ${pf.netRetPct >= 0 ? 'positive' : 'negative'}">${pf.netRetPct >= 0 ? '+' : ''}${pf.netRetPct.toFixed(2)}%</span></div>
          <div class="kpi-box"><span class="stat-label">Final Sermaye</span><span class="stat-val mono">${formatPrice(pf.finalEquity, 2)} $</span></div>
          <div class="kpi-box"><span class="stat-label">Sepet Win Rate</span><span class="stat-val mono">%${pf.winRate.toFixed(1)}</span></div>
          <div class="kpi-box"><span class="stat-label">Sepet Max DD</span><span class="stat-val mono negative">%${pf.maxDdPct.toFixed(2)}</span></div>
          <div class="kpi-box"><span class="stat-label">Toplam İşlem</span><span class="stat-val mono">${pf.totalTrades} (${basket.length} Varlık)</span></div>
        `;
      }
      const pfTbody = document.getElementById('bt-portfolio-tbody');
      if (pfTbody) {
        pfTbody.innerHTML = pf.results.map(r => `
          <tr>
            <td><strong>${escapeHtml(r.symbol)}</strong></td>
            <td class="num mono ${r.netRetPct >= 0 ? 'positive' : 'negative'}" style="font-weight:700;">${r.netRetPct >= 0 ? '+' : ''}${r.netRetPct.toFixed(2)}%</td>
            <td class="num mono">%${r.winRate.toFixed(1)}</td>
            <td class="num mono">%${r.maxDdPct.toFixed(2)}</td>
            <td class="num mono">${r.trades.length}</td>
          </tr>
        `).join('');
      }
      const pCanvas = document.getElementById('bt-portfolio-chart');
      if (pCanvas && typeof window.Chart !== 'undefined') {
        if (equityChartInstances.btPortfolioChart) { try { equityChartInstances.btPortfolioChart.destroy(); } catch {} }
        const isDark = AppState.theme === 'dark';
        equityChartInstances.btPortfolioChart = new window.Chart(pCanvas.getContext('2d'), {
          type: 'line',
          data: {
            labels: pf.combinedCurve.map((_, i) => i === 0 ? '0' : `#${i}`),
            datasets: [{
              label: `Portföy (${basket.length} Varlık)`,
              data: pf.combinedCurve,
              borderColor: '#089981',
              backgroundColor: 'rgba(8,153,129,0.14)',
              borderWidth: 2.1,
              pointRadius: 0,
              fill: true,
              tension: 0.2
            }]
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: { legend: { labels: { color: isDark ? '#d1d4dc' : '#0f172a', boxWidth: 10, font: { size: 10 } } } },
            scales: {
              x: { ticks: { color: isDark ? '#9aa3b2' : '#475569', font: { size: 9 } }, grid: { display: false } },
              y: { ticks: { color: isDark ? '#9aa3b2' : '#475569', font: { size: 9 } }, grid: { color: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.06)' } }
            }
          }
        });
      }
    } else if (mode === 'walkforward') {
      const wf = runWalkForwardBacktest(bars, { strategy, capital, slPct, tpPct, feePct });
      const wfStats = document.getElementById('bt-wf-stats');
      const wfTbody = document.getElementById('bt-wf-tbody');
      const wfCanvas = document.getElementById('bt-wf-chart');
      if (!wf.isRes || !wf.oosRes) {
        if (wfStats) {
          wfStats.innerHTML = `<div class="kpi-box"><span class="stat-label">Walk-Forward (70/30)</span><span class="stat-val muted-tag">En az 80 mum gerekli (${bars.length} mevcut)</span></div>`;
        }
        if (wfTbody) wfTbody.innerHTML = '<tr><td colspan="6" style="text-align:center;color:var(--text-muted);padding:12px;">Walk-Forward analizi için en az 80 mum gereklidir.</td></tr>';
      } else {
        if (wfStats) {
          wfStats.innerHTML = `
            <div class="kpi-box"><span class="stat-label">Dayanıklılık (Robustness)</span><span class="stat-val mono ${wf.robustnessPct >= 60 ? 'positive' : 'negative'}">%${wf.robustnessPct.toFixed(0)}</span></div>
            <div class="kpi-box"><span class="stat-label">Eğitim (%70 IS) Getiri</span><span class="stat-val mono ${wf.isRes.netRetPct >= 0 ? 'positive' : 'negative'}">${wf.isRes.netRetPct >= 0 ? '+' : ''}${wf.isRes.netRetPct.toFixed(2)}%</span></div>
            <div class="kpi-box"><span class="stat-label">Doğrulama (%30 OOS)</span><span class="stat-val mono ${wf.oosRes.netRetPct >= 0 ? 'positive' : 'negative'}">${wf.oosRes.netRetPct >= 0 ? '+' : ''}${wf.oosRes.netRetPct.toFixed(2)}%</span></div>
            <div class="kpi-box"><span class="stat-label">Seçilen Optimum</span><span class="stat-val mono">SL %${wf.bestParams.slPct} / TP %${wf.bestParams.tpPct}</span></div>
          `;
        }
        if (wfTbody) {
          const paramTag = `SL %${wf.bestParams.slPct} · TP %${wf.bestParams.tpPct}`;
          wfTbody.innerHTML = `
            <tr>
              <td><strong>Eğitim (%70 IS)</strong></td>
              <td class="mono">${paramTag}</td>
              <td class="num mono ${wf.isRes.netRetPct >= 0 ? 'positive' : 'negative'}" style="font-weight:700;">${wf.isRes.netRetPct >= 0 ? '+' : ''}${wf.isRes.netRetPct.toFixed(2)}%</td>
              <td class="num mono">%${wf.isRes.winRate.toFixed(1)}</td>
              <td class="num mono">${wf.isRes.profitFactor.toFixed(2)}</td>
              <td class="num mono">%${wf.isRes.maxDdPct.toFixed(2)}</td>
            </tr>
            <tr>
              <td><strong>Doğrulama (%30 OOS)</strong></td>
              <td class="mono">${paramTag}</td>
              <td class="num mono ${wf.oosRes.netRetPct >= 0 ? 'positive' : 'negative'}" style="font-weight:700;">${wf.oosRes.netRetPct >= 0 ? '+' : ''}${wf.oosRes.netRetPct.toFixed(2)}%</td>
              <td class="num mono">%${wf.oosRes.winRate.toFixed(1)}</td>
              <td class="num mono">${wf.oosRes.profitFactor.toFixed(2)}</td>
              <td class="num mono">%${wf.oosRes.maxDdPct.toFixed(2)}</td>
            </tr>
          `;
        }
        if (wfCanvas && typeof window.Chart !== 'undefined') {
          if (equityChartInstances.btWfChart) { try { equityChartInstances.btWfChart.destroy(); } catch {} }
          const isDark = AppState.theme === 'dark';
          const isLen = wf.isRes.equityCurve.length;
          const labels = wf.stitchedCurve.map((_, i) => i === 0 ? '0' : `#${i}`);
          const isSeries = wf.stitchedCurve.map((v, i) => i < isLen ? v : null);
          const oosSeries = wf.stitchedCurve.map((v, i) => i >= isLen - 1 ? v : null);
          equityChartInstances.btWfChart = new window.Chart(wfCanvas.getContext('2d'), {
            type: 'line',
            data: {
              labels,
              datasets: [
                { label: 'Eğitim (IS %70)', data: isSeries, borderColor: '#2962ff', borderWidth: 2, pointRadius: 0, tension: 0.2 },
                { label: 'OOS Doğrulama (%30)', data: oosSeries, borderColor: '#089981', borderWidth: 2.2, borderDash: [4, 2], pointRadius: 0, tension: 0.2 }
              ]
            },
            options: {
              responsive: true,
              maintainAspectRatio: false,
              plugins: { legend: { labels: { color: isDark ? '#d1d4dc' : '#0f172a', boxWidth: 10, font: { size: 10 } } } },
              scales: {
                x: { ticks: { color: isDark ? '#9aa3b2' : '#475569', font: { size: 9 } }, grid: { display: false } },
                y: { ticks: { color: isDark ? '#9aa3b2' : '#475569', font: { size: 9 } }, grid: { color: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.06)' } }
              }
            }
          });
        }
      }
    }
    const modeLabels = {
      compare: '6 Strateji',
      montecarlo: 'Monte Carlo 1000x',
      opt: 'Parametre Tarama',
      portfolio: 'Portföy Sepeti',
      walkforward: 'Walk-Forward 70/30',
      single: res.trades.length + ' işlem'
    };
    showToast(`Backtest (${modeLabels[mode] || mode}) güncellendi.`, 'success');
  },

  async renderCompareSeries() {
    const cmpSym = AppState.term.compareSymbol;
    const cmpRow = document.getElementById('legend-compare-row');
    const visBtn = document.getElementById('btn-compare-toggle-vis');
    const clrBtn = document.getElementById('btn-compare-clear');
    const normChk = document.getElementById('cmp-pop-norm');
    const isNorm = Boolean(AppState.prefs?.compareNormalized);
    if (normChk) normChk.checked = isNorm;
    const hasCmp = Boolean(cmpSym && cmpSym !== AppState.term.symbol);
    if (visBtn) {
      visBtn.style.display = hasCmp ? '' : 'none';
      visBtn.textContent = AppState.term.compareHidden ? '👁 Karşılaştırmayı Göster' : '🙈 Karşılaştırmayı Gizle';
    }
    if (clrBtn) clrBtn.style.display = hasCmp ? '' : 'none';

    if (!hasCmp || !this.mainChart) {
      if (this.compareSeries) {
        try { this.mainChart.removeSeries(this.compareSeries); } catch {}
        this.compareSeries = null;
      }
      const leftVis = Boolean(AppState.prefs.leftScaleVisible);
      this.mainChart?.priceScale('left').applyOptions({ visible: leftVis });
      document.querySelector('.pane-1 .pane-canvas')?.classList.toggle('has-left-scale', leftVis);
      if (cmpRow) { cmpRow.style.display = 'none'; cmpRow.innerHTML = ''; }
      return;
    }

    if (AppState.term.compareHidden) {
      if (this.compareSeries) {
        try { this.mainChart.removeSeries(this.compareSeries); } catch {}
        this.compareSeries = null;
      }
      const leftVis = Boolean(AppState.prefs.leftScaleVisible);
      this.mainChart.priceScale('left').applyOptions({ visible: leftVis });
      document.querySelector('.pane-1 .pane-canvas')?.classList.toggle('has-left-scale', leftVis);
      if (cmpRow) {
        cmpRow.style.display = 'flex';
        cmpRow.innerHTML = `
          <span class="compare-chip muted">
            <span style="width:7px;height:7px;border-radius:50%;background:#64748b;display:inline-block;"></span>
            <span>Karşılaştırma: <strong>${cmpSym}</strong> (Gizli)</span>
            <button type="button" id="btn-compare-show" class="tool-ctl-btn" style="padding:1px 5px;font-size:10px;">Göster</button>
            <button type="button" id="btn-remove-compare" title="Karşılaştırmayı kaldır" style="color:var(--text-muted);font-weight:700;">✕</button>
          </span>
        `;
        document.getElementById('btn-compare-show')?.addEventListener('click', () => {
          AppState.term.compareHidden = false;
          this.renderCompareSeries();
        });
        document.getElementById('btn-remove-compare')?.addEventListener('click', () => this.setCompareSymbol(null));
      }
      return;
    }

    const asset = DataLayer.findAsset(cmpSym);
    let cmpBars = [];
    if (asset.isLive) {
      try {
        cmpBars = await DataLayer.fetchBinanceKlines(asset.symbol, AppState.term.interval, AppState.term.bars.length || 300);
      } catch {
        cmpBars = DataLayer.generateSampleBars(asset, AppState.term.interval, AppState.term.bars.length || 240);
      }
    } else {
      cmpBars = DataLayer.generateSampleBars(asset, AppState.term.interval, AppState.term.bars.length || 240);
    }

    if (!cmpBars.length || AppState.term.compareSymbol !== cmpSym) return;
    if (this.compareSeries) {
      try { this.mainChart.removeSeries(this.compareSeries); } catch {}
    }
    this.mainChart.priceScale('left').applyOptions({
      visible: true,
      borderColor: this.getPalette().border
    });
    document.querySelector('.pane-1 .pane-canvas')?.classList.add('has-left-scale');
    this.compareSeries = this.mainChart.addLineSeries({
      color: '#f59e0b',
      lineWidth: 2,
      priceScaleId: 'left',
      title: isNorm ? `${cmpSym} (%)` : cmpSym,
      priceFormat: isNorm
        ? { type: 'percent', precision: 2 }
        : { type: 'price', precision: asset.decimals, minMove: Math.pow(10, -asset.decimals) }
    });
    const baseVal = cmpBars[0]?.close || 1;
    const lastCmpVal = cmpBars[cmpBars.length - 1]?.close || baseVal;
    const cmpRetPct = ((lastCmpVal - baseVal) / baseVal) * 100;
    this.compareSeries.setData(cmpBars.map(b => ({
      time: b.time,
      value: isNorm ? Number((((b.close - baseVal) / baseVal) * 100).toFixed(2)) : b.close
    })));

    let pearsonR = null;
    try {
      const corrRes = computePearsonCorrelation(
        [AppState.term.symbol, cmpSym],
        s => (s === AppState.term.symbol ? AppState.term.bars : cmpBars)
      );
      if (corrRes && corrRes.matrix && corrRes.matrix[0]) {
        pearsonR = corrRes.matrix[0][1];
      }
    } catch {}

    if (cmpRow) {
      cmpRow.style.display = 'flex';
      const retCls = cmpRetPct >= 0 ? 'positive' : 'negative';
      const rStr = pearsonR !== null && Number.isFinite(pearsonR) ? `r=${pearsonR.toFixed(2)}` : '';
      cmpRow.innerHTML = `
        <span class="compare-chip">
          <span style="width:7px;height:7px;border-radius:50%;background:#f59e0b;display:inline-block;"></span>
          <span>Karşılaştırma: <strong>${cmpSym}</strong></span>
          <span class="mono ${retCls}" style="font-weight:700;">${formatPct(cmpRetPct)}</span>
          ${rStr ? `<span class="mono" style="color:var(--accent-cyan);font-size:10.5px;" title="Pearson Korelasyonu">${rStr}</span>` : ''}
          <button type="button" id="btn-compare-norm" class="tool-ctl-btn ${isNorm ? 'active' : ''}" style="padding:1px 5px;font-size:10px;" title="% Normalize Modu">% Normalize</button>
          <button type="button" id="btn-compare-hide" class="tool-ctl-btn" style="padding:1px 5px;font-size:10px;" title="Karşılaştırmayı gizle">Gizle</button>
          <button type="button" id="btn-remove-compare" title="Karşılaştırmayı kaldır" style="color:var(--text-muted);font-weight:700;">✕</button>
        </span>
      `;
      document.getElementById('btn-compare-norm')?.addEventListener('click', () => {
        AppState.prefs.compareNormalized = !AppState.prefs.compareNormalized;
        savePrefs();
        this.renderCompareSeries();
      });
      document.getElementById('btn-compare-hide')?.addEventListener('click', () => {
        AppState.term.compareHidden = true;
        this.renderCompareSeries();
      });
      document.getElementById('btn-remove-compare')?.addEventListener('click', () => this.setCompareSymbol(null));
    }
  },

  setCompareSymbol(sym) {
    if (sym && sym === AppState.term.symbol) {
      showToast('Karşılaştırma için aktif grafikten farklı bir sembol seçin.', 'info');
      return;
    }
    AppState.term.compareSymbol = sym || null;
    AppState.term.compareHidden = false;
    this.renderCompareSeries();
    if (sym) showToast(`${sym} karşılaştırma serisi eklendi.`, 'success');
  },

  applyDateRange(rangeKey) {
    AppState.term.activeRange = rangeKey;
    document.querySelectorAll('#chart-range-bar .range-btn[data-range]').forEach(b => {
      b.classList.toggle('active', b.getAttribute('data-range') === rangeKey);
    });
    if (!this.mainChart || !AppState.term.bars.length) return;
    const bars = AppState.term.bars;
    if (rangeKey === 'ALL') {
      this.mainChart.timeScale().fitContent();
      return;
    }
    const lastT = bars[bars.length - 1].time;
    let fromT = bars[0].time;
    if (rangeKey === '1D') fromT = lastT - 86400;
    else if (rangeKey === '5D') fromT = lastT - 5 * 86400;
    else if (rangeKey === '1M') fromT = lastT - 30 * 86400;
    else if (rangeKey === '3M') fromT = lastT - 90 * 86400;
    else if (rangeKey === '6M') fromT = lastT - 180 * 86400;
    else if (rangeKey === 'YTD') {
      const yStart = Date.UTC(new Date(lastT * 1000).getUTCFullYear(), 0, 1) / 1000;
      fromT = Math.max(bars[0].time, yStart);
    } else if (rangeKey === '1Y') fromT = lastT - 365 * 86400;
    else if (rangeKey === '5Y') fromT = lastT - 5 * 365 * 86400;

    if (fromT < bars[0].time && bars.length > 2) {
      showToast(`${AppState.term.interval} zaman diliminde mevcut veri ${rangeKey} aralığından kısa; tüm mumlar gösteriliyor.`, 'info');
    }
    let idx = bars.findIndex(b => b.time >= fromT);
    if (idx === -1) idx = 0;
    const fromIdx = Math.max(0, Math.min(Math.max(0, bars.length - 12), idx));
    this.mainChart.timeScale().setVisibleLogicalRange({ from: fromIdx, to: bars.length + 2 });
  },

  jumpToDate(dateStr) {
    if (!dateStr || !this.mainChart || !AppState.term.bars.length) return;
    const targetTs = Math.floor(new Date(dateStr + 'T12:00:00Z').getTime() / 1000);
    if (isNaN(targetTs)) return;
    const bars = AppState.term.bars;
    let bestIdx = 0, minDiff = Infinity;
    bars.forEach((b, i) => {
      const diff = Math.abs(b.time - targetTs);
      if (diff < minDiff) { minDiff = diff; bestIdx = i; }
    });
    const from = Math.max(0, bestIdx - 30);
    const to = Math.min(bars.length + 2, bestIdx + 30);
    this.mainChart.timeScale().setVisibleLogicalRange({ from, to });
    const matchedDate = formatChartAxisTime(bars[bestIdx].time, AppState.term.settings.timezone);
    showToast(`${dateStr} (en yakın mum: ${matchedDate}) konumuna odaklanıldı.`, 'info');
  },

  toggleFullscreen() {
    const el = document.querySelector('#page-chart .terminal-shell');
    if (!el) return;
    try {
      if (!document.fullscreenElement) {
        el.requestFullscreen?.().catch(() => {});
      } else {
        document.exitFullscreen?.().catch(() => {});
      }
    } catch {}
  },

  syncOverlayPriceLines() {
    if (!this.mainSeries) return;
    this.overlayPriceLines.forEach(pl => {
      try { this.mainSeries.removePriceLine(pl); } catch {}
    });
    this.overlayPriceLines = [];

    const sym = AppState.term.symbol;
    const muted = AppState.prefs.mutedInds || [];
    if (AppState.term.indicators.has('pivots') && !muted.includes('pivots')) {
      const pv = calcPivotPoints(AppState.term.bars);
      if (pv) {
        [
          { price: pv.pp, color: '#eab308', title: 'PP', style: 2 },
          { price: pv.r1, color: '#f23645', title: 'R1', style: 3 },
          { price: pv.r2, color: '#ef4444', title: 'R2', style: 3 },
          { price: pv.s1, color: '#089981', title: 'S1', style: 3 },
          { price: pv.s2, color: '#10b981', title: 'S2', style: 3 }
        ].forEach(lvl => {
          this.overlayPriceLines.push(this.mainSeries.createPriceLine({
            price: lvl.price,
            color: lvl.color,
            lineWidth: 1,
            lineStyle: lvl.style,
            axisLabelVisible: true,
            title: lvl.title
          }));
        });
      }
    }

    if (AppState.term.indicators.has('sessions') && !muted.includes('sessions')) {
      const sv = calcSessionsLevels(AppState.term.bars);
      if (sv) {
        [
          { price: sv.pdh, color: '#38bdf8', title: 'PDH', style: 2 },
          { price: sv.pdl, color: '#38bdf8', title: 'PDL', style: 2 },
          { price: sv.pwh, color: '#a855f7', title: 'PWH', style: 3 },
          { price: sv.pwl, color: '#a855f7', title: 'PWL', style: 3 }
        ].forEach(lvl => {
          this.overlayPriceLines.push(this.mainSeries.createPriceLine({
            price: lvl.price,
            color: lvl.color,
            lineWidth: 1,
            lineStyle: lvl.style,
            axisLabelVisible: true,
            title: lvl.title
          }));
        });
      }
    }

    if (AppState.term.indicators.has('ict_opens') && !muted.includes('ict_opens')) {
      const opens = this.computeICTOpenLevels(AppState.term.bars);
      if (opens) {
        [
          { price: opens.dailyOpen, color: '#38bdf8', title: 'DO (00:00)', style: 2 },
          { price: opens.nyMidnightOpen, color: '#f59e0b', title: 'NY MO (05:00)', style: 2 },
          { price: opens.weeklyOpen, color: '#a855f7', title: 'WO (Haftalık)', style: 3 }
        ].filter(lvl => Number.isFinite(lvl.price)).forEach(lvl => {
          this.overlayPriceLines.push(this.mainSeries.createPriceLine({
            price: lvl.price,
            color: lvl.color,
            lineWidth: 1,
            lineStyle: lvl.style,
            axisLabelVisible: true,
            title: lvl.title
          }));
        });
      }
    }

    if (FEATURE_FLAGS.SHOW_TRADING) {
      PaperBroker.state.positions.filter(p => p.symbol === sym).forEach(pos => {
        const col = pos.side === 'long' ? '#089981' : '#f23645';
        this.overlayPriceLines.push(this.mainSeries.createPriceLine({
          price: pos.entry,
          color: col,
          lineWidth: 2,
          lineStyle: 0,
          axisLabelVisible: true,
          title: `${pos.side.toUpperCase()} (${pos.qty})`
        }));
        if (pos.sl) {
          this.overlayPriceLines.push(this.mainSeries.createPriceLine({
            price: pos.sl,
            color: '#f23645',
            lineWidth: 1,
            lineStyle: 2,
            axisLabelVisible: true,
            title: 'SL'
          }));
        }
        if (pos.tp) {
          this.overlayPriceLines.push(this.mainSeries.createPriceLine({
            price: pos.tp,
            color: '#089981',
            lineWidth: 1,
            lineStyle: 2,
            axisLabelVisible: true,
            title: pos.tp2 ? 'TP1' : 'TP'
          }));
        }
        if (pos.tp2) {
          this.overlayPriceLines.push(this.mainSeries.createPriceLine({
            price: pos.tp2,
            color: '#0d9488',
            lineWidth: 1,
            lineStyle: 2,
            axisLabelVisible: true,
            title: 'TP2'
          }));
        }
      });

      PaperBroker.state.orders.filter(o => o.symbol === sym).forEach(o => {
        this.overlayPriceLines.push(this.mainSeries.createPriceLine({
          price: o.entry,
          color: '#f59e0b',
          lineWidth: 1,
          lineStyle: 1,
          axisLabelVisible: true,
          title: `LİMİT ${o.side.toUpperCase()}`
        }));
      });
    }

    AlertsEngine.alerts.filter(a => !a.triggered && a.symbol === sym && ['above', 'below'].includes(a.condition) && a.price > 0).forEach(a => {
      this.overlayPriceLines.push(this.mainSeries.createPriceLine({
        price: a.price,
        color: '#a855f7',
        lineWidth: 1,
        lineStyle: 3,
        axisLabelVisible: true,
        title: 'ALARM'
      }));
    });

    const rrp = AppState.term.rrPreview;
    if (rrp && rrp.symbol === sym && Number.isFinite(rrp.entry) && Number.isFinite(rrp.sl)) {
      this.overlayPriceLines.push(this.mainSeries.createPriceLine({
        price: rrp.entry,
        color: '#38bdf8',
        lineWidth: 2,
        lineStyle: 2,
        axisLabelVisible: true,
        title: 'PLAN GİRİŞ'
      }));
      this.overlayPriceLines.push(this.mainSeries.createPriceLine({
        price: rrp.sl,
        color: '#f23645',
        lineWidth: 2,
        lineStyle: 2,
        axisLabelVisible: true,
        title: 'PLAN SL'
      }));
      if (Number.isFinite(rrp.tp) && rrp.tp > 0) {
        this.overlayPriceLines.push(this.mainSeries.createPriceLine({
          price: rrp.tp,
          color: '#089981',
          lineWidth: 2,
          lineStyle: 2,
          axisLabelVisible: true,
          title: `PLAN TP (1:${rrp.rr || '--'})`
        }));
      }
    }

    const rPos = AppState.term.replay?.active ? AppState.term.replayPractice?.position : null;
    if (rPos && rPos.symbol === sym) {
      this.overlayPriceLines.push(this.mainSeries.createPriceLine({
        price: rPos.entry,
        color: rPos.side === 'long' ? '#10b981' : '#f23645',
        lineWidth: 2,
        lineStyle: 0,
        axisLabelVisible: true,
        title: `REPLAY ${rPos.side.toUpperCase()}`
      }));
      this.overlayPriceLines.push(this.mainSeries.createPriceLine({
        price: rPos.sl,
        color: '#f23645',
        lineWidth: 1,
        lineStyle: 2,
        axisLabelVisible: true,
        title: 'REPLAY SL'
      }));
      this.overlayPriceLines.push(this.mainSeries.createPriceLine({
        price: rPos.tp,
        color: '#089981',
        lineWidth: 1,
        lineStyle: 2,
        axisLabelVisible: true,
        title: 'REPLAY TP'
      }));
    }
  },

  syncSubPanes() {
    const inds = AppState.term.indicators;
    const muted = AppState.prefs.mutedInds || [];
    const cfg = AppState.prefs.indConfig || DEFAULT_PREFS.indConfig;
    const bars = AppState.term.bars;
    const p = this.getPalette();
    const showSub = id => inds.has(id) && !muted.includes(id);

    // RSI Pane (+ RSI Sinyal EMA gösterge içi gösterge)
    const rsiPane = document.getElementById('pane-rsi');
    if (showSub('rsi') || showSub('rsi_ma')) {
      const rc = cfg.rsi || { period: 14, color: '#a855f7' };
      const rsiP = Number(rc.period) || 14;
      rsiPane.classList.add('active');
      if (!this.rsiChart) {
        this.rsiChart = LightweightCharts.createChart(document.getElementById('tv-rsi-chart'), {
          layout: { background: { color: p.bg }, textColor: p.text, fontFamily: "'JetBrains Mono', monospace", fontSize: 10 },
          grid: { vertLines: { color: p.grid }, horzLines: { color: p.grid } },
          rightPriceScale: { borderColor: p.border },
          timeScale: { borderColor: p.border, visible: false }
        });
        this.rsiSeries = this.rsiChart.addLineSeries({ color: rc.color || '#a855f7', lineWidth: 1.5, priceLineVisible: false });
        this.rsiMaSeries = this.rsiChart.addLineSeries({ color: '#f59e0b', lineWidth: 1.3, priceLineVisible: false, title: 'EMA(14)' });
        this.rsiSeries.createPriceLine({ price: 70, color: 'rgba(242,54,69,0.5)', lineWidth: 1, lineStyle: 2, axisLabelVisible: false });
        this.rsiSeries.createPriceLine({ price: 30, color: 'rgba(8,153,129,0.5)', lineWidth: 1, lineStyle: 2, axisLabelVisible: false });
      }
      this.rsiSeries.applyOptions({ color: rc.color || '#a855f7' });
      const rsiData = calcRSI(bars, rsiP);
      this.rsiSeries.setData(rsiData);
      if (this.rsiMaSeries) {
        this.rsiMaSeries.setData(showSub('rsi_ma') ? calcRSISignal(bars, rsiP, 14) : []);
      }
      if (rsiData.length) {
        const rv = rsiData[rsiData.length - 1].value;
        document.getElementById('rsi-val').textContent = rv.toFixed(2);
        this.updateSubPaneBadge('rsi-status', rv >= 70 ? 'Aşırı Alım' : rv <= 30 ? 'Aşırı Satım' : 'Nötr', rv >= 70 ? 'overbought' : rv <= 30 ? 'oversold' : '');
      }
    } else {
      rsiPane.classList.remove('active');
    }

    // Stochastic RSI Pane
    const stochPane = document.getElementById('pane-stoch');
    if (stochPane) {
      if (showSub('stochrsi')) {
        stochPane.classList.add('active');
        if (!this.stochChart) {
          this.stochChart = LightweightCharts.createChart(document.getElementById('tv-stoch-chart'), {
            layout: { background: { color: p.bg }, textColor: p.text, fontFamily: "'JetBrains Mono', monospace", fontSize: 10 },
            grid: { vertLines: { color: p.grid }, horzLines: { color: p.grid } },
            rightPriceScale: { borderColor: p.border },
            timeScale: { borderColor: p.border, visible: false }
          });
          this.stochKSeries = this.stochChart.addLineSeries({ color: '#2962ff', lineWidth: 1.5, priceLineVisible: false });
          this.stochDSeries = this.stochChart.addLineSeries({ color: '#f97316', lineWidth: 1.4, priceLineVisible: false });
          this.stochKSeries.createPriceLine({ price: 80, color: 'rgba(242,54,69,0.45)', lineWidth: 1, lineStyle: 2, axisLabelVisible: false });
          this.stochKSeries.createPriceLine({ price: 20, color: 'rgba(8,153,129,0.45)', lineWidth: 1, lineStyle: 2, axisLabelVisible: false });
        }
        const st = calcStochRSI(bars, 14, 14, 3, 3);
        this.stochKSeries.setData(st.k);
        this.stochDSeries.setData(st.d);
        if (st.k.length) {
          const kvNum = st.k[st.k.length - 1].value;
          const dv = st.d.length ? st.d[st.d.length - 1].value.toFixed(1) : '--';
          document.getElementById('stoch-val').textContent = `%K ${kvNum.toFixed(1)} / %D ${dv}`;
          this.updateSubPaneBadge('stoch-status', kvNum >= 80 ? 'Aşırı Alım' : kvNum <= 20 ? 'Aşırı Satım' : 'Nötr', kvNum >= 80 ? 'overbought' : kvNum <= 20 ? 'oversold' : '');
        }
      } else {
        stochPane.classList.remove('active');
      }
    }

    // MACD Pane
    const macdPane = document.getElementById('pane-macd');
    if (showSub('macd')) {
      macdPane.classList.add('active');
      if (!this.macdChart) {
        this.macdChart = LightweightCharts.createChart(document.getElementById('tv-macd-chart'), {
          layout: { background: { color: p.bg }, textColor: p.text, fontFamily: "'JetBrains Mono', monospace", fontSize: 10 },
          grid: { vertLines: { color: p.grid }, horzLines: { color: p.grid } },
          rightPriceScale: { borderColor: p.border },
          timeScale: { borderColor: p.border, visible: false }
        });
        this.macdHistSeries = this.macdChart.addHistogramSeries({ priceLineVisible: false });
        this.macdSeries = this.macdChart.addLineSeries({ color: '#2962ff', lineWidth: 1.5, priceLineVisible: false });
        this.macdSigSeries = this.macdChart.addLineSeries({ color: '#f97316', lineWidth: 1.5, priceLineVisible: false });
      }
      const m = calcMACD(bars);
      this.macdHistSeries.setData(m.hist);
      this.macdSeries.setData(m.macd);
      this.macdSigSeries.setData(m.sig);
      if (m.macd.length) {
        const mv = m.macd[m.macd.length - 1].value;
        const sv = m.sig.length ? m.sig[m.sig.length - 1].value : mv;
        document.getElementById('macd-val').textContent = mv.toFixed(2);
        this.updateSubPaneBadge('macd-status', mv > sv ? 'Pozitif' : mv < sv ? 'Negatif' : 'Nötr', mv > sv ? 'pos' : mv < sv ? 'neg' : '');
      }
    } else {
      macdPane.classList.remove('active');
    }

    // CCI Pane
    const cciPane = document.getElementById('pane-cci');
    if (cciPane) {
      if (showSub('cci')) {
        const cc = cfg.cci || { period: 20, color: '#f59e0b' };
        cciPane.classList.add('active');
        if (!this.cciChart) {
          this.cciChart = LightweightCharts.createChart(document.getElementById('tv-cci-chart'), {
            layout: { background: { color: p.bg }, textColor: p.text, fontFamily: "'JetBrains Mono', monospace", fontSize: 10 },
            grid: { vertLines: { color: p.grid }, horzLines: { color: p.grid } },
            rightPriceScale: { borderColor: p.border },
            timeScale: { borderColor: p.border, visible: false }
          });
          this.cciSeries = this.cciChart.addLineSeries({ color: cc.color || '#f59e0b', lineWidth: 1.5, priceLineVisible: false });
          this.cciSeries.createPriceLine({ price: 100, color: 'rgba(242,54,69,0.45)', lineWidth: 1, lineStyle: 2, axisLabelVisible: false });
          this.cciSeries.createPriceLine({ price: -100, color: 'rgba(8,153,129,0.45)', lineWidth: 1, lineStyle: 2, axisLabelVisible: false });
        }
        this.cciSeries.applyOptions({ color: cc.color || '#f59e0b' });
        const cciData = calcCCI(bars, Number(cc.period) || 20);
        this.cciSeries.setData(cciData);
        if (cciData.length) {
          const cv = cciData[cciData.length - 1].value;
          document.getElementById('cci-val').textContent = cv.toFixed(1);
          this.updateSubPaneBadge('cci-status', cv >= 100 ? 'Yüksek (+100)' : cv <= -100 ? 'Düşük (-100)' : 'Nötr', cv >= 100 ? 'overbought' : cv <= -100 ? 'oversold' : '');
        }
      } else {
        cciPane.classList.remove('active');
      }
    }

    // ATR Pane
    const atrPane = document.getElementById('pane-atr');
    if (showSub('atr')) {
      const ac = cfg.atr || { period: 14, color: '#06b6d4' };
      atrPane.classList.add('active');
      if (!this.atrChart) {
        this.atrChart = LightweightCharts.createChart(document.getElementById('tv-atr-chart'), {
          layout: { background: { color: p.bg }, textColor: p.text, fontFamily: "'JetBrains Mono', monospace", fontSize: 10 },
          grid: { vertLines: { color: p.grid }, horzLines: { color: p.grid } },
          rightPriceScale: { borderColor: p.border },
          timeScale: { borderColor: p.border, visible: false }
        });
        this.atrSeries = this.atrChart.addLineSeries({ color: ac.color || '#06b6d4', lineWidth: 1.5, priceLineVisible: false });
      }
      this.atrSeries.applyOptions({ color: ac.color || '#06b6d4' });
      const atrData = calcATR(bars, Number(ac.period) || 14);
      this.atrSeries.setData(atrData);
      if (atrData.length) {
        const av = atrData[atrData.length - 1].value;
        const lastPx = bars.length ? bars[bars.length - 1].close : 1;
        const atrPct = lastPx > 0 ? (av / lastPx) * 100 : 0;
        document.getElementById('atr-val').textContent = av.toFixed(2);
        this.updateSubPaneBadge('atr-status', atrPct >= 1.5 ? 'Yüksek Vol.' : 'Normal', atrPct >= 1.5 ? 'high' : '');
      }
    } else {
      atrPane.classList.remove('active');
    }

    // Williams %R Pane
    const willrPane = document.getElementById('pane-willr');
    if (willrPane) {
      if (showSub('willr')) {
        const wc = cfg.willr || { period: 14, color: '#fb7185' };
        willrPane.classList.add('active');
        if (!this.willrChart) {
          this.willrChart = LightweightCharts.createChart(document.getElementById('tv-willr-chart'), {
            layout: { background: { color: p.bg }, textColor: p.text, fontFamily: "'JetBrains Mono', monospace", fontSize: 10 },
            grid: { vertLines: { color: p.grid }, horzLines: { color: p.grid } },
            rightPriceScale: { borderColor: p.border },
            timeScale: { borderColor: p.border, visible: false }
          });
          this.willrSeries = this.willrChart.addLineSeries({ color: wc.color || '#fb7185', lineWidth: 1.5, priceLineVisible: false });
          this.willrSeries.createPriceLine({ price: -20, color: 'rgba(242,54,69,0.45)', lineWidth: 1, lineStyle: 2, axisLabelVisible: false });
          this.willrSeries.createPriceLine({ price: -80, color: 'rgba(8,153,129,0.45)', lineWidth: 1, lineStyle: 2, axisLabelVisible: false });
        }
        this.willrSeries.applyOptions({ color: wc.color || '#fb7185' });
        const wrData = calcWilliamsR(bars, Number(wc.period) || 14);
        this.willrSeries.setData(wrData);
        if (wrData.length) {
          const wv = wrData[wrData.length - 1].value;
          document.getElementById('willr-val').textContent = wv.toFixed(1);
          this.updateSubPaneBadge('willr-status', wv >= -20 ? 'Aşırı Alım' : wv <= -80 ? 'Aşırı Satım' : 'Nötr', wv >= -20 ? 'overbought' : wv <= -80 ? 'oversold' : '');
        }
      } else {
        willrPane.classList.remove('active');
      }
    }

    // OBV Pane (+ OBV EMA gösterge içi sinyal)
    const obvPane = document.getElementById('pane-obv');
    if (obvPane) {
      if (showSub('obv') || showSub('obv_ema')) {
        const oc = cfg.obv || { period: 14, color: '#22d3ee' };
        obvPane.classList.add('active');
        if (!this.obvChart) {
          this.obvChart = LightweightCharts.createChart(document.getElementById('tv-obv-chart'), {
            layout: { background: { color: p.bg }, textColor: p.text, fontFamily: "'JetBrains Mono', monospace", fontSize: 10 },
            grid: { vertLines: { color: p.grid }, horzLines: { color: p.grid } },
            rightPriceScale: { borderColor: p.border },
            timeScale: { borderColor: p.border, visible: false }
          });
          this.obvSeries = this.obvChart.addLineSeries({ color: oc.color || '#22d3ee', lineWidth: 1.6, priceLineVisible: false });
          this.obvEmaSeries = this.obvChart.addLineSeries({ color: '#f59e0b', lineWidth: 1.3, priceLineVisible: false, title: 'EMA(20)' });
        }
        this.obvSeries.applyOptions({ color: oc.color || '#22d3ee' });
        const obvData = calcOBV(bars);
        this.obvSeries.setData(obvData);
        if (this.obvEmaSeries) {
          this.obvEmaSeries.setData(showSub('obv_ema') ? calcOBVEma(bars, 20) : []);
        }
        if (obvData.length) {
          const cur = obvData[obvData.length - 1].value;
          const prev = obvData[Math.max(0, obvData.length - 6)].value;
          document.getElementById('obv-val').textContent = formatCompact(cur);
          this.updateSubPaneBadge('obv-status', cur > prev ? 'Birikim' : cur < prev ? 'Dağıtım' : 'Yatay', cur > prev ? 'pos' : cur < prev ? 'neg' : '');
        }
      } else {
        obvPane.classList.remove('active');
      }
    }

    // ADX (14) Pane
    const adxPane = document.getElementById('pane-adx');
    if (adxPane) {
      if (showSub('adx')) {
        const ac = cfg.adx || { period: 14, color: '#f59e0b' };
        adxPane.classList.add('active');
        if (!this.adxChart) {
          this.adxChart = LightweightCharts.createChart(document.getElementById('tv-adx-chart'), {
            layout: { background: { color: p.bg }, textColor: p.text, fontFamily: "'JetBrains Mono', monospace", fontSize: 10 },
            grid: { vertLines: { color: p.grid }, horzLines: { color: p.grid } },
            rightPriceScale: { borderColor: p.border },
            timeScale: { borderColor: p.border, visible: false }
          });
          this.adxSeries = this.adxChart.addLineSeries({ color: ac.color || '#f59e0b', lineWidth: 1.8, priceLineVisible: false });
          this.pdiSeries = this.adxChart.addLineSeries({ color: '#10b981', lineWidth: 1.1, priceLineVisible: false });
          this.mdiSeries = this.adxChart.addLineSeries({ color: '#f43f5e', lineWidth: 1.1, priceLineVisible: false });
          this.adxSeries.createPriceLine({ price: 25, color: 'rgba(245,158,11,0.45)', lineWidth: 1, lineStyle: 2, axisLabelVisible: false });
        }
        this.adxSeries.applyOptions({ color: ac.color || '#f59e0b' });
        const adxObj = calcADX(bars, Number(ac.period) || 14);
        this.adxSeries.setData(adxObj.adx);
        this.pdiSeries.setData(adxObj.pdi);
        this.mdiSeries.setData(adxObj.mdi);
        if (adxObj.adx.length) {
          const xv = adxObj.adx[adxObj.adx.length - 1].value;
          document.getElementById('adx-val').textContent = xv.toFixed(1);
          this.updateSubPaneBadge('adx-status', xv >= 25 ? 'Güçlü Trend' : 'Zayıf Trend', xv >= 25 ? 'strong' : '');
        }
      } else {
        adxPane.classList.remove('active');
      }
    }

    // CVD (Kümülatif Hacim Deltası) Pane
    const cvdPane = document.getElementById('pane-cvd');
    if (cvdPane) {
      if (showSub('cvd')) {
        const cvc = cfg.cvd || { period: 14, color: '#089981' };
        cvdPane.classList.add('active');
        if (!this.cvdChart) {
          this.cvdChart = LightweightCharts.createChart(document.getElementById('tv-cvd-chart'), {
            layout: { background: { color: p.bg }, textColor: p.text, fontFamily: "'JetBrains Mono', monospace", fontSize: 10 },
            grid: { vertLines: { color: p.grid }, horzLines: { color: p.grid } },
            rightPriceScale: { borderColor: p.border },
            timeScale: { borderColor: p.border, visible: false }
          });
          this.cvdHistSeries = this.cvdChart.addHistogramSeries({ priceLineVisible: false });
          this.cvdLineSeries = this.cvdChart.addLineSeries({ color: cvc.color || '#089981', lineWidth: 1.8, priceLineVisible: false });
          this.cvdLineSeries.createPriceLine({ price: 0, color: 'rgba(148,163,184,0.35)', lineWidth: 1, lineStyle: 2, axisLabelVisible: false });
        }
        this.cvdLineSeries.applyOptions({ color: cvc.color || '#089981' });
        const cv = calcCVD(bars);
        this.cvdHistSeries.setData(cv.deltaHist);
        this.cvdLineSeries.setData(cv.cvdLine);
        if (cv.cvdLine.length) {
          const cvVal = cv.cvdLine[cv.cvdLine.length - 1].value;
          const cvEl = document.getElementById('cvd-val');
          if (cvEl) cvEl.textContent = formatCompact(cvVal);
          this.updateSubPaneBadge('cvd-status', cvVal > 0 ? 'Alıcı Delta' : cvVal < 0 ? 'Satıcı Delta' : 'Nötr', cvVal > 0 ? 'pos' : cvVal < 0 ? 'neg' : '');
        }
      } else {
        cvdPane.classList.remove('active');
      }
    }

    // PINE SCRIPT ALT PANEL
    const pinePaneEl = document.getElementById('pane-pine');
    if (pinePaneEl) {
      const showPineSub = showSub('custom_formula') && this._pineLastResult?.ok && this._pineLastResult?.pane === 'sub' && this._pineLastResult.plots.length > 0;
      if (showPineSub) {
        pinePaneEl.classList.add('active');
        if (!this.pineChart) {
          this.pineChart = LightweightCharts.createChart(document.getElementById('tv-pine-chart'), {
            layout: { background: { color: p.bg }, textColor: p.text, fontFamily: "'JetBrains Mono', monospace", fontSize: 10 },
            grid: { vertLines: { color: p.grid }, horzLines: { color: p.grid } },
            rightPriceScale: { borderColor: p.border },
            timeScale: { borderColor: p.border, visible: false }
          });
        }
        (this.pineSeriesList || []).forEach(s => { try { this.pineChart.removeSeries(s); } catch {} });
        this.pineSeriesList = [];
        this._pineLastResult.plots.forEach((pl, idx) => {
          if (!pl.data.length) return;
          const s = this.pineChart.addLineSeries({
            color: pl.color || '#38bdf8',
            lineWidth: idx === 0 ? 1.8 : 1.4,
            priceLineVisible: false,
            title: pl.title || 'Pine'
          });
          s.setData(pl.data);
          if (idx === 0) {
            (this._pineLastResult.hlines || []).forEach(hl => {
              s.createPriceLine({
                price: hl.value,
                color: hl.color || '#64748b',
                lineWidth: 1,
                lineStyle: 2,
                axisLabelVisible: false,
                title: hl.title || ''
              });
            });
          }
          this.pineSeriesList.push(s);
        });
        const firstPl = this._pineLastResult.plots[0];
        const lastPt = firstPl?.data?.[firstPl.data.length - 1];
        const titleEl = document.getElementById('pine-pane-title');
        const valEl = document.getElementById('pine-sub-val');
        if (titleEl) titleEl.textContent = `Pine: ${this._pineLastResult.plots.map(x => x.title).join(' / ').slice(0, 34)}`;
        if (valEl) valEl.textContent = lastPt ? Number(lastPt.value).toFixed(2) : '--';
      } else {
        pinePaneEl.classList.remove('active');
      }
    }

    // MFI (Para Akışı Endeksi) Alt Panel
    const mfiPane = document.getElementById('pane-mfi');
    if (mfiPane) {
      if (showSub('mfi')) {
        const mc = cfg.mfi || { period: 14, color: '#38bdf8' };
        mfiPane.classList.add('active');
        if (!this.mfiChart) {
          this.mfiChart = LightweightCharts.createChart(document.getElementById('tv-mfi-chart'), {
            layout: { background: { color: p.bg }, textColor: p.text, fontFamily: "'JetBrains Mono', monospace", fontSize: 10 },
            grid: { vertLines: { color: p.grid }, horzLines: { color: p.grid } },
            rightPriceScale: { borderColor: p.border },
            timeScale: { borderColor: p.border, visible: false }
          });
          this.mfiSeries = this.mfiChart.addLineSeries({ color: mc.color || '#38bdf8', lineWidth: 1.6, priceLineVisible: false });
          this.mfiSeries.createPriceLine({ price: 80, color: 'rgba(242,54,69,0.5)', lineWidth: 1, lineStyle: 2, axisLabelVisible: false });
          this.mfiSeries.createPriceLine({ price: 20, color: 'rgba(8,153,129,0.5)', lineWidth: 1, lineStyle: 2, axisLabelVisible: false });
        }
        this.mfiSeries.applyOptions({ color: mc.color || '#38bdf8' });
        const mfiData = calcMFI(bars, Number(mc.period) || 14);
        this.mfiSeries.setData(mfiData);
        if (mfiData.length) {
          const mv = mfiData[mfiData.length - 1].value;
          const mvEl = document.getElementById('mfi-val');
          if (mvEl) mvEl.textContent = mv.toFixed(1);
          this.updateSubPaneBadge('mfi-status', mv >= 80 ? 'Aşırı Alım' : mv <= 20 ? 'Aşırı Satım' : 'Nötr', mv >= 80 ? 'overbought' : mv <= 20 ? 'oversold' : '');
        }
      } else {
        mfiPane.classList.remove('active');
      }
    }

    // CMF (Chaikin Para Akışı) Alt Panel
    const cmfPane = document.getElementById('pane-cmf');
    if (cmfPane) {
      if (showSub('cmf')) {
        const cmc = cfg.cmf || { period: 20, color: '#10b981' };
        cmfPane.classList.add('active');
        if (!this.cmfChart) {
          this.cmfChart = LightweightCharts.createChart(document.getElementById('tv-cmf-chart'), {
            layout: { background: { color: p.bg }, textColor: p.text, fontFamily: "'JetBrains Mono', monospace", fontSize: 10 },
            grid: { vertLines: { color: p.grid }, horzLines: { color: p.grid } },
            rightPriceScale: { borderColor: p.border },
            timeScale: { borderColor: p.border, visible: false }
          });
          this.cmfSeries = this.cmfChart.addHistogramSeries({ priceLineVisible: false });
          this.cmfSeries.createPriceLine({ price: 0, color: 'rgba(148,163,184,0.45)', lineWidth: 1, lineStyle: 2, axisLabelVisible: false });
        }
        const cmfData = calcCMF(bars, Number(cmc.period) || 20);
        this.cmfSeries.setData(cmfData);
        if (cmfData.length) {
          const cv = cmfData[cmfData.length - 1].value;
          const cvEl = document.getElementById('cmf-val');
          if (cvEl) cvEl.textContent = cv.toFixed(3);
          this.updateSubPaneBadge('cmf-status', cv > 0.05 ? 'Para Girişi' : cv < -0.05 ? 'Para Çıkışı' : 'Nötr', cv > 0.05 ? 'pos' : cv < -0.05 ? 'neg' : '');
        }
      } else {
        cmfPane.classList.remove('active');
      }
    }

    // ROC (Değişim Oranı %) Alt Panel
    const rocPane = document.getElementById('pane-roc');
    if (rocPane) {
      if (showSub('roc')) {
        const rc = cfg.roc || { period: 12, color: '#f97316' };
        rocPane.classList.add('active');
        if (!this.rocChart) {
          this.rocChart = LightweightCharts.createChart(document.getElementById('tv-roc-chart'), {
            layout: { background: { color: p.bg }, textColor: p.text, fontFamily: "'JetBrains Mono', monospace", fontSize: 10 },
            grid: { vertLines: { color: p.grid }, horzLines: { color: p.grid } },
            rightPriceScale: { borderColor: p.border },
            timeScale: { borderColor: p.border, visible: false }
          });
          this.rocSeries = this.rocChart.addLineSeries({ color: rc.color || '#f97316', lineWidth: 1.6, priceLineVisible: false });
          this.rocSeries.createPriceLine({ price: 0, color: 'rgba(148,163,184,0.45)', lineWidth: 1, lineStyle: 2, axisLabelVisible: false });
        }
        this.rocSeries.applyOptions({ color: rc.color || '#f97316' });
        const rocData = calcROC(bars, Number(rc.period) || 12);
        this.rocSeries.setData(rocData);
        if (rocData.length) {
          const rv = rocData[rocData.length - 1].value;
          const rvEl = document.getElementById('roc-val');
          if (rvEl) rvEl.textContent = `${rv >= 0 ? '+' : ''}${rv.toFixed(2)}%`;
          this.updateSubPaneBadge('roc-status', rv > 0 ? 'Pozitif İvme' : rv < 0 ? 'Negatif İvme' : 'Nötr', rv > 0 ? 'pos' : rv < 0 ? 'neg' : '');
        }
      } else {
        rocPane.classList.remove('active');
      }
    }

    requestAnimationFrame(() => {
      this.resizeAll();
      const range = this.mainChart.timeScale().getVisibleLogicalRange();
      if (range) {
        if (this.rsiChart && (showSub('rsi') || showSub('rsi_ma'))) this.rsiChart.timeScale().setVisibleLogicalRange(range);
        if (this.stochChart && showSub('stochrsi')) this.stochChart.timeScale().setVisibleLogicalRange(range);
        if (this.macdChart && showSub('macd')) this.macdChart.timeScale().setVisibleLogicalRange(range);
        if (this.cciChart && showSub('cci')) this.cciChart.timeScale().setVisibleLogicalRange(range);
        if (this.atrChart && showSub('atr')) this.atrChart.timeScale().setVisibleLogicalRange(range);
        if (this.willrChart && showSub('willr')) this.willrChart.timeScale().setVisibleLogicalRange(range);
        if (this.mfiChart && showSub('mfi')) this.mfiChart.timeScale().setVisibleLogicalRange(range);
        if (this.cmfChart && showSub('cmf')) this.cmfChart.timeScale().setVisibleLogicalRange(range);
        if (this.rocChart && showSub('roc')) this.rocChart.timeScale().setVisibleLogicalRange(range);
        if (this.obvChart && (showSub('obv') || showSub('obv_ema'))) this.obvChart.timeScale().setVisibleLogicalRange(range);
        if (this.adxChart && showSub('adx')) this.adxChart.timeScale().setVisibleLogicalRange(range);
        if (this.cvdChart && showSub('cvd')) this.cvdChart.timeScale().setVisibleLogicalRange(range);
        if (this.pineChart && showSub('custom_formula') && this._pineLastResult?.pane === 'sub') this.pineChart.timeScale().setVisibleLogicalRange(range);
      }
    });
  },

  updateIndicatorMenuUI() {
    const inds = AppState.term.indicators;
    document.getElementById('ind-count').textContent = inds.size;
    const activePill = document.getElementById('ind-active-pill');
    if (activePill) activePill.textContent = `Aktif: ${inds.size}`;
    document.querySelectorAll('#indicators-menu .ind-option').forEach(btn => {
      const id = btn.getAttribute('data-ind');
      const active = inds.has(id);
      btn.classList.toggle('active', active);
      btn.querySelector('.ind-check').textContent = active ? '✓' : '';
    });
  },

  openIndSettingsModal(indId) {
    const cfg = (AppState.prefs.indConfig || DEFAULT_PREFS.indConfig)[indId];
    if (!cfg) return;
    AppState.term.editingIndId = indId;
    const titles = {
      sma20: 'SMA Ayarları',
      sma50: 'SMA Uzun Ayarları',
      ema9: 'EMA Hızlı Ayarları',
      ema21: 'EMA Orta Ayarları',
      ema50: 'EMA 50 Ayarları',
      ema200: 'EMA 200 Ayarları',
      vwma20: 'VWMA (Hacim Ağırlıklı Ort.) Ayarları',
      hma20: 'HMA (Hull Hareketli Ort.) Ayarları',
      mtf_ema: 'MTF EMA (Çoklu Zaman) Ayarları',
      bb: 'Bollinger Bantları',
      keltner: 'Keltner Kanalı',
      supertrend: 'Supertrend',
      donchian: 'Donchian Kanalı',
      rsi: 'RSI Osilatörü',
      cci: 'CCI Osilatörü',
      atr: 'ATR Volatilite',
      willr: 'Williams %R',
      mfi: 'MFI (Para Akışı Endeksi)',
      cmf: 'CMF (Chaikin Para Akışı)',
      roc: 'ROC (Değişim Oranı %)',
      obv: 'OBV (On-Balance Hacim)',
      adx: 'ADX Trend Gücü',
      cvd: 'CVD Hacim Deltası'
    };
    document.getElementById('ind-settings-title').textContent = titles[indId] || 'Gösterge Parametreleri';
    document.getElementById('ind-set-period').value = cfg.period || 14;
    const multWrap = document.getElementById('ind-set-mult-wrap');
    if (cfg.mult !== undefined) {
      multWrap.style.display = 'block';
      document.getElementById('ind-set-mult').value = cfg.mult;
    } else {
      multWrap.style.display = 'none';
    }
    document.getElementById('ind-set-color').value = cfg.color || '#2962ff';
    AppActions.openModal?.('ind-settings-modal');
  },

  applyIndSettings() {
    const id = AppState.term.editingIndId;
    if (!id) return;
    if (!AppState.prefs.indConfig) AppState.prefs.indConfig = { ...DEFAULT_PREFS.indConfig };
    const cur = { ...(AppState.prefs.indConfig[id] || { period: 14, color: '#2962ff' }) };
    cur.period = Math.max(2, Math.min(500, Number(document.getElementById('ind-set-period').value) || cur.period));
    if (cur.mult !== undefined) {
      cur.mult = Math.max(0.2, Math.min(10, Number(document.getElementById('ind-set-mult').value) || cur.mult));
    }
    cur.color = document.getElementById('ind-set-color').value || cur.color;
    AppState.prefs.indConfig[id] = cur;
    savePrefs();
    AppActions.closeModal?.('ind-settings-modal');
    this.rebuildSeries(true);
    showToast('Gösterge parametreleri güncellendi.', 'success');
  },

  resetIndSettingsToDefault() {
    const id = AppState.term.editingIndId;
    const def = id && DEFAULT_PREFS.indConfig[id] ? DEFAULT_PREFS.indConfig[id] : null;
    if (!def) return;
    document.getElementById('ind-set-period').value = def.period || 14;
    if (def.mult !== undefined) document.getElementById('ind-set-mult').value = def.mult;
    document.getElementById('ind-set-color').value = def.color || '#2962ff';
  },

  updateSubPaneBadge(id, text, cls = '') {
    const el = document.getElementById(id);
    if (!el) return;
    el.textContent = text;
    el.className = 'sub-pane-status' + (cls ? ' ' + cls : '');
  },

  toggleMuteAllInds() {
    const inds = Array.from(AppState.term.indicators);
    if (!inds.length) return;
    const muted = AppState.prefs.mutedInds || [];
    const allMuted = inds.every(id => muted.includes(id));
    AppState.prefs.mutedInds = allMuted ? [] : [...inds];
    savePrefs();
    const btn = document.getElementById('legend-hide-all-btn');
    if (btn) btn.classList.toggle('active', !allMuted);
    this.rebuildSeries(true);
    showToast(allMuted ? 'Tüm göstergeler görünür yapıldı.' : 'Tüm göstergeler geçici olarak gizlendi.', 'info');
  },

  exportBacktestCSV() {
    const res = AppState.term.btLastResult;
    if (!res || !Array.isArray(res.trades) || !res.trades.length) {
      showToast('Dışa aktarılacak backtest işlemi bulunamadı.', 'info');
      return;
    }
    const asset = DataLayer.findAsset(AppState.term.symbol);
    const dec = asset ? asset.decimals : 2;
    downloadCSV(
      `backtest-${AppState.term.symbol}-${AppState.term.interval}.csv`,
      ['No', 'Yön', 'Giriş', 'Çıkış', 'Getiri %', 'Net PnL ($)', 'Kapanış Nedeni'],
      res.trades.map(t => [
        t.idx, t.side.toUpperCase(),
        Number(t.entry).toFixed(dec), Number(t.exit).toFixed(dec),
        t.retPct.toFixed(2), t.pnl.toFixed(2), t.reason
      ])
    );
    showToast('Backtest işlem listesi CSV olarak indirildi.', 'success');
  },

  renderShortcutsModal(query = '', cat = 'all') {
    const catsEl = document.getElementById('shortcuts-cats');
    const listEl = document.getElementById('shortcuts-list');
    if (!listEl) return;
    if (catsEl) {
      const allCats = [{ id: 'all', label: 'Tümü' }, ...CHART_SHORTCUT_GROUPS.map(g => ({ id: g.id, label: g.label }))];
      catsEl.innerHTML = allCats.map(c => `<button type="button" class="sc-cat-pill ${cat === c.id ? 'active' : ''}" data-sc-cat="${c.id}">${c.label}</button>`).join('');
      catsEl.querySelectorAll('[data-sc-cat]').forEach(btn => {
        btn.addEventListener('click', () => {
          const q = document.getElementById('shortcuts-search')?.value || '';
          this.renderShortcutsModal(q, btn.getAttribute('data-sc-cat'));
        });
      });
    }
    const q = String(query || '').trim().toLocaleLowerCase('tr');
    const rows = [];
    CHART_SHORTCUT_GROUPS.forEach(g => {
      if (cat !== 'all' && g.id !== cat) return;
      g.items.forEach(item => {
        if (!q || item.desc.toLocaleLowerCase('tr').includes(q) || item.keys.toLocaleLowerCase('tr').includes(q)) {
          rows.push(`<div class="tv2-sc-row"><span>${escapeHtml(item.desc)}</span><kbd class="kbd">${escapeHtml(item.keys)}</kbd></div>`);
        }
      });
    });
    listEl.innerHTML = rows.join('') || '<div class="empty-state" style="padding:20px;">Eşleşen kısayol bulunamadı.</div>';
  },

  getLegendValueMap() {
    const bars = AppState.term.bars;
    const inds = AppState.term.indicators;
    const cfg = AppState.prefs.indConfig || DEFAULT_PREFS.indConfig;
    const sigKey = `${AppState.term.symbol}|${AppState.term.interval}|${bars.length}|${bars[bars.length - 1]?.close}|${Array.from(inds).sort().join(',')}|${JSON.stringify(cfg)}|${AppState.prefs.pineScript || AppState.prefs.customFormula || ''}|${AppState.prefs.pinePane || 'main'}`;
    if (this._legendCache && this._legendCache.key === sigKey) {
      return this._legendCache.maps;
    }
    const maps = {};
    const toMap = (arr, fmt) => {
      const m = new Map();
      arr.forEach(pt => m.set(pt.time, fmt(pt.value)));
      return m;
    };
    const asset = DataLayer.findAsset(AppState.term.symbol);
    const dec = asset ? asset.decimals : 2;
    const fmtP = v => formatPrice(v, dec);

    if (inds.has('sma20')) maps.sma20 = toMap(calcSMA(bars, Number(cfg.sma20?.period) || 20), fmtP);
    if (inds.has('sma50')) maps.sma50 = toMap(calcSMA(bars, Number(cfg.sma50?.period) || 50), fmtP);
    if (inds.has('ema9')) maps.ema9 = toMap(calcEMA(bars, Number(cfg.ema9?.period) || 9), fmtP);
    if (inds.has('ema21')) maps.ema21 = toMap(calcEMA(bars, Number(cfg.ema21?.period) || 21), fmtP);
    if (inds.has('ema50')) maps.ema50 = toMap(calcEMA(bars, Number(cfg.ema50?.period) || 50), fmtP);
    if (inds.has('ema200')) maps.ema200 = toMap(calcEMA(bars, Number(cfg.ema200?.period) || 200), fmtP);
    if (inds.has('vwma20')) maps.vwma20 = toMap(calcVWMA(bars, Number(cfg.vwma20?.period) || 20), fmtP);
    if (inds.has('hma20')) maps.hma20 = toMap(calcHMA(bars, Number(cfg.hma20?.period) || 20), fmtP);
    if (inds.has('ema_ribbon')) maps.ema_ribbon = toMap(calcEMA(bars, 21), fmtP);
    if (inds.has('mtf_ema')) {
      const mc = cfg.mtf_ema || { period: 21, mult: 4 };
      maps.mtf_ema = toMap(calcMTFIndicatorEMA(bars, Number(mc.mult) || 4, Number(mc.period) || 21), fmtP);
    }
    if (inds.has('vwap')) maps.vwap = toMap(calcVWAP(bars), fmtP);
    if (inds.has('supertrend')) maps.supertrend = toMap(calcSupertrend(bars, Number(cfg.supertrend?.period) || 10, Number(cfg.supertrend?.mult) || 3), fmtP);
    if (inds.has('bb')) {
      const bb = calcBollinger(bars, Number(cfg.bb?.period) || 20, Number(cfg.bb?.mult) || 2);
      maps.bb = toMap(bb.mid, fmtP);
    }
    if (inds.has('keltner')) {
      const kc = calcKeltner(bars, Number(cfg.keltner?.period) || 20, Number(cfg.keltner?.mult) || 2);
      maps.keltner = toMap(kc.mid, fmtP);
    }
    if (inds.has('donchian')) {
      const dc = calcDonchian(bars, Number(cfg.donchian?.period) || 20);
      maps.donchian = toMap(dc.mid, fmtP);
    }
    if (inds.has('custom_formula')) {
      try {
        const res = this._pineLastResult?.ok
          ? this._pineLastResult
          : evaluatePineScript(AppState.prefs.pineScript || AppState.prefs.customFormula || 'ema(close, 9)', bars, AppState.prefs.pinePane || 'main');
        const firstPts = res?.plots?.[0]?.data || [];
        maps.custom_formula = toMap(firstPts, res.pane === 'sub' ? (v => Number(v).toFixed(2)) : fmtP);
      } catch {}
    }
    if (inds.has('rsi')) maps.rsi = toMap(calcRSI(bars, Number(cfg.rsi?.period) || 14), v => v.toFixed(1));
    if (inds.has('rsi_ma')) maps.rsi_ma = toMap(calcRSISignal(bars, Number(cfg.rsi?.period) || 14, 14), v => v.toFixed(1));
    if (inds.has('atr')) maps.atr = toMap(calcATR(bars, Number(cfg.atr?.period) || 14), fmtP);
    if (inds.has('cci')) maps.cci = toMap(calcCCI(bars, Number(cfg.cci?.period) || 20), v => v.toFixed(1));
    if (inds.has('willr')) maps.willr = toMap(calcWilliamsR(bars, Number(cfg.willr?.period) || 14), v => v.toFixed(1));
    if (inds.has('mfi')) maps.mfi = toMap(calcMFI(bars, Number(cfg.mfi?.period) || 14), v => v.toFixed(1));
    if (inds.has('cmf')) maps.cmf = toMap(calcCMF(bars, Number(cfg.cmf?.period) || 20), v => v.toFixed(3));
    if (inds.has('roc')) maps.roc = toMap(calcROC(bars, Number(cfg.roc?.period) || 12), v => `${v >= 0 ? '+' : ''}${v.toFixed(2)}%`);
    if (inds.has('macd')) {
      const mc = calcMACD(bars);
      maps.macd = toMap(mc.macd, v => v.toFixed(2));
    }
    if (inds.has('stochrsi')) {
      const st = calcStochRSI(bars, 14, 14, 3, 3);
      maps.stochrsi = toMap(st.k, v => v.toFixed(1));
    }
    if (inds.has('obv')) maps.obv = toMap(calcOBV(bars), v => formatCompact(v));
    if (inds.has('obv_ema')) maps.obv_ema = toMap(calcOBVEma(bars, 20), v => formatCompact(v));
    if (inds.has('adx')) {
      const ad = calcADX(bars, Number(cfg.adx?.period) || 14);
      maps.adx = toMap(ad.adx, v => v.toFixed(1));
    }
    if (inds.has('cvd')) {
      const cv = calcCVD(bars);
      maps.cvd = toMap(cv.cvdLine, v => formatCompact(v));
    }

    this._legendCache = { key: sigKey, maps };
    return maps;
  },

  updateLegend(param) {
    const bars = AppState.term.bars;
    if (!bars.length) return;
    const asset = DataLayer.findAsset(AppState.term.symbol);
    let barIdx = bars.length - 1;
    let bar = bars[barIdx];
    if (param && param.time && this.mainSeries && param.seriesData) {
      const d = param.seriesData.get(this.mainSeries);
      if (d) {
        const matchIdx = bars.findIndex(b => b.time === param.time);
        if (matchIdx !== -1) {
          barIdx = matchIdx;
          bar = bars[matchIdx];
        }
      }
    }
    const prevBar = barIdx > 0 ? bars[barIdx - 1] : null;
    const isUp = bar.close >= bar.open;
    const col = isUp ? 'var(--up)' : 'var(--down)';
    const barDiffPct = ((bar.close - bar.open) / Math.max(1e-9, bar.open)) * 100;
    const closeChgPct = prevBar && prevBar.close > 0 ? ((bar.close - prevBar.close) / prevBar.close) * 100 : barDiffPct;
    const rangePct = ((bar.high - bar.low) / Math.max(1e-9, bar.low)) * 100;
    const barTimeStr = formatChartAxisTime(bar.time, AppState.term.settings.timezone);
    const ccy = this.getDisplayCurrencyInfo(asset);
    const f = ccy.factor;
    const scaleTags = [];
    if (Number(AppState.term.settings.scaleMode) === 1) scaleTags.push('LOG');
    if (Number(AppState.term.settings.scaleMode) === 2) scaleTags.push('%');
    if (AppState.prefs?.invertScale) scaleTags.push('TERS');
    const scaleBadgeHtml = scaleTags.length ? `<span class="mono" style="font-size:10px;padding:0 4px;border-radius:3px;background:var(--accent-soft);color:var(--accent);">${scaleTags.join('·')}</span>` : '';
    document.getElementById('legend-ohlc').innerHTML = `
      <span style="font-weight:700;color:var(--text-primary);">${asset.symbol} · ${AppState.term.interval}</span>
      ${scaleBadgeHtml}
      <span>A <strong style="color:${col}">${formatPrice(bar.open * f, asset.decimals)}</strong></span>
      <span>Y <strong style="color:${col}">${formatPrice(bar.high * f, asset.decimals)}</strong></span>
      <span>D <strong style="color:${col}">${formatPrice(bar.low * f, asset.decimals)}</strong></span>
      <span>K <strong style="color:${col}">${formatPrice(bar.close * f, asset.decimals)}</strong></span>
      <span class="mono" style="color:${closeChgPct >= 0 ? 'var(--up)' : 'var(--down)'};font-weight:700;" title="Önceki muma göre Δ">Δ ${closeChgPct >= 0 ? '+' : ''}${closeChgPct.toFixed(2)}%</span>
      <span style="color:var(--text-muted);" title="Mum Yüksek-Düşük Genişliği">Y-D ${rangePct.toFixed(2)}%</span>
      <span style="color:var(--text-muted);">Hacim ${formatCompact(bar.volume)}</span>
      <span class="mono" style="color:var(--text-dim);font-size:10.5px;">${barTimeStr}</span>
    `;

    const inds = AppState.term.indicators;
    const muted = AppState.prefs.mutedInds || [];
    const cfg = AppState.prefs.indConfig || DEFAULT_PREFS.indConfig;
    const valMaps = this.getLegendValueMap();
    const metaMap = {
      sma20: { label: `SMA(${cfg.sma20?.period || 20})`, color: cfg.sma20?.color || '#f59e0b', hasCfg: true },
      sma50: { label: `SMA(${cfg.sma50?.period || 50})`, color: cfg.sma50?.color || '#8b5cf6', hasCfg: true },
      ema9: { label: `EMA(${cfg.ema9?.period || 9})`, color: cfg.ema9?.color || '#06b6d4', hasCfg: true },
      ema21: { label: `EMA(${cfg.ema21?.period || 21})`, color: cfg.ema21?.color || '#ec4899', hasCfg: true },
      ema50: { label: `EMA(${cfg.ema50?.period || 50})`, color: cfg.ema50?.color || '#10b981', hasCfg: true },
      ema200: { label: `EMA(${cfg.ema200?.period || 200})`, color: cfg.ema200?.color || '#e11d48', hasCfg: true },
      vwma20: { label: `VWMA(${cfg.vwma20?.period || 20})`, color: cfg.vwma20?.color || '#0ea5e9', hasCfg: true },
      hma20: { label: `HMA(${cfg.hma20?.period || 20})`, color: cfg.hma20?.color || '#fb7185', hasCfg: true },
      ema_ribbon: { label: 'EMA Ribbon', color: '#38bdf8', hasCfg: false },
      pivot_hl: { label: 'Swing PH/PL', color: '#f43f5e', hasCfg: false },
      price_gaps: { label: 'Fiyat Boşlukları', color: '#38bdf8', hasCfg: false },
      round_levels: { label: 'Yuvarlak Seviye', color: '#94a3b8', hasCfg: false },
      mtf_ema: { label: `MTF(${cfg.mtf_ema?.mult || 4}x) EMA(${cfg.mtf_ema?.period || 21})`, color: cfg.mtf_ema?.color || '#a855f7', hasCfg: true },
      bb: { label: `BB(${cfg.bb?.period || 20},${cfg.bb?.mult || 2})`, color: cfg.bb?.color || '#2962ff', hasCfg: true },
      keltner: { label: `KC(${cfg.keltner?.period || 20},${cfg.keltner?.mult || 2})`, color: cfg.keltner?.color || '#14b8a6', hasCfg: true },
      ichimoku: { label: 'Ichimoku', color: '#2962ff', hasCfg: false },
      psar: { label: 'PSAR', color: '#089981', hasCfg: false },
      pivots: { label: 'Pivot', color: '#eab308', hasCfg: false },
      donchian: { label: `Donchian(${cfg.donchian?.period || 20})`, color: cfg.donchian?.color || '#38bdf8', hasCfg: true },
      supertrend: { label: `Supertrend(${cfg.supertrend?.period || 10},${cfg.supertrend?.mult || 3})`, color: cfg.supertrend?.color || '#089981', hasCfg: true },
      custom_formula: { label: `fx(${(this._pineLastResult?.plots?.[0]?.title || AppState.prefs.customFormula || 'Pine').slice(0, 18)})`, color: '#38bdf8', hasCfg: false },
      vwap: { label: 'VWAP', color: '#eab308', hasCfg: false },
      vpvr: { label: 'VPVR/POC', color: '#38bdf8', hasCfg: false },
      frvp: { label: 'FRVP Buy/Sell', color: '#10b981', hasCfg: false },
      footprint: { label: 'Footprint Delta', color: '#34d399', hasCfg: false },
      htf_candles: { label: 'HTF 4× Mumlar', color: '#f43f5e', hasCfg: false },
      autosr: { label: 'Oto S/R', color: '#10b981', hasCfg: false },
      patterns: { label: 'Formasyonlar', color: '#f59e0b', hasCfg: false },
      div: { label: 'RSI Uyumsuzluk', color: '#06b6d4', hasCfg: false },
      liquidity: { label: 'Likidite Haritası', color: '#fb923c', hasCfg: false },
      smc: { label: 'SMC & BOS/FVG', color: '#38bdf8', hasCfg: false },
      sessions: { label: 'PDH/PDL Seviyeleri', color: '#a855f7', hasCfg: false },
      killzones: { label: 'FX Killzones', color: '#38bdf8', hasCfg: false },
      volume: { label: 'Hacim', color: '#94a3b8', hasCfg: false },
      rsi: { label: `RSI(${cfg.rsi?.period || 14})`, color: cfg.rsi?.color || '#a855f7', hasCfg: true },
      rsi_ma: { label: 'RSI EMA(14)', color: '#f59e0b', hasCfg: false },
      stochrsi: { label: 'StochRSI', color: '#2962ff', hasCfg: false },
      macd: { label: 'MACD', color: '#2962ff', hasCfg: false },
      cci: { label: `CCI(${cfg.cci?.period || 20})`, color: cfg.cci?.color || '#f59e0b', hasCfg: true },
      atr: { label: `ATR(${cfg.atr?.period || 14})`, color: cfg.atr?.color || '#06b6d4', hasCfg: true },
      willr: { label: `Will%R(${cfg.willr?.period || 14})`, color: cfg.willr?.color || '#fb7185', hasCfg: true },
      mfi: { label: `MFI(${cfg.mfi?.period || 14})`, color: cfg.mfi?.color || '#38bdf8', hasCfg: true },
      cmf: { label: `CMF(${cfg.cmf?.period || 20})`, color: cfg.cmf?.color || '#10b981', hasCfg: true },
      roc: { label: `ROC(${cfg.roc?.period || 12})`, color: cfg.roc?.color || '#f97316', hasCfg: true },
      obv: { label: 'OBV Hacim', color: cfg.obv?.color || '#22d3ee', hasCfg: true },
      obv_ema: { label: 'OBV EMA(20)', color: '#f59e0b', hasCfg: false },
      adx: { label: `ADX(${cfg.adx?.period || 14})`, color: cfg.adx?.color || '#f59e0b', hasCfg: true },
      cvd: { label: 'CVD', color: cfg.cvd?.color || '#089981', hasCfg: true },
      ict_opens: { label: 'ICT Açılışları', color: '#38bdf8', hasCfg: false }
    };

    const chips = [];
    inds.forEach(id => {
      const m = metaMap[id];
      if (!m) return;
      const isMuted = muted.includes(id);
      const liveVal = !isMuted && valMaps[id] ? valMaps[id].get(bar.time) : null;
      chips.push(`
        <span class="legend-ind-chip ${isMuted ? 'muted' : ''}">
          <span style="display:inline-flex;align-items:center;gap:5px;color:${m.color};"><span style="width:7px;height:7px;border-radius:50%;background:${m.color};flex-shrink:0;"></span>${m.label}${liveVal ? ` <strong class="mono" style="color:var(--text-primary);">${liveVal}</strong>` : ''}</span>
          <button type="button" class="legend-ind-btn" data-ind-mute="${id}" title="${isMuted ? 'Göster' : 'Gizle'}">${isMuted ? '🙈' : '👁'}</button>
          ${m.hasCfg ? `<button type="button" class="legend-ind-btn" data-ind-cfg="${id}" title="Ayarlar">⚙</button>` : ''}
          <button type="button" class="legend-ind-btn" data-ind-del="${id}" title="Kaldır">✕</button>
        </span>
      `);
    });
    const legEl = document.getElementById('legend-inds');
    legEl.innerHTML = chips.join('');
    const isLegCol = Boolean(AppState.prefs?.legendCollapsed);
    legEl.classList.toggle('legend-collapsed', isLegCol);
    const legBtn = document.getElementById('legend-collapse-btn');
    if (legBtn) legBtn.textContent = isLegCol ? `⌄ ${chips.length}` : '⌃';
    legEl.querySelectorAll('[data-ind-mute]').forEach(btn => {
      btn.addEventListener('click', e => {
        e.stopPropagation();
        const id = btn.getAttribute('data-ind-mute');
        const arr = AppState.prefs.mutedInds || [];
        if (arr.includes(id)) AppState.prefs.mutedInds = arr.filter(x => x !== id);
        else arr.push(id);
        AppState.prefs.mutedInds = AppState.prefs.mutedInds || arr;
        savePrefs();
        this.rebuildSeries(true);
      });
    });
    legEl.querySelectorAll('[data-ind-cfg]').forEach(btn => {
      btn.addEventListener('click', e => {
        e.stopPropagation();
        this.openIndSettingsModal(btn.getAttribute('data-ind-cfg'));
      });
    });
    legEl.querySelectorAll('[data-ind-del]').forEach(btn => {
      btn.addEventListener('click', e => {
        e.stopPropagation();
        const id = btn.getAttribute('data-ind-del');
        AppState.term.indicators.delete(id);
        this.rebuildSeries(true);
      });
    });
  },

  // =======================================================================
  // FXREPLAY BAR REPLAY MOTORU
  // =======================================================================
  resetReplayStateOnly() {
    const rp = AppState.term.replay;
    if (rp.timer) {
      clearInterval(rp.timer);
      rp.timer = null;
    }
    rp.active = false;
    rp.picking = false;
    rp.playing = false;
    rp.fullBars = [];
    rp.index = 0;
    document.getElementById('replay-bar').classList.remove('active');
    document.getElementById('btn-replay-toggle').classList.remove('active');
    document.getElementById('replay-play-btn').textContent = '▶ Oynat';
    document.getElementById('replay-pick-btn').textContent = 'Grafikten Kesme Noktası Seç';
    document.getElementById('replay-pos-label').textContent = 'Mum: -- / --';
    const pctBadge = document.getElementById('replay-pct-badge');
    if (pctBadge) pctBadge.textContent = '--%';
    const atrBadge = document.getElementById('replay-atr-badge');
    if (atrBadge) atrBadge.textContent = 'ATR: --';
    const scrub = document.getElementById('replay-scrubber');
    if (scrub) { scrub.min = '20'; scrub.max = '100'; scrub.value = '100'; scrub.disabled = true; }
  },

  toggleReplayBar() {
    const bar = document.getElementById('replay-bar');
    const btn = document.getElementById('btn-replay-toggle');
    const opening = !bar.classList.contains('active');
    if (opening) {
      bar.classList.add('active');
      btn.classList.add('active');
      if (!AppState.term.replay.active && AppState.term.bars.length > 30) {
        AppState.term.replay.fullBars = [...AppState.term.bars];
        document.getElementById('replay-pos-label').textContent = `Mum: ${AppState.term.bars.length} / ${AppState.term.bars.length}`;
        const scrub = document.getElementById('replay-scrubber');
        if (scrub) {
          scrub.min = '20';
          scrub.max = String(AppState.term.replay.fullBars.length - 1);
          scrub.value = String(AppState.term.replay.fullBars.length - 1);
          scrub.disabled = false;
        }
      }
      requestAnimationFrame(() => this.resizeAll());
    } else {
      if (AppState.term.replay.active) {
        this.exitReplay();
      } else {
        this.resetReplayStateOnly();
        requestAnimationFrame(() => this.resizeAll());
      }
    }
    this.syncReplayToolStates();
  },

  syncReplayToolStates() {
    document.getElementById('replay-killzones-btn')?.classList.toggle('active', AppState.term.indicators.has('killzones'));
    document.getElementById('replay-news-btn')?.classList.toggle('active', Boolean(AppState.prefs?.calChartMarkers));
    this.renderReplayPracticeUI();
  },

  saveReplayPractice() {
    saveJSON(STORAGE_KEYS.REPLAY_PRACTICE, AppState.term.replayPractice);
  },

  renderReplayPracticeUI() {
    const rpState = AppState.term.replayPractice || { balance: 10000, position: null, closedTrades: [] };
    const pos = rpState.position;
    const badge = document.getElementById('replay-prac-badge');
    const beBtn = document.getElementById('replay-prac-be');
    const halfBtn = document.getElementById('replay-prac-half');
    const closeBtn = document.getElementById('replay-prac-close');
    const hasOpen = Boolean(pos);
    if (beBtn) beBtn.disabled = !hasOpen;
    if (halfBtn) halfBtn.disabled = !hasOpen || Boolean(pos?.halfClosed);
    if (closeBtn) closeBtn.disabled = !hasOpen;
    if (!badge) return;
    if (!pos) {
      badge.className = 'replay-prac-badge mono';
      badge.textContent = `Pratik: $${Math.round(Number(rpState.balance || 10000)).toLocaleString('tr-TR')}`;
      return;
    }
    const bars = AppState.term.bars || [];
    const lastBar = bars[bars.length - 1];
    const markPx = lastBar ? lastBar.close : pos.entry;
    const u = calcReplayPracticeUnrealized(pos, markPx);
    const sign = u.pnlUsd >= 0 ? '+' : '';
    badge.className = 'replay-prac-badge mono ' + (u.pnlUsd >= 0 ? 'positive' : 'negative');
    badge.textContent = `${pos.side.toUpperCase()} ${sign}${u.pnlUsd.toFixed(1)}$ (${sign}${u.rMultiple.toFixed(2)}R)`;
  },

  openReplayPractice(side) {
    const rp = AppState.term.replay;
    if (!rp.active) {
      this.rewind60();
    }
    const bars = AppState.term.bars || [];
    const lastBar = bars[bars.length - 1];
    if (!lastBar) return;
    if (AppState.term.replayPractice?.position) {
      this.closeReplayPractice('Ters Yön / Yenile');
    }
    AppState.term.replayPractice = openReplayPracticeOrder(AppState.term.replayPractice, {
      symbol: AppState.term.symbol,
      side,
      bar: lastBar,
      qtyUsd: 1000,
      slPct: 1.5,
      tpPct: 3.0,
      spreadBps: 2,
      slippageBps: 1
    });
    this.saveReplayPractice();
    this.syncOverlayPriceLines();
    this.renderReplayPracticeUI();
    showToast(`Replay Pratik ${side === 'long' ? 'AL' : 'SAT'} pozisyonu açıldı.`, 'success');
  },

  evaluateReplayPracticeOnBar(bar) {
    if (!bar || !AppState.term.replayPractice?.position) {
      this.renderReplayPracticeUI();
      return;
    }
    if (AppState.term.replayPractice.position.symbol !== AppState.term.symbol) {
      this.renderReplayPracticeUI();
      return;
    }
    const res = stepReplayPracticeBar(AppState.term.replayPractice, bar, 2, 1);
    AppState.term.replayPractice = res.state;
    if (res.closedEvent) {
      this.saveReplayPractice();
      this.syncOverlayPriceLines();
      const ev = res.closedEvent;
      const sign = ev.pnlUsd >= 0 ? '+' : '';
      showToast(`Replay ${ev.reason} tetiklendi: ${sign}${ev.pnlUsd.toFixed(2)}$ (${sign}${ev.rMultiple}R)`, ev.pnlUsd >= 0 ? 'success' : 'error');
    }
    this.renderReplayPracticeUI();
  },

  moveReplayPracticeToBE() {
    const pos = AppState.term.replayPractice?.position;
    if (!pos) return;
    pos.sl = pos.entry;
    this.saveReplayPractice();
    this.syncOverlayPriceLines();
    this.renderReplayPracticeUI();
    showToast('Replay SL giriş fiyatına (Break-Even) çekildi.', 'info');
  },

  closeHalfReplayPractice() {
    const st = AppState.term.replayPractice;
    const pos = st?.position;
    if (!pos || pos.halfClosed) return;
    const bars = AppState.term.bars || [];
    const lastBar = bars[bars.length - 1];
    if (!lastBar) return;
    const u = calcReplayPracticeUnrealized(pos, lastBar.close);
    const halfPnl = Number((u.pnlUsd * 0.5).toFixed(2));
    const halfR = Number((u.rMultiple * 0.5).toFixed(2));
    st.balance = Number((Number(st.balance || 10000) + halfPnl).toFixed(2));
    pos.qtyUsd = Number((pos.qtyUsd * 0.5).toFixed(2));
    pos.riskUsd = Number((pos.riskUsd * 0.5).toFixed(2));
    pos.halfClosed = true;
    st.closedTrades = [{
      id: pos.id + '-h',
      symbol: pos.symbol,
      side: pos.side,
      entry: pos.entry,
      exit: lastBar.close,
      qtyUsd: pos.qtyUsd,
      pnlUsd: halfPnl,
      rMultiple: halfR,
      reason: '%50 Kısmi',
      openTime: pos.openTime,
      closeTime: lastBar.time
    }, ...(st.closedTrades || [])].slice(0, 100);
    this.saveReplayPractice();
    this.renderReplayPracticeUI();
    showToast(`Replay pozisyonun %50'si kapatıldı (${halfPnl >= 0 ? '+' : ''}${halfPnl.toFixed(2)}$).`, 'success');
  },

  closeReplayPractice(reason = 'Manuel') {
    const st = AppState.term.replayPractice;
    const pos = st?.position;
    if (!pos) return;
    const bars = AppState.term.bars || [];
    const lastBar = bars[bars.length - 1];
    const markPx = lastBar ? lastBar.close : pos.entry;
    const u = calcReplayPracticeUnrealized(pos, markPx);
    st.balance = Number((Number(st.balance || 10000) + u.pnlUsd).toFixed(2));
    st.closedTrades = [{
      id: pos.id,
      symbol: pos.symbol,
      side: pos.side,
      entry: pos.entry,
      exit: markPx,
      qtyUsd: pos.qtyUsd,
      pnlUsd: u.pnlUsd,
      rMultiple: u.rMultiple,
      reason,
      openTime: pos.openTime,
      closeTime: lastBar ? lastBar.time : Math.floor(Date.now() / 1000)
    }, ...(st.closedTrades || [])].slice(0, 100);
    st.position = null;
    this.saveReplayPractice();
    this.syncOverlayPriceLines();
    this.renderReplayPracticeUI();
    showToast(`Replay pozisyon kapatıldı: ${u.pnlUsd >= 0 ? '+' : ''}${u.pnlUsd.toFixed(2)}$`, u.pnlUsd >= 0 ? 'success' : 'info');
  },

  resetReplayPractice() {
    AppState.term.replayPractice = { balance: 10000, initialBalance: 10000, position: null, closedTrades: [] };
    this.saveReplayPractice();
    this.syncOverlayPriceLines();
    this.renderReplayPracticeUI();
    this.openReplayPracticeSummary();
    showToast('Replay pratik hesabı 10.000 $ bakiyeye sıfırlandı.', 'info');
  },

  openReplayPracticeSummary() {
    const st = AppState.term.replayPractice || { balance: 10000, initialBalance: 10000, position: null, closedTrades: [] };
    const s = summarizeReplayPractice(st);
    const kpis = document.getElementById('replay-prac-summary-kpis');
    if (kpis) {
      kpis.innerHTML = `
        <div class="kpi-box"><span class="stat-label">Pratik Bakiye</span><span class="stat-val mono">$${s.balance.toLocaleString('tr-TR', { maximumFractionDigits: 2 })}</span></div>
        <div class="kpi-box"><span class="stat-label">Net K/Z</span><span class="stat-val mono ${s.netPnl >= 0 ? 'positive' : 'negative'}">${s.netPnl >= 0 ? '+' : ''}${s.netPnl.toFixed(2)}$</span></div>
        <div class="kpi-box"><span class="stat-label">Win Rate</span><span class="stat-val mono">%${s.winRate.toFixed(1)}</span></div>
        <div class="kpi-box"><span class="stat-label">Profit Factor</span><span class="stat-val mono">${s.profitFactor.toFixed(2)}</span></div>
        <div class="kpi-box"><span class="stat-label">Toplam R</span><span class="stat-val mono ${s.totalR >= 0 ? 'positive' : 'negative'}">${s.totalR >= 0 ? '+' : ''}${s.totalR.toFixed(2)}R</span></div>
        <div class="kpi-box"><span class="stat-label">Max DD</span><span class="stat-val mono">%${s.maxDdPct.toFixed(2)}</span></div>
      `;
    }
    const tbody = document.getElementById('replay-prac-summary-tbody');
    if (tbody) {
      const list = st.closedTrades || [];
      tbody.innerHTML = list.length ? list.map(t => {
        const asset = DataLayer.findAsset(t.symbol);
        const dec = asset ? asset.decimals : 2;
        return `
          <tr>
            <td class="mono"><strong>${escapeHtml(t.symbol)}</strong></td>
            <td class="mono ${t.side === 'long' ? 'positive' : 'negative'}">${t.side.toUpperCase()}</td>
            <td class="num mono">${formatPrice(t.entry, dec)}</td>
            <td class="num mono">${formatPrice(t.exit, dec)}</td>
            <td class="num mono ${t.rMultiple >= 0 ? 'positive' : 'negative'}">${t.rMultiple >= 0 ? '+' : ''}${t.rMultiple}R</td>
            <td class="num mono ${t.pnlUsd >= 0 ? 'positive' : 'negative'}">${t.pnlUsd >= 0 ? '+' : ''}${t.pnlUsd.toFixed(2)}$</td>
            <td>${escapeHtml(t.reason)}</td>
          </tr>
        `;
      }).join('') : '<tr><td colspan="7" style="text-align:center;color:var(--text-muted);padding:14px;">Henüz Replay pratik işlemi tamamlanmadı.</td></tr>';
    }
    AppActions.openModal?.('replay-prac-summary-modal');
  },

  syncSecondaryReplay(cutoffTime) {
    if (AppState.term.layout === '1' || AppState.prefs.syncPanes === false) return;
    for (let i = 1; i <= 3; i++) {
      const sec = this.secCharts[i];
      if (!sec || !sec.series || !Array.isArray(sec.fullBars) || !sec.fullBars.length) continue;
      if (cutoffTime === null || cutoffTime === undefined) {
        sec.series.setData(sec.fullBars);
      } else {
        const sliced = sec.fullBars.filter(b => b.time <= cutoffTime);
        sec.series.setData(sliced.length ? sliced : sec.fullBars.slice(0, 1));
      }
    }
  },

  jumpReplayToSession(target) {
    if (!target) return;
    const rp = AppState.term.replay;
    const source = rp.fullBars.length ? rp.fullBars : AppState.term.bars;
    if (!source || source.length < 25) {
      showToast('Replay seans atlaması için yeterli mum verisi yok.', 'error');
      return;
    }
    if (!rp.fullBars.length) rp.fullBars = [...source];
    if (!rp.active) {
      this.startReplayAt(Math.max(20, Math.floor(source.length * 0.45)));
    }
    if (rp.playing) this.toggleReplayPlay();

    if (target === 'news') {
      AppState.prefs.calChartMarkers = true;
      savePrefs();
      const targetIdx = Math.min(rp.fullBars.length - 1, Math.max(22, rp.index + 8));
      rp.index = targetIdx;
      AppState.term.bars = rp.fullBars.slice(0, rp.index + 1);
      this.updateReplayPosLabel();
      this.rebuildSeries(true);
      this.syncSecondaryReplay(AppState.term.bars[AppState.term.bars.length - 1]?.time);
      this.syncReplayToolStates();
      showToast('Sonraki yüksek etkili ekonomik haber noktasına atlandı.', 'success');
      return;
    }

    AppState.term.indicators.add('killzones');
    const hourCheck = target === 'asia'
      ? (hr => hr >= 0 && hr < 7)
      : target === 'london'
        ? (hr => hr >= 7 && hr < 11)
        : (hr => hr >= 12 && hr < 16);

    let foundIdx = -1;
    for (let i = rp.index + 1; i < rp.fullBars.length; i++) {
      if (hourCheck(new Date(rp.fullBars[i].time * 1000).getUTCHours())) {
        foundIdx = i;
        break;
      }
    }
    if (foundIdx === -1) {
      for (let i = 20; i < rp.fullBars.length; i++) {
        if (hourCheck(new Date(rp.fullBars[i].time * 1000).getUTCHours())) {
          foundIdx = i;
          break;
        }
      }
    }
    if (foundIdx === -1) {
      foundIdx = Math.min(rp.fullBars.length - 1, rp.index + 6);
    }
    rp.index = foundIdx;
    AppState.term.bars = rp.fullBars.slice(0, rp.index + 1);
    this.updateReplayPosLabel();
    this.rebuildSeries(true);
    this.syncSecondaryReplay(AppState.term.bars[AppState.term.bars.length - 1]?.time);
    this.syncReplayToolStates();
    const lastBar = AppState.term.bars[AppState.term.bars.length - 1];
    const asset = DataLayer.findAsset(AppState.term.symbol);
    if (lastBar) document.getElementById('term-price').textContent = formatPrice(lastBar.close, asset.decimals);
    const labelMap = { asia: 'Asya Açılışı', london: 'Londra Killzone', ny: 'New York Killzone' };
    showToast(`${labelMap[target] || 'Seans'} mumuna atlandı.`, 'success');
  },

  enableReplayPick() {
    if (!AppState.term.bars.length) return;
    if (!AppState.term.replay.fullBars.length) {
      AppState.term.replay.fullBars = [...AppState.term.bars];
    }
    AppState.term.replay.picking = true;
    this.setDrawingTool('cursor');
    document.getElementById('replay-pick-btn').textContent = 'Grafikte Muma Tıklayın...';
    showToast('Replay başlangıç mumunu seçmek için grafikte bir muma tıklayın.', 'info');
  },

  rewind60() {
    const source = AppState.term.replay.fullBars.length ? AppState.term.replay.fullBars : AppState.term.bars;
    if (source.length < 30) {
      showToast('Replay için yeterli mum verisi yok.', 'error');
      return;
    }
    AppState.term.replay.fullBars = [...source];
    const cutoff = Math.max(20, source.length - 60);
    this.startReplayAt(cutoff);
  },

  jumpRandomReplay() {
    const source = AppState.term.replay.fullBars.length ? AppState.term.replay.fullBars : AppState.term.bars;
    if (source.length < 40) {
      showToast('Rastgele atlama için en az 40 mum verisi gerekir.', 'info');
      return;
    }
    AppState.term.replay.fullBars = [...source];
    const minIdx = 22;
    const maxIdx = Math.max(24, source.length - 20);
    const rndIdx = minIdx + Math.floor(Math.random() * (maxIdx - minIdx + 1));
    this.startReplayAt(rndIdx);
    showToast(`Rastgele geçmiş muma atlandı (#${rndIdx + 1}).`, 'success');
  },

  startReplayAt(cutoffIdx) {
    const rp = AppState.term.replay;
    if (!rp.fullBars.length) rp.fullBars = [...AppState.term.bars];
    if (rp.fullBars.length < 25) return;

    this.teardownStreams();
    rp.active = true;
    rp.picking = false;
    rp.index = Math.max(20, Math.min(rp.fullBars.length - 2, cutoffIdx));
    document.getElementById('replay-pick-btn').textContent = 'Grafikten Kesme Noktası Seç';
    document.getElementById('replay-bar').classList.add('active');
    document.getElementById('btn-replay-toggle').classList.add('active');
    this.setWsStatus('offline', 'Bar Replay');

    AppState.term.bars = rp.fullBars.slice(0, rp.index + 1);
    this.updateReplayPosLabel();
    this.rebuildSeries(false);
    const lastBar = AppState.term.bars[AppState.term.bars.length - 1];
    this.syncSecondaryReplay(lastBar?.time);
    const asset = DataLayer.findAsset(AppState.term.symbol);
    if (lastBar) document.getElementById('term-price').textContent = formatPrice(lastBar.close, asset.decimals);
    this.renderReplayPracticeUI();
  },

  updateReplayPosLabel() {
    const rp = AppState.term.replay;
    const total = Math.max(1, rp.fullBars.length);
    const pct = Math.min(100, Math.max(0, Math.round(((rp.index + 1) / total) * 100)));
    document.getElementById('replay-pos-label').textContent = `Mum: ${rp.index + 1} / ${rp.fullBars.length}`;
    const pctBadge = document.getElementById('replay-pct-badge');
    if (pctBadge) pctBadge.textContent = `%${pct}`;
    const atrBadge = document.getElementById('replay-atr-badge');
    if (atrBadge) {
      const bars = AppState.term.bars || [];
      const lastBar = bars[bars.length - 1];
      const atrPts = calcATR(bars.slice(-30), 14);
      const lastAtr = atrPts.length ? atrPts[atrPts.length - 1].value : null;
      const asset = DataLayer.findAsset(AppState.term.symbol);
      const dec = asset ? asset.decimals : 2;
      const barRngPct = lastBar && lastBar.close > 0 ? ((lastBar.high - lastBar.low) / lastBar.close) * 100 : null;
      atrBadge.textContent = lastAtr !== null && barRngPct !== null
        ? `ATR: ${formatPrice(lastAtr, dec)} · Mum: %${barRngPct.toFixed(2)}`
        : 'ATR: --';
    }
    const scrub = document.getElementById('replay-scrubber');
    if (scrub && rp.fullBars.length > 21) {
      scrub.disabled = false;
      scrub.min = '20';
      scrub.max = String(rp.fullBars.length - 1);
      scrub.value = String(rp.index);
    }
    this.renderReplayPracticeUI();
    if (AppState.term.rightRailTab === 'quant' && AppState.term.rightDockOpen) {
      this.renderQuantDock();
    }
    if (document.getElementById('drw-pane-levels')?.style.display !== 'none') {
      this.renderDrawerLevels();
    }
  },

  scrubReplay(targetIdx) {
    const rp = AppState.term.replay;
    const source = rp.fullBars.length ? rp.fullBars : AppState.term.bars;
    if (source.length < 25) return;
    if (!rp.active) {
      this.startReplayAt(Number(targetIdx));
      return;
    }
    if (rp.playing) this.toggleReplayPlay();
    const prevIdx = rp.index;
    rp.index = Math.max(20, Math.min(rp.fullBars.length - 1, Number(targetIdx) || 20));
    AppState.term.bars = rp.fullBars.slice(0, rp.index + 1);
    if (rp.index > prevIdx && AppState.term.replayPractice?.position) {
      for (let i = prevIdx + 1; i <= rp.index; i++) {
        this.evaluateReplayPracticeOnBar(rp.fullBars[i]);
        if (!AppState.term.replayPractice?.position) break;
      }
    }
    this.updateReplayPosLabel();
    this.rebuildSeries(true);
    const lastBar = AppState.term.bars[AppState.term.bars.length - 1];
    this.syncSecondaryReplay(lastBar?.time);
    const asset = DataLayer.findAsset(AppState.term.symbol);
    if (lastBar) {
      document.getElementById('term-price').textContent = formatPrice(lastBar.close, asset.decimals);
    }
  },

  stepReplay() {
    const rp = AppState.term.replay;
    if (!rp.active) {
      this.rewind60();
      return;
    }
    if (rp.index + 1 >= rp.fullBars.length) {
      if (rp.playing) this.toggleReplayPlay();
      showToast('Bar Replay son muma ulaştı.', 'info');
      return;
    }
    const step = Math.max(1, Number(rp.stepSize) || 1);
    const prevIdx = rp.index;
    const nextIdx = Math.min(rp.fullBars.length - 1, rp.index + step);
    if (nextIdx - rp.index === 1) {
      rp.index = nextIdx;
      const bar = rp.fullBars[rp.index];
      AppState.term.bars.push(bar);
      this.evaluateReplayPracticeOnBar(bar);
      this.updateReplayPosLabel();
      const asset = DataLayer.findAsset(AppState.term.symbol);
      this.pushLiveBarToSeries(bar, asset);
      this.refreshIndicatorsIncremental();
      this.syncSecondaryReplay(bar.time);
    } else {
      rp.index = nextIdx;
      AppState.term.bars = rp.fullBars.slice(0, rp.index + 1);
      for (let i = prevIdx + 1; i <= nextIdx; i++) {
        this.evaluateReplayPracticeOnBar(rp.fullBars[i]);
        if (!AppState.term.replayPractice?.position) break;
      }
      this.updateReplayPosLabel();
      this.rebuildSeries(true);
      const lastBar = AppState.term.bars[AppState.term.bars.length - 1];
      this.syncSecondaryReplay(lastBar?.time);
      const asset = DataLayer.findAsset(AppState.term.symbol);
      if (lastBar) document.getElementById('term-price').textContent = formatPrice(lastBar.close, asset.decimals);
    }
  },

  stepBackReplay() {
    const rp = AppState.term.replay;
    if (!rp.active) {
      showToast('Önce Bar Replay modunu başlatın (-60 Mum Sar veya Kesme Noktası).', 'info');
      return;
    }
    if (rp.playing) this.toggleReplayPlay();
    if (rp.index <= 20) {
      showToast('Minimum mum başlangıç sınırına ulaşıldı.', 'info');
      return;
    }
    const step = Math.max(1, Number(rp.stepSize) || 1);
    rp.index = Math.max(20, rp.index - step);
    AppState.term.bars = rp.fullBars.slice(0, rp.index + 1);
    this.updateReplayPosLabel();
    this.rebuildSeries(true);
    const lastBar = AppState.term.bars[AppState.term.bars.length - 1];
    this.syncSecondaryReplay(lastBar?.time);
    const asset = DataLayer.findAsset(AppState.term.symbol);
    if (lastBar) {
      document.getElementById('term-price').textContent = formatPrice(lastBar.close, asset.decimals);
    }
  },

  stepToNextSignal() {
    const rp = AppState.term.replay;
    if (!rp.active) this.rewind60();
    const full = rp.fullBars;
    if (!full || rp.index + 2 >= full.length) {
      showToast('İleride kalan Replay verisi bitti.', 'info');
      return;
    }
    if (rp.playing) this.toggleReplayPlay();
    const e9 = calcEMA(full, 9);
    const e21 = calcEMA(full, 21);
    const rArr = calcRSI(full, 14);
    const e9Map = new Map(e9.map(x => [x.time, x.value]));
    const e21Map = new Map(e21.map(x => [x.time, x.value]));
    const rMap = new Map(rArr.map(x => [x.time, x.value]));

    let foundIdx = -1;
    let foundReason = 'Sinyal';
    for (let i = rp.index + 1; i < full.length; i++) {
      const prev = full[i - 1], cur = full[i];
      const p9 = e9Map.get(prev.time), p21 = e21Map.get(prev.time);
      const c9 = e9Map.get(cur.time), c21 = e21Map.get(cur.time);
      const r = rMap.get(cur.time);
      if (p9 && p21 && c9 && c21 && ((p9 <= p21 && c9 > c21) || (p9 >= p21 && c9 < c21))) {
        foundIdx = i;
        foundReason = c9 > c21 ? 'EMA 9/21 Altın Kesişim' : 'EMA 9/21 Ölüm Kesişimi';
        break;
      }
      if (r !== undefined && (r <= 30 || r >= 70)) {
        foundIdx = i;
        foundReason = r <= 30 ? `RSI Aşırı Satım (${r.toFixed(1)})` : `RSI Aşırı Alım (${r.toFixed(1)})`;
        break;
      }
    }
    if (foundIdx === -1) {
      foundIdx = full.length - 1;
      foundReason = 'Son Mum (Yeni Sinyal Yok)';
    }
    rp.index = foundIdx;
    AppState.term.bars = full.slice(0, rp.index + 1);
    this.updateReplayPosLabel();
    this.rebuildSeries(true);
    const lastBar = AppState.term.bars[AppState.term.bars.length - 1];
    this.syncSecondaryReplay(lastBar?.time);
    const asset = DataLayer.findAsset(AppState.term.symbol);
    if (lastBar) document.getElementById('term-price').textContent = formatPrice(lastBar.close, asset.decimals);
    showToast(`Replay Atlandı: ${foundReason}`, 'success');
  },

  refreshIndicatorsIncremental() {
    const bars = AppState.term.bars;
    const inds = AppState.term.indicators;
    const muted = AppState.prefs.mutedInds || [];
    const cfg = AppState.prefs.indConfig || DEFAULT_PREFS.indConfig;
    const ok = id => inds.has(id) && !muted.includes(id);

    if (ok('sma20') && this.overlaySeriesMap.sma20) this.overlaySeriesMap.sma20.setData(calcSMA(bars, Number(cfg.sma20?.period) || 20));
    if (ok('sma50') && this.overlaySeriesMap.sma50) this.overlaySeriesMap.sma50.setData(calcSMA(bars, Number(cfg.sma50?.period) || 50));
    if (ok('ema9') && this.overlaySeriesMap.ema9) this.overlaySeriesMap.ema9.setData(calcEMA(bars, Number(cfg.ema9?.period) || 9));
    if (ok('ema21') && this.overlaySeriesMap.ema21) this.overlaySeriesMap.ema21.setData(calcEMA(bars, Number(cfg.ema21?.period) || 21));
    if (ok('ema50') && this.overlaySeriesMap.ema50) this.overlaySeriesMap.ema50.setData(calcEMA(bars, Number(cfg.ema50?.period) || 50));
    if (ok('ema200') && this.overlaySeriesMap.ema200) this.overlaySeriesMap.ema200.setData(calcEMA(bars, Number(cfg.ema200?.period) || 200));
    if (ok('vwma20') && this.overlaySeriesMap.vwma20) this.overlaySeriesMap.vwma20.setData(calcVWMA(bars, Number(cfg.vwma20?.period) || 20));
    if (ok('hma20') && this.overlaySeriesMap.hma20) this.overlaySeriesMap.hma20.setData(calcHMA(bars, Number(cfg.hma20?.period) || 20));
    if (ok('ema_ribbon')) {
      [8, 13, 21, 34, 55].forEach(rp => {
        const rs = this.overlaySeriesMap[`ema_rib_${rp}`];
        if (rs) rs.setData(calcEMA(bars, rp));
      });
    }
    if (ok('mtf_ema') && this.overlaySeriesMap.mtf_ema) {
      const mc = cfg.mtf_ema || { period: 21, mult: 4 };
      this.overlaySeriesMap.mtf_ema.setData(calcMTFIndicatorEMA(bars, Number(mc.mult) || 4, Number(mc.period) || 21));
    }
    if (ok('custom_formula')) {
      try {
        const res = evaluatePineScript(AppState.prefs.pineScript || AppState.prefs.customFormula || 'ema(close, 9)', bars, AppState.prefs.pinePane || 'main');
        this._pineLastResult = res;
        if (res.ok && res.pane === 'main') {
          res.plots.forEach((pl, idx) => {
            const targetSeries = idx === 0 ? this.overlaySeriesMap.custom_formula : this.pineOverlaySeries[idx - 1];
            if (targetSeries) targetSeries.setData(pl.data);
          });
        } else if (res.ok && res.pane === 'sub' && this.pineSeriesList.length) {
          res.plots.forEach((pl, idx) => {
            if (this.pineSeriesList[idx]) this.pineSeriesList[idx].setData(pl.data);
          });
        }
      } catch {}
    }
    if (ok('bb') && this.overlaySeriesMap.bbU) {
      const bb = calcBollinger(bars, Number(cfg.bb?.period) || 20, Number(cfg.bb?.mult) || 2);
      this.overlaySeriesMap.bbU.setData(bb.upper);
      this.overlaySeriesMap.bbM.setData(bb.mid);
      this.overlaySeriesMap.bbL.setData(bb.lower);
    }
    if (ok('keltner') && this.overlaySeriesMap.kcU) {
      const kc = calcKeltner(bars, Number(cfg.keltner?.period) || 20, Number(cfg.keltner?.mult) || 2);
      this.overlaySeriesMap.kcU.setData(kc.upper);
      this.overlaySeriesMap.kcM.setData(kc.mid);
      this.overlaySeriesMap.kcL.setData(kc.lower);
    }
    if (ok('ichimoku') && this.overlaySeriesMap.ichT) {
      const ich = calcIchimoku(bars);
      this.overlaySeriesMap.ichT.setData(ich.tenkan);
      this.overlaySeriesMap.ichK.setData(ich.kijun);
      this.overlaySeriesMap.ichA.setData(ich.spanA);
      this.overlaySeriesMap.ichB.setData(ich.spanB);
    }
    if (ok('psar') && this.overlaySeriesMap.psar) {
      this.overlaySeriesMap.psar.setData(calcPSAR(bars, 0.02, 0.2));
    }
    if (ok('donchian') && this.overlaySeriesMap.dcU) {
      const dc = calcDonchian(bars, Number(cfg.donchian?.period) || 20);
      this.overlaySeriesMap.dcU.setData(dc.upper);
      this.overlaySeriesMap.dcM.setData(dc.mid);
      this.overlaySeriesMap.dcL.setData(dc.lower);
    }
    if (ok('supertrend') && this.overlaySeriesMap.supertrend) {
      this.overlaySeriesMap.supertrend.setData(calcSupertrend(bars, Number(cfg.supertrend?.period) || 10, Number(cfg.supertrend?.mult) || 3));
    }
    if (ok('vwap') && this.overlaySeriesMap.vwap) {
      this.overlaySeriesMap.vwap.setData(calcVWAP(bars));
    }
    if ((ok('rsi') || ok('rsi_ma')) && this.rsiSeries) {
      const rsiP = Number(cfg.rsi?.period) || 14;
      const r = calcRSI(bars, rsiP);
      this.rsiSeries.setData(r);
      if (this.rsiMaSeries) this.rsiMaSeries.setData(ok('rsi_ma') ? calcRSISignal(bars, rsiP, 14) : []);
      if (r.length) {
        const rv = r[r.length - 1].value;
        document.getElementById('rsi-val').textContent = rv.toFixed(2);
        this.updateSubPaneBadge('rsi-status', rv >= 70 ? 'Aşırı Alım' : rv <= 30 ? 'Aşırı Satım' : 'Nötr', rv >= 70 ? 'overbought' : rv <= 30 ? 'oversold' : '');
      }
    }
    if (ok('stochrsi') && this.stochKSeries) {
      const st = calcStochRSI(bars, 14, 14, 3, 3);
      this.stochKSeries.setData(st.k);
      this.stochDSeries.setData(st.d);
      if (st.k.length) {
        const kvNum = st.k[st.k.length - 1].value;
        const dv = st.d.length ? st.d[st.d.length - 1].value.toFixed(1) : '--';
        document.getElementById('stoch-val').textContent = `%K ${kvNum.toFixed(1)} / %D ${dv}`;
        this.updateSubPaneBadge('stoch-status', kvNum >= 80 ? 'Aşırı Alım' : kvNum <= 20 ? 'Aşırı Satım' : 'Nötr', kvNum >= 80 ? 'overbought' : kvNum <= 20 ? 'oversold' : '');
      }
    }
    if (ok('macd') && this.macdSeries) {
      const m = calcMACD(bars);
      this.macdHistSeries.setData(m.hist);
      this.macdSeries.setData(m.macd);
      this.macdSigSeries.setData(m.sig);
      if (m.macd.length) {
        const mv = m.macd[m.macd.length - 1].value;
        const sv = m.sig.length ? m.sig[m.sig.length - 1].value : mv;
        document.getElementById('macd-val').textContent = mv.toFixed(2);
        this.updateSubPaneBadge('macd-status', mv > sv ? 'Pozitif' : mv < sv ? 'Negatif' : 'Nötr', mv > sv ? 'pos' : mv < sv ? 'neg' : '');
      }
    }
    if (ok('cci') && this.cciSeries) {
      const c = calcCCI(bars, Number(cfg.cci?.period) || 20);
      this.cciSeries.setData(c);
      if (c.length) {
        const cv = c[c.length - 1].value;
        document.getElementById('cci-val').textContent = cv.toFixed(1);
        this.updateSubPaneBadge('cci-status', cv >= 100 ? 'Yüksek (+100)' : cv <= -100 ? 'Düşük (-100)' : 'Nötr', cv >= 100 ? 'overbought' : cv <= -100 ? 'oversold' : '');
      }
    }
    if (ok('atr') && this.atrSeries) {
      const a = calcATR(bars, Number(cfg.atr?.period) || 14);
      this.atrSeries.setData(a);
      if (a.length) {
        const av = a[a.length - 1].value;
        const lastPx = bars.length ? bars[bars.length - 1].close : 1;
        const atrPct = lastPx > 0 ? (av / lastPx) * 100 : 0;
        document.getElementById('atr-val').textContent = av.toFixed(2);
        this.updateSubPaneBadge('atr-status', atrPct >= 1.5 ? 'Yüksek Vol.' : 'Normal', atrPct >= 1.5 ? 'high' : '');
      }
    }
    if (ok('willr') && this.willrSeries) {
      const w = calcWilliamsR(bars, Number(cfg.willr?.period) || 14);
      this.willrSeries.setData(w);
      if (w.length) {
        const wv = w[w.length - 1].value;
        document.getElementById('willr-val').textContent = wv.toFixed(1);
        this.updateSubPaneBadge('willr-status', wv >= -20 ? 'Aşırı Alım' : wv <= -80 ? 'Aşırı Satım' : 'Nötr', wv >= -20 ? 'overbought' : wv <= -80 ? 'oversold' : '');
      }
    }
    if (ok('mfi') && this.mfiSeries) {
      const mf = calcMFI(bars, Number(cfg.mfi?.period) || 14);
      this.mfiSeries.setData(mf);
      if (mf.length) {
        const mv = mf[mf.length - 1].value;
        const el = document.getElementById('mfi-val');
        if (el) el.textContent = mv.toFixed(1);
        this.updateSubPaneBadge('mfi-status', mv >= 80 ? 'Aşırı Alım' : mv <= 20 ? 'Aşırı Satım' : 'Nötr', mv >= 80 ? 'overbought' : mv <= 20 ? 'oversold' : '');
      }
    }
    if (ok('cmf') && this.cmfSeries) {
      const cm = calcCMF(bars, Number(cfg.cmf?.period) || 20);
      this.cmfSeries.setData(cm);
      if (cm.length) {
        const cv = cm[cm.length - 1].value;
        const el = document.getElementById('cmf-val');
        if (el) el.textContent = cv.toFixed(3);
        this.updateSubPaneBadge('cmf-status', cv > 0.05 ? 'Para Girişi' : cv < -0.05 ? 'Para Çıkışı' : 'Nötr', cv > 0.05 ? 'pos' : cv < -0.05 ? 'neg' : '');
      }
    }
    if (ok('roc') && this.rocSeries) {
      const rcData = calcROC(bars, Number(cfg.roc?.period) || 12);
      this.rocSeries.setData(rcData);
      if (rcData.length) {
        const rv = rcData[rcData.length - 1].value;
        const el = document.getElementById('roc-val');
        if (el) el.textContent = `${rv >= 0 ? '+' : ''}${rv.toFixed(2)}%`;
        this.updateSubPaneBadge('roc-status', rv > 0 ? 'Pozitif İvme' : rv < 0 ? 'Negatif İvme' : 'Nötr', rv > 0 ? 'pos' : rv < 0 ? 'neg' : '');
      }
    }
    if ((ok('obv') || ok('obv_ema')) && this.obvSeries) {
      const ov = calcOBV(bars);
      this.obvSeries.setData(ov);
      if (this.obvEmaSeries) this.obvEmaSeries.setData(ok('obv_ema') ? calcOBVEma(bars, 20) : []);
      if (ov.length) {
        const cur = ov[ov.length - 1].value;
        const prev = ov[Math.max(0, ov.length - 6)].value;
        document.getElementById('obv-val').textContent = formatCompact(cur);
        this.updateSubPaneBadge('obv-status', cur > prev ? 'Birikim' : cur < prev ? 'Dağıtım' : 'Yatay', cur > prev ? 'pos' : cur < prev ? 'neg' : '');
      }
    }
    if (ok('adx') && this.adxSeries) {
      const ax = calcADX(bars, Number(cfg.adx?.period) || 14);
      this.adxSeries.setData(ax.adx);
      this.pdiSeries.setData(ax.pdi);
      this.mdiSeries.setData(ax.mdi);
      if (ax.adx.length) {
        const xv = ax.adx[ax.adx.length - 1].value;
        document.getElementById('adx-val').textContent = xv.toFixed(1);
        this.updateSubPaneBadge('adx-status', xv >= 25 ? 'Güçlü Trend' : 'Zayıf Trend', xv >= 25 ? 'strong' : '');
      }
    }
    if (ok('cvd') && this.cvdHistSeries && this.cvdLineSeries) {
      const cv = calcCVD(bars);
      this.cvdHistSeries.setData(cv.deltaHist);
      this.cvdLineSeries.setData(cv.cvdLine);
      if (cv.cvdLine.length) {
        const cvVal = cv.cvdLine[cv.cvdLine.length - 1].value;
        const cvEl = document.getElementById('cvd-val');
        if (cvEl) cvEl.textContent = formatCompact(cvVal);
        this.updateSubPaneBadge('cvd-status', cvVal > 0 ? 'Alıcı Delta' : cvVal < 0 ? 'Satıcı Delta' : 'Nötr', cvVal > 0 ? 'pos' : cvVal < 0 ? 'neg' : '');
      }
    }
    if (ok('vpvr') || ok('frvp')) {
      this.renderVolumeProfile();
    }
    this.renderKillzones();
    this.renderAutoSRZones();
    this.renderLiquidityHeatmap();
    this.renderSMCOverlay();
    this.renderProOverlays();
    this.syncMainMarkers();
  },

  toggleReplayPlay() {
    const rp = AppState.term.replay;
    if (!rp.active) {
      this.rewind60();
    }
    const btn = document.getElementById('replay-play-btn');
    if (rp.playing) {
      clearInterval(rp.timer);
      rp.timer = null;
      rp.playing = false;
      btn.textContent = '▶ Oynat';
    } else {
      rp.playing = true;
      btn.textContent = '⏸ Duraklat';
      rp.timer = setInterval(() => this.stepReplay(), rp.speed);
    }
  },

  setReplaySpeed(ms) {
    const rp = AppState.term.replay;
    rp.speed = Number(ms) || 900;
    if (rp.playing) {
      clearInterval(rp.timer);
      rp.timer = setInterval(() => this.stepReplay(), rp.speed);
    }
  },

  exitReplay() {
    this.resetReplayStateOnly();
    this.syncSecondaryReplay(null);
    this.loadActiveSymbol();
    requestAnimationFrame(() => this.resizeAll());
    showToast('Canlı piyasa verisine dönüldü.', 'info');
  },

  // =======================================================================
  // ÇİZİM ARAÇLARI (SEÇİLEBİLİR / SÜRÜKLENEBİLİR SVG + R:R + KANAL + NESNE AĞACI)
  // =======================================================================
  syncDrawingRailButtonsUI() {
    document.getElementById('btn-stay-drawing')?.classList.toggle('active', Boolean(AppState.prefs.staysInDrawing));
    document.getElementById('btn-lock-all-drawings')?.classList.toggle('active', Boolean(AppState.prefs.lockedAll));
  },

  toggleStayDrawing() {
    AppState.prefs.staysInDrawing = !AppState.prefs.staysInDrawing;
    savePrefs();
    this.syncDrawingRailButtonsUI();
    showToast(AppState.prefs.staysInDrawing ? 'Ardışık çizim modu açıldı.' : 'Ardışık çizim modu kapatıldı.', 'info');
  },

  toggleLockAllDrawings() {
    AppState.prefs.lockedAll = !AppState.prefs.lockedAll;
    savePrefs();
    const list = this.getActiveDrawings();
    if (list.length) {
      this.pushDrawHistory();
      list.forEach(d => { d.locked = AppState.prefs.lockedAll; });
      this.saveDrawings();
    }
    this.syncDrawingRailButtonsUI();
    this.updateStyleBar();
    this.renderDrawings();
    this.renderObjectTree();
    showToast(AppState.prefs.lockedAll ? 'Tüm çizimler kilitlendi.' : 'Tüm çizimlerin kilidi açıldı.', 'info');
  },

  toggleDrawingVisibility(id) {
    const d = this.getActiveDrawings().find(x => x.id === id);
    if (!d) return;
    d.hidden = !d.hidden;
    this.saveDrawings();
    this.renderDrawings();
    this.renderObjectTree();
  },

  toggleDrawingLock(id) {
    const d = this.getActiveDrawings().find(x => x.id === id);
    if (!d) return;
    d.locked = !d.locked;
    this.saveDrawings();
    this.updateStyleBar();
    this.renderObjectTree();
  },

  deleteDrawingById(id) {
    const sym = AppState.term.symbol;
    const arr = AppState.term.drawingsBySymbol[sym];
    if (!arr || !arr.some(x => x.id === id)) return;
    this.pushDrawHistory();
    AppState.term.drawingsBySymbol[sym] = arr.filter(x => x.id !== id);
    if (AppState.term.selectedDrawingId === id) {
      AppState.term.selectedDrawingId = null;
    }
    this.saveDrawings();
    this.updateStyleBar();
    this.renderDrawings();
    this.renderObjectTree();
  },

  moveDrawingZOrder(id, dir = 1) {
    const sym = AppState.term.symbol;
    const arr = AppState.term.drawingsBySymbol[sym];
    if (!Array.isArray(arr) || arr.length < 2) return;
    const idx = arr.findIndex(x => x.id === id);
    if (idx === -1) return;
    const targetIdx = idx + (dir > 0 ? 1 : -1);
    if (targetIdx < 0 || targetIdx >= arr.length) return;
    this.pushDrawHistory();
    const [item] = arr.splice(idx, 1);
    arr.splice(targetIdx, 0, item);
    this.saveDrawings();
    this.renderDrawings();
    this.renderObjectTree();
  },

  copySelectedDrawing() {
    const d = this.getSelectedDrawing();
    if (!d) {
      showToast('Kopyalamak için önce bir çizim seçin.', 'info');
      return;
    }
    const basePrice = (AppState.term.bars.length ? AppState.term.bars[AppState.term.bars.length - 1].close : d.p1?.price) || 1;
    AppState.term.drawingClipboard = {
      sourceSymbol: AppState.term.symbol,
      basePrice,
      drawing: JSON.parse(JSON.stringify(d))
    };
    showToast('Çizim panoya kopyalandı (Ctrl+V ile yapıştırın).', 'success');
  },

  pasteDrawingFromClipboard() {
    const clip = AppState.term.drawingClipboard;
    if (!clip || !clip.drawing) {
      showToast('Panoda kopyalanmış çizim yok.', 'info');
      return;
    }
    const sym = AppState.term.symbol;
    if (!AppState.term.drawingsBySymbol[sym]) AppState.term.drawingsBySymbol[sym] = [];
    const copy = JSON.parse(JSON.stringify(clip.drawing));
    copy.id = 'drw-' + Date.now() + '-' + Math.floor(Math.random() * 1000);
    copy.locked = false;

    const bars = AppState.term.bars;
    const curLastPrice = (bars.length ? bars[bars.length - 1].close : null) || DataLayer.findAsset(sym)?.price || 100;
    const sameSymbol = clip.sourceSymbol === sym;
    const shiftL = sameSymbol ? 4 : 0;
    const scaleRatio = !sameSymbol && clip.basePrice > 0 ? (curLastPrice / clip.basePrice) : 1;
    const shiftP = sameSymbol ? curLastPrice * 0.004 : 0;

    let minL = Infinity;
    if (!sameSymbol && bars.length) {
      const candidates = [copy.p1?.logical, copy.p2?.logical, ...(Array.isArray(copy.points) ? copy.points.map(p => p.logical) : [])].filter(Number.isFinite);
      if (candidates.length) minL = Math.min(...candidates);
    }
    const targetStartL = Math.max(0, bars.length - 28);
    const mapLogical = l => sameSymbol ? (l + shiftL) : (Number.isFinite(minL) ? targetStartL + (l - minL) : l);
    const mapPrice = p => sameSymbol ? (p + shiftP) : Math.max(0.00001, p * scaleRatio);

    if (copy.p1) copy.p1 = { logical: mapLogical(copy.p1.logical), price: mapPrice(copy.p1.price) };
    if (copy.p2) copy.p2 = { logical: mapLogical(copy.p2.logical), price: mapPrice(copy.p2.price) };
    if (typeof copy.tpPrice === 'number') copy.tpPrice = mapPrice(copy.tpPrice);
    if (typeof copy.offsetPrice === 'number' && !sameSymbol) copy.offsetPrice *= scaleRatio;
    if (Array.isArray(copy.points)) {
      copy.points = copy.points.map(pt => ({ logical: mapLogical(pt.logical), price: mapPrice(pt.price) }));
    }

    this.pushDrawHistory();
    AppState.term.drawingsBySymbol[sym].push(copy);
    AppState.term.selectedDrawingId = copy.id;
    this.saveDrawings();
    this.updateStyleBar();
    this.renderDrawings();
    this.renderObjectTree();
    showToast(sameSymbol ? 'Çizim grafiğe yapıştırıldı.' : `Çizim ${sym} grafiğine ölçeklenerek yapıştırıldı.`, 'success');
  },

  renderObjectTree() {
    const listEl = document.getElementById('dock-objects-list');
    const cntEl = document.getElementById('obj-tree-count');
    const list = this.getActiveDrawings();
    if (cntEl) cntEl.textContent = String(list.length);
    if (!listEl) return;

    if (!list.length) {
      listEl.innerHTML = '<div class="empty-state" style="padding:24px 12px;">Bu sembolde kayıtlı çizim yok.</div>';
      return;
    }

    const typeLabels = {
      trendline: 'Trend Çizgisi',
      ray: 'Işın',
      extendline: 'Uzatılmış Çizgi',
      infoline: 'Bilgi Çizgisi',
      trendangle: 'Trend Açısı',
      hline: 'Yatay Çizgi',
      hray: 'Yatay Işın',
      vline: 'Dikey Çizgi',
      crossline: 'Artı Çizgi (Cross)',
      fib: 'Fibonacci',
      fibext: 'Fib Uzatma (Extension)',
      fibchannel: 'Fibonacci Kanalı',
      rect: 'Dikdörtgen',
      circle: 'Daire',
      path: 'Çoklu Yol (Path)',
      long: 'Long R:R',
      short: 'Short R:R',
      channel: 'Paralel Kanal',
      regchannel: 'Regresyon Kanalı',
      measure: 'Ölçüm',
      pricerange: 'Fiyat Aralığı',
      daterange: 'Tarih Aralığı',
      dprange: 'Tarih & Fiyat Aralığı',
      text: 'Metin Notu',
      pricelabel: 'Fiyat Etiketi',
      brush: 'Serbest Fırça',
      highlighter: 'Vurgulayıcı',
      arrow: 'Yön Oku',
      callout: 'Konuşma Balonu',
      pitchfork: "Andrews' Pitchfork",
      elliott: 'Elliott Dalgası (1-5)',
      gannbox: 'Gann Kutusu',
      anchorvwap: 'Anchored VWAP',
      xabcd: 'Harmonik XABCD',
      headshoulders: 'Baş & Omuz (TOBO/OBO)',
      barspattern: 'Çubuk Deseni Projeksiyon'
    };

    const getCat = type => {
      if (['trendline', 'ray', 'extendline', 'infoline', 'trendangle', 'hline', 'hray', 'vline', 'crossline', 'arrow', 'path'].includes(type)) return 'line';
      if (['fib', 'fibext', 'fibchannel', 'channel', 'regchannel', 'pitchfork', 'gannbox', 'anchorvwap'].includes(type)) return 'fib';
      if (['rect', 'circle', 'long', 'short', 'measure', 'pricerange', 'daterange', 'dprange'].includes(type)) return 'zone';
      return 'note';
    };

    const asset = DataLayer.findAsset(AppState.term.symbol);
    const dec = asset ? asset.decimals : 2;
    const selId = AppState.term.selectedDrawingId;
    const objQ = (AppState.objSearch || '').trim().toLocaleLowerCase('tr');
    const objCat = AppState.objCategory || 'all';

    const filteredList = [...list].reverse().filter(d => {
      if (objCat !== 'all' && getCat(d.type) !== objCat) return false;
      if (!objQ) return true;
      const tName = (typeLabels[d.type] || d.type).toLocaleLowerCase('tr');
      const lbl = (d.label || '').toLocaleLowerCase('tr');
      const pxStr = d.p1 && typeof d.p1.price === 'number' ? formatPrice(d.p1.price, dec) : '';
      return tName.includes(objQ) || lbl.includes(objQ) || pxStr.includes(objQ);
    });

    listEl.innerHTML = filteredList.map(d => {
      const isSel = d.id === selId;
      const title = (d.type === 'text' || d.type === 'callout' || d.type === 'pricelabel') && d.label
        ? `${typeLabels[d.type] || d.type}: ${d.label}`
        : (typeLabels[d.type] || d.type);
      const sub = d.p1 && typeof d.p1.price === 'number' ? formatPrice(d.p1.price, dec) : '--';
      return `
        <div class="obj-tree-row ${isSel ? 'selected' : ''}" data-obj-sel="${d.id}" style="${d.hidden ? 'opacity:0.5;' : ''}">
          <div style="display:flex;align-items:center;gap:7px;min-width:0;flex:1;">
            <span style="width:9px;height:9px;border-radius:50%;background:${d.color || '#2962ff'};flex-shrink:0;"></span>
            <div style="min-width:0;">
              <div style="font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(title)}</div>
              <div class="muted-tag mono" style="font-size:10px;">${sub}${d.locked ? ' · 🔒' : ''}${d.hidden ? ' · Gizli' : ''}</div>
            </div>
          </div>
          <div class="obj-tree-acts">
            <button type="button" class="obj-act-btn" data-obj-up="${d.id}" title="Öne Getir">↑</button>
            <button type="button" class="obj-act-btn" data-obj-down="${d.id}" title="Arkaya Gönder">↓</button>
            <button type="button" class="obj-act-btn" data-obj-vis="${d.id}" title="${d.hidden ? 'Göster' : 'Gizle'}">${d.hidden ? '🚫' : '👁'}</button>
            <button type="button" class="obj-act-btn" data-obj-lock="${d.id}" title="${d.locked ? 'Kilidi Aç' : 'Kilitle'}">${d.locked ? '🔒' : '🔓'}</button>
            <button type="button" class="obj-act-btn" data-obj-del="${d.id}" title="Sil" style="color:var(--down);">✕</button>
          </div>
        </div>
      `;
    }).join('') || '<div class="empty-state" style="padding:18px 12px;">Aranan veya filtrelenen çizim bulunamadı.</div>';

    listEl.querySelectorAll('[data-obj-sel]').forEach(row => {
      row.addEventListener('click', e => {
        if (e.target.closest('.obj-act-btn')) return;
        const id = row.getAttribute('data-obj-sel');
        AppState.term.selectedDrawingId = id;
        const target = this.getActiveDrawings().find(x => x.id === id);
        const anchorLog = target?.p1?.logical ?? target?.points?.[0]?.logical;
        if (Number.isFinite(anchorLog) && this.mainChart) {
          const rng = this.mainChart.timeScale().getVisibleLogicalRange();
          if (rng && (anchorLog < rng.from || anchorLog > rng.to)) {
            const half = Math.max(15, (rng.to - rng.from) / 2);
            this.mainChart.timeScale().setVisibleLogicalRange({ from: anchorLog - half, to: anchorLog + half });
          }
        }
        this.updateStyleBar();
        this.renderDrawings();
        this.renderObjectTree();
      });
      row.addEventListener('dblclick', e => {
        if (e.target.closest('.obj-act-btn')) return;
        const id = row.getAttribute('data-obj-sel');
        this.openDrawingSettingsModal(id);
      });
    });
    listEl.querySelectorAll('[data-obj-up]').forEach(btn => {
      btn.addEventListener('click', e => {
        e.stopPropagation();
        this.moveDrawingZOrder(btn.getAttribute('data-obj-up'), 1);
      });
    });
    listEl.querySelectorAll('[data-obj-down]').forEach(btn => {
      btn.addEventListener('click', e => {
        e.stopPropagation();
        this.moveDrawingZOrder(btn.getAttribute('data-obj-down'), -1);
      });
    });
    listEl.querySelectorAll('[data-obj-vis]').forEach(btn => {
      btn.addEventListener('click', e => {
        e.stopPropagation();
        this.toggleDrawingVisibility(btn.getAttribute('data-obj-vis'));
      });
    });
    listEl.querySelectorAll('[data-obj-lock]').forEach(btn => {
      btn.addEventListener('click', e => {
        e.stopPropagation();
        this.toggleDrawingLock(btn.getAttribute('data-obj-lock'));
      });
    });
    listEl.querySelectorAll('[data-obj-del]').forEach(btn => {
      btn.addEventListener('click', e => {
        e.stopPropagation();
        this.deleteDrawingById(btn.getAttribute('data-obj-del'));
      });
    });
  },

  closeDrawingFlyouts() {
    document.querySelectorAll('.drawing-bar .draw-group.flyout-open').forEach(g => g.classList.remove('flyout-open'));
    document.querySelectorAll('.drawing-bar .draw-group-arrow[aria-expanded="true"]').forEach(a => a.setAttribute('aria-expanded', 'false'));
    document.querySelectorAll('.draw-flyout.open').forEach(f => {
      f.classList.remove('open');
      if (f._ownerGroup && f.parentElement === document.body) {
        f._ownerGroup.appendChild(f);
      }
    });
  },

  openDrawingFlyout(group) {
    if (!group) return;
    const flyout = group.querySelector('.draw-flyout') || Array.from(document.body.querySelectorAll('.draw-flyout')).find(f => f._ownerGroup === group);
    const arrow = group.querySelector('.draw-group-arrow');
    if (!flyout) return;
    const wasOpen = flyout.classList.contains('open');
    this.closeDrawingFlyouts();
    if (wasOpen) return;

    flyout._ownerGroup = group;
    const rect = group.getBoundingClientRect();
    if (flyout.parentElement !== document.body) {
      document.body.appendChild(flyout);
    }
    flyout.classList.add('open');
    group.classList.add('flyout-open');
    if (arrow) arrow.setAttribute('aria-expanded', 'true');

    const fRect = flyout.getBoundingClientRect();
    const left = Math.max(8, Math.min(window.innerWidth - fRect.width - 8, Math.round(rect.right + 6)));
    const top = Math.max(46, Math.min(window.innerHeight - fRect.height - 12, Math.round(rect.top)));
    flyout.style.left = left + 'px';
    flyout.style.top = top + 'px';
  },

  bindDrawingGroups() {
    if (this._drawGroupsBound) return;
    this._drawGroupsBound = true;
    const bar = document.querySelector('.drawing-bar');
    if (!bar) return;

    bar.querySelectorAll('.draw-group-arrow').forEach(arrow => {
      arrow.addEventListener('click', e => {
        e.preventDefault();
        e.stopPropagation();
        this.openDrawingFlyout(arrow.closest('.draw-group'));
      });
    });

    bar.querySelectorAll('.draw-group').forEach(group => {
      const flyout = group.querySelector('.draw-flyout');
      if (!flyout) return;
      flyout._ownerGroup = group;
      group.addEventListener('contextmenu', e => {
        e.preventDefault();
        e.stopPropagation();
        this.openDrawingFlyout(group);
      });
    });

    bar.querySelectorAll('.draw-flyout-item[data-tool]').forEach(item => {
      item.addEventListener('click', e => {
        e.stopPropagation();
        const tool = item.getAttribute('data-tool');
        if (tool) this.setDrawingTool(tool);
        this.closeDrawingFlyouts();
      });
    });

    document.addEventListener('click', e => {
      if (!e.target.closest('.drawing-bar .draw-group') && !e.target.closest('.draw-flyout')) {
        this.closeDrawingFlyouts();
      }
    });

    bar.addEventListener('scroll', () => this.closeDrawingFlyouts());
    window.addEventListener('resize', () => this.closeDrawingFlyouts());
  },

  setDrawingTool(tool) {
    this.isBrushing = false;
    this._activeBrush = null;
    AppState.term.activeTool = tool;
    AppState.term.pendingPoint = null;
    AppState.term.pendingPoints = [];
    AppState.term.previewPoint = null;
    if (tool !== 'cursor') {
      AppState.term.selectedDrawingId = null;
      this.updateStyleBar();
    }

    // If tool belongs to a grouped flyout, swap the group's primary button icon & tool memory
    const matchedFlyItem = document.querySelector(`.draw-flyout .draw-flyout-item[data-tool="${tool}"]`);
    if (matchedFlyItem) {
      const grp = matchedFlyItem.closest('.draw-group') || matchedFlyItem.closest('.draw-flyout')?._ownerGroup;
      const mainBtn = grp?.querySelector('.draw-tool-btn[data-tool]');
      const itemSvg = matchedFlyItem.querySelector('svg');
      if (mainBtn) {
        mainBtn.setAttribute('data-tool', tool);
        mainBtn.setAttribute('title', matchedFlyItem.getAttribute('title') || tool);
        if (itemSvg) {
          const cloned = itemSvg.cloneNode(true);
          cloned.setAttribute('width', '16');
          cloned.setAttribute('height', '16');
          mainBtn.innerHTML = '';
          mainBtn.appendChild(cloned);
        }
      }
    }

    document.querySelectorAll('.draw-tool-btn[data-tool]').forEach(b => {
      b.classList.toggle('active', b.getAttribute('data-tool') === tool);
    });
    document.querySelectorAll('.draw-flyout-item[data-tool]').forEach(b => {
      b.classList.toggle('active', b.getAttribute('data-tool') === tool);
    });
    this.closeDrawingFlyouts();
    const svg = document.getElementById('drawing-svg');
    svg.classList.toggle('drawing-active', tool !== 'cursor');
    this.updateDrawingStatusBar();
    this.renderDrawings();
    this.renderObjectTree();
    this.syncFavToolbarActive();
  },

  updateDrawingStatusBar() {
    const bar = document.getElementById('drawing-status-bar');
    const txt = document.getElementById('drawing-status-text');
    const tool = AppState.term.activeTool;
    if (tool === 'cursor') {
      bar.classList.remove('visible');
      return;
    }
    const names = {
      trendline: 'Trend Çizgisi: 1. ve 2. noktaya tıklayın (Shift = 45° kilit)',
      ray: 'Işın: Başlangıç ve yön noktasına tıklayın (Shift = 45°)',
      extendline: 'Uzatılmış Çizgi: İki yöne sonsuz uzayan çizgi için 2 nokta seçin',
      infoline: 'Bilgi Çizgisi: Fiyat, % değişim, bar ve açı için 2 nokta seçin',
      trendangle: 'Trend Açısı: Başlangıç ve açı noktasına tıklayın (Shift = 45°)',
      hray: 'Yatay Işın: Başlangıç fiyat noktasına tıklayın',
      hline: 'Yatay Çizgi: Fiyat seviyesine tıklayın',
      vline: 'Dikey Çizgi: Zaman noktasına tıklayın',
      crossline: 'Artı Çizgi (Cross): Yatay + dikey kesişim noktasına tıklayın',
      fib: 'Fibonacci: Dip ve tepe noktasına tıklayın',
      fibchannel: 'Fibonacci Kanalı: İki kanal taban noktasına tıklayın',
      rect: 'Dikdörtgen: İki köşeye tıklayın',
      circle: 'Daire: Merkez noktaya, ardından yarıçap kenarına tıklayın',
      path: 'Çoklu Yol (Path): Noktaları tıklayın, bitirmek için Enter veya Çift Tık',
      pricerange: 'Fiyat Aralığı: İki fiyat seviyesine tıklayın',
      daterange: 'Tarih Aralığı: Başlangıç ve bitiş mumuna tıklayın',
      long: 'Long R:R Aracı: Giriş noktasına, sonra SL/genişlik noktasına tıklayın',
      short: 'Short R:R Aracı: Giriş noktasına, sonra SL/genişlik noktasına tıklayın',
      channel: 'Paralel Kanal: Ana çizgi için iki noktaya tıklayın',
      regchannel: 'Regresyon Kanalı (±2σ): Başlangıç ve bitiş mumuna tıklayın',
      measure: 'Ölçüm: Başlangıç ve bitiş noktasına tıklayın',
      text: 'Not: Grafikte bir noktaya tıklayın (Çift tıkla düzenle)',
      pricelabel: 'Fiyat Etiketi: İşaretlenecek fiyat seviyesine tıklayın',
      brush: 'Serbest Fırça: Sol tık basılı tutarak serbest çizin',
      highlighter: 'Vurgulayıcı: Sol tık basılı tutarak bölgeyi işaretleyin',
      arrow: 'Yön Oku: Başlangıç ve ok ucu noktasına tıklayın',
      callout: 'Konuşma Balonu: Grafikte işaretlenecek noktaya tıklayın',
      dprange: 'Tarih & Fiyat Aralığı: Başlangıç ve bitiş noktasına tıklayın',
      pitchfork: "Andrews' Pitchfork: 1. Tepe/Dip, sonra 2. ve 3. pivotu seçin",
      fibext: 'Fib Uzatma: 3 noktaya (Başlangıç → İtki → Düzeltme) tıklayın',
      elliott: 'Elliott Impulse (1-2-3-4-5): 5 dalga noktasına sırayla tıklayın',
      xabcd: 'Harmonik XABCD: X, A, B, C, D noktalarına sırayla tıklayın',
      headshoulders: 'Baş & Omuz: Sol Omuz, Boyun 1, Baş, Boyun 2, Sağ Omuz noktalarını seçin',
      gannbox: 'Gann Kutusu: İki çapraz köşeye tıklayın',
      anchorvwap: 'Anchored VWAP: Başlangıç mumuna tıklayın',
      barspattern: 'Çubuk Deseni Projeksiyon: Örneklenecek başlangıç ve bitiş mumuna tıklayın'
    };
    const multiReq = { pitchfork: 3, fibext: 3, elliott: 5, xabcd: 5, headshoulders: 5 };
    if (tool === 'path' && AppState.term.pendingPoints?.length > 0) {
      txt.textContent = `Çoklu Yol (${AppState.term.pendingPoints.length} nokta): Devam edin veya Enter / Çift Tık ile bitirin`;
    } else if (multiReq[tool] && AppState.term.pendingPoints && AppState.term.pendingPoints.length > 0) {
      txt.textContent = `${names[tool].split(':')[0]}: Nokta ${AppState.term.pendingPoints.length + 1} / ${multiReq[tool]} seçin...`;
    } else {
      txt.textContent = AppState.term.pendingPoint ? '2. noktayı seçin... (Shift = 45° açı kilidi)' : (names[tool] || '');
    }
    bar.classList.add('visible');
  },

  snapLogicalWithShift(anchorPt, targetPt, shiftKey) {
    if (!shiftKey || !anchorPt || !targetPt || !this.mainChart || !this.mainSeries) return targetPt;
    const aPx = this.logicalToPixelPoint(anchorPt);
    const bPx = this.logicalToPixelPoint(targetPt);
    if (!aPx || !bPx) return targetPt;
    const snappedPx = snapAnglePoint(aPx, bPx);
    const logical = this.mainChart.timeScale().coordinateToLogical(snappedPx.x);
    const price = this.mainSeries.coordinateToPrice(snappedPx.y);
    if (logical === null || price === null) return targetPt;
    return { logical, price };
  },

  finishPendingPathDrawing() {
    if (AppState.term.activeTool !== 'path') return false;
    const pts = Array.isArray(AppState.term.pendingPoints) ? [...AppState.term.pendingPoints] : [];
    if (pts.length < 2) {
      showToast('Çoklu Yol için en az 2 nokta seçin.', 'info');
      return false;
    }
    const sym = AppState.term.symbol;
    if (!AppState.term.drawingsBySymbol[sym]) AppState.term.drawingsBySymbol[sym] = [];
    this.pushDrawHistory();
    const id = 'drw-' + Date.now() + '-' + Math.floor(Math.random() * 1000);
    AppState.term.drawingsBySymbol[sym].push(this.applyToolDefaultsToDrawing({
      id,
      type: 'path',
      p1: pts[0],
      points: pts,
      color: '#8b5cf6',
      width: 2,
      dashed: false,
      locked: Boolean(AppState.prefs.lockedAll)
    }));
    AppState.term.pendingPoints = [];
    AppState.term.previewPoint = null;
    AppState.term.selectedDrawingId = id;
    this.saveDrawings();
    this.updateStyleBar();
    this.renderObjectTree();
    if (AppState.prefs.staysInDrawing) {
      this.updateDrawingStatusBar();
      this.renderDrawings();
    } else {
      this.setDrawingTool('cursor');
    }
    return true;
  },

  pixelToLogicalPoint(x, y) {
    if (!this.mainChart || !this.mainSeries) return null;
    const logical = this.mainChart.timeScale().coordinateToLogical(x);
    let price = this.mainSeries.coordinateToPrice(y);
    if (logical === null || price === null) return null;

    const magMode = AppState.term.magnetMode || (AppState.term.magnet ? 'strong' : 'off');
    if (magMode !== 'off' && AppState.term.bars.length) {
      const idx = Math.max(0, Math.min(AppState.term.bars.length - 1, Math.round(logical)));
      const b = AppState.term.bars[idx];
      const candidates = [b.open, b.high, b.low, b.close];
      let closest = candidates[0], minDist = Math.abs(price - candidates[0]);
      candidates.forEach(c => {
        const d = Math.abs(price - c);
        if (d < minDist) { minDist = d; closest = c; }
      });
      if (magMode === 'strong') {
        price = closest;
      } else if (magMode === 'weak') {
        const sy = this.mainSeries.priceToCoordinate(closest);
        if (sy !== null && Math.abs(y - sy) <= 18) {
          price = closest;
        }
      }
    }
    return { logical, price };
  },

  logicalToPixelPoint(pt) {
    if (!this.mainChart || !this.mainSeries || !pt) return null;
    const x = this.mainChart.timeScale().logicalToCoordinate(pt.logical);
    const y = this.mainSeries.priceToCoordinate(pt.price);
    if (x === null || y === null) return null;
    return { x, y };
  },

  saveDrawings() {
    saveJSON(STORAGE_KEYS.DRAWINGS, AppState.term.drawingsBySymbol);
    this.syncHorizontalLevelsToSecondaryPanes();
    if (typeof FirebaseBridge !== 'undefined' && FirebaseBridge.scheduleChartStateSync) {
      FirebaseBridge.scheduleChartStateSync();
    }
  },

  pushDrawHistory() {
    const sym = AppState.term.symbol;
    if (!AppState.term.drawUndoStack[sym]) AppState.term.drawUndoStack[sym] = [];
    const snap = JSON.parse(JSON.stringify(AppState.term.drawingsBySymbol[sym] || []));
    AppState.term.drawUndoStack[sym].push(snap);
    if (AppState.term.drawUndoStack[sym].length > 30) AppState.term.drawUndoStack[sym].shift();
    AppState.term.drawRedoStack[sym] = [];
    this.syncHistoryButtonsUI();
  },

  undoDrawing() {
    const sym = AppState.term.symbol;
    const undo = AppState.term.drawUndoStack[sym];
    if (undo && undo.length) {
      if (!AppState.term.drawRedoStack[sym]) AppState.term.drawRedoStack[sym] = [];
      AppState.term.drawRedoStack[sym].push(JSON.parse(JSON.stringify(AppState.term.drawingsBySymbol[sym] || [])));
      AppState.term.drawingsBySymbol[sym] = undo.pop();
    } else {
      const arr = AppState.term.drawingsBySymbol[sym];
      if (!arr || !arr.length) {
        this.syncHistoryButtonsUI();
        showToast('Geri alınacak çizim adımı yok.', 'info');
        return;
      }
      if (!AppState.term.drawRedoStack[sym]) AppState.term.drawRedoStack[sym] = [];
      AppState.term.drawRedoStack[sym].push(JSON.parse(JSON.stringify(arr)));
      arr.pop();
    }
    AppState.term.selectedDrawingId = null;
    this.saveDrawings();
    this.updateStyleBar();
    this.renderDrawings();
    this.renderObjectTree();
    this.syncHistoryButtonsUI();
    showToast('Son çizim geri alındı.', 'info');
  },

  redoDrawing() {
    const sym = AppState.term.symbol;
    const redo = AppState.term.drawRedoStack[sym];
    if (!redo || !redo.length) {
      this.syncHistoryButtonsUI();
      showToast('Yinelenecek çizim adımı yok.', 'info');
      return;
    }
    if (!AppState.term.drawUndoStack[sym]) AppState.term.drawUndoStack[sym] = [];
    AppState.term.drawUndoStack[sym].push(JSON.parse(JSON.stringify(AppState.term.drawingsBySymbol[sym] || [])));
    AppState.term.drawingsBySymbol[sym] = redo.pop();
    AppState.term.selectedDrawingId = null;
    this.saveDrawings();
    this.updateStyleBar();
    this.renderDrawings();
    this.renderObjectTree();
    this.syncHistoryButtonsUI();
    showToast('Çizim yeniden uygulandı.', 'info');
  },

  getActiveDrawings() {
    const sym = AppState.term.symbol;
    if (!AppState.term.drawingsBySymbol[sym]) AppState.term.drawingsBySymbol[sym] = [];
    return AppState.term.drawingsBySymbol[sym].map((d, idx) => {
      if (!d.id) d.id = 'drw-' + idx + '-' + Math.floor(Math.random() * 10000);
      return d;
    });
  },

  getSelectedDrawing() {
    const id = AppState.term.selectedDrawingId;
    if (!id) return null;
    return this.getActiveDrawings().find(d => d.id === id) || null;
  },

  updateStyleBar() {
    const bar = document.getElementById('drawing-style-bar');
    const d = this.getSelectedDrawing();
    if (!d) {
      bar.classList.remove('visible');
      return;
    }
    bar.classList.add('visible');
    const activeCol = d.color || '#2962ff';
    document.querySelectorAll('#drawing-style-bar .color-dot').forEach(btn => {
      btn.classList.toggle('active', btn.getAttribute('data-dcol') === activeCol);
    });
    document.getElementById('draw-width-select').value = String(d.width || 2);
    const opSel = document.getElementById('draw-opacity-select');
    if (opSel) opSel.value = String(d.opacity !== undefined ? d.opacity : 1);
    const fsSel = document.getElementById('draw-fontsize-select');
    const editLblBtn = document.getElementById('draw-edit-label-btn');
    const isText = d.type === 'text' || d.type === 'callout' || d.type === 'pricelabel';
    if (fsSel) {
      fsSel.style.display = isText ? 'inline-flex' : 'none';
      fsSel.value = String(d.fontSize || 11);
    }
    if (editLblBtn) editLblBtn.style.display = isText ? 'inline-flex' : 'none';
    const ls = d.lineStyle || (d.dashed ? 'dashed' : 'solid');
    const dashBtn = document.getElementById('draw-dash-btn');
    if (dashBtn) {
      dashBtn.classList.toggle('active', ls !== 'solid');
      dashBtn.textContent = ls === 'dotted' ? 'Noktalı' : ls === 'dashdot' ? 'Çizgi·N' : ls === 'dashed' ? 'Kesikli' : 'Düz';
    }
    document.getElementById('draw-lock-btn').classList.toggle('active', Boolean(d.locked));
    document.getElementById('draw-lock-btn').textContent = d.locked ? 'Kilitli' : 'Kilitle';
    const isRR = d.type === 'long' || d.type === 'short';
    const rrBtn = document.getElementById('draw-apply-rr-btn');
    if (rrBtn) {
      rrBtn.style.display = (FEATURE_FLAGS.SHOW_TRADING && isRR) ? 'inline-flex' : 'none';
    }
    const copyRrBtn = document.getElementById('draw-copy-rr-btn');
    if (copyRrBtn) {
      copyRrBtn.style.display = isRR ? 'inline-flex' : 'none';
    }
    const metricEl = document.getElementById('draw-style-metric');
    if (metricEl) {
      const asset = DataLayer.findAsset(AppState.term.symbol);
      const dm = computeDrawingMetrics(d, asset ? asset.decimals : 2);
      if (dm && dm.text) {
        metricEl.textContent = dm.text;
        metricEl.style.display = 'inline-flex';
      } else {
        metricEl.style.display = 'none';
      }
    }
    const drawAlertBtn = document.getElementById('draw-alert-btn');
    if (drawAlertBtn) {
      const alertable = ['trendline', 'ray', 'extendline', 'infoline', 'trendangle', 'hline', 'hray', 'crossline', 'rect', 'circle', 'pricerange', 'regchannel'].includes(d.type);
      drawAlertBtn.style.display = alertable ? 'inline-flex' : 'none';
    }
  },

  isDrawingVisibleInTF(d) {
    return isDrawingVisibleForTimeframe(d, AppState.term.interval || '15m');
  },

  getToolDefaultStyle(toolType) {
    const map = AppState.prefs?.toolDefaults || {};
    return map[toolType] || map._global || null;
  },

  applyToolDefaultsToDrawing(d) {
    if (!d || !d.type) return d;
    const def = this.getToolDefaultStyle(d.type);
    if (!def) return d;
    if (def.color) d.color = def.color;
    if (Number.isFinite(Number(def.width))) d.width = Number(def.width);
    if (Number.isFinite(Number(def.opacity))) d.opacity = Number(def.opacity);
    if (Number.isFinite(Number(def.fillOpacity))) d.fillOpacity = Number(def.fillOpacity);
    if (def.lineStyle) {
      d.lineStyle = def.lineStyle;
      d.dashed = def.lineStyle !== 'solid';
    }
    if (def.extendLeft !== undefined) d.extendLeft = Boolean(def.extendLeft);
    if (def.extendRight !== undefined) d.extendRight = Boolean(def.extendRight);
    if (def.showMidline !== undefined) d.showMidline = Boolean(def.showMidline);
    if (def.showStats !== undefined) d.showStats = Boolean(def.showStats);
    if (def.fibReverse !== undefined) d.fibReverse = Boolean(def.fibReverse);
    if (Array.isArray(def.fibLevels) && def.fibLevels.length >= 2) d.fibLevels = [...def.fibLevels];
    if (def.textColor) d.textColor = def.textColor;
    if (Number.isFinite(Number(def.fontSize))) d.fontSize = Number(def.fontSize);
    if (def.textAlign) d.textAlign = def.textAlign;
    if (def.textBold !== undefined) d.textBold = Boolean(def.textBold);
    if (def.textItalic !== undefined) d.textItalic = Boolean(def.textItalic);
    if (def.tfVisibility) d.tfVisibility = def.tfVisibility;
    if (Array.isArray(def.customTFs)) d.customTFs = [...def.customTFs];
    return d;
  },

  switchDrawingSettingsTab(tabKey = 'style') {
    document.querySelectorAll('#drawing-settings-modal .ds-tab').forEach(btn => {
      const act = btn.getAttribute('data-ds-tab') === tabKey;
      btn.classList.toggle('active', act);
      btn.setAttribute('aria-selected', act ? 'true' : 'false');
    });
    document.querySelectorAll('#drawing-settings-modal .ds-pane').forEach(p => {
      p.classList.toggle('active', p.getAttribute('data-ds-pane') === tabKey);
    });
  },

  updateDrawingSettingsRRPreview() {
    const out = document.getElementById('ds-rr-preview');
    if (!out) return;
    const p1 = parseFloat(document.getElementById('ds-p1-price')?.value);
    const p2 = parseFloat(document.getElementById('ds-p2-price')?.value);
    const tp = parseFloat(document.getElementById('ds-tp-price')?.value);
    if (Number.isFinite(p1) && Number.isFinite(p2) && Number.isFinite(tp) && Math.abs(p1 - p2) > 0) {
      const rr = Math.abs(tp - p1) / Math.abs(p1 - p2);
      out.textContent = `R:R 1 : ${rr.toFixed(2)}`;
    } else {
      out.textContent = '';
    }
  },

  readDrawingSettingsFormValues() {
    const lineStyle = document.getElementById('ds-line-style')?.value || 'solid';
    const fibRaw = String(document.getElementById('ds-fib-levels')?.value || '');
    const parsedFib = fibRaw.split(',').map(s => parseFloat(s.trim())).filter(n => Number.isFinite(n));
    const customTFs = Array.from(document.querySelectorAll('#ds-custom-tf-grid input[data-ds-tf]:checked'))
      .map(el => el.getAttribute('data-ds-tf'));
    return {
      color: document.getElementById('ds-color')?.value || '#8b5cf6',
      width: Math.max(0.5, Math.min(20, Number(document.getElementById('ds-width')?.value) || 2)),
      lineStyle,
      dashed: lineStyle !== 'solid',
      opacity: Math.max(0.1, Math.min(1, Number(document.getElementById('ds-opacity')?.value) || 1)),
      fillOpacity: Math.max(0, Math.min(0.65, Number(document.getElementById('ds-fill-opacity')?.value ?? 0.18))),
      extendLeft: Boolean(document.getElementById('ds-extend-left')?.checked),
      extendRight: Boolean(document.getElementById('ds-extend-right')?.checked),
      showMidline: Boolean(document.getElementById('ds-show-midline')?.checked),
      showStats: document.getElementById('ds-show-stats')?.checked !== false,
      locked: Boolean(document.getElementById('ds-locked')?.checked),
      fibReverse: Boolean(document.getElementById('ds-fib-reverse')?.checked),
      fibLevels: parsedFib.length >= 2 ? parsedFib.slice(0, 14) : null,
      label: String(document.getElementById('ds-label')?.value || '').trim().slice(0, 80),
      textColor: document.getElementById('ds-text-color')?.value || '#f1f5f9',
      fontSize: Math.max(9, Math.min(28, Number(document.getElementById('ds-font-size')?.value) || 11)),
      textAlign: document.getElementById('ds-text-align')?.value || 'center',
      textBold: document.getElementById('ds-text-bold')?.checked !== false,
      textItalic: Boolean(document.getElementById('ds-text-italic')?.checked),
      tfVisibility: document.getElementById('ds-tf-vis')?.value || 'all',
      customTFs: customTFs.length ? customTFs : ['1m', '5m', '15m', '30m', '1h', '4h', '1d', '1w']
    };
  },

  previewDrawingSettingsFromModal() {
    if (this._dsMode === 'defaults') return;
    const d = this.getSelectedDrawing();
    if (!d) return;
    const vals = this.readDrawingSettingsFormValues();
    Object.assign(d, {
      color: vals.color,
      width: vals.width,
      lineStyle: vals.lineStyle,
      dashed: vals.dashed,
      opacity: vals.opacity,
      fillOpacity: vals.fillOpacity,
      extendLeft: vals.extendLeft,
      extendRight: vals.extendRight,
      showMidline: vals.showMidline,
      showStats: vals.showStats,
      fibReverse: vals.fibReverse,
      label: vals.label,
      textColor: vals.textColor,
      fontSize: vals.fontSize,
      textAlign: vals.textAlign,
      textBold: vals.textBold,
      textItalic: vals.textItalic,
      tfVisibility: vals.tfVisibility,
      customTFs: vals.customTFs
    });
    if (vals.fibLevels && (d.type === 'fib' || d.type === 'fibext' || d.type === 'fibchannel')) {
      d.fibLevels = vals.fibLevels;
    }
    const p1Price = parseFloat(document.getElementById('ds-p1-price')?.value);
    const p2Price = parseFloat(document.getElementById('ds-p2-price')?.value);
    const p3Price = parseFloat(document.getElementById('ds-p3-price')?.value);
    const tpPrice = parseFloat(document.getElementById('ds-tp-price')?.value);
    if (d.p1 && Number.isFinite(p1Price) && p1Price > 0) d.p1.price = p1Price;
    if (d.p2 && Number.isFinite(p2Price) && p2Price > 0) d.p2.price = p2Price;
    if (d.p3 && Number.isFinite(p3Price) && p3Price > 0) d.p3.price = p3Price;
    if ((d.type === 'long' || d.type === 'short') && Number.isFinite(tpPrice) && tpPrice > 0) d.tpPrice = tpPrice;
    this.updateDrawingSettingsRRPreview();
    this.renderDrawings();
  },

  cancelDrawingSettingsModal() {
    if (this._dsSnapshot && this._dsMode !== 'defaults') {
      const list = this.getActiveDrawings();
      const idx = list.findIndex(x => x.id === this._dsSnapshot.id);
      if (idx !== -1) {
        list[idx] = JSON.parse(JSON.stringify(this._dsSnapshot));
        this.renderDrawings();
        this.updateStyleBar();
      }
    }
    this._dsSnapshot = null;
    this._dsMode = 'drawing';
    this._dsToolType = null;
    AppActions.closeModal?.('drawing-settings-modal');
  },

  openDrawingSettingsModal(drawId = null, toolTypeOverride = null) {
    const id = toolTypeOverride ? null : (drawId || AppState.term.selectedDrawingId);
    const d = id ? this.getActiveDrawings().find(x => x.id === id) : null;
    const isDefaultsMode = Boolean(toolTypeOverride) || !d;
    const toolType = toolTypeOverride || d?.type || (AppState.term.activeTool && AppState.term.activeTool !== 'cursor' ? AppState.term.activeTool : 'trendline');
    const src = d || this.getToolDefaultStyle(toolType) || { color: '#8b5cf6', width: 2, opacity: 1, fillOpacity: 0.18, lineStyle: 'solid', tfVisibility: 'all' };

    this._dsMode = isDefaultsMode ? 'defaults' : 'drawing';
    this._dsToolType = toolType;
    this._dsSnapshot = d ? JSON.parse(JSON.stringify(d)) : null;
    if (d) AppState.term.selectedDrawingId = d.id;

    const toolLabels = {
      trendline: 'Trend Çizgisi', ray: 'Işın', extendline: 'Uzatılmış Çizgi', infoline: 'Bilgi Çizgisi',
      trendangle: 'Trend Açısı', hline: 'Yatay Çizgi', hray: 'Yatay Işın', vline: 'Dikey Çizgi',
      crossline: 'Artı Çizgi', rect: 'Dikdörtgen', circle: 'Daire / Elips', triangle: 'Üçgen',
      fib: 'Fibonacci Düzeltmesi', fibext: 'Fibonacci Uzantısı', fibchannel: 'Fib Kanalı',
      long: 'Alış (Long) Pozisyonu', short: 'Satış (Short) Pozisyonu', regchannel: 'Paralel Kanal',
      pitchfork: 'Pitchfork', pricerange: 'Fiyat Aralığı', daterange: 'Tarih Aralığı',
      text: 'Metin', callout: 'Konuşma Balonu', pricelabel: 'Fiyat Etiketi', brush: 'Fırça', path: 'Yol'
    };
    const titleEl = document.getElementById('drawing-settings-title');
    if (titleEl) titleEl.textContent = `${toolLabels[toolType] || toolType} Ayarları`;
    const modeTag = document.getElementById('ds-mode-tag');
    if (modeTag) modeTag.textContent = isDefaultsMode ? '· Varsayılan Stil' : '· Seçili Çizim';

    const coordsNote = document.getElementById('ds-coords-disabled-note');
    const coordsFields = document.getElementById('ds-coords-fields');
    if (coordsNote) coordsNote.style.display = isDefaultsMode ? 'block' : 'none';
    if (coordsFields) coordsFields.style.display = isDefaultsMode ? 'none' : 'block';

    const asset = DataLayer.findAsset(AppState.term.symbol);
    const dec = asset ? asset.decimals : 2;
    if (d) {
      const p1Inp = document.getElementById('ds-p1-price');
      const p2Row = document.getElementById('ds-p2-row');
      const p2Wrap = document.getElementById('ds-p2-wrap');
      const p2Inp = document.getElementById('ds-p2-price');
      const p1Log = document.getElementById('ds-p1-logical');
      const p2LogWrap = document.getElementById('ds-p2-log-wrap');
      const p2Log = document.getElementById('ds-p2-logical');
      const p3Row = document.getElementById('ds-p3-row');
      const p3Inp = document.getElementById('ds-p3-price');
      const p3Log = document.getElementById('ds-p3-logical');
      const tpWrap = document.getElementById('ds-tp-wrap');
      const tpInp = document.getElementById('ds-tp-price');
      if (p1Inp) p1Inp.value = d.p1 ? Number(d.p1.price.toFixed(dec)) : '';
      if (p1Log) p1Log.value = d.p1 && Number.isFinite(d.p1.logical) ? String(Math.round(d.p1.logical)) : '0';
      if (p2Row) p2Row.style.display = d.p2 ? '' : 'none';
      if (p2Wrap && p2Inp) {
        p2Wrap.style.display = d.p2 ? '' : 'none';
        p2Inp.value = d.p2 ? Number(d.p2.price.toFixed(dec)) : '';
      }
      if (p2LogWrap && p2Log) {
        p2LogWrap.style.display = d.p2 ? '' : 'none';
        p2Log.value = d.p2 && Number.isFinite(d.p2.logical) ? String(Math.round(d.p2.logical)) : '';
      }
      if (p3Row && p3Inp && p3Log) {
        p3Row.style.display = d.p3 ? '' : 'none';
        p3Inp.value = d.p3 ? Number(d.p3.price.toFixed(dec)) : '';
        p3Log.value = d.p3 && Number.isFinite(d.p3.logical) ? String(Math.round(d.p3.logical)) : '';
      }
      if (tpWrap && tpInp) {
        const hasTp = (d.type === 'long' || d.type === 'short') && d.tpPrice !== undefined;
        tpWrap.style.display = hasTp ? '' : 'none';
        tpInp.value = hasTp ? Number(d.tpPrice.toFixed(dec)) : '';
      }
    }

    const colVal = src.color || '#8b5cf6';
    const colEl = document.getElementById('ds-color');
    const colHex = document.getElementById('ds-color-hex');
    if (colEl) colEl.value = colVal;
    if (colHex) colHex.value = colVal;
    const widEl = document.getElementById('ds-width');
    if (widEl) widEl.value = String(src.width || 2);
    const lsVal = src.lineStyle || (src.dashed ? 'dashed' : 'solid');
    const lsEl = document.getElementById('ds-line-style');
    if (lsEl) lsEl.value = lsVal;
    const dshEl = document.getElementById('ds-dashed');
    if (dshEl) dshEl.checked = lsVal !== 'solid';
    const opVal = src.opacity !== undefined ? Number(src.opacity) : 1;
    const opEl = document.getElementById('ds-opacity');
    if (opEl) opEl.value = String(opVal);
    const opLbl = document.getElementById('ds-opacity-val');
    if (opLbl) opLbl.textContent = `%${Math.round(opVal * 100)}`;
    const fopVal = src.fillOpacity !== undefined ? Number(src.fillOpacity) : 0.18;
    const fopEl = document.getElementById('ds-fill-opacity');
    if (fopEl) fopEl.value = String(fopVal);
    const fopLbl = document.getElementById('ds-fill-op-val');
    if (fopLbl) fopLbl.textContent = `%${Math.round(fopVal * 100)}`;

    const setChk = (elId, v) => { const e = document.getElementById(elId); if (e) e.checked = Boolean(v); };
    setChk('ds-extend-left', src.extendLeft);
    setChk('ds-extend-right', src.extendRight);
    setChk('ds-show-midline', src.showMidline);
    setChk('ds-show-stats', src.showStats !== false);
    setChk('ds-locked', src.locked);
    setChk('ds-fib-reverse', src.fibReverse);

    const lblEl = document.getElementById('ds-label');
    if (lblEl) lblEl.value = src.label || '';
    const tcEl = document.getElementById('ds-text-color');
    if (tcEl) tcEl.value = src.textColor || '#f1f5f9';
    const fsEl = document.getElementById('ds-font-size');
    if (fsEl) fsEl.value = String(src.fontSize || 11);
    const taEl = document.getElementById('ds-text-align');
    if (taEl) taEl.value = src.textAlign || 'center';
    setChk('ds-text-bold', src.textBold !== false);
    setChk('ds-text-italic', src.textItalic);

    const tfEl = document.getElementById('ds-tf-vis');
    const tfVisVal = src.tfVisibility || 'all';
    if (tfEl) tfEl.value = tfVisVal;
    const tfGrid = document.getElementById('ds-custom-tf-grid');
    if (tfGrid) {
      tfGrid.style.display = tfVisVal === 'custom' ? 'grid' : 'none';
      const allowed = Array.isArray(src.customTFs) && src.customTFs.length ? src.customTFs : ['1m', '5m', '15m', '30m', '1h', '4h', '1d', '1w'];
      tfGrid.querySelectorAll('input[data-ds-tf]').forEach(inp => {
        inp.checked = allowed.includes(inp.getAttribute('data-ds-tf'));
      });
    }

    const isFib = toolType === 'fib' || toolType === 'fibext' || toolType === 'fibchannel';
    const fibWrap = document.getElementById('ds-fib-wrap');
    const fibRevWrap = document.getElementById('ds-fib-rev-wrap');
    const fibInp = document.getElementById('ds-fib-levels');
    if (fibRevWrap) fibRevWrap.style.display = isFib ? 'inline-flex' : 'none';
    if (fibWrap && fibInp) {
      fibWrap.style.display = isFib ? '' : 'none';
      if (isFib) {
        const def = toolType === 'fibext' ? [0, 0.618, 1, 1.272, 1.618, 2.618]
          : toolType === 'fibchannel' ? [0, 0.382, 0.5, 0.618, 1, 1.618]
          : [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1];
        fibInp.value = (Array.isArray(src.fibLevels) && src.fibLevels.length ? src.fibLevels : def).join(', ');
      }
    }

    this.switchDrawingSettingsTab('style');
    this.updateDrawingSettingsRRPreview();
    this.renderDrawingTemplateSelect();
    AppActions.openModal?.('drawing-settings-modal');
  },

  saveToolDefaultFromModal() {
    const toolType = this._dsToolType || AppState.term.activeTool || 'trendline';
    if (!AppState.prefs.toolDefaults) AppState.prefs.toolDefaults = {};
    const vals = this.readDrawingSettingsFormValues();
    AppState.prefs.toolDefaults[toolType] = { ...vals };
    savePrefs();
    showToast(`"${toolType}" aracı için varsayılan stil kaydedildi.`, 'success');
  },

  deleteSelectedDrawingTemplate() {
    const sel = document.getElementById('ds-tpl-select');
    const name = sel?.value;
    if (!name || !AppState.prefs?.drawingTemplates?.[name]) {
      showToast('Silmek için bir şablon seçin.', 'info');
      return;
    }
    delete AppState.prefs.drawingTemplates[name];
    savePrefs();
    this.renderDrawingTemplateSelect();
    showToast(`"${name}" çizim şablonu silindi.`, 'info');
  },

  renderDrawingTemplateSelect() {
    const sel = document.getElementById('ds-tpl-select');
    if (!sel) return;
    const tpls = AppState.prefs?.drawingTemplates || {};
    const names = Object.keys(tpls);
    sel.innerHTML = `<option value="">${names.length ? 'Şablon seçin...' : 'Henüz kayıtlı şablon yok'}</option>` +
      names.map(n => `<option value="${escapeHtml(n)}">${escapeHtml(n)}</option>`).join('');
  },

  saveCurrentDrawingTemplate() {
    const name = String(document.getElementById('ds-tpl-name')?.value || '').trim().slice(0, 28);
    if (!name) {
      showToast('Lütfen şablon için bir ad girin.', 'error');
      return;
    }
    if (!AppState.prefs.drawingTemplates) AppState.prefs.drawingTemplates = {};
    AppState.prefs.drawingTemplates[name] = this.readDrawingSettingsFormValues();
    savePrefs();
    this.renderDrawingTemplateSelect();
    const sel = document.getElementById('ds-tpl-select');
    if (sel) sel.value = name;
    const nameInp = document.getElementById('ds-tpl-name');
    if (nameInp) nameInp.value = '';
    showToast(`"${name}" çizim şablonu kaydedildi.`, 'success');
  },

  applyDrawingTemplateToModal() {
    const name = document.getElementById('ds-tpl-select')?.value;
    const tpl = name ? AppState.prefs?.drawingTemplates?.[name] : null;
    if (!tpl) {
      showToast('Uygulamak için bir şablon seçin.', 'info');
      return;
    }
    const setV = (id, v) => { const el = document.getElementById(id); if (el && v !== undefined && v !== null) el.value = String(v); };
    const setC = (id, v) => { const el = document.getElementById(id); if (el && v !== undefined) el.checked = Boolean(v); };
    setV('ds-color', tpl.color || '#8b5cf6');
    setV('ds-color-hex', tpl.color || '#8b5cf6');
    setV('ds-width', tpl.width || 2);
    setV('ds-line-style', tpl.lineStyle || (tpl.dashed ? 'dashed' : 'solid'));
    setC('ds-dashed', tpl.dashed);
    setV('ds-opacity', tpl.opacity ?? 1);
    const opLbl = document.getElementById('ds-opacity-val');
    if (opLbl) opLbl.textContent = `%${Math.round((tpl.opacity ?? 1) * 100)}`;
    setV('ds-fill-opacity', tpl.fillOpacity ?? 0.18);
    const fopLbl = document.getElementById('ds-fill-op-val');
    if (fopLbl) fopLbl.textContent = `%${Math.round((tpl.fillOpacity ?? 0.18) * 100)}`;
    setC('ds-extend-left', tpl.extendLeft);
    setC('ds-extend-right', tpl.extendRight);
    setC('ds-show-midline', tpl.showMidline);
    setC('ds-show-stats', tpl.showStats !== false);
    setC('ds-fib-reverse', tpl.fibReverse);
    setV('ds-text-color', tpl.textColor || '#f1f5f9');
    setV('ds-font-size', tpl.fontSize || 11);
    setV('ds-text-align', tpl.textAlign || 'center');
    setC('ds-text-bold', tpl.textBold !== false);
    setC('ds-text-italic', tpl.textItalic);
    setV('ds-tf-vis', tpl.tfVisibility || 'all');
    if (tpl.fibLevels && document.getElementById('ds-fib-levels')) {
      document.getElementById('ds-fib-levels').value = tpl.fibLevels.join(', ');
    }
    this.previewDrawingSettingsFromModal();
    showToast(`"${name}" şablonu uygulandı.`, 'info');
  },

  saveDrawingSettingsFromModal() {
    const vals = this.readDrawingSettingsFormValues();
    if (this._dsMode === 'defaults') {
      this.saveToolDefaultFromModal();
      this._dsSnapshot = null;
      this._dsMode = 'drawing';
      AppActions.closeModal?.('drawing-settings-modal');
      return;
    }
    const d = this.getSelectedDrawing();
    if (!d) {
      AppActions.closeModal?.('drawing-settings-modal');
      return;
    }
    if (this._dsSnapshot) {
      const list = this.getActiveDrawings();
      const idx = list.findIndex(x => x.id === this._dsSnapshot.id);
      if (idx !== -1) list[idx] = JSON.parse(JSON.stringify(this._dsSnapshot));
    }
    this.pushDrawHistory();
    const target = this.getSelectedDrawing();
    if (!target) return;
    const p1Price = parseFloat(document.getElementById('ds-p1-price')?.value);
    const p2Price = parseFloat(document.getElementById('ds-p2-price')?.value);
    const p3Price = parseFloat(document.getElementById('ds-p3-price')?.value);
    const p1Log = parseInt(document.getElementById('ds-p1-logical')?.value, 10);
    const p2Log = parseInt(document.getElementById('ds-p2-logical')?.value, 10);
    const p3Log = parseInt(document.getElementById('ds-p3-logical')?.value, 10);
    const tpPrice = parseFloat(document.getElementById('ds-tp-price')?.value);
    if (target.p1 && Number.isFinite(p1Price) && p1Price > 0) target.p1.price = p1Price;
    if (target.p1 && Number.isFinite(p1Log)) target.p1.logical = p1Log;
    if (target.p2 && Number.isFinite(p2Price) && p2Price > 0) target.p2.price = p2Price;
    if (target.p2 && Number.isFinite(p2Log)) target.p2.logical = p2Log;
    if (target.p3 && Number.isFinite(p3Price) && p3Price > 0) target.p3.price = p3Price;
    if (target.p3 && Number.isFinite(p3Log)) target.p3.logical = p3Log;
    if ((target.type === 'long' || target.type === 'short') && Number.isFinite(tpPrice) && tpPrice > 0) target.tpPrice = tpPrice;
    Object.assign(target, {
      color: vals.color,
      width: vals.width,
      lineStyle: vals.lineStyle,
      dashed: vals.dashed,
      opacity: vals.opacity,
      fillOpacity: vals.fillOpacity,
      extendLeft: vals.extendLeft,
      extendRight: vals.extendRight,
      showMidline: vals.showMidline,
      showStats: vals.showStats,
      locked: vals.locked,
      fibReverse: vals.fibReverse,
      label: vals.label,
      textColor: vals.textColor,
      fontSize: vals.fontSize,
      textAlign: vals.textAlign,
      textBold: vals.textBold,
      textItalic: vals.textItalic,
      tfVisibility: vals.tfVisibility,
      customTFs: vals.customTFs
    });
    if (vals.fibLevels && (target.type === 'fib' || target.type === 'fibext' || target.type === 'fibchannel')) {
      target.fibLevels = vals.fibLevels;
    }
    this._dsSnapshot = null;
    this._dsMode = 'drawing';
    this.saveDrawings();
    this.updateStyleBar();
    this.renderDrawings();
    this.renderObjectTree();
    AppActions.closeModal?.('drawing-settings-modal');
    showToast('Çizim ayarları güncellendi.', 'success');
  },

  copySelectedRRMetrics() {
    const d = this.getSelectedDrawing();
    if (!d) return;
    const asset = DataLayer.findAsset(AppState.term.symbol);
    const m = computeDrawingMetrics(d, asset ? asset.decimals : 2);
    if (!m.text) return;
    try { navigator.clipboard?.writeText(m.text).catch(() => {}); } catch {}
    showToast(`Panoya kopyalandı: ${m.text}`, 'success');
  },

  editSelectedDrawingLabel() {
    const d = this.getSelectedDrawing();
    if (!d || (d.type !== 'text' && d.type !== 'callout' && d.type !== 'pricelabel')) return;
    if (d.locked) {
      showToast('Bu çizim kilitli.', 'info');
      return;
    }
    AppState.term.editingDrawingId = d.id;
    AppState.term.pendingTextAnchor = null;
    const ttl = document.getElementById('note-modal-title');
    if (ttl) {
      ttl.textContent = d.type === 'callout' ? 'Konuşma Balonunu Düzenle'
        : d.type === 'pricelabel' ? 'Fiyat Etiketi Notunu Düzenle'
        : 'Grafik Notunu Düzenle';
    }
    document.getElementById('note-input').value = d.label || '';
    AppActions.openModal?.('note-modal');
    setTimeout(() => document.getElementById('note-input').focus(), 40);
  },

  cloneSelectedDrawing() {
    const d = this.getSelectedDrawing();
    if (!d) {
      showToast('Klonlamak için önce bir çizim seçin.', 'info');
      return;
    }
    const sym = AppState.term.symbol;
    this.pushDrawHistory();
    const copy = JSON.parse(JSON.stringify(d));
    copy.id = 'drw-' + Date.now() + '-' + Math.floor(Math.random() * 1000);
    copy.locked = false;
    const shiftP = (copy.p1?.price || 100) * 0.004;
    const shiftL = 3;
    if (copy.p1) { copy.p1.logical += shiftL; copy.p1.price += shiftP; }
    if (copy.p2) { copy.p2.logical += shiftL; copy.p2.price += shiftP; }
    if (copy.tpPrice !== undefined) copy.tpPrice += shiftP;
    if (Array.isArray(copy.points)) {
      copy.points = copy.points.map(pt => ({ logical: pt.logical + shiftL, price: pt.price + shiftP }));
    }
    AppState.term.drawingsBySymbol[sym].push(copy);
    AppState.term.selectedDrawingId = copy.id;
    this.saveDrawings();
    this.updateStyleBar();
    this.renderDrawings();
    this.renderObjectTree();
    showToast('Çizim klonlandı.', 'success');
  },

  applyDrawingStylePreset(presetIdx) {
    const d = this.getSelectedDrawing();
    if (!d) return;
    const presets = [
      { color: '#2962ff', width: 1.5, dashed: false },
      { color: '#f59e0b', width: 3, dashed: false },
      { color: '#a855f7', width: 2, dashed: true }
    ];
    const p = presets[presetIdx];
    if (!p) return;
    this.pushDrawHistory();
    d.color = p.color;
    d.width = p.width;
    d.dashed = p.dashed;
    this.saveDrawings();
    this.updateStyleBar();
    this.renderDrawings();
    this.renderObjectTree();
  },

  applySelectedRRToPaper() {
    const d = this.getSelectedDrawing();
    if (!d || (d.type !== 'long' && d.type !== 'short')) return;
    const asset = DataLayer.findAsset(AppState.term.symbol);
    const dec = asset ? asset.decimals : 2;
    document.getElementById('order-type-sel').value = 'limit';
    document.getElementById('ord-entry').value = Number(d.p1.price.toFixed(dec));
    document.getElementById('ord-sl').value = Number(d.p2.price.toFixed(dec));
    document.getElementById('ord-tp').value = Number((d.tpPrice || d.p1.price).toFixed(dec));

    // Sağ Trade biletine de aktar
    AppState.term.rightTicket.side = d.type === 'short' ? 'sell' : 'buy';
    AppState.term.rightTicket.type = 'limit';
    const rtPx = document.getElementById('rt-price');
    const rtSl = document.getElementById('rt-sl');
    const rtTp = document.getElementById('rt-tp');
    if (rtPx) rtPx.value = Number(d.p1.price.toFixed(dec));
    if (rtSl) rtSl.value = Number(d.p2.price.toFixed(dec));
    if (rtTp) rtTp.value = Number((d.tpPrice || d.p1.price).toFixed(dec));
    PaperBroker.updateRightTicketUI();

    const drw = document.getElementById('bottom-drawer');
    if (drw.classList.contains('collapsed')) {
      drw.classList.remove('collapsed');
      document.getElementById('drawer-toggle-btn').textContent = '▼ Gizle';
    }
    document.querySelectorAll('[data-drw-tab]').forEach(t => t.classList.toggle('active', t.getAttribute('data-drw-tab') === 'trade'));
    ['trade', 'journal', 'stats', 'alerts', 'backtest', 'levels', 'notes'].forEach(k => {
      const el = document.getElementById('drw-pane-' + k);
      if (el) el.style.display = k === 'trade' ? 'grid' : 'none';
    });
    requestAnimationFrame(() => this.resizeAll());
    showToast(`${d.type.toUpperCase()} R:R seviyeleri emir biletine aktarıldı.`, 'success');
  },

  handleSvgClick(e) {
    if (AppState.term.replay.picking) return;
    const tool = AppState.term.activeTool;
    if (tool === 'cursor' || tool === 'brush' || tool === 'highlighter') return;
    const svg = document.getElementById('drawing-svg');
    const rect = svg.getBoundingClientRect();
    const pt = this.pixelToLogicalPoint(e.clientX - rect.left, e.clientY - rect.top);
    if (!pt) return;

    const sym = AppState.term.symbol;
    if (!AppState.term.drawingsBySymbol[sym]) AppState.term.drawingsBySymbol[sym] = [];
    const id = 'drw-' + Date.now() + '-' + Math.floor(Math.random() * 1000);
    const lockedDefault = Boolean(AppState.prefs.lockedAll);

    if (tool === 'hline' || tool === 'hray' || tool === 'vline' || tool === 'crossline' || tool === 'anchorvwap' || tool === 'pricelabel') {
      this.pushDrawHistory();
      AppState.term.drawingsBySymbol[sym].push(this.applyToolDefaultsToDrawing({
        id,
        type: tool,
        p1: pt,
        color: tool === 'vline' ? '#f59e0b' : tool === 'anchorvwap' ? '#38bdf8' : tool === 'pricelabel' ? '#10b981' : '#8b5cf6',
        width: tool === 'anchorvwap' ? 2 : 1.5,
        dashed: tool === 'hline' || tool === 'vline' || tool === 'crossline',
        locked: lockedDefault
      }));
      this.saveDrawings();
      AppState.term.selectedDrawingId = id;
      this.updateStyleBar();
      this.renderObjectTree();
      if (AppState.prefs.staysInDrawing) {
        this.updateDrawingStatusBar();
        this.renderDrawings();
      } else {
        this.setDrawingTool('cursor');
      }
      return;
    }

    if (tool === 'path') {
      if (!Array.isArray(AppState.term.pendingPoints)) AppState.term.pendingPoints = [];
      AppState.term.pendingPoints.push(pt);
      this.updateDrawingStatusBar();
      this.renderDrawings();
      return;
    }

    const multiReq = { pitchfork: 3, fibext: 3, elliott: 5, xabcd: 5, headshoulders: 5 };
    if (multiReq[tool]) {
      const reqCount = multiReq[tool];
      if (!Array.isArray(AppState.term.pendingPoints)) AppState.term.pendingPoints = [];
      AppState.term.pendingPoints.push(pt);
      if (AppState.term.pendingPoints.length < reqCount) {
        this.updateDrawingStatusBar();
        this.renderDrawings();
        return;
      }
      this.pushDrawHistory();
      const pts = [...AppState.term.pendingPoints];
      AppState.term.drawingsBySymbol[sym].push({
        id,
        type: tool,
        p1: pts[0],
        points: pts,
        color: tool === 'elliott' ? '#eab308' : tool === 'fibext' || tool === 'xabcd' ? '#a855f7' : tool === 'headshoulders' ? '#f59e0b' : '#2962ff',
        width: 2,
        dashed: false,
        locked: lockedDefault
      });
      AppState.term.pendingPoints = [];
      AppState.term.previewPoint = null;
      this.saveDrawings();
      AppState.term.selectedDrawingId = id;
      this.updateStyleBar();
      this.renderObjectTree();
      if (AppState.prefs.staysInDrawing) {
        this.updateDrawingStatusBar();
        this.renderDrawings();
      } else {
        this.setDrawingTool('cursor');
      }
      return;
    }

    if (tool === 'text' || tool === 'callout') {
      AppState.term.pendingTextAnchor = pt;
      AppState.term.pendingTextType = tool;
      AppState.term.editingDrawingId = null;
      const ttl = document.getElementById('note-modal-title');
      if (ttl) ttl.textContent = tool === 'callout' ? 'Konuşma Balonu Ekle' : 'Grafik Notu Ekle';
      document.getElementById('note-input').value = '';
      AppActions.openModal?.('note-modal');
      setTimeout(() => document.getElementById('note-input').focus(), 50);
      return;
    }

    if (!AppState.term.pendingPoint) {
      AppState.term.pendingPoint = pt;
      this.updateDrawingStatusBar();
    } else {
      this.pushDrawHistory();
      const p1 = AppState.term.pendingPoint;
      const angleTools = ['trendline', 'ray', 'extendline', 'infoline', 'trendangle', 'arrow', 'channel', 'fibchannel'];
      const finalP2 = (e.shiftKey && angleTools.includes(tool)) ? this.snapLogicalWithShift(p1, pt, true) : pt;
      const drawObj = {
        id,
        type: tool,
        p1,
        p2: finalP2,
        color: tool === 'gannbox' || tool === 'fibchannel' ? '#8b5cf6' : tool === 'barspattern' ? '#38bdf8' : '#2962ff',
        width: 2,
        dashed: false,
        locked: lockedDefault
      };
      if (tool === 'long') {
        const slDist = Math.abs(p1.price - finalP2.price) || p1.price * 0.012;
        drawObj.p2 = { logical: Math.max(p1.logical + 6, finalP2.logical), price: p1.price - slDist };
        drawObj.tpPrice = p1.price + slDist * 2;
      } else if (tool === 'short') {
        const slDist = Math.abs(p1.price - finalP2.price) || p1.price * 0.012;
        drawObj.p2 = { logical: Math.max(p1.logical + 6, finalP2.logical), price: p1.price + slDist };
        drawObj.tpPrice = Math.max(0.0001, p1.price - slDist * 2);
      } else if (tool === 'channel' || tool === 'fibchannel') {
        drawObj.offsetPrice = (Math.abs(p1.price - finalP2.price) * 0.45) || (p1.price * 0.012);
      } else if (tool === 'extendline') {
        drawObj.extendLeft = true;
        drawObj.extendRight = true;
      } else if (tool === 'barspattern') {
        const bars = AppState.term.bars;
        const iA = Math.max(0, Math.min(bars.length - 1, Math.round(Math.min(p1.logical, finalP2.logical))));
        const iB = Math.max(iA + 1, Math.min(bars.length - 1, Math.round(Math.max(p1.logical, finalP2.logical))));
        const baseClose = bars[iA]?.close || p1.price || 1;
        drawObj.patternSample = [];
        for (let k = iA; k <= iB; k++) {
          const b = bars[k];
          if (!b) continue;
          drawObj.patternSample.push({
            dl: k - iA,
            dc: (b.close - baseClose) / baseClose,
            dh: (b.high - baseClose) / baseClose,
            dlo: (b.low - baseClose) / baseClose
          });
        }
      }
      AppState.term.drawingsBySymbol[sym].push(this.applyToolDefaultsToDrawing(drawObj));
      this.saveDrawings();
      AppState.term.selectedDrawingId = id;
      this.updateStyleBar();
      this.renderObjectTree();
      if (AppState.prefs.staysInDrawing) {
        AppState.term.pendingPoint = null;
        AppState.term.previewPoint = null;
        this.updateDrawingStatusBar();
        this.renderDrawings();
      } else {
        this.setDrawingTool('cursor');
      }
    }
  },

  handleSvgMove(e) {
    const svg = document.getElementById('drawing-svg');
    const rect = svg.getBoundingClientRect();
    if (this.isBrushing && this._activeBrush) {
      const pt = this.pixelToLogicalPoint(e.clientX - rect.left, e.clientY - rect.top);
      if (!pt) return;
      const pts = this._activeBrush.points;
      const last = pts[pts.length - 1];
      if (!last || Math.abs(pt.logical - last.logical) >= 0.25 || Math.abs(pt.price - last.price) > (last.price * 0.0005)) {
        pts.push(pt);
        this.renderDrawings();
      }
      return;
    }
    const hasPendingMulti = Array.isArray(AppState.term.pendingPoints) && AppState.term.pendingPoints.length > 0;
    if (!AppState.term.pendingPoint && !hasPendingMulti) return;
    let rawPt = this.pixelToLogicalPoint(e.clientX - rect.left, e.clientY - rect.top);
    const angleTools = ['trendline', 'ray', 'extendline', 'infoline', 'trendangle', 'arrow', 'channel', 'fibchannel'];
    if (rawPt && e.shiftKey && AppState.term.pendingPoint && angleTools.includes(AppState.term.activeTool)) {
      rawPt = this.snapLogicalWithShift(AppState.term.pendingPoint, rawPt, true);
    }
    AppState.term.previewPoint = rawPt;
    this.renderDrawings();
  },

  handleSvgMouseDown(e) {
    if (AppState.term.replay.picking) return;
    if (AppState.term.activeTool === 'brush' || AppState.term.activeTool === 'highlighter') {
      e.stopPropagation();
      e.preventDefault();
      const svg = document.getElementById('drawing-svg');
      const rect = svg.getBoundingClientRect();
      const pt = this.pixelToLogicalPoint(e.clientX - rect.left, e.clientY - rect.top);
      if (!pt) return;
      const isHi = AppState.term.activeTool === 'highlighter';
      const sym = AppState.term.symbol;
      if (!AppState.term.drawingsBySymbol[sym]) AppState.term.drawingsBySymbol[sym] = [];
      this.pushDrawHistory();
      const id = 'drw-' + Date.now() + '-' + Math.floor(Math.random() * 1000);
      const brushObj = {
        id,
        type: AppState.term.activeTool,
        p1: pt,
        points: [pt],
        color: isHi ? '#f59e0b' : '#2962ff',
        width: isHi ? 12 : 2.2,
        opacity: isHi ? 0.36 : 1,
        dashed: false,
        locked: Boolean(AppState.prefs.lockedAll)
      };
      AppState.term.drawingsBySymbol[sym].push(brushObj);
      this.isBrushing = true;
      this._activeBrush = brushObj;
      this.renderDrawings();

      const finishBrush = () => {
        window.removeEventListener('mouseup', finishBrush);
        this.isBrushing = false;
        this._activeBrush = null;
        AppState.term.selectedDrawingId = id;
        this.saveDrawings();
        this.updateStyleBar();
        this.renderDrawings();
        this.renderObjectTree();
        if (!AppState.prefs.staysInDrawing) {
          this.setDrawingTool('cursor');
        }
      };
      window.addEventListener('mouseup', finishBrush);
      return;
    }

    if (AppState.term.activeTool !== 'cursor') return;
    const handleEl = e.target.closest('[data-handle]');
    const shapeEl = e.target.closest('[data-draw-id]');
    if (!handleEl && !shapeEl) return;

    e.stopPropagation();
    e.preventDefault();
    const drawId = (handleEl || shapeEl).getAttribute('data-draw-id');
    const d = this.getActiveDrawings().find(x => x.id === drawId);
    if (!d) return;

    AppState.term.selectedDrawingId = drawId;
    this.updateStyleBar();
    this.renderDrawings();
    this.renderObjectTree();

    if (d.locked) {
      showToast('Bu çizim kilitli.', 'info');
      return;
    }

    const svg = document.getElementById('drawing-svg');
    const rect = svg.getBoundingClientRect();
    const startPt = this.pixelToLogicalPoint(e.clientX - rect.left, e.clientY - rect.top);
    if (!startPt) return;

    const mode = handleEl ? handleEl.getAttribute('data-handle') : 'move';
    const orig = JSON.parse(JSON.stringify(d));
    let historySaved = false;

    const onMove = ev => {
      const curPt = this.pixelToLogicalPoint(ev.clientX - rect.left, ev.clientY - rect.top);
      if (!curPt) return;
      if (!historySaved) {
        this.pushDrawHistory();
        historySaved = true;
      }
      const dLog = curPt.logical - startPt.logical;
      const dPrice = curPt.price - startPt.price;

      if (mode === 'p1') {
        const angleTools = ['trendline', 'ray', 'extendline', 'infoline', 'trendangle', 'arrow', 'channel', 'fibchannel'];
        const usePt = (ev.shiftKey && d.p2 && angleTools.includes(d.type)) ? this.snapLogicalWithShift(d.p2, curPt, true) : curPt;
        d.p1 = usePt;
        if (Array.isArray(d.points) && d.points[0]) d.points[0] = usePt;
      } else if (mode === 'p2' && (d.p2 || (Array.isArray(d.points) && d.points[1]))) {
        const angleTools = ['trendline', 'ray', 'extendline', 'infoline', 'trendangle', 'arrow', 'channel', 'fibchannel'];
        const usePt = (ev.shiftKey && d.p1 && angleTools.includes(d.type)) ? this.snapLogicalWithShift(d.p1, curPt, true) : curPt;
        if (d.p2) d.p2 = usePt;
        if (Array.isArray(d.points) && d.points[1]) d.points[1] = usePt;
      } else if (/^p\d+$/.test(mode) && Array.isArray(d.points)) {
        const pIdx = Number(mode.slice(1)) - 1;
        if (d.points[pIdx]) d.points[pIdx] = curPt;
      } else if (mode === 'tp' && (d.type === 'long' || d.type === 'short')) {
        d.tpPrice = curPt.price;
      } else if (mode === 'ch' && (d.type === 'channel' || d.type === 'fibchannel')) {
        d.offsetPrice = curPt.price - orig.p1.price;
      } else if (mode === 'move') {
        d.p1 = { logical: orig.p1.logical + dLog, price: orig.p1.price + dPrice };
        if (orig.p2) {
          d.p2 = { logical: orig.p2.logical + dLog, price: orig.p2.price + dPrice };
        }
        if (orig.tpPrice !== undefined) {
          d.tpPrice = orig.tpPrice + dPrice;
        }
        if (Array.isArray(orig.points)) {
          d.points = orig.points.map(pt => ({ logical: pt.logical + dLog, price: pt.price + dPrice }));
        }
      }
      this.renderDrawings();
    };

    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      this.saveDrawings();
      this.renderDrawings();
      this.renderObjectTree();
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  },

  renderDrawings() {
    const svg = document.getElementById('drawing-svg');
    if (!svg) return;
    if (AppState.term.hideDrawings || !this.mainChart || !this.mainSeries) {
      svg.innerHTML = '';
      return;
    }
    const list = [...this.getActiveDrawings()];
    if (Array.isArray(AppState.term.pendingPoints) && AppState.term.pendingPoints.length > 0) {
      const pts = [...AppState.term.pendingPoints];
      if (AppState.term.previewPoint) pts.push(AppState.term.previewPoint);
      list.push({
        id: 'preview-multi',
        type: AppState.term.activeTool,
        p1: pts[0],
        points: pts,
        color: '#2962ff',
        width: 2,
        preview: true
      });
    } else if (AppState.term.pendingPoint && AppState.term.previewPoint) {
      const tool = AppState.term.activeTool;
      const prev = {
        id: 'preview',
        type: tool,
        p1: AppState.term.pendingPoint,
        p2: AppState.term.previewPoint,
        color: '#2962ff',
        width: 2,
        preview: true
      };
      if (tool === 'long') {
        const d = Math.abs(prev.p1.price - prev.p2.price) || prev.p1.price * 0.01;
        prev.p2 = { logical: Math.max(prev.p1.logical + 6, prev.p2.logical), price: prev.p1.price - d };
        prev.tpPrice = prev.p1.price + d * 2;
      } else if (tool === 'short') {
        const d = Math.abs(prev.p1.price - prev.p2.price) || prev.p1.price * 0.01;
        prev.p2 = { logical: Math.max(prev.p1.logical + 6, prev.p2.logical), price: prev.p1.price + d };
        prev.tpPrice = prev.p1.price - d * 2;
      } else if (tool === 'channel' || tool === 'fibchannel') {
        prev.offsetPrice = (Math.abs(prev.p1.price - prev.p2.price) * 0.45) || (prev.p1.price * 0.012);
      } else if (tool === 'extendline') {
        prev.extendLeft = true;
        prev.extendRight = true;
      }
      list.push(prev);
    }

    const w = svg.clientWidth || 800;
    const h = svg.clientHeight || 400;
    const asset = DataLayer.findAsset(AppState.term.symbol);
    const selId = AppState.term.selectedDrawingId;
    let out = '';

    list.forEach(d => {
      if (d.hidden || (!d.preview && !this.isDrawingVisibleInTF(d))) return;
      const col = d.color || '#8b5cf6';
      const sw = d.width || 2;
      const dashSeq = normalizeDrawingLineStyle(d);
      const dashAttr = dashSeq ? `stroke-dasharray="${dashSeq}"` : '';
      const isSel = !d.preview && d.id === selId;
      const pe = d.preview ? 'none' : 'all';
      const opVal = d.opacity !== undefined ? Number(d.opacity) : 1;
      const opStart = opVal < 1 ? `<g opacity="${opVal}">` : '';
      const opEnd = opVal < 1 ? '</g>' : '';
      const prevLen = out.length;
      const wrapOpacity = () => {
        if (opStart && out.length > prevLen) {
          out = out.slice(0, prevLen) + opStart + out.slice(prevLen) + opEnd;
        }
      };

      if (d.type === 'brush' || d.type === 'highlighter' || d.type === 'path') {
        const pxPts = (d.points || []).map(p => this.logicalToPixelPoint(p)).filter(Boolean);
        if (!pxPts.length) return;
        if (pxPts.length === 1) {
          out += `<circle cx="${pxPts[0].x}" cy="${pxPts[0].y}" r="${Math.max(2.5, sw / 2 + 1)}" fill="${col}" data-draw-id="${d.id}" pointer-events="${pe}" style="cursor:move;" />`;
          wrapOpacity();
          return;
        }
        const ptsAttr = pxPts.map(p => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
        out += `<polyline points="${ptsAttr}" fill="none" stroke="transparent" stroke-width="${Math.max(12, sw + 4)}" stroke-linecap="round" stroke-linejoin="round" data-draw-id="${d.id}" pointer-events="${pe}" style="cursor:move;" />`;
        out += `<polyline points="${ptsAttr}" fill="none" stroke="${col}" stroke-width="${sw}" ${dashAttr} stroke-linecap="round" stroke-linejoin="round" pointer-events="none" />`;
        if (d.type === 'path' && pxPts.length >= 2) {
          const pPrev = pxPts[pxPts.length - 2];
          const pEnd = pxPts[pxPts.length - 1];
          const ang = Math.atan2(pEnd.y - pPrev.y, pEnd.x - pPrev.x);
          const hl = 10 + sw;
          const ax1 = pEnd.x - hl * Math.cos(ang - Math.PI / 6);
          const ay1 = pEnd.y - hl * Math.sin(ang - Math.PI / 6);
          const ax2 = pEnd.x - hl * Math.cos(ang + Math.PI / 6);
          const ay2 = pEnd.y - hl * Math.sin(ang + Math.PI / 6);
          out += `<polygon points="${pEnd.x},${pEnd.y} ${ax1.toFixed(1)},${ay1.toFixed(1)} ${ax2.toFixed(1)},${ay2.toFixed(1)}" fill="${col}" pointer-events="none" />`;
          pxPts.forEach((p, idx) => {
            if (isSel || d.preview) {
              out += `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="4.8" fill="${col}" stroke="#fff" stroke-width="1.4" data-draw-id="${d.id}" data-handle="p${idx + 1}" pointer-events="${pe}" style="cursor:grab;" />`;
            }
          });
        } else if (isSel) {
          out += `<circle cx="${pxPts[0].x}" cy="${pxPts[0].y}" r="4.5" fill="${col}" stroke="#fff" stroke-width="1.5" pointer-events="none" />`;
          out += `<circle cx="${pxPts[pxPts.length - 1].x}" cy="${pxPts[pxPts.length - 1].y}" r="4.5" fill="${col}" stroke="#fff" stroke-width="1.5" pointer-events="none" />`;
        }
        wrapOpacity();
        return;
      }

      if (d.type === 'pitchfork' || d.type === 'fibext' || d.type === 'elliott' || d.type === 'xabcd' || d.type === 'headshoulders') {
        const rawPts = d.points || [];
        const pxPts = rawPts.map(pt => this.logicalToPixelPoint(pt)).filter(Boolean);
        if (!pxPts.length) return;
        if (d.type === 'elliott') {
          if (pxPts.length >= 2) {
            const ptsAttr = pxPts.map(p => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
            out += `<polyline points="${ptsAttr}" fill="none" stroke="transparent" stroke-width="12" data-draw-id="${d.id}" pointer-events="${pe}" style="cursor:move;" />`;
            out += `<polyline points="${ptsAttr}" fill="none" stroke="${col}" stroke-width="${sw}" ${dashAttr} pointer-events="none" />`;
          }
          pxPts.forEach((p, idx) => {
            out += `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${isSel ? 5.5 : 4}" fill="${col}" stroke="#fff" stroke-width="1.4" data-draw-id="${d.id}" data-handle="p${idx + 1}" pointer-events="${pe}" style="cursor:grab;" />`;
            out += `<rect x="${(p.x - 8).toFixed(1)}" y="${(p.y - 22).toFixed(1)}" width="16" height="15" rx="3" fill="#0f172a" fill-opacity="0.88" pointer-events="none" />`;
            out += `<text x="${p.x.toFixed(1)}" y="${(p.y - 11).toFixed(1)}" text-anchor="middle" fill="#ffffff" font-size="10" font-family="JetBrains Mono" font-weight="700" pointer-events="none">${idx + 1}</text>`;
          });
        } else if (d.type === 'xabcd') {
          const tags = ['X', 'A', 'B', 'C', 'D'];
          if (pxPts.length >= 3) {
            out += `<polygon points="${pxPts[0].x},${pxPts[0].y} ${pxPts[1].x},${pxPts[1].y} ${pxPts[2].x},${pxPts[2].y}" fill="${col}1f" data-draw-id="${d.id}" pointer-events="${pe}" style="cursor:move;" />`;
          }
          if (pxPts.length >= 5) {
            out += `<polygon points="${pxPts[2].x},${pxPts[2].y} ${pxPts[3].x},${pxPts[3].y} ${pxPts[4].x},${pxPts[4].y}" fill="${col}1f" data-draw-id="${d.id}" pointer-events="${pe}" style="cursor:move;" />`;
          }
          if (pxPts.length >= 2) {
            const ptsAttr = pxPts.map(p => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
            out += `<polyline points="${ptsAttr}" fill="none" stroke="transparent" stroke-width="12" data-draw-id="${d.id}" pointer-events="${pe}" style="cursor:move;" />`;
            out += `<polyline points="${ptsAttr}" fill="none" stroke="${col}" stroke-width="${sw}" ${dashAttr} pointer-events="none" />`;
          }
          if (pxPts.length >= 3) {
            const xa = Math.abs(rawPts[1].price - rawPts[0].price) || 1;
            const ab = Math.abs(rawPts[2].price - rawPts[1].price);
            const retAB = (ab / xa).toFixed(3);
            out += `<text x="${((pxPts[0].x + pxPts[2].x) / 2).toFixed(1)}" y="${((pxPts[0].y + pxPts[2].y) / 2 - 4).toFixed(1)}" text-anchor="middle" fill="${col}" font-size="9.5" font-family="JetBrains Mono" font-weight="700" pointer-events="none">${retAB}</text>`;
          }
          if (pxPts.length >= 5) {
            const bc = Math.abs(rawPts[3].price - rawPts[2].price) || 1;
            const cd = Math.abs(rawPts[4].price - rawPts[3].price);
            const extCD = (cd / bc).toFixed(3);
            out += `<text x="${((pxPts[2].x + pxPts[4].x) / 2).toFixed(1)}" y="${((pxPts[2].y + pxPts[4].y) / 2 - 4).toFixed(1)}" text-anchor="middle" fill="${col}" font-size="9.5" font-family="JetBrains Mono" font-weight="700" pointer-events="none">${extCD}</text>`;
          }
          pxPts.forEach((p, idx) => {
            out += `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${isSel ? 5.5 : 4}" fill="${col}" stroke="#fff" stroke-width="1.4" data-draw-id="${d.id}" data-handle="p${idx + 1}" pointer-events="${pe}" style="cursor:grab;" />`;
            out += `<rect x="${(p.x - 8).toFixed(1)}" y="${(p.y - 22).toFixed(1)}" width="16" height="15" rx="3" fill="${col}" pointer-events="none" />`;
            out += `<text x="${p.x.toFixed(1)}" y="${(p.y - 11).toFixed(1)}" text-anchor="middle" fill="#ffffff" font-size="10" font-family="JetBrains Mono" font-weight="700" pointer-events="none">${tags[idx] || idx}</text>`;
          });
        } else if (d.type === 'headshoulders') {
          const hsTags = ['SO', 'B1', 'BAŞ', 'B2', 'SO2'];
          if (pxPts.length >= 2) {
            const ptsAttr = pxPts.map(p => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
            out += `<polyline points="${ptsAttr}" fill="none" stroke="transparent" stroke-width="12" data-draw-id="${d.id}" pointer-events="${pe}" style="cursor:move;" />`;
            out += `<polyline points="${ptsAttr}" fill="none" stroke="${col}" stroke-width="${sw}" ${dashAttr} pointer-events="none" />`;
          }
          if (pxPts.length >= 4) {
            const n1 = pxPts[1], n2 = pxPts[3];
            const dx = n2.x - n1.x, dy = n2.y - n1.y, len = Math.hypot(dx, dy) || 1;
            const nx1 = n1.x - (dx / len) * 60, ny1 = n1.y - (dy / len) * 60;
            const nx2 = n2.x + (dx / len) * 140, ny2 = n2.y + (dy / len) * 140;
            out += `<polygon points="${pxPts[0].x},${pxPts[0].y} ${n1.x},${n1.y} ${pxPts[2].x},${pxPts[2].y} ${n2.x},${n2.y} ${pxPts[4] ? pxPts[4].x + ',' + pxPts[4].y : n2.x + ',' + n2.y}" fill="${col}1c" pointer-events="none" />`;
            out += `<line x1="${nx1.toFixed(1)}" y1="${ny1.toFixed(1)}" x2="${nx2.toFixed(1)}" y2="${ny2.toFixed(1)}" stroke="#f59e0b" stroke-width="1.6" stroke-dasharray="5 3" pointer-events="none" />`;
            out += `<text x="${(nx2 - 58).toFixed(1)}" y="${(ny2 - 6).toFixed(1)}" fill="#f59e0b" font-size="9.5" font-family="JetBrains Mono" font-weight="700" pointer-events="none">BOYUN HATTI</text>`;
          }
          pxPts.forEach((p, idx) => {
            out += `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${isSel ? 5.5 : 4}" fill="${idx === 2 ? '#ef4444' : col}" stroke="#fff" stroke-width="1.4" data-draw-id="${d.id}" data-handle="p${idx + 1}" pointer-events="${pe}" style="cursor:grab;" />`;
            const lbl = hsTags[idx] || String(idx + 1);
            const lw = Math.max(18, lbl.length * 6.5 + 8);
            out += `<rect x="${(p.x - lw / 2).toFixed(1)}" y="${(p.y - 22).toFixed(1)}" width="${lw}" height="15" rx="3" fill="#0f172a" fill-opacity="0.88" pointer-events="none" />`;
            out += `<text x="${p.x.toFixed(1)}" y="${(p.y - 11).toFixed(1)}" text-anchor="middle" fill="#ffffff" font-size="9.5" font-family="JetBrains Mono" font-weight="700" pointer-events="none">${lbl}</text>`;
          });
        } else if (d.type === 'pitchfork') {
          if (pxPts.length < 3) {
            const ptsAttr = pxPts.map(p => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
            if (pxPts.length >= 2) out += `<polyline points="${ptsAttr}" fill="none" stroke="${col}" stroke-width="1.4" stroke-dasharray="4 3" pointer-events="none" />`;
            pxPts.forEach(p => { out += `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="4" fill="${col}" stroke="#fff" stroke-width="1.2" pointer-events="none" />`; });
            wrapOpacity();
            return;
          }
          const [p1, p2, p3] = pxPts;
          const midX = (p2.x + p3.x) / 2, midY = (p2.y + p3.y) / 2;
          const dx = midX - p1.x, dy = midY - p1.y, len = Math.hypot(dx, dy) || 1;
          const ux = dx / len, uy = dy / len;
          const ext = 1600;
          const mx2 = p1.x + ux * ext, my2 = p1.y + uy * ext;
          const t2x = p2.x + ux * ext, t2y = p2.y + uy * ext;
          const t3x = p3.x + ux * ext, t3y = p3.y + uy * ext;
          out += `<polygon points="${p2.x},${p2.y} ${t2x},${t2y} ${t3x},${t3y} ${p3.x},${p3.y}" fill="${col}16" data-draw-id="${d.id}" pointer-events="${pe}" style="cursor:move;" />`;
          out += `<line x1="${p2.x}" y1="${p2.y}" x2="${p3.x}" y2="${p3.y}" stroke="${col}" stroke-width="1" stroke-dasharray="3 3" pointer-events="none" />`;
          out += `<line x1="${p1.x}" y1="${p1.y}" x2="${mx2}" y2="${my2}" stroke="${col}" stroke-width="${sw}" pointer-events="none" />`;
          out += `<line x1="${p2.x}" y1="${p2.y}" x2="${t2x}" y2="${t2y}" stroke="${col}" stroke-width="${Math.max(1, sw - 0.5)}" ${dashAttr} pointer-events="none" />`;
          out += `<line x1="${p3.x}" y1="${p3.y}" x2="${t3x}" y2="${t3y}" stroke="${col}" stroke-width="${Math.max(1, sw - 0.5)}" ${dashAttr} pointer-events="none" />`;
          [p1, p2, p3].forEach((p, idx) => {
            out += `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${isSel ? 5.5 : 3.8}" fill="${col}" stroke="#fff" stroke-width="1.4" data-draw-id="${d.id}" data-handle="p${idx + 1}" pointer-events="${pe}" style="cursor:grab;" />`;
          });
        } else if (d.type === 'fibext') {
          if (pxPts.length < 3) {
            const ptsAttr = pxPts.map(p => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
            if (pxPts.length >= 2) out += `<polyline points="${ptsAttr}" fill="none" stroke="${col}" stroke-width="1.4" stroke-dasharray="4 3" pointer-events="none" />`;
            pxPts.forEach(p => { out += `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="4" fill="${col}" stroke="#fff" stroke-width="1.2" pointer-events="none" />`; });
            wrapOpacity();
            return;
          }
          const [p1, p2, p3] = pxPts;
          const [r1, r2, r3] = rawPts;
          const impPrice = r2.price - r1.price;
          const extLevels = [0, 0.618, 1, 1.272, 1.618, 2.618];
          const extCols = ['#64748b', '#10b981', '#2962ff', '#f59e0b', '#a855f7', '#ef4444'];
          out += `<polyline points="${p1.x},${p1.y} ${p2.x},${p2.y} ${p3.x},${p3.y}" fill="none" stroke="${col}" stroke-width="1.3" stroke-dasharray="4 3" data-draw-id="${d.id}" pointer-events="${pe}" style="cursor:move;" />`;
          const xRight = Math.max(p3.x + 170, Math.min(w - 80, p3.x + 260));
          extLevels.forEach((lv, idx) => {
            const targetPrice = r3.price + impPrice * lv;
            const ty = this.mainSeries.priceToCoordinate(targetPrice);
            if (ty === null) return;
            out += `<line x1="${p3.x}" y1="${ty.toFixed(1)}" x2="${xRight}" y2="${ty.toFixed(1)}" stroke="${extCols[idx]}" stroke-width="1.2" pointer-events="none" />`;
            out += `<text x="${(p3.x + 4).toFixed(1)}" y="${(ty - 3).toFixed(1)}" fill="${extCols[idx]}" font-size="10" font-family="JetBrains Mono" pointer-events="none">${(lv * 100).toFixed(1)}% (${formatPrice(targetPrice, asset.decimals)})</text>`;
          });
          [p1, p2, p3].forEach((p, idx) => {
            out += `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${isSel ? 5.5 : 3.8}" fill="${col}" stroke="#fff" stroke-width="1.4" data-draw-id="${d.id}" data-handle="p${idx + 1}" pointer-events="${pe}" style="cursor:grab;" />`;
          });
        }
        wrapOpacity();
        return;
      }

      const a = this.logicalToPixelPoint(d.p1);
      if (!a) return;

      if (d.type === 'anchorvwap') {
        const bars = AppState.term.bars;
        const startIdx = Math.max(0, Math.min(bars.length - 1, Math.round(d.p1.logical)));
        let cumPV = 0, cumV = 0, lastVw = d.p1.price, lastPt = null;
        const pts = [];
        for (let i = startIdx; i < bars.length; i++) {
          const b = bars[i];
          const tp = (b.high + b.low + b.close) / 3;
          const vol = Math.max(1, b.volume || 1);
          cumPV += tp * vol;
          cumV += vol;
          lastVw = cumPV / cumV;
          const px = this.mainChart.timeScale().logicalToCoordinate(i);
          const py = this.mainSeries.priceToCoordinate(lastVw);
          if (px !== null && py !== null) {
            pts.push(`${px.toFixed(1)},${py.toFixed(1)}`);
            lastPt = { x: px, y: py };
          }
        }
        if (pts.length >= 2) {
          const pStr = pts.join(' ');
          out += `<polyline points="${pStr}" fill="none" stroke="transparent" stroke-width="12" data-draw-id="${d.id}" pointer-events="${pe}" style="cursor:move;" />`;
          out += `<polyline points="${pStr}" fill="none" stroke="${col}" stroke-width="${sw}" ${dashAttr} pointer-events="none" />`;
          if (lastPt) {
            const avLbl = `AVWAP ${formatPrice(lastVw, asset.decimals)}`;
            const avW = Math.max(76, avLbl.length * 6.2 + 12);
            const avX = Math.max(6, Math.min(w - avW - 72, lastPt.x - avW - 4));
            const avY = Math.max(10, Math.min(h - 22, lastPt.y - 18));
            out += `<rect x="${avX.toFixed(1)}" y="${avY.toFixed(1)}" width="${avW.toFixed(1)}" height="16" rx="4" fill="${col}" fill-opacity="0.9" pointer-events="none" />`;
            out += `<text x="${(avX + 6).toFixed(1)}" y="${(avY + 11.5).toFixed(1)}" fill="#ffffff" font-size="9.5" font-family="JetBrains Mono" font-weight="700" pointer-events="none">${avLbl}</text>`;
          }
        }
        out += `<circle cx="${a.x.toFixed(1)}" cy="${a.y.toFixed(1)}" r="${isSel ? 5.5 : 4.2}" fill="${col}" stroke="#fff" stroke-width="1.5" data-draw-id="${d.id}" data-handle="p1" pointer-events="${pe}" style="cursor:grab;" />`;
        out += `<text x="${(a.x + 7).toFixed(1)}" y="${(a.y - 6).toFixed(1)}" fill="${col}" font-size="10" font-family="JetBrains Mono" font-weight="700" pointer-events="none">AVWAP</text>`;
        wrapOpacity();
        return;
      }

      if (d.type === 'hline' || d.type === 'hray') {
        const hpTxt = (d.label ? d.label + ' · ' : '') + formatPrice(d.p1.price, asset.decimals);
        const hpW = Math.max(66, hpTxt.length * 6.5 + 14);
        const hpX = Math.max(8, w - hpW - 74);
        const hpY = Math.max(4, Math.min(h - 20, a.y - 9));
        const xStart = d.type === 'hray' ? a.x : 0;
        out += `<line x1="${xStart}" y1="${a.y}" x2="${w}" y2="${a.y}" stroke="transparent" stroke-width="12" data-draw-id="${d.id}" pointer-events="${pe}" style="cursor:ns-resize;" />`;
        out += `<line x1="${xStart}" y1="${a.y}" x2="${w}" y2="${a.y}" stroke="${col}" stroke-width="${sw}" ${dashAttr || 'stroke-dasharray="5 3"'} pointer-events="none" />`;
        if (d.type === 'hray') {
          out += `<circle cx="${a.x}" cy="${a.y}" r="${isSel ? 5.5 : 4}" fill="${col}" stroke="#fff" stroke-width="1.3" data-draw-id="${d.id}" data-handle="p1" pointer-events="${pe}" style="cursor:grab;" />`;
        }
        out += `<text x="${Math.max(12, xStart + 10)}" y="${a.y - 5}" fill="${col}" font-size="11" font-family="JetBrains Mono" pointer-events="none">${escapeHtml(hpTxt)}</text>`;
        out += `<rect x="${hpX.toFixed(1)}" y="${hpY.toFixed(1)}" width="${hpW.toFixed(1)}" height="18" rx="4" fill="${col}" pointer-events="none" />`;
        out += `<text x="${(hpX + 7).toFixed(1)}" y="${(hpY + 12.5).toFixed(1)}" fill="#ffffff" font-size="10" font-family="JetBrains Mono" font-weight="700" pointer-events="none">${escapeHtml(formatPrice(d.p1.price, asset.decimals))}</text>`;
        wrapOpacity();
        return;
      }
      if (d.type === 'vline') {
        out += `<line x1="${a.x}" y1="0" x2="${a.x}" y2="${h}" stroke="transparent" stroke-width="12" data-draw-id="${d.id}" pointer-events="${pe}" style="cursor:ew-resize;" />`;
        out += `<line x1="${a.x}" y1="0" x2="${a.x}" y2="${h}" stroke="${col}" stroke-width="${sw}" ${dashAttr || 'stroke-dasharray="5 3"'} pointer-events="none" />`;
        wrapOpacity();
        return;
      }
      if (d.type === 'text') {
        const fs = Number(d.fontSize) || 11;
        const tw = Math.max(70, (d.label || '').length * (fs * 0.66) + 18);
        const th = Math.max(22, fs + 11);
        const ty = Math.max(4, Math.min(h - th - 4, a.y - th + 4));
        out += `${opStart}<rect x="${a.x}" y="${ty}" width="${tw}" height="${th}" rx="4" fill="${col}" stroke="${isSel ? '#ffffff' : 'none'}" stroke-width="1.5" data-draw-id="${d.id}" pointer-events="${pe}" style="cursor:move;" />`;
        out += `<text x="${a.x + 8}" y="${ty + th - 7}" fill="#ffffff" font-size="${fs}" font-weight="600" pointer-events="none">${escapeHtml(d.label || '')}</text>${opEnd}`;
        return;
      }
      if (d.type === 'callout') {
        const lbl = d.label || 'Not';
        const fs = Number(d.fontSize) || 11;
        const bw = Math.max(82, lbl.length * (fs * 0.66) + 20);
        const bh = Math.max(24, fs + 13);
        const bx = Math.max(6, Math.min(w - bw - 6, a.x + 22));
        const by = Math.max(6, Math.min(h - bh - 8, a.y - 42));
        out += `${opStart}<line x1="${a.x}" y1="${a.y}" x2="${bx + 12}" y2="${by + bh - 2}" stroke="${col}" stroke-width="1.5" pointer-events="none" />`;
        out += `<circle cx="${a.x}" cy="${a.y}" r="4.5" fill="${col}" stroke="#fff" stroke-width="1.2" data-draw-id="${d.id}" pointer-events="${pe}" style="cursor:move;" />`;
        out += `<rect x="${bx}" y="${by}" width="${bw}" height="${bh}" rx="6" fill="#0f172a" fill-opacity="0.92" stroke="${isSel ? '#ffffff' : col}" stroke-width="1.5" data-draw-id="${d.id}" pointer-events="${pe}" style="cursor:move;" />`;
        out += `<text x="${bx + 9}" y="${by + bh - 8}" fill="#ffffff" font-size="${fs}" font-weight="600" pointer-events="none">${escapeHtml(lbl)}</text>${opEnd}`;
        return;
      }

      if (d.type === 'crossline') {
        out += `<line x1="0" y1="${a.y}" x2="${w}" y2="${a.y}" stroke="transparent" stroke-width="10" data-draw-id="${d.id}" pointer-events="${pe}" style="cursor:move;" />`;
        out += `<line x1="${a.x}" y1="0" x2="${a.x}" y2="${h}" stroke="transparent" stroke-width="10" data-draw-id="${d.id}" pointer-events="${pe}" style="cursor:move;" />`;
        out += `<line x1="0" y1="${a.y}" x2="${w}" y2="${a.y}" stroke="${col}" stroke-width="${sw}" ${dashAttr || 'stroke-dasharray="5 3"'} pointer-events="none" />`;
        out += `<line x1="${a.x}" y1="0" x2="${a.x}" y2="${h}" stroke="${col}" stroke-width="${sw}" ${dashAttr || 'stroke-dasharray="5 3"'} pointer-events="none" />`;
        out += `<circle cx="${a.x}" cy="${a.y}" r="${isSel ? 5.5 : 3.8}" fill="${col}" stroke="#fff" stroke-width="1.3" data-draw-id="${d.id}" data-handle="p1" pointer-events="${pe}" style="cursor:move;" />`;
        const cpTxt = formatPrice(d.p1.price, asset.decimals);
        const cpW = Math.max(64, cpTxt.length * 6.5 + 12);
        const cpX = Math.max(8, w - cpW - 72);
        const cpY = Math.max(4, Math.min(h - 20, a.y - 9));
        out += `<rect x="${cpX.toFixed(1)}" y="${cpY.toFixed(1)}" width="${cpW.toFixed(1)}" height="18" rx="4" fill="${col}" pointer-events="none" />`;
        out += `<text x="${(cpX + 6).toFixed(1)}" y="${(cpY + 12.5).toFixed(1)}" fill="#ffffff" font-size="10" font-family="JetBrains Mono" font-weight="700" pointer-events="none">${escapeHtml(cpTxt)}</text>`;
        wrapOpacity();
        return;
      }
      if (d.type === 'pricelabel') {
        const pxStr = formatPrice(d.p1.price, asset.decimals);
        const lbl = d.label ? `${d.label} · ${pxStr}` : pxStr;
        const bw = Math.max(76, lbl.length * 6.4 + 18);
        const bh = 22;
        const bx = Math.max(6, Math.min(w - bw - 8, a.x + 14));
        const by = Math.max(6, Math.min(h - bh - 6, a.y - bh / 2));
        out += `${opStart}<line x1="${a.x}" y1="${a.y}" x2="${bx}" y2="${by + bh / 2}" stroke="${col}" stroke-width="1.5" pointer-events="none" />`;
        out += `<circle cx="${a.x}" cy="${a.y}" r="4.5" fill="${col}" stroke="#fff" stroke-width="1.3" data-draw-id="${d.id}" data-handle="p1" pointer-events="${pe}" style="cursor:move;" />`;
        out += `<rect x="${bx}" y="${by}" width="${bw}" height="${bh}" rx="5" fill="${col}" stroke="${isSel ? '#ffffff' : 'rgba(255,255,255,0.25)'}" stroke-width="${isSel ? 1.6 : 0.8}" data-draw-id="${d.id}" pointer-events="${pe}" style="cursor:move;" />`;
        out += `<text x="${bx + 9}" y="${by + 14.5}" fill="#ffffff" font-size="${Number(d.fontSize) || 10.5}" font-family="JetBrains Mono" font-weight="700" pointer-events="none">${escapeHtml(lbl)}</text>${opEnd}`;
        return;
      }

      const b = this.logicalToPixelPoint(d.p2);
      if (!b) return;

      if (d.type === 'trendline' || d.type === 'extendline' || d.type === 'infoline' || d.type === 'trendangle') {
        let x1 = a.x, y1 = a.y, x2 = b.x, y2 = b.y;
        const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1;
        const extL = Boolean(d.extendLeft) || d.type === 'extendline';
        const extR = Boolean(d.extendRight) || d.type === 'extendline';
        if (extL) { x1 = a.x - (dx / len) * 2200; y1 = a.y - (dy / len) * 2200; }
        if (extR) { x2 = b.x + (dx / len) * 2200; y2 = b.y + (dy / len) * 2200; }
        out += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="transparent" stroke-width="12" data-draw-id="${d.id}" pointer-events="${pe}" style="cursor:move;" />`;
        out += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${col}" stroke-width="${sw}" ${dashAttr} pointer-events="none" />`;
        const tDiff = d.p2.price - d.p1.price;
        const tPct = (tDiff / (d.p1.price || 1)) * 100;
        const tBars = Math.max(1, Math.round(Math.abs(d.p2.logical - d.p1.logical)));
        const tAngRad = Math.atan2(-(b.y - a.y), (b.x - a.x) || 1);
        const tAng = Math.round(tAngRad * 180 / Math.PI);

        if (d.type === 'trendangle') {
          const refLen = Math.min(120, Math.max(46, Math.abs(dx)));
          const refX = a.x + (dx >= 0 ? refLen : -refLen);
          out += `<line x1="${a.x}" y1="${a.y}" x2="${refX}" y2="${a.y}" stroke="${col}" stroke-width="1" stroke-dasharray="3 3" opacity="0.7" pointer-events="none" />`;
          const arcR = 30;
          const axEnd = a.x + Math.cos(-tAngRad) * arcR;
          const ayEnd = a.y + Math.sin(-tAngRad) * arcR;
          const axBase = a.x + (dx >= 0 ? arcR : -arcR);
          const sweep = (dx >= 0 ? (dy < 0 ? 0 : 1) : (dy < 0 ? 1 : 0));
          out += `<path d="M ${axBase.toFixed(1)},${a.y.toFixed(1)} A ${arcR} ${arcR} 0 0 ${sweep} ${axEnd.toFixed(1)},${ayEnd.toFixed(1)}" fill="none" stroke="${col}" stroke-width="1.4" pointer-events="none" />`;
          out += `<rect x="${(a.x + (dx >= 0 ? 34 : -74)).toFixed(1)}" y="${(a.y + (dy <= 0 ? -22 : 6)).toFixed(1)}" width="42" height="16" rx="4" fill="#0f172a" fill-opacity="0.9" stroke="${col}" stroke-width="0.8" pointer-events="none" />`;
          out += `<text x="${(a.x + (dx >= 0 ? 55 : -53)).toFixed(1)}" y="${(a.y + (dy <= 0 ? -10.5 : 17.5)).toFixed(1)}" text-anchor="middle" fill="#ffffff" font-size="9.5" font-family="JetBrains Mono" font-weight="700" pointer-events="none">${tAng}°</text>`;
        } else if (d.type === 'infoline') {
          const slopeBar = tDiff / tBars;
          const info1 = `${tDiff >= 0 ? '+' : ''}${formatPrice(tDiff, asset.decimals)} (${tPct >= 0 ? '+' : ''}${tPct.toFixed(2)}%)`;
          const info2 = `${tBars} bar · ${tAng}° · ${slopeBar >= 0 ? '+' : ''}${formatPrice(slopeBar, asset.decimals)}/bar`;
          const iw = Math.max(154, Math.max(info1.length, info2.length) * 6.2 + 16);
          const ix = Math.max(6, Math.min(w - iw - 6, b.x + 10));
          const iy = Math.max(6, Math.min(h - 38, b.y - 34));
          out += `<rect x="${ix.toFixed(1)}" y="${iy.toFixed(1)}" width="${iw.toFixed(1)}" height="32" rx="5" fill="#0f172a" fill-opacity="0.92" stroke="${col}" stroke-width="1" data-draw-id="${d.id}" pointer-events="${pe}" style="cursor:move;" />`;
          out += `<text x="${(ix + 8).toFixed(1)}" y="${(iy + 13).toFixed(1)}" fill="${tDiff >= 0 ? '#10b981' : '#f23645'}" font-size="10" font-family="JetBrains Mono" font-weight="700" pointer-events="none">${escapeHtml(info1)}</text>`;
          out += `<text x="${(ix + 8).toFixed(1)}" y="${(iy + 25.5).toFixed(1)}" fill="#cbd5e1" font-size="9.5" font-family="JetBrains Mono" pointer-events="none">${escapeHtml(info2)}</text>`;
        } else if (isSel || d.preview || d.label) {
          const tlLbl = (d.label ? d.label + ' · ' : '') + `${tPct >= 0 ? '+' : ''}${tPct.toFixed(2)}% · ${tBars}b · ${tAng}°`;
          const tlW = Math.max(94, tlLbl.length * 6.3 + 12);
          const mx = Math.max(6, Math.min(w - tlW - 6, (a.x + b.x) / 2 - tlW / 2));
          const my = Math.max(6, Math.min(h - 22, (a.y + b.y) / 2 - 22));
          out += `<rect x="${mx.toFixed(1)}" y="${my.toFixed(1)}" width="${tlW.toFixed(1)}" height="17" rx="4" fill="#0f172a" fill-opacity="0.90" stroke="${col}" stroke-width="0.8" pointer-events="none" />`;
          out += `<text x="${(mx + 6).toFixed(1)}" y="${(my + 12).toFixed(1)}" fill="#e2e8f0" font-size="9.5" font-family="JetBrains Mono" font-weight="600" pointer-events="none">${escapeHtml(tlLbl)}</text>`;
        }
        out += `<circle cx="${a.x}" cy="${a.y}" r="${isSel ? 5.5 : 3.5}" fill="${col}" stroke="#fff" stroke-width="${isSel ? 1.5 : 0}" data-draw-id="${d.id}" data-handle="p1" pointer-events="${pe}" style="cursor:grab;" />`;
        out += `<circle cx="${b.x}" cy="${b.y}" r="${isSel ? 5.5 : 3.5}" fill="${col}" stroke="#fff" stroke-width="${isSel ? 1.5 : 0}" data-draw-id="${d.id}" data-handle="p2" pointer-events="${pe}" style="cursor:grab;" />`;
      } else if (d.type === 'regchannel') {
        const bars = AppState.term.bars;
        const iStart = Math.max(0, Math.min(bars.length - 2, Math.round(Math.min(d.p1.logical, d.p2.logical))));
        const iEnd = Math.max(iStart + 2, Math.min(bars.length - 1, Math.round(Math.max(d.p1.logical, d.p2.logical))));
        const slice = bars.slice(iStart, iEnd + 1);
        if (slice.length >= 2) {
          const n = slice.length;
          let sumX = 0, sumY = 0, sumXY = 0, sumXX = 0;
          for (let k = 0; k < n; k++) {
            const y = slice[k].close;
            sumX += k; sumY += y; sumXY += k * y; sumXX += k * k;
          }
          const den = n * sumXX - sumX * sumX || 1;
          const slope = (n * sumXY - sumX * sumY) / den;
          const intercept = (sumY - slope * sumX) / n;
          let sqRes = 0;
          for (let k = 0; k < n; k++) {
            const err = slice[k].close - (intercept + slope * k);
            sqRes += err * err;
          }
          const sigma = Math.sqrt(sqRes / n);
          const pMid1 = intercept;
          const pMid2 = intercept + slope * (n - 1);
          const rx1 = this.mainChart.timeScale().logicalToCoordinate(iStart);
          const rx2 = this.mainChart.timeScale().logicalToCoordinate(iEnd);
          const ym1 = this.mainSeries.priceToCoordinate(pMid1);
          const ym2 = this.mainSeries.priceToCoordinate(pMid2);
          const yu1 = this.mainSeries.priceToCoordinate(pMid1 + 2 * sigma);
          const yu2 = this.mainSeries.priceToCoordinate(pMid2 + 2 * sigma);
          const yl1 = this.mainSeries.priceToCoordinate(Math.max(1e-6, pMid1 - 2 * sigma));
          const yl2 = this.mainSeries.priceToCoordinate(Math.max(1e-6, pMid2 - 2 * sigma));
          if (rx1 !== null && rx2 !== null && ym1 !== null && ym2 !== null && yu1 !== null && yu2 !== null && yl1 !== null && yl2 !== null) {
            out += `<polygon points="${rx1},${yu1} ${rx2},${yu2} ${rx2},${yl2} ${rx1},${yl1}" fill="${col}1c" data-draw-id="${d.id}" pointer-events="${pe}" style="cursor:move;" />`;
            out += `<line x1="${rx1}" y1="${yu1}" x2="${rx2}" y2="${yu2}" stroke="${col}" stroke-width="${sw}" pointer-events="none" />`;
            out += `<line x1="${rx1}" y1="${yl1}" x2="${rx2}" y2="${yl2}" stroke="${col}" stroke-width="${sw}" pointer-events="none" />`;
            out += `<line x1="${rx1}" y1="${ym1}" x2="${rx2}" y2="${ym2}" stroke="#f59e0b" stroke-width="1.4" stroke-dasharray="4 3" pointer-events="none" />`;
            out += `<rect x="${(rx1 + 6).toFixed(1)}" y="${(Math.min(yu1, yu2) - 18).toFixed(1)}" width="114" height="16" rx="4" fill="#0f172a" fill-opacity="0.88" pointer-events="none" />`;
            out += `<text x="${(rx1 + 12).toFixed(1)}" y="${(Math.min(yu1, yu2) - 6.5).toFixed(1)}" fill="#e2e8f0" font-size="9.5" font-family="JetBrains Mono" font-weight="700" pointer-events="none">REG ±2σ (${n} bar)</text>`;
            if (isSel) {
              out += `<circle cx="${a.x}" cy="${a.y}" r="5" fill="${col}" stroke="#fff" stroke-width="1.5" data-draw-id="${d.id}" data-handle="p1" pointer-events="${pe}" style="cursor:grab;" />`;
              out += `<circle cx="${b.x}" cy="${b.y}" r="5" fill="${col}" stroke="#fff" stroke-width="1.5" data-draw-id="${d.id}" data-handle="p2" pointer-events="${pe}" style="cursor:grab;" />`;
            }
          }
        }
      } else if (d.type === 'pricerange') {
        const rx = Math.min(a.x, b.x), ry = Math.min(a.y, b.y);
        const rw = Math.max(24, Math.abs(b.x - a.x)), rh = Math.max(4, Math.abs(b.y - a.y));
        const diff = d.p2.price - d.p1.price;
        const pct = (diff / (d.p1.price || 1)) * 100;
        const pCol = diff >= 0 ? '#089981' : '#f23645';
        const lbl = `${diff >= 0 ? '+' : ''}${formatPrice(diff, asset.decimals)} (${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%)`;
        const lw = Math.max(122, lbl.length * 6.4 + 14);
        out += `<rect x="${rx}" y="${ry}" width="${rw}" height="${rh}" fill="${pCol}22" data-draw-id="${d.id}" pointer-events="${pe}" style="cursor:move;" />`;
        out += `<line x1="${rx}" y1="${ry}" x2="${rx + rw}" y2="${ry}" stroke="${pCol}" stroke-width="${sw}" pointer-events="none" />`;
        out += `<line x1="${rx}" y1="${ry + rh}" x2="${rx + rw}" y2="${ry + rh}" stroke="${pCol}" stroke-width="${sw}" pointer-events="none" />`;
        out += `<line x1="${rx + rw / 2}" y1="${ry}" x2="${rx + rw / 2}" y2="${ry + rh}" stroke="${pCol}" stroke-width="1.2" stroke-dasharray="3 3" pointer-events="none" />`;
        out += `<rect x="${(rx + rw / 2 - lw / 2).toFixed(1)}" y="${(ry + rh / 2 - 9).toFixed(1)}" width="${lw}" height="18" rx="4" fill="${pCol}" pointer-events="none" />`;
        out += `<text x="${(rx + rw / 2).toFixed(1)}" y="${(ry + rh / 2 + 3.5).toFixed(1)}" text-anchor="middle" fill="#ffffff" font-size="10" font-family="JetBrains Mono" font-weight="700" pointer-events="none">${lbl}</text>`;
        if (isSel) {
          out += `<circle cx="${a.x}" cy="${a.y}" r="5" fill="${pCol}" stroke="#fff" stroke-width="1.5" data-draw-id="${d.id}" data-handle="p1" pointer-events="${pe}" style="cursor:ns-resize;" />`;
          out += `<circle cx="${b.x}" cy="${b.y}" r="5" fill="${pCol}" stroke="#fff" stroke-width="1.5" data-draw-id="${d.id}" data-handle="p2" pointer-events="${pe}" style="cursor:ns-resize;" />`;
        }
      } else if (d.type === 'arrow') {
        const dx = b.x - a.x, dy = b.y - a.y;
        const ang = Math.atan2(dy, dx);
        const hl = 11 + sw;
        const ax1 = b.x - hl * Math.cos(ang - Math.PI / 6);
        const ay1 = b.y - hl * Math.sin(ang - Math.PI / 6);
        const ax2 = b.x - hl * Math.cos(ang + Math.PI / 6);
        const ay2 = b.y - hl * Math.sin(ang + Math.PI / 6);
        out += `<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" stroke="transparent" stroke-width="12" data-draw-id="${d.id}" pointer-events="${pe}" style="cursor:move;" />`;
        out += `<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" stroke="${col}" stroke-width="${sw}" ${dashAttr} pointer-events="none" />`;
        out += `<polygon points="${b.x},${b.y} ${ax1.toFixed(1)},${ay1.toFixed(1)} ${ax2.toFixed(1)},${ay2.toFixed(1)}" fill="${col}" data-draw-id="${d.id}" pointer-events="${pe}" style="cursor:move;" />`;
        if (isSel) {
          out += `<circle cx="${a.x}" cy="${a.y}" r="5.5" fill="${col}" stroke="#fff" stroke-width="1.5" data-draw-id="${d.id}" data-handle="p1" pointer-events="${pe}" style="cursor:grab;" />`;
          out += `<circle cx="${b.x}" cy="${b.y}" r="5.5" fill="${col}" stroke="#fff" stroke-width="1.5" data-draw-id="${d.id}" data-handle="p2" pointer-events="${pe}" style="cursor:grab;" />`;
        }
      } else if (d.type === 'ray') {
        const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1;
        const x2 = a.x + (dx / len) * 2000, y2 = a.y + (dy / len) * 2000;
        out += `<line x1="${a.x}" y1="${a.y}" x2="${x2}" y2="${y2}" stroke="transparent" stroke-width="12" data-draw-id="${d.id}" pointer-events="${pe}" style="cursor:move;" />`;
        out += `<line x1="${a.x}" y1="${a.y}" x2="${x2}" y2="${y2}" stroke="${col}" stroke-width="${sw}" ${dashAttr} pointer-events="none" />`;
        if (isSel || d.preview) {
          const rPct = ((d.p2.price - d.p1.price) / (d.p1.price || 1)) * 100;
          const rAng = Math.round(-Math.atan2(dy, dx || 1) * 180 / Math.PI);
          const rLbl = `${rPct >= 0 ? '+' : ''}${rPct.toFixed(2)}% · ${rAng}°`;
          const rW = Math.max(76, rLbl.length * 6.3 + 12);
          const mx = Math.max(6, Math.min(w - rW - 6, (a.x + b.x) / 2 - rW / 2));
          const my = Math.max(6, Math.min(h - 22, (a.y + b.y) / 2 - 22));
          out += `<rect x="${mx.toFixed(1)}" y="${my.toFixed(1)}" width="${rW.toFixed(1)}" height="17" rx="4" fill="#0f172a" fill-opacity="0.90" stroke="${col}" stroke-width="0.8" pointer-events="none" />`;
          out += `<text x="${(mx + 6).toFixed(1)}" y="${(my + 12).toFixed(1)}" fill="#e2e8f0" font-size="9.5" font-family="JetBrains Mono" font-weight="600" pointer-events="none">${rLbl}</text>`;
        }
        out += `<circle cx="${a.x}" cy="${a.y}" r="${isSel ? 5.5 : 3.5}" fill="${col}" data-draw-id="${d.id}" data-handle="p1" pointer-events="${pe}" style="cursor:grab;" />`;
        if (isSel) {
          out += `<circle cx="${b.x}" cy="${b.y}" r="5" fill="${col}" stroke="#fff" stroke-width="1.5" data-draw-id="${d.id}" data-handle="p2" pointer-events="${pe}" style="cursor:grab;" />`;
        }
      } else if (d.type === 'rect') {
        const rx = Math.min(a.x, b.x), ry = Math.min(a.y, b.y);
        const rw = Math.abs(b.x - a.x), rh = Math.abs(b.y - a.y);
        const fOp = d.fillOpacity !== undefined ? Number(d.fillOpacity) : 0.16;
        out += `<rect x="${rx}" y="${ry}" width="${rw}" height="${rh}" fill="${col}" fill-opacity="${fOp.toFixed(2)}" stroke="${col}" stroke-width="${sw}" ${dashAttr} data-draw-id="${d.id}" pointer-events="${pe}" style="cursor:move;" />`;
        if (d.showMidline && rh >= 8) {
          const midY = ry + rh / 2;
          out += `<line x1="${rx}" y1="${midY.toFixed(1)}" x2="${rx + rw}" y2="${midY.toFixed(1)}" stroke="${col}" stroke-width="1" stroke-dasharray="4 3" opacity="0.85" pointer-events="none" />`;
        }
        if (d.label) {
          const tCol = d.textColor || '#f1f5f9';
          const tFs = Number(d.fontSize) || 11;
          const tFw = d.textBold !== false ? '700' : '400';
          const tIt = d.textItalic ? 'italic' : 'normal';
          const tAnc = d.textAlign === 'left' ? 'start' : d.textAlign === 'right' ? 'end' : 'middle';
          const tx = d.textAlign === 'left' ? rx + 8 : d.textAlign === 'right' ? rx + rw - 8 : rx + rw / 2;
          out += `<text x="${tx.toFixed(1)}" y="${(ry + Math.max(tFs + 4, rh / 2 + tFs / 3)).toFixed(1)}" text-anchor="${tAnc}" fill="${tCol}" font-size="${tFs}" font-weight="${tFw}" font-style="${tIt}" font-family="DM Sans, sans-serif" pointer-events="none">${escapeHtml(d.label)}</text>`;
        }
        if (isSel) {
          out += `<circle cx="${a.x}" cy="${a.y}" r="5" fill="${col}" stroke="#fff" stroke-width="1.5" data-draw-id="${d.id}" data-handle="p1" pointer-events="${pe}" style="cursor:nwse-resize;" />`;
          out += `<circle cx="${b.x}" cy="${b.y}" r="5" fill="${col}" stroke="#fff" stroke-width="1.5" data-draw-id="${d.id}" data-handle="p2" pointer-events="${pe}" style="cursor:nwse-resize;" />`;
        }
      } else if (d.type === 'channel') {
        const offPx = this.mainSeries.priceToCoordinate(d.p1.price + (d.offsetPrice || 0));
        const dyOff = offPx !== null ? (offPx - a.y) : -40;
        const a2y = a.y + dyOff, b2y = b.y + dyOff;
        const midAy = (a.y + a2y) / 2, midBy = (b.y + b2y) / 2;
        const chDiff = Math.abs(d.offsetPrice || 0);
        const chPct = (chDiff / (d.p1.price || 1)) * 100;
        const chLbl = `Δ ${formatPrice(chDiff, asset.decimals)} (${chPct.toFixed(2)}%)`;
        const chW = Math.max(96, chLbl.length * 6.5 + 14);
        const chLx = (a.x + b.x) / 2 - chW / 2;
        const chLy = Math.min(a2y, b2y) - 22;
        out += `<polygon points="${a.x},${a.y} ${b.x},${b.y} ${b.x},${b2y} ${a.x},${a2y}" fill="${col}1f" data-draw-id="${d.id}" pointer-events="${pe}" style="cursor:move;" />`;
        out += `<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" stroke="${col}" stroke-width="${sw}" pointer-events="none" />`;
        out += `<line x1="${a.x}" y1="${a2y}" x2="${b.x}" y2="${b2y}" stroke="${col}" stroke-width="${sw}" pointer-events="none" />`;
        out += `<line x1="${a.x}" y1="${midAy}" x2="${b.x}" y2="${midBy}" stroke="${col}" stroke-width="1" stroke-dasharray="4 3" pointer-events="none" />`;
        out += `<rect x="${chLx.toFixed(1)}" y="${Math.max(4, chLy).toFixed(1)}" width="${chW.toFixed(1)}" height="18" rx="3" fill="${col}" fill-opacity="0.88" pointer-events="none" />`;
        out += `<text x="${(chLx + 7).toFixed(1)}" y="${(Math.max(4, chLy) + 12.5).toFixed(1)}" fill="#ffffff" font-size="10" font-family="JetBrains Mono" pointer-events="none">${chLbl}</text>`;
        if (isSel) {
          out += `<circle cx="${a.x}" cy="${a.y}" r="5" fill="${col}" stroke="#fff" stroke-width="1.5" data-draw-id="${d.id}" data-handle="p1" pointer-events="${pe}" style="cursor:grab;" />`;
          out += `<circle cx="${b.x}" cy="${b.y}" r="5" fill="${col}" stroke="#fff" stroke-width="1.5" data-draw-id="${d.id}" data-handle="p2" pointer-events="${pe}" style="cursor:grab;" />`;
          out += `<circle cx="${a.x}" cy="${a2y}" r="5" fill="#f59e0b" stroke="#fff" stroke-width="1.5" data-draw-id="${d.id}" data-handle="ch" pointer-events="${pe}" style="cursor:ns-resize;" />`;
        }
      } else if (d.type === 'long' || d.type === 'short') {
        const tpY = this.mainSeries.priceToCoordinate(d.tpPrice || d.p1.price);
        if (tpY === null) return;
        const rx = Math.min(a.x, b.x);
        const rw = Math.max(48, Math.abs(b.x - a.x));
        const slTop = Math.min(a.y, b.y), slH = Math.max(6, Math.abs(b.y - a.y));
        const tpTop = Math.min(a.y, tpY), tpH = Math.max(6, Math.abs(tpY - a.y));
        const risk = Math.abs(d.p1.price - d.p2.price);
        const reward = Math.abs((d.tpPrice || d.p1.price) - d.p1.price);
        const rr = risk > 0 ? (reward / risk).toFixed(2) : '0.00';
        const slPct = d.p1.price > 0 ? ((risk / d.p1.price) * 100).toFixed(1) : '0.0';
        const tpPct = d.p1.price > 0 ? ((reward / d.p1.price) * 100).toFixed(1) : '0.0';
        const rrLabel = `R:R ${rr} · +${tpPct}% / -${slPct}%`;
        const rrW = Math.max(118, rrLabel.length * 6.3 + 14);

        out += `<rect x="${rx}" y="${tpTop}" width="${rw}" height="${tpH}" fill="rgba(8,153,129,0.22)" stroke="#089981" stroke-width="1.2" data-draw-id="${d.id}" pointer-events="${pe}" style="cursor:move;" />`;
        out += `<rect x="${rx}" y="${slTop}" width="${rw}" height="${slH}" fill="rgba(242,54,69,0.22)" stroke="#f23645" stroke-width="1.2" data-draw-id="${d.id}" pointer-events="${pe}" style="cursor:move;" />`;
        out += `<line x1="${rx}" y1="${a.y}" x2="${rx + rw}" y2="${a.y}" stroke="${col}" stroke-width="1.5" pointer-events="none" />`;
        out += `<rect x="${rx + 4}" y="${a.y - 11}" width="${rrW}" height="18" rx="4" fill="#0f172a" fill-opacity="0.90" stroke="${col}" stroke-width="0.7" pointer-events="none" />`;
        out += `<text x="${rx + 10}" y="${a.y + 1.5}" fill="#ffffff" font-size="10" font-family="JetBrains Mono" font-weight="700" pointer-events="none">${rrLabel}</text>`;
        if (isSel) {
          out += `<circle cx="${rx}" cy="${a.y}" r="5" fill="#2962ff" stroke="#fff" stroke-width="1.5" data-draw-id="${d.id}" data-handle="p1" pointer-events="${pe}" style="cursor:grab;" />`;
          out += `<circle cx="${rx + rw}" cy="${b.y}" r="5" fill="#f23645" stroke="#fff" stroke-width="1.5" data-draw-id="${d.id}" data-handle="p2" pointer-events="${pe}" style="cursor:nwse-resize;" />`;
          out += `<circle cx="${rx + rw / 2}" cy="${tpY}" r="5" fill="#089981" stroke="#fff" stroke-width="1.5" data-draw-id="${d.id}" data-handle="tp" pointer-events="${pe}" style="cursor:ns-resize;" />`;
        }
      } else if (d.type === 'fib') {
        const levels = Array.isArray(d.fibLevels) && d.fibLevels.length ? d.fibLevels : [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1];
        const colors = ['#64748b', '#f59e0b', '#10b981', '#8b5cf6', '#a855f7', '#ec4899', '#64748b', '#38bdf8', '#eab308'];
        const xMin = d.extendLeft ? 0 : Math.min(a.x, b.x);
        const xMax = d.extendRight ? w : Math.max(a.x, b.x, a.x + 160);
        const fyA = d.fibReverse ? b.y : a.y;
        const fyB = d.fibReverse ? a.y : b.y;
        const fpA = d.fibReverse ? d.p2.price : d.p1.price;
        const fpB = d.fibReverse ? d.p1.price : d.p2.price;
        const fOp = d.fillOpacity !== undefined ? Number(d.fillOpacity) : 0.16;
        const gpY1 = fyA + (fyB - fyA) * 0.382;
        const gpY2 = fyA + (fyB - fyA) * 0.618;
        out += `<rect x="${xMin}" y="${Math.min(gpY1, gpY2).toFixed(1)}" width="${Math.max(10, xMax - xMin)}" height="${Math.max(2, Math.abs(gpY2 - gpY1)).toFixed(1)}" fill="rgba(139, 92, 246, ${fOp.toFixed(2)})" pointer-events="none" />`;
        out += `<rect x="${xMin}" y="${Math.min(a.y, b.y)}" width="${Math.max(10, xMax - xMin)}" height="${Math.abs(b.y - a.y)}" fill="transparent" data-draw-id="${d.id}" pointer-events="${pe}" style="cursor:move;" />`;
        levels.forEach((lv, idx) => {
          const y = fyA + (fyB - fyA) * lv;
          const pr = fpA + (fpB - fpA) * lv;
          const isGp = lv === 0.382 || lv === 0.5 || lv === 0.618 || lv === 0.705 || lv === 0.62 || lv === 0.79;
          const lCol = colors[idx % colors.length];
          const lblTxt = `${(lv * 100).toFixed(1)}% (${formatPrice(pr, asset.decimals)})`;
          out += `<line x1="${xMin}" y1="${y}" x2="${xMax}" y2="${y}" stroke="${lCol}" stroke-width="${lv === 0.618 || lv === 0.5 || lv === 0.705 ? '1.6' : '1.2'}" ${dashAttr} pointer-events="none" />`;
          if (isGp) {
            const pw = Math.max(96, lblTxt.length * 6.2 + 12);
            const px = Math.max(xMin + 4, Math.min(w - pw - 74, xMax - pw - 4));
            out += `<rect x="${px.toFixed(1)}" y="${(y - 15).toFixed(1)}" width="${pw.toFixed(1)}" height="14" rx="3" fill="${lCol}" fill-opacity="0.90" pointer-events="none" />`;
            out += `<text x="${(px + 6).toFixed(1)}" y="${(y - 4.5).toFixed(1)}" fill="#ffffff" font-size="9.5" font-family="JetBrains Mono" font-weight="700" pointer-events="none">${lblTxt}</text>`;
          } else {
            out += `<text x="${xMin + 4}" y="${y - 3}" fill="${lCol}" font-size="10.5" font-family="JetBrains Mono" pointer-events="none">${lblTxt}</text>`;
          }
        });
        if (isSel) {
          out += `<circle cx="${a.x}" cy="${a.y}" r="5" fill="${col}" stroke="#fff" stroke-width="1.5" data-draw-id="${d.id}" data-handle="p1" pointer-events="${pe}" style="cursor:grab;" />`;
          out += `<circle cx="${b.x}" cy="${b.y}" r="5" fill="${col}" stroke="#fff" stroke-width="1.5" data-draw-id="${d.id}" data-handle="p2" pointer-events="${pe}" style="cursor:grab;" />`;
        }
      } else if (d.type === 'measure' || d.type === 'dprange') {
        const rx = Math.min(a.x, b.x), ry = Math.min(a.y, b.y);
        const rw = Math.abs(b.x - a.x), rh = Math.abs(b.y - a.y);
        const diff = d.p2.price - d.p1.price;
        const pct = (diff / (d.p1.price || 1)) * 100;
        const mCol = diff >= 0 ? '#089981' : '#f23645';
        const fill = diff >= 0 ? 'rgba(8,153,129,0.18)' : 'rgba(242,54,69,0.18)';
        const rangeStats = calcRangeStats(AppState.term.bars, d.p1.logical, d.p2.logical);
        const lbl = `${diff >= 0 ? '+' : ''}${formatPrice(diff, asset.decimals)} (${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%) · ${rangeStats.barCount} mum · H:${formatCompact(rangeStats.totalVolume)}`;
        const bw = Math.max(165, lbl.length * 6.7 + 18);
        const bx = Math.max(6, Math.min(w - bw - 6, rx));
        const by = ry >= 26 ? ry - 24 : ry + rh + 4;
        out += `<rect x="${rx}" y="${ry}" width="${rw}" height="${rh}" fill="${fill}" stroke="${mCol}" stroke-width="1.5" ${d.type === 'dprange' ? 'stroke-dasharray="4 3"' : ''} data-draw-id="${d.id}" pointer-events="${pe}" style="cursor:move;" />`;
        if (d.type === 'dprange') {
          out += `<line x1="${rx}" y1="${ry + rh / 2}" x2="${rx + rw}" y2="${ry + rh / 2}" stroke="${mCol}" stroke-width="1" stroke-dasharray="3 2" pointer-events="none" />`;
          out += `<line x1="${rx + rw / 2}" y1="${ry}" x2="${rx + rw / 2}" y2="${ry + rh}" stroke="${mCol}" stroke-width="1" stroke-dasharray="3 2" pointer-events="none" />`;
        }
        out += `<rect x="${bx}" y="${by}" width="${bw}" height="22" rx="4" fill="${mCol}" pointer-events="none" />`;
        out += `<text x="${bx + 8}" y="${by + 15}" fill="#fff" font-size="11" font-family="JetBrains Mono" pointer-events="none">${lbl}</text>`;
        if (isSel) {
          out += `<circle cx="${a.x}" cy="${a.y}" r="5" fill="${mCol}" stroke="#fff" stroke-width="1.5" data-draw-id="${d.id}" data-handle="p1" pointer-events="${pe}" style="cursor:nwse-resize;" />`;
          out += `<circle cx="${b.x}" cy="${b.y}" r="5" fill="${mCol}" stroke="#fff" stroke-width="1.5" data-draw-id="${d.id}" data-handle="p2" pointer-events="${pe}" style="cursor:nwse-resize;" />`;
        }
      } else if (d.type === 'circle') {
        const rad = Math.max(6, Math.hypot(b.x - a.x, b.y - a.y));
        out += `<circle cx="${a.x}" cy="${a.y}" r="${rad.toFixed(1)}" fill="${col}1f" stroke="${col}" stroke-width="${sw}" ${dashAttr} data-draw-id="${d.id}" pointer-events="${pe}" style="cursor:move;" />`;
        out += `<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" stroke="${col}" stroke-width="1" stroke-dasharray="3 3" opacity="0.65" pointer-events="none" />`;
        if (isSel || d.preview) {
          const pctR = (Math.abs(d.p2.price - d.p1.price) / (d.p1.price || 1)) * 100;
          out += `<rect x="${(a.x - 28).toFixed(1)}" y="${(a.y - 22).toFixed(1)}" width="56" height="15" rx="4" fill="#0f172a" fill-opacity="0.88" pointer-events="none" />`;
          out += `<text x="${a.x.toFixed(1)}" y="${(a.y - 11.5).toFixed(1)}" text-anchor="middle" fill="#e2e8f0" font-size="9" font-family="JetBrains Mono" pointer-events="none">±${pctR.toFixed(1)}%</text>`;
          out += `<circle cx="${a.x}" cy="${a.y}" r="5" fill="${col}" stroke="#fff" stroke-width="1.5" data-draw-id="${d.id}" data-handle="p1" pointer-events="${pe}" style="cursor:move;" />`;
          out += `<circle cx="${b.x}" cy="${b.y}" r="5" fill="${col}" stroke="#fff" stroke-width="1.5" data-draw-id="${d.id}" data-handle="p2" pointer-events="${pe}" style="cursor:nwse-resize;" />`;
        }
      } else if (d.type === 'daterange') {
        const rx = Math.min(a.x, b.x), rw = Math.max(4, Math.abs(b.x - a.x));
        const rangeStats = calcRangeStats(AppState.term.bars, d.p1.logical, d.p2.logical);
        const tfObj = parseCustomTimeframe(AppState.term.interval);
        const totalHrs = ((rangeStats.barCount * (tfObj ? tfObj.sec : 900)) / 3600);
        const durStr = totalHrs >= 24 ? `${(totalHrs / 24).toFixed(1)}g` : `${totalHrs.toFixed(1)}sa`;
        const drLbl = `${rangeStats.barCount} bar · ${durStr} · Hacim ${formatCompact(rangeStats.totalVolume)}`;
        const bw = Math.max(138, drLbl.length * 6.4 + 14);
        const bx = Math.max(6, Math.min(w - bw - 6, rx + rw / 2 - bw / 2));
        const by = Math.max(10, Math.min(h - 32, (a.y + b.y) / 2 - 11));
        out += `<rect x="${rx}" y="0" width="${rw}" height="${h}" fill="${col}14" data-draw-id="${d.id}" pointer-events="${pe}" style="cursor:move;" />`;
        out += `<line x1="${a.x}" y1="0" x2="${a.x}" y2="${h}" stroke="${col}" stroke-width="1.5" stroke-dasharray="4 3" pointer-events="none" />`;
        out += `<line x1="${b.x}" y1="0" x2="${b.x}" y2="${h}" stroke="${col}" stroke-width="1.5" stroke-dasharray="4 3" pointer-events="none" />`;
        out += `<line x1="${rx}" y1="${by + 11}" x2="${rx + rw}" y2="${by + 11}" stroke="${col}" stroke-width="1.4" pointer-events="none" />`;
        out += `<rect x="${bx.toFixed(1)}" y="${by.toFixed(1)}" width="${bw}" height="22" rx="4" fill="${col}" pointer-events="none" />`;
        out += `<text x="${(bx + bw / 2).toFixed(1)}" y="${(by + 14.5).toFixed(1)}" text-anchor="middle" fill="#ffffff" font-size="10" font-family="JetBrains Mono" font-weight="700" pointer-events="none">${drLbl}</text>`;
        if (isSel) {
          out += `<circle cx="${a.x}" cy="${a.y}" r="5" fill="${col}" stroke="#fff" stroke-width="1.5" data-draw-id="${d.id}" data-handle="p1" pointer-events="${pe}" style="cursor:ew-resize;" />`;
          out += `<circle cx="${b.x}" cy="${b.y}" r="5" fill="${col}" stroke="#fff" stroke-width="1.5" data-draw-id="${d.id}" data-handle="p2" pointer-events="${pe}" style="cursor:ew-resize;" />`;
        }
      } else if (d.type === 'fibchannel') {
        const offPx = this.mainSeries.priceToCoordinate(d.p1.price + (d.offsetPrice || 0));
        const dyOff = offPx !== null ? (offPx - a.y) : -48;
        const lvls = Array.isArray(d.fibLevels) && d.fibLevels.length ? d.fibLevels : [0, 0.382, 0.5, 0.618, 1, 1.618];
        const fCols = [col, '#f59e0b', '#10b981', '#8b5cf6', '#38bdf8', '#ec4899'];
        const aEndY = a.y + dyOff, bEndY = b.y + dyOff;
        out += `<polygon points="${a.x},${a.y} ${b.x},${b.y} ${b.x},${bEndY} ${a.x},${aEndY}" fill="${col}16" data-draw-id="${d.id}" pointer-events="${pe}" style="cursor:move;" />`;
        lvls.forEach((lv, idx) => {
          const y1 = a.y + dyOff * lv;
          const y2 = b.y + dyOff * lv;
          const fc = fCols[idx % fCols.length];
          out += `<line x1="${a.x}" y1="${y1.toFixed(1)}" x2="${b.x}" y2="${y2.toFixed(1)}" stroke="${fc}" stroke-width="${lv === 0 || lv === 1 ? sw : 1.2}" ${lv === 0 || lv === 1 ? '' : 'stroke-dasharray="4 3"'} pointer-events="none" />`;
          out += `<text x="${(b.x + 5).toFixed(1)}" y="${(y2 + 3).toFixed(1)}" fill="${fc}" font-size="9.5" font-family="JetBrains Mono" pointer-events="none">${lv.toFixed(3)}</text>`;
        });
        if (isSel) {
          out += `<circle cx="${a.x}" cy="${a.y}" r="5" fill="${col}" stroke="#fff" stroke-width="1.5" data-draw-id="${d.id}" data-handle="p1" pointer-events="${pe}" style="cursor:grab;" />`;
          out += `<circle cx="${b.x}" cy="${b.y}" r="5" fill="${col}" stroke="#fff" stroke-width="1.5" data-draw-id="${d.id}" data-handle="p2" pointer-events="${pe}" style="cursor:grab;" />`;
          out += `<circle cx="${a.x}" cy="${aEndY}" r="5" fill="#f59e0b" stroke="#fff" stroke-width="1.5" data-draw-id="${d.id}" data-handle="ch" pointer-events="${pe}" style="cursor:ns-resize;" />`;
        }
      } else if (d.type === 'barspattern') {
        const bars = AppState.term.bars;
        let sample = Array.isArray(d.patternSample) ? d.patternSample : null;
        if (!sample || !sample.length) {
          const iA = Math.max(0, Math.min(bars.length - 1, Math.round(Math.min(d.p1.logical, d.p2.logical))));
          const iB = Math.max(iA + 1, Math.min(bars.length - 1, Math.round(Math.max(d.p1.logical, d.p2.logical))));
          const baseClose = bars[iA]?.close || d.p1.price || 1;
          sample = [];
          for (let k = iA; k <= iB; k++) {
            const bar = bars[k];
            if (!bar) continue;
            sample.push({ dl: k - iA, dc: (bar.close - baseClose) / baseClose });
          }
        }
        const rx = Math.min(a.x, b.x), ry = Math.min(a.y, b.y);
        const rw = Math.max(12, Math.abs(b.x - a.x)), rh = Math.max(12, Math.abs(b.y - a.y));
        out += `<rect x="${rx}" y="${ry}" width="${rw}" height="${rh}" fill="${col}14" stroke="${col}" stroke-width="1.2" stroke-dasharray="3 3" data-draw-id="${d.id}" pointer-events="${pe}" style="cursor:move;" />`;
        if (sample.length >= 2) {
          const startL = Math.max(d.p1.logical, d.p2.logical) + 2;
          const basePx = d.p2.price || d.p1.price;
          const projPts = [];
          sample.forEach(s => {
            const px = this.mainChart.timeScale().logicalToCoordinate(startL + s.dl);
            const py = this.mainSeries.priceToCoordinate(basePx * (1 + s.dc));
            if (px !== null && py !== null) projPts.push(`${px.toFixed(1)},${py.toFixed(1)}`);
          });
          if (projPts.length >= 2) {
            out += `<polyline points="${projPts.join(' ')}" fill="none" stroke="transparent" stroke-width="10" data-draw-id="${d.id}" pointer-events="${pe}" style="cursor:move;" />`;
            out += `<polyline points="${projPts.join(' ')}" fill="none" stroke="${col}" stroke-width="${sw}" stroke-dasharray="5 3" pointer-events="none" />`;
            const [fx, fy] = projPts[0].split(',');
            out += `<rect x="${Number(fx) + 4}" y="${Number(fy) - 18}" width="110" height="15" rx="4" fill="#0f172a" fill-opacity="0.9" stroke="${col}" stroke-width="0.7" pointer-events="none" />`;
            out += `<text x="${Number(fx) + 10}" y="${Number(fy) - 7.5}" fill="#38bdf8" font-size="9" font-family="JetBrains Mono" font-weight="700" pointer-events="none">DESEN PROJEKSİYON</text>`;
          }
        }
        if (isSel) {
          out += `<circle cx="${a.x}" cy="${a.y}" r="5" fill="${col}" stroke="#fff" stroke-width="1.5" data-draw-id="${d.id}" data-handle="p1" pointer-events="${pe}" style="cursor:grab;" />`;
          out += `<circle cx="${b.x}" cy="${b.y}" r="5" fill="${col}" stroke="#fff" stroke-width="1.5" data-draw-id="${d.id}" data-handle="p2" pointer-events="${pe}" style="cursor:grab;" />`;
        }
      } else if (d.type === 'gannbox') {
        const rx = Math.min(a.x, b.x), ry = Math.min(a.y, b.y);
        const rw = Math.max(12, Math.abs(b.x - a.x)), rh = Math.max(12, Math.abs(b.y - a.y));
        out += `<rect x="${rx}" y="${ry}" width="${rw}" height="${rh}" fill="${col}14" stroke="${col}" stroke-width="${sw}" ${dashAttr} data-draw-id="${d.id}" pointer-events="${pe}" style="cursor:move;" />`;
        [0.25, 0.5, 0.75].forEach(f => {
          out += `<line x1="${rx}" y1="${(ry + rh * f).toFixed(1)}" x2="${rx + rw}" y2="${(ry + rh * f).toFixed(1)}" stroke="${col}" stroke-width="0.9" stroke-dasharray="3 3" opacity="0.7" pointer-events="none" />`;
          out += `<line x1="${(rx + rw * f).toFixed(1)}" y1="${ry}" x2="${(rx + rw * f).toFixed(1)}" y2="${ry + rh}" stroke="${col}" stroke-width="0.9" stroke-dasharray="3 3" opacity="0.7" pointer-events="none" />`;
        });
        out += `<line x1="${rx}" y1="${ry}" x2="${rx + rw}" y2="${ry + rh}" stroke="${col}" stroke-width="1.2" opacity="0.85" pointer-events="none" />`;
        out += `<line x1="${rx}" y1="${ry + rh}" x2="${rx + rw}" y2="${ry}" stroke="${col}" stroke-width="1.2" opacity="0.85" pointer-events="none" />`;
        if (isSel) {
          out += `<circle cx="${a.x}" cy="${a.y}" r="5" fill="${col}" stroke="#fff" stroke-width="1.5" data-draw-id="${d.id}" data-handle="p1" pointer-events="${pe}" style="cursor:nwse-resize;" />`;
          out += `<circle cx="${b.x}" cy="${b.y}" r="5" fill="${col}" stroke="#fff" stroke-width="1.5" data-draw-id="${d.id}" data-handle="p2" pointer-events="${pe}" style="cursor:nwse-resize;" />`;
        }
      }
      if (isSel && d.p1 && Number.isFinite(d.p1.price) && !['hline', 'hray', 'crossline'].includes(d.type)) {
        const badges = [{ price: d.p1.price, col }];
        if (d.p2 && Number.isFinite(d.p2.price) && Math.abs(d.p2.price - d.p1.price) > 1e-12) {
          badges.push({ price: d.p2.price, col: d.type === 'long' || d.type === 'short' ? '#f23645' : col });
        }
        badges.forEach(bdg => {
          const by = this.mainSeries.priceToCoordinate(bdg.price);
          if (by === null || by < 4 || by > h - 14) return;
          const bTxt = formatPrice(bdg.price, asset.decimals);
          const bW = Math.max(58, bTxt.length * 6.3 + 10);
          const bX = Math.max(8, w - bW - 72);
          out += `<rect x="${bX.toFixed(1)}" y="${Math.max(2, by - 9).toFixed(1)}" width="${bW.toFixed(1)}" height="17" rx="4" fill="${bdg.col}" fill-opacity="0.92" pointer-events="none" />`;
          out += `<text x="${(bX + 5).toFixed(1)}" y="${(Math.max(2, by - 9) + 12).toFixed(1)}" fill="#ffffff" font-size="9.5" font-family="JetBrains Mono" font-weight="700" pointer-events="none">${escapeHtml(bTxt)}</text>`;
        });
      }
      if (opStart && out.length > prevLen) {
        out = out.slice(0, prevLen) + opStart + out.slice(prevLen) + opEnd;
      }
    });
    svg.innerHTML = out;
  },

  // =======================================================================
  // SAĞ HİBRİT PANEL: İKON RAYI, GRUPLU İZLEME LİSTESİ, SEMBOL DETAYI,
  // EMİR DEFTERİ / DERİNLİK, TAKVİM VE HABER AKIŞI
  // =======================================================================
  setRightRailTab(tab, toggleIfSame = true) {
    if (!FEATURE_FLAGS.SHOW_TRADING && tab === 'trade') tab = 'watchlist';
    const shell = document.getElementById('terminal-right-shell');
    if (!shell) return;
    if (toggleIfSame && AppState.term.rightRailTab === tab && AppState.term.rightDockOpen) {
      AppState.term.rightDockOpen = false;
    } else {
      AppState.term.rightRailTab = tab;
      AppState.term.rightDockOpen = true;
    }

    shell.classList.toggle('dock-collapsed', !AppState.term.rightDockOpen);
    document.querySelectorAll('.right-rail .rail-btn[data-rail-tab]').forEach(btn => {
      btn.classList.toggle('active', AppState.term.rightDockOpen && btn.getAttribute('data-rail-tab') === AppState.term.rightRailTab);
    });
    document.querySelectorAll('.terminal-right .right-dock-pane').forEach(pane => {
      pane.classList.toggle('active', pane.id === 'dock-pane-' + AppState.term.rightRailTab);
    });

    const tradeTopBtn = document.getElementById('btn-toggle-trade-panel');
    if (tradeTopBtn) {
      tradeTopBtn.classList.toggle('active', AppState.term.rightDockOpen && AppState.term.rightRailTab === 'trade');
    }

    if (AppState.term.rightRailTab === 'orderbook' && AppState.term.obTab === 'depth') {
      this.renderDepthChart();
    }
    if (AppState.term.rightRailTab === 'orderbook' && AppState.term.obTab === 'dom') {
      this.renderDOMLadder();
    }
    if (AppState.term.rightRailTab === 'trade') {
      PaperBroker.updateRightTicketUI();
    }
    if (AppState.term.rightRailTab === 'objects') {
      this.renderObjectTree();
    }
    if (AppState.term.rightRailTab === 'mtf') {
      this.renderMTFMatrix();
    }
    if (AppState.term.rightRailTab === 'pulse') {
      this.renderPulseDock();
    }
    if (AppState.term.rightRailTab === 'quant') {
      this.renderQuantDock();
    }
    if (AppState.term.rightRailTab === 'data') {
      this.renderDataWindow(null);
    }
    requestAnimationFrame(() => this.resizeAll());
  },

  renderDataWindow(param) {
    const box = document.getElementById('dock-data-content');
    const timeEl = document.getElementById('dw-bar-time');
    if (!box) return;
    const bars = AppState.term.bars || [];
    if (!bars.length) {
      if (timeEl) timeEl.textContent = '--';
      box.innerHTML = '<div class="empty-state" style="padding:20px 10px;">Mum verisi bekleniyor.</div>';
      return;
    }
    let barIdx = bars.length - 1;
    let bar = bars[barIdx];
    if (param && param.time) {
      const mIdx = bars.findIndex(b => b.time === param.time);
      if (mIdx !== -1) {
        barIdx = mIdx;
        bar = bars[mIdx];
      }
    }
    const prev = barIdx > 0 ? bars[barIdx - 1] : null;
    const asset = DataLayer.findAsset(AppState.term.symbol);
    const dec = asset ? asset.decimals : 2;
    const ccy = this.getDisplayCurrencyInfo(asset);
    const f = ccy.factor;
    if (timeEl) timeEl.textContent = formatChartAxisTime(bar.time, AppState.term.settings.timezone);

    const chgPct = prev && prev.close > 0 ? ((bar.close - prev.close) / prev.close) * 100 : ((bar.close - bar.open) / Math.max(1e-9, bar.open)) * 100;
    const bodyPct = ((bar.close - bar.open) / Math.max(1e-9, bar.open)) * 100;
    const rangePct = ((bar.high - bar.low) / Math.max(1e-9, bar.low)) * 100;
    const atrPts = calcATR(bars.slice(Math.max(0, barIdx - 28), barIdx + 1), 14);
    const atrVal = atrPts.length ? atrPts[atrPts.length - 1].value * f : null;

    const valMaps = this.getLegendValueMap();
    const cfg = AppState.prefs.indConfig || DEFAULT_PREFS.indConfig;
    const muted = AppState.prefs.mutedInds || [];
    const indNames = {
      sma20: `SMA (${cfg.sma20?.period || 20})`,
      sma50: `SMA (${cfg.sma50?.period || 50})`,
      ema9: `EMA (${cfg.ema9?.period || 9})`,
      ema21: `EMA (${cfg.ema21?.period || 21})`,
      ema50: `EMA (${cfg.ema50?.period || 50})`,
      ema200: `EMA (${cfg.ema200?.period || 200})`,
      vwma20: `VWMA (${cfg.vwma20?.period || 20})`,
      hma20: `HMA (${cfg.hma20?.period || 20})`,
      ema_ribbon: 'EMA Ribbon (21)',
      mtf_ema: `MTF EMA (${cfg.mtf_ema?.mult || 4}x)`,
      vwap: 'VWAP',
      supertrend: 'Supertrend',
      bb: 'Bollinger Orta',
      keltner: 'Keltner Orta',
      donchian: 'Donchian Orta',
      rsi: `RSI (${cfg.rsi?.period || 14})`,
      rsi_ma: 'RSI EMA(14)',
      stochrsi: 'Stoch RSI %K',
      macd: 'MACD',
      cci: `CCI (${cfg.cci?.period || 20})`,
      atr: `ATR (${cfg.atr?.period || 14})`,
      willr: `Williams %R (${cfg.willr?.period || 14})`,
      mfi: `MFI (${cfg.mfi?.period || 14})`,
      cmf: `CMF (${cfg.cmf?.period || 20})`,
      roc: `ROC (${cfg.roc?.period || 12})`,
      obv: 'OBV',
      obv_ema: 'OBV EMA(20)',
      adx: `ADX (${cfg.adx?.period || 14})`,
      cvd: 'CVD',
      custom_formula: 'Pine Script (fx)'
    };

    const indRows = [];
    AppState.term.indicators.forEach(id => {
      if (muted.includes(id)) return;
      const v = valMaps[id]?.get(bar.time);
      if (v !== undefined) {
        const col = cfg[id]?.color || '#38bdf8';
        indRows.push(`
          <div class="dw-row">
            <span class="dw-row-lbl"><span class="dw-row-dot" style="background:${col};"></span>${escapeHtml(indNames[id] || id.toUpperCase())}</span>
            <span class="dw-row-val">${escapeHtml(String(v))}</span>
          </div>
        `);
      }
    });

    const isUp = bar.close >= bar.open;
    const chgCls = chgPct >= 0 ? 'positive' : 'negative';
    box.innerHTML = `
      <div class="dw-section">
        <div class="dw-section-title">${escapeHtml(AppState.term.symbol)} · ${escapeHtml(AppState.term.interval)} · Mum #${barIdx + 1}</div>
        <div class="dw-row"><span class="dw-row-lbl">Açılış (O)</span><span class="dw-row-val">${formatPrice(bar.open * f, dec)}</span></div>
        <div class="dw-row"><span class="dw-row-lbl">Yüksek (H)</span><span class="dw-row-val">${formatPrice(bar.high * f, dec)}</span></div>
        <div class="dw-row"><span class="dw-row-lbl">Düşük (L)</span><span class="dw-row-val">${formatPrice(bar.low * f, dec)}</span></div>
        <div class="dw-row"><span class="dw-row-lbl">Kapanış (C)</span><span class="dw-row-val ${isUp ? 'positive' : 'negative'}">${formatPrice(bar.close * f, dec)}</span></div>
        <div class="dw-row"><span class="dw-row-lbl">Değişim %</span><span class="dw-row-val ${chgCls}">${chgPct >= 0 ? '+' : ''}${chgPct.toFixed(2)}%</span></div>
        <div class="dw-row"><span class="dw-row-lbl">Gövde / Aralık</span><span class="dw-row-val">${bodyPct >= 0 ? '+' : ''}${bodyPct.toFixed(2)}% · ${rangePct.toFixed(2)}%</span></div>
        <div class="dw-row"><span class="dw-row-lbl">Hacim</span><span class="dw-row-val">${formatCompact(bar.volume)}</span></div>
        ${atrVal !== null ? `<div class="dw-row"><span class="dw-row-lbl">ATR (14)</span><span class="dw-row-val">${formatPrice(atrVal, dec)}</span></div>` : ''}
      </div>
      <div class="dw-section">
        <div class="dw-section-title">Aktif Göstergeler (${indRows.length})</div>
        ${indRows.join('') || '<div class="muted-tag" style="font-size:11px;">Sayısal değer üreten aktif gösterge yok.</div>'}
      </div>
    `;
  },

  getActiveWatchlistFolder() {
    const id = AppState.prefs?.activeWatchlistFolder || 'all';
    if (id === 'all') return null;
    const folders = Array.isArray(AppState.prefs?.watchlistFolders) ? AppState.prefs.watchlistFolders : [];
    return folders.find(f => f.id === id) || null;
  },

  getActiveWatchlistSymbols() {
    const folder = this.getActiveWatchlistFolder();
    return folder && Array.isArray(folder.symbols) ? folder.symbols : AppState.watchlist;
  },

  renderWatchlistFolderBar() {
    const sel = document.getElementById('wl-folder-select');
    const delBtn = document.getElementById('wl-folder-del-btn');
    if (!sel) return;
    const folders = Array.isArray(AppState.prefs?.watchlistFolders) ? AppState.prefs.watchlistFolders : [];
    let activeId = AppState.prefs?.activeWatchlistFolder || 'all';
    if (activeId !== 'all' && !folders.some(f => f.id === activeId)) {
      activeId = 'all';
      AppState.prefs.activeWatchlistFolder = 'all';
      savePrefs();
    }
    const opts = [
      `<option value="all" ${activeId === 'all' ? 'selected' : ''}>Tüm İzleme (${AppState.watchlist.length})</option>`,
      ...folders.map(f => {
        const cnt = Array.isArray(f.symbols) ? f.symbols.length : 0;
        return `<option value="${escapeHtml(f.id)}" ${activeId === f.id ? 'selected' : ''}>${escapeHtml(f.name)} (${cnt})</option>`;
      })
    ];
    sel.innerHTML = opts.join('');
    if (delBtn) delBtn.disabled = activeId === 'all';
  },

  setActiveWatchlistFolder(folderId) {
    AppState.prefs.activeWatchlistFolder = folderId || 'all';
    savePrefs();
    this.renderWatchlist();
  },

  addSymbolToActiveWatchlist(sym) {
    const clean = String(sym || '').trim().toUpperCase();
    if (!clean) return { added: false };
    const folder = this.getActiveWatchlistFolder();
    if (folder) {
      if (!Array.isArray(folder.symbols)) folder.symbols = [];
      if (!folder.symbols.includes(clean)) {
        folder.symbols.unshift(clean);
        if (!AppState.watchlist.includes(clean)) {
          AppState.watchlist.unshift(clean);
          saveJSON(STORAGE_KEYS.WATCHLIST, AppState.watchlist);
        }
        savePrefs();
        AccountManager.syncActiveFromBroker(true);
        this.renderWatchlist();
        this.syncSymbolStarBtn();
        return { added: true, folderName: folder.name };
      }
      return { added: false, folderName: folder.name };
    }
    if (!AppState.watchlist.includes(clean)) {
      AppState.watchlist.unshift(clean);
      saveJSON(STORAGE_KEYS.WATCHLIST, AppState.watchlist);
      AccountManager.syncActiveFromBroker(true);
      this.renderWatchlist();
      this.syncSymbolStarBtn();
      return { added: true, folderName: null };
    }
    return { added: false, folderName: null };
  },

  createWatchlistFolder(nameRaw) {
    const clean = String(nameRaw || '').trim().slice(0, 28);
    if (!clean) return false;
    if (!Array.isArray(AppState.prefs.watchlistFolders)) AppState.prefs.watchlistFolders = [];
    const id = 'wf_' + Date.now().toString(36);
    const seedSym = AppState.term.symbol || 'BTCUSDT';
    AppState.prefs.watchlistFolders.push({
      id,
      name: clean,
      symbols: [seedSym]
    });
    AppState.prefs.activeWatchlistFolder = id;
    savePrefs();
    this.renderWatchlist();
    showToast(`"${clean}" izleme listesi oluşturuldu.`, 'success');
    return true;
  },

  deleteActiveWatchlistFolder() {
    const folder = this.getActiveWatchlistFolder();
    if (!folder) {
      showToast('Ana izleme listesi silinemez.', 'info');
      return;
    }
    AppState.prefs.watchlistFolders = (AppState.prefs.watchlistFolders || []).filter(f => f.id !== folder.id);
    AppState.prefs.activeWatchlistFolder = 'all';
    savePrefs();
    this.renderWatchlist();
    showToast(`"${folder.name}" listesi silindi.`, 'info');
  },

  exportWatchlistTxt() {
    const folder = this.getActiveWatchlistFolder();
    const syms = this.getActiveWatchlistSymbols();
    if (!syms.length) {
      showToast('Dışa aktarılacak sembol bulunamadı.', 'info');
      return;
    }
    const lines = syms.map(sym => {
      const a = DataLayer.findAsset(sym);
      return a && a.exchange ? `${a.exchange}:${sym}` : sym;
    });
    const blob = new Blob([lines.join('\n') + '\n'], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const slug = (folder ? folder.id : 'tum-izleme').replace(/[^a-z0-9_-]/gi, '_');
    a.href = url;
    a.download = `apexchart-watchlist-${slug}.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast(`${syms.length} sembol TXT olarak dışa aktarıldı.`, 'success');
  },

  async importWatchlistFile(file) {
    if (!file) return;
    try {
      const text = await file.text();
      const tokens = String(text || '')
        .split(/[\r\n,;\t]+/)
        .map(s => s.trim())
        .filter(Boolean);
      const validAssets = new Set(DataLayer.getAllAssets().map(a => a.symbol.toUpperCase()));
      const candidates = [];
      tokens.forEach(tok => {
        if (tok.startsWith('#') || tok.startsWith('//')) return;
        const cleanTok = tok.replace(/^["']|["']$/g, '').trim();
        const afterColon = cleanTok.includes(':') ? cleanTok.split(':').pop().trim() : cleanTok;
        const sym = afterColon.toUpperCase();
        if (validAssets.has(sym) && !candidates.includes(sym)) {
          candidates.push(sym);
        }
      });
      if (!candidates.length) {
        showToast('Dosyada platformla eşleşen geçerli sembol bulunamadı.', 'error');
        return;
      }
      const folder = this.getActiveWatchlistFolder();
      let addedCount = 0;
      if (folder) {
        if (!Array.isArray(folder.symbols)) folder.symbols = [];
        candidates.forEach(sym => {
          if (!folder.symbols.includes(sym)) {
            folder.symbols.push(sym);
            addedCount += 1;
          }
          if (!AppState.watchlist.includes(sym)) AppState.watchlist.push(sym);
        });
        savePrefs();
        saveJSON(STORAGE_KEYS.WATCHLIST, AppState.watchlist);
      } else {
        candidates.forEach(sym => {
          if (!AppState.watchlist.includes(sym)) {
            AppState.watchlist.push(sym);
            addedCount += 1;
          }
        });
        saveJSON(STORAGE_KEYS.WATCHLIST, AppState.watchlist);
      }
      AccountManager.syncActiveFromBroker(true);
      this.renderWatchlist();
      this.syncSymbolStarBtn();
      showToast(`${addedCount} yeni sembol içe aktarıldı (${candidates.length} tanındı).`, 'success');
    } catch {
      showToast('TXT/CSV dosyası okunamadı.', 'error');
    }
  },

  setChartType(type) {
    const valid = ['candlestick', 'hollow', 'bar', 'highlow', 'line', 'stepline', 'area', 'baseline', 'heikin', 'renko', 'kagi', 'range', 'pnf', 'linebreak'];
    if (!valid.includes(type)) return;
    AppState.term.chartType = type;
    const sel = document.getElementById('chart-type-select');
    if (sel) sel.value = type;
    this.syncActiveTabMeta();
    this.renderChartTabs();
    this.rebuildSeries();
  },

  renderWatchlist() {
    this.renderWatchlistFolderBar();
    const box = document.getElementById('watchlist-items');
    if (!box) return;
    const activeSym = AppState.term.symbol;
    const filter = AppState.wlFlagFilter || 'all';
    const listSyms = this.getActiveWatchlistSymbols();
    const assetsMap = {};
    listSyms.forEach(sym => {
      const a = DataLayer.findAsset(sym);
      if (a) assetsMap[sym] = a;
    });
    const filtered = filterWatchlistSymbols(listSyms, assetsMap, {
      query: AppState.wlSearch || '',
      flagFilter: filter,
      flags: AppState.watchlistFlags || {},
      sort: AppState.wlSort || 'default'
    });
    const badgeEl = document.getElementById('wl-count-badge');
    if (badgeEl) badgeEl.textContent = `${filtered.length}/${listSyms.length}`;

    const groups = [
      { key: 'crypto', label: 'KRİPTO' },
      { key: 'indices', label: 'ENDEKSLER' },
      { key: 'stocks', label: 'HİSSELER' },
      { key: 'forex', label: 'FOREX' },
      { key: 'commodities', label: 'EMTİA' },
      { key: 'futures', label: 'VADELİ' },
      { key: 'bonds', label: 'TAHVİL' },
      { key: 'etf', label: 'ETF' }
    ];

    let html = '';
    if (AppState.wlSort && AppState.wlSort !== 'default') {
      html = filtered.map(sym => {
        const a = assetsMap[sym] || DataLayer.findAsset(sym);
        if (!a) return '';
        const cls = a.changePct >= 0 ? 'positive' : 'negative';
        const flag = AppState.watchlistFlags[a.symbol] || 'none';
        const momW = Math.min(100, Math.max(12, Math.abs(a.changePct) * 18));
        const momCol = a.changePct >= 0 ? 'var(--up)' : 'var(--down)';
        return `
          <div class="wl-row ${a.symbol === activeSym ? 'active' : ''}" data-wl-sym="${a.symbol}">
            <div style="display:flex;align-items:center;gap:6px;min-width:0;">
              <span class="wl-flag" data-flag="${flag}" data-wl-flag="${a.symbol}" title="Bayrak rengini değiştir"></span>
              <div style="min-width:0;flex:1;">
                <div style="font-weight:700;font-size:12px;">${a.symbol}</div>
                <div class="muted-tag" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:10px;">${a.exchange}</div>
                <div class="wl-mini-mom"><span style="width:${momW.toFixed(0)}%;background:${momCol};"></span></div>
              </div>
            </div>
            <span class="mono" style="font-weight:600;text-align:right;font-size:12px;">${formatPrice(a.price, a.decimals)}</span>
            <span class="mono ${cls}" style="font-size:11.5px;text-align:right;">${a.changePct >= 0 ? '+' : ''}${a.changePct.toFixed(2)}%</span>
            <div style="display:flex;align-items:center;gap:2px;justify-content:flex-end;">
              <button type="button" class="wl-quick-trade trading-only" data-wl-trade="${a.symbol}" title="Hızlı Emir Aç">⚡</button>
              <button type="button" class="wl-del" data-wl-del="${a.symbol}" title="Listeden çıkar">✕</button>
            </div>
          </div>
        `;
      }).join('');
    } else {
      groups.forEach(g => {
        const syms = filtered.filter(sym => {
          const a = assetsMap[sym] || DataLayer.findAsset(sym);
          return a && a.category === g.key;
        });
        if (!syms.length) return;
        const collapsed = Boolean(AppState.wlCollapsedGroups[g.key]);
        html += `
          <button type="button" class="wl-group-hdr ${collapsed ? 'collapsed' : ''}" data-wl-grp="${g.key}">
            <span style="display:inline-flex;align-items:center;gap:6px;">
              <span class="wl-caret">▾</span>
              <span>${g.label}</span>
            </span>
            <span class="mono">${syms.length}</span>
          </button>
        `;
        if (!collapsed) {
          html += syms.map(sym => {
            const a = assetsMap[sym] || DataLayer.findAsset(sym);
            if (!a) return '';
            const cls = a.changePct >= 0 ? 'positive' : 'negative';
            const flag = AppState.watchlistFlags[a.symbol] || 'none';
            const momW = Math.min(100, Math.max(12, Math.abs(a.changePct) * 18));
            const momCol = a.changePct >= 0 ? 'var(--up)' : 'var(--down)';
            return `
              <div class="wl-row ${a.symbol === activeSym ? 'active' : ''}" data-wl-sym="${a.symbol}">
                <div style="display:flex;align-items:center;gap:6px;min-width:0;">
                  <span class="wl-flag" data-flag="${flag}" data-wl-flag="${a.symbol}" title="Bayrak rengini değiştir"></span>
                  <div style="min-width:0;flex:1;">
                    <div style="font-weight:700;font-size:12px;">${a.symbol}</div>
                    <div class="muted-tag" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:10px;">${a.exchange}</div>
                    <div class="wl-mini-mom"><span style="width:${momW.toFixed(0)}%;background:${momCol};"></span></div>
                  </div>
                </div>
                <span class="mono" style="font-weight:600;text-align:right;font-size:12px;">${formatPrice(a.price, a.decimals)}</span>
                <span class="mono ${cls}" style="font-size:11.5px;text-align:right;">${a.changePct >= 0 ? '+' : ''}${a.changePct.toFixed(2)}%</span>
                <div style="display:flex;align-items:center;gap:2px;justify-content:flex-end;">
                  <button type="button" class="wl-move-btn" data-wl-move="${a.symbol}" data-wl-dir="-1" title="Yukarı taşı">▲</button>
                  <button type="button" class="wl-move-btn" data-wl-move="${a.symbol}" data-wl-dir="1" title="Aşağı taşı">▼</button>
                  <button type="button" class="wl-quick-trade trading-only" data-wl-trade="${a.symbol}" title="Hızlı Emir Aç">⚡</button>
                  <button type="button" class="wl-del" data-wl-del="${a.symbol}" title="Listeden çıkar">✕</button>
                </div>
              </div>
            `;
          }).join('');
        }
      });
    }

    box.innerHTML = html || '<div class="empty-state" style="padding:24px 12px;">Eşleşen sembol bulunamadı.</div>';

    const breadthEl = document.getElementById('wl-breadth-summary');
    if (breadthEl) {
      let upCnt = 0;
      let downCnt = 0;
      let sumPct = 0;
      filtered.forEach(sym => {
        const a = assetsMap[sym] || DataLayer.findAsset(sym);
        if (!a) return;
        const chg = Number(a.changePct || 0);
        if (chg >= 0) upCnt += 1;
        else downCnt += 1;
        sumPct += chg;
      });
      const tot = upCnt + downCnt;
      const avgPct = tot ? sumPct / tot : 0;
      const upRatio = tot ? Math.round((upCnt / tot) * 100) : 50;
      const avgCls = avgPct >= 0 ? 'positive' : 'negative';
      breadthEl.innerHTML = tot ? `
        <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
          <span><strong class="positive">▲ ${upCnt}</strong> · <strong class="negative">▼ ${downCnt}</strong> (${tot})</span>
          <span class="mono ${avgCls}">Ort. ${avgPct >= 0 ? '+' : ''}${avgPct.toFixed(2)}%</span>
        </div>
        <div class="wl-breadth-track"><div class="wl-breadth-up" style="width:${upRatio}%"></div></div>
      ` : '';
    }

    box.querySelectorAll('[data-wl-grp]').forEach(btn => {
      btn.addEventListener('click', () => {
        const k = btn.getAttribute('data-wl-grp');
        AppState.wlCollapsedGroups[k] = !AppState.wlCollapsedGroups[k];
        this.renderWatchlist();
      });
    });

    const flagCycle = ['none', 'red', 'blue', 'green', 'amber'];
    box.querySelectorAll('[data-wl-flag]').forEach(el => {
      el.addEventListener('click', e => {
        e.stopPropagation();
        const sym = el.getAttribute('data-wl-flag');
        const cur = AppState.watchlistFlags[sym] || 'none';
        const next = flagCycle[(flagCycle.indexOf(cur) + 1) % flagCycle.length];
        if (next === 'none') delete AppState.watchlistFlags[sym];
        else AppState.watchlistFlags[sym] = next;
        saveJSON(STORAGE_KEYS.WL_FLAGS, AppState.watchlistFlags);
        this.renderWatchlist();
      });
    });

    box.querySelectorAll('.wl-row').forEach(row => {
      row.addEventListener('click', e => {
        if (e.target.closest('.wl-del') || e.target.closest('.wl-quick-trade') || e.target.closest('[data-wl-flag]') || e.target.closest('[data-wl-move]')) return;
        AppState.term.symbol = row.getAttribute('data-wl-sym');
        this.loadActiveSymbol();
      });
    });
    box.querySelectorAll('[data-wl-move]').forEach(btn => {
      btn.addEventListener('click', e => {
        e.stopPropagation();
        this.moveWatchlistSymbol(btn.getAttribute('data-wl-move'), Number(btn.getAttribute('data-wl-dir')));
      });
    });
    box.querySelectorAll('[data-wl-trade]').forEach(btn => {
      btn.addEventListener('click', e => {
        e.stopPropagation();
        if (!FEATURE_FLAGS.SHOW_TRADING) return;
        const sym = btn.getAttribute('data-wl-trade');
        AppState.term.symbol = sym;
        this.loadActiveSymbol();
        this.setRightRailTab('trade', false);
      });
    });
    box.querySelectorAll('.wl-del').forEach(btn => {
      btn.addEventListener('click', e => {
        e.stopPropagation();
        const sym = btn.getAttribute('data-wl-del');
        const folder = this.getActiveWatchlistFolder();
        if (folder) {
          folder.symbols = (folder.symbols || []).filter(s => s !== sym);
          savePrefs();
        } else {
          AppState.watchlist = AppState.watchlist.filter(s => s !== sym);
          saveJSON(STORAGE_KEYS.WATCHLIST, AppState.watchlist);
        }
        AccountManager.syncActiveFromBroker(true);
        this.renderWatchlist();
        this.syncSymbolStarBtn();
      });
    });
  },

  moveWatchlistSymbol(sym, dir) {
    const clean = String(sym || '').trim().toUpperCase();
    const step = dir < 0 ? -1 : 1;
    const folder = this.getActiveWatchlistFolder();
    const arr = folder && Array.isArray(folder.symbols) ? folder.symbols : AppState.watchlist;
    const idx = arr.indexOf(clean);
    if (idx < 0) return;
    const cat = DataLayer.findAsset(clean)?.category;
    let swapIdx = -1;
    for (let i = idx + step; i >= 0 && i < arr.length; i += step) {
      if (!cat || DataLayer.findAsset(arr[i])?.category === cat) {
        swapIdx = i;
        break;
      }
    }
    if (swapIdx < 0) return;
    [arr[idx], arr[swapIdx]] = [arr[swapIdx], arr[idx]];
    if (folder) savePrefs();
    else saveJSON(STORAGE_KEYS.WATCHLIST, AppState.watchlist);
    this.renderWatchlist();
  },

  renderSymbolDetail(asset) {
    const card = document.getElementById('symbol-detail-card');
    if (!card) return;
    if (!asset) asset = DataLayer.findAsset(AppState.term.symbol);
    if (!asset) return;
    const lastBar = AppState.term.bars.length ? AppState.term.bars[AppState.term.bars.length - 1] : null;
    const liveEntry = asset.isLive ? DataLayer.liveCryptoMap[asset.symbol] : null;
    const px = (liveEntry && liveEntry.price) ? liveEntry.price : (lastBar ? lastBar.close : asset.price);
    const cls = asset.changePct >= 0 ? 'positive' : 'negative';
    const avgVol = asset.volume * 1.08;
    const ratio = Math.min(100, Math.max(12, Math.round((asset.volume / (avgVol * 1.4)) * 100)));
    const idea = DataLayer.IDEAS_AND_NEWS.find(i => i.symbol === asset.symbol) || DataLayer.IDEAS_AND_NEWS[0];
    const statusTxt = asset.isLive ? 'Piyasa açık · 7/24' : 'Örnek veri · Seans dışı';

    const lo = asset.low || px * 0.985;
    const hi = asset.high || px * 1.015;
    const span = Math.max(1e-9, hi - lo);
    const rangePos = Math.min(98, Math.max(2, Math.round(((px - lo) / span) * 100)));
    const gauge = computeTechnicalGauge(AppState.term.bars);

    card.innerHTML = `
      <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:8px;">
        <div>
          <div style="display:flex;align-items:center;gap:6px;">
            <strong style="font-size:15px;">${asset.symbol}</strong>
            <span class="muted-tag">${asset.exchange}</span>
          </div>
          <div class="muted-tag" style="margin-top:2px;">${escapeHtml(asset.name)}</div>
        </div>
        <button type="button" id="sd-open-trade" class="btn btn-secondary trading-only" style="padding:3px 9px;font-size:11px;">Emir Aç</button>
      </div>
      <div class="sd-price-row">
        <span class="sd-big-price mono">${formatPrice(px, asset.decimals)}</span>
        <span class="mono ${cls}" style="font-size:12.5px;font-weight:700;">${formatPct(asset.changePct)}</span>
      </div>
      <div style="display:flex;align-items:center;gap:6px;margin-top:4px;font-size:11px;color:var(--text-muted);">
        <span style="width:6px;height:6px;border-radius:50%;background:${asset.isLive ? 'var(--up)' : 'var(--amber)'};display:inline-block;"></span>
        <span>${statusTxt}</span>
      </div>

      <div style="margin-top:5px;">
        <div style="display:flex;justify-content:space-between;font-size:10.5px;" class="muted-tag mono">
          <span>24s Düşük: ${formatPrice(lo, asset.decimals)}</span>
          <span>Yüksek: ${formatPrice(hi, asset.decimals)}</span>
        </div>
        <div class="range-meter-bar" title="24s Fiyat Konumu (%${rangePos})">
          <span class="range-meter-dot" style="left:${rangePos}%;"></span>
        </div>
      </div>

      <div class="sd-metrics">
        <div><span class="muted-tag" style="display:block;">24s Hacim</span><strong class="mono">${formatCompact(asset.volume)}</strong></div>
        <div style="text-align:right;"><span class="muted-tag" style="display:block;">Ort. Hacim (30G)</span><strong class="mono">${formatCompact(avgVol)}</strong></div>
      </div>
      <div class="vol-compare-bar"><span style="width:${ratio}%;"></span></div>

      <div class="tech-gauge-card">
        <div style="display:flex;align-items:center;justify-content:space-between;font-size:11px;">
          <span style="font-weight:700;">Teknik Özet (RSI/MACD/MA)</span>
          <span class="sig-badge ${gauge.cls}">${gauge.label}</span>
        </div>
        <div class="tech-gauge-arc-wrap">
          <svg width="132" height="62" viewBox="0 0 144 76" aria-label="Teknik Sinyal Kadranı">
            <path d="M 16 68 A 56 56 0 0 1 48 18" fill="none" stroke="#f23645" stroke-width="8" stroke-linecap="round" opacity="0.85" />
            <path d="M 52 16 A 56 56 0 0 1 92 16" fill="none" stroke="#94a3b8" stroke-width="8" stroke-linecap="round" opacity="0.65" />
            <path d="M 96 18 A 56 56 0 0 1 128 68" fill="none" stroke="#089981" stroke-width="8" stroke-linecap="round" opacity="0.85" />
            <g transform="rotate(${gauge.needleDeg} 72 68)">
              <line x1="72" y1="68" x2="72" y2="20" stroke="var(--text-primary)" stroke-width="2.4" stroke-linecap="round" />
            </g>
            <circle cx="72" cy="68" r="4.5" fill="var(--accent)" />
          </svg>
        </div>
        <div class="tech-gauge-counts mono">
          <div><span class="negative" style="font-weight:700;">${gauge.sell}</span> <span class="muted-tag">Sat</span></div>
          <div><span style="font-weight:700;">${gauge.neutral}</span> <span class="muted-tag">Nötr</span></div>
          <div><span class="positive" style="font-weight:700;">${gauge.buy}</span> <span class="muted-tag">Al</span></div>
        </div>
      </div>

      ${idea ? `
        <button type="button" id="sd-news-btn" class="sd-news-box" style="padding:6px 8px;margin-top:2px;">
          <div class="muted-tag" style="margin-bottom:2px;font-size:10px;">İlgili Haber · ${escapeHtml(idea.time)}</div>
          <div style="font-weight:600;line-height:1.3;font-size:11px;color:var(--text-primary);">${escapeHtml(idea.title)}</div>
        </button>
      ` : ''}
    `;

    document.getElementById('sd-open-trade')?.addEventListener('click', () => {
      if (!FEATURE_FLAGS.SHOW_TRADING) return;
      this.setRightRailTab('trade', false);
    });
    document.getElementById('sd-news-btn')?.addEventListener('click', () => {
      if (!idea) return;
      document.getElementById('idea-modal-meta').textContent = `${idea.category} · ${idea.source} · ${idea.time} · örnek veri`;
      document.getElementById('idea-modal-heading').textContent = idea.title;
      document.getElementById('idea-modal-body').textContent = idea.body;
      document.getElementById('idea-open-chart-btn').onclick = () => {
        AppActions.closeModal?.('idea-modal');
        AppActions.openSymbolInChart?.(idea.symbol);
      };
      AppActions.openModal?.('idea-modal');
    });
  },

  renderDockCalendar() {
    const box = document.getElementById('dock-calendar-list');
    if (!box) return;
    const markerBtn = document.getElementById('btn-cal-chart-markers');
    if (markerBtn) markerBtn.classList.toggle('active', Boolean(AppState.prefs?.calChartMarkers));
    const now = new Date();
    const nowMins = now.getHours() * 60 + now.getMinutes();
    box.innerHTML = DataLayer.ECONOMIC_CALENDAR.map(ev => {
      const impCol = ev.impact === 'high' ? 'var(--down)' : ev.impact === 'med' ? 'var(--amber)' : 'var(--text-muted)';
      const impLbl = ev.impact === 'high' ? 'Yüksek' : ev.impact === 'med' ? 'Orta' : 'Düşük';
      const [hh, mm] = String(ev.time || '12:00').split(':').map(Number);
      const evMins = (hh || 0) * 60 + (mm || 0);
      const diff = evMins - nowMins;
      const cntTxt = diff > 0 ? `⏱ ${Math.floor(diff / 60)}sa ${diff % 60}dk` : '✓ Açıklandı';
      const surp = computeCalendarSurprise(ev);
      const deltaChip = `<span class="cal-surprise-pill ${surp.pillClass}" style="margin-left:4px;">${escapeHtml(surp.label)}</span>`;
      return `
        <div style="padding:9px 10px;border-radius:8px;border:1px solid var(--border-hairline);background:var(--bg-elevated);">
          <div style="display:flex;justify-content:space-between;font-size:11px;margin-bottom:4px;">
            <span class="mono" style="font-weight:700;">${ev.time} TSI · ${ev.currency}</span>
            <span class="mono" style="font-size:10px;color:${diff > 0 ? 'var(--accent)' : 'var(--text-muted)'};">${cntTxt}</span>
            <span style="color:${impCol};font-weight:700;">${impLbl}</span>
          </div>
          <div style="font-size:12px;font-weight:600;line-height:1.35;margin-bottom:4px;">${escapeHtml(ev.event)} ${deltaChip}</div>
          <div class="mono muted-tag">Gerçek: ${ev.actual} · Beklenti: ${ev.forecast} · Önc: ${ev.previous}</div>
        </div>
      `;
    }).join('');
  },

  renderDockNews() {
    const box = document.getElementById('dock-news-list');
    if (!box) return;
    box.innerHTML = DataLayer.IDEAS_AND_NEWS.map(item => `
      <button type="button" class="sd-news-box" data-dock-idea="${item.id}" style="margin-top:0;">
        <div class="muted-tag" style="display:flex;justify-content:space-between;margin-bottom:4px;">
          <span>${escapeHtml(item.category)} · ${item.symbol}</span>
          <span>${escapeHtml(item.time)}</span>
        </div>
        <div style="font-weight:700;font-size:12px;line-height:1.35;color:var(--text-primary);">${escapeHtml(item.title)}</div>
      </button>
    `).join('');

    box.querySelectorAll('[data-dock-idea]').forEach(btn => {
      btn.addEventListener('click', () => {
        const found = DataLayer.IDEAS_AND_NEWS.find(x => x.id === btn.getAttribute('data-dock-idea'));
        if (!found) return;
        document.getElementById('idea-modal-meta').textContent = `${found.category} · ${found.source} · ${found.time} · örnek veri`;
        document.getElementById('idea-modal-heading').textContent = found.title;
        document.getElementById('idea-modal-body').textContent = found.body;
        document.getElementById('idea-open-chart-btn').onclick = () => {
          AppActions.closeModal?.('idea-modal');
          AppActions.openSymbolInChart?.(found.symbol);
        };
        AppActions.openModal?.('idea-modal');
      });
    });
  },

  renderOrderBook() {
    const asset = DataLayer.findAsset(AppState.term.symbol);
    const { asks, bids } = AppState.term.orderBook;
    const mult = Math.max(1, Number(AppState.obTickMult) || 1);
    const isCum = Boolean(AppState.obCumulative);
    const baseTick = Math.pow(10, -(asset.decimals || 2));
    const grouped = groupOrderBookLevels(asks, bids, mult > 1 ? baseTick * mult : 0, isCum);
    const shownAsks = [...grouped.asks].slice(0, 7).reverse();
    const shownBids = grouped.bids.slice(0, 7);
    const allQtys = [...shownAsks.map(x => x.displayQty), ...shownBids.map(x => x.displayQty)];
    const maxQty = Math.max(1, ...allQtys);
    const rawAvgQty = [...shownAsks, ...shownBids].reduce((s, x) => s + x.qty, 0) / Math.max(1, shownAsks.length + shownBids.length);

    const sumBids = bids.reduce((s, b) => s + (b.qty || 0), 0);
    const sumAsks = asks.reduce((s, a) => s + (a.qty || 0), 0);
    const totalDepth = Math.max(1e-9, sumBids + sumAsks);
    const bidPct = Math.round((sumBids / totalDepth) * 100);
    const askPct = 100 - bidPct;
    const bidLbl = document.getElementById('ob-imb-bid-lbl');
    const askLbl = document.getElementById('ob-imb-ask-lbl');
    const bidBar = document.getElementById('ob-imb-bid-bar');
    const askBar = document.getElementById('ob-imb-ask-bar');
    if (bidLbl) bidLbl.textContent = `Alış %${bidPct}`;
    if (askLbl) askLbl.textContent = `Satış %${askPct}`;
    if (bidBar) bidBar.style.width = bidPct + '%';
    if (askBar) askBar.style.width = askPct + '%';

    document.getElementById('ob-asks').innerHTML = shownAsks.map(x => {
      const pct = Math.min(100, (x.displayQty / maxQty) * 100);
      const isWhale = x.qty >= rawAvgQty * 2.2;
      return `
        <div class="ob-row ${isWhale ? 'tv2-whale-row' : ''}" data-ob-price="${x.price}" title="Tıkla: Fiyatı panoya kopyala${isWhale ? ' · Balina Emri' : ''}">
          <div class="ob-depth-bar ask" style="width:${pct.toFixed(0)}%;"></div>
          <span class="negative">${formatPrice(x.price, asset.decimals)}${isWhale ? '<span class="tv2-whale-tag">🐋</span>' : ''}</span>
          <span>${x.displayQty.toFixed(3)}</span>
          <span style="color:var(--text-secondary);">${formatCompact(x.price * x.displayQty)}</span>
        </div>
      `;
    }).join('');

    document.getElementById('ob-bids').innerHTML = shownBids.map(x => {
      const pct = Math.min(100, (x.displayQty / maxQty) * 100);
      const isWhale = x.qty >= rawAvgQty * 2.2;
      return `
        <div class="ob-row ${isWhale ? 'tv2-whale-row' : ''}" data-ob-price="${x.price}" title="Tıkla: Fiyatı panoya kopyala${isWhale ? ' · Balina Emri' : ''}">
          <div class="ob-depth-bar bid" style="width:${pct.toFixed(0)}%;"></div>
          <span class="positive">${formatPrice(x.price, asset.decimals)}${isWhale ? '<span class="tv2-whale-tag">🐋</span>' : ''}</span>
          <span>${x.displayQty.toFixed(3)}</span>
          <span style="color:var(--text-secondary);">${formatCompact(x.price * x.displayQty)}</span>
        </div>
      `;
    }).join('');

    const bestAsk = asks[0] ? asks[0].price : asset.price;
    const bestBid = bids[0] ? bids[0].price : asset.price;
    const spread = Math.max(0, bestAsk - bestBid);
    const spreadPct = bestBid > 0 ? (spread / bestBid) * 100 : 0;
    document.getElementById('ob-mid-price').textContent = formatPrice(bestBid, asset.decimals);
    document.getElementById('ob-spread-val').textContent = `Spread: ${formatPrice(spread, asset.decimals)} (%${spreadPct.toFixed(2)})`;
    this.updateQuickTradePrices(asset);

    if (AppState.term.obTab === 'depth') {
      this.renderDepthChart();
    }
    if (AppState.term.obTab === 'dom') {
      this.renderDOMLadder();
    }
  },

  renderDOMLadder() {
    const box = document.getElementById('ob-dom-view');
    if (!box) return;
    const asset = DataLayer.findAsset(AppState.term.symbol);
    const dec = asset ? asset.decimals : 2;
    const { asks, bids } = AppState.term.orderBook;
    const shownAsks = [...asks].slice(0, 7).reverse();
    const shownBids = bids.slice(0, 7);
    const allLevels = [...shownAsks, ...shownBids];
    const maxQty = Math.max(1, ...allLevels.map(x => x.qty));
    const avgQty = allLevels.reduce((s, x) => s + (x.qty || 0), 0) / Math.max(1, allLevels.length);
    const mult = Number(AppState.domWhaleMult) || 2.0;
    const whaleMin = avgQty * mult;

    const rows = [];
    shownAsks.forEach(a => {
      const pct = Math.min(100, (a.qty / maxQty) * 100);
      const isWhale = a.qty >= whaleMin;
      rows.push(`
        <div class="tv3-dom-row ${isWhale ? 'whale' : ''}" data-dom-price="${a.price}" data-dom-side="sell" title="Tıkla: Fiyatı kopyala / emre aktar${isWhale ? ' · 🐋 Balina Duvarı' : ''}">
          <div class="tv3-dom-cell">—</div>
          <div class="tv3-dom-px negative">${formatPrice(a.price, dec)}</div>
          <div class="tv3-dom-cell"><span class="tv3-dom-bar ask" style="width:${pct.toFixed(0)}%;"></span><span style="position:relative;">${isWhale ? '🐋 ' : ''}${a.qty.toFixed(2)}</span></div>
        </div>
      `);
    });
    const mid = asks[0] && bids[0] ? (asks[0].price + bids[0].price) / 2 : asset.price;
    const domSpread = asks[0] && bids[0] ? Math.max(0, asks[0].price - bids[0].price) : 0;
    const domSpreadPct = mid > 0 ? (domSpread / mid) * 100 : 0;
    rows.push(`<div class="tv3-dom-mid mono">ORTA: ${formatPrice(mid, dec)} · Spread ${formatPrice(domSpread, dec)} (%${domSpreadPct.toFixed(3)})</div>`);
    shownBids.forEach(b => {
      const pct = Math.min(100, (b.qty / maxQty) * 100);
      const isWhale = b.qty >= whaleMin;
      rows.push(`
        <div class="tv3-dom-row ${isWhale ? 'whale' : ''}" data-dom-price="${b.price}" data-dom-side="buy" title="Tıkla: Fiyatı kopyala / emre aktar${isWhale ? ' · 🐋 Balina Duvarı' : ''}">
          <div class="tv3-dom-cell"><span class="tv3-dom-bar bid" style="width:${pct.toFixed(0)}%;"></span><span style="position:relative;">${isWhale ? '🐋 ' : ''}${b.qty.toFixed(2)}</span></div>
          <div class="tv3-dom-px positive">${formatPrice(b.price, dec)}</div>
          <div class="tv3-dom-cell">—</div>
        </div>
      `);
    });
    box.innerHTML = `
      <div class="tv3-dom-toolbar">
        <span>Balina Eşiği: <strong class="mono">${mult.toFixed(1)}×</strong></span>
        <select id="dom-whale-mult" class="term-select" style="padding:1px 5px;font-size:10.5px;height:21px;" aria-label="DOM Balina Çarpanı">
          <option value="1.5" ${mult === 1.5 ? 'selected' : ''}>1.5×</option>
          <option value="2" ${mult === 2 ? 'selected' : ''}>2.0×</option>
          <option value="3" ${mult === 3 ? 'selected' : ''}>3.0×</option>
        </select>
      </div>
      <div class="tv3-dom-head mono"><span>ALIŞ HACİM</span><span>FİYAT MERDİVENİ</span><span>SATIŞ HACİM</span></div>
      ${rows.join('')}
    `;
    box.querySelector('#dom-whale-mult')?.addEventListener('change', e => {
      AppState.domWhaleMult = Number(e.target.value) || 2;
      this.renderDOMLadder();
    });
    box.querySelectorAll('[data-dom-price]').forEach(row => {
      row.addEventListener('click', e => {
        const px = Number(parseFloat(row.getAttribute('data-dom-price')).toFixed(dec));
        if (!FEATURE_FLAGS.SHOW_TRADING) {
          try { navigator.clipboard?.writeText(String(px)).catch(() => {}); } catch {}
          showToast(`Fiyat panoya kopyalandı: ${formatPrice(px, dec)}`, 'info');
          return;
        }
        const side = row.getAttribute('data-dom-side') === 'sell' ? 'sell' : 'buy';
        AppState.term.rightTicket.side = side;
        AppState.term.rightTicket.type = 'limit';
        const rtPx = document.getElementById('rt-price');
        if (rtPx) rtPx.value = px;
        document.getElementById('order-type-sel').value = 'limit';
        document.getElementById('ord-entry').value = px;
        PaperBroker.updateRightTicketUI();
        if (e.altKey) {
          PaperBroker.submitRightTicket();
          showToast(`DOM Hızlı Limit ${side.toUpperCase()} (${formatPrice(px, dec)}) gönderildi.`, 'success');
        } else {
          this.setRightRailTab('trade', false);
          showToast(`DOM Fiyatı ${formatPrice(px, dec)} emir biletine aktarıldı.`, 'info');
        }
      });
    });
  },

  renderPulseDock(pushToastFlag = false) {
    const box = document.getElementById('dock-pulse-content');
    if (!box) return;
    const items = SignalPulseEngine.scanAssets(true);
    if (!items.length) {
      box.innerHTML = '<div class="empty-state" style="padding:20px 10px;">Şu anda belirgin bir teknik sinyal eşiği tespit edilmedi.</div>';
      return;
    }
    box.innerHTML = items.map(it => {
      const cls = it.dir === 'up' ? 'positive' : it.dir === 'down' ? 'negative' : '';
      return `
        <button type="button" class="pulse-stream-card" data-pulse-sym="${it.symbol}">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <strong style="font-size:12.5px;">${it.symbol}</strong>
            <span class="mono ${cls}" style="font-size:11.5px;font-weight:700;">${formatPct(it.changePct)}</span>
          </div>
          <div style="font-size:11.5px;color:var(--text-secondary);text-align:left;margin-top:3px;">${escapeHtml(it.tag)}</div>
          <div style="display:flex;justify-content:space-between;margin-top:5px;" class="muted-tag mono">
            <span>RVOL ${it.rvol.toFixed(2)}x</span>
            <span>Skor ${it.ratingScore}/100</span>
          </div>
        </button>
      `;
    }).join('');
    box.querySelectorAll('[data-pulse-sym]').forEach(btn => {
      btn.addEventListener('click', () => {
        AppState.term.symbol = btn.getAttribute('data-pulse-sym');
        this.loadActiveSymbol();
      });
    });
    if (pushToastFlag) showToast(`${items.length} aktif piyasa sinyali tarandı.`, 'info');
  },

  renderDepthChart() {
    const svg = document.getElementById('depth-svg');
    const summaryEl = document.getElementById('depth-summary');
    if (!svg) return;
    const { asks, bids } = AppState.term.orderBook;
    if (!asks.length || !bids.length) {
      svg.innerHTML = '';
      if (summaryEl) summaryEl.textContent = '--';
      return;
    }
    const sortedBids = [...bids].sort((a, b) => b.price - a.price);
    const sortedAsks = [...asks].sort((a, b) => a.price - b.price);

    let cumBid = 0;
    const bidPts = sortedBids.map(b => { cumBid += b.qty; return { price: b.price, cum: cumBid }; }).reverse();
    let cumAsk = 0;
    const askPts = sortedAsks.map(a => { cumAsk += a.qty; return { price: a.price, cum: cumAsk }; });

    const maxCum = Math.max(1, cumBid, cumAsk);
    const W = 280, H = 165;
    const midX = W / 2;
    const asset = DataLayer.findAsset(AppState.term.symbol);
    const dec = asset ? asset.decimals : 2;
    const bestBidPx = sortedBids[0]?.price || asset.price;
    const bestAskPx = sortedAsks[0]?.price || asset.price;
    const midPx = (bestBidPx + bestAskPx) / 2;

    const bidCoords = bidPts.map((pt, i) => {
      const x = (i / Math.max(1, bidPts.length - 1)) * (midX - 6);
      const y = H - 18 - (pt.cum / maxCum) * (H - 32);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    });
    const bidPoly = `0,${H - 18} ${bidCoords.join(' ')} ${(midX - 6).toFixed(1)},${H - 18}`;

    const askCoords = askPts.map((pt, i) => {
      const x = midX + 6 + (i / Math.max(1, askPts.length - 1)) * (midX - 6);
      const y = H - 18 - (pt.cum / maxCum) * (H - 32);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    });
    const askPoly = `${(midX + 6).toFixed(1)},${H - 18} ${askCoords.join(' ')} ${W},${H - 18}`;

    svg.innerHTML = `
      ${[0.25, 0.5, 0.75].map(f => {
        const gy = H - 18 - f * (H - 32);
        return `<line x1="0" y1="${gy.toFixed(1)}" x2="${W}" y2="${gy.toFixed(1)}" stroke="var(--border-hairline)" stroke-dasharray="2 3" />`;
      }).join('')}
      <polygon points="${bidPoly}" fill="rgba(8,153,129,0.28)" />
      <polyline points="${bidCoords.join(' ')}" fill="none" stroke="#089981" stroke-width="2" />
      <polygon points="${askPoly}" fill="rgba(242,54,69,0.28)" />
      <polyline points="${askCoords.join(' ')}" fill="none" stroke="#f23645" stroke-width="2" />
      <line x1="${midX}" y1="4" x2="${midX}" y2="${H - 16}" stroke="var(--border-strong)" stroke-dasharray="3 3" />
      <text x="4" y="${H - 4}" fill="var(--up)" font-size="8.5" font-family="JetBrains Mono" font-weight="700">${formatPrice(bestBidPx, dec)}</text>
      <text x="${midX}" y="${H - 4}" text-anchor="middle" fill="var(--text-muted)" font-size="8.5" font-family="JetBrains Mono">${formatPrice(midPx, dec)}</text>
      <text x="${W - 4}" y="${H - 4}" text-anchor="end" fill="var(--down)" font-size="8.5" font-family="JetBrains Mono" font-weight="700">${formatPrice(bestAskPx, dec)}</text>
    `;
    if (summaryEl) {
      summaryEl.textContent = `Alış: ${cumBid.toFixed(2)} · Satış: ${cumAsk.toFixed(2)}`;
    }
  },

  renderTrades() {
    const asset = DataLayer.findAsset(AppState.term.symbol);
    const list = AppState.term.recentTrades.slice(0, 20);
    document.getElementById('ob-trades-list').innerHTML = list.map(t => {
      const tm = new Date(t.time).toLocaleTimeString('tr-TR', { hour12: false });
      return `
        <div class="ob-row">
          <span class="${t.isSell ? 'negative' : 'positive'}">${formatPrice(t.price, asset.decimals)}</span>
          <span>${t.qty.toFixed(3)}</span>
          <span style="color:var(--text-muted);">${tm}</span>
        </div>
      `;
    }).join('');
  },

  computeICTOpenLevels(bars) {
    if (!Array.isArray(bars) || !bars.length) return null;
    const last = bars[bars.length - 1];
    const lastDate = new Date((last.time || 0) * 1000);
    const dayKey = lastDate.toISOString().slice(0, 10);

    const dayUtcDay = lastDate.getUTCDay();
    const diffToMon = (dayUtcDay + 6) % 7;
    const mondayStartSec = Math.floor(Date.UTC(lastDate.getUTCFullYear(), lastDate.getUTCMonth(), lastDate.getUTCDate() - diffToMon) / 1000);

    let dailyOpen = last.open;
    let nyMidnightOpen = last.open;
    let weeklyOpen = bars[0].open;
    let foundDaily = false;
    let foundNy = false;
    let foundWeekly = false;

    for (let i = 0; i < bars.length; i++) {
      const b = bars[i];
      const d = new Date((b.time || 0) * 1000);
      const dk = d.toISOString().slice(0, 10);
      if (!foundWeekly && b.time >= mondayStartSec) {
        weeklyOpen = b.open;
        foundWeekly = true;
      }
      if (dk === dayKey) {
        if (!foundDaily) {
          dailyOpen = b.open;
          foundDaily = true;
        }
        if (!foundNy && d.getUTCHours() >= 5) {
          nyMidnightOpen = b.open;
          foundNy = true;
        }
      }
    }
    return { dailyOpen, nyMidnightOpen, weeklyOpen };
  },

  addQuickHLine(price, color = '#2962ff') {
    const px = Number(price);
    if (!Number.isFinite(px)) return;
    const sym = AppState.term.symbol;
    const bars = AppState.term.bars;
    if (!AppState.term.drawingsBySymbol[sym]) AppState.term.drawingsBySymbol[sym] = [];
    const id = 'drw-' + Date.now() + '-' + Math.floor(Math.random() * 1000);
    this.pushDrawHistory();
    AppState.term.drawingsBySymbol[sym].push({
      id,
      type: 'hline',
      p1: { logical: Math.max(0, bars.length - 10), price: px },
      color,
      width: 1.5,
      dashed: true,
      locked: Boolean(AppState.prefs.lockedAll)
    });
    this.saveDrawings();
    AppState.term.selectedDrawingId = id;
    this.renderDrawings();
    this.renderObjectTree();
    const asset = DataLayer.findAsset(sym);
    showToast(`${formatPrice(px, asset.decimals)} yatay çizgi olarak eklendi.`, 'success');
  },

  openQuickAlertForLevel(price) {
    const px = Number(price);
    if (!Number.isFinite(px)) return;
    const sym = AppState.term.symbol;
    const asset = DataLayer.findAsset(sym);
    const cur = (AppState.term.bars.length ? AppState.term.bars[AppState.term.bars.length - 1].close : asset.price) || asset.price;
    const cond = px >= cur ? 'above' : 'below';
    AlertsEngine.addAlert(sym, cond, Number(px.toFixed(asset.decimals)));
  },

  renderReplayBookmarksCount() {
    const list = AppState.prefs?.replayBookmarks || [];
    const b1 = document.getElementById('replay-bm-count');
    const b2 = document.getElementById('notes-bm-count');
    if (b1) b1.textContent = String(list.length);
    if (b2) b2.textContent = String(list.length);
  },

  addReplayBookmark() {
    const bars = AppState.term.bars;
    if (!bars || !bars.length) {
      showToast('İşaretlenecek aktif mum verisi bulunamadı.', 'error');
      return;
    }
    const lastBar = bars[bars.length - 1];
    const tag = document.getElementById('replay-bm-tag')?.value || 'Likidite Avı';
    if (!Array.isArray(AppState.prefs.replayBookmarks)) AppState.prefs.replayBookmarks = [];
    const bm = {
      id: 'bm-' + Date.now() + '-' + Math.floor(Math.random() * 1000),
      symbol: AppState.term.symbol,
      interval: AppState.term.interval,
      time: lastBar.time,
      price: lastBar.close,
      tag,
      barIndex: AppState.term.replay.active ? AppState.term.replay.index : bars.length - 1,
      createdAt: Date.now()
    };
    AppState.prefs.replayBookmarks.unshift(bm);
    if (AppState.prefs.replayBookmarks.length > 100) AppState.prefs.replayBookmarks.length = 100;
    savePrefs();
    this.syncMainMarkers();
    this.renderReplayBookmarksCount();
    if (document.getElementById('drw-pane-notes')?.style.display !== 'none') {
      this.renderReplayNotesDrawer();
    }
    const asset = DataLayer.findAsset(AppState.term.symbol);
    showToast(`Replay Anı kaydedildi: ${bm.symbol} · ${bm.tag} (${formatPrice(bm.price, asset.decimals)})`, 'success');
  },

  renderQuantDock() {
    const box = document.getElementById('dock-quant-content');
    if (!box) return;
    const bars = AppState.term.bars;
    const asset = DataLayer.findAsset(AppState.term.symbol);
    if (!bars || bars.length < 10 || !asset) {
      box.innerHTML = '<div class="empty-state" style="padding:20px 10px;">Quant istatistikleri için en az 10 mum gereklidir.</div>';
      return;
    }
    const q = computeQuantAssetStats(bars);
    const dec = asset.decimals || 2;
    const lastClose = bars[bars.length - 1].close;
    const zColor = Math.abs(q.zScore) >= 2 ? 'var(--down)' : Math.abs(q.zScore) >= 1.2 ? 'var(--amber)' : 'var(--up)';
    const levels = [];
    if (q.pivots) {
      levels.push(
        { lbl: 'R2 Direnç', price: q.pivots.r2, col: '#ef4444' },
        { lbl: 'R1 Direnç', price: q.pivots.r1, col: '#f23645' },
        { lbl: 'Pivot PP', price: q.pivots.pp, col: '#eab308' },
        { lbl: 'S1 Destek', price: q.pivots.s1, col: '#089981' }
      );
    }
    if (q.fibLevels) {
      levels.push(
        { lbl: 'Fib 0.382', price: q.fibLevels.f382, col: '#38bdf8' },
        { lbl: 'Fib 0.500', price: q.fibLevels.f500, col: '#8b5cf6' },
        { lbl: 'Fib 0.618', price: q.fibLevels.f618, col: '#06b6d4' }
      );
    }

    box.innerHTML = `
      <div class="v4-quant-wrap">
        <div class="v4-quant-grid2">
          <div class="v4-quant-card">
            <span class="stat-label">Boğa / Ayı Dağılımı</span>
            <div class="mono" style="font-size:13px;font-weight:700;margin-top:2px;">%${q.bullPct} Boğa</div>
            <div class="muted-tag mono">${q.bullBars}↑ / ${q.bearBars}↓ (${q.totalBars} bar)</div>
          </div>
          <div class="v4-quant-card">
            <span class="stat-label">Maks. Seri (Streak)</span>
            <div class="mono" style="font-size:13px;font-weight:700;margin-top:2px;"><span class="positive">${q.maxWinStreak}↑</span> / <span class="negative">${q.maxLossStreak}↓</span></div>
            <div class="muted-tag mono">Ardışık kapanış</div>
          </div>
          <div class="v4-quant-card">
            <span class="stat-label">Z-Skoru (20 Bar)</span>
            <div class="mono" style="font-size:13px;font-weight:700;margin-top:2px;color:${zColor};">${q.zScore >= 0 ? '+' : ''}${q.zScore}σ</div>
            <div class="muted-tag">${Math.abs(q.zScore) >= 2 ? 'Aşırı sapma bölgesi' : 'Normal dağılım'}</div>
          </div>
          <div class="v4-quant-card">
            <span class="stat-label">ATR(14) Volatilite</span>
            <div class="mono" style="font-size:13px;font-weight:700;margin-top:2px;">${formatPrice(q.atr14, dec)}</div>
            <div class="muted-tag mono">Ort. Aralık %${q.atrPct}</div>
          </div>
        </div>

        <div class="v4-quant-card">
          <div style="font-size:11.5px;font-weight:700;margin-bottom:6px;">Seans Volatilitesi &amp; Yön Eğilimi</div>
          ${q.sessionStats.map(s => {
            const w = Math.min(100, Math.max(10, s.avgRangePct * 42));
            return `
              <div style="margin-bottom:6px;">
                <div style="display:flex;justify-content:space-between;font-size:11px;" class="mono">
                  <span>${s.label}</span>
                  <span>Ort %${Number(s.avgRangePct).toFixed(2)} · %${s.bullPct} Boğa</span>
                </div>
                <div class="v4-cat-track" style="margin-top:3px;"><span class="v4-cat-fill" style="display:block;width:${w.toFixed(0)}%;background:var(--accent);"></span></div>
              </div>
            `;
          }).join('')}
        </div>

        <div class="v4-quant-card">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;">
            <span style="font-size:11.5px;font-weight:700;">Pivot &amp; Fibonacci Seviyeleri</span>
            <span class="muted-tag mono">Spot: ${formatPrice(lastClose, dec)}</span>
          </div>
          ${levels.map(l => {
            const distPct = lastClose > 0 ? ((l.price - lastClose) / lastClose) * 100 : 0;
            return `
              <div class="v4-ladder-row">
                <span style="color:${l.col};font-weight:700;">${l.lbl}</span>
                <span class="mono">${formatPrice(l.price, dec)} <span class="${distPct >= 0 ? 'positive' : 'negative'}" style="font-size:10px;">(${distPct >= 0 ? '+' : ''}${distPct.toFixed(1)}%)</span></span>
                <div style="display:flex;gap:4px;">
                  <button type="button" class="btn-ghost" style="padding:1px 6px;font-size:10.5px;" data-ql-draw="${l.price}" data-ql-col="${l.col}" title="Grafiğe yatay çizgi çiz">+ Çizgi</button>
                  <button type="button" class="btn-ghost" style="padding:1px 5px;font-size:10.5px;" data-ql-alert="${l.price}" title="Bu seviyeye fiyat alarmı kur">🔔</button>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      </div>
    `;

    box.querySelectorAll('[data-ql-draw]').forEach(btn => {
      btn.addEventListener('click', () => this.addQuickHLine(btn.getAttribute('data-ql-draw'), btn.getAttribute('data-ql-col') || '#2962ff'));
    });
    box.querySelectorAll('[data-ql-alert]').forEach(btn => {
      btn.addEventListener('click', () => this.openQuickAlertForLevel(btn.getAttribute('data-ql-alert')));
    });
  },

  renderDrawerLevels() {
    const box = document.getElementById('drawer-levels-content');
    if (!box) return;
    const bars = AppState.term.bars;
    const asset = DataLayer.findAsset(AppState.term.symbol);
    if (!bars || bars.length < 10 || !asset) {
      box.innerHTML = '<div class="empty-state" style="padding:18px;">Seviye hesaplaması için yeterli mum verisi bulunmuyor.</div>';
      return;
    }
    const dec = asset.decimals || 2;
    const lastClose = bars[bars.length - 1].close;
    const q = computeQuantAssetStats(bars);
    const opens = this.computeICTOpenLevels(bars);
    const rows = [];
    if (q.pivots) {
      rows.push(
        { group: 'Pivot', name: 'R2 Direnç', price: q.pivots.r2, col: '#ef4444' },
        { group: 'Pivot', name: 'R1 Direnç', price: q.pivots.r1, col: '#f23645' },
        { group: 'Pivot', name: 'Pivot (PP)', price: q.pivots.pp, col: '#eab308' },
        { group: 'Pivot', name: 'S1 Destek', price: q.pivots.s1, col: '#089981' },
        { group: 'Pivot', name: 'S2 Destek', price: q.pivots.s2, col: '#10b981' }
      );
    }
    if (q.fibLevels) {
      rows.push(
        { group: 'Fibonacci', name: 'Fib 0.382 (60 Bar)', price: q.fibLevels.f382, col: '#38bdf8' },
        { group: 'Fibonacci', name: 'Fib 0.500 Denge', price: q.fibLevels.f500, col: '#8b5cf6' },
        { group: 'Fibonacci', name: 'Fib 0.618 Altın Oran', price: q.fibLevels.f618, col: '#06b6d4' }
      );
    }
    if (opens) {
      rows.push(
        { group: 'ICT Açılış', name: 'Günlük Açılış (00:00 UTC)', price: opens.dailyOpen, col: '#38bdf8' },
        { group: 'ICT Açılış', name: 'NY Midnight Open (05:00 UTC)', price: opens.nyMidnightOpen, col: '#f59e0b' },
        { group: 'ICT Açılış', name: 'Haftalık Açılış (Pzt)', price: opens.weeklyOpen, col: '#a855f7' }
      );
    }
    rows.sort((a, b) => b.price - a.price);

    box.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;margin-bottom:8px;">
        <span class="muted-tag">Aktif Enstrüman: <strong>${asset.symbol} · ${AppState.term.interval}</strong> · Spot: <strong class="mono">${formatPrice(lastClose, dec)}</strong></span>
        <button type="button" id="drw-toggle-ict-btn" class="btn btn-secondary" style="padding:3px 9px;font-size:11px;">${AppState.term.indicators.has('ict_opens') ? 'ICT Açılışlarını Gizle' : 'ICT Açılışlarını Grafikte Göster'}</button>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>Tip</th>
              <th>Seviye Adı</th>
              <th class="num">Fiyat</th>
              <th class="num">Spota Uzaklık</th>
              <th class="num">Hızlı İşlem</th>
            </tr>
          </thead>
          <tbody>
            ${rows.map(r => {
              const dist = lastClose > 0 ? ((r.price - lastClose) / lastClose) * 100 : 0;
              const distCls = dist >= 0 ? 'positive' : 'negative';
              return `
                <tr>
                  <td class="muted-tag">${r.group}</td>
                  <td><strong style="color:${r.col};">${r.name}</strong></td>
                  <td class="num mono">${formatPrice(r.price, dec)}</td>
                  <td class="num mono ${distCls}">${dist >= 0 ? '+' : ''}${dist.toFixed(2)}%</td>
                  <td class="num" style="white-space:nowrap;">
                    <button type="button" class="btn btn-secondary" style="padding:2px 7px;font-size:11px;" data-lvl-draw="${r.price}" data-lvl-col="${r.col}">+ Çizgi</button>
                    <button type="button" class="btn btn-secondary" style="padding:2px 7px;font-size:11px;" data-lvl-alert="${r.price}">🔔 Alarm</button>
                  </td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>
    `;

    document.getElementById('drw-toggle-ict-btn')?.addEventListener('click', () => {
      if (AppState.term.indicators.has('ict_opens')) AppState.term.indicators.delete('ict_opens');
      else AppState.term.indicators.add('ict_opens');
      this.rebuildSeries(true);
      this.renderDrawerLevels();
    });
    box.querySelectorAll('[data-lvl-draw]').forEach(btn => {
      btn.addEventListener('click', () => this.addQuickHLine(btn.getAttribute('data-lvl-draw'), btn.getAttribute('data-lvl-col') || '#2962ff'));
    });
    box.querySelectorAll('[data-lvl-alert]').forEach(btn => {
      btn.addEventListener('click', () => this.openQuickAlertForLevel(btn.getAttribute('data-lvl-alert')));
    });
  },

  renderReplayNotesDrawer() {
    const box = document.getElementById('drawer-notes-content');
    if (!box) return;
    const sym = AppState.term.symbol;
    const showAll = Boolean(AppState.term.notesShowAll);
    const bms = (AppState.prefs?.replayBookmarks || []).filter(bm => showAll || bm.symbol === sym);
    const notes = AppState.prefs?.chartNotes || [];

    const bmHtml = bms.length ? bms.map(bm => {
      const asset = DataLayer.findAsset(bm.symbol);
      const dec = asset ? asset.decimals : 2;
      const dt = new Date((bm.time || 0) * 1000).toLocaleString('tr-TR', { dateStyle: 'short', timeStyle: 'short' });
      return `
        <div class="v4-bm-item">
          <div style="min-width:0;">
            <div style="font-weight:700;"><span>${bm.symbol} · ${bm.interval}</span> <span class="muted-tag" style="margin-left:4px;">📌 ${escapeHtml(bm.tag)}</span></div>
            <div class="muted-tag mono">${formatPrice(bm.price, dec)} · ${dt}</div>
          </div>
          <div style="display:flex;gap:4px;flex-shrink:0;">
            <button type="button" class="btn btn-secondary" style="padding:2px 7px;font-size:11px;" data-bm-jump="${bm.id}">Replay'e Git</button>
            <button type="button" class="btn btn-ghost" style="padding:2px 6px;font-size:11px;color:var(--down);" data-bm-del="${bm.id}">Sil</button>
          </div>
        </div>
      `;
    }).join('') : `<div class="empty-state" style="padding:14px;">${showAll ? 'Henüz işaretlenen Replay anı yok.' : `${sym} için işaretlenen Replay anı yok.`}</div>`;

    const symNotes = showAll ? notes : notes.filter(n => n.symbol === sym);
    const notesHtml = symNotes.length ? symNotes.map(n => `
      <div class="v4-bm-item">
        <div style="min-width:0;flex:1;">
          <div style="font-weight:600;color:var(--text-primary);line-height:1.35;">${escapeHtml(n.text)}</div>
          <div class="muted-tag mono">${n.symbol} · ${n.interval} · ${formatPrice(n.price, DataLayer.findAsset(n.symbol).decimals)} · ${new Date(n.createdAt).toLocaleString('tr-TR', { dateStyle: 'short', timeStyle: 'short' })}</div>
        </div>
        <button type="button" class="btn btn-ghost" style="padding:2px 6px;font-size:11px;color:var(--down);" data-note-del="${n.id}">Sil</button>
      </div>
    `).join('') : `<div class="empty-state" style="padding:14px;">${showAll ? 'Kayıtlı teknik çalışma notu yok.' : `${sym} için kayıtlı teknik çalışma notu yok.`}</div>`;

    box.innerHTML = `
      <div class="v4-drawer-split">
        <div>
          <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:8px;">
            <strong style="font-size:12.5px;">Replay An İşaretçileri (${bms.length})</strong>
            <div style="display:flex;gap:4px;align-items:center;">
              <button type="button" id="notes-scope-toggle" class="btn btn-secondary" style="padding:2px 8px;font-size:11px;">${showAll ? 'Sadece ' + sym : 'Tüm Semboller'}</button>
              <button type="button" id="notes-export-json-btn" class="btn btn-secondary" style="padding:2px 8px;font-size:11px;">JSON İndir</button>
            </div>
          </div>
          <div style="display:flex;flex-direction:column;gap:6px;max-height:165px;overflow-y:auto;">${bmHtml}</div>
        </div>
        <div>
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
            <strong style="font-size:12.5px;">${showAll ? 'Tüm Çalışma Notları' : sym + ' Çalışma Notları'} (${symNotes.length})</strong>
            <span id="chart-note-char-cnt" class="muted-tag mono" style="font-size:10.5px;">0/280</span>
          </div>
          <form id="chart-note-form" style="display:flex;gap:6px;margin-bottom:8px;">
            <input type="text" id="chart-note-input" class="mini-input" maxlength="280" placeholder="${sym} için yapı, likidite veya senaryo notu yaz..." required />
            <button type="submit" class="btn btn-primary" style="padding:4px 10px;font-size:11.5px;white-space:nowrap;">Not Ekle</button>
          </form>
          <div style="display:flex;flex-direction:column;gap:6px;max-height:125px;overflow-y:auto;">${notesHtml}</div>
        </div>
      </div>
    `;

    document.getElementById('notes-scope-toggle')?.addEventListener('click', () => {
      AppState.term.notesShowAll = !AppState.term.notesShowAll;
      this.renderReplayNotesDrawer();
    });
    document.getElementById('chart-note-input')?.addEventListener('input', e => {
      const cntEl = document.getElementById('chart-note-char-cnt');
      if (cntEl) cntEl.textContent = `${String(e.target.value || '').length}/280`;
    });

    box.querySelectorAll('[data-bm-jump]').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-bm-jump');
        const bm = (AppState.prefs?.replayBookmarks || []).find(x => x.id === id);
        if (!bm) return;
        const jumpToSavedBar = () => {
          const barEl = document.getElementById('replay-bar');
          if (barEl && !barEl.classList.contains('active')) barEl.classList.add('active');
          document.getElementById('btn-replay-toggle')?.classList.add('active');
          const src = AppState.term.replay.fullBars.length ? AppState.term.replay.fullBars : AppState.term.bars;
          if (!src.length) return;
          AppState.term.replay.fullBars = [...src];
          let idx = src.findIndex(b => b.time >= bm.time);
          if (idx < 20) idx = Math.min(src.length - 2, Math.max(20, bm.barIndex || 25));
          this.startReplayAt(idx);
          showToast(`${bm.symbol} · "${bm.tag}" Replay noktasına atlandı.`, 'success');
        };
        if (AppState.term.symbol !== bm.symbol || AppState.term.interval !== bm.interval) {
          AppState.term.symbol = bm.symbol;
          AppState.term.interval = bm.interval;
          this.loadActiveSymbol().then(() => setTimeout(jumpToSavedBar, 120));
        } else {
          jumpToSavedBar();
        }
      });
    });

    box.querySelectorAll('[data-bm-del]').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-bm-del');
        AppState.prefs.replayBookmarks = (AppState.prefs.replayBookmarks || []).filter(x => x.id !== id);
        savePrefs();
        this.syncMainMarkers();
        this.renderReplayBookmarksCount();
        this.renderReplayNotesDrawer();
      });
    });

    document.getElementById('chart-note-form')?.addEventListener('submit', e => {
      e.preventDefault();
      const inp = document.getElementById('chart-note-input');
      const txt = String(inp?.value || '').trim();
      if (!txt) return;
      const lastBar = AppState.term.bars[AppState.term.bars.length - 1];
      const px = lastBar ? lastBar.close : DataLayer.findAsset(sym).price;
      if (!Array.isArray(AppState.prefs.chartNotes)) AppState.prefs.chartNotes = [];
      AppState.prefs.chartNotes.unshift({
        id: 'note-' + Date.now(),
        symbol: sym,
        interval: AppState.term.interval,
        price: px,
        text: txt.slice(0, 280),
        createdAt: Date.now()
      });
      savePrefs();
      FirebaseBridge?.scheduleChartStateSync?.();
      this.renderReplayNotesDrawer();
      showToast(`${sym} için çalışma notu kaydedildi.`, 'success');
    });

    box.querySelectorAll('[data-note-del]').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-note-del');
        AppState.prefs.chartNotes = (AppState.prefs.chartNotes || []).filter(x => x.id !== id);
        savePrefs();
        FirebaseBridge?.scheduleChartStateSync?.();
        this.renderReplayNotesDrawer();
      });
    });

    document.getElementById('notes-export-json-btn')?.addEventListener('click', () => {
      const payload = {
        app: 'ApexChart',
        exportedAt: new Date().toISOString(),
        replayBookmarks: AppState.prefs.replayBookmarks || [],
        chartNotes: AppState.prefs.chartNotes || []
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `apexchart-calisma-defteri-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showToast('Replay işaretçileri ve çalışma notları JSON olarak indirildi.', 'success');
    });
  }
};


export { ChartTerminal };
