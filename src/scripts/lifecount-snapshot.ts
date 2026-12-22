import type { LifeColor, LifeStage, LifeUnit, VisualMode } from "@/data/lifecount";
import type { PersonalEvent } from "@/data/lifecount-personal";
import type { LifeCountLocale, LifeCountMessages } from "@/i18n/lifecount";
import { cellColorKey, cellStatus, localDay, type LifeCell } from "@/utils/lifecount";
import { showToast } from "./lifecount-feedback";

export interface SnapshotContext {
  locale: LifeCountLocale;
  messages: LifeCountMessages;
  mode: VisualMode;
  unit: LifeUnit;
  ageText: string;
  summaryText: string;
  scaleText: string;
  progressText: string;
  birthday: string;
  displayAge: number;
  today: string;
  cells: LifeCell[];
  stages: LifeStage[];
  events: PersonalEvent[];
  showEvents: boolean;
  visualCanvas: HTMLCanvasElement | null;
  visualStage: HTMLElement | null;
}

type PaperTheme = "light" | "dark";
type CardRatio = "portrait" | "square";

const LIGHT_STAGE_COLORS: Record<LifeColor, string> = {
  blue: "#9be6ff",
  cyan: "#aceebb",
  green: "#8cf0e3",
  orange: "#efdb91",
  pink: "#ffc2ea",
  purple: "#dfcfff",
  red: "#ffc3bb",
  sand: "#ffcf97"
};

const DARK_STAGE_COLORS: Record<LifeColor, string> = {
  blue: "#4982a8",
  cyan: "#4a906c",
  green: "#3c8c82",
  orange: "#a88e46",
  pink: "#a8648e",
  purple: "#7d66ab",
  red: "#ab5c55",
  sand: "#ad7e45"
};

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, Math.max(0, Math.min(r, w / 2, h / 2)));
}

function renderGridArtwork(
  ctx: CanvasRenderingContext2D,
  box: { x: number; y: number; w: number; h: number },
  data: SnapshotContext,
  paper: PaperTheme
) {
  const { cells, stages, today, unit, events, showEvents } = data;
  if (!cells.length) return;

  const isDark = paper === "dark";
  const palette = isDark ? DARK_STAGE_COLORS : LIGHT_STAGE_COLORS;
  const elapsedFallback = isDark ? "#3f3f46" : "#c7c7cc";
  const futureStroke = isDark ? "rgba(244, 244, 242, 0.14)" : "rgba(9, 9, 11, 0.14)";
  const todayFill = isDark ? "#6b93e0" : "#7896d8";
  const ink = isDark ? "#f4f4f2" : "#09090b";
  const bg = isDark ? "#121215" : "#fafaf8";

  // Pick a balanced column count matching each unit's familiar rhythm.
  const targetCols =
    unit === "year"
      ? 10
      : unit === "month"
        ? 36
        : unit === "week"
          ? 52
          : Math.min(180, Math.max(90, Math.round(Math.sqrt(cells.length * (box.w / box.h)))));
  const cols = Math.min(cells.length, targetCols);
  const rows = Math.ceil(cells.length / cols);
  const gapRatio = unit === "day" ? 0.18 : unit === "week" ? 0.24 : 0.22;
  const stepX = box.w / (cols + (cols - 1) * gapRatio);
  const stepY = box.h / (rows + (rows - 1) * gapRatio);
  const cellSize = Math.max(1.2, Math.min(stepX, stepY));
  const gap = cellSize * gapRatio;
  const gridW = cols * cellSize + (cols - 1) * gap;
  const gridH = rows * cellSize + (rows - 1) * gap;
  const offsetX = box.x + (box.w - gridW) / 2;
  const offsetY = box.y + (box.h - gridH) / 2;
  const radius = Math.max(0.6, cellSize * 0.22);

  const eventMap = new Map<number, "past" | "goal">();
  if (showEvents && events.length) {
    for (const ev of events) {
      let lo = 0;
      let hi = cells.length - 1;
      while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        const c = cells[mid];
        if (ev.date < c.start) hi = mid - 1;
        else if (ev.date > c.end) lo = mid + 1;
        else {
          const kind: "past" | "goal" = ev.kind === "goal" || ev.date > today ? "goal" : "past";
          if (eventMap.get(mid) !== "past") eventMap.set(mid, kind);
          break;
        }
      }
    }
  }

  for (let i = 0; i < cells.length; i += 1) {
    const cell = cells[i];
    const col = i % cols;
    const row = Math.floor(i / cols);
    const x = offsetX + col * (cellSize + gap);
    const y = offsetY + row * (cellSize + gap);
    const status = cellStatus(cell, today);
    const key = cellColorKey(cell, stages, today);

    drawRoundedRect(ctx, x, y, cellSize, cellSize, radius);
    if (status === "current") {
      ctx.fillStyle = todayFill;
      ctx.fill();
      ctx.save();
      ctx.strokeStyle = isDark ? "rgba(107, 147, 224, 0.48)" : "rgba(120, 150, 216, 0.42)";
      ctx.lineWidth = Math.max(1.2, cellSize * 0.16);
      drawRoundedRect(ctx, x - 1.5, y - 1.5, cellSize + 3, cellSize + 3, radius + 1.5);
      ctx.stroke();
      ctx.restore();
    } else if (status === "future") {
      ctx.strokeStyle = key !== "elapsed" && key !== "future" && key !== "current"
        ? `${palette[key]}66`
        : futureStroke;
      ctx.lineWidth = Math.max(0.6, cellSize * 0.07);
      ctx.stroke();
    } else {
      ctx.fillStyle = key !== "elapsed" && key !== "future" && key !== "current"
        ? palette[key]
        : elapsedFallback;
      ctx.fill();
    }

    const marker = eventMap.get(i);
    if (marker && cellSize >= 4) {
      const cx = x + cellSize / 2;
      const cy = y + cellSize / 2;
      const dotR = Math.max(1.6, cellSize * 0.2);
      ctx.save();
      if (marker === "past") {
        ctx.fillStyle = bg;
        ctx.beginPath();
        ctx.arc(cx, cy, dotR + 0.9, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = ink;
        ctx.beginPath();
        ctx.arc(cx, cy, dotR, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = bg;
        ctx.strokeStyle = ink;
        ctx.lineWidth = Math.max(1, cellSize * 0.1);
        ctx.beginPath();
        ctx.arc(cx, cy, dotR, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }
  }
}

function renderVisualArtwork(
  ctx: CanvasRenderingContext2D,
  box: { x: number; y: number; w: number; h: number },
  data: SnapshotContext,
  paper: PaperTheme
) {
  const source =
    data.visualCanvas ??
    data.visualStage?.querySelector<HTMLCanvasElement>("canvas:not([hidden])") ??
    null;
  if (!source || !source.width || !source.height) return false;

  const isPixelArt = data.mode === "homebuilding" || data.mode === "tree" || data.mode === "bamboo";
  const isLightPhoto = data.mode === "hourglass" || data.mode === "candle";
  const isSky = data.mode === "daylight";

  ctx.save();
  if (isSky) {
    drawRoundedRect(ctx, box.x, box.y, box.w, box.h, 24);
    ctx.clip();
    ctx.drawImage(source, box.x, box.y, box.w, box.h);
    ctx.restore();
    return true;
  }

  const aspect = source.width / source.height;
  let drawW = box.w;
  let drawH = drawW / aspect;
  if (drawH > box.h) {
    drawH = box.h;
    drawW = drawH * aspect;
  }
  const drawX = box.x + (box.w - drawW) / 2;
  const drawY = box.y + (box.h - drawH) / 2;

  if (isLightPhoto && paper === "dark") {
    const pad = 20;
    drawRoundedRect(ctx, drawX - pad, drawY - pad, drawW + pad * 2, drawH + pad * 2, 24);
    ctx.fillStyle = "#ffffff";
    ctx.fill();
    ctx.strokeStyle = "rgba(255, 255, 255, 0.14)";
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  ctx.imageSmoothingEnabled = !isPixelArt;
  if (!isPixelArt) ctx.imageSmoothingQuality = "high";
  ctx.drawImage(source, drawX, drawY, drawW, drawH);
  ctx.restore();
  return true;
}

export function renderSnapshotCanvas(
  canvas: HTMLCanvasElement,
  data: SnapshotContext,
  options: { paper: PaperTheme; ratio: CardRatio; hideBirthday: boolean }
) {
  const width = 1080;
  const height = options.ratio === "portrait" ? 1350 : 1080;
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const isDark = options.paper === "dark";
  const bg = isDark ? "#121215" : "#fafaf8";
  const cardBorder = isDark ? "rgba(255, 255, 255, 0.08)" : "rgba(9, 9, 11, 0.08)";
  const ink = isDark ? "#f4f4f2" : "#09090b";
  const body = isDark ? "#a8a8b0" : "#5c5c66";
  const muted = isDark ? "#76767f" : "#8c8c96";

  // Paper surface
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // Subtle editorial inner border frame
  const inset = 36;
  drawRoundedRect(ctx, inset, inset, width - inset * 2, height - inset * 2, 28);
  ctx.strokeStyle = cardBorder;
  ctx.lineWidth = 2;
  ctx.stroke();

  const padX = 88;
  const topY = 104;

  // Top header kicker & date stamp
  ctx.fillStyle = muted;
  ctx.font = '500 22px "DM Mono", ui-monospace, Menlo, monospace';
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";
  ctx.fillText("LIFECOUNT", padX, topY);

  const stamp = data.today.replaceAll("-", ".");
  ctx.textAlign = "right";
  ctx.fillText(stamp, width - padX, topY);

  // Artwork area
  const artTop = 148;
  const footerHeight = options.ratio === "portrait" ? 290 : 256;
  const artBox = {
    x: padX,
    y: artTop,
    w: width - padX * 2,
    h: height - artTop - footerHeight
  };

  let drewVisual = false;
  if (data.mode !== "grid") {
    drewVisual = renderVisualArtwork(ctx, artBox, data, options.paper);
  }
  if (!drewVisual) {
    renderGridArtwork(ctx, artBox, data, options.paper);
  }

  // Divider hairline
  const dividerY = height - footerHeight + 30;
  ctx.strokeStyle = cardBorder;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(padX, dividerY);
  ctx.lineTo(width - padX, dividerY);
  ctx.stroke();

  // Editorial metrics block
  const metricY = dividerY + 72;
  ctx.textAlign = "left";
  ctx.fillStyle = ink;
  ctx.font = '500 54px "DM Mono", ui-monospace, Menlo, monospace';
  ctx.fillText(data.progressText, padX, metricY);

  const primaryLine = options.hideBirthday
    ? `${data.ageText}  ·  ${data.summaryText}`
    : `${data.birthday}  ·  ${data.ageText}  ·  ${data.summaryText}`;
  ctx.fillStyle = body;
  ctx.font = '400 26px "Inter Variable", Inter, -apple-system, "PingFang SC", sans-serif';
  ctx.fillText(primaryLine, padX, metricY + 48, width - padX * 2);

  if (data.scaleText) {
    ctx.fillStyle = muted;
    ctx.font = '400 24px "Inter Variable", Inter, -apple-system, "PingFang SC", sans-serif';
    ctx.fillText(data.scaleText, padX, metricY + 90, width - padX * 2);
  }

  // Quiet bottom watermark
  const footY = height - 66;
  ctx.fillStyle = muted;
  ctx.font = '400 20px "DM Mono", ui-monospace, Menlo, monospace';
  ctx.textAlign = "left";
  ctx.fillText(data.messages.visualModes[data.mode], padX, footY);
  ctx.textAlign = "right";
  ctx.fillText("vintlin.com/lifecount", width - padX, footY);
}

export function openSnapshotModal(getData: () => SnapshotContext) {
  const data = getData();
  const isEn = data.locale === "en";
  const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;

  let paper: PaperTheme = document.documentElement.classList.contains("dark") ? "dark" : "light";
  let ratio: CardRatio = "portrait";
  let hideBirthday = true;

  const backdrop = document.createElement("div");
  backdrop.className = "lifecount-snapshot-backdrop";

  const dialog = document.createElement("div");
  dialog.className = "lifecount-snapshot-modal";
  dialog.setAttribute("role", "dialog");
  dialog.setAttribute("aria-modal", "true");
  dialog.setAttribute("aria-labelledby", "lifecount-snapshot-title");

  const header = document.createElement("div");
  header.className = "lifecount-snapshot-header";
  const titleWrap = document.createElement("div");
  const kicker = document.createElement("p");
  kicker.className = "lifecount-popover-kicker";
  kicker.textContent = isEn ? "SNAPSHOT" : "此刻快照";
  const title = document.createElement("h3");
  title.id = "lifecount-snapshot-title";
  title.textContent = isEn ? "Save or share this moment" : "保存或分享此刻";
  titleWrap.append(kicker, title);

  const closeBtn = document.createElement("button");
  closeBtn.type = "button";
  closeBtn.className = "lifecount-toolbar-button";
  closeBtn.setAttribute("aria-label", data.messages.close);
  closeBtn.title = data.messages.close;
  closeBtn.innerHTML = '<img class="lifecount-settings-close-icon" src="/lifecount/icons/close.svg" alt="" aria-hidden="true" />';
  header.append(titleWrap, closeBtn);

  const previewWrap = document.createElement("div");
  previewWrap.className = "lifecount-snapshot-preview";
  const canvas = document.createElement("canvas");
  canvas.className = "lifecount-snapshot-canvas";
  previewWrap.append(canvas);

  const controls = document.createElement("div");
  controls.className = "lifecount-snapshot-controls";

  const makeSegmentGroup = <T extends string>(
    labelText: string,
    items: Array<{ value: T; label: string }>,
    initial: T,
    onSelect: (value: T) => void
  ) => {
    const group = document.createElement("div");
    group.className = "lifecount-snapshot-control-row";
    const label = document.createElement("span");
    label.textContent = labelText;
    const pills = document.createElement("div");
    pills.className = "lifecount-snapshot-pills";
    pills.setAttribute("role", "group");
    pills.setAttribute("aria-label", labelText);
    const buttons = items.map((item) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "lifecount-snapshot-pill";
      btn.textContent = item.label;
      btn.setAttribute("aria-pressed", String(item.value === initial));
      btn.addEventListener("click", () => {
        onSelect(item.value);
        buttons.forEach((b, idx) => b.setAttribute("aria-pressed", String(items[idx].value === item.value)));
        redraw();
      });
      pills.append(btn);
      return btn;
    });
    group.append(label, pills);
    return group;
  };

  const paperRow = makeSegmentGroup<PaperTheme>(
    isEn ? "Paper" : "纸底",
    [
      { value: "light", label: isEn ? "Light" : "浅纸" },
      { value: "dark", label: isDarkLabel(isEn) }
    ],
    paper,
    (value) => {
      paper = value;
    }
  );

  const ratioRow = makeSegmentGroup<CardRatio>(
    isEn ? "Format" : "比例",
    [
      { value: "portrait", label: "4:5" },
      { value: "square", label: "1:1" }
    ],
    ratio,
    (value) => {
      ratio = value;
    }
  );

  const privacyRow = document.createElement("div");
  privacyRow.className = "lifecount-snapshot-control-row";
  const privacyLabel = document.createElement("span");
  privacyLabel.textContent = isEn ? "Hide birthday" : "隐藏出生日期";
  const privacyToggle = document.createElement("button");
  privacyToggle.type = "button";
  privacyToggle.className = "lifecount-event-visibility-toggle";
  privacyToggle.setAttribute("aria-pressed", String(hideBirthday));
  privacyToggle.setAttribute("aria-label", privacyLabel.textContent);
  privacyToggle.innerHTML = '<span class="lifecount-switch-track" aria-hidden="true"><span class="lifecount-switch-thumb"></span></span>';
  privacyToggle.addEventListener("click", () => {
    hideBirthday = !hideBirthday;
    privacyToggle.setAttribute("aria-pressed", String(hideBirthday));
    redraw();
  });
  privacyRow.append(privacyLabel, privacyToggle);

  controls.append(paperRow, ratioRow, privacyRow);

  const actions = document.createElement("div");
  actions.className = "lifecount-snapshot-actions";
  const copyBtn = document.createElement("button");
  copyBtn.type = "button";
  copyBtn.className = "lifecount-popover-button lifecount-popover-button-secondary";
  copyBtn.textContent = isEn ? "Copy image" : "复制图片";

  const downloadBtn = document.createElement("button");
  downloadBtn.type = "button";
  downloadBtn.className = "lifecount-popover-button lifecount-popover-button-primary";
  downloadBtn.textContent = isEn ? "Download PNG" : "下载 PNG";

  actions.append(copyBtn, downloadBtn);

  const redraw = () => {
    renderSnapshotCanvas(canvas, data, { paper, ratio, hideBirthday });
    previewWrap.dataset.ratio = ratio;
  };

  copyBtn.addEventListener("click", async () => {
    try {
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
      if (!blob) throw new Error("Blob unavailable");
      if (typeof ClipboardItem === "undefined" || !navigator.clipboard?.write) {
        throw new Error("Clipboard image unsupported");
      }
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
      showToast(isEn ? "Snapshot copied to clipboard." : "快照已复制到剪贴板。");
    } catch {
      showToast(
        isEn ? "Copy is unavailable here. Use Download PNG instead." : "当前环境暂不支持复制图片，请点击下载 PNG。",
        "error"
      );
    }
  });

  downloadBtn.addEventListener("click", () => {
    const link = document.createElement("a");
    link.download = `lifecount-${localDay()}.png`;
    link.href = canvas.toDataURL("image/png");
    link.click();
    showToast(isEn ? "Snapshot downloaded." : "快照已保存为 PNG。");
  });

  const close = () => {
    document.removeEventListener("keydown", onKeyDown, true);
    backdrop.remove();
    previousFocus?.focus({ preventScroll: true });
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      close();
    }
  };

  closeBtn.addEventListener("click", close);
  backdrop.addEventListener("click", (event) => {
    if (event.target === backdrop) close();
  });
  document.addEventListener("keydown", onKeyDown, true);

  dialog.append(header, previewWrap, controls, actions);
  backdrop.append(dialog);
  document.body.append(backdrop);
  redraw();
  downloadBtn.focus({ preventScroll: true });
}

function isDarkLabel(isEn: boolean) {
  return isEn ? "Charcoal" : "炭黑";
}
