import { TripDiagramLine } from './build-trip-diagram-line.util';

/** タップした点から線を拾う半径（px） */
export const TAP_RADIUS_PX = 20;

function distanceToSegment(
    p: { x: number; y: number },
    a: { x: number; y: number },
    b: { x: number; y: number },
): number {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const lenSq = dx * dx + dy * dy;
    const t =
        lenSq === 0
            ? 0
            : Math.max(
                  0,
                  Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq),
              );
    return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

function distanceToLine(
    line: TripDiagramLine,
    point: { x: number; y: number },
    pxPerMinute: number,
): number {
    let min = Infinity;
    for (const segment of line.segments) {
        const pts = segment.map((s) => ({ x: s.minute * pxPerMinute, y: s.y }));
        if (pts.length === 1) {
            min = Math.min(
                min,
                Math.hypot(point.x - pts[0].x, point.y - pts[0].y),
            );
            continue;
        }
        for (let i = 1; i < pts.length; i++) {
            min = Math.min(min, distanceToSegment(point, pts[i - 1], pts[i]));
        }
    }
    return min;
}

/**
 * 点から TAP_RADIUS_PX 以内にある線のうち、最も近い線の tripId を返す。
 * preferredTripIds（強調中の線）が半径内にあれば、その中で最も近いものを先に選ぶ。
 */
export function pickNearestTripLine(
    lines: readonly TripDiagramLine[],
    point: { x: number; y: number },
    pxPerMinute: number,
    preferredTripIds: ReadonlySet<string>,
): string | null {
    let best: { id: string; d: number } | null = null;
    let bestPreferred: { id: string; d: number } | null = null;
    for (const line of lines) {
        const d = distanceToLine(line, point, pxPerMinute);
        if (d > TAP_RADIUS_PX) continue;
        if (!best || d < best.d) best = { id: line.tripId, d };
        if (
            preferredTripIds.has(line.tripId) &&
            (!bestPreferred || d < bestPreferred.d)
        ) {
            bestPreferred = { id: line.tripId, d };
        }
    }
    return (bestPreferred ?? best)?.id ?? null;
}
