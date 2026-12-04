// ============================================================================
// ApexChart Pure Backtest, Monte Carlo, Parameter Optimizer & Walk-Forward Engine
// Extracted from index.html for modular architecture and deterministic testing.
// ============================================================================
import { calcEMA, calcRSI, calcBollinger, calcSupertrend, calcMACD } from './indicator_math.js';
import { applyReplaySpreadSlippage, classifyTradingSession } from './pro_engines.js';

export const STRATEGY_META = [
  { id: 'ema_cross', name: 'EMA 9 / 21 Kesişimi', color: '#2962ff' },
  { id: 'rsi_mr', name: 'RSI (30 Al / 70 Sat)', color: '#a855f7' },
  { id: 'bb_break', name: 'Bollinger Bant Dönüşü', color: '#06b6d4' },
  { id: 'supertrend', name: 'Supertrend (10, 3)', color: '#089981' },
  { id: 'macd_cross', name: 'MACD (12, 26, 9) Kesişimi', color: '#f59e0b' },
  { id: 'vwap_pullback', name: 'VWAP Dönüş & Trend', color: '#ec4899' }
];

export function runStrategyBacktest(bars, opts) {
  const strategy = opts?.strategy || 'ema_cross';
  const capital = Math.max(100, Number(opts?.capital) || 10000);
  const slPct = Math.max(0.1, Number(opts?.slPct) || 1.5) / 100;
  const tpPct = Math.max(0.1, Number(opts?.tpPct) || 3.0) / 100;
  const feePct = Math.max(0, Number(opts?.feePct) || 0.04) / 100;
  const spreadBps = Math.max(0, Number(opts?.spreadBps ?? 2));
  const slippageBps = Math.max(0, Number(opts?.slippageBps ?? 1));
  const sessionFilter = String(opts?.sessionFilter || 'all');
  const emptySessions = {
    asia: { count: 0, wins: 0, pnl: 0 },
    london: { count: 0, wins: 0, pnl: 0 },
    ny: { count: 0, wins: 0, pnl: 0 }
  };
  if (!bars || bars.length < 35) {
    return {
      strategy,
      netRetPct: 0,
      winRate: 0,
      profitFactor: 0,
      sharpe: 0,
      maxDdPct: 0,
      trades: [],
      markers: [],
      equityCurve: [capital],
      buyAndHoldCurve: [capital],
      buyAndHoldRetPct: 0,
      finalEquity: capital,
      sessionBreakdown: emptySessions
    };
  }

  const ema9Map = new Map(calcEMA(bars, 9).map(x => [x.time, x.value]));
  const ema21Map = new Map(calcEMA(bars, 21).map(x => [x.time, x.value]));
  const rsiMap = new Map(calcRSI(bars, 14).map(x => [x.time, x.value]));
  const bb = calcBollinger(bars, 20, 2);
  const bbUMap = new Map(bb.upper.map(x => [x.time, x.value]));
  const bbLMap = new Map(bb.lower.map(x => [x.time, x.value]));
  const stArr = calcSupertrend(bars, 10, 3);
  const stMap = new Map(stArr.map(x => [x.time, x]));
  const macdObj = calcMACD(bars);
  const macdMap = new Map((macdObj.macd || []).map(x => [x.time, x.value]));
  const sigMap = new Map((macdObj.sig || macdObj.signal || []).map(x => [x.time, x.value]));
  const vwapMap = new Map();
  let cumPV = 0, cumV = 0;
  bars.forEach(b => {
    const tp = (b.high + b.low + b.close) / 3;
    const v = Math.max(1, Number(b.volume || 1));
    cumPV += tp * v;
    cumV += v;
    vwapMap.set(b.time, cumPV / cumV);
  });

  let equity = capital;
  let peak = capital;
  let maxDdPct = 0;
  let pos = null;
  const trades = [];
  const markers = [];
  const equityCurve = [capital];
  const firstClose = Math.max(1e-9, Number(bars[22]?.close || bars[0]?.close || 1));
  const buyAndHoldCurve = [capital];

  const closePos = (bar, rawExitPx, reason) => {
    const exitSide = pos.side === 'long' ? 'short' : 'long';
    const exitPx = applyReplaySpreadSlippage(rawExitPx, exitSide, spreadBps, slippageBps);
    const rawRet = pos.side === 'long' ? (exitPx - pos.entry) / pos.entry : (pos.entry - exitPx) / pos.entry;
    const netRet = rawRet - (feePct * 2);
    const pnl = pos.size * netRet;
    equity += pnl;
    equityCurve.push(Number(equity.toFixed(2)));
    buyAndHoldCurve.push(Number((capital * ((Number(bar.close) || firstClose) / firstClose)).toFixed(2)));
    if (equity > peak) peak = equity;
    const dd = peak > 0 ? ((peak - equity) / peak) * 100 : 0;
    if (dd > maxDdPct) maxDdPct = dd;
    const rMult = slPct > 0 ? netRet / slPct : 0;
    const session = classifyTradingSession(pos.entryTime);
    trades.push({
      idx: trades.length + 1,
      side: pos.side,
      entry: pos.entry,
      exit: exitPx,
      entryTime: pos.entryTime,
      session,
      retPct: netRet * 100,
      pnl,
      rMultiple: Number(rMult.toFixed(2)),
      reason
    });
    markers.push({
      time: bar.time,
      position: pos.side === 'long' ? 'aboveBar' : 'belowBar',
      color: pnl >= 0 ? '#089981' : '#f23645',
      shape: 'circle',
      text: pnl >= 0 ? '+K' : '-Z'
    });
    pos = null;
  };

  for (let i = 22; i < bars.length; i++) {
    const prev = bars[i - 1];
    const bar = bars[i];

    if (pos) {
      if (pos.side === 'long') {
        if (bar.low <= pos.sl) closePos(bar, pos.sl, 'SL');
        else if (bar.high >= pos.tp) closePos(bar, pos.tp, 'TP');
      } else {
        if (bar.high >= pos.sl) closePos(bar, pos.sl, 'SL');
        else if (bar.low <= pos.tp) closePos(bar, pos.tp, 'TP');
      }
    }

    let sig = 0;
    if (strategy === 'ema_cross') {
      const e9p = ema9Map.get(prev.time), e21p = ema21Map.get(prev.time);
      const e9 = ema9Map.get(bar.time), e21 = ema21Map.get(bar.time);
      if (e9p && e21p && e9 && e21) {
        if (e9p <= e21p && e9 > e21) sig = 1;
        else if (e9p >= e21p && e9 < e21) sig = -1;
      }
    } else if (strategy === 'rsi_mr') {
      const rp = rsiMap.get(prev.time), rc = rsiMap.get(bar.time);
      if (rp !== undefined && rc !== undefined) {
        if (rp <= 30 && rc > 30) sig = 1;
        else if (rp >= 70 && rc < 70) sig = -1;
      }
    } else if (strategy === 'bb_break') {
      const l = bbLMap.get(bar.time), u = bbUMap.get(bar.time);
      if (l && u) {
        if (prev.close < l && bar.close >= l) sig = 1;
        else if (prev.close > u && bar.close <= u) sig = -1;
      }
    } else if (strategy === 'supertrend') {
      const sp = stMap.get(prev.time), sc = stMap.get(bar.time);
      if (sp && sc && sp.color !== sc.color) {
        sig = sc.color === '#089981' ? 1 : -1;
      }
    } else if (strategy === 'macd_cross') {
      const mp = macdMap.get(prev.time), sp = sigMap.get(prev.time);
      const mc = macdMap.get(bar.time), sc = sigMap.get(bar.time);
      if (mp !== undefined && sp !== undefined && mc !== undefined && sc !== undefined) {
        if (mp <= sp && mc > sc) sig = 1;
        else if (mp >= sp && mc < sc) sig = -1;
      }
    } else if (strategy === 'vwap_pullback') {
      const vp = vwapMap.get(prev.time), vc = vwapMap.get(bar.time);
      const e21 = ema21Map.get(bar.time);
      if (vp && vc && e21) {
        if (prev.close <= vp && bar.close > vc && bar.close > e21) sig = 1;
        else if (prev.close >= vp && bar.close < vc && bar.close < e21) sig = -1;
      }
    }

    if (sig !== 0) {
      if (pos && ((sig === 1 && pos.side === 'short') || (sig === -1 && pos.side === 'long'))) {
        closePos(bar, bar.close, 'Ters Sinyal');
      }
      const barSession = classifyTradingSession(bar.time);
      const sessionAllowed = sessionFilter === 'all' || barSession === sessionFilter;
      if (!pos && sessionAllowed) {
        const side = sig === 1 ? 'long' : 'short';
        const entry = applyReplaySpreadSlippage(bar.close, side, spreadBps, slippageBps);
        pos = {
          side,
          entry,
          entryTime: bar.time,
          size: equity,
          sl: side === 'long' ? entry * (1 - slPct) : entry * (1 + slPct),
          tp: side === 'long' ? entry * (1 + tpPct) : Math.max(0.00001, entry * (1 - tpPct))
        };
        markers.push({
          time: bar.time,
          position: side === 'long' ? 'belowBar' : 'aboveBar',
          color: side === 'long' ? '#2962ff' : '#f59e0b',
          shape: side === 'long' ? 'arrowUp' : 'arrowDown',
          text: side === 'long' ? 'BT AL' : 'BT SAT'
        });
      }
    }
  }

  if (pos) closePos(bars[bars.length - 1], bars[bars.length - 1].close, 'Test Sonu');

  const wins = trades.filter(t => t.pnl > 0);
  const losses = trades.filter(t => t.pnl < 0);
  const grossWin = wins.reduce((s, t) => s + t.pnl, 0);
  const grossLoss = Math.abs(losses.reduce((s, t) => s + t.pnl, 0));
  const profitFactor = grossLoss > 0 ? (grossWin / grossLoss) : (grossWin > 0 ? 9.99 : 0);
  const winRate = trades.length ? (wins.length / trades.length) * 100 : 0;
  const netRetPct = ((equity - capital) / capital) * 100;

  const rets = trades.map(t => t.retPct);
  const meanR = rets.length ? rets.reduce((s, x) => s + x, 0) / rets.length : 0;
  const variance = rets.length > 1 ? rets.reduce((s, x) => s + Math.pow(x - meanR, 2), 0) / (rets.length - 1) : 0;
  const stdR = Math.sqrt(variance);
  const sharpe = stdR > 0 ? (meanR / stdR) * Math.sqrt(trades.length) : 0;

  const sessionBreakdown = {
    asia: { count: 0, wins: 0, pnl: 0 },
    london: { count: 0, wins: 0, pnl: 0 },
    ny: { count: 0, wins: 0, pnl: 0 }
  };
  trades.forEach(t => {
    const s = sessionBreakdown[t.session] || sessionBreakdown.ny;
    s.count += 1;
    if (t.pnl > 0) s.wins += 1;
    s.pnl += t.pnl;
  });

  const lastClose = Math.max(1e-9, Number(bars[bars.length - 1]?.close || firstClose));
  const buyAndHoldRetPct = ((lastClose - firstClose) / firstClose) * 100;
  if (buyAndHoldCurve.length === 1) {
    buyAndHoldCurve.push(Number((capital * (lastClose / firstClose)).toFixed(2)));
    equityCurve.push(Number(equity.toFixed(2)));
  }

  return {
    strategy,
    netRetPct,
    winRate,
    profitFactor,
    sharpe,
    maxDdPct,
    trades,
    markers,
    equityCurve,
    buyAndHoldCurve,
    buyAndHoldRetPct,
    finalEquity: equity,
    sessionBreakdown
  };
}

export function runMultiStrategyCompare(bars, opts) {
  return STRATEGY_META.map(meta => {
    const res = runStrategyBacktest(bars, { ...opts, strategy: meta.id });
    return { ...meta, ...res };
  }).sort((a, b) => b.netRetPct - a.netRetPct);
}

export function runMonteCarloSimulation(trades, capital = 10000, iterations = 1000, ddLimitPct = 5) {
  const srcRets = (trades || []).map(t => (Number(t.retPct || 0) / 100));
  const steps = Math.max(12, Math.min(60, srcRets.length || 20));
  const pool = srcRets.length ? srcRets : [-0.012, 0.022, -0.01, 0.018, 0.025, -0.015];
  const stepBuckets = Array.from({ length: steps + 1 }, () => []);
  let propFailCount = 0;
  let ruinCount = 0;

  for (let sim = 0; sim < iterations; sim++) {
    let eq = capital;
    let peak = capital;
    let maxDd = 0;
    stepBuckets[0].push(eq);
    for (let k = 1; k <= steps; k++) {
      const r = pool[Math.floor(Math.random() * pool.length)];
      eq = Math.max(capital * 0.1, eq * (1 + r));
      if (eq > peak) peak = eq;
      const dd = ((peak - eq) / peak) * 100;
      if (dd > maxDd) maxDd = dd;
      stepBuckets[k].push(eq);
    }
    if (maxDd >= ddLimitPct) propFailCount++;
    if (eq <= capital * 0.5) ruinCount++;
  }

  const pct = (arr, q) => {
    const s = [...arr].sort((a, b) => a - b);
    const idx = Math.min(s.length - 1, Math.max(0, Math.floor((s.length - 1) * q)));
    return Number(s[idx].toFixed(2));
  };
  const p5 = stepBuckets.map(b => pct(b, 0.05));
  const p50 = stepBuckets.map(b => pct(b, 0.50));
  const p95 = stepBuckets.map(b => pct(b, 0.95));
  return {
    steps,
    iterations,
    p5,
    p50,
    p95,
    p5RetPct: ((p5[steps] - capital) / capital) * 100,
    medianRetPct: ((p50[steps] - capital) / capital) * 100,
    p95RetPct: ((p95[steps] - capital) / capital) * 100,
    propFailProbPct: (propFailCount / iterations) * 100,
    ruinProbPct: (ruinCount / iterations) * 100
  };
}

export function runParameterOptimizer(bars, opts) {
  const baseSl = Math.max(0.4, Number(opts?.slPct) || 1.5);
  const combos = [
    { slPct: Number((baseSl * 0.65).toFixed(2)), rr: 1.5 },
    { slPct: Number((baseSl * 0.65).toFixed(2)), rr: 2.5 },
    { slPct: Number(baseSl.toFixed(2)), rr: 2.0 },
    { slPct: Number(baseSl.toFixed(2)), rr: 3.0 },
    { slPct: Number((baseSl * 1.4).toFixed(2)), rr: 2.0 },
    { slPct: Number((baseSl * 1.4).toFixed(2)), rr: 3.0 }
  ];
  return combos.map(c => {
    const tpPct = Number((c.slPct * c.rr).toFixed(2));
    const res = runStrategyBacktest(bars, { ...opts, slPct: c.slPct, tpPct });
    return { ...c, tpPct, ...res };
  }).sort((a, b) => b.netRetPct - a.netRetPct);
}

export function computeKellyAndExpectancy(history, initialBalance = 10000) {
  const list = history || [];
  if (!list.length) {
    return { expectancyUsd: 0, kellyPct: 0, avgR: 0, rValues: [] };
  }
  const wins = list.filter(h => h.pnl > 0);
  const losses = list.filter(h => h.pnl < 0);
  const wr = wins.length / list.length;
  const avgW = wins.length ? wins.reduce((s, h) => s + h.pnl, 0) / wins.length : 0;
  const avgL = losses.length ? Math.abs(losses.reduce((s, h) => s + h.pnl, 0)) / losses.length : 0;
  const expectancyUsd = (wr * avgW) - ((1 - wr) * avgL);
  const payRatio = avgL > 0 ? (avgW / avgL) : (avgW > 0 ? 2 : 0);
  const rawKelly = payRatio > 0 ? (wr - ((1 - wr) / payRatio)) * 100 : 0;
  const kellyPct = Math.max(0, Math.min(25, rawKelly * 0.5));
  const baseRisk = avgL > 0 ? avgL : Math.max(25, (Number(initialBalance) || 10000) * 0.01);
  const rValues = list.map(h => Number(((h.pnl || 0) / baseRisk).toFixed(2)));
  const avgR = rValues.length ? rValues.reduce((s, r) => s + r, 0) / rValues.length : 0;
  return { expectancyUsd, kellyPct, avgR, rValues };
}

export function computeSessionBreakdown(history) {
  const buckets = {
    asia: { label: 'Asya (00–08 UTC)', pnl: 0, count: 0, wins: 0 },
    london: { label: 'Londra (08–13 UTC)', pnl: 0, count: 0, wins: 0 },
    ny: { label: 'New York (13–21 UTC)', pnl: 0, count: 0, wins: 0 },
    after: { label: 'Kapanış (21–24 UTC)', pnl: 0, count: 0, wins: 0 }
  };
  (history || []).forEach(h => {
    const hr = new Date(h.closeTime || Date.now()).getUTCHours();
    const k = hr < 8 ? 'asia' : hr < 13 ? 'london' : hr < 21 ? 'ny' : 'after';
    buckets[k].pnl += Number(h.pnl || 0);
    buckets[k].count++;
    if (h.pnl > 0) buckets[k].wins++;
  });
  return Object.values(buckets);
}

export function runPortfolioBacktest(symbols, getBarsFn, opts) {
  const pool = (symbols || []).slice(0, 6);
  const capital = Math.max(100, Number(opts?.capital) || 10000);
  const perAssetCap = pool.length ? capital / pool.length : capital;
  const results = pool.map(sym => {
    const bars = getBarsFn(sym);
    const r = runStrategyBacktest(bars, { ...opts, capital: perAssetCap });
    return { symbol: sym, ...r };
  });
  const maxSteps = Math.max(2, ...results.map(r => (r.equityCurve || []).length));
  const combinedCurve = [];
  for (let i = 0; i < maxSteps; i++) {
    let sumEq = 0;
    results.forEach(r => {
      const c = r.equityCurve && r.equityCurve.length ? r.equityCurve : [perAssetCap];
      sumEq += c[Math.min(i, c.length - 1)];
    });
    combinedCurve.push(Number(sumEq.toFixed(2)));
  }
  const finalEq = combinedCurve[combinedCurve.length - 1] || capital;
  const totalTrades = results.reduce((s, r) => s + (r.trades?.length || 0), 0);
  const totalWins = results.reduce((s, r) => s + (r.trades || []).filter(t => t.pnl > 0).length, 0);
  let peak = capital, maxDdPct = 0;
  combinedCurve.forEach(eq => {
    if (eq > peak) peak = eq;
    const dd = peak > 0 ? ((peak - eq) / peak) * 100 : 0;
    if (dd > maxDdPct) maxDdPct = dd;
  });
  return {
    results,
    combinedCurve,
    netRetPct: ((finalEq - capital) / capital) * 100,
    winRate: totalTrades ? (totalWins / totalTrades) * 100 : 0,
    maxDdPct,
    totalTrades,
    finalEquity: finalEq
  };
}

export function runWalkForwardBacktest(bars, opts) {
  const capital = Math.max(100, Number(opts?.capital) || 10000);
  if (!bars || bars.length < 80) {
    return { isRes: null, oosRes: null, bestParams: { slPct: opts?.slPct || 1.5, tpPct: opts?.tpPct || 3.0 }, robustnessPct: 0, stitchedCurve: [capital], splitIdx: 0 };
  }
  const splitIdx = Math.max(40, Math.floor(bars.length * 0.7));
  const isBars = bars.slice(0, splitIdx);
  const oosBars = bars.slice(Math.max(0, splitIdx - 22));
  const optList = runParameterOptimizer(isBars, opts);
  const best = optList[0] || { slPct: Number(opts?.slPct) || 1.5, tpPct: Number(opts?.tpPct) || 3.0 };
  const isRes = runStrategyBacktest(isBars, { ...opts, capital, slPct: best.slPct, tpPct: best.tpPct });
  const oosStartCap = isRes.finalEquity || capital;
  const oosRes = runStrategyBacktest(oosBars, { ...opts, capital: oosStartCap, slPct: best.slPct, tpPct: best.tpPct });
  const isRet = isRes.netRetPct || 0;
  const oosRet = oosRes.netRetPct || 0;
  let robustnessPct = 0;
  if (isRet > 0 && oosRet > 0) robustnessPct = Math.min(120, (oosRet / isRet) * 100);
  else if (oosRet >= 0) robustnessPct = 65;
  else robustnessPct = Math.max(0, 40 + oosRet * 2);
  const stitchedCurve = [...isRes.equityCurve, ...oosRes.equityCurve.slice(1)];
  return {
    isRes,
    oosRes,
    bestParams: { slPct: best.slPct, tpPct: best.tpPct },
    robustnessPct,
    stitchedCurve,
    splitIdx
  };
}

export function computeTagAttribution(history) {
  const mapBucket = (arr, keyName, fallback) => {
    const m = new Map();
    (arr || []).forEach(h => {
      const tag = String(h[keyName] || fallback);
      if (!m.has(tag)) m.set(tag, { tag, count: 0, wins: 0, pnl: 0, rSum: 0, rCnt: 0 });
      const b = m.get(tag);
      b.count++;
      if (Number(h.pnl || 0) > 0) b.wins++;
      b.pnl += Number(h.pnl || 0);
      if (typeof h.rMultiple === 'number' && !isNaN(h.rMultiple)) {
        b.rSum += h.rMultiple;
        b.rCnt++;
      }
    });
    return Array.from(m.values()).map(b => ({
      ...b,
      winRate: b.count ? (b.wins / b.count) * 100 : 0,
      avgR: b.rCnt ? b.rSum / b.rCnt : 0
    })).sort((a, b) => b.pnl - a.pnl);
  };
  return {
    bySetup: mapBucket(history, 'setupTag', 'Genel'),
    byPsych: mapBucket(history, 'psychTag', 'Planlı')
  };
}
