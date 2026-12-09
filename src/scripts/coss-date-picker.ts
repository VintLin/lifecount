import type { LifeCountLocale } from "@/i18n/lifecount";

interface DatePickerBinding {
  input: HTMLInputElement;
  wrapper: HTMLDivElement;
  trigger: HTMLButtonElement;
  label: HTMLSpanElement;
}

const WEEKDAYS_ZH = ["日", "一", "二", "三", "四", "五", "六"];
const WEEKDAYS_EN = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];
const MONTHS_ZH = ["1月", "2月", "3月", "4月", "5月", "6月", "7月", "8月", "9月", "10月", "11月", "12月"];
const MONTHS_EN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const CALENDAR_ICON_SVG = `<svg class="coss-date-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 2v4"/><path d="M16 2v4"/><rect width="18" height="18" x="3" y="4" rx="2"/><path d="M3 10h18"/></svg>`;
const CHEVRON_LEFT_SVG = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg>`;
const CHEVRON_RIGHT_SVG = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg>`;

const bindings = new WeakMap<HTMLInputElement, DatePickerBinding>();
let activeLocale: LifeCountLocale = "zh-CN";
let activeBinding: DatePickerBinding | null = null;
let activePopover: HTMLDivElement | null = null;
let viewYear = new Date().getFullYear();
let viewMonth = new Date().getMonth();
let globalListenersBound = false;

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function formatIso(year: number, monthIndex: number, day: number): string {
  return `${year}-${pad2(monthIndex + 1)}-${pad2(day)}`;
}

function parseIso(value: string): { year: number; month: number; day: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  if (month < 0 || month > 11 || day < 1 || day > 31) return null;
  return { year, month, day };
}

function todayIso(): string {
  const now = new Date();
  return formatIso(now.getFullYear(), now.getMonth(), now.getDate());
}

function updateTriggerDisplay(binding: DatePickerBinding) {
  const { input, trigger, label } = binding;
  const value = input.value.trim();
  const isEn = activeLocale === "en";
  trigger.disabled = input.disabled;

  if (value) {
    label.textContent = value;
    trigger.classList.remove("is-placeholder");
  } else {
    label.textContent = isEn ? "Pick a date" : "选择日期";
    trigger.classList.add("is-placeholder");
  }
}

function positionPopover(popover: HTMLDivElement, trigger: HTMLButtonElement) {
  const rect = trigger.getBoundingClientRect();
  const popWidth = popover.offsetWidth || 276;
  const popHeight = popover.offsetHeight || 312;
  const margin = 10;
  const gap = 6;

  let top = rect.bottom + gap;
  if (top + popHeight > window.innerHeight - margin && rect.top - gap - popHeight >= margin) {
    top = rect.top - gap - popHeight;
  }
  top = Math.max(margin, Math.min(top, window.innerHeight - popHeight - margin));

  let left = rect.left;
  if (left + popWidth > window.innerWidth - margin) {
    left = rect.right - popWidth;
  }
  left = Math.max(margin, Math.min(left, window.innerWidth - popWidth - margin));

  // Account for any ancestor containing block (e.g. backdrop-filter on <dialog>)
  popover.style.top = "0px";
  popover.style.left = "0px";
  const origin = popover.getBoundingClientRect();
  popover.style.top = `${Math.round(top - origin.top)}px`;
  popover.style.left = `${Math.round(left - origin.left)}px`;
}

function closePopover(restoreFocus = false) {
  const prevBinding = activeBinding;
  if (activePopover) {
    activePopover.remove();
    activePopover = null;
  }
  if (activeBinding) {
    activeBinding.trigger.setAttribute("aria-expanded", "false");
    activeBinding = null;
  }
  if (restoreFocus && prevBinding) {
    prevBinding.trigger.focus();
  }
}

function commitDate(binding: DatePickerBinding, nextIso: string) {
  binding.input.value = nextIso;
  updateTriggerDisplay(binding);
  binding.input.dispatchEvent(new Event("input", { bubbles: true }));
  binding.input.dispatchEvent(new Event("change", { bubbles: true }));
  closePopover(true);
}

function renderCalendarContents(popover: HTMLDivElement, binding: DatePickerBinding) {
  const isEn = activeLocale === "en";
  const selectedIso = binding.input.value.trim();
  const today = todayIso();
  const months = isEn ? MONTHS_EN : MONTHS_ZH;
  const weekdays = isEn ? WEEKDAYS_EN : WEEKDAYS_ZH;

  popover.replaceChildren();

  // Header: prev | month + year dropdowns | next
  const header = document.createElement("div");
  header.className = "coss-cal-header";

  const prevBtn = document.createElement("button");
  prevBtn.type = "button";
  prevBtn.className = "coss-cal-nav";
  prevBtn.setAttribute("aria-label", isEn ? "Previous month" : "上个月");
  prevBtn.innerHTML = CHEVRON_LEFT_SVG;
  prevBtn.addEventListener("click", () => {
    if (viewMonth === 0) {
      viewMonth = 11;
      viewYear -= 1;
    } else {
      viewMonth -= 1;
    }
    renderCalendarContents(popover, binding);
  });

  const dropdowns = document.createElement("div");
  dropdowns.className = "coss-cal-dropdowns";

  const yearSelect = document.createElement("select");
  yearSelect.className = "coss-cal-select";
  yearSelect.setAttribute("aria-label", isEn ? "Year" : "年份");
  const currentYear = new Date().getFullYear();
  const minYear = Math.min(1900, viewYear - 5);
  const maxYear = Math.max(currentYear + 50, viewYear + 5);
  for (let y = maxYear; y >= minYear; y--) {
    const opt = document.createElement("option");
    opt.value = String(y);
    opt.textContent = isEn ? String(y) : `${y}年`;
    if (y === viewYear) opt.selected = true;
    yearSelect.appendChild(opt);
  }
  yearSelect.addEventListener("change", () => {
    viewYear = Number(yearSelect.value);
    renderCalendarContents(popover, binding);
  });

  const monthSelect = document.createElement("select");
  monthSelect.className = "coss-cal-select";
  monthSelect.setAttribute("aria-label", isEn ? "Month" : "月份");
  months.forEach((name, idx) => {
    const opt = document.createElement("option");
    opt.value = String(idx);
    opt.textContent = name;
    if (idx === viewMonth) opt.selected = true;
    monthSelect.appendChild(opt);
  });
  monthSelect.addEventListener("change", () => {
    viewMonth = Number(monthSelect.value);
    renderCalendarContents(popover, binding);
  });

  if (isEn) {
    dropdowns.append(monthSelect, yearSelect);
  } else {
    dropdowns.append(yearSelect, monthSelect);
  }

  const nextBtn = document.createElement("button");
  nextBtn.type = "button";
  nextBtn.className = "coss-cal-nav";
  nextBtn.setAttribute("aria-label", isEn ? "Next month" : "下个月");
  nextBtn.innerHTML = CHEVRON_RIGHT_SVG;
  nextBtn.addEventListener("click", () => {
    if (viewMonth === 11) {
      viewMonth = 0;
      viewYear += 1;
    } else {
      viewMonth += 1;
    }
    renderCalendarContents(popover, binding);
  });

  header.append(prevBtn, dropdowns, nextBtn);
  popover.appendChild(header);

  // Weekday header
  const weekRow = document.createElement("div");
  weekRow.className = "coss-cal-weekdays";
  weekdays.forEach((day) => {
    const cell = document.createElement("span");
    cell.textContent = day;
    weekRow.appendChild(cell);
  });
  popover.appendChild(weekRow);

  // Days grid (6 weeks = 42 cells)
  const grid = document.createElement("div");
  grid.className = "coss-cal-grid";
  grid.setAttribute("role", "grid");

  const firstDayOfWeek = new Date(viewYear, viewMonth, 1).getDay();
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
  const daysInPrevMonth = new Date(viewYear, viewMonth, 0).getDate();

  for (let i = 0; i < 42; i++) {
    let cellYear = viewYear;
    let cellMonth = viewMonth;
    let dayNum = 0;
    let outside = false;

    if (i < firstDayOfWeek) {
      outside = true;
      dayNum = daysInPrevMonth - firstDayOfWeek + i + 1;
      if (cellMonth === 0) {
        cellMonth = 11;
        cellYear -= 1;
      } else {
        cellMonth -= 1;
      }
    } else if (i >= firstDayOfWeek + daysInMonth) {
      outside = true;
      dayNum = i - firstDayOfWeek - daysInMonth + 1;
      if (cellMonth === 11) {
        cellMonth = 0;
        cellYear += 1;
      } else {
        cellMonth += 1;
      }
    } else {
      dayNum = i - firstDayOfWeek + 1;
    }

    const iso = formatIso(cellYear, cellMonth, dayNum);
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "coss-cal-day";
    btn.textContent = String(dayNum);
    btn.dataset.date = iso;
    if (outside) btn.classList.add("is-outside");
    if (iso === today) btn.classList.add("is-today");
    if (iso === selectedIso) {
      btn.classList.add("is-selected");
      btn.setAttribute("aria-selected", "true");
    }
    btn.addEventListener("click", () => commitDate(binding, iso));
    grid.appendChild(btn);
  }
  popover.appendChild(grid);

  // Footer: Today (+ Clear for optional fields)
  const footer = document.createElement("div");
  footer.className = "coss-cal-footer";

  const todayBtn = document.createElement("button");
  todayBtn.type = "button";
  todayBtn.className = "coss-cal-foot-btn";
  todayBtn.textContent = isEn ? "Today" : "今天";
  todayBtn.addEventListener("click", () => commitDate(binding, today));
  footer.appendChild(todayBtn);

  if (!binding.input.required) {
    const clearBtn = document.createElement("button");
    clearBtn.type = "button";
    clearBtn.className = "coss-cal-foot-btn is-muted";
    clearBtn.textContent = isEn ? "Clear" : "清除";
    clearBtn.addEventListener("click", () => commitDate(binding, ""));
    footer.appendChild(clearBtn);
  }

  popover.appendChild(footer);
}

function openPopover(binding: DatePickerBinding) {
  if (binding.input.disabled) return;
  if (activeBinding === binding) {
    closePopover(false);
    return;
  }
  closePopover(false);

  const parsed = parseIso(binding.input.value);
  if (parsed) {
    viewYear = parsed.year;
    viewMonth = parsed.month;
  } else {
    // Default to 1995-01 for birthday fields, or current month for stages/events
    const isBirthday =
      binding.input.hasAttribute("data-onboarding-birthday") ||
      binding.input.hasAttribute("data-lifecount-birthday");
    const now = new Date();
    viewYear = isBirthday ? now.getFullYear() - 28 : now.getFullYear();
    viewMonth = isBirthday ? 0 : now.getMonth();
  }

  const popover = document.createElement("div");
  popover.className = "coss-calendar-popover";
  popover.setAttribute("role", "dialog");
  popover.setAttribute("aria-label", activeLocale === "en" ? "Choose date" : "选择日期");

  renderCalendarContents(popover, binding);

  const host = binding.input.closest("dialog") ?? document.body;
  host.appendChild(popover);

  activeBinding = binding;
  activePopover = popover;
  binding.trigger.setAttribute("aria-expanded", "true");

  positionPopover(popover, binding.trigger);
}

function bindGlobalListeners() {
  if (globalListenersBound) return;
  globalListenersBound = true;

  document.addEventListener("pointerdown", (event) => {
    if (!activePopover || !activeBinding) return;
    const target = event.target as Node | null;
    if (!target) return;
    if (activePopover.contains(target) || activeBinding.trigger.contains(target)) return;
    closePopover(false);
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && activePopover) {
      event.stopPropagation();
      closePopover(true);
    }
  });

  const reposition = () => {
    if (activePopover && activeBinding) {
      positionPopover(activePopover, activeBinding.trigger);
    }
  };
  window.addEventListener("resize", reposition, { passive: true });
  window.addEventListener("scroll", reposition, { passive: true, capture: true });
}

export function initCossDatePickers(root: HTMLElement, locale: LifeCountLocale) {
  activeLocale = locale;
  bindGlobalListeners();

  root.querySelectorAll<HTMLInputElement>('input[type="date"]').forEach((input) => {
    if (bindings.has(input)) return;

    const wrapper = document.createElement("div");
    wrapper.className = "coss-date-field";

    const trigger = document.createElement("button");
    trigger.type = "button";
    trigger.className = "coss-date-trigger";
    trigger.setAttribute("aria-haspopup", "dialog");
    trigger.setAttribute("aria-expanded", "false");
    trigger.innerHTML = CALENDAR_ICON_SVG;

    const label = document.createElement("span");
    label.className = "coss-date-label";
    trigger.appendChild(label);

    input.classList.add("coss-date-native");
    input.tabIndex = -1;
    input.setAttribute("aria-hidden", "true");

    input.parentNode?.insertBefore(wrapper, input);
    wrapper.append(trigger, input);

    const binding: DatePickerBinding = { input, wrapper, trigger, label };
    bindings.set(input, binding);
    updateTriggerDisplay(binding);

    trigger.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      openPopover(binding);
    });

    input.addEventListener("change", () => updateTriggerDisplay(binding));
    input.addEventListener("input", () => updateTriggerDisplay(binding));
  });
}

export function syncCossDatePickers(root: HTMLElement, locale: LifeCountLocale) {
  activeLocale = locale;
  root.querySelectorAll<HTMLInputElement>('input[type="date"]').forEach((input) => {
    const binding = bindings.get(input);
    if (binding) updateTriggerDisplay(binding);
  });
  if (activePopover && activeBinding) {
    renderCalendarContents(activePopover, activeBinding);
    positionPopover(activePopover, activeBinding.trigger);
  }
}
