import { describe, expect, it } from "vitest";
import {
  diaSemana, diferenciaDias, domingoDe, etiquetaFecha, etiquetaRango, fechaEnZona, fechaValida,
  grillaMes, lunesDe, sumarDias,
} from "@/lib/datos/fechas";
import { closestCorners, type CollisionDetection } from "@dnd-kit/core";
import { dondeCae } from "@/lib/datos/arrastre";
import { caeEnDia, diaDeTarea, diasDeTarea, eventoTerminado, llamadasDelDia, tareasDelDia, type RutinaConId, type SesionDelDia } from "@/lib/datos/dia";
import { ordenEnPosicion, ordenEntre } from "@/lib/datos/orden";
import { parsearTarea } from "@/lib/datos/parsear-tarea";
import {
  describirRegla, escribirRegla, filaSiguiente, leerRegla, primeraFecha, proximaFecha, proximasFechas, type Regla, type TareaRepetible,
} from "@/lib/datos/repetir";
import type { Tarea } from "@/lib/datos/tipos";

describe("fechas", () => {
  it("el día depende de la zona del perfil, no de UTC", () => {
    // 02:30 UTC del 11 todavía es el 10 en Montevideo (UTC-3) y ya es el 11 en Madrid.
    const instante = new Date("2026-11-11T02:30:00Z");
    expect(fechaEnZona(instante, "America/Montevideo")).toBe("2026-11-10");
    expect(fechaEnZona(instante, "Europe/Madrid")).toBe("2026-11-11");
  });

  it("una zona inválida no rompe", () => {
    expect(fechaEnZona(new Date(), "No/Existe")).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("suma días cruzando mes, año y febrero bisiesto", () => {
    expect(sumarDias("2026-11-30", 1)).toBe("2026-12-01");
    expect(sumarDias("2026-12-31", 1)).toBe("2027-01-01");
    expect(sumarDias("2028-02-28", 1)).toBe("2028-02-29");
    expect(sumarDias("2026-03-01", -1)).toBe("2026-02-28");
    expect(diferenciaDias("2026-11-10", "2026-11-17")).toBe(7);
    expect(diferenciaDias("2026-11-10", "2026-11-08")).toBe(-2);
  });

  it("la semana va de lunes a domingo", () => {
    expect(diaSemana("2026-11-10")).toBe(2); // martes
    expect(lunesDe("2026-11-10")).toBe("2026-11-09");
    expect(domingoDe("2026-11-10")).toBe("2026-11-15");
    expect(lunesDe("2026-11-15")).toBe("2026-11-09"); // el domingo cierra la semana
    expect(lunesDe("2026-11-09")).toBe("2026-11-09");
  });

  it("etiquetas de fecha", () => {
    const hoy = "2026-11-10";
    expect(etiquetaFecha("2026-11-10", hoy)).toBe("Hoy");
    expect(etiquetaFecha("2026-11-11", hoy)).toBe("Mañana");
    expect(etiquetaFecha("2026-11-09", hoy)).toBe("Ayer");
    expect(etiquetaFecha("2026-11-13", hoy)).toBe("vie 13");
    expect(etiquetaFecha("2026-12-24", hoy)).toBe("24 dic");
    expect(etiquetaFecha("2027-01-05", hoy)).toBe("5 ene 2027");
    expect(etiquetaFecha("2026-11-02", hoy)).toBe("2 nov");
  });

  it("la grilla del mes tiene 42 días, empieza en lunes y contiene el mes entero", () => {
    const g = grillaMes(2026, 11);
    expect(g).toHaveLength(42);
    expect(g[0]).toBe("2026-10-26");
    expect(diaSemana(g[0])).toBe(1);
    expect(g).toContain("2026-11-01");
    expect(g).toContain("2026-11-30");
  });

  it("rechaza fechas que no existen", () => {
    expect(fechaValida(2026, 2, 31)).toBeNull();
    expect(fechaValida(2028, 2, 29)).toBe("2028-02-29");
  });
});

describe("orden", () => {
  it("punto medio entre vecinos, y extremos", () => {
    expect(ordenEntre(1, 2)).toBe(1.5);
    expect(ordenEntre(null, 5)).toBe(4);
    expect(ordenEntre(5, null)).toBe(6);
  });

  it("inserta en una posición sin contar al propio elemento", () => {
    const lista = [
      { id: "a", sort_order: 1 }, { id: "b", sort_order: 2 }, { id: "c", sort_order: 3 },
    ];
    expect(ordenEnPosicion(lista, "x", 0)).toBe(0);
    expect(ordenEnPosicion(lista, "x", 1)).toBe(1.5);
    expect(ordenEnPosicion(lista, "x", 99)).toBe(4);
    // Mover "a" al final: queda después de "c".
    expect(ordenEnPosicion(lista, "a", 2)).toBe(4);
    // Mover "c" al medio: entre "a" y "b".
    expect(ordenEnPosicion(lista, "c", 1)).toBe(1.5);
  });
});

describe("alta de tarea en una línea", () => {
  const hoy = "2026-11-10"; // martes

  it("sin marcas, todo es título", () => {
    expect(parsearTarea("  Comprar pintura  ", hoy)).toEqual({
      titulo: "Comprar pintura", due_date: null, priority: null, plan_hora: null,
    });
  });

  it("lee fecha y prioridad al final, en cualquier orden", () => {
    expect(parsearTarea("Pintar el cuarto vie p1", hoy)).toEqual({
      titulo: "Pintar el cuarto", due_date: "2026-11-13", priority: 1, plan_hora: null,
    });
    expect(parsearTarea("Pintar el cuarto P3 mañana", hoy)).toEqual({
      titulo: "Pintar el cuarto", due_date: "2026-11-11", priority: 3, plan_hora: null,
    });
  });

  it("no se come palabras del medio del título", () => {
    expect(parsearTarea("Preparar la reunión de mañana con Ana", hoy).titulo).toBe(
      "Preparar la reunión de mañana con Ana",
    );
    expect(parsearTarea("Preparar la reunión de mañana con Ana", hoy).due_date).toBeNull();
  });

  it("el día de la semana es el próximo, nunca hoy", () => {
    expect(parsearTarea("Gimnasio martes", hoy).due_date).toBe("2026-11-17");
    expect(parsearTarea("Gimnasio miércoles", hoy).due_date).toBe("2026-11-11");
    expect(parsearTarea("Gimnasio sáb", hoy).due_date).toBe("2026-11-14");
  });

  it("fechas con barra: este año, o el que viene si ya pasó", () => {
    expect(parsearTarea("Renovar cédula 14/11", hoy).due_date).toBe("2026-11-14");
    expect(parsearTarea("Renovar cédula 5/3", hoy).due_date).toBe("2027-03-05");
    expect(parsearTarea("Renovar cédula 5/3/2028", hoy).due_date).toBe("2028-03-05");
  });

  it("una fecha imposible queda en el título", () => {
    expect(parsearTarea("Algo 31/2", hoy)).toEqual({ titulo: "Algo 31/2", due_date: null, priority: null, plan_hora: null });
  });

  it("lee varios días: del 10 al 12, con mes, con días de la semana o con barra", () => {
    expect(parsearTarea("Viaje a Rocha del 12 al 14", hoy)).toEqual({
      titulo: "Viaje a Rocha", due_date: null, priority: null, plan_hora: null, rango: { desde: "2026-11-12", hasta: "2026-11-14" },
    });
    // El 30 ya pasó en el mes del 2: es el 30 de noviembre.
    expect(parsearTarea("Congreso del 30 al 2", hoy).rango).toEqual({ desde: "2026-11-30", hasta: "2026-12-02" });
    // Un número que ya pasó este mes es del que viene.
    expect(parsearTarea("Vacaciones del 3 al 9", hoy).rango).toEqual({ desde: "2026-12-03", hasta: "2026-12-09" });
    expect(parsearTarea("Vacaciones del 28 de diciembre al 3 de enero", hoy).rango).toEqual({ desde: "2026-12-28", hasta: "2027-01-03" });
    expect(parsearTarea("Feria del 10 al 12 de diciembre", hoy).rango).toEqual({ desde: "2026-12-10", hasta: "2026-12-12" });
    expect(parsearTarea("Campamento del vie al dom", hoy).rango).toEqual({ desde: "2026-11-13", hasta: "2026-11-15" });
    expect(parsearTarea("Mudanza de hoy al jueves", hoy).rango).toEqual({ desde: "2026-11-10", hasta: "2026-11-12" });
    expect(parsearTarea("Curso 14/12 al 16/12 p2", hoy)).toMatchObject({ titulo: "Curso", priority: 2, rango: { desde: "2026-12-14", hasta: "2026-12-16" } });
  });

  it("lee que se repite: todos los días, cada N días, días de la semana, meses y años", () => {
    expect(parsearTarea("Revisar la kombucha cada 3 días", hoy)).toEqual({
      titulo: "Revisar la kombucha", due_date: null, priority: null, plan_hora: null, repetir: "cada:3",
    });
    expect(parsearTarea("Meditar todos los días", hoy).repetir).toBe("cada:1");
    expect(parsearTarea("Meditar cada día", hoy).repetir).toBe("cada:1");
    expect(parsearTarea("Calistenia todos los lunes", hoy)).toMatchObject({ titulo: "Calistenia", repetir: "semanal:1", due_date: null });
    expect(parsearTarea("Calistenia todos los lun, mié y vie a las 7", hoy)).toMatchObject({
      titulo: "Calistenia", repetir: "semanal:1,3,5", plan_hora: "07:00",
    });
    expect(parsearTarea("Inglés todos los martes y jueves p2", hoy)).toMatchObject({ titulo: "Inglés", repetir: "semanal:2,4", priority: 2 });
    expect(parsearTarea("Alquiler auto todos los meses el 2", hoy).repetir).toBe("mensual:2");
    expect(parsearTarea("Pagar la tarjeta todos los meses", hoy).repetir).toBe("mensual:10");
    expect(parsearTarea("Renovar el dominio todos los años", hoy).repetir).toBe("anual:11-10");
    // Sin «todos los», un día de la semana sigue siendo una fecha.
    expect(parsearTarea("Gimnasio lunes", hoy)).toMatchObject({ due_date: "2026-11-16" });
    expect(parsearTarea("Gimnasio lunes", hoy).repetir).toBeUndefined();
    expect(parsearTarea("Algo cada 0 días", hoy).repetir).toBeUndefined();
  });

  it("dos números sin «del» no son días, y un rango imposible queda en el título", () => {
    expect(parsearTarea("Leer capítulos 3 al 5", hoy)).toEqual({ titulo: "Leer capítulos 3 al 5", due_date: null, priority: null, plan_hora: null });
    expect(parsearTarea("Viaje del 14 al 14", hoy).rango).toBeUndefined();
    expect(parsearTarea("Algo del 30 al 31 de febrero", hoy).rango).toBeUndefined();
  });

  it("lee la hora en que la vas a hacer", () => {
    expect(parsearTarea("Llamar al electricista mañana a las 10", hoy)).toEqual({
      titulo: "Llamar al electricista", due_date: "2026-11-11", priority: null, plan_hora: "10:00",
    });
    expect(parsearTarea("Pagar la luz 18:30", hoy)).toMatchObject({ titulo: "Pagar la luz", plan_hora: "18:30" });
    expect(parsearTarea("Gimnasio 7hs p2", hoy)).toMatchObject({ titulo: "Gimnasio", plan_hora: "07:00", priority: 2 });
    expect(parsearTarea("Reunión con Ana de las 9:15 vie", hoy)).toMatchObject({
      titulo: "Reunión con Ana", plan_hora: "09:15", due_date: "2026-11-13",
    });
    expect(parsearTarea("Dentista a la 1", hoy)).toMatchObject({ titulo: "Dentista", plan_hora: "01:00" });
  });

  it("un número solo no es hora, salvo después de «a las»", () => {
    expect(parsearTarea("Comprar huevos 12", hoy)).toMatchObject({ titulo: "Comprar huevos 12", plan_hora: null });
    expect(parsearTarea("Repasar la clase de las 10", hoy)).toMatchObject({ titulo: "Repasar la clase de las 10", plan_hora: null });
    expect(parsearTarea("Algo 25:00", hoy)).toMatchObject({ titulo: "Algo 25:00", plan_hora: null });
    expect(parsearTarea("a las 10", hoy)).toMatchObject({ titulo: "a las 10", plan_hora: null });
  });

  it("una sola palabra nunca se interpreta como marca", () => {
    expect(parsearTarea("mañana", hoy)).toEqual({ titulo: "mañana", due_date: null, priority: null, plan_hora: null });
  });
});

describe("un día de la tira de Hoy", () => {
  const ZONA = "America/Montevideo";
  const HOY = "2026-11-26"; // jueves
  const tarea = (t: Partial<Tarea> & { id: string }): Tarea =>
    ({
      title: t.id,
      status: "pendiente",
      due_date: null,
      plan_fecha: null,
      plan_hora: null,
      plan_hasta: null,
      es_evento: false,
      completed_at: null,
      ...t,
    }) as Tarea;

  it("cada tarea cae el día que la hacés; si no lo elegiste, el de su fecha límite", () => {
    const tareas = [
      tarea({ id: "vence-vie", due_date: "2026-11-27" }),
      tarea({ id: "hago-mie-vence-vie", plan_fecha: "2026-11-25", due_date: "2026-11-27" }),
      tarea({ id: "sin-fecha" }),
    ];
    expect(diaDeTarea(tareas[1])).toBe("2026-11-25");
    expect(tareasDelDia(tareas, "2026-11-27", ZONA, HOY).pendientes.map((t) => t.id)).toEqual(["vence-vie"]);
    expect(tareasDelDia(tareas, "2026-11-25", ZONA, HOY).pendientes.map((t) => t.id)).toEqual(["hago-mie-vence-vie"]);
  });

  it("lo hecho cuenta el día en que se hizo, en la zona del perfil", () => {
    const tareas = [
      // 01:30 UTC del 25 todavía es el 24 en Montevideo.
      tarea({ id: "noche", status: "hecha", completed_at: "2026-11-25T01:30:00Z", due_date: "2026-11-25" }),
      tarea({ id: "tarde", status: "hecha", completed_at: "2026-11-25T18:00:00Z" }),
    ];
    expect(tareasDelDia(tareas, "2026-11-24", ZONA, HOY).hechas.map((t) => t.id)).toEqual(["noche"]);
    expect(tareasDelDia(tareas, "2026-11-25", ZONA, HOY).hechas.map((t) => t.id)).toEqual(["tarde"]);
    // Hecha, ya no está pendiente en su fecha límite.
    expect(tareasDelDia(tareas, "2026-11-25", ZONA, HOY).pendientes).toEqual([]);
  });

  it("una tarea de varios días cae en cada uno de sus días", () => {
    const viaje = tarea({ id: "viaje", plan_fecha: "2026-11-27", plan_hasta: "2026-11-29" });
    expect(["2026-11-26", "2026-11-27", "2026-11-28", "2026-11-29", "2026-11-30"].map((d) => caeEnDia(viaje, d))).toEqual([
      false, true, true, true, false,
    ]);
    expect(tareasDelDia([viaje], "2026-11-28", ZONA, HOY).pendientes.map((t) => t.id)).toEqual(["viaje"]);
    // Para marcar la tira: solo los días que entran en la semana.
    expect(diasDeTarea(viaje, "2026-11-23", "2026-11-28")).toEqual(["2026-11-27", "2026-11-28"]);
    expect(diasDeTarea(tarea({ id: "x", due_date: "2026-11-25" }), "2026-11-23", "2026-11-29")).toEqual(["2026-11-25"]);
  });

  it("un evento que terminó no queda pendiente; una tarea de varios días sí", () => {
    const viaje = tarea({ id: "viaje", plan_fecha: "2026-11-20", plan_hasta: "2026-11-22", es_evento: true });
    const pintar = tarea({ id: "pintar", plan_fecha: "2026-11-20", plan_hasta: "2026-11-22" });
    expect(eventoTerminado(viaje, "2026-11-22")).toBe(false);
    expect(eventoTerminado(viaje, "2026-11-23")).toBe(true);
    expect(eventoTerminado(pintar, "2026-11-23")).toBe(false);
    expect(eventoTerminado({ ...viaje, status: "hecha" }, "2026-11-23")).toBe(false);
    expect(tareasDelDia([viaje, pintar], "2026-11-21", ZONA, HOY).pendientes.map((t) => t.id)).toEqual(["pintar"]);
  });

  it("el rango se lee como «Día 2 de 3»", () => {
    expect(etiquetaRango("2026-11-26", "2026-11-28", "09:00:00", "2026-11-26")).toBe("Día 1 de 3 · 09:00");
    expect(etiquetaRango("2026-11-26", "2026-11-28", "09:00:00", "2026-11-27")).toBe("Día 2 de 3");
    expect(etiquetaRango("2026-11-27", "2026-11-29", null, "2026-11-26")).toBe("Mañana → dom 29");
    expect(etiquetaRango("2026-11-20", "2026-11-22", null, "2026-11-26")).toBe("Hasta 22 nov");
  });

  const rutina: RutinaConId = { id: "r1", weekdays: [1, 2, 3, 4, 5], local_time: "16:30:00", focus: "Repaso", active: true };

  it("un día que viene muestra las llamadas que van a salir de las rutinas", () => {
    expect(llamadasDelDia([], [rutina], "2026-11-27", HOY, ZONA)).toEqual([
      { id: null, hora: "16:30", foco: "Repaso", estado: "programada" },
    ]);
    // El sábado la rutina no llama, y una rutina apagada tampoco.
    expect(llamadasDelDia([], [rutina], "2026-11-28", HOY, ZONA)).toEqual([]);
    expect(llamadasDelDia([], [{ ...rutina, active: false }], "2026-11-27", HOY, ZONA)).toEqual([]);
  });

  it("un día que pasó muestra solo las llamadas que existieron, con cómo terminaron", () => {
    const sesiones: SesionDelDia[] = [
      { id: "s1", status: "perdida", scheduled_at: "2026-11-24T19:30:00Z", focus: "Repaso", routine_id: "r1" },
      { id: "s2", status: "reprogramada", scheduled_at: "2026-11-24T19:00:00Z", focus: null, routine_id: "r1" },
      { id: "s3", status: "completada", scheduled_at: "2026-11-25T19:30:00Z", focus: null, routine_id: "r1" },
    ];
    // 19:30 UTC son las 16:30 en Montevideo. La reprogramada no se cuenta: reaparece en su horario nuevo.
    expect(llamadasDelDia(sesiones, [rutina], "2026-11-24", HOY, ZONA)).toEqual([
      { id: "s1", hora: "16:30", foco: "Repaso", estado: "perdida" },
    ]);
    expect(llamadasDelDia(sesiones, [rutina], "2026-11-25", HOY, ZONA)[0]?.estado).toBe("hecha");
  });

  it("si la llamada de una rutina ya existe ese día, no se repite", () => {
    const sesiones: SesionDelDia[] = [
      { id: "s4", status: "programada", scheduled_at: "2026-11-27T21:00:00Z", focus: "Repaso", routine_id: "r1" },
    ];
    expect(llamadasDelDia(sesiones, [rutina], "2026-11-27", HOY, ZONA)).toEqual([
      { id: "s4", hora: "18:00", foco: "Repaso", estado: "programada" },
    ]);
  });
});

describe("dónde cae una tarjeta del Tablero", () => {
  type Args = Parameters<CollisionDetection>[0];
  const rect = (left: number, top: number, width: number, height: number) =>
    ({ left, top, width, height, right: left + width, bottom: top + height });
  // Dos columnas estiradas al alto de la más larga (20 tarjetas), con la de la izquierda llena.
  const rects = new Map<string, ReturnType<typeof rect>>([
    ["pendiente", rect(0, 0, 300, 1700)],
    ["en_curso", rect(312, 0, 300, 1700)],
  ]);
  for (let i = 0; i < 20; i++) rects.set(`t${i}`, rect(8, 8 + i * 84, 284, 76));
  const args = (puntero: { x: number; y: number } | null, arrastrada = rect(320, 10, 284, 76)): Args =>
    ({
      active: { id: "t0" },
      collisionRect: arrastrada,
      droppableRects: rects,
      droppableContainers: [...rects.keys()].map((id) => ({ id })),
      pointerCoordinates: puntero,
    }) as unknown as Args;
  const cae = dondeCae(["pendiente", "en_curso", "bloqueada", "hecha"]);

  it("soltada arriba de una columna vacía y larga, cae en esa columna (antes volvía a su lugar)", () => {
    // Lo que pasaba: por las esquinas de abajo, la columna vacía quedaba «lejos» y ganaba una tarjeta de Pendiente.
    expect(String(closestCorners(args({ x: 460, y: 48 }))[0]?.id)).toMatch(/^t/);
    expect(cae(args({ x: 460, y: 48 })).map((c) => c.id)).toEqual(["en_curso"]);
  });

  it("sobre una tarjeta cae en la tarjeta, no en su columna", () => {
    expect(cae(args({ x: 150, y: 8 + 3 * 84 + 30 })).map((c) => c.id)).toEqual(["t3"]);
  });

  it("fuera de todas las columnas no cae en ninguna", () => {
    expect(cae(args({ x: 900, y: 40 }))).toEqual([]);
  });

  it("con el teclado (sin puntero) sigue la esquina más cercana", () => {
    expect(cae(args(null)).length).toBeGreaterThan(0);
  });
});

describe("tareas que se repiten", () => {
  it("lee y escribe la regla, y rechaza lo que no es válido", () => {
    expect(leerRegla("cada:3")).toEqual({ tipo: "cada", dias: 3 });
    expect(leerRegla("semanal:5,1,3,1")).toEqual({ tipo: "semanal", dias: [1, 3, 5] });
    expect(leerRegla("mensual:31")).toEqual({ tipo: "mensual", dia: 31 });
    expect(leerRegla("anual:02-29")).toEqual({ tipo: "anual", mes: 2, dia: 29 });
    for (const malo of ["cada:0", "cada:366", "cada:3x", "semanal:7", "semanal:", "mensual:32", "mensual:0", "anual:02-30", "anual:13-01", "x", "", null]) {
      expect(leerRegla(malo)).toBeNull();
    }
    expect(escribirRegla({ tipo: "semanal", dias: [5, 1, 3] })).toBe("semanal:1,3,5");
    expect(escribirRegla({ tipo: "anual", mes: 1, dia: 5 })).toBe("anual:01-05");
  });

  it("se describe para la persona", () => {
    expect(describirRegla({ tipo: "cada", dias: 1 })).toBe("Todos los días");
    expect(describirRegla({ tipo: "cada", dias: 3 })).toBe("Cada 3 días");
    expect(describirRegla({ tipo: "semanal", dias: [0, 1, 3] })).toBe("Lun, mié y dom");
    expect(describirRegla({ tipo: "semanal", dias: [4] })).toBe("Todos los jueves");
    expect(describirRegla({ tipo: "mensual", dia: 2 })).toBe("Todos los meses el 2");
    expect(describirRegla({ tipo: "anual", mes: 12, dia: 25 })).toBe("Todos los años el 25 de dic");
  });

  const hoy = "2026-12-18"; // viernes

  it("«cada N días» cuenta desde el día en que se tildó", () => {
    expect(proximaFecha({ tipo: "cada", dias: 3 }, "2026-12-16", hoy, "2026-12-18")).toBe("2026-12-21");
  });

  it("los días de la semana: el siguiente después de la fecha que tenía, o desde hoy si ya pasó", () => {
    const lmv: Regla = { tipo: "semanal", dias: [1, 3, 5] };
    // Tenía el miércoles 16 y se tildó el miércoles: la siguiente es el viernes 18.
    expect(proximaFecha(lmv, "2026-12-16", "2026-12-16", "2026-12-16")).toBe("2026-12-18");
    // Tenía el lunes 7 y se tildó hoy (viernes 18): no se acumulan atrasadas, toca hoy.
    expect(proximaFecha(lmv, "2026-12-07", hoy, hoy)).toBe("2026-12-18");
  });

  it("todos los meses: el mismo día del mes siguiente, y el 31 cae en el último día de los meses cortos", () => {
    expect(proximaFecha({ tipo: "mensual", dia: 2 }, "2026-12-02", hoy, hoy)).toBe("2027-01-02");
    expect(proximaFecha({ tipo: "mensual", dia: 31 }, "2027-01-31", "2027-01-31", "2027-01-31")).toBe("2027-02-28");
    expect(proximaFecha({ tipo: "mensual", dia: 31 }, "2027-02-28", "2027-02-28", "2027-02-28")).toBe("2027-03-31");
    // Atrasada de meses: la próxima desde hoy.
    expect(proximaFecha({ tipo: "mensual", dia: 2 }, "2026-09-02", hoy, hoy)).toBe("2027-01-02");
  });

  it("todos los años, con el 29 de febrero en los años que no lo tienen", () => {
    expect(proximaFecha({ tipo: "anual", mes: 12, dia: 25 }, "2026-12-25", "2026-12-25", "2026-12-25")).toBe("2027-12-25");
    expect(proximaFecha({ tipo: "anual", mes: 2, dia: 29 }, "2028-02-29", "2028-02-29", "2028-02-29")).toBe("2029-02-28");
  });

  it("el anticipo del Calendario lista las que vienen", () => {
    expect(proximasFechas({ tipo: "mensual", dia: 2 }, "2026-12-02", "2027-03-31")).toEqual(["2027-01-02", "2027-02-02", "2027-03-02"]);
    expect(proximasFechas({ tipo: "cada", dias: 10 }, "2026-12-18", "2027-01-10")).toEqual(["2026-12-28", "2027-01-07"]);
    expect(proximasFechas({ tipo: "semanal", dias: [1] }, "2026-12-14", "2027-01-04")).toEqual(["2026-12-21", "2026-12-28", "2027-01-04"]);
  });

  const base: TareaRepetible = {
    id: "t1", project_id: "p", parent_id: null, title: "Alquiler auto", description: null, priority: 2, effort_minutes: null,
    due_date: null, due_set_by: null, plan_fecha: null, plan_hora: null, plan_hasta: null, es_evento: false, repetir: "mensual:2",
  };

  it("la siguiente corre todas las fechas lo mismo y apunta a la anterior", () => {
    const conPlan = { ...base, plan_fecha: "2026-12-01", plan_hora: "09:00:00", due_date: "2026-12-02", due_set_by: "usuario" as const };
    expect(filaSiguiente({ ...conPlan, repetir: "semanal:2" }, hoy, hoy)).toMatchObject({
      // El ancla es el día en que la hacés (martes 1): la siguiente es el martes 22; todo se corre 21 días.
      plan_fecha: "2026-12-22", plan_hora: "09:00:00", due_date: "2026-12-23", repetir: "semanal:2", repite_desde: "t1",
    });
    expect(filaSiguiente({ ...base, due_date: "2026-12-02" }, hoy, hoy)).toMatchObject({ due_date: "2027-01-02", plan_fecha: null });
    // Un viaje de tres días que se repite cada año sigue durando tres días.
    expect(filaSiguiente({ ...base, plan_fecha: "2026-12-26", plan_hasta: "2026-12-28", es_evento: true, repetir: "anual:12-26" }, "2026-12-29", "2026-12-29"))
      .toMatchObject({ plan_fecha: "2027-12-26", plan_hasta: "2027-12-28", es_evento: true });
    // Sin fechas, pasa a vencer el día que toca.
    expect(filaSiguiente({ ...base, repetir: "cada:3" }, hoy, hoy)).toMatchObject({ due_date: "2026-12-21", due_set_by: "usuario" });
    // Las subtareas y las que no se repiten no tienen siguiente.
    expect(filaSiguiente({ ...base, parent_id: "x" }, hoy, hoy)).toBeNull();
    expect(filaSiguiente({ ...base, repetir: null }, hoy, hoy)).toBeNull();
  });

  it("la primera fecha al empezar a repetir una sin fecha", () => {
    expect(primeraFecha({ tipo: "semanal", dias: [5] }, hoy)).toBe(hoy);
    expect(primeraFecha({ tipo: "semanal", dias: [1] }, hoy)).toBe("2026-12-21");
    expect(primeraFecha({ tipo: "mensual", dia: 2 }, hoy)).toBe("2027-01-02");
    expect(primeraFecha({ tipo: "cada", dias: 3 }, hoy)).toBe(hoy);
  });
});
