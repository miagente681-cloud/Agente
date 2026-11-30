import type { Tarea } from "./tipos";

type ParaOrdenar = Pick<Tarea, "priority" | "due_date" | "sort_order" | "plan_fecha" | "plan_hora">;

/**
 * Orden de las tareas de un día: primero las que planificaste para un día
 * anterior y no hiciste, después las que tienen hora ese día (por hora) y al
 * final el resto. Es estable: dentro de cada grupo se respeta el orden previo
 * (por ejemplo, por prioridad).
 */
export function porHoraDelDia(dia: string) {
  const grupo = (t: ParaOrdenar) => (t.plan_fecha && t.plan_fecha < dia ? 0 : t.plan_fecha === dia && t.plan_hora ? 1 : 2);
  return (a: ParaOrdenar, b: ParaOrdenar): number => {
    const g = grupo(a) - grupo(b);
    if (g || grupo(a) !== 1) return g;
    return (a.plan_hora as string).localeCompare(b.plan_hora as string);
  };
}

/** Orden por defecto de las listas: prioridad, fecha límite, orden manual. */
export function porPrioridad(a: ParaOrdenar, b: ParaOrdenar): number {
  return (
    a.priority - b.priority ||
    (a.due_date ?? "9999").localeCompare(b.due_date ?? "9999") ||
    a.sort_order - b.sort_order
  );
}
