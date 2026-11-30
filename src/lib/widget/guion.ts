/**
 * El código que la persona pega en Scriptable (iPhone) para tener el widget
 * de MiAgente en la pantalla de inicio. Se arma en el navegador con la
 * dirección de la app, la clave recién creada y el color principal elegido.
 *
 * Lo que usa de Scriptable (ListWidget, Request, Color.dynamic, Font, config,
 * Script) está imitado en tests/widget.test.ts, que corre este código en todos
 * los tamaños de widget.
 */

export type ColoresWidget = { oscuro: string; claro: string };

export function guionScriptable({
  direccion,
  clave,
  acento,
}: {
  direccion: string;
  clave: string;
  /** Color principal para la hora (ya llevado a un tono legible en cada tema), o null para usar el del texto. */
  acento: ColoresWidget | null;
}): string {
  return `// MiAgente · widget para Scriptable
// Muestra la próxima llamada del Agente y las tareas de hoy.
// La clave es personal: no la compartas. Se anula en MiAgente → Configuración → Widget del teléfono.

const DIRECCION = ${JSON.stringify(direccion)};
const CLAVE = ${JSON.stringify(clave)};
const ACENTO = ${JSON.stringify(acento)};

// Los mismos colores de la app, en el tema claro y en el oscuro.
const color = (claro, oscuro) => Color.dynamic(new Color(claro), new Color(oscuro));
const FONDO = color("#ededed", "#000000");
const TEXTO = color("#101010", "#f0f0f0");
const TENUE = color("#555555", "#a6a6a6");
const PELIGRO = color("#c4241a", "#ff6b5e");
const DESTACADO = ACENTO ? color(ACENTO.claro, ACENTO.oscuro) : TEXTO;
const serif = (tamano) => new Font("Georgia", tamano);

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

function resumenDeTareas(datos) {
  const partes = [datos.paraHoy === 1 ? "1 tarea hoy" : datos.paraHoy + " tareas hoy"];
  if (datos.vencidas) partes.push(datos.vencidas === 1 ? "1 vencida" : datos.vencidas + " vencidas");
  return partes.join(" · ");
}

function bloqueLlamada(donde, datos, tamanoHora) {
  const p = datos.proxima;
  escribir(donde, p && p.sonando ? "TE ESTÁ LLAMANDO" : "PRÓXIMA LLAMADA", Font.semiboldSystemFont(10), TENUE, 1);
  if (!p) {
    escribir(donde, "Sin llamadas", serif(tamanoHora * 0.6), TEXTO, 1);
    return;
  }
  const hora = escribir(donde, p.hora, serif(tamanoHora), DESTACADO, 1);
  hora.minimumScaleFactor = 0.6;
  escribir(donde, p.cuando === "hoy" ? (p.foco || "hoy") : p.cuando + (p.foco ? " · " + p.foco : ""), Font.mediumSystemFont(11), TENUE, 2);
}

function listaDeTareas(donde, datos, cuantas) {
  escribir(donde, resumenDeTareas(datos).toUpperCase(), Font.semiboldSystemFont(10), datos.vencidas ? PELIGRO : TENUE, 1);
  donde.addSpacer(4);
  if (!datos.tareas.length) {
    escribir(donde, datos.hechasHoy ? "Hiciste todo lo de hoy." : "Nada para hoy.", Font.systemFont(13), TENUE, 2);
    return;
  }
  for (const t of datos.tareas.slice(0, cuantas)) {
    const fila = donde.addStack();
    fila.layoutHorizontally();
    fila.spacing = 6;
    if (t.hora) escribir(fila, t.hora, serif(14), DESTACADO, 1);
    escribir(fila, t.titulo, Font.systemFont(13), TEXTO, 1);
    donde.addSpacer(3);
  }
  const resto = datos.paraHoy - Math.min(cuantas, datos.tareas.length);
  if (resto > 0) escribir(donde, "y " + resto + " más", Font.systemFont(11), TENUE, 1);
}

const tamano = config.widgetFamily || "medium";
const { datos, error } = await pedirResumen();
const w = new ListWidget();
w.url = DIRECCION + "/hoy";
// iOS decide cuándo actualiza; esto le pide no antes de 15 minutos.
w.refreshAfterDate = new Date(Date.now() + 15 * 60 * 1000);

if (tamano.startsWith("accessory")) {
  // Pantalla bloqueada: el sistema elige los colores.
  if (error) w.addText("MiAgente: " + error);
  else {
    const p = datos.proxima;
    const llamada = p ? "Llamada " + (p.cuando === "hoy" ? p.hora : p.cuando + " " + p.hora) : "Sin llamadas";
    if (tamano === "accessoryInline") w.addText(llamada + " · " + datos.paraHoy + " hoy");
    else {
      const a = w.addText(llamada);
      a.font = Font.semiboldSystemFont(13);
      const b = w.addText(resumenDeTareas(datos));
      b.font = Font.systemFont(12);
      if (datos.tareas[0]) {
        const c = w.addText(datos.tareas[0].titulo);
        c.font = Font.systemFont(12);
        c.lineLimit = 1;
      }
    }
  }
} else {
  w.backgroundColor = FONDO;
  w.setPadding(14, 14, 14, 14);
  if (error) {
    escribir(w, "MiAgente", serif(20), TEXTO, 1);
    w.addSpacer(6);
    escribir(w, error, Font.systemFont(12), TENUE, 4);
  } else if (tamano === "small") {
    bloqueLlamada(w, datos, 40);
    w.addSpacer();
    escribir(w, resumenDeTareas(datos), Font.semiboldSystemFont(12), datos.vencidas ? PELIGRO : TEXTO, 2);
  } else {
    const grande = tamano === "large" || tamano === "extraLarge";
    if (grande) {
      escribir(w, datos.hoy.charAt(0).toUpperCase() + datos.hoy.slice(1), serif(22), TEXTO, 1);
      w.addSpacer(8);
      bloqueLlamada(w, datos, 52);
      w.addSpacer(12);
      listaDeTareas(w, datos, 7);
      w.addSpacer();
    } else {
      const fila = w.addStack();
      fila.layoutHorizontally();
      fila.spacing = 14;
      const izquierda = fila.addStack();
      izquierda.layoutVertically();
      izquierda.size = new Size(110, 0);
      bloqueLlamada(izquierda, datos, 42);
      const derecha = fila.addStack();
      derecha.layoutVertically();
      listaDeTareas(derecha, datos, 4);
      w.addSpacer();
    }
  }
}

if (config.runsInWidget) Script.setWidget(w);
else if (tamano === "small") await w.presentSmall();
else if (tamano === "large") await w.presentLarge();
else await w.presentMedium();
Script.complete();
`;
}
