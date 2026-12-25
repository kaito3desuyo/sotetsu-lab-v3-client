import { FormationPeriod } from './formation-periods.util';
import { formatSlashDate } from '../../shared/modification-history.util';

/** 期間の見出し。始まりの日が無ければ「〜2019/4/28」、終わりの日が無ければ「2019/5/13〜」。 */
export const formatPeriodRange = (period: FormationPeriod): string => {
    const start = period.startDate ? formatSlashDate(period.startDate) : '';
    const end = period.endDate ? formatSlashDate(period.endDate) : '';
    return start || end ? `${start}〜${end}` : '期間不明';
};
