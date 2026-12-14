import { render, screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"

import { StartReportForm } from "@/components/onboarding/start-report-form"

const cities = [
  { id: "delhi", name: "Delhi" }, { id: "mumbai", name: "Mumbai" }, { id: "bengaluru", name: "Bengaluru" },
  { id: "hyderabad", name: "Hyderabad" }, { id: "chennai", name: "Chennai" }, { id: "kolkata", name: "Kolkata" }, { id: "pune", name: "Pune" },
]

function renderForm() {
  return render(
    <StartReportForm
      action={vi.fn()} submissionId="sub-1" market="IN" cities={cities} defaultCityIds={["delhi", "mumbai", "bengaluru"]}
      targets={[{ key: "openai-web-search", enabled: true }, { key: "anthropic-web-search", enabled: true }]}
      maxTasks={180} maxQuestions={20} message={null}
    />,
  )
}

function submitted(container: HTMLElement): Array<{ text: string; kind: string; intent: string; language: string }> {
  return JSON.parse((container.querySelector('input[name="questions"]') as HTMLInputElement).value)
}

async function fillBrand(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText("Brand"), "Acme Pharmacy")
  await user.type(screen.getByLabelText(/^Competitors/), "PharmEasy, Netmeds")
}

describe("start report question review", () => {
  it("groups the generated questions by intent with a default selection inside the task limit", async () => {
    const user = userEvent.setup()
    const { container } = renderForm()
    await fillBrand(user)

    for (const name of ["Discovery", "Use case and problem", "Comparison", "Trust and price", "Local and fast delivery"]) {
      expect(screen.getByRole("region", { name })).toBeVisible()
    }
    const comparison = screen.getByRole("region", { name: "Comparison" })
    expect(within(comparison).getByText(/do not count toward organic visibility/)).toBeVisible()
    expect(within(comparison).getAllByText("Names your brand").length).toBeGreaterThan(0)
    const questions = submitted(container)
    expect(questions).toHaveLength(11)
    expect(questions.filter((question) => question.kind === "discovery").every((q) => !q.text.includes("Acme Pharmacy"))).toBe(true)
    expect(screen.getByRole("status")).toHaveTextContent("11 questions x 2 assistants x 3 cities = 66 answers (limit 180)")
    expect(screen.getByRole("button", { name: "Start report" })).toBeEnabled()
  })

  it("lets the customer deselect, edit and add questions", async () => {
    const user = userEvent.setup()
    const { container } = renderForm()
    await fillBrand(user)

    await user.click(screen.getByLabelText("Include: Which app is best for ordering medicines online?"))
    const edit = screen.getByLabelText("Edit: What is the best online pharmacy in {city}?")
    await user.clear(edit)
    await user.type(edit, "Which online pharmacy is most trusted in {{city}?")
    const local = screen.getByRole("region", { name: "Local and fast delivery" })
    await user.type(within(local).getByLabelText("New local and fast delivery question"), "Who delivers insulin at night in {{city}?")
    await user.click(within(local).getByRole("button", { name: "Add" }))

    const texts = submitted(container).map((question) => question.text)
    expect(texts).not.toContain("Which app is best for ordering medicines online?")
    expect(texts).toContain("Which online pharmacy is most trusted in {city}?")
    expect(submitted(container).find((question) => question.text === "Who delivers insulin at night in {city}?"))
      .toMatchObject({ intent: "local", kind: "discovery", language: "en" })
    expect(within(local).getByText(/3 of \d+ selected/)).toBeVisible()
  })

  it("adds Hinglish wordings tagged hi-Latn when asked", async () => {
    const user = userEvent.setup()
    const { container } = renderForm()
    await fillBrand(user)
    await user.click(screen.getByLabelText(/Also ask in Hinglish/))

    expect(screen.getAllByText("Hinglish").length).toBeGreaterThan(0)
    const hinglish = submitted(container).filter((question) => question.language === "hi-Latn")
    expect(hinglish.map((question) => question.text)).toContain("{city} mein sabse fast medicine delivery kaun karta hai?")
  })

  it("explains and blocks a report over the task limit", async () => {
    const user = userEvent.setup()
    renderForm()
    await fillBrand(user)
    for (const city of ["Hyderabad", "Chennai", "Kolkata", "Pune"]) await user.click(screen.getByLabelText(city))
    for (const label of screen.getAllByLabelText(/^Include:/)) if (!(label as HTMLInputElement).checked) await user.click(label)

    expect(screen.getByRole("alert")).toHaveTextContent(/at most 20 questions|limit is 180/)
    expect(screen.getByRole("button", { name: "Start report" })).toBeDisabled()
  })

  it("blocks a report with no organic question", async () => {
    const user = userEvent.setup()
    renderForm()
    await fillBrand(user)
    for (const label of screen.getAllByLabelText(/^Include:/)) {
      const question = (label as HTMLInputElement)
      if (question.checked && !label.getAttribute("aria-label")?.includes("Acme Pharmacy")) await user.click(label)
    }

    expect(screen.getByRole("alert")).toHaveTextContent("does not name your brand")
    expect(screen.getByRole("button", { name: "Start report" })).toBeDisabled()
  })
})
