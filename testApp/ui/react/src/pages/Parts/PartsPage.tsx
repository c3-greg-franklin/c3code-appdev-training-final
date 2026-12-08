/**
 * Parts & Cost: every PartUsage record, filterable by site and supplier, with a total-cost tile for the current
 * filters. All numbers are direct `fetch` / `fetchCount` / `evaluate` calls on PartUsage, so role and data
 * permissions decide what each user sees.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { api, and, errorMessage, quote } from '@/api/assetCareApi';
import type { PartsTotal, PartUsage, Site } from '@/api/types';
import { PageHeader } from '@/components/ui/page-header';
import { Container } from '@/components/ui/container';
import { MetricCard, MetricCardCaption, MetricCardHeader, MetricCardLabel, MetricCardValue } from '@/components/ui/metric-card';
import { Pagination } from '@/components/ui/pagination';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { ErrorMessage } from '@/components/common/ErrorMessage';
import { FilterSelect } from '@/components/common/FilterSelect';
import { Loading } from '@/components/common/Loading';
import { formatCurrency, formatDate } from '@/lib/format';

const PAGE_SIZE = 25;
const INCLUDE = 'id, partNumber, description, quantity, totalCost, supplier, usedAt, workOrder.id';

export default function PartsPage() {
  const [params, setParams] = useSearchParams();
  const [sites, setSites] = useState<Site[]>([]);
  const [suppliers, setSuppliers] = useState<string[]>([]);
  const [rows, setRows] = useState<PartUsage[] | null>(null);
  const [count, setCount] = useState(0);
  const [total, setTotal] = useState<PartsTotal | null>(null);
  const [error, setError] = useState<string | null>(null);

  const site = params.get('site');
  const supplier = params.get('supplier');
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
    Promise.all([api.sites(), api.partSuppliers()])
      .then(([s, sup]) => {
        if (!cancelled) {
          setSites(s.objs ?? []);
          setSuppliers(sup);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(errorMessage(err));
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const filter = useMemo(
    () => and(site && `workOrder.asset.site.id == ${quote(site)}`, supplier && `supplier == ${quote(supplier)}`),
    [site, supplier]
  );

  // Total tile follows the filters, not the page.
  useEffect(() => {
    let cancelled = false;
    setTotal(null);
    api
      .partsTotal(filter)
      .then((t) => {
        if (!cancelled) setTotal(t);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(errorMessage(err));
      });
    return () => {
      cancelled = true;
    };
  }, [filter]);

  useEffect(() => {
    let cancelled = false;
    setRows(null);
    (async () => {
      try {
        const spec = { filter, include: INCLUDE, order: 'descending(usedAt), id', limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE };
        const [result, n] = await Promise.all([api.partUsages(spec), api.partUsageCount(filter)]);
        if (cancelled) return;
        setRows(result.objs ?? []);
        setCount(n);
        setError(null);
      } catch (err: unknown) {
        if (!cancelled) setError(errorMessage(err));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [filter, page]);

  const pageCount = Math.max(1, Math.ceil(count / PAGE_SIZE));
  const siteName = site ? sites.find((s) => s.id === site)?.name ?? site : null;
  const scope = [siteName ?? 'All sites', supplier ?? 'all suppliers'].join(' · ');

  return (
    <div className="flex flex-col gap-4 p-6">
      <PageHeader title="Parts & Cost" description="Parts used on work orders, with their cost and supplier." />
      {error && <ErrorMessage message={error} />}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(240px,320px)_1fr]">
        <MetricCard>
          <MetricCardHeader>
            <MetricCardLabel>Total parts cost</MetricCardLabel>
          </MetricCardHeader>
          <MetricCardValue>{total ? formatCurrency(total.totalCost) : '…'}</MetricCardValue>
          <MetricCardCaption>{total ? `${total.lines.toLocaleString('en-US')} part lines · ${scope}` : scope}</MetricCardCaption>
        </MetricCard>
        <Container>
          <div className="flex flex-wrap items-end gap-4">
            <FilterSelect
              id="p-site"
              label="Site"
              value={site}
              options={sites.map((s) => ({ value: s.id, label: s.name ?? s.id }))}
              onChange={(v) => setParam('site', v)}
              allLabel="All sites"
            />
            <FilterSelect
              id="p-supplier"
              label="Supplier"
              value={supplier}
              options={suppliers.map((s) => ({ value: s, label: s }))}
              onChange={(v) => setParam('supplier', v)}
              allLabel="All suppliers"
            />
          </div>
        </Container>
      </div>
      <Container
        contentWidth="full-width"
        footer={
          <Pagination
            type="full"
            page={page}
            pageCount={pageCount}
            totalItems={count}
            pageSize={PAGE_SIZE}
            showItemsPerPage={false}
            onPageChange={(p) => setParam('page', String(p))}
            aria-label="Parts pagination"
          />
        }
      >
        {!rows && !error ? (
          <Loading />
        ) : (
          <Table size="sm">
            <TableHeader>
              <TableRow>
                <TableHead>Part number</TableHead>
                <TableHead>Description</TableHead>
                <TableHead>Work order</TableHead>
                <TableHead className="text-right">Quantity</TableHead>
                <TableHead className="text-right">Total cost</TableHead>
                <TableHead>Supplier</TableHead>
                <TableHead>Used on</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {(rows ?? []).map((p) => (
                <TableRow key={p.id}>
                  <TableCell>{p.partNumber ?? '—'}</TableCell>
                  <TableCell>{p.description ?? '—'}</TableCell>
                  <TableCell>
                    {p.workOrder?.id ? (
                      <Link className="text-[var(--c3-style-basic-fg-accent)] hover:underline" to={`/work-orders/${encodeURIComponent(p.workOrder.id)}`}>
                        {p.workOrder.id}
                      </Link>
                    ) : (
                      '—'
                    )}
                  </TableCell>
                  <TableCell className="text-right">{p.quantity ?? '—'}</TableCell>
                  <TableCell className="text-right">{formatCurrency(p.totalCost)}</TableCell>
                  <TableCell>{p.supplier ?? '—'}</TableCell>
                  <TableCell>{formatDate(p.usedAt)}</TableCell>
                </TableRow>
              ))}
              {rows && rows.length === 0 && (
                <TableRow>
                  <TableCell colSpan={7}>No parts match these filters.</TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        )}
      </Container>
    </div>
  );
}
