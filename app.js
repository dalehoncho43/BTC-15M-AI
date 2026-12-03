```javascript
const $ = id => document.getElementById(id);

const PROXY = "https://btc-kalshi-proxy.nickwhitley43.workers.dev";

let market = null;
let candles = [];
let latestSignal = null;
let btc = 0;

const money = n =>
  n == null ? "—" :
  "$" + Number(n).toLocaleString("en-US", {
    maximumFractionDigits: 2
  });

const cents = n =>
  n == null ? "—" :
  (Number(n) * 100).toFixed(1) + "¢";

const fmtTime = s =>
  s ? new Date(s).toLocaleTimeString() : "—";

async function json(url) {
  const r = await fetch(url, {
    cache: "no-store"
  });

  if (!r.ok) {
    throw new Error("HTTP " + r.status);
  }

  return r.json();
}

function quote(m, side) {
  let v = m?.[side + "_ask_dollars"];

  if (v == null && m?.[side + "_ask"] != null) {
    v = Number(m[side + "_ask"]) / 100;
  }

  return v == null ? null : Number(v);
}

/* =========================
   BTC DATA
========================= */

async function loadBTC() {
  const [p, k] = await Promise.all([
    json(PROXY + "/binance/ticker/price?symbol=BTCUSDT"),
    json(PROXY + "/binance/klines?symbol=BTCUSDT&interval=1m&limit=30")
  ]);

  btc = Number(p.price);

  candles = Array.isArray(k)
    ? k.map(x => ({
        t: x[0],
        o: Number(x[1]),
        h: Number(x[2]),
        l: Number(x[3]),
        c: Number(x[4]),
        v: Number(x[5])
      }))
    : [];

  if ($("btc")) {
    $("btc").textContent = money(btc);
  }

  if ($("btcUpdated")) {
    $("btcUpdated").textContent =
      "Updated " +
      new Date().toLocaleTimeString() +
      " · Live BTC feed";
  }

  computeSignal();
}

/* =========================
   KALSHI DATA
========================= */

async function loadMarket() {
  const d = await json(
    PROXY +
    "/kalshi/markets?series_ticker=KXBTC15M&status=open&limit=100"
  );

  const arr = d.markets || [];

  market = arr.find(
    m => m.status === "active" || m.status === "open"
  );

  if (!market) {
    throw new Error("No open BTC 15-minute market found");
  }

  if ($("ticker")) {
    $("ticker").textContent =
      market.ticker || "KXBTC15M";
  }

  if ($("marketTitle")) {
    $("marketTitle").textContent =
      market.title ||
      market.subtitle ||
      "Bitcoin 15-minute market";
  }

  const strike =
    market.floor_strike ??
    market.strike_price ??
    null;

  if ($("strike")) {
    $("strike").textContent =
      strike == null ? "Not posted yet" : money(strike);
  }

  if ($("distance")) {
    $("distance").textContent =
      strike == null
        ? "Target not available"
        : `${((btc - strike) / strike * 100).toFixed(3)}% from target`;
  }

  const yes = quote(market, "yes");
  const no = quote(market, "no");

  if ($("yesQuote")) {
    $("yesQuote").textContent = cents(yes);
  }

  if ($("noQuote")) {
    $("noQuote").textContent = cents(no);
  }

  if ($("yesExit")) {
    $("yesExit").textContent =
      yes == null
        ? "—"
        : cents(Math.min(0.99, yes * 1.12));
  }

  if ($("noExit")) {
    $("noExit").textContent =
      no == null
        ? "—"
        : cents(Math.min(0.99, no * 1.12));
  }

  if ($("closeAt")) {
    $("closeAt").textContent =
      "Closes " + fmtTime(market.close_time);
  }

  if ($("record")) {
    $("record").disabled = !latestSignal;
  }
}

/* =========================
   EXPERIMENTAL SIGNAL
========================= */

function computeSignal() {
  if (candles.length < 8) {
    return;
  }

  const closes = candles.map(x => x.c);

  const last = closes[closes.length - 1];
  const ago = closes[closes.length - 6];

  const mom = (last / ago - 1) * 100;

  const returns = [];

  for (let i = 1; i < closes.length; i++) {
    returns.push(
      (closes[i] / closes[i - 1] - 1) * 100
    );
  }

  const mean =
    returns.reduce((a, b) => a + b, 0) /
    returns.length;

  const vol = Math.sqrt(
    returns.reduce(
      (a, b) => a + (b - mean) ** 2,
      0
    ) / returns.length
  );

  const raw = Math.max(
    -1,
    Math.min(
      1,
      mom / (Math.max(vol, 0.003) * 3)
    )
  );

  const up =
    Math.round((50 + raw * 18) * 10) / 10;

  const down = 100 - up;

  const call =
    up >= 55
      ? "UP"
      : up <= 45
        ? "DOWN"
        : "NO STRONG SIGNAL";

  latestSignal = {
    call,
    up,
    down,
    mom,
    vol,
    ticker: market?.ticker || "",
    time: new Date().toISOString(),
    strike: market?.floor_strike ?? null
  };

  /* Match the IDs in index.html */

  if ($("signal")) {
    $("signal").textContent =
      call === "NO STRONG SIGNAL"
        ? "AI PREDICTION: WAIT"
        : "AI PREDICTION: " + call;
  }

  if ($("signalUp")) {
    $("signalUp").textContent =
      up.toFixed(1) + "%";
  }

  if ($("signalDown")) {
    $("signalDown").textContent =
      down.toFixed(1) + "%";
  }

  if ($("signalMeta")) {
    $("signalMeta").textContent =
      `5-minute momentum ${mom >= 0 ? "+" : ""}${mom.toFixed(3)}% · ` +
      `1m volatility ${vol.toFixed(3)}%. ` +
      `Experimental score, not calibrated probability.`;
  }

  if ($("tradeSignal")) {
    $("tradeSignal").textContent =
      call === "NO STRONG SIGNAL"
        ? "WAIT"
        : call;
  }

  if ($("tradeReason")) {
    $("tradeReason").textContent =
      call === "NO STRONG SIGNAL"
        ? "No strong directional signal yet."
        : `Experimental ${call} signal based on recent BTC momentum and volatility.`;
  }

  if ($("record")) {
    $("record").disabled = !market;
  }
}

/* =========================
   COUNTDOWN
========================= */

function countdown() {
  if (!market?.close_time) {
    return;
  }

  const ms =
    new Date(market.close_time).getTime() -
    Date.now();

  if (ms <= 0) {
    if ($("countdown")) {
      $("countdown").textContent = "CLOSED";
    }
    return;
  }

  const s = Math.floor(ms / 1000);

  if ($("countdown")) {
    $("countdown").textContent =
      String(Math.floor(s / 60)).padStart(2, "0") +
      ":" +
      String(s % 60).padStart(2, "0");
  }
}

/* =========================
   JOURNAL
========================= */

function journal() {
  const rows =
    JSON.parse(
      localStorage.getItem("btc15m_journal") || "[]"
    );

  const graded =
    rows.filter(x => x.result);

  const wins =
    graded.filter(
      x => x.result === x.call
    ).length;

  if ($("nSignals")) {
    $("nSignals").textContent = rows.length;
  }

  if ($("nGraded")) {
    $("nGraded").textContent = graded.length;
  }

  if ($("nWins")) {
    $("nWins").textContent = wins;
  }

  if ($("winRate")) {
    $("winRate").textContent =
      graded.length
        ? (wins / graded.length * 100).toFixed(1) + "%"
        : "—";
  }

  if ($("journal")) {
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
            <td>${Number(x.up).toFixed(1)}%</td>
            <td>${x.result || "Pending"}</td>
          </tr>
        `)
        .join("") ||
      '<tr><td colspan="5">No predictions recorded yet.</td></tr>';
  }
}

if ($("record")) {
  $("record").onclick = () => {
    if (!latestSignal || !market) {
      return;
    }

    const rows =
      JSON.parse(
        localStorage.getItem("btc15m_journal") || "[]"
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
}

if ($("clear")) {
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
}

if ($("export")) {
  $("export").onclick = () => {
    const rows =
      JSON.parse(
        localStorage.getItem("btc15m_journal") || "[]"
      );

    let csv =
      "time,ticker,call,up_probability,result,momentum\n" +
      rows
        .map(x =>
          [
            x.time,
            x.ticker,
            x.call,
            x.up,
            x.result || "",
            x.mom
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
}

/* =========================
   MAIN REFRESH
========================= */

async function refresh() {
  try {
    if ($("status")) {
      $("status").textContent =
        "Connecting...";
      $("status").className =
        "pill warn";
    }

    await Promise.all([
      loadBTC(),
      loadMarket()
    ]);

    if ($("status")) {
      $("status").textContent =
        "Live data connected";
      $("status").className =
        "pill ok";
    }

  } catch (e) {

    console.error(e);

    if ($("status")) {
      $("status").textContent =
        "Data connection issue";
      $("status").className =
        "pill warn";
    }

    if ($("signalMeta")) {
      $("signalMeta").textContent =
        e.message +
        " — check the proxy/API connection.";
    }
  }
}

journal();
refresh();

setInterval(refresh, 10000);
setInterval(countdown, 250);
```
