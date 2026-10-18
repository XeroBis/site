import { ChangeDetectionStrategy, ChangeDetectorRef, Component, OnInit, inject } from '@angular/core';

import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { ProjectsApiService } from '../../../core/projects-api.service';

@Component({
  selector: 'app-edit-project',
  standalone: true,
  imports: [FormsModule, RouterLink, TranslateModule],
  templateUrl: './edit-project.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EditProjectComponent implements OnInit {
  id = 0;
  name = '';
  description = '';
  githubLink = '';
  tags = '';

  loading = true;
  loadError = '';
  saving = false;
  saveError = '';

  private cdr = inject(ChangeDetectorRef);

  constructor(private route: ActivatedRoute, private api: ProjectsApiService, private router: Router, private translate: TranslateService) {}

  ngOnInit() {
    this.id = Number(this.route.snapshot.paramMap.get('id'));
    this.api.getProject(this.id).subscribe({
      next: (p) => {
        this.name = p.name;
        this.description = p.description ?? '';
        this.githubLink = p.github_link ?? '';
        this.tags = p.tags.map(t => t.name).join(', ');
        this.loading = false;
        this.cdr.markForCheck();
      },
      error: () => { this.loadError = this.translate.instant('EDIT_PROJECT.LOAD_ERROR'); this.loading = false; this.cdr.markForCheck(); },
    });
  }

  save() {
    const name = this.name.trim();
    if (!name) { this.saveError = this.translate.instant('EDIT_PROJECT.SAVE_ERROR_NAME'); return; }

    this.saving = true;
    this.saveError = '';

    this.api.updateProject(this.id, {
      name,
      description: this.description.trim() || null,
      github_link: this.githubLink.trim() || null,
      tags: this.tags.split(',').map(t => t.trim()).filter(Boolean),
    }).subscribe({
      next: () => this.router.navigate(['/projects']),
      error: (err) => { this.saveError = err?.error?.detail ?? this.translate.instant('EDIT_PROJECT.SAVE_ERROR_FAIL'); this.saving = false; this.cdr.markForCheck(); },
    });
  }
}
