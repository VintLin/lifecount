<p align="right">
  <a href="./README.md">English</a> · <strong>简体中文</strong>
</p>

<p align="center">
  <img src="./assets/readme/hero.svg" width="100%" alt="LifeCount：只读人生时间可视化工具，支持日/周/月/年网格、7 国 21 阶段预设与沙漏模式">
</p>

<p align="center">
  <a href="https://vintlin.com/lifecount/"><img src="https://img.shields.io/badge/live-vintlin.com%2Flifecount-2563EB?style=flat-square" alt="线上地址"></a>
  <img src="https://img.shields.io/badge/built_with-Astro-EA580C?style=flat-square" alt="Built with Astro">
  <img src="https://img.shields.io/badge/i18n-EN_%2F_%E4%B8%AD%E6%96%87-16A34A?style=flat-square" alt="中英文双语">
</p>

一个只读的人生时间可视化工具，支持 **日、周、月、年** 四种时间刻度、中英文界面、**7 国 21 条代表性人生阶段预设**，以及 **网格 / 沙漏** 双视觉模式。

线上地址：**[https://vintlin.com/lifecount/](https://vintlin.com/lifecount/)**

## 核心能力

- **四种时间刻度**：随时在日、周、月、年网格之间切换，过去、现在与未来方格以清晰语义区分。
- **7 国 21 条人生阶段预设**：内置中国、美国、法国、英国、俄罗斯、日本与印度按国家分组的预设，支持中英文名称（研究依据见 [`docs/references/lifecount-presets.md`](./docs/references/lifecount-presets.md)）。
- **网格与沙漏双视图**：沙漏视图使用“我”的出生日期与最高年龄展示真实秒数与人生进度，支持全屏、后台暂停与减少动态效果；名人履历保持网格展示（详见 [`docs/specs/lifecount-visual-modes.md`](./docs/specs/lifecount-visual-modes.md)）。
- **纯本地只读**：设置、语言与视图保存在当前浏览器，URL 明确参数优先，不读写任何外部账号数据。

## 本地开发与部署

```bash
npm install
npm run dev
```

打开 `http://localhost:4321/lifecount/`。

```bash
npm run check
npm run build
npm run deploy:pages
```

`npm run deploy:pages` 会检查并构建站点，将 `dist/` 发布到 `gh-pages` 分支，挂接在 `https://vintlin.com/lifecount/`。

## 边界说明

- 默认出生日期为 `1995-01-01`，最高年龄为 `85`。
- 退休阶段为用于时间可视化的简化示意，不代表个人养老金资格或精确法定退休结论（见 [`docs/references/lifecount-retirement.md`](./docs/references/lifecount-retirement.md)）。

## Star History

<a href="https://www.star-history.com/#VintLin/lifecount&Date">
 <picture>
   <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=VintLin/lifecount&type=Date&theme=dark" />
   <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/svg?repos=VintLin/lifecount&type=Date" />
   <img alt="Star History Chart" src="https://api.star-history.com/svg?repos=VintLin/lifecount&type=Date" />
 </picture>
</a>
