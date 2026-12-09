import { Component, inject } from '@angular/core';
import { MetaConsentService } from '../../services/meta-consent.service';

@Component({
  selector: 'app-meta-consent', standalone: true,
  template: `
    @if (open || !consent.choice) {
      <section aria-label="Meta analytics preferences" class="preferences">
        <p>Allow Meta analytics to help us measure shopping activity and advertising? This shares browsing and cart activity with Meta. You can change your choice anytime.</p>
        <button type="button" (click)="choose(true)">Allow Meta analytics</button>
        <button type="button" (click)="choose(false)">Decline</button>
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
