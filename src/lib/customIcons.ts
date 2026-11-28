// Eigen iconen in lucide-stijl (24×24, lijnen) voor dingen die lucide niet heeft.
import { createLucideIcon } from 'lucide-react';

/** Vaatwasser: bedieningspaneel bovenin, borden in het rek. */
export const Dishwasher = createLucideIcon('dishwasher', [
  ['rect', { width: '18', height: '20', x: '3', y: '2', rx: '2', key: 'body' }],
  ['path', { d: 'M3 7h18', key: 'panel' }],
  ['path', { d: 'M7 4.5h.01', key: 'knob1' }],
  ['path', { d: 'M10 4.5h.01', key: 'knob2' }],
  ['path', { d: 'M14 4.5h3', key: 'display' }],
  ['path', { d: 'M6 18.5h12', key: 'rack' }],
  ['path', { d: 'M8 18.5v-6', key: 'plate1' }],
  ['path', { d: 'M11 18.5v-7', key: 'plate2' }],
  ['path', { d: 'M14 18.5v-7', key: 'plate3' }],
  ['path', { d: 'M17 18.5v-6', key: 'plate4' }],
]);
