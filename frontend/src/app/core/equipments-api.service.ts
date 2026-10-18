import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { shareReplay, tap } from 'rxjs/operators';
import { environment } from '../../environments/environment';
import { Equipment, EquipmentImportResult } from './models';
import { withRetry } from './api-helpers';

@Injectable({ providedIn: 'root' })
export class EquipmentsApiService {
  private base = environment.apiUrl;
  private allCache$: Observable<Equipment[]> | null = null;

  constructor(private http: HttpClient) {}

  /** Cached full list — use in selectors/dropdowns. Invalidated by any mutation. */
  listAllEquipments(): Observable<Equipment[]> {
    if (!this.allCache$) {
      this.allCache$ = withRetry(
        this.http.get<Equipment[]>(`${this.base}/equipments/`, { params: { limit: 100, offset: 0 } })
      ).pipe(shareReplay(1));
    }
    return this.allCache$;
  }

  /** Filtered/paginated list — use in the equipments browse page. Never cached. */
  listEquipments(limit = 100, offset = 0, search = ''): Observable<Equipment[]> {
    const params: Record<string, string | number> = { limit, offset };
    if (search) params['search'] = search;
    return withRetry(this.http.get<Equipment[]>(`${this.base}/equipments/`, { params }));
  }

  createEquipment(name: string): Observable<Equipment> {
    return this.http.post<Equipment>(`${this.base}/equipments/`, { name }).pipe(
      tap(() => this.invalidate()),
    );
  }

  updateEquipment(id: number, name: string): Observable<Equipment> {
    return this.http.put<Equipment>(`${this.base}/equipments/${id}`, { name }).pipe(
      tap(() => this.invalidate()),
    );
  }

  deleteEquipment(id: number): Observable<void> {
    return this.http.delete<void>(`${this.base}/equipments/${id}`).pipe(
      tap(() => this.invalidate()),
    );
  }

  deleteAllEquipments(): Observable<void> {
    return this.http.delete<void>(`${this.base}/equipments/`).pipe(
      tap(() => this.invalidate()),
    );
  }

  exportEquipments(): Observable<string[]> {
    return withRetry(this.http.get<string[]>(`${this.base}/equipments/export`));
  }

  importEquipments(names: string[]): Observable<EquipmentImportResult> {
    return this.http.post<EquipmentImportResult>(`${this.base}/equipments/import`, names).pipe(
      tap(() => this.invalidate()),
    );
  }

  private invalidate() { this.allCache$ = null; }
}
