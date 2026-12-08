/**
 * Assets list with site / type / risk-band filters. Reads `Asset` directly (with `latestRiskScore`) so the current
 * risk needs no join; the URL carries the filters so Dashboard tiles can deep-link here.
 *
 * Deliberately no "days since last maintenance" column: that is the warm-up exercise of the training.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { api, and, daysBefore, errorMessage, quote } from '@/api/assetCareApi';
import type { Asset, Site } from '@/api/types';
import { useAppInfo } from '@/contexts/AppInfoProvider';
import { PageHeader } from '@/components/ui/page-header';
import { Container } from '@/components/ui/container';
import { Badge } from '@/components/ui/badge';
import { Pagination } from '@/components/ui/pagination';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { ErrorMessage } from '@/components/common/ErrorMessage';
import { FilterSelect } from '@/components/common/FilterSelect';
import { Loading } from '@/components/common/Loading';
import { RiskBandBadge, StatusBadge } from '@/components/common/RiskBandBadge';
import { formatPercent } from '@/lib/format';

const ASSET_TYPES = ['System', 'Pump', 'Motor', 'Compressor', 'Generator', 'Conveyor', 'HVAC Unit'];
const BANDS = ['High', 'Medium', 'Low'];
const PAGE_SIZE = 24;

export default function AssetsPage() {
  const { info } = useAppInfo();
  const [params, setParams] = useSearchParams();
  const [sites, setSites] = useState<Site[]>([]);
  const [rows, setRows] = useState<Asset[] | null>(null);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const site = params.get('site');
  const assetType = params.get('type');
  const band = params.get('band');
  const failures = params.get('failures');
  const page = Math.max(1, Number(params.get('page') ?? '1'));

  const setParam = (key: string, value: string | null) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    if (key !== 'page') next.delete('page');
    setParams(next);
  };

  useEffect(() => {
    let cancelled = false;
    api.sites().then((r) => { if (!cancelled) setSites(r.objs ?? []); }).catch((err: unknown) => { if (!cancelled) setError(errorMessage(err)); });
    return () => { cancelled = true; };
  }, []);

  const filter = useMemo(
    () =>
      and(
        site && `site.id == ${quote(site)}`,
        assetType && `assetType == ${quote(assetType)}`,
        band && `latestRiskScore.riskBand == ${quote(band)}`,
        failures && info ? `failures.failedAt >= dateTime(${quote(daysBefore(info.dataAsOf, 90))})` : null
      ),
    [site, assetType, band, failures, info]
  );

  useEffect(() => {
    let cancelled = false;
    setRows(null);
    (async () => {
      try {
        const spec = {
          filter,
          include: 'id, name, assetType, site.id, site.name, criticality, status, latestRiskScore.risk, latestRiskScore.riskBand',
          order: 'descending(latestRiskScore.risk), ascending(id)',
          limit: PAGE_SIZE,
          offset: (page - 1) * PAGE_SIZE,
        };
        const [result, count] = await Promise.all([api.assets(spec), api.assetCount(filter)]);
        if (cancelled) return;
        setRows(result.objs ?? []);
        setTotal(count);
        setError(null);
      } catch (err: unknown) {
        if (!cancelled) setError(errorMessage(err));
      }
    })();
    return () => { cancelled = true; };
  }, [filter, page]);

  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="flex flex-col gap-4 p-6">
      <PageHeader title="Assets" description="Systems and equipment at every site, with their current failure risk." />
      {error && <ErrorMessage message={error} />}
      <Container>
        <div className="flex flex-wrap items-end gap-4">
          <FilterSelect id="f-site" label="Site" value={site} options={sites.map((s) => ({ value: s.id, label: s.name ?? s.id }))} onChange={(v) => setParam('site', v)} allLabel="All sites" />
          <FilterSelect id="f-type" label="Type" value={assetType} options={ASSET_TYPES.map((t) => ({ value: t, label: t }))} onChange={(v) => setParam('type', v)} allLabel="All types" />
          <FilterSelect id="f-band" label="Risk band" value={band} options={BANDS.map((b) => ({ value: b, label: b }))} onChange={(v) => setParam('band', v)} allLabel="All bands" />
          {failures && (
            <Badge variant="soft" appearance="info" onDelete={() => setParam('failures', null)}>
              Failed in the last 90 days
            </Badge>
          )}
        </div>
      </Container>
      <Container contentWidth="full-width" footer={
        <Pagination type="full" page={page} pageCount={pageCount} totalItems={total} pageSize={PAGE_SIZE} showItemsPerPage={false} onPageChange={(p) => setParam('page', String(p))} aria-label="Assets pagination" />
      }>
        {!rows && !error ? (
          <Loading />
        ) : (
          <Table size="sm">
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Id</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>Site</TableHead>
                <TableHead>Criticality</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Current risk</TableHead>
                <TableHead>Band</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {(rows ?? []).map((a) => (
                <TableRow key={a.id}>
                  <TableCell>
                    <Link className="text-[var(--c3-style-basic-fg-accent)] hover:underline" to={`/assets/${encodeURIComponent(a.id)}`}>{a.name}</Link>
                  </TableCell>
                  <TableCell className="font-mono text-c3-regular-label-l3">{a.id}</TableCell>
                  <TableCell>{a.assetType}</TableCell>
                  <TableCell>{a.site?.name}</TableCell>
                  <TableCell>{a.criticality}</TableCell>
                  <TableCell><StatusBadge status={a.status} /></TableCell>
                  <TableCell>{a.assetType === 'System' ? '—' : formatPercent(a.latestRiskScore?.risk)}</TableCell>
                  <TableCell>{a.assetType === 'System' ? <span className="text-[var(--c3-style-basic-fg-neutral)]">n/a</span> : <RiskBandBadge band={a.latestRiskScore?.riskBand} />}</TableCell>
                </TableRow>
              ))}
              {rows && rows.length === 0 && (
                <TableRow><TableCell colSpan={8}>No assets match these filters.</TableCell></TableRow>
              )}
            </TableBody>
          </Table>
        )}
      </Container>
    </div>
  );
}
