import { isPlatformBrowser } from '@angular/common';
import {
    Component,
    inject,
    PLATFORM_ID,
    OnDestroy,
    OnInit,
    ChangeDetectionStrategy,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Title } from '@angular/platform-browser';
import {
    NavigationCancel,
    NavigationEnd,
    NavigationError,
    NavigationStart,
    Router,
} from '@angular/router';
import { watchState } from '@ngrx/signals';
import { filter, map } from 'rxjs/operators';
import { isChunkLoadError } from './core/errors/chunk-load-error';
import { toErrorMessage } from './core/errors/to-error-message';
import { QueryInvalidator } from './core/query-cache/query-invalidator';
import { AppUpdateService } from './core/services/app-update.service';
import { GoogleAnalyticsService } from './core/services/google-analytics.service';
import { NotificationService } from './core/services/notification.service';
import {
    readSocketSignal,
    SocketSignalType,
} from './core/services/socket-signal';
import { SocketService } from './core/services/socket.service';
import { StaleChunkReload } from './core/services/stale-chunk-reload';
import { TodaysListsRefresher } from './global-states/todays-lists-refresher';
import { UserState } from './global-states/user.state';
import { LayoutComponent } from './layout/layout.component';
import { LoadingService } from './shared/loading/loading.service';

@Component({
    selector: 'app-root',
    templateUrl: './app.component.html',
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [LayoutComponent],
})
export class AppComponent implements OnInit, OnDestroy {
    readonly #router = inject(Router);
    readonly #title = inject(Title);
    readonly #appUpdateService = inject(AppUpdateService);
    readonly #socketService = inject(SocketService);
    readonly #queryInvalidator = inject(QueryInvalidator);
    readonly #gaService = inject(GoogleAnalyticsService);
    readonly #loadingService = inject(LoadingService);
    readonly #notificationService = inject(NotificationService);
    readonly #userState = inject(UserState);
    readonly #staleChunkReload = inject(StaleChunkReload);

    constructor() {
        // 日の途中の臨時ダイヤの書き込みで、今日の組と運用を取り直す購読を始める
        if (isPlatformBrowser(inject(PLATFORM_ID))) {
            inject(TodaysListsRefresher);
        }

        // api が保存に成功したら、socket が {"type": …} を送ってくる。その種類の画面内キャッシュを捨てる
        // （古い sendSighting の転送 {action, data} は読み捨てる）
        this.#socketService
            .on()
            .pipe(
                map(readSocketSignal),
                filter((type): type is SocketSignalType => type !== null),
                takeUntilDestroyed(),
            )
            .subscribe((type) => this.#queryInvalidator.invalidateLocal(type));

        // socket が切れていた間・長く隠れていた間の合図は届かない。画面内キャッシュを捨てて取り直させる
        this.#socketService
            .resync()
            .pipe(takeUntilDestroyed())
            .subscribe(() => {
                this.#queryInvalidator.invalidateLocal('sighting');
                this.#queryInvalidator.invalidateLocal('timetable');
            });

        this.#router.events
            .pipe(
                filter<NavigationStart>((ev) => ev instanceof NavigationStart),
                takeUntilDestroyed(),
            )
            .subscribe(() => {
                this.#loadingService.open();
            });

        this.#router.events
            .pipe(
                filter<NavigationEnd>((ev) => ev instanceof NavigationEnd),
                takeUntilDestroyed(),
            )
            .subscribe((ev) => {
                this.#loadingService.close();
                // 最初の移動（読み込み直した直後のページ）では印を残す。消すと、その後の @defer の失敗で読み込み直し続ける
                if (ev.id > 1) {
                    this.#staleChunkReload.clear();
                }
                this.#gaService.sendPageView(
                    this.#title.getTitle(),
                    ev.urlAfterRedirects,
                );
            });

        // 編集する人と見るだけの人を分けて集計できるよう、ログインの状態を GA に載せる
        // 値が変わったその場で載せたいので、effect（描画の後に走る）でなく watchState で見る。
        // 最初の page_view より前に載っている必要がある
        let sent: { loggedIn: boolean; role: string | null } | undefined;
        watchState(this.#userState, () => {
            const loggedIn = this.#userState.isLoggedIn();
            const role = this.#userState.role();
            if (sent?.loggedIn === loggedIn && sent.role === role) return;
            sent = { loggedIn, role };
            this.#gaService.setUserProperties({ loggedIn, role });
        });

        this.#router.events
            .pipe(
                filter<NavigationCancel>(
                    (ev) => ev instanceof NavigationCancel,
                ),
                takeUntilDestroyed(),
            )
            .subscribe(() => {
                this.#loadingService.close();
            });

        this.#router.events
            .pipe(
                filter<NavigationError>((ev) => ev instanceof NavigationError),
                takeUntilDestroyed(),
            )
            .subscribe((ev) => {
                this.#loadingService.close();
                this.#gaService.sendEvent('page_load_error', {
                    error_message: toErrorMessage(ev.error),
                });
                // デプロイの後に古い版のまま移ると、古い版の部品はもう無い。丸ごと読み込み直して新しい版にする
                if (
                    isChunkLoadError(ev.error) &&
                    this.#staleChunkReload.reload(ev.url)
                ) {
                    return;
                }
                this.#notificationService.open(
                    'ページの読み込みに失敗しました',
                    'OK',
                );
            });
    }

    ngOnInit(): void {
        this.#socketService.connect();
    }

    ngOnDestroy(): void {
        this.#socketService.disconnect();
    }
}
