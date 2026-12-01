export function resumirVentas(ventas) {
  const vigentes = ventas.filter((v) => v.estado !== 'anulada');
  const categorias = new Map();
  let kg = 0;
  for (const venta of vigentes) {
    for (const detalle of venta.venta_detalle || []) {
      const cantidad = Number(detalle.kg);
      kg += cantidad;
      const nombre = detalle.categoria?.nombre || 'Sin categoría';
      categorias.set(nombre, (categorias.get(nombre) || 0) + cantidad);
    }
  }
  return { cantidad: vigentes.length, kg, ingresos: vigentes.reduce((sum, v) => sum + Number(v.total), 0), categorias: [...categorias].sort((a, b) => b[1] - a[1]) };
}
