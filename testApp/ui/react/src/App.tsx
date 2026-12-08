/*
 * Copyright 2009-2026 C3 AI (www.c3.ai). All Rights Reserved.
 * Confidential and Proprietary C3 Materials.
 */

import React, { Suspense, lazy } from 'react';
import { Route, Routes } from 'react-router';
import SideNav from './components/SideNav/SideNav';
import TopNav from './components/TopNav/TopNav';
import ErrorReporterProvider from './components/ErrorBoundary/ErrorBoundary';
import { AppInfoProvider } from './contexts/AppInfoProvider';
import { HeaderStatus } from './components/common/HeaderStatus';
import { VersionSwitchButton } from './components/common/VersionSwitchButton';
import { Loading } from './components/common/Loading';
import { AssistantToggleButton } from './components/AssistantPanel/AssistantToggleButton';
import { RequireCapability } from './components/common/RequireCapability';

const DashboardPage = lazy(() => import('./pages/Dashboard/DashboardPage'));
const AssetsPage = lazy(() => import('./pages/Assets/AssetsPage'));
const AssetDetailPage = lazy(() => import('./pages/Assets/AssetDetailPage'));
const WorkOrdersPage = lazy(() => import('./pages/WorkOrders/WorkOrdersPage'));
const WorkOrderDetailPage = lazy(() => import('./pages/WorkOrders/WorkOrderDetailPage'));
const ModelPage = lazy(() => import('./pages/Model/ModelPage'));
const PartsPage = lazy(() => import('./pages/Parts/PartsPage'));

/**
 * AssetCare application shell: TopNav (app name, version badge, signed-in user) + SideNav around the routed pages,
 * and the fixed "Switch to final version" button on every screen.
 */
export default function App() {
  return (
    <ErrorReporterProvider>
      <AppInfoProvider>
        <div className="relative h-screen flex flex-col max-w-full overflow-hidden">
          <TopNav
            title="AssetCare"
            actions={
              <div className="flex items-center gap-3">
                <AssistantToggleButton />
                <HeaderStatus />
              </div>
            }
          />
          <div className="flex flex-1 min-h-0">
            <SideNav />
            <div className="flex-1 flex flex-col min-w-0">
              <main className="flex-1 overflow-auto bg-[var(--c3-style-basic-bg-page)] pb-14">
                <Suspense fallback={<Loading />}>
                  <Routes>
                    <Route path="/" element={<DashboardPage />} />
                    <Route path="/assets" element={<AssetsPage />} />
                    <Route path="/assets/:id" element={<AssetDetailPage />} />
                    <Route path="/work-orders" element={<WorkOrdersPage />} />
                    <Route path="/work-orders/:id" element={<WorkOrderDetailPage />} />
                    <Route
                      path="/parts"
                      element={
                        <RequireCapability capability="canSeeParts" what="Parts & Cost">
                          <PartsPage />
                        </RequireCapability>
                      }
                    />
                    <Route path="/model" element={<ModelPage />} />
                    <Route
                      path="*"
                      element={
                        <div className="flex h-full items-center justify-center p-8 text-center text-[var(--c3-style-basic-fg-neutral)]">
                          <p>Page not found.</p>
                        </div>
                      }
                    />
                  </Routes>
                </Suspense>
              </main>
            </div>
          </div>
          <VersionSwitchButton />
        </div>
      </AppInfoProvider>
    </ErrorReporterProvider>
  );
}
