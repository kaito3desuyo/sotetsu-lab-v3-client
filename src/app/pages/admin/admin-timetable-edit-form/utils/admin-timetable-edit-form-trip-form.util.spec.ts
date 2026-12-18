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
                operationId: '',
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
                operationId: 'op-12',
            }),
        );
    });

    it('運用番号を入れるのは更新のときだけ', () => {
        const form = buildTripFormGroup({
            ...base,
            mode: EAdminTimetableEditFormMode.COPY,
            trip,
        });

        expect(form.getRawValue().operationId).toBe('');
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

            expect(form.controls.operationId.value).toBe('op-regular');
            expect(form.controls.operationId.disabled).toBe(false);
            expect(form.controls.nextTripOperationListId.value).toBe(
                'next-regular',
            );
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

            expect(form.controls.operationId.value).toBe('');
            expect(form.controls.operationId.disabled).toBe(false);
        });

        it('扱える運用の指定が無ければ、今までどおり 2 つ以上で欄を止める', () => {
            const form = buildTripFormGroup({
                ...base,
                mode: EAdminTimetableEditFormMode.UPDATE,
                trip: mixed,
            });

            expect(form.controls.operationId.disabled).toBe(true);
        });
    });
});
