import { pageHeader } from '../../shared/components/ui.js';
import { icon } from '../../shared/icons.js';
import { mountRecolecciones } from './recolecciones.view.js';
import { openRecoleccionForm } from './recoleccion-form.js';

export default {
  async mount(container, ctx) {
    container.innerHTML = `${pageHeader({ code: 'M3 · Registro de recolección', title: 'Recolecciones', subtitle: 'Registra y valida el material separado por cada salón.', actions: ctx.can('recoleccion.registrar') ? `<button class="btn btn--primary" data-action="nueva">${icon('plus', 16)}Registrar recolección</button>` : '' })}<div data-slot="vista"></div>`;
    const vista = await mountRecolecciones(container.querySelector('[data-slot="vista"]'), { ctx });
    container.querySelector('[data-action="nueva"]')?.addEventListener('click', () => openRecoleccionForm({ ctx, onSaved: vista.recargar }));
  },
};
