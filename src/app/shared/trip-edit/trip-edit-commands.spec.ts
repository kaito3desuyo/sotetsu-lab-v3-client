import { editTripCommands } from './trip-edit-commands';

describe('editTripCommands', () => {
    it('列車のダイヤと列車の id だけで編集の URL を作る', () => {
        expect(
            editTripCommands({ calendarId: 'R', tripBlockId: 'TB1' }),
        ).toEqual([
            '/admin/timetable',
            'update',
            { calendar_id: 'R', trip_block_id: 'TB1' },
        ]);
    });

    it('運休日つきの列車でも operation_calendar_id は付けない', () => {
        const [, , params] = editTripCommands({
            calendarId: 'C',
            tripBlockId: 'TB1',
        }) as [string, string, Record<string, string>];

        expect(params).toEqual({ calendar_id: 'C', trip_block_id: 'TB1' });
        expect(params).not.toHaveProperty('operation_calendar_id');
    });

    it('列車のダイヤが null なら編集の URL を作らない（calendar_id=null にしない）', () => {
        expect(
            editTripCommands({ calendarId: null, tripBlockId: 'TB1' }),
        ).toBeNull();
    });
});
