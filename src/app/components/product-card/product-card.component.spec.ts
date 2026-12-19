import { fakeAsync, TestBed, tick } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Product } from '../../models/product.model';
import { CartService } from '../../services/cart.service';
import { ProductService } from '../../services/product.service';
import { ProductCardComponent } from './product-card.component';

describe('Product card rounded display', () => {
  it('renders the screenshot price and discount without decimal places', () => {
    TestBed.configureTestingModule({ imports: [ProductCardComponent], providers: [
      provideRouter([]), { provide: CartService, useValue: {} }, { provide: ProductService, useValue: {} }
    ] });
    const fixture = TestBed.createComponent(ProductCardComponent);
    fixture.componentRef.setInput('product', { id: 'tee', slug: 'test-tee', name: 'Test Tee',
      images: [], sizes: [], colors: [], price: 1299, originalPrice: 1499, discountPercent: 13.34 } as unknown as Product);
    fixture.detectChanges();
    const text = fixture.nativeElement.querySelector('.mh-pcard__price').textContent;
    expect(text).toContain('1,299'); expect(text).toContain('(13% OFF)');
    expect(text).not.toContain('.00'); expect(text).not.toContain('13.34');
    fixture.destroy();
  });
});

describe('Product card hover slideshow', () => {
  function createCard(images = ['first.webp', 'second.webp', 'third.webp']): ProductCardComponent {
    const card = new ProductCardComponent({} as CartService, {} as ProductService);
    card.product = { images } as Product;
    card.cycleImages = true;
    card.ngOnChanges();
    return card;
  }

  it('does not load alternate photos or rotate before hover', fakeAsync(() => {
    const card = createCard();
    card.onImageLoaded(0);
    tick(10000);
    expect(card.imagesActivated).toBeFalse();
    expect(card.currentImageIndex).toBe(0);
    card.ngOnDestroy();
  }));

  it('slides through every photo while hovered and loops seamlessly', fakeAsync(() => {
    const card = createCard();
    card.onMouseEnter();
    expect(card.imagesActivated).toBeTrue();
    expect(card.currentImageIndex).toBe(0);
    [0, 1, 2, 3].forEach(index => card.onImageLoaded(index));
    expect(card.currentImageIndex).toBe(1);
    tick(1200);
    expect(card.currentImageIndex).toBe(2);
    tick(1200);
    expect(card.currentImageIndex).toBe(3);
    card.onImageTransitionEnd({ propertyName: 'transform' } as TransitionEvent);
    expect(card.currentImageIndex).toBe(0);
    expect(card.imageAnimating).toBeFalse();
    tick(1200);
    expect(card.currentImageIndex).toBe(1);
    card.ngOnDestroy();
  }));

  it('stops on mouse leave and reuses loaded photos on the next hover', fakeAsync(() => {
    const card = createCard();
    card.onMouseEnter();
    card.onImageLoaded(1);
    card.onMouseLeave();
    tick(10000);
    expect(card.currentImageIndex).toBe(0);
    expect(card.imageAnimating).toBeFalse();
    expect(card.imagesActivated).toBeTrue();
    card.onMouseEnter();
    expect(card.currentImageIndex).toBe(1);
    card.ngOnDestroy();
  }));

  it('does not start if a photo finishes loading after the mouse leaves', fakeAsync(() => {
    const card = createCard();
    card.onMouseEnter();
    card.onMouseLeave();
    card.onImageLoaded(1);
    tick(6000);
    expect(card.currentImageIndex).toBe(0);
    card.ngOnDestroy();
  }));

  it('keeps the current photo visible while the next one is still loading', fakeAsync(() => {
    const card = createCard();
    card.onMouseEnter();
    card.onImageLoaded(1);
    tick(1200);
    expect(card.currentImageIndex).toBe(1);
    card.onImageLoaded(2);
    tick(1200);
    expect(card.currentImageIndex).toBe(2);
    card.ngOnDestroy();
  }));

  it('does not start a slideshow for products with only one image', fakeAsync(() => {
    const card = createCard(['first.webp']);
    card.onMouseEnter();
    tick(6000);
    expect(card.imagesActivated).toBeFalse();
    expect(card.imageSlides.length).toBe(1);
    expect(card.currentImageIndex).toBe(0);
    card.ngOnDestroy();
  }));

  it('does not treat a synthetic mouse hover as touch interaction on touch-only devices', fakeAsync(() => {
    spyOn(window, 'matchMedia').and.returnValue({ matches: false } as MediaQueryList);
    const card = createCard();
    card.onMouseEnter();
    card.onImageLoaded(1);
    tick(5000);
    expect(card.imagesActivated).toBeFalse();
    expect(card.currentImageIndex).toBe(0);
    card.ngOnDestroy();
  }));

  it('lets touch users swipe through every product image without opening the product', () => {
    const card = createCard();
    const start = {
      touches: [{ clientX: 180, clientY: 100 }]
    } as unknown as TouchEvent;
    const end = {
      changedTouches: [{ clientX: 100, clientY: 104 }],
      preventDefault: jasmine.createSpy('preventDefault'),
      stopPropagation: jasmine.createSpy('stopPropagation')
    } as unknown as TouchEvent;

    card.onImageTouchStart(start);
    card.onImageTouchEnd(end);
    expect(card.imagesActivated).toBeTrue();
    expect(card.currentImageIndex).toBe(1);
    expect(end.preventDefault).toHaveBeenCalled();
    expect(end.stopPropagation).toHaveBeenCalled();

    card.onImageTouchStart(start);
    card.onImageTouchEnd(end);
    expect(card.currentImageIndex).toBe(2);
    card.ngOnDestroy();
  });

  it('automatically cycles visible product images every two seconds on compact viewports', fakeAsync(() => {
    const card = createCard();
    card.updateViewportPreview(true);
    expect(card.imagesActivated).toBeTrue();
    [0, 1, 2, 3].forEach(index => card.onImageLoaded(index));
    expect(card.currentImageIndex).toBe(1);
    tick(2000);
    expect(card.currentImageIndex).toBe(2);
    card.updateViewportPreview(false);
    tick(4000);
    expect(card.currentImageIndex).toBe(0);
    card.ngOnDestroy();
  }));
});
