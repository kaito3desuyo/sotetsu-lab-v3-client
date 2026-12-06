import { OperationSightingDetailsDto } from 'src/app/libs/operation-sighting/usecase/dtos/operation-sighting-details.dto';
import { OperationDetailsDto } from 'src/app/libs/operation/usecase/dtos/operation-details.dto';
import { OperationItineraryLinkDto } from 'src/app/libs/operation/usecase/dtos/operation-itinerary-link.dto';
import { OperationTripsDto } from 'src/app/libs/operation/usecase/dtos/operation-trips.dto';
import { TripOperationListWithTimesDto } from 'src/app/libs/trip/usecase/dtos/trip-operation-list-details.dto';
import {
    buildOperationDay,
    OperationDayInput,
    OperationDayRow,
} from './operation-day.util';
import { trips59 } from './operation-day.fixtures';

const BASE_DATE = '2026-11-16';
const OP = 'op63';

/** 'HH:mm' -> TimeDetailsDto 用（days は 1 始まり。24 時超えは days 2） */
function t(hm: string) {
    const [h, m] = hm.split(':').map(Number);
    const time = `${String(h % 24).padStart(2, '0')}:${String(m).padStart(2, '0')}:00`;
    const days = h >= 24 ? 2 : 1;
    return {
        timeId: `t-${hm}`,
        departureDays: days,
        departureTime: time,
        arrivalDays: days,
        arrivalTime: time,
    };
}

function tol(
    id: string,
    start: string,
    end: string,
    trip: { depotIn?: boolean; depotOut?: boolean } = {},
): TripOperationListWithTimesDto {
    return {
        tripOperationListId: id,
        tripId: `trip-${id}`,
        operationId: OP,
        startStationId: `s-${id}-start`,
        endStationId: `s-${id}-end`,
        startTime: t(start),
        endTime: t(end),
        trip: { tripId: `trip-${id}`, ...trip },
    } as TripOperationListWithTimesDto;
}

const TRIPS: OperationTripsDto = {
    operation: {
        operationId: OP,
        operationNumber: '63',
    } as OperationDetailsDto,
    trips: [
        tol('a', '06:00', '06:40', { depotOut: true }),
        tol('b', '07:00', '07:40'),
        tol('c', '08:00', '08:40', { depotIn: true }),
    ],
};

function sighting(
    id: string,
    formationId: string,
    hm: string,
    extra: Partial<OperationSightingDetailsDto> = {},
): OperationSightingDetailsDto {
    return {
        operationSightingId: id,
        formationId,
        operationId: OP,
        sightingTime: `${BASE_DATE}T${hm}:00+09:00`,
        ...extra,
    } as OperationSightingDetailsDto;
}

function input(partial: Partial<OperationDayInput>): OperationDayInput {
    return {
        operationId: OP,
        baseDate: BASE_DATE,
        trips: TRIPS,
        sightings: [],
        formationNumberById: { f1: '8708', f2: '10701' },
        inferredFormationNumber: null,
        ...partial,
    };
}

type TripRow = Extract<OperationDayRow, { kind: 'trip' }>;
const tripRows = (rows: OperationDayRow[]): TripRow[] =>
    rows.filter((r): r is TripRow => r.kind === 'trip');
const formations = (rows: OperationDayRow[]) =>
    tripRows(rows).map((r) => [r.formationNumber, r.inferred]);

describe('buildOperationDay', () => {
    it('目撃が無く推し量りも無ければ、どの列車も null', () => {
        const rows = buildOperationDay(input({}));
        expect(formations(rows)).toEqual([
            [null, false],
            [null, false],
            [null, false],
        ]);
        expect(rows.map((r) => r.kind)).toEqual([
            'depot',
            'trip',
            'trip',
            'trip',
            'depot',
        ]);
        expect(rows[0]).toEqual({
            kind: 'depot',
            label: 'out',
            stationId: 's-a-start',
            time: '06:00',
        });
    });

    it('今日で目撃が無ければ、推し量りの編成に inferred を付ける', () => {
        const rows = buildOperationDay(
            input({ inferredFormationNumber: '8708' }),
        );
        expect(formations(rows)).toEqual([
            ['8708', true],
            ['8708', true],
            ['8708', true],
        ]);
    });

    it('走行中の目撃は、その列車から', () => {
        const rows = buildOperationDay(
            input({ sightings: [sighting('s1', 'f1', '07:20')] }),
        );
        expect(formations(rows)).toEqual([
            ['8708', true],
            ['8708', false],
            ['8708', false],
        ]);
        expect(tripRows(rows)[1].sightingTimes).toEqual([
            `${BASE_DATE}T07:20:00+09:00`,
        ]);
        expect(tripRows(rows)[2].sightingTimes).toEqual([]);
    });

    it('列車の間の目撃は、次の列車から', () => {
        const rows = buildOperationDay(
            input({ sightings: [sighting('s1', 'f1', '07:50')] }),
        );
        expect(formations(rows)).toEqual([
            ['8708', true],
            ['8708', true],
            ['8708', false],
        ]);
        expect(tripRows(rows)[2].sightingTimes).toEqual([
            `${BASE_DATE}T07:50:00+09:00`,
        ]);
    });

    it('最初の列車より前の目撃は、最初の列車から', () => {
        const rows = buildOperationDay(
            input({ sightings: [sighting('s1', 'f1', '05:30')] }),
        );
        expect(formations(rows)).toEqual([
            ['8708', false],
            ['8708', false],
            ['8708', false],
        ]);
    });

    it('編成が替われば、後の編成の最初の列車の前に swap', () => {
        const rows = buildOperationDay(
            input({
                sightings: [
                    sighting('s2', 'f2', '07:20'),
                    sighting('s1', 'f1', '06:10'),
                ],
            }),
        );
        expect(rows.map((r) => r.kind)).toEqual([
            'depot',
            'trip',
            'swap',
            'trip',
            'trip',
            'depot',
        ]);
        expect(rows[2]).toEqual({
            kind: 'swap',
            sightingTime: `${BASE_DATE}T07:20:00+09:00`,
            toFormationNumber: '10701',
        });
        expect(formations(rows)).toEqual([
            ['8708', false],
            ['10701', false],
            ['10701', false],
        ]);
    });

    it('同じ編成が続けて目撃されても swap を出さない', () => {
        const rows = buildOperationDay(
            input({
                sightings: [
                    sighting('s1', 'f1', '06:10'),
                    sighting('s2', 'f1', '08:10'),
                ],
            }),
        );
        expect(rows.some((r) => r.kind === 'swap')).toBe(false);
        expect(tripRows(rows)[2].sightingTimes).toEqual([
            `${BASE_DATE}T08:10:00+09:00`,
        ]);
    });

    it('持ち越しの目撃は swap に数えない。同じ区間に直接の目撃があれば、目撃の編成を最初の列車からさかのぼって出す', () => {
        const carried = sighting('c1', 'f1', '05:00', {
            sightingTime: '2026-11-15T22:00:00+09:00',
            sightedAsOperation: { operationId: 'op62', operationNumber: '62' },
        });
        const rows = buildOperationDay(
            input({
                sightings: [carried, sighting('s1', 'f2', '07:20')],
                inferredFormationNumber: null,
            }),
        );
        expect(formations(rows)).toEqual([
            ['10701', true],
            ['10701', false],
            ['10701', false],
        ]);
        expect(rows.some((r) => r.kind === 'swap')).toBe(false);
        expect(tripRows(rows)[0].sightingTimes).toEqual([]);
    });

    it('持ち越しの目撃は、time-cross-section の推し量りより先に使う', () => {
        const carried = sighting('c1', 'f1', '05:00', {
            carriedFromSightingId: 'orig',
        });
        const rows = buildOperationDay(
            input({ sightings: [carried], inferredFormationNumber: '10701' }),
        );
        expect(formations(rows)[0]).toEqual(['8708', true]);
    });

    it('枠の始まりの無い写しの編成が食い違うときは、どの枠の写しか分からないので推し量りに使わない', () => {
        const morning = sighting('c1', 'f1', '05:00', {
            carriedFromSightingId: 'orig-1',
        });
        const later = sighting('c2', 'f2', '05:30', {
            carriedFromSightingId: 'orig-2',
        });
        const past = buildOperationDay(
            input({
                sightings: [morning, later],
                inferredFormationNumber: null,
            }),
        );
        expect(formations(past)[0]).toEqual([null, false]);

        const today = buildOperationDay(
            input({
                sightings: [morning, later],
                inferredFormationNumber: '8713',
            }),
        );
        expect(formations(today)[0]).toEqual(['8713', true]);
    });

    it('持ち越しの写しが何件あっても、編成が同じならその編成で推し量る', () => {
        const rows = buildOperationDay(
            input({
                sightings: [
                    sighting('c1', 'f1', '05:00', {
                        carriedFromSightingId: 'o1',
                    }),
                    sighting('c2', 'f1', '05:30', {
                        carriedFromSightingId: 'o2',
                    }),
                ],
            }),
        );
        expect(formations(rows)[0]).toEqual(['8708', true]);
    });

    describe('写しに枠の始まり（carriedRunStartSeconds）があるとき', () => {
        const sec = (hm: string) => {
            const [h, m] = hm.split(':').map(Number);
            return h * 3600 + m * 60;
        };
        // 写しの置き場所は carriedRunStartSeconds だけで決まる（sightingTime の '05:30' は関係ない）
        const copy = (id: string, formationId: string, runStart: string) =>
            sighting(id, formationId, '05:30', {
                carriedFromSightingId: `orig-${id}`,
                sightedAsOperation: {
                    operationId: 'op62',
                    operationNumber: '62',
                },
                carriedRunStartSeconds: sec(runStart),
            });

        it('直接の目撃のあとでも、写しはその枠の最初の列車から当て、swap は出さない', () => {
            const rows = buildOperationDay(
                input({
                    sightings: [
                        sighting('s1', 'f1', '06:10'),
                        copy('c1', 'f2', '08:00'),
                    ],
                }),
            );
            expect(formations(rows)).toEqual([
                ['8708', false],
                ['8708', false],
                ['10701', true],
            ]);
            expect(rows.some((r) => r.kind === 'swap')).toBe(false);
        });

        it('枠が 2 つあり写しの編成が違っても、それぞれの枠から当てる', () => {
            const rows = buildOperationDay(
                input({
                    sightings: [
                        copy('c1', 'f1', '06:00'),
                        copy('c2', 'f2', '08:00'),
                    ],
                    inferredFormationNumber: '8713',
                }),
            );
            expect(formations(rows)).toEqual([
                ['8708', true],
                ['8708', true],
                ['10701', true],
            ]);
        });

        it('同じ列車に直接の目撃があれば、直接の目撃を先にする', () => {
            const rows = buildOperationDay(
                input({
                    sightings: [
                        copy('c1', 'f2', '07:00'),
                        sighting('s1', 'f1', '07:10'),
                    ],
                }),
            );
            expect(formations(rows)).toEqual([
                ['8708', true],
                ['8708', false],
                ['8708', false],
            ]);
        });
    });

    it('無効にされた目撃は数えない', () => {
        const rows = buildOperationDay(
            input({
                sightings: [
                    sighting('s1', 'f1', '06:10'),
                    sighting('s2', 'f2', '07:20', {
                        invalidation: {
                            operationSightingInvalidationId: 'i',
                            operationSightingId: 's2',
                            createdAt: '',
                            updatedAt: '',
                        },
                    }),
                ],
            }),
        );
        expect(formations(rows)).toEqual([
            ['8708', false],
            ['8708', false],
            ['8708', false],
        ]);
        expect(rows.some((r) => r.kind === 'swap')).toBe(false);
    });

    it('ほかの運用の目撃は数えない', () => {
        const rows = buildOperationDay(
            input({
                sightings: [
                    sighting('s1', 'f1', '07:20', { operationId: 'op64' }),
                ],
            }),
        );
        expect(formations(rows)).toEqual([
            [null, false],
            [null, false],
            [null, false],
        ]);
    });

    it('知らない編成の目撃は、番号が分からないので null', () => {
        const rows = buildOperationDay(
            input({ sightings: [sighting('s1', 'fx', '06:10')] }),
        );
        expect(formations(rows)[0]).toEqual([null, false]);
    });

    it('列車を持たない運用（休車 100）は空の配列', () => {
        const rows = buildOperationDay(
            input({
                trips: {
                    operation: {
                        operationId: OP,
                        operationNumber: '100',
                    } as OperationDetailsDto,
                    trips: [],
                },
                sightings: [sighting('s1', 'f1', '07:20')],
            }),
        );
        expect(rows).toEqual([]);
    });

    it('ダイヤの形（baseDate null）は編成を決めない', () => {
        const rows = buildOperationDay(
            input({
                baseDate: null,
                sightings: [sighting('s1', 'f1', '07:20')],
                inferredFormationNumber: '8708',
            }),
        );
        expect(formations(rows)).toEqual([
            [null, false],
            [null, false],
            [null, false],
        ]);
        expect(tripRows(rows).every((r) => r.sightingTimes.length === 0)).toBe(
            true,
        );
    });

    it('列車は時刻順に並べる（24 時を超える列車も）', () => {
        const rows = buildOperationDay(
            input({
                trips: {
                    ...TRIPS,
                    trips: [
                        tol('z', '24:47', '25:04'),
                        tol('y', '23:00', '23:30'),
                    ],
                },
            }),
        );
        expect(tripRows(rows).map((r) => r.trip.tripOperationListId)).toEqual([
            'y',
            'z',
        ]);
    });

    describe('運番変更', () => {
        /** 列車 b から 30K へ移り、c で 30K から戻ってくる 1 日 */
        const LINKS: OperationItineraryLinkDto[] = [
            {
                tripOperationListId: 'b',
                tripId: 'trip-b',
                operationId: OP,
                previous: null,
                next: {
                    tripOperationListId: 'x1',
                    tripId: 'trip-x1',
                    operationId: 'op30',
                    operationNumber: '30K',
                    stationId: 'st-shonandai',
                    rule: 2,
                },
            },
            {
                tripOperationListId: 'c',
                tripId: 'trip-c',
                operationId: OP,
                previous: {
                    tripOperationListId: 'x9',
                    tripId: 'trip-x9',
                    operationId: 'op30',
                    operationNumber: '30K',
                    stationId: 'st-kashiwadai',
                    rule: 2,
                },
                next: null,
            },
        ];
        const kinds = (rows: OperationDayRow[]) =>
            rows.map((r) =>
                r.kind === 'trip'
                    ? r.trip.tripOperationListId
                    : r.kind === 'depot'
                      ? `depot-${r.label}`
                      : r.kind === 'transfer'
                        ? `${r.from}>${r.to}@${r.stationId}`
                        : r.kind,
            );

        it('別の運用へ移る列車のあとと、戻ってくる列車の前に運番変更の行を入れる', () => {
            const rows = buildOperationDay(input({ links: LINKS }));
            expect(kinds(rows)).toEqual([
                'depot-out',
                'a',
                'b',
                '63>30K@st-shonandai',
                '30K>63@st-kashiwadai',
                'c',
                'depot-in',
            ]);
        });

        it('運番変更の行は出庫・入庫の行の外側に置く', () => {
            const rows = buildOperationDay(
                input({
                    links: LINKS,
                    trips: {
                        ...TRIPS,
                        trips: [
                            tol('a', '06:00', '06:40', { depotOut: true }),
                            tol('b', '07:00', '07:40', { depotIn: true }),
                            tol('c', '20:00', '20:40', {
                                depotOut: true,
                                depotIn: true,
                            }),
                        ],
                    },
                }),
            );
            expect(kinds(rows)).toEqual([
                'depot-out',
                'a',
                'b',
                'depot-in',
                '63>30K@st-shonandai',
                '30K>63@st-kashiwadai',
                'depot-out',
                'c',
                'depot-in',
            ]);
        });

        it('ほかの運用の区間のつながりは使わない', () => {
            const rows = buildOperationDay(
                input({
                    links: LINKS.map((l) => ({ ...l, operationId: 'op30' })),
                }),
            );
            expect(rows.some((r) => r.kind === 'transfer')).toBe(false);
        });

        it('ダイヤの形（baseDate null）でも運番変更の行は出す', () => {
            const rows = buildOperationDay(
                input({ baseDate: null, links: LINKS }),
            );
            expect(rows.filter((r) => r.kind === 'transfer')).toHaveLength(2);
        });
    });
    describe('目撃より前と運番変更の出入り（編成別時刻表と同じ決まり）', () => {
        /** 運番変更のつながり。previous は入ってきた元、next は出ていく先の運用番号 */
        const L = (
            id: string,
            o: { previous?: string; next?: string },
        ): OperationItineraryLinkDto => ({
            tripOperationListId: id,
            tripId: `trip-${id}`,
            operationId: OP,
            previous: o.previous
                ? {
                      tripOperationListId: `from-${id}`,
                      tripId: `trip-from-${id}`,
                      operationId: 'op-other',
                      operationNumber: o.previous,
                      stationId: 'st-in',
                      rule: 2,
                  }
                : null,
            next: o.next
                ? {
                      tripOperationListId: `to-${id}`,
                      tripId: `trip-to-${id}`,
                      operationId: 'op-other',
                      operationNumber: o.next,
                      stationId: 'st-out',
                      rule: 2,
                  }
                : null,
        });
        const FIVE: OperationTripsDto = {
            ...TRIPS,
            trips: [
                tol('t1', '06:00', '06:40', { depotOut: true }),
                tol('t2', '07:00', '07:40'),
                tol('t3', '08:00', '08:40'),
                tol('t4', '09:00', '09:40'),
                tol('t5', '10:00', '10:40', { depotIn: true }),
            ],
        };
        const withFive = (partial: Partial<OperationDayInput>) =>
            buildOperationDay(input({ trips: FIVE, ...partial }));
        const sec = (hm: string): number => {
            const [h, m] = hm.split(':').map(Number);
            return h * 3600 + m * 60;
        };

        it('最初の区切りで、目撃より前の列車は目撃の編成を「?」付きで出す', () => {
            const rows = withFive({
                sightings: [sighting('s1', 'f1', '08:10')],
            });
            expect(formations(rows)).toEqual([
                ['8708', true],
                ['8708', true],
                ['8708', false],
                ['8708', false],
                ['8708', false],
            ]);
        });

        it('前日からの引き継ぎがあっても、同じ区間に当日の直接の目撃があれば、目撃の編成でさかのぼる', () => {
            const carried = sighting('c1', 'f2', '05:00', {
                sightingTime: '2026-11-15T22:00:00+09:00',
                sightedAsOperation: {
                    operationId: 'op62',
                    operationNumber: '62',
                },
            });
            const rows = withFive({
                sightings: [carried, sighting('s1', 'f1', '08:10')],
            });
            expect(formations(rows)).toEqual([
                ['8708', true],
                ['8708', true],
                ['8708', false],
                ['8708', false],
                ['8708', false],
            ]);
        });

        it('区間に直接の目撃が無ければ、今までどおり引き継ぎと time-cross-section を使う', () => {
            const carried = sighting('c1', 'f2', '05:00', {
                sightingTime: '2026-11-15T22:00:00+09:00',
                sightedAsOperation: {
                    operationId: 'op62',
                    operationNumber: '62',
                },
            });
            expect(
                formations(withFive({ sightings: [carried] })).map((f) => f[0]),
            ).toEqual(['10701', '10701', '10701', '10701', '10701']);
            expect(
                formations(withFive({ inferredFormationNumber: '8713' })).map(
                    (f) => f[0],
                ),
            ).toEqual(['8713', '8713', '8713', '8713', '8713']);
        });

        it('運番変更で入ってきた列車より前は空のまま、その列車から目撃の列車の手前までは「?」付き', () => {
            const rows = withFive({
                links: [L('t2', { previous: '16K' })],
                sightings: [sighting('s1', 'f1', '09:10')],
            });
            expect(formations(rows)).toEqual([
                [null, false],
                ['8708', true],
                ['8708', true],
                ['8708', false],
                ['8708', false],
            ]);
        });

        it('目撃の列車自身が運番変更で入ってきた列車なら、それより前は空', () => {
            const rows = withFive({
                links: [L('t4', { previous: '16K' })],
                sightings: [sighting('s1', 'f1', '09:10')],
            });
            expect(formations(rows)).toEqual([
                [null, false],
                [null, false],
                [null, false],
                ['8708', false],
                ['8708', false],
            ]);
        });

        it('出庫のあとの区切りでも、運番変更で入ってきた列車より前は空', () => {
            const rows = withFive({
                trips: {
                    ...TRIPS,
                    trips: [
                        tol('p', '06:00', '06:40', { depotOut: true }),
                        tol('q', '07:00', '07:40', { depotIn: true }),
                        tol('r', '16:00', '16:40', { depotOut: true }),
                        tol('s', '17:00', '17:40'),
                        tol('u', '18:00', '18:40', { depotIn: true }),
                    ],
                },
                links: [L('s', { previous: '16K' })],
                sightings: [sighting('s1', 'f1', '18:10')],
            });
            expect(formations(rows)).toEqual([
                [null, false],
                [null, false],
                [null, false],
                ['8708', true],
                ['8708', false],
            ]);
        });

        it('運番変更で出ていったあとは、出ていった編成を出さない（写しも無ければ空）', () => {
            const rows = withFive({
                trips: {
                    ...TRIPS,
                    trips: [
                        tol('t1', '06:00', '06:40', { depotOut: true }),
                        tol('t2', '07:00', '07:40'),
                        tol('t3', '12:00', '12:40'),
                        tol('t4', '13:00', '13:40', { depotIn: true }),
                    ],
                },
                links: [L('t2', { next: '30K' }), L('t4', { previous: '30K' })],
                sightings: [sighting('s1', 'f1', '06:10')],
            });
            expect(formations(rows)).toEqual([
                ['8708', false],
                ['8708', false],
                [null, false],
                [null, false],
            ]);
        });

        it('運番変更で入ってきた列車には、引き継ぎの推し量りを広げず、写しが当たればその編成を「?」付きで出す', () => {
            const carried = sighting('c1', 'f2', '05:00', {
                sightingTime: '2026-11-15T22:00:00+09:00',
                sightedAsOperation: {
                    operationId: 'op62',
                    operationNumber: '62',
                },
            });
            const links = [L('t3', { previous: '16K' })];
            const plain = withFive({ links, sightings: [carried] });
            expect(formations(plain)).toEqual([
                ['10701', true],
                ['10701', true],
                [null, false],
                [null, false],
                [null, false],
            ]);
            const copy = sighting('c2', 'f1', '05:30', {
                carriedFromSightingId: 'orig',
                sightedAsOperation: {
                    operationId: 'op62',
                    operationNumber: '62',
                },
                carriedRunStartSeconds: sec('08:00'),
            });
            const withCopy = withFive({ links, sightings: [carried, copy] });
            expect(formations(withCopy)).toEqual([
                ['10701', true],
                ['10701', true],
                ['8708', true],
                ['8708', true],
                ['8708', true],
            ]);
        });
        it('さかのぼる範囲の写しは使わない（同じ区間の直接の目撃が勝つ）。範囲の外の写しは今までどおり', () => {
            const copy = (id: string, hm: string) =>
                sighting(id, 'f1', '05:30', {
                    carriedFromSightingId: `orig-${id}`,
                    sightedAsOperation: {
                        operationId: 'op62',
                        operationNumber: '62',
                    },
                    carriedRunStartSeconds: sec(hm),
                });
            const links = [L('t2', { previous: '16K' })];
            // 写しは運番変更で入ってきた t2 に当たるが、t4 の直接の目撃（10701）が t2・t3 をさかのぼる
            const rows = withFive({
                links,
                sightings: [copy('c2', '07:00'), sighting('s1', 'f2', '09:10')],
            });
            expect(formations(rows)).toEqual([
                [null, false],
                ['10701', true],
                ['10701', true],
                ['10701', false],
                ['10701', false],
            ]);
            // さかのぼる範囲の外（t5 に当たる写し）は、直接の目撃のあとでも今までどおり出す
            const outside = withFive({
                links,
                sightings: [copy('c3', '10:00'), sighting('s1', 'f2', '09:10')],
            });
            expect(formations(outside)).toEqual([
                [null, false],
                ['10701', true],
                ['10701', true],
                ['10701', false],
                ['8708', true],
            ]);
        });
    });
    describe('途中入出庫', () => {
        // 59運の形: 入庫（a）→ 出庫（b）で 2 つの区切りに分かれる
        const TRIPS_59 = trips59(OP);
        const NUMBERS = {
            f20104: '20104',
            f20102: '20102',
            f20103: '20103',
        };
        const sec = (hm: string): number => {
            const [h, m] = hm.split(':').map(Number);
            return h * 3600 + m * 60;
        };
        // 写しの置き場所は carriedRunStartSeconds だけで決まる（sightingTime の '05:30' は関係ない）
        const copy = (id: string, formationId: string, runStart: string) =>
            sighting(id, formationId, '05:30', {
                carriedFromSightingId: `orig-${id}`,
                sightedAsOperation: {
                    operationId: 'op62',
                    operationNumber: '62',
                },
                carriedRunStartSeconds: sec(runStart),
            });
        const run = (partial: Partial<OperationDayInput>) =>
            buildOperationDay(
                input({
                    trips: TRIPS_59,
                    formationNumberById: NUMBERS,
                    ...partial,
                }),
            );
        const numbers = (rows: OperationDayRow[]) =>
            tripRows(rows).map((r) => r.formationNumber);

        it('入庫の前の目撃は、出庫のあとの列車に出さない', () => {
            const rows = run({
                sightings: [sighting('s1', 'f20104', '09:30')],
            });
            expect(numbers(rows)).toEqual(['20104', null, null, null]);
        });

        it('出庫のあとに別の編成を目撃したら、差し替えの行は出さず、出庫の列車から推定で出す', () => {
            const rows = run({
                sightings: [
                    sighting('s1', 'f20104', '09:30'),
                    sighting('s2', 'f20102', '16:57'),
                ],
            });
            expect(rows.some((r) => r.kind === 'swap')).toBe(false);
            expect(numbers(rows)).toEqual(['20104', '20102', '20102', '20102']);
            expect(tripRows(rows)[1].inferred).toBe(true);
            expect(tripRows(rows)[2].inferred).toBe(false);
        });

        it('同じ区切りの中で編成が変われば、今までどおり差し替えの行を出す', () => {
            const rows = run({
                sightings: [
                    sighting('s2', 'f20102', '16:30'),
                    sighting('s3', 'f20103', '17:20'),
                ],
            });
            expect(rows.filter((r) => r.kind === 'swap')).toHaveLength(1);
        });

        it('time-cross-section の推定は、検索の時刻を含む区切りにだけ当てる', () => {
            const rows = run({
                inferredFormationNumber: '20105',
                inferredAtSeconds: sec('17:00'),
            });
            expect(numbers(rows)).toEqual([null, '20105', '20105', '20105']);
        });

        it('入庫の列車の中の目撃は前の区切りに、出庫の列車の始まりの目撃は後の区切りに付く', () => {
            const before = run({
                sightings: [sighting('s1', 'f20104', '11:30')],
            });
            expect(numbers(before)).toEqual(['20104', null, null, null]);
            const after = run({
                sightings: [sighting('s2', 'f20102', '16:15')],
            });
            expect(numbers(after)).toEqual([null, '20102', '20102', '20102']);
        });

        it('入庫の列車の着く分ちょうどの目撃は、出庫のあとの区切りに付く', () => {
            const rows = run({
                sightings: [sighting('s1', 'f20102', '11:31')],
            });
            expect(numbers(rows)).toEqual([null, '20102', '20102', '20102']);
        });

        it('写しの枠の始まりが区切りの始まりと一致すれば、その区切りの最初の列車から当てる', () => {
            const rows = run({
                sightings: [copy('c1', 'f20102', '16:15')],
            });
            expect(numbers(rows)).toEqual([null, '20102', '20102', '20102']);
            expect(tripRows(rows)[1].inferred).toBe(true);
        });

        it('写しの枠の始まりがどの区切りの始まりとも合わなければ、区切りの途中から当て、次の区切りで不明に戻す', () => {
            const rows = run({
                trips: {
                    operation: TRIPS_59.operation,
                    trips: [
                        tol('p', '06:00', '06:40', { depotOut: true }),
                        tol('q', '07:00', '07:40'),
                        tol('r', '08:00', '08:40', { depotIn: true }),
                        tol('s', '16:00', '16:40', { depotOut: true }),
                        tol('u', '17:00', '17:40', { depotIn: true }),
                    ],
                },
                sightings: [copy('c1', 'f20102', '07:00')],
            });
            expect(numbers(rows)).toEqual([null, '20102', '20102', null, null]);
        });

        it('検索の時刻が入出庫の間（車庫にいる時間）なら、入庫の前の区切りに当てる', () => {
            const rows = run({
                inferredFormationNumber: '20105',
                inferredAtSeconds: sec('14:00'),
            });
            expect(numbers(rows)).toEqual(['20105', null, null, null]);
        });

        it('検索の時刻が出庫の列車の発車ちょうどなら、出庫のあとの区切りに当てる', () => {
            const at = run({
                inferredFormationNumber: '20105',
                inferredAtSeconds: sec('16:15'),
            });
            expect(numbers(at)).toEqual([null, '20105', '20105', '20105']);
            const justBefore = run({
                inferredFormationNumber: '20105',
                inferredAtSeconds: sec('16:14'),
            });
            expect(numbers(justBefore)).toEqual(['20105', null, null, null]);
        });

        it('検索の時刻が最後の列車より後なら最後の区切りに、最初の列車より前なら最初の区切りに当てる', () => {
            const after = run({
                inferredFormationNumber: '20105',
                inferredAtSeconds: sec('20:00'),
            });
            expect(numbers(after)).toEqual([null, '20105', '20105', '20105']);
            const before = run({
                inferredFormationNumber: '20105',
                inferredAtSeconds: sec('06:00'),
            });
            expect(numbers(before)).toEqual(['20105', null, null, null]);
        });

        it('inferredAtSeconds が無ければ、time-cross-section の推定は最初の区切りに当てる', () => {
            const rows = run({ inferredFormationNumber: '20105' });
            expect(numbers(rows)).toEqual(['20105', null, null, null]);
        });

        describe('出庫のあとに目撃が無いとき（api が入庫の前の編成を続ける）', () => {
            // api の写し: A の目撃 s1 を出庫のあとの区切りにも写す（id は s1#59 / s1#59#2）。元の目撃の時刻のまま
            const carriedCopy = (
                id: string,
                formationId: string,
                runStart: string,
            ) =>
                sighting(id, formationId, '09:30', {
                    carriedFromSightingId: 's1',
                    sightedAsOperation: {
                        operationId: OP,
                        operationNumber: '59',
                    },
                    carriedRunStartSeconds: sec(runStart),
                });

            it('過去の日: 出庫のあとの区切りの始まりの写しがあれば、その区切りの列車は推定で出る', () => {
                const rows = run({
                    sightings: [
                        sighting('s1', 'f20104', '09:30'),
                        carriedCopy('s1#59#2', 'f20104', '16:15'),
                    ],
                });
                expect(numbers(rows)).toEqual([
                    '20104',
                    '20104',
                    '20104',
                    '20104',
                ]);
                expect(tripRows(rows).map((r) => r.inferred)).toEqual([
                    false,
                    true,
                    true,
                    true,
                ]);
                expect(rows.some((r) => r.kind === 'swap')).toBe(false);
            });

            it('今日: 検索の時刻が出庫のあとの区切りにあり、推定の編成が入庫の前の編成なら、その区切りは推定で出る。入庫の前は直接の目撃のまま', () => {
                const rows = run({
                    sightings: [sighting('s1', 'f20104', '09:30')],
                    inferredFormationNumber: '20104',
                    inferredAtSeconds: sec('17:00'),
                });
                expect(numbers(rows)).toEqual([
                    '20104',
                    '20104',
                    '20104',
                    '20104',
                ]);
                expect(tripRows(rows).map((r) => r.inferred)).toEqual([
                    false,
                    true,
                    true,
                    true,
                ]);
            });

            it('区切りが 3 つで、真ん中と最後の区切りに写しがあれば、両方とも推定で出る', () => {
                const rows = run({
                    trips: {
                        operation: TRIPS_59.operation,
                        trips: [
                            tol('p', '06:00', '06:40', { depotOut: true }),
                            tol('q', '07:00', '07:40', { depotIn: true }),
                            tol('r', '10:00', '10:40', { depotOut: true }),
                            tol('s', '11:00', '11:40', { depotIn: true }),
                            tol('u', '14:00', '14:40', { depotOut: true }),
                            tol('v', '15:00', '15:40', { depotIn: true }),
                        ],
                    },
                    sightings: [
                        sighting('s1', 'f20104', '07:10'),
                        carriedCopy('s1#59', 'f20104', '06:00'),
                        carriedCopy('s1#59#2', 'f20104', '10:00'),
                        carriedCopy('s1#59#3', 'f20104', '14:00'),
                    ],
                });
                expect(numbers(rows)).toEqual(Array(6).fill('20104'));
                // A は写し（始まりの p）と直接の目撃（q）、B・C は写しだけ
                expect(tripRows(rows).map((r) => r.inferred)).toEqual([
                    true,
                    false,
                    true,
                    true,
                    true,
                    true,
                ]);
            });
        });
    });
});
