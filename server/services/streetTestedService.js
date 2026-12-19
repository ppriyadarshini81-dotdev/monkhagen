const { ListObjectsV2Command } = require('@aws-sdk/client-s3');
const r2 = require('../config/r2');

const PREFIX = 'STREET TESTED/';

function createFeed({ listPage = input => r2.s3.send(new ListObjectsV2Command(input)), now = Date.now } = {}) {
  let cached;
  let expires = 0;
  let pending;
  return async function getImages() {
    if (cached && now() < expires) return cached;
    if (pending) return pending;
    pending = (async () => {
      const images = new Map();
      const cursors = new Set();
      let cursor;
      do {
        const page = await listPage({ Bucket: process.env.R2_BUCKET_NAME || 'monkhagen-media',
          Prefix: PREFIX, MaxKeys: 1000, ...(cursor ? { ContinuationToken: cursor } : {}) });
        for (const item of page.Contents || []) {
          if (!item.Key?.startsWith(PREFIX) || !/\.(jpe?g|png|webp|avif|gif)$/i.test(item.Key)) continue;
          images.set(item.Key, { src: r2.publicObjectUrl(item.Key), alt: 'Monk Hagen street style' });
        }
        cursor = page.IsTruncated ? page.NextContinuationToken : null;
        if (page.IsTruncated && (!cursor || cursors.has(cursor))) throw new Error('Invalid media pagination.');
        if (cursor) cursors.add(cursor);
      } while (cursor);
      const result = { images: [...images.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([, image]) => image) };
      cached = result;
      expires = now() + 60000;
      return result;
    })();
    try { return await pending; }
    catch {
      throw Object.assign(new Error('Street style images are temporarily unavailable.'),
        { status: 503, code: 'STREET_TESTED_UNAVAILABLE' });
    } finally { pending = undefined; }
  };
}

module.exports = { createFeed, getImages: createFeed() };
