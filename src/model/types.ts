/**
 * ClapClair data model.
 *
 * A project is a single JSON document. Everything the app shows is either
 * stored here or derived from it by pure functions (see numbering.ts,
 * schedule.ts, status.ts), so that a project can be exported, restored or
 * synced as one file.
 */

export const SCHEMA_VERSION = 2;

/** Value stored in a custom property of a shot. */
export type FieldValue = string | number | boolean | string[] | null;

export type FieldType =
  | 'text' // one line
  | 'longtext' // several lines (action, dialogue)
  | 'number'
  | 'select' // one value among options
  | 'multiselect' // several values among options
  | 'list' // free list of items, one per line (props, characters)
  | 'checkbox';

/**
 * A role tells the app what a property means, so that views can use it:
 * the shooting view shows `description` and `dialogue`, the props view reads
 * `props`, the planning view uses `location` as default grouping, etc.
 */
export type FieldRole =
  | 'description'
  | 'dialogue'
  | 'characters'
  | 'props'
  | 'location'
  | 'shotSize'
  | 'notes';

export interface FieldDef {
  id: string;
  name: string;
  type: FieldType;
  role?: FieldRole;
  options?: string[];
  /** Hidden from the breakdown table (still editable in the shot panel). */
  hidden?: boolean;
}

export interface Shot {
  id: string;
  /** Shot number as written in the shot list ("12", "5.a"). */
  label: string;
  values: Record<string, FieldValue>;
  /** Estimated time to shoot, in minutes. null = use project default. */
  shootMin: number | null;
  /** Marked "in the can" by the script supervisor. */
  done: boolean;
  /** Dropped from the shoot (optional shot, cut in rewrite...). */
  skipped: boolean;
  /** Scene the shot belongs to (narrative unit), if any. */
  sceneId: string | null;
  /** Estimated duration on screen, in seconds. */
  screenSec: number | null;
  /** A shot can step out of its scene's time: flash-back or flash-forward. */
  timeShift: TimeShift;
}

export type TimeShift = '' | 'flashback' | 'flashforward';

/**
 * A scene groups consecutive shots that share a place, a time and people.
 * Shots keep their own properties: a flash-back inside a scene may happen
 * elsewhere, with other characters.
 */
export interface Scene {
  id: string;
  /** Scene number ("1", "12B"). */
  label: string;
  title: string;
  intExt: '' | 'INT' | 'EXT' | 'INT/EXT';
  /** Day, night, dawn... */
  time: string;
  location: string;
  summary: string;
}

export interface Costume {
  id: string;
  name: string;
  status: PropStatus;
  /** Scenes where the character wears it. */
  sceneIds: string[];
  notes: string;
}

export interface Character {
  id: string;
  name: string;
  /** Who plays the part. */
  actor: string;
  contact: string;
  notes: string;
  /** Spellings found in the characters property of shots ("P1", "Léa"). */
  aliases: string[];
  costumes: Costume[];
}

export type PropKind = 'accessoire' | 'costume' | 'décor' | 'maquillage' | 'matériel' | 'autre';
export type PropSource = '' | 'achat' | 'prêt' | 'location' | 'fabrication' | 'déjà là';
export type PropStatus = 'todo' | 'searching' | 'found' | 'onset' | 'returned';

export interface Prop {
  id: string;
  name: string;
  kind: PropKind;
  shotIds: string[];
  /** Who takes care of finding it. */
  owner: string;
  source: PropSource;
  /** Who lends or rents it, when borrowed. */
  lender: string;
  status: PropStatus;
  /** Where it is stored on set. */
  storage: string;
  notes: string;
  /** Raw spellings found in the shot list, used to re-extract without duplicates. */
  aliases: string[];
}

export type DayItem =
  | { id: string; kind: 'shot'; shotId: string }
  | { id: string; kind: 'block'; label: string; minutes: number };

export interface ShootDay {
  id: string;
  /** ISO date (YYYY-MM-DD), may be empty while planning. */
  date: string;
  label: string;
  /** HH:MM */
  start: string;
  /** HH:MM, used to warn when the day overflows. */
  end: string;
  items: DayItem[];
  /**
   * Actual start of some items, in minutes since the day's midnight ("on en
   * est là"). Everything after such an item follows from its actual start.
   */
  real: Record<string, number>;
  /** Free text of the call sheet: address, meeting point, parking... */
  info: string;
  /** Minutes between the actors' call and their first shot. */
  callLead: number;
}

export interface Device {
  id: string;
  name: string;
  prefix: string;
  digits: number;
  ext: string;
  /** First file number of the session. */
  start: number;
  /** What happens to numbering when the card is formatted. */
  fmt: 'reset' | 'continue';
  reset: number;
  /** File names: an incrementing number, or the date and time the take starts. */
  naming: 'counter' | 'timestamp';
  /** For timestamp naming, e.g. "JJMMAA_HHMMSS" (see formatTimestamp). */
  tsFormat: string;
  /** Device clock minus real time, in seconds (the device runs fast if > 0). */
  clockOffset: number;
}

export type Rating = 'ng' | 'ok' | 'tb';

export interface TakeEvent {
  id: string;
  k: 'take';
  t: number;
  shots: string[];
  devices: string[];
  r: Rating | null;
  passes: (Rating | null)[];
  tags: string[];
  c: string;
}
export interface ExtraEvent { id: string; k: 'extra'; t: number; device: string }
export interface FormatEvent { id: string; k: 'format'; t: number; device: string }
export interface SetEvent { id: string; k: 'set'; t: number; device: string; value: number }
export interface CheckEvent { id: string; k: 'check'; t: number; device: string; value: number }
export type LogEvent = TakeEvent | ExtraEvent | FormatEvent | SetEvent | CheckEvent;

/** A recorded file as found in a folder. Only its description is kept, never its content. */
export interface RushFile {
  id: string;
  name: string;
  /** Other tracks of the same recording (ZOOM0001_Tr1.WAV, ZOOM0001_Tr2.WAV...). */
  also: string[];
  /** Path inside the chosen folder. */
  path: string;
  size: number;
  /** Last modification, ms: most devices leave the end of the recording there. */
  mtime: number;
  /** Duration in seconds, when the header could be read. */
  dur: number | null;
  /** Recording date written inside the file, ms (device clock, whatever its time zone). */
  meta: number | null;
}

export type RushFix =
  | '' // matched without any doubt
  | 'confirm' // doubtful, confirmed by hand
  | 'take' // forgotten take, added to the log
  | 'attach' // existing take, this device had not been noted
  | 'extra' // forgotten empty take, added to the log
  | 'part' // continuation of the previous file (split by the device)
  | 'ignore'; // not part of the shoot

/** Decision about one file. Files without one are matched automatically. */
export interface RushLink {
  /** Log event the file belongs to; null when ignored. */
  ev: string | null;
  fix: RushFix;
}

/** A correction whose event is gone from the log, kept to show what was done. */
export interface RushRemoved {
  id: string;
  /** Name the file would have had. */
  name: string;
  text: string;
  t: number;
  /** The entry as it was, to undo the correction. */
  back?: LogEvent;
}

/** One folder of files checked against the log of one device. */
export interface Rush {
  id: string;
  deviceId: string;
  folder: string;
  createdAt: number;
  /** Set once everything matched and the rush was closed. */
  savedAt: number | null;
  files: RushFile[];
  /** Decisions, by file id. */
  links: Record<string, RushLink>;
  /** Log events whose file is known to be lost. */
  lost: string[];
  removed: RushRemoved[];
  /** false: files and takes left alone are not paired by order. */
  byOrder?: boolean;
  /** Log segments covered (see rushSegments); null = guessed. */
  scope: string[] | null;
}

export interface ProjectSettings {
  defaultShootMin: number;
  planningMode: 'order' | 'timed';
  /** Devices currently rolling, used when launching a take. */
  rolling: Record<string, boolean>;
  /** Day followed by the shooting view. */
  currentDayId: string | null;
  /** Shot selected in the shooting view. */
  currentShotId: string | null;
  /** Properties summarising a shot (see keyfields.ts); null = guessed. */
  keyFieldIds: string[] | null;
}

export interface Project {
  schemaVersion: number;
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  fields: FieldDef[];
  /** In fiction order. */
  shots: Shot[];
  scenes: Scene[];
  characters: Character[];
  props: Prop[];
  crew: string[];
  days: ShootDay[];
  devices: Device[];
  events: LogEvent[];
  rushes: Rush[];
  tags: string[];
  settings: ProjectSettings;
}

export interface ProjectMeta {
  id: string;
  name: string;
  updatedAt: number;
  shots: number;
  takes: number;
}
