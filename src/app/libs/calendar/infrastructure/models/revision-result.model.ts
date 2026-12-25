export interface RevisionResultModel {
    created: {
        calendarId: string;
        calendarName: string;
        dayPattern: 'weekday' | 'holiday' | 'other';
        startDate: string;
        endDate: string | null;
        operationCount: number;
    }[];
    ended: { calendarId: string; calendarName: string; endDate: string }[];
    copiedHolidayDates: string[];
}
