import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Component, OnDestroy, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';
import { Product } from '../../models/product.model';
import { StreetStyleFeed, StreetStyleImage } from '../../models/street-tested.model';
import { ProductService } from '../../services/product.service';

@Component({
  selector: 'app-street-style-links', standalone: true, imports: [CommonModule, FormsModule],
  template: `
    <section aria-labelledby="street-links-title">
      <h3 id="street-links-title">Visualize and Buy product links</h3>
      <p>Pictures come automatically from STREET TESTED. Choose the product shown in each picture and save its link.</p>
      <button type="button" (click)="load()" [disabled]="loading || saving">{{ loading ? 'Loading images…' : 'Refresh images' }}</button>
      <p role="alert" *ngIf="error">{{ error }}</p><p role="status" *ngIf="message">{{ message }}</p>
      <p *ngIf="!loading && !images.length && !error">Upload pictures to STREET TESTED in Media Library to get started.</p>
      <div class="link-grid">
        <article *ngFor="let image of images; let i = index">
          <img [src]="image.src" [alt]="image.alt" loading="lazy" />
          <label [for]="'street-product-' + i">Product for picture {{ i + 1 }}</label>
          <select [id]="'street-product-' + i" [(ngModel)]="selected[image.src]" [disabled]="saving">
            <option value="">Choose a product</option>
            <option *ngFor="let product of products" [value]="product.id">{{ product.name }}</option>
          </select>
          <button type="button" (click)="save(image)" [disabled]="saving">Save product link</button>
        </article>
      </div>
    </section>`,
  styles: `
    section { margin-top: 24px; padding: 24px; border: 1px solid var(--mh-line); border-radius: 14px; background: #fff; }
    h3 { margin: 0 0 10px; } p { font-size: 13px; line-height: 1.6; color: var(--mh-text-dim); }
    .link-grid { display: grid; grid-template-columns: repeat(auto-fill,minmax(200px,1fr)); gap: 18px; margin-top: 20px; }
    article { display: grid; gap: 10px; align-content: start; min-width: 0; } img { width: 100%; height: 240px; object-fit: contain; background: #f5f5f3; border-radius: 8px; }
    label { font-size: 12px; font-weight: 600; } select { width: 100%; min-height: 44px; border: 1px solid var(--mh-line); padding: 8px; border-radius: 6px; }
    button { min-height: 40px; padding: 8px 14px; border: 1px solid var(--mh-line); border-radius: 8px; background: #fff; cursor: pointer; } button:disabled { opacity: .5; }
    [role=alert] { color: #b42318; } [role=status] { color: #087a55; }
  `
})
export class StreetStyleLinksComponent implements OnInit, OnDestroy {
  images: StreetStyleImage[] = [];
  products: Product[] = [];
  selected: Record<string, string> = {};
  loading = false;
  saving = false;
  error = '';
  message = '';
  private requests = new Subscription();
  constructor(private http: HttpClient, private catalog: ProductService) {}
  ngOnInit(): void { this.load(); this.loadProducts(); }
  private loadProducts(offset = 0): void {
    this.requests.add(this.catalog.getProducts({ limit: 100, offset }).subscribe({
      next: products => { this.products.push(...products); if (products.length === 100) this.loadProducts(offset + 100); },
      error: () => { this.error = 'Could not load products. Close this editor and open it again to retry.'; }
    }));
  }
  load(): void {
    if (this.saving) return;
    this.loading = true; this.error = ''; this.message = '';
    this.requests.add(this.http.get<StreetStyleFeed>('/api/homepage-media/street-tested/admin').subscribe({
      next: feed => { this.images = feed.images; this.selected = Object.fromEntries(feed.images.map(image => [image.src, image.product?.id || ''])); this.loading = false; },
      error: () => { this.loading = false; this.error = 'Could not load STREET TESTED images. Please retry.'; }
    }));
  }
  save(image: StreetStyleImage): void {
    if (this.saving) return;
    this.saving = true; this.error = ''; this.message = '';
    this.requests.add(this.http.put('/api/homepage-media/street-tested/link', { src: image.src, productId: this.selected[image.src] || null }).subscribe({
      next: () => { this.saving = false; this.message = 'Product link saved. The homepage updates automatically within one minute.'; },
      error: error => { this.saving = false; this.error = error?.error?.message || 'Could not save the product link. Please retry.'; }
    }));
  }
  ngOnDestroy(): void { this.requests.unsubscribe(); }
}
