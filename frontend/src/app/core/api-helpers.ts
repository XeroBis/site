import { Observable } from 'rxjs';
import { retry } from 'rxjs/operators';
import { TranslateService } from '@ngx-translate/core';

export function withRetry<T>(source: Observable<T>): Observable<T> {
  return source.pipe(retry({ count: 1, delay: 500 }));
}

interface ApiValidationError { msg: string; }

function isValidationErrors(v: unknown): v is ApiValidationError[] {
  return Array.isArray(v) && v.every(d => typeof (d as ApiValidationError).msg === 'string');
}

export function extractApiError(err: unknown, fallbackKey: string, translate: TranslateService): string {
  const detail = (err as { error?: { detail?: unknown } })?.error?.detail;
  if (typeof detail === 'string') return detail;
  if (isValidationErrors(detail)) return detail.map(d => d.msg).join(', ');
  return translate.instant(fallbackKey);
}
