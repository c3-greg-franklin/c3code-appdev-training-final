"""
Python implementation of AssetRiskFeatures: the risk model's feature definitions.

Read top to bottom: FEATURES is the list of model inputs, _sensor_frame() evaluates the metric-backed features,
_asset_frame() adds the asset/maintenance features, _parts_cost_frame() adds the parts cost, featureBatch() glues
them together for the feature store and labelBatch() builds the target.

Feature sets are versioned (FEATURE_SETS): a trained model reads the feature set it was trained on, so a set's column
list never changes once a model uses it. To add a feature: add an entry to FEATURES, compute the column in
featureBatch(), add a new FEATURE_SETS entry with the new list, retrain with AssetRiskService.train().
"""
import numpy as np
import pandas as pd

# ---------------------------------------------------------------------------------------------------------------------
# FEATURES — the one place the features are defined. Order = column order in the feature sets.
#   name      : column name in the feature sets
#   metric    : CompoundMetric evaluated through Asset.evalMetrics, or None for a non-metric feature
#   label     : sentence template for AssetRiskScore.topDrivers ({value} is the feature value)
# ---------------------------------------------------------------------------------------------------------------------
FEATURES = [
    {"name": "avgVibration7d", "metric": "AverageVibration7d",
     "label": "Average vibration {value:.2f} mm/s over the last 7 days"},
    {"name": "vibrationTrend", "metric": "VibrationTrend",
     "label": "Vibration trend {value:.2f}x the 30-day average"},
    {"name": "temperatureRise", "metric": "TemperatureRise",
     "label": "Peak temperature {value:.1f} °C above the 30-day average"},
    {"name": "pressureStdDev7d", "metric": "PressureStdDev7d",
     "label": "Pressure instability {value:.3f} bar (7-day std-dev)"},
    {"name": "assetAgeYears", "metric": None,
     "label": "Asset age {value:.1f} years"},
    {"name": "daysSincePreventive", "metric": None,
     "label": "{value:.0f} days since the last preventive maintenance"},
    {"name": "partsCost90d", "metric": None,
     "label": "Parts cost ${value:,.0f} on its work orders in the last 90 days"},
]
_NAMES = [f["name"] for f in FEATURES]

# ---------------------------------------------------------------------------------------------------------------------
# FEATURE_SETS — one entry per model input version, oldest first. The last one is what AssetRiskService.train() uses.
# Never edit the column list of a set a trained model uses (asset-risk-v1 reads riskFeaturesV1); add a new set instead.
# ---------------------------------------------------------------------------------------------------------------------
FEATURE_SETS = [
    {"name": "riskFeaturesV1", "features": _NAMES[:6]},
    {"name": "riskFeaturesV2", "features": _NAMES[:7]},
]
CURRENT_FEATURE_SET = FEATURE_SETS[-1]
# An asset with no readings in the 7 days before a day was down: avgVibration7d is null and the day gets no row.
ACTIVITY_FEATURE = "avgVibration7d"
# Days to report when an asset has never had a completed preventive work order before the row's day.
NO_PREVENTIVE_DAYS = 365.0
# partsCost90d sums PartUsage.totalCost with usedAt in [day - 90 days, day): strictly before the row's day.
PARTS_COST_WINDOW_DAYS = 90
LABEL_HORIZON_DAYS = 14
LABEL_SET_ID = "Asset#riskLabelV1"
LABEL_COLUMN = "failsWithin14d"


def featureNames(cls):
    return list(CURRENT_FEATURE_SET["features"])


def featureSetName(cls):
    return CURRENT_FEATURE_SET["name"]


def _columns_for(fs):
    """Feature columns of the feature set being evaluated, in FEATURES order (current set when unknown)."""
    if fs is not None and fs.columns:
        wanted = set(fs.columns.keys())
        return [n for n in _NAMES if n in wanted]
    return list(CURRENT_FEATURE_SET["features"])


def describeFeature(cls, feature, value):
    for f in FEATURES:
        if f["name"] == feature:
            return f["label"].format(value=value if value is not None else float("nan"))
    return f"{feature} = {value}"


# ---------------------------------------------------------------------------------------------------------------------
# Feature computation
# ---------------------------------------------------------------------------------------------------------------------
def _naive(value):
    """A C3 DateTime (or ISO string) as a tz-naive UTC pandas Timestamp."""
    ts = pd.Timestamp(value.toString() if hasattr(value, "toString") else value)
    return ts.tz_convert(None) if ts.tzinfo is not None else ts


def _day_range(spec):
    """Start/end of the requested range as pandas timestamps (UTC, midnight), end exclusive."""
    start = _naive(spec.start) if spec is not None and spec.start is not None else pd.Timestamp("2026-01-07")
    end = _naive(spec.end) if spec is not None and spec.end is not None else _naive(c3.AssetCareConfig.inst().configValue("dataAsOf").plusDays(1))
    return start.normalize(), end.normalize()


def _sensor_frame(asset_ids, start, end):
    """One row per (asset, day) with the metric-backed features, evaluated with Asset.evalMetrics (DAY interval)."""
    metrics = [f["metric"] for f in FEATURES if f["metric"]]
    result = c3.Asset.evalMetrics(c3.EvalMetricsSpec(
        ids=list(asset_ids),
        expressions=metrics,
        start=start.strftime("%Y-%m-%dT%H:%M:%SZ"),
        end=end.strftime("%Y-%m-%dT%H:%M:%SZ"),
        interval="DAY",
    ))
    frames = []
    for asset_id in asset_ids:
        columns = {}
        for metric in metrics:
            ts = result.timeseries(metric, asset_id)
            if ts is None or ts.count() == 0:
                continue
            values = list(ts.data())
            missing = ts.missing()
            if missing:
                values = [None if m else v for v, m in zip(values, missing)]
            columns[metric] = values
        if not columns:
            continue
        n = max(len(v) for v in columns.values())
        frame = pd.DataFrame({k: v + [None] * (n - len(v)) for k, v in columns.items()})
        frame["timestamp"] = pd.date_range(start, periods=n, freq="D")
        frame["subject"] = asset_id
        frames.append(frame)
    if not frames:
        return pd.DataFrame(columns=["subject", "timestamp"] + metrics)
    df = pd.concat(frames, ignore_index=True)
    rename = {f["metric"]: f["name"] for f in FEATURES if f["metric"]}
    df = df.rename(columns=rename)
    # No readings in the previous 7 days means the asset was down: drop the day (both x and y use this rule).
    return df[df[ACTIVITY_FEATURE].notna()]


def _asset_frame(df, asset_ids):
    """Adds assetAgeYears and daysSincePreventive to a frame with subject/timestamp columns."""
    assets = c3.Asset.fetch({"filter": c3.Filter.intersects("id", list(asset_ids)), "include": "id, installDate", "limit": -1}).objs or []
    install = {a.id: _naive(a.installDate) if a.installDate else pd.NaT for a in assets}
    df["assetAgeYears"] = [((ts - install.get(s)).days / 365.25) if s in install and pd.notna(install.get(s)) else None
                           for s, ts in zip(df["subject"], df["timestamp"])]

    done_pm = c3.WorkOrder.fetch({
        "filter": c3.Filter.intersects("asset.id", list(asset_ids)).and_(c3.Filter.eq("workType", "Preventive")).and_(c3.Filter.eq("status", "Done")),
        "include": "asset.id, closedAt", "limit": -1}).objs or []
    pm = pd.DataFrame([{"subject": w.asset.id, "closedAt": _naive(w.closedAt)} for w in done_pm if w.closedAt])
    if pm.empty:
        df["daysSincePreventive"] = NO_PREVENTIVE_DAYS
        return df
    pm = pm.sort_values("closedAt")
    df = df.sort_values("timestamp")
    merged = pd.merge_asof(df, pm, left_on="timestamp", right_on="closedAt", by="subject", direction="backward", allow_exact_matches=False)
    days = (merged["timestamp"] - merged["closedAt"]).dt.total_seconds() / 86400.0
    merged["daysSincePreventive"] = days.fillna(NO_PREVENTIVE_DAYS).clip(upper=NO_PREVENTIVE_DAYS)
    return merged.drop(columns=["closedAt"])


def _parts_cost_frame(df, asset_ids):
    """Adds partsCost90d: total PartUsage cost on the asset's work orders in the 90 days before each row's day."""
    used = {}
    spec = {"filter": c3.Filter.intersects("workOrder.asset.id", list(asset_ids)).and_("exists(usedAt) && exists(totalCost)"),
            "include": "workOrder.asset.id, usedAt, totalCost"}
    for p in c3.PartUsage.fetchObjStream(spec):
        used.setdefault(p.workOrder.asset.id, []).append((_naive(p.usedAt), float(p.totalCost)))
    # Per asset: sorted usage times and a cumulative cost with a leading 0, so a window sum is two lookups.
    lookup = {}
    for subject, items in used.items():
        items.sort(key=lambda t: t[0])
        times = np.array([t for t, _ in items], dtype="datetime64[ns]")
        lookup[subject] = (times, np.concatenate([[0.0], np.cumsum([c for _, c in items])]))
    window = np.timedelta64(PARTS_COST_WINDOW_DAYS, "D")
    totals = []
    for subject, ts in zip(df["subject"], df["timestamp"]):
        if subject not in lookup:
            totals.append(0.0)
            continue
        times, cum = lookup[subject]
        day = np.datetime64(ts, "ns")
        lo = np.searchsorted(times, day - window, side="left")
        hi = np.searchsorted(times, day, side="left")
        totals.append(float(cum[hi] - cum[lo]))
    df["partsCost90d"] = totals
    return df


def _finish(df, columns):
    """Orders rows and columns the way the feature store wants them."""
    df = df.sort_values(["subject", "timestamp"]).reset_index(drop=True)
    df = df[["subject", "timestamp"] + columns]
    for col in columns:
        df[col] = pd.to_numeric(df[col], errors="coerce").astype("float64")
    return df


def featureBatch(cls, subjects, spec, fs):
    start, end = _day_range(spec)
    asset_ids = [s.id for s in subjects]
    df = _sensor_frame(asset_ids, start, end)
    names = _columns_for(fs)
    if not df.empty:
        df = _asset_frame(df, asset_ids)
        if "partsCost90d" in names:
            df = _parts_cost_frame(df, asset_ids)
    df = _finish(df, names).dropna(subset=names)
    return c3.Feature.CustomMaterializationResult(data=c3.Data.from_pandas(df))


def labelBatch(cls, subjects, spec, fs):
    start, end = _day_range(spec)
    asset_ids = [s.id for s in subjects]
    df = _sensor_frame(asset_ids, start, end)[["subject", "timestamp"]] if subjects else pd.DataFrame(columns=["subject", "timestamp"])
    failures = c3.FailureEvent.fetch({"filter": c3.Filter.intersects("asset.id", list(asset_ids)), "include": "asset.id, failedAt", "limit": -1}).objs or []
    by_asset = {}
    for f in failures:
        by_asset.setdefault(f.asset.id, []).append(_naive(f.failedAt))
    horizon = pd.Timedelta(days=LABEL_HORIZON_DAYS)
    df[LABEL_COLUMN] = [
        1.0 if any(ts < failed_at <= ts + horizon for failed_at in by_asset.get(subject, [])) else 0.0
        for subject, ts in zip(df["subject"], df["timestamp"])
    ]
    df = _finish(df, [LABEL_COLUMN])
    return c3.Feature.CustomMaterializationResult(data=c3.Data.from_pandas(df))


def ensureFeatureSets(cls):
    """The Feature.Sets are platform records; their srcBatch lambdas just call the two methods above."""
    ids = []
    for spec in FEATURE_SETS:
        columns = {"subject": "string", "timestamp": "datetime"}
        for name in spec["features"]:
            columns[name] = "double"
        fs_id = "Asset#" + spec["name"]
        c3.Feature.Set.make({
            "id": fs_id, "name": spec["name"], "subjectType": c3.Asset,
            "summary": "Daily inputs of the AssetRiskModel: " + ", ".join(spec["features"]),
            "columns": columns, "interval": "DAY", "doNotMaterialize": True,
            "srcBatch": c3.Lambda.fromPySrc("lambda subjects, spec, fs: c3.AssetRiskFeatures.featureBatch(subjects, spec, fs)"),
        }).upsert()
        ids.append(fs_id)
    c3.Feature.Set.make({
        "id": LABEL_SET_ID, "name": "riskLabelV1", "subjectType": c3.Asset,
        "summary": "Daily target of the AssetRiskModel: 1 when the asset fails within the next 14 days",
        "columns": {"subject": "string", "timestamp": "datetime", LABEL_COLUMN: "double"}, "interval": "DAY", "doNotMaterialize": True,
        "srcBatch": c3.Lambda.fromPySrc("lambda subjects, spec, fs: c3.AssetRiskFeatures.labelBatch(subjects, spec, fs)"),
    }).upsert()
    return ids + [LABEL_SET_ID]
