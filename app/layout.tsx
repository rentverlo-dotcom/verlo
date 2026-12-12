import './globals.css'
import Script from 'next/script'
import PwaRegister from './pwa-register'
import SupportEmailBubble from '@/components/SupportEmailBubble'
import VerloAnalyticsObserver from '@/components/VerloAnalyticsObserver'

const ogImageUrl = 'https://verlo.lat/logo-verlo.png'
const appIconUrl = '/logo-verlo.png?v=20261008'

export const metadata = {
  metadataBase: new URL('https://verlo.lat'),
  title: 'VERLO | Alquileres directos con dueños en Argentina',
  description: 'Buscá alquileres directamente con propietarios en Argentina. Encontrá coincidencias, coordiná visitas y avanzá hacia tu contrato. Publicar es gratis para dueños.',
  icons: {
    icon: [
      {
        url: appIconUrl,
        type: 'image/png',
      },
    ],
    shortcut: appIconUrl,
    apple: appIconUrl,
  },
  openGraph: {
    title: 'VERLO | Alquileres directos con dueños en Argentina',
    description: 'Encontrá alquileres y propietarios compatibles en Argentina. Publicar es gratis para dueños.',
    url: 'https://verlo.lat',
    siteName: 'VERLO',
    images: [
      {
        url: ogImageUrl,
        width: 1200,
        height: 630,
        alt: 'VERLO',
      },
    ],
    locale: 'es_AR',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'VERLO | Alquileres directos con dueños en Argentina',
    description: 'Encontrá alquileres y propietarios compatibles en Argentina. Publicar es gratis para dueños.',
    images: [ogImageUrl],
  },
}

const META_PIXEL_ID = '1467553351441050'

const POSTHOG_KEY =
  process.env.NEXT_PUBLIC_POSTHOG_KEY?.trim() || ''

const POSTHOG_HOST =
  process.env.NEXT_PUBLIC_POSTHOG_HOST?.trim() || ''

const QA_BRANCH = process.env.VERCEL_ENV === 'preview' &&
  ['qa/verlo-e2e', 'feature/signatura-qa-integration'].includes(
    process.env.VERCEL_GIT_COMMIT_REF || ''
  )

const POSTHOG_ENABLED =
  Boolean(
    !QA_BRANCH &&
    POSTHOG_KEY &&
    POSTHOG_HOST
  )

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="es">
      <body>
        <PwaRegister />
        <Script id="verlo-attribution" strategy="beforeInteractive" dangerouslySetInnerHTML={{__html: `
          (function(){
            try {
              if (!['verlo.lat','www.verlo.lat'].includes(location.hostname)) return;
              var keys = ['utm_source','utm_medium','utm_campaign','utm_content','utm_term','fbclid','meta_campaign_id','meta_adset_id','meta_ad_id'];
              function capture(){
                var params = new URLSearchParams(location.search), data = {};
                keys.forEach(function(key){var value=params.get(key);if(value)data[key]=value.slice(0,500);});
                if(Object.keys(data).length) sessionStorage.setItem('verlo_lead_attribution',JSON.stringify(data));
              }
              capture();
              window.addEventListener('popstate',capture);
              ['pushState','replaceState'].forEach(function(method){
                var original=history[method];
                history[method]=function(){var result=original.apply(this,arguments);try{capture();}catch(_){}return result;};
              });
            } catch (_) {}
          })();
        `}} />


        {POSTHOG_ENABLED ? (
          <>
            <Script
              id="posthog-library"
              src={`${POSTHOG_HOST.replace(
                '.i.posthog.com',
                '-assets.i.posthog.com'
              )}/static/array.js`}
              strategy="afterInteractive"
            />

            <Script
              id="posthog-analytics"
              strategy="afterInteractive"
              dangerouslySetInnerHTML={{
                __html: `
                  (function initPostHog(attempt) {
                    if (
                      window.posthog &&
                      typeof window.posthog.init === 'function'
                    ) {
                      window.posthog.init(
                        ${JSON.stringify(POSTHOG_KEY)},
                        {
                          api_host: ${JSON.stringify(POSTHOG_HOST)},
                          before_send: function (event) {
                            if (!event || !event.properties) return event;
                            var properties = event.properties;
                            var privateRoute = new RegExp('/(matches|match|candidatos|candidato|cierre|activar|final|propiedad|propiedades|guardadas|contracts|tenant/validacion|owner/completar|propietario/preview)/[^/?#]+', 'gi');
                            Object.keys(properties).forEach(function (key) {
                              var value = properties[key];
                              if (typeof value !== 'string') return;
                              if (/token|secret|password|signature|email|phone|dni/i.test(key)) {
                                delete properties[key];
                                return;
                              }
                              if (/url|href|referrer|pathname|path|host|link/i.test(key) && (value.indexOf('http') === 0 || value.charAt(0) === '/')) {
                                try {
                                  var parsed = new URL(value, window.location.origin);
                                  properties[key] = parsed.origin + parsed.pathname.replace(privateRoute, '/$1/[private]');
                                } catch (_) {
                                  properties[key] = '[redacted]';
                                }
                              }
                            });
                            return event;
                          },
                          autocapture: true,
                          capture_pageview: true,
                          capture_pageleave: true,
                          capture_exceptions: true,
                          session_recording: {
                            maskAllInputs: true
                          }
                        }
                      );
                      return;
                    }

                    if (attempt < 50) {
                      window.setTimeout(function () {
                        initPostHog(attempt + 1);
                      }, 100);
                    }
                  })(0);
                `,
              }}
            />
          </>
        ) : null}

        {process.env.VERCEL_ENV === 'production' ? (<Script
          id="meta-pixel"
          strategy="afterInteractive"
          dangerouslySetInnerHTML={{
            __html: `
              if (['verlo.lat','www.verlo.lat'].includes(window.location.hostname)) {
              !function(f,b,e,v,n,t,s)
              {if(f.fbq)return;n=f.fbq=function(){n.callMethod?
              n.callMethod.apply(n,arguments):n.queue.push(arguments)};
              if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';
              n.queue=[];t=b.createElement(e);t.async=!0;
              t.src=v;s=b.getElementsByTagName(e)[0];
              s.parentNode.insertBefore(t,s)}(window, document,'script',
              'https://connect.facebook.net/en_US/fbevents.js');
              fbq('init', '${META_PIXEL_ID}');
              fbq('track', 'PageView');
              }
            `,
          }}
        />) : null}

        

        {children}
        {!QA_BRANCH ? <VerloAnalyticsObserver /> : null}
        <SupportEmailBubble />
      </body>
    </html>
  )
}
