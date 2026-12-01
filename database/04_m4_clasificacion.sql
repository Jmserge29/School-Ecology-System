-- =========================================================
-- 04 · M4 CLASIFICACIÓN Y APROVECHAMIENTO  (RF-19 … RF-22)
-- Control de inventario por categoría, lotes de almacenamiento
-- y movimientos de aprovechamiento (reciclaje, compostaje, etc.).
-- Requiere: 00, 01 y 02.
-- =========================================================


-- ---------- Lotes de almacenamiento (RF-20) ----------
create table if not exists public.lotes_almacenamiento (
  id              uuid primary key default gen_random_uuid(),
  codigo          bigint generated always as identity unique,
  nombre          text not null check (length(trim(nombre)) >= 3),
  categoria_id    uuid not null references public.categorias_residuo (id),
  fecha_creacion  date not null default current_date,
  ubicacion       text,
  observaciones   text,
  estado          text not null default 'abierto'
                  check (estado in ('abierto', 'cerrado', 'despachado')),
  creado_por      uuid default auth.uid() references public.perfiles (id),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create index if not exists idx_lotes_alm_categoria on public.lotes_almacenamiento (categoria_id);
create index if not exists idx_lotes_alm_estado on public.lotes_almacenamiento (estado);

drop trigger if exists trg_lotes_almacenamiento_updated on public.lotes_almacenamiento;
create trigger trg_lotes_almacenamiento_updated
  before update on public.lotes_almacenamiento
  for each row execute function public.set_updated_at();

-- ---------- Movimientos de aprovechamiento (RF-19, RF-22) ----------
create table if not exists public.movimientos_aprovechamiento (
  id              uuid primary key default gen_random_uuid(),
  fecha           date not null default current_date,
  categoria_id    uuid not null references public.categorias_residuo (id),
  destino_id      uuid not null references public.destinos_aprovechamiento (id),
  lote_id         uuid references public.lotes_almacenamiento (id) on delete set null,
  kg              numeric(10, 2) not null check (kg > 0),
  origen          text,
  observaciones   text,
  registrado_por  uuid default auth.uid() references public.perfiles (id),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create index if not exists idx_mov_aprov_fecha on public.movimientos_aprovechamiento (fecha desc);
create index if not exists idx_mov_aprov_categoria on public.movimientos_aprovechamiento (categoria_id);
create index if not exists idx_mov_aprov_destino on public.movimientos_aprovechamiento (destino_id);
create index if not exists idx_mov_aprov_lote on public.movimientos_aprovechamiento (lote_id);

drop trigger if exists trg_movimientos_aprovechamiento_updated on public.movimientos_aprovechamiento;
create trigger trg_movimientos_aprovechamiento_updated
  before update on public.movimientos_aprovechamiento
  for each row execute function public.set_updated_at();

-- ---------- Funciones auxiliares para inventario (compatibles con M3/M6) ----------
-- Permiten ejecutar este script aunque M3 o M6 aún no estén creados en la BD.
create or replace function public.m4_kg_recolectado_categoria(p_categoria_id uuid)
returns numeric
language plpgsql stable
set search_path = public
as $$
declare
  v_kg numeric := 0;
begin
  if to_regclass('public.v_kg_recolectados_categoria') is not null then
    execute 'select coalesce(kg_recolectados, 0) from public.v_kg_recolectados_categoria where categoria_id = $1'
      into v_kg using p_categoria_id;
  end if;
  return coalesce(v_kg, 0);
end;
$$;

create or replace function public.m4_kg_vendido_categoria(p_categoria_id uuid)
returns numeric
language plpgsql stable
set search_path = public
as $$
declare
  v_kg numeric := 0;
begin
  if to_regclass('public.v_kg_vendidos_categoria') is not null then
    execute 'select coalesce(kg_vendidos, 0) from public.v_kg_vendidos_categoria where categoria_id = $1'
      into v_kg using p_categoria_id;
  end if;
  return coalesce(v_kg, 0);
end;
$$;

create or replace function public.m4_kg_compostado_categoria(p_categoria_id uuid)
returns numeric
language sql stable
set search_path = public
as $$
  select coalesce(sum(m.kg), 0)
  from public.movimientos_aprovechamiento m
  join public.destinos_aprovechamiento d on d.id = m.destino_id
  where d.tipo = 'compostaje' and m.categoria_id = p_categoria_id;
$$;

-- Reglas de negocio para movimientos
-- · Los envíos a compostaje se registran al crear un lote de compost en M5 (RF-26),
--   así M4, M5 y M7 usan una sola cifra de kg compostados.
-- · No se envía a compostaje más de lo disponible en inventario (RF-21).
create or replace function public.movimientos_aprovechamiento_reglas()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_lote_cat uuid;
  v_lote_estado text;
  v_tipo_nuevo text;
  v_tipo_viejo text;
  v_disponible numeric;
begin
  if tg_op in ('UPDATE', 'DELETE') then
    select tipo into v_tipo_viejo from public.destinos_aprovechamiento where id = old.destino_id;
  end if;

  -- pg_trigger_depth() = 1 → el usuario modifica directamente; > 1 → lo hace el lote de compost de M5
  if tg_op = 'DELETE' then
    if v_tipo_viejo = 'compostaje' and pg_trigger_depth() <= 1 then
      raise exception 'Este movimiento pertenece a un lote de compost; gestiónalo desde Compostaje y huerto (M5).';
    end if;
    return old;
  end if;

  select tipo into v_tipo_nuevo from public.destinos_aprovechamiento where id = new.destino_id;
  if (v_tipo_nuevo = 'compostaje' or v_tipo_viejo = 'compostaje') and pg_trigger_depth() <= 1 then
    raise exception 'Los envíos a compostaje se registran creando un lote de compost en Compostaje y huerto (M5).';
  end if;

  if new.fecha > current_date then
    raise exception 'La fecha del movimiento no puede ser futura.';
  end if;

  if new.lote_id is not null then
    select categoria_id, estado
      into v_lote_cat, v_lote_estado
      from public.lotes_almacenamiento
     where id = new.lote_id;

    if v_lote_cat is null then
      raise exception 'El lote de almacenamiento seleccionado no existe.';
    end if;
    if v_lote_cat <> new.categoria_id then
      raise exception 'La categoría del movimiento no coincide con la del lote seleccionado.';
    end if;
    if tg_op = 'INSERT' and v_lote_estado <> 'abierto' then
      raise exception 'Solo se pueden agregar movimientos a lotes en estado abierto.';
    end if;
  end if;

  if v_tipo_nuevo = 'compostaje' then
    v_disponible := public.m4_kg_recolectado_categoria(new.categoria_id)
                  - public.m4_kg_vendido_categoria(new.categoria_id)
                  - public.m4_kg_compostado_categoria(new.categoria_id);
    if tg_op = 'UPDATE' and v_tipo_viejo = 'compostaje' and old.categoria_id = new.categoria_id then
      v_disponible := v_disponible + old.kg;   -- el propio movimiento no cuenta
    end if;
    if new.kg > v_disponible then
      raise exception 'Inventario insuficiente para compostaje: disponible % kg.', greatest(v_disponible, 0);
    end if;
  end if;

  if tg_op = 'INSERT' then
    new.registrado_por := auth.uid();
  end if;

  return new;
end;
$$;

drop trigger if exists trg_movimientos_aprovechamiento_reglas on public.movimientos_aprovechamiento;
create trigger trg_movimientos_aprovechamiento_reglas
  before insert or update or delete on public.movimientos_aprovechamiento
  for each row execute function public.movimientos_aprovechamiento_reglas();

-- ---------- Vista de inventario por categoría (RF-21 y contrato con M6) ----------
create or replace view public.v_inventario_categoria
with (security_invoker = true) as
with compost as (
  select m.categoria_id, coalesce(sum(m.kg), 0) as kg_compostados
  from public.movimientos_aprovechamiento m
  join public.destinos_aprovechamiento d on d.id = m.destino_id
  where d.tipo = 'compostaje'
  group by m.categoria_id
)
select c.id as categoria_id,
       public.m4_kg_recolectado_categoria(c.id) as kg_recolectado,
       public.m4_kg_vendido_categoria(c.id)     as kg_vendido,
       coalesce(k.kg_compostados, 0)            as kg_compostado,
       -- Sin greatest(…, 0): si se anula una recolección ya vendida o compostada,
       -- el faltante se ve como negativo en lugar de ocultarse.
       public.m4_kg_recolectado_categoria(c.id)
         - public.m4_kg_vendido_categoria(c.id)
         - coalesce(k.kg_compostados, 0) as kg_disponible
from public.categorias_residuo c
left join compost k on k.categoria_id = c.id;

-- Vista resumen de lotes con kg acumulados
create or replace view public.v_lotes_almacenamiento
with (security_invoker = true) as
select l.id,
       l.codigo,
       l.nombre,
       l.categoria_id,
       c.nombre as categoria,
       c.color  as categoria_color,
       l.fecha_creacion,
       l.ubicacion,
       l.observaciones,
       l.estado,
       l.created_at,
       coalesce(sum(m.kg), 0) as kg_acumulado,
       count(m.id)::int       as total_movimientos
from public.lotes_almacenamiento l
join public.categorias_residuo c on c.id = l.categoria_id
left join public.movimientos_aprovechamiento m on m.lote_id = l.id
group by l.id, c.nombre, c.color;

-- ---------- RLS ----------
alter table public.lotes_almacenamiento enable row level security;
alter table public.movimientos_aprovechamiento enable row level security;

drop policy if exists lotes_almacenamiento_select on public.lotes_almacenamiento;
create policy lotes_almacenamiento_select on public.lotes_almacenamiento
  for select to authenticated
  using (public.tiene_rol('admin', 'docente', 'consulta'));

drop policy if exists lotes_almacenamiento_insert on public.lotes_almacenamiento;
create policy lotes_almacenamiento_insert on public.lotes_almacenamiento
  for insert to authenticated
  with check (public.tiene_rol('admin', 'docente'));

drop policy if exists lotes_almacenamiento_update on public.lotes_almacenamiento;
create policy lotes_almacenamiento_update on public.lotes_almacenamiento
  for update to authenticated
  using (public.tiene_rol('admin', 'docente'))
  with check (public.tiene_rol('admin', 'docente'));

drop policy if exists movimientos_aprovechamiento_select on public.movimientos_aprovechamiento;
create policy movimientos_aprovechamiento_select on public.movimientos_aprovechamiento
  for select to authenticated
  using (public.tiene_rol('admin', 'docente', 'consulta'));

drop policy if exists movimientos_aprovechamiento_insert on public.movimientos_aprovechamiento;
create policy movimientos_aprovechamiento_insert on public.movimientos_aprovechamiento
  for insert to authenticated
  with check (public.tiene_rol('admin', 'docente'));

drop policy if exists movimientos_aprovechamiento_update on public.movimientos_aprovechamiento;
create policy movimientos_aprovechamiento_update on public.movimientos_aprovechamiento
  for update to authenticated
  using (public.tiene_rol('admin', 'docente'))
  with check (public.tiene_rol('admin', 'docente'));

drop policy if exists movimientos_aprovechamiento_delete on public.movimientos_aprovechamiento;
create policy movimientos_aprovechamiento_delete on public.movimientos_aprovechamiento
  for delete to authenticated
  using (public.es_admin());
