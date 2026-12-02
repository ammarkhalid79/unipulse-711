import type { VenueDocument, VenueSlotDocument } from '../../../shared/types';

export type { VenueDocument, VenueSlotDocument };

export const COMMON_VENUE_FACILITIES = [
  'Projector',
  'Audio System',
  'Air Conditioning',
  'Live Stream Rig',
  'Whiteboard',
  'Stage Lighting',
  'High-Speed Wi-Fi',
  'Wheelchair Accessible',
  'Lab Workstations',
  'Backup Power',
] as const;

export interface VenueFormInput {
  name: string;
  capacity: number;
  location: string;
  facilities: string[];
}

export interface HourlySlotSpec {
  slotId: string;
  venueId: string;
  date: string; // YYYY-MM-DD in Asia/Karachi
  hour: number; // 0-23 in Asia/Karachi
  label: string;
}

export interface SlotConflictItem {
  slotId: string;
  date: string;
  hour: number;
  label: string;
  eventId: string;
  eventTitle?: string;
}

export class VenueSlotConflictError extends Error {
  public readonly conflicts: SlotConflictItem[];
  public readonly venueName: string;

  constructor(venueName: string, conflicts: SlotConflictItem[]) {
    const details = conflicts
      .map((c) => `${c.label}${c.eventTitle ? ` (${c.eventTitle})` : ''}`)
      .join('; ');
    super(
      `Venue "${venueName}" is already booked for ${conflicts.length} conflicting hourly slot${
        conflicts.length === 1 ? '' : 's'
      }: ${details}.`
    );
    this.name = 'VenueSlotConflictError';
    this.venueName = venueName;
    this.conflicts = conflicts;
  }
}
