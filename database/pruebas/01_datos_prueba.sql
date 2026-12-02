-- =========================================================
-- PRUEBAS · 01 DATOS DE PRUEBA
-- Llena todos los módulos con datos realistas y conectados entre sí
-- para probar la aplicación desde la interfaz (plan de pruebas).
--
-- ANTES DE EJECUTAR (proyecto Supabase de pruebas, no producción):
--   1. Ejecuta los scripts 00 … 08 y 99_seed.sql.
--   2. Authentication → Users → "Add user" (marca Auto Confirm) con estos correos:
--        admin.prueba@ecoescuela.test
--        docente.prueba@ecoescuela.test
--        estudiante.prueba@ecoescuela.test
--        consulta.prueba@ecoescuela.test
--   3. Ejecuta este archivo completo en el SQL Editor.
-- Para borrar estos datos: 03_limpiar_datos_prueba.sql
--
-- Cómo funciona: cada bloque "se hace pasar" por un usuario con
-- set_config('request.jwt.claims', ...), así auth.uid() devuelve ese
-- usuario y las reglas (triggers y funciones) se aplican igual que en la app.
-- =========================================================

do $$
declare
  v_admin uuid; v_docente uuid; v_estudiante uuid; v_consulta uuid;
  s_6 uuid; s_7 uuid; s_10 uuid;
  p_patio uuid; p_acopio uuid;
  c_pla uuid; c_car uuid; c_pap uuid; c_org uuid;
  d_rec uuid; d_com uuid; d_reu uuid;
  r_rec uuid; v_id uuid; v_lote uuid; v_cama1 uuid; v_cama2 uuid; v_compA uuid; v_compB uuid;
begin
  -- ---------- Usuarios ----------
  select id into v_admin from auth.users where email = 'admin.prueba@ecoescuela.test';
  select id into v_docente from auth.users where email = 'docente.prueba@ecoescuela.test';
  select id into v_estudiante from auth.users where email = 'estudiante.prueba@ecoescuela.test';
  select id into v_consulta from auth.users where email = 'consulta.prueba@ecoescuela.test';
  if v_admin is null or v_docente is null or v_estudiante is null or v_consulta is null then
    raise exception 'Faltan usuarios de prueba. Créalos primero en Authentication → Users (ver encabezado del archivo).';
  end if;
  if exists (select 1 from public.recolecciones where creado_por in (v_estudiante, v_docente)) then
    raise exception 'Los datos de prueba ya existen. Ejecuta 03_limpiar_datos_prueba.sql antes de volver a cargarlos.';
  end if;

  update public.perfiles set rol = 'admin', activo = true, nombre = 'Ana Administradora (prueba)' where id = v_admin;
  update public.perfiles set rol = 'docente', activo = true, nombre = 'Diego Docente (prueba)' where id = v_docente;
  update public.perfiles set rol = 'consulta', activo = true, nombre = 'Carla Consulta (prueba)' where id = v_consulta;

  -- ---------- M2 · Catálogos (como administrador) ----------
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);

  insert into public.salones (grado, grupo, jornada, docente_id) values
    ('6', 'PA', 'manana', v_docente), ('7', 'PB', 'manana', null), ('10', 'PC', 'tarde', null)
  on conflict on constraint salones_unicos do nothing;
  select id into s_6 from public.salones where grado = '6' and grupo = 'PA' and jornada = 'manana';
  select id into s_7 from public.salones where grado = '7' and grupo = 'PB' and jornada = 'manana';
  select id into s_10 from public.salones where grado = '10' and grupo = 'PC' and jornada = 'tarde';

  update public.perfiles set rol = 'estudiante', activo = true, nombre = 'Esteban Estudiante (prueba)', salon_id = s_6 where id = v_estudiante;

  insert into public.recolectoras (razon_social, nit, contacto_nombre, telefono)
  values ('Recicladora de Prueba SAS', '900999001-1', 'Pedro Prueba', '3000000000')
  on conflict (nit) do nothing;
  select id into r_rec from public.recolectoras where nit = '900999001-1';

  select id into p_patio from public.puntos_recoleccion where nombre = 'Punto ecológico patio central';
  select id into p_acopio from public.puntos_recoleccion where nombre = 'Centro de acopio';
  select id into c_pla from public.categorias_residuo where nombre = 'Plástico';
  select id into c_car from public.categorias_residuo where nombre = 'Cartón';
  select id into c_pap from public.categorias_residuo where nombre = 'Papel';
  select id into c_org from public.categorias_residuo where nombre = 'Orgánico';
  select id into d_rec from public.destinos_aprovechamiento where tipo = 'reciclaje' limit 1;
  select id into d_com from public.destinos_aprovechamiento where tipo = 'compostaje' limit 1;
  select id into d_reu from public.destinos_aprovechamiento where tipo = 'reutilizacion' limit 1;
  if p_patio is null or c_pla is null or d_rec is null then
    raise exception 'Faltan catálogos base. Ejecuta primero 99_seed.sql.';
  end if;

  -- ---------- M3 · Recolecciones ----------
  -- El estudiante registra las de su salón (6°PA)
  perform set_config('request.jwt.claims', json_build_object('sub', v_estudiante, 'role', 'authenticated')::text, true);
  perform public.guardar_recoleccion(null, date '2026-09-15', s_6, p_patio, 'Jornada de reciclaje semanal', jsonb_build_array(
    jsonb_build_object('categoria_id', c_pla, 'kg', 12.5), jsonb_build_object('categoria_id', c_pap, 'kg', 8)));
  perform public.guardar_recoleccion(null, date '2026-10-06', s_6, p_patio, null, jsonb_build_array(
    jsonb_build_object('categoria_id', c_pla, 'kg', 9), jsonb_build_object('categoria_id', c_org, 'kg', 14)));
  perform public.guardar_recoleccion(null, date '2026-11-03', s_6, p_acopio, 'Cajas de la tienda escolar', jsonb_build_array(
    jsonb_build_object('categoria_id', c_car, 'kg', 18)));
  perform public.guardar_recoleccion(null, date '2026-11-20', s_6, p_patio, 'Pendiente de revisión', jsonb_build_array(
    jsonb_build_object('categoria_id', c_pla, 'kg', 4.5)));

  -- El docente registra las de otros salones
  perform set_config('request.jwt.claims', json_build_object('sub', v_docente, 'role', 'authenticated')::text, true);
  perform public.guardar_recoleccion(null, date '2026-09-22', s_7, p_patio, null, jsonb_build_array(
    jsonb_build_object('categoria_id', c_pla, 'kg', 15), jsonb_build_object('categoria_id', c_car, 'kg', 6)));
  perform public.guardar_recoleccion(null, date '2026-10-14', s_10, p_acopio, null, jsonb_build_array(
    jsonb_build_object('categoria_id', c_pla, 'kg', 22), jsonb_build_object('categoria_id', c_org, 'kg', 30)));
  perform public.guardar_recoleccion(null, date '2026-11-12', s_10, p_patio, null, jsonb_build_array(
    jsonb_build_object('categoria_id', c_pap, 'kg', 11), jsonb_build_object('categoria_id', c_car, 'kg', 9)));
  perform public.guardar_recoleccion(null, date '2026-11-18', s_7, p_patio, 'Peso mal anotado', jsonb_build_array(
    jsonb_build_object('categoria_id', c_pla, 'kg', 40)));
  perform public.guardar_recoleccion(null, date '2026-11-19', s_7, p_acopio, 'Registro duplicado', jsonb_build_array(
    jsonb_build_object('categoria_id', c_pap, 'kg', 3)));

  -- Validación: todas menos la pendiente, la rechazada y la anulada
  perform public.validar_recoleccion(id, 'Revisado en el punto de acopio')
  from public.recolecciones
  where creado_por in (v_estudiante, v_docente) and estado = 'pendiente'
    and coalesce(observaciones, '') not in ('Pendiente de revisión', 'Peso mal anotado', 'Registro duplicado');
  perform public.rechazar_recoleccion(id, 'El peso no coincide con la báscula')
  from public.recolecciones where creado_por = v_docente and observaciones = 'Peso mal anotado';
  perform public.anular_recoleccion(id, 'Registro duplicado por error del monitor')
  from public.recolecciones where creado_por = v_docente and observaciones = 'Registro duplicado';
  -- Validadas: plástico 58,5 kg · cartón 33 kg · papel 19 kg · orgánico 44 kg

  -- ---------- M4 · Clasificación y aprovechamiento ----------
  insert into public.lotes_almacenamiento (nombre, categoria_id, ubicacion)
  values ('Lote plástico noviembre (prueba)', c_pla, 'Bodega principal') returning id into v_lote;
  insert into public.movimientos_aprovechamiento (fecha, categoria_id, destino_id, lote_id, kg, origen) values
    (date '2026-11-21', c_pla, d_rec, v_lote, 20, 'Recolecciones validadas de octubre y noviembre'),
    (date '2026-11-22', c_car, d_reu, null, 5, 'Cajas reutilizadas en manualidades');

  -- ---------- M5 · Compostaje y huerto ----------
  insert into public.camas_huerto (nombre, ubicacion, area_m2) values
    ('Cama 1 (prueba)', 'Huerto norte', 6), ('Cama 2 (prueba)', 'Huerto sur', 4.5);
  select id into v_cama1 from public.camas_huerto where nombre = 'Cama 1 (prueba)';
  select id into v_cama2 from public.camas_huerto where nombre = 'Cama 2 (prueba)';
  insert into public.cultivos (cama_id, tipo, especie, fecha_siembra, cosecha_estimada, estado) values
    (v_cama1, 'verdura', 'Lechuga crespa', date '2026-09-20', date '2026-11-15', 'en_crecimiento'),
    (v_cama1, 'planta', 'Cilantro', date '2026-10-05', date '2026-11-30', 'sembrado'),
    (v_cama2, 'fruto', 'Tomate chonto', date '2026-08-25', date '2026-11-25', 'en_crecimiento');
  update public.cultivos set estado = 'cosechado', cosecha_real = date '2026-11-16', cantidad_cosechada = 4.2
  where especie = 'Lechuga crespa' and cama_id = v_cama1;

  -- Cada lote de compost descuenta su orgánico del inventario de M4 (RF-26): 15 + 10 = 25 kg
  insert into public.lotes_compost (nombre, fecha_inicio, categoria_id, kg_organico_ingresado) values
    ('Compostera A (prueba)', date '2026-09-01', c_org, 15) returning id into v_compA;
  insert into public.lotes_compost (nombre, fecha_inicio, categoria_id, kg_organico_ingresado) values
    ('Compostera B (prueba)', date '2026-11-10', c_org, 10) returning id into v_compB;

  -- Bitácora: el estudiante registra lecturas (una fuera de rango para ver la alerta RF-29)
  perform set_config('request.jwt.claims', json_build_object('sub', v_estudiante, 'role', 'authenticated')::text, true);
  insert into public.bitacora_compost (lote_id, fecha, temperatura_c, humedad_pct, ph, olor, color, volteo, calidad) values
    (v_compA, date '2026-09-10', 52, 55, 7.2, 'Tierra húmeda', 'Café oscuro', true, 'buena'),
    (v_compA, date '2026-10-01', 70, 38, 8.9, 'Fuerte', 'Café', false, 'regular'),
    (v_compA, date '2026-10-25', 30, 45, 7.0, 'Tierra', 'Negro', true, 'buena'),
    (v_compB, date '2026-11-15', 58, 52, 6.8, 'Leve', 'Café claro', true, 'buena'),
    (v_compB, date '2026-11-25', 44, 65, 6.4, 'Ácido', 'Café', false, 'regular');

  -- El docente marca la compostera A como madura y la aplica a la cama 1
  perform set_config('request.jwt.claims', json_build_object('sub', v_docente, 'role', 'authenticated')::text, true);
  update public.lotes_compost set estado = 'maduro' where id = v_compA;
  insert into public.aplicaciones_compost (lote_id, cama_id, fecha, kg) values (v_compA, v_cama1, date '2026-11-05', 6);

  -- ---------- M6 · Ventas (respetan el inventario de M4) ----------
  v_id := public.guardar_venta(null, date '2026-11-23', r_rec, 'Recibo físico N° 1021',
    jsonb_build_array(jsonb_build_object('categoria_id', c_pla, 'kg', 15, 'precio_kg', 800),
                      jsonb_build_object('categoria_id', c_pap, 'kg', 10, 'precio_kg', 350)),
    jsonb_build_array(jsonb_build_object('ruta', 'ventas/prueba/recibo-1021.jpg', 'nombre_archivo', 'recibo-1021.jpg', 'tipo', 'image/jpeg', 'tamano_bytes', 245000)));

  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  update public.ventas set estado = 'validada' where id = v_id;

  perform public.guardar_venta(null, date '2026-11-26', r_rec, 'Pendiente de validar',
    jsonb_build_array(jsonb_build_object('categoria_id', c_car, 'kg', 12, 'precio_kg', 300)),
    jsonb_build_array(jsonb_build_object('ruta', 'ventas/prueba/recibo-1034.pdf', 'nombre_archivo', 'recibo-1034.pdf', 'tipo', 'application/pdf', 'tamano_bytes', 98000)));

  perform set_config('request.jwt.claims', '', true);
  raise notice 'Datos de prueba cargados.';
end $$;

-- Resumen de lo cargado
select 'Recolecciones' as dato, estado as detalle, count(*)::text as cantidad from public.recolecciones group by estado
union all select 'Inventario', c.nombre, 'disponible ' || i.kg_disponible || ' kg'
  from public.v_inventario_categoria i join public.categorias_residuo c on c.id = i.categoria_id
union all select 'Ventas', estado, count(*)::text from public.ventas group by estado
union all select 'Lecturas de bitácora', '', count(*)::text from public.bitacora_compost
order by 1, 2;
