import { STRATEGY_META } from './backtest_engine.js';
import { evaluateFormula, evaluatePineScript } from './formula_engine.js';
import { computeRiskRewardPosition } from './indicator_math.js';
import {
  PLATFORM_CONFIG, STORAGE_KEYS, FEATURE_FLAGS, DEFAULT_PREFS, VALID_ROUTES,
  loadJSON, saveJSON, formatPrice, formatPct, showToast, escapeHtml,
  highlightMatch, downloadCSV, getCurrencySign, formatChartAxisTime,
  resolveChartShortcutAction, applyExternalJournalConfig,
  buildChartShareUrl, parseChartShareParams
} from './core/config.js';
import { AppState, AppActions, AudioEngine, savePrefs, NotifCenter, toggleWatchlistSymbol } from './core/state.js';
import { DataLayer } from './core/data_layer.js';
import { FirebaseBridge, AccountManager } from './core/firebase_bridge.js';
import { PaperBroker, AlertsEngine, renderEquityCurve, exportJournalCSV } from './terminal/paper_alerts.js';
import { ChartTerminal } from './terminal/chart_terminal.js';
import {
  HeroWorldGlobe, HomeChartShowcase,
  updateHomeShowcasePricesInPlace, startHomeLiveLoop, stopHomeLiveLoop,
  updateHomeHeroAndTapeInPlace, renderSuperchartsShowcase, renderHomeWatchlistStrip,
  renderHomePage, renderHomePulseBar, renderHomeCalendar,
  renderHomeSummary, renderTVMarketSummary, renderHomeMovers,
  renderHomeHeatmap, renderHomeIdeas
} from './views/home_view.js';
import {
  getFilteredMarketRows, applySavedScreenerPreset, saveCustomScreenerPreset,
  batchAddFilteredToWatchlist, closeScreenerQuickPeek,
  renderMarketsTable, renderExchangesMacroPanel, renderExchangesCorrelationMatrix,
  renderExchangesPage, renderAuthPage, renderAuthResearchHub, showAuthError
} from './views/markets_view.js';

function applyTheme(theme, syncCloud = true) {
  AppState.theme = theme;
  document.documentElement.setAttribute('data-theme', theme);
  try { localStorage.setItem(STORAGE_KEYS.THEME, theme); } catch {}
  const btn = document.getElementById('theme-toggle');
  if (btn) {
    if (theme === 'dark') {
      btn.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="5"></circle><line x1="12" y1="1" x2="12" y2="3"></line><line x1="12" y1="21" x2="12" y2="23"></line><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"></line><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"></line><line x1="1" y1="12" x2="3" y2="12"></line><line x1="21" y1="12" x2="23" y2="12"></line><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"></line><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"></line></svg>`;
      btn.title = 'Açık Temaya Geç';
    } else {
      btn.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path></svg>`;
      btn.title = 'Koyu Temaya Geç';
    }
  }
  if (ChartTerminal.mainChart) {
    ChartTerminal.applyChartTheme();
  }
  if (AppState.route === 'home') {
    HomeChartShowcase.applyTheme();
  }
  if (AppState.route === 'auth' && AppState.session) {
    requestAnimationFrame(() => renderEquityCurve('auth-equity-chart', 'authEquityChart'));
  }
  if (syncCloud && FirebaseBridge.isVerifiedSession() && FirebaseBridge.currentUser) {
    FirebaseBridge.updateProfile(FirebaseBridge.currentUser.uid, { themePreference: theme });
  }
}

function renderHeaderAuth() {
  const box = document.getElementById('header-auth-area');
  if (!box) return;
  const user = AppState.session;
  const activeAcc = AccountManager.getActive();
  const accSign = getCurrencySign(activeAcc ? activeAcc.currency : 'USD');
  const accBal = activeAcc ? formatPrice(PaperBroker.state.balance, 0) : '10.000';

  const switcherHtml = `
    <div id="header-acct-switcher" class="acct-switcher trading-only">
      <button type="button" id="acct-switcher-btn" class="acct-trigger" title="İşlem Hesabını Değiştir">
        <span class="acct-badge">${escapeHtml((activeAcc && activeAcc.accountType) || 'demo')}</span>
        <span class="acct-name-txt">${escapeHtml((activeAcc && activeAcc.name) || 'Demo Paper')}</span>
        <span class="mono" style="color:var(--text-secondary);">${accBal} ${accSign}</span>
        <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="6 9 12 15 18 9"></polyline></svg>
      </button>
      <div class="acct-dropdown" role="menu">
        <div class="acct-dd-head">
          <strong>İşlem Hesapları</strong>
          <span class="muted-tag">${AppState.accounts.length} portföy</span>
        </div>
        <div class="acct-dd-list">
          ${AppState.accounts.map(acc => {
            const isActive = acc.accountId === (activeAcc && activeAcc.accountId);
            const bal = isActive ? PaperBroker.state.balance : acc.balance;
            const sign = getCurrencySign(acc.currency);
            return `
              <button type="button" class="acct-item ${isActive ? 'active' : ''}" data-dd-acc="${acc.accountId}">
                <div>
                  <div style="font-weight:700;font-size:12.5px;">${escapeHtml(acc.name)}</div>
                  <span class="acct-badge" style="margin-top:2px;display:inline-block;">${escapeHtml(acc.accountType)}</span>
                </div>
                <div style="text-align:right;">
                  <div class="mono" style="font-weight:700;font-size:12.5px;">${formatPrice(bal, 0)} ${sign}</div>
                  ${isActive ? '<span style="font-size:10.5px;color:var(--accent);font-weight:700;">Aktif ✓</span>' : ''}
                </div>
              </button>
            `;
          }).join('')}
        </div>
        <div class="acct-dd-foot">
          <button type="button" id="acct-dd-add-btn" class="btn btn-primary" style="width:100%;padding:7px 10px;font-size:12px;">+ Yeni İşlem Hesabı Ekle</button>
          <a href="#auth" id="acct-dd-manage-btn" class="btn btn-secondary" style="width:100%;padding:6px 10px;font-size:12px;">Hesap &amp; Profil Yönetimi</a>
          ${user ? '<button type="button" id="header-logout-btn" class="btn btn-ghost" style="width:100%;font-size:12px;color:var(--down);">Oturumu Kapat</button>' : ''}
        </div>
      </div>
    </div>
  `;

  if (!user) {
    box.innerHTML = `
      <div style="display:inline-flex;align-items:center;gap:6px;">
        ${switcherHtml}
        <a href="#auth" class="btn btn-ghost" style="font-size:13px;padding:6px 9px;">Giriş</a>
        <a href="#chart" class="btn btn-tv-pill hdr-start-cta" style="padding:6px 13px;font-size:12.5px;border-radius:999px;">Başlayın</a>
      </div>
    `;
  } else {
    const initials = (user.name || user.email || 'K').trim().slice(0, 2).toUpperCase();
    box.innerHTML = `
      <div style="display:inline-flex;align-items:center;gap:6px;">
        ${switcherHtml}
        <a href="#auth" class="user-chip" title="Hesap Profili">
          <span class="user-avatar">${escapeHtml(initials)}</span>
          <span>${escapeHtml(user.name)}</span>
        </a>
      </div>
    `;
  }

  document.getElementById('acct-switcher-btn')?.addEventListener('click', e => {
    e.stopPropagation();
    closeAllMegaMenus();
    document.getElementById('header-acct-switcher')?.classList.toggle('open');
  });
  box.querySelectorAll('[data-dd-acc]').forEach(btn => {
    btn.addEventListener('click', e => {
      e.stopPropagation();
      document.getElementById('header-acct-switcher')?.classList.remove('open');
      AccountManager.switchAccount(btn.getAttribute('data-dd-acc'));
    });
  });
  document.getElementById('acct-dd-add-btn')?.addEventListener('click', e => {
    e.stopPropagation();
    document.getElementById('header-acct-switcher')?.classList.remove('open');
    openModal('account-modal');
    setTimeout(() => document.getElementById('acc-name')?.focus(), 40);
  });
  document.getElementById('acct-dd-manage-btn')?.addEventListener('click', () => {
    document.getElementById('header-acct-switcher')?.classList.remove('open');
  });
  document.getElementById('header-logout-btn')?.addEventListener('click', logoutUser);
  AccountManager.updateTerminalChip();
}

async function logoutUser() {
  try {
    await FirebaseBridge.signOutUser();
    showToast('Oturum kapatıldı.');
  } catch {
    AppState.session = null;
    try { localStorage.removeItem(STORAGE_KEYS.SESSION); } catch {}
    renderHeaderAuth();
    renderAuthPage();
    showToast('Oturum kapatıldı.');
  }
}

function closeAllMegaMenus() {
  document.querySelectorAll('.nav-dropdown-wrap.open').forEach(w => {
    w.classList.remove('open');
    const trg = w.querySelector('[data-mega-trigger]');
    if (trg) trg.setAttribute('aria-expanded', 'false');
  });
}

function scrollToHomeSection(secId) {
  const doScroll = () => {
    const el = document.getElementById(secId);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  if (AppState.route !== 'home') {
    navigateTo('home');
    setTimeout(doScroll, 80);
  } else {
    doScroll();
  }
}

function openInfoModal(type, extra = null) {
  const titleEl = document.getElementById('info-modal-title');
  const bodyEl = document.getElementById('info-modal-body');
  if (!titleEl || !bodyEl) return;

  if (type === 'info-options') {
    titleEl.textContent = 'Opsiyon & R:R Pozisyon Hesaplayıcı';
    bodyEl.innerHTML = `
      <p class="muted-tag" style="margin-bottom:10px;">Giriş, Stop Loss, Hedef Fiyat ve hesap bakiyenize göre optimum lot/adet ve R:R oranı hesaplayın.</p>
      <div class="info-calc-grid">
        <div class="form-group" style="margin-bottom:0;">
          <label class="form-label" for="calc-bal">Hesap Bakiyesi ($)</label>
          <input type="number" id="calc-bal" class="form-input mono" value="${Math.round(PaperBroker.state.balance)}" />
        </div>
        <div class="form-group" style="margin-bottom:0;">
          <label class="form-label" for="calc-risk">Risk (%)</label>
          <input type="number" id="calc-risk" class="form-input mono" step="0.25" value="1" />
        </div>
        <div class="form-group" style="margin-bottom:0;">
          <label class="form-label" for="calc-entry">Giriş Fiyatı</label>
          <input type="number" id="calc-entry" class="form-input mono" step="any" value="100" />
        </div>
        <div class="form-group" style="margin-bottom:0;">
          <label class="form-label" for="calc-sl">Stop Loss Fiyatı</label>
          <input type="number" id="calc-sl" class="form-input mono" step="any" value="95" />
        </div>
        <div class="form-group" style="margin-bottom:0;">
          <label class="form-label" for="calc-tp">Take Profit / Prim Hedefi</label>
          <input type="number" id="calc-tp" class="form-input mono" step="any" value="112" />
        </div>
        <div class="form-group" style="margin-bottom:0;">
          <label class="form-label" for="calc-lev">Kaldıraç (Opsiyonel)</label>
          <input type="number" id="calc-lev" class="form-input mono" min="1" max="100" value="5" />
        </div>
      </div>
      <div class="info-calc-grid">
        <div class="info-stat-box"><span class="stat-label">Maks. Risk Tutarı</span><div id="calc-out-risk" class="stat-val mono negative">--</div></div>
        <div class="info-stat-box"><span class="stat-label">Pozisyon Büyüklüğü</span><div id="calc-out-qty" class="stat-val mono">--</div></div>
        <div class="info-stat-box"><span class="stat-label">Risk / Ödül (R:R)</span><div id="calc-out-rr" class="stat-val mono positive">--</div></div>
        <div class="info-stat-box"><span class="stat-label">Gerekli Teminat</span><div id="calc-out-margin" class="stat-val mono">--</div></div>
      </div>
      <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:8px;">
        <button type="button" class="btn btn-secondary" data-close-modal="info-modal">Kapat</button>
        <button type="button" id="info-go-chart" class="btn btn-primary">Terminalde Uygula</button>
      </div>
    `;
    const recalc = () => {
      const bal = Math.max(10, parseFloat(document.getElementById('calc-bal').value) || 10000);
      const rPct = Math.max(0.1, parseFloat(document.getElementById('calc-risk').value) || 1);
      const entry = Math.max(0.0001, parseFloat(document.getElementById('calc-entry').value) || 100);
      const sl = Math.max(0.0001, parseFloat(document.getElementById('calc-sl').value) || 95);
      const tp = Math.max(0.0001, parseFloat(document.getElementById('calc-tp').value) || 110);
      const lev = Math.max(1, parseFloat(document.getElementById('calc-lev').value) || 1);
      const riskUsd = bal * (rPct / 100);
      const stopDist = Math.abs(entry - sl) || 1;
      const qty = riskUsd / stopDist;
      const rr = Math.abs(tp - entry) / stopDist;
      const margin = (qty * entry) / lev;
      document.getElementById('calc-out-risk').textContent = '-' + formatPrice(riskUsd, 2) + ' $';
      document.getElementById('calc-out-qty').textContent = qty.toFixed(qty > 50 ? 2 : 4) + ' adet';
      document.getElementById('calc-out-rr').textContent = '1 : ' + rr.toFixed(2);
      document.getElementById('calc-out-margin').textContent = formatPrice(margin, 2) + ' $';
    };
    ['calc-bal', 'calc-risk', 'calc-entry', 'calc-sl', 'calc-tp', 'calc-lev'].forEach(id => {
      document.getElementById(id)?.addEventListener('input', recalc);
    });
    recalc();
    document.getElementById('info-go-chart')?.addEventListener('click', () => {
      closeModal('info-modal');
      navigateTo('chart');
      setTimeout(() => ChartTerminal.setRightRailTab('trade', false), 120);
    });
  } else if (type === 'info-ipo' && extra) {
    titleEl.textContent = `${extra.name} (${extra.ticker}) — Halka Arz Özeti`;
    bodyEl.innerHTML = `
      <div class="info-calc-grid">
        <div class="info-stat-box"><span class="stat-label">Hedef Tarih / Dönem</span><div class="stat-val mono">${escapeHtml(extra.date)}</div></div>
        <div class="info-stat-box"><span class="stat-label">Tahmini Değerleme</span><div class="stat-val mono">${escapeHtml(extra.valuation)}</div></div>
      </div>
      <p style="color:var(--text-secondary);line-height:1.65;margin-bottom:14px;">
        <strong>Sektör:</strong> ${escapeHtml(extra.sector)}<br/>
        ${escapeHtml(extra.desc)} <span class="muted-tag">(örnek veri)</span>
      </p>
      <div style="display:flex;justify-content:flex-end;gap:8px;">
        <button type="button" class="btn btn-secondary" data-close-modal="info-modal">Kapat</button>
        <button type="button" class="btn btn-primary" data-info-sym="NVDA">Teknoloji Kıyasını Aç (NVDA)</button>
      </div>
    `;
  } else {
    titleEl.textContent = 'ApexChart Kısa Bilgisi';
    bodyEl.innerHTML = `
      <p style="color:var(--text-secondary);line-height:1.6;">Kripto pariteleri Binance Public REST/WS API üzerinden canlı akış sağlar. Diğer varlık sınıfları analiz ve test için örnek veri katmanıyla sunulur.</p>
      <div style="display:flex;justify-content:flex-end;margin-top:14px;">
        <button type="button" class="btn btn-primary" data-close-modal="info-modal">Tamam</button>
      </div>
    `;
  }

  bodyEl.querySelectorAll('[data-close-modal]').forEach(b => {
    b.addEventListener('click', () => closeModal(b.getAttribute('data-close-modal')));
  });
  bodyEl.querySelectorAll('[data-info-sym]').forEach(b => {
    b.addEventListener('click', () => {
      closeModal('info-modal');
      openSymbolInChart(b.getAttribute('data-info-sym'));
    });
  });

  openModal('info-modal');
}

function handleMegaAction(action) {
  closeAllMegaMenus();
  if (!FEATURE_FLAGS.SHOW_TRADING && ['add-account', 'paper-portfolio', 'quick-buy', 'quick-sell', 'open-prop', 'info-options', 'journal'].includes(action)) {
    showToast('Bu özellik yakında Pro sürümde aktif edilecektir.', 'info');
    return;
  }
  if (action === 'chart') {
    navigateTo('chart');
  } else if (action === 'auth') {
    navigateTo('auth');
  } else if (action === 'add-account') {
    openModal('account-modal');
    setTimeout(() => document.getElementById('acc-name')?.focus(), 40);
  } else if (action === 'replay') {
    navigateTo('chart');
    setTimeout(() => {
      const bar = document.getElementById('replay-bar');
      if (bar && !bar.classList.contains('active')) ChartTerminal.toggleReplayBar();
    }, 120);
  } else if (action === 'multichart') {
    navigateTo('chart');
    setTimeout(() => {
      const sel = document.getElementById('layout-select');
      if (sel) sel.value = '4';
      ChartTerminal.setLayout('4');
    }, 120);
  } else if (action === 'screener') {
    navigateTo('markets');
  } else if (action === 'alerts') {
    navigateTo('chart');
    setTimeout(() => ChartTerminal.setRightRailTab('alerts', false), 120);
  } else if (action === 'paper-portfolio') {
    navigateTo('chart');
    setTimeout(() => {
      ChartTerminal.setRightRailTab('trade', false);
      const drw = document.getElementById('bottom-drawer');
      if (drw && drw.classList.contains('collapsed')) {
        drw.classList.remove('collapsed');
        document.getElementById('drawer-toggle-btn').textContent = '▼ Gizle';
      }
      ChartTerminal.resizeAll();
    }, 120);
  } else if (action === 'chart-screenshot') {
    navigateTo('chart');
    setTimeout(() => {
      document.getElementById('btn-screenshot')?.click();
    }, 250);
  } else if (action === 'home-ideas') {
    scrollToHomeSection('home-ideas-section');
  } else if (action === 'home-calendar') {
    scrollToHomeSection('home-calendar-section');
  } else if (action === 'home-heatmap') {
    scrollToHomeSection('home-heatmap-section');
  } else if (action === 'home-supercharts') {
    scrollToHomeSection('home-supercharts-showcase');
  } else if (action === 'home-market-summary') {
    scrollToHomeSection('home-market-summary-section');
  } else if (action === 'home-yield') {
    scrollToHomeSection('home-yield-card');
  } else if (action === 'home-scripts') {
    scrollToHomeSection('home-scripts-section');
  } else if (action === 'home-stories') {
    scrollToHomeSection('home-stories-section');
  } else if (action === 'term-news') {
    navigateTo('chart');
    setTimeout(() => ChartTerminal.setRightRailTab('news', false), 120);
  } else if (action.startsWith('mkt-')) {
    const cat = action.replace('mkt-', '');
    AppState.marketsCat = cat;
    document.querySelectorAll('#markets-tabs .seg-tab').forEach(t => {
      t.classList.toggle('active', t.getAttribute('data-mkt-cat') === cat);
    });
    navigateTo('markets');
  } else if (action.startsWith('ex-')) {
    AppState.selectedExchange = action.replace('ex-', '');
    navigateTo('exchanges');
  } else if (action === 'home') {
    navigateTo('home');
  } else if (action === 'settings') {
    navigateTo('chart');
    setTimeout(() => {
      const btn = document.getElementById('btn-chart-settings');
      if (btn) btn.click();
    }, 120);
  } else if (action.startsWith('info-')) {
    openInfoModal(action);
  } else if (action.startsWith('tf-')) {
    const tf = action.replace('tf-', '');
    AppState.term.interval = tf;
    navigateTo('chart');
    setTimeout(() => ChartTerminal.loadActiveSymbol(), 120);
  } else if (action.startsWith('layout-')) {
    const lay = action.replace('layout-', '');
    navigateTo('chart');
    setTimeout(() => {
      const sel = document.getElementById('layout-select');
      if (sel) sel.value = lay;
      ChartTerminal.setLayout(lay);
    }, 120);
  } else if (action.startsWith('tool-')) {
    const tool = action.replace('tool-', '');
    navigateTo('chart');
    setTimeout(() => ChartTerminal.setDrawingTool(tool), 120);
  } else if (action.startsWith('type-')) {
    const chartType = action.replace('type-', '');
    navigateTo('chart');
    setTimeout(() => ChartTerminal.setChartType(chartType), 120);
  } else if (action === 'open-pine') {
    navigateTo('chart');
    setTimeout(() => document.getElementById('btn-open-formula-modal')?.click(), 140);
  } else if (action === 'share-link') {
    navigateTo('chart');
    setTimeout(() => ChartTerminal.createShareLink(), 140);
  } else if (action === 'toggle-theme') {
    applyTheme(AppState.theme === 'dark' ? 'light' : 'dark');
  } else if (action === 'quick-buy' || action === 'quick-sell') {
    navigateTo('chart');
    setTimeout(() => PaperBroker.executeQuickOrder(action === 'quick-buy' ? 'long' : 'short'), 250);
  } else if (action === 'open-backtest') {
    navigateTo('chart');
    setTimeout(() => document.querySelector('[data-drw-tab="backtest"]')?.click(), 180);
  } else if (action === 'open-montecarlo') {
    navigateTo('chart');
    setTimeout(() => {
      document.querySelector('[data-drw-tab="backtest"]')?.click();
      setTimeout(() => document.querySelector('[data-bt-sub="montecarlo"]')?.click(), 80);
    }, 180);
  } else if (action === 'open-prop') {
    navigateTo('chart');
    setTimeout(() => document.querySelector('[data-drw-tab="stats"]')?.click(), 180);
  } else if (action === 'open-dom') {
    navigateTo('chart');
    setTimeout(() => {
      ChartTerminal.setRightRailTab('orderbook', false);
      document.querySelector('[data-ob-tab="dom"]')?.click();
    }, 160);
  } else if (action === 'open-pulse') {
    navigateTo('chart');
    setTimeout(() => ChartTerminal.setRightRailTab('pulse', false), 160);
  } else if (action === 'open-calendar-dock') {
    navigateTo('chart');
    setTimeout(() => ChartTerminal.setRightRailTab('calendar', false), 160);
  } else if (action === 'open-mtf') {
    navigateTo('chart');
    setTimeout(() => ChartTerminal.setRightRailTab('mtf', false), 160);
  } else if (action === 'open-data-window') {
    navigateTo('chart');
    setTimeout(() => ChartTerminal.setRightRailTab('data', false), 140);
  } else if (action === 'open-objects') {
    navigateTo('chart');
    setTimeout(() => ChartTerminal.setRightRailTab('objects', false), 140);
  } else if (action === 'toggle-invert-scale') {
    navigateTo('chart');
    setTimeout(() => ChartTerminal.setScaleOption('invert'), 120);
  } else if (action === 'toggle-left-scale') {
    navigateTo('chart');
    setTimeout(() => ChartTerminal.setScaleOption('left'), 120);
  } else if (action === 'fit-time-only') {
    navigateTo('chart');
    setTimeout(() => ChartTerminal.fitTimeAxisOnly(), 120);
  } else if (action === 'reset-scale') {
    navigateTo('chart');
    setTimeout(() => ChartTerminal.resetChartScaleAndRange(), 120);
  } else if (action === 'toggle-session-breaks') {
    navigateTo('chart');
    setTimeout(() => ChartTerminal.toggleSessionBreaks(), 120);
  } else if (action === 'toggle-countdown') {
    navigateTo('chart');
    setTimeout(() => ChartTerminal.toggleCountdown(), 120);
  } else if (action === 'toggle-hide-drawings') {
    navigateTo('chart');
    setTimeout(() => document.getElementById('btn-toggle-drawings')?.click(), 120);
  } else if (action === 'clear-drawings') {
    navigateTo('chart');
    setTimeout(() => document.getElementById('btn-clear-drawings')?.click(), 120);
  } else if (action === 'export-png') {
    navigateTo('chart');
    setTimeout(() => document.getElementById('btn-screenshot')?.click(), 220);
  } else if (action === 'export-csv') {
    navigateTo('chart');
    setTimeout(() => ChartTerminal.exportOHLCToCSV(), 160);
  } else if (action === 'open-shortcuts') {
    openModal('shortcuts-modal');
  } else if (action === 'journal') {
    const url = PLATFORM_CONFIG.externalJournal && PLATFORM_CONFIG.externalJournal.url;
    if (url) {
      const a = document.createElement('a');
      a.href = url;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.click();
    }
  }
}

const GLOBAL_SEARCH_COMMANDS = [
  { id: 'cmd-chart', title: 'Süper Grafikler Terminali', sub: 'Canlı grafik, göstergeler ve çizim araçları', tag: 'Sayfa', action: 'chart' },
  { id: 'cmd-dom', title: 'DOM Fiyat Merdiveni & Derinlik', sub: 'Sağ panel dikey Bid/Ask derinlik merdiveni', tag: 'DOM', action: 'open-dom' },
  { id: 'cmd-pulse', title: 'Canlı Piyasa Nabzı & Sinyal Akışı', sub: 'RVOL liderleri, anlık teknik momentum ve uyarılar', tag: 'Nabız', action: 'open-pulse' },
  { id: 'cmd-mc', title: 'Monte Carlo Risk Simülatörü (1000x)', sub: '%5 / %50 / %95 özsermaye fan grafiği ve olasılık analizi', tag: 'Simülasyon', action: 'open-montecarlo' },
  { id: 'cmd-prop', title: 'Prop Challenge & Performans Analitiği', sub: 'Faz 1/2 ilerleme, Kelly %, R-Katı dağılımı ve Seans ısı haritası', tag: 'Prop', action: 'open-prop', tradingOnly: true },
  { id: 'cmd-replay', title: 'Bar Replay Strateji Simülatörü', sub: 'Geçmiş mumları geriye sararak test et (0.5x–10x + Sonraki Sinyal)', tag: 'Araç', action: 'replay' },
  { id: 'cmd-backtest', title: 'Strateji Backtest & 6-Strateji Kıyaslama', sub: 'EMA, RSI, BB, Supertrend, MACD, VWAP paralel test ve optimizer', tag: 'Araç', action: 'open-backtest' },
  { id: 'cmd-mtf', title: 'MTF Trend & Korelasyon Matrisi', sub: 'Çoklu zaman dilimi uyumu ve Pearson korelasyon ısı haritası', tag: 'Analiz', action: 'open-mtf' },
  { id: 'cmd-multi', title: 'Çoklu Grafik Düzeni (2×2)', sub: '4 grafiği tek ekranda izle', tag: 'Düzen', action: 'multichart' },
  { id: 'cmd-tf-1m', title: 'Zaman Dilimi: 1 Dakika (1dk)', sub: 'Skalp için 1m periyoduna geç', tag: 'Periyot', action: 'tf-1m' },
  { id: 'cmd-tf-3m', title: 'Zaman Dilimi: 3 Dakika (3dk)', sub: 'Hızlı momentum için 3m periyoduna geç', tag: 'Periyot', action: 'tf-3m' },
  { id: 'cmd-tf-5m', title: 'Zaman Dilimi: 5 Dakika (5dk)', sub: 'Gün içi 5m periyoduna geç', tag: 'Periyot', action: 'tf-5m' },
  { id: 'cmd-tf-15m', title: 'Zaman Dilimi: 15 Dakika (15dk)', sub: 'Terminali 15m periyoduna geçir', tag: 'Periyot', action: 'tf-15m' },
  { id: 'cmd-tf-30m', title: 'Zaman Dilimi: 30 Dakika (30dk)', sub: 'Seans içi 30m periyoduna geç', tag: 'Periyot', action: 'tf-30m' },
  { id: 'cmd-tf-1h', title: 'Zaman Dilimi: 1 Saat (1sa)', sub: 'Terminali 1h periyoduna geçir', tag: 'Periyot', action: 'tf-1h' },
  { id: 'cmd-tf-2h', title: 'Zaman Dilimi: 2 Saat (2sa)', sub: 'Orta vade 2h periyoduna geç', tag: 'Periyot', action: 'tf-2h' },
  { id: 'cmd-tf-4h', title: 'Zaman Dilimi: 4 Saat (4sa)', sub: 'Terminali 4h periyoduna geçir', tag: 'Periyot', action: 'tf-4h' },
  { id: 'cmd-tf-1d', title: 'Zaman Dilimi: Günlük (1G)', sub: 'Swing analiz için 1d periyoduna geç', tag: 'Periyot', action: 'tf-1d' },
  { id: 'cmd-tf-1w', title: 'Zaman Dilimi: Haftalık (1H)', sub: 'Makro trend için 1w periyoduna geç', tag: 'Periyot', action: 'tf-1w' },
  { id: 'cmd-type-candle', title: 'Grafik Türü: Standart Mum (Candlestick)', sub: 'Klasik OHLC mum grafik görünümü', tag: 'Grafik', action: 'type-candlestick' },
  { id: 'cmd-type-heikin', title: 'Grafik Türü: Heikin Ashi', sub: 'Gürültüsüz trend yumuşatmalı mumlar', tag: 'Grafik', action: 'type-heikin' },
  { id: 'cmd-type-renko', title: 'Grafik Türü: Renko Tuğla', sub: 'Zaman bağımsız sabit fiyat adımlı tuğlalar', tag: 'Grafik', action: 'type-renko' },
  { id: 'cmd-type-kagi', title: 'Grafik Türü: Kagi Dönüş Çizgisi', sub: 'Ters dönüş yüzdeli Kagi yapısı', tag: 'Grafik', action: 'type-kagi' },
  { id: 'cmd-type-range', title: 'Grafik Türü: Range Bar', sub: 'Sabit yüksek-düşük menzilli barlar', tag: 'Grafik', action: 'type-range' },
  { id: 'cmd-pine', title: 'Pine Script Özel Formül Editörü', sub: 'Çok satırlı Pine göstergesi yaz ve grafiğe ekle', tag: 'Pine', action: 'open-pine' },
  { id: 'cmd-share', title: 'Grafik Anlık Bağlantısı Paylaş (#share)', sub: 'Sembol, periyot, gösterge ve çizimleri link olarak kopyala', tag: 'Paylaş', action: 'share-link' },
  { id: 'cmd-lay-1', title: 'Düzen: Tek Grafik (1×1)', sub: 'Tek büyük grafik görünümüne dön', tag: 'Düzen', action: 'layout-1' },
  { id: 'cmd-lay-2', title: 'Düzen: İkili Grafik (2×1)', sub: 'İki yan yana grafik görünümü', tag: 'Düzen', action: 'layout-2' },
  { id: 'cmd-tool-trend', title: 'Çizim Aracı: Trend Çizgisi (Alt+T)', sub: 'Trend çizgisi çizim modunu aktif et', tag: 'Çizim', action: 'tool-trendline' },
  { id: 'cmd-tool-fib', title: 'Çizim Aracı: Fibonacci Retracement (Alt+F)', sub: 'Fibonacci geri çekilme aracı', tag: 'Çizim', action: 'tool-fib' },
  { id: 'cmd-tool-hline', title: 'Çizim Aracı: Yatay Seviye (Alt+H)', sub: 'Destek/direnç yatay çizgisi', tag: 'Çizim', action: 'tool-hline' },
  { id: 'cmd-tool-regchannel', title: 'Çizim Aracı: Regresyon Kanalı', sub: 'Otomatik ±2σ doğrusal regresyon kanalı', tag: 'Çizim', action: 'tool-regchannel' },
  { id: 'cmd-tool-xabcd', title: 'Çizim Aracı: XABCD Harmonik Formasyon', sub: '5-noktalı Gartley / Bat / Butterfly ölçümü', tag: 'Çizim', action: 'tool-xabcd' },
  { id: 'cmd-tool-pricerange', title: 'Çizim Aracı: Fiyat Aralığı (Price Range)', sub: 'İki seviye arası fiyat ve yüzde ölçümü', tag: 'Çizim', action: 'tool-pricerange' },
  { id: 'cmd-tool-long', title: 'Çizim Aracı: Long R:R Kutusu', sub: 'Alış risk-ödül hesaplama aracı', tag: 'Çizim', action: 'tool-long' },
  { id: 'cmd-tool-measure', title: 'Çizim Aracı: Ölçüm Cetveli', sub: 'Fiyat, yüzde ve bar ölçümü', tag: 'Çizim', action: 'tool-measure' },
  { id: 'cmd-theme', title: 'Tema Değiştir (Koyu / Açık)', sub: 'Koyu ve açık tema görünümünü değiştir', tag: 'Tema', action: 'toggle-theme' },
  { id: 'cmd-qbuy', title: 'Hızlı Piyasa AL / LONG Emri', sub: 'Aktif sembolde tek tık %1 risk ile Long aç', tag: 'İşlem', action: 'quick-buy', tradingOnly: true },
  { id: 'cmd-qsell', title: 'Hızlı Piyasa SAT / SHORT Emri', sub: 'Aktif sembolde tek tık %1 risk ile Short aç', tag: 'İşlem', action: 'quick-sell', tradingOnly: true },
  { id: 'cmd-shortcuts', title: 'Klavye Kısayolları Rehberi (Shift+?)', sub: 'Shift+Sürükle Cetvel, Ctrl+D Klon, Replay tuşları', tag: 'Rehber', action: 'open-shortcuts' },
  { id: 'cmd-markets', title: 'Piyasalar & Tarayıcı (Screener)', sub: 'RSI(14), RVOL, Derece Skoru, MTF Trend ve Formasyon taraması', tag: 'Sayfa', action: 'screener' },
  { id: 'cmd-add-account', title: 'Yeni İşlem Hesabı Ekle', sub: 'Prop Challenge, Demo, Spot veya Futures portföyü oluştur', tag: 'Hesap', action: 'add-account', tradingOnly: true },
  { id: 'cmd-auth', title: 'Hesap, Kayıt & Bulut Senkronizasyonu', sub: 'Google/E-posta girişi ve izleme listesi senkronizasyonu', tag: 'Sayfa', action: 'auth' },
  { id: 'cmd-futures', title: 'Vadeli İşlemler & Emtialar', sub: 'CL1! Petrol, NG1! Doğalgaz, GC1! Altın, HG1! Bakır', tag: 'Piyasa', action: 'mkt-futures' },
  { id: 'cmd-bonds', title: 'Sabit Getiri & Tahvil Eğrisi', sub: 'US10Y, META36, MSFT36, AAPL36 getirileri', tag: 'Piyasa', action: 'mkt-bonds' },
  { id: 'cmd-exchanges', title: 'Dünya Borsaları', sub: 'Binance, NASDAQ, NYSE, BIST, LSE, XETRA', tag: 'Sayfa', action: 'ex-BINANCE' },
  { id: 'cmd-options', title: 'Opsiyon & R:R Hesaplayıcı', sub: 'Risk yüzdesi, pozisyon büyüklüğü ve teminat hesabı', tag: 'Araç', action: 'info-options', tradingOnly: true },
  { id: 'cmd-cal', title: 'Terminal Ekonomik Takvim & Geri Sayım', sub: 'TCMB, Tarım Dışı İstihdam, FOMC saatleri ve grafik işaretleri', tag: 'Takvim', action: 'open-calendar-dock' },
  { id: 'cmd-alerts', title: 'Fiyat & Gösterge Alarmları', sub: 'Fiyat, RSI eşik ve EMA 9/21 kesişim alarmları', tag: 'Panel', action: 'alerts' },
  { id: 'cmd-data-win', title: 'Veri Penceresi (Data Window)', sub: 'İmleç altındaki OHLC ve tüm aktif gösterge değerleri', tag: 'Panel', action: 'open-data-window' },
  { id: 'cmd-objects', title: 'Nesne Ağacı Panelini Aç', sub: 'Grafikteki tüm çizimleri ve göstergeleri yönet', tag: 'Panel', action: 'open-objects' },
  { id: 'cmd-invert', title: 'Ters Fiyat Ölçeği (Alt+I)', sub: 'Sağ fiyat eksenini ters çevir / normale döndür', tag: 'Ölçek', action: 'toggle-invert-scale' },
  { id: 'cmd-left-scale', title: 'Sol Fiyat Eksenini Aç/Kapat', sub: 'Sol tarafta ikincil fiyat ekseni göster', tag: 'Ölçek', action: 'toggle-left-scale' },
  { id: 'cmd-fit-time', title: 'Sadece Zaman Eksenini Sığdır', sub: 'Fiyat zoomunu bozmadan zaman aralığını sıfırla', tag: 'Ölçek', action: 'fit-time-only' },
  { id: 'cmd-reset-scale', title: 'Grafik ve Ölçeği Sıfırla (0)', sub: 'Zaman ve fiyat ölçeğini fabrika görünümüne döndür', tag: 'Ölçek', action: 'reset-scale' },
  { id: 'cmd-sess-breaks', title: 'Gün / Seans Ayraçlarını Aç/Kapat', sub: 'Grafik üzerindeki seans ve gün ayracı çizgileri', tag: 'Görünüm', action: 'toggle-session-breaks' },
  { id: 'cmd-countdown', title: 'Mum Kapanış Geri Sayımı Aç/Kapat', sub: 'Aktif mumun kapanmasına kalan süreyi göster/gizle', tag: 'Görünüm', action: 'toggle-countdown' },
  { id: 'cmd-hide-draw', title: 'Tüm Çizimleri Gizle/Göster (Shift+H)', sub: 'Grafik üzerindeki çizimleri geçici gizle', tag: 'Çizim', action: 'toggle-hide-drawings' },
  { id: 'cmd-clear-draw', title: 'Aktif Sembol Çizimlerini Temizle', sub: 'Mevcut grafikteki tüm çizim nesnelerini kaldır', tag: 'Çizim', action: 'clear-drawings' },
  { id: 'cmd-export-png', title: 'Grafik Ekran Görüntüsü İndir (PNG)', sub: 'Çizimler ve göstergeler dahil PNG çıktı al', tag: 'Dışa Aktar', action: 'export-png' },
  { id: 'cmd-export-csv', title: 'OHLC Mum Verisini İndir (CSV)', sub: 'Aktif sembol ve zaman dilimi verisini CSV kaydet', tag: 'Dışa Aktar', action: 'export-csv' },
  { id: 'cmd-journal', title: 'Prop Journal · İşlem Günlüğü ↗', sub: 'Harici işlem günlüğü sitesini yeni sekmede aç', tag: 'Bağlantı', action: 'journal', tradingOnly: true }
];

const GLOBAL_SEARCH_INDICATORS = [
  { id: 'liquidity', title: 'Likidite Isı Haritası (Emir Duvarları)', sub: 'Grafik üzerinde yoğun alıcı/satıcı likidite şeritleri' },
  { id: 'smc', title: 'Smart Money: FVG & Order Block', sub: 'Otomatik 3-mumlu Imbalance (FVG) ve Order Block bölgeleri' },
  { id: 'sessions', title: 'Seans & PDH / PDL / PWH Seviyeleri', sub: 'Önceki gün ve hafta tepe/dip kilit fiyat seviyeleri' },
  { id: 'vpvr', title: 'Volume Profile & POC (VPVR)', sub: 'Fiyat seviyelerine göre yatay hacim histogramı ve POC' },
  { id: 'autosr', title: 'Otomatik Destek / Direnç Bölgeleri', sub: 'Swing tepe/dip kümelemeli akıllı S/R bantları' },
  { id: 'patterns', title: 'Mum Formasyonu Tarayıcı', sub: 'Yutan Boğa/Ayı, Çekiç, Kayan Yıldız, Sabah Yıldızı, Doji' },
  { id: 'div', title: 'RSI Uyumsuzluk (Divergence) Tespiti', sub: 'Otomatik boğa ve ayı RSI uyumsuzluk işaretçileri' },
  { id: 'mtf_ema', title: 'MTF EMA(20) — Üst Zaman Dilimi', sub: '4sa/1G üst zaman dilimi trend ortalaması' },
  { id: 'rsi_ma', title: 'RSI(14) + EMA Sinyal Çizgisi', sub: 'Alt panelde RSI momentum ve sinyal kesişimi' },
  { id: 'obv_ema', title: 'OBV + EMA(20) Hacim Trendi', sub: 'Alt panelde hacim akışı ve ortalama filtresi' },
  { id: 'custom_formula', title: 'Özel Pine Script Betiği', sub: 'Kullanıcı tanımlı çok satırlı Pine formülü' },
  { id: 'sma20', title: 'SMA (20) — Basit Hareketli Ortalama', sub: 'Trend takip çizgisi' },
  { id: 'sma50', title: 'SMA (50) — Orta Vadeli Ortalama', sub: 'Ana trend filtresi' },
  { id: 'ema9', title: 'EMA (9) — Hızlı Üssel Ortalama', sub: 'Momentum takibi' },
  { id: 'ema21', title: 'EMA (21) — Dinamik Destek/Direnç', sub: 'Swing işlem ortalaması' },
  { id: 'ema50', title: 'EMA (50) — Orta Trend Ortalaması', sub: 'Kurumsal trend desteği' },
  { id: 'ema200', title: 'EMA (200) — Ana Trend Filtresi', sub: 'Uzun vadeli boğa/ayı eşiği' },
  { id: 'vwma20', title: 'VWMA (20) — Hacim Ağırlıklı Ortalama', sub: 'Hacim destekli fiyat ortalaması' },
  { id: 'hma20', title: 'HMA (20) — Hull Hareketli Ortalama', sub: 'Düşük gecikmeli hızlı trend ortalaması' },
  { id: 'ema_ribbon', title: 'EMA Ribbon (8 / 13 / 21 / 34 / 55)', sub: '5 katmanlı dinamik trend kurdelesi' },
  { id: 'pivot_hl', title: 'Swing Tepe / Dip Etiketleri (PH / PL)', sub: 'Otomatik yapısal Pivot High / Low noktaları' },
  { id: 'price_gaps', title: 'Fiyat Boşluğu (Price Gap) Bölgeleri', sub: 'Kapanmamış boşluk kutuları ve dolum yüzdesi' },
  { id: 'round_levels', title: 'Psikolojik Yuvarlak Fiyat Seviyeleri', sub: 'Ölçeğe uyarlı psikolojik tam sayı seviyeleri' },
  { id: 'bb', title: 'Bollinger Bantları (20, 2)', sub: 'Volatilite sıkışma bantları' },
  { id: 'keltner', title: 'Keltner Kanalı (20, 2)', sub: 'EMA + ATR tabanlı dinamik volatilite kanalı' },
  { id: 'ichimoku', title: 'Ichimoku Bulutu (9, 26, 52)', sub: 'Tenkan, Kijun, Senkou Span A/B denge bulutu' },
  { id: 'psar', title: 'Parabolic SAR (0.02, 0.2)', sub: 'Trend takip stop-and-reverse noktaları' },
  { id: 'pivots', title: 'Pivot Noktaları (PP / R1-R2 / S1-S2)', sub: 'Günlük/seanslık destek ve direnç seviyeleri' },
  { id: 'donchian', title: 'Donchian Kanalı (20)', sub: 'Kırılım alt ve üst bant kanalı' },
  { id: 'supertrend', title: 'Supertrend (10, 3)', sub: 'ATR tabanlı trend dönüş göstergesi' },
  { id: 'vwap', title: 'VWAP — Hacim Ağırlıklı Ortalama', sub: 'Gün içi kurumsal maliyet seviyesi' },
  { id: 'rsi', title: 'RSI (14) — Göreceli Güç Endeksi', sub: 'Alt panel aşırı alım/satım osilatörü' },
  { id: 'stochrsi', title: 'Stochastic RSI (%K / %D)', sub: 'Alt panel hassas momentum dönüşü' },
  { id: 'macd', title: 'MACD (12, 26, 9)', sub: 'Alt panel momentum ve histogram' },
  { id: 'cci', title: 'CCI (20) — Emtia Kanal Endeksi', sub: 'Alt panel ±100 trend sapma osilatörü' },
  { id: 'atr', title: 'ATR (14) — Ortalama Gerçek Aralık', sub: 'Volatilite ve stop mesafesi ölçümü' },
  { id: 'willr', title: 'Williams %R (14) — Alt Panel', sub: 'Aşırı alım (-20) ve aşırı satım (-80) osilatörü' },
  { id: 'obv', title: 'OBV — Hacim Birikim Akışı', sub: 'Alt panel akıllı para hacim akışı' },
  { id: 'adx', title: 'ADX (14) & +DI/-DI — Trend Gücü', sub: 'Alt panel trend ivmesi ve yön ayrımı' },
  { id: 'cvd', title: 'CVD — Kümülatif Hacim Deltası', sub: 'Alıcı vs satıcı net hacim baskısı alt paneli' },
  { id: 'mfi', title: 'MFI (14) — Para Akışı Endeksi', sub: 'Hacim ağırlıklı RSI aşırı alım/satım alt paneli' },
  { id: 'cmf', title: 'CMF (20) — Chaikin Para Akışı', sub: 'Pozitif/negatif birikim ve dağıtım alt paneli' },
  { id: 'roc', title: 'ROC (12) — Değişim Hızı Momentum', sub: 'Fiyat değişim ivmesi yüzdesi alt paneli' }
];

let _gsActiveIdx = 0;


function openGlobalSearchModal() {
  const inp = document.getElementById('global-search-input');
  if (inp) inp.value = '';
  _gsActiveIdx = 0;
  renderGlobalSearchResults();
  openModal('global-search-modal');
  setTimeout(() => { if (inp) inp.focus(); }, 40);
}

function renderGlobalSearchResults() {
  const box = document.getElementById('global-search-results');
  const inp = document.getElementById('global-search-input');
  if (!box || !inp) return;
  const qRaw = inp.value.trim();
  const isCmdPrefix = qRaw.startsWith('>');
  const qClean = (isCmdPrefix ? qRaw.slice(1) : qRaw).trim();
  const q = qClean.toLowerCase();
  const cat = isCmdPrefix ? 'command' : (AppState.globalSearchCat || 'all');
  let html = '';

  if (cat === 'all' || cat === 'symbol') {
    const syms = DataLayer.getAllAssets().filter(a =>
      !q || a.symbol.toLowerCase().includes(q) || a.name.toLowerCase().includes(q) || a.exchange.toLowerCase().includes(q)
    ).slice(0, cat === 'symbol' ? 20 : 6);
    html += syms.map(a => `
      <button type="button" class="mover-row" data-gs-sym="${a.symbol}">
        <div class="mover-left">
          <span class="mover-sym">${highlightMatch(a.symbol, qClean)}</span>
          <span class="mover-sub">${highlightMatch(a.name, qClean)} · ${a.exchange} · ${a.isLive ? 'Binance canlı' : 'örnek veri'}</span>
        </div>
        <div class="mover-right mono">
          <div>${formatPrice(a.price, a.decimals)}</div>
          <div class="${a.changePct >= 0 ? 'positive' : 'negative'}" style="font-size:11.5px;">${formatPct(a.changePct)}</div>
        </div>
      </button>
    `).join('');
  }

  if (FEATURE_FLAGS.SHOW_TRADING && (cat === 'all' || cat === 'position')) {
    const posList = (PaperBroker.state.positions || []).filter(p => !q || p.symbol.toLowerCase().includes(q) || (p.setupTag || '').toLowerCase().includes(q));
    const ordList = (PaperBroker.state.orders || []).filter(o => !q || o.symbol.toLowerCase().includes(q));
    html += posList.map(p => {
      const mk = PaperBroker.getMarkPrice(p.symbol) || p.entry;
      const pnl = (p.side === 'long' ? (mk - p.entry) : (p.entry - mk)) * p.qty;
      return `
        <button type="button" class="mover-row" data-gs-pos="${p.symbol}">
          <div class="mover-left">
            <span class="mover-sym">Açık: ${p.symbol} (${p.side.toUpperCase()})</span>
            <span class="mover-sub">${p.qty} adet · Giriş ${p.entry} · ${escapeHtml(p.setupTag || 'Trend')}</span>
          </div>
          <span class="mono ${pnl >= 0 ? 'positive' : 'negative'}" style="font-weight:700;">${pnl >= 0 ? '+' : ''}${pnl.toFixed(2)} $</span>
        </button>
      `;
    }).join('');
    html += ordList.map(o => `
      <button type="button" class="mover-row" data-gs-pos="${o.symbol}">
        <div class="mover-left">
          <span class="mover-sym">Bekleyen ${o.orderType.toUpperCase()}: ${o.symbol}</span>
          <span class="mover-sub">${o.side.toUpperCase()} · ${o.qty} adet @ ${o.entry}</span>
        </div>
        <span class="muted-tag">Emir</span>
      </button>
    `).join('');
  }

  if (cat === 'all' || cat === 'strategy') {
    const strats = STRATEGY_META.filter(s => !q || s.name.toLowerCase().includes(q) || s.id.toLowerCase().includes(q));
    html += strats.map(s => `
      <button type="button" class="mover-row" data-gs-strat="${s.id}">
        <div class="mover-left">
          <span class="mover-sym">${highlightMatch(s.name, qClean)}</span>
          <span class="mover-sub">Backtest laboratuvarında aktif sembol üzerinde test et</span>
        </div>
        <span class="muted-tag">Strateji</span>
      </button>
    `).join('');
  }

  if (cat === 'all' || cat === 'screener') {
    const presets = (AppState.prefs.customScreeners || []).filter(p => !q || p.name.toLowerCase().includes(q));
    html += presets.map(p => `
      <button type="button" class="mover-row" data-gs-sc="${p.id}">
        <div class="mover-left">
          <span class="mover-sym">${highlightMatch(p.name, qClean)}</span>
          <span class="mover-sub">Kayıtlı özel tarama şablonunu Piyasalar sayfasında uygula</span>
        </div>
        <span class="muted-tag">Tarayıcı</span>
      </button>
    `).join('');
  }

  if (cat === 'all' || cat === 'indicator') {
    const inds = GLOBAL_SEARCH_INDICATORS.filter(i =>
      !q || i.title.toLowerCase().includes(q) || i.sub.toLowerCase().includes(q) || i.id.includes(q)
    );
    html += inds.map(i => {
      const isActive = AppState.term.indicators.has(i.id);
      return `
        <button type="button" class="mover-row" data-gs-ind="${i.id}">
          <div class="mover-left">
            <span class="mover-sym">${highlightMatch(i.title, qClean)}</span>
            <span class="mover-sub">${highlightMatch(i.sub, qClean)}</span>
          </div>
          <span class="${isActive ? 'positive' : 'muted-tag'}" style="font-size:11.5px;font-weight:700;">${isActive ? 'Aktif ✓' : '+ Ekle'}</span>
        </button>
      `;
    }).join('');
  }

  if (cat === 'all' || cat === 'command') {
    const cmds = GLOBAL_SEARCH_COMMANDS.filter(c =>
      (!c.tradingOnly || FEATURE_FLAGS.SHOW_TRADING) &&
      (!q || c.title.toLowerCase().includes(q) || c.sub.toLowerCase().includes(q) || (c.tag && c.tag.toLowerCase().includes(q)) || c.action.toLowerCase().includes(q))
    );
    html += cmds.map(c => `
      <button type="button" class="mover-row" data-gs-cmd="${c.action}">
        <div class="mover-left">
          <span class="mover-sym">${highlightMatch(c.title, qClean)}</span>
          <span class="mover-sub">${highlightMatch(c.sub, qClean)}</span>
        </div>
        <span class="cmd-item-badge">${escapeHtml(c.tag)}</span>
      </button>
    `).join('');
  }

  box.innerHTML = html || `
    <div class="empty-state">
      <div>Aramanızla eşleşen sonuç bulunamadı.</div>
      <button type="button" class="btn btn-secondary" id="gs-reset-btn" style="margin-top:8px;padding:5px 12px;font-size:12px;">Aramayı Sıfırla</button>
    </div>
  `;
  box.querySelector('#gs-reset-btn')?.addEventListener('click', () => {
    inp.value = '';
    AppState.globalSearchCat = 'all';
    document.querySelectorAll('#global-search-cats .seg-tab').forEach(b => b.classList.toggle('active', b.getAttribute('data-gs-cat') === 'all'));
    renderGlobalSearchResults();
    inp.focus();
  });
  const rows = box.querySelectorAll('.mover-row');
  if (rows.length) {
    _gsActiveIdx = Math.max(0, Math.min(rows.length - 1, _gsActiveIdx));
    rows[_gsActiveIdx].classList.add('kb-active');
  }

  box.querySelectorAll('[data-gs-sym]').forEach(btn => {
    btn.addEventListener('click', () => {
      closeModal('global-search-modal');
      openSymbolInChart(btn.getAttribute('data-gs-sym'));
    });
  });
  box.querySelectorAll('[data-gs-pos]').forEach(btn => {
    btn.addEventListener('click', () => {
      closeModal('global-search-modal');
      openSymbolInChart(btn.getAttribute('data-gs-pos'));
      setTimeout(() => document.querySelector('[data-drw-tab="trade"]')?.click(), 80);
    });
  });
  box.querySelectorAll('[data-gs-strat]').forEach(btn => {
    btn.addEventListener('click', () => {
      const stratId = btn.getAttribute('data-gs-strat');
      closeModal('global-search-modal');
      if (AppState.route !== 'chart') navigateTo('chart');
      setTimeout(() => {
        const sel = document.getElementById('bt-strategy');
        if (sel) sel.value = stratId;
        document.querySelector('[data-drw-tab="backtest"]')?.click();
        ChartTerminal.setBtSubMode('single');
      }, 100);
    });
  });
  box.querySelectorAll('[data-gs-sc]').forEach(btn => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-gs-sc');
      closeModal('global-search-modal');
      applySavedScreenerPreset(id);
      navigateTo('markets');
    });
  });
  box.querySelectorAll('[data-gs-cmd]').forEach(btn => {
    btn.addEventListener('click', () => {
      closeModal('global-search-modal');
      handleMegaAction(btn.getAttribute('data-gs-cmd'));
    });
  });
  box.querySelectorAll('[data-gs-ind]').forEach(btn => {
    btn.addEventListener('click', () => {
      const ind = btn.getAttribute('data-gs-ind');
      if (AppState.term.indicators.has(ind)) AppState.term.indicators.delete(ind);
      else AppState.term.indicators.add(ind);
      closeModal('global-search-modal');
      if (AppState.route !== 'chart') {
        navigateTo('chart');
      } else {
        ChartTerminal.rebuildSeries();
      }
      showToast(`${ind.toUpperCase()} göstergesi güncellendi.`, 'info');
    });
  });
}


function navigateTo(route, symbol) {
  if (symbol) {
    AppState.term.symbol = symbol;
  }
  const targetHash = '#' + route;
  if (window.location.hash !== targetHash) {
    window.location.hash = targetHash;
  } else {
    handleRouteChange();
  }
}

function openSymbolInChart(symbol) {
  AppState.term.symbol = symbol;
  navigateTo('chart', symbol);
}

function handleRouteChange() {
  const fullHash = window.location.hash || '#home';
  if (fullHash.startsWith('#share=')) {
    const ok = ChartTerminal.applySharedSnapshot(fullHash.slice('#share='.length));
    try { history.replaceState(null, '', '#chart'); } catch {}
    if (ok) showToast('Paylaşılan analiz görünümü yüklendi.', 'success');
  }
  const raw = (window.location.hash || '#home').replace('#', '').split('?')[0];
  const route = VALID_ROUTES.includes(raw) ? raw : 'home';
  const prevRoute = AppState.route;
  AppState.route = route;
  document.body.classList.toggle('terminal-mode', route === 'chart');
  document.body.classList.toggle('route-chart', route === 'chart');
  closeAllMegaMenus();
  document.getElementById('header-acct-switcher')?.classList.remove('open');
  document.getElementById('term-nav-wrap')?.classList.remove('open');

  // Grafik sekmesinden çıkıldığında tüm WebSocket ve zamanlayıcıları kesin kapat
  if (prevRoute === 'chart' && route !== 'chart') {
    ChartTerminal.teardownStreams();
  }
  if (route !== 'home') {
    stopHomeLiveLoop();
    HeroWorldGlobe.stop();
    HomeChartShowcase.destroyAll();
  }

  document.querySelectorAll('.page-section').forEach(sec => {
    sec.classList.toggle('active', sec.id === 'page-' + route);
  });

  document.querySelectorAll('.nav-link[data-route], .mobile-nav-link[data-route]').forEach(link => {
    link.classList.toggle('active', link.getAttribute('data-route') === route);
  });

  // Mobil çekmeceyi kapat
  document.getElementById('mobile-drawer').classList.remove('mobile-open');

  if (route === 'home') {
    renderHomePage();
    HeroWorldGlobe.mount();
    startHomeLiveLoop();
  }
  if (route === 'markets') renderMarketsTable();
  if (route === 'exchanges') renderExchangesPage();
  if (route === 'auth') renderAuthPage();
  if (route === 'chart') {
    AccountManager.updateTerminalChip();
    requestAnimationFrame(() => {
      ChartTerminal.mountOrUpdate();
    });
  }
}

function openModal(id) {
  document.getElementById(id).classList.add('open');
}

function closeModal(id) {
  document.getElementById(id).classList.remove('open');
}

let symbolModalMode = 'chart'; // 'chart' | 'watchlist' | 'compare'
let symbolModalCat = 'all';
let _symModalActiveIdx = 0;

function openSymbolModal(mode = 'chart') {
  symbolModalMode = mode;
  _symModalActiveIdx = 0;
  const titles = {
    chart: 'Sembol Seç',
    watchlist: 'İzleme Listesine Sembol Ekle',
    compare: 'Karşılaştırma Sembolü Seç (+)'
  };
  document.getElementById('symbol-modal-title').textContent = titles[mode] || 'Sembol Seç';
  document.getElementById('symbol-modal-search').value = '';
  renderSymbolModalList();
  openModal('symbol-modal');
  setTimeout(() => document.getElementById('symbol-modal-search').focus(), 40);
}

function renderSymbolModalList() {
  const qRaw = document.getElementById('symbol-modal-search').value.trim();
  const q = qRaw.toLowerCase();
  const items = DataLayer.getAllAssets().filter(a => {
    if (symbolModalCat !== 'all' && a.category !== symbolModalCat) return false;
    if (!q) return true;
    return a.symbol.toLowerCase().includes(q) || a.name.toLowerCase().includes(q);
  });
  const box = document.getElementById('symbol-modal-list');
  box.innerHTML = items.map(a => `
    <button type="button" class="mover-row" data-pick-sym="${a.symbol}">
      <div class="mover-left">
        <span class="mover-sym">${highlightMatch(a.symbol, qRaw)}</span>
        <span class="mover-sub">${highlightMatch(a.name, qRaw)} · ${a.exchange} · ${a.isLive ? 'Binance canlı' : 'örnek veri'}</span>
      </div>
      <div class="mover-right mono">
        <div>${formatPrice(a.price, a.decimals)}</div>
        <div class="${a.changePct >= 0 ? 'positive' : 'negative'}" style="font-size:11.5px;">${formatPct(a.changePct)}</div>
      </div>
    </button>
  `).join('') || '<div class="empty-state">Sembol bulunamadı.</div>';
  const rows = box.querySelectorAll('.mover-row');
  if (rows.length) {
    _symModalActiveIdx = Math.max(0, Math.min(rows.length - 1, _symModalActiveIdx));
    rows[_symModalActiveIdx].classList.add('kb-active');
  }

  box.querySelectorAll('[data-pick-sym]').forEach(btn => {
    btn.addEventListener('click', () => {
      const sym = btn.getAttribute('data-pick-sym');
      closeModal('symbol-modal');
      if (symbolModalMode === 'watchlist') {
        const res = ChartTerminal.addSymbolToActiveWatchlist(sym);
        if (res.added) {
          showToast(res.folderName ? `${sym} "${res.folderName}" listesine eklendi.` : `${sym} izleme listesine eklendi.`, 'success');
        } else {
          showToast(`${sym} zaten aktif izleme listesinde.`, 'info');
        }
      } else if (symbolModalMode === 'compare') {
        ChartTerminal.setCompareSymbol(sym);
      } else {
        AppState.term.symbol = sym;
        ChartTerminal.loadActiveSymbol();
      }
    });
  });
}

// =========================================================================
// 12. OLAY BAĞLANTILARI VE BAŞLATMA (TEK SEFERLİK)
// =========================================================================
function bindAllEvents() {
  // Tema geçişi
  document.getElementById('theme-toggle').addEventListener('click', () => {
    applyTheme(AppState.theme === 'dark' ? 'light' : 'dark');
  });

  // Bildirim Merkezi (Sinyal & Alarm Geçmişi)
  const notifBtn = document.getElementById('btn-notif-center');
  const termNotifBtn = document.getElementById('term-notif-btn');
  const notifMenu = document.getElementById('notif-center-menu');
  [notifBtn, termNotifBtn].forEach(btn => {
    btn?.addEventListener('click', e => {
      e.stopPropagation();
      ChartTerminal.openFixedPopover(btn, notifMenu);
      if (notifMenu?.classList.contains('open')) NotifCenter.markRead();
    });
  });
  document.getElementById('btn-notif-clear')?.addEventListener('click', e => {
    e.stopPropagation();
    NotifCenter.clear();
    showToast('Bildirim geçmişi temizlendi.', 'info');
  });

  // Üst Mega Menüler & Global Arama (Ctrl+K)
  document.querySelectorAll('[data-mega-trigger]').forEach(btn => {
    btn.addEventListener('click', e => {
      e.stopPropagation();
      const wrap = btn.closest('.nav-dropdown-wrap');
      const willOpen = !wrap.classList.contains('open');
      closeAllMegaMenus();
      document.getElementById('header-acct-switcher')?.classList.remove('open');
      if (willOpen) {
        wrap.classList.add('open');
        btn.setAttribute('aria-expanded', 'true');
      }
    });
  });

  document.querySelectorAll('.mega-item[data-mega-action]').forEach(btn => {
    btn.addEventListener('click', e => {
      e.stopPropagation();
      handleMegaAction(btn.getAttribute('data-mega-action'));
    });
  });

  // Terminal sol üst navigasyon menüsü (☰) & hesap çipi
  document.getElementById('term-nav-trigger')?.addEventListener('click', e => {
    e.stopPropagation();
    const trigger = document.getElementById('term-nav-trigger');
    const navMenu = document.getElementById('term-nav-menu');
    ChartTerminal.openFixedPopover(trigger, navMenu);
  });
  document.querySelectorAll('#term-nav-menu [data-term-nav]').forEach(btn => {
    btn.addEventListener('click', () => {
      const act = btn.getAttribute('data-term-nav');
      ChartTerminal.closeAllFixedPopovers();
      if (act === 'theme') applyTheme(AppState.theme === 'dark' ? 'light' : 'dark');
      else handleMegaAction(act);
    });
  });
  document.getElementById('term-account-chip')?.addEventListener('click', () => navigateTo('auth'));

  document.addEventListener('click', e => {
    if (!e.target.closest('.nav-dropdown-wrap')) {
      closeAllMegaMenus();
    }
    if (!e.target.closest('#header-acct-switcher')) {
      document.getElementById('header-acct-switcher')?.classList.remove('open');
    }
    if (!e.target.closest('#term-nav-wrap') && !e.target.closest('#term-nav-menu')) {
      document.getElementById('term-nav-wrap')?.classList.remove('open');
      document.getElementById('term-nav-menu')?.classList.remove('open');
    }
    if (!e.target.closest('.dropdown-anchor') && !e.target.closest('.dropdown-menu.fixed-popover')) {
      document.querySelectorAll('.dropdown-menu.fixed-popover.open').forEach(m => m.classList.remove('open'));
    }
    if (!e.target.closest('#chart-context-menu')) {
      ChartTerminal.closeContextMenu();
    }
    const pop = document.getElementById('goto-date-popover');
    if (pop && pop.classList.contains('open') && !e.target.closest('#goto-date-popover') && !e.target.closest('#btn-goto-date')) {
      pop.classList.remove('open');
    }
    const colsMenu = document.getElementById('markets-cols-menu');
    if (colsMenu && colsMenu.classList.contains('open') && !e.target.closest('.markets-cols-wrap')) {
      colsMenu.classList.remove('open');
    }
  });

  document.getElementById('home-calendar-tbody')?.addEventListener('click', e => {
    const btn = e.target.closest('[data-cal-rem]');
    if (!btn) return;
    const key = btn.getAttribute('data-cal-rem');
    const list = AppState.prefs.calReminders || [];
    if (list.includes(key)) {
      AppState.prefs.calReminders = list.filter(x => x !== key);
      showToast('Ekonomik takvim hatırlatıcısı kapatıldı.', 'info');
    } else {
      AppState.prefs.calReminders = [...list, key];
      AudioEngine.playChime('alert');
      showToast('Ekonomik takvim hatırlatıcısı aktif edildi.', 'success');
    }
    savePrefs();
    renderHomeCalendar();
  });

  document.getElementById('mobile-add-acct-btn')?.addEventListener('click', () => {
    document.getElementById('mobile-drawer')?.classList.remove('mobile-open');
    openModal('account-modal');
    setTimeout(() => document.getElementById('acc-name')?.focus(), 40);
  });

  document.getElementById('topbar-search-btn')?.addEventListener('click', openGlobalSearchModal);
  document.getElementById('mobile-search-trigger')?.addEventListener('click', () => {
    document.getElementById('mobile-drawer').classList.remove('mobile-open');
    openGlobalSearchModal();
  });
  const gsInp = document.getElementById('global-search-input');
  gsInp?.addEventListener('input', () => {
    _gsActiveIdx = 0;
    renderGlobalSearchResults();
  });
  gsInp?.addEventListener('keydown', e => {
    const rows = Array.from(document.querySelectorAll('#global-search-results .mover-row'));
    if (!rows.length) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      _gsActiveIdx = (_gsActiveIdx + 1) % rows.length;
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      _gsActiveIdx = (_gsActiveIdx - 1 + rows.length) % rows.length;
    } else if (e.key === 'Enter') {
      e.preventDefault();
      rows[_gsActiveIdx]?.click();
      return;
    } else {
      return;
    }
    rows.forEach((r, idx) => r.classList.toggle('kb-active', idx === _gsActiveIdx));
    rows[_gsActiveIdx]?.scrollIntoView({ block: 'nearest' });
  });
  document.querySelectorAll('#global-search-cats [data-gs-cat]').forEach(tab => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('#global-search-cats [data-gs-cat]').forEach(t => t.classList.remove('active'));
      tab.classList.add('active');
      AppState.globalSearchCat = tab.getAttribute('data-gs-cat');
      renderGlobalSearchResults();
    });
  });

  // Mobil hamburger menü
  document.getElementById('mobile-menu-btn').addEventListener('click', () => {
    document.getElementById('mobile-drawer').classList.toggle('mobile-open');
  });

  // Hero butonları, BTC kartı ve aşağı kaydırma
  document.getElementById('hero-open-chart').addEventListener('click', () => {
    openSymbolInChart(AppState.term.symbol || 'BTCUSDT');
  });
  document.getElementById('hero-open-replay')?.addEventListener('click', () => {
    AppState.term.indicators.add('killzones');
    openSymbolInChart(HeroWorldGlobe.getActiveHub()?.symbol || 'EURUSD');
    setTimeout(() => {
      if (!AppState.term.replay.active) ChartTerminal.rewind60();
    }, 220);
  });
  document.querySelectorAll('#sc-mode-tabs [data-sc-mode]').forEach(tab => {
    tab.addEventListener('click', () => {
      AppState.homeShowcaseMode = tab.getAttribute('data-sc-mode');
      renderSuperchartsShowcase();
    });
  });
  document.getElementById('hero-scroll-btn')?.addEventListener('click', () => {
    scrollToHomeSection('home-supercharts-showcase');
  });
  document.querySelectorAll('#hero-btc-tf-tabs [data-hero-tf]').forEach(btn => {
    btn.addEventListener('click', e => {
      e.stopPropagation();
      const tf = btn.getAttribute('data-hero-tf');
      if (!tf) return;
      AppState.prefs.heroTf = tf;
      savePrefs();
      document.querySelectorAll('#hero-btc-tf-tabs [data-hero-tf]').forEach(b => b.classList.toggle('active', b === btn));
      const actAsset = DataLayer.findAsset(HeroWorldGlobe.getActiveHub()?.symbol || 'BTCUSDT');
      HomeChartShowcase.mountOrUpdateHeroBtc(actAsset, true);
    });
  });
  const heroBtcCard = document.getElementById('hero-btc-card');
  if (heroBtcCard) {
    heroBtcCard.addEventListener('click', e => {
      if (e.target.closest('#hero-btc-tf-tabs')) return;
      openSymbolInChart(HeroWorldGlobe.getActiveHub()?.symbol || 'BTCUSDT');
    });
    heroBtcCard.addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        openSymbolInChart(HeroWorldGlobe.getActiveHub()?.symbol || 'BTCUSDT');
      }
    });
  }
  document.querySelectorAll('[data-open-sym]').forEach(btn => {
    btn.addEventListener('click', () => openSymbolInChart(btn.getAttribute('data-open-sym')));
  });

  // Ana sayfa sekmeleri
  document.querySelectorAll('#home-summary-tabs .seg-tab').forEach(tab => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('#home-summary-tabs .seg-tab').forEach(t => t.classList.remove('active'));
      tab.classList.add('active');
      AppState.homeSummaryCat = tab.getAttribute('data-sum-cat');
      renderHomeSummary();
    });
  });

  document.querySelectorAll('#heatmap-tabs .seg-tab').forEach(tab => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('#heatmap-tabs .seg-tab').forEach(t => t.classList.remove('active'));
      tab.classList.add('active');
      AppState.heatmapCat = tab.getAttribute('data-heat-cat');
      renderHomeHeatmap();
    });
  });

  document.querySelectorAll('#calendar-impact-tabs .seg-tab').forEach(tab => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('#calendar-impact-tabs .seg-tab').forEach(t => t.classList.remove('active'));
      tab.classList.add('active');
      AppState.calendarImpact = tab.getAttribute('data-cal-imp');
      renderHomeCalendar();
    });
  });

  document.querySelectorAll('#calendar-currency-tabs [data-cal-ccy]').forEach(tab => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('#calendar-currency-tabs [data-cal-ccy]').forEach(t => t.classList.remove('active'));
      tab.classList.add('active');
      AppState.calendarCurrency = tab.getAttribute('data-cal-ccy') || 'all';
      renderHomeCalendar();
    });
  });

  document.querySelectorAll('#screener-view-tabs [data-sc-view]').forEach(tab => {
    tab.addEventListener('click', () => {
      AppState.screenerView = tab.getAttribute('data-sc-view') || 'overview';
      renderMarketsTable();
    });
  });
  document.getElementById('markets-cols-btn')?.addEventListener('click', e => {
    e.stopPropagation();
    document.getElementById('markets-cols-menu')?.classList.toggle('open');
  });
  document.querySelectorAll('#markets-cols-menu [data-sc-col]').forEach(chk => {
    chk.addEventListener('change', () => {
      const key = chk.getAttribute('data-sc-col');
      if (!key) return;
      AppState.prefs.screenerCols = { ...DEFAULT_PREFS.screenerCols, ...(AppState.prefs.screenerCols || {}), [key]: chk.checked };
      savePrefs();
      FirebaseBridge?.scheduleChartStateSync?.();
      renderMarketsTable();
    });
  });

  document.querySelectorAll('#ideas-sort-tabs .seg-tab').forEach(tab => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('#ideas-sort-tabs .seg-tab').forEach(t => t.classList.remove('active'));
      tab.classList.add('active');
      AppState.ideasTab = tab.getAttribute('data-ideas-tab');
      renderHomeIdeas();
    });
  });

  document.getElementById('ipo-scroll-left')?.addEventListener('click', () => {
    document.getElementById('home-ipo-scroll')?.scrollBy({ left: -260, behavior: 'smooth' });
  });
  document.getElementById('ipo-scroll-right')?.addEventListener('click', () => {
    document.getElementById('home-ipo-scroll')?.scrollBy({ left: 260, behavior: 'smooth' });
  });

  // Piyasalar sekmeleri, tarama filtreleri, arama ve sıralama
  document.querySelectorAll('#markets-tabs .seg-tab').forEach(tab => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('#markets-tabs .seg-tab').forEach(t => t.classList.remove('active'));
      tab.classList.add('active');
      AppState.marketsCat = tab.getAttribute('data-mkt-cat');
      renderMarketsTable();
    });
  });

  document.getElementById('markets-search').addEventListener('input', e => {
    AppState.marketsSearch = e.target.value;
    renderMarketsTable();
  });

  document.getElementById('markets-clear-search').addEventListener('click', () => {
    AppState.marketsSearch = '';
    document.getElementById('markets-search').value = '';
    renderMarketsTable();
  });

  const syncScreenerControls = () => {
    const p = document.getElementById('screener-perf');
    const s = document.getElementById('screener-signal');
    const r = document.getElementById('screener-rsi');
    const ex = document.getElementById('screener-exchange');
    const vo = document.getElementById('screener-volat');
    const vl = document.getElementById('screener-vol');
    if (p) p.value = AppState.screener.perf || 'all';
    if (s) s.value = AppState.screener.signal || 'all';
    if (r) r.value = AppState.screener.rsi || 'all';
    if (ex) ex.value = AppState.screener.exchange || 'all';
    if (vo) vo.value = AppState.screener.volat || 'all';
    if (vl) vl.value = String(AppState.screener.vol || 0);
    document.querySelectorAll('#markets-tabs .seg-tab').forEach(t => {
      t.classList.toggle('active', t.getAttribute('data-mkt-cat') === (AppState.marketsCat || 'all'));
    });
    document.querySelectorAll('#screener-presets .preset-chip[data-sc-preset]').forEach(c => {
      c.classList.toggle('active', c.getAttribute('data-sc-preset') === (AppState.screener.preset || 'all'));
    });
  };

  document.querySelectorAll('#screener-presets .preset-chip[data-sc-preset]').forEach(chip => {
    chip.addEventListener('click', () => {
      const preset = chip.getAttribute('data-sc-preset');
      AppState.screener = { perf: 'all', signal: 'all', rsi: 'all', exchange: 'all', volat: 'all', vol: 0, preset };
      AppState.marketsCat = 'all';
      if (preset === 'oversold') {
        AppState.screener.rsi = 'oversold';
      } else if (preset === 'strong_trend') {
        AppState.screener.signal = 'strong_buy';
        AppState.screener.perf = 'gainers';
      } else if (preset === 'high_vol_crypto') {
        AppState.marketsCat = 'crypto';
        AppState.screener.exchange = 'BINANCE';
        AppState.screener.vol = 500000000;
      } else if (preset === 'high_atr') {
        AppState.screener.volat = 'high';
      } else if (preset === 'bull_breakout') {
        AppState.screener.signal = 'strong_buy';
        AppState.marketsSort = { key: 'ratingScore', dir: 'desc' };
      } else if (preset === 'high_rvol') {
        AppState.marketsSort = { key: 'rvol', dir: 'desc' };
      }
      syncScreenerControls();
      renderMarketsTable();
    });
  });

  document.getElementById('screener-perf').addEventListener('change', e => {
    AppState.screener.perf = e.target.value;
    AppState.screener.preset = 'custom';
    syncScreenerControls();
    renderMarketsTable();
  });

  document.getElementById('screener-signal').addEventListener('change', e => {
    AppState.screener.signal = e.target.value;
    AppState.screener.preset = 'custom';
    syncScreenerControls();
    renderMarketsTable();
  });

  document.getElementById('screener-rsi')?.addEventListener('change', e => {
    AppState.screener.rsi = e.target.value;
    AppState.screener.preset = 'custom';
    syncScreenerControls();
    renderMarketsTable();
  });

  document.getElementById('screener-exchange')?.addEventListener('change', e => {
    AppState.screener.exchange = e.target.value;
    AppState.screener.preset = 'custom';
    syncScreenerControls();
    renderMarketsTable();
  });

  document.getElementById('screener-volat')?.addEventListener('change', e => {
    AppState.screener.volat = e.target.value;
    AppState.screener.preset = 'custom';
    syncScreenerControls();
    renderMarketsTable();
  });

  document.getElementById('screener-vol').addEventListener('change', e => {
    AppState.screener.vol = Number(e.target.value) || 0;
    AppState.screener.preset = 'custom';
    syncScreenerControls();
    renderMarketsTable();
  });

  document.getElementById('sc-cond-min-rvol')?.addEventListener('input', e => {
    AppState.screener.minRvol = parseFloat(e.target.value) || 0;
    AppState.screener.preset = 'custom';
    syncScreenerControls();
    renderMarketsTable();
  });
  document.getElementById('sc-cond-rsi-max')?.addEventListener('input', e => {
    const val = parseFloat(e.target.value);
    AppState.screener.rsiMax = (!isNaN(val) && val > 0) ? val : 100;
    AppState.screener.preset = 'custom';
    syncScreenerControls();
    renderMarketsTable();
  });
  document.getElementById('sc-cond-min-chg')?.addEventListener('input', e => {
    const val = parseFloat(e.target.value);
    AppState.screener.minChg = !isNaN(val) ? val : -100;
    AppState.screener.preset = 'custom';
    syncScreenerControls();
    renderMarketsTable();
  });
  document.getElementById('sc-cond-pattern')?.addEventListener('change', e => {
    AppState.screener.pattern = e.target.value || 'all';
    AppState.screener.preset = 'custom';
    syncScreenerControls();
    renderMarketsTable();
  });
  document.getElementById('sc-save-preset-btn')?.addEventListener('click', saveCustomScreenerPreset);
  document.getElementById('sc-batch-wl-btn')?.addEventListener('click', batchAddFilteredToWatchlist);

  document.getElementById('screener-reset').addEventListener('click', () => {
    AppState.screener = { perf: 'all', signal: 'all', rsi: 'all', exchange: 'all', volat: 'all', vol: 0, preset: 'all', minRvol: 0, rsiMax: 100, minChg: -100, pattern: 'all' };
    AppState.marketsCat = 'all';
    AppState.marketsSearch = '';
    document.getElementById('markets-search').value = '';
    closeScreenerQuickPeek();
    syncScreenerControls();
    renderMarketsTable();
  });

  document.getElementById('markets-export-csv')?.addEventListener('click', () => {
    const rows = getFilteredMarketRows();
    if (!rows.length) {
      showToast('Dışa aktarılacak tarama sonucu bulunamadı.', 'info');
      return;
    }
    downloadCSV(
      `apexchart-tarayici-${new Date().toISOString().slice(0, 10)}.csv`,
      ['Sembol', 'Varlık', 'Borsa', 'Fiyat', '24s Değişim %', 'RSI(14)', 'ATR %', 'Sinyal', 'MTF Trend', 'Formasyon', 'Hacim'],
      rows.map(r => [
        r.symbol,
        r.name,
        r.exchange,
        formatPrice(r.price, r.decimals),
        r.changePct.toFixed(2),
        r.rsi.toFixed(1),
        r.atrPct.toFixed(2),
        r.sig.label,
        (r.mtfDirs || []).map(d => `${d.tf}:${d.dir}`).join(' | '),
        r.pattern ? r.pattern.label : '—',
        r.volume
      ])
    );
    showToast('Piyasa tarama sonuçları CSV olarak indirildi.', 'success');
  });

  document.querySelectorAll('#page-markets .sort-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const key = btn.getAttribute('data-sort');
      if (AppState.marketsSort.key === key) {
        AppState.marketsSort.dir = AppState.marketsSort.dir === 'asc' ? 'desc' : 'asc';
      } else {
        AppState.marketsSort = { key, dir: 'desc' };
      }
      renderMarketsTable();
    });
  });

  document.getElementById('markets-refresh-btn').addEventListener('click', async () => {
    const ok = await DataLayer.fetchBinanceTickers();
    renderMarketsTable();
    showToast(ok ? 'Binance kripto fiyatları güncellendi.' : 'Binance API yanıt vermedi.', ok ? 'success' : 'error');
  });

  // Borsalar araması
  document.getElementById('exchange-symbol-search').addEventListener('input', e => {
    AppState.exchangeSearch = e.target.value;
    renderExchangesPage();
  });

  // Grafik Terminali araç çubuğu
  document.getElementById('chart-symbol-btn').addEventListener('click', () => openSymbolModal('chart'));
  document.getElementById('btn-sym-prev')?.addEventListener('click', () => ChartTerminal.stepWatchlistSymbol(-1));
  document.getElementById('btn-sym-next')?.addEventListener('click', () => ChartTerminal.stepWatchlistSymbol(1));
  document.getElementById('btn-sym-star')?.addEventListener('click', () => toggleWatchlistSymbol(AppState.term.symbol));
  const cmpBtn = document.getElementById('btn-compare-symbol');
  const cmpPop = document.getElementById('compare-popover');
  cmpBtn?.addEventListener('click', e => {
    e.stopPropagation();
    const normEl = document.getElementById('cmp-pop-norm');
    if (normEl) normEl.checked = Boolean(AppState.prefs?.compareNormalized);
    const visBtn = document.getElementById('btn-compare-toggle-vis');
    const clrBtn = document.getElementById('btn-compare-clear');
    const hasCmp = Boolean(AppState.term.compareSymbol);
    if (visBtn) {
      visBtn.style.display = hasCmp ? 'flex' : 'none';
      visBtn.innerHTML = `<span>${AppState.term.compareHidden ? '👁 Karşılaştırmayı Göster' : '🙈 Karşılaştırmayı Gizle'}</span>`;
    }
    if (clrBtn) clrBtn.style.display = hasCmp ? 'flex' : 'none';
    document.querySelectorAll('#compare-popover [data-cmp-quick]').forEach(b => {
      b.classList.toggle('active', b.getAttribute('data-cmp-quick') === AppState.term.compareSymbol);
    });
    ChartTerminal.openFixedPopover(cmpBtn, cmpPop);
  });
  document.querySelectorAll('#compare-popover [data-cmp-quick]').forEach(btn => {
    btn.addEventListener('click', () => {
      const sym = btn.getAttribute('data-cmp-quick');
      cmpPop?.classList.remove('open');
      ChartTerminal.setCompareSymbol(sym === AppState.term.compareSymbol ? null : sym);
    });
  });
  document.getElementById('btn-compare-browse')?.addEventListener('click', () => {
    cmpPop?.classList.remove('open');
    openSymbolModal('compare');
  });
  document.getElementById('cmp-pop-norm')?.addEventListener('change', e => {
    AppState.prefs.compareNormalized = Boolean(e.target.checked);
    savePrefs();
    ChartTerminal.renderCompareSeries();
  });
  document.getElementById('btn-compare-toggle-vis')?.addEventListener('click', () => {
    AppState.term.compareHidden = !Boolean(AppState.term.compareHidden);
    cmpPop?.classList.remove('open');
    ChartTerminal.renderCompareSeries();
  });
  document.getElementById('btn-compare-clear')?.addEventListener('click', () => {
    cmpPop?.classList.remove('open');
    ChartTerminal.setCompareSymbol(null);
  });
  document.getElementById('btn-wl-add').addEventListener('click', () => openSymbolModal('watchlist'));
  document.getElementById('btn-term-undo')?.addEventListener('click', () => ChartTerminal.undoDrawing());
  document.getElementById('btn-term-redo')?.addEventListener('click', () => ChartTerminal.redoDrawing());
  document.getElementById('btn-fullscreen')?.addEventListener('click', () => ChartTerminal.toggleFullscreen());
  document.getElementById('btn-toggle-trade-panel')?.addEventListener('click', () => ChartTerminal.setRightRailTab('trade', true));

  // Hızlı Grafik Üstü SAT / AL ve Alt Tarih Aralığı Çubuğu
  document.getElementById('btn-quick-sell')?.addEventListener('click', () => PaperBroker.executeQuickOrder('short'));
  document.getElementById('btn-quick-buy')?.addEventListener('click', () => PaperBroker.executeQuickOrder('long'));

  document.querySelectorAll('#chart-range-bar .range-btn[data-range]').forEach(btn => {
    btn.addEventListener('click', () => ChartTerminal.applyDateRange(btn.getAttribute('data-range')));
  });
  document.getElementById('btn-goto-date')?.addEventListener('click', e => {
    e.stopPropagation();
    const btn = document.getElementById('btn-goto-date');
    const pop = document.getElementById('goto-date-popover');
    if (btn && pop) {
      const inp = document.getElementById('goto-date-input');
      if (inp && !inp.value) inp.value = new Date().toISOString().slice(0, 10);
      ChartTerminal.openFixedPopover(btn, pop, { preferAbove: true });
    }
  });
  document.getElementById('goto-date-apply')?.addEventListener('click', () => {
    const val = document.getElementById('goto-date-input')?.value;
    ChartTerminal.jumpToDate(val);
    document.getElementById('goto-date-popover')?.classList.remove('open');
  });
  document.getElementById('goto-date-input')?.addEventListener('keydown', e => {
    if (e.key === 'Enter') {
      e.preventDefault();
      const val = e.currentTarget.value;
      ChartTerminal.jumpToDate(val);
      document.getElementById('goto-date-popover')?.classList.remove('open');
    }
  });

  // Sağ Dikey İkon Rayı & Sağ Trade Emir Bileti
  document.querySelectorAll('.right-rail .rail-btn[data-rail-tab]').forEach(btn => {
    btn.addEventListener('click', () => ChartTerminal.setRightRailTab(btn.getAttribute('data-rail-tab'), true));
  });
  document.getElementById('rt-side-sell')?.addEventListener('click', () => {
    AppState.term.rightTicket.side = 'sell';
    PaperBroker.updateRightTicketUI();
  });
  document.getElementById('rt-side-buy')?.addEventListener('click', () => {
    AppState.term.rightTicket.side = 'buy';
    PaperBroker.updateRightTicketUI();
  });
  document.querySelectorAll('#rt-type-tabs [data-rt-type]').forEach(btn => {
    btn.addEventListener('click', () => {
      AppState.term.rightTicket.type = btn.getAttribute('data-rt-type');
      const pxInp = document.getElementById('rt-price');
      if (pxInp && AppState.term.rightTicket.type !== 'market' && !pxInp.value) {
        const q = PaperBroker.getQuickQuote(AppState.term.symbol);
        pxInp.value = Number(q.bid.toFixed(q.decimals));
      }
      PaperBroker.updateRightTicketUI();
    });
  });
  document.querySelectorAll('.rt-preset-btn[data-rt-preset]').forEach(btn => {
    btn.addEventListener('click', () => {
      const inp = document.getElementById('rt-qty');
      const mode = document.getElementById('rt-qty-mode');
      if (mode) mode.value = 'risk';
      if (inp) inp.value = btn.getAttribute('data-rt-preset');
      PaperBroker.updateRightTicketUI();
    });
  });
  document.getElementById('rt-tpl-save-btn')?.addEventListener('click', () => PaperBroker.saveCurrentOrderTemplate());
  ['rt-price', 'rt-qty', 'rt-qty-mode', 'rt-sl', 'rt-tp', 'rt-tp2', 'rt-tp1-pct'].forEach(id => {
    document.getElementById(id)?.addEventListener('input', () => PaperBroker.updateRightTicketUI());
    document.getElementById(id)?.addEventListener('change', () => PaperBroker.updateRightTicketUI());
  });
  document.getElementById('rt-auto-sltp')?.addEventListener('click', () => PaperBroker.applyAutoSLTP());
  document.getElementById('rt-clear-sltp')?.addEventListener('click', () => {
    document.getElementById('rt-sl').value = '';
    document.getElementById('rt-tp').value = '';
    const tp2El = document.getElementById('rt-tp2');
    if (tp2El) tp2El.value = '';
    PaperBroker.updateRightTicketUI();
  });
  document.getElementById('rt-oco-toggle')?.addEventListener('change', e => {
    const wrap = document.getElementById('rt-oco-wrap');
    if (wrap) wrap.style.display = e.target.checked ? 'block' : 'none';
  });
  document.getElementById('right-trade-form')?.addEventListener('submit', e => {
    e.preventDefault();
    PaperBroker.submitRightTicket();
  });

  document.querySelectorAll('#term-timeframes .tf-btn[data-tf]').forEach(btn => {
    btn.addEventListener('click', () => {
      const tf = btn.getAttribute('data-tf');
      if (!tf) return;
      const paneIdx = AppState.term.activePaneIdx;
      if (paneIdx > 0 && AppState.term.layout !== '1') {
        AppState.term.panes[paneIdx].interval = tf;
        if (ChartTerminal.secCharts[paneIdx]) {
          ChartTerminal.secCharts[paneIdx].loadedKey = '';
          ChartTerminal.loadSecondaryPaneData(paneIdx);
        }
        ChartTerminal.updatePaneLabels();
        return;
      }
      AppState.term.interval = tf;
      ChartTerminal.loadActiveSymbol();
    });
  });

  document.getElementById('chart-type-select').addEventListener('change', e => {
    AppState.term.chartType = e.target.value;
    ChartTerminal.syncActiveTabMeta();
    ChartTerminal.renderChartTabs();
    ChartTerminal.rebuildSeries();
  });

  document.getElementById('chart-tab-add-btn')?.addEventListener('click', () => {
    ChartTerminal.addChartTab();
  });

  // Ek Zaman Dilimleri, Göstergeler, Çalışma Alanı ve Diğer Araçlar (⋯) Fixed Popover Menüleri
  const tfMoreBtn = document.getElementById('btn-tf-more');
  const tfExtraMenu = document.getElementById('tf-extra-menu');
  const indBtn = document.getElementById('btn-indicators');
  const indMenu = document.getElementById('indicators-menu');
  const wsBtn = document.getElementById('btn-save-workspace');
  const wsMenu = document.getElementById('workspace-menu');
  const moreBtn = document.getElementById('btn-term-more');
  const moreMenu = document.getElementById('term-more-menu');

  tfMoreBtn?.addEventListener('click', e => {
    e.stopPropagation();
    ChartTerminal.renderPinnedTFBar();
    ChartTerminal.openFixedPopover(tfMoreBtn, tfExtraMenu);
  });
  document.getElementById('btn-custom-tf-add')?.addEventListener('click', e => {
    e.stopPropagation();
    const val = document.getElementById('custom-tf-val')?.value;
    const unit = document.getElementById('custom-tf-unit')?.value || 'm';
    if (ChartTerminal.addCustomTimeframe(val, unit)) {
      tfExtraMenu?.classList.remove('open');
    }
  });
  document.getElementById('custom-tf-val')?.addEventListener('keydown', e => {
    if (e.key === 'Enter') {
      e.preventDefault();
      e.stopPropagation();
      const unit = document.getElementById('custom-tf-unit')?.value || 'm';
      if (ChartTerminal.addCustomTimeframe(e.currentTarget.value, unit)) {
        tfExtraMenu?.classList.remove('open');
      }
    }
  });
  document.getElementById('custom-tf-val')?.addEventListener('click', e => e.stopPropagation());
  document.getElementById('custom-tf-unit')?.addEventListener('click', e => e.stopPropagation());

  indBtn.addEventListener('click', e => {
    e.stopPropagation();
    ChartTerminal.openFixedPopover(indBtn, indMenu);
    const indSrch = document.getElementById('ind-search-input');
    if (indMenu?.classList.contains('open') && indSrch) {
      setTimeout(() => indSrch.focus(), 30);
    }
  });
  wsBtn?.addEventListener('click', e => {
    e.stopPropagation();
    ChartTerminal.renderWorkspaceMenu();
    ChartTerminal.openFixedPopover(wsBtn, wsMenu);
  });
  moreBtn?.addEventListener('click', e => {
    e.stopPropagation();
    ChartTerminal.openFixedPopover(moreBtn, moreMenu);
  });
  document.querySelectorAll('#term-more-menu [data-more-act]').forEach(btn => {
    btn.addEventListener('click', () => {
      const act = btn.getAttribute('data-more-act');
      moreMenu?.classList.remove('open');
      if (act === 'undo') ChartTerminal.undoDrawing();
      else if (act === 'redo') ChartTerminal.redoDrawing();
      else if (act === 'fit') document.getElementById('btn-fit-chart')?.click();
      else if (act === 'screenshot') document.getElementById('btn-screenshot')?.click();
      else if (act === 'copy-png') ChartTerminal.copyChartImageToClipboard();
      else if (act === 'csv-ohlc') ChartTerminal.exportOHLCToCSV();
      else if (act === 'vis-hilo') ChartTerminal.toggleVisHiLo();
      else if (act === 'countdown') ChartTerminal.toggleCountdown();
      else if (act === 'fullscreen') ChartTerminal.toggleFullscreen();
      else if (act === 'objects') ChartTerminal.setRightRailTab('objects', false);
      else if (act === 'copy-summary') ChartTerminal.copyChartSummary();
      else if (act === 'share-link') ChartTerminal.createShareLink();
      else if (act === 'shortcuts') { ChartTerminal.renderShortcutsModal(); openModal('shortcuts-modal'); }
      else if (act === 'sound') {
        AppState.prefs.sound = !(AppState.prefs.sound !== false);
        savePrefs();
        AlertsEngine.render();
        showToast(AppState.prefs.sound ? 'Alarm sesleri açıldı.' : 'Alarm sesleri sessize alındı.', 'info');
      }
    });
  });

  document.getElementById('ws-save-confirm')?.addEventListener('click', e => {
    e.stopPropagation();
    const inp = document.getElementById('ws-name-input');
    ChartTerminal.saveCurrentWorkspace(inp?.value || '');
  });
  document.getElementById('ws-reset-default')?.addEventListener('click', e => {
    e.stopPropagation();
    ChartTerminal.resetWorkspaceDefault();
  });
  document.getElementById('ws-export-json')?.addEventListener('click', e => {
    e.stopPropagation();
    wsMenu?.classList.remove('open');
    ChartTerminal.exportWorkspaceJSON();
  });
  document.getElementById('ws-import-json')?.addEventListener('click', e => {
    e.stopPropagation();
    document.getElementById('ws-import-file')?.click();
  });
  document.getElementById('ws-share-link')?.addEventListener('click', e => {
    e.stopPropagation();
    wsMenu?.classList.remove('open');
    ChartTerminal.createShareLink();
  });
  document.getElementById('ws-import-file')?.addEventListener('change', e => {
    const f = e.target.files && e.target.files[0];
    if (f) ChartTerminal.importWorkspaceJSON(f);
    e.target.value = '';
    wsMenu?.classList.remove('open');
  });
  document.getElementById('hud-toggle-btn')?.addEventListener('click', () => {
    if (!FEATURE_FLAGS.SHOW_TRADING) return;
    AppState.prefs.quickHud = !(AppState.prefs.quickHud !== false);
    savePrefs();
    ChartTerminal.applyVisualPrefs();
  });
  document.getElementById('legend-collapse-btn')?.addEventListener('click', e => {
    e.stopPropagation();
    AppState.prefs.legendCollapsed = !Boolean(AppState.prefs.legendCollapsed);
    savePrefs();
    ChartTerminal.applyVisualPrefs();
  });
  document.getElementById('legend-hide-all-btn')?.addEventListener('click', e => {
    e.stopPropagation();
    ChartTerminal.toggleMuteAllInds();
  });

  const applyIndMenuFilter = () => {
    const inp = document.getElementById('ind-search-input');
    const q = (inp?.value || '').trim().toLocaleLowerCase('tr');
    const clr = document.getElementById('ind-search-clear');
    if (clr) clr.style.display = q ? 'inline-flex' : 'none';
    const activeCat = document.querySelector('#indicators-menu .ind-cat-pill.active')?.getAttribute('data-ind-cat') || 'all';
    let visCount = 0;
    const visCats = new Set();
    document.querySelectorAll('#indicators-menu .ind-option').forEach(btn => {
      const cat = btn.getAttribute('data-ind-cat') || 'trend';
      const txt = btn.textContent.toLocaleLowerCase('tr');
      const match = (activeCat === 'all' || cat === activeCat) && (!q || txt.includes(q));
      btn.style.display = match ? '' : 'none';
      if (match) {
        visCount += 1;
        visCats.add(cat);
      }
    });
    document.querySelectorAll('#indicators-menu [data-ind-hdr]').forEach(hdr => {
      const cat = hdr.getAttribute('data-ind-hdr');
      hdr.style.display = visCats.has(cat) ? '' : 'none';
    });
    const emptyEl = document.getElementById('ind-empty-note');
    if (emptyEl) emptyEl.style.display = visCount === 0 ? 'block' : 'none';
  };

  document.getElementById('ind-search-input')?.addEventListener('input', applyIndMenuFilter);
  document.getElementById('ind-search-input')?.addEventListener('click', e => e.stopPropagation());
  document.getElementById('ind-search-clear')?.addEventListener('click', e => {
    e.stopPropagation();
    const inp = document.getElementById('ind-search-input');
    if (inp) { inp.value = ''; inp.focus(); }
    applyIndMenuFilter();
  });
  document.querySelectorAll('#indicators-menu .ind-cat-pill[data-ind-cat]').forEach(pill => {
    pill.addEventListener('click', e => {
      e.stopPropagation();
      document.querySelectorAll('#indicators-menu .ind-cat-pill').forEach(p => p.classList.toggle('active', p === pill));
      applyIndMenuFilter();
    });
  });
  document.getElementById('btn-ind-clear-all')?.addEventListener('click', e => {
    e.stopPropagation();
    AppState.term.indicators.clear();
    AppState.prefs.mutedInds = [];
    savePrefs();
    ChartTerminal.rebuildSeries(true);
    showToast('Tüm göstergeler temizlendi.', 'info');
  });

  document.querySelectorAll('#indicators-menu .ind-option').forEach(btn => {
    btn.addEventListener('click', e => {
      e.stopPropagation();
      const id = btn.getAttribute('data-ind');
      if (AppState.term.indicators.has(id)) AppState.term.indicators.delete(id);
      else AppState.term.indicators.add(id);
      ChartTerminal.markWorkspaceDirty(true);
      ChartTerminal.rebuildSeries();
    });
  });

  document.querySelectorAll('[data-close-ind]').forEach(btn => {
    btn.addEventListener('click', () => {
      AppState.term.indicators.delete(btn.getAttribute('data-close-ind'));
      ChartTerminal.markWorkspaceDirty(true);
      ChartTerminal.rebuildSeries();
    });
  });
  document.querySelectorAll('[data-cfg-ind]').forEach(btn => {
    btn.addEventListener('click', () => {
      ChartTerminal.openIndSettingsModal(btn.getAttribute('data-cfg-ind'));
    });
  });
  document.querySelectorAll('[data-pane-tall]').forEach(btn => {
    btn.addEventListener('click', () => {
      const pEl = document.getElementById(btn.getAttribute('data-pane-tall'));
      if (pEl) {
        pEl.classList.toggle('tall');
        btn.classList.toggle('active', pEl.classList.contains('tall'));
        requestAnimationFrame(() => ChartTerminal.resizeAll());
      }
    });
  });

  document.getElementById('btn-copy-summary')?.addEventListener('click', () => ChartTerminal.copyChartSummary());

  document.getElementById('btn-fit-chart').addEventListener('click', () => {
    if (ChartTerminal.mainChart) {
      AppState.prefs.scaleAuto = true;
      savePrefs();
      ChartTerminal.mainChart.priceScale('right').applyOptions({ autoScale: true });
      ChartTerminal.mainChart.timeScale().fitContent();
      for (let i = 1; i <= 3; i++) {
        if (ChartTerminal.secCharts[i] && ChartTerminal.secCharts[i].chart) {
          ChartTerminal.secCharts[i].chart.priceScale('right').applyOptions({ autoScale: true });
          ChartTerminal.secCharts[i].chart.timeScale().fitContent();
        }
      }
      ChartTerminal.syncScaleButtonsUI();
    }
  });

  // Çoklu Grafik Düzeni & Senkron & Bölmeler
  document.getElementById('layout-select').addEventListener('change', e => {
    ChartTerminal.setLayout(e.target.value);
  });
  document.getElementById('btn-sync-panes')?.addEventListener('click', e => {
    AppState.prefs.syncPanes = !(AppState.prefs.syncPanes !== false);
    savePrefs();
    e.currentTarget.classList.toggle('active', AppState.prefs.syncPanes !== false);
    showToast(AppState.prefs.syncPanes ? 'Çoklu grafik senkronizasyonu açıldı.' : 'Çoklu grafik senkronizasyonu kapatıldı.', 'info');
  });
  const syncOptsBtn = document.getElementById('btn-sync-opts');
  const syncOptsMenu = document.getElementById('sync-opts-menu');
  syncOptsBtn?.addEventListener('click', e => {
    e.stopPropagation();
    const o = AppState.prefs.syncOpts || {};
    const cEl = document.getElementById('sync-opt-crosshair');
    const rEl = document.getElementById('sync-opt-range');
    const tEl = document.getElementById('sync-opt-tf');
    const sEl = document.getElementById('sync-opt-sym');
    if (cEl) cEl.checked = o.crosshair !== false;
    if (rEl) rEl.checked = o.range !== false;
    if (tEl) tEl.checked = Boolean(o.timeframe);
    if (sEl) sEl.checked = Boolean(o.symbol);
    ChartTerminal.openFixedPopover(syncOptsBtn, syncOptsMenu);
  });
  [
    ['sync-opt-crosshair', 'crosshair'],
    ['sync-opt-range', 'range'],
    ['sync-opt-tf', 'timeframe'],
    ['sync-opt-sym', 'symbol']
  ].forEach(([elId, key]) => {
    document.getElementById(elId)?.addEventListener('change', e => {
      if (!AppState.prefs.syncOpts) AppState.prefs.syncOpts = { crosshair: true, range: true, timeframe: false, symbol: false };
      AppState.prefs.syncOpts[key] = Boolean(e.target.checked);
      savePrefs();
      if (AppState.term.layout !== '1' && AppState.prefs.syncPanes !== false && (key === 'timeframe' || key === 'symbol') && e.target.checked) {
        ChartTerminal.loadActiveSymbol();
      }
    });
  });
  document.getElementById('btn-sync-mtf-preset')?.addEventListener('click', () => {
    syncOptsMenu?.classList.remove('open');
    ChartTerminal.applyMTFQuadPreset();
  });
  document.getElementById('btn-sync-apply-sym')?.addEventListener('click', () => {
    syncOptsMenu?.classList.remove('open');
    ChartTerminal.applySymbolToAllPanes();
  });
  document.getElementById('btn-sync-apply-tf')?.addEventListener('click', () => {
    syncOptsMenu?.classList.remove('open');
    ChartTerminal.applyTimeframeToAllPanes();
  });
  document.getElementById('btn-sync-fit-all')?.addEventListener('click', () => {
    syncOptsMenu?.classList.remove('open');
    ChartTerminal.fitAllPanes();
  });
  document.getElementById('sync-opt-drawings')?.addEventListener('change', () => {
    ChartTerminal.syncHorizontalLevelsToSecondaryPanes?.();
  });
  document.getElementById('btn-sync-max-pane')?.addEventListener('click', () => {
    syncOptsMenu?.classList.remove('open');
    ChartTerminal.toggleMaximizePane?.();
  });
  document.getElementById('btn-sync-share-url')?.addEventListener('click', async () => {
    syncOptsMenu?.classList.remove('open');
    const url = buildChartShareUrl(AppState.term, `${window.location.origin}${window.location.pathname}`);
    try {
      await navigator.clipboard?.writeText(url);
      showToast('Paylaşılabilir grafik bağlantısı panoya kopyalandı.', 'success');
    } catch {
      const qs = url.slice(url.indexOf('?'));
      window.history.replaceState(null, '', qs);
      showToast('Bağlantı adres çubuğuna uygulandı.', 'info');
    }
  });

  document.querySelectorAll('#chart-grid .chart-pane').forEach(pane => {
    pane.addEventListener('click', () => {
      const idx = Number(pane.getAttribute('data-pane-idx'));
      ChartTerminal.setActivePane(idx);
    });
  });

  document.querySelectorAll('.pane-mini-select[data-pane-sym]').forEach(sel => {
    sel.addEventListener('click', e => e.stopPropagation());
    sel.addEventListener('change', e => {
      const idx = Number(sel.getAttribute('data-pane-sym'));
      if (!AppState.term.panes[idx]) return;
      AppState.term.panes[idx].symbol = e.target.value;
      if (ChartTerminal.secCharts[idx]) {
        ChartTerminal.secCharts[idx].loadedKey = '';
        ChartTerminal.loadSecondaryPaneData(idx);
      } else {
        ChartTerminal.ensureSecondaryPane(idx);
      }
      ChartTerminal.updatePaneLabels();
    });
  });

  document.querySelectorAll('.pane-mini-select[data-pane-tf]').forEach(sel => {
    sel.addEventListener('click', e => e.stopPropagation());
    sel.addEventListener('change', e => {
      const idx = Number(sel.getAttribute('data-pane-tf'));
      if (!AppState.term.panes[idx]) return;
      AppState.term.panes[idx].interval = e.target.value;
      if (ChartTerminal.secCharts[idx]) {
        ChartTerminal.secCharts[idx].loadedKey = '';
        ChartTerminal.loadSecondaryPaneData(idx);
      } else {
        ChartTerminal.ensureSecondaryPane(idx);
      }
      ChartTerminal.updatePaneLabels();
    });
  });

  document.querySelectorAll('.pane-mini-select[data-pane-type]').forEach(sel => {
    sel.addEventListener('click', e => e.stopPropagation());
    sel.addEventListener('change', e => {
      const idx = Number(sel.getAttribute('data-pane-type'));
      if (!AppState.term.panes[idx]) return;
      AppState.term.panes[idx].chartType = e.target.value;
      if (ChartTerminal.secCharts[idx]) {
        ChartTerminal.secCharts[idx].loadedKey = '';
        ChartTerminal.loadSecondaryPaneData(idx);
      } else {
        ChartTerminal.ensureSecondaryPane(idx);
      }
    });
  });

  document.querySelectorAll('.pane-mini-select[data-pane-ind]').forEach(sel => {
    sel.addEventListener('click', e => e.stopPropagation());
    sel.addEventListener('change', e => {
      const idx = Number(sel.getAttribute('data-pane-ind'));
      if (!AppState.term.panes[idx]) return;
      AppState.term.panes[idx].ind = e.target.value;
      if (ChartTerminal.secCharts[idx]) {
        ChartTerminal.secCharts[idx].loadedKey = '';
        ChartTerminal.loadSecondaryPaneData(idx);
      } else {
        ChartTerminal.ensureSecondaryPane(idx);
      }
    });
  });

  document.querySelectorAll('[data-pane-promote]').forEach(btn => {
    btn.addEventListener('click', e => {
      e.stopPropagation();
      ChartTerminal.promotePaneToMain(Number(btn.getAttribute('data-pane-promote')));
    });
  });

  document.querySelectorAll('[data-pane-max]').forEach(btn => {
    btn.addEventListener('click', e => {
      e.stopPropagation();
      ChartTerminal.toggleMaximizePane(Number(btn.getAttribute('data-pane-max')));
    });
  });

  // Bar Replay Kontrolleri
  document.getElementById('btn-replay-toggle').addEventListener('click', () => ChartTerminal.toggleReplayBar());
  document.getElementById('replay-pick-btn').addEventListener('click', () => ChartTerminal.enableReplayPick());
  document.getElementById('replay-back-50').addEventListener('click', () => ChartTerminal.rewind60());
  document.getElementById('replay-rand-btn')?.addEventListener('click', () => ChartTerminal.jumpRandomReplay());
  document.getElementById('replay-goto-session')?.addEventListener('change', e => {
    const val = e.target.value;
    if (val) {
      ChartTerminal.jumpReplayToSession(val);
      e.target.value = '';
    }
  });
  document.getElementById('replay-killzones-btn')?.addEventListener('click', () => {
    if (AppState.term.indicators.has('killzones')) AppState.term.indicators.delete('killzones');
    else AppState.term.indicators.add('killzones');
    ChartTerminal.rebuildSeries(true);
    ChartTerminal.syncReplayToolStates();
  });
  document.getElementById('replay-news-btn')?.addEventListener('click', () => {
    AppState.prefs.calChartMarkers = !AppState.prefs.calChartMarkers;
    savePrefs();
    ChartTerminal.syncMainMarkers();
    ChartTerminal.syncReplayToolStates();
    showToast(AppState.prefs.calChartMarkers ? 'Ekonomik haber işaretçileri açıldı.' : 'Ekonomik haber işaretçileri kapatıldı.', 'info');
  });
  document.getElementById('replay-scrubber')?.addEventListener('change', e => ChartTerminal.scrubReplay(e.target.value));
  document.getElementById('replay-step-back-btn').addEventListener('click', () => ChartTerminal.stepBackReplay());
  document.getElementById('replay-play-btn').addEventListener('click', () => ChartTerminal.toggleReplayPlay());
  document.getElementById('replay-step-btn').addEventListener('click', () => ChartTerminal.stepReplay());
  document.getElementById('replay-next-sig-btn')?.addEventListener('click', () => ChartTerminal.stepToNextSignal());
  document.getElementById('replay-bookmark-btn')?.addEventListener('click', () => ChartTerminal.addReplayBookmark());
  document.getElementById('replay-step-size')?.addEventListener('change', e => {
    AppState.term.replay.stepSize = Math.max(1, Number(e.target.value) || 1);
  });
  document.getElementById('replay-speed-select').addEventListener('change', e => ChartTerminal.setReplaySpeed(e.target.value));
  document.getElementById('replay-prac-buy')?.addEventListener('click', () => ChartTerminal.openReplayPractice('long'));
  document.getElementById('replay-prac-sell')?.addEventListener('click', () => ChartTerminal.openReplayPractice('short'));
  document.getElementById('replay-prac-be')?.addEventListener('click', () => ChartTerminal.moveReplayPracticeToBE());
  document.getElementById('replay-prac-half')?.addEventListener('click', () => ChartTerminal.closeHalfReplayPractice());
  document.getElementById('replay-prac-close')?.addEventListener('click', () => ChartTerminal.closeReplayPractice('Manuel'));
  document.getElementById('replay-prac-summary-btn')?.addEventListener('click', () => ChartTerminal.openReplayPracticeSummary());
  document.getElementById('replay-prac-reset-btn')?.addEventListener('click', () => ChartTerminal.resetReplayPractice());
  document.getElementById('bt-session-filter')?.addEventListener('change', () => ChartTerminal.runTerminalBacktest());
  document.getElementById('replay-exit-btn').addEventListener('click', () => ChartTerminal.exitReplay());

  // Fiyat & Gösterge Alarmları
  const syncAlertModalFields = () => {
    const cond = document.getElementById('alert-cond-input')?.value || 'above';
    const lbl = document.getElementById('alert-price-label');
    const inp = document.getElementById('alert-price-input');
    const drawGrp = document.getElementById('alert-drawing-group');
    const drawSel = document.getElementById('alert-drawing-select');
    const isDrawingCond = cond === 'trend_cross_up' || cond === 'trend_cross_down' || cond === 'zone_enter';

    if (drawGrp && drawSel) {
      drawGrp.style.display = isDrawingCond ? '' : 'none';
      if (isDrawingCond) {
        const eligible = ChartTerminal.getActiveDrawings().filter(d => ['trendline', 'ray', 'hline', 'hray', 'rect', 'pricerange', 'regchannel'].includes(d.type));
        drawSel.innerHTML = eligible.length
          ? eligible.map((d, i) => `<option value="${escapeHtml(d.id)}">#${i + 1} ${escapeHtml(d.type.toUpperCase())} (${Number(d.p1?.price || 0).toFixed(2)})</option>`).join('')
          : '<option value="">Grafikte uygun çizim bulunamadı</option>';
      }
    }
    if (!lbl || !inp) return;
    if (cond === 'ema_cross_up' || cond === 'ema_cross_down' || isDrawingCond) {
      lbl.textContent = isDrawingCond ? 'Çizim Eşiği (Otomatik İzlenir)' : 'Hedef Fiyat (Kesişimde Otomatik)';
      inp.disabled = true;
      inp.required = false;
      inp.value = '';
      inp.placeholder = isDrawingCond ? 'Seçili çizim ile canlı takip' : 'Otomatik EMA 9/21 Kesişimi';
    } else if (cond === 'rsi_below' || cond === 'rsi_above') {
      lbl.textContent = 'RSI (14) Eşik Değeri (0 - 100)';
      inp.disabled = false;
      inp.required = true;
      inp.placeholder = '30 veya 70';
      if (!inp.value || Number(inp.value) > 100) inp.value = cond === 'rsi_below' ? '30' : '70';
    } else {
      lbl.textContent = 'Hedef Fiyat / Eşik Değer';
      inp.disabled = false;
      inp.required = true;
      inp.placeholder = '';
    }
  };
  document.getElementById('alert-cond-input')?.addEventListener('change', syncAlertModalFields);

  const openNewAlertModal = (presetOpts = null) => {
    const sym = AppState.term.symbol;
    const asset = DataLayer.findAsset(sym);
    const cur = PaperBroker.getMarkPrice(sym) || asset.price;
    document.getElementById('alert-sym-input').value = sym;
    document.getElementById('alert-cond-input').value = presetOpts?.condition || 'above';
    document.getElementById('alert-price-input').value = Number(cur.toFixed(asset.decimals));
    const hookInp = document.getElementById('alert-webhook-input');
    if (hookInp) hookInp.value = '';
    const fmtSel = document.getElementById('alert-webhook-format');
    if (fmtSel) fmtSel.value = 'generic';
    syncAlertModalFields();
    if (presetOpts?.drawingId) {
      const ds = document.getElementById('alert-drawing-select');
      if (ds) ds.value = presetOpts.drawingId;
    }
    openModal('alert-modal');
    setTimeout(() => document.getElementById('alert-price-input').focus(), 40);
  };
  window.openNewAlertModalWithPreset = openNewAlertModal;
  document.getElementById('btn-add-alert').addEventListener('click', () => openNewAlertModal());
  document.getElementById('btn-drawer-new-alert').addEventListener('click', () => openNewAlertModal());
  document.getElementById('dock-new-alert-btn')?.addEventListener('click', () => openNewAlertModal());
  document.getElementById('alert-push-enable-btn')?.addEventListener('click', () => {
    AlertsEngine.requestPushPermission();
  });
  document.getElementById('alert-form').addEventListener('submit', e => {
    e.preventDefault();
    const sym = document.getElementById('alert-sym-input').value;
    const cond = document.getElementById('alert-cond-input').value;
    const price = parseFloat(document.getElementById('alert-price-input').value);
    const webhookUrl = String(document.getElementById('alert-webhook-input')?.value || '').trim();
    const webhookFormat = document.getElementById('alert-webhook-format')?.value || 'generic';
    const drawId = document.getElementById('alert-drawing-select')?.value || '';
    const isDrawingCond = cond === 'trend_cross_up' || cond === 'trend_cross_down' || cond === 'zone_enter';
    if (isDrawingCond && !drawId) {
      showToast('Lütfen önce grafiğe trend çizgisi, yatay çizgi veya kutu çizin.', 'error');
      return;
    }
    const drObj = drawId ? (AppState.term.drawingsBySymbol?.[sym] || []).find(d => d.id === drawId) : null;
    const bars = AppState.term.bars || [];
    const resolveT = (pt) => {
      if (!pt || !bars.length || !Number.isFinite(Number(pt.logical))) return undefined;
      const idx = Math.max(0, Math.min(bars.length - 1, Math.round(Number(pt.logical))));
      return bars[idx]?.time;
    };
    const snap = drObj ? {
      type: drObj.type,
      t1: resolveT(drObj.p1),
      t2: resolveT(drObj.p2),
      p1: drObj.p1?.price,
      p2: drObj.p2?.price
    } : null;
    AlertsEngine.addAlert(sym, cond, price, webhookUrl, {
      webhookFormat,
      drawingId: drawId,
      drawingLabel: drObj ? drObj.type.toUpperCase() : '',
      drawingSnapshot: snap
    });
    closeModal('alert-modal');
  });

  document.getElementById('alert-webhook-test-btn')?.addEventListener('click', async () => {
    const url = String(document.getElementById('alert-webhook-input')?.value || '').trim();
    if (!url || !url.startsWith('https://')) {
      showToast('Test için geçerli bir https:// webhook adresi girin.', 'error');
      return;
    }
    const webhookFormat = document.getElementById('alert-webhook-format')?.value || 'generic';
    const btn = document.getElementById('alert-webhook-test-btn');
    const sym = AppState.term.symbol;
    const curPx = PaperBroker.getMarkPrice(sym) || DataLayer.findAsset(sym).price;
    if (btn) { btn.disabled = true; btn.textContent = 'Gönderiliyor...'; }
    try {
      const res = await fetch('/api/alerts/webhook', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          webhookUrl: url,
          webhookFormat,
          isTest: true,
          symbol: sym,
          condition: 'Webhook Bağlantı Testi',
          targetPrice: curPx,
          triggeredPrice: curPx
        })
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.ok) {
        showToast(`Test webhook mesajı iletildi (HTTP ${data.status || 200}).`, 'success');
      } else {
        showToast(data.error || 'Webhook testi başarısız oldu.', 'error');
      }
    } catch {
      showToast('Sunucuya ulaşılamadı.', 'error');
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = 'Test Et'; }
    }
  });

  // Pozisyon Büyüklüğü & Risk/Ödül (R:R) Hesaplayıcı
  const renderRrResults = () => {
    const box = document.getElementById('rr-calc-results');
    if (!box) return;
    const sym = AppState.term.symbol;
    const asset = DataLayer.findAsset(sym);
    const dec = asset ? asset.decimals : 2;
    const res = computeRiskRewardPosition({
      balance: document.getElementById('rr-balance-inp')?.value,
      riskPct: document.getElementById('rr-risk-inp')?.value,
      entry: document.getElementById('rr-entry-inp')?.value,
      stopLoss: document.getElementById('rr-sl-inp')?.value,
      takeProfit: document.getElementById('rr-tp-inp')?.value
    });
    if (!res.valid) {
      box.innerHTML = `<div class="muted-tag" style="grid-column:1 / -1;color:var(--down);padding:6px 0;">${escapeHtml(res.error)}</div>`;
      return null;
    }
    const sideLbl = res.side === 'long' ? 'LONG ↑' : 'SHORT ↓';
    const sideCls = res.side === 'long' ? 'positive' : 'negative';
    const rrCls = res.rrRatio >= 2 ? 'positive' : res.rrRatio >= 1 ? '' : 'negative';
    box.innerHTML = `
      <div class="kpi-box"><span class="stat-label">Yön &amp; R:R Oranı</span><span class="stat-val mono ${rrCls}">${sideLbl} · 1 : ${res.rrRatio.toFixed(2)}</span></div>
      <div class="kpi-box"><span class="stat-label">Pozisyon Adedi (${escapeHtml(sym.replace('USDT', ''))})</span><span class="stat-val mono">${res.units.toLocaleString('tr-TR', { maximumFractionDigits: Math.min(4, dec + 2) })}</span></div>
      <div class="kpi-box"><span class="stat-label">Risk Tutarı / Stop %</span><span class="stat-val mono ${sideCls}">$${res.riskUsd.toFixed(2)} (%${res.stopDistPct.toFixed(2)})</span></div>
      <div class="kpi-box"><span class="stat-label">Hedef Ödül / Kaldıraç</span><span class="stat-val mono positive">+$${res.rewardUsd.toFixed(2)} (${res.estLeverage.toFixed(1)}x)</span></div>
    `;
    return res;
  };
  ['rr-balance-inp', 'rr-risk-inp', 'rr-entry-inp', 'rr-sl-inp', 'rr-tp-inp'].forEach(id => {
    document.getElementById(id)?.addEventListener('input', renderRrResults);
  });
  document.getElementById('btn-rr-calc')?.addEventListener('click', () => {
    const sym = AppState.term.symbol;
    const asset = DataLayer.findAsset(sym);
    const dec = asset ? asset.decimals : 2;
    const px = PaperBroker.getMarkPrice(sym) || (asset ? asset.price : 100);
    const symLbl = document.getElementById('rr-sym-label');
    if (symLbl) symLbl.textContent = sym;
    const balInp = document.getElementById('rr-balance-inp');
    if (balInp) balInp.value = Math.round(PaperBroker.state.balance || 10000);
    const prev = AppState.term.rrPreview && AppState.term.rrPreview.symbol === sym ? AppState.term.rrPreview : null;
    document.getElementById('rr-entry-inp').value = (prev ? prev.entry : px).toFixed(dec);
    document.getElementById('rr-sl-inp').value = (prev ? prev.sl : px * 0.985).toFixed(dec);
    document.getElementById('rr-tp-inp').value = (prev ? prev.tp : px * 1.03).toFixed(dec);
    renderRrResults();
    openModal('rr-calc-modal');
  });
  document.getElementById('rr-apply-preview-btn')?.addEventListener('click', () => {
    const res = renderRrResults();
    if (!res || !res.valid) {
      showToast('Lütfen geçerli Giriş ve Stop Loss değerleri girin.', 'error');
      return;
    }
    AppState.term.rrPreview = {
      symbol: AppState.term.symbol,
      entry: Number(document.getElementById('rr-entry-inp').value),
      sl: Number(document.getElementById('rr-sl-inp').value),
      tp: Number(document.getElementById('rr-tp-inp').value),
      rr: res.rrRatio.toFixed(2)
    };
    ChartTerminal.syncOverlayPriceLines();
    closeModal('rr-calc-modal');
    showToast(`${AppState.term.symbol} için SL/TP plan çizgileri grafikte işaretlendi (1:${res.rrRatio.toFixed(2)} R).`, 'success');
  });
  document.getElementById('rr-clear-preview-btn')?.addEventListener('click', () => {
    AppState.term.rrPreview = null;
    ChartTerminal.syncOverlayPriceLines();
    closeModal('rr-calc-modal');
    showToast('SL/TP önizleme çizgileri kaldırıldı.', 'info');
  });

  // Alt Çekmece (Paper Trading / Günlük / Performans / Alarmlar / Backtest)
  document.getElementById('drawer-toggle-btn').addEventListener('click', () => {
    const drw = document.getElementById('bottom-drawer');
    const collapsed = drw.classList.toggle('collapsed');
    document.getElementById('drawer-toggle-btn').textContent = collapsed ? '▲ Paneli Aç' : '▼ Gizle';
    requestAnimationFrame(() => ChartTerminal.resizeAll());
  });

  document.querySelectorAll('[data-drw-tab]').forEach(tab => {
    tab.addEventListener('click', () => {
      const key = tab.getAttribute('data-drw-tab');
      if (!FEATURE_FLAGS.SHOW_TRADING && ['trade', 'journal', 'stats'].includes(key)) return;
      const drw = document.getElementById('bottom-drawer');
      if (drw.classList.contains('collapsed')) {
        drw.classList.remove('collapsed');
        document.getElementById('drawer-toggle-btn').textContent = '▼ Gizle';
      }
      document.querySelectorAll('[data-drw-tab]').forEach(t => t.classList.remove('active'));
      tab.classList.add('active');
      ['trade', 'journal', 'stats', 'alerts', 'backtest', 'levels', 'notes'].forEach(k => {
        const paneEl = document.getElementById('drw-pane-' + k);
        if (paneEl) paneEl.style.display = k === key ? (k === 'trade' ? 'grid' : 'block') : 'none';
      });
      if (key === 'levels') ChartTerminal.renderDrawerLevels();
      if (key === 'notes') ChartTerminal.renderReplayNotesDrawer();
      requestAnimationFrame(() => ChartTerminal.resizeAll());
    });
  });

  document.getElementById('btn-order-buy').addEventListener('click', () => PaperBroker.placeOrder('long'));
  document.getElementById('btn-order-sell').addEventListener('click', () => PaperBroker.placeOrder('short'));
  document.getElementById('btn-flatten-all')?.addEventListener('click', () => PaperBroker.flattenAll());
  document.getElementById('btn-reset-paper').addEventListener('click', () => PaperBroker.resetAccount());

  document.getElementById('bt-run-btn')?.addEventListener('click', () => ChartTerminal.runTerminalBacktest());
  document.getElementById('bt-export-csv-btn')?.addEventListener('click', () => ChartTerminal.exportBacktestCSV());
  document.querySelectorAll('[data-bt-sub]').forEach(btn => {
    btn.addEventListener('click', () => ChartTerminal.setBtSubMode(btn.getAttribute('data-bt-sub')));
  });
  document.getElementById('bt-bind-alert-btn')?.addEventListener('click', () => {
    const strat = document.getElementById('bt-strategy')?.value || 'ema_cross';
    const sym = AppState.term.symbol;
    const cond = strat === 'rsi_mr' ? 'rsi_below' : 'ema_cross_up';
    const val = cond === 'rsi_below' ? 30 : 0;
    AlertsEngine.addAlert(sym, cond, val);
    showToast(`${sym} için strateji koşulu canlı alarma bağlandı.`, 'success');
  });
  document.getElementById('bt-clear-markers-btn')?.addEventListener('click', () => {
    AppState.term.backtestMarkers = [];
    ChartTerminal.syncMainMarkers();
    showToast('Backtest grafik okları temizlendi.', 'info');
  });
  document.getElementById('btn-export-full-report')?.addEventListener('click', () => PaperBroker.exportFullPortfolioReport());
  document.getElementById('auth-export-report-btn')?.addEventListener('click', () => PaperBroker.exportFullPortfolioReport());
  document.getElementById('btn-cal-chart-markers')?.addEventListener('click', () => {
    AppState.prefs.calChartMarkers = !AppState.prefs.calChartMarkers;
    savePrefs();
    ChartTerminal.renderDockCalendar();
    ChartTerminal.syncMainMarkers();
    showToast(AppState.prefs.calChartMarkers ? 'Ekonomik takvim işaretleri grafikte açıldı.' : 'Takvim işaretleri grafikten kaldırıldı.', 'info');
  });
  document.getElementById('btn-pulse-scan-now')?.addEventListener('click', () => ChartTerminal.renderPulseDock(true));
  document.getElementById('btn-quant-refresh')?.addEventListener('click', () => ChartTerminal.renderQuantDock());

  // Sağ Dock & Alt Çekmece Sürükle-Bırak Boyutlandırıcılar (Mouse + Dokunmatik PointerEvent)
  const dockResizer = document.getElementById('tv3-dock-resizer');
  const rightShell = document.getElementById('terminal-right-shell');
  const rightPanel = rightShell?.querySelector('.terminal-right');
  if (dockResizer && rightPanel) {
    dockResizer.addEventListener('pointerdown', e => {
      if (e.button !== undefined && e.button !== 0) return;
      e.preventDefault();
      dockResizer.classList.add('dragging');
      try { dockResizer.setPointerCapture?.(e.pointerId); } catch {}
      const startX = e.clientX;
      const startW = rightPanel.getBoundingClientRect().width;
      const onMove = ev => {
        const w = Math.max(260, Math.min(480, Math.round(startW + (startX - ev.clientX))));
        rightPanel.style.width = w + 'px';
      };
      const onUp = () => {
        dockResizer.classList.remove('dragging');
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
        ChartTerminal.resizeAll();
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    });
  }
  const drwResizer = document.getElementById('tv3-drawer-resizer');
  const bottomDrw = document.getElementById('bottom-drawer');
  if (drwResizer && bottomDrw) {
    drwResizer.addEventListener('pointerdown', e => {
      if (e.button !== undefined && e.button !== 0) return;
      e.preventDefault();
      drwResizer.classList.add('dragging');
      try { drwResizer.setPointerCapture?.(e.pointerId); } catch {}
      const startY = e.clientY;
      const startH = bottomDrw.getBoundingClientRect().height;
      const maxDrwH = Math.max(280, Math.min(520, Math.round(window.innerHeight * 0.65)));
      const onMove = ev => {
        const h = Math.max(160, Math.min(maxDrwH, Math.round(startH + (startY - ev.clientY))));
        bottomDrw.style.height = h + 'px';
      };
      const onUp = () => {
        drwResizer.classList.remove('dragging');
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
        ChartTerminal.resizeAll();
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    });
  }

  document.querySelectorAll('[data-mtf-sub]').forEach(btn => {
    btn.addEventListener('click', () => {
      const sub = btn.getAttribute('data-mtf-sub');
      document.querySelectorAll('[data-mtf-sub]').forEach(b => b.classList.toggle('active', b === btn));
      const mtfBox = document.getElementById('mtf-matrix-box');
      const corrBox = document.getElementById('corr-matrix-box');
      if (mtfBox) mtfBox.style.display = sub === 'mtf' ? 'block' : 'none';
      if (corrBox) corrBox.style.display = sub === 'corr' ? 'block' : 'none';
      if (sub === 'mtf') ChartTerminal.renderMTFMatrix();
      else ChartTerminal.renderCorrelationMatrix();
    });
  });
  document.getElementById('btn-refresh-mtf')?.addEventListener('click', () => {
    ChartTerminal.mtfCache = {};
    const isCorr = document.getElementById('corr-view-tab')?.classList.contains('active');
    if (isCorr) ChartTerminal.renderCorrelationMatrix();
    else ChartTerminal.renderMTFMatrix();
  });

  document.getElementById('btn-screenshot').addEventListener('click', async () => {
    if (!ChartTerminal.mainChart) return;
    try {
      const out = await ChartTerminal.buildCompositeScreenshotCanvas();
      if (!out) throw new Error('no-canvas');
      const a = document.createElement('a');
      a.href = out.toDataURL('image/png');
      a.download = `ApexChart-${AppState.term.symbol}-${AppState.term.interval}.png`;
      a.click();
      showToast('Kompozit grafik görüntüsü (çizimler dahil) indirildi.', 'success');
    } catch {
      showToast('Ekran görüntüsü oluşturulamadı.', 'error');
    }
  });

  // Grafik Ayarları modalı
  document.getElementById('btn-chart-settings').addEventListener('click', () => {
    const s = AppState.term.settings;
    document.getElementById('set-scale-mode').value = String(s.scaleMode);
    const gv = document.getElementById('set-grid-vert');
    const gh = document.getElementById('set-grid-horz');
    const bgSt = document.getElementById('set-bg-style');
    const rOff = document.getElementById('set-right-offset');
    const rOffVal = document.getElementById('set-right-offset-val');
    const bSp = document.getElementById('set-bar-spacing');
    const bSpVal = document.getElementById('set-bar-spacing-val');
    if (gv) gv.checked = s.gridVert !== undefined ? Boolean(s.gridVert) : s.gridLines !== false;
    if (gh) gh.checked = s.gridHorz !== undefined ? Boolean(s.gridHorz) : s.gridLines !== false;
    if (bgSt) bgSt.value = s.bgStyle || 'solid';
    if (rOff) rOff.value = String(s.rightOffset ?? 8);
    if (rOffVal) rOffVal.textContent = String(s.rightOffset ?? 8);
    if (bSp) bSp.value = String(s.barSpacing ?? 8);
    if (bSpVal) bSpVal.textContent = String(s.barSpacing ?? 8);
    document.getElementById('set-candle-palette').value = s.candlePalette;
    document.getElementById('set-timezone').value = s.timezone;
    const sbChk = document.getElementById('set-session-breaks');
    const vhChk = document.getElementById('set-vis-hilo');
    const wmChk = document.getElementById('set-watermark');
    const ddLim = document.getElementById('set-prop-dd-limit');
    const ddLck = document.getElementById('set-prop-dd-lock');
    const gDen = document.getElementById('set-glass-density');
    const t3d = document.getElementById('set-tilt-3d');
    const qHud = document.getElementById('set-quick-hud');
    const sProf = document.getElementById('set-sound-profile');
    if (sbChk) sbChk.checked = AppState.prefs.sessionBreaks !== false;
    if (vhChk) vhChk.checked = AppState.prefs.showVisHiLo !== false;
    if (wmChk) wmChk.checked = AppState.prefs.watermark !== false;
    if (ddLim) ddLim.value = String(AppState.prefs.propDailyDdPct || 5);
    if (ddLck) ddLck.checked = AppState.prefs.propDdLock !== false;
    if (gDen) gDen.value = AppState.prefs.glassDensity || 'med';
    if (t3d) t3d.checked = AppState.prefs.tilt3d !== false;
    if (qHud) qHud.checked = AppState.prefs.quickHud !== false;
    if (sProf) sProf.value = AppState.prefs.soundProfile || 'chime';
    openModal('settings-modal');
  });

  const saveSettingsAndApply = () => {
    const gvEl = document.getElementById('set-grid-vert');
    const ghEl = document.getElementById('set-grid-horz');
    const bgStEl = document.getElementById('set-bg-style');
    const rOffEl = document.getElementById('set-right-offset');
    const bSpEl = document.getElementById('set-bar-spacing');
    const gridVert = gvEl ? gvEl.checked : true;
    const gridHorz = ghEl ? ghEl.checked : true;
    const rightOffset = Math.max(2, Math.min(60, Number(rOffEl?.value) || 8));
    const barSpacing = Math.max(3, Math.min(24, Number(bSpEl?.value) || 8));
    const rOffVal = document.getElementById('set-right-offset-val');
    const bSpVal = document.getElementById('set-bar-spacing-val');
    if (rOffVal) rOffVal.textContent = String(rightOffset);
    if (bSpVal) bSpVal.textContent = String(barSpacing);

    AppState.term.settings = {
      ...AppState.term.settings,
      scaleMode: Number(document.getElementById('set-scale-mode').value),
      gridLines: gridVert || gridHorz,
      gridVert,
      gridHorz,
      bgStyle: bgStEl ? bgStEl.value : 'solid',
      rightOffset,
      barSpacing,
      candlePalette: document.getElementById('set-candle-palette').value,
      timezone: document.getElementById('set-timezone').value
    };
    saveJSON(STORAGE_KEYS.SETTINGS, AppState.term.settings);

    const sbChk = document.getElementById('set-session-breaks');
    const vhChk = document.getElementById('set-vis-hilo');
    const wmChk = document.getElementById('set-watermark');
    const ddLim = document.getElementById('set-prop-dd-limit');
    const ddLck = document.getElementById('set-prop-dd-lock');
    const gDen = document.getElementById('set-glass-density');
    const t3d = document.getElementById('set-tilt-3d');
    const qHud = document.getElementById('set-quick-hud');
    const sProf = document.getElementById('set-sound-profile');
    if (sbChk) AppState.prefs.sessionBreaks = sbChk.checked;
    if (vhChk) AppState.prefs.showVisHiLo = vhChk.checked;
    if (wmChk) AppState.prefs.watermark = wmChk.checked;
    if (ddLim) AppState.prefs.propDailyDdPct = Math.max(1, Math.min(50, Number(ddLim.value) || 5));
    if (ddLck) AppState.prefs.propDdLock = ddLck.checked;
    if (gDen) AppState.prefs.glassDensity = gDen.value;
    if (t3d) AppState.prefs.tilt3d = t3d.checked;
    if (qHud) AppState.prefs.quickHud = qHud.checked;
    if (sProf) AppState.prefs.soundProfile = sProf.value;
    savePrefs();

    const tzMode = AppState.term.settings.timezone;
    if (ChartTerminal.mainChart) {
      ChartTerminal.mainChart.applyOptions({
        localization: {
          locale: tzMode === 'local' ? 'tr-TR' : 'en-GB',
          timeFormatter: t => formatChartAxisTime(t, tzMode)
        },
        timeScale: {
          rightOffset,
          barSpacing
        }
      });
      ChartTerminal.applyChartTheme();
    }
    ChartTerminal.applyVisualPrefs();
    ChartTerminal.updateWatermark();
    ChartTerminal.syncScaleButtonsUI();
    ChartTerminal.renderProOverlays();
    ChartTerminal.startClock();
    PaperBroker.renderPropDdStrips();
  };

  ['set-scale-mode', 'set-grid-vert', 'set-grid-horz', 'set-bg-style', 'set-right-offset', 'set-bar-spacing', 'set-candle-palette', 'set-timezone', 'set-session-breaks', 'set-vis-hilo', 'set-watermark', 'set-prop-dd-limit', 'set-prop-dd-lock', 'set-glass-density', 'set-tilt-3d', 'set-quick-hud', 'set-sound-profile'].forEach(id => {
    document.getElementById(id)?.addEventListener('change', saveSettingsAndApply);
  });
  ['set-right-offset', 'set-bar-spacing'].forEach(id => {
    document.getElementById(id)?.addEventListener('input', saveSettingsAndApply);
  });
  document.getElementById('btn-test-sound')?.addEventListener('click', () => AudioEngine.testSound());

  // Alt Ölçek Tuşları (% / log / oto / seans / sol / ters / zoom / crosshair) & Canlı Saat & Birim/Geri Sayım
  document.getElementById('pane-unit-0')?.addEventListener('click', e => {
    e.stopPropagation();
    ChartTerminal.cycleDisplayCurrency();
  });
  document.getElementById('bar-countdown-pill')?.addEventListener('click', e => {
    e.stopPropagation();
    ChartTerminal.toggleCountdown();
  });
  document.getElementById('btn-session-breaks')?.addEventListener('click', () => ChartTerminal.toggleSessionBreaks());
  document.getElementById('btn-scale-pct')?.addEventListener('click', () => ChartTerminal.setScaleOption('pct'));
  document.getElementById('btn-scale-log')?.addEventListener('click', () => ChartTerminal.setScaleOption('log'));
  document.getElementById('btn-scale-auto')?.addEventListener('click', () => ChartTerminal.setScaleOption('auto'));
  document.getElementById('btn-scale-left')?.addEventListener('click', () => ChartTerminal.setScaleOption('left'));
  document.getElementById('btn-scale-invert')?.addEventListener('click', () => ChartTerminal.setScaleOption('invert'));
  document.getElementById('btn-zoom-out')?.addEventListener('click', () => ChartTerminal.zoomChart(1.38));
  document.getElementById('btn-zoom-in')?.addEventListener('click', () => ChartTerminal.zoomChart(0.72));
  document.getElementById('btn-scale-reset')?.addEventListener('click', () => ChartTerminal.resetChartScaleAndRange());
  document.getElementById('btn-crosshair-mode')?.addEventListener('click', () => ChartTerminal.cycleCrosshairMode());
  document.getElementById('chart-live-clock')?.addEventListener('click', () => ChartTerminal.cycleTimezone());

  // Gösterge Parametreleri Modalı, Kısayollar Modalı, Ses & İşlem Günlüğü CSV
  document.getElementById('ind-settings-form')?.addEventListener('submit', e => {
    e.preventDefault();
    ChartTerminal.applyIndSettings();
  });
  document.querySelectorAll('#ind-settings-modal [data-ind-preset]').forEach(chip => {
    chip.addEventListener('click', () => {
      const inp = document.getElementById('ind-set-period');
      if (inp) inp.value = chip.getAttribute('data-ind-preset');
    });
  });
  document.getElementById('ind-set-reset-btn')?.addEventListener('click', () => ChartTerminal.resetIndSettingsToDefault());

  // Çok Satırlı Pine Script Editörü (fx)
  const previewPineScript = () => {
    const inp = document.getElementById('formula-expr-input');
    const paneSel = document.getElementById('formula-pane-select');
    const metaEl = document.getElementById('formula-preview-meta');
    const errBox = document.getElementById('formula-error-msg');
    if (!inp) return null;
    const testBars = AppState.term.bars.length ? AppState.term.bars : DataLayer.generateSampleBars(DataLayer.findAsset('BTCUSDT'), '1h', 40);
    const res = evaluatePineScript(inp.value, testBars, paneSel?.value || 'main');
    if (res.ok) {
      if (errBox) { errBox.style.display = 'none'; errBox.textContent = ''; }
      if (metaEl) {
        metaEl.style.color = 'var(--up)';
        metaEl.textContent = `✓ Geçerli Pine Betiği · ${res.plots.length} Plot, ${res.hlines.length} HLine, ${res.markers.length} Sinyal (${res.pane === 'sub' ? 'Alt Panel' : 'Ana Grafik'})`;
      }
    } else {
      if (metaEl) {
        metaEl.style.color = 'var(--down)';
        metaEl.textContent = `⚠ ${res.error || 'Sözdizimi hatası'}`;
      }
    }
    return res;
  };
  document.getElementById('btn-open-formula-modal')?.addEventListener('click', e => {
    e.stopPropagation();
    document.getElementById('indicators-menu')?.classList.remove('open');
    const inp = document.getElementById('formula-expr-input');
    const paneSel = document.getElementById('formula-pane-select');
    if (inp) inp.value = AppState.prefs.pineScript || AppState.prefs.customFormula || 'ema(close, 9)';
    if (paneSel) paneSel.value = AppState.prefs.pinePane || 'main';
    previewPineScript();
    openModal('formula-modal');
    setTimeout(() => inp?.focus(), 40);
  });
  document.getElementById('formula-expr-input')?.addEventListener('input', previewPineScript);
  document.getElementById('formula-pane-select')?.addEventListener('change', previewPineScript);
  document.querySelectorAll('#formula-modal [data-formula-preset]').forEach(btn => {
    btn.addEventListener('click', () => {
      const inp = document.getElementById('formula-expr-input');
      const paneSel = document.getElementById('formula-pane-select');
      if (inp) inp.value = (btn.getAttribute('data-formula-preset') || 'ema(close, 9)').replace(/&#10;/g, '\n');
      const pAttr = btn.getAttribute('data-formula-pane');
      if (paneSel && pAttr) paneSel.value = pAttr;
      previewPineScript();
    });
  });
  document.getElementById('formula-form')?.addEventListener('submit', e => {
    e.preventDefault();
    const script = String(document.getElementById('formula-expr-input')?.value || '').trim();
    const chosenPane = document.getElementById('formula-pane-select')?.value || 'main';
    const errBox = document.getElementById('formula-error-msg');
    const testBars = AppState.term.bars.length ? AppState.term.bars : DataLayer.generateSampleBars(DataLayer.findAsset('BTCUSDT'), '1h', 40);
    const res = evaluatePineScript(script, testBars, chosenPane);
    if (!res.ok) {
      if (errBox) {
        errBox.textContent = res.error || 'Pine betiği sözdizimi hatalı.';
        errBox.style.display = 'block';
      }
      return;
    }
    if (errBox) { errBox.style.display = 'none'; errBox.textContent = ''; }
    AppState.prefs.pineScript = script.slice(0, 4000);
    AppState.prefs.pinePane = res.pane || chosenPane;
    AppState.prefs.customFormula = script.replace(/\s+/g, ' ').trim().slice(0, 240);
    savePrefs();
    FirebaseBridge?.scheduleChartStateSync?.();
    AppState.term.indicators.add('custom_formula');
    ChartTerminal.rebuildSeries(true);
    closeModal('formula-modal');
    showToast(`Pine betiği (${res.plots.length} seri) grafiğe uygulandı.`, 'success');
  });
  document.getElementById('formula-clear-btn')?.addEventListener('click', () => {
    AppState.term.indicators.delete('custom_formula');
    ChartTerminal.rebuildSeries(true);
    closeModal('formula-modal');
    showToast('Özel Pine betiği kaldırıldı.', 'info');
  });
  document.getElementById('shortcuts-search')?.addEventListener('input', e => {
    const activeCat = document.querySelector('#shortcuts-cats .sc-cat-pill.active')?.getAttribute('data-sc-cat') || 'all';
    ChartTerminal.renderShortcutsModal(e.target.value, activeCat);
  });
  document.getElementById('btn-sound-toggle')?.addEventListener('click', () => {
    AppState.prefs.sound = !(AppState.prefs.sound !== false);
    savePrefs();
    AlertsEngine.render();
    showToast(AppState.prefs.sound ? 'Alarm sesleri açıldı.' : 'Alarm sesleri sessize alındı.', 'info');
  });
  document.getElementById('btn-export-journal-csv')?.addEventListener('click', exportJournalCSV);
  document.getElementById('auth-export-csv-btn')?.addEventListener('click', exportJournalCSV);
  document.getElementById('j-filter-setup')?.addEventListener('change', e => {
    AppState.journalFilter.setup = e.target.value || 'all';
    PaperBroker.render();
  });
  document.getElementById('j-filter-psych')?.addEventListener('change', e => {
    AppState.journalFilter.psych = e.target.value || 'all';
    PaperBroker.render();
  });

  // Çizim Araçları & Yüzen Stil Çubuğu & Nesne Ağacı
  document.querySelectorAll('.draw-tool-btn[data-tool]').forEach(btn => {
    btn.addEventListener('click', () => ChartTerminal.setDrawingTool(btn.getAttribute('data-tool')));
  });

  document.getElementById('drawing-cancel-btn').addEventListener('click', () => ChartTerminal.setDrawingTool('cursor'));

  document.getElementById('btn-magnet').addEventListener('click', () => {
    const order = ['off', 'weak', 'strong'];
    const cur = AppState.term.magnetMode || (AppState.term.magnet ? 'strong' : 'off');
    const next = order[(order.indexOf(cur) + 1) % order.length];
    AppState.term.magnetMode = next;
    AppState.term.magnet = next !== 'off';
    ChartTerminal.syncFavToolbarActive();
    const msg = next === 'weak'
      ? 'Zayıf Mıknatıs aktif (18px yakın OHLC).'
      : next === 'strong'
      ? 'Güçlü Mıknatıs aktif (Her zaman en yakın OHLC).'
      : 'Mıknatıs modu kapatıldı.';
    showToast(msg);
  });

  document.getElementById('btn-stay-drawing')?.addEventListener('click', () => ChartTerminal.toggleStayDrawing());
  document.getElementById('btn-lock-all-drawings')?.addEventListener('click', () => ChartTerminal.toggleLockAllDrawings());
  document.getElementById('btn-open-object-tree')?.addEventListener('click', () => ChartTerminal.setRightRailTab('objects', true));

  document.getElementById('btn-toggle-drawings').addEventListener('click', e => {
    AppState.term.hideDrawings = !AppState.term.hideDrawings;
    e.currentTarget.classList.toggle('active', AppState.term.hideDrawings);
    ChartTerminal.renderDrawings();
  });

  document.getElementById('btn-undo-drawing').addEventListener('click', () => ChartTerminal.undoDrawing());

  const clearAllSymbolDrawings = () => {
    const sym = AppState.term.symbol;
    if ((AppState.term.drawingsBySymbol[sym] || []).length) {
      ChartTerminal.pushDrawHistory();
    }
    AppState.term.drawingsBySymbol[sym] = [];
    AppState.term.selectedDrawingId = null;
    ChartTerminal.updateStyleBar();
    ChartTerminal.saveDrawings();
    ChartTerminal.renderDrawings();
    ChartTerminal.renderObjectTree();
    showToast('Bu semboldeki tüm çizimler temizlendi.');
  };
  document.getElementById('btn-clear-drawings').addEventListener('click', clearAllSymbolDrawings);
  document.getElementById('obj-tree-clear-btn')?.addEventListener('click', clearAllSymbolDrawings);

  document.querySelectorAll('#drawing-style-bar [data-dcol]').forEach(btn => {
    btn.addEventListener('click', () => {
      const d = ChartTerminal.getSelectedDrawing();
      if (!d) return;
      ChartTerminal.pushDrawHistory();
      d.color = btn.getAttribute('data-dcol');
      ChartTerminal.saveDrawings();
      ChartTerminal.updateStyleBar();
      ChartTerminal.renderDrawings();
      ChartTerminal.renderObjectTree();
    });
  });

  document.getElementById('draw-width-select').addEventListener('change', e => {
    const d = ChartTerminal.getSelectedDrawing();
    if (!d) return;
    ChartTerminal.pushDrawHistory();
    d.width = Number(e.target.value) || 2;
    ChartTerminal.saveDrawings();
    ChartTerminal.renderDrawings();
  });
  document.getElementById('draw-opacity-select')?.addEventListener('change', e => {
    const d = ChartTerminal.getSelectedDrawing();
    if (!d) return;
    ChartTerminal.pushDrawHistory();
    d.opacity = Math.max(0.1, Math.min(1, Number(e.target.value) || 1));
    ChartTerminal.saveDrawings();
    ChartTerminal.renderDrawings();
  });
  document.getElementById('draw-fontsize-select')?.addEventListener('change', e => {
    const d = ChartTerminal.getSelectedDrawing();
    if (!d) return;
    ChartTerminal.pushDrawHistory();
    d.fontSize = Math.max(9, Math.min(28, Number(e.target.value) || 11));
    ChartTerminal.saveDrawings();
    ChartTerminal.renderDrawings();
  });
  document.getElementById('draw-edit-label-btn')?.addEventListener('click', () => ChartTerminal.editSelectedDrawingLabel());
  document.getElementById('draw-settings-btn')?.addEventListener('click', () => ChartTerminal.openDrawingSettingsModal());
  document.getElementById('btn-tool-defaults')?.addEventListener('click', () => {
    const active = AppState.term.activeTool;
    const sel = ChartTerminal.getSelectedDrawing();
    if (sel && (!active || active === 'cursor')) {
      ChartTerminal.openDrawingSettingsModal(sel.id);
    } else {
      ChartTerminal.openDrawingSettingsModal(null, active && active !== 'cursor' ? active : 'trendline');
    }
  });
  document.getElementById('draw-alert-btn')?.addEventListener('click', () => {
    const d = ChartTerminal.getSelectedDrawing();
    if (!d) return;
    const isZone = d.type === 'rect' || d.type === 'pricerange';
    window.openNewAlertModalWithPreset?.({
      condition: isZone ? 'zone_enter' : 'trend_cross_up',
      drawingId: d.id
    });
  });
  document.getElementById('draw-copy-rr-btn')?.addEventListener('click', () => ChartTerminal.copySelectedRRMetrics());

  const dsTabs = Array.from(document.querySelectorAll('#drawing-settings-modal .ds-tab'));
  dsTabs.forEach((tab, idx) => {
    tab.setAttribute('tabindex', tab.classList.contains('active') ? '0' : '-1');
    tab.addEventListener('click', () => {
      ChartTerminal.switchDrawingSettingsTab(tab.getAttribute('data-ds-tab') || 'style');
      dsTabs.forEach(b => b.setAttribute('tabindex', b === tab ? '0' : '-1'));
    });
    tab.addEventListener('keydown', e => {
      let nextIdx = -1;
      if (e.key === 'ArrowRight') nextIdx = (idx + 1) % dsTabs.length;
      else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + dsTabs.length) % dsTabs.length;
      else if (e.key === 'Home') nextIdx = 0;
      else if (e.key === 'End') nextIdx = dsTabs.length - 1;
      if (nextIdx >= 0) {
        e.preventDefault();
        const target = dsTabs[nextIdx];
        ChartTerminal.switchDrawingSettingsTab(target.getAttribute('data-ds-tab') || 'style');
        dsTabs.forEach(b => b.setAttribute('tabindex', b === target ? '0' : '-1'));
        target.focus();
      }
    });
  });
  document.getElementById('drawing-settings-modal')?.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      ChartTerminal.cancelDrawingSettingsModal();
    }
  });
  document.getElementById('ds-cancel-btn')?.addEventListener('click', () => ChartTerminal.cancelDrawingSettingsModal());
  document.getElementById('ds-close-x')?.addEventListener('click', () => ChartTerminal.cancelDrawingSettingsModal());
  document.getElementById('ds-save-default-btn')?.addEventListener('click', () => ChartTerminal.saveToolDefaultFromModal());
  document.querySelectorAll('#drawing-settings-modal .ds-swatch[data-ds-swatch]').forEach(sw => {
    sw.addEventListener('click', () => {
      const hex = sw.getAttribute('data-ds-swatch') || '#8b5cf6';
      const cInp = document.getElementById('ds-color');
      const hInp = document.getElementById('ds-color-hex');
      if (cInp) cInp.value = hex;
      if (hInp) hInp.value = hex;
      ChartTerminal.previewDrawingSettingsFromModal();
    });
  });
  document.getElementById('ds-color')?.addEventListener('input', e => {
    const hInp = document.getElementById('ds-color-hex');
    if (hInp) hInp.value = e.target.value;
    ChartTerminal.previewDrawingSettingsFromModal();
  });
  document.getElementById('ds-color-hex')?.addEventListener('input', e => {
    const v = String(e.target.value || '').trim();
    if (/^#[0-9a-fA-F]{6}$/.test(v)) {
      const cInp = document.getElementById('ds-color');
      if (cInp) cInp.value = v;
      ChartTerminal.previewDrawingSettingsFromModal();
    }
  });
  document.getElementById('ds-opacity')?.addEventListener('input', e => {
    const lbl = document.getElementById('ds-opacity-val');
    if (lbl) lbl.textContent = `%${Math.round(Number(e.target.value) * 100)}`;
    ChartTerminal.previewDrawingSettingsFromModal();
  });
  document.getElementById('ds-fill-opacity')?.addEventListener('input', e => {
    const lbl = document.getElementById('ds-fill-op-val');
    if (lbl) lbl.textContent = `%${Math.round(Number(e.target.value) * 100)}`;
    ChartTerminal.previewDrawingSettingsFromModal();
  });
  document.getElementById('ds-line-style')?.addEventListener('change', e => {
    const dsh = document.getElementById('ds-dashed');
    if (dsh) dsh.checked = e.target.value !== 'solid';
    ChartTerminal.previewDrawingSettingsFromModal();
  });
  document.getElementById('ds-tf-vis')?.addEventListener('change', e => {
    const grid = document.getElementById('ds-custom-tf-grid');
    if (grid) grid.style.display = e.target.value === 'custom' ? 'grid' : 'none';
    ChartTerminal.previewDrawingSettingsFromModal();
  });
  document.querySelectorAll('#drawing-settings-modal [data-fib-preset]').forEach(btn => {
    btn.addEventListener('click', () => {
      const inp = document.getElementById('ds-fib-levels');
      if (inp) inp.value = btn.getAttribute('data-fib-preset') || '';
      ChartTerminal.previewDrawingSettingsFromModal();
    });
  });
  document.getElementById('drawing-settings-form')?.addEventListener('change', e => {
    if (e.target.id === 'ds-tpl-select' || e.target.id === 'ds-tpl-name') return;
    ChartTerminal.previewDrawingSettingsFromModal();
  });
  ['ds-label', 'ds-fib-levels', 'ds-p1-price', 'ds-p2-price', 'ds-p3-price', 'ds-tp-price'].forEach(id => {
    document.getElementById(id)?.addEventListener('input', () => ChartTerminal.previewDrawingSettingsFromModal());
  });
  document.getElementById('drawing-settings-form')?.addEventListener('submit', e => {
    e.preventDefault();
    ChartTerminal.saveDrawingSettingsFromModal();
  });
  document.getElementById('ds-tpl-save-btn')?.addEventListener('click', () => ChartTerminal.saveCurrentDrawingTemplate());
  document.getElementById('ds-tpl-apply-btn')?.addEventListener('click', () => ChartTerminal.applyDrawingTemplateToModal());
  document.getElementById('ds-tpl-del-btn')?.addEventListener('click', () => ChartTerminal.deleteSelectedDrawingTemplate());
  document.getElementById('ds-snap-last-bar')?.addEventListener('click', () => {
    const lastIdx = Math.max(0, (AppState.term.bars?.length || 1) - 1);
    const p2Wrap = document.getElementById('ds-p2-log-wrap');
    const p2Inp = document.getElementById('ds-p2-logical');
    const p1Inp = document.getElementById('ds-p1-logical');
    if (p2Wrap && p2Wrap.style.display !== 'none' && p2Inp) {
      p2Inp.value = String(lastIdx);
    } else if (p1Inp) {
      p1Inp.value = String(lastIdx);
    }
    ChartTerminal.previewDrawingSettingsFromModal();
    showToast(`Çubuk indeksi son muma (${lastIdx}) sabitlendi.`, 'info');
  });
  document.getElementById('ds-snap-last-price')?.addEventListener('click', () => {
    const bars = AppState.term.bars || [];
    const last = bars[bars.length - 1];
    const asset = DataLayer.findAsset(AppState.term.symbol);
    const dec = asset ? asset.decimals : 2;
    const p1Inp = document.getElementById('ds-p1-price');
    if (last && p1Inp) {
      p1Inp.value = Number(last.close.toFixed(dec));
      ChartTerminal.previewDrawingSettingsFromModal();
      showToast(`1. nokta son fiyata (${formatPrice(last.close, dec)}) çekildi.`, 'info');
    }
  });
  document.getElementById('ds-snap-ohlc')?.addEventListener('click', () => {
    const bars = AppState.term.bars || [];
    const asset = DataLayer.findAsset(AppState.term.symbol);
    const dec = asset ? asset.decimals : 2;
    const snapPair = (pId, lId) => {
      const pEl = document.getElementById(pId);
      const lEl = document.getElementById(lId);
      if (!pEl || !lEl || !pEl.value) return;
      const idx = Math.max(0, Math.min(bars.length - 1, parseInt(lEl.value, 10) || 0));
      const b = bars[idx];
      if (!b) return;
      const px = parseFloat(pEl.value);
      const cands = [b.open, b.high, b.low, b.close];
      let best = b.close, bestD = Infinity;
      cands.forEach(c => { const dd = Math.abs(c - px); if (dd < bestD) { bestD = dd; best = c; } });
      pEl.value = Number(best.toFixed(dec));
    };
    snapPair('ds-p1-price', 'ds-p1-logical');
    snapPair('ds-p2-price', 'ds-p2-logical');
    ChartTerminal.previewDrawingSettingsFromModal();
    showToast('Noktalar en yakın mum OHLC değerine hizalandı.', 'info');
  });

  document.getElementById('draw-dash-btn').addEventListener('click', () => {
    const d = ChartTerminal.getSelectedDrawing();
    if (!d) return;
    ChartTerminal.pushDrawHistory();
    const cur = d.lineStyle || (d.dashed ? 'dashed' : 'solid');
    const next = cur === 'solid' ? 'dashed' : cur === 'dashed' ? 'dotted' : cur === 'dotted' ? 'dashdot' : 'solid';
    d.lineStyle = next;
    d.dashed = next !== 'solid';
    ChartTerminal.saveDrawings();
    ChartTerminal.updateStyleBar();
    ChartTerminal.renderDrawings();
  });

  document.getElementById('draw-lock-btn').addEventListener('click', () => {
    const d = ChartTerminal.getSelectedDrawing();
    if (!d) return;
    ChartTerminal.pushDrawHistory();
    d.locked = !d.locked;
    ChartTerminal.saveDrawings();
    ChartTerminal.updateStyleBar();
    ChartTerminal.renderObjectTree();
  });

  document.querySelectorAll('#drawing-style-bar .tv2-style-preset[data-dpreset]').forEach(btn => {
    btn.addEventListener('click', () => ChartTerminal.applyDrawingStylePreset(Number(btn.getAttribute('data-dpreset'))));
  });

  document.getElementById('draw-z-up')?.addEventListener('click', () => {
    const id = AppState.term.selectedDrawingId;
    if (id) ChartTerminal.moveDrawingZOrder(id, 1);
  });
  document.getElementById('draw-z-down')?.addEventListener('click', () => {
    const id = AppState.term.selectedDrawingId;
    if (id) ChartTerminal.moveDrawingZOrder(id, -1);
  });
  document.getElementById('draw-copy-btn')?.addEventListener('click', () => {
    ChartTerminal.copySelectedDrawing();
  });
  document.getElementById('draw-clone-btn')?.addEventListener('click', () => {
    ChartTerminal.cloneSelectedDrawing();
  });

  document.getElementById('draw-apply-rr-btn').addEventListener('click', () => {
    ChartTerminal.applySelectedRRToPaper();
  });

  document.getElementById('draw-delete-btn').addEventListener('click', () => {
    const id = AppState.term.selectedDrawingId;
    if (id) ChartTerminal.deleteDrawingById(id);
  });

  const svg = document.getElementById('drawing-svg');
  svg.addEventListener('click', e => ChartTerminal.handleSvgClick(e));
  svg.addEventListener('mousemove', e => ChartTerminal.handleSvgMove(e));
  svg.addEventListener('mousedown', e => ChartTerminal.handleSvgMouseDown(e));
  svg.addEventListener('dblclick', e => {
    if (AppState.term.activeTool === 'path' && (AppState.term.pendingPoints?.length || 0) >= 2) {
      e.preventDefault();
      e.stopPropagation();
      ChartTerminal.finishPendingPathDrawing();
      return;
    }
    const shapeEl = e.target.closest('[data-draw-id]');
    if (!shapeEl) return;
    const id = shapeEl.getAttribute('data-draw-id');
    const d = ChartTerminal.getActiveDrawings().find(x => x.id === id);
    if (!d) return;
    if (d.type === 'text' || d.type === 'callout' || d.type === 'pricelabel') {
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
      openModal('note-modal');
      setTimeout(() => document.getElementById('note-input').focus(), 40);
    } else {
      ChartTerminal.openDrawingSettingsModal(d.id);
    }
  });

  // Grafik Sağ Tık Bağlam Menüsü
  const mainPaneCanvas = document.querySelector('.pane-1 .pane-canvas');
  mainPaneCanvas?.addEventListener('contextmenu', e => {
    if (e.target.closest('.drawing-style-bar, .quick-trade-overlay, .legend-ind-row, .drawing-status-bar')) return;
    e.preventDefault();
    if (!ChartTerminal.mainSeries) return;
    const rect = mainPaneCanvas.getBoundingClientRect();
    const price = ChartTerminal.mainSeries.coordinateToPrice(e.clientY - rect.top);
    const logical = ChartTerminal.mainChart?.timeScale().coordinateToLogical(e.clientX - rect.left);
    AppState.term.ctxMenuLogical = logical !== null && Number.isFinite(logical) ? Math.max(0, Math.round(logical)) : null;
    ChartTerminal.openContextMenu(e.clientX, e.clientY, price !== null ? price : null);
  });

  document.querySelectorAll('#chart-context-menu [data-ctx-act]').forEach(btn => {
    btn.addEventListener('click', () => {
      const act = btn.getAttribute('data-ctx-act');
      const price = AppState.term.ctxMenuPrice;
      const sym = AppState.term.symbol;
      const asset = DataLayer.findAsset(sym);
      const dec = asset ? asset.decimals : 2;
      ChartTerminal.closeContextMenu();

      if (act === 'copy-price' && price !== null) {
        const formatted = formatPrice(price, dec);
        try { navigator.clipboard?.writeText(String(Number(price.toFixed(dec)))).catch(() => {}); } catch {}
        showToast(`Fiyat panoya kopyalandı: ${formatted}`, 'success');
      } else if (act === 'drawing-alert') {
        const d = ChartTerminal.getSelectedDrawing();
        if (!d) return;
        const isZone = d.type === 'rect' || d.type === 'pricerange';
        window.openNewAlertModalWithPreset?.({
          condition: isZone ? 'zone_enter' : 'trend_cross_up',
          drawingId: d.id
        });
      } else if (act === 'alert' && price !== null) {
        document.getElementById('alert-sym-input').value = sym;
        document.getElementById('alert-cond-input').value = 'above';
        document.getElementById('alert-price-input').value = Number(price.toFixed(dec));
        syncAlertModalFields();
        openModal('alert-modal');
        setTimeout(() => document.getElementById('alert-price-input').focus(), 40);
      } else if (act === 'hline' && price !== null) {
        if (!AppState.term.drawingsBySymbol[sym]) AppState.term.drawingsBySymbol[sym] = [];
        ChartTerminal.pushDrawHistory();
        const id = 'drw-' + Date.now();
        const logical = Math.max(0, (AppState.term.bars.length || 50) - 10);
        AppState.term.drawingsBySymbol[sym].push({
          id,
          type: 'hline',
          p1: { logical, price },
          color: '#2962ff',
          width: 1.5,
          dashed: true,
          locked: Boolean(AppState.prefs.lockedAll)
        });
        AppState.term.selectedDrawingId = id;
        ChartTerminal.saveDrawings();
        ChartTerminal.updateStyleBar();
        ChartTerminal.renderDrawings();
        ChartTerminal.renderObjectTree();
        showToast(`${formatPrice(price, dec)} seviyesine yatay çizgi eklendi.`, 'success');
      } else if (act === 'vline') {
        if (!AppState.term.drawingsBySymbol[sym]) AppState.term.drawingsBySymbol[sym] = [];
        ChartTerminal.pushDrawHistory();
        const id = 'drw-' + Date.now();
        const logical = Number.isFinite(AppState.term.ctxMenuLogical)
          ? AppState.term.ctxMenuLogical
          : Math.max(0, (AppState.term.bars.length || 50) - 10);
        const fallbackPx = price !== null ? price : (asset ? asset.price : 100);
        AppState.term.drawingsBySymbol[sym].push({
          id,
          type: 'vline',
          p1: { logical, price: fallbackPx },
          color: '#a855f7',
          width: 1.5,
          dashed: true,
          locked: Boolean(AppState.prefs.lockedAll)
        });
        AppState.term.selectedDrawingId = id;
        ChartTerminal.saveDrawings();
        ChartTerminal.updateStyleBar();
        ChartTerminal.renderDrawings();
        ChartTerminal.renderObjectTree();
        showToast('Dikey zaman çizgisi eklendi.', 'success');
      } else if (act === 'toggle-magnet') {
        document.getElementById('btn-magnet')?.click();
      } else if ((act === 'limit-buy' || act === 'limit-sell') && price !== null) {
        if (!FEATURE_FLAGS.SHOW_TRADING) return;
        const fmtPx = Number(price.toFixed(dec));
        AppState.term.rightTicket.side = act === 'limit-sell' ? 'sell' : 'buy';
        AppState.term.rightTicket.type = 'limit';
        const rtPx = document.getElementById('rt-price');
        if (rtPx) rtPx.value = fmtPx;
        document.getElementById('order-type-sel').value = 'limit';
        document.getElementById('ord-entry').value = fmtPx;
        PaperBroker.updateRightTicketUI();
        ChartTerminal.setRightRailTab('trade', false);
        showToast(`Limit ${act === 'limit-buy' ? 'AL' : 'SAT'} fiyatı ${formatPrice(price, dec)} olarak ayarlandı.`, 'info');
      } else if (act === 'fit-time') {
        ChartTerminal.fitTimeAxisOnly();
      } else if (act === 'invert-scale') {
        ChartTerminal.setScaleOption('invert');
      } else if (act === 'reset-chart') {
        document.getElementById('btn-fit-chart')?.click();
      } else if (act === 'toggle-drawings') {
        document.getElementById('btn-toggle-drawings')?.click();
      } else if (act === 'settings') {
        document.getElementById('btn-chart-settings')?.click();
      }
    });
  });

  document.addEventListener('keydown', e => {
    if (
      e.key === 'Enter' &&
      AppState.route === 'chart' &&
      AppState.term.activeTool === 'path' &&
      (AppState.term.pendingPoints?.length || 0) >= 2 &&
      !e.target.closest('input, textarea, select')
    ) {
      e.preventDefault();
      ChartTerminal.finishPendingPathDrawing();
      return;
    }
    const replayOpen = Boolean(document.getElementById('replay-bar')?.classList.contains('active'));
    const hasOpenOverlay = Boolean(document.querySelector('.modal-backdrop.open, .dropdown-menu.fixed-popover.open, .term-nav-menu.open, #goto-date-popover.open, .draw-flyout.open, #chart-context-menu.open'));
    const act = resolveChartShortcutAction({
      key: e.key,
      ctrlKey: e.ctrlKey,
      metaKey: e.metaKey,
      shiftKey: e.shiftKey,
      altKey: e.altKey,
      inInput: Boolean(e.target.closest('input, textarea, select'))
    }, {
      route: AppState.route,
      replayOpen,
      hasOpenOverlay,
      hasSelected: Boolean(AppState.term.selectedDrawingId)
    });
    if (!act) return;

    if (act.type === 'globalSearch') { e.preventDefault(); openGlobalSearchModal(); return; }
    if (act.type === 'slashSearch') {
      e.preventDefault();
      const indMenuOpen = document.getElementById('indicators-menu')?.classList.contains('open');
      if (indMenuOpen) document.getElementById('ind-search-input')?.focus();
      else openGlobalSearchModal();
      return;
    }
    if (act.type === 'openShortcuts') { e.preventDefault(); ChartTerminal.renderShortcutsModal(); openModal('shortcuts-modal'); return; }
    if (act.type === 'escape') {
      const hadOverlay = hasOpenOverlay || Boolean(document.querySelector('.nav-dropdown-wrap.open'));
      closeAllMegaMenus();
      ChartTerminal.closeContextMenu();
      ChartTerminal.closeDrawingFlyouts?.();
      ChartTerminal.closeAllFixedPopovers?.();
      document.querySelectorAll('.modal-backdrop.open').forEach(m => m.classList.remove('open'));
      if (document.activeElement && document.activeElement.closest('input, textarea, select')) {
        document.activeElement.blur();
      }
      if (hadOverlay) return;
      if (AppState.route === 'chart') {
        AppState.term.pendingPoints = [];
        if (AppState.term.activeTool !== 'cursor') {
          ChartTerminal.setDrawingTool('cursor');
        } else if (AppState.term.selectedDrawingId) {
          AppState.term.selectedDrawingId = null;
          ChartTerminal.updateStyleBar();
          ChartTerminal.renderDrawings();
          ChartTerminal.renderObjectTree();
        }
      }
      if (e.altKey && e.key === 'Enter' && AppState.route === 'chart' && AppState.term.layout !== '1') {
        e.preventDefault();
        ChartTerminal.toggleMaximizePane?.();
        return;
      }
      return;
    }

    e.preventDefault();
    if (act.type === 'tool') ChartTerminal.setDrawingTool(act.tool);
    else if (act.type === 'undoDrawing') ChartTerminal.undoDrawing();
    else if (act.type === 'redoDrawing') ChartTerminal.redoDrawing();
    else if (act.type === 'cloneSelected') ChartTerminal.cloneSelectedDrawing();
    else if (act.type === 'copyDrawing') ChartTerminal.copySelectedDrawing?.();
    else if (act.type === 'pasteDrawing') ChartTerminal.pasteDrawingFromClipboard?.();
    else if (act.type === 'deleteSelected') ChartTerminal.deleteDrawingById(AppState.term.selectedDrawingId);
    else if (act.type === 'toggleMagnet') document.getElementById('btn-magnet')?.click();
    else if (act.type === 'toggleStay') ChartTerminal.toggleStayDrawing();
    else if (act.type === 'toggleHideDrawings') document.getElementById('btn-toggle-drawings')?.click();
    else if (act.type === 'fullscreen') ChartTerminal.toggleFullscreen();
    else if (act.type === 'fitChart') document.getElementById('btn-fit-chart')?.click();
    else if (act.type === 'resetScale') ChartTerminal.resetChartScaleAndRange();
    else if (act.type === 'zoom') ChartTerminal.zoomChart(act.factor);
    else if (act.type === 'scaleLog') ChartTerminal.setScaleOption('log');
    else if (act.type === 'scalePct') ChartTerminal.setScaleOption('pct');
    else if (act.type === 'scaleAuto') ChartTerminal.setScaleOption('auto');
    else if (act.type === 'scaleInvert') ChartTerminal.setScaleOption('invert');
    else if (act.type === 'stepSymbol') ChartTerminal.stepWatchlistSymbol(act.dir);
    else if (act.type === 'cycleCrosshair') ChartTerminal.cycleCrosshairMode();
    else if (act.type === 'screenshot') document.getElementById('btn-screenshot')?.click();
    else if (act.type === 'toggleIndicators') document.getElementById('btn-indicators')?.click();
    else if (act.type === 'openGotoDate') document.getElementById('btn-goto-date')?.click();
    else if (act.type === 'replayPlay') ChartTerminal.toggleReplayPlay();
    else if (act.type === 'replayStep') { if (act.dir < 0) ChartTerminal.stepBackReplay(); else ChartTerminal.stepReplay(); }
    else if (act.type === 'timeframe') { AppState.term.interval = act.tf; ChartTerminal.loadActiveSymbol(); }
    else if (act.type === 'pan' && ChartTerminal.mainChart) {
      const rng = ChartTerminal.mainChart.timeScale().getVisibleLogicalRange();
      if (rng) ChartTerminal.mainChart.timeScale().setVisibleLogicalRange({ from: rng.from + act.dir, to: rng.to + act.dir });
    } else if (act.type === 'nudgeDrawing') {
      const d = ChartTerminal.getSelectedDrawing();
      if (d && !d.locked) {
        const asset = DataLayer.findAsset(AppState.term.symbol);
        const dec = asset ? asset.decimals : 2;
        const step = Math.pow(10, -dec) * act.mult * act.dir;
        ChartTerminal.pushDrawHistory();
        if (d.p1) d.p1.price = Math.max(0.00001, d.p1.price + step);
        if (d.p2) d.p2.price = Math.max(0.00001, d.p2.price + step);
        if (typeof d.tpPrice === 'number') d.tpPrice = Math.max(0.00001, d.tpPrice + step);
        if (Array.isArray(d.points)) d.points.forEach(pt => { pt.price = Math.max(0.00001, pt.price + step); });
        ChartTerminal.saveDrawings();
        ChartTerminal.renderDrawings();
      }
    }
  });

  // Not ekleme & düzenleme modal formu
  document.getElementById('note-form').addEventListener('submit', e => {
    e.preventDefault();
    const label = document.getElementById('note-input').value.trim();
    const editId = AppState.term.editingDrawingId;
    if (editId) {
      const d = ChartTerminal.getActiveDrawings().find(x => x.id === editId);
      if (d && (label || d.type === 'pricelabel')) {
        ChartTerminal.pushDrawHistory();
        d.label = label;
        ChartTerminal.saveDrawings();
        ChartTerminal.renderDrawings();
        ChartTerminal.renderObjectTree();
      }
      AppState.term.editingDrawingId = null;
      closeModal('note-modal');
      return;
    }
    const pt = AppState.term.pendingTextAnchor;
    const nType = AppState.term.pendingTextType || 'text';
    if (label && pt) {
      const sym = AppState.term.symbol;
      if (!AppState.term.drawingsBySymbol[sym]) AppState.term.drawingsBySymbol[sym] = [];
      ChartTerminal.pushDrawHistory();
      const id = 'drw-' + Date.now();
      AppState.term.drawingsBySymbol[sym].push({
        id,
        type: nType,
        p1: pt,
        label,
        color: '#2962ff',
        width: 2,
        locked: Boolean(AppState.prefs.lockedAll)
      });
      AppState.term.selectedDrawingId = id;
      ChartTerminal.saveDrawings();
      ChartTerminal.updateStyleBar();
      ChartTerminal.renderObjectTree();
    }
    AppState.term.pendingTextAnchor = null;
    AppState.term.pendingTextType = 'text';
    closeModal('note-modal');
    if (AppState.prefs.staysInDrawing) {
      ChartTerminal.renderDrawings();
    } else {
      ChartTerminal.setDrawingTool('cursor');
    }
  });

  // İzleme listesi klasör yönetimi & TXT/CSV içe/dışa aktarım
  document.getElementById('wl-folder-select')?.addEventListener('change', e => {
    ChartTerminal.setActiveWatchlistFolder(e.target.value);
  });
  const wlNewWrap = document.getElementById('wl-new-folder-wrap');
  const wlNewInput = document.getElementById('wl-new-folder-input');
  document.getElementById('wl-folder-add-btn')?.addEventListener('click', () => {
    if (!wlNewWrap) return;
    const willShow = wlNewWrap.style.display === 'none';
    wlNewWrap.style.display = willShow ? 'flex' : 'none';
    if (willShow && wlNewInput) {
      wlNewInput.value = '';
      wlNewInput.focus();
    }
  });
  const commitNewFolder = () => {
    const ok = ChartTerminal.createWatchlistFolder(wlNewInput?.value || '');
    if (ok && wlNewWrap) {
      wlNewWrap.style.display = 'none';
      if (wlNewInput) wlNewInput.value = '';
    }
  };
  document.getElementById('wl-new-folder-save')?.addEventListener('click', commitNewFolder);
  document.getElementById('wl-new-folder-cancel')?.addEventListener('click', () => {
    if (wlNewWrap) wlNewWrap.style.display = 'none';
  });
  wlNewInput?.addEventListener('keydown', e => {
    if (e.key === 'Enter') {
      e.preventDefault();
      commitNewFolder();
    } else if (e.key === 'Escape') {
      if (wlNewWrap) wlNewWrap.style.display = 'none';
    }
  });
  document.getElementById('wl-folder-del-btn')?.addEventListener('click', () => {
    ChartTerminal.deleteActiveWatchlistFolder();
  });
  document.getElementById('wl-export-txt-btn')?.addEventListener('click', () => {
    ChartTerminal.exportWatchlistTxt();
  });
  document.getElementById('wl-import-txt-btn')?.addEventListener('click', () => {
    document.getElementById('wl-import-file')?.click();
  });
  document.getElementById('wl-import-file')?.addEventListener('change', e => {
    const file = e.target.files && e.target.files[0];
    if (file) ChartTerminal.importWatchlistFile(file);
    e.target.value = '';
  });

  // İzleme listesi arama, sıralama & bayrak filtresi
  document.getElementById('wl-flag-filter').addEventListener('change', e => {
    AppState.wlFlagFilter = e.target.value;
    ChartTerminal.renderWatchlist();
  });
  document.getElementById('wl-search-input')?.addEventListener('input', e => {
    AppState.wlSearch = e.target.value || '';
    const clr = document.getElementById('wl-search-clear');
    if (clr) clr.style.display = AppState.wlSearch ? 'inline-flex' : 'none';
    ChartTerminal.renderWatchlist();
  });
  document.getElementById('wl-search-clear')?.addEventListener('click', () => {
    AppState.wlSearch = '';
    const inp = document.getElementById('wl-search-input');
    if (inp) { inp.value = ''; inp.focus(); }
    const clr = document.getElementById('wl-search-clear');
    if (clr) clr.style.display = 'none';
    ChartTerminal.renderWatchlist();
  });
  document.getElementById('wl-sort-btn')?.addEventListener('click', e => {
    const order = ['default', 'chg_desc', 'chg_asc', 'alpha'];
    const labels = { default: 'Sıra: Vars.', chg_desc: 'Sıra: % ▼', chg_asc: 'Sıra: % ▲', alpha: 'Sıra: A-Z' };
    const cur = AppState.wlSort || 'default';
    const next = order[(order.indexOf(cur) + 1) % order.length];
    AppState.wlSort = next;
    e.currentTarget.textContent = labels[next];
    e.currentTarget.classList.toggle('active', next !== 'default');
    ChartTerminal.renderWatchlist();
  });

  // Emir defteri gruplama & kümülatif toplam & Nesne ağacı araçları
  document.getElementById('ob-tick-select')?.addEventListener('change', e => {
    AppState.obTickMult = Math.max(1, Number(e.target.value) || 1);
    ChartTerminal.renderOrderBook();
  });
  document.getElementById('ob-cum-btn')?.addEventListener('click', e => {
    AppState.obCumulative = !AppState.obCumulative;
    e.currentTarget.classList.toggle('active', AppState.obCumulative);
    ChartTerminal.renderOrderBook();
  });
  document.getElementById('obj-tree-search')?.addEventListener('input', e => {
    AppState.objSearch = e.target.value || '';
    const clr = document.getElementById('obj-tree-search-clear');
    if (clr) clr.style.display = AppState.objSearch ? 'inline-flex' : 'none';
    ChartTerminal.renderObjectTree();
  });
  document.getElementById('obj-tree-search-clear')?.addEventListener('click', () => {
    AppState.objSearch = '';
    const inp = document.getElementById('obj-tree-search');
    if (inp) { inp.value = ''; inp.focus(); }
    const clr = document.getElementById('obj-tree-search-clear');
    if (clr) clr.style.display = 'none';
    ChartTerminal.renderObjectTree();
  });
  document.querySelectorAll('#dock-pane-objects .obj-cat-pill[data-obj-cat]').forEach(pill => {
    pill.addEventListener('click', () => {
      const cat = pill.getAttribute('data-obj-cat') || 'all';
      AppState.objCategory = cat;
      document.querySelectorAll('#dock-pane-objects .obj-cat-pill[data-obj-cat]').forEach(p => {
        p.classList.toggle('active', p === pill);
      });
      ChartTerminal.renderObjectTree();
    });
  });
  document.getElementById('obj-tree-hide-all')?.addEventListener('click', () => {
    const list = ChartTerminal.getActiveDrawings();
    if (!list.length) return;
    const allHidden = list.every(d => d.hidden);
    ChartTerminal.pushDrawHistory();
    list.forEach(d => { d.hidden = !allHidden; });
    ChartTerminal.saveDrawings();
    ChartTerminal.renderDrawings();
    ChartTerminal.renderObjectTree();
  });
  document.getElementById('obj-tree-lock-all')?.addEventListener('click', () => {
    ChartTerminal.toggleLockAllDrawings();
  });

  // Emir defteri / Derinlik / Son işlemler sekmeleri ve satır tıklama ile fiyat aktarımı / kopyalama
  ['ob-asks', 'ob-bids'].forEach(boxId => {
    document.getElementById(boxId).addEventListener('click', e => {
      const row = e.target.closest('.ob-row[data-ob-price]');
      if (!row) return;
      const px = parseFloat(row.getAttribute('data-ob-price'));
      if (isNaN(px)) return;
      const asset = DataLayer.findAsset(AppState.term.symbol);
      const dec = asset ? asset.decimals : 2;
      const formattedPx = Number(px.toFixed(dec));
      if (!FEATURE_FLAGS.SHOW_TRADING) {
        try { navigator.clipboard?.writeText(String(formattedPx)).catch(() => {}); } catch {}
        showToast(`Fiyat panoya kopyalandı: ${formatPrice(px, dec)}`, 'info');
        return;
      }
      document.getElementById('order-type-sel').value = 'limit';
      document.getElementById('ord-entry').value = formattedPx;
      AppState.term.rightTicket.type = 'limit';
      const rtPx = document.getElementById('rt-price');
      if (rtPx) rtPx.value = formattedPx;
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
      requestAnimationFrame(() => ChartTerminal.resizeAll());
      showToast(`Limit fiyat ${formatPrice(px, dec)} olarak ayarlandı.`, 'info');
    });
  });

  document.querySelectorAll('[data-ob-tab]').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('[data-ob-tab]').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      const tab = btn.getAttribute('data-ob-tab');
      AppState.term.obTab = tab;
      document.getElementById('ob-book-view').style.display = tab === 'book' ? 'flex' : 'none';
      const domView = document.getElementById('ob-dom-view');
      if (domView) domView.style.display = tab === 'dom' ? 'block' : 'none';
      document.getElementById('ob-depth-view').style.display = tab === 'depth' ? 'block' : 'none';
      document.getElementById('ob-trades-view').style.display = tab === 'trades' ? 'block' : 'none';
      if (tab === 'dom') ChartTerminal.renderDOMLadder();
      if (tab === 'trades') ChartTerminal.renderTrades();
      if (tab === 'depth') ChartTerminal.renderDepthChart();
    });
  });

  // Mobil terminal panel geçişi
  document.querySelectorAll('#mobile-term-tabs .seg-tab').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#mobile-term-tabs .seg-tab').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      const pane = btn.getAttribute('data-mob-pane');
      document.getElementById('terminal-workspace').setAttribute('data-mobile-pane', pane);
      if (pane === 'chart') {
        requestAnimationFrame(() => ChartTerminal.resizeAll());
      } else {
        ChartTerminal.setRightRailTab(pane, false);
      }
    });
  });

  // Sembol arama modalı kontrolleri
  const smInp = document.getElementById('symbol-modal-search');
  smInp.addEventListener('input', () => {
    _symModalActiveIdx = 0;
    renderSymbolModalList();
  });
  smInp.addEventListener('keydown', e => {
    const rows = Array.from(document.querySelectorAll('#symbol-modal-list .mover-row'));
    if (!rows.length) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      _symModalActiveIdx = (_symModalActiveIdx + 1) % rows.length;
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      _symModalActiveIdx = (_symModalActiveIdx - 1 + rows.length) % rows.length;
    } else if (e.key === 'Enter') {
      e.preventDefault();
      rows[_symModalActiveIdx]?.click();
      return;
    } else {
      return;
    }
    rows.forEach((r, idx) => r.classList.toggle('kb-active', idx === _symModalActiveIdx));
    rows[_symModalActiveIdx]?.scrollIntoView({ block: 'nearest' });
  });
  document.querySelectorAll('#symbol-modal-cats .seg-tab').forEach(tab => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('#symbol-modal-cats .seg-tab').forEach(t => t.classList.remove('active'));
      tab.classList.add('active');
      symbolModalCat = tab.getAttribute('data-sym-cat');
      renderSymbolModalList();
    });
  });

  // Modal kapatma
  document.querySelectorAll('[data-close-modal]').forEach(btn => {
    btn.addEventListener('click', () => closeModal(btn.getAttribute('data-close-modal')));
  });
  document.querySelectorAll('.modal-backdrop').forEach(bg => {
    bg.addEventListener('click', e => {
      if (e.target === bg) bg.classList.remove('open');
    });
  });

  // Çoklu Hesap Ekleme Modalı
  document.getElementById('guest-add-account-btn')?.addEventListener('click', () => {
    openModal('account-modal');
    setTimeout(() => document.getElementById('acc-name')?.focus(), 40);
  });
  document.getElementById('auth-add-account-btn')?.addEventListener('click', () => {
    openModal('account-modal');
    setTimeout(() => document.getElementById('acc-name')?.focus(), 40);
  });
  document.getElementById('account-form')?.addEventListener('submit', async e => {
    e.preventDefault();
    const btn = document.getElementById('acc-submit-btn');
    if (btn) btn.disabled = true;
    try {
      const name = document.getElementById('acc-name').value.trim();
      const accountType = document.getElementById('acc-type').value;
      const currency = document.getElementById('acc-currency').value;
      const initialBalance = parseFloat(document.getElementById('acc-balance').value) || 25000;
      const created = await AccountManager.createAccount({ name, accountType, currency, initialBalance });
      if (created) {
        document.getElementById('acc-name').value = '';
        closeModal('account-modal');
      }
    } finally {
      if (btn) btn.disabled = false;
    }
  });

  // Auth Sekmeleri ve Firebase / Yerel Formlar
  document.getElementById('auth-tab-login').addEventListener('click', () => {
    document.getElementById('auth-tab-login').classList.add('active');
    document.getElementById('auth-tab-register').classList.remove('active');
    document.getElementById('login-form').style.display = 'block';
    document.getElementById('register-form').style.display = 'none';
    document.getElementById('auth-error').classList.remove('visible');
  });

  document.getElementById('auth-tab-register').addEventListener('click', () => {
    document.getElementById('auth-tab-register').classList.add('active');
    document.getElementById('auth-tab-login').classList.remove('active');
    document.getElementById('register-form').style.display = 'block';
    document.getElementById('login-form').style.display = 'none';
    document.getElementById('auth-error').classList.remove('visible');
  });

  document.getElementById('auth-google-btn')?.addEventListener('click', async () => {
    const btn = document.getElementById('auth-google-btn');
    if (btn) btn.disabled = true;
    document.getElementById('auth-error')?.classList.remove('visible');
    try {
      await FirebaseBridge.signInWithGoogle();
      showToast('Google hesabıyla giriş yapıldı.', 'success');
      navigateTo('home');
    } catch (err) {
      showAuthError(FirebaseBridge.mapAuthError(err));
    } finally {
      if (btn) btn.disabled = false;
    }
  });

  document.getElementById('register-form').addEventListener('submit', async e => {
    e.preventDefault();
    const name = document.getElementById('reg-name').value.trim();
    const email = document.getElementById('reg-email').value.trim().toLowerCase();
    const pass = document.getElementById('reg-pass').value;
    if (!name || !email || pass.length < 6) {
      showAuthError('Lütfen tüm alanları geçerli şekilde doldurun (şifre en az 6 karakter).');
      return;
    }
    const btn = document.getElementById('register-submit-btn');
    if (btn) btn.disabled = true;
    try {
      if (FirebaseBridge.ready) {
        await FirebaseBridge.registerWithEmail(name, email, pass);
        showToast('Hesap oluşturuldu! E-posta doğrulama bağlantısı gönderildi.', 'success');
        renderAuthPage();
      } else {
        const users = loadJSON(STORAGE_KEYS.USERS, []);
        if (users.some(u => u.email === email)) {
          showAuthError('Bu e-posta adresi ile kayıtlı bir hesap zaten var.');
          return;
        }
        users.push({ name, email, pass });
        saveJSON(STORAGE_KEYS.USERS, users);
        AppState.session = { name, email, emailVerified: true };
        saveJSON(STORAGE_KEYS.SESSION, AppState.session);
        renderHeaderAuth();
        renderAuthPage();
        showToast('Hesap oluşturuldu ve giriş yapıldı.', 'success');
        navigateTo('home');
      }
    } catch (err) {
      showAuthError(FirebaseBridge.mapAuthError(err));
    } finally {
      if (btn) btn.disabled = false;
    }
  });

  document.getElementById('login-form').addEventListener('submit', async e => {
    e.preventDefault();
    const email = document.getElementById('login-email').value.trim().toLowerCase();
    const pass = document.getElementById('login-pass').value;
    const btn = document.getElementById('login-submit-btn');
    if (btn) btn.disabled = true;
    try {
      if (FirebaseBridge.ready) {
        const u = await FirebaseBridge.signInWithEmail(email, pass);
        showToast('Hoş geldiniz, ' + (u.displayName || email) + '.', 'success');
        navigateTo('home');
      } else {
        const users = loadJSON(STORAGE_KEYS.USERS, []);
        const found = users.find(u => u.email === email && u.pass === pass);
        if (!found) {
          showAuthError('E-posta veya şifre hatalı.');
          return;
        }
        AppState.session = { name: found.name, email: found.email, emailVerified: true };
        saveJSON(STORAGE_KEYS.SESSION, AppState.session);
        renderHeaderAuth();
        renderAuthPage();
        showToast('Hoş geldiniz, ' + found.name + '.', 'success');
        navigateTo('home');
      }
    } catch (err) {
      showAuthError(FirebaseBridge.mapAuthError(err));
    } finally {
      if (btn) btn.disabled = false;
    }
  });

  document.getElementById('btn-resend-verify')?.addEventListener('click', async () => {
    try {
      await FirebaseBridge.resendVerification();
      showToast('Doğrulama e-postası yeniden gönderildi.', 'success');
    } catch (err) {
      showToast(FirebaseBridge.mapAuthError(err), 'error');
    }
  });

  document.getElementById('btn-check-verify')?.addEventListener('click', async () => {
    try {
      const ok = await FirebaseBridge.refreshVerification();
      showToast(ok ? 'E-posta doğrulandı! Bulut senkronizasyonu aktif.' : 'E-posta henüz doğrulanmamış görünüyor.', ok ? 'success' : 'info');
    } catch (err) {
      showToast(FirebaseBridge.mapAuthError(err), 'error');
    }
  });

  document.getElementById('profile-logout-btn').addEventListener('click', logoutUser);

  // Hash ve pencere olayları
  let _hmResizeTimer = null;
  window.addEventListener('resize', () => {
    if (AppState.route === 'home') {
      clearTimeout(_hmResizeTimer);
      _hmResizeTimer = setTimeout(() => renderHomeHeatmap(), 120);
    }
  });
  window.addEventListener('hashchange', handleRouteChange);
  window.addEventListener('beforeunload', () => ChartTerminal.teardownStreams());

  // Topluluk İşlem Fikri Yayınlama Modalı ve Formu
  const openPublishIdea = () => {
    const symInp = document.getElementById('pub-idea-sym');
    const authInp = document.getElementById('pub-idea-author');
    const titleInp = document.getElementById('pub-idea-title-inp');
    if (symInp) symInp.value = AppState.term.symbol || 'BTCUSDT';
    if (authInp && !authInp.value) authInp.value = AppState.session?.name || '';
    openModal('publish-idea-modal');
    setTimeout(() => titleInp?.focus(), 40);
  };
  document.getElementById('btn-open-publish-idea')?.addEventListener('click', openPublishIdea);
  document.getElementById('dock-publish-idea-btn')?.addEventListener('click', openPublishIdea);
  document.getElementById('publish-idea-form')?.addEventListener('submit', async e => {
    e.preventDefault();
    const submitBtn = document.getElementById('pub-idea-submit-btn');
    const symbol = document.getElementById('pub-idea-sym')?.value || 'BTCUSDT';
    const bias = document.getElementById('pub-idea-bias')?.value || 'bull';
    const author = document.getElementById('pub-idea-author')?.value || '';
    const title = document.getElementById('pub-idea-title-inp')?.value || '';
    const body = document.getElementById('pub-idea-body')?.value || '';
    try {
      if (submitBtn) submitBtn.disabled = true;
      await DataLayer.publishCommunityIdea({ symbol, bias, author, title, body });
      closeModal('publish-idea-modal');
      e.target.reset();
      AppState.ideasTab = 'community';
      renderHomeIdeas();
      ChartTerminal.renderDockNews();
      showToast(`${String(symbol).toUpperCase()} için topluluk fikri yayınlandı.`, 'success');
    } catch (err) {
      showToast(err?.message || 'Fikir yayınlanamadı.', 'error');
    } finally {
      if (submitBtn) submitBtn.disabled = false;
    }
  });
}

function initPWA() {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  }

  const offlineBanner = document.getElementById('offline-banner');
  const syncOnlineState = () => {
    if (!offlineBanner) return;
    offlineBanner.style.display = navigator.onLine ? 'none' : 'block';
  };
  window.addEventListener('online', syncOnlineState);
  window.addEventListener('offline', syncOnlineState);
  syncOnlineState();

  const deskBtn = document.getElementById('pwa-install-btn');
  const mobBtn = document.getElementById('pwa-install-mobile-btn');
  const isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  if (isStandalone) return;

  const ua = window.navigator.userAgent.toLowerCase();
  const isIOS = /iphone|ipad|ipod/.test(ua);
  let deferredPrompt = null;

  const showInstallButtons = show => {
    if (deskBtn) deskBtn.style.display = show ? 'inline-flex' : 'none';
    if (mobBtn) mobBtn.style.display = show ? 'block' : 'none';
  };

  if (isIOS) showInstallButtons(true);

  window.addEventListener('beforeinstallprompt', e => {
    e.preventDefault();
    deferredPrompt = e;
    showInstallButtons(true);
  });

  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    showInstallButtons(false);
    showToast('ApexChart cihazınıza uygulama olarak yüklendi.', 'success');
  });

  const handleInstallClick = async () => {
    if (deferredPrompt) {
      deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice.catch(() => ({ outcome: 'dismissed' }));
      if (choice.outcome === 'accepted') {
        deferredPrompt = null;
        showInstallButtons(false);
      }
      return;
    }
    if (isIOS) {
      openModal('pwa-ios-modal');
    }
  };
  deskBtn?.addEventListener('click', handleInstallClick);
  mobBtn?.addEventListener('click', () => {
    document.getElementById('mobile-drawer')?.classList.remove('open');
    handleInstallClick();
  });
}

async function bootstrap() {
  document.body.classList.toggle('trading-hidden', !FEATURE_FLAGS.SHOW_TRADING);
  applyExternalJournalConfig();
  AccountManager.init();
  applyTheme(AppState.theme, false);
  ChartTerminal.applyVisualPrefs();
  initPWA();
  if (!FEATURE_FLAGS.SHOW_TRADING) {
    document.querySelectorAll('[data-drw-tab]').forEach(t => t.classList.toggle('active', t.getAttribute('data-drw-tab') === 'backtest'));
    ['trade', 'journal', 'stats', 'alerts', 'backtest', 'levels', 'notes'].forEach(k => {
      const pane = document.getElementById('drw-pane-' + k);
      if (pane) pane.style.display = k === 'backtest' ? 'block' : 'none';
    });
  }
  renderHeaderAuth();
  bindAllEvents();
  PaperBroker.render();
  AlertsEngine.render();
  NotifCenter.render();
  ChartTerminal.renderReplayBookmarksCount();
  renderAuthResearchHub();
  const shared = parseChartShareParams(window.location.search);
  if (shared) {
    if (shared.symbol && DataLayer.findAsset(shared.symbol)) AppState.term.symbol = shared.symbol;
    if (shared.interval) AppState.term.interval = shared.interval;
    if (shared.layout) AppState.term.layout = shared.layout;
    if (!window.location.hash || window.location.hash === '#home') {
      window.location.hash = '#chart';
    }
  }
  handleRouteChange();
  if (shared?.layout && shared.layout !== '1') {
    setTimeout(() => ChartTerminal.setLayout?.(shared.layout), 150);
  }
  FirebaseBridge.init();

  DataLayer.fetchCommunityIdeas().then(hasIdeas => {
    if (hasIdeas) {
      if (AppState.route === 'home') renderHomeIdeas();
      ChartTerminal.renderDockNews();
    }
  });

  const ok = await DataLayer.fetchBinanceTickers();
  if (ok) {
    if (AppState.route === 'home') {
      updateHomeHeroAndTapeInPlace();
      updateHomeShowcasePricesInPlace();
      renderHomeWatchlistStrip();
      renderHomePulseBar();
      renderHomeSummary();
      renderTVMarketSummary();
      renderHomeMovers();
      renderHomeHeatmap();
    }
    if (AppState.route === 'markets') renderMarketsTable();
    if (AppState.route === 'exchanges') renderExchangesPage();
    if (AppState.route === 'chart') {
      ChartTerminal.renderWatchlist();
      ChartTerminal.refreshHeaderStats(DataLayer.findAsset(AppState.term.symbol));
    }
  }

  AlertsEngine.syncServerAlerts();
  Promise.all([
    DataLayer.fetchMultiAssetLiveQuotes(),
    DataLayer.fetchLiveMarketNews()
  ]).then(([hasQuotes, hasNews]) => {
    if (hasQuotes) {
      if (AppState.route === 'home') renderHomePage();
      else if (AppState.route === 'markets') renderMarketsTable();
      else if (AppState.route === 'chart') ChartTerminal.renderWatchlist();
    } else if (hasNews && AppState.route === 'home') {
      renderHomePage();
    }
  });

  DataLayer.startSseTickerStream(() => {
    if (AppState.term.replay.active) return;
    if (AppState.route === 'home') {
      updateHomeHeroAndTapeInPlace();
      updateHomeShowcasePricesInPlace();
    } else if (AppState.route === 'exchanges') {
      renderExchangesCorrelationMatrix();
    } else if (AppState.route === 'chart') {
      ChartTerminal.renderWatchlist();
      ChartTerminal.refreshHeaderStats(DataLayer.findAsset(AppState.term.symbol));
    }
  }, alertEvt => {
    if (!alertEvt || !alertEvt.symbol) return;
    const match = AlertsEngine.alerts.find(a => a.id === alertEvt.id);
    if (match && !match.triggered) {
      match.triggered = true;
      AlertsEngine.save();
      AlertsEngine.render();
    }
    const asset = DataLayer.findAsset(alertEvt.symbol);
    const pxStr = formatPrice(alertEvt.triggeredPrice || 0, asset.decimals);
    AudioEngine.playChime('alert');
    NotifCenter.push(`${alertEvt.symbol} Sunucu Alarmı`, `${alertEvt.condition} · Gerçekleşen: ${pxStr}`, 'alert', alertEvt.symbol);
    AlertsEngine.sendBrowserPush(`${alertEvt.symbol} Sunucu Alarmı`, `${alertEvt.condition} · Fiyat: ${pxStr}`);
    showToast(`SUNUCU ALARMI: ${alertEvt.symbol} (${pxStr})`, 'success');
  });
}

// Register cross-module UI actions
Object.assign(AppActions, {
  ChartTerminal,
  FirebaseBridge,
  AccountManager,
  PaperBroker,
  AlertsEngine,
  applyTheme,
  renderHeaderAuth,
  renderAuthPage,
  renderAuthResearchHub,
  renderHomePage,
  renderHomeWatchlistStrip,
  renderMarketsTable,
  renderExchangesPage,
  navigateTo,
  openSymbolInChart,
  openSymbolModal,
  openModal,
  closeModal,
  openInfoModal,
  handleMegaAction
});

bootstrap();
