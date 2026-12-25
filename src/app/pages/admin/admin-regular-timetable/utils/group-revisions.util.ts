import {
    DayPattern,
    RegularTimetableDto,
} from 'src/app/libs/calendar/usecase/dtos/regular-timetable.dto';

export type RevisionStatus = 'planned' | 'running' | 'ended';

export interface RevisionGroup {
    startDate: string;
    /** weekday → other → holiday の順 */
    rows: RegularTimetableDto[];
    /** weekday・holiday の 2 行がどちらも endDate === null で、startDate がいちばん新しい */
    isLatest: boolean;
    /** isLatest && startDate > today（⋮ を出す条件。manager かどうかは見ない） */
    canOperate: boolean;
    /** canOperate && weekday・holiday の 2 行が tripCount === 0 && childCalendarIds が空 */
    canCancel: boolean;
    /** startDate > today なら planned、行の endDate がすべて today より前なら ended、ほかは running */
    status: RevisionStatus;
}

const PATTERN_ORDER: Record<DayPattern, number> = {
    weekday: 0,
    other: 1,
    holiday: 2,
};

/** 定期ダイヤを改正（startDate）ごとにまとめ、新しい順に返す */
export function groupRevisions(
    rows: readonly RegularTimetableDto[],
    today: string,
): RevisionGroup[] {
    const byStart = new Map<string, RegularTimetableDto[]>();
    for (const r of rows) {
        const list = byStart.get(r.startDate);
        if (list) list.push(r);
        else byStart.set(r.startDate, [r]);
    }
    const startDates = [...byStart.keys()].sort().reverse();
    return startDates.map((startDate, index) => {
        const sorted = [...(byStart.get(startDate) ?? [])].sort(
            (a, b) => PATTERN_ORDER[a.dayPattern] - PATTERN_ORDER[b.dayPattern],
        );
        const weekday = sorted.find((r) => r.dayPattern === 'weekday');
        const holiday = sorted.find((r) => r.dayPattern === 'holiday');
        const isLatest =
            index === 0 &&
            !!weekday &&
            !!holiday &&
            !weekday.endDate &&
            !holiday.endDate;
        const canOperate = isLatest && startDate > today;
        const canCancel =
            canOperate &&
            [weekday, holiday].every(
                (r) =>
                    !!r && r.tripCount === 0 && r.childCalendarIds.length === 0,
            );
        const status: RevisionStatus =
            startDate > today
                ? 'planned'
                : sorted.length > 0 &&
                    sorted.every((r) => !!r.endDate && r.endDate < today)
                  ? 'ended'
                  : 'running';
        return {
            startDate,
            rows: sorted,
            isLatest,
            canOperate,
            canCancel,
            status,
        };
    });
}
