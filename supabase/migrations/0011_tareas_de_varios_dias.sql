-- MiAgente: tareas de varios días y eventos.
--
-- Una tarea puede ocupar varios días seguidos («Viaje», del 10 al 12):
-- `plan_fecha` es el primer día y `plan_hasta` el último. Aparece en cada uno
-- de esos días y se tilda una sola vez. La hora (`plan_hora`), si tiene, es la
-- del primer día. Sin `plan_hasta`, la tarea es de un solo día, como antes.
--
-- `es_evento` marca algo que no se tilda (un viaje, un congreso): cuando
-- termina su último día, el programador la marca como hecha. Las demás tareas
-- siguen apareciendo en Hoy hasta que la persona las tilde.
--
-- No protegen plata ni cupos: son datos de la persona, que los escribe.

alter table public.tasks
  add column plan_hasta date,
  add column es_evento boolean not null default false,
  -- Un rango necesita su primer día, termina después de empezar y dura como mucho un año.
  add constraint tasks_plan_hasta_valido check (
    plan_hasta is null or (plan_fecha is not null and plan_hasta > plan_fecha and plan_hasta - plan_fecha <= 366)
  ),
  add constraint tasks_evento_con_fecha check (not es_evento or plan_fecha is not null);

-- El programador busca, cada minuto, los eventos que todavía no se cerraron.
create index tasks_eventos_abiertos_idx on public.tasks (plan_fecha)
  where es_evento and archived_at is null and status <> 'hecha';
