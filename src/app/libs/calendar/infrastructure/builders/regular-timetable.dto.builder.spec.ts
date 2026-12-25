import { RegularTimetableModel } from '../models/regular-timetable.model';
import { RegularTimetableDtoBuilder } from './regular-timetable.dto.builder';

describe('RegularTimetableDtoBuilder', () => {
    const model = {
        id: 'W1',
        serviceId: 'sv',
        calendarName: '平日',
        startDate: '2026-01-01',
        dayPattern: 'weekday',
        operationCount: 105,
        tripCount: 0,
        childCalendarIds: ['S'],
    } as RegularTimetableModel;

    it('id を calendarId に直し、endDate が無ければ null にする', () => {
        const dto = RegularTimetableDtoBuilder.buildFromModel(model);
        expect(dto.calendarId).toBe('W1');
        expect(dto.endDate).toBeNull();
        expect('id' in dto).toBe(false);
        expect(dto.childCalendarIds).toEqual(['S']);
    });

    it('endDate があればそのまま返す', () => {
        const [dto] = RegularTimetableDtoBuilder.buildFromModels([
            { ...model, endDate: '2027-03-12' },
        ]);
        expect(dto.endDate).toBe('2027-03-12');
    });
});
