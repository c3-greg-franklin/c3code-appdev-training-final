import React from 'react';
import { Spinner } from '@/components/ui/spinner';

export function Loading({ label = 'Loading…' }: { label?: string }) {
  return (
    <div className="flex items-center gap-2 p-4 text-c3-regular-body-p2 text-[var(--c3-style-basic-fg-neutral)]">
      <Spinner size="md" /> {label}
    </div>
  );
}
