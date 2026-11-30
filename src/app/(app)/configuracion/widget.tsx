"use client";

import { Copy, KeyRound } from "lucide-react";
import { useEffect, useState } from "react";
import { Boton } from "@/components/ui/boton";
import { Tarjeta } from "@/components/ui/varios";
import { useDatos } from "@/lib/datos/almacen";
import { derivarAcento } from "@/lib/tema/acento";
import { acentoActual } from "@/lib/tema/cliente";
import { guionScriptable } from "@/lib/widget/guion";

type Estado =
  | { tipo: "cargando" }
  | { tipo: "sin_configurar" }
  | { tipo: "sin_tabla" }
  | { tipo: "error" }
  | { tipo: "listo"; creada: string | null; usada: string | null };

function haceCuanto(iso: string): string {
  const min = Math.round((Date.now() - new Date(iso).getTime()) / 60_000);
  if (min < 1) return "recién";
  if (min < 60) return `hace ${min} min`;
  const horas = Math.round(min / 60);
  if (horas < 24) return `hace ${horas} h`;
  const dias = Math.round(horas / 24);
  return dias === 1 ? "ayer" : `hace ${dias} días`;
}

async function pedirEstado(): Promise<Estado> {
  const r = await fetch("/api/clave-widget").then((x) => x.json()).catch(() => null);
  if (!r) return { tipo: "error" };
  if (r.motivo === "sin_configurar") return { tipo: "sin_configurar" };
  if (r.motivo === "sin_tabla") return { tipo: "sin_tabla" };
  if (!r.ok) return { tipo: "error" };
  return { tipo: "listo", creada: r.creada, usada: r.usada };
}

const PASOS = [
  "Tocá «Copiar el código».",
  "En Scriptable, tocá «+» arriba a la derecha y pegá el código. Tocá el título de arriba y ponele «MiAgente».",
  "Tocá ▶ abajo a la derecha: tienen que aparecer tus tareas de hoy y lo vencido. Después tocá «OK».",
  "En la pantalla de inicio, mantené apretado un lugar vacío, tocá «Editar» → «Agregar widget», buscá Scriptable, elegí el tamaño y tocá «Agregar widget».",
  "Mantené apretado el widget nuevo, tocá «Editar widget» y en «Script» elegí MiAgente.",
];

/**
 * El widget de la pantalla de inicio del iPhone, hecho con la app gratuita
 * Scriptable. Acá se crea la clave personal y se copia el código para pegar.
 */
export function ConfigWidget() {
  const { avisar } = useDatos();
  const [estado, setEstado] = useState<Estado>({ tipo: "cargando" });
  const [guion, setGuion] = useState<string | null>(null);
  const [trabajando, setTrabajando] = useState(false);
  const [confirmarNueva, setConfirmarNueva] = useState(false);

  const leer = async () => setEstado(await pedirEstado());

  useEffect(() => {
    let vigente = true;
    void pedirEstado().then((e) => vigente && setEstado(e));
    return () => {
      vigente = false;
    };
  }, []);

  async function crear() {
    setTrabajando(true);
    setConfirmarNueva(false);
    const r = await fetch("/api/clave-widget", { method: "POST" }).then((x) => x.json()).catch(() => null);
    setTrabajando(false);
    if (!r?.ok || !r.clave) return avisar(r?.error ?? "No se pudo crear la clave. Probá de nuevo.");
    const acento = acentoActual();
    const colores = acento ? derivarAcento(acento).texto : null;
    setGuion(guionScriptable({ direccion: window.location.origin, clave: r.clave, acento: colores }));
    void leer();
  }

  async function anular() {
    setTrabajando(true);
    const r = await fetch("/api/clave-widget", { method: "DELETE" }).then((x) => x.json()).catch(() => null);
    setTrabajando(false);
    if (!r?.ok) return avisar("No se pudo anular la clave. Probá de nuevo.");
    setGuion(null);
    avisar("Clave anulada: el widget deja de mostrar tus datos.");
    void leer();
  }

  async function copiar() {
    if (!guion) return;
    try {
      await navigator.clipboard.writeText(guion);
      avisar("Código copiado. Pegalo en Scriptable.");
    } catch {
      avisar("No se pudo copiar: mantené apretado el código y elegí «Seleccionar todo» y «Copiar».");
    }
  }

  const tieneClave = estado.tipo === "listo" && estado.creada !== null;

  return (
    <Tarjeta>
      <h2 className="rotulo mb-1">Widget del teléfono</h2>
      <p className="mb-4 text-sm text-texto-2">
        Tus tareas de hoy, ordenadas por hora, y lo que se te venció, en la pantalla de inicio del iPhone, con la app gratuita Scriptable. El
        widget solo puede leer ese resumen: no cambia nada.
      </p>

      {estado.tipo === "cargando" ? <p className="text-sm text-texto-3">Cargando…</p> : null}
      {estado.tipo === "sin_configurar" ? (
        <p className="text-sm text-texto-2">
          Falta configurar la clave de servicio de Supabase en el servidor: sin ella el widget no puede leer tus datos.
        </p>
      ) : null}
      {estado.tipo === "sin_tabla" ? (
        <p className="text-sm text-texto-2">
          Falta configurar la base: hay que crear la tabla del widget en Supabase (migración 0010_widget.sql).
        </p>
      ) : null}
      {estado.tipo === "error" ? <p className="text-sm text-peligro">No se pudo ver el estado del widget.</p> : null}

      {estado.tipo === "listo" ? (
        <div className="flex flex-col gap-4">
          {tieneClave && !guion ? (
            <p className="text-sm text-texto-2">
              Tenés una clave creada {haceCuanto(estado.creada as string)}.{" "}
              {estado.usada ? `El widget la usó por última vez ${haceCuanto(estado.usada)}.` : "El widget todavía no la usó."}
            </p>
          ) : null}

          {guion ? (
            <div className="flex flex-col gap-3">
              <ol className="flex list-decimal flex-col gap-1.5 pl-5 text-sm text-texto-2">
                {PASOS.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ol>
              <Boton variante="primario" onClick={copiar} className="self-start">
                <Copy size={15} aria-hidden />
                Copiar el código
              </Boton>
              <textarea
                readOnly
                aria-label="Código del widget para Scriptable"
                value={guion}
                rows={6}
                className="w-full resize-y rounded-md border border-borde bg-elevado p-3 font-mono text-[11px] leading-snug text-texto-2"
                onFocus={(e) => e.currentTarget.select()}
              />
              <p className="text-xs text-texto-3">
                El código lleva tu clave personal y se muestra una sola vez: no lo compartas. Si lo perdés, creá una
                clave nueva y la anterior deja de andar.
              </p>
            </div>
          ) : null}

          <div className="flex flex-wrap gap-2">
            {!tieneClave ? (
              <Boton variante="primario" onClick={crear} disabled={trabajando}>
                <KeyRound size={15} aria-hidden />
                {trabajando ? "Creando…" : "Crear el widget"}
              </Boton>
            ) : confirmarNueva ? (
              <>
                <Boton variante="primario" onClick={crear} disabled={trabajando}>
                  {trabajando ? "Creando…" : "Sí, crear una nueva"}
                </Boton>
                <Boton variante="fantasma" onClick={() => setConfirmarNueva(false)}>
                  Cancelar
                </Boton>
              </>
            ) : (
              <>
                <Boton onClick={() => setConfirmarNueva(true)} disabled={trabajando}>
                  <KeyRound size={15} aria-hidden />
                  {guion ? "Crear otra clave" : "Crear una clave nueva"}
                </Boton>
                <Boton variante="fantasma" onClick={anular} disabled={trabajando}>
                  Anular la clave
                </Boton>
              </>
            )}
          </div>
          {confirmarNueva ? (
            <p className="text-xs text-texto-3">
              La clave anterior deja de andar: el widget que ya tenés va a pedir que pegues el código nuevo.
            </p>
          ) : null}
        </div>
      ) : null}
    </Tarjeta>
  );
}
