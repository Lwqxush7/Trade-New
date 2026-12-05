// ============================================================================
// ApexChart Pure Technical Indicator Math, Risk/Reward & Macro Flow Engines
// Extracted from index.html for clean modularity and Node unit testing.
// ============================================================================

export function calcSMA(bars, period) {
  const out = [];
  let sum = 0;
  for (let i = 0; i < bars.length; i++) {
    sum += bars[i].close;
    if (i >= period) sum -= bars[i - period].close;
    if (i >= period - 1) out.push({ time: bars[i].time, value: sum / period });
  }
  return out;
}

export function calcEMA(bars, period) {
  if (bars.length < period) return [];
  const k = 2 / (period + 1);
  const out = [];
  let sum = 0;
  for (let i = 0; i < period; i++) sum += bars[i].close;
  let ema = sum / period;
  out.push({ time: bars[period - 1].time, value: ema });
  for (let i = period; i < bars.length; i++) {
    ema = bars[i].close * k + ema * (1 - k);
    out.push({ time: bars[i].time, value: ema });
  }
  return out;
}

export function calcBollinger(bars, period = 20, mult = 2) {
  const upper = [], mid = [], lower = [];
  for (let i = period - 1; i < bars.length; i++) {
    let sum = 0;
    for (let j = i - period + 1; j <= i; j++) sum += bars[j].close;
    const mean = sum / period;
    let sq = 0;
    for (let j = i - period + 1; j <= i; j++) sq += Math.pow(bars[j].close - mean, 2);
    const std = Math.sqrt(sq / period);
    mid.push({ time: bars[i].time, value: mean });
    upper.push({ time: bars[i].time, value: mean + mult * std });
    lower.push({ time: bars[i].time, value: mean - mult * std });
  }
  return { upper, mid, lower };
}

export function calcVWAP(bars) {
  let cumPV = 0, cumV = 0;
  let prevDay = '';
  return bars.map(b => {
    const d = new Date(b.time * 1000).toISOString().slice(0, 10);
    if (d !== prevDay) {
      cumPV = 0;
      cumV = 0;
      prevDay = d;
    }
    const typical = (b.high + b.low + b.close) / 3;
    const v = b.volume || 1;
    cumPV += typical * v;
    cumV += v;
    return { time: b.time, value: cumPV / cumV };
  });
}

export function calcRSI(bars, period = 14) {
  if (bars.length <= period) return [];
  const out = [];
  let gains = 0, losses = 0;
  for (let i = 1; i <= period; i++) {
    const diff = bars[i].close - bars[i - 1].close;
    if (diff >= 0) gains += diff;
    else losses -= diff;
  }
  let avgGain = gains / period;
  let avgLoss = losses / period;
  const rs0 = avgLoss === 0 ? 100 : avgGain / avgLoss;
  out.push({ time: bars[period].time, value: avgLoss === 0 ? 100 : 100 - 100 / (1 + rs0) });
  for (let i = period + 1; i < bars.length; i++) {
    const diff = bars[i].close - bars[i - 1].close;
    const g = diff > 0 ? diff : 0;
    const l = diff < 0 ? -diff : 0;
    avgGain = (avgGain * (period - 1) + g) / period;
    avgLoss = (avgLoss * (period - 1) + l) / period;
    const rsi = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
    out.push({ time: bars[i].time, value: rsi });
  }
  return out;
}

export function calcMACD(bars, fast = 12, slow = 26, signal = 9) {
  if (bars.length < slow + signal) return { macd: [], sig: [], hist: [] };
  const emaF = calcEMA(bars, fast);
  const emaS = calcEMA(bars, slow);
  const fastMap = new Map(emaF.map(x => [x.time, x.value]));
  const macdLine = [];
  emaS.forEach(s => {
    const f = fastMap.get(s.time);
    if (f !== undefined) macdLine.push({ time: s.time, value: f - s.value });
  });
  const k = 2 / (signal + 1);
  let sigSum = 0;
  for (let i = 0; i < signal; i++) sigSum += macdLine[i].value;
  let sigEma = sigSum / signal;
  const sigOut = [{ time: macdLine[signal - 1].time, value: sigEma }];
  const histOut = [{
    time: macdLine[signal - 1].time,
    value: macdLine[signal - 1].value - sigEma,
    color: macdLine[signal - 1].value - sigEma >= 0 ? 'rgba(8, 153, 129, 0.7)' : 'rgba(242, 54, 69, 0.7)'
  }];
  for (let i = signal; i < macdLine.length; i++) {
    sigEma = macdLine[i].value * k + sigEma * (1 - k);
    const h = macdLine[i].value - sigEma;
    sigOut.push({ time: macdLine[i].time, value: sigEma });
    histOut.push({
      time: macdLine[i].time,
      value: h,
      color: h >= 0 ? 'rgba(8, 153, 129, 0.75)' : 'rgba(242, 54, 69, 0.75)'
    });
  }
  return { macd: macdLine.slice(signal - 1), sig: sigOut, hist: histOut };
}

export function calcATR(bars, period = 14) {
  if (bars.length <= period) return [];
  const trs = [];
  for (let i = 1; i < bars.length; i++) {
    const b = bars[i], p = bars[i - 1];
    const tr = Math.max(b.high - b.low, Math.abs(b.high - p.close), Math.abs(b.low - p.close));
    trs.push({ time: b.time, tr });
  }
  const out = [];
  let sum = 0;
  for (let i = 0; i < period; i++) sum += trs[i].tr;
  let atr = sum / period;
  out.push({ time: trs[period - 1].time, value: atr });
  for (let i = period; i < trs.length; i++) {
    atr = (atr * (period - 1) + trs[i].tr) / period;
    out.push({ time: trs[i].time, value: atr });
  }
  return out;
}

export function calcSupertrend(bars, period = 10, mult = 3) {
  const atrList = calcATR(bars, period);
  if (!atrList.length) return [];
  const atrMap = new Map(atrList.map(x => [x.time, x.value]));
  const out = [];
  let prevUpper = 0, prevLower = 0, prevDir = 1;

  for (let i = 0; i < bars.length; i++) {
    const b = bars[i];
    const atr = atrMap.get(b.time);
    if (atr === undefined) continue;
    const hl2 = (b.high + b.low) / 2;
    let upper = hl2 + mult * atr;
    let lower = hl2 - mult * atr;
    const prevClose = i > 0 ? bars[i - 1].close : b.close;

    if (prevUpper > 0) {
      upper = (upper < prevUpper || prevClose > prevUpper) ? upper : prevUpper;
      lower = (lower > prevLower || prevClose < prevLower) ? lower : prevLower;
    }
    let dir = prevDir;
    if (b.close > prevUpper && prevUpper > 0) dir = 1;
    else if (b.close < prevLower && prevLower > 0) dir = -1;

    const val = dir === 1 ? lower : upper;
    out.push({ time: b.time, value: val, color: dir === 1 ? '#089981' : '#f23645' });
    prevUpper = upper;
    prevLower = lower;
    prevDir = dir;
  }
  return out;
}

export function toHeikinAshi(bars) {
  const ha = [];
  for (let i = 0; i < bars.length; i++) {
    const b = bars[i];
    const haClose = (b.open + b.high + b.low + b.close) / 4;
    const haOpen = i === 0 ? (b.open + b.close) / 2 : (ha[i - 1].open + ha[i - 1].close) / 2;
    const haHigh = Math.max(b.high, haOpen, haClose);
    const haLow = Math.min(b.low, haOpen, haClose);
    ha.push({ time: b.time, open: haOpen, high: haHigh, low: haLow, close: haClose, volume: b.volume });
  }
  return ha;
}

function resolveAutoBoxSize(bars, ratio = 0.008) {
  if (!bars || !bars.length) return 1;
  const lastPx = Number(bars[bars.length - 1].close) || 1;
  let trSum = 0;
  const n = Math.min(20, bars.length);
  for (let i = bars.length - n; i < bars.length; i++) {
    const b = bars[i];
    const prevC = i > 0 ? bars[i - 1].close : b.open;
    trSum += Math.max(b.high - b.low, Math.abs(b.high - prevC), Math.abs(b.low - prevC));
  }
  const atr = trSum / Math.max(1, n);
  return Math.max(lastPx * 1e-5, atr > 0 ? atr * 0.75 : lastPx * ratio);
}

export function convertToRenkoBars(bars, boxSize = 0) {
  if (!bars || !bars.length) return [];
  const box = boxSize > 0 ? Number(boxSize) : resolveAutoBoxSize(bars, 0.006);
  const out = [];
  let brickOpen = bars[0].close;
  let lastDir = 0;
  let lastTime = -1;
  const pushBrick = (o, c, tRaw, vol) => {
    const t = Math.max(lastTime + 1, Number(tRaw) || 0);
    lastTime = t;
    out.push({
      time: t,
      open: o,
      high: Math.max(o, c),
      low: Math.min(o, c),
      close: c,
      volume: vol || 1
    });
  };

  for (let i = 1; i < bars.length; i++) {
    const b = bars[i];
    let guard = 0;
    while (guard < 40) {
      guard++;
      if (lastDir >= 0 && b.close >= brickOpen + box) {
        const nextC = brickOpen + box;
        pushBrick(brickOpen, nextC, b.time, b.volume);
        brickOpen = nextC;
        lastDir = 1;
      } else if (lastDir <= 0 && b.close <= brickOpen - box) {
        const nextC = brickOpen - box;
        pushBrick(brickOpen, nextC, b.time, b.volume);
        brickOpen = nextC;
        lastDir = -1;
      } else if (lastDir === 1 && b.close <= brickOpen - 2 * box) {
        const startDown = brickOpen - box;
        const nextC = startDown - box;
        pushBrick(startDown, nextC, b.time, b.volume);
        brickOpen = nextC;
        lastDir = -1;
      } else if (lastDir === -1 && b.close >= brickOpen + 2 * box) {
        const startUp = brickOpen + box;
        const nextC = startUp + box;
        pushBrick(startUp, nextC, b.time, b.volume);
        brickOpen = nextC;
        lastDir = 1;
      } else {
        break;
      }
    }
  }
  if (!out.length) {
    const f = bars[bars.length - 1];
    out.push({ time: f.time, open: f.open, high: f.high, low: f.low, close: f.close, volume: f.volume || 1 });
  }
  return out;
}

export function convertToKagiBars(bars, reversalPct = 1.2) {
  if (!bars || !bars.length) return [];
  const pct = Math.max(0.1, Number(reversalPct) || 1.2) / 100;
  const out = [];
  let dir = bars.length > 1 && bars[1].close < bars[0].close ? -1 : 1;
  let swingStart = bars[0].close;
  let extreme = bars[0].close;
  let lastTime = -1;

  for (let i = 1; i < bars.length; i++) {
    const b = bars[i];
    const revDist = extreme * pct;
    if (dir === 1) {
      if (b.close > extreme) {
        extreme = b.close;
      } else if (b.close <= extreme - revDist) {
        const t = Math.max(lastTime + 1, Number(b.time));
        lastTime = t;
        out.push({
          time: t,
          open: swingStart,
          high: Math.max(swingStart, extreme),
          low: Math.min(swingStart, extreme),
          close: extreme,
          volume: b.volume || 1
        });
        swingStart = extreme;
        extreme = b.close;
        dir = -1;
      }
    } else {
      if (b.close < extreme) {
        extreme = b.close;
      } else if (b.close >= extreme + revDist) {
        const t = Math.max(lastTime + 1, Number(b.time));
        lastTime = t;
        out.push({
          time: t,
          open: swingStart,
          high: Math.max(swingStart, extreme),
          low: Math.min(swingStart, extreme),
          close: extreme,
          volume: b.volume || 1
        });
        swingStart = extreme;
        extreme = b.close;
        dir = 1;
      }
    }
  }
  const lastB = bars[bars.length - 1];
  const tFinal = Math.max(lastTime + 1, Number(lastB.time));
  out.push({
    time: tFinal,
    open: swingStart,
    high: Math.max(swingStart, extreme),
    low: Math.min(swingStart, extreme),
    close: extreme,
    volume: lastB.volume || 1
  });
  return out;
}

export function convertToRangeBars(bars, rangeSize = 0) {
  if (!bars || !bars.length) return [];
  const rng = rangeSize > 0 ? Number(rangeSize) : resolveAutoBoxSize(bars, 0.008) * 1.25;
  const out = [];
  let curOpen = bars[0].open;
  let curHigh = bars[0].high;
  let curLow = bars[0].low;
  let curVol = bars[0].volume || 0;
  let lastTime = -1;

  for (let i = 0; i < bars.length; i++) {
    const b = bars[i];
    curHigh = Math.max(curHigh, b.high);
    curLow = Math.min(curLow, b.low);
    curVol += b.volume || 1;
    if (curHigh - curLow >= rng || i === bars.length - 1) {
      const t = Math.max(lastTime + 1, Number(b.time));
      lastTime = t;
      out.push({
        time: t,
        open: curOpen,
        high: curHigh,
        low: curLow,
        close: b.close,
        volume: curVol
      });
      if (i + 1 < bars.length) {
        curOpen = b.close;
        curHigh = b.close;
        curLow = b.close;
        curVol = 0;
      }
    }
  }
  return out;
}

export function convertToPointAndFigureBars(bars, boxSize = 0, reversal = 3) {
  if (!bars || !bars.length) return [];
  const box = boxSize > 0 ? Number(boxSize) : resolveAutoBoxSize(bars, 0.005);
  const revAmt = Math.max(1, Number(reversal) || 3) * box;
  const out = [];
  let dir = bars.length > 1 && bars[1].close < bars[0].close ? -1 : 1;
  let colOpen = bars[0].close;
  let colExtreme = bars[0].close;
  let lastTime = -1;

  for (let i = 1; i < bars.length; i++) {
    const b = bars[i];
    if (dir === 1) {
      if (b.high >= colExtreme + box) {
        colExtreme = colOpen + Math.floor((b.high - colOpen) / box) * box;
      } else if (b.low <= colExtreme - revAmt) {
        const t = Math.max(lastTime + 1, Number(b.time));
        lastTime = t;
        out.push({
          time: t,
          open: colOpen,
          high: Math.max(colOpen, colExtreme),
          low: Math.min(colOpen, colExtreme),
          close: colExtreme,
          volume: b.volume || 1
        });
        colOpen = colExtreme - box;
        colExtreme = Math.min(colOpen - box, b.low);
        dir = -1;
      }
    } else {
      if (b.low <= colExtreme - box) {
        colExtreme = colOpen - Math.floor((colOpen - b.low) / box) * box;
      } else if (b.high >= colExtreme + revAmt) {
        const t = Math.max(lastTime + 1, Number(b.time));
        lastTime = t;
        out.push({
          time: t,
          open: colOpen,
          high: Math.max(colOpen, colExtreme),
          low: Math.min(colOpen, colExtreme),
          close: colExtreme,
          volume: b.volume || 1
        });
        colOpen = colExtreme + box;
        colExtreme = Math.max(colOpen + box, b.high);
        dir = 1;
      }
    }
  }
  const lastB = bars[bars.length - 1];
  const tFinal = Math.max(lastTime + 1, Number(lastB.time));
  out.push({
    time: tFinal,
    open: colOpen,
    high: Math.max(colOpen, colExtreme),
    low: Math.min(colOpen, colExtreme),
    close: colExtreme,
    volume: lastB.volume || 1
  });
  return out;
}

export function convertToLineBreakBars(bars, lines = 3) {
  if (!bars || !bars.length) return [];
  const lookback = Math.max(2, Math.min(6, Number(lines) || 3));
  const out = [{
    time: Number(bars[0].time),
    open: bars[0].open,
    high: Math.max(bars[0].open, bars[0].close),
    low: Math.min(bars[0].open, bars[0].close),
    close: bars[0].close,
    volume: bars[0].volume || 1
  }];
  let lastTime = out[0].time;
  for (let i = 1; i < bars.length; i++) {
    const b = bars[i];
    const recent = out.slice(-lookback);
    const maxRecent = Math.max(...recent.map(x => Math.max(x.open, x.close)));
    const minRecent = Math.min(...recent.map(x => Math.min(x.open, x.close)));
    const prev = out[out.length - 1];
    const prevUp = prev.close >= prev.open;

    let nextOpen = null;
    let nextClose = null;
    if (prevUp) {
      if (b.close > prev.close) {
        nextOpen = prev.close;
        nextClose = b.close;
      } else if (b.close < minRecent) {
        nextOpen = prev.open;
        nextClose = b.close;
      }
    } else {
      if (b.close < prev.close) {
        nextOpen = prev.close;
        nextClose = b.close;
      } else if (b.close > maxRecent) {
        nextOpen = prev.open;
        nextClose = b.close;
      }
    }
    if (nextOpen !== null && nextClose !== null) {
      const t = Math.max(lastTime + 1, Number(b.time));
      lastTime = t;
      out.push({
        time: t,
        open: nextOpen,
        high: Math.max(nextOpen, nextClose),
        low: Math.min(nextOpen, nextClose),
        close: nextClose,
        volume: b.volume || 1
      });
    }
  }
  return out;
}

export function calcVolumeProfile(bars, buckets = 28) {
  if (!bars || !bars.length) return null;
  let minP = Infinity, maxP = -Infinity;
  bars.forEach(b => {
    if (b.low < minP) minP = b.low;
    if (b.high > maxP) maxP = b.high;
  });
  const range = maxP - minP;
  if (!isFinite(range) || range <= 0) return null;

  const step = range / buckets;
  const vols = new Array(buckets).fill(0);
  let totalVol = 0;

  bars.forEach(b => {
    const typ = (b.high + b.low + b.close) / 3;
    const idx = Math.max(0, Math.min(buckets - 1, Math.floor((typ - minP) / step)));
    const v = b.volume || 1;
    vols[idx] += v;
    totalVol += v;
  });

  let pocIdx = 0;
  let maxVol = 0;
  vols.forEach((v, i) => {
    if (v > maxVol) { maxVol = v; pocIdx = i; }
  });

  let vaLow = pocIdx, vaHigh = pocIdx, vaVol = vols[pocIdx];
  const targetVol = totalVol * 0.7;
  while (vaVol < targetVol && (vaLow > 0 || vaHigh < buckets - 1)) {
    const prevV = vaLow > 0 ? vols[vaLow - 1] : -1;
    const nextV = vaHigh < buckets - 1 ? vols[vaHigh + 1] : -1;
    if (nextV >= prevV && vaHigh < buckets - 1) {
      vaHigh += 1;
      vaVol += vols[vaHigh];
    } else if (vaLow > 0) {
      vaLow -= 1;
      vaVol += vols[vaLow];
    } else {
      break;
    }
  }

  const items = vols.map((vol, i) => ({
    low: minP + i * step,
    high: minP + (i + 1) * step,
    mid: minP + (i + 0.5) * step,
    vol,
    inVA: i >= vaLow && i <= vaHigh,
    isPOC: i === pocIdx
  }));

  return {
    items,
    maxVol: maxVol || 1,
    pocPrice: items[pocIdx].mid,
    vahPrice: items[vaHigh].high,
    valPrice: items[vaLow].low
  };
}

export function calcIchimoku(bars) {
  if (!bars || bars.length < 52) return { tenkan: [], kijun: [], spanA: [], spanB: [] };
  const midHL = (start, end) => {
    let hi = -Infinity, lo = Infinity;
    for (let k = start; k <= end; k++) {
      if (bars[k].high > hi) hi = bars[k].high;
      if (bars[k].low < lo) lo = bars[k].low;
    }
    return (hi + lo) / 2;
  };
  const tenkan = [], kijun = [], spanA = [], spanB = [];
  for (let i = 8; i < bars.length; i++) {
    const tVal = midHL(i - 8, i);
    tenkan.push({ time: bars[i].time, value: tVal });
    if (i >= 25) {
      const kVal = midHL(i - 25, i);
      kijun.push({ time: bars[i].time, value: kVal });
      spanA.push({ time: bars[i].time, value: (tVal + kVal) / 2 });
    }
    if (i >= 51) {
      spanB.push({ time: bars[i].time, value: midHL(i - 51, i) });
    }
  }
  return { tenkan, kijun, spanA, spanB };
}

export function calcPSAR(bars, step = 0.02, maxAf = 0.2) {
  if (!bars || bars.length < 4) return [];
  const out = [];
  let upTrend = bars[1].close >= bars[0].close;
  let af = step;
  let ep = upTrend ? bars[1].high : bars[1].low;
  let sar = upTrend ? bars[0].low : bars[0].high;
  for (let i = 1; i < bars.length; i++) {
    const b = bars[i];
    sar = sar + af * (ep - sar);
    if (upTrend) {
      if (i >= 2) sar = Math.min(sar, bars[i - 1].low, bars[i - 2].low);
      if (b.low < sar) {
        upTrend = false;
        sar = ep;
        ep = b.low;
        af = step;
      } else {
        if (b.high > ep) { ep = b.high; af = Math.min(maxAf, af + step); }
      }
    } else {
      if (i >= 2) sar = Math.max(sar, bars[i - 1].high, bars[i - 2].high);
      if (b.high > sar) {
        upTrend = true;
        sar = ep;
        ep = b.high;
        af = step;
      } else {
        if (b.low < ep) { ep = b.low; af = Math.min(maxAf, af + step); }
      }
    }
    out.push({ time: b.time, value: sar, color: upTrend ? '#089981' : '#f23645' });
  }
  return out;
}

export function calcDonchian(bars, period = 20) {
  const upper = [], mid = [], lower = [];
  if (!bars || bars.length < period) return { upper, mid, lower };
  for (let i = period - 1; i < bars.length; i++) {
    let hi = -Infinity, lo = Infinity;
    for (let j = i - period + 1; j <= i; j++) {
      if (bars[j].high > hi) hi = bars[j].high;
      if (bars[j].low < lo) lo = bars[j].low;
    }
    upper.push({ time: bars[i].time, value: hi });
    lower.push({ time: bars[i].time, value: lo });
    mid.push({ time: bars[i].time, value: (hi + lo) / 2 });
  }
  return { upper, mid, lower };
}

export function calcPivotPoints(bars) {
  if (!bars || bars.length < 10) return null;
  const slice = bars.slice(Math.max(0, bars.length - 40), bars.length - 1);
  if (!slice.length) return null;
  let hi = -Infinity, lo = Infinity;
  slice.forEach(b => { if (b.high > hi) hi = b.high; if (b.low < lo) lo = b.low; });
  const cl = slice[slice.length - 1].close;
  const pp = (hi + lo + cl) / 3;
  return {
    pp,
    r1: 2 * pp - lo,
    s1: 2 * pp - hi,
    r2: pp + (hi - lo),
    s2: pp - (hi - lo)
  };
}

export function calcStochRSI(bars, rsiPeriod = 14, stochPeriod = 14, kSmooth = 3, dSmooth = 3) {
  const rsi = calcRSI(bars, rsiPeriod);
  if (rsi.length < stochPeriod) return { k: [], d: [] };
  const rawK = [];
  for (let i = stochPeriod - 1; i < rsi.length; i++) {
    let lo = Infinity, hi = -Infinity;
    for (let j = i - stochPeriod + 1; j <= i; j++) {
      if (rsi[j].value < lo) lo = rsi[j].value;
      if (rsi[j].value > hi) hi = rsi[j].value;
    }
    const span = hi - lo;
    const val = span > 0 ? ((rsi[i].value - lo) / span) * 100 : 50;
    rawK.push({ time: rsi[i].time, value: val });
  }
  const k = [];
  for (let i = kSmooth - 1; i < rawK.length; i++) {
    let sum = 0;
    for (let j = i - kSmooth + 1; j <= i; j++) sum += rawK[j].value;
    k.push({ time: rawK[i].time, value: sum / kSmooth });
  }
  const d = [];
  for (let i = dSmooth - 1; i < k.length; i++) {
    let sum = 0;
    for (let j = i - dSmooth + 1; j <= i; j++) sum += k[j].value;
    d.push({ time: k[i].time, value: sum / dSmooth });
  }
  return { k, d };
}

export function calcCCI(bars, period = 20) {
  if (!bars || bars.length < period) return [];
  const tp = bars.map(b => (b.high + b.low + b.close) / 3);
  const out = [];
  for (let i = period - 1; i < bars.length; i++) {
    let sum = 0;
    for (let j = i - period + 1; j <= i; j++) sum += tp[j];
    const sma = sum / period;
    let mdSum = 0;
    for (let j = i - period + 1; j <= i; j++) mdSum += Math.abs(tp[j] - sma);
    const md = mdSum / period || 0.00001;
    out.push({ time: bars[i].time, value: (tp[i] - sma) / (0.015 * md) });
  }
  return out;
}

export function computeTechnicalGauge(bars) {
  if (!bars || bars.length < 30) {
    return { score: 0, buy: 4, neutral: 3, sell: 4, label: 'Nötr', cls: 'sig-neutral', needleDeg: 0 };
  }
  const last = bars[bars.length - 1].close;
  let buy = 0, neutral = 0, sell = 0;
  const vote = cond => { if (cond > 0) buy++; else if (cond < 0) sell++; else neutral++; };

  [10, 20, 50].forEach(p => {
    const s = calcSMA(bars, p);
    if (s.length) vote(last > s[s.length - 1].value * 1.001 ? 1 : last < s[s.length - 1].value * 0.999 ? -1 : 0);
  });
  [9, 21, 50].forEach(p => {
    const e = calcEMA(bars, p);
    if (e.length) vote(last > e[e.length - 1].value * 1.001 ? 1 : last < e[e.length - 1].value * 0.999 ? -1 : 0);
  });
  const st = calcSupertrend(bars, 10, 3);
  if (st.length) vote(last > st[st.length - 1].value ? 1 : -1);

  const rsi = calcRSI(bars, 14);
  if (rsi.length) {
    const r = rsi[rsi.length - 1].value;
    vote(r < 35 ? 1 : r > 68 ? -1 : 0);
  }
  const macd = calcMACD(bars);
  if (macd.macd.length && macd.sig.length) {
    vote(macd.macd[macd.macd.length - 1].value > macd.sig[macd.sig.length - 1].value ? 1 : -1);
  }
  const cci = calcCCI(bars, 20);
  if (cci.length) {
    const c = cci[cci.length - 1].value;
    vote(c < -100 ? 1 : c > 100 ? -1 : 0);
  }
  const stoch = calcStochRSI(bars);
  if (stoch.k.length) {
    const kv = stoch.k[stoch.k.length - 1].value;
    vote(kv < 20 ? 1 : kv > 80 ? -1 : 0);
  }

  const total = Math.max(1, buy + neutral + sell);
  const score = (buy - sell) / total;
  const needleDeg = Math.max(-76, Math.min(76, Math.round(score * 78)));
  let label = 'Nötr', cls = 'sig-neutral';
  if (score >= 0.45) { label = 'Güçlü Al'; cls = 'sig-buy sig-strong-buy'; }
  else if (score >= 0.14) { label = 'Al'; cls = 'sig-buy'; }
  else if (score <= -0.45) { label = 'Güçlü Sat'; cls = 'sig-sell sig-strong-sell'; }
  else if (score <= -0.14) { label = 'Sat'; cls = 'sig-sell'; }
  return { score, buy, neutral, sell, label, cls, needleDeg };
}

export function getAssetVolatilityPct(asset) {
  if (!asset || !asset.price) return 1.4;
  const span = Math.abs((asset.high || asset.price * 1.02) - (asset.low || asset.price * 0.98));
  const pct = (span / asset.price) * 100;
  return Number(Math.max(0.3, Math.min(9.5, pct)).toFixed(2));
}

export function calcKeltner(bars, period = 20, mult = 2) {
  if (!bars || bars.length < period + 2) return { upper: [], mid: [], lower: [] };
  const emaArr = calcEMA(bars, period);
  const atrArr = calcATR(bars, period);
  const atrMap = new Map(atrArr.map(a => [a.time, a.value]));
  const upper = [], mid = [], lower = [];
  emaArr.forEach(e => {
    const atr = atrMap.get(e.time);
    if (atr === undefined) return;
    mid.push({ time: e.time, value: e.value });
    upper.push({ time: e.time, value: e.value + mult * atr });
    lower.push({ time: e.time, value: Math.max(0.00001, e.value - mult * atr) });
  });
  return { upper, mid, lower };
}

export function calcWilliamsR(bars, period = 14) {
  if (!bars || bars.length < period) return [];
  const out = [];
  for (let i = period - 1; i < bars.length; i++) {
    let hi = -Infinity, lo = Infinity;
    for (let j = i - period + 1; j <= i; j++) {
      if (bars[j].high > hi) hi = bars[j].high;
      if (bars[j].low < lo) lo = bars[j].low;
    }
    const span = hi - lo;
    const val = span > 0 ? ((hi - bars[i].close) / span) * -100 : -50;
    out.push({ time: bars[i].time, value: val });
  }
  return out;
}

export function calcAutoSRZones(bars) {
  if (!bars || bars.length < 25) return [];
  const slice = bars.slice(-180);
  const curPx = slice[slice.length - 1].close;
  const pivHighs = [];
  const pivLows = [];
  const w = 3;
  for (let i = w; i < slice.length - w; i++) {
    let isHigh = true, isLow = true;
    for (let j = 1; j <= w; j++) {
      if (slice[i].high <= slice[i - j].high || slice[i].high < slice[i + j].high) isHigh = false;
      if (slice[i].low >= slice[i - j].low || slice[i].low > slice[i + j].low) isLow = false;
    }
    if (isHigh) pivHighs.push(slice[i].high);
    if (isLow) pivLows.push(slice[i].low);
  }
  const tol = Math.max(curPx * 0.0055, 1e-6);
  const cluster = (vals, type) => {
    const sorted = [...vals].sort((a, b) => a - b);
    const groups = [];
    sorted.forEach(v => {
      const g = groups.find(x => Math.abs(x.mid - v) <= tol);
      if (g) {
        g.items.push(v);
        g.low = Math.min(g.low, v);
        g.high = Math.max(g.high, v);
        g.mid = g.items.reduce((s, n) => s + n, 0) / g.items.length;
        g.touches = g.items.length;
      } else {
        groups.push({ type, items: [v], low: v * 0.9985, high: v * 1.0015, mid: v, touches: 1 });
      }
    });
    return groups.sort((a, b) => b.touches - a.touches || Math.abs(a.mid - curPx) - Math.abs(b.mid - curPx));
  };
  const resZones = cluster(pivHighs.filter(v => v >= curPx * 0.992), 'resistance').slice(0, 3);
  const supZones = cluster(pivLows.filter(v => v <= curPx * 1.008), 'support').slice(0, 3);
  return [...resZones, ...supZones];
}

export function detectCandlePatterns(bars) {
  if (!bars || bars.length < 5) return { markers: [], latest: null };
  const markers = [];
  let latest = null;
  const start = Math.max(2, bars.length - 80);
  for (let i = start; i < bars.length; i++) {
    const c0 = bars[i - 2], c1 = bars[i - 1], c2 = bars[i];
    const body2 = Math.abs(c2.close - c2.open);
    const rng2 = Math.max(1e-9, c2.high - c2.low);
    const upperW2 = c2.high - Math.max(c2.open, c2.close);
    const lowerW2 = Math.min(c2.open, c2.close) - c2.low;
    const body1 = Math.abs(c1.close - c1.open);
    const body0 = Math.abs(c0.close - c0.open);
    const bull2 = c2.close > c2.open;
    const bear2 = c2.close < c2.open;
    const bull1 = c1.close > c1.open;
    const bear1 = c1.close < c1.open;

    let found = null;
    if (c0.close < c0.open && body0 > rng2 * 0.3 && body1 < body0 * 0.45 && bull2 && c2.close > (c0.open + c0.close) / 2) {
      found = { label: 'Sabah Yıldızı', short: 'SY', bias: 'bull', pos: 'belowBar', shape: 'arrowUp', color: '#089981' };
    } else if (bear1 && bull2 && c2.open <= c1.close && c2.close >= c1.open && body2 > body1 * 1.05) {
      found = { label: 'Yutan Boğa', short: 'YB', bias: 'bull', pos: 'belowBar', shape: 'arrowUp', color: '#089981' };
    } else if (bull1 && bear2 && c2.open >= c1.close && c2.close <= c1.open && body2 > body1 * 1.05) {
      found = { label: 'Yutan Ayı', short: 'YA', bias: 'bear', pos: 'aboveBar', shape: 'arrowDown', color: '#f23645' };
    } else if (lowerW2 >= body2 * 2.1 && upperW2 <= body2 * 0.5 && body2 / rng2 > 0.12) {
      found = { label: 'Çekiç', short: 'ÇK', bias: 'bull', pos: 'belowBar', shape: 'circle', color: '#10b981' };
    } else if (upperW2 >= body2 * 2.1 && lowerW2 <= body2 * 0.5 && body2 / rng2 > 0.12) {
      found = { label: 'Kayan Yıldız', short: 'KY', bias: 'bear', pos: 'aboveBar', shape: 'circle', color: '#f23645' };
    } else if (body2 / rng2 < 0.08 && rng2 > 0) {
      found = { label: 'Doji', short: 'DJ', bias: 'flat', pos: 'aboveBar', shape: 'square', color: '#f59e0b' };
    }

    if (found) {
      markers.push({
        time: c2.time,
        position: found.pos,
        color: found.color,
        shape: found.shape,
        text: found.short
      });
      latest = { label: found.label, bias: found.bias };
    }
  }
  return { markers, latest };
}

export function detectRSIDivergence(bars) {
  if (!bars || bars.length < 36) return [];
  const rsiArr = calcRSI(bars, 14);
  const rsiMap = new Map(rsiArr.map(r => [r.time, r.value]));
  const pivLows = [], pivHighs = [];
  for (let i = 16; i < bars.length - 3; i++) {
    const r = rsiMap.get(bars[i].time);
    if (r === undefined) continue;
    let isLow = true, isHigh = true;
    for (let k = 1; k <= 3; k++) {
      if (bars[i].low >= bars[i - k].low || bars[i].low > bars[i + k].low) isLow = false;
      if (bars[i].high <= bars[i - k].high || bars[i].high < bars[i + k].high) isHigh = false;
    }
    if (isLow) pivLows.push({ idx: i, time: bars[i].time, price: bars[i].low, rsi: r });
    if (isHigh) pivHighs.push({ idx: i, time: bars[i].time, price: bars[i].high, rsi: r });
  }
  const markers = [];
  for (let i = 1; i < pivLows.length; i++) {
    const a = pivLows[i - 1], b = pivLows[i];
    if (b.idx - a.idx >= 4 && b.idx - a.idx <= 45 && b.price < a.price && b.rsi > a.rsi + 1.5) {
      markers.push({ time: b.time, position: 'belowBar', color: '#06b6d4', shape: 'arrowUp', text: 'DIV+' });
    }
  }
  for (let i = 1; i < pivHighs.length; i++) {
    const a = pivHighs[i - 1], b = pivHighs[i];
    if (b.idx - a.idx >= 4 && b.idx - a.idx <= 45 && b.price > a.price && b.rsi < a.rsi - 1.5) {
      markers.push({ time: b.time, position: 'aboveBar', color: '#ec4899', shape: 'arrowDown', text: 'DIV-' });
    }
  }
  return markers.slice(-12);
}

export function computePearsonCorrelation(symbols, getBarsFn, windowBars = 40) {
  const returnsMap = {};
  const lookback = Math.max(10, Math.min(180, Number(windowBars) || 40));
  symbols.forEach(sym => {
    const bars = getBarsFn(sym) || [];
    const rets = [];
    for (let i = 1; i < bars.length; i++) {
      const prev = bars[i - 1].close || 1;
      rets.push((bars[i].close - prev) / prev);
    }
    returnsMap[sym] = rets;
  });
  const matrix = symbols.map(s1 => symbols.map(s2 => {
    if (s1 === s2) return 1;
    const a = returnsMap[s1], b = returnsMap[s2];
    const n = Math.min(a.length, b.length, lookback);
    if (n < 5) return 0;
    const sa = a.slice(-n), sb = b.slice(-n);
    const ma = sa.reduce((s, x) => s + x, 0) / n;
    const mb = sb.reduce((s, x) => s + x, 0) / n;
    let num = 0, da = 0, db = 0;
    for (let i = 0; i < n; i++) {
      const xa = sa[i] - ma, xb = sb[i] - mb;
      num += xa * xb;
      da += xa * xa;
      db += xb * xb;
    }
    const den = Math.sqrt(da * db);
    return den > 0 ? Number((num / den).toFixed(2)) : 0;
  }));
  return { symbols, matrix };
}

export function calcOBV(bars) {
  if (!bars || bars.length < 2) return [];
  let obv = 0;
  const out = [{ time: bars[0].time, value: 0 }];
  for (let i = 1; i < bars.length; i++) {
    const vol = Number(bars[i].volume || 0);
    if (bars[i].close > bars[i - 1].close) obv += vol;
    else if (bars[i].close < bars[i - 1].close) obv -= vol;
    out.push({ time: bars[i].time, value: Number(obv.toFixed(2)) });
  }
  return out;
}

export function calcADX(bars, period = 14) {
  if (!bars || bars.length < period * 2 + 2) return { adx: [], pdi: [], mdi: [] };
  const trs = [], pdms = [], mdms = [];
  for (let i = 1; i < bars.length; i++) {
    const upMove = bars[i].high - bars[i - 1].high;
    const downMove = bars[i - 1].low - bars[i].low;
    pdms.push(upMove > downMove && upMove > 0 ? upMove : 0);
    mdms.push(downMove > upMove && downMove > 0 ? downMove : 0);
    const tr = Math.max(
      bars[i].high - bars[i].low,
      Math.abs(bars[i].high - bars[i - 1].close),
      Math.abs(bars[i].low - bars[i - 1].close)
    );
    trs.push(tr);
  }
  let smTr = trs.slice(0, period).reduce((s, v) => s + v, 0);
  let smPdm = pdms.slice(0, period).reduce((s, v) => s + v, 0);
  let smMdm = mdms.slice(0, period).reduce((s, v) => s + v, 0);
  const dxList = [];
  const pdiOut = [];
  const mdiOut = [];
  for (let i = period; i < trs.length; i++) {
    smTr = smTr - (smTr / period) + trs[i];
    smPdm = smPdm - (smPdm / period) + pdms[i];
    smMdm = smMdm - (smMdm / period) + mdms[i];
    const pdi = smTr > 0 ? (smPdm / smTr) * 100 : 0;
    const mdi = smTr > 0 ? (smMdm / smTr) * 100 : 0;
    const diSum = pdi + mdi;
    const dx = diSum > 0 ? (Math.abs(pdi - mdi) / diSum) * 100 : 0;
    const t = bars[i + 1].time;
    pdiOut.push({ time: t, value: Number(pdi.toFixed(2)) });
    mdiOut.push({ time: t, value: Number(mdi.toFixed(2)) });
    dxList.push({ time: t, value: dx });
  }
  const adxOut = [];
  if (dxList.length >= period) {
    let adx = dxList.slice(0, period).reduce((s, x) => s + x.value, 0) / period;
    adxOut.push({ time: dxList[period - 1].time, value: Number(adx.toFixed(2)) });
    for (let i = period; i < dxList.length; i++) {
      adx = ((adx * (period - 1)) + dxList[i].value) / period;
      adxOut.push({ time: dxList[i].time, value: Number(adx.toFixed(2)) });
    }
  }
  return { adx: adxOut, pdi: pdiOut, mdi: mdiOut };
}

export function calcFVGandOB(bars) {
  if (!bars || bars.length < 15) return { fvgs: [], obs: [] };
  const slice = bars.slice(-140);
  const fvgs = [];
  const obs = [];
  for (let i = 2; i < slice.length; i++) {
    const b0 = slice[i - 2], b1 = slice[i - 1], b2 = slice[i];
    if (b2.low > b0.high && ((b2.low - b0.high) / Math.max(1e-9, b1.close)) > 0.0012) {
      fvgs.push({ type: 'bull', startTime: b0.time, endTime: slice[slice.length - 1].time, top: b2.low, bottom: b0.high });
      if (b0.close < b0.open) {
        obs.push({ type: 'bull', startTime: b0.time, endTime: slice[slice.length - 1].time, top: b0.high, bottom: b0.low });
      }
    }
    if (b2.high < b0.low && ((b0.low - b2.high) / Math.max(1e-9, b1.close)) > 0.0012) {
      fvgs.push({ type: 'bear', startTime: b0.time, endTime: slice[slice.length - 1].time, top: b0.low, bottom: b2.high });
      if (b0.close > b0.open) {
        obs.push({ type: 'bear', startTime: b0.time, endTime: slice[slice.length - 1].time, top: b0.high, bottom: b0.low });
      }
    }
  }
  return { fvgs: fvgs.slice(-5), obs: obs.slice(-4) };
}

export function calcSessionsLevels(bars) {
  if (!bars || bars.length < 24) return null;
  const len = bars.length;
  const prevSlice = bars.slice(Math.max(0, len - 48), Math.max(1, len - 24));
  const weekSlice = bars.slice(Math.max(0, len - 120));
  if (!prevSlice.length || !weekSlice.length) return null;
  return {
    pdh: Math.max(...prevSlice.map(b => b.high)),
    pdl: Math.min(...prevSlice.map(b => b.low)),
    pwh: Math.max(...weekSlice.map(b => b.high)),
    pwl: Math.min(...weekSlice.map(b => b.low))
  };
}

export function calcCVD(bars) {
  if (!bars || !bars.length) return { deltaHist: [], cvdLine: [] };
  let cum = 0;
  const deltaHist = [];
  const cvdLine = [];
  bars.forEach(b => {
    const range = Math.max(1e-9, b.high - b.low);
    const bodyRatio = (b.close - b.open) / range;
    const clampedRatio = Math.max(-1, Math.min(1, bodyRatio * 1.35));
    const vol = Math.max(0, Number(b.volume || 0));
    const delta = vol * clampedRatio;
    cum += delta;
    deltaHist.push({
      time: b.time,
      value: Number(delta.toFixed(2)),
      color: delta >= 0 ? 'rgba(8, 153, 129, 0.55)' : 'rgba(242, 54, 69, 0.55)'
    });
    cvdLine.push({
      time: b.time,
      value: Number(cum.toFixed(2))
    });
  });
  return { deltaHist, cvdLine };
}

export function calcRangeStats(bars, logicalA, logicalB) {
  if (!bars || !bars.length) return { barCount: 1, totalVolume: 0 };
  const i1 = Math.max(0, Math.min(bars.length - 1, Math.round(Math.min(logicalA, logicalB))));
  const i2 = Math.max(0, Math.min(bars.length - 1, Math.round(Math.max(logicalA, logicalB))));
  let totalVolume = 0;
  for (let i = i1; i <= i2; i++) {
    totalVolume += Number(bars[i]?.volume || 0);
  }
  return { barCount: Math.max(1, i2 - i1 + 1), totalVolume };
}

export function computeSquarifiedTreemap(items, x, y, w, h) {
  const clean = (items || []).filter(it => (Number(it.weight) || 0) > 0).sort((a, b) => b.weight - a.weight);
  if (!clean.length || w <= 2 || h <= 2) return [];
  const results = [];
  const layout = (list, rx, ry, rw, rh) => {
    if (!list.length || rw <= 1 || rh <= 1) return;
    if (list.length === 1) {
      results.push({ item: list[0], x: rx, y: ry, w: rw, h: rh });
      return;
    }
    const total = list.reduce((s, it) => s + it.weight, 0) || 1;
    let acc = 0;
    let splitIdx = 1;
    for (let i = 0; i < list.length - 1; i++) {
      acc += list[i].weight;
      splitIdx = i + 1;
      if (acc >= total * 0.45) break;
    }
    const left = list.slice(0, splitIdx);
    const right = list.slice(splitIdx);
    const ratio = (left.reduce((s, it) => s + it.weight, 0) || 0.5) / total;
    if (rw >= rh) {
      const w1 = rw * ratio;
      layout(left, rx, ry, w1, rh);
      layout(right, rx + w1, ry, rw - w1, rh);
    } else {
      const h1 = rh * ratio;
      layout(left, rx, ry, rw, h1);
      layout(right, rx, ry + h1, rw, rh - h1);
    }
  };
  layout(clean, x, y, w, h);
  return results;
}

/**
 * Computes exact Risk/Reward, Position Size, Risk $, and Target Reward $ for FXReplay-style planning.
 */
export function computeRiskRewardPosition({ balance = 10000, riskPct = 1, entry, stopLoss, takeProfit }) {
  const cap = Math.max(10, Number(balance) || 10000);
  const rPct = Math.max(0.05, Math.min(100, Number(riskPct) || 1));
  const e = Number(entry);
  const sl = Number(stopLoss);
  const tp = Number(takeProfit);
  if (!Number.isFinite(e) || !Number.isFinite(sl) || e <= 0 || sl <= 0 || Math.abs(e - sl) < 1e-9) {
    return { valid: false, error: 'Giriş ve Stop Loss fiyatı farklı ve pozitif olmalıdır.' };
  }
  const side = sl < e ? 'long' : 'short';
  const stopDist = Math.abs(e - sl);
  const stopDistPct = (stopDist / e) * 100;
  const riskUsd = cap * (rPct / 100);
  const units = riskUsd / stopDist;
  const positionUsd = units * e;
  const estLeverage = positionUsd / cap;

  let rrRatio = 0;
  let rewardUsd = 0;
  let tpDistPct = 0;
  if (Number.isFinite(tp) && tp > 0) {
    const tpDiff = side === 'long' ? (tp - e) : (e - tp);
    if (tpDiff > 0) {
      rrRatio = tpDiff / stopDist;
      rewardUsd = units * tpDiff;
      tpDistPct = (tpDiff / e) * 100;
    }
  }
  return {
    valid: true,
    side,
    riskUsd: Number(riskUsd.toFixed(2)),
    rewardUsd: Number(rewardUsd.toFixed(2)),
    rrRatio: Number(rrRatio.toFixed(2)),
    units: Number(units.toFixed(4)),
    positionUsd: Number(positionUsd.toFixed(2)),
    estLeverage: Number(estLeverage.toFixed(2)),
    stopDistPct: Number(stopDistPct.toFixed(2)),
    tpDistPct: Number(tpDistPct.toFixed(2))
  };
}

/**
 * Computes Risk-On vs Risk-Off Macro Money Flow Index (-100 .. +100) from asset snapshot map.
 */
export function computeMacroMoneyFlow(findAssetFn) {
  const getChg = sym => {
    const a = typeof findAssetFn === 'function' ? findAssetFn(sym) : null;
    return Number(a?.changePct || 0);
  };
  const btc = getChg('BTCUSDT');
  const eth = getChg('ETHUSDT');
  const spx = getChg('SPX');
  const ndx = getChg('NDX');
  const dxy = getChg('DXY');
  const us10y = getChg('US10Y');
  const xau = getChg('XAUUSD');

  const riskOnAvg = (btc + eth + spx + ndx) / 4;
  const defensiveAvg = (dxy * 1.4 + us10y + xau * 0.4) / 2.8;
  const netFlowScore = Math.max(-100, Math.min(100, Math.round((riskOnAvg - defensiveAvg) * 24)));

  let regimeLabel = 'Dengeli Rotasyon';
  let regimeTone = 'neutral';
  if (netFlowScore >= 25) {
    regimeLabel = 'Risk-On (Hisse & Kripto Girişi)';
    regimeTone = 'risk_on';
  } else if (netFlowScore <= -25) {
    regimeLabel = 'Risk-Off (Dolar & Tahvil Sığınağı)';
    regimeTone = 'risk_off';
  }

  return {
    netFlowScore,
    regimeLabel,
    regimeTone,
    riskOnAvg: Number(riskOnAvg.toFixed(2)),
    defensiveAvg: Number(defensiveAvg.toFixed(2)),
    buckets: [
      { label: 'Kripto (BTC/ETH)', chg: Number(((btc + eth) / 2).toFixed(2)) },
      { label: 'ABD Endeks (SPX/NDX)', chg: Number(((spx + ndx) / 2).toFixed(2)) },
      { label: 'Güvenli Liman (Altın)', chg: Number(xau.toFixed(2)) },
      { label: 'Dolar & Faiz (DXY/10Y)', chg: Number(((dxy + us10y) / 2).toFixed(2)) }
    ]
  };
}

/**
 * Indicator-on-Indicator: Computes an EMA signal line smoothed directly over RSI(period).
 */
export function calcRSISignal(bars, rsiPeriod = 14, maPeriod = 14) {
  const rsiArr = calcRSI(bars, rsiPeriod);
  if (rsiArr.length < 2) return [];
  const p = Math.max(2, Math.min(100, Number(maPeriod) || 14));
  const k = 2 / (p + 1);
  const out = [];
  let ema = rsiArr[0].value;
  out.push({ time: rsiArr[0].time, value: Number(ema.toFixed(2)) });
  for (let i = 1; i < rsiArr.length; i++) {
    ema = rsiArr[i].value * k + ema * (1 - k);
    out.push({ time: rsiArr[i].time, value: Number(ema.toFixed(2)) });
  }
  return out;
}

/**
 * Indicator-on-Indicator: Computes an EMA signal line over On-Balance Volume (OBV).
 */
export function calcOBVEma(bars, period = 20) {
  const obvArr = calcOBV(bars);
  if (obvArr.length < 2) return [];
  const p = Math.max(2, Math.min(200, Number(period) || 20));
  const k = 2 / (p + 1);
  const out = [];
  let ema = obvArr[0].value;
  out.push({ time: obvArr[0].time, value: Number(ema.toFixed(2)) });
  for (let i = 1; i < obvArr.length; i++) {
    ema = obvArr[i].value * k + ema * (1 - k);
    out.push({ time: obvArr[i].time, value: Number(ema.toFixed(2)) });
  }
  return out;
}

/**
 * Multi-Timeframe EMA: Aggregates base bars into `mult`-bar higher-timeframe buckets,
 * computes EMA(`period`), and projects stepped HTF EMA values cleanly back onto base timestamps.
 */
export function calcMTFIndicatorEMA(bars, mult = 4, period = 21) {
  if (!bars || bars.length < 8) return [];
  const m = Math.max(2, Math.min(24, Number(mult) || 4));
  const p = Math.max(2, Math.min(200, Number(period) || 21));
  const buckets = [];
  for (let i = 0; i < bars.length; i += m) {
    const slice = bars.slice(i, i + m);
    buckets.push({
      startIdx: i,
      endIdx: i + slice.length - 1,
      close: slice[slice.length - 1].close
    });
  }
  if (!buckets.length) return [];
  const k = 2 / (p + 1);
  let ema = buckets[0].close;
  const out = [];
  buckets.forEach((bk, bi) => {
    ema = bi === 0 ? bk.close : (bk.close * k + ema * (1 - k));
    for (let j = bk.startIdx; j <= bk.endIdx; j++) {
      out.push({ time: bars[j].time, value: ema });
    }
  });
  return out;
}

function calcWMAFromValues(values, period) {
  const p = Math.max(1, Math.floor(period));
  const out = new Array(values.length).fill(null);
  if (values.length < p) return out;
  const denom = (p * (p + 1)) / 2;
  for (let i = p - 1; i < values.length; i++) {
    let sum = 0;
    let valid = true;
    for (let w = 0; w < p; w++) {
      const v = values[i - p + 1 + w];
      if (!Number.isFinite(v)) { valid = false; break; }
      sum += v * (w + 1);
    }
    if (valid) out[i] = sum / denom;
  }
  return out;
}

export function calcVWMA(bars, period = 20) {
  if (!Array.isArray(bars) || !bars.length) return [];
  const p = Math.max(2, Math.min(200, Number(period) || 20));
  const out = [];
  for (let i = p - 1; i < bars.length; i++) {
    let pv = 0;
    let vv = 0;
    for (let j = i - p + 1; j <= i; j++) {
      const vol = Math.max(1e-6, Number(bars[j].volume) || 1);
      pv += Number(bars[j].close) * vol;
      vv += vol;
    }
    out.push({ time: bars[i].time, value: pv / (vv || 1) });
  }
  return out;
}

export function calcHMA(bars, period = 20) {
  if (!Array.isArray(bars) || !bars.length) return [];
  const p = Math.max(4, Math.min(200, Math.floor(Number(period) || 20)));
  const halfP = Math.max(2, Math.floor(p / 2));
  const sqrtP = Math.max(2, Math.round(Math.sqrt(p)));
  const closes = bars.map(b => Number(b.close));
  const wmaHalf = calcWMAFromValues(closes, halfP);
  const wmaFull = calcWMAFromValues(closes, p);
  const diff = closes.map((_, i) => (wmaHalf[i] !== null && wmaFull[i] !== null ? 2 * wmaHalf[i] - wmaFull[i] : NaN));
  const hmaRaw = calcWMAFromValues(diff, sqrtP);
  const out = [];
  for (let i = 0; i < bars.length; i++) {
    if (hmaRaw[i] !== null && Number.isFinite(hmaRaw[i])) {
      out.push({ time: bars[i].time, value: hmaRaw[i] });
    }
  }
  return out;
}

export function calcMFI(bars, period = 14) {
  if (!Array.isArray(bars) || bars.length <= period + 1) return [];
  const p = Math.max(2, Math.min(100, Math.floor(Number(period) || 14)));
  const tp = bars.map(b => (Number(b.high) + Number(b.low) + Number(b.close)) / 3);
  const posMF = new Array(bars.length).fill(0);
  const negMF = new Array(bars.length).fill(0);
  for (let i = 1; i < bars.length; i++) {
    const rm = tp[i] * Math.max(1e-6, Number(bars[i].volume) || 1);
    if (tp[i] > tp[i - 1]) posMF[i] = rm;
    else if (tp[i] < tp[i - 1]) negMF[i] = rm;
  }
  const out = [];
  for (let i = p; i < bars.length; i++) {
    let pSum = 0;
    let nSum = 0;
    for (let j = i - p + 1; j <= i; j++) {
      pSum += posMF[j];
      nSum += negMF[j];
    }
    let val = 50;
    if (nSum <= 1e-12 && pSum > 0) val = 100;
    else if (pSum <= 1e-12 && nSum > 0) val = 0;
    else if (nSum > 0) {
      const mfr = pSum / nSum;
      val = 100 - 100 / (1 + mfr);
    }
    out.push({ time: bars[i].time, value: Number(val.toFixed(2)) });
  }
  return out;
}

export function calcCMF(bars, period = 20) {
  if (!Array.isArray(bars) || bars.length < period) return [];
  const p = Math.max(2, Math.min(100, Math.floor(Number(period) || 20)));
  const mfv = bars.map(b => {
    const hi = Number(b.high);
    const lo = Number(b.low);
    const cl = Number(b.close);
    const vol = Math.max(0, Number(b.volume) || 0);
    const span = hi - lo;
    const mfm = span > 1e-12 ? ((cl - lo) - (hi - cl)) / span : 0;
    return { mfv: mfm * vol, vol };
  });
  const out = [];
  for (let i = p - 1; i < bars.length; i++) {
    let sumMFV = 0;
    let sumVol = 0;
    for (let j = i - p + 1; j <= i; j++) {
      sumMFV += mfv[j].mfv;
      sumVol += mfv[j].vol;
    }
    const val = sumVol > 1e-9 ? sumMFV / sumVol : 0;
    out.push({
      time: bars[i].time,
      value: Number(val.toFixed(4)),
      color: val >= 0 ? 'rgba(8, 153, 129, 0.72)' : 'rgba(242, 54, 69, 0.72)'
    });
  }
  return out;
}

export function calcROC(bars, period = 12) {
  if (!Array.isArray(bars) || bars.length <= period) return [];
  const p = Math.max(1, Math.min(200, Math.floor(Number(period) || 12)));
  const out = [];
  for (let i = p; i < bars.length; i++) {
    const prev = Number(bars[i - p].close);
    const cur = Number(bars[i].close);
    const val = prev > 1e-12 ? ((cur - prev) / prev) * 100 : 0;
    out.push({ time: bars[i].time, value: Number(val.toFixed(2)) });
  }
  return out;
}

export function detectPivotHighLow(bars, left = 5, right = 5) {
  if (!Array.isArray(bars) || bars.length < left + right + 1) return [];
  const l = Math.max(2, Math.floor(left));
  const r = Math.max(2, Math.floor(right));
  const markers = [];
  const start = Math.max(l, bars.length - 120);
  for (let i = start; i < bars.length - r; i++) {
    let isPH = true;
    let isPL = true;
    for (let j = i - l; j <= i + r; j++) {
      if (j === i) continue;
      if (bars[j].high >= bars[i].high) isPH = false;
      if (bars[j].low <= bars[i].low) isPL = false;
    }
    if (isPH) {
      markers.push({
        time: bars[i].time,
        position: 'aboveBar',
        color: '#f43f5e',
        shape: 'arrowDown',
        text: 'PH'
      });
    }
    if (isPL) {
      markers.push({
        time: bars[i].time,
        position: 'belowBar',
        color: '#10b981',
        shape: 'arrowUp',
        text: 'PL'
      });
    }
  }
  return markers.slice(-18);
}

export function detectPriceGaps(bars, minPct = 0.08) {
  if (!Array.isArray(bars) || bars.length < 4) return [];
  const gaps = [];
  const start = Math.max(1, bars.length - 140);
  for (let i = start; i < bars.length; i++) {
    const prev = bars[i - 1];
    const cur = bars[i];
    if (cur.low > prev.high) {
      const pct = ((cur.low - prev.high) / Math.max(1e-9, prev.high)) * 100;
      if (pct >= minPct) {
        let filled = false;
        for (let k = i + 1; k < bars.length; k++) {
          if (bars[k].low <= prev.high) { filled = true; break; }
        }
        if (!filled) {
          gaps.push({ dir: 'up', startIdx: i - 1, top: cur.low, bottom: prev.high, pct });
        }
      }
    } else if (cur.high < prev.low) {
      const pct = ((prev.low - cur.high) / Math.max(1e-9, prev.low)) * 100;
      if (pct >= minPct) {
        let filled = false;
        for (let k = i + 1; k < bars.length; k++) {
          if (bars[k].high >= prev.low) { filled = true; break; }
        }
        if (!filled) {
          gaps.push({ dir: 'down', startIdx: i - 1, top: prev.low, bottom: cur.high, pct });
        }
      }
    }
  }
  return gaps.slice(-6);
}

export function calcParabolicSAR(bars, step = 0.02, maxStep = 0.2) {
  if (!Array.isArray(bars) || bars.length < 3) return [];
  const out = [];
  let isUp = bars[1].close >= bars[0].close;
  let af = step;
  let ep = isUp ? Math.max(bars[0].high, bars[1].high) : Math.min(bars[0].low, bars[1].low);
  let sar = isUp ? bars[0].low : bars[0].high;

  for (let i = 1; i < bars.length; i++) {
    const b = bars[i];
    const prev = bars[i - 1];
    sar = sar + af * (ep - sar);
    if (isUp) {
      sar = Math.min(sar, prev.low, i >= 2 ? bars[i - 2].low : prev.low);
      if (b.low < sar) {
        isUp = false;
        sar = ep;
        ep = b.low;
        af = step;
      } else if (b.high > ep) {
        ep = b.high;
        af = Math.min(maxStep, af + step);
      }
    } else {
      sar = Math.max(sar, prev.high, i >= 2 ? bars[i - 2].high : prev.high);
      if (b.high > sar) {
        isUp = true;
        sar = ep;
        ep = b.high;
        af = step;
      } else if (b.low < ep) {
        ep = b.low;
        af = Math.min(maxStep, af + step);
      }
    }
    out.push({
      time: b.time,
      value: Number(sar.toFixed(6)),
      dir: isUp ? 1 : -1,
      color: isUp ? '#10b981' : '#f43f5e'
    });
  }
  return out;
}

export function calcTTMSqueeze(bars, period = 20, bbMult = 2, kcMult = 1.5) {
  if (!Array.isArray(bars) || bars.length < period + 2) return [];
  const out = [];
  for (let i = period - 1; i < bars.length; i++) {
    const win = bars.slice(i - period + 1, i + 1);
    const mean = win.reduce((s, b) => s + b.close, 0) / period;
    const variance = win.reduce((s, b) => s + Math.pow(b.close - mean, 2), 0) / period;
    const sd = Math.sqrt(variance);
    const bbUpper = mean + bbMult * sd;
    const bbLower = mean - bbMult * sd;

    let trSum = 0;
    let hiMax = -Infinity;
    let loMin = Infinity;
    for (let k = 0; k < win.length; k++) {
      const cur = win[k];
      const prevClose = (i - period + 1 + k > 0) ? bars[i - period + k].close : cur.open;
      const tr = Math.max(cur.high - cur.low, Math.abs(cur.high - prevClose), Math.abs(cur.low - prevClose));
      trSum += tr;
      if (cur.high > hiMax) hiMax = cur.high;
      if (cur.low < loMin) loMin = cur.low;
    }
    const atr = trSum / period;
    const kcUpper = mean + kcMult * atr;
    const kcLower = mean - kcMult * atr;
    const squeezeOn = bbLower > kcLower && bbUpper < kcUpper;
    const midline = ((hiMax + loMin) / 2 + mean) / 2;
    const momentum = bars[i].close - midline;

    out.push({
      time: bars[i].time,
      squeezeOn,
      momentum: Number(momentum.toFixed(6)),
      bbUpper,
      bbLower,
      kcUpper,
      kcLower
    });
  }
  return out;
}

