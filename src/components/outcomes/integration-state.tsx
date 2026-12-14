"use client"

import * as React from "react"
import { AlertCircle, CheckCircle2, Link2 } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"

type ConnectionStatus = "connected" | "not-connected" | "error"

export function IntegrationState({ ga4, searchConsole }: { ga4: ConnectionStatus; searchConsole: ConnectionStatus }) {
  const [requestedConnection, setRequestedConnection] = React.useState<string | null>(null)

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        Connected data can verify referral and search movement. It does not prove causality.
      </p>
      <div className="grid gap-3 md:grid-cols-2">
        <IntegrationCard description="Measure visits attributed to AI assistants." name="GA4" onConnect={setRequestedConnection} status={ga4} />
        <IntegrationCard description="Track branded search and landing-page movement." name="Search Console" onConnect={setRequestedConnection} status={searchConsole} />
      </div>
      {requestedConnection && (
        <p className="text-sm text-primary" role="status">
          {requestedConnection} connection setup is ready for the authentication handoff.
        </p>
      )}
    </div>
  )
}

function IntegrationCard({ name, description, status, onConnect }: { name: string; description: string; status: ConnectionStatus; onConnect: (name: string) => void }) {
  const connected = status === "connected"
  return (
    <Card size="sm">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          {status === "error" ? <AlertCircle className="size-4 text-destructive" /> : connected ? <CheckCircle2 className="size-4 text-emerald-600" /> : <Link2 className="size-4 text-muted-foreground" />}
          {name}
        </CardTitle>
        <CardDescription>{description}</CardDescription>
        <CardAction><Badge variant={connected ? "default" : status === "error" ? "destructive" : "secondary"}>{statusLabel(status)}</Badge></CardAction>
      </CardHeader>
      <CardContent>
        {connected ? <Button size="sm" variant="outline">Manage connection</Button> : <Button onClick={() => onConnect(name)} size="sm">Connect {name}</Button>}
      </CardContent>
    </Card>
  )
}

function statusLabel(status: ConnectionStatus) {
  if (status === "not-connected") return "Not connected"
  if (status === "error") return "Needs attention"
  return "Connected"
}
