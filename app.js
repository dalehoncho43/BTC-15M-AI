const PROXY = "https://btc-kalshi-proxy.nickwhitley43.workers.dev";
const JOURNAL_KEY = "btc15m_journal";

let market = null;
let candles = [];
let latestSignal = null;
let btc = 0;
let signalState = { ticker: "", call: "WAIT", smoothedScore: 50 };
let refreshBusy = false;

const $ = id => document.getElementById(id);

const money = n =>
  n == null || !Number.isFinite(Number(n))
    ? "—"
    : "$" + Number(n).toLocaleString("en-US", { maximumFractionDigits: 2 });

const cents = n =>
  n == null || !Number.isFinite(Number(n))
    ? "—"
    : (Number(n) * 100).toFixed(1) + "¢";

async function json(url) {
  const response = await fetch(url, { cache: "no-store" });
  if (!response.ok) throw new Error("HTTP " + response.status);
  return response.json();
}

function readJournal() {
  try {
    const rows = JSON.parse(localStorage.getItem(JOURNAL_KEY) || "[]");
    return Array.isArray(rows) ? rows : [];
  } catch (error) {
    console.warn("Journal could not be read:", error);
    return [];
  }
}

function saveJournal(rows) {
  try {
    localStorage.setItem(JOURNAL_KEY, JSON.stringify(rows));
    return true;
  } catch (error) {
    console.error("Journal could not be saved:", error);
    if ($("tradeReason")) {
      $("tradeReason").textContent =
        "Browser storage is full or unavailable. Export your journal and clear old records if needed.";
    }
    return false;
  }
}

/* ---------------- BTC DATA ---------------- */

async function loadBTC() {
  const priceData = await json(PROXY + "/kraken");
  btc = Number(priceData.price || priceData.last || priceData.ask);

  if (!Number.isFinite(btc)) {
    throw new Error("BTC price was not returned");
  }

  $("btc").textContent = money(btc);
  $("btcUpdated").textContent =
    "Updated " + new Date().toLocaleTimeString() + " · Kraken spot feed";

  const rawCandles = await json(
    PROXY + "/binance/klines?symbol=BTCUSDT&interval=1m&limit=300"
  );

  if (!Array.isArray(rawCandles)) {
    throw new Error("Invalid candle data");
  }

  candles = rawCandles.map(c => ({
    t: Number(c[0]),
    o: Number(c[1]),
    h: Number(c[2]),
    l: Number(c[3]),
    c: Number(c[4]),
    v: Number(c[5])
  })).filter(c =>
    Number.isFinite(c.t) &&
    Number.isFinite(c.c) &&
    c.c > 0 &&
    Number.isFinite(c.v)
  ).sort((a, b) => a.t - b.t);

  if (candles.length < 31) {
    throw new Error("Not enough valid BTC candles for multi-timeframe analysis");
  }

  computeSignal();
}

/* ---------------- KALSHI DISPLAY ONLY ---------------- */

async function loadMarket() {
  const data = await json(
    PROXY + "/kalshi/markets?series_ticker=KXBTC15M&status=open&limit=100"
  );

  const markets = data.markets || [];
  const now = Date.now();

  market = markets.find(m => {
    const status = m.status === "active" || m.status === "open";
    const closeTime = m.close_time
      ? new Date(m.close_time).getTime()
      : 0;

    return status && closeTime > now;
  }) || null;

  if (!market) {
    throw new Error("No open BTC 15-minute market found");
  }

  $("ticker").textContent = market.ticker || "KXBTC15M";
  $("marketTitle").textContent =
    market.title || market.subtitle || "Bitcoin 15-minute market";

  const strike =
    market.floor_strike ??
    market.strike_price ??
    market.strike ??
    null;

  $("strike").textContent =
    strike == null ? "Not posted yet" : money(strike);

  $("distance").textContent = strike == null
    ? "Distance from target: —"
    : `${((btc - Number(strike)) / Number(strike) * 100).toFixed(3)}% from target`;

  const yes = getQuote(market, "yes");
  const no = getQuote(market, "no");

  $("yesQuote").textContent = cents(yes);
  $("noQuote").textContent = cents(no);

  $("yesExit").textContent =
    yes == null ? "—" : cents(Math.min(0.99, yes * 1.12));

  $("noExit").textContent =
    no == null ? "—" : cents(Math.min(0.99, no * 1.12));

  $("closeAt").textContent = market.close_time
    ? "Closes " + new Date(market.close_time).toLocaleTimeString()
    : "Market close";

  // Market ticker is used only as the journal key, not as a model input.
  if (signalState.ticker !== (market.ticker || "")) {
    signalState = {
      ticker: market.ticker || "",
      call: "WAIT",
      smoothedScore: 50
    };
  }

  if (candles.length >= 31) {
    computeSignal();

    if (latestSignal) {
      latestSignal.ticker = market.ticker || "";
      autoRecordSignal(latestSignal);
    }
  }
}

function getQuote(sourceMarket, side) {
  let value = sourceMarket?.[side + "_ask_dollars"];

  if (value == null && sourceMarket?.[side + "_ask"] != null) {
    value = Number(sourceMarket[side + "_ask"]) / 100;
  }

  return value == null ? null : Number(value);
}

/* ---------------- INDICATORS ---------------- */

function pctChange(values, lookback) {
  if (values.length <= lookback) return null;

  const start = values[values.length - 1 - lookback];
  const end = values[values.length - 1];

  return start ? (end / start - 1) * 100 : null;
}

function ema(values, period) {
  if (values.length < period) return null;

  const multiplier = 2 / (period + 1);

  let result =
    values.slice(0, period).reduce((a, b) => a + b, 0) / period;

  for (let i = period; i < values.length; i++) {
    result = (values[i] - result) * multiplier + result;
  }

  return result;
}

function calculateRSI(values, period = 14) {
  if (values.length <= period) return null;

  let gains = 0;
  let losses = 0;

  for (let i = values.length - period; i < values.length; i++) {
    const change = values[i] - values[i - 1];

    if (change > 0) gains += change;
    else losses -= change;
  }

  if (losses === 0) {
    return gains === 0 ? 50 : 100;
  }

  const rs = (gains / period) / (losses / period);

  return 100 - 100 / (1 + rs);
}

function standardDeviation(values) {
  if (values.length < 2) return 0;

  const mean =
    values.reduce((a, b) => a + b, 0) / values.length;

  const variance =
    values.reduce(
      (sum, value) => sum + Math.pow(value - mean, 2),
      0
    ) / values.length;

  return Math.sqrt(variance);
}

function calculateIndicators() {
  const closes = candles.map(c => c.c);
  const volumes = candles.map(c => c.v);

  const returns = [];

  for (let i = 1; i < closes.length; i++) {
    returns.push(
      (closes[i] / closes[i - 1] - 1) * 100
    );
  }

  const recentReturns = returns.slice(-30);
  const volatility = standardDeviation(recentReturns);

  const recentVolumes = volumes.slice(-21, -1);

  const avgVolume =
    recentVolumes.reduce((a, b) => a + b, 0) /
    Math.max(1, recentVolumes.length);

  const volumeRatio =
    avgVolume > 0
      ? volumes[volumes.length - 1] / avgVolume
      : 1;

  const ema9 = ema(closes.slice(-60), 9);
  const ema21 = ema(closes.slice(-60), 21);
  const rsi = calculateRSI(closes, 14);

  return {
    price: closes[closes.length - 1],
    momentum1m: pctChange(closes, 1),
    momentum5m: pctChange(closes, 5),
    momentum15m: pctChange(closes, 15),
    momentum30m: pctChange(closes, 30),
    rsi,
    ema9,
    ema21,
    emaSpread:
      ema9 && ema21
        ? (ema9 / ema21 - 1) * 100
        : 0,
    volatility,
    volumeRatio,
    candleCount: candles.length,
    lastCandleTime: candles[candles.length - 1].t
  };
}

/* ---------------- SIGNAL ENGINE ---------------- */

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function computeSignal() {
  if (candles.length < 31) {
    latestSignal = null;

    $("signal").textContent = "AI PREDICTION: WAIT";
    $("signalUp").textContent = "—";
    $("signalDown").textContent = "—";
    $("tradeSignal").textContent = "WAIT";

    $("tradeReason").textContent =
      "Waiting for at least 31 valid BTC candles...";

    return;
  }

  const indicators = calculateIndicators();

  const {
    momentum1m,
    momentum5m,
    momentum15m,
    momentum30m,
    rsi,
    emaSpread,
    volatility,
    volumeRatio
  } = indicators;

  // Normalize each input so one unusually large move cannot dominate.
  const m1 = clamp(momentum1m / 0.08, -1, 1);
  const m5 = clamp(momentum5m / 0.20, -1, 1);
  const m15 = clamp(momentum15m / 0.40, -1, 1);
  const m30 = clamp(momentum30m / 0.65, -1, 1);

  const emaTrend = clamp(emaSpread / 0.20, -1, 1);

  const rsiTrend =
    rsi == null
      ? 0
      : clamp((rsi - 50) / 20, -1, 1);

  const volumeConfirm =
    clamp((volumeRatio - 1) / 2, -0.5, 0.5);

  // Weighted directional score, not a statistically calibrated probability.
  const rawScore =
    m1 * 0.08 +
    m5 * 0.22 +
    m15 * 0.25 +
    m30 * 0.20 +
    emaTrend * 0.15 +
    rsiTrend * 0.08 +
    volumeConfirm * 0.02;

  const ticker = market?.ticker || "NO_MARKET";

  if (signalState.ticker !== ticker) {
    signalState = {
      ticker,
      call: "WAIT",
      smoothedScore: 50
    };
  }

  const rawPercent =
    50 + clamp(rawScore, -1, 1) * 18;

  signalState.smoothedScore =
    signalState.smoothedScore * 0.65 +
    rawPercent * 0.35;

  const up =
    Math.round(signalState.smoothedScore * 10) / 10;

  const down =
    Math.round((100 - up) * 10) / 10;

  // Hysteresis: require a stronger move to reverse an existing call.
  let call = signalState.call;

  if (call === "UP") {
    if (up <= 47) call = "DOWN";
  } else if (call === "DOWN") {
    if (up >= 53) call = "UP";
  } else {
    if (up >= 55) call = "UP";
    else if (up <= 45) call = "DOWN";
  }

  signalState.call = call;

  const directionStrength = Math.abs(up - 50);
  const signalLabel = call === "WAIT" ? "WAIT" : call;

  latestSignal = {
    call: signalLabel,
    up,
    down,
    rawScore,
    momentum: momentum5m,
    volatility,
    ticker: market?.ticker || "",
    time: new Date().toISOString(),
    btc: indicators.price,
    indicators,
    strength: directionStrength
  };

  $("signal").textContent =
    "AI PREDICTION: " + signalLabel;

  $("signalUp").textContent = up.toFixed(1) + "%";
  $("signalDown").textContent = down.toFixed(1) + "%";

  $("signalMeta").textContent =
    `1m ${formatPct(momentum1m)} · 5m ${formatPct(momentum5m)} · 15m ${formatPct(momentum15m)} · 30m ${formatPct(momentum30m)} · RSI ${rsi == null ? "—" : rsi.toFixed(1)}`;

  $("tradeSignal").textContent = signalLabel;

  $("tradeReason").textContent =
    `EMA trend ${formatPct(emaSpread)} · Volume ${volumeRatio.toFixed(2)}× average · 1m volatility ${volatility.toFixed(3)}%. Smoothed experimental score; not a calibrated probability.`;
}

function formatPct(value) {
  if (value == null || !Number.isFinite(value)) return "—";

  return (value >= 0 ? "+" : "") + value.toFixed(3) + "%";
}

/* ---------------- AUTOMATIC PAPER JOURNAL ---------------- */

let gradingBusy = false;

async function gradePendingPredictions() {
  if (gradingBusy) return;

  gradingBusy = true;

  try {
    const rows = readJournal();
    let changed = false;

    for (const row of rows.slice(-30)) {
  console.log("Checking prediction:", row.ticker, row.result);
      if (row.result || !row.ticker) continue;

      const data = await json(
        PROXY + "/kalshi/market?ticker=" +
        encodeURIComponent(row.ticker)
      );

      const result = data.market?.result;
      const status = data.market?.status;

      if (!["determined", "finalized", "settled"].includes(status) || !["yes", "no"].includes(result)) {
        continue;
      }

      const outcome = result === "yes" ? "UP" : "DOWN";

      row.settlementOutcome = outcome;
      row.result = row.originalCall === outcome ? "WIN" : "LOSS";

      changed = true;
    }

    if (changed) {
      saveJournal(rows);
      journal();
    }
  } catch (error) {
    console.warn("Prediction grading check failed:", error);
  } finally {
    gradingBusy = false;
  }
}
function autoRecordSignal(signal) {
  if (!signal || !signal.ticker || !["UP", "DOWN"].includes(signal.call)) {
    return;
  }

  const rows = readJournal();

  let row = rows.find(item => item.ticker === signal.ticker);

  const snapshot = {
    time: signal.time,
    call: signal.call,
    up: signal.up,
    down: signal.down,
    btc: signal.btc,
    momentum1m: signal.indicators.momentum1m,
    momentum5m: signal.indicators.momentum5m,
    momentum15m: signal.indicators.momentum15m,
    momentum30m: signal.indicators.momentum30m,
    rsi: signal.indicators.rsi,
    emaSpread: signal.indicators.emaSpread,
    volumeRatio: signal.indicators.volumeRatio
  };

  if (!row) {
    row = {
      ticker: signal.ticker,
      time: signal.time,
      call: signal.call,
      originalCall: signal.call,
      up: signal.up,
      down: signal.down,
      btc: signal.btc,
      result: null,
      history: [snapshot],
      lastUpdated: signal.time
    };

    rows.push(row);
  } else {
    if (!Array.isArray(row.history)) {
      row.history = [];
    }

    const last = row.history[row.history.length - 1];
    const changed = !last || last.call !== snapshot.call;

    if (changed) {
      row.history.push(snapshot);
    }

    row.call = signal.call;
    row.up = signal.up;
    row.down = signal.down;
    row.btc = signal.btc;
    row.lastUpdated = signal.time;
  }

  // Keep a bounded local journal to avoid unbounded browser storage growth.
  const trimmed = rows.slice(-1000);

  if (saveJournal(trimmed)) {
    journal();
  }
}

function journal() {
  const rows = readJournal();

  const graded = rows.filter(
    x => x.result === "WIN" || x.result === "LOSS"
  );

  const wins = graded.filter(
    x => x.result === "WIN"
  ).length;

  $("nSignals").textContent = rows.length;
  $("nGraded").textContent = graded.length;
  $("nWins").textContent = wins;

  $("winRate").textContent = graded.length
    ? (wins / graded.length * 100).toFixed(1) + "%"
    : "—";

  $("journal").innerHTML = rows
    .slice()
    .reverse()
    .slice(0, 30)
    .map(x => {
      const time = new Date(x.time).toLocaleTimeString();
      const original = x.originalCall || x.call || "—";
      const latest = x.call || original;
      const updates = Array.isArray(x.history)
        ? x.history.length
        : 1;

      return `<tr>
        <td>${escapeHTML(time)}</td>
        <td>${escapeHTML(x.ticker || "—")}</td>
        <td>${escapeHTML(original)}${latest !== original ? ` → ${escapeHTML(latest)}` : ""}</td>
        <td>${Number.isFinite(Number(x.up)) ? Number(x.up).toFixed(1) + "%" : "—"}</td>
        <td>${escapeHTML(x.result || "Pending")} · ${updates} log${updates === 1 ? "" : "s"}</td>
      </tr>`;
    })
    .join("") ||
    `<tr><td colspan="5">No qualifying predictions recorded yet.</td></tr>`;
}

function escapeHTML(value) {
  return String(value).replace(/[&<>"']/g, character => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[character]));
}

/* ---------------- COUNTDOWN ---------------- */

function countdown() {
  if (!market?.close_time) {
    $("countdown").textContent = "—";
    return;
  }

  const milliseconds =
    new Date(market.close_time).getTime() - Date.now();

  if (milliseconds <= 0) {
    $("countdown").textContent = "CLOSED";
    return;
  }

  const seconds = Math.floor(milliseconds / 1000);

  $("countdown").textContent =
    String(Math.floor(seconds / 60)).padStart(2, "0") +
    ":" +
    String(seconds % 60).padStart(2, "0");
}

/* ---------------- BUTTONS ---------------- */

// Manual recording remains available as a fallback.
$("record").onclick = () => {
  if (!latestSignal || !market) return;

  autoRecordSignal(latestSignal);

  alert("This market's qualifying signal is already tracked automatically.");
};

$("clear").onclick = () => {
  if (confirm("Delete the prediction journal saved on this device?")) {
    localStorage.removeItem(JOURNAL_KEY);
    journal();
  }
};

$("export").onclick = () => {
  const rows = readJournal();

  const columns = [
    "ticker",
    "time",
    "originalCall",
    "latestCall",
    "up",
    "down",
    "btc",
    "result",
    "history"
  ];

  const csvCell = value =>
    '"' + String(value ?? "").replace(/"/g, '""') + '"';

  const csv = [
    columns.join(","),
    ...rows.map(row =>
      columns.map(key => {
        if (key === "latestCall") return csvCell(row.call);
        if (key === "history") return csvCell(JSON.stringify(row.history || []));
        return csvCell(row[key]);
      }).join(",")
    )
  ].join("\n");

  const blobURL = URL.createObjectURL(
    new Blob([csv], { type: "text/csv;charset=utf-8" })
  );

  const anchor = document.createElement("a");
  anchor.href = blobURL;
  anchor.download = "btc15m-journal.csv";
  anchor.click();

  setTimeout(() => URL.revokeObjectURL(blobURL), 1000);
};

/* ---------------- REFRESH ---------------- */

async function refresh() {
  if (refreshBusy) return;

  refreshBusy = true;

  $("status").textContent = "Connecting…";
  $("status").className = "pill warn";

  try {
    await loadBTC();
    await gradePendingPredictions();
    
    try {
      await loadMarket();

      $("status").textContent =
        `Live BTC · ${candles.length} candles`;

      $("status").className = "pill ok";
    } catch (kalshiError) {
      console.warn("Market display feed unavailable:", kalshiError);

      market = null;

      $("marketTitle").textContent =
        "Kalshi market unavailable";

      $("tradeReason").textContent =
        "BTC analysis is running; market identifier display is unavailable. No Kalshi market data is used in the BTC indicator calculations.";

      $("status").textContent =
        "BTC live · market unavailable";

      $("status").className = "pill warn";
    }
  } catch (error) {
    console.error(error);

    $("status").textContent = "Data connection issue";
    $("status").className = "pill warn";

    $("tradeReason").textContent =
      error.message || "Unable to load BTC data.";

    $("signal").textContent = "AI PREDICTION: WAIT";
  } finally {
    refreshBusy = false;
  }
}

/* ---------------- START ---------------- */

journal();
refresh();

setInterval(refresh, 10000);
setInterval(countdown, 250);
