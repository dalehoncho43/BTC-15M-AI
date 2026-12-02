# BTC 15M Kalshi Tracker — Version 2

Upload `index.html`, `style.css`, and `app.js` to the root of your existing GitHub Pages repository, replacing the old files.

## What changed
- Pulls public BTC/USDT spot and 1-minute candles from Binance market-data endpoints.
- Attempts to load open `KXBTC15M` markets from Kalshi's public Trade API.
- Displays strike, countdown, public yes/no quotes, and a transparent experimental momentum score.
- Saves manually recorded predictions in this browser's localStorage and exports CSV.
- No automated trading or account access.

## Important
- Binance spot is only an indicator, not Kalshi's CF Benchmarks BRTI settlement index.
- The score is a heuristic, not a trained or calibrated AI model; percentages are experimental scores, not proven probabilities.
- Public API browser CORS/network restrictions may prevent data loading. The page will show an error instead of inventing prices.
- Journal data stays on the same browser/device. It is not a cloud database and predictions are not automatically graded yet.
- Cash-out references are simple illustrative 12% markups and exclude fees, spread, slippage and liquidity.
