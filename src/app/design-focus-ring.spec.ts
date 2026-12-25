/// <reference types="node" />
import { readFileSync } from 'fs';
import { join } from 'path';

/**
 * キーボードで選んだときのリング（:focus-visible）。2026-12-25 にユーザーが B 案を選んだ。
 * 入力欄とセレクトは、form-field の枠の色と太さの変化で選ばれたことが分かるので、リングを重ねない
 * （重ねると枠の中にもう 1 本の枠が出る）。ほかの部品は 2px のリングを 1px 離して出す。
 * 太さは 2px から下げない（WCAG 2.4.13 は外周 2px の面積を求める）。
 */
const scss = readFileSync(join(__dirname, '..', 'styles.scss'), 'utf8');

describe('フォーカスのリング（:focus-visible）', () => {
    it('リングは 2px で、要素から 1px 離す', () => {
        expect(scss).toMatch(
            /\n:focus-visible \{\s*outline: 2px solid var\(--color-focus\) !important;\s*outline-offset: 1px !important;\s*\}/,
        );
    });

    it('form-field の入力欄とセレクトにはリングを出さない', () => {
        expect(scss).toMatch(
            /\.mat-mdc-form-field \.mat-mdc-input-element:focus-visible,\s*\.mat-mdc-form-field \.mat-mdc-select:focus-visible \{\s*outline: none !important;\s*\}/,
        );
    });
});
