"use client";

import Script from "next/script";
import { useEffect } from "react";
import { trackEvent, type WhatsappOrigin } from "@/lib/analytics";

/**
 * Google Analytics 4 sin bloquear la página (el layout solo lo monta si hay
 * NEXT_PUBLIC_GA_ID).
 *
 * - El stub de gtag (unas líneas) va con afterInteractive: desde ahí los eventos
 *   quedan en cola en dataLayer.
 * - gtag.js (~180 KB) va con lazyOnload: se descarga cuando el navegador queda libre,
 *   después de la carga, y envía la cola. No compite con el LCP.
 * - Los clics en WhatsApp se miden con un solo listener delegado sobre los enlaces
 *   con data-lead-channel="whatsapp" (LeadCta), sin convertir esos botones en cliente.
 */

const ORIGINS: readonly WhatsappOrigin[] = ["hero", "contacto", "ficha", "footer", "formulario"];

export function GoogleAnalytics({ gaId }: { gaId: string }) {
  useEffect(() => {
    function onClick(event: MouseEvent) {
      // Clic normal o con la rueda (abre en otra pestaña); no el derecho.
      if (event.button !== 0 && event.button !== 1) return;
      const target = event.target instanceof Element ? event.target : null;
      const link = target?.closest<HTMLAnchorElement>('a[data-lead-channel="whatsapp"]');
      if (!link) return;
      const origin = link.dataset.leadOrigin as WhatsappOrigin | undefined;
      if (!origin || !ORIGINS.includes(origin)) return;
      trackEvent("whatsapp_click", { origin, erp_code: link.dataset.erpCode });
    }
    document.addEventListener("click", onClick, true);
    document.addEventListener("auxclick", onClick, true);
    return () => {
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("auxclick", onClick, true);
    };
  }, []);

  return (
    <>
      <Script id="ga-init" strategy="afterInteractive">
        {`window.dataLayer=window.dataLayer||[];window.gtag=function(){window.dataLayer.push(arguments);};gtag('js',new Date());gtag('config','${gaId}');`}
      </Script>
      <Script src={`https://www.googletagmanager.com/gtag/js?id=${gaId}`} strategy="lazyOnload" />
    </>
  );
}
