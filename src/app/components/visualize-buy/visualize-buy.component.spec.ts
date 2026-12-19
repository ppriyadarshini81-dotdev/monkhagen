import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, fakeAsync, TestBed, tick } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { VisualizeBuyComponent } from './visualize-buy.component';
import { StreetStyleImage } from '../../models/street-tested.model';

describe('Visualize and Buy carousel', () => {
  let fixture: ComponentFixture<VisualizeBuyComponent>;
  let http: HttpTestingController;
  const endpoint = '/api/homepage-media/street-tested';
  const image = (i: number): StreetStyleImage => ({ src: `https://media.example/${i}.jpg`, alt: 'Street style', product: null });
  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [VisualizeBuyComponent], providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
    fixture = TestBed.createComponent(VisualizeBuyComponent);
    http = TestBed.inject(HttpTestingController);
    spyOnProperty(document, 'hidden').and.returnValue(false);
  });
  afterEach(() => { fixture.destroy(); http.verify(); });
  function boot(images: StreetStyleImage[]): void {
    fixture.detectChanges(); tick(0); http.expectOne(endpoint).flush({ images }); fixture.detectChanges();
  }
  it('slides every three seconds and resets the loop without jumping backwards', fakeAsync(() => {
    boot([image(1), image(2)]);
    const component = fixture.componentInstance;
    expect(component.activeIndex).toBe(0);
    tick(2999); expect(component.activeIndex).toBe(0);
    tick(1); expect(component.activeIndex).toBe(1);
    tick(3000); expect(component.activeIndex).toBe(0);
    component.transitionEnd({ propertyName: 'transform', target: null, currentTarget: null } as unknown as TransitionEvent);
    expect(component.position).toBe(2); expect(component.animating).toBeFalse();
    tick(3000); expect(component.activeIndex).toBe(1);
    fixture.destroy(); tick(60000); http.expectNone(endpoint);
  }));
  it('uses the selected product URL, thumbnail and live prices', fakeAsync(() => {
    boot([{ ...image(1), product: { id: 'tee', name: 'Test Tee', slug: 'test-tee', image: 'https://media.example/tee.jpg', price: 1049.3, originalPrice: 1499, discountPercent: 30 } }]);
    const root: HTMLElement = fixture.nativeElement;
    expect(root.querySelector('.looks__card')?.getAttribute('href')).toBe('/product/test-tee');
    expect(root.textContent).toContain('Test Tee'); expect(root.textContent).toContain('1,049.3');
    expect(root.querySelector('.looks__controls')).toBeNull();
    tick(4000); expect(fixture.componentInstance.position).toBe(0);
    fixture.destroy();
  }));
  it('keeps sliding while hovered and after a navigation button retains focus', fakeAsync(() => {
    boot([image(1), image(2), image(3)]);
    const root: HTMLElement = fixture.nativeElement;
    const component = fixture.componentInstance;
    root.querySelector('section')!.dispatchEvent(new MouseEvent('mouseenter'));
    const track = root.querySelector<HTMLElement>('.looks__track')!;
    const originalTransform = getComputedStyle(track).transform;
    expect(originalTransform).not.toBe('none');
    tick(3000); fixture.detectChanges();
    expect(component.activeIndex).toBe(1);
    expect(track.style.getPropertyValue('--position')).toBe('4');
    const next = root.querySelector<HTMLButtonElement>('[aria-label="Next street style image"]')!;
    next.focus(); next.click(); fixture.detectChanges();
    expect(component.activeIndex).toBe(2);
    tick(3000); fixture.detectChanges(); expect(component.activeIndex).toBe(0);
    fixture.destroy();
  }));
  it('pauses only when requested and supports manual navigation', fakeAsync(() => {
    boot([image(1), image(2)]);
    const component = fixture.componentInstance;
    component.paused = true; tick(3000); expect(component.activeIndex).toBe(0);
    component.navigate(1); expect(component.activeIndex).toBe(1);
    component.paused = false; tick(3000); expect(component.activeIndex).toBe(0);
    fixture.destroy();
  }));
  it('refreshes future uploads and keeps existing images when refresh fails', fakeAsync(() => {
    boot([image(1)]);
    tick(60000); http.expectOne(endpoint).flush({ images: [image(1), image(2), image(3)] });
    expect(fixture.componentInstance.images.length).toBe(3);
    tick(60000); http.expectOne(endpoint).flush({}, { status: 503, statusText: 'Unavailable' });
    expect(fixture.componentInstance.images.length).toBe(3);
    fixture.destroy();
  }));
  it('hides an empty section and recovers after initial storage failure', fakeAsync(() => {
    fixture.detectChanges(); tick(0); http.expectOne(endpoint).flush({}, { status: 503, statusText: 'Unavailable' }); fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('section')).toBeNull();
    tick(60000); http.expectOne(endpoint).flush({ images: [image(1)] }); fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('h2')?.textContent).toBe('Visualize and Buy');
    fixture.destroy();
  }));
});
