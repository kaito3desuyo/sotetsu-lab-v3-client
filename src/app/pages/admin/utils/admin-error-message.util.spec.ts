import { HttpErrorResponse } from '@angular/common/http';
import { FetchError } from 'src/app/core/classes/custom-error';
import { adminErrorMessage } from './admin-error-message.util';

const options = {
    fallback: '保存できませんでした',
    forbidden: '権限がありません',
};

/** HttpClient の失敗は、一番外側の FetchErrorInterceptor で FetchError になって届く */
function fetchError(statusCode: number, body: unknown = null): FetchError {
    return new FetchError(statusCode, 'x', {}, null, body);
}

describe('adminErrorMessage', () => {
    it('422 は API の message をそのまま返す', () => {
        const error = fetchError(422, {
            message: '日付が重なっています',
            statusCode: 422,
        });
        expect(adminErrorMessage(error, options)).toBe('日付が重なっています');
    });

    it('422 で message が無ければ「入力内容に誤りがあります」', () => {
        const error = fetchError(422);
        expect(adminErrorMessage(error, options)).toBe(
            '入力内容に誤りがあります',
        );
    });

    it('409 は API の message をそのまま返す（読んだあとに変えられた）', () => {
        const error = fetchError(409, {
            message: '読み込み直してください',
            statusCode: 409,
        });
        expect(adminErrorMessage(error, options)).toBe(
            '読み込み直してください',
        );
    });

    it('409 で message が無ければ fallback', () => {
        const error = fetchError(409);
        expect(adminErrorMessage(error, options)).toBe('保存できませんでした');
    });

    it('403 は渡した文', () => {
        const error = fetchError(403);
        expect(adminErrorMessage(error, options)).toBe('権限がありません');
    });

    it('404 は再読み込みを促す文', () => {
        const error = fetchError(404);
        expect(adminErrorMessage(error, options)).toBe(
            '対象が見つかりません。再読み込みしてください',
        );
    });

    it('FetchError でなければ fallback（HttpErrorResponse も含む）', () => {
        expect(adminErrorMessage(new Error('x'), options)).toBe(
            '保存できませんでした',
        );
        expect(
            adminErrorMessage(new HttpErrorResponse({ status: 403 }), options),
        ).toBe('保存できませんでした');
    });
});
