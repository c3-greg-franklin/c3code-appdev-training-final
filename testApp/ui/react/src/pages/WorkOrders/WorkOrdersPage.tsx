/**
 * Work Orders list: site / status / type / priority filters plus an Overdue toggle. Admin and Technician change a
 * work order's status inline through `WorkOrder.changeStatus` (the server enforces who may do that).
 */
import React, { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { api, and, errorMessage, OPEN_FILTER, quote } from '@/api/assetCareApi';
import { WORK_ORDER_PRIORITIES, WORK_ORDER_STATUSES, WORK_ORDER_TYPES, type Site, type WorkOrder, type WorkOrderStatus } from '@/api/types';
import { useAppInfo } from '@/contexts/AppInfoProvider';
import { PageHeader } from '@/components/ui/page-header';
import { Container } from '@/components/ui/container';
import { Badge } from '@/components/ui/badge';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Combobox } from '@/components/ui/combobox';
import { Pagination } from '@/components/ui/pagination';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { ErrorMessage } from '@/components/common/ErrorMessage';
import { FilterSelect } from '@/components/common/FilterSelect';
import { Loading } from '@/components/common/Loading';
import { StatusBadge } from '@/components/common/RiskBandBadge';
import { formatDate, isOverdue } from '@/lib/format';

const PAGE_SIZE = 25;
const INCLUDE = 'id, workType, priority, status, openedAt, dueDate, asset.id, asset.name, asset.site.name, technician.id, technician.name';

export default function WorkOrdersPage() {
  const { info } = useAppInfo();
  const [params, setParams] = useSearchParams();
  const [sites, setSites] = useState<Site[]>([]);
  const [rows, setRows] = useState<WorkOrder[] | null>(null);
  const [total, setTotal] = useState(0);
  const [overdueFilter, setOverdueFilter] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  const site = params.get('site');
  const status = params.get('status');
  const workType = params.get('type');
  const priority = params.get('priority');
  const open = params.get('open') === 'true';
  const overdue = params.get('overdue') === 'true';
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
    Promise.all([api.sites(), api.overdueFilter()])
      .then(([s, f]) => { if (!cancelled) { setSites(s.objs ?? []); setOverdueFilter(f); } })
      .catch((err: unknown) => { if (!cancelled) setError(errorMessage(err)); });
    return () => { cancelled = true; };
  }, []);

  const filter = useMemo(
    () =>
      and(
        site && `asset.site.id == ${quote(site)}`,
        status && `status == ${quote(status)}`,
        workType && `workType == ${quote(workType)}`,
        priority && `priority == ${quote(priority)}`,
        open && OPEN_FILTER,
        overdue && overdueFilter
      ),
    [site, status, workType, priority, open, overdue, overdueFilter]
  );

  useEffect(() => {
    if (overdue && !overdueFilter) return; // wait for the server's overdue definition
    let cancelled = false;
    setRows(null);
    (async () => {
      try {
        const spec = { filter, include: INCLUDE, order: 'descending(openedAt)', limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE };
        const [result, count] = await Promise.all([api.workOrders(spec), api.workOrderCount(filter)]);
        if (cancelled) return;
        setRows(result.objs ?? []);
        setTotal(count);
        setError(null);
      } catch (err: unknown) {
        if (!cancelled) setError(errorMessage(err));
      }
    })();
    return () => { cancelled = true; };
  }, [filter, page, overdue, overdueFilter, reloadToken]);

  const changeStatus = async (id: string, next: WorkOrderStatus) => {
    try {
      await api.changeStatus(id, next);
      setActionError(null);
      setReloadToken((t) => t + 1);
    } catch (err: unknown) {
      setActionError(errorMessage(err));
    }
  };

  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const canChange = Boolean(info?.user.canChangeStatus);

  return (
    <div className="flex flex-col gap-4 p-6">
      <PageHeader title="Work orders" description="Maintenance work from the CMMS export. Open and In Progress count as open." />
      {error && <ErrorMessage message={error} />}
      {actionError && <ErrorMessage title="Status change rejected" message={actionError} />}
      <Container>
        <div className="flex flex-wrap items-end gap-4">
          <FilterSelect id="w-site" label="Site" value={site} options={sites.map((s) => ({ value: s.id, label: s.name ?? s.id }))} onChange={(v) => setParam('site', v)} allLabel="All sites" />
          <FilterSelect id="w-status" label="Status" value={status} options={WORK_ORDER_STATUSES.map((s) => ({ value: s, label: s }))} onChange={(v) => setParam('status', v)} allLabel="All statuses" />
          <FilterSelect id="w-type" label="Type" value={workType} options={WORK_ORDER_TYPES.map((s) => ({ value: s, label: s }))} onChange={(v) => setParam('type', v)} allLabel="All types" />
          <FilterSelect id="w-priority" label="Priority" value={priority} options={WORK_ORDER_PRIORITIES.map((s) => ({ value: s, label: s }))} onChange={(v) => setParam('priority', v)} allLabel="All priorities" />
          <div className="flex items-center gap-2 pb-1">
            <Switch id="w-overdue" size="sm" checked={overdue} onCheckedChange={(v) => setParam('overdue', v ? 'true' : null)} />
            <Label htmlFor="w-overdue">Overdue only</Label>
          </div>
          {open && (
            <Badge variant="soft" appearance="info" onDelete={() => setParam('open', null)}>Open or In Progress</Badge>
          )}
        </div>
      </Container>
      <Container contentWidth="full-width" footer={
        <Pagination type="full" page={page} pageCount={pageCount} totalItems={total} pageSize={PAGE_SIZE} showItemsPerPage={false} onPageChange={(p) => setParam('page', String(p))} aria-label="Work orders pagination" />
      }>
        {!rows && !error ? (
          <Loading />
        ) : (
          <Table size="sm">
            <TableHeader>
              <TableRow>
                <TableHead>Number</TableHead>
                <TableHead>Asset</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>Priority</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Opened</TableHead>
                <TableHead>Due</TableHead>
                <TableHead>Technician</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {(rows ?? []).map((w) => {
                const late = info ? isOverdue(w.status, w.dueDate, info.dataAsOf) : false;
                return (
                  <TableRow key={w.id}>
                    <TableCell><Link className="text-[var(--c3-style-basic-fg-accent)] hover:underline" to={`/work-orders/${encodeURIComponent(w.id)}`}>{w.id}</Link></TableCell>
                    <TableCell>
                      <Link className="text-[var(--c3-style-basic-fg-accent)] hover:underline" to={`/assets/${encodeURIComponent(w.asset?.id ?? '')}`}>{w.asset?.name ?? w.asset?.id}</Link>
                      <div className="text-c3-regular-label-l3 text-[var(--c3-style-basic-fg-neutral)]">{w.asset?.site?.name}</div>
                    </TableCell>
                    <TableCell>{w.workType}</TableCell>
                    <TableCell>{w.priority}</TableCell>
                    <TableCell>
                      {canChange ? (
                        <Combobox
                          size="sm"
                          aria-label={`Status of ${w.id}`}
                          options={WORK_ORDER_STATUSES.map((s) => ({ value: s, label: s }))}
                          value={w.status ?? null}
                          onValueChange={(v) => { if (v && v !== w.status) changeStatus(w.id, v as WorkOrderStatus); }}
                          className="min-w-[140px]"
                        />
                      ) : (
                        <StatusBadge status={w.status} />
                      )}
                    </TableCell>
                    <TableCell>{formatDate(w.openedAt)}</TableCell>
                    <TableCell>
                      <span className={late ? 'text-[var(--c3-style-basic-fg-danger)]' : undefined}>{formatDate(w.dueDate)}</span>
                      {late && <Badge variant="soft" appearance="danger" className="ml-2">Overdue</Badge>}
                    </TableCell>
                    <TableCell>{w.technician?.name ?? '—'}</TableCell>
                  </TableRow>
                );
              })}
              {rows && rows.length === 0 && <TableRow><TableCell colSpan={8}>No work orders match these filters.</TableCell></TableRow>}
            </TableBody>
          </Table>
        )}
      </Container>
    </div>
  );
}
