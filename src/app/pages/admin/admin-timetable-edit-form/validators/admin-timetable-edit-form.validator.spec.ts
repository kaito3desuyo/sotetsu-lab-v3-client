import { FormBuilder } from '@angular/forms';
import { EAdminTimetableEditFormStopType } from '../enums/admin-timetable-edit-form.enum';
import { AdminTimetableEditFormValidator } from './admin-timetable-edit-form.validator';

const S = EAdminTimetableEditFormStopType;
const fb = new FormBuilder();
const times = (
    rows: Array<
        [EAdminTimetableEditFormStopType, string | null, string | null]
    >,
) =>
    fb.array(
        rows.map(([stopType, arrivalTime, departureTime]) =>
            fb.group({ stopType: [stopType], arrivalTime, departureTime }),
        ),
    ) as any;

describe('AdminTimetableEditFormValidator.stopTimesShouldBeLaterThanPrevStopTimes', () => {
    it('順に並んでいれば null', () => {
        expect(
            AdminTimetableEditFormValidator.stopTimesShouldBeLaterThanPrevStopTimes(
                times([
                    [S.STOP, null, '10:00'],
                    [S.STOP, '10:05', null],
                ]),
            ),
        ).toBeNull();
    });

    it('時刻の無い通過駅をまたいでも前の駅より早ければ誤り（以前は見逃していた）', () => {
        expect(
            AdminTimetableEditFormValidator.stopTimesShouldBeLaterThanPrevStopTimes(
                times([
                    [S.STOP, null, '10:10'],
                    [S.PASS, null, null],
                    [S.STOP, '10:05', null],
                ]),
            ),
        ).toEqual({ stopTimesShouldBeLaterThanPrevStopTimes: true });
    });

    it('0 時台は 23 時台より後', () => {
        expect(
            AdminTimetableEditFormValidator.stopTimesShouldBeLaterThanPrevStopTimes(
                times([
                    [S.STOP, null, '23:58'],
                    [S.STOP, '00:03', null],
                ]),
            ),
        ).toBeNull();
    });
});
