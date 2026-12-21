import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { patchState } from '@ngrx/signals';
import { unprotected } from '@ngrx/signals/testing';
import { of } from 'rxjs';
import { NotificationService } from 'src/app/core/services/notification.service';
import { UserState } from 'src/app/global-states/user.state';
import { CalendarService } from 'src/app/libs/calendar/usecase/calendar.service';
import {
    DayPattern,
    RegularTimetableDto,
} from 'src/app/libs/calendar/usecase/dtos/regular-timetable.dto';
import { AdminRegularTimetableComponent } from './admin-regular-timetable.component';
import { AdminRegularTimetableService } from './services/admin-regular-timetable.service';

function row(
    id: string,
    dayPattern: DayPattern,
    startDate: string,
    endDate: string | null,
): RegularTimetableDto {
    return {
        calendarId: id,
        serviceId: 'sv',
        calendarName: `名前${id}`,
        sunday: false,
        monday: false,
        tuesday: false,
        wednesday: false,
        thursday: false,
        friday: false,
        saturday: false,
        startDate,
        endDate,
        createdAt: '',
        updatedAt: '',
        dayPattern,
        operationCount: 105,
        tripCount: 1869,
        childCalendarIds: [],
    };
}

const ROWS = [
    row('W2', 'weekday', '2999-03-13', null),
    row('H2', 'holiday', '2999-03-13', null),
    row('W1', 'weekday', '2026-03-14', '2999-03-12'),
    row('O1', 'other', '2026-03-14', '2999-03-12'),
    row('H1', 'holiday', '2026-03-14', '2999-03-12'),
];

describe('AdminRegularTimetableComponent', () => {
    let fixture: ComponentFixture<AdminRegularTimetableComponent>;
    const calendarService = { findManyRegular: jest.fn() };

    async function setup(role: string): Promise<HTMLElement> {
        calendarService.findManyRegular.mockReturnValue(of(ROWS));
        await TestBed.configureTestingModule({
            imports: [AdminRegularTimetableComponent, NoopAnimationsModule],
            providers: [
                provideRouter([]),
                AdminRegularTimetableService,
                { provide: CalendarService, useValue: calendarService },
                { provide: NotificationService, useValue: { open: jest.fn() } },
            ],
        }).compileComponents();
        patchState(unprotected(TestBed.inject(UserState)), {
            role: role as 'manager',
        });
        fixture = TestBed.createComponent(AdminRegularTimetableComponent);
        fixture.detectChanges();
        await fixture.whenStable();
        fixture.detectChanges();
        return fixture.nativeElement as HTMLElement;
    }

    it('manager にのみ「改正を作る」と ⋮ を出す', async () => {
        let el = await setup('manager');
        expect(
            el.querySelector('[data-testid="revision-create"]'),
        ).not.toBeNull();
        expect(
            el.querySelectorAll('[data-testid="revision-menu"]').length,
        ).toBe(1);
        TestBed.resetTestingModule();
        el = await setup('editor');
        expect(el.querySelector('[data-testid="revision-create"]')).toBeNull();
        expect(el.querySelector('[data-testid="revision-menu"]')).toBeNull();
    });

    it('行は /admin/regular-timetable/<id> へのリンク', async () => {
        const el = await setup('manager');
        const rows = el.querySelectorAll('[data-testid="regular-row"]');
        expect(rows.length).toBe(5);
        expect(rows[0].tagName).toBe('A');
        expect(rows[0]).toHaveAttribute('href', '/admin/regular-timetable/W2');
        expect(rows[0]).toHaveTextContent(/2999\/3\/13〜/);
        expect(rows[0]).toHaveTextContent(/運用 105・列車 1869/);
        expect(rows[2]).toHaveTextContent(/2026\/3\/14〜2999\/3\/12/);
    });

    it('曜日の指定なしの行に「曜日の指定なし」を添える', async () => {
        const el = await setup('manager');
        const rows = el.querySelectorAll('[data-testid="regular-row"]');
        expect(rows[3]).toHaveTextContent(/曜日の指定なし/);
        expect(rows[2]).not.toHaveTextContent(/曜日の指定なし/);
    });

    it('ページ名と同じ見出しも説明文も置かない', async () => {
        const el = await setup('manager');
        const headings = Array.from(el.querySelectorAll('h1, h2, h3')).map(
            (h) => h.textContent?.trim(),
        );
        expect(headings).toEqual(['2999/3/13 改正', '2026/3/14 改正']);
        expect(el).not.toHaveTextContent(/定期ダイヤ /);
    });
});
