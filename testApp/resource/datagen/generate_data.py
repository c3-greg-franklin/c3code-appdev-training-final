#!/usr/bin/env python3
"""
Generates the AssetCare base data set (industry neutral, synthetic, deterministic).

Run from the package folder:   python3 resource/datagen/generate_data.py

Writes:
  data/Site/sites.csv                         4 sites
  data/Technician/technicians.csv             16 technicians (4 per site)
  data/Asset/assets.csv                       60 assets: 12 systems + 48 pieces of equipment
  data/FailureEvent/failure_events.csv        30 failures
  data/AssetSensorSeries/sensor_series.csv    48 time series headers (one per equipment asset, interval HOUR)
  resource/data/sensor_readings.csv          ~69.8k readings, every 6 hours, none while an asset is down
                                              (loaded by AssetCareSetup.loadSensorReadings: KV-store types cannot be seeded from data/)
  resource/data/work_orders.csv               1,122 work orders in raw CMMS format (loaded through the DI pipeline)

Everything is "as of" 2026-12-07T00:00Z. Failures are preceded by a vibration ramp, a temperature rise and
unstable pressure of varying strength, so a logistic regression on the 6 base features reaches roughly 0.85 AUC.
The part_usage table is NOT generated here: attendees load it from Databricks in training step 2.
"""
import csv
import math
import os
import random
from datetime import datetime, timedelta

random.seed(20261207)
HERE = os.path.dirname(os.path.abspath(__file__))
PKG = os.path.abspath(os.path.join(HERE, "..", ".."))

DATA_AS_OF = datetime(2026, 12, 7, 0, 0, 0)
READ_START = DATA_AS_OF - timedelta(days=364)           # 2025-12-08 00:00
STEP = timedelta(hours=6)
N_STEPS = 364 * 4                                       # 1456 readings per asset

# ----------------------------------------------------------------------------- sites
SITES = [
    ("NP", "North Plant", "North", "America/Chicago"),
    ("SP", "South Plant", "South", "America/Chicago"),
    ("ET", "East Terminal", "East", "America/New_York"),
    ("WD", "West Depot", "West", "America/Los_Angeles"),
]
SITE_WO_COUNTS = {"NP": 273, "SP": 287, "ET": 273, "WD": 289}   # sums to 1,122

# ----------------------------------------------------------------------------- systems and equipment
SYSTEM_NAMES = {
    "CWS": "Cooling Water System", "PPS": "Process Pump System", "CAS": "Compressed Air System",
    "PGS": "Power Generation System", "MHS": "Material Handling System", "HVS": "HVAC System",
}
SYSTEM_EQUIPMENT = {
    "CWS": ["Pump", "Pump", "Motor", "Motor"],
    "PPS": ["Pump", "Pump", "Pump", "Motor"],
    "CAS": ["Compressor", "Compressor", "Motor", "Motor"],
    "PGS": ["Generator", "Generator", "Motor", "Compressor"],
    "MHS": ["Conveyor", "Conveyor", "Conveyor", "Motor"],
    "HVS": ["HVAC Unit", "HVAC Unit", "HVAC Unit", "Motor"],
}
SITE_SYSTEMS = {"NP": ["CWS", "CAS", "HVS"], "SP": ["PPS", "PGS", "MHS"],
                "ET": ["CWS", "MHS", "CAS"], "WD": ["PPS", "PGS", "HVS"]}
MANUFACTURERS = {
    "Pump": ["Northwind Pumps", "Meridian Flow", "Atlas Hydraulics"],
    "Motor": ["Volta Drives", "Keystone Electric", "Meridian Flow"],
    "Compressor": ["Atlas Hydraulics", "Boreal Air", "Volta Drives"],
    "Generator": ["Keystone Electric", "Summit Power", "Volta Drives"],
    "Conveyor": ["Granite Conveyance", "Northwind Pumps", "Summit Power"],
    "HVAC Unit": ["Boreal Air", "Summit Climate", "Granite Conveyance"],
}
# baseline (temperature °C, vibration mm/s, pressure bar) per equipment type
BASELINE = {
    "Pump": (55.0, 2.6, 6.0), "Motor": (62.0, 1.9, 3.0), "Compressor": (74.0, 3.3, 8.5),
    "Generator": (78.0, 2.3, 4.0), "Conveyor": (41.0, 1.6, 2.0), "HVAC Unit": (31.0, 1.3, 12.0),
}
FAILURE_MODES = {
    "Pump": ["Bearing wear", "Seal leak", "Cavitation damage", "Impeller wear"],
    "Motor": ["Winding overheating", "Bearing wear", "Insulation breakdown"],
    "Compressor": ["Valve failure", "Bearing wear", "Overheating"],
    "Generator": ["Cooling fault", "Bearing wear", "Fuel system fault"],
    "Conveyor": ["Belt misalignment", "Drive bearing wear", "Roller seizure"],
    "HVAC Unit": ["Refrigerant leak", "Compressor overheating", "Fan bearing wear"],
}
SKILL_FOR_TYPE = {"Pump": "Mechanical", "Compressor": "Mechanical", "Conveyor": "Mechanical", "Generator": "Electrical",
                  "Motor": "Electrical", "HVAC Unit": "HVAC", "System": "Instrumentation"}

sites = [{"id": s[0], "name": s[1], "region": s[2], "timezone": s[3]} for s in SITES]

assets = []
equipment = []
for site_id, syscodes in SITE_SYSTEMS.items():
    for syscode in syscodes:
        sys_id = f"{site_id}-{syscode}"
        assets.append({"id": sys_id, "name": f"{dict((s[0], s[1]) for s in SITES)[site_id]} {SYSTEM_NAMES[syscode]}",
                       "assetType": "System", "site": site_id, "parent": "", "manufacturer": "",
                       "installDate": "", "criticality": "High", "status": "Running"})
        for n, etype in enumerate(SYSTEM_EQUIPMENT[syscode], start=1):
            eq_id = f"{sys_id}-{n:02d}"
            age_years = random.choice([2, 3, 4, 5, 6, 7, 8, 9, 11, 13, 15, 18])
            install = DATA_AS_OF - timedelta(days=int(age_years * 365.25 + random.randint(0, 200)))
            eq = {"id": eq_id, "name": f"{SYSTEM_NAMES[syscode].split(' System')[0]} {etype} {n}",
                  "assetType": etype, "site": site_id, "parent": sys_id,
                  "manufacturer": random.choice(MANUFACTURERS[etype]),
                  "installDate": install.strftime("%Y-%m-%dT00:00:00Z"),
                  "criticality": random.choices(["High", "Medium", "Low"], weights=[3, 5, 2])[0],
                  "status": "Running", "_install": install, "_age": (DATA_AS_OF - install).days / 365.25}
            assets.append(eq)
            equipment.append(eq)

# ----------------------------------------------------------------------------- technicians
FIRST = ["Maria", "Daniel", "Priya", "Tom", "Aisha", "Lucas", "Mei", "Jonas", "Elena", "Kwame", "Sofia", "Ravi",
         "Hannah", "Mateo", "Yuki", "Omar"]
LAST = ["Lopez", "Okafor", "Nair", "Becker", "Rahman", "Moreau", "Chen", "Lindqvist", "Petrova", "Mensah", "Rossi",
        "Iyer", "Schmidt", "Alvarez", "Tanaka", "Haddad"]
technicians = []
k = 0
for site_id, _, _, _ in SITES:
    for i, skill in enumerate(["Mechanical", "Electrical", "HVAC", "Instrumentation"], start=1):
        first, last = FIRST[k], LAST[k]
        k += 1
        technicians.append({"id": f"T-{site_id}-{i:02d}", "name": f"{first} {last}",
                            "email": f"{first.lower()}.{last.lower()}@example.com", "skill": skill, "site": site_id})
assert technicians[0]["email"] == "maria.lopez@example.com" and technicians[0]["site"] == "NP"
tech_by_site_skill = {(t["site"], t["skill"]): t["id"] for t in technicians}

# ----------------------------------------------------------------------------- preventive maintenance schedule
# Every piece of equipment gets a PM roughly every 90 days; the gap before a failure is stretched for failing assets.
pm_dates = {}
for eq in equipment:
    offset = random.randint(0, 89)
    dates = []
    d = READ_START + timedelta(days=offset)
    while d < DATA_AS_OF:
        dates.append(d)
        d += timedelta(days=random.randint(80, 100))
    pm_dates[eq["id"]] = dates

# ----------------------------------------------------------------------------- failures
# 30 failures. Older equipment and equipment with a long gap since its last PM fail more often.
def failure_weight(eq):
    return 0.7 + 0.05 * eq["_age"]

failures = []
# WD-PPS-04 is the asset that is Down as of dataAsOf: its failure is on 2026-12-04 and it is still being repaired.
down_asset = next(e for e in equipment if e["id"] == "WD-PPS-04")
down_asset["status"] = "Down"
maint_asset = next(e for e in equipment if e["id"] == "SP-PPS-03")
maint_asset["status"] = "Maintenance"

# Failure days spread over the year: 17 before the hold-out split (2026-08-14), 12 after it, plus WD-PPS-04 on Dec 4.
failure_days = sorted(random.sample(range(40, 249), 17)) + sorted(random.sample(range(250, 353), 12))
candidates = [e for e in equipment if e["id"] != "WD-PPS-04"]
weights = [failure_weight(e) for e in candidates]
chosen = []
for day in failure_days:
    while True:
        eq = random.choices(candidates, weights=weights)[0]
        # at most two failures per asset, at least 60 days apart
        prev = [f for f in chosen if f[0] is eq]
        if len(prev) >= 2 or any(abs(day - p[1]) < 60 for p in prev):
            continue
        chosen.append((eq, day))
        break
fid = 0
precursor = {}   # asset id -> list of (failedAt, strength dict)
for eq, day in chosen + [(down_asset, 362)]:
    fid += 1
    failed_at = READ_START + timedelta(days=day, hours=random.choice([3, 9, 14, 20]), minutes=random.choice([0, 15, 30, 45]))
    if eq is down_asset:
        failed_at = datetime(2026, 12, 4, 7, 20)
    sudden = random.random() < 0.4          # a third of failures come with little warning
    strength = {
        "vib": random.uniform(0.08, 0.2) if sudden else random.uniform(0.35, 1.0),
        "temp": random.uniform(0.5, 2.0) if sudden else random.uniform(4.0, 11.0),
        "pres": random.uniform(0.2, 0.6) if sudden else random.uniform(1.5, 4.0),
        "lead": random.uniform(12, 22),      # days of warning
    }
    precursor.setdefault(eq["id"], []).append((failed_at, strength))
    downtime = random.choice([3.5, 5.0, 7.5, 10.0, 14.0, 22.0, 30.0, 48.0]) if eq is not down_asset else 120.0
    failures.append({"id": f"F-{fid:04d}", "asset": eq["id"], "failedAt": failed_at,
                     "failureMode": random.choice(FAILURE_MODES[eq["assetType"]]),
                     "downtimeHours": downtime, "repairWorkOrder": None})
    # stretch the PM gap before the failure: drop PMs in the 45 days before it
    pm_dates[eq["id"]] = [d for d in pm_dates[eq["id"]] if not (failed_at - timedelta(days=45) <= d <= failed_at)]
failures.sort(key=lambda f: f["failedAt"])
for i, f in enumerate(failures, start=1):
    f["id"] = f"F-{i:04d}"
assert len(failures) == 30

# One asset is visibly heading for a failure that has not happened yet (nothing in failure_events): a strong
# precursor that would peak on 2026-12-13, so the risk model has a clear High-risk asset to show as of dataAsOf.
developing = next(e for e in equipment if e["id"] == "NP-CWS-02")
precursor.setdefault(developing["id"], []).append((datetime(2026, 12, 13, 8, 0), {"vib": 0.9, "temp": 9.0, "pres": 2.5, "lead": 18.0}))

# False alarms: a few mild precursor-like episodes that do not end in a failure
false_alarms = {}
for eq in random.sample([e for e in equipment if e["id"] not in precursor], 14):
    day = random.randint(30, 330)
    false_alarms[eq["id"]] = (READ_START + timedelta(days=day), {"vib": random.uniform(0.3, 0.6), "temp": random.uniform(3.0, 6.0),
                                                                  "pres": random.uniform(0.8, 1.6), "lead": 10.0})

# ----------------------------------------------------------------------------- sensor readings
def down_windows(asset_id):
    wins = []
    for f in failures:
        if f["asset"] == asset_id:
            wins.append((f["failedAt"], f["failedAt"] + timedelta(hours=f["downtimeHours"])))
    return wins

readings = []
series = []
for eq in equipment:
    base_t, base_v, base_p = BASELINE[eq["assetType"]]
    # each asset has its own slightly different baseline, and older assets vibrate a bit more
    base_t += random.uniform(-3, 3)
    base_v *= random.uniform(0.85, 1.15) * (1 + 0.012 * eq["_age"])
    base_p *= random.uniform(0.95, 1.05)
    series.append({"id": f"{eq['id']}-sensors", "name": f"{eq['name']} sensors", "asset": eq["id"], "interval": "HOUR"})
    wins = down_windows(eq["id"])
    pre = precursor.get(eq["id"], [])
    fa = false_alarms.get(eq["id"])
    for i in range(N_STEPS):
        t = READ_START + i * STEP
        if any(a <= t < b for a, b in wins):
            continue                                   # no readings while the asset is down
        season = 4.0 * math.sin(2 * math.pi * ((t - datetime(2026, 1, 1)).days - 100) / 365.0)
        diurnal = 1.5 * math.sin(2 * math.pi * t.hour / 24.0)
        vib_mult, temp_add, pres_mult = 1.0, 0.0, 1.0
        for failed_at, s in pre:
            lead = timedelta(days=s["lead"])
            if failed_at - lead <= t < failed_at:
                p = (t - (failed_at - lead)) / lead
                vib_mult *= 1 + s["vib"] * p ** 2
                temp_add += s["temp"] * p ** 1.5
                pres_mult *= 1 + s["pres"] * p
        if fa:
            fa_start, s = fa
            lead = timedelta(days=s["lead"])
            if fa_start <= t < fa_start + lead:
                p = 1 - abs((t - fa_start) / lead - 0.5) * 2    # rises then falls
                vib_mult *= 1 + s["vib"] * p
                temp_add += s["temp"] * p
                pres_mult *= 1 + s["pres"] * p
        temperature = base_t + season + diurnal + temp_add + random.gauss(0, 1.2)
        vibration = max(0.2, base_v * vib_mult + random.gauss(0, 0.12 * base_v))
        pressure = max(0.1, base_p + random.gauss(0, 0.04 * base_p * pres_mult))
        readings.append((f"{eq['id']}-sensors", t, round(temperature, 2), round(vibration, 3), round(pressure, 3)))

# ----------------------------------------------------------------------------- work orders (raw CMMS format)
DESCR = {
    "PM": ["Quarterly preventive maintenance", "Lubrication and alignment check", "Filter and seal replacement",
           "Scheduled service per OEM manual", "Belt tension and bearing inspection"],
    "INSP": ["Vibration route inspection", "Thermal imaging inspection", "Visual and leak inspection",
             "Instrument calibration check", "Safety interlock inspection"],
    "CM": ["Abnormal noise reported by operator", "Temperature alarm investigation", "Minor leak repair",
           "Replace worn coupling", "Reset after trip and root-cause check"],
}
work_orders = []
for site_id, count in SITE_WO_COUNTS.items():
    site_eq = [e for e in equipment if e["site"] == site_id]
    site_sys = [a for a in assets if a["site"] == site_id and a["assetType"] == "System"]
    rows = []
    # 1) one repair work order per failure at this site
    for f in failures:
        eq = next(e for e in equipment if e["id"] == f["asset"])
        if eq["site"] != site_id:
            continue
        opened = f["failedAt"] + timedelta(hours=random.uniform(0.5, 3))
        closed = f["failedAt"] + timedelta(hours=f["downtimeHours"])
        still_open = closed > DATA_AS_OF
        rows.append({"asset": eq["id"], "type": "CM", "priority": 1, "status": "INPRG" if still_open else "COMP",
                     "opened": opened, "closed": None if still_open else closed,
                     "due": (opened + timedelta(days=2)).date(), "tech": tech_by_site_skill[(site_id, SKILL_FOR_TYPE[eq["assetType"]])],
                     "desc": f"Repair after failure: {f['failureMode'].lower()}",
                     "labor": None if still_open else round(f["downtimeHours"] * random.uniform(0.6, 1.1), 1), "_failure": f})
    # 2) preventive maintenance from the schedule
    for eq in site_eq:
        for d in pm_dates[eq["id"]]:
            opened = d - timedelta(days=random.randint(7, 14))
            due = d.date()
            closed = d + timedelta(hours=random.uniform(2, 9))
            rows.append({"asset": eq["id"], "type": "PM", "priority": random.choice([3, 3, 2]),
                         "status": "COMP" if closed < DATA_AS_OF else "OPEN", "opened": opened,
                         "closed": closed if closed < DATA_AS_OF else None, "due": due,
                         "tech": tech_by_site_skill[(site_id, SKILL_FOR_TYPE[eq["assetType"]])],
                         "desc": random.choice(DESCR["PM"]), "labor": round(random.uniform(2, 8), 1) if closed < DATA_AS_OF else None})
    # 3) fill up with inspections and minor corrective work
    while len(rows) < count:
        kind = random.choices(["INSP", "CM", "PM"], weights=[6, 3, 1])[0]
        target = random.choice(site_eq if random.random() < 0.9 else site_sys)
        opened = READ_START + timedelta(days=random.uniform(0, 363), hours=random.randint(6, 17))
        duration = timedelta(hours=random.uniform(1, 6)) if kind == "INSP" else timedelta(days=random.uniform(0.2, 6))
        due = (opened + timedelta(days=random.choice([3, 7, 14, 30]))).date()
        closed = opened + duration
        done = closed < DATA_AS_OF - timedelta(days=1)
        skill = "Instrumentation" if kind == "INSP" and random.random() < 0.6 else SKILL_FOR_TYPE[target["assetType"]]
        rows.append({"asset": target["id"], "type": kind, "priority": random.choice([2, 3, 3, 4]) if kind != "CM" else random.choice([1, 2, 2, 3]),
                     "status": "COMP" if done else "OPEN", "opened": opened, "closed": closed if done else None, "due": due,
                     "tech": tech_by_site_skill[(site_id, skill)], "desc": random.choice(DESCR[kind]),
                     "labor": round(random.uniform(1, 3) if kind == "INSP" else random.uniform(4, 24), 1) if done else None})
    rows = rows[:count]
    work_orders.extend(rows)

# Force the exact open/overdue picture: 30 open work orders (Open or In Progress), 18 of them overdue.
for r in work_orders:
    if r["status"] == "OPEN" and r.get("_failure") is None:
        r["status"] = "COMP"
        r["closed"] = min(r["opened"] + timedelta(days=2), DATA_AS_OF - timedelta(hours=6))
        r["labor"] = r["labor"] or round(random.uniform(1, 6), 1)
already_open = [r for r in work_orders if r["status"] in ("OPEN", "INPRG")]      # the WD-PPS-04 repair
need = 30 - len(already_open)
pool = [r for r in work_orders if r["status"] == "COMP" and r["opened"] > DATA_AS_OF - timedelta(days=45)]
random.shuffle(pool)
opened_rows = pool[:need]
for i, r in enumerate(opened_rows):
    r["status"] = "INPRG" if i % 3 == 0 else "OPEN"
    r["closed"] = None
    r["labor"] = round(random.uniform(0.5, 4), 1) if r["status"] == "INPRG" else None
open_rows = already_open + opened_rows
overdue_needed = 18
for i, r in enumerate(open_rows):
    if i < overdue_needed:
        r["due"] = (DATA_AS_OF - timedelta(days=random.randint(1, 25))).date()
    else:
        r["due"] = (DATA_AS_OF + timedelta(days=random.randint(1, 20))).date()
# a handful of cancelled work orders
for r in random.sample([r for r in work_orders if r["status"] == "COMP" and r.get("_failure") is None], 28):
    r["status"] = "CANC"
    r["labor"] = None

work_orders.sort(key=lambda r: r["opened"])
for i, r in enumerate(work_orders):
    r["id"] = f"WO-{10001 + i}"
    if r.get("_failure") is not None:
        r["_failure"]["repairWorkOrder"] = r["id"]
assert len(work_orders) == 1122, len(work_orders)
assert sum(1 for r in work_orders if r["status"] in ("OPEN", "INPRG")) == 30
assert sum(1 for r in work_orders if r["status"] in ("OPEN", "INPRG") and datetime.combine(r["due"], datetime.min.time()) < DATA_AS_OF) == 18

# ----------------------------------------------------------------------------- write files
def iso(dt):
    return dt.strftime("%Y-%m-%dT%H:%M:%SZ") if dt else ""

def write(path, header, rows):
    full = os.path.join(PKG, path)
    os.makedirs(os.path.dirname(full), exist_ok=True)
    with open(full, "w", newline="") as fh:
        w = csv.writer(fh)
        w.writerow(header)
        w.writerows(rows)
    print(f"{path}: {len(rows)} rows")

write("data/Site/sites.csv", ["id", "name", "region", "timezone"], [[s["id"], s["name"], s["region"], s["timezone"]] for s in sites])
write("data/Technician/technicians.csv", ["id", "name", "email", "skill", "site"],
      [[t["id"], t["name"], t["email"], t["skill"], t["site"]] for t in technicians])
write("data/Asset/assets.csv", ["id", "name", "assetType", "site", "parent", "manufacturer", "installDate", "criticality", "status"],
      [[a["id"], a["name"], a["assetType"], a["site"], a["parent"], a["manufacturer"], a["installDate"], a["criticality"], a["status"]] for a in assets])
write("data/FailureEvent/failure_events.csv", ["id", "asset", "failedAt", "failureMode", "downtimeHours", "repairWorkOrder"],
      [[f["id"], f["asset"], iso(f["failedAt"]), f["failureMode"], f["downtimeHours"], f["repairWorkOrder"] or ""] for f in failures])
write("data/AssetSensorSeries/sensor_series.csv", ["id", "name", "asset", "interval"],
      [[s["id"], s["name"], s["asset"], s["interval"]] for s in series])
write("resource/data/sensor_readings.csv", ["id", "parent", "start", "temperature", "vibration", "pressure"],
      [[f"{r[0]}#{r[1].strftime('%Y%m%d%H')}", r[0], iso(r[1]), r[2], r[3], r[4]] for r in readings])
write("resource/data/work_orders.csv",
      ["WO_NUMBER", "ASSET_ID", "WO_TYPE", "PRIORITY", "STATUS", "OPENED_AT", "CLOSED_AT", "DUE_DATE", "TECH_ID", "DESCRIPTION", "LABOR_HRS"],
      [[r["id"], r["asset"], r["type"], r["priority"], r["status"], iso(r["opened"]), iso(r["closed"]), r["due"].isoformat(),
        r["tech"], r["desc"], "" if r["labor"] is None else r["labor"]] for r in work_orders])

print("sites by work orders:", {s: sum(1 for r in work_orders if r["asset"].startswith(s)) for s in SITE_WO_COUNTS})
print("down asset:", down_asset["id"], "maintenance asset:", maint_asset["id"])
