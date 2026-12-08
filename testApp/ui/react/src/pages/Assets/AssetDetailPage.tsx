/**
 * Asset page: details and current risk in the header, temperature / vibration / pressure charts with failures marked,
 * the risk score history, and the asset's work orders and failures.
 *
 * Chart data comes from `Asset.sensorHistory` (a member method evaluating the metrics), which the Technician role
 * can only call for their own site's assets.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router';
import type { EChartsOption } from 'echarts';
import { api, daysBefore, errorMessage, quote } from '@/api/assetCareApi';
import type { Asset, AssetRiskScore, FailureEvent, SensorPoint, WorkOrder } from '@/api/types';
import { useAppInfo } from '@/contexts/AppInfoProvider';
import { PageHeader } from '@/components/ui/page-header';
import { Container } from '@/components/ui/container';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { ErrorMessage } from '@/components/common/ErrorMessage';
import { Loading } from '@/components/common/Loading';
import { RiskBandBadge, StatusBadge } from '@/components/common/RiskBandBadge';
import { BAND_COLORS, EChart, chartPalette } from '@/components/charts/EChart';
import { formatDate, formatDateTime, formatNumber, formatPercent } from '@/lib/format';

const RANGES: Record<string, number> = { '90d': 90, '180d': 180, '1y': 365 };

export default function AssetDetailPage() {
  const { id = '' } = useParams();
  const { info } = useAppInfo();
  const [asset, setAsset] = useState<Asset | null>(null);
  const [history, setHistory] = useState<SensorPoint[] | null>(null);
  const [failures, setFailures] = useState<FailureEvent[]>([]);
  const [scores, setScores] = useState<AssetRiskScore[]>([]);
  const [workOrders, setWorkOrders] = useState<WorkOrder[]>([]);
  const [range, setRange] = useState<string>('90d');
  const [error, setError] = useState<string | null>(null);
  const [chartError, setChartError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [a, f, s, w] = await Promise.all([
          api.asset(
            id,
            'id, name, assetType, manufacturer, installDate, criticality, status, site.id, site.name, parent.id, parent.name, latestRiskScore.risk, latestRiskScore.riskBand, latestRiskScore.scoreDate, latestRiskScore.topDrivers, latestRiskScore.modelVersion'
          ),
          api.failures({ filter: `asset.id == ${quote(id)}`, include: 'id, failedAt, failureMode, downtimeHours, repairWorkOrder.id', order: 'descending(failedAt)', limit: 100 }),
          api.riskScores({ filter: `asset.id == ${quote(id)}`, include: 'id, scoreDate, risk, riskBand, modelVersion', order: 'ascending(scoreDate)', limit: 200 }),
          api.workOrders({ filter: `asset.id == ${quote(id)}`, include: 'id, workType, priority, status, openedAt, dueDate, technician.name', order: 'descending(openedAt)', limit: 100 }),
        ]);
        if (cancelled) return;
        if (!a) {
          // `get` returns null both for an unknown id and for a record the caller's role may not see.
          setError(`Asset ${id} does not exist or is not visible to you.`);
          return;
        }
        setAsset(a);
        setFailures(f.objs ?? []);
        setScores(s.objs ?? []);
        setWorkOrders(w.objs ?? []);
        setError(null);
      } catch (err: unknown) {
        if (!cancelled) setError(errorMessage(err));
      }
    })();
    return () => { cancelled = true; };
  }, [id]);

  useEffect(() => {
    if (!info) return;
    let cancelled = false;
    setHistory(null);
    api
      .sensorHistory(id, daysBefore(info.dataAsOf, RANGES[range] ?? 90), info.dataAsOf, 'DAY')
      .then((points) => { if (!cancelled) { setHistory(points ?? []); setChartError(null); } })
      .catch((err: unknown) => { if (!cancelled) setChartError(errorMessage(err)); });
    return () => { cancelled = true; };
  }, [id, info, range]);

  const sensorOptions = useMemo(() => {
    if (!history) return null;
    const dates = history.map((p) => p.timestamp.slice(0, 10));
    const palette = chartPalette();
    const markers = failures
      .filter((f) => f.failedAt && dates.includes(f.failedAt.slice(0, 10)))
      .map((f) => ({ xAxis: f.failedAt!.slice(0, 10), label: { formatter: f.failureMode ?? 'Failure', position: 'insideEndTop' as const } }));
    const build = (name: string, key: keyof SensorPoint, color: string, unit: string): EChartsOption => ({
      tooltip: { trigger: 'axis' },
      xAxis: { type: 'category', data: dates },
      yAxis: { type: 'value', name: unit, scale: true },
      series: [
        {
          name,
          type: 'line',
          showSymbol: false,
          smooth: false,
          itemStyle: { color },
          lineStyle: { color },
          data: history.map((p) => (p[key] === null || p[key] === undefined ? null : Number(p[key]))),
          markLine: markers.length
            ? { symbol: 'none', lineStyle: { color: BAND_COLORS().High, type: 'dashed' }, data: markers }
            : undefined,
        },
      ],
    });
    return [
      build('Temperature', 'temperature', palette[3], '°C'),
      build('Vibration', 'vibration', palette[0], 'mm/s'),
      build('Pressure', 'pressure', palette[4], 'bar'),
    ];
  }, [history, failures]);

  const riskOption = useMemo<EChartsOption | null>(() => {
    if (!scores.length || !info) return null;
    const colors = BAND_COLORS();
    return {
      tooltip: { trigger: 'axis', valueFormatter: (v) => formatPercent(Number(v)) },
      xAxis: { type: 'category', data: scores.map((s) => (s.scoreDate ?? '').slice(0, 10)) },
      yAxis: { type: 'value', min: 0, max: 1, axisLabel: { formatter: (v: number) => `${Math.round(v * 100)}%` } },
      series: [
        {
          name: 'Risk',
          type: 'line',
          data: scores.map((s) => s.risk ?? null),
          itemStyle: { color: colors.High },
          areaStyle: { opacity: 0.1 },
          markLine: {
            symbol: 'none',
            lineStyle: { type: 'dashed' },
            data: [
              { yAxis: info.riskBandHigh, name: 'High', lineStyle: { color: colors.High } },
              { yAxis: info.riskBandMedium, name: 'Medium', lineStyle: { color: colors.Medium } },
            ],
          },
        },
      ],
    };
  }, [scores, info]);

  if (error) return <div className="p-6"><ErrorMessage title="Could not load asset" message={error} /></div>;
  if (!asset) return <Loading />;

  const score = asset.latestRiskScore;
  const isSystem = asset.assetType === 'System';

  return (
    <div className="flex flex-col gap-4 p-6">
      <PageHeader
        breadcrumbs={[{ label: 'Assets', href: '#/assets' }, { label: asset.name ?? asset.id }]}
        title={asset.name ?? asset.id}
        description={`${asset.assetType ?? ''} · ${asset.id} · ${asset.site?.name ?? ''}`}
        badges={<><StatusBadge status={asset.status} />{!isSystem && <RiskBandBadge band={score?.riskBand} />}</>}
      />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Container title="Details">
          <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-c3-regular-body-p2">
            <dt className="text-[var(--c3-style-basic-fg-neutral)]">Type</dt><dd>{asset.assetType}</dd>
            <dt className="text-[var(--c3-style-basic-fg-neutral)]">Site</dt><dd>{asset.site?.name}</dd>
            <dt className="text-[var(--c3-style-basic-fg-neutral)]">System</dt>
            <dd>{asset.parent ? <Link className="text-[var(--c3-style-basic-fg-accent)] hover:underline" to={`/assets/${encodeURIComponent(asset.parent.id)}`}>{asset.parent.name ?? asset.parent.id}</Link> : '—'}</dd>
            <dt className="text-[var(--c3-style-basic-fg-neutral)]">Manufacturer</dt><dd>{asset.manufacturer ?? '—'}</dd>
            <dt className="text-[var(--c3-style-basic-fg-neutral)]">Installed</dt><dd>{formatDate(asset.installDate)}</dd>
            <dt className="text-[var(--c3-style-basic-fg-neutral)]">Criticality</dt><dd>{asset.criticality}</dd>
            <dt className="text-[var(--c3-style-basic-fg-neutral)]">Status</dt><dd><StatusBadge status={asset.status} /></dd>
          </dl>
        </Container>
        <Container title="Current risk" className="lg:col-span-2">
          {isSystem ? (
            <p className="text-c3-regular-body-p2 text-[var(--c3-style-basic-fg-neutral)]">Systems are not scored; open one of the equipment assets below.</p>
          ) : score ? (
            <div className="flex flex-col gap-3">
              <div className="flex items-baseline gap-3">
                <span className="text-c3-bold-heading-h3">{formatPercent(score.risk)}</span>
                <RiskBandBadge band={score.riskBand} />
                <span className="text-c3-regular-label-l3 text-[var(--c3-style-basic-fg-neutral)]">chance of failure in the next 14 days · as of {formatDate(score.scoreDate)} · {score.modelVersion}</span>
              </div>
              <div>
                <div className="text-c3-bold-label-l2 mb-1">Top drivers</div>
                <ul className="list-disc pl-5 text-c3-regular-body-p2">
                  {(score.topDrivers ?? []).map((d) => <li key={d}>{d}</li>)}
                </ul>
              </div>
            </div>
          ) : (
            <p className="text-c3-regular-body-p2 text-[var(--c3-style-basic-fg-neutral)]">No risk score yet.</p>
          )}
        </Container>
      </div>

      {!isSystem && (
        <Container
          title="Sensor history"
          subtitle="Daily averages from the normalized readings; dashed lines mark failures."
          actions={
            <Tabs value={range} onValueChange={setRange} variant="boxed">
              <TabsList>
                {Object.keys(RANGES).map((r) => <TabsTrigger key={r} value={r}>{r}</TabsTrigger>)}
              </TabsList>
            </Tabs>
          }
        >
          {chartError && <ErrorMessage title="Could not load sensor history" message={chartError} />}
          {!history && !chartError && <Loading label="Evaluating metrics…" />}
          {sensorOptions && (
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
              {sensorOptions.map((opt, i) => (
                <EChart key={['t', 'v', 'p'][i]} option={opt} height={240} ariaLabel={['Temperature', 'Vibration', 'Pressure'][i] + ' over time'} />
              ))}
            </div>
          )}
        </Container>
      )}

      {!isSystem && (
        <Container title="Risk score history" subtitle="Weekly scores from the active model; dashed lines are the band thresholds.">
          {riskOption ? <EChart option={riskOption} height={240} ariaLabel="Risk score history" /> : <p className="text-c3-regular-body-p2 text-[var(--c3-style-basic-fg-neutral)]">No scores yet.</p>}
        </Container>
      )}

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Container title={`Work orders (${workOrders.length})`} contentWidth="full-width">
          <Table size="sm">
            <TableHeader>
              <TableRow><TableHead>Number</TableHead><TableHead>Type</TableHead><TableHead>Priority</TableHead><TableHead>Status</TableHead><TableHead>Opened</TableHead><TableHead>Due</TableHead><TableHead>Technician</TableHead></TableRow>
            </TableHeader>
            <TableBody>
              {workOrders.map((w) => (
                <TableRow key={w.id}>
                  <TableCell><Link className="text-[var(--c3-style-basic-fg-accent)] hover:underline" to={`/work-orders/${encodeURIComponent(w.id)}`}>{w.id}</Link></TableCell>
                  <TableCell>{w.workType}</TableCell>
                  <TableCell>{w.priority}</TableCell>
                  <TableCell><StatusBadge status={w.status} /></TableCell>
                  <TableCell>{formatDate(w.openedAt)}</TableCell>
                  <TableCell>{formatDate(w.dueDate)}</TableCell>
                  <TableCell>{w.technician?.name ?? '—'}</TableCell>
                </TableRow>
              ))}
              {workOrders.length === 0 && <TableRow><TableCell colSpan={7}>No work orders.</TableCell></TableRow>}
            </TableBody>
          </Table>
        </Container>
        <Container title={`Failures (${failures.length})`} contentWidth="full-width">
          <Table size="sm">
            <TableHeader>
              <TableRow><TableHead>When</TableHead><TableHead>Mode</TableHead><TableHead>Downtime (h)</TableHead><TableHead>Repair work order</TableHead></TableRow>
            </TableHeader>
            <TableBody>
              {failures.map((f) => (
                <TableRow key={f.id}>
                  <TableCell>{formatDateTime(f.failedAt)}</TableCell>
                  <TableCell>{f.failureMode}</TableCell>
                  <TableCell>{formatNumber(f.downtimeHours, 1)}</TableCell>
                  <TableCell>{f.repairWorkOrder ? <Link className="text-[var(--c3-style-basic-fg-accent)] hover:underline" to={`/work-orders/${encodeURIComponent(f.repairWorkOrder.id)}`}>{f.repairWorkOrder.id}</Link> : '—'}</TableCell>
                </TableRow>
              ))}
              {failures.length === 0 && <TableRow><TableCell colSpan={4}>No failures recorded.</TableCell></TableRow>}
            </TableBody>
          </Table>
        </Container>
      </div>
    </div>
  );
}
