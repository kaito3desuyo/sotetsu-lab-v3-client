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
        models
            // kind=special を知らない古い api は定期の一覧を返す。運転日の無い行は臨時として扱わず落とす
            .filter((model) => Array.isArray(model.operatingDates))
            .map((model) => SpecialCalendarDtoBuilder.buildFromModel(model)),
} as const;
