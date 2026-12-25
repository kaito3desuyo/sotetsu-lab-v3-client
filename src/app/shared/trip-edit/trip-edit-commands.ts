/**
 * 列車の編集画面へ行く配列（router.navigate に渡す）。
 * 列車のダイヤと列車の id だけを渡す。編集画面は、列車に付けられる運用をダイヤの見出しで
 * 分けて全部出すので、開いたダイヤの目印は付けない。
 * 列車のダイヤが null なら URL を作らず null を返す（`calendar_id=null` の URL にしない）。
 */
export function editTripCommands(trip: {
    calendarId: string | null;
    tripBlockId: string;
}): unknown[] | null {
    if (trip.calendarId === null) return null;
    return [
        '/admin/timetable',
        'update',
        { calendar_id: trip.calendarId, trip_block_id: trip.tripBlockId },
    ];
}
