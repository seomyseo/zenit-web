/**
 * Eventos de Google Analytics 4. Si GA no está configurado (NEXT_PUBLIC_GA_ID vacía),
 * window.gtag no existe y estas funciones no hacen nada.
 *
 * Privacidad: los eventos NUNCA llevan datos personales (nombre, empresa, correo,
 * teléfono, ciudad ni el texto del mensaje). Solo el origen del clic y códigos ERP.
 */

declare global {
  interface Window {
    gtag?: (...args: unknown[]) => void;
    dataLayer?: unknown[];
  }
}

/** Dónde está el botón de WhatsApp que se pulsó. */
export type WhatsappOrigin = "hero" | "contacto" | "ficha" | "footer" | "formulario";

type AnalyticsEvents = {
  /** Clic en un botón de WhatsApp. erp_code solo en las fichas de producto. */
  whatsapp_click: { origin: WhatsappOrigin; erp_code?: string };
  /** Formulario de contacto enviado con éxito. erp_code si se llegó desde una ficha. */
  contact_form_submit: { form_location: "contacto"; erp_code?: string };
};

const ERP_CODE = /^\d{4}-\d{4}$/;

export function trackEvent<K extends keyof AnalyticsEvents>(name: K, params: AnalyticsEvents[K]): void {
  if (typeof window === "undefined" || typeof window.gtag !== "function") return;
  // Solo claves con valor; un erp_code con otro formato no se envía.
  const clean: Record<string, string> = {};
  for (const [key, value] of Object.entries(params)) {
    if (typeof value !== "string" || value === "") continue;
    if (key === "erp_code" && !ERP_CODE.test(value)) continue;
    clean[key] = value;
  }
  window.gtag("event", name, clean);
}
