import { render, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import { CheckoutPanel, currentPlanFromSubscription } from "@/components/billing/checkout-panel"
import { WorkspaceSettingsView } from "@/components/settings/workspace-settings"
import type { SubscriptionRow } from "@/server/billing/subscriptions"
import type { WorkspaceSettings } from "@/server/settings/workspace-settings"

const study: NonNullable<WorkspaceSettings["study"]> = {
  brandName: "Acme Skincare",
  brandAliases: ["Acme"],
  competitors: ["Minimalist", "Foxtale"],
  market: "India",
  language: "English",
  cities: ["Delhi", "Mumbai"],
  surfaces: [{ key: "fake-web", label: "Test target (fake answers, development only)" }],
  questionCount: 11,
  intents: ["Discovery", "Comparison"],
}

const subscription: SubscriptionRow = {
  id: "11111111-1111-4111-8111-111111111111",
  organizationId: "org",
  planId: "growth",
  status: "active",
  provider: "development-simulator",
  paddleSubscriptionId: null,
  paddleTransactionId: null,
  amountPaise: 200_000,
  currentPeriodEnd: "2027-01-02T00:00:00.000Z",
  lastEventAt: null,
  cancelScheduledAt: null,
}

const settings: WorkspaceSettings = {
  workspaceName: "Launch Test Co",
  memberCount: 1,
  subscription,
  study,
}

const noop = () => undefined

describe("workspace settings", () => {
  it("shows the signed-in workspace name, study scope and real plan, not placeholder copy", () => {
    render(<WorkspaceSettingsView defaultTab="workspace" settings={settings} preview={false} tracking={{ hasReport: true, schedule: null }} trackingAction={noop} />)

    expect(screen.getByText("Launch Test Co")).toBeVisible()
    expect(screen.getByText("Growth")).toBeVisible()
    expect(screen.queryByText("Sample Brand")).toBeNull()
    expect(screen.queryByText("Competitor A, Competitor B, Competitor C")).toBeNull()
    expect(screen.queryByRole("button", { name: "Edit workspace details" })).toBeNull()
    expect(screen.queryByRole("button", { name: "Invite member" })).toBeNull()
    expect(screen.queryByRole("button", { name: "Save report configuration" })).toBeNull()
  })

  it("lists the latest report's brand, market and surfaces on the scope and report tabs", () => {
    render(<WorkspaceSettingsView defaultTab="tracked-scope" settings={settings} preview={false} tracking={{ hasReport: true, schedule: null }} trackingAction={noop} />)

    expect(screen.getByText("The latest report for Acme Skincare.")).toBeVisible()
    expect(screen.getAllByText("Acme Skincare").length).toBeGreaterThan(0)
    expect(screen.getAllByText("India").length).toBeGreaterThan(0)
    expect(screen.getAllByText("English").length).toBeGreaterThan(0)
    expect(screen.getAllByText("Delhi, Mumbai").length).toBeGreaterThan(0)
    expect(screen.getByText("11 questions")).toBeVisible()
    expect(screen.getByText("Test target (fake answers, development only)")).toBeVisible()
  })

  it("offers an honest empty state when the workspace has no report or plan yet", () => {
    render(<WorkspaceSettingsView defaultTab="report" settings={{ workspaceName: "New Co", memberCount: 1, subscription: null, study: null }} preview={false} tracking={{ hasReport: false, schedule: null }} trackingAction={noop} />)

    expect(screen.getByText(/Nothing to show until a report has been started/)).toBeVisible()
    expect(screen.getByRole("link", { name: "Start a report" })).toHaveAttribute("href", "/onboarding")
    expect(screen.queryByText("Competitor A, Competitor B, Competitor C")).toBeNull()
  })

  it("labels the signed-out preview honestly and points the visitor to sign in", () => {
    render(<WorkspaceSettingsView defaultTab="report" settings={null} preview tracking={{ hasReport: false, schedule: null }} trackingAction={noop} />)

    expect(screen.getByRole("status")).toHaveTextContent("signed-out preview")
    expect(screen.getByText("Sign in and start a report to see what you measure.")).toBeVisible()
    expect(screen.getByRole("link", { name: "Sign in to start a report" })).toHaveAttribute("href", "/sign-in?next=/onboarding")
    expect(screen.queryByText("Sample Brand")).toBeNull()
    expect(screen.queryByRole("button", { name: "Save report configuration" })).toBeNull()
  })

  it("sends a subscribed workspace to view its plan, not to open another checkout", () => {
    render(<WorkspaceSettingsView defaultTab="billing" settings={settings} preview={false} tracking={{ hasReport: true, schedule: null }} trackingAction={noop} />)

    expect(screen.getByRole("link", { name: "View plan" })).toHaveAttribute("href", "/billing")
    expect(screen.getByText(/Active until/)).toBeVisible()
  })
})

describe("checkout panel current plan", () => {
  const paddle = { kind: "paddle" as const, environment: "sandbox" as const, clientToken: "test_abc", prices: { starter: "pri_starter1", growth: "pri_growth1" } }

  it("hides the payment form when a plan is already active and names that plan", () => {
    const current = currentPlanFromSubscription(subscription, { dateLabel: () => "2/1/2027" })
    render(<CheckoutPanel selected="starter" mode={paddle} signedIn action={noop} current={current} />)

    expect(screen.getByRole("heading", { name: "Your plan" })).toBeVisible()
    expect(screen.getByText("Growth is active until 2/1/2027.")).toBeVisible()
    expect(screen.queryByRole("button", { name: "Continue to payment" })).toBeNull()
    expect(screen.queryByRole("link", { name: "Continue to payment" })).toBeNull()
  })

  it("lets the customer finish a pending checkout instead of starting a second one", () => {
    const current = currentPlanFromSubscription({ ...subscription, status: "pending" }, { dateLabel: () => "2/1/2027" })
    render(<CheckoutPanel selected="growth" mode={paddle} signedIn action={noop} current={current} notice="This workspace already has a plan. A second checkout was not started." />)

    expect(screen.getByRole("link", { name: "Continue to payment" })).toHaveAttribute("href", `/billing/pay?subscription=${subscription.id}`)
    expect(screen.getByRole("status")).toHaveTextContent("second checkout was not started")
    expect(screen.queryByRole("button", { name: "Continue to payment" })).toBeNull()
  })
})
