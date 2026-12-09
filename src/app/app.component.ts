import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { HeaderComponent } from './components/header/header.component';
import { FooterComponent } from './components/footer/footer.component';
import { AnalyticsService } from './services/analytics.service';
import { CartPreviewComponent } from './components/cart-preview/cart-preview.component';
import { MetaPixelService } from './services/meta-pixel.service';
import { MetaConsentComponent } from './components/meta-consent/meta-consent.component';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet, HeaderComponent, FooterComponent, CartPreviewComponent, MetaConsentComponent],
  templateUrl: './app.component.html',
  styleUrl: './app.component.css'
})
export class AppComponent {
  title = 'Monk Hagen';
  constructor(_analytics: AnalyticsService, _meta: MetaPixelService) {}
}
