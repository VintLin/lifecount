const task = await taskSpace("LifeCount visual runtime E2E");
const page = task.page("p1");
const baseUrl = "http://127.0.0.1:4321/lifecount/";
const ledgerKey = "lifecount-personal-v2";
const legacyKey = "lifecount-settings-v1";
const modes = ["hourglass", "candle", "daylight", "homebuilding", "tree", "bamboo"];
const results = [];
let previousLedger;
let previousLegacy;

try {
  await page.goto(baseUrl, { timeout: 30000 });
  await page.waitForLoadState();
  previousLedger = await page.evaluate((key) => localStorage.getItem(key), ledgerKey);
  previousLegacy = await page.evaluate((key) => localStorage.getItem(key), legacyKey);
  await page.evaluate(({ ledger, legacy }) => {
    localStorage.removeItem(ledger);
    localStorage.removeItem(legacy);
  }, { ledger: ledgerKey, legacy: legacyKey });
  await page.reload();
  await page.waitForLoadState();
  await page.evaluate((key) => {
    const value = JSON.parse(localStorage.getItem(key));
    value.profile = { birthday: "1995-01-01", displayAge: 85 };
    value.visualMode = "grid";
    value.activeView = "me";
    localStorage.setItem(key, JSON.stringify(value));
  }, ledgerKey);
  await page.reload();
  await page.waitForLoadState();

  for (const mode of modes) {
    await page.click("[data-lifecount-visual-trigger]", { label: `Open ${mode} mode menu` });
    await page.click(`[data-visual-mode="${mode}"]`, { label: `Select ${mode} mode` });
    await page.waitForTimeout(350);
    const observed = await page.evaluate((key) => {
      const stage = document.querySelector("[data-lifecount-visual-stage]");
      const map = document.querySelector("[data-lifecount-map-wrap]");
      const saved = JSON.parse(localStorage.getItem(key) || "{}");
      return {
        mode: stage?.dataset.visualMode,
        stageHidden: stage?.hasAttribute("hidden"),
        mapHidden: map?.hasAttribute("hidden"),
        canvasCount: stage?.querySelectorAll("canvas:not([data-lifecount-hourglass-canvas])").length ?? 0,
        savedMode: saved.visualMode,
        immersive: document.querySelector("[data-lifecount]")?.hasAttribute("data-immersive")
      };
    }, ledgerKey);
    results.push({
      name: `${mode} activates one visual state`,
      pass: observed.mode === mode && observed.stageHidden === false && observed.mapHidden === true && observed.savedMode === mode && observed.immersive === true,
      observed
    });
  }

  await page.click("[data-lifecount-visual-trigger]", { label: "Open grid mode menu" });
  await page.click("[data-visual-mode=\"grid\"]", { label: "Return to grid mode" });
  await page.waitForTimeout(200);
  const grid = await page.evaluate((key) => {
    const stage = document.querySelector("[data-lifecount-visual-stage]");
    const map = document.querySelector("[data-lifecount-map-wrap]");
    const saved = JSON.parse(localStorage.getItem(key) || "{}");
    return {
      stageHidden: stage?.hasAttribute("hidden"),
      mapHidden: map?.hasAttribute("hidden"),
      canvases: stage?.querySelectorAll("canvas:not([data-lifecount-hourglass-canvas])").length ?? 0,
      savedMode: saved.visualMode
    };
  }, ledgerKey);
  results.push({ name: "grid destroys the active visual renderer", pass: grid.stageHidden === true && grid.mapHidden === false && grid.canvases === 0 && grid.savedMode === "grid", observed: grid });

  await page.click("[data-lifecount-visual-trigger]", { label: "Reopen hourglass mode menu" });
  await page.click("[data-visual-mode=\"hourglass\"]", { label: "Recreate hourglass mode" });
  await page.waitForTimeout(200);
  await page.click("[data-lifecount-visual-fullscreen]", { label: "Enter visual fullscreen" });
  await page.waitForTimeout(200);
  const fullscreen = await page.evaluate(() => {
    const stage = document.querySelector("[data-lifecount-visual-stage]");
    return document.fullscreenElement === stage || stage?.classList.contains("is-fullscreen");
  });
  await page.click("[data-lifecount-visual-fullscreen]", { label: "Exit visual fullscreen" });
  const exitedFullscreen = await page.evaluate(() => {
    const stage = document.querySelector("[data-lifecount-visual-stage]");
    return document.fullscreenElement !== stage && !stage?.classList.contains("is-fullscreen");
  });
  results.push({ name: "visual fullscreen enters and exits cleanly", pass: fullscreen && exitedFullscreen, observed: { fullscreen, exitedFullscreen } });

  console.log(JSON.stringify({ count: results.length, failed: results.filter((result) => !result.pass), results }, null, 2));
  if (results.some((result) => !result.pass)) process.exitCode = 1;
} finally {
  await page.evaluate(({ ledger, legacy, previousLedger, previousLegacy }) => {
    if (previousLedger === null) localStorage.removeItem(ledger);
    else localStorage.setItem(ledger, previousLedger);
    if (previousLegacy === null) localStorage.removeItem(legacy);
    else localStorage.setItem(legacy, previousLegacy);
  }, { ledger: ledgerKey, legacy: legacyKey, previousLedger, previousLegacy });
  await task.finish({ keep: [] });
}
