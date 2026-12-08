/**
 * Loads `AssetCareService.appInfo()` once per page load and shares it: config values (dataAsOf, risk thresholds,
 * version label / final version URL) and the signed-in user with their capabilities.
 */
import React, { createContext, useContext, useEffect, useState } from 'react';
import { api, errorMessage } from '@/api/assetCareApi';
import type { AppInfo } from '@/api/types';

interface AppInfoState {
  info: AppInfo | null;
  error: string | null;
  loading: boolean;
}

const AppInfoContext = createContext<AppInfoState>({ info: null, error: null, loading: true });

export function AppInfoProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<AppInfoState>({ info: null, error: null, loading: true });

  useEffect(() => {
    let cancelled = false;
    api
      .appInfo()
      .then((info) => {
        if (!cancelled) setState({ info, error: null, loading: false });
      })
      .catch((err: unknown) => {
        if (!cancelled) setState({ info: null, error: errorMessage(err), loading: false });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return <AppInfoContext.Provider value={state}>{children}</AppInfoContext.Provider>;
}

export function useAppInfo(): AppInfoState {
  return useContext(AppInfoContext);
}
