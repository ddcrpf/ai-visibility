import { randomUUID } from "node:crypto"
import { readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { Pool } from "pg"

import { poolConfigFor } from "../db/pool"
import { seedExampleIfEmpty } from "./seed"
import type { EvidenceType, ModerationStatus, StoredAnswer } from "./types"

const schemaSql = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "schema.sql"), "utf8")

const TABLES: Record<EvidenceType, string> = {
  example: "commons_example_answers",
  volunteer: "commons_volunteer_answers",
  api: "commons_api_answers",
}

export type CommonsStore = {
  list(evidenceType: EvidenceType): Promise<StoredAnswer[]>
  get(id: string): Promise<StoredAnswer | null>
  insert(row: StoredAnswer): Promise<void>
  deleteById(id: string): Promise<boolean>
  findByDeleteHash(hash: string): Promise<StoredAnswer | null>
  updateModeration(id: string, status: ModerationStatus, reason: string | null): Promise<void>
  saveJudgeLabels(id: string, labels: unknown, version: string): Promise<void>
  close(): Promise<void>
}

function tableOf(type: EvidenceType): string {
  return TABLES[type]
}

function fromRow(row: Record<string, unknown>): StoredAnswer {
  return {
    id: String(row.id),
    schemaVersion: String(row.schema_version),
    questionId: String(row.question_id),
    questionVersion: Number(row.question_version),
    questionText: String(row.question_text),
    questionKind: row.question_kind as StoredAnswer["questionKind"],
    answerText: String(row.answer_text),
    assistant: row.assistant as StoredAnswer["assistant"],
    cityId: String(row.city_id),
    cityName: String(row.city_name),
    countryCode: String(row.country_code),
    countryName: String(row.country_name),
    answeredOn: String(row.answered_on).slice(0, 10),
    evidenceType: row.evidence_type as EvidenceType,
    labels: (row.labels as StoredAnswer["labels"]) ?? null,
    labelsVersion: row.labels_version ? String(row.labels_version) : null,
    labelledBy: row.labelled_by ? String(row.labelled_by) : null,
    judgeLabels: row.judge_labels ?? null,
    judgeLabelsVersion: row.judge_labels_version ? String(row.judge_labels_version) : null,
    moderationStatus: row.moderation_status as ModerationStatus,
    moderationReason: row.moderation_reason ? String(row.moderation_reason) : null,
    deleteCodeHash: row.delete_code_hash ? String(row.delete_code_hash) : null,
    unknownBrandsPending: row.unknown_brands_pending === true,
    signedIn: row.signed_in === "yes" || row.signed_in === "no" || row.signed_in === "not_sure" ? row.signed_in : null,
    consentNoticeVersion: row.consent_notice_version ? String(row.consent_notice_version) : null,
    modelName: row.model_name ? String(row.model_name) : null,
    headlineRule: row.headline_rule ? String(row.headline_rule) : "top-pick-v1",
  }
}

export function memoryStore(seed: StoredAnswer[] = []): CommonsStore & { rows: StoredAnswer[] } {
  const rows = [...seed]
  return {
    rows,
    async list(evidenceType) { return rows.filter((row) => row.evidenceType === evidenceType) },
    async get(id) { return rows.find((row) => row.id === id) ?? null },
    async insert(row) { rows.push(row) },
    async deleteById(id) {
      const index = rows.findIndex((row) => row.id === id)
      if (index < 0) return false
      rows.splice(index, 1)
      return true
    },
    async findByDeleteHash(hash) { return rows.find((row) => row.deleteCodeHash === hash) ?? null },
    async updateModeration(id, status, reason) {
      const row = rows.find((item) => item.id === id)
      if (!row) return
      row.moderationStatus = status
      row.moderationReason = reason
      if (status === "accepted") row.unknownBrandsPending = false
    },
    async saveJudgeLabels(id, labels, version) {
      const row = rows.find((item) => item.id === id)
      if (!row) return
      row.judgeLabels = labels
      row.judgeLabelsVersion = version
    },
    async close() { /* memory */ },
  }
}

export async function postgresStore(connectionString: string): Promise<CommonsStore> {
  const pool = new Pool(poolConfigFor(connectionString))
  await pool.query(schemaSql)
  const store: CommonsStore = {
    async list(evidenceType) {
      const { rows } = await pool.query(`select * from ${tableOf(evidenceType)}`)
      return rows.map((row) => fromRow(row as Record<string, unknown>))
    },
    async get(id) {
      for (const type of ["example", "volunteer", "api"] as const) {
        const { rows } = await pool.query(`select * from ${tableOf(type)} where id = $1`, [id])
        if (rows[0]) return fromRow(rows[0] as Record<string, unknown>)
      }
      return null
    },
    async insert(row) {
      await pool.query(
        `insert into ${tableOf(row.evidenceType)} (
          id, schema_version, question_id, question_version, question_text, question_kind, answer_text,
          assistant, city_id, city_name, country_code, country_name, answered_on, evidence_type, labels,
          labels_version, labelled_by, judge_labels, judge_labels_version, moderation_status, moderation_reason,
          delete_code_hash, unknown_brands_pending, signed_in, consent_notice_version, model_name, headline_rule
        ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15::jsonb,$16,$17,$18::jsonb,$19,$20,$21,$22,$23,$24,$25,$26,$27)`,
        [
          row.id, row.schemaVersion, row.questionId, row.questionVersion, row.questionText, row.questionKind, row.answerText,
          row.assistant, row.cityId, row.cityName, row.countryCode, row.countryName, row.answeredOn, row.evidenceType,
          row.labels ? JSON.stringify(row.labels) : null, row.labelsVersion, row.labelledBy,
          row.judgeLabels ? JSON.stringify(row.judgeLabels) : null, row.judgeLabelsVersion,
          row.moderationStatus, row.moderationReason, row.deleteCodeHash, row.unknownBrandsPending,
          row.signedIn, row.consentNoticeVersion, row.modelName, row.headlineRule,
        ],
      )
    },
    async deleteById(id) {
      for (const type of ["example", "volunteer", "api"] as const) {
        const result = await pool.query(`delete from ${tableOf(type)} where id = $1`, [id])
        if ((result.rowCount ?? 0) > 0) return true
      }
      return false
    },
    async findByDeleteHash(hash) {
      for (const type of ["example", "volunteer", "api"] as const) {
        const { rows } = await pool.query(`select * from ${tableOf(type)} where delete_code_hash = $1`, [hash])
        if (rows[0]) return fromRow(rows[0] as Record<string, unknown>)
      }
      return null
    },
    async updateModeration(id, status, reason) {
      const row = await store.get(id)
      if (!row) return
      await pool.query(
        `update ${tableOf(row.evidenceType)} set moderation_status = $2, moderation_reason = $3, unknown_brands_pending = case when $2 = 'accepted' then false else unknown_brands_pending end where id = $1`,
        [id, status, reason],
      )
    },
    async saveJudgeLabels(id, labels, version) {
      const row = await store.get(id)
      if (!row) return
      await pool.query(
        `update ${tableOf(row.evidenceType)} set judge_labels = $2::jsonb, judge_labels_version = $3 where id = $1`,
        [id, JSON.stringify(labels), version],
      )
    },
    async close() { await pool.end() },
  }
  return store
}

export function newAnswerId(): string {
  return randomUUID()
}

let singleton: CommonsStore | undefined

export async function getStore(): Promise<CommonsStore> {
  if (singleton) return singleton
  const url = process.env.DATABASE_URL
  if (!url) throw new Error("DATABASE_URL is not set")
  singleton = await postgresStore(url)
  await seedExampleIfEmpty(singleton)
  return singleton
}

export function setStoreForTests(store: CommonsStore | undefined): void {
  singleton = store
}
