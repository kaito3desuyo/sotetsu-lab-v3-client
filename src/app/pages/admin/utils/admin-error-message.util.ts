import { HttpErrorResponse } from '@angular/common/http';

/**
 * 管理の画面の書き込みの失敗を、通知に出す文にする。
 * 422 は API の UseCaseErrorFilter が `{ message, statusCode }` で日本語の理由を返すので、そのまま出す。
 */
export function adminErrorMessage(
    error: unknown,
    options: { fallback: string; forbidden: string },
): string {
    if (!(error instanceof HttpErrorResponse)) return options.fallback;
    if (error.status === 422) {
        const message = (error.error as { message?: unknown } | null)?.message;
        if (typeof message === 'string' && message) return message;
        return '入力内容に誤りがあります';
    }
    if (error.status === 409) {
        // 読んだあとにほかの人に変えられた。api の文が読み込み直しを促す
        const message = (error.error as { message?: unknown } | null)?.message;
        if (typeof message === 'string' && message) return message;
        return options.fallback;
    }
    if (error.status === 403) return options.forbidden;
    if (error.status === 404)
        return '対象が見つかりません。再読み込みしてください';
    return options.fallback;
}
