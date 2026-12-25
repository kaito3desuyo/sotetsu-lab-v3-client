import {
    ChangeDetectionStrategy,
    Component,
    computed,
    input,
    output,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { MatButtonModule } from '@angular/material/button';
import { RouterLink } from '@angular/router';
import { OperationSightingDetailsDto } from 'src/app/libs/operation-sighting/usecase/dtos/operation-sighting-details.dto';
import { collapseRepeated } from '../../../shared/collapse-repeated.util';
import {
    buildMonthWeeks,
    shiftMonth,
    WeekdayTone,
    weekdayTone,
} from '../../../shared/records-month.util';

const WEEKDAYS = ['日', '月', '火', '水', '木', '金', '土'];

interface CalendarEntry {
    id: string;
    /** null は編成が付いていない目撃 */
    formationNumber: string | null;
    /** 推定の運用（同日引き継ぎで写したもの）。「?」を付ける */
    inferred: boolean;
}

interface CalendarCell {
    date: string;
    day: number;
    isToday: boolean;
    /** 日曜・祝日は sunday、土曜は saturday */
    tone: WeekdayTone;
    /** 祝日名。祝日でなければ null */
    holidayName: string | null;
    /** 運行しない日 */
    isOff: boolean;
    entries: CalendarEntry[];
    /** 運行する日で目撃のある日だけリンクにする */
    link: readonly unknown[] | null;
}

/**
 * 運用 1 つの月のカレンダー。各日に、その日に充当された編成を受け持った順に並べる。
 * 運行しない日は薄くし、編成もリンクも出さない。
 */
@Component({
    selector: 'app-records-operation-calendar',
    templateUrl: './records-operation-calendar.component.html',
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [MatButtonModule, NgTemplateOutlet, RouterLink],
    host: { class: 'tw-block' },
})
export class RecordsOperationCalendarComponent {
    readonly operationNumber = input.required<string>();
    /** 'YYYY-MM' */
    readonly month = input.required<string>();
    /** 日（'YYYY-MM-DD'）ごとの目撃。無効化されたものは含めない */
    readonly sightingsByDate = input<
        Readonly<Record<string, readonly OperationSightingDetailsDto[]>>
    >({});
    /** 日（'YYYY-MM-DD'）ごとの運行の有無。無い日は運行する日として扱う */
    readonly serviceDays = input<Readonly<Record<string, boolean>>>({});
    /** 今日（4 時区切り）の鉄道日 */
    readonly today = input<string | null>(null);
    /** 日（'YYYY-MM-DD'）ごとの祝日名 */
    readonly holidays = input<Readonly<Record<string, string>>>({});
    readonly canGoPrev = input(false);
    /** 今の月より先へは進めない */
    readonly canGoNext = input(false);
    /** false なら月の移動だけを出す（その月に番号が無いときの空の表示で使う） */
    readonly showGrid = input(true);

    readonly shift = output<-1 | 1>();

    protected readonly weekdays = WEEKDAYS.map((label, index) => ({
        label,
        tone: weekdayTone(index, false),
    }));

    protected readonly monthLabels = computed(() => {
        const [year, month] = this.month().split('-');
        return {
            prev: `${Number(shiftMonth(this.month(), -1).slice(5))}月`,
            current: `${year}年${Number(month)}月`,
            next: `${Number(shiftMonth(this.month(), 1).slice(5))}月`,
        };
    });

    protected readonly weeks = computed((): (CalendarCell | null)[][] => {
        const byDate = this.sightingsByDate();
        const serviceDays = this.serviceDays();
        const operationNumber = this.operationNumber();
        return buildMonthWeeks(this.month()).map((week) =>
            week.map((date, column) => {
                if (!date) return null;
                const isOff = serviceDays[date] === false;
                const entries = isOff
                    ? []
                    : collapseRepeated(
                          (byDate[date] ?? []).map((s) => ({
                              id: s.operationSightingId,
                              // 編成が付いていない目撃は、番号を出さず「不明」と書く
                              formationNumber:
                                  s.formation?.formationNumber ?? null,
                              inferred: !!s.sightedAsOperation,
                          })),
                          // 途中入出庫の写しで同じ編成が続くときは 1 つにまとめる
                          (entry) => entry.formationNumber,
                      );
                const holidayName = this.holidays()[date] ?? null;
                return {
                    date,
                    tone: weekdayTone(column, holidayName !== null),
                    holidayName,
                    day: Number(date.slice(8)),
                    isToday: date === this.today(),
                    isOff,
                    entries,
                    link:
                        entries.length > 0
                            ? [
                                  '/timetable',
                                  'operation',
                                  { operation_number: operationNumber, date },
                              ]
                            : null,
                };
            }),
        );
    });
}
