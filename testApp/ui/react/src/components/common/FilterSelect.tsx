/**
 * A labelled single-select filter built on the design-system Combobox. `null` means "All".
 */
import React from 'react';
import { Combobox, type ComboboxOption } from '@/components/ui/combobox';
import { Label } from '@/components/ui/label';

export function FilterSelect({
  id,
  label,
  value,
  options,
  onChange,
  allLabel = 'All',
}: {
  id: string;
  label: string;
  value: string | null;
  options: ComboboxOption[];
  onChange: (value: string | null) => void;
  allLabel?: string;
}) {
  const withAll: ComboboxOption[] = [{ value: '__all__', label: allLabel }, ...options];
  return (
    <div className="flex min-w-[180px] flex-col gap-1">
      <Label htmlFor={id}>{label}</Label>
      <Combobox
        id={id}
        size="sm"
        options={withAll}
        value={value ?? '__all__'}
        onValueChange={(v) => onChange(!v || v === '__all__' ? null : v)}
        placeholder={allLabel}
      />
    </div>
  );
}
