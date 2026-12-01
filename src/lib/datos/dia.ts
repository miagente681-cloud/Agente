import { partesEnZona } from "@/lib/programacion/horarios";
import { diaSemana, fechaEnZona, sumarDias } from "./fechas";
import type { RutinaLlamada } from "./proxima-llamada";
import type { Tarea } from "./tipos";

/**
 * Lo que hay en un día, para la tira de la semana de Hoy. Lógica pura: recibe
 * las tareas, las llamadas y las rutinas, no lee la base ni el reloj.
 */

/**
 * El día en que se ubica una tarea: el que elegiste para hacerla; si no, el de
 * su fecha límite. Es la misma regla del Calendario y de los puntos de la tira.
 */
export const diaDeTarea = (t: Pick<Tarea, "plan_fecha" | "due_date">): string | null => t.plan_fecha ?? t.due_date;

type ConPlan = Pick<Tarea, "plan_fecha" | "plan_hasta" | "due_date">;

/** Si la tarea cae ese día. Una tarea de varios días cae en cada uno de sus días. */
export function caeEnDia(t: ConPlan, dia: string): boolean {
  if (t.plan_fecha && t.plan_hasta) return t.plan_fecha <= dia && dia <= t.plan_hasta;
  return diaDeTarea(t) === dia;
}

/** Los días de la tarea entre `desde` y `hasta` (los dos incluidos), para marcar la tira o el Calendario. */
export function diasDeTarea(t: ConPlan, desde: string, hasta: string): string[] {
  if (!(t.plan_fecha && t.plan_hasta)) {
    const dia = diaDeTarea(t);
    return dia && dia >= desde && dia <= hasta ? [dia] : [];
  }
  const dias: string[] = [];
  const fin = t.plan_hasta < hasta ? t.plan_hasta : hasta;
  for (let d = t.plan_fecha > desde ? t.plan_fecha : desde; d <= fin; d = sumarDias(d, 1)) dias.push(d);
  return dias;
}

/**
 * Un evento (viaje, congreso) cuyo último día ya pasó. El programador lo marca
 * como hecho; mientras tanto no se muestra como pendiente.
 */
export function eventoTerminado(t: Pick<Tarea, "es_evento" | "status" | "plan_fecha" | "plan_hasta">, hoy: string): boolean {
  return t.es_evento && t.status !== "hecha" && (t.plan_hasta ?? t.plan_fecha ?? "9999-12-31") < hoy;
}

/** Las tareas sin hacer que caen ese día y las que se hicieron ese día (en la zona del perfil). */
export function tareasDelDia(
  tareas: Tarea[],
  dia: string,
  zona: string,
  hoy: string,
): { pendientes: Tarea[]; hechas: Tarea[] } {
  return {
    pendientes: tareas.filter((t) => t.status !== "hecha" && !eventoTerminado(t, hoy) && caeEnDia(t, dia)),
    hechas: tareas.filter(
      (t) => t.status === "hecha" && t.completed_at !== null && fechaEnZona(t.completed_at, zona) === dia,
    ),
  };
}

export type SesionDelDia = {
  id: string;
  status: string;
  scheduled_at: string | null;
  focus: string | null;
  routine_id: string | null;
};

export type RutinaConId = RutinaLlamada & { id: string };

export type LlamadaDelDia = {
  /** La sesión, si ya existe; null si sale de una rutina y el programador todavía no la creó. */
  id: string | null;
  hora: string;
  foco: string | null;
  estado: "programada" | "en_curso" | "hecha" | "perdida";
};

function estadoDe(status: string): LlamadaDelDia["estado"] {
  if (status === "completada") return "hecha";
  if (status === "perdida") return "perdida";
  if (status === "en_curso") return "en_curso";
  return "programada";
}

/**
 * Las llamadas del Agente de un día: las que ya existen (sin contar las que se
 * reprogramaron, que reaparecen en su nuevo horario) y, si el día todavía no
 * llegó, las que van a salir de las rutinas, porque el programador crea cada
 * llamada recién ese mismo día.
 */
export function llamadasDelDia(
  sesiones: SesionDelDia[],
  rutinas: RutinaConId[],
  dia: string,
  hoy: string,
  zona: string,
): LlamadaDelDia[] {
  const existentes: LlamadaDelDia[] = [];
  const rutinasConSesion = new Set<string>();
  for (const s of sesiones) {
    if (!s.scheduled_at || s.status === "reprogramada") continue;
    const enZona = partesEnZona(new Date(s.scheduled_at), zona);
    if (enZona.fecha !== dia) continue;
    existentes.push({ id: s.id, hora: enZona.hora, foco: s.focus, estado: estadoDe(s.status) });
    if (s.routine_id) rutinasConSesion.add(s.routine_id);
  }
  const porVenir: LlamadaDelDia[] =
    dia > hoy
      ? rutinas
          .filter((r) => r.active && r.weekdays.includes(diaSemana(dia)) && !rutinasConSesion.has(r.id))
          .map((r) => ({ id: null, hora: r.local_time.slice(0, 5), foco: r.focus, estado: "programada" }))
      : [];
  return [...existentes, ...porVenir].sort((a, b) => a.hora.localeCompare(b.hora));
}
