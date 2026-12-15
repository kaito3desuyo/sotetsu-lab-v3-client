/**
 * 列車の運用の行（tripOperationLists）から、そのページのダイヤに合う 1 行を選ぶ。
 *
 * 通常ダイヤの列車は、通常の運用の行のほかに、置き換えの臨時ダイヤ向けに写された行を持つことがある。
 * 写しは運用番号が同じで operationId だけが違い、API は順序を保証しない。
 * 先頭を取ると別のダイヤの行を拾うので、ページが読む運用の集合に入る行を選ぶ。
 *
 * - allowedOperationIds に入る operationId の行があれば、その最初の行
 * - 集合が無い・空、または合う行が無ければ、先頭の行（従来の挙動）
 */
export function pickTripOperationList<T extends { operationId: string }>(
    trip: { tripOperationLists?: readonly T[] | null } | null | undefined,
    allowedOperationIds?: ReadonlySet<string> | null,
): T | undefined {
    const lists = trip?.tripOperationLists;
    if (!lists?.length) {
        return undefined;
    }
    if (allowedOperationIds?.size) {
        const matched = lists.find((l) =>
            allowedOperationIds.has(l.operationId),
        );
        if (matched) {
            return matched;
        }
    }
    return lists[0];
}

/**
 * pickTripOperationList の末尾版。列車の最後の区間（降りる側の端）の行を選ぶ。
 * 合う行のうち最後のもの。無ければ最後の行。
 */
export function pickLastTripOperationList<T extends { operationId: string }>(
    trip: { tripOperationLists?: readonly T[] | null } | null | undefined,
    allowedOperationIds?: ReadonlySet<string> | null,
): T | undefined {
    const lists = trip?.tripOperationLists;
    if (!lists?.length) {
        return undefined;
    }
    if (allowedOperationIds?.size) {
        const matched = lists.filter((l) =>
            allowedOperationIds.has(l.operationId),
        );
        if (matched.length) {
            return matched[matched.length - 1];
        }
    }
    return lists[lists.length - 1];
}

/**
 * ダイヤで開くページ（全線時刻表・駅別時刻表）が、列車ごとに読む運用の範囲。
 * 開いた定期ダイヤの運用と、そこに結んだ臨時ダイヤごとの運用を、ダイヤの id で引く。
 */
export interface CalendarOperationScope {
    /** 開いた定期ダイヤ */
    openCalendarId: string;
    /** ダイヤの id → そのダイヤの運用の id */
    idsByCalendarId: ReadonlyMap<string, ReadonlySet<string>>;
    /** 番号を引くための、範囲に入る全運用 */
    operations: readonly { operationId: string; operationNumber: string }[];
}

/**
 * 列車が属するダイヤの運用の id。臨時ダイヤの列車はその臨時の運用、
 * 定期・運休日つきのダイヤの列車は開いた定期ダイヤの運用（運休日つきのダイヤは自前の運用を持たない）。
 */
export function operationIdsOfTrip(
    trip: { calendarId?: string | null },
    scope: CalendarOperationScope | null | undefined,
): ReadonlySet<string> | undefined {
    if (!scope) {
        return undefined;
    }
    const own = trip.calendarId
        ? scope.idsByCalendarId.get(trip.calendarId)
        : undefined;
    return own ?? scope.idsByCalendarId.get(scope.openCalendarId);
}

/**
 * 列車の運用番号のリンクが指すダイヤ。臨時ダイヤの列車はその臨時（運用表はそのダイヤの運用で引く）、
 * それ以外は開いたダイヤ
 */
export function operationLinkCalendarId(
    trip: { calendarId?: string | null },
    scope: CalendarOperationScope | null | undefined,
    openCalendarId: string | undefined,
): string | undefined {
    return trip.calendarId && scope?.idsByCalendarId.has(trip.calendarId)
        ? trip.calendarId
        : openCalendarId;
}

/**
 * 運休日つきの列車か。開いた定期ダイヤの列車でも臨時ダイヤの列車でもないものを、そう見なす
 * （臨時の一覧を取れなかったときも判定が変わらない）。
 * 運用の取得に失敗して scope が無いときは臨時と見分けられないので false にする
 * （臨時の列車に定期の運用を割り当てさせない）
 */
export function isCancellableCalendarTrip(
    trip: { calendarId?: string | null },
    scope: CalendarOperationScope | null | undefined,
    openCalendarId: string | null | undefined,
): boolean {
    return (
        !!scope &&
        !!trip.calendarId &&
        trip.calendarId !== openCalendarId &&
        !scope.idsByCalendarId.has(trip.calendarId)
    );
}

/** ダイヤで開くページで、列車の運用の行を選ぶ（列車のダイヤに合う運用の行。無ければ先頭） */
export function pickCalendarModeOperationList<
    T extends { operationId: string },
>(
    trip:
        | {
              calendarId?: string | null;
              tripOperationLists?: readonly T[] | null;
          }
        | null
        | undefined,
    scope: CalendarOperationScope | null | undefined,
): T | undefined {
    return pickTripOperationList(
        trip,
        trip ? operationIdsOfTrip(trip, scope) : undefined,
    );
}

/** 運用の行の運用番号。行が持つ operation か、範囲の運用から引く。引けなければ undefined */
export function operationNumberOfList(
    list:
        | {
              operationId: string;
              operation?: { operationNumber?: string } | null;
          }
        | undefined,
    scope: CalendarOperationScope | null | undefined,
): string | undefined {
    if (!list) {
        return undefined;
    }
    return (
        list.operation?.operationNumber ??
        scope?.operations.find((o) => o.operationId === list.operationId)
            ?.operationNumber
    );
}

/** ダイヤごとの運用から範囲を作る */
export function buildCalendarOperationScope(
    openCalendarId: string,
    operationsByCalendarId: ReadonlyMap<
        string,
        readonly { operationId: string; operationNumber: string }[]
    >,
): CalendarOperationScope {
    const idsByCalendarId = new Map<string, ReadonlySet<string>>();
    const operations: { operationId: string; operationNumber: string }[] = [];
    for (const [calendarId, list] of operationsByCalendarId) {
        idsByCalendarId.set(
            calendarId,
            new Set(list.map((o) => o.operationId)),
        );
        operations.push(...list);
    }
    return { openCalendarId, idsByCalendarId, operations };
}
