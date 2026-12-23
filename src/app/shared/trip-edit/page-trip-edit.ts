/**
 * 定期ダイヤで開くページの列車番号から編集を開くための引数（`app-trip-label` の `edit`）。
 * 選んでいるダイヤはそのページのダイヤ（臨時の選択肢を持たないページ用）。
 * ダイヤが選ばれていない・列車に trip block が無いときは null（今のリンクのまま）。
 */
export function pageTripEdit(
    trip:
        { calendarId?: string | null; tripBlockId?: string } | null | undefined,
    calendarId: string | null | undefined,
): {
    trip: { calendarId: string | null; tripBlockId: string };
    selected: { calendarId: string; isSpecial: boolean };
} | null {
    if (!trip?.tripBlockId || !calendarId) return null;
    return {
        trip: {
            calendarId: trip.calendarId ?? null,
            tripBlockId: trip.tripBlockId,
        },
        selected: { calendarId, isSpecial: false },
    };
}
