// External bootstrap: do not load Meta or send PageView until explicit opt-in.
(function () {
  let initialized = false;
  let choice = null;
  try { choice = localStorage.getItem('mh_meta_consent_v1'); } catch { /* Default denied. */ }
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
    if (!initialized) {
      window.fbq('set', 'autoConfig', false, '2904268629955209');
      window.fbq('init', '2904268629955209');
      window.fbq('trackSingle', '2904268629955209', 'PageView');
      initialized = true;
    }
  }
  window.addEventListener('mh-meta-consent', event => update(event.detail === true));
  window.addEventListener('storage', event => {
    if (event.key === 'mh_meta_consent_v1' || event.key === null) update(event.newValue === 'granted');
  });
  update(choice === 'granted');
})();
