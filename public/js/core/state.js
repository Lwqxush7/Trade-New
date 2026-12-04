import {
  STORAGE_KEYS, FEATURE_FLAGS, DEFAULT_PREFS, DEFAULT_WORKSPACES, DEFAULT_WATCHLIST,
  loadJSON, saveJSON, showToast, escapeHtml
} from './config.js';

export const AppActions = {};

function loadPrefs() {
  const saved = loadJSON(STORAGE_KEYS.PREFS, {});
  return {
    ...DEFAULT_PREFS,
    ...saved,
    customFormula: typeof saved?.customFormula === 'string' && saved.customFormula.trim() ? saved.customFormula.slice(0, 240) : DEFAULT_PREFS.customFormula,
    screenerCols: { ...DEFAULT_PREFS.screenerCols, ...(saved && saved.screenerCols ? saved.screenerCols : {}) },
    propChallenge: { ...DEFAULT_PREFS.propChallenge, ...(saved && saved.propChallenge ? saved.propChallenge : {}) },
    orderTemplates: Array.isArray(saved && saved.orderTemplates) && saved.orderTemplates.length ? saved.orderTemplates : DEFAULT_PREFS.orderTemplates,
    chartTabs: Array.isArray(saved && saved.chartTabs) && saved.chartTabs.length ? saved.chartTabs : [...DEFAULT_PREFS.chartTabs],
    activeChartTabId: (saved && saved.activeChartTabId) || DEFAULT_PREFS.activeChartTabId,
    activeWatchlistFolder: (saved && saved.activeWatchlistFolder) || 'all',
    watchlistFolders: Array.isArray(saved && saved.watchlistFolders) && saved.watchlistFolders.length
      ? saved.watchlistFolders
      : DEFAULT_PREFS.watchlistFolders.map(f => ({ ...f, symbols: [...f.symbols] })),
    drawingTemplates: (saved && saved.drawingTemplates && typeof saved.drawingTemplates === 'object') ? saved.drawingTemplates : {},
    customScreeners: Array.isArray(saved && saved.customScreeners) ? saved.customScreeners : [],
    replayBookmarks: Array.isArray(saved && saved.replayBookmarks) ? saved.replayBookmarks : [],
    chartNotes: Array.isArray(saved && saved.chartNotes) ? saved.chartNotes : [],
    customTFs: Array.isArray(saved && saved.customTFs) ? saved.customTFs : [],
    syncOpts: { ...DEFAULT_PREFS.syncOpts, ...(saved && saved.syncOpts ? saved.syncOpts : {}) },
    indConfig: { ...DEFAULT_PREFS.indConfig, ...(saved && saved.indConfig ? saved.indConfig : {}) }
  };
}

function savePrefs() {
  saveJSON(STORAGE_KEYS.PREFS, AppState.prefs);
}

const AppState = {
  route: 'home',
  theme: localStorage.getItem(STORAGE_KEYS.THEME) || 'dark',
  session: loadJSON(STORAGE_KEYS.SESSION, null),
  prefs: loadPrefs(),
  homeSummaryCat: 'indices',
  heatmapCat: 'all',
  calendarImpact: 'all',
  calendarCurrency: 'all',
  ideasTab: 'editors',
  likedIds: loadJSON(STORAGE_KEYS.LIKES, []),
  marketsCat: 'all',
  marketsSearch: '',
  marketsSort: { key: 'volume', dir: 'desc' },
  screenerView: 'overview',
  screenerPeekSym: null,
  screener: { perf: 'all', signal: 'all', rsi: 'all', exchange: 'all', volat: 'all', vol: 0, preset: 'all', minRvol: 0, rsiMax: 100, minChg: -100, pattern: 'all' },
  journalFilter: { setup: 'all', psych: 'all' },
  selectedExchange: 'BINANCE',
  corrDays: 30,
  exchangesMacroTab: 'overview',
  exchangesYieldCountry: 'USA',
  exchangeSearch: '',
  watchlist: loadJSON(STORAGE_KEYS.WATCHLIST, [...DEFAULT_WATCHLIST]),
  watchlistFlags: loadJSON(STORAGE_KEYS.WL_FLAGS, { BTCUSDT: 'amber', ETHUSDT: 'blue', SOLUSDT: 'green' }),
  wlFlagFilter: 'all',
  wlSort: 'default',
  wlSearch: '',
  obTickMult: 1,
  obCumulative: false,
  objSearch: '',
  wlCollapsedGroups: {},
  globalSearchCat: 'all',
  workspaces: loadJSON(STORAGE_KEYS.WORKSPACES, DEFAULT_WORKSPACES),
  activeWorkspaceName: 'Supercharts',
  accounts: loadJSON(STORAGE_KEYS.ACCOUNTS, []),
  activeAccountId: localStorage.getItem(STORAGE_KEYS.ACTIVE_ACCOUNT) || 'acc_demo_default',

  // Terminal durumu
  term: {
    symbol: 'BTCUSDT',
    interval: '15m',
    chartType: 'candlestick',
    layout: '1',
    activePaneIdx: 0,
    maximizedPane: null,
    panes: [
      { symbol: 'BTCUSDT', interval: '15m', chartType: 'candlestick', ind: 'none' },
      { symbol: 'ETHUSDT', interval: '1h', chartType: 'candlestick', ind: 'none' },
      { symbol: 'SOLUSDT', interval: '15m', chartType: 'candlestick', ind: 'none' },
      { symbol: 'BNBUSDT', interval: '4h', chartType: 'candlestick', ind: 'none' }
    ],
    indicators: new Set(['sma20', 'volume']),
    bars: [],
    compareSymbol: null,
    compareHidden: false,
    displayCurrency: 'native',
    drawingClipboard: null,
    activeRange: 'ALL',
    crosshairMode: 'Normal',
    wsDirty: false,
    rightRailTab: 'watchlist',
    rightDockOpen: true,
    rightTicket: {
      side: 'buy',
      type: 'market'
    },
    activeTool: 'cursor',
    magnet: false,
    magnetMode: 'off',
    hideDrawings: false,
    drawingsBySymbol: loadJSON(STORAGE_KEYS.DRAWINGS, {}),
    drawUndoStack: {},
    drawRedoStack: {},
    selectedDrawingId: null,
    editingDrawingId: null,
    editingIndId: null,
    ctxMenuPrice: null,
    draggingState: null,
    pendingPoint: null,
    pendingPoints: [],
    previewPoint: null,
    pendingTextAnchor: null,
    backtestMarkers: [],
    btLastResult: null,
    btMode: 'single',
    rrPreview: null,
    obTab: 'book',
    orderBook: { asks: [], bids: [] },
    recentTrades: [],
    replay: {
      active: false,
      picking: false,
      playing: false,
      speed: 900,
      stepSize: 1,
      timer: null,
      fullBars: [],
      index: 0
    },
    replayPractice: loadJSON(STORAGE_KEYS.REPLAY_PRACTICE, {
      balance: 10000,
      initialBalance: 10000,
      position: null,
      closedTrades: []
    }),
    settings: (() => {
      const s = loadJSON(STORAGE_KEYS.SETTINGS, {
        scaleMode: 0,
        gridLines: true,
        gridVert: true,
        gridHorz: true,
        bgStyle: 'solid',
        rightOffset: 8,
        barSpacing: 8,
        candlePalette: 'classic',
        timezone: 'local'
      });
      return {
        scaleMode: Number(s.scaleMode) || 0,
        gridLines: s.gridLines !== false,
        gridVert: s.gridVert !== undefined ? Boolean(s.gridVert) : (s.gridLines !== false),
        gridHorz: s.gridHorz !== undefined ? Boolean(s.gridHorz) : (s.gridLines !== false),
        bgStyle: s.bgStyle === 'gradient' ? 'gradient' : 'solid',
        rightOffset: Number.isFinite(Number(s.rightOffset)) ? Math.max(2, Math.min(60, Number(s.rightOffset))) : 8,
        barSpacing: Number.isFinite(Number(s.barSpacing)) ? Math.max(3, Math.min(24, Number(s.barSpacing))) : 8,
        candlePalette: s.candlePalette || 'classic',
        timezone: s.timezone || 'local'
      };
    })()
  }
};

const AudioEngine = {
  ctx: null,
  playChime(kind = 'alert', force = false) {
    if (!force && (!AppState.prefs || AppState.prefs.sound === false)) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!this.ctx) this.ctx = new AC();
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      const now = this.ctx.currentTime;
      const profile = (AppState.prefs && AppState.prefs.soundProfile) || 'chime';
      let freqs = kind === 'fill' ? [523.25, 659.25] : [659.25, 880];
      let wave = 'sine';
      let dur = 0.22;
      if (profile === 'radar') {
        freqs = kind === 'fill' ? [880, 1174.66] : [1046.5, 1046.5];
        wave = 'triangle';
        dur = 0.16;
      } else if (profile === 'click') {
        freqs = kind === 'fill' ? [440] : [587.33];
        wave = 'sine';
        dur = 0.08;
      }
      freqs.forEach((f, idx) => {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = wave;
        osc.frequency.setValueAtTime(f, now + idx * 0.11);
        gain.gain.setValueAtTime(0.001, now + idx * 0.11);
        gain.gain.exponentialRampToValueAtTime(0.085, now + idx * 0.11 + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.11 + dur);
        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start(now + idx * 0.11);
        osc.stop(now + idx * 0.11 + dur + 0.02);
      });
    } catch {}
  },
  testSound() {
    this.playChime('alert', true);
  }
};

const NotifCenter = {
  push(title, body, kind = 'info', symbol = '') {
    if (!AppState.prefs) return;
    if (!Array.isArray(AppState.prefs.signalLog)) AppState.prefs.signalLog = [];
    AppState.prefs.signalLog.unshift({
      id: 'sig-' + Date.now() + '-' + Math.floor(Math.random() * 999),
      title,
      body,
      kind,
      symbol,
      time: Date.now()
    });
    if (AppState.prefs.signalLog.length > 40) AppState.prefs.signalLog.length = 40;
    AppState.prefs.unreadSignals = (Number(AppState.prefs.unreadSignals) || 0) + 1;
    savePrefs();
    this.render();
  },
  markRead() {
    if (!AppState.prefs) return;
    AppState.prefs.unreadSignals = 0;
    savePrefs();
    this.render();
  },
  clear() {
    if (!AppState.prefs) return;
    AppState.prefs.signalLog = [];
    AppState.prefs.unreadSignals = 0;
    savePrefs();
    this.render();
  },
  render() {
    const badge = document.getElementById('notif-unread-badge');
    const termBadge = document.getElementById('term-notif-unread-badge');
    const list = document.getElementById('notif-center-list');
    const unread = Number(AppState.prefs?.unreadSignals || 0);
    [badge, termBadge].forEach(b => {
      if (b) {
        b.style.display = unread > 0 ? 'inline-flex' : 'none';
        b.textContent = unread > 9 ? '9+' : String(unread);
      }
    });
    if (!list) return;
    const logs = AppState.prefs?.signalLog || [];
    if (!logs.length) {
      list.innerHTML = '<div class="muted-tag" style="padding:14px;text-align:center;">Henüz kaydedilmiş sinyal veya alarm bildirimi yok.</div>';
      return;
    }
    list.innerHTML = logs.slice(0, 20).map(n => {
      const dt = new Date(n.time).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
      return `
        <button type="button" class="tv3-notif-item" ${n.symbol ? `data-notif-sym="${n.symbol}"` : ''}>
          <div style="display:flex;justify-content:space-between;gap:6px;">
            <strong style="font-size:11.5px;">${escapeHtml(n.title)}</strong>
            <span class="mono muted-tag" style="font-size:10px;">${dt}</span>
          </div>
          <div style="font-size:11px;color:var(--text-secondary);text-align:left;">${escapeHtml(n.body)}</div>
        </button>
      `;
    }).join('');
    list.querySelectorAll('[data-notif-sym]').forEach(btn => {
      btn.addEventListener('click', () => {
        document.getElementById('notif-center-menu')?.classList.remove('open');
        AppActions.openSymbolInChart?.(btn.getAttribute('data-notif-sym'));
      });
    });
  }
};

function toggleWatchlistSymbol(sym) {
  if (!sym) return;
  const exists = AppState.watchlist.includes(sym);
  if (exists) {
    AppState.watchlist = AppState.watchlist.filter(s => s !== sym);
    showToast(`${sym} izleme listesinden çıkarıldı.`, 'info');
  } else {
    AppState.watchlist.unshift(sym);
    showToast(`${sym} izleme listesine eklendi.`, 'success');
  }
  saveJSON(STORAGE_KEYS.WATCHLIST, AppState.watchlist);
  AppActions.AccountManager?.syncActiveFromBroker(true);
  if (AppState.route === 'home') AppActions.renderHomeWatchlistStrip?.();
  if (AppState.route === 'markets') AppActions.renderMarketsTable?.();
  if (AppState.route === 'exchanges') AppActions.renderExchangesPage?.();
  if (AppState.route === 'chart') {
    AppActions.ChartTerminal?.renderWatchlist();
    AppActions.ChartTerminal?.syncSymbolStarBtn();
  }
}

export { loadPrefs, savePrefs, AppState, AudioEngine, NotifCenter, toggleWatchlistSymbol };
