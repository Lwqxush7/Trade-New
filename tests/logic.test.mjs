import test from 'node:test';
import assert from 'node:assert/strict';

// Provide a clean in-memory localStorage shim before importing modules that initialize AppState
if (typeof globalThis.localStorage === 'undefined') {
  const mem = new Map();
  globalThis.localStorage = {
    getItem: k => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => mem.set(k, String(v)),
    removeItem: k => mem.delete(k),
    clear: () => mem.clear()
  };
}

const {
  calcSMA,
  calcEMA,
  calcBollinger,
  calcRSI,
  calcATR,
  calcSupertrend,
  calcVolumeProfile,
  computeRiskRewardPosition,
  computeTechnicalGauge,
  computePearsonCorrelation,
  convertToRenkoBars,
  convertToKagiBars,
  convertToRangeBars,
  convertToPointAndFigureBars,
  convertToLineBreakBars,
  calcRSISignal,
  calcOBVEma,
  calcMTFIndicatorEMA,
  computeSquarifiedTreemap,
  calcVWMA,
  calcHMA,
  calcMFI,
  calcCMF,
  calcROC,
  detectPivotHighLow,
  detectPriceGaps,
  calcParabolicSAR,
  calcTTMSqueeze
} = await import('../public/js/indicator_math.js');

const { evaluateFormula, parseFormulaAST, evaluatePineScript } = await import('../public/js/formula_engine.js');

const {
  computeFixedRangeVolumeProfile,
  computeFootprintSeries,
  detectSmartMoneyStructures,
  applyReplaySpreadSlippage,
  classifyTradingSession,
  calcReplayPracticeUnrealized,
  openReplayPracticeOrder,
  stepReplayPracticeBar,
  summarizeReplayPractice,
  evaluateDrawingAlert
} = await import('../public/js/pro_engines.js');

const {
  runStrategyBacktest,
  runMultiStrategyCompare,
  computeKellyAndExpectancy
} = await import('../public/js/backtest_engine.js');

const {
  computeGlobalSessionsStatus,
  formatPrice,
  projectSpherePoint,
  computeBarCountdownSec,
  computeBarCountdownProgress,
  parseCustomTimeframe,
  resampleBars,
  snapAnglePoint,
  resolveChartShortcutAction,
  snapPriceToBarOHLC,
  normalizeDrawingLineStyle,
  isDrawingVisibleForTimeframe,
  findNearestBarForTime,
  computeBidirectionalRangeSync,
  buildChartShareUrl,
  parseChartShareParams,
  FEATURE_FLAGS
} = await import('../public/js/core/config.js');

const { DataLayer } = await import('../public/js/core/data_layer.js');

function makeSyntheticBars(count = 120, startPrice = 100) {
  const bars = [];
  const baseTime = 1700000000;
  let px = startPrice;
  for (let i = 0; i < count; i++) {
    const wave = Math.sin(i * 0.28) * 2.4 + (i > 40 && i < 80 ? 0.55 : -0.2);
    const open = px;
    const close = Math.max(10, open + wave);
    const high = Math.max(open, close) + 1.1;
    const low = Math.max(5, Math.min(open, close) - 0.9);
    bars.push({
      time: baseTime + i * 900,
      open: Number(open.toFixed(2)),
      high: Number(high.toFixed(2)),
      low: Number(low.toFixed(2)),
      close: Number(close.toFixed(2)),
      volume: 1000 + (i % 7) * 350
    });
    px = close;
  }
  return bars;
}

test('Indicator math: SMA, EMA, Bollinger, RSI, ATR, Supertrend, VolumeProfile', () => {
  const bars = makeSyntheticBars(100, 100);
  const sma20 = calcSMA(bars, 20);
  assert.equal(sma20.length, 81);
  assert.ok(Number.isFinite(sma20[0].value));

  const ema9 = calcEMA(bars, 9);
  assert.equal(ema9.length, 92);

  const bb = calcBollinger(bars, 20, 2);
  assert.equal(bb.mid.length, 81);
  for (let i = 0; i < bb.mid.length; i++) {
    assert.ok(bb.upper[i].value >= bb.mid[i].value);
    assert.ok(bb.mid[i].value >= bb.lower[i].value);
  }

  const rsi = calcRSI(bars, 14);
  assert.ok(rsi.length > 0);
  rsi.forEach(pt => {
    assert.ok(pt.value >= 0 && pt.value <= 100, `RSI out of range: ${pt.value}`);
  });

  const atr = calcATR(bars, 14);
  assert.ok(atr.length > 0);
  atr.forEach(pt => assert.ok(pt.value > 0));

  const st = calcSupertrend(bars, 10, 3);
  assert.ok(st.length > 0);
  st.forEach(pt => {
    assert.ok(pt.color === '#089981' || pt.color === '#f23645');
    assert.ok(Number.isFinite(pt.value));
  });

  const vp = calcVolumeProfile(bars, 20);
  assert.ok(vp !== null);
  assert.ok(vp.vahPrice >= vp.pocPrice && vp.pocPrice >= vp.valPrice);

  const gauge = computeTechnicalGauge(bars);
  assert.ok(['Güçlü Al', 'Al', 'Nötr', 'Sat', 'Güçlü Sat'].includes(gauge.label));
});

test('Indicator math: Risk/Reward position sizing and Pearson correlation bounds', () => {
  const longRR = computeRiskRewardPosition({ balance: 10000, riskPct: 1, entry: 100, stopLoss: 95, takeProfit: 115 });
  assert.equal(longRR.valid, true);
  assert.equal(longRR.side, 'long');
  assert.equal(longRR.riskUsd, 100);
  assert.equal(longRR.rrRatio, 3);
  assert.equal(longRR.rewardUsd, 300);

  const invalidRR = computeRiskRewardPosition({ balance: 10000, riskPct: 1, entry: 100, stopLoss: 100, takeProfit: 110 });
  assert.equal(invalidRR.valid, false);

  const barsA = makeSyntheticBars(60, 100);
  const barsB = makeSyntheticBars(60, 200);
  const corr = computePearsonCorrelation(['A', 'B'], s => (s === 'A' ? barsA : barsB), 40);
  assert.equal(corr.matrix[0][0], 1);
  assert.ok(corr.matrix[0][1] >= -1 && corr.matrix[0][1] <= 1);
});

test('Formula engine: safely evaluates Pine-style expressions and rejects invalid syntax', () => {
  const bars = makeSyntheticBars(60, 100);
  const res = evaluateFormula('close - sma(close, 10)', bars);
  assert.equal(res.error, null);
  assert.equal(res.values.length, 60);
  assert.equal(res.isBoolean, false);
  assert.equal(res.values[0], null);
  assert.ok(Number.isFinite(res.values[59]));

  const boolRes = evaluateFormula('rsi(close, 14) >= 0', bars);
  assert.equal(boolRes.isBoolean, true);
  assert.equal(boolRes.values[59], 1);

  assert.throws(() => parseFormulaAST('window.alert(1)'));
  assert.throws(() => parseFormulaAST('unknownFn(close, 5)'));
});

test('Pine Script engine: multi-line assignments, crossover, plot/hline/plotshape, and pane directive', () => {
  const bars = makeSyntheticBars(90, 100);
  const script = [
    '// @pane=sub',
    'fast = ema(close, 5)',
    'slow = ema(close, 14)',
    'plot(fast, "Hızlı", "#38bdf8")',
    'plot(slow, "Yavaş", "#f59e0b")',
    'hline(100, "Eşik", "#64748b")',
    'plotshape(crossover(fast, slow), "AL", "#10b981")'
  ].join('\n');
  const res = evaluatePineScript(script, bars, 'main');
  assert.equal(res.ok, true);
  assert.equal(res.error, null);
  assert.equal(res.pane, 'sub');
  assert.equal(res.plots.length, 2);
  assert.equal(res.hlines.length, 1);
  assert.ok(res.plots[0].data.length > 50);
  assert.ok(Array.isArray(res.markers));

  const bad = evaluatePineScript('close = 5', bars, 'main');
  assert.equal(bad.ok, false);
  assert.ok(bad.error.length > 0);
});

test('Chart converters & indicator-on-indicator: Renko, Kagi, Range, PnF, LineBreak, MTF EMA, RSI-MA, OBV-EMA, Treemap', () => {
  const bars = makeSyntheticBars(140, 100);
  const converters = [
    convertToRenkoBars(bars),
    convertToKagiBars(bars),
    convertToRangeBars(bars),
    convertToPointAndFigureBars(bars),
    convertToLineBreakBars(bars, 3)
  ];
  converters.forEach(series => {
    assert.ok(Array.isArray(series) && series.length >= 2);
    for (let i = 0; i < series.length; i++) {
      const b = series[i];
      assert.ok(Number.isFinite(b.open) && Number.isFinite(b.high) && Number.isFinite(b.low) && Number.isFinite(b.close));
      assert.ok(b.low <= Math.min(b.open, b.close) + 1e-6);
      assert.ok(b.high >= Math.max(b.open, b.close) - 1e-6);
      if (i > 0) assert.ok(b.time > series[i - 1].time);
    }
  });

  const rsiMa = calcRSISignal(bars, 14, 9);
  assert.ok(rsiMa.length > 50);
  rsiMa.forEach(pt => assert.ok(pt.value >= 0 && pt.value <= 100));

  const obvEma = calcOBVEma(bars, 20);
  assert.equal(obvEma.length, bars.length);

  const mtfEma = calcMTFIndicatorEMA(bars, 4, 21);
  assert.equal(mtfEma.length, bars.length);

  const tm = computeSquarifiedTreemap(
    [{ symbol: 'A', weight: 50 }, { symbol: 'B', weight: 30 }, { symbol: 'C', weight: 20 }],
    0, 0, 500, 250
  );
  assert.equal(tm.length, 3);
  const totalArea = tm.reduce((s, r) => s + r.w * r.h, 0);
  assert.ok(Math.abs(totalArea - 500 * 250) < 1e-3);
});

test('Pro engines & Drawing Alerts: FRVP, Footprint, SMC, Replay Practice & Trend/Zone Alerts', () => {
  const bars = makeSyntheticBars(90, 50000);
  const frvp = computeFixedRangeVolumeProfile(bars, 10, 70, 24);
  assert.equal(frvp.bins.length, 24);
  assert.ok(frvp.pocPrice > 0 && frvp.vahPrice >= frvp.valPrice);

  const fp = computeFootprintSeries(bars);
  assert.equal(fp.length, bars.length);
  fp.forEach(item => {
    assert.ok(item.buyVol >= 0 && item.sellVol >= 0);
    assert.ok(Math.abs((item.buyVol + item.sellVol) - bars[item.idx].volume) < 1e-4);
  });

  const smc = detectSmartMoneyStructures(bars);
  assert.ok(Array.isArray(smc.fvgs));
  assert.ok(Array.isArray(smc.orderBlocks));
  assert.ok(Array.isArray(smc.structures));

  assert.ok(applyReplaySpreadSlippage(100, 'long', 2, 1) > 100);
  assert.ok(applyReplaySpreadSlippage(100, 'short', 2, 1) < 100);
  assert.equal(classifyTradingSession(Date.UTC(2025, 0, 1, 3, 0, 0) / 1000), 'asia');
  assert.equal(classifyTradingSession(Date.UTC(2025, 0, 1, 9, 0, 0) / 1000), 'london');
  assert.equal(classifyTradingSession(Date.UTC(2025, 0, 1, 14, 0, 0) / 1000), 'ny');

  // Replay Practice trade lifecycle
  let rp = openReplayPracticeOrder({ balance: 10000, initialBalance: 10000, position: null, closedTrades: [] }, {
    symbol: 'BTCUSDT',
    side: 'long',
    qtyUsd: 2000,
    slPct: 2,
    tpPct: 4,
    bar: { time: 1700000000, close: 100 }
  });
  assert.ok(rp.position !== null);
  const unr = calcReplayPracticeUnrealized(rp.position, 102);
  assert.ok(unr.pnlUsd > 0 && unr.rMultiple > 0);
  const step1 = stepReplayPracticeBar(rp, { time: 1700000900, high: 106, low: 99.5, close: 105 });
  assert.ok(step1.closedEvent !== null);
  assert.equal(step1.closedEvent.reason, 'TP');
  assert.equal(step1.state.position, null);
  const sum = summarizeReplayPractice(step1.state);
  assert.equal(sum.totalTrades, 1);
  assert.equal(sum.winRate, 100);
  assert.ok(sum.netPnl > 0);

  // Drawing alerts
  const lineDraw = { type: 'hline', p1: { price: 105 } };
  assert.equal(
    evaluateDrawingAlert({ condition: 'trend_cross_up' }, { time: 100, close: 104 }, { time: 200, close: 106 }, lineDraw),
    true
  );
  assert.equal(
    evaluateDrawingAlert({ condition: 'trend_cross_down' }, { time: 100, close: 106 }, { time: 200, close: 104 }, lineDraw),
    true
  );
  assert.equal(
    evaluateDrawingAlert({ condition: 'zone_enter' }, { time: 100, close: 90 }, { time: 200, high: 102, low: 99, close: 101 }, {
      type: 'rect',
      p1: { price: 100 },
      p2: { price: 105 }
    }),
    true
  );
});

test('Backtest engine: strategy execution, sessionFilter, Buy&Hold benchmark, multi-compare, and Kelly metrics', () => {
  const bars = makeSyntheticBars(160, 100);
  const bt = runStrategyBacktest(bars, { strategy: 'ema_cross', capital: 10000, slPct: 1.5, tpPct: 3.0 });
  assert.equal(bt.strategy, 'ema_cross');
  assert.ok(Number.isFinite(bt.finalEquity) && bt.finalEquity > 0);
  assert.ok(bt.equityCurve.length >= 1);
  assert.ok(Array.isArray(bt.buyAndHoldCurve) && bt.buyAndHoldCurve.length >= 1);
  assert.ok(Number.isFinite(bt.buyAndHoldRetPct));
  assert.ok(bt.maxDdPct >= 0 && bt.maxDdPct <= 100);

  const btAsia = runStrategyBacktest(bars, { strategy: 'ema_cross', capital: 10000, sessionFilter: 'asia' });
  btAsia.trades.forEach(t => assert.equal(t.session, 'asia'));

  const cmp = runMultiStrategyCompare(bars, { capital: 10000 });
  assert.equal(cmp.length, 6);
  for (let i = 1; i < cmp.length; i++) {
    assert.ok(cmp[i - 1].netRetPct >= cmp[i].netRetPct);
  }

  const kelly = computeKellyAndExpectancy([{ pnl: 200 }, { pnl: -100 }, { pnl: 250 }, { pnl: -100 }], 10000);
  assert.ok(kelly.expectancyUsd > 0);
  assert.ok(kelly.kellyPct >= 0 && kelly.kellyPct <= 25);
});

test('Core config & DataLayer: sessions, shortcuts, OHLC snap, feature flag, and Brownian bridge bars', () => {
  assert.equal(FEATURE_FLAGS.SHOW_TRADING, false);

  const londonUtc = Date.UTC(2025, 4, 5, 8, 30, 0);
  const sessions = computeGlobalSessionsStatus(londonUtc);
  assert.equal(sessions.length, 4);
  const london = sessions.find(s => s.id === 'london_kz');
  assert.equal(london.isOpen, true);
  assert.equal(london.statusLabel, 'Açık');

  assert.equal(formatPrice(1234.5, 2), '1.234,50');
  assert.equal(computeBarCountdownSec('15m', 900 * 1000 + 300 * 1000), 600);

  const proj = projectSpherePoint(0, 0, 0, 0, 100, 200, 120);
  assert.equal(proj.visible, true);
  assert.ok(Math.abs(proj.x - 200) < 1e-6 && Math.abs(proj.y - 120) < 1e-6);

  assert.deepEqual(resolveChartShortcutAction({ key: 't', inInput: false }, { route: 'chart' }), { type: 'tool', tool: 'trendline' });
  assert.equal(resolveChartShortcutAction({ key: 't', inInput: true }, { route: 'chart' }), null);

  assert.equal(snapPriceToBarOHLC(104.7, { open: 100, high: 105, low: 98, close: 102 }), 105);

  ['BTCUSDT', 'EURUSD', 'SPX', 'XU100'].forEach(sym => {
    const asset = DataLayer.findAsset(sym);
    const bars = DataLayer.generateSampleBars(asset, '15m', 120);
    assert.equal(bars.length, 120);
    for (let i = 0; i < bars.length; i++) {
      const b = bars[i];
      assert.ok(Number.isFinite(b.open) && Number.isFinite(b.high) && Number.isFinite(b.low) && Number.isFinite(b.close));
      assert.ok(b.low <= Math.min(b.open, b.close) + 1e-6);
      assert.ok(b.high >= Math.max(b.open, b.close) - 1e-6);
      assert.ok(b.volume > 0);
      if (i > 0) assert.ok(b.time > bars[i - 1].time);
    }
    const last = bars[bars.length - 1];
    assert.ok(Math.abs(last.close - Number(asset.price.toFixed(asset.decimals))) < Math.pow(10, -asset.decimals) * 2);
  });
});

test('Supercharts v2 math & indicators: VWMA, HMA, MFI, CMF, ROC, Pivot H/L, Price Gaps', () => {
  const bars = makeSyntheticBars(140, 100);
  const vwma = calcVWMA(bars, 20);
  assert.equal(vwma.length, 121);
  vwma.forEach(pt => assert.ok(Number.isFinite(pt.value) && pt.value > 0));

  const hma = calcHMA(bars, 20);
  assert.ok(hma.length > 80);
  hma.forEach(pt => assert.ok(Number.isFinite(pt.value) && pt.value > 0));

  const mfi = calcMFI(bars, 14);
  assert.ok(mfi.length > 100);
  mfi.forEach(pt => assert.ok(pt.value >= 0 && pt.value <= 100));

  const cmf = calcCMF(bars, 20);
  assert.equal(cmf.length, 121);
  cmf.forEach(pt => assert.ok(pt.value >= -1 && pt.value <= 1));

  const roc = calcROC(bars, 12);
  assert.equal(roc.length, 128);
  roc.forEach(pt => assert.ok(Number.isFinite(pt.value)));

  const swingBars = Array.from({ length: 40 }, (_, i) => {
    const val = 100 + Math.sin(i * 0.7) * 10;
    return {
      time: 1700000000 + i * 900,
      open: val - 0.5,
      high: val + 1,
      low: val - 1,
      close: val + 0.5,
      volume: 1500
    };
  });
  const pivots = detectPivotHighLow(swingBars, 3, 3);
  assert.ok(Array.isArray(pivots) && pivots.length > 0);
  pivots.forEach(mk => assert.ok(mk.text === 'PH' || mk.text === 'PL'));

  // Inject an unmitigated upward gap cleanly at the end of a copy
  const gapBars = bars.slice(0, 30).map(b => ({ ...b }));
  const lastGapPrev = gapBars[gapBars.length - 2];
  gapBars[gapBars.length - 1] = {
    time: lastGapPrev.time + 900,
    open: lastGapPrev.high + 5,
    high: lastGapPrev.high + 7,
    low: lastGapPrev.high + 4,
    close: lastGapPrev.high + 6,
    volume: 2200
  };
  const gaps = detectPriceGaps(gapBars, 0.08);
  assert.ok(gaps.length >= 1);
  assert.equal(gaps[gaps.length - 1].dir, 'up');
  assert.ok(gaps[gaps.length - 1].pct > 1);
});

test('Supercharts v2 config helpers: custom TF, bar resampling, countdown progress, 45° angle snap & shortcuts', () => {
  const tf10 = parseCustomTimeframe('10dk');
  assert.ok(tf10 && tf10.tf === '10m' && tf10.sec === 600 && tf10.custom === true && tf10.baseInterval === '5m');
  assert.equal(tf10.binanceInterval, null);
  assert.equal(tf10.binanceInterval || tf10.baseInterval || '1m', '5m');

  const tf7 = parseCustomTimeframe('7m');
  assert.ok(tf7 && tf7.tf === '7m' && tf7.sec === 420 && tf7.custom === true && tf7.binanceInterval === null && tf7.baseInterval === '1m');

  const tf2h = parseCustomTimeframe('2h');
  assert.ok(tf2h && tf2h.tf === '2h' && tf2h.sec === 7200 && tf2h.binanceInterval === '2h');
  assert.equal(parseCustomTimeframe('bad_tf'), null);

  // Resample 15m bars -> 30m bars (900s -> 1800s)
  const base15m = [
    { time: 1800, open: 100, high: 104, low: 98, close: 102, volume: 10 },
    { time: 2700, open: 102, high: 108, low: 101, close: 107, volume: 15 },
    { time: 3600, open: 107, high: 109, low: 103, close: 104, volume: 20 }
  ];
  const res30m = resampleBars(base15m, 1800);
  assert.equal(res30m.length, 2);
  assert.equal(res30m[0].open, 100);
  assert.equal(res30m[0].high, 108);
  assert.equal(res30m[0].low, 98);
  assert.equal(res30m[0].close, 107);
  assert.equal(res30m[0].volume, 25);

  const progMid = computeBarCountdownProgress('15m', 900 * 1000 + 450 * 1000);
  assert.equal(progMid, 50);

  // 45° angle snap check (~38° -> snaps near 45° where dx == dy)
  const snapped = snapAnglePoint({ x: 100, y: 100 }, { x: 200, y: 180 });
  assert.ok(Math.abs((snapped.x - 100) - (snapped.y - 100)) < 1e-6);

  // Extended keyboard shortcuts
  assert.deepEqual(resolveChartShortcutAction({ key: 'i', altKey: true, inInput: false }, { route: 'chart' }), { type: 'scaleInvert' });
  assert.deepEqual(resolveChartShortcutAction({ key: 'ArrowUp', altKey: true, inInput: false }, { route: 'chart' }), { type: 'stepSymbol', dir: -1 });
  assert.deepEqual(resolveChartShortcutAction({ key: 'ArrowDown', altKey: true, inInput: false }, { route: 'chart' }), { type: 'stepSymbol', dir: 1 });
  assert.deepEqual(resolveChartShortcutAction({ key: 'c', ctrlKey: true, inInput: false }, { route: 'chart', hasSelected: true }), { type: 'copyDrawing' });
  assert.deepEqual(resolveChartShortcutAction({ key: 'v', ctrlKey: true, inInput: false }, { route: 'chart' }), { type: 'pasteDrawing' });
  assert.deepEqual(resolveChartShortcutAction({ key: 'm', ctrlKey: true, shiftKey: true, inInput: false }, { route: 'chart' }), { type: 'cycleCrosshair' });
  assert.deepEqual(resolveChartShortcutAction({ key: 'H', shiftKey: true, inInput: false }, { route: 'chart' }), { type: 'toggleHideDrawings' });
  assert.deepEqual(resolveChartShortcutAction({ key: '0', inInput: false }, { route: 'chart' }), { type: 'resetScale' });
});

test('Drawing styles & timeframe visibility: normalizeDrawingLineStyle and isDrawingVisibleForTimeframe', () => {
  assert.equal(normalizeDrawingLineStyle({ lineStyle: 'solid' }), '');
  assert.equal(normalizeDrawingLineStyle({ lineStyle: 'dashed' }), '6 4');
  assert.equal(normalizeDrawingLineStyle({ lineStyle: 'dotted' }), '2 3');
  assert.equal(normalizeDrawingLineStyle({ lineStyle: 'dashdot' }), '9 3 2 3');
  assert.equal(normalizeDrawingLineStyle({ dashed: true }), '6 4');
  assert.equal(normalizeDrawingLineStyle({}), '');

  assert.equal(isDrawingVisibleForTimeframe({ tfVisibility: 'all' }, '1d'), true);
  assert.equal(isDrawingVisibleForTimeframe({ tfVisibility: 'intraday' }, '15m'), true);
  assert.equal(isDrawingVisibleForTimeframe({ tfVisibility: 'intraday' }, '10m'), true);
  assert.equal(isDrawingVisibleForTimeframe({ tfVisibility: 'intraday' }, '1d'), false);
  assert.equal(isDrawingVisibleForTimeframe({ tfVisibility: 'swing' }, '4h'), true);
  assert.equal(isDrawingVisibleForTimeframe({ tfVisibility: 'swing' }, '5m'), false);
  assert.equal(isDrawingVisibleForTimeframe({ tfVisibility: 'custom', customTFs: ['15m', '1h'] }, '15m'), true);
  assert.equal(isDrawingVisibleForTimeframe({ tfVisibility: 'custom', customTFs: ['15m', '1h'] }, '4h'), false);
  assert.equal(isDrawingVisibleForTimeframe({ tfVisibility: 'custom', customTFs: ['10m'] }, '10m'), true);
});

test('Multi-chart bidirectional sync: findNearestBarForTime and computeBidirectionalRangeSync', () => {
  assert.equal(findNearestBarForTime([], 1000), null);
  const bars1h = Array.from({ length: 30 }, (_, i) => ({
    time: 1700000000 + i * 3600,
    close: 100 + i
  }));
  // Exact match
  assert.equal(findNearestBarForTime(bars1h, bars1h[5].time).close, 105);
  // In-between snap (<= target)
  assert.equal(findNearestBarForTime(bars1h, bars1h[5].time + 1800).close, 105);
  // Before first & after last
  assert.equal(findNearestBarForTime(bars1h, bars1h[0].time - 500).close, 100);
  assert.equal(findNearestBarForTime(bars1h, bars1h[29].time + 9999).close, 129);

  // Overlapping 15m -> 1h range sync
  const bars15m = Array.from({ length: 120 }, (_, i) => ({
    time: 1700000000 + i * 900,
    close: 100 + i * 0.25
  }));
  const synced = computeBidirectionalRangeSync(bars15m, { from: 40, to: 80 }, bars1h);
  assert.ok(synced && Number.isFinite(synced.from) && Number.isFinite(synced.to));
  assert.ok(synced.to > synced.from);
  // 40 * 900s = 10h (idx ~10), 80 * 900s = 20h (idx ~20)
  assert.ok(Math.abs(synced.from - 10) <= 1.5, `Expected from near 10, got ${synced.from}`);
  assert.ok(Math.abs(synced.to - 20) <= 1.5, `Expected to near 20, got ${synced.to}`);

  // Non-overlapping fallback returns finite valid range
  const farBars = Array.from({ length: 40 }, (_, i) => ({
    time: 1800000000 + i * 3600,
    close: 200 + i
  }));
  const fallback = computeBidirectionalRangeSync(bars15m, { from: 80, to: 119 }, farBars);
  assert.ok(fallback && Number.isFinite(fallback.from) && Number.isFinite(fallback.to));
  assert.ok(fallback.to > fallback.from);

  // Invalid inputs return null
  assert.equal(computeBidirectionalRangeSync(bars15m, null, bars1h), null);
  assert.equal(computeBidirectionalRangeSync([bars15m[0]], { from: 0, to: 10 }, bars1h), null);
});

test('Pro indicators v4: Parabolic SAR & TTM Squeeze calculations', () => {
  const bars = makeSyntheticBars(90, 100);
  const psar = calcParabolicSAR(bars);
  assert.equal(psar.length, bars.length - 1);
  psar.forEach(pt => {
    assert.ok(Number.isFinite(pt.value));
    assert.ok(pt.dir === 1 || pt.dir === -1);
    assert.ok(pt.color === '#10b981' || pt.color === '#f43f5e');
  });
  assert.deepEqual(calcParabolicSAR(bars.slice(0, 2)), []);

  const sqz = calcTTMSqueeze(bars, 20, 2, 1.5);
  assert.equal(sqz.length, bars.length - 19);
  sqz.forEach(pt => {
    assert.equal(typeof pt.squeezeOn, 'boolean');
    assert.ok(Number.isFinite(pt.momentum));
    assert.ok(pt.bbUpper >= pt.bbLower);
    assert.ok(pt.kcUpper >= pt.kcLower);
  });
});

test('Shareable chart URL helpers: buildChartShareUrl & parseChartShareParams sanitize input', () => {
  const url = buildChartShareUrl({ symbol: 'ethusdt<script>', interval: '2h', layout: '4' }, 'https://example.com/');
  assert.equal(url, 'https://example.com/?sym=ETHUSDTSCRIPT&tf=2h&layout=4#chart');

  const parsed = parseChartShareParams('?sym=solusdt&tf=15m&layout=4');
  assert.deepEqual(parsed, { symbol: 'SOLUSDT', interval: '15m', layout: '4' });

  const invalidLayout = parseChartShareParams('?sym=BTCUSDT&tf=1h&layout=99');
  assert.deepEqual(invalidLayout, { symbol: 'BTCUSDT', interval: '1h', layout: null });

  assert.equal(parseChartShareParams(''), null);
});




