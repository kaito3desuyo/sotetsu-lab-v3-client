import { SpecialCalendarDetailsDto } from 'src/app/libs/calendar/usecase/dtos/special-calendar-details.dto';
import { SpecialTripContext } from '../special-trip-note/special-trip-note.util';

/** 臨時ダイヤ S の日に走る列車を選ぶための、S と開いた定期ダイヤに結んだ臨時の情報 */
export interface SpecialDayFilter {
    specialId: string;
    /** 開いた定期ダイヤに結んだ臨時すべての id（S を含む） */
    specialCalendarIds: ReadonlySet<string>;
    /** S が運休させる、定期の列車の id */
    replacedTripIds: ReadonlySet<string>;
}

/** S が臨時の一覧に無い、または context・specialId が無いときは null */
export function specialDayFilterOf(
    context: SpecialTripContext | null,
    specialId: string | null,
): SpecialDayFilter | null {
    if (!context || !specialId) return null;
    const special = context.specials.find((s) => s.calendarId === specialId);
    if (!special) return null;
    return {
        specialId,
        specialCalendarIds: new Set(context.specials.map((s) => s.calendarId)),
        replacedTripIds: new Set(special.replacedTripIds),
    };
}

/** 一覧にある S で、親に calendarId を持つもの。無ければ null（「見つからない」の判定の元） */
export function findSpecialOfCalendar(
    specials: readonly SpecialCalendarDetailsDto[],
    calendarId: string,
    specialId: string | null,
): SpecialCalendarDetailsDto | null {
    if (!specialId) return null;
    return (
        specials.find(
            (s) =>
                s.calendarId === specialId &&
                s.parentCalendarIds.includes(calendarId),
        ) ?? null
    );
}

/**
 * 臨時ダイヤの一覧から作る。文脈（SpecialTripContext）を持たないページ用。
 * specialCalendarIds は親に calendarId を持つ臨時の id（S を含む）。S が一覧に無い・specialId が null なら null
 */
export function specialDayFilterFromList(
    specials: readonly SpecialCalendarDetailsDto[],
    calendarId: string,
    specialId: string | null,
): SpecialDayFilter | null {
    const special = findSpecialOfCalendar(specials, calendarId, specialId);
    if (!special || !specialId) return null;
    return {
        specialId,
        specialCalendarIds: new Set(
            specials
                .filter((s) => s.parentCalendarIds.includes(calendarId))
                .map((s) => s.calendarId),
        ),
        replacedTripIds: new Set(special.replacedTripIds),
    };
}

/**
 * S の日に走る列車か。S が運休させる列車と、S 以外の臨時の列車は走らない。
 * 親の列車と、S が運休させない運休日つきの列車は走る。filter が null なら絞らない。
 */
export function isTripOnSpecialDay(
    trip: { tripId: string; calendarId?: string | null },
    filter: SpecialDayFilter | null,
): boolean {
    if (!filter) return true;
    if (filter.replacedTripIds.has(trip.tripId)) return false;
    const calendarId = trip.calendarId;
    if (
        calendarId &&
        calendarId !== filter.specialId &&
        filter.specialCalendarIds.has(calendarId)
    ) {
        return false;
    }
    return true;
}

/** ブロックの列車を S の日に走るものに絞り、列車が 0 本になったブロックを外す。元は変えない */
export function filterTripBlocksForSpecialDay<
    T extends { tripId: string; calendarId?: string | null },
    B extends { trips: readonly T[] },
>(blocks: readonly B[], filter: SpecialDayFilter | null): B[] {
    if (!filter) return blocks as B[];
    return blocks
        .map((block) => ({
            ...block,
            trips: block.trips.filter((trip) =>
                isTripOnSpecialDay(trip, filter),
            ),
        }))
        .filter((block) => block.trips.length > 0);
}

/** 印と注記を S の日だけにするため、context を S 1 つに絞る。S が一覧に無ければ null */
export function narrowContextToSpecial(
    context: SpecialTripContext | null,
    specialId: string | null,
): SpecialTripContext | null {
    if (!specialId) return context;
    const special = context?.specials.find((s) => s.calendarId === specialId);
    if (!context || !special) return null;
    return {
        openCalendarId: context.openCalendarId,
        specials: [special],
        cancelDates: null,
    };
}
