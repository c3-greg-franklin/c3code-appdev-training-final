/**
 * Model page: the active (CHAMPION) version with its hold-out metrics, features and coefficients, the version history
 * table and the Admin-only "Score now" button.
 */
import React, { useEffect, useMemo, useState } from 'react';
import type { EChartsOption } from 'echarts';
import { Play } from 'lucide-react';
import { api, errorMessage } from '@/api/assetCareApi';
import type { AssetRiskModelVersion, ScoreResult } from '@/api/types';
import { useAppInfo } from '@/contexts/AppInfoProvider';
import { PageHeader } from '@/components/ui/page-header';
import { Container } from '@/components/ui/container';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { MetricCard, MetricCardHeader, MetricCardLabel, MetricCardValue, MetricCardCaption } from '@/components/ui/metric-card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { ErrorMessage } from '@/components/common/ErrorMessage';
import { Loading } from '@/components/common/Loading';
import { EChart, chartPalette } from '@/components/charts/EChart';
import { formatDate, formatDateTime, formatNumber, formatPercent } from '@/lib/format';

const STATUS_APPEARANCE: Record<string, 'success' | 'secondary' | 'info' | 'warning'> = {
  CHAMPION: 'success',
  CHALLENGER: 'info',
  CANDIDATE: 'warning',
  RETIRED: 'secondary',
};

export default function ModelPage() {
  const { info } = useAppInfo();
  const [versions, setVersions] = useState<AssetRiskModelVersion[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [scoring, setScoring] = useState(false);
  const [scoreResult, setScoreResult] = useState<ScoreResult | null>(null);
  const [scoreError, setScoreError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let cancelled = false;
    api.modelVersions()
      .then((r) => { if (!cancelled) { setVersions(r.objs ?? []); setError(null); } })
      .catch((err: unknown) => { if (!cancelled) setError(errorMessage(err)); });
    return () => { cancelled = true; };
  }, [reload]);

  const active = useMemo(() => versions?.find((v) => v.routeStatus === 'CHAMPION') ?? versions?.[0] ?? null, [versions]);

  const coefficientOption = useMemo<EChartsOption | null>(() => {
    if (!active?.coefficients) return null;
    const entries = Object.entries(active.coefficients).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]));
    const palette = chartPalette();
    return {
      tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
      grid: { left: 160, right: 24, top: 16, bottom: 32 },
      xAxis: { type: 'value' },
      yAxis: { type: 'category', data: entries.map(([name]) => name).reverse() },
      series: [
        {
          name: 'Coefficient',
          type: 'bar',
          data: entries.map(([, v]) => ({ value: v, itemStyle: { color: v >= 0 ? palette[3] : palette[1] } })).reverse(),
          label: { show: true, position: 'right', formatter: (p) => Number(p.value).toFixed(2) },
        },
      ],
    };
  }, [active]);

  const scoreNow = async () => {
    setScoring(true);
    setScoreError(null);
    try {
      const result = await api.scoreNow();
      setScoreResult(result);
      setReload((r) => r + 1);
    } catch (err: unknown) {
      setScoreError(errorMessage(err));
    } finally {
      setScoring(false);
    }
  };

  return (
    <div className="flex flex-col gap-4 p-6">
      <PageHeader
        title="Risk model"
        description="AssetRiskModel predicts the chance that a piece of equipment fails in the next 14 days."
        badges={active ? <Badge variant="soft" appearance={STATUS_APPEARANCE[active.routeStatus ?? ''] ?? 'secondary'}>{active.id} · {active.routeStatus}</Badge> : undefined}
        actions={
          info?.user.canScore ? (
            <Button variant="solid" appearance="accent" size="md" leadingIcon={<Play className="size-4" />} loading={scoring} onClick={scoreNow}>
              Score now
            </Button>
          ) : undefined
        }
      />
      {error && <ErrorMessage message={error} />}
      {scoreError && <ErrorMessage title="Scoring failed" message={scoreError} />}
      {scoreResult && (
        <Alert appearance="success">
          <AlertTitle>Scored {scoreResult.scoredAssets} assets with {scoreResult.modelVersion}</AlertTitle>
          <AlertDescription>
            {scoreResult.highCount} High · {scoreResult.mediumCount} Medium · {scoreResult.lowCount} Low — {scoreResult.rowsWritten} score rows written at {formatDateTime(scoreResult.scoredAt)}.
          </AlertDescription>
        </Alert>
      )}
      {!versions && !error && <Loading />}
      {versions && !active && (
        <Container title="No model yet">
          <p className="text-c3-regular-body-p2">Run <code>AssetRiskService.train()</code> and <code>AssetRiskService.promote(&apos;asset-risk-v1&apos;)</code>, or <code>AssetCareSetup.run()</code>.</p>
        </Container>
      )}
      {active && (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Kpi label="AUC (hold-out)" value={formatNumber(active.auc, 3)} caption={`${active.holdoutRows ?? 0} hold-out rows`} />
            <Kpi label="Precision @ High" value={formatPercent(active.precisionAtHigh)} caption={`risk ≥ ${info ? formatPercent(info.riskBandHigh) : 'High'}`} />
            <Kpi label="Recall @ High" value={formatPercent(active.recallAtHigh)} caption="share of real failures flagged" />
            <Kpi label="Last scored" value={active.lastScoredAt ? formatDateTime(active.lastScoredAt).slice(0, 16) : '—'} caption={`trained ${formatDateTime(active.trainedAt)}`} />
          </div>
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            <Container title="Active version" subtitle={active.notes ?? undefined}>
              <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-c3-regular-body-p2">
                <dt className="text-[var(--c3-style-basic-fg-neutral)]">Version</dt><dd>{active.id} (v{active.versionNumber})</dd>
                <dt className="text-[var(--c3-style-basic-fg-neutral)]">Route status</dt><dd>{active.routeStatus}</dd>
                <dt className="text-[var(--c3-style-basic-fg-neutral)]">Algorithm</dt><dd>StandardScaler, then LogisticRegression (class_weight=balanced)</dd>
                <dt className="text-[var(--c3-style-basic-fg-neutral)]">Training rows</dt><dd>{active.trainingRows} ({formatDate(active.trainStart)} to {formatDate(active.trainEnd)})</dd>
                <dt className="text-[var(--c3-style-basic-fg-neutral)]">Hold-out rows</dt><dd>{active.holdoutRows} ({formatDate(active.trainEnd)} to {formatDate(active.holdoutEnd)})</dd>
                <dt className="text-[var(--c3-style-basic-fg-neutral)]">Intercept</dt><dd>{formatNumber(active.intercept, 3)}</dd>
                <dt className="text-[var(--c3-style-basic-fg-neutral)]">Features</dt>
                <dd className="flex flex-wrap gap-1">{(active.featureNames ?? []).map((f) => <Badge key={f} variant="outline" appearance="secondary">{f}</Badge>)}</dd>
              </dl>
            </Container>
            <Container title="Coefficients" subtitle="Effect of one standard deviation of each feature on the log-odds of failure.">
              {coefficientOption ? <EChart option={coefficientOption} height={260} ariaLabel="Model coefficients" /> : <p>—</p>}
            </Container>
          </div>
          <Container title="Version history" contentWidth="full-width">
            <Table size="sm">
              <TableHeader>
                <TableRow>
                  <TableHead>Version</TableHead><TableHead>Status</TableHead><TableHead>AUC</TableHead><TableHead>Precision @ High</TableHead><TableHead>Recall @ High</TableHead><TableHead>Features</TableHead><TableHead>Trained</TableHead><TableHead>Last scored</TableHead><TableHead>Notes</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {versions!.map((v) => (
                  <TableRow key={v.id}>
                    <TableCell>{v.id}</TableCell>
                    <TableCell><Badge variant="soft" appearance={STATUS_APPEARANCE[v.routeStatus ?? ''] ?? 'secondary'}>{v.routeStatus ?? '—'}</Badge></TableCell>
                    <TableCell>{formatNumber(v.auc, 3)}</TableCell>
                    <TableCell>{formatPercent(v.precisionAtHigh)}</TableCell>
                    <TableCell>{formatPercent(v.recallAtHigh)}</TableCell>
                    <TableCell>{(v.featureNames ?? []).length}: {(v.featureNames ?? []).join(', ')}</TableCell>
                    <TableCell>{formatDateTime(v.trainedAt)}</TableCell>
                    <TableCell>{formatDateTime(v.lastScoredAt)}</TableCell>
                    <TableCell>{v.notes ?? ''}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Container>
        </>
      )}
    </div>
  );
}

function Kpi({ label, value, caption }: { label: string; value: string; caption: string }) {
  return (
    <MetricCard>
      <MetricCardHeader><MetricCardLabel>{label}</MetricCardLabel></MetricCardHeader>
      <MetricCardValue>{value}</MetricCardValue>
      <MetricCardCaption>{caption}</MetricCardCaption>
    </MetricCard>
  );
}
