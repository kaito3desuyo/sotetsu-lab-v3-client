import {
    DayPattern,
    RegularTimetableDto,
} from 'src/app/libs/calendar/usecase/dtos/regular-timetable.dto';
import {
    diffOperationNumbers,
    findPreviousCalendar,
    sortOperations,
} from './previous-calendar-diff.util';

function row(
    id: string,
    dayPattern: DayPattern,
    startDate: string,
    calendarName = '平日ダイヤ',
): RegularTimetableDto {
    return {
        calendarId: id,
        serviceId: 'sv',
        calendarName,
        sunday: false,
        monday: false,
        tuesday: false,
        wednesday: false,
        thursday: false,
        friday: false,
        saturday: false,
        startDate,
        endDate: null,
        createdAt: '',
        updatedAt: '',
        dayPattern,
        operationCount: 0,
        tripCount: 0,
        childCalendarIds: [],
    };
}

describe('findPreviousCalendar', () => {
    const r2023 = row('a', 'weekday', '2023-03-18');
    const r2026 = row('b', 'weekday', '2026-03-14');
    const r2027 = row('c', 'weekday', '2027-03-13');

    it('前のダイヤは同じ名前で直前の startDate のもの', () => {
        const holiday = row('h', 'holiday', '2026-06-01', '土休日ダイヤ');
        expect(
            findPreviousCalendar([r2023, r2026, r2027, holiday], r2027),
        ).toBe(r2026);
    });

    it('other の行は前のダイヤに選ばない', () => {
        const other = row('o', 'other', '2026-03-14');
        expect(findPreviousCalendar([other, r2027], r2027)).toBeNull();
    });

    it('前のダイヤが無ければ null', () => {
        expect(findPreviousCalendar([r2023, r2026], r2023)).toBeNull();
    });
});

describe('diffOperationNumbers', () => {
    it('追加と削除を番号順に返す', () => {
        expect(
            diffOperationNumbers(['91K', '01K', '02K'], ['37G', '01K', '02K']),
        ).toEqual({ added: ['91K'], removed: ['37G'] });
    });
});

describe('sortOperations', () => {
    it('記号なし → G → K の順（サイトの標準）に並べる', () => {
        const ops = ['01K', '12', '31G', '11K', '11', '11G'].map(
            (operationNumber) => ({ operationNumber }),
        );
        expect(sortOperations(ops).map((o) => o.operationNumber)).toEqual([
            '11',
            '12',
            '11G',
            '31G',
            '01K',
            '11K',
        ]);
    });

    it('番号は標準の並べ方の数の順（桁の違いは 0 の数で決まる）', () => {
        const ops = ['10K', '9K', '01K'].map((operationNumber) => ({
            operationNumber,
        }));
        expect(sortOperations(ops).map((o) => o.operationNumber)).toEqual([
            '9K',
            '01K',
            '10K',
        ]);
    });
});
