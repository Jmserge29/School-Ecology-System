import { getPeriodos, nombrePeriodo } from '../m2-catalogos/catalogos.api.js';
import { obtenerVentas, resumirVentas } from './indicadores.service.js';
import { esc } from '../../shared/utils/dom.js';
import { formatKg, formatMoney, formatNumber } from '../../shared/utils/format.js';
import { pageHeader, statCard, loader, errorState } from '../../shared/components/ui.js';
import { obtenerRecolecciones, obtenerMovimientos, obtenerHuerto, resumirRecolecciones, agruparKg } from './ambiental.service.js';

function listaKg(titulo, rows) {
  const max = Math.max(1, ...rows.map((r) => r[1]));
  return `<section class="card" style="margin-top:16px"><h2 class="card__title">${esc(titulo)}</h2>${rows.length ? `<div class="table-wrap"><table class="table"><tbody>${rows.map(([nombre, kg]) => `<tr><td>${esc(nombre)}</td><td style="width:45%"><div class="progress" aria-hidden="true"><span style="width:${kg / max * 100}%"></span></div></td><td class="is-right">${formatKg(kg)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="text-muted">No hay datos para este periodo.</p>'}</section>`;
}

export default {
  async mount(container, ctx) {
    container.innerHTML = `${pageHeader({ title: 'Dashboard de indicadores', subtitle: 'Consulta los resultados del proyecto por periodo académico.' })}<div data-content>${loader()}</div>`;
    const content = container.querySelector('[data-content]');
    try {
      const periodos = await getPeriodos();
      const actual = periodos.find((p) => p.es_actual);
      content.innerHTML = `<section class="card"><label for="dashboard-periodo">Periodo académico</label>
        <select class="input" id="dashboard-periodo"><option value="">Todos los periodos</option>${periodos.map((p) => `<option value="${esc(p.id)}" ${p.id === actual?.id ? 'selected' : ''}>${esc(nombrePeriodo(p))}</option>`).join('')}</select></section>
        <div data-result style="margin-top:16px"></div>`;
      const select = content.querySelector('select');
      const result = content.querySelector('[data-result]');
      let request = 0;
      async function cargar() {
        const id = ++request;
        result.innerHTML = loader();
        try {
          const periodo = periodos.find((p) => p.id === select.value);
          const anterior = periodo && periodos.filter((p) => p.fecha_fin < periodo.fecha_inicio).sort((a, b) => b.fecha_fin.localeCompare(a.fecha_fin))[0];
          const puedeVerVentas = ctx.can('ventas.ver');
          const [ventas, previas] = puedeVerVentas ? await Promise.all([
            obtenerVentas({ periodoId: select.value }),
            anterior ? obtenerVentas({ periodoId: anterior.id }) : Promise.resolve([]),
          ]) : [[], []];
          const fechas = periodo ? { desde: periodo.fecha_inicio, hasta: periodo.fecha_fin } : {};
          const fechasAnteriores = anterior ? { desde: anterior.fecha_inicio, hasta: anterior.fecha_fin } : null;
          const [recolecciones, recoleccionesPrevias, movimientos, huerto] = await Promise.all([
            obtenerRecolecciones(fechas),
            fechasAnteriores ? obtenerRecolecciones(fechasAnteriores) : Promise.resolve([]),
            ctx.can('clasificacion.ver') ? obtenerMovimientos(fechas) : Promise.resolve(null),
            obtenerHuerto(fechas),
          ]);
          if (id !== request) return;
          const resumen = resumirVentas(ventas);
          const previo = resumirVentas(previas);
          const reciclaje = resumirRecolecciones(recolecciones);
          const anteriorReciclaje = resumirRecolecciones(recoleccionesPrevias);
          const compost = huerto.lotes.reduce((s, l) => s + Number(l.kg_organico_ingresado), 0);
          result.innerHTML = `<p class="text-muted">Los indicadores de recolección incluyen únicamente registros validados. Compost: material ingresado en lotes iniciados en el periodo.</p><div class="stats-grid">
            ${statCard({ icon: 'scale', value: formatKg(reciclaje.kg), label: 'Material recolectado validado', accent: true })}
            ${statCard({ icon: 'receipt', value: reciclaje.registros, label: 'Recolecciones validadas' })}
            ${statCard({ icon: 'school', value: esc(reciclaje.salones[0]?.[0] || '—'), label: 'Salón líder' })}
            ${statCard({ icon: 'sprout', value: formatKg(compost), label: 'Material ingresado a compost' })}
          </div>${listaKg('Recolección por categoría', reciclaje.categorias)}${listaKg('Ranking de salones', reciclaje.salones)}${listaKg('Evolución mensual de recolección', reciclaje.meses)}
          ${movimientos ? listaKg('Aprovechamiento por destino', agruparKg(movimientos, (m) => m.destino?.nombre)) : '<section class="card" style="margin-top:16px"><p class="text-muted">Tu rol no tiene acceso al detalle de destinos.</p></section>'}
          <section class="card" style="margin-top:16px"><h2 class="card__title">Resumen del huerto</h2><p>${huerto.lotes.length} lotes de compost iniciados en el periodo · ${huerto.cultivos.length} cultivos registrados en total</p></section>
          ${anterior ? `<section class="card" style="margin-top:16px"><h2 class="card__title">Comparación: ${esc(nombrePeriodo(anterior))}</h2><p>Recolección validada: ${formatKg(anteriorReciclaje.kg)} → ${formatKg(reciclaje.kg)} · registros: ${anteriorReciclaje.registros} → ${reciclaje.registros}</p></section>` : ''}
          ${puedeVerVentas ? `<div class="stats-grid" style="margin-top:16px">
            ${statCard({ icon: 'wallet', value: formatMoney(resumen.ingresos), label: 'Ingresos por ventas', accent: true })}
            ${statCard({ icon: 'scale', value: formatKg(resumen.kg), label: 'Material vendido' })}
            ${statCard({ icon: 'receipt', value: resumen.cantidad, label: 'Ventas no anuladas' })}
          </div><section class="card" style="margin-top:16px"><div class="card__head"><div><h2 class="card__title">Material vendido por categoría</h2><p class="card__subtitle">No incluye ventas anuladas.</p></div></div>
          ${resumen.categorias.length ? `<div class="table-wrap"><table class="table"><thead><tr><th>Categoría</th><th class="is-right">Cantidad</th><th class="is-right">Participación</th></tr></thead><tbody>${resumen.categorias.map(([nombre, kg]) => `<tr><td>${esc(nombre)}</td><td class="is-right">${formatKg(kg)}</td><td class="is-right">${formatNumber(kg / resumen.kg * 100)} %</td></tr>`).join('')}</tbody></table></div>` : '<p class="text-muted">No hay ventas para este periodo.</p>'}</section>
          ${anterior ? `<section class="card" style="margin-top:16px"><h2 class="card__title">Ventas del periodo anterior: ${esc(nombrePeriodo(anterior))}</h2><p class="text-muted">${formatKg(previo.kg)} vendidos · ${formatMoney(previo.ingresos)} en ingresos · ${previo.cantidad} ventas</p></section>` : ''}` : ''}`;
        } catch (err) { if (id === request) result.innerHTML = errorState(err); }
      }
      select.addEventListener('change', cargar);
      await cargar();
    } catch (err) { content.innerHTML = errorState(err); }
  },
};
