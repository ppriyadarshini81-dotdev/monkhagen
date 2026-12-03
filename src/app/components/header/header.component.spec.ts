import { NavigationStart } from '@angular/router';
import { BehaviorSubject, Subject, of } from 'rxjs';
import { HeaderComponent } from './header.component';
import { fakeAsync, tick } from '@angular/core/testing';

describe('HeaderComponent responsive navigation', () => {
  let user$: BehaviorSubject<any>;
  let routerEvents: Subject<unknown>;
  let cartOpen$: BehaviorSubject<boolean>;
  let cart: any;
  let auth: any;
  let router: any;
  let component: HeaderComponent;
  let messages$: BehaviorSubject<string[]>;

  beforeEach(() => {
    document.body.classList.remove('mh-scroll-locked');
    sessionStorage.clear();
    user$ = new BehaviorSubject<any>(null);
    routerEvents = new Subject();
    cartOpen$ = new BehaviorSubject(false);
    cart = { previewOpen$: cartOpen$.asObservable(), closePreview: jasmine.createSpy('closePreview'), count: 0 };
    auth = { user$: user$.asObservable(), isAdmin: false, logout: jasmine.createSpy('logout') };
    router = { events: routerEvents.asObservable(), navigate: jasmine.createSpy('navigate') };
    messages$ = new BehaviorSubject(['Test announcement']);
    component = new HeaderComponent(cart, auth, router, {
      messages$, get: () => of({ messages: ['Test announcement'], revision: 0 })
    } as any);
  });

  afterEach(() => component.ngOnDestroy());

  it('opens the mobile menu, closes cart, and locks background scrolling', () => {
    component.toggleMenu();
    expect(component.menuOpen).toBeTrue();
    expect(cart.closePreview).toHaveBeenCalled();
    expect(document.body.classList.contains('mh-scroll-locked')).toBeTrue();
  });

  it('closes from the backdrop action and restores scroll', () => {
    component.toggleMenu();
    component.closeMenu();
    expect(component.menuOpen).toBeFalse();
    expect(document.body.classList.contains('mh-scroll-locked')).toBeFalse();
  });

  it('closes with Escape and on route navigation', () => {
    component.toggleMenu();
    component.closeMenuOnEscape();
    expect(component.menuOpen).toBeFalse();
    component.toggleMenu();
    routerEvents.next(new NavigationStart(1, '/products'));
    expect(component.menuOpen).toBeFalse();
  });

  it('closes the menu when the cart preview opens', () => {
    component.toggleMenu();
    cartOpen$.next(true);
    expect(component.menuOpen).toBeFalse();
  });

  it('closes the mobile menu when the customer starts scrolling', () => {
    component.toggleMenu();
    component.closeMenuOnPageMotion();
    expect(component.menuOpen).toBeFalse();
    expect(document.body.classList.contains('mh-scroll-locked')).toBeFalse();
  });

  it('supports both logged-out and logged-in account state', () => {
    expect(component.user$).toBeDefined();
    user$.next({ name: 'Priyanka', role: 'customer' });
    let current: any;
    component.user$.subscribe(user => current = user).unsubscribe();
    expect(current.name).toBe('Priyanka');
  });

  it('slides automatically to the next message every two seconds and stops on destroy', fakeAsync(() => {
    spyOn(window, 'matchMedia').and.returnValue({ matches: false } as MediaQueryList);
    spyOnProperty(document, 'hidden', 'get').and.returnValue(false);
    messages$.next(['First', 'Second', 'Third']);
    tick(2000);
    expect(component.currentAnnouncementIndex).toBe(1);
    component.finishAnnouncementSlide();
    tick(2000);
    expect(component.currentAnnouncementIndex).toBe(2);
    component.ngOnDestroy();
    tick(10000);
    expect(component.currentAnnouncementIndex).toBe(2);
  }));

  it('wraps previous and next through one adjacent slide without scrolling through every message', () => {
    spyOn(window, 'matchMedia').and.returnValue({ matches: false } as MediaQueryList);
    messages$.next(['First', 'Second', 'Third']);
    component.previousAnnouncement();
    expect(component.announcementPosition).toBe(0);
    expect(component.currentAnnouncementIndex).toBe(2);
    component.finishAnnouncementSlide();
    expect(component.announcementPosition).toBe(3);
    expect(component.announcementAnimating).toBeFalse();
    component.nextAnnouncement();
    expect(component.currentAnnouncementIndex).toBe(0);
    component.finishAnnouncementSlide();
    expect(component.announcementPosition).toBe(1);
  });

  it('resets safely when admin banner messages change, including a single message', () => {
    messages$.next(['First', 'Second']);
    component.nextAnnouncement();
    messages$.next(['Updated message']);
    expect(component.currentAnnouncementIndex).toBe(0);
    expect(component.announcements).toEqual(['Updated message']);
    component.nextAnnouncement();
    expect(component.currentAnnouncementIndex).toBe(0);
  });

  it('respects reduced motion while keeping manual navigation available', fakeAsync(() => {
    spyOn(window, 'matchMedia').and.returnValue({ matches: true } as MediaQueryList);
    messages$.next(['First', 'Second']);
    tick(10000);
    expect(component.currentAnnouncementIndex).toBe(0);
    component.previousAnnouncement();
    expect(component.currentAnnouncementIndex).toBe(1);
    expect(component.announcementAnimating).toBeFalse();
    component.ngOnDestroy();
  }));

  it('pauses automatic slides while the banner is hovered or focused', fakeAsync(() => {
    spyOn(window, 'matchMedia').and.returnValue({ matches: false } as MediaQueryList);
    spyOnProperty(document, 'hidden', 'get').and.returnValue(false);
    const interacting = jasmine.createSpy('matches').and.returnValue(true);
    (component as any).announcementBanner = { nativeElement: { matches: interacting } };
    messages$.next(['First', 'Second']);
    tick(2000);
    expect(component.currentAnnouncementIndex).toBe(0);
    interacting.and.returnValue(false);
    tick(2000);
    expect(component.currentAnnouncementIndex).toBe(1);
    component.ngOnDestroy();
  }));
});
