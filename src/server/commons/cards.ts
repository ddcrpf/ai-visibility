import { mkdirSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import sharp from "sharp"

import { compareAnswer } from "./compare"
import { escapeHtml } from "./privacy"
import { OTHER_NAMES, type PublicAnswer } from "./types"

export type CardSize = "landscape" | "portrait"

const SIZES: Record<CardSize, { width: number; height: number }> = {
  landscape: { width: 1200, height: 630 },
  portrait: { width: 1080, height: 1350 },
}

function ensureFonts(): void {
  const dir = join(process.cwd(), "data/commons/fonts")
  const conf = join("/tmp", "answerledger-fonts.conf")
  mkdirSync("/tmp", { recursive: true })
  writeFileSync(conf, `<?xml version="1.0"?><!DOCTYPE fontconfig SYSTEM "fonts.dtd"><fontconfig><dir>${dir}</dir></fontconfig>`)
  process.env.FONTCONFIG_FILE = conf
}

function wrap(text: string, width: number, maxLines: number): string[] {
  const words = text.split(/\s+/)
  const lines: string[] = []
  let current = ""
  for (const word of words) {
    const next = current ? `${current} ${word}` : word
    if (next.length > width) {
      if (current) lines.push(current)
      current = word
      if (lines.length === maxLines - 1) break
    } else current = next
  }
  if (current && lines.length < maxLines) lines.push(current)
  if (lines.join(" ").length < text.length && lines.length === maxLines) {
    lines[maxLines - 1] = `${lines[maxLines - 1]!.slice(0, Math.max(0, width - 1))}…`
  }
  return lines
}

function assistantName(assistant: PublicAnswer["assistant"]): string {
  return assistant === "chatgpt" ? "ChatGPT" : assistant === "claude" ? "Claude" : "Gemini"
}

function pickLine(row: PublicAnswer): string {
  const pick = row.labels?.brands.find((brand) => brand.topPick && brand.recommended === "yes")
  if (!pick) return `${assistantName(row.assistant)} gave no clear top pick`
  if (!pick.known) return `${assistantName(row.assistant)} told me another name`
  return `${assistantName(row.assistant)} told me ${pick.name}`
}

function bigNumber(comparison: ReturnType<typeof compareAnswer>): string {
  if (!comparison.yourPublicPick) return "None"
  if (comparison.yourPublicPick === OTHER_NAMES) return "Held"
  if (comparison.group.band === "hidden") return "Early"
  if (comparison.group.band === "counts") return `${comparison.sameTopPickCount}/${comparison.group.answerCount}`
  if (!comparison.group.answerCount) return "—"
  return `${Math.round((comparison.sameTopPickCount / comparison.group.answerCount) * 100)}%`
}

function barValue(comparison: ReturnType<typeof compareAnswer>, count: number): string {
  if (comparison.group.band === "percent" && comparison.group.answerCount > 0) {
    return `${Math.round((count / comparison.group.answerCount) * 100)}%`
  }
  return String(count)
}

function bars(comparison: ReturnType<typeof compareAnswer>, x: number, y: number, width: number, rowH: number, portrait: boolean): string {
  if (comparison.group.band === "hidden" || comparison.group.topPicks.length === 0) {
    return `<text x="${x}" y="${y + 28}" fill="#f6efe2" font-size="${portrait ? 28 : 22}" font-family="Noto Sans">Early answers. No split yet.</text>`
  }
  const max = Math.max(...comparison.group.topPicks.map((pick) => pick.count), 1)
  const labelW = portrait ? 220 : 180
  const barMax = width - labelW - 90
  return comparison.group.topPicks.slice(0, 3).map((pick, index) => {
    const barW = Math.max(10, Math.round((pick.count / max) * barMax))
    const top = y + index * rowH
    const label = pick.name.length > 16 ? `${pick.name.slice(0, 15)}…` : pick.name
    return `<text x="${x}" y="${top + 28}" fill="#f6efe2" font-size="${portrait ? 26 : 22}" font-family="Noto Sans">${escapeHtml(label)}</text>
      <rect x="${x + labelW}" y="${top + 8}" width="${barMax}" height="${portrait ? 28 : 22}" rx="14" fill="#2a211c"/>
      <rect x="${x + labelW}" y="${top + 8}" width="${barW}" height="${portrait ? 28 : 22}" rx="14" fill="${pick.name === OTHER_NAMES ? "#8d7d68" : "#e24b2a"}"/>
      <text x="${x + labelW + barMax + 16}" y="${top + 28}" fill="#f6efe2" font-size="${portrait ? 24 : 20}" font-family="Noto Sans">${barValue(comparison, pick.count)}</text>`
  }).join("")
}

export function cardSvg(row: PublicAnswer, allRows: readonly PublicAnswer[], size: CardSize): string {
  const comparison = compareAnswer(row, allRows)
  const { width, height } = SIZES[size]
  const portrait = size === "portrait"
  const questionLines = wrap(row.questionText, portrait ? 28 : 54, portrait ? 3 : 2)
  const headlineLines = wrap(comparison.headline, portrait ? 46 : 78, portrait ? 3 : 2)
  const questionTop = portrait ? 148 : 112
  const questionStep = portrait ? 44 : 30
  const question = questionLines.map((line, index) =>
    `<text x="64" y="${questionTop + index * questionStep}" fill="#f6efe2" font-size="${portrait ? 38 : 26}" font-family="Noto Serif">${escapeHtml(line)}</text>`,
  ).join("")
  const pickY = questionTop + questionLines.length * questionStep + (portrait ? 36 : 16)
  const numberY = pickY + (portrait ? 168 : 78)
  const headlineY = numberY + (portrait ? 58 : 32)
  const headline = headlineLines.map((line, index) =>
    `<text x="64" y="${headlineY + index * (portrait ? 34 : 24)}" fill="#f6efe2" font-size="${portrait ? 28 : 20}" font-family="Noto Sans">${escapeHtml(line)}</text>`,
  ).join("")
  const barsY = headlineY + headlineLines.length * (portrait ? 34 : 24) + (portrait ? 28 : 12)
  const rowH = portrait ? 64 : 32
  const shownBars = comparison.group.band === "hidden" || comparison.group.topPicks.length === 0 ? 1 : Math.min(3, comparison.group.topPicks.length)
  const barsEnd = barsY + shownBars * rowH
  const ctaY = barsEnd + (portrait ? 64 : 46)
  const metaY = ctaY + (portrait ? 48 : 28)
  const unverifiedY = metaY + (portrait ? 36 : 22)
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <rect width="${width}" height="${height}" fill="#1a120e"/>
  <rect x="0" y="0" width="18" height="${height}" fill="#e24b2a"/>
  <text x="64" y="72" fill="#e24b2a" font-size="22" font-family="Noto Sans" letter-spacing="4">ANSWERLEDGER</text>
  ${row.evidenceType === "example" ? `<text x="${width - 64}" y="72" text-anchor="end" fill="#e24b2a" font-size="22" font-family="Noto Sans">EXAMPLE DATA</text>` : ""}
  ${question}
  <text x="64" y="${pickY}" fill="#f6efe2" font-size="${portrait ? 46 : 34}" font-family="Noto Serif">${escapeHtml(pickLine(row))}</text>
  <text x="64" y="${numberY}" fill="#e24b2a" font-size="${portrait ? 156 : 80}" font-family="Noto Serif">${escapeHtml(bigNumber(comparison))}</text>
  ${headline}
  ${bars(comparison, 64, barsY, portrait ? 952 : 1072, rowH, portrait)}
  <text x="64" y="${ctaY}" fill="#f6efe2" font-size="${portrait ? 42 : 32}" font-family="Noto Serif">What did yours say?</text>
  <text x="64" y="${metaY}" fill="#cbbba3" font-size="${portrait ? 22 : 18}" font-family="Noto Sans">${escapeHtml(row.cityName)} · ${comparison.group.answerCount} others · ChatGPT, Claude and Gemini</text>
  <text x="64" y="${unverifiedY}" fill="#cbbba3" font-size="${portrait ? 20 : 16}" font-family="Noto Sans">AI-generated answers shared by volunteers, unverified. Not affiliated with OpenAI, Anthropic or Google.</text>
</svg>`
}

export async function cardPng(row: PublicAnswer, allRows: readonly PublicAnswer[], size: CardSize): Promise<Buffer> {
  ensureFonts()
  return sharp(Buffer.from(cardSvg(row, allRows, size))).png().toBuffer()
}

export function parseCardSize(value: string | null): CardSize | null {
  if (value === "landscape" || value === "portrait") return value
  return null
}
