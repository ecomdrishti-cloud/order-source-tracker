# Order Source Tracker

Shows where each Shopify order came from, and which banner, strip or popup its buyer clicked. It runs on GitHub alone: GitHub Actions collects the orders, and GitHub Pages shows the page.

**This repository is public. The order data is not readable.** It is locked with AES-256 before it is published, and only the full department link opens it. Never add keys, passwords, orders or customer details to this repository.

| File | What it is |
| --- | --- |
| `page.html` | The page people see |
| `core.mjs` | Reads orders, names their source, and locks the data |
| `update.mjs` | One update run |
| `.github/workflows/update.yml` | Runs the update every 5 minutes and publishes it |
| `banner-clicks.liquid` | Goes into the Shopify theme |
| `pictures.mjs` | Finds a picture for each clicked banner, keyword or link from the shop's public pages |
| `SETUP.md` | Installation and upkeep |
| `test/` | Tests and a preview with made-up numbers: run `python test/server.py`, then open http://localhost:8792 or http://localhost:8792/preview |
