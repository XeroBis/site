import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import { CircuitOut, CircuitCreate } from './models';
import { withRetry } from './api-helpers';

@Injectable({ providedIn: 'root' })
export class CircuitsApiService {
  private base = environment.apiUrl;

  constructor(private http: HttpClient) {}

  listCircuits(userId?: number): Observable<CircuitOut[]> {
    const params: Record<string, string | number> = {};
    if (userId !== undefined) params['user_id'] = userId;
    return withRetry(this.http.get<CircuitOut[]>(`${this.base}/circuits/`, { params }));
  }

  getCircuit(id: number): Observable<CircuitOut> {
    return withRetry(this.http.get<CircuitOut>(`${this.base}/circuits/${id}`));
  }

  createCircuit(payload: CircuitCreate): Observable<CircuitOut> {
    return this.http.post<CircuitOut>(`${this.base}/circuits/`, payload);
  }

  updateCircuit(id: number, payload: CircuitCreate): Observable<CircuitOut> {
    return this.http.put<CircuitOut>(`${this.base}/circuits/${id}`, payload);
  }

  deleteCircuit(id: number): Observable<void> {
    return this.http.delete<void>(`${this.base}/circuits/${id}`);
  }
}
