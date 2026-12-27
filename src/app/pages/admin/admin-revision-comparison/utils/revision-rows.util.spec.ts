import {
    RevisionComparisonDto,
    RevisionGroupDto,
    RevisionGroupStatus,
} from 'src/app/libs/trip-block/usecase/dtos/revision-comparison.dto';
import { TripSummaryDto } from 'src/app/libs/trip-block/usecase/dtos/trip-summary.dto';
import {
    anchorKey,
    buildRevisionListItems,
    buildRevisionRows,
    countRevisionRows,
    DEFAULT_REVISION_FILTER,
    filterRevisionRows,
    nextRemainingKey,
    RevisionFilter,
    RevisionRow,
    REVISION_STATUS_LABELS,
    sameStartTrips,
    unresolvedTrips,
} from './revision-rows.util';

function trip(
    id: string,
    number: string,
    days: number | null,
    time: string | null,
): TripSummaryDto {
    return {
        tripId: id,
        tripNumber: number,
        tripBlockId: `b-${id}`,
        calendarId: null,
        tripDirection: 0,
        tripClassId: 'c',
        tripClassName: '各停',
        tripClassColor: '#000',
        firstStationId: 's1',
        firstDays: days,
        firstTime: time,
        lastStationId: 's2',
        lastDays: days,
        lastTime: time,
        operationIds: [],
        stationDays: null,
        stationTime: null,
        groupSize: 1,
    };
}

function group(
    id: string,
    status: RevisionGroupStatus,
    trips: TripSummaryDto[],
): RevisionGroupDto {
    return {
        tripBlockId: id,
        status,
        trips: trips.map((t) => ({
            previous: t,
            current: null,
            isSame: null,
            dismissed: false,
        })),
    };
}

function dto(
    groups: RevisionGroupDto[],
    addedTrips: TripSummaryDto[] = [],
): RevisionComparisonDto {
    return {
        calendarId: 'cal',
        previousCalendar: null,
        groups,
        addedTrips,
    };
}

const ALL: RevisionFilter = {
    statuses: [],
    tripNumber: '',
    fromHour: null,
    toHour: null,
};

function keys(rows: RevisionRow[]): string[] {
    return rows.map((r) => r.key);
}

describe('REVISION_STATUS_LABELS / DEFAULT_REVISION_FILTER', () => {
    it('ラベルと既定の絞り込み', () => {
        expect(REVISION_STATUS_LABELS).toEqual({
            remaining: '未入力',
            partial: '一部未入力',
            same: '入力済み（違いなし）',
            changed: '入力済み（違いあり）',
            dismissed: '入力しない',
            added: '新しい列車',
        });
        expect(DEFAULT_REVISION_FILTER).toEqual({
            statuses: ['remaining', 'partial'],
            tripNumber: '',
            fromHour: null,
            toHour: null,
        });
    });
});

describe('buildRevisionRows', () => {
    it('グループと新しい列車を始発の早い順に混ぜ、翌日 0 時台は 23 時台の後、時刻なしは最後', () => {
        const rows = buildRevisionRows(
            dto(
                [
                    group('g-late', 'remaining', [
                        trip('a', '1K', 1, '23:30:00'),
                    ]),
                    group('g-none', 'remaining', [trip('b', '2K', null, null)]),
                    group('g-next', 'remaining', [
                        trip('c', '3K', 2, '00:10:00'),
                    ]),
                    group('g-early', 'remaining', [
                        trip('d', '4K', 1, '05:00:00'),
                    ]),
                ],
                [trip('e', '5K', 1, '12:00:00')],
            ),
        );
        expect(keys(rows)).toEqual([
            'g-early',
            'added-e',
            'g-late',
            'g-next',
            'g-none',
        ]);
        expect(rows[1].status).toBe('added');
    });

    it('同じ時刻は入力順を保ち、グループが新しい列車より先', () => {
        const rows = buildRevisionRows(
            dto(
                [
                    group('g1', 'remaining', [trip('a', '1K', 1, '06:00:00')]),
                    group('g2', 'same', [trip('b', '2K', 1, '06:00:00')]),
                ],
                [trip('x', '9K', 1, '06:00:00')],
            ),
        );
        expect(keys(rows)).toEqual(['g1', 'g2', 'added-x']);
    });

    it('入力を書き換えない', () => {
        const input = dto([
            group('g2', 'remaining', [trip('b', '2K', 1, '07:00:00')]),
            group('g1', 'remaining', [trip('a', '1K', 1, '06:00:00')]),
        ]);
        buildRevisionRows(input);
        expect(input.groups.map((g) => g.tripBlockId)).toEqual(['g2', 'g1']);
    });
});

describe('filterRevisionRows', () => {
    const rows = buildRevisionRows(
        dto(
            [
                group('g1', 'remaining', [
                    trip('a', '101K', 1, '06:10:00'),
                    trip('a2', '202K', 1, '07:00:00'),
                ]),
                group('g2', 'partial', [trip('b', '303K', 1, '08:00:00')]),
                group('g3', 'changed', [trip('c', '404K', 1, '09:00:00')]),
                group('g4', 'same', [trip('d', '505K', null, null)]),
            ],
            [trip('e', '606K', 1, '10:00:00')],
        ),
    );

    it('statuses が空なら全部、指定すればその状態だけ', () => {
        expect(filterRevisionRows(rows, ALL)).toHaveLength(5);
        expect(
            keys(
                filterRevisionRows(rows, {
                    ...ALL,
                    statuses: ['added', 'same'],
                }),
            ),
        ).toEqual(['added-e', 'g4']);
        expect(keys(filterRevisionRows(rows, DEFAULT_REVISION_FILTER))).toEqual(
            ['g1', 'g2'],
        );
    });

    it('番号は前後の空白を除き、大文字小文字を区別しない', () => {
        expect(
            keys(filterRevisionRows(rows, { ...ALL, tripNumber: '  303k ' })),
        ).toEqual(['g2']);
    });

    it('グループの 2 本目の番号だけに当たっても残る', () => {
        expect(
            keys(filterRevisionRows(rows, { ...ALL, tripNumber: '202' })),
        ).toEqual(['g1']);
    });

    it('新しい列車の番号にも当たる', () => {
        expect(
            keys(filterRevisionRows(rows, { ...ALL, tripNumber: '606' })),
        ).toEqual(['added-e']);
    });

    it('changed の行は前の側の番号で探せる', () => {
        expect(
            keys(filterRevisionRows(rows, { ...ALL, tripNumber: '404' })),
        ).toEqual(['g3']);
    });

    it('時間帯は両端を含み、時刻なしは当たらない', () => {
        expect(
            keys(filterRevisionRows(rows, { ...ALL, fromHour: 8, toHour: 9 })),
        ).toEqual(['g2', 'g3']);
        expect(
            keys(filterRevisionRows(rows, { ...ALL, fromHour: 8, toHour: 8 })),
        ).toEqual(['g2']);
        expect(keys(filterRevisionRows(rows, { ...ALL, fromHour: 9 }))).toEqual(
            ['g3', 'added-e'],
        );
        expect(keys(filterRevisionRows(rows, { ...ALL, toHour: 6 }))).toEqual([
            'g1',
        ]);
    });
});

describe('countRevisionRows', () => {
    it('entered は same と changed の合計', () => {
        const rows = buildRevisionRows(
            dto(
                [
                    group('g1', 'remaining', [trip('a', '1', 1, '05:00:00')]),
                    group('g2', 'partial', [trip('b', '2', 1, '05:01:00')]),
                    group('g3', 'same', [trip('c', '3', 1, '05:02:00')]),
                    group('g4', 'changed', [trip('d', '4', 1, '05:03:00')]),
                    group('g5', 'dismissed', [trip('e', '5', 1, '05:04:00')]),
                ],
                [trip('x', '6', 1, '05:05:00'), trip('y', '7', 1, '05:06:00')],
            ),
        );
        expect(countRevisionRows(rows)).toEqual({
            remaining: 1,
            partial: 1,
            entered: 2,
            dismissed: 1,
            added: 2,
        });
    });
});

describe('buildRevisionListItems', () => {
    it('始発の時が変わる所に見出しを置き、時刻なしは前の見出しの下', () => {
        const rows = buildRevisionRows(
            dto([
                group('g1', 'remaining', [trip('a', '1', 1, '05:10:00')]),
                group('g2', 'remaining', [trip('b', '2', 1, '05:50:00')]),
                group('g3', 'remaining', [trip('c', '3', 1, '06:00:00')]),
                group('g4', 'remaining', [trip('d', '4', 2, '00:05:00')]),
                group('g5', 'remaining', [trip('e', '5', null, null)]),
            ]),
        );
        expect(
            buildRevisionListItems(rows).map((i) =>
                i.kind === 'heading' ? `h${i.hour}` : i.key,
            ),
        ).toEqual(['h5', 'g1', 'g2', 'h6', 'g3', 'h24', 'g4', 'g5']);
    });

    it('時刻なしだけなら見出しは無い', () => {
        const rows = buildRevisionRows(
            dto([group('g', 'remaining', [trip('a', '1', null, null)])]),
        );
        expect(buildRevisionListItems(rows).map((i) => i.kind)).toEqual([
            'row',
        ]);
    });
});

describe('nextRemainingKey / anchorKey', () => {
    const rows = buildRevisionRows(
        dto([
            group('g1', 'remaining', [trip('a', '1', 1, '05:00:00')]),
            group('g2', 'partial', [trip('b', '2', 1, '06:00:00')]),
            group('g3', 'remaining', [trip('c', '3', 1, '07:00:00')]),
            group('g4', 'same', [trip('d', '4', 1, '08:00:00')]),
        ]),
    );

    it('nextRemainingKey は間の partial を飛ばし、最後なら null', () => {
        expect(nextRemainingKey(rows, 'g1')).toBe('g3');
        expect(nextRemainingKey(rows, 'g3')).toBeNull();
        expect(nextRemainingKey(rows, 'g4')).toBeNull();
    });

    it('anchorKey は残っていればその行、消えたら次に残る行、無ければ null', () => {
        const visible = [rows[0], rows[3]];
        expect(anchorKey(rows, visible, 'g1')).toBe('g1');
        expect(anchorKey(rows, visible, 'g2')).toBe('g4');
        expect(anchorKey(rows, [rows[0]], 'g3')).toBeNull();
    });
});

describe('unresolvedTrips', () => {
    it('相手あり・対象外・どちらでもない から、どちらでもない 1 本だけ', () => {
        const a = trip('a', '1', 1, '05:00:00');
        const b = trip('b', '2', 1, '05:10:00');
        const c = trip('c', '3', 1, '05:20:00');
        const g: RevisionGroupDto = {
            tripBlockId: 'g',
            status: 'partial',
            trips: [
                {
                    previous: a,
                    current: trip('a2', '1', 1, '05:00:00'),
                    isSame: true,
                    dismissed: false,
                },
                { previous: b, current: null, isSame: null, dismissed: true },
                { previous: c, current: null, isSame: null, dismissed: false },
            ],
        };
        expect(unresolvedTrips(g)).toEqual([c]);
    });
});

describe('sameStartTrips', () => {
    const base = trip('p', '3115', 1, '07:00:00');

    it('向き・始発駅・日・時刻がすべて同じ列車だけを返す', () => {
        const hit = trip('a', '3115K', 1, '07:00:00');
        const added = [
            hit,
            trip('b', '3117', 1, '07:01:00'),
            trip('c', '3119', 2, '07:00:00'),
            { ...trip('d', '3121', 1, '07:00:00'), firstStationId: 's9' },
            { ...trip('e', '3123', 1, '07:00:00'), tripDirection: 1 },
        ];
        expect(sameStartTrips(base, added)).toEqual([hit]);
    });

    it('時刻の無い列車どうしは、同じとみなさない', () => {
        expect(
            sameStartTrips(trip('p', '1', null, null), [
                trip('a', '2', null, null),
            ]),
        ).toEqual([]);
    });
});
