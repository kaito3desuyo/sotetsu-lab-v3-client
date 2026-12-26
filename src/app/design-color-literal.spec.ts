/// <reference types="node" />
import { readFileSync } from 'fs';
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
