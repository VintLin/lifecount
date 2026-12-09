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

A read-only life-time visualization web app supporting **day, week, month, and year** scales, bilingual English/Chinese UI, **21 curated life-stage presets across 7 countries**, and both **Grid** and **Hourglass** visual modes. Live at **[vintlin.com/lifecount](https://vintlin.com/lifecount/)**.

## Overview

| Capability | Description |
| :--- | :--- |
| **4 Time Scales** | Switch seamlessly between day, week, month, and year grids with color-coded past, highlighted present, and translucent future cells |
| **21 Country Presets** | Representative timelines across 7 countries (China, US, France, UK, Russia, Japan, India) in EN/ZH ([`docs/references/lifecount-presets.md`](./docs/references/lifecount-presets.md)) |
| **Grid & Hourglass** | Real-time second-level hourglass mode with fullscreen, background pause, and reduced-motion support ([`docs/specs/lifecount-visual-modes.md`](./docs/specs/lifecount-visual-modes.md)) |
| **Local & URL-Driven** | Persists settings in browser storage with explicit URL query parameters taking precedence; zero accounts or server writes |

## Quick Start

```bash
npm install
npm run dev
```

Open `http://localhost:4321/lifecount/`. Build and publish to GitHub Pages (`gh-pages` branch):

```bash
npm run check
npm run build
npm run deploy:pages
```

## Architecture & Boundaries

- Static Astro site deployed to `https://vintlin.com/lifecount/` via GitHub Pages; default birth date is `1995-01-01` and target age is `85`.
- Retirement stages are simplified visual approximations rather than statutory pension advice (see [`docs/references/lifecount-retirement.md`](./docs/references/lifecount-retirement.md)).
- Strictly read-only client; does not read or write external task/account data.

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
