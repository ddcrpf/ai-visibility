import type { ConnectorFailureCode } from "./contracts"

export class ConnectorFailure extends Error {
  constructor(readonly code: ConnectorFailureCode, message?: string) {
    super(message ?? code)
    this.name = "ConnectorFailure"
  }
}
