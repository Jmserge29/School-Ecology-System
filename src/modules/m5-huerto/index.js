// =========================================================
// M5 · COMPOSTAJE Y HUERTO — punto de entrada
// Rutas: #/huerto/compost (default)
//        #/huerto/cultivos
// =========================================================
import { loadStyles } from '../../shared/utils/dom.js';
import { pageHeader, renderTabs } from '../../shared/components/ui.js';
import { mountCompost } from './compost.view.js';
import { mountHuerto } from './huerto.view.js';

loadStyles(new URL('./styles.css', import.meta.url));

const TABS = [
  { id: 'compost', label: 'Compostaje y bitácora', icon: 'leaf' },
  { id: 'cultivos', label: 'Cultivos y camas', icon: 'sprout' },
];

export default {
  async mount(container, ctx) {
    const tab = TABS.some((t) => t.id === ctx.route.sub) ? ctx.route.sub : 'compost';

    container.innerHTML = `
      ${pageHeader({
        code: 'M5 · Compostaje y huerto',
        title: 'Compostaje y huerto escolar',
        subtitle: 'Bitácora diaria de compostaje con alertas de rango, camas del huerto y cultivos.',
      })}
      <div style="margin-bottom:16px">${renderTabs(TABS, tab, 'huerto')}</div>
      <div data-slot="vista"></div>`;

    const slot = container.querySelector('[data-slot="vista"]');
    if (tab === 'cultivos') await mountHuerto(slot, { ctx });
    else await mountCompost(slot, { ctx });
  },
};
