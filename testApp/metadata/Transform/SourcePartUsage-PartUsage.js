/*
 * Transform: SourcePartUsage -> PartUsage
 *
 * Turns one row of the Databricks part_usage table (typed as SourcePartUsage) into one PartUsage record. The `name`
 * MUST equal this file name without `.js`. totalCost is a stored calc field on PartUsage, so it is not mapped.
 */
data = {
  name: 'SourcePartUsage-PartUsage',
  source: 'SourcePartUsage',
  target: 'PartUsage',
  projection: {
    // The part usage code becomes the id, so reloading the table updates the same records.
    id: id,

    // Link to the existing work order by its number.
    workOrder: { id: woNumber },

    partNumber: partNo,
    description: partDesc,

    // QTY is text in the table.
    quantity: number(qty),

    unitCost: unitCostUsd,
    supplier: supplierName,

    // USED_ON is text such as 12/07/2025.
    usedAt: dateTime(usedOn, 'MM/dd/yyyy'),
  },
};
