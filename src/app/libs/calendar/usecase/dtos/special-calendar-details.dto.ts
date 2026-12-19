/** 臨時ダイヤの運用の持ち方。replace = 親の運用を置き換える / append = 親の運用に足す / none = 運用を持たない */
export type SpecialOperationMode = 'replace' | 'append' | 'none';

/** 臨時ダイヤ（カレンダー集約の臨時）だけが持つ項目をつけた詳細 */
export interface SpecialCalendarDetailsDto {
    calendarId: string;

    serviceId: string;

    calendarName: string;

    /** 親の期間の合算。API が決める */
    startDate: string;

    endDate: string | null;

    parentCalendarIds: string[];

    operationMode: SpecialOperationMode;

    /** YYYY-MM-DD */
    operatingDates: string[];

    /** 置き換えている親の列車の id */
    replacedTripIds: string[];
}

export interface CreateSpecialCalendarDto {
    calendarName: string;

    parentCalendarIds: string[];

    operationMode: SpecialOperationMode;

    operatingDates: string[];
}

/** 運転日は日付の口（addDates・removeDates）で変える */
export type UpdateSpecialCalendarDto = Partial<
    Omit<CreateSpecialCalendarDto, 'operatingDates'>
>;
