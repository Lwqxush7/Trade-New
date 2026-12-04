// Safe recursive-descent Pine-style formula & multi-line script parser/evaluator (zero eval / zero Function).
// Supports:
//  - Built-in series: open, high, low, close, volume, hl2, hlc3, ohlc4, bar_index
//  - Functions: sma(src, n), ema(src, n), rsi(src, n), highest(src, n), lowest(src, n), stdev(src, n),
//               crossover(a, b), crossunder(a, b), change(src, n), nz(src, rep), abs(x), max(a,b), min(a,b), input(val, title)
//  - Multi-line assignments (fast = ema(close, 9)), ternary (? :), comparisons, and plot/hline/plotshape.

const SERIES_IDENTIFIERS = new Set(['open', 'high', 'low', 'close', 'volume', 'hl2', 'hlc3', 'ohlc4', 'bar_index']);
const FUNCTIONS = new Set([
  'sma', 'ema', 'rsi', 'highest', 'lowest', 'stdev',
  'crossover', 'crossunder', 'change', 'nz',
  'abs', 'max', 'min', 'input'
]);

const DEFAULT_PLOT_COLORS = ['#38bdf8', '#f59e0b', '#a855f7', '#10b981', '#ec4899', '#eab308'];

export function tokenizeFormula(input, opts = {}) {
  const maxLen = opts.maxLength || 240;
  const allowStrings = Boolean(opts.allowStrings);
  const src = String(input || '').trim();
  if (!src) throw new Error('Formül boş olamaz.');
  if (src.length > maxLen) throw new Error(`Formül ${maxLen} karakterden uzun olamaz.`);

  const tokens = [];
  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    if (/\s/.test(ch)) { i++; continue; }
    if (allowStrings && (ch === '"' || ch === "'")) {
      const quote = ch;
      i++;
      let strVal = '';
      while (i < src.length && src[i] !== quote) {
        strVal += src[i++];
      }
      if (i >= src.length) throw new Error('Kapanmamış metin tırnağı.');
      i++; // consume closing quote
      tokens.push({ type: 'str', value: strVal });
      continue;
    }
    if (/[0-9.]/.test(ch)) {
      let numStr = '';
      let dots = 0;
      while (i < src.length && /[0-9.]/.test(src[i])) {
        if (src[i] === '.') dots++;
        if (dots > 1) throw new Error('Geçersiz sayı biçimi.');
        numStr += src[i++];
      }
      const val = Number(numStr);
      if (!Number.isFinite(val)) throw new Error('Geçersiz sayı değeri.');
      tokens.push({ type: 'num', value: val });
      continue;
    }
    if (/[a-zA-Z_]/.test(ch)) {
      let ident = '';
      while (i < src.length && /[a-zA-Z0-9_]/.test(src[i])) ident += src[i++];
      tokens.push({ type: 'ident', value: ident.toLowerCase() });
      continue;
    }
    const two = src.slice(i, i + 2);
    if (two === '>=' || two === '<=' || two === '==' || two === '!=' || two === '&&' || two === '||') {
      tokens.push({ type: 'op', value: two });
      i += 2;
      continue;
    }
    if ('+-*/><(),?:'.includes(ch)) {
      if (ch === '(' || ch === ')') tokens.push({ type: 'paren', value: ch });
      else if (ch === ',') tokens.push({ type: 'comma', value: ',' });
      else if (ch === '?') tokens.push({ type: 'op', value: '?' });
      else if (ch === ':') tokens.push({ type: 'op', value: ':' });
      else tokens.push({ type: 'op', value: ch });
      i++;
      continue;
    }
    throw new Error(`Desteklenmeyen karakter: "${ch}"`);
  }
  return tokens;
}

export function parseFormulaAST(input, opts = {}) {
  const tokens = tokenizeFormula(input, opts);
  const envNames = opts.envNames instanceof Set ? opts.envNames : new Set();
  let pos = 0;
  const peek = () => tokens[pos] || null;
  const consume = () => tokens[pos++];

  function parseTernary() {
    const cond = parseLogical();
    if (peek() && peek().type === 'op' && peek().value === '?') {
      consume();
      const yesBranch = parseTernary();
      const colon = consume();
      if (!colon || colon.type !== 'op' || colon.value !== ':') {
        throw new Error('Üçlü koşul (? :) için ":" bekleniyor.');
      }
      const noBranch = parseTernary();
      return { kind: 'ternary', cond, yesBranch, noBranch };
    }
    return cond;
  }

  function parseLogical() {
    let left = parseComparison();
    while (peek() && peek().type === 'op' && (peek().value === '&&' || peek().value === '||')) {
      const op = consume().value;
      const right = parseComparison();
      left = { kind: 'bin', op, left, right };
    }
    return left;
  }

  function parseComparison() {
    let left = parseExpr();
    while (peek() && peek().type === 'op' && ['>', '<', '>=', '<=', '==', '!='].includes(peek().value)) {
      const op = consume().value;
      const right = parseExpr();
      left = { kind: 'bin', op, left, right };
    }
    return left;
  }

  function parseExpr() {
    let left = parseTerm();
    while (peek() && peek().type === 'op' && (peek().value === '+' || peek().value === '-')) {
      const op = consume().value;
      const right = parseTerm();
      left = { kind: 'bin', op, left, right };
    }
    return left;
  }

  function parseTerm() {
    let left = parseUnary();
    while (peek() && peek().type === 'op' && (peek().value === '*' || peek().value === '/')) {
      const op = consume().value;
      const right = parseUnary();
      left = { kind: 'bin', op, left, right };
    }
    return left;
  }

  function parseUnary() {
    if (peek() && peek().type === 'op' && (peek().value === '-' || peek().value === '+')) {
      const op = consume().value;
      const arg = parsePrimary();
      return op === '-' ? { kind: 'neg', arg } : arg;
    }
    return parsePrimary();
  }

  function parsePrimary() {
    const tk = peek();
    if (!tk) throw new Error('Beklenmeyen formül sonu.');
    if (tk.type === 'num') {
      consume();
      return { kind: 'num', value: tk.value };
    }
    if (tk.type === 'str') {
      consume();
      return { kind: 'str', value: tk.value };
    }
    if (tk.type === 'paren' && tk.value === '(') {
      consume();
      const inner = parseTernary();
      const close = consume();
      if (!close || close.type !== 'paren' || close.value !== ')') {
        throw new Error('Kapanmamış parantez.');
      }
      return inner;
    }
    if (tk.type === 'ident') {
      const name = consume().value;
      if (peek() && peek().type === 'paren' && peek().value === '(') {
        if (!FUNCTIONS.has(name)) throw new Error(`Bilinmeyen fonksiyon: ${name}`);
        consume(); // (
        const args = [];
        if (!(peek() && peek().type === 'paren' && peek().value === ')')) {
          while (true) {
            args.push(parseTernary());
            if (peek() && peek().type === 'comma') { consume(); continue; }
            break;
          }
        }
        const close = consume();
        if (!close || close.type !== 'paren' || close.value !== ')') {
          throw new Error(`${name}(...) parantezi kapanmadı.`);
        }
        return { kind: 'call', name, args };
      }
      if (!SERIES_IDENTIFIERS.has(name) && !envNames.has(name)) {
        throw new Error(`Bilinmeyen değişken: ${name}`);
      }
      return { kind: 'series', name };
    }
    throw new Error(`Beklenmeyen ifade: ${tk.value}`);
  }

  const ast = parseTernary();
  if (pos < tokens.length) throw new Error(`Fazla sembol: ${tokens[pos].value}`);
  return ast;
}

function seriesSMA(arr, len) {
  const n = Math.max(1, Math.min(400, Math.round(len)));
  const out = new Array(arr.length).fill(null);
  let sum = 0;
  let validCount = 0;
  for (let i = 0; i < arr.length; i++) {
    const v = arr[i];
    if (v === null || !Number.isFinite(Number(v))) {
      sum = 0;
      validCount = 0;
      continue;
    }
    sum += Number(v);
    validCount++;
    if (validCount > n) {
      const drop = Number(arr[i - n]);
      if (Number.isFinite(drop)) sum -= drop;
      validCount = n;
    }
    if (validCount === n) out[i] = sum / n;
  }
  return out;
}

function seriesEMA(arr, len) {
  const n = Math.max(1, Math.min(400, Math.round(len)));
  const k = 2 / (n + 1);
  const out = new Array(arr.length).fill(null);
  let prev = null;
  for (let i = 0; i < arr.length; i++) {
    const raw = arr[i];
    if (raw === null) continue;
    const v = Number(raw);
    if (!Number.isFinite(v)) continue;
    prev = prev === null ? v : v * k + prev * (1 - k);
    out[i] = prev;
  }
  return out;
}

function seriesRSI(arr, len) {
  const n = Math.max(2, Math.min(100, Math.round(len)));
  const out = new Array(arr.length).fill(null);
  let avgGain = 0;
  let avgLoss = 0;
  for (let i = 1; i < arr.length; i++) {
    const cur = Number(arr[i]);
    const prev = Number(arr[i - 1]);
    if (!Number.isFinite(cur) || !Number.isFinite(prev)) continue;
    const diff = cur - prev;
    const gain = diff > 0 ? diff : 0;
    const loss = diff < 0 ? -diff : 0;
    if (i <= n) {
      avgGain += gain;
      avgLoss += loss;
      if (i === n) {
        avgGain /= n;
        avgLoss /= n;
        const rs = avgLoss === 0 ? 100 : avgGain / avgLoss;
        out[i] = 100 - 100 / (1 + rs);
      }
    } else {
      avgGain = (avgGain * (n - 1) + gain) / n;
      avgLoss = (avgLoss * (n - 1) + loss) / n;
      const rs = avgLoss === 0 ? 100 : avgGain / avgLoss;
      out[i] = 100 - 100 / (1 + rs);
    }
  }
  return out;
}

function seriesExtreme(arr, len, isMax) {
  const n = Math.max(1, Math.min(400, Math.round(len)));
  const out = new Array(arr.length).fill(null);
  for (let i = 0; i < arr.length; i++) {
    if (arr[i] === null) continue;
    let best = Number(arr[i]);
    if (!Number.isFinite(best)) continue;
    const from = Math.max(0, i - n + 1);
    for (let j = from; j <= i; j++) {
      if (arr[j] === null) continue;
      const v = Number(arr[j]);
      if (Number.isFinite(v)) best = isMax ? Math.max(best, v) : Math.min(best, v);
    }
    out[i] = best;
  }
  return out;
}

function seriesStdev(arr, len) {
  const n = Math.max(2, Math.min(400, Math.round(len)));
  const out = new Array(arr.length).fill(null);
  for (let i = n - 1; i < arr.length; i++) {
    let sum = 0, cnt = 0;
    for (let j = i - n + 1; j <= i; j++) {
      if (arr[j] === null || !Number.isFinite(Number(arr[j]))) continue;
      sum += Number(arr[j]);
      cnt++;
    }
    if (cnt < n) continue;
    const mean = sum / n;
    let sq = 0;
    for (let j = i - n + 1; j <= i; j++) {
      sq += Math.pow(Number(arr[j]) - mean, 2);
    }
    out[i] = Math.sqrt(sq / n);
  }
  return out;
}

function seriesCross(a, b, isOver) {
  const out = new Array(a.length).fill(0);
  for (let i = 1; i < a.length; i++) {
    if (a[i - 1] === null || b[i - 1] === null || a[i] === null || b[i] === null) continue;
    if (isOver) {
      out[i] = (a[i - 1] <= b[i - 1] && a[i] > b[i]) ? 1 : 0;
    } else {
      out[i] = (a[i - 1] >= b[i - 1] && a[i] < b[i]) ? 1 : 0;
    }
  }
  return out;
}

function evalAstWithEnv(ast, bars, env = {}) {
  const len = bars.length;

  function evalNode(node) {
    if (node.kind === 'num') {
      return new Array(len).fill(node.value);
    }
    if (node.kind === 'str') {
      return node.value;
    }
    if (node.kind === 'series') {
      if (env[node.name]) return env[node.name];
      return bars.map((b, idx) => {
        if (node.name === 'bar_index') return idx;
        if (node.name === 'hl2') return (b.high + b.low) / 2;
        if (node.name === 'hlc3') return (b.high + b.low + b.close) / 3;
        if (node.name === 'ohlc4') return (b.open + b.high + b.low + b.close) / 4;
        return Number(b[node.name]) || 0;
      });
    }
    if (node.kind === 'neg') {
      const a = evalNode(node.arg);
      return a.map(v => (v === null ? null : -v));
    }
    if (node.kind === 'ternary') {
      const C = evalNode(node.cond);
      const Y = evalNode(node.yesBranch);
      const N = evalNode(node.noBranch);
      return C.map((cv, i) => (cv ? Y[i] : N[i]));
    }
    if (node.kind === 'bin') {
      const L = evalNode(node.left);
      const R = evalNode(node.right);
      return L.map((lv, i) => {
        const rv = R[i];
        if (lv === null || rv === null) return null;
        if (node.op === '+') return lv + rv;
        if (node.op === '-') return lv - rv;
        if (node.op === '*') return lv * rv;
        if (node.op === '/') return Math.abs(rv) < 1e-12 ? null : lv / rv;
        if (node.op === '>') return lv > rv ? 1 : 0;
        if (node.op === '<') return lv < rv ? 1 : 0;
        if (node.op === '>=') return lv >= rv ? 1 : 0;
        if (node.op === '<=') return lv <= rv ? 1 : 0;
        if (node.op === '==') return Math.abs(lv - rv) < 1e-9 ? 1 : 0;
        if (node.op === '!=') return Math.abs(lv - rv) >= 1e-9 ? 1 : 0;
        if (node.op === '&&') return (lv && rv) ? 1 : 0;
        if (node.op === '||') return (lv || rv) ? 1 : 0;
        return null;
      });
    }
    if (node.kind === 'call') {
      if (node.name === 'input') {
        if (!node.args.length || node.args[0].kind !== 'num') {
          throw new Error('input(varsayılan, "Başlık") ilk argüman olarak sayı bekler.');
        }
        return new Array(len).fill(node.args[0].value);
      }
      if (node.name === 'abs') {
        if (node.args.length !== 1) throw new Error('abs() 1 argüman gerektirir.');
        return evalNode(node.args[0]).map(v => (v === null ? null : Math.abs(v)));
      }
      if (node.name === 'nz') {
        if (node.args.length < 1 || node.args.length > 2) throw new Error('nz(seri, [varsayılan]) 1 veya 2 argüman gerektirir.');
        const rep = node.args[1] ? (node.args[1].kind === 'num' ? node.args[1].value : 0) : 0;
        return evalNode(node.args[0]).map(v => (v === null || !Number.isFinite(v) ? rep : v));
      }
      if (node.name === 'max' || node.name === 'min') {
        if (node.args.length !== 2) throw new Error(`${node.name}() 2 argüman gerektirir.`);
        const a = evalNode(node.args[0]);
        const b = evalNode(node.args[1]);
        return a.map((av, i) => (av === null || b[i] === null ? null : (node.name === 'max' ? Math.max(av, b[i]) : Math.min(av, b[i]))));
      }
      if (node.name === 'crossover' || node.name === 'crossunder') {
        if (node.args.length !== 2) throw new Error(`${node.name}(a, b) 2 argüman gerektirir.`);
        const a = evalNode(node.args[0]);
        const b = evalNode(node.args[1]);
        return seriesCross(a, b, node.name === 'crossover');
      }
      if (node.name === 'change') {
        if (node.args.length < 1 || node.args.length > 2) throw new Error('change(seri, [adım]) 1 veya 2 argüman gerektirir.');
        const src = evalNode(node.args[0]);
        const step = node.args[1] && node.args[1].kind === 'num' ? Math.max(1, Math.round(node.args[1].value)) : 1;
        return src.map((v, i) => (i >= step && v !== null && src[i - step] !== null ? v - src[i - step] : null));
      }
      if (node.args.length !== 2 || node.args[1].kind !== 'num') {
        throw new Error(`${node.name}(seri, periyot) sayısal periyot gerektirir.`);
      }
      const srcArr = evalNode(node.args[0]);
      const p = node.args[1].value;
      if (node.name === 'sma') return seriesSMA(srcArr, p);
      if (node.name === 'ema') return seriesEMA(srcArr, p);
      if (node.name === 'rsi') return seriesRSI(srcArr, p);
      if (node.name === 'highest') return seriesExtreme(srcArr, p, true);
      if (node.name === 'lowest') return seriesExtreme(srcArr, p, false);
      if (node.name === 'stdev') return seriesStdev(srcArr, p);
    }
    throw new Error('İfade çözümlenemedi.');
  }

  return evalNode(ast);
}

export function evaluateFormula(input, bars) {
  if (!Array.isArray(bars) || !bars.length) {
    return { values: [], isBoolean: false, error: 'Mum verisi yok.' };
  }
  const ast = parseFormulaAST(input);
  const values = evalAstWithEnv(ast, bars, {});
  const isBoolean = ast.kind === 'bin' && ['>', '<', '>=', '<=', '==', '!='].includes(ast.op);
  return { values, isBoolean, error: null };
}

function splitTopLevelArgs(argsRaw) {
  const args = [];
  let depth = 0;
  let quote = null;
  let cur = '';
  for (let i = 0; i < argsRaw.length; i++) {
    const ch = argsRaw[i];
    if (quote) {
      cur += ch;
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      cur += ch;
      continue;
    }
    if (ch === '(') { depth++; cur += ch; continue; }
    if (ch === ')') { depth--; cur += ch; continue; }
    if (ch === ',' && depth === 0) {
      args.push(cur.trim());
      cur = '';
      continue;
    }
    cur += ch;
  }
  if (cur.trim()) args.push(cur.trim());
  return args;
}

function unquoteStr(raw, fallback = '') {
  const s = String(raw || '').trim();
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    return s.slice(1, -1);
  }
  return s || fallback;
}

function isSafeHexColor(c, fallback) {
  return /^#[0-9a-fA-F]{3,8}$/.test(String(c || '').trim()) ? String(c).trim() : fallback;
}

export function evaluatePineScript(scriptText, bars, defaultPane = 'main') {
  if (!Array.isArray(bars) || !bars.length) {
    return { ok: false, error: 'Mum verisi yok.', pane: defaultPane, plots: [], hlines: [], markers: [] };
  }
  const src = String(scriptText || '').trim();
  if (!src) {
    return { ok: false, error: 'Pine betiği boş olamaz.', pane: defaultPane, plots: [], hlines: [], markers: [] };
  }
  if (src.length > 4000) {
    return { ok: false, error: 'Pine betiği 4000 karakterden uzun olamaz.', pane: defaultPane, plots: [], hlines: [], markers: [] };
  }

  let pane = defaultPane === 'sub' ? 'sub' : 'main';
  const rawLines = src.split(/\r?\n/);
  const lines = [];
  rawLines.forEach((raw, idx) => {
    const t = raw.trim();
    if (/^\/\/\s*@pane\s*=\s*sub\b/i.test(t)) { pane = 'sub'; return; }
    if (/^\/\/\s*@pane\s*=\s*main\b/i.test(t)) { pane = 'main'; return; }
    // Strip trailing // comments safely outside quotes
    let out = '';
    let q = null;
    for (let i = 0; i < raw.length; i++) {
      const ch = raw[i];
      if (q) {
        out += ch;
        if (ch === q) q = null;
      } else if (ch === '"' || ch === "'") {
        q = ch;
        out += ch;
      } else if (ch === '/' && raw[i + 1] === '/') {
        break;
      } else {
        out += ch;
      }
    }
    const clean = out.trim();
    if (clean) lines.push({ lineNo: idx + 1, text: clean });
  });

  if (!lines.length) {
    return { ok: false, error: 'Çalıştırılacak ifade bulunamadı.', pane, plots: [], hlines: [], markers: [] };
  }

  const env = {};
  const envNames = new Set();
  const plots = [];
  const hlines = [];
  const markers = [];
  let lastExprResult = null;

  try {
    lines.forEach(({ lineNo, text }) => {
      // Directive calls: plot(...), hline(...), plotshape(...)
      const callMatch = text.match(/^(plot|hline|plotshape)\s*\(([\s\S]*)\)$/i);
      if (callMatch) {
        const fn = callMatch[1].toLowerCase();
        const args = splitTopLevelArgs(callMatch[2]);
        if (!args.length) throw new Error(`Satır ${lineNo}: ${fn}() en az 1 argüman gerektirir.`);

        if (fn === 'plot') {
          const ast = parseFormulaAST(args[0], { maxLength: 600, allowStrings: true, envNames });
          const values = evalAstWithEnv(ast, bars, env);
          const title = args[1] ? unquoteStr(args[1], `Plot ${plots.length + 1}`).slice(0, 32) : `Plot ${plots.length + 1}`;
          const defCol = DEFAULT_PLOT_COLORS[plots.length % DEFAULT_PLOT_COLORS.length];
          const color = args[2] ? isSafeHexColor(unquoteStr(args[2], defCol), defCol) : defCol;
          const data = [];
          bars.forEach((b, i) => {
            if (values[i] !== null && Number.isFinite(values[i])) {
              data.push({ time: b.time, value: values[i] });
            }
          });
          plots.push({ title, color, data, values });
          return;
        }

        if (fn === 'hline') {
          const val = Number(args[0]);
          if (!Number.isFinite(val)) throw new Error(`Satır ${lineNo}: hline() sayısal değer bekler.`);
          const title = args[1] ? unquoteStr(args[1], String(val)).slice(0, 28) : String(val);
          const color = args[2] ? isSafeHexColor(unquoteStr(args[2], '#64748b'), '#64748b') : '#64748b';
          hlines.push({ value: val, title, color });
          return;
        }

        if (fn === 'plotshape') {
          const ast = parseFormulaAST(args[0], { maxLength: 600, allowStrings: true, envNames });
          const condArr = evalAstWithEnv(ast, bars, env);
          const lbl = args[1] ? unquoteStr(args[1], 'SİNYAL').slice(0, 14) : 'SİNYAL';
          const color = args[2] ? isSafeHexColor(unquoteStr(args[2], '#10b981'), '#10b981') : '#10b981';
          const isBear = /sat|sell|short|düş|crossunder/i.test(lbl);
          bars.forEach((b, i) => {
            if (condArr[i] && condArr[i] > 0) {
              markers.push({
                time: b.time,
                position: isBear ? 'aboveBar' : 'belowBar',
                color,
                shape: isBear ? 'arrowDown' : 'arrowUp',
                text: lbl
              });
            }
          });
          return;
        }
      }

      // Variable assignment: [var|float|int] name = expr
      const assignMatch = text.match(/^(?:(?:var|float|int)\s+)?([a-zA-Z_][a-zA-Z0-9_]*)\s*=\s*([\s\S]+)$/);
      if (assignMatch && !text.includes('==')) {
        const varName = assignMatch[1].toLowerCase();
        if (SERIES_IDENTIFIERS.has(varName)) {
          throw new Error(`Satır ${lineNo}: "${varName}" yerleşik seri adı değiştirilemez.`);
        }
        const rhs = assignMatch[2].trim();
        const ast = parseFormulaAST(rhs, { maxLength: 600, allowStrings: true, envNames });
        const values = evalAstWithEnv(ast, bars, env);
        env[varName] = values;
        envNames.add(varName);
        lastExprResult = { title: varName, values };
        return;
      }

      // Bare expression fallback (compatible with single-line formulas like ema(close, 9))
      const ast = parseFormulaAST(text, { maxLength: 600, allowStrings: true, envNames });
      const values = evalAstWithEnv(ast, bars, env);
      lastExprResult = { title: text.slice(0, 24), values };
    });

    if (!plots.length && lastExprResult) {
      const data = [];
      bars.forEach((b, i) => {
        const v = lastExprResult.values[i];
        if (v !== null && Number.isFinite(v)) data.push({ time: b.time, value: v });
      });
      plots.push({ title: lastExprResult.title, color: '#38bdf8', data, values: lastExprResult.values });
    }

    if (!plots.length) {
      throw new Error('Grafikte çizilecek en az bir plot(...) veya ifade tanımlayın.');
    }

    return { ok: true, error: null, pane, plots, hlines, markers: markers.slice(-60) };
  } catch (err) {
    return { ok: false, error: err?.message || 'Pine betiği çözümlenemedi.', pane, plots: [], hlines: [], markers: [] };
  }
}
