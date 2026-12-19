import { DOCUMENT } from '@angular/common';
import { Inject, Injectable } from '@angular/core';

export const META_CONSENT_KEY = 'mh_meta_consent_v1';

@Injectable({ providedIn: 'root' })
export class MetaConsentService {
  private memory: string | null = null;
  private visitor: string | null = null;
  private sessionChoice = false;
  constructor(@Inject(DOCUMENT) private document: Document) { this.memory = this.choice; }
  get choice(): string | null {
    if (this.sessionChoice) return this.memory;
    try {
      const stored = this.document.defaultView?.localStorage.getItem(META_CONSENT_KEY);
      this.memory = stored === 'granted' || stored === 'denied' ? stored : null;
      return this.memory;
    }
    catch { return this.memory; }
  }
  get allowed(): boolean {
    const navigator = this.document.defaultView?.navigator;
    return this.choice !== 'denied' && navigator?.doNotTrack !== '1' &&
      !(navigator as Navigator & { globalPrivacyControl?: boolean })?.globalPrivacyControl;
  }
  set(granted: boolean): void {
    this.memory = granted ? 'granted' : 'denied';
    try { this.document.defaultView?.localStorage.setItem(META_CONSENT_KEY, this.memory); this.sessionChoice = false; }
    catch { this.sessionChoice = true; }
    this.document.defaultView?.dispatchEvent(new CustomEvent('mh-meta-consent', { detail: this.allowed }));
  }
  visitorId(): string {
    if (this.visitor) return this.visitor;
    const bootstrapId = this.document.defaultView?.mhMetaVisitorId;
    if (bootstrapId && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(bootstrapId)) {
      this.visitor = bootstrapId;
      return this.visitor;
    }
    try { this.visitor = this.document.defaultView?.localStorage.getItem('mh_meta_visitor_v1') || null; } catch { /* Use session memory. */ }
    if (!this.visitor || !/^[0-9a-f-]{36}$/i.test(this.visitor)) this.visitor = this.document.defaultView!.crypto.randomUUID();
    try { this.document.defaultView?.localStorage.setItem('mh_meta_visitor_v1', this.visitor); } catch { /* Use session memory. */ }
    return this.visitor;
  }
}
