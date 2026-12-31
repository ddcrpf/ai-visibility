import { expect, test } from "@playwright/test"

test("contribute flow works on desktop and phone", async ({ page }) => {
  for (const viewport of [
    { width: 1280, height: 800 },
    { width: 390, height: 844 },
  ]) {
    await page.setViewportSize(viewport)
    await page.goto("/questions/example-oily-sunscreen")
    await expect(page.getByText("Example data").first()).toBeVisible()
    await page.getByRole("button", { name: "I have the answer" }).click()
    await page.getByRole("button", { name: "Use the sample answer" }).click()
    await page.getByRole("button", { name: "Continue" }).click()
    await page.getByLabel("Search a city").fill("Mumbai")
    await page.getByRole("button", { name: "Mumbai, Maharashtra, India", exact: true }).click()
    await page.getByRole("button", { name: "ChatGPT" }).click()
    await page.getByRole("button", { name: "Continue" }).click()
    await expect(page.getByText("Which names did it recommend?")).toBeVisible()
    await expect(page.getByRole("checkbox", { name: "Harbor" })).not.toBeChecked()
    await expect(page.getByLabel("Top pick: Harbor")).not.toBeChecked()
    await expect(page.getByRole("button", { name: "Review what will be shared" })).toBeDisabled()
    await page.getByRole("button", { name: "No clear top pick" }).click()
    await expect(page.getByRole("button", { name: "Review what will be shared" })).toBeDisabled()
    await page.getByRole("checkbox", { name: "Harbor" }).check()
    await page.getByLabel("Top pick: Harbor").check()
    await page.getByRole("button", { name: "Review what will be shared" }).click()
    await expect(page.getByRole("heading", { name: "Review before sharing" })).toBeVisible()
    await page.getByLabel("I have read this notice and agree to share this answer.").check()
    await page.getByLabel("I confirm I am 18 or older.").check()
    await page.getByRole("button", { name: "Share this answer" }).click()
    await expect(page.getByRole("heading", { name: /How many other people got the same top pick|Held for review/ })).toBeVisible()
    await expect(page.getByRole("heading", { name: "Which sunscreen should I buy for oily skin?" })).toBeVisible()
    const skip = page.getByRole("button", { name: "Skip" })
    if (await skip.isVisible().catch(() => false)) await skip.click()
    await expect(page.getByRole("heading", { name: /others got the same top pick|others picked|Held for review|others so far|no clear top pick|didn't recommend/i })).toBeVisible()
    await expect(page.getByRole("heading", { name: "Which sunscreen should I buy for oily skin?" })).toBeVisible()
    await expect(page.locator("img.commons-card-image")).toBeVisible()
    await expect(page.getByText("Delete code, shown only once")).toBeVisible()
  }
})

test("map city can be selected by keyboard", async ({ page }) => {
  await page.goto("/map")
  await expect(page.getByText("Example data").first()).toBeVisible()
  await expect(page.getByRole("heading", { name: "Which sunscreen should I buy for oily skin?" })).toBeVisible()
  await expect(page.getByRole("link", { name: "Add your own" })).toBeVisible()
  await expect(page.getByRole("button", { name: /^London/ }).first()).toBeVisible()
  await expect(page.getByRole("button", { name: /^Paris/ }).first()).toBeVisible()
  const mumbai = page.getByRole("button", { name: /^Mumbai/ }).first()
  await mumbai.focus()
  await page.keyboard.press("Enter")
  await expect(page.getByRole("heading", { name: /Mumbai/ })).toBeVisible()
})

test("forged card parameters cannot change the stored claim", async ({ request }) => {
  const submit = await request.post("/api/commons/submit", {
    data: {
      questionId: "example-oily-sunscreen",
      answerText: "For oily skin I would start with Harbor Gel. Lumen Fluid is thinner. Northstar can feel heavy.",
      assistant: "chatgpt",
      cityId: "1275339",
      recommended: ["Harbor", "Lumen"],
      topPick: "Harbor",
      consentAccepted: true,
      ageConfirmed: true,
      consentNoticeVersion: "commons-notice-v2",
    },
  })
  expect(submit.ok()).toBeTruthy()
  const body = await submit.json() as { id: string }
  const honest = await request.get(`/api/commons/answers/${body.id}/card?size=landscape`)
  const forged = await request.get(`/api/commons/answers/${body.id}/card?size=landscape&percent=99&brand=FakeBrand&count=1`)
  expect(honest.ok()).toBeTruthy()
  expect(forged.ok()).toBeTruthy()
  expect(Buffer.from(await honest.body()).equals(Buffer.from(await forged.body()))).toBe(true)
})
