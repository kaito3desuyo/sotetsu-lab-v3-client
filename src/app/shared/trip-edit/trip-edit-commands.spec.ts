import { editTripCommands } from './trip-edit-commands';

describe('editTripCommands', () => {
    const regular = { calendarId: 'R', isSpecial: false };
    const special = { calendarId: 'S', isSpecial: true };

    it('定期ダイヤ R を選び、列車のダイヤが R なら operation_calendar_id は付けない', () => {
        expect(
            editTripCommands({ calendarId: 'R', tripBlockId: 'TB1' }, regular),
        ).toEqual([
            '/admin/timetable',
            'update',
            { calendar_id: 'R', trip_block_id: 'TB1' },
        ]);
    });

    it('定期ダイヤ R を選び、列車のダイヤが C（R と違う）なら operation_calendar_id に R を付ける', () => {
        expect(
            editTripCommands({ calendarId: 'C', tripBlockId: 'TB1' }, regular),
        ).toEqual([
            '/admin/timetable',
            'update',
            {
                calendar_id: 'C',
                trip_block_id: 'TB1',
                operation_calendar_id: 'R',
            },
        ]);
    });

    it('臨時ダイヤ S を選び、列車のダイヤが S なら operation_calendar_id は付けない', () => {
        expect(
            editTripCommands({ calendarId: 'S', tripBlockId: 'TB2' }, special),
        ).toEqual([
            '/admin/timetable',
            'update',
            { calendar_id: 'S', trip_block_id: 'TB2' },
        ]);
    });

    it('臨時ダイヤを選んだときは、列車のダイヤが違っても operation_calendar_id は付けない', () => {
        expect(
            editTripCommands({ calendarId: 'C', tripBlockId: 'TB2' }, special),
        ).toEqual([
            '/admin/timetable',
            'update',
            { calendar_id: 'C', trip_block_id: 'TB2' },
        ]);
    });

    it('列車のダイヤが臨時ダイヤ（一覧にあるもの）なら、定期を選んでいても operation_calendar_id は付けない', () => {
        expect(
            editTripCommands(
                { calendarId: 'S', tripBlockId: 'TB4' },
                regular,
                new Set(['S']),
            ),
        ).toEqual([
            '/admin/timetable',
            'update',
            { calendar_id: 'S', trip_block_id: 'TB4' },
        ]);
    });

    it('臨時ダイヤの一覧があっても、そこに無いダイヤ（運休日つき）の列車には付ける', () => {
        expect(
            editTripCommands(
                { calendarId: 'C', tripBlockId: 'TB1' },
                regular,
                new Set(['S']),
            ),
        ).toEqual([
            '/admin/timetable',
            'update',
            {
                calendar_id: 'C',
                trip_block_id: 'TB1',
                operation_calendar_id: 'R',
            },
        ]);
    });

    it('列車のダイヤが null なら編集の URL を作らない（calendar_id=null にしない）', () => {
        expect(
            editTripCommands({ calendarId: null, tripBlockId: 'TB1' }, regular),
        ).toBeNull();
        expect(
            editTripCommands({ calendarId: null, tripBlockId: 'TB1' }, special),
        ).toBeNull();
    });
});
