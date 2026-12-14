import { HttpErrorResponse } from '@angular/common/http';

/**
 * 書き込みの失敗を、通知に出す文にする。
 * 422 は API の UseCaseErrorFilter が `{ message, statusCode }` で日本語の理由を返すので、そのまま出す。
 */
export function specialErrorMessage(error: unknown, fallback: string): string {
    if (!(error instanceof HttpErrorResponse)) return fallback;
    if (error.status === 422) {
        const message = (error.error as { message?: unknown } | null)?.message;
        if (typeof message === 'string' && message) return message;
        return '入力内容に誤りがあります';
    }
    if (error.status === 403) return '臨時ダイヤを編集する権限がありません';
    if (error.status === 404) return '対象が見つかりません';
    return fallback;
}
