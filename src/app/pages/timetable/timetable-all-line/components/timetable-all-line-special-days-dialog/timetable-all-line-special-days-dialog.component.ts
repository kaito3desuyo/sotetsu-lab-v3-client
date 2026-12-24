import { BreakpointObserver } from '@angular/cdk/layout';
import {
    ChangeDetectionStrategy,
    Component,
    computed,
    inject,
    signal,
} from '@angular/core';
import {
    takeUntilDestroyed,
    toObservable,
    toSignal,
} from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { catchError, filter, map, of, switchMap } from 'rxjs';
import { buildHolidayNames } from 'src/app/core/utils/holiday-names.util';
import { CalendarDateService } from 'src/app/libs/calendar/usecase/calendar-date.service';
import { CalendarDateDetailsDto } from 'src/app/libs/calendar/usecase/dtos/calendar-date-details.dto';
import {
    buildMonthWeeks,
    monthPeriod,
} from 'src/app/pages/records/shared/records-month.util';
import {
    SpecialTripDetail,
    specialTripMarkSymbol,
} from 'src/app/shared/special-trip-note/special-trip-note.util';
import { TripClassChipComponent } from 'src/app/shared/trip-class-chip/trip-class-chip.component';
import { TripClassShortNamePipe } from 'src/app/core/pipes/trip-class-short-name.pipe';
import {
    buildRunDayMonths,
    initialMonthIndex,
} from './utils/run-day-months.util';

export interface TimetableAllLineSpecialDaysDialogData {
    tripNumber: string;
    tripClass?: { tripClassName: string; tripClassColor?: string | null };
    /** 始発駅と、始発時刻（「04:39」。管理の列車の一覧と同じ書き方） */
    origin: { stationName: string; time: string };
    /** 終着駅と、終着時刻（「05:15」） */
    destination: { stationName: string; time: string };
    detail: SpecialTripDetail;
    /** 今日（4 時区切りの鉄道日）'YYYY-MM-DD' */
    today: string;
}

const WEEKDAYS = ['日', '月', '火', '水', '木', '金', '土'];
/** 暦の日の色。日曜と祝日は赤、土曜は青、ほかは本文の色 */
function dayTone(
    column: number,
    isHoliday: boolean,
): 'sunday' | 'saturday' | 'weekday' {
    if (column === 0 || isHoliday) return 'sunday';
    return column === 6 ? 'saturday' : 'weekday';
}

/** 月の週ごとの日付を日曜始まりで返す（records の月曜始まりの週を 1 日ずらす） */
function buildSundayWeeks(month: string): (string | null)[][] {
    const cells = buildMonthWeeks(month).flat();
    // 月曜始まりの先頭の空きから 1 日ぶん前へ詰める: 日曜始まりでは日曜が先頭
    const leading = cells.findIndex((cell) => cell !== null);
    const days = cells.filter((cell): cell is string => cell !== null);
    const sundayLeading = (leading + 1) % 7;
    const padded: (string | null)[] = [
        ...Array.from({ length: sundayLeading }, (): null => null),
        ...days,
    ];
    while (padded.length % 7 !== 0) padded.push(null);
    const weeks: (string | null)[][] = [];
    for (let i = 0; i < padded.length; i += 7)
        weeks.push(padded.slice(i, i + 7));
    return weeks;
}

const WIDE_QUERY = '(min-width: 600px)';
/** 運休日の斜線（紺の細い線） */
const HATCH =
    'repeating-linear-gradient(135deg, color-mix(in srgb, var(--color-structure) 30%, transparent) 0 1px, transparent 1px 5px)';

/**
 * 全線時刻表の ◆・◇ を選択したときに開く、その列車の運転日注意のダイアログ。
 * 運転日（◆）・運休日（◇）を月の暦に描き、下に臨時ダイヤごとの日付を並べる。
 */
@Component({
    selector: 'app-timetable-all-line-special-days-dialog',
    templateUrl: './timetable-all-line-special-days-dialog.component.html',
    imports: [
        MatButtonModule,
        MatIconModule,
        TripClassChipComponent,
        TripClassShortNamePipe,
    ],
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TimetableAllLineSpecialDaysDialogComponent {
    readonly #dialogRef =
        inject<MatDialogRef<TimetableAllLineSpecialDaysDialogComponent>>(
            MatDialogRef,
        );
    readonly #calendarDateService = inject(CalendarDateService);
    readonly #breakpointObserver = inject(BreakpointObserver);
    readonly data =
        inject<TimetableAllLineSpecialDaysDialogData>(MAT_DIALOG_DATA);

    /** 日曜始まり。日曜は赤、土曜は青 */
    protected readonly weekdays = WEEKDAYS.map((label, index) => ({
        label,
        tone: dayTone(index, false),
    }));
    protected readonly hatch = HATCH;
    protected readonly dayToneClass = {
        sunday: 'tw-text-sunday',
        saturday: 'tw-text-saturday',
        weekday: 'tw-text-ink',
    } as const;
    /** 平日の曜日の見出しは減衰色 */
    protected readonly headerToneClass = {
        sunday: 'tw-text-sunday',
        saturday: 'tw-text-saturday',
        weekday: 'tw-text-muted',
    } as const;
    protected readonly symbol = specialTripMarkSymbol(this.data.detail.mark);
    /** ◆ は運転日、◇ は運休日 */
    protected readonly kind: 'run' | 'cancel' =
        this.data.detail.mark === 'special' ? 'run' : 'cancel';
    protected readonly kindLabel = this.kind === 'run' ? '運転日' : '運休日';
    /** 臨時ダイヤごとの行で、日付の後ろに置く語 */
    protected readonly entryVerb = this.kind === 'run' ? '運転' : '運休';

    readonly #dateKeys = new Set(
        this.data.detail.entries.flatMap((entry) => entry.dateKeys),
    );
    readonly #months = buildRunDayMonths([...this.#dateKeys]);

    readonly #wide = toSignal(
        this.#breakpointObserver
            .observe(WIDE_QUERY)
            .pipe(map((state) => state.matches)),
        { initialValue: this.#breakpointObserver.isMatched(WIDE_QUERY) },
    );
    protected readonly perPage = computed(() => (this.#wide() ? 3 : 1));

    readonly #requestedStart = signal(
        initialMonthIndex(this.#months, this.data.today),
    );
    /** 出している最初の月の位置。最後の組が欠けないように、末尾から数えて収まる位置までに留める */
    protected readonly start = computed(() =>
        Math.max(
            0,
            Math.min(
                this.#requestedStart(),
                this.#months.length - this.perPage(),
            ),
        ),
    );
    protected readonly visibleMonths = computed(() =>
        this.#months.slice(this.start(), this.start() + this.perPage()),
    );
    protected readonly canGoPrev = computed(() => this.start() > 0);
    protected readonly canGoNext = computed(
        () => this.start() + this.perPage() < this.#months.length,
    );
    protected readonly showNav = computed(
        () => this.#months.length > this.perPage(),
    );
    protected readonly rangeLabel = computed(() => {
        const months = this.visibleMonths();
        const first = months[0];
        const last = months[months.length - 1];
        if (!first || !last) return '';
        const label = (month: string, withYear: boolean) =>
            `${withYear ? `${month.slice(0, 4)}年` : ''}${Number(month.slice(5))}月`;
        if (first === last) return label(first, true);
        return `${label(first, true)}〜${label(last, first.slice(0, 4) !== last.slice(0, 4))}`;
    });

    /** 出している月の祝日。取れなければ空（祝日の赤を付けないだけ） */
    readonly #calendarDates = toSignal(
        toObservable(this.visibleMonths).pipe(
            filter((months) => months.length > 0),
            switchMap((months) =>
                this.#calendarDateService
                    .findMany({
                        from: monthPeriod(months[0]).from,
                        to: monthPeriod(months[months.length - 1]).to,
                    })
                    .pipe(catchError(() => of([] as CalendarDateDetailsDto[]))),
            ),
            takeUntilDestroyed(),
        ),
        { initialValue: [] as CalendarDateDetailsDto[] },
    );
    readonly #holidays = computed(() =>
        buildHolidayNames(this.#calendarDates()),
    );

    protected readonly monthViews = computed(() =>
        this.visibleMonths().map((month) => ({
            month,
            label: `${month.slice(0, 4)}年${Number(month.slice(5))}月`,
            weeks: buildSundayWeeks(month).map((week) =>
                week.map((date, column) => {
                    if (!date) return null;
                    const holidayName = this.#holidays()[date] ?? null;
                    return {
                        date,
                        day: Number(date.slice(8)),
                        tone: dayTone(column, holidayName !== null),
                        marked: this.#dateKeys.has(date),
                    };
                }),
            ),
        })),
    );

    shift(direction: -1 | 1): void {
        this.#requestedStart.set(
            Math.max(0, this.start() + direction * this.perPage()),
        );
    }

    /** 日付の欄。運転日の無い臨時は「運転日なし」 */
    protected datesOf(entry: { dates: string }): string {
        return entry.dates === '' ? '運転日なし' : entry.dates;
    }

    close(): void {
        this.#dialogRef.close();
    }
}
