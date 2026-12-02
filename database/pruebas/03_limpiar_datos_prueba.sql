-- =========================================================
-- PRUEBAS · 03 LIMPIAR DATOS DE PRUEBA
-- Borra todo lo creado por 01_datos_prueba.sql y 02_pruebas_automatizadas.sql
-- (registros de los 4 usuarios de prueba y catálogos marcados como prueba).
-- Los usuarios de prueba NO se borran; elimínalos desde Authentication → Users si quieres.
-- =========================================================
begin;

create temp table usuarios_prueba on commit drop as
select id from auth.users where email in (
  'admin.prueba@ecoescuela.test', 'docente.prueba@ecoescuela.test',
  'estudiante.prueba@ecoescuela.test', 'consulta.prueba@ecoescuela.test');

-- Las ventas validadas/anuladas están protegidas por triggers; se desactivan solo durante la limpieza
alter table public.venta_soportes disable trigger user;
alter table public.venta_detalle disable trigger user;
alter table public.ventas disable trigger user;

delete from public.venta_soportes where venta_id in (select id from public.ventas where creado_por in (select id from usuarios_prueba));
delete from public.venta_detalle where venta_id in (select id from public.ventas where creado_por in (select id from usuarios_prueba));
delete from public.ventas where creado_por in (select id from usuarios_prueba);

alter table public.venta_soportes enable trigger user;
alter table public.venta_detalle enable trigger user;
alter table public.ventas enable trigger user;

-- M3 (el detalle se borra en cascada)
delete from public.recolecciones where creado_por in (select id from usuarios_prueba);

-- M5
delete from public.aplicaciones_compost where registrado_por in (select id from usuarios_prueba)
  or lote_id in (select id from public.lotes_compost where creado_por in (select id from usuarios_prueba));
delete from public.lotes_compost where creado_por in (select id from usuarios_prueba);   -- la bitácora y su movimiento de M4 se borran en cascada
delete from public.cultivos where registrado_por in (select id from usuarios_prueba)
  or cama_id in (select id from public.camas_huerto where nombre ilike '%prueba%');
delete from public.camas_huerto where nombre ilike '%prueba%';

-- M4 (va después de M5: al borrar un lote de compost se borra en cascada su movimiento de compostaje)
delete from public.movimientos_aprovechamiento where registrado_por in (select id from usuarios_prueba);
delete from public.lotes_almacenamiento where creado_por in (select id from usuarios_prueba);

-- Catálogos de prueba
update public.perfiles set salon_id = null where id in (select id from usuarios_prueba);
update public.salones set docente_id = null where docente_id in (select id from usuarios_prueba);
delete from public.salones where (grado, grupo) in (('6', 'PA'), ('7', 'PB'), ('10', 'PC'), ('8', 'PZ1'), ('8', 'PZ2'));
delete from public.puntos_recoleccion where nombre = 'Punto prueba automatizada';
delete from public.recolectoras where nit in ('900999001-1', '900000001-1');
delete from public.categorias_residuo where nombre in ('Prueba Metal', 'Prueba Orgánico', 'Prueba Vidrio');

commit;

select 'Datos de prueba eliminados' as resultado;
