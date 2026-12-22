import assert from "node:assert/strict";
import test from "node:test";
import {
  createEmptyPersonalLedger,
  exportPersonalLedger,
  isPersonalLedger,
  parsePersonalLedgerBackup,
  persistPersonalLedger,
  PERSONAL_STORAGE_KEY,
  LEGACY_STORAGE_KEY,
  readPersonalLedger,
  type PersonalLedger
} from "../src/data/lifecount-personal.ts";
import { remainingLifeScale } from "../src/utils/lifecount.ts";
import {
  calculateEquivalentFreeWeeks,
  calculateFreeHours,
  calculateImportantPersonSummary,
  normalizeBirthYear,
  splitPersonalStage,
  validatePersonalStages,
  type PersonalBudget,
  type PersonalImportantPerson,
  type PersonalStage
} from "../src/utils/lifecount-personal.ts";

const budget: PersonalBudget = {
  sleepHours: 8,
  workCommuteHours: 9,
  choresScreenHours: 3,
  targetRetirementAge: 60,
  activeAgeLimit: 65
};

test("free hours clamp at zero and remove work after retirement", () => {
  assert.equal(calculateFreeHours(budget, 40), 4);
  assert.equal(calculateFreeHours({ ...budget, choresScreenHours: 10 }, 40), 0);
  assert.equal(calculateFreeHours(budget, 60), 13);
});

test("equivalent free weeks use the configured life horizon", () => {
  assert.equal(
    calculateEquivalentFreeWeeks("2026-01-01", "2026-01-08", "2026-01-01", 7, budget),
    0.16666666666666666
  );
});

test("personal stages allow gaps and reject overlaps", () => {
  const stages: PersonalStage[] = [
    { id: "a", title: "学习", startDate: "2000-01-01", endDate: "2004-12-31", color: "blue", ongoing: false },
    { id: "b", title: "工作", startDate: "2005-01-02", endDate: null, color: "green", ongoing: true }
  ];
  assert.deepEqual(validatePersonalStages(stages), { ok: true, stages });
  assert.equal(validatePersonalStages([
    ...stages,
    { id: "c", title: "重叠", startDate: "2004-12-31", endDate: "2005-01-05", color: "red", ongoing: false }
  ]).ok, false);
});

test("stage splitting preserves an inclusive date range", () => {
  const stage: PersonalStage = {
    id: "work",
    title: "工作",
    startDate: "2020-01-01",
    endDate: "2030-12-31",
    color: "green",
    ongoing: false
  };
  assert.deepEqual(splitPersonalStage(stage, "2025-01-01"), [
    { ...stage, id: "work-before", endDate: "2024-12-31", ongoing: false },
    { ...stage, id: "work-after", startDate: "2025-01-01" }
  ]);
});

test("year-only important-person dates are approximate", () => {
  assert.deepEqual(normalizeBirthYear("1988"), { date: "1988-07-01", approximate: true });
});

test("important-person summaries clamp remaining values", () => {
  const person: PersonalImportantPerson = {
    id: "parent",
    role: "mother",
    name: "妈妈",
    birthDate: "1960-07-01",
    approximateBirthDate: false,
    targetAge: 70,
    annualMeetings: 12,
    pinned: true
  };
  const summary = calculateImportantPersonSummary("2031-01-01", "1995-01-01", 85, person);
  assert.equal(summary.remainingMeetings, 0);
  assert.equal(summary.remainingIntersectionDays, 0);
});

test("legacy settings migrate into an empty personal ledger and typical view", () => {
  const values = new Map<string, string>([
    ["lifecount-settings-v1", JSON.stringify({ birthday: "1995-01-01", displayAge: 85, countryId: "cn", presetId: "cn-undergraduate-work", locale: "en", unit: "month" })]
  ]);
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value)
  } as Storage;
  const ledger = readPersonalLedger(storage, {
    countryId: "cn",
    presetId: "cn-undergraduate-work",
    showStageAnnotations: false,
    showCelebrityAnnotations: false
  });
  assert.equal(ledger.version, 2);
  assert.deepEqual(ledger.profile, { birthday: "1995-01-01", displayAge: 85 });
  assert.equal(ledger.locale, "en");
  assert.equal(ledger.unit, "month");
  assert.deepEqual(ledger.stages, []);
  assert.equal(isPersonalLedger(JSON.parse(values.get("lifecount-personal-v2") ?? "null")), true);
});

test("canonical state wins when legacy settings remain present", () => {
  const typical = {
    countryId: "cn" as const,
    presetId: "cn-undergraduate-work",
    showStageAnnotations: false,
    showTypicalEvents: false,
    showCelebrityAnnotations: false
  };
  const canonical = createEmptyPersonalLedger(typical);
  canonical.profile = { birthday: "2000-02-03", displayAge: 90 };
  canonical.locale = "en";
  canonical.unit = "year";
  const values = new Map<string, string>([
    [PERSONAL_STORAGE_KEY, JSON.stringify(canonical)],
    [LEGACY_STORAGE_KEY, JSON.stringify({ birthday: "1990-01-01", displayAge: 70, locale: "zh-CN" })]
  ]);
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value)
  } as Storage;

  const loaded = readPersonalLedger(storage, typical);

  assert.deepEqual(loaded.profile, canonical.profile);
  assert.equal(loaded.locale, "en");
  assert.equal(loaded.unit, "year");
  assert.deepEqual(JSON.parse(values.get(PERSONAL_STORAGE_KEY) ?? "null").profile, canonical.profile);
  assert.equal(values.has(LEGACY_STORAGE_KEY), true);
});

test("persisting state tolerates storage restrictions", () => {
  const ledger = createEmptyPersonalLedger({
    countryId: "cn",
    presetId: "cn-undergraduate-work",
    showStageAnnotations: false,
    showTypicalEvents: false,
    showCelebrityAnnotations: false
  });
  const storage = {
    getItem: () => null,
    setItem: () => {
      throw new Error("storage unavailable");
    }
  } as Storage;

  assert.doesNotThrow(() => persistPersonalLedger(storage, ledger));
});

test("backup parsing accepts a round trip and rejects malformed data", () => {
  const ledger: PersonalLedger = {
    version: 2,
    profile: { birthday: "1995-01-01", displayAge: 85 },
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
    budget,
    importantPeople: [],
    typical: { countryId: "cn", presetId: "cn-undergraduate-work", showStageAnnotations: false, showTypicalEvents: false, showCelebrityAnnotations: false }
  };
  assert.deepEqual(parsePersonalLedgerBackup(exportPersonalLedger(ledger)), ledger);
  assert.throws(() => parsePersonalLedgerBackup("{}"));
});

test("remainingLifeScale counts remaining summers and weekends safely", () => {
  assert.deepEqual(remainingLifeScale("2026-06-30", "2027-07-01"), {
    summers: 2,
    weekends: 52
  });
  assert.deepEqual(remainingLifeScale("2026-07-01", "2027-07-01"), {
    summers: 1,
    weekends: 52
  });
  assert.deepEqual(remainingLifeScale("2080-01-01", "2075-01-01"), {
    summers: 0,
    weekends: 0
  });
});
