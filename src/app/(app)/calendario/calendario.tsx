"use client";

import {
  DndContext,
  DragOverlay,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Flag, Phone, Repeat } from "lucide-react";
import { useEffect, useState } from "react";
import { EstadoDatos, Filtro } from "@/components/filtro";
import { AltaRapida } from "@/components/tareas/alta-rapida";
import { ListaTareas } from "@/components/tareas/fila-tarea";
import { Boton } from "@/components/ui/boton";
import { EncabezadoPagina } from "@/components/ui/varios";
import { porHoraDelDia, porPrioridad, useDatos, useTareasVisibles } from "@/lib/datos/almacen";
import { diasDeTarea, eventoTerminado } from "@/lib/datos/dia";
import { anclaDe, describirRegla, leerRegla, proximasFechas } from "@/lib/datos/repetir";
import { diferenciaDias, etiquetaFecha, fechaEnZona, fechaLarga, grillaMes, horaCorta, MESES, sumarDias } from "@/lib/datos/fechas";
import type { Proyecto, Tarea } from "@/lib/datos/tipos";
import { supabaseBrowser } from "@/lib/supabase/client";

type LlamadaCal = { id: string; status: string; scheduled_at: string; focus: string | null };
const horaDe = (iso: string, zona: string) =>
  new Date(iso).toLocaleTimeString("es-UY", { hour: "2-digit", minute: "2-digit", timeZone: zona });

const DIAS = ["lun", "mar", "mié", "jue", "vie", "sáb", "dom"];
const MAXIMO_POR_DIA = 3;

/** Id de lo que se arrastra: la tarea y la casilla de la que sale (una tarea de varios días está en varias). */
const idArrastre = (tareaId: string, fecha: string) => `${tareaId}@${fecha}`;
const leerArrastre = (id: string) => {
  const [tareaId, desde] = id.split("@");
  return { tareaId, desde };
};

function Ficha({ tarea, hoy, fecha }: { tarea: Tarea; hoy: string; fecha: string }) {
  const { abrirTarea } = useDatos();
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: idArrastre(tarea.id, fecha) });
  // Una tarea de varios días se ve como una barra: cada casilla es un tramo.
  const rango = tarea.plan_fecha && tarea.plan_hasta ? { primero: fecha === tarea.plan_fecha, ultimo: fecha === tarea.plan_hasta } : null;
  const hecha = tarea.status === "hecha";
  const vencida = !hecha && tarea.due_date !== null && tarea.due_date < hoy;
  return (
    <span
      ref={setNodeRef}
      {...attributes}
      {...listeners}
      // El teclado no arrastra acá: la fecha se cambia desde el detalle de la tarea.
      tabIndex={-1}
      role="presentation"
      onClick={() => abrirTarea(tarea.id)}
      title={rango ? `${tarea.title} (del ${etiquetaFecha(tarea.plan_fecha as string, hoy).toLowerCase()} al ${etiquetaFecha(tarea.plan_hasta as string, hoy).toLowerCase()})` : undefined}
      className={`block cursor-grab truncate px-1.5 py-0.5 text-[11px] leading-4 ${
        rango ? `${rango.primero ? "rounded-l" : "-ml-1 md:-ml-1.5"} ${rango.ultimo ? "rounded-r" : "-mr-1 md:-mr-1.5"}` : "rounded"
      } ${isDragging ? "opacity-30" : ""} ${
        hecha
          ? "text-texto-3 line-through"
          : vencida
            ? "bg-peligro-suave text-peligro"
            : "bg-elevado text-texto-2"
      }`}
    >
      {tarea.plan_hora && !hecha && (!rango || rango.primero) ? (
        <span className="font-mono opacity-80">{horaCorta(tarea.plan_hora)} </span>
      ) : null}
      {/* En los tramos que siguen, el título va tenue: es la misma tarea. */}
      {rango && !rango.primero ? <span className="opacity-60">{tarea.title}</span> : tarea.title}
    </span>
  );
}

/** Una repetición que todavía no existe: se ve tenue y abre la tarea de la que sale. */
function Anticipo({ tarea }: { tarea: Tarea }) {
  const { abrirTarea } = useDatos();
  const regla = leerRegla(tarea.repetir);
  return (
    <button
      type="button"
      onClick={() => abrirTarea(tarea.id)}
      title={`Se repite${regla ? `: ${describirRegla(regla).toLowerCase()}` : ""}. Aparece cuando tildes la anterior.`}
      className="flex items-center gap-1 truncate rounded border border-dashed border-borde-fuerte px-1.5 py-px text-left text-[11px] leading-4 text-texto-3"
    >
      <Repeat size={10} aria-hidden className="shrink-0" />
      <span className="truncate">{tarea.title}</span>
    </button>
  );
}

function Dia({
  fecha,
  tareas,
  anticipo,
  proyectos,
  llamadas,
  zona,
  hoy,
  delMes,
  elegido,
  alElegir,
}: {
  fecha: string;
  tareas: Tarea[];
  /** Las que se van a repetir este día (todavía no existen). */
  anticipo: Tarea[];
  proyectos: Proyecto[];
  llamadas: LlamadaCal[];
  zona: string;
  hoy: string;
  delMes: boolean;
  elegido: boolean;
  alElegir: () => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: fecha });
  const esHoy = fecha === hoy;
  const abiertas = tareas.filter((t) => t.status !== "hecha").length;
  return (
    <div
      ref={setNodeRef}
      className={`relative min-h-14 border-b border-r border-borde md:min-h-24 ${
        isOver ? "bg-acento-suave" : elegido ? "bg-elevado" : ""
      }`}
    >
      <button
        type="button"
        onClick={alElegir}
        aria-pressed={elegido}
        aria-label={`${fechaLarga(fecha)}${tareas.length ? `, ${tareas.length} ${tareas.length === 1 ? "tarea" : "tareas"}` : ""}${anticipo.length ? `, ${anticipo.length === 1 ? "una se repite" : `${anticipo.length} se repiten`}` : ""}${proyectos.length ? `, vence ${proyectos.map((p) => p.name).join(", ")}` : ""}${llamadas.length ? `, ${llamadas.length === 1 ? "una llamada" : `${llamadas.length} llamadas`}` : ""}`}
        className="absolute inset-0 rounded-none"
      />
      <div className="pointer-events-none relative flex flex-col gap-0.5 p-1 md:p-1.5">
        <span
          className={`flex h-6 w-6 items-center justify-center self-center rounded-full text-xs md:self-start ${
            esHoy ? "bg-acento font-semibold text-sobre-acento" : delMes ? "text-texto-2" : "text-texto-3 opacity-60"
          }`}
        >
          {Number(fecha.slice(8))}
        </span>
        {/* Celular: puntos. Escritorio: títulos que se pueden arrastrar a otro día. */}
        {tareas.length || anticipo.length || proyectos.length || llamadas.length ? (
          <span className="flex justify-center gap-0.5 md:hidden" aria-hidden>
            {llamadas.length ? <span className="h-1 w-1 rounded-full bg-ok" /> : null}
            {proyectos.length ? <span className="h-1 w-2 rounded-full bg-info" /> : null}
            {tareas.slice(0, 4).map((t) => (
              <span
                key={t.id}
                className={`h-1 w-1 rounded-full ${
                  t.status === "hecha" ? "bg-borde-fuerte" : t.due_date && t.due_date < hoy ? "bg-peligro" : "bg-acento"
                }`}
              />
            ))}
            {/* Las que se van a repetir: punto hueco. */}
            {anticipo.slice(0, Math.max(0, 4 - tareas.length)).map((t) => (
              <span key={`a-${t.id}`} className="h-1 w-1 rounded-full border border-texto-3" />
            ))}
          </span>
        ) : null}
        <div className="pointer-events-auto hidden flex-col gap-0.5 md:flex">
          {llamadas.map((l) => (
            <span
              key={l.id}
              title={l.focus ?? "Llamada del Agente"}
              className={`flex items-center gap-1 truncate px-1.5 text-[11px] leading-4 ${
                l.status === "perdida" ? "text-texto-3 line-through" : "text-ok"
              }`}
            >
              <Phone size={10} aria-hidden className="shrink-0" />
              {horaDe(l.scheduled_at, zona)}
            </span>
          ))}
          {proyectos.map((p) => (
            <Link
              key={p.id}
              href={`/proyectos/${p.id}`}
              title={`Fecha límite del proyecto ${p.name}`}
              className="flex items-center gap-1 truncate rounded border border-info/40 px-1.5 py-px text-[11px] leading-4 text-info"
            >
              <Flag size={10} aria-hidden className="shrink-0" />
              <span className="truncate">{p.name}</span>
            </Link>
          ))}
          {tareas.slice(0, MAXIMO_POR_DIA).map((t) => (
            <Ficha key={t.id} tarea={t} hoy={hoy} fecha={fecha} />
          ))}
          {/* El anticipo solo si queda lugar: es una ayuda para planificar, no una tarea. */}
          {anticipo.slice(0, Math.max(0, MAXIMO_POR_DIA - tareas.length)).map((t) => (
            <Anticipo key={`a-${t.id}`} tarea={t} />
          ))}
          {tareas.length > MAXIMO_POR_DIA ? (
            <span className="pointer-events-none px-1.5 text-[11px] text-texto-3">
              +{tareas.length - MAXIMO_POR_DIA} más{abiertas ? "" : " (hechas)"}
            </span>
          ) : null}
        </div>
      </div>
    </div>
  );
}


export function Calendario() {
  const { estado, hoy, zona, editarTarea, proyectos, filtro } = useDatos();
  const [llamadas, setLlamadas] = useState<LlamadaCal[]>([]);
  const visibles = useTareasVisibles();
  // null = el mes y el día de hoy (así sigue al reloj sin guardar estado de más).
  const [mesVisto, setMesVisto] = useState<{ anio: number; mes: number } | null>(null);
  const [diaElegido, setDiaElegido] = useState<string | null>(null);
  const [arrastrada, setArrastrada] = useState<string | null>(null);

  const sensores = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));

  const { anio, mes } = mesVisto ?? { anio: Number(hoy.slice(0, 4)), mes: Number(hoy.slice(5, 7)) };
  const dia = diaElegido ?? hoy;
  const celdas = grillaMes(anio, mes);
  const prefijo = `${anio}-${String(mes).padStart(2, "0")}`;

  // Cada tarea va el día que la hacés; si no lo elegiste, el de su fecha límite.
  const porDia = new Map<string, Tarea[]>();
  for (const t of visibles) {
    // Una tarea de varios días va en cada uno; un evento que terminó y todavía no se cerró, no.
    if (eventoTerminado(t, hoy)) continue;
    for (const d of diasDeTarea(t, celdas[0], celdas[41])) porDia.set(d, [...(porDia.get(d) ?? []), t]);
  }
  for (const [d, lista] of porDia) {
    const porHora = porHoraDelDia(d);
    // Primero las de varios días (siempre en el mismo orden, para que la barra quede alineada
    // de un día al otro y no se esconda en «más»); lo hecho al final; lo que tiene hora, por
    // hora; el resto, por prioridad.
    const rango = (t: Tarea) => (t.plan_fecha && t.plan_hasta ? `${t.plan_fecha}${t.id}` : null);
    lista.sort((a, b) => {
      const ra = rango(a);
      const rb = rango(b);
      if (ra || rb) return ra && rb ? ra.localeCompare(rb) : ra ? -1 : 1;
      return Number(a.status === "hecha") - Number(b.status === "hecha") || porHora(a, b) || porPrioridad(a, b);
    });
  }

  // Las repeticiones que vienen, para planificar: todavía no existen (aparecen al tildar la
  // anterior). Si la tarea está atrasada, se cuentan desde hoy, como al tildarla.
  const anticipoPorDia = new Map<string, Tarea[]>();
  for (const t of visibles) {
    const regla = leerRegla(t.repetir);
    const ancla = anclaDe(t);
    if (!regla || !ancla || t.status === "hecha" || t.parent_id || eventoTerminado(t, hoy)) continue;
    const desde = ancla >= hoy ? ancla : regla.tipo === "cada" ? hoy : sumarDias(hoy, -1);
    for (const d of proximasFechas(regla, desde, celdas[41])) {
      if (d >= celdas[0] && d > ancla) anticipoPorDia.set(d, [...(anticipoPorDia.get(d) ?? []), t]);
    }
  }

  // Fechas límite de los proyectos activos (respetando el filtro de proyecto).
  const proyectosPorDia = new Map<string, Proyecto[]>();
  for (const p of proyectos) {
    if (p.status !== "activo" || !p.due_date) continue;
    if (filtro.proyectoId && filtro.proyectoId !== p.id) continue;
    proyectosPorDia.set(p.due_date, [...(proyectosPorDia.get(p.due_date) ?? []), p]);
  }

  // Llamadas programadas (y las ya hechas o perdidas) del período que se ve.
  const desde = celdas[0];
  const hasta = celdas[41];
  useEffect(() => {
    let vigente = true;
    (async () => {
      const { data } = await supabaseBrowser()
        .from("sessions")
        .select("id,status,scheduled_at,focus")
        .eq("kind", "llamada_programada")
        .neq("status", "reprogramada")
        .gte("scheduled_at", `${desde}T00:00:00Z`)
        .lte("scheduled_at", `${hasta}T23:59:59Z`)
        .order("scheduled_at");
      if (vigente) setLlamadas((data as LlamadaCal[] | null) ?? []);
    })();
    return () => {
      vigente = false;
    };
  }, [desde, hasta]);
  const llamadasPorDia = new Map<string, LlamadaCal[]>();
  for (const l of llamadas) {
    const dia = fechaEnZona(l.scheduled_at, zona);
    llamadasPorDia.set(dia, [...(llamadasPorDia.get(dia) ?? []), l]);
  }

  const mover = (delta: number) => {
    const total = anio * 12 + (mes - 1) + delta;
    setMesVisto({ anio: Math.floor(total / 12), mes: (total % 12) + 1 });
  };

  function alSoltar({ active, over }: DragEndEvent) {
    setArrastrada(null);
    if (!over) return;
    const { tareaId, desde } = leerArrastre(String(active.id));
    const tarea = visibles.find((t) => t.id === tareaId);
    const destino = String(over.id);
    if (!tarea || desde === destino) return;
    // Se mueve la fecha por la que está ubicada: el día en que la hacés (con su hora) o la fecha límite.
    // Una tarea de varios días se corre entera, tantos días como se movió la casilla.
    if (tarea.plan_fecha && tarea.plan_hasta) {
      const corrimiento = diferenciaDias(desde, destino);
      void editarTarea(tarea.id, {
        plan_fecha: sumarDias(tarea.plan_fecha, corrimiento),
        plan_hasta: sumarDias(tarea.plan_hasta, corrimiento),
      });
      return;
    }
    void editarTarea(tarea.id, tarea.plan_fecha ? { plan_fecha: destino } : { due_date: destino });
  }

  const delDia = porDia.get(dia) ?? [];
  const flotante = arrastrada ? visibles.find((t) => t.id === leerArrastre(arrastrada).tareaId) : undefined;

  return (
    <>
      <EncabezadoPagina
        titulo="Calendario"
        descripcion="Cada tarea, el día en que la hacés; si no lo elegiste, el de su fecha límite."
      />
      {estado !== "listo" ? (
        <EstadoDatos />
      ) : (
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1">
              <Boton tamano="sm" variante="fantasma" aria-label="Mes anterior" onClick={() => mover(-1)}>
                <ChevronLeft size={16} aria-hidden />
              </Boton>
              <h2 className="min-w-36 text-center font-medium capitalize" aria-live="polite">
                {MESES[mes - 1]} {anio}
              </h2>
              <Boton tamano="sm" variante="fantasma" aria-label="Mes siguiente" onClick={() => mover(1)}>
                <ChevronRight size={16} aria-hidden />
              </Boton>
              <Boton
                tamano="sm"
                className="ml-1"
                onClick={() => {
                  setMesVisto(null);
                  setDiaElegido(null);
                }}
              >
                Hoy
              </Boton>
            </div>
            <Filtro />
          </div>

          <DndContext
            sensors={sensores}
            onDragStart={(e) => setArrastrada(String(e.active.id))}
            onDragCancel={() => setArrastrada(null)}
            onDragEnd={alSoltar}
          >
            <div className="overflow-hidden rounded-lg border border-borde bg-panel">
              <div className="grid grid-cols-7 border-b border-borde">
                {DIAS.map((d) => (
                  <span key={d} className="rotulo py-1.5 text-center !text-[11px]">
                    {d}
                  </span>
                ))}
              </div>
              <div className="-mb-px -mr-px grid grid-cols-7">
                {celdas.map((fecha) => (
                  <Dia
                    key={fecha}
                    fecha={fecha}
                    tareas={porDia.get(fecha) ?? []}
                    anticipo={anticipoPorDia.get(fecha) ?? []}
                    proyectos={proyectosPorDia.get(fecha) ?? []}
                    llamadas={llamadasPorDia.get(fecha) ?? []}
                    zona={zona}
                    hoy={hoy}
                    delMes={fecha.startsWith(prefijo)}
                    elegido={fecha === dia}
                    alElegir={() => setDiaElegido(fecha)}
                  />
                ))}
              </div>
            </div>
            <DragOverlay>
              {flotante ? (
                <span className="block max-w-48 truncate rounded border border-acento-texto bg-elevado px-1.5 py-0.5 text-[11px] shadow-lg">
                  {flotante.title}
                </span>
              ) : null}
            </DragOverlay>
          </DndContext>

          <section className="flex flex-col gap-2">
            <h2 className="rotulo">
              {dia === hoy ? "Hoy · " : ""}
              {fechaLarga(dia)}
            </h2>
            {(llamadasPorDia.get(dia) ?? []).map((l) => (
              <p key={l.id} className="flex items-center gap-2 rounded-lg border border-ok/40 px-3.5 py-2.5 text-sm text-ok">
                <Phone size={14} aria-hidden />
                Llamada del Agente a las {horaDe(l.scheduled_at, zona)}
                {l.status === "perdida" ? " (perdida)" : l.status === "completada" ? " (hecha)" : ""}
                {l.focus ? <span className="truncate text-texto-3">· {l.focus}</span> : null}
              </p>
            ))}
            {(proyectosPorDia.get(dia) ?? []).map((p) => (
              <Link
                key={p.id}
                href={`/proyectos/${p.id}`}
                className="flex items-center gap-2 rounded-lg border border-info/40 px-3.5 py-2.5 text-sm text-info"
              >
                <Flag size={14} aria-hidden />
                Fecha límite del proyecto <span className="font-medium">{p.name}</span>
              </Link>
            ))}
            {(anticipoPorDia.get(dia) ?? []).map((t) => (
              <p key={`a-${t.id}`} className="flex items-center gap-2 rounded-lg border border-dashed border-borde-fuerte px-3.5 py-2.5 text-sm text-texto-3">
                <Repeat size={14} aria-hidden className="shrink-0" />
                <span className="min-w-0 flex-1 truncate">
                  Se va a repetir <span className="font-medium text-texto-2">{t.title}</span>
                </span>
              </p>
            ))}
            {delDia.length ? (
              <ListaTareas tareas={delDia} />
            ) : !(proyectosPorDia.get(dia) ?? []).length && !(llamadasPorDia.get(dia) ?? []).length && !(anticipoPorDia.get(dia) ?? []).length ? (
              <p className="text-sm text-texto-3">Nada vence este día.</p>
            ) : null}
            <AltaRapida fechaFija={dia} marcador="Agregar una tarea para este día…" />
          </section>
        </div>
      )}
    </>
  );
}
