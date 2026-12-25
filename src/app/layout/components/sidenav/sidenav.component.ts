import {
    ChangeDetectionStrategy,
    Component,
    computed,
    inject,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { filter, map } from 'rxjs';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatListModule } from '@angular/material/list';
import { MatSelectModule } from '@angular/material/select';
import {
    IsActiveMatchOptions,
    NavigationEnd,
    Router,
    RouterLink,
    RouterLinkActive,
} from '@angular/router';
import { GoogleAnalyticsService } from 'src/app/core/services/google-analytics.service';
import {
    SUPPORT_URL,
    sendSupportLinkEvent,
} from 'src/app/core/support/support-link';
import { AgencyListState } from 'src/app/global-states/agency-list.state';
import { RouteStationListState } from 'src/app/global-states/route-station-list.state';
import { TodaysCalendarListState } from 'src/app/global-states/todays-calendar-list.state';
import { UserState } from 'src/app/global-states/user.state';
import { CalendarDetailsDto } from 'src/app/libs/calendar/usecase/dtos/calendar-details.dto';
import { StationDetailsDto } from 'src/app/libs/station/usecase/dtos/station-details.dto';
import { ETripDirection } from 'src/app/libs/trip/usecase/enums/trip.enum';
import { LazyOptionsDirective } from 'src/app/shared/lazy-options/lazy-options.directive';
import { buildStationGroups } from 'src/app/shared/station-groups.util';

/** 列車の一覧と、追加・コピー・編集の画面（行列パラメータ・クエリ付きも含む） */
const TRIPS_SECTION_URL = /^\/admin\/(?:trips|timetable)(?:[/;?#]|$)/;

@Component({
    selector: 'app-sidenav',
    templateUrl: './sidenav.component.html',
    styleUrl: './sidenav.component.scss',
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        RouterLink,
        RouterLinkActive,
        ReactiveFormsModule,
        MatListModule,
        MatIconModule,
        MatFormFieldModule,
        MatSelectModule,
        LazyOptionsDirective,
    ],
})
export class SidenavComponent {
    readonly #fb = inject(FormBuilder);
    readonly #todaysCalendarListState = inject(TodaysCalendarListState);
    readonly #routeStationListState = inject(RouteStationListState);
    readonly #agencyListState = inject(AgencyListState);
    readonly #userState = inject(UserState);
    readonly #ga = inject(GoogleAnalyticsService);
    readonly #router = inject(Router);

    /**
     * 列車の一覧（/admin/trips）と、追加・コピー・編集（/admin/timetable/**）のどれを開いていても「列車」を現在地にする。
     * リンク先は /admin/trips だけなので、routerLinkActive の部分一致では /admin/timetable/** に付かない
     */
    readonly isTripsSectionUrl = toSignal(
        this.#router.events.pipe(
            filter((event) => event instanceof NavigationEnd),
            map((event) => TRIPS_SECTION_URL.test(event.urlAfterRedirects)),
        ),
        {
            initialValue: TRIPS_SECTION_URL.test(this.#router.url),
        },
    );

    readonly supportUrl = SUPPORT_URL;

    onSupportLinkClick(): void {
        sendSupportLinkEvent(this.#ga, 'nav');
    }

    readonly stationId = this.#fb.control<string>('');

    /**
     * 上り/下りリンクの現在地判定オプション。
     *
     * 両者は同一パスで matrix パラメータ `trip_direction` だけが異なる。
     * `routerLinkActive` の既定は部分一致なので、matrix パラメータを持たない
     * `/timetable/all-line` が両方に一致し 2 件同時に光ってしまう。
     * かつ `{ exact: true }` は内部的に `matrixParams: 'ignored'` へ展開されるため
     * この区別には使えない。よって matrixParams まで exact を明示する。
     */
    readonly timetableLinkActiveOptions: IsActiveMatchOptions = {
        paths: 'exact',
        matrixParams: 'exact',
        queryParams: 'exact',
        fragment: 'ignored',
    };

    /** 投稿管理は editor / manager にだけ出す */
    readonly canModerate = this.#userState.canModerate;

    /** 列車の追加・臨時ダイヤ（時刻表の編集）は editor / manager にだけ出す */
    readonly canEditTimetable = this.#userState.canEditTimetable;

    /** 改造の記録は manager にだけ出す */
    readonly isManager = this.#userState.isManager;

    /** 「管理」の見出しは、開ける画面が 1 つでもある人にだけ出す */
    readonly canOpenAdmin = computed(
        () => this.canModerate() || this.canEditTimetable() || this.isManager(),
    );

    /** マイページ（自分の目撃投稿）は、ログイン中で viewer でない人にだけ出す */
    readonly canShowMyPage = computed(
        () => this.#userState.isLoggedIn() && !this.#userState.isViewer(),
    );

    readonly todaysCalendarId = this.#todaysCalendarListState.todaysCalendarId;
    readonly #routeStations = this.#routeStationListState.routeStations;
    readonly #agencies = this.#agencyListState.agencies;

    /** 駅 select の選択肢（「会社名 路線名」でまとめる。駅別時刻表・検索カードと共通）。 */
    readonly stationGroups = computed(() =>
        buildStationGroups(this.#routeStations(), this.#agencies()),
    );
    readonly selectedStationId = toSignal(this.stationId.valueChanges);

    /** 上り/下りリンクの行き先名。駅を選べば駅別時刻表、選ばなければ全線時刻表へ飛ぶ。 */
    readonly timetableLinkPrefix = computed(() => {
        if (!this.selectedStationId()) {
            return '全線時刻表';
        }
        return this.selectedStation()?.stationName ?? '駅別時刻表';
    });

    /** 選んでいる駅。選択肢を作る前（lazy-options）も select の表示に使う。 */
    readonly selectedStation = computed(() => {
        const selectedStationId = this.selectedStationId();
        if (!selectedStationId) return undefined;
        return this.stationGroups()
            .flatMap((group) => group.stations)
            .find((o) => o.stationId === selectedStationId);
    });

    readonly inboundTimetableLink = computed(() => {
        const todaysCalendarId = this.todaysCalendarId();
        const selectedStationId = this.selectedStationId();

        return this.#generateTimetableLink({
            todaysCalendarId,
            selectedStationId,
            tripDirection: ETripDirection.INBOUND,
        });
    });
    readonly outboundTimetableLink = computed(() => {
        const todaysCalendarId = this.todaysCalendarId();
        const selectedStationId = this.selectedStationId();

        return this.#generateTimetableLink({
            todaysCalendarId,
            selectedStationId,
            tripDirection: ETripDirection.OUTBOUND,
        });
    });

    /** 運用表へのリンク。ダイヤが無いときは calendar_id を付けない */
    readonly operationTableLink = computed(() => {
        const todaysCalendarId = this.todaysCalendarId();
        return [
            '/operation/table',
            ...(todaysCalendarId ? [{ calendar_id: todaysCalendarId }] : []),
        ];
    });

    #generateTimetableLink(params: {
        todaysCalendarId: CalendarDetailsDto['calendarId'] | undefined;
        selectedStationId: StationDetailsDto['stationId'] | null | undefined;
        tripDirection: ETripDirection;
    }): [string, string, {}] {
        const { todaysCalendarId, selectedStationId, tripDirection } = params;
        // ダイヤが無いとき calendar_id=undefined を出さない（不正な値として 404 になる）
        const calendarParam = todaysCalendarId
            ? { calendar_id: todaysCalendarId }
            : {};

        if (selectedStationId) {
            return [
                '/timetable',
                'station',
                {
                    ...calendarParam,
                    station_id: selectedStationId,
                    trip_direction: String(tripDirection),
                },
            ];
        } else {
            return [
                '/timetable',
                'all-line',
                {
                    ...calendarParam,
                    trip_direction: String(tripDirection),
                },
            ];
        }
    }
}
