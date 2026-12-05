import {
  YIELD_CURVE as CATALOG_YIELD_CURVE,
  FEATURED_IPOS as CATALOG_FEATURED_IPOS,
  COMMUNITY_SCRIPTS as CATALOG_COMMUNITY_SCRIPTS,
  TOP_STORIES as CATALOG_TOP_STORIES,
  IDEAS_AND_NEWS as CATALOG_IDEAS_AND_NEWS,
  ECONOMIC_CALENDAR as CATALOG_ECONOMIC_CALENDAR,
  computeCalendarSurprise
} from '../data_catalog.js';
import { computeSquarifiedTreemap, calcRSI, calcBollinger, calcSupertrend, calcVolumeProfile, computeTechnicalGauge } from '../indicator_math.js';
import {
  STORAGE_KEYS, loadJSON, saveJSON, formatPrice, formatCompact, formatPct,
  showToast, escapeHtml, projectSpherePoint, computeGlobalSessionsStatus,
  computeMarketBreadthStats, getExchangeSessionStatus, getAssetUnit, catmullRomPath,
  buildSparklineSVG, nextSparkId
} from '../core/config.js';
import { AppState, AppActions, savePrefs, toggleWatchlistSymbol } from '../core/state.js';
import { DataLayer, SignalPulseEngine } from '../core/data_layer.js';

const HeroWorldGlobe = {
  canvas: null,
  ctx: null,
  rafId: null,
  yaw: 0.52,
  pitch: 0.34,
  velYaw: 0,
  targetYaw: null,
  targetPitch: null,
  dragging: false,
  dragMoved: false,
  lastX: 0,
  lastY: 0,
  activeHubId: 'cry',
  hoverHubId: null,
  landPoints: null,
  projectedHubs: [],
  hubs: [
    { id: 'cry', label: 'Kripto', city: 'Binance Global', lat: 47.37, lon: 8.54, symbol: 'BTCUSDT', sub: 'Binance Spot · 7/24 Gerçek Zamanlı' },
    { id: 'ny', label: 'New York', city: 'New York (NYSE)', lat: 40.71, lon: -74.01, symbol: 'SPX', sub: 'ABD Endeksleri · NY Killzone' },
    { id: 'ldn', label: 'Londra', city: 'Londra (FX/LSE)', lat: 51.51, lon: -0.13, symbol: 'EURUSD', sub: 'Majör Parite · Londra Killzone' },
    { id: 'fra', label: 'Frankfurt', city: 'Frankfurt (XETR)', lat: 50.11, lon: 8.68, symbol: 'DAX', sub: 'Almanya 40 · Avrupa Seansı' },
    { id: 'ist', label: 'İstanbul', city: 'İstanbul (BIST)', lat: 41.01, lon: 28.98, symbol: 'XU100', sub: 'Borsa İstanbul · Ulusal Endeks' },
    { id: 'tyo', label: 'Tokyo', city: 'Tokyo (TSE)', lat: 35.68, lon: 139.69, symbol: 'NI225', sub: 'Nikkei 225 · Asya Seansı' },
    { id: 'hkg', label: 'Hong Kong', city: 'Hong Kong (HKEX)', lat: 22.32, lon: 114.17, symbol: '000001', sub: 'Asya Pasifik Likidite Merkezi' }
  ],

  ensureLandPoints() {
    if (this.landPoints) return this.landPoints;
    const polys = [
      // Kuzey Amerika
      [[68,-162],[70,-130],[60,-95],[50,-56],[42,-70],[30,-81],[25,-81],[20,-87],[14,-84],[10,-78],[16,-94],[24,-108],[33,-117],[48,-125],[59,-140]],
      // Güney Amerika
      [[11,-74],[10,-62],[2,-50],[-8,-35],[-22,-41],[-38,-57],[-54,-68],[-44,-74],[-20,-71],[-4,-81]],
      // Avrupa & Anadolu
      [[36,-9],[43,-9],[48,-4],[55,8],[62,6],[70,22],[67,40],[55,44],[45,38],[41,29],[37,27],[38,15],[43,5]],
      // Afrika
      [[35,-6],[36,10],[32,32],[20,38],[11,50],[-2,41],[-24,35],[-34,20],[-18,12],[4,9],[6,-11],[18,-17]],
      // Asya
      [[68,45],[72,95],[70,145],[60,164],[44,142],[35,137],[31,121],[21,108],[10,104],[2,103],[8,78],[23,68],[26,56],[36,36],[42,44]],
      // Avustralya
      [[-12,130],[-14,143],[-26,153],[-38,147],[-35,136],[-33,115],[-21,114]]
    ];
    const pointInPoly = (lat, lon, poly) => {
      let inside = false;
      for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const yi = poly[i][0], xi = poly[i][1];
        const yj = poly[j][0], xj = poly[j][1];
        const intersect = ((yi > lat) !== (yj > lat)) && (lon < ((xj - xi) * (lat - yi)) / ((yj - yi) || 1e-6) + xi);
        if (intersect) inside = !inside;
      }
      return inside;
    };
    const pts = [];
    for (let lat = -56; lat <= 74; lat += 4.2) {
      const stepLon = Math.max(4.5, 4.5 / Math.max(0.28, Math.cos(lat * Math.PI / 180)));
      for (let lon = -170; lon <= 176; lon += stepLon) {
        if (polys.some(p => pointInPoly(lat, lon, p))) {
          pts.push([lat, lon]);
        }
      }
    }
    this.landPoints = pts;
    return pts;
  },

  getActiveHub() {
    return this.hubs.find(h => h.id === this.activeHubId) || this.hubs[0];
  },

  renderDetail() {
    const el = document.getElementById('hero-globe-detail');
    if (!el) return;
    const hub = this.getActiveHub();
    const asset = DataLayer.findAsset(hub.symbol);
    const exMap = { cry: 'BINANCE', ny: 'NYSE', ldn: 'LSE', fra: 'XETRA', ist: 'BIST', tyo: 'TSE', hkg: 'HKEX' };
    const sess = getExchangeSessionStatus(exMap[hub.id] || 'BINANCE');
    const isOpen = sess.cls === 'always' || sess.cls === 'open';
    const dotCol = isOpen ? '#10b981' : '#f59e0b';
    const dec = asset ? asset.decimals : 2;
    const px = asset ? formatPrice(asset.price, dec) : '--';
    const chg = asset ? Number(asset.changePct || 0) : 0;
    const chgCls = chg >= 0 ? 'positive' : 'negative';
    el.innerHTML = `
      <div class="hero-globe-detail-meta">
        <span class="hero-globe-status-dot" style="color:${dotCol};"><i style="background:${dotCol};"></i>${escapeHtml(sess.label)}</span>
        <strong style="color:#f8fafc;">${escapeHtml(hub.city)}</strong>
        <span class="muted-tag" style="color:#94a3b8;">${escapeHtml(sess.detail)}</span>
        <span class="mono" style="color:#e2e8f0;font-weight:700;">${escapeHtml(hub.symbol)} ${px}</span>
        <span class="mono ${chgCls}" style="font-weight:700;">${formatPct(chg)}</span>
      </div>
      <button type="button" class="btn btn-primary" style="padding:4px 10px;font-size:11.5px;" data-globe-open="${escapeHtml(hub.symbol)}">Grafikte Aç ↗</button>
    `;
    el.querySelector('[data-globe-open]')?.addEventListener('click', () => AppActions.openSymbolInChart?.(hub.symbol));
  },

  selectHub(hubId, centerGlobe = true) {
    const hub = this.hubs.find(h => h.id === hubId);
    if (!hub) return;
    this.activeHubId = hub.id;
    this.velYaw = 0;
    if (centerGlobe) {
      this.targetYaw = -(hub.lon * Math.PI / 180);
      this.targetPitch = Math.max(-0.55, Math.min(0.65, hub.lat * Math.PI / 180 * 0.65));
    }
    const readout = document.getElementById('hero-globe-active-hub');
    if (readout) readout.textContent = `${hub.city} · ${hub.symbol}`;
    document.querySelectorAll('#hero-globe-hubs [data-hub-id]').forEach(b => {
      const act = b.getAttribute('data-hub-id') === hub.id;
      b.classList.toggle('active', act);
      b.setAttribute('aria-pressed', act ? 'true' : 'false');
    });
    this.renderDetail();
    updateHomeHeroAndTapeInPlace(true);
    this.draw();
  },

  renderHubButtons() {
    const box = document.getElementById('hero-globe-hubs');
    if (!box) return;
    box.innerHTML = this.hubs.map(h => {
      const act = h.id === this.activeHubId;
      return `
        <button type="button" class="hero-hub-btn ${act ? 'active' : ''}" data-hub-id="${h.id}" aria-pressed="${act ? 'true' : 'false'}" title="${h.city} (${h.symbol})">
          ${h.label}
        </button>
      `;
    }).join('');
    box.querySelectorAll('[data-hub-id]').forEach(btn => {
      btn.addEventListener('click', () => this.selectHub(btn.getAttribute('data-hub-id'), true));
    });
  },

  mount() {
    this.canvas = document.getElementById('hero-world-globe');
    if (!this.canvas) return;
    this.ctx = this.canvas.getContext('2d');
    this.ensureLandPoints();
    this.renderHubButtons();
    const readout = document.getElementById('hero-globe-active-hub');
    const activeHub = this.getActiveHub();
    if (readout && activeHub) readout.textContent = `${activeHub.city} · ${activeHub.symbol}`;
    this.renderDetail();
    this.bindEvents();
    this.resizeCanvas();
    this.draw();
    const reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!reducedMotion && !this.rafId) {
      let lastDrawTs = 0;
      const tick = (now = 0) => {
        if (AppState.route !== 'home') {
          this.rafId = null;
          return;
        }
        const rect = this.canvas ? this.canvas.getBoundingClientRect() : null;
        const inView = Boolean(rect && rect.bottom > 0 && rect.top < (window.innerHeight || 900));
        const activeMotion = this.dragging || this.targetYaw !== null || Math.abs(this.velYaw) > 0.0004;
        const minInterval = activeMotion ? 16 : 50;
        if (inView && (now - lastDrawTs >= minInterval)) {
          lastDrawTs = now;
          if (this.targetYaw !== null) {
            const dy = this.targetYaw - this.yaw;
            const dp = (this.targetPitch ?? this.pitch) - this.pitch;
            this.yaw += dy * 0.14;
            this.pitch += dp * 0.14;
            if (Math.abs(dy) < 0.004 && Math.abs(dp) < 0.004) {
              this.targetYaw = null;
              this.targetPitch = null;
            }
          } else if (!this.dragging) {
            if (Math.abs(this.velYaw) > 0.0004) {
              this.yaw += this.velYaw;
              this.velYaw *= 0.90;
            } else {
              this.velYaw = 0;
              this.yaw += 0.0038;
            }
          }
          this.draw();
        }
        this.rafId = requestAnimationFrame(tick);
      };
      this.rafId = requestAnimationFrame(tick);
    }
  },

  stop() {
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  },

  resizeCanvas() {
    if (!this.canvas) return;
    const rect = this.canvas.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(320, Math.round(rect.width || 560));
    const h = Math.max(210, Math.round(rect.height || 248));
    if (this.canvas.width !== w * dpr || this.canvas.height !== h * dpr) {
      this.canvas.width = w * dpr;
      this.canvas.height = h * dpr;
    }
  },

  bindEvents() {
    if (!this.canvas || this.canvas.dataset.globeBound) return;
    this.canvas.dataset.globeBound = '1';
    this.canvas.addEventListener('mousedown', e => {
      this.dragging = true;
      this.dragMoved = false;
      this.targetYaw = null;
      this.velYaw = 0;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
    });
    window.addEventListener('mousemove', e => {
      if (AppState.route !== 'home' || !this.canvas) return;
      if (this.dragging) {
        const dx = e.clientX - this.lastX;
        const dy = e.clientY - this.lastY;
        if (Math.abs(dx) > 2 || Math.abs(dy) > 2) this.dragMoved = true;
        this.velYaw = dx * 0.0045;
        this.yaw += dx * 0.0075;
        this.pitch = Math.max(-0.75, Math.min(0.75, this.pitch + dy * 0.0055));
        this.lastX = e.clientX;
        this.lastY = e.clientY;
        this.draw();
        return;
      }
      const rect = this.canvas.getBoundingClientRect();
      if (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom) {
        if (this.hoverHubId) { this.hoverHubId = null; this.canvas.style.cursor = 'grab'; }
        return;
      }
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      let hit = null;
      for (const h of this.projectedHubs) {
        if (!h.visible) continue;
        const dist = Math.hypot(mx - h.x, my - h.y);
        if (dist < 16) { hit = h.id; break; }
      }
      this.hoverHubId = hit;
      this.canvas.style.cursor = hit ? 'pointer' : 'grab';
    });
    window.addEventListener('mouseup', () => {
      this.dragging = false;
    });
    this.canvas.addEventListener('click', e => {
      if (this.dragMoved) return;
      const rect = this.canvas.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      for (const h of this.projectedHubs) {
        if (!h.visible) continue;
        if (Math.hypot(mx - h.x, my - h.y) < 18) {
          this.selectHub(h.id, true);
          return;
        }
      }
    });
    this.canvas.addEventListener('dblclick', () => {
      AppActions.openSymbolInChart?.(this.getActiveHub().symbol);
    });
  },

  draw() {
    if (!this.canvas || !this.ctx) return;
    this.resizeCanvas();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = this.canvas.width / dpr;
    const h = this.canvas.height / dpr;
    const ctx = this.ctx;
    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, w, h);

    const cx = w * 0.5;
    const cy = h * 0.5;
    const r = Math.min(w, h) * 0.43;

    // Çok renkli atmosfer halosu (3D cam derinlik)
    const haloGrad = ctx.createRadialGradient(cx, cy, r * 0.85, cx, cy, r * 1.24);
    haloGrad.addColorStop(0, 'rgba(56, 189, 248, 0.22)');
    haloGrad.addColorStop(0.5, 'rgba(139, 92, 246, 0.14)');
    haloGrad.addColorStop(1, 'rgba(8, 12, 24, 0)');
    ctx.beginPath();
    ctx.arc(cx, cy, r * 1.24, 0, Math.PI * 2);
    ctx.fillStyle = haloGrad;
    ctx.fill();

    // Küre gövdesi ve çok tonlu rim ışığı
    const sphereGrad = ctx.createRadialGradient(cx - r * 0.34, cy - r * 0.32, r * 0.08, cx, cy, r * 1.06);
    sphereGrad.addColorStop(0, '#1e3a6e');
    sphereGrad.addColorStop(0.42, '#111d3a');
    sphereGrad.addColorStop(0.82, '#0a1022');
    sphereGrad.addColorStop(1, '#050811');
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = sphereGrad;
    ctx.fill();
    const rimGrad = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
    rimGrad.addColorStop(0, 'rgba(56, 189, 248, 0.52)');
    rimGrad.addColorStop(0.5, 'rgba(167, 139, 250, 0.42)');
    rimGrad.addColorStop(1, 'rgba(16, 185, 129, 0.46)');
    ctx.strokeStyle = rimGrad;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Enlem ve Boylam ince tel ağı
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.12)';
    ctx.lineWidth = 0.7;
    for (let lat = -60; lat <= 60; lat += 30) {
      ctx.beginPath();
      let started = false;
      for (let lon = -180; lon <= 180; lon += 10) {
        const p = projectSpherePoint(lat, lon, this.yaw, this.pitch, r, cx, cy);
        if (!p.visible) { started = false; continue; }
        if (!started) { ctx.moveTo(p.x, p.y); started = true; }
        else ctx.lineTo(p.x, p.y);
      }
      ctx.stroke();
    }
    for (let lon = -150; lon <= 180; lon += 30) {
      ctx.beginPath();
      let started = false;
      for (let lat = -85; lat <= 85; lat += 8) {
        const p = projectSpherePoint(lat, lon, this.yaw, this.pitch, r, cx, cy);
        if (!p.visible) { started = false; continue; }
        if (!started) { ctx.moveTo(p.x, p.y); started = true; }
        else ctx.lineTo(p.x, p.y);
      }
      ctx.stroke();
    }

    // Kıta nokta matrisi (cam yansımalı mavi-camgöbeği-mor tonlama)
    const pts = this.landPoints || [];
    for (let i = 0; i < pts.length; i++) {
      const p = projectSpherePoint(pts[i][0], pts[i][1], this.yaw, this.pitch, r * 0.992, cx, cy);
      if (!p.visible) continue;
      const alpha = 0.30 + Math.min(0.64, p.z * 0.64);
      ctx.fillStyle = i % 5 === 0
        ? `rgba(167, 139, 250, ${alpha.toFixed(2)})`
        : i % 3 === 0
          ? `rgba(56, 189, 248, ${alpha.toFixed(2)})`
          : `rgba(125, 179, 255, ${alpha.toFixed(2)})`;
      ctx.fillRect(p.x - 1, p.y - 1, 2.2, 2.2);
    }

    // Çok renkli büyük daire likidite yayları
    const arcPairs = [
      ['ny', 'ldn', 'rgba(56, 189, 248, 0.72)'],
      ['ldn', 'fra', 'rgba(167, 139, 250, 0.72)'],
      ['fra', 'ist', 'rgba(245, 158, 11, 0.72)'],
      ['ist', 'hkg', 'rgba(16, 185, 129, 0.72)'],
      ['hkg', 'tyo', 'rgba(244, 63, 94, 0.68)'],
      ['ny', 'cry', 'rgba(59, 130, 246, 0.74)']
    ];
    ctx.lineWidth = 1.35;
    arcPairs.forEach(([aId, bId, arcCol]) => {
      const ha = this.hubs.find(x => x.id === aId);
      const hb = this.hubs.find(x => x.id === bId);
      if (!ha || !hb) return;
      ctx.strokeStyle = arcCol;
      ctx.beginPath();
      let started = false;
      const steps = 20;
      for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        const lat = ha.lat + (hb.lat - ha.lat) * t;
        const lon = ha.lon + (hb.lon - ha.lon) * t;
        const lift = Math.sin(t * Math.PI) * 0.095;
        const p = projectSpherePoint(lat, lon, this.yaw, this.pitch, r * (1 + lift), cx, cy);
        if (!p.visible) { started = false; continue; }
        if (!started) { ctx.moveTo(p.x, p.y); started = true; }
        else ctx.lineTo(p.x, p.y);
      }
      ctx.stroke();
    });

    // Finans merkezleri
    this.projectedHubs = [];
    const labelQueue = [];
    const pulse = 0.5 + 0.5 * Math.sin(Date.now() * 0.0045);
    this.hubs.forEach((hub, hIdx) => {
      const p = projectSpherePoint(hub.lat, hub.lon, this.yaw, this.pitch, r * 1.005, cx, cy);
      this.projectedHubs.push({ ...hub, ...p });
      if (!p.visible) return;
      const isAct = hub.id === this.activeHubId;
      const isHov = hub.id === this.hoverHubId;
      if (isAct || isHov) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, isAct ? 8 + pulse * 4 : 7.5, 0, Math.PI * 2);
        ctx.fillStyle = isAct ? 'rgba(56, 189, 248, 0.25)' : 'rgba(167, 139, 250, 0.26)';
        ctx.fill();
        if (isAct) {
          ctx.beginPath();
          ctx.arc(p.x, p.y, 11 + pulse * 5, 0, Math.PI * 2);
          ctx.strokeStyle = `rgba(56, 189, 248, ${(0.45 - pulse * 0.3).toFixed(2)})`;
          ctx.lineWidth = 1;
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(p.x - 10, p.y);
          ctx.lineTo(p.x - 6, p.y);
          ctx.moveTo(p.x + 6, p.y);
          ctx.lineTo(p.x + 10, p.y);
          ctx.moveTo(p.x, p.y - 10);
          ctx.lineTo(p.x, p.y - 6);
          ctx.moveTo(p.x, p.y + 6);
          ctx.lineTo(p.x, p.y + 10);
          ctx.strokeStyle = 'rgba(186, 230, 253, 0.72)';
          ctx.stroke();
        }
      }
      const hubPalette = ['#38bdf8', '#a78bfa', '#10b981', '#f59e0b', '#fb7185', '#22d3ee', '#60a5fa'];
      ctx.beginPath();
      ctx.arc(p.x, p.y, isAct ? 4.4 : 3.2, 0, Math.PI * 2);
      ctx.fillStyle = isAct ? '#38bdf8' : hubPalette[hIdx % hubPalette.length];
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.1;
      ctx.stroke();

      if (isAct || isHov || p.z > 0.72) {
        labelQueue.push({ hub, p, isAct, isHov, prio: isAct ? 3 : isHov ? 2 : 1 });
      }
    });

    labelQueue.sort((a, b) => b.prio - a.prio);
    const placedBoxes = [];
    ctx.font = '600 10.5px "JetBrains Mono", monospace';
    labelQueue.forEach(({ hub, p, isAct, isHov }) => {
      const text = `${hub.label} · ${hub.symbol}`;
      const tw = ctx.measureText(text).width;
      const boxW = tw + 12;
      const boxH = 16;
      const preferLeft = p.x + 8 + boxW > w - 8;
      const rawLx = preferLeft ? (p.x - tw - 8) : (p.x + 8);
      const lx = Math.max(8, Math.min(w - tw - 10, rawLx));

      const yOffsets = [3, -12, 16];
      let chosenLy = Math.max(14, Math.min(h - 8, p.y + 3));
      let hasSpot = false;
      for (const dy of yOffsets) {
        const candY = Math.max(14, Math.min(h - 8, p.y + dy));
        const bx = lx - 4;
        const by = candY - 11;
        const hits = placedBoxes.some(b =>
          bx < b.x + b.w + 4 && bx + boxW + 4 > b.x &&
          by < b.y + b.h + 2 && by + boxH + 2 > b.y
        );
        if (!hits) {
          chosenLy = candY;
          hasSpot = true;
          break;
        }
      }
      if (!hasSpot && !isAct && !isHov) return;
      placedBoxes.push({ x: lx - 4, y: chosenLy - 11, w: boxW, h: boxH });

      if (isAct || isHov) {
        const px = lx - 5;
        const py = chosenLy - 11;
        const pw = boxW;
        const ph = 15;
        ctx.beginPath();
        if (typeof ctx.roundRect === 'function') {
          ctx.roundRect(px, py, pw, ph, 4);
        } else {
          ctx.rect(px, py, pw, ph);
        }
        ctx.fillStyle = isAct ? 'rgba(9, 13, 24, 0.86)' : 'rgba(9, 13, 24, 0.72)';
        ctx.fill();
        ctx.strokeStyle = isAct ? 'rgba(56, 189, 248, 0.55)' : 'rgba(167, 139, 250, 0.42)';
        ctx.lineWidth = 0.9;
        ctx.stroke();
      }
      ctx.fillStyle = isAct ? '#ffffff' : 'rgba(226, 232, 240, 0.92)';
      ctx.fillText(text, lx, chosenLy);
    });

    ctx.restore();
  }
};

// =========================================================================
// 6. ANA SAYFA (#home) GERÇEK LİGHTWEİGHT CHARTS VİTRİNİ & CANLI NABIZ
// =========================================================================
const HomeChartShowcase = {
  heroChart: null,
  heroSeries: null,
  heroBars: [],
  scCharts: [],
  scContainers: [],
  spxChart: null,
  spxSeries: null,
  spxBars: [],
  resizeBound: false,

  ensureResizeBound() {
    if (this.resizeBound || typeof window === 'undefined') return;
    this.resizeBound = true;
    window.addEventListener('resize', () => {
      if (AppState.route !== 'home') return;
      const heroEl = document.getElementById('hero-btc-spark');
      if (this.heroChart && heroEl && heroEl.clientWidth > 0) {
        try { this.heroChart.resize(heroEl.clientWidth, heroEl.clientHeight || 112); } catch {}
      }
      const spxEl = document.getElementById('tv-spx-lw-chart');
      if (this.spxChart && spxEl && spxEl.clientWidth > 0) {
        try { this.spxChart.resize(spxEl.clientWidth, spxEl.clientHeight || 210); } catch {}
      }
      this.scContainers.forEach(({ chart, el }) => {
        if (chart && el && el.isConnected && el.clientWidth > 0) {
          try { chart.resize(el.clientWidth, el.clientHeight || 166); } catch {}
        }
      });
    });
  },

  getPalette() {
    const isDark = AppState.theme === 'dark';
    return {
      bg: 'transparent',
      text: isDark ? '#9aa3b2' : '#475569',
      grid: isDark ? 'rgba(42, 46, 57, 0.42)' : 'rgba(203, 213, 225, 0.55)',
      border: isDark ? '#2a2e39' : '#e0e3eb',
      up: '#089981',
      down: '#f23645'
    };
  },

  destroyHero() {
    if (this.heroChart) {
      try { this.heroChart.remove(); } catch {}
      this.heroChart = null;
      this.heroSeries = null;
    }
  },

  destroyShowcase() {
    this.scCharts.forEach(c => {
      try { c.remove(); } catch {}
    });
    this.scCharts = [];
    this.scContainers = [];
  },

  destroySpx() {
    if (this.spxChart) {
      try { this.spxChart.remove(); } catch {}
      this.spxChart = null;
      this.spxSeries = null;
    }
  },

  destroyAll() {
    this.destroyHero();
    this.destroyShowcase();
    this.destroySpx();
  },

  applyTheme() {
    const p = this.getPalette();
    const opts = {
      layout: { background: { color: p.bg }, textColor: p.text },
      grid: { vertLines: { color: p.grid }, horzLines: { color: p.grid } },
      rightPriceScale: { borderColor: p.border },
      timeScale: { borderColor: p.border }
    };
    if (this.heroChart) this.heroChart.applyOptions(opts);
    if (this.spxChart) this.spxChart.applyOptions(opts);
    // Vitrin her zaman koyu TradingView cam çerçevesindedir
  },

  mountOrUpdateHeroBtc(btc, forceRebuild = false) {
    const el = document.getElementById('hero-btc-spark');
    if (!el || !btc) return;
    const heroTf = (AppState.prefs && AppState.prefs.heroTf) || '15m';
    document.querySelectorAll('#hero-btc-tf-tabs [data-hero-tf]').forEach(btn => {
      btn.classList.toggle('active', btn.getAttribute('data-hero-tf') === heroTf);
    });
    if (typeof window.LightweightCharts === 'undefined') {
      el.innerHTML = buildSparklineSVG(btc.price, btc.changePct, 360, 112, true);
      return;
    }

    if (!forceRebuild && this.heroChart && this.heroSeries && this.heroBars.length) {
      const last = { ...this.heroBars[this.heroBars.length - 1] };
      last.close = btc.price;
      last.high = Math.max(last.high, btc.price);
      last.low = Math.min(last.low, btc.price);
      this.heroBars[this.heroBars.length - 1] = last;
      try {
        this.heroSeries.update(last);
        return;
      } catch {}
    }

    this.destroyHero();
    el.innerHTML = '';
    const p = this.getPalette();
    const w = el.clientWidth || 340;
    const h = el.clientHeight || 112;
    const chart = LightweightCharts.createChart(el, {
      width: w,
      height: h,
      layout: { background: { color: 'transparent' }, textColor: p.text, fontFamily: "'JetBrains Mono', monospace", fontSize: 10 },
      grid: { vertLines: { visible: false }, horzLines: { color: p.grid } },
      rightPriceScale: { visible: true, borderVisible: false, scaleMargins: { top: 0.14, bottom: 0.14 } },
      timeScale: { visible: false, borderVisible: false, rightOffset: 4, barSpacing: 6 },
      crosshair: { mode: LightweightCharts.CrosshairMode.Magnet },
      handleScroll: false,
      handleScale: false
    });
    const series = chart.addCandlestickSeries({
      upColor: p.up,
      downColor: p.down,
      borderUpColor: p.up,
      borderDownColor: p.down,
      wickUpColor: p.up,
      wickDownColor: p.down
    });
    const bars = DataLayer.generateSampleBars(btc, heroTf, 44);
    series.setData(bars);
    chart.timeScale().fitContent();
    this.heroChart = chart;
    this.heroSeries = series;
    this.heroBars = bars;
    this.ensureResizeBound();

    DataLayer.fetchLivePreviewBars(btc.symbol, heroTf, 56).then(liveBars => {
      if (!liveBars || !liveBars.length || this.heroChart !== chart || this.heroSeries !== series) return;
      this.heroBars = liveBars;
      try {
        series.setData(liveBars);
        chart.timeScale().fitContent();
      } catch {}
    });
  },

  mountShowcaseCharts(assets) {
    this.destroyShowcase();
    if (typeof window.LightweightCharts === 'undefined') return;
    const { aapl, nflx, btc, ko } = assets;

    const baseOpts = (el) => ({
      width: el.clientWidth || 280,
      height: el.clientHeight || 166,
      layout: { background: { color: '#131722' }, textColor: '#94a3b8', fontFamily: "'JetBrains Mono', monospace", fontSize: 10 },
      grid: { vertLines: { color: 'rgba(148, 163, 184, 0.08)' }, horzLines: { color: 'rgba(148, 163, 184, 0.08)' } },
      rightPriceScale: { borderColor: 'rgba(148, 163, 184, 0.18)', scaleMargins: { top: 0.12, bottom: 0.12 } },
      timeScale: { borderColor: 'rgba(148, 163, 184, 0.18)', timeVisible: true, secondsVisible: false, rightOffset: 4, barSpacing: 5 },
      handleScroll: false,
      handleScale: false
    });

    // Pane 0: AAPL + VPVR POC/VAH/VAL
    const p0 = document.getElementById('sc-lw-pane-0');
    if (p0 && aapl) {
      const c0 = LightweightCharts.createChart(p0, baseOpts(p0));
      const s0 = c0.addCandlestickSeries({ upColor: '#089981', downColor: '#f23645', borderUpColor: '#089981', borderDownColor: '#f23645', wickUpColor: '#089981', wickDownColor: '#f23645' });
      const bars0 = DataLayer.generateSampleBars(aapl, '30m', 48);
      s0.setData(bars0);
      const vp = calcVolumeProfile(bars0, 16);
      if (vp) {
        s0.createPriceLine({ price: vp.pocPrice, color: '#f23645', lineWidth: 1.8, lineStyle: 0, axisLabelVisible: true, title: 'POC' });
        s0.createPriceLine({ price: vp.vahPrice, color: '#38bdf8', lineWidth: 1, lineStyle: 2, axisLabelVisible: false, title: 'VAH' });
        s0.createPriceLine({ price: vp.valPrice, color: '#a78bfa', lineWidth: 1, lineStyle: 2, axisLabelVisible: false, title: 'VAL' });
      }
      c0.timeScale().fitContent();
      this.scCharts.push(c0);
      this.scContainers.push({ chart: c0, el: p0 });
    }

    // Pane 1: NFLX + Bollinger Bands
    const p1 = document.getElementById('sc-lw-pane-1');
    if (p1 && nflx) {
      const c1 = LightweightCharts.createChart(p1, baseOpts(p1));
      const s1 = c1.addCandlestickSeries({ upColor: '#089981', downColor: '#f23645', borderUpColor: '#089981', borderDownColor: '#f23645', wickUpColor: '#089981', wickDownColor: '#f23645' });
      const bars1 = DataLayer.generateSampleBars(nflx, '1h', 60);
      s1.setData(bars1);
      const bb = calcBollinger(bars1, 20, 2);
      const bbU = c1.addLineSeries({ color: '#06b6d4', lineWidth: 1.4, priceLineVisible: false, lastValueVisible: false });
      const bbM = c1.addLineSeries({ color: '#a78bfa', lineWidth: 1.5, lineStyle: 2, priceLineVisible: false, lastValueVisible: false });
      const bbL = c1.addLineSeries({ color: '#38bdf8', lineWidth: 1.4, priceLineVisible: false, lastValueVisible: false });
      bbU.setData(bb.upper);
      bbM.setData(bb.mid);
      bbL.setData(bb.lower);
      c1.timeScale().fitContent();
      this.scCharts.push(c1);
      this.scContainers.push({ chart: c1, el: p1 });
    }

    // Pane 2: BTCUSDT + Supertrend (canlı Binance klines desteğiyle)
    const p2 = document.getElementById('sc-lw-pane-2');
    if (p2 && btc) {
      const c2 = LightweightCharts.createChart(p2, baseOpts(p2));
      const s2 = c2.addCandlestickSeries({ upColor: '#089981', downColor: '#f23645', borderUpColor: '#089981', borderDownColor: '#f23645', wickUpColor: '#089981', wickDownColor: '#f23645' });
      const bars2 = DataLayer.generateSampleBars(btc, '15m', 55);
      s2.setData(bars2);
      const st = calcSupertrend(bars2, 10, 3);
      const stLine = c2.addLineSeries({ lineWidth: 2, priceLineVisible: false, lastValueVisible: false });
      stLine.setData(st);
      c2.timeScale().fitContent();
      this.scCharts.push(c2);
      this.scContainers.push({ chart: c2, el: p2 });

      DataLayer.fetchLivePreviewBars(btc.symbol, '15m', 60).then(liveBars => {
        if (!liveBars || !liveBars.length || !this.scCharts.includes(c2)) return;
        try {
          s2.setData(liveBars);
          stLine.setData(calcSupertrend(liveBars, 10, 3));
          c2.timeScale().fitContent();
        } catch {}
      });
    }

    // Pane 3: KO Alan Grafiği
    const p3 = document.getElementById('sc-lw-pane-3');
    if (p3 && ko) {
      const c3 = LightweightCharts.createChart(p3, baseOpts(p3));
      const s3 = c3.addAreaSeries({
        lineColor: '#a78bfa',
        topColor: 'rgba(139, 92, 246, 0.36)',
        bottomColor: 'rgba(56, 189, 248, 0.03)',
        lineWidth: 2.2
      });
      const bars3 = DataLayer.generateSampleBars(ko, '1d', 50);
      s3.setData(bars3.map(b => ({ time: b.time, value: b.close })));
      c3.timeScale().fitContent();
      this.scCharts.push(c3);
      this.scContainers.push({ chart: c3, el: p3 });
    }
    this.ensureResizeBound();
  },

  mountSpxChart(spx) {
    const el = document.getElementById('tv-spx-lw-chart');
    if (!el || !spx) return;
    if (typeof window.LightweightCharts === 'undefined') {
      el.innerHTML = buildSparklineSVG(spx.price, spx.changePct, 520, 200, true);
      return;
    }
    this.destroySpx();
    el.innerHTML = '';
    const p = this.getPalette();
    const isUp = spx.changePct >= 0;
    const col = isUp ? '#10b981' : '#f43f5e';
    const chart = LightweightCharts.createChart(el, {
      width: el.clientWidth || 500,
      height: el.clientHeight || 210,
      layout: { background: { color: 'transparent' }, textColor: p.text, fontFamily: "'JetBrains Mono', monospace", fontSize: 10 },
      grid: { vertLines: { color: p.grid }, horzLines: { color: p.grid } },
      rightPriceScale: { borderColor: p.border, scaleMargins: { top: 0.14, bottom: 0.12 } },
      timeScale: { borderColor: p.border, timeVisible: true, secondsVisible: false },
      crosshair: { mode: LightweightCharts.CrosshairMode.Normal },
      handleScroll: false,
      handleScale: false
    });
    const series = chart.addAreaSeries({
      lineColor: col,
      topColor: isUp ? 'rgba(16, 185, 129, 0.34)' : 'rgba(244, 63, 94, 0.34)',
      bottomColor: isUp ? 'rgba(56, 189, 248, 0.03)' : 'rgba(245, 158, 11, 0.03)',
      lineWidth: 2.4
    });
    const bars = DataLayer.generateSampleBars(spx, '15m', 64);
    series.setData(bars.map(b => ({ time: b.time, value: b.close })));
    chart.timeScale().fitContent();
    this.spxChart = chart;
    this.spxSeries = series;
    this.spxBars = bars;
    this.ensureResizeBound();
  }
};

let homeLiveTimer = null;
let homeSessionTickTimer = null;

function updateHomeShowcasePricesInPlace() {
  document.querySelectorAll('#sc-showcase-frame .sc-pane[data-sc-sym]').forEach(pane => {
    const sym = pane.getAttribute('data-sc-sym');
    const a = DataLayer.findAsset(sym);
    const unitEl = pane.querySelector('.sc-pane-unit');
    if (a && unitEl) {
      unitEl.textContent = `${formatPrice(a.price, a.decimals)} USD`;
    }
  });
  const fxrEl = document.getElementById('sc-fxr-price');
  if (fxrEl) {
    const eurusd = DataLayer.findAsset('EURUSD');
    if (eurusd) fxrEl.textContent = formatPrice(eurusd.price, 4);
  }
  const domGrid = document.getElementById('tv-market-summary-grid');
  if (domGrid) {
    const btc = DataLayer.findAsset('BTCUSDT');
    const eth = DataLayer.findAsset('ETHUSDT');
    if (btc && eth) {
      const totalMcapT = 1.98 + ((btc.price - 60000) / 60000) * 0.45;
      const mcapEl = document.getElementById('tv-total-mcap-val');
      if (mcapEl) mcapEl.innerHTML = `${totalMcapT.toFixed(2)} T <span class="muted-tag">USD</span>`;
    }
  }
}

function startHomeLiveLoop() {
  stopHomeLiveLoop();
  homeSessionTickTimer = setInterval(() => {
    if (AppState.route !== 'home') return;
    const statuses = computeGlobalSessionsStatus(Date.now());
    statuses.forEach(s => {
      const el = document.querySelector(`[data-sess-cd="${s.id}"]`);
      if (el) el.textContent = s.countdownText;
      const stEl = document.querySelector(`[data-sess-st="${s.id}"]`);
      if (stEl) {
        stEl.textContent = s.statusLabel;
        stEl.className = `tv-session-state ${s.cls}`;
      }
      const progEl = document.querySelector(`[data-sess-prog="${s.id}"]`);
      if (progEl && s.progressPct !== undefined) {
        progEl.style.width = `${s.progressPct}%`;
      }
    });
  }, 1000);

  homeLiveTimer = setInterval(async () => {
    if (AppState.route !== 'home') return;
    const ok = await DataLayer.fetchBinanceTickers();
    if (!ok) {
      DataLayer.CRYPTO_SYMBOLS.forEach(c => {
        const jit = (Math.random() - 0.5) * c.basePrice * 0.0012;
        c.basePrice = Number((c.basePrice + jit).toFixed(c.decimals));
      });
    }
    updateHomeHeroAndTapeInPlace();
    updateHomeShowcasePricesInPlace();
    renderHomeWatchlistStrip();
    renderHomePulseBar();
    renderHomeSummary();
    renderHomeMovers();
    renderHomeHeatmap();
  }, 8000);
}

function stopHomeLiveLoop() {
  if (homeLiveTimer) {
    clearInterval(homeLiveTimer);
    homeLiveTimer = null;
  }
  if (homeSessionTickTimer) {
    clearInterval(homeSessionTickTimer);
    homeSessionTickTimer = null;
  }
}

function updateHomeHeroAndTapeInPlace(forceRebuild = false) {
  if (typeof HeroWorldGlobe !== 'undefined' && HeroWorldGlobe.renderDetail) {
    HeroWorldGlobe.renderDetail();
  }
  const activeHub = (typeof HeroWorldGlobe !== 'undefined' && HeroWorldGlobe.getActiveHub)
    ? HeroWorldGlobe.getActiveHub()
    : { symbol: 'BTCUSDT', sub: 'Binance Spot · Gerçek Zamanlı' };
  const asset = DataLayer.findAsset(activeHub.symbol) || DataLayer.findAsset('BTCUSDT');
  const pairEl = document.getElementById('hero-card-pair');
  const subEl = document.getElementById('hero-card-sub');
  if (pairEl) pairEl.textContent = asset.symbol === 'BTCUSDT' ? 'BTC / USDT' : `${asset.symbol} · ${asset.name}`;
  if (subEl) subEl.textContent = activeHub.sub || `${asset.exchange} · Örnek Veri`;
  const dec = asset.decimals ?? 2;
  const prefix = asset.category === 'crypto' || asset.symbol === 'SPX' ? '$' : '';
  const pxEl = document.getElementById('hero-btc-price');
  const newPxTxt = prefix + formatPrice(asset.price, dec);
  if (pxEl) {
    if (pxEl.textContent !== '--' && pxEl.textContent !== newPxTxt) {
      pxEl.classList.remove('hero-price-flash');
      void pxEl.offsetWidth;
      pxEl.classList.add('hero-price-flash');
    }
    pxEl.textContent = newPxTxt;
  }
  const chgEl = document.getElementById('hero-btc-chg');
  chgEl.textContent = formatPct(asset.changePct) + ' (24s)';
  chgEl.className = 'mono ' + (asset.changePct >= 0 ? 'positive' : 'negative');
  document.getElementById('hero-btc-high').textContent = prefix + formatPrice(asset.high, dec);
  document.getElementById('hero-btc-low').textContent = prefix + formatPrice(asset.low, dec);
  document.getElementById('hero-btc-vol').textContent = formatCompact(asset.volume);
  const lo = asset.low || asset.price * 0.985;
  const hi = asset.high || asset.price * 1.015;
  const posPct = Math.max(4, Math.min(96, ((asset.price - lo) / Math.max(1e-9, hi - lo)) * 100));
  const rFill = document.getElementById('hero-range-fill');
  const rThumb = document.getElementById('hero-range-thumb');
  if (rFill) rFill.style.width = `${posPct.toFixed(0)}%`;
  if (rThumb) rThumb.style.left = `${posPct.toFixed(0)}%`;
  HomeChartShowcase.mountOrUpdateHeroBtc(asset, forceRebuild);

  const badge = document.getElementById('hero-live-badge');
  if (asset.isLive && DataLayer.binanceReachable) {
    badge.className = 'live-indicator';
    badge.innerHTML = '<span class="live-dot"></span><span>Binance Canlı</span>';
  } else {
    badge.className = 'live-indicator offline';
    badge.innerHTML = '<span class="live-dot"></span><span>örnek veri</span>';
  }

  document.querySelectorAll('#home-ticker-track [data-tape-sym]').forEach(el => {
    const a = DataLayer.findAsset(el.getAttribute('data-tape-sym'));
    if (!a) return;
    const spans = el.querySelectorAll('span');
    if (spans[1]) spans[1].textContent = formatPrice(a.price, a.decimals);
    if (spans[2]) {
      spans[2].textContent = formatPct(a.changePct);
      spans[2].className = 'mono ' + (a.changePct >= 0 ? 'positive' : 'negative');
    }
  });

  if (forceRebuild || !updateHomeHeroAndTapeInPlace._lastKpi || (Date.now() - updateHomeHeroAndTapeInPlace._lastKpi) > 2500) {
    updateHomeHeroAndTapeInPlace._lastKpi = Date.now();
    renderKpiSparkStrip();
  }
}

function renderKpiSparkStrip() {
  const wrap = document.getElementById('home-kpi-spark-strip');
  if (!wrap) return;
  const all = DataLayer.getAllAssets();
  if (!all.length) return;

  const breadth = computeMarketBreadthStats(all);
  const upCount = breadth.advancers ?? all.filter(a => Number(a.changePct || 0) > 0).length;
  const breadthPct = all.length ? Math.round((upCount / all.length) * 100) : 50;
  const breadthDelta = breadthPct - 50;

  const avgChg = all.reduce((sum, a) => sum + Number(a.changePct || 0), 0) / all.length;

  const volatilities = all.map(a => {
    const hi = Number(a.high24h || a.high || 0);
    const lo = Number(a.low24h || a.low || 0);
    const px = Number(a.price || 0);
    if (hi > lo && px > 0) return ((hi - lo) / px) * 100;
    return Math.abs(Number(a.changePct || 0)) * 1.4;
  });
  const avgVolPct = volatilities.reduce((s, v) => s + v, 0) / Math.max(1, volatilities.length);

  const sortedByChg = [...all].sort((a, b) => Number(b.changePct || 0) - Number(a.changePct || 0));
  const leader = sortedByChg[0];
  const leaderChg = Number(leader?.changePct || 0);

  const cryptoAssets = all.filter(a => a.category === 'crypto' || a.market === 'crypto' || /USDT$/i.test(a.symbol || ''));
  const totalCryptoVol = cryptoAssets.reduce((sum, a) => sum + Number(a.volume24h || a.quoteVolume || a.volume || 0), 0);
  const cryptoAvgChg = cryptoAssets.length
    ? cryptoAssets.reduce((s, a) => s + Number(a.changePct || 0), 0) / cryptoAssets.length
    : avgChg;

  const items = [
    {
      label: 'Piyasa Genişliği',
      value: `%${breadthPct}`,
      sub: `${upCount}/${all.length} ↑`,
      tone: breadthPct >= 50 ? 'positive' : 'negative',
      sparkBase: breadthPct + 40,
      sparkPct: breadthDelta === 0 ? 0.4 : breadthDelta * 0.18
    },
    {
      label: 'Ort. 24s Değişim',
      value: formatPct(avgChg),
      sub: `${all.length} varlık`,
      tone: avgChg >= 0 ? 'positive' : 'negative',
      sparkBase: 100 + avgChg,
      sparkPct: avgChg || 0.2
    },
    {
      label: 'Ort. Volatilite',
      value: `%${avgVolPct.toFixed(2)}`,
      sub: avgVolPct >= 4 ? 'Yüksek' : avgVolPct >= 1.8 ? 'Orta' : 'Sakin',
      tone: avgVolPct >= 4 ? 'negative' : 'positive',
      sparkBase: Math.max(10, avgVolPct * 20),
      sparkPct: avgVolPct >= 4 ? -avgVolPct * 0.4 : avgVolPct * 0.5
    },
    {
      label: 'En Güçlü Varlık',
      value: leader ? escapeHtml(leader.symbol) : '--',
      sub: leader ? formatPct(leaderChg) : '',
      tone: leaderChg >= 0 ? 'positive' : 'negative',
      sparkBase: Number(leader?.price || 100),
      sparkPct: leaderChg || 0.5,
      openSym: leader?.symbol || ''
    },
    {
      label: 'Aktif Kripto Hacmi',
      value: totalCryptoVol > 0 ? `$${formatCompact(totalCryptoVol)}` : '--',
      sub: `${cryptoAssets.length} çift`,
      tone: cryptoAvgChg >= 0 ? 'positive' : 'negative',
      sparkBase: 150,
      sparkPct: cryptoAvgChg || 0.4
    }
  ];

  wrap.innerHTML = items.map(it => {
    const tag = it.openSym ? 'button' : 'div';
    const extra = it.openSym
      ? `type="button" class="kpi-spark-item kpi-spark-clickable" data-kpi-sym="${escapeHtml(it.openSym)}" title="${escapeHtml(it.openSym)} grafiğini aç"`
      : 'class="kpi-spark-item"';
    return `
      <${tag} ${extra}>
        <div class="kpi-spark-meta">
          <span class="kpi-spark-label">${it.label}</span>
          <div class="kpi-spark-vals">
            <strong class="kpi-spark-num mono ${it.tone}">${it.value}</strong>
            <span class="kpi-spark-sub mono">${it.sub}</span>
          </div>
        </div>
        <div class="kpi-spark-svg" aria-hidden="true">${buildSparklineSVG(it.sparkBase, it.sparkPct, 74, 28, false)}</div>
      </${tag}>
    `;
  }).join('');

  wrap.querySelectorAll('[data-kpi-sym]').forEach(btn => {
    btn.addEventListener('click', () => AppActions.openSymbolInChart?.(btn.getAttribute('data-kpi-sym')));
  });
}

function renderHomeSessionsBar() {
  const box = document.getElementById('home-sessions-bar');
  if (!box) return;
  const now = Date.now();
  const utcHr = new Date(now).getUTCHours();
  const overlapLabel = (utcHr >= 7 && utcHr < 11)
    ? 'Londra Killzone · Yüksek FX Hacmi'
    : (utcHr >= 12 && utcHr < 16)
      ? 'Londra × NY Kesişimi · Pik Likidite'
      : (utcHr >= 0 && utcHr < 7)
        ? 'Asya Aralığı · Likidite Birikimi'
        : 'NY Kapanış & 7/24 Kripto Akışı';
  const sessions = computeGlobalSessionsStatus(now).map(s => {
    let prog = 100;
    if (s.id === 'asia') prog = s.isOpen ? Math.round(((utcHr * 60 + new Date(now).getUTCMinutes()) / (7 * 60)) * 100) : 0;
    else if (s.id === 'london_kz') prog = s.isOpen ? Math.round((((utcHr - 7) * 60 + new Date(now).getUTCMinutes()) / (4 * 60)) * 100) : 0;
    else if (s.id === 'ny_kz') prog = s.isOpen ? Math.round((((utcHr - 12) * 60 + new Date(now).getUTCMinutes()) / (4 * 60)) * 100) : 0;
    return { ...s, progressPct: Math.max(4, Math.min(100, prog)) };
  });
  box.innerHTML = `
    <div class="section-header" style="margin-bottom:12px;">
      <div class="section-title-wrap">
        <h2 class="section-title">Küresel Seanslar &amp; Killzones</h2>
        <span class="tv-overlap-pill">⚡ ${overlapLabel}</span>
        <span class="muted-tag">Tıkla ve Killzone grafikte aç</span>
      </div>
    </div>
    <div class="tv-sessions-grid">
      ${sessions.map(s => `
        <button type="button" class="tv-session-card" data-session-sym="${s.symbol}">
          <div class="tv-session-head">
            <span>${escapeHtml(s.title)}</span>
            <span class="tv-session-state ${s.cls}" data-sess-st="${s.id}">${s.statusLabel}</span>
          </div>
          <div class="tv-session-sub">${escapeHtml(s.city)} · <span class="mono">${s.utcWindow}</span></div>
          <div class="tv-session-sub mono" data-sess-cd="${s.id}">${s.countdownText}</div>
          <div class="tv-session-prog"><div class="tv-session-prog-fill" data-sess-prog="${s.id}" style="width:${s.isOpen ? s.progressPct : 0}%;"></div></div>
        </button>
      `).join('')}
    </div>
  `;
  box.querySelectorAll('[data-session-sym]').forEach(btn => {
    btn.addEventListener('click', () => {
      AppState.term.indicators.add('killzones');
      AppActions.openSymbolInChart?.(btn.getAttribute('data-session-sym'));
    });
  });
}

function renderSuperchartsShowcase() {
  const frame = document.getElementById('sc-showcase-frame');
  if (!frame) return;
  const mode = AppState.homeShowcaseMode || 'supercharts';
  document.querySelectorAll('#sc-mode-tabs [data-sc-mode]').forEach(t => {
    const act = t.getAttribute('data-sc-mode') === mode;
    t.classList.toggle('active', act);
    t.setAttribute('aria-selected', act ? 'true' : 'false');
  });

  const btc = DataLayer.findAsset('BTCUSDT');
  const aapl = DataLayer.findAsset('AAPL');
  const nflx = DataLayer.findAsset('NFLX');
  const ko = DataLayer.findAsset('KO');
  const eurusd = DataLayer.findAsset('EURUSD');

  if (mode === 'fxreplay') {
    HomeChartShowcase.destroyShowcase();
    frame.innerHTML = `
      <div class="sc-frame-bar">
        <div class="sc-bar-group">
          <span class="sc-bar-chip mono" style="color:#fff;">FX Replay Stüdyosu · EUR/USD</span>
          <span class="sc-bar-chip">15dk</span>
          <span class="sc-bar-chip">Killzones (Asya · Londra · NY)</span>
          <span class="sc-bar-chip">Ekonomik Haber Senkronu</span>
        </div>
        <div class="sc-bar-group">
          <span class="sc-bar-save">Bar-by-Bar · Seansa Git</span>
        </div>
      </div>
      <div class="fxr-studio-grid">
        <div class="fxr-studio-main">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;">
            <div>
              <div style="font-weight:700;font-size:14px;color:#f8fafc;">EUR/USD · Londra &amp; New York Killzone Replay Akışı</div>
              <div style="font-size:12px;color:#94a3b8;">Asya Aralığı (00–07 UTC), Londra Açılış Likidite Avı ve NY Yüksek Etki Haber Anları</div>
            </div>
            <span id="sc-fxr-price" class="mono" style="font-size:13px;font-weight:700;color:#38bdf8;">${formatPrice(eurusd.price, 4)}</span>
          </div>
          <div id="sc-fxr-lw-chart" style="position:relative;height:245px;width:100%;background:#090d14;border:1px solid rgba(148,163,184,0.14);border-radius:8px;overflow:hidden;">
            <svg viewBox="0 0 560 245" preserveAspectRatio="none" style="position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:2;" aria-hidden="true">
              <rect x="30" y="0" width="135" height="245" fill="rgba(56,189,248,0.08)" />
              <text x="38" y="18" fill="#38bdf8" font-size="10" font-family="JetBrains Mono" font-weight="700">ASYA ARALIĞI</text>
              <rect x="180" y="0" width="115" height="245" fill="rgba(245,158,11,0.09)" />
              <text x="188" y="18" fill="#fbbf24" font-size="10" font-family="JetBrains Mono" font-weight="700">LONDRA KZ</text>
              <rect x="330" y="0" width="140" height="245" fill="rgba(8,153,129,0.09)" />
              <text x="338" y="18" fill="#34d399" font-size="10" font-family="JetBrains Mono" font-weight="700">NEW YORK KZ</text>
            </svg>
          </div>
        </div>
        <div class="fxr-studio-side">
          <div class="fxr-feature-list">
            <div class="fxr-feature-item">
              <div style="font-weight:700;font-size:13px;color:#f8fafc;">1. Seansa / Habere Tek Tıkla Git</div>
              <div style="font-size:12px;color:#94a3b8;margin-top:3px;">Asya açılışına, Londra/NY Killzone saatine veya sonraki yüksek etkili habere doğrudan atlayın.</div>
            </div>
            <div class="fxr-feature-item">
              <div style="font-weight:700;font-size:13px;color:#f8fafc;">2. Çift Yönlü Mum Kontrolü</div>
              <div style="font-size:12px;color:#94a3b8;margin-top:3px;">Kesme noktası seçimi, 1 mum ileri/geri adım, 0.5x–10x hız ve sinyal atlama motoru.</div>
            </div>
            <div class="fxr-feature-item">
              <div style="font-weight:700;font-size:13px;color:#f8fafc;">3. Otomatik Seans &amp; Haber İşaretçileri</div>
              <div style="font-size:12px;color:#94a3b8;margin-top:3px;">Asya High/Low seviyelerini ve ekonomik takvim anlarını doğrudan mumlar üzerinde görün.</div>
            </div>
          </div>
          <button type="button" id="sc-fxr-launch-btn" class="btn btn-tv-pill hero-btn-lg" style="width:100%;">Bar Replay Başlat</button>
        </div>
      </div>
    `;
    requestAnimationFrame(() => {
      const el = document.getElementById('sc-fxr-lw-chart');
      if (el && typeof window.LightweightCharts !== 'undefined') {
        const c = LightweightCharts.createChart(el, {
          width: el.clientWidth || 560,
          height: el.clientHeight || 245,
          layout: { background: { color: 'transparent' }, textColor: '#94a3b8', fontFamily: "'JetBrains Mono', monospace", fontSize: 10 },
          grid: { vertLines: { color: 'rgba(42,46,57,0.4)' }, horzLines: { color: 'rgba(42,46,57,0.4)' } },
          rightPriceScale: { borderColor: '#2a2e39', scaleMargins: { top: 0.22, bottom: 0.12 } },
          timeScale: { borderColor: '#2a2e39', timeVisible: true, rightOffset: 4, barSpacing: 6 },
          handleScroll: false,
          handleScale: false
        });
        const s = c.addCandlestickSeries({ upColor: '#089981', downColor: '#f23645', borderUpColor: '#089981', borderDownColor: '#f23645', wickUpColor: '#089981', wickDownColor: '#f23645' });
        s.setData(DataLayer.generateSampleBars(eurusd, '15m', 60));
        c.timeScale().fitContent();
        HomeChartShowcase.scCharts.push(c);
        HomeChartShowcase.scContainers.push({ chart: c, el });
        HomeChartShowcase.ensureResizeBound();
      }
    });
    document.getElementById('sc-fxr-launch-btn')?.addEventListener('click', () => {
      AppState.term.indicators.add('killzones');
      AppActions.openSymbolInChart?.('EURUSD');
      setTimeout(() => {
        if (!AppState.term.replay.active) AppActions.ChartTerminal.rewind60();
      }, 220);
    });
    return;
  }

  const vpvrBars = [18, 28, 42, 58, 86, 62, 46, 68, 48, 30, 20].map((w, i) => {
    const y = 14 + i * 11;
    const isPoc = i === 4;
    const fill = isPoc ? 'rgba(239,68,68,0.68)' : (i >= 2 && i <= 7 ? 'rgba(41,98,255,0.42)' : 'rgba(100,116,139,0.28)');
    return `<rect x="${260 - w}" y="${y}" width="${w}" height="8" rx="1.5" fill="${fill}" />`;
  }).join('');

  frame.innerHTML = `
    <div class="sc-frame-bar">
      <div class="sc-bar-group">
        <span class="sc-bar-chip mono" style="color:#fff;">AAPL · NFLX · BTC</span>
        <span class="sc-bar-chip">1sa</span>
        <span class="sc-bar-chip">Göstergeler (VPVR · BB · Supertrend)</span>
        <span class="sc-bar-chip">Alarm</span>
        <span class="sc-bar-chip">Replay</span>
      </div>
      <div class="sc-bar-group">
        <span class="sc-bar-save">Supercharts · Kaydet</span>
        <span class="sc-bar-chip" style="background:#2962ff;color:#fff;">Analiz</span>
      </div>
    </div>
    <div class="sc-body">
      <div class="sc-frame-tools" aria-hidden="true">
        <span>⌖</span><span>╱</span><span>☰</span><span>⫶</span><span>▯</span><span>T</span><span>⇄</span><span>🔍</span>
      </div>
      <div class="sc-2x2">
        <div class="sc-pane" data-sc-sym="AAPL" data-sc-ind="vpvr" title="AAPL grafiğini Volume Profile/POC ile aç">
          <div class="sc-pane-head">
            <span><span class="sc-pane-sym">Apple Inc.</span> · 30dk · NASDAQ · VPVR &amp; POC</span>
            <span class="sc-pane-unit">${formatPrice(aapl.price, 2)} USD</span>
          </div>
          <div class="sc-pane-lw" id="sc-lw-pane-0">
            <svg viewBox="0 0 280 150" preserveAspectRatio="none" style="position:absolute;inset:0;width:100%;height:100%;z-index:4;pointer-events:none;" aria-hidden="true">
              ${vpvrBars}
            </svg>
          </div>
        </div>
        <div class="sc-pane" data-sc-sym="NFLX" data-sc-ind="bb" title="NFLX grafiğini Bollinger Bantları ile aç">
          <div class="sc-pane-head">
            <span><span class="sc-pane-sym">Netflix Inc.</span> · 1sa · NASDAQ · BB(20, 2)</span>
            <span class="sc-pane-unit">${formatPrice(nflx.price, 2)} USD</span>
          </div>
          <div class="sc-pane-lw" id="sc-lw-pane-1"></div>
        </div>
        <div class="sc-pane" data-sc-sym="BTCUSDT" data-sc-ind="supertrend" title="BTCUSDT canlı grafiğini aç">
          <div class="sc-pane-head">
            <span><span class="sc-pane-sym">Bitcoin / U.S. Dollar</span> · 15dk · Supertrend</span>
            <span class="sc-pane-unit">${formatPrice(btc.price, 2)} USD</span>
          </div>
          <div class="sc-pane-lw" id="sc-lw-pane-2"></div>
        </div>
        <div class="sc-pane" data-sc-sym="KO" data-sc-ind="vwap" title="KO grafiğini aç">
          <div class="sc-pane-head">
            <span><span class="sc-pane-sym">Coca-Cola Company</span> · 1G · NYSE</span>
            <span class="sc-pane-unit">${formatPrice(ko.price, 2)} USD</span>
          </div>
          <div class="sc-pane-lw" id="sc-lw-pane-3"></div>
        </div>
        <button type="button" id="sc-explore-cta" class="sc-explore-btn">
          <span style="font-size:15px;font-weight:700;">Tüm özellikleri keşfet ›</span>
          <span style="font-size:11px;color:#94a3b8;display:block;">Her seviye analiz için profesyonel terminal</span>
        </button>
      </div>
    </div>
  `;

  requestAnimationFrame(() => HomeChartShowcase.mountShowcaseCharts({ aapl, nflx, btc, ko }));

  frame.querySelectorAll('.sc-pane[data-sc-sym]').forEach(pane => {
    pane.addEventListener('click', () => {
      const sym = pane.getAttribute('data-sc-sym');
      const ind = pane.getAttribute('data-sc-ind');
      if (ind) AppState.term.indicators.add(ind);
      AppActions.openSymbolInChart?.(sym);
    });
  });
  document.getElementById('sc-explore-cta')?.addEventListener('click', () => AppActions.navigateTo?.('chart'));
}

function renderHomeRegimeStrip() {
  const strip = document.getElementById('home-regime-strip');
  if (!strip) return;
  const stats = computeMarketBreadthStats(DataLayer.getAllAssets(), a => DataLayer.computeAssetMetrics(a));
  const catNames = {
    crypto: 'Kripto', stocks: 'Hisse', forex: 'Forex',
    indices: 'Endeks', commodities: 'Emtia', futures: 'Vadeli', bonds: 'Tahvil', etf: 'ETF'
  };
  const score = stats.fearGreedScore;
  const gaugeCol = score >= 60 ? '#089981' : score <= 40 ? '#f23645' : '#f59e0b';
  const arcAngle = (score / 100) * Math.PI;
  const gx = (80 - Math.cos(arcAngle) * 56).toFixed(1);
  const gy = (74 - Math.sin(arcAngle) * 56).toFixed(1);
  const topCats = stats.byCategory.slice(0, 5);
  const maxAbs = Math.max(1.5, ...topCats.map(c => Math.abs(c.avgChangePct)));

  strip.innerHTML = `
    <div class="v4-regime-card">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
        <span style="font-size:12px;font-weight:700;color:var(--text-secondary);">PİYASA DUYARLILIK REJİMİ</span>
        <span class="muted-tag mono">${stats.advancers}↑ / ${stats.decliners}↓</span>
      </div>
      <div style="display:flex;align-items:center;gap:14px;">
        <svg viewBox="0 0 160 86" width="128" height="68" aria-label="Piyasa Rejimi Göstergesi">
          <path d="M 24 74 A 56 56 0 0 1 136 74" fill="none" stroke="var(--bg-elevated)" stroke-width="10" stroke-linecap="round" />
          <path d="M 24 74 A 56 56 0 0 1 ${gx} ${gy}" fill="none" stroke="${gaugeCol}" stroke-width="10" stroke-linecap="round" />
          <circle cx="${gx}" cy="${gy}" r="4.5" fill="#ffffff" stroke="${gaugeCol}" stroke-width="2" />
          <text x="80" y="64" text-anchor="middle" fill="var(--text-primary)" font-size="20" font-weight="800" font-family="JetBrains Mono">${score}</text>
          <text x="80" y="79" text-anchor="middle" fill="var(--text-muted)" font-size="9" font-family="Inter">/ 100</text>
        </svg>
        <div style="display:flex;flex-direction:column;gap:4px;">
          <strong style="font-size:14px;color:${gaugeCol};">${stats.regimeLabel}</strong>
          <span class="muted-tag mono">Ort. RSI: ${stats.avgRsi} · Güçlü Boğa: ${stats.strongBull}</span>
          <span class="muted-tag mono">Yüksek RVOL: ${stats.hotRvolCount} enstrüman</span>
        </div>
      </div>
    </div>
    <div class="v4-regime-card">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
        <span style="font-size:12px;font-weight:700;color:var(--text-secondary);">VARLIK SINIFI ROTASYONU (24S ORT. PERFORMANS)</span>
        <span class="muted-tag">Tıklayıp tarayıcıda filtrele</span>
      </div>
      <div class="v4-cat-bars">
        ${topCats.map(c => {
          const w = Math.max(8, Math.min(100, (Math.abs(c.avgChangePct) / maxAbs) * 100));
          const up = c.avgChangePct >= 0;
          return `
            <button type="button" class="v4-cat-row" data-regime-cat="${c.cat}">
              <span style="font-weight:600;">${catNames[c.cat] || c.cat}</span>
              <span class="v4-cat-track"><span class="v4-cat-fill" style="display:block;width:${w.toFixed(0)}%;background:${up ? 'var(--up)' : 'var(--down)'};"></span></span>
              <span class="mono ${up ? 'positive' : 'negative'}" style="text-align:right;font-weight:700;">${up ? '+' : ''}${c.avgChangePct.toFixed(2)}%</span>
            </button>
          `;
        }).join('')}
      </div>
    </div>
  `;

  strip.querySelectorAll('[data-regime-cat]').forEach(btn => {
    btn.addEventListener('click', () => {
      AppState.marketsCat = btn.getAttribute('data-regime-cat') || 'all';
      AppActions.navigateTo?.('markets');
    });
  });
}

function renderTVMarketSummary() {
  renderHomeRegimeStrip();
  const box = document.getElementById('tv-market-summary-grid');
  if (!box) return;
  HomeChartShowcase.destroySpx();
  const spx = DataLayer.findAsset('SPX');
  const dxy = DataLayer.findAsset('DXY');
  const btc = DataLayer.findAsset('BTCUSDT');
  const eth = DataLayer.findAsset('ETHUSDT');

  const majorSyms = ['NDX', 'NI225', '000001', 'UKX', 'DAX', 'PX1'];
  const majors = majorSyms.map(s => DataLayer.findAsset(s)).filter(Boolean);
  const futures = DataLayer.SAMPLE_ASSETS.futures;
  const bonds = DataLayer.SAMPLE_ASSETS.bonds.filter(b => b.symbol !== 'US10Y');

  // Dinamik toplam kripto piyasa değeri & BTC hakimiyeti hesaplaması
  const totalMcapT = 1.98 + ((btc.price - 60000) / 60000) * 0.45;
  const btcDom = Math.max(48, Math.min(62, 54.4 + (btc.changePct - eth.changePct) * 0.35));
  const ethDom = Math.max(10, Math.min(20, 13.8 - (btc.changePct - eth.changePct) * 0.15));
  const othDom = Math.max(20, 100 - btcDom - ethDom);

  // ABD Getiri Eğrisi (Smooth Catmull-Rom)
  const yPts = DataLayer.YIELD_CURVE;
  const yMin = 3.9, yMax = 5.0;
  const yCoords = yPts.map((pt, i) => {
    const x = 22 + (i / (yPts.length - 1)) * 246;
    const y = 108 - ((pt.yield - yMin) / (yMax - yMin)) * 84;
    return { x, y, ...pt };
  });
  const yCurveD = catmullRomPath(yCoords);
  const yAreaD = `${yCurveD} L ${yCoords[yCoords.length - 1].x.toFixed(1)},112 L ${yCoords[0].x.toFixed(1)},112 Z`;

  box.innerHTML = `
    <div class="tv-mkt-grid-top">
      <div class="tv-glass-card" style="cursor:pointer;" data-tv-sym="SPX">
        <div class="tv-spx-head">
          <span class="tv-circle-badge" style="background:#ef4444;">500</span>
          <div>
            <div style="font-weight:700;font-size:15px;">S&amp;P 500 <span class="muted-tag mono">SPX</span></div>
            <div style="display:flex;align-items:baseline;gap:8px;margin-top:2px;">
              <span class="mono" style="font-size:22px;font-weight:800;">${formatPrice(spx.price, 2)}</span>
              <span class="muted-tag mono">PUAN</span>
              <span class="mono ${spx.changePct >= 0 ? 'positive' : 'negative'}" style="font-weight:700;">${formatPct(spx.changePct)}</span>
            </div>
          </div>
        </div>
        <div id="tv-spx-lw-chart" class="tv-spx-lw-wrap"></div>
      </div>

      <div class="tv-glass-card">
        <div style="font-weight:700;font-size:15px;">Majör Endeksler</div>
        <div class="tv-idx-list">
          ${majors.map(m => `
            <button type="button" class="tv-idx-row" data-tv-sym="${m.symbol}">
              <div style="display:flex;align-items:center;gap:10px;min-width:0;">
                <span class="tv-circle-badge" style="width:28px;height:28px;font-size:9.5px;background:${m.changePct >= 0 ? '#2962ff' : '#334155'};">${m.symbol.slice(0, 3)}</span>
                <div style="min-width:0;">
                  <div style="font-weight:600;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(m.name)}</div>
                  <div class="muted-tag mono">${m.symbol}</div>
                </div>
              </div>
              <div style="text-align:right;">
                <div class="mono" style="font-weight:600;font-size:13px;">${formatPrice(m.price, 2)} <span class="muted-tag">${getAssetUnit(m)}</span></div>
                <div class="mono ${m.changePct >= 0 ? 'positive' : 'negative'}" style="font-size:11.5px;font-weight:600;">${formatPct(m.changePct)}</div>
              </div>
            </button>
          `).join('')}
        </div>
        <button type="button" class="tv-card-link" data-tv-mkt="indices">Tüm majör endeksleri gör ›</button>
      </div>
    </div>

    <div class="tv-mkt-grid-3">
      <div class="tv-glass-card" style="cursor:pointer;" data-tv-sym="BTCUSDT">
        <div>
          <div style="display:flex;align-items:center;gap:8px;margin-bottom:6px;">
            <span class="tv-circle-badge" style="width:26px;height:26px;font-size:10px;background:#2962ff;">∑</span>
            <span style="font-weight:700;font-size:14px;">Kripto Piyasa Değeri</span>
            <span class="muted-tag mono">TOTAL</span>
          </div>
          <div style="display:flex;align-items:baseline;gap:8px;">
            <span id="tv-total-mcap-val" class="mono" style="font-size:19px;font-weight:800;">${totalMcapT.toFixed(2)} T <span class="muted-tag">USD</span></span>
            <span class="mono ${btc.changePct >= 0 ? 'positive' : 'negative'}" style="font-size:12px;font-weight:700;">${formatPct(btc.changePct)}</span>
          </div>
        </div>
        <div>${buildSparklineSVG(totalMcapT * 100, btc.changePct, 280, 92, true)}</div>
        <button type="button" class="tv-card-link" data-tv-mkt="crypto">Tüm kripto piyasası ›</button>
      </div>

      <div class="tv-glass-card" style="cursor:pointer;" data-tv-sym="DXY">
        <div>
          <div style="display:flex;align-items:center;gap:8px;margin-bottom:6px;">
            <span class="tv-circle-badge" style="width:26px;height:26px;font-size:11px;background:#089981;">$</span>
            <span style="font-weight:700;font-size:14px;">ABD Dolar Endeksi</span>
            <span class="muted-tag mono">DXY</span>
          </div>
          <div style="display:flex;align-items:baseline;gap:8px;">
            <span class="mono" style="font-size:19px;font-weight:800;">${formatPrice(dxy.price, 2)} <span class="muted-tag">USD</span></span>
            <span class="mono ${dxy.changePct >= 0 ? 'positive' : 'negative'}" style="font-size:12px;font-weight:700;">${formatPct(dxy.changePct)}</span>
          </div>
        </div>
        <div>${buildSparklineSVG(dxy.price, dxy.changePct, 280, 92, true)}</div>
        <button type="button" class="tv-card-link" data-tv-mkt="forex">Tüm döviz kurları ›</button>
      </div>

      <div id="home-yield-card" class="tv-glass-card" style="cursor:pointer;" data-tv-sym="US10Y">
        <div style="font-weight:700;font-size:14px;">ABD Tahvil Getiri Eğrisi ›</div>
        <svg viewBox="0 0 280 132" style="width:100%;height:126px;" aria-label="ABD Tahvil Getiri Eğrisi">
          <defs>
            <linearGradient id="yield-area-grad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="#2962ff" stop-opacity="0.32" />
              <stop offset="100%" stop-color="#2962ff" stop-opacity="0.01" />
            </linearGradient>
          </defs>
          <line x1="20" y1="26" x2="272" y2="26" stroke="var(--border-hairline)" stroke-dasharray="3 3" />
          <line x1="20" y1="68" x2="272" y2="68" stroke="var(--border-hairline)" stroke-dasharray="3 3" />
          <line x1="20" y1="112" x2="272" y2="112" stroke="var(--border-hairline)" />
          <text x="2" y="30" fill="var(--text-muted)" font-size="8.5" font-family="JetBrains Mono">4.8%</text>
          <text x="2" y="72" fill="var(--text-muted)" font-size="8.5" font-family="JetBrains Mono">4.4%</text>
          <text x="2" y="114" fill="var(--text-muted)" font-size="8.5" font-family="JetBrains Mono">3.9%</text>
          <path d="${yAreaD}" fill="url(#yield-area-grad)" />
          <path d="${yCurveD}" fill="none" stroke="#2962ff" stroke-width="2.2" stroke-linecap="round" />
          ${yCoords.map(c => `
            <circle cx="${c.x.toFixed(1)}" cy="${c.y.toFixed(1)}" r="3.4" fill="#2962ff" stroke="#ffffff" stroke-width="1" />
            <text x="${c.x.toFixed(1)}" y="126" text-anchor="middle" fill="var(--text-muted)" font-size="8.5" font-family="JetBrains Mono">${c.tenor}</text>
          `).join('')}
        </svg>
        <button type="button" class="tv-card-link" data-tv-mkt="bonds">Tüm tahvil getirileri ›</button>
      </div>

      <div class="tv-glass-card">
        <div>
          <div style="font-weight:700;font-size:14px;margin-bottom:8px;">Bitcoin Hakimiyeti</div>
          <div class="tv-dom-bar">
            <div class="tv-dom-seg-btc" style="width:${btcDom.toFixed(1)}%;"></div>
            <div class="tv-dom-seg-eth" style="width:${ethDom.toFixed(1)}%;"></div>
            <div class="tv-dom-seg-oth" style="width:${othDom.toFixed(1)}%;"></div>
          </div>
          <div class="tv-dom-legend mono" style="margin-top:8px;">
            <span><strong style="color:#f7931a;">● BTC</strong> %${btcDom.toFixed(1)}</span>
            <span><strong style="color:#627eea;">● ETH</strong> %${ethDom.toFixed(1)}</span>
            <span><strong style="color:#64748b;">● Diğer</strong> %${othDom.toFixed(1)}</span>
          </div>
        </div>
        <div class="tv-idx-list">
          <button type="button" class="tv-idx-row" data-tv-sym="BTCUSDT">
            <span><strong>BTCUSDT</strong> <span class="muted-tag">Binance</span></span>
            <span class="mono ${btc.changePct >= 0 ? 'positive' : 'negative'}">${formatPrice(btc.price, 2)} (${formatPct(btc.changePct)})</span>
          </button>
          <button type="button" class="tv-idx-row" data-tv-sym="ETHUSDT">
            <span><strong>ETHUSDT</strong> <span class="muted-tag">Binance</span></span>
            <span class="mono ${eth.changePct >= 0 ? 'positive' : 'negative'}">${formatPrice(eth.price, 2)} (${formatPct(eth.changePct)})</span>
          </button>
        </div>
        <button type="button" class="tv-card-link" data-tv-mkt="crypto">Kripto hakimiyetini incele ›</button>
      </div>

      <div class="tv-glass-card">
        <div style="font-weight:700;font-size:14px;">Vadeli İşlemler</div>
        <div class="tv-idx-list">
          ${futures.map(f => `
            <button type="button" class="tv-idx-row" data-tv-sym="${f.symbol}">
              <div>
                <div style="font-weight:600;font-size:13px;">${escapeHtml(f.name)}</div>
                <div class="muted-tag mono">${f.symbol} · ${f.exchange}</div>
              </div>
              <div style="text-align:right;">
                <div class="mono" style="font-weight:600;font-size:13px;">${formatPrice(f.price, f.decimals)}</div>
                <div class="mono ${f.changePct >= 0 ? 'positive' : 'negative'}" style="font-size:11.5px;">${formatPct(f.changePct)}</div>
              </div>
            </button>
          `).join('')}
        </div>
        <button type="button" class="tv-card-link" data-tv-mkt="futures">Tüm vadeli kontratlar ›</button>
      </div>

      <div class="tv-glass-card">
        <div style="font-weight:700;font-size:14px;">Kurumsal Tahviller <span class="muted-tag">G-Spread</span></div>
        <div class="tv-idx-list">
          ${bonds.map(b => `
            <button type="button" class="tv-bond-row" data-tv-sym="${b.symbol}">
              <div style="display:flex;justify-content:space-between;align-items:center;width:100%;">
                <span><strong class="mono">${b.symbol}</strong> <span class="muted-tag">${escapeHtml(b.name.split(' ')[0])}</span></span>
                <span class="mono" style="font-weight:700;">%${b.price.toFixed(2)} <span class="muted-tag">(+${b.spreadBps || 50} bps)</span></span>
              </div>
              <div class="tv-bond-bar-wrap"><div class="tv-bond-bar-fill" style="width:${Math.min(96, (b.spreadBps || 50) + 16)}%;"></div></div>
            </button>
          `).join('')}
        </div>
        <button type="button" class="tv-card-link" data-tv-mkt="bonds">Tüm sabit getiri ürünleri ›</button>
      </div>
    </div>
  `;

  requestAnimationFrame(() => HomeChartShowcase.mountSpxChart(spx));

  box.querySelectorAll('[data-tv-sym]').forEach(el => {
    el.addEventListener('click', e => {
      if (e.target.closest('[data-tv-mkt]')) return;
      AppActions.openSymbolInChart?.(el.getAttribute('data-tv-sym'));
    });
  });
  box.querySelectorAll('[data-tv-mkt]').forEach(btn => {
    btn.addEventListener('click', e => {
      e.stopPropagation();
      AppActions.handleMegaAction?.('mkt-' + btn.getAttribute('data-tv-mkt'));
    });
  });
}

function renderFeaturedIPOs() {
  const box = document.getElementById('home-ipo-scroll');
  if (!box) return;
  box.innerHTML = DataLayer.FEATURED_IPOS.map(ipo => `
    <button type="button" class="ipo-card" data-ipo-ticker="${ipo.ticker}">
      <span class="ipo-logo" style="background:${ipo.color};">${ipo.ticker.slice(0, 3)}</span>
      <div>
        <div style="font-weight:700;font-size:14.5px;">${escapeHtml(ipo.name)}</div>
        <div class="muted-tag">${escapeHtml(ipo.sector)}</div>
      </div>
      <div style="width:100%;display:flex;justify-content:space-between;align-items:center;margin-top:4px;font-size:12px;" class="mono">
        <span style="color:var(--text-secondary);">${escapeHtml(ipo.date)}</span>
        <strong style="color:var(--accent);">${escapeHtml(ipo.valuation)}</strong>
      </div>
    </button>
  `).join('');

  box.querySelectorAll('[data-ipo-ticker]').forEach(btn => {
    btn.addEventListener('click', () => {
      const found = DataLayer.FEATURED_IPOS.find(x => x.ticker === btn.getAttribute('data-ipo-ticker'));
      if (found) AppActions.openInfoModal?.('info-ipo', found);
    });
  });
}

function renderHomeScripts() {
  const grid = document.getElementById('home-scripts-grid');
  if (!grid) return;
  grid.innerHTML = DataLayer.COMMUNITY_SCRIPTS.map((s, idx) => {
    let linePath = '';
    if (idx === 0) {
      linePath = '<rect x="170" y="18" width="44" height="8" rx="2" fill="#ef4444"/><rect x="158" y="30" width="56" height="8" rx="2" fill="#3b82f6"/><rect x="178" y="42" width="36" height="8" rx="2" fill="#3b82f6"/><rect x="166" y="54" width="48" height="8" rx="2" fill="#64748b"/><line x1="10" y1="22" x2="218" y2="22" stroke="#ef4444" stroke-width="1.4"/>';
    } else if (idx === 1) {
      const dUp = catmullRomPath([{x:8,y:32},{x:58,y:22},{x:110,y:40},{x:162,y:18},{x:212,y:28}]);
      const dMid = catmullRomPath([{x:8,y:58},{x:58,y:48},{x:110,y:66},{x:162,y:44},{x:212,y:54}]);
      const dLow = catmullRomPath([{x:8,y:84},{x:58,y:74},{x:110,y:92},{x:162,y:70},{x:212,y:80}]);
      linePath = `<path d="${dUp}" fill="none" stroke="#06b6d4" stroke-width="1.4"/><path d="${dLow}" fill="none" stroke="#06b6d4" stroke-width="1.4"/><path d="${dMid}" fill="none" stroke="#38bdf8" stroke-width="2"/>`;
    } else if (idx === 2) {
      const st1 = catmullRomPath([{x:8,y:86},{x:64,y:66},{x:114,y:72}]);
      const st2 = catmullRomPath([{x:114,y:46},{x:164,y:60},{x:212,y:34}]);
      linePath = `<path d="${st1}" fill="none" stroke="#089981" stroke-width="2.2" stroke-linecap="round"/><path d="${st2}" fill="none" stroke="#f23645" stroke-width="2.2" stroke-linecap="round"/>`;
    } else {
      const vw = catmullRomPath([{x:8,y:72},{x:60,y:60},{x:112,y:50},{x:164,y:40},{x:212,y:28}]);
      const pr = catmullRomPath([{x:8,y:78},{x:60,y:54},{x:112,y:62},{x:164,y:34},{x:212,y:22}]);
      linePath = `<path d="${vw}" fill="none" stroke="#eab308" stroke-width="2" stroke-dasharray="4 3"/><path d="${pr}" fill="none" stroke="#94a3b8" stroke-width="1.6"/>`;
    }

    const applied = AppState.term.indicators.has(s.id);
    return `
      <button type="button" class="script-card ${applied ? 'is-applied' : ''}" data-script-ind="${s.id}">
        <div>
          <div class="script-visual">
            <span class="script-badge">${s.badge}</span>
            <svg viewBox="0 0 220 105" style="width:100%;height:100%;display:block;" aria-hidden="true">
              ${linePath}
            </svg>
          </div>
          <div style="font-weight:700;font-size:14px;margin-top:10px;">${escapeHtml(s.title)}</div>
          <p class="muted-tag" style="margin-top:4px;line-height:1.45;">${escapeHtml(s.desc)}</p>
        </div>
        <div style="display:flex;justify-content:space-between;align-items:center;font-size:11.5px;border-top:1px solid var(--border-hairline);padding-top:8px;">
          <span class="muted-tag">@${escapeHtml(s.author)}</span>
          <span style="color:${applied ? 'var(--up)' : 'var(--accent)'};font-weight:700;">🚀 ${s.likes} · ${applied ? 'Aktif ✓' : 'Ekle ›'}</span>
        </div>
      </button>
    `;
  }).join('');

  grid.querySelectorAll('[data-script-ind]').forEach(btn => {
    btn.addEventListener('click', () => {
      const ind = btn.getAttribute('data-script-ind');
      AppState.term.indicators.add(ind);
      AppActions.navigateTo?.('chart');
      showToast(`${ind.toUpperCase()} göstergesi grafiğe eklendi.`, 'success');
    });
  });
}

function renderTopStories() {
  const grid = document.getElementById('home-stories-grid');
  if (!grid) return;
  grid.innerHTML = DataLayer.TOP_STORIES.map((st, idx) => `
    <button type="button" class="story-item" data-story-idx="${idx}">
      <div class="story-meta">
        <strong style="color:var(--accent);">${escapeHtml(st.source)}</strong>
        <span>·</span>
        <span>${escapeHtml(st.time)}</span>
        <span>·</span>
        <span class="mono">${st.symbol}</span>
      </div>
      <div class="story-title">${escapeHtml(st.title)}</div>
    </button>
  `).join('');

  grid.querySelectorAll('[data-story-idx]').forEach(btn => {
    btn.addEventListener('click', () => {
      const st = DataLayer.TOP_STORIES[Number(btn.getAttribute('data-story-idx'))];
      if (!st) return;
      document.getElementById('idea-modal-meta').textContent = `${st.source} · ${st.time} · ${st.symbol} · örnek veri`;
      document.getElementById('idea-modal-heading').textContent = st.title;
      document.getElementById('idea-modal-body').textContent = `${st.symbol} sembolüne ilişkin piyasa akışı özeti: ${st.title}. İlgili enstrümanı canlı/örnek grafik üzerinde detaylı teknik göstergelerle incelemek için aşağıdaki butona tıklayabilirsiniz.`;
      document.getElementById('idea-open-chart-btn').onclick = () => {
        AppActions.closeModal?.('idea-modal');
        AppActions.openSymbolInChart?.(st.symbol);
      };
      AppActions.openModal?.('idea-modal');
    });
  });
}

function renderHomeWatchlistStrip() {
  const box = document.getElementById('home-wl-strip');
  if (!box) return;
  const list = AppState.watchlist.slice(0, 12);
  if (!list.length) {
    box.innerHTML = '<span class="muted-tag">Aktif portföy izleme listeniz boş — Piyasalar sekmesinden ★ ekleyebilirsiniz.</span>';
    return;
  }
  box.innerHTML = `<span class="muted-tag" style="font-weight:700;flex-shrink:0;">★ İzleme Listem:</span>` + list.map(sym => {
    const a = DataLayer.findAsset(sym);
    if (!a) return '';
    const cls = a.changePct >= 0 ? 'positive' : 'negative';
    return `
      <button type="button" class="home-wl-chip" data-hwl-sym="${a.symbol}">
        <span style="font-weight:700;">${a.symbol}</span>
        <span class="mono">${formatPrice(a.price, a.decimals)}</span>
        <span class="mono ${cls}" style="font-weight:700;">${a.changePct >= 0 ? '+' : ''}${a.changePct.toFixed(2)}%</span>
      </button>
    `;
  }).join('');
  box.querySelectorAll('[data-hwl-sym]').forEach(btn => {
    btn.addEventListener('click', () => AppActions.openSymbolInChart?.(btn.getAttribute('data-hwl-sym')));
  });
}

function renderHomePage() {
  const all = DataLayer.getAllAssets();

  // Kayan fiyat şeridi
  const tapeAssets = all.slice(0, 12);
  const tapeHtml = tapeAssets.map(a => {
    const cls = a.changePct >= 0 ? 'positive' : 'negative';
    return `
      <a href="#chart" class="ticker-item" data-tape-sym="${a.symbol}">
        <span class="ticker-sym">${a.symbol}</span>
        <span class="mono">${formatPrice(a.price, a.decimals)}</span>
        <span class="mono ${cls}">${formatPct(a.changePct)}</span>
      </a>
    `;
  }).join('');
  const track = document.getElementById('home-ticker-track');
  track.innerHTML = tapeHtml + tapeHtml;
  track.querySelectorAll('[data-tape-sym]').forEach(el => {
    el.addEventListener('click', e => {
      e.preventDefault();
      AppActions.openSymbolInChart?.(el.getAttribute('data-tape-sym'));
    });
  });

  updateHomeHeroAndTapeInPlace();
  renderKpiSparkStrip();
  renderHomeSessionsBar();
  renderHomePulseBar();
  renderSuperchartsShowcase();
  renderHomeWatchlistStrip();
  renderTVMarketSummary();
  renderHomeSummary();
  renderFeaturedIPOs();
  renderHomeMovers();
  renderHomeHeatmap();
  renderHomeIdeas();
  renderHomeScripts();
  renderTopStories();
  renderHomeCalendar();
}

function renderHomePulseBar() {
  const wrap = document.getElementById('home-pulse-bar');
  if (!wrap) return;
  const all = DataLayer.getAllAssets();
  const scored = all.map(a => ({ ...a, m: DataLayer.computeAssetMetrics(a) }));
  const avgRsi = scored.length
    ? Math.round(scored.reduce((s, a) => s + Number(a.m.rsi ?? 50), 0) / scored.length)
    : 50;
  const rsiLabel = avgRsi >= 68 ? 'Aşırı Alım' : avgRsi <= 32 ? 'Aşırı Satım' : avgRsi >= 55 ? 'Pozitif İvme' : avgRsi <= 45 ? 'Zayıf İvme' : 'Nötr Bölge';
  const avgRating = scored.length ? Math.round(scored.reduce((s, a) => s + a.m.ratingScore, 0) / scored.length) : 50;
  const appetite = avgRating >= 62 ? 'Risk Açık (Boğa)' : avgRating <= 42 ? 'Temkinli (Ayı)' : 'Dengeli Akış';
  const topRvol = [...scored].sort((a, b) => b.m.rvol - a.m.rvol)[0];
  const strongSignals = scored.filter(a => a.m.signal.key === 'strong_buy' || a.m.signal.key === 'strong_sell').length;
  wrap.innerHTML = `
    <div class="tv3-pulse-grid">
      <div class="pulse-kpi-card">
        <span class="stat-label">Ort. Piyasa RSI (14)</span>
        <div style="display:flex;align-items:baseline;justify-content:space-between;gap:8px;">
          <strong class="mono" style="font-size:16px;">${avgRsi}</strong>
          <span class="muted-tag mono">${rsiLabel}</span>
        </div>
        <div class="pulse-breadth-track"><div class="pulse-breadth-fill" style="width:${Math.max(4, Math.min(100, avgRsi))}%;"></div></div>
      </div>
      <div class="pulse-kpi-card">
        <span class="stat-label">Küresel Risk İştahı</span>
        <strong class="mono" style="font-size:15px;color:${avgRating >= 55 ? 'var(--up)' : avgRating <= 45 ? 'var(--down)' : 'var(--accent)'};">${appetite}</strong>
        <span class="muted-tag mono">Ort. Teknik Derece: ${avgRating}/100</span>
      </div>
      <div class="pulse-kpi-card" ${topRvol ? `data-pulse-open="${topRvol.symbol}"` : ''} style="cursor:pointer;">
        <span class="stat-label">RVOL Hacim Lideri</span>
        <strong class="mono" style="font-size:15px;">${topRvol ? `${topRvol.symbol} · ${topRvol.m.rvol.toFixed(2)}x` : '--'}</strong>
        <span class="muted-tag mono">${topRvol ? `${formatPct(topRvol.changePct)} · Grafikte aç →` : '--'}</span>
      </div>
      <div class="pulse-kpi-card" id="home-pulse-screener-card" style="cursor:pointer;">
        <span class="stat-label">Aktif Güçlü Sinyaller</span>
        <strong class="mono" style="font-size:15px;color:var(--accent);">${strongSignals} Enstrüman</strong>
        <span class="muted-tag">Tarayıcıda filtrele →</span>
      </div>
    </div>
  `;
  wrap.querySelectorAll('[data-pulse-open]').forEach(el => {
    el.addEventListener('click', () => AppActions.openSymbolInChart?.(el.getAttribute('data-pulse-open')));
  });
  document.getElementById('home-pulse-screener-card')?.addEventListener('click', () => AppActions.navigateTo?.('markets'));
}

function renderHomeCalendar() {
  const imp = AppState.calendarImpact;
  const ccy = AppState.calendarCurrency || 'all';
  const rows = DataLayer.ECONOMIC_CALENDAR.filter(ev =>
    (imp === 'all' || ev.impact === imp) &&
    (ccy === 'all' || ev.currency === ccy)
  );
  const sumEl = document.getElementById('home-calendar-summary');
  if (sumEl) {
    const highCnt = rows.filter(r => r.impact === 'high').length;
    const remCnt = (AppState.prefs.calReminders || []).length;
    sumEl.textContent = `${rows.length} olay · ${highCnt} yüksek etki · ${remCnt} hatırlatıcı`;
  }
  const cdEl = document.getElementById('home-cal-next-countdown');
  if (cdEl) {
    const nowTsi = new Date(Date.now() + 3 * 3600000);
    const curMins = nowTsi.getUTCHours() * 60 + nowTsi.getUTCMinutes();
    const highEvents = (DataLayer.ECONOMIC_CALENDAR || []).filter(ev => ev.impact === 'high');
    let bestDiff = Infinity;
    let nextEv = null;
    highEvents.forEach(ev => {
      const [hh, mm] = String(ev.time || '00:00').split(':').map(Number);
      if (!Number.isFinite(hh) || !Number.isFinite(mm)) return;
      const evMins = hh * 60 + mm;
      const diff = evMins >= curMins ? (evMins - curMins) : ((1440 - curMins) + evMins);
      if (diff < bestDiff) {
        bestDiff = diff;
        nextEv = ev;
      }
    });
    if (nextEv && Number.isFinite(bestDiff)) {
      const hLeft = Math.floor(bestDiff / 60);
      const mLeft = bestDiff % 60;
      const durStr = hLeft > 0 ? `${hLeft}sa ${mLeft}dk` : `${mLeft}dk`;
      cdEl.textContent = `Sonraki Yüksek Etki: ${nextEv.currency} (${nextEv.time} TSI · ${durStr} kaldı)`;
    } else {
      cdEl.textContent = '';
    }
  }
  const tbody = document.getElementById('home-calendar-tbody');
  if (!tbody) return;
  const impMap = {
    high: { cls: 'cal-high', label: 'Yüksek' },
    med: { cls: 'cal-med', label: 'Orta' },
    low: { cls: 'cal-low', label: 'Düşük' }
  };
  const reminders = AppState.prefs.calReminders || [];
  tbody.innerHTML = rows.map(ev => {
    const meta = impMap[ev.impact] || impMap.low;
    const key = `${ev.time}_${ev.currency}`;
    const active = reminders.includes(key);
    const surp = computeCalendarSurprise(ev);
    const subDelta = surp.prevDeltaText
      ? `<span class="cal-delta-sub">Önc Δ ${escapeHtml(surp.prevDeltaText)}</span>`
      : (surp.status === 'pending' && surp.deltaText ? `<span class="cal-delta-sub">${escapeHtml(surp.deltaText)}</span>` : '');
    const surpHtml = `<span class="cal-surprise-pill ${surp.pillClass}">${escapeHtml(surp.label)}</span>${subDelta}`;
    return `
      <tr>
        <td class="mono" style="font-weight:600;">${ev.time}</td>
        <td class="mono" style="font-weight:700;">${ev.currency}</td>
        <td>
          <span class="cal-impact ${meta.cls}">
            <span class="cal-bars"><i style="height:5px;"></i><i style="height:8px;"></i><i style="height:11px;"></i></span>
            <span>${meta.label}</span>
          </span>
        </td>
        <td>${escapeHtml(ev.event)} ${surpHtml}</td>
        <td class="num mono" style="font-weight:600;">${ev.actual}</td>
        <td class="num mono" style="color:var(--text-secondary);">${ev.forecast}</td>
        <td class="num mono" style="color:var(--text-muted);">${ev.previous}</td>
        <td class="num">
          <button type="button" class="btn ${active ? 'btn-primary' : 'btn-secondary'}" style="padding:3px 8px;font-size:11px;" data-cal-rem="${escapeHtml(key)}">${active ? '🔔 Aktif' : 'Hatırlat'}</button>
        </td>
      </tr>
    `;
  }).join('') || `<tr><td colspan="8" style="text-align:center;color:var(--text-muted);padding:20px;">Seçili döviz veya etki seviyesinde takvim verisi bulunamadı.</td></tr>`;
}

function renderHomeSummary() {
  const cat = AppState.homeSummaryCat;
  const items = DataLayer.getAllAssets().filter(a => a.category === cat).slice(0, 4);
  const srcEl = document.getElementById('home-summary-source');
  srcEl.textContent = cat === 'crypto' && DataLayer.binanceReachable ? 'Binance canlı veri' : 'örnek veri';

  const grid = document.getElementById('home-summary-grid');
  grid.innerHTML = items.map(a => {
    const cls = a.changePct >= 0 ? 'positive' : 'negative';
    return `
      <button type="button" class="asset-card" data-card-sym="${a.symbol}">
        <div class="asset-card-head">
          <div>
            <div class="asset-sym">${a.symbol}</div>
            <div class="asset-name">${escapeHtml(a.name)}</div>
          </div>
          <span class="muted-tag">${a.exchange}</span>
        </div>
        <div>${buildSparklineSVG(a.price, a.changePct, 180, 34)}</div>
        <div class="asset-card-foot">
          <span class="asset-price mono">${formatPrice(a.price, a.decimals)}</span>
          <span class="asset-chg mono ${cls}">${formatPct(a.changePct)}</span>
        </div>
      </button>
    `;
  }).join('');

  grid.querySelectorAll('[data-card-sym]').forEach(btn => {
    btn.addEventListener('click', () => AppActions.openSymbolInChart?.(btn.getAttribute('data-card-sym')));
  });
}

function renderHomeMovers() {
  const all = DataLayer.getAllAssets();
  const gainers = [...all].sort((a, b) => b.changePct - a.changePct).slice(0, 5);
  const losers = [...all].sort((a, b) => a.changePct - b.changePct).slice(0, 5);
  const trending = [...all].sort((a, b) => b.volume - a.volume).slice(0, 5);

  const renderCol = (title, tag, rows) => `
    <div class="mover-panel">
      <div class="mover-panel-head">
        <span>${title}</span>
        <span class="muted-tag">${tag}</span>
      </div>
      ${rows.map(a => {
        const cls = a.changePct >= 0 ? 'positive' : 'negative';
        return `
          <button type="button" class="mover-row" data-mover-sym="${a.symbol}">
            <div class="mover-left">
              <span class="mover-sym">${a.symbol}</span>
              <span class="mover-sub">${escapeHtml(a.name)} · ${a.isLive ? 'Binance' : 'örnek veri'}</span>
            </div>
            <div class="mover-right mono">
              <div style="font-size:13px;font-weight:600;">${formatPrice(a.price, a.decimals)}</div>
              <div class="${cls}" style="font-size:12px;">${formatPct(a.changePct)}</div>
            </div>
          </button>
        `;
      }).join('')}
    </div>
  `;

  const box = document.getElementById('home-movers-grid');
  box.innerHTML =
    renderCol('En Çok Yükselenler', '24s %', gainers) +
    renderCol('En Çok Düşenler', '24s %', losers) +
    renderCol('Trend Olanlar', 'Hacim', trending);

  box.querySelectorAll('[data-mover-sym]').forEach(btn => {
    btn.addEventListener('click', () => AppActions.openSymbolInChart?.(btn.getAttribute('data-mover-sym')));
  });
}

function renderHomeHeatmap() {
  const cat = AppState.heatmapCat || 'all';
  const allAssets = DataLayer.getAllAssets();
  let items;
  if (cat === 'all') {
    const picks = [];
    ['crypto', 'stocks', 'indices', 'forex', 'commodities'].forEach(c => {
      picks.push(...allAssets.filter(a => a.category === c).slice(0, c === 'crypto' ? 6 : 3));
    });
    items = picks.slice(0, 18);
  } else if (cat === 'fx_comm') {
    items = allAssets.filter(a => a.category === 'forex' || a.category === 'commodities' || a.category === 'futures').slice(0, 14);
  } else {
    items = allAssets.filter(a => a.category === cat).slice(0, 14);
  }
  document.getElementById('heatmap-source-tag').textContent =
    (cat === 'crypto' || cat === 'all') && DataLayer.binanceReachable ? 'Binance canlı + küresel veri' : 'örnek + canlı veri';

  const grid = document.getElementById('home-heatmap-grid');
  if (!grid) return;
  const tooltip = document.getElementById('tv3-heatmap-tooltip');
  const W = Math.max(300, grid.clientWidth || 960);
  const H = Math.max(240, grid.clientHeight || 310);
  const weighted = items.map((a, idx) => {
    const m = DataLayer.computeAssetMetrics(a);
    const rawVol = Math.max(100000, Number(a.volume) || 1000000);
    const weight = Math.sqrt(rawVol) * (idx === 0 ? 1.45 : idx < 3 ? 1.15 : 1);
    return { ...a, weight, rvol: m.rvol, rsi: m.rsi, ratingScore: m.ratingScore, sigLabel: m.signal?.label || 'Nötr' };
  });
  const rects = computeSquarifiedTreemap(weighted, 0, 0, W, H);

  grid.innerHTML = rects.map(r => {
    const a = r.item;
    const intensity = Math.min(1, Math.abs(a.changePct) / 4.5);
    const alphaTop = (0.62 + intensity * 0.34).toFixed(2);
    const alphaBot = (0.42 + intensity * 0.28).toFixed(2);
    const bg = a.changePct >= 0
      ? `linear-gradient(145deg, rgba(16, 185, 129, ${alphaTop}), rgba(6, 182, 212, ${alphaBot}))`
      : `linear-gradient(145deg, rgba(244, 63, 94, ${alphaTop}), rgba(245, 158, 11, ${alphaBot}))`;
    const showPx = r.w >= 95 && r.h >= 72;
    const compactSym = r.w < 75 ? 'font-size:11px;' : '';
    return `
      <button type="button" class="tv3-treemap-node" data-heat-sym="${a.symbol}"
        style="left:${(r.x / W * 100).toFixed(3)}%;top:${(r.y / H * 100).toFixed(3)}%;width:${(r.w / W * 100).toFixed(3)}%;height:${(r.h / H * 100).toFixed(3)}%;background:${bg};">
        <div>
          <div class="tv3-treemap-sym" style="${compactSym}">${a.symbol}</div>
          ${showPx ? `<div class="tv3-treemap-px">${formatPrice(a.price, a.decimals)}</div>` : ''}
        </div>
        <div class="tv3-treemap-chg">${formatPct(a.changePct)}</div>
      </button>
    `;
  }).join('');

  grid.querySelectorAll('[data-heat-sym]').forEach(btn => {
    const sym = btn.getAttribute('data-heat-sym');
    const info = weighted.find(x => x.symbol === sym);
    btn.addEventListener('click', () => {
      if (tooltip) tooltip.style.display = 'none';
      AppActions.openSymbolInChart?.(sym);
    });
    btn.addEventListener('mouseenter', e => {
      if (!tooltip || !info) return;
      const chgCls = info.changePct >= 0 ? 'positive' : 'negative';
      tooltip.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;">
          <strong>${info.symbol}</strong>
          <span class="mono ${chgCls}" style="font-weight:700;">${formatPct(info.changePct)}</span>
        </div>
        <div style="font-size:10.5px;color:var(--text-muted);margin-bottom:5px;">${escapeHtml(info.name)}</div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:3px 8px;font-size:11px;">
          <span>Fiyat: <strong>${formatPrice(info.price, info.decimals)}</strong></span>
          <span>RVOL: <strong>${info.rvol.toFixed(2)}x</strong></span>
          <span>RSI: <strong>${info.rsi.toFixed(1)}</strong></span>
          <span>Derece: <strong>${info.ratingScore}/100</strong></span>
          <span style="grid-column:1 / -1;">Sinyal: <strong>${escapeHtml(info.sigLabel)}</strong></span>
        </div>
      `;
      tooltip.style.display = 'block';
      tooltip.style.left = Math.min(window.innerWidth - 210, e.clientX + 14) + 'px';
      tooltip.style.top = Math.min(window.innerHeight - 130, e.clientY + 14) + 'px';
    });
    btn.addEventListener('mousemove', e => {
      if (!tooltip || tooltip.style.display === 'none') return;
      tooltip.style.left = Math.min(window.innerWidth - 210, e.clientX + 14) + 'px';
      tooltip.style.top = Math.min(window.innerHeight - 130, e.clientY + 14) + 'px';
    });
    btn.addEventListener('mouseleave', () => {
      if (tooltip) tooltip.style.display = 'none';
    });
  });
}

function renderHomeIdeas() {
  const grid = document.getElementById('home-ideas-grid');
  if (!grid) return;
  const items = [...DataLayer.IDEAS_AND_NEWS];
  if (AppState.ideasTab === 'popular') {
    items.sort((a, b) => (b.popularScore || 0) - (a.popularScore || 0));
  }

  grid.innerHTML = items.map(item => {
    const boosted = AppState.likedIds.includes(item.id);
    const boostCount = (item.boosts || 60) + (boosted ? 1 : 0);
    const sparkCol = item.chartType === 'bear' ? '#f23645' : '#089981';
    const pts = item.chartType === 'breakout'
      ? [{x:12,y:78},{x:52,y:70},{x:95,y:74},{x:138,y:44},{x:185,y:30},{x:248,y:18}]
      : item.chartType === 'channel'
        ? [{x:12,y:82},{x:62,y:62},{x:112,y:68},{x:162,y:46},{x:212,y:52},{x:248,y:26}]
        : item.chartType === 'bear'
          ? [{x:12,y:26},{x:58,y:42},{x:108,y:36},{x:158,y:64},{x:208,y:58},{x:248,y:82}]
          : [{x:12,y:78},{x:58,y:66},{x:104,y:72},{x:152,y:44},{x:198,y:36},{x:248,y:22}];
    const curveD = catmullRomPath(pts);
    const areaD = `${curveD} L 248,96 L 12,96 Z`;
    const gid = 'idea-g-' + nextSparkId();

    return `
      <div class="idea-card" data-idea-id="${item.id}" role="button" tabindex="0">
        <div>
          <div class="idea-chart-thumb">
            <svg viewBox="0 0 260 100" style="width:100%;height:100%;display:block;" aria-hidden="true">
              <defs>
                <linearGradient id="${gid}" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stop-color="${sparkCol}" stop-opacity="0.28"/>
                  <stop offset="100%" stop-color="${sparkCol}" stop-opacity="0.01"/>
                </linearGradient>
              </defs>
              <line x1="10" y1="50" x2="250" y2="50" stroke="var(--border-hairline)" stroke-dasharray="3 3" />
              <path d="${areaD}" fill="url(#${gid})" />
              <path d="${curveD}" fill="none" stroke="${sparkCol}" stroke-width="2.2" stroke-linecap="round" />
            </svg>
          </div>
          <div class="idea-meta" style="margin-top:8px;">
            <span>${escapeHtml(item.category)}</span>
            <span aria-hidden="true">·</span>
            <span>@${escapeHtml(item.author || item.source)}</span>
            <span aria-hidden="true">·</span>
            <span>${escapeHtml(item.time)}</span>
          </div>
          <h3 class="idea-title" style="margin-top:6px;">${escapeHtml(item.title)}</h3>
          <p class="idea-excerpt" style="margin-top:6px;">${escapeHtml(item.excerpt)}</p>
        </div>
        <div class="idea-footer">
          <span class="mono" style="font-weight:700;color:var(--accent);">${item.symbol}</span>
          <div style="display:inline-flex;align-items:center;gap:8px;">
            <span class="muted-tag">💬 ${item.comments || 12}</span>
            <button type="button" class="idea-boost-btn ${boosted ? 'boosted' : ''}" data-boost-id="${item.id}" title="Fikri destekle">
              🚀 <span class="mono">${boostCount}</span>
            </button>
          </div>
        </div>
      </div>
    `;
  }).join('');

  grid.querySelectorAll('[data-boost-id]').forEach(btn => {
    btn.addEventListener('click', e => {
      e.stopPropagation();
      const id = btn.getAttribute('data-boost-id');
      if (AppState.likedIds.includes(id)) {
        AppState.likedIds = AppState.likedIds.filter(x => x !== id);
      } else {
        AppState.likedIds.push(id);
      }
      saveJSON(STORAGE_KEYS.LIKES, AppState.likedIds);
      renderHomeIdeas();
    });
  });

  const openIdea = el => {
    const found = DataLayer.IDEAS_AND_NEWS.find(i => i.id === el.getAttribute('data-idea-id'));
    if (!found) return;
    document.getElementById('idea-modal-meta').textContent = `${found.category} · @${found.author || found.source} · ${found.time} · örnek veri`;
    document.getElementById('idea-modal-heading').textContent = found.title;
    document.getElementById('idea-modal-body').textContent = found.body;
    const openBtn = document.getElementById('idea-open-chart-btn');
    openBtn.onclick = () => {
      AppActions.closeModal?.('idea-modal');
      AppActions.openSymbolInChart?.(found.symbol);
    };
    AppActions.openModal?.('idea-modal');
  };

  grid.querySelectorAll('.idea-card[data-idea-id]').forEach(card => {
    card.addEventListener('click', () => openIdea(card));
    card.addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        openIdea(card);
      }
    });
  });
}


export {
  HeroWorldGlobe,
  HomeChartShowcase,
  updateHomeShowcasePricesInPlace,
  startHomeLiveLoop,
  stopHomeLiveLoop,
  updateHomeHeroAndTapeInPlace,
  renderHomeSessionsBar,
  renderSuperchartsShowcase,
  renderHomeRegimeStrip,
  renderTVMarketSummary,
  renderFeaturedIPOs,
  renderHomeScripts,
  renderTopStories,
  renderHomeWatchlistStrip,
  renderHomePage,
  renderHomePulseBar,
  renderHomeCalendar,
  renderHomeSummary,
  renderHomeMovers,
  renderHomeHeatmap,
  renderHomeIdeas
};
