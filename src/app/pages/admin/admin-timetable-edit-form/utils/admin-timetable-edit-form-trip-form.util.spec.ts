import { FormBuilder, Validators } from '@angular/forms';
import { StationDetailsDto } from 'src/app/libs/station/usecase/dtos/station-details.dto';
import { TripDetailsDto } from 'src/app/libs/trip/usecase/dtos/trip-details.dto';
import { ETripDirection } from 'src/app/libs/trip/usecase/enums/trip.enum';
import {
    EAdminTimetableEditFormMode,
    EAdminTimetableEditFormStopType,
} from '../enums/admin-timetable-edit-form.enum';
import { buildTripFormGroup } from './admin-timetable-edit-form-trip-form.util';

const stations = ['a', 'b', 'c'].map(
    (stationId) => ({ stationId }) as StationDetailsDto,
);

const base = {
    fb: new FormBuilder(),
    stations,
    serviceId: 'service',
    calendarId: 'calendar',
    tripDirection: ETripDirection.INBOUND,
};

const trip = {
    tripId: 'trip-1',
    tripNumber: '1001',
    tripClassId: 'local',
    tripBlockId: 'block-1',
    depotIn: true,
    depotOut: false,
    times: [
        {
            timeId: 'time-a',
            tripId: 'trip-1',
            stationId: 'a',
            stopId: 'stop-a',
            pickupType: 0,
            dropoffType: 1,
            departureTime: '05:01:00',
        },
        {
            timeId: 'time-c',
            tripId: 'trip-1',
            stationId: 'c',
            stopId: 'stop-c',
            pickupType: 1,
            dropoffType: 1,
            departureTime: '05:10:00',
        },
    ],
    tripOperationLists: [{ operationId: 'op-12' }],
} as TripDetailsDto;

describe('buildTripFormGroup', () => {
    it('列車が無ければ、全駅「経由しない」の空の列車にする', () => {
        const form = buildTripFormGroup({
            ...base,
            mode: EAdminTimetableEditFormMode.ADD,
        });

        expect(form.getRawValue()).toEqual(
            expect.objectContaining({
                tripId: null,
                serviceId: 'service',
                tripNumber: '',
                tripClassId: '',
                tripDirection: ETripDirection.INBOUND,
                calendarId: 'calendar',
                operationIds: [],
                nextByOperationId: {},
            }),
        );
        expect(form.getRawValue().times.map((t) => t.stopType)).toEqual([
            EAdminTimetableEditFormStopType.NOT_GOING_THROUGH,
            EAdminTimetableEditFormStopType.NOT_GOING_THROUGH,
            EAdminTimetableEditFormStopType.NOT_GOING_THROUGH,
        ]);
        expect(
            form.controls.tripClassId.hasValidator(Validators.required),
        ).toBe(true);
        expect(form.controls.times.validator).not.toBeNull();
    });

    it('列車があれば、駅ごとに時刻を HH:mm で入れ、停・通過・経由しないを分ける', () => {
        const form = buildTripFormGroup({
            ...base,
            mode: EAdminTimetableEditFormMode.UPDATE,
            trip,
        });
        const times = form.getRawValue().times;

        expect(
            times.map((t) => [t.stationId, t.stopType, t.departureTime]),
        ).toEqual([
            ['a', EAdminTimetableEditFormStopType.STOP, '05:01'],
            ['b', EAdminTimetableEditFormStopType.NOT_GOING_THROUGH, null],
            ['c', EAdminTimetableEditFormStopType.PASS, '05:10'],
        ]);
        expect(times[0]).toEqual(
            expect.objectContaining({ timeId: 'time-a', stopId: 'stop-a' }),
        );
        expect(form.getRawValue()).toEqual(
            expect.objectContaining({
                tripId: 'trip-1',
                tripBlockId: 'block-1',
                depotIn: true,
                operationIds: ['op-12'],
                nextByOperationId: { 'op-12': null },
            }),
        );
    });

    it('運番を入れるのは更新のときだけ', () => {
        const form = buildTripFormGroup({
            ...base,
            mode: EAdminTimetableEditFormMode.COPY,
            trip,
        });

        expect(form.getRawValue().operationIds).toEqual([]);
    });

    describe('列車のダイヤ', () => {
        const onCancellable = {
            ...trip,
            calendarId: 'cancellable',
        } as TripDetailsDto;

        it('更新のときは、列車がもともと持つダイヤを残す（置き換えた列車を親の定期に戻さない）', () => {
            const form = buildTripFormGroup({
                ...base,
                mode: EAdminTimetableEditFormMode.UPDATE,
                trip: onCancellable,
            });

            expect(form.getRawValue().calendarId).toBe('cancellable');
        });

        it('コピーのときは、開いたダイヤに入れる', () => {
            const form = buildTripFormGroup({
                ...base,
                mode: EAdminTimetableEditFormMode.COPY,
                trip: onCancellable,
            });

            expect(form.getRawValue().calendarId).toBe('calendar');
        });

        it('新しく足す列車は、開いたダイヤに入れる', () => {
            const form = buildTripFormGroup({
                ...base,
                mode: EAdminTimetableEditFormMode.UPDATE,
            });

            expect(form.getRawValue().calendarId).toBe('calendar');
        });
    });

    describe('ほかのダイヤの運用の割り当てを持つ列車', () => {
        const mixed = {
            ...trip,
            tripOperationLists: [
                {
                    tripOperationListId: 'list-regular',
                    operationId: 'op-regular',
                    nextTripOperationListId: 'next-regular',
                },
                {
                    tripOperationListId: 'list-special',
                    operationId: 'op-special',
                    nextTripOperationListId: 'next-special',
                },
            ],
        } as TripDetailsDto;

        it('開いたダイヤの運用だけを運番の欄に入れ、欄は触れるままにする', () => {
            const form = buildTripFormGroup({
                ...base,
                mode: EAdminTimetableEditFormMode.UPDATE,
                trip: mixed,
                editableOperationIds: new Set(['op-regular']),
            });

            expect(form.controls.operationIds.value).toEqual(['op-regular']);
            expect(form.controls.operationIds.disabled).toBe(false);
            expect(form.controls.nextByOperationId.value).toEqual({
                'op-regular': 'next-regular',
            });
            expect(
                form
                    .getRawValue()
                    .tripOperationLists.map((o) => [o.id, o.editable]),
            ).toEqual([
                ['list-regular', undefined],
                ['list-special', false],
            ]);
        });

        it('開いたダイヤの運用が無ければ、運番の欄は空で触れる', () => {
            const form = buildTripFormGroup({
                ...base,
                mode: EAdminTimetableEditFormMode.UPDATE,
                trip: mixed,
                editableOperationIds: new Set(['op-other']),
            });

            expect(form.controls.operationIds.value).toEqual([]);
            expect(form.controls.operationIds.disabled).toBe(false);
        });

        it('扱える運用の指定が無ければ、どの割り当ても運番の欄に入れる', () => {
            const form = buildTripFormGroup({
                ...base,
                mode: EAdminTimetableEditFormMode.UPDATE,
                trip: mixed,
            });

            expect(form.controls.operationIds.value).toEqual([
                'op-regular',
                'op-special',
            ]);
            expect(form.controls.operationIds.disabled).toBe(false);
        });
    });

    describe('区間が複数ある列車', () => {
        const withSegments = (
            segments: Partial<
                NonNullable<TripDetailsDto['tripOperationLists']>[number]
            >[],
        ) =>
            buildTripFormGroup({
                ...base,
                mode: EAdminTimetableEditFormMode.UPDATE,
                trip: {
                    ...trip,
                    tripOperationLists: segments,
                } as TripDetailsDto,
            });

        it('途中で交代する運番も運番の欄に入る。次の運用は区間が 1 つの運番だけ持つ', () => {
            const form = withSegments([
                {
                    tripOperationListId: 's1',
                    operationId: 'op-18K',
                    startStationId: 'a',
                    endStationId: 'b',
                    nextTripOperationListId: 'n1',
                },
                {
                    tripOperationListId: 's2',
                    operationId: 'op-02K',
                    startStationId: 'b',
                    endStationId: 'c',
                    nextTripOperationListId: null,
                },
            ]);

            expect(form.controls.operationIds.value).toEqual([
                'op-18K',
                'op-02K',
            ]);
            expect(form.controls.nextByOperationId.value).toEqual({
                'op-18K': 'n1',
                'op-02K': null,
            });
            expect(
                form.getRawValue().tripOperationLists.map((o) => o.spansTrip),
            ).toEqual([false, false]);
        });

        it('同じ運番が 2 行あれば運番は 1 つにまとめ、次の運用は持たない。区間はまとめない', () => {
            const form = withSegments([
                { tripOperationListId: 's1', operationId: 'op-63K' },
                { tripOperationListId: 's2', operationId: 'op-63K' },
            ]);

            expect(form.controls.operationIds.value).toEqual(['op-63K']);
            expect(form.controls.nextByOperationId.value).toEqual({});
            expect(form.getRawValue().tripOperationLists).toHaveLength(2);
        });
    });
});
