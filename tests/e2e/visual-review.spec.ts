import { test } from "@playwright/test"

test("captures the bounded overview review set", async ({ page }, testInfo) => {
  for (const viewport of [
    { name: "desktop", width: 1440, height: 900 },
    { name: "compact", width: 1024, height: 768 },
    { name: "mobile", width: 390, height: 844 },
  ]) {
    await page.setViewportSize(viewport)
    await page.goto("/overview")
    await page.screenshot({
      fullPage: true,
      path: testInfo.outputPath(`${viewport.name}.png`),
    })
  }
})

test("captures the Velora overview study", async ({ page }, testInfo) => {
  for (const viewport of [
    { name: "velora-desktop", width: 1440, height: 900 },
    { name: "velora-mobile", width: 390, height: 844 },
  ]) {
    await page.setViewportSize(viewport)
    await page.emulateMedia({ reducedMotion: "reduce" })
    await page.goto("/overview/velora")
    const documentHeight = await page.evaluate(() => document.documentElement.scrollHeight)
    for (let y = 0; y < documentHeight; y += viewport.height * 0.75) {
      await page.evaluate((scrollTop) => window.scrollTo(0, scrollTop), y)
      await page.waitForTimeout(50)
    }
    await page.evaluate(() => window.scrollTo(0, 0))
    await page.waitForTimeout(100)
    await page.screenshot({
      fullPage: true,
      path: testInfo.outputPath(`${viewport.name}.png`),
    })
  }
})
