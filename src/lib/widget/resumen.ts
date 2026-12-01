import { etiquetaFecha, fechaEnZona, fechaLarga, horaCorta } from "@/lib/datos/fechas";
import { eventoTerminado } from "@/lib/datos/dia";
import { porHoraDelDia, porPrioridad } from "@/lib/datos/orden-tareas";
import type { Tarea } from "@/lib/datos/tipos";
import { partesEnZona } from "@/lib/programacion/horarios";

/**
 * Lo que muestra el widget del teléfono (diseño «Agenda», elegido el 30/11/2026):
 * las tareas de hoy, primero las que tienen hora y por hora, y lo que se
 * venció. Las tareas de hoy y las vencidas son las mismas de la pantalla Hoy.
 * Lógica pura: recibe los datos y la hora, no lee la base ni el reloj.
 */

export type TareaParaResumen = Pick<
  Tarea,
  | "title" | "status" | "priority" | "due_date" | "plan_fecha" | "plan_hora" | "plan_hasta" | "es_evento" | "sort_order"
  | "completed_at"
> & { proyecto: string | null };

export type ResumenWidget = {
  /** «Lunes 30» */
  dia: string;
  /** «de noviembre» */
  mes: string;
  /** Las vencidas, de la más vieja a la más nueva, hasta `MAXIMO_VENCIDAS`. */
  vencidas: { titulo: string; proyecto: string | null; fecha: string }[];
  totalVencidas: number;
  /** Las de hoy: primero las que tienen hora (por hora), después el resto en el orden de Hoy. Hasta `MAXIMO_TAREAS`. */
  tareas: { titulo: string; proyecto: string | null; hora: string | null }[];
  /** Cuántas hay para hoy en total (la lista puede venir cortada). */
  paraHoy: number;
  /** La primera de hoy con hora que todavía no pasó. */
  siguiente: { titulo: string; hora: string } | null;
  hechasHoy: number;
};

export const MAXIMO_TAREAS = 8;
export const MAXIMO_VENCIDAS = 3;

export function armarResumen({
  tareas,
  zona,
  ahora,
}: {
  tareas: TareaParaResumen[];
  zona: string;
  ahora: Date;
}): ResumenWidget {
  const local = partesEnZona(ahora, zona);
  const hoy = local.fecha;

  // Como en Hoy: un evento que ya terminó no queda pendiente.
  const abiertas = tareas.filter((t) => t.status !== "hecha" && !eventoTerminado(t, hoy)).sort(porPrioridad);
  const vencidas = abiertas
    .filter((t) => t.due_date !== null && t.due_date < hoy)
    .sort((a, b) => (a.due_date as string).localeCompare(b.due_date as string));
  const deHoy = abiertas
    .filter((t) => !vencidas.includes(t) && (t.due_date === hoy || (t.plan_fecha !== null && t.plan_fecha <= hoy)))
    .sort(porHoraDelDia(hoy));
  const horaDe = (t: TareaParaResumen) => (t.plan_fecha === hoy && t.plan_hora ? horaCorta(t.plan_hora) : null);
  const conHora = deHoy.filter((t) => horaDe(t) !== null);
  const sinHora = deHoy.filter((t) => horaDe(t) === null);
  const enOrden = [...conHora, ...sinHora];
  const siguiente = conHora.find((t) => (horaDe(t) as string) >= local.hora) ?? null;

  const [dia, ...resto] = fechaLarga(hoy).split(" ");
  return {
    dia: `${dia.charAt(0).toUpperCase()}${dia.slice(1)} ${resto[0]}`,
    mes: resto.slice(1).join(" "),
    vencidas: vencidas.slice(0, MAXIMO_VENCIDAS).map((t) => ({
      titulo: t.title,
      proyecto: t.proyecto,
      fecha: etiquetaFecha(t.due_date as string, hoy),
    })),
    totalVencidas: vencidas.length,
    tareas: enOrden.slice(0, MAXIMO_TAREAS).map((t) => ({ titulo: t.title, proyecto: t.proyecto, hora: horaDe(t) })),
    paraHoy: deHoy.length,
    siguiente: siguiente ? { titulo: siguiente.title, hora: horaDe(siguiente) as string } : null,
    hechasHoy: tareas.filter(
      (t) => t.status === "hecha" && t.completed_at !== null && fechaEnZona(t.completed_at, zona) === hoy,
    ).length,
  };
}
