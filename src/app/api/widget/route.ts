import { NextResponse } from "next/server";
import type { RutinaLlamada } from "@/lib/datos/proxima-llamada";
import { consumirLimite } from "@/lib/seguridad/frecuencia";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { hashDeClave, leerClave } from "@/lib/widget/clave";
import { armarResumen, type SesionParaResumen, type TareaParaResumen } from "@/lib/widget/resumen";

/** Se anota el último uso como mucho una vez por hora: el widget pide cada pocos minutos. */
const ANOTAR_USO_CADA_MS = 60 * 60 * 1000;

const responder = (cuerpo: object, estado = 200) =>
  NextResponse.json(cuerpo, { status: estado, headers: { "Cache-Control": "no-store" } });

/**
 * El resumen de Hoy para el widget del teléfono (Scriptable). No usa la sesión
 * de la app: se identifica con la clave personal que se crea en Configuración
 * (por eso queda fuera del proxy, como el programador). Solo lee, y solo lo de
 * la persona dueña de la clave: cada consulta filtra por su user_id.
 */
export async function GET(pedido: Request) {
  const admin = supabaseAdmin();
  if (!admin) {
    return responder({ error: "sin_configurar", mensaje: "Falta configurar la clave de servicio de Supabase en el servidor." }, 503);
  }
  const clave = leerClave(pedido.headers.get("authorization"));
  if (!clave) return responder({ error: "sin_clave", mensaje: "Falta la clave del widget." }, 401);

  const { data: claves, error } = await admin
    .from("claves_widget")
    .select("user_id,usada_at")
    .eq("hash", hashDeClave(clave))
    .limit(1);
  if (error) return responder({ error: "base", mensaje: "No se pudo comprobar la clave. Probá en un rato." }, 502);
  const fila = (claves?.[0] ?? null) as { user_id: string; usada_at: string | null } | null;
  if (!fila) {
    return responder({ error: "clave_invalida", mensaje: "La clave no anda: creá una nueva en MiAgente → Configuración." }, 401);
  }
  const usuario = fila.user_id;

  const limite = await consumirLimite(admin, usuario, "widget");
  if (!limite.permitido) {
    return responder({ error: "limite", mensaje: "Demasiados pedidos: probá en un rato." }, limite.motivo === "sin_servicio" ? 503 : 429);
  }

  const [perfil, proyectos, tareas, sesiones, rutinas] = await Promise.all([
    admin.from("profiles").select("timezone").eq("user_id", usuario).limit(1),
    admin.from("projects").select("id").eq("user_id", usuario).eq("status", "activo"),
    admin
      .from("tasks")
      .select("project_id,title,status,priority,due_date,plan_fecha,plan_hora,sort_order,completed_at")
      .eq("user_id", usuario)
      .is("archived_at", null),
    admin
      .from("sessions")
      .select("scheduled_at,status,focus")
      .eq("user_id", usuario)
      .eq("kind", "llamada_programada")
      .in("status", ["programada", "notificada"])
      .order("scheduled_at")
      .limit(5),
    admin.from("call_routines").select("weekdays,local_time,focus,active").eq("user_id", usuario),
  ]);
  if (perfil.error || proyectos.error || tareas.error || sesiones.error || rutinas.error) {
    return responder({ error: "base", mensaje: "No se pudieron leer tus datos. Probá en un rato." }, 502);
  }

  // Como en la app: solo las tareas de proyectos activos.
  const activos = new Set((proyectos.data ?? []).map((p) => (p as { id: string }).id));
  const resumen = armarResumen({
    tareas: ((tareas.data ?? []) as (TareaParaResumen & { project_id: string })[]).filter((t) => activos.has(t.project_id)),
    sesiones: (sesiones.data ?? []) as SesionParaResumen[],
    rutinas: (rutinas.data ?? []) as RutinaLlamada[],
    zona: (perfil.data?.[0] as { timezone: string } | undefined)?.timezone ?? "America/Montevideo",
    ahora: new Date(),
  });

  if (!fila.usada_at || Date.now() - new Date(fila.usada_at).getTime() > ANOTAR_USO_CADA_MS) {
    await admin.from("claves_widget").update({ usada_at: new Date().toISOString() }).eq("user_id", usuario);
  }
  return responder(resumen);
}
