import { HttpEventType } from '@angular/common/http';
import { of } from 'rxjs';
import { MediaLibraryService } from '../../services/media-library.service';
import { AdminMediaLibraryComponent } from './admin-media-library.component';

describe('AdminMediaLibraryComponent', () => {
  let component: AdminMediaLibraryComponent;
  let library: jasmine.SpyObj<MediaLibraryService>;
  beforeEach(() => {
    library = jasmine.createSpyObj('MediaLibraryService', ['list', 'createFolder', 'upload']);
    library.list.and.returnValue(of({ prefix: '', folders: [], files: [], nextCursor: null }));
    component = new AdminMediaLibraryComponent(library);
  });
  afterEach(() => component.ngOnDestroy());
  it('paginates within the current folder and clears results when changing folders', () => {
    library.list.and.returnValue(of({ prefix: 'Banner/', folders: [], files: [{ key: 'Banner/a.png', name: 'a.png', size: 1, url: 'https://media.example/a.png', lastModified: null }], nextCursor: 'next' }));
    component.browse('Banner/');
    library.list.and.returnValue(of({ prefix: 'Banner/', folders: [], files: [], nextCursor: null }));
    component.browse('Banner/', true);
    expect(library.list).toHaveBeenCalledWith('Banner/', 'next');
    expect(component.files.length).toBe(1);
    component.browse('Logo/');
    expect(component.files.length).toBe(0);
  });
  it('prevents root uploads and validates files before contacting the server', () => {
    component.selected = [new File(['bad'], 'bad.html', { type: 'text/html' })];
    component.upload(); expect(library.upload).not.toHaveBeenCalled();
    component.prefix = 'Banner/'; component.upload();
    expect(library.upload).not.toHaveBeenCalled(); expect(component.error).toContain('images');
  });
  it('uploads into the selected folder and retains returned copyable URLs after refreshing', () => {
    component.prefix = 'Banner/Summer/';
    const file = new File(['image'], 'new.png', { type: 'image/png' });
    component.selected = [file];
    library.upload.and.returnValue(of({ type: HttpEventType.Response, body: { urls: ['https://media.example/new.png'], keys: ['Banner/Summer/new.png'] } } as any));
    component.upload();
    expect(library.upload).toHaveBeenCalledWith('Banner/Summer/', [file], 'image');
    expect(component.uploaded[0].url).toBe('https://media.example/new.png');
    expect(library.list).toHaveBeenCalledWith('Banner/Summer/', undefined);
    expect(component.uploading).toBeFalse();
  });
});
