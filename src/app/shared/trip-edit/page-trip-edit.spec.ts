import { pageTripEdit } from './page-trip-edit';

describe('pageTripEdit', () => {
    it('ページのダイヤを定期として選んだものにする', () => {
        expect(
            pageTripEdit({ calendarId: 'C', tripBlockId: 'TB' }, 'R'),
        ).toEqual({
            trip: { calendarId: 'C', tripBlockId: 'TB' },
            selected: { calendarId: 'R', isSpecial: false },
        });
    });

    it('列車のダイヤが無ければ（null・undefined とも）渡さない', () => {
        expect(pageTripEdit({ tripBlockId: 'TB' }, 'R')).toBeNull();
        expect(
            pageTripEdit({ calendarId: null, tripBlockId: 'TB' }, 'R'),
        ).toBeNull();
    });

    it('ダイヤか trip block が無ければ渡さない', () => {
        expect(pageTripEdit({ tripBlockId: 'TB' }, undefined)).toBeNull();
        expect(pageTripEdit(undefined, 'R')).toBeNull();
        expect(pageTripEdit({ calendarId: 'C' }, 'R')).toBeNull();
    });
});
