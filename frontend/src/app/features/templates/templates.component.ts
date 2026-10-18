import { ChangeDetectionStrategy, ChangeDetectorRef, Component, OnInit, HostListener, DestroyRef, inject } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { ExercisesApiService } from '../../core/exercises-api.service';
import { TemplatesApiService } from '../../core/templates-api.service';
import { UsersApiService } from '../../core/users-api.service';
import { AuthService } from '../../auth/auth.service';
import { Equipment, Exercise, MuscleCreate, SetCreate, User, WorkoutEntryCreate, WorkoutExerciseOut, WorkoutTemplate } from '../../core/models';
import { MuscleSelectorComponent } from '../../shared/muscle-selector/muscle-selector.component';
import { CircuitRow, ExerciseRow, Row, blankCircuit, blankRow, defaultFields, moveCircuitRowDown, moveCircuitRowUp, moveRowDown, moveRowUp, rowToCreate } from '../workouts/add-workout/add-workout.component';

function flatExercises(t: WorkoutTemplate): WorkoutExerciseOut[] {
  return t.exercises.flatMap(entry => entry.type === 'circuit' ? entry.exercises : [entry]);
}

@Component({
  selector: 'app-templates',
  standalone: true,
  imports: [RouterLink, RouterLinkActive, FormsModule, TranslateModule, MuscleSelectorComponent, NgTemplateOutlet],
  templateUrl: './templates.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TemplatesComponent implements OnInit {
  templates: WorkoutTemplate[] = [];
  exercises: Exercise[] = [];
  users: User[] = [];
  selectedUserId: number | null = null;

  loading = true;
  error = '';
  formLoadError = '';

  showForm = false;

  // create form
  newName = '';
  newRows: Row[] = [blankRow()];
  formSaving = false;
  formError = '';

  confirmDeleteId: number | null = null;
  detailTemplate: WorkoutTemplate | null = null;
  detailSelectedExerciseIds = new Set<number>();

  private destroyRef = inject(DestroyRef);
  private cdr = inject(ChangeDetectorRef);

  constructor(
    private exercisesApi: ExercisesApiService,
    private templatesApi: TemplatesApiService,
    private usersApi: UsersApiService,
    public auth: AuthService,
    private translate: TranslateService,
  ) {}

  ngOnInit() {
    this.exercisesApi.listAllExercises().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (ex) => { this.exercises = ex; this.cdr.markForCheck(); },
      error: () => { this.formLoadError = this.translate.instant('WORKOUT_FORM.LOAD_ERROR_EXERCISES'); this.cdr.markForCheck(); },
    });
    this.usersApi.listUsers().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (users) => {
        this.users = users;
        if (this.auth.loggedIn()) this.selectedUserId = this.auth.userId();
        else if (users.length > 0) this.selectedUserId = users[0].id;
        this.cdr.markForCheck();
        this.loadTemplates();
      },
      error: () => this.loadTemplates(),
    });
  }

  onUserFilterChange() { this.loadTemplates(); }

  private loadTemplates() {
    this.loading = true;
    this.templatesApi.listTemplates(this.selectedUserId ?? undefined).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (t) => { this.templates = t; this.loading = false; this.cdr.markForCheck(); },
      error: () => { this.error = this.translate.instant('TEMPLATES.LOAD_ERROR'); this.loading = false; this.cdr.markForCheck(); },
    });
  }

  formExerciseType(row: ExerciseRow): 'strength' | 'cardio' | null {
    if (!row.exercise_id) return null;
    return this.exercises.find(e => e.id === row.exercise_id)?.type ?? null;
  }

  defaultFields(row: ExerciseRow): string[] { return defaultFields(row, this.exercises); }
  isFieldVisible(row: ExerciseRow, field: string): boolean {
    return row.showAllFields || this.defaultFields(row).includes(field);
  }

  addFormRow() { this.newRows.push(blankRow()); }
  addFormCircuit() { this.newRows.push(blankCircuit()); }
  removeFormRow(i: number) { this.newRows.splice(i, 1); }
  moveFormRowUp(i: number) { this.newRows = moveRowUp(this.newRows, i); }
  moveFormRowDown(i: number) { this.newRows = moveRowDown(this.newRows, i); }
  addCircuitFormRow(circuit: CircuitRow) { circuit.rows.push(blankRow()); }
  removeCircuitFormRow(circuit: CircuitRow, i: number) { circuit.rows.splice(i, 1); }
  moveCircuitFormRowUp(circuit: CircuitRow, i: number) { moveCircuitRowUp(circuit, i); }
  moveCircuitFormRowDown(circuit: CircuitRow, i: number) { moveCircuitRowDown(circuit, i); }
  addFormSet(row: ExerciseRow) { row.sets.push({ ...row.sets[row.sets.length - 1] }); }
  removeFormSet(row: ExerciseRow, si: number) { row.sets.splice(si, 1); }

  saveTemplate() {
    this.formError = '';
    if (!this.newName.trim()) { this.formError = this.translate.instant('TEMPLATES.ERR_NAME'); return; }
    if (this.newRows.length === 0) { this.formError = this.translate.instant('WORKOUT_FORM.ERR_ADD_EXERCISE'); return; }
    const exerciseRows = this.newRows.flatMap(r => r.kind === 'circuit' ? r.rows : [r]);
    for (let i = 0; i < exerciseRows.length; i++) {
      const r = exerciseRows[i];
      if (!r.exercise_id) { this.formError = this.translate.instant('WORKOUT_FORM.ERR_SELECT_EXERCISE', { n: i + 1 }); return; }
      if (r.sets.length === 0) { this.formError = this.translate.instant('WORKOUT_FORM.ERR_ADD_SET', { n: i + 1 }); return; }
    }

    const exercises: WorkoutEntryCreate[] = this.newRows.map(r => {
      if (r.kind === 'circuit') {
        return { type: 'circuit', name: r.name || null, duration_minutes: r.duration_minutes, rounds: r.rounds, exercises: r.rows.map(rowToCreate) as { type: 'exercise'; exercise_id: number; sets: SetCreate[] }[] };
      }
      return rowToCreate(r);
    });

    this.formSaving = true;
    this.templatesApi.createTemplate({ name: this.newName.trim(), exercises }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (t) => {
        this.templates = [t, ...this.templates].sort((a, b) => a.name.localeCompare(b.name));
        this.newName = '';
        this.newRows = [blankRow()];
        this.formSaving = false;
        this.showForm = false;
        this.cdr.markForCheck();
      },
      error: (err) => {
        this.formError = err?.error?.detail ?? this.translate.instant('TEMPLATES.SAVE_ERROR');
        this.formSaving = false;
        this.cdr.markForCheck();
      },
    });
  }

  delete(id: number) { this.confirmDeleteId = id; }

  confirmDelete() {
    if (this.confirmDeleteId === null) return;
    const id = this.confirmDeleteId;
    this.confirmDeleteId = null;
    this.templatesApi.deleteTemplate(id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => { this.templates = this.templates.filter(t => t.id !== id); this.cdr.markForCheck(); },
    });
  }

  flatExercises(t: WorkoutTemplate): WorkoutExerciseOut[] { return flatExercises(t); }

  openDetail(template: WorkoutTemplate) {
    this.detailTemplate = template;
    this.detailSelectedExerciseIds = new Set(flatExercises(template).map(ex => ex.id));
  }

  closeDetail() { this.detailTemplate = null; }

  toggleDetailExercise(id: number) {
    if (this.detailSelectedExerciseIds.has(id)) {
      this.detailSelectedExerciseIds.delete(id);
    } else {
      this.detailSelectedExerciseIds.add(id);
    }
    this.detailSelectedExerciseIds = new Set(this.detailSelectedExerciseIds);
  }

  get detailFilteredMuscles(): MuscleCreate[] {
    if (!this.detailTemplate) return [];
    const totals = new Map<string, number>();
    for (const ex of flatExercises(this.detailTemplate)) {
      if (!this.detailSelectedExerciseIds.has(ex.id)) continue;
      for (const m of ex.exercise.muscles) {
        totals.set(m.name, (totals.get(m.name) ?? 0) + m.intensity);
      }
    }
    return Array.from(totals.entries()).map(([name, sum]) => ({ name, intensity: Math.min(sum, 3) }));
  }

  get detailFilteredEquipments(): Equipment[] {
    if (!this.detailTemplate) return [];
    const seen = new Map<number, Equipment>();
    for (const ex of flatExercises(this.detailTemplate)) {
      if (!this.detailSelectedExerciseIds.has(ex.id)) continue;
      for (const eq of ex.exercise.equipments ?? []) {
        if (!seen.has(eq.id)) seen.set(eq.id, eq);
      }
    }
    return Array.from(seen.values()).sort((a, b) => a.name.localeCompare(b.name));
  }

  @HostListener('document:keydown.escape')
  onEscape() { this.detailTemplate = null; }

  formatDuration(seconds: number): string {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return m > 0 ? `${m}m ${s}s` : `${s}s`;
  }
}
