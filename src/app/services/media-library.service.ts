import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable } from '@angular/core';

export interface LibraryFile { key: string; name: string; size: number; lastModified: string | null; url: string; }
export interface LibraryFolder { prefix: string; name: string; }
export interface LibraryPage { prefix: string; folders: LibraryFolder[]; files: LibraryFile[]; nextCursor: string | null; }

@Injectable({ providedIn: 'root' })
export class MediaLibraryService {
  private readonly api = '/api/admin/media';
  constructor(private http: HttpClient) {}
  list(prefix: string, cursor?: string) {
    let params = new HttpParams().set('prefix', prefix);
    if (cursor) params = params.set('cursor', cursor);
    return this.http.get<LibraryPage>(this.api, { params });
  }
  createFolder(prefix: string, name: string) { return this.http.post<{ prefix: string }>(`${this.api}/folders`, { prefix, name }); }
  upload(prefix: string, files: File[], type: 'image' | 'video') {
    const body = new FormData();
    files.forEach(file => body.append('images', file));
    const params = new HttpParams().set('folder', prefix.replace(/\/$/, '')).set('type', type);
    return this.http.post<{ urls: string[]; keys: string[] }>(`${this.api}/upload`, body,
      { params, reportProgress: true, observe: 'events' });
  }
}
