import { CalendarDetailsDto } from './calendar-details.dto';

/** 平日 = 平日ダイヤ / holiday = 土休日ダイヤ / other = そのほか */
export type DayPattern = 'weekday' | 'holiday' | 'other';

/** 定期ダイヤの一覧の 1 行。曜日の形・運用と列車の数・臨時の子の id がつく */
export interface RegularTimetableDto extends CalendarDetailsDto {
    dayPattern: DayPattern;
    operationCount: number;
    tripCount: number;
    childCalendarIds: string[];
}
