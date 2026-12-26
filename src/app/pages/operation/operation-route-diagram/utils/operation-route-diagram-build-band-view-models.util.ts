import { OperationItineraryLinkDto } from 'src/app/libs/operation/usecase/dtos/operation-itinerary-link.dto';
import { isTransferEnd } from 'src/app/libs/operation/usecase/transfer-marker.util';
import { StationDetailsDto } from 'src/app/libs/station/usecase/dtos/station-details.dto';
import { baseTripClassName } from 'src/app/shared/trip-class-base-name.util';
import {
    classifyBandStyle,
    OperationRouteDiagramBandStyle,
} from './operation-route-diagram-classify-band-style.util';
import { OperationRouteDiagramTripOperationList } from './operation-route-diagram-reconnect-trip-operation-lists.util';
import { DRAWING_COLORS } from 'src/app/core/constants/drawing-colors';

export interface OperationRouteDiagramBandViewModel {
    tripOperationListId: string;
    tripBlockId?: string;
    tripDirection?: number;
    tripNumber: string;
    /** 系統サフィックスを除いた種別名（例: 「特急（SO→TY）」→「特急」） */
    tripClassName: string;
    /** 行先＝終着駅名（隠した駅から付け替えたときも本当の駅名） */
    destinationStationName: string;
    /** 帯の左端の駅 index（stations 配列内） */
    leftIndex: number;
    /** 帯の右端の駅 index */
    rightIndex: number;
    /** 左端に表示する時刻（`HH:mm:ss`生値。整形はテンプレート側の pipe に委ねる） */
    leftTime?: string | null;
    /** 右端に表示する時刻 */
    rightTime?: string | null;
    /** 左端を隠した駅から付け替えたときの本当の駅名（時刻の前に書く） */
    leftStationName?: string;
    /** 右端を隠した駅から付け替えたときの本当の駅名 */
    rightStationName?: string;
    /** 始発駅を隠した駅から付け替えたときの本当の駅名 */
    startHiddenStationName?: string;
    /** 終着駅を隠した駅から付け替えたときの本当の駅名 */
    endHiddenStationName?: string;
    style: OperationRouteDiagramBandStyle;
    /** 種別色（データ駆動・UI ハードコード禁止） */
    color: string;
    depotOut: boolean;
    depotIn: boolean;
    /**
     * ○・△ を描くか。始発・終着を隠した駅から付け替えた端には描かない
     * （図外の列や近くの表示駅で出庫・入庫したように見えるため）
     */
    depotOutMarker: boolean;
    depotInMarker: boolean;
    /** 出庫・入庫の端が別の運用からの運番変更・別の運用への運番変更か（□で描く） */
    depotOutTransfer: boolean;
    depotInTransfer: boolean;
    /** 出庫ノードの駅 index（startTime 側） */
    depotOutIndex: number;
    /** 入庫ノードの駅 index（endTime 側） */
    depotInIndex: number;
    /** 出庫時刻（`HH:mm:ss`生値。常にトリップの startTime.departureTime） */
    depotOutTime?: string | null;
    /** 入庫時刻（`HH:mm:ss`生値。常にトリップの endTime.arrivalTime） */
    depotInTime?: string | null;
}

const FALLBACK_COLOR = DRAWING_COLORS.tripClassFallback;

/**
 * G6（モック04）: 行路帯 1 本分の描画に必要な値を純関数として組み立てる。
 *
 * 帯の左右端は「駅 index の大小」から直接求める（tripDirection の分岐に頼らない）。
 * これにより INBOUND/OUTBOUND いずれでも、駅 index が小さい側に対応する時刻が
 * 常に左端・大きい側が常に右端に来る（DoD「帯の両端に発着時刻」）。
 * 到着はトリップの終着（endTime）で必ず起きるため、行先は常に endTime の駅名。
 *
 * `stations` は表示中の駅リスト（B5 の絞り込み・T6.3 の reconnect 適用後）を渡すこと。
 */
export function buildBandViewModels(
    tripOperationLists: readonly OperationRouteDiagramTripOperationList[],
    stations: readonly StationDetailsDto[],
    links: OperationItineraryLinkDto[] = [],
): OperationRouteDiagramBandViewModel[] {
    const indexById = new Map(stations.map((s, i) => [s.stationId, i]));
    const nameById = new Map(stations.map((s) => [s.stationId, s.stationName]));

    return tripOperationLists.map((tripOperationList) => {
        const startId = tripOperationList.startTime?.stationId;
        const endId = tripOperationList.endTime?.stationId;
        const startIndex = startId ? (indexById.get(startId) ?? 0) : 0;
        const endIndex = endId ? (indexById.get(endId) ?? 0) : 0;

        const startIsLeft = startIndex <= endIndex;
        const leftIndex = startIsLeft ? startIndex : endIndex;
        const rightIndex = startIsLeft ? endIndex : startIndex;
        const leftTime = startIsLeft
            ? tripOperationList.startTime?.departureTime
            : tripOperationList.endTime?.arrivalTime;
        const rightTime = startIsLeft
            ? tripOperationList.endTime?.arrivalTime
            : tripOperationList.startTime?.departureTime;
        const { startHiddenStationName, endHiddenStationName } =
            tripOperationList;
        // 運番変更（決まり 2 のつながり）は入出庫の値に頼らず、つながりで見分ける
        const isOutTransfer = isTransferEnd({
            side: 'out',
            tripOperationListId: tripOperationList.tripOperationListId,
            tripId: tripOperationList.trip?.tripId,
            links,
        });
        const isInTransfer = isTransferEnd({
            side: 'in',
            tripOperationListId: tripOperationList.tripOperationListId,
            tripId: tripOperationList.trip?.tripId,
            links,
        });
        // 入出庫と運番変更は、どちらもそこで線を切る端
        const depotOut = !!tripOperationList.trip?.depotOut || isOutTransfer;
        const depotIn = !!tripOperationList.trip?.depotIn || isInTransfer;
        // □ は入出庫をともなわない運番変更だけ。depot も立つ端は △○ のまま
        const depotOutTransfer =
            isOutTransfer && !tripOperationList.trip?.depotOut;
        const depotInTransfer =
            isInTransfer && !tripOperationList.trip?.depotIn;

        const style = classifyBandStyle(
            tripOperationList.trip?.tripClass?.tripClassName,
        );
        // 99文書追補7 §5（P9-9）: 回送は表示側（drawing）で
        // 「回送 <列番>」という文字列（standard行の「バッジ＋列番」に近いレイアウト）を
        // 組み立てるため、tripNumber 自体に「回」を前置する必要が無くなった
        // （前置すると「回送 回9432」のように二重表記になってしまう）。
        // 既存データに稀に「回」が含まれる場合は取り除き、常に素の列番にする。
        const rawTripNumber = tripOperationList.trip?.tripNumber ?? '';
        const tripNumber =
            style === 'nonRevenue'
                ? rawTripNumber.replace(/^回/, '')
                : rawTripNumber;

        return {
            tripOperationListId: tripOperationList.tripOperationListId,
            tripBlockId: tripOperationList.trip?.tripBlockId,
            tripDirection: tripOperationList.trip?.tripDirection,
            tripNumber,
            tripClassName: baseTripClassName(
                tripOperationList.trip?.tripClass?.tripClassName,
            ),
            destinationStationName:
                endHiddenStationName ??
                (endId ? (nameById.get(endId) ?? '') : ''),
            leftIndex,
            rightIndex,
            leftTime,
            rightTime,
            leftStationName: startIsLeft
                ? startHiddenStationName
                : endHiddenStationName,
            rightStationName: startIsLeft
                ? endHiddenStationName
                : startHiddenStationName,
            startHiddenStationName,
            endHiddenStationName,
            style,
            color:
                tripOperationList.trip?.tripClass?.tripClassColor ??
                FALLBACK_COLOR,
            depotOut,
            depotIn,
            depotOutMarker: depotOut && !startHiddenStationName,
            depotInMarker: depotIn && !endHiddenStationName,
            depotOutTransfer,
            depotInTransfer,
            depotOutIndex: startIndex,
            depotInIndex: endIndex,
            depotOutTime: tripOperationList.startTime?.departureTime,
            depotInTime: tripOperationList.endTime?.arrivalTime,
        };
    });
}
