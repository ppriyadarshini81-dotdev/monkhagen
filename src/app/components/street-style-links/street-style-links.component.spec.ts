import { HttpClient, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { ProductService } from '../../services/product.service';
import { StreetStyleLinksComponent } from './street-style-links.component';

describe('Street style product links', () => {
  let component: StreetStyleLinksComponent;
  let http: HttpTestingController;
  const image = { src: 'https://media.example/STREET%20TESTED/look.jpg', alt: 'Street style', product: null };
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const catalog = jasmine.createSpyObj<ProductService>('ProductService', ['getProducts']);
    catalog.getProducts.and.returnValue(of([]));
    component = new StreetStyleLinksComponent(TestBed.inject(HttpClient), catalog);
    http = TestBed.inject(HttpTestingController);
    component.ngOnInit();
    http.expectOne('/api/homepage-media/street-tested/admin').flush({ images: [image] });
  });
  afterEach(() => { component.ngOnDestroy(); http.verify(); });
  it('saves the selected product only for its corresponding image', () => {
    component.selected[image.src] = 'product-id'; component.save(image);
    const request = http.expectOne('/api/homepage-media/street-tested/link');
    expect(request.request.method).toBe('PUT');
    expect(request.request.body).toEqual({ src: image.src, productId: 'product-id' });
    request.flush({ saved: true }); expect(component.message).toContain('Product link saved');
  });
  it('keeps the selected product when saving fails so the administrator can retry', () => {
    component.selected[image.src] = 'product-id'; component.save(image);
    http.expectOne('/api/homepage-media/street-tested/link').flush({ message: 'Select an active product.' }, { status: 400, statusText: 'Bad Request' });
    expect(component.selected[image.src]).toBe('product-id'); expect(component.saving).toBeFalse();
    expect(component.error).toContain('active product');
  });
  it('removes only the selected association when the product is cleared', () => {
    component.save(image);
    const request = http.expectOne('/api/homepage-media/street-tested/link');
    expect(request.request.body.productId).toBeNull(); request.flush({ saved: true });
  });
});
