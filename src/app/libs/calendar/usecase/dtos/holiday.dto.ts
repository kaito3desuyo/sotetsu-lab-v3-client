export type HolidayStatus =
    'aligned' | 'weekday-only' | 'holiday-only' | 'type-mismatch' | 'no-pair';

export interface HolidayRowDto {
    calendarDateId: string;
    exceptionType: 1 | 2;
    memo: string | null;
}

/** 平日ダイヤと土休日ダイヤの祝日の行を、日ごとに突き合わせた 1 日分 */
export interface HolidayDto {
    date: string;
    memo: string | null;
    status: HolidayStatus;
    weekdayCalendarId: string | null;
    holidayCalendarId: string | null;
    weekdayRow: HolidayRowDto | null;
    holidayRow: HolidayRowDto | null;
}

export interface PutCalendarDateDto {
    date: string;
    memo: string | null;
}
