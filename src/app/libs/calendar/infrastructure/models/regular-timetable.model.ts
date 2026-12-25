import { CalendarModel } from './calendar.model';

/** `GET /v3/calendars?kind=regular` の 1 件 */
export interface RegularTimetableModel extends CalendarModel {
    dayPattern: 'weekday' | 'holiday' | 'other';
    operationCount: number;
    tripCount: number;
    childCalendarIds: string[];
}
