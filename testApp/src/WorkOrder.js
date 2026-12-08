/*
 * JavaScript implementation of the WorkOrder methods.
 */
var OPEN_STATUSES = ['Open', 'In Progress'];
var ALL_STATUSES = ['Open', 'In Progress', 'Done', 'Cancelled'];

function overdueFilter() {
  // "Today" is the configured dataAsOf, never the wall clock, so the numbers in the training stay stable.
  var dataAsOf = AssetCareConfig.inst().configValue('dataAsOf');
  return Filter.intersects('status', OPEN_STATUSES).and(Filter.lt('dueDate', dataAsOf)).toString();
}

function changeStatus(newStatus) {
  if (ALL_STATUSES.indexOf(newStatus) < 0) {
    throw new Error("Unknown work order status '" + newStatus + "'. Use one of: " + ALL_STATUSES.join(', '));
  }
  // `this` may carry only an id; read the stored record so the merge starts from the real values.
  var current = WorkOrder.make({ id: this.id }).get('status, closedAt');
  if (!current) {
    // Also what a technician sees for another site's work order: the read filter hides it.
    throw new Error('Work order ' + this.id + ' does not exist or is not visible to you.');
  }
  var dataAsOf = AssetCareConfig.inst().configValue('dataAsOf');
  var isOpen = OPEN_STATUSES.indexOf(newStatus) >= 0;
  var updated = current.withStatus(newStatus).withClosedAt(isOpen ? null : dataAsOf);
  // The include overload lists the fields to write, so a null closedAt is really written (merge skips nulls otherwise).
  updated.merge('status, closedAt');
  return WorkOrder.make({ id: this.id }).get('this');
}

function costliestWorkOrders(limit) {
  if (limit == null) {
    limit = 10;
  }
  if (limit < 1) {
    throw new Error('costliestWorkOrders: limit must be at least 1, got ' + limit + '.');
  }
  // Without the exists() filter, work orders with no parts (null totalPartsCost) would sort first.
  return WorkOrder.fetch({
    filter: Filter.exists('totalPartsCost'),
    order: 'descending(totalPartsCost)',
    limit: limit,
  }).objs;
}
