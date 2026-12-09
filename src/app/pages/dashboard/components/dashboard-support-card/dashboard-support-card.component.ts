import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { GoogleAnalyticsService } from 'src/app/core/services/google-analytics.service';
import {
    SUPPORT_URL,
    sendSupportLinkEvent,
} from 'src/app/core/support/support-link';

/** トップの一番下に置く、pixivFANBOX への支援の入口 */
@Component({
    selector: 'app-dashboard-support-card',
    templateUrl: './dashboard-support-card.component.html',
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: { class: 'tw-block' },
})
export class DashboardSupportCardComponent {
    readonly #ga = inject(GoogleAnalyticsService);

    readonly supportUrl = SUPPORT_URL;

    onLinkClick(): void {
        sendSupportLinkEvent(this.#ga, 'top');
    }
}
