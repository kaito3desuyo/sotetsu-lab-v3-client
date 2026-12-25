export interface CalendarModel {
    id: string;
    serviceId: string;
    calendarName: string;
    sunday: boolean;
    monday: boolean;
    tuesday: boolean;
    wednesday: boolean;
    thursday: boolean;
    friday: boolean;
    saturday: boolean;
    startDate: string;
    endDate?: string | null;
    createdAt: string;
    updatedAt: string;
    /** fields で削られると無い */
    kind?: 'regular' | 'special' | 'cancellable';
    /** 臨時のときだけ付く項目 */
    parentCalendarIds?: string[];
    operationMode?: 'replace' | 'append' | 'none' | null;
    operatingDates?: string[];
    replacedTripIds?: string[];
}
