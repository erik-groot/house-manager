import { useSyncExternalStore } from 'react';

// "Per persoon" is een bewuste extra weergave in Agenda en Inzicht. Standaard staat hij uit
// (het gaat om de klussen, niet om wie meer deed) en hij gaat niet mee naar een volgende sessie.
let on = false;
const subs = new Set<() => void>();

export function usePersonView(): [boolean, (v: boolean) => void] {
  const value = useSyncExternalStore(
    (l) => {
      subs.add(l);
      return () => subs.delete(l);
    },
    () => on,
  );
  return [
    value,
    (v: boolean) => {
      on = v;
      subs.forEach((s) => s());
    },
  ];
}
