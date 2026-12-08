/*
 * JavaScript implementation of Asset.sensorHistory.
 */
var SENSOR_METRICS = ['AverageTemperature', 'AverageVibration', 'AveragePressure'];

function sensorHistory(start, end, interval) {
  var dataAsOf = AssetCareConfig.inst().configValue('dataAsOf');
  var rangeEnd = end || dataAsOf;
  var rangeStart = start || rangeEnd.plusDays(-90);
  var grain = interval || 'DAY';

  // The three metrics are defined in metadata/SimpleMetric/*_Asset.json with path "sensorSeries"; evalMetrics walks
  // that path to the normalized readings and aggregates per interval. One call returns all three series.
  var result = Asset.evalMetrics(
    EvalMetricsSpec.make({
      ids: [this.id],
      expressions: SENSOR_METRICS,
      start: rangeStart,
      end: rangeEnd,
      interval: grain,
    })
  );
  var temperature = result.timeseries('AverageTemperature', this.id);
  var vibration = result.timeseries('AverageVibration', this.id);
  var pressure = result.timeseries('AveragePressure', this.id);
  if (!temperature || temperature.isEmpty()) {
    return [];
  }

  var temperatureValues = temperature.data();
  var vibrationValues = vibration.data();
  var pressureValues = pressure.data();
  // missing() is null when every point has a value, so default to an empty array.
  var temperatureMissing = temperature.missing() || [];
  var vibrationMissing = vibration.missing() || [];
  var pressureMissing = pressure.missing() || [];
  var count = temperature.count();
  var timeInfo = temperature.timeInfo();

  var points = Asset.SensorPoint.arrayBuilder();
  var timestamp = timeInfo.start;
  for (var i = 0; i < count; i++) {
    points.add(
      Asset.SensorPoint.make({
        timestamp: timestamp,
        temperature: temperatureMissing[i] ? null : temperatureValues[i],
        vibration: vibrationMissing[i] ? null : vibrationValues[i],
        pressure: pressureMissing[i] ? null : pressureValues[i],
      })
    );
    timestamp = grain === 'HOUR' ? timestamp.plusHours(1) : timestamp.plusDays(1);
  }
  return points.build();
}
