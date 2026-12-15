import { formatDateRanges } from 'src/app/core/utils/format-date-ranges';
import { SpecialCalendarDetailsDto } from 'src/app/libs/calendar/usecase/dtos/special-calendar-details.dto';

/** 時刻表の印の種類。special = 臨時ダイヤの列車（◆）/ cancellable = 臨時の日に運休する定期の列車（◇） */
export type SpecialTripMark = 'special' | 'cancellable';

/** 印の記号。臨時の列車は ◆、運休する列車は ◇（同じ列車番号の 2 つの列を見分ける） */
export function specialTripMarkSymbol(mark: SpecialTripMark): string {
    return mark === 'special' ? '◆' : '◇';
}

/** 注記の 1 行。`text` に印は含めない（描く側が `mark` から付ける） */
export interface SpecialTripNote {
    key: string;
    mark: SpecialTripMark;
    text: string;
}

/**
 * 開いた定期ダイヤに結んだ臨時の、運転日の文言。
 * 日付は開いた定期ダイヤが走る日だけで、続く日をまとめた文字列（走る日が無ければ空）。
 */
export interface SpecialTripContext {
    openCalendarId: string;
    specials: { calendarId: string; calendarName: string; dates: string }[];
    /** 運休日（置き換える臨時の運転日の和）。無ければ null */
    cancelDates: string | null;
}

/**
 * 臨時の一覧から、注記に出す日付の文言を作る。
 * 運休日は、開いた定期ダイヤを親に持つ replace の臨時で、列車を置き換えているものの運転日の和（ADR-0026 決定 7）。
 */
export function buildSpecialTripContext(params: {
    openCalendarId: string;
    specials: readonly SpecialCalendarDetailsDto[];
    runsOn: (date: string) => boolean;
    today: string;
}): SpecialTripContext {
    const { openCalendarId, specials, runsOn, today } = params;
    const format = (dates: readonly string[]) =>
        formatDateRanges(dates, { runsOn, today });

    const cancelDates = format(
        specials
            .filter(
                (special) =>
                    special.operationMode === 'replace' &&
                    special.replacedTripIds.length > 0,
            )
            .flatMap((special) => special.operatingDates),
    );

    return {
        openCalendarId,
        specials: specials.map((special) => ({
            calendarId: special.calendarId,
            calendarName: special.calendarName,
            dates: format(special.operatingDates),
        })),
        cancelDates: cancelDates === '' ? null : cancelDates,
    };
}

/**
 * 列車ごとの ◆ の種類と、表の下に出す注記を作る。
 * 臨時の一覧に無い、開いた定期以外のダイヤの列車は、運休日つきのダイヤの列車として扱う。
 * 運休日が無いとき、context が無いとき（取得の失敗）と、開いたダイヤの文脈でないときは、運休日つきの列車にも ◆ を付けない。
 */
export function buildSpecialTripMarks(
    context: SpecialTripContext | null,
    trips: readonly { tripId: string; calendarId?: string | null }[],
    openCalendarId: string | null,
): { marks: ReadonlyMap<string, SpecialTripMark>; notes: SpecialTripNote[] } {
    const marks = new Map<string, SpecialTripMark>();
    // ダイヤを切り替える間は、前のダイヤの文脈のまま新しい列車が届くことがある。違うダイヤの文脈は使わない
    if (!context || context.openCalendarId !== openCalendarId) {
        return { marks, notes: [] };
    }

    const specials = new Map(context.specials.map((s) => [s.calendarId, s]));
    const usedSpecialIds = new Set<string>();
    let hasCancellable = false;

    for (const trip of trips) {
        const calendarId = trip.calendarId;
        if (!calendarId || calendarId === context.openCalendarId) continue;
        if (specials.has(calendarId)) {
            marks.set(trip.tripId, 'special');
            usedSpecialIds.add(calendarId);
        } else if (context.cancelDates !== null) {
            marks.set(trip.tripId, 'cancellable');
            hasCancellable = true;
        }
    }

    const notes: SpecialTripNote[] = context.specials
        .filter((special) => usedSpecialIds.has(special.calendarId))
        .map((special) => ({
            key: special.calendarId,
            mark: 'special' as const,
            text: `${special.calendarName}: ${special.dates === '' ? '運転日なし' : `${special.dates} 運転`}`,
        }));
    if (hasCancellable && context.cancelDates !== null) {
        notes.push({
            key: 'cancel',
            mark: 'cancellable',
            text: `${context.cancelDates} は運休`,
        });
    }
    return { marks, notes };
}
