import { TripSummaryDto } from './trip-summary.dto';

export type RevisionGroupStatus =
    'remaining' | 'partial' | 'dismissed' | 'same' | 'changed';

export interface RevisionTripPair {
    previous: TripSummaryDto;
    current: TripSummaryDto | null;
    /** 相手が無ければ null */
    isSame: boolean | null;
    dismissed: boolean;
}

export interface RevisionGroupDto {
    /** 前のダイヤのグループ */
    tripBlockId: string;
    status: RevisionGroupStatus;
    trips: RevisionTripPair[];
}

export interface RevisionComparisonDto {
    calendarId: string;
    previousCalendar: { calendarId: string; startDate: string } | null;
    groups: RevisionGroupDto[];
    /** 前のダイヤに相手の無い列車 */
    addedTrips: TripSummaryDto[];
}

export interface CopyToRevisionDto {
    calendarId: string;
    trips: { tripId: string; operationId: string | null }[];
}
