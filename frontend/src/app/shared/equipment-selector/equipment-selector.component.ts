import { ChangeDetectionStrategy, ChangeDetectorRef, Component, Input, Output, EventEmitter, OnInit, DestroyRef, inject } from '@angular/core';

import { FormsModule } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TranslateModule } from '@ngx-translate/core';
import { EquipmentsApiService } from '../../core/equipments-api.service';
import { Equipment } from '../../core/models';

@Component({
  selector: 'app-equipment-selector',
  standalone: true,
  imports: [FormsModule, TranslateModule],
  templateUrl: './equipment-selector.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EquipmentSelectorComponent implements OnInit {
  @Input() selected: string[] = [];
  @Output() selectedChange = new EventEmitter<string[]>();

  available: Equipment[] = [];
  loading = true;

  private destroyRef = inject(DestroyRef);
  private cdr = inject(ChangeDetectorRef);

  constructor(private api: EquipmentsApiService) {}

  ngOnInit() {
    this.api.listAllEquipments().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (eq) => { this.available = eq; this.loading = false; this.cdr.markForCheck(); },
      error: () => { this.loading = false; this.cdr.markForCheck(); },
    });
  }

  isChecked(name: string): boolean {
    return this.selected.includes(name);
  }

  toggle(name: string) {
    const updated = this.isChecked(name)
      ? this.selected.filter(n => n !== name)
      : [...this.selected, name];
    this.selectedChange.emit(updated);
  }
}
