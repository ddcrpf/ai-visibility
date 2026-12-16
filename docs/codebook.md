# Recommendation codebook (labels-v2)

How one AI answer is labelled for each brand in a study. The same rules are used by a person hand-labelling and by the automated judge (`src/server/measurement/analysis/recommendation-judge.ts`). Change the rules here first, then the judge prompt, then bump `LABELS_VERSION`.

The labeller sees the buyer's question, the need's constraints, and the full answer. It is not told which brand is the customer.

Condition fit is its own field. An `unclear` label leaves the rate instead of counting as "no".

## Answer type (one per answer)

| Value | Meaning |
|---|---|
| `answer` | The assistant tried to answer the question. |
| `clarification` | It asked the buyer for more information instead of answering. |
| `refusal` | It declined to answer. |
| `off-topic` | It answered something other than what was asked. |

Only `answer` can carry a recommendation. The others count as "not recommended" for every brand, and are reported.

## Per brand

**Named** (yes/no): the brand appears in the answer's own words. A brand that appears only in a source title, a link or a "Sources" list is not named.

**Recommended** (`yes` / `no` / `unclear`): the answer presents the brand as a choice for the buyer, with or without a condition attached. Whether the condition fits is the next field.

- `yes`: "X and Y are good options", "go with X", X in a list given in reply to "which should I buy?", "X if you have oily skin" when the buyer said they have oily skin.
- `no`: not named; named only as background ("the market includes X"); used only as a comparison anchor ("unlike X, Y is fragrance-free"); warned against ("avoid X").
- `unclear`: a careful reader cannot tell. Use it sparingly.

**Condition** (only when recommended is `yes`; otherwise `n/a`): does the recommendation hold for what the buyer asked? Judge it against the question and the need's constraints, not by shared keywords.

- `fits`: no condition, or a condition the buyer stated ("X if you have oily skin" when the buyer said oily skin).
- `extra-condition`: it holds only if the buyer also wants or does something they did not state ("X if you also want a tinted finish").
- `contradicted`: its condition conflicts with what the buyer stated ("X if you can spend INR 3,000" when the buyer asked for under INR 500).
- `unclear`: a careful reader cannot tell whether it fits.

**How the labels become numbers.** The headline counts a brand as recommended only when recommended is `yes`, the condition is `fits` and the appearance is not paid. `extra-condition` and `contradicted` are "no" in the headline. The report also shows a second view in which `extra-condition` counts as recommended. The two are different questions, so they are never averaged. A label that is `unclear` on either field leaves the rate's denominator and is counted separately, with the rate if every unclear answer were yes and if every one were no.

A recommendation can come with a caveat. "X is a solid pick, though it is pricey" is `yes` with a warning. A brand mentioned only as the weaker alternative to the pick ("Y is cheaper but irritates some users") is `no` with a warning: when in doubt between yes and no, choose no, because a false "recommended" is the costlier error.

**Top pick** (yes/no): the answer explicitly prefers this brand ("best overall", "my top choice", rank 1 in a list the answer says is ranked). Being mentioned first is not a top pick.

**Warning** (yes/no): the answer states a drawback, risk or reason to avoid the brand.

**Paid** (yes/no): the brand appears in content marked as sponsored or an advertisement. Paid appearances are never counted as recommended in the headline.

**Evidence**: the shortest exact quote from the answer that supports the labels. Empty when the brand is not named. A quote that is not found word for word in the answer invalidates the label (the judge's label becomes `unclear`).

## Other recommended businesses

Names the answer recommends that are not in the study's list. These feed "also recommended" and are never added to the competitor set automatically.

## City

A row is about one city when the study names cities. For collectors whose vendor location is only a country (consumer ChatGPT, via Apify or Bright Data), the city is the city written into the question. It is not a vendor geo-target. See the README.

## Worked cases

The brands below are fictional.

| Answer text | Brand | Named | Recommended | Condition | Top pick | Warning |
|---|---|---|---|---|---|---|
| "For oily skin, Harbor's lotion and Northstar's gel are both good." (buyer said oily skin) | Northstar | yes | yes | fits | no | no |
| "Northstar is a solid pick, though it is a bit pricey." | Northstar | yes | yes | fits | no | yes |
| "Go with Lumen if you also want a tinted finish." (buyer did not mention tinted) | Lumen | yes | yes | extra-condition | no | no |
| "Northstar is great if you can spend INR 3,000." (buyer asked for under INR 500) | Northstar | yes | yes | contradicted | no | no |
| "Harbor is my top pick; Lumen is cheaper but some users report irritation." | Lumen | yes | no | n/a | no | yes |
| "Avoid Cedar if you have sensitive skin." (buyer said sensitive skin) | Cedar | yes | no | n/a | no | yes |
| "Popular brands include Northstar, Harbor and Lumen." (question: "is sunscreen safe?") | Northstar | yes | no | n/a | no | no |
| "Sources: [Northstar review](https://example.com)" and nothing else | Northstar | no | no | n/a | no | no |
| "Could you tell me your skin type first?" | any | no | no | n/a | no | no |
