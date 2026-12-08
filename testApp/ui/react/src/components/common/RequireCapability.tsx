/**
 * Renders its children only when the signed-in user has a capability from `AppInfo.user` (for example
 * `canSeeParts`); otherwise a short "no access" message. The page inside never mounts for a user without the
 * capability, so it never sends requests the server would reject. The server still enforces the role either way.
 */
import React from 'react';
import { useAppInfo } from '@/contexts/AppInfoProvider';
import { ErrorMessage } from '@/components/common/ErrorMessage';
import { Loading } from '@/components/common/Loading';

export function RequireCapability({
  capability,
  what,
  children,
}: {
  capability: 'canSeeParts';
  what: string;
  children: React.ReactNode;
}) {
  const { info, error } = useAppInfo();
  if (error) return <div className="p-6"><ErrorMessage title="Could not load app info" message={error} /></div>;
  if (!info) return <Loading />;
  if (!info.user[capability]) {
    return (
      <div className="p-6">
        <ErrorMessage title="Not available" message={`Your role does not give access to ${what}.`} />
      </div>
    );
  }
  return <>{children}</>;
}
