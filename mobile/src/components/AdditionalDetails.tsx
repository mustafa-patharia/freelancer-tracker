import { useState, type ReactNode } from 'react';
import { Rows, ValueRow } from './Rows';

export function AdditionalDetails({ children, summary, initiallyOpen = false }: {
  children: ReactNode;
  summary?: string;
  initiallyOpen?: boolean;
}) {
  const [open, setOpen] = useState(initiallyOpen);
  return <>
    <Rows><ValueRow label="Additional Details" value={open ? 'Hide' : summary || 'Show'} expanded={open}
      icon={open ? 'chevron-up' : 'chevron-down'} onPress={() => setOpen(!open)}/></Rows>
    {open && children}
  </>;
}
