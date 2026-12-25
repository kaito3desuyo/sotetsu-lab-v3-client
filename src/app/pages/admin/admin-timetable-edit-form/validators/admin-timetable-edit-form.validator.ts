import { FormArray, ValidationErrors } from '@angular/forms';
import { IAdminTimetableEditFormTripTime } from '../interfaces/admin-timetable-edit-form.interface';
import { EAdminTimetableEditFormStopType } from '../enums/admin-timetable-edit-form.enum';
import { findTimeOrderErrors } from '../utils/admin-timetable-edit-form-grid.util';

const stopsStationCountShouldBeGreaterAndEqualThanTwo = (
    formArray: FormArray<IAdminTimetableEditFormTripTime>,
): ValidationErrors | null => {
    return formArray.value.filter(
        (o) => o.stopType === EAdminTimetableEditFormStopType.STOP,
    ).length < 2
        ? { stopsStationCountShouldBeGreaterAndEqualThanTwo: true }
        : null;
};

const stopTimesShouldBeLaterThanPrevStopTimes = (
    formArray: FormArray<IAdminTimetableEditFormTripTime>,
): ValidationErrors | null => {
    return findTimeOrderErrors(formArray.getRawValue()).length > 0
        ? { stopTimesShouldBeLaterThanPrevStopTimes: true }
        : null;
};

export const AdminTimetableEditFormValidator = {
    stopsStationCountShouldBeGreaterAndEqualThanTwo,
    stopTimesShouldBeLaterThanPrevStopTimes,
} as const;
