const PROXY = "https://btc-kalshi-proxy.nickwhitley43.workers.dev";

let market = null;
let candles = [];
let latestSignal = null;
let btc = 0;

const $ = id => document.getElementById(id);

const money = n =>
  n == null || !Number.isFinite(Number(n))
    ? "—"
    : "$" + Number(n).toLocaleString("en-US", {
        maximumFractionDigits: 2
      });

const cents = n =>
  n == null || !Number.isFinite(Number(n))
    ? "—"
    : (Number(n) * 100).toFixed(1) + "¢";

async function json(url) {
  const response = await fetch(url, {
    cache: "no-store"
  });

  if (!response.ok) {
    throw new Error("HTTP " + response.status);
  }

  return response.json();
}

/* ---------------- BTC ---------------- */

async function loadBTC() {
  /*
    /kraken has already been confirmed working
    on your Cloudflare Worker.
  */
  const priceData = await json(PROXY + "/kraken");

  btc = Number(
    priceData.price ||
    priceData.last ||
    priceData.ask
  );

  if (!Number.isFinite(btc)) {
    throw new Error("BTC price was not returned");
  }

  $("btc").textContent = money(btc);

  $("btcUpdated").textContent =
    "Updated " +
    new Date().toLocaleTimeString() +
    " · Live BTC feed";

    
     try {
    candles = await json(
      PROXY + "/binance/klines?symbol=BTCUSDT&interval=1m&limit=300"
    );

    if (!Array.isArray(candles)) {
      throw new Error("Invalid candle data");
    }

    candles = candles.map(c => ({
      t: Number(c[0]),
      o: Number(c[1]),
      h: Number(c[2]),
      l: Number(c[3]),
      c: Number(c[4]),
      v: Number(c[5])
    }));

    computeSignal();

  } catch (error) {
    candles = [];

    console.log("Candle feed unavailable:", error);

    $("signal").textContent = "AI PREDICTION: WAIT";
    $("signalUp").textContent = "—";
    $("signalDown").textContent = "—";
    $("tradeSignal").textContent = "WAIT";
    $("tradeReason").textContent =
      "BTC price connected, but candle data is unavailable.";
  }
}

/* ---------------- KALSHI ---------------- */

async function loadMarket() {
  const data = await json(
    PROXY +
    "/kalshi/markets?series_ticker=KXBTC15M&status=open&limit=100"
  );

  const markets = data.markets || [];

  const now = Date.now();

  market = markets.find(m => {
    const status =
      m.status === "active" ||
      m.status === "open";

    const closeTime = m.close_time
      ? new Date(m.close_time).getTime()
      : 0;

    return status && closeTime > now;
  });

  if (!market) {
    throw new Error("No open BTC 15-minute market found");
  }

  $("ticker").textContent =
    market.ticker || "KXBTC15M";

  $("marketTitle").textContent =
    market.title ||
    market.subtitle ||
    "Bitcoin 15-minute market";

  const strike =
    market.floor_strike ??
    market.strike_price ??
    market.strike ??
    null;

  $("strike").textContent =
    strike == null
      ? "Not posted yet"
      : money(strike);

  $("distance").textContent =
    strike == null
      ? "Distance from target: —"
      : `${((btc - strike) / strike * 100).toFixed(3)}% from target`;

  const yes = getQuote(market, "yes");
  const no = getQuote(market, "no");

  $("yesQuote").textContent = cents(yes);
  $("noQuote").textContent = cents(no);

  $("yesExit").textContent =
    yes == null
      ? "—"
      : cents(Math.min(0.99, yes * 1.12));

  $("noExit").textContent =
    no == null
      ? "—"
      : cents(Math.min(0.99, no * 1.12));

  $("closeAt").textContent =
    market.close_time
      ? "Closes " +
        new Date(market.close_time).toLocaleTimeString()
      : "Market close";

  $("record").disabled = !latestSignal;
}

function getQuote(market, side) {
  let value =
    market?.[side + "_ask_dollars"];

  if (
    value == null &&
    market?.[side + "_ask"] != null
  ) {
    value =
      Number(market[side + "_ask"]) / 100;
  }

  return value == null
    ? null
    : Number(value);
}

/* ---------------- SIGNAL ---------------- */

function computeSignal() {
  if (candles.length < 8) {
    latestSignal = null;

    $("signal").textContent =
      "AI PREDICTION: WAIT";

    $("signalUp").textContent = "—";
    $("signalDown").textContent = "—";

    $("tradeSignal").textContent = "WAIT";

    $("tradeReason").textContent =
      "Waiting for enough BTC candle data...";

    $("record").disabled = true;

    return;
  }

  const closes =
    candles.map(x => x.c);

  const last =
    closes[closes.length - 1];

  const ago =
    closes[closes.length - 6];

  const momentum =
    (last / ago - 1) * 100;

  const returns = [];

  for (let i = 1; i < closes.length; i++) {
    returns.push(
      (closes[i] / closes[i - 1] - 1) * 100
    );
  }

  const mean =
    returns.reduce(
      (a, b) => a + b,
      0
    ) / returns.length;

  const volatility =
    Math.sqrt(
      returns.reduce(
        (a, b) =>
          a + Math.pow(b - mean, 2),
        0
      ) / returns.length
    );

  const raw =
    Math.max(
      -1,
      Math.min(
        1,
        momentum /
        (Math.max(volatility, 0.003) * 3)
      )
    );

  const up =
    Math.round(
      (50 + raw * 18) * 10
    ) / 10;

  const down =
    100 - up;

  let call =
    "NO STRONG SIGNAL";

  if (up >= 55) {
    call = "UP";
  } else if (up <= 45) {
    call = "DOWN";
  }

  latestSignal = {
    call,
    up,
    down,
    momentum,
    volatility,
    ticker: market?.ticker || "",
    time: new Date().toISOString(),
    strike:
      market?.floor_strike ??
      market?.strike_price ??
      market?.strike ??
      null
  };

  $("signal").textContent =
    "AI PREDICTION: " + call;

  $("signalUp").textContent =
    up.toFixed(1) + "%";

  $("signalDown").textContent =
    down.toFixed(1) + "%";
$("signalMeta").textContent =
  `Momentum ${momentum >= 0 ? "+" : ""}${momentum.toFixed(3)}% · Volatility ${volatility.toFixed(3)}%`;
  $("tradeSignal").textContent =
    call;

  $("tradeReason").textContent =
    `5-minute momentum ${
      momentum >= 0 ? "+" : ""
    }${momentum.toFixed(3)}% · 1m volatility ${
      volatility.toFixed(3)
    }%. Experimental score, not calibrated probability.`;

  $("record").disabled = !market;
}

/* ---------------- COUNTDOWN ---------------- */

function countdown() {
  if (!market?.close_time) {
    $("countdown").textContent = "—";
    return;
  }

  const milliseconds =
    new Date(market.close_time).getTime() -
    Date.now();

  if (milliseconds <= 0) {
    $("countdown").textContent = "CLOSED";
    return;
  }

  const seconds =
    Math.floor(milliseconds / 1000);

  const minutes =
    Math.floor(seconds / 60);

  const remainingSeconds =
    seconds % 60;

  $("countdown").textContent =
    String(minutes).padStart(2, "0") +
    ":" +
    String(remainingSeconds).padStart(2, "0");
}

/* ---------------- JOURNAL ---------------- */

function journal() {
  const rows = JSON.parse(
    localStorage.getItem(
      "btc15m_journal"
    ) || "[]"
  );

  const graded =
    rows.filter(x => x.result);

  const wins =
    graded.filter(
      x => x.result === x.call
    ).length;

  $("nSignals").textContent =
    rows.length;

  $("nGraded").textContent =
    graded.length;

  $("nWins").textContent =
    wins;

  $("winRate").textContent =
    graded.length
      ? (
          wins /
          graded.length *
          100
        ).toFixed(1) + "%"
      : "—";

  $("journal").innerHTML =
    rows
      .slice()
      .reverse()
      .slice(0, 30)
      .map(x => `
        <tr>
          <td>${new Date(x.time).toLocaleTimeString()}</td>
          <td>${x.ticker}</td>
          <td>${x.call}</td>
          <td>${x.up.toFixed(1)}%</td>
          <td>${x.result || "Pending"}</td>
        </tr>
      `)
      .join("") ||
    `<tr>
      <td colspan="5">
        No predictions recorded yet.
      </td>
    </tr>`;
}

/* ---------------- BUTTONS ---------------- */

$("record").onclick = () => {
  if (!latestSignal || !market) return;

  const rows = JSON.parse(
    localStorage.getItem(
      "btc15m_journal"
    ) || "[]"
  );

  if (
    rows.some(
      x => x.ticker === latestSignal.ticker
    )
  ) {
    alert(
      "This market has already been recorded."
    );
    return;
  }

  rows.push({
    ...latestSignal,
    result: null
  });

  localStorage.setItem(
    "btc15m_journal",
    JSON.stringify(rows)
  );

  journal();
};

$("clear").onclick = () => {
  if (
    confirm(
      "Delete the prediction journal saved on this device?"
    )
  ) {
    localStorage.removeItem(
      "btc15m_journal"
    );

    journal();
  }
};

$("export").onclick = () => {
  const rows = JSON.parse(
    localStorage.getItem(
      "btc15m_journal"
    ) || "[]"
  );

  let csv =
    "time,ticker,call,up_probability,result,momentum\n";

  csv += rows
    .map(x =>
      [
        x.time,
        x.ticker,
        x.call,
        x.up,
        x.result || "",
        x.momentum
      ].join(",")
    )
    .join("\n");

  const a =
    document.createElement("a");

  a.href =
    URL.createObjectURL(
      new Blob([csv], {
        type: "text/csv"
      })
    );

  a.download =
    "btc15m-journal.csv";

  a.click();

  URL.revokeObjectURL(a.href);
};

/* ---------------- REFRESH ---------------- */

async function refresh() {
  $("status").textContent =
    "Connecting…";

  $("status").className =
    "pill warn";

  try {
    await loadBTC();

    try {
      await loadMarket();
    } catch (kalshiError) {
      console.log(
        "Kalshi feed error:",
        kalshiError
      );

      $("marketTitle").textContent =
        "Kalshi market unavailable";

      $("tradeReason").textContent =
        "BTC feed connected; waiting for Kalshi data.";
    }

    $("status").textContent =
      "Live data connected";

    $("status").className =
      "pill ok";

  } catch (error) {
    console.error(error);

    $("status").textContent =
      "Data connection issue";

    $("status").className =
      "pill warn";

    $("tradeReason").textContent =
      error.message ||
      "Unable to load BTC data.";
  }
}

/* ---------------- START ---------------- */

journal();
refresh();

setInterval(
  refresh,
  10000
);

setInterval(
  countdown,
  250
);
