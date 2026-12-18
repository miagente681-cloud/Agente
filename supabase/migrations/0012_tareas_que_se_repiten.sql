-- MiAgente: tareas que se repiten.
--
-- `repetir` es la regla, en un texto corto que la app y el Agente arman:
--   cada:N          cada N días, contados desde el día en que se tildó (1 a 365)
--   semanal:1,3,5   esos días de la semana (0 domingo … 6 sábado)
--   mensual:D       el día D de cada mes (31 = el último día en los meses cortos)
--   anual:MM-DD     ese día de cada año
-- Al tildar una tarea que se repite, la app (o el Agente, o el programador si
-- es un evento) crea la siguiente: una tarea nueva con las fechas corridas y
-- `repite_desde` apuntando a la que se tildó. Cada una queda en el historial
-- por separado, así los informes cuentan cada vez que se hizo.
--
-- No protege plata ni cupos: son datos de la persona, que los escribe.

alter table public.tasks
  add column repetir text,
  add column repite_desde uuid,
  add constraint tasks_repetir_formato check (
    repetir is null or repetir ~ '^(cada:[1-9][0-9]{0,2}|semanal:[0-6](,[0-6]){0,6}|mensual:([1-9]|[12][0-9]|3[01])|anual:(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01]))$'
  ),
  -- Se repite la tarea entera; sus subtareas se copian sin hacer.
  add constraint tasks_repetir_sin_subtareas check (repetir is null or parent_id is null),
  -- La anterior es de la misma persona; si se borra, la siguiente queda suelta.
  add constraint tasks_repite_desde_mismo_dueno foreign key (repite_desde, user_id)
    references public.tasks (id, user_id) on delete set null (repite_desde);

-- Cada tarea tiene una sola siguiente: si dos dispositivos la tildan a la vez, no se duplica.
create unique index tasks_repite_desde_unico on public.tasks (repite_desde) where repite_desde is not null;
