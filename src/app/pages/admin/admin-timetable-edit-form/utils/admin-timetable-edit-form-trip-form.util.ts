import { FormBuilder, Validators } from '@angular/forms';
import { format, parse } from 'date-fns';
import { StationDetailsDto } from 'src/app/libs/station/usecase/dtos/station-details.dto';
import { TimeDetailsDto } from 'src/app/libs/trip/usecase/dtos/time-details.dto';
import { TripDetailsDto } from 'src/app/libs/trip/usecase/dtos/trip-details.dto';
import { ETripDirection } from 'src/app/libs/trip/usecase/enums/trip.enum';
import {
    EAdminTimetableEditFormMode,
    EAdminTimetableEditFormStopType,
} from '../enums/admin-timetable-edit-form.enum';
import {
    IAdminTimetableEditFormOriginalSegment,
    IAdminTimetableEditFormTrip,
    IAdminTimetableEditFormTripTime,
} from '../interfaces/admin-timetable-edit-form.interface';
import { AdminTimetableEditFormValidator } from '../validators/admin-timetable-edit-form.validator';

/**
 * 1 列車ぶんのフォームを作る。列車があればその値で埋め（運用番号は更新のときだけ）、
 * 無ければ全駅「経由しない」の空の列車にする。times は stations と同じ並び。
 */
export function buildTripFormGroup({
    fb,
    stations,
    serviceId,
    calendarId,
    tripDirection,
    mode,
    trip,
    editableOperationIds,
}: {
    fb: FormBuilder;
    stations: readonly StationDetailsDto[];
    serviceId: string;
    calendarId: string;
    tripDirection: ETripDirection | null;
    mode: EAdminTimetableEditFormMode;
    trip?: TripDetailsDto;
    /** 運番の欄で扱える運用の id（開いたダイヤの運用）。無ければ、どの割り当ても扱う */
    editableOperationIds?: ReadonlySet<string>;
}): IAdminTimetableEditFormTrip {
    if (trip) {
        const segments = (
            mode === EAdminTimetableEditFormMode.UPDATE
                ? (trip.tripOperationLists ?? []).map((o) => ({
                      id: o.tripOperationListId,
                      operationId: o.operationId ?? '',
                      startStationId: o.startStationId,
                      endStationId: o.endStationId,
                      nextTripOperationListId:
                          o.nextTripOperationListId ?? null,
                      ...(editableOperationIds &&
                      !editableOperationIds.has(o.operationId ?? '')
                          ? { editable: false }
                          : {}),
                  }))
                : []
        ) as IAdminTimetableEditFormOriginalSegment[];
        const editableSegments = segments.filter(isEditableSegment);
        return fb.group({
            tripId: [trip.tripId],
            serviceId: [serviceId, [Validators.required]],
            tripNumber: [trip.tripNumber, []],
            tripClassId: [trip.tripClassId, [Validators.required]],
            tripName: [''],
            tripDirection: [tripDirection, [Validators.required]],
            tripBlockId: [trip.tripBlockId],
            depotIn: [trip.depotIn],
            depotOut: [trip.depotOut],
            calendarId: [calendarId, [Validators.required]],
            times: fb.array(
                stations.map((station) =>
                    buildTripTimeFormGroup({
                        fb,
                        station,
                        time: trip.times?.find(
                            (o) => o.stationId === station.stationId,
                        ),
                    }),
                ),
                [
                    AdminTimetableEditFormValidator.stopsStationCountShouldBeGreaterAndEqualThanTwo,
                    AdminTimetableEditFormValidator.stopTimesShouldBeLaterThanPrevStopTimes,
                ],
            ),
            operationId: [
                {
                    value: editableSegments[0]?.operationId ?? '',
                    // 区間が 2 つ以上の列車は、ここでは運番を変えない（区間を潰さない）
                    disabled: editableSegments.length > 1,
                },
            ],
            /** 元の区間（表示しない）。保存で id とつながりを送り返すため */
            tripOperationLists: [segments],
            nextTripOperationListId: [
                (editableSegments.length === 1
                    ? (editableSegments[0].nextTripOperationListId ?? null)
                    : null) as string | null,
            ],
        }) as IAdminTimetableEditFormTrip;
    }

    return fb.group({
        tripId: [null],
        serviceId: [serviceId, [Validators.required]],
        tripNumber: ['', []],
        tripClassId: ['', [Validators.required]],
        tripName: [''],
        tripDirection: [tripDirection, [Validators.required]],
        tripBlockId: [null],
        depotIn: [false],
        depotOut: [false],
        calendarId: [calendarId, [Validators.required]],
        times: fb.array(
            stations.map((station) => buildTripTimeFormGroup({ fb, station })),
            [
                AdminTimetableEditFormValidator.stopsStationCountShouldBeGreaterAndEqualThanTwo,
                AdminTimetableEditFormValidator.stopTimesShouldBeLaterThanPrevStopTimes,
            ],
        ),
        operationId: [''],
        tripOperationLists: [[] as IAdminTimetableEditFormOriginalSegment[]],
        nextTripOperationListId: [null as string | null],
    }) as IAdminTimetableEditFormTrip;
}

/** 1 駅ぶんの時刻のフォーム。乗降とも扱わない駅は通過、時刻は `HH:mm` にする */
function buildTripTimeFormGroup({
    fb,
    station,
    time,
}: {
    fb: FormBuilder;
    station: StationDetailsDto;
    time?: TimeDetailsDto;
}): IAdminTimetableEditFormTripTime {
    if (time) {
        return fb.group({
            timeId: [time.timeId],
            tripId: [time.tripId],
            stationId: [station.stationId, [Validators.required]],
            stopId: [time.stopId],
            stopType: [
                (time.pickupType === 1 && time.dropoffType === 1
                    ? EAdminTimetableEditFormStopType.PASS
                    : EAdminTimetableEditFormStopType.STOP) as EAdminTimetableEditFormStopType,
            ],
            arrivalTime: [
                time.arrivalTime
                    ? format(
                          parse(time.arrivalTime, 'HH:mm:ss', new Date()),
                          'HH:mm',
                      )
                    : null,
            ],
            departureTime: [
                time.departureTime
                    ? format(
                          parse(time.departureTime, 'HH:mm:ss', new Date()),
                          'HH:mm',
                      )
                    : null,
            ],
        }) as IAdminTimetableEditFormTripTime;
    }

    return fb.group({
        timeId: [null as string | null],
        tripId: [null as string | null],
        stationId: [station.stationId, [Validators.required]],
        stopId: [null as string | null],
        stopType: [
            EAdminTimetableEditFormStopType.NOT_GOING_THROUGH as EAdminTimetableEditFormStopType,
        ],
        arrivalTime: [null as string | null],
        departureTime: [null as string | null],
    }) as IAdminTimetableEditFormTripTime;
}

/** 運番の欄と保存で扱う割り当てか（開いたダイヤの運用のもの） */
export function isEditableSegment(
    segment: IAdminTimetableEditFormOriginalSegment,
): boolean {
    return segment.editable !== false;
}
