import { operationTimetableLink } from 'src/app/core/utils/operation-timetable-link';
import {
    ChangeDetectionStrategy,
    Component,
    computed,
    inject,
    input,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { DateFnsPipe } from 'src/app/core/pipes/dateFns.pipe';
import { FindByIdPipe } from 'src/app/core/pipes/find-by-id.pipe';
import { MaxByPipe } from 'src/app/core/pipes/max-by.pipe';
import { MinByPipe } from 'src/app/core/pipes/min-by.pipe';
import { CalculateDayCountFromTodayPipe } from 'src/app/core/pipes/calculate-day-count-from-today.pipe';
import { AntiBracketsPipe } from 'src/app/core/pipes/anti-brackets.pipe';
import { CalendarDetailsDto } from 'src/app/libs/calendar/usecase/dtos/calendar-details.dto';
import { OperationSightingTimeCrossSectionDto } from 'src/app/libs/operation-sighting/usecase/dtos/operation-sighting-time-cross-section.dto';
import { OperationDetailsDto } from 'src/app/libs/operation/usecase/dtos/operation-details.dto';
import { StationDetailsDto } from 'src/app/libs/station/usecase/dtos/station-details.dto';
import { TripClassDetailsDto } from 'src/app/libs/trip-class/usecase/dtos/trip-class-details.dto';
import { TripWithTimesDto } from 'src/app/libs/trip/usecase/dtos/trip-details.dto';
import {
    CalendarOperationScope,
    operationNumberOfList,
    operationLinkCalendarId,
    pickCalendarModeOperationList,
} from 'src/app/shared/pick-trip-operation-list.util';
import { OperationNumberTagComponent } from 'src/app/shared/operation-number-tag/operation-number-tag.component';
import { OperationPostDialogService } from 'src/app/shared/operation-post-dialog/operation-post-dialog.service';
import { SpecialTripMarkComponent } from 'src/app/shared/special-trip-note/special-trip-mark.component';
import { SpecialTripMark } from 'src/app/shared/special-trip-note/special-trip-note.util';
import { TripLabelComponent } from 'src/app/shared/trip-label/trip-label.component';
import { TimetableStationFindLastStopStationPipe } from '../../pipes/timetable-station-find-last-stop-station.pipe';
import { TimetableStationFindOtherTripsInSameTripBlockPipe } from '../../pipes/timetable-station-find-other-trips-in-same-trip-block.pipe';
import { pageTripEdit } from 'src/app/shared/trip-edit/page-trip-edit';
import { FormationNumberLinkComponent } from 'src/app/shared/formation-number-link/formation-number-link.component';

/**
 * 駅別時刻表: 1 列車分のセル（mockup-01 準拠のカード型）。
 *
 * 表示要素（既存 timetable-station-table のロジックを踏襲。UI 構造のみ作り直す）:
 * 左の列: 分（種別色。着時刻のみの列車は下線）/ 運用番号チップ（群色・行路図リンク）/
 *         充当編成番号（showCurrentFormation() が true の時のみ。前日目撃は「?」付き）
 * 右の列: 種別バッジ・列車番号・行先 / 同一 tripBlock 内でこの先に走る列車
 *         （種別変更・直通。種別・列番・発駅 → 着駅。前の区間は出さない）
 */
@Component({
    // 一覧の li にするため、要素の名前でなく li の属性で受ける（li を 1 つ足さずに済む）
    // eslint-disable-next-line @angular-eslint/component-selector
    selector: 'li[app-timetable-station-trip-cell]',
    templateUrl: './timetable-station-trip-cell.component.html',
    styleUrl: './timetable-station-trip-cell.component.scss',
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        FormationNumberLinkComponent,
        MatButtonModule,
        MatIconModule,
        FindByIdPipe,
        MaxByPipe,
        MinByPipe,
        CalculateDayCountFromTodayPipe,
        AntiBracketsPipe,
        DateFnsPipe,
        OperationNumberTagComponent,
        SpecialTripMarkComponent,
        TimetableStationFindLastStopStationPipe,
        TimetableStationFindOtherTripsInSameTripBlockPipe,
        TripLabelComponent,
    ],
})
export class TimetableStationTripCellComponent {
    protected readonly pageTripEdit = pageTripEdit;
    /** 運用番号のチップから、見ているダイヤの運用別時刻表へ */
    protected readonly operationTimetableLink = operationTimetableLink;
    readonly #operationPostDialog = inject(OperationPostDialogService);

    readonly trip = input.required<TripWithTimesDto>();
    readonly calendarId = input.required<CalendarDetailsDto['calendarId']>();
    /** 見ている臨時ダイヤ S（無ければ null）。運用番号のリンクを親の定期と S の組にする */
    readonly specialId = input<string | null>(null);
    readonly stationId = input.required<StationDetailsDto['stationId']>();
    readonly tripClasses = input.required<TripClassDetailsDto[]>();
    readonly stations = input.required<StationDetailsDto[]>();
    readonly operations = input.required<OperationDetailsDto[]>();
    /** 列車ごとに運用の行を選ぶ範囲（開いたダイヤと臨時ダイヤの運用）。無いときは先頭の行 */
    readonly operationScope = input<CalendarOperationScope | null>(null);

    /** 列車番号から全線時刻表の 1 本を開くリンク。臨時ダイヤ S を選んでいれば引き継ぐ */
    protected allLineLink(
        trip: Pick<TripWithTimesDto, 'tripDirection' | 'tripBlockId'>,
    ): readonly unknown[] {
        const specialId = this.specialId();
        return [
            '/timetable',
            'all-line',
            {
                calendar_id: this.calendarId(),
                ...(specialId ? { special_id: specialId } : {}),
                trip_direction: trip.tripDirection,
                trip_block_id: trip.tripBlockId,
            },
        ];
    }

    /**
     * 運用番号のリンクが指すダイヤ。定期ダイヤを見ているときは臨時の列車はその臨時、
     * 臨時ダイヤ S を選んでいるときは列車のダイヤにかかわらず親の定期と S の組
     */
    protected readonly operationLinkAt = computed(() => {
        const specialId = this.specialId();
        return specialId
            ? { calendarId: this.calendarId(), specialId }
            : {
                  calendarId: operationLinkCalendarId(
                      this.trip(),
                      this.operationScope(),
                      this.calendarId(),
                  ),
                  specialId: null,
              };
    });

    /**
     * 運用番号。列車のダイヤに合う運用の行から、番号を引く（臨時ダイヤの運用は範囲の運用から）。
     * 引けなければ undefined（「undefined」という文字は出さない）
     */
    protected readonly tripOperationNumber = computed(() => {
        const list = pickCalendarModeOperationList(
            this.trip(),
            this.operationScope(),
        );
        if (!list) return undefined;
        return (
            this.operations().find((o) => o.operationId === list.operationId)
                ?.operationNumber ??
            operationNumberOfList(list, this.operationScope())
        );
    });
    /**
     * G1: operationNumber をキーにした Record（stores/timetable-station.store.ts 参照）。
     */
    readonly operationSightingTimeCrossSections =
        input.required<Record<string, OperationSightingTimeCrossSectionDto>>();

    /**
     * B7: 過去ダイヤ表示時は false になり、充当編成（6）自体を描画しない。
     */
    readonly showCurrentFormation = input.required<boolean>();

    /** 印（臨時の列車の ◆ と、臨時の日に運休する列車の ◇）。定期の列車は無し */
    readonly specialMark = input<SpecialTripMark>();

    /** 運用番号だけ埋めた投稿ダイアログを開く（M30） */
    openPost(operationNumber: string): void {
        this.#operationPostDialog.open('timetable_station', {
            operationNumber,
        });
    }
}
