import { describe, expect, it } from "vitest"

import { normalizeCitation } from "../../src/server/measurement/analysis/citations"

describe("normalizeCitation", () => {
  it("strips www, lowercases the host and returns the domain", () => {
    expect(normalizeCitation("https://WWW.Example.COM/Path")).toEqual({
      url: "https://example.com/Path",
      domain: "example.com",
    })
  })

  it("removes utm params but keeps other query params", () => {
    expect(
      normalizeCitation("https://example.com/a?utm_source=x&id=7&utm_medium=y"),
    ).toEqual({ url: "https://example.com/a?id=7", domain: "example.com" })
  })

  it("drops the query entirely when only utm params exist", () => {
    expect(normalizeCitation("https://example.com/a?utm_source=x")?.url).toBe(
      "https://example.com/a",
    )
  })

  it("removes the fragment", () => {
    expect(normalizeCitation("http://example.com/a#section")?.url).toBe(
      "http://example.com/a",
    )
  })

  it("rejects non-http schemes", () => {
    expect(normalizeCitation("javascript:alert(1)")).toBeNull()
    expect(normalizeCitation("ftp://example.com/file")).toBeNull()
  })

  it("rejects credentials and invalid input", () => {
    expect(normalizeCitation("https://user:pass@example.com/")).toBeNull()
    expect(normalizeCitation("https://user@example.com/")).toBeNull()
    expect(normalizeCitation("not a url")).toBeNull()
    expect(normalizeCitation("")).toBeNull()
  })

  it("normalizes an encoded query identically with and without utm params", () => {
    const plain = normalizeCitation("https://x.com/?q=a%20b")
    const tracked = normalizeCitation("https://x.com/?q=a%20b&utm_source=1")
    expect(tracked).toEqual(plain)
    expect(tracked?.url).toBe("https://x.com/?q=a%20b")
  })

  it("leaves no dangling question mark for a utm-only query", () => {
    expect(normalizeCitation("https://x.com/p?utm_source=1&UTM_medium=2")?.url).toBe(
      "https://x.com/p",
    )
  })

  it("keeps www when no other label would remain", () => {
    expect(normalizeCitation("https://www.com/")?.domain).toBe("www.com")
  })

  it("lowercases an uppercase host", () => {
    expect(normalizeCitation("HTTPS://EXAMPLE.ORG/A")?.domain).toBe("example.org")
  })

  it("normalizes an internationalized host to punycode", () => {
    expect(normalizeCitation("https://bücher.de/x")?.domain).toBe("xn--bcher-kva.de")
  })
})
