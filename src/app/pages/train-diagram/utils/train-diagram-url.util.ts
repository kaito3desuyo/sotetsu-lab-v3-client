import { ParamMap, Params } from '@angular/router';
import {
    parseDateKey,
    parseUuid,
    readUrlParam,
    type UrlParam,
} from 'src/app/shared/url-params/url-param';
import type { DiagramDirectionFilter } from '../stores/train-diagram.store';
import {
    defaultStartMinute,
    formatTimeParam,
    parseLegacyWindowParam,
    parseTimeParam,
} from './diagram-timeline.util';

/** URL が無いとき・空のときに補う値。呼び出し側（component）が、そのときの状態から渡す。 */
export interface TrainDiagramDefaults {
    /** 今日の営業日（yyyy-MM-dd）。calendar_id も date も無いときの日付モードの日 */
    today: string;
    /** route_ids 未指定のときの既定の路線 */
    routeIds: string[];
    /** 路線の一覧にある routeId。空のときは、一覧がまだ無いとみて存在の検査をしない */
    knownRouteIds: ReadonlySet<string>;
    /** time も window も無いときの左端（defaultStartMinute に渡す今の時刻） */
    now: Date;
}

export interface TrainDiagramParams {
    /** 値があるのに不正、または路線の一覧に無い路線。true のとき、ほかの値は既定のまま使わない */
    notFound: boolean;
    /** ダイヤで開くときのダイヤ。日付モードでは null */
    calendarId: string | null;
    /** 選んだ臨時ダイヤ（定期なら null）。calendar_id（親の定期ダイヤ）と一緒に使う */
    specialId: string | null;
    /** 日付モードで開く日（yyyy-MM-dd）。ダイヤで開くときは null（calendar_id があれば date は使わない） */
    date: string | null;
    /** calendar_id も date も無い（今日の日付モード。URL には日付を書き戻さない） */
    implicitToday: boolean;
    routeIds: string[];
    direction: DiagramDirectionFilter;
    /** time → 古い window → 今の時刻 の順で決めた左端の分 */
    startMinute: number;
    /** route_ids・time が無い、または古い window がある（URL に補って書き換える対象） */
    hasMissing: boolean;
    /**
     * 選んだ列車。読めなくても notFound にしない（図に無い列車と同じく、黙って無視して URL から消す）。
     * rest には入れない（書き戻すときは ok の値だけ足す）
     */
    tripIdParam: UrlParam<string>;
    /** matrix param のうち window・trip_id 以外（書き換えるときに落とさない。順も保つ） */
    rest: Record<string, string>;
}

/** route_ids: カンマ区切りで、どの要素も UUID（空の要素は不正） */
function parseRouteIds(raw: string): string[] | null {
    const ids = raw.split(',');
    return ids.every((id) => parseUuid(id) !== null) ? ids : null;
}

function parseDirectionParam(raw: string): DiagramDirectionFilter | null {
    return raw === 'up' || raw === 'down' || raw === 'both' ? raw : null;
}

function parseTimeMinute(raw: string): number | null {
    return parseTimeParam(raw) ?? null;
}

function parseWindowMinute(raw: string): number | null {
    return parseLegacyWindowParam(raw) ?? null;
}

/**
 * matrix params を読んで、表示に使う値にそろえる。
 * needsReplace は、補った値を URL に書き戻す（replaceUrl で遷移し直す）べきとき true。
 * 補う先（ダイヤ・路線）が決まらないときは false（URL は書き換えず、骨組みのまま進む）。
 */
export function parseTrainDiagramParams(
    paramMap: ParamMap,
    defaults: TrainDiagramDefaults,
): { params: TrainDiagramParams; needsReplace: boolean } {
    const opts = { emptyAsMissing: true };
    const calendarIdParam = readUrlParam(
        paramMap.get('calendar_id'),
        parseUuid,
        opts,
    );
    const dateParam = readUrlParam(paramMap.get('date'), parseDateKey, opts);
    const specialIdParam = readUrlParam(
        paramMap.get('special_id'),
        parseUuid,
        opts,
    );
    const routeIdsParam = readUrlParam(
        paramMap.get('route_ids'),
        parseRouteIds,
        opts,
    );
    const directionParam = readUrlParam(
        paramMap.get('direction'),
        parseDirectionParam,
        opts,
    );
    const timeParam = readUrlParam(paramMap.get('time'), parseTimeMinute, opts);
    const windowParam = readUrlParam(
        paramMap.get('window'),
        parseWindowMinute,
        opts,
    );

    const tripIdParam = readUrlParam(paramMap.get('trip_id'), parseUuid, opts);

    const rest: Record<string, string> = {};
    for (const key of paramMap.keys) {
        if (key === 'window' || key === 'trip_id') {
            continue;
        }
        rest[key] = paramMap.get(key) ?? '';
    }

    const notFound =
        [
            calendarIdParam,
            dateParam,
            specialIdParam,
            routeIdsParam,
            directionParam,
            timeParam,
            windowParam,
        ].some((param) => param.kind === 'invalid') ||
        // 臨時は親の定期ダイヤと一緒に指す。date とは一緒に使わない
        (specialIdParam.kind === 'ok' &&
            (calendarIdParam.kind !== 'ok' || dateParam.kind === 'ok')) ||
        (routeIdsParam.kind === 'ok' &&
            defaults.knownRouteIds.size > 0 &&
            routeIdsParam.value.some((id) => !defaults.knownRouteIds.has(id)));

    // calendar_id があればダイヤで開く（date と両方あっても calendar_id を使う）。
    // どちらも無ければ今日の日付モード
    const calendarId =
        calendarIdParam.kind === 'ok' ? calendarIdParam.value : null;
    const specialId =
        calendarId && specialIdParam.kind === 'ok'
            ? specialIdParam.value
            : null;
    const implicitToday =
        calendarIdParam.kind !== 'ok' && dateParam.kind !== 'ok';
    const date = calendarId
        ? null
        : dateParam.kind === 'ok'
          ? dateParam.value
          : defaults.today;
    const routeIds =
        routeIdsParam.kind === 'ok' ? routeIdsParam.value : defaults.routeIds;
    const direction =
        directionParam.kind === 'ok' ? directionParam.value : 'both';
    const startMinute =
        timeParam.kind === 'ok'
            ? timeParam.value
            : windowParam.kind === 'ok'
              ? windowParam.value
              : defaultStartMinute(defaults.now);
    // calendar_id= や date= のように、値が空で書かれている（取り除く対象）
    const hasBlankSelector =
        (calendarIdParam.kind === 'missing' && paramMap.has('calendar_id')) ||
        (dateParam.kind === 'missing' && paramMap.has('date')) ||
        (specialIdParam.kind === 'missing' && paramMap.has('special_id'));
    const hasMissing =
        hasBlankSelector ||
        routeIdsParam.kind === 'missing' ||
        timeParam.kind === 'missing' ||
        windowParam.kind === 'ok';

    return {
        params: {
            notFound,
            calendarId,
            specialId,
            date,
            implicitToday,
            routeIds,
            direction,
            startMinute,
            hasMissing,
            tripIdParam,
            rest,
        },
        // 引数なし（今日の日付モード）は URL を書き換えない。日付を書くと翌日も同じ日のままになる
        needsReplace:
            !notFound &&
            hasMissing &&
            (!implicitToday || hasBlankSelector) &&
            routeIds.length > 0,
    };
}

/** 補った値を URL の matrix params に書き戻す形にする（window は time に置き換わる）。 */
export function formatTrainDiagramParams(params: TrainDiagramParams): Params {
    // 開くときの指定（calendar_id・date）は、書かれていたとおりに残す。無いものは補わない
    const result: Params = { ...params.rest };
    delete result['calendar_id'];
    delete result['special_id'];
    if (params.implicitToday) {
        delete result['date'];
    }
    if (params.calendarId) {
        result['calendar_id'] = params.calendarId;
        if (params.specialId) {
            result['special_id'] = params.specialId;
        }
    }
    result['route_ids'] = params.routeIds.join(',');
    result['time'] = formatTimeParam(params.startMinute);
    if (params.tripIdParam.kind === 'ok') {
        result['trip_id'] = params.tripIdParam.value;
    }
    return result;
}
