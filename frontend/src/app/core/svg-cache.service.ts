import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, shareReplay } from 'rxjs';

@Injectable({ providedIn: 'root' })
export class SvgCacheService {
  private cache = new Map<string, Observable<string>>();

  constructor(private http: HttpClient) {}

  get(url: string): Observable<string> {
    if (!this.cache.has(url)) {
      this.cache.set(url, this.http.get(url, { responseType: 'text' }).pipe(shareReplay(1)));
    }
    return this.cache.get(url)!;
  }
}
