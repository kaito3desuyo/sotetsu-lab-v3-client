/** 列車 1 本の始発と終着だけの要約（管理の列車一覧用）。時刻の無い列車は first/last の時刻と days が null */
export interface TripSummaryDto {
    tripId: string;
    tripNumber: string;
    tripBlockId: string;
    calendarId: string | null;
    tripDirection: number;
    tripClassId: string;
    tripClassName: string;
    tripClassColor: string;
    firstStationId: string | null;
    firstDays: number | null;
    firstTime: string | null;
    lastStationId: string | null;
    lastDays: number | null;
    lastTime: string | null;
    /** 列車の運用の id（区間ごとに複数ありうる） */
    operationIds: string[];
    /** stationId を指定したときの、その駅の停車日（1 始まり）と時刻 'HH:mm:ss'。指定なし・停車なしは null */
    stationDays: number | null;
    stationTime: string | null;
    /** 同じ運行ブロックに属する列車の本数 */
    groupSize: number;
}
