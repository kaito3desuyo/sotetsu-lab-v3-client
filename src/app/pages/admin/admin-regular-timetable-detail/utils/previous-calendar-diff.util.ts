import { compareOperationNumbers } from 'src/app/core/utils/generate-operation-sort-number';
import { RegularTimetableDto } from 'src/app/libs/calendar/usecase/dtos/regular-timetable.dto';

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
        added: current
            .filter((n) => !prev.has(n))
            .sort(compareOperationNumbers),
        removed: previous
            .filter((n) => !cur.has(n))
            .sort(compareOperationNumbers),
    };
}

export function sortOperations<T extends { operationNumber: string }>(
    operations: readonly T[],
): T[] {
    return [...operations].sort((a, b) =>
        compareOperationNumbers(a.operationNumber, b.operationNumber),
    );
}
