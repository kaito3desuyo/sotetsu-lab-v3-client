/** AdSense のパブリッシャー ID。 */
export const AD_CLIENT = 'ca-pub-8923857677281403';

/** 広告ユニットの ID（AdSense の管理画面で作ったもの）。 */
export const AD_SLOTS = {
    top: 7813861593,
    realTime: 8391993434,
    trainLocation: 8830282365,
    timetableStation: 6036265169,
    timetableAllLine: 1363071722,
    timetableFormation: 3292024388,
    timetableOperation: 8161207689,
    operationTable: 6887340076,
    operationRouteDiagram: 6189336070,
    trainDiagram: 2108961348,
} as const;

export type AdSlotKey = keyof typeof AD_SLOTS;
