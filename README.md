# backtest_software

Replay Desk is a local AUD/USD chart replay and strategy backtesting app. It supports a visual rule builder, a subset of Pine v6, and trade inspection on candlestick charts.

## Run on Windows

Install Node.js 24 and place your HistData Generic ASCII AUD/USD M1 ZIP archives in `HistData_M1/`. Keep the original archive filenames. Double-click `Start-Replay-Desk.cmd` or run `node replay.mjs` and open http://127.0.0.1:4173/workspace.

Run `node --test regression.test.mjs` for the engine checks. The archive integration test uses November 2026 AUD/USD data. Market data and local SQLite session files are excluded from this repository.
