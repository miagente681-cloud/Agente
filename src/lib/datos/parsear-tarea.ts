import { diaSemana, diferenciaDias, fechaValida, sumarDias } from "./fechas";

export type TareaParseada = {
  titulo: string;
  due_date: string | null;
  priority: number | null;
  /** Hora en que la vas a hacer, "HH:MM". */
  plan_hora: string | null;
  /** Si dura varios días («Viaje del 10 al 12»): el primero y el último. */
  rango?: { desde: string; hasta: string };
};

const DIAS: Record<string, number> = {
  dom: 0, domingo: 0, lun: 1, lunes: 1, mar: 2, martes: 2, mie: 3, miercoles: 3,
  jue: 4, jueves: 4, vie: 5, viernes: 5, sab: 6, sabado: 6,
};

const sinTildes = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/**
 * Alta de tarea en una línea. Lee fecha, hora y prioridad solo si están AL
 * FINAL del texto ("Pintar el cuarto vie a las 15 p1"), para no comerse
 * palabras del título como en "Preparar la reunión de mañana con Ana".
 * Entiende: hoy, mañana, día de la semana (el próximo), 14/11, 14/11/2027,
 * p1 a p4, la hora como 15:30, 15hs, 9h o «a las 15», y varios días como
 * «del 10 al 12», «del 10 al 12 de diciembre», «del vie al dom» o «14/12 al 16/12».
 */
export function parsearTarea(texto: string, hoy: string): TareaParseada {
  const palabras = texto.trim().split(/\s+/).filter(Boolean);
  let due_date: string | null = null;
  let priority: number | null = null;
  let plan_hora: string | null = null;
  let rango: TareaParseada["rango"];

  while (palabras.length > 1) {
    const ultima = sinTildes(palabras[palabras.length - 1]);
    const prioridad = /^p([1-4])$/.exec(ultima);
    if (prioridad && priority === null) {
      priority = Number(prioridad[1]);
      palabras.pop();
      continue;
    }
    // Antes que la fecha suelta: «del vie al dom» termina en un día que también es fecha.
    const varios = rango === undefined && due_date === null ? leerRango(palabras.map(sinTildes), hoy) : null;
    if (varios && palabras.length > varios.palabras) {
      rango = { desde: varios.desde, hasta: varios.hasta };
      palabras.splice(palabras.length - varios.palabras, varios.palabras);
      continue;
    }
    if (due_date === null && leerFecha(ultima, hoy)) {
      due_date = leerFecha(ultima, hoy);
      palabras.pop();
      continue;
    }
    const leida: HoraLeida | null = plan_hora === null ? leerHora(palabras.map(sinTildes)) : null;
    // Siempre tiene que quedar algo de título.
    if (leida && palabras.length > leida.palabras) {
      plan_hora = leida.hora;
      palabras.splice(palabras.length - leida.palabras, leida.palabras);
      continue;
    }
    break;
  }
  return { titulo: palabras.join(" "), due_date, priority, plan_hora, ...(rango ? { rango } : {}) };
}

const MESES_NOMBRES: Record<string, number> = {
  enero: 1, febrero: 2, marzo: 3, abril: 4, mayo: 5, junio: 6, julio: 7, agosto: 8,
  septiembre: 9, setiembre: 9, octubre: 10, noviembre: 11, diciembre: 12,
};

/** El próximo día `n` de un mes desde hoy (este mes si todavía no pasó). */
function proximoDiaDelMes(n: number, hoy: string): string | null {
  let anio = Number(hoy.slice(0, 4));
  let mes = Number(hoy.slice(5, 7));
  for (let i = 0; i < 3; i++) {
    const f = fechaValida(anio, mes, n);
    if (f && f >= hoy) return f;
    mes = mes === 12 ? 1 : mes + 1;
    if (mes === 1) anio++;
  }
  return null;
}

/**
 * Varios días al final de las palabras («del 10 al 12», «del 30 de noviembre
 * al 2 de diciembre», «del vie al dom»), y cuántas palabras ocupa. Dos números
 * solos necesitan «del» delante: «capítulos 3 al 5» no es un rango de días.
 */
function leerRango(palabras: string[], hoy: string): { desde: string; hasta: string; palabras: number } | null {
  let i = palabras.length - 1;
  const tomarMes = (): number | null => {
    if (i >= 1 && palabras[i] in MESES_NOMBRES && palabras[i - 1] === "de") {
      const mes = MESES_NOMBRES[palabras[i]];
      i -= 2;
      return mes;
    }
    return null;
  };
  const mesHasta = tomarMes();
  const b = palabras[i--];
  if (palabras[i] !== "al") return null;
  i--;
  const mesDesde = tomarMes();
  const a = palabras[i--];
  if (a === undefined || b === undefined) return null;
  const conDel = palabras[i] === "del" || palabras[i] === "de";
  if (conDel) i--;
  const numero = (x: string) => (/^\d{1,2}$/.test(x) ? Number(x) : null);
  const na = numero(a);
  const nb = numero(b);
  if (na !== null && nb !== null && !conDel && mesDesde === null && mesHasta === null) return null;

  // El último día: con mes, este año o el que viene; sin mes, el próximo con ese número.
  let hasta: string | null;
  if (nb !== null) {
    const mes = mesHasta ?? mesDesde;
    if (mes !== null) {
      const anio = Number(hoy.slice(0, 4));
      const esteAnio = fechaValida(anio, mes, nb);
      hasta = esteAnio && esteAnio >= hoy ? esteAnio : fechaValida(anio + 1, mes, nb);
    } else hasta = proximoDiaDelMes(nb, hoy);
  } else hasta = leerFecha(b, hoy);
  if (!hasta) return null;

  // El primero: un número va en el mes del último (o en el anterior si es más grande).
  let desde: string | null;
  if (na !== null) {
    let anio = Number(hasta.slice(0, 4));
    let mes = mesDesde ?? Number(hasta.slice(5, 7));
    if (mesDesde !== null) {
      if (mesDesde > Number(hasta.slice(5, 7))) anio--;
    } else if (na > Number(hasta.slice(8))) {
      mes = mes === 1 ? 12 : mes - 1;
      if (mes === 12) anio--;
    }
    desde = fechaValida(anio, mes, na);
  } else desde = leerFecha(a, hoy);
  if (!desde) return null;

  // «del vie al lun»: el lunes que viene después del viernes.
  if (a in DIAS && b in DIAS && hasta <= desde) hasta = sumarDias(hasta, 7);
  if (hasta <= desde || diferenciaDias(desde, hasta) > 366) return null;
  return { desde, hasta, palabras: palabras.length - 1 - i };
}

/**
 * La hora al final de las palabras, y cuántas palabras ocupa. Un número solo
 * («10») es hora únicamente después de «a las» o «a la», para no confundirlo
 * con una cantidad («Comprar huevos 12»). Con dos puntos o «hs» no hay duda.
 */
type HoraLeida = { hora: string; palabras: number };

function leerHora(palabras: string[]): HoraLeida | null {
  const ultima = palabras[palabras.length - 1];
  const m = /^([01]?\d|2[0-3])(?::([0-5]\d))?(hs?)?$/.exec(ultima);
  if (!m) return null;
  const hora = `${m[1].padStart(2, "0")}:${m[2] ?? "00"}`;
  const anterior = (n: number) => palabras[palabras.length - 1 - n];
  const conArticulo = (anterior(1) === "las" || anterior(1) === "la") && anterior(2) === "a";
  if (m[2] || m[3]) {
    // "15:30", "a las 15:30", "de las 15hs".
    if (conArticulo) return { hora, palabras: 3 };
    if (anterior(1) === "las" && anterior(2) === "de") return { hora, palabras: 3 };
    return { hora, palabras: 1 };
  }
  return conArticulo ? { hora, palabras: 3 } : null;
}

function leerFecha(palabra: string, hoy: string): string | null {
  if (palabra === "hoy") return hoy;
  if (palabra === "manana") return sumarDias(hoy, 1);
  if (palabra in DIAS) {
    // El próximo día con ese nombre; si es hoy, el de la semana que viene.
    const faltan = (DIAS[palabra] - diaSemana(hoy) + 7) % 7 || 7;
    return sumarDias(hoy, faltan);
  }
  const m = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?$/.exec(palabra);
  if (!m) return null;
  const anioHoy = Number(hoy.slice(0, 4));
  if (m[3]) return fechaValida(Number(m[3]), Number(m[2]), Number(m[1]));
  // Sin año: este año, o el que viene si esa fecha ya pasó.
  const esteAnio = fechaValida(anioHoy, Number(m[2]), Number(m[1]));
  if (esteAnio && esteAnio >= hoy) return esteAnio;
  return fechaValida(anioHoy + 1, Number(m[2]), Number(m[1])) ?? esteAnio;
}
