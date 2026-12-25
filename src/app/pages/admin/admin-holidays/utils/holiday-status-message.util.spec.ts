import { holidayStatusMessage } from './holiday-status-message.util';

describe('holidayStatusMessage', () => {
    it('aligned は null', () => {
        expect(holidayStatusMessage('aligned')).toBeNull();
    });

    it.each([
        ['weekday-only', '平日ダイヤのみに登録されています'],
        ['holiday-only', '土休日ダイヤのみに登録されています'],
        ['type-mismatch', '平日ダイヤと土休日ダイヤの登録が逆です'],
        ['no-pair', 'この日を含む定期ダイヤの組がありません'],
    ] as const)('%s の文', (status, message) => {
        expect(holidayStatusMessage(status)).toBe(message);
    });
});
