/**
 * Thin, typed wrappers around `c3Call` for the AssetCare types.
 *
 * Every screen reads its data straight from the C3 entity types (`fetch` / `fetchCount` / member methods) so the
 * platform's role and data permissions decide what each user sees. There is no client-side mock data and no fallback:
 * a failed call rejects with the server's error message, which the pages show as-is.
 */
import { c3Call } from '@/c3Action';
import type {
  AppInfo,
  Asset,
  AssetRiskModelVersion,
  AssetRiskScore,
  EvaluateResult,
  FailureEvent,
  FetchResult,
  PartsTotal,
  PartUsage,
  ResetStatus,
  ScoreResult,
  SensorPoint,
  Site,
  WorkOrder,
  WorkOrderStatus,
} from './types';

export interface FetchSpec {
  filter?: string;
  include?: string;
  order?: string;
  limit: number;
  offset?: number;
}

/** Normalizes anything a failed call rejects with into a readable message. */
export function errorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (typeof err === 'string') return err;
  return 'Unknown error';
}

/** Quotes a value for a C3 filter expression. */
export function quote(value: string): string {
  return `'${value.replace(/'/g, "\\'")}'`;
}

/** Joins filter clauses with `&&`, ignoring empty ones. */
export function and(...clauses: Array<string | null | undefined | false>): string | undefined {
  const parts = clauses.filter((c): c is string => Boolean(c));
  return parts.length ? parts.map((p) => `(${p})`).join(' && ') : undefined;
}

async function fetchType<T>(typeName: string, spec: FetchSpec): Promise<FetchResult<T>> {
  return (await c3Call(typeName, 'fetch', null, [spec])) as FetchResult<T>;
}

async function fetchCount(typeName: string, filter?: string): Promise<number> {
  return (await c3Call(typeName, 'fetchCount', null, [filter ? { filter } : {}])) as number;
}

export const api = {
  appInfo: (): Promise<AppInfo> => c3Call('AssetCareService', 'appInfo', null, []) as Promise<AppInfo>,

  sites: () => fetchType<Site>('Site', { include: 'id, name, region', order: 'ascending(name)', limit: 50 }),

  assets: (spec: FetchSpec) => fetchType<Asset>('Asset', spec),
  assetCount: (filter?: string) => fetchCount('Asset', filter),
  asset: (id: string, include: string) => c3Call('Asset', 'get', { id }, [include]) as Promise<Asset>,
  sensorHistory: (assetId: string, start: string | null, end: string | null, interval: string) =>
    c3Call('Asset', 'sensorHistory', { id: assetId }, [start, end, interval]) as Promise<SensorPoint[]>,

  workOrders: (spec: FetchSpec) => fetchType<WorkOrder>('WorkOrder', spec),
  workOrderCount: (filter?: string) => fetchCount('WorkOrder', filter),
  workOrder: (id: string, include: string) => c3Call('WorkOrder', 'get', { id }, [include]) as Promise<WorkOrder>,
  overdueFilter: () => c3Call('WorkOrder', 'overdueFilter', null, []) as Promise<string>,
  changeStatus: (id: string, status: WorkOrderStatus) =>
    c3Call('WorkOrder', 'changeStatus', { id }, [status]) as Promise<WorkOrder>,

  failures: (spec: FetchSpec) => fetchType<FailureEvent>('FailureEvent', spec),
  failureCount: (filter?: string) => fetchCount('FailureEvent', filter),

  partUsages: (spec: FetchSpec) => fetchType<PartUsage>('PartUsage', spec),
  partUsageCount: (filter?: string) => fetchCount('PartUsage', filter),
  /** Sum of `totalCost` and number of part lines matching the filter. */
  partsTotal: async (filter?: string): Promise<PartsTotal> => {
    const res = (await c3Call('PartUsage', 'evaluate', null, [
      { projection: 'sum(totalCost), count()', ...(filter ? { filter } : {}) },
    ])) as EvaluateResult;
    const cells = res.tuples?.[0]?.cells ?? [];
    return { totalCost: cells[0]?.number ?? 0, lines: cells[1]?.number ?? 0 };
  },
  /** Distinct supplier names, alphabetical. */
  partSuppliers: async (): Promise<string[]> => {
    const res = (await c3Call('PartUsage', 'evaluate', null, [
      { projection: 'supplier', group: 'supplier', order: 'supplier', filter: 'exists(supplier)', limit: 200 },
    ])) as EvaluateResult;
    return (res.tuples ?? []).map((t) => t.cells[0]?.str).filter((s): s is string => Boolean(s));
  },

  riskScores: (spec: FetchSpec) => fetchType<AssetRiskScore>('AssetRiskScore', spec),
  riskScoreCount: (filter?: string) => fetchCount('AssetRiskScore', filter),

  modelVersions: () =>
    fetchType<AssetRiskModelVersion>('AssetRiskModelVersion', {
      include:
        'id, versionNumber, featureNames, trainStart, trainEnd, holdoutEnd, trainingRows, holdoutRows, auc, precisionAtHigh, recallAtHigh, coefficients, intercept, trainedAt, routeStatus, lastScoredAt, notes',
      order: 'descending(versionNumber)',
      limit: 50,
    }),
  scoreNow: () => c3Call('AssetRiskService', 'score', null, []) as Promise<ScoreResult>,
  startReset: () => c3Call('AssetCareSetup', 'startReset', null, []) as Promise<string>,
  resetStatus: (actionId: string) => c3Call('AssetCareSetup', 'resetStatus', null, [actionId]) as Promise<ResetStatus>,
};

/** ISO instant for `dateTime('...')` filter literals. */
export function isoDate(date: Date): string {
  return date.toISOString().replace(/\.\d{3}Z$/, 'Z');
}

/** `dataAsOf` minus N days, as a filter literal. */
export function daysBefore(dataAsOf: string, days: number): string {
  const d = new Date(dataAsOf);
  d.setUTCDate(d.getUTCDate() - days);
  return isoDate(d);
}

export const OPEN_FILTER = "status == 'Open' || status == 'In Progress'";
