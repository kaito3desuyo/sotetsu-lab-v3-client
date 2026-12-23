/**
 * 列車の編集画面へ行く配列（router.navigate に渡す）。
 * 開いたダイヤが定期で、列車のダイヤがそれと違う運休日つきの列車だけ、
 * 開いた定期ダイヤの運用で読み書きするため `operation_calendar_id` を付ける。
 * 列車のダイヤが臨時ダイヤ（`specialCalendarIds`）なら付けない（全線時刻表の編集ボタンと同じ）。
 * 列車のダイヤが null なら URL を作らず null を返す（`calendar_id=null` の URL にしない）。
 */
export function editTripCommands(
    trip: { calendarId: string | null; tripBlockId: string },
    selected: { calendarId: string; isSpecial: boolean },
    specialCalendarIds: ReadonlySet<string> = new Set(),
): unknown[] | null {
    if (trip.calendarId === null) return null;
    const useOperationCalendar =
        !selected.isSpecial &&
        trip.calendarId !== selected.calendarId &&
        !specialCalendarIds.has(trip.calendarId);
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
