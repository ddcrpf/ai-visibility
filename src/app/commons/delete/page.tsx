import { notFound } from "next/navigation"

import { CommonsFrame } from "@/components/commons/commons-frame"
import { DeleteForm } from "@/components/commons/delete-form"
import { commonsEnabled } from "@/server/commons/flag"

export default function DeletePage() {
  if (!commonsEnabled()) notFound()
  return (
    <CommonsFrame>
      <p className="commons-kicker">Delete</p>
      <h1 className="commons-question">Remove a shared answer</h1>
      <p className="commons-lead">Entering the code removes the answer and all its labels from the database, the totals and future downloads. Copies already downloaded cannot be recalled.</p>
      <DeleteForm />
    </CommonsFrame>
  )
}
