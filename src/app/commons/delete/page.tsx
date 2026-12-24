import { CommonsFrame } from "@/components/commons/commons-frame"
import { DeleteForm } from "@/components/commons/delete-form"

export default function DeletePage() {
  return (
    <CommonsFrame>
      <p className="commons-kicker">Delete</p>
      <h1 className="commons-question">Remove a shared answer</h1>
      <p className="commons-lead">Entering the code removes the answer and all its labels from the database, the totals and future downloads. Copies already downloaded cannot be recalled.</p>
      <DeleteForm />
    </CommonsFrame>
  )
}
