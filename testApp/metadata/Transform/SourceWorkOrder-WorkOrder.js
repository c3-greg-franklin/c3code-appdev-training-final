/*
 * Transform: SourceWorkOrder -> WorkOrder
 *
 * A Transform tells the data integration framework how to turn one source record (a parsed CSV row, typed as
 * SourceWorkOrder) into one target record (a WorkOrder). The `name` MUST equal this file name without `.js`, and
 * `source` / `target` name the two types. Every entry of `projection` is "targetField: expression", where the
 * expression may use the source fields by their C3 field names (woNumber, assetId, ... from SourceWorkOrder.c3typ).
 *
 * Attendees copy this file in training step 2 to write SourcePartUsage-PartUsage.js.
 */
data = {
  name: 'SourceWorkOrder-WorkOrder',
  source: 'SourceWorkOrder',
  target: 'WorkOrder',
  projection: {
    // The CMMS work order number becomes the WorkOrder id, so loading the file twice updates the same records.
    id: woNumber,

    // References to other types are written as an object with just the id: C3 links it to the existing Asset.
    asset: { id: assetId },

    // Same for the technician (every row in this export has a TECH_ID).
    technician: { id: techId },

    // Translate the CMMS work type code into a readable word. Ternaries read as: if PM then Preventive, else if CM
    // then Corrective, otherwise Inspection (the only remaining code is INSP).
    workType: woType == 'PM' ? 'Preventive' : woType == 'CM' ? 'Corrective' : 'Inspection',

    // Priority codes: 1 is the most urgent in the CMMS.
    priority: priority == 1 ? 'Critical' : priority == 2 ? 'High' : priority == 3 ? 'Medium' : 'Low',

    // Status codes: OPEN -> Open, INPRG -> In Progress, COMP -> Done, CANC -> Cancelled.
    status: status == 'OPEN' ? 'Open' : status == 'INPRG' ? 'In Progress' : status == 'COMP' ? 'Done' : 'Cancelled',

    // The source type already declares these three columns as datetime, so the CSV parser has converted them and
    // they are copied straight across. CLOSED_AT is empty while a work order is open, which simply yields null.
    openedAt: openedAt,
    closedAt: closedAt,
    dueDate: dueDate,

    // Plain copies with a nicer field name on the target.
    description: description,
    laborHours: laborHrs,
  },
};
