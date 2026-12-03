const { ListObjectsV2Command, PutObjectCommand } = require('@aws-sdk/client-s3');
const r2 = require('../config/r2');
const bucket = process.env.R2_BUCKET_NAME || 'monkhagen-media';
const bad = message => Object.assign(new Error(message), { status: 400 });

function prefix(value = '') {
  if (value === '') return '';
  if (typeof value !== 'string' || !value.endsWith('/')) throw bad('Invalid folder path.');
  r2.validateLibraryFolder(value.slice(0, -1));
  return value;
}

async function provider(command) {
  try { return await r2.s3.send(command); }
  catch (error) {
    const denied = error?.$metadata?.httpStatusCode === 403 || error?.name === 'AccessDenied';
    throw Object.assign(new Error(denied
      ? 'Media storage access was denied. Ask the store owner to check the bucket permissions.'
      : 'Media storage is temporarily unavailable.'), { status: denied ? 403 : 502, code: 'MEDIA_STORAGE_UNAVAILABLE' });
  }
}

module.exports = {
  prefix,
  async list(query = {}) {
    const folder = prefix(query.prefix);
    const cursor = query.cursor;
    if (cursor !== undefined && (typeof cursor !== 'string' || !cursor || cursor.length > 4096 || /[\u0000-\u001f\u007f]/.test(cursor))) throw bad('Invalid page cursor.');
    r2.publicObjectUrl('configuration-check');
    const result = await provider(new ListObjectsV2Command({ Bucket: bucket, Prefix: folder,
      Delimiter: '/', MaxKeys: 100, ...(cursor ? { ContinuationToken: cursor } : {}) }));
    return {
      prefix: folder,
      folders: (result.CommonPrefixes || []).filter(item => item.Prefix).map(item => ({
        prefix: item.Prefix, name: item.Prefix.slice(folder.length).replace(/\/$/, '')
      })),
      files: (result.Contents || []).filter(item => item.Key && !item.Key.endsWith('/')).map(item => ({
        key: item.Key, name: item.Key.slice(folder.length), size: item.Size || 0,
        lastModified: item.LastModified || null, url: r2.publicObjectUrl(item.Key)
      })),
      nextCursor: result.IsTruncated ? result.NextContinuationToken || null : null
    };
  },
  async createFolder(body = {}) {
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw bad('Invalid folder details.');
    const parent = prefix(body.prefix);
    const name = body.name;
    if (typeof name !== 'string' || name.includes('/') || name.length > 120) throw bad('Enter a folder name up to 120 characters.');
    const folder = r2.validateLibraryFolder(parent + name) + '/';
    await provider(new PutObjectCommand({ Bucket: bucket, Key: folder, Body: '', ContentType: 'application/x-directory' }));
    return { prefix: folder };
  }
};
