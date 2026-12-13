import { CalendarDetailsDto } from './calendar-details.dto';

export type ActiveCalendarDto = CalendarDetailsDto & {
    kind: 'regular' | 'special' | 'cancellable';
    parentCalendarIds: string[];
    /** special 以外は null */
    operationMode: 'replace' | 'append' | 'none' | null;
};
