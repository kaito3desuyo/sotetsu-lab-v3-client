import { SpecialCalendarDetailsDto } from 'src/app/libs/calendar/usecase/dtos/special-calendar-details.dto';
import {
    buildSpecialTripContext,
    buildSpecialTripMarks,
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
            },
        ]);
        expect(context.cancelDates).toBeNull();
    });

    it('運休日は、列車を置き換える replace の臨時の運転日の和にする', () => {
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
        expect(context.cancelDates).toBe('9/19〜9/20');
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

describe('buildSpecialTripMarks', () => {
    const context = {
        openCalendarId: 'reg',
        specials: [
            { calendarId: 'sp-1', calendarName: '花博臨', dates: '3/19〜9/26' },
            { calendarId: 'sp-2', calendarName: '未使用', dates: '1/1' },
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
