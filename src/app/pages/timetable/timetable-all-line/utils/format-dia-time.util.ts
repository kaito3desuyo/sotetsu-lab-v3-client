/**
 * 時刻（HH:mm:ss）を全線時刻表の書式にする。1 桁の時は「-500」のように頭に「-」を付ける。
 * DiaPro の合字（rlig）がこの書式を時刻の字形に置き換える（フォント同梱の Demo.html と同じ書式）。
 * 混入ではないので消さないこと（2026-07 に一度消して本番とずれた）。
 * GTFS では 24 時以降の時刻（"24:10:00"）があるので、日時型に直さず文字列のまま時を残す（時は 0 埋めしない）。
 */
export function formatDiaTime(timeString: string | null | undefined): string {
    if (!timeString) return '';
    const [hour, minute] = timeString.split(':');
    let time = `${Number(hour)}${minute}`;
    if (time.length === 3) {
        time = '-' + time;
    }
    return time;
}
