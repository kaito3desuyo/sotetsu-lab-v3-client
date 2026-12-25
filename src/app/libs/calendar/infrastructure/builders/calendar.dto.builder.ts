import { CalendarDetailsDto } from '../../usecase/dtos/calendar-details.dto';
import { ActiveCalendarDto } from '../../usecase/dtos/active-calendar.dto';
import { ActiveCalendarModel } from '../models/active-calendar.model';
import { CalendarModel } from '../models/calendar.model';

export const CalendarDtoBuilder = {
    buildFromModel: ({ id, ...rest }: CalendarModel): CalendarDetailsDto => ({
        ...rest,
        calendarId: id,
    }),
    buildFromActiveModel: ({
        id,
        ...rest
    }: ActiveCalendarModel): ActiveCalendarDto => ({
        ...rest,
        calendarId: id,
    }),
    buildFromActiveModels: (
        models: ActiveCalendarModel[],
    ): ActiveCalendarDto[] =>
        models.map((model) => CalendarDtoBuilder.buildFromActiveModel(model)),
    buildFromModels: (models: CalendarModel[]): CalendarDetailsDto[] =>
        models.map((model) => CalendarDtoBuilder.buildFromModel(model)),
} as const;
