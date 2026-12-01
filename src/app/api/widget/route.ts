import { NextResponse } from "next/server";
import { consumirLimite } from "@/lib/seguridad/frecuencia";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { hashDeClave, leerClave } from "@/lib/widget/clave";
import { armarResumen, type TareaParaResumen } from "@/lib/widget/resumen";

/** Se anota el último uso como mucho una vez por hora: el widget pide cada pocos minutos. */
const ANOTAR_USO_CADA_MS = 60 * 60 * 1000;

const responder = (cuerpo: object, estado = 200) =>
  NextResponse.json(cuerpo, { status: estado, headers: { "Cache-Control": "no-store" } });

/**
 * Las tareas de hoy y las vencidas, para el widget del teléfono (Scriptable). No usa la sesión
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

  const [perfil, proyectos, tareas] = await Promise.all([
    admin.from("profiles").select("timezone").eq("user_id", usuario).limit(1),
    admin.from("projects").select("id,name").eq("user_id", usuario).eq("status", "activo"),
    admin
      .from("tasks")
      .select("project_id,title,status,priority,due_date,plan_fecha,plan_hora,plan_hasta,es_evento,sort_order,completed_at")
      .eq("user_id", usuario)
      .is("archived_at", null),
  ]);
  if (perfil.error || proyectos.error || tareas.error) {
    return responder({ error: "base", mensaje: "No se pudieron leer tus datos. Probá en un rato." }, 502);
  }

  // Como en la app: solo las tareas de proyectos activos, con el nombre de su proyecto.
  const nombres = new Map((proyectos.data ?? []).map((p) => [(p as { id: string }).id, (p as { name: string }).name]));
  type Fila = Omit<TareaParaResumen, "proyecto"> & { project_id: string };
  const resumen = armarResumen({
    tareas: ((tareas.data ?? []) as Fila[])
      .filter((t) => nombres.has(t.project_id))
      .map(({ project_id, ...t }) => ({ ...t, proyecto: nombres.get(project_id) ?? null })),
    zona: (perfil.data?.[0] as { timezone: string } | undefined)?.timezone ?? "America/Montevideo",
    ahora: new Date(),
  });

  if (!fila.usada_at || Date.now() - new Date(fila.usada_at).getTime() > ANOTAR_USO_CADA_MS) {
    await admin.from("claves_widget").update({ usada_at: new Date().toISOString() }).eq("user_id", usuario);
  }
  return responder(resumen);
}
