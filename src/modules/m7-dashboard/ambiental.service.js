import { listarRecolecciones } from '../m3-recoleccion/recolecciones.service.js';
import { listarMovimientos } from '../m4-clasificacion/clasificacion.service.js';
import { listarLotesCompost, listarCultivos } from '../m5-huerto/huerto.service.js';
export { resumirRecolecciones, agruparKg } from './ambiental.js';

async function todas(cargar) {
  const rows = [];
  const pageSize = 100;
  for (let page = 1; ; page++) {
    const resultado = await cargar(page, pageSize);
    rows.push(...resultado.rows);
    if (!resultado.rows.length || rows.length >= resultado.total) return rows;
  }
}

export const obtenerRecolecciones = (filtros = {}) => todas((page, pageSize) => listarRecolecciones(filtros, { page, pageSize }));
export const obtenerMovimientos = (filtros = {}) => todas((page, pageSize) => listarMovimientos({ ...filtros, page, pageSize }));
export async function obtenerHuerto({ desde = '', hasta = '' } = {}) {
  const [lotes, cultivos] = await Promise.all([listarLotesCompost(), listarCultivos()]);
  // shortcut: M5 no pagina estas consultas; ampliar su API antes de superar el límite de PostgREST.
  return { lotes: lotes.filter((l) => (!desde || l.fecha_inicio >= desde) && (!hasta || l.fecha_inicio <= hasta)), cultivos };
}
