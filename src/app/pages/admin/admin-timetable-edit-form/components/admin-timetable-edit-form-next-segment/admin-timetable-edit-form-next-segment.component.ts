import {
    ChangeDetectionStrategy,
    Component,
    computed,
    inject,
    input,
} from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { of, startWith, switchMap } from 'rxjs';
import { SpecialCalendarListState } from 'src/app/global-states/special-calendar-list.state';
import { SecondsToHhmmPipe } from 'src/app/core/pipes/seconds-to-hhmm.pipe';
import { NextSegmentCandidateDto } from 'src/app/libs/operation/usecase/dtos/next-segment-candidate.dto';
import { OperationService } from 'src/app/libs/operation/usecase/operation.service';
import { IAdminTimetableEditFormTrip } from '../../interfaces/admin-timetable-edit-form.interface';
import { isEditableSegment } from '../../utils/admin-timetable-edit-form-trip-form.util';

/** `HH:mm` を運行日の 0 時からの秒にする。4 時前は 2 日目として 86400 を足す（保存時の 2 日目判定と同じ） */
export function arrivalTimeToSeconds(time: string): number {
    const [h, m] = time.split(':').map(Number);
    return (h < 4 ? 86400 : 0) + h * 3600 + m * 60;
}

/**
 * 区間が 0 か 1 つの運番の「次の運用」。車両が運番を離れて次に入る区間を、
 * 駅・到着時刻のあとに始まる区間から選ぶ。選んだ値は tripForm の nextByOperationId に運番ごとに入れる。
 */
@Component({
    selector: 'app-admin-timetable-edit-form-next-segment',
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [MatFormFieldModule, MatSelectModule, SecondsToHhmmPipe],
    template: `
        <!-- 見出しは欄の枠に載せず上に置く。運番の名前と運転日が長くても折り返して全部見せる -->
        <div class="tw-mb-0.5 tw-break-words tw-text-xs tw-text-muted">
            次の運用（{{ operationNumber() }}）
        </div>
        <mat-form-field class="tw-w-full" subscriptSizing="dynamic">
            <mat-select
                class="focus-visible:!tw-outline-none"
                [aria-label]="
                    '次の運用（' +
                    operationNumber() +
                    '、車両が運番を離れるときのみ）'
                "
                [value]="selectedValue()"
                (selectionChange)="onSelect($event.value)"
                [canSelectNullableOptions]="true"
            >
                <mat-option [value]="null">なし</mat-option>
                @if (currentNextIsMissing()) {
                    <mat-option [value]="currentNext()">現在の設定</mat-option>
                }
                @for (c of candidates(); track c.tripOperationListId) {
                    <mat-option
                        [value]="c.tripOperationListId"
                        [disabled]="isBlocked(c)"
                    >
                        {{ c.operationNumber }}　{{
                            c.startSeconds | secondsToHhmm
                        }}{{ blockedLabel(c) }}
                    </mat-option>
                }
            </mat-select>
        </mat-form-field>
    `,
})
export class AdminTimetableEditFormNextSegmentComponent {
    readonly #operationService = inject(OperationService);
    readonly #specialList = inject(SpecialCalendarListState);

    constructor() {
        // 臨時ダイヤの一覧（取っていなければ 1 回だけ取る）。日の判定に使う
        this.#specialList.ensureLoaded();
    }

    readonly tripForm = input.required<IAdminTimetableEditFormTrip>();
    /** 次の運用を選ぶ運番（運用の id） */
    readonly operationId = input.required<string>();
    /** 欄の見出しに添える運番（例: 54） */
    readonly operationNumber = input<string>('');
    /** 候補を探すダイヤ（運番が属するダイヤ） */
    readonly calendarId = input.required<string>();
    /** 候補を探す駅（新しい運番は終着駅・途中で交代する運番はその区間の終わりの駅） */
    readonly stationId = input<string | null>(null);
    /** その駅の到着時刻（`HH:mm`） */
    readonly arrivalTime = input<string | null>(null);

    /** 選んでいる値（フォームの nextByOperationId から、この運番のぶんを読む） */
    readonly selected = toSignal(
        toObservable(this.tripForm).pipe(
            switchMap((form) =>
                form.controls.nextByOperationId.valueChanges.pipe(
                    startWith(form.controls.nextByOperationId.value),
                ),
            ),
        ),
        { initialValue: {} as Record<string, string | null> },
    );

    /** 保存されている「次の運用」（元の区間から読む。選び直しても動かない） */
    readonly currentNext = computed(
        () =>
            this.tripForm()
                .controls.tripOperationLists.value.filter(isEditableSegment)
                .find((o) => o.operationId === this.operationId())
                ?.nextTripOperationListId ?? null,
    );

    readonly selectedValue = computed(
        () => this.selected()[this.operationId()] ?? null,
    );

    onSelect(value: string | null): void {
        const control = this.tripForm().controls.nextByOperationId;
        control.markAsDirty();
        control.setValue({ ...control.value, [this.operationId()]: value });
    }

    /**
     * 候補を取る日の臨時ダイヤ。運用のダイヤが臨時ならそれ、そうでなく列車のダイヤが臨時ならそれ、
     * どちらでもなければ無し（定期の日）
     */
    readonly #asSpecial = computed(() => {
        const specialIds = new Set(
            this.#specialList.specials().map((s) => s.calendarId),
        );
        const operationCalendarId = this.calendarId();
        if (specialIds.has(operationCalendarId)) {
            return operationCalendarId;
        }
        const tripCalendarId = this.tripForm().controls.calendarId.value;
        return tripCalendarId && specialIds.has(tripCalendarId)
            ? tripCalendarId
            : undefined;
    });

    readonly candidates = toSignal(
        toObservable(
            computed(() => ({
                calendarId: this.calendarId(),
                stationId: this.stationId(),
                arrivalTime: this.arrivalTime(),
                asSpecial: this.#asSpecial(),
            })),
        ).pipe(
            switchMap(({ calendarId, stationId, arrivalTime, asSpecial }) =>
                calendarId && stationId && arrivalTime
                    ? this.#operationService.findManyNextSegmentCandidates({
                          calendarId,
                          stationId,
                          afterSeconds: arrivalTimeToSeconds(arrivalTime),
                          ...(asSpecial === undefined ? {} : { asSpecial }),
                      })
                    : of([] as NextSegmentCandidateDto[]),
            ),
        ),
        { initialValue: [] as NextSegmentCandidateDto[] },
    );

    /** 今の値が候補に無い（駅や時刻を直した等）。黙って外さず「現在の設定」で残す */
    readonly currentNextIsMissing = computed(() => {
        const current = this.currentNext();
        return (
            current !== null &&
            !this.candidates().some((c) => c.tripOperationListId === current)
        );
    });

    /** ほかの区間の次になっていて選べない（今の値と同じものは選べる） */
    isBlocked(candidate: NextSegmentCandidateDto): boolean {
        return (
            candidate.isTaken &&
            candidate.tripOperationListId !== this.currentNext()
        );
    }

    /** 選べない理由。列車の途中でつながるもの（決まり 1）は別の文言にする */
    blockedLabel(candidate: NextSegmentCandidateDto): string {
        if (!this.isBlocked(candidate)) {
            return '';
        }
        return candidate.isFixedByTripBlock
            ? '（列車の途中でつながる）'
            : '（ほかの区間の次）';
    }
}
