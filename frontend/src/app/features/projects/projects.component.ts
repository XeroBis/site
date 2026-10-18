import { ChangeDetectionStrategy, ChangeDetectorRef, Component, OnInit, DestroyRef, inject } from '@angular/core';

import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { ProjectsApiService } from '../../core/projects-api.service';
import { Project } from '../../core/models';

@Component({
  selector: 'app-projects',
  standalone: true,
  imports: [FormsModule, RouterLink, TranslateModule],
  templateUrl: './projects.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProjectsComponent implements OnInit {
  projects: Project[] = [];
  loading = true;
  error = '';

  page = 0;
  readonly pageSize = 20;
  hasMore = false;

  newName = '';
  newDescription = '';
  newGithubLink = '';
  newTags = '';
  saving = false;
  saveError = '';
  saveSuccess = '';

  private destroyRef = inject(DestroyRef);
  private cdr = inject(ChangeDetectorRef);

  constructor(private api: ProjectsApiService, private translate: TranslateService) {}

  ngOnInit() { this.loadProjects(); }

  prevPage() { if (this.page > 0) { this.page--; this.loadProjects(); } }
  nextPage() { if (this.hasMore) { this.page++; this.loadProjects(); } }

  loadProjects() {
    this.loading = true;
    this.api.listProjects(this.pageSize, this.page * this.pageSize).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (projects) => { this.hasMore = projects.length === this.pageSize; this.projects = projects; this.loading = false; this.cdr.markForCheck(); },
      error: () => { this.error = this.translate.instant('PROJECTS.LOAD_ERROR'); this.loading = false; this.cdr.markForCheck(); },
    });
  }

  addProject() {
    const name = this.newName.trim();
    if (!name) { this.saveError = this.translate.instant('PROJECTS.SAVE_ERROR_NAME'); return; }

    const tags = this.newTags.split(',').map(t => t.trim()).filter(Boolean);
    this.saving = true;
    this.saveError = '';
    this.saveSuccess = '';

    this.api.createProject({
      name,
      description: this.newDescription.trim() || null,
      github_link: this.newGithubLink.trim() || null,
      tags,
    }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (project) => {
        this.projects = [project, ...this.projects];
        this.newName = '';
        this.newDescription = '';
        this.newGithubLink = '';
        this.newTags = '';
        this.saving = false;
        this.saveSuccess = this.translate.instant('PROJECTS.ADDED', { name: project.name });
        this.cdr.markForCheck();
        setTimeout(() => { this.saveSuccess = ''; this.cdr.markForCheck(); }, 3000);
      },
      error: (err) => { this.saveError = err?.error?.detail ?? this.translate.instant('PROJECTS.SAVE_ERROR_FAIL'); this.saving = false; this.cdr.markForCheck(); },
    });
  }

  delete(id: number) {
    this.api.deleteProject(id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => { this.projects = this.projects.filter(p => p.id !== id); this.cdr.markForCheck(); },
      error: () => { this.saveError = this.translate.instant('PROJECTS.DELETE_ERROR'); this.cdr.markForCheck(); },
    });
  }
}
