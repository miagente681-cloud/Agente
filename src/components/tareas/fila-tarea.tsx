"use client";

import { Check, Clock, ListTree, OctagonAlert, Repeat, Sparkles } from "lucide-react";
import { useDatos } from "@/lib/datos/almacen";
import { etiquetaFecha, etiquetaPlan, etiquetaRango } from "@/lib/datos/fechas";
import { describirRegla, leerRegla } from "@/lib/datos/repetir";
import type { Tarea } from "@/lib/datos/tipos";

/** Casilla redonda para marcar una tarea como hecha. Área táctil de 44px. */
export function Casilla({ tarea }: { tarea: Tarea }) {
  const { editarTarea } = useDatos();
  const hecha = tarea.status === "hecha";
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={hecha}
      aria-label={hecha ? `Marcar «${tarea.title}» como pendiente` : `Marcar «${tarea.title}» como hecha`}
      onClick={() => editarTarea(tarea.id, { status: hecha ? "pendiente" : "hecha" })}
      className="group/casilla -m-3 flex h-11 w-11 shrink-0 items-center justify-center"
    >
      <span
        className={`flex h-5 w-5 items-center justify-center rounded-full border-[1.5px] transition-colors ${
          hecha
            ? "border-acento bg-acento text-sobre-acento"
            : "border-texto-2 group-hover/casilla:border-texto"
        }`}
      >
        {hecha ? <Check size={12} strokeWidth={3.5} aria-hidden /> : null}
      </span>
    </button>
  );
}

export function MarcaPrioridad({ prioridad }: { prioridad: number }) {
  // Solo se marca lo que se sale de lo normal: urgente y baja.
  if (prioridad === 2 || prioridad === 3) return null;
  return (
    <span
      className={`font-mono text-[11px] font-medium ${prioridad === 1 ? "text-acento-texto" : "text-texto-3"}`}
      title={prioridad === 1 ? "Urgente" : "Prioridad baja"}
    >
      P{prioridad}
    </span>
  );
}

export function FechaLimite({ tarea, hoy }: { tarea: Tarea; hoy: string }) {
  if (!tarea.due_date) return null;
  const vencida = tarea.status !== "hecha" && tarea.due_date < hoy;
  const esHoy = tarea.due_date === hoy;
  return (
    <span
      className={`inline-flex items-center gap-1 whitespace-nowrap text-xs ${
        vencida ? "font-medium text-peligro" : esHoy ? "text-texto" : "text-texto-3"
      }`}
      title={tarea.due_set_by === "agente" ? "Fecha sugerida por el Agente" : "Fecha puesta por vos"}
    >
      {/* La chispa marca las fechas que propuso el Agente; las tuyas van sin marca. */}
      {tarea.due_set_by === "agente" ? (
        <>
          <Sparkles size={11} aria-hidden className="text-acento-texto" />
          <span className="sr-only">Sugerida por el Agente: </span>
        </>
      ) : null}
      {vencida ? "Venció " : ""}
      {vencida ? etiquetaFecha(tarea.due_date, hoy).toLowerCase() : etiquetaFecha(tarea.due_date, hoy)}
    </span>
  );
}

/**
 * Cuándo pensás hacer la tarea: "15:00", "Mañana 9:30", "mié 19". Si dura
 * varios días: "Día 2 de 3", "jue 10 → sáb 12". Un evento lo dice antes.
 */
export function MarcaPlan({ tarea, hoy }: { tarea: Tarea; hoy: string }) {
  if (!tarea.plan_fecha || tarea.status === "hecha") return null;
  const ultimo = tarea.plan_hasta ?? tarea.plan_fecha;
  // Planificada para días que ya pasaron y sin hacer: se marca para replanificarla.
  const atrasada = ultimo < hoy;
  const esHoy = tarea.plan_fecha <= hoy && hoy <= ultimo;
  const texto = tarea.plan_hasta
    ? etiquetaRango(tarea.plan_fecha, tarea.plan_hasta, tarea.plan_hora, hoy)
    : etiquetaPlan(tarea.plan_fecha, tarea.plan_hora, hoy);
  return (
    <span
      className={`inline-flex items-center gap-1 whitespace-nowrap ${
        atrasada ? "text-aviso" : esHoy ? "text-acento-texto" : "text-texto-2"
      }`}
      title={
        atrasada
          ? "La tenías planificada para días que ya pasaron"
          : tarea.es_evento
            ? "Evento: se cierra solo cuando termina"
            : "Cuándo la hacés"
      }
    >
      {tarea.es_evento ? <span className="rotulo !text-current">Evento</span> : null}
      {/* La hora va en la serif de los números; el reloj solo cuando no es para hoy. */}
      {esHoy ? null : <Clock size={11} aria-hidden />}
      <span className="sr-only">La hacés: </span>
      <span className={tarea.plan_hasta ? "text-[13px] font-medium" : "cifra text-[1.2rem]"}>{texto}</span>
    </span>
  );
}

/** Un ícono en las que se repiten; el lector de pantalla dice cómo. */
export function MarcaRepetir({ tarea }: { tarea: Tarea }) {
  const regla = leerRegla(tarea.repetir);
  if (!regla || tarea.status === "hecha") return null;
  const texto = describirRegla(regla);
  return (
    <span className="inline-flex text-texto-3" title={`Se repite: ${texto.toLowerCase()}`}>
      <Repeat size={12} aria-hidden />
      <span className="sr-only">Se repite: {texto.toLowerCase()}</span>
    </span>
  );
}

/** Cuenta de subtareas "2/5", o nada si no tiene. */
export function useSubtareas(id: string) {
  const { tareas } = useDatos();
  const hijas = tareas.filter((t) => t.parent_id === id);
  return { total: hijas.length, hechas: hijas.filter((t) => t.status === "hecha").length };
}

export function CuentaSubtareas({ id }: { id: string }) {
  const { total, hechas } = useSubtareas(id);
  if (!total) return null;
  return (
    <span className="inline-flex items-center gap-1 text-xs text-texto-3" title="Subtareas hechas">
      <ListTree size={12} aria-hidden />
      {hechas}/{total}
    </span>
  );
}

/** Una tarea en una lista: casilla, título y lo justo para decidir. */
export function FilaTarea({
  tarea,
  mostrarProyecto = true,
  sangria = false,
}: {
  tarea: Tarea;
  mostrarProyecto?: boolean;
  sangria?: boolean;
}) {
  const { hoy, proyectos, tareas, abrirTarea } = useDatos();
  const proyecto = proyectos.find((p) => p.id === tarea.project_id);
  const madre = tarea.parent_id ? tareas.find((t) => t.id === tarea.parent_id) : null;
  const hecha = tarea.status === "hecha";
  const contexto = [mostrarProyecto ? proyecto?.name : null, !sangria ? madre?.title : null]
    .filter(Boolean)
    .join(" › ");

  return (
    <li
      className={`flex min-h-[3.25rem] items-center gap-3 border-b-[1.5px] border-dotted border-borde-fuerte py-2 last:border-b-0 ${sangria ? "pl-7" : ""}`}
    >
      <Casilla tarea={tarea} />
      <button
        type="button"
        onClick={() => abrirTarea(tarea.id)}
        className="flex min-w-0 flex-1 flex-col items-start gap-0.5 rounded-sm text-left"
      >
        <span className={`w-full truncate ${hecha ? "text-texto-3 line-through" : "text-texto"}`}>
          {tarea.title}
        </span>
        {contexto ? <span className="w-full truncate text-xs text-texto-3">{contexto}</span> : null}
      </button>
      <div className="flex shrink-0 items-center gap-2.5">
        {tarea.status === "bloqueada" ? (
          <span className="inline-flex items-center gap-1 text-xs text-aviso" title={tarea.blocked_reason ?? ""}>
            <OctagonAlert size={12} aria-hidden />
            <span className="hidden sm:inline">Bloqueada</span>
          </span>
        ) : null}
        {tarea.status === "en_curso" ? <span className="text-xs text-info">En curso</span> : null}
        <CuentaSubtareas id={tarea.id} />
        <MarcaPrioridad prioridad={tarea.priority} />
        <MarcaRepetir tarea={tarea} />
        <MarcaPlan tarea={tarea} hoy={hoy} />
        <FechaLimite tarea={tarea} hoy={hoy} />
      </div>
    </li>
  );
}

export function ListaTareas({
  tareas,
  mostrarProyecto,
}: {
  tareas: Tarea[];
  mostrarProyecto?: boolean;
}) {
  return (
    <ul className="rounded-xl bg-panel px-4">
      {tareas.map((t) => (
        <FilaTarea key={t.id} tarea={t} mostrarProyecto={mostrarProyecto} />
      ))}
    </ul>
  );
}
