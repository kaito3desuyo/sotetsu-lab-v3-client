import { RegularTimetableDto } from '../../usecase/dtos/regular-timetable.dto';
import { RegularTimetableModel } from '../models/regular-timetable.model';

export const RegularTimetableDtoBuilder = {
    buildFromModel: ({
        id,
        ...rest
    }: RegularTimetableModel): RegularTimetableDto => ({
        ...rest,
        calendarId: id,
        endDate: rest.endDate ?? null,
    }),
    buildFromModels: (models: RegularTimetableModel[]): RegularTimetableDto[] =>
        models.map((model) => RegularTimetableDtoBuilder.buildFromModel(model)),
} as const;
