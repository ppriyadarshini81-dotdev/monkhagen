import { CommonModule } from '@angular/common';
import { HttpEventType } from '@angular/common/http';
import { Component, OnDestroy, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';
import { LibraryFile, LibraryFolder, MediaLibraryService } from '../../services/media-library.service';

@Component({
  selector: 'app-admin-media-library', standalone: true, imports: [CommonModule, FormsModule],
  templateUrl: './admin-media-library.component.html', styleUrl: './admin-media-library.component.css'
})
export class AdminMediaLibraryComponent implements OnInit, OnDestroy {
  prefix = '';
  folders: LibraryFolder[] = [];
  files: LibraryFile[] = [];
  nextCursor: string | null = null;
  loading = false;
  uploading = false;
  creating = false;
  loaded = false;
  progress: number | null = null;
  folderName = '';
  type: 'image' | 'video' = 'image';
  selected: File[] = [];
  search = '';
  error = '';
  notice = '';
  uploaded: { url: string; key: string }[] = [];
  private readonly requests = new Subscription();
  constructor(private library: MediaLibraryService) {}
  ngOnInit(): void { this.browse(''); }
  ngOnDestroy(): void { this.requests.unsubscribe(); }
  get busy(): boolean { return this.loading || this.uploading || this.creating; }
  get breadcrumbs() {
    const parts = this.prefix.split('/').filter(Boolean);
    return parts.map((name, index) => ({ name, prefix: parts.slice(0, index + 1).join('/') + '/' }));
  }
  get visibleFolders() { return this.folders.filter(folder => folder.name.toLowerCase().includes(this.search.toLowerCase())); }
  get visibleFiles() { return this.files.filter(file => file.name.toLowerCase().includes(this.search.toLowerCase())); }
  browse(prefix: string, more = false): void {
    if (this.busy) return;
    const changed = prefix !== this.prefix;
    this.prefix = prefix;
    if (!more) {
      this.files = []; this.folders = []; this.nextCursor = null; this.loaded = false;
      if (changed) { this.selected = []; this.uploaded = []; this.search = ''; this.notice = ''; }
    }
    this.loading = true; this.error = '';
    this.requests.add(this.library.list(prefix, more ? this.nextCursor || undefined : undefined).subscribe({
      next: page => {
        this.files = [...this.files, ...page.files];
        this.folders = [...new Map([...this.folders, ...page.folders].map(folder => [folder.prefix, folder])).values()];
        this.nextCursor = page.nextCursor; this.loading = false; this.loaded = true;
      },
      error: err => { this.loading = false; this.error = err?.error?.message || 'Could not load media. Please retry.'; }
    }));
  }
  createFolder(): void {
    const name = this.folderName.trim();
    if (this.busy || !name) return;
    if (/[\\/\u0000-\u001f\u007f]/.test(name) || name === '.' || name === '..' || name.length > 120) {
      this.error = 'Enter a folder name up to 120 characters without slashes or dot paths.'; return;
    }
    this.creating = true; this.error = ''; this.notice = '';
    this.requests.add(this.library.createFolder(this.prefix, name).subscribe({
      next: result => { this.creating = false; this.folderName = ''; this.browse(result.prefix); this.notice = 'Folder created. You can upload files here.'; },
      error: err => { this.creating = false; this.error = err?.error?.message || 'Could not create the folder.'; }
    }));
  }
  chooseFiles(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.selected = Array.from(input.files || []); input.value = ''; this.error = ''; this.notice = '';
  }
  changeType(): void { this.selected = []; this.error = ''; }
  upload(): void {
    if (this.busy || !this.prefix || !this.selected.length) return;
    const video = this.type === 'video';
    const allowed = video ? ['video/mp4'] : ['image/jpeg', 'image/png', 'image/webp', 'image/avif'];
    if (this.selected.length > (video ? 1 : 8) || this.selected.some(file => !allowed.includes(file.type) || file.size < 1 || file.size > (video ? 200 : 10) * 1024 * 1024)) {
      this.error = video ? 'Choose one MP4 up to 200 MB.' : 'Choose up to 8 JPG, PNG, WebP or AVIF images, each up to 10 MB.'; return;
    }
    this.uploading = true; this.progress = null; this.error = ''; this.notice = ''; this.uploaded = [];
    this.requests.add(this.library.upload(this.prefix, this.selected, this.type).subscribe({
      next: event => {
        if (event.type === HttpEventType.UploadProgress && event.total) this.progress = Math.round(100 * event.loaded / event.total);
        if (event.type === HttpEventType.Response && event.body) {
          this.uploaded = event.body.urls.map((url, index) => ({ url, key: event.body!.keys[index] }));
          this.uploading = false; this.selected = []; this.search = '';
          this.notice = 'Upload complete. Copy the URLs below or from the file list.';
          this.browse(this.prefix);
        }
      },
      error: err => {
        this.uploading = false;
        this.error = err?.status === 429 ? 'Upload limit reached. Please wait before trying again.' :
          (err?.error?.message || 'Upload failed. Refresh the folder to check for files already uploaded before retrying.');
      }
    }));
  }
  async copy(url: string): Promise<void> {
    try { await navigator.clipboard.writeText(url); this.notice = 'Public URL copied.'; }
    catch { this.error = 'Clipboard is unavailable. Select and copy the URL shown beside the file.'; }
  }
  kind(file: LibraryFile): 'image' | 'video' | 'file' {
    return /\.(jpe?g|png|webp|avif|gif)$/i.test(file.key) ? 'image' : /\.mp4$/i.test(file.key) ? 'video' : 'file';
  }
  size(bytes: number): string { return bytes < 1024 * 1024 ? `${(bytes / 1024).toFixed(1)} KB` : `${(bytes / (1024 * 1024)).toFixed(1)} MB`; }
}
