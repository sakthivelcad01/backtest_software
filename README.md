# backtest_software

Replay Desk is a local AUD/USD chart replay and strategy backtesting app. It supports a visual rule builder, a subset of Pine v6, and trade inspection on candlestick charts.

## Run on Windows

Install Node.js 24. Select any of the nine synthetic instruments (AUDUSD, EURUSD, GBPUSD, NZDUSD, USDCAD, USDCHF, USDJPY, XAGUSD, XAUUSD) in manual replay or the strategy tester. Each includes 7,200 fictional one-minute candles for November 2–6, 2026. Reviewers can try manual replay and the strategy tester without downloading data. For historical prices, place your own supported HistData M1 ZIP archives with original filenames in HistData_M1/ beside market.mjs. Double-click `Start-Replay-Desk.cmd` or run `node replay.mjs` and open http://127.0.0.1:4173/workspace.

Run `node --test regression.test.mjs` for the engine checks. The worker test uses the bundled demo. Private market archives and local SQLite session files are excluded from this repository.
