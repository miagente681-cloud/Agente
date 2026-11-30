-- MiAgente: clave del widget del teléfono.
--
-- El widget de la pantalla de inicio (hecho con la app Scriptable) no tiene la
-- sesión de la app: se identifica con una clave personal que la persona crea
-- en Configuración. Esa clave solo deja leer un resumen de Hoy (la próxima
-- llamada y las tareas) por /api/widget; no deja cambiar nada.
--
-- Se guarda solo el hash SHA-256 de la clave: la clave se muestra una vez y no
-- queda en ningún lado del servidor. Una clave por persona; crear otra
-- reemplaza a la anterior.
--
-- Sin políticas: el navegador no la ve ni la toca. La crea, la lee y la anula
-- el servidor con la clave de servicio, siempre para la persona con sesión.

create table public.claves_widget (
  user_id uuid primary key references auth.users (id) on delete cascade,
  hash text not null unique check (hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now(),
  -- Último pedido del widget, para mostrar en Configuración que está andando.
  usada_at timestamptz
);

alter table public.claves_widget enable row level security;
