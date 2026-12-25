import { adminErrorMessage } from '../../utils/admin-error-message.util';
import { HolidayWriteResult } from '../services/admin-holidays.service';

/** 祝日の書き込みの結果を、通知に出す文にする。途中で止まった失敗には、片側のみの案内を足す */
export function holidayWriteNotice(
    result: HolidayWriteResult,
    options: { success: string; fallback: string },
): string {
    if (result.ok) return options.success;
    const message = adminErrorMessage(result.error, {
        fallback: options.fallback,
        forbidden: '定期ダイヤを編集する権限がありません',
    });
    return result.partial
        ? `${message} 一部の日が片側のみに登録されている場合があります。一覧の警告を確認してください。`
        : message;
}
