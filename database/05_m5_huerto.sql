-- =========================================================
-- 05 · M5 COMPOSTAJE Y HUERTO  (RF-23 … RF-30)
-- Camas del huerto, cultivos, lotes de compost, bitácora diaria
-- (lista para lecturas manuales o de sensores) y aplicaciones.
-- Requiere: 00, 01, 02 y 04 (cada lote de compost descuenta del inventario de M4).
-- =========================================================

-- ---------- Camas o parcelas del huerto (RF-23) ----------
create table if not exists public.camas_huerto (
  id             uuid primary key default gen_random_uuid(),
  nombre         text not null unique check (length(trim(nombre)) >= 2),
  ubicacion      text,
  area_m2        numeric(8, 2) check (area_m2 is null or area_m2 > 0),
  observaciones  text,
  activo         boolean not null default true,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

drop trigger if exists trg_camas_huerto_updated on public.camas_huerto;
create trigger trg_camas_huerto_updated
  before update on public.camas_huerto
  for each row execute function public.set_updated_at();

-- ---------- Cultivos (RF-24, RF-25) ----------
create table if not exists public.cultivos (
  id                  uuid primary key default gen_random_uuid(),
  cama_id             uuid not null references public.camas_huerto (id),
  tipo                text not null check (tipo in ('fruto', 'verdura', 'planta')),
  especie             text not null check (length(trim(especie)) >= 2),
  fecha_siembra       date not null default current_date,
  cosecha_estimada    date,
  cosecha_real        date,
  cantidad_cosechada  numeric(10, 2) check (cantidad_cosechada is null or cantidad_cosechada >= 0),
  estado              text not null default 'sembrado'
                      check (estado in ('sembrado', 'en_crecimiento', 'cosechado', 'perdido')),
  observaciones       text,
  registrado_por      uuid default auth.uid() references public.perfiles (id),
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  constraint cultivos_fechas check (cosecha_estimada is null or cosecha_estimada >= fecha_siembra),
  constraint cultivos_cosecha_real check (cosecha_real is null or cosecha_real >= fecha_siembra)
);

create index if not exists idx_cultivos_cama on public.cultivos (cama_id);
create index if not exists idx_cultivos_estado on public.cultivos (estado);

drop trigger if exists trg_cultivos_updated on public.cultivos;
create trigger trg_cultivos_updated
  before update on public.cultivos
  for each row execute function public.set_updated_at();

-- ---------- Lotes de compost (RF-26) ----------
create table if not exists public.lotes_compost (
  id                     uuid primary key default gen_random_uuid(),
  codigo                 bigint generated always as identity unique,
  nombre                 text not null check (length(trim(nombre)) >= 3),
  fecha_inicio           date not null default current_date check (fecha_inicio <= current_date),
  kg_organico_ingresado  numeric(10, 2) not null check (kg_organico_ingresado > 0),
  estado                 text not null default 'activo'
                         check (estado in ('activo', 'maduro', 'aplicado')),
  observaciones          text,
  creado_por             uuid default auth.uid() references public.perfiles (id),
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now()
);

create index if not exists idx_lotes_compost_estado on public.lotes_compost (estado);

drop trigger if exists trg_lotes_compost_updated on public.lotes_compost;
create trigger trg_lotes_compost_updated
  before update on public.lotes_compost
  for each row execute function public.set_updated_at();

-- ---------- Enlace con M4 (RF-26) ----------
-- Cada lote de compost genera su movimiento de compostaje en M4, que descuenta
-- el orgánico del inventario. Es la única forma de enviar material a compostaje.
alter table public.lotes_compost
  add column if not exists categoria_id uuid references public.categorias_residuo (id);
alter table public.movimientos_aprovechamiento
  add column if not exists lote_compost_id uuid unique references public.lotes_compost (id) on delete cascade;

create or replace function public.lotes_compost_reglas()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_organico boolean;
begin
  if new.categoria_id is null then
    -- Si solo hay una categoría orgánica activa, se usa por defecto
    select (array_agg(id))[1] into new.categoria_id
      from public.categorias_residuo where es_organico and activo
    having count(*) = 1;
    if new.categoria_id is null then
      raise exception 'Selecciona la categoría de residuo orgánico del lote.';
    end if;
  end if;
  select es_organico into v_organico from public.categorias_residuo where id = new.categoria_id;
  if not coalesce(v_organico, false) then
    raise exception 'La categoría del lote de compost debe ser orgánica.';
  end if;
  if tg_op = 'UPDATE' and old.estado <> 'activo'
     and (new.kg_organico_ingresado, new.categoria_id) is distinct from (old.kg_organico_ingresado, old.categoria_id) then
    raise exception 'Solo se pueden cambiar los kg o la categoría de un lote activo.';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_lotes_compost_reglas on public.lotes_compost;
create trigger trg_lotes_compost_reglas
  before insert or update on public.lotes_compost
  for each row execute function public.lotes_compost_reglas();

create or replace function public.lotes_compost_sync_m4()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_destino uuid;
begin
  if tg_op = 'INSERT' then
    select id into v_destino from public.destinos_aprovechamiento
     where tipo = 'compostaje' and activo order by created_at limit 1;
    if v_destino is null then
      raise exception 'No hay un destino de tipo compostaje activo; créalo en Catálogos.';
    end if;
    insert into public.movimientos_aprovechamiento (fecha, categoria_id, destino_id, kg, origen, lote_compost_id)
    values (new.fecha_inicio, new.categoria_id, v_destino, new.kg_organico_ingresado,
            'Lote de compost ' || lpad(new.codigo::text, 5, '0') || ' · ' || new.nombre, new.id);
  elsif (new.fecha_inicio, new.categoria_id, new.kg_organico_ingresado, new.nombre)
        is distinct from (old.fecha_inicio, old.categoria_id, old.kg_organico_ingresado, old.nombre) then
    update public.movimientos_aprovechamiento
       set fecha = new.fecha_inicio, categoria_id = new.categoria_id, kg = new.kg_organico_ingresado,
           origen = 'Lote de compost ' || lpad(new.codigo::text, 5, '0') || ' · ' || new.nombre
     where lote_compost_id = new.id;
  end if;
  return null;
end;
$$;

drop trigger if exists trg_lotes_compost_sync_m4 on public.lotes_compost;
create trigger trg_lotes_compost_sync_m4
  after insert or update on public.lotes_compost
  for each row execute function public.lotes_compost_sync_m4();

-- ---------- Bitácora diaria de compost (RF-27, RF-28) ----------
create table if not exists public.bitacora_compost (
  id              uuid primary key default gen_random_uuid(),
  lote_id         uuid not null references public.lotes_compost (id) on delete cascade,
  fecha           date not null default current_date check (fecha <= current_date),
  temperatura_c   numeric(5, 2),
  humedad_pct     numeric(5, 2) check (humedad_pct is null or (humedad_pct >= 0 and humedad_pct <= 100)),
  ph              numeric(4, 2) check (ph is null or (ph >= 0 and ph <= 14)),
  olor            text,
  color           text,
  plagas          boolean not null default false,
  volteo          boolean not null default false,
  calidad         text not null default 'buena' check (calidad in ('buena', 'regular', 'mala')),
  foto_ruta       text,
  origen          text not null default 'manual' check (origen in ('manual', 'sensor')),
  observaciones   text,
  registrado_por  uuid default auth.uid() references public.perfiles (id),
  created_at      timestamptz not null default now()
);

create index if not exists idx_bitacora_lote_fecha on public.bitacora_compost (lote_id, fecha desc);

-- ---------- Aplicaciones de compost al huerto (RF-30) ----------
create table if not exists public.aplicaciones_compost (
  id              uuid primary key default gen_random_uuid(),
  lote_id         uuid not null references public.lotes_compost (id),
  cama_id         uuid not null references public.camas_huerto (id),
  fecha           date not null default current_date check (fecha <= current_date),
  kg              numeric(10, 2) not null check (kg > 0),
  observaciones   text,
  registrado_por  uuid default auth.uid() references public.perfiles (id),
  created_at      timestamptz not null default now()
);

create index if not exists idx_aplicaciones_lote on public.aplicaciones_compost (lote_id);
create index if not exists idx_aplicaciones_cama on public.aplicaciones_compost (cama_id);

create or replace function public.aplicaciones_compost_reglas()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_estado text;
  v_kg_lote numeric;
  v_aplicado numeric;
begin
  select estado, kg_organico_ingresado into v_estado, v_kg_lote from public.lotes_compost where id = new.lote_id;
  if v_estado is null then
    raise exception 'El lote de compost seleccionado no existe.';
  end if;
  if v_estado = 'activo' then
    raise exception 'El lote aún está en proceso activo; márcalo como maduro antes de aplicarlo al huerto.';
  end if;
  select coalesce(sum(kg), 0) into v_aplicado from public.aplicaciones_compost where lote_id = new.lote_id;
  if v_aplicado + new.kg > v_kg_lote then
    raise exception 'No puedes aplicar más compost del que tiene el lote: quedan % kg.', greatest(v_kg_lote - v_aplicado, 0);
  end if;
  new.registrado_por := auth.uid();
  return new;
end;
$$;

drop trigger if exists trg_aplicaciones_compost_reglas on public.aplicaciones_compost;
create trigger trg_aplicaciones_compost_reglas
  before insert on public.aplicaciones_compost
  for each row execute function public.aplicaciones_compost_reglas();

-- ---------- RLS ----------
alter table public.camas_huerto enable row level security;
alter table public.cultivos enable row level security;
alter table public.lotes_compost enable row level security;
alter table public.bitacora_compost enable row level security;
alter table public.aplicaciones_compost enable row level security;

-- Camas
drop policy if exists camas_huerto_select on public.camas_huerto;
create policy camas_huerto_select on public.camas_huerto for select to authenticated
  using (public.tiene_rol('admin', 'docente', 'estudiante', 'consulta'));
drop policy if exists camas_huerto_insert on public.camas_huerto;
create policy camas_huerto_insert on public.camas_huerto for insert to authenticated
  with check (public.tiene_rol('admin', 'docente'));
drop policy if exists camas_huerto_update on public.camas_huerto;
create policy camas_huerto_update on public.camas_huerto for update to authenticated
  using (public.tiene_rol('admin', 'docente')) with check (public.tiene_rol('admin', 'docente'));

-- Cultivos
drop policy if exists cultivos_select on public.cultivos;
create policy cultivos_select on public.cultivos for select to authenticated
  using (public.tiene_rol('admin', 'docente', 'estudiante', 'consulta'));
drop policy if exists cultivos_insert on public.cultivos;
-- RF-24 y RF-25: docentes y estudiantes registran y actualizan cultivos
create policy cultivos_insert on public.cultivos for insert to authenticated
  with check (public.tiene_rol('admin', 'docente', 'estudiante'));
drop policy if exists cultivos_update on public.cultivos;
create policy cultivos_update on public.cultivos for update to authenticated
  using (public.tiene_rol('admin', 'docente', 'estudiante')) with check (public.tiene_rol('admin', 'docente', 'estudiante'));

-- Lotes de compost
drop policy if exists lotes_compost_select on public.lotes_compost;
create policy lotes_compost_select on public.lotes_compost for select to authenticated
  using (public.tiene_rol('admin', 'docente', 'estudiante', 'consulta'));
drop policy if exists lotes_compost_insert on public.lotes_compost;
create policy lotes_compost_insert on public.lotes_compost for insert to authenticated
  with check (public.tiene_rol('admin', 'docente'));
drop policy if exists lotes_compost_update on public.lotes_compost;
create policy lotes_compost_update on public.lotes_compost for update to authenticated
  using (public.tiene_rol('admin', 'docente')) with check (public.tiene_rol('admin', 'docente'));

-- Bitácora diaria (estudiantes también pueden registrar)
drop policy if exists bitacora_compost_select on public.bitacora_compost;
create policy bitacora_compost_select on public.bitacora_compost for select to authenticated
  using (public.tiene_rol('admin', 'docente', 'estudiante', 'consulta'));
drop policy if exists bitacora_compost_insert on public.bitacora_compost;
create policy bitacora_compost_insert on public.bitacora_compost for insert to authenticated
  with check (public.tiene_rol('admin', 'docente', 'estudiante'));
drop policy if exists bitacora_compost_update on public.bitacora_compost;
create policy bitacora_compost_update on public.bitacora_compost for update to authenticated
  using (public.tiene_rol('admin', 'docente')) with check (public.tiene_rol('admin', 'docente'));
drop policy if exists bitacora_compost_delete on public.bitacora_compost;
create policy bitacora_compost_delete on public.bitacora_compost for delete to authenticated
  using (public.tiene_rol('admin', 'docente'));

-- Aplicaciones de compost
drop policy if exists aplicaciones_compost_select on public.aplicaciones_compost;
create policy aplicaciones_compost_select on public.aplicaciones_compost for select to authenticated
  using (public.tiene_rol('admin', 'docente', 'estudiante', 'consulta'));
drop policy if exists aplicaciones_compost_insert on public.aplicaciones_compost;
create policy aplicaciones_compost_insert on public.aplicaciones_compost for insert to authenticated
  with check (public.tiene_rol('admin', 'docente'));

-- ---------- Storage: bucket privado para fotos de bitácora (RF-27) ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('compost-fotos', 'compost-fotos', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

drop policy if exists compost_fotos_select on storage.objects;
create policy compost_fotos_select on storage.objects for select to authenticated
  using (bucket_id = 'compost-fotos' and public.tiene_rol('admin', 'docente', 'estudiante', 'consulta'));

drop policy if exists compost_fotos_insert on storage.objects;
create policy compost_fotos_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'compost-fotos' and public.tiene_rol('admin', 'docente', 'estudiante'));

drop policy if exists compost_fotos_delete on storage.objects;
create policy compost_fotos_delete on storage.objects for delete to authenticated
  using (bucket_id = 'compost-fotos' and public.tiene_rol('admin', 'docente'));
