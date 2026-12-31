import { mkdirSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import sharp from "sharp"

import { compareAnswer, EVERYTHING_ELSE, NO_RECOMMENDATION, NO_TOP_PICK, publicOutcomeOf, recommendedNoneOf } from "./compare"
import { formatSharePercent } from "./thresholds"
import { OTHER_NAMES, type PublicAnswer } from "./types"

export type CardSize = "landscape" | "portrait"

export type StackBlock = {
  name: string
  count: number
  share: number
  height: number
  mine: boolean
  y: number
}

const SIZES: Record<CardSize, { width: number; height: number }> = {
  landscape: { width: 1200, height: 630 },
  portrait: { width: 1080, height: 1350 },
}

const INK = "#17130f"
const BG = "#f5ecdd"
const HOT = "#f0451d"
const TONES = ["#17130f", "#4a4038", "#7b6d60", "#a4978a"]
const MUTED = "#5c5046"
const CREAM = "#fff8ec"
const SPECIAL = new Set([OTHER_NAMES, NO_TOP_PICK, NO_RECOMMENDATION, EVERYTHING_ELSE])

function ensureFonts(): void {
  const dir = join(process.cwd(), "data/commons/fonts")
  const conf = join("/tmp", "answerledger-fonts.conf")
  mkdirSync("/tmp", { recursive: true })
  writeFileSync(conf, `<?xml version="1.0"?><!DOCTYPE fontconfig SYSTEM "fonts.dtd"><fontconfig><dir>${dir}</dir></fontconfig>`)
  process.env.FONTCONFIG_FILE = conf
}

function assistantName(assistant: PublicAnswer["assistant"]): string {
  return assistant === "chatgpt" ? "ChatGPT" : assistant === "claude" ? "Claude" : "Gemini"
}

function escapeXml(text: string): string {
  return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;")
}

function wrap(text: string, width: number, maxLines: number): string[] {
  const words = text.split(/\s+/).flatMap((word) => {
    if (word.length <= width) return [word]
    const parts: string[] = []
    for (let i = 0; i < word.length; i += width) parts.push(word.slice(i, i + width))
    return parts
  })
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
  if (lines.join(" ").length < text.replace(/\s+/g, " ").trim().length && lines.length === maxLines) {
    lines[maxLines - 1] = `${lines[maxLines - 1]!.slice(0, Math.max(0, width - 1))}…`
  }
  return lines
}

function knownPick(row: PublicAnswer): string | null {
  const pick = row.labels?.brands.find((brand) => brand.topPick && brand.recommended === "yes")
  return pick?.known ? pick.name : null
}

function awaitingReview(row: PublicAnswer): boolean {
  const pick = row.labels?.brands.find((brand) => brand.topPick && brand.recommended === "yes")
  return Boolean(pick && !pick.known)
}

function pickLine(row: PublicAnswer): string {
  const assistant = assistantName(row.assistant)
  if (recommendedNoneOf(row)) return `${assistant} didn't recommend any brand`
  if (awaitingReview(row)) return `${assistant} picked a name we haven't reviewed yet`
  const pick = knownPick(row)
  if (!pick) return `${assistant} wouldn't pick one`
  return `${assistant} told me ${pick}`
}

function mineOutcome(row: PublicAnswer): string | null {
  if (awaitingReview(row)) return null
  return publicOutcomeOf(row)
}

function visibleGroups(row: PublicAnswer, allRows: readonly PublicAnswer[]): { name: string; count: number }[] {
  const comparison = compareAnswer(row, allRows)
  const picks = [...comparison.group.topPicks]
  const brands = picks.filter((pick) => !SPECIAL.has(pick.name)).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
  const specials = picks.filter((pick) => SPECIAL.has(pick.name) && pick.name !== EVERYTHING_ELSE)
  const mine = mineOutcome(row)
  const mineBrand = mine && !SPECIAL.has(mine) ? brands.find((pick) => pick.name === mine) : undefined
  const leaders = brands.filter((pick) => pick.name !== mineBrand?.name).slice(0, 3)
  const keptBrands = mineBrand && !leaders.some((pick) => pick.name === mineBrand.name) ? [...leaders, mineBrand] : leaders
  const rest = brands.filter((pick) => !keptBrands.some((item) => item.name === pick.name))
  const grouped = rest.reduce((sum, pick) => sum + pick.count, 0)
  const result = [...keptBrands, ...(grouped > 0 ? [{ name: EVERYTHING_ELSE, count: grouped }] : []), ...specials]
  return result.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
}

function stackBox(size: CardSize, zeroStrip: boolean, crowded = false, outsideLabel = false): { x: number; y: number; w: number; h: number } {
  if (size === "landscape") return { x: 640, y: 0, w: 560, h: zeroStrip ? 532 : outsideLabel ? 574 : 630 }
  if (crowded) return { x: 0, y: 690, w: 1080, h: zeroStrip ? 340 : 400 }
  return { x: 0, y: 690, w: 1080, h: zeroStrip ? 360 : outsideLabel ? 390 : 430 }
}

export function stackBlocks(row: PublicAnswer, allRows: readonly PublicAnswer[], size: CardSize): StackBlock[] {
  const comparison = compareAnswer(row, allRows)
  if (comparison.group.band === "hidden" || comparison.group.answerCount <= 0) return []
  const zeroStrip = Boolean(!awaitingReview(row) && comparison.sameTopPickCount === 0)
  const groups = visibleGroups(row, allRows)
  const preview = stackBox(size, zeroStrip)
  const thinCount = groups.filter((group) => (group.count / comparison.group.answerCount) * preview.h < (size === "landscape" ? 34 : 40)).length
  const crowded = thinCount > 1
  const box = stackBox(size, zeroStrip, crowded, thinCount === 1)
  const mine = mineOutcome(row)
  let y = box.y
  return groups.map((group) => {
    const share = group.count / comparison.group.answerCount
    const height = share * box.h
    const block = {
      name: group.name,
      count: group.count,
      share,
      height,
      mine: Boolean(mine && group.name === mine),
      y,
    }
    y += height
    return block
  })
}

function blockValue(band: string, count: number, total: number): string {
  if (band === "percent") return formatSharePercent(count, total, "card")
  return String(count)
}

function fitSize(value: string, maxWidth: number, maxSize: number, minSize: number): number {
  let size = maxSize
  while (size > minSize && value.length * size * 0.62 > maxWidth) size -= 2
  return size
}

function bigNumber(row: PublicAnswer, allRows: readonly PublicAnswer[]): string | null {
  const comparison = compareAnswer(row, allRows)
  if (awaitingReview(row) || comparison.group.band === "hidden") return null
  if (comparison.group.band === "counts") return `${comparison.sameTopPickCount} of ${comparison.group.answerCount}`
  if (!comparison.group.answerCount) return "0%"
  return formatSharePercent(comparison.sameTopPickCount, comparison.group.answerCount, "card")
}

function caption(row: PublicAnswer, allRows: readonly PublicAnswer[]): string {
  const comparison = compareAnswer(row, allRows)
  if (comparison.group.band === "hidden") return "Too few answers to compare yet"
  if (awaitingReview(row)) return comparison.headline
  if (recommendedNoneOf(row)) {
    return comparison.group.band === "counts"
      ? "others got no recommendation either"
      : `of ${comparison.group.answerCount} others got no recommendation either`
  }
  if (!knownPick(row)) {
    return comparison.group.band === "counts"
      ? "others got no clear top pick either"
      : `of ${comparison.group.answerCount} others got no clear top pick either`
  }
  if (comparison.group.band === "counts") return "others got the same top pick"
  return `of ${comparison.group.answerCount} others got the same top pick`
}

export function cardAltText(row: PublicAnswer, allRows: readonly PublicAnswer[]): string {
  return compareAnswer(row, allRows).headline
}

function text(x: number, y: number, value: string, size: number, fill: string, opts: { f?: string; w?: number; a?: string; ls?: number } = {}): string {
  return `<text x="${x}" y="${y}" font-size="${size}" fill="${fill}" font-family="${opts.f ?? "Noto Sans, Noto Sans Devanagari"}" font-weight="${opts.w ?? 400}"${opts.a ? ` text-anchor="${opts.a}"` : ""}${opts.ls ? ` letter-spacing="${opts.ls}"` : ""}>${escapeXml(value)}</text>`
}

function drawStack(row: PublicAnswer, allRows: readonly PublicAnswer[], size: CardSize): string {
  const comparison = compareAnswer(row, allRows)
  const blocks = stackBlocks(row, allRows, size)
  if (blocks.length === 0) return ""
  const land = size === "landscape"
  const zeroStrip = Boolean(!awaitingReview(row) && comparison.sameTopPickCount === 0)
  const minLabel = land ? 22 : 28
  const box = {
    x: land ? 640 : 0,
    y: blocks[0]!.y,
    w: land ? 560 : 1080,
    h: blocks.reduce((sum, block) => sum + block.height, 0),
  }
  const thin = blocks.filter((block) => block.height < minLabel + 10)
  const crowded = thin.length > 1
  let tone = 0
  const drawn = blocks.map((block) => {
    const fill = block.mine ? HOT : TONES[tone++ % TONES.length]!
    const labelFill = block.mine ? INK : CREAM
    const margin = 6
    const fs = Math.min(land ? 40 : 48, Math.max(minLabel, block.height * 0.42))
    const fits = block.height >= fs + margin * 2
    const name = block.name
    const value = blockValue(comparison.group.band, block.count, comparison.group.answerCount)
    const mineLabel = block.mine ? (SPECIAL.has(block.name) ? "my result" : "my pick") : ""
    const rect = `<rect data-name="${escapeXml(block.name)}" data-count="${block.count}" data-share="${block.share}" data-mine="${block.mine}" x="${box.x}" y="${block.y}" width="${box.w}" height="${block.height}" fill="${fill}"/>`
    if (fits) {
      const label = mineLabel ? `${name} · ${mineLabel}` : name
      const labelSize = fitSize(label, box.w - (land ? 140 : 180), fs, minLabel)
      const fittedY = block.y + block.height / 2 + labelSize * 0.35
      return `${rect}${text(box.x + (land ? 28 : 48), fittedY, label, labelSize, labelFill, { w: 700 })}${text(box.x + box.w - (land ? 28 : 48), fittedY, value, labelSize, labelFill, { w: 700, a: "end" })}`
    }
    if (crowded) return rect
    const outsideY = land ? 612 : Math.min(block.y + block.height + minLabel + 8, 1168)
    const outside = `${name} ${value}${mineLabel ? ` · ${mineLabel}` : ""}`
    return `${rect}${text(land ? 668 : 24, outsideY, outside, minLabel, INK, { w: 700 })}`
  }).join("")
  const legend = crowded
    ? text(64, land ? 478 : 1144, thin.map((block) => `${block.name} ${blockValue(comparison.group.band, block.count, comparison.group.answerCount)}${block.mine ? (SPECIAL.has(block.name) ? " · my result" : " · my pick") : ""}`).join(" · "), land ? 14 : 20, INK, { w: 700 })
    : ""
  const strip = zeroStrip
    ? (() => {
      const y = land ? 558 : 1086
      const x = land ? 640 : 0
      const w = land ? 560 : 1080
      const outcome = mineOutcome(row) ?? knownPick(row) ?? "No result"
      const mark = SPECIAL.has(outcome) ? "my result" : "my pick"
      const stripLabel = `${outcome} · ${mark}`
      const stripSize = fitSize(stripLabel, w - 80, land ? 22 : 28, 16)
      const zeroValue = comparison.group.band === "percent" ? "0%" : "0"
      return `<rect data-zero-strip="true" x="${x + 8}" y="${y}" width="${w - 16}" height="${land ? 52 : 56}" fill="none" stroke="${HOT}" stroke-width="4"/>${text(x + 28, y + (land ? 34 : 38), stripLabel, stripSize, INK, { w: 700 })}${text(x + w - 28, y + (land ? 34 : 38), zeroValue, land ? 22 : 28, INK, { w: 700, a: "end" })}`
    })()
    : ""
  return `${drawn}${legend}${strip}`
}

export function cardSvg(row: PublicAnswer, allRows: readonly PublicAnswer[], size: CardSize): string {
  const { width, height } = SIZES[size]
  const land = size === "landscape"
  const textWidth = land ? 22 : 24
  const questionLines = wrap(row.questionText, textWidth, 3)
  const pickLines = wrap(pickLine(row), land ? 28 : 32, 3)
  const number = bigNumber(row, allRows)
  const cap = caption(row, allRows)
  const qSize = land ? (questionLines.length > 2 ? 26 : 32) : (questionLines.length > 2 ? 40 : 52)
  const qTop = land ? 112 : 168
  const qStep = land ? 32 : 56
  const pickTop = qTop + questionLines.length * qStep + (land ? 22 : 28)
  const pickSize = Math.min(land ? 34 : 48, fitSize(pickLines[0] ?? "", land ? 540 : 952, land ? 34 : 48, land ? 22 : 28))
  const numberMax = land ? 540 : 952
  const pickBottom = pickTop + (pickLines.length - 1) * (pickSize + 6) + Math.round(pickSize * 0.28)
  let numberSize = number ? fitSize(number, numberMax, land ? 168 : 300, land ? 72 : 120) : (land ? 28 : 36)
  const numberFloor = land ? 400 : 560
  const captionGap = land ? 42 : 56
  const stackLimit = land ? 500 : 678
  while (number && (numberFloor - numberSize * 0.78 < pickBottom + 14 || numberFloor + captionGap > stackLimit) && numberSize > (land ? 72 : 120)) {
    numberSize -= 4
  }
  const numberTop = number
    ? Math.max(numberFloor, Math.ceil(pickBottom + 14 + numberSize * 0.78))
    : numberFloor
  const question = questionLines.map((line, index) => text(64, qTop + index * qStep, line, qSize, INK, { f: "Noto Serif, Noto Sans Devanagari", w: 600 })).join("")
  const picks = pickLines.map((line, index) => text(64, pickTop + index * (pickSize + 6), line, pickSize, INK, { f: "Noto Serif, Noto Sans Devanagari", w: 700 })).join("")
  const large = number
    ? text(64, numberTop, number, numberSize, HOT, { w: 700, ls: -4 })
    : wrap(cap, land ? 34 : 42, 4).map((line, index) => text(64, pickTop + pickLines.length * (pickSize + 6) + 36 + index * 38, line, land ? 24 : 32, HOT, { w: 700 })).join("")
  const captionY = number ? numberTop + (land ? 42 : 56) : (land ? 456 : 646)
  const ctaY = land ? 530 : 1218
  const metaY = land ? 566 : 1266
  const d1Y = land ? 590 : 1304
  const d2Y = land ? 610 : 1328
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <rect width="${width}" height="${height}" fill="${BG}"/>
  ${drawStack(row, allRows, size)}
  ${text(64, land ? 64 : 84, "ANSWERLEDGER", land ? 20 : 26, INK, { w: 700, ls: land ? 3 : 4 })}
  ${row.evidenceType === "example" ? text(land ? 576 : width - 64, land ? 64 : 84, "EXAMPLE DATA", land ? 18 : 24, HOT, { w: 700, a: "end" }) : ""}
  ${question}
  ${picks}
  ${large}
  ${number ? text(64, captionY, cap, land ? 24 : 36, INK, { w: 700 }) : ""}
  ${text(64, ctaY, "What did yours say?", land ? 38 : 60, INK, { f: "Noto Serif, Noto Sans Devanagari", w: 700 })}
  ${text(64, metaY, `Shared from ${row.cityName} · ChatGPT, Claude and Gemini`, land ? 17 : 26, MUTED)}
  ${text(64, d1Y, "AI-generated answers shared by volunteers, unverified.", land ? 15 : 20, MUTED)}
  ${text(64, d2Y, "Not affiliated with OpenAI, Anthropic or Google.", land ? 15 : 20, MUTED)}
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
