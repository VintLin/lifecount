import { initCossDatePickers, syncCossDatePickers } from "@/scripts/coss-date-picker";
import type {
  LifeCountConfig,
  LifeColor,
  LifeGender,
  LifePreset,
  LifePresetCountryId,
  LifePresetPathId,
  LifeStage,
  LifeUnit,
  VisualMode
} from "@/data/lifecount";
import {
  exportPersonalLedger,
  defaultPersonalEventColor,
  parsePersonalLedgerBackup,
  persistPersonalLedger,
  readPersonalLedger,
  randomPersonalEventColor,
  type PersonalEvent,
  type PersonalLedger
} from "@/data/lifecount-personal";
import {
  lifeCountMessages,
  resolveLifeCountLocale,
  type LifeCountLocale,
  type LifeCountMessages
} from "@/i18n/lifecount";
import {
  addDays,
  anniversary,
  cellColorKey,
  cellStatus,
  dominantStage,
  formatCellLabel,
  lifeCells,
  lifeCellsUntil,
  localDay,
  OPEN_ENDED_STAGE_END_DATE,
  remainingLifeScale,
  stageDatesForPreset,
  type LifeCell,
  type LifeCellStatus
} from "@/utils/lifecount";
import {
  splitPersonalStage,
  validatePersonalStages,
  type PersonalStage
} from "@/utils/lifecount-personal";
import { showConfirmDialog, showToast } from "@/scripts/lifecount-feedback";
import { openSnapshotModal } from "@/scripts/lifecount-snapshot";
import {
  lifeCountryAnnotations,
  lifeCountryWikiSources,
  type LifeAnnotationEvent,
  type LifeSpecialPeriod
} from "@/data/lifecount-annotations";
import { biographyById, lifeBiographyProfiles, type LifeBiographyProfile } from "@/data/lifecount-biographies";
import {
  setupVisualMode,
  type VisualModeController
} from "@/scripts/lifecount-visual";
import { animate, hover, motionValue, stagger } from "motion";
import { createDialog } from "@starwind-ui/runtime/dialog";

const UNITS: LifeUnit[] = ["day", "week", "month", "year"];
const COLOR_VARIABLES: Record<LifeColor, string> = {
  blue: "var(--life-blue)",
  cyan: "var(--life-cyan)",
  green: "var(--life-green)",
  orange: "var(--life-orange)",
  pink: "var(--life-pink)",
  purple: "var(--life-purple)",
  red: "var(--life-red)",
  sand: "var(--life-sand)"
};
const MIN_CELL_SIZE_BY_UNIT: Record<LifeUnit, number> = {
  day: 5,
  week: 10,
  month: 10,
  year: 20
};
const DOM_GRID_GAP_BY_UNIT: Record<"month" | "year", number> = {
  month: 3,
  year: 6
};
const THEME_STORAGE_KEY = "vint-color-scheme";
const themeTransitionState: {
  generation: number;
  running: boolean;
  transition: ViewTransition | null;
  animation: Animation | null;
} = {
  generation: 0,
  running: false,
  transition: null,
  animation: null
};
const MAP_GRID_MAX_WIDTH = 672;
const FULL_ANNOTATION_RAIL_WIDTH = 168;
const FULL_ANNOTATION_GAP = 48;
const COMPACT_ANNOTATION_RAIL_WIDTH = 18;
const COMPACT_ANNOTATION_GAP = 12;
const COMPACT_GRID_GUTTER = 30;
const MIN_TEXT_ANNOTATION_RAIL_WIDTH = 120;
const MIN_TEXT_ANNOTATION_GAP = 16;
const GRID_ENTER_DURATION = 0.28;
const CANVAS_FADE_DURATION = 0.42;
const GRID_STAGGER_DELAY = 0.012;
const GRID_HOVER_SCALE = 1.05;
const GRID_ENTRY_ROW_WINDOW = 1.4;
let lastGridMotionKey = "";
let activeGridHoverCleanups: VoidFunction[] = [];
let gridRippleListenerCleanup: VoidFunction | null = null;
let gridMotionGeneration = 0;
const MAP_STAGE_MAX_WIDTH = MAP_GRID_MAX_WIDTH +
  (FULL_ANNOTATION_RAIL_WIDTH + FULL_ANNOTATION_GAP) * 2;
const MAP_STAGE_VIEWPORT_PADDING = 32;
interface LifeCountState {
  locale: LifeCountLocale;
  unit: LifeUnit;
  settingsTab: "me" | "typical" | "biography";
  presetId: string;
  countryId: LifePresetCountryId;
  birthday: string;
  biographyId: string | null;
  biographyRestoreBirthday: string;
  biographyRestorePresetId: string;
  biographyRestoreShowStageAnnotations: boolean;
  biographyRestoreShowCelebrityAnnotations: boolean;
  gender: LifeGender;
  showStageAnnotations: boolean;
  showTypicalEvents: boolean;
  showCelebrityAnnotations: boolean;
  visualMode: VisualMode;
  ledger: PersonalLedger;
  personalEventFilter: "all" | "rail" | "goal";
  personalSegment: "timeline" | "budget";
  personalImportKind: "stages" | "events";
  personalEditingStageId: string | null;
  personalEditingEventId: string | null;
  personalDeleteStageId: string | null;
  personalDeleteEventId: string | null;
}

function fitGrid(width: number, minimumCell: number, preferredGap: number) {
  for (let gap = preferredGap; gap >= 1; gap -= 1) {
    const columns = Math.max(1, Math.floor((width + gap) / (minimumCell + gap)));
    const cellSize = Math.max(1, (width - gap * (columns - 1)) / columns);
    if (cellSize >= minimumCell) return { columns, cellSize, gap };
  }

  const gap = 1;
  const columns = Math.max(1, Math.floor((width + gap) / (minimumCell + gap)));
  const cellSize = Math.max(1, (width - gap * (columns - 1)) / columns);
  return { columns, cellSize, gap };
}

function cellRadius(cellSize: number) {
  return Math.max(1, cellSize * 0.2);
}

function cellBorderWidth(cellSize: number) {
  return Math.max(0.5, cellSize * 0.05);
}

function shouldAnimateGrid(unit: LifeUnit, cellCount: number, biographyId: string | null) {
  const key = `${unit}:${cellCount}:${biographyId ?? "me"}`;
  const shouldAnimate = key !== lastGridMotionKey;
  lastGridMotionKey = key;
  return shouldAnimate;
}

function gridEntryDelay(columns: number, rows: number) {
  const rowStep = Math.min(GRID_ENTRY_ROW_WINDOW / Math.max(rows, 1), 0.08);
  const columnStep = Math.min(rowStep / Math.max(columns, 1), 0.012);
  return (index: number, _total: number) => {
    const row = Math.floor(index / columns);
    const column = index % columns;
    return row * rowStep + column * columnStep;
  };
}

function gridEntryTotalDuration(columns: number, rows: number, cellCount: number) {
  if (cellCount <= 0) return GRID_ENTER_DURATION;
  const delay = gridEntryDelay(columns, rows);
  return delay(cellCount - 1, cellCount) + GRID_ENTER_DURATION;
}

function clearGridHoverAnimations() {
  activeGridHoverCleanups.forEach((cleanup) => cleanup());
  activeGridHoverCleanups = [];
}

function resetGridMotionRender() {
  gridMotionGeneration += 1;
  gridRippleListenerCleanup?.();
  gridRippleListenerCleanup = null;
  return gridMotionGeneration;
}

function registerGridRippleListener(map: HTMLElement, listener: EventListener) {
  map.addEventListener("lifecount:grid-ripple", listener);
  gridRippleListenerCleanup = () => map.removeEventListener("lifecount:grid-ripple", listener);
}

function dispatchGridRipple(map: HTMLElement, index: number) {
  map.dispatchEvent(new CustomEvent("lifecount:grid-ripple", { detail: { index } }));
}

function prefersReducedMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function setupDomGridMotion(
  map: HTMLElement,
  cells: HTMLButtonElement[],
  columns: number,
  rows: number,
  currentIndex: number,
  animateGrid: boolean
) {
  clearGridHoverAnimations();
  registerGridRippleListener(map, (event) => {
    if (prefersReducedMotion()) return;
    const originIndex = (event as CustomEvent<{ index: number }>).detail.index;
    if (originIndex < 0 || originIndex >= cells.length) return;
    animate(
      cells,
      { scale: [1, 0.95, 1] },
      {
        delay: stagger(GRID_STAGGER_DELAY, { grid: [columns, rows], from: originIndex }),
        duration: 0.38,
        ease: "easeInOut",
        type: "tween"
      }
    );
  });
  if (prefersReducedMotion()) return;

  if (animateGrid) {
    const entryDelay = gridEntryDelay(columns, rows);
    animate(
      cells,
      { opacity: [0, 1], scale: [0.96, 1] },
      {
        delay: entryDelay,
        duration: GRID_ENTER_DURATION,
        ease: [0.22, 1, 0.36, 1],
        type: "tween"
      }
    );

    const currentCell = cells[currentIndex];
    if (currentCell) {
      const entryDuration = gridEntryTotalDuration(columns, rows, cells.length);
      animate(
        currentCell,
        { scale: [1, 1.045, 1] },
        { delay: entryDuration + 0.08, duration: 0.34, ease: "easeInOut", type: "tween" }
      );
    }
  }

  activeGridHoverCleanups = cells.map((cell) => hover(cell, (element) => {
    animate(element, { scale: GRID_HOVER_SCALE }, { type: "spring", stiffness: 460, damping: 30 });
    return () => animate(element, { scale: 1 }, { type: "spring", stiffness: 460, damping: 30 });
  }));
}

function readConfig(root: HTMLElement): LifeCountConfig | null {
  const element = document.getElementById("lifecount-config");
  if (!element?.textContent) return null;

  try {
    return JSON.parse(element.textContent) as LifeCountConfig;
  } catch {
    root.dataset.state = "error";
    return null;
  }
}

function validUnit(value: string | null, fallback: LifeUnit): LifeUnit {
  return value && UNITS.includes(value as LifeUnit) ? (value as LifeUnit) : fallback;
}

function validPreset(config: LifeCountConfig, value: string | null): LifePreset {
  return (
    config.presets.find((preset) => preset.id === value) ??
    config.presets.find((preset) => preset.id === config.defaultPresetId) ??
    config.presets[0]
  );
}

function ageAt(birthday: string, today: string) {
  let age = Number(today.slice(0, 4)) - Number(birthday.slice(0, 4));
  const birthdayThisYear = `${today.slice(0, 4)}${birthday.slice(4)}`;
  if (today < birthdayThisYear) age -= 1;
  return Math.max(0, age);
}

function updateUrl(entries: Record<string, string>) {
  const url = new URL(window.location.href);
  for (const [key, value] of Object.entries(entries)) {
    if (value) url.searchParams.set(key, value);
    else url.searchParams.delete(key);
  }
  window.history.replaceState({}, "", url);
}

function setText(root: HTMLElement, selector: string, value: string) {
  const element = root.querySelector<HTMLElement>(selector);
  if (element) element.textContent = value;
}

function setLabel(root: HTMLElement, selector: string, value: string) {
  const element = root.querySelector<HTMLElement>(selector);
  if (!element) return;
  element.setAttribute("aria-label", value);
  element.setAttribute("title", value);
}

const CASE_LABELS: Record<LifePresetPathId, { zh: string; en: string }> = {
  "undergraduate-work": { zh: "本科学历", en: "Bachelor degree" },
  "academic-graduate": { zh: "硕士学历", en: "Master degree" },
  "secondary-vocational": { zh: "中职教育", en: "Secondary vocational" },
  "bachelor-work": { zh: "四年制本科", en: "Four-year bachelor" },
  "community-college-transfer": { zh: "社区学院转本科", en: "Community college transfer" },
  "high-school-work": { zh: "高中就业", en: "High school to work" },
  "licence-work": { zh: "Licence 学位", en: "Licence degree" },
  "licence-master": { zh: "Master 学位", en: "Master degree" },
  "vocational-bts": { zh: "BTS 职业文凭", en: "BTS vocational diploma" },
  "england-alevel-bachelor": { zh: "A-level→本科", en: "A levels to bachelor" },
  "england-tlevel-work": { zh: "T Level 就业", en: "T Level to work" },
  "scotland-bachelor": { zh: "苏格兰四年制本科", en: "Scottish four-year bachelor" },
  "eleven-year-bachelor": { zh: "本科学历", en: "Bachelor degree" },
  "eleven-year-specialist": { zh: "专家学位", en: "Specialist degree" },
  "after-grade9-vocational": { zh: "中职教育", en: "Vocational education" },
  "university-work": { zh: "大学学历", en: "University degree" },
  "senmon-work": { zh: "专门学校", en: "Professional training college" },
  "kosen-work": { zh: "高专教育", en: "KOSEN education" },
  "traditional-10plus2-bachelor3": { zh: "三年制本科", en: "Three-year bachelor" },
  "nep-four-year-bachelor": { zh: "四年制本科", en: "Four-year bachelor" },
  "class10-iti": { zh: "ITI 职业培训", en: "ITI vocational training" }
};

function presetCaseLabel(preset: LifePreset, locale: LifeCountLocale) {
  const labels = CASE_LABELS[preset.pathId];
  return locale === "en" ? labels.en : labels.zh;
}

function setCellStyle(
  element: HTMLElement,
  key: ReturnType<typeof cellColorKey>,
  status: LifeCellStatus
) {
  element.dataset.status = status;
  element.dataset.color = key;
  if (key === "elapsed" || key === "future" || key === "current") {
    element.style.removeProperty("--cell-color");
    return;
  }
  element.style.setProperty("--cell-color", COLOR_VARIABLES[key]);
}

function cellBackground(
  key: ReturnType<typeof cellColorKey>,
  status: LifeCellStatus,
  neutralFuture = false,
  dense = false
) {
  const stageColor = key === "elapsed" || key === "future" || key === "current"
    ? null
    : COLOR_VARIABLES[key];
  if (status === "current") {
    return "var(--lifecount-current)";
  }
  if (neutralFuture || status === "future") {
    return "transparent";
  }
  if (key === "elapsed") return dense
    ? "color-mix(in srgb, var(--fg-muted) 32%, var(--lifecount-chalk))"
    : "color-mix(in srgb, var(--fg-muted) 42%, var(--bg))";
  if (key === "current") return "color-mix(in srgb, var(--fg-strong) 38%, var(--bg))";
  if (stageColor) {
    return dense
      ? `color-mix(in srgb, ${stageColor} 76%, var(--lifecount-chalk))`
      : `color-mix(in srgb, ${stageColor} 82%, var(--bg))`;
  }
  return "var(--bg)";
}

function cellBorderColor(
  key: ReturnType<typeof cellColorKey>,
  status: LifeCellStatus,
  neutralFuture = false
) {
  const stageColor = key === "elapsed" || key === "future" || key === "current"
    ? null
    : COLOR_VARIABLES[key];
  if (status === "elapsed" || status === "current" || key === "elapsed" || key === "current") {
    return "transparent";
  }
  if (neutralFuture || status === "future") {
    if (neutralFuture || !stageColor) {
      return "color-mix(in srgb, var(--fg-muted) 26%, transparent)";
    }
    return `color-mix(in srgb, ${stageColor} 48%, var(--fg-muted))`;
  }
  return "color-mix(in srgb, var(--fg-strong) 14%, transparent)";
}

function resolveCssColor(element: HTMLElement, value: string) {
  const probe = document.createElement("span");
  probe.style.position = "absolute";
  probe.style.visibility = "hidden";
  probe.style.backgroundColor = value;
  element.append(probe);
  const resolved = getComputedStyle(probe).backgroundColor;
  probe.remove();
  return resolved || value;
}

function renderCountryOptions(
  root: HTMLElement,
  config: LifeCountConfig,
  state: LifeCountState,
  messages: LifeCountMessages
) {
  const select = root.querySelector<HTMLSelectElement>("[data-lifecount-country]");
  if (!select) return;

  select.replaceChildren(
    ...[...new Set(config.presets.map((preset) => preset.countryId))].map((countryId) => {
      const option = document.createElement("option");
      option.value = countryId;
      option.textContent = messages.countryLabels[countryId];
      return option;
    })
  );
  select.value = state.countryId;
  select.disabled = Boolean(state.biographyId);
  select.setAttribute("aria-label", messages.selectCountry);
}

function renderPresetOptions(
  root: HTMLElement,
  config: LifeCountConfig,
  state: LifeCountState,
  messages: LifeCountMessages,
  locale: LifeCountLocale
) {
  const select = root.querySelector<HTMLSelectElement>("[data-lifecount-preset]");
  if (!select) return;

  select.replaceChildren(
    ...config.presets
      .filter((preset) => preset.countryId === state.countryId)
      .map((preset) => {
        const option = document.createElement("option");
        option.value = preset.id;
        option.textContent = presetCaseLabel(preset, locale);
        return option;
      })
  );
  select.value = state.presetId;
  select.disabled = Boolean(state.biographyId);
  select.setAttribute("aria-label", messages.selectCase);
}

function renderTypicalOptions(
  root: HTMLElement,
  config: LifeCountConfig,
  state: LifeCountState,
  locale: LifeCountLocale
) {
  const countrySelect = root.querySelector<HTMLSelectElement>("[data-typical-country]");
  const presetSelect = root.querySelector<HTMLSelectElement>("[data-typical-preset]");
  if (!countrySelect || !presetSelect) return;

  const countries = [...new Set(config.presets.map((preset) => preset.countryId))];
  const typicalCountry = countries.includes(state.ledger.typical.countryId)
    ? state.ledger.typical.countryId
    : countries[0];
  countrySelect.replaceChildren(...countries.map((countryId) => {
    const option = document.createElement("option");
    option.value = countryId;
    option.textContent = lifeCountMessages[locale].countryLabels[countryId];
    return option;
  }));
  countrySelect.value = typicalCountry;

  const presets = config.presets.filter((preset) => preset.countryId === typicalCountry);
  const typicalPreset = presets.some((preset) => preset.id === state.ledger.typical.presetId)
    ? state.ledger.typical.presetId
    : presets[0]?.id ?? "";
  presetSelect.replaceChildren(...presets.map((preset) => {
    const option = document.createElement("option");
    option.value = preset.id;
    option.textContent = presetCaseLabel(preset, locale);
    return option;
  }));
  presetSelect.value = typicalPreset;
  countrySelect.setAttribute("aria-label", locale === "en" ? "Select typical country" : "选择典型履历国家");
  presetSelect.setAttribute("aria-label", locale === "en" ? "Select typical template" : "选择典型履历模板");
}

function renderBiographyOptions(
  root: HTMLElement,
  state: LifeCountState,
  messages: LifeCountMessages
) {
  const picker = root.querySelector<HTMLElement>("[data-lifecount-biography-picker]");
  const select = root.querySelector<HTMLSelectElement>("[data-lifecount-biography]");
  if (!picker || !select) return;

  select.replaceChildren(
    ...lifeBiographyProfiles.map((profile) => {
      const option = document.createElement("option");
      option.value = profile.id;
      option.textContent = state.locale === "en" ? profile.nameEn : profile.nameZh;
      return option;
    })
  );
  select.value = state.biographyId ?? lifeBiographyProfiles[0]?.id ?? "";
  select.setAttribute("aria-label", messages.selectBiography);
  picker.hidden = false;
}

function createSourceLink(url: string, label: string, className = "lifecount-source-link") {
  const link = document.createElement("a");
  link.className = className;
  link.href = url;
  link.target = "_blank";
  link.rel = "noreferrer";
  link.setAttribute("aria-label", label);
  link.title = label;
  link.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 3h7v7"></path><path d="M10 14 21 3"></path><path d="M21 14v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5"></path></svg>';
  return link;
}

function sourceUrlForEvent(countryId: LifePresetCountryId, event: LifeAnnotationEvent) {
  if (event.sourceUrl) return event.sourceUrl;
  const sources = lifeCountryWikiSources[countryId];
  if (event.type === "demographic") return sources.demographics;
  if (event.label.includes("驾驶")) return sources.driving;
  if (/退休|养老金|退出劳动/.test(event.label)) return sources.retirement;
  return sources.ageOfMajority;
}

function sourceLinkLabel(url: string, locale: LifeCountLocale) {
  const isWikipedia = url.includes("wikipedia.org");
  if (locale === "en") {
    return isWikipedia ? "Open Wikipedia source" : "Open data source";
  }
  return isWikipedia ? "打开 Wikipedia 来源" : "打开数据来源";
}

function splitEventReference(label: string) {
  const match = label.match(/^(.+?)[（(]((?:\d{4})(?:[–-]\d{4})?(?:[，,].*)?)[）)]$/);
  return match
    ? { title: match[1], reference: match[2] }
    : { title: label, reference: null };
}

function formatEventDataYear(reference: string, locale: LifeCountLocale) {
  const match = reference.match(/^(\d{4}(?:[–-]\d{4})?)(?:[，,](.+))?$/);
  if (!match) return reference;
  const year = match[1];
  const context = match[2]?.trim();
  if (locale === "en") {
    return context ? `${year} data (${context})` : `${year} data`;
  }
  return context ? `${year} 年数据（${context}）` : `${year} 年数据`;
}

function sourceUrlForSpecialPeriod(countryId: LifePresetCountryId, period: LifeSpecialPeriod) {
  if (period.sourceUrl) return period.sourceUrl;
  return /(工作|任期|就业|雇主)/u.test(period.label)
    ? lifeCountryWikiSources[countryId].jobTenure
    : lifeCountryWikiSources[countryId].demographics;
}

function renderLegend(
  root: HTMLElement,
  stages: LifeStage[],
  messages: LifeCountMessages,
  countryId: LifePresetCountryId,
  locale: LifeCountLocale,
  biography: LifeBiographyProfile | null
) {
  const legend = root.querySelector<HTMLElement>("[data-lifecount-legend]");
  if (!legend) return;
  legend.replaceChildren();

  for (const stage of stages) {
    const item = document.createElement("span");
    item.className = "lifecount-legend-item";
    item.setAttribute("role", "listitem");
    const dot = document.createElement("i");
    dot.setAttribute("aria-hidden", "true");
    dot.style.setProperty("--legend-color", COLOR_VARIABLES[stage.color]);
    const label = document.createElement("span");
    label.textContent = locale === "en"
      ? stage.labelEn ?? messages.stageLabels[stage.id]
      : stage.labelZh ?? messages.stageLabels[stage.id];
    item.append(dot, label);
    legend.append(item);
  }

  const statusItems = [
    ["elapsed", messages.cellStatus.elapsed],
    ["current", messages.cellStatus.current],
    ["future", messages.cellStatus.future]
  ] as const;
  for (const [status, labelText] of statusItems) {
    const item = document.createElement("span");
    item.className = "lifecount-legend-item lifecount-status-legend-item";
    item.setAttribute("role", "listitem");
    const dot = document.createElement("i");
    dot.className = "lifecount-status-legend-dot";
    dot.dataset.status = status;
    dot.setAttribute("aria-hidden", "true");
    const label = document.createElement("span");
    label.textContent = labelText;
    item.append(dot, label);
    legend.append(item);
  }

  const sourceItem = document.createElement("span");
  sourceItem.className = "lifecount-legend-source";
  sourceItem.setAttribute("role", "listitem");
  sourceItem.append(
    createSourceLink(
      biography?.sourceUrl ?? lifeCountryWikiSources[countryId].education,
      biography
        ? sourceLinkLabel(biography.sourceUrl, locale)
        : locale === "en"
          ? "Open education source on Wikipedia"
          : "在 Wikipedia 查看教育阶段来源"
    )
  );
  legend.append(sourceItem);
}

function renderStages(
  root: HTMLElement,
  stages: LifeStage[],
  messages: LifeCountMessages,
  locale: LifeCountLocale,
  selector = "[data-lifecount-stage-list]"
) {
  const list = root.querySelector<HTMLElement>(selector);
  if (!list) return;
  list.replaceChildren();

  for (const stage of stages) {
    const row = document.createElement("article");
    row.className = "lifecount-stage-row";

    const dot = document.createElement("i");
    dot.className = "lifecount-stage-dot";
    dot.setAttribute("aria-hidden", "true");
    dot.style.background = COLOR_VARIABLES[stage.color];

    const copy = document.createElement("div");
    copy.className = "lifecount-stage-copy";
    const title = document.createElement("strong");
    title.textContent = localizedStageTitle(stage, messages, locale);
    const dates = document.createElement("span");
    const end =
      stage.endDate === OPEN_ENDED_STAGE_END_DATE
        ? messages.ongoing
        : formatDateForDisplay(stage.endDate, locale);
    dates.textContent = `${formatDateForDisplay(stage.startDate, locale)} — ${end}`;
    copy.append(title, dates);
    row.append(dot, copy);
    list.append(row);
  }
}

function localizedStageTitle(stage: LifeStage, messages: LifeCountMessages, locale: LifeCountLocale) {
  return locale === "en"
    ? stage.labelEn ?? messages.stageLabels[stage.id]
    : stage.labelZh ?? messages.stageLabels[stage.id];
}

function renderAnnotationList(
  root: HTMLElement,
  items: Array<{ title: string; date: string; detail: string; color: LifeColor }>,
  selector: string
) {
  const list = root.querySelector<HTMLElement>(selector);
  if (!list) return;
  list.replaceChildren();
  for (const item of items) {
    const row = document.createElement("article");
    row.className = "lifecount-event-row";
    row.style.setProperty("--lifecount-personal-event-color", personalEventThemeColor(item.color));
    const dot = document.createElement("i");
    dot.className = "lifecount-stage-dot";
    dot.setAttribute("aria-hidden", "true");
    dot.style.background = COLOR_VARIABLES[item.color];
    const copy = document.createElement("div");
    copy.className = "lifecount-event-copy";
    const title = document.createElement("strong");
    title.textContent = item.title;
    const detail = document.createElement("span");
    detail.textContent = `${item.date} · ${item.detail}`;
    copy.append(title, detail);
    row.append(dot, copy);
    list.append(row);
  }
}

function stageDatesForBiography(
  birthday: string,
  profile: LifeBiographyProfile
): LifeStage[] {
  return profile.stages.flatMap((stage): LifeStage[] => {
    const startDate = anniversary(birthday, stage.startAge * 12);
    if (stage.id === "work" && stage.endAge === null) {
      return [{
        id: "work",
        startDate,
        endDate: profile.deathDate ?? OPEN_ENDED_STAGE_END_DATE,
        color: stage.color,
        labelZh: stage.labelZh,
        labelEn: stage.labelEn
      } satisfies LifeStage];
    }
    const endDate = anniversary(birthday, (stage.endAge ?? stage.startAge) * 12);
    return [{
      id: stage.id,
      startDate,
      endDate: addDays(endDate, -1),
      color: stage.color,
      labelZh: stage.labelZh,
      labelEn: stage.labelEn
    } satisfies LifeStage];
  });
}

function formatDateForDisplay(value: string, locale: LifeCountLocale) {
  return new Intl.DateTimeFormat(locale, {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "UTC"
  }).format(new Date(`${value}T00:00:00Z`));
}

function renderStaticCopy(
  root: HTMLElement,
  messages: LifeCountMessages
) {
  setText(root, "[data-lifecount-title]", messages.pageTitle);
  setText(root, "[data-lifecount-stages-title]", messages.stages);
  setText(root, "[data-lifecount-settings-title]", messages.settingsTitle);
  setText(root, "[data-lifecount-birthday-label]", messages.birthday);
  setText(root, "[data-lifecount-display-age-label]", messages.displayAge);
  setText(root, "[data-lifecount-biography-birthday-label]", messages.birthday);
  setText(root, "[data-lifecount-biography-display-age-label]", messages.displayAge);
  setText(root, "[data-lifecount-biography-field-label]", messages.biographyField);
  setText(
    root,
    "[data-lifecount-country-field-label]",
    messages.selectCountry === "选择国家" ? "国家" : "Country"
  );
  setText(
    root,
    "[data-lifecount-preset-field-label]",
    messages.selectCase === "选择典型人生案例" ? "模板" : "Template"
  );
  setLabel(root, "[data-lifecount-settings]", messages.settings);
  setLabel(root, "[data-lifecount-stages]", messages.stagesOpen);
  setLabel(root, "[data-lifecount-stages-close]", messages.close);
  setLabel(root, "[data-lifecount-country]", messages.selectCountry);
  setLabel(root, "[data-lifecount-preset]", messages.selectCase);
  setLabel(root, "[data-lifecount-biography-birthday]", messages.birthday);
  setLabel(root, "[data-lifecount-biography-display-age]", messages.displayAge);
  setLabel(root, "[data-lifecount-gender]", messages.selectGender);
  setLabel(root, "[data-lifecount-language]", messages.languageButtonLabel);
  setText(
    root,
    "[data-lifecount-language-label]",
    messages.languageButton === "EN" ? "中文" : "English"
  );
  setLabel(root, "[data-lifecount-stage-annotations-toggle]", messages.stageAnnotationsToggle);
  setLabel(root, "[data-lifecount-celebrity-annotations-toggle]", messages.celebrityDeathsToggle);
  setLabel(root, "[data-lifecount-biography-toggle]", messages.biographyToggle);
  setLabel(root, "[data-lifecount-github]", messages.githubRepository);
  setLabel(root, "[data-lifecount-share]", messages.snapshotShare);
  setLabel(
    root,
    "[data-lifecount-theme]",
    document.documentElement.classList.contains("dark")
      ? messages.themeLight
      : messages.themeDark
  );
  root
    .querySelector<HTMLElement>("[data-lifecount-brand-nav]")
    ?.setAttribute(
      "aria-label",
      messages.languageButton === "EN" ? "站点导航" : "Site navigation"
    );
  setLabel(root, "[data-lifecount-legend]", messages.legend);

  const language = root.querySelector<HTMLSelectElement>("[data-lifecount-language]");
  if (language) {
    const isEnglish = messages.languageButton !== "EN";
    language.value = isEnglish ? "en" : "zh-CN";
    language.closest(".lifecount-language-select")?.classList.toggle("is-english", isEnglish);
  }

  const drawer = root.querySelector<HTMLDialogElement>("[data-lifecount-stages-drawer]");
  drawer?.setAttribute("aria-label", messages.stages);
  root.querySelector<HTMLSelectElement>("[data-lifecount-unit-select]")?.setAttribute("aria-label", messages.selectUnit);
  root.querySelector<HTMLElement>("[data-lifecount-unit-segments]")?.setAttribute("aria-label", messages.selectUnit);
  const skipLink = document.querySelector<HTMLAnchorElement>("[data-skip-to-main]");
  if (skipLink) skipLink.textContent = messages.skipToMain;
}

function closeCustomSelectMenus(root: HTMLElement) {
  root.querySelectorAll<HTMLElement>("[data-lifecount-select-menu]").forEach((menu) => {
    menu.hidden = true;
    menu.closest<HTMLElement>("[data-lifecount-custom-select]")
      ?.querySelector<HTMLButtonElement>("[data-lifecount-select-trigger]")
      ?.setAttribute("aria-expanded", "false");
  });
}

function syncCustomSelectMenus(root: HTMLElement) {
  root.querySelectorAll<HTMLElement>("[data-lifecount-custom-select]").forEach((wrapper) => {
    const select = wrapper.querySelector<HTMLSelectElement>(".lifecount-native-select");
    const trigger = wrapper.querySelector<HTMLButtonElement>("[data-lifecount-select-trigger]");
    const menu = wrapper.querySelector<HTMLElement>("[data-lifecount-select-menu]");
    if (!select || !trigger || !menu) return;

    const selectedOption = select.selectedOptions[0];
    const value = wrapper.querySelector<HTMLElement>(
      "[data-lifecount-language-label], [data-lifecount-unit-label], [data-lifecount-country-value], [data-lifecount-preset-value], [data-lifecount-biography-value], [data-personal-import-country-value], [data-personal-import-template-value], [data-personal-event-kind-value], [data-personal-event-color-value], [data-typical-country-value], [data-typical-preset-value]"
    );
    if (value) value.textContent = select.dataset.displayLabel ?? selectedOption?.textContent ?? "";
    trigger.disabled = select.disabled;
    trigger.setAttribute("aria-label", select.getAttribute("aria-label") ?? "");
    trigger.setAttribute("aria-expanded", "false");

    menu.replaceChildren(
      ...[...select.options].map((option) => {
        const item = document.createElement("button");
        item.type = "button";
        item.className = "lifecount-select-option";
        item.setAttribute("role", "option");
        item.setAttribute("aria-selected", String(option.value === select.value));
        item.dataset.value = option.value;
        const check = document.createElement("span");
        check.className = "lifecount-select-option-check";
        check.textContent = "✓";
        check.setAttribute("aria-hidden", "true");
        const label = document.createElement("span");
        label.textContent = option.textContent ?? option.value;
        item.append(label, check);
        item.addEventListener("click", () => {
          select.value = option.value;
          select.dispatchEvent(new Event("change", { bubbles: true }));
          closeCustomSelectMenus(root);
          trigger.focus();
        });
        return item;
      })
    );
    menu.hidden = true;
  });
}

function setupCustomSelectMenus(root: HTMLElement) {
  const wrappers = [...root.querySelectorAll<HTMLElement>("[data-lifecount-custom-select]")];
  if (!wrappers.length) return;

  const closeMenus = () => closeCustomSelectMenus(root);
  wrappers.forEach((wrapper) => {
    const trigger = wrapper.querySelector<HTMLButtonElement>("[data-lifecount-select-trigger]");
    const menu = wrapper.querySelector<HTMLElement>("[data-lifecount-select-menu]");
    if (!trigger || !menu) return;

    trigger.addEventListener("click", () => {
      if (trigger.disabled) return;
      const willOpen = menu.hidden;
      closeMenus();
      menu.hidden = !willOpen;
      trigger.setAttribute("aria-expanded", String(willOpen));
    });
    trigger.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" && event.key !== " " && event.key !== "ArrowDown") return;
      event.preventDefault();
      trigger.click();
    });
  });

  document.addEventListener("click", (event) => {
    const target = event.target as Node;
    if (!wrappers.some((wrapper) => wrapper.contains(target))) closeMenus();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeMenus();
  });
  syncCustomSelectMenus(root);
}


function localizedPersonalStageTitle(stage: PersonalStage, messages: LifeCountMessages) {
  return messages.stageLabels[stage.title as LifeStage["id"]] ?? stage.title;
}

function personalStagesForGrid(stages: PersonalStage[], messages: LifeCountMessages): LifeStage[] {
  return stages.map((stage) => ({
    id: stage.id as LifeStage["id"],
    startDate: stage.startDate,
    endDate: stage.endDate ?? OPEN_ENDED_STAGE_END_DATE,
    color: stage.color,
    labelZh: localizedPersonalStageTitle(stage, messages),
    labelEn: localizedPersonalStageTitle(stage, messages)
  }));
}

function renderPersonalStageList(
  root: HTMLElement,
  ledger: PersonalLedger,
  locale: LifeCountLocale,
  messages: LifeCountMessages,
  deleteStageId: string | null
) {
  const list = root.querySelector<HTMLElement>("[data-personal-stage-list]");
  const empty = root.querySelector<HTMLElement>("[data-personal-stage-empty]");
  if (!list || !empty) return;
  list.replaceChildren();
  empty.hidden = ledger.stages.length > 0;
  empty.textContent = locale === "en"
    ? "There are currently no life stages."
    : "当前人生阶段为空";

  for (const stage of ledger.stages) {
    const row = document.createElement("article");
    row.className = "lifecount-stage-row lifecount-personal-stage-row";
    row.dataset.personalStageId = stage.id;
    const dot = document.createElement("i");
    dot.className = "lifecount-stage-dot";
    dot.style.background = COLOR_VARIABLES[stage.color];
    const copy = document.createElement("div");
    copy.className = "lifecount-stage-copy";
    const title = document.createElement("strong");
    title.textContent = localizedPersonalStageTitle(stage, messages);
    const dates = document.createElement("span");
    dates.textContent = `${formatDateForDisplay(stage.startDate, locale)} — ${stage.endDate ? formatDateForDisplay(stage.endDate, locale) : messages.ongoing}`;
    copy.append(title, dates);
    const actions = document.createElement("div");
    actions.className = "lifecount-stage-actions";
    if (deleteStageId === stage.id) {
      const confirm = document.createElement("button");
      confirm.type = "button";
      confirm.textContent = locale === "en" ? "Confirm" : "确认删除";
      confirm.dataset.personalConfirmDeleteStage = stage.id;
      const cancel = document.createElement("button");
      cancel.type = "button";
      cancel.textContent = locale === "en" ? "Cancel" : "取消";
      cancel.dataset.personalCancelDeleteStage = stage.id;
      actions.append(confirm, cancel);
    } else {
      const edit = document.createElement("button");
      edit.type = "button";
      edit.className = "lifecount-header-button lifecount-list-action-button";
      edit.setAttribute("aria-label", locale === "en" ? "Edit stage" : "编辑阶段");
      edit.title = locale === "en" ? "Edit stage" : "编辑阶段";
      edit.dataset.personalEditStage = stage.id;
      const editIcon = document.createElement("img");
      editIcon.src = "/lifecount/icons/square-pen.svg";
      editIcon.alt = "";
      editIcon.setAttribute("aria-hidden", "true");
      const editLabel = document.createElement("span");
      editLabel.className = "lifecount-visually-hidden";
      editLabel.textContent = locale === "en" ? "Edit stage" : "编辑阶段";
      edit.append(editIcon, editLabel);
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "lifecount-header-button lifecount-list-action-button";
      remove.setAttribute("aria-label", locale === "en" ? "Delete stage" : "删除阶段");
      remove.title = locale === "en" ? "Delete stage" : "删除阶段";
      remove.dataset.personalDeleteStage = stage.id;
      const removeIcon = document.createElement("img");
      removeIcon.src = "/lifecount/icons/trash.svg";
      removeIcon.alt = "";
      removeIcon.setAttribute("aria-hidden", "true");
      const removeLabel = document.createElement("span");
      removeLabel.className = "lifecount-visually-hidden";
      removeLabel.textContent = locale === "en" ? "Delete stage" : "删除阶段";
      remove.append(removeIcon, removeLabel);
      actions.append(edit, remove);
    }
    row.append(dot, copy, actions);
    list.append(row);
  }
}

function renderPersonalEventList(
  root: HTMLElement,
  ledger: PersonalLedger,
  locale: LifeCountLocale,
  filter: LifeCountState["personalEventFilter"],
  deleteEventId: string | null
) {
  const list = root.querySelector<HTMLElement>("[data-personal-event-list]");
  const empty = root.querySelector<HTMLElement>("[data-personal-event-empty]");
  if (!list || !empty) return;
  list.replaceChildren();
  const events = ledger.events.filter((event) =>
    filter === "rail" ? event.showInRail : filter === "goal" ? event.kind === "goal" : true
  );
  empty.hidden = events.length > 0;
  empty.textContent = locale === "en" ? "There are currently no life events." : "当前人生事件为空";
  for (const event of events.sort((left, right) => left.date.localeCompare(right.date))) {
    const row = document.createElement("article");
    row.className = "lifecount-event-row";
    row.dataset.personalEventId = event.id;
    row.dataset.personalEventDate = event.date;
    row.style.setProperty("--lifecount-personal-event-color", personalEventThemeColor(event.color));
    const dot = document.createElement("i");
    dot.className = "lifecount-stage-dot";
    dot.setAttribute("aria-hidden", "true");
    dot.style.background = COLOR_VARIABLES[event.color];
    const copy = document.createElement("div");
    copy.className = "lifecount-event-copy";
    const title = document.createElement("strong");
    title.textContent = event.title;
    const meta = document.createElement("span");
    meta.textContent = `${formatDateForDisplay(event.date, locale)} · ${event.kind === "goal" ? (locale === "en" ? "Goal" : "目标锚点") : event.kind === "turning-point" ? (locale === "en" ? "Turning point" : "转折") : (locale === "en" ? "Memory" : "回忆")}`;
    copy.append(title, meta);
    const actions = document.createElement("div");
    actions.className = "lifecount-event-actions";
    if (deleteEventId === event.id) {
      const confirm = document.createElement("button");
      confirm.type = "button";
      confirm.textContent = locale === "en" ? "Confirm" : "确认删除";
      confirm.dataset.personalConfirmDeleteEvent = event.id;
      const cancel = document.createElement("button");
      cancel.type = "button";
      cancel.textContent = locale === "en" ? "Cancel" : "取消";
      cancel.dataset.personalCancelDeleteEvent = event.id;
      actions.append(confirm, cancel);
    } else {
      const edit = document.createElement("button");
      edit.type = "button";
      edit.className = "lifecount-header-button lifecount-list-action-button";
      edit.setAttribute("aria-label", locale === "en" ? "Edit event" : "编辑事件");
      edit.title = locale === "en" ? "Edit event" : "编辑事件";
      edit.dataset.personalEditEvent = event.id;
      const editIcon = document.createElement("img");
      editIcon.src = "/lifecount/icons/square-pen.svg";
      editIcon.alt = "";
      editIcon.setAttribute("aria-hidden", "true");
      const editLabel = document.createElement("span");
      editLabel.className = "lifecount-visually-hidden";
      editLabel.textContent = locale === "en" ? "Edit event" : "编辑事件";
      edit.append(editIcon, editLabel);
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "lifecount-header-button lifecount-list-action-button";
      remove.setAttribute("aria-label", locale === "en" ? "Delete event" : "删除事件");
      remove.title = locale === "en" ? "Delete event" : "删除事件";
      remove.dataset.personalDeleteEvent = event.id;
      const removeIcon = document.createElement("img");
      removeIcon.src = "/lifecount/icons/trash.svg";
      removeIcon.alt = "";
      removeIcon.setAttribute("aria-hidden", "true");
      const removeLabel = document.createElement("span");
      removeLabel.className = "lifecount-visually-hidden";
      removeLabel.textContent = locale === "en" ? "Delete event" : "删除事件";
      remove.append(removeIcon, removeLabel);
      actions.append(edit, remove);
    }
    row.append(dot, copy, actions);
    list.append(row);
  }
}

function personalEventMarkerByCell(cells: LifeCell[], events: PersonalEvent[], today: string) {
  const markers = new Map<number, "past" | "goal">();
  if (!cells.length || !events.length) return markers;
  for (const event of events) {
    let lo = 0;
    let hi = cells.length - 1;
    let match = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      const cell = cells[mid];
      if (event.date < cell.start) {
        hi = mid - 1;
      } else if (event.date > cell.end) {
        lo = mid + 1;
      } else {
        match = mid;
        break;
      }
    }
    if (match < 0) continue;
    const marker: "past" | "goal" = event.kind === "goal" || event.date > today ? "goal" : "past";
    // Past/current solid dot takes visual precedence if both share one cell.
    if (markers.get(match) !== "past") {
      markers.set(match, marker);
    }
  }
  return markers;
}

function personalEventsInCell(ledger: PersonalLedger, cell: LifeCell) {
  return ledger.events.filter((event) => cell.start <= event.date && event.date <= cell.end);
}

function nextPersonalId(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

const PERSONAL_COLORS: LifeColor[] = ["blue", "cyan", "green", "orange", "pink", "purple", "red", "sand"];

const PERSONAL_EVENT_THEME_COLORS: Record<LifeColor, string> = {
  blue: "var(--life-event-blue)",
  cyan: "var(--life-event-cyan)",
  green: "var(--life-event-green)",
  orange: "var(--life-event-orange)",
  pink: "var(--life-event-pink)",
  purple: "var(--life-event-purple)",
  red: "var(--life-event-red)",
  sand: "var(--life-event-sand)"
};

function personalEventThemeColor(color: LifeColor) {
  return PERSONAL_EVENT_THEME_COLORS[color];
}

function renderPersonalImportOptions(root: HTMLElement, config: LifeCountConfig, state: LifeCountState, kind: "stages" | "events") {
  const dialog = root.querySelector<HTMLElement>(`[data-personal-template-dialog="${kind}"]`);
  const countrySelect = dialog?.querySelector<HTMLSelectElement>("[data-personal-import-country]");
  const templateSelect = dialog?.querySelector<HTMLSelectElement>("[data-personal-import-template-select]");
  if (!countrySelect || !templateSelect) return;
  const messages = lifeCountMessages[state.locale];
  const countries = [...new Set(config.presets.map((preset) => preset.countryId))];
  countrySelect.replaceChildren(...countries.map((countryId) => {
    const option = document.createElement("option");
    option.value = countryId;
    option.textContent = messages.countryLabels[countryId];
    return option;
  }));
  countrySelect.value = state.ledger.typical.countryId || state.countryId;
  const renderTemplates = () => {
    templateSelect.replaceChildren(...config.presets.filter((preset) => preset.countryId === countrySelect.value).map((preset) => {
      const option = document.createElement("option");
      option.value = preset.id;
      option.textContent = presetCaseLabel(preset, state.locale);
      return option;
    }));
    templateSelect.value = config.presets.find((preset) => preset.id === state.ledger.typical.presetId && preset.countryId === countrySelect.value)?.id ?? templateSelect.options[0]?.value ?? "";
    syncCustomSelectMenus(root);
  };
  renderTemplates();
  countrySelect.onchange = renderTemplates;
}

function openPersonalDialog(root: HTMLElement, selector: string) {
  root.querySelectorAll<HTMLElement>("[data-personal-template-dialog], [data-personal-stage-dialog], [data-personal-event-dialog]").forEach((dialog) => {
    dialog.hidden = true;
  });
  const dialog = root.querySelector<HTMLElement>(selector);
  if (!dialog) return;
  dialog.hidden = false;
  window.requestAnimationFrame(() => dialog.querySelector<HTMLElement>("input, select, textarea, button")?.focus());
}

function closePersonalDialogs(root: HTMLElement, source?: HTMLElement) {
  root.querySelectorAll<HTMLElement>("[data-personal-template-dialog], [data-personal-stage-dialog], [data-personal-event-dialog]").forEach((dialog) => {
    dialog.hidden = true;
  });
  const popover = source?.closest<HTMLElement>("[data-sw-popover]")
    ?? root.querySelector<HTMLElement>("[data-sw-popover][data-state=\"open\"]");
  const trigger = popover?.querySelector<HTMLElement>("[data-sw-popover-trigger][data-state=\"open\"]");
  trigger?.click();
}

function setupSettings(root: HTMLElement, config: LifeCountConfig, state: LifeCountState, renderPage: () => void) {
  const dialogRoot = root.querySelector<HTMLElement>("[data-lifecount-settings-surface]");
  const dialog = root.querySelector<HTMLDialogElement>("[data-lifecount-settings-dialog]");
  const button = root.querySelector<HTMLButtonElement>("[data-lifecount-settings]");
  const closeButton = root.querySelector<HTMLButtonElement>("[data-lifecount-settings-cancel]");
  const birthday = root.querySelector<HTMLInputElement>("[data-lifecount-birthday]");
  const displayAge = root.querySelector<HTMLInputElement>("[data-lifecount-display-age]");
  const biographyDisplayAge = root.querySelector<HTMLInputElement>("[data-lifecount-biography-display-age]");
  if (!dialogRoot || !dialog || !button || !birthday || !displayAge || !biographyDisplayAge) return;
  const dialogController = createDialog(dialogRoot);
  if (!dialogController.getOpen()) {
    if (dialog.open) dialog.close();
    dialog.hidden = true;
    dialog.setAttribute("data-state", "closed");
    dialogRoot.setAttribute("data-state", "closed");
  }
  const closeSettings = () => {
    const activeDialog = root.querySelector<HTMLDialogElement>("[data-lifecount-settings-dialog]");
    const activeDialogRoot = root.querySelector<HTMLElement>("[data-lifecount-settings-surface]");
    dialogController.close();
    requestAnimationFrame(() => {
      if (!activeDialog || !activeDialog.open) return;
      activeDialog.close();
      activeDialog.hidden = true;
      activeDialog.setAttribute("data-state", "closed");
      activeDialogRoot?.setAttribute("data-state", "closed");
    });
  };
  const positionDialog = () => {
    if (!dialog.open) return;
    const buttonRect = button.getBoundingClientRect();
    const height = dialog.getBoundingClientRect().height;
    dialog.style.setProperty("--lifecount-settings-top", `${Math.min(buttonRect.bottom + 8, Math.max(8, window.innerHeight - height - 8))}px`);
    dialog.style.setProperty("--lifecount-settings-right", `${Math.max(8, window.innerWidth - buttonRect.right)}px`);
  };
  dialogController.subscribe("openChange", (open) => {
    if (!open) return;
    birthday.value = state.ledger.profile.birthday;
    displayAge.value = state.ledger.profile.displayAge ? String(state.ledger.profile.displayAge) : "";
    syncCossDatePickers(root, state.locale);
    requestAnimationFrame(positionDialog);
  });
  closeButton?.addEventListener("click", closeSettings, { capture: true });
  root.addEventListener("click", (event) => {
    const target = event.target as Element | null;
    if (target?.closest("[data-lifecount-settings-cancel]")) closeSettings();
  }, { capture: true });
  window.addEventListener("resize", positionDialog);
  window.addEventListener("wheel", (event) => {
    if (!dialog.open) return;
    const target = event.target as Element | null;
    if (target?.closest(".coss-calendar-popover")) return;
    const rect = dialog.getBoundingClientRect();
    if (event.clientX >= rect.left && event.clientX <= rect.right && event.clientY >= rect.top && event.clientY <= rect.bottom) return;
    event.preventDefault();
    closeSettings();
  }, { capture: true, passive: false });
  const commitProfile = () => {
    if (!birthday.value || !displayAge.validity.valid) return;
    state.ledger.profile.birthday = birthday.value;
    state.ledger.profile.displayAge = Number(displayAge.value);
    state.birthday = birthday.value;
    config.displayAge = Number(displayAge.value);
    state.ledger.activeView = "me";
    state.settingsTab = "me";
    persistPersonalLedger(window.localStorage, state.ledger);
    renderPage();
  };
  birthday.addEventListener("change", commitProfile);
  displayAge.addEventListener("change", commitProfile);
  biographyDisplayAge.addEventListener("change", () => {
    if (!biographyDisplayAge.validity.valid) return;
    const value = Number(biographyDisplayAge.value);
    config.displayAge = value;
    state.ledger.profile.displayAge = value;
    persistPersonalLedger(window.localStorage, state.ledger);
    renderPage();
  });
}

function setupLanguageSwitcher(root: HTMLElement, state: LifeCountState, renderPage: () => void) {
  root.querySelector<HTMLSelectElement>("[data-lifecount-language]")?.addEventListener("change", (event) => {
    state.locale = resolveLifeCountLocale((event.currentTarget as HTMLSelectElement).value);
    state.ledger.locale = state.locale;
    updateUrl({ lang: state.locale });
    persistPersonalLedger(window.localStorage, state.ledger);
    renderPage();
  });
}

function persistTheme(theme: "light" | "dark") {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Theme switching still works when storage is unavailable.
  }
}

function applyTheme(theme: "light" | "dark", renderPage: () => void) {
  const isDark = theme === "dark";
  document.documentElement.classList.toggle("dark", isDark);
  document
    .querySelector<HTMLMetaElement>('meta[name="theme-color"]')
    ?.setAttribute("content", isDark ? "#0c0c0e" : "#ffffff");
  renderPage();
}

function setThemeButtonBusy(busy: boolean) {
  document
    .querySelectorAll<HTMLButtonElement>("[data-lifecount-theme]")
    .forEach((button) => {
      button.toggleAttribute("aria-disabled", busy);
      button.toggleAttribute("aria-busy", busy);
    });
}

function setBackgroundTransitionPaused(paused: boolean) {
  (
    window as Window & {
      __noiseDriftBackground?: {
        setTransitionPaused?: (value: boolean) => void;
      };
    }
  ).__noiseDriftBackground?.setTransitionPaused?.(paused);
}

function stopThemeTransition() {
  themeTransitionState.generation += 1;
  themeTransitionState.running = false;

  try {
    themeTransitionState.animation?.cancel();
  } catch {
    // The animation may already be finished.
  }

  try {
    themeTransitionState.transition?.skipTransition();
  } catch {
    // The transition may already be finished.
  }

  setBackgroundTransitionPaused(false);
  setThemeButtonBusy(false);
  themeTransitionState.animation = null;
  themeTransitionState.transition = null;
}

function finishThemeTransition(generation: number) {
  if (themeTransitionState.generation !== generation) return;
  themeTransitionState.running = false;
  themeTransitionState.animation = null;
  themeTransitionState.transition = null;
  setBackgroundTransitionPaused(false);
  setThemeButtonBusy(false);
}

function animateThemeTransition(
  button: HTMLButtonElement,
  nextTheme: "light" | "dark",
  renderPage: () => void
) {
  const rect = button.getBoundingClientRect();
  const origin = button.isConnected && rect.width > 0 && rect.height > 0
    ? { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }
    : null;
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  if (!origin || reducedMotion || typeof document.startViewTransition !== "function") {
    applyTheme(nextTheme, renderPage);
    return;
  }

  const generation = themeTransitionState.generation + 1;
  themeTransitionState.generation = generation;
  themeTransitionState.running = true;
  setThemeButtonBusy(true);
  setBackgroundTransitionPaused(true);

  const radius = Math.hypot(
    Math.max(origin.x, window.innerWidth - origin.x),
    Math.max(origin.y, window.innerHeight - origin.y)
  );
  const originX = `${(origin.x / window.innerWidth) * 100}%`;
  const originY = `${(origin.y / window.innerHeight) * 100}%`;
  const from = `circle(0px at ${originX} ${originY})`;
  const to = `circle(${radius}px at ${originX} ${originY})`;
  const isExpanding = nextTheme === "light";

  let transition: ViewTransition;
  try {
    transition = document.startViewTransition(() => {
      applyTheme(nextTheme, renderPage);
    });
    themeTransitionState.transition = transition;
  } catch {
    applyTheme(nextTheme, renderPage);
    finishThemeTransition(generation);
    return;
  }

  transition.ready
    .then(() => {
      if (themeTransitionState.generation !== generation) return;
      const animation = document.documentElement.animate(
        { clipPath: isExpanding ? [from, to] : [to, from] },
        {
          duration: isExpanding ? 400 : 370,
          easing: "cubic-bezier(0.22, 1, 0.36, 1)",
          composite: "replace",
          fill: "both",
          pseudoElement: isExpanding
            ? "::view-transition-new(root)"
            : "::view-transition-old(root)"
        }
      );
      themeTransitionState.animation = animation;
      return Promise.all([animation.finished, transition.finished]);
    })
    .catch(() => {
      try {
        transition.skipTransition();
      } catch {
        // The browser may have already completed the transition.
      }
    })
    .finally(() => finishThemeTransition(generation));
}

function setupThemeToggle(root: HTMLElement, renderPage: () => void) {
  const button = root.querySelector<HTMLButtonElement>("[data-lifecount-theme]");
  if (!button) return;

  button.addEventListener("click", () => {
    if (themeTransitionState.running) return;
    const nextTheme = document.documentElement.classList.contains("dark")
      ? "light"
      : "dark";
    persistTheme(nextTheme);
    animateThemeTransition(button, nextTheme, renderPage);
  });

  window.addEventListener("storage", (event) => {
    if (event.key !== THEME_STORAGE_KEY) return;
    stopThemeTransition();
    const isDark =
      event.newValue === "dark" ||
      (event.newValue !== "light" &&
        window.matchMedia("(prefers-color-scheme: dark)").matches);
    applyTheme(isDark ? "dark" : "light", renderPage);
  });
}

function setupBiographyControls(root: HTMLElement, config: LifeCountConfig, state: LifeCountState, renderPage: () => void) {
  const select = root.querySelector<HTMLSelectElement>("[data-lifecount-biography]");
  const tabs = [...root.querySelectorAll<HTMLButtonElement>("[data-lifecount-settings-tab]")];
  if (!select || !tabs.length) return;
  const activate = (profile: LifeBiographyProfile) => {
    if (!state.biographyId) {
      state.biographyRestoreBirthday = state.birthday;
      state.biographyRestorePresetId = state.presetId;
      state.biographyRestoreShowStageAnnotations = state.showStageAnnotations;
      state.biographyRestoreShowCelebrityAnnotations = state.showCelebrityAnnotations;
    }
    state.settingsTab = "biography";
    state.ledger.activeView = "biography";
    state.biographyId = profile.id;
    state.birthday = profile.birthDate;
    state.presetId = profile.basePresetId;
    state.showStageAnnotations = false;
    state.showCelebrityAnnotations = false;
    state.countryId = validPreset(config, state.presetId).countryId;
    updateUrl({ biography: profile.id });
    persistPersonalLedger(window.localStorage, state.ledger);
    renderPage();
  };
  const deactivate = () => {
    state.biographyId = null;
    state.settingsTab = "me";
    state.ledger.activeView = "me";
    state.birthday = state.ledger.profile.birthday || state.biographyRestoreBirthday;
    state.presetId = state.ledger.typical.presetId || state.biographyRestorePresetId;
    state.countryId = validPreset(config, state.presetId).countryId;
    state.showStageAnnotations = state.biographyRestoreShowStageAnnotations;
    state.showCelebrityAnnotations = state.biographyRestoreShowCelebrityAnnotations;
    updateUrl({ biography: "" });
    persistPersonalLedger(window.localStorage, state.ledger);
    renderPage();
  };
  tabs.forEach((tab) => tab.addEventListener("click", () => {
    const next = tab.dataset.lifecountSettingsTab;
    if (next === "biography") {
      const profile = biographyById(state.biographyId) ?? lifeBiographyProfiles[0];
      if (profile) activate(profile);
      return;
    }
    if (state.biographyId) deactivate();
    state.settingsTab = next === "typical" ? "typical" : "me";
    state.ledger.activeView = next === "typical" ? "typical" : "me";
    state.birthday = state.ledger.profile.birthday || state.birthday;
    persistPersonalLedger(window.localStorage, state.ledger);
    renderPage();
  }));
  select.addEventListener("change", () => {
    const profile = biographyById(select.value);
    if (profile) activate(profile);
  });
}

function setupTypicalControls(root: HTMLElement, config: LifeCountConfig, state: LifeCountState, renderPage: () => void) {
  const countrySelect = root.querySelector<HTMLSelectElement>("[data-typical-country]");
  const presetSelect = root.querySelector<HTMLSelectElement>("[data-typical-preset]");
  if (!countrySelect || !presetSelect) return;

  const applyPreset = (preset: LifePreset) => {
    state.ledger.typical.countryId = preset.countryId;
    state.ledger.typical.presetId = preset.id;
    if (state.ledger.activeView === "typical") {
      state.presetId = preset.id;
      state.countryId = preset.countryId;
    }
    persistPersonalLedger(window.localStorage, state.ledger);
    renderPage();
  };

  countrySelect.addEventListener("change", () => {
    const preset = config.presets.find((item) => item.countryId === countrySelect.value);
    if (preset) applyPreset(preset);
  });
  presetSelect.addEventListener("change", () => {
    const preset = config.presets.find((item) => item.id === presetSelect.value);
    if (preset) applyPreset(preset);
  });
}

function setupAnnotationToggles(root: HTMLElement, state: LifeCountState, renderPage: () => void) {
  const combinedToggle = root.querySelector<HTMLButtonElement>("[data-lifecount-stage-annotations-toggle]");
  const stageToggle = root.querySelector<HTMLButtonElement>("[data-lifecount-typical-stage-toggle]");
  const typicalEventsToggle = root.querySelector<HTMLButtonElement>("[data-lifecount-typical-events-toggle]");
  const celebrityToggle = root.querySelector<HTMLButtonElement>("[data-lifecount-typical-celebrity-toggle]");
  combinedToggle?.addEventListener("click", () => {
    const next = !(state.showStageAnnotations || state.showTypicalEvents);
    state.showStageAnnotations = next;
    state.showTypicalEvents = next;
    state.ledger.typical.showStageAnnotations = next;
    state.ledger.typical.showTypicalEvents = next;
    persistPersonalLedger(window.localStorage, state.ledger);
    renderPage();
  });
  stageToggle?.addEventListener("click", () => {
    state.showStageAnnotations = !state.showStageAnnotations;
    state.ledger.typical.showStageAnnotations = state.showStageAnnotations;
    persistPersonalLedger(window.localStorage, state.ledger);
    renderPage();
  });
  typicalEventsToggle?.addEventListener("click", () => {
    state.showTypicalEvents = !state.showTypicalEvents;
    state.ledger.typical.showTypicalEvents = state.showTypicalEvents;
    persistPersonalLedger(window.localStorage, state.ledger);
    renderPage();
  });
  celebrityToggle?.addEventListener("click", () => {
    state.showCelebrityAnnotations = !state.showCelebrityAnnotations;
    state.ledger.typical.showCelebrityAnnotations = state.showCelebrityAnnotations;
    persistPersonalLedger(window.localStorage, state.ledger);
    renderPage();
  });
}

function setupPersonalControls(
  root: HTMLElement,
  config: LifeCountConfig,
  state: LifeCountState,
  renderPage: () => void
) {
  const persist = () => {
    persistPersonalLedger(window.localStorage, state.ledger);
    renderPage();
  };
  root.querySelector<HTMLButtonElement>("[data-personal-events-grid-toggle]")?.addEventListener("click", () => {
    state.ledger.eventsVisibleOnGrid = !state.ledger.eventsVisibleOnGrid;
    persist();
  });
  root.querySelector<HTMLButtonElement>("[data-biography-compare-age-toggle]")?.addEventListener("click", () => {
    state.ledger.biographyCompareAge = !state.ledger.biographyCompareAge;
    persist();
  });

  root.querySelector<HTMLInputElement>("[data-lifecount-birthday]")?.addEventListener("change", (event) => {
    const value = (event.currentTarget as HTMLInputElement).value;
    state.ledger.profile.birthday = value;
    state.birthday = value;
    state.ledger.activeView = "me";
    state.settingsTab = "me";
    persist();
  });
  root.querySelector<HTMLInputElement>("[data-lifecount-display-age]")?.addEventListener("change", (event) => {
    const input = event.currentTarget as HTMLInputElement;
    const value = Number(input.value);
    if (!input.validity.valid) return;
    state.ledger.profile.displayAge = value;
    config.displayAge = value;
    persist();
  });

  const prepareTemplateDialog = (kind: "stages" | "events") => {
    state.personalImportKind = kind;
    renderPersonalImportOptions(root, config, state, kind);
    const dialogSelector = `[data-personal-template-dialog="${kind}"]`;
    setText(root, `${dialogSelector} [data-personal-template-dialog-title]`, kind === "stages"
      ? (state.locale === "en" ? "Import stage template" : "导入阶段模板")
      : (state.locale === "en" ? "Import event template" : "导入事件模板"));
    setText(root, `${dialogSelector} [data-personal-template-confirm]`, kind === "stages"
      ? (state.locale === "en" ? "Import stages" : "导入阶段")
      : (state.locale === "en" ? "Import events" : "导入事件"));
    openPersonalDialog(root, dialogSelector);
  };
  root.querySelector<HTMLButtonElement>("[data-personal-import-template]")?.addEventListener("click", () => prepareTemplateDialog("stages"));
  root.querySelector<HTMLButtonElement>("[data-personal-import-events]")?.addEventListener("click", () => prepareTemplateDialog("events"));
  root.querySelector<HTMLButtonElement>("[data-personal-add-stage]")?.addEventListener("click", () => {
    state.personalEditingStageId = null;
    const start = root.querySelector<HTMLInputElement>("[data-personal-stage-start]");
    const end = root.querySelector<HTMLInputElement>("[data-personal-stage-end]");
    const title = root.querySelector<HTMLInputElement>("[data-personal-stage-title]");
    if (title) title.value = "";
    if (start) start.value = localDay();
    if (end) end.value = "";
    setText(root, "[data-personal-stage-dialog-title]", state.locale === "en" ? "Add stage" : "添加阶段");
    setText(root, "[data-personal-stage-confirm]", state.locale === "en" ? "Add stage" : "添加阶段");
    openPersonalDialog(root, "[data-personal-stage-dialog]");
  });
  root.querySelector<HTMLButtonElement>("[data-personal-add-event]")?.addEventListener("click", () => {
    state.personalEditingEventId = null;
    const title = root.querySelector<HTMLInputElement>("[data-personal-event-title]");
    const date = root.querySelector<HTMLInputElement>("[data-personal-event-date]");
    const note = root.querySelector<HTMLTextAreaElement>("[data-personal-event-note]");
    const kind = root.querySelector<HTMLSelectElement>("[data-personal-event-kind]");
    const color = root.querySelector<HTMLSelectElement>("[data-personal-event-color]");
    if (title) title.value = "";
    if (date) date.value = localDay();
    if (note) note.value = "";
    if (kind) kind.value = "memory";
    if (color) color.value = randomPersonalEventColor();
    syncCustomSelectMenus(root);
    setText(root, "[data-personal-event-dialog-title]", state.locale === "en" ? "Add event" : "添加事件");
    setText(root, "[data-personal-event-confirm]", state.locale === "en" ? "Add event" : "添加事件");
    openPersonalDialog(root, "[data-personal-event-dialog]");
  });
  root.querySelector<HTMLButtonElement>("[data-personal-stage-confirm]")?.addEventListener("click", (event) => {
    const source = event.currentTarget as HTMLButtonElement;
    const dialog = source.closest<HTMLElement>("[data-personal-stage-dialog]");
    const title = dialog?.querySelector<HTMLInputElement>("[data-personal-stage-title]")?.value.trim() ?? "";
    const startDate = dialog?.querySelector<HTMLInputElement>("[data-personal-stage-start]")?.value ?? "";
    const endDate = dialog?.querySelector<HTMLInputElement>("[data-personal-stage-end]")?.value || null;
    if (!title || !startDate) return;
    const editingStage = state.ledger.stages.find((stage) => stage.id === state.personalEditingStageId);
    const nextStage: PersonalStage = editingStage
      ? { ...editingStage, title, startDate, endDate, ongoing: endDate === null }
      : { id: nextPersonalId("stage"), title, startDate, endDate, color: "blue", ongoing: endDate === null };
    const nextStages = editingStage
      ? state.ledger.stages.map((stage) => stage.id === editingStage.id ? nextStage : stage)
      : [...state.ledger.stages, nextStage];
    const result = validatePersonalStages(nextStages);
    if (!result.ok) {
      showToast(
        state.locale === "en" ? "The stage overlaps another stage." : "这个阶段与已有阶段重叠。",
        "error"
      );
      return;
    }
    state.ledger.stages = result.stages;
    state.personalEditingStageId = null;
    closePersonalDialogs(root, source);
    persist();
  });
  root.querySelector<HTMLButtonElement>("[data-personal-event-confirm]")?.addEventListener("click", (event) => {
    const source = event.currentTarget as HTMLButtonElement;
    const dialog = source.closest<HTMLElement>("[data-personal-event-dialog]");
    const title = dialog?.querySelector<HTMLInputElement>("[data-personal-event-title]")?.value.trim() ?? "";
    const date = dialog?.querySelector<HTMLInputElement>("[data-personal-event-date]")?.value ?? "";
    const kind = dialog?.querySelector<HTMLSelectElement>("[data-personal-event-kind]")?.value as PersonalEvent["kind"] | undefined;
    const colorValue = dialog?.querySelector<HTMLSelectElement>("[data-personal-event-color]")?.value;
    const note = dialog?.querySelector<HTMLTextAreaElement>("[data-personal-event-note]")?.value ?? "";
    if (!title || !date || !kind) return;
    const color = PERSONAL_COLORS.includes(colorValue as LifeColor)
      ? colorValue as LifeColor
      : defaultPersonalEventColor(kind);
    const editingEvent = state.ledger.events.find((eventItem) => eventItem.id === state.personalEditingEventId);
    state.ledger.events = editingEvent
      ? state.ledger.events.map((eventItem) => eventItem.id === editingEvent.id ? { ...eventItem, title, note, date, kind, color } : eventItem)
      : [...state.ledger.events, { id: nextPersonalId("event"), title, note, date, kind, color, statusPoint: null, showInRail: false }];
    state.personalEditingEventId = null;
    closePersonalDialogs(root, source);
    persist();
  });
  root.querySelectorAll<HTMLButtonElement>("[data-personal-template-confirm]").forEach((button) => button.addEventListener("click", async (event) => {
    const source = event.currentTarget as HTMLButtonElement;
    const dialog = source.closest<HTMLElement>("[data-personal-template-dialog]");
    const kind = dialog?.dataset.personalTemplateDialog;
    const presetId = dialog?.querySelector<HTMLSelectElement>("[data-personal-import-template-select]")?.value;
    const preset = validPreset(config, presetId ?? state.ledger.typical.presetId);
    state.ledger.typical.countryId = preset.countryId;
    state.ledger.typical.presetId = preset.id;
    const birthday = state.ledger.profile.birthday || config.birthday;
    if (kind === "stages") {
      if (state.ledger.stages.length) {
        const confirmed = await showConfirmDialog({
          title: state.locale === "en" ? "Replace existing stages?" : "覆盖现有的人生阶段？",
          message: state.locale === "en"
            ? "Importing a template will replace your current personal stages."
            : "导入典型模板将替换你当前保存的个人人生阶段。",
          confirmLabel: state.locale === "en" ? "Replace" : "确认覆盖",
          cancelLabel: state.locale === "en" ? "Cancel" : "取消"
        });
        if (!confirmed) return;
      }
      const sourceStages = stageDatesForPreset(birthday, preset, state.gender);
      state.ledger.stages = sourceStages.map((stage) => ({ id: nextPersonalId("stage"), title: localizedStageTitle(stage, lifeCountMessages[state.locale], state.locale), startDate: stage.startDate, endDate: stage.endDate === OPEN_ENDED_STAGE_END_DATE ? null : stage.endDate, color: stage.color, ongoing: stage.endDate === OPEN_ENDED_STAGE_END_DATE }));
    } else {
      const sourceEvents = lifeCountryAnnotations[preset.countryId]?.events ?? [];
      const existingSources = new Set(state.ledger.events.map((event) => event.sourceId).filter(Boolean));
      const importedEvents = sourceEvents.filter((event) => !existingSources.has(`${preset.id}:${event.label}:${event.age}`)).map((event) => ({ id: nextPersonalId("event"), title: splitEventReference(event.label).title, note: event.detail ?? "", date: anniversary(birthday, Math.round(event.age * 12)), kind: "memory" as const, color: randomPersonalEventColor(), statusPoint: null, showInRail: false, sourceId: `${preset.id}:${event.label}:${event.age}` }));
      state.ledger.events.push(...importedEvents);
    }
    closePersonalDialogs(root, source);
    persist();
  }));
  root.querySelector<HTMLButtonElement>("[data-personal-export]")?.addEventListener("click", () => {
    const blob = new Blob([exportPersonalLedger(state.ledger)], { type: "application/json" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = "lifecount-backup-v2.json";
    link.click();
    URL.revokeObjectURL(link.href);
    showToast(state.locale === "en" ? "Backup exported." : "已导出本地备份。");
  });
  const importButton = root.querySelector<HTMLButtonElement>("[data-personal-import]");
  const importFile = root.querySelector<HTMLInputElement>("[data-personal-import-file]");
  importButton?.addEventListener("click", () => importFile?.click());
  importFile?.addEventListener("change", async () => {
    const file = importFile.files?.[0];
    if (!file) return;
    try {
      const imported = parsePersonalLedgerBackup(await file.text());
      const confirmed = await showConfirmDialog({
        title: state.locale === "en" ? "Restore from backup?" : "从备份恢复个人数据？",
        message: state.locale === "en"
          ? "This will replace your current local stages, events, and preferences."
          : "确认后将用此备份替换当前浏览器中的个人阶段、事件与偏好设置。",
        confirmLabel: state.locale === "en" ? "Restore" : "确认恢复",
        cancelLabel: state.locale === "en" ? "Cancel" : "取消"
      });
      if (!confirmed) return;
      state.ledger = imported;
      state.ledger.personalRecordsVisible = true;
      state.ledger.budgetPerspectiveVisible = false;
      state.birthday = imported.profile.birthday;
      if (imported.profile.displayAge) config.displayAge = imported.profile.displayAge;
      persist();
      showToast(state.locale === "en" ? "Backup restored." : "已恢复备份数据。");
    } catch {
      showToast(state.locale === "en" ? "This backup file is invalid." : "这个备份文件无效，未修改现有数据。", "error");
    } finally {
      importFile.value = "";
    }
  });

  root.addEventListener("click", (event) => {
    const target = event.target as HTMLElement;
    const editStage = target.closest<HTMLButtonElement>("[data-personal-edit-stage]");
    if (editStage) {
      const stage = state.ledger.stages.find((item) => item.id === editStage.dataset.personalEditStage);
      if (!stage) return;
      root.querySelector<HTMLButtonElement>("[data-personal-add-stage]")?.click();
      state.personalEditingStageId = stage.id;
      root.querySelector<HTMLInputElement>("[data-personal-stage-title]")!.value = localizedPersonalStageTitle(stage, lifeCountMessages[state.locale]);
      root.querySelector<HTMLInputElement>("[data-personal-stage-start]")!.value = stage.startDate;
      root.querySelector<HTMLInputElement>("[data-personal-stage-end]")!.value = stage.endDate ?? "";
      setText(root, "[data-personal-stage-dialog-title]", state.locale === "en" ? "Edit stage" : "编辑阶段");
      setText(root, "[data-personal-stage-confirm]", state.locale === "en" ? "Save changes" : "保存修改");
      window.requestAnimationFrame(() => root.querySelector<HTMLInputElement>("[data-personal-stage-title]")?.focus());
      return;
    }
    const deleteStage = target.closest<HTMLButtonElement>("[data-personal-delete-stage]");
    if (deleteStage) {
      state.personalDeleteStageId = deleteStage.dataset.personalDeleteStage ?? null;
      renderPage();
      return;
    }
    const confirmDeleteStage = target.closest<HTMLButtonElement>("[data-personal-confirm-delete-stage]");
    if (confirmDeleteStage) {
      state.ledger.stages = state.ledger.stages.filter((stage) => stage.id !== confirmDeleteStage.dataset.personalConfirmDeleteStage);
      state.personalDeleteStageId = null;
      persist();
      return;
    }
    const cancelDeleteStage = target.closest<HTMLButtonElement>("[data-personal-cancel-delete-stage]");
    if (cancelDeleteStage) {
      state.personalDeleteStageId = null;
      renderPage();
      return;
    }
    const editEvent = target.closest<HTMLButtonElement>("[data-personal-edit-event]");
    if (editEvent) {
      const eventItem = state.ledger.events.find((item) => item.id === editEvent.dataset.personalEditEvent);
      if (!eventItem) return;
      root.querySelector<HTMLButtonElement>("[data-personal-add-event]")?.click();
      state.personalEditingEventId = eventItem.id;
      root.querySelector<HTMLInputElement>("[data-personal-event-title]")!.value = eventItem.title;
      root.querySelector<HTMLInputElement>("[data-personal-event-date]")!.value = eventItem.date;
      root.querySelector<HTMLTextAreaElement>("[data-personal-event-note]")!.value = eventItem.note;
      root.querySelector<HTMLSelectElement>("[data-personal-event-kind]")!.value = eventItem.kind;
      root.querySelector<HTMLSelectElement>("[data-personal-event-color]")!.value = eventItem.color;
      syncCustomSelectMenus(root);
      setText(root, "[data-personal-event-dialog-title]", state.locale === "en" ? "Edit event" : "编辑事件");
      setText(root, "[data-personal-event-confirm]", state.locale === "en" ? "Save changes" : "保存修改");
      window.requestAnimationFrame(() => root.querySelector<HTMLInputElement>("[data-personal-event-title]")?.focus());
      return;
    }
    const deleteEvent = target.closest<HTMLButtonElement>("[data-personal-delete-event]");
    if (deleteEvent) {
      state.personalDeleteEventId = deleteEvent.dataset.personalDeleteEvent ?? null;
      renderPage();
      return;
    }
    const confirmDeleteEvent = target.closest<HTMLButtonElement>("[data-personal-confirm-delete-event]");
    if (confirmDeleteEvent) {
      state.ledger.events = state.ledger.events.filter((item) => item.id !== confirmDeleteEvent.dataset.personalConfirmDeleteEvent);
      state.personalDeleteEventId = null;
      persist();
      return;
    }
    const cancelDeleteEvent = target.closest<HTMLButtonElement>("[data-personal-cancel-delete-event]");
    if (cancelDeleteEvent) {
      state.personalDeleteEventId = null;
      renderPage();
      return;
    }
    const eventRow = target.closest<HTMLElement>("[data-personal-event-id]");
    if (eventRow && !target.closest("button")) {
      const date = eventRow.dataset.personalEventDate;
      const map = root.querySelector<HTMLElement>("[data-lifecount-map]");
      const matchingCell = [...(map?.querySelectorAll<HTMLButtonElement>(".lifecount-cell") ?? [])]
        .find((cell) => cell.dataset.cellStart && cell.dataset.cellEnd && date && cell.dataset.cellStart <= date && date <= cell.dataset.cellEnd);
      if (matchingCell && map) {
        matchingCell.scrollIntoView({ behavior: "smooth", block: "center" });
        matchingCell.click();
        dispatchGridRipple(map, Number(matchingCell.dataset.index ?? 0));
      }
      return;
    }
  });
}

function renderDomGrid(
  root: HTMLElement,
  cells: LifeCell[],
  unit: LifeUnit,
  stages: LifeStage[],
  today: string,
  messages: LifeCountMessages,
  locale: LifeCountLocale,
  state: LifeCountState,
  countryId: LifePresetCountryId,
  biography: LifeBiographyProfile | null
) {
  const map = root.querySelector<HTMLElement>("[data-lifecount-map]");
  if (!map) return;
  resetGridMotionRender();
  map.className = `lifecount-map lifecount-map-${unit}`;
  map.setAttribute("role", "group");
  map.setAttribute("aria-label", messages.views[unit]);
  const preferredGap = DOM_GRID_GAP_BY_UNIT[unit as "month" | "year"];
  const { columns, cellSize, gap } = fitGrid(
    map.clientWidth,
    MIN_CELL_SIZE_BY_UNIT[unit],
    preferredGap
  );
  const rows = Math.ceil(cells.length / columns);
  const animateGrid = shouldAnimateGrid(unit, cells.length, state.biographyId);
  map.dataset.columns = String(columns);
  map.dataset.cellSize = cellSize.toFixed(2);
  map.dataset.gap = String(gap);
  map.dataset.rows = String(rows);
  map.style.setProperty("--lifecount-cell-size", `${cellSize}px`);
  map.style.setProperty("--lifecount-cell-radius", `${cellRadius(cellSize)}px`);
  map.style.setProperty("--lifecount-cell-border-width", `${cellBorderWidth(cellSize)}px`);
  map.style.gridTemplateColumns = `repeat(${columns}, ${cellSize}px)`;
  map.style.gridAutoRows = `${cellSize}px`;
  map.style.justifyContent = "start";
  map.style.columnGap = `${gap}px`;
  map.style.rowGap = `${gap}px`;
  map.replaceChildren();

  const currentIndex = cells.findIndex(
    (cell) => cellStatus(cell, today) === "current"
  );
  const initialFocusIndex = currentIndex >= 0 ? currentIndex : 0;
  const buttons: HTMLButtonElement[] = [];
  const compareDate = biography && state.ledger.biographyCompareAge && state.ledger.profile.birthday
    ? anniversary(state.ledger.profile.birthday, ageAt(state.ledger.profile.birthday, localDay()) * 12)
    : null;
  const eventMarkers = state.ledger.activeView === "me" && !biography
    ? personalEventMarkerByCell(cells, state.ledger.events, today)
    : new Map<number, "past" | "goal">();
  cells.forEach((cell, index) => {
    const key = cellColorKey(cell, stages, today);
    const status = cellStatus(cell, today);
    const neutralBiographyCell = Boolean(
      biography &&
      (status === "future" || (biography.deathDate && cell.start > biography.deathDate))
    );
    const label = formatCellLabel(cell, stages, today, messages, locale);
    const button = document.createElement("button");
    button.type = "button";
    button.className = "lifecount-cell";
    button.setAttribute("aria-label", label);
    button.title = label;
    button.dataset.index = String(index);
    button.dataset.cellStart = cell.start;
    button.dataset.cellEnd = cell.end;
    button.tabIndex = index === initialFocusIndex ? 0 : -1;
    button.style.width = `${cellSize}px`;
    button.style.height = `${cellSize}px`;
    setCellStyle(button, key, status);
    button.style.background = cellBackground(key, status, neutralBiographyCell);
    button.style.setProperty(
      "--cell-border-color",
      cellBorderColor(key, status, neutralBiographyCell)
    );
    const eventMarker = eventMarkers.get(index);
    if (eventMarker) button.dataset.hasEvent = eventMarker;
    if (compareDate && cell.start <= compareDate && compareDate <= cell.end) button.dataset.biographyCompareAge = "true";
    map.append(button);
    buttons.push(button);
  });

  setupDomGridMotion(map, buttons, columns, rows, currentIndex, animateGrid);

  renderLifeAnnotations(root, cells, state, countryId, biography);
  setupCellPopover(root, cells, unit, stages, today, messages, locale, countryId, biography, state);

  if (map.dataset.keyboardReady !== "true") {
    map.dataset.keyboardReady = "true";
    map.addEventListener("keydown", (event) => {
      const target = (event.target as HTMLElement).closest<HTMLButtonElement>(
        ".lifecount-cell"
      );
      if (!target) return;
      const columns = Number(map.dataset.columns);
      const current = Number(target.dataset.index);
      const direction =
        event.key === "ArrowRight"
          ? 1
          : event.key === "ArrowLeft"
            ? -1
            : event.key === "ArrowDown"
              ? columns
              : event.key === "ArrowUp"
                ? -columns
                : 0;
      if (!direction) return;
      const cellCount = map.querySelectorAll(".lifecount-cell").length;
      const nextIndex = Math.max(0, Math.min(cellCount - 1, current + direction));
      const next = map.querySelector<HTMLButtonElement>(
        `[data-index="${nextIndex}"]`
      );
      if (!next || next === target) return;
      event.preventDefault();
      target.tabIndex = -1;
      next.tabIndex = 0;
      next.focus();
    });
  }
}

function renderCanvas(
  root: HTMLElement,
  cells: LifeCell[],
  unit: "day" | "week",
  stages: LifeStage[],
  today: string,
  messages: LifeCountMessages,
  locale: LifeCountLocale,
  state: LifeCountState,
  countryId: LifePresetCountryId,
  biography: LifeBiographyProfile | null,
) {
  const map = root.querySelector<HTMLElement>("[data-lifecount-map]");
  if (!map) return;
  const motionGeneration = resetGridMotionRender();
  map.replaceChildren();
  map.className = `lifecount-map lifecount-map-${unit}`;
  map.setAttribute("role", "img");
  map.setAttribute("tabindex", "0");
  map.setAttribute("aria-label", messages.canvasView[unit]);

  const canvas = document.createElement("canvas");
  canvas.className = "lifecount-canvas";
  map.append(canvas);
  const context = canvas.getContext("2d");
  if (!context) return;

  const preferredGap = unit === "day" ? 2 : 3;
  const { columns, cellSize: cell, gap } = fitGrid(
    map.clientWidth,
    MIN_CELL_SIZE_BY_UNIT[unit],
    preferredGap
  );
  const rows = Math.ceil(cells.length / columns);
  const animateGrid = shouldAnimateGrid(unit, cells.length, state.biographyId);
  const motionEnabled = animateGrid && !prefersReducedMotion();
  const sequentialCanvasEntry = unit === "week";
  const currentIndex = cells.findIndex(
    (cellData) => cellStatus(cellData, today) === "current"
  );
  const compareDate = biography && state.ledger.biographyCompareAge && state.ledger.profile.birthday
    ? anniversary(state.ledger.profile.birthday, ageAt(state.ledger.profile.birthday, localDay()) * 12)
    : null;
  const eventMarkers = state.ledger.activeView === "me" && !biography
    ? personalEventMarkerByCell(cells, state.ledger.events, today)
    : new Map<number, "past" | "goal">();
  map.dataset.columns = String(columns);
  map.dataset.cellSize = cell.toFixed(2);
  map.dataset.gap = String(gap);
  map.dataset.rows = String(rows);
  const height = rows * (cell + gap) - gap;
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.ceil(map.clientWidth * ratio);
  canvas.height = Math.ceil(height * ratio);
  canvas.style.width = `${map.clientWidth}px`;
  canvas.style.height = `${height}px`;
  context.setTransform(ratio, 0, 0, ratio, 0, 0);
  context.clearRect(0, 0, map.clientWidth, height);
  const resolvedColors = new Map<string, string>();
  const resolveColor = (value: string) => {
    const cached = resolvedColors.get(value);
    if (cached) return cached;
    const resolved = resolveCssColor(map, value);
    resolvedColors.set(value, resolved);
    return resolved;
  };

  const cellDelay = stagger(GRID_STAGGER_DELAY, { grid: [columns, rows], from: "center" });
  const maxCellDelay = cells.reduce(
    (maxDelay, _cellData, index) => Math.max(maxDelay, cellDelay(index, cells.length)),
    0
  );
  const entryDelay = sequentialCanvasEntry ? gridEntryDelay(columns, rows) : null;
  const totalEnterDuration = sequentialCanvasEntry
    ? gridEntryTotalDuration(columns, rows, cells.length)
    : CANVAS_FADE_DURATION;
  const easeOut = (value: number) => 1 - Math.pow(1 - value, 3);
  const canvasFadeEnabled = motionEnabled && unit === "day";
  let enterProgress = motionEnabled && sequentialCanvasEntry ? 0 : 1;
  let currentPulse = 0;
  let rippleOrigin = -1;
  let rippleProgress = 1;
  let stopRippleAnimation: VoidFunction | null = null;
  const drawGrid = (progress: number, pulse: number, origin = -1, ripple = 1) => {
    const rippleDelayForCell = origin >= 0
      ? stagger(GRID_STAGGER_DELAY, { grid: [columns, rows], from: origin })
      : null;
    context.clearRect(0, 0, map.clientWidth, height);
    cells.forEach((cellData, index) => {
      const column = index % columns;
      const row = Math.floor(index / columns);
      const x = column * (cell + gap);
      const y = row * (cell + gap);
      const key = cellColorKey(cellData, stages, today);
      const status = cellStatus(cellData, today);
      const neutralBiographyCell = Boolean(
        biography &&
        (status === "future" || (biography.deathDate && cellData.start > biography.deathDate))
      );
      const localProgress = motionEnabled && sequentialCanvasEntry
        ? Math.max(
          0,
          Math.min(
            1,
            (progress * totalEnterDuration - (entryDelay?.(index, cells.length) ?? 0)) /
              GRID_ENTER_DURATION
          )
        )
        : 1;
      const easedProgress = easeOut(localProgress);
      const scale = (0.96 + easedProgress * 0.04) * (status === "current" ? 1 + pulse * 0.045 : 1);
      const drawSize = cell * scale;
      const rippleDelay = rippleDelayForCell ? rippleDelayForCell(index, cells.length) : 0;
      const rippleDuration = 0.38 + maxCellDelay;
      const localRipple = origin >= 0
        ? Math.max(0, Math.min(1, (ripple * rippleDuration - rippleDelay) / 0.38))
        : 1;
      const rippleScale = origin >= 0 && localRipple > 0
        ? 1 - Math.sin(localRipple * Math.PI) * 0.05
        : 1;
      const finalSize = drawSize * rippleScale;
      const finalX = x + (cell - finalSize) / 2;
      const finalY = y + (cell - finalSize) / 2;
      context.globalAlpha = easedProgress;
      context.fillStyle = resolveColor(
        cellBackground(key, status, neutralBiographyCell, true)
      );
      context.beginPath();
      context.roundRect(finalX, finalY, finalSize, finalSize, cellRadius(finalSize));
      if (status !== "future") context.fill();
      context.strokeStyle = resolveColor(
        cellBorderColor(key, status, neutralBiographyCell)
      );
      context.lineWidth = cellBorderWidth(finalSize);
      context.stroke();
      if (status === "current") {
        context.save();
        context.strokeStyle = resolveColor("color-mix(in srgb, var(--lifecount-current) 42%, transparent)");
        context.lineWidth = Math.max(1, finalSize * 0.14);
        context.beginPath();
        context.roundRect(
          finalX - 0.75,
          finalY - 0.75,
          finalSize + 1.5,
          finalSize + 1.5,
          cellRadius(finalSize) + 0.75
        );
        context.stroke();
        context.beginPath();
        context.roundRect(
          finalX + 0.5,
          finalY + 0.5,
          Math.max(0, finalSize - 1),
          Math.max(0, finalSize - 1),
          Math.max(0.5, cellRadius(finalSize) - 0.5)
        );
        context.clip();
        context.strokeStyle = resolveColor("color-mix(in srgb, white 32%, transparent)");
        context.lineWidth = Math.max(0.5, finalSize * 0.08);
        context.beginPath();
        context.moveTo(finalX + cellRadius(finalSize), finalY + context.lineWidth / 2);
        context.lineTo(finalX + finalSize - cellRadius(finalSize), finalY + context.lineWidth / 2);
        context.stroke();
        context.restore();
      }
      const eventMarker = eventMarkers.get(index);
      if (eventMarker) {
        const cx = finalX + finalSize / 2;
        const cy = finalY + finalSize / 2;
        const dotRadius = Math.max(1.3, finalSize * 0.19);
        context.save();
        if (eventMarker === "past") {
          context.fillStyle = resolveColor("var(--bg)");
          context.beginPath();
          context.arc(cx, cy, dotRadius + 0.8, 0, Math.PI * 2);
          context.fill();
          context.fillStyle = resolveColor("var(--ink)");
          context.beginPath();
          context.arc(cx, cy, dotRadius, 0, Math.PI * 2);
          context.fill();
        } else {
          context.fillStyle = resolveColor("var(--bg)");
          context.strokeStyle = resolveColor("var(--ink)");
          context.lineWidth = Math.max(0.9, finalSize * 0.1);
          context.beginPath();
          context.arc(cx, cy, dotRadius, 0, Math.PI * 2);
          context.fill();
          context.stroke();
        }
        context.restore();
      }
      if (compareDate && cellData.start <= compareDate && compareDate <= cellData.end) {
        context.save();
        context.strokeStyle = resolveColor("var(--fg-strong)");
        context.lineWidth = Math.max(1, finalSize * 0.1);
        context.strokeRect(finalX + 1, finalY + 1, Math.max(0, finalSize - 2), Math.max(0, finalSize - 2));
        context.restore();
      }
      context.globalAlpha = 1;
    });
  };

  registerGridRippleListener(map, (event) => {
    if (prefersReducedMotion()) return;
    const origin = (event as CustomEvent<{ index: number }>).detail.index;
    if (origin < 0 || origin >= cells.length) return;
    stopRippleAnimation?.();
    rippleOrigin = origin;
    rippleProgress = 0;
    const rippleDuration = 0.38 + maxCellDelay;
    const rippleValue = motionValue(0);
    const stopRippleValue = rippleValue.on("change", (value) => {
      if (motionGeneration !== gridMotionGeneration) return;
      rippleProgress = value;
      drawGrid(enterProgress, currentPulse, rippleOrigin, rippleProgress);
    });
    const animation = animate(rippleValue, 1, {
      duration: rippleDuration,
      ease: "easeInOut",
      type: "tween",
      onComplete: () => {
        if (motionGeneration !== gridMotionGeneration) return;
        rippleOrigin = -1;
        rippleProgress = 1;
        drawGrid(enterProgress, currentPulse);
        stopRippleValue();
      }
    });
    stopRippleAnimation = () => {
      stopRippleValue();
      animation.stop();
    };
  });

  canvas.style.opacity = canvasFadeEnabled ? "0" : "1";
  drawGrid(enterProgress, currentPulse);
  if (motionEnabled) {
    if (sequentialCanvasEntry) {
      const enterValue = motionValue(enterProgress);
      enterValue.on("change", (value) => {
        if (motionGeneration !== gridMotionGeneration) return;
        enterProgress = value;
        drawGrid(enterProgress, currentPulse);
      });
      animate(enterValue, 1, {
        duration: totalEnterDuration,
        ease: "easeOut",
        type: "tween"
      });
    } else {
      const canvasOpacity = motionValue(0);
      canvasOpacity.on("change", (value) => {
        if (motionGeneration !== gridMotionGeneration) return;
        canvas.style.opacity = String(value);
      });
      animate(canvasOpacity, 1, {
        duration: totalEnterDuration,
        ease: "easeOut",
        type: "tween"
      });
    }
    if (currentIndex >= 0) {
      const pulseValue = motionValue(0);
      pulseValue.on("change", (value) => {
        if (motionGeneration !== gridMotionGeneration) return;
        currentPulse = Math.sin(value * Math.PI);
        drawGrid(enterProgress, currentPulse);
      });
      animate(pulseValue, 1, {
        delay: totalEnterDuration + 0.08,
        duration: 0.34,
        ease: "easeInOut",
        type: "tween"
      });
    }
  }

  clearGridHoverAnimations();
  let activeIndex = currentIndex;
  if (activeIndex < 0) activeIndex = 0;
  const updateActive = () => {
    const cellData = cells[activeIndex];
    if (!cellData) return;
    map.dataset.activeCell = String(activeIndex);
    map.setAttribute(
      "aria-label",
      formatCellLabel(cellData, stages, today, messages, locale)
    );
  };
  map.addEventListener("focus", updateActive);
  map.addEventListener("keydown", (event) => {
    const direction =
      event.key === "ArrowRight"
        ? 1
        : event.key === "ArrowLeft"
          ? -1
          : event.key === "ArrowDown"
            ? columns
            : event.key === "ArrowUp"
              ? -columns
              : 0;
    if (!direction) return;
    event.preventDefault();
    activeIndex = Math.max(0, Math.min(cells.length - 1, activeIndex + direction));
    updateActive();
  });

  renderLifeAnnotations(root, cells, state, countryId, biography);
  setupCellPopover(root, cells, unit, stages, today, messages, locale, countryId, biography, state);
}

function setupCellPopover(
  root: HTMLElement,
  cells: LifeCell[],
  unit: LifeUnit,
  stages: LifeStage[],
  today: string,
  messages: LifeCountMessages,
  locale: LifeCountLocale,
  countryId: LifePresetCountryId,
  biography: LifeBiographyProfile | null,
  state: LifeCountState,
) {
  const map = root.querySelector<HTMLElement>("[data-lifecount-map]");
  const popover = root.querySelector<HTMLElement>("[data-lifecount-cell-popover]");
  const container = root.querySelector<HTMLElement>(".lifecount-map-stage");
  if (!map || !popover || !container || !cells.length) return;

  let hideTimer: number | undefined;
  let showTimer: number | undefined;
  const isPinned = () => popover.dataset.pinned === "true" && !popover.hidden;
  const setPinned = (value: boolean) => {
    if (value) popover.dataset.pinned = "true";
    else popover.removeAttribute("data-pinned");
  };
  const clearHideTimer = () => {
    if (hideTimer !== undefined) window.clearTimeout(hideTimer);
  };
  const clearShowTimer = () => {
    if (showTimer !== undefined) window.clearTimeout(showTimer);
  };
  const closePopover = () => {
    clearHideTimer();
    clearShowTimer();
    setPinned(false);
    popover.hidden = true;
  };
  const scheduleHide = () => {
    if (isPinned()) return;
    clearHideTimer();
    clearShowTimer();
    hideTimer = window.setTimeout(() => {
      if (!isPinned()) popover.hidden = true;
    }, 160);
  };
  const scheduleShow = (index: number, targetRect: DOMRect) => {
    if (isPinned()) return;
    clearShowTimer();
    showTimer = window.setTimeout(() => {
      if (!isPinned()) show(index, targetRect, false);
    }, 70);
  };
  popover.onmouseenter = () => {
    clearHideTimer();
    clearShowTimer();
  };
  popover.onmouseleave = scheduleHide;
  container.onmouseenter = clearHideTimer;
  container.onmouseleave = scheduleHide;
  if (popover.dataset.dismissBound !== "true") {
    popover.dataset.dismissBound = "true";
    document.addEventListener("pointerdown", (event) => {
      if (popover.hidden || popover.dataset.pinned !== "true") return;
      const target = event.target as Node | null;
      if (!target) return;
      if (popover.contains(target) || map.contains(target)) return;
      popover.removeAttribute("data-pinned");
      popover.hidden = true;
    });
    document.addEventListener("keydown", (event) => {
      if (event.key !== "Escape" || popover.hidden) return;
      popover.removeAttribute("data-pinned");
      popover.hidden = true;
    });
  }

  const birthday = cells[0].start;
  const country = lifeCountryAnnotations[countryId];
  const events = [...(biography?.events ?? country?.events ?? [])];
  if (
    biography?.deathDate &&
    !events.some((event) => event.type === "demographic" && event.label.includes("去世"))
  ) {
    events.push({
      age: ageAt(birthday, biography.deathDate),
      label: "去世",
      type: "demographic",
      year: biography.deathDate,
      detail: `${biography.deathDate}；享年 ${ageAt(birthday, biography.deathDate)} 岁。`,
      status: "verified",
      sourceUrl: biography.sourceUrl
    });
  }

  const dateAtAge = (age: number) => {
    const start = new Date(`${birthday}T00:00:00Z`);
    const year = Math.floor(age);
    start.setUTCFullYear(start.getUTCFullYear() + year);
    const next = new Date(start);
    next.setUTCFullYear(next.getUTCFullYear() + 1);
    return new Date(start.getTime() + (next.getTime() - start.getTime()) * (age - year))
      .toISOString().slice(0, 10);
  };
  const eventDate = (event: LifeAnnotationEvent) =>
    biography?.deathDate && event.label.includes("去世")
      ? biography.deathDate
      : dateAtAge(event.age);
  const stageLabel = (stage: LifeStage | undefined) => {
    if (!stage) return locale === "en" ? "Unassigned stage" : "未分配阶段";
    return locale === "en"
      ? stage.labelEn ?? messages.stageLabels[stage.id]
      : stage.labelZh ?? messages.stageLabels[stage.id];
  };
  const text = (value: string) => document.createTextNode(value);
  const appendRow = (dl: HTMLElement, label: string, value: string) => {
    const row = document.createElement("div");
    const term = document.createElement("dt");
    term.textContent = label;
    const description = document.createElement("dd");
    description.textContent = value;
    row.append(term, description);
    dl.append(row);
  };
  const formatPopoverDate = (cell: LifeCell) => {
    const start = new Date(`${cell.start}T00:00:00Z`);
    const end = new Date(`${cell.end}T00:00:00Z`);
    const year = start.getUTCFullYear();
    const month = start.getUTCMonth() + 1;
    const day = start.getUTCDate();
    if (locale !== "zh-CN") {
      if (unit === "year") return String(year);
      if (unit === "month") {
        return new Intl.DateTimeFormat(locale, { year: "numeric", month: "short", timeZone: "UTC" }).format(start);
      }
      const startText = new Intl.DateTimeFormat(locale, {
        year: "numeric",
        month: "short",
        day: "numeric",
        timeZone: "UTC"
      }).format(start);
      const endText = new Intl.DateTimeFormat(locale, {
        year: end.getUTCFullYear() === year ? undefined : "numeric",
        month: "short",
        day: "numeric",
        timeZone: "UTC"
      }).format(end);
      return startText === endText ? startText : `${startText}–${endText}`;
    }
    if (unit === "year") return `${year}年`;
    if (unit === "month") return `${year}年${month}月`;
    const startText = `${year}年${month}月${day}日`;
    const endYear = end.getUTCFullYear();
    const endMonth = end.getUTCMonth() + 1;
    const endDay = end.getUTCDate();
    if (unit === "day" || cell.start === cell.end) return startText;
    const endText = endYear === year
      ? `${endMonth}月${endDay}日`
      : `${endYear}年${endMonth}月${endDay}日`;
    return `${startText}-${endText}`;
  };

  const show = (index: number, targetRect: DOMRect, shouldPin = false) => {
    const cell = cells[index];
    if (!cell) return;
    clearHideTimer();
    if (shouldPin) {
      setPinned(true);
    } else if (!isPinned()) {
      setPinned(false);
    }
    const status = cellStatus(cell, today);
    const stage = dominantStage(cell, stages);
    const startAge = ageAt(birthday, cell.start);
    const endAge = ageAt(birthday, cell.end);
    const ageLabel = startAge === endAge
      ? `${startAge}${locale === "en" ? " years" : " 岁"}`
      : `${startAge}–${endAge}${locale === "en" ? " years" : " 岁"}`;
    const cellEvents = events.filter((event) => {
      const date = eventDate(event);
      return cell.start <= date && date <= cell.end;
    });
    const personalEvents = state.ledger.activeView === "me"
      ? personalEventsInCell(state.ledger, cell)
      : [];

    popover.replaceChildren();
    const kicker = document.createElement("div");
    kicker.className = "lifecount-cell-popover-kicker";
    kicker.textContent = locale === "en" ? "Life stage" : "人生阶段";
    const heading = document.createElement("h3");
    heading.textContent = stageLabel(stage);
    const details = document.createElement("dl");
    appendRow(details, locale === "en" ? "Age" : "年龄", ageLabel);
    appendRow(
      details,
      locale === "en" ? "Date" : "日期",
      formatPopoverDate(cell)
    );
    appendRow(details, locale === "en" ? "Status" : "状态", messages.cellStatus[status]);
    popover.append(kicker, heading, details);

    if ((state.ledger.activeView === "typical" || biography) && cellEvents.length) {
      const eventSection = document.createElement("div");
      eventSection.className = "lifecount-cell-popover-events";
      for (const event of cellEvents) {
        const eventRow = document.createElement("div");
        eventRow.className = "lifecount-cell-popover-event";
        const eventCopy = document.createElement("div");
        const eventTitle = document.createElement("strong");
        eventTitle.append(text(event.label));
        if (event.sourceUrl) {
          eventTitle.append(createSourceLink(event.sourceUrl, sourceLinkLabel(event.sourceUrl, locale)));
        }
        eventCopy.append(eventTitle);
        if (event.detail) {
          const eventDetail = document.createElement("div");
          eventDetail.className = "lifecount-cell-popover-event-detail";
          eventDetail.textContent = event.detail;
          eventCopy.append(eventDetail);
        }
        eventRow.append(eventCopy);
        eventSection.append(eventRow);
      }
      popover.append(eventSection);
    }

    const positionPopoverAtTarget = () => {
      const stageRect = container.getBoundingClientRect();
      const gap = 4;
      const maxLeft = Math.max(8, container.clientWidth - popover.offsetWidth - 8);
      let left = targetRect.right - stageRect.left + gap;
      if (left + popover.offsetWidth > container.clientWidth - 8) {
        left = targetRect.left - stageRect.left - popover.offsetWidth - gap;
      }
      left = Math.max(8, Math.min(maxLeft, left));
      const maxTop = Math.max(8, container.clientHeight - popover.offsetHeight - 8);
      const top = Math.max(8, Math.min(maxTop, targetRect.top - stageRect.top));
      popover.style.left = `${left}px`;
      popover.style.top = `${top}px`;
    };

    if (state.ledger.activeView === "me") {
      const personalSection = document.createElement("div");
      personalSection.className = "lifecount-cell-popover-events lifecount-personal-popover-events";
      const personalStage = stage ? state.ledger.stages.find((item) => item.id === stage.id) : null;
      const stageAction = document.createElement("div");
      stageAction.className = "lifecount-stage-actions";
      const inlineFormHost = document.createElement("div");
      const configureActionButton = (button: HTMLButtonElement, icon: string, zhLabel: string, enLabel: string) => {
        const label = locale === "en" ? enLabel : zhLabel;
        button.className = "lifecount-secondary-action";
        button.setAttribute("aria-label", label);
        button.title = label;
        const image = document.createElement("img");
        image.className = "lifecount-cell-popover-button-icon";
        image.src = `/lifecount/icons/${icon}.svg`;
        image.alt = "";
        image.setAttribute("aria-hidden", "true");
        button.append(image, text(label));
      };
      const showInlineError = (message: string) => {
        inlineFormHost.replaceChildren();
        const err = document.createElement("p");
        err.className = "lifecount-cell-form-error";
        err.setAttribute("role", "alert");
        err.textContent = message;
        inlineFormHost.append(err);
        positionPopoverAtTarget();
      };
      const renderInlineStageForm = () => {
        setPinned(true);
        inlineFormHost.replaceChildren();
        const form = document.createElement("form");
        form.className = "lifecount-cell-form";
        form.noValidate = true;

        const formTitle = document.createElement("p");
        formTitle.className = "lifecount-cell-form-title";
        formTitle.textContent = personalStage
          ? (locale === "en" ? "Edit stage" : "编辑阶段")
          : (locale === "en" ? "Add stage" : "添加阶段");

        const titleField = document.createElement("label");
        titleField.className = "lifecount-cell-form-field";
        const titleLabel = document.createElement("span");
        titleLabel.textContent = locale === "en" ? "Stage name" : "阶段名称";
        const titleInput = document.createElement("input");
        titleInput.type = "text";
        titleInput.value = personalStage ? localizedPersonalStageTitle(personalStage, messages) : "";
        titleInput.placeholder = locale === "en" ? "e.g. University, Startup" : "例如：大学、创业";
        titleField.append(titleLabel, titleInput);

        const dateGrid = document.createElement("div");
        dateGrid.className = "lifecount-cell-form-dates";
        const startField = document.createElement("label");
        startField.className = "lifecount-cell-form-field";
        const startLabel = document.createElement("span");
        startLabel.textContent = locale === "en" ? "Start" : "开始日期";
        const startInput = document.createElement("input");
        startInput.type = "date";
        startInput.value = personalStage ? personalStage.startDate : cell.start;
        startField.append(startLabel, startInput);

        const endField = document.createElement("label");
        endField.className = "lifecount-cell-form-field";
        const endLabel = document.createElement("span");
        endLabel.textContent = locale === "en" ? "End (optional)" : "结束日期（可选）";
        const endInput = document.createElement("input");
        endInput.type = "date";
        endInput.value = personalStage?.endDate ?? "";
        endField.append(endLabel, endInput);
        dateGrid.append(startField, endField);

        let selectedColor: LifeColor = personalStage?.color ?? "blue";
        const colorField = document.createElement("div");
        colorField.className = "lifecount-cell-form-field";
        const colorLabel = document.createElement("span");
        colorLabel.textContent = locale === "en" ? "Color" : "主题色";
        const swatches = document.createElement("div");
        swatches.className = "lifecount-cell-swatches";
        swatches.setAttribute("role", "group");
        swatches.setAttribute("aria-label", colorLabel.textContent);
        const swatchButtons = PERSONAL_COLORS.map((color) => {
          const swatch = document.createElement("button");
          swatch.type = "button";
          swatch.className = "lifecount-cell-swatch";
          swatch.style.background = COLOR_VARIABLES[color];
          swatch.setAttribute("aria-label", color);
          swatch.setAttribute("aria-pressed", String(color === selectedColor));
          swatch.addEventListener("click", () => {
            selectedColor = color;
            swatchButtons.forEach((btn, idx) => {
              btn.setAttribute("aria-pressed", String(PERSONAL_COLORS[idx] === selectedColor));
            });
          });
          swatches.append(swatch);
          return swatch;
        });
        colorField.append(colorLabel, swatches);

        const errEl = document.createElement("p");
        errEl.className = "lifecount-cell-form-error";
        errEl.setAttribute("role", "alert");
        errEl.hidden = true;

        const actions = document.createElement("div");
        actions.className = "lifecount-cell-form-actions";
        const cancelBtn = document.createElement("button");
        cancelBtn.type = "button";
        cancelBtn.className = "lifecount-cell-form-btn";
        cancelBtn.textContent = locale === "en" ? "Cancel" : "取消";
        cancelBtn.addEventListener("click", () => {
          inlineFormHost.replaceChildren();
          positionPopoverAtTarget();
        });
        const saveBtn = document.createElement("button");
        saveBtn.type = "submit";
        saveBtn.className = "lifecount-cell-form-btn is-primary";
        saveBtn.textContent = personalStage
          ? (locale === "en" ? "Save" : "保存")
          : (locale === "en" ? "Add" : "添加");
        actions.append(cancelBtn, saveBtn);

        form.addEventListener("submit", (event) => {
          event.preventDefault();
          const title = titleInput.value.trim();
          const startDate = startInput.value.trim();
          const endDate = endInput.value.trim() || null;
          if (!title || !startDate) {
            errEl.textContent = locale === "en" ? "Enter a stage name and start date." : "请填写阶段名称与开始日期。";
            errEl.hidden = false;
            return;
          }
          const nextStage: PersonalStage = personalStage
            ? { ...personalStage, title, startDate, endDate, color: selectedColor, ongoing: endDate === null }
            : { id: nextPersonalId("stage"), title, startDate, endDate, color: selectedColor, ongoing: endDate === null };
          const nextStages = personalStage
            ? state.ledger.stages.map((item) => item.id === personalStage.id ? nextStage : item)
            : [...state.ledger.stages, nextStage];
          const result = validatePersonalStages(nextStages);
          if (!result.ok) {
            errEl.textContent = locale === "en"
              ? "The stage overlaps another stage or has invalid dates."
              : "该阶段与已有阶段重叠，或起止日期无效。";
            errEl.hidden = false;
            return;
          }
          state.ledger.stages = result.stages;
          persistPersonalLedger(window.localStorage, state.ledger);
          closePopover();
          root.dispatchEvent(new CustomEvent("lifecount:refresh"));
        });

        form.append(formTitle, titleField, dateGrid, colorField, errEl, actions);
        inlineFormHost.append(form);
        positionPopoverAtTarget();
        titleInput.focus();
      };

      const renderInlineEventForm = () => {
        setPinned(true);
        inlineFormHost.replaceChildren();
        const form = document.createElement("form");
        form.className = "lifecount-cell-form";
        form.noValidate = true;

        const formTitle = document.createElement("p");
        formTitle.className = "lifecount-cell-form-title";
        formTitle.textContent = locale === "en" ? "Add record" : "添加记录";

        const titleField = document.createElement("label");
        titleField.className = "lifecount-cell-form-field";
        const titleLabel = document.createElement("span");
        titleLabel.textContent = locale === "en" ? "Event title" : "事件名称";
        const titleInput = document.createElement("input");
        titleInput.type = "text";
        titleInput.placeholder = locale === "en" ? "e.g. Graduation, First home" : "例如：毕业、重要决定";
        titleField.append(titleLabel, titleInput);

        const metaGrid = document.createElement("div");
        metaGrid.className = "lifecount-cell-form-dates";
        const dateField = document.createElement("label");
        dateField.className = "lifecount-cell-form-field";
        const dateLabel = document.createElement("span");
        dateLabel.textContent = locale === "en" ? "Date" : "发生日期";
        const dateInput = document.createElement("input");
        dateInput.type = "date";
        dateInput.value = cell.start;
        dateField.append(dateLabel, dateInput);

        const kindField = document.createElement("label");
        kindField.className = "lifecount-cell-form-field";
        const kindLabel = document.createElement("span");
        kindLabel.textContent = locale === "en" ? "Kind" : "类型";
        const kindSelect = document.createElement("select");
        const kinds: Array<[PersonalEvent["kind"], string, string]> = [
          ["memory", "回忆", "Memory"],
          ["turning-point", "转折", "Turning point"],
          ["goal", "目标锚点", "Goal"]
        ];
        kinds.forEach(([value, zh, en]) => {
          const opt = document.createElement("option");
          opt.value = value;
          opt.textContent = locale === "en" ? en : zh;
          kindSelect.append(opt);
        });
        kindSelect.value = cell.start > today ? "goal" : "memory";
        kindField.append(kindLabel, kindSelect);
        metaGrid.append(dateField, kindField);

        const errEl = document.createElement("p");
        errEl.className = "lifecount-cell-form-error";
        errEl.setAttribute("role", "alert");
        errEl.hidden = true;

        const actions = document.createElement("div");
        actions.className = "lifecount-cell-form-actions";
        const cancelBtn = document.createElement("button");
        cancelBtn.type = "button";
        cancelBtn.className = "lifecount-cell-form-btn";
        cancelBtn.textContent = locale === "en" ? "Cancel" : "取消";
        cancelBtn.addEventListener("click", () => {
          inlineFormHost.replaceChildren();
          positionPopoverAtTarget();
        });
        const saveBtn = document.createElement("button");
        saveBtn.type = "submit";
        saveBtn.className = "lifecount-cell-form-btn is-primary";
        saveBtn.textContent = locale === "en" ? "Save" : "保存";
        actions.append(cancelBtn, saveBtn);

        form.addEventListener("submit", (event) => {
          event.preventDefault();
          const title = titleInput.value.trim();
          const date = dateInput.value.trim() || cell.start;
          if (!title) {
            errEl.textContent = locale === "en" ? "Please enter an event title." : "请填写事件名称。";
            errEl.hidden = false;
            return;
          }
          const kind = (kindSelect.value as PersonalEvent["kind"]) || "memory";
          state.ledger.events.push({
            id: nextPersonalId("event"),
            title,
            note: "",
            date,
            kind,
            color: randomPersonalEventColor(),
            statusPoint: null,
            showInRail: false
          });
          persistPersonalLedger(window.localStorage, state.ledger);
          closePopover();
          root.dispatchEvent(new CustomEvent("lifecount:refresh"));
        });

        form.append(formTitle, titleField, metaGrid, errEl, actions);
        inlineFormHost.append(form);
        positionPopoverAtTarget();
        titleInput.focus();
      };

      const stageButton = document.createElement("button");
      stageButton.type = "button";
      configureActionButton(
        stageButton,
        personalStage ? "square-pen" : "plus",
        personalStage ? "编辑阶段" : "添加阶段",
        personalStage ? "Edit stage" : "Add stage"
      );
      stageButton.addEventListener("click", renderInlineStageForm);
      stageAction.append(stageButton);
      if (personalStage) {
        const splitButton = document.createElement("button");
        splitButton.type = "button";
        configureActionButton(splitButton, "scissors", "切分阶段", "Split stage");
        splitButton.addEventListener("click", () => {
          const split = splitPersonalStage(personalStage, cell.start);
          if (!split) {
            showInlineError(
              locale === "en" ? "This cell cannot split the current stage." : "这个格子不能切分当前阶段。"
            );
            return;
          }
          state.ledger.stages = state.ledger.stages.flatMap((item) => item.id === personalStage.id ? [...split] : [item]);
          persistPersonalLedger(window.localStorage, state.ledger);
          closePopover();
          root.dispatchEvent(new CustomEvent("lifecount:refresh"));
        });
        stageAction.append(splitButton);
      }
      for (const event of personalEvents) {
        const eventRow = document.createElement("div");
        eventRow.className = "lifecount-cell-popover-event";
        const eventTitle = document.createElement("strong");
        eventTitle.textContent = event.title;
        const eventDetail = document.createElement("span");
        eventDetail.textContent = event.date;
        eventRow.append(eventTitle, eventDetail);
        personalSection.append(eventRow);
      }
      const addButton = document.createElement("button");
      addButton.type = "button";
      configureActionButton(addButton, "plus", "添加记录", "Add record");
      addButton.addEventListener("click", renderInlineEventForm);
      stageAction.append(addButton);
      personalSection.prepend(stageAction);
      personalSection.append(inlineFormHost);
      popover.append(personalSection);
    }

    popover.hidden = false;
    positionPopoverAtTarget();
  };

  if (unit === "month" || unit === "year") {
    map.querySelectorAll<HTMLButtonElement>(".lifecount-cell").forEach((button) => {
      const index = Number(button.dataset.index);
      button.onmouseenter = () => scheduleShow(index, button.getBoundingClientRect());
      button.onfocus = () => {
        if (!isPinned()) show(index, button.getBoundingClientRect(), false);
      };
      button.onblur = scheduleHide;
      button.onclick = () => {
        show(index, button.getBoundingClientRect(), true);
        dispatchGridRipple(map, index);
      };
    });
    return;
  }

  const canvas = map.querySelector<HTMLCanvasElement>(".lifecount-canvas");
  if (!canvas) return;
  const columns = Number(map.dataset.columns);
  const cellSize = Number(map.dataset.cellSize);
  const gap = Number(map.dataset.gap);
  const indexAtPointer = (event: MouseEvent) => {
    const rect = canvas.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    const column = Math.floor(x / (cellSize + gap));
    const row = Math.floor(y / (cellSize + gap));
    if (column < 0 || row < 0 || column >= columns) return null;
    const index = row * columns + column;
    return index >= 0 && index < cells.length ? index : null;
  };
  map.onmousemove = (event) => {
    const index = indexAtPointer(event);
    if (index === null) return;
    const rect = canvas.getBoundingClientRect();
    const column = index % columns;
    const row = Math.floor(index / columns);
    const targetRect = new DOMRect(
      rect.left + column * (cellSize + gap),
      rect.top + row * (cellSize + gap),
      cellSize,
      cellSize
    );
    scheduleShow(index, targetRect);
  };
  map.onclick = (event) => {
    const index = indexAtPointer(event);
    if (index === null) return;
    const rect = canvas.getBoundingClientRect();
    const column = index % columns;
    const row = Math.floor(index / columns);
    show(index, new DOMRect(
      rect.left + column * (cellSize + gap),
      rect.top + row * (cellSize + gap),
      cellSize,
      cellSize
    ), true);
    dispatchGridRipple(map, index);
  };
  map.onfocus = () => {
    if (isPinned()) return;
    const index = Number(map.dataset.activeCell ?? 0);
    const rect = canvas.getBoundingClientRect();
    const column = index % columns;
    const row = Math.floor(index / columns);
    show(index, new DOMRect(
      rect.left + column * (cellSize + gap),
      rect.top + row * (cellSize + gap),
      cellSize,
      cellSize
    ), false);
  };
}

interface AnnotationPoint {
  x: number;
  y: number;
}

function prepareMapStageLayout(root: HTMLElement) {
  const container = root.querySelector<HTMLElement>(".lifecount-map-stage");
  if (!container) return;

  const pageWidth = Math.min(root.clientWidth, MAP_GRID_MAX_WIDTH);
  const availableStageWidth = Math.max(
    pageWidth,
    0,
    Math.min(window.innerWidth - MAP_STAGE_VIEWPORT_PADDING, MAP_STAGE_MAX_WIDTH)
  );
  const externalSpace = Math.max(0, (availableStageWidth - pageWidth) / 2);
  const showText = externalSpace >=
    MIN_TEXT_ANNOTATION_RAIL_WIDTH + MIN_TEXT_ANNOTATION_GAP;
  const compact = !showText;
  const railWidth = showText
    ? Math.min(
      FULL_ANNOTATION_RAIL_WIDTH,
      Math.max(MIN_TEXT_ANNOTATION_RAIL_WIDTH, externalSpace - MIN_TEXT_ANNOTATION_GAP)
    )
    : COMPACT_ANNOTATION_RAIL_WIDTH;
  const annotationGap = showText
    ? railWidth >= FULL_ANNOTATION_RAIL_WIDTH
      ? FULL_ANNOTATION_GAP
      : MIN_TEXT_ANNOTATION_GAP
    : COMPACT_ANNOTATION_GAP;
  const gridGutter = compact
    ? COMPACT_GRID_GUTTER
    : railWidth + annotationGap;
  const gridWidth = Math.max(
    0,
    Math.min(pageWidth, availableStageWidth - gridGutter * 2)
  );
  // Set the stage before the grid or canvas measures its width. Otherwise a
  // resize can leave the canvas one render behind the visible grid.
  container.style.width = `${availableStageWidth}px`;
  container.style.left = "50%";
  container.style.marginInline = "0";
  container.style.transform = "translateX(-50%)";
  container.style.setProperty("--lifecount-grid-width", `${gridWidth}px`);
  container.dataset.annotationMode = compact ? "compact" : "full";
  container.style.setProperty("--annotation-rail-width", `${railWidth}px`);
  container.style.setProperty("--annotation-grid-gap", `${annotationGap}px`);
  container.style.setProperty("--lifecount-grid-gutter", `${gridGutter}px`);
  root.querySelector<HTMLElement>(".lifecount-panel")?.style.setProperty(
    "--lifecount-grid-width",
    `${gridWidth}px`
  );
}

function renderLifeAnnotations(
  root: HTMLElement,
  cells: LifeCell[],
  state: LifeCountState,
  countryId: LifePresetCountryId,
  biography: LifeBiographyProfile | null
) {
  const map = root.querySelector<HTMLElement>("[data-lifecount-map]");
  const annotations = root.querySelector<HTMLElement>("[data-lifecount-annotations]");
  const annotationPopover = root.querySelector<HTMLElement>("[data-lifecount-annotation-popover]");
  const container = root.querySelector<HTMLElement>(".lifecount-map-stage");
  if (!map || !annotations || !container || !cells.length) return;
  annotations.replaceChildren();
  if (annotationPopover) {
    annotationPopover.replaceChildren();
    annotationPopover.hidden = true;
  }
  container.style.minHeight = "";

  const columns = Number(map.dataset.columns);
  const cellSize = Number(map.dataset.cellSize);
  const gap = Number(map.dataset.gap);
  if (!columns || !cellSize || !Number.isFinite(gap)) return;

  const diameter = Math.max(6, cellSize * 1.8);
  const radius = diameter / 2;
  const stroke = Math.max(1, Math.min(3, cellSize * 0.18));
  const axisHeight = 18;
  annotations.style.setProperty("--lifecount-annotation-pin-size", `${diameter}px`);
  annotations.style.setProperty("--lifecount-annotation-stroke", `${stroke}px`);
  container.style.paddingTop = `${radius + stroke + axisHeight}px`;
  const compact = container.dataset.annotationMode === "compact";
  const layout = getComputedStyle(container);
  const railWidth = Number.parseFloat(layout.getPropertyValue("--annotation-rail-width"));
  const gridHeight = map.offsetTop + map.getBoundingClientRect().height + radius + stroke;
  const labelGap = 20;
  const padding = 16;
  const birthday = cells[0].start;
  const country = lifeCountryAnnotations[countryId];
  const specialPeriods = biography?.specialPeriods ?? country?.specialPeriods ?? [];
  const events = [...(biography?.events ?? country?.events ?? [])];
  if (
    biography?.deathDate &&
    !events.some((event) => event.type === "demographic" && event.label.includes("去世"))
  ) {
    events.push({
      age: ageAt(birthday, biography.deathDate),
      label: "去世",
      type: "demographic",
      year: biography.deathDate,
      detail: `${biography.deathDate}；享年 ${ageAt(birthday, biography.deathDate)} 岁。`,
      status: "verified",
      sourceUrl: biography.sourceUrl
    });
  }

  const positionForDate = (date: string): AnnotationPoint | null => {
    const index = cells.findIndex((cell) => cell.start <= date && date <= cell.end);
    if (index < 0) return null;
    return {
      x: map.offsetLeft + (index % columns) * (cellSize + gap) + cellSize / 2,
      y: map.offsetTop + Math.floor(index / columns) * (cellSize + gap) + cellSize / 2
    };
  };
  const dateAtAge = (age: number) => {
    const start = new Date(`${birthday}T00:00:00Z`);
    const year = Math.floor(age);
    start.setUTCFullYear(start.getUTCFullYear() + year);
    const next = new Date(start);
    next.setUTCFullYear(next.getUTCFullYear() + 1);
    return new Date(start.getTime() + (next.getTime() - start.getTime()) * (age - year))
      .toISOString().slice(0, 10);
  };
  const drawLine = (
    parent: HTMLElement,
    start: AnnotationPoint,
    end: AnnotationPoint,
    className: string,
    startInset = 0,
    endInset = 0
  ) => {
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const distance = Math.hypot(dx, dy);
    if (distance <= startInset + endInset) return;
    const x = start.x + dx / distance * startInset;
    const y = start.y + dy / distance * startInset;
    const line = document.createElement("span");
    line.className = `lifecount-connector ${className}`;
    line.style.left = `${x}px`;
    line.style.top = `${y}px`;
    line.style.width = `${distance - startInset - endInset}px`;
    line.style.transform = `translateY(-50%) rotate(${Math.atan2(dy, dx)}rad)`;
    line.dataset.startX = String(x);
    line.dataset.startY = String(y);
    line.dataset.endX = String(end.x - dx / distance * endInset);
    line.dataset.endY = String(end.y - dy / distance * endInset);
    line.setAttribute("aria-hidden", "true");
    parent.append(line);
  };
  const drawPin = (parent: HTMLElement, point: AnnotationPoint) => {
    const pin = document.createElement("span");
    pin.className = "lifecount-stage-pin";
    pin.style.left = `${point.x}px`;
    pin.style.top = `${point.y}px`;
    pin.setAttribute("aria-hidden", "true");
    parent.append(pin);
  };
  type AnnotationLabel = {
    group: HTMLElement;
    element: HTMLElement;
    dot: HTMLButtonElement;
    anchor: AnnotationPoint;
    side: "left" | "right";
    inset: number;
    height: number;
    top: number;
  };
  const labels: AnnotationLabel[] = [];
  let annotationPopoverHideTimer: number | undefined;
  const clearAnnotationPopoverHide = () => {
    if (annotationPopoverHideTimer !== undefined) {
      window.clearTimeout(annotationPopoverHideTimer);
      annotationPopoverHideTimer = undefined;
    }
  };
  const scheduleAnnotationPopoverHide = () => {
    clearAnnotationPopoverHide();
    annotationPopoverHideTimer = window.setTimeout(() => {
      if (annotationPopover) annotationPopover.hidden = true;
    }, 180);
  };
  const showAnnotationPopover = (label: AnnotationLabel) => {
    if (!annotationPopover || !compact) return;
    clearAnnotationPopoverHide();
    annotationPopover.replaceChildren();
    const heading = document.createElement("strong");
    heading.textContent = label.element.querySelector("strong")?.textContent ?? label.dot.title;
    annotationPopover.append(heading);
    const detail = label.element.querySelector<HTMLElement>(":scope > span");
    if (detail?.textContent) {
      const detailElement = document.createElement("span");
      detailElement.textContent = detail.textContent;
      annotationPopover.append(detailElement);
    }
    const sourceLink = label.element.querySelector<HTMLAnchorElement>(".lifecount-source-link");
    if (sourceLink) {
      const link = sourceLink.cloneNode(true) as HTMLAnchorElement;
      link.classList.add("lifecount-source-link");
      annotationPopover.append(link);
    }
    annotationPopover.hidden = false;
    const stageRect = container.getBoundingClientRect();
    const dotRect = label.dot.getBoundingClientRect();
    const popoverWidth = annotationPopover.getBoundingClientRect().width;
    const popoverHeight = annotationPopover.getBoundingClientRect().height;
    const desiredLeft = label.side === "left"
      ? dotRect.left - popoverWidth - 12
      : dotRect.right + 12;
    const left = Math.max(8, Math.min(
      desiredLeft,
      window.innerWidth - popoverWidth - 8
    ));
    const desiredTop = dotRect.top - 12;
    const top = Math.max(8, Math.min(
      desiredTop,
      window.innerHeight - popoverHeight - 8
    ));
    annotationPopover.style.left = `${left - stageRect.left}px`;
    annotationPopover.style.top = `${top - stageRect.top}px`;
    annotationPopover.onmouseenter = clearAnnotationPopoverHide;
    annotationPopover.onmouseleave = scheduleAnnotationPopoverHide;
  };
  const appendLabel = (
    group: HTMLElement,
    anchor: AnnotationPoint,
    title: string,
    detail: string,
    inset: number,
    sourceUrl: string | null
  ) => {
    const side = anchor.x < map.offsetLeft + map.clientWidth / 2 ? "left" : "right";
    const element = document.createElement("span");
    element.className = `lifecount-annotation-text lifecount-annotation-text-${side}`;
    element.style.width = `${railWidth}px`;
    element.dataset.side = side;
    const dot = document.createElement("button");
    dot.type = "button";
    dot.className = "lifecount-annotation-dot";
    dot.setAttribute("aria-label", title);
    dot.title = title;
    group.append(dot);
    const heading = document.createElement("div");
    heading.className = "lifecount-annotation-heading";
    const titleElement = document.createElement("strong");
    titleElement.textContent = title;
    heading.append(titleElement);
    if (sourceUrl) {
      heading.append(
        createSourceLink(
          sourceUrl,
          sourceLinkLabel(sourceUrl, state.locale)
        )
      );
    }
    const description = document.createElement("span");
    description.textContent = detail;
    element.append(heading, description);
    group.append(element);
    annotations.append(group);
    const label: AnnotationLabel = {
      group, element, dot, anchor, side, inset,
      height: element.getBoundingClientRect().height,
      top: 0
    };
    labels.push(label);
    dot.addEventListener("mouseenter", () => showAnnotationPopover(label));
    dot.addEventListener("focus", () => showAnnotationPopover(label));
    dot.addEventListener("click", () => showAnnotationPopover(label));
    dot.addEventListener("mouseleave", scheduleAnnotationPopoverHide);
    dot.addEventListener("blur", scheduleAnnotationPopoverHide);
  };
  const appendPoint = (
    age: number,
    title: string,
    detail: string,
    className: string,
    sourceUrl: string | null,
    annotationColor?: string
  ) => {
    appendPointAtDate(dateAtAge(age), title, detail, className, sourceUrl, annotationColor);
  };
  const appendPointAtDate = (
    date: string,
    title: string,
    detail: string,
    className: string,
    sourceUrl: string | null,
    annotationColor?: string
  ) => {
    const point = positionForDate(date);
    if (!point) return;
    const group = document.createElement("span");
    group.className = `lifecount-annotation-group ${className}`;
    if (annotationColor) group.style.setProperty("--lifecount-annotation-color", annotationColor);
    drawPin(group, point);
    appendLabel(group, point, title, detail, radius, sourceUrl);
  };

  if (state.ledger.activeView === "me" && state.ledger.eventsVisibleOnGrid) {
    for (const event of state.ledger.events) {
      appendPointAtDate(
        event.date,
        event.title,
        event.note || (event.kind === "goal" ? (state.locale === "en" ? "Future goal" : "未来目标") : (state.locale === "en" ? "Personal record" : "个人记录")),
        "lifecount-personal-event-annotation",
        null,
        personalEventThemeColor(event.color)
      );
    }
  }

  if ((state.ledger.activeView === "typical" && state.showTypicalEvents) || biography) {
    for (const [index, period] of specialPeriods.entries()) {
      const start = positionForDate(dateAtAge(period.startAge));
      const end = positionForDate(
        period.endAge === null ? localDay() : dateAtAge(period.endAge)
      );
      if (!start || !end) continue;
      const group = document.createElement("span");
      group.className = "lifecount-annotation-group lifecount-event-annotation lifecount-special-period-annotation";
      group.style.setProperty(
        "--lifecount-annotation-color",
        personalEventThemeColor(PERSONAL_COLORS[index % PERSONAL_COLORS.length])
      );
      drawPin(group, start);
      drawPin(group, end);
      drawLine(group, start, end, "lifecount-special-period-line", radius, radius);
      appendLabel(
        group,
        { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 },
        period.label,
        period.detail,
        0,
        sourceUrlForSpecialPeriod(countryId, period)
      );
    }
  }
  if ((state.ledger.activeView === "typical" && state.showTypicalEvents) || biography) {
    const lifeEventAnnotationClass = biography
      ? "lifecount-biography-event-annotation"
      : "lifecount-event-annotation";
    for (const [index, event] of events.entries()) {
      const date = biography?.deathDate && event.label.includes("去世")
        ? biography.deathDate
        : dateAtAge(event.age);
      const parsedLabel = splitEventReference(event.label);
      const detail = event.detail
        ?? (parsedLabel.reference
          ? formatEventDataYear(parsedLabel.reference, state.locale)
          : event.year === null
            ? ""
            : formatEventDataYear(String(event.year), state.locale));
      appendPointAtDate(
        date,
        parsedLabel.title,
        detail,
        lifeEventAnnotationClass,
        sourceUrlForEvent(countryId, event),
        personalEventThemeColor(PERSONAL_COLORS[(index + specialPeriods.length) % PERSONAL_COLORS.length])
      );
    }
  }
  if (state.ledger.activeView === "typical" && state.showCelebrityAnnotations) {
    let celebrityIndex = 0;
    for (const person of country?.celebrities ?? []) {
      if (person.age === null) continue;
      const celebrityTitle =
        state.locale === "en"
          ? `${person.name} (${person.age})`
          : `${person.name}（${person.age}岁）`;
      appendPoint(
        person.age,
        celebrityTitle,
        `${state.locale === "en" ? "Died" : "去世"} ${person.death}`,
        "lifecount-celebrity-annotation",
        person.sourceUrl,
        personalEventThemeColor(PERSONAL_COLORS[celebrityIndex % PERSONAL_COLORS.length])
      );
      celebrityIndex += 1;
    }
  }

  // All labels, including their secondary text, share the same two rail layouts.
  const sides = ["left", "right"] as const;
  const requiredHeight = Math.max(gridHeight, ...sides.map((side) => {
    const items = labels.filter((label) => label.side === side);
    return padding * 2 + items.reduce((sum, item) => sum + item.height, 0)
      + Math.max(0, items.length - 1) * labelGap;
  }));
  container.style.minHeight = `${requiredHeight}px`;
  for (const side of sides) {
    const items = labels.filter((label) => label.side === side).sort((a, b) => a.anchor.y - b.anchor.y);
    let nextTop = padding;
    for (const item of items) {
      item.top = Math.max(nextTop, item.anchor.y - 24 - item.height / 2);
      nextTop = item.top + item.height + labelGap;
    }
    let bottom = requiredHeight - padding;
    for (const item of [...items].reverse()) {
      item.top = Math.min(item.top, bottom - item.height);
      bottom = item.top - labelGap;
    }
    for (const item of items) {
      item.element.style.top = `${item.top}px`;
      const endpointGap = compact
        ? 24
        : Math.max(8, Number.parseFloat(layout.getPropertyValue("--annotation-grid-gap")) - 8);
      const endpoint = {
        x: side === "left"
          ? map.offsetLeft - endpointGap
          : map.offsetLeft + map.clientWidth + endpointGap,
        y: item.top + item.height / 2
      };
      item.dot.style.left = `${endpoint.x}px`;
      item.dot.style.top = `${endpoint.y}px`;
      drawLine(item.group, item.anchor, endpoint, "lifecount-label-connector", item.inset);
    }
  }

  const xAxis = root.querySelector<HTMLElement>("[data-lifecount-axis-x]");
  const yAxis = root.querySelector<HTMLElement>("[data-lifecount-axis-y]");
  if (xAxis && yAxis) {
    const createAxisLabel = (text: string) => {
      const label = document.createElement("span");
      label.className = "lifecount-axis-label";
      label.textContent = text;
      return label;
    };
    xAxis.replaceChildren();
    yAxis.replaceChildren();
    xAxis.style.left = `${map.offsetLeft}px`;
    xAxis.style.top = `${Math.max(0, map.offsetTop - 18)}px`;
    xAxis.style.width = `${map.clientWidth}px`;
    xAxis.style.height = "1rem";
    yAxis.style.left = "0";
    yAxis.style.top = `${map.offsetTop}px`;
    yAxis.style.width = `${map.offsetLeft}px`;
    yAxis.style.height = `${map.offsetHeight}px`;

    for (let column = 0; column < columns; column += 5) {
      const value = column;
      const label = createAxisLabel(String(value));
      label.style.left = `${column * (cellSize + gap) + cellSize / 2}px`;
      xAxis.append(label);
    }

    const lastCell = cells.at(-1);
    if (lastCell) {
      const birth = new Date(`${birthday}T00:00:00Z`).getTime();
      const last = new Date(`${lastCell.end}T00:00:00Z`).getTime();
      const maxAge = Math.ceil((last - birth) / (365.2425 * 24 * 60 * 60 * 1000));
      for (let age = 5; age <= maxAge; age += 5) {
        const point = positionForDate(dateAtAge(age));
        if (!point) continue;
        const label = createAxisLabel(String(age));
        label.style.top = `${point.y - map.offsetTop}px`;
        yAxis.append(label);
      }
    }
  }
}

function render(
  root: HTMLElement,
  config: LifeCountConfig,
  state: LifeCountState,
  visualController: VisualModeController
) {
  const url = new URL(window.location.href);
  const unit = validUnit(url.searchParams.get("unit") ?? state.unit, config.defaultUnit);
  state.unit = unit;
  const today = localDay();
  const biography = biographyById(state.biographyId);
  const personalView = !biography && state.ledger.activeView === "me";
  const typicalView = !biography && state.ledger.activeView === "typical";
  const preset = validPreset(config, typicalView ? state.ledger.typical.presetId : state.presetId);
  const profileReady = Boolean(state.ledger.profile.birthday && state.ledger.profile.displayAge);
  const birthday = personalView && profileReady ? state.ledger.profile.birthday : state.birthday;
  const displayAge = personalView && profileReady ? state.ledger.profile.displayAge ?? config.displayAge : config.displayAge;
  const stages = personalView
    ? personalStagesForGrid(state.ledger.stages, lifeCountMessages[state.locale])
    : biography
      ? stageDatesForBiography(birthday, biography)
      : stageDatesForPreset(birthday, preset, state.gender);
  const cells = biography?.deathDate
    ? lifeCellsUntil(birthday, addDays(biography.deathDate, 1), unit)
    : lifeCells(birthday, displayAge, unit);
  const lifeEnd = biography?.deathDate ?? today;
  const elapsed = cells.filter((cell) => cell.end < lifeEnd).length;
  const age = ageAt(birthday, lifeEnd);
  const messages = lifeCountMessages[state.locale];
  const elapsedPercentage = `${new Intl.NumberFormat(state.locale, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1
  }).format(cells.length ? elapsed / cells.length * 100 : 0)}%`;
  const unitLabel =
    cells.length === 1 ? messages.units[unit].one : messages.units[unit].other;

  state.presetId = preset.id;
  state.countryId = preset.countryId;
  root.dataset.unit = unit;
  root.dataset.preset = preset.id;
  root.dataset.gender = state.gender;
  root.dataset.locale = state.locale;
  root.dataset.biography = biography?.id ?? "";
  document.documentElement.lang = state.locale;
  document.title = messages.documentTitle;
  document
    .querySelector<HTMLMetaElement>('meta[name="description"]')
    ?.setAttribute("content", messages.description);
  document
    .querySelector<HTMLMetaElement>('meta[property="og:title"]')
    ?.setAttribute("content", messages.documentTitle);
  document
    .querySelector<HTMLMetaElement>('meta[property="og:description"]')
    ?.setAttribute("content", messages.description);
  document
    .querySelector<HTMLMetaElement>('meta[name="twitter:title"]')
    ?.setAttribute("content", messages.documentTitle);
  document
    .querySelector<HTMLMetaElement>('meta[name="twitter:description"]')
    ?.setAttribute("content", messages.description);

  setText(root, "[data-lifecount-age]", personalView && !profileReady ? "—" : messages.summaryAge(age));
  setText(
    root,
    "[data-lifecount-summary]",
    personalView && !profileReady
      ? (state.locale === "en" ? "Complete your personal profile to begin" : "请完善个人资料后开始")
      : messages.summaryElapsed(
        elapsed.toLocaleString(state.locale),
        cells.length.toLocaleString(state.locale),
        unitLabel,
        elapsedPercentage
      )
  );
  const scaleNode = root.querySelector<HTMLElement>("[data-lifecount-scale]");
  if (scaleNode) {
    const visualActiveForScale = !state.biographyId && !(personalView && !profileReady) && state.visualMode !== "grid";
    const horizonEnd = anniversary(birthday, displayAge * 12);
    const scale = !biography?.deathDate && !(personalView && !profileReady)
      ? remainingLifeScale(today, horizonEnd)
      : { summers: 0, weekends: 0 };
    const showScale = !visualActiveForScale && (scale.summers > 0 || scale.weekends > 0);
    scaleNode.hidden = !showScale;
    scaleNode.textContent = showScale
      ? messages.summaryLifeScale(
        scale.summers.toLocaleString(state.locale),
        scale.weekends.toLocaleString(state.locale)
      )
      : "";
  }
  renderStaticCopy(root, messages);
  const personalCopy = state.locale === "en"
    ? {
    timeline: "Timeline", budget: "Budget", stages: "Life stages", importTemplate: "Import typical timeline", addStage: "Add stage", events: "Life events", addEvent: "Add event", all: "All", rail: "Sidebar", goals: "Future goals", export: "Export backup", import: "Import backup", people: "Important people", add: "Add", showEvents: "Show life event annotations"
    }
    : {
      timeline: "履历", budget: "预算", stages: "人生阶段", importTemplate: "从典型模板导入", addStage: "添加阶段", events: "人生事件", addEvent: "添加事件", all: "全部", rail: "侧边栏", goals: "未来目标", export: "导出备份", import: "导入备份", people: "重要的人", add: "添加", showEvents: "显示人生事件注释"
    };
  setText(root, "[data-personal-segment=\"timeline\"]", personalCopy.timeline);
  setText(root, "[data-personal-segment=\"budget\"]", personalCopy.budget);
  setText(root, "[data-personal-stages-title]", personalCopy.stages);
  setText(root, "[data-personal-events-title]", personalCopy.events);
  setText(root, "[data-personal-events-grid-toggle-label]", personalCopy.showEvents);
  const eventGridToggle = root.querySelector<HTMLButtonElement>("[data-personal-events-grid-toggle]");
  if (eventGridToggle) {
    eventGridToggle.setAttribute("aria-pressed", String(state.ledger.eventsVisibleOnGrid));
    eventGridToggle.setAttribute("aria-label", personalCopy.showEvents);
    eventGridToggle.title = personalCopy.showEvents;
  }
  setText(root, "[data-typical-country-label]", state.locale === "en" ? "Country" : "国家");
  setText(root, "[data-typical-preset-label]", state.locale === "en" ? "Template" : "模板");
  setText(root, "[data-personal-event-filter=\"all\"]", personalCopy.all);
  setText(root, "[data-personal-event-filter=\"rail\"]", personalCopy.rail);
  setText(root, "[data-personal-event-filter=\"goal\"]", personalCopy.goals);
  setText(root, "[data-personal-export-label]", personalCopy.export);
  setText(root, "[data-personal-import-label]", personalCopy.import);
  setLabel(root, "[data-personal-export]", personalCopy.export);
  setLabel(root, "[data-personal-import]", personalCopy.import);
  setText(root, "[data-people-title]", personalCopy.people);
  setText(root, "[data-person-add]", personalCopy.add);
  setText(root, "[data-biography-compare-age-label]", state.locale === "en" ? "Mark my current age" : "标出我的当前年龄");
  setText(root, "[data-copy-typical-to-personal]", state.locale === "en" ? "Copy to Me for editing" : "复制到「我」进行编辑");
  const stageImportButton = root.querySelector<HTMLButtonElement>("[data-personal-import-template]");
  const stageAddButton = root.querySelector<HTMLButtonElement>("[data-personal-add-stage]");
  const eventImportButton = root.querySelector<HTMLButtonElement>("[data-personal-import-events]");
  const eventAddButton = root.querySelector<HTMLButtonElement>("[data-personal-add-event]");
  const buttonCopy = state.locale === "en"
    ? { stageImport: "Import typical stages", stageAdd: "Add life stage", eventImport: "Import typical events", eventAdd: "Add life event" }
    : { stageImport: "导入典型人生阶段", stageAdd: "添加人生阶段", eventImport: "导入典型人生事件", eventAdd: "添加人生事件" };
  const buttonCopyPairs: Array<[HTMLButtonElement | null, string]> = [[stageImportButton, buttonCopy.stageImport], [stageAddButton, buttonCopy.stageAdd], [eventImportButton, buttonCopy.eventImport], [eventAddButton, buttonCopy.eventAdd]];
  buttonCopyPairs.forEach(([button, label]) => {
    if (!button || typeof label !== "string") return;
    button.setAttribute("aria-label", label);
    button.setAttribute("title", label);
  });
  visualController.update({
    mode: state.biographyId || (personalView && !profileReady) ? "grid" : state.visualMode,
    birthday,
    displayAge,
    locale: state.locale,
    messages,
    enabled: !state.biographyId && !(personalView && !profileReady)
  });
  const shareButton = root.querySelector<HTMLButtonElement>("[data-lifecount-share]");
  if (shareButton) {
    shareButton.hidden = personalView && !profileReady;
  }
  const settingsButton = root.querySelector<HTMLButtonElement>("[data-lifecount-settings]");
  const combinedAnnotationToggle = root.querySelector<HTMLButtonElement>("[data-lifecount-stage-annotations-toggle]");
  const stageAnnotationToggle = root.querySelector<HTMLButtonElement>("[data-lifecount-typical-stage-toggle]");
  const typicalEventsToggle = root.querySelector<HTMLButtonElement>("[data-lifecount-typical-events-toggle]");
  const celebrityAnnotationToggle = root.querySelector<HTMLButtonElement>("[data-lifecount-typical-celebrity-toggle]");
  if (settingsButton) settingsButton.disabled = false;
  if (combinedAnnotationToggle) {
    const combinedVisible = state.showStageAnnotations || state.showTypicalEvents;
    combinedAnnotationToggle.setAttribute("aria-pressed", String(combinedVisible));
    combinedAnnotationToggle.disabled = false;
  }
  if (stageAnnotationToggle) {
    setText(root, "[data-typical-stage-toggle-label]", state.locale === "en" ? "Typical stages" : "典型阶段");
    stageAnnotationToggle.setAttribute("aria-label", state.locale === "en" ? "Show typical stages" : "显示典型阶段");
    stageAnnotationToggle.title = state.locale === "en" ? "Show typical stages" : "显示典型阶段";
    stageAnnotationToggle.setAttribute("aria-pressed", String(state.showStageAnnotations));
    stageAnnotationToggle.disabled = false;
  }
  if (typicalEventsToggle) {
    setText(root, "[data-typical-events-toggle-label]", state.locale === "en" ? "Typical events" : "典型事件");
    typicalEventsToggle.setAttribute("aria-label", state.locale === "en" ? "Show typical events" : "显示典型事件");
    typicalEventsToggle.title = state.locale === "en" ? "Show typical events" : "显示典型事件";
    typicalEventsToggle.setAttribute("aria-pressed", String(state.showTypicalEvents));
    typicalEventsToggle.disabled = false;
  }
  if (celebrityAnnotationToggle) {
    setText(root, "[data-typical-celebrity-toggle-label]", state.locale === "en" ? "Celebrity birthdays" : "名人诞辰");
    celebrityAnnotationToggle.setAttribute("aria-label", state.locale === "en" ? "Show celebrity birthdays" : "显示名人诞辰");
    celebrityAnnotationToggle.title = state.locale === "en" ? "Show celebrity birthdays" : "显示名人诞辰";
    celebrityAnnotationToggle.setAttribute("aria-pressed", String(state.showCelebrityAnnotations));
    celebrityAnnotationToggle.disabled = false;
  }
  setText(
    root,
    "[data-lifecount-settings-tab-label=\"me\"]",
    state.locale === "en" ? "Me" : "我"
  );
  setText(
    root,
    "[data-lifecount-settings-tab-label=\"biography\"]",
    state.locale === "en" ? "Biography" : "名人履历"
  );
  setText(
    root,
    "[data-lifecount-settings-tab-label=\"typical\"]",
    state.locale === "en" ? "Typical" : "典型履历"
  );
  root.querySelectorAll<HTMLButtonElement>("[data-lifecount-settings-tab]").forEach((tab) => {
    const selected = tab.dataset.lifecountSettingsTab === state.settingsTab;
    tab.setAttribute("aria-selected", String(selected));
  });
  root.querySelector<HTMLElement>("[data-lifecount-settings-panel=\"me\"]")?.toggleAttribute("hidden", state.settingsTab !== "me");
  root.querySelector<HTMLElement>("[data-lifecount-settings-panel=\"typical\"]")?.toggleAttribute("hidden", state.settingsTab !== "typical");
  root.querySelector<HTMLElement>("[data-lifecount-settings-panel=\"biography\"]")?.toggleAttribute("hidden", state.settingsTab !== "biography");
  renderCountryOptions(root, config, state, messages);
  renderPresetOptions(root, config, state, messages, state.locale);
  renderTypicalOptions(root, config, state, state.locale);
  renderBiographyOptions(root, state, messages);
  const biographyBirthday = root.querySelector<HTMLInputElement>("[data-lifecount-biography-birthday]");
  const biographyDisplayAge = root.querySelector<HTMLInputElement>("[data-lifecount-biography-display-age]");
  if (biographyBirthday) biographyBirthday.value = biography?.birthDate ?? state.birthday;
  if (biographyDisplayAge) biographyDisplayAge.value = String(config.displayAge);
  const personalBirthday = root.querySelector<HTMLInputElement>("[data-lifecount-birthday]");
  const personalDisplayAge = root.querySelector<HTMLInputElement>("[data-lifecount-display-age]");
  const typicalBirthday = root.querySelector<HTMLInputElement>("[data-typical-birthday]");
  const typicalDisplayAge = root.querySelector<HTMLInputElement>("[data-typical-display-age]");
  if (personalBirthday) personalBirthday.value = state.ledger.profile.birthday;
  if (personalDisplayAge) personalDisplayAge.value = state.ledger.profile.displayAge ? String(state.ledger.profile.displayAge) : "";
  if (typicalBirthday) typicalBirthday.value = state.ledger.profile.birthday || config.birthday;
  if (typicalDisplayAge) typicalDisplayAge.value = String(config.displayAge);
  const typicalPreset = validPreset(config, state.ledger.typical.presetId);
  const typicalProfileBirthday = state.ledger.profile.birthday || config.birthday;
  const typicalStages = stageDatesForPreset(typicalProfileBirthday, typicalPreset, state.gender);
  const typicalCountryAnnotations = lifeCountryAnnotations[typicalPreset.countryId];
  const typicalSpecialPeriods = typicalCountryAnnotations?.specialPeriods ?? [];
  const typicalEvents = [
    ...typicalSpecialPeriods.map((period, index) => ({
      title: period.label,
      date: `${formatDateForDisplay(anniversary(typicalProfileBirthday, Math.round(period.startAge * 12)), state.locale)} — ${period.endAge === null ? (state.locale === "en" ? "Present" : "至今") : formatDateForDisplay(anniversary(typicalProfileBirthday, Math.round(period.endAge * 12)), state.locale)}`,
      detail: period.detail,
      color: PERSONAL_COLORS[index % PERSONAL_COLORS.length]
    })),
    ...(typicalCountryAnnotations?.events ?? []).map((event, index) => ({
      title: splitEventReference(event.label).title,
      date: formatDateForDisplay(anniversary(typicalProfileBirthday, Math.round(event.age * 12)), state.locale),
      detail: event.detail ?? (event.year === null ? "" : formatEventDataYear(String(event.year), state.locale)),
      color: PERSONAL_COLORS[(index + typicalSpecialPeriods.length) % PERSONAL_COLORS.length]
    }))
  ];
  const typicalCelebrities = (lifeCountryAnnotations[typicalPreset.countryId]?.celebrities ?? [])
    .filter((person) => person.age !== null)
    .map((person, index) => ({
      title: person.name,
      date: formatDateForDisplay(anniversary(typicalProfileBirthday, Math.round((person.age ?? 0) * 12)), state.locale),
      detail: state.locale === "en" ? `Death ${person.death}` : `去世 ${person.death}`,
      color: PERSONAL_COLORS[index % PERSONAL_COLORS.length]
    }));
  renderStages(root, personalView ? [] : stages, messages, state.locale, "[data-lifecount-stage-list]");
  renderStages(root, typicalStages, messages, state.locale, "[data-typical-stage-list]");
  renderAnnotationList(root, typicalEvents, "[data-typical-event-list]");
  renderAnnotationList(root, typicalCelebrities, "[data-typical-list=\"celebrity\"]");
  renderPersonalStageList(root, state.ledger, state.locale, messages, state.personalDeleteStageId);
  renderStages(root, biography ? stages : [], messages, state.locale, "[data-lifecount-biography-stage-list]");
  renderAnnotationList(
    root,
    biography
      ? [
        ...(biography.specialPeriods ?? []).map((period, index) => ({
          title: period.label,
          date: `${formatDateForDisplay(anniversary(biography.birthDate, Math.round(period.startAge * 12)), state.locale)} — ${period.endAge === null ? (state.locale === "en" ? "Present" : "至今") : formatDateForDisplay(anniversary(biography.birthDate, Math.round(period.endAge * 12)), state.locale)}`,
          detail: period.detail,
          color: PERSONAL_COLORS[index % PERSONAL_COLORS.length]
        })),
        ...biography.events.map((event, index) => ({
          title: splitEventReference(event.label).title,
          date: formatDateForDisplay(anniversary(biography.birthDate, Math.round(event.age * 12)), state.locale),
          detail: event.detail ?? (event.year === null ? "" : formatEventDataYear(String(event.year), state.locale)),
          color: PERSONAL_COLORS[(index + biography.specialPeriods.length) % PERSONAL_COLORS.length]
        }))
      ]
      : [],
    "[data-lifecount-biography-event-list]"
  );
  renderPersonalEventList(root, state.ledger, state.locale, state.personalEventFilter, state.personalDeleteEventId);
  const biographyCompareToggle = root.querySelector<HTMLButtonElement>("[data-biography-compare-age-toggle]");
  if (biographyCompareToggle) {
    biographyCompareToggle.setAttribute("aria-pressed", String(state.ledger.biographyCompareAge));
    biographyCompareToggle.disabled = !biography;
  }
  renderLegend(root, stages, messages, preset.countryId, state.locale, biography);

  const unitSelect = root.querySelector<HTMLSelectElement>("[data-lifecount-unit-select]");
  if (unitSelect) {
    const isEnglish = state.locale === "en";
    unitSelect.value = unit;
    const visualActive = !state.biographyId && state.visualMode !== "grid";
    unitSelect.disabled = visualActive;
    if (visualActive) {
      unitSelect.dataset.displayLabel = messages.visualSeconds;
      unitSelect.setAttribute("aria-label", messages.visualSeconds);
    } else {
      delete unitSelect.dataset.displayLabel;
    }
    unitSelect.closest(".lifecount-unit-select")?.classList.toggle("is-english", isEnglish);
    setText(
      root,
      "[data-lifecount-unit-label]",
      isEnglish
        ? messages.units[unit].one.charAt(0).toUpperCase() + messages.units[unit].one.slice(1)
        : messages.units[unit].short
    );
    unitSelect.querySelectorAll<HTMLOptionElement>("option").forEach((option) => {
      const optionUnit = validUnit(option.value, config.defaultUnit);
      option.textContent = isEnglish
        ? messages.units[optionUnit].one.charAt(0).toUpperCase() + messages.units[optionUnit].one.slice(1)
        : messages.units[optionUnit].short;
    });
    root.querySelectorAll<HTMLButtonElement>("[data-lifecount-unit-option]").forEach((segmentButton) => {
      const optionUnit = validUnit(segmentButton.dataset.lifecountUnitOption ?? null, config.defaultUnit);
      segmentButton.textContent = messages.units[optionUnit].short;
      segmentButton.setAttribute("aria-pressed", String(optionUnit === unit));
      segmentButton.setAttribute("aria-label", messages.views[optionUnit]);
      segmentButton.title = messages.views[optionUnit];
      segmentButton.disabled = visualActive;
    });
  }

  syncCustomSelectMenus(root);
  syncCossDatePickers(root, state.locale);
  prepareMapStageLayout(root);
  delete document.documentElement.dataset.lifecountPreOnboarding;
  const onboardingSection = root.querySelector<HTMLElement>("[data-lifecount-onboarding]");
  const mapShell = root.querySelector<HTMLElement>(".lifecount-map-shell");
  if (personalView && !profileReady) {
    if (onboardingSection) {
      syncOnboardingCard(root, state);
      onboardingSection.hidden = false;
    }
    if (mapShell) {
      mapShell.hidden = true;
    }
    root.querySelector<HTMLElement>("[data-lifecount-legend]")?.replaceChildren();
    return;
  }
  if (onboardingSection) onboardingSection.hidden = true;
  if (mapShell) mapShell.hidden = false;
  if (unit === "day" || unit === "week") {
    renderCanvas(root, cells, unit, stages, today, messages, state.locale, state, preset.countryId, biography);
  } else {
    renderDomGrid(root, cells, unit, stages, today, messages, state.locale, state, preset.countryId, biography);
  }
}

function syncOnboardingAgeChips(root: HTMLElement, value: string) {
  root.querySelectorAll<HTMLButtonElement>("[data-onboarding-age-preset]").forEach((chip) => {
    chip.setAttribute("aria-pressed", String(chip.dataset.onboardingAgePreset === value));
  });
}

function syncOnboardingCard(root: HTMLElement, state: LifeCountState) {
  const isEn = state.locale === "en";
  setText(root, "[data-onboarding-kicker]", isEn ? "SETUP" : "开始记录");
  setText(root, "[data-onboarding-title]", isEn ? "Set your starting point" : "写下你的起点");
  setText(
    root,
    "[data-onboarding-desc]",
    isEn
      ? "Enter your birthday and maximum age to generate your life grid. Everything stays in your browser."
      : "填写出生日期与最高年龄即可生成人生网格，数据仅保存在本地浏览器。"
  );
  setText(root, "[data-onboarding-birthday-label]", isEn ? "Birthday" : "出生日期");
  setText(root, "[data-onboarding-age-label]", isEn ? "Maximum age" : "最高年龄");
  setText(root, "[data-onboarding-submit]", isEn ? "Start counting" : "开始计数");
  setText(root, "[data-onboarding-foot-hint]", isEn ? "Or explore first" : "也可以先逛逛");
  setText(root, '[data-onboarding-switch="typical"]', isEn ? "Typical paths" : "典型履历");
  setText(root, '[data-onboarding-switch="biography"]', isEn ? "Biographies" : "名人履历");
  root.querySelectorAll<HTMLButtonElement>("[data-onboarding-age-preset]").forEach((chip) => {
    const years = chip.dataset.onboardingAgePreset ?? "";
    chip.textContent = isEn ? `${years} yrs` : `${years} 岁`;
  });

  const birthdayInput = root.querySelector<HTMLInputElement>("[data-onboarding-birthday]");
  if (birthdayInput && document.activeElement !== birthdayInput && state.ledger.profile.birthday) {
    birthdayInput.value = state.ledger.profile.birthday;
  }
  const ageInput = root.querySelector<HTMLInputElement>("[data-onboarding-age]");
  if (ageInput && document.activeElement !== ageInput) {
    const nextAge = String(state.ledger.profile.displayAge ?? (ageInput.value || 80));
    ageInput.value = nextAge;
    syncOnboardingAgeChips(root, nextAge);
  }
}

function setupOnboardingControls(
  root: HTMLElement,
  config: LifeCountConfig,
  state: LifeCountState,
  renderPage: () => void
) {
  const form = root.querySelector<HTMLFormElement>("[data-lifecount-onboarding-form]");
  const birthdayInput = root.querySelector<HTMLInputElement>("[data-onboarding-birthday]");
  const ageInput = root.querySelector<HTMLInputElement>("[data-onboarding-age]");
  const errorEl = root.querySelector<HTMLElement>("[data-onboarding-error]");
  if (!form || !birthdayInput || !ageInput) return;

  const setError = (message: string) => {
    if (!errorEl) return;
    errorEl.textContent = message;
    errorEl.hidden = !message;
  };

  birthdayInput.addEventListener("input", () => setError(""));
  ageInput.addEventListener("input", () => {
    setError("");
    syncOnboardingAgeChips(root, ageInput.value.trim());
  });

  root.querySelectorAll<HTMLButtonElement>("[data-onboarding-age-preset]").forEach((chip) => {
    chip.addEventListener("click", () => {
      const value = chip.dataset.onboardingAgePreset ?? "80";
      ageInput.value = value;
      syncOnboardingAgeChips(root, value);
      setError("");
    });
  });

  root.querySelectorAll<HTMLButtonElement>("[data-onboarding-switch]").forEach((button) => {
    button.addEventListener("click", () => {
      const targetTab = button.dataset.onboardingSwitch;
      if (!targetTab) return;
      root.querySelector<HTMLButtonElement>(`[data-lifecount-settings-tab="${targetTab}"]`)?.click();
    });
  });

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const isEn = state.locale === "en";
    const birthday = birthdayInput.value.trim();
    const age = Number(ageInput.value.trim());

    if (!/^\d{4}-\d{2}-\d{2}$/.test(birthday)) {
      setError(isEn ? "Please choose your birthday." : "请先选择出生日期。");
      const trigger = birthdayInput.parentElement?.querySelector<HTMLButtonElement>(".coss-date-trigger");
      (trigger ?? birthdayInput).focus();
      return;
    }
    if (!Number.isInteger(age) || age < 1 || age > 120) {
      setError(isEn ? "Enter a maximum age between 1 and 120." : "请输入 1 到 120 之间的最高年龄。");
      ageInput.focus();
      return;
    }

    setError("");
    state.ledger.profile.birthday = birthday;
    state.ledger.profile.displayAge = age;
    state.birthday = birthday;
    config.displayAge = age;
    state.ledger.activeView = "me";
    state.settingsTab = "me";
    persistPersonalLedger(window.localStorage, state.ledger);
    renderPage();
  });
}

export function initLifeCount() {
  const root = document.querySelector<HTMLElement>("[data-lifecount]");
  if (!root || root.dataset.initialized === "true") return;
  root.dataset.initialized = "true";
  const config = readConfig(root);
  if (!config) return;

  const url = new URL(window.location.href);
  const requestedBiography = biographyById(url.searchParams.get("biography"));
  const defaultPreset = validPreset(config, config.defaultPresetId);
  const ledger = readPersonalLedger(window.localStorage, {
    countryId: defaultPreset.countryId,
    presetId: defaultPreset.id,
    showStageAnnotations: false,
    showTypicalEvents: false,
    showCelebrityAnnotations: false
  });
  ledger.personalRecordsVisible = true;
  ledger.budgetPerspectiveVisible = false;
  const storedTypicalPreset = validPreset(config, ledger.typical.presetId);
  const preset = validPreset(
    config,
    requestedBiography?.basePresetId ??
      (ledger.activeView === "typical" ? storedTypicalPreset.id : defaultPreset.id)
  );
  if (ledger.profile.displayAge !== null) config.displayAge = ledger.profile.displayAge;
  const cachedBirthday = ledger.profile.birthday || config.birthday;
  const cachedUnit = validUnit(ledger.unit, config.defaultUnit);
  if (url.searchParams.has("gender")) {
    updateUrl({ gender: "" });
  }
  const state: LifeCountState = {
    locale: resolveLifeCountLocale(url.searchParams.get("lang") ?? ledger.locale),
    unit: validUnit(url.searchParams.get("unit") ?? cachedUnit, config.defaultUnit),
    settingsTab: requestedBiography ? "biography" : ledger.activeView === "typical" ? "typical" : "me",
    presetId: preset.id,
    countryId: preset.countryId,
    birthday: requestedBiography?.birthDate ?? (ledger.profile.birthday || cachedBirthday),
    biographyId: requestedBiography?.id ?? null,
    biographyRestoreBirthday: cachedBirthday,
    biographyRestorePresetId: storedTypicalPreset.id,
    biographyRestoreShowStageAnnotations: ledger.typical.showStageAnnotations,
    biographyRestoreShowCelebrityAnnotations: ledger.typical.showCelebrityAnnotations,
    gender: "unspecified",
    showStageAnnotations: requestedBiography ? false : ledger.typical.showStageAnnotations,
    showTypicalEvents: requestedBiography ? false : ledger.typical.showTypicalEvents,
    showCelebrityAnnotations: requestedBiography ? false : ledger.typical.showCelebrityAnnotations,
    visualMode: ledger.visualMode,
    ledger,
    personalEventFilter: "all",
    personalSegment: "timeline",
    personalImportKind: "stages",
    personalEditingStageId: null,
    personalEditingEventId: null,
    personalDeleteStageId: null,
    personalDeleteEventId: null
  };
  if (!requestedBiography && state.ledger.activeView === "biography") {
    state.ledger.activeView = "me";
    persistPersonalLedger(window.localStorage, state.ledger);
  }
  let visualController: VisualModeController;
  const renderPage = () => render(root, config, state, visualController);
  root.addEventListener("lifecount:refresh", renderPage);

  visualController = setupVisualMode(root, (mode) => {
    state.visualMode = mode;
    state.ledger.visualMode = mode;
    persistPersonalLedger(window.localStorage, state.ledger);
    renderPage();
  });

  setupCustomSelectMenus(root);
  initCossDatePickers(root, state.locale);
  setupSettings(root, config, state, renderPage);
  setupLanguageSwitcher(root, state, renderPage);
  setupThemeToggle(root, renderPage);
  setupBiographyControls(root, config, state, renderPage);
  setupTypicalControls(root, config, state, renderPage);
  setupAnnotationToggles(root, state, renderPage);
  setupPersonalControls(root, config, state, renderPage);
  setupOnboardingControls(root, config, state, renderPage);

  root.querySelector<HTMLSelectElement>("[data-lifecount-unit-select]")?.addEventListener("change", (event) => {
    const select = event.currentTarget as HTMLSelectElement;
    if (select.disabled) return;
    state.unit = validUnit(select.value, config.defaultUnit);
    state.ledger.unit = state.unit;
    updateUrl({ unit: state.unit });
    persistPersonalLedger(window.localStorage, state.ledger);
    renderPage();
  });
  root.querySelectorAll<HTMLButtonElement>("[data-lifecount-unit-option]").forEach((segmentButton) => {
    segmentButton.addEventListener("click", () => {
      const select = root.querySelector<HTMLSelectElement>("[data-lifecount-unit-select]");
      const nextUnit = segmentButton.dataset.lifecountUnitOption;
      if (!select || select.disabled || !nextUnit || select.value === nextUnit) return;
      select.value = nextUnit;
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
  });

  root.querySelector<HTMLButtonElement>("[data-lifecount-share]")?.addEventListener("click", () => {
    const today = localDay();
    const biography = biographyById(state.biographyId);
    const personalView = !biography && state.ledger.activeView === "me";
    const typicalView = !biography && state.ledger.activeView === "typical";
    const profileReady = Boolean(state.ledger.profile.birthday && state.ledger.profile.displayAge);
    if (personalView && !profileReady) return;
    const preset = validPreset(config, typicalView ? state.ledger.typical.presetId : state.presetId);
    const birthday = personalView ? state.ledger.profile.birthday : state.birthday;
    const displayAge = personalView ? state.ledger.profile.displayAge ?? config.displayAge : config.displayAge;
    const messages = lifeCountMessages[state.locale];
    const stages = personalView
      ? personalStagesForGrid(state.ledger.stages, messages)
      : biography
        ? stageDatesForBiography(birthday, biography)
        : stageDatesForPreset(birthday, preset, state.gender);
    const cells = biography?.deathDate
      ? lifeCellsUntil(birthday, addDays(biography.deathDate, 1), state.unit)
      : lifeCells(birthday, displayAge, state.unit);
    const lifeEnd = biography?.deathDate ?? today;
    const elapsed = cells.filter((cell) => cell.end < lifeEnd).length;
    const age = ageAt(birthday, lifeEnd);
    const progressText = `${new Intl.NumberFormat(state.locale, {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1
    }).format(cells.length ? (elapsed / cells.length) * 100 : 0)}%`;
    const unitLabel = cells.length === 1 ? messages.units[state.unit].one : messages.units[state.unit].other;
    const horizonEnd = anniversary(birthday, displayAge * 12);
    const scale = !biography?.deathDate ? remainingLifeScale(today, horizonEnd) : { summers: 0, weekends: 0 };
    const visualStage = root.querySelector<HTMLElement>("[data-lifecount-visual-stage]");
    const activeMode: VisualMode = biography ? "grid" : state.visualMode;
    const visualCanvas = activeMode === "hourglass" || activeMode === "candle"
      ? root.querySelector<HTMLCanvasElement>("[data-lifecount-hourglass-canvas]")
      : visualStage?.querySelector<HTMLCanvasElement>("canvas:not([data-lifecount-hourglass-canvas])") ?? null;

    openSnapshotModal(() => ({
      locale: state.locale,
      messages,
      mode: activeMode,
      unit: state.unit,
      ageText: messages.summaryAge(age),
      summaryText: `${elapsed.toLocaleString(state.locale)} / ${cells.length.toLocaleString(state.locale)} ${unitLabel}`,
      scaleText: scale.summers > 0 || scale.weekends > 0
        ? messages.summaryLifeScale(
          scale.summers.toLocaleString(state.locale),
          scale.weekends.toLocaleString(state.locale)
        )
        : "",
      progressText,
      birthday,
      displayAge,
      today,
      cells,
      stages,
      events: state.ledger.events,
      showEvents: personalView,
      visualCanvas,
      visualStage
    }));
  });

  let resizeFrame = 0;
  window.addEventListener(
    "resize",
    () => {
      cancelAnimationFrame(resizeFrame);
      resizeFrame = requestAnimationFrame(renderPage);
    },
    { passive: true }
  );

  renderPage();
}
