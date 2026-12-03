import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { MediaLibraryService } from './media-library.service';

describe('MediaLibraryService', () => {
  let service: MediaLibraryService;
  let http: HttpTestingController;
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(MediaLibraryService); http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());
  it('encodes folder and opaque cursor separately', () => {
    service.list('Banner/New collection/', 'next+page=').subscribe();
    const request = http.expectOne(req => req.url === '/api/admin/media');
    expect(request.request.params.get('prefix')).toBe('Banner/New collection/');
    expect(request.request.params.get('cursor')).toBe('next+page=');
    request.flush({ prefix: '', folders: [], files: [], nextCursor: null });
  });
  it('uploads multipart media into the selected folder with progress enabled', () => {
    const file = new File(['image'], 'sample.png', { type: 'image/png' });
    service.upload('Banner/New collection/', [file], 'image').subscribe();
    const request = http.expectOne(req => req.url === '/api/admin/media/upload');
    expect(request.request.params.get('folder')).toBe('Banner/New collection');
    expect(request.request.params.get('type')).toBe('image');
    expect((request.request.body as FormData).get('images')).toBe(file);
    expect(request.request.reportProgress).toBeTrue();
    request.flush({ urls: ['https://media.example/image.png'], keys: ['Banner/New collection/image.png'] });
  });
});
