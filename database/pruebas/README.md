# Scripts de prueba

Úsalos en un proyecto Supabase **de pruebas**, después de los scripts `00` … `08` y `99_seed.sql`, y con los 4 usuarios de prueba creados. La guía completa y los resultados esperados están en [docs/PLAN-DE-PRUEBAS.md](../../docs/PLAN-DE-PRUEBAS.md).

| Script | Para qué |
|---|---|
| `01_datos_prueba.sql` | Llena todos los módulos con datos conectados entre sí, para probar desde la interfaz |
| `02_pruebas_automatizadas.sql` | 75 casos de reglas, permisos e integración, ejecutados como cada rol; muestra PASA/FALLA |
| `03_limpiar_datos_prueba.sql` | Borra todo lo creado por 01 y 02 (no borra los usuarios) |
