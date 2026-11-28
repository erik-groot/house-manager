import type { Effort, Schedule } from './types.ts';

export interface RoomTemplate {
  key: string;
  name: string;
  icon: string;
  color: string;
}

export interface TaskTemplate {
  title: string;
  icon: string;
  /** Room-template key, of 'house' / 'floor' voor huis- of verdiepingsniveau */
  where: string;
  schedule: Omit<Schedule, 'anchor'> & { kind: Schedule['kind']; weekday?: number };
  effort: Effort;
  /** Standaard aangevinkt bij de snelle start */
  suggested?: boolean;
}

// Kleuren: zachte, warme tinten — elk met genoeg contrast voor een wit icoon.
export const AREA_COLORS = [
  '#E07A5F', // terracotta
  '#3D9A8B', // zeegroen
  '#5B7FD6', // korenbloem
  '#D9A441', // oker
  '#9B6FCF', // lavendel
  '#D46A92', // framboos
  '#5FA35B', // salie
  '#4FA3C7', // hemel
  '#B07D5B', // walnoot
  '#7A8794', // leisteen
];

export const MEMBER_COLORS = ['#2F6FED', '#E4572E', '#14A38B', '#C98A00', '#8E5CD9', '#E84393', '#2E9446', '#0091B5']; // gevalideerd: CVD-veilig in licht én donker
export const MEMBER_EMOJIS = ['🙂', '😎', '🦊', '🐻', '🐼', '🦄', '🐙', '🌻', '⚡️', '🍀', '🐢', '🚀'];

export const ROOM_TEMPLATES: RoomTemplate[] = [
  { key: 'woonkamer', name: 'Woonkamer', icon: 'sofa', color: '#E07A5F' },
  { key: 'keuken', name: 'Keuken', icon: 'cooking-pot', color: '#D9A441' },
  { key: 'toilet', name: 'Toilet', icon: 'toilet', color: '#4FA3C7' },
  { key: 'hal', name: 'Hal', icon: 'door-open', color: '#B07D5B' },
  { key: 'badkamer', name: 'Badkamer', icon: 'bath', color: '#3D9A8B' },
  { key: 'slaapkamer', name: 'Slaapkamer', icon: 'bed-double', color: '#9B6FCF' },
  { key: 'kinderkamer', name: 'Kinderkamer', icon: 'baby', color: '#D46A92' },
  { key: 'werkkamer', name: 'Werkkamer', icon: 'monitor', color: '#5B7FD6' },
  { key: 'washok', name: 'Washok', icon: 'washing-machine', color: '#7A8794' },
  { key: 'zolder', name: 'Zolder', icon: 'warehouse', color: '#B07D5B' },
  { key: 'tuin', name: 'Tuin', icon: 'sprout', color: '#5FA35B' },
  { key: 'balkon', name: 'Balkon', icon: 'flower-2', color: '#D46A92' },
  { key: 'garage', name: 'Garage', icon: 'car', color: '#7A8794' },
  { key: 'schuur', name: 'Schuur', icon: 'fence', color: '#B07D5B' },
];

const flex = (every: number, unit: 'day' | 'week' | 'month') => ({ kind: 'flexible' as const, every, unit });
const fixedWeek = (every: number, weekday: number) => ({ kind: 'fixed' as const, every, unit: 'week' as const, weekday });

export const TASK_TEMPLATES: TaskTemplate[] = [
  // Huis
  { title: 'Restafval aan de weg', icon: 'trash-2', where: 'house', schedule: fixedWeek(2, 2), effort: 1, suggested: true },
  { title: 'GFT-bak aan de weg', icon: 'trash-leaf', where: 'house', schedule: fixedWeek(2, 2), effort: 1, suggested: true },
  { title: 'Papier aan de weg', icon: 'package', where: 'house', schedule: fixedWeek(4, 3), effort: 1 },
  { title: 'Plastic/PMD aan de weg', icon: 'recycle', where: 'house', schedule: fixedWeek(2, 4), effort: 1 },
  { title: 'Planten water geven', icon: 'leaf', where: 'house', schedule: flex(1, 'week'), effort: 1, suggested: true },
  { title: 'Rookmelders testen', icon: 'alarm-smoke', where: 'house', schedule: flex(3, 'month'), effort: 1 },
  { title: 'Waterdruk cv-ketel checken', icon: 'thermometer', where: 'house', schedule: flex(1, 'month'), effort: 1 },
  { title: 'Ramen wassen', icon: 'app-window', where: 'house', schedule: flex(2, 'month'), effort: 3 },
  // Verdieping
  { title: 'Stofzuigen', icon: 'wind', where: 'floor', schedule: flex(1, 'week'), effort: 2, suggested: true },
  { title: 'Dweilen', icon: 'droplets', where: 'floor', schedule: flex(2, 'week'), effort: 2 },
  // Woonkamer
  { title: 'Stof afnemen', icon: 'sparkles', where: 'woonkamer', schedule: flex(2, 'week'), effort: 2, suggested: true },
  { title: 'Kussens opschudden & opruimen', icon: 'sofa', where: 'woonkamer', schedule: flex(3, 'day'), effort: 1 },
  // Keuken
  { title: 'Aanrecht afnemen', icon: 'spray-can', where: 'keuken', schedule: flex(1, 'day'), effort: 1, suggested: true },
  { title: 'Kookplaat schoonmaken', icon: 'flame', where: 'keuken', schedule: flex(1, 'week'), effort: 1, suggested: true },
  { title: 'Koelkast schoonmaken', icon: 'refrigerator', where: 'keuken', schedule: flex(1, 'month'), effort: 2, suggested: true },
  { title: 'Magnetron schoonmaken', icon: 'microwave', where: 'keuken', schedule: flex(2, 'week'), effort: 1 },
  { title: 'Oven schoonmaken', icon: 'cooking-pot', where: 'keuken', schedule: flex(3, 'month'), effort: 3 },
  { title: 'Afzuigkapfilter reinigen', icon: 'fan', where: 'keuken', schedule: flex(3, 'month'), effort: 2 },
  { title: 'Vaatwasser reinigen', icon: 'dishwasher', where: 'keuken', schedule: flex(1, 'month'), effort: 1 },
  // Toilet
  { title: 'Wc schoonmaken', icon: 'toilet', where: 'toilet', schedule: flex(1, 'week'), effort: 2, suggested: true },
  { title: 'Handdoekje verschonen', icon: 'shirt', where: 'toilet', schedule: flex(3, 'day'), effort: 1 },
  // Hal
  { title: 'Schoenen & jassen opruimen', icon: 'door-closed', where: 'hal', schedule: flex(1, 'week'), effort: 1 },
  { title: 'Deurmat uitkloppen', icon: 'brush', where: 'hal', schedule: flex(2, 'week'), effort: 1 },
  // Badkamer
  { title: 'Douche schoonmaken', icon: 'shower-head', where: 'badkamer', schedule: flex(1, 'week'), effort: 2, suggested: true },
  { title: 'Wastafel & spiegel', icon: 'soap-dispenser-droplet', where: 'badkamer', schedule: flex(1, 'week'), effort: 1, suggested: true },
  { title: 'Handdoeken wassen', icon: 'washing-machine', where: 'badkamer', schedule: flex(1, 'week'), effort: 1 },
  { title: 'Afvoer ontstoppen', icon: 'droplets', where: 'badkamer', schedule: flex(1, 'month'), effort: 2 },
  { title: 'Kalk verwijderen', icon: 'bubbles', where: 'badkamer', schedule: flex(1, 'month'), effort: 2 },
  // Slaapkamer
  { title: 'Bed verschonen', icon: 'bed-double', where: 'slaapkamer', schedule: flex(2, 'week'), effort: 2, suggested: true },
  { title: 'Matras keren', icon: 'bed', where: 'slaapkamer', schedule: flex(3, 'month'), effort: 2 },
  // Kinderkamer
  { title: 'Speelgoed opruimen', icon: 'package-open', where: 'kinderkamer', schedule: flex(2, 'day'), effort: 1 },
  { title: 'Bed verschonen', icon: 'bed-single', where: 'kinderkamer', schedule: flex(2, 'week'), effort: 2 },
  // Werkkamer
  { title: 'Bureau opruimen', icon: 'monitor', where: 'werkkamer', schedule: flex(1, 'week'), effort: 1 },
  // Washok
  { title: 'Wasmachine reinigen', icon: 'washing-machine', where: 'washok', schedule: flex(1, 'month'), effort: 1 },
  { title: 'Droger: filter legen', icon: 'wind', where: 'washok', schedule: flex(1, 'week'), effort: 1 },
  // Tuin
  { title: 'Gras maaien', icon: 'land-plot', where: 'tuin', schedule: flex(2, 'week'), effort: 3, suggested: true },
  { title: 'Onkruid wieden', icon: 'shovel', where: 'tuin', schedule: flex(2, 'week'), effort: 2 },
  { title: 'Terras vegen', icon: 'brush', where: 'tuin', schedule: flex(2, 'week'), effort: 1 },
  // Balkon
  { title: 'Plantjes water geven', icon: 'flower-2', where: 'balkon', schedule: flex(3, 'day'), effort: 1 },
  // Garage / schuur
  { title: 'Opruimen & vegen', icon: 'brush', where: 'garage', schedule: flex(2, 'month'), effort: 2 },
  { title: 'Opruimen', icon: 'fence', where: 'schuur', schedule: flex(3, 'month'), effort: 2 },
];

/** Iconen die je bij een klus of kamer kunt kiezen (lucide-namen). */
export const ICON_CHOICES = [
  'sparkles', 'spray-can', 'brush', 'brush-cleaning', 'wind', 'droplets', 'droplet', 'bubbles',
  'toilet', 'bath', 'shower-head', 'soap-dispenser-droplet', 'washing-machine', 'dishwasher', 'shirt',
  'cooking-pot', 'refrigerator', 'microwave', 'flame', 'utensils', 'fan',
  'sofa', 'bed-double', 'bed', 'bed-single', 'lamp', 'blinds', 'app-window', 'door-open', 'door-closed',
  'trash-2', 'trash-leaf', 'recycle', 'package', 'package-open', 'mail',
  'leaf', 'flower-2', 'sprout', 'trees', 'land-plot', 'shovel', 'fence',
  'dog', 'cat', 'fish', 'baby', 'car', 'bike',
  'thermometer', 'alarm-smoke', 'lightbulb', 'plug', 'wrench', 'hammer', 'paint-roller',
  'house', 'layers', 'warehouse', 'monitor', 'heart',
];
