import { etiquetaFecha, fechaEnZona, fechaLarga, horaCorta } from "@/lib/datos/fechas";
import { porHoraDelDia, porPrioridad } from "@/lib/datos/orden-tareas";
import { proximaDeRutinas, type RutinaLlamada } from "@/lib/datos/proxima-llamada";
import type { Tarea } from "@/lib/datos/tipos";
import { partesEnZona } from "@/lib/programacion/horarios";

/**
 * Lo que muestra el widget del teléfono: la próxima llamada y las tareas de
 * hoy, con las mismas reglas que la pantalla Hoy. Lógica pura: recibe los datos
 * y la hora, no lee la base ni el reloj.
 */

export type TareaParaResumen = Pick<
  Tarea,
  "title" | "status" | "priority" | "due_date" | "plan_fecha" | "plan_hora" | "sort_order" | "completed_at"
>;

export type SesionParaResumen = { scheduled_at: string | null; status: string; focus: string | null };

export type ResumenWidget = {
  /** «lunes 30 de noviembre» */
  hoy: string;
  proxima: {
    hora: string;
    foco: string | null;
    /** «hoy», «mañana», «mié 2»… */
    cuando: string;
    /** Ya llegó la hora: el Agente está llamando. */
    sonando: boolean;
  } | null;
  /** Las de hoy en el orden de la pantalla Hoy, hasta `MAXIMO_TAREAS`. */
  tareas: { titulo: string; hora: string | null }[];
  /** Cuántas hay para hoy en total (la lista puede venir cortada). */
  paraHoy: number;
  vencidas: number;
  hechasHoy: number;
};

export const MAXIMO_TAREAS = 8;

export function armarResumen({
  tareas,
  sesiones,
  rutinas,
  zona,
  ahora,
}: {
  tareas: TareaParaResumen[];
  sesiones: SesionParaResumen[];
  rutinas: RutinaLlamada[];
  zona: string;
  ahora: Date;
}): ResumenWidget {
  const local = partesEnZona(ahora, zona);
  const hoy = local.fecha;

  const abiertas = tareas.filter((t) => t.status !== "hecha").sort(porPrioridad);
  const vencidas = abiertas.filter((t) => t.due_date !== null && t.due_date < hoy);
  const deHoy = abiertas
    .filter((t) => !vencidas.includes(t) && (t.due_date === hoy || (t.plan_fecha !== null && t.plan_fecha <= hoy)))
    .sort(porHoraDelDia(hoy));
  const hechasHoy = tareas.filter(
    (t) => t.status === "hecha" && t.completed_at !== null && fechaEnZona(t.completed_at, zona) === hoy,
  ).length;

  return {
    hoy: fechaLarga(hoy),
    proxima: proximaLlamada(sesiones, rutinas, zona, ahora, local.fecha, local.hora),
    tareas: deHoy.slice(0, MAXIMO_TAREAS).map((t) => ({
      titulo: t.title,
      hora: t.plan_fecha === hoy && t.plan_hora ? horaCorta(t.plan_hora) : null,
    })),
    paraHoy: deHoy.length,
    vencidas: vencidas.length,
    hechasHoy,
  };
}

/** Como el mosaico de Hoy: la llamada ya creada o, si todavía no hay, la que sale de las rutinas. */
function proximaLlamada(
  sesiones: SesionParaResumen[],
  rutinas: RutinaLlamada[],
  zona: string,
  ahora: Date,
  hoy: string,
  horaAhora: string,
): ResumenWidget["proxima"] {
  const sesion = sesiones
    .filter((s) => s.scheduled_at && (s.status === "programada" || s.status === "notificada"))
    .sort((a, b) => (a.scheduled_at as string).localeCompare(b.scheduled_at as string))[0];
  if (sesion?.scheduled_at) {
    const cuando = new Date(sesion.scheduled_at);
    const enZona = partesEnZona(cuando, zona);
    return {
      hora: enZona.hora,
      foco: sesion.focus,
      cuando: enZona.fecha === hoy ? "hoy" : etiquetaFecha(enZona.fecha, hoy).toLowerCase(),
      sonando: sesion.status === "notificada" || cuando.getTime() - ahora.getTime() <= 60_000,
    };
  }
  const deRutina = proximaDeRutinas(rutinas, hoy, horaAhora);
  if (!deRutina) return null;
  return {
    hora: deRutina.hora,
    foco: deRutina.foco,
    cuando: deRutina.fecha === hoy ? "hoy" : etiquetaFecha(deRutina.fecha, hoy).toLowerCase(),
    sonando: false,
  };
}
