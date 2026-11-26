import type { DateStr } from './dates.ts';

export type Unit = 'day' | 'week' | 'month';

/** "Vanaf laatst gedaan": de teller begint opnieuw zodra de klus is afgevinkt. */
export interface FlexibleSchedule {
  kind: 'flexible';
  every: number;
  unit: Unit;
}

/** "Vaste dag": hangt aan de kalender. Gemist = gemist, de volgende keer blijft staan. */
export interface FixedSchedule {
  kind: 'fixed';
  every: number;
  unit: Unit;
  /** Eerste keer; bepaalt ook het ritme (bijv. welke dinsdag in de cyclus van 3 weken). */
  anchor: DateStr;
  /** Alleen bij unit 'week': ISO-weekdagen 1 (ma) … 7 (zo). Standaard de weekdag van anchor. */
  weekdays?: number[];
  /** Alleen bij unit 'month': zelfde datum (15e) of zelfde n-de weekdag (2e dinsdag). */
  monthMode?: 'date' | 'weekday';
}

export type Schedule = FlexibleSchedule | FixedSchedule;

export type AssignmentMode = 'anyone' | 'members' | 'rotate';
export interface Assignment {
  mode: AssignmentMode;
  memberIds: string[];
}

export type ReminderMode = 'digest' | 'sameDay' | 'dayBefore' | 'none';
export interface Reminder {
  mode: ReminderMode;
  /** HH:MM */
  time: string;
}

export type Effort = 1 | 2 | 3;

export type AreaKind = 'house' | 'floor' | 'room';

export interface Area {
  id: string;
  kind: AreaKind;
  name: string;
  parentId: string | null;
  icon: string;
  color: string;
  sort: number;
}

export type DigestMode = 'daily' | 'weekly' | 'off';

export interface Member {
  id: string;
  name: string;
  color: string;
  emoji: string;
  role: 'adult' | 'child';
  digest: DigestMode;
  /** HH:MM */
  digestTime: string;
  /** ISO-weekdag voor het weekoverzicht */
  digestWeekday: number;
  sort: number;
}

export interface Task {
  id: string;
  title: string;
  areaId: string;
  icon: string;
  notes: string;
  schedule: Schedule;
  assignment: Assignment;
  reminder: Reminder;
  effort: Effort;
  createdAt: string;
  archived: boolean;
  /** Bij aanmaken opgegeven "laatst gedaan" (alleen relevant voor flexibel). */
  seedLastDone: DateStr | null;
  /** Flexibele klus uitgesteld tot deze datum. */
  snoozedUntil: DateStr | null;
}

export interface Completion {
  id: string;
  taskId: string;
  memberId: string | null;
  /** ISO-tijdstip */
  doneAt: string;
  /** Lokale datum waarop het gedaan is (in de tijdzone van het huis). */
  doneDate: DateStr;
  /** Voor vaste klussen: welke geplande datum hiermee is afgehandeld. */
  dueDate: DateStr | null;
  kind: 'done' | 'skipped';
}

export interface Household {
  id: string;
  name: string;
  timezone: string;
  createdAt: string;
}

export interface AppState {
  household: Household | null;
  members: Member[];
  areas: Area[];
  tasks: Task[];
  /** Completions vanaf (vandaag - 120 dagen) plus de laatste per klus. */
  completions: Completion[];
  vapidPublicKey: string | null;
  serverTime: string;
}
