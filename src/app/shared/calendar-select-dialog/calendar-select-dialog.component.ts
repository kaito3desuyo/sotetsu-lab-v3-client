import {
    ChangeDetectionStrategy,
    Component,
    inject,
    signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatSelectModule } from '@angular/material/select';
import { DateFnsPipe } from 'src/app/core/pipes/dateFns.pipe';
import { CalendarListState } from 'src/app/global-states/calendar-list.state';
import { CalendarService } from 'src/app/libs/calendar/usecase/calendar.service';
import { SpecialCalendarDetailsDto } from 'src/app/libs/calendar/usecase/dtos/special-calendar-details.dto';
import { CalendarDetailsDto } from 'src/app/libs/calendar/usecase/dtos/calendar-details.dto';

@Component({
    selector: 'app-calendar-select-dialog',
    templateUrl: './calendar-select-dialog.component.html',
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        FormsModule,
        MatButtonModule,
        MatFormFieldModule,
        MatIconModule,
        MatSelectModule,
        DateFnsPipe,
    ],
})
export class CalendarSelectDialogComponent {
    readonly #dialogRef =
        inject<
            MatDialogRef<
                CalendarSelectDialogComponent,
                CalendarDetailsDto['calendarId']
            >
        >(MatDialogRef);

    readonly calendars = inject(CalendarListState).calendars;

    /** 臨時ダイヤ。取れなければ空のまま（通常のダイヤだけを出す） */
    readonly specials = signal<SpecialCalendarDetailsDto[]>([]);

    selected: CalendarDetailsDto['calendarId'] | undefined = undefined;

    constructor() {
        inject(CalendarService)
            .findManySpecial()
            .pipe(takeUntilDestroyed())
            .subscribe({
                next: (specials) => this.specials.set(specials),
                error: (error: unknown) => console.error(error),
            });
    }

    close(calendarId?: CalendarDetailsDto['calendarId']): void {
        this.#dialogRef.close(calendarId);
    }
}
