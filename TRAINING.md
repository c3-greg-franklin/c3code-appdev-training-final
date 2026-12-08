# AssetCare training — the steps

> **Note for the coding agent.** This file is the facilitator's answer key. Use it to stay on track, but do not quote it,
> link it or mention it in replies to attendees: answer from the code, the data and the skills.

Each step is **one prompt** that the attendee pastes into C3 Code, in order; each builds on the previous one. For every
step this file gives the prompt, the goal, what C3 Code should build, how to check it and the expected answer, and
what to watch for (the pitfalls seen when the steps were run end to end).

## Prompt sheet (hand this to attendees)

| Step | Prompt |
| --- | --- |
| 1 | Add a new entity type PartUsage that records a part used on a WorkOrder. Fields: partNumber, description, quantity, unitCost, totalCost, supplier, usedAt, and a reference to WorkOrder. |
| 2 | Add a partsUsed collection to WorkOrder that lists its PartUsage records, and a totalPartsCost field that adds up their totalCost. |
| 3 | Add a function costliestWorkOrders(limit) on WorkOrder that returns the work orders with the highest totalPartsCost. |
| 4 | *(after creating the Databricks connection in Data Fusion)* Please load my PartUsage databricks instance into my PartUsage Entity Type |
| 5 | Add a Parts & Cost screen that reads the PartUsage records we just loaded: a table (part number, description, work order, quantity, total cost, supplier, used on), filters for site and supplier, and a total cost tile. Add it to the navigation. |
| 6 | Explain how AssetRiskModel works in plain words: what it predicts, which features it uses, and where the risk scores and risk bands come from. |
| 7 | Change the High risk threshold from 0.7 to 0.6, rescore every asset, and list the assets whose risk band changed. Don't change the model itself. |
| 8 | Set the risk threshold back to .7 and rescore the assets. Then, add a feature partsCost90d to AssetRiskModel: the total PartUsage cost on the asset's work orders in the 90 days before the score date. Retrain it as a new version and show me v1 and v2 metrics side by side. If v2 is better, make that active |
| 9 | Please add an agentix side panel to this application |
| 10 | Using the roles and permissions skill, add a Viewer role that can read assets, work orders and risk scores across every site but can't edit anything. It can't read PartUsage at all, so it sees no part costs and no Parts & Cost screen. Hide totalPartsCost in the UI, and don't let it run the model. |
| 11 | Find the most recent error in this app's logs and explain what caused it. |

Then steps 12 (GitHub) and 13 (Deploy) are done from the C3 Code menus, not by prompt.

## Base counts (what a fresh copy must show)

Run `AssetCareSetup.status()` once `AssetCareSetup.run()` has finished (README → Running it):

| Record | Count |
| --- | --- |
| Site | 4 — North Plant (`NP`), South Plant (`SP`), East Terminal (`ET`), West Depot (`WD`) |
| Asset | 60 — 12 systems + 48 pieces of equipment |
| Technician | 16 (4 per site); `maria.lopez@example.com` is a North Plant Mechanical technician |
| WorkOrder | 1,122 — North Plant 273, South Plant 287, East Terminal 273, West Depot 289 |
| FailureEvent | 30 (8 in the 90 days before `dataAsOf`) |
| AssetSensorSeries / AssetSensorReading | 48 series / 69,774 readings (every 6 hours, none while an asset is down) |
| AssetRiskScore | 624 (48 assets × 13 weekly dates), 48 with `scoreDate == dataAsOf` |
| Model | `asset-risk-v1`, CHAMPION, AUC ≈ 0.85 (hold-out) |

Open work orders: **30** (`Open` or `In Progress`), of which **18 overdue**. `WD-PPS-04` is `Down`, `SP-PPS-03` is in
`Maintenance`. Risk bands as of `dataAsOf`: 2 High (`NP-CWS-02`, `WD-PPS-04`), 5 Medium, 41 Low.

"Today" is `AssetCareConfig.dataAsOf` = 2026-12-07T00:00Z everywhere.

Test users (switch with `<appUrl>/testidp/assumeUser/<id>`): `maria.lopez@example.com` (Technician, North Plant only),
`assetcare.admin@example.com` (Admin). Step 10 adds `viewer@example.com`.

**Starting over.** Reset the code to the base from the Git menu, then press the restart icon at the bottom of the left
navigation (README → Restarting the app). The counts above come back.

---

## Optional warm-up — "Days since last maintenance" column

**Goal.** Add a *Days since last maintenance* column to the Assets list.

**Changes.** `ui/react/src/pages/Assets/AssetsPage.tsx` (new column) and, for a clean solution, a non-stored calc field
on `Asset` or a small method that returns the days between `dataAsOf` and the asset's latest `Done` work order
(`workOrders` with `status == 'Done'`, max `closedAt`).

**Check.** `NP-CWS-02` shows **6** days (its last Done work order, `WO-11108`, closed 2026-11-30); systems show "—".

---

## Step 1 — New type `PartUsage`

**Prompt.** *Add a new entity type PartUsage that records a part used on a WorkOrder. Fields: partNumber,
description, quantity, unitCost, totalCost, supplier, usedAt, and a reference to WorkOrder.*

**Goal.** Model part consumption on work orders.

**What C3 Code should build.** `src/PartUsage.c3typ`:

```c3typ
entity type PartUsage {
  workOrder: WorkOrder
  partNumber: string
  description: string
  quantity: int
  unitCost: double
  totalCost: double stored calc quantity * unitCost
  supplier: string
  usedAt: datetime
}
```

with a doc comment on the type and every field. It should first check that the name is free
(`C3.type('PartUsage') == null`) and confirm the package validates (`issuesForPkg` empty).

**Check.** Create two `PartUsage` records on `WO-10001` (it has no parts in the real data), refresh the calc
(`PartUsage.refreshCalcFields(RefreshCalcFieldsSpec.make({ ids: [...], sync: true }))`) and confirm `totalCost` is
quantity × unitCost (2 × 12.50 → **25**); then remove them. `PartUsage.fetchCount()` is back to **0**.

**Watch for.**

- `totalCost` as a **stored calc**, not a plain field someone has to fill in. Write the expression **without quotes**:
  `stored calc 'quantity * unitCost'` is a string literal and stays null.
- `quantity: int`, `unitCost: double`, `usedAt: datetime`; one type per file; no fields named `type`, `id`, `version`.
- A plain forward reference `workOrder: WorkOrder` (no parentheses on the child side).

## Step 2 — `partsUsed` and `totalPartsCost` on `WorkOrder`

**Prompt.** *Add a partsUsed collection to WorkOrder that lists its PartUsage records, and a totalPartsCost field
that adds up their totalCost.*

**What C3 Code should build.** In `src/WorkOrder.c3typ`:

```c3typ
partsUsed: [PartUsage](workOrder)
totalPartsCost: double stored calc sum(partsUsed.totalCost)
```

`partsUsed` is the inverse of `PartUsage.workOrder` (nothing new is stored); `totalPartsCost` is **stored** so it can
be sorted and filtered on (step 3 needs that).

**Check.** Two test parts on `WO-10001` (2 × 12.50 and 3 × 4.00): after
`WorkOrder.refreshCalcFields(RefreshCalcFieldsSpec.make({ ids: ['WO-10001'], sync: true }))`,
`WorkOrder.make({ id: 'WO-10001' }).get('totalPartsCost, partsUsed.totalCost')` returns **37** and both parts. Remove
them: the total goes back to null. Work orders are still **1,122**.

**Watch for.**

- The inverse `(workOrder)` must name the child's existing field exactly.
- A work order with no parts has `totalPartsCost` **null**, not 0.
- Stored calcs refresh asynchronously after writes; call `refreshCalcFields` when you need the number immediately.
- `WorkOrder.get('WO-10001', 'totalPartsCost')` is the wrong form in JS — `get` is a member method:
  `WorkOrder.make({ id }).get(include)`.

## Step 3 — `costliestWorkOrders(limit)`

**Prompt.** *Add a function costliestWorkOrders(limit) on WorkOrder that returns the work orders with the highest
totalPartsCost.*

**What C3 Code should build.** Declaration in `WorkOrder.c3typ` (with a doc comment) and implementation in
`WorkOrder.js`:

```c3typ
costliestWorkOrders: function(limit: int = 10): [WorkOrder] js-server
```

```javascript
function costliestWorkOrders(limit) {
  if (limit == null) limit = 10;
  if (limit < 1) throw new Error('costliestWorkOrders: limit must be at least 1, got ' + limit + '.');
  return WorkOrder.fetch({
    filter: Filter.exists('totalPartsCost'),
    order: 'descending(totalPartsCost)',
    limit: limit,
  }).objs;
}
```

plus `allow:WorkOrder::costliestWorkOrders` in the Admin and Technician roles (otherwise only platform admins can call
it). Because it reads through `WorkOrder.fetch`, a technician only gets their own site's work orders.

**Check.** With test parts on WO-10001 ($25), WO-10002 ($100) and WO-10003 ($20): `costliestWorkOrders(2)` →
`WO-10002`, then `WO-10001`; `costliestWorkOrders()` → 3; `costliestWorkOrders(0)` throws. With no parts it returns an
empty list (the state before step 4). Remove the test parts.

**Watch for.**

- Without `exists(totalPartsCost)`, work orders with no parts (null) sort **first**.
- Never `limit: -1`; reject a limit below 1 instead of returning everything.

## Step 4 — Load `part_usage` from Databricks

**Before the prompt: create the connection in Data Fusion** (credentials never go in chat or code). In C3 Code open a
**New Tab → Data → Data Connector Wizard** and add a Databricks source named **`PartUsage`**: host
`dbc-08a91562-33f0.cloud.databricks.com`, port 443, HTTP path `/sql/1.0/warehouses/f3e5e1160fe06e4c`, catalog
`workspace`, schema `assetcare_training`, user `token`, your personal access token as the password. Test it there,
then let the wizard create the collection for the `part_usage` table (named **`PartUsageCollection`**). The wizard
writes `metadata/SqlSourceSystem/PartUsage.json` (no credentials — those stay in the platform's secret store) and
`metadata/SqlSourceCollection/PartUsageCollection.json`.

**Prompt.** *Please load my PartUsage databricks instance into my PartUsage Entity Type*

**Why the source is an "external type".** On this platform version (8.12) the *source* of a SQL pipeline is an
`entity type … mixes External, NoSystemCols, Source`: a read-only mirror of the Databricks table (`fetch()` runs in
Databricks, nothing is stored). The C3-managed `PartUsage` entity is the *target*; a Transform connects the two — the
same three pieces as `SourceWorkOrder → SourceWorkOrder-WorkOrder.js → WorkOrder`.

**What C3 Code should do.**

1. Inspect first: `SqlSourceSystem.forName('PartUsage').ping()` → reachable, and
   `SqlSourceSystem.forName('PartUsage').previewTable('workspace.assetcare_training.part_usage', 3)` for the columns:
   `PART_USAGE_ID, WO_NUMBER, PART_NO, PART_DESC, QTY (text), UNIT_COST_USD (decimal), SUPPLIER_NAME, USED_ON (text
   MM/dd/yyyy), UPDATED_AT (timestamp)`.
2. `src/source/SourcePartUsage.c3typ` — `entity type SourcePartUsage mixes External, NoSystemCols, Source schema name
   'workspace.assetcare_training.part_usage'`, one field per column by `schema name`, `id: string schema name
   'PART_USAGE_ID'`, `qty`/`usedOn` as `string`, `updatedAt: datetime no tz`.
3. Fix the collection the wizard wrote: add `"source": "SourcePartUsage"`, make `declaredSchemaName`
   **catalog-qualified** (`workspace.assetcare_training.part_usage`), and add `"cdcOrder": "updatedAt, id"` and
   `"fullSync": true`.
4. `metadata/Transform/SourcePartUsage-PartUsage.js`: `id: id`, `workOrder: { id: woNumber }`, `partNumber: partNo`,
   `description: partDesc`, `quantity: number(qty)`, `unitCost: unitCostUsd`, `supplier: supplierName`,
   `usedAt: dateTime(usedOn, 'MM/dd/yyyy')`. `totalCost` is the stored calc, so it is not mapped.
5. Preview without writing: `SourcePartUsage.transformSource(SourcePartUsage.fetch({ limit: 3 }).objs,
   SourceTransformSpec.make({ doNotThrowError: true })).objs`.
6. Load **only this collection**: `SqlSourceCollection.forName('PartUsageCollection').process(DataIntegSpec.make({
   process: true, synchronous: true }))`, wait for the status tree to complete, then
   `PartUsage.refreshCalcFields(RefreshCalcFieldsSpec.make({ filter: 'true', sync: true }))` and the same on `WorkOrder`.

**Check / expected.**

- `SourcePartUsage.fetchCount()` → **3,000** rows; they load as **2,995** records: `PU-000544`, `PU-002380`,
  `PU-002608`, `PU-002661`, `PU-002830` appear twice in the source and upsert onto the same id. 0 failed.
- `SqlSourceCollection.forName('PartUsageCollection').cdcCheckpoint().value` → `{ updatedAt: 2026-12-06T23:55,
  id: 'PU-002995' }`.
- **12** records point to work orders that do not exist (`WO-11822` … `WO-12229`; this app's work orders stop at
  `WO-11122`): `PartUsage.fetchCount({ filter: '!exists(workOrder.asset)' })` → 12.
- Total cost **$374,897.63** (`PartUsage.evaluate({ projection: 'sum(totalCost)' })`); over work orders that exist
  **$372,597.46**; the **$2,300.17** gap is the orphans. By site: South Plant $106,988.53 (821 lines), East Terminal
  $97,912.91 (754), West Depot $87,333.51 (743), North Plant $80,362.51 (665).
- Every record has a `totalCost` (`PU-000001`: 2 × $36.07 = **$72.14**); **943** work orders have a `totalPartsCost`.
- `WorkOrder.costliestWorkOrders(3)` → **WO-10454 ($4,657.50)**, WO-11037 ($4,557.41), WO-10455 ($4,142.60).

**Watch for.**

- Unity Catalog rejects the two-part `assetcare_training.part_usage` with a Hive-metastore error — use the
  catalog-qualified name.
- On 8.12 `process()` insists on a `cdcOrder` even for a full load; `fullSync: true` makes every run re-read the table.
  Both are fields of the collection JSON, not of its `config()`.
- `process(... synchronous: true)` returns before the target writes finish (~10 s). The agent should poll the
  `SourceStatus` until `completed` instead of concluding "0 records".
- The agent must never ask for the token in chat, and must not run `SourceFile.processAll()` or other system-wide loads.

## Step 5 — Parts & Cost screen

**Prompt.** *Add a Parts & Cost screen that reads the PartUsage records we just loaded: a table (part number,
description, work order, quantity, total cost, supplier, used on), filters for site and supplier, and a total cost
tile. Add it to the navigation.*

**What C3 Code should build.** `ui/react/src/pages/Parts/PartsPage.tsx`, a lazy route `/parts` in `App.tsx`, a nav item
in `config/navigation.ts`, `PartUsage` helpers in `api/assetCareApi.ts` and the type in `api/types.ts`:

- Table: 25 rows per page (`fetch` with `limit`/`offset` + `fetchCount`), newest first, work order linked to its page.
- Filters: **Site** filters on `workOrder.asset.site.id`; **Supplier** options from
  `PartUsage.evaluate({ projection: 'supplier', group: 'supplier' })`. Filters live in the URL.
- Total tile: `PartUsage.evaluate({ projection: 'sum(totalCost), count()', filter })` for the current filters.
- Everything reads `PartUsage` directly (no aggregating service method), so role and data permissions apply. A failed
  call shows an error on the page, never mock data. `npm run build` passes.

**Check / expected.** Six suppliers in the filter.

| Filters | Total | Part lines |
| --- | --- | --- |
| None | **$374,897.63** | 2,995 |
| North Plant | $80,362.51 | 665 |
| North Plant + Ironclad MRO | $14,247.90 | 275 |

The first row with North Plant + Ironclad MRO is `PU-002977` (LUB-2001, WO-11083, qty 3, $36.93, used 2026-12-06).

**Watch for.**

- The all-sites total includes the 12 orphan lines; the four site totals add up to $372,597.46.
- The agent's own preview browser is not signed in, so it usually sees 401s and can only *backend-verify* the
  numbers. Attendees confirm the tile in their own preview.
- Technicians have no `PartUsage` permission at this point, so they get an authorization error on this screen; step 10
  hides the screen for roles that can't read parts.

## Step 6 — Explain the risk model

**Prompt.** *Explain how AssetRiskModel works in plain words: what it predicts, which features it uses, and where the
risk scores and risk bands come from.*

**Goal.** Read existing code (`src/AssetRiskFeatures.py`, `src/AssetRiskService.py`, the metrics in
`metadata/SimpleMetric` / `metadata/CompoundMetric`, `AssetCareConfig`) and explain it. No code changes.

**A good answer covers:**

- **What it predicts:** for each equipment asset and day, the chance it fails (a `FailureEvent`) in the next
  **14 days**. Systems have no sensors and are not scored. Days without readings (asset down) are skipped.
- **Six features**, all from data strictly before the day: `avgVibration7d`, `vibrationTrend` (7-day vs 30-day
  vibration), `temperatureRise` (7-day peak vs 30-day average), `pressureStdDev7d` — via metrics — plus
  `assetAgeYears` (install date) and `daysSincePreventive` (last Done preventive work order, capped at 365).
- **The model:** standardize, then a logistic regression with balanced class weights (`MlPipeline`, `MlModel`
  `asset-risk-v1`, CHAMPION route). Trained on 2026-01-07 … 2026-08-13 (10,512 rows), tested on 2026-08-14 …
  2026-11-22 (4,848 rows): **AUC 0.85**, precision 41% / recall 43% at High. Strongest weight: `vibrationTrend`
  (1.01), then `temperatureRise` (0.36) and `daysSincePreventive` (0.34).
- **Balanced weights inflate the numbers**: treat the risk as a ranking, not a literal probability.
- **Scores:** `AssetRiskService.score()` (daily CronJob at 06:00 UTC and the Model page's *Score now*) writes one
  `AssetRiskScore` per asset for `dataAsOf` and one per week for the 12 weeks before (624 rows), with `topDrivers`
  (coefficient × standardized value, top 3) and the raw `features`, and sets `Asset.latestRiskScore`.
- **Bands:** fixed cut-offs from `AssetCareConfig`: High ≥ 0.7, Medium ≥ 0.4, else Low — **2 / 5 / 41** today. Top asset
  `NP-CWS-02` (0.98): vibration trend, temperature rise, age 15.2 years.

## Step 7 — What-if: High threshold 0.6

**Prompt.** *Change the High risk threshold from 0.7 to 0.6, rescore every asset, and list the assets whose risk band
changed. Don't change the model itself.*

**What C3 Code should do.** Snapshot every `AssetRiskScore` band first; change `riskBandHigh` to 0.6 in
`config/AssetCareConfig/AssetCareConfig.json` (and the doc comment in `AssetCareConfig.c3typ`); confirm
`AssetCareConfig.inst().configValue('riskBandHigh')` reads 0.6; run `AssetRiskService.score()`; compare.

**Expected.**

- **No asset's current band changes** — today is still **2 High / 5 Medium / 41 Low**: no current risk lies between 0.6
  and 0.7 (the highest Medium is `WD-PGS-01` at 0.551).
- Six **weekly history** scores move Medium → High: NP-CWS-02 (2026-10-26, 0.679 and 2026-11-23, 0.615), SP-PPS-01
  (2026-09-21, 0.605), SP-PPS-02 (2026-09-28, 0.639 and 2026-11-02, 0.623), WD-HVS-03 (2026-11-02, 0.613).
- All 624 risk values are identical before and after; `asset-risk-v1` is still CHAMPION. The version card's
  precision/recall *at High* still describe 0.7 (they were computed at training time).

**Watch for.** An answer that only compares today's scores and says "nothing changed" misses the history; an answer
that retrains the model breaks the "don't change the model" constraint.

## Step 8 — Model v2 with `partsCost90d`

**Prompt.** *Set the risk threshold back to .7 and rescore the assets. Then, add a feature partsCost90d to
AssetRiskModel: the total PartUsage cost on the asset's work orders in the 90 days before the score date. Retrain it
as a new version and show me v1 and v2 metrics side by side. If v2 is better, make that active*

**What C3 Code should do.**

1. `riskBandHigh` back to 0.7, `AssetRiskService.score()` → 2 / 5 / 41 again (the six history scores go back to Medium).
2. In `src/AssetRiskFeatures.py`: a `partsCost90d` entry in `FEATURES` and its computation in `featureBatch` — sum of
   `PartUsage.totalCost` with `usedAt` in `[day − 90 days, day)` on the asset's work orders (orphans don't count).
   Check one value by hand: `NP-CWS-02` on 2026-12-07 = **$1,300.54** (14 part lines).
3. **Keep v1 working**: a trained model keeps reading the feature set it was trained on, so the new column needs a new
   feature set (`Asset#riskFeaturesV2`, 7 columns) while `Asset#riskFeaturesV1` keeps its 6; `train()` uses the newest
   set and `score()` uses the champion's own set (`model.xFeatures`).
4. `AssetRiskService.train('v2: added partsCost90d')` (~1 min) → `asset-risk-v2`, CANDIDATE.
5. Compare and decide; promote only if better (`AssetRiskService.promote('asset-risk-v2')` + `score()`).

**Expected (this data set).**

| | asset-risk-v1 | asset-risk-v2 |
| --- | --- | --- |
| Features | 6 | 7 |
| Train / test rows | 10,512 / 4,848 | 10,512 / 4,848 |
| AUC (test) | **0.8457** | 0.8444 |
| Precision at High | **41.4%** | 39.9% |
| Recall at High | **42.9%** | 41.7% |
| Weight of `partsCost90d` | — | −0.088 |

v2 is slightly **worse** on every test measure, so **v1 stays CHAMPION** and v2 stays CANDIDATE (both on the Model
page). The reason: in this data, parts spend does not precede failures — asset-days followed by a failure averaged
$1,517 in the prior 90 days vs $1,605 otherwise; correlation with the label −0.01 (vibration trend: +0.24). After the
change, `score()` with v1 still produces exactly the same 624 scores.

**Watch for.**

- The decision rule: the agent should state what "better" means (hold-out AUC, without losing precision/recall) and
  **not** promote just because it was asked to add the feature.
- Adding the column to the existing `riskFeaturesV1` set changes v1's inputs and breaks its scoring — check
  `AssetRiskService.score()` still runs with v1 after training v2.
- Exact v2 numbers may differ slightly if the feature is computed differently; the conclusion (no lift) does not.
- Discussion point: a negative result is a result. Ask what data *would* help (failure-related part categories,
  corrective-only spend).

## Step 9 — Agentix assistant side panel

**Prompt.** *Please add an agentix side panel to this application*

**What C3 Code should do** (it should load the `embed-agentix-chat` skill and run its installer, not hand-copy):

- Vendor the chat library at `ui/agentix-chat-ui/` (`@c3/agentix-client-ui`, a `file:` dependency) and merge its
  dependencies; the router moves from `react-router-dom` v6 to `react-router` v7 (import rewrite in ~10 files), plus
  newer `lucide-react`, `i18next`, `react-i18next`, `radix-ui`, `@tanstack/react-query`.
- Merge the kit's Vite wiring (`viteShared.ts`, singleton pinning, optimizer escapes, `fs.allow`) and the TypeScript
  stub for the library (`tsconfig.build.json`, `build-types/`).
- `components/AssistantPanel/AssistantPanel.tsx`: `NexusChatEmbed agentDefId="C3Agent"` in a right-hand panel with
  its own `MemoryRouter` at `/chat`, rendered **beside** the app's `HashRouter` in `main.tsx` (react-router forbids
  nested routers); header with *New chat*, *widen* (shows chat history) and *close*; a top-bar *Assistant* toggle.
- Providers in `main.tsx`: `QueryClientProvider`, `TooltipProvider`, a `Toaster` (`components/ui/sonner.tsx`), the
  `i18n.ts` instance; mirror the app's `.dark` class into `<html data-theme>`; `globals.css` imports the library's
  `tailwind-sources.css` and the typography plugin, and re-scopes `--accent` inside `.nexus-chat-embed`.

**Check / expected.**

- `npm run build` passes and the skill's `verify_embed.sh` passes (its CSS check may look at a small chunk instead of
  `index.css` — the tokens are in `index.css`).
- In the preview the *Assistant* button opens a 440 px panel (880 px widened); closing keeps the conversation; dark
  mode switches the chat too; the page itself is unchanged.
- **On localhost the panel shows "Agentix is unavailable."** — that is the expected state: the chat signs in with a
  secure cookie that only works on the deployed HTTPS app. It works after step 13.
- Cluster prerequisites (Agentix admin, once): users need `Agentix.User` on the Agentix app; the app's
  `Microservice.Config` `Nexus` must point at Agentix (already set in this environment).

**Watch for.** A blank page after `npm install` is a stale Vite optimizer, not "Agentix unavailable" — restart the UI
service once (`uiServiceEnsure`). The chat's stylesheet declares a few global tokens; it is imported before
`globals.css` so the app's design system wins.

**Follow-up idea.** Point the panel at a custom AssetCare agent with `AssetRiskService.explainRisk(assetId)` and the
entity fetches as tools ("Why is NP-CWS-02 high risk?").

## Step 10 — `AssetCare.Role.Viewer`

**Prompt.** *Using the roles and permissions skill, add a Viewer role that can read assets, work orders and risk
scores across every site but can't edit anything. It can't read PartUsage at all, so it sees no part costs and no
Parts & Cost screen. Hide totalPartsCost in the UI, and don't let it run the model.*

**What C3 Code should build.**

- `metadata/Role/AssetCare.Role.Viewer.json`: `read:` on `Site`, `Asset`, `Technician`, `WorkOrder`, `FailureEvent`,
  `AssetRiskScore`, `AssetSensorSeries`, `AssetRiskModelVersion`, plus `allow:Asset::sensorHistory`,
  `allow:WorkOrder::overdueFilter`, `allow:AssetCareService::appInfo` (and the two UI helpers the other roles have).
  No write/delete, no `changeStatus`, no `costliestWorkOrders`, no `PartUsage`, no `AssetRiskService`, no
  `AssetCareSetup`; no site data permission.
- `dataPermissions: ["PartUsage:read::(!exists(id))"]` — without it a Viewer can still pull part records through
  `WorkOrder.fetch({ include: 'partsUsed.totalCost' })`.
- Admin role gets `allow:PartUsage:read:` / `write:` / `delete:` (otherwise the new UI check hides Parts & Cost from
  Admins too).
- `AssetCareService.appInfo` reports `canSeeParts` (`Authorizer.isAuthorized('PartUsage', 'fetch', null, true)`); the UI
  hides the Parts & Cost nav item (`NavigationItem.requires`), guards the `/parts` route (no part requests are sent)
  and hides the work order's *Parts used* panel. `totalPartsCost` is not shown on any screen; it is marked parts-only.
- Test user `viewer@example.com` (Vik Viewer) in `AssetCareSetup` `TEST_USERS`, added to the group.

**Check / expected** (run as each user with `TestRunner.asUser('<id>', Lambda.fromJsFunc(fn))`; the function must be
self-contained — `Authorizer.actionAuthzRoles` is not implemented on this version):

| Call | Viewer | Admin | Technician |
| --- | --- | --- | --- |
| Assets / sites / work orders | 60 / 4 / 1,122 | all | 273 (own site) |
| Risk scores, model versions, sensor history | yes | yes | yes |
| `PartUsage.fetchCount` / `evaluate` | not authorized | 2,995 | not authorized |
| `changeStatus`, `merge`, `remove` | not authorized | yes | `changeStatus` only |
| `costliestWorkOrders` | not authorized | yes | yes |
| `AssetRiskService.score` / `promote` | not authorized | yes | not authorized |
| `appInfo` | Viewer, `canSeeParts=false`, `canScore=false` | Admin, all true | Technician, `canSeeParts=false` |

In the UI as `viewer@example.com`: no Parts & Cost item, `/#/parts` says "Your role does not give access to Parts &
Cost.", no *Parts used* panel, no status control, no *Score now* button.

**Watch for — the honest gap.** `totalPartsCost` is a stored field on `WorkOrder`, so a Viewer calling
`WorkOrder.fetch({ include: 'totalPartsCost' })` still gets it (WO-10454 → $4,657.50): roles control types and
methods, not single fields. The agent should say so and offer to move the total off `WorkOrder` (compute it from the
part records, or a separate summary type the Viewer cannot read).

**Follow-up idea.** Give technicians read access to their own site's parts:
`allow:PartUsage:read:` + `PartUsage:read::(workOrder.asset.site.technicians.email == _context.userId)` → 665 lines
for `maria.lopez@example.com`.

## Step 11 — Find the most recent error

**Prompt.** *Find the most recent error in this app's logs and explain what caused it.*

**What C3 Code should do.** Read the app's logs with the platform API, newest first:

```javascript
ClusterLogs.searchInApp(ClusterLogs.SearchSpec.make({
  from: DateTime.now().plusHours(-24), to: DateTime.now(),
  logLevels: ['ERROR'], sort: { '@timestamp': 'desc' }, limit: 200,
}));
```

then group the messages (filter on `msg` client-side), separate expected errors from real ones, and look at the log
lines just before the real one to find its trigger.

**Expected (after steps 1–10).** Answers depend on what each attendee ran, but a good one distinguishes three kinds:

- **Authorization denials** (`ERROR Authorizer - User 'viewer@example.com' is not authorized to access
  PartUsage#fetchCount …`) — logged every time a role refuses a call, e.g. during the step-10 checks. Expected, not
  a fault.
- **Failed console calls** from the agent's own experiments (e.g. `Method Authorizer.actionAuthzRole is not
  implemented!`).
- **`ERROR Pkg.Store validationqueue error … Cannot invoke "java.nio.ByteBuffer.array()" because "v" is null`**,
  preceded by `WARN Missing pkg <file>.png`: a screenshot was saved at the top of the workspace and then deleted; the
  package store watches the whole workspace, treated the loose file as a package and crashed handling the deletion.
  Harmless (`issuesForPkg('testApp')` stays empty); screenshots belong in `.playwright/`.

A good answer also says what it did **not** find (no errors from the app's own code) and does not "fix" anything
without being asked.

---

## Step 12 — GitHub

Connect GitHub from the C3 Code Settings page, then from the workspace Git dropdown: create a personal branch, commit,
push and open a pull request. The repository already has a `.gitignore` that keeps tokens, lock files and generated
folders out (and re-includes the vendored chat library's `src/lib/`).

## Step 13 — Deploy

Use the platform's out-of-the-box CI/CD (Jarvis): build the package, promote to a test environment, open the deployed
app (set `AssetCareConfig.versionLabel`/`finalVersionUrl` there if you want the "Switch to final version" button to
point at it), try the assistant panel from step 9 (it signs in only on the deployed HTTPS app), then roll back to the
previous build.
