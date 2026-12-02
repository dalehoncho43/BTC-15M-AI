# BTC 15M AI — Kalshi Tracker

This is a free static starter dashboard for a BTC 15-minute Up/Down paper-trading system.

## Current state
- Responsive dashboard
- BTC/target display
- 15-minute countdown
- AI UP/DOWN probability display
- Kalshi price/AI edge display
- Recommended cash-out target placeholder
- Historical wins/losses statistics
- Recent prediction table
- Paper-trading warning

## Production work still needed
1. Connect a live market-data/Kalshi backend.
2. Use the exact settlement reference for the contracts being tracked.
3. Store every prediction and outcome in a database.
4. Train/backtest the probability model on historical 15-minute windows.
5. Calculate entry, exit, fees, slippage and expected value.
6. Replace demo values with server-generated values.
7. Add authentication/rate limiting if the site is made public.

Do not treat the demo values as live predictions or guaranteed returns.
