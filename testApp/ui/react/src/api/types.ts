/**
 * TypeScript mirrors of the AssetCare C3 types (see `<pkg>/src/*.c3typ`). Only the fields the UI reads are listed;
 * references come back as `{ id }` plus whatever the fetch `include` asked for.
 */

export interface Ref {
  id: string;
  name?: string;
}

export interface Site extends Ref {
  region?: string;
  timezone?: string;
}

export interface RiskScoreSummary {
  id: string;
  risk?: number;
  riskBand?: RiskBand;
  scoreDate?: string;
  modelVersion?: string;
  topDrivers?: string[];
  features?: Record<string, number>;
}

export type RiskBand = 'High' | 'Medium' | 'Low';

export interface Asset extends Ref {
  assetType?: string;
  site?: Site;
  parent?: Ref;
  manufacturer?: string;
  installDate?: string;
  criticality?: string;
  status?: string;
  latestRiskScore?: RiskScoreSummary;
}

export interface Technician extends Ref {
  email?: string;
  skill?: string;
  site?: Site;
}

export type WorkOrderStatus = 'Open' | 'In Progress' | 'Done' | 'Cancelled';
export const WORK_ORDER_STATUSES: WorkOrderStatus[] = ['Open', 'In Progress', 'Done', 'Cancelled'];
export const WORK_ORDER_TYPES = ['Preventive', 'Corrective', 'Inspection'];
export const WORK_ORDER_PRIORITIES = ['Critical', 'High', 'Medium', 'Low'];

export interface WorkOrder extends Ref {
  asset?: Asset;
  technician?: Technician;
  workType?: string;
  priority?: string;
  status?: WorkOrderStatus;
  openedAt?: string;
  closedAt?: string;
  dueDate?: string;
  description?: string;
  laborHours?: number;
  /** Part cost: only request or render it when `AppInfo.user.canSeeParts` is true. */
  totalPartsCost?: number;
}

export interface PartUsage {
  id: string;
  workOrder?: WorkOrder;
  partNumber?: string;
  description?: string;
  quantity?: number;
  unitCost?: number;
  totalCost?: number;
  supplier?: string;
  usedAt?: string;
}

export interface FailureEvent extends Ref {
  asset?: Asset;
  failedAt?: string;
  failureMode?: string;
  downtimeHours?: number;
  repairWorkOrder?: Ref;
}

export interface AssetRiskScore extends RiskScoreSummary {
  asset?: Asset;
}

export interface AssetRiskModelVersion extends Ref {
  versionNumber?: number;
  featureNames?: string[];
  trainStart?: string;
  trainEnd?: string;
  holdoutEnd?: string;
  trainingRows?: number;
  holdoutRows?: number;
  auc?: number;
  precisionAtHigh?: number;
  recallAtHigh?: number;
  coefficients?: Record<string, number>;
  intercept?: number;
  trainedAt?: string;
  routeStatus?: string;
  lastScoredAt?: string;
  notes?: string;
}

export interface SensorPoint {
  timestamp: string;
  temperature?: number;
  vibration?: number;
  pressure?: number;
}

export interface UserInfo {
  id: string;
  name?: string;
  roleLabel?: string;
  technicianId?: string;
  siteId?: string;
  siteName?: string;
  canScore?: boolean;
  canChangeStatus?: boolean;
  canTrain?: boolean;
  canReset?: boolean;
  /** False for roles that may not read PartUsage (Viewer): hide every part cost. */
  canSeeParts?: boolean;
}

export interface AppInfo {
  dataAsOf: string;
  riskBandHigh: number;
  riskBandMedium: number;
  finalVersionUrl?: string;
  versionLabel?: string;
  appName?: string;
  user: UserInfo;
}

export interface ScoreResult {
  modelVersion: string;
  scoreDate: string;
  scoredAssets: number;
  rowsWritten: number;
  highCount: number;
  mediumCount: number;
  lowCount: number;
  scoredAt: string;
}

/** Shape of every C3 `fetch` result. */
export interface FetchResult<T> {
  objs?: T[];
  count?: number;
  hasMore?: boolean;
}

/** One cell of an `evaluate` result row: `str` for text values, `number` for numeric ones. */
export interface EvaluateCell {
  str?: string;
  number?: number;
}

/** Shape of a C3 `evaluate` result: one tuple per group (or a single tuple without `group`). */
export interface EvaluateResult {
  tuples?: { cells: EvaluateCell[] }[];
  count?: number;
}

/** Total parts cost and line count for a filter. */
export interface PartsTotal {
  totalCost: number;
  lines: number;
}

export interface ResetStatus {
  actionId: string;
  state: 'running' | 'done' | 'failed';
  steps?: string[];
  error?: string;
}
