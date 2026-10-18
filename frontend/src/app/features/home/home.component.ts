import { ChangeDetectionStrategy, ChangeDetectorRef, Component, OnInit, inject } from '@angular/core';

import { RouterLink } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { ProjectsApiService } from '../../core/projects-api.service';
import { AuthService } from '../../auth/auth.service';
import { Project } from '../../core/models';

@Component({
  selector: 'app-home',
  standalone: true,
  imports: [RouterLink, TranslateModule],
  templateUrl: './home.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HomeComponent implements OnInit {
  projects: Project[] = [];
  loading = true;
  error = '';

  private cdr = inject(ChangeDetectorRef);

  constructor(private api: ProjectsApiService, public auth: AuthService, private translate: TranslateService) {}

  ngOnInit() {
    this.api.listProjects().subscribe({
      next: (projects) => { this.projects = projects; this.loading = false; this.cdr.markForCheck(); },
      error: () => { this.error = this.translate.instant('HOME.LOAD_ERROR'); this.loading = false; this.cdr.markForCheck(); },
    });
  }
}
