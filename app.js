```javascript
const PROXY = "https://btc-kalshi-proxy.nickwhitley43.workers.dev";

const state = {
  btc: null,
  market: null,
  lastUpdate: null
};

// ---------- Helpers ----------

function $(id) {
  return document.getElementById(id);
}

function setText(id, value) {
  const el = $(id);
  if (el) el.textContent = value;
}

function money(value, decimals = 2) {
  if (!Number.isFinite(value)) return "—";
  return "$" + value.toLocaleString("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals
  });
}

function pct(value) {
  if (!Number.isFinite(value)) return "—";
  return value.toFixed(1) + "%";
}

// ---------- BTC DATA ----------

async function loadBTC() {
  try {
    const response = await fetch(
      `${PROXY}/binance/ticker/price?symbol=BTCUSDT`,
      {
        cache: "no-store"
      }
    );

    if (!response.ok) {
      throw new Error(`BTC HTTP ${response.status}`);
    }

    const data = await response.json();

    const price =
      Number(data.price) ||
      Number(data.last) ||
      Number(data.ask);

    if (!Number.isFinite(price)) {
      throw new Error("Invalid BTC price");
    }

    state.btc = price;
    state.lastUpdate = new Date();

    updateBTCDisplay();
    updateStatus("LIVE");

  } catch (error) {
    console.error("BTC feed error:", error);
    updateStatus("DATA CONNECTION ISSUE");
  }
}

function updateBTCDisplay() {
  if (!state.btc) return;

  // Try common IDs used by the page.
  setText("btc-price", money(state.btc));
  setText("btcPrice", money(state.btc));
  setText("spot-price", money(state.btc));
  setText("btcSpot", money(state.btc));
}

// ---------- KALSHI DATA ----------

async function loadKalshi() {
  try {
    const response = await fetch(
      `${PROXY}/kalshi`,
      {
        cache: "no-store"
      }
    );

    if (!response.ok) {
      throw new Error(`Kalshi HTTP ${response.status}`);
    }

    const data = await response.json();

    state.market = data;

    console.log("Kalshi data:", data);

    updateKalshiDisplay(data);

  } catch (error) {
    console.error("Kalshi feed error:", error);
  }
}

function updateKalshiDisplay(data) {
  // The exact Kalshi fields can vary.
  // Display anything available without crashing the page.

  const strike =
    Number(data.strike) ||
    Number(data.target) ||
    Number(data.floor_price);

  const yes =
    Number(data.yes) ||
    Number(data.yes_price) ||
    Number(data.yes_bid);

  const no =
    Number(data.no) ||
    Number(data.no_price) ||
    Number(data.no_bid);

  if (Number.isFinite(strike)) {
    setText("kalshi-strike", money(strike));
    setText("kalshiStrike", money(strike));
  }

  if (Number.isFinite(yes)) {
    setText("kalshi-yes", money(yes));
    setText("kalshiYes", money(yes));
  }

  if (Number.isFinite(no)) {
    setText("kalshi-no", money(no));
    setText("kalshiNo", money(no));
  }

  updateSignal();
}

// ---------- EXPERIMENTAL AI SIGNAL ----------

function updateSignal() {
  if (!state.btc) {
    setText("ai-prediction", "WAIT");
    setText("trade-signal", "WAIT");
    return;
  }

  /*
    Experimental momentum model.

    This is NOT a guaranteed prediction.
    It simply uses the current BTC price and
    recent observations to create a directional
    experimental signal.
  */

  if (!window.btcHistory) {
    window.btcHistory = [];
  }

  window.btcHistory.push({
    price: state.btc,
    time: Date.now()
  });

  // Keep the last 60 observations.
  if (window.btcHistory.length > 60) {
    window.btcHistory.shift();
  }

  if (window.btcHistory.length < 5) {
    setText("ai-prediction", "WAIT");
    setText("trade-signal", "WAIT");
    return;
  }

  const prices = window.btcHistory.map(x => x.price);

  const first = prices[0];
  const latest = prices[prices.length - 1];

  const changePct = ((latest - first) / first) * 100;

  let upProbability = 50;

  if (changePct > 0) {
    upProbability = Math.min(
      99,
      50 + Math.abs(changePct) * 20
    );
  } else if (changePct < 0) {
    upProbability = Math.max(
      1,
      50 - Math.abs(changePct) * 20
    );
  }

  const downProbability = 100 - upProbability;

  if (upProbability >= 99) {
    setText("ai-prediction", "UP");
    setText("trade-signal", "UP");
  } else if (downProbability >= 99) {
    setText("ai-prediction", "DOWN");
    setText("trade-signal", "DOWN");
  } else {
    setText("ai-prediction", "WAIT");
    setText("trade-signal", "WAIT");
  }

  setText("up-probability", pct(upProbability));
  setText("down-probability", pct(downProbability));

  calculateCashout(upProbability, downProbability);
}

// ---------- CASH-OUT REFERENCE ----------

function calculateCashout(upProbability, downProbability) {
  if (!state.btc) return;

  const upTarget = state.btc * 1.12;
  const downTarget = state.btc * 0.88;

  setText("up-exit", money(upTarget));
  setText("down-exit", money(downTarget));

  setText("up-exit-reference", money(upTarget));
  setText("down-exit-reference", money(downTarget));
}

// ---------- STATUS ----------

function updateStatus(status) {
  const possibleIds = [
    "connection-status",
    "status",
    "feed-status"
  ];

  for (const id of possibleIds) {
    const el = $(id);
    if (!el) continue;

    el.textContent = status;

    if (status === "LIVE") {
      el.classList.remove("error");
      el.classList.add("live");
    } else {
      el.classList.remove("live");
      el.classList.add("error");
    }
  }
}

// ---------- START ----------

async function refresh() {
  await loadBTC();
  await loadKalshi();
  updateSignal();
}

// Initial load
refresh();

// Refresh every 2.5 seconds
setInterval(refresh, 2500);
```
