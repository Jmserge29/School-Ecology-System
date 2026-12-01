export { obtenerVentas, resumirVentas, obtenerRecolecciones, obtenerMovimientos, obtenerHuerto, resumirRecolecciones } from '../m7-dashboard/indicadores.api.js';
export { urlsFirmadas } from '../m6-comercializacion/ventas.service.js';
import { listarBitacora } from '../m5-huerto/huerto.service.js';

export async function obtenerBitacora({ desde = '', hasta = '' } = {}) {
  const rows = [];
  const pageSize = 100;
  for (let page = 1; ; page++) {
    const resultado = await listarBitacora({ page, pageSize });
    rows.push(...resultado.rows.filter((r) => (!desde || r.fecha >= desde) && (!hasta || r.fecha <= hasta)));
    if (!resultado.rows.length || page * pageSize >= resultado.total) return rows;
  }
}
