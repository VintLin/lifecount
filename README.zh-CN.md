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

一个只读的人生时间可视化工具，支持 **日、周、月、年** 四种时间刻度、中英文界面、**7 国 21 条代表性人生阶段预设**，以及 **网格 / 沙漏** 双视觉模式。线上地址：**[vintlin.com/lifecount](https://vintlin.com/lifecount/)**。

## 核心能力

| 能力模块 | 说明 |
| :--- | :--- |
| **四种时间刻度** | 随时在日、周、月、年网格间切换，过去、现在与未来方格以清晰阶段色与半透明语义区分 |
| **7 国 21 阶段预设** | 内置中国、美国、法国、英国、俄罗斯、日本与印度按国家分组的预设，支持中英文名称（[`docs/references/lifecount-presets.md`](./docs/references/lifecount-presets.md)） |
| **网格与沙漏双视图** | 沙漏模式按真实秒数展示人生进度，支持全屏、后台暂停与减少动态效果（[`docs/specs/lifecount-visual-modes.md`](./docs/specs/lifecount-visual-modes.md)） |
| **纯本地与 URL 优先** | 设置保存在浏览器本地，URL 明确参数优先；零账号、零服务端写入 |

## 快速开始

```bash
npm install
npm run dev
```

打开 `http://localhost:4321/lifecount/`。检查、构建并发布到 GitHub Pages（`gh-pages` 分支）：

```bash
npm run check
npm run build
npm run deploy:pages
```

## 架构与边界

- 纯静态 Astro 站点，固定部署在 `https://vintlin.com/lifecount/`；默认出生日期 `1995-01-01`，最高年龄 `85`。
- 退休阶段为用于时间可视化的简化示意，不代表个人养老金资格或精确法定退休结论（见 [`docs/references/lifecount-retirement.md`](./docs/references/lifecount-retirement.md)）。
- 严格只读前端，不读取或写入外部任务或账号数据。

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
