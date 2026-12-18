/**
 * Recorrida de la fase 2 en un navegador real, contra el Supabase de mentira.
 *
 *   NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321 \
 *   NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=clave-falsa npm run build
 *   node tests/recorrida/recorrer.cjs [carpeta-de-capturas]
 *
 * Levanta `next start` en el puerto 3100, hace el camino completo y deja capturas.
 */
const { spawn } = require("node:child_process");
const path = require("node:path");
const { chromium } = require("playwright");
const { crearServidor, cookieDeSesion } = require("./supabase-falso.cjs");
const { crearModelos } = require("./modelos-falsos.cjs");

const BASE = "http://localhost:3100";
const FALSO = "http://127.0.0.1:54321";
const MODELOS = "http://127.0.0.1:54322";
const capturas = process.argv[2] ?? path.join(__dirname, "capturas");
const hechos = [];
const ok = (texto) => (hechos.push(texto), console.log("  ✓", texto));
const afirmar = (condicion, texto) => {
  if (!condicion) throw new Error("FALLÓ: " + texto);
  ok(texto);
};
const estado = async () => (await fetch(`${FALSO}/__estado`)).json();
const sembrar = (tabla, fila) => fetch(`${FALSO}/__sembrar`, { method: "POST", body: JSON.stringify({ tabla, fila }) });
const guion = (pasos) => fetch(`${MODELOS}/__guion`, { method: "POST", body: JSON.stringify(pasos) });
const pedidosAlModelo = async () => (await fetch(`${MODELOS}/__pedidos`)).json();
const editar = (tabla, id, cambios) => fetch(`${FALSO}/__editar`, { method: "POST", body: JSON.stringify({ tabla, id, cambios }) });
const corto = (id) => id.slice(0, 8);
// El prompt de sistema de un pedido, sea cual sea el proveedor que lo recibió
// (después de un 429, Gemini queda en pausa un par de minutos y responde Groq).
const sistemaDe = (pedido) =>
  pedido.cuerpo.systemInstruction?.parts[0].text ?? pedido.cuerpo.messages.find((m) => m.role === "system").content;
const fechaMvd = (dias = 0) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/Montevideo" }).format(Date.now() + dias * 86_400_000);

/** Variables que agregan las fases siguientes. */
const ENTORNO_EXTRA = {
  // Azure de mentira: solo el emisor de tokens. Con la clave de servicio para el contador.
  AZURE_SPEECH_KEY: "falsa",
  AZURE_SPEECH_REGION: "brazilsouth",
  AZURE_SPEECH_TOKEN_URL: MODELOS,
  SUPABASE_SERVICE_ROLE_KEY: "servicio-falsa",
  CRON_SECRET: "secreto-de-prueba",
  CLAUDE_USUARIOS_PERMITIDOS: "prueba@ejemplo.com",
  // La recorrida abre varias llamadas en vivo seguidas: que el límite por minuto no la frene.
  LIMITE_VOZ_VIVO: "40/400",
};
const tick = (secreto) =>
  fetch(`${BASE}/api/cron/tick`, { method: "POST", headers: secreto ? { Authorization: `Bearer ${secreto}` } : {} });

/**
 * Proveedor de voz de mentira que se inyecta en la página: anota lo que el
 * Agente "dice" y deja simular lo que dice la persona y el volumen del micrófono.
 */
function instalarVozDePrueba() {
  const v = {
    id: "prueba", dicho: [], escuchando: false, callado: 0, volumen: 0, alTexto: null, soltar: null,
    async escuchar(al) { v.alTexto = al; v.escuchando = true; },
    async pausar() { v.escuchando = false; },
    hablar(texto) {
      v.dicho.push(texto);
      // Cada frase "suena" medio segundo, salvo que la callen.
      return new Promise((listo) => {
        const reloj = setTimeout(() => { v.soltar = null; listo(); }, v.lento ? 60000 : 500);
        v.soltar = () => { clearTimeout(reloj); v.soltar = null; listo(); };
      });
    },
    callar() { v.callado++; v.soltar?.(); },
    cerrar() { v.escuchando = false; v.soltar?.(); },
    segundosNuevos() { return 12; },
    nivel() { return v.volumen; },
    decir(texto) { v.alTexto?.(texto, true); },
  };
  window.__vozDePrueba = v;
}

async function esperarServidor() {
  for (let i = 0; i < 60; i++) {
    try {
      await fetch(BASE + "/ingresar");
      return;
    } catch {
      await new Promise((r) => setTimeout(r, 500));
    }
  }
  throw new Error("next start no levantó");
}

async function main() {
  const falso = crearServidor().listen(54321, "127.0.0.1");
  const modelos = crearModelos().listen(54322, "127.0.0.1");
  const next = spawn(process.execPath, [require.resolve("next/dist/bin/next"), "start", "-p", "3100"], {
    env: {
      ...process.env,
      NEXT_PUBLIC_SUPABASE_URL: FALSO,
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "clave-falsa",
      // Proveedores de mentira: mismas variables que en producción, apuntando a otro lado.
      GEMINI_API_KEY: "falsa",
      GEMINI_BASE_URL: MODELOS,
      GROQ_API_KEY: "falsa",
      GROQ_BASE_URL: `${MODELOS}/groq`,
      ...ENTORNO_EXTRA,
    },
    stdio: "ignore",
  });
  // Micrófono de mentira del propio navegador (un tono), para la llamada en vivo.
  const navegador = await chromium.launch({ args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] });
  try {
    await esperarServidor();
    const contexto = await navegador.newContext({ viewport: { width: 1280, height: 860 }, deviceScaleFactor: 1 });
    await contexto.addCookies([{ ...cookieDeSesion(), url: BASE }]);
    const pagina = await contexto.newPage();
    const errores = [];
    pagina.on("pageerror", (e) => errores.push(String(e)));
    pagina.on("console", (m) => m.type() === "error" && errores.push(m.text()));
    const captura = (nombre, p = pagina) => p.screenshot({ path: path.join(capturas, nombre + ".png"), fullPage: true });

    console.log("Proyectos");
    await pagina.goto(BASE + "/proyectos");
    await pagina.getByText("Todavía no hay proyectos").waitFor();
    ok("estado vacío de proyectos");
    await pagina.getByRole("button", { name: "Áreas" }).click();
    await pagina.getByLabel("Nueva área").fill("Casa");
    await pagina.getByRole("button", { name: "Agregar" }).click();
    await pagina.getByLabel("Nombre del área").waitFor();
    await pagina.getByRole("button", { name: "Cerrar" }).click();
    afirmar((await estado()).areas.length === 1, "área creada en la base");

    await pagina.getByRole("button", { name: "Nuevo" }).click();
    await pagina.getByLabel("Nombre", { exact: true }).fill("Reformar el baño");
    await pagina.getByLabel("Objetivo", { exact: true }).fill("Baño terminado y funcionando antes de las fiestas");
    await pagina.getByLabel("Área", { exact: true }).selectOption({ label: "Casa" });
    await pagina.getByRole("button", { name: "Crear proyecto" }).click();
    await pagina.waitForURL(/\/proyectos\/[0-9a-f-]{36}$/);
    await pagina.getByLabel("Nombre del proyecto").waitFor();
    ok("proyecto creado y abre su ficha");

    console.log("Ficha de proyecto");
    const alta = pagina.getByLabel("Nueva tarea", { exact: true });
    await alta.fill("Elegir azulejos mañana p1");
    await pagina.getByText("Vence mañana · Prioridad P1").waitFor();
    await alta.press("Enter");
    await alta.fill("Pedir presupuesto al plomero");
    await alta.press("Enter");
    await alta.fill("Comprar grifería");
    await alta.press("Enter");
    await pagina.getByRole("button", { name: "Elegir azulejos" }).waitFor();
    let e = await estado();
    const azulejos = e.tasks.find((t) => t.title === "Elegir azulejos");
    afirmar(azulejos?.due_date === fechaMvd(1) && azulejos.priority === 1 && azulejos.due_set_by === "usuario",
      "alta en una línea: lee «mañana» y «p1»");
    afirmar(e.tasks.length === 3, "tres tareas en la base");

    await pagina.getByRole("button", { name: "Elegir azulejos" }).click();
    const sub = pagina.getByLabel("Nueva subtarea");
    await sub.fill("Medir las paredes");
    await sub.press("Enter");
    await sub.fill("Ir a la barraca");
    await sub.press("Enter");
    await pagina.getByRole("dialog").getByRole("checkbox", { name: /Medir las paredes/ }).click();
    await pagina.getByText("Subtareas · 1/2").waitFor();
    await pagina.getByLabel("Notas").fill("Blancos de 30x60, mate.");
    await pagina.getByRole("dialog").getByLabel("Estado", { exact: true }).selectOption("bloqueada");
    await pagina.getByLabel("¿Qué la traba?").fill("Falta definir el color con Ana");
    await pagina.getByLabel("¿Qué la traba?").blur();
    // Cuándo la hacés: una hora sin día se toma para hoy.
    await pagina.getByLabel("Hora en que la hacés").fill("15:00");
    await pagina.getByText("A esa hora te aviso con una notificación.").waitFor();
    await captura("01-detalle-tarea");
    await pagina.getByRole("button", { name: "Cerrar" }).click();
    e = await estado();
    const t1 = e.tasks.find((t) => t.title === "Elegir azulejos");
    afirmar(e.tasks.filter((t) => t.parent_id === t1.id).length === 2, "subtareas creadas bajo la tarea");
    afirmar(e.tasks.find((t) => t.title === "Medir las paredes").completed_at, "subtarea marcada como hecha");
    afirmar(t1.status === "bloqueada" && t1.blocked_reason === "Falta definir el color con Ana" && t1.description === "Blancos de 30x60, mate.",
      "estado, motivo de bloqueo y notas guardados");
    afirmar(t1.plan_hora === "15:00" && t1.plan_fecha === fechaMvd(0) && t1.due_date === fechaMvd(1),
      "la hora en que la hacés se guarda aparte de la fecha límite (sin día, hoy)");

    await pagina.getByLabel("Nueva entrada de bitácora").fill("Decidimos no mover la bañera.");
    await pagina.getByLabel("Tipo de entrada").selectOption("decision");
    await pagina.getByRole("button", { name: "Anotar" }).click();
    await pagina.getByText("Decidimos no mover la bañera.").waitFor();
    afirmar((await estado()).project_log[0]?.kind === "decision", "entrada de bitácora guardada");
    await pagina.getByLabel("Descripción y contexto").fill("Presupuesto máximo: 80.000.");
    await pagina.getByLabel("Descripción y contexto").blur();
    await captura("02-ficha-proyecto");
    await pagina.reload();
    await pagina.getByText("Decidimos no mover la bañera.").waitFor();
    afirmar((await pagina.getByLabel("Descripción y contexto").inputValue()) === "Presupuesto máximo: 80.000.",
      "la ficha conserva los cambios al recargar");

    console.log("Hoy");
    const proyectoId = (await estado()).projects[0].id;
    await sembrar("tasks", { id: "aaaaaaaa-0000-4000-8000-000000000001", project_id: proyectoId, parent_id: null, title: "Pagar la seña", due_date: fechaMvd(-2), sort_order: 1 });
    await sembrar("tasks", { id: "aaaaaaaa-0000-4000-8000-000000000002", project_id: proyectoId, parent_id: null, title: "Retirar materiales", due_date: fechaMvd(0), sort_order: 2 });
    await pagina.goto(BASE + "/hoy");
    await pagina.getByRole("heading", { name: /Vencidas/ }).waitFor();
    await pagina.getByText("Venció hace", { exact: false }).or(pagina.getByText(/Venció/)).first().waitFor();
    ok("lo vencido aparece arriba, marcado");
    await pagina.getByText("Tu Agente todavía no te llama.").waitFor();
    ok("sin rutinas, Hoy avisa que el Agente todavía no llama");
    const altaHoy = pagina.getByLabel("Nueva tarea", { exact: true });
    await altaHoy.fill("Llamar al electricista");
    await altaHoy.press("Enter");
    await pagina.getByRole("button", { name: "Llamar al electricista" }).waitFor();
    afirmar((await estado()).tasks.find((t) => t.title === "Llamar al electricista").due_date === fechaMvd(0),
      "una tarea cargada en Hoy queda con fecha de hoy");
    await altaHoy.fill("Pagar la luz a las 18:30");
    await pagina.getByText("La hacés hoy a las 18:30").waitFor();
    await altaHoy.press("Enter");
    await pagina.getByRole("button", { name: "Pagar la luz" }).waitFor();
    const luz = (await estado()).tasks.find((t) => t.title === "Pagar la luz");
    afirmar(luz?.plan_hora === "18:30" && luz.plan_fecha === fechaMvd(0), "el alta en una línea lee la hora («a las 18:30»)");
    // En Hoy, lo que tiene hora va primero y por hora: azulejos (15:00) antes que la luz (18:30).
    const seccionHoy = pagina.locator("section").filter({ has: pagina.getByRole("heading", { name: /^Hoy/ }) });
    const titulosHoy = await seccionHoy.getByRole("button").allInnerTexts();
    const iAzulejos = titulosHoy.findIndex((x) => x.includes("Elegir azulejos"));
    const iLuz = titulosHoy.findIndex((x) => x.includes("Pagar la luz"));
    afirmar(iAzulejos >= 0 && iLuz > iAzulejos, `Hoy ordena por hora lo planificado (${JSON.stringify(titulosHoy)})`);
    await seccionHoy.getByText("La hacés: 15:00").waitFor();
    ok("la tarea muestra la hora en que la hacés");
    await pagina.getByRole("checkbox", { name: /Marcar «Retirar materiales» como hecha/ }).click();
    await pagina.getByRole("heading", { name: /Hechas hoy/ }).waitFor();
    afirmar((await estado()).tasks.find((t) => t.title === "Retirar materiales").status === "hecha", "marcar como hecha desde la lista");
    await captura("03-hoy");
    await pagina.getByRole("button", { name: "Esta semana", exact: true }).click();
    await captura("04-semana");
    ok("vista de la semana");

    // La tira de la semana: cada día se toca y muestra lo que hay ese día.
    const tira = pagina.getByRole("list", { name: "Esta semana" });
    const botonDe = (fecha) => tira.getByRole("button", { name: new RegExp(`^\\S+ ${Number(fecha.slice(8))} de `) });
    const esDomingo = new Date(fechaMvd(0) + "T12:00:00Z").getUTCDay() === 0;
    // El domingo cierra la semana: no hay un día que venga en la tira, se mira uno que pasó.
    const otroDia = esDomingo ? fechaMvd(-2) : fechaMvd(1);
    await botonDe(otroDia).click();
    afirmar((await botonDe(otroDia).getAttribute("aria-pressed")) === "true", "el día tocado en la tira queda elegido");
    await pagina.getByRole("region", { name: /^\S+ \d+ de / }).getByRole("heading", { level: 2 }).first().waitFor();
    afirmar((await pagina.getByRole("button", { name: "Llamar al electricista" }).count()) === 0, "un día de la tira no mezcla lo de hoy");
    if (esDomingo) {
      await pagina.getByRole("heading", { name: /Quedaron sin hacer/ }).waitFor();
      await pagina.getByRole("button", { name: "Pagar la seña" }).waitFor();
      ok("un día que pasó muestra lo que quedó sin hacer");
    } else {
      const altaDia = pagina.getByLabel("Nueva tarea", { exact: true });
      await altaDia.fill("Comprar pintura");
      await altaDia.press("Enter");
      await pagina.getByRole("button", { name: "Comprar pintura" }).waitFor();
      afirmar((await estado()).tasks.find((t) => t.title === "Comprar pintura")?.due_date === otroDia,
        "una tarea cargada desde un día de la tira queda para ese día");
    }
    await captura("04-dia");
    await botonDe(fechaMvd(0)).click();
    await pagina.getByRole("button", { name: "Llamar al electricista" }).waitFor();
    afirmar((await pagina.getByRole("button", { name: "Hoy", exact: true }).getAttribute("aria-pressed")) === "true",
      "tocar hoy en la tira vuelve a la vista de hoy");

    console.log("Tareas de varios días");
    const diaMes = (f) => `${Number(f.slice(8))}/${Number(f.slice(5, 7))}`;
    const altaViaje = pagina.getByLabel("Nueva tarea", { exact: true });
    await altaViaje.fill(`Viaje a Rocha ${diaMes(fechaMvd(0))} al ${diaMes(fechaMvd(2))}`);
    await pagina.getByText(/^Del hoy al /).waitFor();
    await altaViaje.press("Enter");
    const filaViaje = pagina.getByRole("listitem").filter({ hasText: "Viaje a Rocha" });
    await filaViaje.getByText("Día 1 de 3").waitFor();
    const viaje = (await estado()).tasks.find((t) => t.title === "Viaje a Rocha");
    afirmar(viaje?.plan_fecha === fechaMvd(0) && viaje.plan_hasta === fechaMvd(2) && viaje.due_date === null,
      "el alta en una línea lee varios días («1/12 al 3/12») y la tarea aparece en Hoy como «Día 1 de 3»");
    await filaViaje.getByRole("button", { name: /Viaje a Rocha/ }).click();
    afirmar((await pagina.getByLabel("Hasta, si dura varios días").inputValue()) === fechaMvd(2), "el detalle muestra hasta cuándo dura");
    await pagina.getByRole("checkbox", { name: "Es un evento" }).check();
    await pagina.getByText("Es un evento: cuando termina el último día se cierra sola.").waitFor();
    let esEvento = false;
    for (let i = 0; i < 50 && !esEvento; i++) {
      esEvento = (await estado()).tasks.find((t) => t.title === "Viaje a Rocha")?.es_evento === true;
      if (!esEvento) await new Promise((r) => setTimeout(r, 100));
    }
    afirmar(esEvento, "una tarea de varios días se marca como evento desde el detalle");
    await pagina.getByRole("button", { name: "Cerrar" }).click();
    await pagina.goto(BASE + "/calendario");
    await pagina.getByRole("heading", { name: "Calendario", level: 1 }).waitFor();
    afirmar((await pagina.getByText("Viaje a Rocha", { exact: true }).count()) >= 3, "en el Calendario aparece en cada uno de sus días");
    await captura("04b-varios-dias");

    console.log("Tareas que se repiten");
    await pagina.goto(BASE + "/hoy");
    const altaRepetida = pagina.getByLabel("Nueva tarea", { exact: true });
    await altaRepetida.fill("Revisar la kombucha cada 3 días");
    await pagina.getByText("Cada 3 días, la primera hoy").waitFor();
    await altaRepetida.press("Enter");
    const filaKombucha = pagina.getByRole("listitem").filter({ hasText: "Revisar la kombucha" });
    await filaKombucha.getByText("Se repite: cada 3 días").waitFor({ state: "attached" });
    const kombucha = (await estado()).tasks.find((t) => t.title === "Revisar la kombucha");
    afirmar(kombucha?.repetir === "cada:3" && kombucha.due_date === fechaMvd(0), "el alta en una línea lee «cada 3 días» y la primera vence hoy");
    await filaKombucha.getByRole("button", { name: /Revisar la kombucha/ }).click();
    afirmar((await pagina.locator("#tarea-repetir").inputValue()) === "cada" && (await pagina.locator("#tarea-repetir-dias").inputValue()) === "3",
      "el detalle muestra cómo se repite");
    await pagina.getByRole("button", { name: "Cerrar" }).click();
    await pagina.getByRole("checkbox", { name: /Marcar «Revisar la kombucha» como hecha/ }).click();
    let siguienteKombucha = null;
    for (let i = 0; i < 50 && !siguienteKombucha; i++) {
      siguienteKombucha = (await estado()).tasks.find((t) => t.repite_desde === kombucha.id) ?? null;
      if (!siguienteKombucha) await new Promise((r) => setTimeout(r, 100));
    }
    afirmar(siguienteKombucha?.due_date === fechaMvd(3) && siguienteKombucha.status === "pendiente" && siguienteKombucha.repetir === "cada:3",
      "al tildarla aparece sola la siguiente, a los 3 días");
    await pagina.getByText(/«Revisar la kombucha» se repite: la próxima es/).waitFor();
    await pagina.goto(BASE + "/calendario");
    await pagina.getByRole("heading", { name: "Calendario", level: 1 }).waitFor();
    await pagina.locator('button[title^="Se repite"]').first().waitFor({ timeout: 5000 });
    ok("en el Calendario se ven de anticipo las repeticiones que vienen");
    await captura("04c-repetir");

    console.log("Tablero");
    await pagina.goto(BASE + "/tablero");
    const tarjeta = pagina.getByRole("button", { name: /Pedir presupuesto al plomero/ });
    await tarjeta.waitFor();
    const destino = pagina.getByRole("region", { name: "En curso" }).getByRole("list");
    const a = await tarjeta.boundingBox();
    const b = await destino.boundingBox();
    await pagina.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
    await pagina.mouse.down();
    await pagina.mouse.move(a.x + a.width / 2 + 20, a.y + a.height / 2 + 5, { steps: 4 });
    await pagina.mouse.move(b.x + b.width / 2, b.y + 40, { steps: 12 });
    await pagina.mouse.up();
    await pagina.getByRole("region", { name: "En curso" }).getByText("Pedir presupuesto al plomero").waitFor();
    afirmar((await estado()).tasks.find((t) => t.title === "Pedir presupuesto al plomero").status === "en_curso",
      "arrastrar una tarjeta a otra columna cambia el estado");

    // Reordenar dentro de Pendiente: la última sube al primer lugar.
    const pendientes = pagina.getByRole("region", { name: "Pendiente" });
    const titulos = async () => (await pendientes.getByRole("listitem").allInnerTexts()).map((x) => x.split("\n")[0]);
    const antes = await titulos();
    const ultima = pendientes.getByRole("listitem").last();
    const primera = pendientes.getByRole("listitem").first();
    const u = await ultima.boundingBox();
    const p = await primera.boundingBox();
    await pagina.mouse.move(u.x + u.width / 2, u.y + u.height / 2);
    await pagina.mouse.down();
    await pagina.mouse.move(u.x + u.width / 2, u.y + u.height / 2 - 15, { steps: 4 });
    await pagina.mouse.move(p.x + p.width / 2, p.y + 4, { steps: 12 });
    await pagina.mouse.up();
    await pagina.waitForTimeout(400);
    const despues = await titulos();
    afirmar(antes.length >= 2 && despues[0] === antes[antes.length - 1], `reordenar dentro de la columna (${antes.join(" | ")} → ${despues.join(" | ")})`);
    await pagina.reload();
    await pendientes.getByRole("listitem").first().waitFor();
    afirmar((await titulos())[0] === despues[0], "el orden nuevo sobrevive a recargar");

    // Con teclado: Espacio levanta, flecha derecha cambia de columna, Espacio suelta.
    const conTeclado = pagina.getByRole("button", { name: /Pagar la seña/ });
    await conTeclado.focus();
    await pagina.keyboard.press("Space");
    await pagina.waitForTimeout(150);
    await pagina.keyboard.press("ArrowRight");
    await pagina.waitForTimeout(150);
    await pagina.keyboard.press("Space");
    await pagina.waitForTimeout(400);
    const tecla = (await estado()).tasks.find((t) => t.title === "Pagar la seña").status;
    afirmar(tecla !== "pendiente", `mover una tarjeta con el teclado (quedó «${tecla}»)`);
    await captura("05-tablero");

    console.log("Calendario");
    await pagina.goto(BASE + "/calendario");
    await pagina.getByRole("button", { name: /tarea/ }).first().waitFor();
    await captura("06-calendario");
    const manana = fechaMvd(1);
    const pasado = fechaMvd(3);
    if (manana.slice(0, 7) === pasado.slice(0, 7) && manana.slice(0, 7) === fechaMvd(0).slice(0, 7)) {
      // Arrastra la ficha de «Elegir azulejos» hasta el día `pasado` (la ficha está en el día por el que se ubica).
      const arrastrarAzulejos = async () => {
        const ficha = pagina.locator("span[role=presentation]", { hasText: "Elegir azulejos" });
        const celdas = pagina.locator("div.grid.grid-cols-7 > div");
        const todas = await celdas.count();
        // La celda de destino se busca por su etiqueta accesible (día del mes).
        let destinoCelda = null;
        for (let i = 0; i < todas; i++) {
          const etiqueta = await celdas.nth(i).getByRole("button").first().getAttribute("aria-label");
          if (etiqueta && new RegExp(` ${Number(pasado.slice(8))} de `).test(etiqueta) && (await celdas.nth(i).locator("span").first().getAttribute("class")).includes("text-texto-2")) {
            destinoCelda = celdas.nth(i);
            break;
          }
        }
        const f = await ficha.boundingBox();
        const c = await destinoCelda.boundingBox();
        await pagina.mouse.move(f.x + f.width / 2, f.y + f.height / 2);
        await pagina.mouse.down();
        await pagina.mouse.move(f.x + f.width / 2 + 10, f.y + f.height / 2 + 10, { steps: 4 });
        await pagina.mouse.move(c.x + c.width / 2, c.y + c.height - 12, { steps: 12 });
        await pagina.mouse.up();
        await pagina.waitForTimeout(400);
      };
      // Tiene día planificado (hoy a las 15:00): se mueve ese día, con su hora, y la fecha límite queda.
      await arrastrarAzulejos();
      let azul = (await estado()).tasks.find((t) => t.title === "Elegir azulejos");
      afirmar(azul.plan_fecha === pasado && azul.plan_hora === "15:00" && azul.due_date === manana,
        "arrastrar en el calendario una tarea planificada cambia el día en que la hacés");
      // Sin día planificado, se ubica por la fecha límite y arrastrarla cambia esa fecha.
      await editar("tasks", azul.id, { plan_fecha: null, plan_hora: null });
      await pagina.reload();
      await pagina.getByRole("button", { name: /tarea/ }).first().waitFor();
      await arrastrarAzulejos();
      azul = (await estado()).tasks.find((t) => t.title === "Elegir azulejos");
      afirmar(azul.due_date === pasado && azul.plan_fecha === null, "arrastrar una tarea a otro día cambia la fecha límite");
    } else {
      console.log("  – arrastre entre días omitido (fin de mes)");
    }
    await pagina.getByLabel("Nueva tarea", { exact: true }).fill("Barrer el patio");
    await pagina.getByLabel("Nueva tarea", { exact: true }).press("Enter");
    await pagina.getByRole("button", { name: "Barrer el patio" }).waitFor();
    ok("alta de tarea en el día elegido");

    console.log("Filtro, archivar y borrar");
    await pagina.goto(BASE + "/proyectos");
    await pagina.getByRole("button", { name: "Nuevo" }).click();
    await pagina.getByLabel("Nombre", { exact: true }).fill("Correr 10 km");
    await pagina.getByRole("button", { name: "Crear proyecto" }).click();
    await pagina.waitForURL(/\/proyectos\/[0-9a-f-]{36}$/);
    await pagina.getByLabel("Nueva tarea", { exact: true }).fill("Salir a trotar hoy");
    await pagina.getByLabel("Nueva tarea", { exact: true }).press("Enter");
    await pagina.getByRole("button", { name: "Salir a trotar" }).waitFor();
    await pagina.goto(BASE + "/hoy");
    await pagina.getByRole("button", { name: "Salir a trotar" }).waitFor();
    await pagina.getByLabel("Filtrar por proyecto").selectOption({ label: "Reformar el baño" });
    await pagina.getByRole("button", { name: "Salir a trotar" }).waitFor({ state: "detached" });
    ok("el filtro por proyecto esconde lo de otros proyectos");
    await pagina.goto(BASE + "/tablero");
    await pagina.getByRole("button", { name: /Comprar grifería/ }).waitFor();
    afirmar((await pagina.getByRole("button", { name: /Salir a trotar/ }).count()) === 0, "el filtro se recuerda entre vistas");
    await pagina.getByRole("button", { name: "Quitar" }).click();
    await pagina.getByRole("button", { name: /Salir a trotar/ }).click();
    await pagina.getByRole("button", { name: "Archivar" }).click();
    await pagina.getByText("Tarea archivada.").waitFor();
    afirmar((await estado()).tasks.find((t) => t.title === "Salir a trotar").archived_at, "archivar no borra: marca archived_at");
    await pagina.getByRole("button", { name: "Deshacer" }).click();
    await pagina.getByRole("button", { name: /Salir a trotar/ }).waitFor();
    afirmar(!(await estado()).tasks.find((t) => t.title === "Salir a trotar").archived_at, "deshacer el archivado");
    await pagina.getByRole("button", { name: /Salir a trotar/ }).click();
    await pagina.getByRole("button", { name: "Borrar", exact: true }).click();
    await pagina.getByRole("button", { name: "Sí, borrar" }).click();
    await pagina.waitForTimeout(300);
    afirmar(!(await estado()).tasks.some((t) => t.title === "Salir a trotar"), "borrar para siempre pide confirmación y borra");

    console.log("Agente por chat");
    e = await estado();
    const griferia = e.tasks.find((t) => t.title === "Comprar grifería");
    const electricista = e.tasks.find((t) => t.title === "Llamar al electricista");
    await guion([
      { proveedor: "gemini", llamadas: [
        { nombre: "actualizar_tarea", argumentos: { tarea_id: corto(griferia.id), estado: "hecha" } },
        { nombre: "actualizar_tarea", argumentos: { tarea_id: corto(electricista.id), estado: "bloqueada", motivo_bloqueo: "Espera una respuesta" } },
      ] },
      { proveedor: "gemini", texto: "Listo: grifería hecha y lo del electricista queda trabado hasta que te contesten. ¿Cuándo le volvés a escribir?" },
    ]);
    await pagina.goto(BASE + "/chat");
    const mensaje = pagina.getByLabel("Mensaje para el Agente");
    await mensaje.fill("Terminé de comprar la grifería y lo del electricista está trabado porque espero una respuesta");
    await mensaje.press("Enter");
    await pagina.getByText("¿Cuándo le volvés a escribir?").waitFor();
    await pagina.getByText("«Comprar grifería»: hecha").waitFor();
    await pagina.getByText("«Llamar al electricista»: bloqueada, trabada por: Espera una respuesta").waitFor();
    e = await estado();
    afirmar(e.tasks.find((t) => t.id === griferia.id).status === "hecha" && e.tasks.find((t) => t.id === electricista.id).blocked_reason === "Espera una respuesta",
      "«terminé X y Z está trabado»: el Agente actualiza las dos tareas");
    afirmar(e.change_log.length === 2 && e.change_log[0].old_values.status === "pendiente", "cada cambio queda registrado con el valor anterior");
    const enviado = (await pedidosAlModelo())[0];
    afirmar(enviado.cuerpo.systemInstruction.parts[0].text.includes(`[${corto(griferia.id)}] Comprar grifería`) && !JSON.stringify(enviado.cuerpo).includes(griferia.id),
      "el modelo recibe el resumen del panel con ids cortos");
    await captura("12-chat");
    await pagina.getByRole("button", { name: "Deshacer" }).first().click();
    await pagina.getByText("Deshecho").waitFor();
    afirmar((await estado()).tasks.find((t) => t.id === griferia.id).status === "pendiente", "Deshacer devuelve la tarea a como estaba");

    await guion([{ proveedor: "gemini", estado: 429 }, { proveedor: "groq", texto: "Sigo yo. ¿Qué más quedó pendiente?" }]);
    await mensaje.fill("¿Y ahora qué hago?");
    await mensaje.press("Enter");
    await pagina.getByText("Sigo yo. ¿Qué más quedó pendiente?").waitFor();
    await pagina.getByText("Gemini llegó a su límite; sigue el siguiente.").waitFor();
    ok("si Gemini devuelve 429, responde Groq sin cortar la conversación");
    await pagina.goto(BASE + "/tablero");
    await pagina.getByRole("region", { name: "Bloqueada" }).getByText("Llamar al electricista").waitFor();
    ok("los cambios del Agente se ven en el Tablero");

    await guion([{ siSistema: "archiva una sesión", texto: JSON.stringify({
      resumen: "Dejaste trabado lo del electricista y quedaste en volver a escribirle el jueves.",
      compromisos: [{ texto: "Escribirle al electricista", fecha: fechaMvd(2) }],
      memorias: [{ categoria: "obstaculo_recurrente", contenido: "Se le traban las tareas que dependen de la respuesta de otra persona.", memoria_id: null }],
      bitacora: [{ proyecto_id: corto(proyectoId), texto: "El electricista todavía no contestó." }],
    }) }]);
    await pagina.goto(BASE + "/chat");
    await pagina.getByText("Sigo yo. ¿Qué más quedó pendiente?").waitFor();
    ok("al volver al chat sigue la misma conversación");
    await pagina.getByRole("button", { name: "Terminar" }).click();
    await pagina.waitForURL(/\/sesiones\/[0-9a-f-]{36}$/);
    await pagina.getByText("Dejaste trabado lo del electricista").waitFor();
    await pagina.getByText("Escribirle al electricista").waitFor();
    await pagina.getByText("Deshecho").waitFor();
    await captura("13-resumen-sesion");
    e = await estado();
    afirmar(e.sessions[0].status === "completada" && e.sessions[0].providers_used.join() === "gemini,groq", "la sesión se cierra y guarda qué proveedores respondieron");
    afirmar(e.memories.length === 1 && e.project_log.some((x) => x.kind === "resumen_llamada"), "al cerrar quedan la memoria nueva y el resumen en la bitácora del proyecto");

    console.log("Informes");
    await pagina.goto(BASE + "/informes");
    await pagina.getByText("Todavía no hay informes").waitFor();
    ok("estado vacío de informes, con ejemplos de cómo pedirlos");
    const primeroDelMes = fechaMvd(0).slice(0, 8) + "01";
    // Sin atar el guion a un proveedor: más arriba Gemini devolvió un 429 y puede seguir salteado.
    await guion([
      { llamadas: [{ nombre: "armar_informe", argumentos: {
        titulo: "Tareas hechas este mes", desde: primeroDelMes, hasta: fechaMvd(0),
        bloques: ["numero hechas", "numero puntualidad", "barras hechas,creadas por semana", "reparto pendientes por proyecto", "lista hechas"],
      } }] },
      { siSistema: "lectura de un informe", texto: "**Venís bien**: cerraste lo que te propusiste. Lo flojo son las fechas: ponelas con un día de margen." },
      { texto: "Te armé el informe del mes. Lo tenés en Informes." },
    ]);
    await pagina.goto(BASE + "/chat");
    await pagina.getByLabel("Mensaje para el Agente").fill("Armame un informe en PDF de mis tareas hechas este mes");
    await pagina.getByLabel("Mensaje para el Agente").press("Enter");
    await pagina.getByText("Te armé el informe del mes.").waitFor();
    await pagina.getByText("Informe «Tareas hechas este mes»").waitFor();
    e = await estado();
    const hechasEsperadas = e.tasks.filter((t) => t.status === "hecha" && !t.parent_id).length;
    afirmar(e.informes.length === 1 && e.informes[0].datos.bloques[0].valor === hechasEsperadas && hechasEsperadas > 0,
      `el Agente arma el informe y el número lo calcula la app (${hechasEsperadas} hechas)`);
    afirmar(e.informes[0].analisis === "Venís bien: cerraste lo que te propusiste. Lo flojo son las fechas: ponelas con un día de margen.",
      "la lectura del Agente se guarda sin formato");
    const pedidoLectura = (await pedidosAlModelo()).find((x) => sistemaDe(x).includes("lectura de un informe"));
    afirmar(JSON.stringify(pedidoLectura.cuerpo).includes(`Tareas hechas: ${hechasEsperadas}`) && !JSON.stringify(pedidoLectura.cuerpo).includes("Retirar materiales"),
      "para la lectura el modelo recibe los números ya calculados, no las tareas");
    await captura("27-chat-informe");
    await pagina.getByRole("link", { name: "Ver informe" }).click();
    await pagina.waitForURL(/\/informes\/[0-9a-f-]{36}$/);
    await pagina.getByRole("heading", { name: "Tareas hechas este mes", level: 1 }).waitFor();
    await pagina.getByText("Lectura del Agente").waitFor();
    await pagina.getByRole("heading", { name: "Tareas hechas y creadas por semana" }).waitFor();
    await pagina.getByRole("group", { name: "Tareas hechas y creadas por semana" }).waitFor();
    await pagina.getByRole("heading", { name: /^Tareas hechas · / }).waitFor();
    ok("el informe se abre desde el chat, con lectura, números, gráficos y lista");
    // Al pasar por una franja del gráfico se leen sus valores; todo está también en la tabla.
    const franja = pagina.getByRole("group", { name: "Tareas hechas y creadas por semana" }).locator("rect[role=img]").last();
    await franja.hover();
    const lectura = pagina.locator("section").filter({ has: pagina.getByRole("heading", { name: "Tareas hechas y creadas por semana" }) }).locator("[aria-live]");
    afirmar(/Tareas hechas\s*\d+/.test((await lectura.innerText()).replace(/\n/g, " ")), `al pasar por el gráfico se leen los valores (${(await lectura.innerText()).replace(/\n/g, " ")})`);
    await pagina.getByText("Ver como tabla").first().click();
    await pagina.getByRole("columnheader", { name: "Tareas creadas" }).waitFor();
    ok("cada gráfico tiene su tabla");
    await captura("28-informe");
    const bajada = pagina.waitForEvent("download");
    await pagina.getByRole("button", { name: "Descargar PDF" }).click();
    const pdf = await bajada;
    const bytesPdf = require("node:fs").readFileSync(await pdf.path());
    afirmar(pdf.suggestedFilename() === "tareas-hechas-este-mes.pdf" && bytesPdf.subarray(0, 5).toString() === "%PDF-" && bytesPdf.length > 1500,
      `el informe se baja como PDF (${pdf.suggestedFilename()}, ${bytesPdf.length} bytes)`);
    if (process.env.GUARDAR_PDF) require("node:fs").writeFileSync(process.env.GUARDAR_PDF, bytesPdf);
    await pagina.goto(BASE + "/informes");
    await pagina.getByRole("link", { name: /Tareas hechas este mes/ }).waitFor();
    ok("el informe queda guardado en la sección Informes");
    await captura("29-informes");
    const informeId = e.informes[0].id;
    // Se cierra esta conversación para que lo que sigue arranque en una sesión nueva.
    await guion([{ siSistema: "archiva una sesión", texto: JSON.stringify({ resumen: "Pediste el informe de tus tareas del mes.", compromisos: [], memorias: [], bitacora: [] }) }]);
    await pagina.goto(BASE + "/chat");
    await pagina.getByText("Te armé el informe del mes.").waitFor();
    await pagina.getByRole("button", { name: "Terminar" }).click();
    await pagina.waitForURL(/\/sesiones\/[0-9a-f-]{36}$/);
    await pagina.getByRole("link", { name: "Ver informe" }).waitFor();
    ok("el resumen de la sesión también enlaza al informe");

    await pagina.goto(BASE + "/configuracion");
    await pagina.getByText("Cerebro del Agente").waitFor();
    await pagina.getByRole("button", { name: "Subir Groq" }).click();
    await pagina.waitForTimeout(300);
    afirmar((await estado()).profiles[0].agent_config.orden_proveedores.join() === "claude,groq,gemini,ollama", "el orden de proveedores se guarda en el perfil");
    await pagina.getByRole("button", { name: "Bajar Groq" }).click();
    await pagina.goto(BASE + "/configurar");
    await pagina.getByText("Gemini (cerebro gratuito)").waitFor();
    afirmar((await pagina.getByText("Pendiente", { exact: true }).count()) > 0 && (await pagina.getByText("Configurada", { exact: true }).count()) >= 3,
      "/configurar lista cada integración como configurada o pendiente");
    afirmar(!(await pagina.content()).includes("clave-falsa"), "/configurar no muestra ningún valor");

    console.log("Memoria y entrevista inicial");
    await editar("profiles", null, { onboarding_done: false });
    await guion([
      { texto: "Hola, soy tu Agente. Para empezar: ¿cuáles son las áreas de tu vida que querés ordenar?" },
      { llamadas: [
        { nombre: "crear_area", argumentos: { nombre: "Salud" } },
        { nombre: "crear_proyecto", argumentos: { nombre: "Correr 10 km", objetivo: "Correr 10 km sin parar antes de marzo" } },
        { nombre: "guardar_memoria", argumentos: { categoria: "rutina", contenido: "Rinde mejor a la mañana temprano." } },
      ] },
      { texto: "Te armé el área Salud y el proyecto de correr. ¿Qué suele frenarte?" },
    ]);
    await pagina.goto(BASE + "/bienvenida");
    await pagina.getByRole("heading", { name: "La entrevista inicial" }).waitFor();
    await captura("14-bienvenida");
    await pagina.getByRole("link", { name: "Hacerla por escrito" }).click();
    await pagina.getByText("¿cuáles son las áreas de tu vida").waitFor();
    ok("en la entrevista inicial el Agente abre la conversación");
    afirmar(sistemaDe((await pedidosAlModelo()).at(-1)).includes("ENTREVISTA INICIAL"), "el modelo recibe el guion de la entrevista");
    await pagina.getByLabel("Mensaje para el Agente").fill("Salud: quiero correr 10 km. Rindo mejor a la mañana.");
    await pagina.getByLabel("Mensaje para el Agente").press("Enter");
    await pagina.getByText("¿Qué suele frenarte?").waitFor();
    await pagina.getByText("Nuevo proyecto: «Correr 10 km»").waitFor();
    e = await estado();
    afirmar(e.areas.some((a) => a.name === "Salud") && e.projects.some((p) => p.name === "Correr 10 km") && e.memories.some((m) => m.content.includes("mañana temprano")),
      "la entrevista deja áreas, proyectos y memorias cargadas");
    await guion([{ siSistema: "archiva una sesión", texto: JSON.stringify({
      resumen: "Armamos el área Salud y el proyecto de correr 10 km.",
      compromisos: [{ texto: "Salir a correr el sábado", fecha: null }],
      memorias: [{ categoria: "objetivo", contenido: "Quiere correr 10 km sin parar.", memoria_id: null }],
      bitacora: [],
    }) }]);
    await pagina.getByRole("button", { name: "Terminar" }).click();
    await pagina.waitForURL(/\/sesiones\/[0-9a-f-]{36}$/);
    await pagina.getByText("Armamos el área Salud").waitFor();
    e = await estado();
    afirmar(e.profiles[0].onboarding_done === true && e.sessions.some((x) => x.kind === "onboarding" && x.status === "completada"),
      "al terminar la entrevista el perfil queda marcado como hecho");

    await pagina.goto(BASE + "/memoria");
    await pagina.getByText("Rinde mejor a la mañana temprano.").waitFor();
    await pagina.getByText("Quiere correr 10 km sin parar.").waitFor();
    await pagina.getByRole("link", { name: "ver la sesión de donde salió" }).first().waitFor();
    await captura("15-memoria");
    await pagina.getByRole("button", { name: "Editar: Rinde mejor a la mañana temprano." }).click();
    await pagina.getByLabel("Texto de la memoria").fill("Rinde mejor de 7 a 10 de la mañana.");
    await pagina.getByRole("button", { name: "Guardar" }).click();
    await pagina.getByText("La escribiste o corregiste vos").waitFor();
    e = await estado();
    afirmar(e.memories.find((m) => m.content === "Rinde mejor de 7 a 10 de la mañana.")?.edited_by_user === true, "editar una memoria la marca como tuya (el Agente no la pisa)");
    const antesDeBorrar = e.memories.length;
    await pagina.getByRole("button", { name: /^Borrar: Se le traban/ }).click();
    await pagina.waitForTimeout(300);
    afirmar((await estado()).memories.length === antesDeBorrar - 1, "borrar una memoria");

    await guion([{ texto: "La vez pasada quedaste en salir a correr el sábado. ¿Saliste?" }]);
    await pagina.goto(BASE + "/chat");
    await pagina.getByLabel("Mensaje para el Agente").fill("Hola");
    await pagina.getByLabel("Mensaje para el Agente").press("Enter");
    await pagina.getByText("¿Saliste?").waitFor();
    const sistemaNuevo = sistemaDe((await pedidosAlModelo()).at(-1));
    afirmar(sistemaNuevo.includes("Rinde mejor de 7 a 10 de la mañana.") && sistemaNuevo.includes("Compromisos: Salir a correr el sábado"),
      "en la sesión siguiente el modelo recibe las memorias (ya corregidas) y los compromisos anteriores");

    console.log("Llamada de voz (proveedor de voz de mentira)");
    const token = await pagina.evaluate(() => fetch("/api/voice/token", { method: "POST" }).then((r) => r.json()));
    afirmar(token.azure === true && token.token === "token-de-mentira" && token.voz === "es-UY-MateoNeural" && !JSON.stringify(token).includes("falsa"),
      "el servidor entrega un token corto de Azure y nunca la clave");
    const llamada = await (await sembrar("sessions", { kind: "llamada_programada", channel: "voz", status: "notificada", scheduled_at: new Date().toISOString(), notified_at: new Date().toISOString(), focus: "Repaso breve del día", target_minutes: 5 })).json();
    e = await estado();
    const paraLlamada = e.tasks.find((t) => t.title === "Barrer el patio");
    await guion([
      { texto: "Hola. La vez pasada quedaste en salir a correr el sábado. ¿Saliste?" },
      { llamadas: [{ nombre: "actualizar_tarea", argumentos: { tarea_id: corto(paraLlamada.id), fecha_limite: fechaMvd(2) } }] },
      { texto: "Te dejo lo del patio para pasado mañana. Ahora contame con calma cómo viene todo lo demás, porque quiero repasar tarea por tarea y eso lleva un rato largo de conversación entre los dos." },
      { texto: "Dale, te escucho." },
    ]);
    const conVoz = await contexto.newPage();
    await conVoz.addInitScript(instalarVozDePrueba);
    conVoz.on("pageerror", (x) => errores.push("llamada: " + String(x)));
    await conVoz.goto(`${BASE}/llamada/${llamada.id}`);
    await conVoz.getByText("Tu Agente te está llamando").waitFor();
    await conVoz.getByText("Repaso breve del día").waitFor();
    await conVoz.getByRole("button", { name: "Atender" }).click();
    await conVoz.getByText("¿Saliste?").waitFor();
    await conVoz.getByText("Te escucho").waitFor();
    afirmar((await conVoz.evaluate(() => window.__vozDePrueba.dicho.join(" | "))) === "Hola. La vez pasada quedaste en salir a correr el sábado. | ¿Saliste?",
      "al atender, el Agente abre la llamada y habla por oraciones");
    afirmar(sistemaDe((await pedidosAlModelo()).at(-1)).includes("LLAMADA PROGRAMADA") && (await estado()).sessions.find((x) => x.id === llamada.id).status === "en_curso",
      "la llamada pasa a «en curso» y el modelo recibe el guion de voz con el foco");
    await captura("16-llamada", conVoz);

    await conVoz.evaluate(() => { window.__vozDePrueba.lento = true; window.__vozDePrueba.decir("Sí, salí. Lo del patio no llegué."); });
    await conVoz.getByText("«Barrer el patio»: fecha límite →").waitFor();
    await conVoz.getByText("Hablando").waitFor();
    afirmar((await estado()).tasks.find((t) => t.id === paraLlamada.id).due_set_by === "agente", "lo que digo en la llamada actualiza el panel (fecha puesta por el Agente)");
    await conVoz.getByText("Hablá cuando quieras: me callo al instante").waitFor();
    ok("mientras el Agente habla, la pantalla dice que alcanza con hablar para interrumpirlo");
    // Hablar encima: el volumen del micrófono sube y se sostiene.
    await conVoz.evaluate(() => { window.__vozDePrueba.volumen = 0.4; });
    await conVoz.getByText("Te escucho").waitFor();
    const trasInterrumpir = await conVoz.evaluate(() => ({ callado: window.__vozDePrueba.callado, escuchando: window.__vozDePrueba.escuchando, dicho: window.__vozDePrueba.dicho.length }));
    afirmar(trasInterrumpir.callado >= 1 && trasInterrumpir.escuchando && trasInterrumpir.dicho === 3, "si hablo encima, el Agente corta y vuelve a escuchar");
    await conVoz.evaluate(() => { window.__vozDePrueba.volumen = 0; window.__vozDePrueba.lento = false; });
    await conVoz.getByRole("button", { name: "Silenciar" }).click();
    await conVoz.getByText("Micrófono silenciado").waitFor();
    await conVoz.evaluate(() => window.__vozDePrueba.decir("esto no se envía"));
    await conVoz.getByRole("button", { name: "Activar" }).click();
    await conVoz.evaluate(() => window.__vozDePrueba.decir("Listo, eso es todo."));
    await conVoz.getByText("Dale, te escucho.").waitFor();
    afirmar(!(await conVoz.getByText("esto no se envía").count()), "con el micrófono silenciado no se envía nada");

    await guion([{ siSistema: "archiva una sesión", texto: JSON.stringify({
      resumen: "Repasamos el día y quedó el patio para pasado mañana.",
      compromisos: [{ texto: "Barrer el patio", fecha: fechaMvd(2) }], memorias: [],
      bitacora: [{ proyecto_id: corto(proyectoId), texto: "Se movió lo del patio." }],
    }) }]);
    await conVoz.getByRole("button", { name: "Cortar" }).click();
    await conVoz.waitForURL(/\/sesiones\/[0-9a-f-]{36}$/);
    await conVoz.getByText("Repasamos el día y quedó el patio").waitFor();
    await conVoz.getByText("«Barrer el patio»: fecha límite →").waitFor();
    e = await estado();
    afirmar(e.sessions.find((x) => x.id === llamada.id).status === "completada" && e.project_log.some((x) => x.content === "Se movió lo del patio."),
      "al cortar veo el resumen, los cambios aplicados y la bitácora actualizada");
    afirmar(e.voice_usage[0]?.stt_seconds >= 12, "los segundos de escucha se suman al contador del mes");

    // Pasar a texto sin perder el hilo.
    const otra = await (await sembrar("sessions", { kind: "llamada_programada", channel: "voz", status: "notificada", scheduled_at: new Date().toISOString(), notified_at: new Date().toISOString() })).json();
    await guion([{ texto: "Hola de nuevo. ¿Cómo venís?" }, { texto: "Seguimos por acá entonces." }]);
    await conVoz.goto(`${BASE}/llamada/${otra.id}`);
    await conVoz.getByRole("button", { name: "Atender" }).click();
    await conVoz.getByText("¿Cómo venís?").waitFor();
    await conVoz.getByRole("button", { name: "A texto" }).click();
    await conVoz.waitForURL(/\/chat\?sesion=/);
    await conVoz.getByText("Hola de nuevo. ¿Cómo venís?").waitFor();
    await conVoz.getByLabel("Mensaje para el Agente").fill("Sigo por escrito");
    await conVoz.getByLabel("Mensaje para el Agente").press("Enter");
    await conVoz.getByText("Seguimos por acá entonces.").waitFor();
    ok("pasar la llamada a texto conserva la conversación");
    await fetch(`${FALSO}/__editar`, { method: "POST", body: JSON.stringify({ tabla: "sessions", id: otra.id, cambios: { status: "completada" } }) });

    // Chat de voz iniciado por la persona, sin micrófono: escribe y el Agente habla.
    await guion([{ texto: "Anotado. ¿Algo más?" }]);
    await conVoz.goto(BASE + "/chat");
    await conVoz.getByRole("button", { name: "Hablar" }).click();
    await conVoz.waitForURL(/\/llamada\/[0-9a-f-]{36}$/);
    // Si había una charla abierta, la sigue por voz; si no, crea un chat de voz nuevo.
    await conVoz.getByRole("button", { name: /Sin micrófono/ }).click();
    await conVoz.getByText("Escribí abajo").waitFor();
    afirmar((await conVoz.evaluate(() => window.__vozDePrueba.escuchando)) === false, "chat de voz sin micrófono: no intenta escuchar");
    const dichoAntes = await conVoz.evaluate(() => window.__vozDePrueba.dicho.length);
    await conVoz.getByLabel("Escribirle al Agente").fill("Anotame comprar pintura");
    await conVoz.getByLabel("Escribirle al Agente").press("Enter");
    await conVoz.getByText("Anotado. ¿Algo más?").waitFor();
    afirmar((await conVoz.evaluate(() => window.__vozDePrueba.dicho.length)) === dichoAntes + 1, "escribo en el chat de voz y el Agente responde hablando");
    await conVoz.getByRole("button", { name: "Usar micrófono" }).click();
    await conVoz.getByText("Te escucho").waitFor();
    afirmar(await conVoz.evaluate(() => window.__vozDePrueba.escuchando), "el micrófono se puede activar después, sin cortar");
    e = await estado();
    const deVoz = e.sessions.find((x) => x.id === conVoz.url().split("/").pop());
    afirmar(deVoz?.kind === "chat" && sistemaDe((await pedidosAlModelo()).at(-1)).includes("conversación de VOZ"), "el chat de voz lo puedo iniciar yo, y el modelo responde en formato de voz");
    await editar("sessions", deVoz.id, { status: "completada" });

    // Sin cupo de Azure el servidor deja de entregar tokens.
    await fetch(`${FALSO}/rest/v1/rpc/sumar_uso_voz`, { method: "POST", body: JSON.stringify({ p_user: "11111111-1111-1111-1111-111111111111", p_stt: 18000, p_tts: 0 }) });
    const sinCupo = await conVoz.evaluate(() => fetch("/api/voice/token", { method: "POST" }).then((r) => r.json()));
    afirmar(sinCupo.azure === false && sinCupo.motivo === "agotado", "con el cupo agotado el servidor no entrega más tokens de Azure");
    await conVoz.goto(BASE + "/configuracion");
    await conVoz.getByText("Cupo agotado").waitFor();
    ok("la configuración muestra el uso del mes y el aviso de cupo");
    await conVoz.getByLabel("Interrumpir al Agente hablando").selectOption("baja");
    afirmar(await conVoz.evaluate(() => localStorage.getItem("miagente.voz.interrupcion")) === "baja",
      "la sensibilidad para interrumpir hablando se elige en Configuración y queda en el dispositivo");
    await conVoz.reload();
    await conVoz.getByLabel("Interrumpir al Agente hablando").waitFor();
    afirmar(await conVoz.getByLabel("Interrumpir al Agente hablando").inputValue() === "baja", "al volver, la sensibilidad elegida sigue ahí");
    await conVoz.getByLabel("Interrumpir al Agente hablando").selectOption("normal");
    await conVoz.close();

    console.log("Llamada en vivo (servicio de voz de mentira, micrófono de mentira del navegador)");
    const vivo = async () => (await (await fetch(`${MODELOS}/__vivo`)).json()).conexiones;
    const servicio = (...enviar) => fetch(`${MODELOS}/__vivo`, { method: "POST", body: JSON.stringify({ enviar }) });
    const hasta = async (condicion, texto, ms = 15000) => {
      const limite = Date.now() + ms;
      for (;;) {
        const valor = await condicion();
        if (valor) return valor;
        if (Date.now() > limite) throw new Error("FALLÓ (no llegó a pasar): " + texto);
        await new Promise((r) => setTimeout(r, 100));
      }
    };
    // La voz del Agente como la manda el servicio: PCM de 16 bits a 24 kHz, en base64.
    const voz = (ms) => {
      const bytes = Buffer.alloc(24 * ms * 2);
      for (let i = 0; i < 24 * ms; i++) bytes.writeInt16LE(Math.round(6000 * Math.sin((2 * Math.PI * 330 * i) / 24000)), i * 2);
      return { serverContent: { modelTurn: { parts: [{ inlineData: { mimeType: "audio/pcm;rate=24000", data: bytes.toString("base64") } }] } } };
    };
    const dice = (text) => ({ serverContent: { outputTranscription: { text } } });
    const dijiste = (text) => ({ serverContent: { inputTranscription: { text } } });
    const finTurno = { serverContent: { turnComplete: true } };
    const pedidosVivo = async () => (await pedidosAlModelo()).filter((x) => x.proveedor === "vivo");

    const enVivo = await (await sembrar("sessions", { kind: "llamada_programada", channel: "voz", status: "notificada", scheduled_at: new Date().toISOString(), notified_at: new Date().toISOString(), focus: "Repaso en vivo", target_minutes: 5 })).json();
    const contextoVivo = await navegador.newContext({ viewport: { width: 420, height: 860 }, deviceScaleFactor: 1, permissions: ["microphone"] });
    // Este dispositivo tiene elegido el tema claro y el rojo como color principal: así se ve la llamada.
    await contextoVivo.addCookies([
      { ...cookieDeSesion(), url: BASE },
      { name: "miagente-tema", value: "claro", url: BASE },
      { name: "miagente-acento", value: "f2473b", url: BASE },
    ]);
    const pv = await contextoVivo.newPage();
    pv.on("pageerror", (x) => errores.push("en vivo: " + String(x)));
    pv.on("console", (m) => m.type() === "error" && errores.push("en vivo: " + m.text()));
    const avisos = [];
    pv.on("request", (r) => r.url().endsWith("/api/voice/vivo/aviso") && avisos.push(JSON.parse(r.postData())));
    const antesDeAtender = (await pedidosAlModelo()).length;
    await pv.goto(`${BASE}/llamada/${enVivo.id}`);
    await pv.getByRole("button", { name: "Atender" }).click();
    let c0 = await hasta(async () => (await vivo()).find((c) => c.ajustes), "la pantalla se conecta al servicio de voz");
    await pv.getByText("Voz: en vivo").waitFor();
    const instrucciones = c0.ajustes.systemInstruction.parts[0].text;
    afirmar(instrucciones.includes("LLAMADA EN VIVO") && instrucciones.includes("LLAMADA PROGRAMADA") && instrucciones.includes("Repaso en vivo") && instrucciones.includes("Barrer el patio"),
      "al atender, la llamada en vivo recibe el guion de la llamada, el foco y el estado de las tareas");
    afirmar(c0.ajustes.tools[0].functionDeclarations.some((f) => f.name === "actualizar_tarea") && c0.ajustes.generationConfig.responseModalities[0] === "AUDIO",
      "el servicio de voz recibe las herramientas del Agente y responde con audio");
    const tokenVivo = (await pedidosVivo()).at(-1);
    afirmar(JSON.stringify(c0.fijado) === JSON.stringify(c0.ajustes) && tokenVivo.cuerpo.uses === 1 && tokenVivo.cabeceras["x-goog-api-key"] === "falsa",
      "la conexión usa un token de un solo uso con los ajustes fijados; la clave queda en el servidor");
    afirmar(!JSON.stringify(await pv.evaluate(() => performance.getEntriesByType("resource").map((r) => r.name))).includes("falsa"),
      "la clave de Gemini no aparece en ningún pedido del navegador");
    c0 = await hasta(async () => (await vivo())[0].textos.length && (await vivo())[0], "el Agente recibe la orden de abrir la llamada");
    afirmar(c0.textos[0] === "(Empieza la sesión. Abrí vos la conversación.)" && (await pedidosAlModelo()).length === antesDeAtender + 1,
      "abre el Agente, y la conversación no pasa por el modelo de texto");
    c0 = await hasta(async () => (await vivo())[0].audio > 5 && (await vivo())[0], "el micrófono viaja al servicio");
    const porTrozo = c0.bytesDeAudio / c0.audio;
    afirmar(c0.formatoDeAudio === "audio/pcm;rate=16000" && porTrozo > 400 && porTrozo < 4000, `el micrófono viaja en trozos cortos de PCM a 16 kHz (${Math.round(porTrozo)} bytes cada uno)`);
    await hasta(() => avisos.find((a) => a.evento === "conectada"), "la pantalla avisa al servidor que se conectó");
    afirmar(/micrófono por (worklet|procesador) a \d+ Hz/.test(avisos.find((a) => a.evento === "conectada").detalle), `queda registrado cómo se captura el micrófono (${avisos.find((a) => a.evento === "conectada").detalle})`);

    await servicio(voz(1200), dice("Hola. ¿Cómo venís "), dice("con lo del patio?"));
    await pv.getByText("Hola. ¿Cómo venís con lo del patio?").waitFor();
    await pv.getByText("Hablando").waitFor();
    await pv.getByText("Hablá cuando quieras: me callo al instante").waitFor();
    const mientrasHabla = (await vivo())[0].audio;
    await hasta(async () => (await vivo())[0].audio > mientrasHabla + 5, "mientras el Agente habla, el micrófono sigue viajando al servicio");
    ok("mientras el Agente habla, el micrófono sigue abierto y viajando (se lo puede interrumpir hablando)");
    await captura("16b-llamada-en-vivo", pv);
    await servicio(finTurno);
    await pv.getByText("Te escucho").waitFor();
    ok("cuando el Agente termina de hablar, la pantalla vuelve a «Te escucho» sola");

    // Hablarle encima: quedan cuatro segundos de voz en cola y el servicio avisa la interrupción.
    await servicio(voz(4000), dice("Te cuento todo lo que tenés pendiente esta semana"));
    await pv.getByText("Hablando").waitFor();
    const alInterrumpir = Date.now();
    await servicio({ serverContent: { interrupted: true } }, finTurno);
    await pv.getByText("Te escucho").waitFor();
    afirmar(Date.now() - alInterrumpir < 1500, `si le hablo encima, el Agente se calla en el acto aunque le quedara audio por decir (${Date.now() - alInterrumpir} ms)`);

    // Lo que digo, con una herramienta: se aplica en el servidor y el resultado vuelve al servicio.
    await servicio(dijiste("Lo del patio "), dijiste("ya lo barrí."), { toolCall: { functionCalls: [{ id: "fn-1", name: "actualizar_tarea", args: { tarea_id: corto(paraLlamada.id), estado: "hecha" } }] } });
    c0 = await hasta(async () => (await vivo())[0].respuestas.length && (await vivo())[0], "el resultado de la herramienta vuelve al servicio de voz");
    afirmar(c0.respuestas[0].id === "fn-1" && c0.respuestas[0].name === "actualizar_tarea" && !c0.respuestas[0].response.resultado.error, "el servicio recibe el resultado con el id de la llamada");
    afirmar((await estado()).tasks.find((t) => t.id === paraLlamada.id).status === "hecha", "lo que digo en la llamada en vivo actualiza el panel");
    await pv.getByText("Lo del patio ya lo barrí.").waitFor();
    await pv.getByText(/«Barrer el patio»: .*hecha/i).waitFor();
    ok("veo lo que dije y la tarjeta del cambio (con Deshacer) en la llamada");
    await servicio(voz(300), dice("Listo, la marqué como hecha."), finTurno);
    await pv.getByText("Listo, la marqué como hecha.").waitFor();
    await pv.getByText("Te escucho").waitFor();
    const guardados = await hasta(async () => {
      const m = (await estado()).messages.filter((x) => x.session_id === enVivo.id).sort((a, b) => a.created_at.localeCompare(b.created_at));
      return m.length >= 7 && m;
    }, "lo hablado queda guardado");
    afirmar(guardados.map((m) => m.role).join(",") === "sistema,agente,agente,usuario,agente,herramienta,agente"
      && guardados[1].content === "Hola. ¿Cómo venís con lo del patio?" && guardados[3].content === "Lo del patio ya lo barrí."
      && guardados[4].tool_calls[0].nombre === "actualizar_tarea" && guardados[4].provider === "gemini" && guardados[6].content === "Listo, la marqué como hecha.",
      "la transcripción queda guardada en orden: lo que dije, la herramienta, su resultado y la respuesta");

    // También se le puede escribir.
    await pv.getByLabel("Escribirle al Agente").fill("Anotá comprar pintura");
    await pv.getByLabel("Escribirle al Agente").press("Enter");
    await hasta(async () => (await vivo())[0].textos.includes("Anotá comprar pintura"), "lo que escribo llega al servicio de voz");
    await servicio(voz(200), dice("Anotado."), finTurno);
    await pv.getByText("Anotado.").waitFor();
    await pv.getByText("Te escucho").waitFor();
    ok("escribo en la llamada en vivo y el Agente responde hablando");

    // Silenciar deja de mandar el micrófono.
    await pv.getByRole("button", { name: "Silenciar" }).click();
    await pv.getByText("Micrófono silenciado").waitFor();
    await new Promise((r) => setTimeout(r, 300));
    const silenciado = (await vivo())[0];
    await new Promise((r) => setTimeout(r, 600));
    afirmar((await vivo())[0].audio === silenciado.audio && silenciado.finesDeAudio === 1, "con el micrófono silenciado no viaja audio");
    await pv.getByRole("button", { name: "Activar" }).click();
    await hasta(async () => (await vivo())[0].audio > silenciado.audio, "al activar el micrófono vuelve a viajar");

    // El servicio renueva la conexión cada tantos minutos: la llamada sigue sin volver a saludar.
    await servicio({ goAway: { timeLeft: "20s" } });
    const c1 = await hasta(async () => (await vivo())[1]?.ajustes && (await vivo())[1], "la pantalla abre una conexión nueva cuando el servicio avisa que corta");
    const otraVez = c1.ajustes.systemInstruction.parts[0].text;
    afirmar(otraVez.includes("Persona: Lo del patio ya lo barrí.") && otraVez.includes("Vos: Listo, la marqué como hecha.") && otraVez.includes("no vuelvas a saludar"),
      "la conexión nueva recibe lo último que se habló, para seguir sin saludar de nuevo");
    await hasta(async () => (await vivo())[1].audio > 3 && !(await vivo())[0].abierta, "el micrófono pasa a la conexión nueva");
    afirmar((await vivo())[1].textos.length === 0, "al renovar la conexión, el Agente no vuelve a abrir la llamada");
    await pv.getByText("Te escucho").waitFor();

    await guion([{ siSistema: "archiva una sesión", texto: JSON.stringify({ resumen: "Llamada en vivo: quedó barrido el patio.", compromisos: [], memorias: [], bitacora: [] }) }]);
    await pv.getByRole("button", { name: "Cortar" }).click();
    await pv.waitForURL(/\/sesiones\/[0-9a-f-]{36}$/);
    await pv.getByText("Llamada en vivo: quedó barrido el patio.").waitFor();
    await pv.getByText("Lo del patio ya lo barrí.").first().waitFor({ state: "attached" });
    const cierre = (await pedidosAlModelo()).at(-1);
    afirmar(JSON.stringify(cierre.cuerpo).includes("Lo del patio ya lo barrí") && (await estado()).sessions.find((x) => x.id === enVivo.id).status === "completada" && !(await vivo())[1].abierta,
      "al cortar se cierra la conexión y el resumen se arma con lo hablado en vivo");

    // La voz y el motor se eligen en Configuración.
    await pv.goto(BASE + "/configuracion");
    await pv.getByLabel("Voz del Agente (en vivo)").selectOption("Kore");
    await hasta(async () => (await estado()).profiles[0].agent_config.voz_vivo === "Kore", "la voz de la llamada en vivo se guarda en el perfil");
    await pv.getByLabel("Cómo son las llamadas en este dispositivo").selectOption("turnos");
    afirmar(await pv.evaluate(() => localStorage.getItem("miagente.voz.motor")) === "turnos", "puedo elegir llamadas por turnos, y queda en el dispositivo");
    await captura("16c-config-voz", pv);
    await contextoVivo.close();

    // Respaldo: si la llamada en vivo no arranca o se cae, sigue por turnos sin perder el hilo.
    const conRespaldo = await contexto.newPage();
    await conRespaldo.addInitScript(instalarVozDePrueba);
    await conRespaldo.addInitScript(() => { window.__vozDePrueba.vivo = true; });
    conRespaldo.on("pageerror", (x) => errores.push("respaldo: " + String(x)));
    const sinVivo = await (await sembrar("sessions", { kind: "llamada_programada", channel: "voz", status: "notificada", scheduled_at: new Date().toISOString(), notified_at: new Date().toISOString() })).json();
    await guion([{ proveedor: "vivo", estado: 503, mensaje: "The model is overloaded" }, { texto: "Hola, hoy vamos por turnos." }]);
    await conRespaldo.goto(`${BASE}/llamada/${sinVivo.id}`);
    await conRespaldo.getByRole("button", { name: "Atender" }).click();
    await conRespaldo.getByText("Hola, hoy vamos por turnos.").waitFor();
    await conRespaldo.getByText(/No pude abrir la llamada en vivo: sigo por turnos/).waitFor();
    afirmar((await conRespaldo.evaluate(() => window.__vozDePrueba.dicho.join(" "))).includes("hoy vamos por turnos"), "si el servicio de voz en vivo falla al atender, la llamada sigue por turnos y avisa");
    await editar("sessions", sinVivo.id, { status: "completada" });

    const seCae = await (await sembrar("sessions", { kind: "llamada_programada", channel: "voz", status: "notificada", scheduled_at: new Date().toISOString(), notified_at: new Date().toISOString() })).json();
    const conexionesAntes = (await vivo()).length;
    await conRespaldo.goto(`${BASE}/llamada/${seCae.id}`);
    await conRespaldo.getByRole("button", { name: "Atender" }).click();
    const c2 = await hasta(async () => (await vivo())[conexionesAntes]?.textos.length && (await vivo())[conexionesAntes], "la llamada arranca en vivo");
    afirmar(c2.fijado.generationConfig.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName === "Kore", "la llamada usa la voz elegida en Configuración");
    await servicio(voz(200), dice("Arranquemos por lo urgente."), finTurno);
    await conRespaldo.getByText("Arranquemos por lo urgente.").waitFor();
    // Esta página no tiene micrófono de verdad (usa la voz de prueba): en vivo queda para escribir.
    await conRespaldo.getByText("Escribí abajo").waitFor();
    // El servicio se cae y no vuelve: tres intentos de reconexión fallan.
    await guion([{ proveedor: "vivo", estado: 503 }, { proveedor: "vivo", estado: 503 }, { proveedor: "vivo", estado: 503 }, { texto: "Acá sigo, por turnos." }]);
    await fetch(`${MODELOS}/__vivo`, { method: "POST", body: JSON.stringify({ cerrar: 1011 }) });
    await conRespaldo.getByText(/Se cortó la llamada en vivo: sigo por turnos/).waitFor();
    await hasta(() => conRespaldo.evaluate(() => window.__vozDePrueba.escuchando), "tras caerse, el motor por turnos queda escuchando");
    await conRespaldo.getByText("Arranquemos por lo urgente.").waitFor();
    await conRespaldo.evaluate(() => window.__vozDePrueba.decir("¿Seguís ahí?"));
    await conRespaldo.getByText("Acá sigo, por turnos.").waitFor();
    afirmar(JSON.stringify((await pedidosAlModelo()).at(-1).cuerpo).includes("Arranquemos por lo urgente."),
      "si la llamada en vivo se cae en medio, sigue por turnos con lo ya conversado");
    await editar("sessions", seCae.id, { status: "completada" });

    // Con «por turnos» elegido, ni se intenta la llamada en vivo.
    const porTurnos = await (await sembrar("sessions", { kind: "llamada_programada", channel: "voz", status: "notificada", scheduled_at: new Date().toISOString(), notified_at: new Date().toISOString() })).json();
    await conRespaldo.evaluate(() => localStorage.setItem("miagente.voz.motor", "turnos"));
    const tokensAntes = (await pedidosVivo()).length;
    await guion([{ texto: "Hola, por turnos como pediste." }]);
    await conRespaldo.goto(`${BASE}/llamada/${porTurnos.id}`);
    await conRespaldo.getByRole("button", { name: "Atender" }).click();
    await conRespaldo.getByText("Hola, por turnos como pediste.").waitFor();
    afirmar((await pedidosVivo()).length === tokensAntes, "con «por turnos» elegido en el dispositivo no se usa la llamada en vivo");
    await conRespaldo.evaluate(() => localStorage.removeItem("miagente.voz.motor"));
    await editar("sessions", porTurnos.id, { status: "completada" });
    await conRespaldo.close();

    console.log("Llamadas programadas");
    await pagina.goto(BASE + "/configuracion");
    await pagina.getByRole("button", { name: "Agregar rutina" }).click();
    await pagina.getByLabel("Nombre de la rutina").waitFor();
    await pagina.getByRole("button", { name: "Sábado" }).click();
    await pagina.getByLabel("Foco de la llamada").fill("Revisión completa de todos los proyectos");
    await pagina.getByLabel("Foco de la llamada").blur();
    await pagina.getByRole("button", { name: "Agregar franja" }).click();
    await pagina.getByLabel("Margen para atender (min)").fill("15");
    await pagina.getByLabel("Margen para atender (min)").blur();
    await pagina.waitForTimeout(400);
    e = await estado();
    afirmar(e.call_routines.length === 1 && e.call_routines[0].weekdays.includes(6) && e.call_routines[0].focus === "Revisión completa de todos los proyectos",
      "crear y editar una rutina de llamada (días, foco)");
    afirmar(e.availability_windows.length === 1 && e.profiles[0].agent_config.margen_minutos === 15, "franja de disponibilidad y margen guardados");
    await pagina.getByText("Faltan las claves de notificaciones en el servidor").waitFor();
    ok("sin claves VAPID la pantalla avisa que falta configurar, sin romperse");
    await captura("17-config-llamadas");
    await pagina.getByRole("button", { name: /Borrar la rutina/ }).click();
    await pagina.getByRole("button", { name: "Borrar esta franja" }).click();
    await pagina.getByLabel("Margen para atender (min)").fill("10");
    await pagina.getByLabel("Margen para atender (min)").blur();
    await pagina.waitForTimeout(300);

    afirmar((await tick()).status === 401 && (await tick("otro-secreto")).status === 401, "el programador rechaza pedidos sin el secreto correcto");
    // Una rutina para hoy, a esta misma hora (en la zona del perfil).
    const ahoraMvd = new Intl.DateTimeFormat("en-GB", { timeZone: "America/Montevideo", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date());
    const diaMvd = new Date(fechaMvd(0) + "T12:00:00Z").getUTCDay();
    await sembrar("call_routines", { name: "Repaso de prueba", weekdays: [diaMvd], local_time: ahoraMvd + ":00", target_minutes: 10, focus: "Repaso breve del día" });
    const r1 = await (await tick("secreto-de-prueba")).json();
    const r2 = await (await tick("secreto-de-prueba")).json();
    afirmar(r1.ok && r1.creadas === 1 && r2.notificadas === 1 && r2.creadas === 0, `el programador crea la llamada de la rutina y la marca a su hora (${JSON.stringify(r2)})`);
    const programada = (await estado()).sessions.find((x) => x.status === "notificada");
    await pagina.goto(BASE + "/hoy");
    await pagina.getByText(/Tenés llamadas programadas, pero ningún dispositivo/).waitFor();
    ok("con rutinas y sin notificaciones activadas, Hoy avisa que las llamadas no van a llegar");
    await pagina.getByRole("alert").getByText("Tu Agente te está llamando").waitFor();
    const mosaico = pagina.getByRole("region", { name: "Próxima llamada" });
    await mosaico.getByRole("link", { name: "Atender" }).waitFor();
    const textoMosaico = await mosaico.innerText();
    afirmar(textoMosaico.includes(ahoraMvd) && textoMosaico.includes("Repaso breve del día") && /te está llamando/i.test(textoMosaico),
      "Hoy destaca la próxima llamada con su hora y su foco, y deja atenderla cuando llegó la hora");
    await captura("18-aviso-llamada");
    await pagina.getByRole("alert").getByRole("link", { name: "Atender" }).click();
    await pagina.waitForURL(new RegExp(`/llamada/${programada.id}$`));
    await pagina.getByRole("button", { name: "Atender" }).waitFor();
    ok("dentro de la app aparece el aviso de llamada en espera y lleva a la llamada");

    // La ignoro: pasan 11 minutos desde el aviso.
    await editar("sessions", programada.id, { notified_at: new Date(Date.now() - 11 * 60000).toISOString(), scheduled_at: new Date(Date.now() - 11 * 60000).toISOString() });
    const r3 = await (await tick("secreto-de-prueba")).json();
    e = await estado();
    const nueva = e.sessions.find((x) => x.rescheduled_from === programada.id);
    afirmar(r3.reprogramadas === 1 && e.sessions.find((x) => x.id === programada.id).status === "reprogramada" && nueva?.status === "programada" && new Date(nueva.scheduled_at) > new Date(),
      "si ignoro el aviso, la llamada queda reprogramada para más tarde");
    await pagina.goto(BASE + "/calendario");
    await pagina.getByText(/Llamada del Agente a las|llamada/).first().waitFor({ state: "attached" });
    await pagina.goto(BASE + "/sesiones");
    await pagina.getByText("Reprogramada").first().waitFor();
    ok("la llamada reprogramada se ve en Sesiones");
    await editar("sessions", nueva.id, { status: "completada" });

    console.log("Paleta, atajos y datos");
    await pagina.goto(BASE + "/hoy");
    await pagina.getByRole("heading", { name: "Hoy", exact: true }).waitFor();
    await pagina.keyboard.press("g");
    await pagina.keyboard.press("t");
    await pagina.waitForURL(/\/tablero$/);
    ok("atajo «g t» va al Tablero");
    await pagina.getByRole("heading", { name: "Tablero" }).waitFor();
    await pagina.keyboard.press("Control+k");
    await pagina.getByLabel("Buscar secciones, proyectos y tareas").fill("correr");
    await pagina.getByRole("listbox", { name: "Resultados" }).getByRole("option", { name: /Correr 10 km/ }).first().waitFor();
    await pagina.keyboard.press("Enter");
    await pagina.waitForURL(/\/proyectos\/[0-9a-f-]{36}$/);
    ok("la paleta (Ctrl K) busca y abre un proyecto");
    await pagina.getByLabel("Nombre del proyecto").waitFor();
    await pagina.locator("body").click({ position: { x: 5, y: 400 } });
    await pagina.keyboard.press("n");
    await pagina.getByLabel("Título de la tarea").fill("Comprar zapatillas mañana p1");
    await pagina.getByRole("listbox", { name: "Resultados" }).getByRole("option", { name: /Crear «Comprar zapatillas»/ }).waitFor();
    await pagina.keyboard.press("Enter");
    await pagina.getByText(/Tarea creada en/).waitFor();
    e = await estado();
    afirmar(e.tasks.find((t) => t.title === "Comprar zapatillas")?.due_date === fechaMvd(1), "atajo «n»: tarea nueva desde cualquier pantalla, con fecha y prioridad");
    await pagina.keyboard.press("?");
    await pagina.getByRole("dialog", { name: "Atajos de teclado" }).waitFor();
    await pagina.keyboard.press("Escape");

    await pagina.goto(BASE + "/configuracion");
    const descarga = pagina.waitForEvent("download");
    await pagina.getByRole("button", { name: "Exportar todo (JSON)" }).click();
    const exportado = JSON.parse(require("node:fs").readFileSync(await (await descarga).path(), "utf8"));
    afirmar(exportado.tasks.length === e.tasks.length && exportado.memories.length === e.memories.length && exportado.messages.length > 5 && exportado.sessions.length >= 4,
      "exportar baja todos mis datos en un archivo");

    console.log("Ingreso con contraseña");
    const nuevo = await navegador.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const pi = await nuevo.newPage();
    pi.on("pageerror", (x) => errores.push("ingreso: " + String(x)));
    await pi.goto(BASE + "/hoy");
    await pi.waitForURL(/\/ingresar/);
    await pi.getByLabel("Correo").fill("prueba@ejemplo.com");
    await pi.getByLabel("Contraseña").fill("todavia-no-tengo");
    await pi.getByRole("button", { name: "Entrar", exact: true }).click();
    await pi.getByText(/no coinciden. Si todavía no pusiste una contraseña, entrá con un código/).waitFor();
    afirmar(true, "sin contraseña puesta, el ingreso con contraseña explica que hay que entrar con un código");
    await pi.screenshot({ path: path.join(capturas, "26-ingreso-contrasena.png") });
    await pi.getByRole("button", { name: "Entrar con un código" }).click();
    await pi.getByText("el registro de cuentas nuevas está cerrado").waitFor();
    await pi.getByLabel("Correo").fill("alguien-nuevo@ejemplo.com");
    await pi.getByRole("button", { name: "Enviarme el acceso" }).click();
    await pi.getByText(/Ese correo no tiene una cuenta en MiAgente/).waitFor();
    afirmar(true, "con el registro cerrado, un correo sin cuenta recibe un mensaje claro y no se crea nada");
    await pi.getByLabel("Correo").fill("prueba@ejemplo.com");
    await pi.getByRole("button", { name: "Enviarme el acceso" }).click();
    await pi.getByLabel("Código del correo").fill("123456");
    await pi.getByRole("button", { name: "Entrar", exact: true }).click();
    await pi.waitForURL(/\/(hoy|bienvenida)/);
    afirmar(true, "la primera vez se entra con el código del correo");
    await pi.goto(BASE + "/configuracion");
    await pi.getByLabel("Nueva contraseña").fill("corta");
    await pi.getByText("Tiene que tener al menos 8 caracteres.").waitFor();
    await pi.getByLabel("Nueva contraseña").fill("una-contraseña-larga");
    await pi.getByLabel("Repetila").fill("otra-distinta");
    await pi.getByText("Las dos no coinciden.").waitFor();
    afirmar(await pi.getByRole("button", { name: "Guardar contraseña" }).isDisabled(), "valida el largo y que las dos coincidan antes de guardar");
    await pi.getByLabel("Repetila").fill("una-contraseña-larga");
    await pi.getByRole("button", { name: "Guardar contraseña" }).click();
    await pi.getByText("Listo. Desde ahora podés entrar con tu correo y esta contraseña.").waitFor();
    afirmar((await (await fetch(`${FALSO}/__contrasena`)).json()).tiene, "la contraseña se guarda en la cuenta desde Configuración");
    await pi.getByRole("button", { name: "Cerrar sesión" }).click();
    await pi.waitForURL(/\/ingresar/);
    await nuevo.clearCookies();
    await pi.getByLabel("Correo").fill("prueba@ejemplo.com");
    await pi.getByLabel("Contraseña").fill("una-contraseña-larga");
    await pi.getByRole("button", { name: "Entrar", exact: true }).click();
    await pi.waitForURL(/\/(hoy|bienvenida)$/);
    afirmar(true, "con correo y contraseña se entra directo, sin esperar ningún correo");
    await nuevo.close();

    console.log("Seguridad");
    const respuestaPagina = await pagina.context().request.get(BASE + "/hoy");
    const csp = respuestaPagina.headers()["content-security-policy"] ?? "";
    afirmar(/script-src 'self' 'nonce-[^']+' 'strict-dynamic'/.test(csp) && !/script-src[^;]*unsafe-inline/.test(csp),
      "las páginas llevan una política de contenido estricta con nonce");
    afirmar((respuestaPagina.headers()["permissions-policy"] ?? "").includes("microphone=(self)") && (respuestaPagina.headers()["permissions-policy"] ?? "").includes("camera=()"),
      "micrófono solo para el propio sitio; cámara y ubicación apagadas");
    const nonce = /'nonce-([^']+)'/.exec(csp)?.[1];
    const html = await respuestaPagina.text();
    const scripts = [...html.matchAll(/<script\b[^>]*>/g)].map((m) => m[0]);
    afirmar(scripts.length > 0 && scripts.every((t) => t.includes(`nonce="${nonce}"`)), "todos los scripts de la página llevan el nonce del pedido");
    const ajeno = await fetch(BASE + "/api/agent/turn", {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: "https://otro-sitio.com", Cookie: `${cookieDeSesion().name}=${cookieDeSesion().value}` },
      body: JSON.stringify({ texto: "hola" }),
    });
    afirmar(ajeno.status === 403, "un pedido que modifica algo desde otro sitio (Origin ajeno) se rechaza");
    await fetch(`${FALSO}/__forzar_limite`, { method: "POST", body: JSON.stringify({ clave: "turno", activo: true }) });
    await pagina.goto(BASE + "/chat");
    await pagina.getByLabel("Mensaje para el Agente").fill("¿Seguís ahí?");
    await pagina.getByLabel("Mensaje para el Agente").press("Enter");
    await pagina.getByText("Vas muy rápido: esperá un minuto y probá de nuevo.").waitFor();
    await fetch(`${FALSO}/__forzar_limite`, { method: "POST", body: JSON.stringify({ clave: "turno", activo: false }) });
    afirmar(true, "al pasarse del límite de frecuencia, el chat muestra un mensaje claro (429)");

    console.log("Recordatorios");
    await pagina.goto(BASE + "/configuracion");
    await pagina.getByRole("button", { name: "Agregar recordatorio" }).click();
    await pagina.getByLabel("Hora del recordatorio").fill("21:30");
    await pagina.getByRole("group", { name: "Días del recordatorio" }).getByRole("button", { name: "Sábado" }).click();
    await pagina.getByLabel("Texto de la notificación").fill("A documentar el día");
    await pagina.getByLabel("Texto de la notificación").blur();
    await pagina.waitForTimeout(500);
    const rec = (await estado()).reminders[0];
    afirmar(rec && rec.local_time.startsWith("21:30") && rec.weekdays.join() === "1,2,3,4,5,6" && rec.message === "A documentar el día" && rec.active,
      "en Configuración se arma un recordatorio con hora, días y texto");

    console.log("Terminar la sesión pidiéndoselo al Agente");
    await guion([
      { llamadas: [{ nombre: "terminar_sesion", argumentos: {} }] },
      { texto: "Listo, cerramos acá. ¡Nos vemos!" },
    ]);
    await pagina.goto(BASE + "/chat");
    await pagina.getByLabel("Mensaje para el Agente").fill("Terminá la sesión, por favor");
    await pagina.getByLabel("Mensaje para el Agente").press("Enter");
    await pagina.getByText("Listo, cerramos acá. ¡Nos vemos!").waitFor();
    await pagina.waitForURL(/\/sesiones\/[0-9a-f-]{36}$/, { timeout: 15000 });
    const cerradaId = pagina.url().split("/").pop();
    afirmar((await estado()).sessions.find((x) => x.id === cerradaId)?.status === "completada",
      "al pedirle «terminá la sesión», el Agente se despide y la sesión se cierra sola, sin tocar el botón");
    // Instalación como app y notificaciones: el service worker y el manifest siguen andando con la política nueva.
    const swActivo = await pagina.evaluate(() =>
      Promise.race([navigator.serviceWorker.ready.then((r) => Boolean(r.active)), new Promise((ok) => setTimeout(() => ok(false), 10000))]),
    );
    const manifiesto = await (await fetch(BASE + "/manifest.webmanifest")).json();
    afirmar(swActivo && manifiesto.display === "standalone" && manifiesto.icons?.length > 0,
      "el service worker se registra y el manifest está bien (se puede instalar como app)");
    // (Chromium sin pantalla niega siempre el permiso de notificaciones: la suscripción real se prueba en un teléfono.)
    const pushDisponible = await pagina.evaluate(async () => "PushManager" in window && Boolean((await navigator.serviceWorker.ready).pushManager));
    afirmar(pushDisponible, "la API de notificaciones push sigue disponible para el service worker");

    console.log("Celular (390 px)");
    const movil = await navegador.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
    await movil.addCookies([{ ...cookieDeSesion(), url: BASE }]);
    const pm = await movil.newPage();
    pm.on("pageerror", (x) => errores.push("móvil: " + String(x)));
    for (const [ruta, nombre] of [["/hoy", "07-movil-hoy"], ["/tablero", "08-movil-tablero"], ["/calendario", "09-movil-calendario"], ["/proyectos", "10-movil-proyectos"], ["/chat", "19-movil-chat"], ["/configuracion", "20-movil-configuracion"], ["/memoria", "21-movil-memoria"], ["/sesiones", "22-movil-sesiones"], ["/bienvenida", "23-movil-bienvenida"], ["/informes", "30-movil-informes"], ["/informes/" + informeId, "31-movil-informe"]]) {
      await pm.goto(BASE + ruta);
      await pm.waitForLoadState("networkidle");
      const desborde = await pm.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      afirmar(desborde <= 0, `${ruta} no se desborda de costado en el celular`);
      await pm.screenshot({ path: path.join(capturas, nombre + ".png") });
    }
    await pm.goto(BASE + "/proyectos/" + proyectoId);
    await pm.getByRole("button", { name: "Comprar grifería" }).click();
    await pm.getByLabel("Título").waitFor();
    await pm.screenshot({ path: path.join(capturas, "11-movil-detalle.png") });
    ok("el detalle de tarea abre en el celular");
    await pm.goto(BASE + "/informes/" + informeId);
    await pm.getByRole("button", { name: "Borrar" }).click();
    await pm.getByRole("button", { name: "Sí, borrar" }).click();
    await pm.waitForURL(/\/informes$/);
    await pm.getByText("Todavía no hay informes").waitFor();
    afirmar((await estado()).informes.length === 0, "un informe se borra desde su pantalla");

    console.log("Widget del teléfono");
    await pagina.goto(BASE + "/configuracion");
    const pedirWidget = (clave) =>
      fetch(BASE + "/api/widget", { headers: clave ? { Authorization: `Bearer ${clave}` } : {} });
    afirmar((await pedirWidget(null)).status === 401, "el resumen del widget no se entrega sin clave");
    await pagina.getByRole("button", { name: "Crear el widget" }).click();
    const codigoWidget = await pagina.getByLabel("Código del widget para Scriptable").inputValue();
    const claveWidget = /const CLAVE = "(mag_[A-Za-z0-9_-]{43})";/.exec(codigoWidget)?.[1];
    afirmar(claveWidget && codigoWidget.includes(`const DIRECCION = "${BASE}";`), "Configuración arma el código para Scriptable con la clave y la dirección de la app");
    afirmar(!JSON.stringify((await estado()).claves_widget).includes(claveWidget) && (await estado()).claves_widget[0]?.hash?.length === 64,
      "en la base queda solo el hash de la clave");
    const respuestaWidget = await pedirWidget(claveWidget);
    const resumenWidget = await respuestaWidget.json();
    afirmar(respuestaWidget.status === 200 && typeof resumenWidget.dia === "string" && Array.isArray(resumenWidget.tareas) && Array.isArray(resumenWidget.vencidas) && !("proxima" in resumenWidget),
      `con la clave, el widget recibe las tareas de hoy y las vencidas, sin la próxima llamada (${JSON.stringify(resumenWidget).slice(0, 160)})`);
    await captura("45-widget");
    await pagina.getByRole("button", { name: "Anular la clave" }).click();
    await pagina.getByRole("button", { name: "Crear el widget" }).waitFor();
    afirmar((await pedirWidget(claveWidget)).status === 401, "una clave anulada deja de andar");

    console.log("Aspecto: tema oscuro o claro y color principal");
    await pagina.goto(BASE + "/hoy");
    await pagina.getByRole("heading", { name: "Hoy", exact: true, level: 1 }).waitFor();
    const aspecto = () => pagina.evaluate(() => {
      const raiz = getComputedStyle(document.documentElement);
      const activa = document.querySelector('nav a[aria-current="page"]');
      return {
        tema: document.documentElement.dataset.tema,
        acento: raiz.getPropertyValue("--color-acento").trim(),
        acentoTexto: raiz.getPropertyValue("--color-acento-texto").trim(),
        fondo: getComputedStyle(document.body).backgroundColor,
        seccionActiva: activa ? getComputedStyle(activa).backgroundColor : null,
        titulo: getComputedStyle(document.querySelector("h1")).fontFamily,
      };
    });
    // Los colores cambian con una transición corta: se espera a que queden en su valor final.
    const cuandoSeVea = (condicion, texto) => hasta(async () => { const v = await aspecto(); return condicion(v) && v; }, texto, 5000);
    let vista = await aspecto();
    afirmar(vista.tema === "oscuro" && vista.fondo === "rgb(0, 0, 0)", "la app arranca en tema oscuro");
    afirmar(vista.acento === "#f0f0f0" && vista.seccionActiva === "rgb(240, 240, 240)", `de entrada no hay color principal: lo destacado va en blanco, no en ámbar (${vista.acento})`);
    afirmar(/Instrument/i.test(vista.titulo), `los títulos van en la tipografía con serif (${vista.titulo})`);
    await pagina.getByRole("button", { name: "Cambiar entre tema oscuro y claro" }).click();
    await cuandoSeVea((v) => v.tema === "claro" && v.fondo === "rgb(237, 237, 237)" && v.seccionActiva === "rgb(16, 16, 16)", "el botón del encabezado pasa al tema claro");
    ok("el botón del encabezado pasa al tema claro sin recargar");
    await captura("40-hoy-claro");
    const htmlDelServidor = async () => (await (await pagina.request.get(BASE + "/hoy")).text()).match(/<html[^>]*>/)[0];
    afirmar(/data-tema="claro"/.test(await htmlDelServidor()), "el tema elegido queda guardado: el servidor ya arma la página en claro (sin parpadeo al abrir)");
    await pagina.goto(BASE + "/configuracion");
    // La opción marcada sale del documento al montarse la tarjeta: se espera a que quede marcada.
    await pagina.getByRole("radio", { name: "Claro", checked: true }).waitFor({ timeout: 5000 });
    await pagina.getByRole("radio", { name: "Sin color", checked: true }).waitFor({ timeout: 5000 });
    ok("Configuración → Aspecto muestra el tema y el color elegidos");
    await pagina.getByRole("radio", { name: "Azul" }).click();
    await cuandoSeVea((v) => v.acento === "#3d6bff" && v.seccionActiva === "rgb(61, 107, 255)", "el color elegido se aplica");
    ok("elijo el color principal y se aplica en toda la app sin recargar");
    await captura("41-config-aspecto");
    afirmar(/--acento-c:\s*#3d6bff/.test(await htmlDelServidor()), "el color elegido también queda guardado en el dispositivo");
    // Un color que no se leería sobre fondo claro: los rellenos lo usan tal cual y los textos, oscurecido.
    await pagina.getByLabel("Otro color").fill("#ffff00");
    vista = await cuandoSeVea((v) => v.acento === "#ffff00", "el color elegido a mano se aplica");
    afirmar(vista.acentoTexto !== "#ffff00", `puedo elegir cualquier otro color; si no se lee, los textos lo usan más oscuro (${vista.acentoTexto})`);
    await pagina.getByRole("radio", { name: "Automático" }).click();
    await cuandoSeVea((v) => v.tema === "sistema", "el tema automático se aplica");
    ok("el tema también puede seguir al del dispositivo");
    await pagina.getByRole("radio", { name: "Sin color" }).click();
    await pagina.getByRole("radio", { name: "Oscuro" }).click();
    await cuandoSeVea((v) => v.tema === "oscuro" && v.acento === "#f0f0f0", "vuelve al tema oscuro sin color");
    afirmar(!/--acento-/.test(await htmlDelServidor()), "y puedo volver al tema oscuro sin color");

    // En el celular: la barra de abajo es una píldora con íconos; la sección abierta va rellena.
    const contextoMovil = await navegador.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
    await contextoMovil.addCookies([{ ...cookieDeSesion(), url: BASE }, { name: "miagente-acento", value: "2fbf71", url: BASE }]);
    const enMovil = await contextoMovil.newPage();
    enMovil.on("pageerror", (x) => errores.push("móvil: " + String(x)));
    await enMovil.goto(BASE + "/hoy");
    await enMovil.getByRole("heading", { name: "Hoy", exact: true, level: 1 }).waitFor();
    await enMovil.getByRole("list", { name: "Esta semana" }).waitFor();
    const barra = await enMovil.evaluate(() => {
      // La barra lateral existe pero está oculta en el celular: se mira la que se ve.
      const activa = [...document.querySelectorAll('nav[aria-label="Secciones"] a[aria-current="page"]')].find((x) => x.offsetParent !== null);
      const desborda = document.documentElement.scrollWidth > document.documentElement.clientWidth;
      return { fondo: activa ? getComputedStyle(activa).backgroundColor : null, nombre: activa?.textContent, desborda };
    });
    afirmar(barra.fondo === "rgb(47, 191, 113)" && barra.nombre === "Hoy" && !barra.desborda, `en el celular la barra de abajo marca la sección abierta con el color elegido, y nada se sale de la pantalla (${JSON.stringify(barra)})`);
    await captura("42-hoy-movil-color", enMovil);
    await enMovil.getByRole("link", { name: "Ajustes" }).click();
    await enMovil.waitForURL(/\/configuracion$/);
    await enMovil.getByRole("radio", { name: "Claro" }).click();
    await enMovil.goto(BASE + "/hoy");
    await enMovil.getByRole("list", { name: "Esta semana" }).waitFor();
    await captura("43-hoy-movil-claro", enMovil);
    await enMovil.goto(BASE + "/tablero");
    await enMovil.getByRole("heading", { name: "Tablero", level: 1 }).waitFor();
    await captura("44-tablero-movil-claro", enMovil);
    await contextoMovil.close();

    console.log("Borrar todos mis datos");
    await pagina.goto(BASE + "/configuracion");
    await pagina.getByRole("button", { name: "Borrar todos mis datos" }).click();
    afirmar(await pagina.getByRole("button", { name: "Borrar todo", exact: true }).isDisabled(), "borrar todo pide escribir una palabra para confirmar");
    await pagina.getByLabel("Escribí BORRAR para confirmar").fill("BORRAR");
    await pagina.getByRole("button", { name: "Borrar todo", exact: true }).click();
    await pagina.waitForURL(/\/ingresar/);
    e = await estado();
    afirmar(["tasks", "projects", "sessions", "messages", "memories", "change_log", "profiles"].every((t) => e[t].length === 0), "borrar todo no deja nada mío en la base");

    const reales = errores.filter((x) => !/favicon|sw\.js|Failed to load resource/.test(x));
    afirmar(reales.length === 0, "sin errores de JavaScript en la consola" + (reales.length ? ": " + reales.join(" | ") : ""));
    console.log(`\n${hechos.length} comprobaciones pasaron. Capturas en ${capturas}`);
  } catch (error) {
    // Para diagnosticar: cómo se veía cada pestaña abierta en el momento de la falla.
    let n = 0;
    for (const c of navegador.contexts()) {
      for (const p of c.pages()) await p.screenshot({ path: path.join(capturas, `falla-${++n}.png`), fullPage: true }).catch(() => null);
    }
    throw error;
  } finally {
    await navegador.close();
    next.kill();
    falso.close();
    modelos.close();
  }
}

main().catch((error) => {
  console.error("\n" + (error.stack ?? error));
  process.exit(1);
});
