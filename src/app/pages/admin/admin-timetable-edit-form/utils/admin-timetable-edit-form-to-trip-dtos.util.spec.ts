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
    operationIds: [],
    nextByOperationId: {},
    tripOperationLists: [],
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
                    operationIds: ['op-12'],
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

describe('区間の組み直し', () => {
    const stops = [
        time('a', STOP, null, '05:01'),
        time('b', STOP, '05:10', null),
        time('c', STOP, '05:20', null),
    ];
    const lists = (overrides: Partial<IAdminTimetableEditFormTripValue>) =>
        (
            toTripDtos(
                [
                    trip({
                        tripId: 'trip-1',
                        times: stops,
                        ...overrides,
                    }),
                ],
                EAdminTimetableEditFormMode.UPDATE,
            )[0] as unknown as {
                tripOperationLists: Record<string, unknown>[];
            }
        ).tripOperationLists;

    const full = {
        id: 'seg-1',
        operationId: 'op-11K',
        startStationId: 'a',
        endStationId: 'c',
        nextTripOperationListId: 'seg-9',
        spansTrip: true,
    };

    it('運番 1 本の列車で何も変えない → 区間は今と同じ（id・駅・次の運用）', () => {
        expect(
            lists({
                operationIds: ['op-11K'],
                nextByOperationId: { 'op-11K': 'seg-9' },
                tripOperationLists: [full],
            }),
        ).toEqual([
            {
                id: 'seg-1',
                operationId: 'op-11K',
                startStationId: 'a',
                endStationId: 'c',
                nextTripOperationListId: 'seg-9',
            },
        ]);
    });

    it('始発から終着までの区間は、始発・終着を直すと駅も今の始発・終着にする', () => {
        const [seg] = lists({
            times: [
                time('a', STOP, null, '05:01'),
                time('b', STOP, '05:10', null),
            ],
            operationIds: ['op-11K'],
            nextByOperationId: { 'op-11K': 'seg-9' },
            tripOperationLists: [full],
        });

        expect(seg).toMatchObject({ id: 'seg-1', endStationId: 'b' });
    });

    it('運番を 1 本足すと、足した運番の区間が始発駅から終着駅で 1 行増える', () => {
        const result = lists({
            operationIds: ['op-11K', 'op-16K'],
            nextByOperationId: { 'op-11K': 'seg-9', 'op-16K': 'seg-20' },
            tripOperationLists: [full],
        });

        expect(result).toHaveLength(2);
        expect(result[0]).toMatchObject({ id: 'seg-1' });
        expect(result[1]).toEqual({
            id: undefined,
            operationId: 'op-16K',
            startStationId: 'a',
            endStationId: 'c',
            nextTripOperationListId: 'seg-20',
        });
    });

    it('足した運番に次の運用が無ければ null', () => {
        const result = lists({
            operationIds: ['op-11K', 'op-16K'],
            nextByOperationId: { 'op-11K': 'seg-9' },
            tripOperationLists: [full],
        });

        expect(result[1]).toMatchObject({ nextTripOperationListId: null });
    });

    it('途中で交代する区間を持つ運番は、選んだままなら id・駅・次の運用を変えずに送る', () => {
        const original = [
            {
                id: 's1',
                operationId: 'op-18K',
                startStationId: 'a',
                endStationId: 'b',
                nextTripOperationListId: 'n1',
                spansTrip: false,
            },
            {
                id: 's2',
                operationId: 'op-02K',
                startStationId: 'b',
                endStationId: 'c',
                nextTripOperationListId: null,
                spansTrip: false,
            },
        ];

        expect(
            lists({
                operationIds: ['op-18K', 'op-02K'],
                nextByOperationId: { 'op-18K': 'n1', 'op-02K': null },
                tripOperationLists: original,
            }),
        ).toEqual(
            original.map(({ spansTrip: _spansTrip, ...segment }) => segment),
        );
    });

    it('同じ運番の区間が 2 行 → 選んだままなら 2 行とも変えずに送る', () => {
        const original = [
            { id: 's1', operationId: 'op-63K', nextTripOperationListId: 'n1' },
            { id: 's2', operationId: 'op-63K', nextTripOperationListId: 'n2' },
        ];

        const result = lists({
            operationIds: ['op-63K'],
            nextByOperationId: {},
            tripOperationLists: original,
        });

        expect(result.map((o) => [o.id, o.nextTripOperationListId])).toEqual([
            ['s1', 'n1'],
            ['s2', 'n2'],
        ]);
    });

    it('選択を外した運番の区間は送らない', () => {
        const result = lists({
            operationIds: ['op-11K'],
            nextByOperationId: { 'op-11K': 'seg-9' },
            tripOperationLists: [
                full,
                {
                    id: 'seg-2',
                    operationId: 'op-12K',
                    nextTripOperationListId: null,
                    spansTrip: true,
                },
            ],
        });

        expect(result.map((o) => o.id)).toEqual(['seg-1']);
    });

    it('運番を空にすると、区間は全部消える', () => {
        expect(lists({ operationIds: [], tripOperationLists: [full] })).toEqual(
            [],
        );
    });

    it('区間が 1 つの運番は、nextByOperationId の値で次の運用を上書きする', () => {
        const [seg] = lists({
            operationIds: ['op-11K'],
            nextByOperationId: { 'op-11K': null },
            tripOperationLists: [full],
        });

        expect(seg).toMatchObject({
            id: 'seg-1',
            nextTripOperationListId: null,
        });
    });

    it('区間が 2 つ以上ある運番は、nextByOperationId があっても次の運用を上書きしない', () => {
        const result = lists({
            operationIds: ['op-63K'],
            nextByOperationId: { 'op-63K': 'other' },
            tripOperationLists: [
                {
                    id: 's1',
                    operationId: 'op-63K',
                    nextTripOperationListId: 'n1',
                },
                {
                    id: 's2',
                    operationId: 'op-63K',
                    nextTripOperationListId: 'n2',
                },
            ],
        });

        expect(result.map((o) => o.nextTripOperationListId)).toEqual([
            'n1',
            'n2',
        ]);
    });

    it('新しい列車（区間なし）は id なしで 1 つ作る', () => {
        const [seg] = lists({ operationIds: ['op-11K'] });

        expect(seg).toMatchObject({ operationId: 'op-11K' });
        expect(seg['id']).toBeUndefined();
    });
});

describe('ほかのダイヤの運用の割り当ての送り返し', () => {
    const regular = {
        id: 'list-regular',
        operationId: 'op-regular',
        startStationId: 'a',
        endStationId: 'b',
        nextTripOperationListId: 'next-regular',
        spansTrip: true,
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
                        operationIds: ['op-regular'],
                        nextByOperationId: { 'op-regular': 'next-regular' },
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

    it('選択肢に無い運番の区間は、id とつながりごと同じで送り返す', () => {
        expect(lists({})).toEqual([
            {
                id: 'list-regular',
                operationId: 'op-regular',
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
        expect(
            lists({ operationIds: [], nextByOperationId: {} }).map((o) => o.id),
        ).toEqual(['list-special']);
    });

    it('開いたダイヤの割り当てが無い列車に運番を入れると、新しく足してほかは残す', () => {
        const result = lists({
            tripOperationLists: [special],
            operationIds: ['op-new'],
            nextByOperationId: {},
        });

        expect(result.map((o) => [o.id, o.operationId])).toEqual([
            [undefined, 'op-new'],
            ['list-special', 'op-special'],
        ]);
    });
});
