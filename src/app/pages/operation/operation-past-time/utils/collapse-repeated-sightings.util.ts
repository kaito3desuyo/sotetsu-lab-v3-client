import { OperationSightingDetailsDto } from 'src/app/libs/operation-sighting/usecase/dtos/operation-sighting-details.dto';

const isCopy = (s: OperationSightingDetailsDto) => !!s.sightedAsOperation;
// invalidation は null・undefined なら無効化していない（テンプレートも `!!sighting.invalidation` でそろえている）
const isInvalidated = (s: OperationSightingDetailsDto) => !!s.invalidation;

/**
 * 1 マスの中で、続けて同じ運用番号の写しを目撃とまとめる（目撃どうしはまとめない）。途中入出庫で区切った区間の写しが
 * 同じ番号で並ぶのを防ぐ。残すのは区間の中で最初の目撃（写しでないもの）で、全部写しなら最初の写し。
 * 無効化した目撃は見た目が違うので、ほかとまとめない。離れて同じ番号が戻るときもまとめない。
 * 返すのは元の DTO（メニューが元の目撃を受け取るため）。
 */
export function collapseRepeatedSightings(
    sightings: readonly OperationSightingDetailsDto[],
    numberOf: (sighting: OperationSightingDetailsDto) => string | null,
): OperationSightingDetailsDto[] {
    const result: OperationSightingDetailsDto[] = [];
    for (const sighting of sightings) {
        const last = result.at(-1);
        const mergeable =
            !!last &&
            !isInvalidated(last) &&
            !isInvalidated(sighting) &&
            // 目撃どうしはまとめない（どちらの無効化・投稿者を見るも押せるように残す）
            (isCopy(last) || isCopy(sighting)) &&
            numberOf(last) === numberOf(sighting);
        if (!mergeable) {
            result.push(sighting);
        } else if (isCopy(last) && !isCopy(sighting)) {
            result[result.length - 1] = sighting;
        }
    }
    return result;
}
