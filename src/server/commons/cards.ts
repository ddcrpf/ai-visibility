import sharp from "sharp"

import { compareAnswer } from "./compare"
import { escapeHtml } from "./privacy"
import type { StoredAnswer } from "./types"

export type CardSize = "landscape" | "portrait"

const SIZES: Record<CardSize, { width: number; height: number }> = {
  landscape: { width: 1200, height: 630 },
  portrait: { width: 1080, height: 1350 },
}

function wrap(text: string, width: number): string[] {
  const words = text.split(/\s+/)
  const lines: string[] = []
  let current = ""
  for (const word of words) {
    const next = current ? `${current} ${word}` : word
    if (next.length > width) {
      if (current) lines.push(current)
      current = word
    } else current = next
  }
  if (current) lines.push(current)
  return lines
}

export function cardSvg(row: StoredAnswer, allRows: readonly StoredAnswer[], size: CardSize): string {
  const comparison = compareAnswer(row, allRows)
  const { width, height } = SIZES[size]
  const example = row.evidenceType === "example"
  const held = row.moderationStatus !== "accepted"
  const title = held ? "Held for review" : comparison.sentence
  const lines = wrap(title, size === "landscape" ? 38 : 24)
  const lineHeight = size === "landscape" ? 56 : 72
  const startY = size === "landscape" ? 220 : 280
  const text = lines.map((line, index) =>
    `<text x="72" y="${startY + index * lineHeight}" fill="#f6efe2" font-size="${size === "landscape" ? 42 : 54}" font-family="Noto Serif, Liberation Serif, serif">${escapeHtml(line)}</text>`,
  ).join("")
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <rect width="${width}" height="${height}" fill="#14110e"/>
  <rect x="28" y="28" width="${width - 56}" height="${height - 56}" fill="none" stroke="#e24b2a" stroke-width="3"/>
  <text x="72" y="96" fill="#e24b2a" font-size="22" font-family="Inter, Liberation Sans, sans-serif" letter-spacing="3">ANSWERLEDGER</text>
  <text x="72" y="140" fill="#cbbba3" font-size="22" font-family="Inter, Liberation Sans, sans-serif">${escapeHtml(row.cityName)} · ${escapeHtml(row.countryName)}</text>
  ${text}
  <text x="72" y="${height - 108}" fill="#cbbba3" font-size="20" font-family="Inter, Liberation Sans, sans-serif">${escapeHtml(comparison.fallbackNote)}</text>
  <text x="72" y="${height - 72}" fill="#cbbba3" font-size="18" font-family="Inter, Liberation Sans, sans-serif">${example ? "Example data" : "Volunteer answers"} · ${comparison.group.answerCount} answers</text>
  <text x="72" y="${height - 44}" fill="#cbbba3" font-size="16" font-family="Inter, Liberation Sans, sans-serif">AI-generated answers shared by volunteers, unverified. Not affiliated with OpenAI, Anthropic or Google.</text>
</svg>`
}

export async function cardPng(row: StoredAnswer, allRows: readonly StoredAnswer[], size: CardSize): Promise<Buffer> {
  const svg = cardSvg(row, allRows, size)
  return sharp(Buffer.from(svg)).png().toBuffer()
}

export function parseCardSize(value: string | null): CardSize | null {
  if (value === "landscape" || value === "portrait") return value
  return null
}
