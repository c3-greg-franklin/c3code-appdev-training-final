/**
 * Shows the real server error message of a failed call. Never a generic "Failed to load".
 */
import React from 'react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';

export function ErrorMessage({ title = 'Request failed', message }: { title?: string; message: string }) {
  return (
    <Alert appearance="destructive" role="alert">
      <AlertTitle>{title}</AlertTitle>
      <AlertDescription className="break-words">{message}</AlertDescription>
    </Alert>
  );
}
