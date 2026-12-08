/**
 * Work order page: every field, the asset and technician, a status control (when the user may change it) and the
 * "Parts used" panel that attendees fill in during training step 3.
 */
import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { api, errorMessage } from '@/api/assetCareApi';
import { WORK_ORDER_STATUSES, type WorkOrder, type WorkOrderStatus } from '@/api/types';
import { useAppInfo } from '@/contexts/AppInfoProvider';
import { PageHeader } from '@/components/ui/page-header';
import { Container } from '@/components/ui/container';
import { Badge } from '@/components/ui/badge';
import { Combobox } from '@/components/ui/combobox';
import { Label } from '@/components/ui/label';
import { ErrorMessage } from '@/components/common/ErrorMessage';
import { Loading } from '@/components/common/Loading';
import { StatusBadge } from '@/components/common/RiskBandBadge';
import { formatDate, formatDateTime, formatNumber, isOverdue } from '@/lib/format';

const INCLUDE =
  'id, workType, priority, status, openedAt, closedAt, dueDate, description, laborHours, asset.id, asset.name, asset.assetType, asset.site.id, asset.site.name, technician.id, technician.name, technician.email, technician.skill';

export default function WorkOrderDetailPage() {
  const { id = '' } = useParams();
  const { info } = useAppInfo();
  const [wo, setWo] = useState<WorkOrder | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    api.workOrder(id, INCLUDE)
      .then((w) => {
        if (cancelled) return;
        if (!w) {
          setError(`Work order ${id} does not exist or is not visible to you.`);
          return;
        }
        setWo(w);
        setError(null);
      })
      .catch((err: unknown) => { if (!cancelled) setError(errorMessage(err)); });
    return () => { cancelled = true; };
  }, [id]);

  const changeStatus = async (next: WorkOrderStatus) => {
    try {
      await api.changeStatus(id, next);
      const refreshed = await api.workOrder(id, INCLUDE);
      setWo(refreshed);
      setActionError(null);
    } catch (err: unknown) {
      setActionError(errorMessage(err));
    }
  };

  if (error) return <div className="p-6"><ErrorMessage title="Could not load work order" message={error} /></div>;
  if (!wo) return <Loading />;

  const late = info ? isOverdue(wo.status, wo.dueDate, info.dataAsOf) : false;
  const canChange = Boolean(info?.user.canChangeStatus);

  return (
    <div className="flex flex-col gap-4 p-6">
      <PageHeader
        breadcrumbs={[{ label: 'Work orders', href: '#/work-orders' }, { label: wo.id }]}
        title={wo.id}
        description={wo.description}
        badges={<><StatusBadge status={wo.status} />{late && <Badge variant="soft" appearance="danger">Overdue</Badge>}</>}
        actions={
          canChange ? (
            <div className="flex items-center gap-2">
              <Label htmlFor="wo-status">Change status</Label>
              <Combobox
                id="wo-status"
                size="sm"
                options={WORK_ORDER_STATUSES.map((s) => ({ value: s, label: s }))}
                value={wo.status ?? null}
                onValueChange={(v) => { if (v && v !== wo.status) changeStatus(v as WorkOrderStatus); }}
                className="min-w-[160px]"
              />
            </div>
          ) : undefined
        }
      />
      {actionError && <ErrorMessage title="Status change rejected" message={actionError} />}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Container title="Work order">
          <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-c3-regular-body-p2">
            <dt className="text-[var(--c3-style-basic-fg-neutral)]">Type</dt><dd>{wo.workType}</dd>
            <dt className="text-[var(--c3-style-basic-fg-neutral)]">Priority</dt><dd>{wo.priority}</dd>
            <dt className="text-[var(--c3-style-basic-fg-neutral)]">Status</dt><dd><StatusBadge status={wo.status} /></dd>
            <dt className="text-[var(--c3-style-basic-fg-neutral)]">Opened</dt><dd>{formatDateTime(wo.openedAt)}</dd>
            <dt className="text-[var(--c3-style-basic-fg-neutral)]">Closed</dt><dd>{formatDateTime(wo.closedAt)}</dd>
            <dt className="text-[var(--c3-style-basic-fg-neutral)]">Due</dt><dd className={late ? 'text-[var(--c3-style-basic-fg-danger)]' : undefined}>{formatDate(wo.dueDate)}</dd>
            <dt className="text-[var(--c3-style-basic-fg-neutral)]">Labour hours</dt><dd>{formatNumber(wo.laborHours, 1)}</dd>
          </dl>
        </Container>
        <Container title="Asset">
          {wo.asset ? (
            <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-c3-regular-body-p2">
              <dt className="text-[var(--c3-style-basic-fg-neutral)]">Name</dt>
              <dd><Link className="text-[var(--c3-style-basic-fg-accent)] hover:underline" to={`/assets/${encodeURIComponent(wo.asset.id)}`}>{wo.asset.name}</Link></dd>
              <dt className="text-[var(--c3-style-basic-fg-neutral)]">Id</dt><dd className="font-mono text-c3-regular-label-l3">{wo.asset.id}</dd>
              <dt className="text-[var(--c3-style-basic-fg-neutral)]">Type</dt><dd>{wo.asset.assetType}</dd>
              <dt className="text-[var(--c3-style-basic-fg-neutral)]">Site</dt><dd>{wo.asset.site?.name}</dd>
            </dl>
          ) : <p>—</p>}
        </Container>
        <Container title="Technician">
          {wo.technician ? (
            <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-c3-regular-body-p2">
              <dt className="text-[var(--c3-style-basic-fg-neutral)]">Name</dt><dd>{wo.technician.name}</dd>
              <dt className="text-[var(--c3-style-basic-fg-neutral)]">Skill</dt><dd>{wo.technician.skill}</dd>
              <dt className="text-[var(--c3-style-basic-fg-neutral)]">E-mail</dt><dd className="break-all">{wo.technician.email}</dd>
            </dl>
          ) : <p className="text-[var(--c3-style-basic-fg-neutral)]">Unassigned</p>}
        </Container>
      </div>
      {info?.user.canSeeParts && (
        <Container title="Parts used" subtitle="Parts and their cost booked on this work order.">
          <div className="rounded-sm border border-dashed border-[var(--c3-style-basic-border-neutral)] p-6 text-center">
            <Badge variant="outline" appearance="info">Coming in step 3</Badge>
            <p className="mt-2 text-c3-regular-body-p2 text-[var(--c3-style-basic-fg-neutral)]">
              This panel lists the PartUsage records of the work order once the PartUsage type (step 1) and the Databricks load (step 2) exist.
            </p>
          </div>
        </Container>
      )}
    </div>
  );
}
