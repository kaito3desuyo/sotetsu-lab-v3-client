/**
 * 列車の編集画面へ行く配列（router.navigate に渡す）。
 * 開いたダイヤが定期で、列車のダイヤがそれと違う（運休日つきの列車）ときだけ、
 * 開いた定期ダイヤの運用で読み書きするため `operation_calendar_id` を付ける。
 */
export function editTripCommands(
    trip: { calendarId: string | null; tripBlockId: string },
    selected: { calendarId: string; isSpecial: boolean },
): unknown[] {
    const useOperationCalendar =
        !selected.isSpecial &&
        trip.calendarId !== null &&
        trip.calendarId !== selected.calendarId;
    return [
        '/admin/timetable',
        'update',
        {
            calendar_id: trip.calendarId,
            trip_block_id: trip.tripBlockId,
            ...(useOperationCalendar
                ? { operation_calendar_id: selected.calendarId }
                : {}),
        },
    ];
}
