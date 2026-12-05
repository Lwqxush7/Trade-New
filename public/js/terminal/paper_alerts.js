import { calcRSI, calcEMA } from '../indicator_math.js';
import { evaluateDrawingAlert } from '../pro_engines.js';
import { computeKellyAndExpectancy, computeSessionBreakdown, computeTagAttribution } from '../backtest_engine.js';
import {
  STORAGE_KEYS, FEATURE_FLAGS, DEFAULT_PREFS, loadJSON, saveJSON, formatPrice, formatPct,
  showToast, escapeHtml, downloadCSV, getCurrencySign
} from '../core/config.js';
import { AppState, AppActions, AudioEngine, NotifCenter, savePrefs } from '../core/state.js';
import { DataLayer } from '../core/data_layer.js';
import { FirebaseBridge, AccountManager } from '../core/firebase_bridge.js';

const PaperBroker = {
  state: loadJSON(STORAGE_KEYS.PAPER, {
    balance: 10000,
    initialBalance: 10000,
    positions: [],
    orders: [],
    history: [],
    peakEquity: 10000,
    maxDrawdown: 0
  }),

  save() {
    saveJSON(STORAGE_KEYS.PAPER, this.state);
    AccountManager.syncActiveFromBroker(true);
  },

  getMarkPrice(symbol) {
    if (symbol === AppState.term.symbol && AppState.term.bars.length) {
      return AppState.term.bars[AppState.term.bars.length - 1].close;
    }
    const a = DataLayer.findAsset(symbol);
    return a ? a.price : 0;
  },

  getDailyDdMetrics() {
    const today = new Date().toISOString().slice(0, 10);
    const accId = AppState.activeAccountId || 'acc_demo_default';
    const bal = Number(this.state.balance) || Number(this.state.initialBalance) || 10000;
    const tr = AppState.prefs.dailyTrack;
    if (!tr || tr.date !== today || tr.accountId !== accId) {
      AppState.prefs.dailyTrack = { date: today, accountId: accId, startBalance: bal };
      savePrefs();
    }
    const startBal = Math.max(100, Number(AppState.prefs.dailyTrack.startBalance) || bal);
    let unrealized = 0;
    (this.state.positions || []).forEach(pos => {
      const mark = this.getMarkPrice(pos.symbol);
      unrealized += (pos.side === 'long' ? (mark - pos.entry) : (pos.entry - mark)) * pos.qty;
    });
    const equity = bal + unrealized;
    const dayPnl = equity - startBal;
    const ddPct = dayPnl < 0 ? (Math.abs(dayPnl) / startBal) * 100 : 0;
    const limitPct = Math.max(1, Math.min(50, Number(AppState.prefs.propDailyDdPct) || 5));
    const fillPct = Math.min(100, (ddPct / limitPct) * 100);
    const isLocked = Boolean(AppState.prefs.propDdLock !== false && ddPct >= limitPct);
    return { dayPnl, ddPct, limitPct, fillPct, isLocked, startBal, equity };
  },

  renderPropDdStrips() {
    const m = this.getDailyDdMetrics();
    const barCol = m.fillPct >= 90 ? 'var(--down)' : m.fillPct >= 60 ? 'var(--amber)' : 'var(--up)';
    const pnlTxt = `${m.dayPnl >= 0 ? '+' : ''}${m.dayPnl.toFixed(2)} $`;
    const html = `
      <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
        <span style="font-weight:700;">Prop Günlük DD:</span>
        <span class="mono" style="font-weight:700;color:${m.isLocked ? 'var(--down)' : 'var(--text-primary)'};">%${m.ddPct.toFixed(2)} / %${m.limitPct.toFixed(1)}</span>
        <span class="mono ${m.dayPnl >= 0 ? 'positive' : 'negative'}" style="font-size:11px;">(${pnlTxt})</span>
      </div>
      <div style="display:flex;align-items:center;gap:8px;">
        <div class="tv2-dd-track"><div class="tv2-dd-fill" style="width:${m.fillPct.toFixed(0)}%;background:${barCol};"></div></div>
        <span class="mono" style="font-size:10.5px;font-weight:700;color:${m.isLocked ? 'var(--down)' : 'var(--up)'};">${m.isLocked ? '🔒 KİLİTLİ' : '✓ Aktif'}</span>
      </div>
    `;
    ['tv2-prop-dd-trade', 'tv2-prop-dd-stats'].forEach(id => {
      const el = document.getElementById(id);
      if (!el) return;
      el.classList.toggle('locked', m.isLocked);
      el.innerHTML = html;
    });
  },

  placeOrder(side) {
    if (this.getDailyDdMetrics().isLocked) {
      showToast('Prop Günlük Drawdown limiti aşıldı! Yeni emir girişi kilitli.', 'error');
      return;
    }
    const sym = AppState.term.symbol;
    const asset = DataLayer.findAsset(sym);
    const type = document.getElementById('order-type-sel').value;
    const rawEntry = parseFloat(document.getElementById('ord-entry').value);
    const riskPct = Math.max(0.1, Math.min(25, parseFloat(document.getElementById('ord-risk-pct').value) || 1));
    const slVal = parseFloat(document.getElementById('ord-sl').value);
    const tpVal = parseFloat(document.getElementById('ord-tp').value);
    const tp2Val = parseFloat(document.getElementById('ord-tp2')?.value);
    const tp1PctVal = parseFloat(document.getElementById('ord-tp1-pct')?.value);
    const trailVal = parseFloat(document.getElementById('ord-trail-pct')?.value);
    const setupTag = document.getElementById('ord-setup-tag')?.value || 'Trend';
    const psychTag = document.getElementById('ord-psych-tag')?.value || 'Planlı';
    const sl = !isNaN(slVal) && slVal > 0 ? slVal : null;
    const tp = !isNaN(tpVal) && tpVal > 0 ? tpVal : null;
    const tp2 = !isNaN(tp2Val) && tp2Val > 0 ? tp2Val : null;
    const tp1Pct = !isNaN(tp1PctVal) ? Math.max(10, Math.min(90, tp1PctVal)) : 50;
    const trailPct = !isNaN(trailVal) && trailVal > 0 ? Math.min(20, trailVal) : 0;

    const curPrice = this.getMarkPrice(sym);
    if (!curPrice) {
      showToast('Fiyat verisi henüz hazır değil.', 'error');
      return;
    }

    const entry = type === 'limit' && !isNaN(rawEntry) && rawEntry > 0 ? rawEntry : curPrice;
    if (side === 'long') {
      if (sl && sl >= entry) { showToast('Long işlemde Stop Loss giriş fiyatının altında olmalıdır.', 'error'); return; }
      if (tp && tp <= entry) { showToast('Long işlemde Take Profit giriş fiyatının üstünde olmalıdır.', 'error'); return; }
      if (tp2 && tp2 <= entry) { showToast('Long işlemde TP2 giriş fiyatının üstünde olmalıdır.', 'error'); return; }
    } else {
      if (sl && sl <= entry) { showToast('Short işlemde Stop Loss giriş fiyatının üstünde olmalıdır.', 'error'); return; }
      if (tp && tp >= entry) { showToast('Short işlemde Take Profit giriş fiyatının altında olmalıdır.', 'error'); return; }
      if (tp2 && tp2 >= entry) { showToast('Short işlemde TP2 giriş fiyatının altında olmalıdır.', 'error'); return; }
    }

    const riskUsd = this.state.balance * (riskPct / 100);
    let qty = sl ? riskUsd / Math.abs(entry - sl) : (this.state.balance * (riskPct / 100) * 10) / entry;
    qty = Number(qty.toFixed(qty > 50 ? 2 : 4));
    if (qty <= 0) qty = 0.01;

    const id = 'ord-' + Date.now() + '-' + Math.floor(Math.random() * 1000);
    if (type === 'limit') {
      this.state.orders.push({ id, symbol: sym, side, orderType: 'limit', qty, entry, sl, tp, tp2, tp1Pct, trailPct, setupTag, psychTag, time: Date.now() });
      this.save();
      this.render();
      AppActions.ChartTerminal.syncOverlayPriceLines();
      showToast(`${sym} ${side.toUpperCase()} limit emri (${formatPrice(entry, asset.decimals)}) eklendi.`, 'success');
    } else {
      this.state.positions.push({ id, symbol: sym, side, qty, entry, sl, tp, tp2, tp1Pct, tp1Hit: false, mfePct: 0, maePct: 0, trailPct, trailPeak: trailPct > 0 ? entry : null, setupTag, psychTag, openTime: Date.now() });
      this.save();
      this.render();
      AppActions.ChartTerminal.syncOverlayPriceLines();
      showToast(`${sym} ${side.toUpperCase()} pozisyonu (${qty} adet) açıldı.`, 'success');
    }
  },

  getQuickQuote(symbol) {
    const asset = DataLayer.findAsset(symbol);
    const mark = this.getMarkPrice(symbol) || (asset ? asset.price : 0);
    const ob = AppState.term.orderBook;
    let bid = mark;
    let ask = mark;
    if (symbol === AppState.term.symbol && ob && ob.bids && ob.bids.length && ob.asks && ob.asks.length) {
      bid = ob.bids[0].price;
      ask = ob.asks[0].price;
    } else if (mark > 0) {
      const half = Math.max(Math.pow(10, -(asset ? asset.decimals : 2)), mark * 0.00025);
      bid = mark - half;
      ask = mark + half;
    }
    return { bid, ask, spread: Math.max(0, ask - bid), decimals: asset ? asset.decimals : 2 };
  },

  executeQuickOrder(side) {
    if (this.getDailyDdMetrics().isLocked) {
      showToast('Prop Günlük Drawdown limiti aşıldı! Yeni emir girişi kilitli.', 'error');
      return;
    }
    const sym = AppState.term.symbol;
    const quote = this.getQuickQuote(sym);
    const entry = side === 'long' ? quote.ask : quote.bid;
    if (!entry) {
      showToast('Fiyat verisi henüz hazır değil.', 'error');
      return;
    }
    const selVal = document.getElementById('qt-qty-select')?.value || 'risk1';
    let qty;
    if (selVal === 'risk1') {
      qty = (this.state.balance * 0.01 * 10) / entry;
      qty = Number(qty.toFixed(qty > 50 ? 2 : 4));
    } else {
      qty = parseFloat(selVal) || 0.1;
    }
    if (qty <= 0) qty = 0.01;

    const id = 'ord-' + Date.now() + '-' + Math.floor(Math.random() * 1000);
    this.state.positions.push({ id, symbol: sym, side, qty, entry, sl: null, tp: null, tp2: null, tp1Pct: 50, tp1Hit: false, mfePct: 0, maePct: 0, trailPct: 0, setupTag: 'Scalp', psychTag: 'Planlı', openTime: Date.now() });
    this.save();
    this.render();
    AppActions.ChartTerminal.syncOverlayPriceLines();
    showToast(`Hızlı ${side === 'long' ? 'AL' : 'SAT'}: ${sym} (${qty} @ ${formatPrice(entry, quote.decimals)})`, 'success');
  },

  renderOrderTemplatesBar() {
    const box = document.getElementById('rt-tpl-chips');
    if (!box) return;
    const list = AppState.prefs.orderTemplates || DEFAULT_PREFS.orderTemplates;
    box.innerHTML = list.map(t => `
      <span class="tv3-tpl-chip" data-tpl-apply="${t.id}" title="Şablonu bilete uygula">
        <span>${escapeHtml(t.name)}</span>
        ${list.length > 1 ? `<button type="button" class="tv3-tpl-del" data-tpl-del="${t.id}" title="Sil">✕</button>` : ''}
      </span>
    `).join('');
    box.querySelectorAll('[data-tpl-apply]').forEach(el => {
      el.addEventListener('click', e => {
        if (e.target.closest('[data-tpl-del]')) return;
        this.applyOrderTemplate(el.getAttribute('data-tpl-apply'));
      });
    });
    box.querySelectorAll('[data-tpl-del]').forEach(btn => {
      btn.addEventListener('click', e => {
        e.stopPropagation();
        this.deleteOrderTemplate(btn.getAttribute('data-tpl-del'));
      });
    });
  },

  applyOrderTemplate(id) {
    const tpl = (AppState.prefs.orderTemplates || []).find(t => t.id === id);
    if (!tpl) return;
    const sym = AppState.term.symbol;
    const rt = AppState.term.rightTicket;
    const quote = this.getQuickQuote(sym);
    const priceInp = document.getElementById('rt-price');
    const rawPx = parseFloat(priceInp?.value);
    const basePx = (rt.type !== 'market' && !isNaN(rawPx) && rawPx > 0)
      ? rawPx
      : (rt.side === 'sell' ? quote.bid : quote.ask);
    const dec = quote.decimals;

    const modeEl = document.getElementById('rt-qty-mode');
    const qtyEl = document.getElementById('rt-qty');
    if (modeEl) modeEl.value = tpl.qtyMode || 'risk';
    if (qtyEl) qtyEl.value = tpl.qty || 1;
    if (basePx > 0) {
      const slDist = basePx * ((Number(tpl.slPct) || 1.2) / 100);
      const tpDist = basePx * ((Number(tpl.tpPct) || 2.4) / 100);
      const sl = rt.side === 'buy' ? basePx - slDist : basePx + slDist;
      const tp = rt.side === 'buy' ? basePx + tpDist : Math.max(0.0001, basePx - tpDist);
      document.getElementById('rt-sl').value = Number(sl.toFixed(dec));
      document.getElementById('rt-tp').value = Number(tp.toFixed(dec));
      const tp2El = document.getElementById('rt-tp2');
      if (tp2El) {
        if (tpl.tp2Pct) {
          const tp2Dist = basePx * (Number(tpl.tp2Pct) / 100);
          const tp2 = rt.side === 'buy' ? basePx + tp2Dist : Math.max(0.0001, basePx - tp2Dist);
          tp2El.value = Number(tp2.toFixed(dec));
        } else {
          tp2El.value = '';
        }
      }
    }
    const tp1PctEl = document.getElementById('rt-tp1-pct');
    if (tp1PctEl) tp1PctEl.value = String(tpl.tp1Pct || 50);
    const stEl = document.getElementById('rt-setup-tag');
    if (stEl && tpl.setupTag) stEl.value = tpl.setupTag;
    const psEl = document.getElementById('rt-psych-tag');
    if (psEl && tpl.psychTag) psEl.value = tpl.psychTag;
    this.updateRightTicketUI();
    showToast(`Emir şablonu uygulandı: ${tpl.name}`, 'info');
  },

  saveCurrentOrderTemplate() {
    const m = this.computeRightTicketMetrics();
    const slPct = (m.sl && m.entry) ? Number((Math.abs(m.entry - m.sl) / m.entry * 100).toFixed(2)) : 1.2;
    const tpPct = (m.tp && m.entry) ? Number((Math.abs(m.tp - m.entry) / m.entry * 100).toFixed(2)) : Number((slPct * 2).toFixed(2));
    const tp2Pct = (m.tp2 && m.entry) ? Number((Math.abs(m.tp2 - m.entry) / m.entry * 100).toFixed(2)) : null;
    const qtyMode = document.getElementById('rt-qty-mode')?.value || 'risk';
    const qty = parseFloat(document.getElementById('rt-qty')?.value) || 1;
    const setupTag = document.getElementById('rt-setup-tag')?.value || 'Trend';
    const psychTag = document.getElementById('rt-psych-tag')?.value || 'Planlı';
    const rr = slPct > 0 ? (tpPct / slPct).toFixed(1) : '2.0';
    const name = `${setupTag} %${qty} · 1:${rr}`;
    const list = AppState.prefs.orderTemplates || [...DEFAULT_PREFS.orderTemplates];
    list.push({
      id: 'tpl-' + Date.now(),
      name,
      qtyMode,
      qty,
      slPct,
      tpPct,
      tp2Pct,
      tp1Pct: m.tp1Pct || 50,
      setupTag,
      psychTag
    });
    AppState.prefs.orderTemplates = list.slice(-8);
    savePrefs();
    this.renderOrderTemplatesBar();
    showToast(`Yeni emir şablonu kaydedildi: ${name}`, 'success');
  },

  deleteOrderTemplate(id) {
    const list = AppState.prefs.orderTemplates || [];
    if (list.length <= 1) return;
    AppState.prefs.orderTemplates = list.filter(t => t.id !== id);
    savePrefs();
    this.renderOrderTemplatesBar();
  },

  computeRightTicketMetrics() {
    const sym = AppState.term.symbol;
    const rt = AppState.term.rightTicket;
    const side = rt.side === 'sell' ? 'short' : 'long';
    const quote = this.getQuickQuote(sym);
    const curPx = side === 'long' ? quote.ask : quote.bid;
    const priceEl = document.getElementById('rt-price');
    const qtyEl = document.getElementById('rt-qty');
    const modeEl = document.getElementById('rt-qty-mode');
    const slEl = document.getElementById('rt-sl');
    const tpEl = document.getElementById('rt-tp');
    const tp2El = document.getElementById('rt-tp2');
    const tp1PctEl = document.getElementById('rt-tp1-pct');

    const rawPx = parseFloat(priceEl?.value);
    const entry = (rt.type !== 'market' && !isNaN(rawPx) && rawPx > 0) ? rawPx : curPx;
    const rawQty = Math.max(0.0001, parseFloat(qtyEl?.value) || 1);
    const mode = modeEl?.value || 'risk';
    const slVal = parseFloat(slEl?.value);
    const tpVal = parseFloat(tpEl?.value);
    const tp2Val = parseFloat(tp2El?.value);
    const sl = !isNaN(slVal) && slVal > 0 ? slVal : null;
    const tp = !isNaN(tpVal) && tpVal > 0 ? tpVal : null;
    const tp2 = !isNaN(tp2Val) && tp2Val > 0 ? tp2Val : null;
    const tp1Pct = Math.max(10, Math.min(90, parseFloat(tp1PctEl?.value) || 50));

    let units = rawQty;
    if (mode === 'risk') {
      const riskPct = Math.max(0.1, Math.min(25, rawQty));
      const riskUsd = this.state.balance * (riskPct / 100);
      units = (sl && Math.abs(entry - sl) > 0)
        ? (riskUsd / Math.abs(entry - sl))
        : ((riskUsd * 10) / (entry || 1));
    }
    units = Number(Math.max(0.0001, units).toFixed(units > 50 ? 2 : 4));
    const notional = units * (entry || 0);
    let rrText = '—';
    if (sl && tp && Math.abs(entry - sl) > 0) {
      const rr = Math.abs(tp - entry) / Math.abs(entry - sl);
      rrText = '1 : ' + rr.toFixed(2);
      if (tp2) {
        const rr2 = Math.abs(tp2 - entry) / Math.abs(entry - sl);
        rrText += ` / 1:${rr2.toFixed(1)}`;
      }
    }
    return { sym, side, type: rt.type, entry, units, notional, sl, tp, tp2, tp1Pct, rrText, decimals: quote.decimals };
  },

  updateRightTicketUI() {
    const symTitle = document.getElementById('rt-sym-title');
    if (!symTitle) return;
    this.renderOrderTemplatesBar();
    const sym = AppState.term.symbol;
    const rt = AppState.term.rightTicket;
    const quote = this.getQuickQuote(sym);
    symTitle.textContent = sym;

    const balTag = document.getElementById('rt-balance-tag');
    if (balTag) balTag.textContent = formatPrice(this.state.balance, 2) + ' $';

    const sellPx = document.getElementById('rt-sell-px');
    const buyPx = document.getElementById('rt-buy-px');
    if (sellPx) sellPx.textContent = formatPrice(quote.bid, quote.decimals);
    if (buyPx) buyPx.textContent = formatPrice(quote.ask, quote.decimals);

    const sellBtn = document.getElementById('rt-side-sell');
    const buyBtn = document.getElementById('rt-side-buy');
    if (sellBtn && buyBtn) {
      sellBtn.classList.toggle('active-sell', rt.side === 'sell');
      buyBtn.classList.toggle('active-buy', rt.side === 'buy');
    }

    document.querySelectorAll('#rt-type-tabs [data-rt-type]').forEach(btn => {
      btn.classList.toggle('active', btn.getAttribute('data-rt-type') === rt.type);
    });

    const priceInp = document.getElementById('rt-price');
    if (priceInp) {
      priceInp.disabled = rt.type === 'market';
      priceInp.placeholder = rt.type === 'market' ? 'Piyasa Fiyatı' : formatPrice(quote.bid, quote.decimals);
    }

    const m = this.computeRightTicketMetrics();
    const uEl = document.getElementById('rt-calc-units');
    const nEl = document.getElementById('rt-calc-notional');
    const rEl = document.getElementById('rt-calc-rr');
    if (uEl) uEl.textContent = m.units + ' adet';
    if (nEl) nEl.textContent = formatPrice(m.notional, 2) + ' $';
    if (rEl) rEl.textContent = m.rrText;

    const subBtn = document.getElementById('rt-submit-btn');
    if (subBtn) {
      const actLabel = rt.type === 'market' ? 'EMRİ GÖNDER' : rt.type === 'limit' ? 'LİMİT EMRİ KUR' : 'STOP EMRİ KUR';
      if (rt.side === 'sell') {
        subBtn.style.background = 'var(--down)';
        subBtn.style.borderColor = 'var(--down)';
        subBtn.textContent = `SAT / SHORT ${actLabel}`;
      } else {
        subBtn.style.background = 'var(--up)';
        subBtn.style.borderColor = 'var(--up)';
        subBtn.textContent = `AL / LONG ${actLabel}`;
      }
    }
  },

  applyAutoSLTP() {
    const sym = AppState.term.symbol;
    const rt = AppState.term.rightTicket;
    const quote = this.getQuickQuote(sym);
    const priceInp = document.getElementById('rt-price');
    const rawPx = parseFloat(priceInp?.value);
    const basePx = (rt.type !== 'market' && !isNaN(rawPx) && rawPx > 0)
      ? rawPx
      : (rt.side === 'sell' ? quote.bid : quote.ask);
    if (!basePx) return;
    const riskDist = basePx * 0.012;
    const sl = rt.side === 'buy' ? basePx - riskDist : basePx + riskDist;
    const tp = rt.side === 'buy' ? basePx + riskDist * 2 : Math.max(0.0001, basePx - riskDist * 2);
    const tp2 = rt.side === 'buy' ? basePx + riskDist * 3.5 : Math.max(0.0001, basePx - riskDist * 3.5);
    document.getElementById('rt-sl').value = Number(sl.toFixed(quote.decimals));
    document.getElementById('rt-tp').value = Number(tp.toFixed(quote.decimals));
    const tp2El = document.getElementById('rt-tp2');
    if (tp2El) tp2El.value = Number(tp2.toFixed(quote.decimals));
    this.updateRightTicketUI();
  },

  submitRightTicket() {
    if (this.getDailyDdMetrics().isLocked) {
      showToast('Prop Günlük Drawdown limiti aşıldı! Yeni emir girişi kilitli.', 'error');
      return;
    }
    const m = this.computeRightTicketMetrics();
    if (!m.entry) {
      showToast('Fiyat verisi henüz hazır değil.', 'error');
      return;
    }
    if (m.side === 'long') {
      if (m.sl && m.sl >= m.entry) { showToast('Long işlemde Stop Loss giriş fiyatının altında olmalıdır.', 'error'); return; }
      if (m.tp && m.tp <= m.entry) { showToast('Long işlemde Take Profit giriş fiyatının üstünde olmalıdır.', 'error'); return; }
      if (m.tp2 && m.tp2 <= m.entry) { showToast('Long işlemde TP2 giriş fiyatının üstünde olmalıdır.', 'error'); return; }
    } else {
      if (m.sl && m.sl <= m.entry) { showToast('Short işlemde Stop Loss giriş fiyatının üstünde olmalıdır.', 'error'); return; }
      if (m.tp && m.tp >= m.entry) { showToast('Short işlemde Take Profit giriş fiyatının altında olmalıdır.', 'error'); return; }
      if (m.tp2 && m.tp2 >= m.entry) { showToast('Short işlemde TP2 giriş fiyatının altında olmalıdır.', 'error'); return; }
    }

    const trailVal = parseFloat(document.getElementById('rt-trail-pct')?.value);
    const trailPct = !isNaN(trailVal) && trailVal > 0 ? Math.min(20, trailVal) : 0;
    const setupTag = document.getElementById('rt-setup-tag')?.value || 'Trend';
    const psychTag = document.getElementById('rt-psych-tag')?.value || 'Planlı';
    const ocoOn = Boolean(document.getElementById('rt-oco-toggle')?.checked);
    const ocoPx = parseFloat(document.getElementById('rt-oco-price')?.value);

    const id = 'ord-' + Date.now() + '-' + Math.floor(Math.random() * 1000);
    if (m.type === 'limit' || m.type === 'stop') {
      const useOco = ocoOn && !isNaN(ocoPx) && ocoPx > 0 && Math.abs(ocoPx - m.entry) > 0;
      const id2 = useOco ? (id + '-oco') : null;
      const ocoGroupId = useOco ? ('oco-' + Date.now()) : null;
      this.state.orders.push({
        id,
        symbol: m.sym,
        side: m.side,
        orderType: m.type,
        qty: m.units,
        entry: m.entry,
        sl: m.sl,
        tp: m.tp,
        tp2: m.tp2,
        tp1Pct: m.tp1Pct,
        trailPct,
        setupTag,
        psychTag,
        linkedOcoId: id2,
        ocoGroupId,
        time: Date.now()
      });
      if (useOco) {
        this.state.orders.push({
          id: id2,
          symbol: m.sym,
          side: m.side,
          orderType: m.type === 'limit' ? 'stop' : 'limit',
          qty: m.units,
          entry: ocoPx,
          sl: m.sl,
          tp: m.tp,
          tp2: m.tp2,
          tp1Pct: m.tp1Pct,
          trailPct,
          setupTag,
          psychTag,
          linkedOcoId: id,
          ocoGroupId,
          time: Date.now()
        });
      }
      this.save();
      this.render();
      AppActions.ChartTerminal.syncOverlayPriceLines();
      showToast(useOco
        ? `${m.sym} çift bacaklı OCO emri (${formatPrice(m.entry, m.decimals)} & ${formatPrice(ocoPx, m.decimals)}) kuruldu.`
        : `${m.sym} ${m.side.toUpperCase()} ${m.type.toUpperCase()} emri (${formatPrice(m.entry, m.decimals)}) eklendi.`, 'success');
    } else {
      this.state.positions.push({
        id,
        symbol: m.sym,
        side: m.side,
        qty: m.units,
        entry: m.entry,
        sl: m.sl,
        tp: m.tp,
        tp2: m.tp2,
        tp1Pct: m.tp1Pct,
        tp1Hit: false,
        mfePct: 0,
        maePct: 0,
        trailPct,
        trailPeak: trailPct > 0 ? m.entry : null,
        setupTag,
        psychTag,
        openTime: Date.now()
      });
      this.save();
      this.render();
      AppActions.ChartTerminal.syncOverlayPriceLines();
      showToast(`${m.sym} ${m.side.toUpperCase()} pozisyonu (${m.units} adet) açıldı.`, 'success');
    }
  },

  movePositionToBreakeven(id) {
    const pos = this.state.positions.find(p => p.id === id);
    if (!pos) return;
    const asset = DataLayer.findAsset(pos.symbol);
    pos.sl = Number(pos.entry.toFixed(asset ? asset.decimals : 2));
    this.save();
    this.render();
    AppActions.ChartTerminal.syncOverlayPriceLines();
    showToast(`${pos.symbol} Stop Loss giriş fiyatına (Breakeven) çekildi.`, 'success');
  },

  togglePositionTrail(id) {
    const pos = this.state.positions.find(p => p.id === id);
    if (!pos) return;
    if (pos.trailPct && pos.trailPct > 0) {
      pos.trailPct = 0;
      pos.trailPeak = null;
      showToast(`${pos.symbol} Trailing Stop kapatıldı.`, 'info');
    } else {
      pos.trailPct = 1.5;
      pos.trailPeak = this.getMarkPrice(pos.symbol) || pos.entry;
      showToast(`${pos.symbol} Trailing Stop (%1.5) aktif edildi.`, 'success');
    }
    this.save();
    this.render();
    AppActions.ChartTerminal.syncOverlayPriceLines();
  },

  reversePosition(id) {
    if (this.getDailyDdMetrics().isLocked) {
      showToast('Prop Günlük Drawdown limiti aşıldı! Ters pozisyon açımı kilitli.', 'error');
      return;
    }
    const pos = this.state.positions.find(p => p.id === id);
    if (!pos) return;
    const px = this.getMarkPrice(pos.symbol) || pos.entry;
    const newSide = pos.side === 'long' ? 'short' : 'long';
    const qty = pos.qty;
    const setupTag = pos.setupTag || 'Reversal';
    const trailPct = pos.trailPct || 0;
    const slDist = pos.sl ? Math.abs(pos.entry - pos.sl) : 0;
    const tpDist = pos.tp ? Math.abs(pos.tp - pos.entry) : 0;
    const asset = DataLayer.findAsset(pos.symbol);
    const dec = asset ? asset.decimals : 2;
    const newSl = slDist > 0 ? Number((newSide === 'long' ? px - slDist : px + slDist).toFixed(dec)) : null;
    const newTp = tpDist > 0 ? Number(Math.max(0.0001, newSide === 'long' ? px + tpDist : px - tpDist).toFixed(dec)) : null;

    this.closePosition(id, px, 'Ters Pozisyon');
    this.state.positions.push({
      id: 'ord-' + Date.now() + '-' + Math.floor(Math.random() * 1000),
      symbol: pos.symbol,
      side: newSide,
      qty,
      entry: px,
      sl: newSl,
      tp: newTp,
      tp2: null,
      tp1Pct: 50,
      tp1Hit: false,
      mfePct: 0,
      maePct: 0,
      trailPct,
      trailPeak: trailPct > 0 ? px : null,
      setupTag,
      psychTag: pos.psychTag || 'Planlı',
      openTime: Date.now()
    });
    this.save();
    this.render();
    AppActions.ChartTerminal.syncOverlayPriceLines();
    showToast(`${pos.symbol} ${newSide.toUpperCase()} yönüne ters çevrildi.`, 'success');
  },

  flattenAll() {
    const posCount = this.state.positions.length;
    const ordCount = this.state.orders.length;
    if (!posCount && !ordCount) {
      showToast('Kapatılacak açık pozisyon veya bekleyen emir yok.', 'info');
      return;
    }
    [...this.state.positions].forEach(p => {
      this.closePosition(p.id, this.getMarkPrice(p.symbol), 'Tümünü Kapat');
    });
    this.state.orders = [];
    this.save();
    this.render();
    AppActions.ChartTerminal.syncOverlayPriceLines();
    showToast(`${posCount} pozisyon ve ${ordCount} bekleyen emir kapatıldı.`, 'info');
  },

  computeClosedR(pos, exitPx) {
    if (!pos || !pos.entry) return 0;
    const gain = pos.side === 'long' ? (exitPx - pos.entry) : (pos.entry - exitPx);
    const riskPerUnit = (pos.sl && Math.abs(pos.entry - pos.sl) > 0) ? Math.abs(pos.entry - pos.sl) : (pos.entry * 0.01);
    return Number((gain / riskPerUnit).toFixed(2));
  },

  closePartialPosition(id, ratio = 0.5, exitPrice = undefined, reason = '%50 Kısmi Kâr') {
    const pos = this.state.positions.find(p => p.id === id);
    if (!pos) return;
    const partQty = Number((pos.qty * Math.max(0.05, Math.min(0.95, ratio))).toFixed(pos.qty > 50 ? 2 : 4));
    if (partQty <= 0.0001 || partQty >= pos.qty - 0.0001) {
      this.closePosition(id, exitPrice, reason);
      return;
    }
    const px = exitPrice !== undefined ? exitPrice : this.getMarkPrice(pos.symbol);
    const pnl = (pos.side === 'long' ? (px - pos.entry) : (pos.entry - px)) * partQty;
    pos.qty = Number((pos.qty - partQty).toFixed(pos.qty > 50 ? 2 : 4));
    this.state.balance += pnl;
    this.state.history.unshift({
      id: pos.id + '-part-' + Date.now(),
      symbol: pos.symbol,
      side: pos.side,
      qty: partQty,
      entry: pos.entry,
      exit: px,
      pnl,
      rMultiple: this.computeClosedR(pos, px),
      mfePct: Number((pos.mfePct || 0).toFixed(2)),
      maePct: Number((pos.maePct || 0).toFixed(2)),
      note: '',
      setupTag: pos.setupTag || 'Trend',
      psychTag: pos.psychTag || 'Planlı',
      reason,
      closeTime: Date.now()
    });
    if (this.state.balance > this.state.peakEquity) this.state.peakEquity = this.state.balance;
    this.save();
    this.render();
    AppActions.ChartTerminal.syncOverlayPriceLines();
    showToast(`${pos.symbol} pozisyonunun %${Math.round(ratio * 100)}'i (${partQty} adet) kapatıldı.`, 'success');
  },

  closeHalfPosition(id) {
    this.closePartialPosition(id, 0.5, undefined, '%50 Kısmi Kâr');
  },

  closePosition(id, exitPrice, reason = 'Manuel') {
    const idx = this.state.positions.findIndex(p => p.id === id);
    if (idx === -1) return;
    const pos = this.state.positions[idx];
    const px = exitPrice !== undefined ? exitPrice : this.getMarkPrice(pos.symbol);
    const pnl = (pos.side === 'long' ? (px - pos.entry) : (pos.entry - px)) * pos.qty;
    this.state.balance += pnl;
    this.state.positions.splice(idx, 1);
    this.state.history.unshift({
      id: pos.id,
      symbol: pos.symbol,
      side: pos.side,
      qty: pos.qty,
      entry: pos.entry,
      exit: px,
      pnl,
      rMultiple: this.computeClosedR(pos, px),
      mfePct: Number((pos.mfePct || 0).toFixed(2)),
      maePct: Number((pos.maePct || 0).toFixed(2)),
      note: '',
      setupTag: pos.setupTag || 'Trend',
      psychTag: pos.psychTag || 'Planlı',
      reason,
      closeTime: Date.now()
    });
    if (this.state.balance > this.state.peakEquity) {
      this.state.peakEquity = this.state.balance;
    }
    const dd = this.state.peakEquity > 0 ? ((this.state.peakEquity - this.state.balance) / this.state.peakEquity) * 100 : 0;
    if (dd > this.state.maxDrawdown) this.state.maxDrawdown = dd;
    this.save();
    this.render();
    AppActions.ChartTerminal.syncOverlayPriceLines();
  },

  cancelOrder(id) {
    const ord = this.state.orders.find(o => o.id === id);
    if (ord && ord.linkedOcoId) {
      const sib = this.state.orders.find(o => o.id === ord.linkedOcoId);
      if (sib) sib.linkedOcoId = null;
    }
    this.state.orders = this.state.orders.filter(o => o.id !== id);
    this.save();
    this.render();
    AppActions.ChartTerminal.syncOverlayPriceLines();
  },

  onBar(symbol, bar) {
    let changed = false;
    const cancelledOcoIds = new Set();
    const remainingOrders = [];
    this.state.orders.forEach(o => {
      if (cancelledOcoIds.has(o.id)) return;
      const isStop = o.orderType === 'stop';
      const hit = o.symbol === symbol && (
        isStop
          ? (o.side === 'long' ? bar.high >= o.entry : bar.low <= o.entry)
          : (bar.low <= o.entry && bar.high >= o.entry)
      );
      if (hit) {
        this.state.positions.push({
          id: o.id,
          symbol: o.symbol,
          side: o.side,
          qty: o.qty,
          entry: o.entry,
          sl: o.sl,
          tp: o.tp,
          tp2: o.tp2 || null,
          tp1Pct: o.tp1Pct || 50,
          tp1Hit: false,
          mfePct: 0,
          maePct: 0,
          trailPct: o.trailPct || 0,
          trailPeak: (o.trailPct || 0) > 0 ? o.entry : null,
          setupTag: o.setupTag || 'Trend',
          psychTag: o.psychTag || 'Planlı',
          openTime: Date.now()
        });
        if (o.linkedOcoId) {
          cancelledOcoIds.add(o.linkedOcoId);
        }
        changed = true;
        AudioEngine.playChime('fill');
        showToast(`${isStop ? 'Stop' : 'Limit'} emri doldu: ${o.symbol} ${o.side.toUpperCase()}${o.linkedOcoId ? ' (OCO eşi iptal)' : ''}`, 'success');
      } else {
        remainingOrders.push(o);
      }
    });
    this.state.orders = remainingOrders.filter(o => !cancelledOcoIds.has(o.id));

    const asset = DataLayer.findAsset(symbol);
    const dec = asset ? asset.decimals : 2;
    const toClose = [];
    const tp1Scales = [];
    this.state.positions.forEach(pos => {
      if (pos.symbol !== symbol) return;
      if (pos.entry > 0) {
        const favPct = pos.side === 'long'
          ? ((bar.high - pos.entry) / pos.entry) * 100
          : ((pos.entry - bar.low) / pos.entry) * 100;
        const advPct = pos.side === 'long'
          ? ((bar.low - pos.entry) / pos.entry) * 100
          : ((pos.entry - bar.high) / pos.entry) * 100;
        if (favPct > (pos.mfePct || 0)) pos.mfePct = Number(favPct.toFixed(2));
        if (advPct < (pos.maePct || 0)) pos.maePct = Number(advPct.toFixed(2));
      }
      if (pos.trailPct && pos.trailPct > 0) {
        if (pos.side === 'long') {
          pos.trailPeak = Math.max(pos.trailPeak || pos.entry, bar.high);
          const nextSl = Number((pos.trailPeak * (1 - pos.trailPct / 100)).toFixed(dec));
          if (!pos.sl || nextSl > pos.sl) {
            pos.sl = nextSl;
            changed = true;
          }
        } else {
          pos.trailPeak = Math.min(pos.trailPeak || pos.entry, bar.low);
          const nextSl = Number((pos.trailPeak * (1 + pos.trailPct / 100)).toFixed(dec));
          if (!pos.sl || nextSl < pos.sl) {
            pos.sl = nextSl;
            changed = true;
          }
        }
      }
      if (pos.side === 'long') {
        if (pos.sl && bar.low <= pos.sl) {
          toClose.push({ id: pos.id, px: pos.sl, reason: pos.trailPct ? 'Trailing Stop' : 'Stop Loss' });
        } else if (pos.tp2 && !pos.tp1Hit && pos.tp && bar.high >= pos.tp) {
          tp1Scales.push({ pos, px: pos.tp });
        } else if (pos.tp2 && bar.high >= pos.tp2) {
          toClose.push({ id: pos.id, px: pos.tp2, reason: 'TP2 Kapanış' });
        } else if (!pos.tp2 && pos.tp && bar.high >= pos.tp) {
          toClose.push({ id: pos.id, px: pos.tp, reason: 'Take Profit' });
        }
      } else {
        if (pos.sl && bar.high >= pos.sl) {
          toClose.push({ id: pos.id, px: pos.sl, reason: pos.trailPct ? 'Trailing Stop' : 'Stop Loss' });
        } else if (pos.tp2 && !pos.tp1Hit && pos.tp && bar.low <= pos.tp) {
          tp1Scales.push({ pos, px: pos.tp });
        } else if (pos.tp2 && bar.low <= pos.tp2) {
          toClose.push({ id: pos.id, px: pos.tp2, reason: 'TP2 Kapanış' });
        } else if (!pos.tp2 && pos.tp && bar.low <= pos.tp) {
          toClose.push({ id: pos.id, px: pos.tp, reason: 'Take Profit' });
        }
      }
    });

    tp1Scales.forEach(({ pos, px }) => {
      const ratio = Math.max(0.1, Math.min(0.9, (Number(pos.tp1Pct) || 50) / 100));
      pos.tp1Hit = true;
      pos.sl = Number(pos.entry.toFixed(dec));
      this.closePartialPosition(pos.id, ratio, px, `TP1 Scale-Out (%${Math.round(ratio * 100)}) + BE`);
      AudioEngine.playChime('fill');
      changed = true;
    });

    toClose.forEach(c => {
      this.closePosition(c.id, c.px, c.reason);
      AudioEngine.playChime('fill');
      showToast(`${symbol} pozisyonu ${c.reason} ile kapandı.`, c.reason.includes('TP') || c.reason === 'Take Profit' ? 'success' : 'error');
    });

    if (changed) {
      this.save();
      AppActions.ChartTerminal.syncOverlayPriceLines();
    }
    if (AppState.route === 'chart') {
      this.render();
    }
  },

  resetAccount() {
    const active = AccountManager.getActive();
    const resetBal = active ? Number(active.initialBalance) || 10000 : 10000;
    const sign = getCurrencySign(active ? active.currency : 'USD');
    this.state = {
      balance: resetBal,
      initialBalance: resetBal,
      positions: [],
      orders: [],
      history: [],
      peakEquity: resetBal,
      maxDrawdown: 0
    };
    AppState.prefs.dailyTrack = { date: new Date().toISOString().slice(0, 10), accountId: AppState.activeAccountId, startBalance: resetBal };
    savePrefs();
    this.save();
    this.render();
    AppActions.ChartTerminal.syncOverlayPriceLines();
    showToast(`Paper Trading hesabı ${formatPrice(resetBal, 0)} ${sign} ile sıfırlandı.`, 'info');
  },

  updateJournalEntry(id, fields) {
    const h = (this.state.history || []).find(x => x.id === id);
    if (!h) return;
    if (fields.setupTag) h.setupTag = fields.setupTag;
    if (fields.psychTag) h.psychTag = fields.psychTag;
    if (fields.note !== undefined) h.note = String(fields.note).slice(0, 160);
    this.save();
    this.render();
    showToast(`${h.symbol} işlem günlüğü kaydı güncellendi.`, 'success');
  },

  render() {
    const symLbl = document.getElementById('order-sym-lbl');
    if (symLbl) symLbl.textContent = AppState.term.symbol;

    let unrealized = 0;
    const posRows = this.state.positions.map(pos => {
      const asset = DataLayer.findAsset(pos.symbol);
      const mark = this.getMarkPrice(pos.symbol);
      const pnl = (pos.side === 'long' ? (mark - pos.entry) : (pos.entry - mark)) * pos.qty;
      unrealized += pnl;
      const pnlCls = pnl >= 0 ? 'positive' : 'negative';
      const slTxt = pos.sl ? formatPrice(pos.sl, asset.decimals) : '—';
      const tpTxt = pos.tp ? formatPrice(pos.tp, asset.decimals) : '—';
      const tp2Txt = pos.tp2 ? ` / ${formatPrice(pos.tp2, asset.decimals)}` : '';
      const trailActive = Boolean(pos.trailPct && pos.trailPct > 0);
      return `
        <tr>
          <td class="mono" style="font-weight:700;">${pos.symbol} ${pos.setupTag ? `<span class="tv2-badge-setup">${escapeHtml(pos.setupTag)}</span>` : ''}</td>
          <td class="mono ${pos.side === 'long' ? 'positive' : 'negative'}" style="font-weight:700;">${pos.side === 'long' ? 'LONG' : 'SHORT'}</td>
          <td class="num mono">${pos.qty}</td>
          <td class="num mono">${formatPrice(pos.entry, asset.decimals)}</td>
          <td class="num mono" style="font-size:11px;color:var(--text-secondary);">${slTxt} / ${tpTxt}${tp2Txt}</td>
          <td class="num mono ${pnlCls}" style="font-weight:700;">${pnl >= 0 ? '+' : ''}${pnl.toFixed(2)} $</td>
          <td class="num" style="white-space:nowrap;">
            <button type="button" class="btn btn-secondary" style="padding:2px 5px;font-size:10.5px;" data-be-pos="${pos.id}" title="Stop Loss'u girişe çek">BE</button>
            <button type="button" class="btn btn-secondary" style="padding:2px 5px;font-size:10.5px;" data-half-pos="${pos.id}" title="Pozisyonun yarısını kapat">%50</button>
            <button type="button" class="btn ${trailActive ? 'btn-primary' : 'btn-secondary'}" style="padding:2px 5px;font-size:10.5px;" data-trail-pos="${pos.id}" title="Trailing Stop (%1.5) aç/kapat">${trailActive ? `Trail %${pos.trailPct}` : 'Trail'}</button>
            <button type="button" class="btn btn-secondary" style="padding:2px 5px;font-size:10.5px;" data-rev-pos="${pos.id}" title="Tek tıkla ters pozisyona çevir">Ters</button>
            <button type="button" class="btn btn-secondary" style="padding:2px 6px;font-size:10.5px;color:var(--down);" data-close-pos="${pos.id}">Kapat</button>
          </td>
        </tr>
      `;
    });

    const ordRows = this.state.orders.map(o => {
      const asset = DataLayer.findAsset(o.symbol);
      const typeTag = o.orderType === 'stop' ? 'Stop' : 'Limit';
      return `
        <tr>
          <td class="mono" style="font-weight:700;">${o.symbol} <span class="muted-tag">[${typeTag}]</span> ${o.linkedOcoId ? '<span class="tv2-badge-oco">OCO</span>' : ''}</td>
          <td class="mono ${o.side === 'long' ? 'positive' : 'negative'}">${o.side === 'long' ? 'LONG' : 'SHORT'}</td>
          <td class="num mono">${o.qty}</td>
          <td class="num mono">${formatPrice(o.entry, asset.decimals)}</td>
          <td class="num mono" style="font-size:11px;color:var(--text-secondary);">${o.sl ? formatPrice(o.sl, asset.decimals) : '—'} / ${o.tp ? formatPrice(o.tp, asset.decimals) : '—'}</td>
          <td class="num muted-tag">Bekliyor</td>
          <td class="num"><button type="button" class="btn btn-secondary" style="padding:3px 8px;font-size:11px;" data-cancel-ord="${o.id}">İptal</button></td>
        </tr>
      `;
    });

    const equity = this.state.balance + unrealized;
    const hdr = document.getElementById('paper-balance-hdr');
    if (hdr) hdr.textContent = formatPrice(equity, 2) + ' $';

    const openPnlEl = document.getElementById('drawer-open-pnl');
    if (openPnlEl) {
      openPnlEl.textContent = `Açık K/Z: ${unrealized >= 0 ? '+' : ''}${unrealized.toFixed(2)} $`;
      openPnlEl.className = 'tv2-open-pnl mono trading-only ' + (unrealized > 0 ? 'positive' : unrealized < 0 ? 'negative' : '');
    }

    this.renderPropDdStrips();

    document.getElementById('open-pos-count').textContent = this.state.positions.length + this.state.orders.length;
    document.getElementById('closed-pos-count').textContent = this.state.history.length;

    const openTbody = document.getElementById('open-positions-tbody');
    openTbody.innerHTML = (posRows.concat(ordRows)).join('') ||
      '<tr><td colspan="7" style="text-align:center;color:var(--text-muted);padding:16px;">Açık pozisyon veya bekleyen emir yok.</td></tr>';

    openTbody.querySelectorAll('[data-be-pos]').forEach(btn => {
      btn.addEventListener('click', () => this.movePositionToBreakeven(btn.getAttribute('data-be-pos')));
    });
    openTbody.querySelectorAll('[data-half-pos]').forEach(btn => {
      btn.addEventListener('click', () => this.closeHalfPosition(btn.getAttribute('data-half-pos')));
    });
    openTbody.querySelectorAll('[data-trail-pos]').forEach(btn => {
      btn.addEventListener('click', () => this.togglePositionTrail(btn.getAttribute('data-trail-pos')));
    });
    openTbody.querySelectorAll('[data-rev-pos]').forEach(btn => {
      btn.addEventListener('click', () => this.reversePosition(btn.getAttribute('data-rev-pos')));
    });
    openTbody.querySelectorAll('[data-close-pos]').forEach(btn => {
      btn.addEventListener('click', () => this.closePosition(btn.getAttribute('data-close-pos')));
    });
    openTbody.querySelectorAll('[data-cancel-ord]').forEach(btn => {
      btn.addEventListener('click', () => this.cancelOrder(btn.getAttribute('data-cancel-ord')));
    });

    // İşlem Günlüğü (Setup / Disiplin Filtresi + R/MFE/MAE + Satır İçi Not & Etiket Düzenleme)
    const jSetupF = AppState.journalFilter?.setup || 'all';
    const jPsychF = AppState.journalFilter?.psych || 'all';
    const filteredHist = (this.state.history || []).filter(h => {
      if (jSetupF !== 'all' && (h.setupTag || 'Genel') !== jSetupF) return false;
      if (jPsychF !== 'all' && (h.psychTag || 'Planlı') !== jPsychF) return false;
      return true;
    });
    const jTbody = document.getElementById('journal-tbody');
    jTbody.innerHTML = filteredHist.map(h => {
      const asset = DataLayer.findAsset(h.symbol);
      const pnlCls = h.pnl >= 0 ? 'positive' : 'negative';
      const dt = new Date(h.closeTime).toLocaleTimeString('tr-TR', { hour12: false });
      const rVal = typeof h.rMultiple === 'number' ? h.rMultiple : this.computeClosedR({ entry: h.entry, sl: null, side: h.side }, h.exit);
      const mfe = Number(h.mfePct || 0);
      const mae = Number(h.maePct || 0);
      return `
        <tr data-j-row="${h.id}">
          <td class="mono" style="font-weight:700;">${h.symbol}</td>
          <td class="mono ${h.side === 'long' ? 'positive' : 'negative'}">${h.side === 'long' ? 'LONG' : 'SHORT'}</td>
          <td>
            <select class="term-select" data-j-setup="${h.id}" style="height:24px;font-size:10.5px;padding:1px 4px;">
              ${['Trend', 'Breakout', 'Pullback', 'Range', 'Scalp', 'Reversal', 'Genel'].map(s => `<option value="${s}" ${(h.setupTag || 'Trend') === s ? 'selected' : ''}>${s}</option>`).join('')}
            </select>
          </td>
          <td>
            <select class="term-select" data-j-psych="${h.id}" style="height:24px;font-size:10.5px;padding:1px 4px;">
              ${['Planlı', 'FOMO', 'Erken Çıkış', 'İntikam'].map(p => `<option value="${p}" ${(h.psychTag || 'Planlı') === p ? 'selected' : ''}>${p}</option>`).join('')}
            </select>
          </td>
          <td class="num mono">${formatPrice(h.entry, asset.decimals)}</td>
          <td class="num mono">${formatPrice(h.exit, asset.decimals)}</td>
          <td class="num mono" style="font-size:10.5px;white-space:nowrap;">
            <span class="${rVal >= 0 ? 'positive' : 'negative'}" style="font-weight:700;">${rVal >= 0 ? '+' : ''}${rVal.toFixed(2)}R</span>
            <span class="muted-tag"> · +${mfe.toFixed(1)}% / ${mae.toFixed(1)}%</span>
          </td>
          <td class="num mono ${pnlCls}" style="font-weight:700;">${h.pnl >= 0 ? '+' : ''}${h.pnl.toFixed(2)} $</td>
          <td>
            <div style="font-size:11px;color:var(--text-secondary);">${escapeHtml(h.reason || 'Manuel')}</div>
            <input type="text" class="mini-input" data-j-note="${h.id}" value="${escapeHtml(h.note || '')}" placeholder="Kısa işlem notu..." style="height:22px;font-size:10.5px;margin-top:2px;min-width:130px;" />
          </td>
          <td class="mono muted-tag">${dt}</td>
        </tr>
      `;
    }).join('') || '<tr><td colspan="10" style="text-align:center;color:var(--text-muted);padding:16px;">Seçili filtreye uygun kapanmış işlem bulunmuyor.</td></tr>';

    jTbody.querySelectorAll('[data-j-setup]').forEach(sel => {
      sel.addEventListener('change', () => this.updateJournalEntry(sel.getAttribute('data-j-setup'), { setupTag: sel.value }));
    });
    jTbody.querySelectorAll('[data-j-psych]').forEach(sel => {
      sel.addEventListener('change', () => this.updateJournalEntry(sel.getAttribute('data-j-psych'), { psychTag: sel.value }));
    });
    jTbody.querySelectorAll('[data-j-note]').forEach(inp => {
      inp.addEventListener('change', () => this.updateJournalEntry(inp.getAttribute('data-j-note'), { note: inp.value }));
    });

    // KPI'lar
    const realizedPnl = this.state.balance - this.state.initialBalance;
    const hist = this.state.history;
    const wins = hist.filter(h => h.pnl > 0);
    const losses = hist.filter(h => h.pnl < 0);
    const winRate = hist.length ? (wins.length / hist.length) * 100 : 0;
    const grossWin = wins.reduce((s, x) => s + x.pnl, 0);
    const grossLoss = Math.abs(losses.reduce((s, x) => s + x.pnl, 0));
    const pf = grossLoss > 0 ? (grossWin / grossLoss) : (grossWin > 0 ? 9.99 : 0);

    document.getElementById('kpi-equity').textContent = formatPrice(equity, 2) + ' $';
    const kpiPnl = document.getElementById('kpi-pnl');
    kpiPnl.textContent = (realizedPnl >= 0 ? '+' : '') + formatPrice(realizedPnl, 2) + ' $';
    kpiPnl.className = 'stat-val mono ' + (realizedPnl >= 0 ? 'positive' : 'negative');
    document.getElementById('kpi-winrate').textContent = '%' + winRate.toFixed(1);
    document.getElementById('kpi-pf').textContent = pf.toFixed(2);
    document.getElementById('kpi-dd').textContent = '%' + this.state.maxDrawdown.toFixed(2);

    const avgWin = wins.length ? grossWin / wins.length : 0;
    const avgLoss = losses.length ? grossLoss / losses.length : 0;
    const bestTrade = hist.length ? Math.max(...hist.map(h => h.pnl)) : 0;
    const worstTrade = hist.length ? Math.min(...hist.map(h => h.pnl)) : 0;
    const longTrades = hist.filter(h => h.side === 'long');
    const shortTrades = hist.filter(h => h.side === 'short');
    const longWr = longTrades.length ? (longTrades.filter(h => h.pnl > 0).length / longTrades.length) * 100 : 0;
    const shortWr = shortTrades.length ? (shortTrades.filter(h => h.pnl > 0).length / shortTrades.length) * 100 : 0;

    const setTxt = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
    setTxt('kpi-avg-win', `+${avgWin.toFixed(2)} $`);
    setTxt('kpi-avg-loss', `-${avgLoss.toFixed(2)} $`);
    setTxt('kpi-best-trade', `${bestTrade >= 0 ? '+' : ''}${bestTrade.toFixed(2)} $`);
    setTxt('kpi-worst-trade', `${worstTrade.toFixed(2)} $`);
    setTxt('kpi-long-wr', `%${longWr.toFixed(1)} (${longTrades.length})`);
    setTxt('kpi-short-wr', `%${shortWr.toFixed(1)} (${shortTrades.length})`);

    this.updateRightTicketUI();
    this.updateCorrelationWarnings();
    this.renderPropChallengeTracker();
    this.renderPortfolioAnalytics();
    renderEquityCurve('terminal-equity-chart', 'termEquityChart');
    if (AppState.route === 'chart' && typeof ChartTerminal !== 'undefined' && AppActions.ChartTerminal.renderTradeHandles) {
      AppActions.ChartTerminal.renderTradeHandles();
    }
  },

  updateCorrelationWarnings() {
    const sym = AppState.term.symbol;
    const side = AppState.term.rightTicket?.side === 'sell' ? 'short' : 'long';
    const asset = DataLayer.findAsset(sym);
    const sameCatOpen = (this.state.positions || []).filter(p => {
      const pa = DataLayer.findAsset(p.symbol);
      return p.side === side && ((pa && asset && pa.category === asset.category) || p.symbol === sym);
    });
    const msg = sameCatOpen.length >= 1
      ? `⚠ Korelasyon Uyarısı: ${sameCatOpen.map(p => p.symbol).slice(0, 3).join(', ')} ile aynı yönde (${side.toUpperCase()}) toplam ${sameCatOpen.length} açık pozisyon riski.`
      : '';
    ['rt-corr-warn', 'paper-corr-warn'].forEach(id => {
      const el = document.getElementById(id);
      if (!el) return;
      el.style.display = msg ? 'block' : 'none';
      el.textContent = msg;
    });
  },

  renderPropChallengeTracker() {
    const cfg = AppState.prefs.propChallenge || { phase: 'Faz 1', targetPct: 8, maxTotalDdPct: 10, minDays: 5, consistencyLimitPct: 35 };
    const initBal = Math.max(100, Number(this.state.initialBalance) || 10000);
    let unrealized = 0;
    (this.state.positions || []).forEach(p => {
      const mk = this.getMarkPrice(p.symbol);
      unrealized += (p.side === 'long' ? (mk - p.entry) : (p.entry - mk)) * p.qty;
    });
    const equity = (Number(this.state.balance) || initBal) + unrealized;
    const retPct = ((equity - initBal) / initBal) * 100;
    const targetPct = cfg.phase === 'Faz 2' ? 5 : cfg.phase === 'Fonlu' ? 10 : (Number(cfg.targetPct) || 8);
    const targetFill = Math.max(0, Math.min(100, (retPct / targetPct) * 100));
    const totalDdPct = Math.max(Number(this.state.maxDrawdown) || 0, equity < initBal ? ((initBal - equity) / initBal) * 100 : 0);
    const maxTotalDd = Number(cfg.maxTotalDdPct) || 10;
    const ddFill = Math.max(0, Math.min(100, (totalDdPct / maxTotalDd) * 100));

    const dayPnlMap = {};
    (this.state.history || []).forEach(h => {
      const d = new Date(h.closeTime).toISOString().slice(0, 10);
      dayPnlMap[d] = (dayPnlMap[d] || 0) + Number(h.pnl || 0);
    });
    const uniqueDays = new Set(Object.keys(dayPnlMap));
    if ((this.state.positions || []).length > 0) uniqueDays.add(new Date().toISOString().slice(0, 10));
    const daysCount = uniqueDays.size;
    const minDays = Number(cfg.minDays) || 5;

    const positiveDayPnls = Object.values(dayPnlMap).filter(v => v > 0);
    const totalPosProfit = positiveDayPnls.reduce((s, v) => s + v, 0);
    const bestDayPnl = positiveDayPnls.length ? Math.max(...positiveDayPnls) : 0;
    const consistencyPct = totalPosProfit > 0 ? Math.min(100, (bestDayPnl / totalPosProfit) * 100) : 0;
    const consistencyCap = Number(cfg.consistencyLimitPct) || 35;
    const consistencyPass = totalPosProfit <= 0 || consistencyPct <= consistencyCap;

    const html = `
      <div class="tv3-prop-head">
        <div>
          <strong style="font-size:12.5px;">Prop Challenge Takipçisi · ${escapeHtml(cfg.phase)}</strong>
          <span class="muted-tag mono" style="margin-left:8px;">Hedef %${targetPct} · Maks DD %${maxTotalDd}</span>
        </div>
        <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
          <select class="term-select" data-prop-cons-cap style="height:24px;font-size:10.5px;padding:1px 6px;" title="Tutarlılık Kuralı Üst Sınırı">
            <option value="30" ${consistencyCap === 30 ? 'selected' : ''}>Tutarlılık ≤%30</option>
            <option value="35" ${consistencyCap === 35 ? 'selected' : ''}>Tutarlılık ≤%35</option>
            <option value="45" ${consistencyCap === 45 ? 'selected' : ''}>Tutarlılık ≤%45</option>
          </select>
          <div class="seg-tabs" style="padding:2px;">
            ${['Faz 1', 'Faz 2', 'Fonlu'].map(ph => `<button type="button" class="seg-tab ${cfg.phase === ph ? 'active' : ''}" data-prop-phase="${ph}" style="padding:3px 8px;font-size:10.5px;">${ph}</button>`).join('')}
          </div>
        </div>
      </div>
      <div class="tv3-prop-metrics tv3-prop-metrics-grid">
        <div class="tv3-prop-card">
          <div style="display:flex;justify-content:space-between;font-size:11px;"><span>Kâr Hedefi</span><strong class="mono ${retPct >= 0 ? 'positive' : 'negative'}">${retPct >= 0 ? '+' : ''}%${retPct.toFixed(2)} / %${targetPct}</strong></div>
          <div class="pulse-breadth-track"><div class="pulse-breadth-fill" style="width:${targetFill.toFixed(0)}%;"></div></div>
        </div>
        <div class="tv3-prop-card">
          <div style="display:flex;justify-content:space-between;font-size:11px;"><span>Toplam Max DD</span><strong class="mono">${totalDdPct.toFixed(2)}% / %${maxTotalDd}</strong></div>
          <div class="pulse-breadth-track"><div class="pulse-breadth-fill" style="width:${ddFill.toFixed(0)}%;background:${ddFill >= 80 ? 'var(--down)' : 'var(--amber)'};"></div></div>
        </div>
        <div class="tv3-prop-card">
          <div style="display:flex;justify-content:space-between;font-size:11px;"><span>Aktif İşlem Günü</span><strong class="mono">${daysCount} / ${minDays} gün</strong></div>
          <div class="pulse-breadth-track"><div class="pulse-breadth-fill" style="width:${Math.min(100, (daysCount / minDays) * 100).toFixed(0)}%;background:var(--accent);"></div></div>
        </div>
        <div class="tv3-prop-card">
          <div style="display:flex;justify-content:space-between;font-size:11px;"><span>Tutarlılık Kuralı</span><strong class="mono ${consistencyPass ? 'positive' : 'negative'}">%${consistencyPct.toFixed(1)} / ≤%${consistencyCap}</strong></div>
          <div class="pulse-breadth-track"><div class="pulse-breadth-fill" style="width:${Math.min(100, consistencyPct).toFixed(0)}%;background:${consistencyPass ? 'var(--up)' : 'var(--down)'};"></div></div>
        </div>
      </div>
    `;

    ['tv3-prop-challenge-box', 'auth-prop-challenge-box'].forEach(id => {
      const el = document.getElementById(id);
      if (!el) return;
      el.innerHTML = html;
      el.querySelectorAll('[data-prop-phase]').forEach(btn => {
        btn.addEventListener('click', () => {
          AppState.prefs.propChallenge.phase = btn.getAttribute('data-prop-phase');
          savePrefs();
          this.renderPropChallengeTracker();
        });
      });
      el.querySelectorAll('[data-prop-cons-cap]').forEach(sel => {
        sel.addEventListener('change', () => {
          AppState.prefs.propChallenge.consistencyLimitPct = Number(sel.value) || 35;
          savePrefs();
          this.renderPropChallengeTracker();
        });
      });
    });
  },

  renderPortfolioAnalytics() {
    const kelly = computeKellyAndExpectancy(this.state.history, this.state.initialBalance);
    const kellyEl = document.getElementById('tv3-stats-kelly');
    if (kellyEl) {
      kellyEl.innerHTML = `
        <div class="kpi-box"><span class="stat-label">Beklenen Değer (Expectancy)</span><span class="stat-val mono ${kelly.expectancyUsd >= 0 ? 'positive' : 'negative'}">${kelly.expectancyUsd >= 0 ? '+' : ''}${kelly.expectancyUsd.toFixed(2)} $</span></div>
        <div class="kpi-box"><span class="stat-label">Half-Kelly Önerilen Risk</span><span class="stat-val mono" style="color:var(--accent);">%${kelly.kellyPct.toFixed(2)}</span></div>
        <div class="kpi-box"><span class="stat-label">Ortalama R-Katı</span><span class="stat-val mono ${kelly.avgR >= 0 ? 'positive' : 'negative'}">${kelly.avgR >= 0 ? '+' : ''}${kelly.avgR.toFixed(2)}R</span></div>
      `;
    }

    const sessEl = document.getElementById('tv3-session-heat');
    if (sessEl) {
      const sessions = computeSessionBreakdown(this.state.history);
      sessEl.innerHTML = sessions.map(s => {
        const wr = s.count ? Math.round((s.wins / s.count) * 100) : 0;
        const cls = s.pnl > 0 ? 'positive' : s.pnl < 0 ? 'negative' : '';
        return `
          <div class="kpi-box">
            <span class="stat-label">${s.label}</span>
            <span class="stat-val mono ${cls}">${s.pnl >= 0 ? '+' : ''}${s.pnl.toFixed(2)} $</span>
            <span class="muted-tag mono">${s.count} işlem · %${wr} WR</span>
          </div>
        `;
      }).join('');
    }

    const attrEl = document.getElementById('tv3-tag-attribution');
    if (attrEl) {
      const attr = computeTagAttribution(this.state.history);
      const renderTbl = (title, list) => `
        <div>
          <div style="font-size:11.5px;font-weight:700;margin-bottom:4px;">${title}</div>
          <table class="tv3-attr-table">
            <thead><tr><th>Etiket</th><th class="num">İşlem</th><th class="num">WR</th><th class="num">Ort. R</th><th class="num">Net PnL</th></tr></thead>
            <tbody>
              ${list.length ? list.map(x => `
                <tr>
                  <td><strong>${escapeHtml(x.tag)}</strong></td>
                  <td class="num">${x.count}</td>
                  <td class="num">%${x.winRate.toFixed(0)}</td>
                  <td class="num ${x.avgR >= 0 ? 'positive' : 'negative'}">${x.avgR >= 0 ? '+' : ''}${x.avgR.toFixed(2)}R</td>
                  <td class="num ${x.pnl >= 0 ? 'positive' : 'negative'}" style="font-weight:700;">${x.pnl >= 0 ? '+' : ''}${x.pnl.toFixed(2)} $</td>
                </tr>
              `).join('') : '<tr><td colspan="5" class="muted-tag" style="text-align:center;padding:8px;">Kapanan işlem bekliyor</td></tr>'}
            </tbody>
          </table>
        </div>
      `;
      attrEl.innerHTML = `
        <div style="font-size:12px;font-weight:700;margin-bottom:4px;">Setup &amp; Psikoloji Performans Atfı (Attribution)</div>
        <div class="tv3-attr-grid">
          ${renderTbl('Setup Performansı', attr.bySetup)}
          ${renderTbl('Disiplin / Psikoloji Etkisi', attr.byPsych)}
        </div>
      `;
    }

    const rCanvas = document.getElementById('tv3-r-hist-chart');
    if (rCanvas && typeof window.Chart !== 'undefined') {
      const bins = [
        { lbl: '≤-1.5R', min: -99, max: -1.5, count: 0, color: '#f23645' },
        { lbl: '-1R', min: -1.5, max: -0.25, count: 0, color: '#fb7185' },
        { lbl: '0R', min: -0.25, max: 0.5, count: 0, color: '#64748b' },
        { lbl: '+1R', min: 0.5, max: 1.5, count: 0, color: '#34d399' },
        { lbl: '+2R', min: 1.5, max: 2.5, count: 0, color: '#089981' },
        { lbl: '3R+', min: 2.5, max: 99, count: 0, color: '#2962ff' }
      ];
      kelly.rValues.forEach(r => {
        const b = bins.find(x => r >= x.min && r < x.max) || bins[bins.length - 1];
        b.count++;
      });
      if (equityChartInstances.rHistChart) {
        try { equityChartInstances.rHistChart.destroy(); } catch {}
      }
      const isDark = AppState.theme === 'dark';
      equityChartInstances.rHistChart = new window.Chart(rCanvas.getContext('2d'), {
        type: 'bar',
        data: {
          labels: bins.map(b => b.lbl),
          datasets: [{ data: bins.map(b => b.count), backgroundColor: bins.map(b => b.color), borderRadius: 4 }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: { legend: { display: false } },
          scales: {
            x: { ticks: { color: isDark ? '#9aa3b2' : '#475569', font: { size: 10 } }, grid: { display: false } },
            y: { ticks: { stepSize: 1, color: isDark ? '#9aa3b2' : '#475569', font: { size: 10 } }, grid: { color: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.06)' } }
          }
        }
      });
    }
  },

  exportFullPortfolioReport() {
    const active = AccountManager.getActive();
    const kelly = computeKellyAndExpectancy(this.state.history, this.state.initialBalance);
    const sessions = computeSessionBreakdown(this.state.history);
    const attribution = computeTagAttribution(this.state.history);
    const report = {
      generatedAt: new Date().toISOString(),
      account: active ? { name: active.name, type: active.type, currency: active.currency } : { name: 'Demo', type: 'demo', currency: 'USD' },
      balance: this.state.balance,
      initialBalance: this.state.initialBalance,
      maxDrawdownPct: this.state.maxDrawdown,
      propChallenge: AppState.prefs.propChallenge,
      kellyAndExpectancy: { expectancyUsd: kelly.expectancyUsd, halfKellyPct: kelly.kellyPct, avgR: kelly.avgR },
      sessions,
      attribution,
      openPositions: this.state.positions,
      closedHistory: this.state.history
    };
    const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `apexchart-portfoy-raporu-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast('Tam portföy ve Prop Challenge raporu JSON olarak indirildi.', 'success');
  }
};

const equityChartInstances = {};
function renderEquityCurve(canvasId, key) {
  const canvas = document.getElementById(canvasId);
  if (!canvas) return;
  const initBal = Number(PaperBroker.state.initialBalance) || 10000;
  const hist = [...(PaperBroker.state.history || [])].reverse();
  let cur = initBal;
  const labels = ['Başlangıç'];
  const values = [initBal];
  hist.forEach((h, i) => {
    cur += Number(h.pnl || 0);
    labels.push(`#${i + 1} ${h.symbol}`);
    values.push(Number(cur.toFixed(2)));
  });
  if (values.length === 1) {
    labels.push('Güncel');
    values.push(Number((PaperBroker.state.balance || initBal).toFixed(2)));
  }

  if (typeof window.Chart === 'undefined') return;
  if (equityChartInstances[key]) {
    try { equityChartInstances[key].destroy(); } catch {}
  }
  const isDark = AppState.theme === 'dark';
  const up = values[values.length - 1] >= initBal;
  const stroke = up ? '#089981' : '#f23645';
  const fillBg = up ? 'rgba(8, 153, 129, 0.18)' : 'rgba(242, 54, 69, 0.18)';
  equityChartInstances[key] = new window.Chart(canvas.getContext('2d'), {
    type: 'line',
    data: {
      labels,
      datasets: [{
        label: 'Özsermaye',
        data: values,
        borderColor: stroke,
        backgroundColor: fillBg,
        borderWidth: 2,
        fill: true,
        tension: 0.25,
        pointRadius: values.length > 20 ? 0 : 3
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: {
        x: { ticks: { color: isDark ? '#9aa3b2' : '#475569', font: { size: 10 } }, grid: { display: false } },
        y: { ticks: { color: isDark ? '#9aa3b2' : '#475569', font: { size: 10 } }, grid: { color: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.06)' } }
      }
    }
  });
}

function exportJournalCSV() {
  const hist = PaperBroker.state.history || [];
  if (!hist.length) {
    showToast('Dışa aktarılacak kapanmış işlem henüz yok.', 'info');
    return;
  }
  const rows = hist.map(h => [
    h.symbol,
    h.side.toUpperCase(),
    h.setupTag || 'Genel',
    h.qty,
    h.entry,
    h.exit,
    Number(h.pnl || 0).toFixed(2),
    h.reason || 'Manuel',
    new Date(h.closeTime).toLocaleString('tr-TR')
  ]);
  downloadCSV(
    `apexchart-islem-gunlugu-${new Date().toISOString().slice(0, 10)}.csv`,
    ['Sembol', 'Yön', 'Setup', 'Miktar', 'Giriş', 'Çıkış', 'Net PnL ($)', 'Neden', 'Tarih'],
    rows
  );
  showToast('İşlem günlüğü CSV olarak indirildi.', 'success');
}

const AlertsEngine = {
  alerts: loadJSON(STORAGE_KEYS.ALERTS, []),

  save() {
    saveJSON(STORAGE_KEYS.ALERTS, this.alerts);
    this.syncServerAlerts();
    if (typeof FirebaseBridge !== 'undefined' && FirebaseBridge.scheduleChartStateSync) {
      FirebaseBridge.scheduleChartStateSync();
    }
  },

  _clientScopeId: null,
  getClientScopeId() {
    if (!this._clientScopeId) {
      const uid = (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function')
        ? crypto.randomUUID().replace(/-/g, '').slice(0, 24)
        : `s_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
      this._clientScopeId = uid;
    }
    return this._clientScopeId;
  },

  syncServerAlerts() {
    if (typeof fetch !== 'function') return;
    fetch('/api/alerts/sync', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-client-id': this.getClientScopeId()
      },
      body: JSON.stringify({ alerts: this.alerts })
    }).catch(() => {});
  },

  async requestPushPermission() {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      showToast('Bu tarayıcı Web Push bildirimlerini desteklemiyor.', 'error');
      return 'unsupported';
    }
    try {
      const perm = await window.Notification.requestPermission();
      if (perm === 'granted') {
        this.sendBrowserPush('ApexChart Bildirimleri Aktif', 'Fiyat ve çizim alarmlarınız artık tarayıcı bildirimi olarak da iletilecek.');
        showToast('Tarayıcı Push bildirim izni verildi.', 'success');
      } else {
        showToast('Tarayıcı bildirim izni verilmedi.', 'info');
      }
      return perm;
    } catch {
      return 'denied';
    }
  },

  sendBrowserPush(title, body) {
    try {
      if (typeof window === 'undefined' || !('Notification' in window)) return;
      if (window.Notification.permission !== 'granted') return;
      new window.Notification(title, {
        body,
        icon: '/public/pwa-192x192.png',
        badge: '/public/pwa-192x192.png',
        tag: 'apexchart-alert'
      });
    } catch {}
  },

  dispatchWebhook(a, triggerPrice) {
    const url = String(a?.webhookUrl || '').trim();
    if (!url || !url.startsWith('https://')) return;
    fetch('/api/alerts/webhook', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        webhookUrl: url,
        webhookFormat: a.webhookFormat || 'generic',
        symbol: a.symbol,
        condition: this.formatCondLabel(a),
        targetPrice: Number(a.price) || 0,
        triggeredPrice: Number(triggerPrice) || 0
      })
    }).catch(() => {});
  },

  formatCondLabel(a) {
    const asset = DataLayer.findAsset(a.symbol);
    if (a.condition === 'above') return `Fiyat ≥ ${formatPrice(a.price, asset.decimals)}`;
    if (a.condition === 'below') return `Fiyat ≤ ${formatPrice(a.price, asset.decimals)}`;
    if (a.condition === 'rsi_below') return `RSI(14) ≤ ${Number(a.price).toFixed(1)}`;
    if (a.condition === 'rsi_above') return `RSI(14) ≥ ${Number(a.price).toFixed(1)}`;
    if (a.condition === 'ema_cross_up') return 'EMA 9/21 Altın Kesişim ↑';
    if (a.condition === 'ema_cross_down') return 'EMA 9/21 Ölüm Kesişimi ↓';
    if (a.condition === 'trend_cross_up') return `Çizim Yukarı Kırılım${a.drawingLabel ? ' (' + a.drawingLabel + ')' : ''}`;
    if (a.condition === 'trend_cross_down') return `Çizim Aşağı Kırılım${a.drawingLabel ? ' (' + a.drawingLabel + ')' : ''}`;
    if (a.condition === 'zone_enter') return `Bölgeye Giriş${a.drawingLabel ? ' (' + a.drawingLabel + ')' : ''}`;
    return a.condition;
  },

  addAlert(symbol, condition, price, webhookUrl = '', opts = {}) {
    const isAuto = condition === 'ema_cross_up' || condition === 'ema_cross_down' || condition === 'trend_cross_up' || condition === 'trend_cross_down' || condition === 'zone_enter';
    if (!symbol) return;
    if (!isAuto && (isNaN(price) || price <= 0)) {
      showToast('Lütfen geçerli bir eşik veya fiyat değeri girin.', 'error');
      return;
    }
    const safeHook = String(webhookUrl || '').trim();
    if (safeHook && !safeHook.startsWith('https://')) {
      showToast('Webhook adresi https:// ile başlamalıdır.', 'error');
      return;
    }
    const fmt = ['discord', 'telegram', 'generic'].includes(opts.webhookFormat) ? opts.webhookFormat : 'generic';
    this.alerts.unshift({
      id: 'alt-' + Date.now() + '-' + Math.floor(Math.random() * 1000),
      symbol,
      condition,
      price: isAuto ? (Number(price) || 0) : Number(price),
      webhookUrl: safeHook.slice(0, 300),
      webhookFormat: fmt,
      drawingId: opts.drawingId || '',
      drawingLabel: String(opts.drawingLabel || '').slice(0, 40),
      drawingSnapshot: opts.drawingSnapshot || null,
      triggered: false,
      createdAt: Date.now()
    });
    this.save();
    this.render();
    AppActions.ChartTerminal.syncOverlayPriceLines();
    showToast(`${symbol} için alarm kaydedildi.`, 'success');
  },

  rearmAlert(id) {
    const a = this.alerts.find(x => x.id === id);
    if (!a) return;
    a.triggered = false;
    this.save();
    this.render();
    AppActions.ChartTerminal.syncOverlayPriceLines();
    showToast(`${a.symbol} alarmı yeniden aktifleştirildi.`, 'info');
  },

  deleteAlert(id) {
    this.alerts = this.alerts.filter(a => a.id !== id);
    this.save();
    this.render();
    AppActions.ChartTerminal.syncOverlayPriceLines();
  },

  checkPrice(symbol, price) {
    let hit = false;
    const asset = DataLayer.findAsset(symbol);
    this.alerts.forEach(a => {
      if (a.triggered || a.symbol !== symbol) return;
      if ((a.condition === 'above' && price >= a.price) || (a.condition === 'below' && price <= a.price)) {
        a.triggered = true;
        hit = true;
        AudioEngine.playChime('alert');
        const msg = `${this.formatCondLabel(a)} · Gerçekleşen: ${formatPrice(price, asset.decimals)}`;
        NotifCenter.push(`${symbol} Fiyat Alarmı`, msg, 'alert', symbol);
        this.sendBrowserPush(`${symbol} Fiyat Alarmı`, msg);
        showToast(`ALARM TETİKLENDİ: ${symbol} (${formatPrice(price, asset.decimals)})`, 'success');
        this.dispatchWebhook(a, price);
      }
    });
    if (hit) {
      this.save();
      this.render();
      AppActions.ChartTerminal.syncOverlayPriceLines();
    }
  },

  checkIndicators(symbol, bars) {
    if (!bars || bars.length < 24) return;
    const active = this.alerts.filter(a => !a.triggered && a.symbol === symbol && ['rsi_below', 'rsi_above', 'ema_cross_up', 'ema_cross_down'].includes(a.condition));
    if (!active.length) return;
    const rsiArr = calcRSI(bars, 14);
    const curRsi = rsiArr.length ? rsiArr[rsiArr.length - 1].value : null;
    const ema9 = calcEMA(bars, 9);
    const ema21 = calcEMA(bars, 21);
    const hasEma = ema9.length >= 2 && ema21.length >= 2;
    const e9Prev = hasEma ? ema9[ema9.length - 2].value : 0;
    const e9Cur = hasEma ? ema9[ema9.length - 1].value : 0;
    const e21Prev = hasEma ? ema21[ema21.length - 2].value : 0;
    const e21Cur = hasEma ? ema21[ema21.length - 1].value : 0;

    let hit = false;
    active.forEach(a => {
      let triggered = false;
      if (a.condition === 'rsi_below' && curRsi !== null && curRsi <= a.price) triggered = true;
      else if (a.condition === 'rsi_above' && curRsi !== null && curRsi >= a.price) triggered = true;
      else if (a.condition === 'ema_cross_up' && hasEma && e9Prev <= e21Prev && e9Cur > e21Cur) triggered = true;
      else if (a.condition === 'ema_cross_down' && hasEma && e9Prev >= e21Prev && e9Cur < e21Cur) triggered = true;

      if (triggered) {
        a.triggered = true;
        hit = true;
        AudioEngine.playChime('alert');
        const msg = this.formatCondLabel(a);
        NotifCenter.push(`${symbol} Gösterge Alarmı`, msg, 'alert', symbol);
        this.sendBrowserPush(`${symbol} Gösterge Alarmı`, msg);
        showToast(`GÖSTERGE ALARMI: ${symbol} · ${msg}`, 'success');
        this.dispatchWebhook(a, bars[bars.length - 1]?.close || 0);
      }
    });
    if (hit) {
      this.save();
      this.render();
    }
  },

  checkDrawingAlerts(symbol, bars, drawings = []) {
    if (!bars || bars.length < 2) return;
    const active = this.alerts.filter(a => !a.triggered && a.symbol === symbol && ['trend_cross_up', 'trend_cross_down', 'zone_enter'].includes(a.condition));
    if (!active.length) return;
    const prevBar = bars[bars.length - 2];
    const currBar = bars[bars.length - 1];
    const list = (drawings && drawings.length) ? drawings : (AppState.term?.drawingsBySymbol?.[symbol] || []);
    let hit = false;
    active.forEach(a => {
      const dr = list.find(d => d.id === a.drawingId) || a.drawingSnapshot;
      if (!dr) return;
      if (evaluateDrawingAlert(a, prevBar, currBar, dr, bars)) {
        a.triggered = true;
        hit = true;
        AudioEngine.playChime('alert');
        const msg = this.formatCondLabel(a);
        NotifCenter.push(`${symbol} Çizim Alarmı`, msg, 'alert', symbol);
        this.sendBrowserPush(`${symbol} Çizim Alarmı`, msg);
        showToast(`ÇİZİM ALARMI: ${symbol} · ${msg}`, 'success');
        this.dispatchWebhook(a, currBar.close || 0);
      }
    });
    if (hit) {
      this.save();
      this.render();
    }
  },

  render() {
    const activeCount = this.alerts.filter(a => !a.triggered).length;
    const cntEl = document.getElementById('active-alerts-count');
    if (cntEl) cntEl.textContent = activeCount;

    const railBadge = document.getElementById('rail-alerts-badge');
    if (railBadge) {
      railBadge.textContent = activeCount > 9 ? '9+' : String(activeCount);
      railBadge.classList.toggle('visible', activeCount > 0);
    }

    const sndBtn = document.getElementById('btn-sound-toggle');
    if (sndBtn) sndBtn.textContent = AppState.prefs.sound !== false ? '🔔 Ses Açık' : '🔕 Sessiz';
    const moreSnd = document.getElementById('more-sound-lbl');
    if (moreSnd) moreSnd.textContent = AppState.prefs.sound !== false ? '🔔 Alarm Sesi: Açık' : '🔕 Alarm Sesi: Kapalı';

    const fmtBadge = (a) => {
      if (!a.webhookUrl) return '';
      if (a.webhookFormat === 'discord') return ' · Discord';
      if (a.webhookFormat === 'telegram') return ' · Telegram';
      return ' · Webhook';
    };

    const dockList = document.getElementById('dock-alerts-list');
    if (dockList) {
      dockList.innerHTML = this.alerts.map(a => {
        const condTxt = this.formatCondLabel(a);
        return `
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 10px;border-radius:8px;border:1px solid var(--border-hairline);background:var(--bg-elevated);">
            <div>
              <div class="mono" style="font-weight:700;font-size:12px;">${escapeHtml(a.symbol)} · ${escapeHtml(condTxt)}</div>
              <div class="muted-tag"><span class="${a.triggered ? 'negative' : 'positive'}">${a.triggered ? 'Tetiklendi' : 'Aktif'}</span>${escapeHtml(fmtBadge(a))}</div>
            </div>
            <div style="display:flex;gap:4px;">
              ${a.triggered ? `<button type="button" class="btn btn-secondary" style="padding:3px 6px;font-size:11px;" data-rearm-alert="${a.id}" title="Yeniden Kur">↺</button>` : ''}
              <button type="button" class="btn btn-secondary" style="padding:3px 7px;font-size:11px;" data-del-alert="${a.id}">Sil</button>
            </div>
          </div>
        `;
      }).join('') || '<div class="empty-state" style="padding:24px 12px;">Henüz fiyat veya gösterge alarmı oluşturulmadı.</div>';
      dockList.querySelectorAll('[data-rearm-alert]').forEach(btn => {
        btn.addEventListener('click', () => this.rearmAlert(btn.getAttribute('data-rearm-alert')));
      });
      dockList.querySelectorAll('[data-del-alert]').forEach(btn => {
        btn.addEventListener('click', () => this.deleteAlert(btn.getAttribute('data-del-alert')));
      });
    }

    const tbody = document.getElementById('alerts-tbody');
    if (!tbody) return;
    tbody.innerHTML = this.alerts.map(a => {
      const asset = DataLayer.findAsset(a.symbol);
      const isCross = ['ema_cross_up', 'ema_cross_down', 'trend_cross_up', 'trend_cross_down', 'zone_enter'].includes(a.condition);
      const isRsi = a.condition === 'rsi_below' || a.condition === 'rsi_above';
      const targetTxt = isCross ? (a.condition === 'zone_enter' ? 'Bölge' : 'Kesişim') : isRsi ? Number(a.price).toFixed(1) : formatPrice(a.price, asset.decimals);
      return `
        <tr>
          <td class="mono" style="font-weight:700;">${escapeHtml(a.symbol)}</td>
          <td>${escapeHtml(this.formatCondLabel(a))}<span class="muted-tag">${escapeHtml(fmtBadge(a))}</span></td>
          <td class="num mono">${targetTxt}</td>
          <td><span class="${a.triggered ? 'negative' : 'positive'}" style="font-weight:600;">${a.triggered ? 'Tetiklendi' : 'Aktif'}</span></td>
          <td class="num" style="white-space:nowrap;">
            ${a.triggered ? `<button type="button" class="btn btn-secondary" style="padding:3px 7px;font-size:11px;" data-rearm-alert="${a.id}">↺ Yeniden Kur</button>` : ''}
            <button type="button" class="btn btn-secondary" style="padding:3px 8px;font-size:11px;" data-del-alert="${a.id}">Sil</button>
          </td>
        </tr>
      `;
    }).join('') || '<tr><td colspan="5" style="text-align:center;color:var(--text-muted);padding:16px;">Tanımlı fiyat veya gösterge alarmı bulunmuyor.</td></tr>';

    tbody.querySelectorAll('[data-rearm-alert]').forEach(btn => {
      btn.addEventListener('click', () => this.rearmAlert(btn.getAttribute('data-rearm-alert')));
    });
    tbody.querySelectorAll('[data-del-alert]').forEach(btn => {
      btn.addEventListener('click', () => this.deleteAlert(btn.getAttribute('data-del-alert')));
    });
  }
};

export { PaperBroker, equityChartInstances, renderEquityCurve, exportJournalCSV, evaluateDrawingAlert, AlertsEngine };
