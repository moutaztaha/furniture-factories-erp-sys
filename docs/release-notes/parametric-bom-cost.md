# Release Notes — Parametric BOM Cost (Phases 1–6)

> Spec: `.kiro/specs/parametric-bom-cost/`

## What changed for sales reps

Live PCO line cost now actually responds to dimension and material changes.
Pick a pre-configured cabinet, change the width from 800 mm to 1000 mm, and the
cost moves. Swap a panel material to a more expensive walnut — cost moves
again. The CRATOS bug ("two different sizes priced the same") is gone.

Two new things to watch for on the PCO page:

- **Cost-mode badges** next to each material line: `SHEET`, `M2`, `FLAT`,
  `METAL`, `ACCESSORY`, `SHEET_POOLED`, or `SHEET_EXACT`. Tells the rep
  whether the line was area-priced, flat-priced, or driven by the cutting
  nester.
- **Yellow warnings banner** above the cost summary when something is wrong:
  a formula resolves to 0, a material has no cost set, etc. The bug is
  visible now instead of hiding behind a flat round number.

For materials, the **Materials page now highlights rows in yellow** when
they're referenced by an active BOM template but are missing
`currentCost` or sheet info — the inputs the live preview needs.

## What changed for estimators

A new **"Validate Formulas"** button on the BOM Template editor. Click it to
dry-run every formula against reference dimensions
(`W: 800, H: 720, D: 600, T: 18`) and surface any that fail. Formulas that
reference unknown variables or resolve to 0 are also rejected at save time
with an inline error.

## What changed in the cost math

### Sheet pooling within a quote

The tenant setting `Sheet Costing Policy` (Settings → Operations) controls
how the cost path rounds sheets up:

- **CHARGE_FULL_SHEET** (default for the initial release) — each BOM row
  rounds its own sheets up. Same as before.
- **POOL_BY_COLOR_WITHIN_ORDER** — every line in the same quote that uses
  the same `materialId` shares one pool. Total area + waste is divided by
  sheet area once; the pool cost is allocated back across the contributing
  rows by net-area share.

In the pooled mode, four cabinets that need 3.5 sheets total of one color
get charged for 4 sheets (one shared rounding-up step). The 0.5-sheet
leftover is split across all four cabinets proportionally to their area
share — never dumped on one cabinet.

### Edge-band trim

Edge-band linear meters now include a **trim allowance per edged side**
(default 6 cm = 3 cm start + 3 cm end). For a 50 × 50 cm panel edged on
all four sides:

- net perimeter: 2.00 m
- trim: 4 × 0.06 = 0.24 m
- billable: **2.24 m**

The trim value is configurable per tenant in Settings → Operations.

### Nested sheet count as the source of truth

Saving a PCO item now kicks off a background pass through the cutting
nester (kerf, grain, sheet fit). The result is cached on the item with a
hash of every input that affects nesting (dims, materials, formulas).

Each saved item gets a small **`Estimate (live)` / `Calculating…` /
`Exact (nested)`** badge so the rep can see whether the line cost is the
quick area estimate or the authoritative nested number. Editing a line
invalidates the cache and the badge flips back to estimate until the next
nesting pass finishes.

A new **"Preview Nesting"** button in the PCO toolbar opens a modal that
runs the nester across every item in the quote and renders the per-sheet
layouts visually — same component the Cutting Optimization page uses.
Each cabinet's parts are color-coded so the rep can see at a glance which
piece comes from which line. The "Use this nesting in cost" button pins
the result so every line's cost badge flips to `Exact (nested)`.

## Rollout plan

### Release N (this release)

- **Default `sheetWastePolicy = CHARGE_FULL_SHEET`** — existing quotes do not
  change. Pooling is opt-in per tenant.
- All other Phase 1–6 features ship enabled. They are additive and cannot
  change quote totals on their own (badges, warnings, the validate button,
  visual nesting preview).

### Release N+1 (next release)

- **Default flips to `POOL_BY_COLOR_WITHIN_ORDER`**.
- Tenants that want the legacy behavior can switch back in Settings →
  Operations → Sheet Costing Policy.
- Communicate to estimators in advance: "Quote totals for orders that re-use
  the same color across multiple cabinets will drop slightly because the
  ceiling-rounding step now happens once per quote, not once per cabinet."

### Future (Option C — out of scope here)

- Track the leftover offcut as a named inventory item so future orders can
  consume it. Removes the leftover charge from the quote entirely. Requires
  an inventory model change and is deferred.

## Migration

One Prisma migration: `20260526140000_pco_nesting_cache`. Adds three
nullable columns to `pre_calculated_order_items`:

- `nestingHash TEXT`
- `nestingResult JSONB`
- `nestingComputedAt TIMESTAMP(3)`

All nullable — existing rows are valid without backfill. They populate
themselves the first time the user saves or pins a nesting result.

## Settings touched

- `OperationalSettings.sheetWastePolicy` (default `CHARGE_FULL_SHEET`).
- `OperationalSettings.edgeBandTrimCmPerSide` (default `6`).
- Per-PCO-item override `sheetWastePolicy` on `CreatePreCalculatedOrderItemDto`.

## Endpoints added

- `POST /bom/templates/:id/validate` — dry-run every formula.
- `GET /precalculated-orders/:id/nesting-status?itemId=...` — UI poll.
- `POST /precalculated-orders/preview-nesting` — unsaved preview.
- `POST /precalculated-orders/:id/preview-nesting` — saved preview.
- `POST /precalculated-orders/:id/pin-nesting?itemId?` — pin the nested
  result on one or all items.

## Test coverage

- **Backend**: 66 tests across 7 suites, all passing. New PCO regression
  spec covers dimension aliasing (W ↔ width, H ↔ height, D ↔ depth),
  warnings, cost-mode tagging, sheet pooling math (4-cabinet worked
  example), edge-band trim (the 2.24 m case), nested-vs-estimate
  divergence, and the nesting hash contract.
- **Frontend**: TypeScript clean. The visual flows have manual QA steps
  in `docs/qa/parametric-bom-cost.md`.
