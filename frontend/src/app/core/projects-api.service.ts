import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import { Project, ProjectCreate } from './models';
import { withRetry } from './api-helpers';

@Injectable({ providedIn: 'root' })
export class ProjectsApiService {
  private base = environment.apiUrl;

  constructor(private http: HttpClient) {}

  listProjects(limit = 100, offset = 0): Observable<Project[]> {
    return withRetry(this.http.get<Project[]>(`${this.base}/projects/`, { params: { limit, offset } }));
  }

  getProject(id: number): Observable<Project> {
    return withRetry(this.http.get<Project>(`${this.base}/projects/${id}`));
  }

  createProject(payload: ProjectCreate): Observable<Project> {
    return this.http.post<Project>(`${this.base}/projects/`, payload);
  }

  updateProject(id: number, payload: ProjectCreate): Observable<Project> {
    return this.http.put<Project>(`${this.base}/projects/${id}`, payload);
  }

  deleteProject(id: number): Observable<void> {
    return this.http.delete<void>(`${this.base}/projects/${id}`);
  }
}
