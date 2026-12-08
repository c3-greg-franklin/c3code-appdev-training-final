/*
 * Copyright 2009-2025 C3 AI (www.c3.ai). All Rights Reserved.
 * Confidential and Proprietary C3 Materials.
 * This material, including without limitation any software, is the confidential trade secret and proprietary
 * information of C3 and its licensors. Reproduction, use and/or distribution of this material in any form is
 * strictly prohibited except as set forth in a written license agreement with C3 and/or its authorized distributors.
 * This material may be covered by one or more patents or pending patent applications.
 */

/*
 * Import order matters: AssistantPanel pulls in the Agentix chat's own stylesheet, which also declares a few
 * design tokens (--accent, --border, --input, --radius, --font-sans) and common utility classes. Importing it
 * BEFORE globals.css lets AssetCare's design system win wherever the two overlap, so the app's look is unchanged.
 */
import { AssistantPanel } from './components/AssistantPanel/AssistantPanel';
import React from 'react';
import ReactDOM from 'react-dom/client';
import { HashRouter } from 'react-router';
import { QueryClientProvider } from '@tanstack/react-query';
import { TooltipProvider } from '@/components/ui/tooltip';
import { Toaster } from '@/components/ui/sonner';
import { queryClient } from './clientProvider';
import { AssistantPanelProvider } from './contexts/AssistantPanelContext';
import { mirrorHostThemeToDataTheme } from './lib/themeMirror';
import App from './App';
// i18next instance the Agentix chat reads its `chat` / `common` / `connect` namespaces from.
import './i18n';
import './globals.css';

mirrorHostThemeToDataTheme();

/*
 * The assistant panel sits BESIDE the app's HashRouter, not inside it: the chat brings its own MemoryRouter
 * (react-router forbids nesting routers) so chat navigation never touches the app's URL.
 * QueryClientProvider, TooltipProvider and Toaster wrap both because the chat needs all three once signed in.
 */
ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      <TooltipProvider delayDuration={300}>
        <AssistantPanelProvider>
          <div className="flex h-screen w-full overflow-hidden">
            <div className="min-w-0 flex-1">
              <HashRouter>
                <App />
              </HashRouter>
            </div>
            <AssistantPanel />
          </div>
          <Toaster />
        </AssistantPanelProvider>
      </TooltipProvider>
    </QueryClientProvider>
  </React.StrictMode>
);
