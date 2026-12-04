const fs = await import("node:fs/promises");

const outputDirectory = "/Users/Vint/Repos/01_Project_Personal/011_LifeCount/docs/e2e/personal-ledger";
await fs.mkdir(outputDirectory, { recursive: true });

const task = await taskSpace("personal ledger E2E verification");
const page = task.page("p1");
const results = [];
let previousLedger;
let previousLegacy;

try {
  await page.goto("http://127.0.0.1:4321/lifecount/", { timeout: 30000 });
  await page.waitForLoadState();
  previousLedger = await page.evaluate(() => localStorage.getItem("lifecount-personal-v2"));
  previousLegacy = await page.evaluate(() => localStorage.getItem("lifecount-settings-v1"));
  await page.evaluate(() => {
    localStorage.removeItem("lifecount-personal-v2");
    localStorage.removeItem("lifecount-settings-v1");
  });
  await page.reload();
  await page.waitForLoadState();

  const empty = await page.evaluate(() => ({
    mapText: document.querySelector("[data-lifecount-map]")?.textContent?.trim(),
    profile: document.querySelector("[data-lifecount-birthday]")?.value
  }));
  results.push({ name: "new personal profile starts empty", pass: empty.profile === "" && empty.mapText?.includes("出生日期") });

  await page.click("button[aria-label=\"人生计数设置\"]", { label: "Open personal settings" });
  await page.fill("[data-lifecount-birthday]", "1995-01-01");
  await page.fill("[data-lifecount-display-age]", "85");
  await page.press("[data-lifecount-display-age]", "Tab");
  await page.waitForTimeout(150);
  const profile = await page.evaluate(() => JSON.parse(localStorage.getItem("lifecount-personal-v2") || "{}").profile);
  results.push({ name: "profile unlocks personal grid", pass: profile.birthday === "1995-01-01" && profile.displayAge === 85 });
  await page.evaluate(() => {
    localStorage.setItem("lifecount-settings-v1", JSON.stringify({ birthday: "2001-01-01", displayAge: 60, locale: "en", unit: "year" }));
  });

  await page.goto("http://127.0.0.1:4321/lifecount/?lang=en&unit=year");
  await page.waitForLoadState();
  const urlOverlay = await page.evaluate(() => {
    const saved = JSON.parse(localStorage.getItem("lifecount-personal-v2") || "{}");
    return {
      language: document.querySelector("[data-lifecount-language]")?.value,
      unit: document.querySelector("[data-lifecount-unit-select]")?.value,
      birthday: document.querySelector("[data-lifecount-birthday]")?.value,
      savedLocale: saved.locale,
      savedUnit: saved.unit,
      savedBirthday: saved.profile?.birthday,
      legacyStillPresent: localStorage.getItem("lifecount-settings-v1") !== null
    };
  });
  results.push({ name: "URL preferences overlay canonical state without rewriting it", pass: urlOverlay.language === "en" && urlOverlay.unit === "year" && urlOverlay.birthday === "1995-01-01" && urlOverlay.savedLocale === "zh-CN" && urlOverlay.savedUnit === "week" && urlOverlay.savedBirthday === "1995-01-01" && urlOverlay.legacyStillPresent });

  await page.goto("http://127.0.0.1:4321/lifecount/");
  await page.waitForLoadState();
  const restored = await page.evaluate(() => ({
    language: document.querySelector("[data-lifecount-language]")?.value,
    unit: document.querySelector("[data-lifecount-unit-select]")?.value,
    birthday: document.querySelector("[data-lifecount-birthday]")?.value,
    displayAge: document.querySelector("[data-lifecount-display-age]")?.value
  }));
  results.push({ name: "canonical state restores after a refresh", pass: restored.language === "zh-CN" && restored.unit === "week" && restored.birthday === "1995-01-01" && restored.displayAge === "85" });
  await page.click("button[aria-label=\"人生计数设置\"]", { label: "Reopen personal settings" });

  const emptyStates = await page.evaluate(() => ({
    stages: document.querySelector("[data-personal-stage-empty]")?.textContent?.trim(),
    events: document.querySelector("[data-personal-event-empty]")?.textContent?.trim(),
    stageVisible: !document.querySelector("[data-personal-stage-empty]")?.hasAttribute("hidden"),
    eventVisible: !document.querySelector("[data-personal-event-empty]")?.hasAttribute("hidden")
  }));
  results.push({ name: "personal empty states use the shared message surface", pass: emptyStates.stages === "当前人生阶段为空" && emptyStates.events === "当前人生事件为空" && emptyStates.stageVisible && emptyStates.eventVisible });

  await page.click("[data-personal-add-stage]", { label: "Open stage form for edit test" });
  await page.fill("[data-personal-stage-title]", "Test stage");
  await page.fill("[data-personal-stage-start]", "2020-01-01");
  await page.fill("[data-personal-stage-end]", "2021-01-01");
  await page.click("[data-personal-stage-confirm]", { label: "Save stage for edit test" });
  await page.waitForTimeout(150);
  await page.click("[data-personal-edit-stage]", { label: "Open stage edit form" });
  await page.waitForSelector("[data-personal-stage-dialog]", { state: "visible", timeout: 5000 });
  const stageEditForm = await page.evaluate(() => ({
    title: document.querySelector("[data-personal-stage-dialog-title]")?.textContent,
    confirm: document.querySelector("[data-personal-stage-confirm]")?.textContent
  }));
  await page.fill("[data-personal-stage-title]", "Edited stage");
  await page.click("[data-personal-stage-confirm]", { label: "Save edited stage" });
  await page.waitForTimeout(150);
  await page.click("[data-personal-delete-stage]", { label: "Request stage deletion" });
  const stageDeletePrompt = await page.evaluate(() => ({
    confirm: document.querySelectorAll("[data-personal-confirm-delete-stage]").length,
    cancel: document.querySelectorAll("[data-personal-cancel-delete-stage]").length
  }));
  await page.click("[data-personal-confirm-delete-stage]", { label: "Confirm stage deletion" });
  await page.waitForTimeout(150);
  const stageEditDelete = await page.evaluate(() => ({
    title: document.querySelector("[data-personal-stage-empty]")?.textContent?.trim(),
    stages: JSON.parse(localStorage.getItem("lifecount-personal-v2") || "{}").stages?.length
  }));
  results.push({ name: "stage edit and delete use visible controls", pass: stageEditForm.title === "编辑阶段" && stageEditForm.confirm === "保存修改" && stageDeletePrompt.confirm === 1 && stageDeletePrompt.cancel === 1 && stageEditDelete.title === "当前人生阶段为空" && stageEditDelete.stages === 0 });

  await page.click("[data-lifecount-settings-tab=\"typical\"]", { label: "Open typical settings" });
  const typicalOptions = await page.evaluate(() => ({
    countries: document.querySelectorAll("[data-typical-country] option").length,
    templates: document.querySelectorAll("[data-typical-preset] option").length,
    rows: [...document.querySelectorAll(".lifecount-typical-settings-item")].map((row) => row.textContent?.trim()),
    switches: document.querySelectorAll("[data-lifecount-typical-stage-toggle], [data-lifecount-typical-events-toggle], [data-lifecount-typical-celebrity-toggle]").length,
    personalImportControls: document.querySelectorAll("[data-personal-import-country], [data-personal-import-template-select]").length,
    typicalCountry: document.querySelector("[data-typical-country]")?.value,
    typicalPreset: document.querySelector("[data-typical-preset]")?.value
  }));
  results.push({ name: "typical settings have independent country and template selectors", pass: typicalOptions.countries === 7 && typicalOptions.templates > 0 && typicalOptions.rows.length === 3 && typicalOptions.rows.every((row) => row.includes("典型阶段") || row.includes("典型事件") || row.includes("名人诞辰")) && typicalOptions.switches === 3 && typicalOptions.personalImportControls === 4 && Boolean(typicalOptions.typicalCountry) && Boolean(typicalOptions.typicalPreset) });
  await page.evaluate(() => document.querySelector("[data-lifecount-typical-events-toggle]")?.click());
  const typicalEventsEnabled = await page.evaluate(() => ({
    pressed: document.querySelector("[data-lifecount-typical-events-toggle]")?.getAttribute("aria-pressed"),
    storage: JSON.parse(localStorage.getItem("lifecount-personal-v2") || "{}").typical?.showTypicalEvents
  }));
  await page.evaluate(() => document.querySelector("[data-lifecount-typical-events-toggle]")?.click());
  const typicalEventsDisabled = await page.evaluate(() => ({
    pressed: document.querySelector("[data-lifecount-typical-events-toggle]")?.getAttribute("aria-pressed"),
    storage: JSON.parse(localStorage.getItem("lifecount-personal-v2") || "{}").typical?.showTypicalEvents
  }));
  results.push({ name: "typical event switch persists independently", pass: typicalEventsEnabled.pressed === "true" && typicalEventsEnabled.storage === true && typicalEventsDisabled.pressed === "false" && typicalEventsDisabled.storage === false });
  await page.evaluate(() => document.querySelector("[data-lifecount-typical-stage-toggle]")?.click());
  await page.waitForTimeout(150);
  const stageOnly = await page.evaluate(() => ({
    stages: document.querySelector("[data-lifecount-typical-stage-toggle]")?.getAttribute("aria-pressed"),
    events: document.querySelector("[data-lifecount-typical-events-toggle]")?.getAttribute("aria-pressed"),
    specialPeriods: document.querySelectorAll(".lifecount-special-period-annotation").length
  }));
  await page.evaluate(() => document.querySelector("[data-lifecount-typical-stage-toggle]")?.click());
  await page.waitForTimeout(150);
  await page.evaluate(() => document.querySelector("[data-lifecount-typical-events-toggle]")?.click());
  await page.waitForTimeout(150);
  const eventsOnly = await page.evaluate(() => ({
    stages: document.querySelector("[data-lifecount-typical-stage-toggle]")?.getAttribute("aria-pressed"),
    events: document.querySelector("[data-lifecount-typical-events-toggle]")?.getAttribute("aria-pressed"),
    specialPeriods: document.querySelectorAll(".lifecount-special-period-annotation").length,
    typicalEvents: document.querySelectorAll(".lifecount-event-annotation").length
  }));
  await page.evaluate(() => document.querySelector("[data-lifecount-typical-events-toggle]")?.click());
  results.push({ name: "special periods are managed by typical events", pass: stageOnly.stages === "true" && stageOnly.events === "false" && stageOnly.specialPeriods === 0 && eventsOnly.stages === "false" && eventsOnly.events === "true" && eventsOnly.specialPeriods > 0 && eventsOnly.typicalEvents > 0 });
  await page.evaluate(() => document.querySelector("[data-lifecount-stage-annotations-toggle]")?.click());
  const combinedAnnotationsEnabled = await page.evaluate(() => ({
    combined: document.querySelector("[data-lifecount-stage-annotations-toggle]")?.getAttribute("aria-pressed"),
    stages: document.querySelector("[data-lifecount-typical-stage-toggle]")?.getAttribute("aria-pressed"),
    events: document.querySelector("[data-lifecount-typical-events-toggle]")?.getAttribute("aria-pressed"),
    specialPeriods: document.querySelectorAll(".lifecount-special-period-annotation").length,
    typicalEvents: document.querySelectorAll(".lifecount-event-annotation").length
  }));
  await page.evaluate(() => document.querySelector("[data-lifecount-stage-annotations-toggle]")?.click());
  await page.waitForTimeout(150);
  const combinedAnnotationsDisabled = await page.evaluate(() => ({
    combined: document.querySelector("[data-lifecount-stage-annotations-toggle]")?.getAttribute("aria-pressed"),
    stages: document.querySelector("[data-lifecount-typical-stage-toggle]")?.getAttribute("aria-pressed"),
    events: document.querySelector("[data-lifecount-typical-events-toggle]")?.getAttribute("aria-pressed"),
    specialPeriods: document.querySelectorAll(".lifecount-special-period-annotation").length,
    typicalEvents: document.querySelectorAll(".lifecount-event-annotation").length
  }));
  results.push({ name: "combined annotation toggle hides special periods and typical events", pass: combinedAnnotationsEnabled.combined === "true" && combinedAnnotationsEnabled.stages === "true" && combinedAnnotationsEnabled.events === "true" && combinedAnnotationsEnabled.specialPeriods > 0 && combinedAnnotationsEnabled.typicalEvents > 0 && combinedAnnotationsDisabled.combined === "false" && combinedAnnotationsDisabled.stages === "false" && combinedAnnotationsDisabled.events === "false" && combinedAnnotationsDisabled.specialPeriods === 0 && combinedAnnotationsDisabled.typicalEvents === 0 });
  await page.evaluate(() => document.querySelector("[data-lifecount-typical-events-toggle]")?.click());
  await page.evaluate(() => document.querySelector("[data-lifecount-typical-celebrity-toggle]")?.click());
  await page.waitForTimeout(150);
  await page.click("[data-lifecount-settings-tab=\"me\"]", { label: "Switch to personal view" });
  const personalViewAnnotations = await page.evaluate(() => ({
    typicalEvents: document.querySelectorAll(".lifecount-event-annotation").length,
    celebrityEvents: document.querySelectorAll(".lifecount-celebrity-annotation").length,
    specialPeriods: document.querySelectorAll(".lifecount-special-period-annotation").length
  }));
  await page.click("[data-lifecount-settings-tab=\"typical\"]", { label: "Return to typical view" });
  await page.evaluate(() => document.querySelector("[data-lifecount-typical-events-toggle]")?.click());
  await page.evaluate(() => document.querySelector("[data-lifecount-typical-celebrity-toggle]")?.click());
  results.push({ name: "typical annotations stay out of personal view", pass: personalViewAnnotations.typicalEvents === 0 && personalViewAnnotations.celebrityEvents === 0 && personalViewAnnotations.specialPeriods === 0 });
  await page.evaluate(() => {
    const select = document.querySelector("[data-typical-country]");
    if (!(select instanceof HTMLSelectElement)) throw new Error("typical country select missing");
    select.value = "us";
    select.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await page.waitForTimeout(150);
  const separatedState = await page.evaluate(() => {
    const ledger = JSON.parse(localStorage.getItem("lifecount-personal-v2") || "{}");
    return {
      typicalCountry: ledger.typical?.countryId,
      personalBirthday: ledger.profile?.birthday,
      personalStages: ledger.stages?.length ?? -1
    };
  });
  results.push({ name: "typical selector state stays separate from personal records", pass: separatedState.typicalCountry === "us" && separatedState.personalBirthday === "1995-01-01" && separatedState.personalStages === 0 });
  await page.click("[data-lifecount-settings-tab=\"me\"]", { label: "Return to personal settings" });

  await page.click("[data-personal-import-template]", { label: "Open stage import" });
  const stageImport = await page.evaluate(() => ({
    openPopovers: document.querySelectorAll("[data-sw-popover][data-state='open']").length,
    visible: !document.querySelector('[data-personal-template-dialog="stages"]')?.hasAttribute("hidden"),
    countries: document.querySelectorAll('[data-personal-template-dialog="stages"] [data-personal-import-country] option').length,
    templates: document.querySelectorAll('[data-personal-template-dialog="stages"] [data-personal-import-template-select] option').length
  }));
  results.push({ name: "stage import popover exposes country and template", pass: stageImport.openPopovers === 1 && stageImport.visible && stageImport.countries === 7 && stageImport.templates > 0 });
  await page.click("[data-personal-modal-cancel]", { label: "Close stage import" });

  await page.click("[data-personal-add-stage]", { label: "Open stage form" });
  const stageForm = await page.evaluate(() => ({
    openPopovers: document.querySelectorAll("[data-sw-popover][data-state='open']").length,
    visible: !document.querySelector("[data-personal-stage-dialog]")?.hasAttribute("hidden"),
    fields: document.querySelectorAll("[data-personal-stage-dialog] input").length
  }));
  results.push({ name: "stage add popover exposes name and dates", pass: stageForm.openPopovers === 1 && stageForm.visible && stageForm.fields === 3 });
  await page.click("[data-personal-modal-cancel]", { label: "Close stage form" });

  await page.click("[data-personal-import-events]", { label: "Open event import" });
  const eventImport = await page.evaluate(() => ({
    openPopovers: document.querySelectorAll("[data-sw-popover][data-state='open']").length,
    visible: !document.querySelector('[data-personal-template-dialog="events"]')?.hasAttribute("hidden"),
    title: document.querySelector('[data-personal-template-dialog="events"] [data-personal-template-dialog-title]')?.textContent
  }));
  results.push({ name: "event import popover opens", pass: eventImport.openPopovers === 1 && eventImport.visible && eventImport.title?.includes("事件") });
  await page.click("[data-personal-modal-cancel]", { label: "Close event import" });

  await page.click("[data-personal-add-event]", { label: "Open event form" });
  const eventForm = await page.evaluate(() => ({
    openPopovers: document.querySelectorAll("[data-sw-popover][data-state='open']").length,
    visible: !document.querySelector("[data-personal-event-dialog]")?.hasAttribute("hidden")
  }));
  results.push({ name: "event add popover opens", pass: eventForm.openPopovers === 1 && eventForm.visible });
  await page.fill("[data-personal-event-dialog] [data-personal-event-title]", "Launch project");
  await page.fill("[data-personal-event-dialog] [data-personal-event-date]", "2026-01-15");
  await page.fill("[data-personal-event-dialog] [data-personal-event-note]", "");
  await page.evaluate(() => {
    const select = document.querySelector("[data-personal-event-kind]");
    if (!select) throw new Error("event kind select missing");
    select.value = "goal";
    select.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await page.click("[data-personal-event-confirm]", { label: "Save event" });
  await page.waitForTimeout(150);
  const eventState = await page.evaluate(() => {
    const ledger = JSON.parse(localStorage.getItem("lifecount-personal-v2") || "{}");
    return { events: ledger.events?.length ?? 0, list: document.querySelector("[data-personal-event-list]")?.textContent ?? "" };
  });
  results.push({ name: "personal event persists", pass: eventState.events === 1 && eventState.list.includes("Launch project") });
  const eventControls = await page.evaluate(() => ({
    togglePressed: document.querySelector("[data-personal-events-grid-toggle]")?.getAttribute("aria-pressed"),
    rowToggles: document.querySelectorAll("[data-personal-toggle-rail]").length,
    rowPoints: document.querySelectorAll("[data-personal-event-list] .lifecount-event-point").length
  }));
  await page.click("[data-personal-events-grid-toggle]", { label: "Enable event grid markers" });
  const enabledEvents = await page.evaluate(() => ({
    pressed: document.querySelector("[data-personal-events-grid-toggle]")?.getAttribute("aria-pressed"),
    storage: JSON.parse(localStorage.getItem("lifecount-personal-v2") || "{}").eventsVisibleOnGrid,
    annotations: document.querySelectorAll(".lifecount-personal-event-annotation").length
  }));
  await page.click("[data-personal-events-grid-toggle]", { label: "Disable event grid markers" });
  const disabledEvents = await page.evaluate(() => ({
    pressed: document.querySelector("[data-personal-events-grid-toggle]")?.getAttribute("aria-pressed"),
    storage: JSON.parse(localStorage.getItem("lifecount-personal-v2") || "{}").eventsVisibleOnGrid,
    annotations: document.querySelectorAll(".lifecount-personal-event-annotation").length
  }));
  results.push({ name: "event visibility uses one title switch", pass: eventControls.togglePressed === "false" && eventControls.rowToggles === 0 && eventControls.rowPoints === 0 && enabledEvents.pressed === "true" && enabledEvents.storage === true && enabledEvents.annotations > 0 && disabledEvents.pressed === "false" && disabledEvents.storage === false && disabledEvents.annotations === 0 });

  await page.click("[data-personal-edit-event]", { label: "Open event edit form" });
  await page.waitForSelector("[data-personal-event-dialog]", { state: "visible", timeout: 5000 });
  const eventEditForm = await page.evaluate(() => ({
    title: document.querySelector("[data-personal-event-dialog-title]")?.textContent,
    confirm: document.querySelector("[data-personal-event-confirm]")?.textContent
  }));
  await page.fill("[data-personal-event-title]", "Edited project");
  await page.click("[data-personal-event-confirm]", { label: "Save edited event" });
  await page.waitForTimeout(150);
  await page.click("[data-personal-delete-event]", { label: "Request event deletion" });
  const eventDeletePrompt = await page.evaluate(() => ({
    confirm: document.querySelectorAll("[data-personal-confirm-delete-event]").length,
    cancel: document.querySelectorAll("[data-personal-cancel-delete-event]").length
  }));
  await page.click("[data-personal-confirm-delete-event]", { label: "Confirm event deletion" });
  await page.waitForTimeout(150);
  const eventEditDelete = await page.evaluate(() => ({
    title: document.querySelector("[data-personal-event-empty]")?.textContent?.trim(),
    events: JSON.parse(localStorage.getItem("lifecount-personal-v2") || "{}").events?.length
  }));
  results.push({ name: "event edit and delete use visible controls", pass: eventEditForm.title === "编辑事件" && eventEditForm.confirm === "保存修改" && eventDeletePrompt.confirm === 1 && eventDeletePrompt.cancel === 1 && eventEditDelete.title === "当前人生事件为空" && eventEditDelete.events === 0 });

  await page.evaluate(() => {
    const closeButton = document.querySelector("[data-lifecount-settings-cancel]");
    if (!closeButton) throw new Error("settings close button missing");
    closeButton.replaceWith(closeButton.cloneNode(true));
  });
  await page.click("[data-lifecount-settings-cancel]", { label: "Close replaced settings button" });
  await page.waitForTimeout(150);
  const delegatedClose = await page.evaluate(() => ({
    dialogOpen: document.querySelector("[data-lifecount-settings-dialog]")?.open,
    rootState: document.querySelector("[data-lifecount-settings-surface]")?.getAttribute("data-state")
  }));
  results.push({ name: "settings closes after the close button node is replaced", pass: delegatedClose.dialogOpen === false && delegatedClose.rootState === "closed" });
  await page.click("button[aria-label=\"人生计数设置\"]", { label: "Reopen settings after delegated close" });

  const cleanBreak = await page.evaluate(() => ({
    budgetNodes: document.querySelectorAll('[data-personal-segment="budget"], [data-personal-panel="budget"], [data-budget-microbar], [data-budget-open], [data-budget-perspective-toggle], [data-personal-records-toggle]').length,
    eventFilters: document.querySelectorAll('[data-personal-event-filter]').length,
    iconActions: document.querySelectorAll('[data-lifecount-settings-panel="me"] .lifecount-list-action-button').length,
    typicalNote: document.querySelector('[data-typical-panel-note]') !== null,
    footerButtons: document.querySelectorAll('.lifecount-settings-footer-button img').length,
    backupInBody: document.querySelector('.lifecount-settings-body [data-personal-export], .lifecount-settings-body [data-personal-import]') !== null,
    footerButtonSizes: [...document.querySelectorAll('.lifecount-settings-footer-button')].map((button) => {
      const rect = button.getBoundingClientRect();
      return { width: rect.width, height: rect.height };
    }),
    footerIconSizes: [...document.querySelectorAll('.lifecount-settings-footer-button img')].map((icon) => {
      const rect = icon.getBoundingClientRect();
      return { width: rect.width, height: rect.height };
    })
  }));
  results.push({ name: "settings cleanup and footer layout are applied", pass: cleanBreak.budgetNodes === 0 && cleanBreak.eventFilters === 0 && cleanBreak.iconActions === 4 && cleanBreak.typicalNote === false && cleanBreak.footerButtons === 2 && cleanBreak.backupInBody === false && cleanBreak.footerButtonSizes.every(({ width, height }) => width === 32 && height === 32) && cleanBreak.footerIconSizes.every(({ width, height }) => width === 16 && height === 16) });

  await page.click("[data-personal-import-template]", { label: "Open import before closing settings" });
  await page.click("[data-lifecount-settings-cancel] img", { label: "Close settings with an open popover" });
  await page.waitForTimeout(120);
  const closedAfterPopover = await page.evaluate(() => ({ dialogOpen: document.querySelector("[data-lifecount-settings-dialog]")?.open, openPopovers: document.querySelectorAll("[data-sw-popover][data-state='open']").length }));
  await page.click("button[aria-label=\"人生计数设置\"]", { label: "Reopen settings after popover close" });
  const reopenedAfterPopover = await page.evaluate(() => document.querySelector("[data-lifecount-settings-dialog]")?.open === true);
  results.push({ name: "settings closes and reopens after an open popover", pass: closedAfterPopover.dialogOpen === false && closedAfterPopover.openPopovers === 0 && reopenedAfterPopover });

  await page.goto("http://127.0.0.1:4321/lifecount/?biography=elon-musk");
  await page.waitForLoadState();
  const biographyOverlay = await page.evaluate(() => {
    const saved = JSON.parse(localStorage.getItem("lifecount-personal-v2") || "{}");
    return {
      biography: document.querySelector("[data-lifecount-biography]")?.value,
      savedActiveView: saved.activeView,
      savedBirthday: saved.profile?.birthday
    };
  });
  results.push({ name: "biography URL stays an ephemeral overlay", pass: biographyOverlay.biography === "elon-musk" && biographyOverlay.savedActiveView === "me" && biographyOverlay.savedBirthday === "1995-01-01" });
  await page.click("button[aria-label=\"人生计数设置\"]", { label: "Open biography settings" });
  await page.fill("[data-lifecount-biography-display-age]", "90");
  await page.press("[data-lifecount-biography-display-age]", "Tab");
  await page.waitForTimeout(150);
  const biographyAge = await page.evaluate(() => JSON.parse(localStorage.getItem("lifecount-personal-v2") || "{}").profile?.displayAge);
  results.push({ name: "biography age changes use canonical state", pass: biographyAge === 90 });
  const biographyHeader = await page.evaluate(() => document.querySelector(".lifecount-settings-header")?.getBoundingClientRect().height ?? 0);
  results.push({ name: "biography settings header keeps the shared height", pass: biographyHeader === 43 });

  await page.screenshot({ path: `${outputDirectory}/current.png` });
  await fs.writeFile(`${outputDirectory}/results.json`, JSON.stringify({ results }, null, 2));
  if (results.some((result) => !result.pass)) process.exitCode = 1;
} finally {
  await page.evaluate((value) => {
    if (value === null) localStorage.removeItem("lifecount-personal-v2");
    else localStorage.setItem("lifecount-personal-v2", value);
  }, previousLedger ?? null);
  await page.evaluate((value) => {
    if (value === null) localStorage.removeItem("lifecount-settings-v1");
    else localStorage.setItem("lifecount-settings-v1", value);
  }, previousLegacy ?? null);
  await task.finish({ keep: [] });
}
