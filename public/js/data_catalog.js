// ============================================================================
// ApexChart Data Catalogs & Economic Calendar Surprise Helpers
// Pure data & formatting logic extracted from index.html for maintainability.
// ============================================================================

export const CRYPTO_SYMBOLS = [
  { symbol: 'BTCUSDT', name: 'Bitcoin / Tether', exchange: 'BINANCE', basePrice: 64250, decimals: 2, volume: 2840000000, changePct: 1.84 },
  { symbol: 'ETHUSDT', name: 'Ethereum / Tether', exchange: 'BINANCE', basePrice: 1920, decimals: 2, volume: 1620000000, changePct: 1.42 },
  { symbol: 'SOLUSDT', name: 'Solana / Tether', exchange: 'BINANCE', basePrice: 82.4, decimals: 2, volume: 890000000, changePct: 3.41 },
  { symbol: 'BNBUSDT', name: 'BNB / Tether', exchange: 'BINANCE', basePrice: 598.4, decimals: 2, volume: 410000000, changePct: 0.74 },
  { symbol: 'XRPUSDT', name: 'XRP / Tether', exchange: 'BINANCE', basePrice: 1.425, decimals: 4, volume: 980000000, changePct: -1.15 },
  { symbol: 'AVAXUSDT', name: 'Avalanche / Tether', exchange: 'BINANCE', basePrice: 18.6, decimals: 2, volume: 215000000, changePct: 2.18 },
  { symbol: 'ADAUSDT', name: 'Cardano / Tether', exchange: 'BINANCE', basePrice: 0.425, decimals: 4, volume: 320000000, changePct: -1.61 },
  { symbol: 'DOGEUSDT', name: 'Dogecoin / Tether', exchange: 'BINANCE', basePrice: 0.165, decimals: 4, volume: 740000000, changePct: 2.65 },
  { symbol: 'LINKUSDT', name: 'Chainlink / Tether', exchange: 'BINANCE', basePrice: 12.8, decimals: 3, volume: 195000000, changePct: -0.82 },
  { symbol: 'DOTUSDT', name: 'Polkadot / Tether', exchange: 'BINANCE', basePrice: 4.15, decimals: 3, volume: 142000000, changePct: 1.15 }
];

export const SAMPLE_ASSETS = {
  stocks: [
    { symbol: 'AAPL', name: 'Apple Inc.', exchange: 'NASDAQ', price: 228.45, changePct: 1.42, high: 230.10, low: 225.80, volume: 48200000, decimals: 2 },
    { symbol: 'NVDA', name: 'NVIDIA Corp.', exchange: 'NASDAQ', price: 144.80, changePct: 3.76, high: 146.20, low: 140.50, volume: 62100000, decimals: 2 },
    { symbol: 'MSFT', name: 'Microsoft Corp.', exchange: 'NASDAQ', price: 421.30, changePct: 0.68, high: 423.90, low: 418.40, volume: 21900000, decimals: 2 },
    { symbol: 'TSLA', name: 'Tesla Inc.', exchange: 'NASDAQ', price: 332.15, changePct: -2.14, high: 341.00, low: 329.80, volume: 71500000, decimals: 2 },
    { symbol: 'NFLX', name: 'Netflix Inc.', exchange: 'NASDAQ', price: 892.40, changePct: 1.94, high: 898.00, low: 874.20, volume: 8400000, decimals: 2 },
    { symbol: 'JPM', name: 'JPMorgan Chase', exchange: 'NYSE', price: 242.60, changePct: 1.05, high: 244.10, low: 239.90, volume: 9400000, decimals: 2 },
    { symbol: 'KO', name: 'Coca-Cola Company', exchange: 'NYSE', price: 68.90, changePct: 0.42, high: 69.40, low: 68.15, volume: 11800000, decimals: 2 },
    { symbol: 'THYAO', name: 'Türk Hava Yolları', exchange: 'BIST', price: 294.50, changePct: 2.26, high: 297.00, low: 288.25, volume: 38400000, decimals: 2 },
    { symbol: 'ASELS', name: 'Aselsan Elektronik', exchange: 'BIST', price: 68.45, changePct: -0.94, high: 69.80, low: 67.90, volume: 24100000, decimals: 2 },
    { symbol: 'SHEL', name: 'Shell plc', exchange: 'LSE', price: 26.84, changePct: 0.45, high: 27.10, low: 26.55, volume: 12300000, decimals: 2 },
    { symbol: 'SAP', name: 'SAP SE', exchange: 'XETRA', price: 218.70, changePct: 1.88, high: 220.00, low: 215.40, volume: 4200000, decimals: 2 }
  ],
  forex: [
    { symbol: 'EURUSD', name: 'Euro / ABD Doları', exchange: 'FX', price: 1.0642, changePct: 0.24, high: 1.0675, low: 1.0608, volume: 185000000, decimals: 4 },
    { symbol: 'GBPUSD', name: 'İngiliz Sterlini / USD', exchange: 'FX', price: 1.2718, changePct: -0.18, high: 1.2755, low: 1.2690, volume: 112000000, decimals: 4 },
    { symbol: 'USDTRY', name: 'ABD Doları / Türk Lirası', exchange: 'FX', price: 34.4210, changePct: 0.12, high: 34.4850, low: 34.3600, volume: 94000000, decimals: 4 },
    { symbol: 'EURTRY', name: 'Euro / Türk Lirası', exchange: 'FX', price: 36.6310, changePct: 0.35, high: 36.7400, low: 36.4900, volume: 58000000, decimals: 4 },
    { symbol: 'USDJPY', name: 'ABD Doları / Japon Yeni', exchange: 'FX', price: 154.28, changePct: -0.62, high: 155.40, low: 153.85, volume: 146000000, decimals: 2 },
    { symbol: 'DXY', name: 'ABD Dolar Endeksi', exchange: 'ICE', price: 103.62, changePct: 0.48, high: 103.95, low: 102.90, volume: 128000000, decimals: 2 }
  ],
  indices: [
    { symbol: 'SPX', name: 'S&P 500', exchange: 'NYSE', price: 5918.25, changePct: 0.74, high: 5935.00, low: 5882.40, volume: 2100000000, decimals: 2 },
    { symbol: 'NDX', name: 'NASDAQ 100', exchange: 'NASDAQ', price: 20742.80, changePct: 1.18, high: 20810.00, low: 20540.00, volume: 1840000000, decimals: 2 },
    { symbol: 'XU100', name: 'BIST 100 Endeksi', exchange: 'BIST', price: 9482.60, changePct: 1.38, high: 9520.40, low: 9360.10, volume: 984000000, decimals: 2 },
    { symbol: 'NI225', name: 'Nikkei 225 Japonya', exchange: 'TSE', price: 39443.99, changePct: 0.71, high: 39620.00, low: 39110.00, volume: 640000000, decimals: 2 },
    { symbol: '000001', name: 'SSE Composite Çin', exchange: 'SSE', price: 3577.62, changePct: -0.28, high: 3598.40, low: 3560.10, volume: 810000000, decimals: 2 },
    { symbol: 'UKX', name: 'FTSE 100 Londra', exchange: 'LSE', price: 8112.40, changePct: -0.29, high: 8145.00, low: 8090.00, volume: 310000000, decimals: 2 },
    { symbol: 'DAX', name: 'DAX 40 Almanya', exchange: 'XETRA', price: 19245.10, changePct: -0.08, high: 19340.00, low: 19180.00, volume: 420000000, decimals: 2 },
    { symbol: 'PX1', name: 'CAC 40 Fransa', exchange: 'EURONEXT', price: 8140.63, changePct: 0.14, high: 8175.00, low: 8102.00, volume: 265000000, decimals: 2 }
  ],
  commodities: [
    { symbol: 'XAUUSD', name: 'Ons Altın / USD', exchange: 'COMEX', price: 2642.80, changePct: 0.96, high: 2655.40, low: 2618.20, volume: 184000000, decimals: 2 },
    { symbol: 'XAGUSD', name: 'Ons Gümüş / USD', exchange: 'COMEX', price: 31.18, changePct: 1.54, high: 31.65, low: 30.70, volume: 68000000, decimals: 2 },
    { symbol: 'USOIL', name: 'WTI Ham Petrol', exchange: 'NYMEX', price: 69.42, changePct: -1.42, high: 70.85, low: 68.90, volume: 325000000, decimals: 2 },
    { symbol: 'NGAS', name: 'Doğalgaz Spot', exchange: 'NYMEX', price: 2.984, changePct: 2.75, high: 3.040, low: 2.890, volume: 112000000, decimals: 3 }
  ],
  futures: [
    { symbol: 'CL1!', name: 'Ham Petrol WTI Vadeli', exchange: 'NYMEX', price: 69.85, changePct: -1.18, high: 71.10, low: 69.15, volume: 412000000, decimals: 2 },
    { symbol: 'NG1!', name: 'Doğalgaz Vadeli Kontrat', exchange: 'NYMEX', price: 3.025, changePct: 2.41, high: 3.090, low: 2.940, volume: 195000000, decimals: 3 },
    { symbol: 'GC1!', name: 'Altın Vadeli Kontrat', exchange: 'COMEX', price: 2651.40, changePct: 0.88, high: 2664.00, low: 2629.50, volume: 288000000, decimals: 2 },
    { symbol: 'HG1!', name: 'Bakır Vadeli Kontrat', exchange: 'COMEX', price: 4.185, changePct: 1.12, high: 4.220, low: 4.115, volume: 146000000, decimals: 3 }
  ],
  bonds: [
    { symbol: 'US10Y', name: 'ABD 10 Yıllık Hazine Tahvili', exchange: 'TVC', price: 4.412, changePct: 0.65, high: 4.445, low: 4.370, volume: 340000000, decimals: 3 },
    { symbol: 'META36', name: 'Meta Platforms 2036 Tahvil', exchange: 'TRACE', price: 4.86, changePct: -0.22, high: 4.91, low: 4.82, volume: 78000000, decimals: 2, spreadBps: 72 },
    { symbol: 'MSFT36', name: 'Microsoft Corp. 2036 Tahvil', exchange: 'TRACE', price: 4.58, changePct: -0.15, high: 4.62, low: 4.54, volume: 92000000, decimals: 2, spreadBps: 44 },
    { symbol: 'AAPL36', name: 'Apple Inc. 2036 Tahvil', exchange: 'TRACE', price: 4.64, changePct: 0.08, high: 4.68, low: 4.60, volume: 86000000, decimals: 2, spreadBps: 51 }
  ],
  etf: [
    { symbol: 'SPY', name: 'SPDR S&P 500 ETF Trust', exchange: 'NYSE', price: 590.45, changePct: 0.72, high: 592.10, low: 586.80, volume: 645000000, decimals: 2 },
    { symbol: 'QQQ', name: 'Invesco QQQ Trust (NDX)', exchange: 'NASDAQ', price: 504.20, changePct: 1.24, high: 506.40, low: 499.10, volume: 492000000, decimals: 2 },
    { symbol: 'IWM', name: 'iShares Russell 2000 ETF', exchange: 'NYSE', price: 229.15, changePct: -0.45, high: 231.20, low: 227.90, volume: 218000000, decimals: 2 }
  ]
};

export const EXCHANGES = [
  { id: 'BINANCE', name: 'Binance', country: 'Küresel · Kripto', hours: '7/24 Açık', isLive: true, desc: 'Dünyanın en yüksek hacimli spot kripto para borsası.' },
  { id: 'NASDAQ', name: 'NASDAQ', country: 'ABD · New York', hours: '16:30 – 23:00 TSI', isLive: false, desc: 'Teknoloji ve büyüme şirketlerinin ana hisse piyasası.' },
  { id: 'NYSE', name: 'NYSE', country: 'ABD · New York', hours: '16:30 – 23:00 TSI', isLive: false, desc: 'New York Menkul Kıymetler Borsası mavi çip endeks ve hisseleri.' },
  { id: 'BIST', name: 'Borsa İstanbul', country: 'Türkiye · İstanbul', hours: '10:00 – 18:10 TSI', isLive: false, desc: 'Türkiye sermaye piyasalarının ana hisse ve endeks borsası.' },
  { id: 'LSE', name: 'London Stock Exchange', country: 'Birleşik Krallık · Londra', hours: '11:00 – 19:30 TSI', isLive: false, desc: 'Avrupa ve küresel enerji/finans şirketleri piyasası.' },
  { id: 'XETRA', name: 'Deutsche Börse XETRA', country: 'Almanya · Frankfurt', hours: '11:00 – 19:30 TSI', isLive: false, desc: 'Avrupa sanayi ve teknoloji devlerinin elektronik işlem platformu.' }
];

export const IDEAS_AND_NEWS = [
  {
    id: 'idea-1',
    symbol: 'BTCUSDT',
    category: 'Kripto Analizi',
    source: 'Apex Araştırma',
    author: 'Kaan_Quant',
    time: '25 dk önce',
    comments: 34,
    boosts: 148,
    popularScore: 98,
    chartType: 'bull',
    title: 'Bitcoin kritik likidite bölgesinde hacim biriktiriyor',
    excerpt: '4 saatlik zaman diliminde EMA 21 dinamik desteği korunurken yüksek zaman dilimi kırılım bölgesinde alıcılar ağırlıkta.',
    body: 'Bitcoin son 4 saatlik mumlarda daralan bir volatilite sıkışması sergiliyor. Spot emir defterinde güncel fiyat bandı çevresinde güçlü bir alım kümesi oluştu. Kısa vadeli grafikte RSI 50 eşiği üzerinde tutunduğu sürece yukarı yönlü momentum korunabilir; olası geri çekilmelerde son dip bölgesi ana destek olarak izlenebilir.'
  },
  {
    id: 'idea-2',
    symbol: 'NVDA',
    category: 'ABD Hisseleri',
    source: 'Piyasa Masası',
    author: 'Macro_Desk',
    time: '1 saat önce',
    comments: 51,
    boosts: 214,
    popularScore: 100,
    chartType: 'breakout',
    title: 'Yarı iletken endeksinde bilanço öncesi pozisyonlanma hızlandı',
    excerpt: 'NASDAQ teknoloji ağırlıklı endekste kurumsal alımlar NVIDIA öncülüğünde direnç testini destekliyor.',
    body: 'Veri merkezi harcamalarına yönelik beklentiler yarı iletken hisselerinde oynaklığı yukarı taşıyor. NVDA tarafında günlük ortalamaların üzerindeki fiyatlama sürerken, yatırımcılar kısa vadeli 146$ direncinin hacimli kırılıp kırılmayacağını yakından izliyor.'
  },
  {
    id: 'idea-3',
    symbol: 'XU100',
    category: 'Borsa İstanbul',
    source: 'Yerel Piyasalar',
    author: 'BistPro_TR',
    time: '2 saat önce',
    comments: 29,
    boosts: 162,
    popularScore: 91,
    chartType: 'channel',
    title: 'BIST 100 endeksinde 9.400 puan üzerinde denge arayışı',
    excerpt: 'Havacılık ve savunma sanayi hisselerindeki para girişi endeksi gün içi dip seviyelerden yukarı taşıdı.',
    body: 'BIST 100 endeksi günün ilk yarısında test ettiği 9.360 puan desteğinden gelen tepki alımlarıyla 9.480 puan bandına yerleşti. Kısa vadeli görünümde 9.550 direnci aşılırsa yeni momentum dalgası oluşabilir.'
  },
  {
    id: 'idea-4',
    symbol: 'XAUUSD',
    category: 'Emtia',
    source: 'Makro Notlar',
    author: 'Altin_Strateji',
    time: '3 saat önce',
    comments: 18,
    boosts: 95,
    popularScore: 84,
    chartType: 'range',
    title: 'Ons altın jeopolitik talep ve reel faiz dengesinde 2.640$ bandında',
    excerpt: 'Merkez bankası rezerv talebi geri çekilmeleri sınırlarken kısa vadeli kanal direnci test ediliyor.',
    body: 'Ons altın haftalık bazda yükselen trend kanalının orta bandında dengeleniyor. Dolar endeksindeki yatay seyir kıymetli metallerde destekleyici zemin oluştururken 2.615$ seviyesi yakın destek konumunda.'
  },
  {
    id: 'idea-5',
    symbol: 'SOLUSDT',
    category: 'Altcoin Akışı',
    source: 'Zincir Üstü',
    author: 'SolanaAlpha',
    time: '4 saat önce',
    comments: 42,
    boosts: 187,
    popularScore: 95,
    chartType: 'bull',
    title: 'Solana ekosisteminde DEX hacmi haftalık ortalamanın üzerine çıktı',
    excerpt: 'SOL/USDT paritesinde ana talep bölgesinden gelen tepki alımları spot emir defterinde derinliği güçlendiriyor.',
    body: 'Solana ağındaki merkeziyetsiz borsa işlem hacimlerindeki artış, SOLUSDT paritesinin majör kripto paralar arasında pozitif ayrışmasını sağladı. Kısa vadeli grafikte VWAP üzeri kalıcılık trend devamlılığı açısından kritik.'
  },
  {
    id: 'idea-6',
    symbol: 'EURUSD',
    category: 'Döviz',
    source: 'FX Strateji',
    author: 'PipMaster_FX',
    time: '5 saat önce',
    comments: 15,
    boosts: 74,
    popularScore: 76,
    chartType: 'bear',
    title: 'EUR/USD paritesinde 1.0600 desteği sonrası tepki alımları izleniyor',
    excerpt: 'Avrupa ve ABD tahvil getirileri arasındaki makas paritede dar bant hareketini belirliyor.',
    body: 'EUR/USD paritesi 1.0600 ana destek bölgesinden aldığı tepkiyle 1.0640 civarında işlem görüyor. Veri takvimi öncesinde volatilitenin düşük kalması ve 1.0675 direncinin test edilmesi bekleniyor.'
  }
];

export const YIELD_CURVE = [
  { tenor: '1M', yield: 4.58 },
  { tenor: '3M', yield: 4.51 },
  { tenor: '6M', yield: 4.44 },
  { tenor: '1Y', yield: 4.29 },
  { tenor: '2Y', yield: 4.22 },
  { tenor: '5Y', yield: 4.28 },
  { tenor: '10Y', yield: 4.41 },
  { tenor: '30Y', yield: 4.62 }
];

export const FEATURED_IPOS = [
  { ticker: 'ANT', name: 'Anthropic AI', date: '18 Ara 2026', sector: 'Yapay Zeka', valuation: '61.5 Mr $', color: '#d97706', desc: 'Kurumsal yapay zeka güvenliği ve büyük dil modelleri geliştiricisi.' },
  { ticker: 'OPENAI', name: 'OpenAI Global', date: 'Beklenen 2027', sector: 'Yapay Zeka', valuation: '157 Mr $', color: '#10b981', desc: 'Üretken yapay zeka modelleri ve kurumsal API altyapısı lideri.' },
  { ticker: 'ANDURIL', name: 'Anduril Industries', date: 'Q1 2027', sector: 'Savunma Teknolojisi', valuation: '28.0 Mr $', color: '#475569', desc: 'Otonom savunma sistemleri ve Lattice yapay zeka yazılım platformu.' },
  { ticker: 'REVOLUT', name: 'Revolut Group', date: '14 Oca 2027', sector: 'Fintek', valuation: '45.0 Mr $', color: '#2563eb', desc: 'Çoklu para birimli dijital bankacılık ve küresel yatırım uygulaması.' },
  { ticker: 'STRIPE', name: 'Stripe Inc.', date: 'Q2 2027', sector: 'Ödeme Altyapısı', valuation: '70.0 Mr $', color: '#635bff', desc: 'İnternet ticareti için küresel ödeme işleme ve hazine altyapısı.' }
];

export const COMMUNITY_SCRIPTS = [
  { id: 'vpvr', badge: 'GÖSTERGE', title: 'VPVR Session POC & Value Area', author: 'ApexQuant', likes: '4.2B', desc: 'Görünür aralıktaki fiyat seviyelerinin hacim yoğunluğunu, POC ve VAH/VAL sınırlarını çizer.' },
  { id: 'bb', badge: 'GÖSTERGE', title: 'Bollinger Squeeze Pro (20, 2)', author: 'Volatilite_Lab', likes: '3.1B', desc: 'Sıkışma ve bant genişlemesi anlarını dinamik standart sapma kanallarıyla gösterir.' },
  { id: 'supertrend', badge: 'STRATEJİ', title: 'Supertrend Momentum Ribbon', author: 'TrendHunter_TR', likes: '5.6B', desc: 'ATR (10, 3) tabanlı dinamik takip stopu ve trend yön değişimi sinyalleri üretir.' },
  { id: 'vwap', badge: 'KÜTÜPHANE', title: 'Kurumsal Gün İçi VWAP Kanalı', author: 'OrderFlow_Desk', likes: '2.9B', desc: 'Seans içi hacim ağırlıklı ortalama fiyat seviyesini kurumsal maliyet referansı olarak izler.' }
];

export const TOP_STORIES = [
  { source: 'Reuters', time: '14 dk önce', symbol: 'NVDA', title: 'Yarı iletken talebi veri merkezi harcamalarıyla yıl sonu rekoruna yaklaşıyor' },
  { source: 'Bloomberg HT', time: '28 dk önce', symbol: 'XU100', title: 'Borsa İstanbul’da bankacılık ve ulaştırma hisseleri günü hacim artışıyla açtı' },
  { source: 'CoinDesk', time: '42 dk önce', symbol: 'BTCUSDT', title: 'Kurumsal spot Bitcoin ETF girişleri üst üste beşinci işlem gününde pozitif kaldı' },
  { source: 'WSJ', time: '1 saat önce', symbol: 'SPX', title: 'S&P 500 şirketlerinin kâr marjları üçüncü çeyrek beklentilerini yüzde 4 aştı' },
  { source: 'Financial Times', time: '1 saat önce', symbol: 'EURUSD', title: 'Avrupa Merkez Bankası yetkilileri veri odaklı faiz patikası mesajını yineledi' },
  { source: 'MarketWatch', time: '2 saat önce', symbol: 'US10Y', title: 'ABD 10 yıllık tahvil getirileri istihdam verisi öncesi %4.41 bandında dengelendi' },
  { source: 'Investing', time: '3 saat önce', symbol: 'CL1!', title: 'WTI ham petrol vadeli kontratları stok verileri sonrası 70 dolar eşiğinin altında' },
  { source: 'CNBC', time: '3 saat önce', symbol: 'AAPL', title: 'Apple tedarik zinciri güncellemeleri sonrası NASDAQ teknoloji endeksi öncülüğü aldı' },
  { source: 'FXStreet', time: '4 saat önce', symbol: 'XAUUSD', title: 'Ons altın merkez bankası alımları desteğiyle 2.640 dolar üzerinde tutunuyor' }
];

export const COUNTRIES_MACRO = [
  { flag: '🇹🇷', country: 'Türkiye', index: 'XU100', rate: '%45.00', cpi: '%42.10', gdp: '+%3.2', symbol: 'XU100' },
  { flag: '🇺🇸', country: 'ABD', index: 'SPX', rate: '%4.50', cpi: '%2.70', gdp: '+%2.8', symbol: 'SPX' },
  { flag: '🇩🇪', country: 'Almanya', index: 'DAX', rate: '%3.15', cpi: '%2.30', gdp: '+%0.9', symbol: 'DAX' },
  { flag: '🇬🇧', country: 'Birleşik Krallık', index: 'UKX', rate: '%4.75', cpi: '%2.60', gdp: '+%1.1', symbol: 'UKX' },
  { flag: '🇯🇵', country: 'Japonya', index: 'NI225', rate: '%0.25', cpi: '%2.50', gdp: '+%1.2', symbol: 'NI225' },
  { flag: '🇨🇳', country: 'Çin', index: '000001', rate: '%3.10', cpi: '%0.40', gdp: '+%4.8', symbol: '000001' }
];

export const ECONOMIC_CALENDAR = [
  { time: '10:00', currency: 'TRY', shortName: 'TCMB Faiz', impact: 'high', event: 'TCMB Para Politikası Kurulu Faiz Kararı', actual: '%45.00', forecast: '%45.00', previous: '%47.50' },
  { time: '13:00', currency: 'EUR', shortName: 'EUR TÜFE', impact: 'med', event: 'Euro Bölgesi Çekirdek TÜFE (Yıllık)', actual: '%2.3', forecast: '%2.4', previous: '%2.5' },
  { time: '16:30', currency: 'USD', shortName: 'ABD NFP', impact: 'high', event: 'ABD Tarım Dışı İstihdam (NFP)', actual: '227B', forecast: '205B', previous: '184B' },
  { time: '16:30', currency: 'USD', shortName: 'İşsizlik', impact: 'high', event: 'ABD İşsizlik Oranı', actual: '%4.1', forecast: '%4.2', previous: '%4.2' },
  { time: '18:00', currency: 'USD', shortName: 'ISM Hizmet', impact: 'med', event: 'ISM Hizmet Satın Alma Yöneticileri Endeksi', actual: '--', forecast: '55.5', previous: '54.8' },
  { time: '22:00', currency: 'USD', shortName: 'FOMC', impact: 'high', event: 'FOMC Toplantı Tutanakları', actual: '--', forecast: '--', previous: '--' }
];

function parseNumericToken(raw) {
  const str = String(raw || '').trim();
  if (!str || str === '--') return null;
  const num = parseFloat(str.replace(/[^0-9.-]/g, ''));
  if (!Number.isFinite(num)) return null;
  const hasPct = str.includes('%');
  const suffix = str.endsWith('B') ? 'B' : str.endsWith('M') ? 'M' : (hasPct ? '%' : '');
  const decMatch = str.match(/\.(\d+)/);
  const decimals = decMatch ? Math.min(2, decMatch[1].length) : 0;
  return { num, suffix, decimals };
}

/**
 * Computes numerical surprise delta between actual vs forecast AND forecast/actual vs previous.
 */
export function computeCalendarSurprise(ev) {
  const actualRaw = String(ev?.actual || '--').trim();
  const forecastRaw = String(ev?.forecast || '--').trim();
  const previousRaw = String(ev?.previous || '--').trim();
  const a = parseNumericToken(actualRaw);
  const f = parseNumericToken(forecastRaw);
  const p = parseNumericToken(previousRaw);

  const fmtDelta = (diff, ref) => {
    const sign = diff > 0 ? '+' : '';
    const dec = ref ? ref.decimals : 1;
    const valStr = Number.isInteger(diff) && dec === 0 ? String(diff) : diff.toFixed(dec);
    const suf = ref ? ref.suffix : '';
    return `${sign}${valStr}${suf}`;
  };

  let prevDeltaStr = '';
  if (a && p) {
    const pDiff = a.num - p.num;
    if (Math.abs(pDiff) >= 0.0001) prevDeltaStr = fmtDelta(pDiff, a);
  } else if (f && p) {
    const fpDiff = f.num - p.num;
    if (Math.abs(fpDiff) >= 0.0001) prevDeltaStr = fmtDelta(fpDiff, f);
  }

  if (actualRaw === '--') {
    return {
      status: 'pending',
      pillClass: 'pending',
      label: 'Bekleniyor',
      deltaText: prevDeltaStr ? `Önceki Δ ${prevDeltaStr}` : '',
      shortMarker: `${ev?.shortName || ev?.currency || 'VERİ'} ${ev?.forecast && ev.forecast !== '--' ? `(Bek:${ev.forecast})` : '(Bek)'}`
    };
  }

  if (a && f) {
    const diff = a.num - f.num;
    const ref = a.decimals >= f.decimals ? a : f;
    const diffStr = fmtDelta(diff, ref);
    if (Math.abs(diff) < 0.001) {
      return {
        status: 'inline',
        pillClass: 'inline',
        label: 'Paralel',
        deltaText: prevDeltaStr ? `Δ 0 · Önc: ${prevDeltaStr}` : 'Δ 0',
        shortMarker: `${ev?.shortName || ev?.currency || 'VERİ'} =`
      };
    }
    const isBeat = diff > 0;
    return {
      status: isBeat ? 'beat' : 'miss',
      pillClass: isBeat ? 'beat' : 'miss',
      label: `${isBeat ? 'Beklenti Üstü' : 'Beklenti Altı'} (${diffStr})`,
      deltaText: diffStr,
      prevDeltaText: prevDeltaStr,
      shortMarker: `${ev?.shortName || ev?.currency || 'VERİ'} ${diffStr}`
    };
  }

  return {
    status: 'released',
    pillClass: 'inline',
    label: 'Açıklandı',
    deltaText: prevDeltaStr,
    shortMarker: `${ev?.shortName || ev?.currency || 'VERİ'} ${actualRaw}`
  };
}
