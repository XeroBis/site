import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output } from '@angular/core';
import { TranslateModule } from '@ngx-translate/core';

@Component({
  selector: 'app-import-export-section',
  standalone: true,
  imports: [TranslateModule],
  templateUrl: './import-export-section.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ImportExportSectionComponent {
  @Input() title = '';
  @Input() importing = false;
  @Input() importResult = '';
  @Input() importError = '';
  @Input() importIgnored: string[] = [];
  @Input() ignoredLabelKey = '';
  @Input() exportBtnKey = '';
  @Input() importBtnKey = '';
  @Input() importingKey = '';
  @Input() disableExport = false;
  @Input() disableDeleteAll = false;

  @Output() readonly exportClicked = new EventEmitter<void>();
  @Output() readonly importFile = new EventEmitter<Event>();
  @Output() readonly deleteAllConfirmed = new EventEmitter<void>();

  confirmDeleteAll = false;

  onDeleteAllConfirmed() {
    this.confirmDeleteAll = false;
    this.deleteAllConfirmed.emit();
  }
}
