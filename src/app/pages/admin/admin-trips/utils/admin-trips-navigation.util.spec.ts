import {
    addTripCommands,
    copyTripCommands,
    editTripCommands,
} from './admin-trips-navigation.util';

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

    it('列車のダイヤが null なら operation_calendar_id は付けない', () => {
        expect(
            editTripCommands({ calendarId: null, tripBlockId: 'TB3' }, regular),
        ).toEqual([
            '/admin/timetable',
            'update',
            { calendar_id: null, trip_block_id: 'TB3' },
        ]);
    });
});

describe('copyTripCommands', () => {
    it('コピー先のダイヤと列車を渡す', () => {
        expect(copyTripCommands('TB1', 'T')).toEqual([
            '/admin/timetable',
            'copy',
            { calendar_id: 'T', trip_block_id: 'TB1' },
        ]);
    });
});

describe('addTripCommands', () => {
    it('ダイヤと上り下りを渡す', () => {
        expect(addTripCommands('R', 1)).toEqual([
            '/admin/timetable',
            'add',
            { calendar_id: 'R', trip_direction: 1 },
        ]);
    });
});
