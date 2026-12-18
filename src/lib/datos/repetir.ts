import { diaSemana, diferenciaDias, fechaValida, sumarDias } from "./fechas";
import type { Tarea } from "./tipos";

/**
 * Tareas que se repiten. La regla se guarda en `tasks.repetir` como un texto
 * corto (ver la migración 0012):
 *   cada:N          cada N días, contados desde el día en que se tildó
 *   semanal:1,3,5   esos días de la semana (0 domingo … 6 sábado)
 *   mensual:D       el día D de cada mes (31 = el último día en los meses cortos)
 *   anual:MM-DD     ese día de cada año
 *
 * Al tildar una tarea que se repite se crea la siguiente: una tarea nueva con
 * las fechas corridas. Lógica pura: no lee la base ni el reloj.
 */

export type Regla =
  | { tipo: "cada"; dias: number }
  | { tipo: "semanal"; dias: number[] }
  | { tipo: "mensual"; dia: number }
  | { tipo: "anual"; mes: number; dia: number };

export const MAXIMO_CADA = 365;

const DIAS_CORTOS = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];
const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

/** "mensual:2" → { tipo: "mensual", dia: 2 }; null si no es una regla válida. */
export function leerRegla(texto: string | null | undefined): Regla | null {
  if (!texto) return null;
  const [tipo, valor = ""] = texto.split(":");
  if (tipo === "cada") {
    const dias = Number(valor);
    return Number.isInteger(dias) && dias >= 1 && dias <= MAXIMO_CADA && /^\d+$/.test(valor) ? { tipo, dias } : null;
  }
  if (tipo === "semanal") {
    if (!/^[0-6](,[0-6]){0,6}$/.test(valor)) return null;
    return { tipo, dias: [...new Set(valor.split(",").map(Number))].sort((a, b) => a - b) };
  }
  if (tipo === "mensual") {
    const dia = Number(valor);
    return /^\d{1,2}$/.test(valor) && dia >= 1 && dia <= 31 ? { tipo, dia } : null;
  }
  if (tipo === "anual") {
    const m = /^(\d{2})-(\d{2})$/.exec(valor);
    if (!m) return null;
    const mes = Number(m[1]);
    const dia = Number(m[2]);
    // Se valida contra un año bisiesto, para aceptar el 29 de febrero.
    return fechaValida(2028, mes, dia) ? { tipo, mes, dia } : null;
  }
  return null;
}

export function escribirRegla(r: Regla): string {
  if (r.tipo === "cada") return `cada:${r.dias}`;
  if (r.tipo === "semanal") return `semanal:${[...new Set(r.dias)].sort((a, b) => a - b).join(",")}`;
  if (r.tipo === "mensual") return `mensual:${r.dia}`;
  return `anual:${String(r.mes).padStart(2, "0")}-${String(r.dia).padStart(2, "0")}`;
}

/** «lun, mié y vie» */
function lista(partes: string[]): string {
  return partes.length > 1 ? `${partes.slice(0, -1).join(", ")} y ${partes.at(-1)}` : (partes[0] ?? "");
}

/** «Todos los días», «Cada 3 días», «Lun, mié y vie», «Todos los meses el 2», «Todos los años el 25 de dic». */
export function describirRegla(r: Regla): string {
  if (r.tipo === "cada") return r.dias === 1 ? "Todos los días" : `Cada ${r.dias} días`;
  if (r.tipo === "semanal") {
    if (r.dias.length === 7) return "Todos los días";
    // De lunes a domingo, como la semana de la app.
    const orden = [...r.dias].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
    const texto = lista(orden.map((d) => DIAS_CORTOS[d]));
    return r.dias.length === 1 ? `Todos los ${["domingos", "lunes", "martes", "miércoles", "jueves", "viernes", "sábados"][r.dias[0]]}` : texto.charAt(0).toUpperCase() + texto.slice(1);
  }
  if (r.tipo === "mensual") return `Todos los meses el ${r.dia}`;
  return `Todos los años el ${r.dia} de ${MESES[r.mes - 1]}`;
}

/** El día `dia` del mes, o el último si ese mes es más corto (el 31 en febrero es el 28 o 29). */
function diaDelMes(anio: number, mes: number, dia: number): string {
  for (let d = dia; d >= 28; d--) {
    const f = fechaValida(anio, mes, d);
    if (f) return f;
  }
  return fechaValida(anio, mes, Math.min(dia, 28)) as string;
}

/** La primera fecha estrictamente después de `fecha` que cumple una regla de calendario. */
function siguienteDespues(r: Exclude<Regla, { tipo: "cada" }>, fecha: string): string {
  if (r.tipo === "semanal") {
    for (let i = 1; i <= 7; i++) {
      const d = sumarDias(fecha, i);
      if (r.dias.includes(diaSemana(d))) return d;
    }
    return sumarDias(fecha, 7);
  }
  let anio = Number(fecha.slice(0, 4));
  if (r.tipo === "mensual") {
    let mes = Number(fecha.slice(5, 7));
    for (let i = 0; i < 3; i++) {
      const d = diaDelMes(anio, mes, r.dia);
      if (d > fecha) return d;
      mes = mes === 12 ? 1 : mes + 1;
      if (mes === 1) anio++;
    }
    return diaDelMes(anio, mes, r.dia);
  }
  for (let i = 0; i < 3; i++) {
    const d = diaDelMes(anio, r.mes, r.dia);
    if (d > fecha) return d;
    anio++;
  }
  return diaDelMes(anio, r.mes, r.dia);
}

/**
 * La fecha de la siguiente repetición al tildar la tarea.
 * - «cada N días»: N días después del día en que se tildó.
 * - Las de calendario: la siguiente después de la fecha que tenía; si se tildó
 *   tan tarde que esa ya pasó, la próxima desde hoy (no se acumulan atrasadas).
 */
export function proximaFecha(r: Regla, ancla: string, hoy: string, hechaEl: string): string {
  if (r.tipo === "cada") return sumarDias(hechaEl, r.dias);
  const siguiente = siguienteDespues(r, ancla);
  return siguiente >= hoy ? siguiente : siguienteDespues(r, sumarDias(hoy, -1));
}

/**
 * Las repeticiones que vienen después de `ancla` hasta `hasta`, para el
 * anticipo del Calendario. «Cada N días» supone que cada una se hace el día que
 * toca. Como mucho `maximo`.
 */
export function proximasFechas(r: Regla, ancla: string, hasta: string, maximo = 62): string[] {
  const fechas: string[] = [];
  let actual = ancla;
  while (fechas.length < maximo) {
    actual = r.tipo === "cada" ? sumarDias(actual, r.dias) : siguienteDespues(r, actual);
    if (actual > hasta) break;
    fechas.push(actual);
  }
  return fechas;
}

/** El día que marca la repetición: el que la hacés; si no, el de la fecha límite. */
export const anclaDe = (t: Pick<Tarea, "plan_fecha" | "due_date">): string | null => t.plan_fecha ?? t.due_date;

export type TareaRepetible = Pick<
  Tarea,
  | "id" | "project_id" | "parent_id" | "title" | "description" | "priority" | "effort_minutes" | "due_date"
  | "due_set_by" | "plan_fecha" | "plan_hora" | "plan_hasta" | "es_evento" | "repetir"
>;

export type FilaSiguiente = Pick<
  Tarea,
  | "project_id" | "title" | "description" | "priority" | "effort_minutes" | "due_date" | "due_set_by"
  | "plan_fecha" | "plan_hora" | "plan_hasta" | "es_evento" | "repetir" | "repite_desde"
>;

/**
 * La tarea siguiente de una que se repite, o null si no se repite. Todas sus
 * fechas se corren lo mismo que el día que la marca, así se conserva la
 * distancia entre el día en que se hace y la fecha límite. `hechaEl` es el día
 * en que se tildó, en la zona del perfil.
 */
export function filaSiguiente(t: TareaRepetible, hoy: string, hechaEl: string): FilaSiguiente | null {
  const regla = leerRegla(t.repetir);
  if (!regla || t.parent_id) return null;
  const ancla = anclaDe(t) ?? hechaEl;
  const corrimiento = diferenciaDias(ancla, proximaFecha(regla, ancla, hoy, hechaEl));
  const correr = (f: string | null) => (f ? sumarDias(f, corrimiento) : null);
  const sinFechas = !t.plan_fecha && !t.due_date;
  return {
    project_id: t.project_id,
    title: t.title,
    description: t.description,
    priority: t.priority,
    effort_minutes: t.effort_minutes,
    // Una que no tenía fecha pasa a vencer el día que toca.
    due_date: sinFechas ? sumarDias(ancla, corrimiento) : correr(t.due_date),
    due_set_by: sinFechas ? "usuario" : t.due_set_by,
    plan_fecha: correr(t.plan_fecha),
    plan_hora: t.plan_fecha ? t.plan_hora : null,
    plan_hasta: correr(t.plan_hasta),
    es_evento: t.es_evento,
    repetir: t.repetir,
    repite_desde: t.id,
  };
}

/**
 * La primera fecha al empezar a repetir una tarea que no tiene ninguna: la
 * próxima desde hoy (hoy incluido) que cumple la regla.
 */
export function primeraFecha(r: Regla, hoy: string): string {
  if (r.tipo === "cada") return hoy;
  return siguienteDespues(r, sumarDias(hoy, -1));
}
