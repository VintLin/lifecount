<p align="right">
  <strong>English</strong> · <a href="./README.zh-CN.md">简体中文</a>
</p>

<p align="center">
  <img src="./assets/readme/hero.svg" width="100%" alt="LifeCount: local-first life time visualization with day, week, month, and year grids, visual modes, and country presets">
</p>

<p align="center">
  <a href="https://vintlin.com/lifecount/"><img src="https://img.shields.io/badge/live-vintlin.com%2Flifecount-2563EB?style=flat-square" alt="Live Demo"></a>
  <img src="https://img.shields.io/badge/built_with-Astro-EA580C?style=flat-square" alt="Built with Astro">
  <img src="https://img.shields.io/badge/i18n-EN_%2F_%E4%B8%AD%E6%96%87-16A34A?style=flat-square" alt="Bilingual EN and Chinese">
</p>

**LifeCount** is a local-first web app that visualizes your life in **days, weeks, months, or years**, pairing clean time grids and live visual modes with personal milestones, a time budget, and 21 country reference timelines. Try it live at **[vintlin.com/lifecount](https://vintlin.com/lifecount/)**.

## Showcase

<p align="center">
  <a href="https://vintlin.com/lifecount/">
    <img src="./assets/readme/preview.png" width="100%" alt="LifeCount web app showing the language switcher, time unit selector, visual mode menu, and local-only birth date onboarding card">
  </a>
</p>

## Features

- **Four Time Scales**: Switch between day, week, month, and year grids with color-coded past stages, a highlighted present cell, and translucent future cells.
- **Immersive Visual Modes**: View your timeline as a Grid or switch to Hourglass, Candle, Daylight, Homebuilding, Tree, or Bamboo—with fullscreen, background pause, and reduced-motion support.
- **Personal Ledger, Time Budget & Important People**: Record your own life stages and dated events directly on the grid, estimate free time after sleep and work, and track remaining time overlap with family and loved ones.
- **21 Country Presets & Biographies**: Explore read-only social timelines across 7 countries (China, US, France, UK, Russia, Japan, India) or browse public biography timelines without touching your personal records.
- **Bilingual & Strictly Local**: Full English and Simplified Chinese UI stored in your browser with JSON backup/restore and URL parameter support—no accounts, no tracking, and no server writes.

## Quick Start

Install dependencies and start the local Astro development server:

```bash
npm install
npm run dev
```

Open `http://localhost:4321/lifecount/`. Run type checks, logic tests, production build, or deploy to GitHub Pages (`gh-pages` branch):

```bash
npm run check
npm run test:logic
npm run build
npm run deploy:pages
```

## Architecture & Docs

LifeCount is a static Astro site deployed to `https://vintlin.com/lifecount/` via GitHub Pages. All personal records live in browser storage with explicit URL query parameters taking temporary precedence.

- **Data & accuracy boundaries**: Strictly client-side and local-first—never reads or writes external account or task data. Retirement stages in country presets are simplified visual approximations rather than statutory pension advice (see [`docs/references/lifecount-retirement.md`](./docs/references/lifecount-retirement.md)).
- **Documentation**: [`GLOSSARY.md`](./GLOSSARY.md) · [`docs/references/lifecount-presets.md`](./docs/references/lifecount-presets.md) · [`docs/specs/lifecount-visual-modes.md`](./docs/specs/lifecount-visual-modes.md) · [`docs/specs/lifecount-personal-ledger-and-time-budget.md`](./docs/specs/lifecount-personal-ledger-and-time-budget.md).

## Star History

<a href="https://www.star-history.com/#VintLin/lifecount&Date">
 <picture>
   <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=VintLin/lifecount&type=Date&theme=dark" />
   <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/svg?repos=VintLin/lifecount&type=Date" />
   <img alt="Star History Chart" src="https://api.star-history.com/svg?repos=VintLin/lifecount&type=Date" />
 </picture>
</a>

## License

Public repository — see repository settings and source notices for usage terms.
