import { Component, inject } from '@angular/core';
import { MetaConsentService } from '../../services/meta-consent.service';

@Component({
  selector: 'app-meta-consent', standalone: true,
  template: `
    @if (open) {
      <section aria-label="Meta analytics preferences" class="preferences">
        <p>Meta analytics shares browsing and cart activity, browser identifiers, and your IP address with Meta to measure shopping activity and advertising. For signed-in customers, verified email addresses and phone numbers are shared as hashes for matching. It is enabled by default. Your saved preferences and browser privacy signals take priority.</p>
        <p>Tracking is currently {{ consent.allowed ? 'on' : 'off' }}.</p>
        <button type="button" (click)="choose(true)">Enable Meta analytics</button>
        <button type="button" (click)="choose(false)">Turn off Meta analytics</button>
        <button type="button" (click)="open = false">Close</button>
      </section>
    }
    <button type="button" class="settings" (click)="open = !open">Analytics preferences</button>
  `,
  styles: `
    :host { display: block; text-align: center; padding: 12px; font-size: 12px; }
    .preferences { position: fixed; z-index: 1500; bottom: 18px; left: 18px; right: 18px;
      max-width: 560px; padding: 20px; background: #fff; color: #181818; border: 1px solid #aaa;
      box-shadow: 0 4px 24px #0002; text-align: left; }
    p { margin: 0 0 12px; line-height: 1.6; }
    button { cursor: pointer; padding: 9px 12px; margin: 4px; border: 1px solid #555; background: #fff; color: #181818; }
    .settings { border: 0; text-decoration: underline; background: transparent; color: inherit; }
  `
})
export class MetaConsentComponent {
  readonly consent = inject(MetaConsentService);
  open = false;
  choose(granted: boolean): void { this.consent.set(granted); this.open = false; }
}
