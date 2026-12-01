-- =========================================================
-- PRUEBAS · 02 PRUEBAS AUTOMATIZADAS DE BASE DE DATOS
-- Verifica reglas de negocio, permisos (RLS) e integración entre
-- módulos ejecutando las operaciones COMO cada rol.
--
-- Requisitos: scripts 00 … 08 + 99_seed.sql y los 4 usuarios de prueba
-- (ver 01_datos_prueba.sql). No necesita los datos de 01: crea los suyos
-- con categorías "Prueba Metal" / "Prueba Orgánico" para que los números
-- sean exactos. Si ya se ejecutó, corre antes 03_limpiar_datos_prueba.sql.
--
-- Resultado: la última consulta muestra una fila por caso con PASA / FALLA.
-- =========================================================

-- ---------- Infraestructura de pruebas (temporal, solo en esta sesión) ----------
drop table if exists pg_temp.resultados_pruebas;
drop table if exists pg_temp.ctx;
create temp table resultados_pruebas (orden serial, caso text, descripcion text, resultado text, detalle text);
create temp table ctx (k text primary key, v text);
grant all on ctx to authenticated;

create or replace function pg_temp.uid_de(p_email text) returns uuid language sql as
$$ select id from auth.users where email = p_email $$;

-- Ejecuta p_sql como el usuario p_email (con RLS). p_error = texto que debe contener
-- el error esperado; null = se espera que funcione.
create or replace function pg_temp.caso(p_caso text, p_desc text, p_email text, p_sql text, p_error text default null)
returns void language plpgsql as $$
declare v_err text; v_ok boolean;
begin
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.uid_de(p_email), 'role', 'authenticated')::text, true);
    if p_email is not null then set local role authenticated; end if;
    execute p_sql;
    reset role;
    perform set_config('request.jwt.claims', '', true);
  exception when others then v_err := sqlerrm;
  end;
  v_ok := case when p_error is null then v_err is null else v_err ilike '%' || p_error || '%' end;
  insert into resultados_pruebas (caso, descripcion, resultado, detalle) values (
    p_caso, p_desc, case when coalesce(v_ok, false) then 'PASA' else 'FALLA' end,
    case when p_error is null then coalesce('Error inesperado: ' || v_err, '')
         else coalesce('Error obtenido: ' || v_err, 'Se esperaba un error con "' || p_error || '" y la operación se aceptó') end);
end $$;

-- Evalúa una condición booleana como el usuario p_email (null = sin RLS).
create or replace function pg_temp.verificar(p_caso text, p_desc text, p_email text, p_cond text, p_valor text default null)
returns void language plpgsql as $$
declare v_ok boolean; v_val text; v_err text;
begin
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.uid_de(p_email), 'role', 'authenticated')::text, true);
    if p_email is not null then set local role authenticated; end if;
    execute 'select (' || p_cond || ')::boolean' into v_ok;
    if p_valor is not null then execute 'select (' || p_valor || ')::text' into v_val; end if;
    reset role;
    perform set_config('request.jwt.claims', '', true);
  exception when others then v_err := sqlerrm;
  end;
  insert into resultados_pruebas (caso, descripcion, resultado, detalle) values (
    p_caso, p_desc, case when coalesce(v_ok, false) and v_err is null then 'PASA' else 'FALLA' end,
    coalesce('Error: ' || v_err, 'Valor obtenido: ' || coalesce(v_val, '(condición falsa)')));
end $$;

-- ---------- Preparación (como superusuario, sin RLS) ----------
do $$
begin
  if pg_temp.uid_de('admin.prueba@ecoescuela.test') is null or pg_temp.uid_de('docente.prueba@ecoescuela.test') is null
     or pg_temp.uid_de('estudiante.prueba@ecoescuela.test') is null or pg_temp.uid_de('consulta.prueba@ecoescuela.test') is null then
    raise exception 'Faltan usuarios de prueba (ver 01_datos_prueba.sql).';
  end if;
  if exists (select 1 from public.categorias_residuo where nombre = 'Prueba Metal') then
    raise exception 'Ya hay datos de una ejecución anterior. Ejecuta 03_limpiar_datos_prueba.sql y vuelve a intentarlo.';
  end if;
end $$;

update public.perfiles set rol = 'admin', activo = true where correo = 'admin.prueba@ecoescuela.test';
update public.perfiles set rol = 'docente', activo = true where correo = 'docente.prueba@ecoescuela.test';
update public.perfiles set rol = 'consulta', activo = true where correo = 'consulta.prueba@ecoescuela.test';

insert into public.categorias_residuo (nombre, color, es_organico) values ('Prueba Metal', '#888888', false), ('Prueba Orgánico', '#5a7a2b', true);
insert into public.salones (grado, grupo, jornada) values ('8', 'PZ1', 'manana'), ('8', 'PZ2', 'manana');
insert into public.puntos_recoleccion (nombre) values ('Punto prueba automatizada');
insert into public.recolectoras (razon_social, nit) values ('Recolectora Prueba Automatizada', '900000001-1');

insert into ctx values
  ('metal', (select id::text from public.categorias_residuo where nombre = 'Prueba Metal')),
  ('org', (select id::text from public.categorias_residuo where nombre = 'Prueba Orgánico')),
  ('salon1', (select id::text from public.salones where grado = '8' and grupo = 'PZ1')),
  ('salon2', (select id::text from public.salones where grado = '8' and grupo = 'PZ2')),
  ('punto', (select id::text from public.puntos_recoleccion where nombre = 'Punto prueba automatizada')),
  ('recolectora', (select id::text from public.recolectoras where nit = '900000001-1')),
  ('d_compost', (select id::text from public.destinos_aprovechamiento where tipo = 'compostaje' limit 1)),
  ('d_reciclaje', (select id::text from public.destinos_aprovechamiento where tipo = 'reciclaje' limit 1));
update public.perfiles set rol = 'estudiante', activo = true, salon_id = (select v::uuid from ctx where k = 'salon1')
where correo = 'estudiante.prueba@ecoescuela.test';

-- Atajos legibles para las pruebas
create or replace function pg_temp.c(p_k text) returns uuid language sql as $$ select v::uuid from ctx where k = p_k $$;
grant execute on function pg_temp.c(text) to authenticated;

-- =========================================================
-- M1 · SEGURIDAD Y USUARIOS
-- =========================================================
select pg_temp.caso('M1-01', 'Estudiante intenta volverse administrador (debe ser ignorado por RLS)', 'estudiante.prueba@ecoescuela.test',
  $q$ update public.perfiles set rol = 'admin' where id = auth.uid() $q$);
select pg_temp.verificar('M1-01b', 'El rol del estudiante sigue siendo "estudiante"', null,
  $q$ (select rol from public.perfiles where correo = 'estudiante.prueba@ecoescuela.test') = 'estudiante' $q$,
  $q$ (select rol from public.perfiles where correo = 'estudiante.prueba@ecoescuela.test') $q$);
select pg_temp.caso('M1-02', 'Administrador no puede desactivarse a sí mismo', 'admin.prueba@ecoescuela.test',
  $q$ update public.perfiles set activo = false where id = auth.uid() $q$, 'propio rol');
select pg_temp.verificar('M1-03', 'Estudiante solo ve su propio perfil', 'estudiante.prueba@ecoescuela.test',
  $q$ (select count(*) from public.perfiles) = 1 $q$, $q$ (select count(*) from public.perfiles) $q$);
select pg_temp.verificar('M1-04', 'Docente ve todos los perfiles', 'docente.prueba@ecoescuela.test',
  $q$ (select count(*) from public.perfiles) >= 4 $q$, $q$ (select count(*) from public.perfiles) $q$);
update public.perfiles set activo = false where correo = 'consulta.prueba@ecoescuela.test';
select pg_temp.verificar('M1-05', 'Usuario desactivado no puede leer datos', 'consulta.prueba@ecoescuela.test',
  $q$ (select count(*) from public.categorias_residuo) = 0 $q$, $q$ (select count(*) from public.categorias_residuo) $q$);
update public.perfiles set activo = true where correo = 'consulta.prueba@ecoescuela.test';

-- =========================================================
-- M2 · CATÁLOGOS
-- =========================================================
select pg_temp.caso('M2-01', 'Docente no puede crear categorías', 'docente.prueba@ecoescuela.test',
  $q$ insert into public.categorias_residuo (nombre) values ('Categoría no autorizada') $q$, 'row-level security');
select pg_temp.caso('M2-02', 'Administrador crea una categoría nueva (ej. vidrio) sin tocar código', 'admin.prueba@ecoescuela.test',
  $q$ insert into public.categorias_residuo (nombre, color) values ('Prueba Vidrio', '#3a7bbf') $q$);
select pg_temp.caso('M2-03', 'No se permiten periodos con fechas cruzadas', 'admin.prueba@ecoescuela.test',
  $q$ insert into public.periodos (anio, nombre, fecha_inicio, fecha_fin) values (2026, 'PX', '2026-10-01', '2026-10-30') $q$, 'se cruzan');
select pg_temp.caso('M2-04', 'Docente no puede cambiar el periodo actual', 'docente.prueba@ecoescuela.test',
  $q$ select public.activar_periodo((select id from public.periodos limit 1)) $q$, 'administrador');
select pg_temp.verificar('M2-05', 'Estudiante puede leer los catálogos', 'estudiante.prueba@ecoescuela.test',
  $q$ (select count(*) from public.categorias_residuo where activo) > 0 $q$);

-- =========================================================
-- M3 · REGISTRO DE RECOLECCIÓN
-- =========================================================
select pg_temp.caso('M3-01', 'Estudiante registra recolección con varias líneas', 'estudiante.prueba@ecoescuela.test',
  $q$ insert into ctx select 'r1', public.guardar_recoleccion(null, current_date - 3, pg_temp.c('salon1'), pg_temp.c('punto'), 'R1',
       jsonb_build_array(jsonb_build_object('categoria_id', pg_temp.c('metal'), 'kg', 20), jsonb_build_object('categoria_id', pg_temp.c('org'), 'kg', 15)))::text $q$);
select pg_temp.verificar('M3-01b', 'Queda pendiente, con el estudiante como responsable', null,
  $q$ (select estado = 'pendiente' and responsable_id = pg_temp.uid_de('estudiante.prueba@ecoescuela.test') from public.recolecciones where id = pg_temp.c('r1')) $q$,
  $q$ (select estado from public.recolecciones where id = pg_temp.c('r1')) $q$);
select pg_temp.caso('M3-02', 'Rechaza fecha futura (RF-18)', 'estudiante.prueba@ecoescuela.test',
  $q$ select public.guardar_recoleccion(null, current_date + 1, pg_temp.c('salon1'), pg_temp.c('punto'), null,
       jsonb_build_array(jsonb_build_object('categoria_id', pg_temp.c('metal'), 'kg', 1))) $q$, 'futura');
select pg_temp.caso('M3-03', 'Rechaza cantidad en cero (RF-18)', 'estudiante.prueba@ecoescuela.test',
  $q$ select public.guardar_recoleccion(null, current_date, pg_temp.c('salon1'), pg_temp.c('punto'), null,
       jsonb_build_array(jsonb_build_object('categoria_id', pg_temp.c('metal'), 'kg', 0))) $q$, 'check');
select pg_temp.caso('M3-04', 'Rechaza la misma categoría dos veces en un registro', 'estudiante.prueba@ecoescuela.test',
  $q$ select public.guardar_recoleccion(null, current_date, pg_temp.c('salon1'), pg_temp.c('punto'), null,
       jsonb_build_array(jsonb_build_object('categoria_id', pg_temp.c('metal'), 'kg', 1), jsonb_build_object('categoria_id', pg_temp.c('metal'), 'kg', 2))) $q$, 'duplicate');
select pg_temp.caso('M3-05', 'Rol consulta no puede registrar recolecciones', 'consulta.prueba@ecoescuela.test',
  $q$ select public.guardar_recoleccion(null, current_date, pg_temp.c('salon1'), pg_temp.c('punto'), null,
       jsonb_build_array(jsonb_build_object('categoria_id', pg_temp.c('metal'), 'kg', 1))) $q$, 'permiso');
select pg_temp.caso('M3-06', 'Estudiante no puede validar', 'estudiante.prueba@ecoescuela.test',
  $q$ select public.validar_recoleccion(pg_temp.c('r1')) $q$, 'permiso');
select pg_temp.caso('M3-07', 'Docente valida la recolección (RF-15)', 'docente.prueba@ecoescuela.test',
  $q$ select public.validar_recoleccion(pg_temp.c('r1'), 'Peso verificado') $q$);
select pg_temp.verificar('M3-07b', 'Guarda quién y cuándo validó (RF-16)', null,
  $q$ (select estado = 'validada' and validado_por = pg_temp.uid_de('docente.prueba@ecoescuela.test') and validado_at is not null from public.recolecciones where id = pg_temp.c('r1')) $q$);
select pg_temp.caso('M3-08', 'Una recolección validada no se puede editar', 'estudiante.prueba@ecoescuela.test',
  $q$ select public.guardar_recoleccion(pg_temp.c('r1'), current_date - 3, pg_temp.c('salon1'), pg_temp.c('punto'), null,
       jsonb_build_array(jsonb_build_object('categoria_id', pg_temp.c('metal'), 'kg', 99))) $q$, 'No puedes editar');

select pg_temp.caso('M3-09a', 'Estudiante registra R2 (para rechazo)', 'estudiante.prueba@ecoescuela.test',
  $q$ insert into ctx select 'r2', public.guardar_recoleccion(null, current_date - 2, pg_temp.c('salon1'), pg_temp.c('punto'), 'R2',
       jsonb_build_array(jsonb_build_object('categoria_id', pg_temp.c('metal'), 'kg', 5)))::text $q$);
select pg_temp.caso('M3-09', 'Rechazo exige comentario de al menos 5 caracteres', 'docente.prueba@ecoescuela.test',
  $q$ select public.rechazar_recoleccion(pg_temp.c('r2'), 'no') $q$, 'al menos 5');
select pg_temp.caso('M3-10', 'Docente rechaza con comentario', 'docente.prueba@ecoescuela.test',
  $q$ select public.rechazar_recoleccion(pg_temp.c('r2'), 'El peso no coincide') $q$);
select pg_temp.caso('M3-11a', 'Estudiante registra R3 (para anular) y R4 (queda pendiente)', 'estudiante.prueba@ecoescuela.test',
  $q$ insert into ctx select 'r3', public.guardar_recoleccion(null, current_date - 1, pg_temp.c('salon1'), pg_temp.c('punto'), 'R3',
       jsonb_build_array(jsonb_build_object('categoria_id', pg_temp.c('metal'), 'kg', 7)))::text;
     insert into ctx select 'r4', public.guardar_recoleccion(null, current_date - 1, pg_temp.c('salon1'), pg_temp.c('punto'), 'R4',
       jsonb_build_array(jsonb_build_object('categoria_id', pg_temp.c('metal'), 'kg', 100)))::text $q$);
select pg_temp.caso('M3-11', 'Anulación exige motivo de al menos 10 caracteres', 'docente.prueba@ecoescuela.test',
  $q$ select public.anular_recoleccion(pg_temp.c('r3'), 'corto') $q$, 'al menos 10');
select pg_temp.caso('M3-12', 'Docente anula con motivo', 'docente.prueba@ecoescuela.test',
  $q$ select public.anular_recoleccion(pg_temp.c('r3'), 'Registro duplicado por error') $q$);

-- =========================================================
-- INTEGRACIÓN M3 → M4 · inventario (RF-21)
-- =========================================================
select pg_temp.verificar('INT-01', 'Inventario solo cuenta recolecciones validadas (20 kg metal; ignora rechazada, anulada y pendiente)', 'docente.prueba@ecoescuela.test',
  $q$ (select kg_recolectado from public.v_inventario_categoria where categoria_id = pg_temp.c('metal')) = 20 $q$,
  $q$ (select kg_recolectado from public.v_inventario_categoria where categoria_id = pg_temp.c('metal')) $q$);

-- =========================================================
-- M4 · CLASIFICACIÓN Y APROVECHAMIENTO
-- =========================================================
select pg_temp.caso('M4-01', 'Estudiante no puede registrar movimientos', 'estudiante.prueba@ecoescuela.test',
  $q$ insert into public.movimientos_aprovechamiento (categoria_id, destino_id, kg) values (pg_temp.c('metal'), pg_temp.c('d_reciclaje'), 1) $q$, 'row-level security');
select pg_temp.caso('M4-02a', 'Docente crea un lote de almacenamiento de metal (RF-20)', 'docente.prueba@ecoescuela.test',
  $q$ with x as (insert into public.lotes_almacenamiento (nombre, categoria_id) values ('Lote metal prueba', pg_temp.c('metal')) returning id) insert into ctx select 'lote', id::text from x $q$);
select pg_temp.caso('M4-02', 'Movimiento con categoría distinta a la del lote es rechazado', 'docente.prueba@ecoescuela.test',
  $q$ insert into public.movimientos_aprovechamiento (categoria_id, destino_id, lote_id, kg) values (pg_temp.c('org'), pg_temp.c('d_reciclaje'), pg_temp.c('lote'), 1) $q$, 'no coincide');
select pg_temp.caso('M4-03', 'Rechaza movimientos con fecha futura', 'docente.prueba@ecoescuela.test',
  $q$ insert into public.movimientos_aprovechamiento (fecha, categoria_id, destino_id, kg) values (current_date + 1, pg_temp.c('metal'), pg_temp.c('d_reciclaje'), 1) $q$, 'futura');
select pg_temp.caso('M4-04a', 'El compostaje no se registra directo en M4: se hace creando un lote de compost en M5', 'docente.prueba@ecoescuela.test',
  $q$ insert into public.movimientos_aprovechamiento (categoria_id, destino_id, kg) values (pg_temp.c('org'), pg_temp.c('d_compost'), 10) $q$, 'lote de compost');
select pg_temp.caso('M4-04', 'Docente envía 10 kg de orgánico a compostaje con un lote de compost (RF-19, RF-26)', 'docente.prueba@ecoescuela.test',
  $q$ with x as (insert into public.lotes_compost (nombre, categoria_id, kg_organico_ingresado) values ('Compostera M4 prueba', pg_temp.c('org'), 10) returning id) insert into ctx select 'compost_m4', id::text from x $q$);
select pg_temp.verificar('M4-04b', 'Inventario orgánico: 15 recolectado − 10 compostado = 5 disponible', 'docente.prueba@ecoescuela.test',
  $q$ (select kg_compostado = 10 and kg_disponible = 5 from public.v_inventario_categoria where categoria_id = pg_temp.c('org')) $q$,
  $q$ (select 'compostado=' || kg_compostado || ' disponible=' || kg_disponible from public.v_inventario_categoria where categoria_id = pg_temp.c('org')) $q$);
select pg_temp.caso('M4-05', 'No permite enviar a compostaje más de lo disponible (5 kg; intenta 50)', 'docente.prueba@ecoescuela.test',
  $q$ insert into public.lotes_compost (nombre, categoria_id, kg_organico_ingresado) values ('Compostera excedida', pg_temp.c('org'), 50) $q$, 'disponible');
select pg_temp.caso('M4-05b', 'El movimiento de un lote de compost no se borra desde M4', 'admin.prueba@ecoescuela.test',
  $q$ delete from public.movimientos_aprovechamiento where lote_compost_id = pg_temp.c('compost_m4') $q$, 'lote de compost');
select pg_temp.caso('M4-06a', 'Docente cierra el lote', 'docente.prueba@ecoescuela.test',
  $q$ update public.lotes_almacenamiento set estado = 'cerrado' where id = pg_temp.c('lote') $q$);
select pg_temp.caso('M4-06', 'No se agregan movimientos a un lote cerrado', 'docente.prueba@ecoescuela.test',
  $q$ insert into public.movimientos_aprovechamiento (categoria_id, destino_id, lote_id, kg) values (pg_temp.c('metal'), pg_temp.c('d_reciclaje'), pg_temp.c('lote'), 1) $q$, 'abierto');
select pg_temp.verificar('M4-07', 'Consulta puede ver el historial de movimientos (RF-22)', 'consulta.prueba@ecoescuela.test',
  $q$ (select count(*) from public.movimientos_aprovechamiento where categoria_id = pg_temp.c('org')) >= 1 $q$);

-- =========================================================
-- M5 · COMPOSTAJE Y HUERTO
-- =========================================================
select pg_temp.caso('M5-01', 'Docente crea cama y cultivo (RF-23, RF-24)', 'docente.prueba@ecoescuela.test',
  $q$ with x as (insert into public.camas_huerto (nombre) values ('Cama prueba automatizada') returning id) insert into ctx select 'cama', id::text from x;
     insert into public.cultivos (cama_id, tipo, especie, fecha_siembra, cosecha_estimada) values (pg_temp.c('cama'), 'verdura', 'Lechuga', current_date - 10, current_date + 40) $q$);
select pg_temp.caso('M5-02', 'Estudiante registra un cultivo (RF-24 lo permite al estudiante)', 'estudiante.prueba@ecoescuela.test',
  $q$ insert into public.cultivos (cama_id, tipo, especie) values (pg_temp.c('cama'), 'planta', 'Albahaca') $q$);
select pg_temp.caso('M5-03', 'Cosecha estimada anterior a la siembra es rechazada', 'docente.prueba@ecoescuela.test',
  $q$ insert into public.cultivos (cama_id, tipo, especie, fecha_siembra, cosecha_estimada) values (pg_temp.c('cama'), 'fruto', 'Tomate', current_date, current_date - 5) $q$, 'check');
insert into ctx select 'org_compostado_antes', kg_compostado::text from public.v_inventario_categoria where categoria_id = (select v::uuid from ctx where k = 'org');
select pg_temp.caso('M5-04a', 'Docente crea un lote de compost con 4 kg de orgánico (RF-26)', 'docente.prueba@ecoescuela.test',
  $q$ with x as (insert into public.lotes_compost (nombre, categoria_id, kg_organico_ingresado) values ('Compostera prueba', pg_temp.c('org'), 4) returning id) insert into ctx select 'compost', id::text from x $q$);
select pg_temp.verificar('M5-04', 'Los kg del lote de compost se descuentan del inventario de M4 (RF-26 "enlazado con M4")', 'docente.prueba@ecoescuela.test',
  $q$ (select kg_compostado from public.v_inventario_categoria where categoria_id = pg_temp.c('org')) = (select v::numeric + 4 from ctx where k = 'org_compostado_antes') $q$,
  $q$ (select 'compostado=' || kg_compostado from public.v_inventario_categoria where categoria_id = pg_temp.c('org')) $q$);
select pg_temp.caso('M5-05', 'Estudiante registra lectura diaria de bitácora (RF-27)', 'estudiante.prueba@ecoescuela.test',
  $q$ insert into public.bitacora_compost (lote_id, temperatura_c, humedad_pct, ph, olor, color, volteo, calidad) values (pg_temp.c('compost'), 55, 50, 7, 'Tierra', 'Café', true, 'buena') $q$);
select pg_temp.verificar('M5-05b', 'La lectura queda con origen "manual" (RF-28)', null,
  $q$ (select origen from public.bitacora_compost where lote_id = pg_temp.c('compost') limit 1) = 'manual' $q$);
select pg_temp.caso('M5-06', 'pH fuera de 0–14 es rechazado', 'estudiante.prueba@ecoescuela.test',
  $q$ insert into public.bitacora_compost (lote_id, ph) values (pg_temp.c('compost'), 15) $q$, 'check');
select pg_temp.caso('M5-07', 'No se aplica compost de un lote todavía activo', 'docente.prueba@ecoescuela.test',
  $q$ insert into public.aplicaciones_compost (lote_id, cama_id, kg) values (pg_temp.c('compost'), pg_temp.c('cama'), 2) $q$, 'maduro');
select pg_temp.caso('M5-08', 'Lote maduro se aplica a una cama (RF-30)', 'docente.prueba@ecoescuela.test',
  $q$ update public.lotes_compost set estado = 'maduro' where id = pg_temp.c('compost');
     insert into public.aplicaciones_compost (lote_id, cama_id, kg) values (pg_temp.c('compost'), pg_temp.c('cama'), 2) $q$);
select pg_temp.caso('M5-09', 'No se aplican más kg de los que tiene el lote (4 kg; intenta 50)', 'docente.prueba@ecoescuela.test',
  $q$ insert into public.aplicaciones_compost (lote_id, cama_id, kg) values (pg_temp.c('compost'), pg_temp.c('cama'), 50) $q$, 'kg');

-- =========================================================
-- M6 · VENTAS + INTEGRACIÓN CON M4 (RF-36)
-- =========================================================
select pg_temp.caso('M6-01', 'No se guarda una venta sin soporte (RF-32)', 'admin.prueba@ecoescuela.test',
  $q$ select public.guardar_venta(null, current_date, pg_temp.c('recolectora'), null,
       jsonb_build_array(jsonb_build_object('categoria_id', pg_temp.c('metal'), 'kg', 1, 'precio_kg', 100)), '[]'::jsonb) $q$, 'soporte');
select pg_temp.caso('INT-02', 'No se vende más de lo disponible en inventario (20 kg metal; intenta 500)', 'admin.prueba@ecoescuela.test',
  $q$ select public.guardar_venta(null, current_date, pg_temp.c('recolectora'), null,
       jsonb_build_array(jsonb_build_object('categoria_id', pg_temp.c('metal'), 'kg', 500, 'precio_kg', 100)),
       jsonb_build_array(jsonb_build_object('ruta', 'ventas/prueba/t1.jpg', 'nombre_archivo', 't1.jpg', 'tipo', 'image/jpeg'))) $q$, 'Inventario insuficiente');
select pg_temp.caso('INT-03', 'Docente registra venta de 10 kg de metal a $800/kg con soporte (RF-31)', 'docente.prueba@ecoescuela.test',
  $q$ insert into ctx select 'venta', public.guardar_venta(null, current_date, pg_temp.c('recolectora'), 'Venta de prueba',
       jsonb_build_array(jsonb_build_object('categoria_id', pg_temp.c('metal'), 'kg', 10, 'precio_kg', 800)),
       jsonb_build_array(jsonb_build_object('ruta', 'ventas/prueba/t2.jpg', 'nombre_archivo', 't2.jpg', 'tipo', 'image/jpeg')))::text $q$);
select pg_temp.verificar('INT-03b', 'Total calculado = $8.000 y el inventario de metal baja a 10 kg (RF-36)', 'docente.prueba@ecoescuela.test',
  $q$ (select total = 8000 from public.ventas where id = pg_temp.c('venta'))
      and (select kg_vendido = 10 and kg_disponible = 10 from public.v_inventario_categoria where categoria_id = pg_temp.c('metal')) $q$,
  $q$ (select 'total=' || (select total from public.ventas where id = pg_temp.c('venta')) || ' vendido=' || kg_vendido || ' disponible=' || kg_disponible from public.v_inventario_categoria where categoria_id = pg_temp.c('metal')) $q$);
select pg_temp.caso('M6-02', 'Docente no puede validar ventas', 'docente.prueba@ecoescuela.test',
  $q$ update public.ventas set estado = 'validada' where id = pg_temp.c('venta') $q$, 'administrador');
select pg_temp.caso('M6-03', 'Administrador valida la venta', 'admin.prueba@ecoescuela.test',
  $q$ update public.ventas set estado = 'validada' where id = pg_temp.c('venta') $q$);
select pg_temp.caso('M6-04', 'Venta validada no se puede editar (RF-35)', 'admin.prueba@ecoescuela.test',
  $q$ update public.ventas set observaciones = 'cambio' where id = pg_temp.c('venta') $q$, 'solo anular');
select pg_temp.caso('M6-05', 'No se agregan líneas ni soportes a una venta validada', 'admin.prueba@ecoescuela.test',
  $q$ insert into public.venta_soportes (venta_id, ruta, nombre_archivo, tipo) values (pg_temp.c('venta'), 'ventas/prueba/t3.jpg', 't3.jpg', 'image/jpeg') $q$, 'validada o anulada');
select pg_temp.caso('M6-06', 'Anular sin justificación es rechazado', 'admin.prueba@ecoescuela.test',
  $q$ update public.ventas set estado = 'anulada' where id = pg_temp.c('venta') $q$, 'check');
select pg_temp.caso('M6-07', 'Administrador anula con justificación', 'admin.prueba@ecoescuela.test',
  $q$ update public.ventas set estado = 'anulada', justificacion_anulacion = 'Recolectora devolvió el material' where id = pg_temp.c('venta') $q$);
select pg_temp.verificar('INT-04', 'La venta anulada devuelve los 10 kg al inventario', 'docente.prueba@ecoescuela.test',
  $q$ (select kg_vendido = 0 and kg_disponible = 20 from public.v_inventario_categoria where categoria_id = pg_temp.c('metal')) $q$,
  $q$ (select 'vendido=' || kg_vendido || ' disponible=' || kg_disponible from public.v_inventario_categoria where categoria_id = pg_temp.c('metal')) $q$);
select pg_temp.caso('M6-08', 'Rechaza ventas con fecha futura', 'admin.prueba@ecoescuela.test',
  $q$ select public.guardar_venta(null, current_date + 1, pg_temp.c('recolectora'), null,
       jsonb_build_array(jsonb_build_object('categoria_id', pg_temp.c('metal'), 'kg', 1, 'precio_kg', 100)),
       jsonb_build_array(jsonb_build_object('ruta', 'ventas/prueba/t4.jpg', 'nombre_archivo', 't4.jpg', 'tipo', 'image/jpeg'))) $q$, 'futura');
select pg_temp.verificar('M6-09', 'Estudiante no ve ventas ni soportes (RF-34)', 'estudiante.prueba@ecoescuela.test',
  $q$ (select count(*) from public.ventas) = 0 and (select count(*) from public.venta_soportes) = 0 $q$);
select pg_temp.verificar('M6-10', 'Rol consulta ve ventas y el resumen para M7/M8', 'consulta.prueba@ecoescuela.test',
  $q$ (select count(*) from public.v_ventas_resumen where id = pg_temp.c('venta')) = 1 $q$);

-- =========================================================
-- M3 · REGLAS DE CORRECCIÓN Y PERMISOS ADICIONALES
-- (al final porque si fallan pueden alterar los números de arriba)
-- =========================================================
select pg_temp.caso('M3-13', 'Estudiante corrige una recolección rechazada (RF-15)', 'estudiante.prueba@ecoescuela.test',
  $q$ select public.guardar_recoleccion(pg_temp.c('r2'), current_date - 2, pg_temp.c('salon1'), pg_temp.c('punto'), 'R2 corregida',
       jsonb_build_array(jsonb_build_object('categoria_id', pg_temp.c('metal'), 'kg', 6))) $q$);
select pg_temp.caso('M3-14', 'La recolección corregida vuelve a revisión y el docente puede validarla', 'docente.prueba@ecoescuela.test',
  $q$ select public.validar_recoleccion(pg_temp.c('r2'), 'Corrección aceptada') $q$);
select pg_temp.caso('M3-15', 'Anular una recolección ya anulada avisa con error', 'docente.prueba@ecoescuela.test',
  $q$ select public.anular_recoleccion(pg_temp.c('r3'), 'Segundo intento de anulación') $q$, 'anulada');
select pg_temp.caso('M3-16', 'Estudiante no puede registrar recolecciones de otro salón', 'estudiante.prueba@ecoescuela.test',
  $q$ select public.guardar_recoleccion(null, current_date, pg_temp.c('salon2'), pg_temp.c('punto'), null,
       jsonb_build_array(jsonb_build_object('categoria_id', pg_temp.c('metal'), 'kg', 1))) $q$, 'salón');
select pg_temp.caso('M3-17a', 'Estudiante intenta cambiar los kg de una recolección validada', 'estudiante.prueba@ecoescuela.test',
  $q$ update public.recoleccion_detalle set kg = 999 where recoleccion_id = pg_temp.c('r1') $q$, 'pendientes o rechazadas');
select pg_temp.verificar('M3-17', 'Los kg de una recolección validada no cambian (trazabilidad RF-16)', null,
  $q$ (select sum(kg) from public.recoleccion_detalle where recoleccion_id = pg_temp.c('r1')) = 35 $q$,
  $q$ (select sum(kg) from public.recoleccion_detalle where recoleccion_id = pg_temp.c('r1')) $q$);
select pg_temp.caso('M3-18a', 'Estudiante intenta borrar una recolección validada', 'estudiante.prueba@ecoescuela.test',
  $q$ delete from public.recolecciones where id = pg_temp.c('r1') $q$);
select pg_temp.verificar('M3-18', 'Las recolecciones no se pueden borrar; solo anular (RF-16)', null,
  $q$ exists (select 1 from public.recolecciones where id = pg_temp.c('r1')) $q$);
select pg_temp.caso('M3-19', 'Docente anula una recolección ya validada (RF-16)', 'docente.prueba@ecoescuela.test',
  $q$ select public.anular_recoleccion(pg_temp.c('r1'), 'Báscula descalibrada ese día') $q$);
select pg_temp.verificar('M3-19b', 'Al anularla sus kg salen del inventario y el faltante queda visible (no se oculta en 0)', 'docente.prueba@ecoescuela.test',
  $q$ (select kg_disponible < 0 from public.v_inventario_categoria where categoria_id = pg_temp.c('org')) $q$,
  $q$ (select 'disponible=' || kg_disponible from public.v_inventario_categoria where categoria_id = pg_temp.c('org')) $q$);

reset role;
select set_config('request.jwt.claims', '', false);

-- ---------- Resultado ----------
select caso, resultado, descripcion, detalle from resultados_pruebas order by orden;
