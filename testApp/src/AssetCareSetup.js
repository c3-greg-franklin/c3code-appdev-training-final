/*
 * JavaScript implementation of AssetCareSetup (loadSensorReadings lives in AssetCareSetup.py).
 */
var log = Logger.for('AssetCareSetup');

var EXPECTED_WORK_ORDERS = 1122;
var TEST_USERS = [
  {
    id: 'maria.lopez@example.com',
    firstName: 'Maria',
    lastName: 'Lopez',
    role: 'AssetCare.Role.Technician',
  },
  {
    id: 'assetcare.admin@example.com',
    firstName: 'AssetCare',
    lastName: 'Admin',
    role: 'AssetCare.Role.Admin',
  },
  {
    id: 'viewer@example.com',
    firstName: 'Vik',
    lastName: 'Viewer',
    role: 'AssetCare.Role.Viewer',
  },
];

function run() {
  var report = ArrayType.ofStr().makeBuilder();

  var readings = AssetCareSetup.loadSensorReadings(false);
  report.add('AssetSensorReading: ' + readings + ' readings');

  var workOrders = AssetCareSetup.loadWorkOrders();
  report.add('WorkOrder: ' + workOrders + ' records');

  var normalized = AssetCareSetup.normalizeSensors();
  report.add('AssetSensorSeries: ' + normalized + ' of ' + AssetSensorSeries.fetchCount() + ' series normalized');

  var champion = AssetRiskModelVersion.fetch({ filter: Filter.eq('routeStatus', 'CHAMPION'), include: 'id', limit: 1 });
  if (champion.count === 0) {
    var version = AssetRiskService.train();
    AssetRiskService.promote(version.id);
    var scored = AssetRiskService.score();
    report.add('AssetRiskModel: trained and promoted ' + version.id + ' (AUC ' + version.auc + '), scored ' + scored.scoredAssets + ' assets');
  } else {
    report.add('AssetRiskModel: champion ' + champion.objs[0].id + ' already exists');
  }

  var users = AssetCareSetup.createTestUsers();
  report.add('Test users: ' + users.join(', '));
  return report.build();
}

function loadWorkOrders() {
  var before = WorkOrder.fetchCount();
  if (before >= EXPECTED_WORK_ORDERS) {
    log.info('WorkOrder already has {} records; skipping load', before);
    return before;
  }
  var collection = FileSourceCollection.forName('WorkOrdersFeed');
  var inboxUrl = collection.inboxUrl();
  // The CSV ships with the package; copy it into the collection's inbox (a managed file store), then process it.
  var content = C3.pkg().file('resource/data/work_orders.csv').readString();
  var fileUrl = inboxUrl + (inboxUrl.endsWith('/') ? '' : '/') + 'work_orders.csv';
  FileSystem.makeFile(fileUrl).writeString(content);
  log.info('Copied work_orders.csv to {}; processing WorkOrdersFeed', fileUrl);
  collection.process(DataIntegSpec.make({ process: true, synchronous: true }));

  // Processing is queued; wait (up to 3 minutes) for the records to land.
  var waited = 0;
  var count = WorkOrder.fetchCount();
  while (count < EXPECTED_WORK_ORDERS && waited < 180000) {
    Thread.sleep(5000);
    waited += 5000;
    count = WorkOrder.fetchCount();
  }
  log.info('WorkOrder count after load: {}', count);
  return count;
}

function normalizeSensors() {
  AssetSensorSeries.refreshNormalization(RefreshNormalizationSpec.make({ filter: 'true', sync: true, force: true }));
  var normalized = 0;
  AssetSensorSeries.fetchObjStream({ include: 'id' }).each(function (series) {
    if (series.isNormalized()) {
      normalized += 1;
    }
  });
  return normalized;
}

function createTestUsers() {
  // Every Role in metadata/Role gets a UserGroup of the same id; make sure they exist before adding members.
  UserGroup.upsertSeededGroups();
  var ids = ArrayType.ofStr().makeBuilder();
  TEST_USERS.forEach(function (spec) {
    var user = TestIdp.user(spec.id, false);
    if (!user) {
      TestIdp.createUser(spec.id, spec.firstName, spec.lastName, spec.id);
      user = User.forId(spec.id);
      log.info('Created test user {}', spec.id);
    }
    var inGroup = false;
    user.allGroups().forEach(function (group) {
      if (group.id === spec.role) {
        inGroup = true;
      }
    });
    if (!inGroup) {
      user.addToGroup(spec.role);
    }
    ids.add(spec.id);
  });
  return ids.build();
}

function status() {
  var dataAsOf = AssetCareConfig.inst().configValue('dataAsOf');
  var normalized = 0;
  AssetSensorSeries.fetchObjStream({ include: 'id' }).each(function (series) {
    if (series.isNormalized()) {
      normalized += 1;
    }
  });
  var champion = AssetRiskModelVersion.fetch({ filter: Filter.eq('routeStatus', 'CHAMPION'), include: 'id', limit: 1 });
  var testUsers = ArrayType.ofStr().makeBuilder();
  TEST_USERS.forEach(function (spec) {
    if (User.fetch({ filter: Filter.eq('id', spec.id), include: 'id' }).count > 0) {
      testUsers.add(spec.id);
    }
  });
  return AssetCareSetup.Status.make({
    sites: Site.fetchCount(),
    assets: Asset.fetchCount(),
    technicians: Technician.fetchCount(),
    workOrders: WorkOrder.fetchCount(),
    failureEvents: FailureEvent.fetchCount(),
    sensorSeries: AssetSensorSeries.fetchCount(),
    sensorReadings: AssetSensorReading.fetchCount(),
    normalizedSeries: normalized,
    riskScores: AssetRiskScore.fetchCount(),
    assetsWithCurrentScore: AssetRiskScore.fetchCount({ filter: Filter.eq('scoreDate', dataAsOf) }),
    championVersion: champion.count > 0 ? champion.objs[0].id : null,
    testUsers: testUsers.build(),
  });
}

// ---------------------------------------------------------------------------------------------------------------------
// Reset to base (the "Restart app" button)
// ---------------------------------------------------------------------------------------------------------------------

/** Entity types that belong to the base app. Anything else the package declares is training work and gets emptied. */
var BASE_ENTITY_TYPES = [
  'Site',
  'Asset',
  'Technician',
  'WorkOrder',
  'FailureEvent',
  'AssetSensorSeries',
  'AssetSensorReading',
  'AssetRiskScore',
  'AssetRiskModelVersion',
];
/** Base types loaded from `data/<Type>/` files: records not in the file are removed before re-loading. */
var DATA_FILE_TYPES = ['Site', 'Technician', 'Asset', 'FailureEvent', 'AssetSensorSeries'];
var BASE_MODEL_VERSION = 'asset-risk-v1';
var BASE_FEATURE_SETS = ['Asset#riskFeaturesV1', 'Asset#riskLabelV1'];

function startReset() {
  var action = AsyncAction.submit(
    AsyncActionSpec.make({ typeName: 'AssetCareSetup', action: 'resetToBase', args: {}, timeoutMinutes: 20 })
  );
  return action.id;
}

function resetStatus(actionId) {
  var action = AsyncAction.forId(actionId);
  if (!action) {
    return AssetCareSetup.ResetStatus.make({ actionId: actionId, state: 'failed', error: 'Unknown reset ' + actionId });
  }
  action = action.get();
  if (!action.hasCompleted()) {
    return AssetCareSetup.ResetStatus.make({ actionId: actionId, state: 'running' });
  }
  var error = action.formatError ? action.formatError() : null;
  if (error) {
    return AssetCareSetup.ResetStatus.make({ actionId: actionId, state: 'failed', error: String(error) });
  }
  return AssetCareSetup.ResetStatus.make({ actionId: actionId, state: 'done', steps: action.result });
}

function resetToBase() {
  var report = ArrayType.ofStr().makeBuilder();
  var step = function (text) {
    log.info('resetToBase: {}', text);
    report.add(text);
  };

  // 1. Empty the entity types the training added.
  var extraTypes = trainingEntityTypes();
  extraTypes.forEach(function (typeName) {
    var removed = C3.type(typeName).removeAll({}, true);
    step('Removed ' + removed + ' ' + typeName + ' records (type added during the training)');
  });
  if (extraTypes.length === 0) {
    step('No entity types added during the training');
  }

  // 2. Base data.
  DATA_FILE_TYPES.forEach(function (typeName) {
    var removed = removeIdsNotIn(typeName, idsInCsv('data/' + typeName));
    if (removed > 0) {
      step('Removed ' + removed + ' ' + typeName + ' records that are not in the base data');
    }
  });
  C3.pkg().upsertAllSeed(true);
  step('Re-loaded the base data files (sites, assets, technicians, failures, sensor series)');
  step('Work orders: ' + restoreWorkOrders() + ' records restored from work_orders.csv');
  step('Sensor readings: ' + AssetCareSetup.loadSensorReadings(true) + ' re-loaded');
  step('Sensor series: ' + AssetCareSetup.normalizeSensors() + ' normalized');

  // 3. Model.
  resetModel().forEach(function (line) {
    step(line);
  });

  // 4. Preview users.
  step('Preview users: ' + AssetCareSetup.createTestUsers().join(', '));
  return report.build();
}

/** Entity types declared in this package's .c3typ files that are not in the base list (external source types skipped). */
function trainingEntityTypes() {
  var store = Pkg.Store.inst();
  var found = [];
  var urls = [];
  // `src/**/*.c3typ` only matches files in sub-folders, so list the top level separately.
  ['/src/*.c3typ', '/src/**/*.c3typ'].forEach(function (glob) {
    store.paths('meta://' + C3.pkg().name() + glob, false).forEach(function (path) {
      if (urls.indexOf(String(path)) < 0) urls.push(String(path));
    });
  });
  urls.forEach(function (path) {
    var text = readPkgFile(path);
    var re = /entity\s+type\s+([A-Za-z0-9_.]+)([^{]*)\{/g;
    var m;
    while ((m = re.exec(text)) !== null) {
      var name = m[1];
      var header = m[2];
      if (BASE_ENTITY_TYPES.indexOf(name) >= 0 || /\bExternal\b/.test(header) || found.indexOf(name) >= 0) {
        continue;
      }
      if (C3.type(name)) {
        found.push(name);
      }
    }
  });
  return found;
}

/** Reads a package file given its `meta://<pkg>/<path>` url (works from background actions too). */
function readPkgFile(url) {
  var prefix = 'meta://' + C3.pkg().name() + '/';
  return C3.pkg().file(String(url).substring(prefix.length)).readString();
}

/** The `id` column of every CSV file in a package folder. */
function idsInCsv(folder) {
  var ids = {};
  Pkg.Store.inst()
    .paths('meta://' + C3.pkg().name() + '/' + folder + '/*.csv', false)
    .forEach(function (path) {
      var rows = parseCsv(readPkgFile(path));
      rows.forEach(function (row) {
        ids[row.id] = true;
      });
    });
  return ids;
}

function removeIdsNotIn(typeName, keepIds) {
  var extra = [];
  C3.type(typeName)
    .fetchObjStream({ include: 'id' })
    .each(function (obj) {
      if (!keepIds[obj.id]) {
        extra.push(C3.type(typeName).make({ id: obj.id }));
      }
    });
  if (extra.length > 0) {
    C3.type(typeName).removeBatch(extra);
  }
  return extra.length;
}

/**
 * Restores the work orders from the packaged CMMS export through the same transform the pipeline uses
 * (SourceWorkOrder-WorkOrder), without waiting for the file queue: parse the CSV, `transformSource`, `upsertBatch`.
 */
function restoreWorkOrders() {
  var rows = parseCsv(C3.pkg().file('resource/data/work_orders.csv').readString());
  var keep = {};
  rows.forEach(function (row) {
    keep[row.WO_NUMBER] = true;
  });
  removeIdsNotIn('WorkOrder', keep);
  var date = function (value) {
    return value ? DateTime.fromString(value.length === 10 ? value + 'T00:00:00Z' : value) : null;
  };
  var total = 0;
  for (var i = 0; i < rows.length; i += 500) {
    var sources = rows.slice(i, i + 500).map(function (r) {
      return SourceWorkOrder.make({
        woNumber: r.WO_NUMBER,
        assetId: r.ASSET_ID,
        woType: r.WO_TYPE,
        priority: Number(r.PRIORITY),
        status: r.STATUS,
        openedAt: date(r.OPENED_AT),
        closedAt: date(r.CLOSED_AT),
        dueDate: date(r.DUE_DATE),
        techId: r.TECH_ID,
        description: r.DESCRIPTION,
        laborHrs: r.LABOR_HRS === '' ? null : Number(r.LABOR_HRS),
      });
    });
    var result = SourceWorkOrder.transformSource(sources, SourceTransformSpec.make({ doNotThrowError: false }));
    WorkOrder.upsertBatch(result.objs);
    total += result.objs.length;
  }
  return total;
}

function resetModel() {
  var lines = [];
  // Version cards and their MlModels (registered + trained), except the base version.
  var keepModels = {};
  AssetRiskModelVersion.fetchObjStream({ include: 'id, model.id' }).each(function (card) {
    if (card.id === BASE_MODEL_VERSION) {
      keepModels[card.id] = true;
      if (card.model) keepModels[card.model.id] = true;
      return;
    }
    [card.model ? card.model.id : null, card.id].forEach(function (modelId) {
      if (modelId) removeModel(modelId);
    });
    AssetRiskModelVersion.make({ id: card.id }).remove();
    lines.push('Removed model version ' + card.id);
  });
  // Any other model of the project (for example one trained by hand during the training).
  MlModel.fetch({ filter: Filter.eq('project.id', 'AssetRiskModel'), include: 'id', limit: 1000 }).objs.forEach(
    function (m) {
      if (!keepModels[m.id]) {
        removeModel(m.id);
        lines.push('Removed model ' + m.id);
      }
    }
  );
  // Feature sets added during the training.
  Feature.Set.fetch({ filter: "startsWith(id, 'Asset#')", include: 'id', limit: 1000 }).objs.forEach(function (fs) {
    if (BASE_FEATURE_SETS.indexOf(fs.id) < 0) {
      fs.remove();
      lines.push('Removed feature set ' + fs.id);
    }
  });
  AssetRiskFeatures.ensureFeatureSets();

  var base = AssetRiskModelVersion.fetch({ filter: Filter.eq('id', BASE_MODEL_VERSION), include: 'id, model.id' });
  if (base.count === 0 || !base.objs[0].model) {
    var trained = AssetRiskService.train('Base model: six features');
    lines.push('Trained ' + trained.id + ' again (AUC ' + trained.auc + ')');
  }
  AssetRiskService.promote(BASE_MODEL_VERSION);
  lines.push(BASE_MODEL_VERSION + ' is CHAMPION');

  var removedScores = AssetRiskScore.removeAll({}, true);
  var scored = AssetRiskService.score();
  lines.push(
    'Risk scores: removed ' + removedScores + ', wrote ' + scored.rowsWritten + ' (' + scored.highCount + ' High, ' +
      scored.mediumCount + ' Medium, ' + scored.lowCount + ' Low)'
  );
  return lines;
}

function removeModel(modelId) {
  MlModel.Route.fetch({ filter: Filter.eq('model.id', modelId), include: 'id', limit: 100 }).objs.forEach(function (r) {
    r.remove();
  });
  var model = MlModel.fetch({ filter: Filter.eq('id', modelId), include: 'id' }).objs[0];
  if (model) model.remove();
}

/** Minimal CSV reader (header row, double-quoted fields with "" escapes). Returns one object per row. */
function parseCsv(text) {
  var lines = text.replace(/\r/g, '').split('\n').filter(function (l) {
    return l.length > 0;
  });
  var split = function (line) {
    var out = [];
    var cur = '';
    var quoted = false;
    for (var i = 0; i < line.length; i++) {
      var ch = line.charAt(i);
      if (quoted) {
        if (ch === '"' && line.charAt(i + 1) === '"') {
          cur += '"';
          i++;
        } else if (ch === '"') {
          quoted = false;
        } else {
          cur += ch;
        }
      } else if (ch === '"') {
        quoted = true;
      } else if (ch === ',') {
        out.push(cur);
        cur = '';
      } else {
        cur += ch;
      }
    }
    out.push(cur);
    return out;
  };
  var header = split(lines[0]);
  return lines.slice(1).map(function (line) {
    var cells = split(line);
    var row = {};
    header.forEach(function (h, i) {
      row[h] = cells[i] === undefined ? '' : cells[i];
    });
    return row;
  });
}
