import { DayPattern } from './regular-timetable.dto';

export interface CreateRevisionDto {
    startDate: string;
    copyOperations: boolean;
    copyHolidays: boolean;
}

export interface RevisionResultDto {
    created: {
        calendarId: string;
        calendarName: string;
        dayPattern: DayPattern;
        startDate: string;
        endDate: string | null;
        operationCount: number;
    }[];
    ended: { calendarId: string; calendarName: string; endDate: string }[];
    copiedHolidayDates: string[];
}
