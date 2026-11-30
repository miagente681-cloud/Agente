/**
 * El código que la persona pega en Scriptable (iPhone) para tener el widget
 * de MiAgente en la pantalla de inicio. Se arma en el navegador con la
 * dirección de la app, la clave recién creada y el color principal elegido.
 *
 * Diseño «Agenda» (W4 de las maquetas, elegido el 30/11/2026): las tareas de
 * hoy ordenadas por hora, lo que no tiene hora aparte y lo vencido marcado
 * arriba en rojo.
 *
 * Lo que usa de Scriptable (ListWidget, WidgetStack, Request, Color.dynamic,
 * Font, Size, config, Script) está imitado en tests/widget.test.ts, que corre
 * este código en todos los tamaños de widget.
 */

export type ColoresWidget = { oscuro: string; claro: string };

export function guionScriptable({
  direccion,
  clave,
  acento,
}: {
  direccion: string;
  clave: string;
  /** Color principal para las horas (ya llevado a un tono legible en cada tema), o null para usar el del texto. */
  acento: ColoresWidget | null;
}): string {
  return `// MiAgente · widget para Scriptable
// Las tareas de hoy, ordenadas por hora, y lo que se te venció.
// La clave es personal: no la compartas. Se anula en MiAgente → Configuración → Widget del teléfono.

const DIRECCION = ${JSON.stringify(direccion)};
const CLAVE = ${JSON.stringify(clave)};
const ACENTO = ${JSON.stringify(acento)};

// Los mismos colores de la app, en el tema claro y en el oscuro.
const color = (claro, oscuro) => Color.dynamic(new Color(claro), new Color(oscuro));
const FONDO = color("#ffffff", "#000000");
const TEXTO = color("#101010", "#f0f0f0");
const TENUE = color("#555555", "#a6a6a6");
const ROJO = color("#c4241a", "#ff6b5e");
const ROJO_SUAVE = Color.dynamic(new Color("#c4241a", 0.1), new Color("#ff6b5e", 0.16));
const HORA = ACENTO ? color(ACENTO.claro, ACENTO.oscuro) : TEXTO;
const serif = (tamano) => new Font("Georgia", tamano);
const letra = (tamano) => Font.systemFont(tamano);
const fuerte = (tamano) => Font.semiboldSystemFont(tamano);

async function pedirResumen() {
  const pedido = new Request(DIRECCION + "/api/widget");
  pedido.headers = { Authorization: "Bearer " + CLAVE };
  pedido.timeoutInterval = 20;
  try {
    const datos = await pedido.loadJSON();
    if (pedido.response && pedido.response.statusCode === 200) return { datos };
    return { error: (datos && datos.mensaje) || "MiAgente no respondió bien." };
  } catch (e) {
    return { error: "No hay conexión con MiAgente." };
  }
}

function escribir(donde, texto, fuente, tinta, renglones) {
  const t = donde.addText(texto);
  t.font = fuente;
  t.textColor = tinta;
  if (renglones) t.lineLimit = renglones;
  return t;
}

function fila(donde, separacion) {
  const f = donde.addStack();
  f.layoutHorizontally();
  f.centerAlignContent();
  f.spacing = separacion;
  return f;
}

// Columna de ancho fijo (la hora o la fecha), para que los títulos queden alineados.
function columna(donde, texto, fuente, tinta, ancho) {
  const c = donde.addStack();
  c.size = new Size(ancho, 0);
  escribir(c, texto, fuente, tinta, 1);
  c.addSpacer();
}

const vencidasTexto = (n) => (n === 1 ? "1 vencida" : n + " vencidas");
const nada = (d) => (d.hechasHoy ? "Hiciste todo lo de hoy." : "Nada para hoy.");

// «+3 hoy · 1 vencida»
function pie(donde, restantes, vencidas) {
  if (restantes <= 0 && !vencidas) return;
  const f = fila(donde, 0);
  if (restantes > 0) escribir(f, "+" + restantes + " hoy", fuerte(11), TENUE, 1);
  if (restantes > 0 && vencidas) escribir(f, " · ", fuerte(11), TENUE, 1);
  if (vencidas) escribir(f, vencidasTexto(vencidas), fuerte(11), ROJO, 1);
  f.addSpacer();
}

function filaVencida(donde, v, ancho, etiqueta) {
  const f = fila(donde, 10);
  columna(f, etiqueta.toUpperCase(), Font.boldSystemFont(10), ROJO, ancho);
  escribir(f, v.titulo, fuerte(13), ROJO, 1);
  f.addSpacer();
}

function mediano(w, d) {
  const cabeza = fila(w, 8);
  escribir(cabeza, d.dia, serif(20), TEXTO, 1);
  cabeza.addSpacer();
  if (d.totalVencidas) escribir(cabeza, vencidasTexto(d.totalVencidas), fuerte(11), ROJO, 1);
  else if (d.paraHoy) escribir(cabeza, d.paraHoy + " para hoy", fuerte(11), TENUE, 1);
  w.addSpacer(8);
  let lugar = 4;
  if (d.vencidas[0]) {
    filaVencida(w, d.vencidas[0], 44, d.vencidas[0].fecha);
    lugar -= 1;
  }
  for (const t of d.tareas.slice(0, lugar)) {
    w.addSpacer(6);
    const f = fila(w, 10);
    columna(f, t.hora || "·", serif(15), t.hora ? HORA : TENUE, 44);
    escribir(f, t.titulo, letra(13), TEXTO, 1);
    f.addSpacer();
  }
  if (!d.tareas.length && !d.vencidas.length) escribir(w, nada(d), letra(13), TENUE, 1);
  w.addSpacer();
}

function chico(w, d) {
  // Cuántas de hoy y cuántas vencidas ya se ven arriba, para no repetirlas en el pie.
  let mostradas = 0;
  let vencidaArriba = 0;
  if (d.siguiente) {
    escribir(w, "LO PRÓXIMO", fuerte(10), TENUE, 1);
    w.addSpacer(4);
    escribir(w, d.siguiente.hora, serif(36), HORA, 1).minimumScaleFactor = 0.7;
    w.addSpacer(4);
    escribir(w, d.siguiente.titulo, letra(13), TEXTO, 2);
    mostradas = 1;
  } else if (d.paraHoy) {
    escribir(w, "PARA HOY", fuerte(10), TENUE, 1);
    w.addSpacer(4);
    escribir(w, String(d.paraHoy), serif(36), TEXTO, 1);
    w.addSpacer(4);
    escribir(w, d.tareas[0].titulo, letra(13), TEXTO, 2);
    mostradas = d.paraHoy;
  } else if (d.vencidas[0]) {
    escribir(w, "SE TE VENCIÓ", fuerte(10), ROJO, 1);
    w.addSpacer(4);
    escribir(w, d.vencidas[0].fecha, serif(30), ROJO, 1);
    w.addSpacer(4);
    escribir(w, d.vencidas[0].titulo, letra(13), TEXTO, 2);
    vencidaArriba = 1;
  } else {
    escribir(w, d.dia, serif(22), TEXTO, 1);
    w.addSpacer(6);
    escribir(w, nada(d), letra(13), TENUE, 2);
  }
  w.addSpacer();
  pie(w, d.paraHoy - mostradas, d.totalVencidas - vencidaArriba);
}

function grande(w, d) {
  const cabeza = fila(w, 8);
  cabeza.bottomAlignContent();
  escribir(cabeza, d.dia, serif(30), TEXTO, 1);
  escribir(cabeza, d.mes, letra(12), TENUE, 1);
  cabeza.addSpacer();
  let lugar = 6;
  if (d.vencidas.length) {
    w.addSpacer(10);
    const banda = w.addStack();
    banda.layoutVertically();
    banda.backgroundColor = ROJO_SUAVE;
    banda.cornerRadius = 12;
    banda.setPadding(8, 10, 8, 10);
    banda.spacing = 4;
    const enBanda = d.vencidas.slice(0, 2);
    for (const v of enBanda) filaVencida(banda, v, 92, "Venció " + v.fecha);
    if (d.totalVencidas > enBanda.length) {
      escribir(banda, "y " + (d.totalVencidas - enBanda.length) + " más vencidas", letra(11), ROJO, 1);
    }
    lugar -= enBanda.length;
  }
  const conHora = d.tareas.filter((t) => t.hora).slice(0, lugar);
  const todasSinHora = d.tareas.filter((t) => !t.hora);
  const sinHora = todasSinHora.slice(0, Math.max(0, lugar - conHora.length));
  if (conHora.length) w.addSpacer(10);
  for (const t of conHora) {
    const f = fila(w, 12);
    columna(f, t.hora, serif(20), HORA, 52);
    const barra = f.addStack();
    barra.size = new Size(2, 32);
    barra.backgroundColor = TEXTO;
    const textos = f.addStack();
    textos.layoutVertically();
    escribir(textos, t.titulo, fuerte(13), TEXTO, 1);
    if (t.proyecto) escribir(textos, t.proyecto, letra(11), TENUE, 1);
    f.addSpacer();
    w.addSpacer(4);
  }
  if (sinHora.length) {
    w.addSpacer(8);
    escribir(w, (conHora.length ? "SIN HORA · " : "HOY · ") + todasSinHora.length, fuerte(10), TENUE, 1);
    for (const t of sinHora) {
      w.addSpacer(6);
      const f = fila(w, 12);
      columna(f, "·", serif(16), TENUE, 52);
      const textos = f.addStack();
      textos.layoutVertically();
      escribir(textos, t.titulo, letra(13), TEXTO, 1);
      if (t.proyecto) escribir(textos, t.proyecto, letra(11), TENUE, 1);
      f.addSpacer();
    }
  }
  const ocultas = d.paraHoy - conHora.length - sinHora.length;
  if (ocultas > 0) {
    w.addSpacer(6);
    escribir(w, "y " + ocultas + " más para hoy", letra(11), TENUE, 1);
  }
  if (!d.paraHoy) {
    w.addSpacer(12);
    escribir(w, nada(d), letra(13), TENUE, 1);
  }
  w.addSpacer();
}

// Pantalla bloqueada: el sistema elige los colores.
function bloqueada(w, d, tamano) {
  const s = d.siguiente;
  const restantes = d.paraHoy - (s ? 1 : 0);
  const resto = [restantes > 0 ? "+" + restantes + " hoy" : null, d.totalVencidas ? vencidasTexto(d.totalVencidas) : null]
    .filter(Boolean)
    .join(" · ");
  if (tamano === "accessoryInline") {
    w.addText(s ? s.hora + " " + s.titulo : d.paraHoy + " hoy" + (d.totalVencidas ? " · " + vencidasTexto(d.totalVencidas) : ""));
    return;
  }
  if (tamano === "accessoryCircular") {
    escribir(w, String(d.paraHoy), serif(24), TEXTO, 1);
    escribir(w, "hoy", letra(10), TEXTO, 1);
    return;
  }
  if (s) {
    escribir(w, s.hora, serif(22), TEXTO, 1);
    escribir(w, s.titulo, fuerte(12), TEXTO, 1);
    if (resto) escribir(w, resto, letra(12), TEXTO, 1);
  } else {
    escribir(w, d.paraHoy + " para hoy", fuerte(13), TEXTO, 1);
    if (d.tareas[0]) escribir(w, d.tareas[0].titulo, letra(12), TEXTO, 1);
    if (d.totalVencidas) escribir(w, vencidasTexto(d.totalVencidas), letra(12), TEXTO, 1);
  }
}

const tamano = config.widgetFamily || "medium";
const { datos, error } = await pedirResumen();
const w = new ListWidget();
w.url = DIRECCION + "/hoy";
// iOS decide cuándo actualiza; esto le pide no antes de 15 minutos.
w.refreshAfterDate = new Date(Date.now() + 15 * 60 * 1000);

if (tamano.startsWith("accessory")) {
  if (error) w.addText("MiAgente: " + error);
  else bloqueada(w, datos, tamano);
} else {
  w.backgroundColor = FONDO;
  w.setPadding(14, 16, 14, 16);
  if (error) {
    escribir(w, "MiAgente", serif(20), TEXTO, 1);
    w.addSpacer(6);
    escribir(w, error, letra(12), TENUE, 4);
    w.addSpacer();
  } else if (tamano === "small") chico(w, datos);
  else if (tamano === "large" || tamano === "extraLarge") grande(w, datos);
  else mediano(w, datos);
}

if (config.runsInWidget) Script.setWidget(w);
else if (tamano === "small") await w.presentSmall();
else if (tamano === "large") await w.presentLarge();
else await w.presentMedium();
Script.complete();
`;
}
