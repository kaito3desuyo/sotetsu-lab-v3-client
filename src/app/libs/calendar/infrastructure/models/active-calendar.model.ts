import { CalendarModel } from './calendar.model';

export interface ActiveCalendarModel extends CalendarModel {
    kind: 'regular' | 'special' | 'cancellable';
    parentCalendarIds: string[];
    operationMode: 'replace' | 'append' | 'none' | null;
}
