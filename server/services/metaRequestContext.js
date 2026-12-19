const { timingSafeEqual } = require('node:crypto');
const { isIP } = require('node:net');

// Accept the visitor IP only from our authenticated Worker hop. Never substitute
// Render's socket address or trust browser-supplied forwarding headers.
function metaRequestContext(req, environment = process.env) {
  const secret = environment.META_PROXY_SECRET;
  const supplied = req.get('X-MH-Meta-Proxy-Token');
  const ip = req.get('X-MH-Meta-Client-IP');
  let clientIp;
  if (typeof secret === 'string' && secret.length >= 32 && typeof supplied === 'string' &&
      Buffer.byteLength(secret) === Buffer.byteLength(supplied) &&
      timingSafeEqual(Buffer.from(secret), Buffer.from(supplied)) && typeof ip === 'string' && isIP(ip)) {
    clientIp = ip;
  }
  return { clientIp, user: req.user?.role === 'customer' ? req.user : undefined };
}

module.exports = { metaRequestContext };
