import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { Router } from '@angular/router';
import { NotificationService } from 'src/app/core/services/notification.service';
import { RouteStationListState } from 'src/app/global-states/route-station-list.state';
import { OperationDetailsDto } from 'src/app/libs/operation/usecase/dtos/operation-details.dto';
import {
    RevisionGroupDto,
    RevisionGroupStatus,
    RevisionTripPair,
} from 'src/app/libs/trip-block/usecase/dtos/revision-comparison.dto';
import { TripBlockWithTripsDto } from 'src/app/libs/trip-block/usecase/dtos/trip-block-details.dto';
import { TripSummaryDto } from 'src/app/libs/trip-block/usecase/dtos/trip-summary.dto';
import { TimeDetailsDto } from 'src/app/libs/trip/usecase/dtos/time-details.dto';
import { TripWithTimesDto } from 'src/app/libs/trip/usecase/dtos/trip-details.dto';
import { RevisionDetail } from '../../stores/admin-revision-comparison.store';
import { RevisionRow } from '../../utils/revision-rows.util';
import { AdminRevisionComparisonDetailComponent } from './admin-revision-comparison-detail.component';

const NEW_ID = '11111111-1111-4111-8111-111111111111';
const OLD_ID = '22222222-2222-4222-8222-222222222222';
const ST_EBINA = '44444444-4444-4444-8444-444444444444';
const ST_FUTAMATA = '66666666-6666-4666-8666-666666666666';
const ST_YOKOHAMA = '55555555-5555-4555-8555-555555555555';
const OP_A = '77777777-7777-4777-8777-777777777777';
const OP_B = '88888888-8888-4888-8888-888888888888';

const OPERATIONS: OperationDetailsDto[] = [
    operation(OP_A, '11K'),
    operation(OP_B, '12K'),
];

function operation(operationId: string, operationNumber: string) {
    return {
        operationId,
        calendarId: NEW_ID,
        operationNumber,
        createdAt: '',
        updatedAt: '',
    };
}

function summary(
    tripNumber: string,
    tripBlockId: string,
    overrides: Partial<TripSummaryDto> = {},
): TripSummaryDto {
    return {
        tripId: `t-${tripNumber}`,
        tripNumber,
        tripBlockId,
        calendarId: OLD_ID,
        tripDirection: 0,
        tripClassId: 'class-1',
        tripClassName: '各停',
        tripClassColor: '#123456',
        firstStationId: ST_EBINA,
        firstDays: 1,
        firstTime: '06:05:00',
        lastStationId: ST_YOKOHAMA,
        lastDays: 1,
        lastTime: '06:39:00',
        operationIds: [],
        stationDays: null,
        stationTime: null,
        groupSize: 1,
        ...overrides,
    };
}

function pair(
    previous: TripSummaryDto,
    current: TripSummaryDto | null = null,
    options: { dismissed?: boolean; isSame?: boolean } = {},
): RevisionTripPair {
    return {
        previous,
        current,
        isSame: current === null ? null : (options.isSame ?? true),
        dismissed: options.dismissed ?? false,
    };
}

function group(
    tripBlockId: string,
    status: RevisionGroupStatus,
    trips: RevisionTripPair[],
): RevisionGroupDto {
    return { tripBlockId, status, trips };
}

function rowOf(g: RevisionGroupDto): RevisionRow {
    return { key: g.tripBlockId, status: g.status, group: g };
}

function time(
    tripId: string,
    stationId: string,
    stopSequence: number,
    arrivalTime: string | null,
    departureTime: string | null,
    overrides: Partial<TimeDetailsDto> = {},
): TimeDetailsDto {
    return {
        timeId: `${tripId}-${stopSequence}`,
        tripId,
        stationId,
        stopSequence,
        pickupType: 0,
        dropoffType: 0,
        arrivalDays: arrivalTime === null ? null : 1,
        arrivalTime,
        departureDays: departureTime === null ? null : 1,
        departureTime,
        ...overrides,
    };
}

/** 乗降とも扱わない（通過） */
const PASS = { pickupType: 1, dropoffType: 1 };

/** 海老名 発 6:05 → 二俣川 通過（時刻なし）→ 横浜 着 6:39 */
function standardTimes(tripId: string): TimeDetailsDto[] {
    return [
        time(tripId, ST_EBINA, 1, null, '06:05:00'),
        time(tripId, ST_FUTAMATA, 2, null, null, PASS),
        time(tripId, ST_YOKOHAMA, 3, '06:39:00', null),
    ];
}

function trip(
    s: TripSummaryDto,
    times: TimeDetailsDto[] = standardTimes(s.tripId),
    overrides: Partial<TripWithTimesDto> = {},
): TripWithTimesDto {
    return {
        tripId: s.tripId,
        serviceId: 'sv',
        tripNumber: s.tripNumber,
        tripClassId: s.tripClassId,
        tripName: null,
        tripDirection: s.tripDirection,
        tripBlockId: s.tripBlockId,
        depotIn: false,
        depotOut: false,
        calendarId: s.calendarId,
        createdAt: '',
        updatedAt: '',
        times,
        ...overrides,
    };
}

function block(
    tripBlockId: string,
    trips: TripWithTimesDto[],
): TripBlockWithTripsDto {
    return { tripBlockId, trips };
}

function detailOf(
    key: string,
    previous: TripBlockWithTripsDto | null,
    current: TripBlockWithTripsDto[] = [],
): RevisionDetail {
    return { key, previous, current };
}

describe('AdminRevisionComparisonDetailComponent', () => {
    let fixture: ComponentFixture<AdminRevisionComparisonDetailComponent>;
    const router = { navigate: jest.fn() };
    const notification = { open: jest.fn() };

    function setup(inputs: {
        row: RevisionRow;
        detail?: RevisionDetail | null;
        detailError?: boolean;
        disabled?: boolean;
        previousOperationNumbers?: Record<string, string>;
        addedTrips?: TripSummaryDto[];
    }): HTMLElement {
        TestBed.configureTestingModule({
            imports: [
                AdminRevisionComparisonDetailComponent,
                NoopAnimationsModule,
            ],
            providers: [
                { provide: Router, useValue: router },
                { provide: NotificationService, useValue: notification },
                {
                    provide: RouteStationListState,
                    useValue: {
                        stations: () => [
                            { stationId: ST_EBINA, stationName: '海老名' },
                            { stationId: ST_FUTAMATA, stationName: '二俣川' },
                            { stationId: ST_YOKOHAMA, stationName: '横浜' },
                        ],
                    },
                },
            ],
        });
        fixture = TestBed.createComponent(
            AdminRevisionComparisonDetailComponent,
        );
        fixture.componentRef.setInput('operations', OPERATIONS);
        fixture.componentRef.setInput('row', inputs.row);
        fixture.componentRef.setInput('detail', inputs.detail ?? null);
        fixture.componentRef.setInput(
            'detailError',
            inputs.detailError ?? false,
        );
        fixture.componentRef.setInput('disabled', inputs.disabled ?? false);
        fixture.componentRef.setInput(
            'previousOperationNumbers',
            inputs.previousOperationNumbers ?? {},
        );
        fixture.componentRef.setInput('addedTrips', inputs.addedTrips ?? []);
        fixture.detectChanges();
        return fixture.nativeElement as HTMLElement;
    }

    const all = (el: HTMLElement, id: string): HTMLElement[] =>
        Array.from(el.querySelectorAll(`[data-testid="${id}"]`));
    const one = (el: HTMLElement, id: string): HTMLElement =>
        el.querySelector(`[data-testid="${id}"]`) as HTMLElement;
    const text = (e: Element): string =>
        (e.textContent ?? '').replace(/\s+/g, ' ').trim();
    /** 要素どうしの間は空白が消えるので、いちばん内側の要素の字を空白でつなぐ */
    const words = (e: Element): string =>
        Array.from(e.querySelectorAll('*'))
            .filter((child) => child.children.length === 0)
            .map(text)
            .filter((t) => t !== '')
            .join(' ');
    const buttonIds = (el: HTMLElement): string[] =>
        [
            'comparison-same',
            'comparison-copy',
            'comparison-add',
            'comparison-dismiss',
            'comparison-restore',
            'comparison-reload',
        ].filter((id) => one(el, id) !== null);

    function detectChanges(): void {
        fixture.detectChanges();
    }

    /** 列車ごとの運用の欄を開き、運用番号を選ぶ */
    function chooseOperation(
        el: HTMLElement,
        tripId: string,
        operationNumber: string,
    ): void {
        const select = el.querySelector(
            `[data-testid="comparison-operation"][data-trip-id="${tripId}"]`,
        ) as HTMLElement;
        select.click();
        detectChanges();
        const option = Array.from(document.querySelectorAll('mat-option')).find(
            (o) => text(o) === operationNumber,
        ) as HTMLElement;
        option.click();
        detectChanges();
    }

    afterEach(() => {
        fixture.destroy();
        document
            .querySelectorAll('.cdk-overlay-container')
            .forEach((e) => (e.innerHTML = ''));
        jest.resetAllMocks();
    });

    beforeEach(() => {
        router.navigate.mockResolvedValue(true);
    });

    /** 6002・6004 の 2 本がある「未入力」の行 */
    function remainingRow(): {
        row: RevisionRow;
        detail: RevisionDetail;
    } {
        const a = summary('6002', 'gR');
        const b = summary('6004', 'gR', { tripClassName: '快速' });
        const g = group('gR', 'remaining', [pair(a), pair(b)]);
        return {
            row: rowOf(g),
            detail: detailOf('gR', block('gR', [trip(a), trip(b)])),
        };
    }

    describe('未入力', () => {
        it('「この時刻のまま入力」「直して入力」「入力しない」を出し、「列車を追加」「未入力に戻す」は出さない', () => {
            const { row, detail } = remainingRow();
            const el = setup({ row, detail });

            expect(buttonIds(el)).toEqual([
                'comparison-same',
                'comparison-copy',
                'comparison-dismiss',
            ]);
            expect(text(one(el, 'comparison-same'))).toBe('この時刻のまま入力');
            expect(text(one(el, 'comparison-copy'))).toBe('直して入力');
            expect(text(one(el, 'comparison-dismiss'))).toBe('入力しない');
        });

        it('列車ごとに、全駅（通過・時刻なしの駅も）を前のデータのとおり出す', () => {
            const { row, detail } = remainingRow();
            const el = setup({ row, detail });

            const trains = all(el, 'comparison-train');
            expect(trains).toHaveLength(2);
            const lines = Array.from(
                trains[0].querySelectorAll('[data-testid="comparison-time"]'),
            );
            expect(lines.map(words)).toEqual([
                '海老名 発 06:05',
                '二俣川 通過',
                '横浜 着 06:39',
            ]);
        });

        it('注意とボタンは、長い時刻をスクロールしなくても見えるよう、画面の下端に貼り付ける', () => {
            const { row, detail } = remainingRow();
            const el = setup({ row, detail });

            const bar = one(el, 'comparison-actions');
            expect(bar).toHaveClass('tw-sticky', 'tw-bottom-0');
            expect(bar).toContainElement(one(el, 'comparison-same'));
        });

        it('列車ごとに、番号・運用の欄・時刻の順に並べ、ボタンは全列車のあとに 1 組だけ置く', () => {
            const { row, detail } = remainingRow();
            const el = setup({ row, detail });

            const train = all(el, 'comparison-train')[0];
            const number = train.querySelector(
                '[data-testid="comparison-train-number"]',
            ) as HTMLElement;
            const field = train.querySelector(
                '[data-testid="comparison-operation"]',
            ) as HTMLElement;
            const firstTime = train.querySelector(
                '[data-testid="comparison-time"]',
            ) as HTMLElement;
            const follows = (a: Node, b: Node): boolean =>
                !!(
                    a.compareDocumentPosition(b) &
                    Node.DOCUMENT_POSITION_FOLLOWING
                );
            expect(text(number)).toContain('6002');
            expect(follows(number, field)).toBe(true);
            expect(follows(field, firstTime)).toBe(true);
            const lastTime = all(el, 'comparison-time').slice(-1)[0];
            expect(follows(lastTime, one(el, 'comparison-same'))).toBe(true);
            expect(all(el, 'comparison-same')).toHaveLength(1);
        });

        it('「この時刻のまま入力」だけが主ボタンで、「入力しない」は主ボタンに見えない', () => {
            const { row, detail } = remainingRow();
            const el = setup({ row, detail });

            expect(one(el, 'comparison-same')).toHaveClass(
                'app-button-primary',
            );
            expect(one(el, 'comparison-copy')).toHaveClass(
                'app-button-secondary',
            );
            expect(one(el, 'comparison-dismiss')).not.toHaveClass(
                'app-button-primary',
            );
            expect(el.querySelectorAll('.app-button-primary')).toHaveLength(1);
        });

        it('駅名と時刻の組は、狭い幅で折り返せる', () => {
            const { row, detail } = remainingRow();
            const el = setup({ row, detail });

            for (const line of all(el, 'comparison-time')) {
                expect(line).toHaveClass('tw-flex-wrap');
            }
        });
    });

    describe('列車 1 本の行', () => {
        function singleRemaining(): {
            row: RevisionRow;
            detail: RevisionDetail;
        } {
            const a = summary('6002', 'gS');
            const g = group('gS', 'remaining', [pair(a)]);
            return {
                row: rowOf(g),
                detail: detailOf('gS', block('gS', [trip(a)])),
            };
        }

        it('番号と種別の札は行の側にあるので、見せずに、番号は読み上げ用の見出しにする', () => {
            const { row, detail } = singleRemaining();
            const el = setup({ row, detail });

            expect(el.querySelector('app-trip-class-chip')).toBeNull();
            const number = one(el, 'comparison-train-number');
            expect(number.tagName).toBe('H3');
            expect(number).toHaveClass('tw-sr-only');
            expect(text(number)).toBe('6002');
        });

        it('運用の欄とボタンはそのまま出る', () => {
            const { row, detail } = singleRemaining();
            const el = setup({ row, detail });

            expect(all(el, 'comparison-operation')).toHaveLength(1);
            expect(buttonIds(el)).toContain('comparison-same');
        });

        it('運用の欄は、列車番号を含む名前を持つ（列車が 1 本でも 2 本以上でも）', () => {
            const one1 = singleRemaining();
            let el = setup({ row: one1.row, detail: one1.detail });
            expect(one(el, 'comparison-operation')).toHaveAttribute(
                'aria-label',
                '6002 の運用番号',
            );
            fixture.destroy();
            TestBed.resetTestingModule();

            const { row, detail } = remainingRow();
            el = setup({ row, detail });
            expect(
                all(el, 'comparison-operation').map((e) =>
                    e.getAttribute('aria-label'),
                ),
            ).toEqual(['6002 の運用番号', '6004 の運用番号']);
        });

        it('入力済みの 1 本でも、編集のボタンは残る', () => {
            const a = summary('8005', 'gC');
            const cur = summary('8005', 'cur-gC', {
                tripId: 'cur-t-8005',
                calendarId: NEW_ID,
            });
            const g = group('gC', 'same', [pair(a, cur)]);
            const el = setup({
                row: rowOf(g),
                detail: detailOf('gC', block('gC', [trip(a)]), [
                    block('cur-gC', [trip(cur)]),
                ]),
            });

            expect(el.querySelector('app-trip-class-chip')).toBeNull();
            expect(text(one(el, 'comparison-edit'))).toBe('編集');
            expect(text(one(el, 'comparison-train-number'))).toBe('8005');
        });

        it('列車が 2 本以上の行は、これまでどおり番号と種別の札を見せる', () => {
            const { row, detail } = remainingRow();
            const el = setup({ row, detail });

            for (const number of all(el, 'comparison-train-number')) {
                // 1 本の行と同じく見出しで、見た目は 16px・700
                expect(number.tagName).toBe('H3');
                expect(number).not.toHaveClass('tw-sr-only');
                expect(number).toHaveClass('tw-text-base');
                expect(number).toHaveClass('tw-font-bold');
                expect(number).toHaveClass('tw-m-0');
            }
            expect(el.querySelectorAll('app-trip-class-chip')).toHaveLength(2);
        });
    });

    describe('時刻の言葉', () => {
        function single(times: TimeDetailsDto[]): HTMLElement {
            const a = summary('6002', 'gR');
            return setup({
                row: rowOf(group('gR', 'remaining', [pair(a)])),
                detail: detailOf('gR', block('gR', [trip(a, times)])),
            });
        }

        it('乗降とも扱わない駅は「通過」、時刻も扱いも無い駅は「—」', () => {
            const el = single([
                time('t-6002', ST_EBINA, 1, null, '06:05:00'),
                time('t-6002', ST_FUTAMATA, 2, null, null, {
                    pickupType: 1,
                    dropoffType: 1,
                }),
                time('t-6002', ST_YOKOHAMA, 3, null, null),
            ]);

            expect(all(el, 'comparison-time').map(words)).toEqual([
                '海老名 発 06:05',
                '二俣川 通過',
                '横浜 —',
            ]);
        });

        it('乗車だけ・降車だけ扱わない駅と、翌日の時刻を言葉にする', () => {
            const el = single([
                time('t-6002', ST_EBINA, 1, null, '23:55:00'),
                time('t-6002', ST_FUTAMATA, 2, '23:58:00', '23:59:00', {
                    pickupType: 1,
                }),
                time('t-6002', ST_YOKOHAMA, 3, '00:03:00', '00:04:00', {
                    arrivalDays: 2,
                    departureDays: 2,
                    dropoffType: 1,
                }),
            ]);

            expect(all(el, 'comparison-time').map(words)).toEqual([
                '海老名 発 23:55',
                '二俣川 着 23:58 発 23:59 乗車なし',
                '横浜 着 翌日 00:03 発 翌日 00:04 降車なし',
            ]);
        });

        it('始発駅の「降車なし」と終着駅の「乗車なし」は、どの列車にもあるので出さない', () => {
            const el = single([
                time('t-6002', ST_EBINA, 1, null, '06:05:00', {
                    dropoffType: 1,
                }),
                time('t-6002', ST_FUTAMATA, 2, '06:10:00', '06:11:00'),
                time('t-6002', ST_YOKOHAMA, 3, '06:39:00', null, {
                    pickupType: 1,
                }),
            ]);

            expect(all(el, 'comparison-time').map(words)).toEqual([
                '海老名 発 06:05',
                '二俣川 着 06:10 発 06:11',
                '横浜 着 06:39',
            ]);
        });

        it('始発駅の「乗車なし」と終着駅の「降車なし」は出す', () => {
            const el = single([
                time('t-6002', ST_EBINA, 1, null, '06:05:00', {
                    pickupType: 1,
                }),
                time('t-6002', ST_YOKOHAMA, 2, '06:39:00', null, {
                    dropoffType: 1,
                }),
            ]);

            expect(all(el, 'comparison-time').map(words)).toEqual([
                '海老名 発 06:05 乗車なし',
                '横浜 着 06:39 降車なし',
            ]);
        });
    });

    describe('入力の前の注意', () => {
        const cautions = (el: HTMLElement): string[] =>
            all(el, 'comparison-caution').map(text);

        it('始発駅と時刻が同じ「新しい列車」があれば、二重になりうることを、ボタンの前に出す', () => {
            const { row, detail } = remainingRow();
            const el = setup({
                row,
                detail: detail,
                addedTrips: [
                    summary('6002K', 'cur-1', { calendarId: NEW_ID }),
                    summary('6102', 'cur-2', {
                        calendarId: NEW_ID,
                        firstTime: '06:06:00',
                    }),
                ],
            });

            expect(cautions(el)).toEqual([
                '6002 と始発駅・時刻が同じ 6002K が、新しいダイヤにあります。同じ列車なら、入力すると二重になります。',
                '6004 と始発駅・時刻が同じ 6002K が、新しいダイヤにあります。同じ列車なら、入力すると二重になります。',
            ]);
            expect(
                one(el, 'comparison-caution').compareDocumentPosition(
                    one(el, 'comparison-same'),
                ) & Node.DOCUMENT_POSITION_FOLLOWING,
            ).toBeTruthy();
            // 押せなくはしない。別の列車のこともあるため
            expect(one(el, 'comparison-same')).toBeEnabled();
        });

        it('当てはまる列車が無い「未入力」の行には出さない', () => {
            const { row, detail } = remainingRow();
            const el = setup({ row, detail });

            expect(cautions(el)).toEqual([]);
        });

        it('入力済みの列車がある「一部未入力」の行には、直通が分かれることを出す', () => {
            const entered = summary('7001', 'gP');
            const open = summary('7003', 'gP');
            const g = group('gP', 'partial', [
                pair(
                    entered,
                    summary('7001', 'cur-gP', { calendarId: NEW_ID }),
                ),
                pair(open),
            ]);
            const el = setup({
                row: rowOf(g),
                detail: detailOf(
                    'gP',
                    block('gP', [trip(entered), trip(open)]),
                ),
            });

            expect(cautions(el)).toEqual([
                '入力済みの列車とは別のグループになります。直通なら、入力したあとに「列車」のページでグループに追加してください。',
            ]);
        });

        it('「一部未入力」でも、ほかが対象外だけなら、直通の注意は出さない', () => {
            const dismissed = summary('7001', 'gP');
            const open = summary('7003', 'gP');
            const g = group('gP', 'partial', [
                pair(dismissed, null, { dismissed: true }),
                pair(open),
            ]);
            const el = setup({
                row: rowOf(g),
                detail: detailOf(
                    'gP',
                    block('gP', [trip(dismissed), trip(open)]),
                ),
            });

            expect(cautions(el)).toEqual([]);
        });
    });

    describe('一部未入力', () => {
        function partial(): { row: RevisionRow; detail: RevisionDetail } {
            const entered = summary('7001', 'gP');
            const open = summary('7003', 'gP');
            const dismissed = summary('7005', 'gP');
            const current = summary('7001', 'cur-gP', {
                calendarId: NEW_ID,
            });
            const g = group('gP', 'partial', [
                pair(entered, current),
                pair(open),
                pair(dismissed, null, { dismissed: true }),
            ]);
            return {
                row: rowOf(g),
                detail: detailOf(
                    'gP',
                    block('gP', [trip(entered), trip(open), trip(dismissed)]),
                    [block('cur-gP', [trip(current)])],
                ),
            };
        }

        it('残りの列車だけ時刻と運用の欄を出し、ボタンは「この時刻のまま入力」「列車を追加」「入力しない」「未入力に戻す」', () => {
            const { row, detail } = partial();
            const el = setup({ row, detail });

            expect(buttonIds(el)).toEqual([
                'comparison-same',
                'comparison-add',
                'comparison-dismiss',
                'comparison-restore',
            ]);
            expect(text(one(el, 'comparison-add'))).toBe('列車を追加');
            expect(text(one(el, 'comparison-restore'))).toBe('未入力に戻す');
            const withTimes = all(el, 'comparison-train').filter((t) =>
                t.querySelector('[data-testid="comparison-time"]'),
            );
            expect(withTimes).toHaveLength(1);
            expect(text(withTimes[0])).toContain('7003');
            expect(all(el, 'comparison-operation')).toHaveLength(1);
        });

        it('入力済みの列車は状態の 1 行と編集へのリンク、対象外の列車は「入力しない」の 1 行', () => {
            const { row, detail } = partial();
            const el = setup({ row, detail });

            const lines = all(el, 'comparison-train-line');
            expect(lines.map(words)).toEqual([
                expect.stringMatching(/^7001 .*入力済み（違いなし） 編集$/),
                expect.stringMatching(/^7005 .*入力しない$/),
            ]);
            expect(
                lines[0].querySelector('[data-testid="comparison-edit"]'),
            ).not.toBeNull();
            expect(
                lines[1].querySelector('[data-testid="comparison-edit"]'),
            ).toBeNull();
        });

        it('対象外の列車が無ければ「未入力に戻す」は出さない', () => {
            const entered = summary('7001', 'gP');
            const open = summary('7003', 'gP');
            const g = group('gP', 'partial', [
                pair(
                    entered,
                    summary('7001', 'cur-gP', { calendarId: NEW_ID }),
                ),
                pair(open),
            ]);
            const el = setup({
                row: rowOf(g),
                detail: detailOf(
                    'gP',
                    block('gP', [trip(entered), trip(open)]),
                ),
            });

            expect(buttonIds(el)).toEqual([
                'comparison-same',
                'comparison-add',
                'comparison-dismiss',
            ]);
        });

        it('入力済みで内容の違う列車の行には「入力済み（違いあり）」と出す', () => {
            const entered = summary('7001', 'gP');
            const open = summary('7003', 'gP');
            const g = group('gP', 'partial', [
                pair(
                    entered,
                    summary('7001', 'cur-gP', { calendarId: NEW_ID }),
                    {
                        isSame: false,
                    },
                ),
                pair(open),
            ]);
            const el = setup({
                row: rowOf(g),
                detail: detailOf(
                    'gP',
                    block('gP', [trip(entered), trip(open)]),
                ),
            });

            expect(words(all(el, 'comparison-train-line')[0])).toContain(
                '入力済み（違いあり）',
            );
        });
    });

    describe('入力済み（違いなし）', () => {
        it('全駅の時刻と編集へのリンクを出し、書き込みのボタンは出さない', () => {
            const a = summary('8001', 'gS');
            const cur = summary('8001', 'cur-gS', { calendarId: NEW_ID });
            const g = group('gS', 'same', [pair(a, cur)]);
            const el = setup({
                row: rowOf(g),
                detail: detailOf('gS', block('gS', [trip(a)]), [
                    block('cur-gS', [trip(cur)]),
                ]),
            });

            expect(all(el, 'comparison-time').map(words)).toEqual([
                '海老名 発 06:05',
                '二俣川 通過',
                '横浜 着 06:39',
            ]);
            expect(all(el, 'comparison-edit')).toHaveLength(1);
            expect(buttonIds(el)).toEqual([]);
        });
    });

    describe('入力済み（違いあり）', () => {
        function changed(
            currentTimes: TimeDetailsDto[],
            currentOverrides: Partial<TripWithTimesDto> = {},
        ): HTMLElement {
            const a = summary('8005', 'gC');
            const cur = summary('8005', 'cur-gC', {
                calendarId: NEW_ID,
                tripId: 'cur-t-8005',
            });
            const g = group('gC', 'changed', [pair(a, cur, { isSame: false })]);
            return setup({
                row: rowOf(g),
                detail: detailOf('gC', block('gC', [trip(a)]), [
                    block('cur-gC', [
                        trip(cur, currentTimes, currentOverrides),
                    ]),
                ]),
            });
        }

        it('前と新しい時刻を駅ごとに並べ、違う駅だけに印を付ける', () => {
            const el = changed([
                time('t-8005', ST_EBINA, 1, null, '06:05:00'),
                time('t-8005', ST_FUTAMATA, 2, null, null, PASS),
                time('t-8005', ST_YOKOHAMA, 3, '06:41:00', null),
            ]);

            const lines = all(el, 'comparison-time');
            expect(lines).toHaveLength(3);
            expect(words(lines[0])).toBe('海老名 前 発 06:05 新 発 06:05');
            expect(words(lines[2])).toContain('横浜');
            expect(words(lines[2])).toContain('前 着 06:39');
            expect(words(lines[2])).toContain('新 着 06:41');
            const marked = lines.map(
                (l) =>
                    l.querySelector('[data-testid="comparison-differs"]') !==
                    null,
            );
            expect(marked).toEqual([false, false, true]);
        });

        it('前と新を比べる行は、1 行目に駅と印、2 行目に前と新を同じ幅の 2 列で並べる', () => {
            const el = changed([
                time('t-8005', ST_EBINA, 1, null, '06:05:00'),
                time('t-8005', ST_FUTAMATA, 2, null, '06:20:00'),
                time('t-8005', ST_YOKOHAMA, 3, '06:41:00', null),
            ]);

            const lines = all(el, 'comparison-time');
            for (const line of lines) {
                expect(line).toHaveClass('tw-grid');
                expect(line).toHaveClass('tw-grid-cols-2');
                expect(line).not.toHaveClass('tw-flex');
                const cells = Array.from(line.children) as HTMLElement[];
                expect(cells).toHaveLength(3);
                // 1 つめは駅（と印）、2 つめが前、3 つめが新
                expect(words(cells[1])).toMatch(/^前 /);
                expect(words(cells[2])).toMatch(/^新 /);
                expect(cells[1]).toHaveClass('tw-min-w-0');
                expect(cells[2]).toHaveClass('tw-min-w-0');
            }
            const marked = lines[2];
            const head = marked.children[0] as HTMLElement;
            expect(
                head.querySelector('[data-testid="comparison-differs"]'),
            ).not.toBeNull();
            expect(text(head)).toContain('横浜');
            // 印が無い行でも、前と新の列は同じ位置（同じ子の並び）にある
            expect(
                lines[0].children[0].querySelector(
                    '[data-testid="comparison-differs"]',
                ),
            ).toBeNull();
        });

        it('広い幅は、前と新の列を 12rem の固定にして、駅・前・新・印を左に寄せる', () => {
            const el = changed([
                time('t-8005', ST_EBINA, 1, null, '06:05:00'),
                time('t-8005', ST_FUTAMATA, 2, null, '06:20:00'),
                time('t-8005', ST_YOKOHAMA, 3, '06:41:00', null),
            ]);

            for (const line of all(el, 'comparison-time')) {
                expect(line.className).toContain(
                    'md:tw-grid-cols-[7rem_12rem_12rem_14rem]',
                );
                expect(line.className).not.toContain('1fr');
            }
        });

        it('前・新の字と時刻は 2 つの要素で、時刻は字の横で折り返す（字だけが 1 行に残らない）', () => {
            const el = changed([
                time('t-8005', ST_EBINA, 1, null, '06:05:00'),
                time('t-8005', ST_FUTAMATA, 2, '06:20:00', '06:21:00'),
                time('t-8005', ST_YOKOHAMA, 3, '06:41:00', null),
            ]);

            for (const side of all(el, 'comparison-side')) {
                expect(side).not.toHaveClass('tw-flex-wrap');
                expect(side).toHaveClass('tw-flex-row');
                const [label, times] = Array.from(
                    side.children,
                ) as HTMLElement[];
                expect(label).toHaveClass('tw-shrink-0');
                expect(times).toHaveClass('tw-min-w-0');
                expect(times).toHaveClass('tw-flex-1');
                expect(times).toHaveClass('tw-flex-wrap');
            }
        });

        it('違う駅の印は、色のほかに読み上げられる字を持つ', () => {
            const el = changed([
                time('t-8005', ST_EBINA, 1, null, '06:06:00'),
                time('t-8005', ST_FUTAMATA, 2, null, null, PASS),
                time('t-8005', ST_YOKOHAMA, 3, '06:39:00', null),
            ]);

            const mark = one(el, 'comparison-differs');
            expect(mark).not.toBeNull();
            expect(text(mark)).toContain('違い');
            expect(mark.getAttribute('aria-hidden')).not.toBe('true');
        });

        it('片方にしか無い駅は、ない側に「なし」と出す', () => {
            const el = changed([
                time('t-8005', ST_EBINA, 1, null, '06:05:00'),
                time('t-8005', ST_YOKOHAMA, 2, '06:39:00', null),
            ]);

            const lines = all(el, 'comparison-time');
            const futamata = lines.find((l) => words(l).includes('二俣川'))!;
            expect(words(futamata)).toContain('前 通過');
            expect(words(futamata)).toContain('新 なし');
            expect(
                text(
                    futamata.querySelector(
                        '[data-testid="comparison-differs"]',
                    )!,
                ),
            ).toBe('違い：駅');
        });

        it('時刻が全部同じで種別だけ違えば、「種別」を出す', () => {
            const el = changed(standardTimes('t-8005'), {
                tripClassId: 'class-2',
            });

            expect(all(el, 'comparison-differs')).toHaveLength(0);
            expect(text(one(el, 'comparison-attribute-diffs'))).toContain(
                '種別',
            );
            expect(text(one(el, 'comparison-attribute-diffs'))).not.toContain(
                '入庫',
            );
        });

        it('入庫・出庫の違いも出す', () => {
            const el = changed(standardTimes('t-8005'), {
                depotIn: true,
                depotOut: true,
            });

            const t = text(one(el, 'comparison-attribute-diffs'));
            expect(t).toContain('入庫');
            expect(t).toContain('出庫');
        });

        /** 横浜の着・発・番線・乗降の扱いのどれか 1 つだけを変えた新しい側 */
        function onlyYokohama(
            over: Partial<TimeDetailsDto>,
            shared: Partial<TimeDetailsDto> = {},
        ): HTMLElement {
            const base = (): TimeDetailsDto[] => [
                time('t-8005', ST_EBINA, 1, null, '06:05:00'),
                time('t-8005', ST_YOKOHAMA, 2, '06:39:00', '06:40:00', {
                    stopId: 'aaaaaaaa-1111-4111-8111-111111111111',
                    ...shared,
                }),
            ];
            const a = summary('8005', 'gC');
            const cur = summary('8005', 'cur-gC', {
                calendarId: NEW_ID,
                tripId: 'cur-t-8005',
            });
            const g = group('gC', 'changed', [pair(a, cur, { isSame: false })]);
            const previous = base();
            const current = base();
            current[1] = { ...current[1], ...over };
            return setup({
                row: rowOf(g),
                detail: detailOf('gC', block('gC', [trip(a, previous)]), [
                    block('cur-gC', [trip(cur, current)]),
                ]),
            });
        }
        const sidesOf = (el: HTMLElement): [string, string] => {
            const line = all(el, 'comparison-time').find((l) =>
                words(l).includes('横浜'),
            ) as HTMLElement;
            const sides = Array.from(
                line.querySelectorAll('[data-testid="comparison-side"]'),
            );
            return [words(sides[0]), words(sides[1])];
        };

        const markOf = (el: HTMLElement): string =>
            text(
                (
                    all(el, 'comparison-time').find((l) =>
                        words(l).includes('横浜'),
                    ) as HTMLElement
                ).querySelector('[data-testid="comparison-differs"]')!,
            );

        it.each<[string, Partial<TimeDetailsDto>, string]>([
            ['着の日', { arrivalDays: 2 }, '違い：時刻'],
            ['着の時刻', { arrivalTime: '06:41:00' }, '違い：時刻'],
            ['発の日', { departureDays: 2 }, '違い：時刻'],
            ['発の時刻', { departureTime: '06:42:00' }, '違い：時刻'],
            ['乗車の扱い', { pickupType: 1 }, '違い：乗降'],
            ['降車の扱い', { dropoffType: 1 }, '違い：乗降'],
        ])(
            '%s だけが違えば、印にその名前が付き、前と新で見える文字が違う',
            (_name, over, mark) => {
                const el = onlyYokohama(over);

                expect(markOf(el)).toBe(mark);
                const [previous, current] = sidesOf(el);
                expect(previous).not.toBe(current);
            },
        );

        it('番線（stopId）だけが違えば、印は「違い：番線」。id は出さない', () => {
            const el = onlyYokohama({
                stopId: 'bbbbbbbb-2222-4222-8222-222222222222',
            });

            expect(markOf(el)).toBe('違い：番線');
            expect(text(el)).not.toContain('aaaaaaaa');
            expect(text(el)).not.toContain('bbbbbbbb');
            expect(text(el)).not.toContain('番線ID');
        });

        it('番線が片方で無くなっても、印は「違い：番線」', () => {
            expect(markOf(onlyYokohama({ stopId: undefined }))).toBe(
                '違い：番線',
            );
        });

        it('違いが複数あれば「時刻」「番線」「乗降」の順に「・」でつなぐ', () => {
            const el = onlyYokohama({
                pickupType: 1,
                stopId: 'bbbbbbbb-2222-4222-8222-222222222222',
                departureTime: '06:45:00',
            });

            expect(markOf(el)).toBe('違い：時刻・番線・乗降');
        });

        it('終着駅の「乗車なし」は、乗降が同じなら両側とも出さない', () => {
            const el = onlyYokohama({ arrivalTime: '06:41:00' });

            expect(text(el)).not.toContain('乗車なし');
        });

        it('両側とも終着駅が「乗車なし」で、ほかの時刻だけ違うときも出さない', () => {
            const el = onlyYokohama(
                { arrivalTime: '06:41:00' },
                { pickupType: 1 },
            );

            expect(markOf(el)).toBe('違い：時刻');
            expect(text(el)).not.toContain('乗車なし');
        });

        it('終着駅の「乗車なし」は、乗降が違うときだけ出す', () => {
            const el = onlyYokohama({ pickupType: 1 });

            expect(sidesOf(el)[0]).not.toContain('乗車なし');
            expect(sidesOf(el)[1]).toContain('乗車なし');
        });

        it('日が 2 以上なら「翌日」と言葉にする', () => {
            const el = onlyYokohama({ arrivalDays: 2, departureDays: 2 });

            const [previous, current] = sidesOf(el);
            expect(previous).toBe('前 着 06:39 発 06:40');
            expect(current).toBe('新 着 翌日 06:39 発 翌日 06:40');
        });

        it('秒だけが違うときは、両側に秒を出す', () => {
            const el = onlyYokohama({ arrivalTime: '06:39:30' });

            const [previous, current] = sidesOf(el);
            expect(previous).toContain('着 06:39:00');
            expect(current).toContain('着 06:39:30');
            // 同じ分で秒も同じ発は、分までのまま
            expect(previous).toContain('発 06:40');
            expect(previous).not.toContain('06:40:00');
        });

        it('停車順だけが違う駅の印は「違い：停車順」', () => {
            const el = changed([
                time('t-8005', ST_EBINA, 1, null, '06:05:00'),
                time('t-8005', ST_YOKOHAMA, 2, '06:39:00', null),
                time('t-8005', ST_FUTAMATA, 3, null, null, {
                    pickupType: 1,
                    dropoffType: 1,
                }),
            ]);

            const marked = all(el, 'comparison-time').filter((l) =>
                l.querySelector('[data-testid="comparison-differs"]'),
            );
            expect(marked).toHaveLength(1);
            expect(words(marked[0])).toContain('横浜');
            expect(text(marked[0])).toContain('違い：停車順');
            expect(text(marked[0])).not.toContain('時刻');
            expect(words(all(el, 'comparison-time')[0])).not.toContain(
                '停車順',
            );
        });

        it('時刻が違うだけの駅には「停車順」を出さない', () => {
            const el = onlyYokohama({ arrivalTime: '06:41:00' });

            expect(text(el)).not.toContain('停車順');
        });

        it('相手の列車が前のグループと同じ運行ブロックにあっても、時刻を出す', () => {
            const a = summary('8005', 'gC');
            // 新しい列車が、前のグループと同じ trip_block に入っている
            const cur = summary('8005', 'gC', {
                calendarId: NEW_ID,
                tripId: 'cur-t-8005',
            });
            const g = group('gC', 'changed', [pair(a, cur, { isSame: false })]);
            const el = setup({
                row: rowOf(g),
                detail: detailOf(
                    'gC',
                    block('gC', [
                        trip(a),
                        trip(cur, [
                            time('t-8005', ST_EBINA, 1, null, '06:09:00'),
                            time('t-8005', ST_FUTAMATA, 2, null, null, PASS),
                            time('t-8005', ST_YOKOHAMA, 3, '06:39:00', null),
                        ]),
                    ]),
                    [],
                ),
            });

            expect(buttonIds(el)).toEqual([]);
            expect(one(el, 'comparison-reload')).toBeNull();
            expect(all(el, 'comparison-time')).toHaveLength(3);
        });

        it('違いが無ければ種別などの欄は出さず、編集へのリンクは出す', () => {
            const el = changed(standardTimes('t-8005'));

            expect(one(el, 'comparison-attribute-diffs')).toBeNull();
            expect(all(el, 'comparison-edit')).toHaveLength(1);
            expect(buttonIds(el)).toEqual([]);
        });
    });

    describe('入力しない', () => {
        it('全駅の時刻と「未入力に戻す」を出し、「この時刻のまま入力」は出さない', () => {
            const a = summary('9001', 'gD');
            const g = group('gD', 'dismissed', [
                pair(a, null, { dismissed: true }),
            ]);
            const el = setup({
                row: rowOf(g),
                detail: detailOf('gD', block('gD', [trip(a)])),
            });

            expect(all(el, 'comparison-time')).toHaveLength(3);
            expect(buttonIds(el)).toEqual(['comparison-restore']);
            expect(all(el, 'comparison-operation')).toHaveLength(0);
        });
    });

    describe('新しい列車', () => {
        it('その列車だけの時刻と編集へのリンクを出す（同じグループのほかの列車は出さない）', () => {
            const added = summary('A100', 'cur-added', {
                calendarId: NEW_ID,
            });
            const other = summary('A102', 'cur-added', {
                calendarId: NEW_ID,
            });
            const row: RevisionRow = {
                key: 'added-t-A100',
                status: 'added',
                trip: added,
            };
            const el = setup({
                row,
                detail: detailOf('added-t-A100', null, [
                    block('cur-added', [trip(other), trip(added)]),
                ]),
            });

            const trains = all(el, 'comparison-train');
            expect(trains).toHaveLength(1);
            expect(text(trains[0])).toContain('A100');
            expect(text(el)).not.toContain('A102');
            expect(all(el, 'comparison-time')).toHaveLength(3);
            expect(all(el, 'comparison-edit')).toHaveLength(1);
            expect(buttonIds(el)).toEqual([]);
        });
    });

    describe('時刻が届いていないとき', () => {
        it('時刻が届くまでボタンは何も出さない', () => {
            const { row } = remainingRow();
            const el = setup({ row, detail: null });

            expect(buttonIds(el)).toEqual([]);
            expect(one(el, 'comparison-detail-loading')).not.toBeNull();
        });

        it('別の行の時刻が残っているときも、届いたことにしない', () => {
            const { row } = remainingRow();
            const el = setup({
                row,
                detail: detailOf('other', block('other', [])),
            });

            expect(buttonIds(el)).toEqual([]);
        });

        it('取れなかったら「再読み込み」だけを出し、押すと reload が流れる', () => {
            const { row, detail } = remainingRow();
            const el = setup({ row, detail, detailError: true });
            const reload = jest.fn();
            fixture.componentInstance.reload.subscribe(reload);

            expect(buttonIds(el)).toEqual(['comparison-reload']);
            expect(text(one(el, 'comparison-reload'))).toBe('再読み込み');
            expect(all(el, 'comparison-time')).toHaveLength(0);
            expect(all(el, 'comparison-operation')).toHaveLength(0);
            one(el, 'comparison-reload').click();
            expect(reload).toHaveBeenCalledTimes(1);
        });

        it('届いた時刻にこの行の列車が無ければ、見ずに入れないよう「再読み込み」だけを出す', () => {
            const { row } = remainingRow();
            const el = setup({
                row,
                detail: detailOf('gR', block('gR', [])),
            });

            expect(buttonIds(el)).toEqual(['comparison-reload']);
            expect(all(el, 'comparison-time')).toHaveLength(0);
        });
    });

    describe('運用番号', () => {
        function twoTrains(previousOperationIds: string[]): {
            row: RevisionRow;
            detail: RevisionDetail;
        } {
            const a = summary('6002', 'gR', {
                operationIds: previousOperationIds,
            });
            const b = summary('6004', 'gR');
            const g = group('gR', 'remaining', [pair(a), pair(b)]);
            return {
                row: rowOf(g),
                detail: detailOf('gR', block('gR', [trip(a), trip(b)])),
            };
        }

        it('欄は空で始まり、前の番号は欄の外に「前のダイヤでは 11K」と出る', () => {
            const { row, detail } = twoTrains(['old-op']);
            const el = setup({
                row,
                detail,
                previousOperationNumbers: { 'old-op': '11K' },
            });

            const select = all(el, 'comparison-operation')[0];
            expect(text(select)).not.toContain('11K');
            const previous = all(el, 'comparison-previous-operation');
            expect(previous.map(text)).toEqual(['前のダイヤでは 11K']);
            expect(select.contains(previous[0])).toBe(false);
        });

        it('前に運用が無い列車には「前のダイヤでは」を出さない', () => {
            const { row, detail } = twoTrains([]);
            const el = setup({ row, detail });

            expect(all(el, 'comparison-previous-operation')).toHaveLength(0);
        });

        it('選んだ運用が same の Map に入り、選んでいない列車は null', () => {
            const { row, detail } = twoTrains(['old-op']);
            const el = setup({ row, detail });
            const same = jest.fn();
            fixture.componentInstance.same.subscribe(same);

            chooseOperation(el, 't-6002', '12K');
            one(el, 'comparison-same').click();

            expect(same).toHaveBeenCalledTimes(1);
            const map = same.mock.calls[0][0] as ReadonlyMap<
                string,
                string | null
            >;
            expect([...map.entries()]).toEqual([
                ['t-6002', OP_B],
                ['t-6004', null],
            ]);
        });

        it('何も選ばなければ、すべての列車が null', () => {
            const { row, detail } = twoTrains([]);
            const el = setup({ row, detail });
            const same = jest.fn();
            fixture.componentInstance.same.subscribe(same);

            one(el, 'comparison-same').click();

            expect([...same.mock.calls[0][0].entries()]).toEqual([
                ['t-6002', null],
                ['t-6004', null],
            ]);
        });

        it('入力済み・対象外の列車は Map に入れない', () => {
            const entered = summary('7001', 'gP');
            const open = summary('7003', 'gP');
            const g = group('gP', 'partial', [
                pair(
                    entered,
                    summary('7001', 'cur-gP', { calendarId: NEW_ID }),
                ),
                pair(open),
            ]);
            const el = setup({
                row: rowOf(g),
                detail: detailOf(
                    'gP',
                    block('gP', [trip(entered), trip(open)]),
                ),
            });
            const same = jest.fn();
            fixture.componentInstance.same.subscribe(same);

            one(el, 'comparison-same').click();

            expect([...same.mock.calls[0][0].keys()]).toEqual(['t-7003']);
        });

        it('照合が取り直されて row が別のオブジェクトになっても、選んだ運用は残る', () => {
            const { row, detail } = twoTrains([]);
            const el = setup({ row, detail });
            chooseOperation(el, 't-6002', '12K');

            // 書き込みのあとの取り直しは、同じ行の別のオブジェクトを渡す
            fixture.componentRef.setInput('row', {
                ...row,
                group: { ...(row as { group: RevisionGroupDto }).group },
            });
            detectChanges();
            const same = jest.fn();
            fixture.componentInstance.same.subscribe(same);
            one(el, 'comparison-same').click();

            expect(
                text(
                    el.querySelector(
                        '[data-testid="comparison-operation"][data-trip-id="t-6002"]',
                    )!,
                ),
            ).toContain('12K');
            expect(same.mock.calls[0][0].get('t-6002')).toBe(OP_B);
        });

        it('行（key）が変わると、選んだ運用は消える', () => {
            const { row, detail } = twoTrains([]);
            const el = setup({ row, detail });
            chooseOperation(el, 't-6002', '12K');

            const other = group('gOther', 'remaining', [
                pair(summary('6002', 'gOther')),
            ]);
            fixture.componentRef.setInput('row', rowOf(other));
            fixture.componentRef.setInput(
                'detail',
                detailOf(
                    'gOther',
                    block('gOther', [trip(summary('6002', 'gOther'))]),
                ),
            );
            detectChanges();
            const same = jest.fn();
            fixture.componentInstance.same.subscribe(same);
            one(el, 'comparison-same').click();

            expect(same.mock.calls[0][0].get('t-6002')).toBeNull();
        });
    });

    describe('ボタン', () => {
        it('「入力しない」で dismiss が流れる', () => {
            const { row, detail } = remainingRow();
            const el = setup({ row, detail });
            const dismiss = jest.fn();
            fixture.componentInstance.dismiss.subscribe(dismiss);

            one(el, 'comparison-dismiss').click();

            expect(dismiss).toHaveBeenCalledTimes(1);
        });

        it('「未入力に戻す」で restore が流れる', () => {
            const a = summary('9001', 'gD');
            const g = group('gD', 'dismissed', [
                pair(a, null, { dismissed: true }),
            ]);
            const el = setup({
                row: rowOf(g),
                detail: detailOf('gD', block('gD', [trip(a)])),
            });
            const restore = jest.fn();
            fixture.componentInstance.restore.subscribe(restore);

            one(el, 'comparison-restore').click();

            expect(restore).toHaveBeenCalledTimes(1);
        });

        it('disabled の間は、書き込みにつながるボタンが押せない', () => {
            const entered = summary('7001', 'gP');
            const open = summary('7003', 'gP');
            const dismissed = summary('7005', 'gP');
            const g = group('gP', 'partial', [
                pair(
                    entered,
                    summary('7001', 'cur-gP', { calendarId: NEW_ID }),
                ),
                pair(open),
                pair(dismissed, null, { dismissed: true }),
            ]);
            const el = setup({
                row: rowOf(g),
                detail: detailOf(
                    'gP',
                    block('gP', [trip(entered), trip(open), trip(dismissed)]),
                ),
                disabled: true,
            });
            const same = jest.fn();
            fixture.componentInstance.same.subscribe(same);

            for (const id of [
                'comparison-same',
                'comparison-add',
                'comparison-dismiss',
                'comparison-restore',
            ]) {
                expect(one(el, id)).toBeDisabled();
            }
            one(el, 'comparison-same').click();
            expect(same).not.toHaveBeenCalled();
        });

        it('disabled の間は「直して入力」も押せない', () => {
            const { row, detail } = remainingRow();
            const el = setup({ row, detail, disabled: true });

            expect(one(el, 'comparison-copy')).toBeDisabled();
        });

        it('「この時刻のまま入力」に確認の窓は出さない', () => {
            const { row, detail } = remainingRow();
            const el = setup({ row, detail });

            one(el, 'comparison-same').click();
            detectChanges();

            expect(document.querySelector('mat-dialog-container')).toBeNull();
        });
    });

    describe('移動', () => {
        it('「直して入力」は fixAndEnter を流す。画面は移らない（進む前の確かめはページがする）', () => {
            const { row, detail } = remainingRow();
            const el = setup({ row, detail });
            const copy = jest.fn();
            fixture.componentInstance.fixAndEnter.subscribe(copy);

            one(el, 'comparison-copy').click();

            expect(copy).toHaveBeenCalledTimes(1);
            expect(router.navigate).not.toHaveBeenCalled();
        });

        it('「列車を追加」は addTrip を流す。画面は移らない', () => {
            const entered = summary('7001', 'gP', { tripDirection: 1 });
            const open = summary('7003', 'gP', { tripDirection: 1 });
            const g = group('gP', 'partial', [
                pair(
                    entered,
                    summary('7001', 'cur-gP', { calendarId: NEW_ID }),
                ),
                pair(open),
            ]);
            const el = setup({
                row: rowOf(g),
                detail: detailOf(
                    'gP',
                    block('gP', [trip(entered), trip(open)]),
                ),
            });
            const add = jest.fn();
            fixture.componentInstance.addTrip.subscribe(add);

            one(el, 'comparison-add').click();

            expect(add).toHaveBeenCalledTimes(1);
            expect(router.navigate).not.toHaveBeenCalled();
        });

        it('編集へのリンクは、新しいダイヤの列車の編集画面へ', () => {
            const a = summary('8001', 'gS');
            const cur = summary('8001', 'cur-gS', { calendarId: NEW_ID });
            const g = group('gS', 'same', [pair(a, cur)]);
            const el = setup({
                row: rowOf(g),
                detail: detailOf('gS', block('gS', [trip(a)])),
            });

            one(el, 'comparison-edit').click();

            expect(router.navigate).toHaveBeenCalledWith([
                '/admin/timetable',
                'update',
                { calendar_id: NEW_ID, trip_block_id: 'cur-gS' },
            ]);
        });

        it('移動に失敗したら通知する', async () => {
            router.navigate.mockResolvedValue(false);
            jest.spyOn(console, 'error').mockImplementation(() => undefined);
            const a = summary('8001', 'gS');
            const cur = summary('8001', 'cur-gS', { calendarId: NEW_ID });
            const g = group('gS', 'same', [pair(a, cur)]);
            const el = setup({
                row: rowOf(g),
                detail: detailOf('gS', block('gS', [trip(a)])),
            });

            one(el, 'comparison-edit').click();
            await fixture.whenStable();

            expect(notification.open).toHaveBeenCalledWith(
                'ページの遷移に失敗しました',
                'OK',
            );
        });

        it('読み上げ用に、編集へのリンクには列車番号を付ける', () => {
            const a = summary('8001', 'gS');
            const cur = summary('8001', 'cur-gS', { calendarId: NEW_ID });
            const g = group('gS', 'same', [pair(a, cur)]);
            const el = setup({
                row: rowOf(g),
                detail: detailOf('gS', block('gS', [trip(a)])),
            });

            expect(one(el, 'comparison-edit')).toHaveAttribute(
                'aria-label',
                '8001 を編集',
            );
        });
    });
});
