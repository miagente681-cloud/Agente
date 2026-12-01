import { describe, expect, it } from "vitest";
import { hashDeClave, leerClave, nuevaClave } from "@/lib/widget/clave";
import { guionScriptable } from "@/lib/widget/guion";
import { armarResumen, type ResumenWidget, type TareaParaResumen } from "@/lib/widget/resumen";

describe("clave del widget", () => {
  it("es larga, al azar, y se lee solo de «Authorization: Bearer»", () => {
    const clave = nuevaClave();
    expect(clave).toMatch(/^mag_[A-Za-z0-9_-]{43}$/);
    expect(nuevaClave()).not.toBe(clave);
    expect(leerClave(`Bearer ${clave}`)).toBe(clave);
    expect(leerClave(`bearer  ${clave}`)).toBe(clave);
    expect(leerClave(clave)).toBeNull();
    expect(leerClave("Bearer mag_corta")).toBeNull();
    expect(leerClave(`Bearer ${clave}x`)).toBeNull();
    expect(leerClave(null)).toBeNull();
  });

  it("se guarda como SHA-256", () => {
    const clave = nuevaClave();
    expect(hashDeClave(clave)).toMatch(/^[0-9a-f]{64}$/);
    expect(hashDeClave(clave)).toBe(hashDeClave(clave));
    expect(hashDeClave(clave)).not.toBe(hashDeClave(nuevaClave()));
  });
});

describe("resumen del widget", () => {
  const ZONA = "America/Montevideo";
  // 12:00 del lunes 30 de noviembre en Montevideo.
  const AHORA = new Date("2026-11-30T15:00:00Z");
  const tarea = (t: Partial<TareaParaResumen> & { title: string }): TareaParaResumen => ({
    status: "pendiente",
    priority: 2,
    due_date: null,
    plan_fecha: null,
    plan_hora: null,
    sort_order: 0,
    completed_at: null,
    plan_hasta: null,
    es_evento: false,
    proyecto: "Facultad",
    ...t,
  });

  it("arma la agenda de hoy: primero lo que tiene hora, por hora, y lo vencido aparte", () => {
    const r = armarResumen({
      tareas: [
        tarea({ title: "Vence hoy", due_date: "2026-11-30", priority: 1 }),
        tarea({ title: "A las 15", plan_fecha: "2026-11-30", plan_hora: "15:00:00", priority: 3 }),
        tarea({ title: "A las 9", plan_fecha: "2026-11-30", plan_hora: "09:00:00", priority: 3 }),
        tarea({ title: "Vencida hace días", due_date: "2026-11-23", proyecto: "Kombucha" }),
        tarea({ title: "Vencida ayer", due_date: "2026-11-29" }),
        tarea({ title: "Mañana", due_date: "2026-12-01" }),
        tarea({ title: "Hecha hoy", status: "hecha", due_date: "2026-11-30", completed_at: "2026-11-30T13:00:00Z" }),
        tarea({ title: "Hecha ayer", status: "hecha", completed_at: "2026-11-30T01:00:00Z" }), // 22:00 del 29 en Montevideo
      ],
      zona: ZONA,
      ahora: AHORA,
    });
    expect([r.dia, r.mes]).toEqual(["Lunes 30", "de noviembre"]);
    expect(r.tareas).toEqual([
      { titulo: "A las 9", proyecto: "Facultad", hora: "09:00" },
      { titulo: "A las 15", proyecto: "Facultad", hora: "15:00" },
      { titulo: "Vence hoy", proyecto: "Facultad", hora: null },
    ]);
    // La más vieja primero; la de ayer dice «Ayer».
    expect(r.vencidas).toEqual([
      { titulo: "Vencida hace días", proyecto: "Kombucha", fecha: "23 nov" },
      { titulo: "Vencida ayer", proyecto: "Facultad", fecha: "Ayer" },
    ]);
    expect([r.paraHoy, r.totalVencidas, r.hechasHoy]).toEqual([3, 2, 1]);
    // A las 12 ya pasó la de las 9: lo próximo es la de las 15.
    expect(r.siguiente).toEqual({ titulo: "A las 15", hora: "15:00" });
  });

  it("una tarea de varios días está en hoy mientras dura; un evento terminado, no", () => {
    const r = armarResumen({
      tareas: [
        tarea({ title: "Pintar la casa", plan_fecha: "2026-11-29", plan_hasta: "2026-12-01" }),
        tarea({ title: "Viaje", plan_fecha: "2026-11-26", plan_hasta: "2026-11-29", es_evento: true }),
        tarea({ title: "Mudanza vieja", plan_fecha: "2026-11-26", plan_hasta: "2026-11-28" }),
      ],
      zona: ZONA,
      ahora: AHORA,
    });
    // El viaje terminó ayer: no aparece. Lo que no se tildó (la mudanza) sigue, como en Hoy.
    expect(r.tareas.map((t) => t.titulo).sort()).toEqual(["Mudanza vieja", "Pintar la casa"]);
  });

  it("sin nada con hora por delante, no hay «lo próximo»", () => {
    const r = armarResumen({
      tareas: [tarea({ title: "A las 9", plan_fecha: "2026-11-30", plan_hora: "09:00:00" }), tarea({ title: "Sin hora", due_date: "2026-11-30" })],
      zona: ZONA,
      ahora: AHORA,
    });
    expect(r.siguiente).toBeNull();
    expect(r.paraHoy).toBe(2);
  });

  it("corta las listas y dice cuántas hay en total", () => {
    const muchas = Array.from({ length: 12 }, (_, i) => tarea({ title: `T${i}`, due_date: "2026-11-30", sort_order: i }));
    const viejas = Array.from({ length: 5 }, (_, i) => tarea({ title: `V${i}`, due_date: "2026-11-2" + i }));
    const r = armarResumen({ tareas: [...muchas, ...viejas], zona: ZONA, ahora: AHORA });
    expect(r.tareas).toHaveLength(8);
    expect(r.paraHoy).toBe(12);
    expect(r.vencidas).toHaveLength(3);
    expect(r.totalVencidas).toBe(5);
  });
});

/**
 * Una imitación estricta de lo que el código del widget usa de Scriptable:
 * si usa una función o una propiedad que no está acá, la prueba falla.
 */
function scriptableFalso(respuesta: { estado: number; cuerpo: unknown } | "sin_red", familia?: string) {
  const estricto = <T extends object>(objeto: T, permitidas: string[]): T =>
    new Proxy(objeto, {
      set(o, clave, valor) {
        if (typeof clave !== "string" || !permitidas.includes(clave)) throw new Error(`Scriptable no tiene «${String(clave)}»`);
        (o as Record<string, unknown>)[clave] = valor;
        return true;
      },
      get(o, clave) {
        if (typeof clave === "string" && !(clave in o) && clave !== "then") throw new Error(`Scriptable no tiene «${clave}»`);
        return (o as Record<string | symbol, unknown>)[clave];
      },
    });

  class Color {
    constructor(
      public hex: string,
      public alfa = 1,
    ) {
      if (!/^#[0-9a-f]{6}$/i.test(hex)) throw new Error(`Color inválido: ${hex}`);
      if (!(alfa >= 0 && alfa <= 1)) throw new Error(`Transparencia inválida: ${alfa}`);
    }
    static dynamic(claro: Color, oscuro: Color) {
      if (!(claro instanceof Color) || !(oscuro instanceof Color)) throw new Error("Color.dynamic espera dos colores");
      return claro;
    }
  }
  class Font {
    constructor(public nombre: string, public tamano: number) {
      if (!(tamano > 0)) throw new Error(`Tamaño de letra inválido: ${tamano}`);
    }
    static systemFont = (n: number) => new Font("sistema", n);
    static mediumSystemFont = (n: number) => new Font("sistema-media", n);
    static semiboldSystemFont = (n: number) => new Font("sistema-seminegrita", n);
    static boldSystemFont = (n: number) => new Font("sistema-negrita", n);
  }
  class Size {
    constructor(public ancho: number, public alto: number) {}
  }
  type Nodo = { texto: string } | Pila | { espacio: number | null };
  const PROPS_TEXTO = ["font", "textColor", "lineLimit", "minimumScaleFactor", "textOpacity"];
  const PROPS_PILA = ["spacing", "size", "backgroundColor", "url", "cornerRadius"];
  class Pila {
    hijos: Nodo[] = [];
    addText(texto: string) {
      if (typeof texto !== "string") throw new Error("addText espera un texto");
      const t = estricto({ texto, font: null, textColor: null, lineLimit: 0, minimumScaleFactor: 1, textOpacity: 1 }, PROPS_TEXTO);
      this.hijos.push(t);
      return t;
    }
    addStack() {
      const p = new Pila();
      this.hijos.push(p);
      return estricto(Object.assign(p, { spacing: 0, size: null, backgroundColor: null, url: null, cornerRadius: 0 }), PROPS_PILA);
    }
    addSpacer(n?: number) {
      this.hijos.push({ espacio: n ?? null });
    }
    layoutHorizontally() {}
    layoutVertically() {}
    topAlignContent() {}
    centerAlignContent() {}
    bottomAlignContent() {}
    setPadding(...lados: number[]) {
      if (lados.length !== 4) throw new Error("setPadding lleva cuatro lados");
    }
    textos(): string[] {
      return this.hijos.flatMap((h) => ("texto" in h ? [h.texto] : h instanceof Pila ? h.textos() : []));
    }
  }
  let mostrado: Pila | null = null;
  const mostrar = (w: Pila) => void (mostrado = w);
  class ListWidget extends Pila {
    backgroundColor = null;
    url = "";
    refreshAfterDate: Date | null = null;
    constructor() {
      super();
      return estricto(this, ["backgroundColor", "url", "refreshAfterDate"]);
    }
    async presentSmall() {
      mostrar(this);
    }
    async presentMedium() {
      mostrar(this);
    }
    async presentLarge() {
      mostrar(this);
    }
  }
  const pedidos: { url: string; headers: Record<string, string> }[] = [];
  class Request {
    headers: Record<string, string> = {};
    timeoutInterval = 60;
    response: { statusCode: number } | null = null;
    constructor(public url: string) {
      pedidos.push(this);
      // «response» la completa Scriptable al cargar; el código del widget solo la lee.
      return estricto(this, ["headers", "timeoutInterval", "response"]);
    }
    async loadJSON() {
      if (respuesta === "sin_red") throw new Error("The Internet connection appears to be offline.");
      this.response = { statusCode: respuesta.estado };
      return respuesta.cuerpo;
    }
  }
  const config = { widgetFamily: familia, runsInWidget: familia !== undefined };
  let puesto: Pila | null = null;
  let completo = false;
  const Script = {
    setWidget: (w: Pila) => void (puesto = w),
    complete: () => void (completo = true),
  };
  return {
    entorno: { ListWidget, Color, Font, Size, Request, config, Script },
    resultado: () => ({ widget: (puesto ?? mostrado) as Pila | null, enWidget: puesto !== null, completo, pedidos }),
  };
}

async function correr(codigo: string, falso: ReturnType<typeof scriptableFalso>) {
  const nombres = Object.keys(falso.entorno);
  const Asincrona = Object.getPrototypeOf(async () => {}).constructor as new (...a: string[]) => (...v: unknown[]) => Promise<void>;
  await new Asincrona(...nombres, codigo)(...Object.values(falso.entorno));
  return falso.resultado();
}

describe("código del widget para Scriptable", () => {
  const CLAVE = nuevaClave();
  const codigo = (acento: { oscuro: string; claro: string } | null = null) =>
    guionScriptable({ direccion: "https://miagente.ejemplo", clave: CLAVE, acento });
  const resumen: ResumenWidget = {
    dia: "Lunes 30",
    mes: "de noviembre",
    vencidas: [{ titulo: "Revisar la kombucha", proyecto: "Kombucha", fecha: "23 nov" }],
    totalVencidas: 1,
    tareas: [
      { titulo: "Defensa del obligatorio", proyecto: "Inteligencia Artificial", hora: "15:00" },
      { titulo: "Estudiar IA", proyecto: "Inteligencia Artificial", hora: null },
      { titulo: "Estudiar Análisis", proyecto: "Análisis de Datos", hora: null },
      { titulo: "Ir a Infinit", proyecto: "Compras mensuales", hora: null },
    ],
    paraHoy: 4,
    siguiente: { titulo: "Defensa del obligatorio", hora: "15:00" },
    hechasHoy: 0,
  };

  it.each([undefined, "small", "medium", "large", "extraLarge", "accessoryRectangular", "accessoryInline", "accessoryCircular"])(
    "anda en el tamaño %s",
    async (familia) => {
      const r = await correr(codigo({ oscuro: "#5b8cff", claro: "#2e5bd9" }), scriptableFalso({ estado: 200, cuerpo: resumen }, familia));
      expect(r.completo).toBe(true);
      expect(r.enWidget).toBe(familia !== undefined);
      expect(r.pedidos).toEqual([
        expect.objectContaining({ url: "https://miagente.ejemplo/api/widget", headers: { Authorization: `Bearer ${CLAVE}` } }),
      ]);
      const textos = r.widget?.textos() ?? [];
      const todo = textos.join(" | ");
      if (familia !== "accessoryCircular") expect(todo).toContain("15:00");
      if (familia === "medium" || familia === undefined) {
        expect(textos).toEqual(expect.arrayContaining(["Lunes 30", "1 vencida", "23 NOV", "Revisar la kombucha", "Estudiar IA", "·"]));
      }
      if (familia === "large" || familia === "extraLarge") {
        expect(textos).toEqual(
          expect.arrayContaining(["Lunes 30", "de noviembre", "VENCIÓ 23 NOV", "Revisar la kombucha", "SIN HORA · 3", "Compras mensuales"]),
        );
      }
      if (familia === "small") expect(textos).toEqual(expect.arrayContaining(["LO PRÓXIMO", "+3 hoy", "1 vencida"]));
    },
  );

  it("sin tareas lo dice, y lo vencido igual se ve", async () => {
    const vacio = { ...resumen, tareas: [], paraHoy: 0, siguiente: null, hechasHoy: 2 };
    const mediano = await correr(codigo(), scriptableFalso({ estado: 200, cuerpo: vacio }, "medium"));
    expect(mediano.widget?.textos()).toEqual(expect.arrayContaining(["Revisar la kombucha"]));
    const chico = await correr(codigo(), scriptableFalso({ estado: 200, cuerpo: vacio }, "small"));
    expect(chico.widget?.textos()).toEqual(expect.arrayContaining(["SE TE VENCIÓ", "Revisar la kombucha"]));
    // Lo vencido que ya se ve arriba no se repite en el pie.
    expect(chico.widget?.textos()).not.toContain("1 vencida");
    const nada = { ...vacio, vencidas: [], totalVencidas: 0 };
    for (const familia of ["small", "medium", "large"]) {
      const r = await correr(codigo(), scriptableFalso({ estado: 200, cuerpo: nada }, familia));
      expect(r.widget?.textos()).toContain("Hiciste todo lo de hoy.");
      expect(r.widget?.textos().join(" ")).not.toMatch(/-\d/);
    }
  });

  it("sin hora en ninguna, el grande las lista como «Hoy»", async () => {
    const sinHoras = { ...resumen, siguiente: null, tareas: resumen.tareas.map((t) => ({ ...t, hora: null })) };
    const r = await correr(codigo(), scriptableFalso({ estado: 200, cuerpo: sinHoras }, "large"));
    expect(r.widget?.textos()).toContain("HOY · 4");
    const chico = await correr(codigo(), scriptableFalso({ estado: 200, cuerpo: sinHoras }, "small"));
    expect(chico.widget?.textos()).toEqual(expect.arrayContaining(["PARA HOY", "4", "Defensa del obligatorio"]));
  });

  it("si la clave no anda, muestra el aviso del servidor", async () => {
    const r = await correr(codigo(), scriptableFalso({ estado: 401, cuerpo: { mensaje: "La clave no anda." } }, "small"));
    expect(r.widget?.textos()).toContain("La clave no anda.");
    expect(r.completo).toBe(true);
  });

  it("sin conexión no se rompe", async () => {
    const r = await correr(codigo(), scriptableFalso("sin_red", "accessoryRectangular"));
    expect(r.widget?.textos().join(" ")).toContain("No hay conexión con MiAgente.");
  });
});
