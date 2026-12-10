<p align="right">
  <a href="./README.md">English</a> · <strong>简体中文</strong>
</p>

<p align="center">
  <img src="./assets/readme/hero.svg" width="100%" alt="LifeCount：本地优先的人生时间可视化网页应用，支持日/周/月/年网格、多视觉模式与 7 国 21 阶段预设">
</p>

<p align="center">
  <a href="https://vintlin.com/lifecount/"><img src="https://img.shields.io/badge/live-vintlin.com%2Flifecount-2563EB?style=flat-square" alt="线上地址"></a>
  <img src="https://img.shields.io/badge/built_with-Astro-EA580C?style=flat-square" alt="Built with Astro">
  <img src="https://img.shields.io/badge/i18n-EN_%2F_%E4%B8%AD%E6%96%87-16A34A?style=flat-square" alt="中英文双语">
</p>

**LifeCount** 是一款本地优先的人生时间可视化网页应用，支持以 **日、周、月、年** 网格与多种沉浸式视图直观呈现已过与剩余时光，并结合个人人生账本、时间预算与 7 国 21 条典型履历参照。立即在线体验：**[vintlin.com/lifecount](https://vintlin.com/lifecount/)**。

## 界面预览

<p align="center">
  <a href="https://vintlin.com/lifecount/">
    <img src="./assets/readme/preview.png" width="100%" alt="LifeCount 网页界面：顶部语言与刻度切换、视觉模式菜单，以及纯本地保存的出生日期起点设置卡片">
  </a>
</p>

## 核心功能

- **四种时间刻度**：随时在日、周、月、年网格间切换，以清晰阶段色区分过去、高亮标注当下、半透明呈现未来。
- **多种沉浸式视觉模式**：除方块网格外，还支持沙漏、蜡烛、日光、建房、树木与竹子视图，并提供全屏、后台暂停与减少动态效果支持。
- **个人账本、时间预算与重要的人**：直接在网格上记录个人阶段与具体日期事件，测算扣除睡眠与工作后的纯自由时间，并查看与父母、伴侣、孩子等重要的人的剩余交集。
- **7 国 21 阶段预设与名人履历**：内置中国、美国、法国、英国、俄罗斯、日本、印度典型人生参照与公开名人履历，只读浏览且不会覆盖个人记录。
- **中英文双语与纯本地存储**：完整支持中英文切换，所有数据保存在浏览器本地，支持 JSON 导入导出备份与 URL 参数直达，零账号、零服务端写入。

## 快速开始

安装依赖并启动本地 Astro 开发服务器：

```bash
npm install
npm run dev
```

打开 `http://localhost:4321/lifecount/`。运行类型检查、逻辑测试、生产构建或发布到 GitHub Pages（`gh-pages` 分支）：

```bash
npm run check
npm run test:logic
npm run build
npm run deploy:pages
```

## 架构与文档

LifeCount 是通过 GitHub Pages 部署在 `https://vintlin.com/lifecount/` 的纯静态 Astro 站点，个人数据保存在浏览器本地，URL 查询参数可临时优先预览而不覆盖本地记录。

- **数据与精度边界**：纯前端本地优先，不读取或写入任何外部账号或任务数据；国家预设中的退休阶段为用于时间可视化的简化示意，不构成法定退休或养老金结论（见 [`docs/references/lifecount-retirement.md`](./docs/references/lifecount-retirement.md)）。
- **项目文档**：[`GLOSSARY.md`](./GLOSSARY.md) · [`docs/references/lifecount-presets.md`](./docs/references/lifecount-presets.md) · [`docs/specs/lifecount-visual-modes.md`](./docs/specs/lifecount-visual-modes.md) · [`docs/specs/lifecount-personal-ledger-and-time-budget.md`](./docs/specs/lifecount-personal-ledger-and-time-budget.md)。

## Star History

<a href="https://www.star-history.com/#VintLin/lifecount&Date">
 <picture>
   <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=VintLin/lifecount&type=Date&theme=dark" />
   <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/svg?repos=VintLin/lifecount&type=Date" />
   <img alt="Star History Chart" src="https://api.star-history.com/svg?repos=VintLin/lifecount&type=Date" />
 </picture>
</a>

## 开源协议

公开仓库，使用条款以仓库说明与源码声明为准。
