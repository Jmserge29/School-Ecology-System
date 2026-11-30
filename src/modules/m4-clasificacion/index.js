// =========================================================
// M4 · CLASIFICACIÓN Y APROVECHAMIENTO — punto de entrada
// Rutas: #/clasificacion/inventario (default)
//        #/clasificacion/movimientos
//        #/clasificacion/lotes
// =========================================================
import { loadStyles } from '../../shared/utils/dom.js';
import { icon } from '../../shared/icons.js';
import { pageHeader, renderTabs, errorState } from '../../shared/components/ui.js';
import { getCategorias, getDestinos } from '../m2-catalogos/catalogos.api.js';
import { listarLotes } from './clasificacion.service.js';
import { mountInventario } from './inventario.view.js';
import { mountMovimientos, openMovimientoForm } from './movimientos.view.js';
import { mountLotes } from './lotes.view.js';

loadStyles(new URL('./styles.css', import.meta.url));

const TABS = [
  { id: 'inventario', label: 'Inventario', icon: 'scale' },
  { id: 'movimientos', label: 'Movimientos', icon: 'recycle' },
  { id: 'lotes', label: 'Lotes de almacenamiento', icon: 'package' },
];

export default {
  async mount(container, ctx) {
    const tab = TABS.some((t) => t.id === ctx.route.sub) ? ctx.route.sub : 'inventario';
    const canGestionar = ctx.can('clasificacion.gestionar');

    container.innerHTML = `
      ${pageHeader({
      code: 'M4 · Clasificación y aprovechamiento',
      title: 'Clasificación y bodega',
      subtitle: 'Control de inventario por categoría, lotes de almacenamiento y asignación de destinos.',
      actions: canGestionar
        ? `<button class="btn btn--primary" data-action="nuevo-movimiento">${icon('plus', 16)}Registrar movimiento</button>`
        : '',
    })}
      <div style="margin-bottom:16px">${renderTabs(TABS, tab, 'clasificacion')}</div>
      <div data-slot="vista"></div>`;

    const slot = container.querySelector('[data-slot="vista"]');

    let categorias;
    let destinos;
    let lotes;
    try {
      [categorias, destinos, lotes] = await Promise.all([
        getCategorias({ soloActivos: false }),
        getDestinos({ soloActivos: false }),
        listarLotes(),
      ]);
    } catch (err) {
      slot.innerHTML = errorState(err);
      return;
    }

    let vista;
    const abrirMovimiento = (defaultCategoriaId = '') => {
      openMovimientoForm({
        categorias,
        destinos,
        defaultCategoriaId,
        onSaved: () => vista?.recargar?.(),
      });
    };

    if (tab === 'movimientos') {
      vista = await mountMovimientos(slot, { ctx, categorias, destinos, lotes });
    } else if (tab === 'lotes') {
      vista = await mountLotes(slot, { ctx, categorias });
    } else {
      vista = await mountInventario(slot, { ctx, onNuevoMovimiento: abrirMovimiento });
    }

    container.querySelector('[data-action="nuevo-movimiento"]')?.addEventListener('click', () => {
      abrirMovimiento();
    });
  },
};
