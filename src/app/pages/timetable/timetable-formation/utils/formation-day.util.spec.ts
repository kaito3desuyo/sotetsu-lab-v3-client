import { FormationDetailsDto } from 'src/app/libs/formation/usecase/dtos/formation-details.dto';
import {
    OperationSightingDetailsDto,
    OperationSightingInvalidationDetailsDto,
} from 'src/app/libs/operation-sighting/usecase/dtos/operation-sighting-details.dto';
import {
    ItineraryLinkEndDto,
    OperationItineraryLinkDto,
} from 'src/app/libs/operation/usecase/dtos/operation-itinerary-link.dto';
import { OperationDetailsDto } from 'src/app/libs/operation/usecase/dtos/operation-details.dto';
import { OperationTripsDto } from 'src/app/libs/operation/usecase/dtos/operation-trips.dto';
import { TripOperationListWithTimesDto } from 'src/app/libs/trip/usecase/dtos/trip-operation-list-details.dto';
import {
    basisAt,
    buildFormationDay,
    dropCarriedCopies,
    FormationDayInput,
    FormationDayRow,
    missingOperationIds,
    operationChain,
} from './formation-day.util';

const BASE_DATE = '2026-11-11';

/** 'HH:mm' -> TimeDetailsDto 用（days は 1 始まり。24 時超えは days 2） */
function t(hm: string) {
    const [h, m] = hm.split(':').map(Number);
    return {
        timeId: `t-${hm}`,
        departureDays: h >= 24 ? 2 : 1,
        departureTime: `${String(h % 24).padStart(2, '0')}:${String(m).padStart(2, '0')}:00`,
        arrivalDays: h >= 24 ? 2 : 1,
        arrivalTime: `${String(h % 24).padStart(2, '0')}:${String(m).padStart(2, '0')}:00`,
    };
}

function tol(
    id: string,
    operationId: string,
    start: string,
    end: string,
    trip: { depotIn?: boolean; depotOut?: boolean } = {},
): TripOperationListWithTimesDto {
    return {
        tripOperationListId: id,
        tripId: `trip-${id}`,
        operationId,
        startStationId: `s-${id}-start`,
        endStationId: `s-${id}-end`,
        startTime: t(start),
        endTime: t(end),
        trip: { tripId: `trip-${id}`, ...trip },
    } as TripOperationListWithTimesDto;
}

function op(
    operationId: string,
    operationNumber: string,
    trips: TripOperationListWithTimesDto[],
): OperationTripsDto {
    return {
        operation: { operationId, operationNumber } as OperationDetailsDto,
        trips,
    };
}

function jst(hm: string): string {
    return `${BASE_DATE}T${hm}:00+09:00`;
}

function sighting(
    id: string,
    formationId: string,
    operationId: string,
    hm: string,
    extra: Partial<OperationSightingDetailsDto> = {},
): OperationSightingDetailsDto {
    return {
        operationSightingId: id,
        formationId,
        operationId,
        sightingTime: jst(hm),
        ...extra,
    } as OperationSightingDetailsDto;
}

/** 前=prevTol の運用の最後の列車、次=nextTol（別の運用の最初の列車）の運番変更 */
function link(
    from: TripOperationListWithTimesDto,
    to: TripOperationListWithTimesDto,
    fromNumber: string,
    toNumber: string,
): OperationItineraryLinkDto[] {
    return [
        {
            tripOperationListId: from.tripOperationListId,
            tripId: from.tripId,
            operationId: from.operationId,
            previous: null,
            next: {
                tripOperationListId: to.tripOperationListId,
                tripId: to.tripId,
                operationId: to.operationId,
                operationNumber: toNumber,
                stationId: 'st-transfer',
                rule: 1,
            },
        },
        {
            tripOperationListId: to.tripOperationListId,
            tripId: to.tripId,
            operationId: to.operationId,
            previous: {
                tripOperationListId: from.tripOperationListId,
                tripId: from.tripId,
                operationId: from.operationId,
                operationNumber: fromNumber,
                stationId: 'st-transfer',
                rule: 1,
            },
            next: null,
        },
    ];
}

function input(partial: Partial<FormationDayInput>): FormationDayInput {
    return {
        formationId: 'f1',
        baseDate: BASE_DATE,
        sightings: [],
        firstOperationId: null,
        tripsByOperationId: {},
        links: [],
        ...partial,
    };
}

/** 行を短い文字列にして並びを比べやすくする */
function summarize(rows: FormationDayRow[]): string[] {
    return rows.map((r) => {
        switch (r.kind) {
            case 'trip':
                return `trip:${r.trip.tripOperationListId}${r.estimated ? '?' : ''}`;
            case 'depot':
                return `depot:${r.label}`;
            case 'transfer':
                return `transfer:${r.from}>${r.to}`;
            case 'swap':
                return `swap:${r.toOperationNumber}`;
            case 'unknown':
                return `unknown:${r.lastOperationNumber}`;
        }
    });
}

/** summarize の「?」を、過ぎた扱い（estimated）でなく「?」の印（inferred）で付けたもの */
function summarizeInferred(rows: FormationDayRow[]): string[] {
    return summarize(rows).map((text, i) => {
        const r = rows[i];
        return r.kind === 'trip' && r.inferred ? `${text}?` : text;
    });
}

describe('buildFormationDay', () => {
    const a1 = tol('a1', 'op16', '08:00', '09:00');
    const a2 = tol('a2', 'op16', '09:30', '10:30');
    const b1 = tol('b1', 'op15', '11:00', '12:00');
    const b2 = tol('b2', 'op15', '12:30', '13:30');
    const trips = {
        op16: op('op16', '16K', [a2, a1]),
        op15: op('op15', '15K', [b2, b1]),
    };

    it('目撃が無ければ firstOperationId の列車を時刻順に並べる', () => {
        const rows = buildFormationDay(
            input({ firstOperationId: 'op16', tripsByOperationId: trips }),
        );
        expect(summarize(rows)).toEqual(['trip:a1', 'trip:a2']);
        expect(rows[0]).toMatchObject({
            kind: 'trip',
            operationId: 'op16',
            operationNumber: '16K',
            estimated: false,
        });
    });

    it('9:06 の目撃は days=1 の 9:00〜9:30 の列車に当たる', () => {
        const m1 = tol('m1', 'op55', '07:00', '08:00');
        const m2 = tol('m2', 'op55', '09:00', '09:30');
        const n1 = tol('n1', 'op59', '07:00', '08:00');
        const n2 = tol('n2', 'op59', '09:00', '09:30');
        const rows = buildFormationDay(
            input({
                sightings: [
                    sighting('s1', 'f1', 'op55', '07:30'),
                    sighting('s2', 'f1', 'op59', '09:06'),
                ],
                tripsByOperationId: {
                    op55: op('op55', '55', [m1, m2]),
                    op59: op('op59', '59', [n1, n2]),
                },
            }),
        );
        // 9:06 を含むのは m2（9:00〜9:30）なので、そこから 59 の n2 に替わる
        expect(summarize(rows)).toEqual(['trip:m1', 'swap:59', 'trip:n2']);
    });

    it('目撃の時刻を、その時刻を含む同じ運用の列車に付ける', () => {
        const m1 = tol('m1', 'op55', '07:00', '08:00');
        const m2 = tol('m2', 'op55', '09:00', '09:30');
        const n1 = tol('n1', 'op59', '07:00', '08:00');
        const n2 = tol('n2', 'op59', '09:00', '09:30');
        const rows = buildFormationDay(
            input({
                sightings: [
                    sighting('s1', 'f1', 'op55', '07:30'),
                    sighting('s2', 'f1', 'op59', '09:06'),
                    sighting('s3', 'f1', 'op59', '09:20'),
                ],
                tripsByOperationId: {
                    op55: op('op55', '55', [m1, m2]),
                    op59: op('op59', '59', [n1, n2]),
                },
            }),
        );
        const marks = rows.flatMap((r) =>
            r.kind === 'trip'
                ? [[r.trip.tripOperationListId, r.sightingTimes]]
                : [],
        );
        expect(marks).toEqual([
            ['m1', [jst('07:30')]],
            ['n2', [jst('09:06'), jst('09:20')]],
        ]);
    });

    it('自分の目撃がある列車は、次の差し替えの前でも推定にしない', () => {
        const m = ['07:00', '09:00', '10:00'].map((h, i) =>
            tol(`m${i + 1}`, 'op55', h, h.replace(':00', ':30')),
        );
        const n = ['07:00', '09:00', '10:00'].map((h, i) =>
            tol(`n${i + 1}`, 'op59', h, h.replace(':00', ':30')),
        );
        const rows = buildFormationDay(
            input({
                sightings: [
                    sighting('s1', 'f1', 'op55', '07:10'),
                    sighting('s2', 'f1', 'op59', '09:06'),
                    sighting('s3', 'f1', 'op55', '10:10'),
                ],
                tripsByOperationId: {
                    op55: op('op55', '55', m),
                    op59: op('op59', '59', n),
                },
            }),
        );
        const n2 = rows.find(
            (r) => r.kind === 'trip' && r.trip.tripOperationListId === 'n2',
        );
        expect(n2).toMatchObject({
            estimated: false,
            sightingTimes: [jst('09:06')],
        });
    });

    it('運番変更で 16K から 15K に続け、transfer の帯を入れる', () => {
        const rows = buildFormationDay(
            input({
                firstOperationId: 'op16',
                tripsByOperationId: trips,
                links: link(a2, b1, '16K', '15K'),
            }),
        );
        expect(summarize(rows)).toEqual([
            'trip:a1',
            'trip:a2',
            'transfer:16K>15K',
            'trip:b1',
            'trip:b2',
        ]);
        expect(rows[2]).toMatchObject({ stationId: 'st-transfer' });
        expect(
            rows.every((r) => r.kind !== 'trip' || r.estimated === false),
        ).toBe(true);
    });

    it('15:00 に 15K で目撃され、ダイヤで 16K から 15K に移るなら、朝は 16K', () => {
        const rows = buildFormationDay(
            input({
                sightings: [sighting('s1', 'f1', 'op15', '11:30')],
                tripsByOperationId: trips,
                links: link(a2, b1, '16K', '15K'),
            }),
        );
        expect(summarize(rows)).toEqual([
            'trip:a1',
            'trip:a2',
            'transfer:16K>15K',
            'trip:b1',
            'trip:b2',
        ]);
    });

    it('15:40 に 59 で目撃されたら、その時刻を含む列車から 59 に替え、swap の帯を入れる', () => {
        const c1 = tol('c1', 'op59', '14:00', '15:00');
        const c2 = tol('c2', 'op59', '15:30', '16:30');
        const c3 = tol('c3', 'op59', '17:00', '18:00');
        const op55 = op('op55', '55', [
            tol('d1', 'op55', '08:00', '09:00'),
            tol('d2', 'op55', '15:10', '16:10'),
            tol('d3', 'op55', '16:40', '17:40'),
        ]);
        const rows = buildFormationDay(
            input({
                sightings: [
                    sighting('s1', 'f1', 'op55', '08:30'),
                    sighting('s2', 'f1', 'op59', '15:40'),
                ],
                tripsByOperationId: {
                    op55,
                    op59: op('op59', '59', [c1, c2, c3]),
                },
            }),
        );
        // 15:40 を含むのは 55 の d2（15:10〜16:10）。そこから 59 の c2（15:30〜16:30）に替わる
        expect(summarize(rows)).toEqual([
            'trip:d1',
            'swap:59',
            'trip:c2',
            'trip:c3',
        ]);
        expect(rows[1]).toMatchObject({
            kind: 'swap',
            sightingTime: jst('15:40'),
            toOperationNumber: '59',
        });
    });

    it('目撃と目撃の間の列車は estimated', () => {
        const op55 = op('op55', '55', [
            tol('d1', 'op55', '08:00', '09:00'),
            tol('d2', 'op55', '10:00', '11:00'),
            tol('d3', 'op55', '12:00', '13:00'),
            tol('d4', 'op55', '15:10', '16:10'),
        ]);
        const op59 = op('op59', '59', [tol('c1', 'op59', '15:30', '16:30')]);
        const rows = buildFormationDay(
            input({
                sightings: [
                    sighting('s1', 'f1', 'op55', '08:30'),
                    sighting('s2', 'f1', 'op59', '15:40'),
                ],
                tripsByOperationId: { op55, op59 },
            }),
        );
        expect(summarize(rows)).toEqual([
            'trip:d1',
            'trip:d2?',
            'trip:d3?',
            'swap:59',
            'trip:c1',
        ]);
    });

    it('15:20 に 8711 が 55 で目撃され、この編成に新しい目撃が無ければ unknown の行を置く', () => {
        const op55 = op('op55', '55', [
            tol('d1', 'op55', '08:00', '09:00'),
            tol('d2', 'op55', '15:00', '16:00'),
            tol('d3', 'op55', '16:30', '17:30'),
        ]);
        const rows = buildFormationDay(
            input({
                sightings: [
                    sighting('s1', 'f1', 'op55', '08:30'),
                    sighting('s2', 'f2', 'op55', '15:20', {
                        formation: {
                            formationId: 'f2',
                            formationNumber: '8711',
                        } as FormationDetailsDto,
                    }),
                ],
                tripsByOperationId: { op55 },
            }),
        );
        expect(summarize(rows)).toEqual(['trip:d1', 'unknown:55']);
        expect(rows[1]).toEqual({
            kind: 'unknown',
            lastOperationNumber: '55',
            evictedBy: { formationNumber: '8711', sightingTime: jst('15:20') },
        });
    });

    it('目撃の一覧は編成を付けて返さないので、unknown の行の編成番号は formationNumberById から引く', () => {
        const op55 = op('op55', '55', [
            tol('d1', 'op55', '08:00', '09:00'),
            tol('d2', 'op55', '15:00', '16:00'),
        ]);
        const rows = buildFormationDay(
            input({
                sightings: [
                    sighting('s1', 'f1', 'op55', '08:30'),
                    sighting('s2', 'f2', 'op55', '15:20'),
                ],
                tripsByOperationId: { op55 },
                formationNumberById: { f1: '9702', f2: '10701' },
            }),
        );
        expect(rows[1]).toEqual({
            kind: 'unknown',
            lastOperationNumber: '55',
            evictedBy: { formationNumber: '10701', sightingTime: jst('15:20') },
        });
    });

    describe('自分の目撃と目撃の間で別の編成に追い出された', () => {
        const f2 = {
            formationId: 'f2',
            formationNumber: '10701',
        } as FormationDetailsDto;
        const op63 = (withDepot: boolean) =>
            op('op63', '63', [
                tol('e1', 'op63', '06:14', '09:33', { depotOut: true }),
                tol('e2', 'op63', '09:40', '10:00', {
                    depotIn: withDepot,
                }),
                tol('e3', 'op63', '14:17', '15:00', { depotOut: withDepot }),
                tol('e4', 'op63', '15:30', '17:53'),
            ]);
        const op69 = op('op69', '69', [
            tol('g1', 'op69', '17:50', '18:30'),
            tol('g2', 'op69', '18:40', '19:30', { depotIn: true }),
        ]);

        it('入庫を挟む運用は、入庫で区切られ、出庫のあとの別の編成の目撃は不明にしない', () => {
            const rows = buildFormationDay(
                input({
                    sightings: [
                        sighting('s1', 'f1', 'op63', '06:50'),
                        sighting('s2', 'f2', 'op63', '14:21', {
                            formation: f2,
                        }),
                        sighting('s3', 'f1', 'op69', '18:00'),
                    ],
                    tripsByOperationId: { op63: op63(true), op69 },
                }),
            );
            expect(summarize(rows)).toEqual([
                'depot:out',
                'trip:e1',
                'trip:e2?',
                'depot:in',
                'swap:69',
                'trip:g1',
                'trip:g2',
                'depot:in',
            ]);
            expect(rows.some((r) => r.kind === 'unknown')).toBe(false);
        });

        it('入庫を挟まなければ、追い出した目撃の列車の手前で切る', () => {
            const rows = buildFormationDay(
                input({
                    sightings: [
                        sighting('s1', 'f1', 'op63', '06:50'),
                        sighting('s2', 'f2', 'op63', '14:21', {
                            formation: f2,
                        }),
                        sighting('s3', 'f1', 'op69', '18:00'),
                    ],
                    tripsByOperationId: { op63: op63(false), op69 },
                }),
            );
            expect(summarize(rows)).toEqual([
                'depot:out',
                'trip:e1',
                'trip:e2?',
                'unknown:63',
                'swap:69',
                'trip:g1',
                'trip:g2',
                'depot:in',
            ]);
        });

        it('別の編成の目撃が違う運用なら何も変わらない', () => {
            const rows = buildFormationDay(
                input({
                    sightings: [
                        sighting('s1', 'f1', 'op63', '06:50'),
                        sighting('s2', 'f2', 'op69', '14:21', {
                            formation: f2,
                        }),
                        sighting('s3', 'f1', 'op69', '18:00'),
                    ],
                    tripsByOperationId: { op63: op63(true), op69 },
                }),
            );
            expect(rows.some((r) => r.kind === 'unknown')).toBe(false);
            expect(summarize(rows)).toContain('swap:69');
            // 出庫のあとの区切りに直接の目撃が無いので、e3 は入庫の前の編成を推定で続ける
            expect(summarize(rows)).toContain('trip:e3?');
        });
    });

    it('運番変更で同じ運用に戻っても止まる', () => {
        // A(a1) -> B(b1) -> A(a1) の輪
        const x1 = tol('x1', 'opA', '08:00', '09:00');
        const y1 = tol('y1', 'opB', '09:30', '10:30');
        const rows = buildFormationDay(
            input({
                firstOperationId: 'opA',
                tripsByOperationId: {
                    opA: op('opA', 'A', [x1]),
                    opB: op('opB', 'B', [y1]),
                },
                links: [
                    ...link(x1, y1, 'A', 'B'),
                    {
                        tripOperationListId: 'y1',
                        tripId: 'trip-y1',
                        operationId: 'opB',
                        previous: null,
                        next: {
                            tripOperationListId: 'x1',
                            tripId: 'trip-x1',
                            operationId: 'opA',
                            operationNumber: 'A',
                            stationId: 'st-loop',
                            rule: 1,
                        },
                    },
                ],
            }),
        );
        expect(summarize(rows).filter((s) => s.startsWith('trip:'))).toEqual([
            'trip:x1',
            'trip:y1',
        ]);
    });

    it('不明の行の運用番号は、追い出した目撃の運用にそろえる', () => {
        // 16K で目撃 → ダイヤで 15K に運番変更 → 8711 が 15K で目撃
        const rows = buildFormationDay(
            input({
                sightings: [
                    sighting('s1', 'f1', 'op16', '08:30'),
                    sighting('s2', 'f2', 'op15', '11:30', {
                        formation: {
                            formationId: 'f2',
                            formationNumber: '8711',
                        } as FormationDetailsDto,
                    }),
                ],
                tripsByOperationId: trips,
                links: link(a2, b1, '16K', '15K'),
            }),
        );
        expect(summarize(rows)).toEqual(['trip:a1', 'trip:a2', 'unknown:15K']);
        expect(rows[2]).toMatchObject({
            kind: 'unknown',
            lastOperationNumber: '15K',
            evictedBy: { formationNumber: '8711', sightingTime: jst('11:30') },
        });
    });

    it('previous をさかのぼって輪になっても止まる', () => {
        // A(x1) ← B(y1) ← A(x1) の輪
        const x1 = tol('x1', 'opA', '08:00', '09:00');
        const y1 = tol('y1', 'opB', '09:30', '10:30');
        const end = (
            t: TripOperationListWithTimesDto,
            operationNumber: string,
        ): ItineraryLinkEndDto => ({
            tripOperationListId: t.tripOperationListId,
            tripId: t.tripId,
            operationId: t.operationId,
            operationNumber,
            stationId: 'st-loop',
            rule: 1,
        });
        const rows = buildFormationDay(
            input({
                firstOperationId: 'opA',
                tripsByOperationId: {
                    opA: op('opA', 'A', [x1]),
                    opB: op('opB', 'B', [y1]),
                },
                links: [
                    {
                        tripOperationListId: 'x1',
                        tripId: 'trip-x1',
                        operationId: 'opA',
                        previous: end(y1, 'B'),
                        next: null,
                    },
                    {
                        tripOperationListId: 'y1',
                        tripId: 'trip-y1',
                        operationId: 'opB',
                        previous: end(x1, 'A'),
                        next: null,
                    },
                ],
            }),
        );
        const tripIds = rows.flatMap((r) =>
            r.kind === 'trip' ? [r.trip.tripOperationListId] : [],
        );
        expect(new Set(tripIds).size).toBe(tripIds.length);
        expect([...tripIds].sort()).toEqual(['x1', 'y1']);
    });

    it('無効にされた目撃は使わない', () => {
        const rows = buildFormationDay(
            input({
                firstOperationId: 'op16',
                sightings: [
                    sighting('s1', 'f1', 'op15', '11:30', {
                        invalidation: {
                            operationSightingInvalidationId: 'inv',
                            operationSightingId: 's1',
                        } as OperationSightingInvalidationDetailsDto,
                    }),
                    sighting('s2', 'f2', 'op16', '12:00', {
                        invalidation: {
                            operationSightingInvalidationId: 'inv2',
                            operationSightingId: 's2',
                        } as OperationSightingInvalidationDetailsDto,
                    }),
                ],
                tripsByOperationId: trips,
            }),
        );
        // 15K の目撃は無効、別の編成の目撃も無効なので unknown にもならない
        expect(summarize(rows)).toEqual(['trip:a1', 'trip:a2']);
    });

    it('入出庫と日中の一時入庫を depot の行にする', () => {
        const e1 = tol('e1', 'op16', '05:00', '06:00', { depotOut: true });
        const e2 = tol('e2', 'op16', '12:00', '13:00', { depotIn: true });
        const e3 = tol('e3', 'op16', '14:00', '15:00', { depotOut: true });
        const e4 = tol('e4', 'op16', '24:10', '24:50', { depotIn: true });
        const rows = buildFormationDay(
            input({
                firstOperationId: 'op16',
                tripsByOperationId: {
                    op16: op('op16', '16K', [e1, e2, e3, e4]),
                },
            }),
        );
        // 目撃が無いのですべて「?」。出庫のあとの区切りは推定で続ける
        expect(summarizeInferred(rows)).toEqual([
            'depot:out',
            'trip:e1?',
            'trip:e2?',
            'depot:in',
            'depot:out',
            'trip:e3?',
            'trip:e4?',
            'depot:in',
        ]);
        expect(rows[0]).toEqual({
            kind: 'depot',
            label: 'out',
            stationId: 's-e1-start',
            time: '05:00',
        });
        // 日中の一時入庫で区切られるので、出庫のあとの区切りは検索の時刻で選ぶ
        const later = buildFormationDay(
            input({
                firstOperationId: 'op16',
                firstOperationAtSeconds: 14 * 3600 + 30 * 60,
                tripsByOperationId: {
                    op16: op('op16', '16K', [e1, e2, e3, e4]),
                },
            }),
        );
        expect(summarize(later)).toEqual([
            'depot:out',
            'trip:e3',
            'trip:e4',
            'depot:in',
        ]);
        expect(later[3]).toEqual({
            kind: 'depot',
            label: 'in',
            stationId: 's-e4-end',
            time: '00:50',
        });
    });

    it('引き継ぎの目撃は operationId の運用を使い carriedOver を付ける', () => {
        const rows = buildFormationDay(
            input({
                sightings: [
                    sighting('s1', 'f1', 'o-12', '08:30', {
                        sightedAsOperation: {
                            operationId: 'o-11',
                            operationNumber: '11K',
                        },
                    }),
                ],
                tripsByOperationId: {
                    'o-11': op('o-11', '11K', [
                        tol('p1', 'o-11', '08:00', '09:00'),
                    ]),
                    'o-12': op('o-12', '12K', [
                        tol('q1', 'o-12', '08:00', '09:00'),
                    ]),
                },
            }),
        );
        expect(summarize(rows)).toEqual(['trip:q1']);
        expect(rows[0]).toMatchObject({
            operationId: 'o-12',
            operationNumber: '12K',
            carriedOver: true,
            estimated: false,
        });
    });

    it('最初の目撃がその運用の最後の列車より後でも、昼の運番変更より前は前の運用', () => {
        const c1 = tol('c1', 'op15', '11:00', '12:00');
        const c2 = tol('c2', 'op15', '12:30', '13:30');
        const c3 = tol('c3', 'op15', '14:00', '15:00');
        const rows = buildFormationDay(
            input({
                sightings: [sighting('s1', 'f1', 'op15', '20:00')],
                tripsByOperationId: {
                    op16: trips.op16,
                    op15: op('op15', '15K', [c1, c2, c3]),
                },
                links: link(a2, c2, '16K', '15K'),
            }),
        );
        expect(summarize(rows)).toEqual([
            'trip:a1',
            'trip:a2',
            'transfer:16K>15K',
            'trip:c2',
            'trip:c3',
        ]);
    });

    describe('同日引き継ぎの写し', () => {
        /** api が返す写し: id は `元の id#運番`、元の id が carriedFromSightingId に付き、operationId と sightedAsOperation だけが違う */
        const copyOf = (
            original: OperationSightingDetailsDto,
            operationId: string,
            operationNumber: string,
            from: { operationId: string; operationNumber: string },
        ): OperationSightingDetailsDto => ({
            ...original,
            operationSightingId: `${original.operationSightingId}#${operationNumber}`,
            carriedFromSightingId: original.operationSightingId,
            operationId,
            operation: { operationId, operationNumber } as OperationDetailsDto,
            sightedAsOperation: from,
        });

        it('写しは id の形でなく carriedFromSightingId で見分ける', () => {
            const original = sighting('s1', 'f1', 'op16', '09:00');
            const copy = {
                ...copyOf(original, 'op15', '15K', {
                    operationId: 'op16',
                    operationNumber: '16K',
                }),
                operationSightingId: 'copy-without-hash',
            };
            const orphanCopy = {
                ...copy,
                operationSightingId: 'orphan-copy',
                carriedFromSightingId: 's-missing',
            };
            const hashedDirect = sighting('s2#x', 'f1', 'op16', '10:00');
            expect(
                dropCarriedCopies([original, copy, orphanCopy, hashedDirect]),
            ).toEqual([original, orphanCopy, hashedDirect]);
        });

        it('前向き: 16K の目撃と 15K の写しがあっても、16K → 15K に運番変更するだけで swap は出ない', () => {
            const original = sighting('s1', 'f1', 'op16', '09:00');
            const rows = buildFormationDay(
                input({
                    sightings: [
                        original,
                        copyOf(original, 'op15', '15K', {
                            operationId: 'op16',
                            operationNumber: '16K',
                        }),
                    ],
                    tripsByOperationId: trips,
                    links: link(a2, b1, '16K', '15K'),
                }),
            );
            expect(summarize(rows)).toEqual([
                'trip:a1',
                'trip:a2',
                'transfer:16K>15K',
                'trip:b1',
                'trip:b2',
            ]);
            expect(rows.every((r) => r.kind !== 'trip' || !r.carriedOver)).toBe(
                true,
            );
        });

        it('後ろ向き: 15K の目撃と 16K の写しがあっても、朝は 16K で引き継ぎにならない', () => {
            const original = sighting('s1', 'f1', 'op15', '11:30');
            const rows = buildFormationDay(
                input({
                    sightings: [
                        original,
                        copyOf(original, 'op16', '16K', {
                            operationId: 'op15',
                            operationNumber: '15K',
                        }),
                    ],
                    tripsByOperationId: trips,
                    links: link(a2, b1, '16K', '15K'),
                }),
            );
            expect(summarize(rows)).toEqual([
                'trip:a1',
                'trip:a2',
                'transfer:16K>15K',
                'trip:b1',
                'trip:b2',
            ]);
            expect(rows.every((r) => r.kind !== 'trip' || !r.carriedOver)).toBe(
                true,
            );
            rows.forEach((r, i) => {
                if (r.kind !== 'trip') return;
                expect(['sighting', 'transfer']).toContain(
                    basisAt(rows, i, 'sighting'),
                );
            });
        });
    });

    it('missingOperationIds は運番変更した先で trips の無い運用を返す', () => {
        const base = input({
            firstOperationId: 'op16',
            tripsByOperationId: { op16: trips.op16 },
            links: link(a2, b1, '16K', '15K'),
        });
        expect(missingOperationIds(base)).toEqual(['op15']);
        expect(
            missingOperationIds({
                ...base,
                tripsByOperationId: trips,
            }),
        ).toEqual([]);
    });
});

describe('basisAt', () => {
    const trip = (carriedOver = false) =>
        ({
            kind: 'trip',
            carriedOver,
            estimated: false,
            operationId: 'o',
            operationNumber: '1',
            trip: {},
        }) as never as FormationDayRow;
    const transfer = {
        kind: 'transfer',
        from: '1',
        to: '2',
        stationId: 's',
    } as FormationDayRow;
    const swap = {
        kind: 'swap',
        sightingTime: 't',
        toOperationNumber: '2',
        fromFormationNumber: null,
    } as FormationDayRow;
    const unknown = {
        kind: 'unknown',
        lastOperationNumber: '1',
        evictedBy: { formationNumber: '9', sightingTime: 't' },
    } as FormationDayRow;

    it('決め手が無ければ firstBasis', () => {
        expect(basisAt([trip(), trip()], 1, 'circulated')).toBe('circulated');
        expect(basisAt([trip()], 0, 'sighting')).toBe('sighting');
    });
    it('直前の決め手が運番変更なら transfer', () => {
        expect(basisAt([trip(), transfer, trip()], 2, 'circulated')).toBe(
            'transfer',
        );
    });
    it('引き継ぎで決まった列車は carried-over', () => {
        expect(basisAt([trip(true), trip(true)], 1, 'carried-over')).toBe(
            'carried-over',
        );
        expect(basisAt([trip(), transfer, trip(true)], 2, 'circulated')).toBe(
            'carried-over',
        );
    });
    it('直前の決め手が swap なら sighting（運番変更より後の swap が勝つ）', () => {
        expect(basisAt([trip(), transfer, swap, trip()], 3, 'circulated')).toBe(
            'sighting',
        );
    });
    it('unknown の行以降は unknown', () => {
        expect(basisAt([trip(), unknown], 1, 'sighting')).toBe('unknown');
    });
    it('途中の unknown のあとの swap より後の列車は、unknown に引きずられない', () => {
        const rows = [trip(), unknown, swap, trip(), trip(true)];
        expect(basisAt(rows, 0, 'sighting')).toBe('sighting');
        expect(basisAt(rows, 1, 'sighting')).toBe('unknown');
        expect(basisAt(rows, 3, 'circulated')).toBe('sighting');
        expect(basisAt(rows, 4, 'circulated')).toBe('carried-over');
    });
});

describe('operationChain', () => {
    const trip = (operationNumber: string, inferred = false) =>
        ({
            kind: 'trip',
            carriedOver: false,
            estimated: false,
            inferred,
            operationId: `o-${operationNumber}`,
            operationNumber,
            trip: {},
        }) as never as FormationDayRow;
    const transfer = {
        kind: 'transfer',
        from: '16K',
        to: '15K',
        stationId: 's',
    } as FormationDayRow;

    it('その日にたどった運用を時刻順に、続く重複を除いて並べる', () => {
        expect(
            operationChain([
                trip('16K'),
                trip('16K'),
                transfer,
                trip('15K'),
                trip('15K'),
            ]),
        ).toEqual([
            { operationNumber: '16K', inferred: false },
            { operationNumber: '15K', inferred: false },
        ]);
    });

    it('その運用の列車の行がすべて inferred なら「?」を付ける（行の札と同じ）', () => {
        expect(
            operationChain([
                trip('16K', true),
                trip('16K', true),
                transfer,
                trip('15K', true),
            ]),
        ).toEqual([
            { operationNumber: '16K', inferred: true },
            { operationNumber: '15K', inferred: true },
        ]);
    });

    it('1 行でも inferred でない列車があれば「?」を付けない', () => {
        expect(
            operationChain([trip('70K', true), trip('70K'), trip('70K', true)]),
        ).toEqual([{ operationNumber: '70K', inferred: false }]);
    });
});

describe('buildFormationDay 途中入出庫', () => {
    // 69ウの形: [a 出庫, b 入庫] [c 出庫, d, e]
    const TRIPS_69 = op('op69', '69', [
        tol('a', 'op69', '07:03', '07:10', { depotOut: true }),
        tol('b', 'op69', '07:15', '10:11', { depotIn: true }),
        tol('c', 'op69', '17:43', '17:48', { depotOut: true }),
        tol('d', 'op69', '17:50', '18:16'),
        tol('e', 'op69', '18:23', '19:03'),
    ]);
    // 区切りが 3 つ: [a 出庫, b 入庫] [c 出庫, d 入庫] [e 出庫, f 入庫]
    const TRIPS_3 = op('op69', '69', [
        tol('a', 'op69', '07:03', '07:10', { depotOut: true }),
        tol('b', 'op69', '07:15', '08:11', { depotIn: true }),
        tol('c', 'op69', '10:43', '10:48', { depotOut: true }),
        tol('d', 'op69', '10:50', '11:16', { depotIn: true }),
        tol('e', 'op69', '17:43', '17:48', { depotOut: true }),
        tol('f', 'op69', '17:50', '18:16', { depotIn: true }),
    ]);

    const dayInput = (partial: Partial<FormationDayInput>) =>
        input({ formationId: 'f20101', ...partial });
    const tripIds = (rows: FormationDayRow[]): string[] =>
        rows.flatMap((r) =>
            r.kind === 'trip' ? [r.trip.tripOperationListId] : [],
        );
    const tripRow = (rows: FormationDayRow[], id: string) =>
        rows.find(
            (r) => r.kind === 'trip' && r.trip.tripOperationListId === id,
        ) as Extract<FormationDayRow, { kind: 'trip' }>;

    it('出庫のあとだけで目撃した編成は、出庫の行から始め、朝の列車を出さない（20101）', () => {
        const rows = buildFormationDay(
            dayInput({
                tripsByOperationId: { op69: TRIPS_69 },
                sightings: [sighting('s1', 'f20101', 'op69', '17:59')],
            }),
        );
        expect(tripIds(rows)).toEqual(['c', 'd', 'e']);
        expect(rows[0]).toMatchObject({ kind: 'depot', label: 'out' });
        expect(tripRow(rows, 'c').estimated).toBe(true);
    });

    it('入庫の列車の着く分ちょうどの目撃は、出庫のあとの区切りに付く（運用別時刻表と同じ）', () => {
        const rows = buildFormationDay(
            dayInput({
                tripsByOperationId: { op69: TRIPS_69 },
                sightings: [sighting('s1', 'f20101', 'op69', '10:11')],
            }),
        );
        expect(tripIds(rows)).toEqual(['c', 'd', 'e']);
    });

    it('入庫の前に目撃した編成は、出庫のあとに目撃が無ければ推定で続く', () => {
        const rows = buildFormationDay(
            dayInput({
                tripsByOperationId: { op69: TRIPS_69 },
                sightings: [sighting('s1', 'f20101', 'op69', '08:00')],
            }),
        );
        expect(tripIds(rows)).toEqual(['a', 'b', 'c', 'd', 'e']);
    });

    it('同じ編成を入庫の前と出庫のあとで目撃したら、両方を出し、差し替えの行は出さない', () => {
        const rows = buildFormationDay(
            dayInput({
                tripsByOperationId: { op69: TRIPS_69 },
                sightings: [
                    sighting('s1', 'f20101', 'op69', '08:00'),
                    sighting('s2', 'f20101', 'op69', '18:30'),
                ],
            }),
        );
        expect(tripIds(rows)).toEqual(['a', 'b', 'c', 'd', 'e']);
        expect(rows.some((r) => r.kind === 'swap')).toBe(false);
        expect(tripRow(rows, 'd').estimated).toBe(true);
    });

    it('区切りが 3 つで、最初と最後でだけ目撃したら、間の区切りは推定で続け、差し替えにしない', () => {
        const rows = buildFormationDay(
            dayInput({
                tripsByOperationId: { op69: TRIPS_3 },
                sightings: [
                    sighting('s1', 'f20101', 'op69', '07:05'),
                    sighting('s2', 'f20101', 'op69', '18:00'),
                ],
            }),
        );
        expect(tripIds(rows)).toEqual(['a', 'b', 'c', 'd', 'e', 'f']);
        expect(rows.some((r) => r.kind === 'swap')).toBe(false);
        expect(tripRow(rows, 'c').inferred).toBe(true);
        expect(tripRow(rows, 'f').inferred).toBe(false);
    });

    it('目撃が無ければ、firstOperationAtSeconds を含む区切りだけを出す', () => {
        const rows = buildFormationDay(
            dayInput({
                tripsByOperationId: { op69: TRIPS_69 },
                sightings: [],
                firstOperationId: 'op69',
                firstOperationAtSeconds: 18 * 3600,
            }),
        );
        expect(tripIds(rows)).toEqual(['c', 'd', 'e']);
    });

    it('運番変更で入った区切りは、previous をたどるが、区切りの始まりより前へは行かない', () => {
        // op58 の x（入庫でない）→ links で op69 の d へ。op69 は [a,b(入庫)][c(出庫),d,e]
        const x = tol('x', 'op58', '17:00', '17:40');
        const op58 = op('op58', '58', [x]);
        const d = TRIPS_69.trips[3];
        const rows = buildFormationDay(
            dayInput({
                tripsByOperationId: { op69: TRIPS_69, op58 },
                sightings: [sighting('s1', 'f20101', 'op69', '18:00')],
                links: link(x, d, '58', '69'),
            }),
        );
        expect(tripIds(rows)).toEqual(['x', 'd', 'e']);
    });
    it('入庫のあと、運番変更で入った別の運用の目撃は、差し替えにせず出庫から続ける', () => {
        // A = [a1 出庫, a2 入庫] [a3 出庫, a4]。a4 の next が運用 C の c5。目撃は a1 と c5
        const a1 = tol('a1', 'opA', '07:03', '07:10', { depotOut: true });
        const a2 = tol('a2', 'opA', '07:15', '10:11', { depotIn: true });
        const a3 = tol('a3', 'opA', '17:43', '17:48', { depotOut: true });
        const a4 = tol('a4', 'opA', '17:50', '18:16');
        const c5 = tol('c5', 'opC', '18:20', '19:00');
        const rows = buildFormationDay(
            dayInput({
                tripsByOperationId: {
                    opA: op('opA', 'A', [a1, a2, a3, a4]),
                    opC: op('opC', 'C', [c5]),
                },
                links: link(a4, c5, 'A', 'C'),
                sightings: [
                    sighting('s1', 'f20101', 'opA', '07:05'),
                    sighting('s2', 'f20101', 'opC', '18:30'),
                ],
            }),
        );
        expect(tripIds(rows)).toEqual(['a1', 'a2', 'a3', 'a4', 'c5']);
        expect(rows.some((r) => r.kind === 'swap')).toBe(false);
        expect(rows.some((r) => r.kind === 'transfer')).toBe(true);
        expect(tripRow(rows, 'a3').inferred).toBe(true);
        expect(tripRow(rows, 'c5').inferred).toBe(false);
    });

    it('入庫のあと、つながりのない別の運用で目撃したら、差し替えの行を出す', () => {
        const x1 = tol('x1', 'opX', '18:20', '19:00');
        const rows = buildFormationDay(
            dayInput({
                tripsByOperationId: {
                    op69: TRIPS_69,
                    opX: op('opX', 'X', [x1]),
                },
                sightings: [
                    sighting('s1', 'f20101', 'op69', '08:00'),
                    sighting('s2', 'f20101', 'opX', '18:30'),
                ],
            }),
        );
        expect(tripIds(rows)).toEqual(['a', 'b', 'x1']);
        expect(rows.some((r) => r.kind === 'swap')).toBe(true);
    });

    it('区切りの始まりより前の previous はたどらない', () => {
        // 区切り 1 の a に、別の運用 op58 の p1 からの運番変更がある。目撃は区切り 2 の d
        const p1 = tol('p1', 'op58', '06:00', '06:50');
        const a = TRIPS_69.trips[0];
        const rows = buildFormationDay(
            dayInput({
                tripsByOperationId: {
                    op69: TRIPS_69,
                    op58: op('op58', '58', [p1]),
                },
                links: link(p1, a, '58', '69'),
                sightings: [sighting('s1', 'f20101', 'op69', '18:00')],
            }),
        );
        expect(tripIds(rows)).toEqual(['c', 'd', 'e']);
        expect(rows.some((r) => r.kind === 'transfer')).toBe(false);
    });

    it('出庫のあとの区切りで、区切りの途中から previous で入った目撃は、手前をすべて推定にする', () => {
        const x = tol('x', 'op58', '17:00', '17:40');
        const d = TRIPS_69.trips[3];
        const rows = buildFormationDay(
            dayInput({
                tripsByOperationId: {
                    op69: TRIPS_69,
                    op58: op('op58', '58', [x]),
                },
                links: link(x, d, '58', '69'),
                sightings: [sighting('s1', 'f20101', 'op69', '18:20')],
            }),
        );
        expect(tripIds(rows)).toEqual(['x', 'd', 'e']);
        expect(tripRow(rows, 'x').estimated).toBe(true);
        expect(tripRow(rows, 'd').estimated).toBe(true);
        expect(tripRow(rows, 'e').estimated).toBe(false);
    });

    describe('出庫のあとに目撃が無い', () => {
        const est = (rows: FormationDayRow[]): string[] =>
            rows.flatMap((r) =>
                r.kind === 'trip' && r.inferred
                    ? [r.trip.tripOperationListId]
                    : [],
            );

        it('次の区切りに目撃が無ければ、出庫の列車から先を推定で続ける', () => {
            const rows = buildFormationDay(
                dayInput({
                    tripsByOperationId: { op69: TRIPS_69 },
                    sightings: [sighting('s1', 'f20101', 'op69', '08:00')],
                }),
            );
            expect(summarizeInferred(rows)).toEqual([
                'depot:out',
                'trip:a?',
                'trip:b',
                'depot:in',
                'depot:out',
                'trip:c?',
                'trip:d?',
                'trip:e?',
            ]);
        });

        it('次の区切りに別の編成の目撃があれば、入庫で止める', () => {
            const rows = buildFormationDay(
                dayInput({
                    tripsByOperationId: { op69: TRIPS_69 },
                    sightings: [
                        sighting('s1', 'f20101', 'op69', '08:00'),
                        sighting('s2', 'f99', 'op69', '18:00'),
                    ],
                }),
            );
            expect(tripIds(rows)).toEqual(['a', 'b']);
            expect(rows.at(-1)).toMatchObject({ kind: 'depot', label: 'in' });
        });

        it('区切りが 3 つ続き、間に目撃が無ければ最後の区切りまで続ける', () => {
            const rows = buildFormationDay(
                dayInput({
                    tripsByOperationId: { op69: TRIPS_3 },
                    sightings: [sighting('s1', 'f20101', 'op69', '07:05')],
                }),
            );
            expect(tripIds(rows)).toEqual(['a', 'b', 'c', 'd', 'e', 'f']);
            expect(est(rows)).toEqual(['c', 'd', 'e', 'f']);
            expect(rows.some((r) => r.kind === 'swap')).toBe(false);
        });

        it('2 つ目の区切りに別の編成の目撃があれば、そこで止める', () => {
            const rows = buildFormationDay(
                dayInput({
                    tripsByOperationId: { op69: TRIPS_3 },
                    sightings: [
                        sighting('s1', 'f20101', 'op69', '07:05'),
                        sighting('s2', 'f99', 'op69', '18:00'),
                    ],
                }),
            );
            expect(tripIds(rows)).toEqual(['a', 'b', 'c', 'd']);
            expect(est(rows)).toEqual(['c', 'd']);
        });

        it('入庫のあとにこの編成が別の運用で目撃されていれば続けない', () => {
            const x1 = tol('x1', 'opX', '11:30', '12:30');
            const rows = buildFormationDay(
                dayInput({
                    tripsByOperationId: {
                        op69: TRIPS_69,
                        opX: op('opX', 'X', [x1]),
                    },
                    sightings: [
                        sighting('s1', 'f20101', 'op69', '08:00'),
                        sighting('s2', 'f20101', 'opX', '12:00'),
                    ],
                }),
            );
            expect(tripIds(rows)).toEqual(['a', 'b', 'x1']);
        });

        it('目撃が無く firstOperationId で組み立てるときも続ける', () => {
            const rows = buildFormationDay(
                dayInput({
                    tripsByOperationId: { op69: TRIPS_69 },
                    firstOperationId: 'op69',
                    firstOperationAtSeconds: 7 * 3600 + 30 * 60,
                }),
            );
            expect(tripIds(rows)).toEqual(['a', 'b', 'c', 'd', 'e']);
            expect(est(rows)).toEqual(['a', 'b', 'c', 'd', 'e']);
        });

        it('次の区切りに前の日からの写し（carriedFromSightingId 付き）しか無ければ続ける', () => {
            const rows = buildFormationDay(
                dayInput({
                    tripsByOperationId: { op69: TRIPS_69 },
                    sightings: [
                        sighting('s1', 'f20101', 'op69', '08:00'),
                        sighting('s2', 'f20101', 'op69', '08:00', {
                            sightingTime: '2026-11-10T22:00:00+09:00',
                            carriedFromSightingId: 'orig',
                            sightedAsOperation: { operationNumber: '69' },
                        } as Partial<OperationSightingDetailsDto>),
                    ],
                }),
            );
            expect(tripIds(rows)).toEqual(['a', 'b', 'c', 'd', 'e']);
            expect(est(rows)).toEqual(['a', 'c', 'd', 'e']);
        });

        it('続ける区切りの最後の列車の着いた分ちょうどにこの編成が別の運用で目撃されていれば、続けない', () => {
            const x1 = tol('x1', 'opX', '18:30', '19:30');
            const rows = buildFormationDay(
                dayInput({
                    tripsByOperationId: {
                        op69: TRIPS_69,
                        opX: op('opX', 'X', [x1]),
                    },
                    sightings: [
                        sighting('s1', 'f20101', 'op69', '08:00'),
                        sighting('s2', 'f20101', 'opX', '19:03'),
                    ],
                }),
            );
            expect(tripIds(rows)).toEqual(['a', 'b', 'x1']);
        });

        it('次の区切りに別の編成の写し（元の目撃が一覧に無い）しか無ければ、最後まで推定で続け、不明にしない', () => {
            const rows = buildFormationDay(
                dayInput({
                    tripsByOperationId: { op69: TRIPS_69 },
                    sightings: [
                        sighting('s1', 'f20101', 'op69', '08:00'),
                        sighting('s2', 'f99', 'op69', '18:00', {
                            carriedFromSightingId: 'orig',
                            sightedAsOperation: { operationNumber: '69' },
                        } as Partial<OperationSightingDetailsDto>),
                    ],
                }),
            );
            expect(tripIds(rows)).toEqual(['a', 'b', 'c', 'd', 'e']);
            expect(est(rows)).toEqual(['a', 'c', 'd', 'e']);
            expect(rows.some((r) => r.kind === 'unknown')).toBe(false);
        });

        it('車庫にいる時間の別の編成の目撃は次の区切りの目撃なので、続けない', () => {
            const rows = buildFormationDay(
                dayInput({
                    tripsByOperationId: { op69: TRIPS_69 },
                    sightings: [
                        sighting('s1', 'f20101', 'op69', '08:00'),
                        sighting('s2', 'f99', 'op69', '12:00'),
                    ],
                }),
            );
            expect(tripIds(rows)).toEqual(['a', 'b']);
        });

        it('続けた区切りのあとで別の運用で目撃されたら、目撃のほうを採って差し替える', () => {
            const x1 = tol('x1', 'opX', '18:20', '19:00');
            const rows = buildFormationDay(
                dayInput({
                    tripsByOperationId: {
                        op69: TRIPS_3,
                        opX: op('opX', 'X', [x1]),
                    },
                    sightings: [
                        sighting('s1', 'f20101', 'op69', '07:05'),
                        sighting('s2', 'f20101', 'opX', '18:30'),
                    ],
                }),
            );
            expect(tripIds(rows)).toEqual(['a', 'b', 'c', 'd', 'e', 'f', 'x1']);
            expect(rows.filter((r) => r.kind === 'swap')).toHaveLength(1);
            expect(tripRow(rows, 'x1').estimated).toBe(false);
        });

        it('入庫のあと、続ける範囲の中で別の運用で目撃されたら続けない', () => {
            const x1 = tol('x1', 'opX', '18:20', '19:00');
            const rows = buildFormationDay(
                dayInput({
                    tripsByOperationId: {
                        op69: TRIPS_69,
                        opX: op('opX', 'X', [x1]),
                    },
                    sightings: [
                        sighting('s1', 'f20101', 'op69', '08:00'),
                        sighting('s2', 'f20101', 'opX', '18:30'),
                    ],
                }),
            );
            expect(tripIds(rows)).toEqual(['a', 'b', 'x1']);
        });
    });

    describe('X から差し替え', () => {
        // 51K の形: a が出庫、区切りは 1 つ
        const TRIPS_51K = op('op51K', '51K', [
            tol('a', 'op51K', '06:02', '06:43', { depotOut: true }),
            tol('b', 'op51K', '06:45', '07:15'),
            tol('c', 'op51K', '07:16', '07:43'),
            tol('d', 'op51K', '07:46', '08:11'),
            tol('e', 'op51K', '08:33', '08:58'),
        ]);
        const numbers = { f4114: '4114', f4112: '4112' };

        it('同じ区切りで先に別の編成が目撃されていれば、さかのぼらず「X から差し替え」の行から始める（4112）', () => {
            const rows = buildFormationDay(
                dayInput({
                    tripsByOperationId: { op51K: TRIPS_51K },
                    sightings: [
                        sighting('s1', 'f4114', 'op51K', '07:15'),
                        sighting('s2', 'f4112', 'op51K', '07:45'),
                    ],
                    formationId: 'f4112',
                    formationNumberById: numbers,
                }),
            );
            expect(rows[0]).toEqual({
                kind: 'swap',
                sightingTime: jst('07:45'),
                toOperationNumber: null,
                fromFormationNumber: '4114',
            });
            expect(tripIds(rows)).toEqual(['d', 'e']);
        });

        it('前日からの引き継ぎの目撃だけが先にあっても、差し替えの行は出さない', () => {
            const carried = {
                ...sighting('s1', 'f4114', 'op51K', '07:15'),
                sightedAsOperation: {
                    operationId: 'op51K',
                    operationNumber: '51K',
                },
            };
            const rows = buildFormationDay(
                dayInput({
                    tripsByOperationId: { op51K: TRIPS_51K },
                    sightings: [
                        carried,
                        sighting('s2', 'f4112', 'op51K', '07:45'),
                    ],
                    formationId: 'f4112',
                    formationNumberById: numbers,
                }),
            );
            expect(rows.some((r) => r.kind === 'swap')).toBe(false);
        });

        it('先に目撃した側（4114）は今までどおり、追い出された所で不明になる', () => {
            const rows = buildFormationDay(
                dayInput({
                    tripsByOperationId: { op51K: TRIPS_51K },
                    sightings: [
                        sighting('s1', 'f4114', 'op51K', '07:15'),
                        sighting('s2', 'f4112', 'op51K', '07:45'),
                    ],
                    formationId: 'f4114',
                    formationNumberById: numbers,
                }),
            );
            expect(tripIds(rows)).toEqual(['a', 'b', 'c']);
            expect(rows.at(-1)).toMatchObject({ kind: 'unknown' });
            expect(rows.some((r) => r.kind === 'swap')).toBe(false);
        });

        it('前の別の編成が複数なら、一番新しい目撃の編成番号を添える', () => {
            const rows = buildFormationDay(
                dayInput({
                    tripsByOperationId: { op51K: TRIPS_51K },
                    sightings: [
                        sighting('s0', 'f3000', 'op51K', '06:30'),
                        sighting('s1', 'f4114', 'op51K', '07:15'),
                        sighting('s2', 'f4112', 'op51K', '07:45'),
                    ],
                    formationId: 'f4112',
                    formationNumberById: { ...numbers, f3000: '3000' },
                }),
            );
            expect(rows[0]).toMatchObject({ fromFormationNumber: '4114' });
        });

        it('別の運用へ移った先で先に別の編成が目撃されていれば、差し替えの行に前の編成を添える', () => {
            const n1 = tol('n1', 'op11K', '07:30', '08:30');
            const m1 = tol('m1', 'op12K', '11:00', '11:50');
            const m2 = tol('m2', 'op12K', '12:10', '12:50');
            const m3 = tol('m3', 'op12K', '13:10', '13:50');
            const rows = buildFormationDay(
                dayInput({
                    formationId: 'f10701',
                    tripsByOperationId: {
                        op11K: op('op11K', '11K', [n1]),
                        op12K: op('op12K', '12K', [m1, m2, m3]),
                    },
                    sightings: [
                        sighting('s1', 'f10701', 'op11K', '08:00'),
                        sighting('s2', 'f10702', 'op12K', '12:20'),
                        sighting('s3', 'f10701', 'op12K', '13:20'),
                    ],
                    formationNumberById: { f10702: '10702' },
                }),
            );
            expect(rows.find((r) => r.kind === 'swap')).toEqual({
                kind: 'swap',
                sightingTime: jst('13:20'),
                toOperationNumber: '12K',
                fromFormationNumber: '10702',
            });
        });

        it('運番変更で入る前の区間に別の編成の目撃があっても、差し替えにしない（12K）', () => {
            const m1 = tol('m1', 'op12K', '07:00', '07:50');
            const m2 = tol('m2', 'op12K', '08:00', '08:50');
            const m3 = tol('m3', 'op12K', '13:00', '13:50');
            const k1 = tol('k1', 'op16K', '12:00', '12:50');
            const rows = buildFormationDay(
                dayInput({
                    formationId: 'f10701',
                    tripsByOperationId: {
                        op12K: op('op12K', '12K', [m1, m2, m3]),
                        op16K: op('op16K', '16K', [k1]),
                    },
                    links: link(k1, m3, '16K', '12K'),
                    sightings: [
                        sighting('s0', 'f9999', 'op12K', '07:30'),
                        sighting('s1', 'f10701', 'op12K', '13:20'),
                    ],
                    formationNumberById: { f9999: '9999' },
                }),
            );
            expect(tripIds(rows)).toEqual(['k1', 'm3']);
            expect(rows.some((r) => r.kind === 'swap')).toBe(false);
        });

        it('運番変更で入る前の区間の別の編成を、運用を移る差し替えの行に添えない', () => {
            const n1 = tol('n1', 'op11K', '07:30', '08:30');
            const m1 = tol('m1', 'op12K', '07:00', '07:50');
            const m3 = tol('m3', 'op12K', '13:00', '13:50');
            const k1 = tol('k1', 'op16K', '12:00', '12:50');
            const rows = buildFormationDay(
                dayInput({
                    formationId: 'f10701',
                    tripsByOperationId: {
                        op11K: op('op11K', '11K', [n1]),
                        op12K: op('op12K', '12K', [m1, m3]),
                        op16K: op('op16K', '16K', [k1]),
                    },
                    links: link(k1, m3, '16K', '12K'),
                    sightings: [
                        sighting('s1', 'f10701', 'op11K', '08:00'),
                        sighting('s0', 'f9999', 'op12K', '07:30'),
                        sighting('s2', 'f10701', 'op12K', '13:20'),
                    ],
                    formationNumberById: { f9999: '9999' },
                }),
            );
            expect(rows.find((r) => r.kind === 'swap')).toMatchObject({
                toOperationNumber: '12K',
                fromFormationNumber: null,
            });
        });

        it('同じ時刻に別の編成が目撃されていても、差し替えにしない', () => {
            const rows = buildFormationDay(
                dayInput({
                    tripsByOperationId: { op51K: TRIPS_51K },
                    sightings: [
                        sighting('s1', 'f4114', 'op51K', '07:45'),
                        sighting('s2', 'f4112', 'op51K', '07:45'),
                    ],
                    formationId: 'f4112',
                    formationNumberById: numbers,
                }),
            );
            expect(rows.some((r) => r.kind === 'swap')).toBe(false);
        });

        it('追い出されたあとに同じ運用で目撃し直したら、運用は変えず「X から差し替え」にする', () => {
            const rows = buildFormationDay(
                dayInput({
                    tripsByOperationId: { op51K: TRIPS_51K },
                    sightings: [
                        sighting('s1', 'f4112', 'op51K', '06:50'),
                        sighting('s2', 'f4114', 'op51K', '07:20'),
                        sighting('s3', 'f4112', 'op51K', '08:30'),
                    ],
                    formationId: 'f4112',
                    formationNumberById: numbers,
                }),
            );
            expect(rows.find((r) => r.kind === 'swap')).toEqual({
                kind: 'swap',
                sightingTime: jst('08:30'),
                toOperationNumber: null,
                fromFormationNumber: '4114',
            });
        });

        it('別の運用へ移った先に前の編成がなければ fromFormationNumber は null', () => {
            const n1 = tol('n1', 'op11K', '07:30', '08:30');
            const m3 = tol('m3', 'op12K', '13:10', '13:50');
            const rows = buildFormationDay(
                dayInput({
                    formationId: 'f10701',
                    tripsByOperationId: {
                        op11K: op('op11K', '11K', [n1]),
                        op12K: op('op12K', '12K', [m3]),
                    },
                    sightings: [
                        sighting('s1', 'f10701', 'op11K', '08:00'),
                        sighting('s3', 'f10701', 'op12K', '13:20'),
                    ],
                }),
            );
            expect(rows.find((r) => r.kind === 'swap')).toMatchObject({
                toOperationNumber: '12K',
                fromFormationNumber: null,
            });
        });

        it('出庫のあとの区切りに戻る所でも、先に別の編成が目撃されていれば出庫へさかのぼらず差し替えの行を置く', () => {
            const rows = buildFormationDay(
                dayInput({
                    tripsByOperationId: { op69: TRIPS_69 },
                    sightings: [
                        sighting('s1', 'f20101', 'op69', '08:00'),
                        sighting('s0', 'f20102', 'op69', '17:46'),
                        sighting('s2', 'f20101', 'op69', '18:10'),
                    ],
                    formationNumberById: { f20102: '20102' },
                }),
            );
            expect(tripIds(rows)).toEqual(['a', 'b', 'd', 'e']);
            const swapAt = rows.findIndex((r) => r.kind === 'swap');
            expect(rows[swapAt]).toEqual({
                kind: 'swap',
                sightingTime: jst('18:10'),
                toOperationNumber: null,
                fromFormationNumber: '20102',
            });
            expect(rows[swapAt - 1]).toMatchObject({
                kind: 'depot',
                label: 'in',
            });
            expect(rows[swapAt + 1]).toMatchObject({ kind: 'trip' });
        });

        it('運番変更で同じ運用に入った区切りへ続けても、列車の行は時刻順に並ぶ', () => {
            // Y: y0 06:00 → y1 17:00 、y1 から B の b5 へ運番変更。B は [b1 出庫, b2 入庫] [b4 出庫, b5]
            const y0 = tol('y0', 'opY', '06:00', '06:50');
            const y1 = tol('y1', 'opY', '17:00', '17:40');
            const b1 = tol('b1', 'opB', '07:03', '07:10', { depotOut: true });
            const b2 = tol('b2', 'opB', '07:15', '10:11', { depotIn: true });
            const b4 = tol('b4', 'opB', '17:43', '17:48', { depotOut: true });
            const b5 = tol('b5', 'opB', '17:50', '18:16');
            const b6 = tol('b6', 'opB', '18:23', '19:03');
            // 最初の目撃は B（朝）。そのあと B の夜の区切りで目撃
            const rows = buildFormationDay(
                dayInput({
                    tripsByOperationId: {
                        opY: op('opY', 'Y', [y0, y1]),
                        opB: op('opB', 'B', [b1, b2, b4, b5, b6]),
                    },
                    links: link(y1, b5, 'Y', 'B'),
                    sightings: [
                        sighting('s1', 'f20101', 'opB', '08:00'),
                        sighting('s2', 'f20101', 'opB', '18:30'),
                    ],
                }),
            );
            const starts = rows.flatMap((r) =>
                r.kind === 'trip' ? [r.trip.tripOperationListId] : [],
            );
            expect(starts).toEqual(['b1', 'b2', 'y1', 'b5', 'b6']);
            expect(rows.some((r) => r.kind === 'swap')).toBe(false);
        });
    });

    describe('firstOperationAtSeconds', () => {
        const at = (hm: string): number => {
            const [h, m] = hm.split(':').map(Number);
            return h * 3600 + m * 60;
        };
        const idsAt = (hm: string): string[] =>
            tripIds(
                buildFormationDay(
                    dayInput({
                        tripsByOperationId: { op69: TRIPS_3 },
                        firstOperationId: 'op69',
                        firstOperationAtSeconds: at(hm),
                    }),
                ),
            );

        it('入出庫の間（車庫にいる時間）なら、入庫の前の区切りから出す', () => {
            expect(idsAt('12:00')).toEqual(['c', 'd', 'e', 'f']);
            expect(idsAt('09:00')).toEqual(['a', 'b', 'c', 'd', 'e', 'f']);
        });

        it('出庫の列車の発車の時刻ちょうどなら、出庫のあとの区切りから出す', () => {
            expect(idsAt('10:43')).toEqual(['c', 'd', 'e', 'f']);
            expect(idsAt('10:42')).toEqual(['a', 'b', 'c', 'd', 'e', 'f']);
        });

        it('最初の列車より前なら、最初の区切りから出す', () => {
            expect(idsAt('06:00')).toEqual(['a', 'b', 'c', 'd', 'e', 'f']);
        });

        it('最後の列車より後なら、最後の区切りだけを出す', () => {
            expect(idsAt('20:00')).toEqual(['e', 'f']);
        });

        it('朝（07:12）なら最初の区切りから出す', () => {
            expect(idsAt('07:12')).toEqual(['a', 'b', 'c', 'd', 'e', 'f']);
        });
    });
});

describe('buildFormationDay 「?」の印（inferred）', () => {
    const inferredOf = (rows: FormationDayRow[]): string[] =>
        rows.flatMap((r) =>
            r.kind === 'trip'
                ? [`${r.trip.tripOperationListId}${r.inferred ? '?' : ''}`]
                : [],
        );
    const a1 = tol('a1', 'op16', '08:00', '09:00');
    const a2 = tol('a2', 'op16', '09:30', '10:30');
    const b1 = tol('b1', 'op15', '11:00', '12:00');
    const b2 = tol('b2', 'op15', '12:30', '13:30');
    const trips = {
        op16: op('op16', '16K', [a1, a2]),
        op15: op('op15', '15K', [b1, b2]),
    };

    it('目撃より前の列車は「?」、目撃の列車から先は「?」なし', () => {
        const x1 = tol('x1', 'op70', '06:00', '07:00');
        const x2 = tol('x2', 'op70', '07:10', '08:00');
        const x3 = tol('x3', 'op70', '08:00', '09:00');
        const x4 = tol('x4', 'op70', '09:10', '10:00');
        const rows = buildFormationDay(
            input({
                sightings: [sighting('s1', 'f1', 'op70', '08:01')],
                tripsByOperationId: {
                    op70: op('op70', '70', [x1, x2, x3, x4]),
                },
            }),
        );
        expect(inferredOf(rows)).toEqual(['x1?', 'x2?', 'x3', 'x4']);
    });

    it('運番変更の先は「?」', () => {
        const rows = buildFormationDay(
            input({
                sightings: [sighting('s1', 'f1', 'op16', '08:30')],
                tripsByOperationId: trips,
                links: link(a2, b1, '16K', '15K'),
            }),
        );
        expect(inferredOf(rows)).toEqual(['a1', 'a2', 'b1?', 'b2?']);
    });

    it('運番変更の先で目撃し直せば、その列車から「?」が消える', () => {
        const rows = buildFormationDay(
            input({
                sightings: [
                    sighting('s1', 'f1', 'op16', '08:30'),
                    sighting('s2', 'f1', 'op15', '12:40'),
                ],
                tripsByOperationId: trips,
                links: link(a2, b1, '16K', '15K'),
            }),
        );
        expect(inferredOf(rows)).toEqual(['a1', 'a2', 'b1?', 'b2']);
    });

    it('目撃が無い日は、すべて「?」で estimated は付けない', () => {
        const rows = buildFormationDay(
            input({
                firstOperationId: 'op16',
                tripsByOperationId: trips,
                links: link(a2, b1, '16K', '15K'),
            }),
        );
        expect(inferredOf(rows)).toEqual(['a1?', 'a2?', 'b1?', 'b2?']);
        expect(
            rows.every((r) => r.kind !== 'trip' || r.estimated === false),
        ).toBe(true);
    });

    it('引き継ぎだけなら全部「?」、同じ運用の後の列車に直接の目撃が付けば、その列車から「?」なし', () => {
        const carried = {
            sightedAsOperation: { operationId: 'op16', operationNumber: '16K' },
        } as Partial<OperationSightingDetailsDto>;
        const only = buildFormationDay(
            input({
                sightings: [sighting('s1', 'f1', 'op16', '08:30', carried)],
                tripsByOperationId: trips,
            }),
        );
        expect(inferredOf(only)).toEqual(['a1?', 'a2?']);
        const direct = buildFormationDay(
            input({
                sightings: [
                    sighting('s1', 'f1', 'op16', '08:30', carried),
                    sighting('s2', 'f1', 'op16', '10:00'),
                ],
                tripsByOperationId: trips,
            }),
        );
        expect(inferredOf(direct)).toEqual(['a1?', 'a2']);
    });

    it('差し替えの直後の列車は目撃の列車なので「?」なし', () => {
        const c1 = tol('c1', 'op59', '14:00', '15:00');
        const c2 = tol('c2', 'op59', '15:30', '16:30');
        const op55 = op('op55', '55', [
            tol('d1', 'op55', '08:00', '09:00'),
            tol('d2', 'op55', '15:10', '16:10'),
            tol('d3', 'op55', '16:40', '17:40'),
        ]);
        const rows = buildFormationDay(
            input({
                sightings: [
                    sighting('s1', 'f1', 'op55', '08:30'),
                    sighting('s2', 'f1', 'op59', '15:40'),
                ],
                tripsByOperationId: {
                    op55,
                    op59: op('op59', '59', [
                        c1,
                        c2,
                        tol('c3', 'op59', '17:00', '18:00'),
                    ]),
                },
            }),
        );
        expect(summarize(rows)).toEqual([
            'trip:d1',
            'swap:59',
            'trip:c2',
            'trip:c3',
        ]);
        expect(inferredOf(rows)).toEqual(['d1', 'c2', 'c3']);
    });

    it('出庫のあとへ推定で続けた列車は inferred で、estimated にはしない', () => {
        const a = tol('a', 'op69', '07:03', '07:10', { depotOut: true });
        const b = tol('b', 'op69', '07:15', '10:11', { depotIn: true });
        const c = tol('c', 'op69', '17:43', '17:48', { depotOut: true });
        const d = tol('d', 'op69', '17:50', '18:16');
        const rows = buildFormationDay(
            input({
                sightings: [sighting('s1', 'f1', 'op69', '08:00')],
                tripsByOperationId: { op69: op('op69', '69', [a, b, c, d]) },
            }),
        );
        expect(inferredOf(rows)).toEqual(['a?', 'b', 'c?', 'd?']);
        expect(
            rows.every((r) => r.kind !== 'trip' || r.estimated === false),
        ).toBe(true);
    });
});

describe('buildFormationDay 出庫のあとへ続ける判定（車両の行程で数える）', () => {
    const p1 = tol('p1', 'op48', '17:10', '17:36');
    const p2 = tol('p2', 'op48', '17:38', '18:40', { depotIn: true });
    const p3 = tol('p3', 'op48', '19:46', '20:49', { depotOut: true });
    const p4 = tol('p4', 'op48', '20:50', '21:56');
    const q1 = tol('q1', 'op47', '22:00', '22:40');
    const q2 = tol('q2', 'op47', '22:50', '23:30');
    const trips = {
        op48: op('op48', '48K', [p1, p2, p3, p4]),
        op47: op('op47', '47K', [q1, q2]),
    };
    const links = link(p4, q1, '48K', '47K');
    /** 「?」は inferred だけで付ける（estimated は見ない） */
    const tag = (rows: FormationDayRow[]): string[] =>
        rows.map((r, i) =>
            r.kind === 'trip'
                ? `trip:${r.trip.tripOperationListId}${r.inferred ? '?' : ''}`
                : summarize(rows)[i],
        );

    it('出庫の列車から運番変更の先に別の編成の直接の目撃があれば、続けない', () => {
        const rows = buildFormationDay(
            input({
                sightings: [
                    sighting('s1', 'f1', 'op48', '17:20'),
                    sighting('s2', 'f2', 'op47', '23:00'),
                ],
                tripsByOperationId: trips,
                links,
            }),
        );
        expect(tag(rows)).toEqual(['trip:p1', 'trip:p2', 'depot:in']);
    });

    it('目撃が運用の列車の並びの外にあれば、行程の中に目撃が無いので続ける', () => {
        const rows = buildFormationDay(
            input({
                sightings: [
                    sighting('s1', 'f1', 'op48', '17:20'),
                    sighting('s2', 'f2', 'op48', '23:00'),
                ],
                tripsByOperationId: trips,
                links,
            }),
        );
        expect(tag(rows)).toEqual([
            'trip:p1',
            'trip:p2',
            'depot:in',
            'depot:out',
            'trip:p3?',
            'trip:p4?',
            'transfer:48K>47K',
            'trip:q1?',
            'trip:q2?',
        ]);
    });

    it('この編成が行程の先の別の運用で目撃されていれば、入庫で止めて目撃から続ける', () => {
        const rows = buildFormationDay(
            input({
                sightings: [
                    sighting('s1', 'f1', 'op48', '17:20'),
                    sighting('s2', 'f1', 'op47', '23:00'),
                ],
                tripsByOperationId: trips,
                links,
            }),
        );
        expect(tag(rows)).toEqual([
            'trip:p1',
            'trip:p2',
            'depot:in',
            'depot:out',
            'trip:p3?',
            'trip:p4?',
            'transfer:48K>47K',
            'trip:q1?',
            'trip:q2',
        ]);
    });
});

describe('buildFormationDay 引き継ぎで入った区間で別の編成が先に目撃された', () => {
    const carried = {
        sightedAsOperation: { operationNumber: '70K' },
    } as Partial<OperationSightingDetailsDto>;
    const x1 = tol('x1', 'op70', '06:00', '07:00');
    const x2 = tol('x2', 'op70', '07:10', '08:00');
    const x3 = tol('x3', 'op70', '08:00', '09:00');
    const x4 = tol('x4', 'op70', '09:10', '10:00');
    const op70 = op('op70', '70K', [x1, x2, x3, x4]);

    it('自分の直接の目撃が無ければ、区間ごと不明にする', () => {
        const rows = buildFormationDay(
            input({
                sightings: [
                    sighting('s1', 'f1', 'op70', '04:30', carried),
                    sighting('s2', 'f2', 'op70', '08:01'),
                ],
                tripsByOperationId: { op70 },
            }),
        );
        expect(summarize(rows)).toEqual(['unknown:70K']);
        expect(operationChain(rows)).toEqual([]);
    });

    it('自分の直接の目撃が先にあれば、今までどおり目撃の手前まで出して不明にする', () => {
        const rows = buildFormationDay(
            input({
                sightings: [
                    sighting('s1', 'f1', 'op70', '04:30', carried),
                    sighting('s3', 'f1', 'op70', '06:30'),
                    sighting('s2', 'f2', 'op70', '08:01'),
                ],
                tripsByOperationId: { op70 },
            }),
        );
        expect(summarize(rows)).toEqual(['trip:x1', 'trip:x2', 'unknown:70K']);
    });

    it('区間の手前に別の区間があれば、手前は残して運番変更で入った区間から先を不明にする', () => {
        const a1 = tol('a1', 'op16', '05:00', '05:50');
        const rows = buildFormationDay(
            input({
                sightings: [
                    sighting('s1', 'f1', 'op16', '04:30', carried),
                    sighting('s2', 'f2', 'op70', '08:01'),
                ],
                tripsByOperationId: {
                    op16: op('op16', '16K', [a1]),
                    op70,
                },
                links: link(a1, x1, '16K', '70K'),
            }),
        );
        expect(summarizeInferred(rows)).toEqual([
            'trip:a1?',
            'transfer:16K>70K',
            'unknown:70K',
        ]);
    });
});

describe('buildFormationDay 最終レビューの指摘', () => {
    const inferredOf = (rows: FormationDayRow[]): string[] =>
        rows.flatMap((r) =>
            r.kind === 'trip'
                ? [`${r.trip.tripOperationListId}${r.inferred ? '?' : ''}`]
                : [],
        );
    const x1 = tol('x1', 'op70', '06:00', '07:00');
    const x2 = tol('x2', 'op70', '07:10', '08:00');
    const x3 = tol('x3', 'op70', '08:00', '09:00');
    const x4 = tol('x4', 'op70', '09:10', '10:00');
    const op70 = op('op70', '70K', [x1, x2, x3, x4]);

    describe('追い出した目撃と自分の直接の目撃が同じ列車にある', () => {
        it('最後の目撃のあとの追い出し: 手前の列車は区間ごと消さない', () => {
            const rows = buildFormationDay(
                input({
                    sightings: [
                        sighting('s1', 'f1', 'op70', '08:10'),
                        sighting('s2', 'f2', 'op70', '08:20'),
                    ],
                    tripsByOperationId: { op70 },
                }),
            );
            expect(summarizeInferred(rows)).toEqual([
                'trip:x1?',
                'trip:x2?',
                'unknown:70K',
            ]);
        });

        it('目撃と目撃の間の追い出し: 手前の列車を区間ごと消さない', () => {
            const rows = buildFormationDay(
                input({
                    sightings: [
                        sighting('s1', 'f1', 'op70', '08:10'),
                        sighting('s2', 'f2', 'op70', '08:20'),
                        sighting('s3', 'f1', 'op70', '09:30'),
                    ],
                    tripsByOperationId: { op70 },
                }),
            );
            expect(summarizeInferred(rows)).toEqual([
                'trip:x1?',
                'trip:x2?',
                'trip:x3',
                'unknown:70K',
                'swap:null',
                'trip:x4',
            ]);
        });
    });

    it('途中入庫で止まったあと別の運用の行程を前に足すと、その列車に「?」が付く', () => {
        const a1 = tol('a1', 'opA', '06:00', '06:30', { depotOut: true });
        const a2 = tol('a2', 'opA', '06:40', '07:30', { depotIn: true });
        const a3 = tol('a3', 'opA', '16:00', '16:30', { depotOut: true });
        const a3x = tol('a3x', 'opA', '16:40', '17:20');
        const a4 = tol('a4', 'opA', '18:00', '19:00');
        const b1 = tol('b1', 'opB', '17:00', '17:30', { depotOut: true });
        const b2 = tol('b2', 'opB', '17:35', '17:50');
        const c1 = tol('c1', 'opC', '17:30', '19:30');
        const rows = buildFormationDay(
            input({
                sightings: [
                    sighting('s1', 'f1', 'opA', '06:20'),
                    sighting('s2', 'f1', 'opA', '18:30'),
                ],
                tripsByOperationId: {
                    opA: op('opA', 'A', [a1, a2, a3, a3x, a4]),
                    opB: op('opB', 'B', [b1, b2]),
                    opC: op('opC', 'C', [c1]),
                },
                links: [...link(a3x, c1, 'A', 'C'), ...link(b2, a4, 'B', 'A')],
            }),
        );
        expect(inferredOf(rows)).toEqual(['a1', 'a2', 'b1?', 'b2?', 'a4']);
    });

    it('運番変更の前の運用で別の編成が直接目撃されていれば、そこへさかのぼらない', () => {
        const a1 = tol('a1', 'op16', '08:00', '09:00');
        const a2 = tol('a2', 'op16', '09:30', '10:30');
        const b1 = tol('b1', 'op15', '11:00', '12:00');
        const b2 = tol('b2', 'op15', '12:30', '13:30');
        const rows = buildFormationDay(
            input({
                formationId: 'f2',
                sightings: [
                    sighting('s1', 'f1', 'op16', '08:30'),
                    sighting('s2', 'f2', 'op15', '12:40'),
                ],
                tripsByOperationId: {
                    op16: op('op16', '16K', [a1, a2]),
                    op15: op('op15', '15K', [b1, b2]),
                },
                links: link(a2, b1, '16K', '15K'),
            }),
        );
        expect(summarize(rows)).toEqual(['trip:b1', 'trip:b2']);
        expect(inferredOf(rows)).toEqual(['b1?', 'b2']);
    });

    describe('差し替えの直後の列車は「?」なし', () => {
        it('追い出されたあと同じ運用で目撃し直した「X から差し替え」', () => {
            const rows = buildFormationDay(
                input({
                    sightings: [
                        sighting('s1', 'f1', 'op70', '06:30'),
                        sighting('s2', 'f2', 'op70', '07:30'),
                        sighting('s3', 'f1', 'op70', '09:30'),
                    ],
                    tripsByOperationId: { op70 },
                }),
            );
            expect(summarize(rows)).toEqual([
                'trip:x1',
                'unknown:70K',
                'swap:null',
                'trip:x4',
            ]);
            expect(inferredOf(rows)).toEqual(['x1', 'x4']);
        });

        it('最初の目撃より前に別の編成が目撃されていた firstPrior の形', () => {
            const rows = buildFormationDay(
                input({
                    sightings: [
                        sighting('s1', 'f2', 'op70', '06:30'),
                        sighting('s2', 'f1', 'op70', '08:30'),
                    ],
                    tripsByOperationId: { op70 },
                }),
            );
            expect(summarize(rows)).toEqual([
                'swap:null',
                'trip:x3',
                'trip:x4',
            ]);
            expect(inferredOf(rows)).toEqual(['x3', 'x4']);
        });
    });

    it('区間ごと切った結果、末尾が差し替えの行になったら、それも外す', () => {
        const carried = {
            sightedAsOperation: { operationNumber: '59' },
        } as Partial<OperationSightingDetailsDto>;
        const rows = buildFormationDay(
            input({
                sightings: [
                    sighting('s1', 'f1', 'op55', '08:30'),
                    sighting('s2', 'f1', 'op59', '15:40', carried),
                    sighting('s3', 'f2', 'op59', '16:40'),
                ],
                tripsByOperationId: {
                    op55: op('op55', '55', [
                        tol('d1', 'op55', '08:00', '09:00'),
                        tol('d2', 'op55', '15:10', '16:10'),
                        tol('d3', 'op55', '16:40', '17:40'),
                    ]),
                    op59: op('op59', '59', [
                        tol('c1', 'op59', '14:00', '15:00'),
                        tol('c2', 'op59', '15:30', '16:30'),
                        tol('c3', 'op59', '17:00', '18:00'),
                    ]),
                },
            }),
        );
        expect(summarize(rows)).toEqual(['trip:d1', 'unknown:59']);
    });
});

describe('operationChain と行の札の「?」', () => {
    const a1 = tol('a1', 'op16', '08:00', '09:00');
    const a2 = tol('a2', 'op16', '09:30', '10:30');
    const b1 = tol('b1', 'op15', '11:00', '12:00');
    const b2 = tol('b2', 'op15', '12:30', '13:30');
    const trips = {
        op16: op('op16', '16K', [a1, a2]),
        op15: op('op15', '15K', [b1, b2]),
    };

    it('運番変更の先の運用は、目撃し直すまで「?」', () => {
        const rows = buildFormationDay(
            input({
                sightings: [sighting('s1', 'f1', 'op16', '08:30')],
                tripsByOperationId: trips,
                links: link(a2, b1, '16K', '15K'),
            }),
        );
        expect(operationChain(rows)).toEqual([
            { operationNumber: '16K', inferred: false },
            { operationNumber: '15K', inferred: true },
        ]);
    });

    it('引き継ぎで入って後で直接目撃した日は、上の段も「?」なし', () => {
        const rows = buildFormationDay(
            input({
                sightings: [
                    sighting('s1', 'f1', 'op16', '08:30', {
                        sightedAsOperation: {
                            operationId: 'op16',
                            operationNumber: '16K',
                        },
                    }),
                    sighting('s2', 'f1', 'op16', '10:00'),
                ],
                tripsByOperationId: trips,
            }),
        );
        expect(operationChain(rows)).toEqual([
            { operationNumber: '16K', inferred: false },
        ]);
    });
});
