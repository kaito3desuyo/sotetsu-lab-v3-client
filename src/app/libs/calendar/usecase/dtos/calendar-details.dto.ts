import { SpecialOperationMode } from './special-calendar-details.dto';

export interface CalendarDetailsDto {
    calendarId: string;

    serviceId: string;

    calendarName: string;

    sunday: boolean;

    monday: boolean;

    tuesday: boolean;

    wednesday: boolean;

    thursday: boolean;

    friday: boolean;

    saturday: boolean;

    startDate: string;

    endDate?: string | null;

    createdAt: string;

    updatedAt: string;

    /** fields で削られると無い。`GET /v3/calendars/:id` の応答に付く */
    kind?: 'regular' | 'special' | 'cancellable';

    /** 臨時（kind が special）のときだけ付く項目 */
    parentCalendarIds?: string[];

    operationMode?: SpecialOperationMode | null;

    operatingDates?: string[];

    replacedTripIds?: string[];
}
