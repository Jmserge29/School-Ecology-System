export function agruparKg(rows, clave, cantidad = (r) => r.kg) {
  const grupos = new Map();
  for (const row of rows) {
    const nombre = clave(row) || 'Sin especificar';
    grupos.set(nombre, (grupos.get(nombre) || 0) + Number(cantidad(row) || 0));
  }
  return [...grupos].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

export function resumirRecolecciones(rows) {
  const validas = rows.filter((r) => r.estado === 'validada');
  const detalle = validas.flatMap((r) => (r.recoleccion_detalle || []).map((d) => ({ ...d, fecha: r.fecha, salon: r.salon })));
  return {
    registros: validas.length,
    kg: detalle.reduce((s, d) => s + Number(d.kg), 0),
    categorias: agruparKg(detalle, (d) => d.categoria?.nombre),
    salones: agruparKg(detalle, (d) => d.salon?.nombre),
    meses: agruparKg(detalle, (d) => d.fecha.slice(0, 7)).sort((a, b) => a[0].localeCompare(b[0])),
  };
}
