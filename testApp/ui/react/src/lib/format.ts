/** Small formatting helpers shared by the pages. */

export function formatDate(value?: string | null): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toISOString().slice(0, 10);
}

export function formatDateTime(value?: string | null): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
}

export function formatPercent(value?: number | null, digits = 0): string {
  if (value === undefined || value === null || Number.isNaN(value)) return '—';
  return `${(value * 100).toFixed(digits)}%`;
}

export function formatNumber(value?: number | null, digits = 1): string {
  if (value === undefined || value === null || Number.isNaN(value)) return '—';
  return value.toFixed(digits);
}

const USD = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

/** US dollars with cents, for example `$1,234.50`. */
export function formatCurrency(value?: number | null): string {
  if (value === undefined || value === null || Number.isNaN(value)) return '—';
  return USD.format(value);
}

/** True when a work order is still open and due before the app's "today" (dataAsOf). */
export function isOverdue(status: string | undefined, dueDate: string | undefined, dataAsOf: string): boolean {
  if (!dueDate) return false;
  if (status !== 'Open' && status !== 'In Progress') return false;
  return new Date(dueDate).getTime() < new Date(dataAsOf).getTime();
}
