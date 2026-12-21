import { RegularTimetableDto } from 'src/app/libs/calendar/usecase/dtos/regular-timetable.dto';

const compare = (a: string, b: string): number =>
    a.localeCompare(b, 'ja', { numeric: true });

/** 同じ名前で、startDate が target より前のうちいちばん新しい行（other は選ばない） */
export function findPreviousCalendar(
    rows: readonly RegularTimetableDto[],
    target: RegularTimetableDto,
): RegularTimetableDto | null {
    let found: RegularTimetableDto | null = null;
    for (const row of rows) {
        if (
            row.calendarName !== target.calendarName ||
            row.dayPattern === 'other' ||
            row.startDate >= target.startDate
        )
            continue;
        if (found === null || row.startDate > found.startDate) found = row;
    }
    return found;
}

export function diffOperationNumbers(
    current: readonly string[],
    previous: readonly string[],
): { added: string[]; removed: string[] } {
    const cur = new Set(current);
    const prev = new Set(previous);
    return {
        added: current.filter((n) => !prev.has(n)).sort(compare),
        removed: previous.filter((n) => !cur.has(n)).sort(compare),
    };
}

export function sortOperations<T extends { operationNumber: string }>(
    operations: readonly T[],
): T[] {
    return [...operations].sort((a, b) =>
        compare(a.operationNumber, b.operationNumber),
    );
}
