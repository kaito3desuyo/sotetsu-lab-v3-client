import { FormArray } from '@angular/forms';
import { format, getHours, parse } from 'date-fns';
import { CreateTripDto } from 'src/app/libs/trip/usecase/dtos/create-trip.dto';
import { ReplaceTripDto } from 'src/app/libs/trip/usecase/dtos/replace-trip.dto';
import {
    EAdminTimetableEditFormMode,
    EAdminTimetableEditFormStopType,
} from '../enums/admin-timetable-edit-form.enum';
import { isEditableSegment } from './admin-timetable-edit-form-trip-form.util';
import {
    IAdminTimetableEditFormOriginalSegment,
    IAdminTimetableEditFormTrip,
} from '../interfaces/admin-timetable-edit-form.interface';

/**
 * 列車のフォームの値を、保存する DTO にする。経由しない駅は落とし、始発の着・終着の発は
 * 持たせず、4 時より前の時刻は翌日（2 日目）とする。運用を選んだ列車は最初と最後の駅で付ける。
 */
export function toTripDtos(
    trips: FormArray<IAdminTimetableEditFormTrip>['value'],
    mode: EAdminTimetableEditFormMode,
): CreateTripDto[] | ReplaceTripDto[] {
    return trips.map((trip) => {
        const times = (trip.times ?? []).filter(
            (o) =>
                o.stopType !==
                EAdminTimetableEditFormStopType.NOT_GOING_THROUGH,
        );
        const timeDtos = times.map((time, index, arr) => {
            const arrivalTime =
                time.arrivalTime && index !== 0
                    ? parse(time.arrivalTime, 'HH:mm', new Date())
                    : null;
            const departureTime =
                time.departureTime && index !== arr.length - 1
                    ? parse(time.departureTime, 'HH:mm', new Date())
                    : null;

            return {
                timeId: time.timeId ?? undefined,
                stationId: time.stationId,
                stopId: time.stopId,
                stopSequence: index + 1,
                pickupType:
                    time.stopType === EAdminTimetableEditFormStopType.STOP &&
                    index !== arr.length - 1
                        ? 0
                        : 1,
                dropoffType:
                    time.stopType === EAdminTimetableEditFormStopType.STOP &&
                    index !== 0
                        ? 0
                        : 1,
                arrivalDays:
                    arrivalTime && index !== 0
                        ? getHours(arrivalTime) < 4
                            ? 2
                            : 1
                        : null,
                arrivalTime:
                    arrivalTime && index !== 0
                        ? format(arrivalTime, 'HH:mm')
                        : null,
                departureDays:
                    departureTime && index !== arr.length - 1
                        ? getHours(departureTime) < 4
                            ? 2
                            : 1
                        : null,
                departureTime:
                    departureTime && index !== arr.length - 1
                        ? format(departureTime, 'HH:mm')
                        : null,
            };
        });
        const tripFields = {
            serviceId: trip.serviceId,
            tripNumber: trip.tripNumber || '不明',
            tripClassId: trip.tripClassId,
            tripName: trip.tripName,
            tripDirection: trip.tripDirection,
            depotIn: trip.depotIn,
            depotOut: trip.depotOut,
            calendarId: trip.calendarId,
        };
        const tripOperationLists = buildTripOperationLists(trip, times);

        if (mode === EAdminTimetableEditFormMode.UPDATE) {
            // フォームの値は全項目が省略可能な型になる。必須の欄は検証で埋まっている
            const dto = {
                ...tripFields,
                tripId: trip.tripId ?? undefined,
                times: timeDtos,
                tripOperationLists,
            } as ReplaceTripDto;
            return dto;
        }

        // 登録・コピーは ID を持たせない（コピー元の ID がフォームに残っていても落とす）
        const dto = {
            ...tripFields,
            times: timeDtos.map(({ timeId, ...rest }) => rest),
            tripOperationLists: tripOperationLists.map(
                ({ id, ...rest }) => rest,
            ),
        } as CreateTripDto;
        return dto;
    }) as CreateTripDto[] | ReplaceTripDto[];
}

/**
 * 区間の送り返し。開いたダイヤの運用の区間が 2 つ以上なら元のまま、1 つなら id とつながりを残して
 * 運番・駅を今の値にする。ほかのダイヤの運用の区間は、id とつながりごと変えずに送り返す。
 * id を落とすと API は区間を作り直し、つながり（次の運用）が消える
 */
function buildTripOperationLists(
    trip: {
        operationId?: string;
        tripOperationLists?: IAdminTimetableEditFormOriginalSegment[];
        nextTripOperationListId?: string | null;
    },
    times: { stationId?: string }[],
) {
    const all = trip.tripOperationLists ?? [];
    const original = all.filter(isEditableSegment);
    const passThrough = all
        .filter((o) => !isEditableSegment(o))
        .map(toPassThrough);
    if (original.length > 1) {
        return [...original.map(toPassThrough), ...passThrough];
    }
    if (!trip.operationId) return passThrough;
    return [
        {
            id: original[0]?.id,
            operationId: trip.operationId,
            startStationId: times[0]?.stationId ?? null,
            endStationId: times[times.length - 1]?.stationId ?? null,
            nextTripOperationListId: trip.nextTripOperationListId ?? null,
        },
        ...passThrough,
    ];
}

function toPassThrough(o: IAdminTimetableEditFormOriginalSegment) {
    return {
        id: o.id,
        operationId: o.operationId,
        startStationId: o.startStationId,
        endStationId: o.endStationId,
        nextTripOperationListId: o.nextTripOperationListId ?? null,
    };
}
