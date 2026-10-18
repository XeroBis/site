import { ChangeDetectionStrategy, ChangeDetectorRef, Component, OnInit, DestroyRef, inject } from '@angular/core';

import { FormsModule } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { forkJoin } from 'rxjs';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { EquipmentsApiService } from '../../core/equipments-api.service';
import { ExercisesApiService } from '../../core/exercises-api.service';
import { TemplatesApiService } from '../../core/templates-api.service';
import { UsersApiService } from '../../core/users-api.service';
import { WorkoutsApiService } from '../../core/workouts-api.service';
import { AuthService } from '../../auth/auth.service';
import { ExerciseCreate, TemplateUserExport, User, WorkoutExport, WorkoutImportResult, WorkoutUserExport, EquipmentImportResult, TemplateImportResult } from '../../core/models';
import { ImportExportSectionComponent } from '../../shared/import-export-section/import-export-section.component';

function validateWorkoutExercise(ex: unknown, prefix: string): string | null {
  if (!ex || typeof ex !== 'object') return `${prefix}: must be an object`;
  const e = ex as Record<string, unknown>;
  if (e['type'] === 'circuit') {
    if (!Array.isArray(e['exercises'])) return `${prefix}: circuit missing array field "exercises"`;
    for (let i = 0; i < (e['exercises'] as unknown[]).length; i++) {
      const err = validateWorkoutExercise((e['exercises'] as unknown[])[i], `${prefix}.exercises[${i}]`);
      if (err) return err;
    }
    return null;
  }
  if (
    e['type'] !== 'exercise' &&
    e['type'] !== 'strength' &&
    e['type'] !== 'cardio'
  ) {
    return `${prefix}: type must be "exercise", "circuit", "strength", or "cardio"`;
  }
  if (typeof e['exercise_name'] !== 'string') return `${prefix}: missing string field "exercise_name"`;
  if (e['type'] === 'strength') {
    if (!Array.isArray(e['sets'])) return `${prefix}: missing array field "sets"`;
    for (let i = 0; i < (e['sets'] as unknown[]).length; i++) {
      const s = (e['sets'] as unknown[])[i] as Record<string, unknown>;
      if (typeof s['reps'] !== 'number') return `${prefix}.sets[${i}]: missing number field "reps"`;
      if (typeof s['weight_kg'] !== 'number') return `${prefix}.sets[${i}]: missing number field "weight_kg"`;
    }
  } else if (e['type'] === 'cardio') {
    // new format: sets array; old format: intervals/duration_s flat fields
    if (!Array.isArray(e['sets']) && typeof e['intervals'] !== 'number' && typeof e['duration_s'] !== 'number') {
      return `${prefix}: cardio exercise must have "sets" array or legacy "intervals"/"duration_s" fields`;
    }
  } else if (!Array.isArray(e['sets'])) {
    return `${prefix}: missing array field "sets"`;
  }
  return null;
}

function validateWorkout(w: unknown, prefix: string): string | null {
  if (!w || typeof w !== 'object') return `${prefix}: must be an object`;
  const obj = w as Record<string, unknown>;
  if (typeof obj['date'] !== 'string') return `${prefix}: missing string field "date"`;
  if (typeof obj['duration_minutes'] !== 'number') return `${prefix}: missing number field "duration_minutes"`;
  if (!Array.isArray(obj['exercises'])) return `${prefix}: missing array field "exercises"`;
  for (let i = 0; i < (obj['exercises'] as unknown[]).length; i++) {
    const err = validateWorkoutExercise((obj['exercises'] as unknown[])[i], `${prefix}.exercises[${i}]`);
    if (err) return err;
  }
  return null;
}

function validateWorkoutsArray(raw: unknown[]): string | null {
  const isMulti = raw.length > 0 && typeof (raw[0] as Record<string, unknown>)['user_email'] === 'string';
  for (let i = 0; i < raw.length; i++) {
    const item = raw[i] as Record<string, unknown>;
    if (!item || typeof item !== 'object') return `[${i}]: must be an object`;
    if (isMulti) {
      if (typeof item['user_email'] !== 'string') return `[${i}]: missing string field "user_email"`;
      if (!Array.isArray(item['workouts'])) return `[${i}]: missing array field "workouts"`;
      for (let j = 0; j < (item['workouts'] as unknown[]).length; j++) {
        const err = validateWorkout((item['workouts'] as unknown[])[j], `[${i}].workouts[${j}]`);
        if (err) return err;
      }
    } else {
      const err = validateWorkout(item, `[${i}]`);
      if (err) return err;
    }
  }
  return null;
}

function validateExercisesArray(raw: unknown[]): string | null {
  for (let i = 0; i < raw.length; i++) {
    const item = raw[i] as Record<string, unknown>;
    if (!item || typeof item !== 'object') return `[${i}]: must be an object`;
    if (typeof item['name'] !== 'string') return `[${i}]: missing string field "name"`;
    if (item['type'] !== 'strength' && item['type'] !== 'cardio') return `[${i}]: type must be "strength" or "cardio"`;
    if (!Array.isArray(item['muscles'])) return `[${i}]: missing array field "muscles"`;
    if (!Array.isArray(item['equipments'])) return `[${i}]: missing array field "equipments"`;
    for (let j = 0; j < (item['muscles'] as unknown[]).length; j++) {
      const m = (item['muscles'] as unknown[])[j] as Record<string, unknown>;
      if (typeof m['name'] !== 'string') return `[${i}].muscles[${j}]: missing string field "name"`;
      if (typeof m['intensity'] !== 'number') return `[${i}].muscles[${j}]: missing number field "intensity"`;
    }
  }
  return null;
}

function validateTemplatesArray(raw: unknown[]): string | null {
  for (let i = 0; i < raw.length; i++) {
    const item = raw[i] as Record<string, unknown>;
    if (!item || typeof item !== 'object') return `[${i}]: must be an object`;
    if (typeof item['user_email'] !== 'string') return `[${i}]: missing string field "user_email"`;
    if (!Array.isArray(item['templates'])) return `[${i}]: missing array field "templates"`;
    for (let j = 0; j < (item['templates'] as unknown[]).length; j++) {
      const t = (item['templates'] as unknown[])[j] as Record<string, unknown>;
      if (typeof t['name'] !== 'string') return `[${i}].templates[${j}]: missing string field "name"`;
      if (!Array.isArray(t['exercises'])) return `[${i}].templates[${j}]: missing array field "exercises"`;
      for (let k = 0; k < (t['exercises'] as unknown[]).length; k++) {
        const err = validateWorkoutExercise((t['exercises'] as unknown[])[k], `[${i}].templates[${j}].exercises[${k}]`);
        if (err) return err;
      }
    }
  }
  return null;
}

@Component({
  selector: 'app-admin',
  standalone: true,
  imports: [FormsModule, TranslateModule, ImportExportSectionComponent],
  templateUrl: './admin.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminComponent implements OnInit {
  tab: 'users' | 'workouts' = 'users';
  users: User[] = [];
  usersLoading = false;

  selectedWorkoutsUserIds = new Set<number>();
  selectedTemplatesUserIds = new Set<number>();

  workoutsImporting = false;
  workoutsImportResult = '';
  workoutsImportError = '';
  workoutsImportIgnored: string[] = [];

  exercisesImporting = false;
  exercisesImportResult = '';
  exercisesImportError = '';
  exercisesImportIgnored: string[] = [];

  equipmentsImporting = false;
  equipmentsImportResult = '';
  equipmentsImportError = '';
  equipmentsImportIgnored: string[] = [];

  templatesImporting = false;
  templatesImportResult = '';
  templatesImportError = '';
  templatesImportIgnored: string[] = [];

  private destroyRef = inject(DestroyRef);
  private cdr = inject(ChangeDetectorRef);

  constructor(
    private equipmentsApi: EquipmentsApiService,
    private exercisesApi: ExercisesApiService,
    private templatesApi: TemplatesApiService,
    private usersApi: UsersApiService,
    private workoutsApi: WorkoutsApiService,
    public auth: AuthService,
    private translate: TranslateService,
  ) {}

  ngOnInit() {
    this.usersLoading = true;
    this.usersApi.listUsers().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: users => {
        this.users = users;
        users.forEach(u => {
          this.selectedWorkoutsUserIds.add(u.id);
          this.selectedTemplatesUserIds.add(u.id);
        });
        this.usersLoading = false;
        this.cdr.markForCheck();
      },
      error: () => { this.usersLoading = false; this.cdr.markForCheck(); },
    });
  }

  toggleWorkoutsUser(id: number) {
    if (this.selectedWorkoutsUserIds.has(id)) this.selectedWorkoutsUserIds.delete(id);
    else this.selectedWorkoutsUserIds.add(id);
    this.selectedWorkoutsUserIds = new Set(this.selectedWorkoutsUserIds);
  }

  allWorkoutsSelected() { return this.users.every(u => this.selectedWorkoutsUserIds.has(u.id)); }

  toggleAllWorkoutsUsers() {
    if (this.allWorkoutsSelected()) this.selectedWorkoutsUserIds.clear();
    else this.users.forEach(u => this.selectedWorkoutsUserIds.add(u.id));
    this.selectedWorkoutsUserIds = new Set(this.selectedWorkoutsUserIds);
  }

  toggleTemplatesUser(id: number) {
    if (this.selectedTemplatesUserIds.has(id)) this.selectedTemplatesUserIds.delete(id);
    else this.selectedTemplatesUserIds.add(id);
    this.selectedTemplatesUserIds = new Set(this.selectedTemplatesUserIds);
  }

  allTemplatesSelected() { return this.users.every(u => this.selectedTemplatesUserIds.has(u.id)); }

  toggleAllTemplatesUsers() {
    if (this.allTemplatesSelected()) this.selectedTemplatesUserIds.clear();
    else this.users.forEach(u => this.selectedTemplatesUserIds.add(u.id));
    this.selectedTemplatesUserIds = new Set(this.selectedTemplatesUserIds);
  }

  private download(data: unknown, filename: string) {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }

  exportWorkouts() {
    const ids = Array.from(this.selectedWorkoutsUserIds);
    if (!ids.length) return;
    this.workoutsApi.exportWorkoutsMulti(ids).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (data) => this.download(data, 'workouts.json'),
    });
  }

  deleteAllWorkouts() {
    const ids = Array.from(this.selectedWorkoutsUserIds);
    if (!ids.length) return;
    forkJoin(ids.map(id => this.workoutsApi.deleteAllWorkouts(id))).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({ next: () => {} });
  }

  onImportWorkoutsFile(event: Event) {
    const file = (event.target as HTMLInputElement).files?.[0];
    if (!file) return;
    this.workoutsImportError = '';
    this.workoutsImportResult = '';
    this.workoutsImportIgnored = [];
    const reader = new FileReader();
    reader.onload = () => {
      let raw: unknown;
      try {
        raw = JSON.parse(reader.result as string);
        if (!Array.isArray(raw)) throw new Error();
      } catch {
        this.workoutsImportError = this.translate.instant('WORKOUTS.IMPORT_INVALID');
        (event.target as HTMLInputElement).value = '';
        this.cdr.markForCheck();
        return;
      }
      const validationError = validateWorkoutsArray(raw);
      if (validationError) {
        this.workoutsImportError = `${this.translate.instant('WORKOUTS.IMPORT_INVALID')}: ${validationError}`;
        (event.target as HTMLInputElement).value = '';
        this.cdr.markForCheck();
        return;
      }
      const isMulti = raw.length > 0 && typeof (raw[0] as any).user_email === 'string';
      const request$ = isMulti
        ? this.workoutsApi.importWorkoutsMulti(raw as WorkoutUserExport[])
        : this.workoutsApi.importWorkouts(raw as WorkoutExport[]);
      this.workoutsImporting = true;
      request$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: (res: WorkoutImportResult) => {
          this.workoutsImporting = false;
          this.workoutsImportResult = this.translate.instant('WORKOUTS.IMPORT_SUCCESS', { created: res.created, skipped: res.skipped });
          this.workoutsImportIgnored = res.ignored;
          this.cdr.markForCheck();
          setTimeout(() => { this.workoutsImportResult = ''; this.cdr.markForCheck(); }, 4000);
        },
        error: () => {
          this.workoutsImporting = false;
          this.workoutsImportError = this.translate.instant('WORKOUTS.IMPORT_ERROR');
          this.cdr.markForCheck();
        },
      });
      (event.target as HTMLInputElement).value = '';
    };
    reader.readAsText(file);
  }

  exportExercises() {
    this.exercisesApi.exportExercises().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (data) => this.download(data, 'exercises.json'),
    });
  }

  deleteAllExercises() {
    this.exercisesApi.deleteAllExercises().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({ next: () => {} });
  }

  onImportExercisesFile(event: Event) {
    const file = (event.target as HTMLInputElement).files?.[0];
    if (!file) return;
    this.exercisesImportError = '';
    this.exercisesImportResult = '';
    this.exercisesImportIgnored = [];
    const reader = new FileReader();
    reader.onload = () => {
      let exercises: ExerciseCreate[];
      try {
        exercises = JSON.parse(reader.result as string);
        if (!Array.isArray(exercises)) throw new Error();
      } catch {
        this.exercisesImportError = this.translate.instant('EXERCISES.IMPORT_INVALID');
        (event.target as HTMLInputElement).value = '';
        this.cdr.markForCheck();
        return;
      }
      const validationError = validateExercisesArray(exercises);
      if (validationError) {
        this.exercisesImportError = `${this.translate.instant('EXERCISES.IMPORT_INVALID')}: ${validationError}`;
        (event.target as HTMLInputElement).value = '';
        this.cdr.markForCheck();
        return;
      }
      this.exercisesImporting = true;
      this.exercisesApi.importExercises(exercises).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: (res) => {
          this.exercisesImporting = false;
          this.exercisesImportResult = this.translate.instant('EXERCISES.IMPORT_SUCCESS', { created: res.created, updated: res.updated });
          this.exercisesImportIgnored = res.ignored;
          this.cdr.markForCheck();
          setTimeout(() => { this.exercisesImportResult = ''; this.cdr.markForCheck(); }, 4000);
        },
        error: () => {
          this.exercisesImporting = false;
          this.exercisesImportError = this.translate.instant('EXERCISES.IMPORT_ERROR');
          this.cdr.markForCheck();
        },
      });
      (event.target as HTMLInputElement).value = '';
    };
    reader.readAsText(file);
  }

  exportEquipments() {
    this.equipmentsApi.exportEquipments().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (names) => this.download(names, 'equipments.json'),
    });
  }

  deleteAllEquipments() {
    this.equipmentsApi.deleteAllEquipments().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({ next: () => {} });
  }

  onImportEquipmentsFile(event: Event) {
    const file = (event.target as HTMLInputElement).files?.[0];
    if (!file) return;
    this.equipmentsImportError = '';
    this.equipmentsImportResult = '';
    this.equipmentsImportIgnored = [];
    const reader = new FileReader();
    reader.onload = () => {
      let names: string[];
      try {
        names = JSON.parse(reader.result as string);
        if (!Array.isArray(names) || names.some(n => typeof n !== 'string')) throw new Error();
      } catch {
        this.equipmentsImportError = this.translate.instant('EQUIPMENTS.IMPORT_INVALID');
        (event.target as HTMLInputElement).value = '';
        this.cdr.markForCheck();
        return;
      }
      this.equipmentsImporting = true;
      this.equipmentsApi.importEquipments(names).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: (res: EquipmentImportResult) => {
          this.equipmentsImporting = false;
          this.equipmentsImportResult = this.translate.instant('EQUIPMENTS.IMPORT_SUCCESS', { created: res.created, skipped: res.skipped });
          this.equipmentsImportIgnored = res.ignored;
          this.cdr.markForCheck();
          setTimeout(() => { this.equipmentsImportResult = ''; this.cdr.markForCheck(); }, 4000);
        },
        error: () => {
          this.equipmentsImporting = false;
          this.equipmentsImportError = this.translate.instant('EQUIPMENTS.IMPORT_ERROR');
          this.cdr.markForCheck();
        },
      });
      (event.target as HTMLInputElement).value = '';
    };
    reader.readAsText(file);
  }

  exportTemplates() {
    const ids = Array.from(this.selectedTemplatesUserIds);
    if (!ids.length) return;
    this.templatesApi.exportTemplatesMulti(ids).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (data) => this.download(data, 'templates.json'),
    });
  }

  deleteAllTemplates() {
    const ids = Array.from(this.selectedTemplatesUserIds);
    if (!ids.length) return;
    forkJoin(ids.map(id => this.templatesApi.deleteAllTemplates(id))).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({ next: () => {} });
  }

  onImportTemplatesFile(event: Event) {
    const file = (event.target as HTMLInputElement).files?.[0];
    if (!file) return;
    this.templatesImportError = '';
    this.templatesImportResult = '';
    this.templatesImportIgnored = [];
    const reader = new FileReader();
    reader.onload = () => {
      let data: TemplateUserExport[];
      try {
        data = JSON.parse(reader.result as string);
        if (!Array.isArray(data)) throw new Error();
      } catch {
        this.templatesImportError = this.translate.instant('TEMPLATES.IMPORT_INVALID');
        (event.target as HTMLInputElement).value = '';
        this.cdr.markForCheck();
        return;
      }
      const validationError = validateTemplatesArray(data);
      if (validationError) {
        this.templatesImportError = `${this.translate.instant('TEMPLATES.IMPORT_INVALID')}: ${validationError}`;
        (event.target as HTMLInputElement).value = '';
        this.cdr.markForCheck();
        return;
      }
      this.templatesImporting = true;
      this.templatesApi.importTemplatesMulti(data).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: (res: TemplateImportResult) => {
          this.templatesImporting = false;
          this.templatesImportResult = this.translate.instant('TEMPLATES.IMPORT_SUCCESS', { created: res.created, skipped: res.skipped });
          this.templatesImportIgnored = res.ignored;
          this.cdr.markForCheck();
          setTimeout(() => { this.templatesImportResult = ''; this.cdr.markForCheck(); }, 4000);
        },
        error: () => {
          this.templatesImporting = false;
          this.templatesImportError = this.translate.instant('TEMPLATES.IMPORT_ERROR');
          this.cdr.markForCheck();
        },
      });
      (event.target as HTMLInputElement).value = '';
    };
    reader.readAsText(file);
  }
}
