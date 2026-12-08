/**
 * The Agentix assistant as a right-hand side panel next to every AssetCare page.
 *
 * The chat (`NexusChatEmbed` from the vendored `@c3/agentix-client-ui`) signs in to the cluster's Agentix app with
 * the user's existing AssetCare session — no second login and no backend code in this package. It routes
 * internally to `/chat#<sessionId>`, so it gets its own `MemoryRouter`: chat navigation never changes the app's
 * URL, and the page behind the panel stays where it is. (`main.tsx` renders this panel beside, not inside, the
 * app's `HashRouter`; react-router does not allow one router inside another.)
 *
 * - Compact (default): chat only, with a "New chat" button in the panel header.
 * - Expanded: wider, and shows the chat-history sidebar.
 * - The panel mounts on first open and then stays mounted while hidden, so closing it keeps the conversation.
 * - Below the `lg` breakpoint it covers the screen instead of sitting beside the page.
 */
import React, { useEffect, useState } from 'react';
import { MemoryRouter, Navigate, Route, Routes, useNavigate } from 'react-router';
import { NexusChatEmbed } from '@c3/agentix-client-ui';
import { Maximize2, Minimize2, Plus, Sparkles, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useAssistantPanel } from '@/contexts/AssistantPanelContext';
import { cn } from '@/lib/utils';

/** Agentix agent definition the panel chats with: the cluster's built-in general assistant. */
const AGENT_DEF_ID = 'C3Agent';

export function AssistantPanel() {
  const { open, setOpen } = useAssistantPanel();
  const [expanded, setExpanded] = useState(false);
  const [mounted, setMounted] = useState(open);

  useEffect(() => {
    if (open) setMounted(true);
  }, [open]);

  if (!mounted) return null;

  return (
    <aside
      aria-label="Assistant"
      aria-hidden={!open}
      className={cn(
        open ? 'flex' : 'hidden',
        'fixed inset-0 z-50 flex-col bg-[var(--c3-style-basic-bg-primary)]',
        'lg:static lg:z-auto lg:h-screen lg:flex-shrink-0 lg:border-l lg:border-[var(--c3-style-basic-border-border)]',
        expanded ? 'lg:w-[min(880px,70vw)]' : 'lg:w-[440px]'
      )}
    >
      <MemoryRouter initialEntries={['/chat']}>
        <PanelHeader expanded={expanded} onToggleExpanded={() => setExpanded((e) => !e)} onClose={() => setOpen(false)} />
        <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
          <Routes>
            <Route
              path="/chat"
              element={<NexusChatEmbed agentDefId={AGENT_DEF_ID} workspaceEnabled={false} sessionSidebarEnabled={expanded} />}
            />
            {/* The chat links to Agentix-only pages (for example /agents); keep the panel on the chat. */}
            <Route path="*" element={<Navigate to="/chat" replace />} />
          </Routes>
        </div>
      </MemoryRouter>
    </aside>
  );
}

function PanelHeader({
  expanded,
  onToggleExpanded,
  onClose,
}: {
  expanded: boolean;
  onToggleExpanded: () => void;
  onClose: () => void;
}) {
  const navigate = useNavigate();
  return (
    <div className="flex h-12 flex-shrink-0 items-center gap-2 border-b border-[var(--c3-style-basic-border-border)] px-3">
      <Sparkles className="size-4 text-[var(--c3-style-basic-fg-accent)]" aria-hidden="true" />
      <h2 className="flex-1 truncate text-c3-bold-label-l2 text-[var(--c3-style-basic-fg-primary)]">Assistant</h2>
      <Button
        type="button"
        size="sm"
        variant="ghost"
        appearance="secondary"
        leadingIcon={<Plus className="size-4" />}
        onClick={() => navigate('/chat#new')}
      >
        New chat
      </Button>
      <Button
        type="button"
        size="icon-sm"
        variant="ghost"
        appearance="secondary"
        aria-label={expanded ? 'Narrow the panel and hide chat history' : 'Widen the panel and show chat history'}
        title={expanded ? 'Narrow panel' : 'Widen panel and show history'}
        onClick={onToggleExpanded}
        className="hidden lg:inline-flex"
      >
        {expanded ? <Minimize2 className="size-4" /> : <Maximize2 className="size-4" />}
      </Button>
      <Button
        type="button"
        size="icon-sm"
        variant="ghost"
        appearance="secondary"
        aria-label="Close the assistant"
        title="Close"
        onClick={onClose}
      >
        <X className="size-4" />
      </Button>
    </div>
  );
}
