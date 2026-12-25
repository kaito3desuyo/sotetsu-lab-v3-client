/** 列車のコピー画面へ行く配列 */
export function copyTripCommands(
    tripBlockId: string,
    targetCalendarId: string,
): unknown[] {
    return [
        '/admin/timetable',
        'copy',
        { calendar_id: targetCalendarId, trip_block_id: tripBlockId },
    ];
}

/** 列車の追加画面へ行く配列 */
export function addTripCommands(
    calendarId: string,
    tripDirection: number,
): unknown[] {
    return [
        '/admin/timetable',
        'add',
        { calendar_id: calendarId, trip_direction: tripDirection },
    ];
}
