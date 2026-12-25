import { FormArray, FormControl, FormGroup } from '@angular/forms';
import { ETripDirection } from 'src/app/libs/trip/usecase/enums/trip.enum';
import { TripClassDetailsDto } from 'src/app/libs/trip-class/usecase/dtos/trip-class-details.dto';
import { EAdminTimetableEditFormStopType } from '../enums/admin-timetable-edit-form.enum';

export type IAdminTimetableEditForm = FormGroup<{
    trips: FormArray<IAdminTimetableEditFormTrip>;
}>;

export type IAdminTimetableEditFormTrip = FormGroup<{
    tripId: FormControl<string | null>;
    serviceId: FormControl<string>;
    tripNumber: FormControl<string>;
    tripClassId: FormControl<string>;
    tripName: FormControl<string | null>;
    tripDirection: FormControl<ETripDirection>;
    tripBlockId: FormControl<string | null>;
    depotIn: FormControl<boolean>;
    depotOut: FormControl<boolean>;
    calendarId: FormControl<string | null>;
    times: FormArray<IAdminTimetableEditFormTripTime>;
    /** 選んだ運番（運用の id）。選択肢にある運番だけを入れる */
    operationIds: FormControl<string[]>;
    /** 運番ごとの「次の運用」（区間の id）。区間が 1 つの運番だけ入れる */
    nextByOperationId: FormControl<Record<string, string | null>>;
    tripOperationLists: FormControl<IAdminTimetableEditFormOriginalSegment[]>;
}>;

/** 編集前の運用区間（表示しない。保存で id とつながりを送り返す） */
export interface IAdminTimetableEditFormOriginalSegment {
    id?: string;
    operationId: string;
    startStationId?: string;
    endStationId?: string;
    nextTripOperationListId?: string | null;
    /** false なら、開いたダイヤの運用ではない割り当て。運番の欄では扱わず、保存でそのまま送り返す（無ければ扱う） */
    editable?: boolean;
    /**
     * 列車の始発から終着までの区間か（読み込んだときの駅で決める）。false なら途中で交代する区間で、
     * 保存でも駅を変えない。無い（古い下書き）ときは、扱える区間が 1 つだけなら始発から終着とみなす
     */
    spansTrip?: boolean;
}

/** 1 列車ぶんのフォームの値（下書きに保存する形） */
export type IAdminTimetableEditFormTripValue = ReturnType<
    IAdminTimetableEditFormTrip['getRawValue']
>;

export type IAdminTimetableEditFormTripTime = FormGroup<{
    timeId: FormControl<string | null>;
    tripId: FormControl<string | null>;
    stationId: FormControl<string>;
    stopId: FormControl<string | null>;
    stopType: FormControl<EAdminTimetableEditFormStopType>;
    arrivalTime: FormControl<string | null>;
    departureTime: FormControl<string | null>;
}>;

export type AdminTimetableEditFormTimeField = 'arrivalTime' | 'departureTime';

/** 格子の判定に使う 1 駅ぶんの値（times の getRawValue() と同じ形） */
export interface IAdminTimetableEditFormTimeValue {
    stopType: EAdminTimetableEditFormStopType;
    arrivalTime: string | null;
    departureTime: string | null;
}

/** 前の駅より早い時刻。index / prevIndex は times（= 全駅）の位置 */
export interface IAdminTimetableEditFormTimeOrderError {
    index: number;
    field: AdminTimetableEditFormTimeField;
    time: string;
    prevIndex: number;
    prevTime: string;
}

/** 路線をたどれない隣り合う 2 駅。index / prevIndex は times（= 全駅）の位置 */
export interface IAdminTimetableEditFormRouteError {
    index: number;
    prevIndex: number;
}

export interface IAdminTimetableEditFormGridTimeCell {
    /**
     * 表示する 'HH:mm'。灰色のセルは null（空文字と分けておくと、打った直後に
     * 灰色へ戻ったときも [value] が変わったと見なされて入力欄が空に戻る）
     */
    value: string | null;
    /** 始発の着・終着の発。打てない */
    disabled: boolean;
    /** 灰色の地。disabled か ‖ の駅（‖ は打てて、打つと停になる） */
    muted: boolean;
    error: boolean;
    label: string;
}

export interface IAdminTimetableEditFormGridCell {
    /** times（= 全駅）の位置 */
    timeIndex: number;
    stopType: EAdminTimetableEditFormStopType;
    mark: string;
    label: string;
    /** 前後の駅と路線をたどれない（分岐をまたいでいる）。注意だけで保存は止めない */
    routeError: boolean;
    arrivalTime: IAdminTimetableEditFormGridTimeCell;
    departureTime: IAdminTimetableEditFormGridTimeCell;
}

/** 「次の運用」を選ぶ運番 1 つぶん */
export interface IAdminTimetableEditFormNextOperation {
    operationId: string;
    operationNumber: string;
    /** 運番が属するダイヤ。候補はこのダイヤの運用から探す */
    calendarId: string;
    stationId: string | null;
    arrivalTime: string | null;
}

export interface IAdminTimetableEditFormGridTripView {
    tripIndex: number;
    tripForm: IAdminTimetableEditFormTrip;
    /** 閉じた運用番号の欄に出す、選んだ運番（「54・16K(変)」） */
    operationLabel: string;
    /** operationLabel を運番ごとに分けたもの。閉じた欄で、運番の途中で折り返さないため */
    operationLabelItems: string[];
    nextOperations: IAdminTimetableEditFormNextOperation[];
    tripNumber: string;
    destination: string;
    /** 終着駅と、その到着時刻（`HH:mm`）。「次の運用」の候補を引く */
    endStationId: string | null;
    endArrivalTime: string | null;
    tripClass: TripClassDetailsDto | undefined;
    /** visibleStations と同じ並び */
    cells: IAdminTimetableEditFormGridCell[];
    messages: string[];
}
