import { Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import { CircuitOut, ExerciseSet, SessionAddCircuit, SessionAddExercise, SetCreate, Workout, WorkoutCreate, WorkoutExerciseOut, WorkoutExport, WorkoutImportResult, WorkoutUserExport } from './models';
import { withRetry } from './api-helpers';

@Injectable({ providedIn: 'root' })
export class WorkoutsApiService {
  private base = environment.apiUrl;

  constructor(private http: HttpClient) {}

  listWorkouts(userId?: number, limit = 100, offset = 0, dateFrom?: string, dateTo?: string, exerciseId?: number): Observable<Workout[]> {
    const params: Record<string, string | number> = { limit, offset };
    if (userId !== undefined) params['user_id'] = userId;
    if (dateFrom) params['date_from'] = dateFrom;
    if (dateTo) params['date_to'] = dateTo;
    if (exerciseId !== undefined) params['exercise_id'] = exerciseId;
    return withRetry(this.http.get<Workout[]>(`${this.base}/workouts/`, { params }));
  }

  getWorkout(id: number): Observable<Workout> {
    return withRetry(this.http.get<Workout>(`${this.base}/workouts/${id}`));
  }

  createWorkout(payload: WorkoutCreate): Observable<Workout> {
    return this.http.post<Workout>(`${this.base}/workouts/`, payload);
  }

  updateWorkout(id: number, payload: WorkoutCreate): Observable<Workout> {
    return this.http.put<Workout>(`${this.base}/workouts/${id}`, payload);
  }

  deleteWorkout(id: number): Observable<void> {
    return this.http.delete<void>(`${this.base}/workouts/${id}`);
  }

  deleteAllWorkouts(userId?: number): Observable<void> {
    const params: Record<string, string | number> = {};
    if (userId !== undefined) params['user_id'] = userId;
    return this.http.delete<void>(`${this.base}/workouts/`, { params });
  }

  exportWorkouts(userId?: number): Observable<WorkoutExport[]> {
    const params: Record<string, string | number> = {};
    if (userId !== undefined) params['user_id'] = userId;
    return withRetry(this.http.get<WorkoutExport[]>(`${this.base}/workouts/export`, { params }));
  }

  importWorkouts(workouts: WorkoutExport[], userId?: number): Observable<WorkoutImportResult> {
    const params: Record<string, string | number> = {};
    if (userId !== undefined) params['user_id'] = userId;
    return this.http.post<WorkoutImportResult>(`${this.base}/workouts/import`, workouts, { params });
  }

  exportWorkoutsMulti(userIds: number[]): Observable<WorkoutUserExport[]> {
    let params = new HttpParams();
    userIds.forEach(id => params = params.append('user_ids', id));
    return withRetry(this.http.get<WorkoutUserExport[]>(`${this.base}/workouts/export/multi`, { params }));
  }

  importWorkoutsMulti(data: WorkoutUserExport[]): Observable<WorkoutImportResult> {
    return this.http.post<WorkoutImportResult>(`${this.base}/workouts/import/multi`, data);
  }

  // --- Session ---

  startSession(templateId?: number): Observable<Workout> {
    return this.http.post<Workout>(`${this.base}/workouts/session/start`, { template_id: templateId ?? null });
  }

  getActiveSession(): Observable<Workout | null> {
    return this.http.get<Workout | null>(`${this.base}/workouts/session/active`);
  }

  addSessionExercise(sessionId: number, payload: SessionAddExercise): Observable<WorkoutExerciseOut> {
    return this.http.post<WorkoutExerciseOut>(`${this.base}/workouts/${sessionId}/exercises`, payload);
  }

  removeSessionExercise(sessionId: number, exId: number): Observable<void> {
    return this.http.delete<void>(`${this.base}/workouts/${sessionId}/exercises/${exId}`);
  }

  addSessionCircuit(sessionId: number, payload: SessionAddCircuit): Observable<CircuitOut> {
    return this.http.post<CircuitOut>(`${this.base}/workouts/${sessionId}/circuits`, payload);
  }

  removeSessionCircuit(sessionId: number, circuitId: number): Observable<void> {
    return this.http.delete<void>(`${this.base}/workouts/${sessionId}/circuits/${circuitId}`);
  }

  addSet(sessionId: number, exId: number, set: SetCreate): Observable<ExerciseSet> {
    return this.http.post<ExerciseSet>(`${this.base}/workouts/${sessionId}/exercises/${exId}/sets`, set);
  }

  updateSet(sessionId: number, exId: number, setId: number, payload: SetCreate): Observable<ExerciseSet> {
    return this.http.patch<ExerciseSet>(`${this.base}/workouts/${sessionId}/exercises/${exId}/sets/${setId}`, payload);
  }

  removeSet(sessionId: number, exId: number, setId: number): Observable<void> {
    return this.http.delete<void>(`${this.base}/workouts/${sessionId}/exercises/${exId}/sets/${setId}`);
  }

  finishSession(sessionId: number, checkedSetIds: number[]): Observable<Workout> {
    return this.http.put<Workout>(`${this.base}/workouts/${sessionId}/finish`, {
      checked_set_ids: checkedSetIds,
    });
  }
}
