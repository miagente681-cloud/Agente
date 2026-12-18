"use client";

import { Repeat } from "lucide-react";
import { useState } from "react";
import { Entrada, Selector } from "@/components/ui/campo";
import { useDatos, type CambiosTarea } from "@/lib/datos/almacen";
import { diaSemana, etiquetaFecha } from "@/lib/datos/fechas";
import {
  anclaDe, describirRegla, escribirRegla, filaSiguiente, leerRegla, MAXIMO_CADA, primeraFecha, type Regla,
} from "@/lib/datos/repetir";
import type { Tarea } from "@/lib/datos/tipos";

type Tipo = "no" | "diaria" | Regla["tipo"];

const TIPOS: { valor: Tipo; nombre: string }[] = [
  { valor: "no", nombre: "No se repite" },
  { valor: "diaria", nombre: "Todos los días" },
  { valor: "cada", nombre: "Cada tantos días" },
  { valor: "semanal", nombre: "Algunos días de la semana" },
  { valor: "mensual", nombre: "Todos los meses" },
  { valor: "anual", nombre: "Todos los años" },
];

// De lunes a domingo, como la semana de la app; en la regla 0 es domingo.
const DIAS = [
  { n: 1, corto: "L", largo: "Lunes" },
  { n: 2, corto: "M", largo: "Martes" },
  { n: 3, corto: "X", largo: "Miércoles" },
  { n: 4, corto: "J", largo: "Jueves" },
  { n: 5, corto: "V", largo: "Viernes" },
  { n: 6, corto: "S", largo: "Sábado" },
  { n: 0, corto: "D", largo: "Domingo" },
];

const tipoDe = (r: Regla | null): Tipo => (!r ? "no" : r.tipo === "cada" && r.dias === 1 ? "diaria" : r.tipo);

/**
 * «Repetir» en el detalle de una tarea. Al tildarla aparece la siguiente con
 * las fechas corridas (ver lib/datos/repetir.ts). Una tarea sin fecha que
 * empieza a repetirse pasa a vencer la primera vez que toca.
 */
export function CampoRepetir({ tarea }: { tarea: Tarea }) {
  const { hoy, editarTarea } = useDatos();
  const regla = leerRegla(tarea.repetir);
  const ancla = anclaDe(tarea) ?? hoy;
  // Lo que se está escribiendo en «cada tantos días» o «el día del mes», antes de guardarlo.
  const [numero, setNumero] = useState<string | null>(null);

  function guardar(nueva: Regla | null) {
    const cambios: CambiosTarea = { repetir: nueva ? escribirRegla(nueva) : null };
    if (nueva && !anclaDe(tarea)) cambios.due_date = primeraFecha(nueva, hoy);
    void editarTarea(tarea.id, cambios);
  }

  function elegirTipo(tipo: Tipo) {
    setNumero(null);
    if (tipo === "no") return guardar(null);
    if (tipo === "diaria") return guardar({ tipo: "cada", dias: 1 });
    if (tipo === "cada") return guardar({ tipo: "cada", dias: 2 });
    if (tipo === "semanal") return guardar({ tipo: "semanal", dias: [diaSemana(ancla)] });
    if (tipo === "mensual") return guardar({ tipo: "mensual", dia: Number(ancla.slice(8)) });
    guardar({ tipo: "anual", mes: Number(ancla.slice(5, 7)), dia: Number(ancla.slice(8)) });
  }

  if (tarea.parent_id) {
    return <p className="text-[13px] text-texto-3">Las subtareas se repiten con su tarea: se copian sin hacer cada vez.</p>;
  }

  const tipo = tipoDe(regla);
  const siguiente = regla ? filaSiguiente(tarea, hoy, hoy) : null;
  const proxima = siguiente ? anclaDe(siguiente) : null;

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor="tarea-repetir" className="sr-only">Repetir</label>
        <Selector
          id="tarea-repetir"
          value={tipo}
          onChange={(e) => elegirTipo(e.target.value as Tipo)}
          className="!w-auto min-w-0 flex-1"
        >
          {TIPOS.map((t) => (
            <option key={t.valor} value={t.valor}>
              {t.nombre}
            </option>
          ))}
        </Selector>
        {regla?.tipo === "cada" && tipo === "cada" ? (
          <span className="flex items-center gap-2 text-sm text-texto-2">
            <label htmlFor="tarea-repetir-dias">cada</label>
            <Entrada
              id="tarea-repetir-dias"
              inputMode="numeric"
              className="!w-16 text-center"
              value={numero ?? String(regla.dias)}
              onChange={(e) => setNumero(e.target.value.replace(/\D/g, "").slice(0, 3))}
              onBlur={() => {
                const dias = Number(numero);
                if (numero !== null && dias >= 1 && dias <= MAXIMO_CADA) guardar({ tipo: "cada", dias });
                setNumero(null);
              }}
            />
            días
          </span>
        ) : null}
        {regla?.tipo === "mensual" ? (
          <span className="flex items-center gap-2 text-sm text-texto-2">
            <label htmlFor="tarea-repetir-dia">el día</label>
            <Entrada
              id="tarea-repetir-dia"
              inputMode="numeric"
              className="!w-16 text-center"
              value={numero ?? String(regla.dia)}
              onChange={(e) => setNumero(e.target.value.replace(/\D/g, "").slice(0, 2))}
              onBlur={() => {
                const dia = Number(numero);
                if (numero !== null && dia >= 1 && dia <= 31) guardar({ tipo: "mensual", dia });
                setNumero(null);
              }}
            />
          </span>
        ) : null}
      </div>
      {regla?.tipo === "semanal" ? (
        <div role="group" aria-label="Días en que se repite" className="flex flex-wrap gap-1.5">
          {DIAS.map((d) => {
            const elegido = regla.dias.includes(d.n);
            return (
              <button
                key={d.n}
                type="button"
                aria-pressed={elegido}
                aria-label={d.largo}
                // Siempre queda al menos un día.
                onClick={() => {
                  const dias = elegido ? regla.dias.filter((x) => x !== d.n) : [...regla.dias, d.n];
                  if (dias.length) guardar({ tipo: "semanal", dias });
                }}
                className={`h-9 w-9 rounded-full text-[13px] font-semibold ${
                  elegido ? "bg-acento text-sobre-acento" : "bg-elevado text-texto-2 hover:text-texto"
                }`}
              >
                {d.corto}
              </button>
            );
          })}
        </div>
      ) : null}
      <p className="flex items-center gap-1.5 text-[13px] text-texto-3">
        {regla ? (
          <>
            <Repeat size={12} aria-hidden className="shrink-0" />
            {describirRegla(regla)}.{" "}
            {proxima ? `Al tildarla aparece la siguiente: ${proxima === hoy ? "hoy" : etiquetaFecha(proxima, hoy).toLowerCase()}.` : ""}
            {regla.tipo === "cada" ? " Los días se cuentan desde que la tildás." : ""}
          </>
        ) : (
          "Para lo que vuelve siempre: al tildarla aparece sola la siguiente."
        )}
      </p>
    </div>
  );
}
