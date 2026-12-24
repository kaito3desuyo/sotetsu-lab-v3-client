import { SpecialCalendarDetailsDto } from 'src/app/libs/calendar/usecase/dtos/special-calendar-details.dto';
import {
    buildSpecialTripContext,
    buildSpecialTripMarks,
    describeSpecialTrip,
    isSpecialCalendarTrip,
} from './special-trip-note.util';

const special = (
    partial: Partial<SpecialCalendarDetailsDto>,
): SpecialCalendarDetailsDto => ({
    calendarId: 'sp-1',
    serviceId: 's',
    calendarName: '花博臨',
    startDate: '2026-03-01',
    endDate: null,
    parentCalendarIds: ['reg'],
    operationMode: 'append',
    operatingDates: [],
    replacedTripIds: [],
    ...partial,
});

const marksOf = (
    context: Parameters<typeof buildSpecialTripMarks>[0],
    trips: Parameters<typeof buildSpecialTripMarks>[1],
    openCalendarId: string | null = 'reg',
) => buildSpecialTripMarks(context, trips, openCalendarId);

const base = { openCalendarId: 'reg', runsOn: () => true, today: '2026-03-01' };

describe('buildSpecialTripContext', () => {
    it('臨時ごとの運転日を、続く日でまとめた文言にする', () => {
        const context = buildSpecialTripContext({
            ...base,
            specials: [
                special({
                    operatingDates: ['2026-03-19', '2026-03-20', '2026-09-26'],
                }),
            ],
        });
        expect(context.specials).toEqual([
            {
                calendarId: 'sp-1',
                calendarName: '花博臨',
                dates: '3/19〜3/20、9/26',
                operatingDates: ['2026-03-19', '2026-03-20', '2026-09-26'],
                replacedTripIds: [],
            },
        ]);
        expect(context.cancelDates).toBeNull();
    });

    it('運休日は、列車を運休させる臨時（運用の持ち方によらない）の運転日の和にする', () => {
        const context = buildSpecialTripContext({
            ...base,
            specials: [
                special({
                    calendarId: 'a',
                    operationMode: 'replace',
                    replacedTripIds: ['t1'],
                    operatingDates: ['2026-09-19'],
                }),
                special({
                    calendarId: 'b',
                    operationMode: 'replace',
                    replacedTripIds: ['t2'],
                    operatingDates: ['2026-09-20'],
                }),
                special({
                    calendarId: 'c',
                    operationMode: 'replace',
                    replacedTripIds: [],
                    operatingDates: ['2026-10-01'],
                }),
                special({
                    calendarId: 'd',
                    operationMode: 'append',
                    replacedTripIds: ['t3'],
                    operatingDates: ['2026-11-01'],
                }),
            ],
        });
        expect(context.cancelDates).toBe('9/19〜9/20、11/1');
    });

    it('開いた定期ダイヤが走らない日は注記に出さない', () => {
        const context = buildSpecialTripContext({
            ...base,
            runsOn: (date) => date !== '2026-09-19',
            specials: [
                special({
                    operationMode: 'replace',
                    replacedTripIds: ['t1'],
                    operatingDates: ['2026-09-19'],
                }),
            ],
        });
        expect(context.cancelDates).toBeNull();
        expect(context.specials[0].dates).toBe('');
    });
});

describe('buildSpecialTripContext（運用の持ち方によらない運休日）', () => {
    it('運用を足す（append）臨時でも、列車を運休させるなら運休日に入る', () => {
        const context = buildSpecialTripContext({
            ...base,
            specials: [
                special({
                    operationMode: 'append',
                    replacedTripIds: ['t1'],
                    operatingDates: ['2026-03-18'],
                }),
            ],
        });
        expect(context.cancelDates).toBe('3/18');
        expect(context.specials[0].replacedTripIds).toEqual(['t1']);
    });

    it('運休させる列車が無い append の臨時だけなら、運休日は null', () => {
        const context = buildSpecialTripContext({
            ...base,
            specials: [
                special({
                    operationMode: 'append',
                    replacedTripIds: [],
                    operatingDates: ['2026-03-18'],
                }),
            ],
        });
        expect(context.cancelDates).toBeNull();
    });

    it('自分の列車を持たず運休だけさせる臨時（none）も運休日に入る', () => {
        const context = buildSpecialTripContext({
            ...base,
            specials: [
                special({
                    operationMode: 'none' as never,
                    replacedTripIds: ['t1'],
                    operatingDates: ['2026-03-18'],
                }),
            ],
        });
        expect(context.cancelDates).toBe('3/18');
    });

    it('運休日つきダイヤの列車に ◇ が付く', () => {
        const context = buildSpecialTripContext({
            ...base,
            specials: [
                special({
                    operationMode: 'append',
                    replacedTripIds: ['t1'],
                    operatingDates: ['2026-03-18'],
                }),
            ],
        });
        const { marks } = buildSpecialTripMarks(
            context,
            [{ tripId: 't1', calendarId: 'cancel-1' }],
            'reg',
        );
        expect(marks.get('t1')).toBe('cancellable');
    });
});

describe('describeSpecialTrip', () => {
    const entry = (
        calendarId: string,
        calendarName: string,
        dates: string,
        replacedTripIds: string[] = [],
    ) => ({
        calendarId,
        calendarName,
        dates,
        operatingDates:
            dates === '' ? [] : [`2026-0${dates.replace('3/', '3-')}`],
        replacedTripIds,
    });
    const context = {
        openCalendarId: 'reg',
        specials: [
            entry('a', '臨時A', '3/18', ['t1', 't2']),
            entry('b', '臨時B', '3/19', ['t1']),
            entry('c', '臨時C', '', []),
            entry('d', '臨時D', '', ['t9']),
        ],
        cancelDates: '3/18',
    };

    it('◆ は列車のダイヤの臨時 1 件を返す', () => {
        expect(
            describeSpecialTrip(
                context,
                { tripId: 'x', calendarId: 'a' },
                'special',
                'reg',
            ),
        ).toEqual({
            mark: 'special',
            entries: [
                {
                    calendarName: '臨時A',
                    dates: '3/18',
                    dateKeys: ['2026-03-18'],
                },
            ],
        });
    });

    it('◇ は列車を運休させる臨時を、context の並び順で全部返す', () => {
        expect(
            describeSpecialTrip(
                context,
                { tripId: 't1', calendarId: 'cancel-1' },
                'cancellable',
                'reg',
            )?.entries,
        ).toEqual([
            {
                calendarName: '臨時A',
                dates: '3/18',
                dateKeys: ['2026-03-18'],
            },
            {
                calendarName: '臨時B',
                dates: '3/19',
                dateKeys: ['2026-03-19'],
            },
        ]);
    });

    it('◇ で元の臨時が引けないときは、運休させる列車を持つ臨時を全部返す', () => {
        expect(
            describeSpecialTrip(
                context,
                { tripId: 'zzz', calendarId: 'cancel-1' },
                'cancellable',
                'reg',
            )?.entries.map((e) => e.calendarName),
        ).toEqual(['臨時A', '臨時B', '臨時D']);
    });

    it('臨時は最初の日付の早い順に並べ、日付の無い臨時は最後', () => {
        const ctx = {
            openCalendarId: 'reg',
            cancelDates: 'x',
            specials: [
                {
                    calendarId: 'a',
                    calendarName: '臨時A',
                    dates: '4/18、5/2',
                    operatingDates: ['2026-04-18', '2026-05-02'],
                    replacedTripIds: ['t1'],
                },
                {
                    calendarId: 'n',
                    calendarName: '臨時N',
                    dates: '',
                    operatingDates: [],
                    replacedTripIds: ['t1'],
                },
                {
                    calendarId: 'b',
                    calendarName: '臨時B',
                    dates: '4/4',
                    operatingDates: ['2026-04-04'],
                    replacedTripIds: ['t1'],
                },
            ],
        };
        expect(
            describeSpecialTrip(
                ctx,
                { tripId: 't1', calendarId: 'c' },
                'cancellable',
                'reg',
            )?.entries.map((e) => e.calendarName),
        ).toEqual(['臨時B', '臨時A', '臨時N']);
    });

    it('運転日の無い臨時の dates は空文字', () => {
        expect(
            describeSpecialTrip(
                context,
                { tripId: 'x', calendarId: 'c' },
                'special',
                'reg',
            )?.entries,
        ).toEqual([{ calendarName: '臨時C', dates: '', dateKeys: [] }]);
    });

    it('context が無いか、開いたダイヤと違うときは null', () => {
        const trip = { tripId: 'x', calendarId: 'a' };
        expect(describeSpecialTrip(null, trip, 'special', 'reg')).toBeNull();
        expect(
            describeSpecialTrip(context, trip, 'special', 'other'),
        ).toBeNull();
        expect(describeSpecialTrip(context, trip, 'special', null)).toBeNull();
    });
});

describe('buildSpecialTripMarks', () => {
    const context = {
        openCalendarId: 'reg',
        specials: [
            {
                calendarId: 'sp-1',
                calendarName: '花博臨',
                dates: '3/19〜9/26',
                operatingDates: [],
                replacedTripIds: [],
            },
            {
                calendarId: 'sp-2',
                calendarName: '未使用',
                dates: '1/1',
                operatingDates: [],
                replacedTripIds: [],
            },
        ],
        cancelDates: '9/19',
    };

    it('臨時の列車と運休日つきの列車に ◆ を付け、定期の列車には付けない', () => {
        const { marks } = marksOf(context, [
            { tripId: 'r', calendarId: 'reg' },
            { tripId: 's', calendarId: 'sp-1' },
            { tripId: 'c', calendarId: 'cancel-1' },
            { tripId: 'n', calendarId: null },
        ]);
        expect([...marks]).toEqual([
            ['s', 'special'],
            ['c', 'cancellable'],
        ]);
    });

    it('注記は、出ている臨時の運転日と、運休日（1 行）だけ', () => {
        const { notes } = marksOf(context, [
            { tripId: 's', calendarId: 'sp-1' },
            { tripId: 'c1', calendarId: 'cancel-1' },
            { tripId: 'c2', calendarId: 'cancel-1' },
        ]);
        expect(notes.map((n) => n.text)).toEqual([
            '花博臨: 3/19〜9/26 運転',
            '9/19 は運休',
        ]);
        // 臨時の運転日は ◆、運休日は ◇ の印で書く
        expect(notes.map((n) => n.mark)).toEqual(['special', 'cancellable']);
    });

    it('定期の列車だけなら注記は出ない', () => {
        const { marks, notes } = marksOf(context, [
            { tripId: 'r', calendarId: 'reg' },
        ]);
        expect(marks.size).toBe(0);
        expect(notes).toEqual([]);
    });

    it('開いたダイヤと違うダイヤの文脈では、何も付けない（切り替えの間の古い文脈）', () => {
        const trips = [
            { tripId: 'r', calendarId: 'reg-2' },
            { tripId: 'c', calendarId: 'cancel-1' },
        ];
        expect(marksOf(context, trips, 'reg-2')).toEqual({
            marks: new Map(),
            notes: [],
        });
        expect(marksOf(context, trips, null).marks.size).toBe(0);
    });

    it('運休日が無いときは、運休日つきの列車に ◆ を付けない', () => {
        const { marks, notes } = marksOf({ ...context, cancelDates: null }, [
            { tripId: 'c', calendarId: 'cancel-1' },
        ]);
        expect(marks.size).toBe(0);
        expect(notes).toEqual([]);
    });

    it('運転日が無い臨時は「運転日なし」と書く。context が無ければ何も付けない', () => {
        expect(
            marksOf(
                {
                    ...context,
                    specials: [
                        {
                            calendarId: 'sp-1',
                            calendarName: '花博臨',
                            dates: '',
                            operatingDates: [],
                            replacedTripIds: [],
                        },
                    ],
                },
                [{ tripId: 's', calendarId: 'sp-1' }],
            ).notes[0].text,
        ).toBe('花博臨: 運転日なし');
        expect(
            marksOf(null, [{ tripId: 's', calendarId: 'sp-1' }]).marks.size,
        ).toBe(0);
    });
});

describe('isSpecialCalendarTrip', () => {
    const specialIds = new Set(['sp-1', 'sp-2']);

    it('列車のダイヤが臨時の id の集合にあれば臨時の列車', () => {
        expect(isSpecialCalendarTrip({ calendarId: 'sp-1' }, specialIds)).toBe(
            true,
        );
        expect(isSpecialCalendarTrip({ calendarId: 'sp-2' }, specialIds)).toBe(
            true,
        );
    });

    it('定期のダイヤの列車は臨時ではない', () => {
        expect(isSpecialCalendarTrip({ calendarId: 'reg' }, specialIds)).toBe(
            false,
        );
    });

    it('ダイヤが無い列車・列車が無いときは臨時ではない', () => {
        expect(isSpecialCalendarTrip({ calendarId: null }, specialIds)).toBe(
            false,
        );
        expect(isSpecialCalendarTrip({}, specialIds)).toBe(false);
        expect(isSpecialCalendarTrip(undefined, specialIds)).toBe(false);
    });

    it('臨時の id の集合が空なら臨時ではない', () => {
        expect(isSpecialCalendarTrip({ calendarId: 'sp-1' }, new Set())).toBe(
            false,
        );
    });
});
