import { initializeApp } from 'https://www.gstatic.com/firebasejs/11.6.1/firebase-app.js';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  updateProfile,
  sendEmailVerification,
  onAuthStateChanged,
  signOut,
  reload
} from 'https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js';
import {
  getFirestore,
  doc,
  getDoc,
  getDocFromServer,
  setDoc,
  updateDoc,
  deleteDoc,
  collection,
  query,
  where,
  getDocs,
  serverTimestamp
} from 'https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js';
import {
  STORAGE_KEYS, FEATURE_FLAGS, DEFAULT_WORKSPACES, DEFAULT_WATCHLIST,
  loadJSON, saveJSON, showToast, formatPrice, getCurrencySign, sanitizeFirestoreObj
} from './config.js';
import { AppState, AppActions, savePrefs } from './state.js';

const FirebaseBridge = {
  app: null,
  auth: null,
  db: null,
  ready: false,
  currentUser: null,
  syncTimer: null,
  _ignoreAuthNull: false,

  mapAuthError(err) {
    const code = (err && err.code) || '';
    if (code === 'auth/popup-closed-by-user') return 'Google giriş penceresi kapatıldı.';
    if (code === 'auth/unauthorized-domain') return 'Bu alan adı Google girişi için yetkili değil (yayın adresinde aktif olur). E-posta ile devam edebilirsiniz.';
    if (code === 'auth/operation-not-allowed') return 'Bu giriş yöntemi Firebase Console üzerinde henüz etkin değil.';
    if (code === 'auth/email-already-in-use') return 'Bu e-posta adresi zaten kayıtlı.';
    if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') return 'E-posta veya şifre hatalı.';
    if (code === 'auth/weak-password') return 'Şifre en az 6 karakter olmalıdır.';
    if (code === 'auth/too-many-requests') return 'Çok fazla deneme yapıldı. Lütfen biraz bekleyin.';
    if (code === 'auth/network-request-failed') return 'Ağ bağlantısı başarısız. İnternet bağlantınızı kontrol edin.';
    return (err && err.message) || 'Kimlik doğrulama sırasında beklenmeyen bir hata oluştu.';
  },

  handleFirestoreError(err, op, path) {
    const errInfo = {
      error: err instanceof Error ? err.message : String(err),
      operationType: op,
      path,
      authInfo: {
        userId: this.auth?.currentUser?.uid || null,
        emailVerified: Boolean(this.auth?.currentUser?.emailVerified)
      }
    };
    console.warn('Firestore Error:', JSON.stringify(errInfo));
  },

  async init() {
    try {
      const res = await fetch('./firebase-applet-config.json');
      if (!res.ok) return;
      const cfg = await res.json();
      if (!cfg || !cfg.apiKey || !cfg.projectId) return;

      this.app = initializeApp(cfg);
      this.auth = getAuth(this.app);
      this.db = cfg.firestoreDatabaseId
        ? getFirestore(this.app, cfg.firestoreDatabaseId)
        : getFirestore(this.app);
      this.ready = true;

      // Bağlantı testi (çevrimdışıysa sessizce yerel modda devam et)
      getDocFromServer(doc(this.db, 'test', 'connection')).catch(() => {});

      onAuthStateChanged(this.auth, async user => {
        this.currentUser = user;
        if (user) {
          AppState.session = {
            uid: user.uid,
            name: user.displayName || (user.email ? user.email.split('@')[0] : 'Trader'),
            email: user.email || '',
            emailVerified: Boolean(user.emailVerified),
            provider: user.providerData && user.providerData[0] ? user.providerData[0].providerId : 'password'
          };
          saveJSON(STORAGE_KEYS.SESSION, AppState.session);
          AppActions.renderHeaderAuth?.();
          AppActions.renderAuthPage?.();
          if (user.emailVerified) {
            await this.loadCloudData(user);
          }
        } else if (AppState.session && AppState.session.uid) {
          AppState.session = null;
          try { localStorage.removeItem(STORAGE_KEYS.SESSION); } catch {}
          AppActions.renderHeaderAuth?.();
          AppActions.renderAuthPage?.();
        }
      });
    } catch (err) {
      console.warn('Firebase başlatılamadı, yerel mod aktif:', err);
    }
  },

  isVerifiedSession() {
    return Boolean(this.ready && this.db && this.currentUser && this.currentUser.emailVerified);
  },

  async signInWithGoogle() {
    if (!this.ready || !this.auth) {
      throw new Error('Firebase yapılandırması yüklenemedi.');
    }
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    const cred = await signInWithPopup(this.auth, provider);
    return cred.user;
  },

  async signInWithEmail(email, password) {
    if (!this.ready || !this.auth) {
      throw new Error('Firebase yapılandırması yüklenemedi.');
    }
    const cred = await signInWithEmailAndPassword(this.auth, email, password);
    return cred.user;
  },

  async registerWithEmail(displayName, email, password) {
    if (!this.ready || !this.auth) {
      throw new Error('Firebase yapılandırması yüklenemedi.');
    }
    const cred = await createUserWithEmailAndPassword(this.auth, email, password);
    if (displayName) {
      await updateProfile(cred.user, { displayName: displayName.slice(0, 80) });
    }
    try {
      await sendEmailVerification(cred.user);
    } catch (e) {
      console.warn('Doğrulama e-postası gönderilemedi:', e);
    }
    return cred.user;
  },

  async resendVerification() {
    if (!this.currentUser) return false;
    await sendEmailVerification(this.currentUser);
    return true;
  },

  async refreshVerification() {
    if (!this.currentUser) return false;
    await reload(this.currentUser);
    if (AppState.session) {
      AppState.session.emailVerified = Boolean(this.currentUser.emailVerified);
      saveJSON(STORAGE_KEYS.SESSION, AppState.session);
    }
    AppActions.renderHeaderAuth?.();
    AppActions.renderAuthPage?.();
    if (this.currentUser.emailVerified) {
      await this.loadCloudData(this.currentUser);
      return true;
    }
    return false;
  },

  async signOutUser() {
    if (this.ready && this.auth && this.currentUser) {
      await signOut(this.auth);
    }
    this.currentUser = null;
    AppState.session = null;
    try { localStorage.removeItem(STORAGE_KEYS.SESSION); } catch {}
    AppActions.renderHeaderAuth?.();
    AppActions.renderAuthPage?.();
  },

  buildAccountPayload(uid, acc, forCreate) {
    const packedOrders = []
      .concat((acc.orders || []).map(o => sanitizeFirestoreObj({ ...o, recordType: 'pending' })))
      .concat((acc.history || []).map(h => sanitizeFirestoreObj({ ...h, recordType: 'closed' })))
      .slice(0, 100);
    const safePositions = (acc.positions || []).slice(0, 50).map(p => sanitizeFirestoreObj(p));
    const safeWatchlist = (acc.watchlist || DEFAULT_WATCHLIST).slice(0, 60).map(s => String(s).slice(0, 24));
    const safeName = String(acc.name || 'İşlem Hesabı').trim().slice(0, 60) || 'İşlem Hesabı';

    if (!forCreate) {
      return {
        name: safeName,
        balance: Math.max(0, Math.min(1000000000, Number(acc.balance) || 0)),
        positions: safePositions,
        orders: packedOrders,
        watchlist: safeWatchlist,
        updatedAt: serverTimestamp()
      };
    }
    const safeInit = Math.max(100, Math.min(100000000, Number(acc.initialBalance) || 10000));
    const safeBal = Math.max(0, Math.min(1000000000, Number(acc.balance) ?? safeInit));
    return {
      accountId: acc.accountId,
      ownerUid: uid,
      name: safeName,
      accountType: ['demo', 'prop', 'spot', 'futures'].includes(acc.accountType) ? acc.accountType : 'demo',
      currency: ['USD', 'TRY', 'EUR'].includes(acc.currency) ? acc.currency : 'USD',
      initialBalance: safeInit,
      balance: safeBal,
      positions: safePositions,
      orders: packedOrders,
      watchlist: safeWatchlist,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    };
  },

  unpackAccountDoc(data) {
    const allOrders = Array.isArray(data.orders) ? data.orders : [];
    const pending = [];
    const history = [];
    allOrders.forEach(item => {
      if (item && item.recordType === 'closed') {
        const copy = { ...item };
        delete copy.recordType;
        history.push(copy);
      } else if (item) {
        const copy = { ...item };
        delete copy.recordType;
        pending.push(copy);
      }
    });
    const initBal = Number(data.initialBalance) || 10000;
    const bal = Number(data.balance) ?? initBal;
    return {
      accountId: data.accountId,
      name: data.name || 'Portföy',
      accountType: data.accountType || 'demo',
      currency: data.currency || 'USD',
      initialBalance: initBal,
      balance: bal,
      positions: Array.isArray(data.positions) ? data.positions : [],
      orders: pending,
      history,
      peakEquity: Math.max(initBal, bal),
      maxDrawdown: 0,
      watchlist: Array.isArray(data.watchlist) && data.watchlist.length ? data.watchlist : [...DEFAULT_WATCHLIST],
      _cloudSynced: true
    };
  },

  async ensureProfile(user) {
    if (!this.isVerifiedSession()) return null;
    const profileRef = doc(this.db, 'users', user.uid, 'private', 'profile');
    try {
      const snap = await getDoc(profileRef);
      if (!snap.exists()) {
        const activeAccId = (AccountManager.getActive() || {}).accountId || 'acc_demo_default';
        const payload = {
          uid: user.uid,
          displayName: String(user.displayName || (user.email ? user.email.split('@')[0] : 'Trader')).slice(0, 80),
          email: String(user.email || 'user@apexchart.tr').slice(0, 160),
          activeAccountId: activeAccId,
          themePreference: AppState.theme === 'light' ? 'light' : 'dark',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        };
        await setDoc(profileRef, payload);
        return payload;
      }
      return snap.data();
    } catch (err) {
      this.handleFirestoreError(err, 'ensureProfile', profileRef.path);
      return null;
    }
  },

  async updateProfile(uid, patch) {
    if (!this.isVerifiedSession() || !uid) return;
    const allowed = {};
    if (patch.displayName) allowed.displayName = String(patch.displayName).slice(0, 80);
    if (patch.activeAccountId) allowed.activeAccountId = String(patch.activeAccountId);
    if (patch.themePreference === 'dark' || patch.themePreference === 'light') {
      allowed.themePreference = patch.themePreference;
    }
    if (!Object.keys(allowed).length) return;
    allowed.updatedAt = serverTimestamp();
    const profileRef = doc(this.db, 'users', uid, 'private', 'profile');
    try {
      await updateDoc(profileRef, allowed);
    } catch (err) {
      this.handleFirestoreError(err, 'updateProfile', profileRef.path);
    }
  },

  async saveAccount(uid, acc) {
    if (!this.isVerifiedSession() || !uid || !acc || !acc.accountId) return;
    const accRef = doc(this.db, 'users', uid, 'accounts', acc.accountId);
    try {
      if (!acc._cloudSynced) {
        await setDoc(accRef, this.buildAccountPayload(uid, acc, true));
        acc._cloudSynced = true;
        saveJSON(STORAGE_KEYS.ACCOUNTS, AppState.accounts);
      } else {
        const snap = await getDoc(accRef);
        if (!snap.exists()) {
          await setDoc(accRef, this.buildAccountPayload(uid, acc, true));
        } else {
          await updateDoc(accRef, this.buildAccountPayload(uid, acc, false));
        }
      }
    } catch (err) {
      this.handleFirestoreError(err, 'saveAccount', accRef.path);
    }
  },

  async deleteAccount(uid, accountId) {
    if (!this.isVerifiedSession() || !uid || !accountId) return;
    const accRef = doc(this.db, 'users', uid, 'accounts', accountId);
    try {
      await deleteDoc(accRef);
    } catch (err) {
      this.handleFirestoreError(err, 'deleteAccount', accRef.path);
    }
  },

  async saveWorkspace(uid, ws) {
    if (!this.isVerifiedSession() || !uid || !ws || !ws.id) return;
    const wsRef = doc(this.db, 'users', uid, 'workspaces', ws.id);
    const safeInds = (ws.indicators || []).slice(0, 12).map(s => String(s).slice(0, 24));
    const safeLayout = ['1', '2', '4'].includes(String(ws.layout)) ? String(ws.layout) : '1';
    try {
      const snap = await getDoc(wsRef);
      if (!snap.exists()) {
        await setDoc(wsRef, {
          workspaceId: ws.id,
          ownerUid: uid,
          name: String(ws.name || 'Supercharts').slice(0, 60),
          layout: safeLayout,
          symbol: String(ws.symbol || 'BTCUSDT').slice(0, 32),
          interval: String(ws.interval || '15m').slice(0, 16),
          indicators: safeInds,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        });
      } else {
        await updateDoc(wsRef, {
          name: String(ws.name || 'Supercharts').slice(0, 60),
          layout: safeLayout,
          symbol: String(ws.symbol || 'BTCUSDT').slice(0, 32),
          interval: String(ws.interval || '15m').slice(0, 16),
          indicators: safeInds,
          updatedAt: serverTimestamp()
        });
      }
    } catch (err) {
      this.handleFirestoreError(err, 'saveWorkspace', wsRef.path);
    }
  },

  async deleteWorkspace(uid, wsId) {
    if (!this.isVerifiedSession() || !uid || !wsId) return;
    try {
      await deleteDoc(doc(this.db, 'users', uid, 'workspaces', wsId));
    } catch (err) {
      this.handleFirestoreError(err, 'deleteWorkspace', wsId);
    }
  },

  scheduleActiveAccountSync() {
    if (!this.isVerifiedSession()) return;
    if (this.syncTimer) clearTimeout(this.syncTimer);
    this.syncTimer = setTimeout(() => {
      const acc = AccountManager.getActive();
      if (acc && this.currentUser) {
        this.saveAccount(this.currentUser.uid, acc);
      }
    }, 700);
  },

  scheduleChartStateSync() {
    if (!this.isVerifiedSession()) return;
    if (this.chartStateSyncTimer) clearTimeout(this.chartStateSyncTimer);
    this.chartStateSyncTimer = setTimeout(() => {
      if (this.currentUser) {
        this.saveChartState(this.currentUser.uid);
      }
    }, 900);
  },

  async saveChartState(uid) {
    if (!this.isVerifiedSession() || !uid) return;
    const stateRef = doc(this.db, 'users', uid, 'chartstates', 'default');
    const flatDrawings = [];
    const rawDraw = AppState.term.drawingsBySymbol || {};
    for (const [sym, arr] of Object.entries(rawDraw)) {
      if (!Array.isArray(arr) || !arr.length) continue;
      const cleanSym = String(sym).slice(0, 24);
      for (const d of arr) {
        if (flatDrawings.length >= 120) break;
        if (d && typeof d === 'object') {
          flatDrawings.push(sanitizeFirestoreObj({ ...d, _sym: cleanSym }));
        }
      }
      if (flatDrawings.length >= 120) break;
    }
    const safeAlerts = (AppActions.AlertsEngine.alerts || []).slice(0, 60).map(a => sanitizeFirestoreObj(a));
    const safeNotes = (AppState.prefs?.chartNotes || []).slice(0, 80).map(n => sanitizeFirestoreObj(n));
    const safeFormula = String(AppState.prefs?.customFormula || '').slice(0, 240);
    try {
      const snap = await getDoc(stateRef);
      if (!snap.exists()) {
        await setDoc(stateRef, {
          stateId: 'default',
          ownerUid: uid,
          drawings: flatDrawings,
          alerts: safeAlerts,
          notes: safeNotes,
          customFormula: safeFormula,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        });
      } else {
        await updateDoc(stateRef, {
          drawings: flatDrawings,
          alerts: safeAlerts,
          notes: safeNotes,
          customFormula: safeFormula,
          updatedAt: serverTimestamp()
        });
      }
    } catch (err) {
      this.handleFirestoreError(err, 'write', stateRef.path);
    }
  },

  async loadCloudData(user) {
    if (!this.isVerifiedSession() || !user) return;
    const uid = user.uid;
    try {
      const profile = await this.ensureProfile(user);
      if (profile && profile.themePreference && profile.themePreference !== AppState.theme) {
        AppActions.applyTheme?.(profile.themePreference, false);
      }

      // Hesapları çek (kurallara uygun ownerUid filtresi)
      const accQ = query(collection(this.db, 'users', uid, 'accounts'), where('ownerUid', '==', uid));
      const accSnap = await getDocs(accQ);
      if (accSnap.empty) {
        // Yerel hesapları buluta taşı
        for (const acc of AppState.accounts) {
          await this.saveAccount(uid, acc);
        }
      } else {
        const cloudAccounts = [];
        const cloudIds = new Set();
        accSnap.forEach(d => {
          const unpacked = this.unpackAccountDoc(d.data());
          cloudAccounts.push(unpacked);
          cloudIds.add(unpacked.accountId);
        });
        // Henüz buluta aktarılmamış yerel ekstra hesaplar varsa koru ve aktar
        for (const localAcc of AppState.accounts) {
          if (!cloudIds.has(localAcc.accountId) && !localAcc._cloudSynced) {
            await this.saveAccount(uid, localAcc);
            cloudAccounts.push(localAcc);
          }
        }
        AppState.accounts = cloudAccounts;
        const preferredId = (profile && profile.activeAccountId && cloudAccounts.some(a => a.accountId === profile.activeAccountId))
          ? profile.activeAccountId
          : cloudAccounts[0].accountId;
        AccountManager.loadAccountIntoBroker(preferredId, false);
      }

      // Çalışma alanlarını çek
      const wsQ = query(collection(this.db, 'users', uid, 'workspaces'), where('ownerUid', '==', uid));
      const wsSnap = await getDocs(wsQ);
      if (!wsSnap.empty) {
        const cloudWs = [];
        wsSnap.forEach(d => {
          const w = d.data();
          cloudWs.push({
            id: w.workspaceId,
            name: w.name,
            symbol: w.symbol,
            interval: w.interval,
            chartType: 'candlestick',
            layout: w.layout,
            indicators: w.indicators || ['sma20', 'volume'],
            panes: JSON.parse(JSON.stringify(DEFAULT_WORKSPACES[0].panes)),
            rightRailTab: 'watchlist',
            rightDockOpen: true
          });
        });
        const defaultIds = new Set(cloudWs.map(x => x.id));
        DEFAULT_WORKSPACES.forEach(dw => { if (!defaultIds.has(dw.id)) cloudWs.push(dw); });
        AppState.workspaces = cloudWs;
        saveJSON(STORAGE_KEYS.WORKSPACES, AppState.workspaces);
        AppActions.ChartTerminal.renderWorkspaceMenu();
      }

      // Grafik çizimleri, alarmlar, notlar ve özel formülü senkronize et
      try {
        const stateRef = doc(this.db, 'users', uid, 'chartstates', 'default');
        const stateSnap = await getDoc(stateRef);
        if (stateSnap.exists()) {
          const st = stateSnap.data();
          if (Array.isArray(st.drawings)) {
            const grouped = {};
            st.drawings.forEach(item => {
              if (!item || typeof item !== 'object') return;
              const sym = String(item._sym || 'BTCUSDT').slice(0, 24);
              const copy = { ...item };
              delete copy._sym;
              if (!grouped[sym]) grouped[sym] = [];
              grouped[sym].push(copy);
            });
            AppState.term.drawingsBySymbol = { ...AppState.term.drawingsBySymbol, ...grouped };
            saveJSON(STORAGE_KEYS.DRAWINGS, AppState.term.drawingsBySymbol);
          } else if (st.drawingsBySymbol && typeof st.drawingsBySymbol === 'object') {
            AppState.term.drawingsBySymbol = { ...AppState.term.drawingsBySymbol, ...st.drawingsBySymbol };
            saveJSON(STORAGE_KEYS.DRAWINGS, AppState.term.drawingsBySymbol);
          }
          if (Array.isArray(st.alerts) && st.alerts.length) {
            AppActions.AlertsEngine.alerts = st.alerts;
            saveJSON(STORAGE_KEYS.ALERTS, AppActions.AlertsEngine.alerts);
            AppActions.AlertsEngine.render();
          }
          if (Array.isArray(st.notes) && st.notes.length) {
            AppState.prefs.chartNotes = st.notes;
          } else if (Array.isArray(st.chartNotes) && st.chartNotes.length) {
            AppState.prefs.chartNotes = st.chartNotes;
          }
          if (typeof st.customFormula === 'string' && st.customFormula.trim()) {
            AppState.prefs.customFormula = st.customFormula.slice(0, 240);
          }
          savePrefs();
          if (AppState.route === 'chart') {
            AppActions.ChartTerminal.renderDrawings();
            AppActions.ChartTerminal.syncOverlayPriceLines();
          }
        } else {
          await this.saveChartState(uid);
        }
      } catch (stErr) {
        this.handleFirestoreError(stErr, 'get', `users/${uid}/chartstates/default`);
      }

      AppActions.renderHeaderAuth?.();
      AppActions.renderAuthPage?.();
    } catch (err) {
      this.handleFirestoreError(err, 'list', `users/${uid}`);
    }
  }
};

const AccountManager = {
  init() {
    let list = loadJSON(STORAGE_KEYS.ACCOUNTS, []);
    if (!Array.isArray(list) || !list.length) {
      const existingPaper = loadJSON(STORAGE_KEYS.PAPER, null);
      const existingWl = loadJSON(STORAGE_KEYS.WATCHLIST, [...DEFAULT_WATCHLIST]);
      const initBal = existingPaper && existingPaper.initialBalance ? existingPaper.initialBalance : 10000;
      list = [{
        accountId: 'acc_demo_default',
        name: 'Demo Paper',
        accountType: 'demo',
        currency: 'USD',
        initialBalance: initBal,
        balance: existingPaper ? existingPaper.balance : initBal,
        positions: existingPaper ? (existingPaper.positions || []) : [],
        orders: existingPaper ? (existingPaper.orders || []) : [],
        history: existingPaper ? (existingPaper.history || []) : [],
        peakEquity: existingPaper ? (existingPaper.peakEquity || initBal) : initBal,
        maxDrawdown: existingPaper ? (existingPaper.maxDrawdown || 0) : 0,
        watchlist: existingWl,
        _cloudSynced: false
      }];
      saveJSON(STORAGE_KEYS.ACCOUNTS, list);
    }
    AppState.accounts = list;
    const savedActive = localStorage.getItem(STORAGE_KEYS.ACTIVE_ACCOUNT);
    const activeId = (savedActive && list.some(a => a.accountId === savedActive)) ? savedActive : list[0].accountId;
    this.loadAccountIntoBroker(activeId, false);
  },

  getActive() {
    return AppState.accounts.find(a => a.accountId === AppState.activeAccountId) || AppState.accounts[0] || null;
  },

  loadAccountIntoBroker(accountId, syncProfile = true) {
    const acc = AppState.accounts.find(a => a.accountId === accountId) || AppState.accounts[0];
    if (!acc) return;
    AppState.activeAccountId = acc.accountId;
    try { localStorage.setItem(STORAGE_KEYS.ACTIVE_ACCOUNT, acc.accountId); } catch {}
    AppActions.PaperBroker.state = {
      balance: Number(acc.balance) ?? Number(acc.initialBalance) ?? 10000,
      initialBalance: Number(acc.initialBalance) || 10000,
      positions: Array.isArray(acc.positions) ? JSON.parse(JSON.stringify(acc.positions)) : [],
      orders: Array.isArray(acc.orders) ? JSON.parse(JSON.stringify(acc.orders)) : [],
      history: Array.isArray(acc.history) ? JSON.parse(JSON.stringify(acc.history)) : [],
      peakEquity: Number(acc.peakEquity) || Number(acc.balance) || 10000,
      maxDrawdown: Number(acc.maxDrawdown) || 0
    };
    saveJSON(STORAGE_KEYS.PAPER, AppActions.PaperBroker.state);
    AppState.watchlist = Array.isArray(acc.watchlist) && acc.watchlist.length ? [...acc.watchlist] : [...DEFAULT_WATCHLIST];
    saveJSON(STORAGE_KEYS.WATCHLIST, AppState.watchlist);

    this.updateTerminalChip();
    AppActions.renderHeaderAuth?.();
    if (AppState.route === 'chart') {
      AppActions.ChartTerminal.renderWatchlist();
      AppActions.ChartTerminal.syncOverlayPriceLines();
    }
    AppActions.PaperBroker.render();
    if (AppState.route === 'auth') AppActions.renderAuthPage?.();

    if (syncProfile && FirebaseBridge.isVerifiedSession() && FirebaseBridge.currentUser) {
      FirebaseBridge.updateProfile(FirebaseBridge.currentUser.uid, { activeAccountId: acc.accountId });
    }
  },

  syncActiveFromBroker(syncCloud = true) {
    const acc = this.getActive();
    if (!acc) return;
    acc.balance = AppActions.PaperBroker.state.balance;
    acc.positions = JSON.parse(JSON.stringify(AppActions.PaperBroker.state.positions || []));
    acc.orders = JSON.parse(JSON.stringify(AppActions.PaperBroker.state.orders || []));
    acc.history = JSON.parse(JSON.stringify(AppActions.PaperBroker.state.history || []));
    acc.peakEquity = AppActions.PaperBroker.state.peakEquity;
    acc.maxDrawdown = AppActions.PaperBroker.state.maxDrawdown;
    acc.watchlist = [...AppState.watchlist];
    saveJSON(STORAGE_KEYS.ACCOUNTS, AppState.accounts);
    this.updateTerminalChip();
    AppActions.renderHeaderAuth?.();
    if (syncCloud) {
      FirebaseBridge.scheduleActiveAccountSync();
    }
  },

  switchAccount(accountId) {
    if (accountId === AppState.activeAccountId) return;
    this.syncActiveFromBroker(false);
    this.loadAccountIntoBroker(accountId, true);
    const acc = this.getActive();
    if (acc) {
      showToast(`Aktif hesap değiştirildi: ${acc.name}`, 'info');
    }
  },

  async createAccount({ name, accountType, currency, initialBalance }) {
    this.syncActiveFromBroker(false);
    const cleanName = String(name || '').trim().slice(0, 60);
    if (!cleanName) {
      showToast('Lütfen geçerli bir hesap adı girin.', 'error');
      return null;
    }
    const safeBal = Math.max(100, Math.min(100000000, Number(initialBalance) || 10000));
    const newAcc = {
      accountId: 'acc_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
      name: cleanName,
      accountType: ['demo', 'prop', 'spot', 'futures'].includes(accountType) ? accountType : 'demo',
      currency: ['USD', 'TRY', 'EUR'].includes(currency) ? currency : 'USD',
      initialBalance: safeBal,
      balance: safeBal,
      positions: [],
      orders: [],
      history: [],
      peakEquity: safeBal,
      maxDrawdown: 0,
      watchlist: [...DEFAULT_WATCHLIST],
      _cloudSynced: false
    };
    AppState.accounts.push(newAcc);
    saveJSON(STORAGE_KEYS.ACCOUNTS, AppState.accounts);
    this.loadAccountIntoBroker(newAcc.accountId, true);

    if (FirebaseBridge.isVerifiedSession() && FirebaseBridge.currentUser) {
      await FirebaseBridge.saveAccount(FirebaseBridge.currentUser.uid, newAcc);
    }
    showToast(`"${cleanName}" işlem hesabı oluşturuldu.`, 'success');
    return newAcc;
  },

  async deleteAccount(accountId) {
    if (AppState.accounts.length <= 1) {
      showToast('En az bir aktif işlem hesabı bulunmalıdır.', 'error');
      return;
    }
    const target = AppState.accounts.find(a => a.accountId === accountId);
    if (!target) return;
    AppState.accounts = AppState.accounts.filter(a => a.accountId !== accountId);
    saveJSON(STORAGE_KEYS.ACCOUNTS, AppState.accounts);
    if (AppState.activeAccountId === accountId) {
      this.loadAccountIntoBroker(AppState.accounts[0].accountId, true);
    } else {
      AppActions.renderHeaderAuth?.();
      AppActions.renderAuthPage?.();
    }
    if (FirebaseBridge.isVerifiedSession() && FirebaseBridge.currentUser) {
      await FirebaseBridge.deleteAccount(FirebaseBridge.currentUser.uid, accountId);
    }
    showToast(`"${target.name}" hesabı silindi.`, 'info');
  },

  updateTerminalChip() {
    const acc = this.getActive();
    if (!acc) return;
    const chip = document.getElementById('term-account-chip');
    const badge = document.getElementById('term-acct-badge');
    const label = document.getElementById('term-acct-label');
    const sign = getCurrencySign(acc.currency);
    if (badge) badge.textContent = (acc.accountType || 'DEMO').toUpperCase();
    if (label) label.textContent = `${formatPrice(AppActions.PaperBroker.state.balance, 0)} ${sign}`;
    if (chip) chip.title = `${acc.name} (${(acc.accountType || 'demo').toUpperCase()}) — Hesap Değiştir`;
  }
};


export { FirebaseBridge, AccountManager };
