/**
 * Dashboard: four KPI tiles, a risk-by-site chart and the top-10 at-risk assets.
 *
 * Every number is a direct `fetchCount` / `fetch` on the entity types, so a Technician only sees their own site's
 * figures. Tiles and chart bars link to the filtered list behind them.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import type { EChartsOption } from 'echarts';
import { api, and, daysBefore, errorMessage, OPEN_FILTER, quote } from '@/api/assetCareApi';
import type { AssetRiskScore } from '@/api/types';
import { useAppInfo } from '@/contexts/AppInfoProvider';
import { PageHeader } from '@/components/ui/page-header';
import { Container } from '@/components/ui/container';
import { MetricCard, MetricCardHeader, MetricCardLabel, MetricCardValue, MetricCardCaption } from '@/components/ui/metric-card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { ErrorMessage } from '@/components/common/ErrorMessage';
import { Loading } from '@/components/common/Loading';
import { RiskBandBadge } from '@/components/common/RiskBandBadge';
import { BAND_COLORS, EChart } from '@/components/charts/EChart';
import { formatPercent } from '@/lib/format';

interface Tiles {
  highRisk: number;
  openWorkOrders: number;
  overdueWorkOrders: number;
  failures90d: number;
}

const BANDS = ['High', 'Medium', 'Low'] as const;

export default function DashboardPage() {
  const { info, error: infoError } = useAppInfo();
  const navigate = useNavigate();
  const [tiles, setTiles] = useState<Tiles | null>(null);
  const [scores, setScores] = useState<AssetRiskScore[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const dataAsOf = info?.dataAsOf;

  useEffect(() => {
    if (!dataAsOf) return;
    let cancelled = false;
    const currentScores = `scoreDate == dateTime(${quote(dataAsOf)})`;
    (async () => {
      try {
        const overdueFilter = await api.overdueFilter();
        const [highRisk, openWorkOrders, overdueWorkOrders, failures90d, bySite] = await Promise.all([
          api.riskScoreCount(and(currentScores, "riskBand == 'High'")),
          api.workOrderCount(OPEN_FILTER),
          api.workOrderCount(overdueFilter),
          api.failureCount(`failedAt >= dateTime(${quote(daysBefore(dataAsOf, 90))})`),
          api.riskScores({
            filter: currentScores,
            include: 'id, risk, riskBand, topDrivers, asset.id, asset.name, asset.assetType, asset.site.id, asset.site.name',
            order: 'descending(risk)',
            limit: 500,
          }),
        ]);
        if (cancelled) return;
        setTiles({ highRisk, openWorkOrders, overdueWorkOrders, failures90d });
        setScores(bySite.objs ?? []);
        setError(null);
      } catch (err: unknown) {
        if (!cancelled) setError(errorMessage(err));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [dataAsOf]);

  const siteChart = useMemo<{ option: EChartsOption; sites: { id: string; name: string }[] } | null>(() => {
    if (!scores) return null;
    const sites = new Map<string, string>();
    const counts = new Map<string, Record<string, number>>();
    scores.forEach((s) => {
      const siteId = s.asset?.site?.id ?? 'unknown';
      sites.set(siteId, s.asset?.site?.name ?? siteId);
      const row = counts.get(siteId) ?? { High: 0, Medium: 0, Low: 0 };
      row[s.riskBand ?? 'Low'] = (row[s.riskBand ?? 'Low'] ?? 0) + 1;
      counts.set(siteId, row);
    });
    const siteList = Array.from(sites.entries()).map(([id, name]) => ({ id, name }));
    const colors = BAND_COLORS();
    return {
      sites: siteList,
      option: {
        tooltip: { trigger: 'axis' },
        legend: { top: 0 },
        xAxis: { type: 'category', data: siteList.map((s) => s.name) },
        yAxis: { type: 'value', minInterval: 1 },
        series: BANDS.map((band) => ({
          name: band,
          type: 'bar',
          stack: 'band',
          itemStyle: { color: colors[band] },
          data: siteList.map((s) => counts.get(s.id)?.[band] ?? 0),
        })),
      },
    };
  }, [scores]);

  const top10 = useMemo(() => (scores ?? []).slice(0, 10), [scores]);

  if (infoError) return <div className="p-6"><ErrorMessage title="Could not load app info" message={infoError} /></div>;

  return (
    <div className="flex flex-col gap-4 p-6">
      <PageHeader
        title="Dashboard"
        description={dataAsOf ? `Equipment risk and maintenance status as of ${dataAsOf.slice(0, 10)}` : undefined}
      />
      {error && <ErrorMessage message={error} />}
      {!tiles && !error && <Loading />}
      {tiles && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Tile label="Assets at High risk" value={tiles.highRisk} to="/assets?band=High" caption="Current risk band" />
          <Tile label="Open work orders" value={tiles.openWorkOrders} to="/work-orders?open=true" caption="Open or In Progress" />
          <Tile label="Overdue work orders" value={tiles.overdueWorkOrders} to="/work-orders?overdue=true" caption="Open and past due date" />
          <Tile label="Failures (last 90 days)" value={tiles.failures90d} to="/assets?failures=90d" caption="Assets with a recent failure" />
        </div>
      )}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Container title="Risk by site" subtitle="Equipment assets per risk band. Click a bar to open the list.">
          {siteChart && siteChart.sites.length > 0 ? (
            <ChartWithClick
              option={siteChart.option}
              onClick={(siteIndex, band) => {
                const site = siteChart.sites[siteIndex];
                if (site) navigate(`/assets?site=${encodeURIComponent(site.id)}&band=${band}`);
              }}
            />
          ) : scores ? (
            <p className="text-c3-regular-body-p2 text-[var(--c3-style-basic-fg-neutral)]">No risk scores yet. Run AssetRiskService.score.</p>
          ) : (
            <Loading />
          )}
        </Container>
        <Container title="Top 10 at-risk assets" contentWidth="full-width">
          <Table size="sm">
            <TableHeader>
              <TableRow>
                <TableHead>Asset</TableHead>
                <TableHead>Site</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>Risk</TableHead>
                <TableHead>Band</TableHead>
                <TableHead>Top driver</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {top10.map((s) => (
                <TableRow key={s.id}>
                  <TableCell>
                    <Link className="text-[var(--c3-style-basic-fg-accent)] hover:underline" to={`/assets/${encodeURIComponent(s.asset?.id ?? '')}`}>
                      {s.asset?.name ?? s.asset?.id}
                    </Link>
                    <div className="text-c3-regular-label-l3 text-[var(--c3-style-basic-fg-neutral)]">{s.asset?.id}</div>
                  </TableCell>
                  <TableCell>{s.asset?.site?.name}</TableCell>
                  <TableCell>{s.asset?.assetType}</TableCell>
                  <TableCell>{formatPercent(s.risk)}</TableCell>
                  <TableCell><RiskBandBadge band={s.riskBand} /></TableCell>
                  <TableCell className="max-w-[260px] truncate">{s.topDrivers?.[0] ?? '—'}</TableCell>
                </TableRow>
              ))}
              {scores && top10.length === 0 && (
                <TableRow><TableCell colSpan={6}>No scores to show.</TableCell></TableRow>
              )}
            </TableBody>
          </Table>
        </Container>
      </div>
    </div>
  );
}

function Tile({ label, value, to, caption }: { label: string; value: number; to: string; caption: string }) {
  const navigate = useNavigate();
  return (
    <MetricCard interactive onClick={() => navigate(to)} onKeyDown={(e) => { if (e.key === 'Enter') navigate(to); }} className="cursor-pointer">
      <MetricCardHeader>
        <MetricCardLabel>{label}</MetricCardLabel>
      </MetricCardHeader>
      <MetricCardValue>{value}</MetricCardValue>
      <MetricCardCaption>{caption}</MetricCardCaption>
    </MetricCard>
  );
}

function ChartWithClick({ option, onClick }: { option: EChartsOption; onClick: (siteIndex: number, band: string) => void }) {
  return (
    <EChart
      option={option}
      height={300}
      ariaLabel="Risk band counts per site"
      onEvents={{
        click: (params: { dataIndex: number; seriesName: string }) => onClick(params.dataIndex, params.seriesName),
      }}
    />
  );
}
