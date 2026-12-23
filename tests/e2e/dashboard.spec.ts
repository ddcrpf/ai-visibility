import { expect, test } from "@playwright/test"

for (const viewport of [
  { name: "desktop", width: 1440, height: 900 },
  { name: "compact", width: 1024, height: 768 },
  { name: "mobile", width: 390, height: 844 },
]) {
  test(`${viewport.name} dashboard remains usable`, async ({ page }) => {
    await page.setViewportSize(viewport)
    await page.goto("/overview")

    await expect(page.getByRole("heading", { name: "AI visibility overview" })).toBeVisible()
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    )
    expect(overflow).toBe(false)
  })
}

test("Example study remains within the mobile viewport", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto("/overview/example")

  await expect(page.getByRole("heading", { name: "AI visibility overview" })).toBeVisible()
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
  )
  expect(overflow).toBe(false)
})

test("Example study keeps filter changes inside the comparison route", async ({ page }) => {
  await page.goto("/overview/example")
  await page.getByRole("combobox", { name: "Market" }).click()
  await page.getByRole("option", { name: "India" }).click()
  await page.getByRole("button", { name: "Apply filters" }).click()

  await expect(page).toHaveURL(/\/overview\/example\?.*market=india/)
})

test("filters persist in the URL and reset", async ({ page }) => {
  await page.goto("/overview")
  await page.getByRole("combobox", { name: "Market" }).click()
  await page.getByRole("option", { name: "India" }).click()
  await page.getByRole("button", { name: "Apply filters" }).click()
  await expect(page).toHaveURL(/market=india/)
  await page.getByRole("button", { name: "Reset filters" }).click()
  await expect(page).not.toHaveURL(/market=india/)
})

test("evidence returns focus and never exposes hidden methodology", async ({ page }) => {
  await page.goto("/overview")
  const trigger = page.getByRole("button", { name: /Enterprise measurement trust/i })
  await trigger.click()
  await expect(page.getByRole("dialog", { name: "Enterprise measurement trust" })).toBeVisible()
  await expect(page.getByText(/raw answer|exact prompt|internal weight/i)).toHaveCount(0)
  await page.keyboard.press("Escape")
  await expect(trigger).toBeFocused()
})

test("mobile navigation closes after route selection", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto("/overview")
  await page.getByRole("button", { name: "Open navigation" }).click()
  await page.getByRole("link", { name: "Sources" }).click()
  await expect(page).toHaveURL("/sources")
  await expect(page.getByRole("dialog", { name: "Product navigation" })).toBeHidden()
})

test("citation tabs support keyboard navigation", async ({ page }) => {
  await page.goto("/sources")
  await page.getByRole("tab", { name: "Top sources" }).focus()
  await page.keyboard.press("ArrowRight")
  await expect(page.getByRole("tab", { name: "New this run" })).toBeFocused()
})

test("starter product tracking explains the upgrade boundary", async ({ page }) => {
  await page.goto("/products")
  await expect(page.getByText("Product tracking requires Pro")).toBeVisible()
  await expect(page.getByText("Your brand report remains available.")).toBeVisible()
})

test("outcomes offers explicit connection actions", async ({ page }) => {
  await page.goto("/outcomes")
  await expect(page.getByRole("button", { name: "Connect GA4" })).toBeVisible()
  await expect(page.getByRole("button", { name: "Connect Search Console" })).toBeVisible()
})

test("supporting analysis routes explain the next useful insight", async ({ page }) => {
  await page.goto("/sources")
  await expect(page.getByRole("heading", { name: "Source rankings" })).toBeVisible()
  await expect(page.getByRole("heading", { name: "Competitor source overlap" })).toBeVisible()

  await page.goto("/diagnosis")
  await expect(page.getByRole("heading", { name: "Primary weakness" })).toBeVisible()

  await page.goto("/outcomes")
  await expect(page.getByRole("heading", { name: "No verified AI referral data yet" })).toBeVisible()

  await page.goto("/settings")
  await expect(page.getByRole("tab", { name: "Tracked scope" })).toBeVisible()
})

test("settings preview is honest when no one is signed in", async ({ page }) => {
  await page.goto("/settings")
  await expect(page.getByRole("status")).toContainText("signed-out preview")
  await page.getByRole("tab", { name: "Report" }).click()
  await expect(page.getByRole("link", { name: "Sign in to start a report" })).toBeVisible()
  await expect(page.getByRole("button", { name: "Save report configuration" })).toHaveCount(0)
})
