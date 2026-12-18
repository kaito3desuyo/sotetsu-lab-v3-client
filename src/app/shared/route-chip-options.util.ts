import { AgencyDetailsDto } from 'src/app/libs/agency/usecase/dtos/agency-details.dto';
import { sortByThroughServiceAgency } from './agencies-in-through-service-order.util';
import { FilterChipOption } from './filter-chips/filter-chip-option.type';

/**
 * 路線チップの選択肢。会社ごとにまとめ（`group` = 会社名）、会社は会社チップと同じ
 * 「相鉄と直通を始めた順」、会社の中の路線はハンバーガーメニューの駅名選択と同じ系統順
 * （RouteStationListState の整列順 = routeOrder）にする（ユーザー指示 2026-09-24。列車位置情報・
 * 列車ダイヤグラムも同じ）。並び順に無い路線は、渡された順のまま後ろに付ける。
 * 全線時刻表と列車の入力の操作帯が同じ並びになるよう、両方がこの関数を使う。
 */
export function buildRouteChipOptions(
    routes: { routeId: string; routeName: string; agencyId?: string }[],
    agencies: AgencyDetailsDto[],
    routeOrder: string[],
): FilterChipOption[] {
    const agencyNames = new Map(
        agencies.map((agency) => [agency.agencyId, agency.agencyName]),
    );
    const rank = (routeId: string): number => {
        const index = routeOrder.indexOf(routeId);
        return index < 0 ? Infinity : index;
    };
    const routesInOrder = routes
        .map((route, index) => ({ route, index }))
        .sort(
            (a, b) =>
                rank(a.route.routeId) - rank(b.route.routeId) ||
                a.index - b.index,
        )
        .map(({ route }) => route);
    // 会社のまとまりは会社チップと同じ「相鉄と直通を始めた順」（会社の中は系統順のまま）
    return sortByThroughServiceAgency(
        routesInOrder,
        (route) => route.agencyId,
        agencies,
    ).map((route) => ({
        value: route.routeId,
        label: route.routeName,
        group: route.agencyId
            ? (agencyNames.get(route.agencyId) ?? undefined)
            : undefined,
    }));
}
