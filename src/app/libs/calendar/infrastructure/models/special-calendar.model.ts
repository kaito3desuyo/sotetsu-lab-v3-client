/** `GET /v3/calendars?kind=special` の 1 件。`GET /v3/calendars/:id` は、これに定期と同じ列が加わる */
export interface SpecialCalendarModel {
    id: string;
    /** `GET /v3/calendars/:id` の応答にだけ付く */
    kind?: 'regular' | 'special' | 'cancellable';
    serviceId: string;
    calendarName: string;
    startDate: string;
    endDate: string | null;
    parentCalendarIds: string[];
    operationMode: 'replace' | 'append' | 'none';
    operatingDates: string[];
    replacedTripIds: string[];
}
