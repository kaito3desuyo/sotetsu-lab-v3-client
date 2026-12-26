import { summaryPartsText } from 'src/app/shared/control-band/control-band-summary.util';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { patchState } from '@ngrx/signals';
import { setAllEntities } from '@ngrx/signals/entities';
import { unprotected } from '@ngrx/signals/testing';
import { of } from 'rxjs';
import { CalendarListState } from 'src/app/global-states/calendar-list.state';
import { CalendarDetailsDto } from 'src/app/libs/calendar/usecase/dtos/calendar-details.dto';
import { railwayDateKey } from 'src/app/core/utils/railway-day';
import { setRouteStations } from 'src/app/global-states/testing/set-route-stations';
import { setTodaysCalendars } from 'src/app/global-states/testing/set-todays-calendars';
import { ActiveCalendarDto } from 'src/app/libs/calendar/usecase/dtos/active-calendar.dto';
import { TodaysCalendarListState } from 'src/app/global-states/todays-calendar-list.state';
import { SpecialCalendarListState } from 'src/app/global-states/special-calendar-list.state';
import { SpecialCalendarDetailsDto } from 'src/app/libs/calendar/usecase/dtos/special-calendar-details.dto';
import { TrainDiagramService } from './services/train-diagram.service';
import { TrainDiagramStore } from './stores/train-diagram.store';
import { TrainDiagramComponent } from './train-diagram.component';
import {
    FIXTURE_ITINERARY_LINKS,
    FIXTURE_ROUTES,
    FIXTURE_STATIONS,
    FIXTURE_TRIP_BLOCKS_BY_DIRECTION,
    FIXTURE_TRIP_CLASSES,
} from './testing/diagram-fixture';

const CAL_REGULAR = '11111111-1111-4111-8111-111111111111';
const ROUTE_UUID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const CAL_SPECIAL = '22222222-2222-4222-8222-222222222222';
const CAL_OTHER_SPECIAL = '33333333-3333-4333-8333-333333333333';

function activeCalendar(
    calendarId: string,
    kind: ActiveCalendarDto['kind'],
): ActiveCalendarDto {
    return {
        calendarId,
        kind,
        calendarName: kind === 'special' ? '花博臨' : '土休日',
        parentCalendarIds: [],
        operationMode: kind === 'special' ? 'append' : null,
    } as unknown as ActiveCalendarDto;
}

/** 日付モード（date=）のとき、臨時の線・凡例・今日の判定・要約が日付に合う */
describe('TrainDiagramComponent の日付モード', () => {
    let store: InstanceType<typeof TrainDiagramStore>;
    let navigate: jest.Mock;

    async function create(
        given: Record<string, string>,
    ): Promise<TrainDiagramComponent> {
        const params = { route_ids: ROUTE_UUID, time: '0700', ...given };
        navigate = jest.fn();
        await TestBed.configureTestingModule({
            imports: [TrainDiagramComponent],
            providers: [
                { provide: Router, useValue: { navigate, events: of() } },
                {
                    provide: ActivatedRoute,
                    useValue: {
                        paramMap: of(convertToParamMap(params)),
                        snapshot: { params },
                    },
                },
                {
                    provide: TrainDiagramService,
                    useValue: {
                        fetchData: jest.fn().mockResolvedValue(undefined),
                        fetchOperationSightingTimeCrossSection: jest.fn(() =>
                            of(undefined),
                        ),
                    },
                },
            ],
        })
            .overrideComponent(TrainDiagramComponent, {
                set: { imports: [], schemas: [NO_ERRORS_SCHEMA] },
            })
            .compileComponents();
        setTodaysCalendars([]);
        setRouteStations(
            FIXTURE_ROUTES.map((route) => ({
                ...route,
                routeId: ROUTE_UUID,
                routeStationLists: route.routeStationLists?.map((list) => ({
                    ...list,
                    routeId: ROUTE_UUID,
                })),
            })),
        );
        store = TestBed.inject(TrainDiagramStore);
        store.setNetworkStations(FIXTURE_STATIONS);
        store.setTripClasses(FIXTURE_TRIP_CLASSES);
        store.setItineraryLinks(FIXTURE_ITINERARY_LINKS);
        return TestBed.createComponent(TrainDiagramComponent).componentInstance;
    }

    beforeEach(() => {
        jest.useFakeTimers({ now: new Date('2026-11-10T03:00:00Z') });
    });
    afterEach(() => {
        jest.useRealTimers();
    });

    it('date= の日をストアに入れ、ダイヤは持たない', async () => {
        const component = await create({ date: '2027-03-19' });

        expect(store.date()).toBe('2027-03-19');
        expect(store.calendarId()).toBeNull();
        expect(component.date()).toBe('2027-03-19');
    });

    it('calendar_id と date が両方あれば calendar_id を使い、date は持たない', async () => {
        await create({ calendar_id: CAL_REGULAR, date: '2027-03-19' });

        expect(store.calendarId()).toBe(CAL_REGULAR);
        expect(store.date()).toBeNull();
    });

    it('引数なしは今日の日付モードで、URL は書き換えない', async () => {
        await create({});

        expect(store.date()).toBe(railwayDateKey());
        expect(store.calendarId()).toBeNull();
        expect(navigate).not.toHaveBeenCalled();
    });

    it('要約と題名に、ダイヤの名前でなく日付を出す', async () => {
        const component = await create({ date: '2027-03-19' });

        expect(component.dateLabel()).toBe('2027/3/19（金）');
        expect(summaryPartsText(component.bandSummary())).toContain(
            '2027/3/19（金）',
        );
        expect(component.pageTitle()).toContain('2027/3/19（金）');
    });

    it('今日でない日付は「今日を見ている」にしない（目撃と「今」の線を出さない）', async () => {
        const component = await create({ date: '2027-03-19' });

        expect(component.isTodaySelected()).toBe(false);
        expect(component.showTodayParts()).toBe(false);
        expect(component.nowMinute()).toBeNull();
    });

    it('今日の日付は「今日を見ている」にする', async () => {
        const component = await create({ date: railwayDateKey() });

        expect(component.isTodaySelected()).toBe(true);
    });

    it('臨時ダイヤの列車の線に isSpecial を付け、凡例の条件を立てる', async () => {
        const component = await create({ date: '2027-03-19' });
        const blocks = FIXTURE_TRIP_BLOCKS_BY_DIRECTION;
        store.setActiveCalendars([
            activeCalendar(CAL_REGULAR, 'regular'),
            activeCalendar(CAL_SPECIAL, 'special'),
        ]);
        store.setTripBlocksByDirection({
            0: blocks[0],
            1: blocks[1].map((block) => ({
                ...block,
                trips: block.trips?.map((trip) =>
                    trip.tripId === 'D1'
                        ? { ...trip, calendarId: CAL_SPECIAL }
                        : { ...trip, calendarId: CAL_REGULAR },
                ),
            })),
        });

        const lines = component.diagramLines();
        expect(lines.find((line) => line.tripId === 'D1')?.isSpecial).toBe(
            true,
        );
        expect(
            lines.filter((line) => line.isSpecial).map((line) => line.tripId),
        ).toEqual(['D1']);
        expect(component.hasSpecial()).toBe(true);
    });

    it('日付モードでは、列車を選ばなくても、その日の定期のダイヤで駅名のリンクを出す（special_id は付けない）', async () => {
        const component = await create({ date: '2027-03-19' });
        store.setActiveCalendars([
            activeCalendar(CAL_SPECIAL, 'special'),
            activeCalendar(CAL_REGULAR, 'regular'),
        ]);

        expect(store.selectedTripId()).toBeNull();
        const link = component.stationTimetableLink();
        expect(link?.calendarId).toBe(CAL_REGULAR);
        expect(link?.specialId).toBeNull();
    });

    it('臨時の列車が無ければ、凡例の条件は立たない', async () => {
        const component = await create({ date: '2027-03-19' });
        store.setActiveCalendars([activeCalendar(CAL_REGULAR, 'regular')]);
        store.setTripBlocksByDirection(FIXTURE_TRIP_BLOCKS_BY_DIRECTION);

        expect(component.hasSpecial()).toBe(false);
        expect(component.diagramLines().some((line) => line.isSpecial)).toBe(
            false,
        );
    });

    describe('臨時ダイヤ S を選んだとき（calendar_id と special_id）', () => {
        function setSpecialList(): void {
            patchState(
                unprotected(TestBed.inject(SpecialCalendarListState)),
                setAllEntities(
                    [
                        {
                            calendarId: CAL_SPECIAL,
                            calendarName: '花博臨',
                            parentCalendarIds: [CAL_REGULAR],
                            replacedTripIds: [],
                        },
                    ] as unknown as SpecialCalendarDetailsDto[],
                    {
                        selectId: (calendar: SpecialCalendarDetailsDto) =>
                            calendar.calendarId,
                    },
                ),
            );
        }

        it('special_id をストアに入れ、日付は持たない。URL は書き換えない', async () => {
            await create({ calendar_id: CAL_REGULAR, special_id: CAL_SPECIAL });

            expect(store.calendarId()).toBe(CAL_REGULAR);
            expect(store.specialId()).toBe(CAL_SPECIAL);
            expect(store.date()).toBeNull();
            expect(navigate).not.toHaveBeenCalled();
        });

        it('special_id と date が両方あれば見つからない', async () => {
            const component = await create({
                calendar_id: CAL_REGULAR,
                special_id: CAL_SPECIAL,
                date: '2027-03-19',
            });

            expect(component.notFound()).toBe(true);
        });

        it('S の列車だけを破線にする（親の列車と別の臨時の列車は破線にしない）', async () => {
            const component = await create({
                calendar_id: CAL_REGULAR,
                special_id: CAL_SPECIAL,
            });
            const blocks = FIXTURE_TRIP_BLOCKS_BY_DIRECTION;
            store.setTripBlocksByDirection({
                0: blocks[0],
                1: blocks[1].map((block) => ({
                    ...block,
                    trips: block.trips?.map((trip) => ({
                        ...trip,
                        calendarId:
                            trip.tripId === 'D1'
                                ? CAL_SPECIAL
                                : trip.tripId === 'D2'
                                  ? CAL_OTHER_SPECIAL
                                  : CAL_REGULAR,
                    })),
                })),
            });

            const specialLines = component
                .diagramLines()
                .filter((line) => line.isSpecial)
                .map((line) => line.tripId);
            expect(specialLines).toEqual(['D1']);
            expect(component.hasSpecial()).toBe(true);
        });

        it('要約と題名に S の名前を、ダイヤのあとに出す', async () => {
            const component = await create({
                calendar_id: CAL_REGULAR,
                special_id: CAL_SPECIAL,
            });
            setSpecialList();

            expect(component.specialName()).toBe('花博臨');
            expect(summaryPartsText(component.bandSummary())).toContain(
                '花博臨',
            );
            expect(component.pageTitle()).toContain('花博臨');
        });

        it('S が今日の臨時でなければ、親の定期が今日でも「今日を見ている」にしない', async () => {
            const component = await create({
                calendar_id: CAL_REGULAR,
                special_id: CAL_SPECIAL,
            });
            setTodaysCalendars([{ calendarId: CAL_REGULAR }] as any);

            expect(component.isTodaySelected()).toBe(false);
        });

        it('S が今日の臨時なら「今日を見ている」', async () => {
            const component = await create({
                calendar_id: CAL_REGULAR,
                special_id: CAL_SPECIAL,
            });
            patchState(unprotected(TestBed.inject(TodaysCalendarListState)), {
                todaysSpecials: [activeCalendar(CAL_SPECIAL, 'special')],
            } as never);

            expect(component.isTodaySelected()).toBe(true);
        });

        it('ダイヤの欄で臨時を選ぶと calendar_id と special_id を付ける', async () => {
            const component = await create({ calendar_id: CAL_REGULAR });

            component.onCalendarIdChange(`${CAL_REGULAR}:${CAL_SPECIAL}`);

            const params = navigate.mock.calls.at(-1)?.[0][1];
            expect(params['calendar_id']).toBe(CAL_REGULAR);
            expect(params['special_id']).toBe(CAL_SPECIAL);
        });

        it('臨時から親の定期へ戻すと special_id を外す', async () => {
            const component = await create({
                calendar_id: CAL_REGULAR,
                special_id: CAL_SPECIAL,
            });

            component.onCalendarIdChange(CAL_REGULAR);

            const params = navigate.mock.calls.at(-1)?.[0][1];
            expect(params['calendar_id']).toBe(CAL_REGULAR);
            expect('special_id' in params).toBe(false);
        });

        it('日付へ切り替えると special_id を外す', async () => {
            const component = await create({
                calendar_id: CAL_REGULAR,
                special_id: CAL_SPECIAL,
            });

            component.onDateChange('2027-03-19');

            const params = navigate.mock.calls.at(-1)?.[0][1];
            expect('special_id' in params).toBe(false);
        });
    });

    describe('切り替えの遷移', () => {
        it('日付を選ぶと date を付け、calendar_id を外す', async () => {
            const component = await create({
                calendar_id: CAL_REGULAR,
            });

            component.onDateChange('2027-03-19');

            expect(navigate).toHaveBeenCalledWith([
                '/train-diagram',
                expect.objectContaining({ date: '2027-03-19' }),
            ]);
            const params = navigate.mock.calls.at(-1)?.[0][1];
            expect('calendar_id' in params).toBe(false);
        });

        it('ダイヤを選ぶと calendar_id を付け、date を外す', async () => {
            const component = await create({
                date: '2027-03-19',
            });

            component.onCalendarIdChange(CAL_REGULAR);

            const params = navigate.mock.calls.at(-1)?.[0][1];
            expect(params['calendar_id']).toBe(CAL_REGULAR);
            expect('date' in params).toBe(false);
        });

        it('「今日」は calendar_id も date も付けずに開く', async () => {
            const component = await create({
                date: '2027-03-19',
            });

            component.onTodayClick();

            const params = navigate.mock.calls.at(-1)?.[0][1];
            expect('date' in params).toBe(false);
            expect('calendar_id' in params).toBe(false);
            expect(params['route_ids']).toBe(ROUTE_UUID);
        });

        it('「日付」へ切り替えると今日の日付モードで開く', async () => {
            const component = await create({
                calendar_id: CAL_REGULAR,
            });

            component.onModeChange('date');

            const params = navigate.mock.calls.at(-1)?.[0][1];
            expect('calendar_id' in params).toBe(false);
            expect('date' in params).toBe(false);
        });

        it('「ダイヤ」へ切り替えるとき、その日の定期も今日のダイヤも無ければ、ダイヤの一覧の先頭で開く', async () => {
            const component = await create({ date: '2027-03-19' });
            patchState(
                unprotected(TestBed.inject(CalendarListState)),
                setAllEntities(
                    [{ calendarId: CAL_REGULAR }] as CalendarDetailsDto[],
                    {
                        selectId: (calendar: CalendarDetailsDto) =>
                            calendar.calendarId,
                    },
                ),
            );

            component.onModeChange('calendar');

            const params = navigate.mock.calls.at(-1)?.[0][1];
            expect(params['calendar_id']).toBe(CAL_REGULAR);
        });

        it('「ダイヤ」へ切り替えると、その日の定期ダイヤで開く', async () => {
            const component = await create({
                date: '2027-03-19',
            });
            store.setActiveCalendars([
                activeCalendar(CAL_SPECIAL, 'special'),
                activeCalendar(CAL_REGULAR, 'regular'),
            ]);

            component.onModeChange('calendar');

            const params = navigate.mock.calls.at(-1)?.[0][1];
            expect(params['calendar_id']).toBe(CAL_REGULAR);
            expect('date' in params).toBe(false);
        });
    });
});
