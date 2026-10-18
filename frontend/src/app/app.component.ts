import { ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterOutlet, RouterLink, RouterLinkActive } from '@angular/router';
import { filter } from 'rxjs';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { AuthService } from './auth/auth.service';
import { environment } from '../environments/environment';

const WORKOUT_PATHS = ['/dashboard', '/workouts', '/templates', '/circuits', '/exercises', '/equipments'];

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet, RouterLink, RouterLinkActive, TranslateModule],
  templateUrl: './app.component.html',
  styleUrl: './app.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AppComponent {
  currentLang = 'fr';
  menuOpen = false;
  appsUrl = `${environment.authServiceUrl}/`;

  private cdr = inject(ChangeDetectorRef);
  private destroyRef = inject(DestroyRef);

  constructor(public auth: AuthService, private translate: TranslateService, private router: Router) {
    this.currentLang = this.auth.language() ?? 'fr';
    this.translate.use(this.currentLang);
    this.router.events.pipe(
      filter(e => e instanceof NavigationEnd),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(() => this.cdr.markForCheck());
  }

  get isWorkoutActive(): boolean {
    return WORKOUT_PATHS.some(p => this.router.url === p || this.router.url.startsWith(p + '/'));
  }

  /** Only reachable while logged out (see app.component.html) — logged-in
   * users manage their language at auth-service's home page instead, so
   * this never needs to persist anything. */
  toggleLang() {
    this.currentLang = this.currentLang === 'en' ? 'fr' : 'en';
    this.translate.use(this.currentLang);
  }

  toggleMenu() {
    this.menuOpen = !this.menuOpen;
  }

  closeMenu() {
    this.menuOpen = false;
  }
}
