import { listarVentas, obtenerVenta } from '../m6-comercializacion/ventas.service.js';
export { resumirVentas } from './resumen.js';

export async function obtenerVentas({ periodoId = '', desde = '', hasta = '' } = {}) {
  const rows = [];
  const pageSize = 50;
  for (let page = 1; ; page++) {
    const listado = await listarVentas({ periodoId, desde, hasta }, { page, pageSize });
    // shortcut: M6 no ofrece detalles en lote; ampliar su API antes de usar volúmenes grandes.
    for (let i = 0; i < listado.rows.length; i += 10) {
      rows.push(...await Promise.all(listado.rows.slice(i, i + 10).map((v) => obtenerVenta(v.id))));
    }
    if (!listado.rows.length || page * pageSize >= listado.total) return rows;
  }
}
