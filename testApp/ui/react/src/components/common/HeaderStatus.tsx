/**
 * Right side of the top bar: the version badge (`versionLabel` from AssetCareConfig) and who is signed in.
 */
import React from 'react';
import { Badge } from '@/components/ui/badge';
import { useAppInfo } from '@/contexts/AppInfoProvider';

export function HeaderStatus() {
  const { info } = useAppInfo();
  if (!info) return null;
  const isFinal = info.versionLabel === 'Final version';
  const where = info.user.siteName ? ` · ${info.user.siteName}` : '';
  return (
    <div className="flex items-center gap-3">
      <span className="hidden text-c3-regular-label-l3 text-[var(--c3-style-basic-fg-neutral)] md:inline">
        {info.user.name ?? info.user.id} · {info.user.roleLabel}{where}
      </span>
      <Badge variant={isFinal ? 'solid' : 'soft'} appearance={isFinal ? 'accent' : 'info'}>{info.versionLabel}</Badge>
    </div>
  );
}
