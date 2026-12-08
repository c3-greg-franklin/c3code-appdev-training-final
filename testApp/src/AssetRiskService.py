"""
Python implementation of AssetRiskService: train / promote / score the asset risk model with platform ML types.

Read train() first: it is the whole model lifecycle in one function. score() is what the daily CronJob and the
"Score now" button call. Heavy libraries (scikit-learn) are imported inside the methods that need them, so only
those methods have to claim the py-sklearn_312 runtime.
"""
import math
import pandas as pd

PROJECT_ID = "AssetRiskModel"
MODEL_ID_PREFIX = "asset-risk-v"
EQUIPMENT_FILTER = "exists(parent)"           # systems have no readings and are not scored
TRAIN_START = "2026-01-07T00:00:00Z"          # first training day (needs 30 days of readings before it)
HOLDOUT_START = "2026-08-14T00:00:00Z"        # rows from here on are the hold-out set
TRAIN_END = "2026-11-23T00:00:00Z"            # last labelled day is 2026-11-22 (its 14-day window ends 2026-12-06)
HISTORY_WEEKS = 12                            # weekly score history kept for the charts
TOP_DRIVERS = 3


# ---------------------------------------------------------------------------------------------------------------------
# train
# ---------------------------------------------------------------------------------------------------------------------
def train(cls, notes=None):
    from sklearn.preprocessing import StandardScaler
    from sklearn.linear_model import LogisticRegression
    from sklearn.metrics import roc_auc_score, precision_score, recall_score

    log = c3.log()
    feature_names = list(c3.AssetRiskFeatures.featureNames())
    c3.AssetRiskFeatures.ensureFeatureSets()
    project = _ensure_project()
    fs_x = c3.Feature.Set.forName(subjectType=c3.Asset, name=c3.AssetRiskFeatures.featureSetName(), include="this", failIfMissing=True)
    fs_y = c3.Feature.Set.forName(subjectType=c3.Asset, name="riskLabelV1", include="this", failIfMissing=True)

    # 1. Author the pipeline: standardize the features, then a balanced logistic regression that outputs probabilities.
    mla = c3.MlPipeline.Authoring
    scaler = c3.MlPipe.convert(StandardScaler(), spec=c3.SklearnLikeConvertSpec(keepInputColumnIndices=True, name="scaler"))
    classifier = c3.MlPipe.convert(LogisticRegression(class_weight="balanced", max_iter=1000),
                                   spec=c3.SklearnLikeConvertSpec(processFunc="predict_proba", name="classifier"))
    x_in, y_in = mla.var(), mla.var()
    prediction = classifier(scaler(x_in), y_in)
    pipeline = mla.pipeline(x={"features": x_in}, y={"target": y_in}, out={"prediction": prediction})

    # 2. Register the next version as a create-only MlModel on the project, wired to the two feature sets.
    version_number = _next_version_number()
    model_id = f"{MODEL_ID_PREFIX}{version_number}"
    model = c3.MlModel(id=model_id, name=model_id, pipeline=pipeline, project=project,
                       xFeatures={"features": fs_x}, yFeatures={"target": fs_y}).create()
    log.info("Training {} on rows {} .. {}", model_id, TRAIN_START, HOLDOUT_START)

    # 3. Train: the platform evaluates both feature sets for the equipment assets over the window and fits the pipeline.
    trained = model.train(subjectFilter=EQUIPMENT_FILTER, start=TRAIN_START, end=HOLDOUT_START).result()

    # 4. Hold-out metrics: predictions for the later rows against the real labels.
    predictions = _predict(trained, HOLDOUT_START, TRAIN_END)
    labels = c3.Asset.evalFeatureSetBatch(filter=EQUIPMENT_FILTER, featureSet=fs_y, skipMaterialized=True,
                                          start=HOLDOUT_START, end=TRAIN_END).to_pandas()
    labels["timestamp"] = pd.to_datetime(labels["timestamp"]).dt.tz_localize(None)
    holdout = predictions.merge(labels, on=["subject", "timestamp"], how="inner")
    high = float(c3.AssetCareConfig.inst().configValue("riskBandHigh"))
    y_true = holdout["failsWithin14d"].astype(int)
    y_pred_high = (holdout["risk"] >= high).astype(int)
    auc = float(roc_auc_score(y_true, holdout["risk"])) if y_true.nunique() > 1 else None
    precision = float(precision_score(y_true, y_pred_high, zero_division=0))
    recall = float(recall_score(y_true, y_pred_high, zero_division=0))
    training_rows = int(c3.Asset.evalFeatureSetBatch(filter=EQUIPMENT_FILTER, featureSet=fs_x, skipMaterialized=True,
                                                     start=TRAIN_START, end=HOLDOUT_START).to_pandas().shape[0])
    log.info("{}: AUC {} precision@High {} recall@High {} on {} hold-out rows", model_id, auc, precision, recall, len(holdout))

    # 5. Deploy to the equipment assets: the route starts as CANDIDATE; promote() makes it CHAMPION.
    trained.deploy(c3.MlModel.DeploySpec(subjectFilter=EQUIPMENT_FILTER))

    # 6. Record the version card the Model page reads (coefficients come straight from the trained pipes).
    coef, intercept, means, scales = _fitted_parameters(trained, feature_names)
    card = c3.AssetRiskModelVersion(
        id=model_id, name=model_id, versionNumber=version_number, model=trained,
        featureNames=feature_names,
        trainStart=TRAIN_START, trainEnd=HOLDOUT_START, holdoutEnd=TRAIN_END,
        trainingRows=training_rows, holdoutRows=int(len(holdout)),
        auc=auc, precisionAtHigh=precision, recallAtHigh=recall,
        coefficients=coef, intercept=intercept, scalerMeans=means, scalerScales=scales,
        trainedAt=c3.DateTime.now(), routeStatus="CANDIDATE", notes=notes,
    ).upsert()
    return c3.AssetRiskModelVersion.get(card.id)


def _ensure_project():
    existing = c3.MlProject.fetch({"filter": c3.Filter.eq("id", PROJECT_ID)}).objs
    if existing:
        return existing[0]
    return c3.MlProject(id=PROJECT_ID, name=PROJECT_ID, subjectType=c3.Asset,
                        router=c3.MlModel.RuleRouter(), targetTypes=[c3.AssetRiskScore]).upsert()


def _next_version_number():
    cards = c3.AssetRiskModelVersion.fetch({"include": "versionNumber", "order": "descending(versionNumber)", "limit": 1}).objs
    return (cards[0].versionNumber + 1) if cards else 1


def _predict(model, start, end):
    """Runs the trained model for the equipment assets and returns a frame subject / timestamp / risk."""
    result = model.process(subjectFilter=EQUIPMENT_FILTER, start=start, end=end).result()
    proba = result.field("prediction").to_pandas().reset_index()
    proba.columns = [str(c) for c in proba.columns]
    proba["timestamp"] = pd.to_datetime(proba["timestamp"]).dt.tz_localize(None)
    return proba.rename(columns={"1": "risk"})[["subject", "timestamp", "risk"]]


def _fitted_parameters(model, feature_names):
    """Coefficients, intercept and scaler statistics of the trained pipes, keyed by feature name."""
    pipeline = model.pipeline
    classifier = pipeline.pipeAt("classifier").nativeModel()
    scaler = pipeline.pipeAt("scaler").nativeModel()
    coef = {name: float(v) for name, v in zip(feature_names, classifier.coef_[0])}
    means = {name: float(v) for name, v in zip(feature_names, scaler.mean_)}
    scales = {name: float(v) for name, v in zip(feature_names, scaler.scale_)}
    return coef, float(classifier.intercept_[0]), means, scales


# ---------------------------------------------------------------------------------------------------------------------
# promote
# ---------------------------------------------------------------------------------------------------------------------
def promote(cls, versionId):
    # MlModel.train() returns a *trained* MlModel (a new record with a generated id) and deploy() routes point at
    # that trained record; the version card keeps the link (card.model), so routes are matched through it.
    card = c3.AssetRiskModelVersion.get(versionId, "id, model.id")
    if card is None or card.model is None:
        raise ValueError(f"No model version '{versionId}'. Run AssetRiskService.train first.")
    routes = c3.MlModel.Route.fetch({"filter": c3.Filter.eq("project.id", PROJECT_ID), "include": "id, model.id, status"}).objs or []
    champion_found = False
    for route in routes:
        if route.model.id == card.model.id:
            route.updateStatus("CHAMPION")
            champion_found = True
        elif route.status is None or route.status.label != "RETIRED":
            route.updateStatus("RETIRED")
    if not champion_found:
        raise ValueError(f"No deployment route found for model version '{versionId}'. Run AssetRiskService.train first.")
    # Mirror the route labels onto the version cards so the Model page needs a single fetch.
    for card in c3.AssetRiskModelVersion.fetch({"include": "id, routeStatus"}).objs or []:
        label = "CHAMPION" if card.id == versionId else "RETIRED"
        if card.routeStatus != label:
            c3.AssetRiskModelVersion.make({"id": card.id, "routeStatus": label}).merge()
    return c3.AssetRiskModelVersion.get(versionId)


# ---------------------------------------------------------------------------------------------------------------------
# score
# ---------------------------------------------------------------------------------------------------------------------
def score(cls):
    log = c3.log()
    config = c3.AssetCareConfig.inst()
    data_as_of = config.configValue("dataAsOf")
    high, medium = float(config.configValue("riskBandHigh")), float(config.configValue("riskBandMedium"))

    card = _champion_card()
    model = c3.MlModel.get(card.model.id)
    feature_names = list(card.featureNames)

    # One pass over the last 12 weeks: the model computes features and probabilities for every day in the window,
    # we keep the weekly dates (dataAsOf, dataAsOf - 7d, ... - 84d).
    as_of = pd.Timestamp(data_as_of.toString()).tz_convert(None).normalize()
    wanted = {as_of - pd.Timedelta(days=7 * k) for k in range(HISTORY_WEEKS + 1)}
    start = (as_of - pd.Timedelta(days=7 * HISTORY_WEEKS)).strftime("%Y-%m-%dT%H:%M:%SZ")
    end = (as_of + pd.Timedelta(days=1)).strftime("%Y-%m-%dT%H:%M:%SZ")
    predictions = _predict(model, start, end)
    # The feature set the champion was trained on (asset-risk-v1 reads riskFeaturesV1, later versions newer sets).
    fs_x = c3.Feature.Set.get(model.xFeatures["features"].id, "this")
    features = c3.Asset.evalFeatureSetBatch(filter=EQUIPMENT_FILTER, featureSet=fs_x, skipMaterialized=True, start=start, end=end).to_pandas()
    features["timestamp"] = pd.to_datetime(features["timestamp"]).dt.tz_localize(None)
    rows = predictions.merge(features, on=["subject", "timestamp"], how="inner")
    rows = rows[rows["timestamp"].isin(wanted)]

    coef, means, scales = card.coefficients, card.scalerMeans, card.scalerScales
    scores = []
    for row in rows.itertuples(index=False):
        values = {name: float(getattr(row, name)) for name in feature_names}
        # A driver's push on the log-odds is its coefficient times its standardized value; exact for this model.
        contributions = {name: coef[name] * (values[name] - means[name]) / (scales[name] or 1.0) for name in feature_names}
        top = sorted(contributions, key=lambda n: contributions[n], reverse=True)[:TOP_DRIVERS]
        risk = float(row.risk)
        scores.append(c3.AssetRiskScore.make({
            "id": f"{row.subject}-{row.timestamp.strftime('%Y%m%d')}",
            "asset": {"id": row.subject},
            "scoreDate": row.timestamp.strftime("%Y-%m-%dT00:00:00Z"),
            "risk": risk,
            "riskBand": _band(risk, high, medium),
            "modelVersion": card.id,
            "topDrivers": [c3.AssetRiskFeatures.describeFeature(name, values[name]) for name in top],
            "features": values,
        }))
    c3.AssetRiskScore.upsertBatch(scores)

    # Point every scored asset at its current score so lists need no join.
    current = [s for s in scores if s.id.endswith(as_of.strftime("%Y%m%d"))]
    c3.Asset.mergeBatch([c3.Asset.make({"id": s.asset.id, "latestRiskScore": {"id": s.id}}) for s in current])
    now = c3.DateTime.now()
    c3.AssetRiskModelVersion.make({"id": card.id, "lastScoredAt": now}).merge()
    bands = [s.riskBand for s in current]
    log.info("{} scored {} assets as of {}: {} High, {} Medium, {} Low", card.id, len(current), as_of, bands.count("High"), bands.count("Medium"), bands.count("Low"))
    return c3.AssetRiskService.ScoreResult(
        modelVersion=card.id, scoreDate=data_as_of, scoredAssets=len(current), rowsWritten=len(scores),
        highCount=bands.count("High"), mediumCount=bands.count("Medium"), lowCount=bands.count("Low"), scoredAt=now,
    )


def _champion_card():
    cards = c3.AssetRiskModelVersion.fetch({"filter": c3.Filter.eq("routeStatus", "CHAMPION"),
                                            "include": "id, model.id, featureNames, coefficients, scalerMeans, scalerScales", "limit": 1}).objs
    if not cards:
        raise ValueError("No CHAMPION model version. Run AssetRiskService.train() and AssetRiskService.promote(versionId) first.")
    return cards[0]


def _band(risk, high, medium):
    if risk >= high:
        return "High"
    if risk >= medium:
        return "Medium"
    return "Low"


# ---------------------------------------------------------------------------------------------------------------------
# explainRisk
# ---------------------------------------------------------------------------------------------------------------------
def explainRisk(cls, assetId):
    asset = c3.Asset.fetch({"filter": c3.Filter.eq("id", assetId),
                            "include": "id, name, site.name, latestRiskScore.risk, latestRiskScore.riskBand, latestRiskScore.scoreDate, latestRiskScore.topDrivers, latestRiskScore.modelVersion"}).objs
    if not asset:
        return f"There is no asset with id {assetId}."
    a = asset[0]
    s = a.latestRiskScore
    if s is None or s.risk is None:
        return f"{a.name} ({a.id}) at {a.site.name if a.site else 'an unknown site'} has no risk score yet."
    drivers = "; ".join(s.topDrivers) if s.topDrivers else "no drivers recorded"
    return (f"{a.name} ({a.id}) at {a.site.name} is {s.riskBand} risk: a {round(s.risk * 100)}% chance of failing in the "
            f"next 14 days as of {s.scoreDate.toString()[:10]}, scored by {s.modelVersion}. Main drivers: {drivers}.")
