/// <reference types="node" />
import { readdirSync, readFileSync, statSync } from 'fs';
import { join } from 'path';

/**
 * 色は役目ごとのトークンだけを使う（docs/design.md「色の掟 7: 役目ごとの色」）。
 * 以前はトークン・Tailwind の段・16 進の直書き・Material の color 属性の 4 通りで色を付けていて、
 * エラーの赤が 6 種類あるなど、ページごとに色がばらばらだった（2026-12-26 の全数の洗い出し）。
 */
const APP_DIR = __dirname;
const SRC_DIR = join(APP_DIR, '..');
const read = (path: string) => readFileSync(path, 'utf8');

describe('役目のトークン', () => {
    const tokensCss = read(join(SRC_DIR, 'tokens.css'));
    const tailwindConfig = read(join(SRC_DIR, '..', 'tailwind.config.js'));
    const stylesScss = read(join(SRC_DIR, 'styles.scss'));

    const TOKENS: [string, string][] = [
        ['--color-danger', '#b7191c'],
        ['--color-danger-wash', '#fdecec'],
        ['--color-band-weekday', '#1d4ed8'],
        ['--color-band-holiday', '#b7191c'],
        ['--color-accent-wash', '#fdefe7'],
        ['--color-trip-class-fallback', '#666666'],
    ];

    it.each(TOKENS)('tokens.css に %s: %s がある', (name, value) => {
        expect(tokensCss).toContain(`${name}: ${value};`);
    });

    it.each(TOKENS)('tailwind.config.js に %s の別名がある', (name) => {
        const alias = name.replace('--color-', '');
        expect(tailwindConfig).toMatch(
            new RegExp(`['"]?${alias}['"]?:\\s*'var\\(${name}\\)'`),
        );
    });

    it('warn のパレットは自前のもので、500 が #b7191c', () => {
        expect(stylesScss).toMatch(
            /\$sotetsu-lab-v3-client-warn-palette:\s*\([^)]*500:\s*#b7191c/s,
        );
        expect(stylesScss).not.toContain('mat.$m2-red-palette');
    });
});

/** 読むファイル。テンプレート・部品・scss のすべて（試験と試験用の作り物を除く） */
function sourceFiles(dir: string): string[] {
    return readdirSync(dir).flatMap((name) => {
        const path = join(dir, name);
        if (statSync(path).isDirectory()) {
            return name === 'testing' ? [] : sourceFiles(path);
        }
        return /\.(ts|html|scss)$/.test(name) && !name.endsWith('.spec.ts')
            ? [path]
            : [];
    });
}

/** コメントを消す（以前の値をコメントに残すのは構わない） */
function stripComments(source: string): string {
    return source
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/<!--[\s\S]*?-->/g, '')
        .replace(/(^|\s)\/\/.*$/gm, '$1');
}

const RULES: Record<string, RegExp> = {
    palette:
        /tw-(?:[a-z-]+:)?!?(?:text|bg|border|fill|stroke|ring|outline|decoration)-(?:grey|gray|red|blue|orange|green|yellow)-\d+/g,
    whiteBlack: /\btw-(?:text-white|text-black|bg-black)\b/g,
    literal: /#[0-9a-fA-F]{3,8}\b(?![\w-])|\brgba?\(|\bhsla?\(/g,
    accentAttr: /<(?!mat-progress-bar\b)[a-z][\w-]*\b[^>]*\scolor="accent"/g,
    brandStep:
        /tw-(?:[a-z-]+:)?!?(?:text|bg|border)-(?:accent|primary)-(?:50|100|200|300|400|600|700|800|900)\b/g,
};

/**
 * 色でない `#…` を数えない。HTML のテンプレート参照（`#picker`）とリンクの `#…`、
 * TS のプライベートな名前（`this.#added()`・`readonly #added = …`。a〜f だけの名前は 16 進に見える）
 */
function isNonColorHash(
    source: string,
    index: number,
    match: string,
    line: string,
    kind: 'html' | 'ts' | 'scss',
): boolean {
    if (!match.startsWith('#')) return false;
    if (kind === 'ts') {
        const before = source[index - 1];
        const after = source.slice(index + match.length);
        return before === '.' || /^(?:\(|\.|\s*[=:?!])/.test(after);
    }
    return (
        kind === 'html' &&
        /href|routerLink|fragment|\s#[a-zA-Z]\w*(?:\s|>|=)/.test(line) &&
        !/(?:fill|stroke|color|background)\s*[=:]/.test(line)
    );
}

/** パス（src/app からの相対）→ 理由。この掟の外で今のまま扱う色 */
const EXCEPTIONS: Record<string, string> = {
    'pages/records/shared/livery.ts': '車両の絵の色表（描画データ）',
    'core/pipes/operation-number-color.pipe.ts': '運用の群の色',
    'core/constants/drawing-colors.ts':
        '画像に書き出す行路図の色（CSS の変数が効かない）',
    'layout/animations/layout.animation.ts':
        '画面の移り変わりの半透明の重ね（色の役目でない）',
};

/** styles.scss の M2 パレットの定義（先頭からタイポグラフィの定義の前まで）は数えない */
function stylesScssOutsidePalettes(source: string): string {
    const start = source.indexOf('$sotetsu-lab-v3-client-font-family');
    return start < 0 ? source : source.slice(start);
}

const kindOf = (key: string) =>
    key.endsWith('.html') ? 'html' : key.endsWith('.ts') ? 'ts' : 'scss';

function countViolations(): Record<string, number> {
    const files = [
        ...sourceFiles(APP_DIR).map((path) => ({
            key: path.replace(APP_DIR + '/', ''),
            path,
        })),
        { key: '../styles.scss', path: join(SRC_DIR, 'styles.scss') },
    ];
    const result: Record<string, number> = {};
    for (const { key, path } of files) {
        if (EXCEPTIONS[key]) continue;
        let source = stripComments(read(path));
        if (key === '../styles.scss')
            source = stylesScssOutsidePalettes(source);
        let count = 0;
        for (const rule of Object.values(RULES)) {
            for (const m of source.matchAll(rule)) {
                const lineStart = source.lastIndexOf('\n', m.index!) + 1;
                const lineEnd = source.indexOf('\n', m.index!);
                const line = source.slice(
                    lineStart,
                    lineEnd < 0 ? undefined : lineEnd,
                );
                if (
                    rule === RULES['literal'] &&
                    isNonColorHash(source, m.index!, m[0], line, kindOf(key))
                ) {
                    continue;
                }
                count++;
            }
        }
        if (count > 0) result[key] = count;
    }
    return result;
}

/**
 * まだ書き換えていない違反（パス → 数）。役目ごとの書き換え（計画の Task 3〜8）で減らし、0 になった行を消す。
 * 最後に一覧ごと消し、違反が無いことを見る。ここに無いファイルに違反を足すと落ちる
 */
const PENDING: Record<string, number> = {
    '../styles.scss': 2,
    'layout/components/header/header.component.html': 1,
    'pages/admin/admin-formation-modifications/components/modification-row-form/modification-row-form.component.html': 1,
    'pages/admin/admin-holidays/admin-holidays.component.html': 1,
    'pages/admin/admin-holidays/admin-holidays.component.ts': 2,
    'pages/admin/admin-holidays/components/admin-holidays-add/admin-holidays-add.component.html': 4,
    'pages/admin/admin-moderation-user/admin-moderation-user.component.html': 7,
    'pages/admin/admin-regular-timetable-detail/components/admin-regular-timetable-detail-add/admin-regular-timetable-detail-add.component.html': 2,
    'pages/admin/admin-regular-timetable/admin-regular-timetable.component.ts': 5,
    'pages/admin/admin-regular-timetable/components/admin-regular-timetable-revision-form/admin-regular-timetable-revision-form.component.html': 1,
    'pages/admin/admin-special-timetable/admin-special-timetable.component.html': 2,
    'pages/admin/admin-special-timetable/admin-special-timetable.component.ts': 4,
    'pages/admin/admin-special-timetable/components/admin-special-timetable-form/admin-special-timetable-form.component.html': 2,
    'pages/admin/admin-special-timetable/components/admin-special-timetable-replaced-trips/admin-special-timetable-replaced-trips.component.html': 1,
    'pages/admin/admin-timetable-edit-form/components/admin-timetable-edit-form-calendar-band/admin-timetable-edit-form-calendar-band.component.ts': 2,
    'pages/admin/admin-timetable-edit-form/components/admin-timetable-edit-form-grid/admin-timetable-edit-form-grid.component.html': 6,
    'pages/admin/admin-trips/admin-trips.component.html': 3,
    'pages/operation/operation-past-time/components/operation-past-time-search-form/operation-past-time-search-form.component.html': 1,
    'pages/operation/operation-past-time/components/operation-past-time-table/operation-past-time-table.component.ts': 1,
    'pages/operation/operation-real-time/components/operation-real-time-controller/operation-real-time-controller.component.html': 3,
    'pages/operation/operation-real-time/components/operation-real-time-formation-card/operation-real-time-formation-card.component.html': 1,
    'pages/operation/operation-real-time/components/operation-real-time-operation-card/operation-real-time-operation-card.component.html': 1,
    'pages/operation/operation-route-diagram/components/operation-route-diagram-drawing/operation-route-diagram-drawing.component.html': 7,
    'pages/operation/operation-route-diagram/components/operation-route-diagram-drawing/operation-route-diagram-drawing.component.scss': 1,
    'pages/operation/operation-route-diagram/components/operation-route-diagram-drawing/operation-route-diagram-drawing.component.ts': 4,
    'pages/operation/operation-route-diagram/utils/operation-route-diagram-build-band-rows.util.ts': 1,
    'pages/operation/operation-route-diagram/utils/operation-route-diagram-build-band-view-models.util.ts': 1,
    'pages/operation/operation-table/components/operation-table-card/operation-table-card.component.html': 6,
    'pages/operation/operation-table/components/operation-table-card/operation-table-card.component.ts': 1,
    'pages/operation/operation-table/components/operation-table-filter/operation-table-filter.component.scss': 4,
    'pages/records/records-formation/components/records-formation-calendar/records-formation-calendar.component.html': 1,
    'pages/records/records-formation/components/records-formation-group-days/records-formation-group-days.component.html': 1,
    'pages/records/records-operation/components/records-operation-calendar/records-operation-calendar.component.html': 1,
    'pages/timetable/timetable-all-line/components/timetable-all-line-special-days-dialog/timetable-all-line-special-days-dialog.component.html': 1,
    'pages/timetable/timetable-formation/components/timetable-formation-trip-list/timetable-formation-trip-list.component.html': 1,
    'pages/timetable/timetable-operation/components/timetable-operation-trip-list/timetable-operation-trip-list.component.html': 1,
    'pages/timetable/timetable-station/components/timetable-station-table/timetable-station-table.component.html': 1,
    'pages/train-diagram/components/train-diagram-chart/train-diagram-chart.component.html': 5,
    'pages/train-diagram/components/train-diagram-info-panel/train-diagram-info-panel.component.ts': 1,
    'pages/train-diagram/components/train-diagram-legend/train-diagram-legend.component.html': 6,
    'pages/train-diagram/utils/build-chain-diagram-lines.util.ts': 1,
    'pages/train-diagram/utils/build-diagram-model.util.ts': 1,
    'pages/train-location/components/train-location-card/train-location-card.component.html': 1,
    'pages/train-location/components/train-location-station-panel/train-location-station-panel.component.html': 1,
    'pages/train-location/utils/build-station-arrivals.util.ts': 2,
    'pages/train-location/utils/build-train-location-cards.util.ts': 1,
    'shared/ad-placeholder/ad-placeholder.component.html': 1,
    'shared/ad-placeholder/ad-placeholder.component.scss': 2,
    'shared/calendar-band/calendar-band.component.ts': 1,
    'shared/filter-chips/filter-chips.component.scss': 2,
    'shared/operation-number-tag/operation-number-tag.component.html': 2,
    'shared/operation-post-card/operation-post-form.component.html': 3,
    'shared/timetable-search-card/timetable-search-card.component.html': 1,
    'shared/train-picker/build-pickable-trains.util.ts': 1,
    'shared/train-picker/train-picker.component.html': 2,
    'shared/trip-class-chip/trip-class-chip.component.ts': 2,
};

describe('トークンの外の色', () => {
    it('例外と残りの一覧の外に、トークンの外の色が無い', () => {
        expect(countViolations()).toEqual(PENDING);
    });
});
