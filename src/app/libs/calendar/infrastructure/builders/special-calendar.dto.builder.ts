import { SpecialCalendarDetailsDto } from '../../usecase/dtos/special-calendar-details.dto';
import { SpecialCalendarModel } from '../models/special-calendar.model';

export const SpecialCalendarDtoBuilder = {
    buildFromModel: (
        model: SpecialCalendarModel,
    ): SpecialCalendarDetailsDto => ({
        calendarId: model.id,
        serviceId: model.serviceId,
        calendarName: model.calendarName,
        startDate: model.startDate,
        endDate: model.endDate ?? null,
        parentCalendarIds: model.parentCalendarIds,
        operationMode: model.operationMode,
        operatingDates: model.operatingDates,
        replacedTripIds: model.replacedTripIds,
    }),
    buildFromModels: (
        models: SpecialCalendarModel[],
    ): SpecialCalendarDetailsDto[] =>
        models.map((model) => SpecialCalendarDtoBuilder.buildFromModel(model)),
} as const;
