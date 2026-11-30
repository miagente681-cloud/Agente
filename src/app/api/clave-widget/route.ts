import { NextResponse } from "next/server";
import { frenarSiHaceFalta } from "@/lib/seguridad/frecuencia";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { usuarioActual } from "@/lib/supabase/server";
import { hashDeClave, nuevaClave } from "@/lib/widget/clave";

/**
 * La clave del widget del teléfono, para la persona con sesión. La base no
 * deja que el navegador la vea ni la escriba (tabla sin políticas): todo pasa
 * por acá, con la clave de servicio y siempre con el id de la sesión.
 *
 * GET: si hay una clave, cuándo se creó y cuándo la usó el widget por última vez.
 * POST: crea una clave nueva (reemplaza a la anterior) y la devuelve una sola vez.
 * DELETE: la anula.
 */

/** La tabla todavía no existe en la base: falta aplicar la migración 0010. */
const sinTabla = (error: { code?: string } | null) => error?.code === "42P01" || error?.code === "PGRST205";

async function preparar() {
  const usuario = await usuarioActual();
  if (!usuario) return { respuesta: NextResponse.json({ error: "Sin sesión" }, { status: 401 }) } as const;
  const admin = supabaseAdmin();
  if (!admin) return { respuesta: NextResponse.json({ ok: false, motivo: "sin_configurar" }) } as const;
  return { usuario, admin } as const;
}

export async function GET() {
  const p = await preparar();
  if ("respuesta" in p) return p.respuesta;
  const { data, error } = await p.admin
    .from("claves_widget")
    .select("created_at,usada_at")
    .eq("user_id", p.usuario.id)
    .limit(1);
  if (sinTabla(error)) return NextResponse.json({ ok: false, motivo: "sin_tabla" });
  if (error) return NextResponse.json({ ok: false, motivo: "error" }, { status: 500 });
  const fila = (data?.[0] ?? null) as { created_at: string; usada_at: string | null } | null;
  return NextResponse.json({ ok: true, creada: fila?.created_at ?? null, usada: fila?.usada_at ?? null });
}

export async function POST() {
  const p = await preparar();
  if ("respuesta" in p) return p.respuesta;
  const frenado = await frenarSiHaceFalta(p.usuario.id, "clave_widget", p.admin);
  if (frenado) return frenado;
  const clave = nuevaClave();
  const { error } = await p.admin
    .from("claves_widget")
    .upsert(
      { user_id: p.usuario.id, hash: hashDeClave(clave), created_at: new Date().toISOString(), usada_at: null },
      { onConflict: "user_id" },
    );
  if (error) return NextResponse.json({ ok: false, motivo: "error" }, { status: 500 });
  return NextResponse.json({ ok: true, clave }, { headers: { "Cache-Control": "no-store" } });
}

export async function DELETE() {
  const p = await preparar();
  if ("respuesta" in p) return p.respuesta;
  const { error } = await p.admin.from("claves_widget").delete().eq("user_id", p.usuario.id);
  if (error) return NextResponse.json({ ok: false, motivo: "error" }, { status: 500 });
  return NextResponse.json({ ok: true });
}
