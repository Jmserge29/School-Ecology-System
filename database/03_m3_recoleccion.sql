-- M3 · Registro de recolección (requiere 00, 01 y 02)
create table if not exists public.recolecciones (
  id uuid primary key default gen_random_uuid(), consecutivo bigint generated always as identity unique,
  fecha date not null check (fecha <= current_date), salon_id uuid not null references public.salones(id),
  punto_id uuid not null references public.puntos_recoleccion(id), responsable_id uuid not null default auth.uid() references public.perfiles(id),
  periodo_id uuid references public.periodos(id), observaciones text, foto_ruta text,
  estado text not null default 'pendiente' check (estado in ('pendiente','validada','rechazada','anulada')),
  comentario_validacion text, creado_por uuid default auth.uid() references public.perfiles(id), created_at timestamptz not null default now(),
  actualizado_por uuid references public.perfiles(id), updated_at timestamptz not null default now(), validado_por uuid references public.perfiles(id), validado_at timestamptz, anulado_por uuid references public.perfiles(id), anulado_at timestamptz
);
create table if not exists public.recoleccion_detalle (
  id uuid primary key default gen_random_uuid(), recoleccion_id uuid not null references public.recolecciones(id) on delete cascade,
  categoria_id uuid not null references public.categorias_residuo(id), kg numeric(10,2) not null check (kg > 0), unique(recoleccion_id,categoria_id)
);
create index if not exists idx_recolecciones_fecha on public.recolecciones(fecha desc);
create index if not exists idx_recolecciones_salon on public.recolecciones(salon_id);

create or replace function public.recoleccion_reglas() returns trigger language plpgsql set search_path=public as $$
declare v_salon uuid;
begin
  if new.fecha > current_date then raise exception 'La fecha de recolección no puede ser futura.'; end if;
  new.periodo_id := public.periodo_de_fecha(new.fecha);
  -- El estudiante solo registra recolecciones de su propio salón
  if public.rol_actual() = 'estudiante' then
    select salon_id into v_salon from public.perfiles where id = auth.uid();
    if v_salon is null then raise exception 'No tienes un salón asignado; pide al administrador que te asigne uno.'; end if;
    if new.salon_id is distinct from v_salon or (tg_op = 'UPDATE' and old.salon_id is distinct from v_salon) then
      raise exception 'Solo puedes registrar o corregir recolecciones de tu salón.';
    end if;
  end if;
  if tg_op = 'INSERT' then new.estado := 'pendiente'; new.creado_por := auth.uid(); new.responsable_id := auth.uid(); return new; end if;
  if old.estado = 'anulada' then raise exception 'Esta recolección está anulada y no se puede modificar.'; end if;
  if old.estado = 'validada' and new.estado <> 'anulada' then raise exception 'Esta recolección ya fue validada; solo se puede anular.'; end if;
  if old.estado = 'validada' and (new.fecha, new.salon_id, new.punto_id) is distinct from (old.fecha, old.salon_id, old.punto_id) then raise exception 'Esta recolección ya fue validada; solo se puede anular.'; end if;
  if new.estado = 'validada' and old.estado = 'pendiente' then
    if not public.tiene_rol('admin','docente') then raise exception 'Solo docentes o administradores pueden validar.'; end if;
    new.validado_por := auth.uid(); new.validado_at := now();
  elsif new.estado = 'rechazada' and old.estado = 'pendiente' then
    if not public.tiene_rol('admin','docente') or length(trim(coalesce(new.comentario_validacion,''))) < 5 then raise exception 'El rechazo requiere un comentario de al menos 5 caracteres.'; end if;
    new.validado_por := auth.uid(); new.validado_at := now();
  elsif new.estado = 'pendiente' and old.estado = 'rechazada' then
    -- Corrección de una recolección rechazada: vuelve a revisión (RF-15)
    new.validado_por := null; new.validado_at := null;
  elsif new.estado = 'anulada' then
    if not public.tiene_rol('admin','docente') or length(trim(coalesce(new.comentario_validacion,''))) < 10 then raise exception 'La anulación requiere un motivo de al menos 10 caracteres.'; end if;
    new.anulado_por := auth.uid(); new.anulado_at := now();
  elsif new.estado is distinct from old.estado then raise exception 'Cambio de estado no permitido.'; end if;
  new.actualizado_por := auth.uid(); new.updated_at := now(); return new;
end $$;
drop trigger if exists trg_recoleccion_reglas on public.recolecciones;
create trigger trg_recoleccion_reglas before insert or update on public.recolecciones for each row execute function public.recoleccion_reglas();

create or replace function public.guardar_recoleccion(p_id uuid, p_fecha date, p_salon_id uuid, p_punto_id uuid, p_observaciones text, p_detalle jsonb, p_foto_ruta text default null) returns uuid language plpgsql set search_path=public as $$
declare v_id uuid; v_item jsonb;
begin
  if not public.tiene_rol('admin','docente','estudiante') then raise exception 'No tienes permiso para registrar recolecciones.'; end if;
  if coalesce(jsonb_array_length(p_detalle),0)=0 then raise exception 'Agrega al menos una categoría.'; end if;
  if p_id is null then insert into public.recolecciones(fecha,salon_id,punto_id,observaciones,foto_ruta) values(p_fecha,p_salon_id,p_punto_id,nullif(trim(p_observaciones),''),p_foto_ruta) returning id into v_id;
  else update public.recolecciones set fecha=p_fecha,salon_id=p_salon_id,punto_id=p_punto_id,observaciones=nullif(trim(p_observaciones),''),foto_ruta=coalesce(p_foto_ruta,foto_ruta),estado='pendiente' where id=p_id and estado in ('pendiente','rechazada') returning id into v_id; if v_id is null then raise exception 'No puedes editar esta recolección.'; end if; delete from public.recoleccion_detalle where recoleccion_id=v_id; end if;
  for v_item in select * from jsonb_array_elements(p_detalle) loop insert into public.recoleccion_detalle(recoleccion_id,categoria_id,kg) values(v_id,(v_item->>'categoria_id')::uuid,(v_item->>'kg')::numeric); end loop;
  return v_id;
end $$;
-- El detalle solo cambia mientras la recolección está pendiente o rechazada (trazabilidad RF-16)
create or replace function public.recoleccion_detalle_reglas() returns trigger language plpgsql set search_path=public as $$
declare v_estado text;
begin
  select estado into v_estado from public.recolecciones where id = coalesce(new.recoleccion_id, old.recoleccion_id);
  if v_estado is not null and v_estado not in ('pendiente','rechazada') then
    raise exception 'Solo se puede modificar el detalle de recolecciones pendientes o rechazadas.';
  end if;
  if tg_op = 'UPDATE' and new.recoleccion_id is distinct from old.recoleccion_id then
    raise exception 'No se puede mover el detalle a otra recolección.';
  end if;
  return coalesce(new, old);
end $$;
drop trigger if exists trg_recoleccion_detalle_reglas on public.recoleccion_detalle;
create trigger trg_recoleccion_detalle_reglas before insert or update or delete on public.recoleccion_detalle for each row execute function public.recoleccion_detalle_reglas();

create or replace function public.validar_recoleccion(p_id uuid,p_comentario text default null) returns void language plpgsql set search_path=public as $$ begin if not public.tiene_rol('admin','docente') then raise exception 'No tienes permiso para validar.'; end if; update public.recolecciones set estado='validada',comentario_validacion=nullif(trim(p_comentario),''),validado_por=auth.uid(),validado_at=now() where id=p_id and estado='pendiente'; if not found then raise exception 'La recolección no está pendiente.'; end if; end $$;
create or replace function public.rechazar_recoleccion(p_id uuid,p_comentario text) returns void language plpgsql set search_path=public as $$ begin if not public.tiene_rol('admin','docente') or length(trim(coalesce(p_comentario,'')))<5 then raise exception 'Debes indicar un comentario de al menos 5 caracteres.'; end if; update public.recolecciones set estado='rechazada',comentario_validacion=trim(p_comentario),validado_por=auth.uid(),validado_at=now() where id=p_id and estado='pendiente'; if not found then raise exception 'La recolección no está pendiente.'; end if; end $$;
create or replace function public.anular_recoleccion(p_id uuid,p_comentario text) returns void language plpgsql set search_path=public as $$ begin if not public.tiene_rol('admin','docente') or length(trim(coalesce(p_comentario,'')))<10 then raise exception 'Debes indicar un motivo de al menos 10 caracteres.'; end if; update public.recolecciones set estado='anulada',comentario_validacion=trim(p_comentario),anulado_por=auth.uid(),anulado_at=now() where id=p_id and estado <> 'anulada'; if not found then raise exception 'La recolección ya está anulada o no existe.'; end if; end $$;

create or replace view public.v_kg_recolectados_categoria with (security_invoker=true) as select d.categoria_id, sum(d.kg) kg_recolectados from public.recoleccion_detalle d join public.recolecciones r on r.id=d.recoleccion_id and r.estado='validada' group by d.categoria_id;
alter table public.recolecciones enable row level security; alter table public.recoleccion_detalle enable row level security;
drop policy if exists recolecciones_select on public.recolecciones; create policy recolecciones_select on public.recolecciones for select to authenticated using (public.rol_actual() is not null);
drop policy if exists recoleccion_detalle_select on public.recoleccion_detalle; create policy recoleccion_detalle_select on public.recoleccion_detalle for select to authenticated using (public.rol_actual() is not null);
-- Sin políticas DELETE sobre recolecciones: no se borran, se anulan (RF-16)
drop policy if exists recolecciones_write on public.recolecciones;
drop policy if exists recolecciones_insert on public.recolecciones; create policy recolecciones_insert on public.recolecciones for insert to authenticated with check (public.tiene_rol('admin','docente','estudiante'));
drop policy if exists recolecciones_update on public.recolecciones; create policy recolecciones_update on public.recolecciones for update to authenticated using (public.tiene_rol('admin','docente','estudiante')) with check (public.tiene_rol('admin','docente','estudiante'));
-- El detalle se reemplaza al editar (borrar + insertar); el trigger lo limita a pendientes/rechazadas
drop policy if exists recoleccion_detalle_write on public.recoleccion_detalle;
drop policy if exists recoleccion_detalle_insert on public.recoleccion_detalle; create policy recoleccion_detalle_insert on public.recoleccion_detalle for insert to authenticated with check (public.tiene_rol('admin','docente','estudiante'));
drop policy if exists recoleccion_detalle_update on public.recoleccion_detalle; create policy recoleccion_detalle_update on public.recoleccion_detalle for update to authenticated using (public.tiene_rol('admin','docente','estudiante')) with check (public.tiene_rol('admin','docente','estudiante'));
drop policy if exists recoleccion_detalle_delete on public.recoleccion_detalle; create policy recoleccion_detalle_delete on public.recoleccion_detalle for delete to authenticated using (public.tiene_rol('admin','docente','estudiante'));
-- Evidencias usan el bucket privado "soportes" creado por M6.
drop policy if exists recolecciones_storage_insert on storage.objects; create policy recolecciones_storage_insert on storage.objects for insert to authenticated with check (bucket_id='soportes' and name like 'recolecciones/%' and public.tiene_rol('admin','docente','estudiante'));
drop policy if exists recolecciones_storage_select on storage.objects; create policy recolecciones_storage_select on storage.objects for select to authenticated using (bucket_id='soportes' and name like 'recolecciones/%' and public.rol_actual() is not null);
