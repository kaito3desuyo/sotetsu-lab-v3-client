import { TestBed } from '@angular/core/testing';
import { buildCalendarOperationScope } from 'src/app/shared/pick-trip-operation-list.util';
import { TimetableStationStore } from './timetable-station.store';

const trip6436 = {
    tripId: 'trip-6436',
    tripNumber: '6436',
    tripDirection: 0,
    tripBlockId: 'block-1',
    times: [
        {
            stationId: 'yokohama',
            stopSequence: 10,
            arrivalTime: '06:45:00',
            arrivalDays: 1,
        },
    ],
    tripOperationLists: [],
} as never;

const tripBlock1 = {
    tripBlockId: 'block-1',
    trips: [
        {
            tripId: 'trip-9436',
            tripNumber: '9436',
            times: [
                {
                    stationId: 'kashiwadai',
                    stopSequence: 1,
                    departureTime: '05:50:00',
                    departureDays: 1,
                },
            ],
        },
        trip6436,
    ],
} as never;

describe('TimetableStationStore', () => {
    it('timetableData の trip に tripBlock（他列車込み）が付与される', () => {
        const store = TestBed.inject(TimetableStationStore);
        store.setStationId('yokohama');
        store.setTrips([trip6436]);
        store.setTripBlocks([tripBlock1]);

        const data = store.timetableData();

        expect(data).toHaveLength(1);
        expect(data[0].hour).toBe('6');

        // 付与された tripBlock を直接見る。↪ に出すかどうか（この先の列車だけ）は
        // TimetableStationFindOtherTripsInSameTripBlockPipe の責務で、その spec で確かめる
        const trip = data[0].trips[0];
        const tripNumbers = trip.tripBlock?.trips.map((o) => o.tripNumber);

        expect(tripNumbers).toEqual(['9436', '6436']);
    });

    it('取得の世代番号は新しい取得だけが最新になる', () => {
        const store = TestBed.inject(TimetableStationStore);

        const first = store.nextFetchSeq();
        expect(store.isLatestFetch(first)).toBe(true);

        const second = store.nextFetchSeq();
        expect(store.isLatestFetch(first)).toBe(false);
        expect(store.isLatestFetch(second)).toBe(true);
    });

    it('読み込み中は enable/disable/reset で切り替わる', () => {
        const store = TestBed.inject(TimetableStationStore);
        expect(store.isLoading()).toBe(false);

        store.enableLoading();
        store.enableLoading();
        store.disableLoading();
        expect(store.isLoading()).toBe(true);

        store.resetLoading();
        expect(store.isLoading()).toBe(false);
    });

    it('operationIds は列車の運用 ID を重複なく返す', () => {
        const store = TestBed.inject(TimetableStationStore);
        store.setTrips([
            { tripOperationLists: [{ operationId: 'op-1' }] },
            { tripOperationLists: [{ operationId: 'op-1' }] },
            { tripOperationLists: [{ operationId: 'op-2' }] },
            { tripOperationLists: [] },
        ] as never);

        expect(store.operationIds()).toEqual(['op-1', 'op-2']);
    });

    it('snapshot で取り出した中身を restoreSnapshot で戻せる（条件は今のまま）', () => {
        const store = TestBed.inject(TimetableStationStore);
        store.setCalendarId('cal-1');
        store.setCalendar({ calendarId: 'cal-1' } as never);
        store.setTrips([trip6436]);
        const snapshot = store.snapshot();

        store.setCalendarId('cal-2');
        store.setCalendar(null as never);
        store.setTrips([]);
        store.restoreSnapshot(snapshot);

        expect(store.calendarId()).toBe('cal-2');
        expect(store.snapshot()).toEqual(snapshot);
    });
    describe('operationIds（充当編成を取る運用）', () => {
        const lists = (...ids: string[]) =>
            ids.map((operationId) => ({ operationId }));
        const trips = [
            // 臨時の写しが先頭にある定期の列車
            {
                tripId: 'a',
                calendarId: 'reg',
                times: [],
                tripOperationLists: lists('op-copy', 'op-reg'),
            },
            // 臨時ダイヤの列車
            {
                tripId: 'b',
                calendarId: 'sp-1',
                times: [],
                tripOperationLists: lists('op-reg', 'op-sp'),
            },
            // 運用の行が無い列車
            {
                tripId: 'c',
                calendarId: 'reg',
                times: [],
                tripOperationLists: [],
            },
        ] as never;

        it('列車のダイヤに合う運用の行から選ぶ', () => {
            const store = TestBed.inject(TimetableStationStore);
            store.setTrips(trips);
            store.setOperationScope(
                buildCalendarOperationScope(
                    'reg',
                    new Map([
                        [
                            'reg',
                            [{ operationId: 'op-reg', operationNumber: '95G' }],
                        ],
                        [
                            'sp-1',
                            [{ operationId: 'op-sp', operationNumber: '91K' }],
                        ],
                    ]),
                ),
            );

            expect(store.operationIds()).toEqual(['op-reg', 'op-sp']);
        });

        it('範囲が無ければ先頭の行', () => {
            const store = TestBed.inject(TimetableStationStore);
            store.setTrips(trips);

            expect(store.operationIds()).toEqual(['op-copy', 'op-reg']);
        });
    });

    describe('臨時ダイヤ S の日の絞り込み', () => {
        const t = (tripId: string, calendarId: string) => ({
            tripId,
            tripBlockId: `b-${tripId}`,
            calendarId,
            times: [
                {
                    stationId: 'yokohama',
                    stopSequence: 1,
                    departureTime: '06:00:00',
                    departureDays: 1,
                },
            ],
        });
        const trips = [
            t('reg', 'P'),
            t('rep', 'P'),
            t('onS', 'S'),
            t('onO', 'O'),
        ];
        const context = {
            openCalendarId: 'P',
            specials: [
                {
                    calendarId: 'S',
                    calendarName: 'S',
                    dates: '',
                    operatingDates: [],
                    replacedTripIds: ['rep'],
                },
                {
                    calendarId: 'O',
                    calendarName: 'O',
                    dates: '',
                    operatingDates: [],
                    replacedTripIds: [],
                },
            ],
            cancelDates: null,
        } as never;
        const ids = (store: InstanceType<typeof TimetableStationStore>) =>
            store.timetableData().flatMap((r) => r.trips.map((x) => x.tripId));

        it('S を選ぶと表の列車を絞り、取得の結果（trips・tripBlocks）はそのまま持つ', () => {
            const store = TestBed.inject(TimetableStationStore);
            store.setStationId('yokohama');
            store.setTrips(trips as never);
            store.setTripBlocks([]);
            store.setSpecialTripContext(context);
            expect(ids(store)).toHaveLength(4);

            store.setCalendarSelection({ calendarId: 'P', specialId: 'S' });

            expect(ids(store)).toEqual(['reg', 'onS']);
            expect(store.trips()).toHaveLength(4);
            expect(store.snapshot().trips).toHaveLength(4);

            store.setCalendarSelection({ calendarId: 'P', specialId: null });
            expect(ids(store)).toHaveLength(4);
        });

        it('文脈が無い間と、定期のときは絞らない。setCalendarId は臨時を外す', () => {
            const store = TestBed.inject(TimetableStationStore);
            store.setStationId('yokohama');
            store.setTrips(trips as never);
            store.setCalendarSelection({ calendarId: 'P', specialId: 'S' });
            expect(ids(store)).toHaveLength(4);

            store.setCalendarId('P');
            expect(store.specialId()).toBeNull();
        });

        it('運用の IDは絞ったあとの列車から取る', () => {
            const store = TestBed.inject(TimetableStationStore);
            store.setStationId('yokohama');
            store.setTrips([
                {
                    ...t('reg', 'P'),
                    tripOperationLists: [{ operationId: 'a' }],
                },
                {
                    ...t('rep', 'P'),
                    tripOperationLists: [{ operationId: 'b' }],
                },
            ] as never);
            store.setSpecialTripContext(context);
            store.setCalendarSelection({ calendarId: 'P', specialId: 'S' });

            expect(store.operationIds()).toEqual(['a']);
        });
    });
});
