import type { LifeColor, LifePresetCountryId, LifeUnit, VisualMode } from "@/data/lifecount";
import type { LifeCountLocale } from "@/i18n/lifecount";
import type { PersonalBudget, PersonalEventKind, PersonalEventStatusPoint, PersonalImportantPerson, PersonalStage } from "@/utils/lifecount-personal";

export const PERSONAL_STORAGE_KEY = "lifecount-personal-v2";
export const LEGACY_STORAGE_KEY = "lifecount-settings-v1";

export interface PersonalEvent {
  id: string;
  title: string;
  note: string;
  date: string;
  kind: PersonalEventKind;
  color: LifeColor;
  statusPoint: PersonalEventStatusPoint | null;
  showInRail: boolean;
  sourceId?: string;
}

export function defaultPersonalEventColor(kind: PersonalEventKind): LifeColor {
  if (kind === "goal") return "orange";
  if (kind === "turning-point") return "purple";
  return "blue";
}

const PERSONAL_EVENT_COLORS: LifeColor[] = ["blue", "cyan", "green", "orange", "pink", "purple", "red", "sand"];

export function randomPersonalEventColor(): LifeColor {
  return PERSONAL_EVENT_COLORS[Math.floor(Math.random() * PERSONAL_EVENT_COLORS.length)];
}

export interface PersonalProfile {
  birthday: string;
  displayAge: number | null;
}

export interface TypicalViewSettings {
  countryId: LifePresetCountryId;
  presetId: string;
  showStageAnnotations: boolean;
  showTypicalEvents: boolean;
  showCelebrityAnnotations: boolean;
}

export interface PersonalLedger {
  version: 2;
  profile: PersonalProfile;
  locale: LifeCountLocale;
  unit: LifeUnit;
  visualMode: VisualMode;
  activeView: "me" | "typical" | "biography";
  personalRecordsVisible: boolean;
  budgetPerspectiveVisible: boolean;
  eventsVisibleOnGrid: boolean;
  biographyCompareAge: boolean;
  stages: PersonalStage[];
  events: PersonalEvent[];
  eventColorsVersion?: 1;
  budget: PersonalBudget;
  importantPeople: PersonalImportantPerson[];
  typical: TypicalViewSettings;
}

const DEFAULT_BUDGET: PersonalBudget = {
  sleepHours: 8,
  workCommuteHours: 9,
  choresScreenHours: 3,
  targetRetirementAge: 60,
  activeAgeLimit: 65
};

function isDate(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

function isFiniteNumber(value: unknown, min: number, max: number) {
  return typeof value === "number" && Number.isFinite(value) && value >= min && value <= max;
}

function isPersonalStage(value: unknown): value is PersonalStage {
  if (!value || typeof value !== "object") return false;
  const stage = value as Partial<PersonalStage>;
  return typeof stage.id === "string" &&
    typeof stage.title === "string" &&
    isDate(stage.startDate) &&
    (stage.endDate === null || isDate(stage.endDate)) &&
    typeof stage.color === "string" &&
    typeof stage.ongoing === "boolean";
}

function isPersonalEvent(value: unknown): value is PersonalEvent {
  if (!value || typeof value !== "object") return false;
  const event = value as Partial<PersonalEvent>;
  return typeof event.id === "string" &&
    typeof event.title === "string" &&
    typeof event.note === "string" &&
    isDate(event.date) &&
    (event.kind === "memory" || event.kind === "turning-point" || event.kind === "goal") &&
    (event.color === undefined || ["blue", "cyan", "green", "orange", "pink", "purple", "red", "sand"].includes(event.color)) &&
    (event.statusPoint === null || event.statusPoint === "full" || event.statusPoint === "usual" || event.statusPoint === "low") &&
    typeof event.showInRail === "boolean" &&
    (event.sourceId === undefined || typeof event.sourceId === "string");
}

function isBudget(value: unknown): value is PersonalBudget {
  if (!value || typeof value !== "object") return false;
  const budget = value as Partial<PersonalBudget>;
  return isFiniteNumber(budget.sleepHours, 0, 24) &&
    isFiniteNumber(budget.workCommuteHours, 0, 24) &&
    isFiniteNumber(budget.choresScreenHours, 0, 24) &&
    isFiniteNumber(budget.targetRetirementAge, 1, 120) &&
    isFiniteNumber(budget.activeAgeLimit, 1, 120);
}

function isImportantPerson(value: unknown): value is PersonalImportantPerson {
  if (!value || typeof value !== "object") return false;
  const person = value as Partial<PersonalImportantPerson>;
  return typeof person.id === "string" &&
    (person.role === "mother" || person.role === "father" || person.role === "partner" || person.role === "child" || person.role === "custom") &&
    typeof person.name === "string" &&
    isDate(person.birthDate) &&
    typeof person.approximateBirthDate === "boolean" &&
    isFiniteNumber(person.targetAge, 1, 120) &&
    isFiniteNumber(person.annualMeetings, 0, 366) &&
    typeof person.pinned === "boolean";
}

export function createEmptyPersonalLedger(typical: TypicalViewSettings): PersonalLedger {
  return {
    version: 2,
    profile: { birthday: "", displayAge: null },
    locale: "zh-CN",
    unit: "week",
    visualMode: "grid",
    activeView: "me",
    personalRecordsVisible: true,
    budgetPerspectiveVisible: false,
    eventsVisibleOnGrid: false,
    biographyCompareAge: false,
    stages: [],
    events: [],
    budget: { ...DEFAULT_BUDGET },
    importantPeople: [],
    typical
  };
}

export function isPersonalLedger(value: unknown): value is PersonalLedger {
  if (!value || typeof value !== "object") return false;
  const ledger = value as Partial<PersonalLedger>;
  return ledger.version === 2 &&
    !!ledger.profile &&
    (ledger.profile.birthday === "" || isDate(ledger.profile.birthday)) &&
    (ledger.profile.displayAge === null || isFiniteNumber(ledger.profile.displayAge, 1, 120)) &&
    (ledger.locale === "zh-CN" || ledger.locale === "en") &&
    (ledger.unit === "day" || ledger.unit === "week" || ledger.unit === "month" || ledger.unit === "year") &&
    (ledger.visualMode === "grid" || ledger.visualMode === "hourglass" || ledger.visualMode === "candle" || ledger.visualMode === "daylight" || ledger.visualMode === "homebuilding" || ledger.visualMode === "tree" || ledger.visualMode === "bamboo") &&
    (ledger.activeView === "me" || ledger.activeView === "typical" || ledger.activeView === "biography") &&
    typeof ledger.personalRecordsVisible === "boolean" &&
    typeof ledger.budgetPerspectiveVisible === "boolean" &&
    (typeof ledger.eventsVisibleOnGrid === "boolean" || typeof ledger.eventsVisibleOnGrid === "undefined") &&
    typeof ledger.biographyCompareAge === "boolean" &&
    Array.isArray(ledger.stages) && ledger.stages.every(isPersonalStage) &&
    Array.isArray(ledger.events) && ledger.events.every(isPersonalEvent) &&
    isBudget(ledger.budget) &&
    Array.isArray(ledger.importantPeople) && ledger.importantPeople.every(isImportantPerson) &&
    !!ledger.typical &&
    typeof ledger.typical.countryId === "string" &&
    typeof ledger.typical.presetId === "string" &&
    typeof ledger.typical.showStageAnnotations === "boolean" &&
    (typeof ledger.typical.showTypicalEvents === "boolean" || typeof ledger.typical.showTypicalEvents === "undefined") &&
    typeof ledger.typical.showCelebrityAnnotations === "boolean";
}

function readJson(storage: Storage, key: string) {
  const raw = storage.getItem(key);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
}

function writeJson(storage: Storage, key: string, value: unknown) {
  try {
    storage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage restrictions should not block the in-memory page.
  }
}

function normalizePersonalEventColors(ledger: PersonalLedger) {
  ledger.events = ledger.events.map((event) => ({
    ...event,
    color: event.color ?? defaultPersonalEventColor(event.kind)
  }));
  if (ledger.eventColorsVersion !== 1 && ledger.events.some((event) => event.sourceId)) {
    ledger.events = ledger.events.map((event) => event.sourceId && event.color === "blue"
      ? { ...event, color: randomPersonalEventColor() }
      : event);
    ledger.eventColorsVersion = 1;
  }
  return ledger;
}

export function readPersonalLedger(storage: Storage, typical: TypicalViewSettings): PersonalLedger {
  const current = readJson(storage, PERSONAL_STORAGE_KEY);
  if (isPersonalLedger(current)) {
    const ledger = current as PersonalLedger;
    ledger.eventsVisibleOnGrid ??= false;
    ledger.typical.showTypicalEvents ??= ledger.typical.showStageAnnotations;
    const normalized = normalizePersonalEventColors(ledger);
    writeJson(storage, PERSONAL_STORAGE_KEY, normalized);
    return normalized;
  }

  const legacy = readJson(storage, LEGACY_STORAGE_KEY);
  if (legacy && typeof legacy === "object") {
    const settings = legacy as Record<string, unknown>;
    const ledger = createEmptyPersonalLedger(typical);
    ledger.profile.birthday = isDate(settings.birthday) ? settings.birthday : "";
    ledger.profile.displayAge = isFiniteNumber(settings.displayAge, 1, 120) && typeof settings.displayAge === "number"
      ? settings.displayAge
      : null;
    ledger.locale = settings.locale === "en" ? "en" : "zh-CN";
    ledger.unit = settings.unit === "day" || settings.unit === "month" || settings.unit === "year" ? settings.unit : "week";
    ledger.visualMode = typeof settings.visualMode === "string" && ["grid", "hourglass", "candle", "daylight", "homebuilding", "tree", "bamboo"].includes(settings.visualMode)
      ? settings.visualMode as VisualMode
      : "grid";
    ledger.typical = {
      countryId: typeof settings.countryId === "string" ? settings.countryId as LifePresetCountryId : typical.countryId,
      presetId: typeof settings.presetId === "string" ? settings.presetId : typical.presetId,
      showStageAnnotations: settings.showStageAnnotations === true,
      showTypicalEvents: typeof settings.showTypicalEvents === "boolean" ? settings.showTypicalEvents : typical.showTypicalEvents,
      showCelebrityAnnotations: settings.showCelebrityAnnotations === true
    };
    writeJson(storage, PERSONAL_STORAGE_KEY, ledger);
    return ledger;
  }

  const ledger = createEmptyPersonalLedger(typical);
  writeJson(storage, PERSONAL_STORAGE_KEY, ledger);
  return ledger;
}

export function writePersonalLedger(storage: Storage, ledger: PersonalLedger) {
  if (!isPersonalLedger(ledger)) throw new Error("Invalid personal ledger");
  storage.setItem(PERSONAL_STORAGE_KEY, JSON.stringify(normalizePersonalEventColors(ledger)));
}

export function persistPersonalLedger(storage: Storage, ledger: PersonalLedger) {
  try {
    writePersonalLedger(storage, ledger);
  } catch {
    // Storage restrictions should not block the in-memory page.
  }
}

export function exportPersonalLedger(ledger: PersonalLedger) {
  if (!isPersonalLedger(ledger)) throw new Error("Invalid personal ledger");
  return JSON.stringify(ledger, null, 2);
}

export function parsePersonalLedgerBackup(value: string) {
  let parsed: unknown;
  try {
    parsed = JSON.parse(value) as unknown;
  } catch {
    throw new Error("Invalid JSON backup");
  }
  if (!isPersonalLedger(parsed)) throw new Error("Invalid LifeCount v2 backup");
  return normalizePersonalEventColors(parsed);
}

export function cloneStages(stages: PersonalStage[]) {
  return stages.map((stage) => ({ ...stage }));
}
