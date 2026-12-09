<p align="right">
  <strong>English</strong> · <a href="./README.zh-CN.md">简体中文</a>
</p>

<p align="center">
  <img src="./assets/readme/hero.svg" width="100%" alt="LifeCount: read-only life time visualization with day/week/month/year grids, 21 country presets, and live hourglass mode">
</p>

<p align="center">
  <a href="https://vintlin.com/lifecount/"><img src="https://img.shields.io/badge/live-vintlin.com%2Flifecount-2563EB?style=flat-square" alt="Live Demo"></a>
  <img src="https://img.shields.io/badge/built_with-Astro-EA580C?style=flat-square" alt="Built with Astro">
  <img src="https://img.shields.io/badge/i18n-EN_%2F_%E4%B8%AD%E6%96%87-16A34A?style=flat-square" alt="Bilingual EN and Chinese">
</p>

A read-only life-time visualization web app supporting **day, week, month, and year** scales, bilingual English/Chinese UI, **21 curated life-stage presets across 7 countries**, and both **Grid** and **Hourglass** visual modes.

Live site: **[https://vintlin.com/lifecount/](https://vintlin.com/lifecount/)**

## Key Features

- **4 Time Units**: Switch seamlessly between day, week, month, and year grids.
- **21 Country Presets (7 Countries)**: Built-in representative life-stage timelines for China, the United States, France, the United Kingdom, Russia, Japan, and India (see [`docs/references/lifecount-presets.md`](./docs/references/lifecount-presets.md)).
- **Grid & Hourglass Dual Modes**:
  - **Grid**: Color-coded past, highlighted present, and muted translucent future cells by life stage.
  - **Hourglass**: Live second-level progress for your own birth date and target age, with fullscreen, background pause, and `prefers-reduced-motion` support (see [`docs/specs/lifecount-visual-modes.md`](./docs/specs/lifecount-visual-modes.md)).
- **Local-Only & URL-Driven**: Preferences persist in browser storage with explicit URL query parameters taking precedence; zero backend accounts or external data writes.

## Quick Start

```bash
npm install
npm run dev
```

Open `http://localhost:4321/lifecount/`.

### Build & Deploy

```bash
npm run check
npm run build
npm run deploy:pages
```

`npm run deploy:pages` validates, builds, and publishes `dist/` to the `gh-pages` branch served under `https://vintlin.com/lifecount/`.

## Notes & Boundaries

- Default birth date is `1995-01-01` with a target age of `85`.
- Retirement stages are simplified visual approximations, not statutory pension advice (see [`docs/references/lifecount-retirement.md`](./docs/references/lifecount-retirement.md)).

## Star History

<a href="https://www.star-history.com/#VintLin/lifecount&Date">
 <picture>
   <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=VintLin/lifecount&type=Date&theme=dark" />
   <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/svg?repos=VintLin/lifecount&type=Date" />
   <img alt="Star History Chart" src="https://api.star-history.com/svg?repos=VintLin/lifecount&type=Date" />
 </picture>
</a>
