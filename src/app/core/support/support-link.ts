import { GoogleAnalyticsService } from 'src/app/core/services/google-analytics.service';

/** 支援の入口（pixivFANBOX）の URL */
export const SUPPORT_URL = 'https://seapolis.fanbox.cc/';

/** 支援リンクを置いている場所（GA の placement） */
export type SupportLinkPlacement = 'nav' | 'top';

/** 支援リンクが押されたことを GA に送る */
export function sendSupportLinkEvent(
    ga: GoogleAnalyticsService,
    placement: SupportLinkPlacement,
): void {
    ga.sendEvent('support_link', { placement });
}
