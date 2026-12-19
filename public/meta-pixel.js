// Tracking defaults on; saved opt-outs and browser privacy signals take priority.
(function () {
  let initialized = false;
  let choice = null;
  try { choice = localStorage.getItem('mh_meta_consent_v1'); } catch { /* Use the default without saving a choice. */ }
  function matchingIdentity() {
    const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
    let visitorId = window.mhMetaVisitorId;
    try { visitorId = visitorId || localStorage.getItem('mh_meta_visitor_v1'); } catch { /* Use session memory. */ }
    if (!uuid.test(visitorId || '')) visitorId = window.crypto.randomUUID();
    window.mhMetaVisitorId = visitorId;
    try { localStorage.setItem('mh_meta_visitor_v1', visitorId); } catch { /* Angular shares session memory. */ }
    return { external_id: visitorId };
  }
  function preserveAdClick() {
    try {
      const url = new URL(window.location.href);
      const clickId = url.searchParams.get('fbclid');
      // A click identifier must originate from a real landing URL, never a
      // random placeholder. Ordinary non-ad traffic does not get an fbc.
      if (!/^[a-zA-Z0-9_-]{1,400}$/.test(clickId || '')) return;
      const existing = (document.cookie || '').split('; ').find(part => part.startsWith('_fbc='))?.slice(5);
      if (existing?.endsWith('.' + clickId)) return;
      document.cookie = '_fbc=fb.1.' + Date.now() + '.' + clickId +
        '; Path=/; Max-Age=7776000; SameSite=Lax' + (url.protocol === 'https:' ? '; Secure' : '');
    } catch { /* Storage restrictions never interrupt browsing. */ }
  }
  function update(allowed) {
    allowed = allowed && navigator.doNotTrack !== '1' && !navigator.globalPrivacyControl;
    if (!allowed) {
      if (window.fbq) window.fbq('consent', 'revoke');
      return;
    }
    !function(f,b,e,v,n,t,s)
    {if(f.fbq)return;n=f.fbq=function(){n.callMethod?
    n.callMethod.apply(n,arguments):n.queue.push(arguments)};
    if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';
    n.queue=[];t=b.createElement(e);t.async=!0;
    t.src=v;s=b.getElementsByTagName(e)[0];
    s.parentNode.insertBefore(t,s)}(window, document,'script',
    'https://connect.facebook.net/en_US/fbevents.js');
    window.fbq('consent', 'grant');
    preserveAdClick();
    if (!initialized) {
      window.fbq('set', 'autoConfig', false, '2904268629955209');
      window.fbq('init', '2904268629955209', matchingIdentity());
      window.fbq('trackSingle', '2904268629955209', 'PageView');
      initialized = true;
    }
  }
  window.addEventListener('mh-meta-consent', event => update(event.detail === true));
  window.addEventListener('storage', event => {
    if (event.key === 'mh_meta_consent_v1' || event.key === null) update(event.newValue !== 'denied');
  });
  update(choice !== 'denied');
})();
