# Admin media library

Open **Admin → Media Library** (`/admin/media-library`). Browse existing R2 folders,
including nested and mixed-case folders, create folders, upload images or MP4 files,
preview media, and copy its public URL. Filtering applies to loaded items in the
current folder; use **Load more items** to fetch another page. Uploaded files use
generated names to avoid replacing existing media.

Open or create a destination folder before uploading. Images allow JPG, PNG, WebP
and AVIF, up to eight files per request and 10 MB per file. MP4 uploads allow one
file up to 200 MB. Cloudflare/Render request limits may impose a lower ceiling.
Existing upload rate limits apply: five upload requests per admin per 15 minutes,
shared with other admin uploads. Content signatures are checked on the server.
If a batch fails partway through, refresh the folder before retrying; earlier
files may already have been uploaded.

Copied URLs can be pasted into Homepage Media or another media URL field. Uploading
does not change homepage content until the corresponding editor's changes are saved.

### Visualize and Buy

The `STREET TESTED` folder is automatically displayed in a carousel immediately
after the homepage Instagram section. All supported pictures, including pictures
in nested folders, are included. Uploading here automatically adds a picture;
the storage listing is cached for one minute and open homepages refresh once per
minute. No hardcoded image list needs updating.

Open **Homepage Media → Manage Visualize and Buy product links** to select the
product pictured in each image. Save each link individually. Linked cards show
the current product name, thumbnail and price and open that product's page.
An image without an assigned active product remains visible with a collection
link. Removing a mapping never deletes its image. A new image needs its product
assigned; image filenames do not reliably identify the item shown.

The carousel advances every three seconds and supports swipes and previous/next
controls. Hovering and focused controls do not stop autoplay. The pause button
stops autoplay; hidden tabs suspend advances and reduced-motion preferences
shorten transitions. Apply `031_street_tested_links` before
deploying this feature. Its public endpoint exposes only the fixed STREET TESTED
image feed and active linked products; product-link editing requires admin login.

## Deployment

No database migration or new dependency is required. Deploy the backend and frontend.
Use the existing backend-only `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`,
`R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME`, and HTTPS `R2_PUBLIC_URL` settings. The R2
credential needs list/read and object-write access to the configured bucket. If
listing is denied, the storage owner must update that credential's bucket permissions.
Store credentials only on the backend; administrators need only their store login.

All `/api/admin/media` routes require the existing verified admin authorization and
rate limits. Folder listings and mutations are uncached. Browse requests use R2's
S3-compatible `ListObjectsV2` with a delimiter and continuation tokens, limited to
100 entries per page. Creating a folder writes an empty object ending in `/`.
The UI has no deletion or overwrite action. Existing product, review and return
upload endpoints retain their original folder restrictions.

Tests mock storage/provider calls; they do not create live R2 files or folders.
