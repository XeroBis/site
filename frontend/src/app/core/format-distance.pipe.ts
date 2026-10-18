import { Pipe, PipeTransform } from '@angular/core';

@Pipe({ name: 'formatDistance', standalone: true })
export class FormatDistancePipe implements PipeTransform {
  transform(meters: number | null | undefined): string {
    if (meters == null) return '—';
    if (meters >= 1000) {
      const km = meters / 1000;
      return `${km % 1 === 0 ? km : km.toFixed(2).replace(/\.?0+$/, '')}km`;
    }
    return `${meters}m`;
  }
}
