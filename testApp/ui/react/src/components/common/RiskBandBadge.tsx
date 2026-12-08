import React from 'react';
import { Badge } from '@/components/ui/badge';
import type { RiskBand } from '@/api/types';

const APPEARANCE: Record<RiskBand, 'danger' | 'warning' | 'success'> = {
  High: 'danger',
  Medium: 'warning',
  Low: 'success',
};

export function RiskBandBadge({ band }: { band?: RiskBand | string | null }) {
  if (!band) return <span className="text-[var(--c3-style-basic-fg-neutral)]">No score</span>;
  const appearance = APPEARANCE[band as RiskBand] ?? 'secondary';
  return (
    <Badge variant="soft" appearance={appearance}>
      {band}
    </Badge>
  );
}

const STATUS_APPEARANCE: Record<string, 'info' | 'warning' | 'success' | 'secondary' | 'danger'> = {
  Open: 'info',
  'In Progress': 'warning',
  Done: 'success',
  Cancelled: 'secondary',
  Running: 'success',
  Maintenance: 'warning',
  Down: 'danger',
};

export function StatusBadge({ status }: { status?: string | null }) {
  if (!status) return <span>—</span>;
  return (
    <Badge variant="soft" appearance={STATUS_APPEARANCE[status] ?? 'secondary'}>
      {status}
    </Badge>
  );
}
