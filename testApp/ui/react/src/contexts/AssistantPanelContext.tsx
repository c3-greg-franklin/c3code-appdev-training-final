/**
 * Open / closed state of the Agentix assistant side panel, shared by the toggle in the top bar
 * ({@link AssistantToggleButton}) and the panel itself ({@link AssistantPanel}), which live in different
 * parts of the tree. The open state is remembered per browser tab.
 */
import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';

const OPEN_KEY = 'assetcare.assistantOpen';

interface AssistantPanelState {
  open: boolean;
  setOpen: (open: boolean) => void;
  toggle: () => void;
}

const AssistantPanelContext = createContext<AssistantPanelState>({
  open: false,
  setOpen: () => undefined,
  toggle: () => undefined,
});

export function AssistantPanelProvider({ children }: { children: React.ReactNode }) {
  const [open, setOpenState] = useState<boolean>(() => sessionStorage.getItem(OPEN_KEY) === '1');

  const setOpen = useCallback((next: boolean) => {
    setOpenState(next);
    sessionStorage.setItem(OPEN_KEY, next ? '1' : '0');
  }, []);
  const toggle = useCallback(() => setOpen(!open), [open, setOpen]);

  const value = useMemo(() => ({ open, setOpen, toggle }), [open, setOpen, toggle]);
  return <AssistantPanelContext.Provider value={value}>{children}</AssistantPanelContext.Provider>;
}

export function useAssistantPanel(): AssistantPanelState {
  return useContext(AssistantPanelContext);
}
