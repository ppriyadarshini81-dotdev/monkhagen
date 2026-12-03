import { CommonModule } from '@angular/common';
import { Component, ElementRef, HostListener, OnDestroy, ViewChild } from '@angular/core';
import { NavigationStart, RouterLink, RouterLinkActive, Router } from '@angular/router';
import { AuthService } from '../../services/auth.service';
import { CartService } from '../../services/cart.service';
import { filter, Observable, Subscription } from 'rxjs';
import { User } from '../../models/user.model';
import { BannerSettingsService, DEFAULT_BANNER_MESSAGES } from '../../services/banner-settings.service';

@Component({
  selector: 'app-header',
  standalone: true,
  imports: [CommonModule, RouterLink, RouterLinkActive],
  templateUrl: './header.component.html',
  styleUrl: './header.component.css'
})
export class HeaderComponent implements OnDestroy {
  @ViewChild('menuButton') private menuButton?: ElementRef<HTMLButtonElement>;
  @ViewChild('menuPanel') private menuPanel?: ElementRef<HTMLElement>;
  user$: Observable<User | null>;
  menuOpen = false;
  announcements = DEFAULT_BANNER_MESSAGES;
  announcementPosition = 1;
  announcementAnimating = false;
  @ViewChild('announcementBanner') private announcementBanner?: ElementRef<HTMLElement>;
  private announcementMoving = false;
  private announcementTimer?: ReturnType<typeof setInterval>;
  showProfileHint = false;
  private readonly subscriptions = new Subscription();
  private profileHintTimer?: ReturnType<typeof setTimeout>;

  constructor(
    public cart: CartService,
    private auth: AuthService,
    private router: Router,
    private bannerSettings: BannerSettingsService
  ) {
    this.user$ = this.auth.user$;
    this.subscriptions.add(this.bannerSettings.messages$.subscribe(messages => {
      this.announcements = messages.length ? messages : DEFAULT_BANNER_MESSAGES;
      this.announcementPosition = 1;
      this.announcementAnimating = false;
      this.announcementMoving = false;
      this.startAnnouncementTimer();
    }));
    this.subscriptions.add(this.bannerSettings.get().subscribe({ error: () => {} }));
    this.subscriptions.add(this.user$.subscribe((user) => {
      if (user && sessionStorage.getItem('mh_show_profile_hint') === '1') {
        this.showProfileHint = true;
        if (this.profileHintTimer) clearTimeout(this.profileHintTimer);
        this.profileHintTimer = setTimeout(() => this.dismissProfileHint(), 3000);
      }
    }));
    this.subscriptions.add(this.router.events.pipe(filter((event) => event instanceof NavigationStart)).subscribe(() => {
      this.closeMenu();
    }));
    this.subscriptions.add(this.cart.previewOpen$.subscribe((isOpen) => {
      if (isOpen) this.closeMenu();
    }));
  }

  get isAdmin(): boolean {
    return this.auth.isAdmin;
  }

  get announcementSlides(): string[] {
    return [this.announcements[this.announcements.length - 1], ...this.announcements, this.announcements[0]];
  }

  get currentAnnouncementIndex(): number {
    return (this.announcementPosition - 1 + this.announcements.length) % this.announcements.length;
  }

  previousAnnouncement(): void { this.moveAnnouncement(-1); }
  nextAnnouncement(): void { this.moveAnnouncement(1); }

  finishAnnouncementSlide(): void {
    this.announcementMoving = false;
    if (this.announcementPosition === 0 || this.announcementPosition === this.announcements.length + 1) {
      this.announcementAnimating = false;
      this.announcementPosition = this.announcementPosition === 0 ? this.announcements.length : 1;
    }
  }

  private moveAnnouncement(direction: number, automatic = false): void {
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reducedMotion) this.announcementMoving = false;
    if (this.announcements.length < 2 || this.announcementMoving) return;
    this.announcementAnimating = !reducedMotion;
    this.announcementMoving = !reducedMotion;
    this.announcementPosition += direction;
    if (reducedMotion) this.finishAnnouncementSlide();
    if (!automatic) this.startAnnouncementTimer();
  }

  private startAnnouncementTimer(): void {
    if (this.announcementTimer) clearInterval(this.announcementTimer);
    if (this.announcements.length < 2) return;
    this.announcementTimer = setInterval(() => {
      if (document.hidden || window.matchMedia('(prefers-reduced-motion: reduce)').matches ||
          this.announcementBanner?.nativeElement.matches(':hover, :focus-within')) return;
      this.moveAnnouncement(1, true);
    }, 2000);
  }

  dismissProfileHint(): void {
    this.showProfileHint = false;
    sessionStorage.removeItem('mh_show_profile_hint');
    if (this.profileHintTimer) {
      clearTimeout(this.profileHintTimer);
      this.profileHintTimer = undefined;
    }
  }

  toggleMenu(): void {
    if (this.menuOpen) {
      this.closeMenu(true);
      return;
    }
    this.cart.closePreview();
    this.menuOpen = true;
    this.syncScrollLock();
    setTimeout(() => this.menuPanel?.nativeElement
      .querySelector<HTMLElement>('a, button')
      ?.focus({ preventScroll: true }), 260);
  }

  closeMenu(restoreFocus = false): void {
    if (!this.menuOpen) return;
    this.menuOpen = false;
    this.syncScrollLock();
    if (restoreFocus) setTimeout(() => this.menuButton?.nativeElement.focus());
  }

  @HostListener('document:keydown.escape')
  closeMenuOnEscape(): void {
    if (this.menuOpen) this.closeMenu(true);
  }

  @HostListener('window:scroll')
  @HostListener('document:wheel')
  @HostListener('document:touchmove')
  closeMenuOnPageMotion(): void {
    if (this.menuOpen) this.closeMenu();
  }

  @HostListener('window:resize')
  closeDesktopMenu(): void {
    if (window.innerWidth >= 1024 && this.menuOpen) this.closeMenu();
  }

  logout(): void {
    this.auth.logout();
    this.closeMenu();
    this.router.navigate(['/']);
  }

  ngOnDestroy(): void {
    if (this.announcementTimer) clearInterval(this.announcementTimer);
    this.subscriptions.unsubscribe();
    this.menuOpen = false;
    this.syncScrollLock();
    if (this.profileHintTimer) clearTimeout(this.profileHintTimer);
  }

  private syncScrollLock(): void {
    document.body.classList.toggle('mh-scroll-locked', this.menuOpen);
  }
}
