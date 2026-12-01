# M7 · Dashboard de indicadores

Muestra recolecciones validadas por categoría, salón y mes, movimientos por destino, ingresos y kilos de ventas no anuladas y resumen de compost y cultivos. Permite filtrar por periodo y comparar con el anterior. Los datos de ventas y destinos solo son visibles para los roles autorizados y están sujetos a RLS.

Requiere las tablas y servicios de M3, M4, M5 y M6. Los kilos de compost corresponden a material ingresado en lotes iniciados en el periodo; el número de cultivos es global. Los kilos vendidos no representan el total recolectado.

No requiere scripts SQL adicionales: utiliza las API existentes de M2 y M6. Como M6 no ofrece una consulta de detalles en lote, se realiza una petición por venta; para volúmenes grandes se debe ampliar la API de M6 en coordinación con el equipo.

Las consultas de lotes y cultivos de M5 no están paginadas y quedan sujetas al límite de filas configurado en Supabase.
