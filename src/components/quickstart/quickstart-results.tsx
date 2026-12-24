import { summarizeQuickstart } from "@/features/quickstart/summarize"
import { cityName } from "@/features/reporting/city-projection"
import { JUDGE_UNCHECKED } from "@/features/reporting/headline-copy"
import { PROJECT_NAME } from "@/project"
import type { QuickstartRunView } from "@/server/measurement/quickstart/read-results"

export function QuickstartResults({
  databaseConfigured,
  databaseError = false,
  run,
}: {
  databaseConfigured: boolean
  databaseError?: boolean
  run: QuickstartRunView | null
}) {
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-10">
      <div>
        <p className="text-sm text-muted-foreground">{PROJECT_NAME} local quickstart</p>
        <h1 className="text-3xl font-semibold tracking-tight">Quickstart results</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          This page is local only. Counts are shown as counts. {JUDGE_UNCHECKED}
        </p>
      </div>
      {databaseError ? (
        <p>Couldn&apos;t connect to the database. Check that Postgres is running and that DATABASE_URL points at that database.</p>
      ) : !databaseConfigured ? (
        <p>No DATABASE_URL is set, so no quickstart results were stored. Start local Postgres and run the quickstart again.</p>
      ) : !run ? (
        <p>No quickstart run is stored yet. Run <code>npm run quickstart -- --dry-run</code> against this database.</p>
      ) : (
        <RunView run={run} />
      )}
    </main>
  )
}

function RunView({ run }: { run: QuickstartRunView }) {
  const summary = summarizeQuickstart(run)
  return (
    <div className="space-y-6">
      {run.dryRun && (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-950">
          This is a dry run. The answers are canned. No provider was called.
        </p>
      )}
      {summary.brandResultsMissing && (
        <p>This run was saved before brand results were stored. Run the quickstart again to see them.</p>
      )}
      <section className="rounded-lg border p-4">
        <h2 className="text-lg font-medium">Run summary</h2>
        <ul className="mt-2 space-y-1 text-sm">
          <li>Study: {run.name}</li>
          <li>Brand: {run.brandName ?? "unknown"}</li>
          <li>Status: {run.status}</li>
          <li>Answers: {summary.answers}</li>
          <li>Labelled: {summary.labelled} of {summary.answers}</li>
          {summary.brandResultsMissing ? (
            <>
              <li>Named: unknown</li>
              <li>Recommended: unknown</li>
            </>
          ) : (
            <>
              <li>Named: {summary.named} of {summary.labelled} labelled answers</li>
              <li>Recommended: {summary.labelled === 0 ? "not measured yet" : `${summary.recommended} of ${summary.labelled} labelled answers`}</li>
            </>
          )}
          <li>Cost: ${run.spentUsd.toFixed(4)} (estimate ${run.estimateUsd.toFixed(4)})</li>
        </ul>
      </section>
      <section className="rounded-lg border p-4">
        <h2 className="text-lg font-medium">Named and recommended by city and collector</h2>
        <ul className="mt-3 space-y-3 md:hidden">
          {summary.rows.map((row) => (
            <li className="rounded-lg border p-3 text-sm" key={`${row.city}-${row.collectorId}`}>
              <p className="font-medium">{row.city === "all" ? "All" : cityName(row.city)} · {row.collectorId}</p>
              <p>Answers: {row.answers}</p>
              <p>Named: {row.labelled === 0 ? "not labelled" : `${row.named} of ${row.labelled}`}</p>
              <p>Recommended: {row.labelled === 0 ? "not measured yet" : `${row.recommended} of ${row.labelled}`}</p>
              <p>Failed: {row.failed}</p>
            </li>
          ))}
        </ul>
        <table className="mt-3 hidden w-full text-sm md:table">
          <thead>
            <tr className="border-b text-left">
              <th className="py-2 pr-3">City</th>
              <th className="py-2 pr-3">Collector</th>
              <th className="py-2 pr-3">Answers</th>
              <th className="py-2 pr-3">Named</th>
              <th className="py-2 pr-3">Recommended</th>
              <th className="py-2">Failed</th>
            </tr>
          </thead>
          <tbody>
            {summary.rows.map((row) => (
              <tr className="border-b" key={`${row.city}-${row.collectorId}`}>
                <td className="py-2 pr-3">{row.city === "all" ? "All" : cityName(row.city)}</td>
                <td className="py-2 pr-3">{row.collectorId}</td>
                <td className="py-2 pr-3">{row.answers}</td>
                <td className="py-2 pr-3">{row.labelled === 0 ? "not labelled" : `${row.named} of ${row.labelled}`}</td>
                <td className="py-2 pr-3">{row.labelled === 0 ? "not measured yet" : `${row.recommended} of ${row.labelled}`}</td>
                <td className="py-2">{row.failed}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      {summary.failures.length > 0 && (
        <section className="rounded-lg border p-4">
          <h2 className="text-lg font-medium">Failures</h2>
          <ul className="mt-2 space-y-2 text-sm">
            {summary.failures.map((failure, index) => (
              <li key={`${failure.collectorId}-${index}`}>{failure.collectorId} {failure.city ?? ""}: {failure.error}</li>
            ))}
          </ul>
        </section>
      )}
      <section className="space-y-3">
        <h2 className="text-lg font-medium">Answers</h2>
        {run.answers.map((answer, index) => (
          <article className="rounded-lg border p-4 text-sm" key={`${answer.collectorId}-${index}`}>
            <p className="font-medium">{answer.collectorId} · {answer.city ? cityName(answer.city) : "no city"}</p>
            <p className="mt-1 text-muted-foreground">{answer.question}</p>
            <p className="mt-2 whitespace-pre-wrap">{answer.answerText ?? "No answer"}</p>
            <p className="mt-2">
              Named: {answer.named === null ? "not labelled" : answer.named ? "yes" : "no"}
              {" · "}
              Recommended: {answer.recommended ?? "not labelled"}
              {" · "}
              Cost: ${answer.costUsd.toFixed(4)}
            </p>
            {answer.error && <p className="mt-1 text-destructive">Failure: {answer.error}</p>}
          </article>
        ))}
      </section>
    </div>
  )
}
