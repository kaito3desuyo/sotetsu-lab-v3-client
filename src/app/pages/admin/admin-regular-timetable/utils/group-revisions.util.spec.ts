import {
    DayPattern,
    RegularTimetableDto,
} from 'src/app/libs/calendar/usecase/dtos/regular-timetable.dto';
import { groupRevisions } from './group-revisions.util';

function row(
    id: string,
    dayPattern: DayPattern,
    startDate: string,
    endDate: string | null,
    extra: Partial<RegularTimetableDto> = {},
): RegularTimetableDto {
    return {
        calendarId: id,
        serviceId: 'sv',
        calendarName: id,
        sunday: false,
        monday: false,
        tuesday: false,
        wednesday: false,
        thursday: false,
        friday: false,
        saturday: false,
        startDate,
        endDate,
        createdAt: '',
        updatedAt: '',
        dayPattern,
        operationCount: 0,
        tripCount: 0,
        childCalendarIds: [],
        ...extra,
    };
}

const rows = (): RegularTimetableDto[] => [
    row('H1', 'holiday', '2026-03-14', '2027-03-12'),
    row('W1', 'weekday', '2026-03-14', '2027-03-12'),
    row('W2', 'weekday', '2027-03-13', null),
    row('H2', 'holiday', '2027-03-13', null),
    row('H0', 'holiday', '2023-03-18', '2026-03-13'),
    row('O0', 'other', '2023-03-18', '2026-03-13'),
    row('W0', 'weekday', '2023-03-18', '2026-03-13'),
];

describe('groupRevisions', () => {
    it('startDate でまとめ、新しい順に並べる', () => {
        expect(
            groupRevisions(rows(), '2026-12-18').map((g) => g.startDate),
        ).toEqual(['2027-03-13', '2026-03-14', '2023-03-18']);
    });

    it('other の行は同じ startDate のまとまりに、平日と土休日の間に入る', () => {
        const group = groupRevisions(rows(), '2026-12-18')[2];
        expect(group.rows.map((r) => r.calendarId)).toEqual(['W0', 'O0', 'H0']);
    });

    it('いちばん新しい組で始まりが今日より後なら canOperate', () => {
        expect(
            groupRevisions(rows(), '2026-12-18').map((g) => g.canOperate),
        ).toEqual([true, false, false]);
        expect(
            groupRevisions(rows(), '2027-03-13').map((g) => g.canOperate),
        ).toEqual([false, false, false]);
    });

    it('列車が 1 本でもあるか、子の臨時があれば canCancel にしない', () => {
        expect(groupRevisions(rows(), '2026-12-18')[0].canCancel).toBe(true);
        const withTrip = rows().map((r) =>
            r.calendarId === 'W2' ? { ...r, tripCount: 1 } : r,
        );
        expect(groupRevisions(withTrip, '2026-12-18')[0].canCancel).toBe(false);
        const withChild = rows().map((r) =>
            r.calendarId === 'H2' ? { ...r, childCalendarIds: ['S1'] } : r,
        );
        expect(groupRevisions(withChild, '2026-12-18')[0].canCancel).toBe(
            false,
        );
    });

    it('終わりの日が入った組は isLatest にしない', () => {
        const ended = rows().map((r) =>
            r.calendarId === 'W2' ? { ...r, endDate: '2030-03-12' } : r,
        );
        const group = groupRevisions(ended, '2026-12-18')[0];
        expect(group.isLatest).toBe(false);
        expect(group.canOperate).toBe(false);
        expect(group.canCancel).toBe(false);
    });
    describe('status', () => {
        const today = '2026-03-14';
        const status = (rs: RegularTimetableDto[]) =>
            groupRevisions(rs, today)[0].status;

        it('始まりが今日より後なら planned', () => {
            expect(status([row('A', 'weekday', '2026-04-01', null)])).toBe(
                'planned',
            );
        });

        it('始まりが今日で終わりの日なしなら running', () => {
            expect(status([row('A', 'weekday', '2026-03-14', null)])).toBe(
                'running',
            );
        });

        it('終わりの日が今日なら running', () => {
            expect(
                status([row('A', 'weekday', '2025-03-15', '2026-03-14')]),
            ).toBe('running');
        });

        it('終わりの日がすべて今日より前なら ended', () => {
            expect(
                status([row('A', 'weekday', '2025-03-15', '2026-03-13')]),
            ).toBe('ended');
        });

        it('終わりの日が無い行が 1 つでもあれば running', () => {
            expect(
                status([
                    row('A', 'weekday', '2025-03-15', '2026-03-13'),
                    row('B', 'holiday', '2025-03-15', null),
                ]),
            ).toBe('running');
        });
    });
});
