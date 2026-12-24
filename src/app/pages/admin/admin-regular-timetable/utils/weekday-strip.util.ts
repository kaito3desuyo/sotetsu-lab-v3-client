import { CalendarDetailsDto } from 'src/app/libs/calendar/usecase/dtos/calendar-details.dto';

export interface WeekdayStrip {
    cells: { label: string; on: boolean }[];
    ariaLabel: string;
}

type WeekdayFlags = Pick<
    CalendarDetailsDto,
    | 'monday'
    | 'tuesday'
    | 'wednesday'
    | 'thursday'
    | 'friday'
    | 'saturday'
    | 'sunday'
>;

const WEEKDAYS: readonly { key: keyof WeekdayFlags; label: string }[] = [
    { key: 'monday', label: '月' },
    { key: 'tuesday', label: '火' },
    { key: 'wednesday', label: '水' },
    { key: 'thursday', label: '木' },
    { key: 'friday', label: '金' },
    { key: 'saturday', label: '土' },
    { key: 'sunday', label: '日' },
];

/** 月〜日の 7 つの升と、読み上げ用の文を作る */
export function buildWeekdayStrip(day: WeekdayFlags): WeekdayStrip {
    const cells = WEEKDAYS.map(({ key, label }) => ({
        label,
        on: day[key],
    }));
    const on = cells.filter((c) => c.on).map((c) => c.label);
    return {
        cells,
        ariaLabel:
            on.length > 0 ? `走る曜日: ${on.join('・')}` : '曜日の指定なし',
    };
}
