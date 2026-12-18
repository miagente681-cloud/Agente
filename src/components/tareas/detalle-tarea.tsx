"use client";

import Link from "next/link";
import { Archive, Trash2, X } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Boton } from "@/components/ui/boton";
import { AreaTexto, Campo, Entrada, Selector } from "@/components/ui/campo";
import { Dialogo } from "@/components/ui/dialogo";
import { useDatos, type CambiosTarea } from "@/lib/datos/almacen";
import { diferenciaDias, etiquetaFecha, horaCorta, sumarDias } from "@/lib/datos/fechas";
import { ESTADOS_TAREA, PRIORIDADES, type EstadoTarea, type Tarea } from "@/lib/datos/tipos";
import { CampoRepetir } from "./campo-repetir";
import { Casilla } from "./fila-tarea";

/** Diálogo único de tarea: lo abre cualquier vista con `abrirTarea(id)`. */
export function DetalleTarea() {
  const { tareas, tareaAbierta, abrirTarea } = useDatos();
  const tarea = tareas.find((t) => t.id === tareaAbierta) ?? null;
  return (
    <Dialogo
      abierto={Boolean(tarea)}
      alCerrar={() => abrirTarea(null)}
      titulo={tarea?.parent_id ? "Subtarea" : "Tarea"}
    >
      {/* La clave reinicia el formulario al pasar de una tarea a otra. */}
      {tarea ? <Formulario key={tarea.id} tarea={tarea} /> : null}
    </Dialogo>
  );
}

/** Un rango válido: termina después de empezar y dura como mucho un año (igual que en la base). */
const rangoValido = (desde: string, hasta: string) => hasta > desde && diferenciaDias(desde, hasta) <= 366;

/**
 * Cambia el primer día. Sin día no hay hora, rango ni evento. Si la tarea dura
 * varios días, el rango se corre entero: conserva cuántos días dura.
 */
function cambiarPrimerDia(tarea: Tarea, dia: string | null): CambiosTarea {
  if (!dia) return { plan_fecha: null, plan_hora: null, plan_hasta: null, es_evento: false };
  if (!tarea.plan_fecha || !tarea.plan_hasta) return { plan_fecha: dia };
  return { plan_fecha: dia, plan_hasta: sumarDias(dia, diferenciaDias(tarea.plan_fecha, tarea.plan_hasta)) };
}

function ayudaPlan(tarea: Tarea, hoy: string): string {
  if (!tarea.plan_fecha) return "Opcional. Es cuándo pensás hacerla, aparte de la fecha límite.";
  const partes: string[] = [];
  if (tarea.plan_hasta) {
    partes.push(
      `Aparece en Hoy cada día, del ${etiquetaFecha(tarea.plan_fecha, hoy).toLowerCase()} al ${etiquetaFecha(tarea.plan_hasta, hoy).toLowerCase()}, y se tilda una sola vez.`,
    );
  }
  if (tarea.es_evento) partes.push("Es un evento: cuando termina el último día se cierra sola.");
  else if (tarea.plan_hasta) partes.push("Si es un viaje o algo que no se tilda, marcala como evento.");
  if (tarea.plan_hora) partes.push(`A esa hora${tarea.plan_hasta ? " del primer día" : ""} te aviso con una notificación.`);
  return partes.join(" ") || "Si dura varios días, poné hasta cuándo.";
}

function Formulario({ tarea }: { tarea: Tarea }) {
  const { hoy, proyectos, tareas, editarTarea, archivarTarea, borrarTarea, abrirTarea, avisar } = useDatos();
  const [titulo, setTitulo] = useState(tarea.title);
  const [descripcion, setDescripcion] = useState(tarea.description ?? "");
  const [motivo, setMotivo] = useState(tarea.blocked_reason ?? "");
  const [esfuerzo, setEsfuerzo] = useState(tarea.effort_minutes?.toString() ?? "");
  const [confirmarBorrado, setConfirmarBorrado] = useState(false);

  const madre = tarea.parent_id ? tareas.find((t) => t.id === tarea.parent_id) : null;
  // Se puede mover a un proyecto activo, o dejarla en el que está aunque esté pausado.
  const destinos = proyectos.filter((p) => p.status === "activo" || p.id === tarea.project_id);

  // Los textos se guardan al salir del campo; lo demás, al cambiar.
  const guardarTitulo = () => {
    const limpio = titulo.trim();
    if (!limpio) return setTitulo(tarea.title);
    if (limpio !== tarea.title) void editarTarea(tarea.id, { title: limpio });
  };
  const guardarDescripcion = () => {
    const limpia = descripcion.trim() || null;
    if (limpia !== tarea.description) void editarTarea(tarea.id, { description: limpia });
  };
  const guardarMotivo = () => {
    const limpio = motivo.trim() || null;
    if (limpio !== tarea.blocked_reason) void editarTarea(tarea.id, { blocked_reason: limpio });
  };
  const guardarEsfuerzo = () => {
    const minutos = Math.round(Number(esfuerzo));
    const valor = esfuerzo.trim() && minutos > 0 ? minutos : null;
    setEsfuerzo(valor?.toString() ?? "");
    if (valor !== tarea.effort_minutes) void editarTarea(tarea.id, { effort_minutes: valor });
  };

  return (
    <div className="flex flex-col gap-4">
      {madre ? (
        <button
          type="button"
          onClick={() => abrirTarea(madre.id)}
          className="-mb-2 self-start rounded-sm text-xs text-texto-3 hover:text-texto"
        >
          ← {madre.title}
        </button>
      ) : null}

      <div className="flex items-start gap-3">
        <div className="pt-2.5">
          <Casilla tarea={tarea} />
        </div>
        <label htmlFor="tarea-titulo" className="sr-only">
          Título
        </label>
        <Entrada
          id="tarea-titulo"
          value={titulo}
          maxLength={300}
          onChange={(e) => setTitulo(e.target.value)}
          onBlur={guardarTitulo}
          onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
          className="!text-base font-medium"
        />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <Campo etiqueta="Estado" htmlFor="tarea-estado">
          <Selector
            id="tarea-estado"
            value={tarea.status}
            onChange={(e) => void editarTarea(tarea.id, { status: e.target.value as EstadoTarea })}
          >
            {ESTADOS_TAREA.map((e) => (
              <option key={e.valor} value={e.valor}>
                {e.nombre}
              </option>
            ))}
          </Selector>
        </Campo>
        <Campo etiqueta="Prioridad" htmlFor="tarea-prioridad">
          <Selector
            id="tarea-prioridad"
            value={tarea.priority}
            onChange={(e) => void editarTarea(tarea.id, { priority: Number(e.target.value) })}
          >
            {PRIORIDADES.map((p) => (
              <option key={p.valor} value={p.valor}>
                P{p.valor} · {p.nombre}
              </option>
            ))}
          </Selector>
        </Campo>
        <Campo
          etiqueta="Fecha límite"
          htmlFor="tarea-fecha"
          ayuda={tarea.due_date && tarea.due_set_by === "agente" ? "La propuso el Agente." : undefined}
        >
          <Entrada
            id="tarea-fecha"
            type="date"
            value={tarea.due_date ?? ""}
            onChange={(e) => void editarTarea(tarea.id, { due_date: e.target.value || null })}
          />
        </Campo>
        <Campo etiqueta="Esfuerzo (minutos)" htmlFor="tarea-esfuerzo">
          <Entrada
            id="tarea-esfuerzo"
            inputMode="numeric"
            value={esfuerzo}
            onChange={(e) => setEsfuerzo(e.target.value.replace(/\D/g, "").slice(0, 5))}
            onBlur={guardarEsfuerzo}
          />
        </Campo>
      </div>

      <fieldset className="flex flex-col gap-1.5">
        <legend className="mb-1.5 text-[13px] font-medium text-texto-2">Cuándo la hacés</legend>
        <div className="grid grid-cols-2 gap-3">
          <label htmlFor="tarea-plan-dia" className="sr-only">Día en que la hacés</label>
          <Entrada
            id="tarea-plan-dia"
            type="date"
            value={tarea.plan_fecha ?? ""}
            onChange={(e) => void editarTarea(tarea.id, cambiarPrimerDia(tarea, e.target.value || null))}
          />
          <label htmlFor="tarea-plan-hora" className="sr-only">Hora en que la hacés</label>
          <Entrada
            id="tarea-plan-hora"
            type="time"
            step={300}
            value={tarea.plan_hora ? horaCorta(tarea.plan_hora) : ""}
            onChange={(e) =>
              void editarTarea(
                tarea.id,
                // Una hora sin día se toma para hoy.
                e.target.value ? { plan_hora: e.target.value, plan_fecha: tarea.plan_fecha ?? hoy } : { plan_hora: null },
              )
            }
          />
          <label htmlFor="tarea-plan-hasta" className="col-span-2 -mb-1.5 mt-1 text-[13px] text-texto-2">
            Hasta, si dura varios días
          </label>
          <Entrada
            id="tarea-plan-hasta"
            type="date"
            disabled={!tarea.plan_fecha}
            min={tarea.plan_fecha ? sumarDias(tarea.plan_fecha, 1) : undefined}
            value={tarea.plan_hasta ?? ""}
            onChange={(e) => {
              const hasta = e.target.value || null;
              if (hasta && !(tarea.plan_fecha && rangoValido(tarea.plan_fecha, hasta))) {
                return avisar("El último día tiene que ser después del primero, y dentro del año.");
              }
              void editarTarea(tarea.id, { plan_hasta: hasta });
            }}
          />
          <label className="flex cursor-pointer items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={tarea.es_evento}
              disabled={!tarea.plan_fecha}
              onChange={(e) => void editarTarea(tarea.id, { es_evento: e.target.checked })}
              className="h-4 w-4 shrink-0 accent-[var(--color-acento)]"
            />
            Es un evento
          </label>
        </div>
        <p className="text-[13px] text-texto-3">{ayudaPlan(tarea, hoy)}</p>
      </fieldset>

      <fieldset className="flex flex-col gap-1.5">
        <legend className="mb-1.5 text-[13px] font-medium text-texto-2">Repetir</legend>
        <CampoRepetir tarea={tarea} />
      </fieldset>

      {tarea.status === "bloqueada" ? (
        <Campo etiqueta="¿Qué la traba?" htmlFor="tarea-motivo">
          <Entrada
            id="tarea-motivo"
            value={motivo}
            maxLength={300}
            placeholder="Por ejemplo: espero el presupuesto del electricista"
            onChange={(e) => setMotivo(e.target.value)}
            onBlur={guardarMotivo}
          />
        </Campo>
      ) : null}

      {!tarea.parent_id ? (
        <Campo etiqueta="Proyecto" htmlFor="tarea-proyecto">
          <Selector
            id="tarea-proyecto"
            value={tarea.project_id}
            onChange={(e) => void editarTarea(tarea.id, { project_id: e.target.value })}
          >
            {destinos.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </Selector>
        </Campo>
      ) : null}

      <Campo etiqueta="Notas" htmlFor="tarea-notas">
        <AreaTexto
          id="tarea-notas"
          value={descripcion}
          maxLength={5000}
          onChange={(e) => setDescripcion(e.target.value)}
          onBlur={guardarDescripcion}
        />
      </Campo>

      {!tarea.parent_id ? <Subtareas tarea={tarea} /> : null}

      <div className="mt-1 flex flex-wrap items-center justify-between gap-2 border-t border-borde pt-4">
        <Link
          href={`/proyectos/${tarea.project_id}`}
          onClick={() => abrirTarea(null)}
          className="rounded-sm text-[13px] text-texto-2 hover:text-texto"
        >
          Ver el proyecto
        </Link>
        {confirmarBorrado ? (
          <div className="flex items-center gap-2">
            <span className="text-[13px] text-texto-2">¿Borrar para siempre?</span>
            <Boton tamano="sm" variante="peligro" onClick={() => void borrarTarea(tarea.id)}>
              Sí, borrar
            </Boton>
            <Boton tamano="sm" variante="fantasma" onClick={() => setConfirmarBorrado(false)}>
              No
            </Boton>
          </div>
        ) : (
          <div className="flex items-center gap-1">
            <Boton tamano="sm" variante="fantasma" onClick={() => void archivarTarea(tarea.id)}>
              <Archive size={14} aria-hidden />
              Archivar
            </Boton>
            <Boton tamano="sm" variante="fantasma" onClick={() => setConfirmarBorrado(true)}>
              <Trash2 size={14} aria-hidden />
              Borrar
            </Boton>
          </div>
        )}
      </div>
    </div>
  );
}

function Subtareas({ tarea }: { tarea: Tarea }) {
  const { tareas, crearTarea, abrirTarea, borrarTarea } = useDatos();
  const [nueva, setNueva] = useState("");
  const hijas = tareas
    .filter((t) => t.parent_id === tarea.id)
    .sort((a, b) => a.sort_order - b.sort_order);

  function agregar(e: FormEvent) {
    e.preventDefault();
    const titulo = nueva.trim();
    if (!titulo) return;
    void crearTarea({ project_id: tarea.project_id, parent_id: tarea.id, title: titulo.slice(0, 300) });
    setNueva("");
  }

  return (
    <div className="flex flex-col gap-1.5">
      <p className="text-[13px] font-medium text-texto-2">
        Subtareas{hijas.length ? ` · ${hijas.filter((h) => h.status === "hecha").length}/${hijas.length}` : ""}
      </p>
      {hijas.length ? (
        <ul>
          {hijas.map((h) => (
            <li key={h.id} className="flex items-center gap-3 py-1.5">
              <Casilla tarea={h} />
              <button
                type="button"
                onClick={() => abrirTarea(h.id)}
                className={`min-w-0 flex-1 truncate rounded-sm text-left text-sm ${
                  h.status === "hecha" ? "text-texto-3 line-through" : ""
                }`}
              >
                {h.title}
              </button>
              <button
                type="button"
                aria-label={`Borrar la subtarea «${h.title}»`}
                onClick={() => void borrarTarea(h.id)}
                className="-my-1 flex h-8 w-8 items-center justify-center rounded-md text-texto-3 hover:bg-elevado hover:text-texto"
              >
                <X size={14} aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <form onSubmit={agregar}>
        <label htmlFor="subtarea-nueva" className="sr-only">
          Nueva subtarea
        </label>
        <Entrada
          id="subtarea-nueva"
          value={nueva}
          placeholder="Agregar un paso…"
          autoComplete="off"
          enterKeyHint="done"
          onChange={(e) => setNueva(e.target.value)}
          className="!h-9 !text-sm"
        />
      </form>
    </div>
  );
}
