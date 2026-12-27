import { FetchError } from 'src/app/core/classes/custom-error';

/**
 * 管理の画面の書き込みの失敗を、通知に出す文にする。
 * HttpClient の失敗は、一番外側の FetchErrorInterceptor で FetchError になって届く。
 * 422 は API の UseCaseErrorFilter が `{ message, statusCode }` で日本語の理由を返すので、そのまま出す。
 */
export function adminErrorMessage(
    error: unknown,
    options: { fallback: string; forbidden: string },
): string {
    if (!(error instanceof FetchError)) return options.fallback;
    if (error.statusCode === 422) {
        const message = (error.body as { message?: unknown } | null)?.message;
        if (typeof message === 'string' && message) return message;
        return '入力内容に誤りがあります';
    }
    if (error.statusCode === 409) {
        // 読んだあとにほかの人に変えられた。api の文が読み込み直しを促す
        const message = (error.body as { message?: unknown } | null)?.message;
        if (typeof message === 'string' && message) return message;
        return options.fallback;
    }
    if (error.statusCode === 403) return options.forbidden;
    if (error.statusCode === 404)
        return '対象が見つかりません。再読み込みしてください';
    return options.fallback;
}
