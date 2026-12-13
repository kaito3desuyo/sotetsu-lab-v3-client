import { CalendarDetailsDto } from './calendar-details.dto';

export interface ActiveCalendarDto extends CalendarDetailsDto {
    kind: 'regular' | 'special' | 'cancellable';
    parentCalendarIds: string[];
    /** special 以外は null */
    operationMode: 'replace' | 'append' | 'none' | null;
}
