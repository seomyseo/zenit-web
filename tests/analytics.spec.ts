import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";

/**
 * Google Analytics 4 (NEXT_PUBLIC_GA_ID, variable de build).
 * - Build sin ID (el de `pnpm build` por defecto): no se carga nada de Google.
 * - Build con ID: eventos whatsapp_click y contact_form_submit, sin datos personales.
 *   Para correrlas: NEXT_PUBLIC_GA_ID=G-TEST000000 pnpm build && pnpm test analytics
 * Las peticiones a Google se bloquean: ninguna prueba envía datos a GA.
 */

// El ID viaja como prop del componente GoogleAnalytics en el payload de React (comillas escapadas).
const builtWithGa = /gaId\\?":\\?"G-/.test(
  readFileSync(path.join(process.cwd(), "out", "index.html"), "utf8"),
);

type GaEvent = { name: string; params: Record<string, string> };

async function blockExternal(page: Page) {
  const context = page.context();
  await context.route(/googletagmanager\.com|google-analytics\.com|analytics\.google\.com/, (route) => route.abort());
  // Los botones abren wa.me en otra pestaña: no hace falta cargarla.
  await context.route(/^https:\/\/wa\.me\//, (route) => route.abort());
}

/** Espera a que el stub de gtag exista (afterInteractive) y el listener esté montado. */
async function waitForGtag(page: Page) {
  await page.waitForFunction(() => typeof window.gtag === "function");
}

async function gaEvents(page: Page): Promise<GaEvent[]> {
  return page.evaluate(() =>
    (window.dataLayer ?? [])
      .map((entry) => Array.from(entry as ArrayLike<unknown>))
      .filter((args) => args[0] === "event")
      .map((args) => ({ name: String(args[1]), params: (args[2] ?? {}) as Record<string, string> })),
  );
}

test.describe("Google Analytics desactivado (sin NEXT_PUBLIC_GA_ID)", () => {
  test.skip(builtWithGa, "el build actual tiene GA");

  test("no carga ningún script ni hace peticiones a Google", async ({ page }) => {
    const googleRequests: string[] = [];
    page.on("request", (request) => {
      if (/googletagmanager|google-analytics/.test(request.url())) googleRequests.push(request.url());
    });
    await page.goto("/", { waitUntil: "networkidle" });
    expect(googleRequests).toEqual([]);
    expect(await page.evaluate(() => typeof window.gtag)).toBe("undefined");
  });
});

test.describe("Google Analytics activado", () => {
  test.skip(!builtWithGa, "build sin NEXT_PUBLIC_GA_ID");

  test.beforeEach(async ({ page }) => blockExternal(page));

  test("gtag.js se pide después de la carga (lazyOnload), no en el HTML inicial", async ({ page }) => {
    const html = await (await page.request.get("/")).text();
    expect(html).not.toMatch(/<script[^>]+src="https:\/\/www\.googletagmanager\.com/);
    const gtagRequest = page.waitForRequest(/googletagmanager\.com\/gtag\/js\?id=G-/);
    await page.goto("/");
    await gtagRequest;
  });

  test("whatsapp_click en contacto y footer, con el origen", async ({ page }) => {
    await page.goto("/");
    await waitForGtag(page);
    await page.locator("#contacto [data-lead-channel='whatsapp']").click();
    await page.locator("footer [data-lead-channel='whatsapp']").click();
    const clicks = (await gaEvents(page)).filter((e) => e.name === "whatsapp_click");
    expect(clicks.map((e) => e.params)).toEqual([{ origin: "contacto" }, { origin: "footer" }]);
  });

  test("whatsapp_click en la ficha lleva el código ERP", async ({ page }) => {
    await page.goto("/productos/bomba-sumergible-solar-cobre-1-2hp");
    await waitForGtag(page);
    await page.locator("main [data-lead-channel='whatsapp']").first().click();
    const clicks = (await gaEvents(page)).filter((e) => e.name === "whatsapp_click");
    expect(clicks.map((e) => e.params)).toEqual([{ origin: "ficha", erp_code: "0021-0320" }]);
  });

  test("contact_form_submit al enviar, sin datos personales", async ({ page }, info) => {
    await page.setExtraHTTPHeaders({ "X-Forwarded-For": `192.168.${process.pid % 250}.${info.project.name === "mobile" ? 1 : 2}` });
    const person = {
      name: `Analitica ${Date.now()}`,
      company: "Ferretería Privada",
      city: "Barquisimeto",
      phone: "0251 555 9876",
      email: "privado@ejemplo.com",
    };
    await page.goto("/?producto=0021-0320#contacto");
    await waitForGtag(page);
    const form = page.locator("#contacto form");
    await form.getByLabel("Nombre y apellido").fill(person.name);
    await form.getByLabel("Empresa o ferretería").fill(person.company);
    await form.getByLabel("Ciudad").fill(person.city);
    await form.getByLabel("Teléfono").fill(person.phone);
    await form.getByLabel("Correo electrónico").fill(person.email);
    await form.getByLabel(/aceptas que Inversiones Lefre te contacte/).check();
    await form.getByRole("button", { name: "Enviar solicitud" }).click();
    await expect(page.getByRole("status")).toContainText("Recibimos tu solicitud");

    const submits = (await gaEvents(page)).filter((e) => e.name === "contact_form_submit");
    expect(submits.map((e) => e.params)).toEqual([{ form_location: "contacto", erp_code: "0021-0320" }]);

    // Nada de lo que escribió la persona llega a dataLayer.
    const everything = await page.evaluate(() =>
      JSON.stringify((window.dataLayer ?? []).map((entry) => Array.from(entry as ArrayLike<unknown>))),
    );
    for (const value of Object.values(person)) expect(everything).not.toContain(value);
  });
});
