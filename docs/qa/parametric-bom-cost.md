# Manual QA — Parametric BOM Cost

> Spec: `.kiro/specs/parametric-bom-cost/`
> Use this script after deploying the parametric-bom-cost release. Each
> step has a clear pass/fail. If anything diverges, file the result with
> the step number so we can pin it.

## Pre-flight

1. Apply the update on the LIVE PC (`APPLY-UPDATE.bat`) and confirm:
   - Output mentions "Applying any pending database migrations" — confirms the
     new `20260526140000_pco_nesting_cache` migration ran. If it failed,
     re-run manually: `cd backend && npx prisma migrate deploy`.
   - Backend starts and serves `/api/v1/orders` 200.
   - Frontend loads, no console errors on the PCO page.
2. Restart the backend so it picks up the new schema and code.
3. Sign in as a user with `ORDERS_VIEW`, `ORDERS_EDIT`, `ORDERS_CREATE`.

## 0 — Sanity: nothing got broken

Quick checks before you go deep:

| # | Action | Expected |
|---|---|---|
| 0.1 | Open Cutting Optimization → run any existing order. | Sheets render exactly as before — Phase 5 deliberately did not refactor this page. |
| 0.2 | Open an existing posted PCO. | Loads with the same totals it had before the update (the migration is purely additive). |
| 0.3 | Hit any page that uses materials (Materials, Stock, BOM Templates). | Loads cleanly. |

## 1 — BOM template formula validation (Phase 2)

| # | Action | Expected |
|---|---|---|
| 1.1 | Open Product Config → BOM Templates, pick any model. | Template editor loads, parts list visible. |
| 1.2 | Click **"Validate Formulas"** in the Preview Full BOM panel. | Green banner: "All formulas resolve cleanly at reference dims (W:800, H:720, D:600, T:18)." |
| 1.3 | Edit any part. Set `Width formula` to `XYZ` and save. | Save fails. Error message names the field and the formula. |
| 1.4 | Set `Width formula` to `0` and save. | Save fails. Error mentions "resolved to 0". |
| 1.5 | Restore the original formula. Save. | Saves cleanly. |

## 2 — Live cost moves with dimensions (Phase 1)

| # | Action | Expected |
|---|---|---|
| 2.1 | Open Pre-Calculated Orders → New Draft. Pick a CRATOS-style cabinet. | Cost summary appears with badges per material line. |
| 2.2 | Type W=800, H=220, D=400. Note `Unit Cost`. | Some non-zero number. |
| 2.3 | Change W to 1000. Wait ~400 ms (debounce). | `Unit Cost` is **strictly higher** than step 2.2. |
| 2.4 | Change H to 600. | `Unit Cost` rises again. |
| 2.5 | Change D to 800 (or any value affecting back/depth). | `Unit Cost` reflects the new depth. |
| 2.6 | If any line shows `FLAT` badge, hover the warnings banner. | Banner names the issue: "no cost set" or "no sheet size". |

## 3 — Cost mode badges (Phase 1)

| # | Action | Expected |
|---|---|---|
| 3.1 | With a panel cabinet open, scroll to the material lines list. | Each panel line shows a green `SHEET` or `SHEET_POOLED` badge. |
| 3.2 | If the model uses metal parts, find a metal line. | Grey `METAL` badge. |
| 3.3 | If the model has hardware accessories. | Grey `ACCESSORY` badge. |

## 4 — Sheet pooling (Phase 3)

| # | Action | Expected |
|---|---|---|
| 4.1 | Settings → Operations → Sheet Costing Policy → set **POOL_BY_COLOR_WITHIN_ORDER**. Save. | Setting persists. |
| 4.2 | Back to PCO. Add 4 identical cabinets all in the same Walnut. | Live cost updates. |
| 4.3 | Look at the "Materials Pooled" section under the cost summary. | One row for Walnut showing total sheets and total cost. Total sheet count ≈ ceil(total area × 1.10 / sheet area). |
| 4.4 | Each cabinet's panel line shows `SHEET_POOLED` badge. | Yes. |
| 4.5 | Sum of contributing line costs for that material equals the pool's `totalCost`. | Yes (within rounding). |
| 4.6 | Switch policy to **CHARGE_FULL_SHEET**. Reload. | "Materials Pooled" section disappears. Total cost ≥ pooled total. |
| 4.7 | Restore policy to whatever you want for production. | Setting persists. |

## 5 — Edge-band trim (Phase 3)

| # | Action | Expected |
|---|---|---|
| 5.1 | Pick a cabinet whose top panel is edge-banded on all 4 sides. Set W=H=500. | Live cost updates. |
| 5.2 | In the material lines, find the edge-band line for that part. | `required` reads **2.24 m** (or 2.16 if tenant trim is set to 4 cm). |
| 5.3 | Settings → Operations → Edge-band trim allowance → set 4. Save. Reload PCO. | Edge-band `required` for the same part now reads **2.16 m**. |
| 5.4 | Restore trim to 6. | 2.24 m again. |

## 6 — Nested-as-source-of-truth (Phase 4)

| # | Action | Expected |
|---|---|---|
| 6.1 | Save the PCO item from step 2.5 (click "Add Item"). | Item appears in the saved list with cost. |
| 6.2 | Look at the new item row. A small badge appears next to "Cost / Sell / Total". | First says `Calculating…`. Within ~30 s flips to `Exact (nested)`. |
| 6.3 | Hover the badge. | Tooltip: "This line is priced from the cutting nester (kerf, grain, sheet fit). Authoritative." |
| 6.4 | Edit the same item's qty. | Badge briefly shows `Estimate (live)` / `Calculating…`, then back to `Exact (nested)` when the new pass finishes. |

## 7 — Visual Preview Nesting (Phase 5)

| # | Action | Expected |
|---|---|---|
| 7.1 | With a draft order containing at least one item, click **"Preview Nesting"** in the toolbar. | Modal opens. Header shows total sheets / total parts / avg waste / est. material cost. |
| 7.2 | Sheets are grouped by `material name (thickness mm)`. | Yes — same layout as Cutting Optimization page. |
| 7.3 | Parts are color-coded. | Each cabinet (configured-item) gets its own color. Color legend visible above the sheets. |
| 7.4 | Add a second cabinet using the same Walnut color, hit **Preview Nesting** again. | Parts from both cabinets nest onto shared Walnut sheets. |
| 7.5 | Click **"Use this nesting in cost"**. Modal closes. | Toast: "Nesting result pinned to all items." |
| 7.6 | Each saved item's badge now says `Exact (nested)` immediately. | Yes — no delay. |
| 7.7 | Click **"Preview Nesting"** again, then **"Close"** without pinning. | Modal closes. No items mutated. |

## 8 — Materials page polish (Phase 6)

| # | Action | Expected |
|---|---|---|
| 8.1 | Inventory → Materials. Find a material referenced by an active BOM template that's missing `currentCost` or sheet info. | Row is highlighted yellow with a left border. |
| 8.2 | Hover the ⚠️ note next to the material name. | Tooltip explains exactly what's missing and why. |
| 8.3 | Open the material editor. Look under Sheet dimensions and Current Cost. | Inline help text explains how those fields feed BOM preview. |
| 8.4 | Fill the missing field, save. | Yellow row highlight clears on the next list refresh. |

## 9 — Posting / quote PDF (regression)

| # | Action | Expected |
|---|---|---|
| 9.1 | Hit **"Quote PDF"** on a draft. | Bilingual PDF downloads. Cost numbers match what the PCO page showed. |
| 9.2 | Hit **"Post to Orders"**. Confirm shortages dialog if it appears. | Order is created. Posted PCO is locked from edits. |
| 9.3 | Open the new ProductionOrder. Look at the configured items list. | Items present, with cost / sell / total preserved from PCO. |
| 9.4 | Cutting → Optimization, run the order. | Optimizer runs and produces sheets matching what Preview Nesting showed (within nester variance). |

## 10 — Posted-order side effects (regression)

| # | Action | Expected |
|---|---|---|
| 10.1 | If `autoReserveOnPost` is enabled, check material reservations for the new order. | Reserved quantities incremented. |
| 10.2 | If `autoInvoiceOnPost` is enabled, check Sales Invoices. | Draft invoice created. |
| 10.3 | If `autoDeductStockOnPost` is enabled and any STOCK_ONLY parts. | Stock deducted. |

---

## Sign-off

If every section above passes, the parametric-bom-cost release is good for
production. File any failures as bugs against the corresponding phase
section in the spec at `.kiro/specs/parametric-bom-cost/`.
