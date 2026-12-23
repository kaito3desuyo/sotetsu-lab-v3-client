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

    it('列車のダイヤが無ければ null として渡す', () => {
        expect(pageTripEdit({ tripBlockId: 'TB' }, 'R')?.trip.calendarId).toBe(
            null,
        );
    });

    it('ダイヤか trip block が無ければ渡さない', () => {
        expect(pageTripEdit({ tripBlockId: 'TB' }, undefined)).toBeNull();
        expect(pageTripEdit(undefined, 'R')).toBeNull();
        expect(pageTripEdit({ calendarId: 'C' }, 'R')).toBeNull();
    });
});
