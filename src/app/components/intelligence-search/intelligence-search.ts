import { Component, EventEmitter, Input, Output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';

@Component({
  selector: 'dg-intelligence-search',
  standalone: true,
  imports: [FormsModule],
  templateUrl: './intelligence-search.html',
  styleUrl: './intelligence-search.css',
})
export class IntelligenceSearchComponent {
  @Input() busy = false;
  @Input() compact = false;
  @Output() scan = new EventEmitter<string>();

  domain = signal('');
  error = signal('');

  submit(): void {
    let value = this.domain()
      .trim()
      .toLowerCase()
      .replace(/^https?:\/\//, '')
      .replace(/\/.*$/, '')
      .replace(/\.$/, '');
    if (!value) {
      this.error.set('Enter a domain name to scan.');
      return;
    }
    try {
      // The browser URL parser converts IDN input to Punycode and removes
      // paths, ports and credentials. The API performs the same normalization.
      value = new URL(`http://${value}`).hostname.replace(/\.$/, '');
    } catch {
      this.error.set('Enter a valid domain such as example.com. IP addresses are not supported.');
      return;
    }
    if (!/^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])$/.test(value)) {
      this.error.set('Enter a valid domain such as example.com. IP addresses are not supported.');
      return;
    }
    this.error.set('');
    this.scan.emit(value);
  }
}
