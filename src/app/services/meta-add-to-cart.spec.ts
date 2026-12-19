import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { BehaviorSubject } from 'rxjs';
import { CartService } from './cart.service';
import { AuthService } from './auth.service';
import { AnalyticsService } from './analytics.service';
import { MetaPixelService } from './meta-pixel.service';
import { MetaConsentService } from './meta-consent.service';
import { metaPixelInterceptor } from './meta-pixel.interceptor';
import { CartItem } from '../models/cart.model';
import { Product } from '../models/product.model';

describe('AddToCart Pixel and CAPI bridge', () => {
  let backend: HttpTestingController;
  let cart: CartService;
  let pixel: jasmine.Spy;
  let previous: Window['fbq'];
  let auth: { isLoggedIn: boolean; token: null; user$: BehaviorSubject<null> };
  const endpoint = '/api/analytics/meta/add-to-cart';
  const product = { id: 'product-1', price: 1990, sizes: ['M'], images: [],
    variants: [{ id: 'variant-1', size: 'M', color: 'Blue', isActive: true, stock: 10, price: 999.5 }] } as unknown as Product;
  const item = { id: 'item-1', productId: product.id, variantId: 'variant-1', quantity: 2, price: 999.5, stock: 10 } as CartItem;
  beforeEach(() => {
    localStorage.removeItem('mh_guest_cart_v1');
    localStorage.setItem('mh_meta_consent_v1', 'granted');
    previous = window.fbq; pixel = jasmine.createSpy('fbq'); window.fbq = pixel;
    auth = { isLoggedIn: false, token: null, user$: new BehaviorSubject(null) };
    TestBed.configureTestingModule({ providers: [
      provideHttpClient(withInterceptors([metaPixelInterceptor])), provideHttpClientTesting(),
      { provide: AuthService, useValue: auth }, { provide: AnalyticsService, useValue: { track: () => {} } }
    ] });
    backend = TestBed.inject(HttpTestingController); cart = TestBed.inject(CartService);
  });
  afterEach(() => {
    backend.verify(); window.fbq = previous;
    for (const key of ['mh_guest_cart_v1', 'mh_meta_consent_v1', 'mh_meta_visitor_v1']) localStorage.removeItem(key);
  });
  function expectPair(): void {
    const request = backend.expectOne(endpoint);
    const events = pixel.calls.allArgs().filter(args => args[2] === 'AddToCart');
    expect(events.length).toBe(1);
    expect(events[0][3]).toEqual(jasmine.objectContaining({ value: 1999, currency: 'INR',
      content_ids: [product.id], contents: [{ id: product.id, quantity: 2, item_price: 999.5 }] }));
    expect(events[0][4]).toEqual({ eventID: request.request.body.eventId });
    expect(request.request.body).toEqual(jasmine.objectContaining({ productId: product.id, price: 999.5,
      quantity: 2, consent: true, eventId: jasmine.any(String), eventTime: jasmine.any(Number) }));
    request.flush(null, { status: 204, statusText: 'No Content' });
  }
  it('pairs one successful guest action without changing server cart persistence', () => {
    cart.add(product, 2, 'M', 'Blue').subscribe();
    expect(cart.items[0].quantity).toBe(2); expectPair();
    backend.expectNone('/api/cart/items');
  });
  it('pairs authenticated additions only after the cart API succeeds', () => {
    auth.isLoggedIn = true;
    cart.add(product, 2, 'M', 'Blue').subscribe();
    backend.expectNone(endpoint); expect(pixel).not.toHaveBeenCalled();
    backend.expectOne('/api/cart/items').flush({ items: [item] }); expectPair();
  });
  it('failed guest validation and failed authenticated operations never emit success', () => {
    cart.add(product, 20, 'M', 'Blue').subscribe({ error: () => {} });
    cart.add(product, 1, null).subscribe({ error: () => {} });
    auth.isLoggedIn = true;
    cart.add(product, 2, 'M', 'Blue').subscribe({ error: () => {} });
    backend.expectOne('/api/cart/items').flush({}, { status: 409, statusText: 'Out of stock' });
    expect(pixel).not.toHaveBeenCalled(); backend.expectNone(endpoint);
  });
  it('failed guest storage never emits success', () => {
    spyOn(Storage.prototype, 'setItem').and.throwError('storage blocked');
    expect(() => cart.add(product, 2, 'M', 'Blue')).toThrow();
    expect(pixel).not.toHaveBeenCalled(); backend.expectNone(endpoint);
  });
  it('transport retries reuse ID, time and contents, without replaying the browser event', () => {
    cart.add(product, 2, 'M', 'Blue').subscribe();
    const first = backend.expectOne(endpoint), snapshot = first.request.body;
    first.flush({}, { status: 503, statusText: 'Unavailable' });
    const retry = backend.expectOne(endpoint);
    expect(retry.request.body).toEqual(snapshot);
    retry.flush({}, { status: 503, statusText: 'Unavailable' });
    backend.expectNone(endpoint); expect(pixel.calls.count()).toBe(1);
    expect(cart.items.length).toBe(1);
  });
  it('separate actions get distinct IDs; restoration and unchanged quantities send nothing', () => {
    cart.add(product, 2, 'M', 'Blue').subscribe();
    const first = backend.expectOne(endpoint); first.flush(null);
    cart.load().subscribe(); cart.updateQuantity(cart.items[0].id, 2).subscribe();
    backend.expectNone(endpoint);
    cart.add(product, 2, 'M', 'Blue').subscribe();
    const second = backend.expectOne(endpoint);
    expect(first.request.body.eventId).not.toBe(second.request.body.eventId); second.flush(null);
  });
  it('preserves established quantity-increase semantics and sends only added units', () => {
    cart.add(product, 2, 'M', 'Blue').subscribe(); backend.expectOne(endpoint).flush(null);
    pixel.calls.reset();
    cart.updateQuantity(cart.items[0].id, 4).subscribe(); expectPair();
  });
  it('tracking defaults on without recording a customer choice', () => {
    localStorage.removeItem('mh_meta_consent_v1');
    cart.add(product, 2, 'M', 'Blue').subscribe();
    backend.expectOne(endpoint).flush(null);
    expect(pixel).toHaveBeenCalled();
    expect(localStorage.getItem('mh_meta_consent_v1')).toBeNull();
  });
  it('denied consent suppresses both channels; withdrawing consent stops retries', () => {
    localStorage.setItem('mh_meta_consent_v1', 'denied');
    cart.add(product, 2, 'M', 'Blue').subscribe();
    expect(pixel).not.toHaveBeenCalled(); backend.expectNone(endpoint);
    const consent = TestBed.inject(MetaConsentService);
    consent.set(true);
    cart.add(product, 2, 'M', 'Blue').subscribe();
    const request = backend.expectOne(endpoint);
    consent.set(false); request.flush({}, { status: 503, statusText: 'Unavailable' });
    backend.expectNone(endpoint); expect(pixel.calls.count()).toBe(1);
  });
  it('CAPI can still send when the browser library is blocked', () => {
    window.fbq = undefined;
    cart.add(product, 2, 'M', 'Blue').subscribe();
    backend.expectOne(endpoint).flush(null); expect(cart.items.length).toBe(1);
  });
  it('uses the bootstrap visitor identity for CAPI even when storage is blocked', () => {
    const previousIdentity = window.mhMetaVisitorId;
    const identity = window.crypto.randomUUID();
    window.mhMetaVisitorId = identity;
    try {
      spyOn(Storage.prototype, 'getItem').and.throwError('storage blocked');
      const consent = TestBed.inject(MetaConsentService);
      consent.set(true);
      TestBed.inject(MetaPixelService).cartChange(item, 1, true);
      const request = backend.expectOne(endpoint);
      expect(request.request.body.visitorId).toBe(identity);
      request.flush(null);
    } finally { window.mhMetaVisitorId = previousIdentity; }
  });
  it('privacy signals override stored consent', () => {
    Object.defineProperty(window.navigator, 'globalPrivacyControl', { configurable: true, value: true });
    try {
      TestBed.inject(MetaPixelService).cartChange(item, 1, true);
      expect(pixel).not.toHaveBeenCalled(); backend.expectNone(endpoint);
    } finally { delete (window.navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl; }
  });
  it('withdrawal stays effective if browser storage writes fail', () => {
    const consent = TestBed.inject(MetaConsentService);
    spyOn(Storage.prototype, 'setItem').and.throwError('storage blocked');
    consent.set(false);
    expect(consent.allowed).toBeFalse();
    TestBed.inject(MetaPixelService).cartChange(item, 1, true);
    expect(pixel).not.toHaveBeenCalled(); backend.expectNone(endpoint);
  });
  it('permits explicit session consent when storage cannot be read or written', () => {
    const consent = TestBed.inject(MetaConsentService);
    spyOn(Storage.prototype, 'getItem').and.throwError('storage blocked');
    spyOn(Storage.prototype, 'setItem').and.throwError('storage blocked');
    consent.set(true); expect(consent.allowed).toBeTrue();
    consent.set(false); expect(consent.allowed).toBeFalse();
  });
});
