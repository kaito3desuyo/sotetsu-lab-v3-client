import { HttpErrorResponse } from '@angular/common/http';
import { adminErrorMessage } from './admin-error-message.util';

const options = {
    fallback: '保存できませんでした',
    forbidden: '権限がありません',
};

describe('adminErrorMessage', () => {
    it('422 は API の message をそのまま返す', () => {
        const error = new HttpErrorResponse({
            status: 422,
            error: { message: '日付が重なっています', statusCode: 422 },
        });
        expect(adminErrorMessage(error, options)).toBe('日付が重なっています');
    });

    it('422 で message が無ければ「入力内容に誤りがあります」', () => {
        const error = new HttpErrorResponse({ status: 422, error: null });
        expect(adminErrorMessage(error, options)).toBe(
            '入力内容に誤りがあります',
        );
    });

    it('409 は API の message をそのまま返す（読んだあとに変えられた）', () => {
        const error = new HttpErrorResponse({
            status: 409,
            error: { message: '読み込み直してください', statusCode: 409 },
        });
        expect(adminErrorMessage(error, options)).toBe(
            '読み込み直してください',
        );
    });

    it('409 で message が無ければ fallback', () => {
        const error = new HttpErrorResponse({ status: 409, error: null });
        expect(adminErrorMessage(error, options)).toBe('保存できませんでした');
    });

    it('403 は渡した文', () => {
        const error = new HttpErrorResponse({ status: 403 });
        expect(adminErrorMessage(error, options)).toBe('権限がありません');
    });

    it('404 は再読み込みを促す文', () => {
        const error = new HttpErrorResponse({ status: 404 });
        expect(adminErrorMessage(error, options)).toBe(
            '対象が見つかりません。再読み込みしてください',
        );
    });

    it('HttpErrorResponse でなければ fallback', () => {
        expect(adminErrorMessage(new Error('x'), options)).toBe(
            '保存できませんでした',
        );
    });
});
