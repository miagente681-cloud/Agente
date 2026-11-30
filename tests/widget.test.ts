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
    ...t,
  });
  const rutina = { weekdays: [0, 1, 2, 3, 4, 5, 6], local_time: "16:30:00", focus: "Repaso breve del día", active: true };

  it("arma las tareas de hoy como la pantalla Hoy, con lo vencido aparte", () => {
    const r = armarResumen({
      tareas: [
        tarea({ title: "Vence hoy", due_date: "2026-11-30", priority: 1 }),
        tarea({ title: "A las 9", plan_fecha: "2026-11-30", plan_hora: "09:00:00", priority: 3 }),
        tarea({ title: "Vencida", due_date: "2026-11-27" }),
        tarea({ title: "Mañana", due_date: "2026-12-01" }),
        tarea({ title: "Hecha hoy", status: "hecha", due_date: "2026-11-30", completed_at: "2026-11-30T13:00:00Z" }),
        tarea({ title: "Hecha ayer", status: "hecha", completed_at: "2026-11-30T01:00:00Z" }), // 22:00 del 29 en Montevideo
      ],
      sesiones: [],
      rutinas: [rutina],
      zona: ZONA,
      ahora: AHORA,
    });
    expect(r.hoy).toBe("lunes 30 de noviembre");
    expect(r.tareas).toEqual([
      { titulo: "A las 9", hora: "09:00" },
      { titulo: "Vence hoy", hora: null },
    ]);
    expect([r.paraHoy, r.vencidas, r.hechasHoy]).toEqual([2, 1, 1]);
    expect(r.proxima).toEqual({ hora: "16:30", foco: "Repaso breve del día", cuando: "hoy", sonando: false });
  });

  it("la próxima llamada sale de la ya creada y, si no hay, de las rutinas", () => {
    const base = { tareas: [], zona: ZONA, rutinas: [rutina] };
    const sonando = armarResumen({
      ...base,
      sesiones: [{ scheduled_at: "2026-11-30T14:58:00Z", status: "notificada", focus: "Prueba" }],
      ahora: AHORA,
    });
    expect(sonando.proxima).toMatchObject({ hora: "11:58", cuando: "hoy", sonando: true });
    // Pasada la hora de la rutina de hoy, toca mañana.
    const tarde = armarResumen({ ...base, sesiones: [], ahora: new Date("2026-11-30T21:00:00Z") });
    expect(tarde.proxima).toMatchObject({ hora: "16:30", cuando: "mañana" });
    expect(armarResumen({ ...base, rutinas: [], sesiones: [], ahora: AHORA }).proxima).toBeNull();
  });

  it("corta la lista y dice cuántas hay en total", () => {
    const muchas = Array.from({ length: 12 }, (_, i) => tarea({ title: `T${i}`, due_date: "2026-11-30", sort_order: i }));
    const r = armarResumen({ tareas: muchas, sesiones: [], rutinas: [], zona: ZONA, ahora: AHORA });
    expect(r.tareas).toHaveLength(8);
    expect(r.paraHoy).toBe(12);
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
    constructor(public hex: string) {
      if (!/^#[0-9a-f]{6}$/i.test(hex)) throw new Error(`Color inválido: ${hex}`);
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
    hoy: "lunes 30 de noviembre",
    proxima: { hora: "16:30", foco: "Repaso breve del día", cuando: "hoy", sonando: false },
    tareas: [
      { titulo: "Estudiar análisis", hora: "09:00" },
      { titulo: "Defensa del obligatorio", hora: null },
      { titulo: "Ir a Infinit", hora: null },
      { titulo: "Comprar pintura", hora: null },
      { titulo: "Llamar al plomero", hora: null },
    ],
    paraHoy: 5,
    vencidas: 1,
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
      const textos = r.widget?.textos().join(" | ") ?? "";
      expect(textos).toContain("16:30");
      expect(textos).toMatch(/5 (tareas )?hoy/i);
      if (familia === "medium" || familia === "large" || familia === undefined) {
        expect(textos).toContain("Estudiar análisis");
        expect(textos).toContain("1 VENCIDA");
      }
    },
  );

  it("sin llamadas ni tareas lo dice", async () => {
    const vacio = { ...resumen, proxima: null, tareas: [], paraHoy: 0, vencidas: 0, hechasHoy: 2 };
    const r = await correr(codigo(), scriptableFalso({ estado: 200, cuerpo: vacio }, "medium"));
    const textos = r.widget?.textos() ?? [];
    expect(textos).toContain("Sin llamadas");
    expect(textos).toContain("Hiciste todo lo de hoy.");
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
