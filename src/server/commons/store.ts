import { randomUUID } from "node:crypto"
import { readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { Pool } from "pg"

import { poolConfigFor } from "../db/pool"
import { loadApprovedBrands, rememberApprovedBrand } from "./approved-brands"
import { hashAnswer } from "./answer-hash"
import { seedExampleIfEmpty } from "./seed"
import { assertLocalDatabaseUrl } from "./local-db"
import type { EvidenceType, ModerationStatus, PublicAnswer, StoredAnswer, SubmitterLabels } from "./types"

const schemaSql = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "schema.sql"), "utf8")

const TABLES: Record<EvidenceType, string> = {
  example: "commons_example_answers",
  volunteer: "commons_volunteer_answers",
  api: "commons_api_answers",
}

export type CityAnswerCount = {
  cityId: string
  cityName: string
  countryCode: string
  countryName: string
  answerCount: number
}

export type CommonsStore = {
  list(evidenceType: EvidenceType): Promise<StoredAnswer[]>
  listPublic(evidenceType: EvidenceType): Promise<PublicAnswer[]>
  countAcceptedByCity(evidenceType: EvidenceType, questionId: string): Promise<CityAnswerCount[]>
  listAcceptedForMap(evidenceType: EvidenceType, questionId: string): Promise<PublicAnswer[]>
  get(id: string): Promise<StoredAnswer | null>
  getPublic(id: string): Promise<PublicAnswer | null>
  insert(row: StoredAnswer): Promise<void>
  deleteById(id: string): Promise<boolean>
  findByDeleteHash(hash: string): Promise<StoredAnswer | null>
  updateModeration(id: string, status: ModerationStatus, reason: string | null): Promise<void>
  saveJudgeLabels(id: string, labels: unknown, version: string): Promise<void>
  saveLabels(id: string, labels: SubmitterLabels, unknownBrandsPending: boolean): Promise<void>
  saveApprovedBrand?(questionId: string, name: string): Promise<void>
  deleteApprovedBrand?(questionId: string, name: string): Promise<void>
  hasDuplicateAnswer(evidenceType: EvidenceType, answerHash: string): Promise<boolean>
  countDaySubmissions(evidenceType: EvidenceType, questionId: string, cityId: string, day: string): Promise<number>
  close(): Promise<void>
}

const PUBLIC_COLUMNS = `id, schema_version, question_id, question_version, question_text, question_kind,
  assistant, city_id, city_name, country_code, country_name, answered_on, evidence_type, labels,
  labels_version, labelled_by, judge_labels_version, moderation_status, moderation_reason,
  unknown_brands_pending, signed_in, consent_notice_version, model_name, headline_rule, review_flag`

function toPublic(row: StoredAnswer): PublicAnswer {
  const { answerText, deleteCodeHash, judgeLabels, ...rest } = row
  void answerText
  void deleteCodeHash
  void judgeLabels
  return rest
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
    reviewFlag: row.review_flag ? String(row.review_flag) : null,
    answerHash: row.answer_hash ? String(row.answer_hash) : null,
  }
}

function isSeedId(id: string): boolean {
  return id.startsWith("example-sunscreen-") || id.startsWith("example-cafe-")
}

export function memoryStore(seed: StoredAnswer[] = []): CommonsStore & { rows: StoredAnswer[] } {
  const rows = [...seed]
  return {
    rows,
    async list(evidenceType) { return rows.filter((row) => row.evidenceType === evidenceType) },
    async listPublic(evidenceType) { return rows.filter((row) => row.evidenceType === evidenceType).map(toPublic) },
    async countAcceptedByCity(evidenceType, questionId) {
      const counts = new Map<string, CityAnswerCount>()
      for (const row of rows) {
        if (row.evidenceType !== evidenceType || row.questionId !== questionId || row.moderationStatus !== "accepted") continue
        const current = counts.get(row.cityId)
        if (current) current.answerCount += 1
        else counts.set(row.cityId, {
          cityId: row.cityId,
          cityName: row.cityName,
          countryCode: row.countryCode,
          countryName: row.countryName,
          answerCount: 1,
        })
      }
      return [...counts.values()]
    },
    async listAcceptedForMap(evidenceType, questionId) {
      return rows
        .filter((row) => row.evidenceType === evidenceType && row.questionId === questionId && row.moderationStatus === "accepted")
        .map(toPublic)
    },
    async get(id) { return rows.find((row) => row.id === id) ?? null },
    async getPublic(id) {
      const row = rows.find((item) => item.id === id)
      return row ? toPublic(row) : null
    },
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
    async saveLabels(id, labels, unknownBrandsPending) {
      const row = rows.find((item) => item.id === id)
      if (!row) return
      row.labels = labels
      row.unknownBrandsPending = unknownBrandsPending
    },
    async saveApprovedBrand(questionId, name) { rememberApprovedBrand(questionId, name) },
    async deleteApprovedBrand() { /* memory map is updated by review */ },
    async hasDuplicateAnswer(evidenceType, answerHash) {
      return rows.some((row) => row.evidenceType === evidenceType && !isSeedId(row.id) && (row.answerHash ?? hashAnswer(row.answerText)) === answerHash)
    },
    async countDaySubmissions(evidenceType, questionId, cityId, day) {
      return rows.filter((row) => row.evidenceType === evidenceType && !isSeedId(row.id) && row.questionId === questionId && row.cityId === cityId && row.answeredOn === day).length
    },
    async close() { /* memory */ },
  }
}

export async function postgresStore(connectionString: string): Promise<CommonsStore> {
  assertLocalDatabaseUrl(connectionString)
  const pool = new Pool(poolConfigFor(connectionString))
  await pool.query(schemaSql)
  const approved = await pool.query("select question_id, name from commons_approved_brands")
  loadApprovedBrands(approved.rows.map((row) => ({ questionId: String(row.question_id), name: String(row.name) })))
  for (const type of ["example", "volunteer", "api"] as const) {
    const missing = await pool.query(`select id, answer_text from ${tableOf(type)} where answer_hash is null`)
    for (const row of missing.rows) {
      await pool.query(`update ${tableOf(type)} set answer_hash = $2 where id = $1`, [row.id, hashAnswer(String(row.answer_text))])
    }
  }
  const store: CommonsStore = {
    async list(evidenceType) {
      const { rows } = await pool.query(`select * from ${tableOf(evidenceType)}`)
      return rows.map((row) => fromRow(row as Record<string, unknown>))
    },
    async listPublic(evidenceType) {
      const { rows } = await pool.query(`select ${PUBLIC_COLUMNS} from ${tableOf(evidenceType)}`)
      return rows.map((row) => toPublic(fromRow({ ...row, answer_text: "", delete_code_hash: null, judge_labels: null } as Record<string, unknown>)))
    },
    async countAcceptedByCity(evidenceType, questionId) {
      const { rows } = await pool.query(
        `select city_id, city_name, country_code, country_name, count(*)::int as answer_count
         from ${tableOf(evidenceType)}
         where question_id = $1 and moderation_status = 'accepted'
         group by city_id, city_name, country_code, country_name`,
        [questionId],
      )
      return rows.map((row) => ({
        cityId: String(row.city_id),
        cityName: String(row.city_name),
        countryCode: String(row.country_code),
        countryName: String(row.country_name),
        answerCount: Number(row.answer_count),
      }))
    },
    async listAcceptedForMap(evidenceType, questionId) {
      const { rows } = await pool.query(
        `select ${PUBLIC_COLUMNS} from ${tableOf(evidenceType)} where question_id = $1 and moderation_status = 'accepted'`,
        [questionId],
      )
      return rows.map((row) => toPublic(fromRow({ ...row, answer_text: "", delete_code_hash: null, judge_labels: null } as Record<string, unknown>)))
    },
    async get(id) {
      for (const type of ["example", "volunteer", "api"] as const) {
        const { rows } = await pool.query(`select * from ${tableOf(type)} where id = $1`, [id])
        if (rows[0]) return fromRow(rows[0] as Record<string, unknown>)
      }
      return null
    },
    async getPublic(id) {
      for (const type of ["example", "volunteer", "api"] as const) {
        const { rows } = await pool.query(`select ${PUBLIC_COLUMNS} from ${tableOf(type)} where id = $1`, [id])
        if (rows[0]) return toPublic(fromRow({ ...rows[0], answer_text: "", delete_code_hash: null, judge_labels: null } as Record<string, unknown>))
      }
      return null
    },
    async insert(row) {
      await pool.query(
        `insert into ${tableOf(row.evidenceType)} (
          id, schema_version, question_id, question_version, question_text, question_kind, answer_text,
          assistant, city_id, city_name, country_code, country_name, answered_on, evidence_type, labels,
          labels_version, labelled_by, judge_labels, judge_labels_version, moderation_status, moderation_reason,
          delete_code_hash, unknown_brands_pending, signed_in, consent_notice_version, model_name, headline_rule, review_flag, answer_hash
        ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15::jsonb,$16,$17,$18::jsonb,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28,$29)`,
        [
          row.id, row.schemaVersion, row.questionId, row.questionVersion, row.questionText, row.questionKind, row.answerText,
          row.assistant, row.cityId, row.cityName, row.countryCode, row.countryName, row.answeredOn, row.evidenceType,
          row.labels ? JSON.stringify(row.labels) : null, row.labelsVersion, row.labelledBy,
          row.judgeLabels ? JSON.stringify(row.judgeLabels) : null, row.judgeLabelsVersion,
          row.moderationStatus, row.moderationReason, row.deleteCodeHash, row.unknownBrandsPending,
          row.signedIn, row.consentNoticeVersion, row.modelName, row.headlineRule, row.reviewFlag,
          row.answerHash ?? hashAnswer(row.answerText),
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
    async saveLabels(id, labels, unknownBrandsPending) {
      const row = await store.getPublic(id)
      if (!row) return
      await pool.query(
        `update ${tableOf(row.evidenceType)} set labels = $2::jsonb, unknown_brands_pending = $3 where id = $1`,
        [id, JSON.stringify(labels), unknownBrandsPending],
      )
    },
    async saveApprovedBrand(questionId, name) {
      rememberApprovedBrand(questionId, name)
      await pool.query(
        "insert into commons_approved_brands (question_id, name) values ($1, $2) on conflict do nothing",
        [questionId, name],
      )
    },
    async deleteApprovedBrand(questionId, name) {
      await pool.query("delete from commons_approved_brands where question_id = $1 and name = $2", [questionId, name])
    },
    async hasDuplicateAnswer(evidenceType, answerHash) {
      const { rows } = await pool.query(
        `select 1 from ${tableOf(evidenceType)} where answer_hash = $1 and id not like 'example-sunscreen-%' and id not like 'example-cafe-%' limit 1`,
        [answerHash],
      )
      return rows.length > 0
    },
    async countDaySubmissions(evidenceType, questionId, cityId, day) {
      const { rows } = await pool.query(
        `select count(*)::int as n from ${tableOf(evidenceType)} where question_id = $1 and city_id = $2 and answered_on = $3 and id not like 'example-sunscreen-%' and id not like 'example-cafe-%'`,
        [questionId, cityId, day],
      )
      return Number(rows[0]?.n ?? 0)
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
  assertLocalDatabaseUrl(url)
  singleton = await postgresStore(url)
  await seedExampleIfEmpty(singleton)
  return singleton
}

export function setStoreForTests(store: CommonsStore | undefined): void {
  singleton = store
}
