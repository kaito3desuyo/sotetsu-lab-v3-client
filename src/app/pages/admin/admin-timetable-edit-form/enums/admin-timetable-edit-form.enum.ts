export const EAdminTimetableEditFormMode = {
    ADD: 'add',
    COPY: 'copy',
    UPDATE: 'update',
} as const;
export type EAdminTimetableEditFormMode =
    (typeof EAdminTimetableEditFormMode)[keyof typeof EAdminTimetableEditFormMode];

export const EAdminTimetableEditFormStopType = {
    STOP: 'stop',
    PASS: 'pass',
    NOT_GOING_THROUGH: 'not-going-through',
} as const;
export type EAdminTimetableEditFormStopType =
    (typeof EAdminTimetableEditFormStopType)[keyof typeof EAdminTimetableEditFormStopType];
