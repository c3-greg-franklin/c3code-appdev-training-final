/*
 * JavaScript implementation of AssetCareService.
 */
var ROLE_LABELS = [
  { group: 'AssetCare.Role.Admin', label: 'Admin' },
  { group: 'AssetCare.Role.Technician', label: 'Technician' },
  { group: 'AssetCare.Role.Viewer', label: 'Viewer' },
];

function appInfo() {
  var config = AssetCareConfig.inst();
  var user = User.myUser();
  var groupIds = user.allGroups().map(function (group) {
    return group.id;
  });

  // Role label: the first AssetCare role the user is in; platform admins (the workspace owner) get a generic label.
  var roleLabel = 'Platform admin';
  ROLE_LABELS.forEach(function (entry) {
    if (roleLabel === 'Platform admin' && groupIds.indexOf(entry.group) >= 0) {
      roleLabel = entry.label;
    }
  });

  // Map the user to a Technician by e-mail (the C3 user id). Data permissions use the same rule.
  var technician = Technician.fetch({
    filter: Filter.eq('email', user.id.toLowerCase()),
    include: 'id, site.id, site.name',
    limit: 1,
  });
  var tech = technician.count > 0 ? technician.objs[0] : null;

  // Capabilities come from the platform Authorizer: "could this user call that action as a root action?".
  // fromRootAction=true asks about the user's own permissions, not about this method's permission to call it.
  var canScore = Authorizer.isAuthorized('AssetRiskService', 'score', null, true);
  var canTrain = Authorizer.isAuthorized('AssetRiskService', 'train', null, true);
  var canChangeStatus = Authorizer.isAuthorized('WorkOrder', 'changeStatus', null, true);
  var canReset = Authorizer.isAuthorized('AssetCareSetup', 'startReset', null, true);
  var canSeeParts = Authorizer.isAuthorized('PartUsage', 'fetch', null, true);

  return AssetCareService.AppInfo.make({
    dataAsOf: config.configValue('dataAsOf'),
    riskBandHigh: config.configValue('riskBandHigh'),
    riskBandMedium: config.configValue('riskBandMedium'),
    finalVersionUrl: config.configValue('finalVersionUrl') || '',
    versionLabel: config.configValue('versionLabel') || 'Your version',
    appName: 'AssetCare',
    user: AssetCareService.UserInfo.make({
      id: user.id,
      name: user.name,
      roleLabel: roleLabel,
      technicianId: tech ? tech.id : null,
      siteId: tech && tech.site ? tech.site.id : null,
      siteName: tech && tech.site ? tech.site.name : null,
      canScore: canScore,
      canChangeStatus: canChangeStatus,
      canTrain: canTrain,
      canReset: canReset,
      canSeeParts: canSeeParts,
    }),
  });
}
