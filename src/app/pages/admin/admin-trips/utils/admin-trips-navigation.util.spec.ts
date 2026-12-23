import {
    addTripCommands,
    copyTripCommands,
} from './admin-trips-navigation.util';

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
