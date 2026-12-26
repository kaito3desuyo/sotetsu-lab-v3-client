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
        ['--color-trip-class-fallback', '#8a8a8a'],
        ['--color-ink-wash', 'rgb(12 23 47 / 10%)'],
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
    // material-ui-colors の色の名前すべて（tailwind.config.js が丸ごと広げている）。段は数字と A100〜A700
    palette:
        /tw-(?:[a-z-]+:)?!?(?:text|bg|border|fill|stroke|ring|outline|decoration|from|via|to)-(?:red|pink|purple|deepPurple|indigo|blue|lightBlue|cyan|teal|green|lightGreen|lime|yellow|amber|orange|deepOrange|brown|grey|gray|blueGrey)-(?:\d+|A\d+)\b/g,
    whiteBlack: /\btw-(?:text-white|text-black|bg-black)\b/g,
    literal:
        /#[0-9a-fA-F]{3,8}\b(?![\w-])|\brgba?\(|\bhsla?\(|\boklch\(|\boklab\(|\blch\(|\bhwb\(/g,
    // SVG の塗りと線に色の名前を書かない（書き出す行路図は DRAWING_COLORS から取る）
    namedSvgColor:
        /\s(?:fill|stroke)="(?!none\b|transparent\b|currentColor\b)[a-zA-Z]+"/g,
    accentAttr: /<(?!mat-progress-bar\b)[a-z][\w-]*\b[^>]*\scolor="accent"/g,
    brandStep:
        /tw-(?:[a-z-]+:)?!?(?:text|bg|border|fill|stroke|ring|outline|decoration|from|via|to)-(?:accent|primary)-(?:50|100|200|300|400|600|700|800|900|A\d+)\b/g,
};

/**
 * 色でない `#…` を数えない。HTML のテンプレート参照（`#picker`）とリンクの `#…`、
 * TS のプライベートな名前（`this.#added()`・`readonly #added = …`。a〜f だけの名前は 16 進に見える）
 */
function isNonColorHash(
    source: string,
    index: number,
    match: string,
    kind: 'html' | 'ts' | 'scss',
): boolean {
    if (!match.startsWith('#')) return false;
    if (kind === 'ts') {
        const before = source[index - 1];
        const after = source.slice(index + match.length);
        return before === '.' || /^(?:\(|\.|\s*[=:?!])/.test(after);
    }
    if (kind !== 'html') return false;
    // # を含むタグの頭から # の前までを見て、属性の値の中か、属性の並びに置いたテンプレート参照かを見分ける
    const tagStart = source.lastIndexOf('<', index);
    if (tagStart < 0 || source.lastIndexOf('>', index) > tagStart) return false;
    const head = source.slice(tagStart, index);
    const quotes = (head.match(/"/g) ?? []).length;
    if (quotes % 2 === 0) return /\s$/.test(head); // #ref
    const attr = head
        .slice(0, head.lastIndexOf('"'))
        .match(/([\w.[\]-]+)\s*=\s*$/);
    return !!attr && /^\[?(?:href|routerLink|fragment)\]?$/.test(attr[1]);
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
                if (
                    rule === RULES['literal'] &&
                    isNonColorHash(source, m.index!, m[0], kindOf(key))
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

describe('平日と土休日の帯', () => {
    const bandSources: [string, string][] = [
        [
            'styles.scss の .weekday / .holiday',
            read(join(SRC_DIR, 'styles.scss')),
        ],
        [
            '編集画面の帯の印',
            read(
                join(
                    APP_DIR,
                    'pages/admin/admin-timetable-edit-form/components/admin-timetable-edit-form-calendar-band/admin-timetable-edit-form-calendar-band.component.ts',
                ),
            ),
        ],
    ];

    it.each(bandSources)('%s は帯のトークンで塗る', (_, source) => {
        expect(source).toMatch(
            /weekday[^{]*\{[^}]*background: var\(--color-band-weekday\)/,
        );
        expect(source).toMatch(
            /holiday[^{]*\{[^}]*background: var\(--color-band-holiday\)/,
        );
    });

    it('帯の上の字は paper', () => {
        const band = read(
            join(APP_DIR, 'shared/calendar-band/calendar-band.component.ts'),
        );
        expect(band).toContain('tw-text-paper');
    });
});

describe('Material の部品と選択中の印', () => {
    const htmlFiles = () =>
        sourceFiles(APP_DIR).filter((path) => path.endsWith('.html'));

    it('読み込み中の線（mat-progress-bar）はすべて color="accent"（オレンジ）', () => {
        const missing = htmlFiles().flatMap((path) =>
            Array.from(read(path).matchAll(/<mat-progress-bar\b[^>]*>/g))
                .filter((m) => !/\scolor="accent"/.test(m[0]))
                .map(() => path.replace(APP_DIR + '/', '')),
        );
        expect(missing).toEqual([]);
    });

    it.each([
        'pages/timetable/timetable-formation/components/timetable-formation-trip-list/timetable-formation-trip-list.component',
        'pages/timetable/timetable-operation/components/timetable-operation-trip-list/timetable-operation-trip-list.component',
    ])('%s の矢羽根の灰は icon-button-overrides で付ける', (base) => {
        const scss = read(join(APP_DIR, `${base}.scss`));
        const html = read(join(APP_DIR, `${base}.html`));
        expect(scss).toMatch(
            /icon-button-overrides\(\s*\([^;]*icon-color:\s*var\(--color-muted\)/,
        );
        expect(html).not.toMatch(/mat-icon-button[^>]*tw-text-muted/);
    });

    it('mat-icon-button の色は !tw-text-* で付けない（icon-button-overrides で付ける）', () => {
        const found = htmlFiles().flatMap((path) =>
            Array.from(read(path).matchAll(/<button\b[^>]*>/g))
                .filter(
                    (m) =>
                        /\smat-icon-button\b/.test(m[0]) &&
                        /!tw-text-/.test(m[0]),
                )
                .map(() => path.replace(APP_DIR + '/', '')),
        );
        expect(found).toEqual([]);
    });

    it('運用表の群の札の地は ink-wash（color-mix は Safari 16.2 より前で効かないので使わない）', () => {
        const html = read(
            join(
                APP_DIR,
                'pages/operation/operation-table/components/operation-table-card/operation-table-card.component.html',
            ),
        );
        expect(html).toMatch(
            /class="[^"]*\btw-bg-ink-wash\b[^"]*"\s+data-testid="operation-group-name"/,
        );
        expect(html).not.toContain('color-mix');
    });

    it('列車位置情報の選んだ駅の丸の輪郭は accent-deep（accent は塗り専用）', () => {
        const html = read(
            join(
                APP_DIR,
                'pages/train-location/components/train-location-line/train-location-line.component.html',
            ),
        );
        expect(html).toContain("'3px solid var(--color-accent-deep)'");
        expect(html).not.toContain("'3px solid var(--color-accent)'");
    });
});

describe('ダイヤグラムの格子', () => {
    // 列車の線が何百本も重なる図なので、格子は「区切り線・補助線」の濃さに留める（UI の枠の rule-strong にしない）。
    // 以前の #bdbdbd（正時）と #eeeeee（分・駅）の 2 段の差を保つ
    const chart = () =>
        read(
            join(
                APP_DIR,
                'pages/train-diagram/components/train-diagram-chart/train-diagram-chart.component.html',
            ),
        );

    it('正時の目盛りは rule、分の目盛りと駅の横線は paper-3', () => {
        expect(chart()).toMatch(/\[class\.tw-stroke-rule\]="tick\.isHour"/);
        expect(chart()).toMatch(/\[class\.tw-stroke-paper-3\]="!tick\.isHour"/);
        expect(chart()).not.toContain('tw-stroke-rule-strong');
    });
});

describe('トークンの外の色', () => {
    const hashes = (source: string) =>
        Array.from(source.matchAll(RULES['literal'])).map((m) =>
            isNonColorHash(source, m.index!, m[0], 'html'),
        );

    it('HTML の色でない # は、その # が置かれた所で見分ける（同じ行の色は数える）', () => {
        expect(hashes('<a href="#add" class="tw-bg-[#abcdef]">x</a>')).toEqual([
            true,
            false,
        ]);
        expect(
            hashes('<div #bad style="border: 1px solid #ccc"></div>'),
        ).toEqual([true, false]);
        expect(hashes('<a [fragment]="\'#abc\'" routerLink="/a#def">')).toEqual(
            [true, true],
        );
        expect(hashes('<rect fill="#abc"></rect>')).toEqual([false]);
    });

    it('例外の外に、トークンの外の色が無い', () => {
        expect(countViolations()).toEqual({});
    });
});
