import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { shareReplay, tap } from 'rxjs/operators';
import { environment } from '../../environments/environment';
import { Exercise, ExerciseCreate, ExerciseImportResult } from './models';
import { withRetry } from './api-helpers';

@Injectable({ providedIn: 'root' })
export class ExercisesApiService {
  private base = environment.apiUrl;
  private allCache$: Observable<Exercise[]> | null = null;

  constructor(private http: HttpClient) {}

  listMuscles(): Observable<string[]> {
    return withRetry(this.http.get<string[]>(`${this.base}/exercises/muscles`));
  }

  /** Cached full list (no filters) — use in form dropdowns. Invalidated by any mutation. */
  listAllExercises(): Observable<Exercise[]> {
    if (!this.allCache$) {
      this.allCache$ = withRetry(
        this.http.get<Exercise[]>(`${this.base}/exercises/`)
      ).pipe(shareReplay(1));
    }
    return this.allCache$;
  }

  /** Filtered/paginated list — use in the exercises browse page. Never cached. */
  listExercises(limit = 100, offset = 0, search = '', type = '', muscles: string[] = []): Observable<Exercise[]> {
    let params: any = { limit, offset };
    if (search) params['search'] = search;
    if (type) params['type'] = type;
    if (muscles.length) params['muscle'] = muscles;
    return withRetry(this.http.get<Exercise[]>(`${this.base}/exercises/`, { params }));
  }

  getExercise(id: number): Observable<Exercise> {
    return withRetry(this.http.get<Exercise>(`${this.base}/exercises/${id}`));
  }

  createExercise(payload: ExerciseCreate): Observable<Exercise> {
    return this.http.post<Exercise>(`${this.base}/exercises/`, payload).pipe(
      tap(() => this.invalidate()),
    );
  }

  updateExercise(id: number, payload: ExerciseCreate): Observable<Exercise> {
    return this.http.put<Exercise>(`${this.base}/exercises/${id}`, payload).pipe(
      tap(() => this.invalidate()),
    );
  }

  deleteExercise(id: number): Observable<void> {
    return this.http.delete<void>(`${this.base}/exercises/${id}`).pipe(
      tap(() => this.invalidate()),
    );
  }

  deleteAllExercises(): Observable<void> {
    return this.http.delete<void>(`${this.base}/exercises/`).pipe(
      tap(() => this.invalidate()),
    );
  }

  exportExercises(): Observable<ExerciseCreate[]> {
    return withRetry(this.http.get<ExerciseCreate[]>(`${this.base}/exercises/export`));
  }

  importExercises(exercises: ExerciseCreate[]): Observable<ExerciseImportResult> {
    return this.http.post<ExerciseImportResult>(`${this.base}/exercises/import`, exercises).pipe(
      tap(() => this.invalidate()),
    );
  }

  private invalidate() { this.allCache$ = null; }
}
