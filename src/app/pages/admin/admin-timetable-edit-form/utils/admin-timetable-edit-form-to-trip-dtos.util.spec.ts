import { ETripDirection } from 'src/app/libs/trip/usecase/enums/trip.enum';
import {
    EAdminTimetableEditFormMode,
    EAdminTimetableEditFormStopType,
} from '../enums/admin-timetable-edit-form.enum';
import { IAdminTimetableEditFormTripValue } from '../interfaces/admin-timetable-edit-form.interface';
import { toTripDtos } from './admin-timetable-edit-form-to-trip-dtos.util';

type TimeValue = IAdminTimetableEditFormTripValue['times'][number];

const time = (
    stationId: string,
    stopType: EAdminTimetableEditFormStopType,
    arrivalTime: string | null,
    departureTime: string | null,
): TimeValue => ({
    timeId: null,
    tripId: null,
    stationId,
    stopId: null,
    stopType,
    arrivalTime,
    departureTime,
});

const trip = (
    overrides: Partial<IAdminTimetableEditFormTripValue>,
): IAdminTimetableEditFormTripValue => ({
    tripId: null,
    serviceId: 'service',
    tripNumber: '1001',
    tripClassId: 'local',
    tripName: '',
    tripDirection: ETripDirection.OUTBOUND,
    tripBlockId: null,
    depotIn: false,
    depotOut: false,
    calendarId: 'calendar',
    times: [],
    operationId: '',
    tripOperationLists: [],
    nextTripOperationListId: null,
    ...overrides,
});

const { STOP, PASS, NOT_GOING_THROUGH } = EAdminTimetableEditFormStopType;

describe('toTripDtos', () => {
    it('登録は列車・時刻の ID を持たせず、更新は持たせる', () => {
        const withIds = trip({
            tripId: 'trip-1',
            times: [
                time('a', STOP, null, '05:01'),
                time('b', STOP, '05:10', null),
            ].map((t, i) => ({ ...t, timeId: `time-${i}`, tripId: 'trip-1' })),
        });

        const [created] = toTripDtos(
            [withIds],
            EAdminTimetableEditFormMode.COPY,
        );
        const [replaced] = toTripDtos(
            [withIds],
            EAdminTimetableEditFormMode.UPDATE,
        );

        expect(created).not.toHaveProperty('tripId');
        expect(created.times[0]).not.toHaveProperty('timeId');
        expect(created).not.toHaveProperty('stopType');
        expect(replaced).toMatchObject({ tripId: 'trip-1' });
        expect(replaced.times[0]).toMatchObject({ timeId: 'time-0' });
        expect(replaced.times[0]).not.toHaveProperty('stopType');
        expect(replaced.times[0]).not.toHaveProperty('tripId');
    });

    it('列車番号が空なら「不明」にする', () => {
        const [dto] = toTripDtos(
            [trip({ tripNumber: '' })],
            EAdminTimetableEditFormMode.ADD,
        );

        expect(dto.tripNumber).toBe('不明');
    });

    it('経由しない駅を除き、始発の着と終着の発を落として停車順を振る', () => {
        const [dto] = toTripDtos(
            [
                trip({
                    times: [
                        time('a', STOP, '05:00', '05:01'),
                        time('b', NOT_GOING_THROUGH, null, null),
                        time('c', PASS, null, '05:05'),
                        time('d', STOP, '05:10', '05:11'),
                    ],
                }),
            ],
            EAdminTimetableEditFormMode.ADD,
        );

        expect(dto.times).toEqual([
            expect.objectContaining({
                stationId: 'a',
                stopSequence: 1,
                pickupType: 0,
                dropoffType: 1,
                arrivalDays: null,
                arrivalTime: null,
                departureDays: 1,
                departureTime: '05:01',
            }),
            expect.objectContaining({
                stationId: 'c',
                stopSequence: 2,
                pickupType: 1,
                dropoffType: 1,
                arrivalTime: null,
                departureTime: '05:05',
            }),
            expect.objectContaining({
                stationId: 'd',
                stopSequence: 3,
                pickupType: 1,
                dropoffType: 0,
                arrivalDays: 1,
                arrivalTime: '05:10',
                departureDays: null,
                departureTime: null,
            }),
        ]);
    });

    it('4 時より前の時刻は翌日（2 日目）とする', () => {
        const [dto] = toTripDtos(
            [
                trip({
                    times: [
                        time('a', STOP, null, '23:50'),
                        time('b', STOP, '00:10', null),
                    ],
                }),
            ],
            EAdminTimetableEditFormMode.ADD,
        );

        expect(dto.times[0].departureDays).toBe(1);
        expect(dto.times[1].arrivalDays).toBe(2);
    });

    it('運用を選んでいれば、最初と最後の駅で運用に付ける', () => {
        const [withOperation, withoutOperation] = toTripDtos(
            [
                trip({
                    operationId: 'op-12',
                    times: [
                        time('a', STOP, null, '05:01'),
                        time('b', STOP, '05:10', null),
                    ],
                }),
                trip({}),
            ],
            EAdminTimetableEditFormMode.ADD,
        );

        expect(withOperation.tripOperationLists).toEqual([
            expect.objectContaining({
                operationId: 'op-12',
                startStationId: 'a',
                endStationId: 'b',
            }),
        ]);
        expect(withoutOperation.tripOperationLists).toEqual([]);
    });
});

describe('区間の送り返し', () => {
    const buildDtos = (overrides: Partial<IAdminTimetableEditFormTripValue>) =>
        toTripDtos(
            [
                trip({
                    times: [
                        time('a', STOP, null, '05:01'),
                        time('b', STOP, '05:10', null),
                    ],
                    ...overrides,
                }),
            ],
            EAdminTimetableEditFormMode.UPDATE,
        );

    it('区間が 1 つの列車は id と次の運用を送り返す', () => {
        const dtos = buildDtos({
            operationId: 'op-11K',
            tripOperationLists: [
                {
                    id: 'seg-1',
                    operationId: 'op-11K',
                    nextTripOperationListId: 'seg-9',
                },
            ],
            nextTripOperationListId: 'seg-9',
        });

        expect(dtos[0].tripOperationLists).toEqual([
            expect.objectContaining({
                id: 'seg-1',
                operationId: 'op-11K',
                nextTripOperationListId: 'seg-9',
            }),
        ]);
    });

    it('運番を変えても id は残す', () => {
        const dtos = buildDtos({
            operationId: 'op-12K',
            tripOperationLists: [
                {
                    id: 'seg-1',
                    operationId: 'op-11K',
                    nextTripOperationListId: null,
                },
            ],
        });

        expect(dtos[0].tripOperationLists[0]).toEqual(
            expect.objectContaining({
                id: 'seg-1',
                operationId: 'op-12K',
                nextTripOperationListId: null,
            }),
        );
    });

    it('区間が 2 つ以上の列車は区間をそのまま送り返す', () => {
        const original = [
            {
                id: 's1',
                operationId: 'op-18K',
                startStationId: 'a',
                endStationId: 'b',
                nextTripOperationListId: null,
            },
            {
                id: 's2',
                operationId: 'op-02K',
                startStationId: 'b',
                endStationId: 'c',
                nextTripOperationListId: null,
            },
        ];
        const dtos = buildDtos({
            operationId: 'op-18K',
            tripOperationLists: original,
        });

        expect(dtos[0].tripOperationLists).toEqual(
            original.map((o) => expect.objectContaining(o)),
        );
    });

    it('新しい列車（区間なし）は今どおり id なしで 1 つ作る', () => {
        const dtos = buildDtos({ operationId: 'op-11K' });

        expect(dtos[0].tripOperationLists).toEqual([
            expect.objectContaining({ operationId: 'op-11K' }),
        ]);
        expect(
            (dtos[0].tripOperationLists[0] as { id?: string }).id,
        ).toBeUndefined();
    });
});

describe('ほかのダイヤの運用の割り当ての送り返し', () => {
    const regular = {
        id: 'list-regular',
        operationId: 'op-regular',
        startStationId: 'a',
        endStationId: 'b',
        nextTripOperationListId: 'next-regular',
    };
    const special = {
        id: 'list-special',
        operationId: 'op-special',
        startStationId: 'a',
        endStationId: 'b',
        nextTripOperationListId: 'next-special',
        editable: false,
    };
    const stops = [
        time('a', STOP, null, '05:01'),
        time('b', STOP, '05:10', null),
    ];

    const lists = (
        overrides: Partial<IAdminTimetableEditFormTripValue>,
    ): {
        id?: string;
        operationId: string;
        nextTripOperationListId: unknown;
    }[] =>
        (
            toTripDtos(
                [
                    trip({
                        tripId: 'trip-1',
                        times: stops,
                        tripOperationLists: [regular, special],
                        nextTripOperationListId: 'next-regular',
                        ...overrides,
                    }),
                ],
                EAdminTimetableEditFormMode.UPDATE,
            )[0] as unknown as {
                tripOperationLists: {
                    id?: string;
                    operationId: string;
                    nextTripOperationListId: unknown;
                }[];
            }
        ).tripOperationLists;

    it('運番を変えると、開いたダイヤの割り当てだけが変わり、ほかは id とつながりごと同じ', () => {
        expect(lists({ operationId: 'op-new' })).toEqual([
            {
                id: 'list-regular',
                operationId: 'op-new',
                startStationId: 'a',
                endStationId: 'b',
                nextTripOperationListId: 'next-regular',
            },
            {
                id: 'list-special',
                operationId: 'op-special',
                startStationId: 'a',
                endStationId: 'b',
                nextTripOperationListId: 'next-special',
            },
        ]);
    });

    it('運番を空にすると、開いたダイヤの割り当てだけが消える', () => {
        expect(lists({ operationId: '' }).map((o) => o.id)).toEqual([
            'list-special',
        ]);
    });

    it('開いたダイヤの割り当てが無い列車に運番を入れると、新しく足してほかは残す', () => {
        const result = lists({
            tripOperationLists: [special],
            operationId: 'op-new',
            nextTripOperationListId: null,
        });

        expect(result.map((o) => [o.id, o.operationId])).toEqual([
            [undefined, 'op-new'],
            ['list-special', 'op-special'],
        ]);
    });
});
