import type { LifeColor } from "@/data/lifecount";

const DAY = 86_400_000;

export type PersonalEventKind = "memory" | "turning-point" | "goal";
export type PersonalEventStatusPoint = "full" | "usual" | "low";

export interface PersonalStage {
  id: string;
  title: string;
  startDate: string;
  endDate: string | null;
  color: LifeColor;
  ongoing: boolean;
}

export interface PersonalBudget {
  sleepHours: number;
  workCommuteHours: number;
  choresScreenHours: number;
  targetRetirementAge: number;
  activeAgeLimit: number;
}

export interface PersonalImportantPerson {
  id: string;
  role: "mother" | "father" | "partner" | "child" | "custom";
  name: string;
  birthDate: string;
  approximateBirthDate: boolean;
  targetAge: number;
  annualMeetings: number;
  pinned: boolean;
}

export interface ImportantPersonSummary {
  remainingIntersectionDays: number;
  remainingIntersectionWeeks: number;
  remainingMeetings: number;
  approximate: boolean;
}

function parseDate(value: string) {
  return new Date(`${value}T00:00:00Z`);
}

function formatDate(date: Date) {
  return date.toISOString().slice(0, 10);
}

function addCalendarYears(date: string, years: number) {
  const source = parseDate(date);
  const target = new Date(source);
  target.setUTCFullYear(source.getUTCFullYear() + years);
  return formatDate(target);
}

function dateDifferenceInDays(start: string, end: string) {
  return Math.max(0, Math.round((parseDate(end).getTime() - parseDate(start).getTime()) / DAY));
}

export function ageAt(birthday: string, date: string) {
  const birthdayDate = parseDate(birthday);
  const currentDate = parseDate(date);
  let age = currentDate.getUTCFullYear() - birthdayDate.getUTCFullYear();
  const birthdayThisYear = new Date(currentDate);
  birthdayThisYear.setUTCMonth(birthdayDate.getUTCMonth(), birthdayDate.getUTCDate());
  if (currentDate < birthdayThisYear) age -= 1;
  return Math.max(0, age);
}

export function calculateFreeHours(budget: PersonalBudget, age: number) {
  const workHours = age < budget.targetRetirementAge ? budget.workCommuteHours : 0;
  return Math.max(0, 24 - budget.sleepHours - budget.choresScreenHours - workHours);
}

export function calculateEquivalentFreeWeeks(
  startDate: string,
  endExclusive: string,
  birthday: string,
  displayAge: number,
  budget: PersonalBudget
) {
  const lifeEnd = addCalendarYears(birthday, displayAge);
  const end = endExclusive < lifeEnd ? endExclusive : lifeEnd;
  let current = startDate;
  let freeHours = 0;
  while (current < end) {
    freeHours += calculateFreeHours(budget, ageAt(birthday, current));
    const next = new Date(parseDate(current).getTime() + DAY);
    current = formatDate(next);
  }
  return freeHours / (24 * 7);
}

export function validatePersonalStages(stages: PersonalStage[]) {
  const sorted = [...stages].sort((left, right) => left.startDate.localeCompare(right.startDate));
  for (const stage of sorted) {
    if (!stage.title.trim() || !stage.startDate) return { ok: false as const, reason: "invalid-stage" };
    if (stage.endDate !== null && stage.startDate > stage.endDate) {
      return { ok: false as const, reason: "invalid-range" };
    }
  }
  for (let index = 1; index < sorted.length; index += 1) {
    const previous = sorted[index - 1];
    const current = sorted[index];
    if (previous.endDate === null || previous.endDate >= current.startDate) {
      return { ok: false as const, reason: "overlap" };
    }
  }
  return { ok: true as const, stages: sorted };
}

export function splitPersonalStage(stage: PersonalStage, splitDate: string) {
  if (splitDate <= stage.startDate || (stage.endDate !== null && splitDate > stage.endDate)) {
    return null;
  }
  const previousDay = formatDate(new Date(parseDate(splitDate).getTime() - DAY));
  const before: PersonalStage = {
    ...stage,
    id: `${stage.id}-before`,
    endDate: previousDay,
    ongoing: false
  };
  const after: PersonalStage = {
    ...stage,
    id: `${stage.id}-after`,
    startDate: splitDate
  };
  return [before, after] as const;
}

export function normalizeBirthYear(value: string) {
  if (!/^\d{4}$/.test(value)) return null;
  return { date: `${value}-07-01`, approximate: true };
}

export function calculateImportantPersonSummary(
  today: string,
  userBirthday: string,
  userDisplayAge: number,
  person: PersonalImportantPerson
): ImportantPersonSummary {
  const userLifeEnd = addCalendarYears(userBirthday, userDisplayAge);
  const personLifeEnd = addCalendarYears(person.birthDate, person.targetAge);
  const cutoff = userLifeEnd < personLifeEnd ? userLifeEnd : personLifeEnd;
  const remainingIntersectionDays = dateDifferenceInDays(today, cutoff);
  return {
    remainingIntersectionDays,
    remainingIntersectionWeeks: Math.floor(remainingIntersectionDays / 7),
    remainingMeetings: Math.floor(
      remainingIntersectionDays / 365.2425 * Math.max(0, person.annualMeetings)
    ),
    approximate: person.approximateBirthDate
  };
}
