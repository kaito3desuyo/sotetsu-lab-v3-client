import { HolidayStatus } from 'src/app/libs/calendar/usecase/dtos/holiday.dto';

/** 平日ダイヤと土休日ダイヤの祝日の突き合わせ結果を、行に出す文にする。そろっていれば null */
export function holidayStatusMessage(status: HolidayStatus): string | null {
    switch (status) {
        case 'aligned':
            return null;
        case 'weekday-only':
            return '平日ダイヤのみに登録されています';
        case 'holiday-only':
            return '土休日ダイヤのみに登録されています';
        case 'type-mismatch':
            return '平日ダイヤと土休日ダイヤの登録が逆です';
        case 'no-pair':
            return 'この日を含む定期ダイヤの組がありません';
    }
}
