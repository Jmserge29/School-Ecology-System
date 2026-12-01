# M8 · Consultas y reportes

Consulta ventas, soportes, recolecciones, movimientos de aprovechamiento y bitácora de compost. Incluye filtros por periodo y fechas; las recolecciones también se filtran por categoría, salón y punto, y los movimientos por categoría y destino. Estos últimos no tienen relación directa con una recolección concreta. Los soportes se abren mediante enlaces firmados. Las ventas anuladas se muestran en la tabla, pero no se incluyen en los indicadores.

Permite exportar XLSX nativo, descargar ventas en CSV e imprimir o guardar como PDF desde el navegador. La opción «Consolidado Ministerio» está disponible para los roles con `reportes.ministerio`, requiere un periodo sin filtros adicionales e incluye recolecciones, movimientos, bitácora y ventas con nombres de soportes. El acceso a los soportes se realiza desde la aplicación. El formato específico de entrega al Ministerio debe verificarse con la institución; no se afirma que este archivo sea un formato oficial.

No requiere scripts SQL adicionales: utiliza los servicios existentes de M2 a M6 y respeta sus políticas RLS. La exportación XLSX carga SheetJS desde jsDelivr y requiere conexión a ese CDN.
