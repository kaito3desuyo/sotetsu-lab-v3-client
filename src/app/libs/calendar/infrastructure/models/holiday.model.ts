/** `GET /v3/calendars/holidays` の 1 日分 */
export interface HolidayModel {
    date: string;
    memo: string | null;
    status:
        | 'aligned'
        | 'weekday-only'
        | 'holiday-only'
        | 'type-mismatch'
        | 'no-pair';
    weekdayCalendarId: string | null;
    holidayCalendarId: string | null;
    weekdayRow: {
        calendarDateId: string;
        exceptionType: 1 | 2;
        memo: string | null;
    } | null;
    holidayRow: {
        calendarDateId: string;
        exceptionType: 1 | 2;
        memo: string | null;
    } | null;
}
