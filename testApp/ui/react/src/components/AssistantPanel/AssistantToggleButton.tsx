/**
 * Top-bar button that opens and closes the Agentix assistant side panel ({@link AssistantPanel}).
 */
import React from 'react';
import { Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useAssistantPanel } from '@/contexts/AssistantPanelContext';

export function AssistantToggleButton() {
  const { open, toggle } = useAssistantPanel();
  return (
    <Button
      type="button"
      size="sm"
      variant={open ? 'soft' : 'outline'}
      appearance={open ? 'accent' : 'secondary'}
      leadingIcon={<Sparkles className="size-4" />}
      aria-pressed={open}
      onClick={toggle}
    >
      Assistant
    </Button>
  );
}
