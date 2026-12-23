import AxeBuilder from "@axe-core/playwright"
import { expect, test } from "@playwright/test"

for (const route of ["/overview", "/overview/example", "/products", "/sources", "/diagnosis", "/outcomes", "/settings"]) {
  test(`${route} has no serious accessibility violations`, async ({ page }) => {
    await page.goto(route)
    const results = await new AxeBuilder({ page }).analyze()
    const serious = results.violations.filter((violation) =>
      ["critical", "serious"].includes(violation.impact ?? ""),
    )

    expect(serious).toEqual([])
  })
}
