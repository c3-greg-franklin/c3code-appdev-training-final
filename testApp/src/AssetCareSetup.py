"""
Python implementation of AssetCareSetup.loadSensorReadings.

The other AssetCareSetup methods are JavaScript (AssetCareSetup.js); C3 lets each method pick its language, and this
one is Python because pandas is the natural tool for a 70k-row CSV.
"""


def loadSensorReadings(cls, force=False):
    import io
    import pandas as pd

    log = c3.log()
    reading_type = c3.AssetSensorReading
    existing = reading_type.fetchCount()

    # The CSV ships inside the package under resource/data; Pkg.File.readString() reads it from the package store.
    csv_text = c3.Pkg.inst().file("resource/data/sensor_readings.csv").readString()
    df = pd.read_csv(io.StringIO(csv_text))
    if existing == len(df) and not force:
        log.info("AssetSensorReading already holds {} rows (file has {}); skipping load", existing, len(df))
        return existing
    if existing > 0:
        # A partial or modified earlier load: start again. KV rows cannot be upserted by id (there is no id index in a
        # KV store), so the load is "remove everything, then create" rather than an upsert.
        log.info("AssetSensorReading holds {} rows, file has {}; clearing and reloading", existing, len(df))
        reading_type.removeAll({}, True)

    # KV-store types are written with createBatch (upsertBatch would look rows up by id, which a KV store cannot
    # do). The `parent` reference is the partition key and `start` the ordering key, so each row is
    # { id, parent: {id}, start, temperature, vibration, pressure }.
    batch_size = 5000
    total = 0
    for begin in range(0, len(df), batch_size):
        chunk = df.iloc[begin:begin + batch_size]
        objs = [
            reading_type.make({
                "id": row.id,
                "parent": {"id": row.parent},
                "start": row.start,
                "temperature": float(row.temperature),
                "vibration": float(row.vibration),
                "pressure": float(row.pressure),
            })
            for row in chunk.itertuples(index=False)
        ]
        reading_type.createBatch(objs)
        total += len(objs)
        log.info("AssetSensorReading: loaded {} / {}", total, len(df))
    return reading_type.fetchCount()
