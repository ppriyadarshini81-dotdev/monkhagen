import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Component, OnDestroy, OnInit } from '@angular/core';
import { RouterLink } from '@angular/router';
import { catchError, exhaustMap, of, Subscription, timer } from 'rxjs';
import { StreetStyleFeed, StreetStyleImage } from '../../models/street-tested.model';

@Component({
  selector: 'app-visualize-buy',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './visualize-buy.component.html',
  styleUrl: './visualize-buy.component.css'
})
export class VisualizeBuyComponent implements OnInit, OnDestroy {
  images: StreetStyleImage[] = [];
  slides: StreetStyleImage[] = [];
  position = 0;
  animating = false;
  paused = false;
  private touch?: { x: number; y: number };
  private request?: Subscription;
  private autoplay?: ReturnType<typeof setInterval>;

  constructor(private http: HttpClient) {}

  get activeIndex(): number {
    return this.images.length ? this.position % this.images.length : 0;
  }

  ngOnInit(): void {
    this.request = timer(0, 60000).pipe(
      exhaustMap(() => this.http.get<StreetStyleFeed>('/api/homepage-media/street-tested')
        .pipe(catchError(() => of(null))))
    ).subscribe(feed => {
      if (!feed || JSON.stringify(feed.images) === JSON.stringify(this.images)) return;
      this.images = feed.images;
      this.slides = this.images.length > 1 ? [...this.images, ...this.images, ...this.images] : [...this.images];
      this.animating = false;
      this.position = this.images.length > 1 ? this.images.length : 0;
      this.restartTimer();
    });
  }

  advance(direction: number): void {
    if (this.images.length < 2) return;
    // Finish a boundary reset before accepting another navigation action.
    if (this.position >= this.images.length * 2) this.position -= this.images.length;
    if (this.position < this.images.length) this.position += this.images.length;
    this.animating = true;
    this.position += direction;
  }

  navigate(direction: number): void { this.advance(direction); this.restartTimer(); }

  transitionEnd(event: TransitionEvent): void {
    if (event.propertyName !== 'transform' || event.target !== event.currentTarget) return;
    if (this.position >= this.images.length * 2 || this.position < this.images.length) {
      this.animating = false;
      this.position = this.images.length + this.activeIndex;
    }
  }

  touchStart(event: TouchEvent): void {
    this.touch = { x: event.changedTouches[0].clientX, y: event.changedTouches[0].clientY };
  }

  touchEnd(event: TouchEvent): void {
    if (!this.touch) return;
    const dx = event.changedTouches[0].clientX - this.touch.x;
    const dy = event.changedTouches[0].clientY - this.touch.y;
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) this.navigate(dx < 0 ? 1 : -1);
    this.touch = undefined;
  }

  private restartTimer(): void {
    if (this.autoplay) clearInterval(this.autoplay);
    this.autoplay = undefined;
    if (this.images.length < 2) return;
    this.autoplay = setInterval(() => {
      if (!this.paused && !document.hidden) this.advance(1);
    }, 3000);
  }

  ngOnDestroy(): void {
    this.request?.unsubscribe();
    if (this.autoplay) clearInterval(this.autoplay);
  }
}
