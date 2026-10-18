import { ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, EventEmitter, HostListener, Input, OnInit, Output, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { TemplatesApiService } from '../../../core/templates-api.service';
import { Workout, WorkoutEntryCreate, WorkoutTemplate } from '../../../core/models';

@Component({
  selector: 'app-save-as-template-modal',
  standalone: true,
  imports: [FormsModule, TranslateModule],
  templateUrl: './save-as-template-modal.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SaveAsTemplateModalComponent implements OnInit {
  @Input() workout!: Workout;
  @Output() readonly saved = new EventEmitter<WorkoutTemplate>();
  @Output() readonly closed = new EventEmitter<void>();

  mode: 'create' | 'replace' = 'create';
  name = '';
  templates: WorkoutTemplate[] = [];
  selectedTemplateId: number | null = null;
  saving = false;
  error = '';

  private destroyRef = inject(DestroyRef);
  private cdr = inject(ChangeDetectorRef);

  constructor(private templatesApi: TemplatesApiService, private translate: TranslateService) {}

  ngOnInit() {
    this.templatesApi.listTemplates().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (t) => { this.templates = t; this.cdr.markForCheck(); },
      error: () => {},
    });
  }

  confirm() {
    const exercises = this.buildExercises();
    if (this.mode === 'create') {
      if (!this.name.trim()) return;
      this.saving = true;
      this.templatesApi.createTemplate({ name: this.name.trim(), exercises }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: (t) => { this.saving = false; this.saved.emit(t); this.cdr.markForCheck(); },
        error: (err) => {
          this.error = err?.error?.detail ?? this.translate.instant('TEMPLATES.SAVE_ERROR');
          this.saving = false;
          this.cdr.markForCheck();
        },
      });
    } else {
      if (!this.selectedTemplateId) return;
      const template = this.templates.find(t => t.id === this.selectedTemplateId);
      if (!template) return;
      this.saving = true;
      this.templatesApi.updateTemplate(this.selectedTemplateId, { name: template.name, exercises }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: (t) => { this.saving = false; this.saved.emit(t); this.cdr.markForCheck(); },
        error: (err) => {
          this.error = err?.error?.detail ?? this.translate.instant('TEMPLATES.SAVE_ERROR');
          this.saving = false;
          this.cdr.markForCheck();
        },
      });
    }
  }

  get canConfirm(): boolean {
    if (this.saving) return false;
    if (this.mode === 'create') return !!this.name.trim();
    return !!this.selectedTemplateId;
  }

  private buildExercises(): WorkoutEntryCreate[] {
    return this.workout.exercises.map(entry => {
      if (entry.type === 'circuit') {
        return {
          type: 'circuit',
          name: entry.name,
          duration_minutes: entry.duration_minutes,
          rounds: entry.rounds,
          exercises: entry.exercises.map(ex => ({ type: 'exercise' as const, exercise_id: ex.exercise_id, sets: ex.sets.map(s => ({ ...s })) })),
        };
      }
      return { type: 'exercise', exercise_id: entry.exercise_id, sets: entry.sets.map(s => ({ ...s })) };
    });
  }

  @HostListener('document:keydown.escape')
  onEscape() { this.closed.emit(); }
}
