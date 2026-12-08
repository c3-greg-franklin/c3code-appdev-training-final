# AssetCare

AssetCare is a small, complete C3 AI application used in the **C3 Code application-development workshop**. It
monitors equipment at four sites, tracks maintenance work orders and failures, and runs a logistic-regression model
that predicts the chance an asset fails in the next 14 days. Attendees get a copy in their own workspace and extend it
over one day by following [TRAINING.md](TRAINING.md).

Everything is industry neutral and synthetic: no customer names, no real sites.

## What is in the box

| Area | Where | What |
| --- | --- | --- |
| Data model | `src/*.c3typ` | `Site`, `Asset` (mixes `MlSubject`), `Technician`, `WorkOrder`, `FailureEvent`, `AssetSensorSeries` / `AssetSensorReading` (time series on the KV store), `AssetRiskScore`, `AssetRiskModelVersion`, `AssetCareConfig` |
| Data | `data/*` (auto-loaded), `resource/data/*.csv` | 4 sites, 60 assets, 16 technicians, 30 failures, 48 sensor series with 69,774 readings, 1,122 work orders. The `part_usage` table is **not** shipped: attendees load it from Databricks in step 2 |
| Data integration | `src/source/SourceWorkOrder.c3typ`, `metadata/FileSourceSystem`, `metadata/FileSourceCollection`, `metadata/Transform/SourceWorkOrder-WorkOrder.js` | The CMMS work-order CSV loaded through a real pipeline (source type → transform → `WorkOrder`) |
| Metrics | `metadata/SimpleMetric`, `metadata/CompoundMetric` | `AverageVibration`, `AverageTemperature`, `MaxTemperature`, `AveragePressure`, `PressureStdDev` and the rolling-window compound metrics the model uses |
| Model | `src/AssetRiskFeatures.*`, `src/AssetRiskService.*` | Feature sets `Asset#riskFeaturesV1` / `Asset#riskLabelV1`, `MlPipeline` (StandardScaler → LogisticRegression), `MlProject AssetRiskModel`, `MlModel asset-risk-v1` (CHAMPION), daily scoring CronJob |
| Roles | `metadata/Role/AssetCare.Role.Admin.json`, `AssetCare.Role.Technician.json` | Admin: everything. Technician: own site only (row-level `dataPermissions`), may change work-order status |
| Config | `config/AssetCareConfig/AssetCareConfig.json` | `dataAsOf` (the app's "today", 2026-12-07), risk-band thresholds, `versionLabel`, `finalVersionUrl` |
| UI | `ui/react/src` | Dashboard, Assets, Asset page, Work Orders, Work order page, Model page; every screen reads C3 types through `c3Call` |
| Set-up | `src/AssetCareSetup.*` | `AssetCareSetup.run()` loads what the platform does not load by itself and trains the first model |

The repository root is the C3 package `assetCare` (`assetCare.c3pkg.json`).

## How it is built

- **Types** are plain `entity type`s with doc comments on every field; relationships are foreign keys with inverse
  collections (`Site.assets: [Asset](site)`). `Asset.latestRiskScore` is a denormalized pointer kept up to date by the
  scoring step so lists need no join.
- **Time series**: `AssetSensorSeries mixes TimedDataHeader`, `AssetSensorReading mixes TimedDataPoint` stored in the
  key-value store (`@db(datastore='kv', ...)`), normalized to an `HOUR` grid. Metrics are metadata JSON evaluated with
  `Asset.evalMetrics`; the UI gets chart data from `Asset.sensorHistory`.
- **Data integration**: `work_orders.csv` is copied into the `WorkOrdersFeed` inbox and processed; the transform maps
  CMMS codes (`PM/CM/INSP`, `1..4`, `OPEN/INPRG/COMP/CANC`) to readable values. Sensor readings are loaded with
  `createBatch` because KV-store types cannot be seeded from `data/`.
- **Model**: all six features live in one place (`AssetRiskFeatures.py`, `FEATURES`). The sensor features are evaluated
  through the compound metrics; the asset features from the asset and its work orders. Training is `MlModel.train` on
  rows 2026-01-07 → 2026-08-13; hold-out 2026-08-14 → 2026-11-22; v1 reaches AUC ≈ 0.85. Scores are written for
  `dataAsOf` and the 12 weeks before it.
- **Security**: role permissions (`allow:<Type>:<actionGroup>:`) and expression data permissions
  (`Asset:read::(site.technicians.email == _context.userId)`) on the Technician role. The UI reads entity types directly
  so the platform filters every screen; the UI only *hides* controls (`AssetCareService.appInfo` returns capabilities
  computed with `Authorizer.isAuthorized`).
- **"Today"** is `AssetCareConfig.dataAsOf` everywhere (overdue work orders, last-90-days, score date), so counts are
  stable whenever the workshop runs.

## Running it in a fresh workspace

1. Open the workspace. The platform deploys the package and loads `data/` (sites, assets, technicians, failures,
   sensor series headers) automatically — the preview is usually up within about a minute.
2. Run the set-up once (console, or ask C3 Code to run it):

   ```js
   AssetCareSetup.run();
   ```

   It loads the sensor readings (~20 s), runs the work-order pipeline (~1–2 min), normalizes the 48 series (~10 s),
   trains and promotes `asset-risk-v1` and scores every asset (~1.5 min), and creates the preview users. Re-running it is
   harmless: every step skips what already exists.
3. Check: `AssetCareSetup.status()` should report 4 / 60 / 16 / 1122 / 30 / 48 / 69774, 48 normalized series, 48
   assets with a current score and `championVersion: 'asset-risk-v1'`.
4. Open the preview. Dashboard: 2 assets at High risk, 30 open work orders, 18 overdue, 8 failures in the last 90 days.

Frontend checks: `cd ui/react && npm run build` (runs lint, type-check and bundle).

## Restarting the app (back to the training base)

The small circular-arrow icon at the bottom of the left navigation (Admin and workspace owner only) opens
"Are you sure you want to restart the app?". Confirming runs `AssetCareSetup.resetToBase()` in the background
(about two minutes) and reloads the page. It resets **data and model**, not code:

- deletes all records of entity types the training added (any `entity type` in the package that is not part of the base);
- removes records that are not in the base data and reloads sites, assets, technicians, failures, sensor series,
  the 1,122 work orders and the 69,774 sensor readings; re-normalizes the series;
- removes model versions after `asset-risk-v1` (cards, MlModels, routes) and extra `Asset#...` feature sets, makes
  v1 CHAMPION again and rescores (2 High / 5 Medium / 41 Low);
- leaves runtime configuration overrides (for example `finalVersionUrl`) alone.

To start over completely, first reset the **code** to the training base from the C3 Code Git menu (an app cannot
rewrite the workspace files), then press the button. From the console: `AssetCareSetup.startReset()` and
`AssetCareSetup.resetStatus(id)`.

## Previewing as each role

The app runs in DEV mode, so the platform test identity provider is available. `AssetCareSetup.run()` creates two
users with **only** an AssetCare role:

| User | Role | Sees |
| --- | --- | --- |
| `maria.lopez@example.com` | `AssetCare.Role.Technician` (North Plant, Mechanical) | North Plant only; can change work-order status; no Score now |
| `assetcare.admin@example.com` | `AssetCare.Role.Admin` | Everything; Score now button |
| you (workspace owner) | platform admin | Everything |

To switch the browser to one of them, open the **application URL** (the preview URL without the trailing `uiservice/`,
i.e. `https://<cluster>/<env>/<app>/`) followed by the assume-user endpoint, then reload the preview:

```
https://<cluster>/<env>/<app>/testidp/assumeUser/maria.lopez@example.com
https://<cluster>/<env>/<app>/testidp/assumeUser/assetcare.admin@example.com
```

The response sets the session cookie for that user; the header of the app shows who you are
("maria.lopez@example.com · Technician · North Plant"). To come back to yourself, reopen the workspace preview from C3 Code (it re-authenticates you as the
workspace owner); `https://<cluster>/<env>/<app>/testidp/unassumeUser` ends the assumed session too, but the platform
returns an error page for it on this version, so prefer reopening the preview. Server-side you can replay any call as a user with
`TestRunner.asUser('maria.lopez@example.com', function () { return Asset.fetchCount(); })` → `15`.

## Repository layout

```
assetCare.c3pkg.json       the C3 package manifest (the repository root is the package)
src/, metadata/, data/ ...  the package (see table above)
resource/datagen/          the deterministic generator that produced the data files (python3 generate_data.py)
TRAINING.md                the workshop steps with expected answers
README.md                  this file
```
