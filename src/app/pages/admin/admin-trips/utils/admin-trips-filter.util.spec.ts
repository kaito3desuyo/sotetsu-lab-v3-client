import { TripSummaryDto } from 'src/app/libs/trip-block/usecase/dtos/trip-summary.dto';
import {
    EMPTY_ADMIN_TRIPS_FILTER,
    adminTripsFilterLabels,
    filterAdminTrips,
    hourRangeLabel,
    isAdminTripsFilterActive,
    operationNumbersOf,
    stationIdOptions,
    tripClassNameOptions,
    tripHour,
} from './admin-trips-filter.util';

function trip(tripNumber: string, o: Partial<TripSummaryDto> = {}) {
    return {
        tripId: tripNumber,
        tripNumber,
        tripClassName: '各停',
        firstStationId: 's1',
        firstDays: 1,
        firstTime: '07:10:00',
        lastStationId: 's9',
        operationIds: [],
        stationDays: null,
        stationTime: null,
        groupSize: 1,
        ...o,
    } as TripSummaryDto;
}
const ops = new Map([
    ['o1', '51K'],
    ['o2', '52K'],
]);
const f = (p: Partial<typeof EMPTY_ADMIN_TRIPS_FILTER>) => ({
    ...EMPTY_ADMIN_TRIPS_FILTER,
    ...p,
});
const nums = (r: TripSummaryDto[]) => r.map((t) => t.tripNumber);

describe('tripHour', () => {
    it('当日の 23 時台は 23、翌日の 0 時過ぎ (days=2) は 24', () => {
        expect(tripHour(1, '23:59:00')).toBe(23);
        expect(tripHour(2, '00:05:00')).toBe(24);
        expect(tripHour(2, '01:00:00')).toBe(25);
    });
    it('null があれば null', () => {
        expect(tripHour(null, '07:00:00')).toBeNull();
        expect(tripHour(1, null)).toBeNull();
    });
});

describe('operationNumbersOf', () => {
    it('operationIds の順で番号にし、引けない id は飛ばす', () => {
        expect(
            operationNumbersOf(
                trip('a', { operationIds: ['o2', 'x', 'o1'] }),
                ops,
            ),
        ).toEqual(['52K', '51K']);
    });
});

describe('filterAdminTrips', () => {
    it('空の条件は全部を返す', () => {
        const trips = [trip('A'), trip('B')];
        expect(filterAdminTrips(trips, EMPTY_ADMIN_TRIPS_FILTER, ops)).toEqual(
            trips,
        );
    });

    it('列車番号は空白除去・大文字小文字無視の部分一致で、並びを変えない', () => {
        const trips = [trip('B2216K'), trip('A101'), trip('B2217K')];
        expect(
            nums(filterAdminTrips(trips, f({ tripNumber: ' b22 ' }), ops)),
        ).toEqual(['B2216K', 'B2217K']);
        expect(filterAdminTrips(trips, f({ tripNumber: '   ' }), ops)).toEqual(
            trips,
        );
        expect(filterAdminTrips(trips, f({ tripNumber: 'zzz' }), ops)).toEqual(
            [],
        );
    });

    it('列車番号だけの条件は旧 filterTripSummaries と同じ結果', () => {
        const trips = [trip('B2216K'), trip('A101')];
        expect(
            nums(filterAdminTrips(trips, f({ tripNumber: 'b22' }), new Map())),
        ).toEqual(['B2216K']);
    });

    it('運用が 2 つの列車はどちらの番号でも当たる', () => {
        const trips = [
            trip('A', { operationIds: ['o1', 'o2'] }),
            trip('B', { operationIds: ['o1'] }),
            trip('C'),
        ];
        expect(
            nums(filterAdminTrips(trips, f({ operationNumber: '52k' }), ops)),
        ).toEqual(['A']);
        expect(
            nums(filterAdminTrips(trips, f({ operationNumber: '51K' }), ops)),
        ).toEqual(['A', 'B']);
    });

    it('運用番号が引けない列車は運用番号の指定で消える', () => {
        const trips = [trip('A', { operationIds: ['zz'] })];
        expect(
            filterAdminTrips(trips, f({ operationNumber: '5' }), ops),
        ).toEqual([]);
    });

    it('種別は名前で当て、同名の別 id もまとめる。空は全部', () => {
        const trips = [
            trip('A', { tripClassName: '各停', tripClassId: 'c1' }),
            trip('B', { tripClassName: '各停', tripClassId: 'c2' }),
            trip('C', { tripClassName: '急行', tripClassId: 'c3' }),
        ];
        expect(
            nums(filterAdminTrips(trips, f({ tripClassNames: ['各停'] }), ops)),
        ).toEqual(['A', 'B']);
        expect(
            nums(
                filterAdminTrips(
                    trips,
                    f({ tripClassNames: ['各停', '急行'] }),
                    ops,
                ),
            ),
        ).toEqual(['A', 'B', 'C']);
    });

    it('系統付きの名前は系統を落とした名前でまとめて当てる', () => {
        const trips = [
            trip('A', { tripClassName: '各停（SO）', tripClassId: 'c1' }),
            trip('B', { tripClassName: '各停（TY/MG）', tripClassId: 'c2' }),
            trip('C', { tripClassName: '急行（SO）', tripClassId: 'c3' }),
        ];
        expect(
            nums(filterAdminTrips(trips, f({ tripClassNames: ['各停'] }), ops)),
        ).toEqual(['A', 'B']);
    });

    it('始発駅・終着駅で絞り、欄どうしは かつ', () => {
        const trips = [
            trip('A', { firstStationId: 's1', lastStationId: 's9' }),
            trip('B', { firstStationId: 's2', lastStationId: 's9' }),
            trip('C', { firstStationId: 's1', lastStationId: 's8' }),
        ];
        expect(
            nums(filterAdminTrips(trips, f({ firstStationId: 's1' }), ops)),
        ).toEqual(['A', 'C']);
        expect(
            nums(
                filterAdminTrips(
                    trips,
                    f({ firstStationId: 's1', lastStationId: 's9' }),
                    ops,
                ),
            ),
        ).toEqual(['A']);
    });

    it('時間帯は始発の時刻で当て、0 時過ぎ (days=2) を 24 時台で絞れる', () => {
        const trips = [
            trip('A', { firstDays: 1, firstTime: '23:30:00' }),
            trip('B', { firstDays: 2, firstTime: '00:10:00' }),
            trip('C', { firstDays: 2, firstTime: '01:10:00' }),
        ];
        expect(
            nums(filterAdminTrips(trips, f({ fromHour: 24, toHour: 24 }), ops)),
        ).toEqual(['B']);
        expect(
            nums(filterAdminTrips(trips, f({ fromHour: 23, toHour: 23 }), ops)),
        ).toEqual(['A']);
    });

    it('from だけなら以降、to だけなら以前で両端を含む', () => {
        const trips = [
            trip('A', { firstTime: '06:59:00' }),
            trip('B', { firstTime: '07:00:00' }),
            trip('C', { firstTime: '08:59:00' }),
            trip('D', { firstTime: '09:00:00' }),
        ];
        expect(nums(filterAdminTrips(trips, f({ fromHour: 8 }), ops))).toEqual([
            'C',
            'D',
        ]);
        expect(nums(filterAdminTrips(trips, f({ toHour: 7 }), ops))).toEqual([
            'A',
            'B',
        ]);
    });

    it('時刻が null の列車は時間帯の指定で消え、指定が無ければ残る', () => {
        const trips = [
            trip('A', { firstDays: null, firstTime: null }),
            trip('B'),
        ];
        expect(nums(filterAdminTrips(trips, f({ fromHour: 0 }), ops))).toEqual([
            'B',
        ]);
        expect(nums(filterAdminTrips(trips, f({ toHour: 30 }), ops))).toEqual([
            'B',
        ]);
        expect(
            nums(filterAdminTrips(trips, EMPTY_ADMIN_TRIPS_FILTER, ops)),
        ).toEqual(['A', 'B']);
    });

    it('停車駅を選んでいれば stationDays/stationTime で時間帯を当て、停車しない列車は消える', () => {
        const trips = [
            trip('A', {
                firstTime: '05:00:00',
                stationDays: 1,
                stationTime: '07:30:00',
            }),
            trip('B', {
                firstTime: '07:00:00',
                stationDays: null,
                stationTime: null,
            }),
            trip('C', {
                firstTime: '07:00:00',
                stationDays: 2,
                stationTime: '00:30:00',
            }),
        ];
        expect(
            nums(
                filterAdminTrips(
                    trips,
                    f({ stopStationId: 's5', fromHour: 7, toHour: 7 }),
                    ops,
                ),
            ),
        ).toEqual(['A']);
        expect(
            nums(
                filterAdminTrips(
                    trips,
                    f({ stopStationId: 's5', fromHour: 24, toHour: 24 }),
                    ops,
                ),
            ),
        ).toEqual(['C']);
    });

    it('停車駅だけで時間帯なしなら、停車しない列車（stationTime null）も残す', () => {
        const trips = [
            trip('A', { stationDays: 1, stationTime: '07:30:00' }),
            trip('B'),
        ];
        expect(
            nums(filterAdminTrips(trips, f({ stopStationId: 's5' }), ops)),
        ).toEqual(['A', 'B']);
    });

    it('グループ multi は 2 本以上、single は 1 本だけ', () => {
        const trips = [
            trip('A', { groupSize: 1 }),
            trip('B', { groupSize: 2 }),
            trip('C', { groupSize: 3 }),
        ];
        expect(
            nums(filterAdminTrips(trips, f({ group: 'multi' }), ops)),
        ).toEqual(['B', 'C']);
        expect(
            nums(filterAdminTrips(trips, f({ group: 'single' }), ops)),
        ).toEqual(['A']);
    });
});

describe('tripClassNameOptions / stationIdOptions', () => {
    const trips = [
        trip('A', {
            tripClassName: '各停',
            firstStationId: 's2',
            lastStationId: null,
        }),
        trip('B', {
            tripClassName: '急行',
            firstStationId: 's1',
            lastStationId: 's9',
        }),
        trip('C', {
            tripClassName: '各停',
            firstStationId: null,
            lastStationId: 's9',
        }),
    ];
    it('種別名は重複なしで一覧に出た順', () => {
        expect(tripClassNameOptions(trips)).toEqual(['各停', '急行']);
    });
    it('系統付きの種別名は系統を落として 1 つにまとめる', () => {
        const t = [
            trip('A', { tripClassName: '各停（SO）' }),
            trip('B', { tripClassName: '急行（SO）' }),
            trip('C', { tripClassName: '各停（TY/MG）' }),
        ];
        expect(tripClassNameOptions(t)).toEqual(['各停', '急行']);
    });
    it('駅は重複なし・null を除く', () => {
        expect(stationIdOptions(trips, 'first')).toEqual(['s2', 's1']);
        expect(stationIdOptions(trips, 'last')).toEqual(['s9']);
    });
});

describe('isAdminTripsFilterActive', () => {
    it('空なら false、どれかあれば true', () => {
        expect(isAdminTripsFilterActive(EMPTY_ADMIN_TRIPS_FILTER)).toBe(false);
        expect(isAdminTripsFilterActive(f({ tripNumber: '  ' }))).toBe(false);
        expect(isAdminTripsFilterActive(f({ tripNumber: 'a' }))).toBe(true);
        expect(isAdminTripsFilterActive(f({ operationNumber: '5' }))).toBe(
            true,
        );
        expect(isAdminTripsFilterActive(f({ tripClassNames: ['各停'] }))).toBe(
            true,
        );
        expect(isAdminTripsFilterActive(f({ firstStationId: 's' }))).toBe(true);
        expect(isAdminTripsFilterActive(f({ lastStationId: 's' }))).toBe(true);
        expect(isAdminTripsFilterActive(f({ stopStationId: 's' }))).toBe(true);
        expect(isAdminTripsFilterActive(f({ fromHour: 0 }))).toBe(true);
        expect(isAdminTripsFilterActive(f({ toHour: 0 }))).toBe(true);
        expect(isAdminTripsFilterActive(f({ group: 'single' }))).toBe(true);
    });
});

describe('adminTripsFilterLabels', () => {
    const name = (id: string) => `駅${id}`;

    it('空の条件は空', () => {
        expect(adminTripsFilterLabels(EMPTY_ADMIN_TRIPS_FILTER, name)).toEqual(
            [],
        );
    });

    it('停車駅と時間帯は「駅 7〜8時台」、停車駅だけなら「に停車」', () => {
        const base = { ...EMPTY_ADMIN_TRIPS_FILTER, stopStationId: 'a' };
        expect(
            adminTripsFilterLabels({ ...base, fromHour: 7, toHour: 8 }, name),
        ).toEqual(['駅a 7〜8時台']);
        expect(adminTripsFilterLabels(base, name)).toEqual(['駅aに停車']);
    });

    it('停車駅なしの時間帯は始発の時刻。片側だけなら以降・以前、同じ時なら 1 つ', () => {
        const f = EMPTY_ADMIN_TRIPS_FILTER;
        expect(adminTripsFilterLabels({ ...f, fromHour: 24 }, name)).toEqual([
            '始発 24時台以降',
        ]);
        expect(adminTripsFilterLabels({ ...f, toHour: 6 }, name)).toEqual([
            '始発 6時台以前',
        ]);
        expect(
            adminTripsFilterLabels({ ...f, fromHour: 7, toHour: 7 }, name),
        ).toEqual(['始発 7時台']);
    });
});

describe('hourRangeLabel', () => {
    it('上下がそろえば範囲、同じ時なら 1 つ、片方だけなら以降・以前', () => {
        expect(hourRangeLabel(7, 9)).toBe('7〜9時台');
        expect(hourRangeLabel(7, 7)).toBe('7時台');
        expect(hourRangeLabel(7, null)).toBe('7時台以降');
        expect(hourRangeLabel(null, 9)).toBe('9時台以前');
    });
});
