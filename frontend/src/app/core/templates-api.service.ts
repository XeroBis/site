import { Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import { WorkoutTemplate, WorkoutTemplateCreate, TemplateExport, TemplateImportResult, TemplateUserExport } from './models';
import { withRetry } from './api-helpers';

@Injectable({ providedIn: 'root' })
export class TemplatesApiService {
  private base = environment.apiUrl;

  constructor(private http: HttpClient) {}

  listTemplates(userId?: number): Observable<WorkoutTemplate[]> {
    const params: Record<string, string | number> = {};
    if (userId !== undefined) params['user_id'] = userId;
    return withRetry(this.http.get<WorkoutTemplate[]>(`${this.base}/templates/`, { params }));
  }

  getTemplate(id: number): Observable<WorkoutTemplate> {
    return withRetry(this.http.get<WorkoutTemplate>(`${this.base}/templates/${id}`));
  }

  createTemplate(payload: WorkoutTemplateCreate): Observable<WorkoutTemplate> {
    return this.http.post<WorkoutTemplate>(`${this.base}/templates/`, payload);
  }

  updateTemplate(id: number, payload: WorkoutTemplateCreate): Observable<WorkoutTemplate> {
    return this.http.put<WorkoutTemplate>(`${this.base}/templates/${id}`, payload);
  }

  deleteTemplate(id: number): Observable<void> {
    return this.http.delete<void>(`${this.base}/templates/${id}`);
  }

  deleteAllTemplates(userId?: number): Observable<void> {
    const params: Record<string, string | number> = {};
    if (userId !== undefined) params['user_id'] = userId;
    return this.http.delete<void>(`${this.base}/templates/`, { params });
  }

  exportTemplates(userId?: number): Observable<TemplateExport[]> {
    const params: Record<string, string | number> = {};
    if (userId !== undefined) params['user_id'] = userId;
    return withRetry(this.http.get<TemplateExport[]>(`${this.base}/templates/export`, { params }));
  }

  importTemplates(templates: TemplateExport[], userId?: number): Observable<TemplateImportResult> {
    const params: Record<string, string | number> = {};
    if (userId !== undefined) params['user_id'] = userId;
    return this.http.post<TemplateImportResult>(`${this.base}/templates/import`, templates, { params });
  }

  exportTemplatesMulti(userIds: number[]): Observable<TemplateUserExport[]> {
    let params = new HttpParams();
    userIds.forEach(id => params = params.append('user_ids', id));
    return withRetry(this.http.get<TemplateUserExport[]>(`${this.base}/templates/export/multi`, { params }));
  }

  importTemplatesMulti(data: TemplateUserExport[]): Observable<TemplateImportResult> {
    return this.http.post<TemplateImportResult>(`${this.base}/templates/import/multi`, data);
  }
}
