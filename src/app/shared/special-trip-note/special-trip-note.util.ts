import { formatDateRanges } from 'src/app/core/utils/format-date-ranges';
import { SpecialCalendarDetailsDto } from 'src/app/libs/calendar/usecase/dtos/special-calendar-details.dto';

/** 時刻表の印の種類。special = 臨時ダイヤの列車（◆）/ cancellable = 臨時の日に運休する定期の列車（◇） */
export type SpecialTripMark = 'special' | 'cancellable';

/** 印の記号。臨時の列車は ◆、運休する列車は ◇（同じ列車番号の 2 つの列を見分ける） */
export function specialTripMarkSymbol(mark: SpecialTripMark): string {
    return mark === 'special' ? '◆' : '◇';
}

/**
 * 列車が臨時ダイヤの列車か。列車のダイヤ（calendarId）が、その日の臨時のダイヤの id の集合にあるかで決める。
 * 現在位置・時刻表の ◆ はすべてこれで判定する（各画面に判定を散らさない）。
 */
export function isSpecialCalendarTrip(
    trip: { calendarId?: string | null } | null | undefined,
    specialCalendarIds: ReadonlySet<string>,
): boolean {
    const calendarId = trip?.calendarId;
    return !!calendarId && specialCalendarIds.has(calendarId);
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
    specials: {
        calendarId: string;
        calendarName: string;
        dates: string;
        /** `dates` に出した日（開いた定期ダイヤが走る日だけ・昇順・重複なし）'YYYY-MM-DD' */
        operatingDates: readonly string[];
        /** この臨時の日に運休させる、定期の列車の id */
        replacedTripIds: readonly string[];
    }[];
    /** 運休日（列車を運休させる臨時の運転日の和）。無ければ null */
    cancelDates: string | null;
}

/**
 * 臨時の一覧から、注記に出す日付の文言を作る。
 * 運休日は、運用の持ち方（operationMode）に関係なく、運休させる列車（replacedTripIds）を持つ臨時の運転日の和（ADR-0026）。
 */
export function buildSpecialTripContext(params: {
    openCalendarId: string;
    specials: readonly SpecialCalendarDetailsDto[];
    runsOn: (date: string) => boolean;
    today: string;
}): SpecialTripContext {
    const { openCalendarId, specials, runsOn, today } = params;
    const runningDates = (dates: readonly string[]) =>
        [...new Set(dates)].filter(runsOn).sort();
    const format = (dates: readonly string[]) =>
        formatDateRanges(dates, { runsOn, today });

    const cancelDates = format(
        specials
            .filter((special) => special.replacedTripIds.length > 0)
            .flatMap((special) => special.operatingDates),
    );

    return {
        openCalendarId,
        specials: specials.map((special) => ({
            calendarId: special.calendarId,
            calendarName: special.calendarName,
            dates: format(special.operatingDates),
            operatingDates: runningDates(special.operatingDates),
            replacedTripIds: special.replacedTripIds,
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

export interface SpecialTripDetailEntry {
    calendarName: string;
    /** 続く日をまとめた文字列。運転日が無ければ空 */
    dates: string;
    /** `dates` の元の日。'YYYY-MM-DD'・昇順 */
    dateKeys: readonly string[];
}

export interface SpecialTripDetail {
    mark: SpecialTripMark;
    entries: SpecialTripDetailEntry[];
}

/**
 * 印を押した列車 1 本の、運転日（◆）または運休日（◇）の中身を作る。
 * ◇ は、その列車を運休させる臨時を並べる。元の臨時が引けないときは、運休させる列車を持つ臨時を全部並べる。
 * context が無い、または開いたダイヤの文脈でないときは null。
 */
export function describeSpecialTrip(
    context: SpecialTripContext | null,
    trip: { tripId: string; calendarId?: string | null },
    mark: SpecialTripMark,
    openCalendarId: string | null,
): SpecialTripDetail | null {
    if (!context || context.openCalendarId !== openCalendarId) return null;

    let picked: SpecialTripContext['specials'];
    if (mark === 'special') {
        picked = context.specials.filter(
            (special) => special.calendarId === trip.calendarId,
        );
    } else {
        const owners = context.specials.filter((special) =>
            special.replacedTripIds.includes(trip.tripId),
        );
        picked =
            owners.length > 0
                ? owners
                : context.specials.filter(
                      (special) => special.replacedTripIds.length > 0,
                  );
    }
    // 最初の日付の早い順に並べる（日付の無い臨時は最後）
    const firstDate = (special: (typeof picked)[number]) =>
        special.operatingDates[0] ?? '9999-99-99';
    const byFirstDate = [...picked].sort((a, b) =>
        firstDate(a).localeCompare(firstDate(b)),
    );
    return {
        mark,
        entries: byFirstDate.map((special) => ({
            calendarName: special.calendarName,
            dates: special.dates,
            dateKeys: special.operatingDates,
        })),
    };
}
