# Plan de pruebas · EcoEscuela

Verifica los 8 módulos y la conexión entre ellos contra los requisitos funcionales (RF-01 … RF-46).

**Versión probada:** `main` @ `b694af5` (M1–M8 integrados) + correcciones de los defectos de la sección 5 · **Fecha:** 1 de diciembre de 2026

---

## 1. Estrategia

| Nivel | Qué cubre | Cómo se ejecuta |
|---|---|---|
| **A. Base de datos** (automatizado) | Reglas de negocio (triggers), permisos por rol (RLS) e integración entre módulos | `database/pruebas/02_pruebas_automatizadas.sql` — ejecuta cada operación **como** el usuario de cada rol y marca PASA/FALLA |
| **B. Interfaz** (manual guiado) | Pantallas, formularios, filtros, alertas, exportaciones | Checklist de la sección 5 con los datos de `01_datos_prueba.sql` |
| **C. Integración** | Que los kilos fluyan entre módulos: M3 → M4 → M5/M6 → M7/M8 | Casos `INT-*` (automatizados) + flujo E2E de la sección 4 |

### Usuarios de prueba
Créalos en **Authentication → Users → Add user** (marca *Auto Confirm User*). El script les asigna el rol:

| Correo | Rol | Salón |
|---|---|---|
| `admin.prueba@ecoescuela.test` | Administrador | — |
| `docente.prueba@ecoescuela.test` | Docente | — |
| `estudiante.prueba@ecoescuela.test` | Estudiante | 6°PA |
| `consulta.prueba@ecoescuela.test` | Consulta / Auditor | — |

### Cómo ejecutar (en un proyecto Supabase **de pruebas**, no en producción)
1. SQL Editor: scripts `00` … `08` y `99_seed.sql`.
2. Crea los 4 usuarios de prueba.
3. `database/pruebas/01_datos_prueba.sql`: carga datos realistas de todos los módulos.
4. `database/pruebas/02_pruebas_automatizadas.sql`: la última tabla muestra el resultado de cada caso.
5. Para volver a empezar: `database/pruebas/03_limpiar_datos_prueba.sql`.

> Los scripts "se hacen pasar" por cada usuario con `set_config('request.jwt.claims', …)` + `set local role authenticated`, así que `auth.uid()`, los triggers y las políticas RLS se aplican igual que desde la app.

---

## 2. Datos de prueba (`01_datos_prueba.sql`)

| Módulo | Datos |
|---|---|
| M2 | Salones 6°PA (director: docente de prueba), 7°PB, 10°PC; recolectora *Recicladora de Prueba SAS* |
| M3 | 9 recolecciones sep–nov 2026: 6 validadas, 1 pendiente, 1 rechazada, 1 anulada (registradas por estudiante y docente) |
| M4 | Lote "Lote plástico noviembre"; movimientos: 20 kg plástico → reciclaje, 5 kg cartón → reutilización (los 25 kg de orgánico → compostaje los genera M5) |
| M5 | 2 camas, 3 cultivos (uno cosechado), composteras A (15 kg, madura, aplicada 6 kg a cama 1) y B (10 kg, activa), 5 lecturas de bitácora (3 fuera de rango) |
| M6 | Venta validada (15 kg plástico + 10 kg papel, $15.500) y venta por validar (12 kg cartón, $3.600) |

**Valores esperados tras cargar** (sirven para verificar M4, M7 y M8 en la interfaz):

| Categoría | Recolectado (validado) | Vendido | Compostado | Disponible |
|---|---|---|---|---|
| Plástico | 58,5 kg | 15 kg | 0 | **43,5 kg** |
| Cartón | 33 kg | 12 kg | 0 | **21 kg** |
| Papel | 19 kg | 10 kg | 0 | **9 kg** |
| Orgánico | 44 kg | 0 | 25 kg | **19 kg** |

Ranking de salones: **10°PC 72 kg** · 6°PA 61,5 kg · 7°PB 21 kg. Ingresos del periodo P4: **$19.100**.

---

## 3. Resultados de las pruebas automatizadas (nivel A + C)

**75 casos · 75 pasan · 0 fallan** (después de corregir los defectos de la sección 5). Antes de las correcciones: 71 casos, 62 pasaban y 9 fallaban. Se ejecutaron los scripts reales del repositorio sobre PostgreSQL 16 (PGlite) con un entorno que emula Supabase (`auth.uid()`, roles `authenticated`, storage).

| Caso | Módulo / RF | Verifica | Resultado |
|---|---|---|---|
| M1-01/01b | M1 · RF-05 | Estudiante no puede auto-asignarse rol admin | ✅ |
| M1-02 | M1 · RF-03 | Admin no puede desactivarse a sí mismo | ✅ |
| M1-03/04 | M1 · RF-05 | Estudiante ve solo su perfil; docente ve todos | ✅ |
| M1-05 | M1 · RF-03 | Usuario desactivado no lee ningún dato | ✅ |
| M2-01…05 | M2 · RF-06, RF-10 | Solo admin edita catálogos; periodos sin cruce; solo admin cambia periodo actual; todos leen catálogos | ✅ |
| M3-01…12 | M3 · RF-12…18 | Registro multi-línea, fecha futura, kg = 0, categoría repetida, permisos de consulta/estudiante, validación con trazabilidad, rechazo y anulación con comentario | ✅ |
| M3-13/14 | M3 · RF-15 | Corregir una recolección **rechazada**: vuelve a *pendiente* y se puede validar | ✅ (DEF-04) |
| M3-15 | M3 · RF-16 | Anular algo ya anulado avisa con error | ✅ (DEF-09) |
| M3-16 | M3 · roles | Estudiante solo registra para **su** salón | ✅ (DEF-07) |
| M3-17 | M3 · RF-16 | Kg de una recolección validada no se pueden cambiar | ✅ (DEF-01) |
| M3-18 | M3 · RF-16 | Recolecciones no se borran (solo se anulan) | ✅ (DEF-02) |
| M3-19/19b | M3 · RF-16 | Una recolección validada se puede anular; el faltante queda visible en el inventario | ✅ (nuevo) |
| INT-01 | M3→M4 · RF-21 | Inventario cuenta solo recolecciones validadas | ✅ |
| M4-01…03, 06, 07 | M4 · RF-19…22 | Permisos, lote/categoría, fecha futura, lote cerrado, historial visible a consulta | ✅ |
| M4-04a/04/04b | M4↔M5 · RF-19, RF-26 | El compostaje no se registra directo en M4; un lote de compost lo descuenta del inventario | ✅ (DEF-05) |
| M4-05 | M4 · RF-21 | No enviar a compostaje más de lo disponible | ✅ (DEF-03) |
| M4-05b | M4 · RF-22 | El movimiento de un lote de compost no se borra desde M4 | ✅ (nuevo) |
| M5-01, 03, 05…08 | M5 · RF-23…30 | Camas, cultivos, fechas, bitácora con origen *manual*, pH válido, aplicación solo de lotes maduros | ✅ |
| M5-02 | M5 · RF-24 | Estudiante registra cultivos | ✅ (DEF-06) |
| M5-04 | M5→M4 · RF-26 | Kg del lote de compost enlazados al inventario de M4 | ✅ (DEF-05) |
| M5-09 | M5 · RF-30 | No aplicar más kg de los que tiene el lote | ✅ (DEF-10) |
| M6-01…10 | M6 · RF-31…35 | Soporte obligatorio, solo admin valida, venta validada bloqueada, anulación con justificación, fecha futura, visibilidad por rol | ✅ |
| INT-02/03/04 | M4↔M6 · RF-36 | Venta bloqueada si supera el inventario; la venta descuenta y la anulación devuelve los kg | ✅ |

---|---|---|---|
| M1-01/01b | M1 · RF-05 | Estudiante no puede auto-asignarse rol admin | ✅ |
| M1-02 | M1 · RF-03 | Admin no puede desactivarse a sí mismo | ✅ |
| M1-03/04 | M1 · RF-05 | Estudiante ve solo su perfil; docente ve todos | ✅ |
| M1-05 | M1 · RF-03 | Usuario desactivado no lee ningún dato | ✅ |
| M2-01…05 | M2 · RF-06, RF-10 | Solo admin edita catálogos; periodos sin cruce; solo admin cambia periodo actual; todos leen catálogos | ✅ |
| M3-01…12 | M3 · RF-12…18 | Registro multi-línea, fecha futura, kg = 0, categoría repetida, permisos de consulta/estudiante, validación con trazabilidad, rechazo y anulación con comentario | ✅ |
| **M3-13/14** | M3 · RF-15 | Corregir una recolección **rechazada** y volver a validarla | ❌ DEF-04 |
| **M3-15** | M3 · RF-16 | Anular algo ya anulado debe avisar | ❌ DEF-09 |
| **M3-16** | M3 · roles | Estudiante solo registra para **su** salón | ❌ DEF-07 |
| **M3-17** | M3 · RF-16 | Kg de una recolección validada no se pueden cambiar | ❌ DEF-01 |
| **M3-18** | M3 · RF-16 | Recolecciones no se borran (solo se anulan) | ❌ DEF-02 |
| INT-01 | M3→M4 · RF-21 | Inventario cuenta solo recolecciones validadas | ✅ |
| M4-01…04, 06, 07 | M4 · RF-19…22 | Permisos, lote/categoría, fecha futura, compostaje descuenta inventario, lote cerrado, historial visible a consulta | ✅ |
| **M4-05** | M4 · RF-21 | No enviar a compostaje más de lo disponible | ❌ DEF-03 |
| M5-01, 03, 05…08 | M5 · RF-23…30 | Camas, cultivos, fechas, bitácora con origen *manual*, pH válido, aplicación solo de lotes maduros | ✅ |
| **M5-02** | M5 · RF-24 | Estudiante registra cultivos | ❌ DEF-06 |
| **M5-04** | M5→M4 · RF-26 | Kg del lote de compost enlazados al inventario de M4 | ❌ DEF-05 |
| **M5-09** | M5 · RF-30 | No aplicar más kg de los que tiene el lote | ❌ DEF-10 |
| M6-01…10 | M6 · RF-31…35 | Soporte obligatorio, solo admin valida, venta validada bloqueada, anulación con justificación, fecha futura, visibilidad por rol | ✅ |
| INT-02/03/04 | M4↔M6 · RF-36 | Venta bloqueada si supera el inventario; la venta descuenta y la anulación devuelve los kg | ✅ |

---

## 4. Flujo de integración extremo a extremo (probado en la interfaz)

Probado con la app real (HTML/JS del repositorio) conectada a la base de datos de prueba, como cada rol:

| # | Rol | Acción | Resultado esperado | Resultado |
|---|---|---|---|---|
| 1 | Estudiante | M3 → Registrar recolección (6°PA, cartón 7,5 kg, envío con Enter) | Queda *pendiente* | ✅ |
| 2 | Docente | M3 → Ver → Validar | Estado *validada*; inventario de plástico sube 58,5 → 63 kg en M4 | ✅ |
| 3 | Docente | M4 → Inventario | Coincide con la tabla de la sección 2 | ✅ |
| 4 | Docente | M5 → Nuevo lote de compost: 100 kg orgánico (disponible 19), luego 8 kg | Muestra "Disponible: 19 kg" y bloquea 100; con 8 kg, M4 pasa a 33 kg compostados y 11 disponibles | ✅ (antes ❌ DEF-03) |
| 5 | Estudiante | M5 → Registrar lectura con 72 °C | Alerta RF-29 en el formulario y al guardar; origen *manual* | ✅ |
| 6 | Docente | M6 → Venta 100 kg plástico (disponible 43,5) | Muestra "Disponible: 43,5 kg" y bloquea | ✅ |
| 7 | Docente | M6 → Venta 40 kg plástico | Se guarda; disponible baja a 3,5 kg | ✅ |
| 8 | Consulta | M7 → Dashboard P4 / P3 / todos | KPIs, ranking 10°PC 72 kg, comparación con periodo anterior | ✅ |
| 9 | Estudiante | M7 → Dashboard | Sin datos de ventas ni destinos | ✅ |
| 10 | Consulta | M8 → Reportes; filtro salón 10°PC + plástico | 22 kg validados; bitácora 4 lecturas en P4; botón "Consolidado Ministerio" visible | ✅ |
| 11 | Docente | M3 → Ver #00008 (rechazada) → Corregir y reenviar con 4 kg | El detalle muestra los kg reales; queda *pendiente* con 4 kg | ✅ |
| 12 | Estudiante | M3 → Registrar recolección; Ver #00008 (de 7°PB) | Solo ofrece su salón 6°PA; no puede corregir registros de otro salón | ✅ |
| 13 | Estudiante | M5 → Cultivos y camas → Registrar cultivo | Botón visible; el cultivo se guarda | ✅ |
| 14 | Admin | M4 → Movimientos | Los envíos a compostaje dicen "Lote de compost (M5)" y no se editan ni borran desde M4 | ✅ |

---

## 5. Defectos encontrados

**Estado: los 12 defectos están corregidos** (ver la tabla "Correcciones aplicadas" al final de esta sección).

| ID | Sev. | Módulo | Descripción | Evidencia | Corrección sugerida |
|---|---|---|---|---|---|
| **DEF-01** | 🔴 Alta | M3 (SQL) | Un estudiante puede **cambiar los kg de recolecciones ya validadas** directamente por la API. Altera inventario, ventas permitidas y reportes. | M3-17: kg pasó de 35 a 1.998 | La política `recoleccion_detalle_write` (`for all`) permite todo. Dejar solo `select`; escribir el detalle únicamente desde `guardar_recoleccion` (marcarla `security definer` con sus propias validaciones de rol) o agregar un trigger que bloquee cambios si la recolección no está *pendiente/rechazada*. |
| **DEF-02** | 🔴 Alta | M3 (SQL) | Estudiantes y docentes pueden **borrar** recolecciones (también validadas). Rompe la trazabilidad (RF-16). | M3-18 | Reemplazar `recolecciones_write for all` por políticas `insert`/`update` separadas, sin `delete`. |
| **DEF-03** | 🔴 Alta | M4 (SQL+UI) | Se puede enviar a compostaje más de lo disponible. El inventario se corta en 0 (`greatest(…, 0)`) y **oculta el faltante**. | M4-05; flujo #4 | En `movimientos_aprovechamiento_reglas`, si el destino es compostaje, validar contra `v_inventario_categoria.kg_disponible`. Mostrar "Disponible: X kg" en el formulario (como hace M6). |
| **DEF-04** | 🟠 Media | M3 (SQL+UI) | Una recolección **rechazada no se puede corregir**: al editarla sigue *rechazada* y `validar_recoleccion` exige *pendiente*. La UI tampoco muestra "Editar" para rechazadas. | M3-13/14; UI | En `guardar_recoleccion`, al editar una rechazada ponerla en *pendiente* (ajustar `recoleccion_reglas` para permitir rechazada → pendiente). Mostrar "Editar" también si `estado = 'rechazada'`. |
| **DEF-05** | 🟠 Media | M5↔M4 | Los lotes de compost **no están enlazados con M4** (RF-26). El compost aparece con dos cifras distintas: M4 "Enviado a compostaje" 25 kg vs M5 "Orgánico en compostaje" 43 kg; M7 usa la de M5. | M5-04; UI | Al crear un lote de compost, registrar el movimiento de compostaje en M4 (o elegir el lote desde movimientos existentes). Acordar una sola fuente para "kg compostados" en M4, M5 y M7. |
| **DEF-06** | 🟠 Media | M5 (SQL+UI) | El estudiante **no puede registrar ni actualizar cultivos**; RF-24 y RF-25 lo asignan a "Docente, Estudiante". | M5-02 | Política `cultivos_insert`/`update` con `'estudiante'`; en `huerto.view.js` usar `huerto.registrar` para el botón "Registrar cultivo". |
| **DEF-07** | 🟠 Media | M3 (SQL+UI) | El estudiante puede registrar recolecciones de **cualquier salón** (su rol es "registra recolecciones de su salón"); el formulario le ofrece todos. | M3-16; UI | En `guardar_recoleccion`: si el rol es estudiante, exigir `p_salon_id = perfil.salon_id`. En el formulario, preseleccionar y bloquear su salón. |
| **DEF-08** | 🟠 Media | M3 (UI) | El detalle de una recolección muestra **"0 kg"** en el encabezado. | UI: "Pendiente 0 kg … Plástico: 4,5 kg" | `obtenerRecoleccion` no calcula `kg`; sumar `recoleccion_detalle` como en `listarRecolecciones`. |
| **DEF-09** | 🟢 Baja | M3 (SQL) | `anular_recoleccion` y `rechazar_recoleccion` no avisan si el estado no corresponde (terminan "bien" sin cambiar nada). | M3-15 | Agregar `if not found then raise exception …` como en `validar_recoleccion`. |
| **DEF-10** | 🟢 Baja | M5 (SQL) | Se pueden aplicar a las camas más kg de compost de los que tiene el lote. | M5-09 | En `aplicaciones_compost_reglas`, comparar la suma aplicada con `kg_organico_ingresado`. |
| **DEF-11** | 🟢 Baja | M3 (UI) | Los filtros se apilan a lo ancho (un campo por fila). Las tarjetas "Material registrado" y "Recolecciones vigentes" suman también las **rechazadas**. | UI | Envolver cada filtro en `<div class="field">`. Excluir rechazadas de esos indicadores o renombrarlos. |
| **DEF-12** | 🟢 Baja | M4 (UI) | Los destinos aparecen duplicados: "Compostaje (Compostaje)". | UI | Mostrar solo `nombre`. |

### Correcciones aplicadas

| ID | Archivo(s) | Qué cambió |
|---|---|---|
| DEF-01 | `03_m3_recoleccion.sql` | Nuevo trigger `recoleccion_detalle_reglas`: el detalle solo cambia si la recolección está *pendiente* o *rechazada*. |
| DEF-02 | `03_m3_recoleccion.sql` | `recolecciones_write (for all)` se reemplazó por políticas `insert` y `update`; no hay política `delete`. |
| DEF-03 | `04_m4_clasificacion.sql`, `inventario.view.js` | `movimientos_aprovechamiento_reglas` valida el disponible antes de compostar. La vista ya no usa `greatest(…, 0)`: un faltante se ve en negativo con la etiqueta "Faltante". |
| DEF-04 | `03_m3_recoleccion.sql`, `recolecciones.view.js`, `recoleccion-form.js` | Al editar una *rechazada* vuelve a *pendiente*. La UI muestra "Corregir y reenviar" con el motivo del rechazo. |
| DEF-05 | `05_m5_huerto.sql`, `04_m4_clasificacion.sql`, `compost.view.js`, `movimientos.view.js` | Los lotes de compost tienen `categoria_id` y generan su movimiento de compostaje en M4 (`movimientos_aprovechamiento.lote_compost_id`). Es la única vía para compostar: M4 ya no ofrece el destino compostaje y no deja editar ni borrar esos movimientos. M4, M5 y M7 muestran la misma cifra. |
| DEF-06 | `05_m5_huerto.sql`, `huerto.view.js` | `cultivos_insert`/`update` incluyen `estudiante`; el botón usa `huerto.registrar`. |
| DEF-07 | `03_m3_recoleccion.sql`, `recoleccion-form.js`, `recolecciones.view.js` | El trigger exige que el estudiante registre y corrija solo recolecciones de su salón. El formulario solo le ofrece ese salón. |
| DEF-08 | `recolecciones.service.js` | `obtenerRecoleccion` calcula los kg. Además, el `select` ahora trae `salon_id` y `punto_id`, así que editar precarga salón y punto. |
| DEF-09 | `03_m3_recoleccion.sql` | `rechazar_recoleccion` y `anular_recoleccion` lanzan error si no cambian nada. |
| DEF-10 | `05_m5_huerto.sql` | `aplicaciones_compost_reglas` no deja aplicar más kg de los del lote. |
| DEF-11 | `recolecciones.view.js`, `recolecciones.service.js` | Filtros envueltos en `.field`; las tarjetas cuentan solo *pendientes + validadas*. |
| DEF-12 | `movimientos.view.js` | El destino se muestra solo por su nombre. |
| Extra | `03_m3_recoleccion.sql` | Una recolección **validada** no se podía anular: el trigger bloqueaba cualquier cambio. Ahora se puede anular, sin cambiar sus datos. |

> **Al aplicar en un Supabase que ya tiene datos:** ejecuta de nuevo `03`, `04` y `05` (son re-ejecutables). Los lotes de compost creados antes de este cambio no tienen movimiento en M4. Si los hay, regístralos de nuevo como lotes, o pide a un admin que les cree el movimiento.

**Observaciones (no son fallos):**
- M7 usa barras de progreso en lugar de gráficos de torta/líneas (RF-38, RF-40 piden "gráfico"). Conviene confirmarlo con el docente.
- M7 hace una petición por cada venta (lo documenta el propio equipo); puede ser lento con muchas ventas.

---

## 6. Pendiente de probar en Supabase real

Estas partes dependen de servicios que el entorno local no reproduce:

- [ ] Inicio de sesión y correo de **recuperación de contraseña** (RF-01, RF-02) con el SMTP del proyecto.
- [ ] **Subida real** de soportes y fotos a Storage (buckets `soportes` y `compost-fotos`) y apertura de los enlaces firmados.
- [ ] **Cámara del celular** al registrar una venta (RF-33) y al adjuntar evidencia en M3 o M5.
- [ ] Descarga de **CSV/Excel**, "Consolidado Ministerio" e "Imprimir / PDF" en M8 (RF-45, RF-46). El Excel se carga desde un CDN y requiere internet.
- [ ] Repetir `02_pruebas_automatizadas.sql` en Supabase y comparar con la sección 3 (deben salir 75 casos PASA).

## 7. Criterio de aceptación

La versión se acepta cuando `02_pruebas_automatizadas.sql` muestra **0 casos FALLA**, el checklist de la sección 4 queda en ✅ y se completa la sección 6.
