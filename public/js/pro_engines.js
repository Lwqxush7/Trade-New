// Pure quantitative charting, Smart Money Concepts, Volume Profile, Footprint & Correlation engines.

export function computeFixedRangeVolumeProfile(bars, fromIdx = 0, toIdx = -1, bins = 28) {
  if (!Array.isArray(bars) || !bars.length) {
    return { bins: [], pocPrice: 0, vahPrice: 0, valPrice: 0, maxVol: 0, totalVol: 0, low: 0, high: 0 };
  }
  const start = Math.max(0, Math.floor(fromIdx));
  const end = toIdx < 0 ? bars.length - 1 : Math.min(bars.length - 1, Math.floor(toIdx));
  const slice = bars.slice(start, end + 1);
  if (!slice.length) {
    return { bins: [], pocPrice: 0, vahPrice: 0, valPrice: 0, maxVol: 0, totalVol: 0, low: 0, high: 0 };
  }

  let lo = Infinity;
  let hi = -Infinity;
  for (const b of slice) {
    if (b.low < lo) lo = b.low;
    if (b.high > hi) hi = b.high;
  }
  const span = Math.max(1e-9, hi - lo);
  const bucketCount = Math.max(8, Math.min(60, Math.floor(bins)));
  const step = span / bucketCount;

  const hist = Array.from({ length: bucketCount }, (_, i) => ({
    idx: i,
    priceLow: lo + i * step,
    priceHigh: lo + (i + 1) * step,
    midPrice: lo + (i + 0.5) * step,
    buyVol: 0,
    sellVol: 0,
    totalVol: 0
  }));

  for (const b of slice) {
    const vol = Math.max(1, Number(b.volume) || 100);
    const isBull = b.close >= b.open;
    const bLo = Math.max(0, Math.floor((b.low - lo) / step));
    const bHi = Math.min(bucketCount - 1, Math.floor((b.high - lo) / step));
    const touched = Math.max(1, bHi - bLo + 1);
    const perBin = vol / touched;
    // Skew slightly toward close bin for realistic TP/Close concentration
    const closeBin = Math.max(0, Math.min(bucketCount - 1, Math.floor((b.close - lo) / step)));
    for (let k = bLo; k <= bHi; k++) {
      const weight = k === closeBin ? 1.25 : 0.92;
      const v = perBin * weight;
      if (isBull) hist[k].buyVol += v * 0.62, hist[k].sellVol += v * 0.38;
      else hist[k].sellVol += v * 0.62, hist[k].buyVol += v * 0.38;
      hist[k].totalVol += v;
    }
  }

  let maxVol = 0;
  let pocIdx = 0;
  let totalVol = 0;
  hist.forEach((h, i) => {
    totalVol += h.totalVol;
    if (h.totalVol > maxVol) {
      maxVol = h.totalVol;
      pocIdx = i;
    }
  });

  // Compute 70% Value Area expanding outward from POC
  const targetVaVol = totalVol * 0.7;
  let accVol = hist[pocIdx].totalVol;
  let up = pocIdx;
  let dn = pocIdx;
  while (accVol < targetVaVol && (up < bucketCount - 1 || dn > 0)) {
    const nextUp = up + 1 < bucketCount ? hist[up + 1].totalVol : -1;
    const nextDn = dn - 1 >= 0 ? hist[dn - 1].totalVol : -1;
    if (nextUp >= nextDn && nextUp >= 0) {
      up++;
      accVol += nextUp;
    } else if (nextDn >= 0) {
      dn--;
      accVol += nextDn;
    } else {
      break;
    }
  }

  return {
    bins: hist,
    pocIdx,
    pocPrice: hist[pocIdx].midPrice,
    vahPrice: hist[up].priceHigh,
    valPrice: hist[dn].priceLow,
    maxVol,
    totalVol,
    low: lo,
    high: hi
  };
}

export function computeFootprintSeries(bars) {
  if (!Array.isArray(bars) || !bars.length) return [];
  let cvd = 0;
  return bars.map((b, i) => {
    const range = Math.max(1e-9, b.high - b.low);
    const body = b.close - b.open;
    const wickBias = ((b.close - b.low) - (b.high - b.close)) / range;
    const bodyRatio = Math.max(-1, Math.min(1, body / range));
    const deltaRatio = Math.max(-0.85, Math.min(0.85, bodyRatio * 0.65 + wickBias * 0.25));
    const vol = Math.max(1, Number(b.volume) || 100);
    const buyVol = vol * (0.5 + deltaRatio * 0.5);
    const sellVol = Math.max(0, vol - buyVol);
    const delta = buyVol - sellVol;
    cvd += delta;
    const imbalancePct = Math.round(Math.abs(deltaRatio) * 100);
    return {
      idx: i,
      time: b.time,
      buyVol,
      sellVol,
      delta,
      cvd,
      imbalancePct,
      isHighImbalance: imbalancePct >= 42
    };
  });
}

export function detectSmartMoneyStructures(bars) {
  const out = { fvgs: [], orderBlocks: [], structures: [], liquidityPools: [] };
  if (!Array.isArray(bars) || bars.length < 12) return out;

  // 1. Swing High / Low + BOS / CHoCH
  const swings = [];
  for (let i = 2; i < bars.length - 2; i++) {
    const cur = bars[i];
    if (cur.high > bars[i - 1].high && cur.high > bars[i - 2].high && cur.high >= bars[i + 1].high && cur.high >= bars[i + 2].high) {
      swings.push({ idx: i, time: cur.time, price: cur.high, kind: 'H' });
    }
    if (cur.low < bars[i - 1].low && cur.low < bars[i - 2].low && cur.low <= bars[i + 1].low && cur.low <= bars[i + 2].low) {
      swings.push({ idx: i, time: cur.time, price: cur.low, kind: 'L' });
    }
  }

  let lastHigh = null;
  let lastLow = null;
  let trend = 0; // 1 bull, -1 bear
  for (let i = 3; i < bars.length; i++) {
    const b = bars[i];
    // Register recent swings up to i-2
    for (const s of swings) {
      if (s.idx === i - 2) {
        if (s.kind === 'H') lastHigh = s;
        else lastLow = s;
      }
    }
    if (lastHigh && b.close > lastHigh.price && !lastHigh.broken) {
      lastHigh.broken = true;
      const type = trend === -1 ? 'CHoCH' : 'BOS';
      trend = 1;
      out.structures.push({
        type,
        dir: 'bull',
        price: lastHigh.price,
        fromIdx: lastHigh.idx,
        toIdx: i
      });
    }
    if (lastLow && b.close < lastLow.price && !lastLow.broken) {
      lastLow.broken = true;
      const type = trend === 1 ? 'CHoCH' : 'BOS';
      trend = -1;
      out.structures.push({
        type,
        dir: 'bear',
        price: lastLow.price,
        fromIdx: lastLow.idx,
        toIdx: i
      });
    }
  }

  // 2. Fair Value Gaps (3-candle imbalance)
  for (let i = 2; i < bars.length; i++) {
    const b0 = bars[i - 2];
    const b2 = bars[i];
    // Bullish FVG: candle[i].low > candle[i-2].high
    if (b2.low > b0.high && (b2.low - b0.high) / Math.max(1e-9, b0.high) > 0.0008) {
      // Check if filled later
      let endIdx = bars.length - 1;
      for (let j = i + 1; j < bars.length; j++) {
        if (bars[j].low <= b0.high) { endIdx = j; break; }
      }
      out.fvgs.push({ dir: 'bull', startIdx: i - 1, endIdx, top: b2.low, bottom: b0.high, filled: endIdx < bars.length - 1 });
    }
    // Bearish FVG: candle[i].high < candle[i-2].low
    if (b2.high < b0.low && (b0.low - b2.high) / Math.max(1e-9, b0.low) > 0.0008) {
      let endIdx = bars.length - 1;
      for (let j = i + 1; j < bars.length; j++) {
        if (bars[j].high >= b0.low) { endIdx = j; break; }
      }
      out.fvgs.push({ dir: 'bear', startIdx: i - 1, endIdx, top: b0.low, bottom: b2.high, filled: endIdx < bars.length - 1 });
    }
  }

  // 3. Order Blocks (last opposite candle before impulsive move >= 1.5x avg range)
  let avgRange = 0;
  bars.forEach(b => { avgRange += (b.high - b.low); });
  avgRange /= bars.length;
  for (let i = 2; i < bars.length - 1; i++) {
    const prev = bars[i - 1];
    const cur = bars[i];
    const range = cur.high - cur.low;
    if (range > avgRange * 1.65) {
      if (cur.close > cur.open && prev.close < prev.open) {
        out.orderBlocks.push({ dir: 'bull', idx: i - 1, top: prev.high, bottom: prev.low });
      } else if (cur.close < cur.open && prev.close > prev.open) {
        out.orderBlocks.push({ dir: 'bear', idx: i - 1, top: prev.high, bottom: prev.low });
      }
    }
  }

  // Keep most recent unfilled / crisp structures to preserve chart readability
  out.fvgs = out.fvgs.filter(f => !f.filled).slice(-8);
  out.orderBlocks = out.orderBlocks.slice(-6);
  out.structures = out.structures.slice(-8);

  // 4. Equal Highs / Equal Lows liquidity pools
  const highs = swings.filter(s => s.kind === 'H').slice(-8);
  const lows = swings.filter(s => s.kind === 'L').slice(-8);
  for (let i = 0; i < highs.length; i++) {
    for (let j = i + 1; j < highs.length; j++) {
      if (Math.abs(highs[i].price - highs[j].price) / Math.max(1e-9, highs[i].price) < 0.0022) {
        out.liquidityPools.push({ kind: 'BSL', price: (highs[i].price + highs[j].price) / 2, idx: highs[j].idx });
        break;
      }
    }
  }
  for (let i = 0; i < lows.length; i++) {
    for (let j = i + 1; j < lows.length; j++) {
      if (Math.abs(lows[i].price - lows[j].price) / Math.max(1e-9, lows[i].price) < 0.0022) {
        out.liquidityPools.push({ kind: 'SSL', price: (lows[i].price + lows[j].price) / 2, idx: lows[j].idx });
        break;
      }
    }
  }
  out.liquidityPools = out.liquidityPools.slice(-6);
  return out;
}

export function aggregateHTFCandles(bars, mult = 4) {
  if (!Array.isArray(bars) || !bars.length) return [];
  const step = Math.max(2, Math.floor(mult));
  const groups = [];
  for (let i = 0; i < bars.length; i += step) {
    const chunk = bars.slice(i, i + step);
    if (!chunk.length) continue;
    let hi = -Infinity;
    let lo = Infinity;
    let vol = 0;
    chunk.forEach(c => {
      if (c.high > hi) hi = c.high;
      if (c.low < lo) lo = c.low;
      vol += Number(c.volume) || 0;
    });
    groups.push({
      startIdx: i,
      endIdx: i + chunk.length - 1,
      open: chunk[0].open,
      high: hi,
      low: lo,
      close: chunk[chunk.length - 1].close,
      volume: vol
    });
  }
  return groups;
}

export function computePearsonCorrelation(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b)) return 0;
  const n = Math.min(a.length, b.length);
  if (n < 4) return 0;
  // Compute correlation on log returns so prices across scales correlate meaningfully
  const ra = [];
  const rb = [];
  for (let i = 1; i < n; i++) {
    const prevA = a[i - 1] || 1;
    const prevB = b[i - 1] || 1;
    ra.push((a[i] - prevA) / Math.max(1e-9, Math.abs(prevA)));
    rb.push((b[i] - prevB) / Math.max(1e-9, Math.abs(prevB)));
  }
  const m = ra.length;
  if (!m) return 0;
  const meanA = ra.reduce((s, v) => s + v, 0) / m;
  const meanB = rb.reduce((s, v) => s + v, 0) / m;
  let num = 0;
  let denA = 0;
  let denB = 0;
  for (let i = 0; i < m; i++) {
    const da = ra[i] - meanA;
    const db = rb[i] - meanB;
    num += da * db;
    denA += da * da;
    denB += db * db;
  }
  const den = Math.sqrt(denA * denB);
  if (den < 1e-12) return 0;
  return Number(Math.max(-1, Math.min(1, num / den)).toFixed(2));
}

export function applyReplaySpreadSlippage(price, side = 'long', spreadBps = 2, slippageBps = 1) {
  const px = Number(price) || 0;
  if (px <= 0) return 0;
  const halfSpread = Math.max(0, Number(spreadBps) || 0) * 0.5 / 10000;
  const slip = Math.max(0, Number(slippageBps) || 0) / 10000;
  const totalAdj = halfSpread + slip;
  return side === 'short' ? px * (1 - totalAdj) : px * (1 + totalAdj);
}

export function classifyTradingSession(unixSec) {
  const hr = new Date((Number(unixSec) || 0) * 1000).getUTCHours();
  if (hr >= 0 && hr < 7) return 'asia';
  if (hr >= 7 && hr < 12) return 'london';
  return 'ny';
}

export function calcReplayPracticeUnrealized(position, markPrice) {
  if (!position || !Number.isFinite(Number(markPrice)) || Number(markPrice) <= 0) {
    return { pnlUsd: 0, rMultiple: 0, retPct: 0 };
  }
  const px = Number(markPrice);
  const entry = Number(position.entry) || px;
  const qtyUsd = Math.max(10, Number(position.qtyUsd) || 1000);
  const rawRet = position.side === 'short' ? (entry - px) / entry : (px - entry) / entry;
  const pnlUsd = qtyUsd * rawRet;
  const riskUsd = Math.max(1, Number(position.riskUsd) || (qtyUsd * 0.015));
  return {
    pnlUsd: Number(pnlUsd.toFixed(2)),
    rMultiple: Number((pnlUsd / riskUsd).toFixed(2)),
    retPct: Number((rawRet * 100).toFixed(2))
  };
}

export function openReplayPracticeOrder(state, opts) {
  const base = state && typeof state === 'object' ? state : { balance: 10000, initialBalance: 10000, position: null, closedTrades: [] };
  const bar = opts?.bar;
  if (!bar || !Number.isFinite(Number(bar.close)) || Number(bar.close) <= 0) return base;
  const side = opts?.side === 'short' ? 'short' : 'long';
  const slPct = Math.max(0.2, Number(opts?.slPct) || 1.5) / 100;
  const tpPct = Math.max(0.2, Number(opts?.tpPct) || 3.0) / 100;
  const qtyUsd = Math.max(50, Number(opts?.qtyUsd) || 1000);
  const spreadBps = Math.max(0, Number(opts?.spreadBps ?? 2));
  const slippageBps = Math.max(0, Number(opts?.slippageBps ?? 1));
  const entry = applyReplaySpreadSlippage(bar.close, side, spreadBps, slippageBps);
  const sl = side === 'long' ? entry * (1 - slPct) : entry * (1 + slPct);
  const tp = side === 'long' ? entry * (1 + tpPct) : Math.max(0.00001, entry * (1 - tpPct));
  return {
    ...base,
    balance: Number(base.balance ?? 10000),
    initialBalance: Number(base.initialBalance ?? 10000),
    closedTrades: Array.isArray(base.closedTrades) ? [...base.closedTrades] : [],
    position: {
      id: 'rp-' + Date.now(),
      symbol: String(opts?.symbol || 'BTCUSDT'),
      side,
      entry,
      sl,
      initialSl: sl,
      tp,
      qtyUsd,
      riskUsd: Number((qtyUsd * slPct).toFixed(2)),
      openTime: bar.time,
      halfClosed: false
    }
  };
}

export function stepReplayPracticeBar(state, bar, spreadBps = 2, slippageBps = 1) {
  if (!state || !state.position || !bar) return { state, closedEvent: null };
  const pos = state.position;
  let exitRaw = null;
  let reason = null;
  if (pos.side === 'long') {
    if (bar.low <= pos.sl) { exitRaw = pos.sl; reason = 'SL'; }
    else if (bar.high >= pos.tp) { exitRaw = pos.tp; reason = 'TP'; }
  } else {
    if (bar.high >= pos.sl) { exitRaw = pos.sl; reason = 'SL'; }
    else if (bar.low <= pos.tp) { exitRaw = pos.tp; reason = 'TP'; }
  }
  if (exitRaw === null) return { state, closedEvent: null };
  const exitSide = pos.side === 'long' ? 'short' : 'long';
  const exitPx = applyReplaySpreadSlippage(exitRaw, exitSide, spreadBps, slippageBps);
  const rawRet = pos.side === 'long' ? (exitPx - pos.entry) / pos.entry : (pos.entry - exitPx) / pos.entry;
  const pnlUsd = Number((pos.qtyUsd * rawRet).toFixed(2));
  const riskUsd = Math.max(1, Number(pos.riskUsd) || (pos.qtyUsd * 0.015));
  const rMultiple = Number((pnlUsd / riskUsd).toFixed(2));
  const closedEvent = {
    id: pos.id,
    symbol: pos.symbol,
    side: pos.side,
    entry: pos.entry,
    exit: exitPx,
    qtyUsd: pos.qtyUsd,
    pnlUsd,
    rMultiple,
    reason,
    openTime: pos.openTime,
    closeTime: bar.time
  };
  const nextState = {
    ...state,
    balance: Number((Number(state.balance ?? 10000) + pnlUsd).toFixed(2)),
    position: null,
    closedTrades: [closedEvent, ...(Array.isArray(state.closedTrades) ? state.closedTrades : [])].slice(0, 100)
  };
  return { state: nextState, closedEvent };
}

export function summarizeReplayPractice(state) {
  const trades = Array.isArray(state?.closedTrades) ? state.closedTrades : [];
  const initBal = Number(state?.initialBalance ?? 10000);
  const balance = Number(state?.balance ?? initBal);
  const wins = trades.filter(t => t.pnlUsd > 0);
  const losses = trades.filter(t => t.pnlUsd < 0);
  const grossWin = wins.reduce((s, t) => s + t.pnlUsd, 0);
  const grossLoss = Math.abs(losses.reduce((s, t) => s + t.pnlUsd, 0));
  const profitFactor = grossLoss > 0 ? grossWin / grossLoss : (grossWin > 0 ? 9.99 : 0);
  const totalR = trades.reduce((s, t) => s + (Number(t.rMultiple) || 0), 0);
  let eq = initBal, peak = initBal, maxDdPct = 0;
  [...trades].reverse().forEach(t => {
    eq += Number(t.pnlUsd || 0);
    if (eq > peak) peak = eq;
    const dd = peak > 0 ? ((peak - eq) / peak) * 100 : 0;
    if (dd > maxDdPct) maxDdPct = dd;
  });
  return {
    totalTrades: trades.length,
    winRate: trades.length ? (wins.length / trades.length) * 100 : 0,
    profitFactor: Number(profitFactor.toFixed(2)),
    netPnl: Number((balance - initBal).toFixed(2)),
    totalR: Number(totalR.toFixed(2)),
    maxDdPct: Number(maxDdPct.toFixed(2)),
    balance: Number(balance.toFixed(2))
  };
}

export function evaluateDrawingAlert(alert, prevBar, currBar, drawing, bars = null) {
  if (!alert || !prevBar || !currBar || !drawing) return false;
  const cond = alert.condition;

  const resolvePt = (rawPt, rawTime) => {
    if (rawPt && typeof rawPt === 'object') {
      const pr = Number(rawPt.price);
      let tm = Number(rawTime);
      if (!Number.isFinite(tm) && Array.isArray(bars) && bars.length && Number.isFinite(Number(rawPt.logical))) {
        const idx = Math.max(0, Math.min(bars.length - 1, Math.round(Number(rawPt.logical))));
        tm = Number(bars[idx]?.time);
      }
      return { p: pr, t: tm };
    }
    return { p: Number(rawPt), t: Number(rawTime) };
  };

  const pt1 = resolvePt(drawing.p1, drawing.t1);
  const pt2 = resolvePt(drawing.p2, drawing.t2);
  if (!Number.isFinite(pt1.p)) return false;

  if (cond === 'zone_enter') {
    const lowBound = Number.isFinite(pt2.p) ? Math.min(pt1.p, pt2.p) : pt1.p * 0.999;
    const highBound = Number.isFinite(pt2.p) ? Math.max(pt1.p, pt2.p) : pt1.p * 1.001;
    const cLow = Number(currBar.low ?? currBar.close);
    const cHigh = Number(currBar.high ?? currBar.close);
    return cHigh >= lowBound && cLow <= highBound;
  }

  if (cond !== 'trend_cross_up' && cond !== 'trend_cross_down') return false;

  const lineValAt = (timeSec) => {
    if (drawing.type === 'hline' || drawing.type === 'hray' || !Number.isFinite(pt1.t) || !Number.isFinite(pt2.t) || !Number.isFinite(pt2.p) || pt2.t === pt1.t) {
      return pt1.p;
    }
    const slope = (pt2.p - pt1.p) / (pt2.t - pt1.t);
    return pt1.p + slope * (Number(timeSec) - pt1.t);
  };

  const prevTarget = lineValAt(prevBar.time);
  const currTarget = lineValAt(currBar.time);
  const prevClose = Number(prevBar.close);
  const currClose = Number(currBar.close);
  if (!Number.isFinite(prevTarget) || !Number.isFinite(currTarget)) return false;

  if (cond === 'trend_cross_up') {
    return prevClose <= prevTarget && currClose > currTarget;
  }
  return prevClose >= prevTarget && currClose < currTarget;
}

